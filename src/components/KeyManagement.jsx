/**
 * ============================================================================
 *  NOOR — ADMIN LICENSING  ·  src/components/KeyManagement.jsx
 * ============================================================================
 *  Visual keygen: issue, inspect, and a license ledger. Signing happens in the
 *  main process; this view never sees the private key. Localised (EN/AR).
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { KeyRound, Search, Copy, Check, Cpu, CalendarClock, Trash2, ShieldCheck, ShieldAlert, RefreshCw, User, Users, Upload, Download, Loader2, FileEdit, Save } from 'lucide-react';
import { useT } from '../i18n';
import RichTextEditor from './RichTextEditor';

function GlassCard({ className = '', children }) {
  return <div className={`rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_8px_40px_-12px_rgba(0,0,0,0.6)] ${className}`}>{children}</div>;
}

function truncateToken(token) {
  if (!token || token.length <= 22) return token;
  return `${token.slice(0, 10)}…${token.slice(-6)}`;
}

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* blocked */ }
  };
  return (
    <button onClick={copy} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300 transition hover:border-amber-400/40 hover:text-amber-300">
      {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />} {copied ? '✓' : label}
    </button>
  );
}

function StatusPill({ status, label }) {
  const map = {
    Active: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    Expired: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
    Forged: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    Unknown: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  };
  return <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${map[status] || map.Unknown}`}>{label || status}</span>;
}

export default function KeyManagement() {
  const { t } = useT();
  const [hwid, setHwid] = useState('');
  const [clientName, setClientName] = useState('');
  const [expiryMode, setExpiryMode] = useState('days');
  const [days, setDays] = useState(365);
  const [date, setDate] = useState('');
  const [issued, setIssued] = useState(null);
  const [issueError, setIssueError] = useState('');
  const [inspectToken, setInspectToken] = useState('');
  const [inspectResult, setInspectResult] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [loadingLedger, setLoadingLedger] = useState(false);

  // R² Tech content template state
  const [templateContent, setTemplateContent] = useState('');
  const [templateSaved, setTemplateSaved] = useState(false);

  const saveTemplate = async () => {
    await window.noor?.settings.update({ r2techTemplate: templateContent });
    setTemplateSaved(true);
    setTimeout(() => setTemplateSaved(false), 1500);
  };

  // Load saved template on mount
  useEffect(() => {
    window.noor?.settings.get().then((s) => {
      if (s?.r2techTemplate) setTemplateContent(s.r2techTemplate);
    });
  }, []);

  // Individual vs Company(bulk) issuance.
  const [licenseType, setLicenseType] = useState('pro'); // 'demo' | 'pro'

  const [mode, setMode] = useState('single'); // 'single' | 'batch'
  const [company, setCompany] = useState('');
  const [rawRows, setRawRows] = useState(''); // textarea: "HWID, label" per line
  const [batchResults, setBatchResults] = useState(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchNote, setBatchNote] = useState('');

  const refreshLedger = async () => {
    if (!window.noor?.license) return;
    setLoadingLedger(true);
    setLedger(await window.noor.license.list());
    setLoadingLedger(false);
  };
  useEffect(() => { refreshLedger(); }, []);

  const useThisMachine = async () => { const { hwid } = await window.noor.license.hwid(); setHwid(hwid); };

  const issue = async () => {
    setIssueError(''); setIssued(null);
    const input = { hwid, clientName, type: licenseType };
    if (expiryMode === 'days') input.days = Number(days);
    else if (expiryMode === 'date') input.expiry = date;
    else input.lifetime = true;
    const res = await window.noor.license.issue(input);
    if (!res.ok) { setIssueError(res.reason); return; }
    setIssued({ token: res.token, pretty: res.pretty });
    refreshLedger();
  };

  // Parse the textarea into [{hwid,label}] rows (HWID first column, optional label).
  const parsedRows = useMemo(() => {
    const out = [];
    for (const raw of rawRows.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const cols = line.split(/[,\t;]/).map((c) => c.trim());
      if (cols[0]) out.push({ hwid: cols[0], label: cols[1] || '' });
    }
    return out;
  }, [rawRows]);

  const importCsv = async () => {
    const res = await window.noor.license.importHwids();
    if (res?.ok) {
      setRawRows(res.rows.map((r) => (r.label ? `${r.hwid}, ${r.label}` : r.hwid)).join('\n'));
      setBatchNote(t('lic.machinesParsed', { n: res.count }));
    }
  };

  const issueBatch = async () => {
    if (parsedRows.length === 0) return;
    setBatchBusy(true); setBatchResults(null); setBatchNote('');
    const input = { company, rows: parsedRows, type: licenseType };
    if (expiryMode === 'days') input.days = Number(days);
    else if (expiryMode === 'date') input.expiry = date;
    else input.lifetime = true;
    const res = await window.noor.license.issueBatch(input);
    setBatchBusy(false);
    if (!res.ok) { setBatchNote(res.reason); return; }
    setBatchResults(res.results);
    setBatchNote(t('lic.batchIssued', { n: res.count }));
    refreshLedger();
  };

  const exportCsv = async () => {
    if (!batchResults) return;
    const res = await window.noor.license.exportCsv({ rows: batchResults, company });
    if (res?.ok) setBatchNote(t('lic.csvSaved', { n: res.count }));
  };

  const inspect = async () => {
    if (!inspectToken.trim()) return;
    setInspectResult(await window.noor.license.inspect(inspectToken.trim()));
  };
  const remove = async (id) => { await window.noor.license.remove(id); refreshLedger(); };

  const canIssue = hwid.trim() && (expiryMode !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(date));
  const validityOk = expiryMode !== 'date' || /^\d{4}-\d{2}-\d{2}$/.test(date);
  const summary = useMemo(() => {
    const active = ledger.filter((r) => r.status === 'Active').length;
    return { total: ledger.length, active, expired: ledger.length - active };
  }, [ledger]);
  const statusLabel = (st) => (st === 'Active' ? t('lic.statusActive') : st === 'Expired' ? t('lic.statusExpired') : st);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('lic.title')}</h1>
        <p className="text-sm text-zinc-500">{t('lic.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Issue */}
        <GlassCard className="p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2"><KeyRound size={16} className="text-amber-400" /><h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{t('lic.issue')}</h2></div>
            {/* Individual vs Company(bulk) */}
            <div className="flex rounded-lg border border-white/10 bg-black/30 p-1 text-xs">
              {[['single', User, t('lic.modeSingle')], ['batch', Users, t('lic.modeBatch')]].map(([m, Icon, lbl]) => (
                <button key={m} onClick={() => setMode(m)} className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${mode === m ? 'bg-amber-400 font-medium text-black' : 'text-zinc-400 hover:text-zinc-200'}`}>
                  <Icon size={13} /> {lbl}
                </button>
              ))}
            </div>
          </div>

          {mode === 'single' && (<>
          <label className="mb-1 block text-xs uppercase tracking-wider text-zinc-500">{t('lic.hwid')}</label>
          <div className="flex gap-2">
            <input value={hwid} onChange={(e) => setHwid(e.target.value)} placeholder="1F3B-9A0C-7D21-EE45" className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm font-mono text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
            <button onClick={useThisMachine} className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 text-xs text-zinc-300 hover:border-amber-400/40 hover:text-amber-300"><Cpu size={13} /> {t('lic.thisPC')}</button>
          </div>
          <label className="mb-1 mt-4 block text-xs uppercase tracking-wider text-zinc-500">{t('lic.clientName')}</label>
          <input dir="auto" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Acme Construction Ltd." className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
          </>)}

          {mode === 'batch' && (<>
          <label className="mb-1 block text-xs uppercase tracking-wider text-zinc-500">{t('lic.company')}</label>
          <input dir="auto" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme Construction Ltd." className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
          <div className="mb-1 mt-4 flex items-center justify-between">
            <label className="block text-xs uppercase tracking-wider text-zinc-500">{t('lic.hwidList')}</label>
            <button onClick={importCsv} className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-300 hover:border-amber-400/40 hover:text-amber-300"><Upload size={12} /> {t('lic.importCsv')}</button>
          </div>
          <textarea dir="ltr" value={rawRows} onChange={(e) => setRawRows(e.target.value)} placeholder={`1F3B9A0C7D21EE45, Reception-PC\n9D22A1B4C5E6F708, Eng-04`} rows={5} className="w-full resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
          <p className="mt-1 text-xs text-zinc-500">{t('lic.hwidListHint')} · <span className="text-amber-300">{t('lic.machinesParsed', { n: parsedRows.length })}</span></p>
          </>)}

          <label className="mb-1 mt-4 block text-xs uppercase tracking-wider text-zinc-500">License Type</label>
          <div className="flex rounded-lg border border-white/10 bg-black/30 p-1 text-xs">
            {[['pro', 'Pro — Full Access'], ['demo', 'Demo — Limited (5-file sort, no archiving)']].map(([t_, lbl]) => (
              <button
                key={t_}
                onClick={() => setLicenseType(t_)}
                className={`flex-1 rounded-md px-3 py-1.5 text-left transition ${licenseType === t_ ? 'bg-amber-400 font-medium text-black' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <label className="mb-1 mt-4 block text-xs uppercase tracking-wider text-zinc-500">{t('lic.validity')}</label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-white/10 bg-black/30 p-1 text-xs">
              {[['days', t('lic.days')], ['date', t('lic.date')], ['lifetime', t('lic.lifetime')]].map(([m, lbl]) => (
                <button key={m} onClick={() => setExpiryMode(m)} className={`rounded-md px-3 py-1.5 transition ${expiryMode === m ? 'bg-amber-400 font-medium text-black' : 'text-zinc-400 hover:text-zinc-200'}`}>{lbl}</button>
              ))}
            </div>
            {expiryMode === 'days' && <input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} className="w-24 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm tabular-nums outline-none focus:border-amber-400/50" />}
            {expiryMode === 'date' && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm outline-none [color-scheme:dark] focus:border-amber-400/50" />}
            {expiryMode === 'lifetime' && <span className="flex items-center gap-1 text-xs text-zinc-500"><CalendarClock size={13} /> {t('lic.neverExpires')}</span>}
          </div>

          {mode === 'single' ? (
            <button onClick={issue} disabled={!canIssue} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 font-semibold text-black shadow-lg shadow-amber-900/30 transition disabled:cursor-not-allowed disabled:opacity-40"><KeyRound size={16} /> {t('lic.signIssue')}</button>
          ) : (
            <button onClick={issueBatch} disabled={parsedRows.length === 0 || !validityOk || batchBusy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 font-semibold text-black shadow-lg shadow-amber-900/30 transition disabled:cursor-not-allowed disabled:opacity-40">
              {batchBusy ? <Loader2 size={16} className="animate-spin" /> : <Users size={16} />} {batchBusy ? t('lic.issuing') : t('lic.issueN', { n: parsedRows.length })}
            </button>
          )}
          {issueError && mode === 'single' && <p className="mt-3 text-sm text-rose-400">{issueError}</p>}
          {batchNote && mode === 'batch' && <p className="mt-3 text-sm text-amber-300">{batchNote}</p>}

          <AnimatePresence>
            {mode === 'single' && issued && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-4 overflow-hidden">
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-4">
                  <div className="mb-2 flex items-center justify-between"><span className="text-xs font-medium uppercase tracking-wider text-amber-300">{t('lic.issued')}</span><CopyButton text={issued.token} label={t('lic.copyToken')} /></div>
                  <code dir="ltr" className="block max-h-28 overflow-y-auto break-all rounded-lg bg-black/40 p-3 font-mono text-xs leading-relaxed text-amber-200/90">{issued.pretty}</code>
                </div>
              </motion.div>
            )}
            {mode === 'batch' && batchResults && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-4 overflow-hidden">
                <div className="rounded-xl border border-amber-400/30 bg-amber-400/[0.06] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium uppercase tracking-wider text-amber-300">{t('lic.batchIssued', { n: batchResults.length })}</span>
                    <button onClick={exportCsv} className="flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-1 text-xs text-amber-200 hover:bg-amber-400/20"><Download size={12} /> {t('lic.exportCsv')}</button>
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded-lg bg-black/40">
                    <table className="w-full text-xs">
                      <tbody>
                        {batchResults.map((r) => (
                          <tr key={r.hwid} className="border-b border-white/5 last:border-0">
                            <td dir="auto" className="px-3 py-1.5 text-zinc-300">{r.label || '—'}</td>
                            <td className="px-3 py-1.5 font-mono text-zinc-500">{r.hwid}</td>
                            <td className="px-3 py-1.5 text-end"><CopyButton text={r.token} label={t('lic.copyToken')} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </GlassCard>

        {/* Inspect */}
        <GlassCard className="p-5">
          <div className="mb-4 flex items-center gap-2"><Search size={16} className="text-amber-400" /><h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{t('lic.inspect')}</h2></div>
          <textarea dir="ltr" value={inspectToken} onChange={(e) => setInspectToken(e.target.value)} placeholder={t('lic.pasteInspect')} rows={4} className="w-full resize-none rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-amber-400/50" />
          <button onClick={inspect} disabled={!inspectToken.trim()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 font-medium text-zinc-200 transition hover:border-amber-400/40 disabled:opacity-40"><Search size={15} /> {t('lic.decodeVerify')}</button>
          <AnimatePresence>
            {inspectResult && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4">
                {!inspectResult.ok ? (<p className="text-sm text-rose-400">{inspectResult.reason}</p>) : (
                  <div className="space-y-2.5 rounded-xl border border-white/10 bg-black/30 p-4 text-sm">
                    <div className="flex items-center gap-2">
                      {inspectResult.authentic ? <ShieldCheck size={16} className="text-emerald-400" /> : <ShieldAlert size={16} className="text-rose-400" />}
                      <span className={inspectResult.authentic ? 'text-emerald-300' : 'text-rose-300'}>{inspectResult.authentic ? t('lic.sigValid') : t('lic.sigInvalid')}</span>
                    </div>
                    {[[t('lic.colStatus'), <StatusPill key="s" status={inspectResult.status} label={statusLabel(inspectResult.status)} />], ['Product', inspectResult.product], [t('lic.colHwid'), <span key="h" className="font-mono">{inspectResult.hwid}</span>], ['Issued', inspectResult.issued], [t('lic.colExpiry'), inspectResult.expiry]].map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between border-t border-white/5 pt-2"><span className="text-zinc-500">{k}</span><span className="text-zinc-200">{v}</span></div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </GlassCard>
      </div>

      {/* R² Tech Content Template */}
      <GlassCard className="mt-5 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileEdit size={16} className="text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">R² Tech — Content Template</h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Format your project description with Markdown. Supports bold, italics, headings, lists, and drag-and-drop images.
              </p>
            </div>
          </div>
          <button
            onClick={saveTemplate}
            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-2 text-sm font-semibold text-black shadow-lg shadow-amber-900/20 transition"
          >
            {templateSaved ? <Check size={14} /> : <Save size={14} />}
            {templateSaved ? 'Saved' : 'Save'}
          </button>
        </div>
        <RichTextEditor
          value={templateContent}
          onChange={setTemplateContent}
          placeholder={'# R² Tech\n\n**Noor** is an offline, zero-cloud AI file processing suite.\n\n## Features\n- Smart OCR with 3-page sampling\n- SQLite FTS5 search index\n- Hardware-bound RSA licensing\n\nDrag images here to embed them.'}
          minHeight={260}
        />
        <p className="mt-2 text-[11px] text-zinc-600">
          Tip: Use <code className="rounded bg-white/5 px-1">**bold**</code>, <code className="rounded bg-white/5 px-1">*italic*</code>, <code className="rounded bg-white/5 px-1"># Heading</code>, <code className="rounded bg-white/5 px-1">- list item</code>. Drag image files onto the editor to insert them.
        </p>
      </GlassCard>

      {/* Ledger */}
      <GlassCard className="mt-5 overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{t('lic.ledger')}</h2>
            <p className="text-xs text-zinc-500">{t('lic.summary', { total: summary.total, active: summary.active, expired: summary.expired })}</p>
          </div>
          <button onClick={refreshLedger} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:border-amber-400/40 hover:text-amber-300"><RefreshCw size={13} className={loadingLedger ? 'animate-spin' : ''} /> {t('lic.refresh')}</button>
        </div>
        <div className="max-h-[22rem] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-[#0d0d12]/90 backdrop-blur">
              <tr className="text-start text-xs uppercase tracking-wider text-zinc-500">
                <th className="px-5 py-3 text-start font-medium">{t('lic.colClient')}</th>
                <th className="px-5 py-3 text-start font-medium">{t('lic.colHwid')}</th>
                <th className="px-5 py-3 text-start font-medium">{t('lic.colToken')}</th>
                <th className="px-5 py-3 text-start font-medium">{t('lic.colExpiry')}</th>
                <th className="px-5 py-3 text-start font-medium">{t('lic.colStatus')}</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {ledger.length === 0 && (<tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-zinc-500">{t('lic.empty')}</td></tr>)}
              {ledger.map((row) => (
                <tr key={row.id} className="border-t border-white/5 transition-colors hover:bg-white/[0.02]">
                  <td dir="auto" className="px-5 py-3 text-zinc-200">{row.clientName}</td>
                  <td className="px-5 py-3 font-mono text-xs text-zinc-400">{row.hwid}</td>
                  <td className="px-5 py-3"><div className="flex items-center gap-2"><code dir="ltr" className="font-mono text-xs text-zinc-400">{truncateToken(row.token)}</code><CopyButton text={row.token} label={t('lic.copyToken')} /></div></td>
                  <td className="px-5 py-3 text-xs text-zinc-400">{row.expiry === 'lifetime' ? t('lic.lifetime') : row.expiry?.slice(0, 10)}</td>
                  <td className="px-5 py-3"><StatusPill status={row.status} label={statusLabel(row.status)} /></td>
                  <td className="px-5 py-3 text-end"><button onClick={() => remove(row.id)} className="rounded-md p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-400"><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
