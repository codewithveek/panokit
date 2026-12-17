import type { Easing } from '../view/easing';
import type { ViewLimits } from '../view/view-limits';
import type { Mat3, ViewState } from '../view/view-math';
import type { Emitter, Off } from '../events/emitter';
import type { ErrorCode, PanokitErrorDetail } from '../events/panokit-error';
import type { Decoded, TexturePool } from '../render/texture-pool';
import type { StringOverrides, StringTables, Translate, Translator } from '../dom/strings';
import type {
  CustomSource,
  Hotspot,
  HotspotType,
  Scene,
  TargetView,
  Tour,
  Transition,
} from '../tour/tour-types';
import type { Velocity } from '../controls/inertia';
import type { SphereTex } from '../render/sphere-program';

export type { ViewState };

/** The input that started an interaction. */
export type InputKind = 'drag' | 'pinch' | 'wheel' | 'key';

/** Added to the detail of cancelable events. */
export interface Cancelable {
  /** Cancels the default action. */
  preventDefault(): void;
  readonly defaultPrevented: boolean;
}

/** Events and their detail. */
export interface ViewerEvents {
  /** The first preview is on screen. */
  ready: { scene: string };
  /** A tour was loaded and checked. */
  tourload: { tour: Tour };
  /** A new scene starts. */
  scenechange: { from: string | null; to: string };
  /** The current view is sharp. */
  sceneload: { scene: string; ms: number };
  /** At most once per frame, only while the view moves. */
  viewchange: ViewState;
  /** A hotspot is activated. `preventDefault()` cancels the default action. */
  hotspotclick: { hotspot: Hotspot; scene: string } & Cancelable;
  interactionstart: { input: InputKind };
  interactionend: { input: InputKind };
  /** Something failed. The viewer never throws after creation. */
  error: PanokitErrorDetail;
  /** The availability plugin's Book button was pressed. */
  book: { roomType: string; checkIn: string; checkOut: string } & Cancelable;
  fullscreenchange: { fullscreen: boolean };
}

export type EventDetail<K extends keyof ViewerEvents> = Omit<ViewerEvents[K], keyof Cancelable>;

/** Content for the info card. Text is always set as text, never parsed as HTML. */
export interface CardContent {
  title?: string;
  text?: string;
  image?: string;
  link?: string | { href: string; label: string };
  /** Extra elements, built by code. */
  body?: Node | Node[];
}

export type ControlSlot = 'top-start' | 'top-end' | 'bottom';

/** Draws the info card. `panokit/ui` provides one. */
export interface CardImpl {
  /** Shows the card. Focus returns to `from` (or the focused element) on close. */
  show(content: CardContent, from?: Element | null): void;
  /** Closes the card. Returns false if it was not open. */
  close(): boolean;
}

/** What a plugin can do. Plugins never reach into private state. */
export interface PluginContext {
  viewer: Viewer;
  /** The viewer's language. */
  lang: string;
  /** Looks up a built-in string, with site overrides applied. */
  t: Translate<string>;
  /** Adds string tables for the plugin's own strings, such as `{ en: {…}, fr: {…} }`. */
  addStrings(tables: StringTables): void;
  on: Viewer['on'];
  emit<K extends keyof ViewerEvents>(
    type: K,
    detail: EventDetail<K>,
    cancelable?: boolean,
  ): boolean;
  /**
   * Runs `fn` on every hotspot element of a type, now and when hotspots are added.
   * `'*'` matches every type. `'chip'` matches scene chips built by `panokit/ui`.
   */
  decorateHotspot(
    type: HotspotType | '*' | 'chip',
    fn: (h: Hotspot, el: HTMLElement) => void,
  ): void;
  addControl(el: HTMLElement, slot: ControlSlot): void;
  /** Shows the info card (drawn by `panokit/ui`; without it, nothing shows). */
  showCard(content: CardContent): void;
  closeCard(): void;
  requestRender(): void;
  /** Adds CSS inside the viewer's shadow root. */
  addStyles(css: string): void;
}

/** A plugin. `setup` may return a function that runs on destroy. */
export interface PanokitPlugin {
  name: string;
  setup(ctx: PluginContext): void | (() => void);
}

/** A module: a plugin that can also add scene source types (such as `panokit/multires`). */
export interface PanokitModule {
  name: string;
  setup(ctx: ModuleContext): void | (() => void);
}

