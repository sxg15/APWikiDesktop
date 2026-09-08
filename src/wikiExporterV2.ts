import {
  collectExportAssetPaths,
  safeExportName,
  uniqueExportName,
} from "./entryExport";
import { groupOptionLevel, groupOptionParentIds } from "./groups";
import { defaultLanguage, type LanguageCode } from "./i18n";
import { renderMarkdownExport } from "./markdown";
import { stateMachineBlocksToMarkdown } from "./richImageMarkdown";
import {
  formatStateMachineAsMarkdown,
  normalizeStateMachineValue,
} from "./stateMachine";
import type {
  KnowledgeEntry,
  KnowledgeEntryTranslation,
  KnowledgeTemplate,
  KnowledgeTemplateTranslation,
  NavigationLinksFile,
  ParameterRow,
  TemplateGroupOption,
  WikiExportStatus,
} from "./types";

export const wikiV2Locales = [
  { source: "zh", locale: "zh-CN" },
  { source: "en", locale: "en-US" },
  { source: "ja", locale: "ja-JP" },
  { source: "ko", locale: "ko-KR" },
  { source: "it", locale: "it-IT" },
  { source: "es", locale: "es-ES" },
  { source: "de", locale: "de-DE" },
  { source: "pt-PT", locale: "pt-PT" },
  { source: "pt-BR", locale: "pt-BR" },
  { source: "ru", locale: "ru-RU" },
] as const satisfies ReadonlyArray<{ source: LanguageCode; locale: string }>;

export type WikiV2Kind =
  | "tutorial"
  | "code-block"
  | "nested-variable"
  | "glossary"
  | "tile"
  | "actor-entity";

export interface WikiV2CategoryDraft {
  id: string;
  parentId: string;
  name: string;
  order: number;
}

export interface WikiV2AssetDraft {
  token: string;
  sourcePath: string;
}

export interface WikiV2ArticleDraft {
  entryKey: string;
  kind: WikiV2Kind;
  categoryId: string;
  title: string;
  aliases: string[];
  status: WikiExportStatus;
  signature: string;
  sortOrder: number;
  metadata: {
    executionScope: "none" | "server" | "client" | "shared";
    isAsync: boolean;
    returnTypes: string[];
    tags: string[];
  };
  markdown: string;
  assets: WikiV2AssetDraft[];
}

export interface WikiV2LocaleDraft {
  locale: string;
  fallbackLocale: "zh-CN";
  categories: WikiV2CategoryDraft[];
  articles: WikiV2ArticleDraft[];
  omittedArticles: number;
}

export interface WikiV2ExportRequest {
  generatorVersion: "2.0.0";
  locales: WikiV2LocaleDraft[];
}

export interface WikiV2Preparation {
  request: WikiV2ExportRequest;
  categoryCounts: {
    level1: number;
    level2: number;
    level3: number;
  };
  warnings: string[];
  errors: string[];
}

interface WikiV2CategoryNode {
  id: string;
  parentId: string;
  order: number;
  level: 1 | 2 | 3;
  kind: WikiV2Kind;
  templateId?: string;
  groupId?: string;
  virtual?: "ungrouped";
}

export interface WikiV2MigrationEntry {
  entryKey: string;
  templateId: string;
  entryId: string;
  createdAt: string;
  kind: WikiV2Kind;
  categoryId: WikiV2Kind;
  title: string;
  signature: string;
  legacyMarkdown: string;
  legacyPaths: string[];
}

const templateKinds: Record<string, WikiV2Kind> = {
  "tutorial-document": "tutorial",
  "apc-function": "code-block",
  "apc-napc-nested-variable": "nested-variable",
  "template-mrlua12s-yww7r": "glossary",
  tile: "tile",
  "actor-entity": "actor-entity",
};

const categoryOrders: Record<WikiV2Kind, number> = {
  tutorial: 10,
  "code-block": 20,
  "nested-variable": 30,
  glossary: 40,
  tile: 50,
  "actor-entity": 60,
};

