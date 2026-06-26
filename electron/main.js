/**
 * ============================================================================
 *  NOOR — ELECTRON MAIN PROCESS  ·  electron/main.js
 * ============================================================================
 *  Privileged backend. Runs in one of two EDITIONS (see edition.js):
 *    • admin  — full: content search, sort, settings, AND the keygen.
 *    • client — content search, sort, settings, license VERIFY only.
 *
 *  SECURITY
 *    • nodeIntegration OFF, contextIsolation ON, sandbox ON.
 *    • The RSA private key is read only in the admin edition, only in this
 *      process, and never crosses IPC. The client binary contains only the
 *      public key, so it can verify but never forge a license. The keygen IPC
 *      handlers are not even registered in the client edition.
 * ============================================================================
 */

'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const licensing = require('./licensing');
const organizer = require('./organizer');
const { ContentIndex } = require('./indexer');
const { SettingsStore } = require('./settings');
const { resolveEdition, clientPublicKeyPath } = require('./edition');

const EDITION = resolveEdition(); // 'admin' | 'client'

// BUILD_TYPE is written by scripts/prep-build.js before each dist build.
// Defaults to 'pro' in dev mode (file won't exist) and for admin builds.
let BUILD_TYPE = 'pro';
try { BUILD_TYPE = require('./buildConfig').BUILD_TYPE; } catch { /* dev/admin: full features */ }

// --------------------------------------------------------------------------- //
//  Long-lived singletons
// --------------------------------------------------------------------------- //
let KEY_DIR;
let LEDGER_PATH;
let PRIVATE_KEY_PEM = null;
let PUBLIC_KEY_PEM = null;

let settingsStore = null;
let contentIndex = null;
let mainWindow = null;
let indexingInFlight = false;
let sortInFlight = false;

const send = (channel, payload) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
};

// --------------------------------------------------------------------------- //
//  Key loading — differs by edition
// --------------------------------------------------------------------------- //
function loadKeys() {
  if (EDITION === 'admin') {
    // Owner machine: private + public live in user-data (NOT in the binary).
    const privatePath = path.join(KEY_DIR, 'vendor_private_key.pem');
    const publicPath = path.join(KEY_DIR, 'vendor_public_key.pem');
    if (!fs.existsSync(privatePath) || !fs.existsSync(publicPath)) {
      licensing.generateVendorKeypair(KEY_DIR); // first run: mint a keypair
    }
    PRIVATE_KEY_PEM = fs.readFileSync(privatePath, 'utf8');
    PUBLIC_KEY_PEM = fs.readFileSync(publicPath, 'utf8');
  } else {
    // Client binary: public key only, bundled as a resource at build time.
    const pubPath = clientPublicKeyPath();
    try {
      PUBLIC_KEY_PEM = fs.readFileSync(pubPath, 'utf8');
    } catch {
      PUBLIC_KEY_PEM = null; // verification will report "cannot verify" cleanly
    }
  }
}

