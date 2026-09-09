import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildGroupOptions,
  classifyTile,
  parseTileAsset,
  readEditorTileLayoutCatalog,
  readGroupDefinitions,
} from "./prepare-abya-tile-source-update.mjs";

const supportedLanguages = new Set([
  "zh",
  "en",
  "ja",
  "ko",
  "it",
  "es",
  "de",
  "pt",
  "ru",
]);

export function prepareTileGroupAiProposal({
  libraryRoot,
  unityRoot,
  outputRoot,
  createdAt = new Date().toISOString(),
}) {
  const templateRoot = join(libraryRoot, "templates", "tile");
  const entryRoot = join(libraryRoot, "entries", "tile");
  const template = readJson(join(templateRoot, "template.json"));
  const zhTemplate = readJson(join(templateRoot, "zh.json"));
  const groupByGuid = readGroupDefinitions(
    join(unityRoot, "Assets", "SO", "Tile", "Group"),
  );
  const groupOptions = buildGroupOptions();
  const selectionAreas = readEditorTileLayoutCatalog(unityRoot);
  const groupLabels = new Map(groupOptions.map((group) => [group.id, group.label]));
  const entryProposals = [];
  const pathOwners = new Map();
  const report = {
    auditedEntries: 0,
    changedEntries: 0,
    groupChangedEntries: 0,
    selectionAreaChangedEntries: 0,
    unchangedEntries: 0,
    idMinusOne: 0,
    idMinusOneAlreadyUngrouped: 0,
    idMinusOneMovedToUngrouped: 0,
    unassignedPrimary: 0,
    missingAssetPath: [],
    missingSourceFiles: [],
    unresolvedGroupRefs: [],
    unsupportedPrimaryRefs: [],
    multiplePrimaryGroups: [],
    multipleSecondaryGroups: [],
    duplicateAssetPaths: [],
    idMismatches: [],
    removedLegacyGroupCounts: {},
    primaryCounts: {},
    secondaryCounts: {},
    groupPairs: {},
    selectionAreaCounts: {},
    activeSelectionAreas: selectionAreas.layouts,
    duplicateSelectionAreaMemberships: selectionAreas.duplicateMemberships,
    unresolvedSelectionAreaTileNames: [],
    groupOptions,
    templateChanged: false,
  };
  const auditedTileNames = new Set();

  const entryDirs = readdirSync(entryRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(entryRoot, entry.name))
    .sort((left, right) => left.localeCompare(right));

  for (const entryDir of entryDirs) {
    const corePath = join(entryDir, "entry.json");
    const zhPath = join(entryDir, "zh.json");
    if (!existsSync(corePath) || !existsSync(zhPath)) continue;
    report.auditedEntries += 1;
    const core = readJson(corePath);
    const translations = readTranslations(entryDir);
    const zh = translations.zh;
    const assetPath = String(zh?.values?.AssetPath ?? "").trim().replace(/\\/g, "/");
    if (!assetPath) {
      report.missingAssetPath.push({ entryId: core.id, title: zh?.title ?? core.id });
      continue;
    }

    const priorOwner = pathOwners.get(assetPath);
    if (priorOwner) {
      report.duplicateAssetPaths.push({ assetPath, entryIds: [priorOwner, core.id] });
    } else {
      pathOwners.set(assetPath, core.id);
    }
    const sourcePath = join(unityRoot, ...assetPath.split("/"));
    if (!existsSync(sourcePath)) {
      report.missingSourceFiles.push({ entryId: core.id, assetPath });
      continue;
    }

    const tile = parseTileAsset(readFileSync(sourcePath, "utf8"));
    auditedTileNames.add(tile.tileName);
    const classification = classifyTile(tile, groupByGuid);
    if (tile.id === -1) report.idMinusOne += 1;
    if (tile.id !== undefined && zh?.values?.ID !== tile.id) {
      report.idMismatches.push({
        entryId: core.id,
        assetPath,
        wikiId: zh?.values?.ID,
        sourceId: tile.id,
      });
    }
    report.unresolvedGroupRefs.push(
      ...classification.unresolved.map((guid) => ({ entryId: core.id, assetPath, guid })),
    );
    report.unsupportedPrimaryRefs.push(
      ...classification.unsupported.map((group) => ({ entryId: core.id, assetPath, ...group })),
    );
    if (classification.primaryConflicts.length) {
      report.multiplePrimaryGroups.push({
        entryId: core.id,
        assetPath,
        selected: classification.primaryIds[0],
        conflicts: classification.primaryConflicts,
      });
    }
    if (classification.secondaryConflicts.length) {
      report.multipleSecondaryGroups.push({
        entryId: core.id,
        assetPath,
        selected: classification.secondaryIds[0],
        conflicts: classification.secondaryConflicts,
      });
    }

    const primaryIds = tile.id === -1 ? [] : classification.primaryIds;
    const secondaryIds = tile.id === -1 ? [] : classification.secondaryIds;
    if (!primaryIds.length) report.unassignedPrimary += 1;
    for (const primaryId of primaryIds.length ? primaryIds : ["__ungrouped__"]) {
      increment(report.primaryCounts, primaryId);
    }
    for (const secondaryId of secondaryIds.length ? secondaryIds : ["__none__"]) {
      increment(report.secondaryCounts, secondaryId);
    }
    for (const primaryId of primaryIds.length ? primaryIds : ["__ungrouped__"]) {
      for (const secondaryId of secondaryIds.length ? secondaryIds : ["__none__"]) {
        increment(report.groupPairs, `${primaryId}|${secondaryId}`);
      }
    }

    const nextGroupIds = [...primaryIds, ...secondaryIds];
    const currentGroupIds = Array.isArray(core.groupIds) ? core.groupIds : [];
    const nextSelectionAreas = (selectionAreas.byTileName.get(tile.tileName) ?? []).map(
      (area) => area.label,
    );
    for (const label of nextSelectionAreas) increment(report.selectionAreaCounts, label);
    const currentSelectionAreas = Array.isArray(zh?.values?.SubSelectionAreas)
      ? zh.values.SubSelectionAreas.map(String)
      : [];
    const groupsChanged = !sameArray(currentGroupIds, nextGroupIds);
    const selectionAreasChanged = !sameArray(currentSelectionAreas, nextSelectionAreas);
    if (tile.id === -1) {
      if (currentGroupIds.length) report.idMinusOneMovedToUngrouped += 1;
      else report.idMinusOneAlreadyUngrouped += 1;
    }
    for (const groupId of currentGroupIds) {
      if (!nextGroupIds.includes(groupId)) increment(report.removedLegacyGroupCounts, groupId);
    }
    if (!groupsChanged && !selectionAreasChanged) {
      report.unchangedEntries += 1;
      continue;
    }

    const proposedTranslations = Object.fromEntries(
      Object.entries(translations).map(([language, payload]) => [
        language,
        {
          ...payload,
          values: { ...(payload.values ?? {}), SubSelectionAreas: nextSelectionAreas },
        },
      ]),
    );

    entryProposals.push({
      action: "update",
      entry: { ...core, groupIds: nextGroupIds },
      ...proposedTranslations,
    });
    report.changedEntries += 1;
    if (groupsChanged) report.groupChangedEntries += 1;
    if (selectionAreasChanged) report.selectionAreaChangedEntries += 1;
  }

  report.unresolvedSelectionAreaTileNames = selectionAreas.layouts.flatMap((area) =>
    area.tileNames
      .filter((tileName) => !auditedTileNames.has(tileName))
      .map((tileName) => ({ tileName, selectionArea: area.label, sourcePath: area.sourcePath })),
  );

  if (
    report.missingAssetPath.length ||
    report.missingSourceFiles.length ||
    report.unresolvedGroupRefs.length
  ) {
    mkdirSync(outputRoot, { recursive: true });
    writeJson(join(outputRoot, "tile-group-audit-report.json"), report);
    throw new Error(
      `Tile audit is ambiguous: missing paths ${report.missingAssetPath.length}, missing files ${report.missingSourceFiles.length}, unresolved GUIDs ${report.unresolvedGroupRefs.length}, primary conflicts ${report.multiplePrimaryGroups.length}, secondary conflicts ${report.multipleSecondaryGroups.length}.`,
    );
  }

  report.templateChanged = JSON.stringify(template.groupOptions ?? []) !== JSON.stringify(groupOptions);
  const proposal = {
    schemaVersion: 1,
    proposalType: "tile-groups-selection-areas-ungrouped-review",
    createdAt,
    evidence: {
      auditedEntries: report.auditedEntries,
      changedEntries: report.changedEntries,
      groupChangedEntries: report.groupChangedEntries,
      selectionAreaChangedEntries: report.selectionAreaChangedEntries,
      unassignedPrimary: report.unassignedPrimary,
      idMinusOne: report.idMinusOne,
      sourceRoot: "Assets/SO/Tile/CustomTile",
    },
    ...(report.templateChanged
      ? {
          templateProposal: {
            templateId: "tile",
            corePatch: {
              set: { groupOptions },
              removeProperties: [],
            },
            zh: zhTemplate,
          },
        }
      : {}),
    entryProposals,
  };

  mkdirSync(outputRoot, { recursive: true });
  writeJson(join(outputRoot, "proposal.json"), proposal);
  writeJson(join(outputRoot, "tile-group-audit-report.json"), report);
  writeFileSync(join(outputRoot, "README.md"), buildReadme(report, groupLabels), "utf8");
  const sourceScript = fileURLToPath(import.meta.url);
  writeFileSync(
    join(outputRoot, basename(sourceScript)),
    readFileSync(sourceScript, "utf8"),
    "utf8",
  );
  const classificationScript = join(dirname(sourceScript), "prepare-abya-tile-source-update.mjs");
  writeFileSync(
    join(outputRoot, basename(classificationScript)),
    readFileSync(classificationScript, "utf8"),
    "utf8",
  );
  return { proposal, report };
}