const customBlockPattern =
  /^[ \t]*:::\s*([^\r\n]+)\s*\r?\n([\s\S]*?)\r?\n[ \t]*:::\s*$/gm;

export function prepareWikiV2Export({
  entries,
  navigationLinks,
  templates,
}: {
  entries: KnowledgeEntry[];
  navigationLinks: NavigationLinksFile;
  templates: KnowledgeTemplate[];
}): WikiV2Preparation {
  const warnings: string[] = [];
  const errors: string[] = [];
  const supportedTemplates = templates.filter((template) => templateKinds[template.id]);
  const templateById = new Map(supportedTemplates.map((template) => [template.id, template]));
  const categoryPlan = buildCategoryPlan(supportedTemplates, entries);
  errors.push(...categoryPlan.errors);
  const locales = wikiV2Locales.map(({ source, locale }) => {
    const articles: WikiV2ArticleDraft[] = [];
    let omittedArticles = 0;
    for (const entry of entries) {
      const template = templateById.get(entry.templateId);
      if (!template) continue;
      const localized = localizedExportPair(template, entry, source);
      if (!localized) {
        omittedArticles += 1;
        continue;
      }
      try {
        articles.push(
          buildArticleDraft(
            template,
            localized.template,
            entry,
            localized.entry,
            source,
            navigationLinks,
            categoryPlan.articleCategoryIds.get(`${entry.templateId}\u0000${entry.id}`) ??
              templateKinds[entry.templateId],
          ),
        );
      } catch (error) {
        errors.push(`${locale} / ${entry.templateId}/${entry.id}: ${String(error)}`);
      }
    }
    if (omittedArticles) {
      warnings.push(`${locale}: omitted ${omittedArticles} untranslated articles.`);
    }
    articles.sort(
      (left, right) =>
        left.categoryId.localeCompare(right.categoryId) ||
        left.sortOrder - right.sortOrder ||
        left.entryKey.localeCompare(right.entryKey),
    );
    return {
      locale,
      fallbackLocale: "zh-CN" as const,
      categories: categoriesForLocale(categoryPlan.nodes, templateById, source),
      articles,
      omittedArticles,
    };
  });
  return {
    request: { generatorVersion: "2.0.0", locales },
    categoryCounts: categoryPlan.counts,
    warnings,
    errors,
  };
}

export function wikiV2MigrationEntries(
  templates: KnowledgeTemplate[],
  entries: KnowledgeEntry[],
): WikiV2MigrationEntry[] {
  const templateById = new Map(templates.map((template) => [template.id, template]));
  const usedNamesByTemplate = new Map<string, Set<string>>();
  const migrations: WikiV2MigrationEntry[] = [];
  for (const entry of entries) {
    const template = templateById.get(entry.templateId);
    if (!template || !templateKinds[template.id]) continue;
    const templateName = safeExportName(template.name, template.id);
    const usedNames = usedNamesByTemplate.get(template.id) ?? new Set<string>();
    usedNamesByTemplate.set(template.id, usedNames);
    const title = uniqueExportName(
      safeExportName(articleTitle(template, entry), entry.id),
      usedNames,
    );
    const kind = templateKinds[template.id];
    migrations.push({
      entryKey: `${entry.templateId}\u0000${entry.id}`,
      templateId: entry.templateId,
      entryId: entry.id,
      createdAt: entry.createdAt || entry.updatedAt || "",
      kind,
      categoryId: kind,
      title: articleTitle(template, entry),
      signature: articleSignature(kind, entry),
      legacyMarkdown: stateMachineBlocksToMarkdown(
        renderMarkdownExport(template, entry, defaultLanguage, defaultLanguage),
      ),
      legacyPaths: [
        `${templateName}/${title}/${title}.md`,
      ],
    });
  }
  return migrations;
}

