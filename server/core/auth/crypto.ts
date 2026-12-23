// Password/PIN hashing, random tokens and short human-readable codes.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

const LOG_N = 15;
const R = 8;
const P = 1;
const KEY_BYTES = 32;

function derive(secret: string, salt: Buffer, logN: number, r: number, p: number): Promise<Buffer> {
  const opts = { N: 2 ** logN, r, p, maxmem: 64 * 1024 * 1024 };
  return new Promise((resolve, reject) => {
    scrypt(secret.normalize('NFKC'), salt, KEY_BYTES, opts, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

// Format: scrypt$logN$r$p$salt$key, so the cost can grow without breaking old hashes.
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(secret, salt, LOG_N, R, P);
  return ['scrypt', LOG_N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

// Used when there is nothing to compare with, so the answer takes equally long.
const DUMMY = `scrypt$${LOG_N}$${R}$${P}$${Buffer.alloc(16).toString('base64url')}$${Buffer.alloc(KEY_BYTES).toString('base64url')}`;

export async function verifySecret(secret: string, stored: string | null | undefined): Promise<boolean> {
  const [, logN, r, p, salt, key] = (stored ?? DUMMY).split('$');
  const actual = await derive(secret, Buffer.from(salt!, 'base64url'), Number(logN), Number(r), Number(p));
  return timingSafeEqual(actual, Buffer.from(key!, 'base64url')) && Boolean(stored);
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));
}

// Without I, L, O, 0 and 1, which are easy to confuse.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export function normalizeCode(text: string): string {
  return text.toUpperCase().replace(/[\s-]/g, '');
}
