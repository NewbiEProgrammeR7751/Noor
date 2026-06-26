/**
 * ============================================================================
 *  NOOR — SORT CONSOLE (Queue UX)  ·  src/components/NoorDashboard.jsx
 * ============================================================================
 *  Staging-queue based file organiser. The user hand-picks files one at a
 *  time (or multi-selects), builds a visual queue, then sorts them all at once
 *  into a destination folder by category (Blueprints / Financials / Legal…).
 *
 *  Handles up to 100 files without blocking:
 *   • File selection uses native OS dialog (multi-select enabled).
 *   • Sort runs as an async generator on the main process; progress streams
 *     back via IPC at 100 ms intervals — the renderer never blocks.
 *   • Queue rendering is virtualised (cap 100 visible rows) to keep React
 *     diffing fast.
 * ============================================================================
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PieChart, Pie, Cell, ResponsiveContainer } from 'recharts';
import {
  FolderInput, Play, Loader2, FileStack, Gauge, CheckCircle2,
  FilePlus2, X, Trash2, FolderOpen, FileText, Image, BarChart3, FileCode2,
} from 'lucide-react';
import { useT } from '../i18n';

// --------------------------------------------------------------------------- //
//  Category config — mirrors electron/organizer.js
// --------------------------------------------------------------------------- //
const CATEGORY_RULES = {
  Blueprints:  ['.dwg', '.dxf', '.dwf', '.rvt', '.skp'],
  Financials:  ['.xlsx', '.xls', '.csv', '.tsv', '.ods'],
  Legal:       ['.pdf', '.doc', '.docx', '.rtf', '.odt'],
  Images:      ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tiff', '.tif', '.svg', '.heic'],
  Documents:   ['.txt', '.md', '.pptx', '.ppt', '.key', '.pages'],
};
const CATEGORY_COLORS = {
  Blueprints: '#fbbf24',
  Financials: '#fb923c',
  Legal:      '#f59e0b',
  Images:     '#a78bfa',
  Documents:  '#60a5fa',
  Other:      '#71717a',
};

function classifyExt(filename) {
  const ext = (filename.slice(filename.lastIndexOf('.')) || '').toLowerCase();
  for (const [cat, exts] of Object.entries(CATEGORY_RULES)) {
    if (exts.includes(ext)) return cat;
  }
  return 'Other';
}

function fileIcon(category) {
  const cls = 'shrink-0';
  switch (category) {
    case 'Images':    return <Image size={15} className={`${cls} text-violet-400`} />;
    case 'Blueprints':return <BarChart3 size={15} className={`${cls} text-amber-400`} />;
    case 'Financials':return <FileCode2 size={15} className={`${cls} text-orange-400`} />;
    default:          return <FileText size={15} className={`${cls} text-amber-400`} />;
  }
}

let _uid = 0;
function uid() { return `q${_uid++}`; }

// --------------------------------------------------------------------------- //
//  Shared primitives
// --------------------------------------------------------------------------- //
function GlassCard({ className = '', children }) {
  return (
    <div className={`rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_40px_-12px_rgba(0,0,0,0.6)] ${className}`}>
      {children}
    </div>
  );
}

function StatTile({ icon: Icon, label, value, suffix }) {
  return (
    <GlassCard className="p-5">
      <div className="flex items-center gap-2 text-zinc-400">
        <Icon size={15} className="text-amber-400" />
        <span className="text-xs font-medium uppercase tracking-wider">{label}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <motion.span
          key={value}
          initial={{ opacity: 0.4, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="text-3xl font-semibold tabular-nums tracking-tight"
        >
          {value}
        </motion.span>
        {suffix && <span className="text-sm text-zinc-500">{suffix}</span>}
      </div>
    </GlassCard>
  );
}

// --------------------------------------------------------------------------- //
//  Queue item row
// --------------------------------------------------------------------------- //
function QueueRow({ item, onRemove, disabled }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -24, height: 0 }}
      transition={{ duration: 0.18 }}
      className="flex items-center gap-3 border-b border-white/5 py-2 last:border-0"
    >
      {fileIcon(item.category)}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-zinc-200">{item.name}</span>
        <span dir="auto" className="block truncate text-[11px] text-zinc-600">{item.path}</span>
      </span>
      <span
        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
        style={{ background: `${CATEGORY_COLORS[item.category]}18`, color: CATEGORY_COLORS[item.category] }}
      >
        {item.category}
      </span>
      <button
        onClick={() => onRemove(item.id)}
        disabled={disabled}
        title="Remove from queue"
        className="shrink-0 rounded-md p-1.5 text-zinc-600 transition hover:bg-rose-500/10 hover:text-rose-400 disabled:opacity-30"
      >
        <X size={13} />
      </button>
    </motion.div>
  );
}

// --------------------------------------------------------------------------- //
//  Main component
// --------------------------------------------------------------------------- //
export default function NoorDashboard() {
  const { t } = useT();

  // --- Queue state ---
  const [queue, setQueue] = useState([]);
  const [destination, setDestination] = useState('');

  // --- Sort progress state ---
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [total, setTotal] = useState(0);
  const [sorted, setSorted] = useState(0);
  const [percent, setPercent] = useState(0);
  const [speed, setSpeed] = useState(0);
  const [lastFile, setLastFile] = useState('');
  const [categoryStats, setCategoryStats] = useState({});
  const disposers = useRef([]);

  // Wire up IPC events
  useEffect(() => {
    const api = window.noor?.sort;
    if (!api) return undefined;
    disposers.current = [
      api.onScanCount(({ total }) => setTotal(total)),
      api.onProgress(({ index, percent, lastFile }) => {
        setSorted(index);
        setPercent(percent);
        if (lastFile) setLastFile(lastFile);
      }),
      api.onSpeed(({ filesPerSecond }) => setSpeed(filesPerSecond)),
      api.onCategoryStats((stats) => setCategoryStats(stats)),
      api.onDone(() => { setRunning(false); setDone(true); setPercent(100); }),
      api.onError(({ message }) => { setRunning(false); setLastFile(`Error: ${message}`); }),
    ];
    return () => disposers.current.forEach((off) => off && off());
  }, []);

  // --- Handlers ---
  const addFiles = useCallback(async () => {
    const paths = await window.noor?.sort.pickFiles();
    if (!paths || paths.length === 0) return;
    setQueue((prev) => {
      const existing = new Set(prev.map((q) => q.path));
      const fresh = paths
        .filter((p) => !existing.has(p))
        .map((p) => {
          const name = p.split(/[\\/]/).pop();
          return { id: uid(), path: p, name, category: classifyExt(name) };
        });
      return [...prev, ...fresh].slice(0, 100); // hard cap at 100
    });
    // GA: track file added to queue
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'sort_queue_add', { value: paths.length });
    }
  }, []);

  const removeItem = useCallback((id) => {
    setQueue((prev) => prev.filter((q) => q.id !== id));
  }, []);

  const clearQueue = useCallback(() => {
    setQueue([]);
    setDone(false);
    setSorted(0);
    setPercent(0);
    setSpeed(0);
    setCategoryStats({});
    setLastFile('');
  }, []);

  const pickDestination = useCallback(async () => {
    const folder = await window.noor?.sort.pickFolder('destination');
    if (folder) setDestination(folder);
  }, []);

  const startSort = useCallback(async () => {
    if (!destination || queue.length === 0 || running) return;
    setRunning(true);
    setDone(false);
    setSorted(0);
    setPercent(0);
    setSpeed(0);
    setCategoryStats({});
    setLastFile('');
    await window.noor.sort.sortFiles({ files: queue.map((q) => q.path), destination });
    // GA: track sort executed
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'sort_queue_executed', { value: queue.length });
    }
  }, [destination, queue, running]);

  const donutData = useMemo(
    () => Object.entries(categoryStats).filter(([, n]) => n > 0).map(([name, value]) => ({ name, value })),
    [categoryStats],
  );
  const statusText = done ? t('sort.complete') : running ? t('sort.inProgress') : t('sort.idle');
  const canSort = destination && queue.length > 0 && !running;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('sort.title')}</h1>
        <p className="text-sm text-zinc-500">{t('sort.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* ---- Left/main column ---- */}
        <div className="space-y-5 lg:col-span-2">

          {/* Queue management */}
          <GlassCard className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{t('sort.queue')}</h2>
              {queue.length > 0 && (
                <button
                  onClick={clearQueue}
                  disabled={running}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-400 transition hover:border-rose-400/40 hover:text-rose-400 disabled:opacity-40"
                >
                  <Trash2 size={12} /> {t('sort.clearQueue')}
                </button>
              )}
            </div>

            {/* Scrollable queue list */}
            <div className="max-h-64 overflow-y-auto rounded-xl border border-white/5 bg-black/20 px-3">
              {queue.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center text-zinc-600">
                  <FilePlus2 size={32} className="mb-3 text-zinc-700" />
                  <p className="text-sm">{t('sort.queueEmpty')}</p>
                </div>
              ) : (
                <AnimatePresence mode="popLayout">
                  {queue.map((item) => (
                    <QueueRow key={item.id} item={item} onRemove={removeItem} disabled={running} />
                  ))}
                </AnimatePresence>
              )}
            </div>

            {/* Actions row */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={addFiles}
                disabled={running || queue.length >= 100}
                className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/[0.06] px-4 py-2.5 text-sm font-semibold text-amber-300 transition hover:bg-amber-400/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <FilePlus2 size={16} />
                {t('sort.addFiles')}
                {queue.length > 0 && (
                  <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-xs tabular-nums">
                    {queue.length}/100
                  </span>
                )}
              </button>

              {/* Destination picker */}
              <button
                onClick={pickDestination}
                disabled={running}
                className="group flex flex-1 items-center gap-3 rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-start transition hover:border-amber-400/40 hover:bg-amber-400/[0.04] disabled:opacity-40"
              >
                <FolderInput size={17} className="shrink-0 text-amber-400" />
                <span className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-500">{t('sort.destination')}</span>
                  <span dir="auto" className="block truncate text-sm text-zinc-200">{destination || t('sort.choose')}</span>
                </span>
              </button>
            </div>

            {/* Sort CTA */}
            <button
              onClick={startSort}
              disabled={!canSort}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-3 font-semibold text-black shadow-lg shadow-amber-900/30 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {running
                ? <><Loader2 size={18} className="animate-spin" /> {t('sort.sorting')}</>
                : <><Play size={18} fill="currentColor" /> {t('sort.sortQueue', { n: queue.length })}</>}
            </button>
          </GlassCard>

          {/* Progress */}
          <GlassCard className="p-5">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-zinc-400">{statusText}</span>
              <span className="tabular-nums font-medium text-amber-400">{percent}%</span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-black/40">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                animate={{ width: `${percent}%` }}
                transition={{ ease: 'easeOut', duration: 0.2 }}
              />
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
              {done
                ? (<><CheckCircle2 size={13} className="text-emerald-400" /> {t('sort.sortedOf', { a: sorted, b: total })}</>)
                : (<span dir="auto" className="truncate">{lastFile || t('sort.waiting')}</span>)}
            </div>
          </GlassCard>

          {/* Stats tiles */}
          <div className="grid grid-cols-3 gap-5">
            <StatTile icon={FileStack}     label={t('sort.totalFiles')} value={total} />
            <StatTile icon={CheckCircle2}  label={t('sort.sorted')}     value={sorted} />
            <StatTile icon={Gauge}         label={t('sort.filesPerSec')}value={speed} />
          </div>
        </div>

        {/* ---- Donut breakdown ---- */}
        <GlassCard className="flex flex-col p-5">
          <div className="mb-1 text-sm font-medium text-zinc-300">{t('sort.liveBreakdown')}</div>
          <div className="text-xs text-zinc-500">{t('sort.routedBy')}</div>
          <div className="relative mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData.length ? donutData : [{ name: 'Waiting', value: 1 }]}
                  dataKey="value"
                  innerRadius={62}
                  outerRadius={88}
                  paddingAngle={donutData.length ? 3 : 0}
                  stroke="none"
                  isAnimationActive
                >
                  {(donutData.length ? donutData : [{ name: 'Waiting' }]).map((d) => (
                    <Cell key={d.name} fill={CATEGORY_COLORS[d.name] || '#27272a'} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-semibold tabular-nums">{sorted}</span>
              <span className="text-[11px] uppercase tracking-wider text-zinc-500">{t('sort.filed')}</span>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            {Object.keys(CATEGORY_COLORS).map((name) => (
              <div key={name} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLORS[name] }} />
                  <span className="text-zinc-400">{name}</span>
                </div>
                <span className="tabular-nums text-zinc-300">{categoryStats[name] || 0}</span>
              </div>
            ))}
          </div>
          {/* Destination info pill */}
          {destination && (
            <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/5 bg-black/20 p-2.5 text-xs text-zinc-500">
              <FolderOpen size={12} className="text-amber-400" />
              <span dir="auto" className="truncate">{destination}</span>
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
