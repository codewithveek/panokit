import { defineConfig } from 'tsup';

export default defineConfig([
  // The local server: `npx @panokit/editor [folder]`.
  {
    entry: { server: 'src/server/server.ts' },
    format: 'esm',
    platform: 'node',
    target: 'node20',
    clean: true,
    // The CLI runs its own worker threads, so it stays a package, not bundled code.
    external: ['@panokit/cli', 'sharp'],
    banner: { js: '#!/usr/bin/env node' },
  },
  // The web app, with the real viewer. Development checks stay on for the tour checks.
  {
    entry: { editor: 'src/app/main.ts' },
    outDir: 'dist/app',
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    define: { __DEV__: 'true' },
    publicDir: 'src/app/static',
    esbuildOptions(o) {
      // panokit's entry files import its shared chunks for load order only.
      o.logOverride = { 'ignored-bare-import': 'silent' };
    },
  },
]);
