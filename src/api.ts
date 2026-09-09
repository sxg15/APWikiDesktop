import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import type { AiProposalAsset } from "./aiProposals";
import type {
  WikiV2ExportRequest,
  WikiV2MigrationEntry,
} from "./wikiExporterV2";
import type {
  AppSettings,
  AuthSession,
  AuthUser,
  KnowledgeEntry,
  KnowledgeTemplate,
  LibraryState,
  LocalBackupRestoreResult,
  LocalBackupSnapshot,
  LocalBackupState,
  NavigationLinksFile,
  ProgressTask,
  SourceUpdateConfig,
  SourceUpdateRun,
} from "./types";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

type LibraryMode = "local" | "remote";

interface RuntimeAccess {
  mode: LibraryMode;
  serverUrl?: string;
  authToken?: string;
}

interface ProgressEventPayload {
  taskId: string;
  taskName: string;
  stage: string;
  current: number;
  total: number;
  message: string;
  done: boolean;
  failed: boolean;
}

interface RemoteChange {
  version: number;
  kind: "template" | "entry";
  objectId: string;
  op: "upsert" | "delete";
  value?: KnowledgeTemplate | KnowledgeEntry;
  deleted: boolean;
}

interface RemoteCache {
  version: number;
  state: LibraryState;
  pendingOps: RemotePushOp[];
}

interface RemotePushOp {
  kind: "template" | "entry";
  op: "upsert" | "delete";
  id: string;
  baseVersion: number;
  value?: KnowledgeTemplate | KnowledgeEntry;
  force?: boolean;
}

interface RemotePushResult {
  id: string;
  kind: "template" | "entry";
  op: "upsert" | "delete";
  status: "ok" | "conflict";
  version?: number;
  value?: KnowledgeTemplate | KnowledgeEntry;
  current?: KnowledgeTemplate | KnowledgeEntry;
  currentVersion?: number;
  message?: string;
}

interface ExternalFile {
  fileName: string;
  mime: string;
  contentBase64: string;
}

interface UploadResponse {
  assetPath: string;
  hash: string;
  mime: string;
  size: number;
}

const isTauri = () => Boolean(window.__TAURI_INTERNALS__);
const settingsKey = "ap-wiki.settings";
const progressEventName = "apwiki-progress";
const assetCache = new Map<string, Promise<string>>();
const remoteCachePrefix = "ap-wiki.remote-cache.";
const syncStateEvent = "apwiki-sync-state";
const sourceUpdateStoragePrefix = "ap-wiki.source-updates.";
const sourceUpdateConfigStoragePrefix = "ap-wiki.source-update-config.";
let runtimeAccess: RuntimeAccess = { mode: "local" };

class RemoteHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function configureLibraryAccess(settings: AppSettings) {
  runtimeAccess = {
    mode: settings.libraryMode === "remote" ? "remote" : "local",
    serverUrl: normalizeServerUrl(settings.serverUrl),
    authToken: settings.authToken,
  };
}

export function currentLibraryAccess() {
  return { ...runtimeAccess };
}

function emitSyncState(state: "synced" | "offline" | "conflict" | "syncing", text: string) {
  window.dispatchEvent(
    new CustomEvent(syncStateEvent, {
      detail: { state, text },
    }),
  );
}

function isRemoteMode() {
  return Boolean(
    runtimeAccess.mode === "remote" &&
      runtimeAccess.serverUrl &&
      runtimeAccess.authToken,
  );
}

function browserLibraryKey(libraryDir: string) {
  return `ap-wiki.library.${libraryDir || "preview"}`;
}

function remoteCacheKey(serverUrl = runtimeAccess.serverUrl ?? "") {
  return `${remoteCachePrefix}${serverUrl}`;
}

function sourceUpdateStorageKey(libraryDir: string) {
  return `${sourceUpdateStoragePrefix}${libraryDir || "preview"}`;
}

function sourceUpdateConfigStorageKey(libraryDir: string) {
  return `${sourceUpdateConfigStoragePrefix}${libraryDir || "preview"}`;
}

function normalizeServerUrl(value?: string) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/\/+$/, "");
}

function browserPromptOrFallback(message: string, fallback: string) {
  try {
    return window.prompt(message, fallback) ?? undefined;
  } catch {
    return fallback;
  }
}

export async function chooseLibraryDirectory() {
  if (isTauri()) {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "选择 AP Wiki 资料库目录",
    });
    return typeof selected === "string" ? selected : undefined;
  }
  return browserPromptOrFallback(
    "浏览器预览模式：输入资料库目录名称",
    "BrowserPreview",
  );
}

export async function chooseExportDirectory() {
  if (isTauri()) {
    const selected = await open({
      directory: true,
      multiple: false,
      title: "选择导出目录",
    });
    return typeof selected === "string" ? selected : undefined;
  }
  return browserPromptOrFallback(
    "浏览器预览模式：输入导出目录名称",
    "Exports",
  );
}

export async function chooseExportFile(
  defaultFileName: string,
  title: string,
  extension: string,
) {
  const normalizedExtension = extension.replace(/^\./, "");
  if (isTauri()) {
    const selected = await save({
      defaultPath: defaultFileName,
      filters: [
        {
          name: normalizedExtension.toUpperCase(),
          extensions: [normalizedExtension],
        },
      ],
      title,
    });
    return typeof selected === "string" ? selected : undefined;
  }
  return browserPromptOrFallback(
    `浏览器预览模式：输入导出文件名（.${normalizedExtension}）`,
    defaultFileName,
  );
}

