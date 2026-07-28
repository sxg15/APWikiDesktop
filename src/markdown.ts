import type {
  LanguageCode,
} from "./i18n";
import { defaultLanguage } from "./i18n";
import { formatMultilineTextForMarkdown } from "./markdownText";
import { fieldOptionsForTemplate } from "./options";
import { isGroupField } from "./groups";
import type {
  FieldDefinition,
  KnowledgeEntry,
  KnowledgeTemplate,
  ParameterRow,
  RichImageValue,
  StateMachineValue,
  TileSizeValue,
} from "./types";
import {
  defaultRichImageValue,
  normalizeRichImageValue,
} from "./richImage";
import {
  defaultStateMachineValue,
  normalizeStateMachineValue,
  stateMachineHasContent,
} from "./stateMachine";
import {
  defaultTileSizeValue,
  normalizeTileSizeValue,
  tileSizeHasCells,
} from "./tileSize";

export function defaultValueForField(field: FieldDefinition): unknown {
  if (field.defaultValue !== undefined) return field.defaultValue;
  if (field.type === "boolean") return false;
  if (field.type === "number") return 0;
  if (
    field.type === "multiselect" ||
    field.type === "tags"
  ) {
    return [];
  }
  if (
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence"
  ) {
    return defaultRichImageValue(
      field.type === "frameSequence" ? "sequence" : "single",
    );
  }
  if (field.type === "parameterTable") return [];
  if (field.type === "stateMachine") return defaultStateMachineValue();
  if (field.type === "tileSize") return defaultTileSizeValue();
  return "";
}

export function valuesFromTemplate(template: KnowledgeTemplate) {
  return Object.fromEntries(
    template.fields
      .filter((field) => !isGroupField(field))
      .map((field) => [field.id, defaultValueForField(field)]),
  );
}

export function entryTitle(template: KnowledgeTemplate, entry: KnowledgeEntry) {
  const configured = textFieldById(template, template.titleFieldId);
  const preferred =
    configured ??
    template.fields.find((field) =>
      ["name", "displayName", "title", "methodName"].includes(field.id),
    ) ??
    template.fields.find((field) => field.type === "text");
  const raw = preferred ? entry.values[preferred.id] : entry.title;
  const title = textValue(raw);
  return title || "未命名知识";
}

export function entryListDescription(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
) {
  const field = textFieldById(template, template.descriptionFieldId);
  return field ? textValue(entry.values[field.id]) : "";
}

export function entryIconAssetPath(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
) {
  return entryIconAssetPaths(template, entry)[0] ?? "";
}

export function entryIconAssetPaths(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
) {
  return entryIconRichImage(template, entry).frames;
}

export function entryIconRichImage(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
): RichImageValue {
  const field = template.fields.find(
    (item) =>
      item.id === template.iconFieldId &&
      (item.type === "richImage" ||
        item.type === "image" ||
        item.type === "frameSequence"),
  );
  if (!field) return defaultRichImageValue("single");
  const value = entry.values[field.id];
  return normalizeRichImageValue(
    value,
    field.type === "frameSequence" ? "sequence" : "single",
  );
}

export function renderMarkdownTemplate(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  language: LanguageCode = defaultLanguage,
  fallbackLanguage: LanguageCode = defaultLanguage,
) {
  const visibleFields = template.fields.filter((field) => !isGroupField(field));
  return renderMarkdownFields(
    generatedMarkdownTemplate(template),
    visibleFields,
    template,
    entry,
    language,
    fallbackLanguage,
  );
}

export function renderMarkdownExport(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  language: LanguageCode = defaultLanguage,
  fallbackLanguage: LanguageCode = defaultLanguage,
) {
  const disabledFieldIds = new Set(template.exportDisabledFieldIds ?? []);
  const allFields = template.fields.filter((field) => !isGroupField(field));
  const visibleFields = allFields.filter(
    (field) => !disabledFieldIds.has(field.id),
  );
  const titleField = preferredTitleField(allFields, template.titleFieldId);
  const exportTitleField =
    titleField && !disabledFieldIds.has(titleField.id) ? titleField : undefined;
  return renderMarkdownFields(
    generatedMarkdownTemplateForFields(visibleFields, exportTitleField, false),
    visibleFields,
    template,
    entry,
    language,
    fallbackLanguage,
  );
}

