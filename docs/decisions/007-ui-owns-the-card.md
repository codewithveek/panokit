# 007 · `panokit/ui` owns the card and the look

- **Status:** accepted

## Decision

- The core has hooks, not looks: slots for controls, `showCard`/`setCard`, decorators for
  hotspots and other elements (`decorate`), layers, and a plain hotspot ring. `panokit/ui`
  draws the info card (a non-modal dialog that takes focus and gives it back), the default
  controls, the scene chips and the themed hotspots.
- Without `ui`, an info hotspot fires `hotspotclick` and does nothing else; scene and link
  hotspots still work.
- Hotspots out of view are hidden with `opacity: 0` and `pointer-events: none` (not
  `display: none`), so their positions update without layout work and focus can still
  reach them; focusing one turns the view to it.
- Theme with `--pano-accent`, `--pano-ink`, `--pano-surface`, `--pano-radius`,
  `--pano-font` and `--pano-hotspot-size`, and `::part(viewer|hotspot|card|controls|chip|message)`.
