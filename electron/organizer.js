/**
 * ============================================================================
 *  NOOR — FILE ORGANIZER ENGINE  ·  electron/organizer.js
 * ============================================================================
 *  Node port of the Python `organizer.py` classification pass, rebuilt around
 *  an async generator so the main process can stream live progress to the UI
 *  while thousands of files are moved.
 *
 *  Design goals carried over from the Python original:
 *    • Never clobber: collisions get " (1)", " (2)", ... suffixes.
 *    • Never touch in-flight downloads / temp files (.crdownload, ~$, etc.).
 *    • Fail soft per-file: one unreadable file never aborts the whole run.
 *
 *  The categorisation map below uses the categories from the migration brief
 *  (Blueprints / Financials / Legal). It is data-driven: edit CATEGORY_RULES
 *  to add or re-route extensions without touching the scan logic.
 * ============================================================================
 */

'use strict';

const fsp = require('fs/promises');
const path = require('path');

// --------------------------------------------------------------------------- //
//  Categorisation rules — extension (lowercase, with dot) -> category folder
// --------------------------------------------------------------------------- //
const CATEGORY_RULES = {
  Blueprints: new Set(['.dwg', '.dxf', '.dwf', '.rvt', '.skp']),
  Financials: new Set(['.xlsx', '.xls', '.csv', '.tsv', '.ods']),
  Legal: new Set(['.pdf', '.doc', '.docx', '.rtf', '.odt']),
  Images: new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tiff', '.tif', '.svg', '.heic']),
  Documents: new Set(['.txt', '.md', '.pptx', '.ppt', '.key', '.pages']),
};
const FALLBACK_CATEGORY = 'Other';

// Folders Noor itself creates — never recurse into them when scanning.
const MANAGED_FOLDERS = new Set([...Object.keys(CATEGORY_RULES), FALLBACK_CATEGORY]);

// Files still being written — leave them alone.
const TRANSIENT_EXTENSIONS = new Set(['.crdownload', '.part', '.partial', '.tmp', '.download']);

function isTransient(name) {
  const lower = name.toLowerCase();
  if (name.startsWith('~$')) return true;
  return TRANSIENT_EXTENSIONS.has(path.extname(lower));
}

// Pre-built reverse-lookup: ext -> category. Computed once at module load so
// classify() is a single Map.get() — O(1) — instead of iterating entries every call.
const _EXT_TO_CATEGORY = new Map();
for (const [category, exts] of Object.entries(CATEGORY_RULES)) {
  for (const ext of exts) _EXT_TO_CATEGORY.set(ext, category);
}

/** Map a filename to its destination category folder. O(1) via pre-built Map. */
function classify(fileName) {
  return _EXT_TO_CATEGORY.get(path.extname(fileName).toLowerCase()) ?? FALLBACK_CATEGORY;
}

/** Async-safe collision resolver — avoids blocking the event loop with sync existsSync. */
async function uniqueDestination(dest) {
  const exists = async (p) => { try { await fsp.access(p); return true; } catch { return false; } };
  if (!await exists(dest)) return dest;
  const dir  = path.dirname(dest);
  const ext  = path.extname(dest);
  const stem = path.basename(dest, ext);
  let n = 1;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const candidate = path.join(dir, `${stem} (${n})${ext}`);
    if (!await exists(candidate)) return candidate;
    n += 1;
  }
}

/**
 * Recursively count regular files under `root`, skipping Noor-managed folders
 * and transient files. Kept as a fast first pass so the UI can render a
 * determinate progress bar before any moves happen.
 */
async function countFiles(root) {
  let total = 0;
  async function walk(dir) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return; // unreadable dir — skip, don't crash
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (MANAGED_FOLDERS.has(entry.name)) continue;
        await walk(path.join(dir, entry.name));
      } else if (entry.isFile() && !isTransient(entry.name)) {
        total += 1;
      }
    }
  }
  await walk(root);
  return total;
}

/**
 * Async generator that moves every eligible file from `source` into
 * `<destination>/<Category>/`. Yields one event object per processed file so
 * the caller (main.js) can throttle and forward IPC updates:
 *
 *   { type: 'moved',   index, total, from, to, category }
 *   { type: 'skipped', index, total, file, reason }
 *   { type: 'error',   index, total, file, message }
 *
 * `dryRun: true` computes destinations and emits events without touching disk.
 */
