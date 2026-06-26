/**
 * electron-builder config — CLIENT edition (theirs).
 * Search / sort / settings + license VERIFY only. Bundles ONLY the public key
 * so it can verify licenses but never issue them; the keygen IPC isn't even
 * registered in this edition.
 * Build with:  npm run dist:client
 *
 * PREREQUISITE: place your public key at  vendor-keys/vendor_public_key.pem
 * (the prep-build script checks for it). This MUST be the public half of the
 * exact keypair your Admin edition signs with, or client licenses won't verify.
 */
module.exports = {
  appId: 'tech.r2.noor.client',
  productName: 'Noor',
  directories: { output: 'dist-exe/client', buildResources: 'build' },
  files: ['dist/**/*', 'electron/**/*', 'index.html', 'package.json', 'assets/**/*'],
  // Native module must stay unpacked from the asar so its .node binary loads:
  asarUnpack: ['**/node_modules/better-sqlite3/**', 'assets/**/*'],
  extraMetadata: { edition: 'client' },
  // Bundle the public key as a resource; edition.js reads it from resourcesPath.
  extraResources: [{ from: 'vendor-keys/vendor_public_key.pem', to: 'vendor_public_key.pem' }],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'Noor-Setup-${version}.${ext}',
    icon: 'build/icon.ico',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    shortcutName: 'Noor',
  },
};