function readTranslations(entryDir) {
  return Object.fromEntries(
    readdirSync(entryDir)
      .filter((name) => name.endsWith(".json") && name !== "entry.json")
      .map((name) => [basename(name, ".json"), readJson(join(entryDir, name))])
      .filter(([language]) => supportedLanguages.has(language)),
  );
}

function buildReadme(report, groupLabels) {
  const primaryRows = Object.entries(report.primaryCounts)
    .map(([id, count]) => `- ${id === "__ungrouped__" ? "未分组" : groupLabels.get(id)}: ${count}`)
    .join("\n");
  const secondaryRows = Object.entries(report.secondaryCounts)
    .map(([id, count]) => `- ${id === "__none__" ? "无二级分组" : groupLabels.get(id)}: ${count}`)
    .join("\n");
  const selectionRows = Object.entries(report.selectionAreaCounts)
    .map(([label, count]) => `- ${label}: ${count}`)
    .join("\n");
  const applyText = report.templateChanged
    ? "先审核并应用知识类型，再审核条目。"
    : "知识类型无需变化，直接审核条目。";
  return `# 瓦片两级分组与子选择区 AI 审查\n\n本提案逐条读取正式 Wiki 的 AssetPath。一级分组只解析 CustomTile.TileGroups，二级分组只解析 CustomTile.SecondTileGroups；子选择区独立解析带 EditorTileLayout Addressables 标签的活动布局。ID=-1 的瓦片无条件清空 groupIds，统一进入虚拟“未分组”。正式 Wiki 未被直接修改。\n\n- 审查条目：${report.auditedEntries}\n- 需要更新：${report.changedEntries}\n- 分组需要更新：${report.groupChangedEntries}\n- 子选择区需要更新：${report.selectionAreaChangedEntries}\n- 无需更新：${report.unchangedEntries}\n- 知识类型需要更新：${report.templateChanged ? "是" : "否"}\n- 活动子选择区：${report.activeSelectionAreas.length}\n- 子选择区成员未映射：${report.unresolvedSelectionAreaTileNames.length}\n- 一级未分组：${report.unassignedPrimary}\n- ID=-1 总数：${report.idMinusOne}\n- 本次移入未分组：${report.idMinusOneMovedToUngrouped}\n- 原本已在未分组：${report.idMinusOneAlreadyUngrouped}\n- 缺失源文件：${report.missingSourceFiles.length}\n- 未解析 GUID：${report.unresolvedGroupRefs.length}\n\n## 一级分组\n\n${primaryRows}\n\n## 二级分组\n\n${secondaryRows}\n\n## 子选择区\n\n${selectionRows}\n\n## 应用顺序\n\n在 AI 提案界面导入 proposal.json，${applyText}\n`;
}

function increment(record, key) {
  record[key] = (record[key] || 0) + 1;
}

function sameArray(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const libraryArg = process.argv[2] || process.env.APWIKI_LIBRARY_DIR || "";
  const unityArg = process.argv[3] || process.env.ABYA_UNITY_PROJECT || "";
  const outputArg = process.argv[4] || "";
  const libraryRoot = resolve(libraryArg);
  const unityRoot = resolve(unityArg);
  const outputRoot = resolve(outputArg);
  if (!libraryArg || !unityArg || !outputArg || !existsSync(libraryRoot) || !existsSync(unityRoot)) {
    throw new Error(
      "Usage: node scripts/prepare-abya-tile-group-ai-proposal.mjs <library-root> <unity-root> <output-root>",
    );
  }
  const { report } = prepareTileGroupAiProposal({ libraryRoot, unityRoot, outputRoot });
  console.log(JSON.stringify({ outputRoot, ...report }, null, 2));
}
