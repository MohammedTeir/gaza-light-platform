// =====================================================================
//  styles/gazalight/kit.js — the Gaza Light brand look: flat line art with round caps and joins, rigid (no boil),
//  two-tone lines (navy / white ink and the logo teal) with gold for light only. Measured from the brand icon set
//  and logo (public/brand): navy #0b1c2d, teal #138677 / on dark #4fc9a8, gold #fbbd16, ink on dark #eef2f6.
//  Line weight: the icons are drawn at 2.25/48 of their box; a 360 px-tall tower takes ~6 px at 1080p.
// =====================================================================
const GL = { night: '#0b1c2d', night2: '#10263b', ink: '#eef2f6', soft: '#b4c2cf', faint: '#4a5f74', teal: '#4fc9a8', tealD: '#138677', gold: '#fbbd16', goldSoft: '#a8862a', paper: '#0b1c2d' };
const GL_SANS = '"IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif';
const GL_SERIF = '"Newsreader", "Iowan Old Style", Georgia, "Times New Roman", serif';
const GL_MONO = '"IBM Plex Mono", "SFMono-Regular", Menlo, Consolas, monospace';

// straight segments (the brand icons are rigid; core trace() rounds corners for hand-drawn styles)
function glTrace(P, closed) { ctx.beginPath(); if (!P.length) return; ctx.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]); if (closed) ctx.closePath(); }
// a stroked path; o.frac draws it on (0..1), o.dash = [on, off], o.closed, o.fill
function glLine(P, o = {}) {
  ctx.save();
  const frac = clamp(o.frac ?? 1); if (frac <= 0) { ctx.restore(); return; }
  const Q = frac < 1 ? subPath(resample(o.closed ? [...P, P[0]] : P, false, 3), frac) : P;
  glTrace(Q, !!o.closed && frac >= 1);
  if (o.fill && frac >= 1) { ctx.fillStyle = o.fill; ctx.fill(); }
  ctx.lineWidth = o.w ?? 6; ctx.strokeStyle = o.c ?? GL.ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (o.dash) ctx.setLineDash(o.dash);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (o.c !== 'none') ctx.stroke();
  ctx.restore();
}
function glRect(x, y, w, h, o = {}) { glLine([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { ...o, closed: true }); }
// text with an optional write-on (o.frac) and fade (o.alpha)
function glText(str, x, y, size, color, o = {}) {
  ctx.save(); ctx.font = `${o.weight ?? 600} ${size}px ${o.font ?? GL_SANS}`; ctx.fillStyle = color; ctx.textAlign = o.align ?? 'left'; ctx.textBaseline = 'alphabetic';
  if (o.alpha != null) ctx.globalAlpha = clamp(o.alpha);
  const w = ctx.measureText(str).width, frac = clamp(o.frac ?? 1);
  if (frac < 1) { const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x; ctx.beginPath(); ctx.rect(x0 - 4, y - size * 1.2, w * frac + 4, size * 1.7); ctx.clip(); }
  if (frac > 0) ctx.fillText(str, x, y);
  ctx.restore(); return w;
}
// a soft gold glow (light only ever comes in gold)
function glGlow(x, y, r, a = 1) {
  ctx.save(); const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(251,189,22,${0.55 * a})`); g.addColorStop(1, 'rgba(251,189,22,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
}
// the state mark used on the website's timeline: done = filled teal, current = gold ring, upcoming = dashed
function glMark(x, y, state, r = 14) {
  ctx.save(); ctx.lineWidth = 4;
  if (state === 'done') { ctx.fillStyle = GL.teal; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  else if (state === 'current') { ctx.strokeStyle = GL.gold; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.fillStyle = GL.gold; ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, TAU); ctx.fill(); }
  else { ctx.strokeStyle = GL.soft; ctx.setLineDash([5, 6]); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); }
  ctx.restore();
}
// captions are drawn after the camera, at screen size
const glDefer = (f) => { if (DEFER) DEFER.push(f); else f(); };

const STYLE = {
  name: 'gazalight',
  paper: GL.paper,
  backdrop(c) { fillAll(c); },
  window(P, key, src) { ctx.save(); glTrace(P, true); ctx.clip(); ctx.drawImage(src, 0, 0); ctx.restore(); glLine(P, { closed: true, w: 5, c: GL.ink }); },
  blob(P, c) { glLine(P, { closed: true, fill: c, c: GL.ink, w: 5 }); },
  hero(x, y, r) { SPARK_AT = toScreen(x, y); glGlow(x, y, r * 2); ctx.fillStyle = GL.gold; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, TAU); ctx.fill(); },
  heroColor: GL.gold,
  post() {},
  ones: false,
};
