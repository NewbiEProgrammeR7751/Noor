/**
 * ============================================================================
 *  NOOR — EDITION RESOLVER  ·  electron/edition.js
 * ============================================================================
 *  Noor ships in two editions from ONE codebase:
 *
 *    • admin   (yours)   — full control: the Licensing/keygen tab, signs
 *                          licenses with the RSA *private* key.
 *    • client  (theirs)  — search / sort / settings only. Ships ONLY the
 *                          public key, can VERIFY a license but can never
 *                          issue one. The keygen IPC is not even registered.
 *
 *  How the edition is decided
 *  --------------------------
 *    1. process.env.NOOR_EDITION  ('admin' | 'client')  — used in dev.
 *    2. The packaged app's package.json `edition` field, which electron-builder
 *       injects at build time via `extraMetadata.edition` (see the two
 *       electron-builder.*.js configs).
 *    3. Default 'admin' when running unpackaged with nothing set.
 *
 *  Why this is the safe design
 *  ---------------------------
 *    The private key is NEVER bundled into either binary. The admin edition
 *    reads it from the user-data folder on your machine (generated on first
 *    run, or your existing Python PEMs dropped in). The client binary only
 *    ever contains the public key, so even if a client decompiles it, there is
 *    no secret capable of forging a license inside it.
 * ============================================================================
 */

'use strict';

const { app } = require('electron');
const path = require('path');

function resolveEdition() {
  const env = process.env.NOOR_EDITION;
  if (env === 'admin' || env === 'client') return env;
  try {
    // In a packaged app this is the package.json inside app.asar, where
    // electron-builder has injected the `edition` field.
    // eslint-disable-next-line global-require, import/no-unresolved
    const pkg = require('../package.json');
    if (pkg.edition === 'admin' || pkg.edition === 'client') return pkg.edition;
  } catch {
    /* ignore */
  }
  return 'admin';
}

/**
 * Where the CLIENT edition finds its bundled public key.
 *   • packaged: <resources>/vendor_public_key.pem  (electron-builder extraResources)
 *   • dev:      ./vendor-keys/vendor_public_key.pem
 */
function clientPublicKeyPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'vendor_public_key.pem');
  return path.join(__dirname, '..', 'vendor-keys', 'vendor_public_key.pem');
}

module.exports = { resolveEdition, clientPublicKeyPath };
