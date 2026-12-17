import {
  checkTour,
  createViewer,
  type Hotspot,
  type PanokitPlugin,
  type Scene,
  type Tour,
  type Viewer,
} from 'panokit';
import { multires } from 'panokit/multires';
import { ui } from 'panokit/ui';
import { round1, screenToView } from './pick.ts';
import {
  compact,
  newTour,
  removeScene,
  renameScene,
  retype,
  roundView,
  setData,
  slug,
  unique,
} from './tour-edit.ts';

// The hotspot editor: a scene list, the real viewer and an inspector. The editor's own copy
// of the tour is the source of truth; the viewer shows it.

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TOKEN = document.querySelector<HTMLMetaElement>('meta[name=editor-token]')!.content;
const BASE = new URL('/tour/', location.href).href;
const ID = /^[A-Za-z0-9_-]+$/;

const S = {
  tour: newTour('Tour'),
  scene: null as string | null,
  hotspot: null as string | null,
  dirty: false,
  preview: false,
  adding: false,
  /** Choosing a hotspot's arrival view in its target scene. */
  picking: null as { from: string; hotspot: string } | null,
};
let viewer: Viewer | null = null;
/** The current scene's hotspot elements, by id. */
const els = new Map<string, HTMLElement>();

// ---- helpers ---------------------------------------------------------------------------

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && k !== 'list' && k !== 'for')
      (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids) if (kid) el.append(kid);
  return el;
}

let uid = 0;
/** A label and its control, side by side, so the label names only the control. */
function field(
  label: string,
  input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
): HTMLDivElement {
  input.id ||= 'f' + ++uid;
  return h('div', { class: 'field' }, h('label', { for: input.id }, label), input);
}

function text(
  value: string | undefined,
  set: (v: string) => void,
  props: Record<string, unknown> = {},
): HTMLInputElement {
  return h('input', { value: value ?? '', autocomplete: 'off', oninput: onValue(set), ...props });
}

function num(
  value: number | undefined,
  set: (v: number | undefined) => void,
  props: Record<string, unknown> = {},
): HTMLInputElement {
  return h('input', {
    type: 'number',
    step: '0.1',
    value: value === undefined ? '' : String(value),
    oninput: (e: Event) => {
      const v = (e.target as HTMLInputElement).value;
      const n = Number(v);
      if (v === '') set(undefined);
      else if (Number.isFinite(n)) set(n);
    },
    ...props,
  });
}

function onValue(set: (v: string) => void) {
  return (e: Event) => set((e.target as HTMLInputElement).value);
}

function status(msg: string): void {
  $('status').textContent = msg;
}

function showErrors(errors: string[], title = 'tour.json was not saved:'): void {
  const box = $('errors');
  box.replaceChildren();
  if (errors.length)
    box.append(h('p', {}, title), h('ul', {}, ...errors.map((e) => h('li', {}, e))));
}

function changed(): void {
  S.dirty = true;
  status('Unsaved changes');
}

const scene = (): Scene | null => (S.scene ? (S.tour.scenes[S.scene] ?? null) : null);
const hotspot = (): Hotspot | null => scene()?.hotspots?.find((x) => x.id === S.hotspot) ?? null;
const sceneIds = () => Object.keys(S.tour.scenes);

