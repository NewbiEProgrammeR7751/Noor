/**
 * ============================================================================
 * NOOR — APP SHELL  ·  src/App.jsx
 * ============================================================================
 * Holds the four top-level views and animates between them with Framer
 * Motion. Search is the home view. The header carries the EN/عربي language
 * toggle; switching to Arabic flips the whole app to RTL (see i18n.js).
 * ============================================================================
 */

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, FolderTree, KeyRound, Settings as SettingsIcon, Languages, Lock, Copy, Info } from 'lucide-react';
import SearchConsole from './components/SearchConsole';
import NoorDashboard from './components/NoorDashboard';
import KeyManagement from './components/KeyManagement';
import Settings from './components/Settings';
import NoorAbout from './components/NoorAbout';
import { useT } from './i18n';

function trackEvent(name, params) {
  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
    window.gtag('event', name, params);
  }
}

const ALL_VIEWS = ['search', 'sort', 'admin', 'settings'];
const VIEW_META = {
  search: { icon: Search, key: 'nav.search', render: () => <SearchConsole /> },
  sort: { icon: FolderTree, key: 'nav.sort', render: () => <NoorDashboard /> },
  admin: { icon: KeyRound, key: 'nav.admin', render: () => <KeyManagement /> },
  settings: { icon: SettingsIcon, key: 'nav.settings', render: () => <Settings /> },
};

// The keygen (admin) tab only exists in the admin edition. The client build
// never even registers its IPC, so we also hide the tab here.
const isClient = (typeof window !== 'undefined' && window.noor?.edition) === 'client';
const order = isClient ? ALL_VIEWS.filter((v) => v !== 'admin') : ALL_VIEWS;

// In RTL, "forward" navigation should still feel like forward, so we flip the
// sign of the slide direction based on document direction.
const variants = {
  enter: ({ dir, rtl }) => ({ opacity: 0, x: (dir > 0 ? 48 : -48) * (rtl ? -1 : 1) }),
  center: { opacity: 1, x: 0 },
  exit: ({ dir, rtl }) => ({ opacity: 0, x: (dir > 0 ? -48 : 48) * (rtl ? -1 : 1) }),
};

