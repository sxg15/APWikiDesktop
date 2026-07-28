import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildGroupOptions,
  classifyTile,
  parseEditorTileLayout,
  parseTileAsset,
  prepareTileSourceUpdate,
  readEditorTileLayoutCatalog,
} from "./prepare-abya-tile-source-update.mjs";
import { prepareTileGroupAiProposal } from "./prepare-abya-tile-group-ai-proposal.mjs";

test("parses ID and the two GUID-backed tile group levels", () => {
  const tile = parseTileAsset([
    "MonoBehaviour:",
    "  m_Name: TestTile",
    "  ID: -1",
    "  NameSpace: AbyaPB",
    "  TileName: TestTile",
    "  TilePivot:",
    "    left: 1",
    "    right: 2",
    "    up: 3",
    "    down: 4",
    "  IsRuleTile: 1",
    "  AllowLinkTrackNode: 1",
    "  TileGroups:",
    "  - {fileID: 1, guid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, type: 2}",
    "  SecondTileGroups:",
    "  - {fileID: 1, guid: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb, type: 2}",
    "  - {fileID: 1, guid: cccccccccccccccccccccccccccccccc, type: 2}",
    "  data:",
  ].join("\n"));
  assert.equal(tile.id, -1);
  assert.deepEqual(tile.size, { left: 1, right: 2, up: 3, down: 4 });
  assert.deepEqual(tile.tileGroupGuids, ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]);
  assert.deepEqual(tile.secondTileGroupGuids, [
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "cccccccccccccccccccccccccccccccc",
  ]);

  const result = classifyTile(tile, new Map([
    ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", { rootName: "Function", name: "Function" }],
    ["bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", { rootName: "Function", name: "LogicalTile" }],
    ["cccccccccccccccccccccccccccccccc", { rootName: "主题1", name: "TrainingGround" }],
  ]));
  assert.deepEqual(result.primaryIds, ["tile-primary-function"]);
  assert.deepEqual(result.secondaryIds, [
    "tile-secondary-logical-tile",
    "tile-secondary-training-ground",
  ]);
  assert.deepEqual(result.unresolved, []);
});

test("parses editor selection areas independently from tile groups", () => {
  const layout = parseEditorTileLayout([
    "  m_Name: BlueWall",
    "  TileGroups:",
    "  - {fileID: 1, guid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, type: 2}",
    "  SecondTileGroups:",
    "  - {fileID: 1, guid: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb, type: 2}",
    "  LayoutName: \"\\u84DD\\u5899\"",
    "  Layout: BlueBrick,BlueBrick1,BlueMetalWall",
    "  TileNames: []",
  ].join("\n"));
  assert.equal(layout.label, "蓝墙");
  assert.deepEqual(layout.tileNames, ["BlueBrick", "BlueBrick1", "BlueMetalWall"]);
});

