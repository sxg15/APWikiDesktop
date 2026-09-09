import type { LanguageCode } from "./i18n";
import type {
  KnowledgeEntry,
  NavigationLinkRule,
  NavigationLinksFile,
} from "./types";

export interface NavigationLinkIssue {
  ruleId: string;
  tone: "conflict" | "missing-target" | "missing-alias";
  message: string;
}

interface MarkdownNode {
  type: string;
  value?: string;
  url?: string;
  children?: MarkdownNode[];
}

interface CompiledAlias {
  alias: string;
  normalized: string;
  ruleId: string;
  targetTemplateId: string;
  targetEntryId: string;
}

const skippedMarkdownNodeTypes = new Set([
  "code",
  "inlineCode",
  "image",
  "imageReference",
  "link",
  "linkReference",
]);

export function emptyNavigationLinks(): NavigationLinksFile {
  return { schemaVersion: 1, rules: [] };
}

export function normalizeNavigationLinks(value: unknown): NavigationLinksFile {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.rules)) {
    return emptyNavigationLinks();
  }
  const rules = value.rules.flatMap((item): NavigationLinkRule[] => {
    if (!isRecord(item)) return [];
    const id = stringValue(item.id);
    const targetTemplateId = stringValue(item.targetTemplateId);
    const targetEntryId = stringValue(item.targetEntryId);
    if (!id || !targetTemplateId || !targetEntryId) return [];
    const aliases = isRecord(item.aliases)
      ? Object.fromEntries(
          Object.entries(item.aliases).flatMap(([language, aliases]) => {
            const normalized = stringArray(aliases);
            return normalized.length ? [[language, normalized]] : [];
          }),
        )
      : {};
    return [
      {
        id,
        targetTemplateId,
        targetEntryId,
        aliases,
        sourceTemplateIds: stringArray(item.sourceTemplateIds),
        enabled: item.enabled !== false,
      },
    ];
  });
  return {
    schemaVersion: 1,
    updatedAt: typeof value.updatedAt === "string" ? value.updatedAt : undefined,
    rules,
  };
}

export function parseNavigationLinksFile(text: string): NavigationLinksFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("链接表不是有效的 JSON 文件。");
  }
  validateNavigationLinksFile(value);
  return normalizeNavigationLinks(value);
}

export function serializeNavigationLinksFile(
  value: NavigationLinksFile,
  updatedAt = new Date().toISOString(),
) {
  return `${JSON.stringify(
    { ...normalizeNavigationLinks(value), updatedAt },
    null,
    2,
  )}\n`;
}

export function navigationLinkIssues(
  navigationLinks: NavigationLinksFile,
  entries: KnowledgeEntry[],
): NavigationLinkIssue[] {
  const entryKeys = new Set(entries.map(entryKey));
  const issues: NavigationLinkIssue[] = [];
  const aliasesByLanguage = new Map<
    string,
    Array<{ rule: NavigationLinkRule; alias: string }>
  >();

  for (const rule of navigationLinks.rules) {
    if (!Object.values(rule.aliases).some((aliases) => aliases?.length)) {
      issues.push({
        ruleId: rule.id,
        tone: "missing-alias",
        message: "还没有可匹配的别名。",
      });
    }
    if (!entryKeys.has(`${rule.targetTemplateId}\0${rule.targetEntryId}`)) {
      issues.push({
        ruleId: rule.id,
        tone: "missing-target",
        message: "目标条目不存在。",
      });
    }
    if (!rule.enabled) continue;
    for (const [language, aliases] of Object.entries(rule.aliases)) {
      for (const alias of aliases ?? []) {
        const key = `${language}\0${normalizeAlias(alias)}`;
        const current = aliasesByLanguage.get(key) ?? [];
        current.push({ rule, alias });
        aliasesByLanguage.set(key, current);
      }
    }
  }

  for (const rows of aliasesByLanguage.values()) {
    const uniqueTargets = new Set(
      rows.map(({ rule }) => `${rule.targetTemplateId}\0${rule.targetEntryId}`),
    );
    if (uniqueTargets.size < 2) continue;
    for (const row of rows) {
      if (
        rows.some(
          (other) =>
            other.rule.id !== row.rule.id &&
            scopesOverlap(row.rule.sourceTemplateIds, other.rule.sourceTemplateIds),
        )
      ) {
        issues.push({
          ruleId: row.rule.id,
          tone: "conflict",
          message: `别名“${row.alias}”在相同作用域内指向多个条目。`,
        });
      }
    }
  }

  return dedupeIssues(issues);
}

