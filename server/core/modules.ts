// Module manifest types, validation and registration.
// The core never names modules: it only receives the list from server/modules.ts.
import { fileURLToPath } from 'node:url';
import type { Db } from './db.ts';
import type { EventBus } from './events.ts';
import { scopedEvents } from './events.ts';
import type { Live } from './live.ts';
import { migrate } from './migrations.ts';
import { METHODS, type Handler, type Method, type Router } from './router.ts';

export type RouteLevel = 'read' | 'write';

export type RouteSpec = { method: Method; path: string; level: RouteLevel; summary: string };
export type EventSpec = { name: string; payload: string; summary: string };

export type ModuleManifest = {
  id: string; // lowercase, also the table prefix: `${id}_...`
  name: string; // Polish, shown in the UI
  icon: string;
  levels: readonly RouteLevel[]; // levels this module distinguishes
  routes: readonly RouteSpec[]; // mounted under /api/m/<id>
  events: { emits: readonly EventSpec[]; listens: readonly string[] };
};

export type ModuleContext = {
  db: Db;
  events: EventBus;
  now(): number; // milliseconds; use it instead of Date.now(), tests move this clock
  changed(): void; // tells open apps to load this module's data again; call after the transaction
  route(method: Method, path: string, handler: Handler): void;
};

export type ServerModule = {
  manifest: ModuleManifest;
  migrations: URL; // e.g. new URL('./migrations/', import.meta.url)
  register(ctx: ModuleContext): void;
};

const ID = /^[a-z][a-z0-9]{1,30}$/;
const LEVELS: readonly string[] = ['read', 'write'];

export function moduleRoutePath(id: string, path: string): string {
  return `/api/m/${id}${path === '/' ? '' : path}`;
}

// Throws on any problem: the server must not start with an invalid manifest.
export function validateManifest(m: ModuleManifest): void {
  const where = `Module ${m.id}`;
  if (!ID.test(m.id)) throw new Error(`${where}: id must match ${ID}`);
  if (m.id === 'core') throw new Error(`${where}: id "core" is reserved`);
  if (!m.name || !m.icon) throw new Error(`${where}: name and icon are required`);
  for (const l of m.levels) if (!LEVELS.includes(l)) throw new Error(`${where}: unknown level ${l}`);
  const seen = new Set<string>();
  for (const r of m.routes) {
    const key = `${r.method} ${r.path}`;
    if (!METHODS.includes(r.method)) throw new Error(`${where}: bad method in ${key}`);
    if (!r.path.startsWith('/')) throw new Error(`${where}: path must start with "/" in ${key}`);
    if (!r.level || !LEVELS.includes(r.level)) throw new Error(`${where}: route ${key} has no permission level`);
    if (!m.levels.includes(r.level)) throw new Error(`${where}: route ${key} uses level not in manifest.levels`);
    if (r.method !== 'GET' && r.level !== 'write') throw new Error(`${where}: ${key} changes data and needs level write`);
    if (seen.has(key)) throw new Error(`${where}: duplicate route ${key}`);
    seen.add(key);
  }
  for (const e of m.events.emits) {
    if (!e.name.startsWith(`${m.id}.`)) throw new Error(`${where}: event ${e.name} must start with "${m.id}."`);
  }
}

export type ModuleDeps = { db: Db; bus: EventBus; router: Router; live: Pick<Live, 'changed'>; now: () => number };

export function registerModules(list: readonly ServerModule[], deps: ModuleDeps): void {
  const ids = new Set<string>();
  for (const mod of list) {
    const m = mod.manifest;
    validateManifest(m);
    if (ids.has(m.id)) throw new Error(`Duplicate module id ${m.id}`);
    ids.add(m.id);
    migrate(deps.db, m.id, fileURLToPath(mod.migrations));

    const handled = new Set<string>();
    const ctx: ModuleContext = {
      db: deps.db,
      events: scopedEvents(deps.bus, m.id, m.events.emits.map((e) => e.name), m.events.listens),
      now: deps.now,
      changed: () => deps.live.changed(m.id),
      route(method, path, handler) {
        const spec = m.routes.find((r) => r.method === method && r.path === path);
        if (!spec) throw new Error(`Module ${m.id}: route ${method} ${path} is not declared in manifest`);
        handled.add(`${method} ${path}`);
        deps.router.add(method, moduleRoutePath(m.id, path), handler, { kind: 'module', moduleId: m.id, level: spec.level }, spec.summary);
      },
    };
    mod.register(ctx);
    for (const r of m.routes) {
      if (!handled.has(`${r.method} ${r.path}`)) {
        throw new Error(`Module ${m.id}: declared route ${r.method} ${r.path} has no handler`);
      }
    }
  }
}
