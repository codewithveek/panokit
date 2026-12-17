# 006 · Built-in strings and languages

- **Status:** accepted
- **Context:** "All built-in strings come from a table that sites can override. English and
  French are built in." Each module has its own strings, and the core has a size budget.

## Decision

- The core ships English only. `panokit/ui` carries the French table for the core and for
  itself; `availability` and `gyro` carry their own English and French strings.
- Modules add tables with `ctx.addStrings({ en, fr, … })`. The lookup order is: English,
  then the base language (`fr`), then the exact tag (`fr-CA`), then the site's `strings`
  overrides. The core re-labels its own texts when a table arrives.
- Placeholders are `{0}`, `{1}`.

## Consequences

A page in French without `panokit/ui` shows the core's few texts in English. Plain
`<pano-tour>` always loads `ui` unless `ui="none"`.