function renderMarkdownFields(
  markdownTemplate: string,
  visibleFields: FieldDefinition[],
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  const byId = new Map(visibleFields.map((field) => [field.id, field]));
  const byLabel = new Map(visibleFields.map((field) => [field.label, field]));
  const autoAppendFields = visibleFields.filter(isAutoAppendField);

  const rendered = markdownTemplate.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
    const normalized = String(key).trim();
    if (normalized === "title") return entryTitle(template, entry);
    if (normalized === "templateName") return template.name;
    if (normalized === "createdAt") return formatDate(entry.createdAt);
    if (normalized === "updatedAt") return formatDate(entry.updatedAt);

    const field = byId.get(normalized) ?? byLabel.get(normalized);
    if (!field) return "";
    return formatValue(
      field,
      entry.values[field.id],
      entry,
      template,
      language,
      fallbackLanguage,
    );
  });
  const missingBlocks = autoAppendFields
    .filter((field) => !templateUsesField(markdownTemplate, field))
    .filter((field) => fieldHasPreviewValue(field, entry.values[field.id]))
    .map((field) =>
      formatValue(
        field,
        entry.values[field.id],
        entry,
        template,
        language,
        fallbackLanguage,
      ),
    )
    .filter(Boolean);
  return insertAfterFirstHeading(rendered, missingBlocks.join("\n\n"));
}

export function generatedMarkdownTemplate(template: Pick<KnowledgeTemplate, "fields" | "titleFieldId">) {
  const fields = template.fields.filter((field) => !isGroupField(field));
  return generatedMarkdownTemplateForFields(
    fields,
    preferredTitleField(fields, template.titleFieldId),
    true,
  );
}

function generatedMarkdownTemplateForFields(
  fields: FieldDefinition[],
  titleField: FieldDefinition | undefined,
  includeFallbackTitle: boolean,
) {
  const lines = titleField
    ? [`# ${fieldPlaceholder(titleField)}`]
    : includeFallbackTitle
      ? ["# {{title}}"]
      : [];

  for (const field of fields) {
    lines.push("");
    if (isSectionField(field)) {
      lines.push(`## ${fieldTitle(field)}`, "", fieldPlaceholder(field));
    } else {
      lines.push(`${fieldTitle(field)}：${fieldPlaceholder(field)}`);
    }
  }

  return lines.join("\n").trimEnd();
}

function preferredTitleField(fields: FieldDefinition[], titleFieldId?: string) {
  return (
    fields.find((field) => field.id === titleFieldId) ??
    fields.find((field) => field.type === "text") ??
    fields[0]
  );
}

export function formatDate(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { hour12: false });
}

function formatValue(
  field: FieldDefinition,
  value: unknown,
  entry: KnowledgeEntry,
  template: KnowledgeTemplate,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  if (field.type === "parameterTable") return formatParameterTable(value);
  if (field.type === "stateMachine") return formatStateMachine(value, entry);
  if (field.type === "tags") {
    return Array.isArray(value) ? value.filter(Boolean).join("，") : "";
  }
  if (field.type === "select") {
    return optionLabelForValue(field, value, template, language, fallbackLanguage);
  }
  if (field.type === "multiselect") {
    return Array.isArray(value)
      ? value
          .map((item) =>
            optionLabelForValue(field, item, template, language, fallbackLanguage),
          )
          .filter(Boolean)
          .join("，")
      : "";
  }
  if (
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence"
  ) {
    return formatRichImage(field.label, value, entry, field.type);
  }
  if (field.type === "tileSize") return formatTileSize(value);
  if (field.type === "boolean") return value ? "是" : "否";
  if (value === null || value === undefined) return "";
  if (field.type === "textarea") {
    return formatMultilineTextForMarkdown(String(value));
  }
  return String(value);
}

function optionLabelForValue(
  field: FieldDefinition,
  value: unknown,
  template: KnowledgeTemplate,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  const raw = String(value ?? "");
  if (!raw) return "";
  const option = fieldOptionsForTemplate(
    field,
    template,
    language,
    fallbackLanguage,
  ).find((item) => item.value === raw);
  return option?.label ?? raw;
}

function formatRichImage(
  label: string,
  value: unknown,
  entry: KnowledgeEntry,
  fieldType: FieldDefinition["type"],
) {
  const richImage = normalizeRichImageValue(
    value,
    fieldType === "frameSequence" ? "sequence" : "single",
  );
  if (!richImage.frames.length) return "";
  const payload: RichImageValue & { alt: string } = {
    ...richImage,
    alt: label,
    frames: richImage.frames.map((frame) => markdownAssetPath(frame, entry)),
    sampling: "point",
    compression: "none",
  };
  return `\n\n:::ap-rich-image\n${JSON.stringify(payload)}\n:::\n\n`;
}

