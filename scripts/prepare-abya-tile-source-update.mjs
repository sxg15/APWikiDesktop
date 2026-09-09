import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const PRIMARY_GROUPS = {
  Structure: ["tile-primary-structure", "墙体"],
  Background: ["tile-primary-background", "背景瓦片"],
  Decoration: ["tile-primary-decoration", "装饰"],
  Function: ["tile-primary-function", "功能瓦片"],
};

export const SECONDARY_GROUPS = {
  TrainingGround: ["tile-secondary-training-ground", "训练场", ["tile-primary-structure", "tile-primary-background", "tile-primary-decoration"]],
  DeadGame: ["tile-secondary-dead-game", "惊险游戏", ["tile-primary-structure", "tile-primary-background", "tile-primary-decoration"]],
  Stadium: ["tile-secondary-stadium", "体育场", ["tile-primary-structure", "tile-primary-background", "tile-primary-decoration"]],
  CityRuins: ["tile-secondary-city-ruins", "城市废墟", ["tile-primary-structure", "tile-primary-background", "tile-primary-decoration"]],
  FatalTile: ["tile-secondary-fatal-tile", "危险瓦片", ["tile-primary-function"]],
  LaunchPoint: ["tile-secondary-launch-point", "冲刺点", ["tile-primary-function"]],
  InteractiveTile: ["tile-secondary-interactive-tile", "交互瓦片", ["tile-primary-function"]],
  LogicalTile: ["tile-secondary-logical-tile", "逻辑瓦片", ["tile-primary-function"]],
  Track: ["tile-secondary-track", "轨道", ["tile-primary-function"]],
  BindingTile: ["tile-secondary-binding-tile", "绑定瓦片", ["tile-primary-function"]],
  SpecialFunctionTile: ["tile-secondary-special-function-tile", "特殊功能瓦片", ["tile-primary-function"]],
  EntitySpawnPoint: ["tile-secondary-entity-spawn-point", "实体生成点", ["tile-primary-function"]],
};

const UNSUPPORTED_PRIMARY_ROOTS = new Set(["Entity", "TrackNode"]);

