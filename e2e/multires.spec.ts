import { test } from '@playwright/test';
import { colorAt, expect, faceOf, openViewer, settle } from './helpers';

test.beforeEach(async ({ page }) => {
  await openViewer(page, { tour: 'tours/visual.json', scene: 'multires', modules: 'multires' });
});

test('draws every face of the tiled fixture the right way round', async ({ page }) => {
  const views = [
    { v: { yaw: 0, pitch: -30, fov: 60 }, face: 'front' },
    { v: { yaw: 90, pitch: -30, fov: 60 }, face: 'right' },
    { v: { yaw: 180, pitch: -30, fov: 60 }, face: 'back' },
    { v: { yaw: -90, pitch: -30, fov: 60 }, face: 'left' },
    { v: { yaw: 0, pitch: 70, fov: 40 }, face: 'up' },
    { v: { yaw: 0, pitch: -70, fov: 40 }, face: 'down' },
  ];
  for (const { v, face } of views) {
    await page.evaluate((v) => window.pk.viewer.setView(v), v);
    await settle(page);
    expect(faceOf(await colorAt(page, 320, 200)), JSON.stringify(v)).toBe(face);
  }
});

test('loads finer tiles when zooming in, with the version in the URL', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/fixtures/multires/')) urls.push(r.url());
  });
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 10, pitch: 5, fov: 25 }));
  await settle(page);
  await expect.poll(() => urls.some((u) => /\/multires\/2\/f\/\d_\d\.webp\?v=/.test(u))).toBe(true);
  // Only tiles near the view are fetched at the finest level.
  expect(urls.filter((u) => u.includes('/multires/2/')).length).toBeLessThan(24);
  // The view becomes sharp again: sceneload for the zoomed view is not needed, but the tile
  // count settles.
  await settle(page);
});

test('a failed tile keeps its parent on screen and reports one error', async ({ page }) => {
  await page.route('**/fixtures/multires/2/**', (r) => r.abort());
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 0, pitch: -30, fov: 25 }));
  await expect
    .poll(() => page.evaluate(() => window.pk.events.filter((e) => e.type === 'error').length), {
      timeout: 10000,
    })
    .toBe(1);
  await settle(page);
  expect(faceOf(await colorAt(page, 320, 200))).toBe('front');
});
