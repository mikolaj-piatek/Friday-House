// Tiny path router: exact segments and ":name" parameters, nothing else.
import type { ServerResponse } from 'node:http';
import type { PublicUser } from './auth/contract.ts';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export const METHODS: readonly Method[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export type RequestContext = {
  method: Method;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
  headers: Record<string, string | string[] | undefined>;
  // Signed-in user; null only on public core routes.
  user: PublicUser | null;
};

export type Handler = (req: RequestContext) => unknown | Promise<unknown>;

// A core handler returns this to set cookies next to the JSON answer. Not available to modules.
export class Reply {
  readonly data: unknown;
  readonly cookies: string[];
  constructor(data: unknown, cookies: string[]) {
    this.data = data;
    this.cookies = cookies;
  }
}

// A core handler returns this to keep the connection open and write to it. Not available to modules.
export class Stream {
  readonly open: (res: ServerResponse) => void;
  constructor(open: (res: ServerResponse) => void) {
    this.open = open;
  }
}

// Who may call the route. 'public', 'user' (any signed-in user) and 'admin' are for core routes.
export type Guard =
  | { kind: 'public' | 'user' | 'admin'; passive?: boolean } // passive: does not extend the session
  | { kind: 'module'; moduleId: string; level: 'read' | 'write' };

type Route = { method: Method; segments: string[]; handler: Handler; guard: Guard; summary: string };

export type Match = { handler: Handler; guard: Guard; params: Record<string, string> };

export class HttpError extends Error {
  readonly status: number;
  // message is shown to the user, so it must be Polish and say what to do.
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function split(path: string): string[] {
  return path.split('/').filter((s) => s.length > 0);
}

export function createRouter() {
  const routes: Route[] = [];

  function add(method: Method, path: string, handler: Handler, guard: Guard, summary = ''): void {
    if (!path.startsWith('/')) throw new Error(`Route path must start with "/": ${path}`);
    const segments = split(path);
    const clash = routes.find(
      (r) => r.method === method && r.segments.length === segments.length &&
        r.segments.every((s, i) => s === segments[i] || (s.startsWith(':') && segments[i]!.startsWith(':'))),
    );
    if (clash) throw new Error(`Duplicate route ${method} ${path}`);
    routes.push({ method, segments, handler, guard, summary });
  }

  // Returns null when no path matches, 'method' when the path exists with another method.
  function match(method: string, path: string): Match | null | 'method' {
    const parts = split(path);
    let pathMatched = false;
    for (const r of routes) {
      if (r.segments.length !== parts.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < parts.length; i++) {
        const seg = r.segments[i]!;
        const part = parts[i]!;
        if (seg.startsWith(':')) {
          try {
            params[seg.slice(1)] = decodeURIComponent(part);
          } catch {
            ok = false;
          }
        } else if (seg !== part) ok = false;
        if (!ok) break;
      }
      if (!ok) continue;
      pathMatched = true;
      if (r.method === method) return { handler: r.handler, guard: r.guard, params };
    }
    return pathMatched ? 'method' : null;
  }

  function list(): { method: Method; path: string; guard: Guard; summary: string }[] {
    return routes.map((r) => ({ method: r.method, path: '/' + r.segments.join('/'), guard: r.guard, summary: r.summary }));
  }

  return { add, match, list };
}

export type Router = ReturnType<typeof createRouter>;
