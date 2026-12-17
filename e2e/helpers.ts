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
  if (o.wait !== false) await sharp(page);
}

/**
 * Waits until the first scene is sharp. Fails at once if the browser has no WebGL2, instead of
 * waiting out the test's time limit.
 */
async function sharp(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        let done = false;
        void window.pk.ready.then(() => {
          done = true;
          resolve();
        });
        const check = () => {
          if (done) return;
          const noGl = window.pk.events.some(
            (e) =>
              e.type === 'error' && (e.detail as { code: string }).code === 'WEBGL_UNAVAILABLE',
          );
          if (noGl) reject(new Error('WebGL2 is not available in this browser'));
          else setTimeout(check, 100);
        };
        check();
      }),
  );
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
  if (wait) await sharp(page);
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
 * Mean colours of squares of the viewer's canvas, centred on points given in CSS pixels.
 *
 * The canvas is read in the frame that draws it, before the browser presents it. A WebGL
 * canvas without `preserveDrawingBuffer` cannot be read back after that, and WebKit's
 * screenshots of one can show an earlier frame or nothing at all.
 */
export async function colorsAt(page: Page, points: number[][], r = 6): Promise<number[][]> {
  return page.evaluate(
    ({ points, r }) =>
      new Promise<number[][]>((resolve) => {
        const v = window.pk.viewer;
        const canvas = v.element.shadowRoot!.querySelector('canvas')!;
        // setView asks for a frame. Callbacks run in the order they were asked for, so this
        // one runs just after the viewer has drawn.
        v.setView(v.getView());
        requestAnimationFrame(() => {
          const c = document.createElement('canvas');
          c.width = canvas.width;
          c.height = canvas.height;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.drawImage(canvas, 0, 0);
          const s = canvas.width / canvas.clientWidth;
          resolve(
            points.map(([x, y]) => {
              const d = g.getImageData((x - r) * s, (y - r) * s, 2 * r * s, 2 * r * s).data;
              const sum = [0, 0, 0];
              for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += d[i + k];
              return sum.map((v) => Math.round(v / (d.length / 4)));
            }),
          );
        });
      }),
    { points, r },
  );
}

/** Mean colour of a square of the viewer's canvas. See `colorsAt`. */
export async function colorAt(page: Page, x: number, y: number, r = 8): Promise<number[]> {
  return (await colorsAt(page, [[x, y]], r))[0];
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
