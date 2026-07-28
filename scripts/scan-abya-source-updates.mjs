import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";

const args = parseArgs(process.argv.slice(2));
const sourceRoot = resolve(
  args.source || process.env.ABYA_UNITY_PROJECT || "F:\\UnityProject\\AbyaPB",
);
const libraryRoot = resolve(
  args.library || process.env.APWIKI_LIBRARY_DIR || "F:\\AbyaWikiDB",
);
const updateRoot = join(libraryRoot, "source-updates");
const runsRoot = join(updateRoot, "runs");
const baselinePath = join(updateRoot, "baseline.json");
const configPath = join(updateRoot, "config.json");
const supportedLanguages = ["zh", "en", "ja", "ko", "it", "es", "de", "pt", "ru"];

main();

function main() {
  assertDirectory(sourceRoot, "ABYA Unity project");
  assertDirectory(join(sourceRoot, "Assets"), "Unity Assets folder");
  assertDirectory(libraryRoot, "AP Wiki library");
  assertFile(join(libraryRoot, ".apwiki-library.json"), "AP Wiki marker");
  assertInside(updateRoot, libraryRoot);

  const sourceConfig = loadSourceUpdateConfig();
  const baseline = existsSync(baselinePath) ? readJson(baselinePath) : undefined;
  const scopeChanged = Boolean(
    baseline &&
      sourceConfig &&
      baseline.scopeHash !== sourceConfig.scopeHash,
  );
  if (baseline && !scopeChanged) {
    const pending = findPendingChangeRun(sourceConfig?.scopeHash);
    if (pending) {
      console.log(JSON.stringify({ status: "review-pending", runFile: pending }, null, 2));
      return;
    }
  }

  const entryIndex = loadEntryIndex(sourceConfig?.targets);
  const dependencyIndex = loadDependencyIndex(entryIndex);
  const files = collectTrackedFiles(sourceConfig?.targets);
  const describedFiles = files.map((item) =>
    describeFile(item, entryIndex, dependencyIndex),
  );
  deduplicateTileEntryMappings(describedFiles, entryIndex);
  const manifest = {
    schemaVersion: 1,
    sourceRoot,
    createdAt: new Date().toISOString(),
    ...(sourceConfig
      ? { scopeHash: sourceConfig.scopeHash, targets: sourceConfig.targets }
      : {}),
    files: describedFiles,
  };

  if (!baseline || scopeChanged) {
    const existing = findPendingBaselineRun(sourceConfig?.scopeHash);
    if (existing) {
      console.log(JSON.stringify({ status: "baseline-pending", runFile: existing }, null, 2));
      return;
    }
    const run = createBaselineRun(manifest, baseline ? "scope-changed" : "initial");
    const runFile = writeRun(run, manifest);
    console.log(JSON.stringify({ status: "baseline-created", runFile, summary: run.summary }, null, 2));
    return;
  }

  if (baseline.sourceRoot && resolve(baseline.sourceRoot) !== sourceRoot) {
    throw new Error(
      `Baseline belongs to a different source root: ${baseline.sourceRoot}`,
    );
  }
  const changes = compareManifests(baseline, manifest);
  if (changes.length === 0) {
    console.log(
      JSON.stringify(
        {
          status: "unchanged",
          sourceRoot,
          libraryRoot,
          files: manifest.files.length,
        },
        null,
        2,
      ),
    );
    return;
  }

  const run = createChangeRun(manifest, changes, entryIndex);
  const runFile = writeRun(run, manifest);
  console.log(JSON.stringify({ status: "changes-found", runFile, summary: run.summary }, null, 2));
}

