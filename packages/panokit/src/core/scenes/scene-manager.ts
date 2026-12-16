import { reducedMotion } from '../dom/dom';
import { errorDetail, toErrorDetail, type PanokitErrorDetail } from '../events/panokit-error';
import { equirectTex, geometry } from '../sources/equirect-source';
import { release, upload2D } from '../render/texture-pool';
import { createProgram } from '../render/gl-context';
import { preloadLinked } from './preload';
import {
  resolveTransition,
  transitionFrame,
  ZOOM_MS,
  type ResolvedTransition,
} from './transitions';
import type { ImageLoader } from '../sources/image-loader';
import type { HotspotLayer } from '../hotspots/hotspot-layer';
import type { SphereProgram } from '../render/sphere-program';
import type { TexturePool } from '../render/texture-pool';
import type { CustomSource, EquirectSource, Scene, SceneHotspot, Tour } from '../tour/tour-types';
import type { ViewLimits } from '../view/view-limits';
import type {
  ActiveScene,
  Core,
  FrameInfo,
  LoadSceneOptions,
  NetInfo,
  SourceContext,
  SourceType,
  ViewState,
} from '../viewer/viewer-state';

/** GPU objects of the current WebGL context. */
export interface Gfx {
  gl: WebGL2RenderingContext;
  sphere: SphereProgram;
  pool: TexturePool;
}

export interface SceneDeps {
  /** The GPU objects, or null without WebGL2 or while the context is lost. */
  gfx(): Gfx | null;
  loader: ImageLoader;
  tour(): Tour | null;
  layer: HotspotLayer;
  fade: HTMLElement;
  error(d: PanokitErrorDetail): void;
  /** Nothing of the first scene could be shown. */
  fail(err: unknown): void;
  /** A scene became current. `silent` after a context restore. */
  shown(s: ActiveScene, from: string | null, silent: boolean): void;
  net: NetInfo;
  visible(): boolean;
}

export interface SceneManager {
  load(id: string, opts?: LoadSceneOptions, from?: SceneHotspot, silent?: boolean): Promise<void>;
  /** Draws the current scene (and the old one during a transition). True while moving. */
  draw(now: number, f: FrameInfo, fp: FrameInfo): boolean;
  cur(): ActiveScene | null;
  prev(): ActiveScene | null;
  sources: Record<string, SourceType>;
  register(type: string, st: SourceType): void;
  /** Finishes the running transition at once. */
  finish(): void;
  /** Rebuilds the current scene after a context restore. */
  reload(): void;
  /** Removes every scene. */
  clear(): void;
}

/** The start view of a scene: the hotspot's target view, else the scene view, else defaults. */
export function entryView(
  tour: Tour,
  def: Scene,
  current: ViewState,
  target?: LoadSceneOptions['view'],
): ViewState {
  const v: ViewState = { yaw: 0, pitch: 0, fov: 70, ...tour.defaults?.view, ...def.view };
  if (target) {
    if (target.yaw === 'same') v.yaw = current.yaw;
    else if (target.yaw !== undefined) v.yaw = target.yaw;
    if (target.pitch !== undefined) v.pitch = target.pitch;
    if (target.fov !== undefined) v.fov = target.fov;
  }
  return v;
}

/** Limits of a scene from the tour defaults, the scene and its source. */
export function sceneLimits(tour: Tour, def: Scene): ViewLimits {
  const l = { ...tour.defaults?.limits, ...def.limits };
  // Equirect and multires sources may be partial.
  const e = def.source as Partial<EquirectSource>;
  return {
    yaw: l.yaw,
    pitch: l.pitch || [-90, 90],
    fov: l.fov || [20, 110],
    haov: e.haov ?? 360,
    vaov: e.vaov ?? 180,
    vOffset: e.vOffset ?? 0,
    showBackground: !!e.showBackground,
  };
}

