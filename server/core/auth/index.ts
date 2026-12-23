// Entry point of the auth core: registers routes and provides the guard for http.ts.
import type { Db } from '../db.ts';
import { HttpError, type Guard, type RequestContext, type Router } from '../router.ts';
import type { ModuleManifest } from '../modules.ts';
import { allows, levelFor } from '../permissions.ts';
import { registerAdminRoutes } from './admin-routes.ts';
import type { AuthContext } from './context.ts';
import type { PublicUser } from './contract.ts';
import { createCookies } from './cookies.ts';
import { randomCode } from './crypto.ts';
import { registerPasskeyRoutes } from './passkey-routes.ts';
import { siteOf } from './passkeys.ts';
import { registerAuthRoutes } from './routes.ts';
import { authenticate } from './sessions.ts';
import { hasUsers } from './users.ts';

export type AuthOptions = {
  db: Db;
  now: () => number;
  router: Router;
  origin: string;
  manifests: readonly ModuleManifest[];
};

export type Auth = {
  setupCode: string | null;
  authorize(guard: Guard, headers: RequestContext['headers']): PublicUser | null;
  // The signed-in user, without extending the session.
  peek(headers: RequestContext['headers']): PublicUser | null;
};

export function createAuth(opts: AuthOptions): Auth {
  const ctx: AuthContext = { db: opts.db, now: opts.now };
  const cookies = createCookies(opts.origin);
  const setupCode = hasUsers(ctx) ? null : randomCode(12);
  registerAuthRoutes({ ctx, cookies, router: opts.router, setupCode, manifests: opts.manifests });
  registerPasskeyRoutes({ ctx, cookies, router: opts.router, manifests: opts.manifests, site: siteOf(opts.origin) });
  registerAdminRoutes({ ctx, cookies, router: opts.router, manifests: opts.manifests });

  return {
    setupCode,
    authorize(guard, headers) {
      if (guard.kind === 'public') return null;
      // Requests the app makes on its own (see web/core/http.ts) must not keep an idle session alive.
      const passive = headers['x-background'] !== undefined || ('passive' in guard && guard.passive === true);
      const signed = authenticate(ctx, cookies.read(headers), !passive);
      if (!signed) throw new HttpError(401, 'Zaloguj się, aby kontynuować.');
      const { user } = signed;
      if (guard.kind === 'admin' && user.role !== 'admin') {
        throw new HttpError(403, 'To może zrobić tylko administrator.');
      }
      if (guard.kind === 'module' && !allows(levelFor(ctx.db, user, guard.moduleId), guard.level)) {
        throw new HttpError(403, 'Nie masz uprawnień do tej operacji. Poproś administratora o dostęp.');
      }
      return user;
    },
    peek: (headers) => authenticate(ctx, cookies.read(headers), false)?.user ?? null,
  };
}
