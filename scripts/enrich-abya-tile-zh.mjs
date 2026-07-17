import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const libraryDir = process.env.APWIKI_LIBRARY_DIR || "D:\\ABYA Wiki";
const indexPath =
  process.env.APWIKI_TILE_INDEX ||
  join(libraryDir, "exports", "abya-tile-sync", "tile_index.json");
const entriesDir = join(libraryDir, "entries", "tile");
const exportDir = join(libraryDir, "exports");
const dryRun = process.argv.includes("--dry-run");

const layerLabels = {
  World: "世界层",
  Function: "功能层",
  TrackNode: "轨道节点层",
  Background: "背景层",
  FrontDecoration: "前装饰层",
  RearDecoration: "后装饰层",
  Track: "轨道层",
  Entity: "实体层",
};

const directionLabels = {
  Up: "上向",
  Down: "下向",
  Left: "左向",
  Right: "右向",
  Horizontal: "横向",
  Vertical: "纵向",
  LeftDown: "左下弯",
  LeftUp: "左上弯",
  RightDown: "右下弯",
  RightUp: "右上弯",
  Center: "中段",
};

const terrainVariantLabels = {
  Up: "上边",
  Down: "下边",
  Left: "左边",
  Right: "右边",
  LeftDown: "左下角",
  LeftUp: "左上角",
  RightDown: "右下角",
  RightUp: "右上角",
  BL: "左下角",
  BM: "底边",
  BR: "右下角",
  TL: "左上角",
  TM: "顶边",
  TR: "右上角",
  ML: "左边",
  MR: "右边",
  HL: "横向左端",
  HM: "横向中段",
  HR: "横向右端",
  VB: "纵向底端",
  VM: "纵向中段",
  VT: "纵向顶端",
  LB: "左下",
  LM: "左中",
  LT: "左上",
  MB: "中下",
  MT: "中上",
  RB: "右下",
  RM: "右中",
  RT: "右上",
  M: "中心",
  ST: "单块",
  FT: "填充块",
  LLC: "左下内角",
  LRC: "右下内角",
  ULC: "左上内角",
  URC: "右上内角",
  LBA: "左下外角",
  LTA: "左上外角",
  RBA: "右下外角",
  RTA: "右上外角",
};

const actorNames = {
  Bomb: "炸弹",
  CrazyHitter: "狂暴击球手",
  ElasticRobot: "弹跳机器人",
  Hitter: "击球手",
  KillerRobotMelee: "近战杀手机器人",
  KillerRobotRanged: "远程杀手机器人",
  KillerRobotRangedConfig: "远程杀手机器人",
  FlyingTargetRobot: "飞行靶机器人",
};

const logicGateNames = {
  ANDGate: ["与门", "接收两个布尔输入，只有两个输入都为真时才输出真信号。"],
  NANDGate: ["与非门", "接收两个布尔输入，对“与”结果取反后输出信号。"],
  ORGate: ["或门", "接收两个布尔输入，只要任意一个输入为真就输出真信号。"],
  NORGate: ["或非门", "接收两个布尔输入，对“或”结果取反后输出信号。"],
  NOTGate: ["非门", "接收一个布尔输入，并输出相反的布尔信号。"],
  XORGate: ["异或门", "接收两个布尔输入，两个输入不同时输出真信号。"],
  XNOR: ["同或门", "接收两个布尔输入，两个输入相同时输出真信号。"],
  Latch: ["锁存器", "保存输入信号状态，并在逻辑连接中作为可保持的布尔记忆元件使用。"],
};

