import { readFileSync, mkdirSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { chromium } from "playwright";

const baseUrl = process.env.APWIKI_VISUAL_URL || "http://127.0.0.1:4178";
const proposalRoot =
  process.env.APWIKI_STATE_MACHINE_PROPOSAL ||
  "F:\\AbyaWikiDB\\exports\\actor-entity-state-machine-visualization-20260722";
const outputDir = join(proposalRoot, "visual-qa");
const libraryRoot = "F:\\AbyaWikiDB";
const proposal = JSON.parse(readFileSync(join(proposalRoot, "proposal.json"), "utf8"));
const templateCore = JSON.parse(
  readFileSync("F:\\AbyaWikiDB\\templates\\actor-entity\\template.json", "utf8"),
);
const hitterProposal = proposal.entryProposals.find(
  (item) => item.zh?.title === "击球手",
);
if (!hitterProposal) throw new Error("Hitter proposal was not found.");
const manifest = new Map((proposal.assets ?? []).map((asset) => [asset.targetPath, asset]));
const stateMachine = structuredClone(hitterProposal.zh.values.StateMachine);
const expectedComparisons = countComparisons(stateMachine);
for (const state of stateMachine.states) {
  for (const clip of state.animations) {
    for (const frame of clip.frames) {
      const asset = manifest.get(frame.assetPath);
      const path = asset
        ? join(proposalRoot, asset.sourcePath)
        : join(libraryRoot, frame.assetPath);
      const bytes = readFileSync(path);
      frame.assetPath = `data:image/png;base64,${bytes.toString("base64")}`;
    }
  }
}

const templateZh = proposal.templateProposal.zh;
const template = {
  ...templateCore,
  ...templateZh,
  translations: { zh: templateZh },
};
const entryZh = {
  ...hitterProposal.zh,
  values: { ...hitterProposal.zh.values, StateMachine: stateMachine },
};
const entry = {
  ...hitterProposal.entry,
  ...entryZh,
  updatedBy: "Visual QA",
  translations: { zh: entryZh },
};
const libraryDir = "state-machine-visual-qa";
const browserState = {
  templates: [template],
  entries: [entry],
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
const executablePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const browser = await chromium.launch({ executablePath, headless: true });
const results = [];
try {
  for (const viewport of [
    { width: 1440, height: 900, name: "desktop" },
    { width: 980, height: 720, name: "minimum" },
  ]) {
    const context = await browser.newContext({
      deviceScaleFactor: 1,
      viewport: { width: viewport.width, height: viewport.height },
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (error) => consoleErrors.push(String(error)));
    await page.addInitScript(
      ({ settingsValue, stateValue, stateKey }) => {
        localStorage.setItem("ap-wiki.settings", JSON.stringify(settingsValue));
        localStorage.setItem(stateKey, JSON.stringify(stateValue));
      },
      {
        settingsValue: settings,
        stateValue: browserState,
        stateKey: `ap-wiki.library.${libraryDir}`,
      },
    );
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    const previewSelection = await page.locator(".markdown-preview h1").evaluate((heading) => {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(heading);
      selection?.removeAllRanges();
      selection?.addRange(range);
      return {
        text: selection?.toString() ?? "",
        userSelect: getComputedStyle(heading).userSelect,
      };
    });
    if (!previewSelection.text.trim() || previewSelection.userSelect !== "text") {
      throw new Error(
        `${viewport.name}: Markdown preview text cannot be selected (${JSON.stringify(previewSelection)}).`,
      );
    }
    const machine = page.locator(".state-machine-view");
    await machine.waitFor({ state: "visible", timeout: 20_000 });
    const canvas = machine.locator(".state-machine-canvas");
    const nodes = machine.locator(".state-machine-node.kind-state");
    const edges = machine.locator(".state-machine-edge-hit");
    if ((await nodes.count()) !== 9) {
      throw new Error(`${viewport.name}: expected 9 state nodes, got ${await nodes.count()}`);
    }
    if ((await edges.count()) !== 20) {
      throw new Error(`${viewport.name}: expected 20 edges, got ${await edges.count()}`);
    }
    if (expectedComparisons > 0) {
      const countLabel = await machine.locator(".state-machine-comparison-count").innerText();
      if (!countLabel.includes(String(expectedComparisons))) {
        throw new Error(
          `${viewport.name}: expected ${expectedComparisons} design comparisons, got ${countLabel}.`,
        );
      }
      if ((await machine.locator(".state-machine-comparison").count()) < 3) {
        throw new Error(`${viewport.name}: inline design comparisons are not visible.`);
      }
    }
    const canvasBox = await canvas.boundingBox();
    if (!canvasBox || canvasBox.width < 420 || canvasBox.height < 240) {
      throw new Error(`${viewport.name}: state canvas is blank or incorrectly sized.`);
    }
    await machine.scrollIntoViewIfNeeded();
    await machine.screenshot({
      path: join(outputDir, `${viewport.name}-initial.png`),
    });
    const chaseNode = machine.locator('.state-machine-node[title="追击"]');
    await chaseNode.evaluate((node) => {
      const scroll = node.closest(".state-machine-canvas-scroll");
      if (scroll instanceof HTMLElement) {
        scroll.scrollLeft = Math.max(0, node.offsetLeft - 40);
      }
    });
    await chaseNode.click();
    await page.locator(".state-animation-stage img").waitFor({ state: "visible" });
    await page.waitForTimeout(220);
    if (
      expectedComparisons > 0 &&
      (await machine.locator(".state-machine-comparison.comparison-mismatch").count()) < 2
    ) {
      throw new Error(`${viewport.name}: Chase differences are not shown at their parameters.`);
    }
    const stateScreenshot = join(outputDir, `${viewport.name}-state.png`);
    await machine.screenshot({ path: stateScreenshot });
    await machine.locator(".state-machine-canvas-scroll").evaluate((scroll) => {
      scroll.scrollLeft = 0;
    });
    const defaultEdge = machine.locator(".state-machine-edge.type-default").first();
    const edgeBox = await defaultEdge.boundingBox();
    if (!edgeBox) throw new Error(`${viewport.name}: default edge is not visible.`);
    await page.mouse.click(edgeBox.x + edgeBox.width / 2, edgeBox.y + edgeBox.height / 2);
    await page.locator(".state-machine-transition-detail").waitFor({ state: "visible" });
    if (!(await defaultEdge.getAttribute("class"))?.includes("selected")) {
      const selectedLabel = await machine
        .locator(".state-machine-edge.selected")
        .getAttribute("aria-label")
        .catch(() => "none");
      throw new Error(
        `${viewport.name}: default edge did not become selected; selected=${selectedLabel}.`,
      );
    }
    const edgeScreenshot = join(outputDir, `${viewport.name}-transition.png`);
    await machine.screenshot({ path: edgeScreenshot });
    const overlaps = await page.evaluate(() => {
      const controls = Array.from(
        document.querySelectorAll(".state-animation-controls button, .state-machine-toolbar button"),
      );
      let count = 0;
      for (let leftIndex = 0; leftIndex < controls.length; leftIndex += 1) {
        const left = controls[leftIndex].getBoundingClientRect();
        for (let rightIndex = leftIndex + 1; rightIndex < controls.length; rightIndex += 1) {
          const right = controls[rightIndex].getBoundingClientRect();
          if (
            left.width > 0 &&
            right.width > 0 &&
            left.left < right.right &&
            left.right > right.left &&
            left.top < right.bottom &&
            left.bottom > right.top
          ) {
            count += 1;
          }
        }
      }
      return count;
    });
    if (overlaps) throw new Error(`${viewport.name}: detected ${overlaps} overlapping controls.`);
    if (consoleErrors.length) {
      throw new Error(`${viewport.name}: console errors: ${consoleErrors.join(" | ")}`);
    }
    results.push({
      viewport: `${viewport.width}x${viewport.height}`,
      nodes: await nodes.count(),
      edges: await edges.count(),
      canvas: canvasBox,
      screenshots: [basename(stateScreenshot), basename(edgeScreenshot)],
    });
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));

function countComparisons(machine) {
  return (
    (machine.comparisons?.length ?? 0) +
    machine.states.reduce(
      (total, state) => total +
        (state.comparisons?.length ?? 0) +
        state.animations.reduce((sum, clip) => sum + (clip.comparisons?.length ?? 0), 0) +
        state.actions.reduce((sum, action) => sum + (action.comparisons?.length ?? 0), 0) +
        state.parameterEffects.reduce((sum, effect) => sum + (effect.comparisons?.length ?? 0), 0),
      0,
    ) +
    machine.transitions.reduce(
      (total, transition) => total + (transition.comparisons?.length ?? 0),
      0,
    )
  );
}