async function readLedger() {
  try { return JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8')); } catch { return []; }
}
async function writeLedger(records) {
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  fs.writeFileSync(LEDGER_PATH, JSON.stringify(records, null, 2), 'utf8');
}

// --------------------------------------------------------------------------- //
//  Window
// --------------------------------------------------------------------------- //
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#08080b',
    show: false,
    titleBarStyle: 'hiddenInset',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

// --------------------------------------------------------------------------- //
//  Indexing
// --------------------------------------------------------------------------- //
async function runScan() {
  if (indexingInFlight) return { ok: false, reason: 'A scan is already running.' };
  indexingInFlight = true;
  try {
    const result = await contentIndex.scan(settingsStore.get(), (evt) => send('index-progress', evt));
    send('index-ready', { ...contentIndex.stats(), lastScan: result });
    return { ok: true, ...result };
  } catch (err) {
    send('index-error', { message: err.message });
    return { ok: false, reason: err.message };
  } finally {
    indexingInFlight = false;
  }
}

// =========================================================================== //
//  IPC available in BOTH editions
// =========================================================================== //

// Let the renderer know which edition it's running, synchronously, at load.
ipcMain.on('edition:get:sync', (evt) => { evt.returnValue = EDITION; });

// ---- Search ----
ipcMain.handle('search:query', async (_evt, { query, limit = 60 }) => {
  if (!contentIndex) return { terms: [], count: 0, results: [] };
  // INSTANT: queries the SQLite FTS index, never the disk. Returns the exact
  // total match `count` (for the confirmation UI) plus the top ranked results.
  return contentIndex.search(query, { limit });
});
ipcMain.handle('search:stats', async () => (contentIndex ? contentIndex.stats() : { total: 0, byCategory: {} }));
ipcMain.handle('search:rescan', async () => runScan());
ipcMain.handle('search:is-indexing', async () => ({ indexing: indexingInFlight }));
ipcMain.handle('system:open-file', async (_evt, { path: filePath }) => {
  const err = await shell.openPath(filePath);
  return { ok: err === '', reason: err || undefined };
});
ipcMain.handle('system:reveal-file', async (_evt, { path: filePath }) => {
  shell.showItemInFolder(filePath);
  return { ok: true };
});

// ---- Smart Archiving: copy/move ALL files matching a search into a chosen
    // folder, auto-organised into category sub-folders. Streams 'archive-progress'.
    ipcMain.handle('archive:run', async (_evt, { query, mode = 'copy' }) => {
      // Demo edition: Smart Archiving is a Pro-only feature (logic-level gate).
      if (BUILD_TYPE === 'demo') {
        return { ok: false, reason: 'pro_required', message: 'Automated Smart Archiving is exclusively available in Noor Pro. Upgrade to unlock bulk automated routing.' };
      }
      if (!contentIndex) return { ok: false, reason: 'Index is not ready yet.' };
      const items = contentIndex.searchAllPaths(query);
      if (items.length === 0) return { ok: false, reason: 'No matching files to archive.' };

      // Let the user pick the destination folder.
      const res = await dialog.showOpenDialog(mainWindow, {
        title: `Choose a folder to ${mode} ${items.length} file(s) into`,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths.length) return { ok: false, canceled: true };
      const destination = res.filePaths[0];

      let done = 0;
      let errors = 0;
      const byCategory = {};
      for await (const ev of organizer.archiveFiles({ items, destination, mode })) {
        if (ev.type === 'done') { done += 1; byCategory[ev.category] = (byCategory[ev.category] || 0) + 1; }
        else errors += 1;
        send('archive-progress', {
          index: ev.index, total: ev.total,
          percent: Math.round((ev.index / ev.total) * 100),
          category: ev.category || null, done, errors,
        });
      }
      return { ok: true, destination, total: items.length, done, errors, byCategory, mode };
    });

    // ---- Keyword-Based Aggregation: Copy all files matching a keyword to desktop folder
    ipcMain.handle('aggregate:keyword', async (_evt, { keyword }) => {
      try {
        if (!contentIndex) return { ok: false, reason: 'Index is not ready yet.' };
        
        const items = contentIndex.searchAllPaths(keyword);
        if (items.length === 0) return { ok: false, reason: 'No matching files found.' };

        // Create folder on desktop named "{keyword}_Files"
        const desktopPath = app.getPath('desktop');
        const destFolderName = `${keyword.replace(/[<>:"/\\|?*]/g, '_')}_Files`; // Sanitize for invalid characters
        const destFolder = path.join(desktopPath, destFolderName);

        await fs.promises.mkdir(destFolder, { recursive: true });

        // Copy all files to the destination folder
        let done = 0;
        let errors = 0;
        
        for (let i = 0; i < items.length; i++) {
          const { path: srcPath } = items[i]; // Extract path from the object
          const fileName = path.basename(srcPath);
          const destPath = path.join(destFolder, fileName);
          
          try {
            await fs.promises.copyFile(srcPath, destPath);
            done += 1;
          } catch (err) {
            console.error(`Failed to copy ${srcPath}:`, err);
            errors += 1;
          }

          // Send progress update
          send('aggregate-progress', {
            index: i + 1,
            total: items.length,
            percent: Math.round(((i + 1) / items.length) * 100),
            done,
            errors
          });
        }

        return { ok: true, destination: destFolder, total: items.length, done, errors };
      } catch (err) {
        console.error('Aggregation failed:', err);
        return { ok: false, reason: err.message || 'Aggregation failed' };
      }
    });

// ---- Settings ----
ipcMain.handle('settings:get', async () => settingsStore.get());
ipcMain.handle('settings:update', async (_evt, patch) => {
  const next = await settingsStore.update(patch);
  // Re-point the background watcher if the user changed what we index.
  if (contentIndex) contentIndex.updateSettings(next, () => send('index-updated', contentIndex.stats()));
  return next;
});
ipcMain.handle('settings:reset', async () => settingsStore.reset());
ipcMain.handle('dialog:pick-folder', async (_evt, { title } = {}) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Choose a folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});

// ---- File picker (multi-select, for the staging queue) ----
ipcMain.handle('dialog:pick-files', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Add files to sort queue',
    properties: ['openFile', 'multiSelections'],
  });
  return res.canceled ? [] : res.filePaths;
});

