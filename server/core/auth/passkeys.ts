// Fingerprint or face unlock (WebAuthn). A passkey works only together with the secret token
// of the device it was added on, and only while the PIN of that device is usable.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { isIP } from 'node:net';
import { log } from '../log.ts';
import { HttpError } from '../router.ts';
import { audit, iso, MINUTE, type AuthContext } from './context.ts';
import { deviceByToken, type DeviceRow } from './devices.ts';
import { approvedDevice, MAX_PIN_FAILURES, startSession, type Tokens } from './sessions.ts';

// Where the passkeys are valid. Changing the domain makes all of them useless.
export type Site = { origin: string; rpId: string };
type Purpose = 'register' | 'unlock';
type PasskeyRow = { credential_id: string; public_key: Uint8Array; counter: number };

const CHALLENGE_MINUTES = 2;
const TIMEOUT_MS = CHALLENGE_MINUTES * MINUTE;
const ALGORITHMS = [-7, -257]; // ES256 (phones, Macs) and RS256 (older Windows Hello)

const NOT_CONFIRMED = 'Nie udało się potwierdzić odcisku palca lub twarzy. Spróbuj ponownie albo użyj PIN-u.';
const NOT_ADDED = 'Nie udało się włączyć odblokowania odciskiem palca lub twarzą. Spróbuj ponownie.';
const NO_PASSKEY = 'Odblokowanie odciskiem palca lub twarzą nie jest tu dostępne. Użyj PIN-u.';

export function siteOf(origin: string): Site {
  return { origin, rpId: new URL(origin).hostname };
}

function assertDomain(site: Site): void {
  if (isIP(site.rpId.replace(/^\[|\]$/g, ''))) {
    throw new HttpError(409, 'Odcisk palca wymaga nazwy domenowej, a nie adresu IP. Otwórz aplikację pod jej domeną.');
  }
}

function saveChallenge(ctx: AuthContext, deviceId: number, purpose: Purpose, challenge: string): void {
  ctx.db.run(
    `INSERT INTO core_passkey_challenge (device_id, purpose, challenge, expires_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (device_id) DO UPDATE SET purpose = excluded.purpose, challenge = excluded.challenge,
       expires_at = excluded.expires_at`,
    deviceId,
    purpose,
    challenge,
    iso(ctx, TIMEOUT_MS),
  );
}

// Deletes the challenge BEFORE the check, so an answer can never be used twice.
function takeChallenge(ctx: AuthContext, deviceId: number, purpose: Purpose): string {
  const row = ctx.db.get<{ challenge: string }>(
    'DELETE FROM core_passkey_challenge WHERE device_id = ? AND purpose = ? AND expires_at > ? RETURNING challenge',
    deviceId,
    purpose,
    iso(ctx),
  );
  if (!row) throw new HttpError(409, 'Minął czas na potwierdzenie. Spróbuj ponownie.');
  return row.challenge;
}

// The library throws on any malformed or wrong answer; the user gets one clear message.
async function verified<T extends { verified: boolean }>(check: Promise<T>, message: string): Promise<T> {
  let result: T;
  try {
    result = await check;
  } catch (err) {
    log.warn('passkey rejected', { reason: err instanceof Error ? err.message.slice(0, 200) : 'unknown' });
    throw new HttpError(403, message);
  }
  if (!result.verified) throw new HttpError(403, message);
  return result;
}

export async function registrationOptions(ctx: AuthContext, site: Site, tokens: Tokens) {
  assertDomain(site);
  const device = approvedDevice(ctx, tokens);
  // The library picks a random user id each time. A stable one would let a synced keychain
  // overwrite the passkey of another device of the same person.
  const options = await generateRegistrationOptions({
    rpName: 'Friday House',
    rpID: site.rpId,
    userName: `${device.user_name} (${device.name})`,
    userDisplayName: device.user_name,
    timeout: TIMEOUT_MS,
    attestationType: 'none',
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'discouraged',
      userVerification: 'required',
    },
    supportedAlgorithmIDs: ALGORITHMS,
  });
  saveChallenge(ctx, device.id, 'register', options.challenge);
  return options;
}

