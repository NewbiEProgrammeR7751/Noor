/**
 * Pre-build guard + runtime config writer.
 *
 *   node scripts/prep-build.js <edition> [buildType]
 *     edition   : 'admin' | 'client'
 *     buildType : 'demo'  | 'pro'     (default: 'pro')
 *
 * For the CLIENT edition it verifies the public key is present.
 * For all editions it writes electron/buildConfig.js so the main
 * process knows the BUILD_TYPE at runtime (Vite's define only
 * reaches the renderer; the main process reads this file instead).
 */
const fs = require('fs');
const path = require('path');

const edition   = process.argv[2] || 'admin';
const buildType = process.argv[3] || process.env.BUILD_TYPE || 'pro';

// Write electron/buildConfig.js so main.js can read BUILD_TYPE.
const configPath = path.join(__dirname, '..', 'electron', 'buildConfig.js');
fs.writeFileSync(
  configPath,
  `'use strict';\nmodule.exports = { BUILD_TYPE: ${JSON.stringify(buildType)} };\n`,
  'utf8'
);
console.log(`  ✓ buildConfig.js written — BUILD_TYPE=${buildType}`);

if (edition === 'client') {
  const keyPath = path.join(__dirname, '..', 'vendor-keys', 'vendor_public_key.pem');
  if (!fs.existsSync(keyPath)) {
    console.error('\n  ✖ Cannot build the CLIENT edition: public key missing.');
    console.error(`    Expected: ${keyPath}`);
    console.error('    Copy your vendor_public_key.pem there first.\n');
    process.exit(1);
  }
  console.log('  ✓ Public key found — building client edition.');
} else {
  console.log('  ✓ Building admin edition.');
}
