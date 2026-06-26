/**
 * Playwright driver for Noor Electron — Windows (no xvfb needed).
 * Usage: node scripts/drive.mjs [shot-name]
 * Screenshots land in: scripts/shots/
 */
import { _electron as electron } from 'playwright-core';
import { mkdirSync, existsSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dir, '..');
const SHOT_DIR = join(__dir, 'shots');
mkdirSync(SHOT_DIR, { recursive: true });

const electronBin = join(APP_DIR, 'node_modules', 'electron', 'dist', 'electron.exe');
const shotName = process.argv[2] || `ss-${Date.now()}`;

console.log('Launching Noor via Playwright…');

const app = await electron.launch({
  executablePath: electronBin,
  args: [APP_DIR],
  env: {
    ...process.env,
    NOOR_EDITION: 'admin',     // use admin edition so all tabs visible
    VITE_DEV_SERVER_URL: '',   // force loadFile (use built dist/)
  },
  timeout: 30_000,
});

// Wait for the window to load
await new Promise(r => setTimeout(r, 4000));

const windows = app.windows();
console.log(`Windows open: ${windows.length}`);

// Find the main UI window (not devtools)
const page = windows.find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow();
console.log('UI window URL:', page.url());

// Wait for the root React element to render
try {
  await page.waitForSelector('#root > *', { timeout: 10_000 });
  console.log('React root rendered.');
} catch {
  console.warn('React root selector timed out — taking screenshot anyway.');
}

const shotPath = join(SHOT_DIR, `${shotName}.png`);
await page.screenshot({ path: shotPath, fullPage: false });
console.log('Screenshot saved:', shotPath);

await app.close();
console.log('Done.');
