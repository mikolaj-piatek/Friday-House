// Applies SQL migrations from a directory, in file-name order, once each.
// A released migration must never change: its checksum is stored and verified.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { Db } from './db.ts';

const NAME = /^\d{3}_[a-z0-9_]+\.sql$/;

export function ensureMigrationTable(db: Db): void {
  db.exec(`CREATE TABLE IF NOT EXISTS core_migrations (
    scope TEXT NOT NULL,
    name TEXT NOT NULL,
    checksum TEXT NOT NULL,
    applied_at TEXT NOT NULL,
    PRIMARY KEY (scope, name)
  )`);
}

// scope: 'core' or a module id. Returns names of newly applied migrations.
export function migrate(db: Db, scope: string, dir: string): string[] {
  ensureMigrationTable(db);
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const applied: string[] = [];
  for (const file of files) {
    if (!NAME.test(file)) {
      throw new Error(`Migration ${scope}/${file}: name must look like 001_description.sql`);
    }
    const sql = readFileSync(path.join(dir, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const row = db.get<{ checksum: string }>(
      'SELECT checksum FROM core_migrations WHERE scope = ? AND name = ?',
      scope,
      file,
    );
    if (row) {
      if (row.checksum !== checksum) {
        throw new Error(`Migration ${scope}/${file} was edited after being applied. Add a new migration instead.`);
      }
      continue;
    }
    db.transaction(() => {
      db.exec(sql);
      db.run(
        'INSERT INTO core_migrations (scope, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
        scope,
        file,
        checksum,
        new Date().toISOString(),
      );
    });
    applied.push(file);
  }
  return applied;
}
