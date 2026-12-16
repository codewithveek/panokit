import { expect, type Page } from '@playwright/test';
import type { Viewer, ViewerEvents } from '../packages/panokit/src/index';

declare global {
  interface Window {
    pk: {
      viewer: Viewer;
      events: { type: keyof ViewerEvents; detail: unknown; dom?: boolean }[];
      ready: Promise<void>;
      /** The <pano-tour> element, on the element test page. */
      el?: HTMLElement & { viewer: Viewer | null };
    };
  }
}

export interface OpenOptions {
  tour?: string;
  scene?: string;
  build?: 'dev' | 'prod';
  debug?: boolean;
  full?: boolean;
  nogl?: boolean;
  lang?: string;
  wheel?: string;
  /** Comma-separated module names, such as `multires,ui`. */
  modules?: string;
  /** Wait for the first sharp scene. Default true. */
  wait?: boolean;
}

/** Opens the test page and waits until the first scene is sharp. */
export async function openViewer(page: Page, o: OpenOptions = {}): Promise<void> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(o))
    if (k !== 'wait' && v !== undefined && v !== false) q.set(k, v === true ? '1' : String(v));
  await page.goto('/apps/demo/test/viewer.html?' + q);
  await page.waitForFunction(() => !!window.pk);
  if (o.wait !== false) await page.evaluate(() => window.pk.ready);
}

/**
 * Opens the element test page with these attributes on <pano-tour>. `build` picks the dev or
 * prod files, `cors` sets allow-cross-origin. Waits for the first sharp scene unless `wait` is false.
 */
export async function openElement(
  page: Page,
  attrs: Record<string, string> = {},
  wait = true,
): Promise<void> {
  await page.goto('/apps/demo/test/element.html?' + new URLSearchParams(attrs));
  await page.waitForFunction(() => !!window.pk);
  if (wait) await page.evaluate(() => window.pk.ready);
}

/** Waits until the viewer stops drawing frames. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let last = -1;
        let still = 0;
        const check = () => {
          const n = window.pk.viewer.getStats().frames;
          still = n === last ? still + 1 : 0;
          last = n;
          if (still >= 3) resolve();
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }),
  );
}

export async function view(page: Page): Promise<{ yaw: number; pitch: number; fov: number }> {
  return page.evaluate(() => window.pk.viewer.getView());
}

export async function eventTypes(page: Page): Promise<string[]> {
  return page.evaluate(() => window.pk.events.map((e) => e.type));
}

/** The viewer's focusable region inside its shadow root. */
export const region = (page: Page) => page.locator('#viewer [role="region"]');

export { expect };

/**
 * Mean colour of a square of the viewer, read from a real screenshot (WebGL canvases
 * cannot be read back once composited).
 */
export async function colorAt(page: Page, x: number, y: number, r = 8): Promise<number[]> {
  const png = await page.locator('#viewer').screenshot();
  return page.evaluate(
    async ({ b64, x, y, r }) => {
      const png = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const blob = new Blob([png], { type: 'image/png' });
      const bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      const s = bmp.width / 640;
      const d = g.getImageData((x - r) * s, (y - r) * s, 2 * r * s, 2 * r * s).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
      return sum.map((v) => Math.round(v / (d.length / 4)));
    },
    { b64: png.toString('base64'), x, y, r },
  );
}

/** Mean colours of many squares of the viewer, from one screenshot. */
export async function colorsAt(page: Page, points: number[][], r = 6): Promise<number[][]> {
  const png = await page.locator('#viewer').screenshot();
  return page.evaluate(
    async ({ b64, points, r }) => {
      const png = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const blob = new Blob([png], { type: 'image/png' });
      const bmp = await createImageBitmap(blob);
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      const s = bmp.width / 640;
      return points.map(([x, y]) => {
        const d = g.getImageData((x - r) * s, (y - r) * s, 2 * r * s, 2 * r * s).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        return sum.map((v) => Math.round(v / (d.length / 4)));
      });
    },
    { b64: png.toString('base64'), points, r },
  );
}

/** Which fixture face colour a mean colour is closest to. */
export function faceOf([r, g, b]: number[]): string {
  const faces: Record<string, number[]> = {
    front: [200, 60, 50],
    right: [50, 150, 70],
    back: [50, 90, 190],
    left: [220, 170, 30],
    up: [40, 170, 180],
    down: [140, 70, 160],
  };
  let best = '';
  let bestD = Infinity;
  for (const [name, c] of Object.entries(faces)) {
    // Compare hue-like ratios, since grid lines and labels lighten the mean.
    const s = (c[0] + c[1] + c[2]) / (r + g + b || 1);
    const d = Math.hypot(r * s - c[0], g * s - c[1], b * s - c[2]);
    if (d < bestD) [best, bestD] = [name, d];
  }
  return best;
}

/** True if a mean colour is the partial fixture's background colour, #334455. */
export const isBackground = ([r, g, b]: number[]): boolean =>
  Math.hypot(r - 0x33, g - 0x44, b - 0x55) < 12;

/** Errors the viewer reported, by code. */
export async function errorCodes(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    window.pk.events
      .filter((e) => e.type === 'error')
      .map((e) => (e.detail as { code: string }).code),
  );
}
