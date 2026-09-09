import type { LanguageCode } from "./i18n";
import type {
  FieldDefinition,
  KnowledgeEntry,
  KnowledgeEntryTranslation,
  KnowledgeTemplate,
  KnowledgeTemplateTranslation,
  NavigationLinksFile,
} from "./types";

export type AiProposalItemKind = "template" | "entry" | "navigation";
export type AiProposalItemStatus = "pending" | "applied" | "ignored";
export type AiProposalItemAction = "create" | "update" | "replace";

export interface AiProposalReviewItem {
  id: string;
  kind: AiProposalItemKind;
  action: AiProposalItemAction;
  status: AiProposalItemStatus;
  title: string;
  targetId: string;
  baseUpdatedAt?: string;
  currentTemplate?: KnowledgeTemplate;
  proposedTemplate?: KnowledgeTemplate;
  currentEntry?: KnowledgeEntry;
  proposedEntry?: KnowledgeEntry;
  currentNavigation?: NavigationLinksFile;
  proposedNavigation?: NavigationLinksFile;
}

export interface AiProposalReview {
  id: string;
  sourceName: string;
  proposalType: string;
  createdAt: string;
  importedAt: string;
  items: AiProposalReviewItem[];
  assets: AiProposalAsset[];
  sourcePath?: string;
}

export interface AiProposalAsset {
  id: string;
  entryId: string;
  sourcePath: string;
  targetPath: string;
  sha256: string;
  size: number;
}

const templatePatchKeys = new Set([
  "color",
  "icon",
  "iconImage",
  "titleFieldId",
  "iconFieldId",
  "descriptionFieldId",
  "exportDisabledFieldIds",
  "optionSets",
  "groupOptions",
]);
const supportedLanguageCodes: LanguageCode[] = [
  "zh",
  "en",
  "ja",
  "ko",
  "it",
  "es",
  "de",
  "pt-PT",
  "pt-BR",
  "ru",
];
const fieldTypes = new Set([
  "text",
  "textarea",
  "number",
  "boolean",
  "select",
  "multiselect",
  "tags",
  "parameterTable",
  "richImage",
  "image",
  "frameSequence",
  "stateMachine",
  "tileSize",
  "markdown",
]);

export function parseAiProposalReview(
  value: unknown,
  sourceName: string,
  templates: KnowledgeTemplate[],
  entries: KnowledgeEntry[],
  navigationLinks: NavigationLinksFile,
): AiProposalReview {
  const root = record(value, "AI 提案必须是 JSON 对象。");
  if (root.schemaVersion !== 1 && root.schemaVersion !== 2) {
    throw new Error("AI 提案 schemaVersion 必须是 1 或 2。");
  }
  const proposalType = requiredString(root.proposalType, "AI 提案缺少 proposalType。");
  const createdAt = requiredString(root.createdAt, "AI 提案缺少 createdAt。");
  const items: AiProposalReviewItem[] = [];

  if (root.templateProposal !== undefined) {
    items.push(parseTemplateProposal(root.templateProposal, templates));
  }

  const entryProposals = array(root.entryProposals, "entryProposals 必须是数组。");
  for (const proposal of entryProposals) {
    items.push(parseEntryProposal(proposal, templates, items, entries));
  }

  if (root.navigationProposal !== undefined) {
    items.push(
      parseNavigationProposal(
        root.navigationProposal,
        navigationLinks,
        templates,
        entries,
        items,
      ),
    );
  }

  if (!items.length) throw new Error("AI 提案没有可审核的模板、条目或导航内容。");
  if (root.schemaVersion === 1 && root.assets !== undefined) {
    throw new Error("带附件的 AI 提案必须使用 schemaVersion 2。");
  }
  const assets = root.schemaVersion === 2
    ? parseProposalAssets(root.assets, items)
    : [];
  const importedAt = new Date().toISOString();
  return {
    id: `${proposalType}-${createdAt}`.replace(/[^A-Za-z0-9._-]+/g, "-"),
    sourceName,
    proposalType,
    createdAt,
    importedAt,
    items,
    assets,
  };
}

