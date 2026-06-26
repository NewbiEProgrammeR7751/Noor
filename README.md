# Noor — Offline File Search & Organizer (Electron / React)

Noor finds a file when you've forgotten its name. Type a word you remember
from **inside** the document and Noor lists every file that contains it —
PDFs, Word, Excel, text, CSV, code — with a preview of the matched line and
one-click open. It re-scans for new and changed files automatically on every
launch. It also sorts loose files into category folders and includes a vendor
licensing system.

Everything runs **locally and offline**. Nothing leaves the machine.

## What's inside

```
electron/
  main.js        Main process: window, IPC, launch auto-rescan
  preload.js     contextBridge — the only surface the renderer can touch
  indexer.js     Full-text content index + incremental rescan + snippet search
  settings.js    Per-client config store (roots, types, exclusions, license…)
  organizer.js   Recursive scan + categorize + move (the "Sort" feature)
  licensing.js   RSA-PSS sign/verify, HWID, token build/inspect
src/
  App.jsx                       Shell + Framer Motion view transitions
  components/SearchConsole.jsx  * Search by a word inside files
  components/Settings.jsx       Client settings (sources, types, license, …)
  components/NoorDashboard.jsx  Sort console: picker, progress, donut
  components/KeyManagement.jsx  Vendor keygen: issue, inspect, ledger
```

## Indexing performance (large machines)

Strict boundaries keep the index small and fast even on a machine with
hundreds of thousands of files:

