/**
 * ============================================================================
 *  NOOR — ABOUT / PROJECT DETAILS  ·  src/components/NoorAbout.jsx
 * ============================================================================
 *  Full-screen overlay triggered by clicking the "N" logo in the header.
 *  Shows the Noor system architecture, feature highlights via an image
 *  carousel, and performance details. Smooth Framer Motion transitions.
 *
 *  GA events:
 *    noor_about_opened     — when the panel first opens
 *    noor_about_slide      — on carousel navigation (slide_index param)
 * ============================================================================
 */

import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, ChevronLeft, ChevronRight,
  Search, FolderTree, Shield, Zap, Cpu,
  FileText, Database, Eye, Layers, ArrowRight,
  BrainCircuit, ScanLine, FolderOpen,
} from 'lucide-react';

// --------------------------------------------------------------------------- //
//  Architecture SVG diagram
// --------------------------------------------------------------------------- //
function ArchDiagram() {
  const nodes = [
    { id: 'src', label: 'File Sources', sub: 'PDF · DOCX · Images · CAD', icon: FolderOpen,  color: '#fbbf24', x: 40 },
    { id: 'ocr', label: 'OCR Engine',   sub: 'Tesseract · 3-page sampling', icon: ScanLine,    color: '#fb923c', x: 220 },
    { id: 'nlp', label: 'NLP Layer',    sub: 'Project detection · FTS',     icon: BrainCircuit,color: '#a78bfa', x: 400 },
    { id: 'db',  label: 'SQLite FTS5',  sub: 'Instant offline index',       icon: Database,    color: '#60a5fa', x: 580 },
    { id: 'ui',  label: 'Search UI',    sub: '< 10ms query response',       icon: Search,      color: '#34d399', x: 760 },
  ];

  return (
    <div className="overflow-x-auto py-4">
      <svg viewBox="0 0 900 130" className="w-full min-w-[600px]" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* Connector lines */}
        {[0,1,2,3].map((i) => (
          <line
            key={i}
            x1={nodes[i].x + 80} y1={65}
            x2={nodes[i+1].x}     y2={65}
            stroke="#ffffff14" strokeWidth="2"
            strokeDasharray="6 4"
          />
        ))}
        {/* Arrow heads */}
        {[0,1,2,3].map((i) => (
          <polygon
            key={`a${i}`}
            points={`${nodes[i+1].x},65 ${nodes[i+1].x-10},60 ${nodes[i+1].x-10},70`}
            fill="#ffffff20"
          />
        ))}
        {/* Node boxes */}
        {nodes.map((n) => {
          const Icon = n.icon;
          return (
            <g key={n.id}>
              <rect x={n.x} y={24} width={80} height={82} rx={10} fill={`${n.color}14`} stroke={`${n.color}40`} strokeWidth={1.5} />
              <foreignObject x={n.x} y={24} width={80} height={82}>
                <div xmlns="http://www.w3.org/1999/xhtml" style={{ display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:'82px',padding:'8px',boxSizing:'border-box' }}>
                  <div style={{ color: n.color, marginBottom: 4 }}>
                    <Icon size={20} />
                  </div>
                  <div style={{ color:'#e4e4e7',fontSize:'10px',fontWeight:600,textAlign:'center',lineHeight:1.2,marginBottom:2 }}>{n.label}</div>
                  <div style={{ color:'#71717a',fontSize:'9px',textAlign:'center',lineHeight:1.2 }}>{n.sub}</div>
                </div>
              </foreignObject>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// --------------------------------------------------------------------------- //
//  Carousel slides
// --------------------------------------------------------------------------- //
const SLIDES = [
  {
    title: 'System Architecture',
    subtitle: 'Zero-cloud, fully offline pipeline',
    content: <ArchDiagram />,
    description:
      'Noor processes every file locally — no data ever leaves the machine. The pipeline runs OCR and NLP classification in a dedicated worker thread, keeping the UI fluid at all times.',
    color: '#fbbf24',
    icon: Layers,
  },
  {
    title: 'Smart OCR Sampling',
    subtitle: '3-page extraction · Near-instantaneous',
    content: (
      <div className="flex items-center justify-center gap-8 py-6">
        {[1, 2, 3].map((n) => (
          <div key={n} className="flex flex-col items-center gap-2">
            <div className="relative flex h-24 w-16 flex-col gap-1 rounded-md border border-white/10 bg-black/40 p-2">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className={`h-1.5 rounded-full ${i < 4 ? 'bg-amber-400/60' : 'bg-zinc-700'}`} style={{ width: `${70 + Math.random() * 30}%` }} />
              ))}
              <span className="absolute bottom-1.5 right-1.5 text-[9px] font-bold text-amber-400">P{n}</span>
            </div>
            <span className="text-[11px] text-zinc-400">Page {n}</span>
          </div>
        ))}
        <div className="flex flex-col items-center gap-2">
          <div className="flex h-24 w-16 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900/60">
            <span className="text-2xl text-zinc-700">…</span>
          </div>
          <span className="text-[11px] text-zinc-600">Skipped</span>
        </div>
      </div>
    ),
    description:
      'The OCR engine reads only the first 3 pages of any document. This reduces RAM usage by up to 97% on large scanned PDFs while capturing all classification-relevant context.',
    color: '#fb923c',
    icon: ScanLine,
  },
  {
    title: 'File Classification',
    subtitle: 'Rule-based + NLP project detection',
    content: (
      <div className="grid grid-cols-3 gap-3 py-4">
        {[
          { cat: 'Blueprints', exts: '.dwg .dxf .rvt', color: '#fbbf24' },
          { cat: 'Financials', exts: '.xlsx .csv .ods', color: '#fb923c' },
          { cat: 'Legal',      exts: '.pdf .docx .odt', color: '#f59e0b' },
          { cat: 'Images',     exts: '.png .jpg .heic', color: '#a78bfa' },
          { cat: 'Documents',  exts: '.txt .md .pptx', color: '#60a5fa' },
          { cat: 'Other',      exts: 'everything else', color: '#71717a' },
        ].map(({ cat, exts, color }) => (
          <div key={cat} className="flex flex-col gap-1.5 rounded-xl border border-white/5 bg-black/30 p-3">
            <span className="text-xs font-semibold" style={{ color }}>{cat}</span>
            <span className="font-mono text-[10px] text-zinc-600">{exts}</span>
          </div>
        ))}
      </div>
    ),
    description:
      'Every file is classified by extension in < 1 ms. The NLP layer then scans folder structure and document text to attach a project name (e.g. "Solara"), making the file findable by project even when the name doesn\'t match.',
    color: '#a78bfa',
    icon: FolderTree,
  },
  {
    title: 'Enterprise Performance',
    subtitle: 'Designed for 10,000+ file archives',
    content: (
      <div className="space-y-3 py-3">
        {[
          { label: 'Index query latency',   value: '< 10 ms',  pct: 98 },
          { label: 'Files sorted / second', value: '60 – 120', pct: 82 },
          { label: 'OCR throughput (img)',   value: '~2 s/file',pct: 65 },
          { label: 'SQLite FTS5 accuracy',   value: '99.9 %',  pct: 99 },
        ].map(({ label, value, pct }) => (
          <div key={label}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-zinc-400">{label}</span>
              <span className="font-semibold text-amber-300">{value}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/40">
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.8, ease: 'easeOut' }}
              />
            </div>
          </div>
        ))}
      </div>
    ),
    description:
      'Powered by SQLite FTS5 for sub-10 ms search across 10,000+ indexed files. Sort runs as an async generator — the UI stays responsive even when processing 100 files in a single queue run.',
    color: '#34d399',
    icon: Zap,
  },
];

