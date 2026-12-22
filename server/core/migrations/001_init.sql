-- Core key/value settings (e.g. lock timeout). Values are JSON text.
CREATE TABLE core_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
