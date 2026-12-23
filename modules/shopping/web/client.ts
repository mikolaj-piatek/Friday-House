// Connects the queue (engine.ts) with the browser: one engine per signed-in person.
import { useEffect, useReducer } from 'preact/hooks';
import { http, moduleUrl, onLive } from '../../../web/core/api.ts';
import type { State, SyncAnswer, SyncRequest } from '../contract.ts';
import { createEngine, type Engine, type Level, type Transport, type View } from './engine.ts';
import { storage } from './storage.ts';

const RETRY_MS = 15_000;

// Always in the background: activity is reported by the core, and this also runs without the user.
const transport: Transport = {
  state: () => http.get<State>(moduleUrl('shopping', '/state'), { background: true }),
  sync: (ops) => http.post<SyncAnswer>(moduleUrl('shopping', '/sync'), { ops } satisfies SyncRequest, { background: true }),
};

let current: Engine | null = null;

export function engineFor(userId: number): Engine {
  if (current?.userId !== userId) {
    current?.disconnect();
    current = createEngine({ userId, storage, transport });
  }
  return current;
}

// Runs while the app is unlocked, on every screen, so the queue is sent as soon as possible.
export function start(userId: number, level: Level): () => void {
  const engine = engineFor(userId);
  engine.connect(level);
  const sync = () => void engine.sync();
  const stopLive = onLive('shopping', sync);
  const timer = setInterval(() => {
    if (engine.view().offline) sync();
  }, RETRY_MS);
  window.addEventListener('online', sync);
  sync();
  return () => {
    engine.disconnect();
    stopLive();
    clearInterval(timer);
    window.removeEventListener('online', sync);
  };
}

export function useEngine(engine: Engine): View {
  const [, update] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    update(undefined); // something may have changed before subscribing
    return engine.subscribe(() => update(undefined));
  }, [engine]);
  return engine.view();
}

// This device lost its access: nothing may stay readable without signing in. Unsent changes
// stay in the queue; they are never shown without a PIN and wait for the same person.
export async function clearSaved(): Promise<void> {
  current?.disconnect();
  await current?.forget();
  current = null;
  await storage.forget();
}
