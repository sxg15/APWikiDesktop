import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, join, resolve } from "node:path";
import { createServer } from "vite";

const seedPath = resolve(process.argv[2] || "");
const libraryRoot = resolve(
  process.argv[3] || process.env.APWIKI_LIBRARY_DIR || "",
);
if (!existsSync(seedPath) || !existsSync(libraryRoot)) {
  throw new Error(
    "Usage: npm.cmd run validate:wiki-v2-seed -- <WikiIdSeed.json> <library-root>",
  );
}

const vite = await createServer({
  appType: "custom",
  server: { middlewareMode: true },
});
try {
  const { prepareWikiV2Export, wikiV2MigrationEntries } = await vite.ssrLoadModule(
    "/src/wikiExporterV2.ts",
  );
  const seed = readJson(seedPath);
  const rows = Array.isArray(seed) ? seed : seed.entries;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("WikiIdSeed.json does not contain a non-empty entries array.");
  }
  const templates = loadTemplates(join(libraryRoot, "templates"));
  const wikiEntries = loadEntries(join(libraryRoot, "entries"));
  const migrations = wikiV2MigrationEntries(templates, wikiEntries);
  const report = validateSeed(rows, migrations);
  const navigationPath = join(libraryRoot, "navigation", "links.json");
  const preparation = prepareWikiV2Export({
    templates,
    entries: wikiEntries,
    navigationLinks: existsSync(navigationPath)
      ? readJson(navigationPath)
      : { schemaVersion: 1, rules: [] },
  });
  report.categoryCounts = preparation.categoryCounts;
  report.exportErrors = preparation.errors;
  console.log(JSON.stringify(report, null, 2));
  if (
    report.unmatched !== 0 ||
    report.conflicts !== 0 ||
    report.duplicateArticleIds !== 0 ||
    report.duplicateSourceKeys !== 0 ||
    report.caseConflictingPaths !== 0 ||
    preparation.errors.length !== 0
  ) {
    throw new Error(
      `Wiki V2 Seed validation failed. First issue: ${report.issues[0] ?? "unknown"}`,
    );
  }
} finally {
  await vite.close();
}

