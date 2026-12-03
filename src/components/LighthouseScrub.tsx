'use client';
/**
 * The home page's scroll moment: the logo's lighthouse, built in Blender (design/lighthouse), its beam turning as the
 * band passes through the screen. The frames are a full-keyframe MP4 compiled by oil-motion (baked-video route) and
 * scrubbed with oil-motion's frame animator, so the beam follows the scroll and settles smoothly.
 *
 * Nothing loads until the band is near the screen (the poster is the static frame and the fallback). Under
 * prefers-reduced-motion, or without JavaScript, only the poster shows. The picture is decorative (aria-hidden): the
 * band's text carries the meaning.
 */
import { useEffect, useRef } from 'react';
import { createFrameAnimator } from './vendor/oil-motion/interactive-motion';

type Timeline = { fps: number; frames: number };

export function LighthouseScrub({ desktop, mobile, poster, timeline, width, height }: { desktop: string; mobile: string; poster: string; timeline: Timeline; width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const root = box.current;
    const v = video.current;
    if (!root || !v || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let animator: ReturnType<typeof createFrameAnimator> | null = null;
    let pending: number | null = null;
    let ready = false;

    const seek = (frame: number) => {
      // only the newest frame matters: a seek in flight is replaced, never queued
      if (v.seeking) { pending = frame; return; }
      v.currentTime = Math.min(v.duration || 0, (frame + 0.5) / timeline.fps);
    };
    const onSeeked = () => { if (pending != null) { const f = pending; pending = null; seek(f); } };
    const progress = () => {
      const r = root.getBoundingClientRect(), vh = innerHeight;
      return Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
    };
    const onScroll = () => { if (ready && animator) animator.setTarget(progress() * (timeline.frames - 1)); };

    const start = () => {
      if (ready) return;
      ready = true;
      animator = createFrameAnimator({ frameCount: timeline.frames, render: seek, initialFrame: progress() * (timeline.frames - 1) });
      root.dataset.live = 'true';
      onScroll();
    };
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting || v.src) return;
      v.src = innerWidth < 720 ? mobile : desktop;
      v.preload = 'auto';
      v.load();
      io.disconnect();
    }, { rootMargin: '400px 0px' });
    io.observe(root);
    v.addEventListener('loadeddata', start);
    v.addEventListener('seeked', onSeeked);
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => {
      io.disconnect();
      v.removeEventListener('loadeddata', start);
      v.removeEventListener('seeked', onSeeked);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onScroll);
      animator?.destroy();
    };
  }, [desktop, mobile, timeline]);

  return (
    <div ref={box} className="lighthouse-scrub" aria-hidden>
      <video ref={video} muted playsInline preload="none" poster={poster} width={width} height={height} tabIndex={-1} />
    </div>
  );
}
