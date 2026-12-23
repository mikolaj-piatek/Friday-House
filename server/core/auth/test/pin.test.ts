import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startWorld, PIN, type Client, type World } from './helpers.ts';

let w: World;
let a: Client;
beforeEach(async () => {
  w = await startWorld();
  a = await w.admin();
});
afterEach(() => w.close());

const unlock = (c: Client, pin: string) => c.call('POST', '/api/auth/unlock', { pin });

test('lock ends the session on the server, not only on the screen', async () => {
  const stolen = new Map(a.jar);
  await w.ok(a.call('POST', '/api/auth/lock'));
  for (const [k, v] of stolen) a.jar.set(k, v);
  assert.equal((await a.call('GET', '/api/modules')).status, 401);
  assert.equal((await a.state()).stage, 'locked');
  assert.equal((await w.ok(unlock(a, PIN))).stage, 'ready');
});

test('idle timeout locks; activity extends; reading the state does not', async () => {
  w.advance(4);
  await w.ok(a.call('POST', '/api/auth/touch'));
  w.advance(4);
  assert.equal((await a.state()).stage, 'ready');
  w.advance(1);
  assert.equal((await a.state()).stage, 'locked');
  assert.equal((await a.call('GET', '/api/modules')).status, 401);
});

test('idle timeout is configurable', async () => {
  assert.equal((await a.call('PUT', '/api/admin/settings', { idleMinutes: 0 })).status, 400);
  await w.ok(a.call('PUT', '/api/admin/settings', { idleMinutes: 20 }));
  w.advance(19);
  assert.equal((await a.call('GET', '/api/modules')).status, 200);
});

test('five wrong PINs block the device until a password login and a new PIN', async () => {
  await a.call('POST', '/api/auth/lock');
  for (let left = 4; left > 0; left--) {
    const r = await unlock(a, '000000');
    assert.equal(r.status, 403);
    assert.match(r.data.error, new RegExp(`próby: ${left}`));
  }
  assert.match((await unlock(a, '000000')).data.error, /Zaloguj się hasłem/);
  assert.equal((await unlock(a, PIN)).status, 403, 'the right PIN no longer helps');
  assert.equal((await a.state()).stage, 'pin-locked');
  assert.equal((await a.call('POST', '/api/auth/pin', { pin: '111222' })).status, 409);
  assert.equal((await w.ok(w.login(a, 'ala'))).stage, 'set-pin');
  assert.equal((await unlock(a, PIN)).status, 403, 'still blocked before the new PIN');
  await w.ok(a.call('POST', '/api/auth/pin', { pin: '111222' }));
  await a.call('POST', '/api/auth/lock');
  await w.ok(unlock(a, '111222'));
});

test('parallel PIN guesses cannot exceed the limit', async () => {
  await a.call('POST', '/api/auth/lock');
  const r = await Promise.all(Array.from({ length: 12 }, () => unlock(a, '000000')));
  assert.ok(r.every((x) => x.status === 403));
  assert.equal(w.app.db.get<{ pin_failures: number }>('SELECT pin_failures FROM core_device')!.pin_failures, 5);
});

test('a correct PIN resets the failure counter', async () => {
  for (let round = 0; round < 2; round++) {
    await a.call('POST', '/api/auth/lock');
    for (let i = 0; i < 4; i++) await unlock(a, '000000');
    await w.ok(unlock(a, PIN));
  }
});

test('PIN needs the secret token of an approved device and exactly 6 digits', async () => {
  assert.equal((await unlock(w.client(), PIN)).status, 401);
  for (const pin of ['12345', '1234567', '12345a', 123456, null]) {
    assert.equal((await a.call('POST', '/api/auth/unlock', { pin })).status, 400);
  }
});

test('a session token does not work with another device', async () => {
  await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  c.jar.set('__Host-fh_session', a.jar.get('__Host-fh_session')!);
  assert.equal((await c.call('GET', '/api/modules')).status, 401);
});

test('PIN setup window closes after 15 minutes', async () => {
  await w.ok(w.login(a, 'ala'));
  w.advance(16);
  assert.equal((await a.call('POST', '/api/auth/pin', { pin: '111222' })).status, 409);
  assert.equal((await a.state()).stage, 'locked', 'the old PIN still works');
  await w.ok(unlock(a, PIN));
});

test('another user logging in on the same browser replaces the previous device', async () => {
  await w.addUser(a, 'ewa');
  const c = (await w.approved(a, 'ewa')).c;
  const old = new Map(c.jar);
  assert.equal((await w.ok(w.login(c, 'ala'))).stage, 'pending');
  const thief = w.client();
  for (const [k, v] of old) thief.jar.set(k, v);
  assert.equal((await thief.state()).stage, 'login');
});
