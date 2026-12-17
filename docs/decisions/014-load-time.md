# 014 · Load time on Slow 4G

- **Status:** accepted for the preview; open for the sharp view (needs a real device)
- **Context:** the PRD's targets, measured with Chrome's "Slow 4G" preset (562.5 ms
  latency, 1.44 Mbit/s) and a 4× CPU slowdown: the preview shows ≤ 300 ms after `tour.json`
  loads, and the first view is sharp ≤ 2.5 s from page load.

## What we measured

`e2e/perf.spec.ts` loads the Harbor Light lobby (multires, 512 px WebP tiles) on a Moto G4
screen with that throttling, from a page that preloads its modules as a bundler does:

| Step                               | Time       |
| ---------------------------------- | ---------- |
| Page, then modules (2 round trips) | ≈ 1.3 s    |
| `tour.json` arrives                | ≈ 1.9 s    |
| Preview on screen                  | + ≈ 130 ms |
| First 6 visible tiles requested    | + ≈ 0 ms   |
| Sharp (`sceneload`), software GL   | ≈ 4.9 s    |

The test checks the first two PRD-relevant facts it can measure in CI: the preview time,
and that the visible tiles are requested at once, six in parallel, before anything else.

Three changes came out of this:

- The tile loader kept only 3 requests in flight on 2G/3G. Tiles are 1–9 kB, so on a
  562 ms link latency sets the pace, not bandwidth: it now keeps 6, like the browser.
- With a preview on screen, level 0 no longer goes first; it loads after the visible tiles.
- The demo's first scene has an inline preview (`panokit tile --inline-preview`), so it
  shows without another round trip.

## Why the sharp time is reported, not checked

CI has no GPU: Chromium draws WebGL with SwiftShader on the CPU. There one frame at a phone's
720 × 1280 pixels costs about 350 ms (90 ms at a quarter of the pixels), and it blocks the
main thread, so the measured "sharp" time is mostly software rasterising. A phone GPU draws
the same frame in a few milliseconds.

The network alone sets a floor: page → modules → `tour.json` → tiles is four round trips,
about 2.5 s at 562.5 ms each before any bytes. The portrait first view needs 8 tiles at
level 1; over HTTP/1.1 (6 connections per host) that is two rounds of tiles, about 3.1 s.

## Decision

- Keep the preview and request-order checks in CI. The sharp time is written to the test's
  annotations.
- The 2.5 s target is reachable with what a production site does anyway, and the docs say
  so: serve tiles over HTTP/2 or HTTP/3 (all visible tiles in one round trip), and preload
  `tour.json` with `<link rel="preload" href="tour.json" as="fetch" crossorigin>` so it
  loads beside the modules (one round trip fewer).
- **To do before v1.0:** measure the sharp view on a mid-range Android phone (or Chrome with
  a GPU) with the same throttling, using the page the test writes to `test-results/`.
