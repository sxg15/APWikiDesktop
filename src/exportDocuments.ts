import {
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  Paragraph,
  TextRun,
  type ParagraphChild,
} from "docx";
import { strToU8, zipSync } from "fflate";
import { languageName, type LanguageCode } from "./i18n";
import { loadLibraryAssetBytes } from "./api";
import {
  entryGroupLabels,
  entryHasGroupAtLevel,
  isGroupField,
  ungroupedGroupId,
} from "./groups";
import { localizeEntry, localizeTemplate } from "./localization";
import { entryTitle } from "./markdown";
import { fieldOptionsForTemplate } from "./options";
import { normalizeRichImageValue } from "./richImage";
import {
  formatStateMachineAsMarkdown,
  normalizeStateMachineValue,
} from "./stateMachine";
import { normalizeTileSizeValue, tileSizeHasCells } from "./tileSize";
import type {
  FieldDefinition,
  FieldType,
  KnowledgeEntry,
  KnowledgeTemplate,
  ParameterRow,
} from "./types";

export type StructuredExportKind = "excel" | "docx";

interface BuildSpreadsheetInput {
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  languages: LanguageCode[];
  selectedGroupIds: string[];
  template: KnowledgeTemplate;
}

interface BuildDocxInput {
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  libraryDir: string;
  selectedGroupIds: string[];
  template: KnowledgeTemplate;
}

const spreadsheetMime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const docxMime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const richImageFieldTypes = new Set<FieldType>([
  "richImage",
  "image",
  "frameSequence",
]);

export const exportMimes = {
  docx: docxMime,
  excel: spreadsheetMime,
} as const;