const exactTiles = {
  GoalTile: [
    "终点背景标记",
    "用于背景层的终点目标视觉标记，适合提示玩家关卡目标位置。",
  ],
  AlertBackground: [
    "警戒背景墙",
    "可自动拼接的警戒风格背景墙，用来铺设训练场或工业风格的背景区域。",
  ],
  ActorEntityGenerationPoint: [
    "行动实体生成点",
    "通用行动实体生成标记，可在编辑时选择实体类型并在运行时生成对应对象。",
  ],
  BarbedWire: [
    "铁丝网",
    "可自动拼接的铁丝网障碍，通常用于阻挡路线或制造接触危险区域。",
  ],
  DisguisedTile: [
    "伪装瓦片",
    "外观看起来像普通地形的功能瓦片，用于隐藏真实机关或制造误导。",
  ],
  ElevatorCall: [
    "电梯呼叫器",
    "旧版电梯系统的呼叫装置，用于向电梯发送到站或移动请求。",
  ],
  ElevatorCallPoint: [
    "电梯呼叫点",
    "旧版电梯系统的停靠/呼叫位置，用于标记电梯可以响应的位置。",
  ],
  ElevatorControl: [
    "电梯控制器",
    "旧版电梯系统的主体控制瓦片，用于管理电梯移动与停靠逻辑。",
  ],
  ElevatorNode: [
    "电梯轨道节点",
    "旧版电梯路线中的节点，用来参与组成电梯移动路径。",
  ],
  FragilePipe: [
    "破碎管道",
    "可被交互或碰撞影响的管道地形，适合制作会破裂或变化的通道结构。",
  ],
  DropItemGarbageBlock_1: [
    "掉落垃圾块 1",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后可产生掉落物。",
  ],
  DropItemGarbageBlock_2: [
    "掉落垃圾块 2",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后可产生掉落物。",
  ],
  NoDropItemGarbageBlock_1: [
    "无掉落垃圾块 1",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后不产生掉落物。",
  ],
  NoDropItemGarbageBlock_2: [
    "无掉落垃圾块 2",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后不产生掉落物。",
  ],
  NoDropItemGarbageBlock_3: [
    "无掉落垃圾块 3",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后不产生掉落物。",
  ],
  NoDropItemGarbageBlock_4: [
    "无掉落垃圾块 4",
    "会响应玩家碰撞的垃圾块变体，破坏或触发后不产生掉落物。",
  ],
  Gate: [
    "竖向闸门",
    "接收布尔信号控制开关状态的竖向闸门，可用于阻挡或放行通道。",
  ],
  HorizontalGate: [
    "横向闸门",
    "接收布尔信号控制开关状态的横向闸门，可用于阻挡或放行通道。",
  ],
  MirrorHorizontalGate: [
    "镜像横向闸门",
    "横向闸门的镜像变体，用于需要相反朝向外观的机关结构。",
  ],
  HotBlock: [
    "灼热块",
    "带冷却参数的热源地形，接触后会产生灼热或速度继承相关效果。",
  ],
  ImpactTile: [
    "击退瓦片",
    "被弹射物命中后按设定距离和时间推动自身及链接瓦片，用于制作可移动机关。",
  ],
  InteractiveButton: [
    "交互按钮",
    "玩家可主动交互的按钮机关，适合触发门、信号或其他逻辑连接。",
  ],
  InteractiveDoor: [
    "交互门",
    "玩家可交互的门机关，用于控制通路开启或关闭。",
  ],
  InteractiveSwitch: [
    "交互开关",
    "玩家可交互切换的开关，用于向其他机关输出开关状态。",
  ],
  LocalArea: [
    "局部区域",
    "用于标记一个局部逻辑区域，也可作为区域型重生或范围判断点使用。",
  ],
  FA_MagnetismMachine_Base: [
    "磁力捕获器",
    "检测范围内玩家并在被触发后吸附玩家，适合制作磁力牵引机关。",
  ],
  MagneCatcherLocker: [
    "磁力捕获锁",
    "磁力捕获器的锁定配件，用来配合磁力机关限制或释放吸附状态。",
  ],
  OnOffTile: [
    "开关瓦片",
    "可根据开关状态显示或隐藏关联地形的机关瓦片，用于制作可切换道路。",
  ],
  PressurePlate: [
    "压力板",
    "玩家或物体踩上后触发的压力机关，可作为门、方块或逻辑信号的输入。",
  ],
  RandomSignal: [
    "随机信号器",
    "触发时输出随机信号，适合制作带概率变化的机关逻辑。",
  ],
  ShockWave: [
    "冲击波反应球",
    "受玩家或外力影响后触发冲击波效果，可用于推开或影响周围对象。",
  ],
  SignalDelay: [
    "信号延时器",
    "接收输入信号后延迟输出，用于调整机关触发节奏。",
  ],
  CheckPoint: [
    "检查点",
    "玩家经过后记录重生位置，用于关卡中的阶段性存档点。",
  ],
  SpawnPoint: [
    "出生点",
    "标记玩家进入关卡或重生时的位置。",
  ],
  Spillwar: [
    "泄洪口（旧版）",
    "旧版流体/泄洪相关机关，用于在旧关卡中保留水流释放效果。",
  ],
  SwitchBlock: [
    "开关方块",
    "根据触发状态切换显隐或碰撞的方块机关，用于制作可变平台。",
  ],
  TimedSwitchBlock: [
    "定时开关方块",
    "触发后只在一段时间内切换状态的开关方块，用于限时通路或节奏机关。",
  ],
  Telescope: [
    "望远镜",
    "玩家可交互的观察装置，用于查看远处区域或辅助解谜。",
  ],
  Tickingtile: [
    "常加载瓦片",
    "用于标记需要持续参与更新的功能瓦片，适合特殊运行时逻辑。",
  ],
  WinPoint: [
    "胜利点",
    "玩家到达后触发胜利或通关判断的目标点。",
  ],
  Turbine: [
    "涡轮信号器",
    "被颜料弹触发后输出对应信号状态，并可通过输入信号重置。",
  ],
  Barrier: [
    "屏障",
    "普通阻挡屏障，用于限制玩家或物体通过。",
  ],
  DeadlyBarrier: [
    "致命屏障",
    "带危险效果的屏障，适合制作必须避开的阻挡区域。",
  ],
  ColorChangingBrick: [
    "变色砖块",
    "可自动拼接的变色地形，用于制作会随状态或视觉主题变化的砖块区域。",
  ],
  RetractableWall: [
    "伸缩墙",
    "可伸出或收回的墙体，用于配合开关机关改变道路。",
  ],
};

main();