export function createSceneManager(C: Core, D: SceneDeps): SceneManager {
  const sources: Record<string, SourceType> = {};
  let cur: ActiveScene | null = null;
  let prev: ActiveScene | null = null;
  let pending: ActiveScene | null = null;
  let trans: (ResolvedTransition & { t0: number }) | null = null;

  function drop(s: ActiveScene | null): void {
    if (!s) return;
    s.abort_.abort();
    s.src_?.destroy();
    s.preview_?.tex.forEach((t) => D.gfx()?.pool.remove(t));
    s.src_ = s.preview_ = null;
  }

  function report(err: unknown, s: ActiveScene): void {
    if (!s.abort_.signal.aborted) D.error(toErrorDetail(err, 'IMAGE_LOAD_FAILED'));
  }

  function context(s: ActiveScene, g: Gfx): SourceContext {
    return {
      gl: g.gl,
      textures: g.pool,
      signal: s.abort_.signal,
      load: D.loader.load,
      request: C.request_,
      error: (code, message, url) => D.error(errorDetail(code, message, url)),
      net: D.net,
      visible: D.visible,
      upload(img) {
        const t = g.pool.create();
        upload2D(g.gl, t, img, true);
        release(img);
        return t;
      },
      program: (vs, fs) => createProgram(g.gl, vs, fs),
    };
  }

  /** Creates the scene's source if its type is registered. */
  function startSource(s: ActiveScene): Promise<void> | undefined {
    const g = D.gfx();
    const st = sources[s.def_.source.type];
    if (!g || !st || s.src_) return s.src_?.ready;
    try {
      s.src_ = st.create(s.def_.source as CustomSource, context(s, g));
    } catch (err) {
      report(err, s);
      return;
    }
    s.src_.ready.catch((err) => report(err, s));
    return s.src_.ready;
  }

  /** Resolves when the scene can draw something: its preview, or its source. */
  function showable(s: ActiveScene): Promise<unknown> {
    const g = D.gfx();
    if (!g) return Promise.resolve();
    const src = s.def_.source;
    const tasks: Promise<unknown>[] = [];
    if (src.preview) {
      const p = D.loader
        .load(src.preview, { priority: 'high', signal: s.abort_.signal })
        .then(async (img) => {
          if (s.abort_.signal.aborted) return release(img);
          const geo = geometry(src as EquirectSource);
          const t = await equirectTex(
            { gl: g.gl, textures: g.pool, error: () => {} },
            img,
            geo,
            true,
          );
          if (s.abort_.signal.aborted) return t.tex.forEach(g.pool.remove);
          s.preview_ = t;
          C.request_();
        });
      p.catch((err) => report(err, s));
      tasks.push(p);
    }
    const ready = startSource(s);
    if (ready) tasks.push(ready);
    // With neither a preview nor a registered source, wait for `register()`.
    return tasks.length ? Promise.any(tasks) : new Promise((r) => (s.wait_ = r));
  }

  function begin(s: ActiveScene, tr: ResolvedTransition, silent: boolean): void {
    const from = cur ? cur.id_ : null;
    if (trans) end();
    prev = cur;
    cur = s;
    // A silent reload (after a context restore) keeps the live view, which may have moved.
    if (silent) s.view_ = C.view_;
    else C.view_ = s.view_;
    C.lim_ = s.lim_;
    C.vel_.yaw = C.vel_.pitch = 0;
    C.sync_();
    trans = prev && tr.ms > 0 ? { ...tr, t0: performance.now() } : null;
    if (!trans) {
      drop(prev);
      prev = null;
    }
    C.busy_ = !!trans;
    D.layer.set(s.def_.hotspots || []);
    D.shown(s, from, silent);
    C.request_();
  }

  function end(): void {
    drop(prev);
    prev = trans = null;
    C.busy_ = false;
    D.fade.style.opacity = D.layer.el.style.opacity = '';
    D.layer.order();
  }

  const api: SceneManager = {
    sources,
    async load(id, opts = {}, from, silent = false) {
      const tour = D.tour();
      const def = tour?.scenes[id];
      if (!tour || !def) {
        D.error(errorDetail('SCENE_NOT_FOUND', `No scene "${id}"`));
        return;
      }
      if (trans) end();
      drop(pending);
      const s: ActiveScene = {
        id_: id,
        def_: def,
        view_: entryView(tour, def, C.view_, opts.view),
        lim_: sceneLimits(tour, def),
        abort_: new AbortController(),
        preview_: null,
        src_: null,
        t0_: performance.now(),
        sharp_: false,
      };
      pending = s;
      const tr = resolveTransition(
        [opts.transition, from?.transition, tour.defaults?.transition],
        reducedMotion(),
      );
      const zoom =
        tr.type === 'zoom' && from && cur
          ? C.lookAt_({ yaw: from.yaw, pitch: from.pitch, fov: C.view_.fov * 0.8 }, { ms: ZOOM_MS })
          : undefined;
      const ring = from && C.timer_(() => D.layer.busy(from.id, true), 150);
      try {
        await showable(s);
      } catch (err) {
        if (pending === s) {
          pending = null;
          drop(s);
          if (!cur) D.fail(err);
        }
        return;
      } finally {
        if (ring) ring();
        if (from) D.layer.busy(from.id, false);
      }
      await zoom;
      if (pending !== s) return;
      pending = null;
      begin(s, tr, silent);
    },

    draw(now, f, fp) {
      const g = D.gfx();
      let more = false;
      let a = [0, 1, 0];
      if (trans) {
        const t = Math.min(1, (now - trans.t0) / trans.ms);
        a = transitionFrame(trans.type, t);
        if (t >= 1) end();
        else more = true;
      }
      D.fade.style.opacity = a[2] ? String(a[2]) : '';
      D.layer.el.style.opacity = a[1] < 1 ? String(a[1]) : '';
      if (!g) return more;
      const gl = g.gl;
      gl.viewport(0, 0, f.w, f.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const [s, alpha, fi] of [
        [prev, a[0], fp],
        [cur, a[1], f],
      ] as const) {
        if (!s || !alpha) continue;
        const sharp = s.src_?.sharp();
        if (s.preview_ && !sharp) g.sphere.draw(s.preview_, fi, alpha);
        if (s.src_ && s.src_.draw(fi, alpha)) more = true;
      }
      if (cur && !cur.sharp_ && cur.src_?.sharp()) {
        cur.sharp_ = true;
        C.emitter_.emit('sceneload', { scene: cur.id_, ms: Math.round(now - cur.t0_) });
        const s = cur;
        const run = () => {
          const tour = D.tour();
          if (cur === s && tour)
            preloadLinked({
              tour,
              scene: s.def_,
              view: C.view_,
              loader: D.loader,
              sources,
              net: D.net,
              signal: s.abort_.signal,
            });
        };
        if (D.loader.busy()) s.idle_ = run;
        else run();
      }
      return more;
    },

    cur: () => cur,
    prev: () => prev,
    register(type, st) {
      sources[type] = st;
      for (const s of [cur, pending])
        if (s && s.def_.source.type === type) {
          const r = startSource(s);
          if (r && s.wait_) r.then(s.wait_, s.wait_);
        }
    },
    finish() {
      if (trans) end();
    },
    reload() {
      if (!cur) return;
      const { id_, view_ } = cur;
      drop(cur);
      cur = null;
      void api.load(id_, { view: view_, transition: { type: 'none' } }, undefined, true);
    },
    clear() {
      for (const s of [prev, cur, pending]) drop(s);
      prev = cur = pending = trans = null;
      C.busy_ = false;
      C.lim_ = null;
    },
  };
  return api;
}
