// =====================================================================
//  SCENES — "The order we are following". World coords 1920x1080, one fixed stage; TT on 2s.
// =====================================================================
const LX0 = 1330;           // the lighthouse's centre line
const HORIZON = 860;
const STEPS = [
  { at: CUE.s1, n: 1, state: 'done', title: 'Incorporated in Wyoming', lines: ['November 19, 2026', 'Wyoming ID 2026-002138182'] },
  { at: CUE.s2, n: 2, state: 'done', title: 'A second authorized signer', lines: ['November 26, 2026', 'Spending over $1,000 needs two signatures'] },
  { at: CUE.s3, n: 3, state: 'current', title: 'Federal tax ID (EIN)', lines: ['Applied for November 19, 2026', 'The IRS letter is pending'] },
  { at: CUE.s4, n: 4, state: 'upcoming', title: 'Bank account', lines: ['Opens as soon as the EIN', 'is issued'] },
  { at: CUE.s5, n: 5, state: 'current', title: '501(c)(3) application', lines: ['Full Form 1023, in preparation', 'Not yet IRS-approved as tax-exempt'] },
];
const STATE_LABEL = { done: 'Done', current: 'In progress', upcoming: 'Not started' };

// ---- the stage ------------------------------------------------------
function glSky() {
  fillAll(GL.night);
  for (let i = 0; i < 46; i++) {
    const R = RNG('star', i), x = R.r(40, W - 40), y = R.r(40, HORIZON - 120), tw = 0.35 + 0.35 * ((B + i * 3) % 7 === 0 ? 1 : 0);
    ctx.fillStyle = `rgba(238,242,246,${tw})`; ctx.beginPath(); ctx.arc(x, y, R.r(1.2, 2.6), 0, TAU); ctx.fill();
  }
  // the brand's gold arc, faint behind the tower; it closes into the logo's ring at the end
  const ringA = 0.18 + 0.6 * ev(CUE.back + 0.6, 1.2);
  glLine(arcPts(LX0, 560, 360, Math.PI * 0.78, Math.PI * 2.08, 64), { c: GL.gold, w: 5, alpha: ringA * 0.9, frac: 1 });
}
function glSea() {
  const rows = [[HORIZON + 24, 10, 0], [HORIZON + 74, 14, 1.4], [HORIZON + 132, 18, 2.6]];
  rows.forEach(([y, amp, ph], k) => {
    const P = []; for (let x = -40; x <= W + 40; x += 24) P.push([x, y + Math.sin(x / 140 + ph + TT * 1.1) * amp]);
    glLine(P, { c: k === 1 ? GL.tealD : GL.teal, w: 6, alpha: 0.9 - k * 0.15 });
  });
  glLine([[0, HORIZON], [W, HORIZON]], { c: GL.faint, w: 2 });
}
// an olive sprig by the shore (the logo's leaves)
function glOlive(x, y, s, frac = 1) {
  glLine([[x, y], [x + 40 * s, y - 90 * s], [x + 70 * s, y - 170 * s]], { c: GL.teal, w: 5, frac });
  [[0.22, -1], [0.4, 1], [0.58, -1], [0.76, 1], [0.92, -1]].forEach(([u, side]) => {
    if (frac < u) return;
    const bx = x + 70 * s * u, by = y - 170 * s * u, ang = -Math.PI / 2 + side * 0.95, L = 30 * s;
    const cx = bx + Math.cos(ang) * L, cy = by + Math.sin(ang) * L;
    glLine(ellipsePts(cx, cy, L, 10 * s, ang, 24), { c: GL.teal, w: 4, fill: 'rgba(79,201,168,0.28)', closed: true });
  });
}
// ---- the lighthouse -------------------------------------------------
const TOWER = [[LX0 - 105, 840], [LX0 - 72, 470], [LX0 + 72, 470], [LX0 + 105, 840]];
const WIN = [728, 652, 576, 500];     // windows for steps 1..4, bottom to top
function winPts(i) { const y = WIN[i], w = 30, h = 46, x = LX0 - w / 2; return [[x, y + h / 2], [x, y - h / 2 + 12], ...arcPts(LX0, y - h / 2 + 12, w / 2, Math.PI, TAU, 10).slice(1, -1), [x + w, y - h / 2 + 12], [x + w, y + h / 2]]; }
function glLighthouse() {
  const base = { c: GL.faint, w: 6 };
  const k1 = ev(CUE.s1 + 0.2, 1.2);                    // step 1 draws the tower in ink
  // platform, tower, gallery, lantern, cap (faint until their step)
  glLine([[LX0 - 160, 870], [LX0 + 160, 870], [LX0 + 160, 840], [LX0 - 160, 840]], { ...base, closed: true, fill: GL.night });
  glLine(TOWER, { ...base, closed: true, fill: GL.night2 });
  if (k1 > 0) { glLine([[LX0 - 160, 840], [LX0 + 160, 840]], { c: GL.ink, w: 6, frac: k1 }); glLine([...TOWER, TOWER[0]], { c: GL.ink, w: 6, frac: k1 }); }
  glRect(LX0 - 100, 448, 200, 22, { c: k1 >= 1 ? GL.ink : GL.faint, w: 6, fill: GL.night });
  // lantern room: dashed gold from step 5 (in preparation), faint before
  const k5 = ev(CUE.s5 + 0.3, 0.9);
  glRect(LX0 - 62, 368, 124, 80, { c: k5 > 0 ? GL.gold : GL.faint, w: 6, dash: k5 > 0 ? [14, 12] : null, alpha: k5 > 0 ? 0.55 + 0.45 * k5 : 1, fill: GL.night });
  glLine([[LX0, 368], [LX0, 448]], { c: k5 > 0 ? GL.goldSoft : GL.faint, w: 4 });
  glLine([[LX0 - 80, 368], [LX0, 300], [LX0 + 80, 368]], { c: k1 >= 1 ? GL.ink : GL.faint, w: 6, closed: true, fill: GL.night });
  glLine([[LX0, 300], [LX0, 278]], { c: k1 >= 1 ? GL.ink : GL.faint, w: 5 }); ctx.fillStyle = k1 >= 1 ? GL.ink : GL.faint; ctx.beginPath(); ctx.arc(LX0, 272, 7, 0, TAU); ctx.fill();
  // windows
  for (let i = 0; i < 4; i++) glLine(winPts(i), { c: GL.faint, w: 4, closed: true });
  const lit = (i, t, level = 1) => { const a = ev(t, 0.5) * level; if (a <= 0) return; const [x, y] = [LX0, WIN[i]]; if (level >= 1) glGlow(x, y - 4, 70, a); glLine(winPts(i), { c: GL.gold, w: 4, closed: true, fill: `rgba(251,189,22,${(level >= 1 ? 0.95 : 0.55) * a})` }); };
  lit(0, CUE.s1 + 1.3);
  lit(1, CUE.s2 + 1.4);
  if (TT >= CUE.s3 + 2.2) lit(2, CUE.s3 + 2.2, 0.28 + 0.14 * Math.sin((TT - CUE.s3) * TAU * 0.5));   // pending: a dim, slow pulse
  if (TT >= CUE.s4 + 0.4) glLine(winPts(3), { c: GL.soft, w: 4, closed: true, dash: [6, 7], frac: ev(CUE.s4 + 0.4, 0.8) });
  // the door with two locks (step 2: two signatures)
  const k2 = ev(CUE.s2 + 0.3, 0.8);
  glLine([[LX0 - 26, 840], [LX0 - 26, 798], ...arcPts(LX0, 798, 26, Math.PI, TAU, 10).slice(1, -1), [LX0 + 26, 798], [LX0 + 26, 840]], { c: k2 > 0 ? GL.ink : GL.faint, w: 5, frac: k2 > 0 ? k2 : 1 });
  [[-9, 0], [9, 0.25]].forEach(([dx, d]) => { const p = popS(CUE.s2 + 1.0 + d); if (p <= 0) return; ctx.save(); ctx.translate(LX0 + dx, 818); ctx.scale(p, p); ctx.fillStyle = GL.gold; ctx.beginPath(); ctx.arc(0, -4, 5, 0, TAU); ctx.fill(); ctx.fillRect(-2, -2, 4, 10); ctx.restore(); });
}
// step 3: the EIN letter crosses the sea and stops halfway (pending)
function glLetter() {
  if (TT < CUE.s3) return;
  const u = EZ.o3(seg(TT, CUE.s3 + 0.2, CUE.s3 + 2.2)), x = lerp(560, 1010, u), y = HORIZON - 60 + Math.sin(TT * 2.4) * 6;
  ctx.save(); ctx.translate(x, y);
  glRect(-46, -30, 92, 60, { c: GL.ink, w: 5, fill: GL.night2 });
  glLine([[-46, -30], [0, 6], [46, -30]], { c: GL.ink, w: 5 });
  glText('IRS', 0, 22, 18, GL.soft, { align: 'center', font: GL_MONO, weight: 600 });
  ctx.restore();
  if (u >= 1) for (let i = 0; i < 3; i++) { const on = (B + i) % 6 < 3; ctx.fillStyle = on ? GL.gold : GL.faint; ctx.beginPath(); ctx.arc(x + 70 + i * 20, y + 4, 4.5, 0, TAU); ctx.fill(); }
}
// step 5: Form 1023 being written beside the lantern
function glForm() {
  if (TT < CUE.s5) return;
  const a = ev(CUE.s5, 0.5); ctx.save(); ctx.globalAlpha = a; ctx.translate(1560, 380);
  glRect(-70, -90, 140, 180, { c: GL.ink, w: 5, fill: GL.night2 });
  glText('1023', -50, -54, 22, GL.gold, { font: GL_MONO, weight: 700 });
  for (let i = 0; i < 6; i++) glLine([[-50, -24 + i * 22], [-50 + (i === 5 ? 50 : 100), -24 + i * 22]], { c: GL.soft, w: 3, frac: ev(CUE.s5 + 0.6 + i * 0.55, 0.5) });
  const i = Math.min(5, Math.floor((TT - CUE.s5 - 0.6) / 0.55)), pu = clamp((TT - CUE.s5 - 0.6 - i * 0.55) / 0.5);
  if (i >= 0) { const px = -50 + (i === 5 ? 50 : 100) * pu, py = -24 + i * 22; glLine([[px, py], [px + 46, py - 46]], { c: GL.gold, w: 7 }); }
  ctx.restore();
}
// the turn: the beam is sketched once, dashed, never lit
function glBeamSketch() {
  if (TT < CUE.turn || TT > CUE.pay + 0.4) return;
  const u = seg(TT, CUE.turn + 0.3, CUE.pay - 0.3), a = Math.sin(Math.PI * clamp(u * 1.05)) * (TT > CUE.pay ? 1 - seg(TT, CUE.pay, CUE.pay + 0.4) : 1);
  const ang = lerp(Math.PI * 1.08, Math.PI * 1.92, EZ.io(u)), len = 760, spread = 0.13;
  const p0 = [LX0, 408];
  [-spread, spread].forEach((s) => glLine([p0, [p0[0] + Math.cos(ang + s) * len, p0[1] + Math.sin(ang + s) * len]], { c: GL.gold, w: 4, dash: [16, 14], alpha: 0.85 * a }));
}

