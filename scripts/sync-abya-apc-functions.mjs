import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const unityProject = process.env.ABYA_UNITY_PROJECT || "F:\\Unity\\Projects\\AbyaPB";
const libraryDir = process.env.APWIKI_LIBRARY_DIR || "D:\\ABYA Wiki";
const templateId = "apc-function";
const functionRoot = join(unityProject, "Assets", "SO", "APC", "Function");
const addressableGroupPath = join(
  unityProject,
  "Assets",
  "AddressableAssetsData",
  "AssetGroups",
  "APC Function.asset",
);
const scriptsRoot = join(unityProject, "Assets", "Scripts");
const sharedTablePath = join(
  unityProject,
  "Assets",
  "Localization",
  "APC",
  "BuildingBlockDescriptionText",
  "AbyaPB_APC_BuildingBlockDescriptionText Shared Data.asset",
);
const zhTablePath = join(
  unityProject,
  "Assets",
  "Localization",
  "APC",
  "BuildingBlockDescriptionText",
  "AbyaPB_APC_BuildingBlockDescriptionText_zh.asset",
);
const templatePath = join(libraryDir, "templates", templateId, "template.json");
const entriesDir = join(libraryDir, "entries", templateId);
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const semanticsPath = join(
  projectRoot,
  "scripts",
  "data",
  "apc-function-semantics.json",
);
const reportRoot = join(libraryDir, "exports", "apc-function-sync");
const shouldApply = process.argv.includes("--apply");
const shouldWriteSemantics = process.argv.includes("--write-semantics");

const variableTypes = [
  "无",
  "字符串",
  "数字",
  "布尔值",
  "二维向量",
  "三维向量",
  "玩家",
  "实体瓦片",
  "瓦片",
  "弹射物",
  "自由物体",
  "RichSprite",
  "用户",
  "字符串列表",
  "数字列表",
  "布尔值列表",
  "二维向量列表",
  "三维向量列表",
  "玩家列表",
  "实体瓦片列表",
  "瓦片列表",
  "弹射物列表",
  "自由物体列表",
  "RichSprite列表",
  "用户列表",
  "瓦片地图",
  "瓦片地图列表",
  "行动实体",
  "行动实体列表",
  "UI组件",
  "UI按钮",
  "UI文本",
  "UI图片",
  "UI组件列表",
  "UI按钮列表",
  "UI文本列表",
  "UI图片列表",
  "UI容器",
  "UI容器列表",
];

const valueTypeBySuffix = {
  Bool: "布尔值",
  Float: "数字",
  Int: "整数",
  String: "字符串",
  Vector2: "二维向量",
  Vector2Int: "二维整数向量",
  Vector3: "三维向量",
  Vector3Int: "三维整数向量",
};

const unityGroupToTemplateLabel = {
  ActorEntity: "行动实体",
  Audio: "音频",
  Control: "控制",
  CustomUI: "自定义 UI",
  Data: "数据",
  FreeObject: "自由物体",
  GamePlay: "玩法",
  GlobalData: "全局数据",
  IGP: "IGP",
  IO: "IO",
  Math: "数学",
  Output: "实用",
  PersonalData: "数据",
  Player: "玩家",
  Plot: "剧情",
  Resource: "资源",
  Tile: "瓦片",
  TileEntity: "实体瓦片",
  Tool: "工具",
  User: "用户",
  Utility: "实用",
};

const nounByToken = {
  ActorEntity: "行动实体",
  AllEffectUI: "所有效果界面",
  AllPlayerOperationStates: "所有玩家操作状态",
  AllTable: "全部表",
  Angle: "角度",
  AudioResourceID: "音频资源ID",
  BGM: "背景音乐",
  BinaryStateTransitionValue: "双态音频过渡值",
  Bool: "布尔值",
  Camera: "相机",
  CodeBlock: "代码块",
  ColorString: "颜色字符串",
  CurrentLoadEquip: "当前加载的装备",
  Dictionary: "字典",
  EffectUI: "效果界面",
  Equip: "装备",
  Float: "数字",
  FreeObject: "自由物体",
  GlobalDictionary: "全局字典",
  GlobalHashSet: "全局集合",
  GlobalList: "全局列表",
  HashSet: "集合",
  Int: "整数",
  LevelTable: "关卡表",
  List: "列表",
  LuaAPCode: "Lua AP 代码",
  OffScreenPlayerSign: "屏幕外玩家指示",
  Parameter: "参数",
  Player: "玩家",
  Projectile: "弹射物",
  RichSprite: "RichSprite",
  String: "字符串",
  Table: "表",
  Tile: "瓦片",
  TileEntity: "实体瓦片",
  Tilemap: "瓦片地图",
  Timer: "计时器",
  User: "用户",
  Vector2: "二维向量",
  Vector2Int: "二维整数向量",
  Vector3: "三维向量",
  Vector3Int: "三维整数向量",
};

const operationTitles = {
  Abs: "求绝对值",
  Acos: "求反余弦",
  AddKeyValue: "添加键值",
  AddLevelTableItem: "向关卡表添加表项",
  AddTableItem: "向表添加表项",
  AddValue: "添加值",
  Asin: "求反正弦",
  Assignment: "赋值",
  Atan: "求反正切",
  Break: "跳出循环",
  Ceiling: "向上取整",
  Clear: "清空",
  Clamp: "限制数值范围",
  CompleteTask: "完成任务",
  Compose: "合成向量",
  Concatenation: "拼接字符串",
  ContainsKey: "判断是否包含键",
  ContainsValue: "判断是否包含值",
  Continue: "继续下一轮循环",
  Copy: "复制",
  Cos: "求余弦",
  Create: "创建",
  Creat: "创建",
  Deg2Rad: "角度转弧度",
  Delete: "删除",
  Distance: "计算距离",
  Division: "除法计算",
  DotProduct: "点乘计算",
  Equals: "判断相等",
  Exists: "判断是否存在",
  Floor: "向下取整",
  Get: "获取",
  GetValue: "获取值",
  GetValueCount: "获取数量",
  GreaterThan: "判断大于",
  GreaterThanOrEqual: "判断大于等于",
  InsertLevelTableItem: "向关卡表插入表项",
  InsertTableItem: "向表插入表项",
  Lerp: "插值计算",
  LessThan: "判断小于",
  LessThanOrEqual: "判断小于等于",
  Log: "求对数",
  Modulo: "取余计算",
  Multiplication: "乘法计算",
  NotEquals: "判断不相等",
  Normalization: "归一化",
  Pow: "幂运算",
  Rad2Deg: "弧度转角度",
  RandomRange: "生成随机数",
  RandomRangeInt: "生成随机整数",
  RemoveKeyValue: "移除键值",
  RemoveLevelTableItem: "移除关卡表表项",
  RemoveTableItem: "移除表表项",
  RemoveValue: "移除值",
  ResetAllLevelTable: "重置全部关卡表",
  ResetAllStateValues: "重置全部状态值",
  ResetAllTable: "重置全部表",
  ResetLevelTable: "重置关卡表",
  ResetPlayerWinState: "重置玩家获胜状态",
  ResetTable: "重置表",
  Reverse: "反转顺序",
  SelfAddition: "自加",
  SelfDivision: "自除",
  SelfMultiplication: "自乘",
  SelfSubtraction: "自减",
  SetSyncState: "设置同步状态",
  SetValue: "设置值",
  Shuffle: "随机打乱",
  Sin: "求正弦",
  Split: "拆分",
  Sqrt: "开平方",
  Subtraction: "减法计算",
  Tan: "求正切",
  ToString: "转为字符串",
  TryParseFromString: "尝试从字符串转换",
};

main();

function main() {
  assertDirectory(unityProject, "Unity project");
  assertDirectory(libraryDir, "AP Wiki library");
  assertDirectory(functionRoot, "APC function root");
  assertDirectory(scriptsRoot, "Unity scripts root");
  assertFile(addressableGroupPath, "APC Function addressable group");
  assertFile(templatePath, "AP Wiki APC function template");

  const template = readJson(templatePath);
  const nextTemplate = ensureTemplateGroups(template);
  const groupLabelToId = Object.fromEntries(
    (nextTemplate.groupOptions || []).map((group) => [group.label, group.id]),
  );
  const localization = loadLocalization();
  const scriptByGuid = scanGuidMetaMap(scriptsRoot, ".cs.meta");
  const functionAssetByGuid = scanGuidMetaMap(functionRoot, ".asset.meta");
  const addressableGuids = parseAddressableGuids(addressableGroupPath);
  const classIndex = buildClassIndex(scriptsRoot);

  const missingAssets = addressableGuids.filter((guid) => !functionAssetByGuid.has(guid));
  if (missingAssets.length) {
    throw new Error(`Addressable function assets missing on disk: ${missingAssets.join(", ")}`);
  }

  const addressableSet = new Set(addressableGuids);
  const nonAddressableAssets = [...functionAssetByGuid.entries()]
    .filter(([guid]) => !addressableSet.has(guid))
    .map(([, path]) => path)
    .sort();

  const items = addressableGuids
    .map((guid) =>
      parseFunctionAsset(
        guid,
        functionAssetByGuid.get(guid),
        scriptByGuid,
        localization,
        classIndex,
      ),
    )
    .sort((left, right) => left.relativeAssetPath.localeCompare(right.relativeAssetPath, "zh-Hans"));

  if (shouldWriteSemantics) {
    const catalog = buildSemanticsCatalog(items, localization);
    writeJson(semanticsPath, catalog);
    console.log(`Wrote ${catalog.functions.length} reviewed-function drafts to ${semanticsPath}`);
    console.log("Review the catalog, then run the command without --write-semantics.");
    return;
  }

  const semantics = readSemanticsCatalog();
  const now = new Date().toISOString();
  const seenIds = new Set();
  const entries = items.map((item) =>
    buildEntry(item, groupLabelToId, now, seenIds, localization, semantics),
  );

  validateGeneratedEntries(
    entries,
    items,
    nonAddressableAssets,
    addressableGuids.length,
    semantics,
  );

  const existing = readExistingEntries();
  const merged = mergeExistingEntries(entries, existing, now);
  validateMergedEntries(merged, existing, addressableGuids.length);
  const runId = timestamp();
  const runDir = join(reportRoot, runId);
  const snapshot = buildSourceSnapshot(items);
  const report = buildSyncReport({
    addressableCount: addressableGuids.length,
    existing,
    items,
    merged,
    nonAddressableAssets,
    runId,
    snapshot,
  });
  writeRunArtifacts(runDir, report, snapshot, items, merged);

  if (shouldApply) {
    applyDatabaseUpdate({
      entries: merged.entries,
      nextTemplate,
      runDir,
      snapshot,
    });
  }

  console.log(
    `${shouldApply ? "Synced" : "Analyzed"} ${entries.length} APC function entries`,
  );
  console.log(
    `Preserved ${merged.preserved.length}, changed ${merged.changed.length}, added ${merged.added.length}, removed ${merged.removed.length}`,
  );
  console.log(`Addressable APC functions: ${addressableGuids.length}`);
  console.log(`Skipped non-addressable APC functions: ${nonAddressableAssets.length}`);
  console.log(`Review report: ${join(runDir, "review.md")}`);
  if (!shouldApply) {
    console.log("Dry run only. Re-run with --apply after reviewing the report.");
  }
  for (const skipped of nonAddressableAssets) {
    console.log(`Skipped: ${relative(unityProject, skipped)}`);
  }
}

function ensureTemplateGroups(template) {
  const next = JSON.parse(JSON.stringify(template));
  const groups = Array.isArray(next.groupOptions) ? next.groupOptions : [];
  const additions = [
    {
      id: "group-apc-custom-ui",
      label: "自定义 UI",
      translations: { zh: "自定义 UI" },
    },
    {
      id: "group-apc-igp",
      label: "IGP",
      translations: { zh: "IGP" },
    },
  ];
  for (const addition of additions) {
    const existing = groups.find(
      (group) => group.id === addition.id || group.label === addition.label,
    );
    if (existing) {
      existing.id = addition.id;
      existing.label = addition.label;
      existing.translations = {
        ...(existing.translations || {}),
        zh: addition.label,
      };
    } else {
      groups.push(addition);
    }
  }
  next.groupOptions = groups;
  return next;
}

function buildClassIndex(rootPath) {
  const index = new Map();
  for (const path of walkFiles(rootPath, ".cs")) {
    const text = readFileSync(path, "utf8");
    const regex =
      /\b(?:public|protected|internal|private)?\s*(?:abstract|sealed|partial)?\s*class\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*<[^>{}]+>)?\s*(?:\:\s*([A-Za-z_][A-Za-z0-9_.<>]*))?/g;
    for (const match of text.matchAll(regex)) {
      const baseClass = trimText(match[2]).split(/[.<]/)[0];
      index.set(match[1], {
        baseClass,
        className: match[1],
        path,
        text,
      });
    }
  }
  return index;
}

function rawClassNameFromAsset(text) {
  const identifier = trimText(scalarField(text, "m_EditorClassIdentifier"));
  if (identifier) {
    const value = identifier.split(":").pop();
    if (value) return value.trim();
  }
  return trimText(scalarField(text, "m_Name"));
}

function findPrimaryClassName(scriptText, expectedClassName) {
  const names = [...scriptText.matchAll(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/g)].map(
    (match) => match[1],
  );
  if (names.includes(expectedClassName)) return expectedClassName;
  const normalized = expectedClassName.replace(/^C_/, "");
  if (names.includes(normalized)) return normalized;
  return names.find((name) => name.startsWith("BuildInFunction_")) || names[0] || "";
}

function resolveSourceChain(className, classIndex, fallbackPath) {
  const result = [];
  const seen = new Set();
  let current = className;
  while (current && !seen.has(current)) {
    seen.add(current);
    const item = classIndex.get(current);
    if (!item) break;
    result.push(item);
    current = item.baseClass;
  }
  if (!result.length) {
    result.push({
      baseClass: "",
      className,
      path: fallbackPath,
      text: readFileSync(fallbackPath, "utf8"),
    });
  }
  return result;
}

function resolveRunMode(assetText, sourceChain) {
  for (const source of sourceChain) {
    const override = matchFirst(
      source.text,
      /override\s+RunableMode\s+RunMode\s*=>\s*RunableMode\.(Async|Sync)/,
    );
    if (override === "Async") return 0;
    if (override === "Sync") return 1;
  }
  return integerField(assetText, "runMode", 0);
}

