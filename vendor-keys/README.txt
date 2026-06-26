Put your vendor PUBLIC key here before building the CLIENT edition:

    vendor-keys/vendor_public_key.pem

This is the PUBLIC half of the keypair your Admin edition signs with. The
client build bundles it so installed clients can verify their license offline.

Where to get it:
  • If you used the Python tool: copy your existing vendor_public_key.pem here.
  • Otherwise: run the Admin edition once, then copy the public key from its
    user-data folder:
      Windows: %APPDATA%\Noor Admin\keys\vendor_public_key.pem

NEVER place vendor_private_key.pem in this folder — it must never ship to
clients. Only the public key belongs here.
