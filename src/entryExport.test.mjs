import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true } });
const { collectExportAssetPaths, safeExportName, uniqueExportName } =
  await vite.ssrLoadModule("/src/entryExport.ts");
test.after(() => vite.close());

test("collects assets only from export-enabled fields", () => {
  const template = {
    fields: [
      { id: "icon", type: "richImage" },
      { id: "evidence", type: "richImage" },
      { id: "machine", type: "stateMachine" },
      { id: "content", type: "markdown" },
      { id: "privateNotes", type: "markdown" },
    ],
    exportDisabledFieldIds: ["evidence", "privateNotes"],
  };
  const entry = {
    id: "a",
    templateId: "tile",
    values: {
      icon: { frames: ["entries/tile/a/assets/icon.png"] },
      evidence: { frames: ["entries/tile/a/assets/internal.png"] },
      machine: { states: [], transitions: [] },
      content: "![Guide](assets/Content/guide.png)\n\n![Web](https://example.com/a.png)",
      privateNotes: "![Private](assets/private.png)",
    },
  };

  assert.deepEqual(collectExportAssetPaths(template, entry), [
    "entries/tile/a/assets/icon.png",
    "entries/tile/a/assets/Content/guide.png",
  ]);
});

test("creates safe, unique creator-facing names", () => {
  const used = new Set();
  assert.equal(safeExportName(" A/B "), "A_B");
  assert.equal(uniqueExportName("Same", used), "Same");
  assert.equal(uniqueExportName("Same", used), "Same (2)");
});
