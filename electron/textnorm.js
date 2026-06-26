/**
 * ============================================================================
 *  NOOR — TEXT NORMALISATION  ·  electron/textnorm.js
 * ============================================================================
 *  Shared, dependency-free text folding used by both the content analyzer and
 *  the database layer, so what we INDEX and what we QUERY are folded the same
 *  way. Folds Arabic (diacritics, tatweel, alef/yaa/taa-marbuta forms,
 *  Arabic-Indic digits) and lowercases Latin — see the inline notes.
 * ============================================================================
 */

'use strict';

// Combining marks / diacritics to delete (harakat, superscript alef, Quranic).
const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/;

function foldChar(ch) {
  switch (ch) {
    case '\u0622': case '\u0623': case '\u0625': case '\u0671': return '\u0627'; // آأإٱ -> ا
    case '\u0649': return '\u064A'; // ى -> ي
    case '\u0629': return '\u0647'; // ة -> ه
    case '\u0640': return ''; // tatweel -> removed
    default:
      if (ch >= '\u0660' && ch <= '\u0669') return String(ch.charCodeAt(0) - 0x0660); // ٠-٩
      if (ch >= '\u06F0' && ch <= '\u06F9') return String(ch.charCodeAt(0) - 0x06F0); // ۰-۹
      return ch;
  }
}

/** Fold + lowercase + normalize whitespace for indexing/querying. */
function normalizeForIndex(text) {
  if (!text) return '';
  let out = '';
  for (const ch of text) {
    if (AR_DIACRITICS.test(ch)) continue;
    out += foldChar(ch).toLowerCase();
  }
  // Normalize whitespace: replace any sequence of whitespace with single space, trim
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Fold while recording, for each normalised char, the index of the ORIGINAL
 * char it came from — lets us locate a match in normalised space yet slice and
 * highlight the ORIGINAL text (diacritics intact) for the on-screen snippet.
 */
function normalizeWithMap(text) {
  let normalized = '';
  const map = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (AR_DIACRITICS.test(ch)) continue;
    const folded = foldChar(ch).toLowerCase();
    for (let k = 0; k < folded.length; k += 1) { normalized += folded[k]; map.push(i); }
  }
  return { normalized, map };
}

/** Unique folded tokens (>=2 chars) from a string. */
function tokenize(text, max = 100000) {
  const tokens = new Set();
  if (!text) return tokens;
  const normalized = normalizeForIndex(text);
  const re = /[\p{L}\p{N}_]{2,}/gu;
  let m;
  while ((m = re.exec(normalized)) !== null) {
    tokens.add(m[0]);
    if (tokens.size >= max) break;
  }
  return tokens;
}

/**
 * Build a highlighted snippet from a (short) original preview string for the
 * given already-normalised query terms. Match is found in normalised space;
 * the original text is sliced so diacritics survive. Match wrapped in «…».
 */
function buildSnippet(originalText, terms, { before = 90, after = 120 } = {}) {
  if (!originalText) return '';
  const { normalized, map } = normalizeWithMap(originalText);
  let hitNorm = -1;
  let hitTerm = '';
  for (const term of terms) {
    const idx = normalized.indexOf(term);
    if (idx !== -1 && (hitNorm === -1 || idx < hitNorm)) { hitNorm = idx; hitTerm = term; }
  }
  if (hitNorm === -1) {
    // No term in the preview body — just return a leading slice.
    return originalText.slice(0, before + after).replace(/\s+/g, ' ').trim();
  }
  const startOrig = map[hitNorm];
  const endNorm = hitNorm + hitTerm.length;
  const endOrig = endNorm < map.length ? map[endNorm] : originalText.length;
  const winStart = Math.max(0, startOrig - before);
  const winEnd = Math.min(originalText.length, endOrig + after);
  const slice = `${originalText.slice(winStart, startOrig)}«${originalText.slice(startOrig, endOrig)}»${originalText.slice(endOrig, winEnd)}`
    .replace(/\s+/g, ' ').trim();
  return (winStart > 0 ? '… ' : '') + slice + (winEnd < originalText.length ? ' …' : '');
}

/**
 * Mark EVERY occurrence of the (already-folded) query terms across the full
 * original string, wrapping each match in «…» — used to highlight the query
 * inside a file's name/title. Matching is done in folded space so Arabic
 * diacritics/forms and case are ignored, but the ORIGINAL text is returned.
 */
function highlightFull(originalText, terms) {
  if (!originalText || !terms || terms.length === 0) return originalText || '';
  const { normalized, map } = normalizeWithMap(originalText);
  // Collect [start,end) ORIGINAL ranges for every term occurrence.
  const ranges = [];
  for (const term of terms) {
    if (!term) continue;
    let from = 0;
    let idx = normalized.indexOf(term, from);
    while (idx !== -1) {
      const startOrig = map[idx];
      const endNorm = idx + term.length;
      const endOrig = endNorm < map.length ? map[endNorm] : originalText.length;
      ranges.push([startOrig, endOrig]);
      from = endNorm;
      idx = normalized.indexOf(term, from);
    }
  }
  if (ranges.length === 0) return originalText;
  // Merge overlapping ranges, then rebuild with markers.
  ranges.sort((a, b) => a[0] - b[0]);
  const merged = [ranges[0]];
  for (let i = 1; i < ranges.length; i += 1) {
    const last = merged[merged.length - 1];
    if (ranges[i][0] <= last[1]) last[1] = Math.max(last[1], ranges[i][1]);
    else merged.push(ranges[i]);
  }
  let out = '';
  let cursor = 0;
  for (const [s, e] of merged) {
    out += originalText.slice(cursor, s) + '«' + originalText.slice(s, e) + '»';
    cursor = e;
  }
  out += originalText.slice(cursor);
  return out;
}

module.exports = { AR_DIACRITICS, foldChar, normalizeForIndex, normalizeWithMap, tokenize, buildSnippet, highlightFull };