function collectTrackedFiles(configuredTargets) {
  if (configuredTargets) return collectConfiguredFiles(configuredTargets);
  const tracked = new Map();
  const specs = [
    ["Assets/SO/APC/Function", "apc-function", new Set([".asset"])],
    ["Assets/SO/APC/NestedVariable", "apc-nested-variable", new Set([".asset"])],
    ["Assets/SO/Tile/CustomTile", "tile", new Set([".asset"])],
    ["Assets/Scripts", "shared-code", new Set([".cs"])],
    [
      "Assets/Localization/APC/BuildingBlockDescriptionText",
      "shared-localization",
      new Set([".asset"]),
    ],
    [
      "Assets/Localization/APC/NestedVariable",
      "shared-localization",
      new Set([".asset"]),
    ],
  ];
  for (const [relativeRoot, kind, extensions] of specs) {
    const root = join(sourceRoot, ...relativeRoot.split("/"));
    if (!existsSync(root)) continue;
    for (const file of walkFiles(root, extensions)) {
      addTrackedFile(tracked, file, kind);
    }
  }

  for (const [relativePath, kind] of [
    ["Assets/AddressableAssetsData/AssetGroups/APC Function.asset", "apc-function"],
    [
      "Assets/AddressableAssetsData/AssetGroups/APC NestedVariable.asset",
      "apc-nested-variable",
    ],
  ]) {
    const file = join(sourceRoot, ...relativePath.split("/"));
    if (existsSync(file)) addTrackedFile(tracked, file, kind);
  }

  const tileIndexPath = join(
    libraryRoot,
    "exports",
    "abya-tile-sync",
    "tile_index.json",
  );
  if (existsSync(tileIndexPath)) {
    const tileIndex = readJson(tileIndexPath);
    for (const value of collectTileSourcePaths(tileIndex)) {
      const file = resolveUnityPath(value);
      if (file && existsSync(file) && statSync(file).isFile()) {
        addTrackedFile(tracked, file, "tile");
      }
    }
  }

  return [...tracked.values()].sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath, "en"),
  );
}

function collectConfiguredFiles(targets) {
  const tracked = new Map();
  for (const target of targets) {
    const kind = kindForTemplate(target.templateId);
    const path = resolveConfiguredTargetPath(target.path);
    const files = statSync(path).isDirectory()
      ? walkFiles(path, trackedExtensionsForKind(kind))
      : trackedExtensionsForKind(kind).has(fileExtension(path))
        ? [path]
        : [];
    for (const file of files) addTrackedFile(tracked, file, kind, target.templateId);
  }
  return [...tracked.values()].sort((left, right) =>
    left.relativePath.localeCompare(right.relativePath, "en"),
  );
}

function addTrackedFile(target, file, kind, templateId) {
  const relativePath = unityPath(relative(sourceRoot, file));
  if (relativePath.startsWith("../") || relativePath === "..") return;
  const current = target.get(relativePath);
  const priority = kindPriority(kind);
  if (!current || priority < kindPriority(current.kind)) {
    target.set(relativePath, { path: file, relativePath, kind, templateId });
  }
}

function kindPriority(kind) {
  return ["apc-function", "apc-nested-variable", "tile"].indexOf(kind) >= 0
    ? 0
    : 1;
}

function describeFile(item, entryIndex, dependencyIndex) {
  const bytes = readFileSync(item.path);
  const text = isTextFile(item.path) ? bytes.toString("utf8") : "";
  const sourceAssetPath = item.relativePath.endsWith(".meta")
    ? item.relativePath.slice(0, -".meta".length)
    : item.relativePath;
  const sourceAssetFile = join(sourceRoot, sourceAssetPath);
  const assetText =
    sourceAssetPath !== item.relativePath &&
    existsSync(sourceAssetFile) &&
    statSync(sourceAssetFile).isFile()
      ? readFileSync(sourceAssetFile, "utf8")
      : text;
  const sourceId = sourceIdFromText(item.kind, assetText);
  const sourceName = yamlScalar(assetText, item.kind === "tile" ? "TileName" : "m_Name");
  const namespace = item.kind === "tile" ? yamlScalar(assetText, "NameSpace") : "";
  const sourceGuid = guidForFile(item.path, text);
  const entryIds = new Set();

  if (sourceId) {
    for (const entryId of entryIndex.bySourceId.get(`${item.kind}\u0000${sourceId}`) ?? []) {
      entryIds.add(entryId);
    }
  }
  if (item.kind === "tile" && sourceName) {
    for (const key of [
      `${namespace}\u0000${sourceName}`,
      `\u0000${sourceName}`,
    ]) {
      for (const entryId of entryIndex.tiles.get(key) ?? []) entryIds.add(entryId);
    }
  }
  for (const entryId of dependencyIndex.get(item.relativePath) ?? []) {
    entryIds.add(entryId);
  }

  return {
    path: item.relativePath,
    kind: item.kind,
    templateId: item.templateId,
    hash: createHash("sha256").update(bytes).digest("hex"),
    size: bytes.length,
    sourceId: sourceId || undefined,
    sourceGuid: sourceGuid || undefined,
    sourceName: sourceName || undefined,
    namespace: namespace || undefined,
    entryIds: [...entryIds].sort(),
  };
}

