import type { LanguageCode } from "./i18n";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "select"
  | "multiselect"
  | "tags"
  | "parameterTable"
  | "richImage"
  | "image"
  | "frameSequence"
  | "stateMachine"
  | "tileSize"
  | "markdown";

export interface FieldOption {
  label: string;
  value: string;
}

export interface FieldDefinition {
  id: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder?: string;
  defaultValue?: unknown;
  options?: FieldOption[];
  optionSetId?: string;
}

export interface TemplateOptionItem {
  id: string;
  value: string;
  label: string;
  translations?: Partial<Record<LanguageCode, string>>;
}

export interface TemplateOptionSet {
  id: string;
  name: string;
  items: TemplateOptionItem[];
}

export interface TemplateGroupOption {
  id: string;
  label: string;
  level?: 1 | 2;
  parentIds?: string[];
  translations?: Partial<Record<LanguageCode, string>>;
}

export interface KnowledgeTemplate {
  id: string;
  syncVersion?: number;
  name: string;
  description: string;
  icon?: string;
  iconImage?: string;
  titleFieldId?: string;
  iconFieldId?: string;
  descriptionFieldId?: string;
  color: string;
  fields: FieldDefinition[];
  exportDisabledFieldIds?: string[];
  optionSets?: TemplateOptionSet[];
  groupOptions?: TemplateGroupOption[];
  markdownTemplate: string;
  translations?: Partial<Record<LanguageCode, KnowledgeTemplateTranslation>>;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeTemplateTranslation {
  name?: string;
  description?: string;
  fields?: FieldDefinition[];
  markdownTemplate?: string;
}

export interface ParameterRow {
  name: string;
  type: string;
  required: boolean;
  defaultValue: string;
  description: string;
}

export interface RichImageValue {
  mode: "single" | "sequence";
  frames: string[];
  fps: number;
  loop: boolean;
  sampling: "point";
  compression: "none";
}

export interface TileSizeValue {
  up: number;
  right: number;
  down: number;
  left: number;
}

export interface KnowledgeEntry {
  id: string;
  syncVersion?: number;
  templateId: string;
  title: string;
  groupIds?: string[];
  exportStatus?: WikiExportStatus;
  exportSortOrder?: number;
  values: Record<string, unknown>;
  translations?: Partial<Record<LanguageCode, KnowledgeEntryTranslation>>;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export type WikiExportStatus = "published" | "maintenance" | "deprecated";

export type StateMachineSourceScope = "local" | "network" | "both";

export interface StateMachineSourceRef {
  label: string;
  path: string;
  symbol?: string;
  line?: number;
}

export type StateMachineComparisonStatus =
  | "match"
  | "mismatch"
  | "unverified"
  | "missing";

export interface StateMachineComparison {
  id: string;
  label: string;
  designValue: string;
  implementationValue?: string;
  status: StateMachineComparisonStatus;
  note?: string;
  sourceRefs?: StateMachineSourceRef[];
}

export interface StateMachineAnimationFrame {
  assetPath: string;
  durationMs: number;
  width?: number;
  height?: number;
  pivotX?: number;
  pivotY?: number;
}

export interface StateMachineAnimationClip {
  id: string;
  label: string;
  track: string;
  frames: StateMachineAnimationFrame[];
  sampleRate: number;
  loop: boolean;
  notes?: string;
  comparisons?: StateMachineComparison[];
  sourceRefs?: StateMachineSourceRef[];
}

export type StateMachineActionPhase =
  | "enter"
  | "update"
  | "fixedUpdate"
  | "exit"
  | "event";

export interface StateMachineAction {
  id: string;
  phase: StateMachineActionPhase;
  category: string;
  summary: string;
  details?: string;
  comparisons?: StateMachineComparison[];
  sourceRefs?: StateMachineSourceRef[];
}

export interface StateMachineParameterEffect {
  id: string;
  parameter: string;
  operation: string;
  value?: string;
  timing: StateMachineActionPhase;
  description: string;
  comparisons?: StateMachineComparison[];
  sourceRefs?: StateMachineSourceRef[];
}

export interface StateMachineState {
  id: string;
  label: string;
  aliases?: string[];
  summary?: string;
  animations: StateMachineAnimationClip[];
  actions: StateMachineAction[];
  parameterEffects: StateMachineParameterEffect[];
  comparisons?: StateMachineComparison[];
  sourceRefs?: StateMachineSourceRef[];
}

export type StateMachineTransitionType =
  | "default"
  | "condition"
  | "event"
  | "force"
  | "internal"
  | "terminal"
  | "risk";

export interface StateMachineTransition {
  id: string;
  from: string;
  to: string;
  label?: string;
  condition: string;
  type: StateMachineTransitionType;
  scope: StateMachineSourceScope;
  comparisons?: StateMachineComparison[];
  sourceRefs?: StateMachineSourceRef[];
}

export interface StateMachineWarning {
  id: string;
  severity: "info" | "warning" | "error";
  title: string;
  description: string;
  stateIds?: string[];
  transitionIds?: string[];
  sourceRefs?: StateMachineSourceRef[];
}

export interface StateMachineValue {
  version: 1;
  defaultStateId: string;
  states: StateMachineState[];
  transitions: StateMachineTransition[];
  warnings: StateMachineWarning[];
  comparisons?: StateMachineComparison[];
}

export interface KnowledgeEntryTranslation {
  title?: string;
  values?: Record<string, unknown>;
}

export interface NavigationLinkRule {
  id: string;
  targetTemplateId: string;
  targetEntryId: string;
  aliases: Partial<Record<LanguageCode, string[]>>;
  sourceTemplateIds: string[];
  enabled: boolean;
}

export interface NavigationLinksFile {
  schemaVersion: 1;
  updatedAt?: string;
  rules: NavigationLinkRule[];
}

export type SourceUpdateKind =
  | "apc-function"
  | "apc-nested-variable"
  | "tile"
  | "shared-code"
  | "shared-localization";

export type SourceUpdateChangeType = "added" | "modified" | "moved" | "removed";

export type SourceUpdateProposalStatus = "pending" | "applied" | "ignored";

export interface SourceUpdateEvidence {
  label: string;
  value: string;
}

export interface SourceUpdateProposal {
  id: string;
  kind: SourceUpdateKind;
  changeType: SourceUpdateChangeType;
  status: SourceUpdateProposalStatus;
  aiStatus: "needs-review" | "ready";
  sourceId?: string;
  sourceGuid?: string;
  sourcePath: string;
  entryId?: string;
  templateId?: string;
  title: string;
  summary: string;
  confidence?: "high" | "medium" | "low";
  changedFields?: string[];
  evidence: SourceUpdateEvidence[];
  baseUpdatedAt?: string;
  currentEntry?: KnowledgeEntry;
  proposedEntry?: KnowledgeEntry;
  resolvedAt?: string;
}

export interface SourceUpdateRunSummary {
  totalFiles: number;
  added: number;
  modified: number;
  moved?: number;
  removed: number;
  mappedEntries: number;
  unmappedChanges: number;
  byKind: Partial<Record<SourceUpdateKind, number>>;
}

export interface SourceUpdateTarget {
  templateId: string;
  path: string;
}

export interface SourceUpdateConfig {
  schemaVersion: 1;
  targets: SourceUpdateTarget[];
  updatedAt?: string;
}

export interface SourceUpdateRun {
  schemaVersion: 1;
  id: string;
  runType: "baseline" | "changes";
  status:
    | "baseline-pending"
    | "reviewing"
    | "completed"
    | "superseded"
    | "abandoned";
  createdAt: string;
  sourceRoot: string;
  libraryRoot: string;
  manifestFile: string;
  scopeHash?: string;
  targets?: SourceUpdateTarget[];
  baselineReason?: "initial" | "scope-changed";
  summary: SourceUpdateRunSummary;
  proposals: SourceUpdateProposal[];
  completedAt?: string;
}

export type AdvancedFieldFilterOperator =
  | "contains"
  | "notContains"
  | "empty"
  | "notEmpty"
  | "containsAny"
  | "containsAll"
  | "excludes"
  | "equals"
  | "min"
  | "max";

export interface AdvancedFieldFilter {
  fieldId: string;
  operator: AdvancedFieldFilterOperator;
  value?: string;
  values?: string[];
  booleanValue?: boolean;
  numberValue?: number;
}

export interface AdvancedCompletenessFilter {
  missingRequired?: boolean;
  mostlyEmpty?: boolean;
  missingDescription?: boolean;
  missingExample?: boolean;
  currentLanguageEmpty?: boolean;
  anyLanguageIncomplete?: boolean;
}

export interface AdvancedParameterFilter {
  name: string;
  type: string;
  required: "any" | "hasRequired" | "noRequired";
  returns: "any" | "hasReturns" | "missingReturns";
  description: "any" | "hasMissingDescription" | "allDescriptionsFilled";
}

export type AdvancedMediaFilter =
  | "any"
  | "hasMedia"
  | "missingMedia"
  | "hasMultiFrame";

export interface AdvancedDateRangeFilter {
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
}

export type AdvancedSortKey =
  | "id"
  | "updatedAt"
  | "createdAt"
  | "title"
  | "completeness"
  | `field:${string}`;

export type AdvancedSortDirection = "asc" | "desc";

export interface AdvancedEntryFilterState {
  groupIds: string[];
  fieldFilters: Record<string, AdvancedFieldFilter>;
  completeness: AdvancedCompletenessFilter;
  parameter: AdvancedParameterFilter;
  media: AdvancedMediaFilter;
  dates: AdvancedDateRangeFilter;
  sortKey: AdvancedSortKey;
  sortDirection: AdvancedSortDirection;
}

export type AdvancedFilterStateMap = Record<string, AdvancedEntryFilterState>;

export interface AdvancedFilterPreset {
  id: string;
  name: string;
  filters: AdvancedEntryFilterState;
  updatedAt: string;
}

export type AdvancedFilterPresetMap = Record<string, AdvancedFilterPreset[]>;

export interface LibraryState {
  templates: KnowledgeTemplate[];
  entries: KnowledgeEntry[];
  navigationLinks?: NavigationLinksFile;
  initialized?: boolean;
}

export interface LocalBackupSnapshot {
  schemaVersion: 1;
  id: string;
  createdAt: number;
  label: string;
  automatic: boolean;
  fileCount: number;
  totalBytes: number;
}

export interface LocalBackupState {
  backupRoot: string;
  snapshots: LocalBackupSnapshot[];
}

export interface LocalBackupRestoreResult {
  restoredSnapshot: LocalBackupSnapshot;
  safetySnapshot: LocalBackupSnapshot;
  cleanupWarning?: string;
}

export interface ProgressTask {
  id: string;
  name: string;
  stage: string;
  current: number;
  total: number;
  message: string;
  done: boolean;
  failed: boolean;
  cancellable?: boolean;
  cancelled?: boolean;
  updatedAt: number;
}

export interface AppSettings {
  libraryMode?: "local" | "remote";
  libraryDir?: string;
  serverUrl?: string;
  authToken?: string;
  currentUser?: AuthUser;
  lastSyncVersion?: number;
  displayLanguage?: LanguageCode;
  fallbackLanguage?: LanguageCode;
  editorName?: string;
  advancedFilterPresets?: AdvancedFilterPresetMap;
  advancedFilterStates?: AdvancedFilterStateMap;
}

export interface AuthUser {
  id: string;
  username: string;
  role: "admin" | "editor";
  disabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface SyncStatus {
  mode: "local" | "remote";
  state: "idle" | "syncing" | "offline" | "conflict" | "error";
  text: string;
}
