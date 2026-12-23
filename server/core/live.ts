// Live updates: one Server-Sent Events stream per open app. It carries only signals
// ("module X changed"), never data; the browser then asks the module's own route.
// A stream never extends the session and ends when the session does.
import type { ServerResponse } from 'node:http';
import type { PublicUser } from './auth/contract.ts';
import { Stream, type RequestContext } from './router.ts';

type Headers = RequestContext['headers'];

export type LiveOptions = {
  // Signed-in user of the request that opened the stream, checked again before every message.
  peek: (headers: Headers) => PublicUser | null;
  canRead: (user: PublicUser, moduleId: string) => boolean;
  checkMs?: number;
};

export type Live = {
  open(headers: Headers): Stream;
  changed(moduleId: string): void;
  close(): void;
};

export function createLive({ peek, canRead, checkMs = 15_000 }: LiveOptions): Live {
  const clients = new Map<ServerResponse, Headers>();

  // Calls `use` for every stream with a valid session and ends the others.
  function each(use: (res: ServerResponse, user: PublicUser) => void): void {
    for (const [res, headers] of [...clients]) {
      const user = peek(headers);
      if (user) use(res, user);
      else {
        clients.delete(res);
        res.end();
      }
    }
  }

  // The ping also lets the browser notice a dead connection (see web/core/live.ts).
  const timer = setInterval(() => each((res) => res.write('event: ping\ndata: 1\n\n')), checkMs);
  timer.unref();

  return {
    open: (headers) =>
      new Stream((res) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store, no-transform',
        });
        res.write('retry: 3000\nevent: ready\ndata: 1\n\n');
        clients.set(res, headers);
        res.on('close', () => clients.delete(res));
      }),
    changed(moduleId) {
      each((res, user) => {
        if (canRead(user, moduleId)) res.write(`event: changed\ndata: ${moduleId}\n\n`);
      });
    },
    close() {
      clearInterval(timer);
      for (const res of clients.keys()) res.end();
      clients.clear();
    },
  };
}