function mergeRuntimeParameters(uiVariables, formalParameters) {
  const result = uiVariables.map((variable) => ({ ...variable }));
  for (const definition of formalParameters) {
    const index = result.findIndex(
      (variable) => variable.name === definition.name,
    );
    if (index < 0) {
      result.push({ ...definition });
      continue;
    }
    if (
      !hasExplicitConstraint(result[index]) &&
      hasExplicitConstraint(definition)
    ) {
      result[index] = {
        ...result[index],
        type: definition.type,
        allowAllTypes: definition.allowAllTypes,
        allowListTypesOnly: definition.allowListTypesOnly,
        allowedTypes: definition.allowedTypes,
      };
    }
  }
  return result;
}

function hasExplicitConstraint(variable) {
  if (!variable) return false;
  if (String(variable.allowAllTypes || "0") === "1") return true;
  if (String(variable.allowListTypesOnly || "0") === "1") return true;
  if (Number(variable.type || 0) !== 0) return true;
  return decodeAllowedTypes(variable.allowedTypes).some((type) => type !== 0);
}

function parseSerializedDiscriminators(text) {
  const ignored = new Set([
    "m_ObjectHideFlags",
    "m_CorrespondingSourceObject",
    "m_PrefabInstance",
    "m_PrefabAsset",
    "m_GameObject",
    "m_Enabled",
    "m_EditorHideFlags",
    "m_Script",
    "m_Name",
    "m_EditorClassIdentifier",
    "functionState",
    "functionExecutionType",
    "runMode",
    "FunctionID",
    "DisplayName",
    "HasReturn",
    "ShowInInspection",
    "FunctionDescription",
    "FunctionDescriptionChineseContent",
    "FormalParameters",
    "AllFormalParametersTypesConsistent",
    "FunctionUIInitConfig",
    "UIGroups",
    "SecondaryGroups",
    "SecondaryGroupConfigs",
    "ResourceDependentConfigs",
    "references",
  ]);
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^  ([A-Za-z_][A-Za-z0-9_]*):\s*(.*?)\s*$/);
    if (!match || ignored.has(match[1])) continue;
    const value = trimText(unquote(match[2]));
    if (!value || value.startsWith("{") || value.startsWith("[")) continue;
    if (value.length > 120) continue;
    result[match[1]] = value;
  }
  return result;
}

function extractSourceEvidence(sourceChain) {
  const evidenceSources = [];
  for (const source of sourceChain) {
    const text = stripEditorOnlySource(source.text);
    evidenceSources.push({ ...source, text });
    if (/\b(?:SyncRunLogical|RunLogical)\s*\(/.test(text)) break;
  }
  const texts = evidenceSources.map((source) => source.text);
  const combined = texts.join("\n");
  const methods = [];
  if (/\bSyncRunLogical\s*\(/.test(combined)) methods.push("SyncRunLogical");
  if (/\bRunLogical\s*\(/.test(combined)) methods.push("RunLogical");
  const ignoredCalls = new Set([
    "GetInputVariable",
    "GetFloatValue",
    "GetStringValue",
    "Mathf.Clamp",
    "Mathf.Clamp01",
    "Mathf.FloorToInt",
    "string.IsNullOrWhiteSpace",
    "string.IsNullOrEmpty",
  ]);
  const calls = [];
  for (const match of combined.matchAll(
    /\b([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)+)\s*\(/g,
  )) {
    const call = match[1];
    if (!ignoredCalls.has(call) && !calls.includes(call)) calls.push(call);
    if (calls.length >= 20) break;
  }
  const guards = [];
  for (const line of combined.split(/\r?\n/)) {
    const trimmed = trimText(line);
    if (
      (/^if\s*\(/.test(trimmed) || trimmed.includes("return null")) &&
      !guards.includes(trimmed)
    ) {
      guards.push(trimmed);
    }
    if (guards.length >= 12) break;
  }
  return {
    calls,
    guards,
    methods,
    sourceFiles: sourceChain.map((source) =>
      toUnityPath(relative(unityProject, source.path)),
    ),
  };
}

function stripEditorOnlySource(text) {
  const lines = String(text || "").split(/\r?\n/);
  const result = [];
  let editorDepth = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^#if\s+UNITY_EDITOR\b/.test(trimmed)) {
      editorDepth++;
      continue;
    }
    if (editorDepth > 0 && /^#if\b/.test(trimmed)) {
      editorDepth++;
      continue;
    }
    if (editorDepth > 0 && /^#endif\b/.test(trimmed)) {
      editorDepth--;
      continue;
    }
    if (editorDepth === 0) result.push(line);
  }
  return result.join("\n");
}

function buildSemanticsCatalog(items, localization) {
  return {
    version: 1,
    source: {
      addressableGroup: toUnityPath(relative(unityProject, addressableGroupPath)),
      functionRoot: toUnityPath(relative(unityProject, functionRoot)),
    },
    functions: items.map((item) => {
      const meaning = describeFunction(item);
      const inputDescriptions = {};
      for (const variable of item.inputVariables.filter((value) => value.name)) {
        inputDescriptions[variable.name] = parameterRow(
          variable,
          item,
          "input",
          localization,
          "",
        ).description;
      }
      for (const group of item.flexibleGroups) {
        inputDescriptions[group.groupKey] = flexibleGroupRow(
          group,
          item,
          "",
        ).description;
      }
      const outputDescriptions = {};
      if (item.hasReturn) {
        for (const variable of item.outputVariables.filter((value) => value.name)) {
          outputDescriptions[variable.name] = parameterRow(
            variable,
            item,
            "output",
            localization,
            "",
          ).description;
        }
      }
      return {
        assetPath: item.unityRelativePath,
        description: reviewedBehaviorDescription(item, meaning.description),
        evidence: {
          ...item.evidence,
          serializedDiscriminators: item.serializedDiscriminators,
        },
        functionId: item.functionId || item.guid,
        guid: item.guid,
        inputDescriptions,
        outputDescriptions,
        reviewed: true,
        reviewMethod: "asset-and-source",
        scriptPath: toUnityPath(relative(unityProject, item.scriptPath)),
        title: meaning.title,
      };
    }),
  };
}

function reviewedBehaviorDescription(item, description) {
  const sentences = [normalizeSentence(description)];
  if (item.hasReturn && item.outputVariables.length) {
    const names = item.outputVariables
      .map((variable) => variable.name)
      .filter(Boolean)
      .map((name) => outputDisplayName(name))
      .join("、");
    sentences.push(`执行结果通过${names || "返回参数"}提供给后续代码块。`);
  } else if (item.runMode === 0) {
    sentences.push("该函数以异步模式运行，代码链会等待异步操作结束后继续。");
  } else if (item.evidence.guards.length) {
    sentences.push("当必要对象、运行环境或输入无效时，函数会按源码保护逻辑直接结束。");
  } else {
    sentences.push("该函数执行完成后不产生返回参数。");
  }
  return [...new Set(sentences.filter(Boolean))].join("");
}

function outputDisplayName(name) {
  const exact = {
    ActorEntity: "行动实体",
    Button: "UI 按钮",
    Container: "UI 容器",
    Content: "内容",
    Count: "数量",
    FreeObject: "自由物体",
    HasActorEntity: "是否命中行动实体",
    HasFreeObject: "是否命中自由物体",
    HasPlayer: "是否命中玩家",
    HasTile: "是否命中瓦片",
    HasTileEntity: "是否命中实体瓦片",
    HitNormal: "命中法线",
    HitNormalList: "命中法线列表",
    HitPoint: "命中点",
    HitPointList: "命中点列表",
    Id: "ID",
    Image: "UI 图片",
    IsSuccess: "是否成功",
    List: "列表",
    Name: "名称",
    ObjectList: "对象列表",
    Player: "玩家",
    Position: "位置",
    Rank: "排名",
    Result: "结果",
    Score: "分数",
    Text: "UI 文本",
    Tile: "瓦片",
    TileEntity: "实体瓦片",
    UIComponent: "UI 组件",
    User: "用户",
    Value: "值",
  };
  return exact[name] || name;
}

function readSemanticsCatalog() {
  assertFile(semanticsPath, "Reviewed APC semantics catalog");
  const catalog = readJson(semanticsPath);
  if (catalog.version !== 1 || !Array.isArray(catalog.functions)) {
    throw new Error(`Unsupported semantics catalog: ${semanticsPath}`);
  }
  const result = new Map();
  for (const item of catalog.functions) {
    if (!item.guid || result.has(item.guid)) {
      throw new Error(`Duplicate or missing semantics GUID: ${item.guid || "<empty>"}`);
    }
    if (
      item.reviewed !== true ||
      item.reviewMethod !== "asset-and-source" ||
      !trimText(item.title) ||
      !trimText(item.description)
    ) {
      throw new Error(`Incomplete reviewed semantics for GUID: ${item.guid}`);
    }
    const sentenceCount = (item.description.match(/[。！？]/g) || []).length;
    if (sentenceCount < 2 || sentenceCount > 4) {
      throw new Error(
        `Reviewed description must contain 2-4 sentences: ${item.assetPath}`,
      );
    }
    result.set(item.guid, item);
  }
  return result;
}

function readExistingEntries() {
  const result = [];
  if (!existsSync(entriesDir)) return result;
  for (const folder of childFolders(entriesDir)) {
    const entryPath = join(folder, "entry.json");
    const zhPath = join(folder, "zh.json");
    if (!existsSync(entryPath) || !existsSync(zhPath)) continue;
    const entry = readJson(entryPath);
    const zh = readJson(zhPath);
    result.push({
      entry,
      folder,
      functionId: trimText(zh?.values?.ID),
      id: entry.id,
      zh,
    });
  }
  return result;
}

function mergeExistingEntries(generated, existing, now) {
  const existingByFunctionId = new Map();
  for (const item of existing) {
    if (!item.functionId || existingByFunctionId.has(item.functionId)) {
      throw new Error(`Duplicate or missing existing FunctionID: ${item.functionId}`);
    }
    existingByFunctionId.set(item.functionId, item);
  }
  const usedExistingIds = new Set();
  const entries = [];
  const preserved = [];
  const changed = [];
  const added = [];
  for (const generatedItem of generated) {
    const functionId = trimText(generatedItem.zh.values.ID);
    const current = existingByFunctionId.get(functionId);
    if (!current) {
      added.push(generatedItem.id);
      entries.push(generatedItem);
      continue;
    }
    if (usedExistingIds.has(current.id)) {
      throw new Error(`Existing entry matched more than once: ${current.id}`);
    }
    usedExistingIds.add(current.id);
    const next = {
      ...generatedItem,
      id: current.id,
      entry: {
        ...generatedItem.entry,
        createdAt: current.entry.createdAt || now,
        id: current.id,
      },
    };
    const same = entryContentEqual(current, next);
    next.entry.updatedAt = same
      ? current.entry.updatedAt || current.entry.createdAt || now
      : now;
    (same ? preserved : changed).push(current.id);
    entries.push(next);
  }
  const removed = existing
    .filter((item) => !usedExistingIds.has(item.id))
    .map((item) => ({
      functionId: item.functionId,
      id: item.id,
      title: item.zh.title,
    }));
  return { added, changed, entries, preserved, removed };
}

function validateMergedEntries(merged, existing, expectedCount) {
  if (merged.entries.length !== expectedCount) {
    throw new Error(
      `Merged entry count mismatch: ${merged.entries.length}, expected ${expectedCount}`,
    );
  }
  const ids = new Set();
  const functionIds = new Set();
  const existingById = new Map(existing.map((item) => [item.id, item]));
  for (const item of merged.entries) {
    if (ids.has(item.id)) throw new Error(`Duplicate merged entry ID: ${item.id}`);
    ids.add(item.id);
    const functionId = trimText(item.zh?.values?.ID);
    if (!functionId || functionIds.has(functionId)) {
      throw new Error(`Duplicate or missing merged FunctionID: ${functionId}`);
    }
    functionIds.add(functionId);
    const current = existingById.get(item.id);
    if (current && item.entry.createdAt !== current.entry.createdAt) {
      throw new Error(`Existing createdAt was not preserved: ${item.id}`);
    }
  }
}

function entryContentEqual(current, next) {
  const currentEntry = {
    ...current.entry,
    createdAt: undefined,
    updatedAt: undefined,
  };
  const nextEntry = {
    ...next.entry,
    createdAt: undefined,
    updatedAt: undefined,
  };
  return (
    stableStringify(currentEntry) === stableStringify(nextEntry) &&
    stableStringify(current.zh) === stableStringify(next.zh)
  );
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function buildSourceSnapshot(items) {
  const paths = new Set([
    addressableGroupPath,
    sharedTablePath,
    zhTablePath,
    join(
      unityProject,
      "Assets",
      "Scripts",
      "Abya",
      "Runtime",
      "AP Code",
      "AP Code.cs",
    ),
    join(
      unityProject,
      "Assets",
      "Scripts",
      "Abya",
      "Runtime",
      "AP Code",
      "Function",
      "APCFunctionBase.cs",
    ),
  ]);
  for (const item of items) {
    paths.add(item.assetPath);
    for (const source of item.sourceChain) paths.add(source.path);
  }
  const files = [...paths]
    .sort()
    .map((path) => ({
      hash: fileHash(path),
      path: toUnityPath(relative(unityProject, path)),
    }));
  return {
    algorithm: "sha256",
    files,
    signature: createHash("sha256")
      .update(files.map((file) => `${file.path}:${file.hash}`).join("\n"))
      .digest("hex"),
  };
}

function assertSnapshotUnchanged(snapshot) {
  for (const file of snapshot.files) {
    const path = join(unityProject, ...file.path.split("/"));
    if (!existsSync(path) || fileHash(path) !== file.hash) {
      throw new Error(`Unity source changed during analysis: ${file.path}`);
    }
  }
}

function fileHash(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function buildSyncReport({
  addressableCount,
  existing,
  items,
  merged,
  nonAddressableAssets,
  runId,
  snapshot,
}) {
  const byGroup = countBy(items, (item) => item.topFolder);
  const byState = countBy(items, (item) => stateValue(item.functionState));
  const byExecution = countBy(items, (item) =>
    executionTypeValue(item.functionExecutionType),
  );
  const byRunMode = countBy(items, (item) =>
    item.runMode === 0 ? "Async" : "Sync",
  );
  const changedDetails = buildChangedDetails(existing, merged);
  return {
    addressableCount,
    added: merged.added,
    byExecution,
    byGroup,
    byRunMode,
    byState,
    changed: merged.changed,
    changedDetails,
    existingCount: existing.length,
    finalCount: merged.entries.length,
    nonAddressableAssets: nonAddressableAssets.map((path) =>
      toUnityPath(relative(unityProject, path)),
    ),
    preserved: merged.preserved,
    removed: merged.removed,
    runId,
    snapshotSignature: snapshot.signature,
  };
}

function buildChangedDetails(existing, merged) {
  const existingById = new Map(existing.map((item) => [item.id, item]));
  const changed = new Set(merged.changed);
  const result = [];
  for (const next of merged.entries) {
    if (!changed.has(next.id)) continue;
    const current = existingById.get(next.id);
    if (!current) continue;
    const fields = [];
    const comparisons = [
      ["标题", current.zh.title, next.zh.title],
      [
        "功能说明",
        current.zh.values.FunctionDescription,
        next.zh.values.FunctionDescription,
      ],
      [
        "执行端",
        current.zh.values.FunctionExecutionType,
        next.zh.values.FunctionExecutionType,
      ],
      ["运行模式", current.zh.values.RunableMode, next.zh.values.RunableMode],
      ["状态", current.zh.values.State, next.zh.values.State],
      ["分组", current.entry.groupIds, next.entry.groupIds],
    ];
    for (const [label, before, after] of comparisons) {
      if (stableStringify(before) !== stableStringify(after)) fields.push(label);
    }
    const inputBeforeStructure = parameterStructure(
      current.zh.values.InputParameters,
    );
    const inputAfterStructure = parameterStructure(next.zh.values.InputParameters);
    if (
      stableStringify(inputBeforeStructure) !==
      stableStringify(inputAfterStructure)
    ) {
      fields.push("输入参数签名");
    } else if (
      stableStringify(current.zh.values.InputParameters) !==
      stableStringify(next.zh.values.InputParameters)
    ) {
      fields.push("输入参数说明");
    }
    const outputBeforeStructure = parameterStructure(
      current.zh.values.OnputParameters,
    );
    const outputAfterStructure = parameterStructure(next.zh.values.OnputParameters);
    if (
      stableStringify(outputBeforeStructure) !==
      stableStringify(outputAfterStructure)
    ) {
      fields.push("输出参数签名");
    } else if (
      stableStringify(current.zh.values.OnputParameters) !==
      stableStringify(next.zh.values.OnputParameters)
    ) {
      fields.push("输出参数说明");
    }
    result.push({
      fields,
      functionId: next.zh.values.ID,
      id: next.id,
      inputAfter: parameterSignature(next.zh.values.InputParameters),
      inputBefore: parameterSignature(current.zh.values.InputParameters),
      outputAfter: parameterSignature(next.zh.values.OnputParameters),
      outputBefore: parameterSignature(current.zh.values.OnputParameters),
      title: next.zh.title,
      executionAfter: next.zh.values.FunctionExecutionType,
      executionBefore: current.zh.values.FunctionExecutionType,
      runModeAfter: next.zh.values.RunableMode ? "Async" : "Sync",
      runModeBefore: current.zh.values.RunableMode ? "Async" : "Sync",
    });
  }
  return result;
}

function parameterSignature(parameters) {
  if (!Array.isArray(parameters) || parameters.length === 0) return "无";
  return parameters
    .map((parameter) => `${parameter.name}:${parameter.type}`)
    .join(", ");
}

function parameterStructure(parameters) {
  if (!Array.isArray(parameters)) return [];
  return parameters.map((parameter) => ({
    name: parameter.name,
    type: parameter.type,
  }));
}

function countBy(items, selector) {
  const result = {};
  for (const item of items) {
    const key = selector(item);
    result[key] = (result[key] || 0) + 1;
  }
  return result;
}

function writeRunArtifacts(runDir, report, snapshot, items, merged) {
  mkdirSync(runDir, { recursive: true });
  writeJson(join(runDir, "changes.json"), report);
  writeJson(join(runDir, "source-snapshot.json"), snapshot);
  writeJson(
    join(runDir, "index.json"),
    items.map((item, index) => ({
      assetGuid: item.guid,
      assetPath: item.unityRelativePath,
      evidence: item.evidence,
      functionId: item.functionId || item.guid,
      group: unityGroupToTemplateLabel[item.topFolder] || "实用",
      runMode: item.runMode === 0 ? "Async" : "Sync",
      scriptClassName: item.scriptClassName,
      scriptPath: toUnityPath(relative(unityProject, item.scriptPath)),
      serializedDiscriminators: item.serializedDiscriminators,
      state: stateValue(item.functionState),
      title: merged.entries[index]?.zh?.title || "",
    })),
  );
  writeFileSync(
    join(runDir, "review.md"),
    buildReviewMarkdown(report, items, merged),
    "utf8",
  );
  writeFunctionReviewFiles(runDir, report, items, merged);
}

function writeFunctionReviewFiles(runDir, report, items, merged) {
  const target = join(runDir, "functions");
  mkdirSync(target, { recursive: true });
  const added = new Set(report.added);
  const changed = new Set(report.changed);
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const entry = merged.entries[index];
    const status = added.has(entry.id)
      ? "新增"
      : changed.has(entry.id)
        ? "已更新"
        : "未变化";
    const filename = `${String(index + 1).padStart(3, "0")}-${safeFileName(entry.zh.title).slice(0, 64)}-${hash(item.guid, 6)}.md`;
    const lines = [
      `# ${entry.zh.title}`,
      "",
      `- 审查状态：${status}`,
      `- Function ID：\`${entry.zh.values.ID}\``,
      `- 资产：\`${item.unityRelativePath}\``,
      `- 脚本：\`${toUnityPath(relative(unityProject, item.scriptPath))}\``,
      `- 源码继承链：${item.evidence.sourceFiles.map((path) => `\`${path}\``).join(" -> ")}`,
      `- 分组：${unityGroupToTemplateLabel[item.topFolder] || "实用"}`,
      `- 状态 / 执行端 / 模式：${entry.zh.values.State} / ${entry.zh.values.FunctionExecutionType} / ${entry.zh.values.RunableMode ? "Async" : "Sync"}`,
      `- 序列化分支：${Object.keys(item.serializedDiscriminators).length ? JSON.stringify(item.serializedDiscriminators) : "无"}`,
      `- 运行入口：${item.evidence.methods.join("、") || "继承或默认入口"}`,
      `- 关键调用：${item.evidence.calls.join("、") || "未提取到外部调用"}`,
      "",
      "## 行为说明",
      "",
      entry.zh.values.FunctionDescription,
      "",
      "## 输入参数",
      "",
      ...(entry.zh.values.InputParameters.length
        ? entry.zh.values.InputParameters.map(
            (parameter) =>
              `- \`${parameter.name}\`（${parameter.type}）：${parameter.description}`,
          )
        : ["- 无"]),
      "",
      "## 输出参数",
      "",
      ...(entry.zh.values.OnputParameters.length
        ? entry.zh.values.OnputParameters.map(
            (parameter) =>
              `- \`${parameter.name}\`（${parameter.type}）：${parameter.description}`,
          )
        : ["- 无"]),
      "",
    ];
    writeFileSync(join(target, filename), lines.join("\n"), "utf8");
  }
}

