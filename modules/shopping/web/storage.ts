// The queue and the saved list in IndexedDB.
import type { Op } from '../contract.ts';
import type { SavedList, Storage } from './engine.ts';

const DB_NAME = 'fh-shopping';
const OPS = 'ops'; // { id, userId, op }: changes waiting for sending
const KEPT = 'kept'; // at most one SavedList, under the key 'list'

let opening: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(OPS, { keyPath: 'id' });
      req.result.createObjectStore(KEPT);
    };
    req.onsuccess = () => {
      req.result.onclose = () => (opening = null); // closed by the browser; open again next time
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((err: unknown) => {
    opening = null;
    throw err;
  });
  return opening;
}

// Resolves after the transaction is complete, so a saved change is really saved.
async function run<T>(store: string, mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = use(tx.objectStore(store));
    tx.oncomplete = () => resolve(req ? req.result : (undefined as T));
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

type StoredOp = { id: string; userId: number; op: Op };

export const storage: Storage = {
  async ops(userId) {
    const all = await run<StoredOp[]>(OPS, 'readonly', (s) => s.getAll());
    return all.filter((o) => o.userId === userId).map((o) => o.op);
  },
  async addOp(userId, op) {
    await run(OPS, 'readwrite', (s) => s.put({ id: op.id, userId, op } satisfies StoredOp));
  },
  async removeOps(ids) {
    await run(OPS, 'readwrite', (s) => ids.forEach((id) => s.delete(id)));
  },
  saved: async () => (await run<SavedList | undefined>(KEPT, 'readonly', (s) => s.get('list'))) ?? null,
  async save(list) {
    await run(KEPT, 'readwrite', (s) => s.put(list, 'list'));
  },
  async forget() {
    await run(KEPT, 'readwrite', (s) => s.clear());
  },
};
