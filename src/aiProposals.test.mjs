import assert from "node:assert/strict";
import test from "node:test";
import {
  aiProposalItemConflict,
  missingAiProposalNavigationTargets,
  parseAiProposalReview,
} from "./aiProposals.ts";

const template = {
  id: "glossary",
  name: "旧名",
  description: "",
  color: "#ffffff",
  fields: [{ id: "name", label: "名称", type: "text", required: true }],
  iconFieldId: "old-image",
  optionSets: [{ id: "old", name: "旧选项", items: [] }],
  groupOptions: [],
  markdownTemplate: "# {{name}}",
  translations: {
    zh: {
      name: "旧名",
      description: "",
      fields: [{ id: "name", label: "名称", type: "text", required: true }],
      markdownTemplate: "# {{name}}",
    },
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const entry = {
  id: "entry-bool",
  templateId: "glossary",
  title: "布尔",
  values: { name: "布尔", old: "remove" },
  translations: { zh: { title: "布尔", values: { name: "布尔", old: "remove" } } },
  groupIds: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

function packageValue() {
  return {
    schemaVersion: 1,
    proposalType: "glossary-review",
    createdAt: "2026-02-01T00:00:00.000Z",
    templateProposal: {
      templateId: "glossary",
      corePatch: {
        removeProperties: ["iconFieldId", "optionSets"],
        set: { descriptionFieldId: "m" },
      },
      zh: {
        name: "名词释义",
        description: "术语",
        fields: [
          { id: "name", label: "名称", type: "text", required: true },
          { id: "m", label: "定义", type: "markdown", required: true },
        ],
        markdownTemplate: "# {{name}}\n\n{{m}}",
      },
    },
    entryProposals: [
      {
        action: "update",
        entry: {
          id: "entry-bool",
          templateId: "glossary",
          groupIds: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-02-01T00:00:00.000Z",
        },
        zh: { title: "布尔值", values: { name: "布尔值", m: "真或假", old: "remove" } },
        removeValueFields: ["old"],
      },
      {
        action: "create",
        entry: {
          id: "entry-string",
          templateId: "glossary",
          groupIds: [],
          createdAt: "2026-02-01T00:00:00.000Z",
          updatedAt: "2026-02-01T00:00:00.000Z",
        },
        zh: { title: "字符串", values: { name: "字符串", m: "文本" } },
      },
    ],
    navigationProposal: {
      schemaVersion: 1,
      rules: [
        { id: "link-bool", targetTemplateId: "glossary", targetEntryId: "entry-bool", aliases: { zh: ["布尔值"] }, sourceTemplateIds: [], enabled: true },
        { id: "link-string", targetTemplateId: "glossary", targetEntryId: "entry-string", aliases: { zh: ["字符串"] }, sourceTemplateIds: [], enabled: true },
      ],
    },
  };
}

test("parses template, entry, and navigation items into a review", () => {
  const review = parseAiProposalReview(
    packageValue(),
    "proposal.json",
    [template],
    [entry],
    { schemaVersion: 1, rules: [], updatedAt: "nav-v1" },
  );
  assert.equal(review.items.length, 4);
  const templateItem = review.items[0];
  assert.equal(templateItem.proposedTemplate.name, "名词释义");
  assert.equal(templateItem.proposedTemplate.iconFieldId, undefined);
  assert.equal(templateItem.proposedTemplate.optionSets, undefined);
  const updatedEntry = review.items[1].proposedEntry;
  assert.equal(updatedEntry.title, "布尔值");
  assert.equal(updatedEntry.values.old, undefined);
  assert.equal(updatedEntry.translations.zh.values.old, undefined);
  assert.deepEqual(missingAiProposalNavigationTargets(review.items[3], [entry]), ["entry-string"]);
  assert.deepEqual(
    missingAiProposalNavigationTargets(review.items[3], [entry], ["entry-string"]),
    [],
  );
});

test("parses a new knowledge template and dependent entry", () => {
  const createdAt = "2026-02-01T00:00:00.000Z";
  const value = {
    schemaVersion: 1,
    proposalType: "actor-entity-review",
    createdAt,
    templateProposal: {
      action: "create",
      template: {
        id: "actor-entity",
        color: "#2563eb",
        titleFieldId: "DisplayName",
        descriptionFieldId: "Description",
        createdAt,
        updatedAt: createdAt,
      },
      zh: {
        name: "行动实体",
        description: "可在关卡中行动或交互的实体。",
        fields: [
          { id: "DisplayName", label: "显示名称", type: "text", required: true },
          { id: "Description", label: "说明", type: "textarea", required: false },
        ],
        markdownTemplate: "# {{DisplayName}}\n\n{{Description}}",
      },
    },
    entryProposals: [{
      action: "create",
      entry: {
        id: "actor-entity-example",
        templateId: "actor-entity",
        groupIds: [],
        createdAt,
        updatedAt: createdAt,
      },
      zh: {
        title: "示例实体",
        values: { DisplayName: "示例实体", Description: "说明" },
      },
    }],
  };

  const review = parseAiProposalReview(
    value,
    "proposal.json",
    [template],
    [entry],
    { schemaVersion: 1, rules: [] },
  );
  assert.equal(review.items[0].action, "create");
  assert.equal(review.items[0].proposedTemplate.id, "actor-entity");
  assert.equal(review.items[1].proposedEntry.templateId, "actor-entity");
  assert.equal(
    aiProposalItemConflict(review.items[0], [template], [entry], { schemaVersion: 1, rules: [] }),
    undefined,
  );
  assert.match(
    aiProposalItemConflict(
      review.items[0],
      [...[template], review.items[0].proposedTemplate],
      [entry],
      { schemaVersion: 1, rules: [] },
    ),
    /已经存在/,
  );
});

test("parses schema v2 assets and rejects targets outside the proposed entry", () => {
  const value = packageValue();
  value.schemaVersion = 2;
  value.assets = [{
    id: "idle-frame",
    entryId: "entry-bool",
    sourcePath: "assets/idle.png",
    targetPath: "entries/glossary/entry-bool/assets/StateMachine/idle.png",
    sha256: "a".repeat(64),
    size: 128,
  }];
  const review = parseAiProposalReview(
    value,
    "proposal.json",
    [template],
    [entry],
    { schemaVersion: 1, rules: [] },
  );
  assert.equal(review.assets.length, 1);
  assert.equal(review.assets[0].entryId, "entry-bool");

  value.assets[0].targetPath = "entries/glossary/other/assets/idle.png";
  assert.throws(
    () =>
      parseAiProposalReview(
        value,
        "proposal.json",
        [template],
        [entry],
        { schemaVersion: 1, rules: [] },
      ),
    /assets 目录/,
  );
});

test("detects edits made after a proposal was imported", () => {
  const review = parseAiProposalReview(
    packageValue(),
    "proposal.json",
    [template],
    [entry],
    { schemaVersion: 1, rules: [], updatedAt: "nav-v1" },
  );
  assert.equal(
    aiProposalItemConflict(
      review.items[1],
      [template],
      [{ ...entry, updatedAt: "changed" }],
      { schemaVersion: 1, rules: [], updatedAt: "nav-v1" },
    ),
    "条目在导入提案后已被修改。",
  );
});

test("rejects navigation aliases that point to different entries", () => {
  const value = packageValue();
  value.navigationProposal.rules[1].aliases.zh = ["布尔值"];
  assert.throws(
    () =>
      parseAiProposalReview(
        value,
        "proposal.json",
        [template],
        [entry],
        { schemaVersion: 1, rules: [] },
      ),
    /导航别名指向冲突/,
  );
});

test("rejects duplicate proposed entry ids", () => {
  const value = packageValue();
  value.entryProposals[1].entry.id = "entry-bool";
  assert.throws(
    () =>
      parseAiProposalReview(
        value,
        "proposal.json",
        [template],
        [entry],
        { schemaVersion: 1, rules: [] },
      ),
    /条目提案 ID 重复/,
  );
});

test("rejects navigation rules whose template does not own the target", () => {
  const value = packageValue();
  value.navigationProposal.rules[0].targetTemplateId = "other-template";
  assert.throws(
    () =>
      parseAiProposalReview(
        value,
        "proposal.json",
        [template],
        [entry],
        { schemaVersion: 1, rules: [] },
      ),
    /模板 ID 与目标条目不一致/,
  );
});
