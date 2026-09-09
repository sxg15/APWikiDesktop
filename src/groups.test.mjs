import assert from "node:assert/strict";
import test from "node:test";
import {
  entryHasGroupAtLevel,
  groupOptionLevel,
  groupOptionParentIds,
  groupOptionsAtLevel,
  normalizeTemplateGroups,
  secondaryGroupOptionsForPrimary,
} from "./groups.ts";

const template = {
  groupOptions: [
    { id: "legacy", label: "旧扁平分组" },
    { id: "primary", label: "墙体", level: 1 },
    { id: "secondary", label: "训练场", level: 2, parentIds: ["primary"] },
  ],
};

test("treats old flat groups as level one while preserving explicit levels", () => {
  const groups = normalizeTemplateGroups(template.groupOptions);
  assert.equal(groups[0].level, undefined);
  assert.equal(groupOptionLevel(groups[0]), 1);
  assert.equal(groupOptionLevel(groups[1]), 1);
  assert.equal(groupOptionLevel(groups[2]), 2);
  assert.deepEqual(groupOptionParentIds(groups[2]), ["primary"]);
  assert.deepEqual(
    groupOptionsAtLevel({ groupOptions: groups }, 2).map((group) => group.id),
    ["secondary"],
  );
});

test("filters explicit secondary parents while leaving legacy secondaries compatible", () => {
  const hierarchy = {
    groupOptions: [
      { id: "wall", label: "墙体", level: 1 },
      { id: "function", label: "功能瓦片", level: 1 },
      { id: "training", label: "训练场", level: 2, parentIds: ["wall"] },
      { id: "legacy-secondary", label: "旧二级", level: 2 },
    ],
  };
  assert.deepEqual(
    secondaryGroupOptionsForPrimary(hierarchy, "wall").map((group) => group.id),
    ["training", "legacy-secondary"],
  );
  assert.deepEqual(
    secondaryGroupOptionsForPrimary(hierarchy, "function").map((group) => group.id),
    ["legacy-secondary"],
  );
});

test("an entry with only a secondary group has no primary group", () => {
  const entry = { groupIds: ["secondary"] };
  assert.equal(entryHasGroupAtLevel(template, entry, 1), false);
  assert.equal(entryHasGroupAtLevel(template, entry, 2), true);
});
