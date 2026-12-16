import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __DEV__: 'true' },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'panokit',
          root: 'packages/panokit',
          include: ['test/**/*.test.ts'],
          environment: 'happy-dom',
        },
      },
      {
        extends: true,
        test: {
          name: 'cli',
          root: 'packages/cli',
          include: ['test/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60000,
        },
      },
      {
        extends: true,
        test: {
          name: 'editor',
          root: 'apps/editor',
          include: ['test/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/panokit/src/**/*.ts', 'packages/cli/src/**/*.ts'],
      exclude: ['**/*.d.ts', '**/index.ts'],
      reporter: ['text-summary', 'text', 'html'],
      thresholds: {
        'packages/panokit/src/core/view/**': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        'packages/panokit/src/multires/tile-visibility.ts': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        'packages/panokit/src/multires/tile-scheduler.ts': {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
        'packages/panokit/src/core/tour/**': {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
        'packages/panokit/src/core/events/**': {
          statements: 90,
          branches: 90,
          functions: 90,
          lines: 90,
        },
      },
    },
  },
});