- **Scope is Documents + Desktop only** by default — never `C:\` or the whole
  home folder. Add more folders in Settings if you need them, but the default
  deliberately excludes the rest of the drive.
- **Aggressive regex ignore list** (enforced in both the initial scan and the
  chokidar watcher): all hidden dot-folders, plus `AppData`, `Program Files`
  (and x86), `Windows`, `node_modules`, `Temp`/cache, `venv`/build output, etc.
  These trees are never walked or watched.
- **10 MB extraction ceiling** — files larger than this are never parsed
  (memory-crash safety); they are still indexed by name.
- **Only 4 types are deep-read** — `.pdf .docx .xlsx .txt`. Everything else is
  shallow-indexed (name/path/ext) — instant, no file read.
- **Batched SQLite writes**, so inserts are seconds even at scale.

## How search works (SQLite + background watcher)

Search is **instant** because it queries a local database, never the disk:

- A persistent **SQLite** index (via `better-sqlite3`) holds one row per file:
  path, name, category, a text **preview**, a **Confidence_Score**, the
  **Associated_Projects** (derived from folder names), and a folded
  full-text column.
- An **FTS5** full-text index over the folded text answers queries in
  milliseconds (sub-2ms on thousands of files in testing), ranked by
  relevance (bm25), with an exact match **count** returned for the UI.
- A **chokidar** background watcher silently watches your indexed folders.
  When a file is added/changed/removed it re-parses just that file and updates
  the DB — the UI never freezes and never re-scans the whole disk.
- On launch Noor does a quick incremental catch-up scan (for anything changed
  while it was closed), then hands off to the watcher.
- Natural-language commands work: **"Gather Solara files"** has its command/
  filler words stripped down to `solara`, then matched against contents,
  filenames, and project folders.

Arabic stays diacritic- and form-insensitive: text is folded before it goes
into the index and queries are folded the same way (`محمد` finds `مُحَمَّد`).


### Context analyzer (NLP layer)

When the watcher (or the scan) detects a file, `contentAnalyzer.js` extracts its
text and runs a context pass that stores three extra fields in SQLite:

- **extracted_text_snippet** — an excerpt of the real text, shown under results.
- **detected_project_name** — the project a file belongs to, found from (a) your
  configurable *Known projects* list (Settings), (b) the folder path, and
  (c) English heuristics like "Project Solara" / "Solara Project" / "Client: …".
- **confidence_score** — 0–100, blending how well the file was read with how sure
  we are of the detected project.

These fields are part of the full-text index, so a query matches a file's
**content and detected project even when the term isn't in the filename**
(verified: a file named `CTR-00184.pdf` is found by searching "Solara" because
its text mentions Solara). Set your project names under Settings → Known projects.

> PDF text uses `pdfjs-dist`, not `pdf-parse`: in testing `pdf-parse` threw
> "bad XRef entry" on valid PDFs and would silently drop their text. Same deep
> extraction, a working engine.

## Client settings (commercial deployment)

The **Settings** tab is the per-install configuration:

- **Index sources** — add/remove folders (or a whole drive).
- **File types** — which extensions to index.
- **Excluded folders** — system dirs, caches, build output.
- **Performance** — max file size to read inside, content-vs-filename
  indexing, auto-rescan on launch.
- **License** — the client pastes their key; it's verified offline against the
  bundled public key and this machine's HWID.
- **Company** — name + seat label for support/identity.

## Licensing (RSA asymmetric)

Wire-compatible with the original Python keygen.py / security.py: same
RSA-PSS/SHA-256, same canonical-JSON payload, same base64url token. Drop in
your existing vendor_private_key.pem / vendor_public_key.pem (into
userData/keys/) and previously issued licenses still verify. **The private
key never crosses IPC** — signing happens only in the main process.

## Arabic support (الدعم العربي)

- **Search is Arabic-aware.** Text is normalised before indexing *and* the same
  normalisation is applied to queries, so search ignores diacritics and letter
  forms the way a reader does:
  - tashkeel/harakat ignored: `مُحَمَّد` matches `محمد`
  - tatweel stripped: `كــتاب` matches `كتاب`
  - alef forms unified: `إبراهيم` / `آدم` match `ابراهيم` / `ادم`
  - `ى`↔`ي` and `ة`↔`ه`
  - Arabic-Indic digits `٠-٩` match Western `0-9`
  Snippets still display the **original** text (diacritics intact) and highlight
  the match.
- **RTL interface.** Use the language toggle in the header (or Settings →
  Language) to switch to Arabic; the whole app flips to right-to-left and the UI
  strings are translated. The choice persists across launches.
- **Bidi content.** File names, snippets, paths and inputs use `dir="auto"`, so
  Arabic and English content each display in the correct direction regardless of
  the chosen interface language.
- *Note:* PDF text extraction depends on how each PDF stores its text; most
  Arabic PDFs extract in logical order, but some poorly-produced PDFs may not.

## Run

    npm install      # downloads everything, incl. the content extractors
    npm run dev      # Vite dev server + Electron
    npm run build    # production renderer into dist/
    npm start        # run Electron against the built dist/

The first launch indexes your Documents / Desktop / Downloads by default; open
**Settings** to point it elsewhere.

The first `npm install` also compiles the SQLite engine for Electron (a
`postinstall` runs `electron-rebuild` automatically). On Windows that needs
build tools — if the rebuild fails, install them once:

    npm install --global windows-build-tools     # or: Visual Studio Build Tools (C++)

Then `npm install` again. This is the one-time cost of the native database.


## Selling to individuals vs companies (both HWID-bound)

Every license is bound to one machine's Hardware ID; the only difference between
an individual sale and a company sale is **volume**, handled by two modes in the
Admin app's Licensing tab.

**Individual (one machine):**
1. Buyer installs the Client edition; in Settings -> License they click **Copy**
   to grab their HWID and send it to you.
2. In Admin -> Licensing -> *Individual*, paste the HWID + name + expiry, click
   **Sign & issue**, send the key back.
3. Buyer pastes it in Settings -> License -> Verify. Activated, offline.

**Company (many machines):**
1. The company installs the Client edition on each PC. Their IT collects each
   machine's HWID — either click **Copy**/**Save .txt** in Settings, or push a
   small script; assemble a CSV of `HWID, label` (label optional, e.g. "Eng-04").
2. In Admin -> Licensing -> *Company (bulk)*, set the company name + expiry,
   click **Import CSV** (or paste the lines), then **Issue N licenses** — all
   signed in one click.
3. Click **Export to CSV** to get `company-licenses.csv` mapping each machine
   to its key. Hand it back; IT applies each key to the matching PC.
4. Every key lands in your License Ledger, tagged with the company, so renewals
   are easy: re-issue the same HWIDs with a new expiry.

This keeps the strong anti-piracy property (a key only works on the one machine
it was signed for) while making 100 seats a couple of clicks instead of 100.

## Building Windows .exe (two editions)

Noor builds from one codebase into two editions:

| Edition | Who | Has keygen? | Keys in the binary |
| --- | --- | --- | --- |
| **Admin** | you | Yes — issue/inspect/ledger | none (private key stays in your user-data) |
| **Client** | customers | No (tab hidden, IPC not registered) | public key only (verify only) |

The client binary physically cannot mint a license: it ships only the public
key and the signing IPC isn't even present.

### Build steps (run on Windows)

    npm install

    # Admin edition (for you) — produces dist-exe/admin/Noor-Admin-Setup-x.y.z.exe
    npm run dist:admin

    # Client edition (for customers):
    #   1. put your PUBLIC key at  vendor-keys/vendor_public_key.pem  (see that folder's README)
    #   2. then:
    npm run dist:client       # produces dist-exe/client/Noor-Setup-x.y.z.exe

`npm run dist:all` builds both. The output is an NSIS installer (.exe) that
installs Noor like any normal Windows program.

Notes:
  • Build on Windows to get a Windows installer (electron-builder doesn't
    cross-compile a Windows .exe reliably from macOS/Linux).
  • Optional: drop an icon at `build/icon.ico` and electron-builder uses it.
  • The installers are unsigned. Windows SmartScreen will warn on first run
    ("More info -> Run anyway"). For a clean install with no warning you need a
    code-signing certificate; add it to the `win` block in the config when you
    have one.
  • To verify client licenses against keys you already issued in Python, use
    that same keypair: copy its public half into vendor-keys/ before
    `dist:client`, and into the Admin app's user-data keys folder.

## Notes / production hardening

- **Index scale.** The index is a pure-JS JSON store (no native modules, so
  npm install just works). For a multi-hundred-thousand-document fleet, swap it
  for SQLite FTS5 via better-sqlite3 — the indexer's public surface
  (scan / search / snippetFor) is designed to make that swap localised.
- **HWID** is derived from interface MACs + hostname. For stability across
  docking stations, prefer the node-machine-id package (OS install GUID).
- The Python anti-clock-rollback / NTP checks were Windows-registry specific
  and are **not** ported; reimplement against electron-store if needed.
- pdfjs-dist is ESM-only and loaded via dynamic import(); if it ever fails to
  load, PDFs gracefully fall back to filename-only indexing.