export function prepareTileSourceUpdate({ runPath, unityRoot, outputPath }) {
  const run = readJson(runPath);
  const groupRoot = join(unityRoot, "Assets", "SO", "Tile", "Group");
  const tileRoot = join(unityRoot, "Assets", "SO", "Tile", "CustomTile");
  const groupByGuid = readGroupDefinitions(groupRoot);
  const selectionAreas = readEditorTileLayoutCatalog(unityRoot);
  const duplicateOwners = selectDuplicateOwners(run.proposals);
  const proposals = [];
  const report = {
    runId: run.id,
    tileProposals: 0,
    ready: 0,
    mapped: 0,
    created: 0,
    idMinusOne: 0,
    unassignedPrimary: 0,
    duplicateMappingsSkipped: 0,
    unresolvedGroupRefs: [],
    unsupportedPrimaryRefs: [],
    multiplePrimaryGroups: [],
    multipleSecondaryGroups: [],
    missingSourceFiles: [],
    sourceAssetsWithoutId: [],
    groupPairs: {},
    groupOptions: buildGroupOptions(),
    activeSelectionAreas: selectionAreas.layouts,
    missingActiveSelectionAreaAssets: selectionAreas.missingAssets,
    duplicateSelectionAreaMemberships: selectionAreas.duplicateMemberships,
  };

  for (const proposal of run.proposals) {
    if (proposal.kind !== "tile") continue;
    report.tileProposals += 1;
    if (proposal.currentEntry && duplicateOwners.get(proposal.currentEntry.id) !== proposal.id) {
      report.duplicateMappingsSkipped += 1;
      continue;
    }

    const sourceFile = join(unityRoot, ...proposal.sourcePath.split("/"));
    if (!existsSync(sourceFile)) {
      report.missingSourceFiles.push(proposal.sourcePath);
      continue;
    }
    const tile = parseTileAsset(readFileSync(sourceFile, "utf8"));
    if (tile.id === undefined) continue;
    const classification = classifyTile(tile, groupByGuid);
    report.unresolvedGroupRefs.push(
      ...classification.unresolved.map((guid) => ({ sourcePath: proposal.sourcePath, guid })),
    );
    report.unsupportedPrimaryRefs.push(
      ...classification.unsupported.map((group) => ({ sourcePath: proposal.sourcePath, ...group })),
    );
    if (classification.primaryConflicts.length) {
      report.multiplePrimaryGroups.push({
        sourcePath: proposal.sourcePath,
        groupIds: classification.primaryConflicts,
      });
    }
    if (classification.secondaryConflicts.length) {
      report.multipleSecondaryGroups.push({
        sourcePath: proposal.sourcePath,
        groupIds: classification.secondaryConflicts,
      });
    }
    if (tile.id === -1) report.idMinusOne += 1;
    const effectivePrimaryIds = tile.id === -1 ? [] : classification.primaryIds;
    const effectiveSecondaryIds = tile.id === -1 ? [] : classification.secondaryIds;
    if (!effectivePrimaryIds.length) report.unassignedPrimary += 1;

    const identity = proposal.currentEntry
      ? {
          id: proposal.currentEntry.id,
          templateId: proposal.currentEntry.templateId,
        }
      : {
          id: proposal.entryId || `tile-${proposal.sourceGuid}`,
          templateId: proposal.templateId || "tile",
          createdAt: run.createdAt,
          updatedAt: run.createdAt,
          groupIds: [],
        };
    const groupIds = [...effectivePrimaryIds, ...effectiveSecondaryIds];
    for (const primaryId of effectivePrimaryIds.length
      ? effectivePrimaryIds
      : ["__ungrouped__"]) {
      for (const secondaryId of effectiveSecondaryIds.length
        ? effectiveSecondaryIds
        : ["__none__"]) {
        const pairKey = `${primaryId}|${secondaryId}`;
        report.groupPairs[pairKey] = (report.groupPairs[pairKey] || 0) + 1;
      }
    }
    const values = {
      ID: tile.id,
      AssetPath: proposal.sourcePath,
      SubSelectionAreas: (selectionAreas.byTileName.get(tile.tileName) ?? []).map(
        (area) => area.label,
      ),
    };
    if (!proposal.currentEntry) {
      Object.assign(values, {
        Namespace: tile.namespace,
        name: tile.tileName,
        DisplayName: tile.tileName,
        TileDescription: tile.id === -1 ? "源配置中的瓦片 ID 当前为 -1。" : "",
        Icon: {
          compression: "none",
          fps: 8,
          frames: [],
          loop: true,
          mode: "single",
          sampling: "point",
        },
        Size: tile.size,
        IsRuleTile: tile.isRuleTile,
        AllowLinkTrackNode: tile.allowLinkTrackNode,
      });
    }

    const proposedEntry = {
      ...identity,
      groupIds,
      values,
      translations: {
        zh: {
          title: proposal.currentEntry?.translations?.zh?.title || proposal.title || tile.tileName,
          values,
        },
      },
    };
    proposals.push({
      id: proposal.id,
      confidence: classification.unresolved.length ? "medium" : "high",
      summary: "同步瓦片 ID、两级目录分组和子选择区。",
      changedFields: ["ID", "groupIds", "SubSelectionAreas", "AssetPath"],
      proposedEntry,
    });
    report.ready += 1;
    if (proposal.currentEntry) report.mapped += 1;
    else report.created += 1;
  }

  for (const sourceFile of walkFiles(tileRoot).filter((path) => path.endsWith(".asset"))) {
    const tile = parseTileAsset(readFileSync(sourceFile, "utf8"));
    if (tile.id === undefined) {
      report.sourceAssetsWithoutId.push(relative(unityRoot, sourceFile).split(sep).join("/"));
    }
  }

  const draft = { schemaVersion: 1, runId: run.id, proposals };
  mkdirSync(dirname(outputPath), { recursive: true });
  writeJson(outputPath, draft);
  const reportPath = join(dirname(outputPath), "tile-classification-report.json");
  writeJson(reportPath, report);
  return { draft, report, reportPath };
}

export function parseTileAsset(source) {
  const number = (key) => {
    const match = source.match(new RegExp(`^  ${key}: (-?\\d+(?:\\.\\d+)?)$`, "m"));
    return match ? Number(match[1]) : undefined;
  };
  const text = (key) => source.match(new RegExp(`^  ${key}: (.*)$`, "m"))?.[1]?.trim() || "";
  return {
    id: number("ID"),
    namespace: text("NameSpace"),
    tileName: text("TileName") || text("m_Name") || "未命名瓦片",
    isRuleTile: number("IsRuleTile") === 1,
    allowLinkTrackNode: number("AllowLinkTrackNode") === 1,
    size: {
      left: number("  left") || 0,
      right: number("  right") || 0,
      up: number("  up") || 0,
      down: number("  down") || 0,
    },
    tileGroupGuids: readGuidList(source, "TileGroups"),
    secondTileGroupGuids: readGuidList(source, "SecondTileGroups"),
  };
}

