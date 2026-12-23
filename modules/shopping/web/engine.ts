// The offline queue: every change is saved on the device first, shown at once and sent when
// possible. No browser APIs here, so tests run this exact code (test/offline.test.ts).
import { LIMITS, type Change, type Op, type State, type SyncAnswer } from '../contract.ts';

export type Level = 'none' | 'read' | 'write';

// The list kept on the device for viewing without a PIN. Exists only with the user's consent.
export type SavedList = { userId: number; level: Level; offsetMs: number; state: State };

export type Storage = {
  ops(userId: number): Promise<Op[]>;
  addOp(userId: number, op: Op): Promise<void>;
  removeOps(ids: string[]): Promise<void>;
  saved(): Promise<SavedList | null>;
  save(list: SavedList): Promise<void>;
  forget(): Promise<void>;
};

// Errors carry the HTTP `status`; 0 means no connection.
export type Transport = { state(): Promise<State>; sync(ops: Op[]): Promise<SyncAnswer> };

export type EngineOptions = {
  userId: number;
  storage: Storage;
  transport: Transport;
  now?: () => number;
  newId?: () => string;
};

// Shows waiting changes on top of the last state from the server.
export function applyChanges(state: State, changes: readonly Change[]): State {
  let { lists, items } = state;
  for (const c of changes) {
    if (c.type === 'list.save') {
      const list = { id: c.listId, name: c.name };
      lists = lists.some((l) => l.id === c.listId) ? lists.map((l) => (l.id === c.listId ? list : l)) : [...lists, list];
    } else if (c.type === 'list.remove') {
      lists = lists.filter((l) => l.id !== c.listId);
      items = items.filter((i) => i.listId !== c.listId);
    } else if (c.type === 'item.save') {
      const old = items.find((i) => i.id === c.itemId);
      const item = {
        id: c.itemId, listId: c.listId, name: c.name, quantity: c.quantity, category: c.category, done: old?.done ?? false,
      };
      items = old ? items.map((i) => (i === old ? item : i)) : [...items, item];
    } else if (c.type === 'item.done') {
      items = items.map((i) => (i.id === c.itemId ? { ...i, done: c.done } : i));
    } else {
      items = items.filter((i) => i.id !== c.itemId);
    }
  }
  return { ...state, lists, items };
}

function statusOf(err: unknown): number {
  return err && typeof err === 'object' && 'status' in err && typeof err.status === 'number' ? err.status : -1;
}

export function createEngine({ userId, storage, transport, now = Date.now, newId = () => crypto.randomUUID() }: EngineOptions) {
  let level: Level = 'none';
  let connected = false; // may talk to the server: the app is unlocked
  let server: State | null = null;
  let queue: Op[] = [];
  let offsetMs = 0; // server clock minus device clock
  let lastAt = 0;
  let keepOffline = false;
  let offline = false;
  let problem: string | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  const opened = (async () => {
    const [ops, saved] = await Promise.all([storage.ops(userId), storage.saved()]);
    queue = ops.sort((a, b) => (a.at < b.at ? -1 : 1));
    lastAt = Math.max(lastAt, Date.parse(queue.at(-1)?.at ?? '') || 0);
    if (saved && saved.userId !== userId) await storage.forget();
    else if (saved) {
      keepOffline = true;
      level = level === 'none' ? saved.level : level;
      server = saved.state;
      offsetMs = saved.offsetMs;
      lastAt = Math.max(lastAt, Date.parse(saved.state.now));
    }
  })()
    .catch(() => {
      problem = 'Pamięć tego urządzenia jest niedostępna. Zmiany działają tylko z połączeniem.';
    })
    .then(notify);

  async function saveOffline(): Promise<void> {
    if (keepOffline && server) await storage.save({ userId, level, offsetMs, state: server });
  }

  function accept(state: State): void {
    server = state;
    offline = false;
    const serverNow = Date.parse(state.now);
    offsetMs = serverNow - now();
    lastAt = Math.max(lastAt, serverNow);
    // A full disk must not stop the exchange with the server.
    saveOffline().catch(() => {});
  }

  async function exchange(): Promise<void> {
    await opened;
    do {
      again = false;
      const batch = queue.slice(0, LIMITS.opsPerRequest);
      if (batch.length === 0) {
        accept(await transport.state());
        problem = null;
      } else {
        const answer = await transport.sync(batch);
        const sent = new Set(batch.map((o) => o.id));
        queue = queue.filter((o) => !sent.has(o.id));
        accept(answer.state);
        const first = answer.rejected[0];
        problem = first ? `Nie zapisano zmiany. ${first.error}` : null;
        // If this fails, they are sent again later, which changes nothing.
        await storage.removeOps([...sent]).catch(() => {});
      }
      notify();
    } while (connected && (queue.length > 0 || again));
  }

  async function handleFailure(err: unknown): Promise<void> {
    const status = statusOf(err);
    if (status === 0 || status >= 500) {
      offline = true;
      return;
    }
    problem = err instanceof Error ? err.message : 'Coś poszło nie tak. Spróbuj ponownie za chwilę.';
    if (status !== 403) return;
    // The right to write or to see the lists was taken away.
    try {
      accept(await transport.state());
    } catch (again403) {
      if (statusOf(again403) !== 403) return;
      server = null;
      await forget();
    }
  }

  // One exchange at a time; a call during an exchange repeats it afterwards.
  function sync(): Promise<void> {
    if (!connected) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = exchange()
      .catch(handleFailure)
      .finally(() => {
        running = null;
        notify();
      });
    return running;
  }

  async function change(c: Change): Promise<void> {
    await opened;
    // Later than everything seen so far, even when this device's clock is wrong.
    lastAt = Math.max(now() + offsetMs, lastAt + 1);
    const op: Op = { ...c, id: newId(), at: new Date(lastAt).toISOString() };
    queue = [...queue, op];
    notify();
    try {
      await storage.addOp(userId, op);
    } catch {
      problem = 'Nie udało się zapisać zmiany na tym urządzeniu. Nie zamykaj aplikacji, dopóki zmiana się nie wyśle.';
      notify();
    }
    void sync();
  }

  async function forget(): Promise<void> {
    keepOffline = false;
    await storage.forget();
    notify();
  }

  return {
    userId,
    opened,
    sync,
    change,
    forget,
    connect(as: Level): void {
      level = as;
      connected = true;
    },
    disconnect(): void {
      connected = false;
    },
    async setKeepOffline(on: boolean): Promise<void> {
      if (!on) return forget();
      keepOffline = true;
      await saveOffline();
      notify();
    },
    // Gives up on changes that cannot be sent (e.g. the right to write was taken away).
    async discardQueue(): Promise<void> {
      const ids = queue.map((o) => o.id);
      queue = [];
      problem = null;
      await storage.removeOps(ids);
      await sync();
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    view: () => ({
      state: server && applyChanges(server, queue),
      level,
      connected,
      waiting: queue.length,
      offline,
      problem,
      keepOffline,
    }),
  };
}

export type Engine = ReturnType<typeof createEngine>;
export type View = ReturnType<Engine['view']>;
