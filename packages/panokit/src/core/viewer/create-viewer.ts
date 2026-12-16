import { createEmitter, type Off } from '../events/emitter';
import { errorDetail, type ErrorCode, type PanokitErrorDetail } from '../events/panokit-error';
import { addStyles, h, reducedMotion } from '../dom/dom';
import { translator } from '../dom/strings';
import { coreCss } from '../dom/styles';
import { easings } from '../view/easing';
import { clampView } from '../view/view-limits';
import {
  dirPitch,
  dirYaw,
  dragTo,
  focal,
  halfTans,
  rotation,
  unproject,
  yawDelta,
  type ViewState,
} from '../view/view-math';
import { createGL } from '../render/gl-context';
import { createSphereProgram } from '../render/sphere-program';
import { createTexturePool } from '../render/texture-pool';
import { createImageLoader } from '../sources/image-loader';
import { equirectSource } from '../sources/equirect-source';
import { cubeSource } from '../sources/cube-source';
import { stepInertia } from '../controls/inertia';
import { pointerControls } from '../controls/pointer-controls';
import { wheelControls } from '../controls/wheel-controls';
import { keyboardControls } from '../controls/keyboard-controls';
import { autorotate } from '../controls/autorotate';
import { hotspotLayer, type Decorator } from '../hotspots/hotspot-layer';
import { hotspotName } from '../hotspots/hotspot-a11y';
import { createSceneManager, entryView, type Gfx } from '../scenes/scene-manager';
import { angleBetween } from '../scenes/preload';
import { checkHotspot, checkTour } from '../tour/validate-tour';
import { createScheduler } from './frame-scheduler';
import type { EquirectSource, Hotspot, Scene, SceneHotspot, Tour } from '../tour/tour-types';
import type {
  CardImpl,
  Core,
  FrameInfo,
  LookAtOptions,
  ModuleContext,
  NetInfo,
  PanokitModule,
  PanokitPlugin,
  Viewer,
  ViewerEvents,
  ViewerOptions,
} from './viewer-state';

interface Tween {
  from: ViewState;
  to: ViewState;
  t0: number;
  ms: number;
  ease: (t: number) => number;
  done: () => void;
}

const pickView = (v: Partial<ViewState>): Partial<ViewState> => {
  const o: Partial<ViewState> = {};
  for (const k of ['yaw', 'pitch', 'fov'] as const) if (typeof v[k] === 'number') o[k] = v[k];
  return o;
};

/** A still image of a source: its preview, or the equirect itself. */
const stillOf = (src: Scene['source']): string =>
  src.preview || (src.type === 'equirect' ? (src as EquirectSource).url : '');

const newFrame = (): FrameInfo => ({
  w: 1,
  h: 1,
  dpr: 1,
  rot: new Float32Array(9),
  tan: new Float32Array(2),
  view: { yaw: 0, pitch: 0, fov: 70 },
  now: 0,
});

/**
 * Creates a viewer in `el` and returns it at once. Loading continues in the background.
 * The viewer renders into a shadow root on `el`, so no styles leak in or out.
 */
