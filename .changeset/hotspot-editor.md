---
'@panokit/editor': minor
'panokit': patch
---

Add `@panokit/editor`, the local hotspot editor: add scenes from 360° photos (with tiles or a preview), add hotspots by clicking, drag them, edit their type, text, target scene and arrival view, set start views and plugin settings, preview with the real viewer, and save `tour.json` after `validate`. `viewer.updateHotspot()` now moves a hotspot without rebuilding its element when only `yaw` and `pitch` change, so focus and pointer capture stay.
