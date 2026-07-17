# AP Wiki

AP Wiki is a first-pass Tauri desktop prototype for maintaining structured game knowledge.

## Commands

- `npm install`
- `npm run tauri:dev`
- `npm run build`
- `npm run server:dev`
- `npm run server:build`
- `npm run publish`
- `npm run publish:server`

Portable output is written to `Publish/APWikiDesktop.exe`.
Server green output is written to `Publish/Server/APWikiServer.exe`.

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
