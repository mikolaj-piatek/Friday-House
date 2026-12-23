// A real HTTP server with a temporary database, a movable clock and browser-like clients.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from '../../app.ts';
import { loadConfig } from '../../config.ts';
import type { ServerModule } from '../../modules.ts';
import type { AuthState, DeviceList } from '../contract.ts';

export const ORIGIN = 'https://dom.test';
export const PASSWORD = 'bardzo-dobre-haslo';
export const PIN = '482913';

export type Result<T = any> = { status: number; data: T; cookies: string[] };

export type Client = {
  jar: Map<string, string>;
  call<T = any>(method: string, url: string, body?: unknown): Promise<Result<T>>;
  state(): Promise<AuthState>;
};

function demoModule(id: string): ServerModule {
  return {
    manifest: {
      id,
      name: id.toUpperCase(),
      icon: 'box',
      levels: ['read', 'write'],
      routes: [
        { method: 'GET', path: '/items', level: 'read', summary: 'list' },
        { method: 'POST', path: '/items', level: 'write', summary: 'add' },
      ],
      events: { emits: [], listens: [] },
    },
    migrations: pathToFileURL(path.join(tmpdir(), 'fh-no-migrations') + '/'),
    register(ctx) {
      ctx.route('GET', '/items', (req) => ({ user: req.user?.name }));
      ctx.route('POST', '/items', () => ({ added: true }));
    },
  };
}

const DEMO = [demoModule('alpha'), demoModule('beta')];

export async function startWorld(modules: readonly ServerModule[] = DEMO) {
  let time = Date.parse('2026-01-10T10:00:00Z');
  const now = () => time;
  const config = loadConfig({ FH_DATA_DIR: mkdtempSync(path.join(tmpdir(), 'fh-auth-')), FH_ORIGIN: ORIGIN });
  const app = createApp(config, modules, now);
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

  function client(): Client {
    const jar = new Map<string, string>();
    const self: Client = {
      jar,
      async call(method, url, body) {
        const res = await fetch(base + url, {
          method,
          headers: {
            Origin: ORIGIN,
            Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const cookies = res.headers.getSetCookie();
        for (const c of cookies) {
          const [pair] = c.split(';');
          const eq = pair!.indexOf('=');
          if (/Max-Age=0/.test(c)) jar.delete(pair!.slice(0, eq));
          else jar.set(pair!.slice(0, eq), pair!.slice(eq + 1));
        }
        const text = await res.text();
        return { status: res.status, data: text ? JSON.parse(text) : undefined, cookies };
      },
      state: async () => (await self.call<AuthState>('GET', '/api/auth/state')).data,
    };
    return self;
  }

  async function ok<T = any>(p: Promise<Result<T>>): Promise<T> {
    const r = await p;
    assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.data)}`);
    return r.data;
  }

  // First admin with a PIN set, signed in.
  async function admin(): Promise<Client> {
    const c = client();
    await ok(c.call('POST', '/api/auth/setup', {
      code: app.setupCode, login: 'Ala', name: 'Ala', password: PASSWORD, deviceName: 'Laptop Ali',
    }));
    await ok(c.call('POST', '/api/auth/pin', { pin: PIN }));
    return c;
  }

  const addUser = (by: Client, login: string, role = 'member') =>
    ok<{ id: number }>(by.call('POST', '/api/admin/users', { login, name: login, role, password: PASSWORD }));

  const login = (c: Client, name: string, password = PASSWORD) =>
    c.call<AuthState>('POST', '/api/auth/login', { login: name, password, deviceName: `Telefon ${name}` });

  const pending = async (by: Client) => (await ok<DeviceList>(by.call('GET', '/api/admin/devices'))).pending;

  // A new device of an existing user: login, approval, PIN.
  async function approved(by: Client, name: string): Promise<{ c: Client; deviceId: number }> {
    const c = client();
    const { code } = await ok(login(c, name));
    const deviceId = (await pending(by)).find((d) => d.code === code)!.id;
    await ok(by.call('POST', `/api/admin/devices/${deviceId}/approve`));
    await ok(c.call('POST', '/api/auth/pin', { pin: PIN }));
    return { c, deviceId };
  }

  return {
    app, base, now, client, ok, admin, addUser, login, pending, approved,
    advance: (minutes: number) => { time += minutes * 60_000; },
    close: () => app.close(),
  };
}

export type World = Awaited<ReturnType<typeof startWorld>>;