function main() {
  assertFile(indexPath, "tile index");
  assertDirectory(entriesDir, "tile entries");
  assertInside(entriesDir, libraryDir);

  const index = readJson(indexPath);
  const tiles = Array.isArray(index.tiles) ? index.tiles : [];
  if (tiles.length === 0) {
    throw new Error(`No tiles in ${indexPath}`);
  }

  const seenIds = new Set();
  const enriched = [];
  const backup = [];

  for (const tile of tiles) {
    const entryId = uniqueEntryId(tile, seenIds);
    const entryDir = join(entriesDir, entryId);
    const zhPath = join(entryDir, "zh.json");
    assertFile(zhPath, `zh.json for ${tile.tileName}`);
    const zh = readJson(zhPath);
    const result = describeTile(tile);
    const original = {
      title: zh.title,
      DisplayName: zh.values?.DisplayName ?? "",
      TileDescription: zh.values?.TileDescription ?? "",
    };

    backup.push({ entryId, tileName: tile.tileName, original });

    if (!dryRun) {
      zh.values = zh.values && typeof zh.values === "object" ? zh.values : {};
      zh.values.DisplayName = result.displayName;
      zh.values.TileDescription = result.description;
      writeJson(zhPath, zh);
    }

    enriched.push({
      entryId,
      tileName: tile.tileName,
      displayName: result.displayName,
      description: result.description,
      confidence: result.confidence,
      reviewNeeded: result.reviewNeeded,
      evidence: {
        assetPath: tile.assetPath,
        tileBaseType: tile.tileBaseType,
        preferredLayer: tile.preferredLayer,
        allowedLayers: tile.allowedLayers,
        sourceTexturePath: tile.defaultSprite?.sourceTexturePath || "",
        sourceSpriteName: tile.defaultSprite?.sourceSpriteName || "",
      },
      notes: result.notes,
    });
  }

  validateEnrichment(enriched, tiles.length);

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    dryRun,
    tileCount: enriched.length,
    reviewCount: enriched.filter((item) => item.reviewNeeded).length,
    entries: enriched,
  };
  const reportPath = join(exportDir, "abya-tile-zh-enrichment.json");
  const reviewPath = join(exportDir, "abya-tile-zh-review.md");
  const backupPath = join(exportDir, `abya-tile-zh-backup-${timestamp()}.json`);

  if (!dryRun) {
    writeJson(backupPath, backup);
  }
  writeJson(reportPath, report);
  writeFileSync(reviewPath, buildReviewMarkdown(report), "utf8");

  console.log(
    `${dryRun ? "Checked" : "Updated"} ${enriched.length} tile zh files. Review items: ${report.reviewCount}.`,
  );
  console.log(`Report: ${reportPath}`);
  console.log(`Review: ${reviewPath}`);
  if (!dryRun) {
    console.log(`Backup: ${backupPath}`);
  }
}