// ---- Queue-based sort: sort a specific list of files into destination ----
ipcMain.handle('sort:files', async (_evt, { files, destination, dryRun = false }) => {
  if (sortInFlight) return { ok: false, reason: 'A sort is already running.' };
  if (!Array.isArray(files) || files.length === 0) return { ok: false, reason: 'No files provided.' };
  if (!destination) return { ok: false, reason: 'No destination folder specified.' };
  // Demo edition: cap per-batch at 5 files (logic-level enforcement).
  const filesToSort = BUILD_TYPE === 'demo' ? files.slice(0, 5) : files;
  sortInFlight = true;
  const categoryStats = {};
  let moved = 0, errors = 0;
  const startedAt = Date.now();
  let lastTelemetry = 0;
  const TELEMETRY_INTERVAL_MS = 100;
  try {
    const total = filesToSort.length;
    send('scan-count', { total });
    for await (const ev of organizer.organizeFiles({ files: filesToSort, destination, dryRun })) {
      if (ev.type === 'moved') { moved += 1; categoryStats[ev.category] = (categoryStats[ev.category] || 0) + 1; }
      else if (ev.type === 'error') errors += 1;
      send('process-progress', {
        index: ev.index, total: ev.total,
        percent: Math.round((ev.index / ev.total) * 100),
        lastFile: ev.type === 'moved' ? path.basename(ev.to) : path.basename(ev.file || ''),
        category: ev.category || null,
      });
      const now = Date.now();
      if (now - lastTelemetry >= TELEMETRY_INTERVAL_MS || ev.index === ev.total) {
        lastTelemetry = now;
        const elapsedMs = now - startedAt;
        send('processing-speed', { filesPerSecond: elapsedMs > 0 ? +(ev.index / (elapsedMs / 1000)).toFixed(1) : 0 });
        send('category-stats', { ...categoryStats });
      }
    }
    const elapsedMs = Date.now() - startedAt;
    send('category-stats', { ...categoryStats });
    send('process-done', { moved, errors, elapsedMs, categoryStats });
    return { ok: true, moved, errors, elapsedMs };
  } catch (err) {
    send('process-error', { message: err.message });
    return { ok: false, reason: err.message };
  } finally {
    sortInFlight = false;
  }
});

// ---- Sorting ----
ipcMain.handle('sort:start', async (_evt, { source, destination, dryRun = false }) => {
  if (sortInFlight) return { ok: false, reason: 'A sort is already running.' };
  if (!source || !destination) return { ok: false, reason: 'Pick both a source and a destination folder.' };
  sortInFlight = true;
  const categoryStats = {};
  let moved = 0, errors = 0;
  const startedAt = Date.now();
  let lastTelemetry = 0;
  const TELEMETRY_INTERVAL_MS = 100;
  try {
    const total = await organizer.countFiles(source);
    send('scan-count', { total });
    if (total === 0) { send('process-done', { moved: 0, errors: 0, elapsedMs: 0, categoryStats }); return { ok: true, moved: 0, errors: 0 }; }
    // Pass the pre-counted total so organize() doesn't repeat the directory walk.
    for await (const ev of organizer.organize({ source, destination, dryRun, precomputedTotal: total })) {
      if (ev.type === 'moved') { moved += 1; categoryStats[ev.category] = (categoryStats[ev.category] || 0) + 1; }
      else if (ev.type === 'error') errors += 1;
      send('process-progress', {
        index: ev.index, total: ev.total,
        percent: Math.round((ev.index / ev.total) * 100),
        lastFile: ev.type === 'moved' ? path.basename(ev.to) : path.basename(ev.file || ''),
        category: ev.category || null,
      });
      const now = Date.now();
      if (now - lastTelemetry >= TELEMETRY_INTERVAL_MS || ev.index === ev.total) {
        lastTelemetry = now;
        const elapsedMs = now - startedAt;
        send('processing-speed', { filesPerSecond: elapsedMs > 0 ? +(ev.index / (elapsedMs / 1000)).toFixed(1) : 0, elapsedMs });
        send('category-stats', { ...categoryStats });
      }
    }
    const elapsedMs = Date.now() - startedAt;
    send('category-stats', { ...categoryStats });
    send('process-done', { moved, errors, elapsedMs, categoryStats });
    return { ok: true, moved, errors, elapsedMs };
  } catch (err) {
    send('process-error', { message: err.message });
    return { ok: false, reason: err.message };
  } finally {
    sortInFlight = false;
  }
});