async function api(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const r = await fetch(path, {
    ...init,
    headers: { 'x-editor-token': TOKEN, ...init.headers },
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { body });
  return body;
}

// ---- viewer ----------------------------------------------------------------------------

/** The tour as the viewer sees it: opening on the selected scene, without plugins. */
function viewTour(): Tour {
  const t = structuredClone(S.tour);
  if (S.scene) t.firstScene = S.scene;
  if (!S.preview) delete t.plugins;
  return t;
}

/** Edits hotspots in the viewer: a drag moves one, a click selects it. */
function editing(): PanokitPlugin {
  return {
    name: 'editor',
    setup(ctx) {
      ctx.addStyles(
        '.pk-h{cursor:grab}.pk-h.ed-sel{outline:3px solid #f59e0b;outline-offset:3px}' +
          '.pk-h .pk-l{clip:auto;width:auto;height:auto;left:50%;top:calc(100% + 4px);transform:translateX(-50%);padding:0 6px;border-radius:4px;background:#fff;color:#15181d;font:12px system-ui}',
      );
      ctx.decorateHotspot('*', (hs, el) => {
        els.set(hs.id, el);
        el.classList.toggle('ed-sel', hs.id === S.hotspot);
        el.addEventListener('pointerdown', (e) => drag(e, hs.id, el));
      });
      ctx.on('hotspotclick', (e) => {
        // In the editor a click selects; scene hotspots do not move on.
        e.preventDefault();
        select(e.hotspot.id);
      });
    },
  };
}

function mountViewer(): void {
  viewer?.destroy();
  viewer = null;
  els.clear();
  const has = sceneIds().length > 0;
  $('empty').hidden = has;
  $('viewer').hidden = !has;
  if (!has) return;
  const v = createViewer($('viewer'), {
    tour: viewTour(),
    baseUrl: BASE,
    modules: S.preview ? [multires(), ui()] : [multires(), editing()],
    lazy: false,
    wheel: 'always',
    autorotate: false,
    lang: 'en',
  });
  viewer = v;
  v.on('scenechange', ({ to }) => {
    els.clear();
    if (S.picking || to === S.scene) return;
    S.scene = to;
    S.hotspot = null;
    render();
  });
  v.on('error', (e) => status(e.message));
}

/** Shows the edited hotspot in the viewer. */
function refreshHotspot(id: string, oldId = id): void {
  const hs = scene()?.hotspots?.find((x) => x.id === id);
  if (!viewer || !hs) return;
  viewer.removeHotspot(oldId);
  els.delete(oldId);
  viewer.addHotspot(structuredClone(hs));
}

function goTo(id: string): void {
  if (!viewer) return mountViewer();
  els.clear();
  void viewer.loadScene(id, { transition: { type: 'none' } });
}

// ---- interaction -----------------------------------------------------------------------

function point(e: { clientX: number; clientY: number }): { yaw: number; pitch: number } {
  const r = $('viewer').getBoundingClientRect();
  return screenToView(viewer!.getView(), r, e.clientX - r.left, e.clientY - r.top);
}

function drag(e: PointerEvent, id: string, el: HTMLElement): void {
  if (S.preview || S.picking || e.button) return;
  // Keep the viewer from turning while a hotspot moves.
  e.stopPropagation();
  el.setPointerCapture(e.pointerId);
  const x0 = e.clientX;
  const y0 = e.clientY;
  let moved = false;
  const move = (m: PointerEvent) => {
    if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
    if (!moved) select(id);
    moved = true;
    const p = point(m);
    const hs = scene()?.hotspots?.find((x) => x.id === id);
    if (!hs) return;
    hs.yaw = p.yaw;
    hs.pitch = p.pitch;
    viewer?.updateHotspot(id, p);
    syncPosition(hs);
  };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    if (moved) changed();
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

/** Updates the yaw and pitch fields while a hotspot is dragged. */
function syncPosition(hs: Hotspot): void {
  const ins = $('inspector');
  const yaw = ins.querySelector<HTMLInputElement>('[name=yaw]');
  const pitch = ins.querySelector<HTMLInputElement>('[name=pitch]');
  if (yaw && pitch && S.hotspot === hs.id) {
    yaw.value = String(hs.yaw);
    pitch.value = String(hs.pitch);
  }
}

function addHotspot(at: { yaw: number; pitch: number }): void {
  const s = scene();
  if (!s || !S.scene) return;
  const list = (s.hotspots ??= []);
  const all = Object.values(S.tour.scenes).flatMap((x) => (x.hotspots ?? []).map((y) => y.id));
  const hs: Hotspot = {
    id: unique('hotspot-' + (list.length + 1), all),
    type: 'info',
    yaw: at.yaw,
    pitch: at.pitch,
    label: 'New hotspot',
  };
  list.push(hs);
  viewer?.addHotspot(structuredClone(hs));
  setAdding(false);
  select(hs.id);
  changed();
  // Name it next.
  $('inspector').querySelector<HTMLInputElement>('[name=label]')?.select();
}

function setAdding(on: boolean): void {
  S.adding = on;
  $('add').setAttribute('aria-pressed', String(on));
  $('stage').classList.toggle('adding', on);
  $('hint').textContent = on ? 'Click the panorama to place the hotspot. Esc cancels.' : '';
}

function select(id: string | null): void {
  S.hotspot = id;
  for (const [k, el] of els) el.classList.toggle('ed-sel', k === id);
  renderInspector();
}

function selectScene(id: string): void {
  if (S.picking) return;
  S.scene = id;
  S.hotspot = null;
  render();
  goTo(id);
}

// ---- rendering -------------------------------------------------------------------------

function render(): void {
  renderScenes();
  renderInspector();
  renderSettings();
  ($('tour-title') as HTMLInputElement).value = S.tour.title ?? '';
  for (const id of ['add', 'add-center', 'start-view'])
    ($(id) as HTMLButtonElement).disabled = S.preview || !S.scene || !!S.picking;
}

function renderScenes(): void {
  const list = $('scenes');
  list.replaceChildren(
    ...sceneIds().map((id) => {
      const s = S.tour.scenes[id];
      const first = (S.tour.firstScene ?? sceneIds()[0]) === id;
      return h(
        'li',
        {},
        h(
          'button',
          {
            type: 'button',
            'aria-current': id === S.scene ? 'true' : undefined,
            onclick: () => selectScene(id),
          },
          s.title || id,
          h('small', {}, `${id} · ${s.hotspots?.length ?? 0} hotspots${first ? ' · first' : ''}`),
        ),
      );
    }),
  );
}

function renderInspector(): void {
  const box = $('inspector');
  const hs = hotspot();
  const s = scene();
  box.replaceChildren(
    hs ? hotspotForm(hs) : s ? sceneForm(s) : h('h2', { id: 'inspector-h' }, 'Inspector'),
  );
}

function sceneForm(s: Scene): DocumentFragment {
  const id = S.scene!;
  const f = document.createDocumentFragment();
  const first = (S.tour.firstScene ?? sceneIds()[0]) === id;
  f.append(
    h('h2', { id: 'inspector-h' }, 'Scene'),
    field(
      'Title',
      text(s.title, (v) => {
        s.title = v || undefined;
        renderScenes();
        changed();
      }),
    ),
    field(
      'Description',
      h('textarea', {
        value: s.description ?? '',
        oninput: onValue((v) => {
          s.description = v || undefined;
          changed();
        }),
      }),
    ),
    field(
      'Scene id',
      text(id, () => {}, {
        name: 'scene-id',
        onchange: (e: Event) => {
          const input = e.target as HTMLInputElement;
          const v = input.value.trim();
          if (!ID.test(v) || (v !== id && S.tour.scenes[v])) {
            input.value = id;
            return status('Scene ids must be unique: letters, digits, - and _');
          }
          renameScene(S.tour, id, v);
          S.scene = v;
          changed();
          render();
          mountViewer();
        },
      }),
    ),
    field(
      'Room type (availability)',
      text(s.data?.roomType as string | undefined, (v) => {
        setData(s, 'roomType', v.trim());
        changed();
      }),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Start view'),
      h(
        'p',
        { class: 'muted' },
        s.view
          ? `Yaw ${s.view.yaw ?? 0}°, pitch ${s.view.pitch ?? 0}°, field of view ${s.view.fov ?? '—'}°`
          : 'Not set: the scene opens at yaw 0.',
      ),
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          { type: 'button', onclick: setStartView, disabled: S.preview },
          'Set from current view',
        ),
      ),
    ),
    h(
      'div',
      { class: 'actions' },
      h(
        'button',
        {
          type: 'button',
          disabled: first,
          onclick: () => {
            S.tour.firstScene = id;
            changed();
            render();
          },
        },
        first ? 'First scene' : 'Make first scene',
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'danger',
          onclick: () => {
            if (!confirm(`Delete the scene “${s.title || id}”? Its files stay in the folder.`))
              return;
            const n = removeScene(S.tour, id);
            S.scene = sceneIds()[0] ?? null;
            S.hotspot = null;
            changed();
            if (n) status(`Deleted ${id} and ${n} hotspot(s) that led to it`);
            render();
            mountViewer();
          },
        },
        'Delete scene',
      ),
    ),
  );
  return f;
}

