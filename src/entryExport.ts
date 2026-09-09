import { isGroupField } from "./groups";
import { markdownImagePaths } from "./markdownImages";
import { richImageFramePaths } from "./richImage";
import { stateMachineAssetPaths } from "./stateMachine";
import type { KnowledgeEntry, KnowledgeTemplate } from "./types";

const richImageTypes = new Set(["richImage", "image", "frameSequence"]);

export function collectExportAssetPaths(
  template: KnowledgeTemplate,
  entry: KnowledgeEntry,
) {
  const disabled = new Set(template.exportDisabledFieldIds ?? []);
  const paths = template.fields.flatMap((field) => {
    if (disabled.has(field.id) || isGroupField(field)) return [];
    const value = entry.values[field.id];
    if (richImageTypes.has(field.type)) return richImageFramePaths(value);
    if (field.type === "stateMachine") return stateMachineAssetPaths(value);
    if (field.type === "markdown") {
      return markdownImagePaths(String(value ?? ""))
        .map((path) => entryMarkdownAssetPath(path, entry))
        .filter((path): path is string => Boolean(path));
    }
    return [];
  });
  return [...new Set(paths.filter((path) => typeof path === "string" && path))];
}

function entryMarkdownAssetPath(path: string, entry: KnowledgeEntry) {
  if (/^(data:|blob:|https?:)/i.test(path)) return undefined;
  const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (normalized.split("/").includes("..")) return undefined;
  const prefix = `entries/${entry.templateId}/${entry.id}/`;
  if (normalized.startsWith(prefix)) return normalized;
  if (normalized.startsWith("assets/")) return `${prefix}${normalized}`;
  return undefined;
}

export function safeExportName(value: string, fallback = "未命名条目") {
  const normalized = value.trim().replace(/[\\/:*?"<>|]/g, "_");
  return normalized || fallback;
}

export function uniqueExportName(value: string, used: Set<string>) {
  const base = safeExportName(value);
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLocaleLowerCase())) {
    candidate = `${base} (${suffix})`;
    suffix += 1;
  }
  used.add(candidate.toLocaleLowerCase());
  return candidate;
}
