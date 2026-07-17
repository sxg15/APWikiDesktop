import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const unityProject = process.env.ABYA_UNITY_PROJECT || "F:\\Unity\\Projects\\AbyaPB";
const libraryDir = process.env.APWIKI_LIBRARY_DIR || "D:\\ABYA Wiki";
const templateId = "apc-napc-nested-variable";
const nestedRoot = join(unityProject, "Assets", "SO", "APC", "NestedVariable");
const functionRoot = join(unityProject, "Assets", "SO", "APC", "Function");
const scriptsRoot = join(unityProject, "Assets", "Scripts");
const nestedAddressablesPath = join(
  unityProject,
  "Assets",
  "AddressableAssetsData",
  "AssetGroups",
  "APC NestedVariable.asset",
);
const functionAddressablesPath = join(
  unityProject,
  "Assets",
  "AddressableAssetsData",
  "AssetGroups",
  "APC Function.asset",
);
const nestedLocalizationRoot = join(
  unityProject,
  "Assets",
  "Localization",
  "APC",
  "NestedVariable",
);
const oldLocalizationRoot = join(
  unityProject,
  "Assets",
  "Localization",
  "APC",
  "BuildingBlockDescriptionText",
);
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const semanticsPath = join(
  projectRoot,
  "scripts",
  "data",
  "apc-nested-variable-semantics.json",
);
const functionSemanticsPath = join(
  projectRoot,
  "scripts",
  "data",
  "apc-function-semantics.json",
);
const templateDir = join(libraryDir, "templates", templateId);
const entriesDir = join(libraryDir, "entries", templateId);
const reportRoot = join(libraryDir, "exports", "apc-nested-variable-sync");
const shouldApply = process.argv.includes("--apply");
const shouldWriteSemantics = process.argv.includes("--write-semantics");

const variableTypes = [
  ["None", "无"],
  ["String", "字符串"],
  ["Float", "数字"],
  ["Bool", "布尔值"],
  ["Vector2", "二维向量"],
  ["Vector3", "三维向量"],
  ["Player", "玩家"],
  ["TileEntity", "实体瓦片"],
  ["Tile", "瓦片"],
  ["Projectile", "弹射物"],
  ["FreeObject", "自由物体"],
  ["RichSprite", "富精灵"],
  ["User", "用户"],
  ["List_String", "字符串列表"],
  ["List_Float", "数字列表"],
  ["List_Bool", "布尔值列表"],
  ["List_Vector2", "二维向量列表"],
  ["List_Vector3", "三维向量列表"],
  ["List_Player", "玩家列表"],
  ["List_TileEntity", "实体瓦片列表"],
  ["List_Tile", "瓦片列表"],
  ["List_Projectile", "弹射物列表"],
  ["List_FreeObject", "自由物体列表"],
  ["List_RichSprite", "富精灵列表"],
  ["List_User", "用户列表"],
  ["Tilemap", "瓦片地图"],
  ["List_Tilemap", "瓦片地图列表"],
  ["ActorEntity", "行动实体"],
  ["List_ActorEntity", "行动实体列表"],
  ["UIComponent", "UI组件"],
  ["UIButton", "UI按钮"],
  ["UIText", "UI文本"],
  ["UIImage", "UI图片"],
  ["List_UIComponent", "UI组件列表"],
  ["List_UIButton", "UI按钮列表"],
  ["List_UIText", "UI文本列表"],
  ["List_UIImage", "UI图片列表"],
  ["UIContainer", "UI容器"],
  ["List_UIContainer", "UI容器列表"],
];

const groupDefinitions = [
  ["ActorEntity", "行动实体", "actor-entity"],
  ["CustomUI", "自定义 UI", "custom-ui"],
  ["Data", "数据", "data"],
  ["FreeObject", "自由物体", "free-object"],
  ["GamePlay", "玩法", "gameplay"],
  ["GlobalData", "全局数据", "global-data"],
  ["Math", "数学", "math"],
  ["PersonalData", "个人数据", "personal-data"],
  ["Player", "玩家", "player"],
  ["Resource", "资源", "resource"],
  ["Tile", "瓦片", "tile"],
  ["TileEntity", "实体瓦片", "tile-entity"],
  ["Tool", "工具", "tool"],
  ["User", "用户", "user"],
  ["Utility", "实用", "utility"],
];
const groupByFolder = new Map(
  groupDefinitions.map(([folder, label, slug]) => [
    folder,
    { id: `group-apc-nested-${slug}`, label },
  ]),
);

const secondaryLabels = {
  ActorEntity: "行动实体",
  Bool: "布尔值",
  Color: "颜色",
  Float: "数字",
  GetInLogicalParameter: "输入逻辑参数",
  GetParameter: "获取参数",
  GetStateValue: "获取状态值",
  GetTileEntityParameter: "获取实体瓦片参数",
  GlobalDictionary: "全局字典",
  GlobalHashSet: "全局集合",
  GlobalList: "全局列表",
  LevelTable: "关卡表",
  List: "列表",
  PersonalDictionary: "个人字典",
  PersonalList: "个人列表",
  Projectile: "弹射物",
  RichSprite: "富精灵",
  RichText: "富文本",
  String: "字符串",
  Table: "全局表",
  TemporaryList: "临时列表",
  Tile: "瓦片",
  Timer: "计时器",
  Vector2: "二维向量",
  Vector3: "三维向量",
};

const parameterDescriptions = {
  ActorEntity: "目标行动实体。",
  Angle: "角度值。",
  Button: "目标 UI 按钮。",
  Color: "颜色值或颜色字符串。",
  Container: "目标 UI 容器。",
  DictionaryName: "字典名称。",
  End: "结束值。",
  EndPoint: "矩形范围的终点。",
  Id: "目标对象的 ID。",
  Image: "目标 UI 图片。",
  Index: "从零开始的索引；数字索引通常会向下取整。",
  ItemName: "表项名称。",
  Key: "字典键。",
  Left: "左侧操作数。",
  LevelTableName: "关卡表名称。",
  List: "要读取或计算的列表。",
  ListName: "列表名称。",
  Name: "用于查找目标的名称。",
  Point: "范围中心点。",
  Radius: "圆形范围半径。",
  Right: "右侧操作数。",
  Start: "开始值。",
  StartPoint: "矩形范围的起点。",
  String: "要处理的字符串。",
  TableName: "全局表名称。",
  Text: "目标 UI 文本。",
  UIComponent: "目标 UI 组件。",
  User: "目标用户。",
  Value: "要参与计算或转换的值。",
  Values: "用于创建结果列表的可重复输入值。",
};

const richTextTitles = {
  Action: "动作",
  Align: "对齐",
  AllCaps: "全大写",
  Alpha: "透明度",
  Background: "背景色",
  Bold: "粗体",
  Break: "换行",
  CharacterSpace: "字符间距",
  Color: "颜色",
  Font: "字体",
  FontWeight: "字重",
  Gradient: "渐变",
  Indent: "缩进",
  Italic: "斜体",
  LineHeight: "行高",
  LineIndent: "首行缩进",
  Link: "链接",
  Lowercase: "小写",
  Margin: "边距",
  MarginLeft: "左边距",
  MarginRight: "右边距",
  Mark: "高亮",
  Material: "材质",
  Monospace: "等宽间距",
  Nbsp: "不换行空格",
  NoBreak: "禁止换行",
  NoParse: "禁止解析",
  Page: "分页",
  Position: "水平位置",
  Rotate: "旋转",
  Scale: "水平缩放",
  Size: "字号",
  SmallCaps: "小型大写",
  Space: "空白",
  Sprite: "精灵",
  Strikethrough: "删除线",
  Style: "样式",
  Subscript: "下标",
  Superscript: "上标",
  Underline: "下划线",
  Uppercase: "大写",
  VerticalOffset: "垂直偏移",
  Width: "排版宽度",
  Zwsp: "零宽空格",
};

main();

function main() {
  assertDirectory(unityProject, "Unity project");
  assertDirectory(libraryDir, "AP Wiki library");
  assertDirectory(nestedRoot, "APC nested-variable root");
  assertDirectory(functionRoot, "APC function root");
  assertFile(nestedAddressablesPath, "APC nested-variable addressables");
  assertFile(functionAddressablesPath, "APC function addressables");

  const scriptByGuid = scanGuidMetaMap(scriptsRoot, ".cs.meta");
  const nestedAssetByGuid = scanGuidMetaMap(nestedRoot, ".asset.meta");
  const classIndex = buildClassIndex(scriptsRoot);
  const localization = loadLocalization();
  const nestedAddressableGuids = parseAddressableGuids(nestedAddressablesPath);
  const functionIndex = buildFunctionIndex();
  const functionSemantics = loadFunctionSemantics();
  const scriptUseCounts = countScriptUses([...nestedAssetByGuid.values()]);

  const addressableSet = new Set(nestedAddressableGuids);
  const items = [...nestedAssetByGuid.entries()]
    .map(([guid, assetPath]) =>
      parseNestedAsset({
        addressable: addressableSet.has(guid),
        assetPath,
        classIndex,
        functionIndex,
        functionSemantics,
        guid,
        localization,
        scriptByGuid,
        scriptUseCounts,
      }),
    )
    .sort((left, right) =>
      left.relativeAssetPath.localeCompare(right.relativeAssetPath, "zh-Hans"),
    );
  for (const item of items) {
    item.title = refineTitle(item, normalizeTypeTokens(item.title));
  }
  disambiguateTitles(items);
  for (const item of items) item.generatedSemantics = describeNestedVariable(item);

  validateSourceInventory(items, nestedAddressableGuids);

  if (shouldWriteSemantics) {
    const catalog = buildSemanticsCatalog(items);
    validateSemanticsCatalog(items, catalog);
    writeJson(semanticsPath, catalog);
    console.log(`Wrote ${catalog.variables.length} nested-variable semantics to ${semanticsPath}`);
    return;
  }

  const semantics = readSemanticsCatalog(items);
  const now = new Date().toISOString();
  const template = buildTemplate(now);
  const generated = items.map((item) => buildEntry(item, semantics.get(item.guid), now));
  const existing = readExistingEntries();
  const merged = mergeEntries(generated, existing, now);
  validateGenerated(items, merged.entries, semantics, nestedAddressableGuids);

  const runId = timestamp();
  const runDir = join(reportRoot, runId);
  const snapshot = buildSourceSnapshot(items);
  const report = buildReport(items, existing, merged, snapshot, runId);
  writeRunArtifacts(runDir, report, snapshot, items, merged.entries);

  if (shouldApply) {
    applyDatabaseUpdate({ entries: merged.entries, runDir, snapshot, template });
  }

  console.log(`${shouldApply ? "Synced" : "Analyzed"} ${merged.entries.length} APC nested-variable entries`);
  console.log(
    `Preserved ${merged.preserved.length}, changed ${merged.changed.length}, added ${merged.added.length}, removed ${merged.removed.length}`,
  );
  console.log(`Addressable: ${items.filter((item) => item.addressable).length}`);
  console.log(`Non-addressable: ${items.filter((item) => !item.addressable).length}`);
  console.log(`Missing linked functions: ${items.filter((item) => item.runtimeStatus === "MissingSourceFunction").length}`);
  console.log(`Review report: ${join(runDir, "review.md")}`);
}