/** What a module can do, on top of a plugin. */
export interface ModuleContext extends PluginContext {
  registerSource(type: string, source: SourceType): void;
  /** Installs the info card. Used by `panokit/ui`. */
  setCard(card: CardImpl): void;
  /**
   * Runs the decorators of `type` on an element that is not a hotspot, such as a scene chip,
   * now and whenever a plugin adds one later. Call the returned function when it is removed.
   */
  decorate(type: string, h: Hotspot, el: HTMLElement): () => void;
  /** Adds an element above the hotspots and controls, such as the card. */
  addLayer(el: HTMLElement): void;
}

/** Per-frame values for drawing one scene. */
export interface FrameInfo {
  /** Drawing buffer size in device pixels. */
  w: number;
  h: number;
  /** Device pixels per CSS pixel, including the adaptive render scale. */
  dpr: number;
  /** Camera-to-world rotation, column-major. */
  rot: Float32Array;
  /** tan of the half angle of view, horizontally and vertically. */
  tan: Float32Array;
  view: ViewState;
  now: number;
}

/** Network hints from `navigator.connection`. */
export interface NetInfo {
  saveData: boolean;
  /** 3G or slower. */
  slow: boolean;
}

export interface LoadOptions {
  priority?: 'high' | 'low' | 'auto';
  signal?: AbortSignal;
  /** Retry delays in ms. Default [500, 2000]. */
  retries?: number[];
}

/** What a source gets from the viewer. */
export interface SourceContext {
  gl: WebGL2RenderingContext;
  textures: TexturePool;
  /** Aborted when the scene goes away. */
  signal: AbortSignal;
  /** Fetches and decodes an image. Rejects with a `PanokitError`. */
  load(url: string, opts?: LoadOptions): Promise<Decoded>;
  /** Asks for a frame. */
  request(): void;
  error(code: ErrorCode, message: string, url?: string): void;
  net: NetInfo;
  /** False while the tab is hidden or the viewer is off-screen. */
  visible(): boolean;
  /** Uploads a decoded image to a new texture with mipmaps, then frees the image. */
  upload(img: Decoded): WebGLTexture;
  /** Compiles a GLSL ES 3.00 program. The `#version` and float precision lines are added. */
  program(vs: string, fs: string): WebGLProgram;
}

/** A source instance for one scene. */
export interface SourceInstance {
  /** Resolves when the source can draw something. */
  ready: Promise<void>;
  /** Draws the scene. Returns true while it needs more frames (for example, fading tiles). */
  draw(f: FrameInfo, alpha: number): boolean;
  /** True when the current view is sharp. */
  sharp(): boolean;
  destroy(): void;
}

/** A scene source type, registered by a module. */
export interface SourceType {
  create(def: CustomSource, ctx: SourceContext): SourceInstance;
  /** Preloads the coarsest level of a linked scene: `prefetch` fetches files at low priority. */
  preload?(def: CustomSource, ctx: { prefetch(url: string): void; net: NetInfo }): void;
}

export interface LoadSceneOptions {
  view?: TargetView;
  transition?: Transition;
}

export interface LookAtOptions {
  ms?: number;
  easing?: Easing;
}

/** Counters for tests and debugging. */
export interface ViewerStats {
  /** Frames drawn since creation. */
  frames: number;
  textures: number;
  listeners: number;
  observers: number;
  timers: number;
  nodes: number;
}

export interface ViewerOptions {
  /** URL of `tour.json`, or the tour object. */
  tour?: string | Tour;
  /** Base URL for relative URLs in a tour object. Default: the page URL. */
  baseUrl?: string;
  /** First scene. Default: the tour's `firstScene`. */
  scene?: string;
  /** Engine modules, such as `multires()` and `gyro()`. */
  modules?: (PanokitModule | PanokitPlugin)[];
  plugins?: PanokitPlugin[];
  /** Language of built-in labels (BCP 47). English and French are built in. */
  lang?: string;
  /** Overrides for built-in strings, the core's and the modules'. */
  strings?: StringOverrides;
  /** Turns auto-rotate on or off. Default: on when the tour defaults have `autorotate`. */
  autorotate?: boolean;
  /** Dev build only: shows the yaw and pitch under the pointer. A click copies a hotspot snippet. */
  debug?: boolean;
  /** `smart` zooms only when the viewer has focus or is fullscreen. Default `smart`. */
  wheel?: 'smart' | 'always' | 'off';
  /** Inertia friction per second. Default 4. */
  friction?: number;
  /** Cap on the device pixel ratio. Default 2. */
  maxPixelRatio?: number;
  /** Waits until the viewer is near the viewport before using WebGL and loading images. Default true. */
  lazy?: boolean;
  /** Builds the element of `custom` hotspots that have no `render`. */
  renderHotspot?: (h: Hotspot) => HTMLElement | void;
}

