# 012 · Controls and views

- **Status:** accepted

## Decision

- Axes: +X right, +Y up, yaw 0 looks along −Z; yaw grows to the right. `fov` is measured
  across the shorter side of the viewer, so portrait phones and wide screens show the same
  amount of the room in their short direction.
- Drag uses an exact ray (the point under the finger stays under the finger). Release
  velocity comes from the last 100 ms of moves, so a pause before release stops the view.
- The wheel zooms only when the viewer has focus or is full screen (`wheel: 'smart'`);
  otherwise the page scrolls and a hint says Ctrl + scroll. Wheel events on cards and
  controls are left to them.
- Double-tap zooms to 70% of the field of view around the tapped point.
- With `prefers-reduced-motion`, inertia stops three times faster, auto-rotate stays off and
  every scene transition becomes a 100 ms fade.
