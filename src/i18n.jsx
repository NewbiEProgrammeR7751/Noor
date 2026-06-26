/**
 * ============================================================================
 *  NOOR — INTERNATIONALISATION  ·  src/i18n.js
 * ============================================================================
 *  A tiny, dependency-free i18n layer: a flat string dictionary for English
 *  and Arabic, plus a React context that exposes `t(key)`, the current
 *  language, a setter, and the text direction ('ltr' | 'rtl').
 *
 *  Switching to Arabic sets <html dir="rtl" lang="ar">, so the whole app
 *  mirrors. Layouts use logical Tailwind utilities (ms/me, text-start/end) and
 *  flexbox, both of which flip automatically under dir="rtl". Dynamic, file-
 *  derived text (names, snippets, paths) is rendered with dir="auto" so Arabic
 *  and English content each display correctly regardless of UI language.
 * ============================================================================
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const STRINGS = {
  en: {
    'app.suite': 'R2Tech · Offline Suite',
    'nav.search': 'Search',
    'nav.sort': 'Sort',
    'nav.admin': 'Licensing',
    'nav.settings': 'Settings',

    // Search console
    'search.title': "Find a file by what's inside it",
    'search.subtitle': 'Forgot the name? Type any word you remember from the document.',
    'search.placeholder': 'e.g. peregrine, invoice 4200, عقد إيجار…',
    'search.clear': 'Clear',
    'search.indexing': 'Indexing…',
    'search.filesIndexed': 'files indexed',
    'search.rescan': 'Rescan',
    'search.noResults': 'No files contain',
    'search.tryAnother': 'Try a different word, or rescan if the file is new.',
    'search.found': '{n} files found',
    'search.showingTop': 'showing top {n}',
    'search.archiveResults': 'Archive {n} results',
    'search.moveInstead': 'Move (instead of copy)',
    'search.archived': 'Archived {n} files',
    'search.openFile': 'Open file',
    'search.showInFolder': 'Show in folder',

    // Sort console
    'sort.title': 'Sort Console',
    'sort.subtitle': 'Stage your files in a queue, then sort them all at once — up to 100 files per run.',
    'sort.source': 'Source',
    'sort.destination': 'Destination',
    'sort.choose': 'Click to choose…',
    'sort.start': 'Start sorting',
    'sort.sorting': 'Sorting…',
    'sort.complete': 'Complete',
    'sort.inProgress': 'In progress',
    'sort.idle': 'Idle',
    'sort.waiting': 'Waiting to start…',
    'sort.sortedOf': 'Sorted {a} of {b} files',
    'sort.totalFiles': 'Total files',
    'sort.sorted': 'Sorted',
    'sort.filesPerSec': 'Files / sec',
    'sort.liveBreakdown': 'Live breakdown',
    'sort.routedBy': 'Files routed by category',
    'sort.filed': 'filed',
    'sort.queue': 'Staging Queue',
    'sort.addFiles': 'Add Files',
    'sort.queueEmpty': 'Queue is empty. Click "Add Files" to stage files for sorting.',
    'sort.clearQueue': 'Clear Queue',
    'sort.sortQueue': 'Sort {n} Files',

    // Licensing
    'lic.title': 'Licensing',
    'lic.subtitle': 'Issue, inspect, and track signed licenses. Keys are signed in the vault — never here.',
    'lic.issue': 'Issue new license',
    'lic.hwid': 'Hardware ID',
    'lic.thisPC': 'This PC',
    'lic.clientName': 'Client name',
    'lic.validity': 'Validity',
    'lic.days': 'days',
    'lic.date': 'date',
    'lic.lifetime': 'lifetime',
    'lic.neverExpires': 'Never expires',
    'lic.signIssue': 'Sign & issue',
    'lic.issued': 'License issued',
    'lic.copyToken': 'Copy token',
    'lic.inspect': 'Inspect key',
    'lic.pasteInspect': 'Paste a license token to decode and verify…',
    'lic.decodeVerify': 'Decode & verify',
    'lic.sigValid': 'Signature valid — issued by this vendor key',
    'lic.sigInvalid': 'Signature invalid — forged or corrupt',
    'lic.ledger': 'License ledger',
    'lic.summary': '{total} issued · {active} active · {expired} expired',
    'lic.refresh': 'Refresh',
    'lic.colClient': 'Client',
    'lic.colHwid': 'HWID',
    'lic.colToken': 'Token',
    'lic.colExpiry': 'Expiry',
    'lic.colStatus': 'Status',
    'lic.empty': 'No licenses issued yet. Sign your first key above.',
    'lic.statusActive': 'Active',
    'lic.statusExpired': 'Expired',
    'lic.modeSingle': 'Individual',
    'lic.modeBatch': 'Company (bulk)',
    'lic.company': 'Company name',
    'lic.hwidList': 'Hardware IDs',
    'lic.hwidListHint': 'One machine per line: HWID, optional label',
    'lic.importCsv': 'Import CSV',
    'lic.machinesParsed': '{n} machines',
    'lic.issueN': 'Issue {n} licenses',
    'lic.issuing': 'Issuing…',
    'lic.exportCsv': 'Export to CSV',
    'lic.batchIssued': 'Issued {n} licenses',
    'lic.colMachine': 'Machine',
    'lic.csvSaved': 'Saved {n} to CSV',

    // Settings
    'set.title': 'Settings',
    'set.subtitle': 'Tune what Noor indexes and how it runs on this machine.',
    'set.reset': 'Reset',
    'set.save': 'Save changes',
    'set.saved': 'Saved',
    'set.license': 'License',
    'set.licenseHint': 'Paste the key issued for this machine. It is verified offline against the built-in vendor key.',
    'set.machineHwid': "This machine's HWID:",
    'set.copy': 'Copy',
    'set.copied': 'Copied',
    'set.saveTxt': 'Save .txt',
    'set.pasteToken': 'Paste license token…',
    'set.verify': 'Verify license',
    'set.sources': 'Index sources',
    'set.sourcesHint': 'Folders Noor scans. Add a whole drive if you want everything searchable.',
    'set.addFolder': 'Add folder',
    'set.none': 'None.',
    'set.projects': 'Known projects',
    'set.projectsHint': 'Names the analyzer flags as the project a file belongs to (e.g. Solara), searchable even when not in the filename.',
    'set.addProject': 'Add project',
    'set.fileTypes': 'Deep-read file types',
    'set.fileTypesHint': 'Types whose CONTENTS are read (the slow step). Every other file is still indexed by name, path and type.',
    'set.addType': 'Add type',
    'set.excluded': 'Excluded folders',
    'set.excludedHint': 'Folder names Noor never descends into (system dirs, caches, build output).',
    'set.add': 'Add',
    'set.performance': 'Performance',
    'set.performanceHint': 'Trade indexing depth against speed.',
    'set.maxSize': 'Max file size to read inside',
    'set.maxSizeHint': 'Larger files are still indexed by name.',
    'set.indexContents': 'Index file contents',
    'set.indexContentsHint': 'Off = filename-only indexing (much faster, but you can only search by name).',
    'set.rescanLaunch': 'Rescan on launch',
    'set.rescanLaunchHint': 'Pick up new and changed files automatically every time Noor starts.',
    'set.company': 'Company',
    'set.companyHint': 'Identity for this deployment.',
    'set.companyName': 'Company name',
    'set.seatLabel': 'Seat / machine label',
    'set.language': 'Language',
    'set.languageHint': 'Interface language and text direction.',
    'set.loading': 'Loading settings…',
  },

  ar: {
    'app.suite': 'آر تو تك · حزمة دون اتصال',
    'nav.search': 'بحث',
    'nav.sort': 'فرز',
    'nav.admin': 'التراخيص',
    'nav.settings': 'الإعدادات',

    'search.title': 'ابحث عن ملف بما بداخله',
    'search.subtitle': 'نسيت الاسم؟ اكتب أي كلمة تتذكرها من داخل المستند.',
    'search.placeholder': 'مثال: عقد إيجار، فاتورة ٤٢٠٠، مخططات…',
    'search.clear': 'مسح',
    'search.indexing': 'جارٍ الفهرسة…',
    'search.filesIndexed': 'ملف مفهرس',
    'search.rescan': 'إعادة الفحص',
    'search.noResults': 'لا توجد ملفات تحتوي على',
    'search.tryAnother': 'جرّب كلمة أخرى، أو أعد الفحص إذا كان الملف جديدًا.',
    'search.found': 'تم العثور على {n} ملف',
    'search.showingTop': 'عرض أعلى {n}',
    'search.archiveResults': 'أرشفة {n} نتيجة',
    'search.moveInstead': 'نقل (بدلًا من النسخ)',
    'search.archived': 'تمت أرشفة {n} ملف',
    'search.openFile': 'فتح الملف',
    'search.showInFolder': 'إظهار في المجلد',

    'sort.title': 'وحدة الفرز',
    'sort.subtitle': 'رتّب الملفات في قائمة انتظار، ثم افرزها دفعةً واحدة — حتى ١٠٠ ملف في كل مرة.',
    'sort.source': 'المصدر',
    'sort.destination': 'الوجهة',
    'sort.choose': 'اضغط للاختيار…',
    'sort.start': 'ابدأ الفرز',
    'sort.sorting': 'جارٍ الفرز…',
    'sort.complete': 'اكتمل',
    'sort.inProgress': 'قيد التنفيذ',
    'sort.idle': 'خامل',
    'sort.waiting': 'في انتظار البدء…',
    'sort.sortedOf': 'تم فرز {a} من {b} ملف',
    'sort.totalFiles': 'إجمالي الملفات',
    'sort.sorted': 'تم الفرز',
    'sort.filesPerSec': 'ملف / ثانية',
    'sort.liveBreakdown': 'التوزيع المباشر',
    'sort.routedBy': 'الملفات حسب الفئة',
    'sort.filed': 'مفهرس',
    'sort.queue': 'قائمة الانتظار',
    'sort.addFiles': 'إضافة ملفات',
    'sort.queueEmpty': 'القائمة فارغة. انقر على "إضافة ملفات" لإضافة ملفات للفرز.',
    'sort.clearQueue': 'مسح القائمة',
    'sort.sortQueue': 'فرز {n} ملف',

    'lic.title': 'التراخيص',
    'lic.subtitle': 'إصدار ومعاينة وتتبّع التراخيص الموقّعة. تُوقّع المفاتيح في الخزنة — لا هنا.',
    'lic.issue': 'إصدار ترخيص جديد',
    'lic.hwid': 'معرّف الجهاز',
    'lic.thisPC': 'هذا الجهاز',
    'lic.clientName': 'اسم العميل',
    'lic.validity': 'المدة',
    'lic.days': 'أيام',
    'lic.date': 'تاريخ',
    'lic.lifetime': 'دائم',
    'lic.neverExpires': 'لا ينتهي',
    'lic.signIssue': 'توقيع وإصدار',
    'lic.issued': 'تم إصدار الترخيص',
    'lic.copyToken': 'نسخ المفتاح',
    'lic.inspect': 'معاينة مفتاح',
    'lic.pasteInspect': 'ألصق مفتاح الترخيص لفك ترميزه والتحقق منه…',
    'lic.decodeVerify': 'فك وتحقّق',
    'lic.sigValid': 'التوقيع صحيح — صادر بمفتاح المورّد',
    'lic.sigInvalid': 'توقيع غير صالح — مزوّر أو تالف',
    'lic.ledger': 'سجل التراخيص',
    'lic.summary': '{total} صادر · {active} نشط · {expired} منتهٍ',
    'lic.refresh': 'تحديث',
    'lic.colClient': 'العميل',
    'lic.colHwid': 'معرّف الجهاز',
    'lic.colToken': 'المفتاح',
    'lic.colExpiry': 'الانتهاء',
    'lic.colStatus': 'الحالة',
    'lic.empty': 'لم يصدر أي ترخيص بعد. وقّع أول مفتاح بالأعلى.',
    'lic.statusActive': 'نشط',
    'lic.statusExpired': 'منتهٍ',
    'lic.modeSingle': 'فرد',
    'lic.modeBatch': 'شركة (دفعة)',
    'lic.company': 'اسم الشركة',
    'lic.hwidList': 'معرّفات الأجهزة',
    'lic.hwidListHint': 'جهاز في كل سطر: المعرّف، ووسم اختياري',
    'lic.importCsv': 'استيراد CSV',
    'lic.machinesParsed': '{n} جهاز',
    'lic.issueN': 'إصدار {n} ترخيص',
    'lic.issuing': 'جارٍ الإصدار…',
    'lic.exportCsv': 'تصدير إلى CSV',
    'lic.batchIssued': 'تم إصدار {n} ترخيص',
    'lic.colMachine': 'الجهاز',
    'lic.csvSaved': 'تم حفظ {n} في CSV',

    'set.title': 'الإعدادات',
    'set.subtitle': 'اضبط ما يفهرسه نور وكيفية عمله على هذا الجهاز.',
    'set.reset': 'إعادة الضبط',
    'set.save': 'حفظ التغييرات',
    'set.saved': 'تم الحفظ',
    'set.license': 'الترخيص',
    'set.licenseHint': 'ألصق المفتاح الصادر لهذا الجهاز. يُتحقق منه دون اتصال عبر مفتاح المورّد المدمج.',
    'set.machineHwid': 'معرّف هذا الجهاز:',
    'set.copy': 'نسخ',
    'set.copied': 'تم النسخ',
    'set.saveTxt': 'حفظ .txt',
    'set.pasteToken': 'ألصق مفتاح الترخيص…',
    'set.verify': 'تحقّق من الترخيص',
    'set.sources': 'مصادر الفهرسة',
    'set.sourcesHint': 'المجلدات التي يفحصها نور. أضف قرصًا كاملًا إن أردت فهرسة كل شيء.',
    'set.addFolder': 'إضافة مجلد',
    'set.none': 'لا شيء.',
    'set.projects': 'المشاريع المعروفة',
    'set.projectsHint': 'أسماء يربطها المحلّل بالملف كاسم مشروع (مثل سولارا)، وتكون قابلة للبحث حتى لو لم تكن في اسم الملف.',
    'set.addProject': 'إضافة مشروع',
    'set.fileTypes': 'أنواع الملفات للقراءة العميقة',
    'set.fileTypesHint': 'الأنواع التي تُقرأ محتوياتها (الخطوة الأبطأ). كل ملف آخر يُفهرس بالاسم والمسار والنوع.',
    'set.addType': 'إضافة نوع',
    'set.excluded': 'المجلدات المستثناة',
    'set.excludedHint': 'أسماء المجلدات التي لا يدخلها نور (مجلدات النظام والذاكرة المؤقتة ومخرجات البناء).',
    'set.add': 'إضافة',
    'set.performance': 'الأداء',
    'set.performanceHint': 'الموازنة بين عمق الفهرسة والسرعة.',
    'set.maxSize': 'أقصى حجم ملف يُقرأ من الداخل',
    'set.maxSizeHint': 'الملفات الأكبر تُفهرس بالاسم فقط.',
    'set.indexContents': 'فهرسة محتوى الملفات',
    'set.indexContentsHint': 'إيقاف = الفهرسة بالاسم فقط (أسرع كثيرًا، لكن البحث بالاسم فقط).',
    'set.rescanLaunch': 'إعادة الفحص عند التشغيل',
    'set.rescanLaunchHint': 'التقاط الملفات الجديدة والمعدّلة تلقائيًا عند كل تشغيل.',
    'set.company': 'الشركة',
    'set.companyHint': 'هوية هذا التثبيت.',
    'set.companyName': 'اسم الشركة',
    'set.seatLabel': 'وسم المقعد / الجهاز',
    'set.language': 'اللغة',
    'set.languageHint': 'لغة الواجهة واتجاه النص.',
    'set.loading': 'جارٍ تحميل الإعدادات…',
  },
};

const I18nContext = createContext(null);

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState('en');

  // Load the persisted UI language from settings on first mount.
  useEffect(() => {
    window.noor?.settings.get().then((s) => {
      if (s?.uiLanguage === 'ar' || s?.uiLanguage === 'en') setLangState(s.uiLanguage);
    });
  }, []);

  // Reflect language on the document so the WHOLE app mirrors under Arabic.
  useEffect(() => {
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState(next);
    window.noor?.settings.update({ uiLanguage: next }); // persist for next launch
  }, []);

  const t = useCallback(
    (key, vars) => {
      let str = (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.en[key] || key;
      if (vars) for (const [k, v] of Object.entries(vars)) str = str.replace(`{${k}}`, v);
      return str;
    },
    [lang]
  );

  const value = useMemo(() => ({ t, lang, setLang, dir: lang === 'ar' ? 'rtl' : 'ltr' }), [t, lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useT must be used within <LanguageProvider>');
  return ctx;
}