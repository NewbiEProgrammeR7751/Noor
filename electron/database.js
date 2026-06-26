/**
 * ============================================================================
 *  NOOR — LOCAL DATABASE  ·  electron/database.js
 * ============================================================================
 *  A persistent local index backed by SQLite (better-sqlite3) with an FTS5
 *  full-text index. This is what makes search instant: queries hit the DB, not
 *  the disk. No file parsing happens at query time.
 *
 *  SCHEMA
 *  ------
 *    files            one row per indexed file (metadata + preview + folded text)
 *    files_fts        FTS5 virtual table over files.normtext (external content)
 *
 *  The FTS table uses external content (content='files') so the folded text is
 *  stored once; triggers keep the FTS index in sync on insert/update/delete.
 *  Tokeniser: unicode61 with remove_diacritics — combined with our own Arabic
 *  folding in normtext, this gives diacritic- and form-insensitive matching.
 * ============================================================================
 */

'use strict';

const Database = require('better-sqlite3');
const { normalizeForIndex } = require('./textnorm');

// Command / stop words stripped from queries so "Gather Solara files" -> "solara".
// Folded to match our normalisation (lowercase + Arabic folding).
const STOPWORDS = new Set(
  [
    // English command + filler words
    'gather', 'get', 'find', 'show', 'give', 'fetch', 'collect', 'bring', 'open', 'search',
    'all', 'any', 'files', 'file', 'documents', 'document', 'docs', 'the', 'and', 'for', 'of',
    'to', 'with', 'my', 'me', 'please', 'list', 'related', 'about',
    // Arabic command + filler words
    'اجمع', 'احضر', 'اعرض', 'ابحث', 'جد', 'افتح', 'كل', 'الملفات', 'ملفات', 'ملف',
    'المستندات', 'مستندات', 'عن', 'حول', 'من', 'الى', 'مع',
  ].map((w) => normalizeForIndex(w))
);

// Bump when the schema changes; mismatched DBs are rebuilt (reindexed) on open.
const SCHEMA_VERSION = 3;

class NoorDatabase {
  constructor(dbPath) {
    this.db = new Database(dbPath);
    // Optimized SQLite pragmas for performance
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('cache_size = -64000'); // ~64MB cache (negative = KB)
    this.db.pragma('temp_store = MEMORY');
    this.db.pragma('mmap_size = 30000000000'); // ~30GB mmap (as large as possible)
    this.db.pragma('locking_mode = NORMAL');
    this._migrate();
    this._createSchema();
    this._prepare();
  }

  // If the on-disk schema is from an older version, drop everything so it gets
  // rebuilt by the next scan (all data is derivable from disk, so this is safe).
  _migrate() {
    const v = this.db.pragma('user_version', { simple: true });
    if (v !== SCHEMA_VERSION) {
      this.db.exec(`
        DROP TRIGGER IF EXISTS files_ai;
        DROP TRIGGER IF EXISTS files_ad;
        DROP TRIGGER IF EXISTS files_au;
        DROP TABLE IF EXISTS files_fts;
        DROP TABLE IF EXISTS files;
      `);
      this.db.pragma(`user_version = ${SCHEMA_VERSION}`);
    }
  }

  _createSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS files (
        id                     INTEGER PRIMARY KEY AUTOINCREMENT,
        path                   TEXT UNIQUE NOT NULL,
        name                   TEXT NOT NULL,
        ext                    TEXT,
        category               TEXT,
        size                   INTEGER,
        mtimeMs                REAL,
        extracted_text_snippet TEXT,    -- original-text excerpt for display
        detected_project_name  TEXT,    -- best project guess from the NLP layer
        confidence_score       INTEGER, -- 0..100
        projects               TEXT,    -- all detected project names, comma-sep
        name_norm              TEXT,    -- folded FILENAME (+ folder words) for search
        body_norm              TEXT     -- folded CONTENT (+ projects) for search
      );

      CREATE INDEX IF NOT EXISTS idx_files_path ON files(path);

