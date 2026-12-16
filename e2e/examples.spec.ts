import { readFileSync } from 'node:fs';
import { test, type Page } from '@playwright/test';
import type { Viewer } from '../packages/panokit/src/index';
import { expect } from './helpers';

const DIST = new URL('../packages/panokit/dist/', import.meta.url);

/** Serves the local build for the jsDelivr URL in the plain HTML example, chunks included. */
async function localCdn(page: Page): Promise<string[]> {
  const files: string[] = [];
  await page.route('https://cdn.jsdelivr.net/npm/panokit@0/dist/**', (route) => {
    const name = new URL(route.request().url()).pathname.split('/dist/')[1]!;
    files.push(name);
    return route.fulfill({
      body: readFileSync(new URL(name, DIST)),
      headers: {
        'content-type': 'text/javascript; charset=utf-8',
        'access-control-allow-origin': '*',
      },
    });
  });
  return files;
}

/** Activates a hotspot from the keyboard, wherever it is on the panorama. */
async function go(page: Page, name: string): Promise<void> {
  const b = page.locator('pano-tour').getByRole('button', { name });
  await b.focus();
  await b.press('Enter');
}

test('plain HTML: one tag from the CDN shows the three-scene tour', async ({ page }) => {
  const files = await localCdn(page);
  await page.goto('/examples/plain-html/');
  await expect(page.locator('#scene')).toHaveText('Lobby');
  expect(files[0]).toBe('element.js');
  // panokit/ui comes from the CDN on demand, beside element.js.
  await expect(
    page.locator('pano-tour').getByRole('button', { name: /full screen/i }),
  ).toBeVisible();
  expect(files).toContain('ui.js');

  await go(page, 'Go to Deluxe king room');
  await expect(page.locator('#scene')).toHaveText('Deluxe king room');
  await go(page, 'Go to Lobby');
  await go(page, 'Go to Terrace');
  await expect(page.locator('#scene')).toHaveText('Terrace');
  await expect(page.locator('pano-tour')).toHaveAttribute('scene', 'terrace');
});

test('React 19: props set the scene and on<event> props get the events', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/react/dist/');
  const tour = page.locator('pano-tour');
  const rooms = page.getByRole('navigation', { name: 'Rooms' });
  await expect(page.getByText('Scenes shown: 1')).toBeVisible();
  await expect(tour).toHaveAttribute('scene', 'lobby');

  await rooms.getByRole('button', { name: 'Terrace' }).click();
  await expect(page.getByText('Now showing Terrace.')).toBeVisible();
  await expect
    .poll(() => tour.evaluate((el) => (el as HTMLElement & { viewer: Viewer }).viewer.getScene()))
    .toBe('terrace');

  // A hotspot inside the tour changes the React state back.
  await go(page, 'Go to Lobby');
  await expect(rooms.getByRole('button', { name: 'Lobby' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByText('Scenes shown: 3')).toBeVisible();
  expect(errors).toEqual([]);
});
