import AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { expect, openViewer, settle, view } from './helpers';

const vw = (page: Page) => page.locator('#viewer');
const open = (page: Page, o: Parameters<typeof openViewer>[1] = {}) =>
  openViewer(page, { modules: 'ui', ...o });

test('zoom buttons change the field of view', async ({ page }) => {
  await open(page);
  const fov = (await view(page)).fov;
  await vw(page).getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await view(page)).fov).toBeCloseTo(fov * 0.7, 1);
  await settle(page);
  await vw(page).getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => (await view(page)).fov).toBeCloseTo(fov, 1);
});

test('the full-screen button toggles and says so', async ({ page }) => {
  await open(page);
  const b = vw(page).getByRole('button', { name: 'Full screen' });
  await expect(b).toHaveAttribute('aria-pressed', 'false');
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.pk.viewer.isFullscreen())).toBe(true);
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed', 'false');
});

test('an info hotspot opens the card; Escape closes it and gives focus back', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.pk.viewer.setView({ yaw: -40, pitch: 0 }));
  await settle(page);
  const about = vw(page).getByRole('button', { name: 'About About' });
  await about.click();
  const card = vw(page).getByRole('dialog', { name: 'About' });
  await expect(card).toBeVisible();
  await expect(card).toBeFocused();
  await expect(card.getByText('A grid.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(about).toBeFocused();

  // The close button works too.
  await about.click();
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toBeHidden();
});

test('the card closes when the scene changes', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.pk.viewer.setView({ yaw: -40, pitch: 0 }));
  await settle(page);
  await vw(page).getByRole('button', { name: 'About About' }).click();
  await page.evaluate(() => window.pk.viewer.loadScene('cube'));
  await expect(vw(page).getByRole('dialog')).toBeHidden();
});

test('scene chips change the scene and mark the current one', async ({ page }) => {
  await open(page);
  const nav = vw(page).getByRole('navigation', { name: 'Scenes' });
  await expect(nav.getByRole('button')).toHaveText(['Equirect', 'Cube', 'Partial', 'Multires']);
  await expect(nav.getByRole('button', { name: 'Equirect' })).toHaveAttribute('aria-current');
  await nav.getByRole('button', { name: 'Cube' }).click();
  await expect.poll(() => page.evaluate(() => window.pk.viewer.getScene())).toBe('cube');
  await expect(nav.getByRole('button', { name: 'Cube' })).toHaveAttribute('aria-current');
  await expect(nav.getByRole('button', { name: 'Equirect' })).not.toHaveAttribute('aria-current');
});

test('a tour with one scene has no scene list', async ({ page }) => {
  await open(page, { tour: 'tours/simple.json' });
  await expect(vw(page).getByRole('navigation')).toBeHidden();
});

test('minimal controls: full screen only', async ({ page }) => {
  await page.goto('/apps/demo/test/viewer.html?modules=ui&ui=' + '{"controls":"minimal"}');
  await page.waitForFunction(() => !!window.pk);
  await page.evaluate(() => window.pk.ready);
  await expect(vw(page).locator('.pk-ui')).toHaveCount(1);
  await expect(vw(page).getByRole('navigation')).toHaveCount(0);
});

test('theme properties and ::part() style the viewer from the page', async ({ page }) => {
  await open(page);
  const chip = vw(page).getByRole('button', { name: 'Equirect' });
  await expect(chip).toHaveCSS('background-color', 'rgb(37, 99, 235)');
  await page.evaluate(() =>
    document.getElementById('viewer')!.style.setProperty('--pano-accent', 'rgb(1, 2, 3)'),
  );
  await expect(chip).toHaveCSS('background-color', 'rgb(1, 2, 3)');

  await page.evaluate(() => document.body.classList.add('parts'));
  await expect(vw(page).locator('[part~="hotspot"]').first()).toHaveCSS(
    'outline-color',
    'rgb(0, 255, 0)',
  );
  await expect(vw(page).locator('[part~="controls"]').first()).toHaveCSS(
    'outline-color',
    'rgb(0, 0, 255)',
  );
  await page.evaluate(() => window.pk.viewer.setView({ yaw: -40, pitch: 0 }));
  await settle(page);
  await vw(page).getByRole('button', { name: 'About About' }).click();
  await expect(vw(page).getByRole('dialog')).toHaveCSS('outline-color', 'rgb(255, 0, 0)');
});

test('page styles do not leak into the viewer', async ({ page }) => {
  await open(page);
  // test.css sets 16px on body; the viewer sets its own font size.
  await expect(vw(page).getByRole('button', { name: 'Cube', exact: true })).toHaveCSS(
    'font-size',
    '14px',
  );
});

test('French strings come with the ui module', async ({ page }) => {
  await open(page, { lang: 'fr-CA' });
  await expect(vw(page).getByRole('button', { name: 'Zoom arrière' })).toBeVisible();
  await expect(vw(page).getByRole('navigation', { name: 'Scènes' })).toBeVisible();
  await expect(vw(page).locator('[role="region"]')).toHaveAttribute('aria-label', 'Fixtures');
  await expect(vw(page).locator('#pk-k')).toHaveText(/Faites glisser/);
});

test('no serious or critical accessibility issues with the card open', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.pk.viewer.setView({ yaw: -40, pitch: 0 }));
  await settle(page);
  await vw(page).getByRole('button', { name: 'About About' }).click();
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});
