// User accounts: creation, roles, passwords, deletion. Protects the last admin.
import { HttpError } from '../router.ts';
import { setLevel } from '../permissions.ts';
import { audit, iso, type AuthContext } from './context.ts';
import type { Level, Role, UserInfo } from './contract.ts';
import { hashSecret } from './crypto.ts';

export type UserRow = { id: number; login: string; name: string; role: Role; password_hash: string };
export type NewUser = { login: string; name: string; role: Role; password: string };

const COLUMNS = 'id, login, name, role, password_hash';

export function hasUsers(ctx: AuthContext): boolean {
  return ctx.db.get('SELECT 1 AS x FROM core_user LIMIT 1') !== undefined;
}

export function findByLogin(ctx: AuthContext, login: string): UserRow | undefined {
  return ctx.db.get<UserRow>(`SELECT ${COLUMNS} FROM core_user WHERE login = ?`, login);
}

export function getUser(ctx: AuthContext, id: number): UserRow {
  const user = ctx.db.get<UserRow>(`SELECT ${COLUMNS} FROM core_user WHERE id = ?`, id);
  if (!user) throw new HttpError(404, 'Nie ma takiego domownika. Odśwież listę.');
  return user;
}

export function insertUser(ctx: AuthContext, u: Omit<NewUser, 'password'>, passwordHash: string): number {
  if (findByLogin(ctx, u.login)) throw new HttpError(409, 'Ten login jest już zajęty. Wybierz inny.');
  return ctx.db.run(
    'INSERT INTO core_user (login, name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    u.login,
    u.name,
    u.role,
    passwordHash,
    iso(ctx),
  ).lastInsertRowid;
}

export async function createUser(ctx: AuthContext, u: NewUser, actor: string): Promise<number> {
  const hash = await hashSecret(u.password);
  return ctx.db.transaction(() => {
    const id = insertUser(ctx, u, hash);
    audit(ctx, actor, 'Dodanie domownika', `${u.name} (${u.role})`);
    return id;
  });
}

// Call inside a transaction, before removing or demoting an admin.
function assertNotLastAdmin(ctx: AuthContext, user: UserRow): void {
  if (user.role !== 'admin') return;
  const others = ctx.db.get("SELECT 1 AS x FROM core_user WHERE role = 'admin' AND id <> ? LIMIT 1", user.id);
  if (!others) throw new HttpError(409, 'To jedyny administrator. Najpierw nadaj tę rolę innej osobie.');
}

export function updateUser(ctx: AuthContext, id: number, change: { name: string; role: Role }, actor: string): void {
  ctx.db.transaction(() => {
    const user = getUser(ctx, id);
    if (change.role !== 'admin') assertNotLastAdmin(ctx, user);
    ctx.db.run('UPDATE core_user SET name = ?, role = ? WHERE id = ?', change.name, change.role, id);
    if (user.role !== change.role) audit(ctx, actor, 'Zmiana roli', `${change.name}: ${user.role} → ${change.role}`);
    if (user.name !== change.name) audit(ctx, actor, 'Zmiana nazwy', `${user.name} → ${change.name}`);
  });
}

export function deleteUser(ctx: AuthContext, id: number, actor: string): void {
  ctx.db.transaction(() => {
    const user = getUser(ctx, id);
    assertNotLastAdmin(ctx, user);
    ctx.db.run('DELETE FROM core_user WHERE id = ?', id); // devices, sessions and permissions cascade
    audit(ctx, actor, 'Usunięcie domownika', user.name);
  });
}

// Also ends the user's sessions and unfinished logins made with the old password.
export async function resetPassword(ctx: AuthContext, id: number, password: string, actor: string): Promise<void> {
  const hash = await hashSecret(password);
  ctx.db.transaction(() => {
    const user = getUser(ctx, id);
    ctx.db.run('UPDATE core_user SET password_hash = ? WHERE id = ?', hash, id);
    ctx.db.run('DELETE FROM core_session WHERE device_id IN (SELECT id FROM core_device WHERE user_id = ?)', id);
    ctx.db.run("DELETE FROM core_device WHERE user_id = ? AND status = 'pending'", id);
    ctx.db.run('UPDATE core_device SET pin_setup_until = NULL WHERE user_id = ?', id);
    ctx.db.run('DELETE FROM core_login_throttle WHERE login = ?', user.login);
    audit(ctx, actor, 'Nowe hasło', user.name);
  });
}

export function setPermission(ctx: AuthContext, id: number, moduleId: string, level: Level, actor: string): void {
  ctx.db.transaction(() => {
    const user = getUser(ctx, id);
    setLevel(ctx.db, id, moduleId, level);
    audit(ctx, actor, 'Zmiana uprawnień', `${user.name}: ${moduleId} = ${level}`);
  });
}

export function listUsers(ctx: AuthContext): UserInfo[] {
  const users = ctx.db.all<UserRow>(`SELECT ${COLUMNS} FROM core_user ORDER BY id`);
  const rows = ctx.db.all<{ user_id: number; module_id: string; level: Level }>(
    'SELECT user_id, module_id, level FROM core_permission',
  );
  return users.map((u) => ({
    id: u.id,
    login: u.login,
    name: u.name,
    role: u.role,
    permissions: Object.fromEntries(rows.filter((r) => r.user_id === u.id).map((r) => [r.module_id, r.level])),
  }));
}