// ---- Licensing available in BOTH editions: HWID + client-side VERIFY ----
ipcMain.handle('license:hwid', async () => ({ hwid: licensing.getHardwareId() }));
ipcMain.handle('license:verify', async (_evt, { token, hwid }) => {
  if (!PUBLIC_KEY_PEM) return { valid: false, reason: 'This build has no public key bundled, so licenses cannot be verified.' };
  return licensing.validateLicense({ token, publicKeyPem: PUBLIC_KEY_PEM, currentHwid: hwid || null });
});

// Available in BOTH editions: let a client export THIS machine's HWID to a
// file, so an enterprise's IT can collect 100 of them as "run + send the file".
ipcMain.handle('license:save-hwid', async (_evt, { hwid, label } = {}) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Hardware ID',
    defaultPath: `noor-hwid${label ? '-' + label : ''}.txt`,
    filters: [{ name: 'Text', extensions: ['txt'] }],
  });
  if (res.canceled || !res.filePath) return { ok: false };
  fs.writeFileSync(res.filePath, `${hwid}${label ? ',' + label : ''}\n`, 'utf8');
  return { ok: true, path: res.filePath };
});

// =========================================================================== //
//  IPC registered ONLY in the ADMIN edition (the keygen)
// =========================================================================== //
function registerAdminLicensing() {
  ipcMain.handle('license:issue', async (_evt, input) => {
    try {
      if (!input || !input.hwid) throw new Error('Hardware ID is required.');
      const { token, payload } = licensing.buildLicenseToken({
        hwid: input.hwid,
        expirySpec: { expiry: input.expiry, days: input.days, lifetime: input.lifetime },
        privateKeyPem: PRIVATE_KEY_PEM,
        type: input.type || 'pro',
      });
      const record = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        clientName: input.clientName || '(unnamed client)',
        hwid: payload.hwid, token, type: payload.type, issued: payload.issued, expiry: payload.expiry,
      };
      const ledger = await readLedger();
      ledger.unshift(record);
      await writeLedger(ledger);
      return { ok: true, token, pretty: licensing.formatForDisplay(token), record: { ...record, status: licensing.statusFor(payload) } };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  });

  ipcMain.handle('license:inspect', async (_evt, { token }) => licensing.inspectLicense({ token, publicKeyPem: PUBLIC_KEY_PEM }));

  ipcMain.handle('license:list', async () => {
    const ledger = await readLedger();
    const now = new Date();
    return ledger.map((r) => ({ ...r, status: licensing.statusFor({ expiry: r.expiry }, now) }));
  });

  ipcMain.handle('license:delete', async (_evt, { id }) => {
    const ledger = await readLedger();
    const next = ledger.filter((r) => r.id !== id);
    await writeLedger(next);
    return { ok: true, removed: ledger.length - next.length };
  });

  // ---- Bulk issuance for enterprises (HWID-bound, one key per machine) ---- //
  // Input: { company, rows:[{hwid,label}], expiry|days|lifetime }
  ipcMain.handle('license:issue-batch', async (_evt, input) => {
    try {
      const rows = Array.isArray(input && input.rows) ? input.rows : [];
      if (rows.length === 0) throw new Error('No hardware IDs provided.');
      const company = (input.company || '').trim();
      const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const expirySpec = { expiry: input.expiry, days: input.days, lifetime: input.lifetime };

      const ledger = await readLedger();
      const results = [];
      for (const row of rows) {
        if (!row || !row.hwid) continue;
        const { token, payload } = licensing.buildLicenseToken({ hwid: row.hwid, expirySpec, privateKeyPem: PRIVATE_KEY_PEM, type: input.type || 'pro' });
        const record = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          clientName: company || '(company)',
          company,
          label: (row.label || '').trim(),
          hwid: payload.hwid,
          token,
          type: payload.type,
          issued: payload.issued,
          expiry: payload.expiry,
          batchId,
        };
        ledger.unshift(record);
        results.push({ label: record.label, hwid: payload.hwid, token, pretty: licensing.formatForDisplay(token), expiry: payload.expiry, status: licensing.statusFor(payload) });
      }
      await writeLedger(ledger);
      return { ok: true, batchId, count: results.length, results };
    } catch (err) {
      return { ok: false, reason: err.message };
    }
  });

  // Import a CSV/TXT of HWIDs (one per line: "HWID" or "HWID,label").
  ipcMain.handle('license:import-hwids', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Import hardware IDs (CSV or TXT)',
      properties: ['openFile'],
      filters: [{ name: 'CSV / Text', extensions: ['csv', 'txt'] }],
    });
    if (res.canceled || !res.filePaths.length) return { ok: false };
    const text = fs.readFileSync(res.filePaths[0], 'utf8');
    const rows = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const cols = line.split(/[,\t;]/).map((c) => c.trim().replace(/^"|"$/g, ''));
      const hwid = cols[0];
      const label = cols[1] || '';
      if (!hwid) continue;
      if (rows.length === 0 && /hwid|hardware|machine|id/i.test(hwid) && !/^[0-9A-Fa-f -]{6,}$/.test(hwid)) continue; // skip header
      rows.push({ hwid, label });
    }
    return { ok: true, rows, count: rows.length };
  });

  // Export issued keys to a CSV the company can distribute (one row per machine).
  ipcMain.handle('license:export-csv', async (_evt, { rows, company }) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Export licenses to CSV',
      defaultPath: `${(company || 'noor').replace(/[^\w-]+/g, '_')}-licenses.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { ok: false };
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const lines = [['Machine Label', 'HWID', 'License Key', 'Expiry', 'Company'].map(esc).join(',')];
    for (const r of rows) lines.push([r.label, r.hwid, r.token, r.expiry, company || ''].map(esc).join(','));
    fs.writeFileSync(res.filePath, lines.join('\r\n'), 'utf8');
    return { ok: true, path: res.filePath, count: rows.length };
  });
}

// --------------------------------------------------------------------------- //
//  App lifecycle
// --------------------------------------------------------------------------- //
app.whenReady().then(async () => {
  KEY_DIR = path.join(app.getPath('userData'), 'keys');
  LEDGER_PATH = path.join(app.getPath('userData'), 'license_ledger.json');
  loadKeys();

  if (EDITION === 'admin') registerAdminLicensing();

  settingsStore = new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
  await settingsStore.load();

  // SQLite-backed content index (persistent, FTS5). Lives in user-data.
  contentIndex = new ContentIndex(path.join(app.getPath('userData'), 'noor-index-v2.db'));
  contentIndex.load();

  createWindow();

  const beginBackground = () => {
    // Start the background watcher so new/changed files keep the index live.
    contentIndex.startWatching(settingsStore.get(), () => send('index-updated', contentIndex.stats()));
  };

  if (settingsStore.get().autoRescanOnLaunch) {
    mainWindow.webContents.once('did-finish-load', async () => {
      await runScan();      // catch up on anything changed while we were closed
      beginBackground();    // then watch live
    });
  } else {
    mainWindow.webContents.once('did-finish-load', () => {
      send('index-ready', contentIndex.stats());
      beginBackground();
    });
  }

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => {
  if (contentIndex) contentIndex.close();
  try { require('./contentAnalyzer').shutdownOcr(); } catch { /* ignore */ }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });