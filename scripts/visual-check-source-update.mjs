import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.APWIKI_VISUAL_URL || "http://127.0.0.1:4178";
const outputDir = process.env.APWIKI_SOURCE_UPDATE_QA_DIR ||
  join(process.env.TEMP || ".", "apwiki-source-update-visual-qa");
const libraryDir = "source-update-visual-qa";
const template = {
  id: "tile",
  name: "瓦片",
  description: "",
  color: "#0f7c80",
  fields: [{ id: "DisplayName", label: "显示名称", type: "text", required: true }],
  groupOptions: [],
  markdownTemplate: "# {{DisplayName}}",
  titleFieldId: "DisplayName",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  translations: {
    zh: {
      name: "瓦片",
      description: "",
      fields: [{ id: "DisplayName", label: "显示名称", type: "text", required: true }],
      markdownTemplate: "# {{DisplayName}}",
    },
  },
};
const currentEntry = {
  id: "tile-current",
  templateId: "tile",
  title: "旧瓦片",
  values: { DisplayName: "旧瓦片" },
  groupIds: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  translations: { zh: { title: "旧瓦片", values: { DisplayName: "旧瓦片" } } },
};
const proposedEntry = {
  ...currentEntry,
  title: "新瓦片",
  values: { DisplayName: "新瓦片" },
  translations: { zh: { title: "新瓦片", values: { DisplayName: "新瓦片" } } },
};
const run = {
  schemaVersion: 1,
  id: "visual-run",
  runType: "changes",
  status: "reviewing",
  createdAt: "2026-01-02T00:00:00.000Z",
  sourceRoot: "F:/UnityProject/AbyaPB",
  libraryRoot: libraryDir,
  manifestFile: "manifest.json",
  summary: {
    totalFiles: 3,
    added: 0,
    modified: 3,
    removed: 0,
    mappedEntries: 1,
    unmappedChanges: 0,
    byKind: { tile: 3 },
  },
  proposals: [
    {
      id: "ready-update",
      kind: "tile",
      changeType: "modified",
      status: "pending",
      aiStatus: "ready",
      sourcePath: "Assets/SO/Tile/CustomTile/New.asset",
      title: "新瓦片",
      summary: "同步瓦片字段",
      evidence: [],
      baseUpdatedAt: currentEntry.updatedAt,
      currentEntry,
      proposedEntry,
    },
    {
      id: "ready-remove",
      kind: "tile",
      changeType: "removed",
      status: "pending",
      aiStatus: "ready",
      sourcePath: "Assets/SO/Tile/CustomTile/Removed.asset",
      title: "待删除瓦片",
      summary: "源文件已删除",
      evidence: [],
      currentEntry,
    },
    {
      id: "needs-review",
      kind: "apc-nested-variable",
      changeType: "modified",
      status: "pending",
      aiStatus: "needs-review",
      sourcePath: "Assets/SO/APC/NestedVariable/Review.asset",
      title: "待补全项目",
      summary: "等待 AI 补全",
      evidence: [],
    },
  ],
};
const browserState = {
  templates: [template],
  entries: [currentEntry],
  navigationLinks: { schemaVersion: 1, rules: [] },
  initialized: true,
};
const settings = {
  libraryMode: "local",
  libraryDir,
  displayLanguage: "zh",
  fallbackLanguage: "zh",
  editorName: "Visual QA",
};

mkdirSync(outputDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
});
const results = [];
try {
  for (const viewport of [
    { width: 1440, height: 900, name: "desktop" },
    { width: 980, height: 720, name: "minimum" },
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.addInitScript(
      ({ libraryKey, runKey, settingsValue, stateValue, runsValue }) => {
        localStorage.setItem("ap-wiki.settings", JSON.stringify(settingsValue));
        localStorage.setItem(libraryKey, JSON.stringify(stateValue));
        localStorage.setItem(runKey, JSON.stringify(runsValue));
      },
      {
        libraryKey: `ap-wiki.library.${libraryDir}`,
        runKey: `ap-wiki.source-updates.${libraryDir}`,
        settingsValue: settings,
        stateValue: browserState,
        runsValue: [run],
      },
    );
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByTitle("源更新审核").click();
    const dialog = page.locator(".source-update-dialog").filter({ hasText: "源更新审核" });
    await dialog.waitFor({ state: "visible" });
    const actions = dialog.locator(".source-update-batch-actions button");
    const labels = await actions.allTextContents();
    const normalizedLabels = labels.map((label) => label.trim());
    if (
      normalizedLabels[0] !== "应用全部可用更新" ||
      normalizedLabels[1] !== "放弃所有记录" ||
      normalizedLabels[2] !== "忽略所有记录"
    ) {
      throw new Error(`${viewport.name}: unexpected batch action order: ${normalizedLabels.join(" | ")}`);
    }
    const overlapCount = await actions.evaluateAll((buttons) => {
      let overlaps = 0;
      for (let index = 0; index < buttons.length; index += 1) {
        const left = buttons[index].getBoundingClientRect();
        for (let other = index + 1; other < buttons.length; other += 1) {
          const right = buttons[other].getBoundingClientRect();
          if (
            left.width > 0 &&
            right.width > 0 &&
            left.left < right.right &&
            left.right > right.left &&
            left.top < right.bottom &&
            left.bottom > right.top
          ) overlaps += 1;
        }
      }
      return overlaps;
    });
    if (overlapCount) throw new Error(`${viewport.name}: batch actions overlap.`);
    const actionsFit = await dialog.locator(".source-update-filters").evaluate(
      (filters, selector) => {
        const bounds = filters.getBoundingClientRect();
        return Array.from(filters.querySelectorAll(selector)).every((button) => {
          const box = button.getBoundingClientRect();
          return box.left >= bounds.left && box.right <= bounds.right;
        });
      },
      ".source-update-batch-actions button",
    );
    if (!actionsFit) throw new Error(`${viewport.name}: batch actions are clipped.`);
    let confirmation = "";
    page.once("dialog", async (prompt) => {
      confirmation = prompt.message();
      await prompt.dismiss();
    });
    await actions.first().click();
    if (
      !confirmation.includes("2 个已就绪更新") ||
      !confirmation.includes("1 个项目会删除") ||
      !confirmation.includes("1 个未就绪项目会保留")
    ) {
      throw new Error(`${viewport.name}: incomplete confirmation: ${confirmation}`);
    }
    const screenshot = join(outputDir, `${viewport.name}.png`);
    await dialog.screenshot({ path: screenshot });
    if (consoleErrors.length) {
      throw new Error(`${viewport.name}: console errors: ${consoleErrors.join(" | ")}`);
    }
    results.push({
      viewport: `${viewport.width}x${viewport.height}`,
      actions: normalizedLabels,
      confirmation,
      screenshot,
    });
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
