// Wires the core together. Used by main.ts and by tests.
import { fileURLToPath } from 'node:url';
import type { Server } from 'node:http';
import type { Config } from './config.ts';
import { openDb, type Db } from './db.ts';
import { migrate } from './migrations.ts';
import { createRouter } from './router.ts';
import { createEventBus } from './events.ts';
import { registerModules, type ServerModule } from './modules.ts';
import { createHttpServer } from './http.ts';
import { authorize } from './permissions.ts';

export type App = { db: Db; server: Server; close(): Promise<void> };

export function createApp(config: Config, modules: readonly ServerModule[]): App {
  const db = openDb(config.dbFile);
  try {
    migrate(db, 'core', fileURLToPath(new URL('./migrations/', import.meta.url)));
    const router = createRouter();
    const bus = createEventBus();
    registerModules(modules, { db, bus, router });
    const server = createHttpServer({ router, origin: config.origin, webDir: config.webDir, authorize });
    return {
      db,
      server,
      close: () =>
        new Promise<void>((resolve) => {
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