export function createNavigationRemarkPlugin({
  currentEntryId,
  entries,
  fallbackLanguage,
  language,
  navigationLinks,
  sourceTemplateId,
}: {
  currentEntryId: string;
  entries: KnowledgeEntry[];
  fallbackLanguage: LanguageCode;
  language: LanguageCode;
  navigationLinks: NavigationLinksFile;
  sourceTemplateId: string;
}) {
  const issues = navigationLinkIssues(navigationLinks, entries);
  const invalidRuleIds = new Set(issues.map((issue) => issue.ruleId));
  const entryKeys = new Set(entries.map(entryKey));
  const aliases = compileAliases(
    navigationLinks.rules.filter(
      (rule) =>
        rule.enabled &&
        !invalidRuleIds.has(rule.id) &&
        (!rule.sourceTemplateIds.length ||
          rule.sourceTemplateIds.includes(sourceTemplateId)) &&
        entryKeys.has(`${rule.targetTemplateId}\0${rule.targetEntryId}`) &&
        !(rule.targetTemplateId === sourceTemplateId && rule.targetEntryId === currentEntryId),
    ),
    language,
    fallbackLanguage,
  );

  return function navigationLinksPlugin() {
    return (tree: MarkdownNode) => {
      const usedRuleIds = new Set<string>();
      transformMarkdownNode(tree, aliases, usedRuleIds);
    };
  };
}

export function navigationEntryHref(templateId: string, entryId: string) {
  return `#apwiki/${encodeURIComponent(templateId)}/${encodeURIComponent(entryId)}`;
}