export function safeExportFileName(value: string, extension: string) {
  const normalizedExtension = extension.replace(/^\./, "");
  const base = (value.trim() || "未命名导出").replace(/[\\/:*?"<>|]/g, "_");
  return `${base}.${normalizedExtension}`;
}

export function exportableFields(
  template: KnowledgeTemplate,
  kind: StructuredExportKind,
) {
  const disabledIds = new Set(template.exportDisabledFieldIds ?? []);
  return template.fields.filter((field) => {
    if (isGroupField(field)) return false;
    if (disabledIds.has(field.id)) return false;
    return fieldSupportedByExport(field, kind);
  });
}

export function fieldSupportedByExport(
  field: FieldDefinition,
  kind: StructuredExportKind,
) {
  if (field.type === "markdown") return false;
  if (kind === "excel" && isRichImageField(field)) return false;
  return true;
}

export function fieldCanBeConfiguredForExport(field: FieldDefinition) {
  return field.type !== "markdown" && !isGroupField(field);
}

export function fieldExportEnabled(
  template: KnowledgeTemplate,
  field: FieldDefinition,
) {
  return !template.exportDisabledFieldIds?.includes(field.id);
}

export function nextExportDisabledFieldIds(
  template: KnowledgeTemplate,
  field: FieldDefinition,
  enabled: boolean,
) {
  const current = new Set(template.exportDisabledFieldIds ?? []);
  if (enabled) {
    current.delete(field.id);
  } else {
    current.add(field.id);
  }
  const validIds = new Set(template.fields.map((item) => item.id));
  return [...current].filter((fieldId) => validIds.has(fieldId));
}

export function filterEntriesForExport(
  entries: KnowledgeEntry[],
  selectedGroupIds: string[],
  template?: Pick<KnowledgeTemplate, "groupOptions">,
) {
  const selected = new Set(selectedGroupIds);
  if (!selected.size) return [];
  return entries.filter((entry) => {
    const groupIds = entry.groupIds ?? [];
    const matchesKnownGroup = groupIds.some((groupId) => selected.has(groupId));
    const isUngrouped = template
      ? !entryHasGroupAtLevel(template, entry, 1)
      : groupIds.length === 0;
    return matchesKnownGroup || (isUngrouped && selected.has(ungroupedGroupId));
  });
}

export function buildExcelWorkbook(input: BuildSpreadsheetInput) {
  const sheets = input.languages.map((language) => {
    const localizedTemplate = localizeTemplate(
      input.template,
      language,
      input.fallbackLanguage,
    );
    const fields = exportableFields(localizedTemplate, "excel");
    const rows = buildRows(
      input.template,
      localizedTemplate,
      input.entries,
      input.selectedGroupIds,
      language,
      input.fallbackLanguage,
      fields,
    );
    return {
      name: languageName(language),
      rows,
    };
  });
  return buildXlsxPackage(sheets);
}

export async function buildDocxDocument(input: BuildDocxInput) {
  const localizedTemplate = localizeTemplate(
    input.template,
    input.language,
    input.fallbackLanguage,
  );
  const fields = exportableFields(localizedTemplate, "docx");
  const entries = filterEntriesForExport(
    input.entries,
    input.selectedGroupIds,
    input.template,
  );
  const children: Paragraph[] = [
    new Paragraph({
      heading: HeadingLevel.TITLE,
      text: `${localizedTemplate.name} ${languageName(input.language)}`,
    }),
  ];

  if (!entries.length) {
    children.push(new Paragraph({ text: "没有可导出的知识。" }));
  }

  for (const [entryIndex, baseEntry] of entries.entries()) {
    const entry = localizeEntry(
      baseEntry,
      input.language,
      input.fallbackLanguage,
      input.template,
    );
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        pageBreakBefore: entryIndex > 0,
        text: entryTitle(localizedTemplate, entry),
      }),
    );
    children.push(
      new Paragraph({
        children: labelValueRuns(
          "分组",
          entryGroupsText(
            localizedTemplate,
            entry,
            input.language,
            input.fallbackLanguage,
          ),
        ),
      }),
    );

    for (const field of fields) {
      if (isRichImageField(field)) {
        await appendRichImages(children, input.libraryDir, field, entry);
        continue;
      }
      if (field.type === "stateMachine") {
        await appendStateMachine(
          children,
          input.libraryDir,
          field,
          entry,
        );
        continue;
      }
      const value = formatPlainFieldValue(
        field,
        entry.values[field.id],
        localizedTemplate,
        input.language,
        input.fallbackLanguage,
      );
      appendTextField(children, field.label, value);
    }
  }

  const document = new Document({
    sections: [
      {
        children,
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}

function buildRows(
  baseTemplate: KnowledgeTemplate,
  localizedTemplate: KnowledgeTemplate,
  entries: KnowledgeEntry[],
  selectedGroupIds: string[],
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
  fields: FieldDefinition[],
) {
  const filteredEntries = filterEntriesForExport(
    entries,
    selectedGroupIds,
    baseTemplate,
  );
  const header = ["知识标题", "分组", ...fields.map((field) => field.label)];
  const rows = [header];
  for (const baseEntry of filteredEntries) {
    const entry = localizeEntry(
      baseEntry,
      language,
      fallbackLanguage,
      baseTemplate,
    );
    rows.push([
      entryTitle(localizedTemplate, entry),
      entryGroupsText(localizedTemplate, entry, language, fallbackLanguage),
      ...fields.map((field) =>
        formatPlainFieldValue(
          field,
          entry.values[field.id],
          localizedTemplate,
          language,
          fallbackLanguage,
        ),
      ),
    ]);
  }
  return rows;
}

function formatPlainFieldValue(
  field: FieldDefinition,
  value: unknown,
  template: KnowledgeTemplate,
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  if (value === null || value === undefined) return "";
  if (field.type === "boolean") return value ? "是" : "否";
  if (field.type === "number") return Number.isFinite(Number(value)) ? String(value) : "";
  if (field.type === "tags") {
    return Array.isArray(value) ? value.filter(Boolean).map(String).join("，") : "";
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
  if (field.type === "parameterTable") return formatParameterRows(value);
  if (field.type === "stateMachine") return formatStateMachineAsMarkdown(value);
  if (field.type === "tileSize") return formatTileSize(value);
  if (Array.isArray(value)) return value.map(String).join("，");
  if (typeof value === "object") return JSON.stringify(value);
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
  return (
    fieldOptionsForTemplate(field, template, language, fallbackLanguage).find(
      (option) => option.value === raw,
    )?.label ?? raw
  );
}

function formatParameterRows(value: unknown) {
  const rows = Array.isArray(value) ? (value as ParameterRow[]) : [];
  if (!rows.length) return "";
  return rows
    .map((row) =>
      [
        row.name,
        row.type,
        row.required ? "必填" : "可选",
        row.defaultValue ? `默认 ${row.defaultValue}` : "",
        row.description,
      ]
        .filter(Boolean)
        .join(" / "),
    )
    .join("\n");
}

function formatTileSize(value: unknown) {
  if (!tileSizeHasCells(value)) return "";
  const tileSize = normalizeTileSizeValue(value);
  return `上 ${tileSize.up}，右 ${tileSize.right}，下 ${tileSize.down}，左 ${tileSize.left}`;
}

function buildXlsxPackage(
  sheets: Array<{ name: string; rows: string[][] }>,
) {
  const sheetNames = uniqueSheetNames(sheets.map((sheet) => sheet.name));
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypesXml(sheets.length)),
    "_rels/.rels": strToU8(rootRelationshipsXml()),
    "xl/workbook.xml": strToU8(workbookXml(sheetNames)),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRelationshipsXml(sheets.length)),
    "xl/styles.xml": strToU8(stylesXml()),
  };

  sheets.forEach((sheet, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(
      worksheetXml(sheet.rows),
    );
  });

  return zipSync(files, { level: 6 });
}

function contentTypesXml(sheetCount: number) {
  const sheets = Array.from({ length: sheetCount }, (_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join("");
  return xmlDecl(
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets}</Types>`,
  );
}

function rootRelationshipsXml() {
  return xmlDecl(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
}

function workbookXml(sheetNames: string[]) {
  return xmlDecl(
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetNames
      .map(
        (name, index) =>
          `<sheet name="${escapeXmlAttribute(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
      )
      .join("")}</sheets></workbook>`,
  );
}

function workbookRelationshipsXml(sheetCount: number) {
  const sheetRelationships = Array.from({ length: sheetCount }, (_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join("");
  return xmlDecl(
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetRelationships}<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
}

function stylesXml() {
  return xmlDecl(
    `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
}

function worksheetXml(rows: string[][]) {
  const maxColumns = Math.max(1, ...rows.map((row) => row.length));
  const widths = Array.from({ length: maxColumns }, (_, columnIndex) => {
    const width = Math.min(
      42,
      Math.max(
        10,
        ...rows.map((row) =>
          stringWidth(String(row[columnIndex] ?? "").split(/\r?\n/, 1)[0] ?? ""),
        ),
      ),
    );
    return `<col min="${columnIndex + 1}" max="${columnIndex + 1}" width="${width}" customWidth="1"/>`;
  }).join("");
  const sheetRows = rows
    .map(
      (row, rowIndex) =>
        `<row r="${rowIndex + 1}">${row
          .map((value, columnIndex) =>
            inlineStringCell(columnIndex, rowIndex, String(value ?? "")),
          )
          .join("")}</row>`,
    )
    .join("");
  return xmlDecl(
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths}</cols><sheetData>${sheetRows}</sheetData></worksheet>`,
  );
}

function inlineStringCell(columnIndex: number, rowIndex: number, value: string) {
  const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXmlText(value)}</t></is></c>`;
}

function columnName(index: number) {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function uniqueSheetNames(values: string[]) {
  const used = new Set<string>();
  return values.map((value, index) => {
    const base = safeSheetName(value || `Sheet${index + 1}`);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate.toLocaleLowerCase())) {
      const suffixText = ` ${suffix}`;
      candidate = `${base.slice(0, Math.max(1, 31 - suffixText.length))}${suffixText}`;
      suffix += 1;
    }
    used.add(candidate.toLocaleLowerCase());
    return candidate;
  });
}

