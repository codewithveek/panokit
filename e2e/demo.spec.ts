import AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { expect } from './helpers';

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('pano-tour')).toHaveAttribute('scene', 'lobby');
  expect(errors).toEqual([]);
});

const tour = (page: Page) => page.locator('pano-tour');

test('the hotel demo opens in the tiled lobby', async ({ page }) => {
  await expect(page).toHaveTitle(/Harbor Light/);
  await expect(tour(page)).toHaveAttribute('scene', 'lobby');
  await expect(
    tour(page).getByRole('navigation', { name: 'Scenes' }).getByRole('button'),
  ).toHaveText(['Lobby', 'Deluxe king room', 'Ocean suite', 'Twin room', 'Terrace']);
});

test('walks from the lobby to a room and back', async ({ page }) => {
  await tour(page).getByRole('button', { name: 'Go to Ocean suite' }).focus();
  await page.keyboard.press('Enter');
  await expect(tour(page)).toHaveAttribute('scene', 'ocean-suite');
  await tour(page).getByRole('button', { name: 'Go to Lobby' }).focus();
  await page.keyboard.press('Enter');
  await expect(tour(page)).toHaveAttribute('scene', 'lobby');
});

test('the demo page has no serious accessibility issues', async ({ page }) => {
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});

test('shows availability from the mock server and books a room', async ({ page }) => {
  const day = (n: number) => {
    const t = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
    return new Date(Date.parse(t + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  };
  await tour(page).getByLabel('Check-in').fill(day(7));
  await tour(page).getByLabel('Check-out').fill(day(9));
  const chips = tour(page).getByRole('navigation', { name: 'Scenes' });
  await expect(chips.getByRole('button', { name: 'Ocean suite, Only 2 left' })).toBeVisible();
  await expect(chips.getByRole('button', { name: 'Twin room, Sold out' })).toBeVisible();

  await tour(page).getByRole('button', { name: 'Go to Deluxe king room' }).focus();
  await page.keyboard.press('Enter');
  await expect(tour(page)).toHaveAttribute('scene', 'deluxe-king');
  // The hash plugin keeps the scene in the address, so Back works.
  await expect(page).toHaveURL(/#deluxe-king$/);
  // The room's info hotspot may be behind the guest: use the keyboard.
  await tour(page).locator('[data-id=about]').focus();
  await page.keyboard.press('Enter');
  const card = tour(page).getByRole('dialog');
  await expect(card).toContainText('Available · ₦185,000 per night · 2 nights');
  const popup = page.waitForEvent('popup');
  await card.getByRole('button', { name: 'Book this room' }).click();
  const booking = await popup;
  await expect(booking).toHaveURL(
    new RegExp(`/apps/demo/booking\\.html\\?room=deluxe-king&in=${day(7)}&out=${day(9)}$`),
  );
  await expect(booking.locator('#summary')).toContainText('deluxe-king');

  await page.goBack();
  await expect(tour(page)).toHaveAttribute('scene', 'lobby');
});
