// Two devices without a connection: their changes must merge without duplicates or losses.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { startWorld, type Client, type World } from '../../../server/core/test/api.ts';
import { serverModule } from '../server.ts';
import { device, memoryStorage } from './devices.ts';

let w: World;
let ala: Client;
let ola: Client;

beforeEach(async () => {
  w = await startWorld([serverModule]);
  ala = await w.admin();
  await w.addUser(ala, 'ola', 'admin');
  ola = (await w.approved(ala, 'ola')).c;
});
afterEach(() => w.close());

const names = (items: { name: string }[]) => items.map((i) => i.name).sort();

// Two devices that both know one list with one product.
async function pair() {
  const a = device(w, ala);
  const b = device(w, ola);
  const list = await a.list('Dom');
  const milk = await a.add(list, 'Mleko', '1 l');
  await b.engine.sync();
  a.net.mode = 'off';
  b.net.mode = 'off';
  w.advance(1);
  return { a, b, list, milk };
}

test('changes made offline on two devices merge without duplicates', async () => {
  const { a, b, list, milk } = await pair();
  await a.add(list, 'Chleb');
  await a.done(milk);
  await b.add(list, 'Masło');
  await b.add(list, 'Jajka', '10');
  assert.deepEqual(names(a.state().items), ['Chleb', 'Mleko'], 'own changes are visible at once');
  assert.equal(a.engine.view().offline, true);
  assert.equal(a.engine.view().waiting, 2);

  await a.online();
  await b.online();
  await a.engine.sync();
  assert.deepEqual(names(a.state().items), ['Chleb', 'Jajka', 'Masło', 'Mleko']);
  assert.deepEqual(a.state().items, b.state().items);
  assert.equal(b.item('Mleko')!.done, true);
  assert.equal(a.engine.view().waiting, 0);
  assert.equal(a.engine.view().offline, false);
});

test('a lost answer and a restart: sending the queue again changes nothing', async () => {
  const { a, b, list } = await pair();
  await a.add(list, 'Chleb');
  a.net.mode = 'lost-answer';
  await a.engine.sync();
  assert.equal(a.engine.view().waiting, 1, 'the device does not know that the server has it');

  await b.online();
  w.advance(1);
  await b.edit(b.item('Chleb')!.id, '2');

  const restarted = device(w, ala, { storage: a.storage });
  await restarted.engine.sync();
  assert.equal(restarted.engine.view().waiting, 0);
  assert.deepEqual(names(restarted.state().items), ['Chleb', 'Mleko']);
  assert.equal(restarted.item('Chleb')!.quantity, '2', 'the repeated operation did not undo a later change');
  assert.equal(restarted.state().suggestions.filter((s) => s.name === 'Chleb').length, 1);
});

test('conflict: the last change wins, whatever the order of sending', async () => {
  for (const laterFirst of [true, false]) {
    const { a, b, milk } = await pair();
    await a.edit(milk, '2 l');
    w.advance(1);
    await b.edit(milk, '3 l');
    for (const d of laterFirst ? [b, a] : [a, b]) await d.online();
    await a.engine.sync();
    const quantity = (d: typeof a) => d.state().items.find((i) => i.id === milk)!.quantity;
    assert.deepEqual([quantity(a), quantity(b)], ['3 l', '3 l']);
  }
});

test('ticking and a later edit of the same product are both kept', async () => {
  const { a, b, milk } = await pair();
  await a.done(milk);
  w.advance(1);
  await b.edit(milk, '3 l');
  await b.online();
  await a.online();
  assert.deepEqual({ done: a.item('Mleko')!.done, quantity: a.item('Mleko')!.quantity }, { done: true, quantity: '3 l' });
});

test('removing: loses with a later edit or un-ticking, wins with an earlier one', async () => {
  const later = await pair();
  await later.a.remove(later.milk);
  w.advance(1);
  await later.b.done(later.milk, false);
  await later.b.online();
  await later.a.online();
  assert.ok(later.a.item('Mleko'), 'needed again after the removal');

  const earlier = await pair();
  await earlier.b.edit(earlier.milk, '5 l');
  w.advance(1);
  await earlier.a.remove(earlier.milk);
  await earlier.a.online();
  await earlier.b.online();
  assert.equal(earlier.b.state().items.some((i) => i.id === earlier.milk), false);
});

test('a product added offline to a list removed meanwhile is not lost', async () => {
  const { a, b, list } = await pair();
  await a.engine.change({ type: 'list.remove', listId: list });
  await a.online();
  assert.equal(a.state().lists.length, 0);
  w.advance(1);
  await b.add(list, 'Ser');
  await b.online();
  assert.equal(b.state().lists[0]!.name, 'Dom');
  assert.ok(b.item('Ser'));
});

test('a wrong clock on a device neither loses its changes nor wins forever', async () => {
  const HOUR = 3_600_000;
  const right = device(w, ala);
  const slow = device(w, ola, { clockError: -HOUR });
  const fast = device(w, ola, { clockError: 5 * HOUR });
  const list = await right.list('Dom');
  const milk = await right.add(list, 'Mleko', '1');
  for (const d of [slow, fast]) await d.engine.sync();
  for (const [i, d] of [fast, slow, right].entries()) {
    w.advance(1);
    await d.edit(milk, `zmiana ${i}`);
    assert.equal(d.item('Mleko')!.quantity, `zmiana ${i}`);
  }
  const future = { id: crypto.randomUUID(), at: '2099-01-01T00:00:00.000Z', type: 'list.save', listId: list, name: 'Przyszłość' };
  await w.ok(ala.call('POST', '/api/m/shopping/sync', { ops: [future] }));
  w.advance(1);
  await right.engine.sync();
  await right.engine.change({ type: 'list.save', listId: list, name: 'Teraz' });
  await right.engine.sync();
  assert.equal(right.state().lists[0]!.name, 'Teraz');
});

test('a long queue goes out in parts', async () => {
  const { a, b, list } = await pair();
  for (let i = 0; i < 120; i++) await a.add(list, `Produkt ${i}`);
  await a.online();
  await b.online();
  assert.equal(a.engine.view().waiting, 0);
  assert.equal(b.state().items.length, 121);
});

test('the list stays on the device only with consent, and only for the same person', async () => {
  const storage = memoryStorage();
  const a = device(w, ala, { storage });
  const list = await a.list('Dom');
  assert.equal(await storage.saved(), null, 'off by default');
  await a.engine.setKeepOffline(true);
  await a.add(list, 'Chleb');

  const cold = device(w, ala, { storage });
  cold.net.mode = 'off';
  await cold.engine.sync();
  assert.ok(cold.item('Chleb'), 'visible after a restart without a connection');

  await cold.engine.setKeepOffline(false);
  assert.equal(await storage.saved(), null);

  await a.engine.setKeepOffline(true);
  await a.engine.change({ type: 'item.save', itemId: crypto.randomUUID(), listId: list, name: 'Ser', quantity: '', category: 'dairy' });
  const other = device(w, ola, { storage, userId: 2 });
  await other.engine.opened;
  assert.equal(await storage.saved(), null, "another person's list is removed");
  assert.equal(other.engine.view().state, null);
});
