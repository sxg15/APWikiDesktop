import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArchiveRestore,
  Box,
  BookOpen,
  Boxes,
  ChevronDown,
  CheckCircle2,
  Check,
  CircleDot,
  CircleSlash2,
  Code2,
  Copy,
  Database,
  DatabaseBackup,
  Download,
  Filter,
  FilePlus2,
  FileText,
  FolderCog,
  FolderOpen,
  Gamepad2,
  Grid3x3,
  GripVertical,
  GitCompareArrows,
  Image as ImageIcon,
  ImagePlus,
  Images,
  Layers,
  LayoutTemplate,
  Link2,
  ListTree,
  Maximize2,
  Menu,
  Minimize2,
  Pause,
  Plus,
  Play,
  Puzzle,
  RotateCcw,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  StepBack,
  StepForward,
  ScrollText,
  Trash2,
  Upload,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { EntryNavigationBar } from "./EntryNavigationBar";
import { StateMachineView } from "./StateMachineView";
import {
  chooseExportFile,
  chooseExportDirectory,
  chooseAiProposalFile,
  chooseNavigationLinksFile,
  chooseWikiIdSeedFile,
  chooseLibraryDirectory,
  acceptSourceUpdateBaseline,
  clearLibraryAssetCache,
  configureLibraryAccess,
  createLocalBackup,
  deleteLocalBackup,
  deleteEntry,
  deleteTemplate,
  exportEntryPackage,
  exportWikiV2,
  getSettings,
  getRemoteUsers,
  importEntryImages,
  importAiProposalAssets,
  importTemplateIcon,
  inspectWikiV2Identity,
  loadLibraryAsset,
  loadTemplateIcon,
  loadLibraryWithProgress,
  listLocalBackups,
  loadSourceUpdateConfig,
  loadSourceUpdateRuns,
  loginRemote,
  migrateWikiV2Identity,
  registerRemote,
  restoreLocalBackup,
  saveExportFile,
  saveEntry,
  saveNavigationLinks,
  saveSettings,
  saveSourceUpdateConfig,
  saveSourceUpdateRun,
  saveTemplate,
  resolveSourceUpdateProposal,
  resolveSourceUpdateRunBatch,
  updateRemoteUser,
  cancelWikiV2Export,
  type WikiV2IdentityStatus,
} from "./api";
import {
  aiProposalCurrentValue,
  aiProposalItemConflict,
  aiProposalProposedValue,
  missingAiProposalNavigationTargets,
  parseAiProposalReview,
  type AiProposalItemKind,
  type AiProposalReview,
  type AiProposalReviewItem,
} from "./aiProposals";
import { buildJsonSplitDiff, type SplitDiffCell } from "./lineDiff";
import { buildIconAssetPreloadPlan } from "./iconAssetPreload";
import {
  activateEntryNavigationTab,
  activeEntryLocation,
  activeEntryNavigationTab,
  clearEntryNavigationHistory,
  closeEntryNavigationTab,
  emptyEntryNavigationState,
  goBackInEntryTab,
  goForwardInEntryTab,
  navigateActiveEntryTab,
  navigationChangesTemplate,
  normalizeEntryNavigationState,
  openEntryNavigationTab,
  pruneEntryNavigationState,
  suspendEntryNavigation,
  type EntryLocation,
} from "./entryNavigation";
import { defaultTemplates } from "./defaultTemplates";
import {
  defaultLanguage,
  languageName,
  normalizeLanguage,
  supportedLanguages,
  type LanguageCode,
} from "./i18n";
import {
  localizeEntry,
  localizeTemplate,
  mergeTemplateLanguage,
  updateEntryLanguageTitle,
  updateEntryLanguageValue,
} from "./localization";
import {
  defaultValueForField,
  entryIconRichImage,
  entryListDescription,
  entryTitle,
  formatDate,
  generatedMarkdownTemplate,
  renderMarkdownExport,
  renderMarkdownTemplate,
  valuesFromTemplate,
} from "./markdown";
import {
  fieldOptionsForTemplate,
  isChoiceField,
  normalizeChoiceConfig,
  normalizeOptionItem,
  normalizeOptionSet,
  optionItemLabel,
} from "./options";
import {
  defaultRichImageValue,
  normalizeRichImageValue,
  richImageFrameDelay,
  richImageHasFrames,
} from "./richImage";
import {
  parseRichImageMarkdown,
  stateMachineBlocksToMarkdown,
} from "./richImageMarkdown";
import {
  stateMachineHasContent,
} from "./stateMachine";
import {
  createNavigationRemarkPlugin,
  emptyNavigationLinks,
  navigationLinkIssues,
  normalizeNavigationLinks,
  parseNavigationLinksFile,
  parseNavigationEntryHref,
  serializeNavigationLinksFile,
} from "./navigationLinks";
import {
  buildDocxDocument,
  buildExcelWorkbook,
  exportMimes,
  fieldCanBeConfiguredForExport,
  fieldExportEnabled,
  filterEntriesForExport,
  nextExportDisabledFieldIds,
  safeExportFileName,
  type StructuredExportKind,
} from "./exportDocuments";
import {
  collectExportAssetPaths,
  safeExportName,
} from "./entryExport";
import {
  prepareWikiV2Export,
  wikiV2Locales,
  wikiV2MigrationEntries,
  type WikiV2Preparation,
} from "./wikiExporterV2";
import {
  entryMarkdownImagePath,
  insertMarkdownImages,
} from "./markdownImages";
import {
  entryHasGroupAtLevel,
  entryGroupLabels,
  groupOptionLabel,
  groupOptionLevel,
  groupOptionsAtLevel,
  groupOptionsAsFieldOptions,
  isGroupField,
  legacyGroupLabels,
  normalizeEntryGroupIds,
  normalizeGroupOption,
  normalizeTemplateGroups,
  secondaryGroupOptionsForPrimary,
  ungroupedGroupId,
} from "./groups";
import {
  normalizeTileSizeValue,
  tileSizeHasCells,
} from "./tileSize";
import type {
  AdvancedCompletenessFilter,
  AdvancedEntryFilterState,
  AdvancedFieldFilter,
  AdvancedFieldFilterOperator,
  AdvancedFilterPreset,
  AdvancedFilterPresetMap,
  AdvancedFilterStateMap,
  AdvancedMediaFilter,
  AdvancedParameterFilter,
  AdvancedSortDirection,
  AdvancedSortKey,
  FieldDefinition,
  FieldOption,
  FieldType,
  AuthUser,
  KnowledgeEntry,
  KnowledgeTemplate,
  KnowledgeTemplateTranslation,
  LocalBackupSnapshot,
  LocalBackupState,
  NavigationLinkRule,
  NavigationLinksFile,
  ParameterRow,
  ProgressTask,
  RichImageValue,
  SourceUpdateProposal,
  SourceUpdateConfig,
  SourceUpdateRun,
  SourceUpdateKind,
  TemplateGroupOption,
  TemplateOptionItem,
  TemplateOptionSet,
  TileSizeValue,
  WikiExportStatus,
} from "./types";

type EntryView = "edit" | "preview";
type SettingsTab = "library" | "language" | "layout" | "about";
type TemplateExportDialogState = {
  kind: StructuredExportKind;
  templateId: string;
} | null;
type TemplateDesignerTab = "fields" | "options" | "groups";
type Status = { tone: "ok" | "warn"; text: string } | undefined;
type UnsavedChoice = "cancel" | "save" | "discard";
type UnsavedScope = "entry" | "template";
type DeleteConfirmation = {
  kind: "entry" | "template";
  name: string;
  relatedCount?: number;
  unsaved?: boolean;
};
type LanguageEmptyMap = Partial<Record<LanguageCode, boolean>>;
type ProgressTaskMap = Record<string, ProgressTask>;
type AdvancedFiltersSetter = Dispatch<SetStateAction<AdvancedEntryFilterState>>;
type SourceUpdateFilter = "all" | SourceUpdateKind;
type AiProposalFilter = "all" | AiProposalItemKind;

const backgroundAssetConcurrency = 8;
const progressDismissDelay = 1800;

function aiProposalReviewStorageKey(libraryDir: string) {
  return `ap-wiki.ai-proposal-review.${libraryDir}`;
}

function entryNavigationStorageKey(libraryDir: string) {
  return `ap-wiki.entry-navigation.${libraryDir}`;
}

function storedEntryNavigation(libraryDir: string) {
  try {
    return normalizeEntryNavigationState(
      JSON.parse(localStorage.getItem(entryNavigationStorageKey(libraryDir)) ?? "null"),
    );
  } catch {
    return emptyEntryNavigationState();
  }
}

function storedAiProposalReview(value: string | null) {
  if (!value) return undefined;
  try {
    const parsed = JSON.parse(value) as AiProposalReview;
    return parsed && Array.isArray(parsed.items)
      ? { ...parsed, assets: Array.isArray(parsed.assets) ? parsed.assets : [] }
      : undefined;
  } catch {
    return undefined;
  }
}

const defaultSortKey: AdvancedSortKey = "updatedAt";
const defaultSortDirection: AdvancedSortDirection = "desc";

const fieldFilterOperatorLabels: Record<AdvancedFieldFilterOperator, string> = {
  contains: "包含",
  notContains: "不包含",
  empty: "为空",
  notEmpty: "不为空",
  containsAny: "包含任意",
  containsAll: "包含全部",
  excludes: "排除",
  equals: "等于",
  min: "大于等于",
  max: "小于等于",
};

const mediaFilterLabels: Record<AdvancedMediaFilter, string> = {
  any: "不限图片",
  hasMedia: "有图片",
  missingMedia: "无图片",
  hasMultiFrame: "有多帧",
};

type BuiltInSortKey = Exclude<AdvancedSortKey, `field:${string}`>;

const sortKeyLabels: Record<BuiltInSortKey, string> = {
  id: "ID",
  updatedAt: "更新时间",
  createdAt: "创建时间",
  title: "名称",
  completeness: "完整度",
};

const builtInSortKeys = Object.keys(sortKeyLabels) as BuiltInSortKey[];

const sortDirectionLabels: Record<AdvancedSortDirection, string> = {
  asc: "升序",
  desc: "降序",
};

function defaultAdvancedParameterFilter(): AdvancedParameterFilter {
  return {
    name: "",
    type: "",
    required: "any",
    returns: "any",
    description: "any",
  };
}

function defaultAdvancedFilterState(): AdvancedEntryFilterState {
  return {
    groupIds: [],
    fieldFilters: {},
    completeness: {},
    parameter: defaultAdvancedParameterFilter(),
    media: "any",
    dates: {},
    sortKey: defaultSortKey,
    sortDirection: defaultSortDirection,
  };
}

const fieldTypeLabels: Record<FieldType, string> = {
  stateMachine: "状态机",
  text: "单行文本",
  textarea: "多行文本",
  number: "数字",
  boolean: "开关",
  select: "单选",
  multiselect: "多选",
  tags: "标签",
  parameterTable: "参数表",
  richImage: "富图片",
  image: "富图片",
  frameSequence: "富图片",
  tileSize: "瓦片尺寸",
  markdown: "Markdown 文本",
};

const fieldTypes: FieldType[] = [
  "text",
  "textarea",
  "number",
  "boolean",
  "select",
  "multiselect",
  "tags",
  "parameterTable",
  "richImage",
  "stateMachine",
  "tileSize",
  "markdown",
];
const fieldsWithoutTextDefault = new Set<FieldType>([
  "parameterTable",
  "stateMachine",
  "multiselect",
  "tags",
  "richImage",
  "image",
  "frameSequence",
  "tileSize",
]);

function progressPercent(task?: Pick<ProgressTask, "current" | "total">) {
  if (!task || task.total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((task.current / task.total) * 100)));
}

function makeLocalProgressTask(
  id: string,
  name: string,
  stage: string,
  current: number,
  total: number,
  message: string,
  done = false,
  failed = false,
): ProgressTask {
  return {
    id,
    name,
    stage,
    current,
    total,
    message,
    done,
    failed,
    updatedAt: Date.now(),
  };
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
) {
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        await worker(items[index], index);
      }
    },
  );
  await Promise.all(workers);
}

const templateIcons: Record<string, LucideIcon> = {
  BookOpen,
  Box,
  Boxes,
  CircleDot,
  Code2,
  Database,
  FileText,
  Gamepad2,
  Grid3x3,
  ImageIcon,
  Layers,
  ListTree,
  Puzzle,
  ScrollText,
  Sparkles,
  Wrench,
};

const templateIconOptions = [
  { name: "BookOpen", label: "书本" },
  { name: "Grid3x3", label: "网格" },
  { name: "Code2", label: "代码" },
  { name: "Database", label: "数据" },
  { name: "FileText", label: "文档" },
  { name: "Gamepad2", label: "游戏" },
  { name: "Layers", label: "层级" },
  { name: "ListTree", label: "列表" },
  { name: "Puzzle", label: "拼图" },
  { name: "ScrollText", label: "卷轴" },
  { name: "Sparkles", label: "星光" },
  { name: "Wrench", label: "工具" },
  { name: "Box", label: "方块" },
  { name: "Boxes", label: "方块组" },
  { name: "CircleDot", label: "圆点" },
  { name: "ImageIcon", label: "图片" },
];

function templateIconName(template?: Pick<KnowledgeTemplate, "icon" | "id">) {
  if (template?.icon && templateIcons[template.icon]) return template.icon;
  if (template?.id === "visual-method") return "Code2";
  if (template?.id === "tile") return "Grid3x3";
  return "BookOpen";
}

function TemplateIcon({
  size = 18,
  src,
  template,
}: {
  size?: number;
  src?: string;
  template?: Pick<KnowledgeTemplate, "icon" | "id">;
}) {
  if (src) {
    return <img alt="" className="template-icon-image" src={src} />;
  }
  const Icon = templateIcons[templateIconName(template)] ?? BookOpen;
  return <Icon size={size} />;
}

function EntryListIcon({
  entry,
  frames,
  template,
  templateIconSrc,
}: {
  entry: KnowledgeEntry;
  frames: string[];
  template?: KnowledgeTemplate;
  templateIconSrc: string;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const richImage = useMemo(
    () =>
      template
        ? entryIconRichImage(template, entry)
        : defaultRichImageValue("single"),
    [entry, template],
  );
  const frameKey = frames.join("|");

  useEffect(() => {
    setFrameIndex(0);
  }, [frameKey]);

  useEffect(() => {
    if (frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setFrameIndex((current) => {
        if (current >= frames.length - 1) {
          return richImage.loop ? 0 : current;
        }
        return current + 1;
      });
    }, richImageFrameDelay(richImage));
    return () => window.clearInterval(timer);
  }, [frames.length, richImage]);

  const entryIconSrc =
    frames.length > 0
      ? frames[frameIndex % frames.length]
      : "";

  return (
    <TemplateIcon
      src={entryIconSrc || templateIconSrc}
      template={template}
    />
  );
}

function LoadingScreen({ task }: { task?: ProgressTask }) {
  const percent = progressPercent(task);
  return (
    <main className="loading-screen">
      <div className="loading-card">
        <Database size={32} />
        <div className="loading-copy">
          <strong>{task?.name ?? "加载资料库"}</strong>
          <span>{task?.message ?? "正在加载 AP Wiki..."}</span>
        </div>
        <div className="progress-track" aria-label="初始化进度">
          <div
            className="progress-bar"
            style={{ width: task?.total ? `${percent}%` : "20%" }}
          />
        </div>
        <div className="progress-meta">
          <span>{task?.stage ?? "准备资料库"}</span>
          <span>
            {task?.total ? `${task.current}/${task.total}` : "正在扫描"}
          </span>
        </div>
      </div>
    </main>
  );
}

function ProgressDock({
  onCancel,
  onDismiss,
  tasks,
}: {
  onCancel: (taskId: string) => void;
  onDismiss: (taskId: string) => void;
  tasks: ProgressTask[];
}) {
  if (!tasks.length) return null;
  return (
    <aside className="progress-dock" aria-label="后台加载进度">
      {tasks
        .slice()
        .sort((a, b) => a.updatedAt - b.updatedAt)
        .map((task) => {
          const percent = progressPercent(task);
          return (
            <div
              className={`progress-strip ${task.failed ? "failed" : ""} ${task.cancelled ? "cancelled" : ""}`}
              key={task.id}
            >
              <div className="progress-strip-text">
                <strong>{task.name}</strong>
                <span>{task.message}</span>
              </div>
              <div className="progress-track compact" aria-label={task.stage}>
                <div
                  className="progress-bar"
                  style={{ width: task.total ? `${percent}%` : "20%" }}
                />
              </div>
              <small>
                {task.total > 0 ? `${task.current}/${task.total}` : task.stage}
              </small>
              {task.cancellable && !task.done && !task.failed && (
                <button onClick={() => onCancel(task.id)} title="取消导出">
                  <CircleSlash2 size={14} />
                </button>
              )}
              {(task.done || task.failed) && (
                <button onClick={() => onDismiss(task.id)} title="关闭">
                  <X size={14} />
                </button>
              )}
            </div>
          );
        })}
    </aside>
  );
}

function cloneTemplate(template: KnowledgeTemplate) {
  return JSON.parse(JSON.stringify(template)) as KnowledgeTemplate;
}

function nowIso() {
  return new Date().toISOString();
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(value) / Math.log(1024)),
  );
  const amount = value / 1024 ** index;
  return `${amount >= 10 || index === 0 ? amount.toFixed(0) : amount.toFixed(1)} ${units[index]}`;
}

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function slugify(value: string, fallback: string) {
  const normalized = normalizeSlugInput(value);
  return normalized || fallback;
}

function normalizeSlugInput(value: string) {
  return value
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "")
    .slice(0, 48);
}

function ensurePathExtension(path: string, extension: string) {
  const normalizedExtension = extension.replace(/^\./, "");
  return path.toLocaleLowerCase().endsWith(`.${normalizedExtension}`)
    ? path
    : `${path}.${normalizedExtension}`;
}

function fileNameFromPath(path: string, fallback: string) {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? fallback;
}

function joinExportPath(dir: string, fileName: string) {
  const trimmed = dir.trim();
  if (!trimmed) return fileName;
  const separator = trimmed.includes("\\") ? "\\" : "/";
  return `${trimmed.replace(/[\\/]+$/, "")}${separator}${fileName}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function normalizeStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.map(String).map((item) => item.trim()).filter(Boolean)
    : [];
}

function normalizeAdvancedFieldFilter(
  value: unknown,
): AdvancedFieldFilter | undefined {
  if (!isRecord(value)) return undefined;
  const operator = String(value.operator ?? "");
  if (!(operator in fieldFilterOperatorLabels)) return undefined;
  const fieldId = String(value.fieldId ?? "").trim();
  if (!fieldId) return undefined;
  const numberValue =
    typeof value.numberValue === "number" && Number.isFinite(value.numberValue)
      ? value.numberValue
      : undefined;
  return {
    fieldId,
    operator: operator as AdvancedFieldFilterOperator,
    value: typeof value.value === "string" ? value.value : "",
    values: normalizeStringArray(value.values),
    booleanValue: typeof value.booleanValue === "boolean" ? value.booleanValue : true,
    numberValue,
  };
}

function normalizeCompletenessFilter(value: unknown): AdvancedCompletenessFilter {
  if (!isRecord(value)) return {};
  return {
    missingRequired: value.missingRequired === true,
    mostlyEmpty: value.mostlyEmpty === true,
    missingDescription: value.missingDescription === true,
    missingExample: value.missingExample === true,
    currentLanguageEmpty: value.currentLanguageEmpty === true,
    anyLanguageIncomplete: value.anyLanguageIncomplete === true,
  };
}

function normalizeParameterFilter(value: unknown): AdvancedParameterFilter {
  if (!isRecord(value)) return defaultAdvancedParameterFilter();
  return {
    name: typeof value.name === "string" ? value.name : "",
    type: typeof value.type === "string" ? value.type : "",
    required:
      value.required === "hasRequired" || value.required === "noRequired"
        ? value.required
        : "any",
    returns:
      value.returns === "hasReturns" || value.returns === "missingReturns"
        ? value.returns
        : "any",
    description:
      value.description === "hasMissingDescription" ||
      value.description === "allDescriptionsFilled"
        ? value.description
        : "any",
  };
}

function normalizeAdvancedFilterState(value?: unknown): AdvancedEntryFilterState {
  if (!isRecord(value)) return defaultAdvancedFilterState();
  const sortKey =
    typeof value.sortKey === "string" &&
    (builtInSortKeys.includes(value.sortKey as BuiltInSortKey) ||
      /^field:.+/.test(value.sortKey))
      ? (value.sortKey as AdvancedSortKey)
      : defaultSortKey;
  const sortDirection = value.sortDirection === "asc" ? "asc" : defaultSortDirection;
  const fieldFilters = isRecord(value.fieldFilters)
    ? Object.fromEntries(
        Object.entries(value.fieldFilters).flatMap(([fieldId, filter]) => {
          const normalized = normalizeAdvancedFieldFilter({
            ...(isRecord(filter) ? filter : {}),
            fieldId,
          });
          return normalized ? [[normalized.fieldId, normalized]] : [];
        }),
      )
    : {};
  return {
    groupIds: normalizeStringArray(value.groupIds),
    fieldFilters,
    completeness: normalizeCompletenessFilter(value.completeness),
    parameter: normalizeParameterFilter(value.parameter),
    media:
      value.media === "hasMedia" ||
      value.media === "missingMedia" ||
      value.media === "hasMultiFrame"
        ? value.media
        : "any",
    dates: isRecord(value.dates)
      ? {
          createdFrom:
            typeof value.dates.createdFrom === "string"
              ? value.dates.createdFrom
              : undefined,
          createdTo:
            typeof value.dates.createdTo === "string"
              ? value.dates.createdTo
              : undefined,
          updatedFrom:
            typeof value.dates.updatedFrom === "string"
              ? value.dates.updatedFrom
              : undefined,
          updatedTo:
            typeof value.dates.updatedTo === "string"
              ? value.dates.updatedTo
              : undefined,
        }
      : {},
    sortKey,
    sortDirection,
  };
}

function cloneAdvancedFilters(filters: AdvancedEntryFilterState) {
  return normalizeAdvancedFilterState(JSON.parse(JSON.stringify(filters)));
}

function normalizeAdvancedFilterStates(value: unknown): AdvancedFilterStateMap {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([templateId, filters]) => [
      templateId,
      normalizeAdvancedFilterState(filters),
    ]),
  );
}

function normalizeAdvancedFilterPresets(value: unknown): AdvancedFilterPresetMap {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([templateId, presets]) => {
      if (!Array.isArray(presets)) return [];
      const normalized = presets
        .map((preset): AdvancedFilterPreset | undefined => {
          if (!isRecord(preset)) return undefined;
          const name = String(preset.name ?? "").trim();
          if (!name) return undefined;
          return {
            id: String(preset.id ?? makeId("filter")),
            name,
            filters: normalizeAdvancedFilterState(preset.filters),
            updatedAt: String(preset.updatedAt ?? nowIso()),
          };
        })
        .filter((preset): preset is AdvancedFilterPreset => Boolean(preset));
      return normalized.length ? [[templateId, normalized]] : [];
    }),
  );
}

function requiredMissing(field: FieldDefinition, value: unknown) {
  if (!field.required) return false;
  if (
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence"
  ) {
    return !richImageHasFrames(value);
  }
  if (field.type === "tileSize") {
    return !tileSizeHasCells(value);
  }
  if (field.type === "stateMachine") {
    return !stateMachineHasContent(value);
  }
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "boolean") return false;
  return value === undefined || value === null || String(value).trim() === "";
}

function entryGroupIds(entry: KnowledgeEntry) {
  return Array.isArray(entry.groupIds) ? entry.groupIds.filter(Boolean) : [];
}

function entryMatchesPrimaryGroup(
  entry: KnowledgeEntry,
  template: KnowledgeTemplate,
  groupId: string,
) {
  const groupIds = entryGroupIds(entry);
  if (groupId === ungroupedGroupId) {
    return !entryHasGroupAtLevel(template, entry, 1);
  }
  return groupIds.includes(groupId);
}

function entryGroupsText(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  const labels = entryGroupLabels(template, entry, language, fallbackLanguage);
  return labels.length ? labels.join("，") : "未分组";
}

function hasMeaningfulValue(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => hasMeaningfulValue(item));
  }
  if (value && typeof value === "object") {
    if ("frames" in value && "sampling" in value && "compression" in value) {
      return richImageHasFrames(value);
    }
    if (
      "up" in value &&
      "right" in value &&
      "down" in value &&
      "left" in value
    ) {
      return tileSizeHasCells(value);
    }
    return Object.values(value).some((item) => hasMeaningfulValue(item));
  }
  if (typeof value === "boolean") return value;
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function previewMayBeEmpty(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  return !template.fields.some((field) =>
    hasMeaningfulValue(entry.values[field.id]),
  );
}

function cloneEntry(entry: KnowledgeEntry) {
  return JSON.parse(JSON.stringify(entry)) as KnowledgeEntry;
}

function cloneEntries(entries: KnowledgeEntry[]) {
  return entries.map(cloneEntry);
}

function entriesById(entries: KnowledgeEntry[]) {
  return Object.fromEntries(entries.map((entry) => [entry.id, cloneEntry(entry)]));
}

function legacyGroupLabelsByTemplate(entries: KnowledgeEntry[]) {
  const byTemplate = new Map<string, Set<string>>();
  for (const entry of entries) {
    const labels = legacyGroupLabels(entry);
    if (!labels.length) continue;
    const current = byTemplate.get(entry.templateId) ?? new Set<string>();
    labels.forEach((label) => current.add(label));
    byTemplate.set(entry.templateId, current);
  }
  return new Map(
    [...byTemplate.entries()].map(([templateId, labels]) => [
      templateId,
      [...labels],
    ]),
  );
}

function entryValuesForLanguage(entry: KnowledgeEntry, language: LanguageCode) {
  if (language === defaultLanguage) return entry.values;
  return entry.translations?.[language]?.values;
}

function entryLanguageMayBeEmpty(
  entry: KnowledgeEntry | undefined,
  language: LanguageCode,
) {
  if (!entry) return true;
  const values = entryValuesForLanguage(entry, language);
  return !hasMeaningfulValue(values ?? {});
}

function entryLanguageEmptyMap(entry?: KnowledgeEntry): LanguageEmptyMap {
  return Object.fromEntries(
    supportedLanguages.map((language) => [
      language.code,
      entryLanguageMayBeEmpty(entry, language.code),
    ]),
  ) as LanguageEmptyMap;
}

function valueText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) {
    return value.map(valueText).filter(Boolean).join(" ");
  }
  if (typeof value === "object") {
    return Object.values(value).map(valueText).filter(Boolean).join(" ");
  }
  return String(value);
}

function normalizedIncludes(source: unknown, keyword: string) {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) return true;
  return valueText(source).toLowerCase().includes(normalized);
}

function fieldChoiceValues(value: unknown) {
  return Array.isArray(value)
    ? value.map(String)
    : value === undefined || value === null || value === ""
      ? []
      : [String(value)];
}

function fieldFilterIsActive(filter: AdvancedFieldFilter | undefined) {
  if (!filter) return false;
  if (filter.operator === "empty" || filter.operator === "notEmpty") return true;
  if (filter.operator === "equals" && filter.booleanValue !== undefined) return true;
  if (filter.operator === "min" || filter.operator === "max") {
    return filter.numberValue !== undefined;
  }
  if (
    filter.operator === "containsAny" ||
    filter.operator === "containsAll" ||
    filter.operator === "excludes"
  ) {
    return Boolean(filter.values?.length);
  }
  return Boolean(filter.value?.trim());
}

function entryMatchesFieldFilter(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  filter: AdvancedFieldFilter,
) {
  if (!fieldFilterIsActive(filter)) return true;
  const field = template.fields.find((item) => item.id === filter.fieldId);
  if (!field) return true;
  const value = entry.values[field.id];
  switch (filter.operator) {
    case "contains":
      return normalizedIncludes(value, filter.value ?? "");
    case "notContains":
      return !normalizedIncludes(value, filter.value ?? "");
    case "empty":
      return !hasMeaningfulValue(value);
    case "notEmpty":
      return hasMeaningfulValue(value);
    case "containsAny": {
      const selected = new Set(fieldChoiceValues(value).map((item) => item.toLowerCase()));
      return (filter.values ?? []).some((item) => selected.has(item.toLowerCase()));
    }
    case "containsAll": {
      const selected = new Set(fieldChoiceValues(value).map((item) => item.toLowerCase()));
      return (filter.values ?? []).every((item) => selected.has(item.toLowerCase()));
    }
    case "excludes": {
      const selected = new Set(fieldChoiceValues(value).map((item) => item.toLowerCase()));
      return !(filter.values ?? []).some((item) => selected.has(item.toLowerCase()));
    }
    case "equals":
      if (field.type === "boolean") return Boolean(value) === Boolean(filter.booleanValue);
      return String(value ?? "") === String(filter.value ?? "");
    case "min": {
      const numeric = Number(value);
      return Number.isFinite(numeric) && filter.numberValue !== undefined
        ? numeric >= filter.numberValue
        : true;
    }
    case "max": {
      const numeric = Number(value);
      return Number.isFinite(numeric) && filter.numberValue !== undefined
        ? numeric <= filter.numberValue
        : true;
    }
    default:
      return true;
  }
}

function fieldLooksLike(field: FieldDefinition, keywords: string[]) {
  const text = `${field.id} ${field.label}`.toLowerCase();
  return keywords.some((keyword) => text.includes(keyword.toLowerCase()));
}

function entryCompletenessScore(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const fields = template.fields.filter((field) => !isGroupField(field));
  if (!fields.length) return 1;
  const filled = fields.filter((field) => hasMeaningfulValue(entry.values[field.id]));
  return filled.length / fields.length;
}

function entryMissingSemanticField(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  keywords: string[],
) {
  const fields = template.fields.filter((field) => fieldLooksLike(field, keywords));
  return fields.length > 0 && fields.every((field) => !hasMeaningfulValue(entry.values[field.id]));
}

function entryMatchesCompletenessFilter(
  template: KnowledgeTemplate,
  localizedEntry: KnowledgeEntry,
  baseEntry: KnowledgeEntry,
  filter: AdvancedCompletenessFilter,
  currentLanguage: LanguageCode,
) {
  if (
    filter.missingRequired &&
    !template.fields.some((field) => requiredMissing(field, localizedEntry.values[field.id]))
  ) {
    return false;
  }
  if (filter.mostlyEmpty && entryCompletenessScore(template, localizedEntry) > 0.25) {
    return false;
  }
  if (
    filter.missingDescription &&
    !entryMissingSemanticField(template, localizedEntry, [
      "description",
      "desc",
      "说明",
      "描述",
    ])
  ) {
    return false;
  }
  if (
    filter.missingExample &&
    !entryMissingSemanticField(template, localizedEntry, ["example", "示例", "例子"])
  ) {
    return false;
  }
  if (filter.currentLanguageEmpty && !entryLanguageMayBeEmpty(baseEntry, currentLanguage)) {
    return false;
  }
  if (
    filter.anyLanguageIncomplete &&
    !supportedLanguages.some((language) =>
      entryLanguageMayBeEmpty(baseEntry, language.code),
    )
  ) {
    return false;
  }
  return true;
}

function parameterRows(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  return template.fields
    .filter((field) => field.type === "parameterTable")
    .flatMap((field) => (Array.isArray(entry.values[field.id]) ? entry.values[field.id] : []))
    .filter(isRecord);
}

function entryHasReturnRows(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const returnFields = template.fields.filter(
    (field) =>
      field.type === "parameterTable" &&
      fieldLooksLike(field, ["return", "returns", "output", "outputs", "返回", "输出"]),
  );
  if (!returnFields.length) return false;
  return returnFields.some((field) => hasMeaningfulValue(entry.values[field.id]));
}

function entryHasEmptyReturnRows(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const returnFields = template.fields.filter(
    (field) =>
      field.type === "parameterTable" &&
      fieldLooksLike(field, ["return", "returns", "output", "outputs", "返回", "输出"]),
  );
  return returnFields.length > 0 && returnFields.every((field) => !hasMeaningfulValue(entry.values[field.id]));
}

function entryMatchesParameterFilter(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  filter: AdvancedParameterFilter,
) {
  const rows = parameterRows(template, entry);
  const name = filter.name.trim().toLowerCase();
  if (name && !rows.some((row) => valueText(row.name).toLowerCase().includes(name))) {
    return false;
  }
  const type = filter.type.trim().toLowerCase();
  if (type && !rows.some((row) => valueText(row.type).toLowerCase().includes(type))) {
    return false;
  }
  if (filter.required === "hasRequired" && !rows.some((row) => row.required === true)) {
    return false;
  }
  if (filter.required === "noRequired" && rows.some((row) => row.required === true)) {
    return false;
  }
  if (filter.returns === "hasReturns" && !entryHasReturnRows(template, entry)) {
    return false;
  }
  if (filter.returns === "missingReturns" && !entryHasEmptyReturnRows(template, entry)) {
    return false;
  }
  const rowsWithContent = rows.filter((row) => hasMeaningfulValue(row));
  if (
    filter.description === "hasMissingDescription" &&
    !rowsWithContent.some((row) => !hasMeaningfulValue(row.description))
  ) {
    return false;
  }
  if (
    filter.description === "allDescriptionsFilled" &&
    rowsWithContent.some((row) => !hasMeaningfulValue(row.description))
  ) {
    return false;
  }
  return true;
}

function mediaFields(template: KnowledgeTemplate) {
  return template.fields.filter(
    (field) =>
      field.type === "richImage" ||
      field.type === "image" ||
      field.type === "frameSequence",
  );
}

function entryMediaStats(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const fields = mediaFields(template);
  let hasMedia = false;
  let hasMultiFrame = false;
  for (const field of fields) {
    const value = entry.values[field.id];
    if (richImageHasFrames(value)) hasMedia = true;
    if (isRecord(value) && Array.isArray(value.frames) && value.frames.length > 1) {
      hasMultiFrame = true;
    }
  }
  return { fields, hasMedia, hasMultiFrame };
}

function entryMatchesMediaFilter(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  filter: AdvancedMediaFilter,
) {
  if (filter === "any") return true;
  const stats = entryMediaStats(template, entry);
  if (filter === "hasMedia") return stats.hasMedia;
  if (filter === "missingMedia") return stats.fields.length > 0 && !stats.hasMedia;
  if (filter === "hasMultiFrame") return stats.hasMultiFrame;
  return true;
}

function dateInputTime(value: string | undefined, endOfDay = false) {
  if (!value) return undefined;
  const time = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`).getTime();
  return Number.isFinite(time) ? time : undefined;
}

function entryMatchesDateFilters(entry: KnowledgeEntry, filters: AdvancedEntryFilterState) {
  const created = new Date(entry.createdAt).getTime();
  const updated = new Date(entry.updatedAt).getTime();
  const createdFrom = dateInputTime(filters.dates.createdFrom);
  const createdTo = dateInputTime(filters.dates.createdTo, true);
  const updatedFrom = dateInputTime(filters.dates.updatedFrom);
  const updatedTo = dateInputTime(filters.dates.updatedTo, true);
  if (createdFrom !== undefined && created < createdFrom) return false;
  if (createdTo !== undefined && created > createdTo) return false;
  if (updatedFrom !== undefined && updated < updatedFrom) return false;
  if (updatedTo !== undefined && updated > updatedTo) return false;
  return true;
}

function advancedParameterFilterIsActive(filter: AdvancedParameterFilter) {
  return Boolean(
    filter.name.trim() ||
      filter.type.trim() ||
      filter.required !== "any" ||
      filter.returns !== "any" ||
      filter.description !== "any",
  );
}

function advancedFilterActiveCount(filters: AdvancedEntryFilterState) {
  let count = 0;
  if (filters.groupIds.length) count += 1;
  count += Object.values(filters.fieldFilters).filter(fieldFilterIsActive).length;
  count += Object.values(filters.completeness).filter(Boolean).length;
  if (advancedParameterFilterIsActive(filters.parameter)) count += 1;
  if (filters.media !== "any") count += 1;
  count += Object.values(filters.dates).filter(Boolean).length;
  return count;
}

function hasActiveAdvancedFilters(filters: AdvancedEntryFilterState) {
  return advancedFilterActiveCount(filters) > 0;
}

function entryMatchesAdvancedFilters({
  baseEntry,
  currentLanguage,
  filters,
  localizedEntry,
  template,
}: {
  baseEntry: KnowledgeEntry;
  currentLanguage: LanguageCode;
  filters: AdvancedEntryFilterState;
  localizedEntry: KnowledgeEntry;
  template: KnowledgeTemplate;
}) {
  if (filters.groupIds.length) {
    const groups = entryGroupIds(localizedEntry);
    const matchesGroup = filters.groupIds.some((groupId) =>
      groupId === ungroupedGroupId ? groups.length === 0 : groups.includes(groupId),
    );
    if (!matchesGroup) return false;
  }
  if (
    !Object.values(filters.fieldFilters).every((filter) =>
      entryMatchesFieldFilter(template, localizedEntry, filter),
    )
  ) {
    return false;
  }
  if (
    !entryMatchesCompletenessFilter(
      template,
      localizedEntry,
      baseEntry,
      filters.completeness,
      currentLanguage,
    )
  ) {
    return false;
  }
  if (!entryMatchesParameterFilter(template, localizedEntry, filters.parameter)) {
    return false;
  }
  if (!entryMatchesMediaFilter(template, localizedEntry, filters.media)) {
    return false;
  }
  return entryMatchesDateFilters(localizedEntry, filters);
}

