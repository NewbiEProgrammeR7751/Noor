import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base:'./' so the built index.html loads assets via relative paths when
// opened by Electron's loadFile() from the dist/ folder.
export default defineConfig(() => {
  const buildType = process.env.BUILD_TYPE || 'pro';
  return {
    base: './',
    plugins: [react()],
    server: { port: 5173 },
    define: {
      // Compile-time constant — Vite dead-code-eliminates the other branch.
      __BUILD_TYPE__: JSON.stringify(buildType),
    },
  };
});