function describeTile(tile) {
  const name = tile.tileName || "";
  const path = tile.assetPath || "";
  const source = tile.defaultSprite?.sourceTexturePath || "";
  const layer = layerLabels[tile.preferredLayer] || tile.preferredLayer || "未知层";

  if (name in logicGateNames) {
    const [displayName, description] = logicGateNames[name];
    return high(displayName, description, "逻辑门脚本和参数确认");
  }

  if (name in exactTiles) {
    const [displayName, description] = exactTiles[name];
    return high(displayName, description, "显式瓦片规则");
  }

  if (name === "FlyingTargetRobot") {
    return high(
      "飞行靶机器人生成点",
      "在实体层放置飞行靶机器人生成标记，运行时生成可作为目标或障碍的飞行实体。",
      "行动实体生成瓦片",
    );
  }

  if (name.startsWith("ActorEntityGenerate_")) {
    const actorKey = name.replace("ActorEntityGenerate_", "");
    const actorName = actorNames[actorKey] || splitWords(actorKey);
    return high(
      `${actorName}生成点`,
      `在实体层放置${actorName}生成标记，运行时生成对应行动实体。`,
      "行动实体配置和生成工具确认",
    );
  }

  const damageArea = name.match(/^DamageArea_(Electricity|Laser)_(Horizontal|Vertical)$/);
  if (damageArea) {
    const kind = damageArea[1] === "Electricity" ? "电击" : "激光";
    const dir = directionLabels[damageArea[2]];
    return high(
      `${dir}${kind}伤害区`,
      `放置一条${dir}的${kind}伤害区域，用于限制玩家路线或制作机关陷阱。`,
      "伤害区 Prefab 和方向命名确认",
    );
  }

  const damageBlock = name.match(/^DamageAreaBlock_(Up|Down|Left|Right)$/);
  if (damageBlock) {
    const dir = directionLabels[damageBlock[1]];
    return high(
      `${dir}伤害砖边`,
      `世界层用的${dir}伤害边块，用于把危险接触面嵌入地形边缘。`,
      "世界层伤害边块系列",
    );
  }

  const spike = name.match(/^(TrainingGround_)?(ThermalPowerStation)?Spike_(Up|Down|Left|Right)$/);
  if (spike) {
    const theme = spike[1] ? "训练场" : spike[2] ? "热电站" : "";
    const dir = directionLabels[spike[3]];
    return high(
      `${theme}${dir}尖刺`,
      `朝${plainDirection(spike[3])}布置的${theme || "通用"}尖刺，用于制作接触危险或路线限制。`,
      "尖刺碰撞脚本和方向命名确认",
    );
  }

  const saw = name.match(/^SawHalf32_(Up|Down|Left|Right)$/);
  if (saw) {
    const dir = directionLabels[saw[1]];
    return high(
      `${dir}半圆锯`,
      `朝${plainDirection(saw[1])}安装的半圆锯机关，用于制作贴边旋转伤害障碍。`,
      "圆锯瓦片系列",
    );
  }

  const dyeing = name.match(/^DyeingBlock_(Left|Right|Up)_1_(\d+)$/);
  if (dyeing) {
    const dir = directionLabels[dyeing[1]];
    return high(
      `${dir}弹性染色块 ${dyeing[2]}`,
      `朝${plainDirection(dyeing[1])}生效的弹性染色块，触发后在接触面提供弹性涂鸦状态。`,
      "染色块脚本和参数确认",
    );
  }

  const steamFurnace = name.match(/^SteamFurnace_(Left|Right|Up)$/);
  if (steamFurnace) {
    const dir = directionLabels[steamFurnace[1]];
    return high(
      `${dir}蒸汽炉`,
      `朝${plainDirection(steamFurnace[1])}布置的蒸汽炉主体，用于产生蒸汽相关推动或危险效果。`,
      "蒸汽炉脚本和资源目录确认",
    );
  }

  const steamNozzle = name.match(/^SteamNozzle_(Up|Down|Left|Right)$/);
  if (steamNozzle) {
    const dir = directionLabels[steamNozzle[1]];
    return high(
      `${dir}蒸汽喷口`,
      `朝${plainDirection(steamNozzle[1])}喷出的蒸汽喷口，适合制作方向性气流机关。`,
      "蒸汽喷口脚本和方向命名确认",
    );
  }

  const stateLight = name.match(/^StateLight_(Up|Down|Left|Right)$/);
  if (stateLight) {
    const dir = directionLabels[stateLight[1]];
    return high(
      `${dir}状态灯`,
      `朝${plainDirection(stateLight[1])}显示的状态灯，用于把逻辑状态以灯光形式展示出来。`,
      "状态灯功能瓦片",
    );
  }

  const track = name.match(/^(NormalTrack|SignalTrack)_(Horizontal|Vertical|LeftDown|LeftUp|RightDown|RightUp)$/);
  if (track) {
    const signal = track[1] === "SignalTrack";
    const dir = directionLabels[track[2]];
    return high(
      `${signal ? "信号轨道" : "普通轨道"}${dir}`,
      `${signal ? "带信号功能的" : ""}${dir}轨道段，用于连接轨道节点并组成可移动机关路径。`,
      "轨道脚本和方向列表确认",
    );
  }

  const trackNodes = {
    LoopTrackNode: ["循环轨道节点", "沿轨道循环运动的节点，可携带链接瓦片沿完整轨道路径反复移动。"],
    MagneticLockTrackNode: ["磁锁轨道节点", "带磁力锁定逻辑的轨道节点，用于需要锁定或释放移动平台的轨道机关。"],
    NormalTrackNode: ["普通轨道节点", "标准轨道节点，可携带链接瓦片沿轨道路径移动。"],
    ReciprocateTrackNode: ["往返轨道节点", "在轨道路径两端之间往返移动的节点，可制作来回运动的平台机关。"],
  };
  if (trackNodes[name]) {
    const [displayName, description] = trackNodes[name];
    return high(displayName, description, "轨道节点脚本确认");
  }

  const storage = name.match(/^Storage_(Bool|Float|Int|String|Vector2|Vector2Int|Vector3|Vector3Int)$/);
  if (storage) {
    const type = typeLabel(storage[1]);
    return high(
      `${type}存储器`,
      `保存一个${type}值并作为逻辑输出提供给其他机关。`,
      "存储器脚本和类型参数确认",
    );
  }

  const vectorConflate = name.match(/^Vector(2|3)(Int)?Conflate$/);
  if (vectorConflate) {
    const type = `Vector${vectorConflate[1]}${vectorConflate[2] || ""}`;
    return high(
      `${typeLabel(type)}合成器`,
      `把多个数值输入合成为一个${typeLabel(type)}输出，用于逻辑计算和位置数据传递。`,
      "向量合成脚本确认",
    );
  }

  const vectorSplit = name.match(/^Vector(2|3)(Int)?Split$/);
  if (vectorSplit) {
    const type = `Vector${vectorSplit[1]}${vectorSplit[2] || ""}`;
    return high(
      `${typeLabel(type)}拆解器`,
      `把一个${typeLabel(type)}输入拆成单独的坐标数值输出，方便连接到其他逻辑机关。`,
      "向量拆解脚本确认",
    );
  }

  const traction = describeTractionBase(name);
  if (traction) return traction;

  const conveyor = name.match(/^ConveyorBelt(Center|Left|Right)$/);
  if (conveyor) {
    const part = { Center: "中段", Left: "左端", Right: "右端" }[conveyor[1]];
    return high(
      `传送带${part}`,
      `死亡游戏主题的传送带${part}，接触玩家后按传送带方向推动。`,
      "传送带脚本和素材确认",
    );
  }

  const rotatingLaser = name.match(/^RotatingLaserEmitter(\d+)$/);
  if (name === "LaserEmitter" || rotatingLaser) {
    const label = name === "LaserEmitter" ? "固定激光发射器" : `旋转激光发射器 ${rotatingLaser[1]}`;
    const desc =
      name === "LaserEmitter"
        ? "发射固定方向激光的机关，用于制作持续或受控的激光危险区域。"
        : `按第 ${rotatingLaser[1]} 种配置旋转发射激光的机关，用于制作周期性扫射危险区域。`;
    return high(label, desc, "激光发射器脚本和资源确认");
  }

  if (name === "MissileLauncher") {
    return high(
      "导弹发射器",
      "生成并发射导弹的机关，适合制作锁定玩家或定向攻击的危险点。",
      "导弹发射器脚本确认",
    );
  }

  if (name === "RubblePile") {
    return high(
      "碎石堆",
      "可被爆炸或冲击破坏的碎石障碍，用于堵路或制作可清除障碍。",
      "碎石堆脚本确认",
    );
  }

  const obstacle = name.match(/^BlockedClearedObstacle_(\d+)$/);
  if (obstacle) {
    return medium(
      `冲刷障碍块 ${obstacle[1]}`,
      `旧版可清除障碍块，第 ${obstacle[1]} 种外观，通常通过冲刷或指定交互减少耐久后清除。`,
      "旧版障碍参数和素材确认",
    );
  }

  const oneWay = name.match(/^(TrainingGround_)?One-wayPlatform_(\d+)$/);
  if (oneWay) {
    const theme = oneWay[1] ? "训练场" : "通用";
    return high(
      `${theme}单向平台 ${oneWay[2]}`,
      `${theme}单向平台变体，玩家通常可从一侧穿过并在另一侧站立。`,
      "单向平台脚本确认",
    );
  }

  const mechanicalDoor = name.match(/^MechanicalDoor_(\d+)(?:_(Horizontal))?$/);
  if (mechanicalDoor) {
    return medium(
      `机械门 ${mechanicalDoor[1]}${mechanicalDoor[2] ? " 横向" : " 竖向"}`,
      `机械门第 ${mechanicalDoor[1]} 种外观${mechanicalDoor[2] ? "，横向放置" : "，竖向放置"}，用于作为可阻挡通道的门体素材。`,
      "机械门素材系列",
    );
  }

  const reinforced = name.match(/^ReinforcedSteel(\d)$/);
  if (reinforced) {
    return high(
      `钢筋后景装饰 ${reinforced[1]}`,
      `训练场主题的钢筋后景装饰第 ${reinforced[1]} 种，用于增加墙面或场景层次。`,
      "后装饰素材路径确认",
    );
  }

  if (name === "DisplayScreen") {
    return high(
      "显示屏后景",
      "训练场主题的显示屏后景装饰，可自动拼接为大块背景显示区域。",
      "后装饰素材路径确认",
    );
  }

  if (name === "Scaffold") {
    return medium(
      "脚手架后景",
      "核聚变主题的脚手架后景装饰，用于平台、支架或工业背景层次。",
      "后装饰素材路径确认",
    );
  }

  if (name === "temp") {
    return low(
      "临时平台连接件",
      "临时平台连接件素材，用于后景或平台结构的连接装饰；命名仍保留为临时资源。",
      "临时素材名",
    );
  }

  const background = describeBackgroundTile(name);
  if (background) return background;

  const world = describeWorldTile(tile, path, source, layer);
  if (world) return world;

  return low(
    `未分类瓦片 ${chineseSafeName(name)}`,
    `根据当前资料只能确认这是${layer}瓦片，位于 ${path}，需要后续人工复查具体用途。`,
    "兜底规则",
  );
}

