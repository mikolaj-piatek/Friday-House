import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthenticator, type Tweaks } from './authenticator.ts';
import { ORIGIN, PIN, startWorld, type Client, type World } from './helpers.ts';

type Finger = ReturnType<typeof createAuthenticator>;
let w: World;
let a: Client;
let finger: Finger;
beforeEach(async () => {
  w = await startWorld();
  a = await w.admin();
  finger = createAuthenticator(ORIGIN);
});
afterEach(() => w.close());

const lock = (c: Client) => w.ok(c.call('POST', '/api/auth/lock'));
const addOptions = (c: Client) => w.ok(c.call('POST', '/api/auth/passkey/options'));
const unlockOptions = (c: Client) => w.ok(c.call('POST', '/api/auth/unlock/passkey/options'));

async function add(c: Client, f: Finger, t?: Tweaks) {
  return c.call('POST', '/api/auth/passkey', f.create(await addOptions(c), t));
}
async function unlock(c: Client, f: Finger, t?: Tweaks) {
  return c.call('POST', '/api/auth/unlock/passkey', f.get(await unlockOptions(c), t));
}

test('a passkey added after signing in unlocks the device; the PIN still works', async () => {
  assert.equal((await a.state()).passkey, false);
  assert.equal((await w.ok(add(a, finger))).passkey, true);
  await lock(a);
  assert.equal((await a.state()).passkey, true);
  assert.equal((await a.call('GET', '/api/modules')).status, 401);
  assert.equal((await w.ok(unlock(a, finger))).stage, 'ready');
  assert.equal((await a.call('GET', '/api/modules')).status, 200);
  await lock(a);
  await w.ok(a.call('POST', '/api/auth/unlock', { pin: PIN }));
});

test('options require user verification and the domain of the app', async () => {
  const reg = await addOptions(a);
  assert.equal(reg.rp.id, 'dom.test');
  assert.equal(reg.authenticatorSelection.userVerification, 'required');
  await w.ok(add(a, finger));
  const get = await unlockOptions(a);
  assert.equal(get.rpId, 'dom.test');
  assert.equal(get.userVerification, 'required');
});

test('answers without user verification, from another site or with another challenge are rejected', async () => {
  const bad: Tweaks[] = [
    { userVerified: false }, { origin: 'https://evil.test' }, { rpId: 'evil.test' }, { challenge: 'AAAA' },
  ];
  for (const t of bad) assert.equal((await add(a, finger, t)).status, 403, `add ${JSON.stringify(t)}`);
  assert.equal((await a.state()).passkey, false);
  await w.ok(add(a, finger));
  await lock(a);
  for (const t of bad) assert.equal((await unlock(a, finger, t)).status, 403, `unlock ${JSON.stringify(t)}`);
  const other = createAuthenticator(ORIGIN);
  other.setCounter(100); // so that only the signature is wrong
  assert.equal((await unlock(a, other)).status, 403, 'another key');
  assert.equal((await a.state()).stage, 'locked');
  for (const body of [{}, { id: 1, response: null }]) {
    await unlockOptions(a);
    assert.equal((await a.call('POST', '/api/auth/unlock/passkey', body)).status, 403);
  }
});

test('a challenge works once, for two minutes and only for its purpose', async () => {
  const reg = finger.create(await addOptions(a));
  await w.ok(a.call('POST', '/api/auth/passkey', reg));
  assert.equal((await a.call('POST', '/api/auth/passkey', reg)).status, 409);
  await lock(a);

  const used = finger.get(await unlockOptions(a));
  await w.ok(a.call('POST', '/api/auth/unlock/passkey', used));
  await lock(a);
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey', used)).status, 409);

  const late = finger.get(await unlockOptions(a));
  w.advance(3);
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey', late)).status, 409);

  await w.ok(unlock(a, finger));
  const wrongPurpose = finger.get(await addOptions(a));
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey', wrongPurpose)).status, 409);
});

test('a copied key with an older counter is rejected', async () => {
  await w.ok(add(a, finger));
  await lock(a);
  await w.ok(unlock(a, finger));
  await lock(a);
  finger.setCounter(0);
  assert.equal((await unlock(a, finger)).status, 403);
});

test('adding and removing needs an open session', async () => {
  await w.ok(add(a, finger));
  await lock(a);
  assert.equal((await a.call('POST', '/api/auth/passkey/options')).status, 401);
  assert.equal((await a.call('POST', '/api/auth/passkey', {})).status, 401);
  assert.equal((await a.call('DELETE', '/api/auth/passkey')).status, 401);
  await w.ok(unlock(a, finger));
  assert.equal((await w.ok(a.call('DELETE', '/api/auth/passkey'))).passkey, false);
  await lock(a);
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey/options')).status, 403);
});

test('a passkey works only on the device it was added on', async () => {
  await w.ok(add(a, finger));
  await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  const own = createAuthenticator(ORIGIN);
  await w.ok(add(c, own));
  await lock(c);
  finger.setCounter(100);
  assert.equal((await unlock(c, finger)).status, 403);
  await w.ok(unlock(c, own));
  assert.equal((await add(c, finger)).status, 409, 'a key of another device cannot be taken over');
  assert.equal((await w.client().call('POST', '/api/auth/unlock/passkey/options')).status, 401);
});

test('five wrong PINs block the passkey too, until a new PIN is set', async () => {
  await w.ok(add(a, finger));
  await lock(a);
  const early = finger.get(await unlockOptions(a));
  for (let i = 0; i < 5; i++) await a.call('POST', '/api/auth/unlock', { pin: '000000' });
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey', early)).status, 403);
  assert.equal((await a.call('POST', '/api/auth/unlock/passkey/options')).status, 403);
  await w.ok(w.login(a, 'ala'));
  await w.ok(a.call('POST', '/api/auth/pin', { pin: '111222' }));
  await lock(a);
  await w.ok(unlock(a, finger));
});

test('revoking a device removes its passkey', async () => {
  await w.addUser(a, 'ewa');
  const { c, deviceId } = await w.approved(a, 'ewa');
  await w.ok(add(c, finger));
  await lock(c);
  const early = finger.get(await unlockOptions(c));
  await w.ok(a.call('POST', `/api/admin/devices/${deviceId}/revoke`));
  assert.equal((await c.call('POST', '/api/auth/unlock/passkey', early)).status, 401);
  assert.equal((await c.call('POST', '/api/auth/unlock/passkey/options')).status, 401);
  assert.equal(w.app.db.get('SELECT 1 AS x FROM core_passkey'), undefined);
});
