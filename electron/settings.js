/**
 * ============================================================================
 *  NOOR — CLIENT SETTINGS  ·  electron/settings.js
 * ============================================================================
 *  Persists the per-client configuration that turns Noor from a fixed tool
 *  into a deployable commercial product. Stored as JSON in the OS userData
 *  dir and merged over defaults on load, so adding a new setting in a future
 *  build never breaks an existing client's saved file.
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');

/**
 * Sensible defaults. Roots default to the user's own document areas (NOT the
 * entire disk) — indexing C:\Windows or /System is slow and pointless. The
 * client can add any folder, including a whole drive, from the Settings UI.
 */
function defaultSettings() {
  const home = os.homedir();
  // TARGET DIRECTORY RESTRICTION: scan ONLY Documents and Desktop by default —
  // never the whole drive or the entire home folder (which pulls in AppData,
  // caches, and hundreds of thousands of system files). The user can add more
  // folders in Settings, but the default scope is deliberately tight.
  const candidateRoots = [
    path.join(home, 'Documents'),
    path.join(home, 'Desktop'),
    path.join(home, 'OneDrive', 'Documents'),
    path.join(home, 'OneDrive', 'Desktop'),
  ];

  return {
    schema: 1,

    // WHERE to look. Only folders that actually exist are kept.
    roots: candidateRoots.filter((p) => {
      try { return fs.existsSync(p) && fs.statSync(p).isDirectory(); } catch { return false; }
    }),

    // DEEP-READ file types: only these get their CONTENTS extracted (the slow
    // step). Every other file is indexed shallow (name/path/ext) or skipped.
    // Empty falls back to the built-in deep set.
    extensions: ['.pdf', '.docx', '.xlsx', '.txt'],

    // Folders to never descend into. NOTE: a built-in hard blacklist + regex
    // ignore list (AppData, Program Files, Windows, node_modules, temp/cache,
    // and all hidden dot-folders) is ALWAYS enforced in the indexer regardless
    // of this list; these are just the user-visible/editable extras.
    excludeFolders: [
      'node_modules', '.git', '.cache', 'AppData', 'Library', 'System',
      'Windows', 'Program Files', 'Program Files (x86)', 'ProgramData',
      '$Recycle.Bin', 'System Volume Information', 'Temp', 'tmp', 'venv', '.venv',
    ],

    // Performance guard rails.
    maxFileSizeMB: 10, // content extraction is skipped above this (memory safety)
    indexContents: true, // false = filename-only index (much faster, no reading)
    autoRescanOnLaunch: true, // re-scan for new/changed files every time Noor starts
    ocrEnabled: true, // read text from images + scanned PDFs (first page) via OCR
    ocrLanguages: 'eng+ara', // Tesseract languages for OCR

    // Commercial / client identity (shown in the UI, useful for support).
    company: {
      name: '',
      seatLabel: '', // e.g. "Reception PC", "Eng-Workstation-04"
    },

    // The client's license token (verified against the bundled public key).
    licenseToken: '',

    // Interface language: 'en' | 'ar' (Arabic flips the app to RTL).
    uiLanguage: 'en',

    // Known project names the context analyzer should flag in file text/paths
    // (e.g. 'Solara'). Strongest signal for detected_project_name.
    knownProjects: [],
  };
}

/** Deep-ish merge: caller values win, but missing keys fall back to defaults. */
function mergeDefaults(saved) {
  const base = defaultSettings();
  const merged = { ...base, ...saved };
  merged.company = { ...base.company, ...(saved && saved.company) };
  // Arrays are taken wholesale from saved if present (the user curated them).
  if (!Array.isArray(merged.roots)) merged.roots = base.roots;
  if (!Array.isArray(merged.extensions)) merged.extensions = base.extensions;
  if (!Array.isArray(merged.excludeFolders)) merged.excludeFolders = base.excludeFolders;
  return merged;
}

class SettingsStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.values = defaultSettings();
  }

  async load() {
    try {
      const raw = await fsp.readFile(this.filePath, 'utf8');
      this.values = mergeDefaults(JSON.parse(raw));
    } catch {
      this.values = defaultSettings(); // first run
    }
    return this.values;
  }

  get() {
    return this.values;
  }

  async update(patch) {
    this.values = mergeDefaults({ ...this.values, ...patch });
    await fsp.mkdir(path.dirname(this.filePath), { recursive: true });
    await fsp.writeFile(this.filePath, JSON.stringify(this.values, null, 2), 'utf8');
    return this.values;
  }

  async reset() {
    this.values = defaultSettings();
    await fsp.writeFile(this.filePath, JSON.stringify(this.values, null, 2), 'utf8');
    return this.values;
  }
}

module.exports = { SettingsStore, defaultSettings, mergeDefaults };