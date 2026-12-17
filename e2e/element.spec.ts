import { test, type Page } from '@playwright/test';
import { eventTypes, expect, openElement } from './helpers';

const el = (page: Page) => page.locator('pano-tour');

test('shows the first scene from one tag and sends DOM events', async ({ page }) => {
  await openElement(page);
  await expect(el(page).locator('canvas')).toBeVisible();
  const events = await page.evaluate(() => window.pk.events.map((e) => [e.type, e.dom]));
  expect(events).toContainEqual(['ready', true]);
  expect(events).toContainEqual(['scenechange', true]);
  await expect(el(page)).toHaveAttribute('scene', 'equirect');
});

test('the scene attribute shows the current scene and changes it', async ({ page }) => {
  await openElement(page);
  await el(page).getByRole('button', { name: 'Go to Cube' }).click();
  await expect(el(page)).toHaveAttribute('scene', 'cube');
  await page.evaluate(() => window.pk.el!.setAttribute('scene', 'partial'));
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('partial');
});

test('starts at the scene in the attribute', async ({ page }) => {
  await openElement(page, { scene: 'cube' });
  expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe('cube');
});

test('preventDefault() on the DOM event cancels a hotspot', async ({ page }) => {
  await openElement(page);
  await page.evaluate(() =>
    window.pk.el!.addEventListener('hotspotclick', (e) => e.preventDefault()),
  );
  await el(page).getByRole('button', { name: 'Go to Cube' }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe('equirect');
});

test('loads a tour from another origin only with allow-cross-origin', async ({ page }) => {
  const src = 'http://127.0.0.1:4173/apps/demo/test/tours/simple.json';
  await openElement(page, { src }, false);
  await expect
    .poll(() => page.evaluate(() => window.pk.events.map((e) => e.detail)))
    .toContainEqual(expect.objectContaining({ code: 'CORS_BLOCKED', url: src }));
  expect(await page.evaluate(() => window.pk.viewer.getTour())).toBeNull();

  await openElement(page, { src, cors: '' });
  expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe('room');
});

test('loads modules only when the tour asks for them', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  await openElement(page, { src: 'tours/simple.json', ui: 'none' });
  expect(urls.some((u) => u.endsWith('/multires.js'))).toBe(false);
  expect(urls.some((u) => u.endsWith('/ui.js'))).toBe(false);
  expect(await el(page).locator('.pk-ui').count()).toBe(0);

  urls.length = 0;
  await openElement(page, { scene: 'multires' });
  expect(urls.some((u) => u.endsWith('/multires.js'))).toBe(true);
  expect(urls.some((u) => u.endsWith('/ui.js'))).toBe(true);
});

test('ui="minimal" shows only the full-screen button', async ({ page }) => {
  await openElement(page, { ui: 'minimal' });
  await expect(el(page).locator('.pk-ui')).toHaveCount(1);
  await expect(el(page).getByRole('button', { name: 'Full screen' })).toBeVisible();
  await expect(el(page).getByRole('navigation')).toHaveCount(0);
});

test('lang="fr" gives French labels', async ({ page }) => {
  await openElement(page, { lang: 'fr' });
  await expect(el(page).getByRole('button', { name: 'Zoom avant' })).toBeVisible();
  await expect(el(page).getByRole('button', { name: 'Aller à Cube' })).toBeAttached();
  await expect(el(page).locator('[role="region"]')).toHaveAttribute(
    'aria-roledescription',
    'visionneuse 360°',
  );
});

test('changing src loads the new tour', async ({ page }) => {
  await openElement(page);
  await page.evaluate(() => window.pk.el!.setAttribute('src', 'tours/simple.json'));
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('room');
  await expect(el(page)).toHaveAttribute('scene', 'room');
});

test('a tour that cannot be fetched shows Retry', async ({ page }) => {
  await openElement(page, { src: 'tours/missing.json' }, false);
  await expect(el(page).getByRole('button', { name: 'Retry' })).toBeVisible();
  expect(await eventTypes(page)).toContain('error');
});

test('removing the element destroys the viewer', async ({ page }) => {
  await openElement(page);
  const left = await page.evaluate(() => {
    const e = window.pk.el!;
    const v = e.viewer!;
    e.remove();
    return { viewer: e.viewer, nodes: e.shadowRoot!.childNodes.length, stats: v.getStats() };
  });
  expect(left.viewer).toBeNull();
  expect(left.nodes).toBe(0);
  expect(left.stats).toMatchObject({ listeners: 0, observers: 0, timers: 0, textures: 0 });
});

test('the autorotate attribute turns the view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openElement(page, { autorotate: '' });
  const a = await page.evaluate(() => window.pk.viewer.getView().yaw);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.pk.viewer.getView().yaw)).toBeGreaterThan(a);
  await page.evaluate(() => window.pk.el!.removeAttribute('autorotate'));
  const b = await page.evaluate(() => window.pk.viewer.getView().yaw);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.pk.viewer.getView().yaw)).toBe(b);
});

test('works when imported during server rendering', async () => {
  // Importing must not touch window or document.
  const g = globalThis as Record<string, unknown>;
  expect(g.window).toBeUndefined();
  await import('../packages/panokit/dist/element.js');
  await import('../packages/panokit/dist/index.js');
  await import('../packages/panokit/dist/ui.js');
  await import('../packages/panokit/dist/multires.js');
});
