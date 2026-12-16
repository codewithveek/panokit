import { existsSync } from 'node:fs';
import { defineConfig, type Options } from 'tsup';

/** Entry points. Optional modules import only types from the core. */
const all: Record<string, string> = {
  index: 'src/index.ts',
  multires: 'src/multires/index.ts',
  ui: 'src/ui/index.ts',
  availability: 'src/availability/index.ts',
  gyro: 'src/gyro/index.ts',
  element: 'src/element/index.ts',
  hash: 'src/hash/index.ts',
};
const entry = Object.fromEntries(Object.entries(all).filter(([, f]) => existsSync(f)));

/** Terser settings for the production builds. */
const terserOptions = {
  compress: {
    passes: 3,
    pure_getters: true,
    unsafe_arrows: true,
    unsafe_methods: true,
    ecma: 2020,
  },
  format: { ecma: 2020, comments: false },
} as Options['terserOptions'];

const base: Options = {
  entry,
  format: ['esm'],
  splitting: true,
  treeshake: true,
  target: 'es2022',
  platform: 'browser',
  sourcemap: false,
};

export default defineConfig([
  // Production ESM: minified, dev checks removed, internal `name_` properties shortened.
  {
    ...base,
    outDir: 'dist',
    minify: 'terser',
    terserOptions,
    dts: true,
    define: { __DEV__: 'false' },
    esbuildOptions(o) {
      o.mangleProps = /^[a-z]\w*_$/;
    },
  },
  // Dev ESM (`development` export condition): readable, with dev checks and warnings.
  { ...base, outDir: 'dist/dev', minify: false, define: { __DEV__: 'true' } },
  // CDN build: one IIFE file with the core, global `Panokit`.
  {
    entry: { panokit: 'src/index.ts' },
    format: ['iife'],
    globalName: 'Panokit',
    outDir: 'dist',
    outExtension: () => ({ js: '.iife.js' }),
    minify: 'terser',
    terserOptions,
    target: 'es2022',
    platform: 'browser',
    define: { __DEV__: 'false' },
    esbuildOptions(o) {
      o.mangleProps = /^[a-z]\w*_$/;
    },
  },
]);
