// Per-user, per-module access levels. Read from the database on every request,
// so a change works from the next request on. Admins always have full access.
import type { Db } from './db.ts';
import type { Level, PublicUser } from './auth/contract.ts';

export type PermissionLevel = Level;

const RANK: Record<PermissionLevel, number> = { none: 0, read: 1, write: 2 };

export function levelFor(db: Db, user: PublicUser, moduleId: string): PermissionLevel {
  if (user.role === 'admin') return 'write';
  const row = db.get<{ level: PermissionLevel }>(
    'SELECT level FROM core_permission WHERE user_id = ? AND module_id = ?',
    user.id,
    moduleId,
  );
  return row?.level ?? 'none';
}

export function allows(actual: PermissionLevel, required: 'read' | 'write'): boolean {
  return RANK[actual] >= RANK[required];
}

export function setLevel(db: Db, userId: number, moduleId: string, level: PermissionLevel): void {
  if (level === 'none') {
    db.run('DELETE FROM core_permission WHERE user_id = ? AND module_id = ?', userId, moduleId);
    return;
  }
  db.run(
    `INSERT INTO core_permission (user_id, module_id, level) VALUES (?, ?, ?)
     ON CONFLICT (user_id, module_id) DO UPDATE SET level = excluded.level`,
    userId,
    moduleId,
    level,
  );
}