function sortEntriesByAdvancedFilter(
  entries: KnowledgeEntry[],
  template: KnowledgeTemplate,
  filters: AdvancedEntryFilterState,
) {
  const direction = filters.sortDirection === "asc" ? 1 : -1;
  return entries.slice().sort((left, right) => {
    let result = 0;
    const fieldId = sortFieldId(filters.sortKey);
    if (fieldId) {
      const leftValue = left.values[fieldId];
      const rightValue = right.values[fieldId];
      const leftEmpty = sortValueIsEmpty(leftValue);
      const rightEmpty = sortValueIsEmpty(rightValue);
      if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;
      result = compareEntryFieldValues(leftValue, rightValue);
    } else if (filters.sortKey === "id") {
      result = left.id.localeCompare(right.id, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    } else if (filters.sortKey === "title") {
      result = entryTitle(template, left).localeCompare(entryTitle(template, right));
    } else if (filters.sortKey === "completeness") {
      result =
        entryCompletenessScore(template, left) -
        entryCompletenessScore(template, right);
    } else {
      const dateKey = filters.sortKey === "createdAt" ? "createdAt" : "updatedAt";
      result =
        new Date(left[dateKey]).getTime() -
        new Date(right[dateKey]).getTime();
    }
    if (result === 0) {
      result = entryTitle(template, left).localeCompare(entryTitle(template, right));
    }
    if (result === 0) {
      result = left.id.localeCompare(right.id, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    }
    return result * direction;
  });
}

function sortFieldId(sortKey: AdvancedSortKey) {
  return sortKey.startsWith("field:") ? sortKey.slice("field:".length) : "";
}

function sortKeyLabel(sortKey: AdvancedSortKey, template?: KnowledgeTemplate) {
  const fieldId = sortFieldId(sortKey);
  if (!fieldId) return sortKeyLabels[sortKey as BuiltInSortKey];
  return template?.fields.find((field) => field.id === fieldId)?.label ?? fieldId;
}

function sortValueIsEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function sortableFieldText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(sortableFieldText).join(" ");
  if (isRecord(value)) {
    return Object.keys(value)
      .sort()
      .map((key) => `${key}:${sortableFieldText(value[key])}`)
      .join(" ");
  }
  return "";
}

function compareEntryFieldValues(left: unknown, right: unknown) {
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }
  return sortableFieldText(left).localeCompare(sortableFieldText(right), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function templateTranslationHasContent(
  template: KnowledgeTemplate | KnowledgeTemplateTranslation | undefined,
) {
  if (!template) return false;
  const groupOptions =
    "groupOptions" in template ? template.groupOptions : undefined;
  return hasMeaningfulValue({
    name: template.name,
    description: template.description,
    fields: template.fields?.map((field: FieldDefinition) => ({
      label: field.label,
      placeholder: field.placeholder,
      options: field.options,
    })),
    groupOptions: groupOptions?.map((group: TemplateGroupOption) => ({
      label: group.label,
      translations: group.translations,
    })),
  });
}

function templateLanguageMayBeEmpty(
  template: KnowledgeTemplate | undefined,
  language: LanguageCode,
) {
  if (!template) return true;
  if (language === defaultLanguage) return !templateTranslationHasContent(template);
  return !templateTranslationHasContent(template.translations?.[language]);
}

function templateLanguageEmptyMap(
  template?: KnowledgeTemplate,
  draftTemplate?: KnowledgeTemplate,
  currentLanguage?: LanguageCode,
): LanguageEmptyMap {
  return Object.fromEntries(
    supportedLanguages.map((language) => [
      language.code,
      draftTemplate && currentLanguage === language.code
        ? !templateTranslationHasContent(draftTemplate)
        : templateLanguageMayBeEmpty(template, language.code),
    ]),
  ) as LanguageEmptyMap;
}

function normalizeTemplate(
  template: KnowledgeTemplate,
  legacyGroupOptionLabels: string[] = [],
): KnowledgeTemplate {
  const normalizedFields = normalizeTemplateFields(template.fields);
  const choiceConfig = normalizeChoiceConfig(
    normalizedFields,
    template.optionSets,
  );
  const titleFieldId = choiceConfig.fields.some(
    (field) => field.id === normalizeFieldId(template.titleFieldId),
  )
    ? normalizeFieldId(template.titleFieldId)
    : undefined;
  const normalizedTemplate = {
    ...template,
    titleFieldId,
    fields: choiceConfig.fields,
  };
  const exportDisabledFieldIds = normalizeExportDisabledFieldIds(
    template.exportDisabledFieldIds,
    choiceConfig.fields,
  );
  const translations = template.translations
    ? Object.fromEntries(
        Object.entries(template.translations).map(([language, translation]) => [
          language,
          normalizeTemplateTranslation(normalizedTemplate, translation),
        ]),
      )
    : undefined;
  return {
    ...template,
    color: template.color || "#0f7c80",
    description: template.description ?? "",
    titleFieldId,
    iconFieldId: normalizeFieldId(template.iconFieldId),
    descriptionFieldId: normalizeFieldId(template.descriptionFieldId),
    icon: templateIconName(template),
    fields: choiceConfig.fields,
    exportDisabledFieldIds,
    optionSets: choiceConfig.optionSets,
    groupOptions: normalizeTemplateGroups(
      template.groupOptions,
      legacyGroupOptionLabels,
    ),
    translations: translations as KnowledgeTemplate["translations"],
    markdownTemplate: generatedMarkdownTemplate(normalizedTemplate),
  };
}

function normalizeExportDisabledFieldIds(
  value: string[] | undefined,
  fields: FieldDefinition[],
) {
  const fieldIds = new Set(fields.map((field) => field.id));
  const normalized = (value ?? []).filter((fieldId) => fieldIds.has(fieldId));
  return normalized.length ? normalized : undefined;
}

function normalizeTemplateTranslation(
  baseTemplate: Pick<KnowledgeTemplate, "fields" | "titleFieldId">,
  translation: KnowledgeTemplateTranslation | undefined,
) {
  if (!translation) return translation;
  const fields = translation.fields
    ? normalizeTemplateFields(translation.fields)
    : undefined;
  return {
    ...translation,
    fields,
    markdownTemplate: generatedMarkdownTemplate({
      ...baseTemplate,
      fields: fields ?? baseTemplate.fields,
    }),
  };
}

function normalizeTemplateFields(fields: FieldDefinition[]) {
  return fields.map(normalizeField).filter((field) => !isGroupField(field));
}

function normalizeFieldId(fieldId?: string) {
  return fieldId === "category" ? "group" : fieldId;
}

function normalizeField(field: FieldDefinition): FieldDefinition {
  if (field.id === "category") {
    return {
      ...field,
      id: "group",
      label: "分组",
      type: "text",
      required: false,
      options: undefined,
      placeholder: field.placeholder || "输入分组",
    };
  }
  if (field.type === "image" || field.type === "frameSequence") {
    return {
      ...field,
      type: "richImage",
      defaultValue:
        field.defaultValue === undefined
          ? undefined
          : normalizeRichImageValue(
              field.defaultValue,
              field.type === "frameSequence" ? "sequence" : "single",
        ),
    };
  }
  if (field.type === "tileSize") {
    return {
      ...field,
      defaultValue:
        field.defaultValue === undefined
          ? undefined
          : normalizeTileSizeValue(field.defaultValue),
    };
  }
  return field;
}

function normalizeEntry(entry: KnowledgeEntry, template?: KnowledgeTemplate): KnowledgeEntry {
  const groupIds = normalizeEntryGroupIds(entry, template);
  const values = normalizeEntryValues(entry.values, template);
  const translations = entry.translations
    ? Object.fromEntries(
        Object.entries(entry.translations).map(([language, translation]) => [
          language,
          translation
            ? {
                ...translation,
                values: translation.values
                  ? normalizeEntryValues(translation.values, template, false)
                  : translation.values,
              }
            : translation,
        ]),
      )
    : undefined;
  return {
    ...entry,
    groupIds,
    values: normalizeEntryValues(values, template),
    translations: translations as KnowledgeEntry["translations"],
  };
}

function normalizeEntryValues(
  values: Record<string, unknown>,
  template?: KnowledgeTemplate,
  fillMissingStructuredValues = true,
) {
  const next: Record<string, unknown> = { ...values };
  delete next.group;
  delete next.category;
  for (const field of template?.fields ?? []) {
    if (
      field.type === "richImage" ||
      field.type === "image" ||
      field.type === "frameSequence"
    ) {
      if (!fillMissingStructuredValues && next[field.id] === undefined) continue;
      next[field.id] = normalizeRichImageValue(
        next[field.id],
        field.type === "frameSequence" ? "sequence" : "single",
      );
    }
    if (field.type === "tileSize") {
      if (!fillMissingStructuredValues && next[field.id] === undefined) continue;
      next[field.id] = normalizeTileSizeValue(next[field.id]);
    }
  }
  return next;
}

export default function App() {
  const [libraryMode, setLibraryMode] = useState<"local" | "remote">("local");
  const [libraryDir, setLibraryDir] = useState("");
  const [localLibraryDir, setLocalLibraryDir] = useState("");
  const [serverUrl, setServerUrl] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [currentUser, setCurrentUser] = useState<AuthUser>();
  const [editorName, setEditorName] = useState("");
  const [remoteUsers, setRemoteUsers] = useState<AuthUser[]>([]);
  const [syncText, setSyncText] = useState("本地资料库");
  const [syncTone, setSyncTone] = useState<"ok" | "warn">("ok");
  const [templates, setTemplates] = useState<KnowledgeTemplate[]>([]);
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedEntryId, setSelectedEntryId] = useState("");
  const [entryView, setEntryView] = useState<EntryView>("preview");
  const [exportDialogMode, setExportDialogMode] =
    useState<"entry" | "v2" | null>(null);
  const [templateMenuOpenId, setTemplateMenuOpenId] = useState("");
  const [templateMenuPosition, setTemplateMenuPosition] = useState({
    left: 0,
    top: 0,
  });
  const [templateExportDialog, setTemplateExportDialog] =
    useState<TemplateExportDialogState>(null);
  const [query, setQuery] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [selectedSecondaryGroup, setSelectedSecondaryGroup] = useState("");
  const [advancedFilterOpen, setAdvancedFilterOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState<AdvancedEntryFilterState>(
    () => defaultAdvancedFilterState(),
  );
  const [advancedFilterStates, setAdvancedFilterStates] =
    useState<AdvancedFilterStateMap>({});
  const advancedFilterStatesRef = useRef<AdvancedFilterStateMap>({});
  const [advancedFilterStatesLoaded, setAdvancedFilterStatesLoaded] = useState(false);
  const [activeFilterTemplateId, setActiveFilterTemplateId] = useState("");
  const [advancedFilterPresets, setAdvancedFilterPresets] =
    useState<AdvancedFilterPresetMap>({});
  const [advancedPresetName, setAdvancedPresetName] = useState("");
  const [draftTemplate, setDraftTemplate] = useState<KnowledgeTemplate>();
  const [templateEditorOpen, setTemplateEditorOpen] = useState(false);
  const [templateDirty, setTemplateDirty] = useState(false);
  const [savedEntries, setSavedEntries] = useState<Record<string, KnowledgeEntry>>({});
  const [dirtyEntryIds, setDirtyEntryIds] = useState<Set<string>>(() => new Set());
  const [unsavedPrompt, setUnsavedPrompt] =
    useState<{ scope: UnsavedScope } | undefined>(undefined);
  const unsavedPromptResolver = useRef<
    ((choice: UnsavedChoice) => void) | undefined
  >(undefined);
  const [deleteConfirmation, setDeleteConfirmation] =
    useState<DeleteConfirmation>();
  const deleteConfirmationResolver = useRef<
    ((confirmed: boolean) => void) | undefined
  >(undefined);
  const [status, setStatus] = useState<Status>();
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState<ProgressTask>();
  const [progressTasks, setProgressTasks] = useState<ProgressTaskMap>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("library");
  const [localBackupsOpen, setLocalBackupsOpen] = useState(false);
  const [localBackupsLoading, setLocalBackupsLoading] = useState(false);
  const [localBackupBusy, setLocalBackupBusy] = useState(false);
  const [localBackupState, setLocalBackupState] = useState<LocalBackupState>({
    backupRoot: "",
    snapshots: [],
  });
  const [navigationLinksOpen, setNavigationLinksOpen] = useState(false);
  const [navigationLinks, setNavigationLinks] =
    useState<NavigationLinksFile>(() => emptyNavigationLinks());
  const [entryNavigation, setEntryNavigation] = useState(() =>
    emptyEntryNavigationState(),
  );
  const [entryNavigationReady, setEntryNavigationReady] = useState(false);
  const [sourceUpdatesOpen, setSourceUpdatesOpen] = useState(false);
  const [sourceUpdateConfig, setSourceUpdateConfig] = useState<SourceUpdateConfig>({
    schemaVersion: 1,
    targets: [],
  });
  const [sourceUpdateRuns, setSourceUpdateRuns] = useState<SourceUpdateRun[]>([]);
  const [sourceUpdatesLoading, setSourceUpdatesLoading] = useState(false);
  const [aiProposalOpen, setAiProposalOpen] = useState(false);
  const [aiProposalReview, setAiProposalReview] = useState<AiProposalReview>();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [iconSources, setIconSources] = useState<Record<string, string>>({});
  const [entryIconSources, setEntryIconSources] = useState<Record<string, string[]>>({});
  const progressDismissTimers = useRef<Record<string, number>>({});
  const cancelledProgressTasks = useRef<Set<string>>(new Set());
  const [currentLanguage, setCurrentLanguage] =
    useState<LanguageCode>(defaultLanguage);
  const [fallbackLanguage, setFallbackLanguage] =
    useState<LanguageCode>(defaultLanguage);

  useEffect(() => {
    if (!entryNavigationReady || !libraryDir) return;
    localStorage.setItem(
      entryNavigationStorageKey(libraryDir),
      JSON.stringify(entryNavigation),
    );
  }, [entryNavigation, entryNavigationReady, libraryDir]);

  useEffect(() => {
    void (async () => {
      try {
        const settings = await getSettings();
        setCurrentLanguage(normalizeLanguage(settings.displayLanguage));
        setFallbackLanguage(normalizeLanguage(settings.fallbackLanguage));
        const nextMode = settings.libraryMode === "remote" ? "remote" : "local";
        const savedLocalDir = settings.libraryDir ?? "";
        const savedServerUrl = settings.serverUrl ?? "";
        setAdvancedFilterPresets(
          normalizeAdvancedFilterPresets(settings.advancedFilterPresets),
        );
        const savedFilterStates = normalizeAdvancedFilterStates(
          settings.advancedFilterStates,
        );
        advancedFilterStatesRef.current = savedFilterStates;
        setAdvancedFilterStates(savedFilterStates);
        setAdvancedFilterStatesLoaded(true);
        setLibraryMode(nextMode);
        setLocalLibraryDir(savedLocalDir);
        setServerUrl(savedServerUrl);
        setAuthToken(settings.authToken ?? "");
        setCurrentUser(settings.currentUser);
        setEditorName(settings.editorName?.trim() ?? "");
        configureLibraryAccess(settings);
        if (nextMode === "remote" && savedServerUrl && settings.authToken) {
          setLibraryDir(savedServerUrl);
          await refreshLibrary(savedServerUrl);
        } else if (settings.libraryDir) {
          setLibraryDir(settings.libraryDir);
          await refreshLibrary(settings.libraryDir);
          setSyncText("本地资料库");
          setSyncTone("ok");
        }
      } catch (error) {
        setStatus({ tone: "warn", text: String(error) });
        setSyncText("连接失败");
        setSyncTone("warn");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (libraryMode !== "local" || !libraryDir) {
      setSourceUpdateConfig({ schemaVersion: 1, targets: [] });
      setSourceUpdateRuns([]);
      return;
    }
    void refreshSourceUpdates(libraryDir);
  }, [libraryDir, libraryMode]);

  useEffect(() => {
    if (libraryMode !== "local" || !libraryDir) {
      setAiProposalReview(undefined);
      return;
    }
    setAiProposalReview(
      storedAiProposalReview(localStorage.getItem(aiProposalReviewStorageKey(libraryDir))),
    );
  }, [libraryDir, libraryMode]);

  useEffect(() => {
    const preventContextMenu = (event: MouseEvent) => event.preventDefault();
    document.addEventListener("contextmenu", preventContextMenu);
    return () => document.removeEventListener("contextmenu", preventContextMenu);
  }, []);

  useEffect(() => {
    if (!templateMenuOpenId) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(".type-menu-shell")
      ) {
        return;
      }
      setTemplateMenuOpenId("");
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTemplateMenuOpenId("");
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [templateMenuOpenId]);

  useEffect(() => {
    if (!sortMenuOpen) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".sort-menu-shell")) return;
      setSortMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSortMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [sortMenuOpen]);

  useEffect(() => {
    const onSyncState = (event: Event) => {
      const detail = (event as CustomEvent<{ state: string; text: string }>).detail;
      if (!detail?.text) return;
      setSyncText(detail.text);
      setSyncTone(detail.state === "synced" || detail.state === "syncing" ? "ok" : "warn");
    };
    window.addEventListener("apwiki-sync-state", onSyncState);
    return () => window.removeEventListener("apwiki-sync-state", onSyncState);
  }, []);

  const selectedBaseTemplate = useMemo(
    () =>
      templates.find((template) => template.id === selectedTemplateId) ??
      templates[0],
    [selectedTemplateId, templates],
  );

  useEffect(() => {
    const templateId = selectedBaseTemplate?.id ?? "";
    if (
      !advancedFilterStatesLoaded ||
      !templateId ||
      activeFilterTemplateId === templateId
    ) {
      return;
    }
    restoreAdvancedFiltersForTemplate(templateId);
  }, [
    activeFilterTemplateId,
    advancedFilterStatesLoaded,
    selectedBaseTemplate?.id,
  ]);

  useEffect(() => {
    const templateId = selectedBaseTemplate?.id ?? "";
    if (
      !advancedFilterStatesLoaded ||
      !templateId ||
      activeFilterTemplateId !== templateId
    ) {
      return;
    }
    const nextFilters = cloneAdvancedFilters(advancedFilters);
    if (
      JSON.stringify(advancedFilterStatesRef.current[templateId]) ===
      JSON.stringify(nextFilters)
    ) {
      return;
    }
    const nextStates = {
      ...advancedFilterStatesRef.current,
      [templateId]: nextFilters,
    };
    advancedFilterStatesRef.current = nextStates;
    setAdvancedFilterStates(nextStates);
    const timer = window.setTimeout(() => {
      void persistSettings({ advancedFilterStates: nextStates }).catch((error) =>
        setStatus({ tone: "warn", text: `筛选状态保存失败：${String(error)}` }),
      );
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    activeFilterTemplateId,
    advancedFilterStatesLoaded,
    advancedFilters,
    selectedBaseTemplate?.id,
  ]);

  const pendingSourceUpdateCount = useMemo(
    () =>
      sourceUpdateRuns.reduce(
        (count, run) => {
          if (run.status === "superseded" || run.status === "abandoned") return count;
          return (
            count +
            (run.status === "baseline-pending" ? 1 : 0) +
            run.proposals.filter((proposal) => proposal.status === "pending").length
          );
        },
        0,
      ),
    [sourceUpdateRuns],
  );

  const pendingAiProposalCount = useMemo(
    () => aiProposalReview?.items.filter((item) => item.status === "pending").length ?? 0,
    [aiProposalReview],
  );

  const selectedTemplate = useMemo(
    () =>
      selectedBaseTemplate
        ? localizeTemplate(selectedBaseTemplate, currentLanguage, fallbackLanguage)
        : undefined,
    [currentLanguage, fallbackLanguage, selectedBaseTemplate],
  );

  const localizedEntries = useMemo(
    () => {
      const templateById = new Map(
        templates.map((template) => [template.id, template]),
      );
      return entries.map((entry) =>
        localizeEntry(
          entry,
          currentLanguage,
          fallbackLanguage,
          templateById.get(entry.templateId),
        ),
      );
    },
    [currentLanguage, entries, fallbackLanguage, templates],
  );

  const iconAssetPreloadPlan = useMemo(
    () => {
      const localizedTemplateById = new Map(
        templates.map((template) => [
          template.id,
          localizeTemplate(template, currentLanguage, fallbackLanguage),
        ]),
      );
      return buildIconAssetPreloadPlan({
        templateIcons: templates.flatMap((template) =>
          template.iconImage
            ? [{ templateId: template.id, path: template.iconImage }]
            : [],
        ),
        entryIcons: localizedEntries.flatMap((entry) => {
          const template = localizedTemplateById.get(entry.templateId);
          if (!template) return [];
          return entryIconRichImage(template, entry).frames.map(
            (path, frameIndex) => ({ entryId: entry.id, frameIndex, path }),
          );
        }),
      });
    },
    [currentLanguage, fallbackLanguage, localizedEntries, templates],
  );

  const selectedBaseEntry = useMemo(
    () => entries.find((entry) => entry.id === selectedEntryId),
    [entries, selectedEntryId],
  );

  const selectedEntry = useMemo(
    () => localizedEntries.find((entry) => entry.id === selectedEntryId),
    [localizedEntries, selectedEntryId],
  );

  const navigationTabViews = useMemo(
    () =>
      entryNavigation.tabs.map((tab) => {
        const entry = localizedEntries.find(
          (item) =>
            item.templateId === tab.location.templateId &&
            item.id === tab.location.entryId,
        );
        const template = templates.find(
          (item) => item.id === tab.location.templateId,
        );
        const visibleTemplate = template
          ? localizeTemplate(template, currentLanguage, fallbackLanguage)
          : undefined;
        return {
          id: tab.id,
          label:
            entry && visibleTemplate
              ? entryTitle(visibleTemplate, entry)
              : entry?.title ?? tab.location.entryId,
        };
      }),
    [currentLanguage, entryNavigation.tabs, fallbackLanguage, localizedEntries, templates],
  );

  const navigationHistoryViews = useMemo(
    () =>
      entryNavigation.history.map((visit) => {
        const entry = localizedEntries.find(
          (item) =>
            item.templateId === visit.location.templateId &&
            item.id === visit.location.entryId,
        );
        const template = templates.find(
          (item) => item.id === visit.location.templateId,
        );
        const visibleTemplate = template
          ? localizeTemplate(template, currentLanguage, fallbackLanguage)
          : undefined;
        return {
          ...visit,
          label:
            entry && visibleTemplate
              ? entryTitle(visibleTemplate, entry)
              : entry?.title ?? visit.location.entryId,
          templateLabel: visibleTemplate?.name ?? visit.location.templateId,
        };
      }),
    [currentLanguage, entryNavigation.history, fallbackLanguage, localizedEntries, templates],
  );

  const baseEntryById = useMemo(
    () => new Map(entries.map((entry) => [entry.id, entry])),
    [entries],
  );

  const templateEntries = useMemo(
    () =>
      selectedTemplate
        ? localizedEntries.filter((entry) => entry.templateId === selectedTemplate.id)
        : [],
    [localizedEntries, selectedTemplate],
  );

  const templateExportBaseTemplate = useMemo(
    () =>
      templateExportDialog
        ? templates.find((template) => template.id === templateExportDialog.templateId)
        : undefined,
    [templateExportDialog, templates],
  );

  const templateExportEntries = useMemo(
    () =>
      templateExportBaseTemplate
        ? entries.filter((entry) => entry.templateId === templateExportBaseTemplate.id)
        : [],
    [entries, templateExportBaseTemplate],
  );

  const filteredEntries = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!selectedTemplate) return [];
    const primaryGrouped = selectedGroup
      ? templateEntries.filter((entry) =>
          entryMatchesPrimaryGroup(entry, selectedTemplate, selectedGroup),
        )
      : templateEntries;
    const grouped = selectedSecondaryGroup
      ? primaryGrouped.filter((entry) => entryGroupIds(entry).includes(selectedSecondaryGroup))
      : primaryGrouped;
    const advancedFiltered = keyword
      ? grouped.filter((entry) => {
          const title = entryTitle(selectedTemplate, entry).toLowerCase();
          const values = JSON.stringify(entry.values).toLowerCase();
          const groupsText = entryGroupsText(
            selectedTemplate,
            entry,
            currentLanguage,
            fallbackLanguage,
          ).toLowerCase();
          return title.includes(keyword) || values.includes(keyword) || groupsText.includes(keyword);
        })
      : grouped;
    return sortEntriesByAdvancedFilter(
      advancedFiltered.filter((entry) =>
        entryMatchesAdvancedFilters({
          baseEntry: baseEntryById.get(entry.id) ?? entry,
          currentLanguage,
          filters: advancedFilters,
          localizedEntry: entry,
          template: selectedTemplate,
        }),
      ),
      selectedTemplate,
      advancedFilters,
    );
  }, [
    advancedFilters,
    baseEntryById,
    currentLanguage,
    fallbackLanguage,
    query,
    selectedGroup,
    selectedSecondaryGroup,
    selectedTemplate,
    templateEntries,
  ]);

  const groupRows = useMemo(() => {
    if (!selectedTemplate) return [];
    const primaryOptions = groupOptionsAtLevel(selectedTemplate, 1);
    const secondaryOptions = groupOptionsAtLevel(selectedTemplate, 2);
    const primaryRows = primaryOptions.map((group) => ({
      id: group.id,
      label: groupOptionLabel(group, currentLanguage, fallbackLanguage),
      level: 1 as const,
      count: templateEntries.filter((entry) => entryGroupIds(entry).includes(group.id)).length,
    }));
    const ungroupedEntries = templateEntries.filter(
      (entry) => !entryHasGroupAtLevel(selectedTemplate, entry, 1),
    );
    primaryRows.push({
      id: ungroupedGroupId,
      label: "未分组",
      level: 1,
      count: ungroupedEntries.length,
    });
    if (!selectedGroup) return primaryRows;
    const primaryEntries =
      selectedGroup === ungroupedGroupId
        ? ungroupedEntries
        : templateEntries.filter((entry) => entryGroupIds(entry).includes(selectedGroup));
    const configuredSecondaryIds = new Set(
      secondaryGroupOptionsForPrimary(
        selectedTemplate,
        selectedGroup === ungroupedGroupId ? "" : selectedGroup,
      ).map((group) => group.id),
    );
    const secondaryRows = secondaryOptions
      .filter(
        (group) => {
          const hasExplicitParents = (group.parentIds ?? []).length > 0;
          return (
            configuredSecondaryIds.has(group.id) ||
            (!hasExplicitParents &&
              primaryEntries.some((entry) => entryGroupIds(entry).includes(group.id)))
          );
        },
      )
      .map((group) => ({
        id: group.id,
        label: groupOptionLabel(group, currentLanguage, fallbackLanguage),
        level: 2 as const,
        count: primaryEntries.filter((entry) => entryGroupIds(entry).includes(group.id)).length,
      }));
    return [...primaryRows, ...secondaryRows];
  }, [currentLanguage, fallbackLanguage, selectedGroup, selectedTemplate, templateEntries]);

  const primaryGroupRows = groupRows.filter((group) => group.level === 1);
  const secondaryGroupRows = groupRows.filter((group) => group.level === 2);

  const selectedGroupLabel = useMemo(
    () =>
      [
        primaryGroupRows.find((group) => group.id === selectedGroup)?.label,
        secondaryGroupRows.find((group) => group.id === selectedSecondaryGroup)?.label,
      ]
        .filter(Boolean)
        .join(" / "),
    [primaryGroupRows, secondaryGroupRows, selectedGroup, selectedSecondaryGroup],
  );

  const selectedTemplatePresetList = useMemo(
    () => (selectedTemplate ? advancedFilterPresets[selectedTemplate.id] ?? [] : []),
    [advancedFilterPresets, selectedTemplate],
  );

  const advancedFilterCount = useMemo(
    () => advancedFilterActiveCount(advancedFilters),
    [advancedFilters],
  );

  const previewMarkdown = useMemo(() => {
    if (!selectedTemplate || !selectedEntry) return "";
    return renderMarkdownTemplate(
      selectedTemplate,
      selectedEntry,
      currentLanguage,
      fallbackLanguage,
    );
  }, [currentLanguage, fallbackLanguage, selectedEntry, selectedTemplate]);

  const selectedEntryDirty = Boolean(
    selectedBaseEntry && dirtyEntryIds.has(selectedBaseEntry.id),
  );
  const hasUnsavedChanges = templateDirty || dirtyEntryIds.size > 0;

  const selectedEntryLanguageEmpty = useMemo(
    () => entryLanguageEmptyMap(selectedBaseEntry),
    [selectedBaseEntry],
  );

  const selectedTemplateLanguageEmpty = useMemo(
    () =>
      templateLanguageEmptyMap(
        selectedBaseTemplate,
        templateEditorOpen ? draftTemplate : undefined,
        currentLanguage,
      ),
    [currentLanguage, draftTemplate, selectedBaseTemplate, templateEditorOpen],
  );

  const updateProgressTask = useCallback((task: ProgressTask) => {
    window.clearTimeout(progressDismissTimers.current[task.id]);
    setProgressTasks((current) => ({ ...current, [task.id]: task }));
    if (task.done && !task.failed) {
      progressDismissTimers.current[task.id] = window.setTimeout(() => {
        setProgressTasks((current) => {
          const next = { ...current };
          delete next[task.id];
          return next;
        });
        delete progressDismissTimers.current[task.id];
      }, progressDismissDelay);
    }
  }, []);

  const dismissProgressTask = useCallback((taskId: string) => {
    window.clearTimeout(progressDismissTimers.current[taskId]);
    setProgressTasks((current) => {
      const next = { ...current };
      delete next[taskId];
      return next;
    });
    delete progressDismissTimers.current[taskId];
  }, []);

  const cancelProgressTask = useCallback((taskId: string) => {
    cancelledProgressTasks.current.add(taskId);
    if (taskId.startsWith("wiki-v2-")) {
      void cancelWikiV2Export(taskId);
    }
    setProgressTasks((current) => {
      const task = current[taskId];
      if (!task || task.done || task.failed) return current;
      return {
        ...current,
        [taskId]: {
          ...task,
          cancellable: false,
          message: "正在取消，将在当前条目完成后停止",
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  useEffect(
    () => () => {
      for (const timer of Object.values(progressDismissTimers.current)) {
        window.clearTimeout(timer);
      }
    },
    [],
  );

  useEffect(() => {
    if (selectedTemplate) setDraftTemplate(cloneTemplate(selectedTemplate));
    setSelectedGroup("");
    setSelectedSecondaryGroup("");
  }, [selectedTemplate]);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventUnload);
    return () => window.removeEventListener("beforeunload", preventUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (selectedGroup && !primaryGroupRows.some((group) => group.id === selectedGroup)) {
      setSelectedGroup("");
      setSelectedSecondaryGroup("");
    }
    if (
      selectedSecondaryGroup &&
      !secondaryGroupRows.some((group) => group.id === selectedSecondaryGroup)
    ) {
      setSelectedSecondaryGroup("");
    }
  }, [primaryGroupRows, secondaryGroupRows, selectedGroup, selectedSecondaryGroup]);

  useEffect(() => {
    if (!libraryDir || templates.length === 0) {
      setIconSources({});
      setEntryIconSources({});
      return;
    }

    let cancelled = false;
    const taskId = `asset-preload-${Date.now().toString(36)}`;
    const nextTemplateIcons: Record<string, string> = {};
    const nextEntryIcons: Record<string, string[]> = {};
    type AssetJob =
      | { kind: "template"; templateId: string; path: string }
      | { kind: "entry"; entryId: string; frameIndex: number; path: string };
    const jobs: AssetJob[] = [];
    for (const asset of iconAssetPreloadPlan.templateIcons) {
      if (/^(data:|blob:|https?:)/.test(asset.path)) {
        nextTemplateIcons[asset.templateId] = asset.path;
      } else {
        jobs.push({
          kind: "template",
          templateId: asset.templateId,
          path: asset.path,
        });
      }
    }
    for (const asset of iconAssetPreloadPlan.entryIcons) {
      if (/^(data:|blob:|https?:)/.test(asset.path)) {
        const frames = nextEntryIcons[asset.entryId] ?? [];
        frames[asset.frameIndex] = asset.path;
        nextEntryIcons[asset.entryId] = frames;
      } else {
        jobs.push({
          kind: "entry",
          entryId: asset.entryId,
          frameIndex: asset.frameIndex,
          path: asset.path,
        });
      }
    }
    setIconSources(nextTemplateIcons);
    setEntryIconSources(nextEntryIcons);
    if (!jobs.length) {
      return () => {
        cancelled = true;
      };
    }

    let completed = 0;
    updateProgressTask(
      makeLocalProgressTask(
        taskId,
        "加载图片",
        "读取图片",
        0,
        jobs.length,
        `正在加载图片 0/${jobs.length}`,
      ),
    );
    void (async () => {
      try {
        await runWithConcurrency(
          jobs,
          backgroundAssetConcurrency,
          async (job) => {
            let source = "";
            try {
              source =
                job.kind === "template"
                  ? await loadTemplateIcon(libraryDir, job.path)
                  : await loadLibraryAsset(libraryDir, job.path);
            } catch {
              source = "";
            }
            if (!cancelled && source) {
              if (job.kind === "template") {
                setIconSources((current) => ({
                  ...current,
                  [job.templateId]: source,
                }));
              } else {
                setEntryIconSources((current) => {
                  const frames = [...(current[job.entryId] ?? [])];
                  frames[job.frameIndex] = source;
                  return { ...current, [job.entryId]: frames };
                });
              }
            }
            completed += 1;
            if (!cancelled) {
              updateProgressTask(
                makeLocalProgressTask(
                  taskId,
                  "加载图片",
                  "读取图片",
                  completed,
                  jobs.length,
                  `正在加载图片 ${completed}/${jobs.length}`,
                ),
              );
            }
          },
        );
        if (!cancelled) {
          updateProgressTask(
            makeLocalProgressTask(
              taskId,
              "加载图片",
              "完成加载",
              jobs.length,
              jobs.length,
              "图片加载完成",
              true,
            ),
          );
        }
      } catch (error) {
        if (!cancelled) {
          updateProgressTask(
            makeLocalProgressTask(
              taskId,
              "加载图片",
              "加载失败",
              completed,
              jobs.length,
              String(error),
              false,
              true,
            ),
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      dismissProgressTask(taskId);
    };
  }, [
    dismissProgressTask,
    iconAssetPreloadPlan.revision,
    libraryDir,
    updateProgressTask,
  ]);

  async function refreshLibrary(dir: string) {
    setLoading(true);
    setEntryNavigationReady(false);
    if (libraryMode === "remote") {
      setSyncText("正在同步");
      setSyncTone("ok");
    }
    setLoadingProgress(
      makeLocalProgressTask(
        "library-load",
        "加载资料库",
        "准备资料库",
        0,
        1,
        "正在准备资料库",
      ),
    );
    clearLibraryAssetCache(dir);
    let succeeded = false;
    try {
      const state = await loadLibraryWithProgress(dir, setLoadingProgress);
      const legacyGroups = legacyGroupLabelsByTemplate(state.entries);
      let nextTemplates: KnowledgeTemplate[] =
        state.templates.map((template) =>
          normalizeTemplate(template, legacyGroups.get(template.id) ?? []),
        );
      if (!state.initialized && nextTemplates.length === 0) {
        const seeded = defaultTemplates.map((template) => ({
          ...cloneTemplate(template),
          icon: templateIconName(template),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        })).map((template) => normalizeTemplate(template));
        for (const template of seeded) {
          await saveTemplate(dir, template);
        }
        nextTemplates = seeded;
      }
      const templateById = new Map(
        nextTemplates.map((template) => [template.id, template]),
      );
      const nextEntries = state.entries
        .map((entry) => normalizeEntry(entry, templateById.get(entry.templateId)))
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        );
      setNavigationLinks(normalizeNavigationLinks(state.navigationLinks));
      setTemplates(nextTemplates);
      setEntries(nextEntries);
      setSavedEntries(entriesById(nextEntries));
      setDirtyEntryIds(new Set());
      setTemplateDirty(false);
      const validLocations = new Set(
        nextEntries.map((entry) => `${entry.templateId}\0${entry.id}`),
      );
      let nextNavigation = pruneEntryNavigationState(
        storedEntryNavigation(dir),
        (location) =>
          validLocations.has(`${location.templateId}\0${location.entryId}`),
      );
      const firstTemplate = nextTemplates[0];
      const firstEntry = nextEntries.find(
        (entry) => entry.templateId === firstTemplate?.id,
      );
      if (!activeEntryLocation(nextNavigation) && firstEntry) {
        nextNavigation = openEntryNavigationTab(
          nextNavigation,
          { templateId: firstEntry.templateId, entryId: firstEntry.id },
          makeId("tab"),
          Date.now(),
        );
      }
      const restoredLocation = activeEntryLocation(nextNavigation);
      setEntryNavigation(nextNavigation);
      setSelectedTemplateId(restoredLocation?.templateId ?? firstTemplate?.id ?? "");
      setSelectedEntryId(restoredLocation?.entryId ?? "");
      setEntryNavigationReady(true);
      setEntryView("preview");
      succeeded = true;
    } catch (error) {
      setStatus({ tone: "warn", text: String(error) });
      if (libraryMode === "remote") {
        setSyncText("同步失败");
        setSyncTone("warn");
      }
      throw error;
    } finally {
      setLoading(false);
    }
  }

  async function refreshSourceUpdates(dir = libraryDir) {
    if (!dir || libraryMode !== "local") {
      setSourceUpdateRuns([]);
      return;
    }
    setSourceUpdatesLoading(true);
    try {
      const [config, runs] = await Promise.all([
        loadSourceUpdateConfig(dir),
        loadSourceUpdateRuns(dir),
      ]);
      setSourceUpdateConfig(config);
      setSourceUpdateRuns(runs);
    } catch (error) {
      setStatus({ tone: "warn", text: String(error) });
    } finally {
      setSourceUpdatesLoading(false);
    }
  }

  async function refreshLocalBackups(dir = libraryDir) {
    if (!dir || libraryMode !== "local") {
      setLocalBackupState({ backupRoot: "", snapshots: [] });
      return false;
    }
    setLocalBackupsLoading(true);
    try {
      setLocalBackupState(await listLocalBackups(dir));
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: `读取本地备份失败：${String(error)}` });
      return false;
    } finally {
      setLocalBackupsLoading(false);
    }
  }

  async function handleCreateLocalBackup(label: string) {
    if (!libraryDir || libraryMode !== "local") return false;
    setLocalBackupBusy(true);
    try {
      const snapshot = await createLocalBackup(
        libraryDir,
        label,
        updateProgressTask,
      );
      setLocalBackupState(await listLocalBackups(libraryDir));
      setStatus({ tone: "ok", text: `本地版本已保存：${snapshot.label}` });
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: `保存本地版本失败：${String(error)}` });
      return false;
    } finally {
      setLocalBackupBusy(false);
    }
  }

  async function handleRestoreLocalBackup(snapshot: LocalBackupSnapshot) {
    if (!libraryDir || libraryMode !== "local") return false;
    setLocalBackupBusy(true);
    try {
      const result = await restoreLocalBackup(
        libraryDir,
        snapshot.id,
        updateProgressTask,
      );
      clearLibraryAssetCache(libraryDir);
      await refreshLibrary(libraryDir);
      await refreshSourceUpdates(libraryDir);
      setLocalBackupState(await listLocalBackups(libraryDir));
      setStatus({
        tone: result.cleanupWarning ? "warn" : "ok",
        text: result.cleanupWarning
          ? `已回退到“${result.restoredSnapshot.label}”。${result.cleanupWarning}`
          : `已回退到“${result.restoredSnapshot.label}”，并保存了回退前应急版本。`,
      });
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: `回退失败，当前资料库未替换：${String(error)}` });
      return false;
    } finally {
      setLocalBackupBusy(false);
    }
  }

  async function handleDeleteLocalBackup(snapshot: LocalBackupSnapshot) {
    if (!libraryDir || libraryMode !== "local") return false;
    setLocalBackupBusy(true);
    try {
      setLocalBackupState(await deleteLocalBackup(libraryDir, snapshot.id));
      setStatus({ tone: "ok", text: `已删除本地版本：${snapshot.label}` });
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: `删除本地版本失败：${String(error)}` });
      return false;
    } finally {
      setLocalBackupBusy(false);
    }
  }

  function replaceSourceUpdateRun(run: SourceUpdateRun) {
    setSourceUpdateRuns((current) =>
      [run, ...current.filter((item) => item.id !== run.id)].sort((left, right) =>
        right.createdAt.localeCompare(left.createdAt),
      ),
    );
  }

  async function handleAcceptSourceUpdateBaseline(runId: string) {
    if (!libraryDir) return;
    const run = await acceptSourceUpdateBaseline(libraryDir, runId);
    replaceSourceUpdateRun(run);
    setStatus({ tone: "ok", text: "Unity 源基线已确认。" });
  }

  async function handleSaveSourceUpdateRun(run: SourceUpdateRun) {
    if (!libraryDir) return;
    replaceSourceUpdateRun(await saveSourceUpdateRun(libraryDir, run));
    setStatus({ tone: "ok", text: "AI 更新方案草稿已保存。" });
  }

  async function handleSaveSourceUpdateConfig(config: SourceUpdateConfig) {
    if (!libraryDir) return;
    setSourceUpdateConfig(await saveSourceUpdateConfig(libraryDir, config));
    await refreshSourceUpdates(libraryDir);
    setStatus({ tone: "ok", text: "源更新扫描范围已保存。" });
  }

  async function handleResolveSourceUpdate(
    runId: string,
    proposalId: string,
    action: "apply" | "ignore",
    entry?: KnowledgeEntry,
  ) {
    if (!libraryDir) return;
    const sourceProposal = sourceUpdateRuns
      .find((run) => run.id === runId)
      ?.proposals.find((proposal) => proposal.id === proposalId);
    if (
      action === "apply" &&
      sourceProposal?.changeType === "removed" &&
      !(await askDeleteConfirmation({
        kind: "entry",
        name: sourceProposal.currentEntry?.title || sourceProposal.title,
      }))
    ) {
      return;
    }
    let nextEntry = entry;
    if (action === "apply" && sourceProposal?.changeType !== "moved") {
      const updatedBy = requireEditorName();
      if (!updatedBy) return;
      if (nextEntry) nextEntry = { ...nextEntry, updatedBy };
    }
    const run = await resolveSourceUpdateProposal(
      libraryDir,
      runId,
      proposalId,
      action,
      nextEntry,
    );
    replaceSourceUpdateRun(run);
    const proposal = run.proposals.find((item) => item.id === proposalId);
    if (action === "apply") {
      if (proposal?.changeType === "removed" && proposal.currentEntry) {
        setEntries((current) =>
          current.filter((item) => item.id !== proposal.currentEntry?.id),
        );
        setSavedEntries((current) => {
          const next = { ...current };
          delete next[proposal.currentEntry!.id];
          return next;
        });
      } else if (proposal?.proposedEntry) {
        const nextEntry = normalizeEntry(
          proposal.proposedEntry,
          templates.find((template) => template.id === proposal.proposedEntry?.templateId),
        );
        setEntries((current) => {
          const exists = current.some((item) => item.id === nextEntry.id);
          return exists
            ? current.map((item) => (item.id === nextEntry.id ? nextEntry : item))
            : [nextEntry, ...current];
        });
        setSavedEntries((current) => ({ ...current, [nextEntry.id]: cloneEntry(nextEntry) }));
      }
    }
    setStatus({
      tone: "ok",
      text:
        action === "apply"
          ? proposal?.changeType === "moved"
            ? "源目录移动已接受，Wiki 条目内容未改动。"
            : "更新方案已应用到本地资料库。"
          : "更新方案已忽略。",
    });
    return run;
  }

  async function handleResolveSourceUpdateRunBatch(
    runId: string,
    action: "apply-ready" | "abandon" | "ignore-all",
  ) {
    if (!libraryDir) return;
    const sourceRun = sourceUpdateRuns.find((run) => run.id === runId);
    const applicable = sourceRun?.proposals.filter(
      (proposal) =>
        proposal.status === "pending" &&
        proposal.aiStatus === "ready" &&
        (["removed", "moved"].includes(proposal.changeType) || proposal.proposedEntry),
    ) ?? [];
    let updatedBy: string | undefined;
    if (
      action === "apply-ready" &&
      applicable.some((proposal) => !["removed", "moved"].includes(proposal.changeType))
    ) {
      updatedBy = requireEditorName();
      if (!updatedBy) return;
    }
    if (action === "apply-ready" && window.__TAURI_INTERNALS__) {
      await createLocalBackup(
        libraryDir,
        `应用源更新前：${runId}`,
        updateProgressTask,
      );
      setLocalBackupState(await listLocalBackups(libraryDir));
    }
    const run = await resolveSourceUpdateRunBatch(
      libraryDir,
      runId,
      action,
      updatedBy,
    );
    replaceSourceUpdateRun(run);
    if (action === "apply-ready") {
      clearLibraryAssetCache(libraryDir);
      await refreshLibrary(libraryDir);
    }
    const remaining = run.proposals.filter((proposal) => proposal.status === "pending").length;
    setStatus({
      tone: "ok",
      text:
        action === "apply-ready"
          ? remaining
            ? `已应用 ${applicable.length} 个已就绪更新，另有 ${remaining} 个项目仍需审核。`
            : `已应用全部 ${applicable.length} 个源更新。`
          : action === "abandon"
          ? "本批源更新已放弃，下次扫描会重新比对。"
          : "本批源更新已全部忽略，后续扫描不会重复出现。",
    });
    return run;
  }

  function persistAiProposalReviewState(next?: AiProposalReview) {
    setAiProposalReview(next);
    if (!libraryDir || libraryMode !== "local") return;
    const key = aiProposalReviewStorageKey(libraryDir);
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  }

  async function handleImportAiProposal() {
    if (!libraryDir || libraryMode !== "local") return;
    const file = await chooseAiProposalFile();
    if (!file) return;
    const raw = JSON.parse(file.text) as unknown;
    const review = parseAiProposalReview(
      raw,
      file.fileName,
      templates,
      entries,
      navigationLinks,
    );
    review.sourcePath = "sourcePath" in file ? file.sourcePath : undefined;
    persistAiProposalReviewState(review);
    setAiProposalOpen(true);
    setStatus({
      tone: "ok",
      text: `已导入 AI 提案：${review.items.length} 个审核项目。`,
    });
  }

  function updateAiProposalItemStatus(
    review: AiProposalReview,
    itemId: string,
    status: AiProposalReviewItem["status"],
  ) {
    return {
      ...review,
      items: review.items.map((item) =>
        item.id === itemId ? { ...item, status } : item,
      ),
    };
  }

  function assertAiProposalDependencies(
    review: AiProposalReview,
    item: AiProposalReviewItem,
    additionalEntryIds: Iterable<string> = [],
  ) {
    if (item.kind === "entry" && item.proposedEntry) {
      const templateItem = review.items.find(
        (candidate) =>
          candidate.kind === "template" &&
          candidate.targetId === item.proposedEntry?.templateId,
      );
      if (templateItem && templateItem.status !== "applied") {
        throw new Error("请先应用这个条目依赖的知识类型提案。");
      }
    }
    if (item.kind === "navigation") {
      const missing = missingAiProposalNavigationTargets(
        item,
        entries,
        additionalEntryIds,
      );
      if (missing.length) {
        throw new Error(`请先应用导航目标条目：${missing.join("、")}`);
      }
    }
  }

  async function applyAiProposalItem(
    review: AiProposalReview,
    item: AiProposalReviewItem,
    updatedBy: string,
  ) {
    const resolvedAt = nowIso();
    if (item.proposedTemplate) {
      await saveTemplate(libraryDir, {
        ...item.proposedTemplate,
        updatedAt: resolvedAt,
      });
      return;
    }
    if (item.proposedEntry) {
      const assets = review.assets.filter(
        (asset) => asset.entryId === item.proposedEntry?.id,
      );
      if (assets.length) {
        if (!review.sourcePath) {
          throw new Error("AI 提案附件缺少原始 proposal.json 路径，请重新导入提案。");
        }
        await importAiProposalAssets(
          libraryDir,
          review.sourcePath,
          assets,
        );
      }
      await saveEntry(libraryDir, {
        ...item.proposedEntry,
        updatedAt: resolvedAt,
        updatedBy,
      });
      return;
    }
    if (item.proposedNavigation) {
      await saveNavigationLinks(libraryDir, item.proposedNavigation);
      return;
    }
    throw new Error("AI 提案项目没有可应用的内容。");
  }

  async function handleResolveAiProposal(
    itemId: string,
    action: "apply" | "ignore",
  ) {
    if (!aiProposalReview || !libraryDir) return;
    const item = aiProposalReview.items.find((candidate) => candidate.id === itemId);
    if (!item || item.status !== "pending") return;
    if (action === "ignore") {
      persistAiProposalReviewState(
        updateAiProposalItemStatus(aiProposalReview, item.id, "ignored"),
      );
      setStatus({ tone: "ok", text: "AI 提案项目已忽略。" });
      return;
    }
    const conflict = aiProposalItemConflict(item, templates, entries, navigationLinks);
    if (conflict) throw new Error(conflict);
    const updatedBy = item.kind === "entry" ? requireEditorName() : editorName.trim();
    if (item.kind === "entry" && !updatedBy) return;
    const appliedEntryIds = aiProposalReview.items
      .filter((candidate) => candidate.kind === "entry" && candidate.status === "applied")
      .map((candidate) => candidate.targetId);
    assertAiProposalDependencies(aiProposalReview, item, appliedEntryIds);
    await applyAiProposalItem(aiProposalReview, item, updatedBy);
    persistAiProposalReviewState(
      updateAiProposalItemStatus(aiProposalReview, item.id, "applied"),
    );
    await refreshLibrary(libraryDir);
    setStatus({ tone: "ok", text: "AI 提案项目已应用到本地资料库。" });
  }

  async function handleApplyAllAiProposals() {
    if (!aiProposalReview || !libraryDir) return;
    const pending = aiProposalReview.items.filter((item) => item.status === "pending");
    if (!pending.length) return;
    const updatedBy = pending.some((item) => item.kind === "entry")
      ? requireEditorName()
      : editorName.trim();
    if (pending.some((item) => item.kind === "entry") && !updatedBy) return;

    if (window.__TAURI_INTERNALS__) {
      await createLocalBackup(
        libraryDir,
        `应用 AI 提案前：${aiProposalReview.sourceName}`,
        updateProgressTask,
      );
      setLocalBackupState(await listLocalBackups(libraryDir));
    }

    let working = aiProposalReview;
    const appliedEntryIds = new Set(
      working.items
        .filter((item) => item.kind === "entry" && item.status === "applied")
        .map((item) => item.targetId),
    );
    try {
      for (const item of pending) {
        const conflict = aiProposalItemConflict(item, templates, entries, navigationLinks);
        if (conflict) throw new Error(`${item.title}：${conflict}`);
        assertAiProposalDependencies(working, item, appliedEntryIds);
        await applyAiProposalItem(working, item, updatedBy);
        if (item.kind === "entry") appliedEntryIds.add(item.targetId);
        working = updateAiProposalItemStatus(working, item.id, "applied");
      }
    } catch (error) {
      persistAiProposalReviewState(working);
      await refreshLibrary(libraryDir);
      throw error;
    }
    persistAiProposalReviewState(working);
    await refreshLibrary(libraryDir);
    setStatus({
      tone: "ok",
      text: `已应用 ${pending.length} 个 AI 提案项目。`,
    });
  }

  function handleClearAiProposal() {
    persistAiProposalReviewState(undefined);
    setStatus({ tone: "ok", text: "AI 提案审核记录已清除。" });
  }

  function openSettings(tab: SettingsTab = "library") {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }

  async function persistSettings(patch: Partial<{
    libraryMode: "local" | "remote";
    libraryDir: string;
    serverUrl: string;
    authToken: string;
    currentUser: AuthUser | undefined;
    displayLanguage: LanguageCode;
    fallbackLanguage: LanguageCode;
    editorName: string;
    advancedFilterPresets: AdvancedFilterPresetMap;
    advancedFilterStates: AdvancedFilterStateMap;
  }>) {
    const nextSettings = {
      libraryMode,
      libraryDir: localLibraryDir,
      serverUrl,
      authToken,
      currentUser,
      displayLanguage: currentLanguage,
      fallbackLanguage,
      editorName,
      advancedFilterPresets,
      advancedFilterStates,
      ...patch,
    };
    configureLibraryAccess(nextSettings);
    await saveSettings(nextSettings);
  }

  async function handleSaveEditorName(value: string) {
    const nextName = value.trim();
    await persistSettings({ editorName: nextName });
    setEditorName(nextName);
    setStatus({
      tone: nextName ? "ok" : "warn",
      text: nextName
        ? `人员名称已保存：${nextName}`
        : "人员名称已清空，填写后才能保存条目。",
    });
  }

  function requireEditorName() {
    const name = editorName.trim();
    if (name) return name;
    setStatus({ tone: "warn", text: "请先在设置中填写人员名称，再保存条目。" });
    openSettings("library");
    return "";
  }

  function askUnsavedChoice(scope: UnsavedScope) {
    setUnsavedPrompt({ scope });
    return new Promise<UnsavedChoice>((resolve) => {
      unsavedPromptResolver.current = resolve;
    });
  }

  function resolveUnsavedPrompt(choice: UnsavedChoice) {
    unsavedPromptResolver.current?.(choice);
    unsavedPromptResolver.current = undefined;
    setUnsavedPrompt(undefined);
  }

  function askDeleteConfirmation(prompt: DeleteConfirmation) {
    setDeleteConfirmation(prompt);
    return new Promise<boolean>((resolve) => {
      deleteConfirmationResolver.current = resolve;
    });
  }

  function resolveDeleteConfirmation(confirmed: boolean) {
    deleteConfirmationResolver.current?.(confirmed);
    deleteConfirmationResolver.current = undefined;
    setDeleteConfirmation(undefined);
  }

  function markEntryDirty(entryId: string) {
    setDirtyEntryIds((current) => new Set(current).add(entryId));
  }

  function clearEntryDirty(entryId: string) {
    setDirtyEntryIds((current) => {
      const next = new Set(current);
      next.delete(entryId);
      return next;
    });
  }

  function discardEntryChanges(entryId: string) {
    const saved = savedEntries[entryId];
    if (!saved) return;
    setEntries((current) =>
      current
        .map((entry) => (entry.id === entryId ? cloneEntry(saved) : entry))
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    );
    clearEntryDirty(entryId);
  }

  function discardTemplateChanges() {
    const existing = draftTemplate
      ? templates.find((template) => template.id === draftTemplate.id)
      : undefined;
    setDraftTemplate(
      existing
        ? cloneTemplate(localizeTemplate(existing, currentLanguage, fallbackLanguage))
        : undefined,
    );
    setTemplateDirty(false);
  }

  async function guardUnsaved(scope: UnsavedScope, action: () => void | Promise<void>) {
    const dirty =
      scope === "template" ? templateDirty : Boolean(selectedBaseEntry && selectedEntryDirty);
    if (!dirty) {
      await action();
      return;
    }

    const choice = await askUnsavedChoice(scope);
    if (choice === "cancel") return;

    if (choice === "save") {
      const saved =
        scope === "template"
          ? await saveCurrentTemplate()
          : await saveCurrentEntry();
      if (!saved) return;
    } else if (scope === "template") {
      discardTemplateChanges();
    } else if (selectedBaseEntry) {
      discardEntryChanges(selectedBaseEntry.id);
    }

    await action();
  }

  async function guardActiveUnsaved(action: () => void | Promise<void>) {
    if (templateEditorOpen && templateDirty) {
      await guardUnsaved("template", action);
      return;
    }
    if (selectedEntryDirty) {
      await guardUnsaved("entry", action);
      return;
    }
    await action();
  }

  async function changeLanguage(language: LanguageCode) {
    if (language === currentLanguage) return;
    setCurrentLanguage(language);
    await persistSettings({ displayLanguage: language });
  }

  async function handleChangeLanguage(language: LanguageCode) {
    if (language === currentLanguage) return;
    await guardActiveUnsaved(() => changeLanguage(language));
  }

  async function handleChangeFallbackLanguage(language: LanguageCode) {
    if (language === fallbackLanguage) return;
    await guardActiveUnsaved(async () => {
      setFallbackLanguage(language);
      await persistSettings({ fallbackLanguage: language });
    });
  }

  function iconSrcForTemplate(template?: KnowledgeTemplate) {
    if (!template?.iconImage) return "";
    if (/^(data:|blob:|https?:)/.test(template.iconImage)) {
      return template.iconImage;
    }
    return iconSources[template.id] ?? "";
  }

  function clearAdvancedFilters() {
    setSelectedGroup("");
    setSelectedSecondaryGroup("");
    setAdvancedFilters((current) => ({
      ...defaultAdvancedFilterState(),
      sortKey: current.sortKey,
      sortDirection: current.sortDirection,
    }));
    setAdvancedPresetName("");
  }

  function restoreAdvancedFiltersForTemplate(templateId: string) {
    setActiveFilterTemplateId(templateId);
    setAdvancedFilters(
      cloneAdvancedFilters(
        advancedFilterStatesRef.current[templateId] ?? defaultAdvancedFilterState(),
      ),
    );
    setAdvancedPresetName("");
    setAdvancedFilterOpen(false);
    setSortMenuOpen(false);
  }

  async function persistAdvancedFilterPresets(next: AdvancedFilterPresetMap) {
    setAdvancedFilterPresets(next);
    await persistSettings({ advancedFilterPresets: next });
  }

  async function saveAdvancedFilterPreset() {
    if (!selectedTemplate) return;
    const name = advancedPresetName.trim() || "未命名筛选";
    const currentList = advancedFilterPresets[selectedTemplate.id] ?? [];
    const existing = currentList.find((preset) => preset.name === name);
    const nextPreset: AdvancedFilterPreset = {
      id: existing?.id ?? makeId("filter"),
      name,
      filters: {
        ...cloneAdvancedFilters(advancedFilters),
        sortKey: defaultSortKey,
        sortDirection: defaultSortDirection,
      },
      updatedAt: nowIso(),
    };
    const nextList = existing
      ? currentList.map((preset) => (preset.id === existing.id ? nextPreset : preset))
      : [...currentList, nextPreset];
    await persistAdvancedFilterPresets({
      ...advancedFilterPresets,
      [selectedTemplate.id]: nextList,
    });
    setAdvancedPresetName(name);
    setStatus({ tone: "ok", text: "筛选方案已保存。" });
  }

  function loadAdvancedFilterPreset(presetId: string) {
    const preset = selectedTemplatePresetList.find((item) => item.id === presetId);
    if (!preset) return;
    setAdvancedFilters((current) => ({
      ...cloneAdvancedFilters(preset.filters),
      sortKey: current.sortKey,
      sortDirection: current.sortDirection,
    }));
    setAdvancedPresetName(preset.name);
    setAdvancedFilterOpen(true);
    setStatus({ tone: "ok", text: "筛选方案已加载。" });
  }

  async function renameAdvancedFilterPreset(presetId: string) {
    if (!selectedTemplate) return;
    const preset = selectedTemplatePresetList.find((item) => item.id === presetId);
    if (!preset) return;
    const nextName = window.prompt("新的筛选方案名称", preset.name)?.trim();
    if (!nextName || nextName === preset.name) return;
    const nextList = selectedTemplatePresetList.map((item) =>
      item.id === presetId ? { ...item, name: nextName, updatedAt: nowIso() } : item,
    );
    await persistAdvancedFilterPresets({
      ...advancedFilterPresets,
      [selectedTemplate.id]: nextList,
    });
    setAdvancedPresetName(nextName);
    setStatus({ tone: "ok", text: "筛选方案已重命名。" });
  }

  async function deleteAdvancedFilterPreset(presetId: string) {
    if (!selectedTemplate) return;
    const preset = selectedTemplatePresetList.find((item) => item.id === presetId);
    if (!preset) return;
    if (!window.confirm(`删除筛选方案“${preset.name}”？`)) return;
    const nextList = selectedTemplatePresetList.filter((item) => item.id !== presetId);
    await persistAdvancedFilterPresets({
      ...advancedFilterPresets,
      [selectedTemplate.id]: nextList,
    });
    if (advancedPresetName === preset.name) setAdvancedPresetName("");
    setStatus({ tone: "ok", text: "筛选方案已删除。" });
  }

  function selectTemplate(templateId: string) {
    const entry = entries.find((item) => item.templateId === templateId);
    if (entry) {
      applyNavigationTarget({ templateId, entryId: entry.id });
    } else {
      setEntryNavigation((current) => suspendEntryNavigation(current));
      setSelectedTemplateId(templateId);
      setSelectedEntryId("");
      setEntryView("preview");
    }
    setSelectedGroup("");
    setSelectedSecondaryGroup("");
    restoreAdvancedFiltersForTemplate(templateId);
  }

  async function handleSaveNavigationLinks(next: NavigationLinksFile) {
    if (!libraryDir || libraryMode !== "local") return;
    const saved = await saveNavigationLinks(libraryDir, normalizeNavigationLinks(next));
    setNavigationLinks(normalizeNavigationLinks(saved));
    setStatus({ tone: "ok", text: "导航链接表已保存。" });
  }

  function showEntryNavigationState(next: ReturnType<typeof emptyEntryNavigationState>) {
    setEntryNavigation(next);
    const location = activeEntryLocation(next);
    if (!location) {
      setSelectedEntryId("");
      return;
    }
    setSelectedTemplateId(location.templateId);
    setSelectedEntryId(location.entryId);
    setEntryView("preview");
    if (navigationChangesTemplate(selectedTemplateId, location)) {
      setSelectedGroup("");
      setSelectedSecondaryGroup("");
    }
    restoreAdvancedFiltersForTemplate(location.templateId);
  }

  function applyNavigationTarget(target: EntryLocation, openInNewTab = false) {
    const targetEntry = entries.find(
      (entry) =>
        entry.templateId === target.templateId && entry.id === target.entryId,
    );
    if (!targetEntry) {
      setStatus({ tone: "warn", text: "导航目标不存在或已被删除。" });
      return;
    }
    const next = openInNewTab
      ? openEntryNavigationTab(entryNavigation, target, makeId("tab"), Date.now())
      : navigateActiveEntryTab(
          entryNavigation,
          target,
          makeId("tab"),
          Date.now(),
        );
    showEntryNavigationState(next);
  }

  function handleNavigateToEntry(target: EntryLocation, openInNewTab = false) {
    void guardActiveUnsaved(() => applyNavigationTarget(target, openInNewTab));
  }

  function handleNavigateBack() {
    void guardActiveUnsaved(() =>
      showEntryNavigationState(goBackInEntryTab(entryNavigation, Date.now())),
    );
  }

  function handleNavigateForward() {
    void guardActiveUnsaved(() =>
      showEntryNavigationState(goForwardInEntryTab(entryNavigation, Date.now())),
    );
  }

  function handleActivateEntryTab(tabId: string) {
    void guardActiveUnsaved(() =>
      showEntryNavigationState(
        activateEntryNavigationTab(entryNavigation, tabId, Date.now()),
      ),
    );
  }

  function handleCloseEntryTab(tabId: string) {
    void guardActiveUnsaved(() =>
      showEntryNavigationState(closeEntryNavigationTab(entryNavigation, tabId)),
    );
  }

  function handleNewEntryTab() {
    const location = activeEntryLocation(entryNavigation);
    if (!location) return;
    void guardActiveUnsaved(() =>
      showEntryNavigationState(
        openEntryNavigationTab(
          entryNavigation,
          location,
          makeId("tab"),
          Date.now(),
        ),
      ),
    );
  }

  function handleClearEntryHistory() {
    setEntryNavigation((current) => clearEntryNavigationHistory(current));
  }

  function openTemplateEditor(template: KnowledgeTemplate) {
    setSelectedTemplateId(template.id);
    setDraftTemplate(
      cloneTemplate(localizeTemplate(template, currentLanguage, fallbackLanguage)),
    );
    setTemplateDirty(false);
    setTemplateEditorOpen(true);
  }

  async function handleChooseLibrary() {
    const selected = await chooseLibraryDirectory();
    if (!selected) return;
    const previousLibraryDir = libraryDir;
    const previousLocalLibraryDir = localLibraryDir;
    setLocalLibraryDir(selected);
    if (libraryMode === "local") {
      setLibraryDir(selected);
    }
    try {
      if (libraryMode === "local") {
        await refreshLibrary(selected);
      }
      await persistSettings({ libraryDir: selected });
      setStatus({ tone: "ok", text: "资料库目录已设置。" });
    } catch (error) {
      setLibraryDir(previousLibraryDir);
      setLocalLibraryDir(previousLocalLibraryDir);
      setStatus({ tone: "warn", text: String(error) });
    }
  }

  async function switchToLocalLibrary() {
    configureLibraryAccess({
      libraryMode: "local",
      libraryDir: localLibraryDir,
      displayLanguage: currentLanguage,
      fallbackLanguage,
    });
    setLibraryMode("local");
    setCurrentUser(undefined);
    setAuthToken("");
    setLibraryDir(localLibraryDir);
    setSyncText("本地资料库");
    setSyncTone("ok");
    await persistSettings({
      libraryMode: "local",
      authToken: "",
      currentUser: undefined,
    });
    if (localLibraryDir) {
      await refreshLibrary(localLibraryDir);
    }
  }

  async function handleRemoteAuth(
    action: "login" | "register",
    nextServerUrl: string,
    username: string,
    password: string,
  ) {
    const session =
      action === "register"
        ? await registerRemote(nextServerUrl, username, password)
        : await loginRemote(nextServerUrl, username, password);
    const normalizedServerUrl = nextServerUrl.trim().replace(/\/+$/, "");
    const nextSettings = {
      libraryMode: "remote" as const,
      libraryDir: localLibraryDir,
      serverUrl: normalizedServerUrl,
      authToken: session.token,
      currentUser: session.user,
      displayLanguage: currentLanguage,
      fallbackLanguage,
      editorName,
      advancedFilterPresets,
      advancedFilterStates,
    };
    configureLibraryAccess(nextSettings);
    setLibraryMode("remote");
    setServerUrl(normalizedServerUrl);
    setAuthToken(session.token);
    setCurrentUser(session.user);
    setLibraryDir(normalizedServerUrl);
    setSyncText("正在同步");
    setSyncTone("ok");
    await saveSettings(nextSettings);
    await refreshLibrary(normalizedServerUrl);
    setSyncText("已同步");
    setSyncTone("ok");
    setStatus({
      tone: "ok",
      text: action === "register" ? "注册并登录成功。" : "登录成功。",
    });
    if (session.user.role === "admin") {
      setRemoteUsers(await getRemoteUsers());
    }
  }

  async function logoutRemote() {
    setAuthToken("");
    setCurrentUser(undefined);
    setRemoteUsers([]);
    setSyncText("未登录协作");
    setSyncTone("warn");
    await persistSettings({
      authToken: "",
      currentUser: undefined,
    });
  }

  async function refreshRemoteUsers() {
    if (libraryMode !== "remote" || currentUser?.role !== "admin") return;
    try {
      setRemoteUsers(await getRemoteUsers());
    } catch (error) {
      setStatus({ tone: "warn", text: String(error) });
    }
  }

  async function patchRemoteUser(
    userId: string,
    patch: Partial<{ role: AuthUser["role"]; disabled: boolean; password: string }>,
  ) {
    const updated = await updateRemoteUser(userId, patch);
    setRemoteUsers((current) =>
      current.map((user) => (user.id === updated.id ? updated : user)),
    );
    setStatus({ tone: "ok", text: "用户已更新。" });
  }

  async function handleNewEntry() {
    if (!selectedTemplate || !libraryDir) return;
    const updatedBy = requireEditorName();
    if (!updatedBy) return;
    const createdAt = nowIso();
    const values = valuesFromTemplate(selectedTemplate);
    const entry: KnowledgeEntry = {
      id: makeId("entry"),
      templateId: selectedTemplate.id,
      title: "未命名知识",
      groupIds:
        [
          ...(selectedGroup && selectedGroup !== ungroupedGroupId
            ? [selectedGroup]
            : []),
          ...(selectedSecondaryGroup ? [selectedSecondaryGroup] : []),
        ],
      values,
      translations: {
        [currentLanguage]: {
          title: "未命名知识",
          values,
        },
      },
      createdAt,
      updatedAt: createdAt,
      updatedBy,
    };
    await saveEntry(libraryDir, entry);
    setEntries((current) => [entry, ...current]);
    setSavedEntries((current) => ({ ...current, [entry.id]: cloneEntry(entry) }));
    clearEntryDirty(entry.id);
    const nextNavigation = navigateActiveEntryTab(
      entryNavigation,
      { templateId: entry.templateId, entryId: entry.id },
      makeId("tab"),
      Date.now(),
    );
    showEntryNavigationState(nextNavigation);
    setEntryView("edit");
    setStatus({ tone: "ok", text: "已创建新知识。" });
  }

  async function saveCurrentEntry() {
    if (!libraryDir || !selectedTemplate || !selectedEntry || !selectedBaseEntry) {
      return false;
    }
    const updatedBy = requireEditorName();
    if (!updatedBy) return false;
    const missing = selectedTemplate.fields.filter((field) =>
      requiredMissing(field, selectedEntry.values[field.id]),
    );
    if (missing.length) {
      setStatus({
        tone: "warn",
        text: `请先填写必填字段：${missing.map((field) => field.label).join("、")}`,
      });
      return false;
    }
    const next = {
      ...updateEntryLanguageTitle(
        selectedBaseEntry,
        currentLanguage,
        fallbackLanguage,
        entryTitle(selectedTemplate, selectedEntry),
      ),
      updatedAt: nowIso(),
      updatedBy,
    };
    await saveEntry(libraryDir, next);
    setEntries((current) =>
      current
        .map((entry) => (entry.id === next.id ? next : entry))
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    );
    setSavedEntries((current) => ({ ...current, [next.id]: cloneEntry(next) }));
    clearEntryDirty(next.id);
    setStatus({ tone: "ok", text: "知识已保存。" });
    return true;
  }

  async function handleSaveEntry() {
    await saveCurrentEntry();
  }

  async function handleDeleteEntry() {
    if (!libraryDir || !selectedEntry) return;
    const name = selectedTemplate
      ? entryTitle(selectedTemplate, selectedEntry)
      : selectedEntry.title;
    if (!(await askDeleteConfirmation({ kind: "entry", name }))) return;
    await deleteEntry(libraryDir, selectedEntry.templateId, selectedEntry.id);
    const nextEntries = entries.filter((entry) => entry.id !== selectedEntry.id);
    setEntries(nextEntries);
    setSavedEntries((current) => {
      const next = { ...current };
      delete next[selectedEntry.id];
      return next;
    });
    clearEntryDirty(selectedEntry.id);
    const validLocations = new Set(
      nextEntries.map((entry) => `${entry.templateId}\0${entry.id}`),
    );
    showEntryNavigationState(
      pruneEntryNavigationState(
        entryNavigation,
        (location) =>
          validLocations.has(`${location.templateId}\0${location.entryId}`),
      ),
    );
    setStatus({ tone: "ok", text: "知识已删除。" });
  }

  function handleOpenExportDialog() {
    if (!libraryDir || !selectedBaseTemplate || !selectedBaseEntry) return;
    setExportDialogMode("entry");
  }

  async function handleExportEntry(
    language: LanguageCode,
    exportDir: string,
  ) {
    if (!libraryDir || !selectedBaseTemplate || !selectedBaseEntry) {
      return false;
    }
    try {
      const exportTemplate = localizeTemplate(
        selectedBaseTemplate,
        language,
        fallbackLanguage,
      );
      const exportEntry = localizeEntry(
        selectedBaseEntry,
        language,
        fallbackLanguage,
        selectedBaseTemplate,
      );
      const title = safeExportName(entryTitle(exportTemplate, exportEntry));
      const markdown = stateMachineBlocksToMarkdown(
        renderMarkdownExport(exportTemplate, exportEntry, language, fallbackLanguage),
      );
      const exportedPath = await exportEntryPackage(
        libraryDir,
        exportEntry.templateId,
        exportEntry.id,
        [title],
        `${title}.md`,
        markdown,
        collectExportAssetPaths(exportTemplate, exportEntry),
        exportDir,
      );
      setStatus({
        tone: "ok",
        text: `条目已导出：${exportedPath}`,
      });
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: String(error) });
      return false;
    }
  }

  async function handleExportWikiV2(exportDir: string) {
    if (!libraryDir || libraryMode !== "local") return false;
    const preparation = prepareWikiV2Export({ templates, entries, navigationLinks });
    if (preparation.errors.length) {
      setStatus({ tone: "warn", text: preparation.errors[0] });
      return false;
    }
    const taskId = makeId("wiki-v2");
    cancelledProgressTasks.current.delete(taskId);
    updateProgressTask({
      ...makeLocalProgressTask(
        taskId,
        "Unity Exporter V2",
        "准备完整快照",
        0,
        preparation.request.locales.reduce(
          (total, locale) => total + locale.articles.length,
          0,
        ),
        "正在校验身份和十种语言",
      ),
      cancellable: true,
    });
    void runWikiV2Export(taskId, exportDir, preparation);
    return true;
  }

  async function runWikiV2Export(
    taskId: string,
    exportDir: string,
    preparation: WikiV2Preparation,
  ) {
    if (!libraryDir) return;
    try {
      const result = await exportWikiV2(
        libraryDir,
        exportDir,
        taskId,
        preparation.request,
        (task) => updateProgressTask({ ...task, cancellable: !task.done && !task.failed }),
      );
      updateProgressTask({
        ...makeLocalProgressTask(
          taskId,
          "Unity Exporter V2",
          "导出完成",
          1,
          1,
          `已发布 ${result.localeCount} 个语言快照，${result.articleCount} 篇文章`,
          true,
        ),
      });
      setStatus({
        tone: "ok",
        text: `Unity Wiki V2 已导出到 ${result.exportRoot}；分类 ${result.categoryReport.level1}/${result.categoryReport.level2}/${result.categoryReport.level3}`,
      });
    } catch (error) {
      const cancelled = cancelledProgressTasks.current.has(taskId);
      updateProgressTask({
        ...makeLocalProgressTask(
          taskId,
          "Unity Exporter V2",
          cancelled ? "已取消" : "导出失败",
          0,
          1,
          cancelled ? "已在发布前取消，原快照未改变" : String(error),
          cancelled,
          !cancelled,
        ),
        cancelled,
      });
      setStatus({ tone: "warn", text: cancelled ? "Unity V2 导出已取消。" : String(error) });
    } finally {
      cancelledProgressTasks.current.delete(taskId);
    }
  }

  function toggleTemplateMenu(
    templateId: string,
    button: HTMLButtonElement,
  ) {
    const rect = button.getBoundingClientRect();
    setTemplateMenuPosition({
      left: rect.right + 6,
      top: rect.top + 4,
    });
    setTemplateMenuOpenId((current) => (current === templateId ? "" : templateId));
  }

  function openTemplateExport(template: KnowledgeTemplate, kind: StructuredExportKind) {
    setTemplateMenuOpenId("");
    setTemplateExportDialog({ kind, templateId: template.id });
  }

  async function handleExportTemplate(
    kind: StructuredExportKind,
    languages: LanguageCode[],
    groupIds: string[],
    exportPath: string,
  ) {
    const template = templates.find(
      (item) => item.id === templateExportDialog?.templateId,
    );
    if (!template || !libraryDir) return false;
    const sourceEntries = entries.filter((entry) => entry.templateId === template.id);
    const exportEntries = filterEntriesForExport(sourceEntries, groupIds, template);
    if (!exportEntries.length) {
      setStatus({ tone: "warn", text: "没有符合条件的知识可导出。" });
      return false;
    }
    try {
      if (kind === "excel") {
        const normalizedPath = ensurePathExtension(exportPath, "xlsx");
        const bytes = buildExcelWorkbook({
          entries: sourceEntries,
          fallbackLanguage,
          languages,
          selectedGroupIds: groupIds,
          template,
        });
        await saveExportFile(
          normalizedPath,
          fileNameFromPath(
            normalizedPath,
            safeExportFileName(template.name, "xlsx"),
          ),
          bytes,
          exportMimes.excel,
        );
        setStatus({ tone: "ok", text: `Excel 已导出：${normalizedPath}` });
        return true;
      }

      const exportedPaths: string[] = [];
      for (const language of languages) {
        const visibleTemplate = localizeTemplate(
          template,
          language,
          fallbackLanguage,
        );
        const fileName = safeExportFileName(
          `${visibleTemplate.name}_${language}`,
          "docx",
        );
        const targetPath = joinExportPath(exportPath, fileName);
        const bytes = await buildDocxDocument({
          entries: sourceEntries,
          fallbackLanguage,
          language,
          libraryDir,
          selectedGroupIds: groupIds,
          template,
        });
        exportedPaths.push(
          await saveExportFile(targetPath, fileName, bytes, exportMimes.docx),
        );
      }
      setStatus({
        tone: "ok",
        text: `Docx 已导出 ${exportedPaths.length} 个文件：${exportPath}`,
      });
      return true;
    } catch (error) {
      setStatus({ tone: "warn", text: String(error) });
      return false;
    }
  }

  function updateEntryValue(fieldId: string, value: unknown) {
    if (!selectedBaseEntry) return;
    markEntryDirty(selectedBaseEntry.id);
    setEntries((current) =>
      current.map((entry) =>
        entry.id === selectedBaseEntry.id
          ? updateEntryLanguageValue(
              entry,
              currentLanguage,
              fallbackLanguage,
              fieldId,
              value,
            )
          : entry,
      ),
    );
  }

  function updateEntryGroups(groupIds: string[]) {
    if (!selectedBaseEntry || !selectedTemplate) return;
    const knownGroupIds = new Set(
      (selectedTemplate.groupOptions ?? []).map((group) => group.id),
    );
    const unknownExistingIds = entryGroupIds(selectedBaseEntry).filter(
      (groupId) => !knownGroupIds.has(groupId),
    );
    const nextGroupIds = [
      ...unknownExistingIds,
      ...[...new Set(groupIds)].filter((groupId) => knownGroupIds.has(groupId)),
    ];
    markEntryDirty(selectedBaseEntry.id);
    setEntries((current) =>
      current.map((entry) =>
        entry.id === selectedBaseEntry.id
          ? { ...entry, groupIds: nextGroupIds }
          : entry,
      ),
    );
  }

  function createTemplateDraft() {
    const createdAt = nowIso();
    const template: KnowledgeTemplate = {
      id: makeId("template"),
      name: "新知识类型",
      description: "描述这种知识的用途。",
      icon: "BookOpen",
      color: "#4f6f52",
      fields: [
        {
          id: "name",
          label: "名称",
          type: "text",
          required: true,
          placeholder: "输入名称",
        },
      ],
      markdownTemplate: "",
      createdAt,
      updatedAt: createdAt,
    };
    setDraftTemplate({
      ...template,
      markdownTemplate: generatedMarkdownTemplate(template),
    });
    setTemplateDirty(true);
    setTemplateEditorOpen(true);
  }

  async function handleCopyTemplate() {
    const source = draftTemplate ?? selectedTemplate;
    if (!source || !libraryDir) return;
    const copied = {
      ...cloneTemplate(source),
      id: makeId("template"),
      name: `${source.name} 副本`,
      icon: templateIconName(source),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    copied.markdownTemplate = generatedMarkdownTemplate(copied);
    await saveTemplate(libraryDir, copied);
    setTemplates((current) => [...current, copied]);
    setSelectedTemplateId(copied.id);
    setDraftTemplate(
      cloneTemplate(localizeTemplate(copied, currentLanguage, fallbackLanguage)),
    );
    setTemplateDirty(false);
    setTemplateEditorOpen(true);
    setStatus({ tone: "ok", text: "知识类型已复制。" });
  }

  async function saveCurrentTemplate() {
    if (!draftTemplate || !libraryDir) return false;
    const fieldIds = draftTemplate.fields.map((field) => field.id.trim());
    const duplicate = fieldIds.find(
      (id, index) => fieldIds.indexOf(id) !== index,
    );
    if (!draftTemplate.name.trim()) {
      setStatus({ tone: "warn", text: "类型名称不能为空。" });
      return false;
    }
    if (fieldIds.some((id) => !id)) {
      setStatus({ tone: "warn", text: "字段 ID 不能为空。" });
      return false;
    }
    if (duplicate) {
      setStatus({ tone: "warn", text: `字段 ID 重复：${duplicate}` });
      return false;
    }
    const baseTemplate =
      templates.find((template) => template.id === draftTemplate.id) ??
      draftTemplate;
    const next = mergeTemplateLanguage(baseTemplate, {
      ...draftTemplate,
      icon: templateIconName(draftTemplate),
      markdownTemplate: generatedMarkdownTemplate(draftTemplate),
      updatedAt: nowIso(),
    }, currentLanguage);
    await saveTemplate(libraryDir, next);
    setTemplates((current) => {
      const exists = current.some((template) => template.id === next.id);
      return exists
        ? current.map((template) => (template.id === next.id ? next : template))
        : [...current, next];
    });
    setSelectedTemplateId(next.id);
    setDraftTemplate(
      cloneTemplate(localizeTemplate(next, currentLanguage, fallbackLanguage)),
    );
    setTemplateDirty(false);
    setStatus({ tone: "ok", text: "知识类型已保存。" });
    return true;
  }

  async function handleSaveTemplate() {
    await saveCurrentTemplate();
  }

  async function handleUploadTemplateIcon() {
    if (!draftTemplate || !libraryDir) return;
    const iconImage = await importTemplateIcon(libraryDir, draftTemplate.id);
    if (!iconImage) return;
    setDraftTemplate((current) =>
      current ? { ...current, iconImage, updatedAt: nowIso() } : current,
    );
    setTemplateDirty(true);
    try {
      const src = await loadTemplateIcon(libraryDir, iconImage);
      setIconSources((current) => ({ ...current, [draftTemplate.id]: src }));
    } catch {
      setIconSources((current) => ({ ...current, [draftTemplate.id]: "" }));
    }
    setStatus({ tone: "ok", text: "图标图片已导入。" });
  }

  function handleClearTemplateIcon() {
    if (!draftTemplate) return;
    setDraftTemplate((current) =>
      current ? { ...current, iconImage: "", updatedAt: nowIso() } : current,
    );
    setTemplateDirty(true);
    setIconSources((current) => ({ ...current, [draftTemplate.id]: "" }));
  }

  async function handleDeleteTemplate() {
    if (!libraryDir || !draftTemplate) return;
    const existing = templates.find((template) => template.id === draftTemplate.id);
    if (!existing) {
      if (
        !(await askDeleteConfirmation({
          kind: "template",
          name: draftTemplate.name,
          unsaved: true,
        }))
      ) {
        return;
      }
      setDraftTemplate(selectedTemplate ? cloneTemplate(selectedTemplate) : undefined);
      setTemplateEditorOpen(false);
      setTemplateDirty(false);
      setStatus({ tone: "ok", text: "未保存的知识类型已取消。" });
      return;
    }
    const relatedCount = entries.filter(
      (entry) => entry.templateId === existing.id,
    ).length;
    if (
      !(await askDeleteConfirmation({
        kind: "template",
        name: existing.name,
        relatedCount,
      }))
    ) {
      return;
    }
    await deleteTemplate(libraryDir, existing.id);
    const nextTemplates = templates.filter(
      (template) => template.id !== existing.id,
    );
    const nextEntries = entries.filter(
      (entry) => entry.templateId !== existing.id,
    );
    setTemplates(nextTemplates);
    setEntries(nextEntries);
    setSavedEntries(entriesById(nextEntries));
    setDirtyEntryIds(new Set());
    const nextSelectedTemplateId = nextTemplates[0]?.id ?? "";
    const validLocations = new Set(
      nextEntries.map((entry) => `${entry.templateId}\0${entry.id}`),
    );
    const nextNavigation = pruneEntryNavigationState(
      entryNavigation,
      (location) =>
        validLocations.has(`${location.templateId}\0${location.entryId}`),
    );
    showEntryNavigationState(nextNavigation);
    if (!activeEntryLocation(nextNavigation)) {
      setSelectedTemplateId(nextSelectedTemplateId);
    }
    setDraftTemplate(nextTemplates[0] ? cloneTemplate(nextTemplates[0]) : undefined);
    setIconSources((current) => {
      const next = { ...current };
      delete next[existing.id];
      return next;
    });
    setTemplateEditorOpen(false);
    setTemplateDirty(false);
    setStatus({ tone: "ok", text: "知识类型已删除。" });
  }

  function updateDraft(patch: Partial<KnowledgeTemplate>) {
    setTemplateDirty(true);
    setDraftTemplate((current) => (current ? { ...current, ...patch } : current));
  }

  function updateDraftField(index: number, patch: Partial<FieldDefinition>) {
    setTemplateDirty(true);
    setDraftTemplate((current) => {
      if (!current) return current;
      const fields = current.fields.map((field, fieldIndex) =>
        fieldIndex === index ? { ...field, ...patch } : field,
      );
      return { ...current, fields };
    });
  }

  function addDraftField() {
    setTemplateDirty(true);
    setDraftTemplate((current) => {
      if (!current) return current;
      const index = current.fields.length + 1;
      return {
        ...current,
        fields: [
          ...current.fields,
          {
            id: `field${index}`,
            label: `字段 ${index}`,
            type: "text",
            required: false,
            placeholder: "",
          },
        ],
      };
    });
  }

  function reorderDraftField(fromIndex: number, toIndex: number) {
    setTemplateDirty(true);
    setDraftTemplate((current) => {
      if (!current) return current;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= current.fields.length ||
        toIndex >= current.fields.length
      ) {
        return current;
      }
      const fields = [...current.fields];
      const [field] = fields.splice(fromIndex, 1);
      fields.splice(toIndex, 0, field);
      return { ...current, fields };
    });
  }

  function removeDraftField(index: number) {
    setTemplateDirty(true);
    setDraftTemplate((current) => {
      if (!current) return current;
      return {
        ...current,
        fields: current.fields.filter((_, fieldIndex) => fieldIndex !== index),
      };
    });
  }

  function updateEntryExportMetadata(
    patch: Pick<KnowledgeEntry, "exportStatus" | "exportSortOrder">,
  ) {
    if (!selectedBaseEntry) return;
    markEntryDirty(selectedBaseEntry.id);
    setEntries((current) =>
      current.map((entry) =>
        entry.id === selectedBaseEntry.id ? { ...entry, ...patch } : entry,
      ),
    );
  }

  useEffect(() => {
    const handleNavigationShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        handleNavigateBack();
      } else if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        handleNavigateForward();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "t") {
        event.preventDefault();
        handleNewEntryTab();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "w") {
        const activeTab = activeEntryNavigationTab(entryNavigation);
        if (!activeTab) return;
        event.preventDefault();
        handleCloseEntryTab(activeTab.id);
      }
    };
    window.addEventListener("keydown", handleNavigationShortcut);
    return () => window.removeEventListener("keydown", handleNavigationShortcut);
  });

  if (loading) {
    return <LoadingScreen task={loadingProgress} />;
  }

  const hasLibrary =
    libraryMode === "remote"
      ? Boolean(libraryDir && currentUser)
      : Boolean(libraryDir);
  const bulkExportRunning = Object.values(progressTasks).some(
    (task) => task.id.startsWith("wiki-v2-") && !task.done && !task.failed,
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <button
            className="chrome-button"
            title={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
            onClick={() => setSidebarCollapsed((current) => !current)}
          >
            <Menu size={18} />
          </button>
        </div>

        <div />

        <div className="topbar-right">
          <button
            className="topbar-export-all"
            disabled={
              libraryMode !== "local" ||
              !libraryDir ||
              !entries.length ||
              bulkExportRunning
            }
            onClick={() =>
              void guardActiveUnsaved(() => setExportDialogMode("v2"))
            }
            title="导出 Unity Wiki V2 完整快照"
          >
            <Boxes size={18} />
            Unity V2
          </button>
          <button
            className="topbar-local-backups"
            disabled={libraryMode !== "local" || !libraryDir}
            onClick={() =>
              void guardActiveUnsaved(async () => {
                setLocalBackupsOpen(true);
                await refreshLocalBackups();
              })
            }
            title="本地备份"
          >
            <DatabaseBackup size={18} />
            备份
          </button>
          <button
            className="topbar-navigation-links"
            disabled={libraryMode !== "local" || !libraryDir}
            onClick={() => setNavigationLinksOpen(true)}
            title="导航链接管理"
          >
            <Link2 size={18} />
            链接
          </button>
          <button
            className={`topbar-ai-proposals ${pendingAiProposalCount ? "has-pending" : ""}`}
            disabled={libraryMode !== "local" || !libraryDir}
            onClick={() => void guardActiveUnsaved(() => setAiProposalOpen(true))}
            title="AI 提案审核"
          >
            <Sparkles size={18} />
            AI 提案
            {pendingAiProposalCount > 0 && <em>{pendingAiProposalCount}</em>}
          </button>
          <button
            className={`topbar-source-updates ${pendingSourceUpdateCount ? "has-pending" : ""}`}
            disabled={libraryMode !== "local" || !libraryDir}
            onClick={() => {
              setSourceUpdatesOpen(true);
              void refreshSourceUpdates();
            }}
            title="源更新审核"
          >
            <GitCompareArrows size={18} />
            源更新
            {pendingSourceUpdateCount > 0 && <em>{pendingSourceUpdateCount}</em>}
          </button>
          <span className={`sync-pill ${syncTone}`}>
            {libraryMode === "remote"
              ? `${currentUser?.username ?? "未登录"} · ${syncText}`
              : "本地资料库"}
          </span>
          <button
            className="topbar-settings"
            onClick={() => void guardActiveUnsaved(() => openSettings("library"))}
            title="设置"
          >
            <Settings size={18} />
            设置
          </button>
        </div>
      </header>

      <div className={`app-body ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <aside className="sidebar">
        <div className="sidebar-main">
        <section className="sidebar-section type-section">
          <div className="section-title">
            <span>知识类型</span>
            <button
              className="text-action"
              disabled={!hasLibrary}
              title="新增知识类型"
              onClick={() => void guardActiveUnsaved(createTemplateDraft)}
            >
              <Plus size={16} />
              新增类型
            </button>
          </div>
          {templates.map((template) => {
            const visibleTemplate = localizeTemplate(
              template,
              currentLanguage,
              fallbackLanguage,
            );
            return (
              <div className="type-row" key={template.id}>
                <button
                  className={`type-button ${
                    selectedTemplate?.id === template.id ? "active" : ""
                  }`}
                  onClick={() => void guardActiveUnsaved(() => selectTemplate(template.id))}
                >
                  <span className="type-icon" style={{ color: template.color }}>
                    <TemplateIcon src={iconSrcForTemplate(template)} template={template} />
                  </span>
                  <span className="type-text">
                    <span className="type-name">{visibleTemplate.name}</span>
                    {visibleTemplate.description && (
                      <small>{visibleTemplate.description}</small>
                    )}
                  </span>
                  <em>{entries.filter((entry) => entry.templateId === template.id).length}</em>
                </button>
                <div className="type-menu-shell">
                  <button
                    aria-expanded={templateMenuOpenId === template.id}
                    className="type-edit-button"
                    disabled={!hasLibrary}
                    onClick={(event) =>
                      toggleTemplateMenu(template.id, event.currentTarget)
                    }
                    title="知识类型操作"
                  >
                    <Menu size={16} />
                  </button>
                  {templateMenuOpenId === template.id && (
                    <div
                      className="type-action-menu"
                      role="menu"
                      style={templateMenuPosition}
                    >
                      <button
                        onClick={() => {
                          setTemplateMenuOpenId("");
                          void guardActiveUnsaved(() => openTemplateEditor(template));
                        }}
                        role="menuitem"
                      >
                        <Settings size={15} />
                        编辑
                      </button>
                      <button
                        onClick={() => openTemplateExport(template, "excel")}
                        role="menuitem"
                      >
                        <Grid3x3 size={15} />
                        导出为 Excel
                      </button>
                      <button
                        onClick={() => openTemplateExport(template, "docx")}
                        role="menuitem"
                      >
                        <FileText size={15} />
                        导出为 Docx
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <section className="sidebar-section groups">
          <div className="section-title">
            <span>分组</span>
          </div>
          {groupRows.length ? (
            <>
            <button
              className={`group-row ${selectedGroup === "" ? "active" : ""}`}
              onClick={() =>
                void guardActiveUnsaved(() => {
                  setSelectedGroup("");
                  setSelectedSecondaryGroup("");
                })
              }
            >
              <span>全部</span>
              <em>{templateEntries.length}</em>
            </button>
            {primaryGroupRows.map((group) => (
              <div className="group-branch" key={group.id}>
                <button
                  className={`group-row ${
                    selectedGroup === group.id && !selectedSecondaryGroup ? "active" : ""
                  }`}
                  onClick={() =>
                    void guardActiveUnsaved(() => {
                      setSelectedGroup(group.id);
                      setSelectedSecondaryGroup("");
                    })
                  }
                >
                  <span>
                    {selectedGroup === group.id && secondaryGroupRows.length > 0 && (
                      <ChevronDown size={14} />
                    )}
                    {group.label}
                  </span>
                  <em>{group.count}</em>
                </button>
                {selectedGroup === group.id && secondaryGroupRows.length > 0 && (
                  <div className="secondary-group-list">
                    {secondaryGroupRows.map((secondary) => (
                      <button
                        className={`group-row secondary ${
                          selectedSecondaryGroup === secondary.id ? "active" : ""
                        }`}
                        key={secondary.id}
                        onClick={() =>
                          void guardActiveUnsaved(() =>
                            setSelectedSecondaryGroup(secondary.id),
                          )
                        }
                      >
                        <span>{secondary.label}</span>
                        <em>{secondary.count}</em>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            </>
          ) : (
            <p className="muted">还没有分组。</p>
          )}
        </section>
        </div>

      </aside>

      <section className="list-pane">
        <div className="library-path">
          <FolderOpen size={16} />
          <span>{libraryDir || "尚未选择资料库目录"}</span>
        </div>

        <div className="list-tools">
          <label className="search-box">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索名称、字段、标签..."
            />
          </label>
          <div className="list-tool-actions">
            <button
              className={`advanced-filter-toggle ${
                advancedFilterOpen ? "active" : ""
              }`}
              disabled={!hasLibrary || !selectedTemplate}
              onClick={() => {
                setSortMenuOpen(false);
                setAdvancedFilterOpen((current) => !current);
              }}
              title="高级筛选"
            >
              <Filter size={16} />
              <span>筛选</span>
              {advancedFilterCount > 0 && <em>{advancedFilterCount}</em>}
            </button>
            <div className="sort-menu-shell">
              <button
                aria-expanded={sortMenuOpen}
                aria-haspopup="dialog"
                className={`sort-toggle ${sortMenuOpen ? "active" : ""}`}
                disabled={!hasLibrary || !selectedTemplate}
                onClick={() => {
                  setAdvancedFilterOpen(false);
                  setSortMenuOpen((current) => !current);
                }}
                title={
                  selectedTemplate
                    ? `当前按${sortKeyLabel(advancedFilters.sortKey, selectedTemplate)}${
                        sortDirectionLabels[advancedFilters.sortDirection]
                      }排列`
                    : "条目排序"
                }
              >
                <ArrowUpDown size={16} />
                <span>排序</span>
                <ChevronDown size={14} />
              </button>
              {selectedTemplate && (
                <EntrySortMenu
                  filters={advancedFilters}
                  open={sortMenuOpen}
                  template={selectedTemplate}
                  onFiltersChange={setAdvancedFilters}
                />
              )}
            </div>
          </div>
        </div>

        {selectedTemplate && (
          <AdvancedFilterChips
            currentLanguage={currentLanguage}
            fallbackLanguage={fallbackLanguage}
            filters={advancedFilters}
            groupRows={groupRows}
            query={query}
            selectedGroupLabel={selectedGroupLabel}
            template={selectedTemplate}
            onClearAll={clearAdvancedFilters}
            onClearQuery={() => setQuery("")}
            onClearSelectedGroup={() => {
              setSelectedGroup("");
              setSelectedSecondaryGroup("");
            }}
            onFiltersChange={setAdvancedFilters}
          />
        )}

        <div className="list-meta">
          <div>
            <span>共 {filteredEntries.length} 个条目</span>
            {selectedGroupLabel && <small>当前分组：{selectedGroupLabel}</small>}
          </div>
          <button
            className="list-new-button"
            disabled={!hasLibrary || !selectedTemplate}
            onClick={() => void guardActiveUnsaved(handleNewEntry)}
          >
            <Plus size={16} />
            新建知识
          </button>
        </div>

        <div className="entry-list">
          {!hasLibrary && (
            <button
              className="empty-action"
              onClick={() => void guardActiveUnsaved(() => openSettings("library"))}
            >
              <FolderOpen size={22} />
              选择资料库目录后开始使用
            </button>
          )}
          {hasLibrary && filteredEntries.length === 0 && (
            <div className="empty-note">
              {query || selectedGroup || selectedSecondaryGroup || hasActiveAdvancedFilters(advancedFilters)
                ? "没有符合筛选条件的知识。"
                : "当前没有知识。"}
            </div>
          )}
          {filteredEntries.map((entry) => (
            <button
              className={`entry-card ${
                selectedEntry?.id === entry.id ? "active" : ""
              }`}
              key={entry.id}
              onClick={(event) =>
                handleNavigateToEntry(
                  { templateId: entry.templateId, entryId: entry.id },
                  event.ctrlKey || event.metaKey,
                )
              }
            >
              <div
                className="entry-icon"
                style={{ color: selectedTemplate?.color }}
              >
                {selectedTemplate ? (
                <EntryListIcon
                  entry={entry}
                  frames={(entryIconSources[entry.id] ?? []).filter(Boolean)}
                  template={selectedTemplate}
                  templateIconSrc={iconSrcForTemplate(selectedTemplate)}
                />
                ) : (
                <TemplateIcon
                  src=""
                  template={selectedTemplate}
                />
                )}
              </div>
              <div>
                <strong>
                  {selectedTemplate ? entryTitle(selectedTemplate, entry) : entry.title}
                </strong>
                <span>
                  {selectedTemplate
                    ? entryListDescription(selectedTemplate, entry) ||
                      entryGroupsText(
                        selectedTemplate,
                        entry,
                        currentLanguage,
                        fallbackLanguage,
                      )
                    : "未分组"}
                </span>
                <small>更新于 {formatDate(entry.updatedAt)}</small>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="workspace">
        <EntryNavigationBar
          activeTabId={entryNavigation.activeTabId}
          canGoBack={Boolean(activeEntryNavigationTab(entryNavigation)?.backStack.length)}
          canGoForward={Boolean(activeEntryNavigationTab(entryNavigation)?.forwardStack.length)}
          history={navigationHistoryViews}
          tabs={navigationTabViews}
          onActivateTab={handleActivateEntryTab}
          onBack={handleNavigateBack}
          onClearHistory={handleClearEntryHistory}
          onCloseTab={handleCloseEntryTab}
          onForward={handleNavigateForward}
          onHistorySelect={(location) => handleNavigateToEntry(location)}
          onNewTab={handleNewEntryTab}
        />
        <div className="workspace-tabs">
          {selectedTemplate && selectedEntry && (
            <>
              <button
                className={entryView === "edit" ? "active" : ""}
                onClick={() => void guardActiveUnsaved(() => setEntryView("edit"))}
              >
                编辑
              </button>
              <button
                className={entryView === "preview" ? "active" : ""}
                onClick={() => void guardActiveUnsaved(() => setEntryView("preview"))}
              >
                预览
              </button>
            </>
          )}
          {status && (
            <div className={`status ${status.tone}`}>
              {status.tone === "ok" ? (
                <CheckCircle2 size={16} />
              ) : (
                <AlertCircle size={16} />
              )}
              <span>{status.text}</span>
              <button onClick={() => setStatus(undefined)}>
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        <EntryEditor
          emptyLanguages={selectedEntryLanguageEmpty}
          entry={selectedEntry}
          entries={entries}
          fallbackLanguage={fallbackLanguage}
          language={currentLanguage}
          libraryDir={libraryDir}
          markdown={previewMarkdown}
          navigationLinks={navigationLinks}
          onNavigateToEntry={handleNavigateToEntry}
          onDelete={handleDeleteEntry}
          onEdit={() => setEntryView("edit")}
          onExport={handleOpenExportDialog}
          onSave={handleSaveEntry}
          onSelectLanguage={(language) => void handleChangeLanguage(language)}
          onStatus={setStatus}
          onUpdateGroups={updateEntryGroups}
          onUpdateExportMetadata={updateEntryExportMetadata}
          onUpdateValue={updateEntryValue}
          template={selectedTemplate}
          view={entryView}
        />
      </section>
      </div>
      <ProgressDock
        tasks={Object.values(progressTasks)}
        onCancel={cancelProgressTask}
        onDismiss={dismissProgressTask}
      />
      <AdvancedFilterDialog
        currentLanguage={currentLanguage}
        fallbackLanguage={fallbackLanguage}
        filters={advancedFilters}
        groupRows={groupRows}
        open={advancedFilterOpen && Boolean(selectedTemplate)}
        presetName={advancedPresetName}
        presets={selectedTemplatePresetList}
        template={selectedTemplate}
        onClear={clearAdvancedFilters}
        onClose={() => setAdvancedFilterOpen(false)}
        onDeletePreset={(presetId) => void deleteAdvancedFilterPreset(presetId)}
        onFiltersChange={setAdvancedFilters}
        onLoadPreset={loadAdvancedFilterPreset}
        onPresetNameChange={setAdvancedPresetName}
        onRenamePreset={(presetId) => void renameAdvancedFilterPreset(presetId)}
        onSavePreset={() => void saveAdvancedFilterPreset()}
      />
      <TemplateEditorDialog
        draftTemplate={draftTemplate}
        emptyLanguages={selectedTemplateLanguageEmpty}
        iconSrc={iconSrcForTemplate(draftTemplate)}
        language={currentLanguage}
        open={templateEditorOpen}
        onAddField={addDraftField}
        onClearIcon={handleClearTemplateIcon}
        onClose={() =>
          void guardUnsaved("template", () => setTemplateEditorOpen(false))
        }
        onCopyTemplate={handleCopyTemplate}
        onDeleteTemplate={handleDeleteTemplate}
        onReorderField={reorderDraftField}
        onRemoveField={removeDraftField}
        onSaveTemplate={handleSaveTemplate}
        onSelectLanguage={(language) => void handleChangeLanguage(language)}
        onUploadIcon={handleUploadTemplateIcon}
        onUpdateDraft={updateDraft}
        onUpdateField={updateDraftField}
      />
      <SettingsDialog
        activeTab={settingsTab}
        currentUser={currentUser}
        editorName={editorName}
        fallbackLanguage={fallbackLanguage}
        libraryDir={libraryDir}
        libraryMode={libraryMode}
        localLibraryDir={localLibraryDir}
        open={settingsOpen}
        remoteUsers={remoteUsers}
        sidebarCollapsed={sidebarCollapsed}
        serverUrl={serverUrl}
        syncText={syncText}
        onChangeFallbackLanguage={(language) =>
          void handleChangeFallbackLanguage(language)
        }
        onChooseLibrary={handleChooseLibrary}
        onClose={() => setSettingsOpen(false)}
        onLocalMode={() => void switchToLocalLibrary()}
        onRefreshRemoteUsers={() => void refreshRemoteUsers()}
        onRemoteAuth={(action, nextServerUrl, username, password) =>
          handleRemoteAuth(action, nextServerUrl, username, password)
        }
        onRemoteLogout={() => void logoutRemote()}
        onSaveEditorName={handleSaveEditorName}
        onSelectTab={setSettingsTab}
        onToggleSidebar={() => setSidebarCollapsed((current) => !current)}
        onUpdateRemoteUser={(userId, patch) => patchRemoteUser(userId, patch)}
      />
      <NavigationLinksDialog
        entries={entries}
        fallbackLanguage={fallbackLanguage}
        language={currentLanguage}
        navigationLinks={navigationLinks}
        open={navigationLinksOpen}
        templates={templates}
        onClose={() => setNavigationLinksOpen(false)}
        onSave={(next) => handleSaveNavigationLinks(next)}
        onStatus={setStatus}
      />
      <LocalBackupDialog
        backupState={localBackupState}
        busy={localBackupBusy}
        loading={localBackupsLoading}
        onClose={() => setLocalBackupsOpen(false)}
        onCreate={handleCreateLocalBackup}
        onDelete={handleDeleteLocalBackup}
        onRestore={handleRestoreLocalBackup}
        open={localBackupsOpen}
      />
      <AiProposalDialog
        entries={entries}
        navigationLinks={navigationLinks}
        open={aiProposalOpen}
        review={aiProposalReview}
        templates={templates}
        onApplyAll={handleApplyAllAiProposals}
        onClear={handleClearAiProposal}
        onClose={() => setAiProposalOpen(false)}
        onImport={handleImportAiProposal}
        onResolve={handleResolveAiProposal}
        onStatus={setStatus}
      />
      <SourceUpdateDialog
        config={sourceUpdateConfig}
        fallbackLanguage={fallbackLanguage}
        language={currentLanguage}
        libraryDir={libraryDir}
        loading={sourceUpdatesLoading}
        open={sourceUpdatesOpen}
        runs={sourceUpdateRuns}
        templates={templates}
        onAcceptBaseline={(runId) => handleAcceptSourceUpdateBaseline(runId)}
        onClose={() => setSourceUpdatesOpen(false)}
        onRefresh={() => refreshSourceUpdates()}
        onResolve={(runId, proposalId, action, entry) =>
          handleResolveSourceUpdate(runId, proposalId, action, entry)
        }
        onResolveAll={(runId, action) =>
          handleResolveSourceUpdateRunBatch(runId, action)
        }
        onSaveRun={(run) => handleSaveSourceUpdateRun(run)}
        onSaveConfig={(config) => handleSaveSourceUpdateConfig(config)}
        onStatus={setStatus}
      />
      <ExportEntryDialog
        currentLanguage={currentLanguage}
        emptyLanguages={selectedEntryLanguageEmpty}
        open={
          exportDialogMode === "entry" &&
          Boolean(selectedBaseTemplate && selectedBaseEntry)
        }
        onClose={() => setExportDialogMode(null)}
        onExport={handleExportEntry}
      />
      <WikiV2ExportDialog
        entries={entries}
        libraryDir={libraryDir}
        navigationLinks={navigationLinks}
        onClose={() => setExportDialogMode(null)}
        onExport={handleExportWikiV2}
        onStatus={setStatus}
        open={exportDialogMode === "v2"}
        templates={templates}
      />
      <TemplateExportDialog
        currentLanguage={currentLanguage}
        entries={templateExportEntries}
        fallbackLanguage={fallbackLanguage}
        kind={templateExportDialog?.kind}
        open={Boolean(templateExportDialog && templateExportBaseTemplate)}
        template={templateExportBaseTemplate}
        onClose={() => setTemplateExportDialog(null)}
        onExport={handleExportTemplate}
      />
      <UnsavedChangesDialog
        open={Boolean(unsavedPrompt)}
        scope={unsavedPrompt?.scope}
        onChoose={resolveUnsavedPrompt}
      />
      <DeleteConfirmationDialog
        confirmation={deleteConfirmation}
        onCancel={() => resolveDeleteConfirmation(false)}
        onConfirm={() => resolveDeleteConfirmation(true)}
        open={Boolean(deleteConfirmation)}
      />
    </main>
  );
}

function fieldFilterOperatorsForField(field: FieldDefinition): AdvancedFieldFilterOperator[] {
  if (field.type === "tags" || field.type === "multiselect") {
    return ["containsAny", "containsAll", "excludes", "empty", "notEmpty"];
  }
  if (field.type === "boolean") return ["equals", "empty", "notEmpty"];
  if (field.type === "number") return ["equals", "min", "max", "empty", "notEmpty"];
  if (field.type === "select") return ["equals", "empty", "notEmpty"];
  if (
    field.type === "parameterTable" ||
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence" ||
    field.type === "tileSize"
  ) {
    return ["empty", "notEmpty"];
  }
  return ["contains", "notContains", "empty", "notEmpty"];
}

function defaultFieldFilter(field: FieldDefinition): AdvancedFieldFilter {
  const operator = fieldFilterOperatorsForField(field)[0] ?? "contains";
  return {
    fieldId: field.id,
    operator,
    booleanValue: true,
    value: "",
    values: [],
  };
}

function splitFilterValues(value: string) {
  return value
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function completenessLabel(key: keyof AdvancedCompletenessFilter) {
  const labels: Record<keyof AdvancedCompletenessFilter, string> = {
    missingRequired: "缺必填",
    mostlyEmpty: "内容基本为空",
    missingDescription: "缺说明",
    missingExample: "缺示例",
    currentLanguageEmpty: "当前语言未填写",
    anyLanguageIncomplete: "任一语言不完整",
  };
  return labels[key];
}

function parameterFilterLabel(filter: AdvancedParameterFilter) {
  const parts: string[] = [];
  if (filter.name.trim()) parts.push(`参数名：${filter.name.trim()}`);
  if (filter.type.trim()) parts.push(`类型：${filter.type.trim()}`);
  if (filter.required === "hasRequired") parts.push("有必填参数");
  if (filter.required === "noRequired") parts.push("无必填参数");
  if (filter.returns === "hasReturns") parts.push("有返回值");
  if (filter.returns === "missingReturns") parts.push("缺返回值");
  if (filter.description === "hasMissingDescription") parts.push("参数缺描述");
  if (filter.description === "allDescriptionsFilled") parts.push("参数描述完整");
  return parts.join("，");
}

function fieldFilterLabel(
  template: KnowledgeTemplate,
  filter: AdvancedFieldFilter,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  const field = template.fields.find((item) => item.id === filter.fieldId);
  if (!field) return "";
  const operator = fieldFilterOperatorLabels[filter.operator];
  if (filter.operator === "empty" || filter.operator === "notEmpty") {
    return `${field.label}${operator}`;
  }
  if (
    filter.operator === "containsAny" ||
    filter.operator === "containsAll" ||
    filter.operator === "excludes"
  ) {
    const labels = fieldOptionsForTemplate(field, template, language, fallbackLanguage);
    const labelByValue = new Map(labels.map((option) => [option.value, option.label]));
    const values = (filter.values ?? [])
      .map((value) => labelByValue.get(value) ?? value)
      .join("，");
    return `${field.label}${operator}${values ? `：${values}` : ""}`;
  }
  if (filter.operator === "equals" && field.type === "boolean") {
    return `${field.label}${operator}${filter.booleanValue ? "是" : "否"}`;
  }
  if (filter.operator === "min" || filter.operator === "max") {
    return `${field.label}${operator}${filter.numberValue ?? ""}`;
  }
  return `${field.label}${operator}${filter.value ? `：${filter.value}` : ""}`;
}

function EntrySortMenu({
  filters,
  open,
  template,
  onFiltersChange,
}: {
  filters: AdvancedEntryFilterState;
  open: boolean;
  template: KnowledgeTemplate;
  onFiltersChange: AdvancedFiltersSetter;
}) {
  if (!open) return null;
  const selectedFieldId = sortFieldId(filters.sortKey);
  const selectedFieldExists = template.fields.some(
    (field) => field.id === selectedFieldId,
  );
  return (
    <div aria-label="条目排序" className="sort-menu" role="dialog">
      <div className="sort-menu-heading">
        <span>排序字段</span>
        <strong>{sortKeyLabel(filters.sortKey, template)}</strong>
      </div>
      <label>
        <span>字段</span>
        <select
          aria-label="条目排序字段"
          value={filters.sortKey}
          onChange={(event) =>
            onFiltersChange((current) => ({
              ...current,
              sortKey: event.target.value as AdvancedSortKey,
            }))
          }
        >
          <optgroup label="系统字段">
            {builtInSortKeys.map((value) => (
              <option key={value} value={value}>
                {sortKeyLabels[value]}
              </option>
            ))}
          </optgroup>
          <optgroup label="条目字段">
            {selectedFieldId && !selectedFieldExists && (
              <option value={filters.sortKey}>{selectedFieldId}（字段已删除）</option>
            )}
            {template.fields.map((field) => (
              <option key={field.id} value={`field:${field.id}`}>
                {field.label} ({field.id})
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="sort-direction-control" aria-label="排序方向">
        <button
          className={filters.sortDirection === "asc" ? "active" : ""}
          onClick={() =>
            onFiltersChange((current) => ({ ...current, sortDirection: "asc" }))
          }
        >
          <ArrowUp size={15} />
          升序
        </button>
        <button
          className={filters.sortDirection === "desc" ? "active" : ""}
          onClick={() =>
            onFiltersChange((current) => ({ ...current, sortDirection: "desc" }))
          }
        >
          <ArrowDown size={15} />
          降序
        </button>
      </div>
    </div>
  );
}

function AdvancedFilterChips({
  currentLanguage,
  fallbackLanguage,
  filters,
  groupRows,
  query,
  selectedGroupLabel,
  template,
  onClearAll,
  onClearQuery,
  onClearSelectedGroup,
  onFiltersChange,
}: {
  currentLanguage: LanguageCode;
  fallbackLanguage: LanguageCode;
  filters: AdvancedEntryFilterState;
  groupRows: { id: string; label: string; count: number }[];
  query: string;
  selectedGroupLabel: string;
  template: KnowledgeTemplate;
  onClearAll: () => void;
  onClearQuery: () => void;
  onClearSelectedGroup: () => void;
  onFiltersChange: AdvancedFiltersSetter;
}) {
  const groupLabelById = new Map(groupRows.map((group) => [group.id, group.label]));
  const chips: ReactNode[] = [];
  if (query.trim()) {
    chips.push(
      <button className="filter-chip" key="query" onClick={onClearQuery}>
        搜索：{query.trim()}
        <X size={12} />
      </button>,
    );
  }
  if (selectedGroupLabel) {
    chips.push(
      <button className="filter-chip" key="selected-group" onClick={onClearSelectedGroup}>
        当前分组：{selectedGroupLabel}
        <X size={12} />
      </button>,
    );
  }
  for (const groupId of filters.groupIds) {
    chips.push(
      <button
        className="filter-chip"
        key={`group-${groupId}`}
        onClick={() =>
          onFiltersChange((current) => ({
            ...current,
            groupIds: current.groupIds.filter((item) => item !== groupId),
          }))
        }
      >
        分组：{groupLabelById.get(groupId) ?? groupId}
        <X size={12} />
      </button>,
    );
  }
  for (const filter of Object.values(filters.fieldFilters)) {
    if (!fieldFilterIsActive(filter)) continue;
    const label = fieldFilterLabel(template, filter, currentLanguage, fallbackLanguage);
    if (!label) continue;
    chips.push(
      <button
        className="filter-chip"
        key={`field-${filter.fieldId}`}
        onClick={() =>
          onFiltersChange((current) => {
            const next = { ...current.fieldFilters };
            delete next[filter.fieldId];
            return { ...current, fieldFilters: next };
          })
        }
      >
        {label}
        <X size={12} />
      </button>,
    );
  }
  for (const [key, active] of Object.entries(filters.completeness)) {
    if (!active) continue;
    const typedKey = key as keyof AdvancedCompletenessFilter;
    chips.push(
      <button
        className="filter-chip"
        key={`complete-${key}`}
        onClick={() =>
          onFiltersChange((current) => ({
            ...current,
            completeness: { ...current.completeness, [typedKey]: false },
          }))
        }
      >
        {completenessLabel(typedKey)}
        <X size={12} />
      </button>,
    );
  }
  if (advancedParameterFilterIsActive(filters.parameter)) {
    chips.push(
      <button
        className="filter-chip"
        key="parameter"
        onClick={() =>
          onFiltersChange((current) => ({
            ...current,
            parameter: defaultAdvancedParameterFilter(),
          }))
        }
      >
        {parameterFilterLabel(filters.parameter)}
        <X size={12} />
      </button>,
    );
  }
  if (filters.media !== "any") {
    chips.push(
      <button
        className="filter-chip"
        key="media"
        onClick={() => onFiltersChange((current) => ({ ...current, media: "any" }))}
      >
        {mediaFilterLabels[filters.media]}
        <X size={12} />
      </button>,
    );
  }
  for (const [key, value] of Object.entries(filters.dates)) {
    if (!value) continue;
    const label = {
      createdFrom: "创建晚于",
      createdTo: "创建早于",
      updatedFrom: "更新晚于",
      updatedTo: "更新早于",
    }[key];
    chips.push(
      <button
        className="filter-chip"
        key={`date-${key}`}
        onClick={() =>
          onFiltersChange((current) => ({
            ...current,
            dates: { ...current.dates, [key]: undefined },
          }))
        }
      >
        {label}：{value}
        <X size={12} />
      </button>,
    );
  }
  if (!chips.length) return null;
  return (
    <div className="filter-chip-bar">
      {chips}
      <button
        className="filter-chip clear"
        onClick={() => {
          onClearQuery();
          onClearSelectedGroup();
          onClearAll();
        }}
      >
        清空
      </button>
    </div>
  );
}

function AdvancedFilterDialog({
  currentLanguage,
  fallbackLanguage,
  filters,
  groupRows,
  onClear,
  onClose,
  onDeletePreset,
  onFiltersChange,
  onLoadPreset,
  onPresetNameChange,
  onRenamePreset,
  onSavePreset,
  open,
  presetName,
  presets,
  template,
}: {
  currentLanguage: LanguageCode;
  fallbackLanguage: LanguageCode;
  filters: AdvancedEntryFilterState;
  groupRows: { id: string; label: string; count: number }[];
  onClear: () => void;
  onClose: () => void;
  onDeletePreset: (presetId: string) => void;
  onFiltersChange: AdvancedFiltersSetter;
  onLoadPreset: (presetId: string) => void;
  onPresetNameChange: (value: string) => void;
  onRenamePreset: (presetId: string) => void;
  onSavePreset: () => void;
  open: boolean;
  presetName: string;
  presets: AdvancedFilterPreset[];
  template?: KnowledgeTemplate;
}) {
  if (!open || !template) return null;
  return (
    <div
      className="advanced-filter-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-label="高级筛选" className="advanced-filter-dialog" role="dialog">
        <div className="advanced-filter-dialog-header">
          <div>
            <span>高级筛选</span>
            <strong>{template.name}</strong>
          </div>
          <button className="icon-button neutral" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>
        <div className="advanced-filter-dialog-body">
          <AdvancedFilterPanel
            currentLanguage={currentLanguage}
            fallbackLanguage={fallbackLanguage}
            filters={filters}
            groupRows={groupRows}
            presetName={presetName}
            presets={presets}
            template={template}
            onClear={onClear}
            onDeletePreset={onDeletePreset}
            onFiltersChange={onFiltersChange}
            onLoadPreset={onLoadPreset}
            onPresetNameChange={onPresetNameChange}
            onRenamePreset={onRenamePreset}
            onSavePreset={onSavePreset}
          />
        </div>
      </section>
    </div>
  );
}

function AdvancedFilterPanel({
  currentLanguage,
  fallbackLanguage,
  filters,
  groupRows,
  presetName,
  presets,
  template,
  onClear,
  onDeletePreset,
  onFiltersChange,
  onLoadPreset,
  onPresetNameChange,
  onRenamePreset,
  onSavePreset,
}: {
  currentLanguage: LanguageCode;
  fallbackLanguage: LanguageCode;
  filters: AdvancedEntryFilterState;
  groupRows: { id: string; label: string; count: number }[];
  presetName: string;
  presets: AdvancedFilterPreset[];
  template: KnowledgeTemplate;
  onClear: () => void;
  onDeletePreset: (presetId: string) => void;
  onFiltersChange: AdvancedFiltersSetter;
  onLoadPreset: (presetId: string) => void;
  onPresetNameChange: (value: string) => void;
  onRenamePreset: (presetId: string) => void;
  onSavePreset: () => void;
}) {
  const presetOptions = presets.slice().sort((left, right) =>
    left.name.localeCompare(right.name),
  );
  const selectedPresetId =
    presetOptions.find((preset) => preset.name === presetName)?.id ?? "";
  const editableFields = template.fields.filter((field) => !isGroupField(field));

  function updateFilter(patch: Partial<AdvancedEntryFilterState>) {
    onFiltersChange((current) => ({ ...current, ...patch }));
  }

  function updateFieldFilter(field: FieldDefinition, patch: Partial<AdvancedFieldFilter>) {
    onFiltersChange((current) => {
      const currentFilter = current.fieldFilters[field.id] ?? defaultFieldFilter(field);
      const nextFilter = { ...currentFilter, ...patch, fieldId: field.id };
      if (!fieldFilterIsActive(nextFilter)) {
        const nextFilters = { ...current.fieldFilters };
        delete nextFilters[field.id];
        return { ...current, fieldFilters: nextFilters };
      }
      return {
        ...current,
        fieldFilters: {
          ...current.fieldFilters,
          [field.id]: nextFilter,
        },
      };
    });
  }

  function setFieldOperator(field: FieldDefinition, operatorValue: string) {
    if (!operatorValue) {
      onFiltersChange((current) => {
        const nextFilters = { ...current.fieldFilters };
        delete nextFilters[field.id];
        return { ...current, fieldFilters: nextFilters };
      });
      return;
    }
    updateFieldFilter(field, {
      ...defaultFieldFilter(field),
      operator: operatorValue as AdvancedFieldFilterOperator,
    });
  }

  return (
    <section className="advanced-filter-panel" aria-label="高级筛选">
      <div className="advanced-filter-section preset-section">
        <div className="advanced-filter-heading">
          <strong>常用方案</strong>
          <button onClick={onClear} type="button">
            <RotateCcw size={14} />
            清空
          </button>
        </div>
        <div className="preset-controls preset-load-controls">
          <input
            value={presetName}
            placeholder="方案名称"
            onChange={(event) => onPresetNameChange(event.target.value)}
          />
          <button onClick={onSavePreset} type="button">
            <Save size={14} />
            保存
          </button>
        </div>
        <div className="preset-controls">
          <select
            value={selectedPresetId}
            onChange={(event) => {
              if (event.target.value) onLoadPreset(event.target.value);
            }}
          >
            <option value="">选择已保存方案</option>
            {presetOptions.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
          <button
            disabled={!selectedPresetId}
            onClick={() => selectedPresetId && onRenamePreset(selectedPresetId)}
            type="button"
          >
            改名
          </button>
          <button
            disabled={!selectedPresetId}
            onClick={() => selectedPresetId && onDeletePreset(selectedPresetId)}
            type="button"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="advanced-filter-section">
        <div className="advanced-filter-heading">
          <strong>分组</strong>
        </div>
        {groupRows.length ? (
          <div className="filter-option-list compact">
            {groupRows.map((group) => (
              <label
                className={`filter-check ${
                  filters.groupIds.includes(group.id) ? "checked" : ""
                }`}
                key={group.id}
              >
                <input
                  checked={filters.groupIds.includes(group.id)}
                  type="checkbox"
                  onChange={(event) =>
                    onFiltersChange((current) => ({
                      ...current,
                      groupIds: event.target.checked
                        ? [...new Set([...current.groupIds, group.id])]
                        : current.groupIds.filter((item) => item !== group.id),
                    }))
                  }
                />
                <span>{group.label}</span>
                <em>{group.count}</em>
              </label>
            ))}
          </div>
        ) : (
          <p className="advanced-filter-muted">还没有分组。</p>
        )}
      </div>

      <div className="advanced-filter-section">
        <div className="advanced-filter-heading">
          <strong>完整度</strong>
        </div>
        <div className="filter-option-list">
          {(
            [
              "missingRequired",
              "mostlyEmpty",
              "missingDescription",
              "missingExample",
              "currentLanguageEmpty",
              "anyLanguageIncomplete",
            ] as (keyof AdvancedCompletenessFilter)[]
          ).map((key) => (
            <label
              className={`filter-check ${filters.completeness[key] ? "checked" : ""}`}
              key={key}
            >
              <input
                checked={Boolean(filters.completeness[key])}
                type="checkbox"
                onChange={(event) =>
                  onFiltersChange((current) => ({
                    ...current,
                    completeness: {
                      ...current.completeness,
                      [key]: event.target.checked,
                    },
                  }))
                }
              />
              <span>{completenessLabel(key)}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="advanced-filter-section">
        <div className="advanced-filter-heading">
          <strong>字段</strong>
        </div>
        <div className="field-filter-list">
          {editableFields.map((field) => {
            const filter = filters.fieldFilters[field.id];
            const operator = filter?.operator ?? "";
            const options = fieldOptionsForTemplate(
              field,
              template,
              currentLanguage,
              fallbackLanguage,
            );
            const choiceValues = filter?.values ?? [];
            return (
              <div className="field-filter-row" key={field.id}>
                <label>
                  <span>{field.label}</span>
                  <select
                    value={operator}
                    onChange={(event) => setFieldOperator(field, event.target.value)}
                  >
                    <option value="">不筛选</option>
                    {fieldFilterOperatorsForField(field).map((item) => (
                      <option key={item} value={item}>
                        {fieldFilterOperatorLabels[item]}
                      </option>
                    ))}
                  </select>
                </label>
                {operator &&
                  operator !== "empty" &&
                  operator !== "notEmpty" &&
                  (field.type === "boolean" ? (
                    <select
                      value={filter?.booleanValue ? "true" : "false"}
                      onChange={(event) =>
                        updateFieldFilter(field, {
                          booleanValue: event.target.value === "true",
                        })
                      }
                    >
                      <option value="true">是</option>
                      <option value="false">否</option>
                    </select>
                  ) : field.type === "number" ? (
                    <input
                      type="number"
                      value={filter?.numberValue ?? ""}
                      onChange={(event) =>
                        updateFieldFilter(field, {
                          numberValue:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        })
                      }
                    />
                  ) : field.type === "select" && operator === "equals" ? (
                    <select
                      value={filter?.value ?? ""}
                      onChange={(event) =>
                        updateFieldFilter(field, { value: event.target.value })
                      }
                    >
                      <option value="">请选择</option>
                      {options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "multiselect" ? (
                    <MultiSelectInput
                      emptyText="还没有可选项。"
                      options={options}
                      value={choiceValues}
                      onChange={(values) => updateFieldFilter(field, { values })}
                    />
                  ) : field.type === "tags" ? (
                    <input
                      placeholder="用逗号分隔"
                      value={choiceValues.join("，")}
                      onChange={(event) =>
                        updateFieldFilter(field, {
                          values: splitFilterValues(event.target.value),
                        })
                      }
                    />
                  ) : (
                    <input
                      value={filter?.value ?? ""}
                      onChange={(event) =>
                        updateFieldFilter(field, { value: event.target.value })
                      }
                    />
                  ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="advanced-filter-section">
        <div className="advanced-filter-heading">
          <strong>参数</strong>
        </div>
        <div className="advanced-filter-grid">
          <label>
            <span>参数名</span>
            <input
              value={filters.parameter.name}
              onChange={(event) =>
                updateFilter({
                  parameter: { ...filters.parameter, name: event.target.value },
                })
              }
            />
          </label>
          <label>
            <span>类型</span>
            <input
              value={filters.parameter.type}
              onChange={(event) =>
                updateFilter({
                  parameter: { ...filters.parameter, type: event.target.value },
                })
              }
            />
          </label>
          <label>
            <span>必填</span>
            <select
              value={filters.parameter.required}
              onChange={(event) =>
                updateFilter({
                  parameter: {
                    ...filters.parameter,
                    required: event.target.value as AdvancedParameterFilter["required"],
                  },
                })
              }
            >
              <option value="any">不限</option>
              <option value="hasRequired">有必填参数</option>
              <option value="noRequired">无必填参数</option>
            </select>
          </label>
          <label>
            <span>返回值</span>
            <select
              value={filters.parameter.returns}
              onChange={(event) =>
                updateFilter({
                  parameter: {
                    ...filters.parameter,
                    returns: event.target.value as AdvancedParameterFilter["returns"],
                  },
                })
              }
            >
              <option value="any">不限</option>
              <option value="hasReturns">有返回值</option>
              <option value="missingReturns">缺返回值</option>
            </select>
          </label>
          <label className="wide">
            <span>参数描述</span>
            <select
              value={filters.parameter.description}
              onChange={(event) =>
                updateFilter({
                  parameter: {
                    ...filters.parameter,
                    description:
                      event.target.value as AdvancedParameterFilter["description"],
                  },
                })
              }
            >
              <option value="any">不限</option>
              <option value="hasMissingDescription">有参数缺描述</option>
              <option value="allDescriptionsFilled">参数描述完整</option>
            </select>
          </label>
        </div>
      </div>

      <div className="advanced-filter-section">
        <div className="advanced-filter-heading">
          <strong>图片和时间</strong>
        </div>
        <div className="advanced-filter-grid">
          <label className="wide">
            <span>图片</span>
            <select
              value={filters.media}
              onChange={(event) =>
                updateFilter({ media: event.target.value as AdvancedMediaFilter })
              }
            >
              {Object.entries(mediaFilterLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>创建晚于</span>
            <input
              type="date"
              value={filters.dates.createdFrom ?? ""}
              onChange={(event) =>
                updateFilter({
                  dates: { ...filters.dates, createdFrom: event.target.value },
                })
              }
            />
          </label>
          <label>
            <span>创建早于</span>
            <input
              type="date"
              value={filters.dates.createdTo ?? ""}
              onChange={(event) =>
                updateFilter({
                  dates: { ...filters.dates, createdTo: event.target.value },
                })
              }
            />
          </label>
          <label>
            <span>更新晚于</span>
            <input
              type="date"
              value={filters.dates.updatedFrom ?? ""}
              onChange={(event) =>
                updateFilter({
                  dates: { ...filters.dates, updatedFrom: event.target.value },
                })
              }
            />
          </label>
          <label>
            <span>更新早于</span>
            <input
              type="date"
              value={filters.dates.updatedTo ?? ""}
              onChange={(event) =>
                updateFilter({
                  dates: { ...filters.dates, updatedTo: event.target.value },
                })
              }
            />
          </label>
        </div>
      </div>

    </section>
  );
}

function ExportEntryDialog({
  currentLanguage,
  emptyLanguages,
  onClose,
  onExport,
  open,
}: {
  currentLanguage: LanguageCode;
  emptyLanguages: LanguageEmptyMap;
  onClose: () => void;
  onExport: (language: LanguageCode, exportDir: string) => Promise<boolean>;
  open: boolean;
}) {
  const [selectedLanguage, setSelectedLanguage] =
    useState<LanguageCode>(currentLanguage);
  const [exportDir, setExportDir] = useState("");
  const [busy, setBusy] = useState(false);
  const [choosingDir, setChoosingDir] = useState(false);
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelectedLanguage(currentLanguage);
    setExportDir("");
    setBusy(false);
    setChoosingDir(false);
    setLocalError("");
  }, [currentLanguage, open]);

  if (!open) return null;

  const canExport = Boolean(exportDir.trim()) && !busy;

  async function handleChooseDirectory() {
    setLocalError("");
    setChoosingDir(true);
    try {
      const selected = await chooseExportDirectory();
      if (selected) setExportDir(selected);
    } catch (error) {
      setLocalError(String(error));
    } finally {
      setChoosingDir(false);
    }
  }

  async function handleConfirm() {
    if (!canExport) return;
    setLocalError("");
    setBusy(true);
    const ok = await onExport(selectedLanguage, exportDir.trim());
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <div
      className="export-dialog-overlay"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-label="导出条目" className="export-dialog" role="dialog">
        <div className="export-dialog-header">
          <div>
            <span>导出条目</span>
            <strong>每个条目包含一个 Markdown 和关联资源</strong>
          </div>
          <button aria-label="关闭" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="export-dialog-content">
          <section className="export-section">
            <div className="export-section-heading">
              <span>语言</span>
            </div>
            <div className="export-language-list">
              {supportedLanguages.map((language) => {
                const checked = selectedLanguage === language.code;
                const maybeEmpty = emptyLanguages[language.code];
                return (
                  <label
                    className={`export-language-option ${checked ? "checked" : ""}`}
                    key={language.code}
                  >
                    <input
                      checked={checked}
                      disabled={busy}
                      name="entry-export-language"
                      type="radio"
                      onChange={() => setSelectedLanguage(language.code)}
                    />
                    <span
                      aria-hidden="true"
                      className={`language-flag flag-${language.code}`}
                    />
                    <span>{language.label}</span>
                    {maybeEmpty && <em>可能为空</em>}
                  </label>
                );
              })}
            </div>
          </section>

          <section className="export-section">
            <div className="export-section-heading">
              <span>路径</span>
            </div>
            <div className="export-path-row">
              <div>
                <span>导出到</span>
                <strong>{exportDir || "还没有选择导出路径"}</strong>
              </div>
              <button
                disabled={busy || choosingDir}
                onClick={() => void handleChooseDirectory()}
              >
                <FolderOpen size={16} />
                {choosingDir ? "选择中" : "选择路径"}
              </button>
            </div>
          </section>

          {localError && <p className="export-error">{localError}</p>}
        </div>

        <div className="export-dialog-actions">
          <button disabled={busy} onClick={onClose}>
            取消
          </button>
          <button
            className="setting-primary"
            disabled={!canExport}
            onClick={() => void handleConfirm()}
          >
            <Download size={16} />
            {busy ? "导出中" : "开始导出"}
          </button>
        </div>
      </section>
    </div>
  );
}

function WikiV2ExportDialog({
  entries,
  libraryDir,
  navigationLinks,
  onClose,
  onExport,
  onStatus,
  open,
  templates,
}: {
  entries: KnowledgeEntry[];
  libraryDir: string;
  navigationLinks: NavigationLinksFile;
  onClose: () => void;
  onExport: (exportDir: string) => Promise<boolean>;
  onStatus: (status: Status) => void;
  open: boolean;
  templates: KnowledgeTemplate[];
}) {
  const [identity, setIdentity] = useState<WikiV2IdentityStatus>();
  const [exportDir, setExportDir] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingIdentity, setLoadingIdentity] = useState(false);
  const [localError, setLocalError] = useState("");
  const preparation = useMemo(
    () =>
      open
        ? prepareWikiV2Export({ entries, navigationLinks, templates })
        : undefined,
    [entries, navigationLinks, open, templates],
  );

  useEffect(() => {
    if (!open || !libraryDir) return;
    setExportDir("");
    setLocalError("");
    setLoadingIdentity(true);
    void inspectWikiV2Identity(libraryDir)
      .then(setIdentity)
      .catch((error) => setLocalError(String(error)))
      .finally(() => setLoadingIdentity(false));
  }, [libraryDir, open]);

  if (!open || !preparation) return null;

  const entryKeys = new Set<string>();
  const assetPaths = new Set<string>();
  for (const locale of preparation.request.locales) {
    for (const article of locale.articles) {
      entryKeys.add(article.entryKey);
      for (const asset of article.assets) assetPaths.add(asset.sourcePath);
    }
  }
  const canExport =
    identity?.ready &&
    Boolean(exportDir.trim()) &&
    preparation.errors.length === 0 &&
    !busy;

  async function handleMigrate() {
    setLocalError("");
    setBusy(true);
    try {
      const selected = await chooseWikiIdSeedFile();
      if (!selected) return;
      const next = await migrateWikiV2Identity(
        libraryDir,
        selected.text,
        wikiV2MigrationEntries(templates, entries),
      );
      setIdentity(next);
      onStatus({
        tone: "ok",
        text: `身份迁移完成：${next.identityCount} 条身份记录。`,
      });
    } catch (error) {
      setLocalError(String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleChooseDirectory() {
    setLocalError("");
    try {
      const selected = await chooseExportDirectory();
      if (selected) setExportDir(selected);
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function handleConfirm() {
    if (!canExport) return;
    setBusy(true);
    const ok = await onExport(exportDir.trim());
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <div
      className="export-dialog-overlay"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-label="Unity Exporter V2" className="export-dialog wiki-v2-dialog" role="dialog">
        <div className="export-dialog-header">
          <div>
            <span>完整快照</span>
            <strong>Unity Exporter V2</strong>
          </div>
          <button aria-label="关闭" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="export-dialog-content">
          <section className="export-section">
            <div className="export-section-heading">
              <span>身份表</span>
              {!loadingIdentity && !identity?.ready && (
                <button disabled={busy} onClick={() => void handleMigrate()}>
                  <Upload size={16} />
                  选择 Seed 并迁移
                </button>
              )}
            </div>
            <div className={`wiki-v2-status ${identity?.ready ? "ready" : "blocked"}`}>
              {loadingIdentity ? <RefreshCw size={18} /> : identity?.ready ? <ShieldCheck size={18} /> : <AlertCircle size={18} />}
              <div>
                <strong>
                  {loadingIdentity
                    ? "正在检查身份表"
                    : identity?.ready
                      ? `已就绪 · ${identity.activeCount}/${identity.identityCount}`
                      : "等待 WikiIdSeed.json"}
                </strong>
                <span>{identity?.path ?? "exporter-v2/identities.json"}</span>
              </div>
            </div>
          </section>

          <section className="export-section">
            <div className="export-section-heading">
              <span>语言快照</span>
              <strong>
                {entryKeys.size} 个条目 · {assetPaths.size} 个资源 · 分类 {preparation.categoryCounts.level1}/
                {preparation.categoryCounts.level2}/{preparation.categoryCounts.level3}
              </strong>
            </div>
            <div className="wiki-v2-locale-grid">
              {wikiV2Locales.map(({ locale }) => {
                const packageDraft = preparation.request.locales.find((item) => item.locale === locale);
                return (
                  <div key={locale}>
                    <strong>{locale}</strong>
                    <span>{packageDraft?.articles.length ?? 0}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="export-section">
            <div className="export-section-heading"><span>输出父目录</span></div>
            <div className="export-path-row">
              <div>
                <span>导出到</span>
                <strong>{exportDir || "尚未选择"}</strong>
              </div>
              <button disabled={busy} onClick={() => void handleChooseDirectory()}>
                <FolderOpen size={16} />
                选择路径
              </button>
            </div>
          </section>

          {(preparation.errors.length > 0 || preparation.warnings.length > 0) && (
            <div className="wiki-v2-messages">
              {preparation.errors.map((message) => <p className="error" key={message}>{message}</p>)}
              {preparation.warnings.map((message) => <p key={message}>{message}</p>)}
            </div>
          )}
          {localError && <p className="export-error">{localError}</p>}
        </div>
        <div className="export-dialog-actions">
          <button disabled={busy} onClick={onClose}>取消</button>
          <button className="setting-primary" disabled={!canExport} onClick={() => void handleConfirm()}>
            <Boxes size={16} />
            发布十语言快照
          </button>
        </div>
      </section>
    </div>
  );
}

function TemplateExportDialog({
  currentLanguage,
  entries,
  fallbackLanguage,
  kind,
  onClose,
  onExport,
  open,
  template,
}: {
  currentLanguage: LanguageCode;
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  kind?: StructuredExportKind;
  onClose: () => void;
  onExport: (
    kind: StructuredExportKind,
    languages: LanguageCode[],
    groupIds: string[],
    exportPath: string,
  ) => Promise<boolean>;
  open: boolean;
  template?: KnowledgeTemplate;
}) {
  const [selectedLanguages, setSelectedLanguages] = useState<LanguageCode[]>([
    currentLanguage,
  ]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [exportPath, setExportPath] = useState("");
  const [busy, setBusy] = useState(false);
  const [choosingPath, setChoosingPath] = useState(false);
  const [localError, setLocalError] = useState("");

  const visibleTemplate = useMemo(
    () =>
      template
        ? localizeTemplate(template, currentLanguage, fallbackLanguage)
        : undefined,
    [currentLanguage, fallbackLanguage, template],
  );

  const groupChoices = useMemo(() => {
    if (!visibleTemplate) return [];
    const counts = new Map<string, number>();
    let ungroupedCount = 0;
    for (const entry of entries) {
      const groupIds = entry.groupIds ?? [];
      if (!entryHasGroupAtLevel(visibleTemplate, entry, 1)) {
        ungroupedCount += 1;
      }
      for (const groupId of groupIds) {
        counts.set(groupId, (counts.get(groupId) ?? 0) + 1);
      }
    }
    const hasHierarchy = (visibleTemplate.groupOptions ?? []).some(
      (group) => group.level === 1 || group.level === 2,
    );
    return [
      ...(visibleTemplate.groupOptions ?? []).map((group) => ({
        count: counts.get(group.id) ?? 0,
        id: group.id,
        label: hasHierarchy
          ? `${groupOptionLevel(group) === 1 ? "一级" : "二级"} · ${groupOptionLabel(
              group,
              currentLanguage,
              fallbackLanguage,
            )}`
          : groupOptionLabel(group, currentLanguage, fallbackLanguage),
      })),
      {
        count: ungroupedCount,
        id: ungroupedGroupId,
        label: "未分组",
      },
    ];
  }, [currentLanguage, entries, fallbackLanguage, visibleTemplate]);

  useEffect(() => {
    if (!open || !template) return;
    setSelectedLanguages([currentLanguage]);
    setSelectedGroupIds([
      ...(template.groupOptions ?? []).map((group) => group.id),
      ungroupedGroupId,
    ]);
    setExportPath("");
    setBusy(false);
    setChoosingPath(false);
    setLocalError("");
  }, [currentLanguage, open, template]);

  if (!open || !kind || !template || !visibleTemplate) return null;

  const exportKind = kind;
  const exportTemplate = visibleTemplate;
  const title = exportKind === "excel" ? "导出 Excel" : "导出 Docx";
  const pathLabel = exportKind === "excel" ? "导出文件" : "导出文件夹";
  const pathValue =
    exportPath ||
    (exportKind === "excel" ? "还没有选择文件" : "还没有选择文件夹");
  const canExport =
    selectedLanguages.length > 0 &&
    selectedGroupIds.length > 0 &&
    Boolean(exportPath.trim()) &&
    !busy;

  function toggleLanguage(language: LanguageCode) {
    setSelectedLanguages((current) =>
      current.includes(language)
        ? current.filter((item) => item !== language)
        : [...current, language],
    );
  }

  function toggleGroup(groupId: string) {
    setSelectedGroupIds((current) =>
      current.includes(groupId)
        ? current.filter((item) => item !== groupId)
        : [...current, groupId],
    );
  }

  async function handleChoosePath() {
    setLocalError("");
    setChoosingPath(true);
    try {
      if (exportKind === "excel") {
        const selected = await chooseExportFile(
          safeExportFileName(exportTemplate.name, "xlsx"),
          "选择 Excel 导出文件",
          "xlsx",
        );
        if (selected) setExportPath(ensurePathExtension(selected, "xlsx"));
      } else {
        const selected = await chooseExportDirectory();
        if (selected) setExportPath(selected);
      }
    } catch (error) {
      setLocalError(String(error));
    } finally {
      setChoosingPath(false);
    }
  }

  async function handleConfirm() {
    if (!canExport) return;
    setLocalError("");
    setBusy(true);
    const ok = await onExport(
      exportKind,
      selectedLanguages,
      selectedGroupIds,
      exportPath.trim(),
    );
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <div
      className="export-dialog-overlay"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-label={title} className="export-dialog template-export-dialog" role="dialog">
        <div className="export-dialog-header">
          <div>
            <span>{exportKind === "excel" ? "Excel" : "Docx"}</span>
            <strong>{exportTemplate.name}</strong>
          </div>
          <button aria-label="关闭" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="export-dialog-content">
          <section className="export-section">
            <div className="export-section-heading">
              <span>语言</span>
              <div className="dialog-heading-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    setSelectedLanguages(
                      supportedLanguages.map((item) => item.code),
                    )
                  }
                >
                  全选
                </button>
                <button disabled={busy} onClick={() => setSelectedLanguages([])}>
                  清空
                </button>
              </div>
            </div>
            <div className="export-language-list">
              {supportedLanguages.map((language) => {
                const checked = selectedLanguages.includes(language.code);
                return (
                  <label
                    className={`export-language-option ${checked ? "checked" : ""}`}
                    key={language.code}
                  >
                    <input
                      checked={checked}
                      disabled={busy}
                      type="checkbox"
                      onChange={() => toggleLanguage(language.code)}
                    />
                    <span
                      aria-hidden="true"
                      className={`language-flag flag-${language.code}`}
                    />
                    <span>{language.label}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="export-section">
            <div className="export-section-heading">
              <span>分组</span>
              <div className="dialog-heading-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    setSelectedGroupIds(groupChoices.map((group) => group.id))
                  }
                >
                  全选
                </button>
                <button disabled={busy} onClick={() => setSelectedGroupIds([])}>
                  清空
                </button>
              </div>
            </div>
            <div className="export-group-list">
              {groupChoices.map((group) => {
                const checked = selectedGroupIds.includes(group.id);
                return (
                  <label
                    className={`export-group-option ${checked ? "checked" : ""}`}
                    key={group.id}
                  >
                    <input
                      checked={checked}
                      disabled={busy}
                      type="checkbox"
                      onChange={() => toggleGroup(group.id)}
                    />
                    <span>{group.label}</span>
                    <em>{group.count}</em>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="export-section">
            <div className="export-section-heading">
              <span>路径</span>
            </div>
            <div className="export-path-row">
              <div>
                <span>{pathLabel}</span>
                <strong>{pathValue}</strong>
              </div>
              <button
                disabled={busy || choosingPath}
                onClick={() => void handleChoosePath()}
              >
                <FolderOpen size={16} />
                {choosingPath ? "选择中" : "选择路径"}
              </button>
            </div>
          </section>

          {localError && <p className="export-error">{localError}</p>}
        </div>

        <div className="export-dialog-actions">
          <button disabled={busy} onClick={onClose}>
            取消
          </button>
          <button
            className="setting-primary"
            disabled={!canExport}
            onClick={() => void handleConfirm()}
          >
            <Download size={16} />
            {busy ? "导出中" : "开始导出"}
          </button>
        </div>
      </section>
    </div>
  );
}

function UnsavedChangesDialog({
  onChoose,
  open,
  scope,
}: {
  onChoose: (choice: UnsavedChoice) => void;
  open: boolean;
  scope?: UnsavedScope;
}) {
  if (!open) return null;
  return (
    <div className="unsaved-overlay">
      <section aria-label="没有保存" className="unsaved-dialog" role="dialog">
        <div>
          <span>{scope === "template" ? "知识类型" : "知识"}</span>
          <strong>没有保存</strong>
          <p>当前修改还没有保存。请选择下一步操作。</p>
        </div>
        <div className="unsaved-actions">
          <button onClick={() => onChoose("cancel")}>取消</button>
          <button className="setting-primary" onClick={() => onChoose("save")}>
            保存继续
          </button>
          <button className="danger-ghost" onClick={() => onChoose("discard")}>
            不保存继续
          </button>
        </div>
      </section>
    </div>
  );
}

function DeleteConfirmationDialog({
  confirmation,
  onCancel,
  onConfirm,
  open,
}: {
  confirmation?: DeleteConfirmation;
  onCancel: () => void;
  onConfirm: () => void;
  open: boolean;
}) {
  if (!open || !confirmation) return null;
  const isTemplate = confirmation.kind === "template";
  const title = confirmation.unsaved
    ? "放弃未保存的知识类型"
    : isTemplate
      ? "删除知识类型"
      : "删除条目";
  const warning = confirmation.unsaved
    ? "这个知识类型还没有保存，放弃后当前编辑内容会丢失。"
    : isTemplate && confirmation.relatedCount
      ? `同时会永久删除该类型下的 ${confirmation.relatedCount} 个条目。`
      : confirmation.kind === "entry"
        ? "删除后会从 Unity V2 完整快照中移除并保留身份墓碑；仍需查阅的旧内容请改为“已弃用”。"
        : "删除后无法恢复。";
  return (
    <div className="delete-confirm-overlay">
      <section
        aria-label={title}
        aria-modal="true"
        className="delete-confirm-dialog"
        role="alertdialog"
      >
        <div className="delete-confirm-heading">
          <AlertCircle size={20} />
          <div>
            <span>{isTemplate ? "知识类型" : "知识条目"}</span>
            <strong>{title}</strong>
          </div>
        </div>
        <p>
          确定要删除“<strong>{confirmation.name}</strong>”吗？
        </p>
        <small>{warning}</small>
        <div className="delete-confirm-actions">
          <button onClick={onCancel}>
            <X size={16} />
            取消
          </button>
          <button className="delete-confirm-primary" onClick={onConfirm}>
            <Trash2 size={16} />
            {confirmation.unsaved ? "放弃" : "确认删除"}
          </button>
        </div>
      </section>
    </div>
  );
}

function TemplateEditorDialog({
  draftTemplate,
  emptyLanguages,
  iconSrc,
  language,
  onAddField,
  onClearIcon,
  onClose,
  onCopyTemplate,
  onDeleteTemplate,
  onReorderField,
  onRemoveField,
  onSaveTemplate,
  onSelectLanguage,
  onUploadIcon,
  onUpdateDraft,
  onUpdateField,
  open,
}: {
  draftTemplate?: KnowledgeTemplate;
  emptyLanguages: LanguageEmptyMap;
  iconSrc: string;
  language: LanguageCode;
  onAddField: () => void;
  onClearIcon: () => void;
  onClose: () => void;
  onCopyTemplate: () => void;
  onDeleteTemplate: () => void;
  onReorderField: (fromIndex: number, toIndex: number) => void;
  onRemoveField: (index: number) => void;
  onSaveTemplate: () => void;
  onSelectLanguage: (language: LanguageCode) => void;
  onUploadIcon: () => void;
  onUpdateDraft: (patch: Partial<KnowledgeTemplate>) => void;
  onUpdateField: (index: number, patch: Partial<FieldDefinition>) => void;
  open: boolean;
}) {
  if (!open) return null;

  return (
    <div className="template-dialog-overlay">
      <section
        aria-label="编辑知识类型"
        className="template-dialog"
        role="dialog"
      >
        <div className="template-dialog-header">
          <div>
            <span>知识类型</span>
            <strong>{draftTemplate?.name ?? "编辑知识类型"}</strong>
          </div>
          <div className="dialog-heading-actions">
            <LanguageSelect
              emptyLanguages={emptyLanguages}
              value={language}
              onChange={onSelectLanguage}
            />
            <button className="icon-button neutral" onClick={onClose} title="关闭">
              <X size={18} />
            </button>
          </div>
        </div>
        <TemplateDesigner
          draftTemplate={draftTemplate}
          iconSrc={iconSrc}
          onAddField={onAddField}
          onClearIcon={onClearIcon}
          onCopyTemplate={onCopyTemplate}
          onDeleteTemplate={onDeleteTemplate}
          onReorderField={onReorderField}
          onRemoveField={onRemoveField}
          onSaveTemplate={onSaveTemplate}
          onUploadIcon={onUploadIcon}
          onUpdateDraft={onUpdateDraft}
          onUpdateField={onUpdateField}
        />
      </section>
    </div>
  );
}

function LocalBackupDialog({
  backupState,
  busy,
  loading,
  onClose,
  onCreate,
  onDelete,
  onRestore,
  open,
}: {
  backupState: LocalBackupState;
  busy: boolean;
  loading: boolean;
  onClose: () => void;
  onCreate: (label: string) => Promise<boolean>;
  onDelete: (snapshot: LocalBackupSnapshot) => Promise<boolean>;
  onRestore: (snapshot: LocalBackupSnapshot) => Promise<boolean>;
  open: boolean;
}) {
  const [label, setLabel] = useState("");
  const [deleteCandidate, setDeleteCandidate] =
    useState<LocalBackupSnapshot>();
  const [restoreCandidate, setRestoreCandidate] =
    useState<LocalBackupSnapshot>();

  useEffect(() => {
    if (!open) {
      setDeleteCandidate(undefined);
      setRestoreCandidate(undefined);
    }
  }, [open]);

  if (!open) return null;

  async function saveCurrentVersion() {
    if (await onCreate(label)) setLabel("");
  }

  async function confirmRestore() {
    if (!restoreCandidate) return;
    if (await onRestore(restoreCandidate)) setRestoreCandidate(undefined);
  }

  async function confirmDelete() {
    if (!deleteCandidate) return;
    if (await onDelete(deleteCandidate)) setDeleteCandidate(undefined);
  }

  return (
    <>
      <div className="local-backup-overlay">
        <section
          aria-label="本地备份"
          aria-modal="true"
          className="local-backup-dialog"
          role="dialog"
        >
          <header className="local-backup-header">
            <div>
              <span>本地资料库</span>
              <strong>备份版本线</strong>
            </div>
            <button
              className="icon-button neutral"
              disabled={busy}
              onClick={onClose}
              title="关闭"
            >
              <X size={18} />
            </button>
          </header>

          <div className="local-backup-create">
            <label>
              <span>版本说明</span>
              <input
                disabled={busy}
                maxLength={120}
                placeholder="例如：补全瓦片说明"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) void saveCurrentVersion();
                }}
              />
            </label>
            <button
              className="local-backup-primary"
              disabled={busy || loading}
              onClick={() => void saveCurrentVersion()}
            >
              <DatabaseBackup size={17} />
              {busy ? "处理中" : "保存并推送"}
            </button>
          </div>

          <div className="local-backup-location" title={backupState.backupRoot}>
            <ShieldCheck size={15} />
            <span>{backupState.backupRoot || "备份目录将在首次保存时创建"}</span>
          </div>

          <div className="local-backup-timeline">
            {loading ? (
              <div className="local-backup-empty">正在读取本地版本...</div>
            ) : backupState.snapshots.length === 0 ? (
              <div className="local-backup-empty">还没有本地版本。</div>
            ) : (
              backupState.snapshots.map((snapshot) => (
                <div className="local-backup-row" key={snapshot.id}>
                  <span className="local-backup-node" aria-hidden="true" />
                  <div className="local-backup-row-main">
                    <div>
                      <strong>{snapshot.label}</strong>
                      {snapshot.automatic && <em>应急</em>}
                    </div>
                    <span>{formatDate(new Date(snapshot.createdAt).toISOString())}</span>
                    <small>
                      {snapshot.fileCount.toLocaleString("zh-CN")} 个文件 · {formatBytes(snapshot.totalBytes)}
                    </small>
                  </div>
                  <div className="local-backup-row-actions">
                    <button
                      disabled={busy}
                      onClick={() => {
                        setDeleteCandidate(undefined);
                        setRestoreCandidate(snapshot);
                      }}
                    >
                      <ArchiveRestore size={16} />
                      回退
                    </button>
                    <button
                      aria-label={`删除版本 ${snapshot.label}`}
                      className="icon-button danger-ghost local-backup-delete-trigger"
                      disabled={busy}
                      onClick={() => {
                        setRestoreCandidate(undefined);
                        setDeleteCandidate(snapshot);
                      }}
                      title="删除此版本"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {restoreCandidate && (
        <div className="local-backup-confirm-overlay">
          <section
            aria-label="确认回退本地版本"
            aria-modal="true"
            className="local-backup-confirm"
            role="alertdialog"
          >
            <div className="local-backup-confirm-heading">
              <ArchiveRestore size={21} />
              <div>
                <span>本地回退</span>
                <strong>回退到“{restoreCandidate.label}”</strong>
              </div>
            </div>
            <p>当前资料库会先保存为应急版本，目标版本校验通过后才会替换当前目录。</p>
            <div className="local-backup-confirm-actions">
              <button disabled={busy} onClick={() => setRestoreCandidate(undefined)}>
                <X size={16} />
                取消
              </button>
              <button
                className="local-backup-restore"
                disabled={busy}
                onClick={() => void confirmRestore()}
              >
                <ArchiveRestore size={16} />
                {busy ? "正在回退" : "确认回退"}
              </button>
            </div>
          </section>
        </div>
      )}

      {deleteCandidate && (
        <div className="local-backup-confirm-overlay">
          <section
            aria-label="确认删除本地版本"
            aria-modal="true"
            className="local-backup-confirm local-backup-delete-confirm"
            role="alertdialog"
          >
            <div className="local-backup-confirm-heading">
              <Trash2 size={21} />
              <div>
                <span>永久删除</span>
                <strong>删除“{deleteCandidate.label}”</strong>
              </div>
            </div>
            <p>只会删除这个备份版本，不会修改当前资料库。删除后无法恢复。</p>
            <div className="local-backup-confirm-actions">
              <button disabled={busy} onClick={() => setDeleteCandidate(undefined)}>
                <X size={16} />
                取消
              </button>
              <button
                className="local-backup-delete"
                disabled={busy}
                onClick={() => void confirmDelete()}
              >
                <Trash2 size={16} />
                {busy ? "正在删除" : "确认删除"}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function NavigationLinksDialog({
  entries,
  fallbackLanguage,
  language,
  navigationLinks,
  open,
  templates,
  onClose,
  onSave,
  onStatus,
}: {
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  navigationLinks: NavigationLinksFile;
  open: boolean;
  templates: KnowledgeTemplate[];
  onClose: () => void;
  onSave: (navigationLinks: NavigationLinksFile) => Promise<unknown>;
  onStatus: (status: Status) => void;
}) {
  const [draft, setDraft] = useState<NavigationLinksFile>(() => emptyNavigationLinks());
  const [selectedRuleId, setSelectedRuleId] = useState("");
  const [targetQuery, setTargetQuery] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next = normalizeNavigationLinks(
      JSON.parse(JSON.stringify(navigationLinks)),
    );
    setDraft(next);
    setSelectedRuleId((current) =>
      next.rules.some((rule) => rule.id === current)
        ? current
        : next.rules[0]?.id ?? "",
    );
  }, [navigationLinks, open]);

  useEffect(() => setTargetQuery(""), [selectedRuleId]);

  const issues = useMemo(
    () => navigationLinkIssues(draft, entries),
    [draft, entries],
  );
  const issuesByRule = useMemo(() => {
    const result = new Map<string, typeof issues>();
    for (const issue of issues) {
      const current = result.get(issue.ruleId) ?? [];
      current.push(issue);
      result.set(issue.ruleId, current);
    }
    return result;
  }, [issues]);
  const selectedRule = draft.rules.find((rule) => rule.id === selectedRuleId);
  const targetTemplate = templates.find(
    (template) => template.id === selectedRule?.targetTemplateId,
  );
  const targetEntries = entries.filter(
    (entry) => entry.templateId === selectedRule?.targetTemplateId,
  );
  const visibleTargetEntries = targetEntries.filter((entry) => {
    if (entry.id === selectedRule?.targetEntryId) return true;
    const query = targetQuery.trim().toLocaleLowerCase();
    if (!query) return true;
    if (entry.id.toLocaleLowerCase().includes(query)) return true;
    if (!targetTemplate) return false;
    const localizedTemplate = localizeTemplate(
      targetTemplate,
      language,
      fallbackLanguage,
    );
    const localizedEntry = localizeEntry(
      entry,
      language,
      fallbackLanguage,
      targetTemplate,
    );
    return entryTitle(localizedTemplate, localizedEntry)
      .toLocaleLowerCase()
      .includes(query);
  });

  if (!open) return null;

  function updateRule(patch: Partial<NavigationLinkRule>) {
    if (!selectedRule) return;
    setDraft((current) => ({
      ...current,
      rules: current.rules.map((rule) =>
        rule.id === selectedRule.id ? { ...rule, ...patch } : rule,
      ),
    }));
  }

  function addRule() {
    const targetTemplate = templates.find((template) =>
      entries.some((entry) => entry.templateId === template.id),
    );
    const targetEntry = entries.find(
      (entry) => entry.templateId === targetTemplate?.id,
    );
    if (!targetTemplate || !targetEntry) return;
    const localizedTemplate = localizeTemplate(
      targetTemplate,
      language,
      fallbackLanguage,
    );
    const localizedEntry = localizeEntry(
      targetEntry,
      language,
      fallbackLanguage,
      targetTemplate,
    );
    const rule: NavigationLinkRule = {
      id: makeId("link"),
      targetTemplateId: targetTemplate.id,
      targetEntryId: targetEntry.id,
      aliases: { [language]: [entryTitle(localizedTemplate, localizedEntry)] },
      sourceTemplateIds: [],
      enabled: true,
    };
    setDraft((current) => ({ ...current, rules: [...current.rules, rule] }));
    setSelectedRuleId(rule.id);
  }

  function deleteSelectedRule() {
    if (!selectedRule) return;
    const remaining = draft.rules.filter((rule) => rule.id !== selectedRule.id);
    setDraft((current) => ({ ...current, rules: remaining }));
    setSelectedRuleId(remaining[0]?.id ?? "");
  }

  async function saveDraft() {
    setBusy(true);
    try {
      await onSave(draft);
      onClose();
    } catch (error) {
      onStatus({ tone: "warn", text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function importDraft() {
    setBusy(true);
    try {
      const selected = await chooseNavigationLinksFile();
      if (!selected) return;
      const next = parseNavigationLinksFile(selected.text);
      if (
        draft.rules.length > 0 &&
        !window.confirm("导入会替换当前编辑中的链接表，是否继续？")
      ) {
        return;
      }
      setDraft(next);
      setSelectedRuleId(next.rules[0]?.id ?? "");
      onStatus({
        tone: "ok",
        text: `已从 ${selected.fileName} 导入 ${next.rules.length} 条规则，保存后生效。`,
      });
    } catch (error) {
      onStatus({ tone: "warn", text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function exportDraft() {
    setBusy(true);
    try {
      const fileName = "navigation-links.json";
      const path = await chooseExportFile(fileName, "导出导航链接表", "json");
      if (!path) return;
      const content = serializeNavigationLinksFile(draft);
      await saveExportFile(
        path,
        fileName,
        new TextEncoder().encode(content),
        "application/json;charset=utf-8",
      );
      onStatus({ tone: "ok", text: `链接表已导出到 ${path}` });
    } catch (error) {
      onStatus({ tone: "warn", text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="navigation-links-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section aria-label="导航链接管理" className="navigation-links-dialog" role="dialog">
        <header className="navigation-links-header">
          <div>
            <span>资料库导航</span>
            <strong>链接规则</strong>
          </div>
          <div className="button-row">
            <button disabled={busy} onClick={() => void importDraft()}>
              <Upload size={16} />
              导入
            </button>
            <button disabled={busy} onClick={() => void exportDraft()}>
              <Download size={16} />
              导出
            </button>
            <button disabled={!entries.length || busy} onClick={addRule}>
              <Plus size={16} />
              新增规则
            </button>
            <button className="icon-button neutral" disabled={busy} onClick={onClose} title="关闭">
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="navigation-links-body">
          <aside className="navigation-links-list">
            {draft.rules.map((rule) => {
              const aliases = rule.aliases[language]?.length
                ? rule.aliases[language]
                : rule.aliases[fallbackLanguage] ?? [];
              const ruleIssues = issuesByRule.get(rule.id) ?? [];
              return (
                <button
                  className={selectedRuleId === rule.id ? "active" : ""}
                  key={rule.id}
                  onClick={() => setSelectedRuleId(rule.id)}
                >
                  <span>
                    <strong>{aliases.join("、") || "未填写别名"}</strong>
                    <small>{rule.targetEntryId}</small>
                  </span>
                  <em className={ruleIssues.length ? "warn" : rule.enabled ? "ok" : "off"}>
                    {ruleIssues.length ? ruleIssues.length : rule.enabled ? "启用" : "停用"}
                  </em>
                </button>
              );
            })}
            {!draft.rules.length && (
              <div className="navigation-links-empty">还没有链接规则。</div>
            )}
          </aside>
          <main className="navigation-links-editor">
            {selectedRule ? (
              <>
                <div className="navigation-links-fields">
                  <label className="wide">
                    <span>{languageName(language)}别名</span>
                    <textarea
                      placeholder="多个别名使用逗号或换行分隔"
                      value={(selectedRule.aliases[language] ?? []).join("，")}
                      onChange={(event) =>
                        updateRule({
                          aliases: {
                            ...selectedRule.aliases,
                            [language]: event.target.value
                              .split(/[，,\n]/)
                              .map((value) => value.trim())
                              .filter(Boolean),
                          },
                        })
                      }
                    />
                  </label>
                  <label>
                    <span>目标知识类型</span>
                    <select
                      value={selectedRule.targetTemplateId}
                      onChange={(event) => {
                        const templateId = event.target.value;
                        setTargetQuery("");
                        updateRule({
                          targetTemplateId: templateId,
                          targetEntryId:
                            entries.find((entry) => entry.templateId === templateId)?.id ?? "",
                        });
                      }}
                    >
                      {templates
                        .filter((template) =>
                          entries.some((entry) => entry.templateId === template.id),
                        )
                        .map((template) => (
                        <option key={template.id} value={template.id}>
                          {localizeTemplate(template, language, fallbackLanguage).name}
                        </option>
                        ))}
                    </select>
                  </label>
                  <label className="navigation-target-picker">
                    <span>目标条目</span>
                    <input
                      aria-label="搜索目标条目"
                      placeholder="搜索名称或 ID"
                      value={targetQuery}
                      onChange={(event) => setTargetQuery(event.target.value)}
                    />
                    <select
                      aria-label="目标条目"
                      value={selectedRule.targetEntryId}
                      onChange={(event) => updateRule({ targetEntryId: event.target.value })}
                    >
                      {visibleTargetEntries.map((entry) => {
                        const localizedTemplate = targetTemplate
                          ? localizeTemplate(targetTemplate, language, fallbackLanguage)
                          : undefined;
                        const localizedEntry = targetTemplate
                          ? localizeEntry(
                              entry,
                              language,
                              fallbackLanguage,
                              targetTemplate,
                            )
                          : entry;
                        return (
                          <option key={entry.id} value={entry.id}>
                            {localizedTemplate
                              ? entryTitle(localizedTemplate, localizedEntry)
                              : entry.title} ({entry.id})
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <label>
                    <span>生效范围</span>
                    <select
                      value={selectedRule.sourceTemplateIds.length ? "specific" : "all"}
                      onChange={(event) =>
                        updateRule({
                          sourceTemplateIds:
                            event.target.value === "all" ? [] : [templates[0]?.id ?? ""].filter(Boolean),
                        })
                      }
                    >
                      <option value="all">所有知识类型</option>
                      <option value="specific">指定知识类型</option>
                    </select>
                  </label>
                  <label className="navigation-links-enabled">
                    <input
                      checked={selectedRule.enabled}
                      onChange={(event) => updateRule({ enabled: event.target.checked })}
                      type="checkbox"
                    />
                    <span>启用规则</span>
                  </label>
                </div>
                {selectedRule.sourceTemplateIds.length > 0 && (
                  <div className="navigation-links-scope">
                    {templates.map((template) => (
                      <label key={template.id}>
                        <input
                          checked={selectedRule.sourceTemplateIds.includes(template.id)}
                          onChange={(event) =>
                            updateRule({
                              sourceTemplateIds: event.target.checked
                                ? [...selectedRule.sourceTemplateIds, template.id]
                                : selectedRule.sourceTemplateIds.filter((id) => id !== template.id),
                            })
                          }
                          type="checkbox"
                        />
                        <span>{localizeTemplate(template, language, fallbackLanguage).name}</span>
                      </label>
                    ))}
                  </div>
                )}
                {(issuesByRule.get(selectedRule.id) ?? []).map((issue) => (
                  <div className="navigation-link-issue" key={`${issue.tone}-${issue.message}`}>
                    <AlertCircle size={15} />
                    {issue.message}
                  </div>
                ))}
                <div className="navigation-links-editor-actions">
                  <button className="danger-ghost" disabled={busy} onClick={deleteSelectedRule}>
                    <Trash2 size={16} />
                    删除规则
                  </button>
                </div>
              </>
            ) : (
              <div className="navigation-links-empty">选择或新增一条链接规则。</div>
            )}
          </main>
        </div>
        <footer className="navigation-links-footer">
          <span>{draft.rules.length} 条规则 · {issues.length} 个问题</span>
          <button className="source-update-primary" disabled={busy} onClick={() => void saveDraft()}>
            <Save size={16} />
            保存链接表
          </button>
        </footer>
      </section>
    </div>
  );
}

function AiProposalDialog({
  entries,
  navigationLinks,
  open,
  review,
  templates,
  onApplyAll,
  onClear,
  onClose,
  onImport,
  onResolve,
  onStatus,
}: {
  entries: KnowledgeEntry[];
  navigationLinks: NavigationLinksFile;
  open: boolean;
  review?: AiProposalReview;
  templates: KnowledgeTemplate[];
  onApplyAll: () => Promise<unknown>;
  onClear: () => void;
  onClose: () => void;
  onImport: () => Promise<unknown>;
  onResolve: (itemId: string, action: "apply" | "ignore") => Promise<unknown>;
  onStatus: (status: Status) => void;
}) {
  const [filter, setFilter] = useState<AiProposalFilter>("all");
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = useMemo(
    () =>
      (review?.items ?? []).filter(
        (item) => filter === "all" || item.kind === filter,
      ),
    [filter, review],
  );
  const selected = rows.find((item) => item.id === selectedId) ?? rows[0];
  const pending = review?.items.filter((item) => item.status === "pending").length ?? 0;
  const applied = review?.items.filter((item) => item.status === "applied").length ?? 0;
  const ignored = review?.items.filter((item) => item.status === "ignored").length ?? 0;
  const conflict = selected
    ? aiProposalItemConflict(selected, templates, entries, navigationLinks)
    : undefined;

  useEffect(() => {
    if (!open) return;
    if (!rows.some((item) => item.id === selectedId)) {
      setSelectedId(rows[0]?.id ?? "");
    }
  }, [open, rows, selectedId]);

  if (!open) return null;

  async function runAction(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onStatus({ tone: "warn", text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  const filters: Array<{ id: AiProposalFilter; label: string }> = [
    { id: "all", label: "全部" },
    { id: "template", label: "知识类型" },
    { id: "entry", label: "条目" },
    { id: "navigation", label: "导航" },
  ];

  return (
    <div className="source-update-overlay ai-proposal-overlay">
      <section className="source-update-dialog ai-proposal-dialog" aria-label="AI 提案审核">
        <header className="source-update-header">
          <div>
            <span>人工维护</span>
            <strong>AI 提案审核</strong>
          </div>
          <div className="button-row">
            <button
              disabled={busy}
              onClick={() => {
                if (review && pending > 0 && !window.confirm("导入新文件会替换当前未完成的审核记录，是否继续？")) return;
                void runAction(onImport);
              }}
            >
              <Upload size={16} />
              导入 JSON
            </button>
            {review && (
              <button
                className="danger-ghost"
                disabled={busy}
                onClick={() => {
                  if (pending > 0 && !window.confirm("清除后未处理项目将不再显示，是否继续？")) return;
                  onClear();
                }}
              >
                <Trash2 size={16} />
                清除
              </button>
            )}
            <button className="icon-button neutral" onClick={onClose} title="关闭">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="source-update-filters ai-proposal-filters">
          {filters.map((item) => (
            <button
              className={filter === item.id ? "active" : ""}
              disabled={!review}
              key={item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
          {review && pending > 0 && (
            <div className="source-update-batch-actions">
              <button
                className="source-update-primary"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`确认应用全部 ${pending} 个待处理项目？桌面版会先自动创建本地备份。`)) return;
                  void runAction(onApplyAll);
                }}
              >
                <Check size={16} />
                应用全部待处理
              </button>
            </div>
          )}
        </div>

        {!review ? (
          <div className="ai-proposal-welcome">
            <Sparkles size={28} />
            <strong>还没有导入 AI 提案</strong>
            <button className="source-update-primary" disabled={busy} onClick={() => void runAction(onImport)}>
              <Upload size={16} />
              选择 proposal.json
            </button>
          </div>
        ) : (
          <div className="source-update-body">
            <aside className="source-update-list">
              <div className="ai-proposal-package-meta">
                <strong>{review.sourceName}</strong>
                <span>{review.proposalType}</span>
              </div>
              {rows.map((item) => (
                <button
                  className={selected?.id === item.id ? "active" : ""}
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className={`source-update-list-icon ${item.status}`}>
                    {item.status === "applied" ? (
                      <Check size={17} />
                    ) : item.status === "ignored" ? (
                      <CircleSlash2 size={17} />
                    ) : item.kind === "template" ? (
                      <LayoutTemplate size={17} />
                    ) : item.kind === "navigation" ? (
                      <Link2 size={17} />
                    ) : (
                      <FileText size={17} />
                    )}
                  </span>
                  <span>
                    <strong>{item.title}</strong>
                    <small>{aiProposalKindLabel(item.kind)} · {aiProposalActionLabel(item.action)}</small>
                  </span>
                  <em>{aiProposalStatusLabel(item.status)}</em>
                </button>
              ))}
              {!rows.length && <div className="source-update-empty">当前筛选没有项目。</div>}
            </aside>

            <main className="source-update-detail">
              {selected ? (
                <>
                  <div className="source-update-title-row">
                    <div>
                      <span>{aiProposalKindLabel(selected.kind)} · {aiProposalActionLabel(selected.action)}</span>
                      <h2>{selected.title}</h2>
                    </div>
                    <span className={`source-update-state ${selected.status}`}>
                      {aiProposalStatusLabel(selected.status)}
                    </span>
                  </div>

                  <div className="source-update-metrics ai-proposal-metrics">
                    <div><span>待处理</span><strong>{pending}</strong></div>
                    <div><span>已应用</span><strong>{applied}</strong></div>
                    <div><span>已忽略</span><strong>{ignored}</strong></div>
                  </div>

                  <dl className="source-update-facts compact">
                    <div><dt>目标</dt><dd>{selected.targetId}</dd></div>
                    <div><dt>提案时间</dt><dd>{formatDate(review.createdAt)}</dd></div>
                    <div><dt>导入时间</dt><dd>{formatDate(review.importedAt)}</dd></div>
                  </dl>

                  {conflict && selected.status === "pending" && (
                    <div className="ai-proposal-conflict">
                      <AlertCircle size={18} />
                      <span>{conflict} 请重新导入基于当前资料生成的提案。</span>
                    </div>
                  )}

                  <JsonLineDiff
                    current={aiProposalCurrentValue(selected)}
                    proposed={aiProposalProposedValue(selected)}
                  />

                  {selected.status === "pending" && (
                    <div className="source-update-actions sticky">
                      <button disabled={busy} onClick={() => void runAction(() => onResolve(selected.id, "ignore"))}>
                        <CircleSlash2 size={16} />
                        忽略
                      </button>
                      <button
                        className="source-update-primary"
                        disabled={busy || Boolean(conflict)}
                        onClick={() => void runAction(() => onResolve(selected.id, "apply"))}
                      >
                        <Check size={16} />
                        应用到本地
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="source-update-empty">选择一个项目查看详情。</div>
              )}
            </main>
          </div>
        )}
      </section>
    </div>
  );
}

function JsonLineDiff({
  current,
  currentLabel = "当前内容",
  proposed,
  proposedLabel = "提案内容",
}: {
  current: unknown;
  currentLabel?: string;
  proposed: unknown;
  proposedLabel?: string;
}) {
  const diff = useMemo(
    () => buildJsonSplitDiff(current, proposed),
    [current, proposed],
  );
  return (
    <section
      className="ai-proposal-line-diff"
      aria-label={`${currentLabel}与${proposedLabel}逐行对比`}
    >
      <header className="ai-proposal-diff-toolbar">
        <div>
          <GitCompareArrows size={17} />
          <strong>逐行差异</strong>
        </div>
        <div className="ai-proposal-diff-stats" aria-label="差异统计">
          <span className="modified">修改 {diff.modified}</span>
          <span className="added">新增 {diff.added}</span>
          <span className="removed">删除 {diff.removed}</span>
        </div>
      </header>
      <div className="ai-proposal-diff-scroll">
        <div className="ai-proposal-diff-table" role="table">
          <div className="ai-proposal-diff-head" role="row">
            <div role="columnheader">{currentLabel}</div>
            <div role="columnheader">{proposedLabel}</div>
          </div>
          {diff.rows.map((row, index) => (
            <div className="ai-proposal-diff-row" key={index} role="row">
              <AiProposalDiffCell cell={row.left} side="left" />
              <AiProposalDiffCell cell={row.right} side="right" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function AiProposalDiffCell({
  cell,
  side,
}: {
  cell?: SplitDiffCell;
  side: "left" | "right";
}) {
  const marker = !cell || cell.tone === "context" ? "" : side === "left" ? "-" : "+";
  return (
    <div
      className={`ai-proposal-diff-cell ${side} ${cell?.tone ?? "empty"}`}
      role="cell"
    >
      <span className="ai-proposal-diff-marker" aria-hidden="true">{marker}</span>
      <span className="ai-proposal-diff-line-number">{cell?.lineNumber ?? ""}</span>
      <code>{cell?.text || " "}</code>
    </div>
  );
}

function aiProposalKindLabel(kind: AiProposalItemKind) {
  return kind === "template" ? "知识类型" : kind === "entry" ? "条目" : "导航链接";
}

function aiProposalActionLabel(action: AiProposalReviewItem["action"]) {
  return action === "create" ? "新增" : action === "update" ? "更新" : "替换";
}

function aiProposalStatusLabel(status: AiProposalReviewItem["status"]) {
  return status === "applied" ? "已应用" : status === "ignored" ? "已忽略" : "待审核";
}

function SourceUpdateDialog({
  config,
  fallbackLanguage,
  language,
  libraryDir,
  loading,
  open,
  runs,
  templates,
  onAcceptBaseline,
  onClose,
  onRefresh,
  onResolve,
  onResolveAll,
  onSaveConfig,
  onSaveRun,
  onStatus,
}: {
  config: SourceUpdateConfig;
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  libraryDir: string;
  loading: boolean;
  open: boolean;
  runs: SourceUpdateRun[];
  templates: KnowledgeTemplate[];
  onAcceptBaseline: (runId: string) => Promise<unknown>;
  onClose: () => void;
  onRefresh: () => Promise<unknown>;
  onResolve: (
    runId: string,
    proposalId: string,
    action: "apply" | "ignore",
    entry?: KnowledgeEntry,
  ) => Promise<unknown>;
  onResolveAll: (
    runId: string,
    action: "apply-ready" | "abandon" | "ignore-all",
  ) => Promise<unknown>;
  onSaveConfig: (config: SourceUpdateConfig) => Promise<unknown>;
  onSaveRun: (run: SourceUpdateRun) => Promise<unknown>;
  onStatus: (status: Status) => void;
}) {
  const [filter, setFilter] = useState<SourceUpdateFilter>("all");
  const [selectedKey, setSelectedKey] = useState("");
  const [draftEntry, setDraftEntry] = useState<KnowledgeEntry>();
  const [scopeOpen, setScopeOpen] = useState(false);
  const [targetPaths, setTargetPaths] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const pendingBaselines = useMemo(
    () => runs.filter((run) => run.status === "baseline-pending"),
    [runs],
  );
  const proposalRows = useMemo(
    () =>
      runs.flatMap((run) => {
        if (run.status === "superseded" || run.status === "abandoned") return [];
        return run.proposals
          .filter((proposal) => filter === "all" || proposal.kind === filter)
          .map((proposal) => ({ run, proposal }));
      }),
    [filter, runs],
  );
  const availableKeys = useMemo(
    () => [
      ...pendingBaselines.map((run) => `baseline:${run.id}`),
      ...proposalRows.map(({ run, proposal }) => `${run.id}:${proposal.id}`),
    ],
    [pendingBaselines, proposalRows],
  );
  const activeRun = useMemo(
    () =>
      runs.find(
        (run) =>
          run.status === "reviewing" &&
          run.proposals.some((proposal) => proposal.status === "pending"),
      ),
    [runs],
  );
  const readyPending = useMemo(
    () =>
      activeRun?.proposals.filter(
        (proposal) =>
          proposal.status === "pending" &&
          proposal.aiStatus === "ready" &&
          (["removed", "moved"].includes(proposal.changeType) || proposal.proposedEntry),
      ) ?? [],
    [activeRun],
  );
  const unreadyPendingCount = useMemo(() => {
    if (!activeRun) return 0;
    const readyIds = new Set(readyPending.map((proposal) => proposal.id));
    return activeRun.proposals.filter(
      (proposal) => proposal.status === "pending" && !readyIds.has(proposal.id),
    ).length;
  }, [activeRun, readyPending]);
  const readyRemovalCount = readyPending.filter(
    (proposal) => proposal.changeType === "removed",
  ).length;

  useEffect(() => {
    if (!open) return;
    if (!availableKeys.includes(selectedKey)) {
      setSelectedKey(availableKeys[0] ?? "");
    }
  }, [availableKeys, open, selectedKey]);

  const baselineRun = selectedKey.startsWith("baseline:")
    ? runs.find((run) => `baseline:${run.id}` === selectedKey)
    : undefined;
  const selectedRow = proposalRows.find(
    ({ run, proposal }) => `${run.id}:${proposal.id}` === selectedKey,
  );
  const selectedProposal = selectedRow?.proposal;

  useEffect(() => {
    setDraftEntry(
      selectedProposal?.proposedEntry
        ? cloneEntry(selectedProposal.proposedEntry)
        : undefined,
    );
  }, [selectedProposal]);

  useEffect(() => {
    if (!open) return;
    const saved = new Map(config.targets.map((target) => [target.templateId, target.path]));
    const useDefaults = !config.updatedAt;
    setTargetPaths(
      Object.fromEntries(
        templates.map((template) => [
          template.id,
          saved.get(template.id) ?? (useDefaults ? defaultSourceTargetPath(template.id) : ""),
        ]),
      ),
    );
  }, [config, open, templates]);

  if (!open) return null;

  const template = draftEntry
    ? templates.find((item) => item.id === draftEntry.templateId)
    : undefined;
  const localizedTemplate = template
    ? localizeTemplate(template, language, fallbackLanguage)
    : undefined;
  const editableFields = (localizedTemplate?.fields ?? []).filter(
    (field) =>
      !isGroupField(field) &&
      field.type !== "richImage" &&
      field.type !== "image" &&
      field.type !== "frameSequence",
  );

  async function runAction(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      onStatus({ tone: "warn", text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  function updateDraftValue(fieldId: string, value: unknown) {
    setDraftEntry((current) =>
      current
        ? { ...current, values: { ...current.values, [fieldId]: value } }
        : current,
    );
  }

  async function saveDraft() {
    if (!selectedRow || !draftEntry) return;
    const nextRun = {
      ...selectedRow.run,
      proposals: selectedRow.run.proposals.map((proposal) =>
        proposal.id === selectedRow.proposal.id
          ? {
              ...proposal,
              aiStatus: "ready" as const,
              proposedEntry: draftEntry,
            }
          : proposal,
      ),
    };
    await onSaveRun(nextRun);
  }

  async function saveScope() {
    await onSaveConfig({
      schemaVersion: 1,
      targets: templates.map((template) => ({
        templateId: template.id,
        path: targetPaths[template.id]?.trim() ?? "",
      })),
    });
    setScopeOpen(false);
  }

  const filterItems: Array<{ id: SourceUpdateFilter; label: string }> = [
    { id: "all", label: "全部" },
    { id: "apc-function", label: "代码块" },
    { id: "apc-nested-variable", label: "嵌套变量" },
    { id: "tile", label: "瓦片" },
    { id: "shared-code", label: "共享代码" },
    { id: "shared-localization", label: "本地化" },
  ];

  return (
    <div className="source-update-overlay">
      <section className="source-update-dialog">
        <header className="source-update-header">
          <div>
            <span>本地维护</span>
            <strong>源更新审核</strong>
          </div>
          <div className="button-row">
            <button
              className={scopeOpen ? "active" : ""}
              disabled={busy}
              onClick={() => setScopeOpen((current) => !current)}
            >
              <FolderCog size={16} />
              扫描范围
            </button>
            <button disabled={loading || busy} onClick={() => void runAction(onRefresh)}>
              <RefreshCw size={16} />
              刷新
            </button>
            <button className="icon-button neutral" onClick={onClose} title="关闭">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className={`source-update-filters ${scopeOpen ? "scope-active" : ""}`}>
          {filterItems.map((item) => (
            <button
              className={filter === item.id ? "active" : ""}
              disabled={scopeOpen}
              key={item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
          {!scopeOpen && activeRun && (
            <div className="source-update-batch-actions">
              <button
                className="source-update-primary"
                disabled={busy || readyPending.length === 0}
                onClick={() => {
                  const remainingNote = unreadyPendingCount
                    ? `另有 ${unreadyPendingCount} 个未就绪项目会保留待审核。`
                    : "";
                  const removalNote = readyRemovalCount
                    ? `其中 ${readyRemovalCount} 个项目会删除 Wiki 条目。`
                    : "";
                  if (
                    !window.confirm(
                      `确认应用全部 ${readyPending.length} 个已就绪更新？桌面版会先自动创建本地备份。${removalNote}${remainingNote}`,
                    )
                  ) return;
                  void runAction(() => onResolveAll(activeRun.id, "apply-ready"));
                }}
              >
                <Check size={16} />
                应用全部可用更新
              </button>
              <button
                className="danger-ghost"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm("确认放弃本批全部记录？下次扫描仍会重新生成这些变化。")) return;
                  void runAction(() => onResolveAll(activeRun.id, "abandon"));
                }}
              >
                <Trash2 size={16} />
                放弃所有记录
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (!window.confirm("确认忽略本批全部记录并推进基线？下次扫描不会再次出现这些变化。")) return;
                  void runAction(() => onResolveAll(activeRun.id, "ignore-all"));
                }}
              >
                <CircleSlash2 size={16} />
                忽略所有记录
              </button>
            </div>
          )}
        </div>

        <div className="source-update-body">
          {scopeOpen ? (
            <section className="source-update-scope">
              <header>
                <div>
                  <span>知识类型</span>
                  <strong>目标路径</strong>
                </div>
                <button
                  disabled={busy}
                  onClick={() =>
                    setTargetPaths(
                      Object.fromEntries(
                        templates.map((template) => [
                          template.id,
                          defaultSourceTargetPath(template.id),
                        ]),
                      ),
                    )
                  }
                >
                  <RotateCcw size={16} />
                  恢复默认
                </button>
              </header>
              <div className="source-update-targets">
                {templates.map((template) => {
                  const localized = localizeTemplate(template, language, fallbackLanguage);
                  return (
                    <label key={template.id}>
                      <span>
                        <TemplateIcon src="" template={template} />
                        <span>
                          <strong>{localized.name}</strong>
                          <small>{template.id}</small>
                        </span>
                      </span>
                      <input
                        value={targetPaths[template.id] ?? ""}
                        placeholder="Assets/..."
                        onChange={(event) =>
                          setTargetPaths((current) => ({
                            ...current,
                            [template.id]: event.target.value,
                          }))
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <footer>
                <button
                  className="source-update-primary"
                  disabled={busy}
                  onClick={() => void runAction(saveScope)}
                >
                  <Save size={16} />
                  保存范围
                </button>
              </footer>
            </section>
          ) : (
            <>
          <aside className="source-update-list">
            {pendingBaselines.map((run) => (
              <button
                className={selectedKey === `baseline:${run.id}` ? "active" : ""}
                key={run.id}
                onClick={() => setSelectedKey(`baseline:${run.id}`)}
              >
                <span className="source-update-list-icon baseline">
                  <GitCompareArrows size={17} />
                </span>
                <span>
                  <strong>{run.baselineReason === "scope-changed" ? "扫描范围基线" : "初始源基线"}</strong>
                  <small>{formatDate(run.createdAt)}</small>
                </span>
                <em>待确认</em>
              </button>
            ))}
            {proposalRows.map(({ run, proposal }) => (
              <button
                className={
                  selectedKey === `${run.id}:${proposal.id}` ? "active" : ""
                }
                key={`${run.id}:${proposal.id}`}
                onClick={() => setSelectedKey(`${run.id}:${proposal.id}`)}
              >
                <span className={`source-update-list-icon ${proposal.status}`}>
                  {proposal.status === "applied" ? (
                    <Check size={17} />
                  ) : proposal.status === "ignored" ? (
                    <CircleSlash2 size={17} />
                  ) : (
                    <GitCompareArrows size={17} />
                  )}
                </span>
                <span>
                  <strong>{proposal.title}</strong>
                  <small>{sourceUpdateKindLabel(proposal.kind)} · {changeTypeLabel(proposal.changeType)}</small>
                </span>
                <em>{proposalStatusLabel(proposal)}</em>
              </button>
            ))}
            {!loading && pendingBaselines.length === 0 && proposalRows.length === 0 && (
              <div className="source-update-empty">没有符合条件的源更新。</div>
            )}
          </aside>

          <main className="source-update-detail">
            {loading && <div className="source-update-empty">正在读取审核队列...</div>}
            {!loading && baselineRun && (
              <div className="source-update-baseline">
                <div className="source-update-title-row">
                  <div>
                    <span>{baselineRun.baselineReason === "scope-changed" ? "范围变更" : "首次盘点"}</span>
                    <h2>{baselineRun.baselineReason === "scope-changed" ? "确认新的扫描范围基线" : "确认 Unity 源基线"}</h2>
                  </div>
                  <span className="source-update-state pending">待确认</span>
                </div>
                <div className="source-update-metrics">
                  <div><span>跟踪文件</span><strong>{baselineRun.summary.totalFiles}</strong></div>
                  <div><span>已映射条目</span><strong>{baselineRun.summary.mappedEntries}</strong></div>
                  <div><span>未映射文件</span><strong>{baselineRun.summary.unmappedChanges}</strong></div>
                </div>
                <dl className="source-update-facts">
                  <div><dt>Unity 项目</dt><dd>{baselineRun.sourceRoot}</dd></div>
                  <div><dt>本地资料库</dt><dd>{baselineRun.libraryRoot}</dd></div>
                  <div><dt>代码块</dt><dd>{baselineRun.summary.byKind["apc-function"] ?? 0} 个文件</dd></div>
                  <div><dt>嵌套变量</dt><dd>{baselineRun.summary.byKind["apc-nested-variable"] ?? 0} 个文件</dd></div>
                  <div><dt>瓦片</dt><dd>{baselineRun.summary.byKind.tile ?? 0} 个文件</dd></div>
                </dl>
                <div className="source-update-actions">
                  <button
                    className="source-update-primary"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm("确认把当前 Unity 内容作为后续增量检查的基线？")) return;
                      void runAction(() => onAcceptBaseline(baselineRun.id));
                    }}
                  >
                    <Check size={16} />
                    确认基线
                  </button>
                </div>
              </div>
            )}

            {!loading && selectedRow && selectedProposal && (
              <>
                <div className="source-update-title-row">
                  <div>
                    <span>{sourceUpdateKindLabel(selectedProposal.kind)} · {changeTypeLabel(selectedProposal.changeType)}</span>
                    <h2>{selectedProposal.title}</h2>
                  </div>
                  <span className={`source-update-state ${selectedProposal.status}`}>
                    {proposalStatusLabel(selectedProposal)}
                  </span>
                </div>

                <div className="source-update-evidence">
                  <div className="source-update-summary">
                    <strong>{selectedProposal.summary}</strong>
                    <span>{selectedProposal.sourcePath}</span>
                  </div>
                  <dl className="source-update-facts compact">
                    {selectedProposal.evidence.map((item) => (
                      <div key={`${item.label}:${item.value}`}>
                        <dt>{item.label}</dt>
                        <dd>{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {selectedProposal.changedFields?.length ? (
                    <div className="source-update-field-chips">
                      {selectedProposal.changedFields.map((field) => <span key={field}>{field}</span>)}
                    </div>
                  ) : null}
                </div>

                {selectedProposal.changeType !== "moved" &&
                  (selectedProposal.currentEntry || draftEntry) && (
                    <JsonLineDiff
                      current={selectedProposal.currentEntry}
                      currentLabel="当前 Wiki 条目"
                      proposed={
                        selectedProposal.changeType === "removed"
                          ? undefined
                          : draftEntry
                      }
                      proposedLabel={
                        selectedProposal.changeType === "removed"
                          ? "删除后"
                          : "待应用方案"
                      }
                    />
                  )}

                {selectedProposal.changeType === "moved" ? (
                  <div className="source-update-empty proposal-missing">
                    已确认源 ID、Unity GUID 与内容哈希一致，仅目录发生移动；Wiki 条目内容无需修改。
                  </div>
                ) : draftEntry && localizedTemplate ? (
                  <div className="source-update-editor">
                    <div className="source-update-editor-heading">
                      <div>
                        <span>待应用方案</span>
                        <strong>{localizedTemplate.name}</strong>
                      </div>
                      <span className={`ai-state ${selectedProposal.aiStatus}`}>
                        {selectedProposal.aiStatus === "ready" ? "AI 方案已就绪" : "等待 AI 补全"}
                      </span>
                    </div>
                    <div className="field-stack">
                      <label className="field-block">
                        <span>标题</span>
                        <input
                          value={draftEntry.title}
                          onChange={(event) =>
                            setDraftEntry((current) =>
                              current ? { ...current, title: event.target.value } : current,
                            )
                          }
                        />
                      </label>
                      <EntryGroupsInput
                        entry={draftEntry}
                        fallbackLanguage={fallbackLanguage}
                        language={language}
                        onChange={(groupIds) =>
                          setDraftEntry((current) =>
                            current ? { ...current, groupIds } : current,
                          )
                        }
                        template={localizedTemplate}
                      />
                      {editableFields.map((field) => (
                        <FieldInput
                          entryId={draftEntry.id}
                          fallbackLanguage={fallbackLanguage}
                          field={field}
                          key={field.id}
                          language={language}
                          libraryDir={libraryDir}
                          optionSets={localizedTemplate.optionSets}
                          templateId={draftEntry.templateId}
                          value={draftEntry.values[field.id]}
                          onStatus={onStatus}
                          onChange={(value) => updateDraftValue(field.id, value)}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="source-update-empty proposal-missing">
                    AI 尚未生成可编辑条目方案。
                  </div>
                )}

                {selectedProposal.status === "pending" && (
                  <div className="source-update-actions sticky">
                    <button
                      disabled={busy}
                      onClick={() => void runAction(() => onResolve(selectedRow.run.id, selectedProposal.id, "ignore"))}
                    >
                      <CircleSlash2 size={16} />
                      忽略
                    </button>
                    {draftEntry && (
                      <button disabled={busy} onClick={() => void runAction(saveDraft)}>
                        <Save size={16} />
                        保存草稿
                      </button>
                    )}
                    <button
                      className={selectedProposal.changeType === "removed" ? "danger-ghost" : "source-update-primary"}
                      disabled={
                        busy ||
                        selectedProposal.aiStatus !== "ready" ||
                        (!["removed", "moved"].includes(selectedProposal.changeType) && !draftEntry)
                      }
                      onClick={() => {
                        void runAction(() =>
                          onResolve(
                            selectedRow.run.id,
                            selectedProposal.id,
                            "apply",
                            draftEntry,
                          ),
                        );
                      }}
                    >
                      <Check size={16} />
                      {selectedProposal.changeType === "removed"
                        ? "应用删除"
                        : selectedProposal.changeType === "moved"
                          ? "接受移动"
                          : "应用到本地"}
                    </button>
                  </div>
                )}
              </>
            )}

            {!loading && !baselineRun && !selectedRow && (
              <div className="source-update-empty">选择一项源更新查看详情。</div>
            )}
          </main>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function sourceUpdateKindLabel(kind: SourceUpdateKind) {
  const labels: Record<SourceUpdateKind, string> = {
    "apc-function": "代码块",
    "apc-nested-variable": "嵌套变量",
    tile: "瓦片",
    "shared-code": "共享代码",
    "shared-localization": "本地化",
  };
  return labels[kind];
}

function defaultSourceTargetPath(templateId: string) {
  if (templateId === "apc-function") return "Assets/SO/APC/Function";
  if (templateId === "apc-napc-nested-variable") {
    return "Assets/SO/APC/NestedVariable";
  }
  if (templateId === "tile") return "Assets/SO/Tile/CustomTile";
  return "";
}

function changeTypeLabel(changeType: SourceUpdateProposal["changeType"]) {
  if (changeType === "added") return "新增";
  if (changeType === "removed") return "删除";
  if (changeType === "moved") return "目录移动";
  return "修改";
}

function proposalStatusLabel(proposal: SourceUpdateProposal) {
  if (proposal.status === "applied") return "已应用";
  if (proposal.status === "ignored") return "已忽略";
  return proposal.aiStatus === "ready" ? "待审核" : "待 AI 补全";
}

function SettingsDialog({
  activeTab,
  currentUser,
  editorName,
  fallbackLanguage,
  libraryDir,
  libraryMode,
  localLibraryDir,
  onChangeFallbackLanguage,
  onChooseLibrary,
  onClose,
  onLocalMode,
  onRefreshRemoteUsers,
  onRemoteAuth,
  onRemoteLogout,
  onSaveEditorName,
  onSelectTab,
  onToggleSidebar,
  onUpdateRemoteUser,
  open,
  remoteUsers,
  sidebarCollapsed,
  serverUrl,
  syncText,
}: {
  activeTab: SettingsTab;
  currentUser?: AuthUser;
  editorName: string;
  fallbackLanguage: LanguageCode;
  libraryDir: string;
  libraryMode: "local" | "remote";
  localLibraryDir: string;
  onChangeFallbackLanguage: (language: LanguageCode) => void;
  onChooseLibrary: () => Promise<void>;
  onClose: () => void;
  onLocalMode: () => void;
  onRefreshRemoteUsers: () => void;
  onRemoteAuth: (
    action: "login" | "register",
    serverUrl: string,
    username: string,
    password: string,
  ) => Promise<void>;
  onRemoteLogout: () => void;
  onSaveEditorName: (value: string) => Promise<void>;
  onSelectTab: (tab: SettingsTab) => void;
  onToggleSidebar: () => void;
  onUpdateRemoteUser: (
    userId: string,
    patch: Partial<{ role: AuthUser["role"]; disabled: boolean; password: string }>,
  ) => Promise<void>;
  open: boolean;
  remoteUsers: AuthUser[];
  sidebarCollapsed: boolean;
  serverUrl: string;
  syncText: string;
}) {
  const [serverDraft, setServerDraft] = useState(serverUrl || "http://127.0.0.1:8080");
  const [editorNameDraft, setEditorNameDraft] = useState(editorName);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [passwordDraft, setPasswordDraft] = useState("");
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [editorNameBusy, setEditorNameBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setServerDraft(serverUrl || "http://127.0.0.1:8080");
      setEditorNameDraft(editorName);
    }
  }, [editorName, open, serverUrl]);

  if (!open) return null;

  async function submitRemote(action: "login" | "register") {
    setRemoteBusy(true);
    try {
      await onRemoteAuth(
        action,
        serverDraft,
        usernameDraft.trim(),
        passwordDraft,
      );
      setPasswordDraft("");
    } catch (error) {
      window.alert(String(error));
    } finally {
      setRemoteBusy(false);
    }
  }

  async function saveEditorNameDraft() {
    setEditorNameBusy(true);
    try {
      await onSaveEditorName(editorNameDraft);
      setEditorNameDraft(editorNameDraft.trim());
    } catch (error) {
      window.alert(String(error));
    } finally {
      setEditorNameBusy(false);
    }
  }

  async function resetUserPassword(user: AuthUser) {
    const password = window.prompt(`输入 ${user.username} 的新密码`);
    if (!password) return;
    await onUpdateRemoteUser(user.id, { password });
  }

  return (
    <div className="settings-overlay" role="presentation">
      <section
        aria-label="设置"
        aria-modal="true"
        className="settings-dialog"
        role="dialog"
      >
        <div className="settings-header">
          <div>
            <span>设置</span>
            <strong>工作区选项</strong>
          </div>
          <button className="icon-button neutral" onClick={onClose} title="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="settings-content">
          <nav className="settings-tabs" aria-label="设置标签页">
            <button
              className={activeTab === "library" ? "active" : ""}
              onClick={() => onSelectTab("library")}
            >
              <FolderOpen size={17} />
              资料库
            </button>
            <button
              className={activeTab === "language" ? "active" : ""}
              onClick={() => onSelectTab("language")}
            >
              <BookOpen size={17} />
              语言
            </button>
            <button
              className={activeTab === "layout" ? "active" : ""}
              onClick={() => onSelectTab("layout")}
            >
              <Layers size={17} />
              界面
            </button>
            <button
              className={activeTab === "about" ? "active" : ""}
              onClick={() => onSelectTab("about")}
            >
              <BookOpen size={17} />
              关于
            </button>
          </nav>

          <div className="settings-panel">
            {activeTab === "library" && (
              <div className="settings-page">
                <div className="setting-row editor-name-setting">
                  <div>
                    <span>人员名称</span>
                    <strong>{editorName || "尚未设置"}</strong>
                  </div>
                  <div className="editor-name-control">
                    <input
                      aria-label="人员名称"
                      maxLength={80}
                      placeholder="例如：张三"
                      value={editorNameDraft}
                      onChange={(event) => setEditorNameDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void saveEditorNameDraft();
                      }}
                    />
                    <button
                      className="setting-primary"
                      disabled={editorNameBusy}
                      onClick={() => void saveEditorNameDraft()}
                    >
                      <Save size={16} />
                      保存名称
                    </button>
                  </div>
                </div>
                <div className="setting-note">
                  人员名称会写入每次保存的条目；名称为空时不能新建、保存或应用条目更新。
                </div>
                <div className="setting-row">
                  <div>
                    <span>资料库模式</span>
                    <strong>{libraryMode === "remote" ? "协作服务器" : "本地资料库"}</strong>
                  </div>
                  <div className="button-row">
                    <button
                      className={libraryMode === "local" ? "setting-primary" : ""}
                      onClick={onLocalMode}
                    >
                      本地资料库
                    </button>
                    <button
                      className={libraryMode === "remote" ? "setting-primary" : ""}
                      disabled={!currentUser}
                      onClick={() => undefined}
                    >
                      协作服务器
                    </button>
                  </div>
                </div>

                <div className="setting-row">
                  <div>
                    <span>本地资料库目录</span>
                    <strong>{localLibraryDir || "尚未选择"}</strong>
                  </div>
                  <button
                    className="setting-primary"
                    onClick={() => void onChooseLibrary()}
                  >
                    <FolderOpen size={17} />
                    选择目录
                  </button>
                </div>
                <div className="setting-note">
                  本地模式会直接使用这个目录。协作模式下它仍保留，方便随时切回本地。
                </div>

                <div className="remote-login-box">
                  <div className="setting-row">
                    <div>
                      <span>协作服务器</span>
                      <strong>
                        {currentUser
                          ? `${currentUser.username} · ${syncText}`
                          : "尚未登录"}
                      </strong>
                    </div>
                    {currentUser && (
                      <button onClick={onRemoteLogout}>
                        <X size={16} />
                        退出登录
                      </button>
                    )}
                  </div>
                  <div className="remote-form">
                    <label>
                      服务器地址
                      <input
                        value={serverDraft}
                        onChange={(event) => setServerDraft(event.target.value)}
                        placeholder="http://127.0.0.1:8080"
                      />
                    </label>
                    <label>
                      用户名
                      <input
                        value={usernameDraft}
                        onChange={(event) => setUsernameDraft(event.target.value)}
                      />
                    </label>
                    <label>
                      密码
                      <input
                        type="password"
                        value={passwordDraft}
                        onChange={(event) => setPasswordDraft(event.target.value)}
                      />
                    </label>
                    <div className="button-row">
                      <button
                        disabled={remoteBusy}
                        onClick={() => void submitRemote("login")}
                      >
                        登录
                      </button>
                      <button
                        className="setting-primary"
                        disabled={remoteBusy}
                        onClick={() => void submitRemote("register")}
                      >
                        注册并进入协作
                      </button>
                    </div>
                  </div>
                  <div className="setting-note">
                    第一个注册用户会自动成为管理员，之后注册的用户默认可以编辑内容。
                  </div>
                </div>

                {libraryMode === "remote" && currentUser?.role === "admin" && (
                  <div className="user-admin-box">
                    <div className="setting-row">
                      <div>
                        <span>用户管理</span>
                        <strong>{remoteUsers.length} 个用户</strong>
                      </div>
                      <button onClick={onRefreshRemoteUsers}>
                        <Search size={16} />
                        刷新
                      </button>
                    </div>
                    <div className="user-admin-list">
                      {remoteUsers.map((user) => (
                        <div className="user-admin-row" key={user.id}>
                          <div>
                            <strong>{user.username}</strong>
                            <span>
                              {user.role === "admin" ? "管理员" : "编辑者"}
                              {user.disabled ? " · 已禁用" : ""}
                            </span>
                          </div>
                          <select
                            value={user.role}
                            onChange={(event) =>
                              void onUpdateRemoteUser(user.id, {
                                role: event.target.value as AuthUser["role"],
                              })
                            }
                          >
                            <option value="admin">管理员</option>
                            <option value="editor">编辑者</option>
                          </select>
                          <button
                            onClick={() =>
                              void onUpdateRemoteUser(user.id, {
                                disabled: !user.disabled,
                              })
                            }
                          >
                            {user.disabled ? "启用" : "禁用"}
                          </button>
                          <button onClick={() => void resetUserPassword(user)}>
                            重置密码
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === "language" && (
              <div className="settings-page">
                <div className="setting-row">
                  <div>
                    <span>默认回退语言</span>
                    <strong>{languageName(fallbackLanguage)}</strong>
                  </div>
                  <LanguageSelect
                    value={fallbackLanguage}
                    onChange={onChangeFallbackLanguage}
                  />
                </div>
                <div className="setting-note">
                  当前语言没有对应内容时，会自动显示这个语言的数据。
                </div>
              </div>
            )}

            {activeTab === "layout" && (
              <div className="settings-page">
                <div className="setting-row">
                  <div>
                    <span>左侧栏</span>
                    <strong>{sidebarCollapsed ? "已收起" : "已展开"}</strong>
                  </div>
                  <button onClick={onToggleSidebar}>
                    <Menu size={17} />
                    {sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
                  </button>
                </div>
              </div>
            )}

            {activeTab === "about" && (
              <div className="settings-page about-page">
                <strong>AP Wiki</strong>
                <span>本地知识库原型，当前版本用于手动维护知识类型和知识条目。</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function LanguageSelect({
  emptyLanguages,
  onChange,
  value,
}: {
  emptyLanguages?: LanguageEmptyMap;
  onChange: (language: LanguageCode) => void | Promise<void>;
  value: LanguageCode;
}) {
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const selectedLanguage =
    supportedLanguages.find((language) => language.code === value) ??
    supportedLanguages[0];

  useEffect(() => {
    if (!open) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="language-picker" ref={pickerRef}>
      <button
        aria-label="当前语言"
        aria-expanded={open}
        aria-haspopup="listbox"
        className="language-select-button"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span
          aria-hidden="true"
          className={`language-flag flag-${selectedLanguage.code}`}
        />
        <span className="language-current">{selectedLanguage.label}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="language-menu" role="listbox">
          {supportedLanguages.map((language) => {
            const maybeEmpty = Boolean(emptyLanguages?.[language.code]);
            return (
              <button
                aria-selected={language.code === value}
                className={`language-option ${
                  language.code === value ? "active" : ""
                }`}
                key={language.code}
                onClick={() => {
                  void onChange(normalizeLanguage(language.code));
                  setOpen(false);
                }}
                role="option"
                type="button"
              >
                <span
                  aria-hidden="true"
                  className={`language-flag flag-${language.code}`}
                />
                <span>{language.label}</span>
                {maybeEmpty && <em>可能为空</em>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EntryEditor({
  emptyLanguages,
  entry,
  entries,
  fallbackLanguage,
  language,
  libraryDir,
  markdown,
  navigationLinks,
  onNavigateToEntry,
  onDelete,
  onEdit,
  onExport,
  onSave,
  onSelectLanguage,
  onStatus,
  onUpdateExportMetadata,
  onUpdateGroups,
  onUpdateValue,
  template,
  view,
}: {
  emptyLanguages: LanguageEmptyMap;
  entry?: KnowledgeEntry;
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  libraryDir: string;
  markdown: string;
  navigationLinks: NavigationLinksFile;
  onNavigateToEntry: (target: EntryLocation, openInNewTab?: boolean) => void;
  onDelete: () => void;
  onEdit: () => void;
  onExport: () => void;
  onSave: () => void;
  onSelectLanguage: (language: LanguageCode) => void;
  onStatus: (status: Status) => void;
  onUpdateExportMetadata: (
    patch: Pick<KnowledgeEntry, "exportStatus" | "exportSortOrder">,
  ) => void;
  onUpdateGroups: (groupIds: string[]) => void;
  onUpdateValue: (fieldId: string, value: unknown) => void;
  template?: KnowledgeTemplate;
  view: EntryView;
}) {
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const markdownSegments = useMemo(
    () => parseRichImageMarkdown(markdown),
    [markdown],
  );
  const navigationRemarkPlugin = useMemo(
    () =>
      entry && template
        ? createNavigationRemarkPlugin({
            currentEntryId: entry.id,
            entries,
            fallbackLanguage,
            language,
            navigationLinks,
            sourceTemplateId: template.id,
          })
        : undefined,
    [
      entries,
      entry,
      fallbackLanguage,
      language,
      navigationLinks,
      template,
    ],
  );

  useEffect(() => {
    if (!previewFullscreen) return undefined;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPreviewFullscreen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [previewFullscreen]);

  if (!template || !entry) {
    return (
      <div className="workspace-empty">
        <BookOpen size={34} />
        <h2>选择或新建一条知识</h2>
        <p>左侧选择知识类型，中间选择条目，右侧会显示结构化编辑和预览。</p>
      </div>
    );
  }

  const editableFields = template.fields.filter((field) => !isGroupField(field));
  const maybeEmpty = previewMayBeEmpty(template, entry);

  return (
    <div className="entry-view">
      {view === "edit" ? (
      <div className="form-panel entry-panel">
        <div className="panel-heading">
          <div>
            <span>结构化内容</span>
            <strong>{template.name}</strong>
          </div>
          <div className="button-row">
            <LanguageSelect
              emptyLanguages={emptyLanguages}
              value={language}
              onChange={onSelectLanguage}
            />
            <button onClick={onSave}>
              <Save size={16} />
              保存
            </button>
            <button className="danger-ghost" onClick={onDelete}>
              <Trash2 size={16} />
              删除
            </button>
          </div>
        </div>
        <div className="field-stack">
          <div className="entry-export-settings">
            <label>
              <span>Unity 发布状态</span>
              <select
                value={entry.exportStatus ?? ""}
                onChange={(event) =>
                  onUpdateExportMetadata({
                    exportStatus: event.target.value
                      ? (event.target.value as WikiExportStatus)
                      : undefined,
                  })
                }
              >
                <option value="">自动</option>
                <option value="published">正常发布</option>
                <option value="maintenance">维护中</option>
                <option value="deprecated">已弃用</option>
              </select>
            </label>
            <label>
              <span>Unity 排序值</span>
              <input
                step="1"
                type="number"
                value={entry.exportSortOrder ?? ""}
                onChange={(event) =>
                  onUpdateExportMetadata({
                    exportSortOrder: event.target.value
                      ? Math.trunc(Number(event.target.value))
                      : undefined,
                  })
                }
              />
            </label>
          </div>
          <EntryGroupsInput
            entry={entry}
            fallbackLanguage={fallbackLanguage}
            language={language}
            onChange={onUpdateGroups}
            template={template}
          />
          {editableFields.map((field) => (
            <FieldInput
              entryId={entry.id}
              fallbackLanguage={fallbackLanguage}
              field={field}
              key={field.id}
              language={language}
              libraryDir={libraryDir}
              optionSets={template.optionSets}
              templateId={entry.templateId}
              value={entry.values[field.id]}
              onStatus={onStatus}
              onChange={(value) => onUpdateValue(field.id, value)}
            />
          ))}
        </div>
      </div>
      ) : (
      <div className={`preview-panel entry-panel ${previewFullscreen ? "fullscreen-preview" : ""}`}>
        <div className="panel-heading">
          <div>
            <span>Markdown 预览</span>
            <strong>{entryTitle(template, entry)}</strong>
          </div>
          <div className="button-row">
            <LanguageSelect
              emptyLanguages={emptyLanguages}
              value={language}
              onChange={onSelectLanguage}
            />
            <button onClick={onExport}>
              <Download size={16} />
              导出条目
            </button>
            <button
              className={previewFullscreen ? "fullscreen-exit-button" : undefined}
              onClick={() => setPreviewFullscreen((current) => !current)}
            >
              {previewFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {previewFullscreen ? "退出全屏" : "全屏显示"}
            </button>
          </div>
        </div>
        {maybeEmpty && (
          <button className="preview-empty-banner" onClick={onEdit}>
            预览可能为空，点击去编辑。
          </button>
        )}
        <article className="markdown-preview">
          {markdownSegments.map((segment, index) =>
            segment.type === "richImage" ? (
              <MarkdownRichImage
                alt={segment.alt}
                entry={entry}
                key={`rich-image-${index}`}
                libraryDir={libraryDir}
                value={segment.value}
              />
            ) : segment.type === "stateMachine" ? (
              <StateMachineView
                entry={entry}
                key={`state-machine-${index}`}
                libraryDir={libraryDir}
                value={segment.value}
              />
            ) : segment.type === "tileSize" ? (
              <MarkdownTileSize
                key={`tile-size-${index}`}
                value={segment.value}
              />
            ) : (
              <ReactMarkdown
                components={{
                  a: ({ children, href }) => {
                    const target = parseNavigationEntryHref(href);
                    return (
                      <a
                        className={target ? "entry-navigation-link" : undefined}
                        href={href}
                        onClick={(event) => {
                          if (!target) return;
                          event.preventDefault();
                          onNavigateToEntry(
                            target,
                            event.ctrlKey || event.metaKey,
                          );
                        }}
                        onAuxClick={(event) => {
                          if (!target || event.button !== 1) return;
                          event.preventDefault();
                          onNavigateToEntry(target, true);
                        }}
                      >
                        {children}
                      </a>
                    );
                  },
                  img: ({ alt, src }) => (
                    <MarkdownPreviewImage
                      alt={alt ?? ""}
                      entry={entry}
                      libraryDir={libraryDir}
                      src={src}
                    />
                  ),
                }}
                key={`markdown-${index}`}
                remarkPlugins={
                  navigationRemarkPlugin
                    ? [remarkGfm, navigationRemarkPlugin]
                    : [remarkGfm]
                }
                urlTransform={markdownPreviewUrlTransform}
              >
                {segment.content}
              </ReactMarkdown>
            ),
          )}
          <footer className="entry-update-meta">
            <span>
              更新时间：<time dateTime={entry.updatedAt}>{formatDate(entry.updatedAt)}</time>
            </span>
            <span>更新人员：{entry.updatedBy?.trim() || "未记录"}</span>
          </footer>
        </article>
      </div>
      )}
    </div>
  );
}

function markdownPreviewUrlTransform(url: string) {
  if (/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,/i.test(url)) {
    return url;
  }
  return defaultUrlTransform(url);
}

function MarkdownTileSize({ value }: { value: TileSizeValue }) {
  const tileSize = normalizeTileSizeValue(value);
  return (
    <figure className="markdown-tile-size">
      <TileSizePreview value={tileSize} />
      <figcaption>
        上 {tileSize.up} / 右 {tileSize.right} / 下 {tileSize.down} / 左{" "}
        {tileSize.left}
      </figcaption>
    </figure>
  );
}

function MarkdownPreviewImage({
  alt,
  entry,
  libraryDir,
  src,
}: {
  alt: string;
  entry: KnowledgeEntry;
  libraryDir: string;
  src?: string;
}) {
  const value = useMemo(() => normalizeRichImageValue(src ?? ""), [src]);

  return (
    <MarkdownRichImage
      alt={alt}
      entry={entry}
      libraryDir={libraryDir}
      showCaption={false}
      value={value}
    />
  );
}

function MarkdownRichImage({
  alt,
  entry,
  libraryDir,
  showCaption = true,
  value,
}: {
  alt: string;
  entry: KnowledgeEntry;
  libraryDir: string;
  showCaption?: boolean;
  value: RichImageValue;
}) {
  const [frameIndex, setFrameIndex] = useState(0);
  const [originalPreviewOpen, setOriginalPreviewOpen] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [sources, setSources] = useState<string[]>([]);
  const frames = value.frames;
  const framesKey = frames.join("|");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!frames.length) {
        setSources([]);
        return;
      }
      const loaded = await Promise.all(
        frames.map(async (frame) => {
          const assetPath = resolveMarkdownAssetPath(frame, entry);
          try {
            return await loadLibraryAsset(libraryDir, assetPath);
          } catch {
            return frame;
          }
        }),
      );
      if (!cancelled) setSources(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [entry, frames, libraryDir]);

  useEffect(() => {
    setFrameIndex(0);
    setOriginalPreviewOpen(false);
    setStopped(false);
  }, [framesKey, value.fps, value.loop, value.mode]);

  useEffect(() => {
    if (!originalPreviewOpen) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOriginalPreviewOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [originalPreviewOpen]);

  useEffect(() => {
    if (
      stopped ||
      value.mode !== "sequence" ||
      sources.length < 2
    ) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      setFrameIndex((current) => {
        if (current >= sources.length - 1) {
          if (!value.loop) {
            setStopped(true);
            return current;
          }
          return 0;
        }
        return current + 1;
      });
    }, richImageFrameDelay(value));
    return () => window.clearInterval(timer);
  }, [sources.length, stopped, value]);

  const imageSrc = sources[frameIndex] ?? "";
  if (!imageSrc) return null;
  const RootElement = showCaption ? "figure" : "span";

  return (
    <RootElement className="markdown-rich-image">
      <button
        aria-label="查看原图"
        className="markdown-rich-image-stage"
        onClick={() => setOriginalPreviewOpen(true)}
        title="查看原图"
        type="button"
      >
        <img alt={alt} src={imageSrc} />
      </button>
      {originalPreviewOpen && (
        <button
          aria-label="关闭原图预览"
          className="markdown-image-original-preview"
          onClick={() => setOriginalPreviewOpen(false)}
          type="button"
        >
          <img alt={alt} src={imageSrc} />
        </button>
      )}
      {showCaption && value.mode === "sequence" && sources.length > 1 && (
        <figcaption>
          {frameIndex + 1} / {sources.length} · {value.fps} FPS ·{" "}
          {value.loop ? "重播" : "不重播"}
        </figcaption>
      )}
    </RootElement>
  );
}

function resolveMarkdownAssetPath(src: string, entry: KnowledgeEntry) {
  if (/^(data:|blob:|https?:)/.test(src)) return src;
  const normalized = src.replace(/\\/g, "/").replace(/^(\.\/)+/, "");
  const withoutParentPrefix = normalized.replace(/^(\.\.\/)+/, "");
  if (withoutParentPrefix.startsWith("entries/")) return withoutParentPrefix;
  if (withoutParentPrefix.startsWith("assets/")) {
    return `entries/${entry.templateId}/${entry.id}/${withoutParentPrefix}`;
  }
  if (normalized.startsWith("assets/")) {
    return `entries/${entry.templateId}/${entry.id}/${normalized}`;
  }
  return withoutParentPrefix;
}

function EntryGroupsInput({
  entry,
  fallbackLanguage,
  language,
  onChange,
  template,
}: {
  entry: KnowledgeEntry;
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  onChange: (groupIds: string[]) => void;
  template: KnowledgeTemplate;
}) {
  const groupOptions = template.groupOptions ?? [];
  const hasHierarchy = groupOptions.some(
    (group) => group.level === 1 || group.level === 2,
  );
  const currentGroupIds = entryGroupIds(entry);
  const primaryOptions = groupOptionsAtLevel(template, 1);
  const secondaryOptions = groupOptionsAtLevel(template, 2);

  if (hasHierarchy) {
    const primaryIds = new Set(primaryOptions.map((group) => group.id));
    const secondaryIds = new Set(secondaryOptions.map((group) => group.id));
    const selectedPrimaryIds = currentGroupIds.filter((groupId) => primaryIds.has(groupId));
    const allowedSecondaryOptions = secondaryOptions.filter((group) => {
      const parentIds = group.parentIds ?? [];
      return (
        parentIds.length === 0 ||
        parentIds.some((parentId) => selectedPrimaryIds.includes(parentId)) ||
        currentGroupIds.includes(group.id)
      );
    });
    const replaceLevel = (levelIds: Set<string>, nextGroupIds: string[]) => {
      onChange([
        ...currentGroupIds.filter((groupId) => !levelIds.has(groupId)),
        ...nextGroupIds,
      ]);
    };

    return (
      <section className="entry-group-box">
        <div className="entry-group-heading">
          <strong>知识分组</strong>
        </div>
        <div className="entry-group-levels">
          <div>
            <span>一级分组</span>
            <MultiSelectInput
              emptyText="未配置一级分组。"
              onChange={(groupIds) => {
                const nextPrimaryIds = new Set(groupIds);
                const retainedSecondaryIds = currentGroupIds.filter((groupId) => {
                  if (!secondaryIds.has(groupId)) return false;
                  const group = secondaryOptions.find((option) => option.id === groupId);
                  const parentIds = group?.parentIds ?? [];
                  return (
                    parentIds.length === 0 ||
                    parentIds.some((parentId) => nextPrimaryIds.has(parentId))
                  );
                });
                onChange([
                  ...currentGroupIds.filter(
                    (groupId) => !primaryIds.has(groupId) && !secondaryIds.has(groupId),
                  ),
                  ...groupIds,
                  ...retainedSecondaryIds,
                ]);
              }}
              options={primaryOptions.map((group) => ({
                label: groupOptionLabel(group, language, fallbackLanguage),
                value: group.id,
              }))}
              value={currentGroupIds.filter((groupId) => primaryIds.has(groupId))}
            />
          </div>
          <div>
            <span>二级分组</span>
            <MultiSelectInput
              emptyText="未配置二级分组。"
              onChange={(groupIds) => replaceLevel(secondaryIds, groupIds)}
              options={allowedSecondaryOptions.map((group) => ({
                label: groupOptionLabel(group, language, fallbackLanguage),
                value: group.id,
              }))}
              value={currentGroupIds.filter((groupId) => secondaryIds.has(groupId))}
            />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="entry-group-box">
      <div className="entry-group-heading">
        <strong>知识分组</strong>
        <span>从分组配置中选择，可多选。</span>
      </div>
      <MultiSelectInput
        emptyText="还没有分组，请先在类型的分组配置中添加。"
        onChange={onChange}
        options={groupOptionsAsFieldOptions(
          template,
          language,
          fallbackLanguage,
        )}
        value={entryGroupIds(entry)}
      />
    </section>
  );
}

function FieldInput({
  entryId,
  fallbackLanguage,
  field,
  language,
  libraryDir,
  onChange,
  onStatus,
  optionSets,
  templateId,
  value,
}: {
  entryId: string;
  fallbackLanguage: LanguageCode;
  field: FieldDefinition;
  language: LanguageCode;
  libraryDir: string;
  onChange: (value: unknown) => void;
  onStatus: (status: Status) => void;
  optionSets?: TemplateOptionSet[];
  templateId: string;
  value: unknown;
}) {
  const choiceOptions = fieldOptionsForTemplate(
    field,
    { id: templateId, optionSets } as KnowledgeTemplate,
    language,
    fallbackLanguage,
  );
  const missing = requiredMissing(field, value);
  const label = (
    <label className="input-label">
      {field.label}
      {field.required && <em>*</em>}
      {missing && <span>必填</span>}
    </label>
  );

  if (field.type === "markdown") {
    return (
      <MarkdownFieldInput
        entryId={entryId}
        field={field}
        label={label}
        libraryDir={libraryDir}
        onChange={onChange}
        onStatus={onStatus}
        templateId={templateId}
        value={String(value ?? "")}
      />
    );
  }

  if (field.type === "textarea") {
    return (
      <div className="form-field">
        {label}
        <textarea
          placeholder={field.placeholder}
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    );
  }

  if (field.type === "boolean") {
    return (
      <div className="form-field inline-field">
        {label}
        <label className="switch">
          <input
            checked={Boolean(value)}
            type="checkbox"
            onChange={(event) => onChange(event.target.checked)}
          />
          <span />
        </label>
      </div>
    );
  }

  if (field.type === "select") {
    return (
      <div className="form-field">
        {label}
        <select
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">请选择</option>
          {choiceOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.type === "multiselect") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <div className="form-field">
        {label}
        <MultiSelectInput
          onChange={(nextValue) => onChange(nextValue)}
          options={choiceOptions}
          value={selected}
        />
      </div>
    );
  }

  if (field.type === "tags") {
    return (
      <div className="form-field">
        {label}
        <input
          placeholder={field.placeholder}
          value={Array.isArray(value) ? value.join("，") : ""}
          onChange={(event) =>
            onChange(
              event.target.value
                .split(/[，,]/)
                .map((item) => item.trim())
                .filter(Boolean),
            )
          }
        />
      </div>
    );
  }

  if (field.type === "parameterTable") {
    return (
      <ParameterTableInput
        label={label}
        onChange={onChange}
        value={Array.isArray(value) ? (value as ParameterRow[]) : []}
      />
    );
  }

  if (field.type === "stateMachine") {
    return (
      <div className="form-field state-machine-form-field">
        {label}
        <StateMachineView
          editable
          entry={{ id: entryId, templateId }}
          libraryDir={libraryDir}
          onChange={onChange}
          value={value}
        />
      </div>
    );
  }

  if (field.type === "tileSize") {
    return (
      <TileSizeInput
        label={label}
        onChange={onChange}
        value={normalizeTileSizeValue(value)}
      />
    );
  }

  if (
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence"
  ) {
    return (
      <RichImageInput
        entryId={entryId}
        field={field}
        label={label}
        libraryDir={libraryDir}
        onChange={onChange}
        onStatus={onStatus}
        templateId={templateId}
        value={normalizeRichImageValue(
          value,
          field.type === "frameSequence" ? "sequence" : "single",
        )}
      />
    );
  }

  return (
    <div className="form-field">
      {label}
      <input
        placeholder={field.placeholder}
        type={field.type === "number" ? "number" : "text"}
        value={String(value ?? "")}
        onChange={(event) =>
          onChange(
            field.type === "number" ? Number(event.target.value) : event.target.value,
          )
        }
      />
    </div>
  );
}

function MarkdownFieldInput({
  entryId,
  field,
  label,
  libraryDir,
  onChange,
  onStatus,
  templateId,
  value,
}: {
  entryId: string;
  field: FieldDefinition;
  label: ReactNode;
  libraryDir: string;
  onChange: (value: unknown) => void;
  onStatus: (status: Status) => void;
  templateId: string;
  value: string;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleInsertImages() {
    const textarea = textareaRef.current;
    const selectionStart = textarea?.selectionStart ?? value.length;
    const selectionEnd = textarea?.selectionEnd ?? selectionStart;
    setUploading(true);
    try {
      const imported = await importEntryImages(
        libraryDir,
        templateId,
        entryId,
        field.id,
        true,
      );
      if (!imported.length) return;
      const paths = imported.map((path) =>
        entryMarkdownImagePath(path, templateId, entryId),
      );
      const next = insertMarkdownImages(
        value,
        selectionStart,
        selectionEnd,
        paths,
      );
      onChange(next.value);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
        textareaRef.current?.setSelectionRange(
          next.selectionStart,
          next.selectionEnd,
        );
      });
      onStatus({
        tone: "ok",
        text: `已在正文中插入 ${imported.length} 张图片。`,
      });
    } catch (error) {
      onStatus({ tone: "warn", text: `正文图片导入失败：${String(error)}` });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="form-field markdown-field-input">
      {label}
      <div className="markdown-field-editor">
        <div className="markdown-field-toolbar">
          <button
            disabled={!libraryDir || uploading}
            onClick={() => void handleInsertImages()}
            title="在光标处插入图片"
            type="button"
          >
            <ImagePlus size={16} />
            {uploading ? "导入中" : "插入图片"}
          </button>
        </div>
        <textarea
          ref={textareaRef}
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}

function MultiSelectInput({
  emptyText = "还没有可选内容。",
  onChange,
  options,
  value,
}: {
  emptyText?: string;
  onChange: (value: string[]) => void;
  options: FieldOption[];
  value: string[];
}) {
  const selected = new Set(value);

  function toggleOption(optionValue: string, checked: boolean) {
    const next = checked
      ? [...value.filter((item) => item !== optionValue), optionValue]
      : value.filter((item) => item !== optionValue);
    onChange(next);
  }

  if (!options.length) {
    return <div className="multi-select-empty">{emptyText}</div>;
  }

  return (
    <div className="multi-select-options">
      {options.map((option) => (
        <label
          className={`multi-select-option ${
            selected.has(option.value) ? "checked" : ""
          }`}
          key={option.value}
        >
          <input
            checked={selected.has(option.value)}
            type="checkbox"
            onChange={(event) =>
              toggleOption(option.value, event.target.checked)
            }
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

const tileSizeParts = [
  ["up", "上"],
  ["right", "右"],
  ["down", "下"],
  ["left", "左"],
] as const;

function TileSizeInput({
  label,
  onChange,
  value,
}: {
  label: ReactNode;
  onChange: (value: TileSizeValue) => void;
  value: TileSizeValue;
}) {
  const tileSize = normalizeTileSizeValue(value);

  function updatePart(part: keyof TileSizeValue, rawValue: string) {
    const parsed = Number(rawValue);
    onChange(
      normalizeTileSizeValue({
        ...tileSize,
        [part]: Number.isFinite(parsed) ? parsed : 0,
      }),
    );
  }

  return (
    <div className="form-field">
      {label}
      <div className="tile-size-field">
        <div className="tile-size-controls">
          {tileSizeParts.map(([part, partLabel]) => (
            <label key={part}>
              {partLabel}
              <input
                min={0}
                step={1}
                type="number"
                value={tileSize[part]}
                onChange={(event) => updatePart(part, event.target.value)}
              />
            </label>
          ))}
        </div>
        <TileSizePreview value={tileSize} />
      </div>
    </div>
  );
}

function TileSizePreview({ value }: { value: TileSizeValue }) {
  const tileSize = normalizeTileSizeValue(value);
  const columns = tileSize.left + tileSize.right + 1;
  const rows = tileSize.up + tileSize.down + 1;
  const cellSize = Math.max(18, Math.min(36, Math.floor(220 / Math.max(columns, rows))));
  const style = {
    gridTemplateColumns: `repeat(${columns}, ${cellSize}px)`,
    gridTemplateRows: `repeat(${rows}, ${cellSize}px)`,
  } as CSSProperties;
  const originStyle = {
    left: 8 + tileSize.left * cellSize + cellSize / 2,
    top: 8 + tileSize.up * cellSize + cellSize / 2,
  } as CSSProperties;

  return (
    <div className="tile-size-preview" style={style}>
      {Array.from({ length: rows * columns }).map((_, index) => (
        <span aria-hidden="true" className="tile-size-cell" key={index} />
      ))}
      <span
        aria-label="基准点"
        className="tile-size-origin-dot"
        style={originStyle}
      />
    </div>
  );
}

function RichImageInput({
  entryId,
  field,
  label,
  libraryDir,
  onChange,
  onStatus,
  templateId,
  value,
}: {
  entryId: string;
  field: FieldDefinition;
  label: ReactNode;
  libraryDir: string;
  onChange: (value: RichImageValue) => void;
  onStatus: (status: Status) => void;
  templateId: string;
  value: RichImageValue;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [fitPreview, setFitPreview] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [sources, setSources] = useState<string[]>([]);
  const frames = value.frames;
  const isSequence = value.mode === "sequence";
  const previewScalePercent = Math.round(previewScale * 100);
  const previewStyle = {
    "--rich-image-scale": String(previewScale),
  } as CSSProperties;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await Promise.all(
        frames.map(async (assetPath) => {
          try {
            return await loadLibraryAsset(libraryDir, assetPath);
          } catch {
            return "";
          }
        }),
      );
      if (!cancelled) setSources(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, [frames, libraryDir]);

  useEffect(() => {
    if (currentIndex >= frames.length) {
      setCurrentIndex(Math.max(0, frames.length - 1));
    }
    if (frames.length < 2 || !isSequence) setPlaying(false);
  }, [currentIndex, frames.length, isSequence]);

  useEffect(() => {
    if (!playing || frames.length < 2 || !isSequence) return;
    const timer = window.setInterval(() => {
      setCurrentIndex((index) => {
        if (index >= frames.length - 1) {
          if (!value.loop) {
            setPlaying(false);
            return index;
          }
          return 0;
        }
        return index + 1;
      });
    }, richImageFrameDelay(value));
    return () => window.clearInterval(timer);
  }, [frames.length, isSequence, playing, value]);

  function updateValue(patch: Partial<RichImageValue>) {
    onChange({
      ...value,
      ...patch,
      sampling: "point",
      compression: "none",
    });
  }

  function handleModeChange(mode: RichImageValue["mode"]) {
    setPlaying(false);
    setCurrentIndex(0);
    updateValue({
      mode,
      frames: mode === "single" ? frames.slice(0, 1) : frames,
    });
  }

  async function handleUpload(multiple: boolean) {
    try {
      const imported = await importEntryImages(
        libraryDir,
        templateId,
        entryId,
        field.id,
        multiple,
      );
      if (!imported.length) return;
      const nextFrames = multiple ? [...frames, ...imported] : [imported[0]];
      updateValue({
        mode: multiple ? "sequence" : "single",
        frames: nextFrames,
      });
      setCurrentIndex(multiple ? frames.length : 0);
      onStatus({
        tone: "ok",
        text: multiple
          ? `已导入 ${imported.length} 张序列帧。`
          : "图片已导入。",
      });
    } catch (error) {
      onStatus({ tone: "warn", text: `富图片导入失败：${String(error)}` });
    }
  }

  function removeFrame(index: number) {
    const next = frames.filter((_, frameIndex) => frameIndex !== index);
    updateValue({ frames: next });
    setCurrentIndex(Math.min(index, Math.max(0, next.length - 1)));
  }

  function zoomPreview(delta: number) {
    setFitPreview(false);
    setPreviewScale((current) =>
      Math.min(4, Math.max(0.25, Number((current + delta).toFixed(2)))),
    );
  }

  const currentSource = sources[currentIndex] ?? "";

  return (
    <div className="form-field">
      {label}
      <div className="media-field">
        <div className="rich-image-settings">
          <label>
            类型
            <select
              value={value.mode}
              onChange={(event) =>
                handleModeChange(event.target.value as RichImageValue["mode"])
              }
            >
              <option value="single">单帧图片</option>
              <option value="sequence">序列帧</option>
            </select>
          </label>
          <label>
            播放速度
            <input
              disabled={!isSequence}
              max={60}
              min={1}
              type="number"
              value={value.fps}
              onChange={(event) =>
                updateValue({ fps: Number(event.target.value) })
              }
            />
          </label>
          <label className="check-row rich-image-loop">
            <input
              checked={value.loop}
              disabled={!isSequence}
              type="checkbox"
              onChange={(event) => updateValue({ loop: event.target.checked })}
            />
            重播
          </label>
          <span>点采样 / 不压缩</span>
        </div>
        <div className="rich-image-toolbar">
          <button onClick={() => zoomPreview(-0.25)} title="缩小">
            <ZoomOut size={16} />
            缩小
          </button>
          <span>{fitPreview ? "适应窗口" : `${previewScalePercent}%`}</span>
          <button onClick={() => zoomPreview(0.25)} title="放大">
            <ZoomIn size={16} />
            放大
          </button>
          <button
            className={fitPreview ? "active" : ""}
            onClick={() => {
              setFitPreview(true);
              setPreviewScale(1);
            }}
            title="适应窗口"
          >
            <Maximize2 size={16} />
            适应窗口
          </button>
        </div>
        <div
          className={`media-preview rich-image-preview ${
            fitPreview ? "fit-preview" : "scaled-preview"
          }`}
          style={previewStyle}
        >
          {currentSource ? (
            <img alt={`${field.label} ${currentIndex + 1}`} src={currentSource} />
          ) : (
            <div className="media-empty">
              <Images size={28} />
              <span>未上传富图片</span>
            </div>
          )}
        </div>
        <div className="sequence-controls">
          <button
            className="sequence-step"
            disabled={!isSequence || frames.length < 2}
            onClick={() =>
              setCurrentIndex((index) =>
                index === 0 ? frames.length - 1 : index - 1,
              )
            }
            title="上一帧"
          >
            <StepBack size={16} />
          </button>
          <button
            className="sequence-step"
            disabled={!isSequence || frames.length < 2}
            onClick={() => setPlaying((current) => !current)}
            title={playing ? "暂停" : "播放"}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button
            className="sequence-step"
            disabled={!isSequence || frames.length < 2}
            onClick={() => setCurrentIndex((index) => (index + 1) % frames.length)}
            title="下一帧"
          >
            <StepForward size={16} />
          </button>
          <span>
            {frames.length ? currentIndex + 1 : 0} / {frames.length}
          </span>
          <button disabled={!libraryDir} onClick={() => void handleUpload(false)}>
            <Upload size={16} />
            上传单帧
          </button>
          <button disabled={!libraryDir} onClick={() => void handleUpload(true)}>
            <Upload size={16} />
            上传序列帧
          </button>
          <button
            disabled={!frames.length}
            onClick={() => updateValue({ frames: [] })}
          >
            <X size={16} />
            清空
          </button>
        </div>
        {frames.length > 0 && (
          <div className="sequence-strip">
            {frames.map((assetPath, index) => (
              <div
                className={index === currentIndex ? "active" : ""}
                key={`${assetPath}-${index}`}
              >
                <button onClick={() => setCurrentIndex(index)} title={`第 ${index + 1} 帧`}>
                  {sources[index] ? (
                    <img alt="" src={sources[index]} />
                  ) : (
                    <Images size={15} />
                  )}
                  <span>{index + 1}</span>
                </button>
                <button
                  className="frame-remove"
                  onClick={() => removeFrame(index)}
                  title="删除这一帧"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ParameterTableInput({
  label,
  onChange,
  value,
}: {
  label: ReactNode;
  onChange: (value: ParameterRow[]) => void;
  value: ParameterRow[];
}) {
  function updateRow(index: number, patch: Partial<ParameterRow>) {
    onChange(value.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  }

  return (
    <div className="form-field">
      {label}
      <div className="parameter-table">
        <div className="param-head">
          <span>参数名</span>
          <span>类型</span>
          <span>必填</span>
          <span>默认值</span>
          <span>描述</span>
          <span />
        </div>
        {value.map((row, index) => (
          <div className="param-row" key={`${row.name}-${index}`}>
            <input
              value={row.name}
              onChange={(event) => updateRow(index, { name: event.target.value })}
            />
            <input
              value={row.type}
              onChange={(event) => updateRow(index, { type: event.target.value })}
            />
            <input
              checked={row.required}
              type="checkbox"
              onChange={(event) =>
                updateRow(index, { required: event.target.checked })
              }
            />
            <input
              value={row.defaultValue}
              onChange={(event) =>
                updateRow(index, { defaultValue: event.target.value })
              }
            />
            <input
              value={row.description}
              onChange={(event) =>
                updateRow(index, { description: event.target.value })
              }
            />
            <button
              className="icon-button"
              onClick={() => onChange(value.filter((_, rowIndex) => rowIndex !== index))}
              title="删除参数"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        <button
          className="add-row"
          onClick={() =>
            onChange([
              ...value,
              {
                name: "",
                type: "",
                required: false,
                defaultValue: "",
                description: "",
              },
            ])
          }
        >
          <Plus size={16} />
          添加参数
        </button>
      </div>
    </div>
  );
}

function TemplateDesigner({
  draftTemplate,
  iconSrc,
  onAddField,
  onClearIcon,
  onCopyTemplate,
  onDeleteTemplate,
  onReorderField,
  onRemoveField,
  onSaveTemplate,
  onUploadIcon,
  onUpdateDraft,
  onUpdateField,
}: {
  draftTemplate?: KnowledgeTemplate;
  iconSrc: string;
  onAddField: () => void;
  onClearIcon: () => void;
  onCopyTemplate: () => void;
  onDeleteTemplate: () => void;
  onReorderField: (fromIndex: number, toIndex: number) => void;
  onRemoveField: (index: number) => void;
  onSaveTemplate: () => void;
  onUploadIcon: () => void;
  onUpdateDraft: (patch: Partial<KnowledgeTemplate>) => void;
  onUpdateField: (index: number, patch: Partial<FieldDefinition>) => void;
}) {
  const [activeDesignerTab, setActiveDesignerTab] =
    useState<TemplateDesignerTab>("fields");
  const [draggingFieldIndex, setDraggingFieldIndex] = useState<number | null>(null);
  const [dragOverFieldIndex, setDragOverFieldIndex] = useState<number | null>(null);
  const fieldListRef = useRef<HTMLDivElement>(null);
  const draggingFieldIndexRef = useRef<number | null>(null);
  const dragOverFieldIndexRef = useRef<number | null>(null);

  function updateFieldDragOver(index: number | null) {
    dragOverFieldIndexRef.current = index;
    setDragOverFieldIndex(index);
  }

  function fieldIndexFromPoint(clientY: number) {
    const cards = Array.from(
      fieldListRef.current?.querySelectorAll<HTMLElement>(
        ".field-designer-card",
      ) ?? [],
    );
    if (!cards.length) return null;

    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    for (const [index, card] of cards.entries()) {
      const rect = card.getBoundingClientRect();
      const distance = Math.abs(clientY - (rect.top + rect.height / 2));
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    }
    return closestIndex;
  }

  function handleFieldPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    index: number,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingFieldIndexRef.current = index;
    setDraggingFieldIndex(index);
    updateFieldDragOver(index);
  }

  function handleFieldPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (draggingFieldIndexRef.current === null) return;
    event.preventDefault();
    updateFieldDragOver(fieldIndexFromPoint(event.clientY));
  }

  function handleFieldPointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (draggingFieldIndexRef.current === null) return;
    event.preventDefault();
    const fromIndex = draggingFieldIndexRef.current;
    const toIndex =
      dragOverFieldIndexRef.current ?? fieldIndexFromPoint(event.clientY);
    if (toIndex !== null && fromIndex !== toIndex) {
      onReorderField(fromIndex, toIndex);
    }
    clearFieldDragState();
  }

  function clearFieldDragState() {
    draggingFieldIndexRef.current = null;
    dragOverFieldIndexRef.current = null;
    setDraggingFieldIndex(null);
    setDragOverFieldIndex(null);
  }

  if (!draftTemplate) {
    return (
      <div className="workspace-empty">
        <LayoutTemplate size={34} />
        <h2>选择知识类型后开始设置</h2>
      </div>
    );
  }
  const textFields = draftTemplate.fields.filter((field) => field.type === "text");
  const mediaFields = draftTemplate.fields.filter(
    (field) =>
      field.type === "richImage" ||
      field.type === "image" ||
      field.type === "frameSequence",
  );
  const titleFieldId = textFields.some(
    (field) => field.id === draftTemplate.titleFieldId,
  )
    ? draftTemplate.titleFieldId
    : "";
  const iconFieldId = mediaFields.some(
    (field) => field.id === draftTemplate.iconFieldId,
  )
    ? draftTemplate.iconFieldId
    : "";
  const descriptionFieldId = textFields.some(
    (field) => field.id === draftTemplate.descriptionFieldId,
  )
    ? draftTemplate.descriptionFieldId
    : "";

  return (
    <div className="template-designer">
      <div className="template-designer-tabs">
        <button
          className={activeDesignerTab === "fields" ? "active" : ""}
          onClick={() => setActiveDesignerTab("fields")}
        >
          字段配置
        </button>
        <button
          className={activeDesignerTab === "options" ? "active" : ""}
          onClick={() => setActiveDesignerTab("options")}
        >
          选项配置
        </button>
        <button
          className={activeDesignerTab === "groups" ? "active" : ""}
          onClick={() => setActiveDesignerTab("groups")}
        >
          分组配置
        </button>
      </div>
      {activeDesignerTab === "fields" ? (
      <>
      <div className="designer-panel">
        <div className="panel-heading">
          <div>
            <span>知识类型</span>
            <strong>{draftTemplate.name}</strong>
          </div>
          <div className="button-row">
            <button onClick={onCopyTemplate}>
              <Copy size={16} />
              复制
            </button>
            <button onClick={onSaveTemplate}>
              <Save size={16} />
              保存类型
            </button>
            <button className="danger-ghost" onClick={onDeleteTemplate}>
              <Trash2 size={16} />
              删除
            </button>
          </div>
        </div>

        <div className="template-meta-grid">
          <label>
            类型名称
            <input
              value={draftTemplate.name}
              onChange={(event) => onUpdateDraft({ name: event.target.value })}
            />
          </label>
          <label>
            标识
            <input disabled value={draftTemplate.id} />
          </label>
          <label>
            默认图标
            <select
              value={templateIconName(draftTemplate)}
              onChange={(event) => onUpdateDraft({ icon: event.target.value })}
            >
              {templateIconOptions.map((option) => (
                <option key={option.name} value={option.name}>
                  {option.label} / {option.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            颜色
            <input
              type="color"
              value={draftTemplate.color}
              onChange={(event) => onUpdateDraft({ color: event.target.value })}
            />
          </label>
          <label>
            知识标题字段
            <select
              value={titleFieldId}
              onChange={(event) =>
                onUpdateDraft({
                  titleFieldId: event.target.value || undefined,
                })
              }
            >
              <option value="">未设置</option>
              {textFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label} / {field.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            知识图标字段
            <select
              value={iconFieldId}
              onChange={(event) =>
                onUpdateDraft({
                  iconFieldId: event.target.value || undefined,
                })
              }
            >
              <option value="">未设置</option>
              {mediaFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label} / {fieldTypeLabels[field.type]} / {field.id}
                </option>
              ))}
            </select>
          </label>
          <label>
            小字说明字段
            <select
              value={descriptionFieldId}
              onChange={(event) =>
                onUpdateDraft({
                  descriptionFieldId: event.target.value || undefined,
                })
              }
            >
              <option value="">未设置</option>
              {textFields.map((field) => (
                <option key={field.id} value={field.id}>
                  {field.label} / {field.id}
                </option>
              ))}
            </select>
          </label>
          <label className="wide">
            简介
            <input
              value={draftTemplate.description}
              onChange={(event) =>
                onUpdateDraft({ description: event.target.value })
              }
            />
          </label>
          <div className="template-icon-editor wide">
            <div
              className="template-icon-preview"
              style={{ background: draftTemplate.color }}
            >
              <TemplateIcon
                size={24}
                src={iconSrc}
                template={draftTemplate}
              />
            </div>
            <div className="template-icon-controls">
              <strong>图标图片</strong>
              <div className="button-row">
                <button onClick={onUploadIcon}>
                  <Upload size={16} />
                  上传图片
                </button>
                <button
                  disabled={!draftTemplate.iconImage}
                  onClick={onClearIcon}
                >
                  <X size={16} />
                  移除图片
                </button>
              </div>
            </div>
            <span>{draftTemplate.iconImage ? "已上传图片" : "未上传图片"}</span>
          </div>
        </div>

        <div className="field-designer-header">
          <strong>字段</strong>
          <button onClick={onAddField}>
            <Plus size={16} />
            添加字段
          </button>
        </div>
        <div className="field-designer-list" ref={fieldListRef}>
          {draftTemplate.fields.map((field, index) => (
            <div
              className={`field-designer-card ${
                draggingFieldIndex === index ? "dragging" : ""
              } ${
                dragOverFieldIndex === index && draggingFieldIndex !== index
                  ? "drag-over"
                  : ""
              }`}
              data-field-id={field.id}
              data-field-index={index}
              key={index}
            >
              <div className="field-card-top">
                <span
                  className="field-drag-handle"
                  onPointerCancel={clearFieldDragState}
                  onPointerDown={(event) => handleFieldPointerDown(event, index)}
                  onPointerMove={handleFieldPointerMove}
                  onPointerUp={handleFieldPointerUp}
                  role="button"
                  tabIndex={0}
                  title="拖动调整位置"
                >
                  <GripVertical size={16} />
                </span>
                <span className="field-order">{index + 1}</span>
                <input
                  value={field.label}
                  onChange={(event) =>
                    onUpdateField(index, {
                      label: event.target.value,
                      id:
                        field.id.startsWith("field") || !field.id
                          ? slugify(event.target.value, field.id || `field${index + 1}`)
                          : field.id,
                    })
                  }
                />
                <select
                  value={field.type}
                  onChange={(event) => {
                    const type = event.target.value as FieldType;
                    onUpdateField(index, {
                      type,
                      defaultValue: defaultValueForField({
                        ...field,
                        defaultValue: undefined,
                        type,
                      }),
                    });
                  }}
                >
                  {fieldTypes.map((type) => (
                    <option key={type} value={type}>
                      {fieldTypeLabels[type]}
                    </option>
                  ))}
                </select>
                <button
                  className="danger-ghost"
                  onClick={() => onRemoveField(index)}
                  title="删除字段"
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="field-card-grid">
                <label>
                  字段 ID
                  <input
                    value={field.id}
                    onChange={(event) =>
                      onUpdateField(index, {
                        id: normalizeSlugInput(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  占位提示
                  <input
                    value={field.placeholder ?? ""}
                    onChange={(event) =>
                      onUpdateField(index, { placeholder: event.target.value })
                    }
                  />
                </label>
                <label>
                  默认值
                  <input
                    disabled={fieldsWithoutTextDefault.has(field.type)}
                    value={
                      fieldsWithoutTextDefault.has(field.type)
                        ? ""
                        : String(field.defaultValue ?? "")
                    }
                    onChange={(event) =>
                      onUpdateField(index, { defaultValue: event.target.value })
                    }
                  />
                </label>
                <label className="check-row">
                  <input
                    checked={field.required}
                    type="checkbox"
                    onChange={(event) =>
                      onUpdateField(index, { required: event.target.checked })
                    }
                  />
                  必填
                </label>
                <label
                  className={`check-row ${
                    fieldCanBeConfiguredForExport(field) ? "" : "disabled"
                  }`}
                >
                  <input
                    checked={
                      fieldCanBeConfiguredForExport(field) &&
                      fieldExportEnabled(draftTemplate, field)
                    }
                    disabled={!fieldCanBeConfiguredForExport(field)}
                    type="checkbox"
                    onChange={(event) =>
                      onUpdateDraft({
                        exportDisabledFieldIds: nextExportDisabledFieldIds(
                          draftTemplate,
                          field,
                          event.target.checked,
                        ),
                      })
                    }
                  />
                  允许导出
                </label>
                {isChoiceField(field) && (
                  <label className="wide">
                    选项来源
                    <select
                      value={field.optionSetId ?? ""}
                      onChange={(event) =>
                        onUpdateField(index, {
                          optionSetId: event.target.value || undefined,
                          options: undefined,
                        })
                      }
                    >
                      <option value="">未设置</option>
                      {(draftTemplate.optionSets ?? []).map((optionSet) => (
                        <option key={optionSet.id} value={optionSet.id}>
                          {optionSet.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="placeholder-help">
                  占位符：{"{{"}
                  {field.id}
                  {"}}"} 或 {"{{"}
                  {field.label}
                  {"}}"}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="designer-panel markdown-template-panel">
        <div className="panel-heading">
          <div>
            <span>Markdown 查看样式</span>
            <strong>由字段自动生成</strong>
          </div>
        </div>
        <textarea
          aria-label="Markdown 查看样式"
          readOnly
          value={generatedMarkdownTemplate(draftTemplate)}
        />
      </div>
      </>
      ) : activeDesignerTab === "options" ? (
      <OptionSetsDesigner
        draftTemplate={draftTemplate}
        onCopyTemplate={onCopyTemplate}
        onDeleteTemplate={onDeleteTemplate}
        onSaveTemplate={onSaveTemplate}
        onUpdateDraft={onUpdateDraft}
      />
      ) : (
      <GroupOptionsDesigner
        draftTemplate={draftTemplate}
        onCopyTemplate={onCopyTemplate}
        onDeleteTemplate={onDeleteTemplate}
        onSaveTemplate={onSaveTemplate}
        onUpdateDraft={onUpdateDraft}
      />
      )}
    </div>
  );
}

function GroupOptionsDesigner({
  draftTemplate,
  onCopyTemplate,
  onDeleteTemplate,
  onSaveTemplate,
  onUpdateDraft,
}: {
  draftTemplate: KnowledgeTemplate;
  onCopyTemplate: () => void;
  onDeleteTemplate: () => void;
  onSaveTemplate: () => void;
  onUpdateDraft: (patch: Partial<KnowledgeTemplate>) => void;
}) {
  const groupOptions = draftTemplate.groupOptions ?? [];
  const primaryGroupOptions = groupOptions.filter(
    (group) => groupOptionLevel(group) === 1,
  );

  function updateGroupOptions(nextGroups: TemplateGroupOption[]) {
    onUpdateDraft({
      groupOptions: normalizeTemplateGroups(nextGroups),
    });
  }

  function addGroup() {
    const index = groupOptions.length + 1;
    updateGroupOptions([
      ...groupOptions,
      {
        id: makeId("group"),
        label: `分组 ${index}`,
        level: 1,
        translations: { [defaultLanguage]: `分组 ${index}` },
      },
    ]);
  }

  function updateGroup(index: number, patch: Partial<TemplateGroupOption>) {
    updateGroupOptions(
      groupOptions.map((group, groupIndex) =>
        groupIndex === index ? normalizeGroupOption({ ...group, ...patch }) : group,
      ),
    );
  }

  function removeGroup(index: number) {
    updateGroupOptions(groupOptions.filter((_, groupIndex) => groupIndex !== index));
  }

  function updateGroupLanguage(
    index: number,
    language: LanguageCode,
    text: string,
  ) {
    const group = groupOptions[index];
    if (!group) return;
    const translations = { ...(group.translations ?? {}) };
    if (text.trim()) {
      translations[language] = text;
    } else {
      delete translations[language];
    }
    updateGroup(index, {
      label: language === defaultLanguage ? text : group.label,
      translations,
    });
  }

  return (
    <div className="designer-panel group-options-panel">
      <div className="panel-heading">
        <div>
          <span>分组配置</span>
          <strong>先创建分组，知识编辑时再选择</strong>
        </div>
        <div className="button-row">
          <button onClick={addGroup}>
            <Plus size={16} />
            添加分组
          </button>
          <button onClick={onCopyTemplate}>
            <Copy size={16} />
            复制
          </button>
          <button onClick={onSaveTemplate}>
            <Save size={16} />
            保存类型
          </button>
          <button className="danger-ghost" onClick={onDeleteTemplate}>
            <Trash2 size={16} />
            删除
          </button>
        </div>
      </div>

      {groupOptions.length === 0 ? (
        <div className="option-empty">
          <ListTree size={28} />
          <span>还没有分组。</span>
        </div>
      ) : (
        <div className="group-option-list">
          {groupOptions.map((group, groupIndex) => (
            <section className="group-option-card" key={group.id}>
              <div className="group-option-main">
                <label>
                  分组 ID
                  <input disabled value={group.id} />
                </label>
                <label>
                  分组层级
                  <select
                    value={groupOptionLevel(group)}
                    onChange={(event) =>
                      updateGroup(groupIndex, {
                        level: Number(event.target.value) === 2 ? 2 : 1,
                      })
                    }
                  >
                    <option value={1}>一级分组</option>
                    <option value={2}>二级分组</option>
                  </select>
                </label>
                <div>
                  <span>当前显示</span>
                  <strong>
                    {groupOptionLabel(group, defaultLanguage, defaultLanguage)}
                  </strong>
                </div>
                <button
                  className="danger-ghost"
                  onClick={() => removeGroup(groupIndex)}
                  title="删除分组"
                >
                  <Trash2 size={15} />
                </button>
              </div>

              {groupOptionLevel(group) === 2 && (
                <div className="group-option-parents">
                  <span>所属一级分组</span>
                  <MultiSelectInput
                    emptyText="未配置一级分组。"
                    onChange={(parentIds) => updateGroup(groupIndex, { parentIds })}
                    options={primaryGroupOptions.map((primary) => ({
                      label: groupOptionLabel(
                        primary,
                        defaultLanguage,
                        defaultLanguage,
                      ),
                      value: primary.id,
                    }))}
                    value={group.parentIds ?? []}
                  />
                </div>
              )}

              <div className="option-locales">
                {supportedLanguages.map((language) => (
                  <label key={language.code}>
                    <span className={`language-flag flag-${language.code}`} />
                    {language.label}
                    <input
                      value={
                        group.translations?.[language.code] ??
                        (language.code === defaultLanguage ? group.label : "")
                      }
                      onChange={(event) =>
                        updateGroupLanguage(
                          groupIndex,
                          language.code,
                          event.target.value,
                        )
                      }
                    />
                  </label>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function OptionSetsDesigner({
  draftTemplate,
  onCopyTemplate,
  onDeleteTemplate,
  onSaveTemplate,
  onUpdateDraft,
}: {
  draftTemplate: KnowledgeTemplate;
  onCopyTemplate: () => void;
  onDeleteTemplate: () => void;
  onSaveTemplate: () => void;
  onUpdateDraft: (patch: Partial<KnowledgeTemplate>) => void;
}) {
  const optionSets = draftTemplate.optionSets ?? [];

  function updateOptionSets(nextOptionSets: TemplateOptionSet[]) {
    onUpdateDraft({ optionSets: nextOptionSets.map((item) => normalizeOptionSet(item)) });
  }

  function addOptionSet() {
    const index = optionSets.length + 1;
    updateOptionSets([
      ...optionSets,
      {
        id: makeId("option-set"),
        name: `选项 ${index}`,
        items: [],
      },
    ]);
  }

  function updateOptionSet(index: number, patch: Partial<TemplateOptionSet>) {
    updateOptionSets(
      optionSets.map((optionSet, optionSetIndex) =>
        optionSetIndex === index ? { ...optionSet, ...patch } : optionSet,
      ),
    );
  }

  function removeOptionSet(index: number) {
    const removed = optionSets[index];
    onUpdateDraft({
      optionSets: optionSets.filter((_, optionSetIndex) => optionSetIndex !== index),
      fields: draftTemplate.fields.map((field) =>
        field.optionSetId === removed?.id
          ? { ...field, optionSetId: undefined }
          : field,
      ),
    });
  }

  function addOptionItem(optionSetIndex: number) {
    const optionSet = optionSets[optionSetIndex];
    if (!optionSet) return;
    const itemIndex = optionSet.items.length + 1;
    updateOptionSet(optionSetIndex, {
      items: [
        ...optionSet.items,
        {
          id: makeId("option-item"),
          value: `option${itemIndex}`,
          label: `可选内容 ${itemIndex}`,
          translations: { [defaultLanguage]: `可选内容 ${itemIndex}` },
        },
      ],
    });
  }

  function updateOptionItem(
    optionSetIndex: number,
    itemIndex: number,
    patch: Partial<TemplateOptionItem>,
  ) {
    const optionSet = optionSets[optionSetIndex];
    if (!optionSet) return;
    updateOptionSet(optionSetIndex, {
      items: optionSet.items.map((item, currentIndex) =>
        currentIndex === itemIndex ? normalizeOptionItem({ ...item, ...patch }) : item,
      ),
    });
  }

  function removeOptionItem(optionSetIndex: number, itemIndex: number) {
    const optionSet = optionSets[optionSetIndex];
    if (!optionSet) return;
    updateOptionSet(optionSetIndex, {
      items: optionSet.items.filter((_, currentIndex) => currentIndex !== itemIndex),
    });
  }

  function updateOptionItemLanguage(
    optionSetIndex: number,
    itemIndex: number,
    language: LanguageCode,
    text: string,
  ) {
    const optionSet = optionSets[optionSetIndex];
    const item = optionSet?.items[itemIndex];
    if (!optionSet || !item) return;
    const translations = { ...(item.translations ?? {}) };
    if (text.trim()) {
      translations[language] = text;
    } else {
      delete translations[language];
    }
    updateOptionItem(optionSetIndex, itemIndex, {
      label: language === defaultLanguage ? text : item.label,
      translations,
    });
  }

  return (
    <div className="designer-panel option-sets-panel">
      <div className="panel-heading">
        <div>
          <span>选项配置</span>
          <strong>给单选和多选字段提供可选内容</strong>
        </div>
        <div className="button-row">
          <button onClick={addOptionSet}>
            <Plus size={16} />
            添加选项
          </button>
          <button onClick={onCopyTemplate}>
            <Copy size={16} />
            复制
          </button>
          <button onClick={onSaveTemplate}>
            <Save size={16} />
            保存类型
          </button>
          <button className="danger-ghost" onClick={onDeleteTemplate}>
            <Trash2 size={16} />
            删除
          </button>
        </div>
      </div>

      {optionSets.length === 0 ? (
        <div className="option-empty">
          <ListTree size={28} />
          <span>还没有选项。</span>
        </div>
      ) : (
        <div className="option-set-list">
          {optionSets.map((optionSet, optionSetIndex) => (
            <section className="option-set-card" key={optionSet.id}>
              <div className="option-set-header">
                <label>
                  选项名称
                  <input
                    value={optionSet.name}
                    onChange={(event) =>
                      updateOptionSet(optionSetIndex, {
                        name: event.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  选项 ID
                  <input disabled value={optionSet.id} />
                </label>
                <button onClick={() => addOptionItem(optionSetIndex)}>
                  <Plus size={16} />
                  添加可选内容
                </button>
                <button
                  className="danger-ghost"
                  onClick={() => removeOptionSet(optionSetIndex)}
                  title="删除选项"
                >
                  <Trash2 size={16} />
                  删除
                </button>
              </div>

              <div className="option-item-list">
                {optionSet.items.length === 0 ? (
                  <p className="option-item-empty">还没有可选内容。</p>
                ) : (
                  optionSet.items.map((item, itemIndex) => (
                    <div className="option-item-card" key={item.id}>
                      <div className="option-item-main">
                        <label>
                          内容值
                          <input
                            value={item.value}
                            onChange={(event) =>
                              updateOptionItem(optionSetIndex, itemIndex, {
                                value: event.target.value,
                              })
                            }
                          />
                        </label>
                        <div>
                          <span>当前显示</span>
                          <strong>
                            {optionItemLabel(
                              item,
                              defaultLanguage,
                              defaultLanguage,
                            )}
                          </strong>
                        </div>
                        <button
                          className="danger-ghost"
                          onClick={() => removeOptionItem(optionSetIndex, itemIndex)}
                          title="删除可选内容"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="option-locales">
                        {supportedLanguages.map((language) => (
                          <label key={language.code}>
                            <span>
                              <i
                                aria-hidden="true"
                                className={`language-flag flag-${language.code}`}
                              />
                              {language.label}
                            </span>
                            <input
                              value={
                                language.code === defaultLanguage
                                  ? item.label
                                  : item.translations?.[language.code] ?? ""
                              }
                              onChange={(event) =>
                                updateOptionItemLanguage(
                                  optionSetIndex,
                                  itemIndex,
                                  language.code,
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
