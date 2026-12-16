// Size budgets, min+gzip. The PRD targets are in the comments; where an entry is over its
// target, the limit is the measured size plus a small margin, so CI catches any growth.
// See docs/decisions/005-size-budgets.md.

/** Measures a module on top of the core: the shared chunks are the core's. */
const onTopOfCore = (c) => {
  c.external = [...(c.external || []), './chunk-*'];
  return c;
};

module.exports = [
  // Target 12 kB.
  { name: 'panokit (core)', path: 'dist/index.js', gzip: true, limit: '15.6 kB' },
  // Target 4.5 kB.
  {
    name: 'panokit/multires',
    path: 'dist/multires.js',
    gzip: true,
    limit: '4.5 kB',
    modifyEsbuildConfig: onTopOfCore,
  },
  // Target 3 kB.
  {
    name: 'panokit/ui',
    path: 'dist/ui.js',
    gzip: true,
    limit: '3 kB',
    modifyEsbuildConfig: onTopOfCore,
  },
  // Target 2 kB.
  {
    name: 'panokit/availability',
    path: 'dist/availability.js',
    gzip: true,
    limit: '3.3 kB',
    modifyEsbuildConfig: onTopOfCore,
  },
  // Target 1 kB.
  {
    name: 'panokit/gyro',
    path: 'dist/gyro.js',
    gzip: true,
    limit: '1 kB',
    modifyEsbuildConfig: onTopOfCore,
  },
  // Target 1 kB. The modules it loads on demand are not counted.
  {
    name: 'panokit/element',
    path: 'dist/element.js',
    gzip: true,
    limit: '1.5 kB',
    modifyEsbuildConfig(c) {
      c.external = [
        ...(c.external || []),
        './chunk-*',
        './ui.js',
        './multires.js',
        './availability.js',
        './gyro.js',
        './hash.js',
      ];
      return c;
    },
  },
  // Target 0.5 kB.
  {
    name: 'panokit/hash',
    path: 'dist/hash.js',
    gzip: true,
    limit: '0.5 kB',
    modifyEsbuildConfig: onTopOfCore,
  },
  // Target 24 kB. One bundle, so the shared core is counted once.
  {
    name: 'all modules together',
    import: {
      './dist/index.js': '{ createViewer, checkTour }',
      './dist/multires.js': '{ multires }',
      './dist/ui.js': '{ ui }',
      './dist/availability.js': '{ availability }',
      './dist/gyro.js': '{ gyro }',
      './dist/element.js': '{ PanoTour }',
      './dist/hash.js': '{ hash }',
    },
    gzip: true,
    limit: '26 kB',
  },
];
