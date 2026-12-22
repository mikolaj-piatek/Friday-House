-- Fingerprint or face unlock (WebAuthn). At most one passkey per device; the PIN always stays.
CREATE TABLE core_passkey (
  device_id INTEGER PRIMARY KEY REFERENCES core_device (id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

-- One-time challenge waiting for the browser's answer. A new one replaces the previous one.
CREATE TABLE core_passkey_challenge (
  device_id INTEGER PRIMARY KEY REFERENCES core_device (id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'unlock')),
  challenge TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
