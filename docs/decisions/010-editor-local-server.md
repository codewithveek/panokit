# 010 · The editor is a local server, not a File System Access page

- **Status:** accepted
- **Context:** the PRD says the editor "opens a tour folder with the File System Access API,
  or with drag-and-drop plus a download in other browsers". It also asks that an editor can
  build the Harbor Light tour from photos and that the output passes `validate`.

## Decision

`npx @panokit/editor [folder]` starts a small server on `127.0.0.1` that serves the app and
the folder, and the app talks to it:

- **Every browser works the same**, Firefox and Safari included, with no download step.
- **Tiles work in the editor.** Multires tiles are plain files under the folder; with File
  System Access they would need a service worker to map every tile URL to a file handle.
- **Photos become scenes.** Tiling needs `sharp` (Node); the server runs `@panokit/cli`.
- **`validate` is the CLI's own**, including the check that every file exists, and runs
  before anything is written. Writes go through a temporary file.
- **Nothing leaves the computer.** The server listens on 127.0.0.1, refuses other host
  names (DNS rebinding), and changes files only for requests that carry a token found only
  in its own page.

## Consequences

The editor needs Node 20+, like the CLI. A pure in-browser mode with File System Access can
be added later on the same app if hotels need it.