function localizedExportPair(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  language: LanguageCode,
) {
  if (language === defaultLanguage) return { template, entry };
  const translation = translationFor(entry, language);
  const templateTranslation = templateTranslationFor(template, language);
  if (
    !translation?.title?.trim() ||
    !translation.values ||
    !hasTranslatedBodyData(template, translation.values)
  ) {
    return undefined;
  }
  const fields = template.fields.map((field) => {
    const translated = templateTranslation?.fields?.find((item) => item.id === field.id);
    return translated
      ? { ...field, label: translated.label, placeholder: translated.placeholder }
      : { ...field, label: field.id, placeholder: "" };
  });
  return {
    template: {
      ...template,
      name: templateTranslation?.name?.trim() || templateKinds[template.id],
      description: templateTranslation?.description ?? "",
      fields,
    },
    entry: {
      ...entry,
      title: translation.title,
      values: translation.values,
    },
  };
}

function hasTranslatedBodyData(
  template: KnowledgeTemplate,
  values: Record<string, unknown>,
) {
  return Object.entries(values).some(
    ([fieldId, value]) =>
      fieldId !== template.titleFieldId && hasMeaningfulValue(value),
  );
}

function hasMeaningfulValue(value: unknown): boolean {
  if (typeof value === "string") return Boolean(value.trim());
  if (typeof value === "number" || typeof value === "boolean") return true;
  if (Array.isArray(value)) return value.some(hasMeaningfulValue);
  if (value && typeof value === "object") {
    return Object.values(value).some(hasMeaningfulValue);
  }
  return false;
}

function buildArticleDraft(
  baseTemplate: KnowledgeTemplate,
  localizedTemplate: KnowledgeTemplate,
  baseEntry: KnowledgeEntry,
  localizedEntry: KnowledgeEntry,
  language: LanguageCode,
  navigationLinks: NavigationLinksFile,
  categoryId: string,
): WikiV2ArticleDraft {
  const kind = templateKinds[baseEntry.templateId];
  const scope = executionScope(valueById(baseEntry.values, "FunctionExecutionType"));
  const assets = collectExportAssetPaths(localizedTemplate, localizedEntry)
    .sort((left, right) => left.localeCompare(right))
    .map((sourcePath, index) => ({
      token: `__APWIKI_V2_ASSET_${index.toString().padStart(4, "0")}__`,
      sourcePath,
    }));
  let markdown = normalizeWikiV2Blocks(
    renderMarkdownExport(localizedTemplate, localizedEntry, language, defaultLanguage),
  );
  if (language !== defaultLanguage) {
    markdown = neutralizeGeneratedMarkdown(markdown);
  }
  for (const asset of assets) {
    const relative = entryRelativeAssetPath(asset.sourcePath, baseEntry);
    markdown = replaceAll(markdown, relative, asset.token);
    markdown = replaceAll(markdown, asset.sourcePath.replace(/\\/g, "/"), asset.token);
  }
  if (/wiki:\/\/asset\//i.test(markdown)) {
    throw new Error("wiki://asset references are not allowed in V2 output");
  }
  const title = articleTitle(localizedTemplate, localizedEntry);
  if (!title) throw new Error("localized title is empty");
  return {
    entryKey: `${baseEntry.templateId}\u0000${baseEntry.id}`,
    kind,
    categoryId,
    title,
    aliases: articleAliases(baseEntry, localizedEntry, language, navigationLinks),
    status: articleStatus(kind, baseEntry),
    signature: articleSignature(kind, localizedEntry),
    sortOrder: articleSortOrder(baseEntry),
    metadata: {
      executionScope: scope,
      isAsync: explicitBoolean(valueById(baseEntry.values, "IsAsync")),
      returnTypes: returnTypes(kind, baseEntry),
      tags: articleTags(baseTemplate, baseEntry),
    },
    markdown: normalizeLf(markdown).trimEnd() + "\n",
    assets,
  };
}

