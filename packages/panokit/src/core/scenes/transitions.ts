import type { Transition, TransitionType } from '../tour/tour-types';

/** Default length of each transition type, in ms. */
export const TRANSITION_MS: Record<TransitionType, number> = {
  crossfade: 450,
  fade: 500,
  zoom: 450,
  none: 0,
};

/** Length of the zoom phase of the `zoom` transition, in ms. */
export const ZOOM_MS = 250;

/** A transition with its type and length decided. */
export interface ResolvedTransition {
  type: TransitionType;
  ms: number;
}

/**
 * Picks the transition: the first of `list` that is set, else a crossfade.
 * With reduced motion every transition is a 100 ms fade.
 */
export function resolveTransition(
  list: (Transition | undefined)[],
  reduced: boolean,
): ResolvedTransition {
  if (reduced) return { type: 'fade', ms: 100 };
  const t = list.find((x) => x && (x.type || x.ms !== undefined)) || {};
  const type = t.type || 'crossfade';
  return { type, ms: type === 'none' ? 0 : (t.ms ?? TRANSITION_MS[type]) };
}

/**
 * What to draw at progress `t` (0..1): [old scene alpha, new scene alpha, fade overlay opacity].
 * An alpha of 0 means "do not draw".
 * - crossfade and zoom: the new scene blends over the old one.
 * - fade: through `--pano-fade-color`, old scene in the first half, new scene in the second.
 */
export function transitionFrame(type: TransitionType, t: number): [number, number, number] {
  if (type === 'fade') return t < 0.5 ? [1, 0, 2 * t] : [0, 1, 2 - 2 * t];
  return t < 1 ? [1, t, 0] : [0, 1, 0];
}