export function classifyTile(tile, groupByGuid) {
  const primaryIds = [];
  const secondaryIds = [];
  const unresolved = [];
  const unsupported = [];
  const primaryConflicts = [];
  const secondaryConflicts = [];
  for (const guid of tile.tileGroupGuids ?? []) {
    const group = groupByGuid.get(guid);
    if (!group) {
      unresolved.push(guid);
      continue;
    }
    const primary = PRIMARY_GROUPS[group.name];
    if (primary) {
      if (!primaryIds.includes(primary[0])) {
        if (primaryIds.length) primaryConflicts.push(primary[0]);
        primaryIds.push(primary[0]);
      }
    } else if (UNSUPPORTED_PRIMARY_ROOTS.has(group.name)) {
      unsupported.push({ guid, rootName: group.rootName, name: group.name, level: 1 });
    } else {
      unresolved.push(guid);
    }
  }
  for (const guid of tile.secondTileGroupGuids ?? []) {
    const group = groupByGuid.get(guid);
    if (!group) {
      unresolved.push(guid);
      continue;
    }
    const secondary = SECONDARY_GROUPS[group.name];
    if (secondary) {
      if (!secondaryIds.includes(secondary[0])) {
        if (secondaryIds.length) secondaryConflicts.push(secondary[0]);
        secondaryIds.push(secondary[0]);
      }
    } else {
      unresolved.push(guid);
    }
  }
  return {
    primaryIds,
    secondaryIds,
    unresolved,
    unsupported,
    primaryConflicts,
    secondaryConflicts,
  };
}

export function buildGroupOptions() {
  return [
    ...Object.values(PRIMARY_GROUPS).map(([id, label]) => ({ id, label, level: 1 })),
    ...Object.values(SECONDARY_GROUPS).map(([id, label, parentIds]) => ({
      id,
      label,
      level: 2,
      parentIds,
    })),
  ].map((group) => ({ ...group, translations: { zh: group.label } }));
}

