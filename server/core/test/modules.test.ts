import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb } from '../db.ts';
import { createRouter } from '../router.ts';
import { createEventBus } from '../events.ts';
import { registerModules, type ModuleManifest, type ServerModule } from '../modules.ts';

const emptyDir = pathToFileURL(mkdtempSync(path.join(tmpdir(), 'fh-mod-')) + '/');

function manifest(over: Partial<ModuleManifest> = {}): ModuleManifest {
  return {
    id: 'demo',
    name: 'Demo',
    icon: 'box',
    levels: ['read', 'write'],
    routes: [{ method: 'GET', path: '/items', level: 'read', summary: 'list' }],
    events: { emits: [{ name: 'demo.changed', payload: '{ id }', summary: 'x' }], listens: [] },
    ...over,
  };
}

function setup(mods: ServerModule[]) {
  const db = openDb(':memory:');
  const router = createRouter();
  const bus = createEventBus();
  registerModules(mods, { db, bus, router, live: { changed() {} }, now: Date.now });
  return { db, router, bus };
}

test('registers declared routes under /api/m/<id>', () => {
  const { router } = setup([{ manifest: manifest(), migrations: emptyDir, register: (c) => c.route('GET', '/items', () => []) }]);
  const m = router.match('GET', '/api/m/demo/items');
  assert.ok(m && m !== 'method');
  assert.deepEqual(m.guard, { kind: 'module', moduleId: 'demo', level: 'read' });
});

test('server refuses a route without a permission level', () => {
  const bad = manifest({ routes: [{ method: 'GET', path: '/items', summary: 'x' } as never] });
  assert.throws(() => setup([{ manifest: bad, migrations: emptyDir, register: () => {} }]), /no permission level/);
});

test('a data-changing route must require write', () => {
  const bad = manifest({ routes: [{ method: 'POST', path: '/items', level: 'read', summary: 'x' }] });
  assert.throws(() => setup([{ manifest: bad, migrations: emptyDir, register: () => {} }]), /needs level write/);
});

test('undeclared handler and missing handler are both errors', () => {
  assert.throws(
    () => setup([{ manifest: manifest(), migrations: emptyDir, register: (c) => c.route('GET', '/other', () => 1) }]),
    /not declared/,
  );
  assert.throws(() => setup([{ manifest: manifest(), migrations: emptyDir, register: () => {} }]), /has no handler/);
});

test('duplicate and reserved ids are rejected', () => {
  const ok: ServerModule = { manifest: manifest(), migrations: emptyDir, register: (c) => c.route('GET', '/items', () => 1) };
  assert.throws(() => setup([ok, ok]), /Duplicate module id/);
  assert.throws(() => setup([{ manifest: manifest({ id: 'core', routes: [] }), migrations: emptyDir, register: () => {} }]), /reserved/);
});

test('events: only declared names may be emitted or heard', async () => {
  let heard: unknown = null;
  const emitter: ServerModule = {
    manifest: manifest({ routes: [] }),
    migrations: emptyDir,
    register: (c) => {
      assert.throws(() => c.events.emit('demo.other', {}), /undeclared/);
      setTimeout(() => void c.events.emit('demo.changed', { id: 1 }), 0);
    },
  };
  const listener: ServerModule = {
    manifest: manifest({ id: 'other', routes: [], events: { emits: [], listens: ['demo.changed'] } }),
    migrations: emptyDir,
    register: (c) => {
      assert.throws(() => c.events.on('x.y', () => {}), /undeclared/);
      c.events.on('demo.changed', (p) => {
        heard = p;
      });
    },
  };
  setup([emitter, listener]);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(heard, { id: 1 });
});

test('event prefix must match module id', () => {
  const bad = manifest({ routes: [], events: { emits: [{ name: 'x.changed', payload: '', summary: '' }], listens: [] } });
  assert.throws(() => setup([{ manifest: bad, migrations: emptyDir, register: () => {} }]), /must start with "demo\."/);
});