function describeTractionBase(name) {
  if (name === "TractionBulletBase") {
    return high(
      "拉拽弹基座",
      "玩家携带漏斗枪靠近后可获得拉拽弹效果，触发后按刷新时间重新出现。",
      "牵引弹基座脚本确认",
    );
  }
  if (name === "Bubblebulletbase") {
    return high(
      "泡泡弹基座",
      "玩家携带漏斗枪靠近后可获得泡泡弹效果，触发后按刷新时间重新出现。",
      "牵引弹基座脚本确认",
    );
  }
  if (name === "InheritKinetic") {
    return high(
      "动能继承弹基座",
      "玩家携带漏斗枪靠近后可获得动能继承弹效果，触发后按刷新时间重新出现。",
      "牵引弹基座脚本确认",
    );
  }
  if (name === "SuperPush") {
    return high(
      "强推弹基座",
      "玩家携带漏斗枪靠近后可获得强力推动弹效果，触发后按刷新时间重新出现。",
      "牵引弹基座脚本确认",
    );
  }
  const pull = name.match(/^PullMini_(\d+)$/);
  if (pull) {
    return high(
      `迷你拉拽弹基座 ${pull[1]}`,
      `玩家携带漏斗枪靠近后可获得 ${pull[1]} 发迷你拉拽弹，触发后按刷新时间重新出现。`,
      "迷你拉拽弹脚本确认",
    );
  }
  return null;
}