function buildReviewMarkdown(report, items, merged) {
  const lines = [
    "# APC Function Sync Review",
    "",
    `- Run: ${report.runId}`,
    `- Addressable functions: ${report.addressableCount}`,
    `- Existing entries: ${report.existingCount}`,
    `- Final entries: ${report.finalCount}`,
    `- Preserved: ${report.preserved.length}`,
    `- Changed: ${report.changed.length}`,
    `- Added: ${report.added.length}`,
    `- Removed: ${report.removed.length}`,
    `- Source snapshot: \`${report.snapshotSignature}\``,
    "",
    "## Counts",
    "",
    `- Groups: ${formatCounts(report.byGroup)}`,
    `- States: ${formatCounts(report.byState)}`,
    `- Execution: ${formatCounts(report.byExecution)}`,
    `- Run modes: ${formatCounts(report.byRunMode)}`,
    "",
    "## Removed",
    "",
  ];
  if (report.removed.length) {
    for (const item of report.removed) {
      lines.push(`- ${item.title} (\`${item.functionId}\`, \`${item.id}\`)`);
    }
  } else {
    lines.push("- None");
  }
  lines.push("", "## Skipped Non-Addressable Assets", "");
  if (report.nonAddressableAssets.length) {
    for (const path of report.nonAddressableAssets) lines.push(`- \`${path}\``);
  } else {
    lines.push("- None");
  }
  lines.push("", "## Structural Changes", "");
  const structural = report.changedDetails.filter((item) =>
    item.fields.some((field) =>
      [
        "输入参数签名",
        "输出参数签名",
        "执行端",
        "运行模式",
        "状态",
        "分组",
      ].includes(field),
    ),
  );
  if (structural.length) {
    for (const item of structural) {
      lines.push(
        `- ${item.title}（\`${item.functionId}\`）：${item.fields.join("、")}；输入 \`${item.inputBefore}\` -> \`${item.inputAfter}\`；输出 \`${item.outputBefore}\` -> \`${item.outputAfter}\`；执行端 ${item.executionBefore} -> ${item.executionAfter}；模式 ${item.runModeBefore} -> ${item.runModeAfter}`,
      );
    }
  } else {
    lines.push("- None");
  }
  lines.push("", "## Function Review", "");
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const entry = merged.entries[index];
    lines.push(
      `### ${index + 1}. ${entry.zh.title}`,
      "",
      `- Function ID: \`${entry.zh.values.ID}\``,
      `- Asset: \`${item.unityRelativePath}\``,
      `- Script: \`${toUnityPath(relative(unityProject, item.scriptPath))}\``,
      `- Source chain: ${item.evidence.sourceFiles.map((path) => `\`${path}\``).join(" -> ")}`,
      `- Group: ${unityGroupToTemplateLabel[item.topFolder] || "实用"}`,
      `- State / execution / mode: ${entry.zh.values.State} / ${entry.zh.values.FunctionExecutionType} / ${entry.zh.values.RunableMode ? "Async" : "Sync"}`,
      `- Serialized branch: ${Object.keys(item.serializedDiscriminators).length ? JSON.stringify(item.serializedDiscriminators) : "None"}`,
      `- Entry methods: ${item.evidence.methods.join(", ") || "inherited/default"}`,
      `- Key calls: ${item.evidence.calls.join(", ") || "None extracted"}`,
      "",
      entry.zh.values.FunctionDescription,
      "",
      "Inputs:",
      ...(entry.zh.values.InputParameters.length
        ? entry.zh.values.InputParameters.map(
            (parameter) =>
              `- \`${parameter.name}\` (${parameter.type}): ${parameter.description}`,
          )
        : ["- None"]),
      "",
      "Outputs:",
      ...(entry.zh.values.OnputParameters.length
        ? entry.zh.values.OnputParameters.map(
            (parameter) =>
              `- \`${parameter.name}\` (${parameter.type}): ${parameter.description}`,
          )
        : ["- None"]),
      "",
    );
  }
  return `${lines.join("\n")}\n`;
}

function formatCounts(value) {
  return Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right, "zh-Hans"))
    .map(([key, count]) => `${key}=${count}`)
    .join(", ");
}

function applyDatabaseUpdate({ entries, nextTemplate, runDir, snapshot }) {
  assertSnapshotUnchanged(snapshot);
  const backupDir = join(runDir, "backup");
  const backupEntries = join(backupDir, "entries");
  const backupTemplate = join(backupDir, "template.json");
  mkdirSync(backupDir, { recursive: true });
  if (existsSync(entriesDir)) cpSync(entriesDir, backupEntries, { recursive: true });
  copyFileSync(templatePath, backupTemplate);

  const stageEntries = join(runDir, "staging-entries");
  const stageTemplate = join(runDir, "staging-template.json");
  writeEntriesToDirectory(stageEntries, entries);
  writeJson(stageTemplate, {
    ...nextTemplate,
    updatedAt: new Date().toISOString(),
  });
  validateWrittenEntries(stageEntries, entries.length);
  assertSnapshotUnchanged(snapshot);

  const previousEntries = `${entriesDir}.previous-${basename(runDir)}`;
  const previousTemplate = `${templatePath}.previous-${basename(runDir)}`;
  assertInside(resolve(previousEntries), resolve(libraryDir));
  assertInside(resolve(previousTemplate), resolve(libraryDir));
  rmSync(previousEntries, { recursive: true, force: true });
  rmSync(previousTemplate, { force: true });

  let entriesMoved = false;
  let templateMoved = false;
  try {
    if (existsSync(entriesDir)) {
      renameSync(entriesDir, previousEntries);
      entriesMoved = true;
    }
    renameSync(stageEntries, entriesDir);
    renameSync(templatePath, previousTemplate);
    templateMoved = true;
    renameSync(stageTemplate, templatePath);
    rmSync(previousEntries, { recursive: true, force: true });
    rmSync(previousTemplate, { force: true });
  } catch (error) {
    if (existsSync(entriesDir) && entriesMoved) {
      rmSync(entriesDir, { recursive: true, force: true });
    }
    if (entriesMoved && existsSync(previousEntries)) {
      renameSync(previousEntries, entriesDir);
    }
    if (templateMoved) {
      if (existsSync(templatePath)) rmSync(templatePath, { force: true });
      if (existsSync(previousTemplate)) renameSync(previousTemplate, templatePath);
    }
    throw error;
  }
}

function writeEntriesToDirectory(target, entries) {
  assertInside(resolve(target), resolve(libraryDir));
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const item of entries) {
    const folder = join(target, item.id);
    mkdirSync(folder, { recursive: true });
    writeJson(join(folder, "entry.json"), item.entry);
    writeJson(join(folder, "zh.json"), item.zh);
  }
}

