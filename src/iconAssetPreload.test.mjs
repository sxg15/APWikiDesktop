import test from "node:test";
import assert from "node:assert/strict";
import { buildIconAssetPreloadPlan } from "./iconAssetPreload.ts";

const entryIcons = [
  { entryId: "entry", frameIndex: 0, path: "icons/entry.png" },
];

test("keeps the preload revision stable when asset descriptors do not change", () => {
  const before = buildIconAssetPreloadPlan({ entryIcons, templateIcons: [] });
  const after = buildIconAssetPreloadPlan({
    entryIcons: entryIcons.map((asset) => ({ ...asset })),
    templateIcons: [],
  });
  assert.equal(after.revision, before.revision);
  assert.deepEqual(after.entryIcons, before.entryIcons);
});

test("changes the preload revision when an icon path changes", () => {
  const before = buildIconAssetPreloadPlan({ entryIcons, templateIcons: [] });
  const after = buildIconAssetPreloadPlan({
    entryIcons: [
      { entryId: "entry", frameIndex: 0, path: "icons/updated.png" },
    ],
    templateIcons: [],
  });
  assert.notEqual(after.revision, before.revision);
});

test("sorts descriptors so entry ordering does not trigger a reload", () => {
  const first = buildIconAssetPreloadPlan({
    entryIcons: [
      { entryId: "b", frameIndex: 0, path: "b.png" },
      { entryId: "a", frameIndex: 0, path: "a.png" },
    ],
    templateIcons: [],
  });
  const second = buildIconAssetPreloadPlan({
    entryIcons: [...first.entryIcons].reverse(),
    templateIcons: [],
  });
  assert.equal(second.revision, first.revision);
});