function loadEntryIndex(configuredTargets) {
  const byId = new Map();
  const bySourceId = new Map();
  const tiles = new Map();
  const templates = configuredTargets
    ? [...new Set(configuredTargets.map((target) => target.templateId))]
    : ["apc-function", "apc-napc-nested-variable", "tile"];
  for (const templateId of templates) {
    const root = join(libraryRoot, "entries", templateId);
    if (!existsSync(root)) continue;
    for (const folder of childFolders(root)) {
      const entryPath = join(folder, "entry.json");
      const zhPath = join(folder, "zh.json");
      if (!existsSync(entryPath) || !existsSync(zhPath)) continue;
      const shared = readJson(entryPath);
      const translations = Object.fromEntries(
        supportedLanguages.flatMap((language) => {
          const path = join(folder, `${language}.json`);
          return existsSync(path) ? [[language, readJson(path)]] : [];
        }),
      );
      const zh = translations.zh;
      const entry = {
        ...shared,
        title: zh.title || "",
        values: zh.values || {},
        translations,
      };
      byId.set(entry.id, entry);
      const kind = kindForTemplate(templateId);
      const sourceId = String(entry.values?.ID || "").trim();
      if (sourceId) addMapValue(bySourceId, `${kind}\u0000${sourceId}`, entry.id);
      if (templateId === "tile") {
        const namespace = String(entry.values?.Namespace || "").trim();
        const name = String(entry.values?.name || entry.title || "").trim();
        if (name) {
          addMapValue(tiles, `${namespace}\u0000${name}`, entry.id);
          addMapValue(tiles, `\u0000${name}`, entry.id);
        }
      }
    }
  }
  return { byId, bySourceId, tiles };
}

function loadDependencyIndex(entryIndex) {
  const result = new Map();
  const specs = [
    ["apc-function-sync", "functionId"],
    ["apc-nested-variable-sync", "entryId"],
  ];
  for (const [folderName, idField] of specs) {
    const root = join(libraryRoot, "exports", folderName);
    const latest = latestChildFolder(root);
    const indexPath = latest ? join(latest, "index.json") : "";
    if (!indexPath || !existsSync(indexPath)) continue;
    const items = readJson(indexPath);
    for (const item of Array.isArray(items) ? items : []) {
      let entryId = String(item.entryId || "").trim();
      if (!entryId && idField === "functionId") {
        const sourceId = String(item.functionId || "").trim();
        entryId = [...(entryIndex.bySourceId.get(`apc-function\u0000${sourceId}`) ?? [])][0] || "";
      }
      if (!entryId) continue;
      const paths = [item.assetPath, item.scriptPath, ...(item.evidence?.sourceFiles || [])];
      for (const value of paths) {
        const normalized = normalizeIndexPath(value);
        if (normalized) addMapValue(result, normalized, entryId);
      }
    }
  }
  return result;
}

function createBaselineRun(manifest, baselineReason) {
  const byKind = countBy(manifest.files, (item) => item.kind);
  return {
    schemaVersion: 1,
    id: runId(),
    runType: "baseline",
    status: "baseline-pending",
    createdAt: new Date().toISOString(),
    sourceRoot,
    libraryRoot,
    manifestFile: "manifest.json",
    baselineReason,
    ...(manifest.scopeHash
      ? { scopeHash: manifest.scopeHash, targets: manifest.targets }
      : {}),
    summary: {
      totalFiles: manifest.files.length,
      added: 0,
      modified: 0,
      removed: 0,
      mappedEntries: new Set(manifest.files.flatMap((item) => item.entryIds)).size,
      unmappedChanges: manifest.files.filter((item) => item.entryIds.length === 0).length,
      byKind,
    },
    proposals: [],
  };
}

