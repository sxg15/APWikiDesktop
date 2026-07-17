import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publishDir = join(root, "Publish");
const serverDir = join(publishDir, "Server");
const serverManifest = join(root, "src-server", "Cargo.toml");
const targetDir = join(publishDir, ".server-target");
const outputExe = join(serverDir, "APWikiServer.exe");

function assertInsideRoot(pathToCheck) {
  const normalized = resolve(pathToCheck);
  if (!normalized.startsWith(root)) {
    throw new Error(`Refusing to operate outside project root: ${normalized}`);
  }
}

assertInsideRoot(publishDir);
assertInsideRoot(serverDir);
assertInsideRoot(targetDir);
assertInsideRoot(outputExe);

mkdirSync(serverDir, { recursive: true });
rmSync(targetDir, { recursive: true, force: true });
rmSync(outputExe, { force: true });

const result = spawnSync(
  "cargo",
  ["build", "--release", "--manifest-path", serverManifest],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      CARGO_TARGET_DIR: targetDir,
    },
  },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const builtExe = join(targetDir, "release", "APWikiServer.exe");
if (!existsSync(builtExe) || !statSync(builtExe).isFile()) {
  throw new Error(`Built server was not found: ${builtExe}`);
}

copyFileSync(builtExe, outputExe);
rmSync(targetDir, { recursive: true, force: true });

const configPath = join(serverDir, "config.json");
if (!existsSync(configPath)) {
  writeFileSync(
    configPath,
    JSON.stringify({ host: "0.0.0.0", port: 8080 }, null, 2),
  );
}

for (const folder of ["data", "files", "backups", "logs"]) {
  mkdirSync(join(serverDir, folder), { recursive: true });
}

writeFileSync(
  join(serverDir, "README.txt"),
  [
    "AP Wiki Server green build",
    "",
    "Run APWikiServer.exe directly.",
    "Default address: http://127.0.0.1:8080",
    "Data is saved under data/apwiki.db.",
    "Uploaded files are saved under files/.",
  ].join("\n"),
);

console.log(`Server green build is ready: ${serverDir}`);
