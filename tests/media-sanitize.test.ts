/**
 * Sanitizers against real files (tests/fixtures, generated synthetically with Pillow
 * and ffmpeg; each carries a location tag). Where ffprobe / Python+Pillow exist,
 * the output is also checked with those independent tools.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sanitizeJpeg } from '@/server/media/jpeg';
import { inspectMp4, type Patch } from '@/server/media/mp4';

const fx = (n: string) => new Uint8Array(readFileSync(join(process.cwd(), 'tests/fixtures', n)));
const has = (cmd: string, args: string[]) => {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const HAVE_FFPROBE = has('ffprobe', ['-version']);
const HAVE_PIL = has('python3', ['-c', 'import PIL']);
const dir = mkdtempSync(join(tmpdir(), 'gl-media-'));
const contains = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s));
const reader = (b: Uint8Array) => async (o: number, l: number) => b.subarray(o, o + l);
const apply = (b: Uint8Array, patches: Patch[]) => {
  const out = new Uint8Array(b);
  for (const p of patches) out.set(p.bytes, p.offset);
  return out;
};

describe('JPEG sanitizer', () => {
  it('drops EXIF/GPS, comments and appended data; keeps a decodable image', () => {
    const src = fx('gps.jpg');
    expect(contains(src, 'TestCam')).toBe(true);
    const r = sanitizeJpeg(src);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect([r.width, r.height]).toEqual([320, 200]);
    expect(r.removed).toEqual(expect.arrayContaining(['APP1', 'COM', 'TRAILING_DATA']));
    for (const s of ['TestCam', 'Model-X', 'Exif', 'secret comment', 'ftypmp42', 'MOTIONPHOTO']) expect(contains(r.bytes, s)).toBe(false);
    expect([...r.bytes.subarray(-2)]).toEqual([0xff, 0xd9]);
    if (HAVE_PIL) {
      const p = join(dir, 'clean.jpg');
      writeFileSync(p, r.bytes);
      const out = execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]);im.load();print(im.size, dict(im.getexif()), im.info.get("comment"))', p]).toString();
      expect(out.trim()).toBe('(320, 200) {} None');
    }
  });

  it('rejects non-JPEG and truncated input', () => {
    expect(sanitizeJpeg(new TextEncoder().encode('<svg onload=alert(1)>'))).toEqual({ ok: false, error: 'NOT_JPEG' });
    const src = fx('gps.jpg');
    expect(sanitizeJpeg(src.subarray(0, 400)).ok).toBe(false);
  });
});

describe('MP4 / MOV sanitizer', () => {
  for (const name of ['gps.mp4', 'gps-moovend.mov']) {
    it(`neutralizes location metadata in ${name} without moving samples`, async () => {
      const src = fx(name);
      expect(contains(src, '34.4667')).toBe(true);
      const r = await inspectMp4(reader(src), src.length);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.mime).toBe(name.endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
      expect(r.tracks).toContain('vide');
      expect(r.removed.length).toBeGreaterThan(0);
      const clean = apply(src, r.patches);
      expect(clean.length).toBe(src.length);
      for (const s of ['34.4667', 'device secret']) expect(contains(clean, s)).toBe(false);
      // Idempotent: a second pass finds nothing left to remove.
      const again = await inspectMp4(reader(clean), clean.length);
      expect(again.ok && again.removed).toEqual([]);
      if (HAVE_FFPROBE) {
        const p = join(dir, `clean-${name}`);
        writeFileSync(p, clean);
        const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', p]).toString());
        expect(JSON.stringify(probe.format.tags ?? {})).not.toMatch(/location|34\.4667/i);
        expect(probe.streams.some((s: { codec_type: string }) => s.codec_type === 'video')).toBe(true);
        // Decodes every frame without error.
        execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', p, '-f', 'null', '-']);
      }
    });
  }

  it('zeroes leftover bytes inside padding boxes', async () => {
    // Append a top-level 'free' box holding stale text (as metadata editors can leave behind).
    const src = fx('gps.mp4');
    const junk = new TextEncoder().encode('OLD-GPS +31.5000+034.4667/ device secret');
    const box = new Uint8Array(8 + junk.length);
    new DataView(box.buffer).setUint32(0, box.length);
    box.set([0x66, 0x72, 0x65, 0x65], 4);
    box.set(junk, 8);
    const file = new Uint8Array(src.length + box.length);
    file.set(src);
    file.set(box, src.length);
    const r = await inspectMp4(reader(file), file.length);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.removed).toContain('free');
    expect(contains(apply(file, r.patches), 'OLD-GPS')).toBe(false);
  });

  it('rejects files with a subtitle/data track', async () => {
    const src = fx('datatrack.mp4');
    const r = await inspectMp4(reader(src), src.length);
    expect(r).toMatchObject({ ok: false, error: 'VIDEO_HAS_DATA_TRACK' });
  });

  it('rejects non-video input and truncated files', async () => {
    const jpg = fx('gps.jpg');
    expect(await inspectMp4(reader(jpg), jpg.length)).toMatchObject({ ok: false, error: 'NOT_MP4' });
    const mp4 = fx('gps.mp4');
    expect((await inspectMp4(reader(mp4.subarray(0, 2000)), 2000)).ok).toBe(false);
  });
});