function createChangeRun(manifest, changes, entryIndex) {
  const proposals = [];
  for (const change of changes) {
    const record = change.after || change.before;
    const entryIds = record.entryIds?.length ? record.entryIds : [""];
    for (const entryId of entryIds) {
      const currentEntry = entryId ? entryIndex.byId.get(entryId) : undefined;
      const title =
        currentEntry?.title || record.sourceName || record.sourceId || basename(record.path);
      const moved = change.type === "moved";
      const evidence = [
        ...(moved
          ? [
              { label: "原目录", value: change.before.path },
              { label: "新目录", value: change.after.path },
            ]
          : [{ label: "源文件", value: record.path }]),
        ...(record.sourceId ? [{ label: "源 ID", value: record.sourceId }] : []),
        ...(record.sourceGuid ? [{ label: "Unity GUID", value: record.sourceGuid }] : []),
        ...(moved
          ? [{ label: "内容哈希", value: record.hash }]
          : [
              ...(change.before ? [{ label: "原哈希", value: change.before.hash }] : []),
              ...(change.after ? [{ label: "新哈希", value: change.after.hash }] : []),
            ]),
      ];
      proposals.push({
        id: `source-update-${shortHash(`${change.type}\u0000${record.path}\u0000${entryId}`)}`,
        kind: record.kind,
        changeType: change.type,
        status: "pending",
        aiStatus: moved ? "ready" : "needs-review",
        sourceId: record.sourceId,
        sourceGuid: record.sourceGuid,
        sourcePath: record.path,
        entryId: entryId || undefined,
        templateId: currentEntry?.templateId || record.templateId,
        title,
        summary: moved
          ? `移动目录：${change.before.path} -> ${change.after.path}`
          : `${changeLabel(change.type)}：${record.path}`,
        confidence: moved ? "high" : undefined,
        changedFields: moved ? ["SourcePath"] : [],
        evidence,
        baseUpdatedAt: currentEntry?.updatedAt,
        currentEntry,
        proposedEntry: currentEntry ? structuredClone(currentEntry) : undefined,
      });
    }
  }
  const byKind = countBy(changes, (item) => (item.after || item.before).kind);
  return {
    schemaVersion: 1,
    id: runId(),
    runType: "changes",
    status: "reviewing",
    createdAt: new Date().toISOString(),
    sourceRoot,
    libraryRoot,
    manifestFile: "manifest.json",
    ...(manifest.scopeHash
      ? { scopeHash: manifest.scopeHash, targets: manifest.targets }
      : {}),
    summary: {
      totalFiles: manifest.files.length,
      added: changes.filter((item) => item.type === "added").length,
      modified: changes.filter((item) => item.type === "modified").length,
      moved: changes.filter((item) => item.type === "moved").length,
      removed: changes.filter((item) => item.type === "removed").length,
      mappedEntries: new Set(proposals.map((item) => item.entryId).filter(Boolean)).size,
      unmappedChanges: proposals.filter((item) => !item.entryId).length,
      byKind,
    },
    proposals,
  };
}

function compareManifests(before, after) {
  const previous = new Map(
    (before.files || [])
      .filter(isTrackedManifestFile)
      .map((item) => [item.path, item]),
  );
  const current = new Map(
    (after.files || [])
      .filter(isTrackedManifestFile)
      .map((item) => [item.path, item]),
  );
  const changes = [];
  for (const [path, item] of current) {
    const old = previous.get(path);
    if (!old) changes.push({ type: "added", after: item });
    else if (old.hash !== item.hash) changes.push({ type: "modified", before: old, after: item });
  }
  for (const [path, item] of previous) {
    if (!current.has(path)) changes.push({ type: "removed", before: item });
  }
  return coalesceTileMoves(changes).sort((left, right) =>
    (left.after || left.before).path.localeCompare((right.after || right.before).path, "en"),
  );
}

function deduplicateTileEntryMappings(files, entryIndex) {
  const recordsByEntryId = new Map();
  for (const record of files) {
    if (record.kind !== "tile") continue;
    for (const entryId of record.entryIds) {
      const records = recordsByEntryId.get(entryId) || [];
      records.push(record);
      recordsByEntryId.set(entryId, records);
    }
  }
  for (const [entryId, records] of recordsByEntryId) {
    if (records.length < 2) continue;
    const assetPath = String(entryIndex.byId.get(entryId)?.values?.AssetPath || "").trim();
    if (!assetPath) continue;
    const exact = records.filter((record) => record.path === assetPath);
    if (exact.length !== 1) continue;
    for (const record of records) {
      if (record === exact[0]) continue;
      record.entryIds = record.entryIds.filter((candidate) => candidate !== entryId);
    }
  }
}