function neutralizeGeneratedMarkdown(markdown: string) {
  return replaceAll(
    replaceAll(
      markdown,
      "| 参数名 | 类型 | 必填 | 默认值 | 描述 |",
      "| Name | Type | Required | Default | Description |",
    ),
    "：",
    ": ",
  )
    .replace(/\| 是 \|/g, "| yes |")
    .replace(/\| 否 \|/g, "| no |");
}

function categoriesForLocale(
  nodes: WikiV2CategoryNode[],
  templateById: Map<string, KnowledgeTemplate>,
  language: LanguageCode,
): WikiV2CategoryDraft[] {
  return nodes.map((node) => {
    const template = node.templateId ? templateById.get(node.templateId) : undefined;
    const group = node.groupId
      ? template?.groupOptions?.find((item) => item.id === node.groupId)
      : undefined;
    const translatedName = group
      ? translatedGroupName(group, language)
      : node.virtual === "ungrouped"
        ? language === defaultLanguage
          ? "未分组"
          : undefined
        : template
          ? language === defaultLanguage
            ? template.name
            : templateTranslationFor(template, language)?.name
          : undefined;
    return {
      id: node.id,
      parentId: node.parentId,
      name: translatedName?.trim() || node.id,
      order: node.order,
    };
  });
}

function buildCategoryPlan(
  templates: KnowledgeTemplate[],
  entries: KnowledgeEntry[],
) {
  const errors: string[] = [];
  const nodes: WikiV2CategoryNode[] = [];
  const nodeIds = new Set<string>();
  const categoryByGroupParent = new Map<string, string>();
  const templateById = new Map(templates.map((template) => [template.id, template]));

  const addNode = (node: WikiV2CategoryNode) => {
    if (!validCategoryId(node.id)) {
      errors.push(`Invalid category id: ${node.id || "(empty)"}`);
      return false;
    }
    if (nodeIds.has(node.id)) {
      errors.push(`Duplicate category id: ${node.id}`);
      return false;
    }
    nodeIds.add(node.id);
    nodes.push(node);
    return true;
  };

  for (const kind of Object.keys(categoryOrders) as WikiV2Kind[]) {
    const template = templates.find((item) => templateKinds[item.id] === kind);
    addNode({
      id: kind,
      parentId: "",
      order: categoryOrders[kind],
      level: 1,
      kind,
      templateId: template?.id,
    });
    addNode({
      id: ungroupedCategoryId(kind),
      parentId: kind,
      order: 1_000_000,
      level: 2,
      kind,
      templateId: template?.id,
      virtual: "ungrouped",
    });
  }

  for (const template of templates) {
    const kind = templateKinds[template.id];
    const groups = template.groupOptions ?? [];
    const primaryGroups = groups.filter((group) => groupOptionLevel(group) === 1);
    const primaryIds = new Set(primaryGroups.map((group) => group.id));
    for (const [index, group] of primaryGroups.entries()) {
      if (!addNode({
        id: group.id,
        parentId: kind,
        order: (index + 1) * 10,
        level: 2,
        kind,
        templateId: template.id,
        groupId: group.id,
      })) continue;
      categoryByGroupParent.set(categoryRelationKey(template.id, group.id, kind), group.id);
    }
    const secondaryGroups = groups.filter((group) => groupOptionLevel(group) === 2);
    for (const [index, group] of secondaryGroups.entries()) {
      const declaredParents = groupOptionParentIds(group);
      const parents = declaredParents.length ? declaredParents : [...primaryIds];
      const invalidParents = parents.filter((parentId) => !primaryIds.has(parentId));
      if (invalidParents.length) {
        errors.push(
          `${template.name} / ${group.label} references missing parents: ${invalidParents.join(", ")}`,
        );
        continue;
      }
      if (!parents.length) {
        errors.push(`${template.name} / ${group.label} has no parent category.`);
        continue;
      }
      for (const parentId of parents) {
        const id = parents.length === 1
          ? group.id
          : categoryOccurrenceId(group.id, parentId);
        if (!addNode({
          id,
          parentId,
          order: (index + 1) * 10,
          level: 3,
          kind,
          templateId: template.id,
          groupId: group.id,
        })) continue;
        categoryByGroupParent.set(
          categoryRelationKey(template.id, group.id, parentId),
          id,
        );
      }
    }
  }

  const articleCategoryIds = new Map<string, string>();
  for (const entry of entries) {
    const template = templateById.get(entry.templateId);
    const kind = template ? templateKinds[template.id] : undefined;
    if (!template || !kind) continue;
    const entryKey = `${entry.templateId}\u0000${entry.id}`;
    if (kind === "tile" && Number(valueById(entry.values, "ID")) === -1) {
      articleCategoryIds.set(entryKey, ungroupedCategoryId(kind));
      continue;
    }
    const groups = template.groupOptions ?? [];
    const groupById = new Map(groups.map((group) => [group.id, group]));
    const selectedIds = [...new Set(entry.groupIds ?? [])];
    const unknownIds = selectedIds.filter((groupId) => !groupById.has(groupId));
    if (unknownIds.length) {
      errors.push(`${template.name} / ${entry.id} has unknown groups: ${unknownIds.join(", ")}`);
      continue;
    }
    const primaryIds = selectedIds.filter(
      (groupId) => groupOptionLevel(groupById.get(groupId) as TemplateGroupOption) === 1,
    );
    const secondaryIds = selectedIds.filter(
      (groupId) => groupOptionLevel(groupById.get(groupId) as TemplateGroupOption) === 2,
    );
    if (secondaryIds.length > 1 || primaryIds.length > 1) {
      errors.push(`${template.name} / ${entry.id} has multiple direct category candidates.`);
      continue;
    }
    if (secondaryIds.length === 1) {
      const secondary = groupById.get(secondaryIds[0]) as TemplateGroupOption;
      const allPrimaryIds = groups
        .filter((group) => groupOptionLevel(group) === 1)
        .map((group) => group.id);
      const parents = groupOptionParentIds(secondary);
      const allowedParents = parents.length ? parents : allPrimaryIds;
      const parentId = primaryIds.length === 1
        ? primaryIds[0]
        : allowedParents.length === 1
          ? allowedParents[0]
          : "";
      if (!parentId || !allowedParents.includes(parentId)) {
        errors.push(`${template.name} / ${entry.id} has no unique parent for ${secondary.label}.`);
        continue;
      }
      const categoryId = categoryByGroupParent.get(
        categoryRelationKey(template.id, secondary.id, parentId),
      );
      if (!categoryId) {
        errors.push(`${template.name} / ${entry.id} references a missing leaf category.`);
        continue;
      }
      articleCategoryIds.set(entryKey, categoryId);
      continue;
    }
    if (primaryIds.length === 1) {
      articleCategoryIds.set(entryKey, primaryIds[0]);
    } else {
      articleCategoryIds.set(entryKey, ungroupedCategoryId(kind));
    }
  }

  nodes.sort(
    (left, right) =>
      left.level - right.level ||
      left.parentId.localeCompare(right.parentId) ||
      left.order - right.order ||
      left.id.localeCompare(right.id),
  );
  return {
    nodes,
    articleCategoryIds,
    counts: {
      level1: nodes.filter((node) => node.level === 1).length,
      level2: nodes.filter((node) => node.level === 2).length,
      level3: nodes.filter((node) => node.level === 3).length,
    },
    errors: [...new Set(errors)],
  };
}