// ---- the text column ------------------------------------------------
function stepAt(t) { let s = null; for (const st of STEPS) if (t >= st.at) s = st; return s; }
function glCard() {
  glDefer(() => {
    // header: date and title, always present
    glText('December 2026', 140, 120, 26, GL.soft, { font: GL_MONO, weight: 400, alpha: ev(0.1, 0.5) });
    glText('The order we are following', 140, 200, 68, GL.ink, { font: GL_SERIF, weight: 500, frac: ev(CUE.title, 0.9) });
    glLine([[140, 236], [140 + 120 * ev(CUE.title + 0.6, 0.5), 236]], { c: GL.gold, w: 4 });
    const st = stepAt(TT);
    if (TT < CUE.turn && st) {
      const next = STEPS.find((x) => x.at > st.at), out = next ? seg(TT, next.at - 0.35, next.at) : seg(TT, CUE.turn - 0.4, CUE.turn);
      const a = ev(st.at + 0.1, 0.4) * (1 - out), dy = (1 - EZ.o3(ev(st.at + 0.1, 0.5))) * 24;
      glText(`${st.n} / 6`, 140, 470 + dy, 34, GL.gold, { font: GL_MONO, weight: 600, alpha: a });
      glText(st.title, 140, 548 + dy, 56, GL.ink, { weight: 600, alpha: a });
      st.lines.forEach((l, i) => glText(l, 140, 616 + i * 50 + dy, 36, GL.soft, { weight: 400, alpha: a }));
      ctx.save(); ctx.globalAlpha = a; glMark(156, 760 + dy, st.state); ctx.restore();
      glText(STATE_LABEL[st.state], 186, 772 + dy, 32, st.state === 'done' ? GL.teal : st.state === 'current' ? GL.gold : GL.soft, { weight: 600, alpha: a });
    } else if (TT < CUE.s1) {
      glText('0 / 6', 140, 470, 34, GL.faint, { font: GL_MONO, weight: 600, alpha: ev(1.2, 0.5) });
    }
    if (TT >= CUE.turn && TT < CUE.pay) {
      const a = ev(CUE.turn + 0.6, 0.6);
      glText('6 / 6', 140, 470, 34, GL.soft, { font: GL_MONO, weight: 600, alpha: a });
      glText('Programs begin', 140, 548, 56, GL.ink, { weight: 600, alpha: a });
      glText('when all of this is complete.', 140, 616, 36, GL.soft, { weight: 400, alpha: a });
    }
    if (TT >= CUE.pay && TT < CUE.back) {
      const a = ev(CUE.pay, 0.25) * (1 - seg(TT, CUE.back - 0.4, CUE.back));
      glText('Until then:', 140, 480, 40, GL.gold, { weight: 600, alpha: a });
      glText('no donations.', 140, 560, 64, GL.ink, { weight: 600, alpha: a });
      glText('No one may collect money', 140, 640, 48, GL.ink, { weight: 500, alpha: a });
      glText('in Gaza Light’s name.', 140, 700, 48, GL.ink, { weight: 500, alpha: a });
    }
    if (TT >= CUE.back) {
      const a = ev(CUE.back + 0.3, 0.6);
      if (typeof ASSETS !== 'undefined') { ctx.save(); ctx.globalAlpha = a; drawAsset('logo.svg', 140, 420, 360, 171, { fit: 'contain' }); ctx.restore(); }
      glText('Verify every step:', 140, 690, 36, GL.soft, { weight: 400, alpha: ev(CUE.back + 0.9, 0.5) });
      glText('gazalight.org/verification', 140, 750, 44, GL.ink, { weight: 600, alpha: ev(CUE.back + 1.2, 0.5) });
    }
  });
}

function sceneShore() {
  glSky();
  glSea();
  glOlive(LX0 + 150, 868, 1.05, ev(CUE.s1 + 0.6, 1.4) * 0.55 + 0.45);
  glLighthouse();
  glLetter();
  glForm();
  glBeamSketch();
  SPARK_AT = toScreen(LX0, WIN[0]);
  glCard();
}
