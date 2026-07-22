import { normalizeRichImageValue } from "./richImage";
import {
  formatStateMachineAsMarkdown,
  normalizeStateMachineValue,
  stateMachineHasContent,
} from "./stateMachine";
import { normalizeTileSizeValue } from "./tileSize";
import type {
  RichImageValue,
  StateMachineValue,
  TileSizeValue,
} from "./types";

export type MarkdownRichImageSegment =
  | { type: "markdown"; content: string }
  | { type: "richImage"; alt: string; value: RichImageValue }
  | { type: "stateMachine"; value: StateMachineValue }
  | { type: "tileSize"; value: TileSizeValue };

const customBlockPattern =
  /^[ \t]*:::\s*([^\r\n]+)\s*\r?\n([\s\S]*?)\r?\n[ \t]*:::\s*$/gm;

export function parseRichImageMarkdown(markdown: string) {
  const segments: MarkdownRichImageSegment[] = [];
  let cursor = 0;

  for (const match of markdown.matchAll(customBlockPattern)) {
    const index = match.index ?? 0;
    const before = markdown.slice(cursor, index);
    if (before) segments.push({ type: "markdown", content: before });

    const parsed = parseCustomBlock(match[1].trim(), match[2]);
    if (parsed) segments.push(parsed);
    else segments.push({ type: "markdown", content: match[0] });
    cursor = index + match[0].length;
  }

  const after = markdown.slice(cursor);
  if (after || segments.length === 0) {
    segments.push({ type: "markdown", content: after });
  }
  return segments;
}

export function stateMachineBlocksToMarkdown(markdown: string) {
  return markdown.replace(customBlockPattern, (block, blockType, value) => {
    if (
      !["ap-state-machine", "state-machine", "状态机"].includes(
        String(blockType).trim(),
      )
    ) {
      return block;
    }
    try {
      return formatStateMachineAsMarkdown(JSON.parse(stripCodeFence(String(value).trim()))) || block;
    } catch {
      return block;
    }
  });
}

function parseCustomBlock(
  blockType: string,
  value: string,
): MarkdownRichImageSegment | undefined {
  if (
    blockType === "ap-tile-size" ||
    blockType === "tile-size" ||
    blockType === "瓦片尺寸"
  ) {
    return parseTileSizeBlock(value);
  }
  if (
    blockType === "ap-state-machine" ||
    blockType === "state-machine" ||
    blockType === "状态机"
  ) {
    return parseStateMachineBlock(value);
  }
  if (
    blockType === "ap-rich-image" ||
    blockType === "rich-image" ||
    blockType === "富图片"
  ) {
    return parseRichImageBlock(value);
  }
  return undefined;
}

function parseStateMachineBlock(value: string): MarkdownRichImageSegment | undefined {
  try {
    const machine = normalizeStateMachineValue(
      JSON.parse(stripCodeFence(value.trim())),
    );
    return stateMachineHasContent(machine)
      ? { type: "stateMachine", value: machine }
      : undefined;
  } catch {
    return undefined;
  }
}

function parseRichImageBlock(value: string): MarkdownRichImageSegment | undefined {
  try {
    const parsed = JSON.parse(stripCodeFence(value.trim())) as { alt?: unknown };
    const richImage = normalizeRichImageValue(parsed);
    if (!richImage.frames.length) return undefined;
    return {
      type: "richImage",
      alt: typeof parsed.alt === "string" ? parsed.alt : "Image",
      value: richImage,
    };
  } catch {
    return undefined;
  }
}

function parseTileSizeBlock(value: string): MarkdownRichImageSegment | undefined {
  const normalized = stripCodeFence(value.trim());
  try {
    return {
      type: "tileSize",
      value: normalizeTileSizeValue(JSON.parse(normalized)),
    };
  } catch {
    const parsed = parseTileSizeText(normalized);
    return parsed ? { type: "tileSize", value: parsed } : undefined;
  }
}

function parseTileSizeText(value: string): TileSizeValue | undefined {
  const parts: Partial<TileSizeValue> = {};
  const keyMap: Record<string, keyof TileSizeValue> = {
    up: "up",
    u: "up",
    top: "up",
    上: "up",
    right: "right",
    r: "right",
    右: "right",
    down: "down",
    d: "down",
    bottom: "down",
    下: "down",
    left: "left",
    l: "left",
    左: "left",
  };

  for (const match of value.matchAll(
    /(up|top|right|down|bottom|left|[urdl]|上|右|下|左)\s*[:：=]?\s*(-?\d+(?:\.\d+)?)/giu,
  )) {
    const key = keyMap[match[1].toLowerCase()];
    if (key) parts[key] = Number(match[2]);
  }

  if (
    parts.up === undefined &&
    parts.right === undefined &&
    parts.down === undefined &&
    parts.left === undefined
  ) {
    return undefined;
  }
  return normalizeTileSizeValue(parts);
}

function stripCodeFence(value: string) {
  return value
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}