export function parseEditorTileLayout(source) {
  const scalar = (key) => decodeUnityScalar(
    source.match(new RegExp(`^  ${key}: (.*)$`, "m"))?.[1] ?? "",
  );
  const layoutBlock = source.match(/^  Layout: ?([\s\S]*?)^  TileNames:/m)?.[1] ?? "";
  const normalizedLayout = layoutBlock
    .trim()
    .replace(/^'/, "")
    .replace(/'$/, "")
    .replace(/''/g, "'");
  const replacements = new Map(
    Array.from(
      source.matchAll(/^  - Condition: (.*)\r?\n    Resource: (.*)$/gm),
      (match) => [decodeUnityScalar(match[1]), decodeUnityScalar(match[2])],
    ),
  );
  const tileNames = [...new Set(
    normalizedLayout
      .split(/[,\r\n]+/)
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => replacements.get(value) ?? value),
  )];
  return {
    label: scalar("LayoutName") || scalar("m_Name"),
    tileNames,
    tileGroupGuids: readGuidList(source, "TileGroups"),
    secondTileGroupGuids: readGuidList(source, "SecondTileGroups"),
  };
}

export function readEditorTileLayoutCatalog(unityRoot) {
  const layoutRoot = join(unityRoot, "Assets", "SO", "EditorTileLayout");
  const addressableRoot = join(unityRoot, "Assets", "AddressableAssetsData", "AssetGroups");
  const activeGuids = new Set();
  for (const assetPath of walkFiles(addressableRoot).filter((path) => path.endsWith(".asset"))) {
    const source = readFileSync(assetPath, "utf8");
    for (const match of source.matchAll(
      /^  - m_GUID: ([0-9a-f]+)\r?\n    m_Address: .*?\r?\n    m_ReadOnly:.*?\r?\n    m_SerializedLabels:([\s\S]*?)^    FlaggedDuringContentUpdateRestriction:/gm,
    )) {
      if (match[2].split(/\r?\n/).some((line) => line.trim() === "- EditorTileLayout")) {
        activeGuids.add(match[1]);
      }
    }
  }

  const assetsByGuid = new Map();
  for (const assetPath of walkFiles(layoutRoot).filter((path) => path.endsWith(".asset"))) {
    const metaPath = `${assetPath}.meta`;
    if (!existsSync(metaPath)) continue;
    const guid = readFileSync(metaPath, "utf8").match(/^guid: ([0-9a-f]+)$/m)?.[1];
    if (guid) assetsByGuid.set(guid, assetPath);
  }

  const byTileName = new Map();
  const layouts = [];
  const missingAssets = [];
  for (const guid of [...activeGuids].sort()) {
    const assetPath = assetsByGuid.get(guid);
    if (!assetPath) {
      missingAssets.push(guid);
      continue;
    }
    const parsed = parseEditorTileLayout(readFileSync(assetPath, "utf8"));
    const sourcePath = relative(unityRoot, assetPath).split(sep).join("/");
    const area = { guid, sourcePath, label: parsed.label, tileNames: parsed.tileNames };
    layouts.push(area);
    for (const tileName of parsed.tileNames) {
      const memberships = byTileName.get(tileName) ?? [];
      memberships.push({ guid, sourcePath, label: parsed.label });
      byTileName.set(tileName, memberships);
    }
  }
  const duplicateMemberships = [...byTileName.entries()]
    .filter(([, memberships]) => memberships.length > 1)
    .map(([tileName, memberships]) => ({ tileName, memberships }));
  return { byTileName, layouts, missingAssets, duplicateMemberships };
}

export function readGroupDefinitions(groupRoot) {
  const result = new Map();
  for (const assetPath of walkFiles(groupRoot).filter((path) => path.endsWith(".asset"))) {
    const metaPath = `${assetPath}.meta`;
    if (!existsSync(metaPath)) continue;
    const guid = readFileSync(metaPath, "utf8").match(/^guid: ([0-9a-f]+)$/m)?.[1];
    if (!guid) continue;
    const parts = relative(groupRoot, assetPath).split(sep);
    result.set(guid, {
      name: basename(assetPath, ".asset"),
      rootName: parts[0],
      path: parts.join("/"),
    });
  }
  return result;
}

function selectDuplicateOwners(proposals) {
  const byEntry = new Map();
  for (const proposal of proposals) {
    if (proposal.kind !== "tile" || !proposal.currentEntry) continue;
    const candidates = byEntry.get(proposal.currentEntry.id) || [];
    candidates.push(proposal);
    byEntry.set(proposal.currentEntry.id, candidates);
  }
  const result = new Map();
  for (const [entryId, candidates] of byEntry) {
    const exact = candidates.find(
      (proposal) => proposal.currentEntry.values?.AssetPath === proposal.sourcePath,
    );
    result.set(entryId, (exact || candidates[0]).id);
  }
  return result;
}

function decodeUnityScalar(value) {
  const text = String(value ?? "").trim();
  if (text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text);
    } catch {
      return text.slice(1, -1);
    }
  }
  if (text.startsWith("'") && text.endsWith("'")) {
    return text.slice(1, -1).replace(/''/g, "'");
  }
  return text;
}

function readGuidList(source, key) {
  const section = source.match(
    new RegExp(
      `^  ${key}:\\s*\\r?\\n([\\s\\S]*?)(?=^  [A-Za-z_][A-Za-z0-9_]*:|(?![\\s\\S]))`,
      "m",
    ),
  )?.[1] || "";
  return Array.from(section.matchAll(/guid: ([0-9a-f]+)/g), (match) => match[1]);
}

function walkFiles(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? walkFiles(path) : [path];
  });
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const runPath = resolve(process.argv[2] || "");
  const unityRoot = resolve(process.argv[3] || process.env.ABYA_UNITY_PROJECT || "");
  const outputPath = resolve(process.argv[4] || join(dirname(runPath), "ai-draft.json"));
  if (!existsSync(runPath) || !existsSync(unityRoot)) {
    throw new Error(
      "Usage: node scripts/prepare-abya-tile-source-update.mjs <run.json> <unity-root> [ai-draft.json]",
    );
  }
  const { report, reportPath } = prepareTileSourceUpdate({ runPath, unityRoot, outputPath });
  console.log(
    JSON.stringify(
      {
        outputPath,
        reportPath,
        tileProposals: report.tileProposals,
        ready: report.ready,
        mapped: report.mapped,
        created: report.created,
        idMinusOne: report.idMinusOne,
        unassignedPrimary: report.unassignedPrimary,
        duplicateMappingsSkipped: report.duplicateMappingsSkipped,
        unresolvedGroupRefs: report.unresolvedGroupRefs.length,
        sourceAssetsWithoutId: report.sourceAssetsWithoutId.length,
      },
      null,
      2,
    ),
  );
}