function validateWrittenEntries(target, expectedCount) {
  const folders = childFolders(target);
  if (folders.length !== expectedCount) {
    throw new Error(
      `Staged entry count mismatch: ${folders.length}, expected ${expectedCount}`,
    );
  }
  for (const folder of folders) {
    readJson(join(folder, "entry.json"));
    readJson(join(folder, "zh.json"));
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function parseFunctionAsset(
  guid,
  assetPath,
  scriptByGuid,
  localization,
  classIndex,
) {
  const text = readFileSync(assetPath, "utf8");
  const lines = text.split(/\r?\n/);
  const scriptGuid = matchFirst(text, /m_Script:\s*\{fileID:\s*11500000,\s*guid:\s*([0-9a-fA-F]+),/);
  const scriptPath = scriptByGuid.get(scriptGuid);
  if (!scriptPath) {
    throw new Error(`Script not found for ${assetPath}: ${scriptGuid}`);
  }
  const scriptText = readFileSync(scriptPath, "utf8");
  const scriptClassName = findPrimaryClassName(scriptText, rawClassNameFromAsset(text));
  const sourceChain = resolveSourceChain(scriptClassName, classIndex, scriptPath);
  const relativeAssetPath = relative(functionRoot, assetPath);
  const unityRelativePath = toUnityPath(relative(unityProject, assetPath));
  const rawName = scalarField(text, "m_Name") || basename(assetPath, ".asset");
  const className = rawName.replace(/^C_/, "").replace(/^BuildInFunction_/, "");
  const topFolder = relativeAssetPath.split(/[\\/]/)[0];
  const pathParts = relativeAssetPath.split(/[\\/]/).slice(0, -1);
  const menuTitle = getCreateAssetMenuTitle(scriptText);
  const parameterText = getBlockLocalizedText(text, "ParameterBarInitConfig", localization);
  const functionDescriptionText =
    trimText(scalarField(text, "FunctionDescriptionChineseContent")) ||
    getBlockLocalizedText(text, "FunctionDescription", localization) ||
    parameterText;

  const inputVariables = parseVariablesFromUiBlock(lines, "ParameterBarInitConfig");
  const formalParameters = parseObjectList(getSection(lines, /^  FormalParameters:/, /^  AllFormalParametersTypesConsistent:/), [
    "VariableName",
    "Type",
    "AllowAllTypes",
    "AllowListTypesOnly",
    "AllowedTypes",
    "IsTypeBox",
  ]);
  const outputVariables = parseVariablesFromUiBlock(lines, "ReturnVariableInitConfig");
  const returnParameters = parseObjectList(getSection(lines, /^  ReturnParameters:/, /^  FunctionDescription:/), [
    "Name",
    "VariableName",
    "Type",
    "AllowAllTypes",
    "AllowListTypesOnly",
    "AllowedTypes",
  ]);
  const flexibleGroups = parseFlexibleGroups(lines);
  const runtimeInputVariables = mergeRuntimeParameters(inputVariables, formalParameters);
  const runMode = resolveRunMode(text, sourceChain);
  const serializedDiscriminators = parseSerializedDiscriminators(text);
  const evidence = extractSourceEvidence(sourceChain);

  return {
    guid,
    assetPath,
    className,
    displayNameFromAsset: trimText(scalarField(text, "DisplayName")),
    functionDescriptionText,
    functionExecutionType: integerField(text, "functionExecutionType", 1),
    evidence,
    functionId: trimText(scalarField(text, "FunctionID")),
    functionState: integerField(text, "functionState", 0),
    hasReturn: integerField(text, "HasReturn", 0) === 1,
    inputVariables: runtimeInputVariables,
    isClientVariant: basename(assetPath).startsWith("C_"),
    menuTitle,
    outputVariables: outputVariables.length ? outputVariables : returnParameters,
    parameterText,
    pathParts,
    rawName,
    relativeAssetPath,
    runMode,
    scriptClassName,
    scriptPath,
    scriptText,
    serializedDiscriminators,
    sourceChain,
    topFolder,
    unityRelativePath,
    flexibleGroups,
  };
}

function buildEntry(item, groupLabelToId, now, seenIds, localization, semantics) {
  const semantic = semantics.get(item.guid);
  if (!semantic) {
    throw new Error(`Reviewed semantics missing for ${item.relativeAssetPath} (${item.guid})`);
  }
  const meaning = {
    title: semantic.title,
    description: semantic.description,
  };
  const groupLabel = unityGroupToTemplateLabel[item.topFolder] || "实用";
  const groupId = groupLabelToId[groupLabel];
  if (!groupId) {
    throw new Error(`Template group not found: ${groupLabel} for ${item.relativeAssetPath}`);
  }

  const inputParameters = item.inputVariables
    .filter((variable) => variable.name)
    .map((variable) =>
      parameterRow(
        variable,
        item,
        "input",
        localization,
        semantic.inputDescriptions?.[variable.name],
      ),
    );
  for (const group of item.flexibleGroups) {
    inputParameters.push(
      flexibleGroupRow(
        group,
        item,
        semantic.inputDescriptions?.[group.groupKey],
      ),
    );
  }
  const outputParameters = item.hasReturn
    ? item.outputVariables
        .filter((variable) => variable.name)
        .map((variable) =>
          parameterRow(
            variable,
            item,
            "output",
            localization,
            semantic.outputDescriptions?.[variable.name],
          ),
        )
    : [];

  const entryId = uniqueEntryId(item, seenIds);
  const title = meaning.title;
  return {
    id: entryId,
    entry: {
      createdAt: now,
      groupIds: [groupId],
      id: entryId,
      templateId,
      updatedAt: now,
    },
    zh: {
      title,
      values: {
        DisplayName: title,
        FunctionDescription: meaning.description,
        FunctionExecutionType: executionTypeValue(item.functionExecutionType),
        ID: item.functionId || item.guid,
        InputParameters: inputParameters,
        OnputParameters: outputParameters,
        RunableMode: item.runMode === 0,
        State: stateValue(item.functionState),
      },
    },
    source: item,
  };
}

function describeFunction(item) {
  const customUi = describeCustomUiFunction(item);
  if (customUi) return customUi;

  const specific = describeSpecificFunction(item);
  if (specific) return specific;

  const data = describeDataFunction(item);
  if (data) return data;

  const math = describeMathFunction(item);
  if (math) return math;

  const utility = describeUtilityFunction(item);
  if (utility) return utility;

  const menuTitle = cleanMenuTitle(item.menuTitle);
  const title = menuTitle || translateIdentifier(item.className);
  return {
    title: normalizeTitle(title),
    description: buildGenericDescription(title, item),
  };
}

function describeCustomUiFunction(item) {
  const name = item.className;
  if (!name.startsWith("CustomUI_")) return null;

  const getById = {
    CustomUI_GetUIButtonByID: ["按 ID 获取 UI 按钮", "UI 按钮"],
    CustomUI_GetUIComponentByID: ["按 ID 获取 UI 组件", "UI 组件"],
    CustomUI_GetUIContainerByID: ["按 ID 获取 UI 容器", "UI 容器"],
    CustomUI_GetUIImageByID: ["按 ID 获取 UI 图片", "UI 图片"],
    CustomUI_GetUITextByID: ["按 ID 获取 UI 文本", "UI 文本"],
  };
  if (getById[name]) {
    const [title, target] = getById[name];
    return {
      title,
      description: `按组件 ID 从当前自定义 UI 注册表中查找目标${target}；找不到时返回对应类型的空值。`,
    };
  }

  const componentProperties = {
    CustomUI_SetUIComponentActive: [
      "设置 UI 组件激活状态",
      "设置 UI 节点是否激活，未激活的节点不会参与正常的界面生命周期。",
    ],
    CustomUI_SetUIComponentAlpha: [
      "设置 UI 组件透明度",
      "立即设置 UI 组件透明度，源码会把目标值限制在 0 到 1。",
    ],
    CustomUI_SetUIComponentAlphaOverTime: [
      "渐变 UI 组件透明度",
      "在指定时长内把 UI 组件透明度渐变到目标值，目标透明度会被限制在 0 到 1。",
    ],
    CustomUI_SetUIComponentDisplay: [
      "设置 UI 组件显示状态",
      "设置 UI 节点是否显示，用于隐藏或恢复界面内容而不改变组件引用。",
    ],
    CustomUI_SetUIComponentHeightRule: [
      "设置 UI 组件高度规则",
      "设置 UI 组件高度的自适应、跟随对象、百分比和像素规则，并立即交给布局系统重新计算。",
    ],
    CustomUI_SetUIComponentInteractable: [
      "设置 UI 组件可交互状态",
      "设置 UI 组件是否可以接收交互输入，适用于临时禁用按钮或其他可操作节点。",
    ],
    CustomUI_SetUIComponentMaxHeightRule: [
      "设置 UI 组件最大高度规则",
      "设置 UI 组件最大高度的自适应、跟随对象、百分比和像素限制。",
    ],
    CustomUI_SetUIComponentMaxWidthRule: [
      "设置 UI 组件最大宽度规则",
      "设置 UI 组件最大宽度的自适应、跟随对象、百分比和像素限制。",
    ],
    CustomUI_SetUIComponentMinHeightRule: [
      "设置 UI 组件最小高度规则",
      "设置 UI 组件最小高度的自适应、跟随对象、百分比和像素限制。",
    ],
    CustomUI_SetUIComponentMinWidthRule: [
      "设置 UI 组件最小宽度规则",
      "设置 UI 组件最小宽度的自适应、跟随对象、百分比和像素限制。",
    ],
    CustomUI_SetUIComponentOffset: [
      "设置 UI 组件偏移",
      "立即设置 UI 组件相对布局位置的二维偏移。",
    ],
    CustomUI_SetUIComponentOffsetOverTime: [
      "渐变 UI 组件偏移",
      "在指定时长内把 UI 组件的二维偏移渐变到目标值。",
    ],
    CustomUI_SetUIComponentOffsetXRule: [
      "设置 UI 组件横向偏移规则",
      "设置 UI 组件横向偏移的跟随对象、百分比和像素规则；空跟随值按不跟随处理。",
    ],
    CustomUI_SetUIComponentOffsetYRule: [
      "设置 UI 组件纵向偏移规则",
      "设置 UI 组件纵向偏移的跟随对象、百分比和像素规则；空跟随值按不跟随处理。",
    ],
    CustomUI_SetUIComponentParent: [
      "设置 UI 组件父节点",
      "把 UI 组件挂到指定父组件下；父组件为空时会向界面系统传入空父节点 ID。",
    ],
    CustomUI_SetUIComponentParentAnchor: [
      "设置 UI 组件父锚点",
      "设置 UI 组件相对于父节点的锚点；空锚点值默认使用中心锚点。",
    ],
    CustomUI_SetUIComponentSelfAnchor: [
      "设置 UI 组件自身锚点",
      "设置 UI 组件自身用于对齐的锚点；空锚点值默认使用中心锚点。",
    ],
    CustomUI_SetUIComponentSize: [
      "设置 UI 组件尺寸",
      "立即设置 UI 组件的二维宽高尺寸。",
    ],
    CustomUI_SetUIComponentSizeOverTime: [
      "渐变 UI 组件尺寸",
      "在指定时长内把 UI 组件的二维尺寸渐变到目标值。",
    ],
    CustomUI_SetUIComponentWidthRule: [
      "设置 UI 组件宽度规则",
      "设置 UI 组件宽度的自适应、跟随对象、百分比和像素规则，并立即交给布局系统重新计算。",
    ],
  };
  if (componentProperties[name]) {
    const [title, description] = componentProperties[name];
    return { title, description };
  }

  const imageProperties = {
    CustomUI_SetUIImageColor: [
      "设置 UI 图片颜色",
      "把颜色字符串写入指定 UI 图片，界面系统会据此更新图片着色。",
    ],
    CustomUI_SetUIImageNineGrid: [
      "设置 UI 图片九宫格状态",
      "设置指定 UI 图片是否使用九宫格拉伸显示。",
    ],
    CustomUI_SetUIImageRichSprite: [
      "设置 UI 图片 RichSprite",
      "按 RichSprite 资源标识替换指定 UI 图片当前显示的图像资源。",
    ],
  };
  if (imageProperties[name]) {
    const [title, description] = imageProperties[name];
    return { title, description };
  }

  const textProperties = {
    CustomUI_SetUITextColor: [
      "设置 UI 文本颜色",
      "把颜色字符串写入指定 UI 文本并更新文字颜色。",
    ],
    CustomUI_SetUITextContent: [
      "设置 UI 文本内容",
      "替换指定 UI 文本当前显示的字符串内容。",
    ],
    CustomUI_SetUITextFont: [
      "设置 UI 文本字体",
      "按字体标识替换指定 UI 文本使用的字体。",
    ],
    CustomUI_SetUITextHorizontalAlignment: [
      "设置 UI 文本水平对齐",
      "按对齐方式字符串设置指定 UI 文本的水平对齐规则。",
    ],
    CustomUI_SetUITextSize: [
      "设置 UI 文本字号",
      "把指定 UI 文本的字号设置为输入数值。",
    ],
    CustomUI_SetUITextVerticalAlignment: [
      "设置 UI 文本垂直对齐",
      "按对齐方式字符串设置指定 UI 文本的垂直对齐规则。",
    ],
  };
  if (textProperties[name]) {
    const [title, description] = textProperties[name];
    return { title, description };
  }

  const typedTargets = {
    CustomUI_TryGetUIButton: ["尝试获取 UI 按钮", "UI 按钮"],
    CustomUI_TryGetUIContainer: ["尝试获取 UI 容器", "UI 容器"],
    CustomUI_TryGetUIImage: ["尝试获取 UI 图片", "UI 图片"],
    CustomUI_TryGetUIText: ["尝试获取 UI 文本", "UI 文本"],
  };
  if (typedTargets[name]) {
    const [title, target] = typedTargets[name];
    return {
      title,
      description: `使用输入 UI 组件保存的 ID 查找目标${target}，并分别返回查找状态与类型化组件；失败时组件结果为空值。`,
    };
  }
  return null;
}

function describeSpecificFunction(item) {
  const name = item.className;
  const type = suffixValueType(name);
  const titleByName = {
    ActorEntity_ApplyInstantForce: "向行动实体施加瞬时力",
    ActorEntity_Generate: "生成行动实体",
    ActorEntity_IsNull: "判断行动实体是否为空",
    ActorEntity_Kill: "杀死行动实体",
    Audio_PlayBGM: "播放背景音乐",
    Audio_SetBGMBinaryStateTransitionValue: "设置双态音频过渡值",
    Audio_SetBGMBinaryStateTransitionValueOverTime: "渐变双态音频过渡值",
    Audio_SetCurrentBGMVolume: "设置当前背景音乐音量",
    Audio_SetCurrentBGMVolumeOverTime: "渐变当前背景音乐音量",
    Audio_StopAllBGM: "停止所有背景音乐",
    Audio_StopBGM: "停止指定背景音乐",
    Audio_ActorEntityPlayVFX: "在行动实体上播放音效",
    Audio_FreeObjectPlayVFX: "在自由物体上播放音效",
    Audio_PlayerPlayVFX: "在玩家上播放音效",
    Audio_PlayVFX: "播放音效",
    Audio_PlayVFXAtPosition: "在指定位置播放音效",
    Audio_TileEntityPlayVFX: "在实体瓦片上播放音效",
    Control_Break: "跳出当前循环",
    Control_Continue: "进入下一轮循环",
    Control_RunCodeBlock: "运行代码块",
    Control_RunLuaAPCode: "运行 Lua AP 代码",
    Control_SendMessage: "发送代码消息",
    Control_Shutdown: "结束当前代码链",
    Control_ShutdownCodeChain: "结束指定代码链",
    Control_StopPlayOrTest: "停止游玩或测试",
    Control_WaitForNextFrame: "等待下一帧",
    Control_WaitForSeconds: "等待指定秒数",
    FreeObject_DestoryFreeObject: "销毁自由物体",
    FreeObject_GeneratePrefab: "生成自由物体预制体",
    FreeObject_GetFreeObjectAngle: "获取自由物体角度",
    FreeObject_GetFreeObjectByName: "按名称获取自由物体",
    FreeObject_GetFreeObjectName: "获取自由物体名称",
    FreeObject_GetFreeObjectPosition: "获取自由物体位置",
    FreeObject_HasFreeObjectByName: "判断自由物体名称是否存在",
    FreeObject_LookAtFreeObject: "让自由物体朝向另一个自由物体",
    FreeObject_LookAtPlayer: "让自由物体朝向玩家",
    FreeObject_LookAtPosition: "让自由物体朝向坐标",
    FreeObject_LookAtTileEntity: "让自由物体朝向实体瓦片",
    FreeObject_MoveAroundCenter: "让自由物体绕中心移动",
    FreeObject_MoveAroundCenterInFrame: "让自由物体瞬时绕中心移动",
    FreeObject_MoveBezier: "让自由物体沿贝塞尔曲线移动",
    FreeObject_MoveFreeObject: "移动自由物体",
    FreeObject_RotateTo: "旋转自由物体到指定角度",
    FreeObject_SendMessageToFreeObject: "向自由物体发送消息",
    FreeObject_SetAngle: "设置自由物体角度",
    FreeObject_SetFreeObjectScale: "设置自由物体缩放",
    FreeObject_SetPosition: "设置自由物体位置",
    FreeObject_TranslateFreeObject: "平移自由物体",
    FreeObject_TryPlayRichSprite: "尝试播放自由物体 RichSprite",
    FreeObject_TrySetAlpha: "尝试设置自由物体透明度",
    FreeObject_TrySetColor: "尝试设置自由物体颜色",
    FreeObject_TrySetRichSpriteOffset: "尝试设置自由物体贴图偏移",
    FreeObject_TrySetRichSpriteRotate: "尝试设置自由物体贴图旋转",
    FreeObject_TrySetRichSpriteScale: "尝试设置自由物体贴图缩放",
    FreeObject_TrySetText: "尝试设置自由物体文本",
    FreeObject_TrySetTextFont: "尝试设置自由物体文本字体",
    FreeObject_TrySetTriggerActive: "尝试设置自由物体碰撞检测状态",
    GamePlay_GenerateProjectile: "生成弹射物",
    GamePlay_LevelCompleted: "结算关卡胜利",
    GamePlay_PlayerCurrentLoadEquipRunPresetCommand: "让玩家当前装备执行预设命令",
    GamePlay_RecycleProjectile: "回收弹射物",
    GamePlay_ShowLevelPlayInstruction: "显示关卡游玩说明",
    GamePlay_ShowPlayerScoreBarChartPanel: "显示玩家分数柱状图面板",
    GamePlay_ShowPlayerScorePanel: "显示玩家分数面板",
    GamePlay_ShowSettlementMenu: "显示结算界面",
    GamePlay_SwitchLevel: "切换关卡",
    IO_ReadTablePath: "读取表文件路径",
    IO_ReadTablePathToLevelTable: "读取表路径到关卡表",
    IO_ReadTableToGlobalTable: "读取表到全局表",
    IO_ReadTableToLevelTable: "读取表到关卡表",
    Output_Print: "打印调试内容",
    Player_SetControllable: "设置玩家控制状态",
    Player_SetPlayerAlpha: "设置玩家透明度",
    Plot_PlayerPlayAnim: "让玩家播放剧情动画",
    Plot_SetPlayerInputState: "设置剧情中的玩家输入状态",
    Plot_SetPlotBlackBorderDisplay: "设置剧情黑边显示",
    Plot_Title: "显示剧情标题",
    Plot_TitleAllUser: "向所有用户显示剧情标题",
    Plot_WaitPlayerPlayAnim: "等待玩家播放剧情动画",
    Plot_WaitSetPlotBlackBorderDisplay: "等待剧情黑边显示变化",
    Resource_GetRichSpriteByName: "按名称获取 RichSprite",
    Tile_GetTileFromTilemap: "从瓦片地图获取瓦片",
    Tile_TryGetPlayerDetectPointTile: "尝试获取玩家检测点瓦片",
    TileEntity_GetTileEntityByLogicalTag: "按逻辑标签获取实体瓦片",
    TileEntity_GetTileEntityPosition: "获取实体瓦片位置",
    TileEntity_SendMessageToTileEntity: "向实体瓦片发送消息",
    TileEntity_TriggerTileEntity: "触发实体瓦片",
    Tool_CompleteTask: "完成任务",
    Tool_CreateTimer: "创建计时器",
    Tool_CreatTask: "创建任务",
    Tool_GetInputContent: "获取输入内容",
    Tool_GetTimerCurrentSecounds: "获取计时器当前秒数",
    Tool_HasTimer: "判断计时器是否存在",
    Tool_RemoveTask: "移除任务",
    Tool_RemoveTimer: "移除计时器",
    Tool_SetTaskBoardDisplayState: "设置任务面板显示状态",
    Tool_SetTaskDescription: "设置任务描述",
    Tool_SetTimerDisplayState: "设置计时器显示状态",
    Tool_SetTimerDisplayTarget: "设置计时器显示对象",
    Tool_TimerPause: "暂停计时器",
    Tool_TimerSetSecound: "设置计时器秒数",
    Tool_TimerSetTitle: "设置计时器标题",
    Tool_TimerStartCountdown: "启动倒计时",
    Tool_TimerStartTiming: "启动正计时",
    User_GetUserByID: "按 ID 获取用户",
    User_GetUserByName: "按名称获取用户",
    User_GetUserID: "获取用户 ID",
    User_GetUserName: "获取用户名称",
    User_SendMessageToUser: "向用户发送消息",
    User_ReportSelfMessage: "上报当前用户消息",
    User_UserIsEmpty: "判断用户是否为空",
    IGP_GetLeaderboardTopUsers: "获取排行榜前列用户",
    IGP_GetLeaderboardUserData: "获取排行榜用户数据",
    IGP_SetCurrentLeaderboardUserScore: "设置当前用户排行榜分数",
    IGP_SetLeaderboardUserScore: "设置排行榜用户分数",
  };
  const descriptionByName = {
    ActorEntity_ApplyInstantForce: "向指定行动实体施加瞬时力，并可通过持续时间控制该力的作用窗口。",
    ActorEntity_Generate: "在指定位置生成行动实体，并把附加参数传给该实体的预置参数配置。",
    Audio_SetBGMBinaryStateTransitionValueOverTime: "向所有用户发送音频命令，在指定时长内把双态背景音乐过渡值变化到目标值。",
    Audio_SetCurrentBGMVolume: "向所有用户发送音频命令，立即设置当前背景音乐音量。",
    Audio_SetCurrentBGMVolumeOverTime: "向所有用户发送音频命令，在指定时长内把当前背景音乐音量变化到目标值。",
    Audio_ActorEntityPlayVFX: "让所有用户在指定行动实体上播放音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Audio_FreeObjectPlayVFX: "让所有用户在指定自由物体上播放音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Audio_PlayerPlayVFX: "让所有用户在指定玩家上播放音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Audio_PlayVFX: "让所有用户播放指定音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Audio_PlayVFXAtPosition: "让所有用户在指定二维位置播放音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Audio_TileEntityPlayVFX: "让所有用户在指定实体瓦片上播放音效，并把音量限制在 0 到 3；未提供有效音量时使用默认值 1。",
    Control_RunCodeBlock: "按代码块 ID 运行另一个代码块，并可把附加参数传给被调用代码块。",
    Control_RunLuaAPCode: "运行指定 Lua AP 代码，并可传入附加参数和接收返回值。",
    FreeObject_GeneratePrefab: "按预制体 ID 在指定位置生成自由物体，并返回生成出的自由物体。",
    FreeObject_HasFreeObjectByName: "按名称查找自由物体，并返回是否找到了对应对象。",
    FreeObject_TrySetRichSpriteOffset: "尝试修改自由物体上 RichSprite 的显示偏移。",
    FreeObject_TrySetRichSpriteRotate: "尝试修改自由物体上 RichSprite 的旋转角度。",
    FreeObject_TrySetRichSpriteScale: "尝试修改自由物体上 RichSprite 的缩放大小。",
    GamePlay_GenerateProjectile: "按弹射物名称生成弹射物，并把附加参数传给弹射物配置。",
    GamePlay_ShowPlayerScoreBarChartPanel: "按指定排序方向向在线用户显示分数柱状图，包含当前分数、排名、上次快照和目标分数；函数会等待所有参与者就绪或离线后关闭界面。",
    GamePlay_PlayerCurrentLoadEquipRunPresetCommand: "让指定玩家当前加载的装备执行一个预设命令，并把附加参数一并传入。",
    IO_ReadTablePath: "根据路径和名称读取表文件路径，供后续读取表数据使用。",
    IO_ReadTablePathToLevelTable: "从指定表路径读取数据，并写入关卡表。",
    IO_ReadTableToGlobalTable: "读取指定表数据，并写入全局表。",
    IO_ReadTableToLevelTable: "读取指定表数据，并写入关卡表。",
    Output_Print: "把内容输出到日志提示，并可指定普通、警告或错误类型。",
    Player_SetControllable: "设置玩家是否允许被控制，用于临时禁用或恢复玩家操作。",
    Player_SetPlayerAlpha: "设置指定玩家的显示透明度，源码会把输入值限制在 0 到 1；无法解析为 UGC 玩家时不执行修改。",
    Plot_SetPlayerInputState: "在剧情流程中设置指定用户的玩家输入是否可用。",
    User_ReportSelfMessage: "由客户端向系统上报当前用户的消息字符串，供服务端消息流程继续处理。",
    IGP_GetLeaderboardTopUsers: "异步读取指定排行榜并返回前若干名用户的 ID、昵称和分数列表；数量会向下取整并限制在 1 到 20，条件不满足或请求失败时返回空列表。",
    IGP_GetLeaderboardUserData: "异步查询指定用户在排行榜中的分数，并继续读取其排名；失败时返回失败状态、分数 0 和排名 -1。",
    IGP_SetCurrentLeaderboardUserScore: "把输入分数四舍五入为整数后，异步提交到当前桌面登录用户的指定排行榜；缺少 IGP 排行榜能力或请求失败时返回失败。",
    IGP_SetLeaderboardUserScore: "仅当输入用户 ID 等于当前桌面登录用户时，才把四舍五入后的整数分数异步提交到指定排行榜；用户不匹配或请求失败时返回失败。",
  };

  if (name === "Control_RunCodeBlock" && item.isClientVariant) {
    return {
      title: "运行代码块",
      description: "在客户端按代码块 ID 初始化并运行另一个客户端代码块，附加参数按目标输入顺序和类型复制；目标不存在、类型不匹配或执行报错时使用声明的默认返回值。",
    };
  }

  if (/^Control_Camera_/.test(name)) {
    const base = name.replace(/^Control_Camera_/, "");
    const client = item.isClientVariant ? "客户端" : "";
    const wait = base.startsWith("Wait");
    const operation = base.replace(/^Wait/, "");
    const titleMap = {
      FollowPlayer: "让相机跟随玩家",
      MoveCamera: "移动相机",
      RotateCamera: "旋转相机",
      SetCameraOffset: "设置相机偏移",
      ShakeCamera: "震动相机",
      ZoomCamera: "缩放相机",
    };
    const title = `${client}${wait ? "等待" : ""}${titleMap[operation] || translateIdentifier(operation)}`;
    return {
      title: normalizeTitle(title),
      description: `${title}，用于控制画面镜头的移动、缩放、旋转或跟随表现。`,
    };
  }

  if (/^FreeObject_GetFreeObjectParameter_/.test(name)) {
    const title = `获取自由物体${type || ""}参数`;
    return {
      title,
      description: `从指定自由物体读取一个${type || "指定类型"}参数，并返回读取是否成功和参数值。`,
    };
  }
  if (/^FreeObject_SetFreeObjectParameter/.test(name)) {
    const title = type ? `设置自由物体${type}参数` : "设置自由物体参数";
    return {
      title,
      description: `把指定参数名的值写入自由物体，供自由物体逻辑或其他代码块继续读取。`,
    };
  }
  if (/^TileEntity_GetInLogicalParameter_/.test(name)) {
    return {
      title: `获取实体瓦片输入${type}参数`,
      description: `从实体瓦片的输入逻辑参数中读取${type}值，并返回读取结果。`,
    };
  }
  if (/^TileEntity_SetOutLogicalParameter/.test(name)) {
    return {
      title: type ? `设置实体瓦片输出${type}参数` : "设置实体瓦片输出参数",
      description: "把指定值写入实体瓦片的输出逻辑参数，供后续逻辑链读取。",
    };
  }
  if (/^TileEntity_GetTileEntityParameter_/.test(name)) {
    return {
      title: `获取实体瓦片${type}参数`,
      description: `从实体瓦片读取一个${type}参数，并返回读取是否成功和参数值。`,
    };
  }
  if (/^TileEntity_SetTileEntityParameter/.test(name)) {
    return {
      title: type ? `设置实体瓦片${type}参数` : "设置实体瓦片参数",
      description: "把指定参数值写入实体瓦片，用于改变或记录该实体瓦片的自定义状态。",
    };
  }
  if (/^Player_CreatParameter/.test(name)) {
    return {
      title: type ? `创建玩家${type}参数` : "创建玩家参数",
      description: "在指定玩家身上创建一个可被后续代码块读写的自定义参数。",
    };
  }
  if (/^Player_GetParameter_/.test(name)) {
    return {
      title: `获取玩家${type}参数`,
      description: `从指定玩家身上读取一个${type}参数，并返回读取是否成功和参数值。`,
    };
  }
  if (/^Player_SetParameter/.test(name)) {
    return {
      title: type ? `设置玩家${type}参数` : "设置玩家参数",
      description: "把指定值写入玩家自定义参数，供玩家相关逻辑继续使用。",
    };
  }
  if (/^Player_State_GetValue_/.test(name)) {
    return {
      title: `获取玩家状态${type}值`,
      description: `从玩家状态数据中读取一个${type}值，并返回读取结果。`,
    };
  }
  if (/^Player_State_SetValue_/.test(name)) {
    return {
      title: `设置玩家状态${type}值`,
      description: `把${type}值写入玩家状态数据，用于记录或驱动玩家状态。`,
    };
  }

  if (/^GamePlay_(Get|Set)Projectile/.test(name) || /^GamePlay_TryGetProjectileLauncher/.test(name)) {
    return describeProjectileFunction(name, type);
  }
  if (/^GamePlay_Raycast/.test(name)) {
    return describeRaycastFunction(name);
  }
  if (/^GamePlay_(Show|Hide).+OffScreenPlayerSign$/.test(name)) {
    const show = name.includes("_Show");
    const allUser = name.includes("AllUser");
    return {
      title: `${show ? "显示" : "隐藏"}${allUser ? "所有用户" : "指定用户"}的屏幕外玩家指示`,
      description: `${show ? "让" : "让"}${allUser ? "所有用户" : "指定用户"}看到或清除指定玩家的屏幕外方向提示。`,
    };
  }
  if (/^GamePlay_(Start|Stop).+EffectUI$/.test(name) || /^GamePlay_Stop.+AllEffectUI$/.test(name)) {
    const start = name.includes("_Start");
    const allUsers = name.includes("AllUser");
    const allEffects = name.includes("AllEffectUI");
    return {
      title: `${start ? "启动" : "停止"}${allUsers ? "所有用户" : "指定用户"}${allEffects ? "的全部" : "的指定"}效果界面`,
      description: `${start ? "显示" : "关闭"}用户界面上的效果表现，可用于提示、遮罩或玩法反馈。`,
    };
  }
  if (/^GamePlay_(Get|Set)UserScore$/.test(name) || /^GamePlay_SetAllUserScore$/.test(name)) {
    const set = name.includes("_Set");
    return {
      title: `${set ? "设置" : "获取"}${name.includes("AllUser") ? "所有用户" : "用户"}分数`,
      description: `${set ? "写入" : "读取"}用户的分数数据，用于计分板、结算或玩法判定。`,
    };
  }
  if (/^GamePlay_ReportUser/.test(name)) {
    return {
      title: name.includes("Kill") ? "上报用户击杀" : "上报用户死亡",
      description: "把击杀或死亡结果写入玩法统计，用于计分和结算显示。",
    };
  }
  if (/^GamePlay_(LocalPlayerLoadEquip|PlayerUnloadCurrentEquip|LocalPlayerUnloadCurrentEquip)$/.test(name)) {
    return {
      title: name.includes("Unload") ? "卸下玩家当前装备" : "让本地玩家加载装备",
      description: "控制玩家当前装备的加载或卸下状态，影响后续装备行为。",
    };
  }

  if (titleByName[name]) {
    const title = titleByName[name];
    return {
      title,
      description: descriptionByName[name] || buildGenericDescription(title, item),
    };
  }
  return null;
}

function describeDataFunction(item) {
  const name = item.className;
  if (!name.startsWith("Data_")) return null;
  const clean = name.replace(/^Data_/, "");
  const collection = collectionInfo(clean, item);
  const valueType = suffixValueType(clean);
  const operation = dataOperation(clean);
  if (!collection || !operation) return null;

  let title = "";
  switch (operation.key) {
    case "GetCollection":
      title = `获取${collection.label}`;
      break;
    case "Create":
      title = `创建${collection.label}`;
      break;
    case "Delete":
      title = `删除${collection.label}`;
      break;
    case "Exists":
      title = `判断${collection.label}是否存在`;
      break;
    case "Clear":
      title = `清空${collection.label}`;
      break;
    case "Copy":
      title = `复制${collection.label}`;
      break;
    case "Reverse":
      title = `反转${collection.label}顺序`;
      break;
    case "Shuffle":
      title = `随机打乱${collection.label}`;
      break;
    case "SetSyncState":
      title = `设置${collection.label}同步状态`;
      break;
    case "GetValueCount":
      title = `获取${collection.label}数量`;
      break;
    case "GetValue":
      title = `获取${collection.label}${valueType || ""}值`;
      break;
    case "SetValue":
      title = `设置${collection.label}${valueType || ""}值`;
      break;
    case "AddValue":
      title = `向${collection.label}添加${valueType || ""}值`;
      break;
    case "RemoveValue":
      title = `从${collection.label}移除值`;
      break;
    case "AddKeyValue":
      title = `向${collection.label}添加键值`;
      break;
    case "RemoveKeyValue":
      title = `从${collection.label}移除键值`;
      break;
    case "ContainsKey":
      title = `判断${collection.label}是否包含键`;
      break;
    case "ContainsValue":
      title = `判断${collection.label}是否包含值`;
      break;
    case "AddItem":
      title = `向${collection.label}添加${valueType || ""}表项`;
      break;
    case "InsertItem":
      title = `向${collection.label}插入${valueType || ""}表项`;
      break;
    case "SetItem":
      title = `设置${collection.label}${valueType || ""}表项`;
      break;
    case "GetItem":
      title = `获取${collection.label}${valueType || ""}表项`;
      break;
    case "GetItemByIndex":
      title = `按索引获取${collection.label}${valueType || ""}表项`;
      break;
    case "RemoveItem":
      title = `移除${collection.label}${valueType || ""}表项`;
      break;
    case "ItemExists":
      title = `判断${collection.label}${valueType || ""}表项是否存在`;
      break;
    case "GetItemCount":
      title = `获取${collection.label}表项数量`;
      break;
    case "GetItemNameByIndex":
      title = `按索引获取${collection.label}表项名称`;
      break;
    case "Reset":
      title = `重置${collection.label}`;
      break;
    case "ResetAll":
      title = `重置全部${collection.label}`;
      break;
    default:
      title = `${operation.title}${collection.label}`;
  }

  return {
    title: normalizeTitle(title),
    description: dataDescription(title, collection, operation, valueType),
  };
}

function describeMathFunction(item) {
  const name = item.className;
  if (!name.startsWith("Math_")) return null;
  const clean = name.replace(/^Math_/, "");
  const valueType = leadingValueType(clean) || suffixValueType(clean);
  const op = Object.keys(operationTitles)
    .sort((a, b) => b.length - a.length)
    .find((key) => clean.endsWith(key) || clean.includes(key));
  if (!op) return null;
  const opTitle = operationTitles[op];
  let title = valueType && !opTitle.includes(valueType) ? `${valueType}${opTitle}` : opTitle;
  if (op === "Compose" && valueType) title = `合成${valueType}`;
  if (op === "Split" && valueType) title = `拆分${valueType}`;
  if (op === "Distance" && valueType) title = `计算${valueType}距离`;
  if (op === "RandomRange" || op === "RandomRangeInt") title = opTitle;
  return {
    title: normalizeTitle(title),
    description: `${normalizeTitle(title)}，根据输入参数计算并返回结果。`,
  };
}

function describeUtilityFunction(item) {
  const name = item.className;
  if (!name.startsWith("Utility_")) return null;
  const clean = name.replace(/^Utility_/, "");
  const type = leadingValueType(clean) || suffixValueType(clean);
  if (/^Print/.test(clean) || /^PopupMessageLog/.test(clean)) {
    const popup = clean.startsWith("PopupMessageLog");
    const all = clean.includes("InAllUser");
    const multiple = clean.includes("MultipleVariables");
    const list = clean.includes("List");
    const target = multiple ? "多个变量" : list ? "列表内容" : type || "内容";
    const title = popup
      ? all
        ? `向所有用户显示${target === "内容" ? "" : target}冒泡提示`
        : `冒泡提示${target}`
      : `${all ? "向所有用户" : ""}打印${target}`;
    return {
      title: normalizeTitle(title),
      description: `${popup ? "以冒泡提示形式显示" : "输出"}${multiple ? "多个变量" : "指定内容"}，用于调试、提示或把运行信息展示给${all ? "所有用户" : "当前用户"}。`,
    };
  }
  if (/^TempVariable_/.test(clean)) {
    return {
      title: `创建临时${type || "变量"}`,
      description: `创建一个带默认值的临时${type || "变量"}，并返回给后续代码块使用。`,
    };
  }
  if (clean.includes("TryParseFromString")) {
    return {
      title: `尝试把字符串转为${type || "指定类型"}`,
      description: `尝试把字符串解析为${type || "目标类型"}，并返回是否成功和解析后的值。`,
    };
  }
  if (clean.includes("ToStringWithDecimals")) {
    return {
      title: "按小数位数转为字符串",
      description: "把数字按指定小数位格式化成字符串。",
    };
  }
  if (clean.includes("ToString")) {
    return {
      title: `把${type || "值"}转为字符串`,
      description: `把输入的${type || "值"}转换为字符串，便于显示或拼接文本。`,
    };
  }
  if (clean.includes("Assignment")) {
    return {
      title: `${type || "变量"}赋值`,
      description: `把输入值写入指定${type || "变量"}，并返回赋值后的变量。`,
    };
  }
  if (clean.includes("Equals") || clean.includes("NotEquals")) {
    return {
      title: `判断${type || "值"}${clean.includes("NotEquals") ? "不相等" : "相等"}`,
      description: `比较两个${type || "值"}，并返回判断结果。`,
    };
  }
  if (/Float(GreaterThan|GreaterThanOrEqual|LessThan|LessThanOrEqual)/.test(clean)) {
    const phrase = clean.includes("GreaterThanOrEqual")
      ? "大于等于"
      : clean.includes("GreaterThan")
        ? "大于"
        : clean.includes("LessThanOrEqual")
          ? "小于等于"
          : "小于";
    return {
      title: `判断数字${phrase}`,
      description: "比较两个数字，并返回比较结果。",
    };
  }
  if (clean.includes("StringConcatenationFlexible")) {
    return {
      title: "拼接多个字符串",
      description: "把多个字符串按顺序拼接成一个完整字符串。",
    };
  }
  if (clean.includes("StringConcatenation") || clean.includes("StringSelfAddition")) {
    return {
      title: "拼接字符串",
      description: "把输入字符串连接成新的字符串结果。",
    };
  }
  if (clean.includes("StringSplit")) {
    return {
      title: "拆分字符串",
      description: "按指定分隔符拆分字符串，并返回拆分后的字符串列表。",
    };
  }
  if (clean.includes("StringSame")) {
    return {
      title: "判断字符串相同",
      description: "比较两个字符串内容是否相同，并返回判断结果。",
    };
  }
  if (clean.includes("BoolNot")) {
    return {
      title: "布尔值取反",
      description: "把输入布尔值反转为相反结果。",
    };
  }
  if (/^(HSV|RGB01|RGB255)ToColorString/.test(clean)) {
    const model = clean.startsWith("HSV") ? "HSV" : clean.startsWith("RGB01") ? "RGB 0-1" : "RGB 0-255";
    return {
      title: `${model} 转颜色字符串`,
      description: `把${model}颜色参数转换成可用于富文本或显示设置的颜色字符串。`,
    };
  }
  return null;
}

function describeProjectileFunction(name, type) {
  if (name.startsWith("GamePlay_TryGetProjectileLauncher")) {
    const launcher = name.replace("GamePlay_TryGetProjectileLauncher", "");
    return {
      title: `尝试获取弹射物发射者${valueTypeBySuffix[launcher] || nounByToken[launcher] || launcher}`,
      description: "从弹射物中尝试取出它的发射来源，并返回是否成功和对应对象。",
    };
  }
  const action = name.includes("_SetProjectile") ? "设置" : "获取";
  const target = name.replace(/^GamePlay_(Get|Set)Projectile/, "");
  const labels = {
    Angle: "角度",
    Id: "ID",
    LauncherType: "发射者类型",
    Name: "名称",
    Position: "位置",
    Velocity: "速度",
  };
  const label =
    labels[target] ||
    nounByToken[target] ||
    valueTypeBySuffix[target] ||
    translateIdentifier(target);
  return {
    title: `${action}弹射物${label}`,
    description: `${action}指定弹射物的${label}，用于控制或读取弹射物运行状态。`,
  };
}

function describeRaycastFunction(name) {
  const all = name.includes("RaycastAll");
  const target = name.replace(/^GamePlay_Raycast(?:All)?/, "");
  const labels = {
    ActorEntities: "行动实体",
    ActorEntity: "行动实体",
    FreeObject: "自由物体",
    FreeObjects: "自由物体",
    Player: "玩家",
    Players: "玩家",
    Tile: "瓦片",
    TileEntities: "实体瓦片",
    TileEntity: "实体瓦片",
    Tiles: "瓦片",
  };
  const label = labels[target] || nounByToken[target] || translateIdentifier(target);
  return {
    title: `${all ? "射线检测所有" : "射线检测"}${label}`,
    description: `沿指定方向进行射线检测，返回命中的${all ? "所有" : ""}${label}结果。`,
  };
}

function buildGenericDescription(title, item) {
  const text = trimText(item.functionDescriptionText);
  if (isGoodChinese(text) && text !== title) {
    return normalizeSentence(text);
  }
  const inputs = item.inputVariables.map((variable) => variable.name).filter(Boolean);
  if (inputs.length) {
    return `${title}，使用 ${inputs.join("、")} 等输入完成对应操作。`;
  }
  return normalizeSentence(`${title}。`);
}

function dataDescription(title, collection, operation, valueType) {
  if (operation.key === "GetCollection") {
    return `按名称和类型获取${collection.label}，并返回是否成功和列表对象。`;
  }
  if (operation.key.startsWith("Get")) {
    return `${title}，从${collection.label}读取数据并返回给后续代码块使用。`;
  }
  if (operation.key.includes("Exists") || operation.key.includes("Contains")) {
    return `${title}，用于在继续操作前确认目标数据是否存在。`;
  }
  if (operation.key.startsWith("Set") || operation.key.startsWith("Add") || operation.key.startsWith("Insert")) {
    return `${title}，把${valueType || "指定"}数据写入${collection.label}。`;
  }
  if (operation.key.startsWith("Remove") || operation.key === "Delete" || operation.key === "Clear") {
    return `${title}，用于清理或移除${collection.label}中的数据。`;
  }
  return `${title}，用于管理${collection.label}数据。`;
}

function collectionInfo(clean, item) {
  const path = item.relativeAssetPath.replaceAll("\\", "/");
  const checks = [
    ["GlobalDictionary", "全局字典"],
    ["GlobalHashSet", "全局集合"],
    ["GlobalList", "全局列表"],
    ["PersonalDictionary", "个人字典"],
    ["PersonalHashSet", "个人集合"],
    ["PersonalList", "个人列表"],
    ["TemporaryList", "临时列表"],
    ["LevelTable", "关卡表"],
    ["Table", "表"],
    ["List", "列表"],
  ];
  for (const [token, label] of checks) {
    if (clean.includes(token) || path.includes(`/${token}/`)) return { token, label };
  }
  return null;
}

function dataOperation(clean) {
  const checks = [
    ["GetLevelTableItemByIndex", "GetItemByIndex"],
    ["GetTableItemByIndex", "GetItemByIndex"],
    ["GetLevelTableItemNameByIndex", "GetItemNameByIndex"],
    ["GetTableItemNameByIndex", "GetItemNameByIndex"],
    ["LevelTableItemExists", "ItemExists"],
    ["TableItemExists", "ItemExists"],
    ["AddLevelTableItem", "AddItem"],
    ["AddTableItem", "AddItem"],
    ["InsertLevelTableItem", "InsertItem"],
    ["InsertTableItem", "InsertItem"],
    ["SetLevelTableItem", "SetItem"],
    ["SetTableItem", "SetItem"],
    ["GetLevelTableItemCount", "GetItemCount"],
    ["GetTableItemCount", "GetItemCount"],
    ["GetLevelTableItem", "GetItem"],
    ["GetTableItem", "GetItem"],
    ["RemoveLevelTableItem", "RemoveItem"],
    ["RemoveTableItem", "RemoveItem"],
    ["ResetAllLevelTable", "ResetAll"],
    ["ResetAllTable", "ResetAll"],
    ["ResetLevelTable", "Reset"],
    ["ResetTable", "Reset"],
    ["AddKeyValue", "AddKeyValue"],
    ["RemoveKeyValue", "RemoveKeyValue"],
    ["ContainsKey", "ContainsKey"],
    ["ContainsValue", "ContainsValue"],
    ["GetValueCount", "GetValueCount"],
    ["GetValue", "GetValue"],
    ["SetValue", "SetValue"],
    ["AddValue", "AddValue"],
    ["RemoveValue", "RemoveValue"],
    ["SetSyncState", "SetSyncState"],
    ["Create", "Create"],
    ["Creat", "Create"],
    ["Delete", "Delete"],
    ["Exists", "Exists"],
    ["Clear", "Clear"],
    ["Copy", "Copy"],
    ["Reverse", "Reverse"],
    ["Shuffle", "Shuffle"],
  ];
  for (const [needle, key] of checks) {
    if (clean.includes(needle)) return { key, title: operationTitles[key] || key };
  }
  if (/_Get$/.test(clean)) return { key: "GetCollection", title: "获取" };
  return null;
}

function parameterRow(
  variable,
  item,
  direction,
  localization,
  reviewedDescription,
) {
  const type = typeLabel(variable);
  const localized = localizedDescription(variable, localization);
  const description =
    trimText(reviewedDescription) ||
    localized ||
    describeParameter(variable.name, type, item, direction, variable.isTypeBox === "1");
  return {
    name: variable.name,
    type,
    required: direction === "input",
    defaultValue: defaultValue(variable),
    description,
  };
}

function flexibleGroupRow(group, item, reviewedDescription) {
  const type = typeLabel(group);
  return {
    name: group.groupKey,
    type: `可重复：${type}`,
    required: Number(group.minCount || 0) > 0,
    defaultValue: "",
    description:
      trimText(reviewedDescription) ||
      flexibleGroupDescription(group, item, type),
  };
}

function describeParameter(name, type, item, direction, isTypeBox) {
  const normalized = String(name || "");
  if (isTypeBox) return "选择这个参数使用的数据类型。";
  if (direction === "output") {
    if (/^(IsSuccess|Success|Result)$/.test(normalized) && type === "布尔值") return "操作是否成功。";
    const exactOutput = {
      Button: "查找到的 UI 按钮；失败时为空值。",
      Container: "查找到的 UI 容器；失败时为空值。",
      Image: "查找到的 UI 图片；失败时为空值。",
      IsSuccess: "是否成功取得目标结果。",
      Text: "查找到的 UI 文本；失败时为空值。",
      UIComponent: "查找到的 UI 组件；失败时为空值。",
      分数: "查询到的排行榜分数；失败时为 0。",
      排名: "查询到的排行榜排名；未找到时为 -1。",
      是否成功: "排行榜读取或提交是否成功。",
      用户ID: "排行榜结果中的用户 ID 列表。",
      用户分数: "排行榜结果中的用户分数列表。",
      用户昵称: "排行榜结果中的用户昵称列表。",
    };
    if (exactOutput[normalized]) return exactOutput[normalized];
    if (/^(Count|Length)$/.test(normalized)) return "返回得到的数量。";
    if (/^(Value|Result|ReturnValue)$/.test(normalized)) return "返回得到的结果值。";
    return `返回的${type}结果。`;
  }

  const exact = {
    Active: "是否激活该 UI 组件。",
    ActorEntity: "要操作的行动实体。",
    Adapt: "是否启用尺寸自适应规则。",
    Alpha: "目标透明度。",
    Amplitude: "震动幅度。",
    Anchor: "锚点枚举名称；留空时使用中心锚点。",
    Angle: "目标角度。",
    AnimName: "要播放的动画名称。",
    AudioResourceID: "要播放或停止的音频资源ID。",
    Center: "旋转或移动使用的中心点。",
    CodeBlcokID: "要运行的代码块 ID。",
    CodeBlock: "要运行的代码块。",
    Color: "要设置的颜色。",
    Command: "要发送或执行的命令名称。",
    Content: "要显示、打印或发送的内容。",
    DebugType: "日志类型，例如普通、警告或错误。",
    Default: "变量的默认值。",
    Direction: "检测、移动或施力的方向。",
    Duration: "持续时间。",
    Force: "施加的力。",
    FreeObject: "要操作的自由物体。",
    FreeObjectName: "用于查找自由物体的名称。",
    Follow: "尺寸或偏移跟随方式；留空时表示不跟随。",
    Font: "要使用的字体标识。",
    Frequency: "震动频率。",
    GridPosition: "瓦片地图中的网格坐标。",
    Group: "要显示的说明分组。",
    HashSet: "要操作的集合。",
    HorizontalAlignment: "水平对齐方式名称。",
    Id: "自定义 UI 组件的 ID。",
    Image: "要修改的 UI 图片。",
    Index: "要访问的位置索引。",
    Interactable: "是否允许该 UI 组件接收交互。",
    IsAscendingOrder: "是否按分数从低到高排列。",
    IsWait: "是否等待这个操作完成。",
    Key: "字典中的键。",
    List: "要操作的列表。",
    Message: "要发送的消息内容。",
    Name: "目标名称。",
    NineGrid: "是否启用九宫格拉伸。",
    Parent: "新的父 UI 组件；为空时传入空父节点 ID。",
    ParameterName: "要读取或写入的参数名。",
    Player: "要操作的玩家。",
    PlayerList: "要操作的玩家列表。",
    Percent: "布局规则中的百分比值。",
    Pixel: "布局规则中的像素修正值。",
    Position: "目标位置。",
    PrefabID: "要生成的自由物体预制体 ID。",
    Projectile: "要操作的弹射物。",
    ProjectileName: "要生成或查找的弹射物名称。",
    Radius: "围绕中心移动时使用的半径。",
    RichSprite: "要使用的 RichSprite 资源。",
    Scale: "目标缩放值。",
    Score: "要读取或提交的排行榜分数。",
    Size: "目标二维宽高尺寸。",
    Speed: "移动或变化速度。",
    State: "要设置的状态。",
    Table: "要操作的表。",
    TargetScore: "柱状图面板显示的目标分数，负值会按 0 处理。",
    Text: "要修改的 UI 文本。",
    Tile: "要操作的瓦片。",
    TileEntity: "要操作的实体瓦片。",
    Tilemap: "要读取的瓦片地图。",
    Time: "操作持续时间。",
    TimerName: "计时器名称。",
    Title: "显示标题。",
    User: "要影响的用户。",
    UserID: "用户ID。",
    UserName: "用户名称。",
    Value: "要写入或参与计算的值。",
    VerticalAlignment: "垂直对齐方式名称。",
    Velocity: "目标速度。",
    VFXName: "要播放的音效名称。",
    Volume: "播放音量；音效函数会将其限制在 0 到 3。",
    UIComponent: "要查找或修改的 UI 组件。",
    Display: "是否显示该 UI 组件。",
    Countdown: "面板显示使用的倒计时秒数。",
    LeaderboardID: "IGP 排行榜 ID。",
  };
  if (
    normalized === "Value" &&
    item.className === "CustomUI_SetUIComponentAlphaOverTime"
  ) {
    return "目标透明度，源码会限制在 0 到 1。";
  }
  if (
    normalized === "Value" &&
    item.className === "CustomUI_SetUIComponentOffsetOverTime"
  ) {
    return "目标二维偏移。";
  }
  if (
    normalized === "Value" &&
    item.className === "CustomUI_SetUIComponentSizeOverTime"
  ) {
    return "目标二维宽高尺寸。";
  }
  if (normalized === "Count" && item.className === "IGP_GetLeaderboardTopUsers") {
    return "要读取的前列人数；向下取整并限制在 1 到 20。";
  }
  if (exact[normalized]) return exact[normalized];
  if (/ID$/.test(normalized)) return "目标对象或资源的ID。";
  if (/Name$/.test(normalized)) return "用于查找或显示的名称。";
  if (/Position$/.test(normalized)) return "目标位置。";
  if (/Offset$/.test(normalized)) return "目标偏移量。";
  if (/Duration|Time/.test(normalized)) return "持续时间。";
  if (/Count|Num|Number/.test(normalized)) return "数量。";
  if (/Type$/.test(normalized)) return "目标类型。";
  return `输入的${type}参数。`;
}

function flexibleGroupDescription(group, item, type) {
  const key = group.groupKey;
  if (key === "Parameters" && item.className === "ActorEntity_Generate") {
    return "生成行动实体时传给实体配置的预置参数，可按需要添加多个。";
  }
  if (key === "Parameters" && item.className === "GamePlay_PlayerCurrentLoadEquipRunPresetCommand") {
    return "传给当前装备预设命令的附加参数，可按需要添加多个。";
  }
  if (key === "Parameters" && item.className === "Control_RunCodeBlock") {
    return "传给被调用代码块的附加参数，可按需要添加多个。";
  }
  if (key === "Parameters" && item.className === "Control_RunLuaAPCode") {
    return "传给 Lua AP 代码的附加参数，可按需要添加多个。";
  }
  const exact = {
    Group: "要显示的多个说明分组，可按需要添加。",
    Parameter: "生成弹射物时传给弹射物配置的附加参数。",
    Parameters: "传给目标代码块、Lua 代码或装备命令的附加参数，可按需要添加多个。",
    Return: "需要从被调用代码返回的变量，可按需要添加多个。",
    StringList: "要按顺序拼接的字符串列表。",
    Values: "创建临时列表时要放入的初始值。",
    Variables: "要一起输出或提示的多个变量。",
    VictoryPlayerList: "关卡结算时判定为胜利的玩家列表。",
  };
  return exact[key] || `可按需要追加多个${type}输入。`;
}

function typeLabel(variable) {
  const allowAll = String(variable.allowAllTypes || "0") === "1";
  const listOnly = String(variable.allowListTypesOnly || "0") === "1";
  const allowed = decodeAllowedTypes(variable.allowedTypes);
  if (allowAll) return "任意类型";
  if (listOnly) return "任意列表类型";
  if (allowed.length) return allowed.map((id) => variableTypes[id] || `类型${id}`).join(" / ");
  const id = Number(variable.type);
  if (Number.isFinite(id) && id !== 0) return variableTypes[id] || `类型${id}`;
  return "任意类型";
}

function defaultValue(variable) {
  if (variable.stringValue) return variable.stringValue;
  if (variable.optionalDefault) return variable.optionalDefault;
  return "";
}

function localizedDescription(variable, localization) {
  const byId =
    variable.descriptionKeyId && variable.descriptionKeyId !== "0"
      ? localization.byId.get(String(variable.descriptionKeyId))
      : "";
  const byKey =
    variable.descriptionKey && localization.keyToId.has(variable.descriptionKey)
      ? localization.byId.get(localization.keyToId.get(variable.descriptionKey))
      : "";
  const text = trimText(byId || byKey);
  return isGoodChinese(text) ? normalizeSentence(text) : "";
}

function parseVariablesFromUiBlock(lines, blockName) {
  const block = getNamedBlock(lines, blockName);
  const variables = getSection(block, /^      Variables:/, /^      FlexibleVariableGroups:/);
  return parseObjectList(variables, [
    "VariableName",
    "Type",
    "AllowAllTypes",
    "AllowListTypesOnly",
    "AllowedTypes",
    "IsTypeBox",
    "ParameterJson",
  ]);
}

function parseFlexibleGroups(lines) {
  const block = getNamedBlock(lines, "ParameterBarInitConfig");
  const groups = getSection(block, /^      FlexibleVariableGroups:/, /^      DescriptionText:/);
  return parseObjectList(groups, [
    "GroupKey",
    "AllowAllTypes",
    "AllowedTypes",
    "MinCount",
    "MaxCount",
  ]).map((group) => ({
    ...group,
    groupKey: group.groupKey || group.name,
  }));
}

function parseObjectList(sectionLines, keys) {
  const keySet = new Set(keys);
  const result = [];
  let current = null;
  let inDescription = false;
  for (const line of sectionLines) {
    const itemMatch = line.match(/^\s*-\s+(VariableName|Name|GroupKey):\s*(.*)$/);
    if (itemMatch) {
      if (current) result.push(current);
      current = {};
      setObjectValue(current, itemMatch[1], itemMatch[2]);
      inDescription = false;
      continue;
    }
    if (!current) continue;
    const fieldMatch = line.match(/^\s+([A-Za-z][A-Za-z0-9_]*):\s*(.*)$/);
    if (fieldMatch) {
      const [, key, raw] = fieldMatch;
      if (key === "Description") {
        inDescription = true;
        continue;
      }
      if (keySet.has(key)) {
        setObjectValue(current, key, raw);
        inDescription = false;
      } else if (/^(OptionalVariable|StringValue|FloatValue|BoolValue)/.test(key)) {
        setObjectValue(current, key, raw);
      }
      if (key !== "m_TableEntryReference" && key !== "m_TableReference") {
        if (!/^m_/.test(key)) inDescription = key === "Description";
      }
    }
    if (inDescription) {
      const idMatch = line.match(/m_KeyId:\s*([0-9]+)/);
      const keyMatch = line.match(/m_Key:\s*(.*)$/);
      if (idMatch && idMatch[1] !== "0") current.descriptionKeyId = idMatch[1];
      if (keyMatch && trimText(unquote(keyMatch[1]))) current.descriptionKey = trimText(unquote(keyMatch[1]));
    }
  }
  if (current) result.push(current);
  return result.map((item) => ({
    ...item,
    name: item.variableName || item.name || item.groupKey || "",
    type: item.type || "0",
    allowAllTypes: item.allowAllTypes || "0",
    allowListTypesOnly: item.allowListTypesOnly || "0",
    allowedTypes: item.allowedTypes || "",
    isTypeBox: item.isTypeBox || "0",
    minCount: item.minCount || "0",
    maxCount: item.maxCount || "0",
  }));
}

function setObjectValue(object, rawKey, rawValue) {
  const key = rawKey.charAt(0).toLowerCase() + rawKey.slice(1);
  object[key] = unquote(rawValue);
}

function getNamedBlock(lines, name) {
  const start = lines.findIndex((line) => line.trim() === `${name}:`);
  if (start < 0) return [];
  const indent = indentation(lines[start]);
  const result = [];
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (trimText(line) && indentation(line) <= indent) break;
    result.push(line);
  }
  return result;
}

function getSection(lines, startRegex, endRegex) {
  const start = lines.findIndex((line) => startRegex.test(line));
  if (start < 0) return [];
  const result = [];
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (endRegex.test(line)) break;
    result.push(line);
  }
  return result;
}

function getBlockLocalizedText(assetText, blockName, localization) {
  const lines = assetText.split(/\r?\n/);
  const block = blockName === "FunctionDescription"
    ? getSection(lines, /^  FunctionDescription:/, /^  FunctionDescriptionChineseContent:/)
    : getNamedBlock(lines, blockName);
  const text = block.join("\n");
  const descriptionTextIndex = block.findIndex((line) => line.trim() === "DescriptionText:");
  const candidate = descriptionTextIndex >= 0 ? block.slice(descriptionTextIndex).join("\n") : text;
  const keyId = matchFirst(candidate, /m_KeyId:\s*([0-9]+)/);
  const key = trimText(unquote(matchFirst(candidate, /m_Key:\s*(.*)$/m)));
  if (keyId && keyId !== "0" && localization.byId.has(keyId)) return localization.byId.get(keyId);
  if (key && localization.keyToId.has(key)) return localization.byId.get(localization.keyToId.get(key)) || "";
  return "";
}

function loadLocalization() {
  const keyToId = parseSharedStringTable(sharedTablePath);
  const byId = parseLocalizedStringTable(zhTablePath);
  return { keyToId, byId };
}

function parseSharedStringTable(path) {
  if (!existsSync(path)) return new Map();
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  const result = new Map();
  let id = "";
  for (const line of lines) {
    const idMatch = line.match(/^\s*-\s*m_Id:\s*([0-9]+)/);
    if (idMatch) {
      id = idMatch[1];
      continue;
    }
    const keyMatch = line.match(/^\s*m_Key:\s*(.*)$/);
    if (id && keyMatch) {
      const key = trimText(unquote(keyMatch[1]));
      if (key) result.set(key, id);
      id = "";
    }
  }
  return result;
}

function parseLocalizedStringTable(path) {
  if (!existsSync(path)) return new Map();
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  const result = new Map();
  let id = "";
  for (const line of lines) {
    const idMatch = line.match(/^\s*-\s*m_Id:\s*([0-9]+)/);
    if (idMatch) {
      id = idMatch[1];
      continue;
    }
    const valueMatch = line.match(/^\s*m_Localized:\s*(.*)$/);
    if (id && valueMatch) {
      result.set(id, unquote(valueMatch[1]));
      id = "";
    }
  }
  return result;
}

function parseAddressableGuids(path) {
  const text = readFileSync(path, "utf8");
  const guids = [...text.matchAll(/^\s*-\s*m_GUID:\s*([0-9a-fA-F]+)\s*$/gm)].map(
    (match) => match[1],
  );
  if (guids.length !== new Set(guids).size) {
    throw new Error("Duplicate GUIDs found in APC Function addressable group.");
  }
  return guids;
}

function scanGuidMetaMap(rootPath, suffix) {
  const result = new Map();
  for (const path of walkFiles(rootPath, suffix)) {
    const text = readFileSync(path, "utf8");
    const guid = matchFirst(text, /^guid:\s*([0-9a-fA-F]+)/m);
    if (guid) {
      result.set(guid, path.slice(0, -".meta".length));
    }
  }
  return result;
}

function walkFiles(start, suffix) {
  const result = [];
  for (const item of readdirSync(start, { withFileTypes: true })) {
    const path = join(start, item.name);
    if (item.isDirectory()) {
      result.push(...walkFiles(path, suffix));
    } else if (item.isFile() && path.endsWith(suffix)) {
      result.push(path);
    }
  }
  return result;
}

function validateGeneratedEntries(
  entries,
  items,
  nonAddressableAssets,
  expectedAddressableCount,
  semantics,
) {
  if (entries.length !== expectedAddressableCount) {
    throw new Error(
      `Generated entry count mismatch: ${entries.length}, expected ${expectedAddressableCount}`,
    );
  }
  if (items.length !== expectedAddressableCount) {
    throw new Error(
      `Parsed function count mismatch: ${items.length}, expected ${expectedAddressableCount}`,
    );
  }
  if (semantics.size !== expectedAddressableCount) {
    throw new Error(
      `Reviewed semantics count mismatch: ${semantics.size}, expected ${expectedAddressableCount}`,
    );
  }
  const ids = new Set(entries.map((entry) => entry.id));
  if (ids.size !== entries.length) throw new Error("Duplicate generated entry IDs.");
  const itemGuids = new Set(items.map((item) => item.guid));
  if (itemGuids.size !== items.length) throw new Error("Duplicate parsed asset GUIDs.");
  for (const guid of semantics.keys()) {
    if (!itemGuids.has(guid)) {
      throw new Error(`Reviewed semantics contains a non-addressable GUID: ${guid}`);
    }
  }
  const sourcePaths = new Set(items.map((item) => item.assetPath));
  for (const skipped of nonAddressableAssets) {
    if (sourcePaths.has(skipped)) {
      throw new Error(`Non-addressable asset was included: ${skipped}`);
    }
  }
  for (const item of entries) {
    const values = item.zh.values;
    const required = ["DisplayName", "FunctionDescription", "FunctionExecutionType", "ID", "State"];
    for (const key of required) {
      if (!trimText(values[key])) throw new Error(`Missing ${key} for ${item.source.relativeAssetPath}`);
    }
    if (!Array.isArray(values.InputParameters) || !Array.isArray(values.OnputParameters)) {
      throw new Error(`Parameter table is invalid for ${item.source.relativeAssetPath}`);
    }
  }
}

function childFolders(start) {
  if (!existsSync(start)) return [];
  return readdirSync(start, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => join(start, item.name))
    .sort((left, right) => left.localeCompare(right, "en"));
}

function uniqueEntryId(item, seenIds) {
  const base = safeFileName(item.className).slice(0, 80) || "apc-function";
  const seed = `${item.guid}:${item.relativeAssetPath}`;
  let id = `apc-${base}-${hash(seed, 8)}`;
  let index = 2;
  while (seenIds.has(id)) {
    id = `apc-${base}-${hash(`${seed}-${index}`, 8)}`;
    index++;
  }
  seenIds.add(id);
  return id;
}

function stateValue(value) {
  if (value === 1) return "Maintenance";
  if (value === 2) return "Deprecated";
  return "Release";
}

function executionTypeValue(value) {
  if (value === 0) return "Client";
  if (value === 2) return "Universal";
  return "Server";
}

function getCreateAssetMenuTitle(scriptText) {
  const menu = matchFirst(scriptText, /CreateAssetMenu\s*\(\s*menuName\s*=\s*"([^"]+)"/);
  if (!menu) return "";
  const parts = menu.split("/");
  return parts[parts.length - 1] || "";
}

function cleanMenuTitle(value) {
  const text = trimText(value)
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/\bFloat\b/g, "数字")
    .replace(/\bInt\b/g, "整数")
    .replace(/\bString\b/g, "字符串")
    .replace(/\bBool\b/g, "布尔值");
  return isGoodChinese(text) ? text : "";
}

