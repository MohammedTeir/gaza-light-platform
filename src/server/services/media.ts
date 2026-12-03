/**
 * Photos and video for projects and field updates, stored in R2 (binding MEDIA).
 *
 * Privacy model (fails closed):
 *  - Every upload is sanitized on the server (media/jpeg.ts, media/mp4.ts). The
 *    browser-side resize in the admin is a convenience, never the guarantee.
 *  - Only JPEG images (the admin converts photos to JPEG before upload) and
 *    MP4/MOV video are accepted.
 *  - A file is public only when it is ready, privacy-confirmed by an editor
 *    (no identifiable children, names, documents or locations; alt text in both
 *    languages), and its parent is public. For field updates that includes the
 *    publication delay. The file route re-checks this against D1 on every request.
 */
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { fieldUpdates, mediaAssets, projects, type FieldUpdate, type MediaAsset } from '../db/schema';
import type { AppContext } from '../context';
import { inspectMp4, type Patch } from '../media/mp4';

export const MEDIA_LIMITS = {
  imageBytes: 8 * 1024 * 1024,
  thumbBytes: 2 * 1024 * 1024,
  videoBytes: 200 * 1024 * 1024,
  /** R2 multipart: every part except the last must have this exact size (>= 5 MiB). */
  partBytes: 8 * 1024 * 1024,
  maxDimension: 4096,
  maxPerParent: 40,
} as const;

export const VARIANTS = ['main', 'thumb', 'poster'] as const;
export type Variant = (typeof VARIANTS)[number];

export type PublicMedia = Pick<MediaAsset, 'id' | 'kind' | 'role' | 'width' | 'height' | 'altEn' | 'altAr' | 'captionEn' | 'captionAr'> & {
  thumb: boolean;
  poster: boolean;
};

export function bucket(ctx: AppContext): R2Bucket | null {
  return ctx.env.MEDIA ?? null;
}

/** R2 key layout: media/<id>/main (sanitized file), thumb.jpg, poster.jpg, upload (raw video while sanitizing). */
export const keyFor = (id: string, variant: Variant | 'upload') => `media/${id}/${variant === 'thumb' || variant === 'poster' ? `${variant}.jpg` : variant}`;

export function toPublic(a: MediaAsset): PublicMedia {
  return {
    id: a.id,
    kind: a.kind,
    role: a.role,
    width: a.width,
    height: a.height,
    altEn: a.altEn,
    altAr: a.altAr,
    captionEn: a.captionEn,
    captionAr: a.captionAr,
    thumb: !!a.thumbKey,
    poster: !!a.posterKey,
  };
}

/** Ready + privacy-confirmed media for the given parents, in display order (public lists). */
export async function publicMediaFor(ctx: AppContext, by: 'project' | 'field_update', parentIds: string[]): Promise<Map<string, PublicMedia[]>> {
  const out = new Map<string, PublicMedia[]>();
  if (!parentIds.length) return out;
  const col = by === 'project' ? mediaAssets.projectId : mediaAssets.fieldUpdateId;
  const rows = await ctx.db
    .select()
    .from(mediaAssets)
    .where(and(inArray(col, parentIds), eq(mediaAssets.status, 'ready'), eq(mediaAssets.privacyConfirmed, true), isNotNull(mediaAssets.mainKey)))
    .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));
  for (const r of rows) {
    const pid = (by === 'project' ? r.projectId : r.fieldUpdateId)!;
    const list = out.get(pid) ?? [];
    list.push(toPublic(r));
    out.set(pid, list);
  }
  return out;
}

export function fieldUpdateIsPublic(u: Pick<FieldUpdate, 'status' | 'publishedAt' | 'eventDate'>, delayHours: number, now = Date.now()): boolean {
  if (u.status !== 'published' || !u.publishedAt || Date.parse(u.publishedAt) > now) return false;
  return Date.parse(`${u.eventDate}T00:00:00Z`) <= now - delayHours * 3600_000;
}

/** The single visibility rule for serving a file publicly. Reads D1, never the cache. */
export async function publicAsset(ctx: AppContext, id: string): Promise<MediaAsset | null> {
  const a = (await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1))[0];
  if (!a || a.status !== 'ready' || !a.privacyConfirmed || !a.mainKey) return null;
  if (a.projectId) {
    const p = (await ctx.db.select({ published: projects.published }).from(projects).where(eq(projects.id, a.projectId)).limit(1))[0];
    return p?.published ? a : null;
  }
  if (a.fieldUpdateId) {
    const u = (await ctx.db
      .select({ status: fieldUpdates.status, publishedAt: fieldUpdates.publishedAt, eventDate: fieldUpdates.eventDate })
      .from(fieldUpdates)
      .where(eq(fieldUpdates.id, a.fieldUpdateId))
      .limit(1))[0];
    const delay = Number(ctx.env.FIELD_PUBLISH_DELAY_HOURS ?? '72') || 72;
    return u && fieldUpdateIsPublic(u, delay) ? a : null;
  }
  return null;
}

export function variantKey(a: MediaAsset, v: Variant): string | null {
  return v === 'main' ? a.mainKey : v === 'thumb' ? a.thumbKey : a.posterKey;
}

export function variantMime(a: MediaAsset, v: Variant): string {
  return v === 'main' ? a.mime : 'image/jpeg';
}

/**
 * Streams an R2 object with byte-range and conditional support (Safari will not
 * play video without ranges). Locked-down headers: the file can never run as a page.
 */