function hotspotForm(hs: Hotspot): DocumentFragment {
  const f = document.createDocumentFragment();
  const others = sceneIds().filter((x) => x !== S.scene);
  const update = (re = false) => {
    changed();
    if (re) refreshHotspot(hs.id);
  };
  const type = h(
    'select',
    {
      name: 'type',
      onchange: (e: Event) => {
        const t = (e.target as HTMLSelectElement).value as 'info' | 'scene' | 'link';
        const list = scene()!.hotspots!;
        const i = list.indexOf(hs);
        list[i] = retype(hs, t, others);
        update(true);
        renderInspector();
      },
    },
    ...(['info', 'scene', 'link'] as const).map((t) =>
      h(
        'option',
        { value: t, selected: hs.type === t },
        { info: 'Info card', scene: 'Go to a scene', link: 'Web link' }[t],
      ),
    ),
  );
  f.append(
    h('h2', { id: 'inspector-h' }, 'Hotspot'),
    field('Type', type),
    field(
      'Label',
      text(
        hs.label,
        (v) => {
          hs.label = v;
          update(true);
        },
        { name: 'label', required: true },
      ),
    ),
  );
  if (hs.type === 'info')
    f.append(
      field(
        'Text',
        h('textarea', {
          value: hs.text ?? '',
          oninput: onValue((v) => {
            hs.text = v || undefined;
            update(true);
          }),
        }),
      ),
      field(
        'Image URL',
        text(hs.image, (v) => {
          hs.image = v.trim() || undefined;
          update(true);
        }),
      ),
      field(
        'Learn more link',
        text(hs.link, (v) => {
          hs.link = v.trim() || undefined;
          update(true);
        }),
      ),
    );
  if (hs.type === 'link')
    f.append(
      field(
        'URL',
        text(
          hs.url,
          (v) => {
            hs.url = v.trim();
            update(true);
          },
          { type: 'url' },
        ),
      ),
    );
  if (hs.type === 'scene') {
    const tv = hs.targetView;
    f.append(
      field(
        'Target scene',
        h(
          'select',
          {
            name: 'scene',
            onchange: (e: Event) => {
              hs.scene = (e.target as HTMLSelectElement).value;
              delete hs.targetView;
              update(true);
              renderInspector();
            },
          },
          ...(others.includes(hs.scene) ? [] : [h('option', { value: hs.scene }, hs.scene)]),
          ...others.map((id) =>
            h('option', { value: id, selected: id === hs.scene }, S.tour.scenes[id].title || id),
          ),
        ),
      ),
      h(
        'fieldset',
        {},
        h('legend', {}, 'Arrival view'),
        h(
          'div',
          { class: 'row' },
          field(
            'Yaw',
            num(tv?.yaw === 'same' ? undefined : tv?.yaw, (v) => {
              setTarget(hs, 'yaw', v);
              update();
            }),
          ),
          field(
            'Pitch',
            num(tv?.pitch, (v) => {
              setTarget(hs, 'pitch', v);
              update();
            }),
          ),
          field(
            'Zoom (fov)',
            num(tv?.fov, (v) => {
              setTarget(hs, 'fov', v);
              update();
            }),
          ),
        ),
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            {
              type: 'button',
              disabled: !S.tour.scenes[hs.scene] || S.preview,
              onclick: () => startPicking(hs),
            },
            'Pick in target scene',
          ),
        ),
      ),
    );
  }
  if (hs.type === 'info' || hs.type === 'scene')
    f.append(
      field(
        'Room type (availability)',
        text(hs.data?.roomType as string | undefined, (v) => {
          setData(hs, 'roomType', v.trim());
          update(true);
        }),
      ),
    );
  f.append(
    h(
      'div',
      { class: 'row' },
      field(
        'Yaw',
        num(
          hs.yaw,
          (v) => {
            hs.yaw = round1(v ?? 0);
            viewer?.updateHotspot(hs.id, { yaw: hs.yaw });
            update();
          },
          { name: 'yaw' },
        ),
      ),
      field(
        'Pitch',
        num(
          hs.pitch,
          (v) => {
            hs.pitch = round1(Math.max(-90, Math.min(90, v ?? 0)));
            viewer?.updateHotspot(hs.id, { pitch: hs.pitch });
            update();
          },
          { name: 'pitch', min: -90, max: 90 },
        ),
      ),
    ),
    field(
      'Hotspot id',
      text(hs.id, () => {}, {
        name: 'hotspot-id',
        onchange: (e: Event) => {
          const input = e.target as HTMLInputElement;
          const v = input.value.trim();
          const taken = scene()!.hotspots!.some((x) => x !== hs && x.id === v);
          if (!ID.test(v) || taken) {
            input.value = hs.id;
            return status('Hotspot ids must be unique in the scene: letters, digits, - and _');
          }
          const old = hs.id;
          hs.id = v;
          S.hotspot = v;
          refreshHotspot(v, old);
          changed();
        },
      }),
    ),
    h(
      'div',
      { class: 'actions' },
      h('button', { type: 'button', onclick: () => select(null) }, 'Done'),
      h('button', { type: 'button', class: 'danger', onclick: deleteHotspot }, 'Delete hotspot'),
    ),
  );
  return f;
}

