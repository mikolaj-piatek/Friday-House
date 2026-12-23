// Permissions, validation and suggestions.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startWorld, type Client, type World } from '../../../server/core/test/api.ts';
import type { SyncAnswer } from '../contract.ts';
import { serverModule } from '../server.ts';
import { device, STATE, SYNC } from './devices.ts';

let w: World;
let ala: Client;

beforeEach(async () => {
  w = await startWorld([serverModule]);
  ala = await w.admin();
});
afterEach(() => w.close());

const listOp = (over: object = {}) => ({
  id: randomUUID(), at: new Date(w.now()).toISOString(), type: 'list.save', listId: randomUUID(), name: 'Dom', ...over,
});

test('levels: none sees nothing, read cannot change, write can', async () => {
  const { id } = await w.addUser(ala, 'ola');
  const { c } = await w.approved(ala, 'ola');
  const setLevel = (level: string) => w.ok(ala.call('PUT', `/api/admin/users/${id}/permissions/shopping`, { level }));
  const both = async () => [
    (await c.call('GET', STATE)).status,
    (await c.call('POST', SYNC, { ops: [listOp()] })).status,
  ];
  assert.deepEqual(await both(), [403, 403]);
  await setLevel('read');
  assert.deepEqual(await both(), [200, 403]);
  await setLevel('write');
  assert.deepEqual(await both(), [200, 200]);
  assert.equal((await w.client().call('GET', STATE)).status, 401);
});

test('losing access: unsent changes stay, the saved list goes away', async () => {
  const { id } = await w.addUser(ala, 'ola');
  const { c } = await w.approved(ala, 'ola');
  const setLevel = (level: string) => w.ok(ala.call('PUT', `/api/admin/users/${id}/permissions/shopping`, { level }));
  await setLevel('write');
  const d = device(w, c, { userId: id });
  await d.list('Dom');
  await d.engine.setKeepOffline(true);

  await setLevel('read');
  await d.list('Działka');
  assert.equal(d.engine.view().waiting, 1);
  assert.match(d.engine.view().problem!, /uprawnień/);
  assert.equal(d.state().lists.length, 2);

  await setLevel('none');
  await d.engine.sync();
  assert.equal(d.engine.view().state, null);
  assert.equal(await d.storage.saved(), null);

  await setLevel('read');
  await d.engine.discardQueue();
  assert.deepEqual(d.state().lists.map((l) => l.name), ['Dom']);
  assert.equal(d.engine.view().problem, null);
});

test('one invalid operation is rejected, the rest is saved', async () => {
  const good = listOp();
  const bad = [
    listOp({ name: '  ' }),
    listOp({ name: 'x'.repeat(61) }),
    listOp({ listId: "'; DROP TABLE shopping_list" }),
    listOp({ at: 'yesterday' }),
    listOp({ type: 'list.explode' }),
    { ...listOp(), type: 'item.save', itemId: randomUUID(), listId: randomUUID(), name: 'Ser', quantity: '', category: 'dairy' },
    { ...listOp(), type: 'item.save', itemId: randomUUID(), listId: good.listId, name: 'Ser', quantity: '', category: 'cheese' },
    { ...listOp(), type: 'item.done', itemId: randomUUID(), done: 'yes' },
  ];
  const answer = await w.ok<SyncAnswer>(ala.call('POST', SYNC, { ops: [...bad, null, good] }));
  assert.deepEqual(answer.rejected.map((r) => r.id), [...bad.map((o) => o.id), '']);
  assert.deepEqual(answer.state.lists, [{ id: good.listId, name: 'Dom' }]);
  assert.deepEqual(answer.state.items, []);

  for (const body of [{}, { ops: 'x' }, { ops: Array.from({ length: 51 }, () => listOp()) }]) {
    assert.equal((await ala.call('POST', SYNC, body)).status, 400);
  }
});

test('suggestions: most used first, one per name, with the last category', async () => {
  const d = device(w, ala);
  const list = await d.list('Dom');
  await d.add(list, 'Chleb');
  await d.add(list, 'Żurek');
  const id = await d.add(list, 'żurek');
  await d.engine.change({ type: 'item.save', itemId: id, listId: list, name: 'żurek', quantity: '2', category: 'dry' });
  await d.remove(id);
  assert.deepEqual(d.state().suggestions, [
    { name: 'żurek', category: 'dry' },
    { name: 'Chleb', category: 'other' },
  ]);
});