function translateIdentifier(value) {
  const tokens = splitIdentifier(value);
  const translated = tokens.map((token) => nounByToken[token] || operationTitles[token] || token);
  return normalizeTitle(translated.join(""));
}

function splitIdentifier(value) {
  return String(value || "")
    .replace(/^C_/, "Client_")
    .replace(/^BuildInFunction_/, "")
    .split(/_/)
    .flatMap((part) => part.match(/[A-Z]+(?=[A-Z][a-z]|\d|$)|[A-Z]?[a-z]+|\d+/g) || [part])
    .filter(Boolean);
}

function normalizeTitle(value) {
  return trimText(value)
    .replace(/玩家玩家/g, "玩家")
    .replace(/数字数字/g, "数字")
    .replace(/布尔值布尔值/g, "布尔值")
    .replace(/\s+/g, " ");
}

function normalizeSentence(value) {
  const text = trimText(value);
  if (!text) return "";
  return /[。！？]$/.test(text) ? text : `${text}。`;
}

function suffixValueType(value) {
  const normalized = String(value || "");
  const suffix = Object.keys(valueTypeBySuffix)
    .sort((a, b) => b.length - a.length)
    .find((key) => new RegExp(`_${key}$|${key}$`).test(normalized));
  return suffix ? valueTypeBySuffix[suffix] : "";
}