function setTarget(
  hs: Hotspot & { type: 'scene' },
  key: 'yaw' | 'pitch' | 'fov',
  v: number | undefined,
): void {
  const tv = compact({ ...hs.targetView, [key]: v === undefined ? undefined : round1(v) });
  if (Object.keys(tv).length) hs.targetView = tv;
  else delete hs.targetView;
}

function deleteHotspot(): void {
  const s = scene();
  const id = S.hotspot;
  if (!s?.hotspots || !id) return;
  s.hotspots = s.hotspots.filter((x) => x.id !== id);
  if (!s.hotspots.length) delete s.hotspots;
  viewer?.removeHotspot(id);
  els.delete(id);
  select(null);
  renderScenes();
  changed();
}

function setStartView(): void {
  const s = scene();
  if (!s || !viewer) return;
  s.view = roundView(viewer.getView());
  changed();
  renderInspector();
  status('Start view set');
}

function startPicking(hs: Hotspot & { type: 'scene' }): void {
  if (!viewer || !S.scene) return;
  S.picking = { from: S.scene, hotspot: hs.id };
  $('pick').hidden = false;
  render();
  els.clear();
  void viewer.loadScene(hs.scene, { transition: { type: 'none' } });
  $('pick-use').focus();
}

function endPicking(use: boolean): void {
  const p = S.picking;
  if (!p || !viewer) return;
  if (use) {
    const hs = S.tour.scenes[p.from]?.hotspots?.find((x) => x.id === p.hotspot);
    if (hs?.type === 'scene') {
      hs.targetView = roundView(viewer.getView());
      changed();
    }
  }
  S.picking = null;
  $('pick').hidden = true;
  S.scene = p.from;
  S.hotspot = p.hotspot;
  els.clear();
  void viewer.loadScene(p.from, { transition: { type: 'none' } });
  render();
}

