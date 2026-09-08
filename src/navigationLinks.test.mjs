import test from "node:test";
import assert from "node:assert/strict";
import {
  createNavigationRemarkPlugin,
  navigationLinkIssues,
  normalizeNavigationLinks,
  parseNavigationLinksFile,
  serializeNavigationLinksFile,
} from "./navigationLinks.ts";

const entries = [
  { id: "current", templateId: "source", title: "当前", values: {}, createdAt: "", updatedAt: "" },
  { id: "actor", templateId: "target", title: "行动实体", values: {}, createdAt: "", updatedAt: "" },
  { id: "actor-list", templateId: "target", title: "行动实体列表", values: {}, createdAt: "", updatedAt: "" },
  { id: "tile", templateId: "target", title: "Tile", values: {}, createdAt: "", updatedAt: "" },
];

function rule(id, entryId, aliases) {
  return {
    id,
    targetTemplateId: "target",
    targetEntryId: entryId,
    aliases,
    sourceTemplateIds: [],
    enabled: true,
  };
}

function transform(rules, children, language = "zh") {
  const plugin = createNavigationRemarkPlugin({
    currentEntryId: "current",
    entries,
    fallbackLanguage: "zh",
    language,
    navigationLinks: { schemaVersion: 1, rules },
    sourceTemplateId: "source",
  });
  const tree = { type: "root", children };
  plugin()(tree);
  return tree;
}

test("uses the longest Chinese alias and only links each rule once", () => {
  const tree = transform(
    [
      rule("actor", "actor", { zh: ["行动实体"] }),
      rule("actor-list", "actor-list", { zh: ["行动实体列表"] }),
    ],
    [{ type: "paragraph", children: [{ type: "text", value: "行动实体列表包含行动实体，行动实体可复用。" }] }],
  );
  const children = tree.children[0].children;
  assert.deepEqual(
    children.filter((node) => node.type === "link").map((node) => node.url),
    ["#apwiki/target/actor-list", "#apwiki/target/actor"],
  );
  assert.equal(children.at(-1).value, "，行动实体可复用。");
});

test("uses ASCII word boundaries and skips code and existing links", () => {
  const tree = transform(
    [rule("tile", "tile", { en: ["Tile"] })],
    [
      { type: "paragraph", children: [{ type: "text", value: "Tilemap and Tile are different." }] },
      { type: "code", value: "Tile" },
      { type: "link", url: "https://example.com", children: [{ type: "text", value: "Tile" }] },
    ],
    "en",
  );
  const paragraphLinks = tree.children[0].children.filter((node) => node.type === "link");
  assert.equal(paragraphLinks.length, 1);
  assert.equal(paragraphLinks[0].children[0].value, "Tile");
  assert.equal(tree.children[1].type, "code");
  assert.equal(tree.children[2].children[0].type, "text");
});

test("does not link conflicting aliases or missing targets", () => {
  const links = {
    schemaVersion: 1,
    rules: [
      rule("first", "actor", { zh: ["实体"] }),
      rule("second", "actor-list", { zh: ["实体"] }),
      rule("missing", "missing", { zh: ["缺失"] }),
    ],
  };
  const issues = navigationLinkIssues(links, entries);
  assert.equal(issues.filter((issue) => issue.tone === "conflict").length, 2);
  assert.equal(issues.filter((issue) => issue.tone === "missing-target").length, 1);
  const tree = transform(links.rules, [
    { type: "paragraph", children: [{ type: "text", value: "实体和缺失" }] },
  ]);
  assert.equal(tree.children[0].children.some((node) => node.type === "link"), false);
});

test("normalizes persisted link data", () => {
  const links = normalizeNavigationLinks({
    schemaVersion: 1,
    rules: [
      {
        id: "one",
        targetTemplateId: "target",
        targetEntryId: "actor",
        aliases: { zh: [" 行动实体 ", "行动实体"] },
        sourceTemplateIds: ["source", "source"],
      },
    ],
  });
  assert.deepEqual(links.rules[0].aliases.zh, ["行动实体"]);
  assert.deepEqual(links.rules[0].sourceTemplateIds, ["source"]);
  assert.equal(links.rules[0].enabled, true);
});

test("imports a link table while preserving legacy defaults", () => {
  const links = parseNavigationLinksFile(JSON.stringify({
    schemaVersion: 1,
    rules: [
      {
        id: "actor-link",
        targetTemplateId: "target",
        targetEntryId: "actor",
        aliases: { zh: [" 行动实体 ", "行动实体"] },
      },
    ],
  }));
  assert.deepEqual(links.rules[0].aliases.zh, ["行动实体"]);
  assert.deepEqual(links.rules[0].sourceTemplateIds, []);
  assert.equal(links.rules[0].enabled, true);
});

test("rejects malformed and duplicate imported link rules", () => {
  assert.throws(
    () => parseNavigationLinksFile("not json"),
    /不是有效的 JSON/,
  );
  assert.throws(
    () => parseNavigationLinksFile(JSON.stringify({ schemaVersion: 2, rules: [] })),
    /schemaVersion 1/,
  );
  assert.throws(
    () => parseNavigationLinksFile(JSON.stringify({
      schemaVersion: 1,
      rules: [
        rule("duplicate", "actor", { zh: ["行动实体"] }),
        rule("duplicate", "actor-list", { zh: ["行动实体列表"] }),
      ],
    })),
    /ID 重复/,
  );
});

test("exports normalized link JSON with a deterministic timestamp", () => {
  const json = serializeNavigationLinksFile(
    {
      schemaVersion: 1,
      rules: [rule("actor", "actor", { zh: [" 行动实体 "] })],
    },
    "2026-07-29T00:00:00.000Z",
  );
  assert.equal(json.endsWith("\n"), true);
  assert.deepEqual(JSON.parse(json), {
    schemaVersion: 1,
    updatedAt: "2026-07-29T00:00:00.000Z",
    rules: [rule("actor", "actor", { zh: ["行动实体"] })],
  });
});
