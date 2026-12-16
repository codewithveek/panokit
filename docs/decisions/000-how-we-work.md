# 000 · How we work

- **Status:** accepted
- **Context:** the PRD's "How to work" section.

## Decision

- One milestone at a time, in order (M0 to M8). A milestone is done when its checklist items
  have tests that pass.
- Tests first for view maths, the tile scheduler and the tour checks.
- Run `pnpm size` after every change to the core.
- `packages/panokit` has no runtime dependencies.
- A change to the public API or to the tour format updates `schema/tour.schema.json`, the
  docs and a changeset (`pnpm changeset`).
- A decision that the PRD leaves open goes in this folder as `NNN-title.md`: context,
  decision, consequences.
- Code style: strict TypeScript without `any`, kebab-case file names, an options object for
  three or more parameters, no classes in hot paths, no allocations per frame, and
  development checks behind `__DEV__`.
