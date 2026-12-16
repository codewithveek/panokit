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
