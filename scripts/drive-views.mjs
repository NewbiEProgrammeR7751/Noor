import { _electron as electron } from 'playwright-core';
import { mkdirSync } from 'fs';
import { resolve, dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const APP_DIR = resolve(__dir, '..');
const SHOT_DIR = join(__dir, 'shots');
mkdirSync(SHOT_DIR, { recursive: true });

const electronBin = join(APP_DIR, 'node_modules', 'electron', 'dist', 'electron.exe');

const app = await electron.launch({
  executablePath: electronBin,
  args: [APP_DIR],
  env: { ...process.env, NOOR_EDITION: 'admin', VITE_DEV_SERVER_URL: '' },
  timeout: 30_000,
});

await new Promise(r => setTimeout(r, 4500));
const page = app.windows().find(w => !w.url().startsWith('devtools://')) ?? await app.firstWindow();
await page.waitForSelector('#root > *', { timeout: 10_000 });

const ss = async (name) => {
  const p = join(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: p });
  console.log('shot:', p);
};

// 1. Search view (home)
await ss('01-search');

// 2. Click Sort tab
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button, nav button')];
  const sort = btns.find(b => b.textContent?.includes('Sort'));
  sort?.click();
});
await new Promise(r => setTimeout(r, 600));
await ss('02-sort-queue');

// 3. Click Licensing tab
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const lic = btns.find(b => b.textContent?.includes('Licensing'));
  lic?.click();
});
await new Promise(r => setTimeout(r, 600));
await ss('03-licensing');

// 4. Scroll down in Licensing tab to show the Rich Text template
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await new Promise(r => setTimeout(r, 400));
await ss('04-rich-text-template');

// 5. Click the N logo to open About modal
await page.evaluate(() => window.scrollTo(0, 0));
await new Promise(r => setTimeout(r, 300));
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const nBtn = btns.find(b => b.textContent?.trim() === 'N');
  nBtn?.click();
});
await new Promise(r => setTimeout(r, 800));
await ss('05-about-modal');

await app.close();
console.log('All done.');
