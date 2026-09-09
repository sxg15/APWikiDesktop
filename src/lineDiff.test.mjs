import assert from "node:assert/strict";
import test from "node:test";
import { buildJsonSplitDiff, buildSplitLineDiff } from "./lineDiff.ts";

test("aligns unchanged, modified, added, and removed lines", () => {
  const diff = buildSplitLineDiff(
    ["same", "before", "removed", "tail"].join("\n"),
    ["same", "after", "added one", "added two", "tail"].join("\n"),
  );
  assert.deepEqual(
    diff.rows.map((row) => [row.left?.text, row.left?.tone, row.right?.text, row.right?.tone]),
    [
      ["same", "context", "same", "context"],
      ["before", "modified", "after", "modified"],
      ["removed", "modified", "added one", "modified"],
      [undefined, undefined, "added two", "added"],
      ["tail", "context", "tail", "context"],
    ],
  );
  assert.deepEqual(
    { added: diff.added, modified: diff.modified, removed: diff.removed, unchanged: diff.unchanged },
    { added: 1, modified: 2, removed: 0, unchanged: 2 },
  );
});

test("keeps original line numbers in a pure deletion", () => {
  const diff = buildSplitLineDiff("one\ntwo\nthree", "one\nthree");
  assert.equal(diff.rows[1].left?.lineNumber, 2);
  assert.equal(diff.rows[1].left?.tone, "removed");
  assert.equal(diff.rows[1].right, undefined);
  assert.equal(diff.rows[2].right?.lineNumber, 2);
});

test("formats object values before comparing them", () => {
  const diff = buildJsonSplitDiff({ value: 1 }, { value: 2, enabled: true });
  assert(diff.modified > 0);
  assert(diff.added > 0);
  assert(diff.rows.some((row) => row.right?.text.includes('"enabled"')));
});

test("shows a removed source entry against an empty proposed value", () => {
  const diff = buildJsonSplitDiff({ id: "entry-1", title: "旧条目" }, undefined);
  assert(diff.modified > 0);
  assert(diff.removed > 0);
  assert.equal(diff.rows[0].right?.text, "null");
  assert(diff.rows.some((row) => row.left?.text.includes('"title"')));
});
