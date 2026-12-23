// Routes of the shopping list. Every change goes through POST /sync, online and offline alike.
import { bodyObject, HttpError, type ServerModule } from '../../server/core/api.ts';
import { LIMITS, type SyncAnswer } from './contract.ts';
import { manifest } from './manifest.ts';
import { parseOp } from './ops.ts';
import { applyOp, readState } from './store.ts';

export const serverModule: ServerModule = {
  manifest,
  migrations: new URL('./migrations/', import.meta.url),
  register({ db, route, now, changed }) {
    const time = () => new Date(now()).toISOString();

    route('GET', '/state', () => readState(db, time()));

    route('POST', '/sync', (req): SyncAnswer => {
      const { ops } = bodyObject(req.body);
      if (!Array.isArray(ops) || ops.length > LIMITS.opsPerRequest) {
        throw new HttpError(400, 'Nieprawidłowe dane. Odśwież aplikację i spróbuj ponownie.');
      }
      const at = time();
      const rejected: SyncAnswer['rejected'] = [];
      let applied = 0;
      db.transaction(() => {
        for (const raw of ops as unknown[]) {
          try {
            const op = parseOp(raw, at);
            if (db.transaction(() => applyOp(db, op, at))) applied++;
          } catch (err) {
            // One bad operation must not block the rest of the device's queue.
            if (!(err instanceof HttpError)) throw err;
            const id = (raw as { id?: unknown } | null)?.id;
            rejected.push({ id: typeof id === 'string' ? id : '', error: err.message });
          }
        }
      });
      if (applied > 0) changed();
      return { state: readState(db, at), rejected };
    });
  },
};
