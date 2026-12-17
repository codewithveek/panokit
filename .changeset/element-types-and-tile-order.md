---
'panokit': minor
---

`panokit/element` exports the `PanoTourAttributes` and `PanoTourEvent` types, for typing
`<pano-tour>` in JSX. `panokit/multires` keeps six tile requests in flight on slow
networks too, and when a preview is on screen it loads the visible tiles before level 0, so
the first view gets sharp sooner on high-latency connections.

Base64 `data:` images, such as the inline previews `panokit tile --inline-preview` writes,
are decoded without `fetch`, so they load under a Content Security Policy whose
`connect-src` does not list `data:`.