function parseNestedAsset({
  addressable,
  assetPath,
  classIndex,
  functionIndex,
  functionSemantics,
  guid,
  localization,
  scriptByGuid,
  scriptUseCounts,
}) {
  const text = readFileSync(assetPath, "utf8");
  const lines = text.split(/\r?\n/);
  const scriptGuid = matchFirst(
    text,
    /m_Script:\s*\{fileID:\s*11500000,\s*guid:\s*([0-9a-fA-F]+),/,
  );
  const scriptPath = scriptByGuid.get(scriptGuid);
  if (!scriptPath) throw new Error(`Script not found for ${assetPath}: ${scriptGuid}`);
  const scriptText = readFileSync(scriptPath, "utf8");
  const expectedClass = scalarField(text, "m_Name");
  const scriptClassName = findPrimaryClassName(scriptText, expectedClass);
  const sourceChain = resolveSourceChain(scriptClassName, classIndex, scriptPath);
  const relativeAssetPath = relative(nestedRoot, assetPath);
  const pathParts = relativeAssetPath.split(/[\\/]/);
  const topFolder = pathParts[0];
  const inputVariables = parseVariables(lines);
  const flexibleGroups = parseFlexibleGroups(lines);
  const serializedDiscriminators = parseSerializedDiscriminators(lines);
  const richTextAttributes = parseRichTextAttributes(lines);
  const functionId = scalarField(text, "functionID");
  const linkedFunction = functionId ? functionIndex.get(functionId) : null;
  const linkedSemantics = functionId ? functionSemantics.get(functionId) : null;
  const functionBacked = sourceChain.some(
    (source) => source.className === "APCNestedVariable_Math_FunctionReturn",
  );
  const returnTypeId = integerField(text, "ReturnType", 0);
  const returnType = variableTypes[returnTypeId] || [`Type${returnTypeId}`, `类型${returnTypeId}`];
  const executionTypeId = integerField(text, "functionExecutionType", 1);
  const expression =
    scalarField(text, "DescriptionTemplate") ||
    localizedTextFromBlock(text, "ParameterBarInitConfig", localization) ||
    localizedTextFromBlock(text, "Description", localization);
  const directChinese = scalarField(text, "NestedVariableDescriptionChineseContent");
  const nestedLocalized = localizedTextFromBlock(
    text,
    "NestedVariableDescription",
    localization,
  );
  const displayName = scalarField(text, "DisplayName");
  const title = chooseTitle({
    directChinese,
    displayName,
    expression,
    functionBacked,
    linkedSemantics,
    nestedLocalized,
    relativeAssetPath,
  });
  const sourceEvidence = extractSourceEvidence(sourceChain);
  const runtimeStatus = !addressable
    ? "NotAddressable"
    : functionBacked && functionId && !linkedFunction
      ? "MissingSourceFunction"
      : "Available";
  const implementationKind = functionBacked
    ? "FunctionBacked"
    : scriptUseCounts.get(scriptGuid) > 1 || Object.keys(serializedDiscriminators).length
      ? "SerializedShared"
      : "Direct";
  const group = groupByFolder.get(topFolder);
  if (!group) throw new Error(`Unknown top-level group ${topFolder}: ${assetPath}`);
  const secondaryGroups = parseStringList(lines, "SecondaryGroups");
  const tags = unique([
    ...pathParts.slice(1, -1).map(normalizeTag),
    ...secondaryGroups.map(normalizeTag),
  ]).filter(Boolean);
  const returnParameterName = scalarField(text, "returnParameterName") || title;

  const item = {
    addressable,
    assetPath,
    directChinese,
    displayName,
    executionTypeId,
    expression,
    flexibleGroups,
    functionBacked,
    functionId,
    group,
    guid,
    implementationKind,
    inputVariables,
    linkedFunction,
    linkedSemantics,
    nestedVariableId: scalarField(text, "NestedVariableID"),
    relativeAssetPath,
    returnParameterName,
    returnTypeId,
    returnTypeName: returnType[0],
    returnTypeLabel: returnType[1],
    runtimeStatus,
    richTextAttributes,
    scriptClassName,
    scriptGuid,
    scriptPath,
    serializedDiscriminators,
    sourceChain,
    sourceEvidence,
    tags,
    title,
    topFolder,
  };
  return item;
}

function describeNestedVariable(item) {
  let semantic;
  if (item.runtimeStatus === "MissingSourceFunction") {
    semantic = {
      description:
      `该配置原本应通过 APC 方法 \`${item.functionId}\` 计算“${item.title}”，` +
      `但当前工程中找不到这个方法资源，因此无法创建运行时方法副本。调用会直接返回${defaultValueText(item)}。`,
      boundaryNotes: `关联方法 ID \`${item.functionId}\` 在整个 Unity Assets 中不存在。`,
    };
  } else if (item.functionBacked && item.functionId && item.linkedSemantics) {
    semantic = describeFunctionBackedNestedVariable(item);
  } else if (item.functionBacked && item.functionId) {
    semantic = describeFunctionBackedNestedVariable(item);
  } else {
    semantic = describeDirectNestedVariable(item);
  }

  const notes = semantic.boundaryNotes ? [semantic.boundaryNotes] : [];
  if (!item.addressable) {
    notes.push("当前配置不会出现在可用的嵌套变量列表中。");
  }
  const inputDescriptions = {};
  for (const variable of item.inputVariables) {
    inputDescriptions[variable.name] = describeNestedInput(item, variable);
  }
  for (const group of item.flexibleGroups) {
    inputDescriptions[group.groupKey] =
      group.groupKey.replace(/^@/, "") === "StringList"
        ? "按顺序拼接的可重复字符串输入。"
        : `可重复添加的${typeLabel(group)}输入，最少 ${group.minCount} 项，最大数量为${Number(group.maxCount) < 0 ? "不限" : group.maxCount}。`;
  }

  return {
    boundaryNotes: cleanPublicText(notes.join("\n\n")),
    description: cleanPublicText(semantic.description),
    inputDescriptions: Object.fromEntries(
      Object.entries(inputDescriptions).map(([name, value]) => [
        name,
        cleanPublicText(value),
      ]),
    ),
    returnDescription:
      cleanPublicText(
        semantic.returnDescription || `返回${item.returnTypeLabel}结果。`,
      ),
    title: item.title,
  };
}

function cleanPublicText(value) {
  return trimText(
    String(value || "")
      .replaceAll("`", "")
      .replace(/返回(false|true)\b/g, "返回 $1")
      .replace(/空的?([^\s，。；]+)句柄/g, "空$1"),
  );
}

function describeFunctionBackedNestedVariable(item) {
  const supportsSync =
    !item.linkedSemantics?.evidence?.methods ||
    item.linkedSemantics.evidence.methods.includes("SyncRunLogical");
  const linkedBehavior = describeLinkedFunctionBusiness(item);
  if (!supportsSync) {
    return {
      description:
        `${linkedBehavior}当前版本无法在嵌套变量中完成这项计算，因此会直接返回${defaultValueText(item)}。`,
      boundaryNotes:
        `当前版本始终返回${defaultValueText(item)}，不应依赖它得到有效结果。`,
    };
  }
  return {
    description: linkedBehavior,
    boundaryNotes:
      `输入无效、目标不存在或计算无法完成时，返回${defaultValueText(item)}。`,
  };
}

function describeLinkedFunctionBusiness(item) {
  const exact = {
    "7c2fbba2d46347b68972cae44cfb9170":
      "读取自由物体当前绕 Z 轴的旋转角度，适合判断朝向或继续进行角度计算。",
    "2802d4dc9ce4472f8b3bd70e7875c144":
      "按名称查找自由物体，并返回名称完全匹配的对象。",
    "e7bd6c5dc4154a4e8be7d056a6584d9b":
      "读取指定自由物体的名称。",
    "33bea769d1564c02ade5b38db341e99f":
      "读取指定自由物体在场景中的二维世界坐标。",
    "e8c8d418aac546e78b6d9a4bc1c6f396":
      "将两个同类型的值相加。数字结果保留到 5 位小数，二维或三维向量会分别相加各个分量；左右类型不一致时无法得到结果。",
    "b588de68f266464bbe877575cb3a7123":
      "将两个同类型的值相加。数字结果保留到 5 位小数，二维或三维向量会分别相加各个分量；左右类型不一致时无法得到结果。",
    "6d487c4e387b474086a6824051d7a71a":
      "将两个同类型的值相加。数字结果保留到 5 位小数，二维或三维向量会分别相加各个分量；左右类型不一致时无法得到结果。",
    "9c6e8a5875dc4758a046faa6814917f3":
      "判断指定玩家是否拥有给定名称的玩家参数。",
    "0547563380fa4a9eb4d8f2f29c02b4f0":
      "按资源名称查找富精灵，并返回名称完全匹配的资源。",
    "7cb53feef8fb46afa182e30396958b61":
      "按逻辑标签查找实体瓦片。查找范围会自动使用当前游戏模式下可用的实体瓦片。",
    "0a7e50f0415742a38a2b8c350b8cb2da":
      "读取指定实体瓦片在场景中的二维世界坐标。",
    "e39e5715803f462a8ac940bd89bc1334":
      "读取指定计时器当前累计的秒数；未填写名称时读取默认计时器。",
    "8f1e53c708e840518f77b8433563f8e5":
      "判断指定计时器是否已经创建；未填写名称时检查默认计时器。",
    "f448ac7a645c4d47864bae044c48d2a6":
      "按用户 ID 查找用户，并返回 ID 完全匹配的用户。",
    "5921e5da070d488b94f42566a1c52c97":
      "按用户名称查找用户，并返回名称完全匹配的用户。",
    "c86af43e1cb2446e88494f8fc91eec42":
      "读取指定用户的唯一 ID。",
    "cade2efa72df4ec880220ab8b0432946":
      "读取指定用户的显示名称。",
    "682e75e1f8264c34ad630f65d929c1da":
      "检查用户是否有效。注意：虽然名称写的是“是否为空”，但返回 true 实际表示用户存在。",
  };
  if (exact[item.functionId]) return exact[item.functionId];
  if (!item.linkedSemantics?.description) return `关联方法 ID 为 \`${item.functionId}\`。`;
  return normalizeSentence(
    item.linkedSemantics.description
      .replace(/\{([^}]+)\}/g, "输入 `$1`")
      .replace(/执行结果通过[^。]+提供给后续代码块。?/g, "")
      .replace(/当必要对象、运行环境或输入无效时，函数会按源码保护逻辑直接结束。?/g, "")
      .replace(/根据输入参数计算并返回结果。?/g, "根据输入值完成计算并返回结果。")
      .replace(/^业务计算/, "")
      .replaceAll("`", ""),
  );
}

