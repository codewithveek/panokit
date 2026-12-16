import { h } from '../core/dom/dom';
import type { PanokitModule } from '../core/viewer/viewer-state';
import type { SceneHotspot } from '../core/tour/tour-types';
import { createCard } from './card';
import { uiCss } from './ui-styles';
import { uiStrings } from './ui-strings';

export interface UiOptions {
  /** `default`: zoom, full screen and the scene list. `minimal`: full screen only. */
  controls?: 'default' | 'minimal';
}

const icon = (d: string): SVGElement => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
};

/**
 * `panokit/ui`: the default controls, the info card, the scene list and their styles, plus
 * French strings for the whole viewer.
 *
 * ```ts
 * import { ui } from 'panokit/ui';
 * createViewer(el, { tour: 'tour.json', modules: [ui()] });
 * ```
 */
export function ui(o: UiOptions = {}): PanokitModule {
  return {
    name: 'ui',
    setup(ctx) {
      const { viewer, t } = ctx;
      ctx.addStrings(uiStrings);
      ctx.addStyles(uiCss);
      ctx.setCard(createCard(ctx));
      const full = o.controls !== 'minimal';

      const button = (label: string, d: string, fn: () => void): HTMLButtonElement => {
        const b = h('button', { class: 'pk-ui', type: 'button', 'aria-label': t(label) }, icon(d));
        b.onclick = fn;
        ctx.addControl(b, 'top-end');
        return b;
      };
      const zoom = (k: number) => () =>
        void viewer.lookAt({ fov: viewer.getView().fov * k }, { ms: 250 });
      if (full) {
        button('zoomIn', 'M11 5h2v14h-2zM5 11h14v2H5z', zoom(0.7));
        button('zoomOut', 'M5 11h14v2H5z', zoom(1 / 0.7));
      }
      const fs = button(
        'full',
        'M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z',
        () => void (viewer.isFullscreen() ? viewer.exitFullscreen() : viewer.requestFullscreen()),
      );
      fs.setAttribute('aria-pressed', 'false');
      ctx.on('fullscreenchange', (e) => fs.setAttribute('aria-pressed', String(e.fullscreen)));
      if (!full) return;

      // Scene list: one chip per scene; the current one has aria-current.
      const nav = h('nav', { class: 'pk-chips', 'aria-label': t('scenes'), hidden: true });
      ctx.addControl(nav, 'bottom');
      const chips = new Map<string, HTMLElement>();
      let offs: (() => void)[] = [];
      const mark = (id: string | null) =>
        chips.forEach((b, k) => b.toggleAttribute('aria-current', k === id));
      ctx.on('tourload', ({ tour }) => {
        offs.forEach((off) => off());
        offs = [];
        chips.clear();
        const ids = Object.keys(tour.scenes);
        nav.hidden = ids.length < 2;
        nav.replaceChildren(
          ...ids.map((id) => {
            const s = tour.scenes[id];
            const label = s.title || id;
            const b = h('button', { class: 'pk-chip', type: 'button', part: 'chip' }, label);
            b.onclick = () => void viewer.loadScene(id);
            chips.set(id, b);
            const pseudo: SceneHotspot = { id, type: 'scene', scene: id, label, yaw: 0, pitch: 0 };
            pseudo.data = s.data;
            offs.push(ctx.decorate('chip', pseudo, b));
            return b;
          }),
        );
        mark(viewer.getScene());
      });
      ctx.on('scenechange', (e) => mark(e.to));
      return () => offs.forEach((off) => off());
    },
  };
}

export default ui;
