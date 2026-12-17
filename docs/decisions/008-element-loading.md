# 008 · How `<pano-tour>` loads a tour and its modules

- **Status:** accepted

## Decision

- The element fetches `tour.json` itself, so it can load what the tour needs before the
  viewer shows the tour: `panokit/multires` when a scene uses it, and each plugin named in
  `tour.plugins` with its settings (`availability`, `gyro`, `hash`). Each module exports a
  factory named after the module.
- It loads tours from the page's origin only. A cross-origin `src` fires `error` with
  `CORS_BLOCKED` unless the element has `allow-cross-origin`.
- If the fetch fails, it hands the URL to `viewer.loadTour()`, which reports the error and
  shows the Retry button.
- Viewer events are sent again as DOM `CustomEvent`s on the element (payload in `detail`);
  calling `preventDefault()` on the DOM event cancels the viewer event. `viewchange` is
  forwarded only once someone listens for it. `scene` is reflected as an attribute.
- The class works during server rendering: with no `HTMLElement`, it extends `Object` and
  does not register.