function safeSheetName(value: string) {
  return (
    value
      .replace(/[\[\]:*?/\\]/g, "_")
      .trim()
      .slice(0, 31) || "Sheet"
  );
}

async function appendRichImages(
  children: Paragraph[],
  libraryDir: string,
  field: FieldDefinition,
  entry: KnowledgeEntry,
) {
  const richImage = normalizeRichImageValue(
    entry.values[field.id],
    field.type === "frameSequence" ? "sequence" : "single",
  );
  if (!richImage.frames.length) return;
  children.push(
    new Paragraph({
      children: [new TextRun({ bold: true, text: field.label || field.id })],
      spacing: { before: 160, after: 80 },
    }),
  );
  for (const [index, frame] of richImage.frames.entries()) {
    try {
      const image = await loadLibraryAssetBytes(libraryDir, frame);
      const type = docxImageType(image.mime, frame);
      if (!type) {
        children.push(
          new Paragraph({
            text: `图片 ${index + 1} 格式暂不能写入 Docx：${frame}`,
          }),
        );
        continue;
      }
      const dimensions = await imageDimensions(image.bytes, image.mime);
      const transformation = fitImage(dimensions.width, dimensions.height);
      children.push(
        new Paragraph({
          children: [
            new ImageRun({
              data: image.bytes,
              transformation,
              type,
            }),
          ],
          spacing: { after: 120 },
        }),
      );
    } catch (error) {
      children.push(
        new Paragraph({
          text: `图片 ${index + 1} 读取失败：${String(error)}`,
        }),
      );
    }
  }
}

