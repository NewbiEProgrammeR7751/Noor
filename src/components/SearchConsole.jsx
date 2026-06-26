/**
 * ============================================================================
 *  NOOR — SEARCH CONSOLE  ·  src/components/SearchConsole.jsx
 * ============================================================================
 *  The headline experience: type a word you remember from INSIDE a file and
 *  Noor lists every file containing it, with a highlighted preview and
 *  one-click open. Works in English or Arabic; the search itself is diacritic-
 *  and form-insensitive for Arabic (see indexer.js normalisation).
 *
 *  All file-derived text (names, snippets, paths) and the query input use
 *  dir="auto" so Arabic renders RTL and English LTR automatically, regardless
 *  of the chosen UI language.
 * ============================================================================
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, FileText, FolderOpen, ExternalLink, RefreshCw, Loader2, Database, Archive, Check, Package, Lock } from 'lucide-react';

// Compile-time constant injected by Vite define — tree-shaken per build.
const IS_DEMO = __BUILD_TYPE__ === 'demo';
import { useT } from '../i18n';

const CATEGORY_ACCENT = {
  Blueprints: 'text-amber-300 bg-amber-400/10',
  Financials: 'text-orange-300 bg-orange-400/10',
  Legal: 'text-yellow-300 bg-yellow-400/10',
  Other: 'text-zinc-300 bg-zinc-400/10',
};

function GlassCard({ className = '', children }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_40px_-12px_rgba(0,0,0,0.6)] ${className}`}>
      {children}
    </div>
  );
}

function prettyBytes(n) {
  if (!n && n !== 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** Render a snippet, turning «matched term» markers into amber highlights. */
function Snippet({ text }) {
  if (!text) return null;
  const parts = text.split(/«([^»]*)»/g); // odd indices are matched terms
  return (
    <p dir="auto" className="mt-1 text-sm leading-relaxed text-zinc-400">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded bg-amber-400/25 px-0.5 font-medium text-amber-200">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </p>
  );
}

/** Inline version of the highlighter for the file TITLE (uses «» markers). */
function Marked({ text }) {
  if (!text) return null;
  const parts = String(text).split(/«([^»]*)»/g);
  return parts.map((part, i) =>
    i % 2 === 1
      ? <mark key={i} className="rounded bg-amber-400/30 px-0.5 text-amber-100">{part}</mark>
      : <span key={i}>{part}</span>
  );
}

