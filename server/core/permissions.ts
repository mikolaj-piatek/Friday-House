// Server-side permission check for every guarded route.
// Stage 0: no users exist yet, so every module route is denied (safe default).
// Stage 1 replaces this with session + per-user module levels.
import type { IncomingMessage } from 'node:http';
import type { Guard } from './router.ts';

export type PermissionLevel = 'none' | 'read' | 'write';

export function authorize(guard: Guard, _req: IncomingMessage): boolean {
  if (guard.kind === 'public') return true;
  return false;
}