function describeDirectNestedVariable(item) {
  const className = item.scriptClassName;
  const assetName = basename(item.assetPath, ".asset");

  if (className === "APCNestedVariable_ActorEntity_GetActorEntitiesInCircle") {
    return {
      description:
        "查找圆形范围内的所有行动实体。可以按实体类型筛选，类型留空时包含全部类型；圆周边界上的实体也会被计入结果。不同游戏模式下只返回当前模式可用的实体。",
      boundaryNotes:
        "中心点无效时按零坐标处理，负半径按 0 处理；无法建立结果列表时返回空列表。",
    };
  }
  if (className === "APCNestedVariable_ActorEntity_GetActorEntitiesInRectangle") {
    return {
      description:
        "查找矩形范围内的所有行动实体。矩形由两个对角点确定，输入顺序不会影响范围；可以按实体类型筛选，类型留空时包含全部类型，位于边界上的实体也会被计入结果。",
      boundaryNotes:
        "范围端点无效时按零坐标处理；无法建立结果列表时返回空列表。",
    };
  }
  if (className === "APCNestedVariable_ActorEntity_GetActorEntityByName") {
    return {
      description:
        "按名称查找行动实体，并返回名称完全匹配的对象。查找范围会自动使用当前游戏模式下可用的行动实体。",
      boundaryNotes:
        "名称为空、输入不是字符串、当前模式不是 Local/Network，或对应名称映射中不存在实体时返回空行动实体。",
    };
  }
  if (className === "APCNestedVariable_ActorEntity_GetActorEntityName") {
    return {
      description:
        "读取指定行动实体的名称并以字符串返回。",
      boundaryNotes: "输入不能解析为行动实体时返回空字符串。",
    };
  }
  if (className === "APCNestedVariable_ActorEntity_GetActorEntityPosition") {
    return {
      description:
        "读取指定行动实体在场景中的二维位置。",
      boundaryNotes: "输入不能解析为行动实体时返回二维零向量。",
    };
  }
  if (className.startsWith("APCNestedVariable_ActorEntity_GetParameter_")) {
    const integerNote = /_Int$/.test(className)
      ? "整数会作为可继续参与数字运算的整数值返回。"
      : /Vector2Int/.test(className)
        ? "二维整数坐标会以二维向量返回。"
        : /Vector3Int/.test(className)
          ? "三维整数坐标会以三维向量返回。"
          : "";
    return {
      description:
        `从指定行动实体读取名为“参数名”的${sourceValueTypeLabel(item)}参数。既可以读取实体自带参数，也可以读取用户创建的自定义参数；同名但类型不同的参数不会被误读。${integerNote}`,
      boundaryNotes: `实体为空、参数不存在或参数类型不符时返回${defaultValueText(item)}。`,
    };
  }

  if (className === "APCNestedVariable_CustomUI_AsUIComponent") {
    const sourceType = assetName.match(/CustomUI_(Button|Image|Text|Container)AsUIComponent/)?.[1] || "UI";
    return {
      description:
        `把${translateUiSourceType(sourceType)}转换为同一界面节点对应的通用 UI 组件，便于使用只接受 UI 组件的其他节点。`,
      boundaryNotes: "输入为空或对应界面节点不存在时返回空 UI 组件。",
    };
  }
  if (className === "APCNestedVariable_CustomUI_ComponentAlpha") {
    return describeUiNodeProperty("透明度", "`TryGetNodeAlpha`", "数字 0");
  }
  if (className === "APCNestedVariable_CustomUI_ComponentOffset") {
    return describeUiNodeProperty("当前位移", "`TryGetNodeOffset`", "二维零向量");
  }
  if (className === "APCNestedVariable_CustomUI_ComponentSize") {
    return describeUiNodeProperty("当前尺寸", "`TryGetNodeSize`", "二维零向量");
  }
  if (className === "APCNestedVariable_CustomUI_Anchor") {
    const target = item.serializedDiscriminators.parentAnchor === "1"
      ? "相对父节点的锚点"
      : "节点自身锚点";
    return {
      description:
        `读取 UI 组件${target}，并返回便于后续判断的锚点名称，例如居中、左上或右下。`,
      boundaryNotes: "组件无效或没有对应锚点信息时返回“Center”。",
    };
  }
  if (className === "APCNestedVariable_CustomUI_DimensionRule") {
    return describeUiDimensionRule(item);
  }
  if (className.startsWith("APCNestedVariable_CustomUI_GetUI")) {
    const registryMethod = {
      APCNestedVariable_CustomUI_GetUIButtonByID: "TryGetUIButtonById",
      APCNestedVariable_CustomUI_GetUIComponentByID: "TryGetUIComponentById",
      APCNestedVariable_CustomUI_GetUIContainerByID: "TryGetUIContainerById",
      APCNestedVariable_CustomUI_GetUIImageByID: "TryGetUIImageById",
      APCNestedVariable_CustomUI_GetUITextByID: "TryGetUITextById",
    }[className];
    return {
      description:
        `按界面节点 ID 查找${item.returnTypeLabel}。只有节点实际类型与要求一致时才会返回结果。`,
      boundaryNotes: `ID 为空、节点不存在或类型不匹配时返回空${item.returnTypeLabel}。`,
    };
  }
  if (className === "APCNestedVariable_CustomUI_ImageRichSprite") {
    return {
      description:
        "读取 UI 图片当前使用的富精灵资源，可用于比较图片资源或把同一资源传给其他界面节点。",
      boundaryNotes:
        "图片无效、未设置富精灵或资源无法找到时返回空富精灵。",
    };
  }
  if (className === "APCNestedVariable_CustomUI_TextContent") {
    return {
      description:
        "读取 UI 文本当前显示的文字内容。",
      boundaryNotes: "文本无效或尚未设置内容时返回空字符串。",
    };
  }

  if (className === "APCNestedVariable_Data_ListBoolAnd") {
    return {
      description:
        "检查布尔值列表中的所有有效项目。只有列表至少包含一个布尔值，并且这些值全部为 true 时才返回 true。",
      boundaryNotes: "列表无法解析、类型不是布尔列表、列表为空或没有实际布尔项时返回 false。",
    };
  }
  if (className === "APCNestedVariable_Data_ListBoolOr") {
    return {
      description:
        "检查布尔值列表中的所有有效项目。只要其中任意一个值为 true 就返回 true。",
      boundaryNotes: "列表无法解析、类型不是布尔列表、列表为空或没有 true 时返回 false。",
    };
  }
  if (className === "APCNestedVariable_Data_ListFloatMax" || className === "APCNestedVariable_Data_ListFloatMin") {
    const mode = className.endsWith("Max") ? "最大" : "最小";
    return {
      description:
        `遍历数字列表并返回其中的${mode}值。无法作为数字读取的项目会被忽略。`,
      boundaryNotes: "列表无法解析、类型不是数字列表、列表为空或没有实际 float 项时返回 0。",
    };
  }
  if (className === "APCNestedVariable_Data_ScoreSortedPlayerList") {
    return {
      description:
        "收集当前所有玩家并按用户得分排序。正序为低分到高分，倒序为高分到低分；分数相同时按玩家名称或 ID 保持稳定顺序，也可以选择随机打乱。",
      boundaryNotes:
        "排序方式无效时使用正序；无法取得用户得分时按 0 分处理，无法建立结果列表时返回空列表。",
    };
  }
  if (className.startsWith("APCNestedVariable_Data_TemporaryList_")) {
    return {
      description:
        `按输入顺序创建一个临时${elementTypeLabel(item)}列表。空输入会被跳过，类型不匹配的输入不会加入列表。`,
      boundaryNotes:
        `无法建立临时列表时返回空${item.returnTypeLabel}。`,
    };
  }

  if (/APCNestedVariable_C_LevelTableItem_/.test(className)) {
    return {
      description:
        `从关卡表中读取指定名称的${sourceValueTypeLabel(item)}项目。该版本只返回已同步、客户端可见的数据，适合在客户端逻辑中安全读取关卡表。`,
      boundaryNotes:
        `表或项目不存在、类型不匹配或数据尚未同步时返回${defaultValueText(item)}。`,
    };
  }
  if (/APCNestedVariable_LevelTableItem_(Bool|Float|Int|String|Vector)/.test(className)) {
    return {
      description:
        `从当前关卡表中按名称读取${sourceValueTypeLabel(item)}项目。运行游戏时读取当前关卡数据，在编辑器预览时也可以读取正在编辑的关卡表。`,
      boundaryNotes: `表、项或类型不匹配时返回${defaultValueText(item)}。`,
    };
  }
  if (className === "APCNestedVariable_LevelTableItemByIndex") {
    return describeTableItemByIndex(item, "关卡", "`LevelTableItemUtility` 定位当前运行时或编辑器关卡表");
  }
  if (className === "APCNestedVariable_LevelTableItemCount") {
    return {
      description:
        "返回指定关卡表中的项目总数。不同类型的项目都会计入，不会按类型筛选。",
      boundaryNotes: "找不到关卡表时返回 -1，并以整数数字变量表示。",
    };
  }
  if (className === "APCNestedVariable_LevelTableItemExists") {
    return describeTableItemExists("关卡", "`LevelTableItemTypeResolver`", "`LevelTableItemUtility`");
  }
  if (className === "APCNestedVariable_LevelTableItemNameByIndex") {
    return describeTableItemNameByIndex("关卡", "`LevelTableItemUtility` 定位当前运行时或编辑器关卡表");
  }

  if (className === "APCNestedVariable_GlobalDictionaryContainsKey") {
    return {
      description:
        "判断指定全局字典中是否存在某个键。需要同时指定字典的值类型，因为不同值类型的同名字典彼此独立。",
      boundaryNotes: "类型不受支持、字典名为空、字典不存在或键不存在时返回 false。",
    };
  }
  if (className === "APCNestedVariable_GlobalDictionaryExists") {
    return {
      description:
        "判断指定名称和指定值类型的全局字典是否存在。不同值类型的同名字典会被视为不同字典。",
      boundaryNotes: "同名但值类型不同的字典不会命中；类型不受支持或名称为空时返回 false。",
    };
  }
  if (className === "APCNestedVariable_GlobalDictionaryItem") {
    return {
      description:
        `从指定全局字典中读取字符串键对应的${sourceValueTypeLabel(item)}值。`,
      boundaryNotes: `字典名或键为空、字典不存在、键不存在时返回${defaultValueText(item)}。`,
    };
  }
  if (className === "APCNestedVariable_GlobalDictionaryItemCount") {
    return {
      description:
        "返回指定全局字典中的键值对数量。需要同时指定字典的值类型。",
      boundaryNotes: "类型不受支持、名称为空或字典不存在时返回 -1。",
    };
  }
  if (className === "APCNestedVariable_GlobalHashSetContainsValue") {
    return {
      description:
        "判断指定全局集合中是否包含给定值。集合类型与输入值类型必须一致。",
      boundaryNotes: "类型不受支持、集合不存在、值为空或值类型不完全一致时返回 false。",
    };
  }
  if (className === "APCNestedVariable_GlobalHashSetExists") {
    return {
      description:
        "判断指定名称和指定元素类型的全局集合是否存在。不同元素类型的同名集合会被视为不同集合。",
      boundaryNotes: "同名但元素类型不同的集合不会命中；类型不受支持或名称为空时返回 false。",
    };
  }
  if (className === "APCNestedVariable_GlobalHashSetValueCount") {
    return {
      description:
        "返回指定全局集合中的元素数量。集合中的重复值只会计算一次。",
      boundaryNotes: "类型不受支持、名称为空或集合不存在时返回 -1。",
    };
  }
  if (className.startsWith("APCNestedVariable_GlobalList_")) {
    return {
      description:
        `取得指定名称的全局${item.returnTypeLabel}，供后续列表节点继续读取或修改同一个列表。此操作不会复制列表内容。`,
      boundaryNotes: "列表名为空时仍会返回列表入口，但后续操作通常无法找到对应列表。",
    };
  }
  if (/APCNestedVariable_C_GlobalTableItem_/.test(className)) {
    return {
      description:
        `从全局表中读取指定名称的${sourceValueTypeLabel(item)}项目。该版本只返回已同步、客户端可见的数据。`,
      boundaryNotes:
        `表项缺失、类型不符或未同步时会提交“变量为空或未同步”的警告日志，并返回${defaultValueText(item)}。`,
    };
  }
  if (/APCNestedVariable_GlobalTableItem_(Bool|Float|Int|String|Vector)/.test(className)) {
    return {
      description:
        `从指定全局表中按名称读取${sourceValueTypeLabel(item)}项目。`,
      boundaryNotes: `表、项或类型不匹配时返回${defaultValueText(item)}。`,
    };
  }
  if (className === "APCNestedVariable_GlobalTableItemByIndex") {
    return describeTableItemByIndex(item, "全局", "从 `Table.GlobalTableBuffer` 按名称取得全局表");
  }
  if (className === "APCNestedVariable_GlobalTableItemCount") {
    return {
      description:
        "返回指定全局表中的项目总数。不同类型的项目都会计入，不会按类型筛选。",
      boundaryNotes: "找不到全局表时返回 -1，并以整数数字变量表示。",
    };
  }
  if (className === "APCNestedVariable_GlobalTableItemExists") {
    return describeTableItemExists("全局", "运行时 `Type` 变量解析逻辑", "`Table.GlobalTableBuffer` 与 `TableItemUtility`");
  }
  if (className === "APCNestedVariable_GlobalTableItemNameByIndex") {
    return describeTableItemNameByIndex("全局", "从 `Table.GlobalTableBuffer` 按名称取得全局表");
  }

  if (className === "APCNestedVariable_C_PersonalDictionaryItem") {
    return {
      description:
        `从指定个人字典中读取给定键对应的${sourceValueTypeLabel(item)}值。个人字典只在当前代码执行范围内使用。`,
      boundaryNotes: `类型不受支持、字典名或键为空、字典或键不存在时返回${defaultValueText(item)}。`,
    };
  }
  if (className === "APCNestedVariable_C_PersonalListItem") {
    return {
      description:
        `从指定个人列表中读取索引位置上的${item.returnTypeLabel.replace(/列表$/, "")}。索引从 0 开始，小数索引会先向下取整。`,
      boundaryNotes: `列表名为空、列表不存在或索引越界时返回${defaultValueText(item)}。`,
    };
  }

  if (className === "APCNestedVariable_Player_GetPlayerByID") {
    return describePlayerLookup("ID", "`IPlayer.TryGetPlayerById`");
  }
  if (className === "APCNestedVariable_Player_GetPlayerByName") {
    return describePlayerLookup("名称", "`IPlayer.TryGetPlayerByName`");
  }
  if (className === "APCNestedVariable_Player_GetPlayerByIndex") {
    return {
      description:
        "按索引获取当前玩家列表中的玩家。索引从 0 开始，小数部分会被直接舍去。",
      boundaryNotes: "索引不是数字、索引为负、超出玩家数量或当前没有玩家数据时返回空玩家。",
    };
  }
  if (className === "APCNestedVariable_Player_GetPlayerIndex") {
    return {
      description:
        "返回指定玩家在当前玩家列表中第一次出现的索引，索引从 0 开始。",
      boundaryNotes: "玩家为空、当前没有玩家数据或玩家不在列表中时返回 -1。",
    };
  }
  if (className.endsWith("_GetPlayerID")) {
    return describePlayerProperty("唯一 ID", "空字符串");
  }
  if (className.endsWith("_GetPlayerName")) {
    return describePlayerProperty("显示名称", "空字符串");
  }
  if (className.endsWith("_GetPlayerPosition")) {
    return describePlayerProperty("二维世界坐标", "二维零向量");
  }
  if (className.endsWith("_GetUser")) {
    return {
      description:
        "获取当前与指定玩家关联的用户。",
      boundaryNotes: "玩家为空或未关联用户时返回空用户。",
    };
  }
  if (className.endsWith("_PlayerIsAlive")) {
    return {
      description:
        "判断指定玩家当前是否存活。玩家存在且未死亡时返回 true。",
      boundaryNotes: "玩家为空或当前无法取得玩家状态时返回 false。",
    };
  }
  if (className === "APCNestedVariable_Player_PlayerIsNul") {
    return {
      description:
        "检查玩家是否有效。注意：虽然名称写的是“是否为空”，但返回 true 实际表示玩家存在。",
      boundaryNotes: "玩家为空或无效时返回 false。",
    };
  }
  if (className === "APCNestedVariable_Player_GetPlayerOperationState") {
    return {
      description:
        "查询指定玩家当前是否正在执行某个操作，例如移动、跳跃或交互。",
      boundaryNotes: "玩家或操作名称无效时返回的状态可能为 false。",
    };
  }

  if (className === "APCNestedVariable_FreeObject_GetFreeObjectScale") {
    return {
      description:
        "读取指定自由物体当前的二维缩放值。",
      boundaryNotes: "自由物体无效时返回二维零向量。",
    };
  }
  if (className === "APCNestedVariable_Resource_RichSprite") {
    return {
      description:
        "按资源 ID 查找富精灵。",
      boundaryNotes: "ID 为空或找不到对应资源时返回空富精灵。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetGridPosition") {
    return {
      description:
        "读取指定瓦片在所属瓦片地图中的二维网格坐标。",
      boundaryNotes: "瓦片不能解析到瓦片地图或局部坐标时返回二维零向量。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetMainTilemap") {
    return {
      description:
        "按瓦片地图类型获取该类别的主瓦片地图。",
      boundaryNotes: "类型名称无效或该类别没有主瓦片地图时返回空瓦片地图。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetTilemap") {
    return {
      description:
        "获取承载指定瓦片的瓦片地图。",
      boundaryNotes: "瓦片为空或不属于任何可用瓦片地图时返回空瓦片地图。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetTileName") {
    return {
      description:
        "读取指定瓦片的名称。",
      boundaryNotes: "瓦片为空或无法解析名称时返回空字符串。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetTileNamespace") {
    return {
      description:
        "读取指定瓦片所属的命名空间。无论瓦片来自运行中的关卡还是瓦片地图资源，都会尝试解析其实际命名空间。",
      boundaryNotes: "两条解析路径都失败或命名空间为空时返回空字符串。",
    };
  }
  if (className === "APCNestedVariable_Tile_GetWorldPosition") {
    return {
      description:
        "读取指定瓦片在场景中的二维世界坐标。",
      boundaryNotes: "瓦片为空或无法解析世界坐标时返回二维零向量。",
    };
  }
  if (className === "APCNestedVariable_Tile_WorldPositionToGridPosition") {
    return {
      description:
        "把给定的二维世界坐标转换为指定瓦片地图中的网格坐标。",
      boundaryNotes: "瓦片地图、Unity Tilemap 或世界坐标类型无效时返回二维零向量。",
    };
  }
  if (className === "APCNestedVariable_User_GetCameraPosition") {
    return {
      description: "读取指定用户当前记录的二维镜头位置。",
      boundaryNotes: "用户为空时返回二维零向量。",
    };
  }
  if (className === "APCNestedVariable_User_GetPlayerColor") {
    return {
      description:
        "读取指定用户的颜色，并以六位 RGB 颜色字符串返回。",
      boundaryNotes: "当前无法取得用户颜色时返回白色。",
    };
  }
  if (className === "APCNestedVariable_Vector2ToAngle") {
    return {
      description:
        "计算二维向量相对正 X 轴的方向角，逆时针为正，结果通常位于 -180 到 180 度。",
      boundaryNotes: "输入无效或为零向量时返回 0 度。",
    };
  }
  if (className === "APCNestedVariable_Vector2UnitFromAngle") {
    return {
      description:
        "把角度转换为长度为 1 的二维方向向量。0 度指向正 X 轴，角度增大时方向逆时针旋转。",
      boundaryNotes: "输入缺失或不是数字时角度按 0 处理，结果为 (1, 0)。",
    };
  }
  if (className === "APCNestedVariable_Utility_KeyCode") {
    return {
      description:
        "把数字转换为整数按键码，供需要按键输入的节点使用。",
      boundaryNotes: "输入缺失或不是数字时返回 0；数值是否对应有效按键需要由使用者保证。",
    };
  }
  if (className === "APCNestedVariable_BoolNot") {
    return {
      description:
        "对输入的布尔值取反：true 返回 false，false 返回 true。",
      boundaryNotes: "输入缺失或不是布尔值时按 false 处理，因此返回 true。",
    };
  }
  if (
    className === "APCNestedVariable_RichText_WrapTag" ||
    className === "APCNestedVariable_RichText_StandaloneTag"
  ) {
    return describeRichTextNestedVariable(item);
  }

  throw new Error(
    `No source-driven nested-variable description rule for ${className}: ${item.relativeAssetPath}`,
  );
}

function describeUiNodeProperty(propertyName, methodName, fallback) {
  return {
    description: `读取指定 UI 组件的${propertyName}。`,
    boundaryNotes: `组件无效或没有对应属性时返回${fallback}。`,
  };
}

function describeUiDimensionRule(item) {
  const target = {
    0: "X 位移",
    1: "Y 位移",
    2: "宽度",
    3: "高度",
    4: "最小宽度",
    5: "最小高度",
    6: "最大宽度",
    7: "最大高度",
  }[Number(item.serializedDiscriminators.target)] || "未知维度";
  const field = Number(item.serializedDiscriminators.field);
  const fieldBehavior = {
    0: `返回${target}使用的布局模式名称，例如像素、百分比、跟随或适应`,
    1: `返回${target}配置中的百分比数值`,
    2: `返回${target}配置中的像素数值`,
    3: `判断${target}是否使用自动适应模式`,
  }[field] || "返回空字符串";
  return {
    description: `读取指定 UI 组件的${target}布局设置，并${fieldBehavior}。`,
    boundaryNotes:
      "组件无效或没有对应布局设置时，像素值和百分比返回 0，自动适应返回 false，布局模式返回默认的像素模式。",
  };
}

function describeTableItemByIndex(item, tableKind, lookupText) {
  return {
    description:
      `按索引读取${tableKind}表中的${sourceValueTypeLabel(item)}项目。索引从 0 开始，小数索引会先向下取整；索引对应表中的完整项目顺序，不会先按类型分组。`,
    boundaryNotes: `${tableKind}表不存在、索引越界或该位置参数类型不符时返回${defaultValueText(item)}。`,
  };
}

function describeTableItemExists(tableKind, resolverText, tableText) {
  return {
    description:
      `判断${tableKind}表中是否存在指定名称和指定类型的项目。名称相同但类型不同的项目不会被视为匹配。`,
    boundaryNotes: "类型无效、表不存在、项目名为空或项目类型不匹配时返回 false。",
  };
}

function describeTableItemNameByIndex(tableKind, lookupText) {
  return {
    description:
      `按索引读取${tableKind}表中的项目名称。索引从 0 开始，小数索引会先向下取整，且不同类型的项目共享同一套索引顺序。`,
    boundaryNotes: `${tableKind}表不存在、索引越界或该位置参数为空时返回空字符串。`,
  };
}

function describePlayerLookup(keyLabel, methodName) {
  return {
    description:
      `按${keyLabel}查找玩家，并返回${keyLabel}完全匹配的玩家。`,
    boundaryNotes: `${keyLabel}缺失、输入不是字符串或没有匹配玩家时返回空玩家。`,
  };
}

function describePlayerProperty(propertyText, fallback) {
  return {
    description: `读取指定玩家的${propertyText}。`,
    boundaryNotes: `玩家为空时返回${fallback}。`,
  };
}

function describeRichTextNestedVariable(item) {
  const tagName = item.serializedDiscriminators.tagName || "";
  const wrapping = item.scriptClassName === "APCNestedVariable_RichText_WrapTag";
  const attributes = item.richTextAttributes || [];
  const attributeText = attributes.length
    ? attributes.map(describeRichTextAttribute).join("；")
    : "该标签不需要额外属性";
  const openingRule = attributes.length
    ? "所有配置属性都因空值被省略时不会生成起始标签"
    : "没有属性配置时直接生成标签";
  const colorBehavior = tagName === "color"
    ? "颜色值没有以 # 开头时会自动补上 #。"
    : "";

  if (wrapping) {
    return {
      description:
        `使用“${tagName}”富文本标签包裹输入内容。${attributeText}。数字会使用稳定的小数格式；主属性写在等号后，具名属性按“属性名=值”写入。没有可用属性时直接返回原内容。${colorBehavior}`,
      boundaryNotes:
        tagName === "color"
          ? "内容为空时当前版本可能无法完成颜色包装；颜色值为空时直接返回原内容。"
          : "标签名为空或全部必需属性为空时不生成包装标签；内容缺失时按空字符串处理。",
    };
  }
  return {
    description:
      `生成一个独立的“${tagName}”富文本标签，不附加正文或结束标签。${attributeText}。数字会使用稳定的小数格式；主属性写在等号后，具名属性按“属性名=值”写入。${colorBehavior}`,
    boundaryNotes:
      attributes.length
        ? "标签名为空或全部配置属性都被省略时返回空字符串。"
        : "标签名为空时返回空字符串；该标签没有输入属性。",
  };
}

function describeRichTextAttribute(attribute) {
  const valueType = variableTypes[Number(attribute.valueType)]?.[1] || "字符串";
  const target = attribute.attributeName
    ? `写入“${attribute.attributeName}”属性`
    : "写入标签主值";
  const quote = attribute.quoteValue === "1" ? "并包在双引号中" : "且不加引号";
  const empty = attribute.omitWhenEmpty === "1" ? "空值时省略" : "空值时仍保留";
  return `输入“${attribute.inputVariableName}”按${valueType}读取，${target}，${quote}，${empty}`;
}

function describeNestedInput(item, variable) {
  const name = variable.name;
  const linked = item.linkedSemantics?.inputDescriptions?.[name];
  if (item.functionBacked && linked) return linked;
  if (name === "ActorEntity" && /Range/.test(item.sourceChain.map((x) => x.className).join(" "))) {
    return "要筛选的行动实体类型；留空表示包含全部类型。";
  }
  if (name === "Radius") return "圆形半径；负数会按 0 处理。";
  if (name === "Index" && /FloorToInt/.test(item.sourceChain.map((x) => x.text).join("\n"))) {
    return "从零开始的数字索引；小数会先向下取整。";
  }
  if (name === "Type") {
    return "要查询的数据类型，例如字符串、数字、布尔值或向量。";
  }
  if (name === "UIComponent") return "要读取属性的 UI 组件。";
  if (name === "Player") return "目标玩家。";
  if (
    name === "Name" &&
    /(?:GetParameter|ExistParameter)/.test(item.sourceChain.map((x) => x.className).join(" "))
  ) {
    return "要读取或检查的参数名称。";
  }
  const richAttribute = item.richTextAttributes?.find((attribute) => attribute.inputVariableName === name);
  if (richAttribute) return `${describeRichTextAttribute(richAttribute)}。`;
  return describeParameter(name, typeLabel(variable));
}

function sourceValueTypeLabel(item) {
  if (/Vector2Int/.test(item.scriptClassName) || /Vector2Int/.test(item.assetPath)) return "二维整数向量";
  if (/Vector3Int/.test(item.scriptClassName) || /Vector3Int/.test(item.assetPath)) return "三维整数向量";
  if (/_Int/.test(item.scriptClassName) || /_Int/.test(item.assetPath)) return "整数";
  return item.returnTypeLabel;
}

function elementTypeLabel(item) {
  return item.returnTypeLabel.replace(/列表$/, "");
}

function defaultValueText(item) {
  const value = {
    String: "空字符串",
    Float: "数字 0",
    Bool: "`false`",
    Vector2: "二维零向量",
    Vector3: "三维零向量",
    Player: "空玩家",
    TileEntity: "空实体瓦片",
    Tile: "空瓦片",
    Projectile: "空弹射物",
    FreeObject: "空自由物体",
    RichSprite: "空富精灵",
    User: "空用户",
    Tilemap: "空瓦片地图句柄",
    ActorEntity: "空行动实体",
    UIComponent: "空 UI 组件句柄",
    UIButton: "空 UI 按钮句柄",
    UIText: "空 UI 文本句柄",
    UIImage: "空 UI 图片句柄",
    UIContainer: "空 UI 容器句柄",
  }[item.returnTypeName];
  return value || (item.returnTypeName.startsWith("List_")
    ? `空的${item.returnTypeLabel}句柄`
    : `${item.returnTypeLabel}类型默认值`);
}

function translateUiSourceType(value) {
  return {
    Button: "按钮",
    Image: "图片",
    Text: "文本",
    Container: "容器",
  }[value] || "UI 对象";
}

function chooseTitle({
  directChinese,
  displayName,
  expression,
  functionBacked,
  linkedSemantics,
  nestedLocalized,
  relativeAssetPath,
}) {
  const richTextMatch = basename(relativeAssetPath, ".asset").match(
    /^APCNestedVariable_RichText_(.+)$/,
  );
  if (richTextMatch && richTextTitles[richTextMatch[1]]) {
    return `富文本：${richTextTitles[richTextMatch[1]]}`;
  }
  if (functionBacked && linkedSemantics?.title) return linkedSemantics.title;
  for (const candidate of [directChinese, nestedLocalized]) {
    const clean = cleanTitle(candidate);
    if (isGoodChinese(clean)) return clean;
  }
  if (isGoodChinese(displayName)) return cleanTitle(displayName);
  const expressionTitle = cleanTitle(expression);
  if (isGoodChinese(expressionTitle)) return expressionTitle;
  if (linkedSemantics?.title) {
    const suffix = valueTypeSuffix(relativeAssetPath);
    return suffix ? `${linkedSemantics.title}（${suffix}）` : linkedSemantics.title;
  }
  return translateIdentifier(
    basename(relativeAssetPath, ".asset").replace(/^APCNestedVariable_/, ""),
  );
}

function disambiguateTitles(items) {
  let groups = groupBy(items, (item) => item.title);
  for (const duplicates of groups.values()) {
    if (duplicates.length < 2) continue;
    for (const item of duplicates) {
      const context = titleContext(item);
      if (context) item.title = `${item.title}（${context}）`;
    }
  }
  groups = groupBy(items, (item) => item.title);
  for (const duplicates of groups.values()) {
    if (duplicates.length < 2) continue;
    for (const item of duplicates) {
      const returnName = translateReturnName(item.returnParameterName);
      if (returnName) item.title = `${item.title}（${returnName}）`;
    }
  }
  groups = groupBy(items, (item) => item.title);
  for (const duplicates of groups.values()) {
    if (duplicates.length < 2) continue;
    for (const item of duplicates) {
      const sourceName = basename(item.assetPath, ".asset").replace(
        /^APCNestedVariable_/,
        "",
      );
      item.title = `${item.title}（${translateIdentifier(sourceName)}）`;
    }
  }
}

function titleContext(item) {
  const parts = item.relativeAssetPath.split(/[\\/]/);
  const subtype = parts.length > 2 ? parts[1] : "";
  const labels = {
    Bool: "布尔值",
    Float: "数字",
    String: "字符串",
    Vector2: "二维向量",
    Vector3: "三维向量",
  };
  if (labels[subtype]) return labels[subtype];
  if (basename(item.assetPath).startsWith("APCNestedVariable_C_")) return "客户端";
  return "";
}

function translateReturnName(value) {
  return {
    X: "X 分量",
    Y: "Y 分量",
    Z: "Z 分量",
  }[value] || "";
}

function cleanTitle(value) {
  return trimText(value)
    .replace(/\{[^}]+\}/g, "")
    .replace(/^DescriptionTemplate:\s*/i, "")
    .replace(/[。；;：:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanExpression(value) {
  return trimText(value).replace(/\s+/g, " ").trim();
}

function normalizeTypeTokens(value) {
  return String(value || "")
    .replaceAll("Vector3Int", "三维整数向量")
    .replaceAll("Vector2Int", "二维整数向量")
    .replaceAll("ActorEntity", "行动实体")
    .replaceAll("TileEntity", "实体瓦片")
    .replaceAll("FreeObject", "自由物体")
    .replaceAll("RichSprite", "富精灵")
    .replaceAll("Vector3", "三维向量")
    .replaceAll("Vector2", "二维向量")
    .replaceAll("Projectile", "弹射物")
    .replaceAll("Tilemap", "瓦片地图")
    .replaceAll("Player", "玩家")
    .replaceAll("User", "用户")
    .replaceAll("Tile", "瓦片")
    .replaceAll("String", "字符串")
    .replaceAll("Float", "数字")
    .replaceAll("Bool", "布尔值")
    .replaceAll("Int", "整数")
    .replaceAll("布尔值值", "布尔值")
    .replaceAll("获取玩家的操作的状态", "获取玩家操作状态")
    .replaceAll("获取 富精灵", "获取富精灵")
    .replace(/\s+/g, " ")
    .trim();
}

function refineTitle(item, title) {
  const name = basename(item.assetPath, ".asset");
  const exact = [
    [/Vector2FloatMultiplication/, "二维向量乘数字"],
    [/Vector2Multiplication/, "二维向量乘法"],
    [/Vector3FloatMultiplication/, "三维向量乘数字"],
    [/Vector3Multiplication/, "三维向量乘法"],
    [/Vector2SplitX/, "二维向量 X 分量"],
    [/Vector2SplitY/, "二维向量 Y 分量"],
    [/Vector3SplitX/, "三维向量 X 分量"],
    [/Vector3SplitY/, "三维向量 Y 分量"],
    [/Vector3SplitZ/, "三维向量 Z 分量"],
    [/LevelTableItemNameByIndex/, "通过索引获取关卡表项名称"],
    [/GlobalTableItemNameByIndex/, "通过索引获取全局表项名称"],
  ];
  for (const [pattern, replacement] of exact) {
    if (pattern.test(name)) return replacement;
  }
  if (/PersonalListItem_/.test(name)) {
    return `个人列表项（${item.returnTypeLabel}）`;
  }
  return title;
}

function translateIdentifier(value) {
  const replacements = [
    ["C_", "客户端"],
    ["ActorEntity", "行动实体"],
    ["CustomUI", "自定义 UI"],
    ["FreeObject", "自由物体"],
    ["Global", "全局"],
    ["Personal", "个人"],
    ["Temporary", "临时"],
    ["LevelTable", "关卡表"],
    ["Table", "表"],
    ["Dictionary", "字典"],
    ["HashSet", "集合"],
    ["List", "列表"],
    ["Player", "玩家"],
    ["User", "用户"],
    ["TileEntity", "实体瓦片"],
    ["Tilemap", "瓦片地图"],
    ["Tile", "瓦片"],
    ["Projectile", "弹射物"],
    ["RichSprite", "富精灵"],
    ["RichText", "富文本"],
    ["Get", "获取"],
    ["ByIndex", "（按索引）"],
    ["ByName", "（按名称）"],
    ["ByID", "（按 ID）"],
    ["Exists", "是否存在"],
    ["Contains", "是否包含"],
    ["Count", "数量"],
    ["Addition", "加法"],
    ["Subtraction", "减法"],
    ["Multiplication", "乘法"],
    ["Division", "除法"],
    ["Equals", "是否相等"],
    ["Not", "取反"],
    ["ToString", "转字符串"],
    ["String", "字符串"],
    ["Float", "数字"],
    ["Bool", "布尔值"],
    ["Vector2", "二维向量"],
    ["Vector3", "三维向量"],
  ];
  let result = String(value || "").replaceAll("_", " ");
  for (const [from, to] of replacements) result = result.replaceAll(from, to);
  return result.replace(/\s+/g, " ").trim();
}

function buildSemanticsCatalog(items) {
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: {
      nestedRoot: toUnityPath(relative(unityProject, nestedRoot)),
      addressables: toUnityPath(relative(unityProject, nestedAddressablesPath)),
    },
    variables: items.map((item) => ({
      assetPath: toUnityPath(relative(unityProject, item.assetPath)),
      boundaryNotes: item.generatedSemantics.boundaryNotes,
      description: item.generatedSemantics.description,
      evidence: {
        implementationKind: item.implementationKind,
        legacyFunctionId: item.functionBacked ? "" : item.functionId,
        linkedFunctionId: item.functionBacked ? item.functionId : "",
        linkedFunctionPath: item.functionBacked
          ? item.linkedFunction?.unityPath || ""
          : "",
        richTextAttributes: item.richTextAttributes,
        serializedDiscriminators: item.serializedDiscriminators,
        sourceFiles: item.sourceEvidence.sourceFiles,
      },
      guid: item.guid,
      inputDescriptions: item.generatedSemantics.inputDescriptions,
      nestedVariableId: item.nestedVariableId,
      returnDescription: item.generatedSemantics.returnDescription,
      reviewed: true,
      reviewMethod: "source-dispatch-inheritance-serialized-branch-and-linked-function",
      runtimeStatus: item.runtimeStatus,
      title: item.generatedSemantics.title,
    })),
  };
}

function validateSemanticsCatalog(items, catalog) {
  if (!catalog || !Array.isArray(catalog.variables) || catalog.variables.length !== items.length) {
    throw new Error("Generated nested-variable semantics catalog has an invalid item count.");
  }
  const userFacingViolations = [];
  for (let index = 0; index < catalog.variables.length; index++) {
    const semantic = catalog.variables[index];
    const item = items[index];
    const description = trimText(semantic.description);
    if (!description || description.length < 10) {
      throw new Error(`Generated semantics description is too short: ${item.relativeAssetPath}`);
    }
    if (/\{[^}]+\}/.test(description)) {
      throw new Error(`Generated semantics contains localization placeholders: ${item.relativeAssetPath}`);
    }
    if (description.includes("运行时读取配置的输入参数并返回")) {
      throw new Error(`Generated semantics uses the rejected fallback phrase: ${item.relativeAssetPath}`);
    }
    const normalizedDescription = normalizeComparableText(description);
    for (const sourceText of [item.expression, item.directChinese, item.displayName]) {
      const normalizedSource = normalizeComparableText(sourceText);
      if (normalizedSource && normalizedDescription === normalizedSource) {
        throw new Error(`Generated semantics copies a source localization field: ${item.relativeAssetPath}`);
      }
    }
    for (const [fieldName, value] of [
      ["description", semantic.description],
      ["boundaryNotes", semantic.boundaryNotes],
      ...Object.entries(semantic.inputDescriptions || {}).map(([name, value]) => [
        `inputDescriptions.${name}`,
        value,
      ]),
    ]) {
      const terms = internalImplementationTerms(value);
      if (terms.length) {
        userFacingViolations.push(
          `${item.relativeAssetPath} ${fieldName}: ${terms.join(", ")}`,
        );
      }
    }
  }
  if (userFacingViolations.length) {
    throw new Error(
      `User-facing semantics still expose internal implementation terms (${userFacingViolations.length}):\n` +
      userFacingViolations.slice(0, 40).join("\n"),
    );
  }
}

function internalImplementationTerms(value) {
  const text = String(value || "");
  const patterns = [
    ["code formatting", /`/],
    ["source wording", /本 SO|源码|共享脚本|序列化|业务计算/],
    ["serialized discriminator", /\b(?:target|field)=\d+|targetParameterType|targetValueType|targetListType/],
    ["runtime API", /\b(?:RootResourcePool|APCRuntimeHandle|APCManager|IAPCSource|APCCustomUIRegistry|LevelTableItemUtility|TableItemUtility|BuildInFunction\w*|InputManager|TileManager|SyncRun\w*|RunLogical|Mathf|IsInt|NodeData|Owner|Transform|IActorEntity|IPlayer|IUser|ITilemapData|TileRuntimeData|TileBase|CustomUI\w*)\b/],
    ["method name", /\bTryGet[A-Z]\w*/],
    ["storage member", /\bParameters\b/],
  ];
  return patterns.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

function readSemanticsCatalog(items) {
  assertFile(semanticsPath, "Nested-variable semantics catalog");
  const catalog = readJson(semanticsPath);
  if (catalog.version !== 1 || !Array.isArray(catalog.variables)) {
    throw new Error(`Invalid semantics catalog: ${semanticsPath}`);
  }
  const result = new Map();
  for (const item of catalog.variables) {
    if (!item.reviewed) throw new Error(`Unreviewed semantics: ${item.assetPath || item.guid}`);
    if (result.has(item.guid)) throw new Error(`Duplicate semantics GUID: ${item.guid}`);
    result.set(item.guid, item);
  }
  const sourceGuids = new Set(items.map((item) => item.guid));
  for (const guid of result.keys()) {
    if (!sourceGuids.has(guid)) throw new Error(`Semantics contains unknown GUID: ${guid}`);
  }
  return result;
}

function buildEntry(item, semantic, now) {
  if (!semantic) throw new Error(`Semantics missing for ${item.relativeAssetPath}`);
  const inputParameters = item.inputVariables.map((variable) => ({
    name: variable.name,
    type: typeLabel(variable),
    required: true,
    defaultValue: "",
    description:
      semantic.inputDescriptions?.[variable.name] ||
      describeParameter(variable.name, typeLabel(variable)),
  }));
  for (const group of item.flexibleGroups) {
    inputParameters.push({
      name: group.groupKey,
      type: `可重复：${typeLabel(group)}`,
      required: Number(group.minCount) > 0,
      defaultValue: "",
      description:
        semantic.inputDescriptions?.[group.groupKey] ||
        `可重复添加的${typeLabel(group)}输入。`,
    });
  }
  const id = `apc-nested-${item.nestedVariableId}`;
  return {
    id,
    entry: {
      createdAt: now,
      groupIds: [item.group.id],
      id,
      templateId,
      updatedAt: now,
    },
    source: item,
    zh: {
      title: semantic.title,
      values: {
        ID: item.nestedVariableId,
        DisplayName: semantic.title,
        BehaviorDescription: semantic.description,
        FunctionExecutionType: executionTypeValue(item.executionTypeId),
        ReturnType: item.returnTypeName,
        InputParameters: inputParameters,
        DisplayExpression: item.expression,
        RuntimeStatus: item.runtimeStatus,
        Tags: item.tags,
        BoundaryNotes: semantic.boundaryNotes,
      },
    },
  };
}

function buildTemplate(now) {
  const createdAt = readExistingTemplateCreatedAt() || now;
  return {
    shared: {
      color: "#2f7d62",
      createdAt,
      descriptionFieldId: "BehaviorDescription",
      groupOptions: groupDefinitions.map(([, label, slug]) => ({
        id: `group-apc-nested-${slug}`,
        label,
        translations: { zh: label },
      })),
      icon: "Variable",
      id: templateId,
      optionSets: [
        {
          id: "option-set-apc-nested-execution",
          name: "执行类型",
          items: [
            option("client", "Client", "客户端"),
            option("server", "Server", "服务端"),
            option("universal", "Universal", "通用"),
          ],
        },
        {
          id: "option-set-apc-nested-return-type",
          name: "返回类型",
          items: variableTypes.map(([value, label], index) =>
            option(`type-${index}`, value, label),
          ),
        },
        {
          id: "option-set-apc-nested-runtime-status",
          name: "运行时状态",
          items: [
            option("available", "Available", "可用"),
            option("not-addressable", "NotAddressable", "未注册 Addressables"),
            option("missing-source", "MissingSourceFunction", "关联方法缺失"),
          ],
        },
      ],
      titleFieldId: "DisplayName",
      updatedAt: now,
    },
    zh: {
      name: "可视化编程-嵌套变量",
      description: "APC 可视化编程嵌套变量的参数、返回值、运行行为和边界说明。",
      fields: [
        field("ID", "ID", "text", true),
        field("DisplayName", "显示名称", "text", true),
        field("BehaviorDescription", "功能说明", "markdown", true),
        selectField(
          "FunctionExecutionType",
          "执行类型",
          "option-set-apc-nested-execution",
          true,
        ),
        selectField(
          "ReturnType",
          "返回类型",
          "option-set-apc-nested-return-type",
          true,
        ),
        field("InputParameters", "输入参数", "parameterTable", false, []),
        field("DisplayExpression", "界面表达式", "text", false, ""),
        selectField(
          "RuntimeStatus",
          "运行时状态",
          "option-set-apc-nested-runtime-status",
          true,
        ),
        field("Tags", "标签", "tags", false, []),
        field("BoundaryNotes", "边界与回退", "markdown", false, ""),
      ],
      markdownTemplate: [
        "# {{DisplayName}}",
        "",
        "ID：{{ID}}",
        "",
        "执行类型：{{FunctionExecutionType}}",
        "",
        "返回类型：{{ReturnType}}",
        "",
        "运行时状态：{{RuntimeStatus}}",
        "",
        "标签：{{Tags}}",
        "",
        "界面表达式：{{DisplayExpression}}",
        "",
        "## 功能说明",
        "",
        "{{BehaviorDescription}}",
        "",
        "## 输入参数",
        "",
        "{{InputParameters}}",
        "",
        "## 边界与回退",
        "",
        "{{BoundaryNotes}}",
      ].join("\n"),
    },
  };
}

function option(id, value, label) {
  return { id: `option-item-apc-nested-${id}`, label, translations: { zh: label }, value };
}

function field(id, label, type, required, defaultValue) {
  const result = { id, label, placeholder: "", required, type };
  if (defaultValue !== undefined) result.defaultValue = defaultValue;
  return result;
}

function selectField(id, label, optionSetId, required) {
  return {
    defaultValue: "",
    id,
    label,
    optionSetId,
    placeholder: "",
    required,
    type: "select",
  };
}

function buildFunctionIndex() {
  const addressable = new Set(parseAddressableGuids(functionAddressablesPath));
  const assetByGuid = scanGuidMetaMap(functionRoot, ".asset.meta");
  const result = new Map();
  for (const [guid, assetPath] of assetByGuid.entries()) {
    const text = readFileSync(assetPath, "utf8");
    const id = scalarField(text, "FunctionID");
    if (!id) continue;
    result.set(id, {
      addressable: addressable.has(guid),
      assetPath,
      guid,
      state: integerField(text, "functionState", 0),
      unityPath: toUnityPath(relative(unityProject, assetPath)),
    });
  }
  return result;
}

function loadFunctionSemantics() {
  if (!existsSync(functionSemanticsPath)) return new Map();
  const json = readJson(functionSemanticsPath);
  return new Map(
    (json.functions || [])
      .filter((item) => item.functionId)
      .map((item) => [item.functionId, item]),
  );
}

function loadLocalization() {
  const tables = [
    [
      join(nestedLocalizationRoot, "AbyaPB_APC_NestedVariable Shared Data.asset"),
      join(nestedLocalizationRoot, "AbyaPB_APC_NestedVariable_zh.asset"),
    ],
    [
      join(
        oldLocalizationRoot,
        "AbyaPB_APC_BuildingBlockDescriptionText Shared Data.asset",
      ),
      join(
        oldLocalizationRoot,
        "AbyaPB_APC_BuildingBlockDescriptionText_zh.asset",
      ),
    ],
  ];
  const byId = new Map();
  const keyToId = new Map();
  for (const [shared, zh] of tables) {
    for (const [key, id] of parseSharedStringTable(shared)) keyToId.set(key, id);
    for (const [id, value] of parseLocalizedStringTable(zh)) byId.set(id, value);
  }
  return { byId, keyToId, tablePaths: tables.flat() };
}

function localizedTextFromBlock(assetText, blockName, localization) {
  const lines = assetText.split(/\r?\n/);
  const block = getNamedBlock(lines, blockName);
  const id = matchFirst(block.join("\n"), /m_KeyId:\s*([0-9]+)/);
  const key = trimText(unquote(matchFirst(block.join("\n"), /m_Key:\s*([^\r\n]*)/)));
  if (id && id !== "0" && localization.byId.has(id)) return localization.byId.get(id);
  if (key && localization.keyToId.has(key)) {
    return localization.byId.get(localization.keyToId.get(key)) || "";
  }
  return "";
}

function parseVariables(lines) {
  const block = getNamedBlock(lines, "ParameterBarInitConfig");
  const section = getSection(block, /^\s+Variables:/, /^\s+FlexibleVariableGroups:/);
  return parseObjectList(section, "VariableName");
}

function parseFlexibleGroups(lines) {
  const block = getNamedBlock(lines, "ParameterBarInitConfig");
  const section = getSection(
    block,
    /^\s+FlexibleVariableGroups:/,
    /^\s+DescriptionText:/,
  );
  return parseObjectList(section, "GroupKey").map((item) => ({
    ...item,
    groupKey: item.groupKey || "",
    maxCount: item.maxCount || "-1",
    minCount: item.minCount || "0",
  }));
}

function parseObjectList(lines, firstKey) {
  const result = [];
  let current = null;
  for (const line of lines) {
    const first = line.match(new RegExp(`^\\s*-\\s+${firstKey}:\\s*(.*)$`));
    if (first) {
      if (current) result.push(normalizeVariable(current));
      current = {};
      current[firstKey.charAt(0).toLowerCase() + firstKey.slice(1)] = unquote(first[1]);
      continue;
    }
    if (!current) continue;
    const match = line.match(/^\s+([A-Za-z][A-Za-z0-9_]*):\s*([^\r\n]*)$/);
    if (!match) continue;
    current[match[1].charAt(0).toLowerCase() + match[1].slice(1)] = unquote(match[2]);
  }
  if (current) result.push(normalizeVariable(current));
  return result;
}

function normalizeVariable(item) {
  return {
    ...item,
    allowAllTypes: item.allowAllTypes || "0",
    allowListTypesOnly: item.allowListTypesOnly || "0",
    allowedTypes: item.allowedTypes || "",
    name: item.variableName || item.groupKey || "",
    type: item.type || "0",
  };
}

function typeLabel(variable) {
  if (String(variable.allowAllTypes) === "1") return "任意类型";
  if (String(variable.allowListTypesOnly) === "1") return "任意列表类型";
  const allowed = decodeAllowedTypes(variable.allowedTypes);
  if (allowed.length) {
    return allowed.map((id) => variableTypes[id]?.[1] || `类型${id}`).join(" / ");
  }
  const id = Number(variable.type);
  return variableTypes[id]?.[1] || `类型${id}`;
}

function describeParameter(name, type) {
  const normalized = String(name || "").replace(/^@/, "");
  if (parameterDescriptions[normalized]) return parameterDescriptions[normalized];
  if (/ID$/i.test(normalized)) return "目标对象或资源的 ID。";
  if (/Name$/i.test(normalized)) return "用于查找目标的名称。";
  if (/Position|Point/i.test(normalized)) return "目标位置或坐标。";
  if (/Index/i.test(normalized)) return "从零开始的索引值。";
  if (/Count|Number/i.test(normalized)) return "数量值。";
  return `输入的${type}参数。`;
}

function parseSerializedDiscriminators(lines) {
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
    "NestedVariableID",
    "functionExecutionType",
    "DisplayName",
    "ReturnType",
    "ShowInInspection",
    "Description",
    "NestedVariableDescription",
    "NestedVariableDescriptionChineseContent",
    "DescriptionTemplate",
    "ParameterBarInitConfig",
    "UIGroups",
    "SecondaryGroups",
    "SecondaryGroupConfigs",
    "ResourceDependentConfigs",
    "references",
    "functionID",
    "returnParameterName",
    "isForbiddenInChinaVersion",
  ]);
  const result = {};
  for (let index = 0; index < lines.length; index++) {
    const match = lines[index].match(/^  ([A-Za-z_][A-Za-z0-9_]*):\s*([^\r\n]*)$/);
    if (!match || ignored.has(match[1])) continue;
    const key = match[1];
    const values = [];
    if (trimText(match[2])) values.push(unquote(match[2]));
    for (let cursor = index + 1; cursor < lines.length; cursor++) {
      if (/^  [A-Za-z_][A-Za-z0-9_]*:/.test(lines[cursor])) break;
      const text = trimText(lines[cursor]);
      if (text) values.push(text);
      if (values.join(" ").length > 800) break;
    }
    result[key] = values.length <= 1 ? values[0] || "" : values.join(" ");
  }
  return result;
}

function parseRichTextAttributes(lines) {
  const start = lines.findIndex((line) => /^  attributes:\s*/.test(line));
  if (start < 0 || /\[\]\s*$/.test(lines[start])) return [];

  const result = [];
  let current = null;
  for (let index = start + 1; index < lines.length; index++) {
    const line = lines[index];
    if (/^  [A-Za-z_][A-Za-z0-9_]*:/.test(line)) break;
    const first = line.match(/^  - InputVariableName:\s*(.*)$/);
    if (first) {
      if (current) result.push(current);
      current = {
        inputVariableName: unquote(first[1]),
        attributeName: "",
        valueType: "1",
        omitWhenEmpty: "1",
        quoteValue: "0",
        prefix: "",
        suffix: "",
        trueValue: "true",
        falseValue: "false",
      };
      continue;
    }
    if (!current) continue;
    const field = line.match(
      /^    (AttributeName|ValueType|OmitWhenEmpty|QuoteValue|Prefix|Suffix|TrueValue|FalseValue):\s*(.*)$/,
    );
    if (!field) continue;
    const key = field[1].charAt(0).toLowerCase() + field[1].slice(1);
    current[key] = unquote(field[2]);
  }
  if (current) result.push(current);
  return result;
}

function parseStringList(lines, name) {
  const start = lines.findIndex((line) => line.startsWith(`  ${name}:`));
  if (start < 0 || /\[\]\s*$/.test(lines[start])) return [];
  const result = [];
  for (let index = start + 1; index < lines.length; index++) {
    if (/^  [A-Za-z_][A-Za-z0-9_]*:/.test(lines[index])) break;
    const match = lines[index].match(/^  -\s*(.*)$/);
    if (match) result.push(unquote(match[1]));
  }
  return result;
}

function buildClassIndex(rootPath) {
  const index = new Map();
  for (const path of walkFiles(rootPath, ".cs")) {
    const text = readFileSync(path, "utf8");
    const regex =
      /\b(?:public|protected|internal|private)?\s*(?:abstract|sealed|partial)?\s*class\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*<[^>{}]+>)?\s*(?:\:\s*([A-Za-z_][A-Za-z0-9_.<>]*))?/g;
    for (const match of text.matchAll(regex)) {
      index.set(match[1], {
        baseClass: trimText(match[2]).split(/[.<]/)[0],
        className: match[1],
        path,
        text,
      });
    }
  }
  return index;
}

function findPrimaryClassName(scriptText, expectedClassName) {
  const names = [...scriptText.matchAll(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/g)].map(
    (match) => match[1],
  );
  if (names.includes(expectedClassName)) return expectedClassName;
  return names.find((name) => name.startsWith("APCNestedVariable_")) || names[0] || "";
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

function extractSourceEvidence(sourceChain) {
  const combined = sourceChain
    .map((source) => stripEditorOnlySource(source.text))
    .join("\n");
  const calls = unique(
    [...combined.matchAll(/\b([A-Za-z_][A-Za-z0-9_.]+)\s*\(/g)]
      .map((match) => match[1])
      .filter((call) => call.includes("."))
      .slice(0, 30),
  );
  const guards = unique(
    combined
      .split(/\r?\n/)
      .map(trimText)
      .filter((line) => /^if\s*\(/.test(line) || /return null;/.test(line))
      .slice(0, 20),
  );
  return {
    calls,
    guards,
    sourceFiles: sourceChain.map((source) =>
      toUnityPath(relative(unityProject, source.path)),
    ),
  };
}

function stripEditorOnlySource(text) {
  const result = [];
  let editorDepth = 0;
  for (const line of String(text || "").split(/\r?\n/)) {
    const clean = line.trim();
    if (/^#if\s+UNITY_EDITOR\b/.test(clean)) {
      editorDepth++;
      continue;
    }
    if (editorDepth > 0 && /^#if\b/.test(clean)) {
      editorDepth++;
      continue;
    }
    if (editorDepth > 0 && /^#endif\b/.test(clean)) {
      editorDepth--;
      continue;
    }
    if (editorDepth === 0) result.push(line);
  }
  return result.join("\n");
}

function countScriptUses(assetPaths) {
  const counts = new Map();
  for (const path of assetPaths) {
    const guid = matchFirst(
      readFileSync(path, "utf8"),
      /m_Script:\s*\{fileID:\s*11500000,\s*guid:\s*([0-9a-fA-F]+),/,
    );
    counts.set(guid, (counts.get(guid) || 0) + 1);
  }
  return counts;
}

function validateSourceInventory(items, addressableGuids) {
  if (items.length !== 377) throw new Error(`Expected 377 SOs, found ${items.length}`);
  if (addressableGuids.length !== 373) {
    throw new Error(`Expected 373 addressable SOs, found ${addressableGuids.length}`);
  }
  if (new Set(addressableGuids).size !== addressableGuids.length) {
    throw new Error("Duplicate nested-variable Addressables GUIDs.");
  }
  const ids = items.map((item) => item.nestedVariableId);
  if (ids.some((id) => !id)) throw new Error("One or more NestedVariableID values are empty.");
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate NestedVariableID values.");
  if (items.filter((item) => !item.addressable).length !== 4) {
    throw new Error("Expected exactly four non-addressable nested-variable SOs.");
  }
  if (items.filter((item) => item.runtimeStatus === "MissingSourceFunction").length !== 0) {
    throw new Error("Unexpected missing linked APC function used by a function-backed variable.");
  }
}

function validateGenerated(items, entries, semantics, addressableGuids) {
  validateSourceInventory(items, addressableGuids);
  if (entries.length !== 377) throw new Error(`Expected 377 entries, found ${entries.length}`);
  if (semantics.size !== 377) throw new Error(`Expected 377 semantics, found ${semantics.size}`);
  if (new Set(entries.map((item) => item.id)).size !== 377) {
    throw new Error("Duplicate generated entry IDs.");
  }
  if (new Set(entries.map((item) => item.zh.title)).size !== 377) {
    throw new Error("Duplicate generated entry titles remain.");
  }
  const fixedRows = items.reduce((sum, item) => sum + item.inputVariables.length, 0);
  const flexibleRows = items.reduce((sum, item) => sum + item.flexibleGroups.length, 0);
  if (fixedRows !== 575) throw new Error(`Expected 575 fixed parameters, found ${fixedRows}`);
  if (flexibleRows !== 15) {
    throw new Error(`Expected 15 flexible parameter groups, found ${flexibleRows}`);
  }
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    const item = items[index];
    const values = entry.zh.values;
    for (const key of [
      "ID",
      "DisplayName",
      "BehaviorDescription",
      "FunctionExecutionType",
      "ReturnType",
      "RuntimeStatus",
    ]) {
      if (!trimText(values[key])) throw new Error(`Missing ${key}: ${entry.id}`);
    }
    if (!isGoodChinese(values.DisplayName)) {
      throw new Error(`Non-Chinese title remains: ${entry.id} (${values.DisplayName})`);
    }
    const description = trimText(values.BehaviorDescription);
    if (/\{[^}]+\}/.test(description)) {
      throw new Error(`BehaviorDescription contains localization placeholders: ${entry.id}`);
    }
    if (description.includes("运行时读取配置的输入参数并返回")) {
      throw new Error(`Superficial BehaviorDescription fallback remains: ${entry.id}`);
    }
    if (description.length < 10) {
      throw new Error(`BehaviorDescription is too short for source review: ${entry.id}`);
    }
    const normalizedDescription = normalizeComparableText(description);
    for (const sourceText of [
      item.expression,
      item.directChinese,
      item.displayName,
    ]) {
      const normalizedSource = normalizeComparableText(sourceText);
      if (normalizedSource && normalizedDescription === normalizedSource) {
        throw new Error(`BehaviorDescription copies a source localization field: ${entry.id}`);
      }
    }
  }
}

function normalizeComparableText(value) {
  return trimText(value)
    .replace(/\{[^}]+\}/g, "")
    .replace(/[\s`_*#。，；：、,.!?！？;:()[\]（）【】"'“”‘’]/g, "")
    .toLowerCase();
}

function readExistingEntries() {
  const result = new Map();
  if (!existsSync(entriesDir)) return result;
  for (const folder of childFolders(entriesDir)) {
    const entryPath = join(folder, "entry.json");
    const zhPath = join(folder, "zh.json");
    if (!existsSync(entryPath) || !existsSync(zhPath)) continue;
    const entry = readJson(entryPath);
    const zh = readJson(zhPath);
    result.set(entry.id || basename(folder), { entry, zh });
  }
  return result;
}

function mergeEntries(generated, existing, now) {
  const entries = [];
  const added = [];
  const changed = [];
  const preserved = [];
  for (const item of generated) {
    const previous = existing.get(item.id);
    if (!previous) {
      added.push(item.id);
      entries.push(item);
      continue;
    }
    item.entry.createdAt = previous.entry.createdAt || item.entry.createdAt;
    const same =
      stableJson({ ...previous.entry, updatedAt: "" }) ===
        stableJson({ ...item.entry, updatedAt: "" }) &&
      stableJson(previous.zh) === stableJson(item.zh);
    if (same) {
      item.entry.updatedAt = previous.entry.updatedAt || item.entry.createdAt;
      preserved.push(item.id);
    } else {
      item.entry.updatedAt = now;
      changed.push(item.id);
    }
    entries.push(item);
  }
  const generatedIds = new Set(generated.map((item) => item.id));
  const removed = [...existing.keys()].filter((id) => !generatedIds.has(id));
  return { added, changed, entries, preserved, removed };
}

function buildReport(items, existing, merged, snapshot, runId) {
  return {
    added: merged.added,
    byExecution: countBy(items, (item) => executionTypeValue(item.executionTypeId)),
    byGroup: countBy(items, (item) => item.group.label),
    byImplementation: countBy(items, (item) => item.implementationKind),
    byReturnType: countBy(items, (item) => item.returnTypeLabel),
    byRuntimeStatus: countBy(items, (item) => item.runtimeStatus),
    changed: merged.changed,
    existingCount: existing.size,
    finalCount: merged.entries.length,
    fixedParameterCount: items.reduce((sum, item) => sum + item.inputVariables.length, 0),
    flexibleGroupCount: items.reduce((sum, item) => sum + item.flexibleGroups.length, 0),
    preserved: merged.preserved,
    removed: merged.removed,
    runId,
    snapshotSignature: hash(stableJson(snapshot), 16),
  };
}

function writeRunArtifacts(runDir, report, snapshot, items, entries) {
  mkdirSync(runDir, { recursive: true });
  writeJson(join(runDir, "changes.json"), report);
  writeJson(join(runDir, "source-snapshot.json"), snapshot);
  writeJson(
    join(runDir, "index.json"),
    items.map((item, index) => ({
      addressable: item.addressable,
      assetGuid: item.guid,
      assetPath: toUnityPath(relative(unityProject, item.assetPath)),
      entryId: entries[index].id,
      executionType: executionTypeValue(item.executionTypeId),
      functionId: item.functionId,
      group: item.group.label,
      implementationKind: item.implementationKind,
      returnType: item.returnTypeLabel,
      runtimeStatus: item.runtimeStatus,
      scriptPath: toUnityPath(relative(unityProject, item.scriptPath)),
      serializedDiscriminators: item.serializedDiscriminators,
      title: entries[index].zh.title,
    })),
  );
  writeFileSync(join(runDir, "review.md"), buildReviewMarkdown(report, items, entries), "utf8");
  const variableDir = join(runDir, "variables");
  mkdirSync(variableDir, { recursive: true });
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const entry = entries[index];
    const filename = `${String(index + 1).padStart(3, "0")}-${safeFileName(entry.zh.title).slice(0, 60)}-${hash(item.guid, 6)}.md`;
    writeFileSync(
      join(variableDir, filename),
      buildVariableReview(item, entry),
      "utf8",
    );
  }
}

function buildReviewMarkdown(report, items, entries) {
  const lines = [
    "# APC Nested Variable Sync Review",
    "",
    `- Run: ${report.runId}`,
    `- Final entries: ${report.finalCount}`,
    `- Added / changed / preserved / removed: ${report.added.length} / ${report.changed.length} / ${report.preserved.length} / ${report.removed.length}`,
    `- Fixed parameters / flexible groups: ${report.fixedParameterCount} / ${report.flexibleGroupCount}`,
    `- Source snapshot: \`${report.snapshotSignature}\``,
    "",
    "## Counts",
    "",
    `- Groups: ${formatCounts(report.byGroup)}`,
    `- Execution: ${formatCounts(report.byExecution)}`,
    `- Return types: ${formatCounts(report.byReturnType)}`,
    `- Runtime status: ${formatCounts(report.byRuntimeStatus)}`,
    `- Implementation: ${formatCounts(report.byImplementation)}`,
    "",
    "## Known Source Anomalies",
    "",
  ];
  for (const item of items.filter((value) => value.runtimeStatus !== "Available")) {
    lines.push(
      `- ${item.title}: ${item.runtimeStatus}; \`${toUnityPath(relative(unityProject, item.assetPath))}\`${item.functionId ? `; functionID=\`${item.functionId}\`` : ""}`,
    );
  }
  lines.push("", "## Entry Review", "");
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const entry = entries[index];
    lines.push(
      `### ${index + 1}. ${entry.zh.title}`,
      "",
      `- ID: \`${item.nestedVariableId}\``,
      `- Asset: \`${toUnityPath(relative(unityProject, item.assetPath))}\``,
      `- Script chain: ${item.sourceEvidence.sourceFiles.map((path) => `\`${path}\``).join(" -> ")}`,
      `- Group / return / execution: ${item.group.label} / ${item.returnTypeLabel} / ${executionTypeValue(item.executionTypeId)}`,
      `- Runtime / implementation: ${item.runtimeStatus} / ${item.implementationKind}`,
      `- Serialized branch: ${Object.keys(item.serializedDiscriminators).length ? JSON.stringify(item.serializedDiscriminators) : "None"}`,
      "",
      entry.zh.values.BehaviorDescription,
      "",
    );
  }
  return `${lines.join("\n")}\n`;
}

function buildVariableReview(item, entry) {
  const parameters = entry.zh.values.InputParameters;
  const lines = [
    `# ${entry.zh.title}`,
    "",
    `- NestedVariable ID：\`${item.nestedVariableId}\``,
    `- SO：\`${toUnityPath(relative(unityProject, item.assetPath))}\``,
    `- 脚本：\`${toUnityPath(relative(unityProject, item.scriptPath))}\``,
    `- 继承链：${item.sourceEvidence.sourceFiles.map((path) => `\`${path}\``).join(" -> ")}`,
    `- 分组：${item.group.label}`,
    `- 执行端：${executionTypeLabel(item.executionTypeId)}`,
    `- 返回类型：${item.returnTypeLabel}`,
    `- 运行时状态：${runtimeStatusLabel(item.runtimeStatus)}`,
    `- 实现方式：${implementationLabel(item.implementationKind)}`,
      `- 关联方法：${
        item.functionBacked && item.functionId
          ? `\`${item.functionId}\``
          : item.functionId
            ? `无（SO 保留未使用的旧字段 \`${item.functionId}\`）`
            : "无"
      }`,
    `- 序列化分支：${Object.keys(item.serializedDiscriminators).length ? JSON.stringify(item.serializedDiscriminators) : "无"}`,
    `- 关键调用：${item.sourceEvidence.calls.join("、") || "未提取到外部调用"}`,
    "",
    "## 功能说明",
    "",
    entry.zh.values.BehaviorDescription,
    "",
    "## 输入参数",
    "",
    ...(parameters.length
      ? parameters.map(
          (parameter) =>
            `- \`${parameter.name}\`（${parameter.type}）：${parameter.description}`,
        )
      : ["- 无"]),
    "",
    "## 界面表达式",
    "",
    entry.zh.values.DisplayExpression || "无",
    "",
    "## 边界与回退",
    "",
    entry.zh.values.BoundaryNotes,
    "",
  ];
  return lines.join("\n");
}

