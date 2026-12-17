import { h } from '../dom/dom';
import { halfFovs, project, toDir } from '../view/view-math';
import { hotspotName, tabOrder } from './hotspot-a11y';
import type { Hotspot } from '../tour/tour-types';
import type { Core } from '../viewer/viewer-state';

/** A decorator registered by a plugin: hotspot type (or `*`) and function. */
export type Decorator = [string, (h: Hotspot, el: HTMLElement) => void];

interface Item {
  h: Hotspot;
  el: HTMLElement;
  d: Float64Array;
  off: boolean;
  x: number;
  y: number;
}

export interface HotspotLayer {
  readonly el: HTMLElement;
  set(list: Hotspot[]): void;
  add(hs: Hotspot): void;
  update(id: string, patch: Partial<Hotspot>): void;
  remove(id: string): void;
  list(): Hotspot[];
  /** Moves the hotspots for the current view. Never reads layout. */
  frame(): void;
  /** Puts the tab order back to left-to-right from the current view. */
  order(): void;
  /** Shows the progress ring on a hotspot. */
  busy(id: string, on: boolean): void;
  /** Runs a new decorator on the existing hotspots. */
  decorate(d: Decorator): void;
}

/**
 * HTML hotspots placed by yaw and pitch. Each frame they move with CSS transforms.
 * Hidden hotspots fade out but stay in the tab order; focusing one turns the view to it.
 */
export function hotspotLayer(
  C: Core,
  decorators: Decorator[],
  click: (hs: Hotspot, el: HTMLElement, e: Event) => void,
): HotspotLayer {
  const layer = h('div', { class: 'pk-hs', part: 'hotspots' });
  let items: Item[] = [];
  const p = [0, 0];

  function run(d: Decorator, it: Item): void {
    if (d[0] === '*' || d[0] === it.h.type) d[1](it.h, it.el);
  }

  function build(hs: Hotspot): Item {
    let el: HTMLElement | void = undefined;
    if (hs.type === 'custom') el = hs.render?.(hs) || C.opts_.renderHotspot?.(hs);
    if (!el) {
      el =
        hs.type === 'link'
          ? h('a', { href: hs.url, target: '_blank', rel: 'noopener noreferrer' })
          : h('button', { type: 'button' });
      el.append(h('span', { class: 'pk-l', 'aria-hidden': 'true' }, hs.label));
    }
    el.classList.add('pk-h', 'pk-off');
    if (hs.className) el.classList.add(...hs.className.split(/\s+/).filter(Boolean));
    el.setAttribute('part', 'hotspot hotspot-' + hs.type);
    el.dataset.type = hs.type;
    el.dataset.id = hs.id;
    el.setAttribute('aria-label', hotspotName(hs, C.t_));
    const d = new Float64Array(3);
    toDir(hs.yaw, hs.pitch, d);
    const it: Item = { h: hs, el, d, off: true, x: NaN, y: NaN };
    el.addEventListener('click', (e) => click(it.h, it.el, e));
    el.addEventListener('focus', () => {
      if (it.off) C.lookAt_({ yaw: it.h.yaw, pitch: it.h.pitch });
    });
    for (const dec of decorators) run(dec, it);
    return it;
  }

  const find = (id: string) => items.findIndex((it) => it.h.id === id);

  const api: HotspotLayer = {
    el: layer,
    set(list) {
      items = list.map(build);
      layer.replaceChildren(...items.map((it) => it.el));
      api.order();
    },
    add(hs) {
      const it = build(hs);
      items.push(it);
      layer.append(it.el);
      C.request_();
    },
    update(id, patch) {
      const i = find(id);
      if (i < 0) return;
      const old = items[i];
      const hs = { ...old.h, ...patch } as Hotspot;
      const key = (x: Hotspot) => JSON.stringify({ ...x, yaw: 0, pitch: 0 });
      if (key(hs) === key(old.h)) {
        // A move keeps the element, so focus, pointer capture and listeners stay.
        old.h = hs;
        toDir(hs.yaw, hs.pitch, old.d);
      } else {
        const it = (items[i] = build(hs));
        old.el.replaceWith(it.el);
      }
      C.request_();
    },
    remove(id) {
      const i = find(id);
      if (i >= 0) items.splice(i, 1)[0].el.remove();
    },
    list: () => items.map((it) => it.h),
    frame() {
      for (const it of items) {
        const on =
          project(C.rot_, C.f_, C.w_, C.h_, it.d, p) &&
          p[0] > -40 &&
          p[0] < C.w_ + 40 &&
          p[1] > -40 &&
          p[1] < C.h_ + 40;
        if (on) {
          const x = Math.round(p[0] * 10) / 10;
          const y = Math.round(p[1] * 10) / 10;
          if (x !== it.x || y !== it.y) {
            it.el.style.transform = `translate3d(${x}px,${y}px,0)`;
            it.x = x;
            it.y = y;
          }
        }
        if (on === it.off) it.el.classList.toggle('pk-off', (it.off = !on));
      }
    },
    order() {
      if (layer.contains(C.root_.activeElement) || !C.w_) return;
      const sorted = tabOrder(
        items.map((it) => ({ yaw: it.h.yaw, it })),
        C.view_.yaw - halfFovs(C.view_.fov, C.w_, C.h_)[0],
      ).map((s) => s.it);
      if (sorted.some((it, i) => it !== items[i])) {
        items = sorted;
        layer.append(...items.map((it) => it.el));
      }
    },
    busy(id, on) {
      const el = items[find(id)]?.el;
      if (el) {
        el.classList.toggle('pk-busy', on);
        el.setAttribute('aria-busy', String(on));
      }
    },
    decorate(d) {
      for (const it of items) run(d, it);
    },
  };
  return api;
}
