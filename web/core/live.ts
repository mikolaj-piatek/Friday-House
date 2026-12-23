// Live signals from the server (see server/core/live.ts): one stream shared by all modules.
import { http } from './http.ts';

const DEAD_AFTER_MS = 40_000; // the server pings every 15 s
const RETRY_MS = 5_000;

type Listener = { moduleId: string; onChange: () => void };
const listeners = new Set<Listener>();
let source: EventSource | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function disconnect(): void {
  clearTimeout(timer);
  source?.close();
  source = null;
}

function connect(): void {
  disconnect();
  const es = new EventSource('/api/live');
  source = es;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(connect, DEAD_AFTER_MS);
  };
  alive();
  es.addEventListener('ping', alive);
  // After (re)connecting, changes may have been missed, so everyone loads again.
  es.addEventListener('ready', () => {
    alive();
    for (const l of [...listeners]) l.onChange();
  });
  es.addEventListener('changed', (e) => {
    alive();
    for (const l of [...listeners]) if (l.moduleId === e.data) l.onChange();
  });
  es.onerror = () => {
    if (es.readyState !== EventSource.CLOSED || source !== es) return; // the browser retries by itself
    // Refused: either the session ended (this request then shows the lock screen) or the server is down.
    clearTimeout(timer);
    timer = setTimeout(connect, RETRY_MS);
    http.get('/api/modules', { background: true }).catch(() => {});
  };
}

// Calls onChange whenever the module's data changed and after every (re)connection.
export function onLive(moduleId: string, onChange: () => void): () => void {
  const listener = { moduleId, onChange };
  listeners.add(listener);
  if (!source) connect();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) disconnect();
  };
}