function describeBackgroundTile(name) {
  const bigSteel = name.match(/^BigReinforcedSteel(Brown|DarkBlue|DarkPurple|Green)(\d)$/);
  if (bigSteel) {
    const color = {
      Brown: "棕色",
      DarkBlue: "深蓝色",
      DarkPurple: "深紫色",
      Green: "绿色",
    }[bigSteel[1]];
    return high(
      `${color}大钢筋背景 ${bigSteel[2]}`,
      `训练场主题的${color}大钢筋背景装饰第 ${bigSteel[2]} 种，用于丰富背景墙结构。`,
      "背景素材路径确认",
    );
  }

  const ruler = name.match(/^RulerBackground(\d)$/);
  if (ruler) {
    return high(
      `标尺背景墙 ${ruler[1]}`,
      `训练场主题的标尺背景墙第 ${ruler[1]} 种，可自动拼接为带测量感的背景区域。`,
      "背景素材路径确认",
    );
  }
  return null;
}

function describeWorldTile(tile, path, source, layer) {
  const name = tile.tileName || "";

  const exactWorld = {
    NormalBrick: ["普通砖墙", "通用自动拼接砖墙，用于世界层基础地形。"],
    WoodenFloor: ["木质地板", "体育场主题的木质地板，用于铺设可行走地面。"],
    HorrorBrickWall: ["恐怖砖墙", "死亡游戏主题的恐怖风格砖墙，用于铺设压迫感较强的墙面。"],
    HorrorWall: ["恐怖墙面", "死亡游戏主题的恐怖墙面，用于搭建暗色关卡结构。"],
    OldSteelWall: ["旧钢墙", "死亡游戏主题的老旧钢制墙面，用于工业废弃风格地形。"],
    SmoothSteelWall: ["光滑钢墙", "死亡游戏主题的平滑钢制墙面，用于干净的金属地形边界。"],
    SteelWall: ["钢墙", "死亡游戏主题的钢制墙体，用于坚硬的金属地形。"],
    BlueBrick: ["蓝色砖墙 1", "训练场主题蓝色砖墙，用于世界层基础地形。"],
    BlueBrick1: ["蓝色砖墙 2", "训练场主题蓝色砖墙变体，用于世界层基础地形。"],
    BlueMetalWall: ["蓝色金属墙", "训练场主题蓝色金属墙，用于彩色金属地形。"],
    DarkGrayBrick: ["深灰砖墙", "训练场主题深灰砖墙，用于世界层基础地形。"],
    GreenBrick: ["绿色砖墙 1", "训练场主题绿色砖墙，用于世界层基础地形。"],
    GreenBrick1: ["绿色砖墙 2", "训练场主题绿色砖墙变体，用于世界层基础地形。"],
    GreenMetalWall: ["绿色金属墙", "训练场主题绿色金属墙，用于彩色金属地形。"],
    LightGrayBrick: ["浅灰砖墙", "训练场主题浅灰砖墙，用于世界层基础地形。"],
    LightweightWall: ["轻质墙", "训练场主题轻质墙面，用于搭建轻量视觉的世界层结构。"],
    RedBrick: ["红色砖墙 1", "训练场主题红色砖墙，用于世界层基础地形。"],
    RedBrick1: ["红色砖墙 2", "训练场主题红色砖墙变体，用于世界层基础地形。"],
    RedMetalWall: ["红色金属墙", "训练场主题红色金属墙，用于彩色金属地形。"],
    Sand: ["沙块", "训练场主题沙质地块，用于铺设砂土区域。"],
    Soil: ["泥土块 1", "训练场主题泥土地块，用于自然地形。"],
    Soil1: ["泥土块 2", "训练场主题泥土地块变体，用于自然地形。"],
    TrackWall: ["轨道墙", "训练场主题轨道墙面，用于带轨道视觉的世界层结构。"],
    TrainingGroundWall: ["训练场墙", "训练场主题基础墙体，用于标准训练关卡结构。"],
    YellowBrick: ["黄色砖墙 1", "训练场主题黄色砖墙，可用于世界、背景和装饰层。"],
    YellowBrick1: ["黄色砖墙 2", "训练场主题黄色砖墙变体，用于世界层基础地形。"],
    YellowBrick2: ["黄色砖墙 3", "训练场主题黄色砖墙变体，用于世界层基础地形。"],
    YellowMetalWall: ["黄色金属墙", "训练场主题黄色金属墙，用于彩色金属地形。"],
    Grass: ["浅色草丛", "训练场主题前景草丛装饰，也可用于世界层边缘点缀。"],
    GrassDark: ["深色草丛", "训练场主题深色前景草丛装饰，也可用于世界层边缘点缀。"],
  };

  if (name in exactWorld) {
    const [displayName, description] = exactWorld[name];
    return high(displayName, description, "世界层显式素材规则");
  }

  const grayStone = name.match(/^GrayStoneBrickWall_(Center|Up|Down|Left|Right)$/);
  if (grayStone) {
    const variant = terrainVariantLabels[grayStone[1]] || directionLabels[grayStone[1]];
    return high(
      `灰色石砖墙${variant}`,
      `训练场主题灰色石砖墙的${variant}拼块，用于手动拼接墙面边缘。`,
      "训练场石砖墙系列",
    );
  }

  const alertBrick = matchVariant(name, "AlertBrick");
  if (alertBrick) {
    return terrain("警戒砖", alertBrick, "带警戒纹理的工业地块，可用于世界、背景和装饰层。");
  }

  const clayey = matchVariant(name, "ClayeyAlertBrick");
  if (clayey) {
    return terrain("粘性警戒砖", clayey, "带粘性状态风格的警戒地块，可用于提示粘性机关区域。");
  }

  const elastic = matchVariant(name, "ElasticAlertBrick");
  if (elastic) {
    return terrain("弹性警戒砖", elastic, "带弹性状态风格的警戒地块，可用于提示弹性机关区域。");
  }

  const frozen = matchVariant(name, "FrozenAlertBrick");
  if (frozen) {
    return terrain("冻结警戒砖", frozen, "带冻结状态风格的警戒地块，可用于提示冻结或低温机关区域。");
  }

  const brick = matchVariant(name, "Brick");
  if (brick && path.includes("/WorldTile/Brick/")) {
    return terrain("普通砖", brick, "工业图集中的普通砖地块，可用于世界、背景和装饰层。");
  }

  const deadly = matchVariant(name, "DeadlyBrick");
  if (deadly && path.includes("/WorldTile/DeadlyBrick/")) {
    return terrain("致命砖", deadly, "带危险含义的工业地块，用于构成需要避开的墙面或边缘。");
  }

  const highVoltage = name.match(/^DeadlyBrick_HV_(.+)$/);
  if (highVoltage) {
    return terrain(
      "高压致命砖",
      variantFromCode(highVoltage[1]),
      "高压危险地块，用于制作带电或强危险感的世界层墙面。",
      highVoltage[1],
    );
  }

  const industrialAlert = name.match(/^IndustrialAlertBrick_(.+)$/);
  if (industrialAlert) {
    return terrain(
      "工业警戒砖",
      variantFromCode(industrialAlert[1]),
      "工业区图集中的警戒地块，用于铺设带警示边缘的墙面。",
      industrialAlert[1],
    );
  }

  const industrialBrick = name.match(/^IndustrialBrick_(.+)$/);
  if (industrialBrick) {
    return terrain(
      "工业砖",
      variantFromCode(industrialBrick[1]),
      "工业区图集中的普通地块，用于铺设金属或混凝土风格的墙面。",
      industrialBrick[1],
    );
  }

  const industrialZoneTile = name.match(/^Industrial ZoneTile_(.+)$/);
  if (industrialZoneTile) {
    return terrain(
      "工业区地块",
      variantFromCode(industrialZoneTile[1]),
      "新增工业区普通地块，用于精细拼接工业主题墙面。",
      industrialZoneTile[1],
    );
  }

  const fixedAlert = name.match(/^AlertBrick_Fixed_(.+)$/);
  if (fixedAlert) {
    return terrain(
      "固定警戒砖",
      variantFromCode(fixedAlert[1]),
      "新增警戒地块中的固定边缘拼块，用于精确控制警戒纹理方向。",
      fixedAlert[1],
    );
  }

  const alertNew = name.match(/^AlertBrick_(SingleCornerTile|DoubleCornersTile)_(.+)$/);
  if (alertNew) {
    const family = alertNew[1] === "SingleCornerTile" ? "单角警戒砖" : "双角警戒砖";
    return terrain(
      family,
      variantFromCode(alertNew[2]),
      `新增警戒地块中的${family}，用于拼接带警戒边角的工业墙面。`,
      alertNew[2],
    );
  }

  const ventLine = name.match(/^VentLine_(.+)$/);
  if (ventLine) {
    return terrain(
      "通风线地块",
      variantFromCode(ventLine[1]),
      "带通风线条的工业地块，可用于世界、背景和装饰层的管线式墙面。",
      ventLine[1],
    );
  }

  const thermalSheet = name.match(/^T_SceneTileMap_2_(\d+)$/);
  if (thermalSheet && path.includes("ThermalPowerStation_Brick")) {
    const copySuffix = isUnityCopyAsset(path) ? "（副本）" : "";
    return medium(
      `热电站图集块 ${thermalSheet[1]}${copySuffix}`,
      `从热电站地块图集中切出的 ${thermalSheet[1]} 号拼块${copySuffix ? "副本" : ""}，用于热电站主题地形或前景装饰。`,
      "热电站图集编号素材",
    );
  }

  if (thermalSheet && path.includes("Industrial Zone_TileMap")) {
    return medium(
      `工业区图集块 ${thermalSheet[1]}`,
      `从工业区地块图集中切出的 ${thermalSheet[1]} 号拼块，用于工业主题地形或前景装饰。`,
      "工业区图集编号素材",
    );
  }

  return null;
}

