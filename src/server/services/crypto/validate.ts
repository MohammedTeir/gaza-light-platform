/**
 * Network-aware address & transaction-hash validation. Pure, synchronous,
 * edge-safe (no Node Buffer). Shared by the API and the browser donation UI so
 * a donor sees "wrong network" before a request is ever sent.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Decode(s: string): Uint8Array | null {
  if (!s || /[^1-9A-HJ-NP-Za-km-z]/.test(s)) return null;
  const bytes: number[] = []; // little-endian accumulator
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i]! * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  const leadingZeros = s.match(/^1*/)![0].length;
  return new Uint8Array([...new Array<number>(leadingZeros).fill(0), ...bytes.reverse()]);
}

function base58CheckPayload(s: string): Uint8Array | null {
  const raw = base58Decode(s);
  if (!raw || raw.length < 5) return null;
  const payload = raw.slice(0, -4);
  const checksum = raw.slice(-4);
  const h = sha256(sha256(payload));
  for (let i = 0; i < 4; i++) if (h[i] !== checksum[i]) return null;
  return payload;
}

/* ---- Bech32 / Bech32m (BIP-173 / BIP-350) ---- */
const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
function polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((b >>> i) & 1) chk ^= G[i]!;
  }
  return chk >>> 0;
}
function hrpExpand(hrp: string): number[] {
  return [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
}
export function isValidBech32Btc(addr: string, hrp = 'bc'): boolean {
  if (addr !== addr.toLowerCase() && addr !== addr.toUpperCase()) return false;
  const a = addr.toLowerCase();
  const pos = a.lastIndexOf('1');
  if (pos < 1 || pos + 7 > a.length || a.length > 90 || a.slice(0, pos) !== hrp) return false;
  const data: number[] = [];
  for (const c of a.slice(pos + 1)) {
    const d = BECH32_CHARSET.indexOf(c);
    if (d === -1) return false;
    data.push(d);
  }
  const pm = polymod([...hrpExpand(hrp), ...data]);
  const witnessVersion = data[0]!;
  // v0 uses bech32 (const 1), v1+ (taproot) uses bech32m.
  if (witnessVersion === 0) return pm === 1 && (a.length === 42 || a.length === 62);
  return pm === 0x2bc830a3 && witnessVersion <= 16;
}

export function isValidBitcoinAddress(addr: string): boolean {
  if (/^bc1/i.test(addr)) return isValidBech32Btc(addr);
  const p = base58CheckPayload(addr);
  return !!p && p.length === 21 && (p[0] === 0x00 || p[0] === 0x05);
}

export function toChecksumAddress(addr: string): string {
  const lower = addr.toLowerCase().replace(/^0x/, '');
  const hash = keccak_256(new TextEncoder().encode(lower));
  let out = '0x';
  for (let i = 0; i < lower.length; i++) {
    const nibble = (hash[i >> 1]! >> (i % 2 === 0 ? 4 : 0)) & 0xf;
    out += nibble >= 8 ? lower[i]!.toUpperCase() : lower[i];
  }
  return out;
}

export function isValidEvmAddress(addr: string): boolean {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return false;
  const body = addr.slice(2);
  // All-lower or all-upper carry no checksum; mixed case MUST satisfy EIP-55.
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  return toChecksumAddress(addr) === addr;
}

export function isValidSolanaAddress(addr: string): boolean {
  if (addr.length < 32 || addr.length > 44) return false;
  return base58Decode(addr)?.length === 32;
}

export function isValidTronAddress(addr: string): boolean {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr)) return false;
  const p = base58CheckPayload(addr);
  return !!p && p.length === 21 && p[0] === 0x41;
}

export type ChainKind = 'utxo' | 'evm' | 'solana' | 'tron';

export const ADDRESS_VALIDATORS: Record<ChainKind, (a: string) => boolean> = {
  utxo: isValidBitcoinAddress,
  evm: isValidEvmAddress,
  solana: isValidSolanaAddress,
  tron: isValidTronAddress,
};

export const TX_HASH_VALIDATORS: Record<ChainKind, (h: string) => boolean> = {
  utxo: (h) => /^[0-9a-fA-F]{64}$/.test(h),
  evm: (h) => /^0x[0-9a-fA-F]{64}$/.test(h),
  solana: (h) => h.length >= 64 && h.length <= 90 && base58Decode(h)?.length === 64,
  tron: (h) => /^(0x)?[0-9a-fA-F]{64}$/.test(h),
};

/**
 * Detect which chain family an address most likely belongs to, so the UI can
 * warn: "this looks like a Tron address but you selected Ethereum".
 */
export function detectAddressKind(addr: string): ChainKind | null {
  const a = addr.trim();
  for (const kind of ['evm', 'tron', 'utxo', 'solana'] as const) if (ADDRESS_VALIDATORS[kind](a)) return kind;
  return null;
}

/** Decimal string → integer base units (bigint), rejecting excess precision. */
export function parseUnits(amount: string, decimals: number): bigint {
  if (!/^\d+(\.\d+)?$/.test(amount)) throw new Error('invalid amount');
  const [whole, frac = ''] = amount.split('.');
  if (frac.length > decimals) throw new Error('too many decimals');
  return BigInt(whole!) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0');
}
