import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true } });
const { prepareWikiV2Export, wikiV2Locales, wikiV2MigrationEntries } =
  await vite.ssrLoadModule("/src/wikiExporterV2.ts");
test.after(() => vite.close());

const template = {
  id: "apc-function",
  name: "Code",
  description: "",
  color: "#000000",
  titleFieldId: "Name",
  fields: [
    { id: "Name", label: "Name", type: "text", required: true },
    { id: "FunctionExecutionType", label: "Scope", type: "text", required: false },
    { id: "InputParameters", label: "Input", type: "parameterTable", required: false },
    { id: "OnputParameters", label: "Output", type: "parameterTable", required: false },
    { id: "Image", label: "Image", type: "richImage", required: false },
  ],
  groupOptions: [{ id: "math", label: "Math" }],
  markdownTemplate: "",
  translations: {
    en: { name: "Code", fields: [
      { id: "Name", label: "Name", type: "text", required: true },
      { id: "FunctionExecutionType", label: "Scope", type: "text", required: false },
      { id: "InputParameters", label: "Input", type: "parameterTable", required: false },
      { id: "OnputParameters", label: "Output", type: "parameterTable", required: false },
      { id: "Image", label: "Image", type: "richImage", required: false },
    ] },
  },
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const entry = {
  id: "entry-a",
  templateId: "apc-function",
  title: "HSV",
  groupIds: ["math"],
  values: {
    Name: "HSV",
    FunctionExecutionType: "Server",
    InputParameters: [{ name: "h", type: "Float" }],
    OnputParameters: [{ name: "result", type: "String" }],
    Image: { mode: "single", frames: ["entries/apc-function/entry-a/assets/icon.png"], fps: 10, loop: true },
  },
  translations: {
    en: { title: "HSV", values: {
      Name: "HSV",
      FunctionExecutionType: "Server",
      InputParameters: [{ name: "h", type: "Float" }],
      OnputParameters: [{ name: "result", type: "String" }],
      Image: { mode: "single", frames: ["entries/apc-function/entry-a/assets/icon.png"], fps: 10, loop: true },
    } },
  },
  createdAt: "2026-01-02T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};

test("builds ten deterministic locale snapshots without translation fallback", () => {
  const first = prepareWikiV2Export({ templates: [template], entries: [entry], navigationLinks: { schemaVersion: 1, rules: [] } });
  const second = prepareWikiV2Export({ templates: [template], entries: [entry], navigationLinks: { schemaVersion: 1, rules: [] } });
  assert.equal(first.errors.length, 0);
  assert.equal(first.request.locales.length, wikiV2Locales.length);
  assert.deepEqual(first.request, second.request);
  assert.deepEqual(first.categoryCounts, { level1: 6, level2: 7, level3: 0 });
  assert.equal(first.request.locales.find((item) => item.locale === "zh-CN").articles.length, 1);
  assert.equal(first.request.locales.find((item) => item.locale === "en-US").articles.length, 1);
  assert.equal(first.request.locales.find((item) => item.locale === "ja-JP").articles.length, 0);
});

test("maps metadata, identity key and local image placeholders", () => {
  const result = prepareWikiV2Export({
    templates: [template],
    entries: [entry],
    navigationLinks: { schemaVersion: 1, rules: [{
      id: "alias", targetTemplateId: "apc-function", targetEntryId: "entry-a",
      aliases: { zh: ["HSVToColor"] }, sourceTemplateIds: [], enabled: true,
    }] },
  });
  const article = result.request.locales[0].articles[0];
  assert.equal(article.entryKey, "apc-function\0entry-a");
  assert.equal(article.categoryId, "math");
  assert.equal(article.metadata.executionScope, "server");
  assert.deepEqual(article.metadata.returnTypes, ["String"]);
  assert.deepEqual(article.metadata.tags, ["Math"]);
  assert.equal(article.signature, "(Float h) -> String");
  assert.match(article.markdown, /__APWIKI_V2_ASSET_0000__/);
  assert.deepEqual(article.aliases, ["HSVToColor"]);
});

test("maps tile -1 to deprecated unless explicitly overridden", () => {
  const tileTemplate = { ...template, id: "tile", fields: [{ id: "ID", label: "ID", type: "number", required: true }] };
  const tileEntry = { ...entry, id: "tile-a", templateId: "tile", title: "Old", values: { ID: -1 }, translations: undefined };
  const result = prepareWikiV2Export({ templates: [tileTemplate], entries: [tileEntry], navigationLinks: { schemaVersion: 1, rules: [] } });
  assert.equal(result.request.locales[0].articles[0].status, "deprecated");
  assert.equal(result.request.locales[0].articles[0].categoryId, "tile-ungrouped");
});

test("maps Universal to shared and does not infer async from RunableMode", () => {
  const universal = {
    ...entry,
    values: {
      ...entry.values,
      FunctionExecutionType: "Universal",
      RunableMode: true,
    },
    translations: undefined,
  };
  const result = prepareWikiV2Export({
    templates: [template],
    entries: [universal],
    navigationLinks: { schemaVersion: 1, rules: [] },
  });
  const article = result.request.locales[0].articles[0];
  assert.equal(article.metadata.executionScope, "shared");
  assert.equal(article.metadata.isAsync, false);
});

test("exports translated entries without template translations using stable labels", () => {
  const untranslatedTemplate = { ...template, translations: undefined };
  const result = prepareWikiV2Export({
    templates: [untranslatedTemplate],
    entries: [entry],
    navigationLinks: { schemaVersion: 1, rules: [] },
  });
  const english = result.request.locales.find((item) => item.locale === "en-US");
  assert.equal(english.articles.length, 1);
  assert.equal(
    english.categories.find((category) => category.id === "code-block").name,
    "code-block",
  );
  assert.equal(
    english.categories.find((category) => category.id === "math").name,
    "math",
  );
  assert.match(english.articles[0].markdown, /FunctionExecutionType: Server/);
  assert.match(english.articles[0].markdown, /\| Name \| Type \| Required \|/);
  assert.doesNotMatch(english.articles[0].markdown, /参数名|：/);
});

test("normalizes missing legacy createdAt before identity migration", () => {
  const legacyEntry = { ...entry, createdAt: undefined };
  const [migration] = wikiV2MigrationEntries([template], [legacyEntry]);
  assert.equal(migration.createdAt, entry.updatedAt);

  const undatedEntry = { ...legacyEntry, updatedAt: undefined };
  const [undatedMigration] = wikiV2MigrationEntries([template], [undatedEntry]);
  assert.equal(undatedMigration.createdAt, "");
  assert.equal(migration.kind, "code-block");
  assert.equal(migration.categoryId, "code-block");
  assert.equal(migration.title, "HSV");
  assert.equal(migration.signature, "(Float h) -> String");
});

test("reconstructs deterministic legacy suffix paths for duplicate titles", () => {
  const duplicate = {
    ...entry,
    id: "entry-b",
    values: { ...entry.values },
    translations: undefined,
  };
  const migrations = wikiV2MigrationEntries([template], [entry, duplicate]);
  assert.deepEqual(migrations.map((item) => item.legacyPaths[0]), [
    "Code/HSV/HSV.md",
    "Code/HSV (2)/HSV (2).md",
  ]);
  assert.match(migrations[0].legacyMarkdown, /^# HSV/m);
});

test("exports multi-parent secondary groups as stable category occurrences", () => {
  const tileTemplate = {
    ...template,
    id: "tile",
    name: "Tiles",
    fields: [
      { id: "Name", label: "Name", type: "text", required: true },
      { id: "ID", label: "ID", type: "number", required: true },
    ],
    groupOptions: [
      { id: "wall", label: "Wall", level: 1 },
      { id: "background", label: "Background", level: 1 },
      {
        id: "training",
        label: "Training",
        level: 2,
        parentIds: ["wall", "background"],
      },
    ],
    translations: undefined,
  };
  const tileEntry = {
    ...entry,
    id: "tile-training",
    templateId: "tile",
    groupIds: ["background", "training"],
    values: { Name: "Training Tile", ID: 42 },
    translations: undefined,
  };
  const result = prepareWikiV2Export({
    templates: [tileTemplate],
    entries: [tileEntry],
    navigationLinks: { schemaVersion: 1, rules: [] },
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.categoryCounts, { level1: 6, level2: 8, level3: 2 });
  const chinese = result.request.locales.find((item) => item.locale === "zh-CN");
  assert.equal(chinese.articles[0].categoryId, "training--background");
  assert.deepEqual(
    chinese.categories
      .filter((category) => category.id.startsWith("training--"))
      .map((category) => [category.id, category.parentId]),
    [
      ["training--background", "background"],
      ["training--wall", "wall"],
    ],
  );
  for (const locale of result.request.locales) {
    assert.deepEqual(
      locale.categories.map(({ id, parentId, order }) => ({ id, parentId, order })),
      chinese.categories.map(({ id, parentId, order }) => ({ id, parentId, order })),
    );
  }
});

test("blocks ambiguous direct category ownership", () => {
  const ambiguous = {
    ...entry,
    groupIds: ["math", "other"],
  };
  const ambiguousTemplate = {
    ...template,
    groupOptions: [
      { id: "math", label: "Math", level: 1 },
      { id: "other", label: "Other", level: 1 },
    ],
  };
  const result = prepareWikiV2Export({
    templates: [ambiguousTemplate],
    entries: [ambiguous],
    navigationLinks: { schemaVersion: 1, rules: [] },
  });
  assert.match(result.errors[0], /multiple direct category candidates/);
});
