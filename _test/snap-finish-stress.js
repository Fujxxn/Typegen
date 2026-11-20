// Stress test for Snap's finish gesture (snapFinish in app.js). Simulated hands draw strokes with a known intent and
// the detector is scored against it. Load into the app, then:   snapFinishStress({ n: 300 })
// Intents: plain (eases to a stop, lifts within ~90 ms), ballistic (lifted while still moving, slower than its peak),
// stop (eases to a stop, holds 0.22-0.5 s), flick (speeds up at the very end and lifts while fast), startHold (holds at
// the start before moving). Devices: mouse (events only on movement, 60/125 Hz), pen (events at 120/240 Hz, tremor).
(() => {
  const rnd = (() => { let s = 12345; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; })();
  const U = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)];
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return u - 3; };
  // a path in screen px: line, arc or S, length L
  const pathOf = (shape, L) => {
    const a0 = U(0, 2 * Math.PI);
    if (shape === 'line') return s => [Math.cos(a0) * s * L, Math.sin(a0) * s * L];
    if (shape === 'arc') { const r = L / U(1.2, 3); return s => { const t = s * L / r; return [r * Math.sin(t), r * (1 - Math.cos(t))]; }; }
    return s => [s * L, Math.sin(s * Math.PI * 2) * L * 0.18];
  };
  // speed along the stroke (relative): a bell (min-jerk) profile, plus the intent's ending
  const speedAt = (intent, u, burst) => {
    const bell = 30 * u * u * (1 - u) * (1 - u) + 0.05;
    if (intent === 'ballistic') return 30 * Math.pow(Math.min(u, 0.85), 2) * Math.pow(1 - Math.min(u, 0.85), 2) + 0.05;      // lifted before it eases out
    if (intent === 'flick' && u > 1 - burst) { const k = (u - (1 - burst)) / burst; return Math.max(bell, 1.875 * (1 + k * U(0.6, 1.5))); }
    return bell;
  };
  window.snapSimStroke = (intent, device, z) => {
    const L = U(40, 400), peak = U(0.5, 3), shape = pick(['line', 'arc', 's']), P = pathOf(shape, L), burst = U(0.12, 0.25);
    const hz = device === 'mouse' ? pick([60, 125]) : pick([120, 240]), dt = 1000 / hz, trem = device === 'pen' ? U(0.3, 1.2) : 0;
    const raw = [], steady = 0.5, push = (x, y, t) => {      // the app's own steadying and thinning (see the brush pointermove)
      const sm = push.sm || (push.sm = { x, y }); sm.x += (x - sm.x) * (1 - steady); sm.y += (y - sm.y) * (1 - steady);
      const l = raw[raw.length - 1]; if (l && Math.hypot(sm.x - l.x, sm.y - l.y) < 0.05) return; raw.push({ x: sm.x, y: sm.y, t });
    };
    let t = 0; const start = P(0), toG = q => [q[0] / z, q[1] / z];
    raw.push({ x: start[0] / z, y: start[1] / z, t: 0 }); push.sm = { x: start[0] / z, y: start[1] / z };
    // start hold
    if (intent === 'startHold') { const hold = U(220, 500); for (let k = 0; k < hold / dt; k++) { t += dt * U(0.85, 1.15); if (device === 'pen') { const g = toG([start[0] + gauss() * trem, start[1] + gauss() * trem]); push(g[0], g[1], t); } } }
    // the stroke, in time: a minimum-jerk reach (how hands move), T long; ballistic lifts part-way down the slowing half;
    // a flick, near its end, speeds up past its cruising peak and is lifted while fast
    const T = L / peak * 1.875, mj = u => 10 * u ** 3 - 15 * u ** 4 + 6 * u ** 5, tEnd = intent === 'ballistic' ? U(0.65, 0.85) : 1, t0 = t;
    const fb = U(0.7, 0.85), boost = U(1.6, 2.6);      // flick: from fb of the time, the hand speeds up to boost x its peak
    for (let tau = 0; tau < tEnd; ) {
      const step = dt * U(0.85, 1.15) / T; tau = Math.min(tEnd, tau + step); t += step * T;
      let s2 = mj(tau);
      if (intent === 'flick' && tau > fb) { const a = mj(fb), dv = 1.875 * boost; s2 = a + (tau - fb) * dv * (1 + (tau - fb) / (1 - fb)) / 2; }
      const q = P(s2), g = toG([q[0] + gauss() * trem, q[1] + gauss() * trem]); push(g[0], g[1], t);
    }
    // the ending
    let tUp = t;
    if (intent === 'plain') tUp += U(0, 90);
    else if (intent === 'stop') { const hold = U(380, 700), end = P(1); for (let k = 0; k < hold / dt; k++) { t += dt * U(0.85, 1.15); if (device === 'pen') { const g = toG([end[0] + gauss() * trem, end[1] + gauss() * trem]); push(g[0], g[1], t); } } tUp = t + U(0, 30); }
    else if (intent === 'startHold') tUp += U(0, 90);
    else tUp += U(0, 15);      // ballistic / flick: lifted while moving
    return { raw, tUp, z };
  };
  const want = { plain: '-,-', ballistic: '-,-', stop: '-,stop', flick: '-,flick', startHold: '-,-' };      // (a pause at the start is no longer read: new hands always pause there)
  window.snapFinishStress = (o = {}) => {
    const n = o.n || 300, F = typegen.snapFinish, out = {}, miss = {};
    for (const intent of Object.keys(want)) for (const device of ['mouse', 'pen']) {
      let ok = 0; const got = {};
      for (let i = 0; i < n; i++) {
        const z = pick([12, 25, 50, 90]), S = snapSimStroke(intent, device, z), f = F(S.raw, S.tUp, 1, (o.px || typegen.SNAP_FIN.px) / z);
        const k = f ? (f[0] || '-') + ',' + (f[1] || '-') : '-,-'; got[k] = (got[k] || 0) + 1; if (k === want[intent]) ok++;
      }
      out[intent + '/' + device] = +(100 * ok / n).toFixed(1); miss[intent + '/' + device] = got;
    }
    const all = Object.values(out), mean = all.reduce((a, b) => a + b, 0) / all.length;
    return { mean: +mean.toFixed(1), worst: Math.min(...all), out, miss };
  };
})();
