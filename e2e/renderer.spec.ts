import { test } from '@playwright/test';
import { colorAt, errorCodes, expect, faceOf, isBackground, openViewer, settle } from './helpers';

const VIEWS = [
  { v: { yaw: 0, pitch: -30, fov: 60 }, face: 'front' },
  { v: { yaw: 90, pitch: -30, fov: 60 }, face: 'right' },
  { v: { yaw: 180, pitch: -30, fov: 60 }, face: 'back' },
  { v: { yaw: -90, pitch: -30, fov: 60 }, face: 'left' },
  { v: { yaw: 0, pitch: 70, fov: 40 }, face: 'up' },
  { v: { yaw: 0, pitch: -70, fov: 40 }, face: 'down' },
];

for (const scene of ['equirect', 'cube'])
  test(`draws every face of the ${scene} fixture the right way round`, async ({ page }) => {
    await openViewer(page, { tour: 'tours/visual.json', scene });
    for (const { v, face } of VIEWS) {
      await page.evaluate((v) => window.pk.viewer.setView(v), v);
      await settle(page);
      expect(faceOf(await colorAt(page, 320, 200)), JSON.stringify(v)).toBe(face);
    }
    // Left of the front face is the left face, right of it the right face.
    await page.evaluate(() => window.pk.viewer.setView({ yaw: 0, pitch: -30, fov: 120 }));
    await settle(page);
    expect(faceOf(await colorAt(page, 20, 200))).toBe('left');
    expect(faceOf(await colorAt(page, 620, 200))).toBe('right');
  });

test('keeps the view inside a partial panorama', async ({ page }) => {
  await openViewer(page, { tour: 'tours/visual.json', scene: 'partial' });
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 170, pitch: -80, fov: 150 }));
  await settle(page);
  const v = await page.evaluate(() => window.pk.viewer.getView());
  // 180° × 90° centred at 22.5°: the view stays within it.
  expect(v.yaw).toBeLessThan(90);
  expect(v.pitch).toBeGreaterThan(-22.5);
  for (const [x, y] of [
    [5, 5],
    [635, 395],
    [5, 395],
    [635, 5],
  ])
    expect(isBackground(await colorAt(page, x, y, 4))).toBe(false);
});

test('draws no frames while the view is still', async ({ page }) => {
  await openViewer(page, { build: 'dev', debug: true });
  await settle(page);
  const before = await page.evaluate(() => window.pk.viewer.getStats().frames);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.pk.viewer.getStats().frames)).toBe(before);
  // The debug frame counter reads 0.
  await expect(page.locator('#viewer .pk-fps')).toHaveAttribute('data-fps', '0');
  // A change draws, then stops again.
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 40 }));
  await settle(page);
  expect(await page.evaluate(() => window.pk.viewer.getStats().frames)).toBeGreaterThan(before);
});

test.describe('pixel ratio', () => {
  test.use({ deviceScaleFactor: 2 });
  test('sizes the canvas to the element and the pixel ratio', async ({ page }) => {
    await openViewer(page);
    const canvas = page.locator('#viewer canvas');
    expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([
      1280, 800,
    ]);
    await page.locator('#viewer').evaluate((el: HTMLElement) => (el.style.width = '300px'));
    await expect
      .poll(() => canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height]))
      .toEqual([600, 800]);
    // The view keeps its fov across the shorter side.
    await settle(page);
    expect((await page.evaluate(() => window.pk.viewer.getView())).fov).toBe(90);
  });
});

test('recovers from a lost WebGL context', async ({ page }) => {
  await openViewer(page, { scene: 'cube' });
  await page.evaluate(() => {
    const c = document.querySelector('#viewer')!.shadowRoot!.querySelector('canvas')!;
    const ext = c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    (window as unknown as { ext: WEBGL_lose_context }).ext = ext;
    ext.loseContext();
  });
  await expect.poll(() => errorCodes(page)).toContain('CONTEXT_LOST');
  await page.waitForTimeout(100);
  await page.evaluate(() =>
    (window as unknown as { ext: WEBGL_lose_context }).ext.restoreContext(),
  );
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 90, pitch: -30, fov: 60 }));
  await expect.poll(async () => faceOf(await colorAt(page, 320, 200))).toBe('right');
});

test('shows the preview strip and a hotspot list without WebGL2', async ({ page }) => {
  await openViewer(page, { nogl: true, wait: false });
  await expect.poll(() => errorCodes(page)).toEqual(['WEBGL_UNAVAILABLE']);
  const strip = page.locator('#viewer .pk-fb');
  await expect(strip).toBeVisible();
  await expect(strip.getByRole('button', { name: /Cube/ })).toBeVisible();
  await strip.getByRole('button', { name: /Cube/ }).click();
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('cube');
});

test('shows the preview first on a slow network, then the sharp image', async ({ page }) => {
  await page.route('**/fixtures/equirect.jpg', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await openViewer(page, { wait: false });
  await expect
    .poll(() => page.evaluate(() => window.pk.events.map((e) => e.type)))
    .toContain('ready');
  const types = await page.evaluate(() => window.pk.events.map((e) => e.type));
  expect(types).not.toContain('sceneload');
  // The blurred preview is on screen, the right way round.
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 0, pitch: -30, fov: 60 }));
  await settle(page);
  expect(faceOf(await colorAt(page, 320, 200))).toBe('front');
  await page.evaluate(() => window.pk.ready);
});

test('reports CORS_BLOCKED for a cross-origin image without CORS headers', async ({ page }) => {
  await page.route('**/tours/cors.json', (route) =>
    route.fulfill({
      json: {
        version: 1,
        scenes: {
          a: {
            source: {
              type: 'equirect',
              // Another origin, served without Access-Control-Allow-Origin (see scripts/serve.mjs).
              url: 'http://127.0.0.1:4173/nocors/apps/demo/public/fixtures/equirect.jpg',
            },
          },
        },
      },
    }),
  );
  await openViewer(page, { tour: 'tours/cors.json', wait: false });
  await expect.poll(() => errorCodes(page)).toContain('CORS_BLOCKED');
});
