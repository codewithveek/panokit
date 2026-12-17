import AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { errorCodes, eventTypes, expect, openViewer, region, settle } from './helpers';

const hotspot = (page: Page, name: string | RegExp) =>
  page
    .locator('#viewer')
    .getByRole('button', { name })
    .or(page.locator('#viewer').getByRole('link', { name }));

test('a scene hotspot changes the scene', async ({ page }) => {
  await openViewer(page);
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 30, pitch: -10 }));
  await settle(page);
  await hotspot(page, 'Go to Cube').click();
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('cube');
  await expect
    .poll(() => eventTypes(page))
    .toEqual(expect.arrayContaining(['hotspotclick', 'scenechange', 'sceneload']));
  const types = await eventTypes(page);
  expect(types.indexOf('hotspotclick')).toBeLessThan(types.lastIndexOf('scenechange'));
  // The new scene's hotspots replace the old ones.
  await expect(hotspot(page, 'Go to Partial')).toHaveCount(1);
  await expect(hotspot(page, 'Go to Cube')).toHaveCount(0);
});

test('preventDefault() on hotspotclick keeps the scene', async ({ page }) => {
  await openViewer(page);
  await page.evaluate(() => window.pk.viewer.on('hotspotclick', (e) => e.preventDefault()));
  await page.evaluate(() => window.pk.viewer.setView({ yaw: 30, pitch: -10 }));
  await settle(page);
  await hotspot(page, 'Go to Cube').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe('equirect');
});

test('hotspots have names, roles and a yaw-ordered tab order', async ({ page }) => {
  await openViewer(page);
  const link = hotspot(page, 'Website (opens in a new tab)');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link).toHaveAttribute('href', 'https://example.com/');
  await expect(hotspot(page, 'About About')).toHaveCount(1);
  // Tab from the viewer goes through the hotspots from left to right of the view.
  await region(page).focus();
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    names.push(
      await page.evaluate(() => {
        const a = document.querySelector('#viewer')!.shadowRoot!.activeElement as HTMLElement;
        return a.getAttribute('aria-label') || a.textContent || '';
      }),
    );
  }
  expect(names).toEqual(['About About', 'Go to Cube', 'Website (opens in a new tab)']);
});

test('Enter on a focused hotspot activates it, and a hidden one turns into view', async ({
  page,
}) => {
  await openViewer(page);
  await page.evaluate(() => window.pk.viewer.setView({ yaw: -150 }));
  await settle(page);
  await hotspot(page, 'Go to Cube').focus();
  // Focus turns the view towards the hotspot.
  await expect
    .poll(async () => (await page.evaluate(() => window.pk.viewer.getView())).yaw)
    .toBeCloseTo(30, 0);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('cube');
});

test('loadScene() with an unknown id reports SCENE_NOT_FOUND and stays', async ({ page }) => {
  await openViewer(page);
  await page.evaluate(() => window.pk.viewer.loadScene('nope').catch(() => {}));
  await expect.poll(() => errorCodes(page)).toContain('SCENE_NOT_FOUND');
  expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe('equirect');
});

test('crossfade and zoom transitions end on the new scene', async ({ page }) => {
  await openViewer(page);
  for (const type of ['crossfade', 'zoom', 'fade'] as const) {
    const next =
      (await page.evaluate(() => window.pk.viewer.getScene())) === 'cube' ? 'equirect' : 'cube';
    await page.evaluate((a) => window.pk.viewer.loadScene(a.id, { transition: { type: a.type } }), {
      id: next,
      type,
    });
    await settle(page);
    expect(await page.evaluate(() => window.pk.viewer.getScene())).toBe(next);
  }
});

test('a missing tour shows a message with a retry button', async ({ page }) => {
  await openViewer(page, { tour: 'tours/missing.json', wait: false });
  await expect.poll(() => errorCodes(page)).toContain('TOUR_FETCH_FAILED');
  const msg = page.locator('#viewer [role="alert"]');
  await expect(msg).toContainText('The tour could not be loaded.');
  await page.route('**/tours/missing.json', (r) =>
    r.fulfill({
      json: {
        version: 1,
        scenes: { a: { source: { type: 'equirect', url: '../../public/fixtures/equirect.jpg' } } },
      },
    }),
  );
  await msg.getByRole('button', { name: 'Retry' }).click();
  await page.evaluate(() => window.pk.ready);
  await expect(msg).toBeHidden();
});

test('an invalid tour shows a message', async ({ page }) => {
  await page.route('**/tours/bad.json', (r) => r.fulfill({ json: { version: 1, scenes: {} } }));
  await openViewer(page, { tour: 'tours/bad.json', wait: false });
  await expect.poll(() => errorCodes(page)).toEqual(['TOUR_INVALID']);
  await expect(page.locator('#viewer [role="alert"]')).toContainText(
    'This tour file is not valid.',
  );
});

