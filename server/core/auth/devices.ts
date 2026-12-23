// Devices: lookup by secret token, admin decisions, revoking.
import { HttpError } from '../router.ts';
import { audit, iso, MINUTE, PIN_SETUP_MINUTES, type AuthContext } from './context.ts';
import type { DeviceInfo, DeviceList, Role } from './contract.ts';
import { hashToken, normalizeCode } from './crypto.ts';

export type DeviceRow = {
  id: number;
  user_id: number;
  name: string;
  status: 'pending' | 'approved' | 'rejected' | 'revoked';
  code: string;
  requested_at: string;
  expires_at: string;
  pin_setup_until: string | null;
  pin_hash: string | null;
  pin_failures: number;
  last_seen_at: string | null;
  has_passkey: 0 | 1;
  user_name: string;
  user_role: Role;
};

const SELECT = `SELECT d.id, d.user_id, d.name, d.status, d.code, d.requested_at, d.expires_at, d.pin_setup_until,
    d.pin_hash, d.pin_failures, d.last_seen_at, u.name AS user_name, u.role AS user_role,
    EXISTS (SELECT 1 FROM core_passkey p WHERE p.device_id = d.id) AS has_passkey
  FROM core_device d JOIN core_user u ON u.id = d.user_id`;

export function deviceByToken(ctx: AuthContext, token: string | undefined): DeviceRow | undefined {
  return token ? ctx.db.get<DeviceRow>(`${SELECT} WHERE d.token_hash = ?`, hashToken(token)) : undefined;
}

export function endSession(ctx: AuthContext, deviceId: number): boolean {
  return ctx.db.run('DELETE FROM core_session WHERE device_id = ?', deviceId).changes > 0;
}

function getDevice(ctx: AuthContext, id: number): DeviceRow {
  const device = ctx.db.get<DeviceRow>(`${SELECT} WHERE d.id = ?`, id);
  if (!device) throw new HttpError(404, 'Nie ma takiego urządzenia. Odśwież listę.');
  return device;
}

function assertPending(ctx: AuthContext, device: DeviceRow): void {
  if (device.status !== 'pending') throw new HttpError(409, 'Ta prośba została już rozpatrzona. Odśwież listę.');
  if (device.expires_at <= iso(ctx)) {
    throw new HttpError(409, 'Ta prośba wygasła. Zaloguj się na tamtym urządzeniu jeszcze raz.');
  }
}

export function approveDevice(ctx: AuthContext, id: number, actor: string): DeviceRow {
  return ctx.db.transaction(() => {
    const device = getDevice(ctx, id);
    assertPending(ctx, device);
    ctx.db.run(
      "UPDATE core_device SET status = 'approved', pin_setup_until = ? WHERE id = ?",
      iso(ctx, PIN_SETUP_MINUTES * MINUTE),
      id,
    );
    audit(ctx, actor, 'Akceptacja urządzenia', `${device.user_name}: ${device.name}`);
    return device;
  });
}

// For the server command: the code is the one shown on the waiting device.
export function approveByCode(ctx: AuthContext, code: string, actor: string): DeviceRow {
  const row = ctx.db.get<{ id: number }>(
    "SELECT id FROM core_device WHERE status = 'pending' AND code = ? ORDER BY id DESC LIMIT 1",
    normalizeCode(code),
  );
  if (!row) throw new HttpError(404, 'Żadne urządzenie nie czeka z tym kodem. Sprawdź kod na ekranie urządzenia.');
  return approveDevice(ctx, row.id, actor);
}

export function rejectDevice(ctx: AuthContext, id: number, actor: string): void {
  ctx.db.transaction(() => {
    const device = getDevice(ctx, id);
    assertPending(ctx, device);
    ctx.db.run("UPDATE core_device SET status = 'rejected' WHERE id = ?", id);
    audit(ctx, actor, 'Odrzucenie urządzenia', `${device.user_name}: ${device.name}`);
  });
}

export function revokeDevice(ctx: AuthContext, id: number, actor: string): void {
  ctx.db.transaction(() => {
    const device = getDevice(ctx, id);
    if (device.status !== 'approved') throw new HttpError(409, 'To urządzenie nie ma już dostępu. Odśwież listę.');
    endSession(ctx, id);
    ctx.db.run('DELETE FROM core_passkey WHERE device_id = ?', id);
    ctx.db.run(
      "UPDATE core_device SET status = 'revoked', pin_hash = NULL, pin_setup_until = NULL WHERE id = ?",
      id,
    );
    audit(ctx, actor, 'Odebranie dostępu', `${device.user_name}: ${device.name}`);
  });
}

export function listDevices(ctx: AuthContext, currentId: number): DeviceList {
  const info = (d: DeviceRow): DeviceInfo => ({
    id: d.id,
    name: d.name,
    userName: d.user_name,
    userRole: d.user_role,
    code: d.code,
    requestedAt: d.requested_at,
    lastSeenAt: d.last_seen_at,
    current: d.id === currentId,
  });
  const pending = ctx.db.all<DeviceRow>(`${SELECT} WHERE d.status = 'pending' AND d.expires_at > ? ORDER BY d.id`, iso(ctx));
  const approved = ctx.db.all<DeviceRow>(`${SELECT} WHERE d.status = 'approved' ORDER BY u.name, d.id`);
  return { pending: pending.map(info), approved: approved.map(info) };
}