export async function importTemplateIcon(
  libraryDir: string,
  templateId: string,
) {
  if (isRemoteMode()) {
    const files = await chooseUploadFiles(false, "选择知识类型图标");
    if (!files.length) return undefined;
    return uploadRemoteFile(files[0]);
  }

  if (isTauri()) {
    const selected = await open({
      directory: false,
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"],
        },
      ],
      multiple: false,
      title: "选择知识类型图标",
    });
    if (typeof selected !== "string") return undefined;
    return invoke<string>("import_template_icon", {
      libraryDir,
      sourcePath: selected,
      templateId,
    });
  }

  const images = await readBrowserImages(false);
  return images[0];
}

export async function importEntryImages(
  libraryDir: string,
  templateId: string,
  entryId: string,
  fieldId: string,
  multiple: boolean,
) {
  if (isRemoteMode()) {
    const files = await chooseUploadFiles(
      multiple,
      multiple ? "选择富图片序列帧" : "选择富图片单帧",
    );
    const uploaded = [];
    for (const file of files) {
      uploaded.push(await uploadRemoteFile(file));
    }
    return uploaded;
  }

  if (isTauri()) {
    const selected = await open({
      directory: false,
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"],
        },
      ],
      multiple,
      title: multiple ? "选择富图片序列帧" : "选择富图片单帧",
    });
    const sourcePaths = Array.isArray(selected)
      ? selected
      : typeof selected === "string"
        ? [selected]
        : [];
    if (!sourcePaths.length) return [];
    return invoke<string[]>("import_entry_images", {
      entryId,
      fieldId,
      libraryDir,
      sourcePaths,
      templateId,
    });
  }

  return readBrowserImages(multiple);
}

export async function loadLibraryAsset(libraryDir: string, assetPath?: string) {
  if (!assetPath) return "";
  if (/^(data:|blob:|https?:)/.test(assetPath)) return assetPath;
  const cacheKey = `${isRemoteMode() ? runtimeAccess.serverUrl : libraryDir}\u0000${assetPath}`;
  const cached = assetCache.get(cacheKey);
  if (cached) return cached;
  if (isRemoteMode() && assetPath.startsWith("files/")) {
    const pending = loadRemoteAsset(assetPath).catch((error) => {
      assetCache.delete(cacheKey);
      throw error;
    });
    assetCache.set(cacheKey, pending);
    return pending;
  }
  if (isTauri()) {
    const pending = invoke<string>("read_library_asset", {
      assetPath,
      libraryDir,
    }).catch((error) => {
      assetCache.delete(cacheKey);
      throw error;
    });
    assetCache.set(cacheKey, pending);
    return pending;
  }
  return assetPath;
}

export async function loadLibraryAssetBytes(libraryDir: string, assetPath: string) {
  const source = await loadLibraryAsset(libraryDir, assetPath);
  const response = await fetch(source);
  const blob = await response.blob();
  return {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    mime: blob.type || mimeFromName(assetPath),
  };
}

export async function loadTemplateIcon(libraryDir: string, iconImage?: string) {
  return loadLibraryAsset(libraryDir, iconImage);
}

export function clearLibraryAssetCache(libraryDir?: string) {
  if (!libraryDir) {
    assetCache.clear();
    return;
  }
  const prefix = `${libraryDir}\u0000`;
  for (const key of assetCache.keys()) {
    if (key.startsWith(prefix)) {
      assetCache.delete(key);
    }
  }
}

export async function getSettings(): Promise<AppSettings> {
  if (isTauri()) {
    const settings = await invoke<AppSettings>("get_settings");
    configureLibraryAccess(settings);
    return settings;
  }
  const raw = localStorage.getItem(settingsKey);
  const settings = raw ? JSON.parse(raw) : {};
  configureLibraryAccess(settings);
  return settings;
}

export async function saveSettings(settings: AppSettings) {
  configureLibraryAccess(settings);
  if (isTauri()) {
    await invoke("save_settings", { settings });
    return;
  }
  localStorage.setItem(settingsKey, JSON.stringify(settings));
}

export interface WikiV2IdentityStatus {
  ready: boolean;
  identityCount: number;
  activeCount: number;
  bootstrapCompletedAtUtc?: string;
  path: string;
}

export interface WikiV2ExportResult {
  exportId: string;
  exportRoot: string;
  localeCount: number;
  articleCount: number;
  assetCount: number;
  omittedArticleCount: number;
  categoryReport: {
    level1: number;
    level2: number;
    level3: number;
    orphanCategories: number;
    cyclicCategories: number;
    overDepthCategories: number;
    missingArticleCategories: number;
    changedArticleCategories: string[];
    articleIdChanges: number;
    sourceKeyChanges: number;
  };
  warnings: string[];
  logPath: string;
}

export async function chooseAiProposalFile() {
  if (isRemoteMode()) throw new Error("AI 提案审核仅支持本地资料库。");
  return chooseJsonTextFile("选择 AI 提案文件");
}

export async function chooseNavigationLinksFile() {
  if (isRemoteMode()) throw new Error("导航链接表仅支持本地资料库。");
  return chooseJsonTextFile("选择导航链接表文件");
}

export async function chooseWikiIdSeedFile() {
  if (isRemoteMode()) throw new Error("Unity Wiki 身份迁移仅支持本地资料库。");
  return chooseJsonTextFile("选择 WikiIdSeed.json");
}

async function chooseJsonTextFile(title: string) {
  if (isTauri()) {
    const selected = await open({
      directory: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
      multiple: false,
      title,
    });
    if (typeof selected !== "string") return undefined;
    const [file] = await invoke<ExternalFile[]>("read_external_files", {
      sourcePaths: [selected],
    });
    if (!file) return undefined;
    return {
      fileName: file.fileName,
      sourcePath: selected,
      text: new TextDecoder().decode(base64ToBytes(file.contentBase64)),
    };
  }
  return readBrowserTextFile();
}

