// Live signals: who gets them, and that a stream never outlives or extends a session.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { ServerResponse } from 'node:http';
import { createLive } from '../live.ts';
import type { ServerModule } from '../modules.ts';
import { startWorld, type Client, type World } from './api.ts';

let w: World;
let ala: Client;

const demo: ServerModule = {
  manifest: {
    id: 'alpha', name: 'Alpha', icon: 'box', levels: ['read', 'write'],
    routes: [
      { method: 'GET', path: '/items', level: 'read', summary: 'list' },
      { method: 'POST', path: '/items', level: 'write', summary: 'add' },
    ],
    events: { emits: [], listens: [] },
  },
  migrations: new URL('./none/', import.meta.url),
  register(ctx) {
    ctx.route('GET', '/items', () => []);
    ctx.route('POST', '/items', () => ctx.changed());
  },
};

beforeEach(async () => {
  w = await startWorld([demo]);
  ala = await w.admin();
});
afterEach(() => w.close());

const cookie = (c: Client) => [...c.jar].map(([k, v]) => `${k}=${v}`).join('; ');

// Opens a stream; next() returns the next event name with data, or null when the stream ended.
async function listen(c: Client) {
  const res = await fetch(`${w.base}/api/live`, { headers: { Cookie: cookie(c) } });
  const reader = res.ok ? res.body!.pipeThrough(new TextDecoderStream()).getReader() : null;
  let buffer = '';
  async function next(): Promise<string | null> {
    while (!buffer.includes('\n\n')) {
      const { value, done } = await reader!.read();
      if (done) return null;
      buffer += value;
    }
    const end = buffer.indexOf('\n\n');
    const block = buffer.slice(0, end);
    buffer = buffer.slice(end + 2);
    return `${/event: (.*)/.exec(block)?.[1]} ${/data: (.*)/.exec(block)?.[1]}`;
  }
  return { status: res.status, type: res.headers.get('content-type'), next };
}

const change = () => w.ok(ala.call('POST', '/api/m/alpha/items', {}));

test('a change reaches people with access only, and permissions are checked every time', async () => {
  const { id } = await w.addUser(ala, 'ola');
  const { c: ola } = await w.approved(ala, 'ola');
  const setLevel = (level: string) => w.ok(ala.call('PUT', `/api/admin/users/${id}/permissions/alpha`, { level }));
  const a = await listen(ala);
  const o = await listen(ola);
  assert.match(a.type!, /text\/event-stream/);
  assert.deepEqual([await a.next(), await o.next()], ['ready 1', 'ready 1']);
  await change();
  assert.equal(await a.next(), 'changed alpha');
  await setLevel('read');
  await change();
  assert.equal(await o.next(), 'changed alpha');
  await setLevel('none');
  await change();
  await ola.call('POST', '/api/auth/lock');
  await change();
  assert.equal(await o.next(), null, 'no signal without access, and the end after locking');
});

test('revoking a device ends its stream; without a session there is no stream', async () => {
  await w.addUser(ala, 'ola', 'admin');
  const { c: ola, deviceId } = await w.approved(ala, 'ola');
  const o = await listen(ola);
  assert.equal(await o.next(), 'ready 1');
  await w.ok(ala.call('POST', `/api/admin/devices/${deviceId}/revoke`));
  await change();
  assert.equal(await o.next(), null);
  assert.equal((await listen(ola)).status, 401);
});

test('streams and background requests do not extend the session', async () => {
  const get = (headers: Record<string, string> = {}) =>
    fetch(`${w.base}/api/m/alpha/items`, { headers: { Cookie: cookie(ala), ...headers } }).then((r) => r.status);
  w.advance(4);
  assert.equal(await get({ 'X-Background': '1' }), 200);
  assert.equal((await listen(ala)).status, 200);
  w.advance(2);
  assert.equal(await get({ 'X-Background': '1' }), 401, 'idle for 6 minutes');

  await w.ok(ala.call('POST', '/api/auth/unlock', { pin: '482913' }));
  w.advance(4);
  assert.equal(await get(), 200);
  w.advance(4);
  assert.equal(await get(), 200, 'an ordinary request counts as activity');
});

test('the periodic check pings open streams and ends those without a session', async () => {
  let signedIn = true;
  const live = createLive({
    peek: () => (signedIn ? { id: 1, name: 'Ala', role: 'admin' } : null), canRead: () => true, checkMs: 5,
  });
  const written: string[] = [];
  const ended = new Promise<void>((resolve) => {
    const res = { writeHead() {}, on() {}, write: (s: string) => written.push(s), end: resolve };
    live.open({}).open(res as unknown as ServerResponse);
  });
  await new Promise((r) => setTimeout(r, 40));
  signedIn = false;
  await ended;
  assert.ok(written.some((s) => s.startsWith('event: ping')));
  live.close();
});