      -- Two FTS columns so a query matches the FILENAME *or* the CONTENT.
      CREATE VIRTUAL TABLE IF NOT EXISTS files_fts USING fts5(
        name_norm,
        body_norm,
        content='files',
        content_rowid='id',
        tokenize='unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER IF NOT EXISTS files_ai AFTER INSERT ON files BEGIN
        INSERT INTO files_fts(rowid, name_norm, body_norm) VALUES (new.id, new.name_norm, new.body_norm);
      END;
      CREATE TRIGGER IF NOT EXISTS files_ad AFTER DELETE ON files BEGIN
        INSERT INTO files_fts(files_fts, rowid, name_norm, body_norm) VALUES('delete', old.id, old.name_norm, old.body_norm);
      END;
      CREATE TRIGGER IF NOT EXISTS files_au AFTER UPDATE ON files BEGIN
        INSERT INTO files_fts(files_fts, rowid, name_norm, body_norm) VALUES('delete', old.id, old.name_norm, old.body_norm);
        INSERT INTO files_fts(rowid, name_norm, body_norm) VALUES (new.id, new.name_norm, new.body_norm);
      END;
    `);
  }

  _prepare() {
    this._upsert = this.db.prepare(`
      INSERT INTO files (path, name, ext, category, size, mtimeMs,
        extracted_text_snippet, detected_project_name, confidence_score, projects, name_norm, body_norm)
      VALUES (@path, @name, @ext, @category, @size, @mtimeMs,
        @extracted_text_snippet, @detected_project_name, @confidence_score, @projects, @name_norm, @body_norm)
      ON CONFLICT(path) DO UPDATE SET
        name=@name, ext=@ext, category=@category, size=@size, mtimeMs=@mtimeMs,
        extracted_text_snippet=@extracted_text_snippet, detected_project_name=@detected_project_name,
        confidence_score=@confidence_score, projects=@projects, name_norm=@name_norm, body_norm=@body_norm
    `);
    this._deleteByPath = this.db.prepare('DELETE FROM files WHERE path = ?');
    this._getByPath = this.db.prepare('SELECT size, mtimeMs FROM files WHERE path = ?');
    this._allPaths = this.db.prepare('SELECT path FROM files');
    this._count = this.db.prepare('SELECT COUNT(*) AS n FROM files');
    this._byCategory = this.db.prepare('SELECT category, COUNT(*) AS n FROM files GROUP BY category');
  }

  upsert(record) { this._upsert.run(record); }
  remove(path) { this._deleteByPath.run(path); }
  getMeta(path) { return this._getByPath.get(path); }
  allPaths() { return this._allPaths.all().map((r) => r.path); }

  /** Wrap a batch of upserts in a single transaction (fast bulk indexing). */
  upsertMany(records) {
    const tx = this.db.transaction((rows) => { for (const r of rows) this._upsert.run(r); });
    tx(records);
  }

  stats() {
    const total = this._count.get().n;
    const byCategory = {};
    for (const row of this._byCategory.all()) byCategory[row.category || 'Other'] = row.n;
    return { total, byCategory };
  }

  static toMatchExpr(rawQuery) {
    const all = NoorDatabase.queryTokens(rawQuery);
    if (all.length === 0) return null;
    const meaningful = all.filter((t) => !STOPWORDS.has(t));
    const tokens = meaningful.length ? meaningful : all;
    return tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' ');
  }

  /** Folded, meaningful query tokens (command/stop words removed). */
  static queryTokens(rawQuery) {
    const all = (normalizeForIndex(rawQuery).match(/[\p{L}\p{N}_]{2,}/gu) || []);
    const meaningful = all.filter((t) => !STOPWORDS.has(t));
    return meaningful.length ? meaningful : all;
  }

  /**
   * Instant search. Matches the query against BOTH the filename and the content
   * (FTS5 matches across all columns). bm25's per-column weights rank FILENAME
   * hits above body-only hits. Returns { count, rows, terms }; falls back to
   * LIKE over both columns if MATCH can't parse the expression.
   */
  search(rawQuery, limit = 60) {
    const expr = NoorDatabase.toMatchExpr(rawQuery);
    if (!expr) return { count: 0, rows: [], terms: [] };
    const terms = NoorDatabase.queryTokens(rawQuery);
    const cols = `f.path, f.name, f.ext, f.category, f.size, f.mtimeMs,
                  f.extracted_text_snippet, f.detected_project_name, f.confidence_score, f.projects`;
    try {
      const count = this.db.prepare('SELECT COUNT(*) AS n FROM files_fts WHERE files_fts MATCH ?').get(expr).n;
      const rows = this.db
        .prepare(`
          SELECT ${cols}
          FROM files_fts JOIN files f ON f.id = files_fts.rowid
          WHERE files_fts MATCH ?
          ORDER BY bm25(files_fts, 5.0, 1.0)   -- weight the filename column ~5x
          LIMIT ?
        `)
        .all(expr, limit);
      return { count, rows, terms };
    } catch {
      const like = `%${normalizeForIndex(rawQuery)}%`;
      const where = '(name_norm LIKE ? OR body_norm LIKE ?)';
      const count = this.db.prepare(`SELECT COUNT(*) AS n FROM files WHERE ${where}`).get(like, like).n;
      const rows = this.db
        .prepare(`SELECT ${cols.replace(/f\./g, '')} FROM files WHERE ${where} ORDER BY mtimeMs DESC LIMIT ?`)
        .all(like, like, limit);
      return { count, rows, terms };
    }
  }

  /**
   * ALL paths matching a query (no limit), for the Smart Archiving action.
   * Returns [{ path, category }] so the mover can place each file into the
   * right category sub-folder.
   */
  allMatchingPaths(rawQuery) {
    const expr = NoorDatabase.toMatchExpr(rawQuery);
    if (!expr) return [];
    try {
      return this.db
        .prepare(`
          SELECT f.path, f.category FROM files_fts JOIN files f ON f.id = files_fts.rowid
          WHERE files_fts MATCH ?
        `)
        .all(expr);
    } catch {
      const like = `%${normalizeForIndex(rawQuery)}%`;
      return this.db
        .prepare('SELECT path, category FROM files WHERE (name_norm LIKE ? OR body_norm LIKE ?)')
        .all(like, like);
    }
  }

  close() { try { this.db.close(); } catch { /* ignore */ } }
}

module.exports = { NoorDatabase };