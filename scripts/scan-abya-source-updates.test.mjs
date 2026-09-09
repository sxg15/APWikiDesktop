import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scanner = join(projectRoot, "scripts", "scan-abya-source-updates.mjs");
const validator = join(projectRoot, "scripts", "validate-source-update-run.mjs");
const merger = join(projectRoot, "scripts", "merge-source-update-ai-draft.mjs");

test("creates a read-only baseline and maps a later FunctionID change", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-source-scan-"));
  const source = join(root, "UnityProject");
  const library = join(root, "Library");
  const asset = join(
    source,
    "Assets",
    "SO",
    "APC",
    "Function",
    "Data",
    "TestFunction.asset",
  );
  const meta = `${asset}.meta`;
  const entryDir = join(library, "entries", "apc-function", "entry-test");
  try {
    writeText(
      asset,
      [
        "%YAML 1.1",
        "MonoBehaviour:",
        "  m_Name: TestFunction",
        "  FunctionID: test_function",
        "  FunctionDescriptionChineseContent: first version",
        "",
      ].join("\n"),
    );
    writeText(meta, "fileFormatVersion: 2\nguid: 11111111111111111111111111111111\n");
    writeText(
      join(dirname(dirname(asset)), "Data.meta"),
      "fileFormatVersion: 2\nguid: 22222222222222222222222222222222\nfolderAsset: yes\n",
    );
    writeJson(join(library, ".apwiki-library.json"), { initialized: true });
    writeJson(join(entryDir, "entry.json"), {
      id: "entry-test",
      templateId: "apc-function",
      groupIds: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    writeJson(join(entryDir, "zh.json"), {
      title: "测试方法",
      values: { ID: "test_function", FunctionDescription: "旧说明" },
    });
    writeJson(join(entryDir, "en.json"), {
      title: "Test function",
      values: { ID: "test_function", FunctionDescription: "English description" },
    });

    const sourceBefore = listFiles(source);
    const baselineResult = runScanner(source, library);
    assert.equal(baselineResult.status, "baseline-created");
    assert.deepEqual(listFiles(source), sourceBefore);

    const baselineRun = readJson(baselineResult.runFile);
    assert.equal(baselineRun.runType, "baseline");
    assert.equal(baselineRun.summary.mappedEntries, 1);
    copyFileSync(
      join(dirname(baselineResult.runFile), "manifest.json"),
      join(library, "source-updates", "baseline.json"),
    );

    writeText(
      asset,
      readFileSync(asset, "utf8").replace("first version", "second version"),
    );
    const changeResult = runScanner(source, library);
    assert.equal(changeResult.status, "changes-found");
    const changeRun = readJson(changeResult.runFile);
    assert.equal(changeRun.proposals.length, 1);
    assert.equal(changeRun.proposals[0].entryId, "entry-test");
    assert.equal(changeRun.proposals[0].currentEntry.title, "测试方法");
    assert.equal(
      changeRun.proposals[0].currentEntry.translations.en.title,
      "Test function",
    );
    assert.equal(changeRun.proposals[0].aiStatus, "needs-review");
    const repeatedResult = runScanner(source, library);
    assert.equal(repeatedResult.status, "review-pending");
    assert.equal(repeatedResult.runFile, changeResult.runFile);
    assert.equal(
      readdirSync(join(library, "source-updates", "runs")).length,
      2,
    );
    const draftPath = join(dirname(changeResult.runFile), "ai-draft.json");
    writeJson(draftPath, {
      proposals: [
        {
          id: changeRun.proposals[0].id,
          confidence: "high",
          summary: "源说明发生变化。",
          changedFields: ["FunctionDescription"],
          proposedEntry: {
            values: {
              FunctionDescription: "新说明",
            },
            id: changeRun.proposals[0].currentEntry.id,
            templateId: changeRun.proposals[0].currentEntry.templateId,
          },
        },
      ],
    });
    execFileSync(process.execPath, [merger, changeResult.runFile, draftPath], {
      cwd: projectRoot,
      stdio: "pipe",
    });
    const mergedRun = readJson(changeResult.runFile);
    assert.equal(mergedRun.proposals[0].aiStatus, "ready");
    assert.equal(
      mergedRun.proposals[0].proposedEntry.values.FunctionDescription,
      "新说明",
    );
    assert.equal(
      mergedRun.proposals[0].proposedEntry.translations.en.values.FunctionDescription,
      "English description",
    );
    execFileSync(process.execPath, [validator, changeResult.runFile], {
      cwd: projectRoot,
      stdio: "pipe",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("limits comparisons to configured template paths and resets the scope baseline", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-source-scope-"));
  const source = join(root, "UnityProject");
  const library = join(root, "Library");
  const asset = join(source, "Assets", "SO", "APC", "Function", "Test.asset");
  const unrelated = join(source, "Assets", "Scripts", "Unrelated.cs");
  try {
    writeText(asset, "MonoBehaviour:\n  m_Name: Test\n  FunctionID: scoped_function\n");
    writeText(unrelated, "public class Unrelated {}\n");
    writeJson(join(library, ".apwiki-library.json"), { initialized: true });
    writeJson(join(library, "source-updates", "config.json"), {
      schemaVersion: 1,
      targets: [
        { templateId: "apc-function", path: "Assets/SO/APC/Function" },
      ],
    });

    const baselineResult = runScanner(source, library);
    assert.equal(baselineResult.status, "baseline-created");
    const baselineRun = readJson(baselineResult.runFile);
    const baselineManifest = readJson(
      join(dirname(baselineResult.runFile), "manifest.json"),
    );
    assert.equal(baselineRun.baselineReason, "initial");
    assert.equal(baselineManifest.files.length, 1);
    assert.equal(baselineManifest.files[0].path, "Assets/SO/APC/Function/Test.asset");
    copyFileSync(
      join(dirname(baselineResult.runFile), "manifest.json"),
      join(library, "source-updates", "baseline.json"),
    );

    writeText(unrelated, "public class Unrelated { public int Value; }\n");
    assert.equal(runScanner(source, library).status, "unchanged");

    writeText(asset, `${readFileSync(asset, "utf8")}  Changed: 1\n`);
    const changeResult = runScanner(source, library);
    assert.equal(changeResult.status, "changes-found");
    assert.equal(readJson(changeResult.runFile).proposals.length, 1);

    writeJson(join(library, "source-updates", "config.json"), {
      schemaVersion: 1,
      targets: [{ templateId: "apc-function", path: "Assets/Scripts" }],
    });
    const scopeResult = runScanner(source, library);
    assert.equal(scopeResult.status, "baseline-created");
    const scopeRun = readJson(scopeResult.runFile);
    assert.equal(scopeRun.baselineReason, "scope-changed");
    assert.equal(scopeRun.proposals.length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ignores Unity metadata and markdown while recognizing a pure tile move", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-source-tile-move-"));
  const source = join(root, "UnityProject");
  const library = join(root, "Library");
  const oldDir = join(source, "Assets", "SO", "Tile", "CustomTile", "OldGroup");
  const newDir = join(source, "Assets", "SO", "Tile", "CustomTile", "NewGroup");
  const oldAsset = join(oldDir, "MovedTile.asset");
  const oldMeta = `${oldAsset}.meta`;
  const entryDir = join(library, "entries", "tile", "tile-moved");
  try {
    writeText(
      oldAsset,
      [
        "%YAML 1.1",
        "MonoBehaviour:",
        "  m_Name: MovedTile",
        "  NameSpace: AbyaPB",
        "  TileName: MovedTile",
        "",
      ].join("\n"),
    );
    writeText(oldMeta, "fileFormatVersion: 2\nguid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n");
    writeText(join(oldDir, "README.md"), "scanner notes\n");
    writeJson(join(library, ".apwiki-library.json"), { initialized: true });
    writeJson(join(library, "source-updates", "config.json"), {
      schemaVersion: 1,
      targets: [{ templateId: "tile", path: "Assets/SO/Tile/CustomTile" }],
    });
    writeJson(join(entryDir, "entry.json"), {
      id: "tile-moved",
      templateId: "tile",
      groupIds: ["World"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    writeJson(join(entryDir, "zh.json"), {
      title: "MovedTile",
      values: { Namespace: "AbyaPB", name: "MovedTile" },
    });

    const baselineResult = runScanner(source, library);
    const baselineManifest = readJson(join(dirname(baselineResult.runFile), "manifest.json"));
    assert.deepEqual(
      baselineManifest.files.map((item) => item.path),
      ["Assets/SO/Tile/CustomTile/OldGroup/MovedTile.asset"],
    );
    copyFileSync(
      join(dirname(baselineResult.runFile), "manifest.json"),
      join(library, "source-updates", "baseline.json"),
    );

    mkdirSync(newDir, { recursive: true });
    const newAsset = join(newDir, "MovedTile.asset");
    renameSync(oldAsset, newAsset);
    renameSync(oldMeta, `${newAsset}.meta`);
    writeText(join(oldDir, "README.md"), "changed scanner notes\n");

    const changeResult = runScanner(source, library);
    const run = readJson(changeResult.runFile);
    assert.equal(run.summary.added, 0);
    assert.equal(run.summary.removed, 0);
    assert.equal(run.summary.moved, 1);
    assert.equal(run.proposals.length, 1);
    assert.equal(run.proposals[0].changeType, "moved");
    assert.equal(run.proposals[0].aiStatus, "ready");
    assert.equal(run.proposals[0].confidence, "high");
    assert.deepEqual(run.proposals[0].changedFields, ["SourcePath"]);
    assert.equal(run.proposals[0].entryId, "tile-moved");
    assert.deepEqual(run.proposals[0].proposedEntry, run.proposals[0].currentEntry);
    execFileSync(process.execPath, [validator, changeResult.runFile], {
      cwd: projectRoot,
      stdio: "pipe",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("maps duplicate tile names only to the entry with the exact AssetPath", () => {
  const root = mkdtempSync(join(tmpdir(), "apwiki-source-tile-duplicate-"));
  const source = join(root, "UnityProject");
  const library = join(root, "Library");
  const exactPath = join(source, "Assets", "SO", "Tile", "CustomTile", "A", "Same.asset");
  const duplicatePath = join(source, "Assets", "SO", "Tile", "CustomTile", "B", "Same.asset");
  const entryDir = join(library, "entries", "tile", "tile-same");
  try {
    for (const asset of [exactPath, duplicatePath]) {
      writeText(asset, [
        "MonoBehaviour:",
        "  m_Name: Same",
        "  NameSpace: AbyaPB",
        "  TileName: Same",
        "",
      ].join("\n"));
    }
    writeJson(join(library, ".apwiki-library.json"), { initialized: true });
    writeJson(join(entryDir, "entry.json"), {
      id: "tile-same",
      templateId: "tile",
      groupIds: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    writeJson(join(entryDir, "zh.json"), {
      title: "Same",
      values: {
        Namespace: "AbyaPB",
        name: "Same",
        AssetPath: "Assets/SO/Tile/CustomTile/A/Same.asset",
      },
    });
    const result = runScanner(source, library);
    const manifest = readJson(join(dirname(result.runFile), "manifest.json"));
    const exact = manifest.files.find((item) => item.path.endsWith("A/Same.asset"));
    const duplicate = manifest.files.find((item) => item.path.endsWith("B/Same.asset"));
    assert.deepEqual(exact.entryIds, ["tile-same"]);
    assert.deepEqual(duplicate.entryIds, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function runScanner(source, library) {
  const output = execFileSync(
    process.execPath,
    [scanner, "--source", source, "--library", library],
    { cwd: projectRoot, encoding: "utf8" },
  );
  return JSON.parse(output);
}

function writeText(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value, "utf8");
}

function writeJson(path, value) {
  writeText(path, `${JSON.stringify(value, null, 2)}\n`);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function listFiles(root) {
  const result = [];
  function walk(folder) {
    for (const item of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) walk(path);
      else result.push(path.slice(root.length + 1).replace(/\\/g, "/"));
    }
  }
  walk(root);
  return result.sort();
}
