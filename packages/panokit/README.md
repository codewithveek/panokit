# panokit

A small, dependency-free WebGL2 viewer for 360° photo tours with HTML hotspots. Start with the
[quick start](https://github.com/codewithveek/panokit#quick-start-a-3-scene-tour-in-15-minutes);
this page is the API reference.

```sh
npm install panokit
```

Or from a CDN, with no build step:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/panokit@0/dist/element.js"></script>
<pano-tour src="/tour/tour.json" style="display: block; height: 70vh"></pano-tour>
```

- [`<pano-tour>`](#pano-tour)
- [`createViewer`](#createviewerel-options) and [viewer methods](#viewer-methods)
- [Events](#events) and [errors](#errors)
- [The tour file](#the-tour-file)
- [Modules](#modules): `multires`, `ui`, `availability`, `gyro`, `hash`
- [Languages and strings](#languages-and-strings), [theming](#theming)
- [Writing a plugin](#writing-a-plugin)
- [Builds](#builds): dev and production, CDN, IIFE, and [loading fast](#loading-fast)
- [Keyboard and accessibility](#keyboard-and-accessibility), [security](#security)

## `<pano-tour>`

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/panokit@0/dist/element.js"></script>
<pano-tour src="/tours/harbor-light/tour.json" lang="fr" autorotate></pano-tour>
```

Or `import 'panokit/element'` in a bundled app. The element loads `panokit/ui` unless
`ui="none"`, and loads `panokit/multires`, `availability`, `gyro` and `hash` only when the tour
needs them (a `multires` source, or `plugins` in `tour.json`).

| Attribute            | Values                       | Effect                                                          |
| -------------------- | ---------------------------- | --------------------------------------------------------------- |
| `src`                | URL                          | Loads the tour. Changing it loads a new tour.                   |
| `scene`              | Scene id                     | Sets the first scene, and always shows the current scene.       |
| `autorotate`         | present or absent            | Auto-rotate, unless the user prefers reduced motion             |
| `ui`                 | `default`, `minimal`, `none` | The built-in controls. `minimal` shows only full screen.        |
| `lang`               | BCP 47 tag                   | Language of built-in labels: English and French are built in    |
| `allow-cross-origin` | present or absent            | Allows a tour from another origin. Without it, same origin only |

- **Events:** every [viewer event](#events) is sent on the element as a `CustomEvent` of the
  same name with the payload in `detail`. `viewchange` is sent only once someone listens for
  it. `preventDefault()` on `hotspotclick` or `book` cancels the default action.
- **`element.viewer`** is the [viewer](#viewer-methods) while the element is in the document.
  Removing the element destroys it.
- **Size:** give the element a height, such as `style="display: block; height: 70vh"`.
- **Types:** `PanoTour`, `PanoTourAttributes` and `PanoTourEvent<'scenechange'>` are exported
  from `panokit/element`. The [React example](https://github.com/codewithveek/panokit/tree/main/examples/react)
  types the tag in JSX.

## `createViewer(el, options)`

```ts
import { createViewer } from 'panokit';
import { multires } from 'panokit/multires';
import { ui } from 'panokit/ui';

const viewer = createViewer(document.querySelector('#tour')!, {
  tour: '/tours/harbor-light/tour.json',
  modules: [multires(), ui()],
});
```

Creates a viewer inside `el` and returns it at once; loading goes on in the background. `el`
needs a size. The viewer never throws after creation: failures are [`error` events](#errors).

| Option          | Type                         | Default                    | What it does                                                                    |
| --------------- | ---------------------------- | -------------------------- | ------------------------------------------------------------------------------- |
| `tour`          | URL or tour object           | —                          | The tour to load. Or call `loadTour` later.                                     |
| `baseUrl`       | URL                          | the page                   | Base for relative URLs in a tour object                                         |
| `scene`         | scene id                     | the tour's `firstScene`    | The first scene                                                                 |
| `modules`       | array                        | `[]`                       | Engine modules, such as `multires()` and `ui()`                                 |
| `plugins`       | array                        | `[]`                       | Plugins, such as `availability(…)`, `gyro()`, `hash()`                          |
| `lang`          | BCP 47 tag                   | `en`                       | Language of built-in labels                                                     |
| `strings`       | object                       | —                          | Your own text for built-in labels: see [strings](#languages-and-strings)        |
| `autorotate`    | boolean                      | on if the tour defaults it | Auto-rotate. Always off when the user prefers reduced motion.                   |
| `wheel`         | `smart`, `always`, `off`     | `smart`                    | `smart` zooms with the wheel only when the viewer has focus or is full screen   |
| `friction`      | number                       | 4                          | Inertia friction per second                                                     |
| `maxPixelRatio` | number                       | 2                          | Cap on the device pixel ratio                                                   |
| `lazy`          | boolean                      | `true`                     | Waits until the viewer is near the viewport before using WebGL and loading      |
| `renderHotspot` | `(h) => HTMLElement \| void` | —                          | Builds the element of `custom` hotspots that have no `render`                   |
| `debug`         | boolean                      | `false`                    | Dev build only: shows yaw and pitch under the pointer; a click copies a hotspot |

### Viewer methods

| Method                                                             | What it does                                                                                                          |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `loadTour(urlOrObject, baseUrl?)`                                  | Replaces the current tour. Returns a promise.                                                                         |
| `loadScene(id, { view?, transition? })`                            | Changes the scene. Resolves when the preview shows.                                                                   |
| `getView()` / `setView({ yaw?, pitch?, fov? })`                    | Reads or sets the view at once                                                                                        |
| `lookAt(view, { ms?, easing? })`                                   | Animates to a view. A user gesture or a new call cancels it. `easing`: `easeInOut` (default), `linear` or a function. |
| `startAutorotate()` / `stopAutorotate()`                           | Controls auto-rotate                                                                                                  |
| `addHotspot(h)` / `updateHotspot(id, patch)` / `removeHotspot(id)` | Changes hotspots in the current scene. Moving one keeps its element and focus.                                        |
| `getTour()` / `getScene()`                                         | The checked tour and the current scene id, or `null`                                                                  |
| `use(pluginOrModule)`                                              | Adds a plugin or module after creation                                                                                |
| `requestFullscreen()` / `exitFullscreen()` / `isFullscreen()`      | Full screen. Call `requestFullscreen` from a user gesture.                                                            |
| `on(event, fn)`                                                    | Subscribes to an [event](#events). Returns a function that unsubscribes.                                              |
| `getStats()`                                                       | `{ frames, textures, listeners, observers, timers, nodes }`, for tests and leak checks                                |
| `destroy()`                                                        | Removes all DOM, listeners, observers, timers and GPU resources. Safe to call twice.                                  |

`view` is `{ yaw, pitch, fov }` in degrees. `fov` is the field of view across the shorter side
of the viewer, so the framing is the same on phones and desktops. A `targetView` may use
`yaw: "same"` to keep the current direction.

`transition` is `{ type, ms }` with `type` one of `crossfade` (default), `fade`, `zoom`,
`none`. When the user prefers reduced motion, every transition is a short fade.

## Events

| Event                                 | Detail                                 | When                                                                        |
| ------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------- |
| `ready`                               | `{ scene }`                            | The first preview is on screen                                              |
| `tourload`                            | `{ tour }`                             | A tour was loaded and checked                                               |
| `scenechange`                         | `{ from, to }`                         | A new scene starts. `from` is `null` for the first one.                     |
| `sceneload`                           | `{ scene, ms }`                        | The current view is sharp                                                   |
| `viewchange`                          | `{ yaw, pitch, fov }`                  | At most once per frame, only while the view moves                           |
| `hotspotclick`                        | `{ hotspot, scene }`                   | A hotspot is activated. `preventDefault()` cancels the default action.      |
| `interactionstart` / `interactionend` | `{ input }`                            | A drag, pinch, wheel or key input starts or stops                           |
| `fullscreenchange`                    | `{ fullscreen }`                       | Full screen starts or ends                                                  |
| `error`                               | `{ code, message, recoverable, url? }` | Something failed. See [errors](#errors).                                    |
| `book`                                | `{ roomType, checkIn, checkOut }`      | The availability Book button is pressed. `preventDefault()` keeps the page. |

```ts
const off = viewer.on('hotspotclick', (e) => {
  if (e.hotspot.type === 'link') {
    e.preventDefault(); // open it your own way
  }
});
off(); // unsubscribe
```

## Errors

| `code`               | `recoverable` | Meaning                                                                      |
| -------------------- | ------------- | ---------------------------------------------------------------------------- |
| `WEBGL_UNAVAILABLE`  | no            | No WebGL2. The viewer shows each scene's preview and its hotspots as a list. |
| `CONTEXT_LOST`       | yes           | The GPU context was lost. The viewer restores it by itself.                  |
| `TOUR_FETCH_FAILED`  | yes           | `tour.json` could not be fetched. The viewer shows a Retry button.           |
| `TOUR_INVALID`       | no            | The tour is not valid. The message gives the path of each error.             |
| `SCENE_NOT_FOUND`    | yes           | `loadScene` or a hotspot named a scene that does not exist                   |
| `IMAGE_LOAD_FAILED`  | yes           | An image or tile could not be loaded                                         |
| `CORS_BLOCKED`       | no            | A cross-origin tour without `allow-cross-origin`, or an image without CORS   |
| `TEXTURE_DOWNSCALED` | yes           | An image was larger than the GPU allows and was scaled down                  |
| `PLUGIN_FAILED`      | yes           | A plugin threw in `setup` or a listener. It is removed; the rest goes on.    |

## The tour file

`tour.json` is checked against [`schema/tour.schema.json`](schema/tour.schema.json). Add
`"$schema": "https://cdn.jsdelivr.net/npm/panokit@0/schema/tour.schema.json"` for autocomplete
in VS Code. The dev build prints the exact path of each error, such as
`scenes.lobby.hotspots[2].yaw: expected a number`; the production build checks only what it
needs to stay safe. `checkTour(json, baseUrl)` runs the same checks from code and returns
`{ tour, errors }`.

```jsonc
{
  "version": 1,
  "title": "Harbor Light Hotel",
  "firstScene": "lobby", // default: the first scene
  "defaults": {
    "view": { "fov": 70 },
    "limits": { "pitch": [-85, 85], "fov": [30, 100] },
    "autorotate": { "degPerSec": 3, "resumeAfterMs": 6000 },
    "transition": { "type": "crossfade", "ms": 450 },
  },
  "scenes": {
    "lobby": {
      "title": "Lobby",
      "description": "For screen readers: what the scene shows.",
      "source": { "type": "equirect", "url": "lobby.jpg", "preview": "lobby-preview.jpg" },
      "view": { "yaw": 0, "pitch": 0 },
      "hotspots": [],
    },
  },
  "plugins": { "availability": { "endpoint": "/api/availability" }, "hash": true },
}
```

- All angles are degrees. Yaw 0 is the centre of the image and grows to the right. Positive
  pitch looks up. Relative URLs resolve against the URL of `tour.json`.
- A scene may set its own `view` and `limits`; they override `defaults`. `data` holds free-form
  data for plugins, such as `{ "roomType": "deluxe-king" }`.

### Sources

| `type`     | Fields                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `equirect` | `url`, `preview?`; partial panoramas: `haov` (360), `vaov` (180), `vOffset` (0), `background`, `showBackground`                                                                                                                                         |
| `cube`     | `front`, `right`, `back`, `left`, `up`, `down`, `preview?`                                                                                                                                                                                              |
| `multires` | `base`, `faceSize`, `tileSize`, `formats?` (in order of preference), `preview?`, `version?`, and the partial fields. Tiles are at `{base}/{level}/{face}/{y}_{x}.{ext}`. Needs [`panokit/multires`](#panokitmultires). `panokit tile` writes all of it. |

`preview` is a small equirect image (or a `data:image/…` URI) shown at once while the full
image loads.

### Hotspots

Every hotspot has `id`, `type`, `yaw`, `pitch` and `label` (its accessible name), and may
have `data` and `className`.

| `type`   | Fields                                      | On activation                                                |
| -------- | ------------------------------------------- | ------------------------------------------------------------ |
| `scene`  | `scene`, `targetView?`, `transition?`       | Goes to the scene                                            |
| `info`   | `text?`, `image?`, `link?`                  | Opens the info card (drawn by `panokit/ui`)                  |
| `link`   | `url`                                       | Opens the page in a new tab with `rel="noopener noreferrer"` |
| `custom` | from code only: `render?(h) => HTMLElement` | Nothing by default; listen to `hotspotclick`                 |

Each hotspot is a real `<button>` (or `<a>` for links) in the viewer's shadow root, with the
part names `hotspot` and `hotspot-<type>`.

## Modules

Modules are separate entry points. Pass them to `createViewer` (or `viewer.use`), or let
`<pano-tour>` load them.

### `panokit/multires`

`multires()` adds `"type": "multires"` sources: a cube tile pyramid made by `panokit tile`. It
loads only the tiles in view, nearest the centre first, picks AVIF or WebP when the browser
supports them, fades tiles in, keeps GPU memory under 96 MB on devices with 4 GB of memory or
less (192 MB otherwise), and loads less on slow connections and with Save-Data.

### `panokit/ui`

`ui({ controls: 'default' | 'minimal' })` adds the zoom and full-screen buttons, a scene list
(`default` only), and the info card for `info` hotspots. Without it, the viewer has no visible
controls and `info` hotspots only send `hotspotclick`.

### `panokit/availability`

```ts
import { availability } from 'panokit/availability';

availability({
  endpoint: '/api/availability', // or fetchAvailability: async (query) => record
  bookingUrl: 'https://book.example.com/?room={roomType}&in={checkIn}&out={checkOut}',
  timeZone: 'Africa/Lagos', // the hotel's: the earliest check-in is today there
});
```

Shows a date bar, a badge (“Only 2 left”, “Sold out”) on every hotspot and scene chip whose
`data.roomType` is set, and the room's state, price and a Book button in its info card.
It asks for all the tour's room types at once, 250 ms after the dates change, cancels the
previous request, keeps answers for 60 s, and shows “We could not check availability” on any
failure.

`GET {endpoint}?roomTypes=a,b&checkIn=2026-12-24&checkOut=2026-12-26` (dates are `YYYY-MM-DD`
in the hotel's time zone) answers with one record per room type; leave out unknown rooms:

```jsonc
{
  "deluxe-king": {
    "status": "available",
    "pricePerNight": { "amount": 18500000, "currency": "NGN" },
  },
  "ocean-suite": {
    "status": "limited",
    "left": 2,
    "pricePerNight": { "amount": 42000000, "currency": "NGN" },
  },
  "twin": {
    "status": "soldout",
    "nextAvailable": { "checkIn": "2026-12-28", "checkOut": "2026-12-30" },
  },
}
```

`amount` is in minor units (kobo, cents). `status` may also be `unknown`. The Book button sends
the `book` event, then opens `bookingUrl` in a new tab unless a listener called
`preventDefault()`. The card always says that the booking engine confirms the price.

### `panokit/gyro`

`gyro()` lets phone users look around by moving the phone. It shows a button only where a
sensor exists. On iOS the button asks for motion permission first; if it is denied, the
button hides and dragging still works. Any touch or drag pauses it.

### `panokit/hash`

`hash()` keeps the current scene in the URL (`#terrace`), so Back returns to the previous
scene and a link opens a given scene. Use it for one viewer per page.

## Languages and strings

English and French are built in (the core's French labels come with `panokit/ui`). Set `lang` (or the `lang`
attribute). Change any label with `strings`, which wins over every language table:

```ts
createViewer(el, {
  lang: 'fr',
  strings: { goto: 'Aller vers {0}', book: 'Réserver' },
});
```

| Keys                                                                                                                                                                                        | From                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `viewer`, `keys`, `goto`, `about`, `newtab`, `scene`, `close`, `retry`, `failed`, `invalid`, `image`, `nogl`, `wheel`, `copied`                                                             | core                   |
| `zoomIn`, `zoomOut`, `full`, `scenes`, `more`                                                                                                                                               | `panokit/ui`           |
| `dates`, `checkIn`, `checkOut`, `pick`, `checking`, `available`, `perNight`, `night`, `nights`, `left`, `fewLeft`, `soldBadge`, `soldout`, `unknown`, `book`, `instead`, `check`, `confirm` | `panokit/availability` |
| `gyro`                                                                                                                                                                                      | `panokit/gyro`         |

`{0}` and `{1}` are filled in, such as the scene title in `goto`. A plugin adds its own tables
with `ctx.addStrings({ en: {…}, de: {…} })`; `de-CH` falls back to `de`, then to English.

## Theming

The viewer lives in a shadow root: page styles do not leak in, and its styles do not leak
out. Theme it with custom properties on the element (or any parent):

| Property              | Default     | Used for                                              |
| --------------------- | ----------- | ----------------------------------------------------- |
| `--pano-accent`       | `#2563eb`   | Hotspots, focus rings, the current scene, links, Book |
| `--pano-ink`          | `#15181d`   | Text and icons                                        |
| `--pano-surface`      | `#fff`      | Buttons, card and chips                               |
| `--pano-radius`       | `12px`      | Corners of the card and controls                      |
| `--pano-font`         | `system-ui` | All text                                              |
| `--pano-hotspot-size` | `44px`      | Hotspot buttons                                       |
| `--pano-fade-color`   | `#000`      | The `fade` transition                                 |

Style the parts with `::part()`: `viewer`, `hotspots`, `hotspot`, `hotspot-scene`,
`hotspot-info`, `hotspot-link`, `hotspot-custom`, `controls`, `controls-top-start`,
`controls-top-end`, `controls-bottom`, `card`, `chip` and `message`.

```css
pano-tour {
  --pano-accent: #0f766e;
}
pano-tour::part(hotspot-info) {
  background: #fde68a;
}
```

## Writing a plugin

```ts
import type { PanokitPlugin } from 'panokit';

export function analytics(track: (name: string, data: object) => void): PanokitPlugin {
  return {
    name: 'analytics',
    setup(ctx) {
      const off = ctx.on('scenechange', ({ from, to }) => track('tour_scene', { from, to }));
      ctx.decorateHotspot('info', (h, el) => el.setAttribute('data-track', h.id));
      return off; // runs on destroy
    },
  };
}
```

The context offers `viewer`, `lang`, `t(key, …args)`, `addStrings(tables)`, `on`, `emit`,
`decorateHotspot(type | '*' | 'chip', fn)`, `addControl(el, 'top-start' | 'top-end' |
'bottom')`, `showCard(content)`, `closeCard()`, `requestRender()` and `addStyles(css)`.
Plugins never reach into private state; if yours needs more, open an issue and we extend the
context. A plugin that throws is reported as `PLUGIN_FAILED`; the viewer goes on.

## Builds

| File                      | What it is                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/*.js`               | Production ESM: minified, without dev checks. The default for `import`.                                                               |
| `dist/dev/*.js`           | Dev ESM with full tour checks and warnings. Used by bundlers with the `development` condition (Vite and webpack in dev mode do this). |
| `dist/element.js`         | `<pano-tour>`. Loads the other modules from beside itself, so it works from a CDN.                                                    |
| `dist/panokit.iife.js`    | The core as a classic script with a global `Panokit` (`Panokit.createViewer`, `Panokit.checkTour`). Modules are ESM only.             |
| `schema/tour.schema.json` | The JSON Schema of `tour.json`                                                                                                        |

```html
<script src="https://cdn.jsdelivr.net/npm/panokit@0/dist/panokit.iife.js"></script>
<script>
  Panokit.createViewer(document.getElementById('tour'), { tour: 'tour.json' });
</script>
```

Pin an exact version in production, such as `panokit@0.2.0`, and add
[Subresource Integrity](https://www.jsdelivr.com/using-sri-with-dynamic-files) if your site
uses it.

Importing any entry point never touches `window` or `document`, so it is safe during server
rendering (Next.js, Astro, SvelteKit). The viewer starts only when `createViewer` runs or the
element is connected in a browser.

## Loading fast

On a slow phone connection every round trip costs about half a second, so:

- **Inline the first scene's preview:** `panokit tile --inline-preview` puts a blurred
  preview of 4 kB or less in `tour.json`, so the scene shows as soon as the tour arrives.
- **Preload the tour** so it loads beside the scripts:
  `<link rel="preload" href="/tour/tour.json" as="fetch" crossorigin>`.
- **Serve tiles over HTTP/2 or HTTP/3** from a CDN, so all the tiles of the first view load in
  one round trip. Tile URLs carry the scene's `version`, so they can be cached for a year.

The viewer does the rest: it waits until it is near the viewport (`lazy`), asks for the
visible tiles first, nearest the centre first, then their parents and the tiles around the
view, and skips the tiles around the view when the user has Save-Data on.

## Keyboard and accessibility

The viewer is one tab stop with the role `region` and a description of the scene. With focus:
arrows or WASD look around, `+` and `-` zoom, Home returns to the start view, Escape closes
the card. Tab moves through the hotspots in the order of the tour and is never captured. Hotspots are
buttons named “Go to Terrace” or “About Front desk”. Scene changes are announced. When the user
prefers reduced motion, auto-rotate stays off, inertia stops sooner, and transitions are short
fades.

## Security

No `eval` or `new Function`; it works under a strict CSP (`script-src 'self'`). Images and
tiles are loaded with `fetch`, so their origin goes in `connect-src`; `data:` previews are
decoded without the network and need nothing. Tour text is
set with `textContent`, never as HTML. URLs must be `https:`, `http:` or relative, plus `blob:`
and `data:image/…` for images; anything else is dropped. Link hotspots open with
`rel="noopener noreferrer"`. `<pano-tour>` loads tours from the page's origin unless
`allow-cross-origin` is set. Panokit sets no cookies and sends no tracking.