export default function App() {
  const { t, lang, setLang, dir } = useT();
  const [view, setView] = useState('search');
  const [navDir, setNavDir] = useState(1);
  const [showAbout, setShowAbout] = useState(false);
  const rtl = dir === 'rtl';

  // --- 🔒 License Guard State ---
  const [isChecking, setIsChecking] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [hwid, setHwid] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    verifyAccess();
  }, []);

  const verifyAccess = async () => {
    // 1. Admin skips the check entirely
    if (window.noor.edition === 'admin') {
      setIsAuthorized(true);
      setIsChecking(false);
      return;
    }

    // 2. Fetch HWID for the client
    const { hwid } = await window.noor.license.hwid();
    setHwid(hwid);

    // 3. Check for saved token in settings
    const settings = await window.noor.settings.get();
    const savedToken = settings.licenseToken || '';

    if (!savedToken) {
      setIsAuthorized(false);
      setIsChecking(false);
      return;
    }

    // 4. Verify saved token
    const result = await window.noor.license.verify({ token: savedToken, hwid });
    setIsAuthorized(result.valid);
    setIsChecking(false);
  };

  const handleActivate = async () => {
    setErrorMsg('');
    if (!tokenInput.trim()) {
      setErrorMsg(lang === 'ar' ? 'الرجاء إدخال مفتاح الترخيص.' : 'Please enter a license key.');
      return;
    }

    const result = await window.noor.license.verify({ token: tokenInput, hwid });
    
    if (result.valid) {
      await window.noor.settings.update({ licenseToken: tokenInput });
      setIsAuthorized(true);
    } else {
      setErrorMsg(result.reason || (lang === 'ar' ? 'مفتاح الترخيص غير صالح أو منتهي الصلاحية.' : 'Invalid or expired license key.'));
    }
  };

  const copyHwid = () => {
    navigator.clipboard.writeText(hwid);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const go = (next) => {
    setNavDir(order.indexOf(next) > order.indexOf(view) ? 1 : -1);
    setView(next);
  };

  // --- ⏳ Loading Screen ---
  if (isChecking) {
    return (
      <div className="min-h-screen bg-[#08080b] flex items-center justify-center">
        <div className="animate-pulse text-amber-500/70 font-medium tracking-widest">
          {lang === 'ar' ? 'جاري التحقق...' : 'VERIFYING...'}
        </div>
      </div>
    );
  }

  // --- 🛑 Lock Screen (Unauthorized Client) ---
  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-[#08080b] text-zinc-100 flex items-center justify-center p-6" dir={dir}>
        {/* Ambient amber glow */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-40 left-1/3 h-[36rem] w-[36rem] rounded-full bg-amber-600/10 blur-[140px]" />
          <div className="absolute bottom-0 right-0 h-[28rem] w-[28rem] rounded-full bg-orange-700/10 blur-[120px]" />
        </div>

        <div className="relative z-10 w-full max-w-md bg-white/5 border border-white/10 p-8 rounded-2xl shadow-2xl backdrop-blur-md">
          <div className="flex justify-center mb-6">
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 shadow-lg shadow-amber-900/30">
              <Lock size={28} className="text-black" />
            </div>
          </div>
          
          <h2 className="text-2xl font-bold text-center mb-2">
            {lang === 'ar' ? 'تفعيل نور' : 'Activate Noor'}
          </h2>
          <p className="text-zinc-400 text-sm text-center mb-8">
            {lang === 'ar' 
              ? 'هذه النسخة تتطلب ترخيصاً صالحاً للعمل. يرجى إدخال مفتاح التفعيل الخاص بك.' 
              : 'This edition requires a valid license to run. Please enter your activation key.'}
          </p>

          <div className="space-y-5">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-500 mb-1.5 uppercase tracking-wider">
                {lang === 'ar' ? 'معرف الجهاز (HWID)' : 'Hardware ID (HWID)'}
              </label>
              <div className="flex bg-black/40 p-2.5 rounded-lg border border-white/5 items-center justify-between group">
                <code className="text-xs text-amber-500/80 font-mono select-all truncate mr-4" dir="ltr">{hwid}</code>
                <button 
                  onClick={copyHwid}
                  className="text-xs bg-white/10 hover:bg-white/20 text-zinc-300 px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Copy size={13} />
                  {copied ? (lang === 'ar' ? 'تم النسخ' : 'Copied') : (lang === 'ar' ? 'نسخ' : 'Copy')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-500 mb-1.5 uppercase tracking-wider">
                {lang === 'ar' ? 'مفتاح الترخيص' : 'License Key'}
              </label>
              <textarea
                className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-sm text-zinc-200 focus:outline-none focus:border-amber-500/50 h-24 font-mono transition-colors resize-none placeholder:text-zinc-700"
                placeholder="XXXX-XXXX-XXXX-XXXX..."
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                dir="ltr"
              />
            </div>

            {errorMsg && (
              <div className="p-3 bg-red-950/40 border border-red-900/50 rounded-lg text-red-400 text-xs text-center">
                {errorMsg}
              </div>
            )}

            <button
              onClick={handleActivate}
              className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-black font-semibold py-3 rounded-lg transition-all shadow-lg shadow-orange-900/20 active:scale-[0.98]"
            >
              {lang === 'ar' ? 'تفعيل وبدء الاستخدام' : 'Activate & Start'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- ✅ Main App (Authorized) ---
  return (
    <div className="min-h-screen bg-[#08080b] text-zinc-100 antialiased selection:bg-amber-500/30">
      {/* Ambient amber glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/3 h-[36rem] w-[36rem] rounded-full bg-amber-600/10 blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[28rem] w-[28rem] rounded-full bg-orange-700/10 blur-[120px]" />
      </div>

      <header className="relative z-10 flex items-center justify-between px-6 py-4" style={{ WebkitAppRegion: 'drag' }}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => { setShowAbout(true); trackEvent('noor_card_click', { source: 'header_logo' }); }}
            title="About Noor"
            className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 font-semibold text-black shadow-lg shadow-amber-900/30 transition hover:from-amber-300 hover:to-orange-500 active:scale-95"
            style={{ WebkitAppRegion: 'no-drag' }}
          >
            N
          </button>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-wide">Noor</div>
            <div className="text-[11px] text-zinc-500">{t('app.suite')}</div>
          </div>
          {window.noor?.edition === 'client' && (
            <span className={`text-[10px] font-bold uppercase tracking-widest rounded-full border px-2 py-0.5 ${__BUILD_TYPE__ === 'demo' ? 'border-amber-400/30 bg-amber-400/10 text-amber-400' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-400'}`}>
              {__BUILD_TYPE__ === 'demo' ? 'Demo' : 'Pro'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' }}>
          <nav className="flex gap-1 rounded-full border border-white/10 bg-white/5 p-1 backdrop-blur">
            {order.map((key) => {
              const Icon = VIEW_META[key].icon;
              const active = view === key;
              return (
                <button
                  key={key}
                  onClick={() => go(key)}
                  className={`relative flex items-center gap-2 rounded-full px-4 py-1.5 text-sm transition-colors ${active ? 'text-black' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  {active && (
                    <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-gradient-to-r from-amber-400 to-orange-500" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />
                  )}
                  <Icon size={15} className="relative z-10" />
                  <span className="relative z-10 font-medium">{t(VIEW_META[key].key)}</span>
                </button>
              );
            })}
          </nav>

          {/* Language toggle */}
          <button
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            title={lang === 'ar' ? 'English' : 'العربية'}
            className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-300 backdrop-blur transition hover:border-amber-400/40 hover:text-amber-300"
          >
            <Languages size={15} />
            <span className="font-medium">{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 px-6 pb-8">
        <AnimatePresence mode="wait" custom={{ dir: navDir, rtl }}>
          <motion.div key={view} custom={{ dir: navDir, rtl }} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
            {VIEW_META[view].render()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Noor About / manifesto overlay */}
      <AnimatePresence>
        {showAbout && <NoorAbout onClose={() => setShowAbout(false)} />}
      </AnimatePresence>
    </div>
  );
}