function parseProposalAssets(
  value: unknown,
  items: AiProposalReviewItem[],
): AiProposalAsset[] {
  const result: AiProposalAsset[] = [];
  const ids = new Set<string>();
  const targets = new Set<string>();
  for (const item of array(value ?? [], "assets 必须是数组。")) {
    const asset = record(item, "每个 AI 提案附件必须是对象。");
    const id = requiredId(asset.id, "AI 提案附件缺少有效 id。");
    if (ids.has(id)) throw new Error(`AI 提案附件 id 重复：${id}`);
    ids.add(id);
    const entryId = requiredId(asset.entryId, `附件 ${id} 缺少有效 entryId。`);
    const entryItem = items.find(
      (candidate) => candidate.kind === "entry" && candidate.targetId === entryId,
    );
    if (!entryItem?.proposedEntry) {
      throw new Error(`附件 ${id} 没有对应的条目提案：${entryId}`);
    }
    const sourcePath = safeProposalRelativePath(
      asset.sourcePath,
      `附件 ${id} 的 sourcePath 无效。`,
    );
    const targetPath = safeProposalRelativePath(
      asset.targetPath,
      `附件 ${id} 的 targetPath 无效。`,
    );
    const expectedPrefix = `entries/${entryItem.proposedEntry.templateId}/${entryId}/assets/`;
    if (!targetPath.startsWith(expectedPrefix)) {
      throw new Error(`附件 ${id} 的 targetPath 必须位于对应条目的 assets 目录。`);
    }
    if (targets.has(targetPath)) {
      throw new Error(`AI 提案附件目标路径重复：${targetPath}`);
    }
    targets.add(targetPath);
    const sha256 = requiredString(asset.sha256, `附件 ${id} 缺少 sha256。`).toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sha256)) {
      throw new Error(`附件 ${id} 的 sha256 无效。`);
    }
    const size = Number(asset.size);
    if (!Number.isSafeInteger(size) || size <= 0 || size > 20 * 1024 * 1024) {
      throw new Error(`附件 ${id} 的 size 必须在 1 到 20 MB 之间。`);
    }
    result.push({ id, entryId, sourcePath, targetPath, sha256, size });
  }
  return result;
}

function safeProposalRelativePath(value: unknown, message: string) {
  const normalized = requiredString(value, message).replace(/\\/g, "/");
  if (
    normalized.startsWith("/") ||
    /^[A-Za-z]:\//.test(normalized) ||
    normalized.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error(message);
  }
  return normalized;
}

export function aiProposalItemConflict(
  item: AiProposalReviewItem,
  templates: KnowledgeTemplate[],
  entries: KnowledgeEntry[],
  navigationLinks: NavigationLinksFile,
) {
  if (item.kind === "template") {
    const current = templates.find((template) => template.id === item.targetId);
    if (item.action === "create") {
      return current ? "同 ID 知识类型已经存在。" : undefined;
    }
    if (!current) return "目标知识类型已不存在。";
    if (current.updatedAt !== item.baseUpdatedAt) return "知识类型在导入提案后已被修改。";
    return undefined;
  }
  if (item.kind === "entry") {
    const current = entries.find((entry) => entry.id === item.targetId);
    if (item.action === "create") {
      return current ? "同 ID 条目已经存在。" : undefined;
    }
    if (!current) return "目标条目已不存在。";
    if (current.updatedAt !== item.baseUpdatedAt) return "条目在导入提案后已被修改。";
    return undefined;
  }
  if ((navigationLinks.updatedAt ?? "") !== (item.baseUpdatedAt ?? "")) {
    return "导航链接表在导入提案后已被修改。";
  }
  return undefined;
}

export function missingAiProposalNavigationTargets(
  item: AiProposalReviewItem,
  entries: KnowledgeEntry[],
  additionalEntryIds: Iterable<string> = [],
) {
  if (!item.proposedNavigation) return [];
  const ids = new Set(entries.map((entry) => entry.id));
  for (const id of additionalEntryIds) ids.add(id);
  return [
    ...new Set(
      item.proposedNavigation.rules
        .filter((rule) => !ids.has(rule.targetEntryId))
        .map((rule) => rule.targetEntryId),
    ),
  ];
}

export function aiProposalCurrentValue(item: AiProposalReviewItem) {
  return item.currentTemplate ?? item.currentEntry ?? item.currentNavigation;
}

export function aiProposalProposedValue(item: AiProposalReviewItem) {
  return item.proposedTemplate ?? item.proposedEntry ?? item.proposedNavigation;
}

