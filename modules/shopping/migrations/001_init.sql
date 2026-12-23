-- Ids come from the browser (UUID). Times are UTC ISO; '' means "never".
-- Each time belongs to one independent change, and the latest change wins (see store.ts).
-- Removed rows stay, so that a late change from an offline device can be compared with them.
CREATE TABLE shopping_list (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  removed_at TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE shopping_item (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES shopping_list (id),
  name TEXT NOT NULL,
  quantity TEXT NOT NULL,
  category TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  done_at TEXT NOT NULL DEFAULT '',
  removed_at TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE INDEX shopping_item_list ON shopping_item (list_id);

-- Operations already applied: repeating one changes nothing.
CREATE TABLE shopping_op (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
) STRICT;

-- Names used before, for suggestions. name_key is the name in lower case.
CREATE TABLE shopping_history (
  name_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  uses INTEGER NOT NULL,
  last_used_at TEXT NOT NULL
) STRICT;
