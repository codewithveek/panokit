/** Ease-in-out (cubic). Maps 0..1 to 0..1. */
export function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Linear. */
export function linear(t: number): number {
  return t;
}

/** Built-in easing functions by name. */
export const easings = { linear, easeInOut };

/** An easing name or a function from 0..1 to 0..1. */
export type Easing = keyof typeof easings | ((t: number) => number);
