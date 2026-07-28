import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseAiProposalReview } from "../src/aiProposals.ts";

const proposalPath = resolve(process.argv[2] || "");
const libraryRoot = resolve(process.argv[3] || process.env.APWIKI_LIBRARY_DIR || "");
if (!existsSync(proposalPath) || !existsSync(libraryRoot)) {
  throw new Error(
    "Usage: node scripts/validate-ai-proposal-package.mjs <proposal.json> <library-root>",
  );
}

const proposal = readJson(proposalPath);
const templates = loadTemplates(join(libraryRoot, "templates"));
const entries = loadEntries(join(libraryRoot, "entries"));
const navigationPath = join(libraryRoot, "navigation", "links.json");
const navigation = existsSync(navigationPath)
  ? readJson(navigationPath)
  : { schemaVersion: 1, rules: [] };
const review = parseAiProposalReview(
  proposal,
  basename(proposalPath),
  templates,
  entries,
  navigation,
);
console.log(
  JSON.stringify(
    {
      proposalType: review.proposalType,
      items: review.items.length,
      byKind: Object.fromEntries(
        ["template", "entry", "navigation"].map((kind) => [
          kind,
          review.items.filter((item) => item.kind === kind).length,
        ]),
      ),
    },
    null,
    2,
  ),
);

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
      const zh = translations.zh || {};
      return {
        ...core,
        ...zh,
        translations,
      };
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
      const core = readJson(corePath);
      const translations = loadTranslations(dir, "entry.json");
      const zh = translations.zh || {};
      return [{ ...core, ...zh, translations }];
    });
  });
}

function loadTranslations(dir, excludedName) {
  return Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name.endsWith(".json") && name !== excludedName)
      .map((name) => [basename(name, ".json"), readJson(join(dir, name))]),
  );
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}
