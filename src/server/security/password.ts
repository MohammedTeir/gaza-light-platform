/**
 * Password hashing with PBKDF2-SHA256 via WebCrypto (available on Workers;
 * bcrypt/argon2 native modules are not). Format:
 *   pbkdf2$sha256$<iterations>$<saltHex>$<hashHex>
 * Workers cap PBKDF2 at 100k iterations, so we use exactly that.
 */
import { timingSafeEqual, toHex } from './hash';

export const PBKDF2_ITERATIONS = 100_000;

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return toHex(bits);
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return `pbkdf2$sha256$${iterations}$${toHex(salt)}$${await derive(password, salt, iterations)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, algo, iter, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'pbkdf2' || algo !== 'sha256' || !iter || !saltHex || !hashHex) return false;
  const iterations = Number(iter);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) return false;
  return timingSafeEqual(await derive(password, fromHex(saltHex), iterations), hashHex);
}

/** A precomputed hash used to equalise timing when the user does not exist. */
export const DUMMY_HASH = 'pbkdf2$sha256$100000$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';