function parseTemplateProposal(
  value: unknown,
  templates: KnowledgeTemplate[],
): AiProposalReviewItem {
  const proposal = record(value, "templateProposal 必须是对象。");
  const action = proposal.action ?? "update";
  if (action !== "create" && action !== "update") {
    throw new Error("知识类型提案 action 只能是 create 或 update。");
  }
  const createMetadata = action === "create"
    ? record(proposal.template, "新建知识类型提案缺少 template 对象。")
    : undefined;
  const templateId = requiredId(
    action === "create" ? createMetadata?.id : proposal.templateId,
    action === "create" ? "新建知识类型提案缺少有效 id。" : "模板提案缺少 templateId。",
  );
  const current = templates.find((template) => template.id === templateId);
  if (action === "create" && current) throw new Error(`新增知识类型 ID 已存在：${templateId}`);
  if (action === "update" && !current) throw new Error(`模板提案目标不存在：${templateId}`);

  let proposed: KnowledgeTemplate;
  if (action === "create") {
    const metadata = createMetadata as Record<string, unknown>;
    proposed = {
      id: templateId,
      name: "",
      description: "",
      color: requiredString(metadata.color, `新建知识类型 ${templateId} 缺少 color。`),
      fields: [],
      markdownTemplate: "",
      createdAt: requiredString(metadata.createdAt, `新建知识类型 ${templateId} 缺少 createdAt。`),
      updatedAt: requiredString(metadata.updatedAt, `新建知识类型 ${templateId} 缺少 updatedAt。`),
    };
    for (const [key, metadataValue] of Object.entries(metadata)) {
      if (["id", "color", "createdAt", "updatedAt"].includes(key)) continue;
      if (!templatePatchKeys.has(key) && key !== "syncVersion") {
        throw new Error(`新建知识类型包含不允许的共享字段：${key}`);
      }
      (proposed as unknown as Record<string, unknown>)[key] = clone(metadataValue);
    }
  } else {
    proposed = clone(current as KnowledgeTemplate);
    const corePatch = record(proposal.corePatch ?? {}, "corePatch 必须是对象。");
    const setPatch = record(corePatch.set ?? {}, "corePatch.set 必须是对象。");

    for (const [key, patchValue] of Object.entries(setPatch)) {
      if (!templatePatchKeys.has(key) && key !== "updatedAt") {
        throw new Error(`模板共享字段不允许由 AI 提案修改：${key}`);
      }
      if (key !== "updatedAt") (proposed as unknown as Record<string, unknown>)[key] = clone(patchValue);
    }
    for (const key of stringArray(corePatch.removeProperties)) {
      if (!templatePatchKeys.has(key)) {
        throw new Error(`模板共享字段不允许由 AI 提案移除：${key}`);
      }
      delete (proposed as unknown as Record<string, unknown>)[key];
    }
  }

  const translations = { ...(current?.translations ?? {}) };
  for (const code of supportedLanguageCodes) {
    const payload = proposal[code] ?? (code === "pt-PT" ? proposal.pt : undefined);
    if (payload === undefined) continue;
    translations[code] = parseTemplateTranslation(payload, code);
  }
  const zh = translations.zh;
  if (!zh?.name || !zh.fields?.length) {
    throw new Error("模板提案必须提供含名称和字段的 zh 配置。");
  }
  proposed.name = zh.name;
  proposed.description = zh.description ?? "";
  proposed.fields = clone(zh.fields);
  proposed.markdownTemplate = zh.markdownTemplate ?? "";
  proposed.translations = translations;
  validateTemplateFieldReferences(proposed);

  return {
    id: `template:${templateId}`,
    kind: "template",
    action,
    status: "pending",
    title: zh.name,
    targetId: templateId,
    baseUpdatedAt: current?.updatedAt,
    currentTemplate: current ? clone(current) : undefined,
    proposedTemplate: proposed,
  };
}

