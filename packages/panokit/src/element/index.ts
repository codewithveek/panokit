import { createViewer } from '../core/viewer/create-viewer';
import type {
  Cancelable,
  PanokitModule,
  PanokitPlugin,
  Viewer,
  ViewerEvents,
} from '../core/viewer/viewer-state';
import type { Scene, Tour } from '../core/tour/tour-types';

type Loadable = PanokitModule | PanokitPlugin;

/** The attributes of `<pano-tour>`, for typing it in JSX or templates. */
export interface PanoTourAttributes {
  /** URL of `tour.json`. Changing it loads a new tour. */
  src?: string;
  /** Sets the first scene, and always shows the current scene. */
  scene?: string;
  /** Present: auto-rotate is on, unless the user prefers reduced motion. */
  autorotate?: boolean | '';
  /** The built-in controls. Default `default`. */
  ui?: 'default' | 'minimal' | 'none';
  /** Language of built-in labels (BCP 47). */
  lang?: string;
  /** Present: the tour may come from another origin. */
  'allow-cross-origin'?: boolean | '';
}

/** An event of `<pano-tour>`: the viewer event of the same name, with its payload in `detail`. */
export type PanoTourEvent<K extends keyof ViewerEvents> = CustomEvent<ViewerEvents[K]>;

/** Events sent again on the element as DOM `CustomEvent`s, with the payload in `detail`. */
const EVENTS =
  'ready tourload scenechange sceneload hotspotclick interactionstart interactionend error book fullscreenchange'.split(
    ' ',
  ) as (keyof ViewerEvents)[];

const LOADERS: Record<string, () => Promise<never>> = {
  multires: () => import('../multires/index') as Promise<never>,
  availability: () => import('../availability/index') as Promise<never>,
  gyro: () => import('../gyro/index') as Promise<never>,
  hash: () => import('../hash/index') as Promise<never>,
};

/** Lets the module be imported during server rendering, where `HTMLElement` does not exist. */
const Base = (typeof HTMLElement === 'undefined' ? Object : HTMLElement) as typeof HTMLElement;

/**
 * `<pano-tour>`: a whole tour from one tag.
 *
 * ```html
 * <script type="module" src="https://cdn.jsdelivr.net/npm/panokit/dist/element.js"></script>
 * <pano-tour src="/tours/harbor-light/tour.json" style="height: 70vh"></pano-tour>
 * ```
 *
 * Attributes: `src`, `scene`, `autorotate`, `ui` (`default`, `minimal`, `none`), `lang` and
 * `allow-cross-origin`. It loads the tour only from the page's origin unless
 * `allow-cross-origin` is set, and loads `panokit/ui` and the modules the tour asks for
 * on demand. The viewer is in `element.viewer`.
 */
export class PanoTour extends Base {
  static observedAttributes = ['src', 'scene', 'autorotate', 'ui', 'lang'];
  /** The viewer, while the element is in the document. */
  viewer: Viewer | null = null;
  // Short private names: they survive minification.
  /** Counts loads, so a slow one cannot win over a newer one. */
  #n = 0;
  /** Someone listens for `viewchange`. */
  #vc = false;

  connectedCallback(): void {
    this.#b();
  }

  disconnectedCallback(): void {
    this.viewer?.destroy();
    this.viewer = null;
  }

  attributeChangedCallback(name: string, old: string | null, val: string | null): void {
    const v = this.viewer;
    if (!v || old === val) return;
    if (name === 'scene') {
      if (val && val !== v.getScene()) void v.loadScene(val);
    } else if (name === 'autorotate') {
      if (val === null) v.stopAutorotate();
      else v.startAutorotate();
    } else if (name === 'src') void this.#l();
    else this.#b();
  }

  override addEventListener(
    type: string,
    fn: EventListenerOrEventListenerObject,
    o?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, fn, o);
    // `viewchange` fires on every moving frame, so it is sent only once someone listens.
    if (type === 'viewchange' && !this.#vc) {
      this.#vc = true;
      this.#on('viewchange');
    }
  }

  #on(type: keyof ViewerEvents): void {
    this.viewer?.on(type, (d) => {
      const e = new CustomEvent(type, { detail: d, cancelable: 'preventDefault' in d });
      if (!this.dispatchEvent(e)) (d as Cancelable).preventDefault();
      if (type === 'scenechange') this.setAttribute('scene', (d as { to: string }).to);
    });
  }

  #b(): void {
    this.viewer?.destroy();
    const ui = this.getAttribute('ui');
    const v = (this.viewer = createViewer(this, {
      lang: this.lang || document.documentElement.lang || undefined,
      scene: this.getAttribute('scene') || undefined,
      autorotate: this.hasAttribute('autorotate') || undefined,
    }));
    for (const type of EVENTS) this.#on(type);
    if (this.#vc) this.#on('viewchange');
    if (ui !== 'none')
      void import('../ui/index').then(
        (m) => v.use(m.ui({ controls: ui === 'minimal' ? 'minimal' : 'default' })),
        () => {},
      );
    void this.#l();
  }

  async #l(): Promise<void> {
    const v = this.viewer;
    const my = ++this.#n;
    const src = this.getAttribute('src');
    if (!v || !src) return;
    const url = new URL(src, document.baseURI).href;
    if (new URL(url).origin !== location.origin && !this.hasAttribute('allow-cross-origin')) {
      this.dispatchEvent(
        new CustomEvent('error', {
          detail: {
            code: 'CORS_BLOCKED',
            message: 'Cross-origin tour',
            recoverable: false,
            url,
          },
        }),
      );
      return;
    }
    let tour: Tour;
    try {
      const r = await fetch(url);
      if (!r.ok) throw r;
      tour = (await r.json()) as Tour;
    } catch {
      // The viewer tries again, reports the failure and shows a Retry button.
      if (my === this.#n) void v.loadTour(url);
      return;
    }
    const mods: Promise<Loadable>[] = [];
    const scenes = Object.values(Object(tour?.scenes) as Record<string, Scene>);
    const p = Object(tour?.plugins) as Record<string, object>;
    if (scenes.some((s) => s?.source?.type === 'multires')) p.multires = {};
    // Modules and plugins the tour asks for, with their settings from tour.json. Each
    // module exports a factory of its own name.
    for (const k in LOADERS)
      if (p[k])
        mods.push(LOADERS[k]().then((m: Record<string, (o: object) => Loadable>) => m[k](p[k])));
    const loaded = await Promise.all(mods).catch(() => []);
    if (my !== this.#n || v !== this.viewer) return;
    for (const m of loaded) v.use(m);
    await v.loadTour(tour, url);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pano-tour': PanoTour;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('pano-tour'))
  customElements.define('pano-tour', PanoTour);
