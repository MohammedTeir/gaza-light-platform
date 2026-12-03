/** Media API: upload, server-side sanitizing, privacy gate, visibility, ranges, cleanup. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setup } from './helpers';

type S = Awaited<ReturnType<typeof setup>>;
const fx = (n: string) => new Uint8Array(readFileSync(join(process.cwd(), 'tests/fixtures', n)));
const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s));
const PROJECT = {
  slug: 'winter-kits',
  pillarId: 'pil_shelter',
  titleEn: 'Winter kits',
  titleAr: 'حقائب الشتاء',
  summaryEn: 'Planned winter kits.',
  summaryAr: 'حقائب شتوية مخطط لها.',
};

describe('media', () => {
  let s: S;
  let projectId: string;
  let imageId: string;
  let videoId: string;

  beforeAll(async () => {
    s = await setup();
    await s.createUser('editor@gazalight.org', 'editor');
    await s.createUser('viewer@gazalight.org', 'viewer');
    await s.loginAs('editor@gazalight.org');
    const p = await s.call('POST', '/api/admin/projects', PROJECT);
    expect(p.status).toBe(201);
    projectId = p.json.id;
  });
  afterAll(() => s.mf.dispose());

  async function uploadImage(file: Uint8Array<ArrayBuffer>) {
    const c = await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'image', sizeBytes: file.length });
    expect(c.status).toBe(201);
    const r = await s.raw('PUT', `/api/admin/media/${c.json.item.id}/file/main`, file);
    return { id: c.json.item.id as string, res: r, json: (await r.json()) as any };
  }

  it('sanitizes an uploaded JPEG on the server and stores no location or device data', async () => {
    const u = await uploadImage(fx('gps.jpg'));
    expect(u.res.status).toBe(200);
    imageId = u.id;
    expect(u.json.item).toMatchObject({ status: 'ready', width: 320, height: 200, privacyConfirmed: false, hasMain: true });
    expect(u.json.item).not.toHaveProperty('mainKey');
    expect(u.json.removed).toEqual(expect.arrayContaining(['APP1', 'COM', 'TRAILING_DATA']));
    const stored = new Uint8Array(await (await s.MEDIA.get(`media/${imageId}/main`))!.arrayBuffer());
    for (const t of ['TestCam', 'Exif', 'secret comment', 'MOTIONPHOTO']) expect(has(stored, t)).toBe(false);
  });

  it('never replaces an uploaded file in place', async () => {
    const r = await s.raw('PUT', `/api/admin/media/${imageId}/file/main`, fx('gps.jpg'));
    expect(r.status).toBe(409);
    expect(((await r.json()) as any).error).toBe('ALREADY_UPLOADED');
  });

  it('refuses non-JPEG uploads and removes the half-created asset', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    const u = await uploadImage(svg);
    expect(u.res.status).toBe(422);
    expect(u.json.error).toBe('NOT_JPEG');
    const list = await s.call('GET', `/api/admin/media?parentType=project&parentId=${projectId}`);
    expect(list.json.items.map((i: any) => i.id)).toEqual([imageId]);
  });

  it('keeps files private until privacy is confirmed with alt text AND the project is published', async () => {
    const pub = () => s.raw('GET', `/api/media/${imageId}/main`);
    expect((await pub()).status).toBe(404);
    expect((await s.call('PATCH', `/api/admin/media/${imageId}`, { privacyConfirmed: true })).json.error).toBe('ALT_TEXT_REQUIRED');
    const pii = await s.call('PATCH', `/api/admin/media/${imageId}`, { altEn: 'Call +970 59 123 4567', altAr: 'بطانيات', privacyConfirmed: true });
    expect(pii.json.error).toBe('PII_REVIEW_REQUIRED');
    const ok = await s.call('PATCH', `/api/admin/media/${imageId}`, { altEn: 'Folded blankets on a table', altAr: 'بطانيات مطوية على طاولة', privacyConfirmed: true, role: 'cover' });
    expect(ok.status).toBe(200);
    expect(ok.json.item).toMatchObject({ privacyConfirmed: true, privacyConfirmedBy: 'editor@gazalight.org', role: 'cover' });
    expect((await pub()).status).toBe(404); // project still a draft

    const p = (await s.call('GET', '/api/admin/projects')).json[0];
    const { id, createdAt, updatedAt, verifiedAt, milestones, ...rest } = p;
    const put = await s.call('PUT', `/api/admin/projects/${id}`, { ...rest, objectivesEn: [], objectivesAr: [], milestones: [], published: true });
    expect(put.status).toBe(200);
    const r = await pub();
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/jpeg');
    expect(r.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(r.headers.get('cache-control')).toBe('public, max-age=300');

    const list = (await s.call('GET', '/api/public/projects')).json;
    expect(list[0].media).toEqual([expect.objectContaining({ id: imageId, kind: 'image', role: 'cover', altAr: 'بطانيات مطوية على طاولة', thumb: false })]);
    expect(JSON.stringify(list)).not.toMatch(/media\/med_|mainKey|privacyConfirmedBy|sanitizeReport/);
  });

  it('revoking privacy hides the file again at once (cache invalidated)', async () => {
    await s.call('PATCH', `/api/admin/media/${imageId}`, { privacyConfirmed: false });
    expect((await s.raw('GET', `/api/media/${imageId}/main`)).status).toBe(404);
    expect((await s.call('GET', '/api/public/projects')).json[0].media).toEqual([]);
    await s.call('PATCH', `/api/admin/media/${imageId}`, { privacyConfirmed: true });
  });

  it('uploads video in parts, neutralizes location metadata and serves byte ranges', async () => {
    const file = fx('gps.mp4');
    const c = await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'video', sizeBytes: file.length });
    expect(c.status).toBe(201);
    videoId = c.json.item.id;
    const part = await s.raw('PUT', `/api/admin/media/${videoId}/parts/1`, file);
    expect(part.status).toBe(200);
    const done = await s.call('POST', `/api/admin/media/${videoId}/complete`, { parts: [await part.json()] });
    expect(done.status).toBe(200);
    expect(done.json.item).toMatchObject({ status: 'ready', mime: 'video/mp4' });
    const listed = await s.MEDIA.list({ prefix: `media/${videoId}/` });
    expect(listed.objects.map((o) => o.key)).toEqual([`media/${videoId}/main`]); // raw upload deleted
    const stored = new Uint8Array(await (await s.MEDIA.get(`media/${videoId}/main`))!.arrayBuffer());
    expect(stored.length).toBe(file.length);
    expect(has(stored, '34.4667')).toBe(false);

    await s.call('PATCH', `/api/admin/media/${videoId}`, { altEn: 'Test pattern', altAr: 'نمط اختبار', privacyConfirmed: true });
    const r = await s.raw('GET', `/api/media/${videoId}/main`, undefined, { range: 'bytes=0-99' });
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe(`bytes 0-99/${file.length}`);
    expect((await r.arrayBuffer()).byteLength).toBe(100);
    expect(r.headers.get('content-type')).toBe('video/mp4');
  });

  it('accepts a JPEG poster for a video and rejects a cover role for video', async () => {
    const poster = fx('gps.jpg');
    const r = await s.raw('PUT', `/api/admin/media/${videoId}/file/poster`, poster);
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).item.hasPoster).toBe(true);
    expect((await s.call('PATCH', `/api/admin/media/${videoId}`, { role: 'cover' })).json.error).toBe('COVER_PROJECT_IMAGE_ONLY');
    // New public bytes need a fresh privacy check.
    expect((await s.call('GET', `/api/admin/media?parentType=project&parentId=${projectId}`)).json.items.find((i: any) => i.id === videoId).privacyConfirmed).toBe(false);
    expect((await s.raw('GET', `/api/media/${videoId}/poster`)).status).toBe(404);
    await s.call('PATCH', `/api/admin/media/${videoId}`, { privacyConfirmed: true });
    expect((await s.raw('GET', `/api/media/${videoId}/poster`)).headers.get('content-type')).toBe('image/jpeg');
  });

  it('rejects videos with data tracks and leaves nothing behind', async () => {
    const file = fx('datatrack.mp4');
    const c = await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'video', sizeBytes: file.length });
    const id = c.json.item.id;
    const part = await s.raw('PUT', `/api/admin/media/${id}/parts/1`, file);
    const done = await s.call('POST', `/api/admin/media/${id}/complete`, { parts: [await part.json()] });
    expect(done.status).toBe(422);
    expect(done.json.error).toBe('VIDEO_HAS_DATA_TRACK');
    expect((await s.MEDIA.list({ prefix: `media/${id}/` })).objects).toEqual([]);
    const audit = await s.DB.prepare("SELECT action FROM audit_log WHERE entity_id = ? ORDER BY id").bind(id).all<{ action: string }>();
    expect(audit.results.map((r) => r.action)).toEqual(['media.create', 'media.rejected']);
  });

  it('enforces size limits and part sizes', async () => {
    const big = await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'image', sizeBytes: 9 * 1024 * 1024 });
    expect(big.json.error).toBe('FILE_TOO_LARGE');
    const c = await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'video', sizeBytes: 1000 });
    const wrong = await s.raw('PUT', `/api/admin/media/${c.json.item.id}/parts/1`, new Uint8Array(10));
    expect(wrong.status).toBe(400);
    await s.call('DELETE', `/api/admin/media/${c.json.item.id}`);
  });

  it('field-update media stays hidden inside the publication delay', async () => {
    const recent = new Date().toISOString().slice(0, 10);
    const u = await s.call('POST', '/api/admin/field-updates', { slug: 'kits-dispatch', titleEn: 'Kits', titleAr: 'حقائب', bodyEn: 'Kits dispatched.', bodyAr: 'أُرسلت الحقائب.', eventDate: recent, status: 'published', region: 'khan_younis' });
    expect(u.status).toBe(201);
    const c = await s.call('POST', '/api/admin/media', { parentType: 'field_update', parentId: u.json.update.id, kind: 'image', sizeBytes: fx('gps.jpg').length });
    const id = c.json.item.id;
    await s.raw('PUT', `/api/admin/media/${id}/file/main`, fx('gps.jpg'));
    await s.call('PATCH', `/api/admin/media/${id}`, { altEn: 'Boxes', altAr: 'صناديق', privacyConfirmed: true });
    expect((await s.raw('GET', `/api/media/${id}/main`)).status).toBe(404);
    await s.DB.prepare("UPDATE field_updates SET event_date = '2026-01-01' WHERE id = ?").bind(u.json.update.id).run();
    expect((await s.raw('GET', `/api/media/${id}/main`)).status).toBe(200);
    const del = await s.call('DELETE', `/api/admin/field-updates/${u.json.update.id}`);
    expect(del.status).toBe(200);
    expect((await s.MEDIA.list({ prefix: `media/${id}/` })).objects).toEqual([]);
  });

  it('viewers can list but not upload; anonymous users cannot reach admin files', async () => {
    await s.loginAs('viewer@gazalight.org');
    expect((await s.call('GET', `/api/admin/media?parentType=project&parentId=${projectId}`)).status).toBe(200);
    expect((await s.call('POST', '/api/admin/media', { parentType: 'project', parentId: projectId, kind: 'image', sizeBytes: 10 })).status).toBe(403);
    s.clearCookie();
    expect((await s.raw('GET', `/api/admin/media/${imageId}/file/main`)).status).toBe(401);
  });

  it('deleting a project removes its media rows and files', async () => {
    await s.loginAs('editor@gazalight.org');
    const p = (await s.call('GET', '/api/admin/projects')).json[0];
    const { id, createdAt, updatedAt, verifiedAt, milestones, ...rest } = p;
    await s.call('PUT', `/api/admin/projects/${id}`, { ...rest, objectivesEn: [], objectivesAr: [], milestones: [], published: false });
    expect((await s.call('DELETE', `/api/admin/projects/${projectId}`)).status).toBe(200);
    expect((await s.MEDIA.list({ prefix: 'media/' })).objects).toEqual([]);
    expect((await s.DB.prepare('SELECT COUNT(*) AS n FROM media_assets').first<{ n: number }>())!.n).toBe(0);
  });
});
