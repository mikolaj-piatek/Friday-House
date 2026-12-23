// Fingerprint or face unlock in the browser. Converts between the server's JSON and WebAuthn
// by hand, because the built-in JSON helpers are missing in older mobile browsers.
import { useEffect, useState } from 'preact/hooks';
import type { AuthState } from '../../../server/core/auth/contract.ts';
import { http } from '../http.ts';

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

function toText(data: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(data)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function isSupported(): Promise<boolean> {
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false; // no HTTPS, or an old browser
  }
}

// null while checking.
export function usePasskeySupport(): boolean | null {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => void isSupported().then(setSupported), []);
  return supported;
}

// The system dialog reports cancelling, a timeout and a wrong finger in the same way.
async function ask(dialog: Promise<Credential | null>, message: string): Promise<PublicKeyCredential> {
  try {
    const credential = await dialog;
    if (credential) return credential as PublicKeyCredential;
  } catch {
    // Browser messages are technical and not in Polish.
  }
  throw new Error(message);
}

function answer(credential: PublicKeyCredential, response: Record<string, string>) {
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: credential.type,
    clientExtensionResults: {},
    response: { clientDataJSON: toText(credential.response.clientDataJSON), ...response },
  };
}

export async function addPasskey(): Promise<AuthState> {
  const o = await http.post<PublicKeyCredentialCreationOptionsJSON>('/api/auth/passkey/options');
  const credential = await ask(
    navigator.credentials.create({
      publicKey: {
        rp: o.rp,
        user: { ...o.user, id: toBytes(o.user.id) },
        challenge: toBytes(o.challenge),
        pubKeyCredParams: o.pubKeyCredParams as PublicKeyCredentialParameters[],
        timeout: o.timeout,
        attestation: 'none',
        authenticatorSelection: o.authenticatorSelection,
      },
    }),
    'Nie włączono. Sprawdź, czy telefon lub komputer ma ustawiony odcisk palca albo twarz, i spróbuj ponownie.',
  );
  const r = credential.response as AuthenticatorAttestationResponse;
  return http.post('/api/auth/passkey', answer(credential, { attestationObject: toText(r.attestationObject) }));
}

export const removePasskey = () => http.del<AuthState>('/api/auth/passkey');

export async function unlockWithPasskey(): Promise<AuthState> {
  const o = await http.post<PublicKeyCredentialRequestOptionsJSON>('/api/auth/unlock/passkey/options');
  const credential = await ask(
    navigator.credentials.get({
      publicKey: {
        rpId: o.rpId,
        challenge: toBytes(o.challenge),
        timeout: o.timeout,
        userVerification: 'required',
        allowCredentials: o.allowCredentials?.map((c) => ({
          type: 'public-key' as const,
          id: toBytes(c.id),
          transports: c.transports as AuthenticatorTransport[],
        })),
      },
    }),
    'Nie potwierdzono odcisku palca lub twarzy. Spróbuj ponownie albo wpisz PIN.',
  );
  const r = credential.response as AuthenticatorAssertionResponse;
  return http.post('/api/auth/unlock/passkey', answer(credential, {
    authenticatorData: toText(r.authenticatorData),
    signature: toText(r.signature),
  }));
}