function coalesceTileMoves(changes) {
  const removedByIdentity = new Map();
  for (const change of changes) {
    if (change.type !== "removed" || change.before.kind !== "tile") continue;
    const key = stableMoveIdentity(change.before);
    if (!key) continue;
    const candidates = removedByIdentity.get(key) || [];
    candidates.push(change);
    removedByIdentity.set(key, candidates);
  }

  const consumed = new Set();
  const moves = [];
  for (const change of changes) {
    if (change.type !== "added" || change.after.kind !== "tile") continue;
    const candidates = removedByIdentity.get(stableMoveIdentity(change.after)) || [];
    const removed = candidates.find((candidate) => !consumed.has(candidate));
    if (!removed) continue;
    consumed.add(change);
    consumed.add(removed);
    moves.push({ type: "moved", before: removed.before, after: change.after });
  }
  return [...changes.filter((change) => !consumed.has(change)), ...moves];
}

function stableMoveIdentity(record) {
  if (!record.sourceId || !record.sourceGuid || !record.hash) return "";
  return `${record.kind}\u0000${record.sourceId}\u0000${record.sourceGuid}\u0000${record.hash}`;
}

function isTrackedManifestFile(record) {
  return trackedExtensionsForKind(record.kind).has(fileExtension(record.path));
}

function trackedExtensionsForKind(kind) {
  return kind === "shared-code" ? new Set([".cs"]) : new Set([".asset"]);
}

function writeRun(run, manifest) {
  const runDir = join(runsRoot, run.id);
  assertInside(runDir, libraryRoot);
  mkdirSync(runDir, { recursive: true });
  writeJson(join(runDir, "manifest.json"), manifest);
  writeJson(join(runDir, "run.json"), run);
  return join(runDir, "run.json");
}

function findPendingBaselineRun(scopeHash) {
  if (!existsSync(runsRoot)) return "";
  for (const folder of childFolders(runsRoot).reverse()) {
    const runPath = join(folder, "run.json");
    if (!existsSync(runPath)) continue;
    const run = readJson(runPath);
    if (
      run.runType === "baseline" &&
      run.status === "baseline-pending" &&
      run.scopeHash === scopeHash
    ) return runPath;
  }
  return "";
}

function findPendingChangeRun(scopeHash) {
  if (!existsSync(runsRoot)) return "";
  for (const folder of childFolders(runsRoot).reverse()) {
    const runPath = join(folder, "run.json");
    if (!existsSync(runPath)) continue;
    const run = readJson(runPath);
    if (
      run.runType === "changes" &&
      run.status === "reviewing" &&
      run.scopeHash === scopeHash &&
      run.proposals?.some((proposal) => proposal.status === "pending")
    ) {
      return runPath;
    }
  }
  return "";
}

function loadSourceUpdateConfig() {
  if (!existsSync(configPath)) return undefined;
  const config = readJson(configPath);
  if (config.schemaVersion !== 1 || !Array.isArray(config.targets)) {
    throw new Error(`Unsupported source-update config: ${configPath}`);
  }
  const seen = new Set();
  const targets = config.targets
    .map((target) => ({
      templateId: String(target.templateId || "").trim(),
      path: String(target.path || "").trim(),
    }))
    .filter((target) => target.templateId && target.path)
    .map((target) => {
      if (seen.has(target.templateId)) {
        throw new Error(`Duplicate source-update target: ${target.templateId}`);
      }
      seen.add(target.templateId);
      const path = resolveConfiguredTargetPath(target.path);
      return {
        templateId: target.templateId,
        path: unityPath(relative(sourceRoot, path)) || ".",
      };
    })
    .sort((left, right) => left.templateId.localeCompare(right.templateId, "en"));
  return {
    targets,
    scopeHash: createHash("sha256").update(JSON.stringify(targets)).digest("hex"),
  };
}

function resolveConfiguredTargetPath(value) {
  const path = isAbsolute(value)
    ? resolve(value)
    : resolve(sourceRoot, ...unityPath(value).split("/").filter(Boolean));
  if (path !== sourceRoot && !path.startsWith(`${sourceRoot}${sep}`)) {
    throw new Error(`Source-update target must stay inside ${sourceRoot}: ${value}`);
  }
  if (!existsSync(path)) {
    throw new Error(`Source-update target not found: ${path}`);
  }
  return path;
}

function kindForTemplate(templateId) {
  if (templateId === "apc-function") return "apc-function";
  if (templateId === "apc-napc-nested-variable") return "apc-nested-variable";
  if (templateId === "tile") return "tile";
  return "shared-code";
}

