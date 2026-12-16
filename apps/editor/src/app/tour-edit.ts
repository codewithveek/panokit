import type { Hotspot, Scene, Tour } from 'panokit';
import { round1 } from './pick.ts';

/** A tour id from a name: lower case, with - for anything but letters, digits, - and _. */
export function slug(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'scene'
  );
}

/** `base`, or `base-2`, `base-3`… whichever is free. */
export function unique(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  let i = 2;
  while (set.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** A new, empty tour for a folder. */
export function newTour(title: string): Tour {
  return {
    $schema: 'https://cdn.jsdelivr.net/npm/panokit/schema/tour.schema.json',
    version: 1,
    title,
    scenes: {},
  };
}

/** A view rounded to 0.1°, for tour.json. */
export function roundView(v: { yaw: number; pitch: number; fov: number }) {
  return { yaw: round1(v.yaw), pitch: round1(v.pitch), fov: round1(v.fov) };
}

/** Changes a hotspot's type, keeping what the types share and filling in what is needed. */
export function retype(h: Hotspot, type: 'info' | 'scene' | 'link', scenes: string[]): Hotspot {
  const { id, yaw, pitch, label, data, className } = h;
  const base = { id, yaw, pitch, label, ...(data && { data }), ...(className && { className }) };
  if (type === 'scene') {
    const prev = h.type === 'scene' ? h : null;
    return { ...base, type, scene: prev?.scene ?? scenes[0] ?? '' };
  }
  if (type === 'link') return { ...base, type, url: h.type === 'link' ? h.url : 'https://' };
  const prev = h.type === 'info' ? h : null;
  return {
    ...base,
    type,
    ...(prev?.text && { text: prev.text }),
    ...(prev?.image && { image: prev.image }),
    ...(prev?.link && { link: prev.link }),
  };
}

/** Sets or removes a key of `data`; drops `data` when it is empty. */
export function setData(o: Hotspot | Scene, key: string, value: string): void {
  const data = compact({ ...o.data, [key]: value || undefined });
  if (Object.keys(data).length) o.data = data;
  else delete o.data;
}

/** A copy of `o` without its undefined values. */
export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Removes a scene and every hotspot that leads to it. Returns how many hotspots went, so
 * the editor can say so.
 */
export function removeScene(tour: Tour, id: string): number {
  tour.scenes = Object.fromEntries(Object.entries(tour.scenes).filter(([k]) => k !== id));
  let n = 0;
  for (const s of Object.values(tour.scenes))
    if (s.hotspots)
      s.hotspots = s.hotspots.filter((h) => {
        const gone = h.type === 'scene' && h.scene === id;
        if (gone) n++;
        return !gone;
      });
  if (tour.firstScene === id) delete tour.firstScene;
  return n;
}

/** Renames a scene and the hotspots that lead to it. */
export function renameScene(tour: Tour, from: string, to: string): void {
  if (from === to) return;
  const scenes: Tour['scenes'] = {};
  for (const [k, v] of Object.entries(tour.scenes)) scenes[k === from ? to : k] = v;
  tour.scenes = scenes;
  for (const s of Object.values(scenes))
    for (const h of s.hotspots ?? []) if (h.type === 'scene' && h.scene === from) h.scene = to;
  if (tour.firstScene === from) tour.firstScene = to;
}
