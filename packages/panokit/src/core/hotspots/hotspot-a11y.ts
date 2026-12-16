import type { Translate } from '../dom/strings';
import type { Hotspot } from '../tour/tour-types';

/** The accessible name: "Go to Deluxe king room", "About Front desk"… */
export function hotspotName(h: Hotspot, t: Translate): string {
  const key = ({ scene: 'goto', info: 'about', link: 'newtab' } as const)[h.type as 'scene'];
  return key ? t(key, h.label) : h.label;
}

/**
 * Sorts hotspots for the tab order: by yaw from left to right, starting at `startYaw`
 * (the left edge of the current view).
 */
export function tabOrder<T extends { yaw: number }>(list: T[], startYaw: number): T[] {
  const rel = (y: number) => (((y - startYaw) % 360) + 360) % 360;
  return [...list].sort((a, b) => rel(a.yaw) - rel(b.yaw));
}
