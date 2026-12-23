import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startWorld, PASSWORD, PIN, type World } from './helpers.ts';

let w: World;
beforeEach(async () => { w = await startWorld(); });
afterEach(() => w.close());

test('first admin: needs the setup code, works once, device approved at once', async () => {
  const c = w.client();
  assert.equal((await c.state()).stage, 'setup');
  const body = { login: 'ala', name: 'Ala', password: PASSWORD, deviceName: 'Laptop' };
  assert.equal((await c.call('POST', '/api/auth/setup', { ...body, code: 'ZLYKOD' })).status, 403);
  const state = await w.ok(c.call('POST', '/api/auth/setup', { ...body, code: w.app.setupCode!.toLowerCase() }));
  assert.equal(state.stage, 'set-pin');
  assert.equal((await w.client().call('POST', '/api/auth/setup', { ...body, login: 'ewa', code: w.app.setupCode })).status, 409);
});

test('two simultaneous setups create one admin', async () => {
  const body = { name: 'X', password: PASSWORD, deviceName: 'D', code: w.app.setupCode };
  const r = await Promise.all(['a1', 'b1'].map((login) => w.client().call('POST', '/api/auth/setup', { ...body, login })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
});

test('cookies are HttpOnly, Secure and SameSite=Strict; the database keeps only hashes', async () => {
  const a = await w.admin();
  await a.call('POST', '/api/auth/lock');
  const r = await a.call('POST', '/api/auth/unlock', { pin: PIN });
  assert.equal(r.cookies.length, 2);
  for (const c of r.cookies) assert.match(c, /^__Host-fh_\w+=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict/);
  const dump = JSON.stringify(['core_device', 'core_session', 'core_user', 'core_audit'].map((t) => w.app.db.all(`SELECT * FROM ${t}`)));
  for (const secret of [...a.jar.values(), PASSWORD, PIN]) assert.ok(!dump.includes(secret));
});

test('a new device waits for approval, shows the same code as the admin sees, and has no access', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const c = w.client();
  const state = await w.ok(w.login(c, 'ewa'));
  assert.equal(state.stage, 'pending');
  const [request] = await w.pending(a);
  assert.equal(request!.code, state.code);
  assert.equal(request!.userName, 'ewa');
  for (const url of ['/api/modules', '/api/m/alpha/items', '/api/admin/devices']) {
    assert.equal((await c.call('GET', url)).status, 401);
  }
  assert.equal((await c.call('POST', '/api/auth/pin', { pin: PIN })).status, 401);
  await w.ok(a.call('POST', `/api/admin/devices/${request!.id}/approve`));
  assert.equal((await c.state()).stage, 'set-pin');
  assert.equal((await c.call('GET', '/api/modules')).status, 401, 'approval alone does not open a session');
  await w.ok(c.call('POST', '/api/auth/pin', { pin: PIN }));
  assert.equal((await c.state()).stage, 'ready');
});

test('rejected device gets no access and cannot be approved later', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const c = w.client();
  await w.ok(w.login(c, 'ewa'));
  const id = (await w.pending(a))[0]!.id;
  await w.ok(a.call('POST', `/api/admin/devices/${id}/reject`));
  assert.equal((await c.state()).stage, 'rejected');
  assert.equal((await c.call('POST', '/api/auth/pin', { pin: PIN })).status, 401);
  assert.equal((await a.call('POST', `/api/admin/devices/${id}/approve`)).status, 409);
  assert.equal((await w.ok(w.login(c, 'ewa'))).stage, 'pending', 'may ask again');
});

test('request expires after 15 minutes', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const c = w.client();
  await w.ok(w.login(c, 'ewa'));
  const id = (await w.pending(a))[0]!.id;
  w.advance(14.9);
  assert.equal((await c.state()).stage, 'pending');
  w.advance(0.2);
  assert.equal((await c.state()).stage, 'expired');
  await w.ok(a.call('POST', '/api/auth/unlock', { pin: PIN }));
  assert.equal((await w.pending(a)).length, 0);
  assert.equal((await a.call('POST', `/api/admin/devices/${id}/approve`)).status, 409);
});

test('revoking a device ends its open session at once', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const { c, deviceId } = await w.approved(a, 'ewa');
  assert.equal((await c.call('GET', '/api/modules')).status, 200);
  await w.ok(a.call('POST', `/api/admin/devices/${deviceId}/revoke`));
  assert.equal((await c.call('GET', '/api/modules')).status, 401);
  assert.equal((await c.call('POST', '/api/auth/unlock', { pin: PIN })).status, 401);
  assert.equal((await c.state()).stage, 'revoked');
});

test('password: growing delay after failures, same answer for unknown logins', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const c = w.client();
  const known = [];
  const unknown = [];
  for (let i = 0; i < 4; i++) {
    known.push(await w.login(c, 'ewa', 'zle-haslo-123'));
    unknown.push(await w.login(c, 'nikt', 'zle-haslo-123'));
  }
  assert.deepEqual(known.map((r) => r.status), [403, 403, 403, 429]);
  assert.deepEqual(known.map((r) => r.data), unknown.map((r) => r.data));
  assert.equal((await w.login(c, 'ewa')).status, 429, 'even the right password waits');
  w.advance(0.1);
  assert.equal((await w.login(c, 'ewa', 'zle-haslo-123')).status, 403);
  w.advance(0.1);
  assert.equal((await w.login(c, 'ewa')).status, 429, 'the delay doubled');
  w.advance(0.1);
  assert.equal((await w.login(c, 'ewa')).status, 200);
});

test('parallel password guesses are all counted', async () => {
  const a = await w.admin();
  await w.addUser(a, 'ewa');
  const r = await Promise.all(Array.from({ length: 8 }, () => w.login(w.client(), 'ewa', 'zle-haslo-123')));
  assert.equal(r.filter((x) => x.status === 403).length, 3);
  assert.equal(r.filter((x) => x.status === 429).length, 5);
});