test("keeps ID=-1 as data but clears its groups without duplicate entry mappings", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-tile-update-"));
  const unityRoot = join(root, "Unity");
  const runPath = join(root, "run.json");
  const outputPath = join(root, "ai-draft.json");
  try {
    const functionGuid = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const trainingGuid = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    writeAsset(join(unityRoot, "Assets/SO/Tile/Group/Function/Function.asset"), "Function", functionGuid);
    writeAsset(join(unityRoot, "Assets/SO/Tile/Group/主题1/训练场/TrainingGround.asset"), "TrainingGround", trainingGuid);
    writeLayoutCatalog(unityRoot, "TestArea", "测试选择区", "TestTile");
    const activePath = "Assets/SO/Tile/CustomTile/FunctionTile/Active.asset";
    const oldPath = "Assets/SO/Tile/CustomTile/FunctionTile/Old.asset";
    writeTile(join(unityRoot, ...activePath.split("/")), 7, functionGuid, trainingGuid);
    writeTile(join(unityRoot, ...oldPath.split("/")), -1, functionGuid, trainingGuid);
    writeJson(runPath, {
      id: "test-run",
      createdAt: "2026-07-22T00:00:00.000Z",
      proposals: [
        proposal("active", activePath, "shared", activePath),
        proposal("duplicate", oldPath, "shared", activePath),
        { ...proposal("old", oldPath), currentEntry: undefined, entryId: "tile-old" },
      ],
    });
    const { draft, report } = prepareTileSourceUpdate({ runPath, unityRoot, outputPath });
    assert.equal(draft.proposals.length, 2);
    assert.equal(report.duplicateMappingsSkipped, 1);
    assert.equal(report.idMinusOne, 1);
    assert.equal(report.created, 1);
    const active = draft.proposals.find((item) => item.id === "active");
    assert.deepEqual(active.proposedEntry.groupIds, [
      "tile-primary-function",
      "tile-secondary-training-ground",
    ]);
    assert.deepEqual(active.proposedEntry.values.SubSelectionAreas, ["测试选择区"]);
    const old = draft.proposals.find((item) => item.id === "old");
    assert.deepEqual(old.proposedEntry.groupIds, []);
    assert.equal(old.proposedEntry.values.ID, -1);
    assert.equal(report.unassignedPrimary, 1);
    assert.equal(report.groupPairs["__ungrouped__|__none__"], 1);
    assert.deepEqual(
      buildGroupOptions().map(({ label, level }) => [label, level]),
      [
        ["墙体", 1],
        ["背景瓦片", 1],
        ["装饰", 1],
        ["功能瓦片", 1],
        ["训练场", 2],
        ["惊险游戏", 2],
        ["体育场", 2],
        ["城市废墟", 2],
        ["危险瓦片", 2],
        ["冲刺点", 2],
        ["交互瓦片", 2],
        ["逻辑瓦片", 2],
        ["轨道", 2],
        ["绑定瓦片", 2],
        ["特殊功能瓦片", 2],
        ["实体生成点", 2],
      ],
    );
    assert.deepEqual(
      buildGroupOptions().find((group) => group.label === "危险瓦片").parentIds,
      ["tile-primary-function"],
    );
    const catalog = readEditorTileLayoutCatalog(unityRoot);
    assert.equal(catalog.layouts.length, 1);
    assert.equal(catalog.byTileName.get("TestTile")[0].label, "测试选择区");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("moves ID=-1 tiles to virtual ungrouped in standalone AI proposals", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-tile-proposal-"));
  const libraryRoot = join(root, "Library");
  const unityRoot = join(root, "Unity");
  const outputRoot = join(root, "Export");
  try {
    const functionGuid = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const trainingGuid = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const assetPath = "Assets/SO/Tile/CustomTile/FunctionTile/Old.asset";
    writeAsset(join(unityRoot, "Assets/SO/Tile/Group/Function/Function.asset"), "Function", functionGuid);
    writeAsset(join(unityRoot, "Assets/SO/Tile/Group/主题1/训练场/TrainingGround.asset"), "TrainingGround", trainingGuid);
    writeTile(join(unityRoot, ...assetPath.split("/")), -1, functionGuid, trainingGuid);
    writeJson(join(libraryRoot, "templates/tile/template.json"), {
      id: "tile",
      groupOptions: buildGroupOptions(),
    });
    writeJson(join(libraryRoot, "templates/tile/zh.json"), {
      name: "瓦片",
      fields: [],
      markdownTemplate: "",
    });
    writeJson(join(libraryRoot, "entries/tile/tile-old/entry.json"), {
      id: "tile-old",
      templateId: "tile",
      groupIds: ["tile-primary-function", "tile-secondary-training-ground"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    writeJson(join(libraryRoot, "entries/tile/tile-old/zh.json"), {
      title: "Old",
      values: { ID: -1, AssetPath: assetPath, SubSelectionAreas: [] },
    });

    const { proposal: result, report } = prepareTileGroupAiProposal({
      libraryRoot,
      unityRoot,
      outputRoot,
      createdAt: "2026-07-22T00:00:00.000Z",
    });

    assert.equal(result.entryProposals.length, 1);
    assert.deepEqual(result.entryProposals[0].entry.groupIds, []);
    assert.equal(result.entryProposals[0].zh.values.ID, -1);
    assert.equal(result.templateProposal, undefined);
    assert.equal(report.idMinusOne, 1);
    assert.equal(report.idMinusOneMovedToUngrouped, 1);
    assert.equal(report.unassignedPrimary, 1);
    assert.equal(report.groupPairs["__ungrouped__|__none__"], 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("treats unsupported source roots as ungrouped instead of unresolved", () => {
  const guid = "dddddddddddddddddddddddddddddddd";
  const result = classifyTile(
    { tileGroupGuids: [guid], secondTileGroupGuids: [] },
    new Map([[guid, { rootName: "Entity", name: "Entity" }]]),
  );
  assert.deepEqual(result.primaryIds, []);
  assert.deepEqual(result.unresolved, []);
  assert.equal(result.unsupported[0].rootName, "Entity");
});

test("preserves multiple source-backed groups at the same level", () => {
  const structureGuid = "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
  const functionGuid = "ffffffffffffffffffffffffffffffff";
  const result = classifyTile(
    {
      tileGroupGuids: [structureGuid, functionGuid],
      secondTileGroupGuids: [],
    },
    new Map([
      [structureGuid, { rootName: "Structure", name: "Structure" }],
      [functionGuid, { rootName: "Function", name: "Function" }],
    ]),
  );
  assert.deepEqual(result.primaryIds, [
    "tile-primary-structure",
    "tile-primary-function",
  ]);
  assert.deepEqual(result.primaryConflicts, ["tile-primary-function"]);
});

function proposal(id, sourcePath, entryId, assetPath) {
  const result = {
    id,
    kind: "tile",
    sourceGuid: id.padEnd(32, "0"),
    sourcePath,
    templateId: "tile",
    title: id,
  };
  if (entryId) {
    result.currentEntry = {
      id: entryId,
      templateId: "tile",
      createdAt: "2026-01-01T00:00:00.000Z",
      groupIds: [],
      values: { AssetPath: assetPath },
      translations: { zh: { title: id, values: { AssetPath: assetPath } } },
    };
  }
  return result;
}

function writeAsset(path, name, guid) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `MonoBehaviour:\n  m_Name: ${name}\n  Name: ${name}\n`, "utf8");
  writeFileSync(`${path}.meta`, `guid: ${guid}\n`, "utf8");
}

function writeTile(path, id, primaryGuid, secondaryGuid) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, [
    "MonoBehaviour:",
    "  m_Name: TestTile",
    `  ID: ${id}`,
    "  NameSpace: AbyaPB",
    "  TileName: TestTile",
    "  TileGroups:",
    `  - {fileID: 1, guid: ${primaryGuid}, type: 2}`,
    "  SecondTileGroups:",
    `  - {fileID: 1, guid: ${secondaryGuid}, type: 2}`,
    "  data:",
  ].join("\n"), "utf8");
}

function writeLayoutCatalog(unityRoot, name, label, tileName) {
  const guid = "cccccccccccccccccccccccccccccccc";
  const layoutPath = join(
    unityRoot,
    "Assets/SO/EditorTileLayout/Catalog2026",
    `${name}.asset`,
  );
  mkdirSync(join(layoutPath, ".."), { recursive: true });
  writeFileSync(
    layoutPath,
    [
      "MonoBehaviour:",
      `  m_Name: ${name}`,
      `  LayoutName: ${label}`,
      `  Layout: ${tileName}`,
      "  TileNames: []",
    ].join("\n"),
    "utf8",
  );
  writeFileSync(`${layoutPath}.meta`, `guid: ${guid}\n`, "utf8");
  const addressablePath = join(
    unityRoot,
    "Assets/AddressableAssetsData/AssetGroups/Config.asset",
  );
  mkdirSync(join(addressablePath, ".."), { recursive: true });
  writeFileSync(
    addressablePath,
    [
      `  - m_GUID: ${guid}`,
      `    m_Address: Assets/SO/EditorTileLayout/Catalog2026/${name}.asset`,
      "    m_ReadOnly: 0",
      "    m_SerializedLabels:",
      "    - EditorTileLayout",
      "    FlaggedDuringContentUpdateRestriction: 0",
    ].join("\n"),
    "utf8",
  );
}

function writeJson(path, value) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
