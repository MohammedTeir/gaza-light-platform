/**
 * Server-side JPEG sanitizer (allowlist). Only the segments needed to decode the
 * picture are kept: SOI, JFIF APP0, DQT, SOFn, DHT, DAC, DRI, SOS + scan data, EOI.
 * Everything else is dropped: EXIF/XMP (APP1, including GPS and device data),
 * ICC/MPF (APP2), IPTC (APP13), Adobe (APP14), all other APPn, comments (COM),
 * and any bytes after EOI (motion photos append a whole MP4 there).
 *
 * The admin UI already re-encodes photos in the browser, which drops metadata,
 * but that is only a convenience: the API can be called directly, so this runs
 * on every upload and fails closed on anything it does not understand.
 */

export type JpegResult =
  | { ok: true; bytes: Uint8Array<ArrayBuffer>; width: number; height: number; removed: string[]; trailingBytes: number }
  | { ok: false; error: 'NOT_JPEG' | 'CORRUPT_JPEG' | 'UNSUPPORTED_JPEG' };

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const KEEP = new Set([0xdb /* DQT */, 0xc4 /* DHT */, 0xcc /* DAC */, 0xdd /* DRI */]);

const name = (m: number) =>
  m >= 0xe0 && m <= 0xef ? `APP${m - 0xe0}` : m === 0xfe ? 'COM' : `0x${m.toString(16).toUpperCase()}`;

export function sanitizeJpeg(input: Uint8Array): JpegResult {
  const b = input;
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return { ok: false, error: 'NOT_JPEG' };
  const out: Uint8Array[] = [b.subarray(0, 2)];
  const removed: string[] = [];
  let width = 0;
  let height = 0;
  let sawSos = false;
  let i = 2;

  while (i < b.length) {
    if (b[i] !== 0xff) return { ok: false, error: 'CORRUPT_JPEG' };
    // Fill bytes (0xFF padding) are allowed before a marker.
    while (i < b.length && b[i] === 0xff) i++;
    if (i >= b.length) return { ok: false, error: 'CORRUPT_JPEG' };
    const marker = b[i]!;
    const markerStart = i - 1;
    i++;

    if (marker === 0xd9) {
      // EOI: keep it and cut anything after it.
      if (!sawSos || !width) return { ok: false, error: 'CORRUPT_JPEG' };
      out.push(new Uint8Array([0xff, 0xd9]));
      const trailingBytes = b.length - i;
      if (trailingBytes > 0) removed.push('TRAILING_DATA');
      return { ok: true, bytes: concat(out), width, height, removed: [...new Set(removed)], trailingBytes };
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) return { ok: false, error: 'CORRUPT_JPEG' };

    if (i + 2 > b.length) return { ok: false, error: 'CORRUPT_JPEG' };
    const len = (b[i]! << 8) | b[i + 1]!;
    if (len < 2 || i + len > b.length) return { ok: false, error: 'CORRUPT_JPEG' };
    const segEnd = i + len;
    const payload = b.subarray(i + 2, segEnd);

    if (SOF.has(marker)) {
      if (payload.length < 6) return { ok: false, error: 'CORRUPT_JPEG' };
      height = (payload[1]! << 8) | payload[2]!;
      width = (payload[3]! << 8) | payload[4]!;
      if (!width || !height) return { ok: false, error: 'UNSUPPORTED_JPEG' };
      out.push(b.subarray(markerStart, segEnd));
    } else if (KEEP.has(marker)) {
      out.push(b.subarray(markerStart, segEnd));
    } else if (marker === 0xe0 && isJfif(payload)) {
      // Keep only the fixed JFIF header (identifier, version, density); thumbnail size forced to 0x0.
      out.push(new Uint8Array([0xff, 0xe0, 0x00, 0x10, ...payload.subarray(0, 12), 0x00, 0x00]));
      if (payload.length > 14) removed.push('APP0_THUMBNAIL');
    } else if (marker === 0xda) {
      // SOS: header, then entropy-coded data up to the next real marker.
      sawSos = true;
      let j = segEnd;
      while (j < b.length) {
        if (b[j] === 0xff) {
          const n = b[j + 1];
          if (n === undefined) return { ok: false, error: 'CORRUPT_JPEG' };
          if (n === 0x00 || (n >= 0xd0 && n <= 0xd7)) {
            j += 2; // stuffed byte or restart marker: part of the scan
            continue;
          }
          if (n === 0xff) {
            j += 1;
            continue;
          }
          break;
        }
        j++;
      }
      out.push(b.subarray(markerStart, j));
      i = j;
      continue;
    } else {
      removed.push(name(marker));
    }
    i = segEnd;
  }
  return { ok: false, error: 'CORRUPT_JPEG' };
}

function isJfif(p: Uint8Array): boolean {
  return p.length >= 14 && p[0] === 0x4a && p[1] === 0x46 && p[2] === 0x49 && p[3] === 0x46 && p[4] === 0x00;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