function buildSourceSnapshot(items) {
  const paths = new Set([
    nestedAddressablesPath,
    functionAddressablesPath,
    semanticsPath,
    functionSemanticsPath,
    ...loadLocalization().tablePaths,
  ]);
  for (const item of items) {
    paths.add(item.assetPath);
    paths.add(`${item.assetPath}.meta`);
    for (const source of item.sourceChain) paths.add(source.path);
    if (item.linkedFunction) {
      paths.add(item.linkedFunction.assetPath);
      paths.add(`${item.linkedFunction.assetPath}.meta`);
    }
  }
  return [...paths]
    .filter((path) => existsSync(path))
    .sort()
    .map((path) => ({
      hash: createHash("sha256").update(readFileSync(path)).digest("hex"),
      path,
    }));
}

function assertSnapshotUnchanged(snapshot) {
  for (const item of snapshot) {
    if (!existsSync(item.path)) throw new Error(`Source disappeared: ${item.path}`);
    const current = createHash("sha256").update(readFileSync(item.path)).digest("hex");
    if (current !== item.hash) throw new Error(`Source changed during sync: ${item.path}`);
  }
}

function applyDatabaseUpdate({ entries, runDir, snapshot, template }) {
  assertSnapshotUnchanged(snapshot);
  const backupDir = join(runDir, "backup");
  const stageTemplate = join(runDir, "staging-template");
  const stageEntries = join(runDir, "staging-entries");
  mkdirSync(backupDir, { recursive: true });
  if (existsSync(templateDir)) cpSync(templateDir, join(backupDir, "template"), { recursive: true });
  if (existsSync(entriesDir)) cpSync(entriesDir, join(backupDir, "entries"), { recursive: true });
  writeTemplateDirectory(stageTemplate, template);
  writeEntriesDirectory(stageEntries, entries);
  validateStaging(stageTemplate, stageEntries, entries.length);
  assertSnapshotUnchanged(snapshot);

  const previousTemplate = `${templateDir}.previous-${basename(runDir)}`;
  const previousEntries = `${entriesDir}.previous-${basename(runDir)}`;
  for (const path of [templateDir, entriesDir, previousTemplate, previousEntries]) {
    assertInside(resolve(path), resolve(libraryDir));
  }
  rmSync(previousTemplate, { recursive: true, force: true });
  rmSync(previousEntries, { recursive: true, force: true });
  mkdirSync(dirname(templateDir), { recursive: true });
  mkdirSync(dirname(entriesDir), { recursive: true });

  let templateMoved = false;
  let entriesMoved = false;
  try {
    if (existsSync(templateDir)) {
      renameSync(templateDir, previousTemplate);
      templateMoved = true;
    }
    if (existsSync(entriesDir)) {
      renameSync(entriesDir, previousEntries);
      entriesMoved = true;
    }
    renameSync(stageTemplate, templateDir);
    renameSync(stageEntries, entriesDir);
    rmSync(previousTemplate, { recursive: true, force: true });
    rmSync(previousEntries, { recursive: true, force: true });
  } catch (error) {
    if (existsSync(templateDir)) rmSync(templateDir, { recursive: true, force: true });
    if (existsSync(entriesDir)) rmSync(entriesDir, { recursive: true, force: true });
    if (templateMoved && existsSync(previousTemplate)) renameSync(previousTemplate, templateDir);
    if (entriesMoved && existsSync(previousEntries)) renameSync(previousEntries, entriesDir);
    throw error;
  }
}