function categoryRelationKey(templateId: string, groupId: string, parentId: string) {
  return `${templateId}\u0000${groupId}\u0000${parentId}`;
}

function categoryOccurrenceId(groupId: string, parentId: string) {
  return `${groupId}--${parentId}`;
}

function ungroupedCategoryId(kind: WikiV2Kind) {
  return `${kind}-ungrouped`;
}

function validCategoryId(value: string) {
  return /^[A-Za-z0-9_-]+$/.test(value);
}

function translatedGroupName(group: TemplateGroupOption, language: LanguageCode) {
  if (language === defaultLanguage) return group.label;
  const translations = group.translations as Record<string, string> | undefined;
  return translations?.[language] ??
    (language === "pt-PT" ? translations?.pt : undefined);
}

function normalizeWikiV2Blocks(markdown: string) {
  return markdown.replace(customBlockPattern, (block, rawType, rawValue) => {
    const type = String(rawType).trim();
    const text = String(rawValue).trim();
    if (["ap-state-machine", "state-machine"].includes(type)) {
      try {
        const machine = normalizeStateMachineValue(JSON.parse(stripFence(text)));
        const sections = [formatStateMachineAsMarkdown(machine)];
        for (const state of machine.states) {
          for (const clip of state.animations) {
            if (!clip.frames.length) continue;
            sections.push(
              `:::ap-rich-image\n${JSON.stringify({
                mode: clip.frames.length > 1 ? "animation" : "single",
                frames: clip.frames.map((frame) => frame.assetPath),
                fps: Math.max(1, Math.min(60, clip.sampleRate)),
                loop: clip.loop,
                sampling: "point",
                displayScale: 6,
                alt: `${state.label} / ${clip.label}`,
              })}\n:::`,
            );
          }
        }
        return sections.filter(Boolean).join("\n\n") || block;
      } catch {
        return block;
      }
    }
    if (["ap-rich-image", "rich-image"].includes(type)) {
      try {
        const value = JSON.parse(stripFence(text)) as Record<string, unknown>;
        const frames = Array.isArray(value.frames) ? value.frames : [];
        return `:::ap-rich-image\n${JSON.stringify({
          mode: frames.length > 1 ? "animation" : "single",
          frames,
          fps: clampNumber(value.fps, 1, 60, 10),
          loop: value.loop !== false,
          sampling: value.sampling === "point" ? "point" : undefined,
          displayScale: clampNumber(value.displayScale, 0.25, 32, 6),
          alt: typeof value.alt === "string" ? value.alt : "Image",
        })}\n:::`;
      } catch {
        return block;
      }
    }
    return block;
  });
}