function sourceIdFromText(kind, text) {
  if (kind === "apc-function") return yamlScalar(text, "FunctionID");
  if (kind === "apc-nested-variable") return yamlScalar(text, "NestedVariableID");
  if (kind === "tile") {
    const namespace = yamlScalar(text, "NameSpace");
    const tileName = yamlScalar(text, "TileName");
    return tileName ? `${namespace}/${tileName}` : "";
  }
  return "";
}

function guidForFile(path, text) {
  if (path.endsWith(".meta")) return text.match(/^guid:\s*([0-9a-fA-F]+)/m)?.[1] || "";
  const meta = `${path}.meta`;
  return existsSync(meta)
    ? readFileSync(meta, "utf8").match(/^guid:\s*([0-9a-fA-F]+)/m)?.[1] || ""
    : "";
}

function yamlScalar(text, key) {
  const match = String(text || "").match(new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.*)$`, "m"));
  if (!match) return "";
  const value = match[1].trim();
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  return value;
}

function collectTileSourcePaths(value, key = "") {
  const result = [];
  if (Array.isArray(value)) {
    for (const item of value) result.push(...collectTileSourcePaths(item, key));
  } else if (value && typeof value === "object") {
    for (const [childKey, child] of Object.entries(value)) {
      result.push(...collectTileSourcePaths(child, childKey));
    }
  } else if (
    typeof value === "string" &&
    /(?:assetPath|sourceTexturePath)$/i.test(key) &&
    value.startsWith("Assets/")
  ) {
    result.push(value);
  }
  return result;
}

function resolveUnityPath(value) {
  const normalized = unityPath(value);
  if (!normalized.startsWith("Assets/")) return "";
  const path = resolve(sourceRoot, ...normalized.split("/"));
  return path.startsWith(sourceRoot) ? path : "";
}

function normalizeIndexPath(value) {
  if (!value) return "";
  const normalized = unityPath(String(value));
  const assetsIndex = normalized.indexOf("Assets/");
  return assetsIndex >= 0 ? normalized.slice(assetsIndex) : normalized;
}

function walkFiles(root, extensions) {
  const result = [];
  for (const item of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, item.name);
    if (item.isDirectory()) result.push(...walkFiles(path, extensions));
    else if (item.isFile() && (!extensions || extensions.has(fileExtension(path)))) result.push(path);
  }
  return result;
}

function fileExtension(path) {
  return path.toLowerCase().endsWith(".cs.meta") ? ".meta" : extname(path).toLowerCase();
}

function isTextFile(path) {
  return [".asset", ".meta", ".cs", ".json"].includes(extname(path).toLowerCase());
}

function childFolders(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => join(root, item.name))
    .sort((left, right) => left.localeCompare(right, "en"));
}

function latestChildFolder(root) {
  return childFolders(root).sort((left, right) => basename(right).localeCompare(basename(left), "en"))[0];
}

function addMapValue(map, key, value) {
  if (!key || !value) return;
  const values = map.get(key) || new Set();
  values.add(value);
  map.set(key, values);
}

function countBy(items, selector) {
  const result = {};
  for (const item of items) {
    const key = selector(item);
    result[key] = (result[key] || 0) + 1;
  }
  return result;
}

function runId() {
  const base = new Date().toISOString().replace(/[-:.]/g, "");
  let candidate = base;
  let suffix = 1;
  while (existsSync(join(runsRoot, candidate))) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function shortHash(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function changeLabel(value) {
  if (value === "added") return "新增";
  if (value === "removed") return "删除";
  if (value === "moved") return "移动";
  return "修改";
}

function unityPath(value) {
  return String(value || "").replace(/\\/g, "/");
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function parseArgs(values) {
  const result = {};
  for (let index = 0; index < values.length; index++) {
    const key = values[index];
    if (key === "--source" || key === "--library") {
      result[key.slice(2)] = values[index + 1];
      index += 1;
    }
  }
  return result;
}

function assertDirectory(path, label) {
  if (!existsSync(path) || !statSync(path).isDirectory()) {
    throw new Error(`${label} not found: ${path}`);
  }
}

function assertFile(path, label) {
  if (!existsSync(path) || !statSync(path).isFile()) {
    throw new Error(`${label} not found: ${path}`);
  }
}

function assertInside(target, parent) {
  const normalizedTarget = resolve(target);
  const normalizedParent = resolve(parent);
  if (
    normalizedTarget !== normalizedParent &&
    !normalizedTarget.startsWith(`${normalizedParent}\\`)
  ) {
    throw new Error(`Refusing to write outside ${normalizedParent}: ${normalizedTarget}`);
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