export async function addPasskey(ctx: AuthContext, site: Site, tokens: Tokens, response: object): Promise<void> {
  const device = approvedDevice(ctx, tokens);
  const expectedChallenge = takeChallenge(ctx, device.id, 'register');
  const { registrationInfo } = await verified(
    verifyRegistrationResponse({
      response: response as Parameters<typeof verifyRegistrationResponse>[0]['response'],
      expectedChallenge,
      expectedOrigin: site.origin,
      expectedRPID: site.rpId,
      requireUserVerification: true,
      supportedAlgorithmIDs: ALGORITHMS,
    }),
    NOT_ADDED,
  );
  const { id, publicKey, counter } = registrationInfo!.credential;
  ctx.db.transaction(() => {
    approvedDevice(ctx, tokens); // may have been revoked in the meantime
    if (ctx.db.get('SELECT 1 AS x FROM core_passkey WHERE credential_id = ? AND device_id <> ?', id, device.id)) {
      throw new HttpError(409, NOT_ADDED);
    }
    ctx.db.run(
      `INSERT INTO core_passkey (device_id, credential_id, public_key, counter, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (device_id) DO UPDATE SET credential_id = excluded.credential_id,
         public_key = excluded.public_key, counter = excluded.counter, created_at = excluded.created_at`,
      device.id,
      id,
      publicKey,
      counter,
      iso(ctx),
    );
    audit(ctx, device.user_name, 'Włączenie odcisku palca lub twarzy', device.name);
  });
}

export function removePasskey(ctx: AuthContext, tokens: Tokens): void {
  ctx.db.transaction(() => {
    const device = approvedDevice(ctx, tokens);
    ctx.db.run('DELETE FROM core_passkey_challenge WHERE device_id = ?', device.id);
    if (ctx.db.run('DELETE FROM core_passkey WHERE device_id = ?', device.id).changes === 0) return;
    audit(ctx, device.user_name, 'Wyłączenie odcisku palca lub twarzy', device.name);
  });
}

function passkeyOf(ctx: AuthContext, device: DeviceRow): PasskeyRow {
  const row = ctx.db.get<PasskeyRow>(
    'SELECT credential_id, public_key, counter FROM core_passkey WHERE device_id = ?',
    device.id,
  );
  // Five wrong PINs block the whole device, not only the PIN.
  if (!row || !device.pin_hash || device.pin_failures >= MAX_PIN_FAILURES) throw new HttpError(403, NO_PASSKEY);
  return row;
}

export async function unlockOptions(ctx: AuthContext, site: Site, tokens: Tokens) {
  const device = approvedDevice(ctx, tokens);
  const passkey = passkeyOf(ctx, device);
  const options = await generateAuthenticationOptions({
    rpID: site.rpId,
    allowCredentials: [{ id: passkey.credential_id, transports: ['internal'] }],
    timeout: TIMEOUT_MS,
    userVerification: 'required',
  });
  saveChallenge(ctx, device.id, 'unlock', options.challenge);
  return options;
}

// Returns the session token, exactly like unlocking with the PIN.
export async function unlockWithPasskey(ctx: AuthContext, site: Site, tokens: Tokens, response: object): Promise<string> {
  const device = approvedDevice(ctx, tokens);
  const passkey = passkeyOf(ctx, device);
  const expectedChallenge = takeChallenge(ctx, device.id, 'unlock');
  const { authenticationInfo } = await verified(
    verifyAuthenticationResponse({
      response: response as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
      expectedChallenge,
      expectedOrigin: site.origin,
      expectedRPID: site.rpId,
      credential: {
        id: passkey.credential_id,
        publicKey: new Uint8Array(passkey.public_key),
        counter: passkey.counter,
      },
      requireUserVerification: true,
    }),
    NOT_CONFIRMED,
  );
  return ctx.db.transaction(() => {
    // The device may have been revoked or blocked, or the passkey removed, in the meantime.
    const now = deviceByToken(ctx, tokens.device);
    if (now?.status !== 'approved' || passkeyOf(ctx, now).credential_id !== passkey.credential_id) {
      throw new HttpError(403, NO_PASSKEY);
    }
    ctx.db.run('UPDATE core_passkey SET counter = ? WHERE device_id = ?', authenticationInfo.newCounter, device.id);
    ctx.db.run('UPDATE core_device SET pin_failures = 0 WHERE id = ?', device.id);
    return startSession(ctx, device.id);
  });
}
