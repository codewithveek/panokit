# Panokit

A small, dependency-free WebGL2 engine for 360° photo tours. It shows equirectangular, cube
and multi-resolution tiled panoramas, places HTML hotspots by yaw and pitch, and moves
between scenes. It is built for hotel tours: room availability, gyroscope look-around and
shareable scene links are optional modules, and a local editor places hotspots for you.

- **One tag:** `<pano-tour src="tour.json">` and nothing else. Modules load only when the tour
  asks for them.
- **Fast on phones:** a small preview shows at once, then tiles load for what is on screen. It
  draws only when something changes.
- **Accessible:** keyboard controls, real buttons for hotspots, a scene description for screen
  readers, reduced motion support. Checked with axe-core.
- **Safe to embed:** no `eval`, works under `script-src 'self'`, text only through
  `textContent`, a URL allow-list, tours from the page's own origin unless allowed, no
  cookies or tracking.
- **Typed:** strict TypeScript, a JSON Schema for `tour.json`, and a dev build that tells you
  the exact path of each mistake.

> **Status: pre-release (0.x).** Not on npm yet. Every feature in the PRD is built and tested,
> but the core and two modules are over their size budgets: see
> [decision 005](docs/decisions/005-size-budgets.md).

## Quick start: a 3-scene tour in 15 minutes

You need three 360° photos (2:1 equirectangular JPEGs, as any 360° camera exports) and a web
server for your page. A working copy of these steps is in
[`examples/plain-html`](examples/plain-html).

**1. Put the photos in a folder** next to your page, such as `tour/lobby.jpg`,
`tour/room.jpg` and `tour/terrace.jpg`.

**2. Make small previews** (optional, but they show at once on slow connections):

```sh
npx @panokit/cli preview tour/lobby.jpg     # writes tour/lobby-preview.jpg
npx @panokit/cli preview tour/room.jpg
npx @panokit/cli preview tour/terrace.jpg
```

**3. Write `tour/tour.json`.** Angles are degrees: yaw 0 is the centre of the photo and grows
to the right; positive pitch looks up.

```json
{
  "$schema": "https://cdn.jsdelivr.net/npm/panokit@0/schema/tour.schema.json",
  "version": 1,
  "title": "Harbor Light Hotel",
  "firstScene": "lobby",
  "scenes": {
    "lobby": {
      "title": "Lobby",
      "source": { "type": "equirect", "url": "lobby.jpg", "preview": "lobby-preview.jpg" },
      "hotspots": [
        {
          "id": "to-room",
          "type": "scene",
          "yaw": 63,
          "pitch": -1,
          "label": "Deluxe king room",
          "scene": "room"
        },
        {
          "id": "to-terrace",
          "type": "scene",
          "yaw": -2,
          "pitch": -1,
          "label": "Terrace",
          "scene": "terrace"
        },
        {
          "id": "desk",
          "type": "info",
          "yaw": -104,
          "pitch": -3,
          "label": "Front desk",
          "text": "Open day and night."
        }
      ]
    },
    "room": {
      "title": "Deluxe king room",
      "source": { "type": "equirect", "url": "room.jpg", "preview": "room-preview.jpg" },
      "hotspots": [
        {
          "id": "back",
          "type": "scene",
          "yaw": -140,
          "pitch": 0,
          "label": "Lobby",
          "scene": "lobby"
        }
      ]
    },
    "terrace": {
      "title": "Terrace",
      "source": { "type": "equirect", "url": "terrace.jpg", "preview": "terrace-preview.jpg" },
      "hotspots": [
        {
          "id": "back",
          "type": "scene",
          "yaw": 180,
          "pitch": -3,
          "label": "Lobby",
          "scene": "lobby"
        }
      ]
    }
  }
}
```

Not sure of a hotspot's yaw and pitch? Run `npx @panokit/editor tour`, click where it goes,
and save. The editor writes `tour.json` for you.