function renderSettings(): void {
  const t = S.tour;
  const plugins = (t.plugins ??= {}) as Record<string, unknown>;
  const av = (plugins.availability ?? {}) as Record<string, string | undefined>;
  const setAv = (k: string, v: string) => {
    const next = { ...(plugins.availability as object), [k]: v.trim() || undefined };
    if (Object.values(next).some(Boolean)) plugins.availability = next;
    else delete plugins.availability;
    changed();
  };
  const check = (name: string, label: string) =>
    h(
      'label',
      { class: 'check' },
      h('input', {
        type: 'checkbox',
        checked: !!plugins[name],
        onchange: (e: Event) => {
          plugins[name] = (e.target as HTMLInputElement).checked || undefined;
          changed();
        },
      }),
      label,
    );
  $('settings-body').replaceChildren(
    h(
      'fieldset',
      {},
      h('legend', {}, 'Availability'),
      field(
        'Endpoint',
        text(av.endpoint, (v) => setAv('endpoint', v), { placeholder: '/api/availability' }),
      ),
      field(
        'Booking URL',
        text(av.bookingUrl, (v) => setAv('bookingUrl', v), {
          placeholder: 'https://…?room={roomType}&in={checkIn}&out={checkOut}',
        }),
      ),
      field(
        'Hotel time zone',
        text(av.timeZone, (v) => setAv('timeZone', v), { placeholder: 'Africa/Lagos' }),
      ),
    ),
    check('gyro', 'Look around by turning the phone (gyro)'),
    check('hash', 'Keep the scene in the address (hash)'),
  );
}

/** Drops the editor's empty leftovers, so the saved file stays tidy. */
function cleaned(): Tour {
  const t = structuredClone(S.tour);
  if (t.plugins) t.plugins = compact(t.plugins);
  if (t.plugins && !Object.keys(t.plugins).length) delete t.plugins;
  if (!t.title) delete t.title;
  return t;
}

async function save(): Promise<void> {
  const t = cleaned();
  // Quick checks here; the server runs the full `validate` before it writes.
  const local = checkTour(structuredClone(t), BASE).errors;
  if (local.length) return showErrors(local);
  status('Saving…');
  try {
    const r = await api('/api/tour', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(t),
    });
    showErrors([]);
    S.dirty = false;
    status(`Saved tour.json · ${r.checked as number} files checked`);
  } catch (err) {
    const errors = ((err as { body?: { errors?: string[] } }).body?.errors ?? [
      (err as Error).message,
    ]) as string[];
    showErrors(errors);
    status('Not saved');
  }
}

