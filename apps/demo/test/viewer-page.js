// Test page: ?tour=…&scene=…&build=dev|prod&debug=1&full=1&nogl=1
// Exposes window.pk = { viewer, events, ready } for the browser tests.
const q = new URLSearchParams(location.search);
const build =
  q.get('build') === 'dev'
    ? '/packages/panokit/dist/dev/index.js'
    : '/packages/panokit/dist/index.js';
if (q.has('full')) document.body.classList.add('full');
if (q.has('nogl')) {
  // Simulates a browser without WebGL2.
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    return type === 'webgl2' ? null : get.call(this, type, ...rest);
  };
}

const { createViewer } = await import(build);
// Modules: ?modules=multires,ui&ui=minimal (options for a module go in a parameter of its name)
const modules = [];
for (const name of (q.get('modules') || '').split(',').filter(Boolean)) {
  const mod = await import(build.replace('index.js', name + '.js'));
  const make = mod[name] || mod.default;
  modules.push(make(q.has(name) ? JSON.parse(q.get(name)) : undefined));
}
const events = [];
const types = [
  'ready',
  'tourload',
  'scenechange',
  'sceneload',
  'hotspotclick',
  'error',
  'interactionstart',
  'interactionend',
  'fullscreenchange',
  'book',
];
let resolveReady;
const ready = new Promise((r) => (resolveReady = r));
const viewer = createViewer(document.getElementById('viewer'), {
  tour: q.get('tour') || 'tours/fixtures.json',
  scene: q.get('scene') || undefined,
  debug: q.has('debug'),
  lang: q.get('lang') || undefined,
  wheel: q.get('wheel') || undefined,
  modules,
});
for (const type of types)
  viewer.on(type, (detail) => {
    events.push({ type, detail: JSON.parse(JSON.stringify(detail ?? null)) });
    if (type === 'sceneload') resolveReady();
  });
window.pk = { viewer, events, ready };