export async function importAiProposalAssets(
  libraryDir: string,
  proposalPath: string,
  assets: AiProposalAsset[],
) {
  if (!assets.length) return [];
  if (isRemoteMode()) {
    throw new Error("AI 提案附件导入仅支持本地资料库。");
  }
  if (!isTauri()) {
    throw new Error("AI 提案附件导入需要桌面版应用。");
  }
  return invoke<string[]>("import_ai_proposal_assets", {
    assets,
    libraryDir,
    proposalPath,
  });
}

export async function listLocalBackups(
  libraryDir: string,
): Promise<LocalBackupState> {
  if (runtimeAccess.mode === "remote") {
    throw new Error("本地备份仅支持本地资料库。");
  }
  if (!isTauri()) {
    return { backupRoot: "", snapshots: [] };
  }
  return invoke<LocalBackupState>("list_local_backups", { libraryDir });
}

export async function deleteLocalBackup(
  libraryDir: string,
  snapshotId: string,
): Promise<LocalBackupState> {
  if (runtimeAccess.mode === "remote") {
    throw new Error("本地备份仅支持本地资料库。");
  }
  if (!isTauri()) {
    throw new Error("删除本地备份需要在 AP Wiki 桌面程序中使用。");
  }
  return invoke<LocalBackupState>("delete_local_backup", { libraryDir, snapshotId });
}

async function runLocalBackupTask<T>(
  command: "create_local_backup" | "restore_local_backup",
  taskPrefix: string,
  args: Record<string, unknown>,
  onProgress?: (task: ProgressTask) => void,
) {
  if (runtimeAccess.mode === "remote") {
    throw new Error("本地备份仅支持本地资料库。");
  }
  if (!isTauri()) {
    throw new Error("本地备份需要在 AP Wiki 桌面程序中使用。");
  }
  const taskId = makeTaskId(taskPrefix);
  const unlisten = onProgress
    ? await listen<ProgressEventPayload>(progressEventName, (event) => {
        if (event.payload.taskId !== taskId) return;
        onProgress(makeProgressTask(event.payload));
      })
    : undefined;
  try {
    return await invoke<T>(command, { ...args, taskId });
  } finally {
    unlisten?.();
  }
}

export function createLocalBackup(
  libraryDir: string,
  label: string,
  onProgress?: (task: ProgressTask) => void,
) {
  return runLocalBackupTask<LocalBackupSnapshot>(
    "create_local_backup",
    "local-backup-save",
    { label, libraryDir },
    onProgress,
  );
}

export function restoreLocalBackup(
  libraryDir: string,
  snapshotId: string,
  onProgress?: (task: ProgressTask) => void,
) {
  return runLocalBackupTask<LocalBackupRestoreResult>(
    "restore_local_backup",
    "local-backup-restore",
    { libraryDir, snapshotId },
    onProgress,
  );
}

export async function loadSourceUpdateRuns(
  libraryDir: string,
): Promise<SourceUpdateRun[]> {
  if (runtimeAccess.mode === "remote") return [];
  if (isTauri()) {
    return invoke<SourceUpdateRun[]>("load_source_update_runs", { libraryDir });
  }
  const raw = localStorage.getItem(sourceUpdateStorageKey(libraryDir));
  return raw ? (JSON.parse(raw) as SourceUpdateRun[]) : [];
}

export async function loadSourceUpdateConfig(
  libraryDir: string,
): Promise<SourceUpdateConfig> {
  if (runtimeAccess.mode === "remote") {
    return { schemaVersion: 1, targets: [] };
  }
  if (isTauri()) {
    return invoke<SourceUpdateConfig>("load_source_update_config", { libraryDir });
  }
  const raw = localStorage.getItem(sourceUpdateConfigStorageKey(libraryDir));
  return raw
    ? (JSON.parse(raw) as SourceUpdateConfig)
    : { schemaVersion: 1, targets: [] };
}

export async function saveSourceUpdateConfig(
  libraryDir: string,
  config: SourceUpdateConfig,
) {
  if (runtimeAccess.mode === "remote") {
    throw new Error("源更新扫描范围仅支持本地资料库。");
  }
  const next = { ...config, updatedAt: new Date().toISOString() };
  if (isTauri()) {
    return invoke<SourceUpdateConfig>("save_source_update_config", {
      config: next,
      libraryDir,
    });
  }
  localStorage.setItem(sourceUpdateConfigStorageKey(libraryDir), JSON.stringify(next));
  const runs = await loadSourceUpdateRuns(libraryDir);
  localStorage.setItem(
    sourceUpdateStorageKey(libraryDir),
    JSON.stringify(
      runs.map((run) =>
        run.status === "reviewing" || run.status === "baseline-pending"
          ? { ...run, status: "superseded", completedAt: next.updatedAt }
          : run,
      ),
    ),
  );
  return next;
}

export async function saveSourceUpdateRun(
  libraryDir: string,
  run: SourceUpdateRun,
) {
  if (runtimeAccess.mode === "remote") {
    throw new Error("源更新审核仅支持本地资料库。");
  }
  if (isTauri()) {
    return invoke<SourceUpdateRun>("save_source_update_run", {
      libraryDir,
      run,
    });
  }
  const runs = await loadSourceUpdateRuns(libraryDir);
  const next = [run, ...runs.filter((item) => item.id !== run.id)];
  localStorage.setItem(sourceUpdateStorageKey(libraryDir), JSON.stringify(next));
  return run;
}

export async function acceptSourceUpdateBaseline(
  libraryDir: string,
  runId: string,
) {
  const completedAt = new Date().toISOString();
  if (isTauri()) {
    return invoke<SourceUpdateRun>("accept_source_update_baseline", {
      completedAt,
      libraryDir,
      runId,
    });
  }
  const runs = await loadSourceUpdateRuns(libraryDir);
  const run = runs.find((item) => item.id === runId);
  if (!run || run.runType !== "baseline") {
    throw new Error("没有找到待确认的初始基线。");
  }
  return saveSourceUpdateRun(libraryDir, {
    ...run,
    status: "completed",
    completedAt,
  });
}

