# AP Wiki

AP Wiki is a first-pass Tauri desktop prototype for maintaining structured game knowledge.

## Commands

- `npm install`
- `npm run tauri:dev`
- `npm run build`
- `npm run test:navigation-links`
- `npm run server:dev`
- `npm run server:build`
- `npm run publish`
- `npm run publish:server`

Portable output is written to `Publish/APWikiDesktop.exe`.
Server green output is written to `Publish/Server/APWikiServer.exe`.

## Navigation links

Open **Links** in the desktop toolbar to maintain automatic internal-link
rules. Rules are stored with the local library in
`<library>/navigation/links.json`; entry values and Markdown exports remain
unchanged. Each rule maps language-specific aliases to a stable template ID
and entry ID, with an optional source-template scope.

The preview links only the first eligible occurrence, prefers longer aliases,
skips code and existing links, and ignores self-links, missing targets, and
conflicting aliases. Clicking a link opens the target entry. Use the back arrow
in the preview toolbar to return to the source entry.

## Local ABYA source updates

The source-update workflow reads the Unity project without writing to it and
stores review runs under `<library>/source-updates`. It does not update formal
Wiki entries until a user applies an individual proposal in the desktop UI.

```powershell
$env:ABYA_UNITY_PROJECT = 'F:\UnityProject\AbyaPB'
$env:APWIKI_LIBRARY_DIR = 'F:\AbyaWikiDB'
npm.cmd run scan:abya-updates
```

The first scan creates a pending baseline. Open the local library in AP Wiki,
choose **Source updates**, review the inventory, and confirm that baseline.
Use **Scan scope** in the same dialog to set one Unity source path for each
knowledge template. Once saved, later scans compare only files below non-empty
target paths. Changing the scope creates a new pending baseline instead of
reporting files from the old scope as removed.
Use **Abandon all records** to close a review without advancing its baseline;
the same changes will return on the next scan. Use **Ignore all records** to
advance the baseline while ignoring every pending proposal, so those changes
do not return.
Later scans create editable proposals for changed APC functions, nested
variables, tiles, and their tracked dependencies. AI-generated drafts can be
merged and checked before opening the review UI:

```powershell
npm.cmd run merge:abya-ai-draft -- '<run.json>' '<ai-draft.json>'
npm.cmd run validate:abya-update -- '<run.json>'
```

Applying a proposal checks that the entry has not changed since the scan, then
writes through the existing local Tauri persistence path. The collaboration
server is not part of this workflow.

## AI proposal reviews

Open **AI proposals** in the desktop toolbar to import a schema-version-1 JSON
proposal package. The review dialog separates template, entry, and navigation
changes, shows the current and proposed JSON side by side, and supports
per-item apply/ignore actions or dependency-ordered batch application.

Imported review state is retained per local library. Applying checks that the
target has not changed since import, preserves stable entry identity, and
blocks navigation rules until their target entries exist. Desktop batch apply
creates a local safety backup before writing the template, entries, and
navigation table.
