# 011 · Visual baselines

- **Status:** baselines committed; a full review by a person is still to do
- **Context:** the PRD's visual tests compare screenshots (Chromium with SwiftShader) within
  0.5% of pixels. The specs are in `e2e/visual/`; their baselines are in
  `e2e/__screenshots__/`.

## Decision

Baselines are recorded on purpose, by a person, not silently by a test run:

```sh
pnpm build && pnpm exec playwright test --trace off --project=visual --update-snapshots
```

The 18 current baselines were recorded with that command on 2026-12-16, after the user
approved it. Three were looked at before committing (`cube-seam`, `equirect-zenith`,
`partial-wide`): they show the labelled fixture faces with grid lines straight across face
edges, and no gaps or black slivers. The "UP" label at the zenith is soft, as expected for
an equirect image at the pole. The other 15 have not been looked at yet.

## Consequences

- CI's visual job now runs on every pull request and fails on a difference over 0.5%.
- Before v1.0, a person looks at every PNG. If one is wrong, fix the renderer and record
  again; never update a baseline only to make a failing test pass.