function writeTemplateDirectory(target, template) {
  assertInside(resolve(target), resolve(libraryDir));
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  writeJson(join(target, "template.json"), template.shared);
  writeJson(join(target, "zh.json"), template.zh);
}

function writeEntriesDirectory(target, entries) {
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

function validateStaging(templatePath, entryPath, expectedCount) {
  readJson(join(templatePath, "template.json"));
  readJson(join(templatePath, "zh.json"));
  const folders = childFolders(entryPath);
  if (folders.length !== expectedCount) {
    throw new Error(`Staged entry count mismatch: ${folders.length}/${expectedCount}`);
  }
  for (const folder of folders) {
    readJson(join(folder, "entry.json"));
    readJson(join(folder, "zh.json"));
  }
}

function readExistingTemplateCreatedAt() {
  const path = join(templateDir, "template.json");
  if (!existsSync(path)) return "";
  return readJson(path).createdAt || "";
}

function executionTypeValue(value) {
  return ["Client", "Server", "Universal"][Number(value)] || "Server";
}

function executionTypeLabel(value) {
  return ["客户端", "服务端", "通用"][Number(value)] || "服务端";
}

function runtimeStatusLabel(value) {
  return {
    Available: "可用",
    MissingSourceFunction: "关联方法缺失",
    NotAddressable: "未注册 Addressables",
  }[value];
}

function implementationLabel(value) {
  return {
    Direct: "独立脚本",
    FunctionBacked: "关联 APC 方法",
    SerializedShared: "共享脚本序列化分支",
  }[value];
}

function normalizeTag(value) {
  const clean = trimText(value);
  return secondaryLabels[clean] || clean;
}

function valueTypeSuffix(value) {
  const match = String(value || "").match(/_(Bool|Float|Int|String|Vector2Int|Vector2|Vector3Int|Vector3|Player|User|Tilemap|TileEntity|Tile|Projectile|FreeObject|RichSprite|ActorEntity)\.asset$/);
  if (!match) return "";
  return {
    ActorEntity: "行动实体",
    Bool: "布尔值",
    Float: "数字",
    FreeObject: "自由物体",
    Int: "整数",
    Player: "玩家",
    Projectile: "弹射物",
    RichSprite: "富精灵",
    String: "字符串",
    Tile: "瓦片",
    TileEntity: "实体瓦片",
    Tilemap: "瓦片地图",
    User: "用户",
    Vector2: "二维向量",
    Vector2Int: "二维整数向量",
    Vector3: "三维向量",
    Vector3Int: "三维整数向量",
  }[match[1]];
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
    const keyMatch = line.match(/^\s*m_Key:\s*([^\r\n]*)$/);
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
    const valueMatch = line.match(/^\s*m_Localized:\s*([^\r\n]*)$/);
    if (id && valueMatch) {
      result.set(id, unquote(valueMatch[1]));
      id = "";
    }
  }
  return result;
}

