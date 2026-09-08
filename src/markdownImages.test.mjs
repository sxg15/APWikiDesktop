import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true } });
const { entryMarkdownImagePath, insertMarkdownImages, markdownImagePaths } =
  await vite.ssrLoadModule("/src/markdownImages.ts");
test.after(() => vite.close());

test("parses inline and reference images but ignores code", () => {
  const markdown = "![A](assets/a.png)\n\n![B][hero]\n\n`![No](assets/no.png)`\n\n[hero]: assets/b.webp";
  assert.deepEqual(markdownImagePaths(markdown), ["assets/a.png", "assets/b.webp"]);
});

test("inserts image blocks at the selection", () => {
  const result = insertMarkdownImages("Before\n\ncaption\n\nAfter", 8, 15, ["assets/Content/a.png"]);
  assert.equal(result.value, "Before\n\n![caption](assets/Content/a.png)\n\nAfter");
  assert.equal(result.selectionStart, result.selectionEnd);
});

test("converts imported entry paths to portable Markdown paths", () => {
  assert.equal(
    entryMarkdownImagePath("entries/tutorial/e1/assets/Content/a.png", "tutorial", "e1"),
    "assets/Content/a.png",
  );
});
