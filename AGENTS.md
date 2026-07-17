# APWikiDesktop Agent Guide

## Scope

Apply these instructions to the entire repository.

AP Wiki is a Windows-first Tauri desktop application for maintaining structured,
multilingual game knowledge. It also includes a standalone collaboration server
and project-specific import pipelines for the ABYA Unity project.

## Repository Map

- `src/`: React 19 and TypeScript UI. `App.tsx` owns most application state and
  workflows; `api.ts` abstracts browser preview, Tauri local storage, and remote
  server access.
- `src-tauri/`: Tauri 2 host and filesystem persistence. This is the source of
  truth for the on-disk local-library layout and asset path validation.
- `src-server/`: Axum and SQLite collaboration server with authentication,
  versioned changes, optimistic conflict handling, and file uploads.
- `scripts/`: Windows publishing and ABYA-to-AP-Wiki synchronization tools.
- `scripts/data/`: Reviewed semantic catalogs consumed by APC synchronization.
- `Publish/`: Checked-in portable binaries and runtime files. Treat these as
  generated release artifacts.

## Core Data Invariants

- Keep shared TypeScript contracts in `src/types.ts`. Update every local,
  browser-preview, and remote consumer when changing a persisted contract.
- Preserve all three access paths implemented by `src/api.ts`: browser preview,
  Tauri local libraries, and remote libraries. Do not make a feature work in only
  the currently tested mode without explicitly documenting the limitation.
- A local template is stored under `templates/<template-id>/`: shared fields in
  `template.json` and localized payloads in `<language>.json`.
- A local entry is stored under `entries/<template-id>/<entry-id>/`: shared fields
  in `entry.json`, localized payloads in `<language>.json`, and media below
  `assets/`.
- Keep library asset references relative to the library root. Preserve the path
  traversal checks in the Tauri host and server.
- Treat `zh` as the default persisted language and preserve supported-language
  normalization when adding or merging translations.
- Preserve `syncVersion` semantics. Remote writes use optimistic versions;
  offline writes are queued, and conflicts must go through the existing conflict
  resolution flow rather than silently overwriting server state.
- Deleting a template must continue to remove its entries in local, preview, and
  remote modes.

## Implementation Guidance

- Follow the existing UI language, interaction patterns, and Lucide icon usage.
- Keep changes to `src/App.tsx` and `src/styles.css` narrowly scoped. They are
  large files, so do not combine feature work with unrelated restructuring.
- Put reusable domain logic in the existing focused modules when one owns the
  behavior (`groups.ts`, `localization.ts`, `markdown.ts`, `richImage*.ts`,
  `exportDocuments.ts`, or `options.ts`). Add a new module only when it creates a
  clear ownership boundary.
- Keep browser-preview fallbacks functional; they are useful for frontend
  development even when the final feature depends on Tauri.
- When changing a Tauri command, update its TypeScript invocation and Rust
  handler registration together.
- When changing remote sync payloads or endpoints, update `src/api.ts`,
  `src-server/src/main.rs`, and shared TypeScript types as one contract change.
- Preserve existing user data and migrations. Do not rewrite a library layout or
  discard legacy read support unless the task explicitly includes migration.

## ABYA Synchronization Safety

The synchronization scripts operate on external Unity and AP Wiki directories.
Defaults such as `F:\Unity\Projects\AbyaPB` and `D:\ABYA Wiki` are machine-specific;
prefer and verify `ABYA_UNITY_PROJECT`, `APWIKI_LIBRARY_DIR`, `UNITY_EXE`, and other
documented environment overrides before running a script.

- Do not run an ABYA synchronization or enrichment command unless the user asks
  for that external-data operation.
- `sync:abya-apc-functions` and `sync:abya-apc-nested-variables` are analysis-only
  by default. Review the generated `review.md` before using `--apply`.
- Treat `--write-semantics` as a catalog regeneration operation. It overwrites a
  reviewed semantic catalog; use it only when the task explicitly includes
  updating that catalog, then inspect the diff before any apply step.
- `sync:abya-tiles` removes and rebuilds `entries/tile`. Verify the resolved
  library directory and ensure recoverable source data or a backup exists before
  running it.
- Run `enrich:abya-tile-zh --dry-run` and review its report before the writing
  form. The writing form creates a backup, but that does not replace preflight
  path validation.
- Do not edit generated knowledge entries by hand to hide a synchronization
  defect. Fix the parser, semantic catalog, or source mapping and regenerate.

## Verification

Run checks in proportion to the changed layer:

- Frontend and shared TypeScript: `npm run build`
- Tauri persistence or commands:
  `cargo test --manifest-path src-tauri/Cargo.toml`
- Collaboration server:
  `cargo test --manifest-path src-server/Cargo.toml`
- User-facing desktop workflows: run `npm run tauri:dev` and exercise the changed
  local or remote path. Use `npm run dev` only when browser-preview coverage is
  sufficient for the task.
- Synchronization changes: run the non-writing analysis mode first, inspect the
  generated report and counts, and only then run a requested apply step.

There is currently no repository-wide lint command and no frontend test suite.
Do not claim those checks were run. Add focused tests when changing parsing,
persistence, conflict resolution, or other behavior with meaningful regression
risk.

## Publishing and Generated Files

- `npm run publish` and `npm run publish:server` rebuild checked-in binaries under
  `Publish/`. Run them only when the user explicitly requests release artifacts.
- Do not update `Publish.zip`, executable files, generated Tauri schemas, or lock
  files as incidental side effects of unrelated work.
- Before finishing, inspect `git status` and keep generated output out of the
  change unless it is required by the task.
