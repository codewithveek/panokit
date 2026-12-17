/**
 * The `tour.json` format, version 1. All angles are degrees.
 * See `schema/tour.schema.json` for the JSON Schema of the same format.
 */

/** A view direction and zoom. `fov` is the field of view across the shorter side of the viewer. */
export interface View {
  yaw?: number;
  pitch?: number;
  fov?: number;
}

/** A hotspot's target view. `yaw: "same"` keeps the current direction. */
export interface TargetView {
  yaw?: number | 'same';
  pitch?: number;
  fov?: number;
}

/** View limits. Each pair is [min, max]. */
export interface Limits {
  /** Yaw range of the view centre. */
  yaw?: [number, number];
  /** Pitch range of the view centre. */
  pitch?: [number, number];
  /** Field-of-view range. */
  fov?: [number, number];
}

export interface AutorotateOptions {
  /** Degrees per second. Default 3. */
  degPerSec?: number;
  /** Pause after user input before auto-rotate starts again. Default 6000. */
  resumeAfterMs?: number;
}

export type TransitionType = 'crossfade' | 'fade' | 'zoom' | 'none';

export interface Transition {
  type?: TransitionType;
  /** Length in milliseconds. */
  ms?: number;
}

/** One equirectangular image, full or partial. */
export interface EquirectSource {
  type: 'equirect';
  url: string;
  preview?: string;
  /** Horizontal angle of view. Default 360. */
  haov?: number;
  /** Vertical angle of view. Default 180. */
  vaov?: number;
  /** Pitch of the image centre. Default 0. */
  vOffset?: number;
  /** CSS colour shown outside a partial panorama. Default black. */
  background?: string;
  /** Let the view show the background around a partial panorama. */
  showBackground?: boolean;
}

/** Six cube faces. */
export interface CubeSource {
  type: 'cube';
  front: string;
  right: string;
  back: string;
  left: string;
  up: string;
  down: string;
  preview?: string;
}

/** A multi-resolution tile pyramid on a cube (needs `panokit/multires`). */
export interface MultiresSource {
  type: 'multires';
  /** Tiles live at `{base}/{level}/{face}/{y}_{x}.{ext}`. */
  base: string;
  /** Face size of the largest level in pixels. */
  faceSize: number;
  /** Tile size in pixels, without the 1-pixel overlap. */
  tileSize: number;
  /** Image formats in order of preference. Default ["jpg"]. */
  formats?: string[];
  preview?: string;
  /** Content hash, added to tile URLs as `?v=`. */
  version?: string;
  /** Angles of a partial panorama, as for `equirect`. Tiles outside it are black. */
  haov?: number;
  vaov?: number;
  vOffset?: number;
}

/** A source of a type registered by a module. */
export interface CustomSource {
  type: string;
  preview?: string;
  [key: string]: unknown;
}

export type SceneSource = EquirectSource | CubeSource | MultiresSource;

interface HotspotBase {
  id: string;
  yaw: number;
  pitch: number;
  label: string;
  /** Free-form data for plugins, such as `{ "roomType": "deluxe-king" }`. */
  data?: Record<string, unknown>;
  /** Extra CSS class names for the hotspot element. */
  className?: string;
}

/** Goes to another scene. */
export interface SceneHotspot extends HotspotBase {
  type: 'scene';
  scene: string;
  targetView?: TargetView;
  transition?: Transition;
}

/** Opens the info card. */
export interface InfoHotspot extends HotspotBase {
  type: 'info';
  text?: string;
  image?: string;
  link?: string;
}

/** Opens an external page in a new tab. */
export interface LinkHotspot extends HotspotBase {
  type: 'link';
  url: string;
}

/** Built by a plugin or a `render(h)` function in code. */
export interface CustomHotspot extends HotspotBase {
  type: 'custom';
  /** Builds the element. Only possible from code, never from `tour.json`. */
  render?: (h: CustomHotspot) => HTMLElement;
}

export type Hotspot = SceneHotspot | InfoHotspot | LinkHotspot | CustomHotspot;
export type HotspotType = Hotspot['type'];

export interface Scene {
  title?: string;
  /** Read by screen readers when the scene opens. */
  description?: string;
  source: SceneSource | CustomSource;
  /** Start view. */
  view?: View;
  limits?: Limits;
  hotspots?: Hotspot[];
  /** Free-form data for plugins. */
  data?: Record<string, unknown>;
}

export interface TourDefaults {
  view?: View;
  limits?: Limits;
  /** Auto-rotate settings. An object turns auto-rotate on; `false` turns it off. */
  autorotate?: AutorotateOptions | false;
  transition?: Transition;
}

export interface Tour {
  $schema?: string;
  version: 1;
  title?: string;
  firstScene?: string;
  defaults?: TourDefaults;
  scenes: Record<string, Scene>;
  /** Settings for plugins by name, for example `{ "availability": { "endpoint": "/api/availability" } }`. */
  plugins?: Record<string, unknown>;
}
