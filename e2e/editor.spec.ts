import AxeBuilder from '@axe-core/playwright';
import { test, type Page } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Tour } from '../packages/panokit/src/index';
import { expect } from './helpers';

// The hotspot editor (`npx @panokit/editor`), run on a copy of a small tour folder.

const ROOT = resolve(import.meta.dirname, '..');
const FIX = join(ROOT, 'apps/demo/public/fixtures');

interface Editor {
  url: string;
  dir: string;
  tour(): Promise<Tour>;
}

/** Starts the editor on a new folder; `files` sets it up. Stops it after the test. */
async function editor(
  page: Page,
  files: (dir: string) => Promise<void>,
  onStop: (fn: () => Promise<void>) => void,
): Promise<Editor> {
  const dir = await mkdtemp(join(tmpdir(), 'panokit-editor-e2e-'));
  await files(dir);
  const p = spawn(process.execPath, [
    join(ROOT, 'apps/editor/dist/server.js'),
    dir,
    '--port',
    '0',
    '--no-open',
  ]);
  const url = await new Promise<string>((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => {
      out += d;
      const m = /http:\/\/127\.0\.0\.1:\d+\//.exec(out);
      if (m) ok(m[0]);
    });
    p.on('exit', (code) => fail(new Error(`editor exited with ${code}: ${out}`)));
  });
  onStop(async () => {
    p.kill();
    await rm(dir, { recursive: true, force: true });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  onStop(async () => expect(errors).toEqual([]));
  await page.goto(url);
  return {
    url,
    dir,
    tour: async () => JSON.parse(await readFile(join(dir, 'tour.json'), 'utf8')) as Tour,
  };
}

/** A tour with two equirect scenes. */
async function twoRooms(dir: string): Promise<void> {
  await copyFile(join(FIX, 'equirect.jpg'), join(dir, 'room.jpg'));
  await copyFile(join(FIX, 'equirect.jpg'), join(dir, 'hall.jpg'));
  await copyFile(join(FIX, 'equirect-preview.jpg'), join(dir, 'preview.jpg'));
  const tour: Tour = {
    version: 1,
    title: 'Two rooms',
    firstScene: 'room',
    scenes: {
      room: {
        title: 'Room',
        source: { type: 'equirect', url: 'room.jpg', preview: 'preview.jpg' },
      },
      hall: {
        title: 'Hall',
        source: { type: 'equirect', url: 'hall.jpg', preview: 'preview.jpg' },
      },
    },
  };
  await writeFile(join(dir, 'tour.json'), JSON.stringify(tour, null, 2));
}

const stops: (() => Promise<void>)[] = [];
test.afterEach(async () => {
  for (const fn of stops.splice(0)) await fn();
});
const open = (page: Page, files = twoRooms) => editor(page, files, (fn) => stops.push(fn));

const viewer = (page: Page) => page.locator('#viewer');
const inspector = (page: Page) => page.getByRole('complementary');

async function ready(page: Page): Promise<void> {
  await expect(viewer(page).locator('canvas')).toBeVisible();
  // Let the first frames draw, so the view has its size.
  await page.waitForTimeout(300);
}

/** Centre of an element, in page pixels. */
async function centre(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function viewerCentre(page: Page): Promise<{ x: number; y: number }> {
  return centre(page, '#viewer');
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Save tour.json' }).click();
  await expect(page.locator('#status')).toContainText('Saved tour.json');
}

test('opens the tour and lists its scenes', async ({ page }) => {
  await open(page);
  await ready(page);
  const scenes = page.getByRole('navigation', { name: 'Tour scenes' });
  await expect(scenes.getByRole('listitem')).toHaveCount(2);
  await expect(scenes.getByRole('button', { name: /^Room/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByLabel('Tour title')).toHaveValue('Two rooms');
  await expect(inspector(page).getByLabel('Title')).toHaveValue('Room');
  await scenes.getByRole('button', { name: /^Hall/ }).click();
  await expect(inspector(page).getByLabel('Title')).toHaveValue('Hall');
});

test('a click adds a hotspot where you click, and a drag moves it', async ({ page }) => {
  const ed = await open(page);
  await ready(page);
  await page.getByRole('button', { name: 'Add hotspot' }).click();
  await expect(page.getByRole('button', { name: 'Add hotspot' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const c = await viewerCentre(page);
  await page.mouse.click(c.x + 120, c.y - 60);
  const hs = viewer(page).locator('[data-id="hotspot-1"]');
  await expect(hs).toBeVisible();
  await expect(inspector(page).getByRole('heading', { name: 'Hotspot' })).toBeVisible();
  // The hotspot sits where the click was.
  let at = await centre(page, '#viewer [data-id="hotspot-1"]');
  expect(Math.abs(at.x - (c.x + 120))).toBeLessThan(3);
  expect(Math.abs(at.y - (c.y - 60))).toBeLessThan(3);
  const yaw = Number(await inspector(page).getByLabel('Yaw').inputValue());
  expect(yaw).toBeGreaterThan(5);
  expect(Number(await inspector(page).getByLabel('Pitch').inputValue())).toBeGreaterThan(3);

  await page.keyboard.type('Front desk');
  await inspector(page).getByLabel('Text').fill('Open all night.');

  // Drag it to the left of the centre.
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 100, at.y, { steps: 5 });
  await page.mouse.move(c.x - 150, c.y + 20, { steps: 5 });
  await page.mouse.up();
  at = await centre(page, '#viewer [data-id="hotspot-1"]');
  expect(Math.abs(at.x - (c.x - 150))).toBeLessThan(3);
  expect(Math.abs(at.y - (c.y + 20))).toBeLessThan(3);
  const moved = Number(await inspector(page).getByLabel('Yaw').inputValue());
  expect(moved).toBeLessThan(0);

  await save(page);
  const t = await ed.tour();
  expect(t.scenes.room.hotspots).toEqual([
    {
      id: 'hotspot-1',
      type: 'info',
      yaw: moved,
      pitch: Number(await inspector(page).getByLabel('Pitch').inputValue()),
      label: 'Front desk',
      text: 'Open all night.',
    },
  ]);
});

test('a scene hotspot gets its target and an arrival view picked in that scene', async ({
  page,
}) => {
  const ed = await open(page);
  await ready(page);
  await page.getByRole('button', { name: 'Add at centre' }).click();
  await inspector(page).getByLabel('Label').fill('To the hall');
  await inspector(page).getByLabel('Type', { exact: true }).selectOption('scene');
  await expect(inspector(page).getByLabel('Target scene')).toHaveValue('hall');
  await inspector(page).getByLabel('Room type (availability)').fill('deluxe-king');

  await inspector(page).getByRole('button', { name: 'Pick in target scene' }).click();
  await expect(page.getByText('Look where guests should arrive')).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Tour scenes' }).getByRole('button', { name: /^Room/ }),
  ).toHaveAttribute('aria-current', 'true');
  // Turn the view with the keyboard, then use it. The key is held for a number of frames, not
  // a time: the view turns each frame, and a slow machine may draw only one in 400 ms.
  await viewer(page).locator('canvas').click();
  await page.keyboard.down('ArrowRight');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let n = 0;
        const next = () => (++n >= 10 ? resolve() : requestAnimationFrame(next));
        requestAnimationFrame(next);
      }),
  );
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Use this view' }).click();
  await expect(page.getByText('Look where guests should arrive')).toBeHidden();
  const yaw = Number(await inspector(page).getByLabel('Yaw').first().inputValue());
  expect(yaw).toBeGreaterThan(5);

  await save(page);
  const hs = (await ed.tour()).scenes.room.hotspots![0];
  expect(hs).toMatchObject({
    type: 'scene',
    label: 'To the hall',
    scene: 'hall',
    data: { roomType: 'deluxe-king' },
    targetView: { yaw, pitch: 0 },
  });
  expect(hs.type === 'scene' && hs.targetView?.fov).toBeGreaterThan(0);
  // In the editor a click on a scene hotspot selects it; it does not move on.
  await viewer(page).locator('[data-id="hotspot-1"]').click();
  await expect(inspector(page).getByLabel('Label')).toHaveValue('To the hall');
  await expect(
    page.getByRole('navigation', { name: 'Tour scenes' }).getByRole('button', { name: /^Room/ }),
  ).toHaveAttribute('aria-current', 'true');
});

test('sets a scene start view from the current view', async ({ page }) => {
  const ed = await open(page);
  await ready(page);
  await viewer(page).locator('canvas').click();
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Set start view' }).click();
  await expect(inspector(page)).toContainText(/Yaw -\d+(\.\d)?°/);
  await save(page);
  const view = (await ed.tour()).scenes.room.view!;
  expect(view.yaw).toBeLessThan(-5);
  expect(view.fov).toBeGreaterThan(0);
});

test('runs validate before saving and keeps the file when it fails', async ({ page }) => {
  const ed = await open(page);
  await ready(page);
  const before = await readFile(join(ed.dir, 'tour.json'), 'utf8');
  await page.getByRole('button', { name: 'Add at centre' }).click();
  await inspector(page).getByLabel('Image URL').fill('photos/missing.jpg');
  await page.getByRole('button', { name: 'Save tour.json' }).click();
  await expect(page.getByRole('alert')).toContainText('missing.jpg');
  await expect(page.locator('#status')).toHaveText('Not saved');
  expect(await readFile(join(ed.dir, 'tour.json'), 'utf8')).toBe(before);
});

test('builds a tour from photos without editing JSON', async ({ page }) => {
  test.slow();
  const ed = await open(page, async () => {});
  await expect(page.locator('#status')).toContainText('No tour.json yet');
  const addScene = async (id: string, title: string, tiles: boolean) => {
    const form = page.locator('#scene-form');
    if (!(await form.isVisible())) await page.locator('#add-scene summary').click();
    await form.getByLabel('Photo', { exact: true }).setInputFiles(join(FIX, 'equirect.jpg'));
    await expect(form.getByLabel('Scene id')).toHaveValue('equirect');
    await form.getByLabel('Scene id').fill(id);
    await form.getByLabel('Title').fill(title);
    await form.getByLabel('Make tiles').setChecked(tiles);
    await form.getByRole('button', { name: 'Add scene' }).click();
    await expect(page.locator('#status')).toContainText(`Added ${id}`, { timeout: 60000 });
  };
  await addScene('lobby', 'Lobby', true);
  await ready(page);
  await addScene('suite', 'Ocean suite', false);
  await inspector(page).getByLabel('Room type (availability)').fill('ocean-suite');
  await page
    .getByRole('navigation', { name: 'Tour scenes' })
    .getByRole('button', { name: /^Lobby/ })
    .click();
  await page.getByRole('button', { name: 'Add at centre' }).click();
  await inspector(page).getByLabel('Type', { exact: true }).selectOption('scene');
  await inspector(page).getByLabel('Label').fill('Ocean suite');
  await page.getByLabel('Tour title').fill('Harbor Light Hotel');
  await page.getByText('Tour settings').click();
  await page.getByLabel('Endpoint').fill('/api/availability');
  await page.getByLabel(/gyro/).check();
  await page.getByLabel(/hash/).check();
  await save(page);

  const t = await ed.tour();
  expect(t).toMatchObject({
    title: 'Harbor Light Hotel',
    firstScene: 'lobby',
    plugins: { availability: { endpoint: '/api/availability' }, gyro: true, hash: true },
    scenes: {
      lobby: { title: 'Lobby', source: { type: 'multires', base: 'tiles/lobby' } },
      suite: {
        title: 'Ocean suite',
        data: { roomType: 'ocean-suite' },
        source: { type: 'equirect' },
      },
    },
  });
  expect(t.scenes.lobby.hotspots).toMatchObject([{ type: 'scene', scene: 'suite' }]);
  // The saved tour passes `panokit validate`.
  const r = spawnSync(process.execPath, [
    join(ROOT, 'packages/cli/dist/cli.js'),
    'validate',
    join(ed.dir, 'tour.json'),
  ]);
  expect(r.status, String(r.stdout) + String(r.stderr)).toBe(0);
});

test('Preview shows the tour with the real viewer and its controls', async ({ page }) => {
  await open(page);
  await ready(page);
  await page.getByRole('button', { name: 'Add at centre' }).click();
  await inspector(page).getByLabel('Type', { exact: true }).selectOption('scene');
  await inspector(page).getByLabel('Label').fill('Hall');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('button', { name: 'Preview' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(viewer(page).getByRole('button', { name: 'Zoom in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add hotspot' })).toBeDisabled();
  // A scene hotspot moves on in the preview.
  await viewer(page).getByRole('button', { name: 'Go to Hall' }).click();
  await expect(
    page.getByRole('navigation', { name: 'Tour scenes' }).getByRole('button', { name: /^Hall/ }),
  ).toHaveAttribute('aria-current', 'true');
});

test('the editor has no serious accessibility issues', async ({ page }) => {
  await open(page);
  await ready(page);
  await page.getByRole('button', { name: 'Add at centre' }).click();
  const r = await new AxeBuilder({ page }).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
});
