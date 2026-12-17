import { test, type Page } from '@playwright/test';
import { eventTypes, expect, openViewer, region, settle, view } from './helpers';

// The test viewer is 640 × 400 at the top left of the page. fov 90 across 400 px: f = 200 px.
const CX = 320;
const CY = 200;

async function setView(page: Page, v: { yaw?: number; pitch?: number; fov?: number }) {
  await page.evaluate((v) => window.pk.viewer.setView(v), v);
  await settle(page);
}

/** Sends pointer events straight to the canvas, so every engine can test multi-touch. */
async function touch(page: Page, type: string, points: { id: number; x: number; y: number }[]) {
  await page.evaluate(
    ({ type, points }) => {
      const c = document.querySelector('#viewer')!.shadowRoot!.querySelector('canvas')!;
      for (const p of points)
        c.dispatchEvent(
          new PointerEvent(type, {
            pointerId: p.id,
            pointerType: 'touch',
            isPrimary: p.id === 1,
            clientX: p.x,
            clientY: p.y,
            bubbles: true,
            cancelable: true,
            composed: true,
          }),
        );
    },
    { type, points },
  );
}

test.beforeEach(async ({ page }) => {
  await openViewer(page, { tour: 'tours/visual.json' });
  await setView(page, { yaw: 0, pitch: 0, fov: 90 });
});

test('drag keeps the point under the pointer', async ({ page }) => {
  await page.mouse.move(CX, CY);
  await page.mouse.down();
  await page.mouse.move(CX + 100, CY - 60, { steps: 10 });
  // Hold still before letting go, so there is no fling.
  await page.waitForTimeout(250);
  await page.mouse.up();
  await settle(page);
  const v = await view(page);
  // The view centre was dragged to (420, 140): the centre now looks 100 px left and 60 px down.
  expect(v.yaw).toBeCloseTo(-Math.atan2(100, Math.hypot(200, 60)) * (180 / Math.PI), 0);
  expect(v.pitch).toBeLessThan(-15);
  expect(await eventTypes(page)).toEqual(
    expect.arrayContaining(['interactionstart', 'interactionend']),
  );
});

test('a fast drag keeps turning after release (inertia), then stops', async ({ page }) => {
  // Moves 16 ms apart, timed inside the page: driving the mouse from the test is too slow
  // for a flick on some machines.
  const atRelease = await page.evaluate(async () => {
    const c = document.querySelector('#viewer')!.shadowRoot!.querySelector('canvas')!;
    const send = (type: string, x: number) =>
      c.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: 'touch',
          isPrimary: true,
          clientX: x,
          clientY: 200,
          bubbles: true,
          composed: true,
        }),
      );
    const wait = () => new Promise((r) => setTimeout(r, 16));
    send('pointerdown', 320);
    for (let i = 1; i <= 8; i++) {
      await wait();
      send('pointermove', 320 - i * 20);
    }
    await wait();
    send('pointerup', 160);
    return window.pk.viewer.getView().yaw;
  });
  await settle(page);
  const end = (await view(page)).yaw;
  expect(end).toBeGreaterThan(atRelease + 1);
  // It stops: the view no longer changes.
  await page.waitForTimeout(300);
  expect((await view(page)).yaw).toBe(end);
});

test('pinch zooms with two fingers', async ({ page }) => {
  await touch(page, 'pointerdown', [
    { id: 1, x: CX - 50, y: CY },
    { id: 2, x: CX + 50, y: CY },
  ]);
  for (let i = 1; i <= 5; i++)
    await touch(page, 'pointermove', [
      { id: 1, x: CX - 50 - i * 10, y: CY },
      { id: 2, x: CX + 50 + i * 10, y: CY },
    ]);
  await touch(page, 'pointerup', [
    { id: 1, x: CX - 100, y: CY },
    { id: 2, x: CX + 100, y: CY },
  ]);
  await settle(page);
  // Fingers twice as far apart: tan(fov / 2) halves.
  const v = await view(page);
  expect(Math.tan((v.fov * Math.PI) / 360)).toBeCloseTo(0.5, 2);
});

test('the wheel zooms only when the viewer has focus (smart mode)', async ({ page }) => {
  await page.evaluate(() => {
    document.body.style.height = '3000px';
    window.scrollTo(0, 0);
  });
  await page.mouse.move(CX, CY);
  await page.mouse.wheel(0, 200);
  await expect(page.locator('#viewer .pk-hint')).toHaveClass(/pk-on/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  expect((await view(page)).fov).toBe(90);

  await page.evaluate(() => window.scrollTo(0, 0));
  await region(page).focus();
  await page.mouse.wheel(0, -200);
  await settle(page);
  expect((await view(page)).fov).toBeLessThan(80);
});

test('Ctrl + wheel zooms without focus', async ({ page }) => {
  await page.mouse.move(CX, CY);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 100);
  await page.keyboard.up('Control');
  await settle(page);
  expect((await view(page)).fov).toBeGreaterThan(95);
});

test('keyboard: arrows look around, + zooms, Home goes back', async ({ page }) => {
  await region(page).focus();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down('+');
  await page.waitForTimeout(300);
  await page.keyboard.up('+');
  await settle(page);
  const v = await view(page);
  expect(v.yaw).toBeGreaterThan(10);
  expect(v.pitch).toBeGreaterThan(5);
  expect(v.fov).toBeLessThan(85);
  await page.keyboard.press('Home');
  await settle(page);
  expect(await view(page)).toEqual({ yaw: 0, pitch: 0, fov: 90 });
});

test('Tab is never captured', async ({ page }) => {
  // Something to tab to after the viewer. Past the last element of a page, a browser with a
  // window (Firefox on CI) moves focus into its toolbar, and the page keeps its focused element.
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'after';
    b.textContent = 'After the viewer';
    document.querySelector('#viewer')!.after(b);
  });
  await region(page).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#after')).toBeFocused();
});

test('double-click zooms in one step towards the point', async ({ page }) => {
  await page.mouse.dblclick(CX + 100, CY);
  await settle(page);
  const v = await view(page);
  expect(v.fov).toBeCloseTo(63, 0);
  expect(v.yaw).toBeGreaterThan(5);
});

test('lookAt() turns to a view and resolves', async ({ page }) => {
  await page.evaluate(() => window.pk.viewer.lookAt({ yaw: 120, pitch: 10, fov: 60 }));
  const v = await view(page);
  expect(v.yaw).toBeCloseTo(120, 5);
  expect(v.pitch).toBeCloseTo(10, 5);
  expect(v.fov).toBeCloseTo(60, 5);
});

test('limits hold during a drag', async ({ page }) => {
  await page.mouse.move(CX, CY);
  await page.mouse.down();
  await page.mouse.move(CX, CY + 1000, { steps: 10 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await settle(page);
  expect((await view(page)).pitch).toBeLessThanOrEqual(90);
});

test('auto-rotate turns the view and pauses on input', async ({ page }) => {
  await page.evaluate(() => window.pk.viewer.startAutorotate());
  await page.waitForTimeout(600);
  const a = (await view(page)).yaw;
  expect(a).not.toBe(0);
  await page.mouse.move(CX, CY);
  await page.mouse.down();
  const b = (await view(page)).yaw;
  await page.waitForTimeout(400);
  expect((await view(page)).yaw).toBe(b);
  await page.mouse.up();
  await page.evaluate(() => window.pk.viewer.stopAutorotate());
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('auto-rotate stays off', async ({ page }) => {
    await page.evaluate(() => window.pk.viewer.startAutorotate());
    await page.waitForTimeout(500);
    expect((await view(page)).yaw).toBe(0);
  });
});
