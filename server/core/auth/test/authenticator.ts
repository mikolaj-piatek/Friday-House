// A software fingerprint reader: answers WebAuthn options like a browser with a real device.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';

export type Tweaks = { origin?: string; rpId?: string; userVerified?: boolean; challenge?: string };
type Options = { challenge: string; rpId?: string; rp?: { id?: string } };

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest();
const b64 = (data: Uint8Array) => Buffer.from(data).toString('base64url');

export function createAuthenticator(origin: string) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const id = randomBytes(16);
  let counter = 0;

  function clientData(type: string, options: Options, t: Tweaks): Buffer {
    const challenge = t.challenge ?? options.challenge;
    return Buffer.from(JSON.stringify({ type, challenge, origin: t.origin ?? origin, crossOrigin: false }));
  }

  // rpIdHash, flags (user present, user verified, attested data), counter
  function authData(options: Options, t: Tweaks, attested?: Buffer): Buffer {
    const flags = 0x01 | (t.userVerified === false ? 0 : 0x04) | (attested ? 0x40 : 0);
    const head = Buffer.alloc(5);
    head.writeUInt8(flags, 0);
    head.writeUInt32BE(++counter, 1);
    return Buffer.concat([sha256(t.rpId ?? options.rpId ?? options.rp!.id!), head, attested ?? Buffer.alloc(0)]);
  }

  const answer = (response: object) => ({
    id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {}, response,
  });

  return {
    create(options: Options, t: Tweaks = {}) {
      const key = isoCBOR.encode(new Map<number, number | Uint8Array>([
        [1, 2], [3, -7], [-1, 1],
        [-2, new Uint8Array(Buffer.from(jwk.x!, 'base64url'))],
        [-3, new Uint8Array(Buffer.from(jwk.y!, 'base64url'))],
      ]));
      const attested = Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, key]);
      const attestation = isoCBOR.encode(new Map<string, unknown>([
        ['fmt', 'none'], ['attStmt', new Map()], ['authData', new Uint8Array(authData(options, t, attested))],
      ]) as Parameters<typeof isoCBOR.encode>[0]);
      return answer({ clientDataJSON: b64(clientData('webauthn.create', options, t)), attestationObject: b64(attestation) });
    },
    get(options: Options, t: Tweaks = {}) {
      const client = clientData('webauthn.get', options, t);
      const auth = authData(options, t);
      const signature = sign('sha256', Buffer.concat([auth, sha256(client)]), privateKey);
      return answer({ clientDataJSON: b64(client), authenticatorData: b64(auth), signature: b64(signature) });
    },
    setCounter: (n: number) => { counter = n; },
  };
}
