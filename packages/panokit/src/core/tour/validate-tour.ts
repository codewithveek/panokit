import { safeUrl } from './resolve-urls';
import type { Hotspot, Tour } from './tour-types';

/** The result of checking a tour. `tour` is a copy with every URL resolved, or null if invalid. */
export interface TourCheck {
  tour: Tour | null;
  /** Errors as `path: message`. The production build reports only safety errors. */
  errors: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

const SOURCE_URLS: Record<string, string[]> = {
  equirect: ['url'],
  cube: ['front', 'right', 'back', 'left', 'up', 'down'],
  multires: ['base'],
};
const HOTSPOT_TYPES = ['scene', 'info', 'link', 'custom'];
const TRANSITIONS = ['crossfade', 'fade', 'zoom', 'none'];

interface Ctx {
  base: string;
  errors: string[];
  /** Scene ids, to check hotspot targets. */
  ids: string[];
}

function fail(c: Ctx, path: string, msg: string): void {
  c.errors.push(path + ': ' + msg);
}

/** Resolves a URL field in place. A missing optional field is fine. */
function url(c: Ctx, o: Obj, key: string, path: string, required?: boolean, kind?: 'link'): void {
  const v = o[key];
  if (v === undefined && !required) return;
  const r = safeUrl(v, c.base, kind);
  if (r) o[key] = r;
  else fail(c, path + '.' + key, isStr(v) ? 'URL scheme not allowed' : 'expected a URL');
}

/** Copies an object field, or reports it. */
function obj(c: Ctx, o: Obj, key: string, path: string): Obj | null {
  const v = o[key];
  if (v === undefined) return null;
  if (isObj(v)) return (o[key] = { ...v });
  fail(c, path + '.' + key, 'expected an object');
  return null;
}

// ---- dev-only checks of values (removed from the production build) ----------------------

function range(c: Ctx, o: Obj | null, key: string, path: string, lo: number, hi: number): void {
  const v = o?.[key];
  if (v !== undefined && !(isNum(v) && v >= lo && v <= hi))
    fail(c, path + '.' + key, `expected a number from ${lo} to ${hi}`);
}

function str(c: Ctx, o: Obj, key: string, path: string, required?: boolean): void {
  const v = o[key];
  if ((v !== undefined || required) && !isStr(v)) fail(c, path + '.' + key, 'expected a string');
}

function oneOf(c: Ctx, o: Obj | null, key: string, path: string, list: string[]): void {
  const v = o?.[key];
  if (v !== undefined && !list.includes(v as string))
    fail(c, path + '.' + key, 'expected one of ' + list.join(', '));
}

function view(c: Ctx, v: Obj | null, path: string, sameOk?: boolean): void {
  if (!(sameOk && v?.yaw === 'same')) range(c, v, 'yaw', path, -360, 360);
  range(c, v, 'pitch', path, -90, 90);
  range(c, v, 'fov', path, 1, 179);
}

function limits(c: Ctx, v: Obj | null, path: string): void {
  for (const k of ['yaw', 'pitch', 'fov']) {
    const p = v?.[k];
    if (p !== undefined && !(Array.isArray(p) && p.length === 2 && p.every(isNum) && p[0] <= p[1]))
      fail(c, path + '.' + k, 'expected [min, max]');
  }
}

function transition(c: Ctx, o: Obj, path: string): void {
  const t = obj(c, o, 'transition', path);
  oneOf(c, t, 'type', path + '.transition', TRANSITIONS);
  range(c, t, 'ms', path + '.transition', 0, 10000);
}

// ---- walkers ---------------------------------------------------------------------------

function hotspot(c: Ctx, input: unknown, path: string): Hotspot | null {
  const n = c.errors.length;
  if (!isObj(input)) {
    fail(c, path, 'expected an object');
    return null;
  }
  const h: Obj = { ...input };
  if (h.type === 'link') url(c, h, 'url', path, true, 'link');
  url(c, h, 'image', path);
  url(c, h, 'link', path, false, 'link');
  if (__DEV__) {
    str(c, h, 'id', path, true);
    if (h.type === undefined) fail(c, path + '.type', 'expected a hotspot type');
    oneOf(c, h, 'type', path, HOTSPOT_TYPES);
    for (const k of ['yaw', 'pitch'])
      if (!isNum(h[k])) fail(c, `${path}.${k}`, 'expected a number');
    range(c, h, 'yaw', path, -360, 360);
    range(c, h, 'pitch', path, -90, 90);
    str(c, h, 'label', path, true);
    str(c, h, 'text', path);
    if (h.type === 'scene') {
      str(c, h, 'scene', path, true);
      if (isStr(h.scene) && c.ids.length && !c.ids.includes(h.scene))
        fail(c, path + '.scene', `no scene "${h.scene}"`);
      view(c, obj(c, h, 'targetView', path), path + '.targetView', true);
      transition(c, h, path);
    }
    obj(c, h, 'data', path);
    if (h.render !== undefined && typeof h.render !== 'function')
      fail(c, path + '.render', 'expected a function');
  }
  return c.errors.length > n ? null : (h as unknown as Hotspot);
}

function scene(c: Ctx, input: unknown, path: string): Obj | null {
  const n = c.errors.length;
  if (!isObj(input)) {
    fail(c, path, 'expected an object');
    return null;
  }
  const s: Obj = { ...input };
  const src = obj(c, s, 'source', path);
  const sp = path + '.source';
  if (!src || !isStr(src.type)) fail(c, sp, 'expected a source with a type');
  else {
    for (const k of SOURCE_URLS[src.type] || []) url(c, src, k, sp, true);
    url(c, src, 'preview', sp);
    if (__DEV__) {
      if (!SOURCE_URLS[src.type]) fail(c, sp + '.type', `unknown source type "${src.type}"`);
      if (src.type === 'multires')
        for (const k of ['faceSize', 'tileSize']) {
          const v = src[k];
          if (!(isNum(v) && v >= 1 && (v & (v - 1)) === 0))
            fail(c, sp + '.' + k, 'expected a power of 2');
        }
      range(c, src, 'haov', sp, 1, 360);
      range(c, src, 'vaov', sp, 1, 180);
      range(c, src, 'vOffset', sp, -90, 90);
    }
  }
  const hs = s.hotspots;
  if (hs !== undefined) {
    if (!Array.isArray(hs)) fail(c, path + '.hotspots', 'expected a list');
    else {
      if (__DEV__) {
        const ids = hs.map((x) => isObj(x) && x.id);
        ids.forEach((id, i) => {
          if (id && ids.indexOf(id) < i)
            fail(c, `${path}.hotspots[${i}].id`, `duplicate id "${id}"`);
        });
      }
      s.hotspots = hs.map((x, i) => hotspot(c, x, `${path}.hotspots[${i}]`));
    }
  }
  if (__DEV__) {
    str(c, s, 'title', path);
    str(c, s, 'description', path);
    view(c, obj(c, s, 'view', path), path + '.view');
    limits(c, obj(c, s, 'limits', path), path + '.limits');
    obj(c, s, 'data', path);
  }
  return c.errors.length > n ? null : s;
}

/**
 * Checks one hotspot and returns a copy with its URLs resolved, or null if it is invalid.
 * Used for `tour.json` and for `addHotspot()`.
 */
export function checkHotspot(
  input: unknown,
  path: string,
  base: string,
  errors: string[],
  ids: string[] = [],
): Hotspot | null {
  return hotspot({ base, errors, ids }, input, path);
}

/**
 * Checks a tour and resolves its relative URLs against `base` (the URL of `tour.json`).
 * The dev build checks the whole format and reports the path of each error.
 * The production build checks only what it needs to stay safe: the shape of the data
 * the engine walks, and the scheme of every URL.
 */
export function checkTour(input: unknown, base: string): TourCheck {
  const errors: string[] = [];
  if (!isObj(input)) return { tour: null, errors: ['tour: expected an object'] };
  const t: Obj = { ...input };
  const scenes = t.scenes;
  if (!isObj(scenes) || !Object.keys(scenes).length) {
    return { tour: null, errors: ['scenes: expected at least one scene'] };
  }
  const ids = Object.keys(scenes);
  const c: Ctx = { base, errors, ids };
  const out: Obj = (t.scenes = {});
  for (const id of ids) out[id] = scene(c, scenes[id], 'scenes.' + id);
  const d = obj(c, t, 'defaults', 'tour');
  obj(c, t, 'plugins', 'tour');
  if (__DEV__) {
    if (t.version !== 1) fail(c, 'version', 'expected 1');
    str(c, t, 'title', 'tour');
    if (t.firstScene !== undefined && !ids.includes(t.firstScene as string))
      fail(c, 'firstScene', `no scene "${String(t.firstScene)}"`);
    if (d) {
      view(c, obj(c, d, 'view', 'defaults'), 'defaults.view');
      limits(c, obj(c, d, 'limits', 'defaults'), 'defaults.limits');
      transition(c, d, 'defaults');
      if (d.autorotate !== false) {
        const a = obj(c, d, 'autorotate', 'defaults');
        range(c, a, 'degPerSec', 'defaults.autorotate', -360, 360);
        range(c, a, 'resumeAfterMs', 'defaults.autorotate', 0, 600000);
      }
    }
  }
  return { tour: errors.length ? null : (t as unknown as Tour), errors };
}
