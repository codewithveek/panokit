# 009 · Details of the hotel plugins

- **Status:** accepted

## Availability

- The card text follows the PRD table: `available` shows status, price per night and
  nights; `limited` shows "Only N left" and the price (no nights); `limited` without `left`
  shows "Few left".
- "Check availability" (status `unknown`) sends the same `book` event as Book: it hands off
  to the booking engine, which checks again.
- `endpoint` and `bookingUrl` are relative to the page, not to `tour.json`. Only `http:`
  and `https:` booking URLs are opened, with `noopener`.
- Hotspots and scene chips keep their name and add the status ("Twin room, Sold out"), so
  screen readers hear what the badge shows. Sold-out items are also grey.
- The date bar and buttons use `.pk-ui` from `panokit/ui` for size, colour and focus.

## Gyro

- Only changes in the phone's direction are applied, so a drag adds an offset that stays.
  A low-pass filter (0.5) smooths the sensor. The view has no roll, so the screen's
  orientation does not matter.
- The button shows once the sensor sends a reading. Browsers that need permission send
  nothing first; on a touch screen with `requestPermission` (iOS) the button shows at once
  and the tap asks. Desktop Chromium also has `requestPermission`, so the touch check keeps
  the button hidden there. If permission is refused, the button goes away.
- Manual check on an iPhone is still to do (PRD M7).

## Hash

- The first scene replaces the history entry; each later scene adds one, so Back returns to
  the previous scene. A link with `#scene` opens that scene: the plugin sets
  `tour.firstScene` on `tourload`. One viewer per page.
