/**
 * ============================================================================
 *  NOOR — CONTENT ANALYZER (Text Extraction + NLP Layer)  ·  contentAnalyzer.js
 * ============================================================================
 *  Turns one file on disk into one indexable SQLite record. This is the layer
 *  the chokidar watcher (and the initial scan) call for every added/changed
 *  file BEFORE it is written to the database.
 *
 *  Pipeline per file:
 *    1. EXTRACT raw text:
 *         • PDF   -> pdfjs-dist   (robust; pdf-parse was dropped after it threw
 *                                  "bad XRef entry" on ordinary PDFs)
 *         • Word  -> mammoth
 *         • Excel -> xlsx (SheetJS)
 *         • text/csv/code -> read directly
 *         • anything else -> filename + folder context only (still findable)
 *    2. ANALYSE CONTEXT (the NLP layer): scan the extracted text AND the folder
 *       path for known project names (e.g. "Solara"), pick the most strongly
 *       supported one as `detected_project`, and collect all associated ones.
 *    3. SCORE: a 0..100 `confidence` for how well Noor understood the file.
 *
 *  Output object (columns the DB stores):
 *    { path, name, ext, category, size, mtimeMs,
 *      preview,            // extracted_text_snippet (original text, for display)
 *      normtext,           // folded text (name + projects + body) for FTS search
 *      projects,           // all associated project names, comma-separated
 *      detected_project,   // the single best-supported project name ('' if none)
 *      confidence }        // 0..100
 * ============================================================================
 */

'use strict';

const fsp = require('fs/promises');
const path = require('path');
const { Worker } = require('worker_threads');

const organizer = require('./organizer');
const { normalizeForIndex } = require('./textnorm');

// Worker thread for OCR and heavy processing
let ocrWorker    = null;
let workerReady  = false;
// Map<id, {resolve, reject}> — O(1) lookup/delete per worker response instead of O(n) find/filter.
const _pendingTasks = new Map();
let taskIdCounter = 0;

function initWorker() {
  if (ocrWorker) return;

  ocrWorker = new Worker(path.join(__dirname, 'ocrWorker.js'));

  ocrWorker.on('message', (response) => {
    const task = _pendingTasks.get(response.id);
    if (task) {
      _pendingTasks.delete(response.id);
      if (response.error) task.reject(new Error(response.error));
      else                task.resolve(response.result);
    }
  });

  ocrWorker.on('error', (err) => {
    console.error('Worker error:', err);
    workerReady = false;
    for (const task of _pendingTasks.values()) task.reject(err);
    _pendingTasks.clear();
    ocrWorker = null;
  });

  ocrWorker.on('exit', (code) => {
    workerReady = false;
    if (code !== 0) console.error(`Worker stopped with exit code ${code}`);
    ocrWorker = null;
  });

  workerReady = true;
}

function sendToWorker(task) {
  if (!workerReady) initWorker();
  const id = taskIdCounter++;
  return new Promise((resolve, reject) => {
    _pendingTasks.set(id, { resolve, reject });
    ocrWorker.postMessage({ ...task, id });
  });
}

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.log', '.json', '.xml', '.yaml', '.yml',
  '.ini', '.cfg', '.html', '.htm', '.rtf',
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.cpp', '.cs', '.go', '.rb',
  '.php', '.sql', '.sh', '.ps1', '.css', '.scss',
]);

// Image types eligible for OCR (read text out of screenshots / photos).
const OCR_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff', '.tif', '.gif']);

// The ONLY extensions that get heavy content extraction. Everything else is
// indexed "shallow" (name + path + ext only) — instant, no file read.
const DEEP_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.txt', ...OCR_EXTENSIONS]);
// End-user file types worth indexing (PDFs, Office, images, CAD, media…).
// Dev/source types (.js, .py, .ts, .go, .json…) are intentionally omitted;
// users can add more via Settings -> File types.
const INDEXABLE_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.odp', '.rtf', '.txt', '.csv', '.tsv',
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.heic', '.heif', '.svg', '.ico', '.raw', '.cr2', '.nef',
  '.dwg', '.dxf', '.dwf', '.rvt', '.skp', '.step', '.stp', '.iges', '.igs', '.stl', '.obj', '.3dm', '.ifc',
  '.zip', '.rar', '.7z', '.tar', '.gz',
  '.mp4', '.mov', '.avi', '.mkv', '.wmv', '.mp3', '.wav', '.flac', '.aac', '.m4a',
  '.eml', '.msg', '.pub', '.vsd', '.vsdx', '.one', '.mdb', '.accdb',
]);
// Hard ceiling for content extraction, independent of the user's size setting.
// Files larger than this are NEVER parsed (memory-crash safety) — they are
// still indexed shallow. 10 MB comfortably covers real documents.
const DEEP_MAX_BYTES = 10 * 1024 * 1024;

