import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkBoundaries, type Violation } from '../check-boundaries.ts';

// Builds a tiny fake repo with two valid modules: alpha and beta.
function fixture(extra: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), 'fh-bound-'));
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ dependencies: { preact: '1.0.0' } }),
    'CLAUDE.md': '# root\n',
    'server/core/api.ts': 'export const x = 1;\n',
    'server/core/db.ts': "import { DatabaseSync } from 'node:sqlite';\n",
    'web/core/api.ts': 'export const y = 1;\n',
    'server/core/migrations/001_init.sql': 'CREATE TABLE core_settings (k TEXT);\n',
  };
  for (const id of ['alpha', 'beta']) {
    files[`modules/${id}/CLAUDE.md`] = `# ${id}\n`;
    files[`modules/${id}/contract.ts`] = 'export type T = { a: string };\n';
    files[`modules/${id}/manifest.ts`] = "import type { ModuleManifest } from '../../server/core/api.ts';\n";
    files[`modules/${id}/server.ts`] = [
      "import { log } from '../../server/core/api.ts';",
      "import { manifest } from './manifest.ts';",
      "import { readFileSync } from 'node:fs';",
      `const q = 'SELECT * FROM ${id}_item WHERE id = ?';`,
      '// import { x } from "../other/server.ts";',
      '',
    ].join('\n');
    files[`modules/${id}/migrations/001_init.sql`] =
      `CREATE TABLE ${id}_item (id INTEGER PRIMARY KEY);\nCREATE INDEX ${id}_item_idx ON ${id}_item (id);\n`;
    files[`modules/${id}/web/index.tsx`] = "import { http } from '../../../web/core/api.ts';\nimport { h } from 'preact';\n";
  }
  for (const [rel, text] of Object.entries({ ...files, ...extra })) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

function rules(v: Violation[]): string[] {
  return v.map((x) => `${x.rule}:${x.file}`);
}

test('a clean repository passes', () => {
  assert.deepEqual(checkBoundaries(fixture()), []);
});

test('rule 1: importing another module fails', () => {
  const root = fixture({ 'modules/alpha/server.ts': "import { x } from '../beta/server.ts';\n" });
  assert.deepEqual(rules(checkBoundaries(root)), ['1:modules/alpha/server.ts']);
});

test('rule 1: only module tests may import the core test API', () => {
  const src = "import { startWorld } from '../../../server/core/test/api.ts';\n";
  assert.deepEqual(checkBoundaries(fixture({ 'modules/alpha/test/a.test.ts': src })), []);
  const root = fixture({ 'modules/alpha/web/a.ts': src });
  assert.deepEqual(rules(checkBoundaries(root)), ['1:modules/alpha/web/a.ts']);
});

test('rule 1: importing a non-public core file fails', () => {
  const root = fixture({
    'modules/alpha/server.ts': "import { openDb } from '../../server/core/db.ts';\n",
    'modules/alpha/web/index.tsx': "import { http } from '../../../web/core/http.ts';\n",
  });
  assert.deepEqual(rules(checkBoundaries(root)).sort(), ['1:modules/alpha/server.ts', '1:modules/alpha/web/index.tsx']);
});

test('rule 1: dynamic imports and dev-only packages are caught', () => {
  const root = fixture({
    'modules/alpha/server.ts': "const m = await import('../beta/server.ts');\nimport 'vite';\n",
  });
  assert.equal(checkBoundaries(root).length, 2);
});

test('rule 3: creating a table without own prefix fails', () => {
  const root = fixture({ 'modules/alpha/migrations/002_x.sql': 'CREATE TABLE items (id INTEGER);\n' });
  assert.deepEqual(rules(checkBoundaries(root)), ['3:modules/alpha/migrations/002_x.sql']);
});

test('rule 3: reading another module or core table fails', () => {
  const root = fixture({
    'modules/alpha/server.ts': "const q = 'SELECT * FROM beta_item JOIN core_settings ON 1';\n",
    'modules/alpha/migrations/002_x.sql': 'create table alpha_y (id integer references beta_item(id));\n',
  });
  const v = checkBoundaries(root);
  assert.equal(v.filter((x) => x.rule === '3').length, 3);
});

test('rule 3: core migrations may create only core_ tables', () => {
  const root = fixture({ 'server/core/migrations/002_x.sql': 'CREATE TABLE users (id INTEGER);\n' });
  assert.deepEqual(rules(checkBoundaries(root)), ['3:server/core/migrations/002_x.sql']);
});

test('rule 4: core importing a module fails', () => {
  const root = fixture({ 'server/core/x.ts': "import { a } from '../../modules/alpha/server.ts';\n" });
  assert.deepEqual(rules(checkBoundaries(root)), ['4:server/core/x.ts']);
});

test('rule 5: files over 300 lines fail', () => {
  const root = fixture({ 'modules/alpha/server.ts': 'const a = 1;\n'.repeat(301) });
  assert.deepEqual(rules(checkBoundaries(root)), ['5:modules/alpha/server.ts']);
  assert.deepEqual(checkBoundaries(fixture({ 'modules/alpha/server.ts': 'const a = 1;\n'.repeat(300) })), []);
});

test('CLAUDE.md limits: 120 lines root, 60 lines elsewhere', () => {
  const root = fixture({ 'CLAUDE.md': 'x\n'.repeat(121), 'modules/beta/CLAUDE.md': 'x\n'.repeat(61) });
  assert.deepEqual(rules(checkBoundaries(root)).sort(), ['claude-md:CLAUDE.md', 'claude-md:modules/beta/CLAUDE.md']);
});

test('node:sqlite outside db.ts fails', () => {
  const root = fixture({ 'server/core/other.ts': "import { DatabaseSync } from 'node:sqlite';\n" });
  assert.deepEqual(rules(checkBoundaries(root)), ['db:server/core/other.ts']);
});

test('a module missing required files fails', () => {
  const root = fixture({ 'modules/gamma/server.ts': '\n' });
  const v = rules(checkBoundaries(root));
  assert.ok(v.includes('structure:modules/gamma/CLAUDE.md'));
  assert.ok(v.includes('structure:modules/gamma/manifest.ts'));
});

test('contract.ts must not import anything', () => {
  const root = fixture({ 'modules/alpha/contract.ts': "import type { Db } from '../../server/core/api.ts';\n" });
  assert.deepEqual(rules(checkBoundaries(root)), ['contract:modules/alpha/contract.ts']);
});
