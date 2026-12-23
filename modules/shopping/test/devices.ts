// Test devices: the real queue (web/engine.ts) with memory instead of IndexedDB and a switchable network.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Client, World } from '../../../server/core/test/api.ts';
import type { Op, State, SyncAnswer } from '../contract.ts';
import { createEngine, type Level, type SavedList, type Storage } from '../web/engine.ts';

export const STATE = '/api/m/shopping/state';
export const SYNC = '/api/m/shopping/sync';

export function memoryStorage() {
  const ops = new Map<string, { userId: number; op: Op }>();
  let kept: SavedList | null = null;
  const storage: Storage = {
    ops: async (userId) => [...ops.values()].filter((o) => o.userId === userId).map((o) => o.op),
    addOp: async (userId, op) => void ops.set(op.id, { userId, op }),
    removeOps: async (ids) => ids.forEach((id) => ops.delete(id)),
    saved: async () => kept,
    save: async (list) => void (kept = structuredClone(list)),
    forget: async () => void (kept = null),
  };
  return storage;
}

type Network = 'on' | 'off' | 'lost-answer'; // lost-answer: the server got it, the phone does not know

export function device(world: World, client: Client, options: { storage?: Storage; clockError?: number; userId?: number } = {}) {
  const net = { mode: 'on' as Network };
  async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
    if (net.mode === 'off') throw Object.assign(new Error('offline'), { status: 0 });
    const r = await client.call(method, url, body);
    if (net.mode === 'lost-answer') throw Object.assign(new Error('timeout'), { status: 0 });
    if (r.status >= 400) throw Object.assign(new Error(r.data.error), { status: r.status });
    return r.data as T;
  }
  const storage = options.storage ?? memoryStorage();
  const engine = createEngine({
    userId: options.userId ?? 1,
    storage,
    transport: { state: () => call<State>('GET', STATE), sync: (ops) => call<SyncAnswer>('POST', SYNC, { ops }) },
    now: () => world.now() + (options.clockError ?? 0),
    newId: randomUUID,
  });
  engine.connect('write' as Level);
  return {
    engine,
    net,
    storage,
    state(): State {
      const { state } = engine.view();
      assert.ok(state, 'no state loaded');
      return state;
    },
    item(name: string) {
      return this.state().items.find((i) => i.name === name);
    },
    async list(name: string): Promise<string> {
      const listId = randomUUID();
      await engine.change({ type: 'list.save', listId, name });
      await engine.sync();
      return listId;
    },
    async add(listId: string, name: string, quantity = ''): Promise<string> {
      const itemId = randomUUID();
      await engine.change({ type: 'item.save', itemId, listId, name, quantity, category: 'other' });
      await engine.sync();
      return itemId;
    },
    async edit(itemId: string, quantity: string): Promise<void> {
      const i = this.state().items.find((x) => x.id === itemId)!;
      await engine.change({ type: 'item.save', itemId, listId: i.listId, name: i.name, quantity, category: i.category });
      await engine.sync();
    },
    async done(itemId: string, done = true): Promise<void> {
      await engine.change({ type: 'item.done', itemId, done });
      await engine.sync();
    },
    async remove(itemId: string): Promise<void> {
      await engine.change({ type: 'item.remove', itemId });
      await engine.sync();
    },
    async online(): Promise<void> {
      net.mode = 'on';
      await engine.sync();
    },
  };
}
