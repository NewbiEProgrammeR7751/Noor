/**
 * electron-builder config — ADMIN edition (yours).
 * Full app incl. the keygen. The private key is NOT bundled; the admin app
 * reads it from your user-data folder at runtime, so it never sits in the exe.
 * Build with:  npm run dist:admin
 */
module.exports = {
  appId: 'tech.r2.noor.admin',
  productName: 'Noor Admin',
  directories: { output: 'dist-exe/admin', buildResources: 'build' },
  // What goes inside the app bundle:
  files: ['dist/**/*', 'electron/**/*', 'index.html', 'package.json', 'assets/**/*'],
  // Native module must stay unpacked from the asar so its .node binary loads:
  asarUnpack: ['**/node_modules/better-sqlite3/**', 'assets/**/*'],
  // Inject the edition flag into the packaged package.json (edition.js reads it):
  extraMetadata: { edition: 'admin' },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'Noor-Admin-Setup-${version}.${ext}',
    icon: 'build/icon.ico',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    shortcutName: 'Noor Admin',
  },
};
