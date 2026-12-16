module.exports = [
  { name: 'core', path: 'dist/index.js', limit: '12 kB' },
  { name: 'element-noignore', path: 'dist/element.js', limit: '1 kB' },
  {
    name: 'element-ext',
    path: 'dist/element.js',
    limit: '1 kB',
    modifyEsbuildConfig(c) {
      c.external = [...(c.external || []), './chunk-*', './multires.js'];
      return c;
    },
  },
];
