# 013 · The PRD's open questions: what the code assumes until they are answered

- **Status:** open — each needs the product owner
- **Context:** the PRD lists five open decisions. None blocked a milestone, but each shapes
  something already built. This records what the code does now, so the answer is a small
  change.

## Name and licence

The packages are called `panokit`, `@panokit/cli` and `@panokit/editor`. Each
`package.json` says `"license": "MIT"` as a placeholder, and there is **no `LICENSE` file**.
Before the first `npm publish`, decide the licence: add the `LICENSE` text to the repository
and to each published package (MIT), or set `"license": "UNLICENSED"` and `"private"` rules
for a closed licence. Check that the names are free on npm.

## Booking system

`panokit/availability` talks to the hotel's system through one small contract:
`GET {endpoint}?roomTypes=…&checkIn=…&checkOut=…`, or a `fetchAvailability` function
(see the API reference). The mock in `apps/demo/server/routes.mjs` shows the answer format.
The server adapter for the real booking engine or PMS is not written: it maps that system's
API to this contract and stays on the hotel's server, so no keys reach the browser.

## Browser floor

The code supports iOS Safari 15+: images decode with `createImageBitmap`, with an `<img>`
and `decode()` fallback where `createImageBitmap` cannot decode a format. If iOS 16.4+ is
enough, remove that fallback in `src/core/sources/image-loader.ts` (about 0.1 kB).

## Photos

`panokit tile` picks the face size from the photo (width ÷ π, as a power of 2, at most
8,192 px) with 512 px tiles, which suits 6K–12K stitched panoramas. The editor adds a scene
from one photo and can tile it. Revisit `--max-face` and `--tile` once the camera is chosen.

## Hosting

Tiles are plain files under `{base}/{level}/{face}/{y}_{x}.{ext}`, so any static host or
object store behind a CDN works. Each scene's `version` is a content hash added to tile URLs
as `?v=`, so tiles can be cached for a year (`Cache-Control: public, max-age=31536000,
immutable`) while `tour.json` is cached briefly. Serve over HTTP/2 or HTTP/3 (see
[014](014-load-time.md)). Images from another origin need `Access-Control-Allow-Origin`.
