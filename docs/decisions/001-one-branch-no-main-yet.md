# 001 · One working branch, no `main` yet

- **Status:** accepted, to revisit at release
- **Context:** the repository was empty when work began. The working branch
  (`claude/charming-edison-9sr9sr`) became the default branch, and there is no `main` to open
  a pull request against.

## Decision

All milestones are committed on the working branch, one commit or more per milestone. A
`main` branch is created only with the owner's permission; after that, work goes through
pull requests. `.changeset/config.json` already names `main` as the base branch.

## Consequences

No pull request exists yet, so CI has not run on GitHub. Every gate was run locally on
Chromium; WebKit and Firefox run in CI only.
