# 002 · Development and production builds

- **Status:** accepted
- **Context:** the PRD asks for exact error paths in development and a small production
  build that checks only what it needs to stay safe.

## Decision

- Every entry point is built twice. `dist/*.js` is minified with `__DEV__ = false`;
  `dist/dev/*.js` keeps `__DEV__ = true`, readable code and warnings. Bundlers pick the dev
  files through the `development` export condition (Vite does this in `vite dev`).
- The production tour check keeps the safety checks (URL allow-list, types the renderer
  relies on, ids) and drops the friendly messages.
- `debug: true` (yaw and pitch under the pointer, click to copy a hotspot snippet, frames
  per second) exists only in the dev build.
- Internal property names that end in `_` are shortened by the minifier
  (`mangleProps: /^[a-z]\w*_$/`). Public names never end in `_`.
- The CLI and the editor bundle the viewer's tour checks from source with `__DEV__ = true`,
  so `panokit validate` reports every problem with its path.