function parseAddressableGuids(path) {
  return [
    ...readFileSync(path, "utf8").matchAll(
      /^\s*-\s*m_GUID:\s*([0-9a-fA-F]+)\s*$/gm,
    ),
  ].map((match) => match[1]);
}

function scanGuidMetaMap(rootPath, suffix) {
  const result = new Map();
  for (const path of walkFiles(rootPath, suffix)) {
    const guid = matchFirst(readFileSync(path, "utf8"), /^guid:\s*([0-9a-fA-F]+)/m);
    if (guid) result.set(guid, path.slice(0, -".meta".length));
  }
  return result;
}

function walkFiles(start, suffix) {
  const result = [];
  for (const item of readdirSync(start, { withFileTypes: true })) {
    const path = join(start, item.name);
    if (item.isDirectory()) result.push(...walkFiles(path, suffix));
    else if (item.isFile() && path.endsWith(suffix)) result.push(path);
  }
  return result;
}

function getNamedBlock(lines, name) {
  const start = lines.findIndex((line) => line.trim() === `${name}:`);
  if (start < 0) return [];
  const indent = indentation(lines[start]);
  const result = [];
  for (let index = start + 1; index < lines.length; index++) {
    if (trimText(lines[index]) && indentation(lines[index]) <= indent) break;
    result.push(lines[index]);
  }
  return result;
}