export async function serveObject(b: R2Bucket, key: string, mime: string, req: Request, cacheControl: string): Promise<Response> {
  const range = parseRange(req.headers.get('range'));
  const inm = req.headers.get('if-none-match')?.replace(/^W\//, '').replace(/"/g, '').trim();
  let obj: R2Object | R2ObjectBody | null;
  try {
    obj = await b.get(key, { ...(range ? { range } : {}), ...(inm ? { onlyIf: { etagDoesNotMatch: inm } } : {}) });
  } catch {
    // Range outside the object.
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */*' } });
  }
  if (!obj) return new Response('Not found', { status: 404 });
  const headers = new Headers({
    'Content-Type': mime,
    'Cache-Control': cacheControl,
    'Accept-Ranges': 'bytes',
    ETag: obj.httpEtag,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers });
  if (range) {
    const start = 'suffix' in range ? Math.max(0, obj.size - range.suffix) : range.offset;
    const end = 'suffix' in range ? obj.size - 1 : Math.min(obj.size - 1, range.length !== undefined ? range.offset + range.length - 1 : obj.size - 1);
    headers.set('Content-Range', `bytes ${start}-${end}/${obj.size}`);
    headers.set('Content-Length', String(end - start + 1));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { status: 200, headers });
}

/** Single byte range only ("bytes=a-b", "bytes=a-", "bytes=-n"); anything else is served whole. */
export function parseRange(h: string | null): { offset: number; length?: number } | { suffix: number } | null {
  const m = h?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    return suffix > 0 ? { suffix } : null;
  }
  const offset = Number(m[1]);
  if (m[2] === '') return { offset };
  const last = Number(m[2]);
  return last >= offset ? { offset, length: last - offset + 1 } : null;
}

/** Reads a byte range of an R2 object (for the MP4 inspector). */
export function r2Reader(b: R2Bucket, key: string) {
  return async (offset: number, length: number): Promise<Uint8Array> => {
    if (length <= 0) return new Uint8Array(0);
    const o = await b.get(key, { range: { offset, length } });
    if (!o) throw new Error('object vanished');
    return new Uint8Array(await o.arrayBuffer());
  };
}

/**
 * Sanitizes an uploaded video. Returns the key of the clean object. With nothing
 * to remove, the uploaded object is used as is; otherwise a patched copy is
 * streamed to the final key (sizes are unchanged, so it is a byte-for-byte copy
 * with a few regions replaced) and the upload is deleted.
 */
export async function finalizeVideo(b: R2Bucket, id: string, uploadKey: string, size: number) {
  const r = await inspectMp4(r2Reader(b, uploadKey), size);
  if (!r.ok) {
    await b.delete(uploadKey);
    return r;
  }
  if (!r.patches.length) return { ...r, key: uploadKey };
  const key = keyFor(id, 'main');
  await writePatched(b, uploadKey, key, size, r.patches, r.mime);
  await b.delete(uploadKey);
  return { ...r, key };
}

async function writePatched(b: R2Bucket, src: string, dst: string, size: number, patches: Patch[], mime: string) {
  const sorted = [...patches].sort((x, y) => x.offset - y.offset);
  type Seg = { from: number; to: number } | { bytes: Uint8Array };
  const segs: Seg[] = [];
  let pos = 0;
  for (const p of sorted) {
    if (p.offset > pos) segs.push({ from: pos, to: p.offset });
    segs.push({ bytes: p.bytes });
    pos = p.offset + p.bytes.length;
  }
  if (pos < size) segs.push({ from: pos, to: size });
  const httpMetadata = { contentType: mime };

  if (typeof FixedLengthStream === 'undefined') {
    // Node test runtime: assemble in memory (test files are tiny).
    const out = new Uint8Array(size);
    let o = 0;
    for (const s of segs) {
      const bytes = 'bytes' in s ? s.bytes : new Uint8Array(await (await b.get(src, { range: { offset: s.from, length: s.to - s.from } }))!.arrayBuffer());
      out.set(bytes, o);
      o += bytes.length;
    }
    await b.put(dst, out, { httpMetadata });
    return;
  }
  // Workers: stream through a fixed-length pipe so memory stays flat for large files.
  const { readable, writable } = new FixedLengthStream(size);
  const put = b.put(dst, readable, { httpMetadata });
  let writer = writable.getWriter();
  for (const s of segs) {
    if ('bytes' in s) {
      await writer.write(s.bytes);
      continue;
    }
    writer.releaseLock();
    const part = await b.get(src, { range: { offset: s.from, length: s.to - s.from } });
    if (!part) throw new Error('object vanished');
    // Native pipe: bytes move without passing through JS (keeps CPU time flat for large files).
    await part.body.pipeTo(writable, { preventClose: true });
    writer = writable.getWriter();
  }
  await writer.close();
  await put;
}

/** Deletes every R2 object of an asset (and aborts an unfinished upload). */
export async function deleteObjects(b: R2Bucket | null, a: MediaAsset) {
  if (!b) return;
  if (a.status === 'uploading' && a.uploadId && a.uploadKey) {
    await b.resumeMultipartUpload(a.uploadKey, a.uploadId).abort().catch(() => undefined);
  }
  const keys = [a.mainKey, a.thumbKey, a.posterKey, a.uploadKey].filter((k): k is string => !!k);
  if (keys.length) await b.delete([...new Set(keys)]);
}

/** Removes all media of a parent (before the parent row is deleted). Returns the removed rows. */
export async function deleteMediaOf(ctx: AppContext, by: 'project' | 'field_update', parentId: string): Promise<MediaAsset[]> {
  const col = by === 'project' ? mediaAssets.projectId : mediaAssets.fieldUpdateId;
  const rows = await ctx.db.select().from(mediaAssets).where(eq(col, parentId));
  for (const a of rows) await deleteObjects(bucket(ctx), a);
  if (rows.length) await ctx.db.delete(mediaAssets).where(eq(col, parentId));
  return rows;
}