async function* organize({ source, destination, dryRun = false, precomputedTotal = null }) {
  // Accept a pre-counted total so the caller (main.js) can avoid a double walk.
  const total = precomputedTotal ?? await countFiles(source);
  let index = 0;

  // Recursively gather files first (so counting and processing agree), then
  // process. For truly huge trees you could fuse these passes; kept separate
  // here for a clean determinate progress bar.
  const files = [];
  async function gather(dir) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (MANAGED_FOLDERS.has(entry.name)) continue;
        await gather(full);
      } else if (entry.isFile() && !isTransient(entry.name)) {
        files.push(full);
      }
    }
  }
  await gather(source);

  for (const filePath of files) {
    index += 1;
    const name = path.basename(filePath);
    try {
      const category = classify(name);
      const targetDir = path.join(destination, category);
      const desired = path.join(targetDir, name);
      const finalDest = await uniqueDestination(desired);

      if (!dryRun) {
        await fsp.mkdir(targetDir, { recursive: true });
        // rename is atomic on the same volume; fall back to copy+unlink across
        // volumes (e.g. moving from C: to an external drive).
        try {
          await fsp.rename(filePath, finalDest);
        } catch (err) {
          if (err.code === 'EXDEV') {
            await fsp.copyFile(filePath, finalDest);
            await fsp.unlink(filePath);
          } else {
            throw err;
          }
        }
      }

      yield { type: 'moved', index, total, from: filePath, to: finalDest, category };
    } catch (err) {
      yield { type: 'error', index, total, file: filePath, message: err.message };
    }
  }
}

/**
 * SMART ARCHIVING — copy or move a specific set of files into a destination,
 * auto-organised into category sub-folders (Destination/<Category>/file).
 *
 * `items` is an array of either a path string, or { path, category } (when the
 * caller already knows the detected category, e.g. from the search DB). Yields
 * one progress event per file so the UI can show a bar:
 *   { type:'done'|'error', index, total, from, to?, category?, message? }
 *
 * `mode` is 'copy' (default, non-destructive) or 'move'.
 */
async function* archiveFiles({ items, destination, mode = 'copy' }) {
  const total = items.length;
  let index = 0;
  for (const item of items) {
    index += 1;
    const filePath = typeof item === 'string' ? item : item.path;
    const givenCategory = typeof item === 'string' ? null : item.category;
    try {
      const name = path.basename(filePath);
      const category = givenCategory || classify(name);
      const targetDir = path.join(destination, category);
      const finalDest = await uniqueDestination(path.join(targetDir, name));
      await fsp.mkdir(targetDir, { recursive: true });

      if (mode === 'move') {
        try {
          await fsp.rename(filePath, finalDest);
        } catch (err) {
          if (err.code === 'EXDEV') { await fsp.copyFile(filePath, finalDest); await fsp.unlink(filePath); }
          else throw err;
        }
      } else {
        await fsp.copyFile(filePath, finalDest);
      }
      yield { type: 'done', index, total, from: filePath, to: finalDest, category };
    } catch (err) {
      yield { type: 'error', index, total, from: filePath, message: err.message };
    }
  }
}

/**
 * QUEUE-BASED SORT — move or copy a specific list of file paths to
 * <destination>/<Category>/. Designed for the staging-queue UX where the user
 * hand-picks files one at a time before executing. Handles up to 100+ files
 * without blocking: the generator yields after every file so the caller can
 * forward IPC progress events between iterations.
 *
 * Yields: { type, index, total, from, to?, category?, file?, message? }
 */
async function* organizeFiles({ files, destination, dryRun = false }) {
  const total = files.length;
  let index = 0;
  for (const filePath of files) {
    index += 1;
    const name = path.basename(filePath);
    if (isTransient(name)) {
      yield { type: 'skipped', index, total, file: filePath, reason: 'transient' };
      continue;
    }
    try {
      const category = classify(name);
      const targetDir = path.join(destination, category);
      const desired = path.join(targetDir, name);
      const finalDest = await uniqueDestination(desired);
      if (!dryRun) {
        await fsp.mkdir(targetDir, { recursive: true });
        try {
          await fsp.rename(filePath, finalDest);
        } catch (err) {
          if (err.code === 'EXDEV') {
            await fsp.copyFile(filePath, finalDest);
            await fsp.unlink(filePath);
          } else {
            throw err;
          }
        }
      }
      yield { type: 'moved', index, total, from: filePath, to: finalDest, category };
    } catch (err) {
      yield { type: 'error', index, total, file: filePath, message: err.message };
    }
  }
}

module.exports = {
  CATEGORY_RULES,
  FALLBACK_CATEGORY,
  classify,
  countFiles,
  organize,
  organizeFiles,
  archiveFiles,
};