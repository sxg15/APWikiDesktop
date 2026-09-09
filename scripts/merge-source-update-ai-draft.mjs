import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const runPath = resolve(process.argv[2] || "");
const draftPath = resolve(process.argv[3] || "");
if (!existsSync(runPath) || !existsSync(draftPath)) {
  throw new Error(
    "Usage: node scripts/merge-source-update-ai-draft.mjs <run.json> <ai-draft.json>",
  );
}

const run = readJson(runPath);
const draft = readJson(draftPath);
if (run.schemaVersion !== 1 || !Array.isArray(run.proposals)) {
  throw new Error("Unsupported source-update run.");
}
if (!Array.isArray(draft.proposals)) {
  throw new Error("AI draft must contain a proposal array.");
}

const draftById = new Map();
for (const proposal of draft.proposals) {
  if (!proposal.id || draftById.has(proposal.id)) {
    throw new Error(`Duplicate or missing AI draft proposal id: ${proposal.id}`);
  }
  draftById.set(proposal.id, proposal);
}

let merged = 0;
run.proposals = run.proposals.map((proposal) => {
  const patch = draftById.get(proposal.id);
  if (!patch) return proposal;
  if (proposal.status !== "pending") {
    throw new Error(`Cannot replace a resolved proposal: ${proposal.id}`);
  }
  const proposedEntry = mergeProposedEntry(proposal.currentEntry, patch.proposedEntry);
  if (!["removed", "moved"].includes(proposal.changeType) && !proposedEntry) {
    throw new Error(`AI draft has no proposedEntry: ${proposal.id}`);
  }
  if (proposedEntry) {
    if (!proposedEntry.id || !proposedEntry.templateId) {
      throw new Error(`AI draft entry identity is incomplete: ${proposal.id}`);
    }
    if (
      proposal.currentEntry &&
      (proposal.currentEntry.id !== proposedEntry.id ||
        proposal.currentEntry.templateId !== proposedEntry.templateId)
    ) {
      throw new Error(`AI draft changed stable entry identity: ${proposal.id}`);
    }
  }
  merged += 1;
  return {
    ...proposal,
    aiStatus: "ready",
    confidence: patch.confidence || "medium",
    summary: String(patch.summary || proposal.summary),
    changedFields: Array.isArray(patch.changedFields) ? patch.changedFields : [],
    proposedEntry,
  };
});

for (const id of draftById.keys()) {
  if (!run.proposals.some((proposal) => proposal.id === id)) {
    throw new Error(`AI draft references an unknown proposal: ${id}`);
  }
}

writeFileSync(runPath, `${JSON.stringify(run, null, 2)}\n`, "utf8");
console.log(`Merged ${merged} AI proposals into ${runPath}`);

function mergeProposedEntry(currentEntry, proposedEntry) {
  if (!currentEntry || !proposedEntry) return proposedEntry;
  const translations = { ...(currentEntry.translations || {}) };
  for (const [language, payload] of Object.entries(proposedEntry.translations || {})) {
    const currentPayload = translations[language] || {};
    translations[language] = {
      ...currentPayload,
      ...payload,
      values: {
        ...(currentPayload.values || {}),
        ...(payload.values || {}),
      },
    };
  }
  return {
    ...currentEntry,
    ...proposedEntry,
    values: {
      ...(currentEntry.values || {}),
      ...(proposedEntry.values || {}),
    },
    translations,
  };
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Invalid JSON in ${dirname(path)}: ${error}`);
  }
}
