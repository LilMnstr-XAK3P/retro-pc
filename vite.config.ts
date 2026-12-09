/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Base path. The site is served from the domain root (lilmnstr.com on
 * Cloudflare Pages), so it defaults to '/'. Override with VITE_BASE_PATH
 * to serve it from a subpath, e.g. VITE_BASE_PATH=/retro-pc/ npm run build
 */
const base = process.env.VITE_BASE_PATH ?? '/';

export default defineConfig({
  base,
  plugins: [react()],
  define: {
    // Changes every build; appended to the Terminal's files (public/terminal,
    // which Vite doesn't fingerprint) so a deploy never runs a stale copy.
    __BUILD_ID__: JSON.stringify(Date.now().toString(36)),
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/tests/setup.ts',
    css: false,
  },
});
