import { RAD, type ViewState } from '../view/view-math';
import type { CustomSource, Scene, SceneHotspot, Tour } from '../tour/tour-types';
import type { ImageLoader } from '../sources/image-loader';
import type { NetInfo, SourceType } from '../viewer/viewer-state';

/** Angle between two view directions, in degrees. */
export function angleBetween(
  a: { yaw: number; pitch: number },
  b: { yaw: number; pitch: number },
): number {
  const p1 = a.pitch * RAD;
  const p2 = b.pitch * RAD;
  const c =
    Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos((a.yaw - b.yaw) * RAD);
  return Math.acos(Math.max(-1, Math.min(1, c))) / RAD;
}

/** Scene hotspots of `scene` that point to a scene of the tour. */
export function linkedHotspots(tour: Tour, scene: Scene): SceneHotspot[] {
  return (scene.hotspots || []).filter(
    (h): h is SceneHotspot => h.type === 'scene' && !!tour.scenes[h.scene],
  );
}

/**
 * Preloads linked scenes once the current view is sharp and the network is idle: first the
 * previews of all linked scenes, then the coarsest level of the linked scene whose hotspot is
 * nearest the view centre. Does nothing when the user saves data.
 */
export function preloadLinked(opts: {
  tour: Tour;
  scene: Scene;
  view: ViewState;
  loader: ImageLoader;
  sources: Record<string, SourceType>;
  net: NetInfo;
  signal: AbortSignal;
}): void {
  const { tour, loader, net, signal } = opts;
  if (net.saveData) return;
  const links = linkedHotspots(tour, opts.scene);
  for (const h of links) {
    const p = tour.scenes[h.scene].source.preview;
    if (p) loader.prefetch(p, signal);
  }
  let best: SceneHotspot | undefined;
  for (const h of links)
    if (!best || angleBetween(h, opts.view) < angleBetween(best, opts.view)) best = h;
  if (!best) return;
  const src = tour.scenes[best.scene].source as CustomSource;
  opts.sources[src.type]?.preload?.(src, { prefetch: (u) => loader.prefetch(u, signal), net });
}