function translationFor(entry: KnowledgeEntry, language: LanguageCode) {
  if (language === "pt-PT") {
    return entry.translations?.[language] ??
      (entry.translations as Record<string, KnowledgeEntryTranslation> | undefined)?.pt;
  }
  return entry.translations?.[language];
}

function templateTranslationFor(template: KnowledgeTemplate, language: LanguageCode) {
  if (language === "pt-PT") {
    return template.translations?.[language] ??
      (template.translations as Record<string, KnowledgeTemplateTranslation> | undefined)?.pt;
  }
  return template.translations?.[language];
}

function articleTitle(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const titleField = template.fields.find((field) => field.id === template.titleFieldId);
  const value = titleField ? entry.values[titleField.id] : entry.title;
  return String(value ?? entry.title ?? "").trim();
}

function articleAliases(
  baseEntry: KnowledgeEntry,
  localizedEntry: KnowledgeEntry,
  language: LanguageCode,
  navigationLinks: NavigationLinksFile,
) {
  const aliases = stringList(valueById(localizedEntry.values, "Aliases"));
  for (const rule of navigationLinks.rules) {
    if (!rule.enabled || rule.targetTemplateId !== baseEntry.templateId || rule.targetEntryId !== baseEntry.id) continue;
    const localized = rule.aliases[language] ??
      (language === "pt-PT" ? (rule.aliases as Record<string, string[]>).pt : undefined);
    aliases.push(...(localized ?? []));
  }
  return stableStrings(aliases);
}