export async function resolveSourceUpdateProposal(
  libraryDir: string,
  runId: string,
  proposalId: string,
  action: "apply" | "ignore",
  entry?: KnowledgeEntry,
) {
  const resolvedAt = new Date().toISOString();
  const nextEntry = entry
    ? {
        ...entry,
        updatedAt: resolvedAt,
      }
    : undefined;
  if (isTauri()) {
    return invoke<SourceUpdateRun>("resolve_source_update_proposal", {
      action,
      entry: nextEntry,
      libraryDir,
      proposalId,
      resolvedAt,
      runId,
    });
  }
  const runs = await loadSourceUpdateRuns(libraryDir);
  const run = runs.find((item) => item.id === runId);
  const proposal = run?.proposals.find((item) => item.id === proposalId);
  if (!run || !proposal || proposal.status !== "pending") {
    throw new Error("待审核方案不存在或已经处理。");
  }
  if (action === "apply") {
    if (proposal.changeType === "removed") {
      if (!proposal.currentEntry) throw new Error("删除方案没有对应条目。");
      await deleteEntry(
        libraryDir,
        proposal.currentEntry.templateId,
        proposal.currentEntry.id,
      );
    } else if (proposal.changeType !== "moved") {
      if (!nextEntry) throw new Error("这个方案还没有可应用的条目内容。");
      const library = await loadLibrary(libraryDir);
      const current = library.entries.find((item) => item.id === nextEntry.id);
      if (current?.updatedAt !== proposal.baseUpdatedAt) {
        throw new Error("条目在方案生成后发生变化，请重新生成方案。");
      }
      await saveEntry(libraryDir, nextEntry);
    }
  }
  const proposals = run.proposals.map((item) =>
    item.id === proposalId
      ? {
          ...item,
          proposedEntry: nextEntry ?? item.proposedEntry,
          resolvedAt,
          status: action === "apply" ? ("applied" as const) : ("ignored" as const),
        }
      : item,
  );
  const completed = proposals.every((item) => item.status !== "pending");
  return saveSourceUpdateRun(libraryDir, {
    ...run,
    proposals,
    status: completed ? "completed" : run.status,
    completedAt: completed ? resolvedAt : run.completedAt,
  });
}

export async function resolveSourceUpdateRunBatch(
  libraryDir: string,
  runId: string,
  action: "apply-ready" | "abandon" | "ignore-all",
  updatedBy?: string,
) {
  const resolvedAt = new Date().toISOString();
  if (runtimeAccess.mode === "remote") {
    throw new Error("源更新批处理仅支持本地资料库。");
  }
  if (isTauri()) {
    return invoke<SourceUpdateRun>("resolve_source_update_run_batch", {
      action,
      libraryDir,
      resolvedAt,
      runId,
      updatedBy,
    });
  }
  const runs = await loadSourceUpdateRuns(libraryDir);
  const run = runs.find((item) => item.id === runId);
  if (!run || run.runType !== "changes" || run.status !== "reviewing") {
    throw new Error("没有找到可处理的源更新批次。");
  }
  let proposals = run.proposals;
  if (action === "apply-ready") {
    const applicable = proposals.filter(
      (proposal) =>
        proposal.status === "pending" &&
        proposal.aiStatus === "ready" &&
        (["removed", "moved"].includes(proposal.changeType) || proposal.proposedEntry),
    );
    if (!applicable.length) throw new Error("当前没有已就绪且可应用的源更新。");
    const library = await loadLibrary(libraryDir);
    const entriesById = new Map(library.entries.map((entry) => [entry.id, entry]));
    for (const proposal of applicable) {
      if (proposal.changeType === "moved") continue;
      if (proposal.changeType === "removed") {
        if (!proposal.currentEntry) throw new Error(`${proposal.title}：删除方案没有对应条目。`);
        const current = entriesById.get(proposal.currentEntry.id);
        if (current?.updatedAt !== proposal.baseUpdatedAt) {
          throw new Error(`${proposal.title}：条目在方案生成后发生变化，请重新生成方案。`);
        }
        continue;
      }
      const nextEntry = proposal.proposedEntry;
      if (!nextEntry) throw new Error(`${proposal.title}：方案没有可应用的条目内容。`);
      if (
        proposal.currentEntry &&
        (proposal.currentEntry.id !== nextEntry.id ||
          proposal.currentEntry.templateId !== nextEntry.templateId)
      ) {
        throw new Error(`${proposal.title}：方案不能改变条目身份。`);
      }
      const current = entriesById.get(nextEntry.id);
      if (current?.updatedAt !== proposal.baseUpdatedAt) {
        throw new Error(`${proposal.title}：条目在方案生成后发生变化，请重新生成方案。`);
      }
    }
    for (const proposal of applicable) {
      if (proposal.changeType === "removed") {
        await deleteEntry(
          libraryDir,
          proposal.currentEntry!.templateId,
          proposal.currentEntry!.id,
        );
      } else if (proposal.changeType !== "moved") {
        await saveEntry(libraryDir, {
          ...proposal.proposedEntry!,
          updatedAt: resolvedAt,
          updatedBy,
        });
      }
    }
    const applicableIds = new Set(applicable.map((proposal) => proposal.id));
    proposals = proposals.map((proposal) =>
      applicableIds.has(proposal.id)
        ? {
            ...proposal,
            proposedEntry:
              proposal.proposedEntry && proposal.changeType !== "moved"
                ? { ...proposal.proposedEntry, updatedAt: resolvedAt, updatedBy }
                : proposal.proposedEntry,
            status: "applied" as const,
            resolvedAt,
          }
        : proposal,
    );
  } else if (action === "ignore-all") {
    proposals = proposals.map((proposal) =>
      proposal.status === "pending"
        ? { ...proposal, status: "ignored" as const, resolvedAt }
        : proposal,
    );
  }
  const completed = proposals.every((proposal) => proposal.status !== "pending");
  return saveSourceUpdateRun(libraryDir, {
    ...run,
    proposals,
    status:
      action === "abandon"
        ? "abandoned"
        : completed
          ? "completed"
          : run.status,
    completedAt: action === "abandon" || completed ? resolvedAt : run.completedAt,
  });
}

