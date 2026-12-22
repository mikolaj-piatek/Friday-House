import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderMap } from '../generate-map.ts';
import type { ServerModule } from '../../server/core/api.ts';

test('map lists routes, tables and events of each module', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'fh-map-'));
  writeFileSync(path.join(dir, '001_init.sql'), 'CREATE TABLE demo_item (id INTEGER);');
  const demo: ServerModule = {
    manifest: {
      id: 'demo',
      name: 'Demo',
      icon: 'box',
      levels: ['read', 'write'],
      routes: [{ method: 'POST', path: '/items', level: 'write', summary: 'Dodaj | pozycję' }],
      events: { emits: [{ name: 'demo.added', payload: '{ id }', summary: 'dodano' }], listens: [] },
    },
    migrations: pathToFileURL(dir + '/'),
    register: () => {},
  };
  const other: ServerModule = {
    manifest: { ...demo.manifest, id: 'other', routes: [], events: { emits: [], listens: ['demo.added'] } },
    migrations: pathToFileURL(path.join(dir, 'none') + '/'),
    register: () => {},
  };
  const md = renderMap([other, demo], path.join(dir, 'none'));
  assert.match(md, /\| POST \| `\/api\/m\/demo\/items` \| write \| Dodaj \\\| pozycję \|/);
  assert.match(md, /Tabele: `demo_item`/);
  assert.match(md, /\| `demo.added` \| demo \| other \|/);
  assert.ok(md.indexOf('### demo') < md.indexOf('### other'), 'sorted by id');
});

test('map with no modules is stable', () => {
  const a = renderMap([], '/nonexistent');
  assert.equal(a, renderMap([], '/nonexistent'));
  assert.match(a, /Brak zarejestrowanych modułów/);
});