function parseEntryProposal(
  value: unknown,
  templates: KnowledgeTemplate[],
  parsedItems: AiProposalReviewItem[],
  entries: KnowledgeEntry[],
): AiProposalReviewItem {
  const proposal = record(value, "entryProposals 中的项目必须是对象。");
  const action = proposal.action;
  if (action !== "create" && action !== "update") {
    throw new Error("条目提案 action 只能是 create 或 update。");
  }
  const metadata = record(proposal.entry, "条目提案缺少 entry 对象。");
  const id = requiredId(metadata.id, "条目提案缺少有效 id。");
  const templateId = requiredId(metadata.templateId, `条目 ${id} 缺少 templateId。`);
  const proposedTemplateIds = new Set(
    parsedItems
      .filter((item) => item.kind === "template")
      .map((item) => item.targetId),
  );
  if (!templates.some((template) => template.id === templateId) && !proposedTemplateIds.has(templateId)) {
    throw new Error(`条目 ${id} 引用的知识类型不存在：${templateId}`);
  }
  const current = entries.find((entry) => entry.id === id);
  if (
    parsedItems.some(
      (item) => item.kind === "entry" && item.targetId === id,
    )
  ) {
    throw new Error(`条目提案 ID 重复：${id}`);
  }
  if (action === "create" && current) throw new Error(`新增条目 ID 已存在：${id}`);
  if (action === "update" && !current) throw new Error(`待更新条目不存在：${id}`);
  if (current && current.templateId !== templateId) {
    throw new Error(`条目 ${id} 不能改变所属知识类型。`);
  }

  const languagePayloads = {} as Partial<Record<LanguageCode, KnowledgeEntryTranslation>>;
  for (const code of supportedLanguageCodes) {
    const payload = proposal[code] ?? (code === "pt-PT" ? proposal.pt : undefined);
    if (payload === undefined) continue;
    languagePayloads[code] = parseEntryTranslation(payload, code, id);
  }
  const zh = languagePayloads.zh;
  if (!zh?.title || !zh.values) throw new Error(`条目 ${id} 必须提供完整 zh 内容。`);
  const removedFields = stringArray(proposal.removeValueFields);
  const values = clone(zh.values);
  for (const fieldId of removedFields) delete values[fieldId];
  const translations = { ...(current?.translations ?? {}) };
  for (const [language, payload] of Object.entries(languagePayloads)) {
    if (!payload) continue;
    const next = clone(payload);
    if (next.values) {
      for (const fieldId of removedFields) delete next.values[fieldId];
    }
    translations[language as LanguageCode] = next;
  }
  translations.zh = { ...clone(zh), values };
  const proposed: KnowledgeEntry = {
    ...(current ? clone(current) : ({} as KnowledgeEntry)),
    ...(clone(metadata) as unknown as Partial<KnowledgeEntry>),
    id,
    templateId,
    title: zh.title,
    values,
    translations,
    groupIds: stringArray(metadata.groupIds),
    createdAt: current?.createdAt ?? requiredString(metadata.createdAt, `条目 ${id} 缺少 createdAt。`),
    updatedAt: requiredString(metadata.updatedAt, `条目 ${id} 缺少 updatedAt。`),
  };

  return {
    id: `entry:${id}`,
    kind: "entry",
    action,
    status: "pending",
    title: zh.title,
    targetId: id,
    baseUpdatedAt: current?.updatedAt,
    currentEntry: current ? clone(current) : undefined,
    proposedEntry: proposed,
  };
}

function parseNavigationProposal(
  value: unknown,
  current: NavigationLinksFile,
  templates: KnowledgeTemplate[],
  entries: KnowledgeEntry[],
  parsedItems: AiProposalReviewItem[],
): AiProposalReviewItem {
  const proposal = record(value, "navigationProposal 必须是对象。");
  if (proposal.schemaVersion !== 1) throw new Error("导航提案 schemaVersion 必须为 1。");
  const rawRules = array(proposal.rules, "导航提案 rules 必须是数组。");
  const rules = rawRules.map((value, index) => {
    const rule = record(value, `导航规则 ${index + 1} 必须是对象。`);
    const aliases = record(rule.aliases, `导航规则 ${index + 1} 缺少 aliases。`);
    return {
      id: requiredId(rule.id, `导航规则 ${index + 1} 缺少有效 id。`),
      targetTemplateId: requiredId(rule.targetTemplateId, `导航规则 ${index + 1} 缺少 targetTemplateId。`),
      targetEntryId: requiredId(rule.targetEntryId, `导航规则 ${index + 1} 缺少 targetEntryId。`),
      aliases: Object.fromEntries(
        Object.entries(aliases).map(([language, values]) => [language, stringArray(values)]),
      ),
      sourceTemplateIds: stringArray(rule.sourceTemplateIds),
      enabled: rule.enabled !== false,
    };
  });
  const ruleIds = new Set<string>();
  const aliasTargets = new Map<string, string>();
  for (const rule of rules) {
    if (ruleIds.has(rule.id)) throw new Error(`导航规则 ID 重复：${rule.id}`);
    ruleIds.add(rule.id);
    for (const [language, aliases] of Object.entries(rule.aliases)) {
      for (const alias of aliases) {
        const key = `${language}\0${alias.toLocaleLowerCase()}`;
        const existingTarget = aliasTargets.get(key);
        if (existingTarget && existingTarget !== rule.targetEntryId) {
          throw new Error(`导航别名指向冲突：${alias}`);
        }
        aliasTargets.set(key, rule.targetEntryId);
      }
    }
  }
  const entryIds = new Set([
    ...entries.map((entry) => entry.id),
    ...parsedItems.filter((item) => item.kind === "entry").map((item) => item.targetId),
  ]);
  const missing = [...new Set(rules.filter((rule) => !entryIds.has(rule.targetEntryId)).map((rule) => rule.targetEntryId))];
  if (missing.length) throw new Error(`导航提案包含不存在的目标：${missing.join("、")}`);
  const entryTemplates = new Map(entries.map((entry) => [entry.id, entry.templateId]));
  for (const item of parsedItems) {
    if (item.proposedEntry) {
      entryTemplates.set(item.proposedEntry.id, item.proposedEntry.templateId);
    }
  }
  const templateIds = new Set([
    ...templates.map((template) => template.id),
    ...parsedItems.filter((item) => item.kind === "template").map((item) => item.targetId),
  ]);
  for (const rule of rules) {
    if (entryTemplates.get(rule.targetEntryId) !== rule.targetTemplateId) {
      throw new Error(`导航规则 ${rule.id} 的模板 ID 与目标条目不一致。`);
    }
    for (const sourceTemplateId of rule.sourceTemplateIds) {
      if (!templateIds.has(sourceTemplateId)) {
        throw new Error(`导航规则 ${rule.id} 引用了不存在的来源知识类型：${sourceTemplateId}`);
      }
    }
  }
  const proposed: NavigationLinksFile = {
    schemaVersion: 1,
    updatedAt: optionalString(proposal.updatedAt),
    rules,
  };
  return {
    id: "navigation:links",
    kind: "navigation",
    action: "replace",
    status: "pending",
    title: `导航链接表（${rules.length} 条规则）`,
    targetId: "navigation/links.json",
    baseUpdatedAt: current.updatedAt ?? "",
    currentNavigation: clone(current),
    proposedNavigation: proposed,
  };
}