export async function registerRemote(
  serverUrl: string,
  username: string,
  password: string,
) {
  return authRemote("register", serverUrl, username, password);
}

export async function loginRemote(
  serverUrl: string,
  username: string,
  password: string,
) {
  return authRemote("login", serverUrl, username, password);
}

export async function getRemoteUsers() {
  return remoteFetch<AuthUser[]>("/api/users");
}

export async function updateRemoteUser(
  userId: string,
  patch: Partial<{ role: AuthUser["role"]; disabled: boolean; password: string }>,
) {
  return remoteFetch<AuthUser>(`/api/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

function makeProgressTask(payload: ProgressEventPayload): ProgressTask {
  return {
    id: payload.taskId,
    name: payload.taskName,
    stage: payload.stage,
    current: payload.current,
    total: payload.total,
    message: payload.message,
    done: payload.done,
    failed: payload.failed,
    updatedAt: Date.now(),
  };
}

function makeTaskId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function loadLibraryWithProgress(
  libraryDir: string,
  onProgress?: (task: ProgressTask) => void,
): Promise<LibraryState> {
  if (isRemoteMode()) {
    return loadRemoteLibraryWithProgress(onProgress);
  }

  const taskId = makeTaskId("library-load");
  if (isTauri()) {
    const unlisten = onProgress
      ? await listen<ProgressEventPayload>(progressEventName, (event) => {
          if (event.payload.taskId !== taskId) return;
          onProgress(makeProgressTask(event.payload));
        })
      : undefined;
    try {
      return await invoke<LibraryState>("load_library", { libraryDir, taskId });
    } catch (error) {
      onProgress?.({
        id: taskId,
        name: "加载资料库",
        stage: "加载失败",
        current: 0,
        total: 1,
        message: String(error),
        done: false,
        failed: true,
        updatedAt: Date.now(),
      });
      throw error;
    } finally {
      unlisten?.();
    }
  }
  const emit = (
    stage: string,
    current: number,
    total: number,
    message: string,
    done = false,
    failed = false,
  ) =>
    onProgress?.({
      id: taskId,
      name: "加载资料库",
      stage,
      current,
      total,
      message,
      done,
      failed,
      updatedAt: Date.now(),
    });
  emit("准备资料库", 0, 1, "正在准备资料库");
  await delay(16);
  const raw = localStorage.getItem(browserLibraryKey(libraryDir));
  emit("读取资料库", 1, 2, "正在读取浏览器预览资料");
  await delay(16);
  const state = raw
    ? JSON.parse(raw)
    : { templates: [], entries: [], initialized: false };
  emit("完成加载", 1, 1, "资料库加载完成", true);
  return state;
}

export async function loadLibrary(libraryDir: string): Promise<LibraryState> {
  return loadLibraryWithProgress(libraryDir);
}

export async function saveNavigationLinks(
  libraryDir: string,
  navigationLinks: NavigationLinksFile,
) {
  if (isRemoteMode()) {
    throw new Error("远程资料库暂不支持导航链接表。");
  }
  const next = { ...navigationLinks, updatedAt: new Date().toISOString() };
  if (isTauri()) {
    return invoke<NavigationLinksFile>("save_navigation_links", {
      libraryDir,
      navigationLinks: next,
    });
  }
  const state = await loadLibrary(libraryDir);
  localStorage.setItem(
    browserLibraryKey(libraryDir),
    JSON.stringify({ ...state, navigationLinks: next }),
  );
  return next;
}

export async function saveTemplate(libraryDir: string, template: KnowledgeTemplate) {
  if (isRemoteMode()) {
    const saved = await pushRemoteObject("template", template);
    Object.assign(template, saved);
    return;
  }
  if (isTauri()) {
    await invoke("save_template", { libraryDir, template });
    return;
  }
  const state = await loadLibrary(libraryDir);
  const exists = state.templates.some((item) => item.id === template.id);
  const next = exists
    ? state.templates.map((item) => (item.id === template.id ? template : item))
    : [...state.templates, template];
  localStorage.setItem(
    browserLibraryKey(libraryDir),
    JSON.stringify({ ...state, templates: next, initialized: true }),
  );
}

export async function deleteTemplate(libraryDir: string, templateId: string) {
  if (isRemoteMode()) {
    const cache = readRemoteCache();
    const template = cache.state.templates.find((item) => item.id === templateId);
    await pushRemoteDelete("template", templateId, template?.syncVersion ?? 0);
    const relatedEntries = cache.state.entries.filter(
      (entry) => entry.templateId === templateId,
    );
    for (const entry of relatedEntries) {
      await pushRemoteDelete("entry", entry.id, entry.syncVersion ?? 0);
    }
    return;
  }
  if (isTauri()) {
    await invoke("delete_template", { libraryDir, templateId });
    return;
  }
  const state = await loadLibrary(libraryDir);
  localStorage.setItem(
    browserLibraryKey(libraryDir),
    JSON.stringify({
      ...state,
      templates: state.templates.filter((item) => item.id !== templateId),
      entries: state.entries.filter((item) => item.templateId !== templateId),
      initialized: true,
    }),
  );
}

export async function saveEntry(libraryDir: string, entry: KnowledgeEntry) {
  if (!entry.updatedBy?.trim()) {
    throw new Error("请先在设置中填写人员名称，再保存条目。");
  }
  if (isRemoteMode()) {
    const saved = await pushRemoteObject("entry", entry);
    Object.assign(entry, saved);
    return;
  }
  if (isTauri()) {
    await invoke("save_entry", { libraryDir, entry });
    return;
  }
  const state = await loadLibrary(libraryDir);
  const next = [...state.entries.filter((item) => item.id !== entry.id), entry];
  localStorage.setItem(
    browserLibraryKey(libraryDir),
    JSON.stringify({ ...state, entries: next, initialized: true }),
  );
}

export async function deleteEntry(
  libraryDir: string,
  templateId: string,
  entryId: string,
) {
  if (isRemoteMode()) {
    const cache = readRemoteCache();
    const entry = cache.state.entries.find((item) => item.id === entryId);
    await pushRemoteDelete("entry", entryId, entry?.syncVersion ?? 0);
    return;
  }
  if (isTauri()) {
    await invoke("delete_entry", { libraryDir, templateId, entryId });
    return;
  }
  const state = await loadLibrary(libraryDir);
  localStorage.setItem(
    browserLibraryKey(libraryDir),
    JSON.stringify({
      ...state,
      entries: state.entries.filter((item) => item.id !== entryId),
    }),
  );
}

export async function exportEntryPackage(
  libraryDir: string,
  templateId: string,
  entryId: string,
  folderNames: string[],
  fileName: string,
  markdown: string,
  assetPaths: string[],
  exportDir: string,
) {
  if (!isRemoteMode() && isTauri()) {
    return invoke<string>("export_entry_package", {
      assetPaths,
      entryId,
      exportDir,
      fileName,
      folderNames,
      libraryDir,
      markdown,
      templateId,
    });
  }
  throw new Error("完整条目导出仅支持桌面本地资料库模式。");
}

export async function inspectWikiV2Identity(libraryDir: string) {
  if (isRemoteMode() || !isTauri()) {
    throw new Error("Unity Exporter V2 仅支持桌面本地资料库模式。");
  }
  return invoke<WikiV2IdentityStatus>("inspect_wiki_v2_identity", { libraryDir });
}

export async function migrateWikiV2Identity(
  libraryDir: string,
  seedJson: string,
  entries: WikiV2MigrationEntry[],
) {
  if (isRemoteMode() || !isTauri()) {
    throw new Error("Unity Wiki 身份迁移仅支持桌面本地资料库模式。");
  }
  return invoke<WikiV2IdentityStatus>("migrate_wiki_v2_identity", {
    entries,
    libraryDir,
    seedJson,
  });
}

export async function exportWikiV2(
  libraryDir: string,
  exportDir: string,
  taskId: string,
  request: WikiV2ExportRequest,
  onProgress?: (task: ProgressTask) => void,
) {
  if (isRemoteMode() || !isTauri()) {
    throw new Error("Unity Exporter V2 仅支持桌面本地资料库模式。");
  }
  const unlisten = onProgress
    ? await listen<ProgressEventPayload>(progressEventName, (event) => {
        if (event.payload.taskId !== taskId) return;
        onProgress({ ...makeProgressTask(event.payload), cancellable: !event.payload.done });
      })
    : undefined;
  try {
    return await invoke<WikiV2ExportResult>("export_wiki_v2", {
      exportDir,
      libraryDir,
      request,
      taskId,
    });
  } finally {
    unlisten?.();
  }
}

export async function cancelWikiV2Export(taskId: string) {
  if (!isTauri()) return;
  await invoke("cancel_wiki_v2_export", { taskId });
}

export async function saveExportFile(
  path: string,
  fileName: string,
  bytes: Uint8Array,
  mime: string,
) {
  if (isTauri()) {
    return invoke<string>("save_export_file", {
      contentBase64: bytesToBase64(bytes),
      path,
    });
  }
  const blob = new Blob([bytesToArrayBuffer(bytes)], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
  return path || fileName;
}

async function authRemote(
  action: "login" | "register",
  serverUrl: string,
  username: string,
  password: string,
) {
  const normalized = normalizeServerUrl(serverUrl);
  if (!normalized) throw new Error("请填写服务器地址。");
  const response = await fetch(`${normalized}/api/auth/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) throw new Error(await responseError(response));
  const session = (await response.json()) as AuthSession;
  configureLibraryAccess({
    libraryMode: "remote",
    serverUrl: normalized,
    authToken: session.token,
  });
  return session;
}