async function appendStateMachine(
  children: Paragraph[],
  libraryDir: string,
  field: FieldDefinition,
  entry: KnowledgeEntry,
) {
  const machine = normalizeStateMachineValue(entry.values[field.id]);
  if (!machine.states.length) return;
  children.push(
    new Paragraph({
      children: [new TextRun({ bold: true, text: field.label || field.id })],
      spacing: { before: 180, after: 80 },
    }),
  );
  appendTextField(children, "状态机", formatStateMachineAsMarkdown(machine));
  for (const state of machine.states) {
    const firstFrame = state.animations[0]?.frames[0]?.assetPath;
    if (!firstFrame) continue;
    try {
      const image = await loadLibraryAssetBytes(libraryDir, firstFrame);
      const type = docxImageType(image.mime, firstFrame);
      if (!type) continue;
      const dimensions = await imageDimensions(image.bytes, image.mime);
      children.push(
        new Paragraph({
          children: [
            new TextRun({ bold: true, text: `${state.label}：` }),
            new ImageRun({
              data: image.bytes,
              transformation: fitImage(dimensions.width, dimensions.height),
              type,
            }),
          ],
          spacing: { after: 100 },
        }),
      );
    } catch {
      children.push(new Paragraph({ text: `${state.label}：动画首帧读取失败` }));
    }
  }
}

function appendTextField(children: Paragraph[], label: string, value: string) {
  if (!value.trim()) return;
  const lines = value.split(/\r?\n/);
  children.push(
    new Paragraph({
      children: labelValueRuns(label, lines[0] ?? ""),
      spacing: { before: 120 },
    }),
  );
  for (const line of lines.slice(1)) {
    children.push(new Paragraph({ text: line }));
  }
}

function labelValueRuns(label: string, value: string): ParagraphChild[] {
  return [
    new TextRun({ bold: true, text: `${label}：` }),
    new TextRun({ text: value }),
  ];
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

function isRichImageField(field: FieldDefinition) {
  return richImageFieldTypes.has(field.type);
}

function docxImageType(mime: string, path: string) {
  const value = `${mime} ${path}`.toLowerCase();
  if (value.includes("image/png") || value.endsWith(".png")) return "png" as const;
  if (
    value.includes("image/jpeg") ||
    value.includes("image/jpg") ||
    value.endsWith(".jpg") ||
    value.endsWith(".jpeg")
  ) {
    return "jpg" as const;
  }
  if (value.includes("image/gif") || value.endsWith(".gif")) return "gif" as const;
  if (value.includes("image/bmp") || value.endsWith(".bmp")) return "bmp" as const;
  return undefined;
}

function imageDimensions(bytes: Uint8Array, mime: string) {
  return new Promise<{ width: number; height: number }>((resolve) => {
    if (typeof Image === "undefined") {
      resolve({ width: 480, height: 300 });
      return;
    }
    const blob = new Blob([bytesToArrayBuffer(bytes)], {
      type: mime || "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: image.naturalWidth || 480,
        height: image.naturalHeight || 300,
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 480, height: 300 });
    };
    image.src = url;
  });
}

function fitImage(width: number, height: number) {
  const maxWidth = 520;
  const maxHeight = 360;
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function xmlDecl(content: string) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${content}`;
}

function escapeXmlText(value: string) {
  return cleanXmlText(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeXmlAttribute(value: string) {
  return escapeXmlText(value).replace(/"/g, "&quot;");
}

function cleanXmlText(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

function stringWidth(value: string) {
  let width = 0;
  for (const char of value) {
    width += char.charCodeAt(0) > 255 ? 2 : 1;
  }
  return width + 2;
}

function bytesToArrayBuffer(bytes: Uint8Array) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}