function terrain(baseName, variant, description, rawVariant = "") {
  const suffix = variant ? `（${variant}）` : "";
  const review = /编号|变体|[0-9]/.test(variant || rawVariant || "");
  return {
    displayName: `${baseName}${suffix}`,
    description,
    confidence: review ? 0.78 : 0.88,
    reviewNeeded: review,
    notes: review ? "按图集位置或变体编号命名，建议美术复查具体外观。" : "按地块系列和后缀命名。",
  };
}

function matchVariant(name, prefix) {
  if (name === prefix) return "自动拼接";
  if (!name.startsWith(`${prefix}_`)) return null;
  return variantFromCode(name.slice(prefix.length + 1));
}

function variantFromCode(code) {
  const parts = String(code || "")
    .split("_")
    .filter(Boolean);
  if (parts.length === 0) return "";

  const labels = [];
  for (const part of parts) {
    if (part === "DP") labels.push("外侧危险纹");
    else if (part === "IDP") labels.push("内侧危险纹");
    else if (part === "Fixed") labels.push("固定");
    else if (part === "SingleCornerTile") labels.push("单角");
    else if (part === "DoubleCornersTile") labels.push("双角拼块");
    else if (part === "FourCorners") labels.push("四角");
    else if (part === "DoubleCorners") labels.push("双角组合");
    else if (terrainVariantLabels[part]) labels.push(terrainVariantLabels[part]);
    else if (/^\d+$/.test(part)) labels.push(`变体 ${part}`);
    else if (part === "Re") labels.push("反向");
    else labels.push(chineseSafeName(part));
  }
  return labels.join(" ");
}

