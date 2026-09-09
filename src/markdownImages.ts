import remarkParse from "remark-parse";
import { unified } from "unified";

interface MarkdownNode {
  type: string;
  url?: unknown;
  identifier?: unknown;
  children?: MarkdownNode[];
}

export interface MarkdownInsertion {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export function markdownImagePaths(markdown: string) {
  const root = unified().use(remarkParse).parse(markdown) as MarkdownNode;
  const definitions = new Map<string, string>();
  walk(root, (node) => {
    if (node.type !== "definition" || typeof node.url !== "string") return;
    if (typeof node.identifier === "string") {
      definitions.set(node.identifier.toLocaleLowerCase(), node.url);
    }
  });
  const paths: string[] = [];
  walk(root, (node) => {
    if (node.type === "image" && typeof node.url === "string") {
      paths.push(node.url);
    } else if (node.type === "imageReference" && typeof node.identifier === "string") {
      const path = definitions.get(node.identifier.toLocaleLowerCase());
      if (path) paths.push(path);
    }
  });
  return [...new Set(paths)];
}

export function entryMarkdownImagePath(
  assetPath: string,
  templateId: string,
  entryId: string,
) {
  if (/^(data:|blob:|https?:)/i.test(assetPath)) return assetPath;
  const normalized = assetPath.replace(/\\/g, "/");
  const prefix = `entries/${templateId}/${entryId}/`;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

export function insertMarkdownImages(
  markdown: string,
  selectionStart: number,
  selectionEnd: number,
  paths: string[],
): MarkdownInsertion {
  const start = Math.max(0, Math.min(selectionStart, markdown.length));
  const end = Math.max(start, Math.min(selectionEnd, markdown.length));
  const selected = markdown.slice(start, end).trim();
  const blocks = paths.map((path, index) => {
    const alt = selected && paths.length === 1 ? selected : paths.length > 1 ? `图片 ${index + 1}` : "图片";
    return `![${escapeAlt(alt)}](${path})`;
  });
  const before = markdown.slice(0, start);
  const after = markdown.slice(end);
  const prefix = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
  const suffix = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
  const inserted = `${prefix}${blocks.join("\n\n")}${suffix}`;
  const cursor = before.length + inserted.length - suffix.length;
  return {
    value: `${before}${inserted}${after}`,
    selectionStart: cursor,
    selectionEnd: cursor,
  };
}

function walk(node: MarkdownNode, visit: (node: MarkdownNode) => void) {
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
}

function escapeAlt(value: string) {
  return value.replace(/([\\\]])/g, "\\$1").replace(/\r?\n/g, " ");
}
