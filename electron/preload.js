/**
 * ============================================================================
 *  NOOR — PRELOAD BRIDGE  ·  electron/preload.js
 * ============================================================================
 *  The single curated surface the renderer is allowed to touch: window.noor.
 *  No require, no fs, no ipcRenderer leak into the page.
 *
 *  Surfaces:
 *    window.noor.search    — full-text search + index status + open/reveal
 *    window.noor.settings  — per-client configuration
 *    window.noor.sort      — file organiser + live telemetry
 *    window.noor.license   — vendor keygen + client verification
 *
 *  Every event subscription returns an UNSUBSCRIBE function for clean teardown
 *  inside React effects.
 * ============================================================================
 */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('noor', {
  // Which edition is running: 'admin' (full, has keygen) | 'client' (verify only).
  // Read synchronously at load so the UI can hide the Licensing tab immediately.
  edition: ipcRenderer.sendSync('edition:get:sync'),

  // ------------------------------------------------------------------ //
  //  Search & content index  (the core feature)
  // ------------------------------------------------------------------ //
  search: {
    /** Find files containing `query` (in contents OR filename). */
    query: (query, limit = 50) => ipcRenderer.invoke('search:query', { query, limit }),
    /** Index summary: { total, byCategory }. */
    stats: () => ipcRenderer.invoke('search:stats'),
    /** Force a re-scan for new / changed / deleted files. */
    rescan: () => ipcRenderer.invoke('search:rescan'),
    /** Is a scan currently running? */
    isIndexing: () => ipcRenderer.invoke('search:is-indexing'),
    /** Open a result in its default application. */
    openFile: (path) => ipcRenderer.invoke('system:open-file', { path }),
    /** Reveal a result in Explorer / Finder. */
    revealFile: (path) => ipcRenderer.invoke('system:reveal-file', { path }),

    /** Smart Archiving: copy/move ALL files matching `query` into a chosen
     *  folder, auto-sorted into category sub-folders. Opens a folder picker. */
    archive: (query, mode = 'copy') => ipcRenderer.invoke('archive:run', { query, mode }),
    onArchiveProgress: (cb) => on('archive-progress', cb), // { index, total, percent, category, done, errors }

    /** Keyword Aggregation: copy all files matching keyword to desktop folder */
    aggregateKeyword: (keyword) => ipcRenderer.invoke('aggregate:keyword', { keyword }),
    onAggregateProgress: (cb) => on('aggregate-progress', cb), // { index, total, percent, done, errors }

    // live index telemetry
    onProgress: (cb) => on('index-progress', cb), // { phase, done, total, file, indexed, skipped }
    onReady: (cb) => on('index-ready', cb), //       { total, byCategory, lastScan? }
    onUpdated: (cb) => on('index-updated', cb), //   { total, byCategory } — fired by the background watcher
    onError: (cb) => on('index-error', cb), //       { message }
  },

  // ------------------------------------------------------------------ //
  //  Settings (per-client config)
  // ------------------------------------------------------------------ //
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    pickFolder: (title) => ipcRenderer.invoke('dialog:pick-folder', { title }),
  },

  // ------------------------------------------------------------------ //
  //  File organiser
  // ------------------------------------------------------------------ //
  sort: {
    pickFolder: (which) => ipcRenderer.invoke('dialog:pick-folder', { title: `Choose ${which} folder` }),
    /** Open a native file picker (multi-select) and return chosen paths. */
    pickFiles: () => ipcRenderer.invoke('dialog:pick-files'),
    /** Legacy folder-based sort (whole source folder → destination). */
    start: ({ source, destination, dryRun = false }) => ipcRenderer.invoke('sort:start', { source, destination, dryRun }),
    /** Queue-based sort: move a specific list of file paths into destination. */
    sortFiles: ({ files, destination, dryRun = false }) => ipcRenderer.invoke('sort:files', { files, destination, dryRun }),
    onScanCount: (cb) => on('scan-count', cb),
    onProgress: (cb) => on('process-progress', cb),
    onSpeed: (cb) => on('processing-speed', cb),
    onCategoryStats: (cb) => on('category-stats', cb),
    onDone: (cb) => on('process-done', cb),
    onError: (cb) => on('process-error', cb),
  },

  // ------------------------------------------------------------------ //
  //  Licensing
  // ------------------------------------------------------------------ //
  license: {
    hwid: () => ipcRenderer.invoke('license:hwid'),
    issue: (input) => ipcRenderer.invoke('license:issue', input),
    inspect: (token) => ipcRenderer.invoke('license:inspect', { token }),
    verify: ({ token, hwid }) => ipcRenderer.invoke('license:verify', { token, hwid }),
    list: () => ipcRenderer.invoke('license:list'),
    remove: (id) => ipcRenderer.invoke('license:delete', { id }),
    // Save THIS machine's HWID to a file (both editions) — for enterprise collection.
    saveHwid: ({ hwid, label } = {}) => ipcRenderer.invoke('license:save-hwid', { hwid, label }),
    // Admin bulk tools (no-ops in the client edition, where they aren't registered):
    issueBatch: (input) => ipcRenderer.invoke('license:issue-batch', input),
    importHwids: () => ipcRenderer.invoke('license:import-hwids'),
    exportCsv: ({ rows, company }) => ipcRenderer.invoke('license:export-csv', { rows, company }),
  },
});