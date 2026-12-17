import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative URLs, so the build works from any folder.
  base: './',
  // The tour and its photos, shared by the examples. In your app, use public/.
  publicDir: '../tour',
});
