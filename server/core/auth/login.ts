// Password step: first admin setup, password check with growing delay, device requests.
import { HttpError } from '../router.ts';
import { log } from '../log.ts';
import { audit, iso, MINUTE, PIN_SETUP_MINUTES, REQUEST_MINUTES, type AuthContext } from './context.ts';
import { hashSecret, hashToken, newToken, randomCode, verifySecret } from './crypto.ts';
import { deviceByToken, endSession, type DeviceRow } from './devices.ts';
import { findByLogin, hasUsers, insertUser, type NewUser, type UserRow } from './users.ts';

const FREE_ATTEMPTS = 3;
const MAX_DELAY_MS = 15 * MINUTE;
const KEEP_CLOSED_DAYS = 30;

const BAD_CREDENTIALS = 'Nieprawidłowy login lub hasło. Sprawdź je i spróbuj ponownie.';

// Delay after the n-th failure in a row: none, none, 5 s, 10 s, 20 s ... 15 min.
export function delayAfter(failures: number): number {
  return failures < FREE_ATTEMPTS ? 0 : Math.min(5000 * 2 ** (failures - FREE_ATTEMPTS), MAX_DELAY_MS);
}

// Counts the attempt as failed BEFORE the slow check, so parallel guesses cannot slip through.
// Unknown logins are counted too: the answer must not reveal which logins exist.
function reserveAttempt(ctx: AuthContext, login: string): void {
  ctx.db.transaction(() => {
    ctx.db.run('DELETE FROM core_login_throttle WHERE updated_at < ?', iso(ctx, -24 * 60 * MINUTE));
    const row = ctx.db.get<{ failures: number; blocked_until: string }>(
      'SELECT failures, blocked_until FROM core_login_throttle WHERE login = ?',
      login,
    );
    if (row && row.blocked_until > iso(ctx)) {
      const seconds = Math.ceil((Date.parse(row.blocked_until) - ctx.now()) / 1000);
      throw new HttpError(429, `Za dużo błędnych prób. Spróbuj ponownie za ${seconds} s.`);
    }
    const failures = (row?.failures ?? 0) + 1;
    ctx.db.run(
      `INSERT INTO core_login_throttle (login, failures, blocked_until, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (login) DO UPDATE SET failures = excluded.failures,
         blocked_until = excluded.blocked_until, updated_at = excluded.updated_at`,
      login,
      failures,
      iso(ctx, delayAfter(failures)),
      iso(ctx),
    );
  });
}

function insertDevice(ctx: AuthContext, userId: number, name: string, approved: boolean): string {
  const token = newToken();
  ctx.db.run(
    `INSERT INTO core_device (user_id, name, token_hash, status, code, requested_at, expires_at, pin_setup_until)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    userId,
    name,
    hashToken(token),
    approved ? 'approved' : 'pending',
    randomCode(6),
    iso(ctx),
    iso(ctx, REQUEST_MINUTES * MINUTE),
    approved ? iso(ctx, PIN_SETUP_MINUTES * MINUTE) : null,
  );
  return token;
}

// The browser is about to get a new token, so its previous device entry is no longer reachable.
function discardOld(ctx: AuthContext, old: DeviceRow | undefined): void {
  if (!old) return;
  endSession(ctx, old.id);
  if (old.status === 'approved') {
    audit(ctx, old.user_name, 'Urządzenie zastąpione', old.name);
  }
  ctx.db.run('DELETE FROM core_device WHERE id = ?', old.id);
}

// Returns a new device token, or null when the device keeps the one it has.
export async function login(
  ctx: AuthContext,
  input: { login: string; password: string; deviceName: string },
  currentToken: string | undefined,
): Promise<string | null> {
  reserveAttempt(ctx, input.login);
  const candidate = findByLogin(ctx, input.login);
  const ok = await verifySecret(input.password, candidate?.password_hash);
  // Read again: the account may have changed while the hash was being computed.
  const user: UserRow | undefined = findByLogin(ctx, input.login);
  if (!ok || !user || user.password_hash !== candidate?.password_hash) {
    if (user) audit(ctx, user.name, 'Błędne hasło');
    else log.warn('login failed: unknown login');
    throw new HttpError(403, BAD_CREDENTIALS);
  }
  return ctx.db.transaction(() => {
    ctx.db.run('DELETE FROM core_login_throttle WHERE login = ?', user.login);
    ctx.db.run("DELETE FROM core_device WHERE status <> 'approved' AND requested_at < ?", iso(ctx, -KEEP_CLOSED_DAYS * 24 * 60 * MINUTE));
    const device = deviceByToken(ctx, currentToken);
    if (device?.status === 'approved' && device.user_id === user.id) {
      // Known device: the password lets the user set a new PIN (forgotten or blocked).
      endSession(ctx, device.id);
      ctx.db.run('UPDATE core_device SET pin_setup_until = ? WHERE id = ?', iso(ctx, PIN_SETUP_MINUTES * MINUTE), device.id);
      audit(ctx, user.name, 'Logowanie hasłem', device.name);
      return null;
    }
    discardOld(ctx, device);
    const token = insertDevice(ctx, user.id, input.deviceName, false);
    audit(ctx, user.name, 'Prośba o dostęp', input.deviceName);
    return token;
  });
}

// First admin on an empty database. The caller has already verified the setup code.
export async function setupAdmin(
  ctx: AuthContext,
  input: Omit<NewUser, 'role'> & { deviceName: string },
): Promise<string> {
  const hash = await hashSecret(input.password);
  return ctx.db.transaction(() => {
    if (hasUsers(ctx)) throw new HttpError(409, 'Administrator już istnieje. Zaloguj się.');
    const id = insertUser(ctx, { ...input, role: 'admin' }, hash);
    audit(ctx, input.name, 'Utworzenie pierwszego administratora', input.deviceName);
    return insertDevice(ctx, id, input.deviceName, true);
  });
}
