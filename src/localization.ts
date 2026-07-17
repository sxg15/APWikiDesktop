import { defaultLanguage, type LanguageCode } from "./i18n";
import { generatedMarkdownTemplate } from "./markdown";
import { normalizeRichImageValue, richImageHasFrames } from "./richImage";
import { normalizeTileSizeValue, tileSizeHasCells } from "./tileSize";
import type {
  FieldType,
  FieldDefinition,
  KnowledgeEntry,
  KnowledgeEntryTranslation,
  KnowledgeTemplate,
  KnowledgeTemplateTranslation,
  TemplateGroupOption,
  TemplateOptionSet,
} from "./types";

export function localizeTemplate(
  template: KnowledgeTemplate,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
): KnowledgeTemplate {
  const fallback = templateTranslation(template, fallbackLanguage);
  const selected =
    language === fallbackLanguage
      ? fallback
      : templateTranslation(template, language) ?? fallback;
  const fields = localizeFields(
    template.fields,
    fallback?.fields,
    selected?.fields,
  );
  return {
    ...template,
    name: selected?.name ?? fallback?.name ?? template.name,
    description:
      selected?.description ?? fallback?.description ?? template.description,
    fields,
    markdownTemplate: generatedMarkdownTemplate({
      ...template,
      fields,
    }),
  };
}

export function localizeEntry(
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
  template?: KnowledgeTemplate,
): KnowledgeEntry {
  const fallback = entryTranslation(entry, fallbackLanguage);
  const selected =
    language === fallbackLanguage
      ? fallback
      : entryTranslation(entry, language) ?? fallback;
  const fallbackValues = fallback?.values ?? entry.values;
  return {
    ...entry,
    title: selected?.title ?? fallback?.title ?? entry.title,
    values: cloneValues(
      mergeEntryValues(
        entry.values,
        fallbackValues,
        selected?.values,
        template,
      ),
    ),
  };
}

export function mergeTemplateLanguage(
  base: KnowledgeTemplate,
  draft: KnowledgeTemplate,
  language: LanguageCode,
): KnowledgeTemplate {
  const translation = templateLanguagePayload(draft);
  const translations = { ...(base.translations ?? {}), [language]: translation };
  if (language === defaultLanguage) {
    return {
      ...base,
      ...translation,
      color: draft.color,
      icon: draft.icon,
      iconImage: draft.iconImage,
      titleFieldId: draft.titleFieldId,
      iconFieldId: draft.iconFieldId,
      descriptionFieldId: draft.descriptionFieldId,
      exportDisabledFieldIds: cloneStringList(draft.exportDisabledFieldIds),
      optionSets: cloneOptionSets(draft.optionSets),
      groupOptions: cloneGroupOptions(draft.groupOptions),
      translations,
      updatedAt: draft.updatedAt,
    };
  }

  return {
    ...base,
    color: draft.color,
    icon: draft.icon,
    iconImage: draft.iconImage,
    titleFieldId: draft.titleFieldId,
    iconFieldId: draft.iconFieldId,
    descriptionFieldId: draft.descriptionFieldId,
    exportDisabledFieldIds: cloneStringList(draft.exportDisabledFieldIds),
    optionSets: cloneOptionSets(draft.optionSets),
    groupOptions: cloneGroupOptions(draft.groupOptions),
    fields: mergeSharedFields(base.fields, draft.fields),
    translations,
    updatedAt: draft.updatedAt,
  };
}

export function ensureEntryLanguage(
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
): KnowledgeEntryTranslation {
  const current = entryTranslation(entry, language);
  if (current?.values) return { ...current, values: cloneValues(current.values) };
  const fallback = entryTranslation(entry, fallbackLanguage);
  return {
    title: current?.title ?? fallback?.title ?? entry.title,
    values: cloneValues(fallback?.values ?? entry.values),
  };
}

export function updateEntryLanguageValue(
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
  fieldId: string,
  value: unknown,
): KnowledgeEntry {
  const translation = ensureEntryLanguage(entry, language, fallbackLanguage);
  const nextTranslation = {
    ...translation,
    values: { ...(translation.values ?? {}), [fieldId]: value },
  };
  const translations = {
    ...(entry.translations ?? {}),
    [language]: nextTranslation,
  };
  const next = { ...entry, translations };
  if (language === defaultLanguage) {
    next.values = nextTranslation.values;
    next.title = nextTranslation.title ?? entry.title;
  }
  return next;
}