export function createViewer(el: HTMLElement, options: ViewerOptions = {}): Viewer {
  const opts = options;
  const root = el.shadowRoot || el.attachShadow({ mode: 'open' });
  root.replaceChildren();
  const t = translator(opts.lang, opts.strings);
  addStyles(root, coreCss);

  // ---- resources that destroy() releases -------------------------------------------------
  const disposers: (() => void)[] = [];
  const timers = new Set<() => void>();
  let listeners = 0;
  let observers = 0;
  let destroyed = false;

  const emitter = createEmitter<ViewerEvents>((err) => console.error(err));
  function error(d: PanokitErrorDetail): void {
    if (__DEV__) console.warn(`Panokit ${d.code}: ${d.message}`, d.url || '');
    emitter.emit('error', d);
  }
  const fail = (code: ErrorCode, message: string, url?: string) =>
    error(errorDetail(code, message, url));

  // ---- DOM -------------------------------------------------------------------------------
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const fade = h('div', { class: 'pk-fade' });
  const fb = h('div', { class: 'pk-fb', hidden: true });
  const live = h('div', { class: 'pk-sr', 'aria-live': 'polite' });
  const desc = h('p', { class: 'pk-sr', id: 'pk-d' });
  const hint = h('div', { class: 'pk-hint', 'aria-hidden': 'true' });
  const keyHelp = h('p', { class: 'pk-sr', id: 'pk-k' });
  const msg = h('div', { class: 'pk-msg', part: 'message', role: 'alert', hidden: true });
  const slot = (c: string) => h('div', { class: 'pk-slot ' + c, part: 'controls controls-' + c });
  const slots = { 'top-start': slot('pk-ts'), 'top-end': slot('pk-te'), bottom: slot('pk-b') };
  const box = h('div', {
    class: 'pk',
    part: 'viewer',
    role: 'region',
    tabindex: 0,
    'aria-describedby': 'pk-d pk-k',
  });
  /** Sets the texts that exist from the start; runs again when a module adds strings. */
  const relabel = (): void => {
    box.setAttribute('aria-roledescription', t('viewer'));
    box.setAttribute('aria-label', tour?.title || t('viewer'));
    hint.textContent = t('wheel');
    keyHelp.textContent = t('keys');
  };

  // ---- shared state ----------------------------------------------------------------------
  let tween: Tween | null = null;
  let dpr = 1;
  let scale = 1;
  const C: Core = {
    opts_: opts,
    host_: el,
    root_: root,
    box_: box,
    canvas_: canvas,
    t_: t,
    emitter_: emitter,
    view_: { yaw: 0, pitch: 0, fov: 70 },
    lim_: null,
    w_: 0,
    h_: 0,
    rot_: new Float64Array(9),
    f_: 1,
    busy_: false,
    gesture_: 0,
    vel_: { yaw: 0, pitch: 0 },
    request_: () => sched.request(),
    sync_() {
      if (C.lim_ && C.w_) clampView(C.view_, C.lim_, C.w_, C.h_);
      rotation(C.view_.yaw, C.view_.pitch, C.rot_);
      C.f_ = focal(C.view_.fov, C.w_ || 1, C.h_ || 1);
    },
    listen_(target, type, fn, o) {
      target.addEventListener(type, fn as EventListener, o);
      listeners++;
      disposers.push(() => {
        target.removeEventListener(type, fn as EventListener, o);
        listeners--;
      });
    },
    timer_(fn, ms) {
      const id = setTimeout(() => {
        timers.delete(cancel);
        fn();
      }, ms);
      const cancel = () => {
        timers.delete(cancel);
        clearTimeout(id);
      };
      timers.add(cancel);
      return cancel;
    },
    input_(kind, start) {
      if (start) {
        C.gesture_++;
        tween?.done();
        C.vel_.yaw = C.vel_.pitch = 0;
        ft.fill(0);
      } else {
        C.gesture_ = Math.max(0, C.gesture_ - 1);
        if (!C.gesture_) {
          layer.order();
          if (scale < 1) {
            scale = 1;
            resize();
          }
        }
      }
      rotor.pause();
      emitter.emit(start ? 'interactionstart' : 'interactionend', { input: kind });
    },
    lookAt_: lookAt,
    closeCard_: () => !!card?.close(),
    isFullscreen_: () => fs,
    home_() {
      const s = scenes.cur();
      return s && tour ? entryView(tour, s.def_, C.view_) : { ...C.view_ };
    },
  };

  const decorators: Decorator[] = [];
  const layer = hotspotLayer(C, decorators, hotspotClick);
  box.append(
    canvas,
    fb,
    fade,
    layer.el,
    slots['top-start'],
    slots['top-end'],
    slots.bottom,
    msg,
    hint,
    live,
    desc,
    keyHelp,
  );
  root.append(box);

  // ---- loading ---------------------------------------------------------------------------
  const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const net: NetInfo = {
    saveData: !!conn?.saveData,
    slow: /2g|3g/.test(conn?.effectiveType || ''),
  };
  const loader = createImageLoader(location.origin, () => {
    const s = scenes.cur();
    const run = s?.idle_;
    if (run) {
      s.idle_ = undefined;
      run();
    }
  });

  let gl: WebGL2RenderingContext | null = null;
  let gfx: Gfx | null = null;
  let started = false;
  let fallback = false;
  let onscreen = true;
  let released = false;
  let tour: Tour | null = null;
  let base = opts.baseUrl || document.baseURI;
  let readySent = false;
  let firstScene = opts.scene;
  let fbScene = '';
  relabel();

  const scenes = createSceneManager(C, {
    gfx: () => gfx,
    loader,
    tour: () => tour,
    layer,
    fade,
    error,
    fail() {
      showMsg(t('image'));
    },
    shown(s, from, silent) {
      if (silent) return;
      live.textContent = t('scene', s.def_.title || s.id_, (s.def_.hotspots || []).length);
      desc.textContent = s.def_.description || '';
      emitter.emit('scenechange', { from, to: s.id_ });
    },
    net,
    visible: () => onscreen && !document.hidden,
  });

  function showMsg(text: string, retry?: () => void): void {
    const b = retry && h('button', { class: 'pk-btn', type: 'button' }, t('retry'));
    if (b) b.onclick = retry!;
    msg.replaceChildren(h('p', null, text), b || '');
    msg.hidden = false;
  }

  // ---- frame -----------------------------------------------------------------------------
  const sched = createScheduler(
    frame,
    () => started && !!gfx && !destroyed && onscreen && !document.hidden,
  );
  const fCur = newFrame();
  const fPrev = newFrame();
  const rot64 = new Float64Array(9);
  const ft = new Float32Array(10);
  const step = { yaw: 0, pitch: 0 };
  const sent = { yaw: NaN, pitch: NaN, fov: NaN };
  let fi = 0;
  let last = 0;
  const keys = keyboardControls(C);
  const rotor = autorotate(C);

  function fill(f: FrameInfo, v: ViewState, now: number): void {
    rotation(v.yaw, v.pitch, rot64);
    f.rot.set(rot64);
    halfTans(v.fov, C.w_ || 1, C.h_ || 1, f.tan);
    f.w = canvas.width;
    f.h = canvas.height;
    f.dpr = dpr;
    f.view = v;
    f.now = now;
  }

  function frame(now: number): boolean {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    let moving = false;
    const v = C.view_;
    if (C.gesture_ && dt) {
      // Adaptive resolution: draw at 0.75 scale when the last 10 frames average over 20 ms.
      ft[fi++ % 10] = dt;
      if (scale === 1 && ft.every((x) => x) && ft.reduce((a, b) => a + b) > 0.2) {
        scale = 0.75;
        resize();
      }
    }
    if (!C.busy_) {
      if (tween) {
        const tw = tween;
        if (tw.t0 < 0) tw.t0 = now;
        const k = tw.ms > 0 ? Math.min(1, (now - tw.t0) / tw.ms) : 1;
        const e = tw.ease(k);
        v.yaw = tw.from.yaw + yawDelta(tw.from.yaw, tw.to.yaw) * e;
        v.pitch = tw.from.pitch + (tw.to.pitch - tw.from.pitch) * e;
        v.fov = tw.from.fov + (tw.to.fov - tw.from.fov) * e;
        if (k >= 1) {
          tw.done();
          layer.order();
        }
        moving = true;
      } else {
        if (
          !C.gesture_ &&
          (C.vel_.yaw || C.vel_.pitch) &&
          stepInertia(C.vel_, (opts.friction || 4) * (reducedMotion() ? 3 : 1), dt, step)
        ) {
          v.yaw += step.yaw;
          v.pitch += step.pitch;
          moving = true;
        }
        if (keys(dt)) moving = true;
        if (rotor.step(dt, now)) moving = true;
      }
    }
    C.sync_();
    fill(fCur, v, now);
    const p = scenes.prev();
    if (p) fill(fPrev, p.view_, now);
    if (scenes.draw(now, fCur, fPrev)) moving = true;
    const cur = scenes.cur();
    if (cur && !readySent) {
      readySent = true;
      emitter.emit('ready', { scene: cur.id_ });
    }
    layer.frame();
    if (v.yaw !== sent.yaw || v.pitch !== sent.pitch || v.fov !== sent.fov) {
      sent.yaw = v.yaw;
      sent.pitch = v.pitch;
      sent.fov = v.fov;
      if (emitter.has('viewchange')) emitter.emit('viewchange', { ...sent });
    }
    if (!moving) last = 0;
    return moving;
  }

  function resize(): void {
    dpr = Math.min(devicePixelRatio || 1, opts.maxPixelRatio || 2) * scale;
    const w = Math.max(1, Math.round(C.w_ * dpr));
    const hh = Math.max(1, Math.round(C.h_ * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== hh) canvas.height = hh;
    C.sync_();
    C.request_();
  }

  // ---- WebGL -----------------------------------------------------------------------------
  function setupGfx(): void {
    const sphere = createSphereProgram(gl!);
    gfx = { gl: gl!, sphere, pool: createTexturePool(gl!) };
    scenes.sources.equirect = equirectSource(sphere);
    scenes.sources.cube = cubeSource(sphere);
  }

  function showStill(): void {
    const s = scenes.cur();
    const img = s && stillOf(s.def_.source);
    fb.replaceChildren(img ? h('img', { src: img, alt: '' }) : '');
    fb.hidden = false;
  }

  function start(): void {
    if (started || destroyed) return;
    started = true;
    gl = createGL(canvas);
    if (gl) {
      try {
        setupGfx();
      } catch (err) {
        if (__DEV__) console.error(err);
        gl = null;
      }
    }
    if (!gl) {
      fallback = true;
      canvas.hidden = true;
      fail('WEBGL_UNAVAILABLE', 'WebGL2 is not available');
    } else {
      C.listen_(canvas, 'webglcontextlost', (e: Event) => {
        e.preventDefault();
        gfx = null;
        sched.stop();
        if (!released) {
          fail('CONTEXT_LOST', 'The WebGL context was lost');
          showStill();
        }
      });
      C.listen_(canvas, 'webglcontextrestored', () => {
        released = false;
        fb.hidden = true;
        setupGfx();
        scenes.reload();
      });
    }
    resize();
    void begin();
  }

  function loseContext(lose: boolean): void {
    const ext = gl?.getExtension('WEBGL_lose_context');
    if (!ext || released === lose) return;
    released = lose;
    if (lose) ext.loseContext();
    else ext.restoreContext();
  }

  // ---- fallback without WebGL2 -------------------------------------------------------------
  function renderFallback(id: string): void {
    const def = tour!.scenes[id];
    const from = fbScene || null;
    fbScene = id;
    const img = stillOf(def.source);
    const list = h('div', { class: 'pk-slot pk-b' });
    for (const hs of def.hotspots || []) {
      const b =
        hs.type === 'link'
          ? h('a', { class: 'pk-btn', href: hs.url, target: '_blank', rel: 'noopener noreferrer' })
          : h('button', { class: 'pk-btn', type: 'button' });
      b.textContent = hotspotName(hs, t);
      b.onclick = (e) => hotspotClick(hs, b, e);
      list.append(b);
    }
    fb.replaceChildren(img ? h('img', { src: img, alt: def.title || '' }) : '', list);
    fb.hidden = false;
    desc.textContent = t('nogl') + ' ' + (def.description || '');
    live.textContent = t('scene', def.title || id, (def.hotspots || []).length);
    emitter.emit('scenechange', { from, to: id });
    if (!readySent) {
      readySent = true;
      emitter.emit('ready', { scene: id });
    }
  }

  // ---- tours and scenes -------------------------------------------------------------------
  let tourToken = 0;

  async function begin(): Promise<void> {
    if (!tour || !started) return;
    const first = firstScene && tour.scenes[firstScene] ? firstScene : tour.firstScene;
    firstScene = undefined;
    await loadScene(first || Object.keys(tour.scenes)[0]);
  }

  async function loadTour(src: string | Tour, baseUrl?: string): Promise<void> {
    const my = ++tourToken;
    msg.hidden = true;
    let data: unknown = src;
    let b = baseUrl || opts.baseUrl || document.baseURI;
    if (typeof src === 'string') {
      b = new URL(src, document.baseURI).href;
      try {
        const r = await fetch(b);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        data = await r.json();
      } catch (err) {
        if (my !== tourToken || destroyed) return;
        fail('TOUR_FETCH_FAILED', String((err as Error).message || err), b);
        showMsg(t('failed'), () => void loadTour(src));
        return;
      }
    }
    if (my !== tourToken || destroyed) return;
    const { tour: checked, errors } = checkTour(data, b);
    if (!checked) {
      if (__DEV__) console.error('Panokit: the tour is not valid.\n' + errors.join('\n'));
      fail('TOUR_INVALID', errors[0] || 'Invalid tour');
      showMsg(t('invalid'));
      return;
    }
    scenes.clear();
    fbScene = '';
    readySent = false;
    tour = checked;
    base = b;
    relabel();
    const ar = tour.defaults?.autorotate;
    rotor.set(opts.autorotate ?? !!ar, ar);
    emitter.emit('tourload', { tour });
    await begin();
  }

  async function loadScene(
    id: string,
    o?: Parameters<Viewer['loadScene']>[1],
    from?: SceneHotspot,
  ): Promise<void> {
    if (destroyed || !tour) return;
    if (fallback) {
      if (tour.scenes[id]) renderFallback(id);
      else fail('SCENE_NOT_FOUND', `No scene "${id}"`);
      return;
    }
    card?.close();
    await scenes.load(id, o, from);
  }

  function hotspotClick(hs: Hotspot, target: HTMLElement, e: Event): void {
    const scene = scenes.cur()?.id_ || fbScene;
    if (
      !emitter.emit('hotspotclick', { hotspot: hs, scene } as ViewerEvents['hotspotclick'], true)
    ) {
      e.preventDefault();
      return;
    }
    if (hs.type === 'scene') void loadScene(hs.scene, { view: hs.targetView }, hs);
    if (hs.type === 'info')
      card?.show({ title: hs.label, text: hs.text, image: hs.image, link: hs.link }, target);
  }

  // ---- card (drawn by panokit/ui) ----------------------------------------------------------
  let card: CardImpl | null = null;

  // ---- lookAt ----------------------------------------------------------------------------
  function lookAt(view: Partial<ViewState>, o: LookAtOptions = {}): Promise<void> {
    tween?.done();
    return new Promise<void>((done) => {
      const from = { ...C.view_ };
      const to = { ...from, ...pickView(view) };
      if (C.lim_ && C.w_) clampView(to, C.lim_, C.w_, C.h_);
      const ang = angleBetween(from, to) + Math.abs(Math.log(to.fov / from.fov)) * 90;
      const e = o.easing || 'easeInOut';
      const tw: Tween = {
        from,
        to,
        t0: -1,
        ms: o.ms ?? Math.min(1200, 300 + ang * 5),
        ease: typeof e === 'function' ? e : easings[e],
        done() {
          if (tween === tw) tween = null;
          done();
        },
      };
      tween = tw;
      if (!sched.frames() && !started) {
        Object.assign(C.view_, to);
        tw.done();
      }
      C.request_();
    });
  }

  // ---- input -----------------------------------------------------------------------------
  let lastTap = { t: -1e9, x: 0, y: 0 };
  // Debug mode (dev build only): frames drawn per second, and yaw and pitch under the pointer.
  const dbg =
    __DEV__ && opts.debug ? { pos: h('span'), fps: h('span', { class: 'pk-fps' }) } : null;
  const pointAt = (x: number, y: number) => {
    const d = [0, 0, 0];
    unproject(C.rot_, C.f_, C.w_, C.h_, x, y, d);
    return d;
  };
  pointerControls(C, (x, y, time) => {
    if (__DEV__ && dbg) {
      const d = pointAt(x, y);
      const snippet = {
        id: 'hotspot-' + Math.round(time % 1e4),
        type: 'info',
        yaw: Math.round(dirYaw(d[0], d[2]) * 10) / 10,
        pitch: Math.round(dirPitch(d[0], d[1], d[2]) * 10) / 10,
        label: '',
      };
      void navigator.clipboard?.writeText(JSON.stringify(snippet)).catch(() => {});
      dbg.pos.textContent = JSON.stringify(snippet) + ' · ' + t('copied');
    }
    if (time - lastTap.t < 300 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
      lastTap.t = -1e9;
      const v = { ...C.view_, fov: C.view_.fov * 0.7 };
      if (C.lim_) clampView(v, C.lim_, C.w_, C.h_);
      dragTo(v, pointAt(x, y), C.w_, C.h_, x, y);
      void lookAt(v, { ms: 300 });
    } else lastTap = { t: time, x, y };
  });
  let hintOff: (() => void) | undefined;
  wheelControls(C, () => {
    hint.classList.add('pk-on');
    hintOff?.();
    hintOff = C.timer_(() => hint.classList.remove('pk-on'), 1500);
  });
  if (__DEV__ && dbg) {
    const panel = h('div', { class: 'pk-dbg' }, dbg.fps, ' · ', dbg.pos);
    Object.assign(panel.style, {
      position: 'absolute',
      left: '8px',
      bottom: '8px',
      padding: '4px 8px',
      font: '12px/1.4 monospace',
      color: '#fff',
      background: 'rgba(0,0,0,.7)',
      pointerEvents: 'none',
    });
    box.append(panel);
    let n0 = 0;
    const tick = (): void => {
      const n = sched.frames();
      dbg.fps.textContent = `${n - n0} frames/s`;
      dbg.fps.dataset.fps = String(n - n0);
      n0 = n;
      C.timer_(tick, 1000);
    };
    tick();
    C.listen_(canvas, 'pointermove', (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const d = pointAt(e.clientX - r.left, e.clientY - r.top);
      dbg.pos.textContent = `yaw ${dirYaw(d[0], d[2]).toFixed(1)} pitch ${dirPitch(d[0], d[1], d[2]).toFixed(1)}`;
    });
  }

  // ---- fullscreen ------------------------------------------------------------------------
  let fs = false;
  function setFs(on: boolean): void {
    if (on === fs) return;
    fs = on;
    emitter.emit('fullscreenchange', { fullscreen: on });
  }
  C.listen_(document, 'fullscreenchange', () => setFs(document.fullscreenElement === el));
  C.listen_(document, 'visibilitychange', () => C.request_());

  // ---- observers -------------------------------------------------------------------------
  function observe(o: ResizeObserver | IntersectionObserver): void {
    o.observe(el);
    observers++;
    disposers.push(() => {
      o.disconnect();
      observers--;
    });
  }
  observe(
    new ResizeObserver((entries) => {
      const r = entries[entries.length - 1].contentRect;
      if (r.width === C.w_ && r.height === C.h_) return;
      C.w_ = r.width;
      C.h_ = r.height;
      resize();
      layer.order();
    }),
  );
  let offTimer: (() => void) | undefined;
  if (opts.lazy !== false && typeof IntersectionObserver === 'function') {
    observe(
      new IntersectionObserver(
        (entries) => {
          onscreen = entries[entries.length - 1].isIntersecting;
          offTimer?.();
          if (onscreen) {
            start();
            loseContext(false);
            C.request_();
          } else if (started) {
            // Far off-screen for 30 s: give the WebGL context back to the browser.
            offTimer = C.timer_(() => loseContext(true), 30000);
          }
        },
        { rootMargin: '200px' },
      ),
    );
  } else queueMicrotask(start);

  // ---- plugins ---------------------------------------------------------------------------
  const kills: (() => void)[] = [];
  /** Elements that are not hotspots but take decorators, such as scene chips. */
  type Extra = [string, Hotspot, HTMLElement];
  const extras = new Set<Extra>();
  function use(p: PanokitPlugin | PanokitModule): void {
    if (destroyed) return;
    const offs: Off[] = [];
    let dead = false;
    let cleanup: void | (() => void);
    const kill = () => {
      if (dead) return;
      dead = true;
      offs.forEach((off) => off());
      try {
        cleanup?.();
      } catch {}
    };
    const crash = (err: unknown) => {
      if (dead) return;
      kill();
      if (__DEV__) console.error(err);
      fail('PLUGIN_FAILED', `${p.name}: ${(err as Error)?.message || err}`);
    };
    const guard =
      <A extends unknown[]>(fn: (...a: A) => void) =>
      (...a: A) => {
        if (!dead)
          try {
            fn(...a);
          } catch (err) {
            crash(err);
          }
      };
    const ctx: ModuleContext = {
      viewer,
      lang: opts.lang || 'en',
      t: t as ModuleContext['t'],
      addStrings(tables) {
        t.add(tables);
        relabel();
      },
      on(type, fn) {
        const off = emitter.on(type, guard(fn));
        offs.push(off);
        return off;
      },
      emit: (type, d, c) => emitter.emit(type, d as ViewerEvents[typeof type], c),
      decorateHotspot(type, fn) {
        const d: Decorator = [type, guard(fn)];
        decorators.push(d);
        offs.push(() => decorators.splice(decorators.indexOf(d) >>> 0, 1));
        layer.decorate(d);
        for (const x of extras) if (x[0] === type) d[1](x[1], x[2]);
      },
      addControl(node, where) {
        slots[where].append(node);
        offs.push(() => node.remove());
      },
      addLayer(node) {
        box.insertBefore(node, msg);
        offs.push(() => node.remove());
      },
      showCard: (c) => card?.show(c),
      closeCard: () => void card?.close(),
      setCard(impl) {
        card = impl;
        offs.push(() => (card = null));
      },
      requestRender: C.request_,
      addStyles: (css) => addStyles(root, css),
      registerSource: (type, st) => scenes.register(type, st),
      decorate(type, hs, node) {
        const x: Extra = [type, hs, node];
        extras.add(x);
        for (const d of decorators) if (d[0] === type) d[1](hs, node);
        return () => extras.delete(x);
      },
    };
    try {
      cleanup = p.setup(ctx);
    } catch (err) {
      crash(err);
    }
    kills.push(kill);
  }

  // ---- public API ------------------------------------------------------------------------
  const hotspotOk = (hs: unknown): Hotspot | null => {
    const errs: string[] = [];
    const ok = checkHotspot(hs, 'hotspot', base, errs, tour ? Object.keys(tour.scenes) : []);
    if (!ok && __DEV__) console.error('Panokit: invalid hotspot.\n' + errs.join('\n'));
    return ok;
  };
  const curHotspots = () => {
    const s = scenes.cur();
    return s ? (s.def_.hotspots = s.def_.hotspots || []) : null;
  };

  const viewer: Viewer = {
    element: el,
    loadTour,
    loadScene: (id, o) => loadScene(id, o),
    getView: () => ({ yaw: C.view_.yaw, pitch: C.view_.pitch, fov: C.view_.fov }),
    setView(v) {
      tween?.done();
      Object.assign(C.view_, pickView(v));
      C.sync_();
      C.request_();
    },
    lookAt,
    startAutorotate: () => rotor.set(true, tour?.defaults?.autorotate),
    stopAutorotate: () => rotor.set(false),
    addHotspot(hs) {
      const ok = hotspotOk(hs);
      const list = curHotspots();
      if (ok && list) {
        list.push(ok);
        layer.add(ok);
      }
    },
    updateHotspot(id, patch) {
      const list = curHotspots();
      const i = list ? list.findIndex((x) => x.id === id) : -1;
      const ok = i >= 0 && hotspotOk({ ...list![i], ...patch });
      if (ok) {
        list![i] = ok;
        layer.update(id, ok);
      }
    },
    removeHotspot(id) {
      const list = curHotspots();
      const i = list ? list.findIndex((x) => x.id === id) : -1;
      if (i >= 0) list!.splice(i, 1);
      layer.remove(id);
    },
    getTour: () => tour,
    getScene: () => scenes.cur()?.id_ || fbScene || null,
    use,
    async requestFullscreen() {
      try {
        await el.requestFullscreen();
      } catch {
        el.classList.add('pk-fs');
        setFs(true);
      }
    },
    async exitFullscreen() {
      if (document.fullscreenElement === el) await document.exitFullscreen().catch(() => {});
      el.classList.remove('pk-fs');
      setFs(false);
    },
    isFullscreen: () => fs,
    on: emitter.on,
    getStats: () => ({
      frames: sched.frames(),
      textures: gfx ? gfx.pool.count() : 0,
      listeners,
      observers,
      timers: timers.size,
      nodes: root.querySelectorAll('*').length,
    }),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      sched.stop();
      tween?.done();
      kills.forEach((k) => k());
      scenes.clear();
      loader.clear();
      disposers.forEach((d) => d());
      [...timers].forEach((c) => c());
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gfx = gl = null;
      root.replaceChildren();
      el.classList.remove('pk-fs');
      emitter.clear();
    },
  };

  for (const m of [...(opts.modules || []), ...(opts.plugins || [])]) use(m);
  if (opts.tour) void loadTour(opts.tour);
  return viewer;
}