function getSection(lines, startPattern, endPattern) {
  const start = lines.findIndex((line) => startPattern.test(line));
  if (start < 0) return [];
  const result = [];
  for (let index = start + 1; index < lines.length; index++) {
    if (endPattern.test(lines[index])) break;
    result.push(lines[index]);
  }
  return result;
}

function decodeAllowedTypes(value) {
  const hex = trimText(value);
  if (!hex || !/^[0-9a-fA-F]+$/.test(hex) || hex.length % 8 !== 0) return [];
  const result = [];
  for (let index = 0; index < hex.length; index += 8) {
    const bytes = hex
      .slice(index, index + 8)
      .match(/../g)
      .map((part) => Number.parseInt(part, 16));
    result.push(bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24));
  }
  return result;
}

function scalarField(text, key) {
  return unquote(
    matchFirst(
      text,
      new RegExp(`^[ \\t]*${escapeRegExp(key)}:[ \\t]*([^\\r\\n]*)$`, "m"),
    ),
  );
}

function integerField(text, key, fallback) {
  const raw = scalarField(text, key);
  return /^-?\d+$/.test(raw) ? Number.parseInt(raw, 10) : fallback;
}

function unquote(value) {
  const raw = trimText(value);
  if (!raw) return "";
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  if (raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  return raw;
}

function normalizeSentence(value) {
  const text = trimText(value);
  if (!text) return "";
  return /[。！？]$/.test(text) ? text : `${text}。`;
}

function isGoodChinese(value) {
  const text = trimText(value);
  return /[\u4e00-\u9fff]/.test(text) && !/[�]/.test(text);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function childFolders(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => join(path, item.name));
}

function countBy(items, selector) {
  const result = {};
  for (const item of items) {
    const key = selector(item);
    result[key] = (result[key] || 0) + 1;
  }
  return result;
}

function groupBy(items, selector) {
  const result = new Map();
  for (const item of items) {
    const key = selector(item);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(item);
  }
  return result;
}

function formatCounts(value) {
  return Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right, "zh-Hans"))
    .map(([key, count]) => `${key}=${count}`)
    .join(", ");
}

function unique(values) {
  return [...new Set(values)];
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function hash(value, length = 12) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, length);
}

function safeFileName(value) {
  return String(value || "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
}

function toUnityPath(value) {
  return String(value || "").replaceAll("\\", "/");
}

function assertDirectory(path, label) {
  if (!existsSync(path)) throw new Error(`${label} was not found: ${path}`);
}

function assertFile(path, label) {
  if (!existsSync(path)) throw new Error(`${label} was not found: ${path}`);
}

function assertInside(target, root) {
  const prefix = `${root.toLowerCase()}\\`;
  if (target.toLowerCase() !== root.toLowerCase() && !target.toLowerCase().startsWith(prefix)) {
    throw new Error(`Path escapes library root: ${target}`);
  }
}