function typeLabel(type) {
  return {
    Bool: "布尔",
    Float: "小数",
    Int: "整数",
    String: "文本",
    Vector2: "二维向量",
    Vector2Int: "二维整数向量",
    Vector3: "三维向量",
    Vector3Int: "三维整数向量",
  }[type] || type;
}

function plainDirection(direction) {
  return {
    Up: "上方",
    Down: "下方",
    Left: "左侧",
    Right: "右侧",
  }[direction] || directionLabels[direction] || direction;
}

function isUnityCopyAsset(assetPath) {
  return /\s+\d+\.asset$/i.test(basename(assetPath || ""));
}

function splitWords(value) {
  return String(value || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
}

function chineseSafeName(value) {
  const converted = splitWords(value)
    .replace(/Tile/g, "瓦片")
    .replace(/Brick/g, "砖")
    .replace(/Wall/g, "墙")
    .replace(/Block/g, "块")
    .replace(/Gate/g, "门")
    .replace(/Point/g, "点")
    .replace(/Track/g, "轨道");
  return converted || "未知";
}

function high(displayName, description, notes) {
  return {
    displayName,
    description,
    confidence: 0.95,
    reviewNeeded: false,
    notes,
  };
}

function medium(displayName, description, notes) {
  return {
    displayName,
    description,
    confidence: 0.82,
    reviewNeeded: true,
    notes,
  };
}

function low(displayName, description, notes) {
  return {
    displayName,
    description,
    confidence: 0.55,
    reviewNeeded: true,
    notes,
  };
}

function validateEnrichment(items, expectedCount) {
  if (items.length !== expectedCount) {
    throw new Error(`Enrichment count mismatch: ${items.length}/${expectedCount}`);
  }

  const failures = [];
  for (const item of items) {
    if (!item.displayName || !item.description) {
      failures.push(`${item.tileName}: empty display name or description`);
    }
    if (item.displayName === item.tileName) {
      failures.push(`${item.tileName}: display name still equals tile name`);
    }
    if (/^[A-Za-z0-9_ -]+$/.test(item.displayName)) {
      failures.push(`${item.tileName}: display name has no Chinese characters`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`Invalid enrichment:\n${failures.slice(0, 40).join("\n")}`);
  }
}

function buildReviewMarkdown(report) {
  const reviewItems = report.entries.filter((item) => item.reviewNeeded);
  const lines = [
    "# 瓦片中文说明复查清单",
    "",
    `生成时间：${report.generatedAt}`,
    `瓦片数量：${report.tileCount}`,
    `需要复查：${reviewItems.length}`,
    "",
  ];

  if (reviewItems.length === 0) {
    lines.push("没有需要复查的条目。");
    lines.push("");
    return `${lines.join("\n")}\n`;
  }

  lines.push("| 瓦片 | 中文显示名 | 说明 | 复查原因 |");
  lines.push("| --- | --- | --- | --- |");
  for (const item of reviewItems) {
    lines.push(
      `| ${escapeMd(item.tileName)} | ${escapeMd(item.displayName)} | ${escapeMd(item.description)} | ${escapeMd(item.notes)} |`,
    );
  }
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function uniqueEntryId(tile, seenIds) {
  const seed = tile.assetPath || tile.tileName || Math.random().toString(36);
  const base = safeFileName(tile.tileName || "tile").slice(0, 72) || "tile";
  let id = `tile-${base}-${hash(seed, 8)}`;
  let index = 2;
  while (seenIds.has(id)) {
    id = `tile-${base}-${hash(`${seed}-${index}`, 8)}`;
    index++;
  }
  seenIds.add(id);
  return id;
}

function safeFileName(value) {
  const cleaned = String(value || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  return cleaned || "tile";
}

function hash(value, length) {
  return createHash("sha1").update(String(value)).digest("hex").slice(0, length);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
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

function assertInside(target, parent) {
  const resolvedTarget = resolve(target).toLowerCase();
  const resolvedParent = resolve(parent).toLowerCase();
  if (
    resolvedTarget !== resolvedParent &&
    !resolvedTarget.startsWith(`${resolvedParent}\\`) &&
    !resolvedTarget.startsWith(`${resolvedParent}/`)
  ) {
    throw new Error(`Refusing to operate outside ${parent}: ${target}`);
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

function escapeMd(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}