**4. Add the tag to your page:**

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/panokit@0/dist/element.js"></script>
<pano-tour src="tour/tour.json" style="display: block; height: 70vh"></pano-tour>
```

**5. Check the tour:** `npx @panokit/cli validate tour/tour.json` checks the format and that
every file exists.

That's it. For large photos (wider than about 8,000 px), make tiles so phones load only what
they show:

```sh
npx @panokit/cli tile tour/lobby.jpg --out tour/tiles/lobby --tour tour/tour.json
```

This writes the tiles and points the `lobby` scene at them, keeping its hotspots.
`<pano-tour>` loads the tile module by itself.

## Embed with JavaScript

```ts
import { createViewer } from 'panokit';
import { multires } from 'panokit/multires';
import { ui } from 'panokit/ui';
import { availability } from 'panokit/availability';

const viewer = createViewer(document.querySelector('#tour')!, {
  tour: '/tours/harbor-light/tour.json',
  modules: [multires(), ui()],
  plugins: [availability({ endpoint: '/api/availability', timeZone: 'Africa/Lagos' })],
});

viewer.on('scenechange', ({ from, to }) => console.log(`${from} → ${to}`));
```

Modules are passed in explicitly, so bundlers drop what you do not import. Importing
`panokit` never touches `window` or `document`, so it is safe during server rendering. See
the [API reference](packages/panokit/README.md).

Examples: [plain HTML](examples/plain-html), [React 19](examples/react) and
[Next.js](examples/nextjs).

## Packages

| Package                            | What it is                                                                |
| ---------------------------------- | ------------------------------------------------------------------------- |
| [`panokit`](packages/panokit)      | The viewer, `<pano-tour>`, and the optional modules. No runtime packages. |
| [`@panokit/cli`](packages/cli)     | `panokit tile`, `preview` and `validate`. No Python needed.               |
| [`@panokit/editor`](apps/editor)   | A local web app that places hotspots and saves `tour.json`.               |
| [`apps/demo`](apps/demo) (private) | The Harbor Light hotel demo, a mock availability server and test pages.   |
| [`examples/*`](examples) (private) | Plain HTML, React 19 and Next.js examples.                                |

### Entry points of `panokit` and their size (min + gzip)

| Import                 | What it adds                                                          | Target | Now     |
| ---------------------- | --------------------------------------------------------------------- | ------ | ------- |
| `panokit`              | The viewer: equirect and cube scenes, hotspots, controls, transitions | 12 kB  | 15.6 kB |
| `panokit/multires`     | Tiled panoramas, AVIF/WebP choice, tile priority and memory budget    | 4.5 kB | 3.9 kB  |
| `panokit/ui`           | Zoom and full-screen buttons, the info card, the scene list           | 3 kB   | 2.6 kB  |
| `panokit/availability` | Room availability, prices and a Book button on hotspots               | 2 kB   | 3.2 kB  |
| `panokit/gyro`         | Look around by moving the phone, with the iOS permission flow         | 1 kB   | 1.0 kB  |
| `panokit/hash`         | `#scene` in the URL, so Back returns to the previous scene            | 0.5 kB | 0.3 kB  |
| `panokit/element`      | `<pano-tour>`, which loads the others on demand                       | 1 kB   | 1.5 kB  |
| All of them            |                                                                       | 24 kB  | 25.7 kB |

`pnpm size` measures them, and CI fails if any grows.

## Browser support

Current Chrome, Edge, Firefox and Safari (macOS and iOS) with WebGL2. Without WebGL2 the
viewer shows each scene's preview with its hotspots as a list of buttons.

## Develop

Node 22.18 or later and pnpm 10.

```sh
pnpm install
pnpm build          # panokit, the CLI and the editor
pnpm fixtures       # test panoramas and the Harbor Light demo images
pnpm demo           # http://localhost:4173/ — the demo, test pages and examples
```

| Command                                            | What it checks                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm typecheck`, `pnpm lint`, `pnpm format:check` | Strict TypeScript, ESLint and Prettier                                 |
| `pnpm test:coverage`                               | Unit tests, with 100% coverage for view maths and tile visibility      |
| `pnpm size`                                        | Bundle sizes                                                           |
| `pnpm e2e --project=chromium`                      | Browser tests, with axe-core checks (CI also runs Firefox and WebKit)  |
| `pnpm build:examples`                              | The React and Next.js examples compile, and Next renders on the server |

How we work, and the decisions made along the way, are in [`docs/decisions`](docs/decisions).
Changes to the API or the tour format need a changeset (`pnpm changeset`).

## Licence

Not decided yet: see [decision 013](docs/decisions/013-open-questions.md).
