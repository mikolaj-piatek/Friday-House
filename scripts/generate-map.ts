// Generates docs/MAP.md from module manifests and migrations.
//   node scripts/generate-map.ts          write docs/MAP.md
//   node scripts/generate-map.ts --check  fail if docs/MAP.md is out of date
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { ServerModule } from '../server/core/api.ts';
import { createApp } from '../server/core/app.ts';
import { loadConfig } from '../server/core/config.ts';
import { moduleRoutePath } from '../server/core/modules.ts';
import { walk, createdObjects } from './lib/source.ts';

function tablesIn(dir: string): string[] {
  const names: string[] = [];
  for (const file of walk(dir)) {
    if (!file.endsWith('.sql')) continue;
    for (const o of createdObjects(readFileSync(file, 'utf8'))) if (o.kind === 'TABLE') names.push(o.name);
  }
  return [...new Set(names)].sort();
}

function cell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

type CoreRoute = { method: string; path: string; access: string; summary: string };

// Answered in http.ts, before the router.
const HEALTH: CoreRoute = { method: 'GET', path: '/healthz', access: 'publiczny', summary: 'Stan serwera, bez danych' };
const ACCESS = { public: 'publiczny', user: 'zalogowany', admin: 'admin' };

// Core routes come from the real router of an app with an empty in-memory database.
async function coreRoutes(): Promise<CoreRoute[]> {
  const app = createApp({ ...loadConfig({}), dbFile: ':memory:' }, []);
  const routes = app.router.list().map((r) => ({
    method: r.method,
    path: r.path,
    access: r.guard.kind === 'module' ? r.guard.level : ACCESS[r.guard.kind],
    summary: r.summary,
  }));
  await app.close();
  return routes;
}

export function renderMap(modules: readonly ServerModule[], coreMigrations: string, core: readonly CoreRoute[] = []): string {
  const L: string[] = [];
  L.push('# Mapa modułów');
  L.push('');
  L.push('Plik generowany przez `npm run map`. Nie edytuj ręcznie.');
  L.push('');
  L.push('## Rdzeń');
  L.push('');
  L.push('| Metoda | Trasa | Dostęp | Opis |');
  L.push('|---|---|---|---|');
  for (const r of [HEALTH, ...core]) L.push(`| ${r.method} | \`${r.path}\` | ${r.access} | ${cell(r.summary)} |`);
  L.push('');
  L.push(`Tabele: ${['core_migrations', ...tablesIn(coreMigrations)].map((t) => `\`${t}\``).join(', ') || 'brak'}`);
  L.push('');
  L.push('## Moduły');
  L.push('');
  const sorted = [...modules].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
  if (sorted.length === 0) {
    L.push('Brak zarejestrowanych modułów.');
    L.push('');
  }
  for (const mod of sorted) {
    const m = mod.manifest;
    L.push(`### ${m.id}: ${m.name}`);
    L.push('');
    L.push(`Folder: \`modules/${m.id}/\`. Poziomy: ${m.levels.join(', ')}.`);
    L.push('');
    if (m.routes.length > 0) {
      L.push('| Metoda | Trasa | Poziom | Opis |');
      L.push('|---|---|---|---|');
      for (const r of m.routes) {
        L.push(`| ${r.method} | \`${moduleRoutePath(m.id, r.path)}\` | ${r.level} | ${cell(r.summary)} |`);
      }
      L.push('');
    }
    const tables = tablesIn(fileURLToPath(mod.migrations));
    L.push(`Tabele: ${tables.map((t) => `\`${t}\``).join(', ') || 'brak'}`);
    L.push('');
    for (const e of m.events.emits) L.push(`- emituje \`${e.name}\` (${cell(e.payload)}): ${cell(e.summary)}`);
    for (const e of m.events.listens) L.push(`- słucha \`${e}\``);
    if (m.events.emits.length + m.events.listens.length > 0) L.push('');
  }
  L.push('## Zdarzenia');
  L.push('');
  const events = sorted.flatMap((mod) => mod.manifest.events.emits.map((e) => ({ e, from: mod.manifest.id })));
  if (events.length === 0) L.push('Brak.');
  else {
    L.push('| Zdarzenie | Nadawca | Odbiorcy |');
    L.push('|---|---|---|');
    for (const { e, from } of events.sort((a, b) => a.e.name.localeCompare(b.e.name))) {
      const to = sorted.filter((m) => m.manifest.events.listens.includes(e.name)).map((m) => m.manifest.id);
      L.push(`| \`${e.name}\` | ${from} | ${to.join(', ') || '-'} |`);
    }
  }
  L.push('');
  return L.join('\n');
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dirname, '..');
  const { modules } = await import('../server/modules.ts');
  const text = renderMap(modules, path.join(root, 'server', 'core', 'migrations'), await coreRoutes());
  const target = path.join(root, 'docs', 'MAP.md');
  if (process.argv.includes('--check')) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
    if (current !== text) {
      console.error('docs/MAP.md is out of date. Run: npm run map');
      process.exit(1);
    }
    console.log('docs/MAP.md is up to date.');
  } else {
    writeFileSync(target, text);
    console.log('Wrote docs/MAP.md');
  }
}
