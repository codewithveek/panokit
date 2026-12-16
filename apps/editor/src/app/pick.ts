import {
  dirPitch,
  dirYaw,
  focal,
  rotation,
  unproject,
} from '../../../../packages/panokit/src/core/view/view-math.ts';
import type { ViewState } from 'panokit';

const R = new Float64Array(9);
const D = new Float64Array(3);

/**
 * The yaw and pitch under a point of the viewer, in CSS pixels from its top-left corner,
 * rounded to 0.1°. The same maths as the viewer, so a hotspot lands where you click.
 */
export function screenToView(
  view: ViewState,
  size: { width: number; height: number },
  x: number,
  y: number,
): { yaw: number; pitch: number } {
  rotation(view.yaw, view.pitch, R);
  unproject(R, focal(view.fov, size.width, size.height), size.width, size.height, x, y, D);
  return { yaw: round1(dirYaw(D[0], D[2])), pitch: round1(dirPitch(D[0], D[1], D[2])) };
}

/** Rounds to 0.1, without -0. */
export function round1(n: number): number {
  return Math.round(n * 10) / 10 || 0;
}