// --------------------------------------------------------------------------- //
//  Carousel navigator
// --------------------------------------------------------------------------- //
function Carousel({ onSlideChange }) {
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);

  const go = (next) => {
    setDir(next > index ? 1 : -1);
    setIndex(next);
    onSlideChange?.(next);
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'noor_about_slide', { slide_index: next });
    }
  };
  const prev = () => go((index - 1 + SLIDES.length) % SLIDES.length);
  const next = () => go((index + 1) % SLIDES.length);

  const slide = SLIDES[index];
  const Icon = slide.icon;

  const variants = {
    enter: (d) => ({ opacity: 0, x: d * 40 }),
    center: { opacity: 1, x: 0 },
    exit: (d) => ({ opacity: 0, x: d * -40 }),
  };

  return (
    <div className="flex flex-col">
      {/* Slide header */}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: `${slide.color}18` }}>
          <Icon size={20} style={{ color: slide.color }} />
        </div>
        <div>
          <h3 className="font-semibold text-zinc-100">{slide.title}</h3>
          <p className="text-xs text-zinc-500">{slide.subtitle}</p>
        </div>
      </div>

      {/* Slide content */}
      <div className="relative min-h-[200px] overflow-hidden rounded-2xl border border-white/5 bg-black/30 px-4">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div
            key={index}
            custom={dir}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          >
            {slide.content}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Description */}
      <p className="mt-4 text-sm leading-relaxed text-zinc-400">{slide.description}</p>

      {/* Dots + arrows */}
      <div className="mt-5 flex items-center justify-between">
        <button onClick={prev} className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300">
          <ChevronLeft size={16} />
        </button>
        <div className="flex gap-2">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              onClick={() => go(i)}
              className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-amber-400' : 'w-2 bg-zinc-700 hover:bg-zinc-500'}`}
            />
          ))}
        </div>
        <button onClick={next} className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- //
