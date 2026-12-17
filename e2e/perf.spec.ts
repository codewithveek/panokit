import { readdirSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { devices, test } from '@playwright/test';
import { expect } from './helpers';

// PRD success metrics, measured as the PRD says: Chrome's "Slow 4G" network preset and a
// 4× CPU slowdown, on a mid-range phone screen.
//   - Preview visible ≤ 300 ms after tour.json loads
//   - Sharp first view (multires) ≤ 2.5 s from page load
// Chromium only (the throttling uses the DevTools protocol): see playwright.config.ts.
// The sharp view is reported, not checked: CI draws WebGL in software, where one frame costs
// 100–350 ms instead of a few on a phone GPU. See docs/decisions/014-load-time.md.

const { defaultBrowserType: _, ...phone } = devices['Moto G4'];
test.use(phone);

// DevTools "Slow 4G": 562.5 ms latency, 1.44 Mbit/s down, 675 kbit/s up.
const SLOW_4G = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1474.56 * 1024) / 8,
  uploadThroughput: (675 * 1024) / 8,
};

const DIST = new URL('../packages/panokit/dist/', import.meta.url);
const TOUR = '/apps/demo/public/tours/harbor-light/tour.json';

/**
 * A page as a site would build it: the module files the page needs are preloaded, as
 * bundlers do with `<link rel="modulepreload">`, and the viewer loads tour.json itself.
 */
function page(): string {
  const chunks = readdirSync(DIST).filter((f) => /^chunk-.*\.js$/.test(f));
  const preload = ['index.js', 'multires.js', ...chunks]
    .map((f) => `<link rel="modulepreload" href="/packages/panokit/dist/${f}">`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Load time</title>
${preload}
<style>html, body, #tour { margin: 0; height: 100%; }</style>
</head>
<body>
<div id="tour"></div>
<script type="module">
import { createViewer } from '/packages/panokit/dist/index.js';
import { multires } from '/packages/panokit/dist/multires.js';
const t = (window.perf = { start: performance.now() });
const v = createViewer(document.getElementById('tour'), { tour: '${TOUR}', modules: [multires()] });
for (const e of ['ready', 'sceneload', 'error']) v.on(e, (d) => (t[e] ??= [performance.now(), d]));
</script>
</body>
</html>`;
}

interface Timings {
  start: number;
  ready?: [number, unknown];
  sceneload?: [number, unknown];
  error?: [number, unknown];
}

test('on Slow 4G the preview shows in 300 ms and the visible tiles load first', async ({
  page: tab,
}, info) => {
  const file = info.outputPath('load-time.html');
  writeFileSync(file, page());
  const cdp = await tab.context().newCDPSession(tab);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', SLOW_4G);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await tab.goto('/' + relative(new URL('..', import.meta.url).pathname, file));
  await tab.waitForFunction(() => (window as unknown as { perf: Timings }).perf?.sceneload, null, {
    timeout: 30_000,
  });
  const r = await tab.evaluate((tour) => {
    const t = (window as unknown as { perf: Timings }).perf;
    const all = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const tiles = all
      .filter((e) => /\/tiles\/lobby\/\d\//.test(e.name))
      .map((e) => ({ level: +/\/tiles\/lobby\/(\d)\//.exec(e.name)![1]!, start: e.startTime }))
      .sort((a, b) => a.start - b.start);
    const entry = all.find((e) => e.name === new URL(tour, location.href).href)!;
    return { t, tourLoaded: entry.responseEnd, tiles };
  }, TOUR);

  expect(r.t.error).toBeUndefined();
  const ready = r.t.ready![0];
  const sharp = r.t.sceneload![0];
  info.annotations.push({
    type: 'load time',
    description:
      `tour.json at ${Math.round(r.tourLoaded)} ms, preview ${Math.round(ready - r.tourLoaded)} ms ` +
      `later, sharp at ${Math.round(sharp)} ms (software GL: see docs/decisions/014-load-time.md)`,
  });

  // PRD: preview visible ≤ 300 ms after tour.json loads (the lobby's preview is inline).
  expect(ready - r.tourLoaded).toBeLessThanOrEqual(300);
  // The tiles of the first view are asked for at once, six in parallel, before level 0 and
  // the tiles around the view. On a 562 ms link, latency sets the pace, not bandwidth.
  const first = r.tiles.slice(0, 6);
  expect(first).toHaveLength(6);
  for (const t of first) {
    expect(t.level).toBe(1);
    expect(t.start - ready).toBeLessThanOrEqual(150);
  }
});