function leadingValueType(value) {
  const normalized = String(value || "");
  const key = Object.keys(valueTypeBySuffix)
    .sort((a, b) => b.length - a.length)
    .find((candidate) => normalized.startsWith(candidate));
  return key ? valueTypeBySuffix[key] : "";
}

function decodeAllowedTypes(value) {
  const hex = trimText(value);
  if (!hex || !/^[0-9a-fA-F]+$/.test(hex) || hex.length % 8 !== 0) return [];
  const result = [];
  for (let index = 0; index < hex.length; index += 8) {
    const chunk = hex.slice(index, index + 8);
    const bytes = chunk.match(/../g).map((part) => Number.parseInt(part, 16));
    result.push(bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24));
  }
  return result;
}

function integerField(text, key, fallback) {
  const value = matchFirst(text, new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(-?\\d+)`, "m"));
  return value === "" || value == null ? fallback : Number.parseInt(value, 10);
}

function scalarField(text, key) {
  const value = matchFirst(text, new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.*)$`, "m"));
  return value == null ? "" : unquote(value);
}

function unquote(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1).replace(/\\u([0-9a-fA-F]{4})/g, (_, code) =>
        String.fromCharCode(Number.parseInt(code, 16)),
      );
    }
  }
  return raw;
}

function isGoodChinese(value) {
  const text = trimText(value);
  if (!/[\u4e00-\u9fff]/.test(text)) return false;
  if (/[�]/.test(text)) return false;
  if (/(闁|閻|濞|鐟|绾|鎬|鏁|琛|鍑|馃|鈥|氓|盲|Ã|Â|�)/.test(text)) return false;
  return true;
}

function matchFirst(text, regex) {
  const match = String(text || "").match(regex);
  return match ? match[1] : "";
}

function indentation(line) {
  return line.match(/^\s*/)?.[0].length || 0;
}

function trimText(value) {
  return String(value ?? "").trim();
}

function toUnityPath(path) {
  return path.replace(/\\/g, "/");
}

function safeFileName(value) {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return cleaned || "entry";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hash(value, length) {
  return createHash("sha1").update(String(value)).digest("hex").slice(0, length);
}

function assertFile(path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`${label} not found: ${path}`);
  }
}

function assertDirectory(path, label) {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`${label} not found: ${path}`);
  }
}

function assertInside(path, parent) {
  const relativePath = relative(parent, path);
  if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
    throw new Error(`Refusing to write outside ${parent}: ${path}`);
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}