/** The viewer. Its methods never throw. */
export interface Viewer {
  /** The element the viewer was created in. */
  readonly element: HTMLElement;
  /**
   * Loads a tour from a URL or an object. Relative URLs in an object resolve against
   * `baseUrl`, else the `baseUrl` option, else the page.
   */
  loadTour(tour: string | Tour, baseUrl?: string): Promise<void>;
  /** Changes the scene. Resolves when the preview shows. */
  loadScene(id: string, opts?: LoadSceneOptions): Promise<void>;
  getView(): ViewState;
  setView(view: Partial<ViewState>): void;
  /** Animates to a view. A user gesture or a new call cancels it. */
  lookAt(view: Partial<ViewState>, opts?: LookAtOptions): Promise<void>;
  startAutorotate(): void;
  stopAutorotate(): void;
  addHotspot(h: Hotspot): void;
  updateHotspot(id: string, patch: Partial<Hotspot>): void;
  removeHotspot(id: string): void;
  getTour(): Tour | null;
  getScene(): string | null;
  use(plugin: PanokitPlugin | PanokitModule): void;
  requestFullscreen(): Promise<void>;
  exitFullscreen(): Promise<void>;
  isFullscreen(): boolean;
  on<K extends keyof ViewerEvents>(type: K, fn: (detail: ViewerEvents[K]) => void): Off;
  getStats(): ViewerStats;
  /** Removes all DOM, listeners, observers, timers and GPU resources. Safe to call twice. */
  destroy(): void;
}

/** A scene that is loading, shown, or fading out. */
export interface ActiveScene {
  id_: string;
  def_: Scene;
  view_: ViewState;
  lim_: ViewLimits;
  abort_: AbortController;
  preview_: SphereTex | null;
  src_: SourceInstance | null;
  /** Time the load started (ms). */
  t0_: number;
  /** `sceneload` was sent. */
  sharp_: boolean;
  /** Resolves `showable()` once the source type is registered. */
  wait_?: (v?: unknown) => void;
  /** Runs when the network is idle (preloading). */
  idle_?: () => void;
}

/** Shared internal state. Names ending in `_` are shortened in the production build. */
export interface Core {
  opts_: ViewerOptions;
  host_: HTMLElement;
  root_: ShadowRoot;
  box_: HTMLElement;
  canvas_: HTMLCanvasElement;
  t_: Translator;
  emitter_: Emitter<ViewerEvents>;
  /** The live view of the current scene. */
  view_: ViewState;
  lim_: ViewLimits | null;
  /** Viewer size in CSS pixels. */
  w_: number;
  h_: number;
  /** Rotation and focal length of `view_`, kept current by `sync_()`. */
  rot_: Mat3;
  f_: number;
  /** A transition runs: input is ignored. */
  busy_: boolean;
  /** Number of active gestures. */
  gesture_: number;
  vel_: Velocity;
  request_(): void;
  /** Recomputes `rot_` and `f_` after `view_` changes, after clamping it. */
  sync_(): void;
  /** Adds an event listener that is removed on destroy. */
  listen_(
    target: EventTarget,
    type: string,
    fn: (e: never) => void,
    opts?: AddEventListenerOptions,
  ): void;
  /** A timer that is cleared on destroy. Returns a cancel function. */
  timer_(fn: () => void, ms: number): () => void;
  /** User input started (`kind`) or ended (`null` with the kind). */
  input_(kind: InputKind, start: boolean): void;
  lookAt_(view: Partial<ViewState>, opts?: LookAtOptions): Promise<void>;
  closeCard_(): boolean;
  isFullscreen_(): boolean;
  /** Start view of the current scene. */
  home_(): ViewState;
}
