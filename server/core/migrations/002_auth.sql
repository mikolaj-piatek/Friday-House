-- Users, devices, sessions, per-module permissions and the audit log.
-- Timestamps are UTC ISO strings, so they compare correctly as text.
CREATE TABLE core_user (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- No row means level "none".
CREATE TABLE core_permission (
  user_id INTEGER NOT NULL REFERENCES core_user (id) ON DELETE CASCADE,
  module_id TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('read', 'write')),
  PRIMARY KEY (user_id, module_id)
);

CREATE TABLE core_device (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES core_user (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  code TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  -- A new PIN may be set until this moment (opened by a password login or an approval).
  pin_setup_until TEXT,
  pin_hash TEXT,
  pin_failures INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT
);
CREATE INDEX core_device_user ON core_device (user_id);

-- At most one session per device; locking deletes the row.
CREATE TABLE core_session (
  device_id INTEGER PRIMARY KEY REFERENCES core_device (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);

CREATE TABLE core_login_throttle (
  login TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  blocked_until TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Names are stored as text, so entries survive deleting a user.
CREATE TABLE core_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL
);
