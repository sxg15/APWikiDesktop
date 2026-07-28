import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.APWIKI_VISUAL_URL || "http://127.0.0.1:4179";
const outputDir = process.env.APWIKI_GROUP_QA_DIR ||
  join(process.env.TEMP || ".", "apwiki-group-hierarchy-visual-qa");
const libraryDir = "group-hierarchy-visual-qa";
const themeParents = ["wall", "background", "decoration"];
const groupOptions = [
  ["wall", "墙体", 1],
  ["background", "背景瓦片", 1],
  ["decoration", "装饰", 1],
  ["function", "功能瓦片", 1],
  ["training", "训练场", 2, themeParents],
  ["thrill", "惊险游戏", 2, themeParents],
  ["stadium", "体育场", 2, themeParents],
  ["city", "城市废墟", 2, themeParents],
  ["fatal", "危险瓦片", 2, ["function"]],
  ["dash", "冲刺点", 2, ["function"]],
  ["interactive", "交互瓦片", 2, ["function"]],
  ["logical", "逻辑瓦片", 2, ["function"]],
  ["track", "轨道", 2, ["function"]],
  ["binding", "绑定瓦片", 2, ["function"]],
  ["special", "特殊功能瓦片", 2, ["function"]],
  ["spawn", "实体生成点", 2, ["function"]],
].map(([id, label, level, parentIds]) => ({
  id,
  label,
  level,
  ...(parentIds ? { parentIds } : {}),
  translations: { zh: label },
}));
const template = {
  id: "tile",
  name: "瓦片",
  description: "",
  color: "#0f7c80",
  fields: [{ id: "DisplayName", label: "显示名称", type: "text", required: true }],
  groupOptions,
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
const entries = [
  makeEntry("wall-training", "墙体训练场", ["wall", "training"]),
  makeEntry("wall-stadium", "墙体体育场", ["wall", "stadium"]),
  makeEntry("background-training", "背景训练场", ["background", "training"]),
  makeEntry("decoration-thrill", "装饰惊险游戏", ["decoration", "thrill"]),
  makeEntry("function", "功能瓦片", ["function", "fatal"]),
  makeEntry("dual", "墙体功能双归属", ["wall", "function", "training"]),
  makeEntry("ungrouped-secondary", "未分组惊险游戏", ["thrill"]),
];
const browserState = {
  templates: [template],
  entries,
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
      ({ libraryKey, settingsValue, stateValue }) => {
        localStorage.setItem("ap-wiki.settings", JSON.stringify(settingsValue));
        localStorage.setItem(libraryKey, JSON.stringify(stateValue));
      },
      {
        libraryKey: `ap-wiki.library.${libraryDir}`,
        settingsValue: settings,
        stateValue: browserState,
      },
    );
    await page.goto(baseUrl, { waitUntil: "networkidle" });

    const groups = page.locator(".sidebar-section.groups");
    await groups.waitFor({ state: "visible" });
    const initialLabels = (await groups.locator(":scope > .group-row > span, :scope > .group-branch > .group-row > span").allTextContents())
      .map((label) => label.trim());
    const expectedInitial = ["全部", "墙体", "背景瓦片", "装饰", "功能瓦片", "未分组"];
    if (JSON.stringify(initialLabels) !== JSON.stringify(expectedInitial)) {
      throw new Error(`${viewport.name}: unexpected primary groups: ${initialLabels.join(" | ")}`);
    }

    await groups.getByRole("button", { name: /^墙体\s*3$/ }).click();
    const secondaryLabels = (await groups.locator(".secondary-group-list .group-row > span").allTextContents())
      .map((label) => label.trim());
    if (
      JSON.stringify(secondaryLabels) !==
      JSON.stringify(["训练场", "惊险游戏", "体育场", "城市废墟"])
    ) {
      throw new Error(`${viewport.name}: unexpected wall secondary groups: ${secondaryLabels.join(" | ")}`);
    }
    await groups.getByRole("button", { name: /^功能瓦片\s*2$/ }).click();
    const functionLabels = (await groups.locator(".secondary-group-list .group-row > span").allTextContents())
      .map((label) => label.trim());
    if (
      JSON.stringify(functionLabels) !==
      JSON.stringify(["危险瓦片", "冲刺点", "交互瓦片", "逻辑瓦片", "轨道", "绑定瓦片", "特殊功能瓦片", "实体生成点"])
    ) {
      throw new Error(`${viewport.name}: unexpected function secondary groups: ${functionLabels.join(" | ")}`);
    }
    await groups.getByRole("button", { name: /^墙体\s*3$/ }).click();
    await groups.getByRole("button", { name: /^训练场\s*2$/ }).click();
    const visibleEntries = (await page.locator(".entry-card strong").allTextContents()).map((title) => title.trim());
    if (JSON.stringify(visibleEntries.sort()) !== JSON.stringify(["墙体功能双归属", "墙体训练场"].sort())) {
      throw new Error(`${viewport.name}: hierarchy intersection failed: ${visibleEntries.join(" | ")}`);
    }

    await page.locator(".entry-card", { hasText: "墙体训练场" }).click();
    await page.locator(".workspace-tabs").getByRole("button", { name: "编辑" }).click();
    const levelHeadings = (await page.locator(".entry-group-levels > div > span").allTextContents())
      .map((label) => label.trim());
    if (JSON.stringify(levelHeadings) !== JSON.stringify(["一级分组", "二级分组"])) {
      throw new Error(`${viewport.name}: entry hierarchy controls missing.`);
    }
    const overlaps = await page.locator(".entry-group-levels > div").evaluateAll((items) => {
      if (items.length !== 2) return 1;
      const left = items[0].getBoundingClientRect();
      const right = items[1].getBoundingClientRect();
      return left.left < right.right && left.right > right.left && left.top < right.bottom && left.bottom > right.top ? 1 : 0;
    });
    if (overlaps) throw new Error(`${viewport.name}: entry group controls overlap.`);
    const headerFits = await page.locator(".entry-panel > .panel-heading").evaluate((header) => {
      const bounds = header.getBoundingClientRect();
      return Array.from(header.querySelectorAll(":scope > .button-row > *")).every((control) => {
        const box = control.getBoundingClientRect();
        return box.left >= bounds.left && box.right <= bounds.right;
      });
    });
    if (!headerFits) throw new Error(`${viewport.name}: entry header controls are clipped.`);

    const screenshot = join(outputDir, `${viewport.name}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    if (consoleErrors.length) {
      throw new Error(`${viewport.name}: console errors: ${consoleErrors.join(" | ")}`);
    }
    results.push({ viewport: `${viewport.width}x${viewport.height}`, screenshot });
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));

function makeEntry(id, title, groupIds) {
  const values = { DisplayName: title };
  return {
    id,
    templateId: "tile",
    title,
    values,
    groupIds,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    translations: { zh: { title, values } },
  };
}
