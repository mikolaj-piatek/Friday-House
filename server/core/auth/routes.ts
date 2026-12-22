// Login, PIN, lock and state routes. Public routes rely only on the secret cookies.
import { HttpError, Reply, type Router } from '../router.ts';
import type { ModuleManifest } from '../modules.ts';
import { levelFor } from '../permissions.ts';
import { bodyObject, text } from '../validate.ts';
import type { AuthContext } from './context.ts';
import type { ModuleInfo } from './contract.ts';
import type { Cookies } from './cookies.ts';
import { normalizeCode, safeEqual } from './crypto.ts';
import { deviceName, loginField, newPassword, passwordField, personName, pinField } from './input.ts';
import { login, setupAdmin } from './login.ts';
import { describeState, lock, setPin, unlock } from './sessions.ts';

export type RouteDeps = {
  ctx: AuthContext;
  cookies: Cookies;
  router: Router;
  manifests: readonly ModuleManifest[];
};

export function registerAuthRoutes({ ctx, cookies, router, manifests, setupCode }: RouteDeps & { setupCode: string | null }): void {
  const PUBLIC = { kind: 'public' } as const;
  const USER = { kind: 'user' } as const;

  router.add('GET', '/api/auth/state', (req) => describeState(ctx, cookies.read(req.headers)), PUBLIC,
    'Etap logowania tego urządzenia; nie przedłuża sesji');

  router.add('POST', '/api/auth/setup', async (req) => {
    const b = bodyObject(req.body);
    const code = normalizeCode(text(b.code, 'Kod z logu serwera', 1, 40));
    if (!setupCode || !safeEqual(code, setupCode)) {
      throw new HttpError(403, 'Nieprawidłowy kod. Przepisz go z logu serwera (po restarcie kod jest nowy).');
    }
    const token = await setupAdmin(ctx, {
      login: loginField(b.login),
      name: personName(b.name),
      password: newPassword(b.password),
      deviceName: deviceName(b.deviceName),
    });
    return new Reply(describeState(ctx, { device: token }), [cookies.device(token)]);
  }, PUBLIC, 'Pierwszy administrator, z jednorazowym kodem z logu');

  router.add('POST', '/api/auth/login', async (req) => {
    const b = bodyObject(req.body);
    const old = cookies.read(req.headers);
    const token = await login(
      ctx,
      { login: loginField(b.login), password: passwordField(b.password), deviceName: deviceName(b.deviceName) },
      old.device,
    );
    const set = [cookies.clearSession()];
    if (token) set.push(cookies.device(token));
    return new Reply(describeState(ctx, { device: token ?? old.device }), set);
  }, PUBLIC, 'Login i hasło; nowe urządzenie czeka na akceptację');

  router.add('POST', '/api/auth/pin', async (req) => {
    const tokens = cookies.read(req.headers);
    const session = await setPin(ctx, tokens, pinField(bodyObject(req.body).pin));
    return new Reply(describeState(ctx, { ...tokens, session }), [cookies.session(session)]);
  }, PUBLIC, 'Ustawienie PIN-u po akceptacji lub logowaniu hasłem');

  router.add('POST', '/api/auth/unlock', async (req) => {
    const tokens = cookies.read(req.headers);
    const session = await unlock(ctx, tokens, pinField(bodyObject(req.body).pin));
    // Renew the device cookie, so a device in use never expires.
    return new Reply(describeState(ctx, { ...tokens, session }), [cookies.session(session), cookies.device(tokens.device!)]);
  }, PUBLIC, 'Odblokowanie PIN-em');

  router.add('POST', '/api/auth/lock', (req) => {
    const { device } = cookies.read(req.headers);
    lock(ctx, { device });
    return new Reply(describeState(ctx, { device }), [cookies.clearSession()]);
  }, PUBLIC, 'Blokada: kończy sesję na serwerze');

  router.add('POST', '/api/auth/touch', () => undefined, USER, 'Aktywność użytkownika; przedłuża sesję');

  router.add('GET', '/api/modules', (req): ModuleInfo[] =>
    manifests
      .map((m) => ({ id: m.id, name: m.name, icon: m.icon, level: levelFor(ctx.db, req.user!, m.id) }))
      .filter((m) => m.level !== 'none'),
  USER, 'Moduły dostępne dla zalogowanej osoby');
}
