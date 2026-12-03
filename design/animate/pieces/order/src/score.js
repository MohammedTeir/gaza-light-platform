  // SCORE BODY — "The order we are following" (inside buildScore(); see kit/score-head.js)
  // Calm D major on a 120 BPM grid. Thin at night, a pluck per step (a rising fifth = a window lit),
  // a slow pulse while the EIN waits, pen scratches for Form 1023, a hard silence before the turn's payoff,
  // the loudest moment on "no donations" (stab + sub, then a flat chord), and the pad resolving on the return.
  const cu = TIMELINE.cues;
  to = 'm';
  pad(0.0, cu.s1 + 0.1, ['D3', 'A3'], 0.022, { type: 'triangle', cut: 700, att: 1.2, rel: 0.3 });
  pad(cu.s1, cu.s3 + 0.1, ['D3', 'A3', 'Fs4'], 0.03, { type: 'triangle', cut: 900, att: 0.4, rel: 0.3 });
  pad(cu.s3, cu.turn - 0.6, ['B2', 'Fs3', 'D4', 'A4'], 0.034, { cut: 1000, att: 0.4, rel: 0.5, send: 0.3 });
  // a rising fifth for each window that is lit
  [[cu.s1 + 1.3, 'D5'], [cu.s2 + 1.4, 'E5']].forEach(([t, n]) => { pluck(t, nz(n), 0.5, -0.1, 0.5, 3000, 0.35); pluck(t + E8, nz(n) * 1.5, 0.42, 0.1, 0.5, 3000, 0.35); });
  // the door's two locks: two short ticks
  [0, 0.25].forEach((d, i) => blip(cu.s2 + 1.0 + d, 1800 - i * 300, 1500 - i * 300, 0.05, 0.06, i ? 0.2 : -0.2));
  // the letter crossing the sea, then a pulse while it waits (no fifth: not lit)
  sweep(cu.s3 + 0.2, cu.s3 + 2.2, 0.008, 400, 1400, -0.3);
  for (let i = 0; i < 4; i++) pluck(cu.s3 + 2.2 + i * BEAT * 2, nz('A4'), 0.18, 0.05, 0.6, 1600, 0.4);
  // the dashed bank window: one soft tick
  blip(cu.s4 + 0.6, 900, 700, 0.06, 0.05, 0.1);
  // Form 1023: the pen writes six lines
  to = 's';
  for (let l = 0; l < 6; l++) for (let i = 0; i < 4; i++) noiseHit(cu.s5 + 0.6 + l * 0.55 + i * E16 * 0.5, 0.05, 'bandpass', 3600, 2, 0.035, 0.25);
  to = 'm';
  pluck(cu.s5 + 0.3, nz('Fs4'), 0.3, 0, 0.6, 2200, 0.4);
  // the turn: everything ends before cu.turn; a faint drone under the sketched beam, then hard silence before the payoff
  drone(cu.turn + 0.2, cu.pay - 1.2, nz('D2'), 0.012, { att: 0.8, rel: 0.6 });
  // the payoff: the loudest moment — a short chord stab and a sub, then a flat chord
  chime(cu.pay, [nz('D4'), nz('A4'), nz('Fs5')], 0.5, 0);
  pluck(cu.pay, nz('D3'), 0.9, 0, 0.45, 2400, 0.3);
  sub(cu.pay, 0.9);
  pad(cu.pay + 0.4, cu.back + 0.2, ['D3', 'A3', 'D4'], 0.03, { cut: 800, att: 0.2, rel: 0.4 });
  // the return: the pad resolves, two plucks for the two lit windows
  pad(cu.back, DURATION, ['D3', 'A3', 'Fs4'], 0.018, { type: 'triangle', cut: 1100, att: 0.6, rel: 1.2, send: 0.4 });
  [cu.back + 1.2, cu.back + 1.2 + BEAT].forEach((t, i) => pluck(t, nz(i ? 'A5' : 'D5'), 0.22, i ? 0.15 : -0.15, 0.6, 2400, 0.45));