async function remoteFetch<T>(path: string, init: RequestInit = {}) {
  if (!runtimeAccess.serverUrl || !runtimeAccess.authToken) {
    throw new Error("请先登录协作服务器。");
  }
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${runtimeAccess.authToken}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${runtimeAccess.serverUrl}${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) {
    throw new RemoteHttpError(response.status, await responseError(response));
  }
  return (await response.json()) as T;
}

async function responseError(response: Response) {
  try {
    const body = await response.json();
    return body?.message ? String(body.message) : response.statusText;
  } catch {
    return response.statusText;
  }
}

async function loadRemoteLibraryWithProgress(onProgress?: (task: ProgressTask) => void) {
  const taskId = makeTaskId("remote-load");
  const emit = (
    stage: string,
    current: number,
    total: number,
    message: string,
    done = false,
    failed = false,
  ) =>
    onProgress?.({
      id: taskId,
      name: "同步资料库",
      stage,
      current,
      total,
      message,
      done,
      failed,
      updatedAt: Date.now(),
    });
  const cache = readRemoteCache();
  emit("连接服务器", 0, 2, "正在连接协作服务器");
  emitSyncState("syncing", "正在同步");
  try {
    await flushPendingRemoteOps();
    const response = await remoteFetch<{
      currentVersion: number;
      changes: RemoteChange[];
    }>(`/api/sync?since=${readRemoteCache().version}`);
    emit("应用更新", 1, 2, `收到 ${response.changes.length} 个更新`);
    const next = applyRemoteChanges(readRemoteCache(), response.changes, response.currentVersion);
    writeRemoteCache(next);
    emitSyncState("synced", "已同步");
    emit("完成同步", 2, 2, "资料库已同步", true);
    return next.state;
  } catch (error) {
    if (cache.version > 0 || cache.state.templates.length || cache.state.entries.length) {
      emitSyncState("offline", "离线待同步");
      emit("离线缓存", 1, 1, "服务器暂时不可用，已载入本机缓存", true, true);
      return cache.state;
    }
    emit("同步失败", 0, 1, String(error), false, true);
    throw error;
  }
}