function articleStatus(kind: WikiV2Kind, entry: KnowledgeEntry): WikiExportStatus {
  if (["published", "maintenance", "deprecated"].includes(entry.exportStatus ?? "")) {
    return entry.exportStatus as WikiExportStatus;
  }
  return kind === "tile" && Number(valueById(entry.values, "ID")) === -1
    ? "deprecated"
    : "published";
}

function articleSortOrder(entry: KnowledgeEntry) {
  if (Number.isSafeInteger(entry.exportSortOrder)) return entry.exportSortOrder as number;
  const created = Date.parse(entry.createdAt);
  return Number.isFinite(created) ? created : 0;
}

function articleSignature(kind: WikiV2Kind, entry: KnowledgeEntry) {
  if (kind === "code-block") {
    const inputs = parameterRows(valueById(entry.values, "InputParameters"));
    const outputs = parameterRows(valueById(entry.values, "OnputParameters"));
    const inputText = inputs.map((row) => [row.type, row.name].filter(Boolean).join(" ")).join(", ");
    const outputText = stableStrings(outputs.map((row) => row.type));
    return `(${inputText}) -> ${outputText.length ? outputText.join(", ") : "Void"}`;
  }
  if (kind === "nested-variable") {
    const result = stableStrings(stringList(valueById(entry.values, "ReturnType")));
    return result.length ? `() -> ${result.join(", ")}` : "";
  }
  return String(valueById(entry.values, "Signature") ?? "").trim();
}

function returnTypes(kind: WikiV2Kind, entry: KnowledgeEntry) {
  if (kind === "code-block") {
    return stableStrings(parameterRows(valueById(entry.values, "OnputParameters")).map((row) => row.type));
  }
  if (kind === "nested-variable") {
    return stableStrings(stringList(valueById(entry.values, "ReturnType")));
  }
  return [];
}

function articleTags(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const tags = stringList(valueById(entry.values, "Tags"));
  for (const groupId of entry.groupIds ?? []) {
    tags.push(template.groupOptions?.find((group) => group.id === groupId)?.label ?? `group:${groupId}`);
  }
  return stableStrings(tags);
}

function executionScope(value: unknown): "none" | "server" | "client" | "shared" {
  const normalized = String(value ?? "").trim().toLocaleLowerCase();
  if (!normalized || ["none", "无"].includes(normalized)) return "none";
  if (["server", "服务端", "服务器"].includes(normalized)) return "server";
  if (["client", "客户端"].includes(normalized)) return "client";
  if (["shared", "both", "universal", "双端", "共享"].includes(normalized)) return "shared";
  throw new Error(`unsupported FunctionExecutionType: ${String(value)}`);
}

function explicitBoolean(value: unknown) {
  return value === true;
}

function valueById(values: Record<string, unknown>, id: string) {
  const key = Object.keys(values).find((item) => item.toLocaleLowerCase() === id.toLocaleLowerCase());
  return key ? values[key] : undefined;
}

function parameterRows(value: unknown): ParameterRow[] {
  return Array.isArray(value)
    ? value.filter((row): row is ParameterRow => Boolean(row && typeof row === "object"))
    : [];
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(stringList);
  if (typeof value !== "string") return [];
  return value.split(/[,，;；]/).map((item) => item.trim()).filter(Boolean);
}

function stableStrings(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((left, right) => left.localeCompare(right));
}

function entryRelativeAssetPath(sourcePath: string, entry: KnowledgeEntry) {
  const normalized = sourcePath.replace(/\\/g, "/");
  const prefix = `entries/${entry.templateId}/${entry.id}/`;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

function replaceAll(value: string, search: string, replacement: string) {
  return search ? value.split(search).join(replacement) : value;
}

function normalizeLf(value: string) {
  return value.replace(/\r\n?/g, "\n");
}

function stripFence(value: string) {
  return value.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
}

function clampNumber(value: unknown, minimum: number, maximum: number, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}
