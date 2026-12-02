/** Edge-safe hashing helpers built on WebCrypto. */
const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(input)));
}

export async function hmacSha256(key: string | Uint8Array<ArrayBufferLike>, message: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(message)));
}

/** Peppered hash: used for emails, IPs and tokens so raw values never hit logs or indexes. */
export async function pepperedHash(pepper: string | undefined, value: string): Promise<string> {
  if (!pepper || pepper.length < 16) throw new Error('HASH_PEPPER must be set (>=16 chars)');
  return toHex(await hmacSha256(pepper, value));
}

/** Rotating daily IP hash: lets us rate-limit and audit without storing IPs. */
export async function ipHash(pepper: string | undefined, ip: string | null | undefined): Promise<string | null> {
  if (!ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  return (await pepperedHash(pepper, `ip:${day}:${ip}`)).slice(0, 32);
}

export function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return toHex(b);
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

/** Constant-time string comparison. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
