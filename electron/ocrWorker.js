'use strict';

const { parentPort, workerData } = require('worker_threads');
const fs = require('fs').promises;
const path = require('path');

// Load dependencies inside the worker
let mammoth = null;
let XLSX = null;
try { mammoth = require('mammoth'); } catch (err) { console.warn('mammoth not available:', err.message); }
try { XLSX = require('xlsx'); } catch (err) { console.warn('xlsx not available:', err.message); }

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').catch((err) => {
    console.warn('pdfjs not available:', err.message);
    return null;
  });
  return pdfjsPromise;
}

let _ocrWorker = null;
let _tesseractUnavailable = false;

async function getOcrWorker(settings) {
  if (_tesseractUnavailable) return null;
  if (_ocrWorker) return _ocrWorker;
  try {
    console.log('Initializing Tesseract OCR worker...');
    const { createWorker } = require('tesseract.js');
    const path = require('path');
    const langs = (settings && settings.ocrLanguages) || 'eng+ara';
    
    // Determine the correct path to the OCR assets folder
    let ocrAssetsPath;
    if (process.env.NODE_ENV === 'development') {
      // In development: use project root assets/ocr
      ocrAssetsPath = path.join(__dirname, '..', 'assets', 'ocr');
    } else {
      // In production: use app.asar.unpacked/assets/ocr
      ocrAssetsPath = path.join(process.resourcesPath, 'assets', 'ocr');
    }

    console.log('OCR assets path:', ocrAssetsPath);
    
    const opts = {
      workerPath: path.join(ocrAssetsPath, 'worker.min.js'),
      corePath: path.join(ocrAssetsPath, 'tesseract-core-lstm.wasm.js'),
      langPath: ocrAssetsPath,
      cachePath: ocrAssetsPath,
    };
    
    _ocrWorker = await createWorker(langs, 1, opts);
    
    // Optimize OCR settings for speed
    await _ocrWorker.setParameters({
      tessedit_pageseg_mode: 3, // 3 = Fully automatic page segmentation, no OSD. Fastest
      tessedit_ocr_engine_mode: 2, // 2 = LSTM only (faster, better for modern text)
      preserve_interword_spaces: '0',
    });
    
    console.log('Tesseract OCR worker initialized (optimized mode)');
    return _ocrWorker;
  } catch (err) {
    console.error('Failed to initialize Tesseract:', err);
    _tesseractUnavailable = true;
    return null;
  }
}

async function ocrImageFile(filePath, settings) {
  console.log(`OCR processing image: ${filePath}`);
  const worker = await getOcrWorker(settings);
  if (!worker) {
    console.warn('OCR worker not available');
    return '';
  }
  const { data } = await worker.recognize(filePath);
  const text = (data && data.text) || '';
  console.log(`OCR result for ${filePath}: ${text.length > 0 ? text.slice(0, 100) + '...' : '(empty)'}`);
  return text;
}

// Smart Sampling: OCR the first 3 pages of a PDF and concatenate.
// Keeps RAM near-instantaneous — 3 pages give enough context for classification
// without loading a 300-page scanned document into memory.
const OCR_SMART_SAMPLE_PAGES = 3;

async function ocrPdfFirstPage(filePath, settings) {
  console.log(`OCR smart-sampling PDF (up to ${OCR_SMART_SAMPLE_PAGES} pages): ${filePath}`);
  let createCanvas;
  try { ({ createCanvas } = require('@napi-rs/canvas')); } catch (err) {
    console.warn('@napi-rs/canvas not available:', err.message);
    return '';
  }
  const pdfjs = await loadPdfjs();
  if (!pdfjs) return '';

  const data = new Uint8Array(await fs.readFile(filePath));
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
  try {
    const worker = await getOcrWorker(settings);
    if (!worker) return '';

    const pagesToScan = Math.min(doc.numPages, OCR_SMART_SAMPLE_PAGES);
    const pageTexts = [];

    for (let p = 1; p <= pagesToScan; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      const png = canvas.toBuffer('image/png');
      const { data: res } = await worker.recognize(png);
      const text = (res && res.text) || '';
      if (text.trim()) pageTexts.push(text.trim());
    }

    const combined = pageTexts.join('\n\n');
    console.log(`OCR smart-sample for PDF ${filePath}: ${combined.length} chars from ${pagesToScan} page(s)`);
    return combined;
  } finally {
    await doc.cleanup();
  }
}

async function extractPdf(buf) {
  const pdfjs = await loadPdfjs();
  if (!pdfjs) return '';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, isEvalSupported: false }).promise;
  // Collect pages into an array then join once — avoids O(n²) repeated string reallocation
  // that occurs when using += inside a long loop over many pages.
  const parts = [];
  let charCount = 0;
  const maxPages = Math.min(doc.numPages, 200);
  for (let i = 1; i <= maxPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((it) => it.str).join(' ');
    parts.push(pageText);
    charCount += pageText.length + 1;
    if (charCount > 200000) break;
  }
  await doc.cleanup();
  return parts.join('\n');
}

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.log', '.json', '.xml', '.yaml', '.yml',
  '.ini', '.cfg', '.html', '.htm', '.rtf',
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.cpp', '.cs', '.go', '.rb',
  '.php', '.sql', '.sh', '.ps1', '.css', '.scss',
]);

async function extractBody(filePath, ext) {
  try {
    if (TEXT_EXTENSIONS.has(ext)) return await fs.readFile(filePath, 'utf8');
    if (ext === '.pdf') return await extractPdf(await fs.readFile(filePath));
    if (ext === '.docx' && mammoth) return (await mammoth.extractRawText({ buffer: await fs.readFile(filePath) })).value || '';
    if ((ext === '.xlsx' || ext === '.xls' || ext === '.ods') && XLSX) {
      const wb = XLSX.read(await fs.readFile(filePath), { type: 'buffer' });
      return wb.SheetNames.map((s) => XLSX.utils.sheet_to_csv(wb.Sheets[s])).join('\n');
    }
  } catch (err) {
    console.warn(`Failed to extract text from ${filePath}:`, err.message);
  }
  return '';
}

parentPort.on('message', async (task) => {
  try {
    let result;
    if (task.type === 'ocrImage') {
      result = await ocrImageFile(task.filePath, task.settings);
    } else if (task.type === 'ocrPdf') {
      result = await ocrPdfFirstPage(task.filePath, task.settings);
    } else if (task.type === 'extractBody') {
      result = await extractBody(task.filePath, task.ext);
    }
    parentPort.postMessage({ id: task.id, result });
  } catch (error) {
    console.error(`Worker error processing task ${task.type}:`, error);
    parentPort.postMessage({ id: task.id, error: error.message });
  }
});