/** Deep text extraction using worker thread. */
async function extractBody(filePath, ext) {
  try {
    return await sendToWorker({ type: 'extractBody', filePath, ext });
  } catch {
    return '';
  }
}

/** OCR an image file using worker thread. */
async function ocrImageFile(filePath, settings) {
  try {
    return await sendToWorker({ type: 'ocrImage', filePath, settings });
  } catch {
    return '';
  }
}

/** OCR first page of PDF using worker thread. */
async function ocrPdfFirstPage(filePath, settings) {
  try {
    return await sendToWorker({ type: 'ocrPdf', filePath, settings });
  } catch {
    return '';
  }
}

/** Terminate the OCR worker (call on app quit). */
async function shutdownOcr() {
  if (ocrWorker) {
    try {
      await ocrWorker.terminate();
    } catch {
      // ignore
    }
    ocrWorker = null;
    workerReady = false;
  }
}

// --------------------------------------------------------------------------- //
//  NLP / context layer
// --------------------------------------------------------------------------- //

const GENERIC_FOLDERS = new Set(['documents', 'desktop', 'downloads', 'onedrive', 'files', 'misc', 'general', 'shared', 'projects', 'clients']);

/** Folder names between the indexed root and the file (project context). */
function deriveFolderProjects(filePath, roots) {
  const root = (roots || []).filter((r) => filePath.startsWith(r)).sort((a, b) => b.length - a.length)[0];
  const rel = root ? filePath.slice(root.length) : filePath;
  const segments = rel.split(/[\\/]/).filter(Boolean);
  segments.pop(); // drop filename
  return segments.filter((s) => !GENERIC_FOLDERS.has(s.toLowerCase()));
}

/**
 * Scan extracted text + folder context for known project names and decide the
 * single best-supported one.
 *
 *   knownProjects : the project vocabulary (user-named projects in Settings +
 *                   names auto-discovered from folder structure across the index)
 *
 * Strength model (drives both detection and the confidence bonus):
 *   • a project that appears in BOTH the folder path AND the file's text -> strong
 *   • a project that appears in only one of them                          -> weak
 */
function analyzeContext({ folderProjects, normtext, knownProjects }) {
  const folderSet = new Set(folderProjects.map((p) => normalizeForIndex(p)));

  // Tokenise the folded body once for fast single-word membership tests.
  const tokenSet = new Set(normtext.match(/[\p{L}\p{N}_]{2,}/gu) || []);

  const textHits = new Set();
  for (const proj of knownProjects || []) {
    const np = normalizeForIndex(proj).trim();
    if (np.length < 3) continue;
    const isMultiWord = np.includes(' ');
    const present = isMultiWord ? normtext.includes(np) : tokenSet.has(np);
    if (present) textHits.add(np);
  }

  // Associated = union of folder-derived and text-detected (original casing kept
  // from folderProjects / knownProjects where possible).
  const associatedNorm = new Set([...folderSet, ...textHits]);
  const labelFor = (norm) => {
    const fromFolder = folderProjects.find((p) => normalizeForIndex(p) === norm);
    if (fromFolder) return fromFolder;
    const fromKnown = (knownProjects || []).find((p) => normalizeForIndex(p).trim() === norm);
    return fromKnown || norm;
  };
  const associated = [...associatedNorm].map(labelFor);

  // Pick the primary detected project + how strongly it's supported.
  let detected = '';
  let strength = 0; // 0 none · 12 weak · 25 strong
  for (const norm of associatedNorm) {
    const inFolder = folderSet.has(norm);
    const inText = textHits.has(norm);
    const s = inFolder && inText ? 25 : 12;
    if (s > strength) { strength = s; detected = labelFor(norm); }
  }
  return { associated, detected, projectStrength: strength };
}

/**
 * Confidence_Score (0..100): how confidently Noor understood this file —
 * extraction quality + project-context strength + a known-category bonus.
 */
