import { defineConfig } from 'vite';

// Relative base so the site works from any path (Vercel root, a preview URL, or a local folder).
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: false },
});
