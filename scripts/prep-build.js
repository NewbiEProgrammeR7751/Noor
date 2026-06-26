/**
 * Pre-build guard. For the CLIENT edition it verifies that the public key is
 * present, so you never accidentally ship a client build that can't verify
 * (or, worse, one missing its key). Run automatically by the dist scripts.
 */
const fs = require('fs');
const path = require('path');

const edition = process.argv[2];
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
