/**
 * ============================================================================
 *  NOOR — CLIENT SETTINGS  ·  src/components/Settings.jsx
 * ============================================================================
 *  Per-deployment configuration: index sources, file types, exclusions,
 *  performance, license, company identity, and interface language (EN/AR).
 *  Persists via window.noor.settings.*.
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { FolderPlus, X, Plus, ShieldCheck, ShieldAlert, Cpu, Building2, Save, RotateCcw, Check, Languages, Copy, Download } from 'lucide-react';
import { useT } from '../i18n';

function GlassCard({ className = '', children }) {
  return <div className={`rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_40px_-12px_rgba(0,0,0,0.6)] ${className}`}>{children}</div>;
}

function Section({ title, subtitle, children }) {
  return (
    <GlassCard className="p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{title}</h2>
      {subtitle && <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </GlassCard>
  );
}

function TagList({ items, emptyLabel, onRemove }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span key={item} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1 text-sm text-zinc-300">
          <span dir="auto" className="max-w-[20rem] truncate font-mono text-xs">{item}</span>
          <button onClick={() => onRemove(item)} className="text-zinc-500 hover:text-rose-400"><X size={13} /></button>
        </span>
      ))}
      {items.length === 0 && <span className="text-sm text-zinc-600">{emptyLabel}</span>}
    </div>
  );
}

export default function Settings() {
  const { t, lang, setLang } = useT();
  const [s, setS] = useState(null);
  const [savedTick, setSavedTick] = useState(false);
  const [hwid, setHwid] = useState('');
  const [verify, setVerify] = useState(null);
  const [extInput, setExtInput] = useState('');
  const [exclInput, setExclInput] = useState('');
  const [projInput, setProjInput] = useState('');
  const [hwidCopied, setHwidCopied] = useState(false);

  const copyHwid = async () => {
    try { await navigator.clipboard.writeText(hwid); setHwidCopied(true); setTimeout(() => setHwidCopied(false), 1400); } catch { /* blocked */ }
  };
  const saveHwid = async () => {
    const label = (s?.company?.seatLabel || '').trim();
    await window.noor.license.saveHwid({ hwid, label });
  };

  useEffect(() => {
    window.noor?.settings.get().then(setS);
    window.noor?.license.hwid().then(({ hwid }) => setHwid(hwid));
  }, []);

  const patch = (next) => setS((prev) => ({ ...prev, ...next }));

  const save = async () => {
    const saved = await window.noor.settings.update(s);
    setS(saved);
    setSavedTick(true);
    setTimeout(() => setSavedTick(false), 1500);
  };
  const resetAll = async () => setS(await window.noor.settings.reset());

  const addRoot = async () => {
    const folder = await window.noor.settings.pickFolder(t('set.addFolder'));
    if (folder && !s.roots.includes(folder)) patch({ roots: [...s.roots, folder] });
  };
  const addExt = () => {
    let e = extInput.trim().toLowerCase();
    if (!e) return;
    if (!e.startsWith('.')) e = '.' + e;
    if (!s.extensions.includes(e)) patch({ extensions: [...s.extensions, e] });
    setExtInput('');
  };
  const addProject = () => {
    const v = projInput.trim();
    if (!v) return;
    const list = s.knownProjects || [];
    if (!list.includes(v)) patch({ knownProjects: [...list, v] });
    setProjInput('');
  };
  const addExcl = () => {
    const v = exclInput.trim();
    if (!v) return;
    if (!s.excludeFolders.includes(v)) patch({ excludeFolders: [...s.excludeFolders, v] });
    setExclInput('');
  };
  const runVerify = async () => setVerify(await window.noor.license.verify({ token: s.licenseToken, hwid }));

  const licenseBadge = useMemo(() => (verify ? { ok: verify.valid, text: verify.reason } : null), [verify]);

  if (!s) return <div className="mx-auto max-w-4xl py-20 text-center text-zinc-500">{t('set.loading')}</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('set.title')}</h1>
          <p className="text-sm text-zinc-500">{t('set.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={resetAll} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-400 hover:text-zinc-200"><RotateCcw size={14} /> {t('set.reset')}</button>
          <button onClick={save} className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-semibold text-black shadow-lg shadow-amber-900/30">
            {savedTick ? <Check size={15} /> : <Save size={15} />} {savedTick ? t('set.saved') : t('set.save')}
          </button>
        </div>
      </div>

      {/* Language */}
      <Section title={t('set.language')} subtitle={t('set.languageHint')}>
        <div className="flex rounded-lg border border-white/10 bg-black/30 p-1 text-sm">
          {[['en', 'English'], ['ar', 'العربية']].map(([code, label]) => (
            <button key={code} onClick={() => setLang(code)} className={`flex items-center gap-1.5 rounded-md px-4 py-1.5 transition ${lang === code ? 'bg-amber-400 font-medium text-black' : 'text-zinc-400 hover:text-zinc-200'}`}>
              <Languages size={14} /> {label}
            </button>
          ))}
        </div>
      </Section>

      {/* License */}
      <Section title={t('set.license')} subtitle={t('set.licenseHint')}>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm">
          <Cpu size={14} className="text-amber-400" />
          <span className="text-zinc-500">{t('set.machineHwid')}</span>
          <code className="font-mono text-amber-200">{hwid}</code>
          <span className="ms-auto flex items-center gap-1.5">
            <button onClick={copyHwid} className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300 hover:border-amber-400/40 hover:text-amber-300">
              {hwidCopied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />} {hwidCopied ? t('set.copied') : t('set.copy')}
            </button>
            <button onClick={saveHwid} className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300 hover:border-amber-400/40 hover:text-amber-300">
              <Download size={12} /> {t('set.saveTxt')}
            </button>
          </span>
        </div>
        <textarea dir="auto" value={s.licenseToken} onChange={(e) => patch({ licenseToken: e.target.value })} placeholder={t('set.pasteToken')} rows={3}
          className="w-full resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
        <div className="mt-3 flex items-center gap-3">
          <button onClick={runVerify} disabled={!s.licenseToken.trim()} className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-zinc-200 hover:border-amber-400/40 disabled:opacity-40">{t('set.verify')}</button>
          {licenseBadge && (
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`flex items-center gap-1.5 text-sm ${licenseBadge.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
              {licenseBadge.ok ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />} {licenseBadge.text}
            </motion.span>
          )}
        </div>
      </Section>

      {/* Index sources */}
      <Section title={t('set.sources')} subtitle={t('set.sourcesHint')}>
        <TagList items={s.roots} emptyLabel={t('set.none')} onRemove={(r) => patch({ roots: s.roots.filter((x) => x !== r) })} />
        <button onClick={addRoot} className="mt-3 flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-sm text-amber-300 hover:bg-amber-400/10"><FolderPlus size={15} /> {t('set.addFolder')}</button>
      </Section>

      {/* Known projects (context analyzer) */}
      <Section title={t('set.projects')} subtitle={t('set.projectsHint')}>
        <TagList items={s.knownProjects || []} emptyLabel={t('set.none')} onRemove={(x) => patch({ knownProjects: (s.knownProjects || []).filter((y) => y !== x) })} />
        <div className="mt-3 flex gap-2">
          <input dir="auto" value={projInput} onChange={(e) => setProjInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addProject()} placeholder="Solara" className="w-48 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-amber-400/50" />
          <button onClick={addProject} className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-200 hover:border-amber-400/40"><Plus size={14} /> {t('set.addProject')}</button>
        </div>
      </Section>

      {/* File types */}
      <Section title={t('set.fileTypes')} subtitle={t('set.fileTypesHint')}>
        <TagList items={s.extensions} emptyLabel={t('set.none')} onRemove={(e) => patch({ extensions: s.extensions.filter((x) => x !== e) })} />
        <div className="mt-3 flex gap-2">
          <input value={extInput} onChange={(e) => setExtInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addExt()} placeholder=".pptx" className="w-32 rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-sm outline-none focus:border-amber-400/50" />
          <button onClick={addExt} className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-200 hover:border-amber-400/40"><Plus size={14} /> {t('set.addType')}</button>
        </div>
      </Section>

      {/* Exclusions */}
      <Section title={t('set.excluded')} subtitle={t('set.excludedHint')}>
        <TagList items={s.excludeFolders} emptyLabel={t('set.none')} onRemove={(x) => patch({ excludeFolders: s.excludeFolders.filter((y) => y !== x) })} />
        <div className="mt-3 flex gap-2">
          <input dir="auto" value={exclInput} onChange={(e) => setExclInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addExcl()} placeholder="folder name" className="w-44 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-amber-400/50" />
          <button onClick={addExcl} className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-zinc-200 hover:border-amber-400/40"><Plus size={14} /> {t('set.add')}</button>
        </div>
      </Section>

      {/* Performance */}
      <Section title={t('set.performance')} subtitle={t('set.performanceHint')}>
        <div className="space-y-4">
          <label className="flex items-center justify-between">
            <span className="text-sm text-zinc-300">{t('set.maxSize')}<span className="block text-xs text-zinc-500">{t('set.maxSizeHint')}</span></span>
            <span className="flex items-center gap-2">
              <input type="number" min="1" value={s.maxFileSizeMB} onChange={(e) => patch({ maxFileSizeMB: Number(e.target.value) })} className="w-20 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-end text-sm tabular-nums outline-none focus:border-amber-400/50" />
              <span className="text-sm text-zinc-500">MB</span>
            </span>
          </label>
          <Toggle label={t('set.indexContents')} hint={t('set.indexContentsHint')} checked={s.indexContents} onChange={(v) => patch({ indexContents: v })} />
          <Toggle label={t('set.rescanLaunch')} hint={t('set.rescanLaunchHint')} checked={s.autoRescanOnLaunch} onChange={(v) => patch({ autoRescanOnLaunch: v })} />
        </div>
      </Section>

      {/* Company */}
      <Section title={t('set.company')} subtitle={t('set.companyHint')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs uppercase tracking-wider text-zinc-500"><Building2 size={12} /> {t('set.companyName')}</label>
            <input dir="auto" value={s.company.name} onChange={(e) => patch({ company: { ...s.company, name: e.target.value } })} placeholder="R2Tech Client Ltd." className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-amber-400/50" />
          </div>
          <div>
            <label className="mb-1 block text-xs uppercase tracking-wider text-zinc-500">{t('set.seatLabel')}</label>
            <input dir="auto" value={s.company.seatLabel} onChange={(e) => patch({ company: { ...s.company, seatLabel: e.target.value } })} placeholder="Reception-PC-01" className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none focus:border-amber-400/50" />
          </div>
        </div>
      </Section>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between">
      <span className="text-sm text-zinc-300">{label}{hint && <span className="block text-xs text-zinc-500">{hint}</span>}</span>
      <button type="button" onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-amber-400' : 'bg-zinc-700'}`} role="switch" aria-checked={checked}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-black transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </label>
  );
}