function formatTileSize(value: unknown) {
  const tileSize: TileSizeValue = normalizeTileSizeValue(value);
  return `\n\n:::ap-tile-size\n${JSON.stringify(tileSize)}\n:::\n\n`;
}

function formatStateMachine(value: unknown, entry: KnowledgeEntry) {
  const machine = normalizeStateMachineValue(value);
  if (!stateMachineHasContent(machine)) return "";
  const payload: StateMachineValue = {
    ...machine,
    states: machine.states.map((state) => ({
      ...state,
      animations: state.animations.map((clip) => ({
        ...clip,
        frames: clip.frames.map((frame) => ({
          ...frame,
          assetPath: markdownAssetPath(frame.assetPath, entry),
        })),
      })),
    })),
  };
  return `\n\n:::ap-state-machine\n${JSON.stringify(payload)}\n:::\n\n`;
}

function isRichImageField(field: FieldDefinition) {
  return (
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence"
  );
}

function isAutoAppendField(field: FieldDefinition) {
  return (
    isRichImageField(field) ||
    field.type === "tileSize" ||
    field.type === "stateMachine"
  );
}

function isSectionField(field: FieldDefinition) {
  return (
    field.type === "textarea" ||
    field.type === "markdown" ||
    field.type === "parameterTable" ||
    field.type === "richImage" ||
    field.type === "image" ||
    field.type === "frameSequence" ||
    field.type === "stateMachine" ||
    field.type === "tileSize"
  );
}

function fieldTitle(field: FieldDefinition) {
  return field.label.trim() || field.id;
}

function fieldPlaceholder(field: FieldDefinition) {
  return `{{${field.id}}}`;
}

function fieldHasPreviewValue(field: FieldDefinition, value: unknown) {
  if (isRichImageField(field)) {
    return normalizeRichImageValue(value).frames.length > 0;
  }
  if (field.type === "tileSize") return tileSizeHasCells(value);
  if (field.type === "stateMachine") return stateMachineHasContent(value);
  return false;
}

function templateUsesField(markdownTemplate: string, field: FieldDefinition) {
  return new RegExp(`\\{\\{\\s*${escapeRegExp(field.id)}\\s*\\}\\}`).test(
    markdownTemplate,
  ) || new RegExp(`\\{\\{\\s*${escapeRegExp(field.label)}\\s*\\}\\}`).test(
    markdownTemplate,
  );
}

function insertAfterFirstHeading(markdown: string, insert: string) {
  const normalizedInsert = insert.trim();
  if (!normalizedInsert) return markdown;
  const heading = markdown.match(/^(#{1,6}\s+.+)(\r?\n|$)/);
  if (!heading?.index && heading?.[0]) {
    return `${heading[0]}\n${normalizedInsert}\n\n${markdown.slice(heading[0].length).trimStart()}`;
  }
  return `${normalizedInsert}\n\n${markdown}`;
}

function markdownAssetPath(value: string, entry: KnowledgeEntry) {
  if (/^(data:|blob:|https?:)/.test(value)) return value;
  const normalized = value.replace(/\\/g, "/");
  const entryPrefix = `entries/${entry.templateId}/${entry.id}/`;
  if (normalized.startsWith(entryPrefix)) {
    return normalized.slice(entryPrefix.length);
  }
  return normalized;
}

function formatParameterTable(value: unknown) {
  const rows = Array.isArray(value) ? (value as ParameterRow[]) : [];
  if (!rows.length) return "无";

  const lines = [
    "| 参数名 | 类型 | 必填 | 默认值 | 描述 |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    lines.push(
      [
        row.name,
        row.type,
        row.required ? "是" : "否",
        row.defaultValue || "-",
        row.description,
      ]
        .map(escapeTableCell)
        .join(" | ")
        .replace(/^/, "| ")
        .replace(/$/, " |"),
    );
  }
  return lines.join("\n");
}

function escapeTableCell(value: unknown) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, "<br />");
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textFieldById(template: KnowledgeTemplate, fieldId?: string) {
  if (!fieldId) return undefined;
  return template.fields.find(
    (field) => field.id === fieldId && field.type === "text",
  );
}

function textValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}
