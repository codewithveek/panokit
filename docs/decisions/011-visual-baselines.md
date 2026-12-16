# 011 · Visual baselines are not committed yet

- **Status:** open
- **Context:** the PRD's visual tests compare screenshots (Chromium with SwiftShader) within
  0.5% of pixels. The specs are in `e2e/visual/`; their baselines go in
  `e2e/__screenshots__/`.

## Decision

Baselines are recorded once by a person who has looked at the rendered images, not
generated silently by a test run:

```sh
pnpm build && pnpm exec playwright test --trace off --project=visual --update-snapshots
```

Review the PNG files, then commit them. Until then the `visual` project has nothing to
compare against.
