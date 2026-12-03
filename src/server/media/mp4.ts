/**
 * Server-side MP4 / MOV (ISO-BMFF) inspector and sanitizer.
 *
 * Location and device data live in metadata boxes: `udta` (Android `©xyz`,
 * QuickTime user data), `meta` (Apple `com.apple.quicktime.location.ISO6709`)
 * and `uuid` (XMP). They can sit at the top level, in `moov`, or in a `trak`.
 * Each one is neutralized in place: its type becomes `free` and its contents are
 * zeroed. Sizes never change, so no sample offset (stco/co64) moves and the file
 * still plays without re-encoding.
 *
 * Fails closed: unknown top-level or moov/trak boxes, fragmented files, tracks
 * other than video and audio (timed metadata, GPS or text tracks keep their data
 * in `mdat`, where it cannot be removed safely), or a missing video track.
 */

export type Reader = (offset: number, length: number) => Promise<Uint8Array>;
export type Patch = { offset: number; bytes: Uint8Array };
export type Mp4Error =
  | 'NOT_MP4'
  | 'CORRUPT_VIDEO'
  | 'UNSUPPORTED_VIDEO_STRUCTURE'
  | 'VIDEO_HAS_DATA_TRACK'
  | 'NO_VIDEO_TRACK'
  | 'VIDEO_HEADER_TOO_LARGE';
export type Mp4Result =
  | { ok: true; mime: 'video/mp4' | 'video/quicktime'; patches: Patch[]; removed: string[]; tracks: string[] }
  | { ok: false; error: Mp4Error; detail?: string };

const MAX_HEADER_BOX = 32 * 1024 * 1024; // moov larger than this is refused
const MAX_META_BOX = 4 * 1024 * 1024; // top-level metadata box read into memory to zero it
const NEUTRALIZE = new Set(['udta', 'meta', 'uuid']);
/** Padding boxes may still hold old bytes left by editing tools: their payload is zeroed too. */
const PADDING = new Set(['free', 'skip', 'wide']);
const MDIA_OK = new Set(['mdhd', 'hdlr', 'minf', 'elng']);
const TOP_OK = new Set(['ftyp', 'moov', 'mdat', 'pdin']);
const MOOV_OK = new Set(['mvhd', 'trak', 'iods']);
const TRAK_OK = new Set(['tkhd', 'edts', 'mdia', 'tref', 'tapt']);
const HANDLERS_OK = new Set(['vide', 'soun']);

type Box = { type: string; start: number; headerSize: number; size: number };

const fourcc = (b: Uint8Array, o: number) => String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);
const u32 = (b: Uint8Array, o: number) => ((b[o]! << 24) >>> 0) + (b[o + 1]! << 16) + (b[o + 2]! << 8) + b[o + 3]!;

/** Parse one box header from `b` at `o`; `limit` is the end of the enclosing region. `fileEnd` resolves size 0. */
function header(b: Uint8Array, o: number, limit: number, base: number): Box | null {
  if (o + 8 > limit) return null;
  let size = u32(b, o);
  const type = fourcc(b, o + 4);
  let headerSize = 8;
  if (size === 1) {
    if (o + 16 > limit) return null;
    const hi = u32(b, o + 8);
    const lo = u32(b, o + 12);
    size = hi * 2 ** 32 + lo;
    headerSize = 16;
  } else if (size === 0) {
    size = limit - o;
  }
  if (size < headerSize || o + size > limit) return null;
  return { type, start: base + o, headerSize, size };
}

function children(b: Uint8Array, from: number, to: number): Box[] | null {
  const out: Box[] = [];
  let o = from;
  while (o < to) {
    if (to - o < 8) return null;
    const h = header(b, o, to, 0);
    if (!h || h.size === 0) return null;
    out.push(h);
    o += h.size;
  }
  return out;
}

function neutralize(b: Uint8Array, box: Box) {
  b.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // 'free'
  b.fill(0, box.start + box.headerSize, box.start + box.size);
}

/** Zeroes a padding box's payload; returns true if it held any non-zero byte. */
function scrub(b: Uint8Array, box: Box): boolean {
  const from = box.start + box.headerSize;
  const to = box.start + box.size;
  let dirty = false;
  for (let i = from; i < to; i++) if (b[i] !== 0) { dirty = true; break; }
  if (dirty) b.fill(0, from, to);
  return dirty;
}