test('hotspots can be added, changed and removed from code', async ({ page }) => {
  await openViewer(page);
  await page.evaluate(() =>
    window.pk.viewer.addHotspot({ id: 'new', type: 'info', yaw: 0, pitch: 0, label: 'Spa' }),
  );
  await expect(hotspot(page, 'About Spa')).toHaveCount(1);
  await page.evaluate(() => window.pk.viewer.updateHotspot('new', { label: 'Gym' }));
  await expect(hotspot(page, 'About Gym')).toHaveCount(1);
  await page.evaluate(() => window.pk.viewer.removeHotspot('new'));
  await expect(hotspot(page, /Gym/)).toHaveCount(0);
});

test('moving a hotspot from code keeps its element and focus', async ({ page }) => {
  await openViewer(page);
  await page.evaluate(() =>
    window.pk.viewer.addHotspot({ id: 'm', type: 'info', yaw: 0, pitch: 0, label: 'Desk' }),
  );
  const el = hotspot(page, 'About Desk');
  await el.focus();
  const x0 = (await el.boundingBox())!.x;
  const same = await page.evaluate(async () => {
    const root = document.querySelector('#viewer')!.shadowRoot!;
    const before = root.querySelector('[data-id="m"]');
    window.pk.viewer.updateHotspot('m', { yaw: 10, pitch: 2 });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const after = root.querySelector('[data-id="m"]');
    return before === after && root.activeElement === after;
  });
  expect(same).toBe(true);
  await expect.poll(async () => (await el.boundingBox())!.x).toBeGreaterThan(x0 + 5);
});

test('debug mode shows yaw and pitch and copies a hotspot snippet', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Clipboard permissions are Chromium-only in Playwright.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openViewer(page, { build: 'dev', debug: true, tour: 'tours/visual.json' });
  await page.mouse.move(320, 200);
  await expect(page.locator('#viewer .pk-dbg')).toContainText('yaw 0.0 pitch 0.0');
  await page.mouse.click(420, 200);
  await expect(page.locator('#viewer .pk-dbg')).toContainText('"type":"info"');
  const snippet = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(snippet.yaw).toBeCloseTo(26.6, 0);
  expect(snippet.pitch).toBe(0);
});

test('destroy() leaves nothing behind', async ({ page }) => {
  await openViewer(page, { build: 'dev' });
  const before = await page.evaluate(() => window.pk.viewer.getStats());
  expect(before.textures).toBeGreaterThan(0);
  expect(before.listeners).toBeGreaterThan(0);
  const after = await page.evaluate(() => {
    window.pk.viewer.destroy();
    window.pk.viewer.destroy(); // safe twice
    return window.pk.viewer.getStats();
  });
  expect(after).toMatchObject({ listeners: 0, observers: 0, timers: 0, nodes: 0, textures: 0 });
  expect(
    await page.evaluate(() => document.querySelector('#viewer')!.shadowRoot!.childNodes.length),
  ).toBe(0);
});

test('50 scene changes do not grow textures or the heap', async ({ page, browserName }) => {
  // Fifty scene loads: with software WebGL at a pixel ratio of 2 (WebKit's desktop profile),
  // that can take longer than the default 30 s.
  test.slow();
  await openViewer(page);
  const change = (n: number) =>
    page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) {
        const id = window.pk.viewer.getScene() === 'cube' ? 'equirect' : 'cube';
        await window.pk.viewer.loadScene(id, { transition: { type: 'none' } });
        await new Promise((r) => requestAnimationFrame(r));
      }
    }, n);
  const heap = async () => {
    if (browserName !== 'chromium') return 0;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize;
  };
  // loadScene resolves once the preview shows: wait for the sharp image too.
  const sharp = () =>
    page.waitForFunction(() => {
      const e = window.pk.events;
      const i = e.findLastIndex((x) => x.type === 'scenechange');
      return e.slice(i).some((x) => x.type === 'sceneload');
    });
  await change(10);
  await sharp();
  await settle(page);
  const t0 = (await page.evaluate(() => window.pk.viewer.getStats())).textures;
  const h0 = await heap();
  await change(40);
  await sharp();
  await settle(page);
  expect((await page.evaluate(() => window.pk.viewer.getStats())).textures).toBeLessThanOrEqual(t0);
  if (browserName === 'chromium') expect(await heap()).toBeLessThan(h0 * 1.2 + 2e6);
});

test('the test page has no serious accessibility issues', async ({ page }) => {
  await openViewer(page);
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});
