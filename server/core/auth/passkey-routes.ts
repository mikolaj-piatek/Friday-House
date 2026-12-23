// Routes of fingerprint or face unlock. Adding and removing needs an open session.
import { Reply } from '../router.ts';
import { bodyObject } from '../validate.ts';
import { addPasskey, registrationOptions, removePasskey, unlockOptions, unlockWithPasskey, type Site } from './passkeys.ts';
import type { RouteDeps } from './routes.ts';
import { describeState } from './sessions.ts';

export function registerPasskeyRoutes({ ctx, cookies, router, site }: RouteDeps & { site: Site }): void {
  const PUBLIC = { kind: 'public' } as const;
  const USER = { kind: 'user' } as const;

  router.add('POST', '/api/auth/passkey/options', (req) => registrationOptions(ctx, site, cookies.read(req.headers)), USER,
    'Początek włączania odcisku palca lub twarzy');

  router.add('POST', '/api/auth/passkey', async (req) => {
    const tokens = cookies.read(req.headers);
    await addPasskey(ctx, site, tokens, bodyObject(req.body));
    return describeState(ctx, tokens);
  }, USER, 'Włączenie odcisku palca lub twarzy na tym urządzeniu');

  router.add('DELETE', '/api/auth/passkey', (req) => {
    const tokens = cookies.read(req.headers);
    removePasskey(ctx, tokens);
    return describeState(ctx, tokens);
  }, USER, 'Wyłączenie odcisku palca lub twarzy');

  router.add('POST', '/api/auth/unlock/passkey/options', (req) => unlockOptions(ctx, site, cookies.read(req.headers)), PUBLIC,
    'Początek odblokowania odciskiem palca lub twarzą');

  router.add('POST', '/api/auth/unlock/passkey', async (req) => {
    const tokens = cookies.read(req.headers);
    const session = await unlockWithPasskey(ctx, site, tokens, bodyObject(req.body));
    return new Reply(describeState(ctx, { ...tokens, session }), [cookies.session(session), cookies.device(tokens.device!)]);
  }, PUBLIC, 'Odblokowanie odciskiem palca lub twarzą');
}
