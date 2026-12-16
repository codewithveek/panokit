# Plain HTML example

A three-scene tour with one tag and no build step: [`index.html`](index.html) loads
`<pano-tour>` from jsDelivr and points it at [`../tour/tour.json`](../tour/tour.json).

## Make your own in 15 minutes

1. Copy `index.html` and `../tour/tour.json` into your site.
2. Put your 360° photos next to `tour.json` and change each scene's `source.url`. A 2:1
   equirectangular JPEG from any 360° camera works. For a small preview that shows at once, run
   `npx @panokit/cli preview photo.jpg` and set `source.preview` to the file it writes.
3. Place hotspots with the editor, `npx @panokit/editor your-tour-folder`: click the panorama
   where a hotspot goes and save. Or type each hotspot's `yaw` and `pitch` in degrees.
4. Check the tour: `npx @panokit/cli validate tour.json`.

The element loads tours from the page's own origin only. Add `allow-cross-origin` to load one
from another origin.

## Run it from this repository

```sh
pnpm install && pnpm build && pnpm fixtures
pnpm demo
```

Then open <http://localhost:4173/examples/plain-html/>. Until `panokit` is on npm, the CDN URL
has nothing to serve: change the script to `/packages/panokit/dist/element.js` to use your
local build. The browser test (`e2e/examples.spec.ts`) serves the local build in place of the
CDN.
