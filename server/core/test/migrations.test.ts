import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../db.ts';
import { migrate } from '../migrations.ts';

function tempDir(): string {
  return mkdtempSync(path.join(tmpdir(), 'fh-mig-'));
}

test('applies migrations in order, once', () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, '001_init.sql'), 'CREATE TABLE demo_a (id INTEGER PRIMARY KEY);');
  writeFileSync(path.join(dir, '002_more.sql'), 'ALTER TABLE demo_a ADD COLUMN name TEXT;');
  const db = openDb(':memory:');
  assert.deepEqual(migrate(db, 'demo', dir), ['001_init.sql', '002_more.sql']);
  assert.deepEqual(migrate(db, 'demo', dir), []);
  db.run('INSERT INTO demo_a (name) VALUES (?)', 'x');
  assert.equal(db.get<{ name: string }>('SELECT name FROM demo_a')?.name, 'x');
  db.close();
});

test('refuses an edited, already applied migration', () => {
  const dir = tempDir();
  const file = path.join(dir, '001_init.sql');
  writeFileSync(file, 'CREATE TABLE demo_a (id INTEGER);');
  const db = openDb(':memory:');
  migrate(db, 'demo', dir);
  writeFileSync(file, 'CREATE TABLE demo_a (id INTEGER, extra TEXT);');
  assert.throws(() => migrate(db, 'demo', dir), /edited after being applied/);
  db.close();
});

test('a failing migration is rolled back and not recorded', () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, '001_bad.sql'), 'CREATE TABLE demo_a (id INTEGER); INSERT INTO nope VALUES (1);');
  const db = openDb(':memory:');
  assert.throws(() => migrate(db, 'demo', dir));
  assert.equal(db.get("SELECT name FROM sqlite_master WHERE name = 'demo_a'"), undefined);
  assert.equal(db.all('SELECT * FROM core_migrations').length, 0);
  db.close();
});

test('rejects badly named migration files', () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, 'init.sql'), 'SELECT 1;');
  const db = openDb(':memory:');
  assert.throws(() => migrate(db, 'demo', dir), /001_description/);
  db.close();
});

test('scopes are independent and a missing directory is fine', () => {
  const dir = tempDir();
  mkdirSync(path.join(dir, 'x'));
  writeFileSync(path.join(dir, 'x', '001_init.sql'), 'CREATE TABLE x_t (id INTEGER);');
  const db = openDb(':memory:');
  assert.deepEqual(migrate(db, 'x', path.join(dir, 'x')), ['001_init.sql']);
  assert.deepEqual(migrate(db, 'y', path.join(dir, 'missing')), []);
  db.close();
});

test('core migrations apply to an empty database', () => {
  const db = openDb(':memory:');
  const applied = migrate(db, 'core', fileURLToPath(new URL('../migrations/', import.meta.url)));
  assert.ok(applied.includes('001_init.sql'));
  db.close();
});

test('nested transactions roll back only the inner part', () => {
  const db = openDb(':memory:');
  db.exec('CREATE TABLE t (v INTEGER)');
  db.transaction(() => {
    db.run('INSERT INTO t VALUES (1)');
    assert.throws(() =>
      db.transaction(() => {
        db.run('INSERT INTO t VALUES (2)');
        throw new Error('inner');
      }),
    );
  });
  assert.deepEqual(db.all<{ v: number }>('SELECT v FROM t').map((r) => r.v), [1]);
  db.close();
});
