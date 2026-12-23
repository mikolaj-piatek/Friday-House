// HTTP entry: security headers, /healthz, JSON API with limits, static PWA.
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { HttpError, METHODS, Reply, Stream, type Method, type Router, type Guard, type RequestContext } from './router.ts';
import { serveStatic } from './static.ts';
import { log } from './log.ts';
import type { PublicUser } from './auth/contract.ts';

export const MAX_BODY_BYTES = 64 * 1024;

export type HttpOptions = {
  router: Router;
  origin: string;
  webDir: string;
  // Returns the signed-in user (null on public routes) or throws HttpError 401/403.
  authorize: (guard: Guard, headers: IncomingMessage['headers']) => PublicUser | null;
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join('; ');

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data ?? null);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, 'Za dużo danych naraz. Podziel zmianę na mniejsze części.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Za dużo danych naraz. Podziel zmianę na mniejsze części.');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return undefined;
  const type = String(req.headers['content-type'] ?? '');
  if (!type.startsWith('application/json')) {
    throw new HttpError(415, 'Nieobsługiwany format danych. Odśwież aplikację i spróbuj ponownie.');
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Nieprawidłowe dane. Odśwież aplikację i spróbuj ponownie.');
  }
}

async function handleApi(opts: HttpOptions, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (!METHODS.includes(method as Method)) throw new HttpError(405, 'Niedozwolona operacja.');
  if (method !== 'GET') {
    // CSRF protection on top of SameSite=Strict cookies.
    if (req.headers.origin !== opts.origin) {
      throw new HttpError(403, 'Żądanie z nieznanego adresu. Otwórz aplikację z jej właściwego adresu.');
    }
  }
  const found = opts.router.match(method, url.pathname);
  if (found === null) throw new HttpError(404, 'Nie znaleziono. Sprawdź adres lub odśwież aplikację.');
  if (found === 'method') throw new HttpError(405, 'Niedozwolona operacja.');
  const user = opts.authorize(found.guard, req.headers);
  const body = method === 'GET' ? undefined : await readJsonBody(req);
  const ctx: RequestContext = {
    method: method as Method,
    path: url.pathname,
    params: found.params,
    query: url.searchParams,
    body,
    headers: req.headers,
    user,
  };
  let result = await found.handler(ctx);
  if (result instanceof Stream) {
    result.open(res);
    return;
  }
  if (result instanceof Reply) {
    if (result.cookies.length > 0) res.setHeader('Set-Cookie', result.cookies);
    result = result.data;
  }
  if (result === undefined) {
    res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    return;
  }
  sendJson(res, 200, result);
}

export function createHttpServer(opts: HttpOptions): Server {
  return createServer(async (req, res) => {
    setSecurityHeaders(res);
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      sendJson(res, 400, { error: 'Nieprawidłowy adres.' });
      return;
    }
    try {
      if (url.pathname === '/healthz') {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        await handleApi(opts, req, res, url);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        throw new HttpError(405, 'Niedozwolona operacja.');
      }
      serveStatic(opts.webDir, url.pathname, req.method, res);
    } catch (err) {
      if (err instanceof HttpError) {
        if (!res.headersSent) sendJson(res, err.status, { error: err.message });
        else res.end();
        return;
      }
      log.error('request failed', { path: url.pathname, error: err instanceof Error ? err.message : String(err) });
      if (!res.headersSent) sendJson(res, 500, { error: 'Błąd serwera. Spróbuj ponownie za chwilę.' });
      else res.end();
    }
  });
}