//  Main export — full-screen overlay
// --------------------------------------------------------------------------- //
export default function NoorAbout({ onClose }) {
  // Fire GA event on mount
  useEffect(() => {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'noor_about_opened', { engagement_type: 'manifesto_card' });
    }
  }, []);

  // Escape key closes the panel
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const features = [
    { icon: Eye,    title: 'Content Search',  desc: 'Find files by words inside them — not just the filename.' },
    { icon: FolderTree, title: 'Smart Sort',  desc: 'Queue-based file organiser classifies by type and project.' },
    { icon: Cpu,    title: 'Offline OCR',     desc: 'Tesseract engine runs entirely on-device — zero cloud.' },
    { icon: Shield, title: 'RSA Licensing',   desc: 'Hardware-bound keys, signed offline with your private key.' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 32, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.97 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative mx-auto my-8 max-w-4xl rounded-3xl border border-white/10 bg-[#0d0d13] p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient glow */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-amber-600/10 blur-[100px]" />
          <div className="absolute bottom-0 right-0 h-72 w-72 rounded-full bg-orange-700/8 blur-[80px]" />
        </div>

        {/* Close */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 transition hover:border-white/20 hover:text-zinc-200"
        >
          <X size={18} />
        </button>

        {/* Hero */}
        <div className="relative mb-8 flex items-center gap-5">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 shadow-lg shadow-amber-900/40 text-2xl font-bold text-black">
            N
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Noor</h1>
            <p className="text-sm text-zinc-500">R² Tech · Offline AI File Processing Suite · v1.3.0</p>
          </div>
          <div className="ms-auto hidden rounded-full border border-amber-400/30 bg-amber-400/[0.06] px-4 py-1.5 text-xs font-semibold text-amber-300 sm:block">
            100% Offline · Zero Cloud
          </div>
        </div>

        <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-5">
          {/* Left: feature cards */}
          <div className="space-y-5 lg:col-span-2">
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-500">Core Capabilities</h2>
              <div className="space-y-3">
                {features.map(({ icon: Icon, title, desc }) => (
                  <div key={title} className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-3">
                    <Icon size={16} className="mt-0.5 shrink-0 text-amber-400" />
                    <div>
                      <div className="text-sm font-medium text-zinc-200">{title}</div>
                      <div className="text-xs text-zinc-500">{desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tech stack */}
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-500">Tech Stack</h2>
              <div className="flex flex-wrap gap-2">
                {['Electron 31', 'React 18', 'Vite', 'Tailwind 3', 'SQLite FTS5', 'Tesseract.js', 'pdfjs-dist', 'Framer Motion'].map((t) => (
                  <span key={t} className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-xs text-zinc-400">{t}</span>
                ))}
              </div>
            </div>
          </div>

          {/* Right: carousel */}
          <div className="lg:col-span-3">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-500">Architecture & Performance</h2>
            <Carousel />
          </div>
        </div>

        {/* Footer CTA */}
        <div className="relative mt-8 flex items-center justify-between border-t border-white/5 pt-5">
          <p className="text-xs text-zinc-600">
            Built by R² Tech · Enterprise offline document intelligence
          </p>
          <button
            onClick={onClose}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-semibold text-black shadow-lg shadow-amber-900/20"
          >
            Start Using Noor <ArrowRight size={15} />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