function readRemoteCache(): RemoteCache {
  const raw = localStorage.getItem(remoteCacheKey());
  if (!raw) {
    return {
      version: 0,
      state: { templates: [], entries: [], initialized: false },
      pendingOps: [],
    };
  }
  try {
    const cache = JSON.parse(raw) as RemoteCache;
    return {
      version: cache.version ?? 0,
      state: {
        templates: cache.state?.templates ?? [],
        entries: cache.state?.entries ?? [],
        initialized: cache.state?.initialized ?? false,
      },
      pendingOps: cache.pendingOps ?? [],
    };
  } catch {
    return {
      version: 0,
      state: { templates: [], entries: [], initialized: false },
      pendingOps: [],
    };
  }
}

function writeRemoteCache(cache: RemoteCache) {
  localStorage.setItem(remoteCacheKey(), JSON.stringify(cache));
}

function applyRemoteChanges(
  cache: RemoteCache,
  changes: RemoteChange[],
  version: number,
): RemoteCache {
  const state: LibraryState = {
    templates: [...cache.state.templates],
    entries: [...cache.state.entries],
    initialized: cache.state.initialized || changes.length > 0,
  };
  for (const change of changes) {
    if (change.kind === "template") {
      state.templates = applyRemoteObject(
        state.templates,
        change.objectId,
        change.value as KnowledgeTemplate | undefined,
        change.version,
        change.deleted,
      );
      if (change.deleted) {
        state.entries = state.entries.filter(
          (entry) => entry.templateId !== change.objectId,
        );
      }
    } else {
      state.entries = applyRemoteObject(
        state.entries,
        change.objectId,
        change.value as KnowledgeEntry | undefined,
        change.version,
        change.deleted,
      );
    }
  }
  return { version, state, pendingOps: cache.pendingOps };
}

function applyRemoteObject<T extends { id: string; syncVersion?: number }>(
  items: T[],
  id: string,
  value: T | undefined,
  version: number,
  deleted: boolean,
) {
  if (deleted || !value) return items.filter((item) => item.id !== id);
  const next = { ...value, syncVersion: version };
  const exists = items.some((item) => item.id === id);
  return exists
    ? items.map((item) => (item.id === id ? next : item))
    : [...items, next];
}

async function pushRemoteObject<T extends KnowledgeTemplate | KnowledgeEntry>(
  kind: "template" | "entry",
  value: T,
): Promise<T> {
  const op: RemotePushOp = {
    kind,
    op: "upsert",
    id: value.id,
    baseVersion: value.syncVersion ?? 0,
    value,
  };
  try {
    const result = await pushRemoteOp(op);
    emitSyncState("synced", "已同步");
    return (result.value ?? value) as T;
  } catch (error) {
    if (error instanceof RemoteHttpError) throw error;
    queueRemoteOp(op);
    emitSyncState("offline", "离线待同步");
    return value;
  }
}

async function pushRemoteDelete(
  kind: "template" | "entry",
  id: string,
  baseVersion: number,
) {
  const op: RemotePushOp = {
    kind,
    op: "delete",
    id,
    baseVersion,
  };
  try {
    await pushRemoteOp(op);
    emitSyncState("synced", "已同步");
  } catch (error) {
    if (error instanceof RemoteHttpError) throw error;
    queueRemoteOp(op);
    emitSyncState("offline", "离线待同步");
  }
}

async function pushRemoteOp(op: RemotePushOp): Promise<RemotePushResult> {
  const response = await remoteFetch<{
    currentVersion: number;
    results: RemotePushResult[];
  }>("/api/sync/push", {
    method: "POST",
    body: JSON.stringify({ ops: [op] }),
  });
  const result = response.results[0];
  if (!result) throw new Error("服务器没有返回同步结果。");
  if (result.status === "conflict") {
    emitSyncState("conflict", "有冲突");
    return resolveRemoteConflict(op, result);
  }
  applyPushResultToCache(result, response.currentVersion);
  return result;
}

async function flushPendingRemoteOps() {
  let cache = readRemoteCache();
  const pending = [...cache.pendingOps];
  if (!pending.length) return;
  writeRemoteCache({ ...cache, pendingOps: [] });
  const failed: RemotePushOp[] = [];
  for (const op of pending) {
    try {
      await pushRemoteOp(op);
    } catch (error) {
      failed.push(op);
      if (error instanceof RemoteHttpError) throw error;
      break;
    }
  }
  cache = readRemoteCache();
  if (failed.length) {
    writeRemoteCache({ ...cache, pendingOps: [...failed, ...cache.pendingOps] });
    throw new Error("还有内容等待同步。");
  }
}

