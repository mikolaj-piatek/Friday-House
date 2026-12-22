import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { runCommand } from '../../../admin.ts';
import type { AuditEntry, UserList } from '../contract.ts';
import { startWorld, PASSWORD, PIN, type Client, type World } from './helpers.ts';

let w: World;
let a: Client;
beforeEach(async () => {
  w = await startWorld();
  a = await w.admin();
});
afterEach(() => w.close());

const ids = async (c: Client) => (await w.ok(c.call('GET', '/api/modules'))).map((m: { id: string }) => m.id);

test('every level: none, read, write; a change works from the next request', async () => {
  const { id } = await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  const statuses = async () => [
    (await c.call('GET', '/api/m/alpha/items')).status,
    (await c.call('POST', '/api/m/alpha/items', {})).status,
  ];
  const set = (level: string) => w.ok(a.call('PUT', `/api/admin/users/${id}/permissions/alpha`, { level }));

  assert.deepEqual(await statuses(), [403, 403], 'default is none');
  assert.deepEqual(await ids(c), []);
  await set('read');
  assert.deepEqual(await statuses(), [200, 403]);
  assert.deepEqual(await ids(c), ['alpha'], 'the other module stays hidden');
  await set('write');
  assert.deepEqual(await statuses(), [200, 200]);
  assert.equal((await c.call('GET', '/api/m/beta/items')).status, 403);
  await set('none');
  assert.deepEqual(await statuses(), [403, 403]);
});

test('admin has full access; module handlers see the signed-in user', async () => {
  assert.deepEqual(await ids(a), ['alpha', 'beta']);
  assert.deepEqual((await a.call('GET', '/api/m/alpha/items')).data, { user: 'Ala' });
  assert.equal((await a.call('POST', '/api/m/beta/items', {})).status, 200);
});

test('every admin route is closed to members and strangers', async () => {
  await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  const routes = w.app.router.list().filter((r) => r.path.startsWith('/api/admin/'));
  assert.ok(routes.length >= 12);
  for (const r of routes) {
    assert.equal(r.guard.kind, 'admin', r.path);
    const url = r.path.replace(':id', '1').replace(':module', 'alpha');
    const body = r.method === 'GET' ? undefined : {};
    assert.equal((await c.call(r.method, url, body)).status, 403, `${r.method} ${url}`);
    assert.equal((await w.client().call(r.method, url, body)).status, 401, `${r.method} ${url}`);
  }
});

test('unknown module or level is refused', async () => {
  assert.equal((await a.call('PUT', '/api/admin/users/1/permissions/nope', { level: 'read' })).status, 404);
  assert.equal((await a.call('PUT', '/api/admin/users/1/permissions/alpha', { level: 'root' })).status, 400);
  assert.equal((await a.call('PUT', '/api/admin/users/99/permissions/alpha', { level: 'read' })).status, 404);
});

test('the last admin cannot be deleted or demoted', async () => {
  assert.equal((await a.call('DELETE', '/api/admin/users/1')).status, 409);
  assert.equal((await a.call('PATCH', '/api/admin/users/1', { name: 'Ala', role: 'member' })).status, 409);
  await w.addUser(a, 'jan', 'admin');
  await w.ok(a.call('PATCH', '/api/admin/users/1', { name: 'Ala', role: 'member' }));
  assert.equal((await a.call('GET', '/api/admin/users')).status, 403, 'demotion works at once');
});

test('deleting a user ends their access', async () => {
  const { id } = await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  await w.ok(a.call('DELETE', `/api/admin/users/${id}`));
  assert.equal((await c.call('GET', '/api/modules')).status, 401);
  assert.equal((await c.state()).stage, 'login');
});

test('user list never contains hashes; duplicate and invalid logins are refused', async () => {
  const r = await a.call<UserList>('GET', '/api/admin/users');
  assert.ok(!JSON.stringify(r.data).includes('scrypt'));
  const user = { name: 'Ala 2', role: 'member', password: PASSWORD };
  assert.equal((await a.call('POST', '/api/admin/users', { ...user, login: 'ALA' })).status, 409);
  assert.equal((await a.call('POST', '/api/admin/users', { ...user, login: 'a b' })).status, 400);
  assert.equal((await a.call('POST', '/api/admin/users', { ...user, login: 'ok', password: 'krotkie' })).status, 400);
});

test('a new password ends sessions and unfinished logins', async () => {
  const { id } = await w.addUser(a, 'ewa');
  const { c } = await w.approved(a, 'ewa');
  const waiting = w.client();
  await w.ok(w.login(waiting, 'ewa'));
  await w.ok(a.call('POST', `/api/admin/users/${id}/password`, { password: 'zupelnie-nowe-haslo' }));
  assert.equal((await c.state()).stage, 'locked');
  assert.equal((await waiting.state()).stage, 'login');
  assert.equal((await w.login(waiting, 'ewa')).status, 403);
  assert.equal((await w.login(waiting, 'ewa', 'zupelnie-nowe-haslo')).status, 200);
});

test('audit log records logins, approvals and permission changes', async () => {
  const { id } = await w.addUser(a, 'ewa');
  await w.approved(a, 'ewa');
  await w.login(w.client(), 'ewa', 'zle-haslo-123');
  await w.ok(a.call('PUT', `/api/admin/users/${id}/permissions/alpha`, { level: 'read' }));
  const log = await w.ok<AuditEntry[]>(a.call('GET', '/api/admin/audit'));
  const has = (actor: string, action: string) => assert.ok(log.some((e) => e.actor === actor && e.action === action), action);
  has('ewa', 'Prośba o dostęp');
  has('Ala', 'Akceptacja urządzenia');
  has('ewa', 'Błędne hasło');
  has('Ala', 'Zmiana uprawnień');
});

test('server commands: approve-device and reset-password', async () => {
  const ctx = { db: w.app.db, now: w.now };
  const c = w.client();
  const { code } = await w.ok(w.login(c, 'ala'));
  await assert.rejects(runCommand(ctx, ['approve-device', 'XXXXXX']), /Żadne urządzenie/);
  await runCommand(ctx, ['approve-device', code!.toLowerCase()]);
  await w.ok(c.call('POST', '/api/auth/pin', { pin: PIN }));
  assert.equal((await c.call('GET', '/api/admin/users')).status, 200);

  await assert.rejects(runCommand(ctx, ['reset-password', 'nikt']), /Nie ma użytkownika/);
  const out = await runCommand(ctx, ['reset-password', 'ala']);
  const password = /: (\w{16})/.exec(out)![1]!;
  assert.equal((await w.login(w.client(), 'ala')).status, 403);
  assert.equal((await w.login(w.client(), 'ala', password)).status, 200);
  await assert.rejects(runCommand(ctx, ['nope']), /Użycie/);
});
