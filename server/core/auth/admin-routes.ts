// Administration: devices, household members, permissions, settings, audit log.
import { HttpError } from '../router.ts';
import { bodyObject, idParam, intBetween, oneOf } from '../validate.ts';
import { getIdleMinutes, IDLE_MAX, listAudit, setIdleMinutes } from './context.ts';
import type { Level, Role, Settings, UserList } from './contract.ts';
import { approveDevice, deviceByToken, listDevices, rejectDevice, revokeDevice } from './devices.ts';
import { loginField, newPassword, personName } from './input.ts';
import type { RouteDeps } from './routes.ts';
import { createUser, deleteUser, listUsers, resetPassword, setPermission, updateUser } from './users.ts';

const ROLES: readonly Role[] = ['admin', 'member'];

export function registerAdminRoutes({ ctx, cookies, router, manifests }: RouteDeps): void {
  const ADMIN = { kind: 'admin' } as const;

  router.add('GET', '/api/admin/devices', (req) => {
    const current = deviceByToken(ctx, cookies.read(req.headers).device);
    return listDevices(ctx, current?.id ?? 0);
  }, ADMIN, 'Prośby o dostęp i zaakceptowane urządzenia');

  router.add('POST', '/api/admin/devices/:id/approve', (req) => {
    approveDevice(ctx, idParam(req.params.id), req.user!.name);
  }, ADMIN, 'Akceptacja urządzenia');

  router.add('POST', '/api/admin/devices/:id/reject', (req) => {
    rejectDevice(ctx, idParam(req.params.id), req.user!.name);
  }, ADMIN, 'Odrzucenie prośby');

  router.add('POST', '/api/admin/devices/:id/revoke', (req) => {
    revokeDevice(ctx, idParam(req.params.id), req.user!.name);
  }, ADMIN, 'Odebranie dostępu; sesja kończy się natychmiast');

  router.add('GET', '/api/admin/users', (): UserList => ({
    users: listUsers(ctx),
    modules: manifests.map((m) => ({ id: m.id, name: m.name, levels: ['none', ...m.levels] })),
  }), ADMIN, 'Domownicy z uprawnieniami i lista modułów');

  router.add('POST', '/api/admin/users', async (req) => {
    const b = bodyObject(req.body);
    const user = {
      login: loginField(b.login),
      name: personName(b.name),
      role: oneOf(b.role, 'Rola', ROLES),
      password: newPassword(b.password),
    };
    return { id: await createUser(ctx, user, req.user!.name) };
  }, ADMIN, 'Dodanie domownika');

  router.add('PATCH', '/api/admin/users/:id', (req) => {
    const b = bodyObject(req.body);
    const change = { name: personName(b.name), role: oneOf(b.role, 'Rola', ROLES) };
    updateUser(ctx, idParam(req.params.id), change, req.user!.name);
  }, ADMIN, 'Zmiana imienia i roli');

  router.add('DELETE', '/api/admin/users/:id', (req) => {
    deleteUser(ctx, idParam(req.params.id), req.user!.name);
  }, ADMIN, 'Usunięcie domownika i jego urządzeń');

  router.add('POST', '/api/admin/users/:id/password', async (req) => {
    const password = newPassword(bodyObject(req.body).password);
    await resetPassword(ctx, idParam(req.params.id), password, req.user!.name);
  }, ADMIN, 'Nowe hasło domownika; kończy jego sesje');

  router.add('PUT', '/api/admin/users/:id/permissions/:module', (req) => {
    const manifest = manifests.find((m) => m.id === req.params.module);
    if (!manifest) throw new HttpError(404, 'Nie ma takiego modułu. Odśwież listę.');
    const level = oneOf<Level>(bodyObject(req.body).level, 'Uprawnienia', ['none', ...manifest.levels]);
    setPermission(ctx, idParam(req.params.id), manifest.id, level, req.user!.name);
  }, ADMIN, 'Poziom dostępu domownika do modułu');

  router.add('GET', '/api/admin/settings', (): Settings => ({ idleMinutes: getIdleMinutes(ctx) }), ADMIN, 'Ustawienia blokady');

  router.add('PUT', '/api/admin/settings', (req) => {
    setIdleMinutes(ctx, intBetween(bodyObject(req.body).idleMinutes, 'Minuty bezczynności', 1, IDLE_MAX), req.user!.name);
  }, ADMIN, 'Zmiana czasu blokady');

  router.add('GET', '/api/admin/audit', () => listAudit(ctx), ADMIN, 'Dziennik zdarzeń (200 ostatnich)');
}