function parseTemplateTranslation(value: unknown, language: string) {
  const payload = record(value, `模板 ${language} 配置必须是对象。`);
  const fields = array(payload.fields, `模板 ${language} fields 必须是数组。`);
  const parsedFields = fields.map((field, index) => {
    const item = record(field, `模板 ${language} 字段 ${index + 1} 必须是对象。`);
    const id = requiredId(item.id, `模板 ${language} 字段 ${index + 1} 缺少有效 id。`);
    const type = requiredString(item.type, `模板 ${language} 字段 ${id} 缺少 type。`);
    if (!fieldTypes.has(type)) throw new Error(`模板 ${language} 字段 ${id} 类型无效：${type}`);
    if (typeof item.required !== "boolean") {
      throw new Error(`模板 ${language} 字段 ${id} required 必须是布尔值。`);
    }
    requiredString(item.label, `模板 ${language} 字段 ${id} 缺少 label。`);
    return clone(item) as unknown as FieldDefinition;
  });
  if (new Set(parsedFields.map((field) => field.id)).size !== parsedFields.length) {
    throw new Error(`模板 ${language} 包含重复字段 ID。`);
  }
  return {
    name: requiredString(payload.name, `模板 ${language} 缺少 name。`),
    description: optionalString(payload.description) ?? "",
    fields: parsedFields as KnowledgeTemplateTranslation["fields"],
    markdownTemplate: requiredString(payload.markdownTemplate, `模板 ${language} 缺少 markdownTemplate。`),
  };
}

function validateTemplateFieldReferences(template: KnowledgeTemplate) {
  const fieldIds = new Set(template.fields.map((field) => field.id));
  for (const key of ["titleFieldId", "iconFieldId", "descriptionFieldId"] as const) {
    const value = template[key];
    if (value && !fieldIds.has(value)) {
      throw new Error(`模板 ${key} 引用了不存在的字段：${value}`);
    }
  }
}

function parseEntryTranslation(value: unknown, language: string, id: string) {
  const payload = record(value, `条目 ${id} 的 ${language} 内容必须是对象。`);
  return {
    title: requiredString(payload.title, `条目 ${id} 的 ${language} 内容缺少 title。`),
    values: clone(record(payload.values, `条目 ${id} 的 ${language} values 必须是对象。`)),
  };
}

function requiredId(value: unknown, message: string) {
  const id = requiredString(value, message);
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(message);
  return id;
}

function requiredString(value: unknown, message: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(message);
  return value.trim();
}

function optionalString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
    : [];
}

function array(value: unknown, message: string) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(message);
  return value;
}

function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
  return value as Record<string, unknown>;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
