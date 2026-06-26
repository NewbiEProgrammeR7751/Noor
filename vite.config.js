import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// base:'./' so the built index.html loads assets via relative paths when
// opened by Electron's loadFile() from the dist/ folder.
export default defineConfig({ base: './', plugins: [react()], server: { port: 5173 } });
