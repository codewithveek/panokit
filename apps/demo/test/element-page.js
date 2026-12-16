// Element test page: ?src=…&scene=…&ui=…&lang=…&autorotate&cors&build=dev|prod
// Every other parameter becomes an attribute of <pano-tour>. Exposes window.pk = { el, events, ready }.
const q = new URLSearchParams(location.search);
const dir = q.get('build') === 'dev' ? '/packages/panokit/dist/dev/' : '/packages/panokit/dist/';
q.delete('build');
await import(dir + 'element.js');
const el = document.createElement('pano-tour');
if (!q.has('src')) el.setAttribute('src', 'tours/fixtures.json');
for (const [k, v] of q) el.setAttribute(k === 'cors' ? 'allow-cross-origin' : k, v);
const events = [];
let resolveReady;
const ready = new Promise((r) => (resolveReady = r));
for (const type of [
  'ready',
  'tourload',
  'scenechange',
  'sceneload',
  'hotspotclick',
  'error',
  'book',
  'fullscreenchange',
  'interactionstart',
  'interactionend',
])
  el.addEventListener(type, (e) => {
    events.push({
      type,
      detail: JSON.parse(JSON.stringify(e.detail ?? null)),
      dom: e instanceof CustomEvent,
    });
    if (type === 'sceneload') resolveReady();
  });
document.getElementById('host').append(el);
window.pk = {
  el,
  events,
  ready,
  get viewer() {
    return el.viewer;
  },
};
