// Shared dependencies of the auth services, plus the audit log and lock settings.
import type { Db } from '../db.ts';
import type { AuditEntry } from './contract.ts';

// now() returns milliseconds; tests pass their own clock.
export type AuthContext = { db: Db; now: () => number };

export const MINUTE = 60_000;
export const REQUEST_MINUTES = 15; // how long a device request waits for an admin
export const PIN_SETUP_MINUTES = 15; // how long a new PIN may be set after login or approval

// Current time (plus an offset) as a UTC ISO string.
export function iso(ctx: AuthContext, offsetMs = 0): string {
  return new Date(ctx.now() + offsetMs).toISOString();
}

// Never put secrets here, nor unverified text typed by an unauthenticated person.
export function audit(ctx: AuthContext, actor: string, action: string, detail = ''): void {
  ctx.db.run('INSERT INTO core_audit (at, actor, action, detail) VALUES (?, ?, ?, ?)', iso(ctx), actor, action, detail);
}

export function listAudit(ctx: AuthContext, limit = 200): AuditEntry[] {
  return ctx.db.all<AuditEntry>('SELECT id, at, actor, action, detail FROM core_audit ORDER BY id DESC LIMIT ?', limit);
}

export const IDLE_DEFAULT = 5;
export const IDLE_MAX = 60;

export function getIdleMinutes(ctx: AuthContext): number {
  const row = ctx.db.get<{ value: string }>('SELECT value FROM core_settings WHERE key = ?', 'idle_minutes');
  return row ? Number(JSON.parse(row.value)) : IDLE_DEFAULT;
}

export function setIdleMinutes(ctx: AuthContext, minutes: number, actor: string): void {
  ctx.db.transaction(() => {
    ctx.db.run(
      `INSERT INTO core_settings (key, value, updated_at) VALUES ('idle_minutes', ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      JSON.stringify(minutes),
      iso(ctx),
    );
    audit(ctx, actor, 'Zmiana czasu blokady', `${minutes} min`);
  });
}
