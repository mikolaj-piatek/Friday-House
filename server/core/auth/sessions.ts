// PIN, unlocking and sessions. A session belongs to one approved device and dies
// on lock, idle timeout, revoke, password reset or the 5th wrong PIN.
import { HttpError } from '../router.ts';
import { audit, getIdleMinutes, iso, MINUTE, type AuthContext } from './context.ts';
import type { AuthState, PublicUser } from './contract.ts';
import { hashSecret, hashToken, newToken, verifySecret } from './crypto.ts';
import { deviceByToken, endSession, type DeviceRow } from './devices.ts';
import { hasUsers } from './users.ts';

export const MAX_PIN_FAILURES = 5;
const TOUCH_EVERY_MS = 10_000; // avoid a database write on every request

export type Tokens = { device?: string; session?: string };
export type Signed = { user: PublicUser; deviceId: number };

function publicUser(d: DeviceRow): PublicUser {
  return { id: d.user_id, name: d.user_name, role: d.user_role };
}

// Valid session or null. Does not extend the session.
function currentSession(ctx: AuthContext, device: DeviceRow | undefined, token: string | undefined) {
  if (!device || !token || device.status !== 'approved') return null;
  const row = ctx.db.get<{ last_seen_at: string }>(
    'SELECT last_seen_at FROM core_session WHERE device_id = ? AND token_hash = ?',
    device.id,
    hashToken(token),
  );
  if (!row || row.last_seen_at <= iso(ctx, -getIdleMinutes(ctx) * MINUTE)) return null;
  return row;
}

// Used for every guarded request. With `extend` it counts as activity and prolongs the session.
export function authenticate(ctx: AuthContext, tokens: Tokens, extend: boolean): Signed | null {
  const device = deviceByToken(ctx, tokens.device);
  const session = currentSession(ctx, device, tokens.session);
  if (!device || !session) return null;
  if (extend && session.last_seen_at <= iso(ctx, -TOUCH_EVERY_MS)) {
    ctx.db.run('UPDATE core_session SET last_seen_at = ? WHERE device_id = ?', iso(ctx), device.id);
    ctx.db.run('UPDATE core_device SET last_seen_at = ? WHERE id = ?', iso(ctx), device.id);
  }
  return { user: publicUser(device), deviceId: device.id };
}

export function describeState(ctx: AuthContext, tokens: Tokens): AuthState {
  const idleMinutes = getIdleMinutes(ctx);
  if (!hasUsers(ctx)) return { stage: 'setup', idleMinutes };
  const d = deviceByToken(ctx, tokens.device);
  if (!d) return { stage: 'login', idleMinutes };
  if (d.status === 'pending') {
    if (d.expires_at <= iso(ctx)) return { stage: 'expired', idleMinutes };
    return { stage: 'pending', idleMinutes, code: d.code, expiresAt: d.expires_at };
  }
  if (d.status !== 'approved') return { stage: d.status, idleMinutes };
  const user = publicUser(d);
  if (d.pin_setup_until && d.pin_setup_until > iso(ctx)) return { stage: 'set-pin', idleMinutes, user };
  if (!d.pin_hash || d.pin_failures >= MAX_PIN_FAILURES) return { stage: 'pin-locked', idleMinutes, user };
  const stage = currentSession(ctx, d, tokens.session) ? 'ready' : 'locked';
  return { stage, idleMinutes, user, passkey: d.has_passkey === 1 };
}

export function startSession(ctx: AuthContext, deviceId: number): string {
  const token = newToken();
  endSession(ctx, deviceId);
  ctx.db.run(
    'INSERT INTO core_session (device_id, token_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?)',
    deviceId,
    hashToken(token),
    iso(ctx),
    iso(ctx),
  );
  ctx.db.run('UPDATE core_device SET last_seen_at = ? WHERE id = ?', iso(ctx), deviceId);
  return token;
}

export function approvedDevice(ctx: AuthContext, tokens: Tokens): DeviceRow {
  const device = deviceByToken(ctx, tokens.device);
  if (device?.status !== 'approved') throw new HttpError(401, 'To urządzenie nie ma dostępu. Zaloguj się hasłem.');
  return device;
}

const SETUP_CLOSED = 'Minął czas na ustawienie PIN-u. Zaloguj się hasłem jeszcze raz.';

// Returns the session token: setting the PIN also unlocks the device.
export async function setPin(ctx: AuthContext, tokens: Tokens, pin: string): Promise<string> {
  const device = approvedDevice(ctx, tokens);
  if (!device.pin_setup_until || device.pin_setup_until <= iso(ctx)) throw new HttpError(409, SETUP_CLOSED);
  const hash = await hashSecret(pin);
  return ctx.db.transaction(() => {
    const done = ctx.db.run(
      `UPDATE core_device SET pin_hash = ?, pin_failures = 0, pin_setup_until = NULL
       WHERE id = ? AND status = 'approved' AND pin_setup_until > ?`,
      hash,
      device.id,
      iso(ctx),
    );
    if (done.changes === 0) throw new HttpError(409, SETUP_CLOSED);
    audit(ctx, device.user_name, 'Ustawienie PIN-u', device.name);
    return startSession(ctx, device.id);
  });
}

const PIN_LOCKED = 'Za dużo błędnych PIN-ów. Zaloguj się hasłem i ustaw nowy PIN.';

export async function unlock(ctx: AuthContext, tokens: Tokens, pin: string): Promise<string> {
  const device = approvedDevice(ctx, tokens);
  if (!device.pin_hash) throw new HttpError(403, PIN_LOCKED);
  // Count the attempt BEFORE the slow check, so parallel guesses cannot exceed the limit.
  const reserved = ctx.db.run(
    `UPDATE core_device SET pin_failures = pin_failures + 1
     WHERE id = ? AND status = 'approved' AND pin_failures < ?`,
    device.id,
    MAX_PIN_FAILURES,
  );
  if (reserved.changes === 0) throw new HttpError(403, PIN_LOCKED);
  if (await verifySecret(pin, device.pin_hash)) {
    return ctx.db.transaction(() => {
      // The device may have been revoked or given a new PIN in the meantime.
      const ok = ctx.db.run(
        "UPDATE core_device SET pin_failures = 0 WHERE id = ? AND status = 'approved' AND pin_hash = ?",
        device.id,
        device.pin_hash,
      );
      if (ok.changes === 0) throw new HttpError(401, 'To urządzenie nie ma dostępu. Zaloguj się hasłem.');
      return startSession(ctx, device.id);
    });
  }
  const failures = deviceByToken(ctx, tokens.device)?.pin_failures ?? MAX_PIN_FAILURES;
  if (failures >= MAX_PIN_FAILURES) {
    endSession(ctx, device.id);
    audit(ctx, device.user_name, 'Blokada po błędnych PIN-ach', device.name);
    throw new HttpError(403, PIN_LOCKED);
  }
  throw new HttpError(403, `Nieprawidłowy PIN. Pozostałe próby: ${MAX_PIN_FAILURES - failures}.`);
}

export function lock(ctx: AuthContext, tokens: Tokens): void {
  const device = deviceByToken(ctx, tokens.device);
  if (device) endSession(ctx, device.id);
}
