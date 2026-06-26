/**
 * ============================================================================
 *  NOOR — INDEX ORCHESTRATOR  ·  electron/indexer.js
 * ============================================================================
 *  Ties together the three pieces of the new architecture:
 *    • database.js        — the SQLite/FTS5 store (instant queries)
 *    • contentAnalyzer.js — turns a file into an indexable record
 *    • chokidar           — a background watcher that keeps the DB live
 *
 *  Public API (unchanged shape so main.js stays simple):
 *    load()                       open the DB
 *    scan(settings, onEvent)      (re)build the index incrementally
 *    search(query, { limit })     INSTANT query against SQLite (no disk)
 *    stats()                      { total, byCategory }
 *    startWatching(settings, cb)  begin background watching
 *    updateSettings(settings)     re-point the watcher after a settings change
 *    stopWatching() / close()
 *
 *  Search NEVER touches the disk — it hits the FTS index and returns a count
 *  plus ranked rows, with snippets built from the stored preview text.
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const chokidar = require('chokidar');

const { NoorDatabase } = require('./database');
const analyzer = require('./contentAnalyzer');
const { buildSnippet, highlightFull } = require('./textnorm');

// Aggressive regex ignore list, enforced in BOTH the initial walk and the
// chokidar watcher (defense-in-depth on top of the Documents/Desktop scope).
// Separator-agnostic so it works on Windows ('\') and POSIX ('/').
const IGNORE_REGEXES = [
  /(^|[/\\])\../,                                   // any hidden dot-folder/file (.git, .vscode, .cache…)
  /[/\\]AppData[/\\]/i,
  /[/\\]Program Files( \(x86\))?[/\\]/i,
  /[/\\]Windows[/\\]/i,
  /[/\\]node_modules[/\\]/i,
  /[/\\](Temp|tmp|Cache|Caches|\$Recycle\.Bin|System Volume Information|ProgramData)[/\\]/i,
  /[/\\](venv|env|__pycache__|site-packages|dist|build|target)[/\\]/i,
];
function pathIgnored(p) {
  return IGNORE_REGEXES.some((re) => re.test(p));
}

// Directories that are ALWAYS skipped (never enumerated or watched), regardless
// of user settings. This is what keeps a 180k-file machine fast: we don't walk
// dependency, system, or cache trees at all. Matched case-insensitively against
// each path segment; dot-folders (.git, .vscode, .venv…) are skipped separately.
const HARD_BLACKLIST_DIRS = new Set([
  'node_modules', 'bower_components', 'vendor', 'venv', 'env', '.venv', 'virtualenv',
  'appdata', 'programdata', 'windows', 'winsxs', 'system32', 'syswow64',
  'program files', 'program files (x86)', '$recycle.bin', 'system volume information',
  'library', 'caches', 'cache', '.cache', 'temp', 'tmp', '.tmp',
  '.git', '.svn', '.hg', '.idea', '.vscode', '.gradle', '.next', '.nuxt', '.cargo',
  'dist', 'build', 'out', 'target', '__pycache__', 'site-packages', 'pods','carthage', 'deriveddata', 'cmake-build-debug', 'cmake-build-release', 'x64', 'win32', 'obj', 'bin',
  'debug', 'release', 'third_party', 'third-party', 'deps', 'coverage', 'storybook-static',
]);

// Source-tree folders that hold code, not user documents — skip descending entirely.
const DEV_SOURCE_DIRS = new Set([
  'src', 'lib', 'libs', 'include', 'pkg', 'internal', 'cmd', 'packages', 'modules',
  'components', 'pages', 'api', 'generated', 'gen', 'proto', 'android', 'ios', 'linux', 'macos',
  'fixtures', 'mocks', 'spec', 'specs', 'testing', 'tooling', 'infra',
]);

class ContentIndex {
  constructor(dbPath) {
    this.dbPath = dbPath;
    this.db = null;
    this.watcher = null;
    this.settings = null;
    this.projectVocab = []; // NLP project name vocabulary (see _buildVocab)
    this._watchDebounce = new Map(); // path -> timeout
  }

  load() {
    this.db = new NoorDatabase(this.dbPath);
  }

  // ---- helpers ---- //
  _deepSet(settings) {
    const fromSettings = new Set((settings.extensions || []).map((e) => e.toLowerCase()));
    return fromSettings.size ? fromSettings : new Set(analyzer.DEEP_EXTENSIONS);
  }
   _indexableSet(settings) {
    const set = new Set(analyzer.INDEXABLE_EXTENSIONS);
    for (const e of settings.extensions || []) set.add(String(e).toLowerCase());
    return set;
  }
  _excludes(settings) { return new Set((settings.excludeFolders || []).map((s) => s.toLowerCase())); }

  /**
   * A directory is skipped ENTIRELY (never descended into) if it is a hidden
   * dot-folder, a hard-blacklisted system/dev folder, or a user exclusion.
   * Skipping at the directory level is the big win: we never even enumerate the
   * tens of thousands of files inside node_modules / AppData / Windows / etc.
   */
  _isExcludedDir(name, excludes) {
    const n = name.toLowerCase();
    if (name.startsWith('.')) return true; // .git, .vscode, .venv, .cache …
    if (HARD_BLACKLIST_DIRS.has(n)) return true; // node_modules, appdata, windows, temp, venv …
      if (DEV_SOURCE_DIRS.has(n)) return true; // src, pkg, android, ios …
    if (n.startsWith('program files')) return true; // Program Files, Program Files (x86)
    if (n.startsWith('python') && n.includes('site-packages')) return true;
    return excludes.has(n);
  }

  /** True for any path that passes through a blacklisted segment (for chokidar). */
  _pathBlacklisted(p, excludes) {
    return p.split(/[\\/]/).some((seg) => seg && this._isExcludedDir(seg, excludes));
  }

  /** Only index end-user file types (plus any extra types from Settings). */
  _passesFilter(fileName, indexableSet) {
    if (fileName.startsWith('.')) return false;
    return indexableSet.has(path.extname(fileName).toLowerCase());
  }

  /**
    * Project vocabulary for the NLP layer: user-named projects from Settings
   * plus first-level folder names directly under each scan root (not every
   * nested segment — that produced 60k+ entries and slowed every file).
   */
  _buildVocab(settings, roots, excludes) {
    const seen = new Map(); // lower -> original label
    const add = (name) => { const k = String(name).trim().toLowerCase(); if (k.length >= 3 && !seen.has(k)) seen.set(k, String(name).trim()); };
    for (const p of settings.knownProjects || []) add(p);
    for (const root of roots) {
      let entries;
      try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (entry.isDirectory() && !this._isExcludedDir(entry.name, excludes)) add(entry.name);
      }
    }
    return [...seen.values()];
  }

  // ---- full (incremental) scan ---- //
  async scan(settings, onEvent = () => {}) {
    this.settings = settings;
    const startedAt = Date.now();
    const roots = (settings.roots || []).filter((r) => r && fs.existsSync(r));
    const deepSet = this._deepSet(settings);
    const indexableSet = this._indexableSet(settings);
    const excludes = this._excludes(settings);

    // pass 1: enumerate (blacklisted directories are never descended into)
    const candidates = [];
    const walk = async (dir) => {
      let entries;
      try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (!this._isExcludedDir(entry.name, excludes) && !pathIgnored(full)) await walk(full);
        } else if (entry.isFile() && this._passesFilter(entry.name, indexableSet) && !pathIgnored(full)) {
          candidates.push(full);
        }
      }
    };
    for (const root of roots) await walk(root);
    onEvent({ phase: 'count', total: candidates.length });

    // Build the project vocabulary for the NLP layer: user-named projects from
    // Settings + every distinct folder-derived name across the index.
    const vocabStartedAt = Date.now();
    this.projectVocab = this._buildVocab(settings, roots, excludes);

    // pass 2: (re)index changed/new files, flushed to SQLite in batched
    // transactions so 100k+ inserts are seconds, not minutes.
    const seen = new Set();
    let indexed = 0;
    let skipped = 0;
    let done = 0;
    const BATCH = 400;
    let batch = [];
    const flush = () => { if (batch.length) { this.db.upsertMany(batch); batch = []; } };
    for (const filePath of candidates) {
      done += 1;
      seen.add(filePath);
      try {
        const stat = await fsp.stat(filePath);
        const prior = this.db.getMeta(filePath);
        if (prior && prior.size === stat.size && prior.mtimeMs === stat.mtimeMs) {
          skipped += 1;
        } else {
          const record = await analyzer.analyze(filePath, { stat, settings, roots, knownProjects: this.projectVocab, deepExtensions: deepSet });
          batch.push(record);
          if (batch.length >= BATCH) flush();
          indexed += 1;
        }
      } catch { /* unreadable; skip */ }
      if (done % 100 === 0 || done === candidates.length) {
        flush();
        onEvent({ phase: 'progress', done, total: candidates.length, file: path.basename(filePath), indexed, skipped });
      }
    }
    flush();

    // pass 3: drop files that no longer exist / fell out of scope
    let removed = 0;
    for (const p of this.db.allPaths()) {
      if (!seen.has(p)) { this.db.remove(p); removed += 1; }
    }

    const elapsedMs = Date.now() - startedAt;
    onEvent({ phase: 'done', indexed, skipped, removed, total: this.db.stats().total, elapsedMs });
    return { indexed, skipped, removed, total: this.db.stats().total, elapsedMs };
  }

  // ---- INSTANT search (SQLite, no disk) ---- //
  search(query, { limit = 60 } = {}) {
    if (!this.db) return { terms: [], count: 0, results: [] };
    const { count, rows, terms } = this.db.search(query, limit);
    const results = rows.map((r) => ({
      path: r.path,
      name: r.name,
      nameHighlighted: highlightFull(r.name, terms), // « » around matches in the title
      ext: r.ext,
      category: r.category,
      size: r.size,
      mtimeMs: r.mtimeMs,
      confidence: r.confidence_score,         // 0..100
      project: r.detected_project_name || '', // best project guess
      projects: r.projects,                   // all detected
      snippet: buildSnippet(r.extracted_text_snippet || '', terms),
    }));
    return { terms, count, results };
  }

  /** ALL files matching a query (no limit) — for Smart Archiving. */
  searchAllPaths(query) {
    return this.db ? this.db.allMatchingPaths(query) : [];
  }

  stats() { return this.db ? this.db.stats() : { total: 0, byCategory: {} }; }

  // ---- background watcher ---- //
  startWatching(settings, onUpdate = () => {}) {
    this.settings = settings;
    this.stopWatching();
    const roots = (settings.roots || []).filter((r) => r && fs.existsSync(r));
    if (roots.length === 0) return;
    const deepSet = this._deepSet(settings);
    const indexableSet = this._indexableSet(settings);
    const excludes = this._excludes(settings);

    // Enforce the aggressive regex ignore list in chokidar itself, plus the
    // user's folder exclusions. chokidar never even watches these trees.
    const ignored = [
      ...IGNORE_REGEXES,
      (p) => this._isExcludedDir(path.basename(p), excludes),
    ];

    this.watcher = chokidar.watch(roots, {
      ignored,
      ignoreInitial: true, // our scan() already covered existing files
      awaitWriteFinish: { stabilityThreshold: 600, pollInterval: 100 }, // don't read half-written files
      depth: 99,
    });

    const onChange = (filePath) => {
       if (!this._passesFilter(path.basename(filePath), indexableSet)) return;
      clearTimeout(this._watchDebounce.get(filePath));
      this._watchDebounce.set(
        filePath,
        setTimeout(async () => {
          try {
            const stat = await fsp.stat(filePath);
            const record = await analyzer.analyze(filePath, { stat, settings, roots, knownProjects: this.projectVocab, deepExtensions: deepSet });
            this.db.upsert(record);
            onUpdate(this.stats());
          } catch { /* gone or unreadable */ }
        }, 250)
      );
    };

    this.watcher
      .on('add', onChange)
      .on('change', onChange)
      .on('unlink', (filePath) => { this.db.remove(filePath); onUpdate(this.stats()); });
  }

  /** Re-point the watcher (e.g. after the user edits Settings -> Index sources). */
  updateSettings(settings, onUpdate) {
    this.startWatching(settings, onUpdate);
  }

  stopWatching() {
    if (this.watcher) { this.watcher.close(); this.watcher = null; }
    for (const t of this._watchDebounce.values()) clearTimeout(t);
    this._watchDebounce.clear();
  }

  close() {
    this.stopWatching();
    if (this.db) this.db.close();
  }
}

module.exports = { ContentIndex };