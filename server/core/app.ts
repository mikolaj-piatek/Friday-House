// Wires the core together. Used by main.ts and by tests.
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import type { Config } from './config.ts';
import { openDb, type Db } from './db.ts';
import { migrate } from './migrations.ts';
import { createRouter, type Router } from './router.ts';
import { createEventBus } from './events.ts';
import { registerModules, type ServerModule } from './modules.ts';
import { createHttpServer } from './http.ts';
import { createLive } from './live.ts';
import { allows, levelFor } from './permissions.ts';
import { createAuth } from './auth/index.ts';

export type App = {
  db: Db;
  server: Server;
  router: Router;
  // One-time code for creating the first admin; null when users already exist.
  setupCode: string | null;
  close(): Promise<void>;
};

// `now` is replaced by tests that need to move the clock.
export function createApp(config: Config, modules: readonly ServerModule[], now: () => number = Date.now): App {
  const db = openDb(config.dbFile);
  try {
    migrate(db, 'core', fileURLToPath(new URL('./migrations/', import.meta.url)));
    const router = createRouter();
    const bus = createEventBus();
    const auth = createAuth({ db, now, router, origin: config.origin, manifests: modules.map((m) => m.manifest) });
    const live = createLive({ peek: auth.peek, canRead: (user, id) => allows(levelFor(db, user, id), 'read') });
    router.add('GET', '/api/live', (req) => live.open(req.headers), { kind: 'user', passive: true },
      'Sygnały o zmianach w modułach (SSE); nie przedłuża sesji');
    registerModules(modules, { db, bus, router, live, now });
    const server = createHttpServer({ router, origin: config.origin, webDir: config.webDir, authorize: auth.authorize });
    return {
      db,
      server,
      router,
      setupCode: auth.setupCode,
      close: () =>
        new Promise<void>((resolve) => {
          live.close();
          server.close(() => {
            db.close();
            resolve();
          });
          server.closeAllConnections();
        }),
    };
  } catch (err) {
    db.close();
    throw err;
  }
}