export function parseNavigationEntryHref(href?: string) {
  const match = href?.match(/^#apwiki\/([^/]+)\/([^/]+)$/);
  if (!match) return undefined;
  try {
    return {
      templateId: decodeURIComponent(match[1]),
      entryId: decodeURIComponent(match[2]),
    };
  } catch {
    return undefined;
  }
}

function compileAliases(
  rules: NavigationLinkRule[],
  language: LanguageCode,
  fallbackLanguage: LanguageCode,
) {
  return rules
    .flatMap((rule): CompiledAlias[] => {
      const languageAliases = stringArray(rule.aliases[language]);
      const aliases = languageAliases.length
        ? languageAliases
        : stringArray(rule.aliases[fallbackLanguage]);
      return aliases.map((alias) => ({
        alias,
        normalized: normalizeAlias(alias),
        ruleId: rule.id,
        targetTemplateId: rule.targetTemplateId,
        targetEntryId: rule.targetEntryId,
      }));
    })
    .filter((alias) => alias.normalized)
    .sort((left, right) => right.alias.length - left.alias.length);
}

function transformMarkdownNode(
  node: MarkdownNode,
  aliases: CompiledAlias[],
  usedRuleIds: Set<string>,
) {
  if (!node.children || skippedMarkdownNodeTypes.has(node.type)) return;
  const nextChildren: MarkdownNode[] = [];
  for (const child of node.children) {
    if (child.type !== "text" || !child.value) {
      transformMarkdownNode(child, aliases, usedRuleIds);
      nextChildren.push(child);
      continue;
    }
    nextChildren.push(...linkifyText(child.value, aliases, usedRuleIds));
  }
  node.children = nextChildren;
}

function linkifyText(
  text: string,
  aliases: CompiledAlias[],
  usedRuleIds: Set<string>,
) {
  const result: MarkdownNode[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const match = findNextMatch(text, cursor, aliases, usedRuleIds);
    if (!match) {
      result.push({ type: "text", value: text.slice(cursor) });
      break;
    }
    if (match.index > cursor) {
      result.push({ type: "text", value: text.slice(cursor, match.index) });
    }
    const label = text.slice(match.index, match.index + match.alias.alias.length);
    result.push({
      type: "link",
      url: navigationEntryHref(
        match.alias.targetTemplateId,
        match.alias.targetEntryId,
      ),
      children: [{ type: "text", value: label }],
    });
    usedRuleIds.add(match.alias.ruleId);
    cursor = match.index + match.alias.alias.length;
  }
  return result.length ? result : [{ type: "text", value: text }];
}

function findNextMatch(
  text: string,
  cursor: number,
  aliases: CompiledAlias[],
  usedRuleIds: Set<string>,
) {
  const normalizedText = text.toLocaleLowerCase();
  let best: { alias: CompiledAlias; index: number } | undefined;
  for (const alias of aliases) {
    if (usedRuleIds.has(alias.ruleId)) continue;
    let index = normalizedText.indexOf(alias.normalized, cursor);
    while (index >= 0 && !hasValidBoundaries(text, index, alias.alias)) {
      index = normalizedText.indexOf(alias.normalized, index + 1);
    }
    if (index < 0) continue;
    if (
      !best ||
      index < best.index ||
      (index === best.index && alias.alias.length > best.alias.alias.length)
    ) {
      best = { alias, index };
    }
  }
  return best;
}

function hasValidBoundaries(text: string, index: number, alias: string) {
  const first = alias[0];
  const last = alias[alias.length - 1];
  if (asciiWordCharacter(first) && asciiWordCharacter(text[index - 1])) return false;
  if (
    asciiWordCharacter(last) &&
    asciiWordCharacter(text[index + alias.length])
  ) {
    return false;
  }
  return true;
}

function asciiWordCharacter(value?: string) {
  return Boolean(value && /[A-Za-z0-9_]/.test(value));
}

function normalizeAlias(value: string) {
  return value.trim().toLocaleLowerCase();
}

function entryKey(entry: KnowledgeEntry) {
  return `${entry.templateId}\0${entry.id}`;
}

function scopesOverlap(left: string[], right: string[]) {
  return !left.length || !right.length || left.some((value) => right.includes(value));
}

function dedupeIssues(issues: NavigationLinkIssue[]) {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.ruleId}\0${issue.tone}\0${issue.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))]
    : [];
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function validateNavigationLinksFile(value: unknown) {
  if (!isRecord(value) || value.schemaVersion !== 1 || !Array.isArray(value.rules)) {
    throw new Error("链接表必须使用 schemaVersion 1，并包含 rules 数组。");
  }
  if (value.updatedAt !== undefined && typeof value.updatedAt !== "string") {
    throw new Error("链接表 updatedAt 必须是文本时间。");
  }
  const ruleIds = new Set<string>();
  value.rules.forEach((item, index) => {
    if (!isRecord(item)) {
      throw new Error(`第 ${index + 1} 条链接规则不是有效对象。`);
    }
    const id = requiredNavigationId(item.id, `第 ${index + 1} 条链接规则 ID`);
    if (ruleIds.has(id)) throw new Error(`链接规则 ID 重复：${id}`);
    ruleIds.add(id);
    requiredNavigationId(item.targetTemplateId, `链接规则 ${id} 的目标知识类型 ID`);
    requiredNavigationId(item.targetEntryId, `链接规则 ${id} 的目标条目 ID`);
    if (!isRecord(item.aliases)) {
      throw new Error(`链接规则 ${id} 的 aliases 必须是对象。`);
    }
    for (const aliases of Object.values(item.aliases)) {
      if (!Array.isArray(aliases) || aliases.some((alias) => typeof alias !== "string")) {
        throw new Error(`链接规则 ${id} 的别名必须是文本数组。`);
      }
    }
    if (
      item.sourceTemplateIds !== undefined &&
      (!Array.isArray(item.sourceTemplateIds) ||
        item.sourceTemplateIds.some(
          (templateId) =>
            typeof templateId !== "string" || !validNavigationId(templateId.trim()),
        ))
    ) {
      throw new Error(`链接规则 ${id} 的生效范围包含非法知识类型 ID。`);
    }
    if (item.enabled !== undefined && typeof item.enabled !== "boolean") {
      throw new Error(`链接规则 ${id} 的 enabled 必须是布尔值。`);
    }
  });
}

function requiredNavigationId(value: unknown, label: string) {
  const id = stringValue(value);
  if (!validNavigationId(id)) throw new Error(`${label} 无效。`);
  return id;
}

function validNavigationId(value: string) {
  return Boolean(value && /^[A-Za-z0-9_-]+$/.test(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
