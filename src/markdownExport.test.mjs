import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "vite";

const vite = await createServer({ appType: "custom", server: { middlewareMode: true } });
const { renderMarkdownExport, renderMarkdownTemplate } =
  await vite.ssrLoadModule("/src/markdown.ts");
test.after(() => vite.close());

function fixture(overrides = {}) {
  const template = {
    id: "template",
    name: "Template",
    description: "",
    color: "#000000",
    titleFieldId: "name",
    fields: [
      { id: "name", label: "Name", type: "text", required: true },
      { id: "summary", label: "Summary", type: "textarea", required: false },
      { id: "image", label: "Image", type: "richImage", required: false },
    ],
    markdownTemplate: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
  const entry = {
    id: "entry",
    templateId: template.id,
    title: "Entry",
    groupIds: [],
    values: {
      name: "Visible name",
      summary: "Hidden summary",
      image: { mode: "single", frames: ["hidden.png"], fps: 1, loop: false },
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  return { entry, template };
}

test("Markdown export omits disabled regular and auto-appended fields", () => {
  const { entry, template } = fixture({
    exportDisabledFieldIds: ["summary", "image"],
  });

  const preview = renderMarkdownTemplate(template, entry);
  const exported = renderMarkdownExport(template, entry);

  assert.match(preview, /Hidden summary/);
  assert.match(preview, /hidden\.png/);
  assert.doesNotMatch(exported, /Summary|Hidden summary/);
  assert.doesNotMatch(exported, /Image|hidden\.png|ap-rich-image/);
  assert.match(exported, /Visible name/);
});

test("Markdown export omits a disabled title field without promoting another field", () => {
  const { entry, template } = fixture({ exportDisabledFieldIds: ["name"] });

  const exported = renderMarkdownExport(template, entry);

  assert.doesNotMatch(exported, /Visible name|# Hidden summary/);
  assert.match(exported, /Summary/);
  assert.match(exported, /Hidden summary/);
});

test("Markdown export is unchanged when no fields are disabled", () => {
  const { entry, template } = fixture();

  assert.equal(
    renderMarkdownExport(template, entry),
    renderMarkdownTemplate(template, entry),
  );
});
