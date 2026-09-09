import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const path = resolve(process.argv[2] || "");
if (!path || !existsSync(path)) {
  throw new Error("Usage: node scripts/validate-source-update-run.mjs <run.json>");
}

const run = JSON.parse(readFileSync(path, "utf8"));
if (run.schemaVersion !== 1) throw new Error("Unsupported source-update schema.");
if (!/^[A-Za-z0-9_-]+$/.test(run.id || "")) throw new Error("Invalid run id.");
if (!Array.isArray(run.proposals)) throw new Error("Run proposals must be an array.");

const ids = new Set();
for (const proposal of run.proposals) {
  if (!proposal.id || ids.has(proposal.id)) throw new Error(`Duplicate proposal id: ${proposal.id}`);
  ids.add(proposal.id);
  if (!proposal.sourcePath) throw new Error(`Missing sourcePath: ${proposal.id}`);
  if (!proposal.status) throw new Error(`Missing status: ${proposal.id}`);
  if (proposal.aiStatus === "ready") {
    if (!["removed", "moved"].includes(proposal.changeType) && !proposal.proposedEntry) {
      throw new Error(`Ready proposal has no proposedEntry: ${proposal.id}`);
    }
    if (proposal.proposedEntry) {
      if (!proposal.proposedEntry.id || !proposal.proposedEntry.templateId) {
        throw new Error(`Proposed entry identity is incomplete: ${proposal.id}`);
      }
      if (
        proposal.currentEntry &&
        (proposal.proposedEntry.id !== proposal.currentEntry.id ||
          proposal.proposedEntry.templateId !== proposal.currentEntry.templateId)
      ) {
        throw new Error(`Proposed entry changed stable identity: ${proposal.id}`);
      }
      if (
        proposal.currentEntry &&
        proposal.proposedEntry.createdAt !== proposal.currentEntry.createdAt
      ) {
        throw new Error(`Proposed entry changed createdAt: ${proposal.id}`);
      }
      for (const language of Object.keys(proposal.currentEntry?.translations || {})) {
        if (!proposal.proposedEntry.translations?.[language]) {
          throw new Error(`Proposed entry dropped ${language} translation: ${proposal.id}`);
        }
      }
    }
  }
}

console.log(`Validated ${run.proposals.length} source-update proposals in ${path}`);
