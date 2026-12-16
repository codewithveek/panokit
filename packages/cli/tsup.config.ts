import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    cli: 'src/cli.ts',
    index: 'src/index.ts',
    'reproject-worker': 'src/reproject/reproject-worker.ts',
  },
  format: 'esm',
  platform: 'node',
  target: 'node20',
  clean: true,
  dts: { entry: { index: 'src/index.ts' } },
  // The validator is bundled from the viewer's source with every development check on.
  define: { __DEV__: 'true' },
  external: ['sharp'],
  splitting: true,
});