function confidenceFor(bodyLen, category, projectStrength) {
  let c = bodyLen >= 400 ? 60 : bodyLen >= 50 ? 45 : bodyLen > 0 ? 35 : 20;
  c += projectStrength; // 0 / 12 / 25
  if (category && category !== 'Other') c += 10;
  return Math.max(0, Math.min(100, Math.round(c)));
}

const MAX_PREVIEW = 800;
const MAX_NORMTEXT = 60000;

/**
 * Analyse one file into a DB record.
 * @param opts.stat           fs.Stats (avoids a second stat call)
 * @param opts.settings       client settings (size cap, content toggle)
 * @param opts.roots          indexed roots (for folder-project derivation)
 * @param opts.knownProjects  project vocabulary for the NLP layer
 */
async function analyze(filePath, { stat, settings, roots, knownProjects = [] }) {
  const ext = path.extname(filePath).toLowerCase();
  const name = path.basename(filePath);
  const category = organizer.classify(name);

  const settingsCap = (Number(settings && settings.maxFileSizeMB) || 10) * 1024 * 1024;
  const maxBytes = Math.min(settingsCap, DEEP_MAX_BYTES); // hard 10MB ceiling for memory safety
  const indexContents = !settings || settings.indexContents !== false;

  // SELECTIVE DEEP EXTRACTION: only read inside the allowed document types, and
  // only when the file is under the size ceiling. Anything else is shallow.
  const deepSet = DEEP_EXTENSIONS;
  const isDeep = deepSet.has(ext);
  const isImage = OCR_EXTENSIONS.has(ext);
  const ocrEnabled = !settings || settings.ocrEnabled !== false;
  const underCap = stat && stat.size <= maxBytes;

  // 1) EXTRACT — normal text first.
  let body = '';
  let ocrUsed = false;
  if (indexContents && isDeep && underCap) body = await extractBody(filePath, ext);

  // 1b) SMART OCR FALLBACK (offline). Triggers when:
  //      • the file is an image (.png/.jpg/…)  — no text layer to extract, OR
  //      • a PDF produced (almost) no text     — i.e. a scanned/image PDF.
  //     Images OCR the whole image; PDFs OCR ONLY the first page (perf guard).
  if (ocrEnabled && underCap && (isImage || (ext === '.pdf' && body.trim().length < 16))) {
    try {
      const ocrText = isImage
        ? await ocrImageFile(filePath, settings)
        : await ocrPdfFirstPage(filePath, settings);
      if (ocrText && ocrText.trim().length > body.trim().length) { body = ocrText; ocrUsed = true; }
    } catch { /* OCR unavailable or failed -> stay shallow */ }
  }

  // Folded columns: filename (+folder words) and content (+projects) are stored
  // SEPARATELY so search can match either and rank filename hits higher.
  const nameWords = name.replace(/[._-]/g, ' ');
  const folderProjects = deriveFolderProjects(filePath, roots);
  const nameNorm = normalizeForIndex(`${nameWords} ${folderProjects.join(' ')}`).slice(0, MAX_NORMTEXT);
  const bodyNorm = normalizeForIndex(body).slice(0, MAX_NORMTEXT);

  // 2) ANALYSE CONTEXT (NLP layer) over folder path + extracted/OCR'd text
  const { associated, detected, projectStrength } = analyzeContext({ folderProjects, normtext: `${nameNorm} ${bodyNorm}`, knownProjects });
  const bodyNormWithProjects = `${bodyNorm} ${normalizeForIndex(associated.join(' '))}`.slice(0, MAX_NORMTEXT);

  // 3) SCORE + preview
  const preview = (body || nameWords).replace(/\s+/g, ' ').trim().slice(0, MAX_PREVIEW);

  return {
    path: filePath,
    name,
    ext,
    category,
    size: stat ? stat.size : 0,
    mtimeMs: stat ? stat.mtimeMs : 0,
    extracted_text_snippet: preview,
    name_norm: nameNorm,
    body_norm: bodyNormWithProjects,
    projects: associated.join(', '),
    detected_project_name: detected,
    // OCR'd files get a small confidence bump only if OCR actually yielded text.
    confidence_score: confidenceFor(body.length, category, projectStrength) - (ocrUsed && body.length < 50 ? 0 : 0),
  };
}

module.exports = { analyze, extractBody, deriveFolderProjects, analyzeContext, confidenceFor, TEXT_EXTENSIONS, DEEP_EXTENSIONS, INDEXABLE_EXTENSIONS };