function validateSeed(rows, migrations) {
  const pathCandidates = new Map();
  const descriptorCandidates = new Map();
  const contentCandidates = new Map();
  for (const [index, migration] of migrations.entries()) {
    for (const candidate of migration.legacyPaths) {
      append(pathCandidates, normalizePath(candidate).toLocaleLowerCase(), index);
    }
    const descriptor = descriptorKey(migration);
    if (descriptor) append(descriptorCandidates, descriptor, index);
    if (migration.legacyMarkdown) {
      append(contentCandidates, sha256(migration.legacyMarkdown), index);
    }
  }

  const seenPaths = new Map();
  const articleIds = new Set();
  const sourceKeys = new Set();
  const matchedIndexes = new Set();
  const issues = [];
  let duplicateArticleIds = 0;
  let duplicateSourceKeys = 0;
  let caseConflictingPaths = 0;
  let unmatched = 0;
  let conflicts = 0;

  for (const row of rows) {
    const relativePath = normalizePath(row.relativePath);
    const pathKey = relativePath.toLocaleLowerCase();
    const previousPath = seenPaths.get(pathKey);
    if (previousPath) {
      caseConflictingPaths += 1;
      issues.push(`Path collision: ${previousPath} / ${relativePath}`);
      continue;
    }
    seenPaths.set(pathKey, relativePath);
    if (!isUuidV4(row.articleId) || articleIds.has(row.articleId)) {
      duplicateArticleIds += 1;
      issues.push(`Invalid or duplicate articleId: ${row.articleId}`);
      continue;
    }
    articleIds.add(row.articleId);
    const sourceKey = String(row.sourceKey || `bootstrap:${relativePath}`);
    if (!sourceKey || sourceKeys.has(sourceKey)) {
      duplicateSourceKeys += 1;
      issues.push(`Empty or duplicate sourceKey: ${sourceKey}`);
      continue;
    }
    sourceKeys.add(sourceKey);

    let candidates = [...(pathCandidates.get(pathKey) || [])];
    if (new Set(candidates).size !== 1) {
      const descriptor = descriptorKey(row);
      candidates = descriptor
        ? [...(descriptorCandidates.get(descriptor) || [])]
        : candidates;
    }
    if (row.contentSha256) {
      const matchingContent = new Set(
        contentCandidates.get(String(row.contentSha256).toLowerCase()) || [],
      );
      if (
        matchingContent.size > 0 &&
        (new Set(candidates).size !== 1 ||
          !matchingContent.has(candidates[0]))
      ) {
        candidates = candidates.filter((candidate) => matchingContent.has(candidate));
        if (candidates.length === 0) candidates = [...matchingContent];
      }
    }
    candidates = [...new Set(candidates)];
    if (candidates.length === 0) {
      unmatched += 1;
      issues.push(`Unmatched: ${relativePath} / ${row.signature || "no signature"}`);
      continue;
    }
    if (candidates.length !== 1 || matchedIndexes.has(candidates[0])) {
      conflicts += 1;
      issues.push(
        `Conflict (${candidates.length} candidates): ${relativePath} / ${row.signature || "no signature"}`,
      );
      continue;
    }
    matchedIndexes.add(candidates[0]);
  }

  return {
    schemaVersion: 1,
    seedEntries: rows.length,
    wikiMigrationEntries: migrations.length,
    matched: matchedIndexes.size,
    unmatched,
    conflicts,
    duplicateArticleIds,
    duplicateSourceKeys,
    caseConflictingPaths,
    newWikiEntries: migrations.length - matchedIndexes.size,
    issues: issues.slice(0, 100),
  };
}

function descriptorKey(value) {
  const kind = String(value.kind || "").trim();
  const categoryId = String(value.categoryId || "").trim();
  const signature = String(value.signature || "").trim();
  return kind && categoryId && signature
    ? `${kind}\0${categoryId}\0${signature}`
    : "";
}

function normalizePath(value) {
  const normalized = String(value || "")
    .trim()
    .replaceAll("\\", "/")
    .replace(/^\.\//, "");
  if (
    !normalized ||
    normalized.startsWith("/") ||
    normalized.includes(":") ||
    normalized.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error(`Invalid relative Seed path: ${value}`);
  }
  return normalized;
}

function isUuidV4(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    String(value || ""),
  );
}

function sha256(value) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function append(map, key, value) {
  const current = map.get(key) || [];
  current.push(value);
  map.set(key, current);
}

function loadTemplates(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const dir = join(root, entry.name);
      const corePath = join(dir, "template.json");
      if (!existsSync(corePath)) return undefined;
      const core = readJson(corePath);
      const translations = loadTranslations(dir, "template.json");
      return { ...core, ...(translations.zh || {}), translations };
    })
    .filter(Boolean);
}

function loadEntries(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).flatMap((templateDir) => {
    if (!templateDir.isDirectory()) return [];
    const templateRoot = join(root, templateDir.name);
    return readdirSync(templateRoot, { withFileTypes: true }).flatMap((entryDir) => {
      if (!entryDir.isDirectory()) return [];
      const dir = join(templateRoot, entryDir.name);
      const corePath = join(dir, "entry.json");
      if (!existsSync(corePath)) return [];
      const translations = loadTranslations(dir, "entry.json");
      return [{ ...readJson(corePath), ...(translations.zh || {}), translations }];
    });
  }).sort(
    (left, right) =>
      new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
  );
}

function loadTranslations(dir, excludedName) {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name.endsWith(".json") && name !== excludedName)
      .map((name) => [basename(name, ".json"), readJson(join(dir, name))]),
  );
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
}
