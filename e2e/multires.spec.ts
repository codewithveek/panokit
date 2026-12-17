import { test, type Page } from '@playwright/test';
import { colorAt, colorsAt, expect, faceOf, openViewer, settle } from './helpers';

const open = (page: Page) =>
  openViewer(page, { tour: 'tours/visual.json', scene: 'multires', modules: 'multires' });

test('draws every face of the tiled fixture the right way round', async ({ page }) => {
  await open(page);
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
  await open(page);
  const urls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/fixtures/multires/')) urls.push(r.url());
  });
  // Behind the start view, so no tile of the finest level there is loaded yet. (In front, a
  // screen with a pixel ratio of 2 already needs the finest level at the start view.)
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 190, pitch: 5, fov: 25 }));
  await settle(page);
  await expect.poll(() => urls.some((u) => /\/multires\/2\/b\/\d_\d\.webp\?v=/.test(u))).toBe(true);
  // Only tiles near the view are fetched at the finest level.
  expect(urls.filter((u) => u.includes('/multires/2/')).length).toBeLessThan(24);
  // The view becomes sharp again: sceneload for the zoomed view is not needed, but the tile
  // count settles.
  await settle(page);
});

test('a failed tile keeps its parent on screen and reports one error', async ({ page }) => {
  await open(page);
  await page.route('**/fixtures/multires/2/**', (r) => r.abort());
  // Behind the start view, where no tile of the finest level is loaded yet.
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 180, pitch: -30, fov: 25 }));
  await expect
    .poll(() => page.evaluate(() => window.pk.events.filter((e) => e.type === 'error').length), {
      timeout: 10000,
    })
    .toBe(1);
  await settle(page);
  expect(faceOf(await colorAt(page, 320, 200))).toBe('back');
});

test('a wide view of the tiles matches the same view of the cube faces', async ({ page }) => {
  // Fifteen sharp scene loads: with software WebGL at a pixel ratio of 2 (WebKit's desktop
  // profile), that takes about a minute.
  test.slow();
  // The fixture's tiles, cube faces and equirect are the same picture, so every part of the
  // view must match, including faces seen edge-on beside the view.
  await openViewer(page, { tour: 'tours/visual.json', scene: 'partial', modules: 'multires' });
  const views = [
    { yaw: 0, pitch: 0, fov: 100 },
    { yaw: 45, pitch: 30, fov: 110 },
    { yaw: -135, pitch: -40, fov: 90 },
    { yaw: 170, pitch: 80, fov: 100 },
    { yaw: 90, pitch: -85, fov: 120 },
  ];
  const points: number[][] = [];
  for (let y = 25; y < 400; y += 35) for (let x = 25; x < 640; x += 35) points.push([x, y]);
  // Each shot opens its scene at the view and waits until that view is sharp. Every shot
  // changes scene: the page opens on another one.
  const shoot = async (scene: string, view: object) => {
    await page.evaluate(
      ({ scene, view }) =>
        new Promise<void>((resolve) => {
          const off = window.pk.viewer.on('sceneload', (e) => {
            if (e.scene !== scene) return;
            off();
            resolve();
          });
          void window.pk.viewer.loadScene(scene, { view, transition: { type: 'none' } });
        }),
      { scene, view },
    );
    await settle(page);
    return colorsAt(page, points);
  };
  for (const v of views) {
    const want = await shoot('cube', v);
    for (const scene of ['multires', 'equirect']) {
      const got = await shoot(scene, v);
      const off = points.filter((_, i) => Math.hypot(...got[i].map((c, k) => c - want[i][k])) > 40);
      expect(
        off.length,
        `${scene} ${JSON.stringify(v)}: ${JSON.stringify(off)}`,
      ).toBeLessThanOrEqual(Math.ceil(points.length * 0.03));
    }
  }
});