export async function inspectMp4(read: Reader, fileSize: number): Promise<Mp4Result> {
  if (fileSize < 16) return { ok: false, error: 'NOT_MP4' };
  const patches: Patch[] = [];
  const removed: string[] = [];
  const tracks: string[] = [];
  let mime: 'video/mp4' | 'video/quicktime' | null = null;
  let sawMoov = false;
  let offset = 0;
  let first = true;

  for (let guard = 0; offset < fileSize; guard++) {
    if (guard > 10_000) return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE' };
    const remaining = fileSize - offset;
    if (remaining < 8) return { ok: false, error: first ? 'NOT_MP4' : 'CORRUPT_VIDEO' };
    const hb = await read(offset, Math.min(16, remaining));
    const size32 = u32(hb, 0);
    let size = size32;
    let headerSize = 8;
    if (size32 === 1) {
      if (hb.length < 16) return { ok: false, error: 'CORRUPT_VIDEO' };
      size = u32(hb, 8) * 2 ** 32 + u32(hb, 12);
      headerSize = 16;
    } else if (size32 === 0) {
      size = remaining; // "extends to end of file"
    }
    if (size < headerSize || size > remaining) return { ok: false, error: first ? 'NOT_MP4' : 'CORRUPT_VIDEO' };
    const r = await visitTop({ type: fourcc(hb, 4), start: offset, headerSize, size });
    if (r) return r;
    offset += size;
    first = false;
  }

  if (!mime) return { ok: false, error: 'NOT_MP4' };
  if (!sawMoov) return { ok: false, error: 'CORRUPT_VIDEO', detail: 'no moov' };
  if (!tracks.includes('vide')) return { ok: false, error: 'NO_VIDEO_TRACK' };
  return { ok: true, mime, patches, removed: [...new Set(removed)], tracks };

  async function visitTop(box: Box): Promise<Mp4Result | null> {
    if (first) {
      if (box.type !== 'ftyp' || box.size < 16) return { ok: false, error: 'NOT_MP4' };
      const f = await read(box.start, Math.min(box.size, 64));
      mime = fourcc(f, 8) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
      return null;
    }
    if (box.type === 'ftyp') return { ok: false, error: 'CORRUPT_VIDEO' };
    if (PADDING.has(box.type)) {
      if (box.size <= box.headerSize) return null;
      if (box.size > MAX_META_BOX) return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: `large top-level ${box.type}` };
      const bytes = new Uint8Array(await read(box.start, box.size));
      if (scrub(bytes, { ...box, start: 0 })) {
        patches.push({ offset: box.start, bytes });
        removed.push(box.type);
      }
      return null;
    }
    if (NEUTRALIZE.has(box.type)) {
      if (box.size > MAX_META_BOX) return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: `large top-level ${box.type}` };
      const bytes = new Uint8Array(await read(box.start, box.size));
      neutralize(bytes, { ...box, start: 0 });
      patches.push({ offset: box.start, bytes });
      removed.push(box.type);
      return null;
    }
    if (box.type === 'moov') {
      if (sawMoov) return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: 'two moov' };
      sawMoov = true;
      if (box.size > MAX_HEADER_BOX) return { ok: false, error: 'VIDEO_HEADER_TOO_LARGE' };
      const m = new Uint8Array(await read(box.start, box.size));
      const r = sanitizeMoov(m, box.headerSize, removed, tracks);
      if (r) return r;
      patches.push({ offset: box.start, bytes: m });
      return null;
    }
    if (!TOP_OK.has(box.type)) return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: box.type };
    return null;
  }
}

/** Neutralizes metadata inside a moov buffer (in place). Returns an error result, or null when fine. */
function sanitizeMoov(m: Uint8Array, headerSize: number, removed: string[], tracks: string[]): Mp4Result | null {
  const kids = children(m, headerSize, m.length);
  if (!kids) return { ok: false, error: 'CORRUPT_VIDEO' };
  for (const k of kids) {
    if (NEUTRALIZE.has(k.type)) {
      neutralize(m, k);
      removed.push(`moov/${k.type}`);
    } else if (PADDING.has(k.type)) {
      if (scrub(m, k)) removed.push(`moov/${k.type}`);
    } else if (k.type === 'trak') {
      const tk = children(m, k.start + k.headerSize, k.start + k.size);
      if (!tk) return { ok: false, error: 'CORRUPT_VIDEO' };
      let handler: string | null = null;
      for (const t of tk) {
        if (NEUTRALIZE.has(t.type)) {
          neutralize(m, t);
          removed.push(`trak/${t.type}`);
        } else if (PADDING.has(t.type)) {
          if (scrub(m, t)) removed.push(`trak/${t.type}`);
        } else if (t.type === 'mdia') {
          const md = children(m, t.start + t.headerSize, t.start + t.size);
          if (!md) return { ok: false, error: 'CORRUPT_VIDEO' };
          for (const x of md) {
            if (x.type === 'hdlr' && x.size >= x.headerSize + 12) handler = fourcc(m, x.start + x.headerSize + 8);
            if (NEUTRALIZE.has(x.type)) {
              neutralize(m, x);
              removed.push(`mdia/${x.type}`);
            } else if (PADDING.has(x.type)) {
              if (scrub(m, x)) removed.push(`mdia/${x.type}`);
            } else if (!MDIA_OK.has(x.type)) {
              return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: `mdia/${x.type}` };
            }
          }
        } else if (!TRAK_OK.has(t.type)) {
          return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: `trak/${t.type}` };
        }
      }
      if (!handler) return { ok: false, error: 'CORRUPT_VIDEO', detail: 'track without handler' };
      if (!HANDLERS_OK.has(handler)) return { ok: false, error: 'VIDEO_HAS_DATA_TRACK', detail: handler };
      tracks.push(handler);
    } else if (k.type === 'mvex') {
      return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: 'fragmented' };
    } else if (!MOOV_OK.has(k.type)) {
      return { ok: false, error: 'UNSUPPORTED_VIDEO_STRUCTURE', detail: `moov/${k.type}` };
    }
  }
  return null;
}