export function updateEntryLanguageTitle(
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
  title: string,
): KnowledgeEntry {
  const translation = ensureEntryLanguage(entry, language, fallbackLanguage);
  const nextTranslation = { ...translation, title };
  const translations = {
    ...(entry.translations ?? {}),
    [language]: nextTranslation,
  };
  const next = { ...entry, title, translations };
  if (language !== defaultLanguage) {
    next.title = entry.title;
  }
  return next;
}

function templateTranslation(
  template: KnowledgeTemplate,
  language: LanguageCode,
) {
  return template.translations?.[language];
}

function entryTranslation(entry: KnowledgeEntry, language: LanguageCode) {
  return entry.translations?.[language];
}

function templateLanguagePayload(
  template: KnowledgeTemplate,
): KnowledgeTemplateTranslation {
  return {
    name: template.name,
    description: template.description,
    fields: cloneFields(template.fields),
    markdownTemplate: generatedMarkdownTemplate(template),
  };
}

function mergeSharedFields(
  baseFields: FieldDefinition[],
  draftFields: FieldDefinition[],
) {
  return draftFields.map((field) => {
    const existing = baseFields.find((item) => item.id === field.id);
    if (!existing) return { ...field };
    return {
      ...existing,
      type: field.type,
      required: field.required,
      defaultValue: field.defaultValue,
      optionSetId: field.optionSetId,
    };
  });
}

function cloneFields(fields: FieldDefinition[]) {
  return JSON.parse(JSON.stringify(fields)) as FieldDefinition[];
}

function cloneOptionSets(optionSets?: TemplateOptionSet[]) {
  return optionSets
    ? (JSON.parse(JSON.stringify(optionSets)) as TemplateOptionSet[])
    : undefined;
}

function cloneStringList(value?: string[]) {
  return value?.length ? [...value] : undefined;
}

function cloneGroupOptions(groupOptions?: TemplateGroupOption[]) {
  return groupOptions
    ? (JSON.parse(JSON.stringify(groupOptions)) as TemplateGroupOption[])
    : undefined;
}

function localizeFields(
  baseFields: FieldDefinition[],
  fallbackFields?: FieldDefinition[],
  selectedFields?: FieldDefinition[],
) {
  const fallbackById = new Map(
    (fallbackFields ?? []).map((field) => [field.id, field]),
  );
  const selectedById = new Map(
    (selectedFields ?? []).map((field) => [field.id, field]),
  );
  return baseFields.map((baseField) => ({
    ...baseField,
    ...(fallbackById.get(baseField.id) ?? {}),
    ...(selectedById.get(baseField.id) ?? {}),
  }));
}

function mergeEntryValues(
  baseValues: Record<string, unknown>,
  fallbackValues: Record<string, unknown>,
  selectedValues: Record<string, unknown> | undefined,
  template?: KnowledgeTemplate,
) {
  const richImageFieldIds = new Set(
    (template?.fields ?? [])
      .filter((field) => isRichImageFieldType(field.type))
      .map((field) => field.id),
  );
  const tileSizeFieldIds = new Set(
    (template?.fields ?? [])
      .filter((field) => field.type === "tileSize")
      .map((field) => field.id),
  );
  const next = { ...baseValues, ...fallbackValues };
  for (const [fieldId, value] of Object.entries(selectedValues ?? {})) {
    if (
      richImageFieldIds.has(fieldId) &&
      !richImageHasFrames(value) &&
      richImageHasFrames(next[fieldId])
    ) {
      continue;
    }
    if (
      tileSizeFieldIds.has(fieldId) &&
      !tileSizeHasCells(value) &&
      tileSizeHasCells(next[fieldId])
    ) {
      continue;
    }
    next[fieldId] = richImageFieldIds.has(fieldId)
      ? normalizeRichImageValue(value)
      : tileSizeFieldIds.has(fieldId)
        ? normalizeTileSizeValue(value)
      : value;
  }
  return next;
}

function isRichImageFieldType(type: FieldType) {
  return type === "richImage" || type === "image" || type === "frameSequence";
}

function cloneValues(values: Record<string, unknown>) {
  return JSON.parse(JSON.stringify(values)) as Record<string, unknown>;
}