export default function SearchConsole() {
  const { t } = useT();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [count, setCount] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);

  const [stats, setStats] = useState({ total: 0, byCategory: {} });
  const [indexing, setIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState(null);

  // Smart Archiving state
  const [archiving, setArchiving] = useState(false);
  const [archivePct, setArchivePct] = useState(0);
  const [archiveMsg, setArchiveMsg] = useState('');
  const [moveMode, setMoveMode] = useState(false);
  const [showProModal, setShowProModal] = useState(false);

  // Keyword Aggregation state
  const [aggregating, setAggregating] = useState(false);
  const [aggregatePct, setAggregatePct] = useState(0);
  const [aggregateMsg, setAggregateMsg] = useState('');
  const [aggregateKeyword, setAggregateKeyword] = useState('');

  const debounce = useRef(null);
  const disposers = useRef([]);

  useEffect(() => {
    const api = window.noor?.search;
    if (!api) return undefined;
    api.stats().then(setStats);
    api.isIndexing().then(({ indexing }) => setIndexing(indexing));
    disposers.current = [
      api.onProgress((evt) => {
        if (evt.phase === 'count') { setIndexing(true); setIndexProgress({ done: 0, total: evt.total }); }
        else if (evt.phase === 'progress') setIndexProgress({ done: evt.done, total: evt.total, file: evt.file });
        else if (evt.phase === 'done') setIndexProgress(null);
      }),
      api.onReady((s) => { setIndexing(false); setIndexProgress(null); if (s) setStats(s); }),
      api.onUpdated((s) => { if (s) setStats(s); }), // background watcher kept the index live
      api.onError(() => setIndexing(false)),
      api.onArchiveProgress((p) => setArchivePct(p.percent || 0)),
      api.onAggregateProgress((p) => setAggregatePct(p.percent || 0)),
    ];
    return () => disposers.current.forEach((off) => off && off());
  }, []);

  const aggregate = async () => {
    if (!aggregateKeyword.trim() || aggregating) return;
    setAggregating(true);
    setAggregatePct(0);
    setAggregateMsg('');
    const res = await window.noor.search.aggregateKeyword(aggregateKeyword);
    setAggregating(false);
    if (!res?.ok) {
      setAggregateMsg(res?.reason || 'Aggregation failed.');
      return;
    }
    setAggregateMsg(`Copied ${res.done} file(s) to "${aggregateKeyword}_Files" on desktop.`);
  };

  const archive = async () => {
    if (!query.trim() || archiving) return;
    setArchiving(true); setArchivePct(0); setArchiveMsg('');
    const res = await window.noor.search.archive(query, moveMode ? 'move' : 'copy');
    setArchiving(false);
    if (res?.canceled) { setArchiveMsg(''); return; }
    if (!res?.ok) { setArchiveMsg(res?.reason || 'Archive failed.'); return; }
    setArchiveMsg(t('search.archived', { n: res.done }));
    if (moveMode) { setResults([]); setCount(0); setSearched(false); } // moved files no longer match
  };

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (!query.trim()) { setResults([]); setSearched(false); return undefined; }
    setSearching(true);
    debounce.current = setTimeout(async () => {
      const { results, count } = await window.noor.search.query(query, 60);
      setResults(results);
      setCount(count || (results ? results.length : 0));
      setSearching(false);
      setSearched(true);
    }, 180);
    return () => clearTimeout(debounce.current);
  }, [query]);

  const rescan = async () => {
    setIndexing(true);
    await window.noor.search.rescan();
    setStats(await window.noor.search.stats());
  };

  const open = (path) => window.noor.search.openFile(path);
  const reveal = (path) => window.noor.search.revealFile(path);

  const indexPercent = indexProgress && indexProgress.total ? Math.round((indexProgress.done / indexProgress.total) * 100) : 0;
  const categoryChips = useMemo(() => Object.entries(stats.byCategory || {}), [stats]);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('search.title')}</h1>
        <p className="text-sm text-zinc-500">{t('search.subtitle')}</p>
      </div>

      {/* Search bar */}
      <GlassCard className="p-2">
        <div className="flex items-center gap-3 px-3">
          {searching ? <Loader2 size={20} className="animate-spin text-amber-400" /> : <Search size={20} className="text-amber-400" />}
          <input
            autoFocus
            dir="auto"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search.placeholder')}
            className="w-full bg-transparent py-3 text-lg text-zinc-100 outline-none placeholder:text-zinc-600"
          />
          {query && (
            <button onClick={() => setQuery('')} className="text-sm text-zinc-500 hover:text-zinc-300">{t('search.clear')}</button>
          )}
        </div>
      </GlassCard>

      {/* Index status */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2 text-zinc-500">
          <Database size={14} className="text-amber-400" />
          {indexing ? (
            <span className="flex items-center gap-2">
              {t('search.indexing')} {indexProgress ? `${indexProgress.done}/${indexProgress.total}` : ''}
              {indexProgress?.file && <span dir="auto" className="max-w-[16rem] truncate text-zinc-600">{indexProgress.file}</span>}
            </span>
          ) : (
            <span><span className="tabular-nums text-zinc-300">{stats.total.toLocaleString()}</span> {t('search.filesIndexed')}</span>
          )}
          {categoryChips.length > 0 && !indexing && (
            <span className="ms-1 flex gap-1">
              {categoryChips.map(([cat, n]) => (
                <span key={cat} className={`rounded-full px-2 py-0.5 text-xs ${CATEGORY_ACCENT[cat] || CATEGORY_ACCENT.Other}`}>{cat} {n}</span>
              ))}
            </span>
          )}
        </div>
        <button onClick={rescan} disabled={indexing} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300 disabled:opacity-50">
          <RefreshCw size={13} className={indexing ? 'animate-spin' : ''} /> {t('search.rescan')}
        </button>
      </div>

      <AnimatePresence>
        {indexing && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2 h-1 w-full overflow-hidden rounded-full bg-black/40">
            <motion.div className="h-full bg-gradient-to-r from-amber-400 to-orange-500" animate={{ width: `${indexPercent}%` }} transition={{ ease: 'linear', duration: 0.2 }} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Instant match count + Smart Archiving action */}
      {searched && count > 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-zinc-400">
            {t('search.found', { n: count.toLocaleString() })}
            {count > results.length && <span className="text-zinc-600"> · {t('search.showingTop', { n: results.length })}</span>}
          </span>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-zinc-500">
              <input type="checkbox" checked={moveMode} onChange={(e) => setMoveMode(e.target.checked)} className="accent-amber-400" />
              {t('search.moveInstead')}
            </label>
            {IS_DEMO ? (
              <button
                onClick={() => setShowProModal(true)}
                className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-semibold text-black shadow-lg shadow-amber-900/30 transition"
              >
                <Lock size={15} />
                {t('search.archiveResults', { n: count.toLocaleString() })}
              </button>
            ) : (
              <button
                onClick={archive}
                disabled={archiving}
                className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-semibold text-black shadow-lg shadow-amber-900/30 transition disabled:opacity-50"
              >
                {archiving ? <Loader2 size={15} className="animate-spin" /> : archiveMsg ? <Check size={15} /> : <Archive size={15} />}
                {archiving ? `${archivePct}%` : archiveMsg || t('search.archiveResults', { n: count.toLocaleString() })}
              </button>
            )}

            {/* Pro upgrade modal — shown when demo user clicks the Smart Archive button */}
            {showProModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setShowProModal(false)}>
                <div className="mx-4 w-full max-w-sm rounded-2xl border border-amber-400/20 bg-[#0e0e12] p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <div className="mb-4 flex justify-center">
                    <div className="grid h-12 w-12 place-items-center rounded-2xl bg-amber-400/10 ring-1 ring-amber-400/30">
                      <Lock size={22} className="text-amber-400" />
                    </div>
                  </div>
                  <h3 className="mb-2 text-center text-lg font-semibold text-zinc-100">Noor Pro Feature</h3>
                  <p className="text-center text-sm leading-relaxed text-zinc-400">
                    Automated Smart Archiving is exclusively available in Noor Pro. Upgrade to unlock bulk automated routing.
                  </p>
                  <button
                    onClick={() => setShowProModal(false)}
                    className="mt-5 w-full rounded-lg border border-white/10 bg-white/5 py-2 text-sm text-zinc-300 transition hover:bg-white/10"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* Keyword Aggregation Section */}
      <GlassCard className="mt-6 p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <Package size={16} className="text-amber-400" />
          Keyword Aggregation
        </h3>
        <p className="mb-3 text-xs text-zinc-500">
          Enter a keyword to search all indexed files and copy matches to a "{aggregateKeyword || 'keyword'}_Files" folder on your desktop.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            dir="auto"
            value={aggregateKeyword}
            onChange={(e) => setAggregateKeyword(e.target.value)}
            placeholder="e.g., Solara"
            className="flex-1 min-w-[150px] rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50"
          />
          <button
            onClick={aggregate}
            disabled={aggregating || !aggregateKeyword.trim()}
            className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-sm font-semibold text-black shadow-lg shadow-emerald-900/30 transition disabled:opacity-50"
          >
            {aggregating ? <Loader2 size={15} className="animate-spin" /> : aggregateMsg ? <Check size={15} /> : <Package size={15} />}
            {aggregating ? `${aggregatePct}%` : aggregateMsg || 'Aggregate'}
          </button>
        </div>
        {aggregateMsg && (
          <p className={`mt-2 text-xs ${aggregateMsg.includes('failed') ? 'text-red-400' : 'text-emerald-400'}`}>
            {aggregateMsg}
          </p>
        )}
      </GlassCard>

      {/* Results */}
      <div className="mt-3 space-y-2.5">
        {searched && results.length === 0 && !searching && (
          <GlassCard className="p-8 text-center text-zinc-500">
            {t('search.noResults')} <span dir="auto" className="text-zinc-300">“{query}”</span>. {t('search.tryAnother')}
          </GlassCard>
        )}

        {results.map((r, i) => (
          <motion.div key={r.path} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.015, 0.2) }}>
            <GlassCard className="group p-4 transition-colors hover:border-amber-400/30">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText size={15} className="shrink-0 text-amber-400" />
                    <button dir="auto" onClick={() => open(r.path)} className="truncate text-start font-medium text-zinc-100 hover:text-amber-300" title={r.path}><Marked text={r.nameHighlighted || r.name} /></button>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${CATEGORY_ACCENT[r.category] || CATEGORY_ACCENT.Other}`}>{r.category}</span>
                    {r.project && (
                      <span dir="auto" className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-medium text-amber-300" title="Detected project">{r.project}</span>
                    )}
                    {typeof r.confidence === 'number' && r.confidence > 0 && (
                      <span className="text-[11px] text-zinc-600" title="Confidence score">{r.confidence}%</span>
                    )}
                  </div>
                  <Snippet text={r.snippet} />
                  <p dir="auto" className="mt-1.5 truncate text-xs text-zinc-600" title={r.path}>{r.path}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="hidden text-xs text-zinc-600 sm:block">{prettyBytes(r.size)}</span>
                  <button onClick={() => open(r.path)} title={t('search.openFile')} className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300"><ExternalLink size={15} /></button>
                  <button onClick={() => reveal(r.path)} title={t('search.showInFolder')} className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300"><FolderOpen size={15} /></button>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        ))}
      </div>
    </div>
  );
}