function queueRemoteOp(op: RemotePushOp) {
  const cache = readRemoteCache();
  const deduped = cache.pendingOps.filter(
    (item) => !(item.kind === op.kind && item.id === op.id),
  );
  const nextCache = applyRemoteChanges(
    { ...cache, pendingOps: [...deduped, op] },
    [
      {
        version: cache.version,
        kind: op.kind,
        objectId: op.id,
        op: op.op,
        value: op.value,
        deleted: op.op === "delete",
      },
    ],
    cache.version,
  );
  writeRemoteCache({ ...nextCache, pendingOps: [...deduped, op] });
}

async function resolveRemoteConflict(
  op: RemotePushOp,
  conflict: RemotePushResult,
): Promise<RemotePushResult> {
  const choice = window.prompt(
    [
      "服务器上已有新版本，不能直接覆盖。",
      "输入 1 使用服务器版本。",
      "输入 2 使用我的版本覆盖服务器。",
      op.op === "upsert" ? "输入 3 另存为副本。" : "",
    ]
      .filter(Boolean)
      .join("\n"),
    "1",
  );
  if (choice === "2") {
    return pushRemoteOp({ ...op, force: true, baseVersion: conflict.currentVersion ?? 0 });
  }
  if (choice === "3" && op.op === "upsert" && op.value) {
    const duplicate = makeDuplicate(op.kind, op.value);
    return pushRemoteOp({
      kind: op.kind,
      op: "upsert",
      id: duplicate.id,
      baseVersion: 0,
      value: duplicate,
    });
  }
  if (conflict.current) {
    const current = {
      ...conflict.current,
      syncVersion: conflict.currentVersion ?? 0,
    } as KnowledgeTemplate | KnowledgeEntry;
    applyPushResultToCache(
      {
        ...conflict,
        status: "ok",
        version: conflict.currentVersion,
        value: current,
      },
      conflict.currentVersion ?? readRemoteCache().version,
    );
    return { ...conflict, status: "ok", value: current };
  }
  throw new Error("已保留服务器版本。");
}

function applyPushResultToCache(result: RemotePushResult, currentVersion: number) {
  const cache = readRemoteCache();
  const change: RemoteChange = {
    version: result.version ?? currentVersion,
    kind: result.kind,
    objectId: result.id,
    op: result.op,
    value: result.value,
    deleted: result.op === "delete",
  };
  writeRemoteCache(applyRemoteChanges(cache, [change], currentVersion));
}

function makeDuplicate(
  kind: "template" | "entry",
  value: KnowledgeTemplate | KnowledgeEntry,
) {
  const suffix = Date.now().toString(36);
  if (kind === "template") {
    const template = value as KnowledgeTemplate;
    return {
      ...template,
      id: `template-${suffix}`,
      name: `${template.name} 副本`,
      syncVersion: undefined,
    };
  }
  const entry = value as KnowledgeEntry;
  return {
    ...entry,
    id: `entry-${suffix}`,
    title: `${entry.title} 副本`,
    syncVersion: undefined,
  };
}

async function chooseUploadFiles(multiple: boolean, title: string) {
  if (isTauri()) {
    const selected = await open({
      directory: false,
      filters: [
        {
          name: "图片",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"],
        },
      ],
      multiple,
      title,
    });
    const sourcePaths = Array.isArray(selected)
      ? selected
      : typeof selected === "string"
        ? [selected]
        : [];
    if (!sourcePaths.length) return [];
    return invoke<ExternalFile[]>("read_external_files", { sourcePaths });
  }
  return readBrowserUploadFiles(multiple);
}

async function uploadRemoteFile(file: ExternalFile) {
  const uploaded = await remoteFetch<UploadResponse>("/api/files", {
    method: "POST",
    body: JSON.stringify(file),
  });
  return uploaded.assetPath;
}

async function loadRemoteAsset(assetPath: string) {
  if (!runtimeAccess.serverUrl || !runtimeAccess.authToken) {
    throw new Error("请先登录协作服务器。");
  }
  const response = await fetch(
    `${runtimeAccess.serverUrl}/api/files/${encodeURI(assetPath.replace(/^files\//, ""))}`,
    {
      headers: {
        Authorization: `Bearer ${runtimeAccess.authToken}`,
      },
    },
  );
  if (!response.ok) throw new Error(await responseError(response));
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

function readBrowserImages(multiple: boolean) {
  return new Promise<string[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
    input.multiple = multiple;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      if (!files.length) {
        resolve([]);
        return;
      }
      void Promise.all(files.map(readFileAsDataUrl)).then(resolve, () =>
        resolve([]),
      );
    };
    input.click();
  });
}

function readBrowserTextFile() {
  return new Promise<{ fileName: string; text: string } | undefined>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(undefined);
        return;
      }
      void file.text().then(
        (text) => resolve({ fileName: file.name, text }),
        () => resolve(undefined),
      );
    };
    input.click();
  });
}

function readBrowserUploadFiles(multiple: boolean) {
  return new Promise<ExternalFile[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
    input.multiple = multiple;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      if (!files.length) {
        resolve([]);
        return;
      }
      void Promise.all(
        files.map(async (file) => {
          const dataUrl = await readFileAsDataUrl(file);
          const contentBase64 = dataUrl.split(",", 2)[1] ?? "";
          return {
            fileName: file.name,
            mime: file.type || mimeFromName(file.name),
            contentBase64,
          };
        }),
      ).then(resolve, () => resolve([]));
    };
    input.click();
  });
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("图片读取失败"));
    reader.onerror = () => reject(reader.error ?? new Error("图片读取失败"));
    reader.readAsDataURL(file);
  });
}

function mimeFromName(fileName: string) {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "svg") return "image/svg+xml";
  return "application/octet-stream";
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function bytesToArrayBuffer(bytes: Uint8Array) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}
