import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';
import { createApp, type App } from '../app.ts';
import { loadConfig } from '../config.ts';
import { MAX_BODY_BYTES, readJsonBody } from '../http.ts';
import { HttpError } from '../router.ts';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import type { ServerModule } from '../modules.ts';

const ORIGIN = 'https://dom.test';
let app: App;
let base: string;

before(async () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'fh-http-'));
  const webDir = path.join(dataDir, 'web');
  mkdirSync(path.join(webDir, 'assets'), { recursive: true });
  writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><title>FH</title>');
  writeFileSync(path.join(webDir, 'assets', 'a.js'), 'console.log(1)');
  writeFileSync(path.join(dataDir, 'secret.txt'), 'secret');
  const config = { ...loadConfig({ FH_DATA_DIR: dataDir, FH_WEB_DIR: webDir, FH_ORIGIN: ORIGIN }) };
  const demo: ServerModule = {
    manifest: {
      id: 'demo',
      name: 'Demo',
      icon: 'box',
      levels: ['read', 'write'],
      routes: [{ method: 'GET', path: '/items', level: 'read', summary: 'list' }],
      events: { emits: [], listens: [] },
    },
    migrations: pathToFileURL(path.join(dataDir, 'none') + '/'),
    register: (c) => c.route('GET', '/items', () => ['private']),
  };
  app = createApp(config, [demo]);
  await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

after(() => app.close());

test('/healthz answers without data and with security headers', async () => {
  const res = await fetch(`${base}/healthz`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('module routes are denied until auth exists', async () => {
  const res = await fetch(`${base}/api/m/demo/items`);
  assert.equal(res.status, 401);
  const body = (await res.json()) as { error: string };
  assert.ok(!JSON.stringify(body).includes('private'));
});

test('unknown API path is a JSON 404 in Polish', async () => {
  const res = await fetch(`${base}/api/nope`);
  assert.equal(res.status, 404);
  assert.match(((await res.json()) as { error: string }).error, /Nie znaleziono/);
});

test('writes from a foreign or missing Origin are rejected', async () => {
  const noOrigin = await fetch(`${base}/api/m/demo/items`, { method: 'POST', body: '{}' });
  assert.equal(noOrigin.status, 403);
  const foreign = await fetch(`${base}/api/m/demo/items`, { method: 'POST', headers: { Origin: 'https://evil.test' }, body: '{}' });
  assert.equal(foreign.status, 403);
});

test('correct Origin passes the CSRF check', async () => {
  const res = await fetch(`${base}/api/m/demo/items`, { method: 'POST', headers: { Origin: ORIGIN }, body: '{}' });
  assert.equal(res.status, 405);
});

test('request bodies: size limit, content type, JSON', async () => {
  const req = (body: string, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
    Object.assign(Readable.from([Buffer.from(body)]), { headers }) as unknown as IncomingMessage;
  assert.deepEqual(await readJsonBody(req('{"a":1}')), { a: 1 });
  await assert.rejects(readJsonBody(req('x'.repeat(MAX_BODY_BYTES + 1))), (e: HttpError) => e.status === 413);
  await assert.rejects(readJsonBody(req('{}', { 'content-length': String(MAX_BODY_BYTES + 1) })), (e: HttpError) => e.status === 413);
  await assert.rejects(readJsonBody(req('{}', { 'content-type': 'text/plain' })), (e: HttpError) => e.status === 415);
  await assert.rejects(readJsonBody(req('{oops')), (e: HttpError) => e.status === 400);
});

test('static files, SPA fallback and caching', async () => {
  const asset = await fetch(`${base}/assets/a.js`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('cache-control') ?? '', /immutable/);
  const page = await fetch(`${base}/some/app/route`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>FH<\/title>/);
  const missing = await fetch(`${base}/missing.js`);
  assert.equal(missing.status, 404);
});

test('path traversal cannot leave the web directory', async () => {
  for (const p of ['/../secret.txt', '/%2e%2e/secret.txt', '/assets/..%2f..%2fsecret.txt']) {
    const res = await fetch(`${base}${p}`);
    assert.ok(!(await res.text()).includes('secret'), p);
  }
});