async function addScene(e: SubmitEvent): Promise<void> {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const photo = (form.elements.namedItem('photo') as HTMLInputElement).files?.[0];
  const idInput = form.elements.namedItem('id') as HTMLInputElement;
  const id = idInput.value.trim();
  const title = (form.elements.namedItem('title') as HTMLInputElement).value.trim();
  const tiles = (form.elements.namedItem('tiles') as HTMLInputElement).checked;
  if (!photo) return;
  if (S.tour.scenes[id]) return showErrors([`${id}: a scene with this id exists`], 'Not added:');
  const button = form.querySelector('button')!;
  button.disabled = true;
  status(tiles ? `Making tiles for ${id}…` : `Adding ${id}…`);
  try {
    const q = new URLSearchParams({ id, name: photo.name, tiles: tiles ? '1' : '0' });
    const r = await api('/api/scenes?' + q, { method: 'POST', body: photo });
    const s = r.scene as Scene;
    if (title) s.title = title;
    S.tour.scenes[id] = s;
    if (!S.tour.firstScene) S.tour.firstScene = id;
    S.scene = id;
    S.hotspot = null;
    showErrors([]);
    changed();
    form.reset();
    (form.closest('details') as HTMLDetailsElement).open = false;
    render();
    mountViewer();
    status(`Added ${id}. Save to keep it.`);
  } catch (err) {
    const errors = (err as { body?: { errors?: string[] } }).body?.errors ?? [
      (err as Error).message,
    ];
    showErrors(errors, 'Not added:');
    status('');
  } finally {
    button.disabled = false;
  }
}

// ---- start -----------------------------------------------------------------------------

function wire(): void {
  $('tour-title').addEventListener(
    'input',
    onValue((v) => {
      S.tour.title = v;
      changed();
    }),
  );
  $('save').onclick = () => void save();
  $('preview').onclick = () => {
    S.preview = !S.preview;
    $('preview').setAttribute('aria-pressed', String(S.preview));
    setAdding(false);
    select(null);
    render();
    mountViewer();
  };
  $('add').onclick = () => setAdding(!S.adding);
  $('add-center').onclick = () => {
    const v = viewer?.getView();
    if (v) addHotspot({ yaw: round1(v.yaw), pitch: round1(v.pitch) });
  };
  $('start-view').onclick = setStartView;
  $('pick-use').onclick = () => endPicking(true);
  $('pick-cancel').onclick = () => endPicking(false);
  $('scene-form').addEventListener('submit', (e) => void addScene(e as SubmitEvent));
  const photo = document.querySelector<HTMLInputElement>('[name=photo]')!;
  photo.onchange = () => {
    const id = document.querySelector<HTMLInputElement>('#scene-form [name=id]')!;
    const f = photo.files?.[0];
    if (f && !id.value) id.value = unique(slug(f.name), sceneIds());
  };

  // A click (not a drag) on the panorama places a new hotspot.
  const stage = $('viewer');
  let down: { x: number; y: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    down =
      S.adding && e.composedPath()[0] instanceof HTMLCanvasElement
        ? { x: e.clientX, y: e.clientY }
        : null;
  });
  stage.addEventListener('pointerup', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) addHotspot(point(e));
    down = null;
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.adding) setAdding(false);
    else if (e.key === 'Escape' && S.picking) endPicking(false);
  });
  addEventListener('beforeunload', (e) => {
    if (S.dirty) e.preventDefault();
  });
}

async function start(): Promise<void> {
  wire();
  try {
    const r = await api('/api/tour');
    S.tour = (r.tour as Tour | null) ?? newTour(String(r.folder || 'Tour'));
    if (!r.tour) status('No tour.json yet: add a scene, then save');
  } catch (err) {
    showErrors(
      (err as { body?: { errors?: string[] } }).body?.errors ?? [(err as Error).message],
      'Could not read tour.json:',
    );
  }
  S.scene =
    S.tour.firstScene && S.tour.scenes[S.tour.firstScene]
      ? S.tour.firstScene
      : (sceneIds()[0] ?? null);
  render();
  mountViewer();
}

void start();
