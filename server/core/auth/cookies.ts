// The two secret cookies: a long-lived device token and a session token.
import type { RequestContext } from '../router.ts';

type Headers = RequestContext['headers'];
const YEAR_SECONDS = 365 * 24 * 60 * 60;

export type Cookies = {
  read(headers: Headers): { device?: string; session?: string };
  device(token: string): string;
  session(token: string): string;
  clearSession(): string;
};

export function createCookies(origin: string): Cookies {
  // __Host- forbids overwriting from subdomains, but browsers accept it only over HTTPS.
  const prefix = origin.startsWith('https:') ? '__Host-' : '';
  const names = { device: `${prefix}fh_device`, session: `${prefix}fh_session` };
  const attrs = 'Path=/; HttpOnly; Secure; SameSite=Strict';
  return {
    read(headers) {
      const all = new Map<string, string>();
      for (const part of String(headers.cookie ?? '').split(';')) {
        const eq = part.indexOf('=');
        if (eq > 0) all.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
      }
      return { device: all.get(names.device), session: all.get(names.session) };
    },
    device: (token) => `${names.device}=${token}; ${attrs}; Max-Age=${YEAR_SECONDS}`,
    // No Max-Age: gone when the browser closes. The server enforces the idle limit anyway.
    session: (token) => `${names.session}=${token}; ${attrs}`,
    clearSession: () => `${names.session}=; ${attrs}; Max-Age=0`,
  };
}
