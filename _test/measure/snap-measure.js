// Measures a Snap close-up against the reference in reference pixels: for each row, the dark runs; for each column,
// the dark span. Needs _test/measure/snap-closeup.js loaded.   await snapMeasure('c-n', { rows: [52, 110, 2], x: [515, 566], cols: [480, 562, 4], y: [40, 75] })
window.snapMeasure = async (id, o) => {
  const im = await createImageBitmap(await (await fetch('references/sigil/snap.png')).blob()), W = im.width, H = im.height;
  const ref = document.createElement('canvas'); ref.width = W; ref.height = H; const rg = ref.getContext('2d'); rg.drawImage(im, 0, 0);
  const rd = rg.getImageData(0, 0, W, H).data;
  // Snap at the same pixel scale (4x supersampled, then read per reference pixel)
  const SS = 4, PX = SNAP_MAP.PX, BASE = SNAP_MAP.BASE, sec = SNAP_REF_SECTIONS[id], BR = typegen.BR;
  const items = sec.strokes.map(s => ({ pts: (sec.char ? snapPenPts(s.pts) : s.pts).map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), w: s.w || (sec.char ? 1.65 : 1.3), amount: 0.6 }));
  const ink = BR.snapInk(items, { metrics: typegen.font.metrics, tune: o.tune });
  const c = document.createElement('canvas'); c.width = W * SS; c.height = H * SS; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(SS / PX, SS / PX); g.translate(30 * PX, BASE * PX);
  const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
  g.fillStyle = '#000'; g.fill(P, 'nonzero');
  const sd = g.getImageData(0, 0, c.width, c.height).data;
  const darkR = (x, y) => rd[(y * W + x) * 4] < 110;
  const darkS = (x, y) => { let k = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) if (sd[((y * SS + j) * c.width + x * SS + i) * 4] < 128) k++; return k > SS * SS / 2; };
  const runs = (f, y) => { const out = []; let s = -1; for (let x = o.x[0]; x <= o.x[1]; x++) { const k = f(x, y); if (k && s < 0) s = x; if (!k && s >= 0) { out.push(s + '-' + (x - 1)); s = -1; } } if (s >= 0) out.push(s + '-' + o.x[1]); return out.join(' '); };
  const span = (f, x) => { let a = -1, b = -1; for (let y = o.y[0]; y <= o.y[1]; y++) if (f(x, y)) { if (a < 0) a = y; b = y; } return a + '-' + b; };
  const rows = [], cols = [];
  for (let y = o.rows[0]; y <= o.rows[1]; y += o.rows[2]) rows.push(y + ': ' + runs(darkR, y) + '  |  ' + runs(darkS, y));
  if (o.cols) for (let x = o.cols[0]; x <= o.cols[1]; x += o.cols[2]) cols.push(x + ': ' + span(darkR, x) + '  |  ' + span(darkS, x));
  return 'ref | snap\n' + rows.join('\n') + '\n--\n' + cols.join('\n');
};

// Overlay accuracy for one letter: the reference's ink that belongs to the letter (within `near` px of the strokes
// drawn for it) against Snap's ink, per reference pixel (Snap 4x supersampled). Returns IoU (shared ink / all ink of
// either), Dice, and pixel counts. Also saves a diff picture: shared black, reference only red, Snap only blue.
window.snapScore = async (id, o = {}) => {
  const near = o.near ?? 7, SS = 4, PX = SNAP_MAP.PX, BASE = SNAP_MAP.BASE, sec = SNAP_REF_SECTIONS[id], BR = typegen.BR;
  const im = await createImageBitmap(await (await fetch('references/sigil/snap.png')).blob()), W = im.width, H = im.height;
  const rc = document.createElement('canvas'); rc.width = W; rc.height = H; const rg = rc.getContext('2d'); rg.drawImage(im, 0, 0); const rd = rg.getImageData(0, 0, W, H).data;
  const fit = o.fit ? await snapFitStrokes(id) : null, wk = BR.SNAP.weight;
  const strokes = fit ? fit.map(f => f.pts) : sec.strokes.map(s => sec.char ? snapPenPts(s.pts) : s.pts);
  const items = sec.strokes.map((s, i) => ({ pts: strokes[i].map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), w: fit && fit[i].wpx ? fit[i].wpx * PX / (o.tune && o.tune.weight || wk) : s.w || (sec.char ? 1.65 : 1.3), amount: o.amount ?? 0.6 }));
  const ink = BR.snapInk(items, { metrics: typegen.font.metrics, tune: o.tune });
  const c = document.createElement('canvas'); c.width = W * SS; c.height = H * SS; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.save(); g.scale(SS / PX, SS / PX); g.translate(30 * PX, BASE * PX);
  const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
  g.fillStyle = '#000'; g.fill(P, 'nonzero'); g.restore();
  const sd = g.getImageData(0, 0, c.width, c.height).data;
  const [cx, cy, cw, ch] = sec.crop;
  // the strokes' neighbourhood: reference ink further than `near` from every drawn stroke belongs to another letter
  const segs = []; for (const st of strokes) for (let i = 0; i + 1 < st.length; i++) segs.push([st[i], st[i + 1]]);
  const dist = (x, y) => { let best = Infinity; for (const [a, b] of segs) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0; best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return best; };
  const out = document.createElement('canvas'); out.width = cw * 6; out.height = ch * 6; const og = out.getContext('2d'); og.fillStyle = '#fff'; og.fillRect(0, 0, out.width, out.height);
  let both = 0, onlyR = 0, onlyS = 0;
  for (let y = cy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) {
    let k = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) if (sd[((y * SS + j) * c.width + x * SS + i) * 4] < 128) k++;
    const s = k * 2 > SS * SS, r = rd[(y * W + x) * 4] < 128 && (s || dist(x, y) < near);
    if (r && s) both++; else if (r) onlyR++; else if (s) onlyS++;
    const col = r && s ? '#000' : r ? '#e33' : s ? '#29f' : null;
    if (col) { og.fillStyle = col; og.fillRect((x - cx) * 6, (y - cy) * 6, 6, 6); }
  }
  await fetch('/save/snap-score-' + id + '.png', { method: 'POST', body: out.toDataURL('image/png') });
  const iou = both / (both + onlyR + onlyS), dice = 2 * both / (2 * both + onlyR + onlyS);
  // with a 1 px edge tolerance (the reference's own edges are about a pixel soft): an ink pixel of either side agrees
  // if the other side has ink within 1 px of it
  const R = new Uint8Array(cw * ch), S = new Uint8Array(cw * ch);
  for (let y = cy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) {
    let k = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) if (sd[((y * SS + j) * c.width + x * SS + i) * 4] < 128) k++;
    const sv = k * 2 > SS * SS; S[(y - cy) * cw + x - cx] = sv ? 1 : 0; R[(y - cy) * cw + x - cx] = rd[(y * W + x) * 4] < 128 && (sv || dist(x, y) < near) ? 1 : 0;
  }
  const nearIn = (A, x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch && A[Y * cw + X]) return true; } return false; };
  let rn = 0, rm = 0, sn = 0, sm = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { if (R[y * cw + x]) { rn++; if (nearIn(S, x, y)) rm++; } if (S[y * cw + x]) { sn++; if (nearIn(R, x, y)) sm++; } }
  return { id, acc1: +(100 * (rm + sm) / (rn + sn)).toFixed(1), iou: +(100 * iou).toFixed(1), dice: +(100 * dice).toFixed(1), both, onlyR, onlyS };
};
window.snapScoreAll = async o => { const out = []; for (const id of Object.keys(SNAP_REF_SECTIONS).filter(k => k.startsWith('c-'))) out.push(await snapScore(id, o)); return out; };

// Fitted test input: each traced stroke is pulled onto the reference ink's centre line (at every point, the middle of
// the dark run across the stroke), and its width read off that run. Junctions (runs far wider than the stroke) and
// spots with no ink nearby keep the traced point. This sharpens the INPUT so the score measures the brush.
window.snapFitStrokes = async (id) => {
  const sec = SNAP_REF_SECTIONS[id], im = await createImageBitmap(await (await fetch('references/sigil/snap.png')).blob()), W = im.width, H = im.height;
  const rc = document.createElement('canvas'); rc.width = W; rc.height = H; const rg = rc.getContext('2d'); rg.drawImage(im, 0, 0); const rd = rg.getImageData(0, 0, W, H).data;
  const val = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, v = (a, b) => (a < 0 || b < 0 || a >= W || b >= H) ? 255 : rd[(b * W + a) * 4];
    return v(xi, yi) * (1 - fx) * (1 - fy) + v(xi + 1, yi) * fx * (1 - fy) + v(xi, yi + 1) * (1 - fx) * fy + v(xi + 1, yi + 1) * fx * fy; };
  const dark = (x, y) => val(x - 0.5, y - 0.5) < 128;
  return sec.strokes.map(s => {
    const P = sec.char ? snapPenPts(s.pts) : s.pts, out = [], widths = [], offs = [], nrms = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, p = P[i];
      nrms.push([nx, ny]);
      // the dark run across the stroke nearest the traced point
      let best = null;
      for (let t0 = -6; t0 <= 6; t0 += 0.25) {
        if (!dark(p[0] + nx * t0, p[1] + ny * t0)) continue;
        let lo = t0, hi = t0; while (lo > -14 && dark(p[0] + nx * (lo - 0.25), p[1] + ny * (lo - 0.25))) lo -= 0.25; while (hi < 14 && dark(p[0] + nx * (hi + 0.25), p[1] + ny * (hi + 0.25))) hi += 0.25;
        const m = (lo + hi) / 2; if (!best || Math.abs(t0) < Math.abs(best.t0)) best = { t0, m, w: hi - lo + 0.25 };
      }
      offs.push(best && best.w < 18 ? best.m : null); if (best && best.w < 18) widths.push(best.w);
    }
    for (let i = 0; i < P.length; i++) out.push(offs[i] != null ? [P[i][0] + nrms[i][0] * offs[i], P[i][1] + nrms[i][1] * offs[i]] : P[i]);
    // a light smoothing of the fitted line (pixel steps)
    const sm = out.map((q, i) => i === 0 || i === out.length - 1 ? q : [(out[i - 1][0] + 2 * q[0] + out[i + 1][0]) / 4, (out[i - 1][1] + 2 * q[1] + out[i + 1][1]) / 4]);
    widths.sort((x, y) => x - y);
    const wpx = widths.length ? widths[Math.floor(widths.length * 0.45)] : null;      // (just under the median: junctions read wide)
    return { pts: sm, wpx };
  });
};

// Tuning against the reference: the letters' reference masks and fitted strokes are read once; then any set of
// Snap settings is scored (mean 1 px-tolerant accuracy over the letters), and a coordinate search walks the settings.
window.snapTuneSetup = async (ids = Object.keys(SNAP_REF_SECTIONS).filter(k => k.startsWith('c-'))) => {
  const im = await createImageBitmap(await (await fetch('references/sigil/snap.png')).blob()), W = im.width, H = im.height;
  const rc = document.createElement('canvas'); rc.width = W; rc.height = H; const rg = rc.getContext('2d'); rg.drawImage(im, 0, 0); const rd = rg.getImageData(0, 0, W, H).data;
  const L = [];
  for (const id of ids) {
    const sec = SNAP_REF_SECTIONS[id], fit = await snapFitStrokes(id), [cx, cy, cw, ch] = sec.crop;
    const segs = []; for (const f of fit) for (let i = 0; i + 1 < f.pts.length; i++) segs.push([f.pts[i], f.pts[i + 1]]);
    const dist = (x, y) => { let best = Infinity; for (const [a, b] of segs) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2)) : 0; best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return best; };
    const Rink = new Uint8Array(cw * ch), Rnear = new Uint8Array(cw * ch);
    for (let y = cy; y < cy + ch; y++) for (let x = cx; x < cx + cw; x++) { const i = (y - cy) * cw + x - cx; Rink[i] = rd[(y * W + x) * 4] < 128 ? 1 : 0; Rnear[i] = dist(x, y) < 7 ? 1 : 0; }
    L.push({ id, sec, fit, Rink, Rnear });
  }
  window.SNAP_TUNE_SET = L; return L.length;
};
window.snapTuneEval = (tune = {}, opts = {}) => {
  const { PX, BASE } = SNAP_MAP, BR = typegen.BR, SS = 3, wk = tune.weight ?? BR.SNAP.weight, res = [];
  const cv = window.__snapTuneCv || (window.__snapTuneCv = document.createElement('canvas'));
  for (const Lt of SNAP_TUNE_SET) {
    const { sec, fit, Rink, Rnear } = Lt, [cx, cy, cw, ch] = sec.crop;
    const items = sec.strokes.map((s, i) => ({ pts: fit[i].pts.map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), w: (fit[i].wpx ? fit[i].wpx * PX / wk : (s.w || 1.65)) * (opts.wScale || 1), amount: opts.amount ?? 0.6, fin: (opts.fins && opts.fins[Lt.id] && opts.fins[Lt.id][i]) || s.fin || null }));
    const ink = BR.snapInk(items, { metrics: typegen.font.metrics, tune, quick: false, brain: opts.brain });
    cv.width = cw * SS; cv.height = ch * SS; const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(SS / PX, 0, 0, SS / PX, 0, 0); g.translate((30 - cx) * PX, (BASE - cy) * PX);
    const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
    g.fillStyle = '#000'; g.fill(P, 'nonzero');
    const sd = g.getImageData(0, 0, cv.width, cv.height).data, S = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let k = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) if (sd[((y * SS + j) * cv.width + x * SS + i) * 4] < 128) k++; S[y * cw + x] = k * 2 > SS * SS ? 1 : 0; }
    const R = new Uint8Array(cw * ch); for (let i = 0; i < R.length; i++) R[i] = Rink[i] && (S[i] || Rnear[i]) ? 1 : 0;
    const nearIn = (A, x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < cw && Y < ch && A[Y * cw + X]) return true; } return false; };
    let rn = 0, rm = 0, sn = 0, sm = 0, both = 0, un = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; if (R[i]) { rn++; if (nearIn(S, x, y)) rm++; } if (S[i]) { sn++; if (nearIn(R, x, y)) sm++; } if (R[i] && S[i]) both++; if (R[i] || S[i]) un++; }
    res.push({ id: Lt.id, acc1: 100 * (rm + sm) / (rn + sn), iou: 100 * both / un, missed: rn - rm, extra: sn - sm, S: opts.keep ? S : null, R: opts.keep ? R : null, cw, ch });
  }
  const mean = res.reduce((a, r) => a + r.acc1, 0) / res.length, min = Math.min(...res.map(r => r.acc1));
  return { mean, min, res };
};
// coordinate search: each setting stepped up and down; keep any step that raises the objective (mean, with the worst letter weighted in)
window.snapTuneSearch = (space, start = {}, rounds = 3, opts = {}) => {
  let cur = { ...start }; const obj = t => { const r = snapTuneEval(t, opts); return 0.6 * r.mean + 0.4 * r.min; };
  let best = obj(cur); const log = [];
  for (let rd = 0; rd < rounds; rd++) for (const [k, step, lo, hi] of space) {
    for (const dir of [1, -1]) {
      for (let tries = 0; tries < 4; tries++) {
        const v = +(((cur[k] ?? typegen.BR.SNAP[k]) + dir * step)).toFixed(4); if (v < lo || v > hi) break;
        const cand = { ...cur, [k]: v }, sc = obj(cand);
        if (sc > best + 0.05) { best = sc; cur = cand; log.push(k + '=' + v + ' -> ' + sc.toFixed(2)); } else break;
      }
    }
  }
  return { best, cur, log };
};

// the finish gesture on the test letters: for every stroke end, the finish (rules / stop / flick) that matches the
// reference best, one end at a time - what a hand that knows the letter would do when lifting the pen
window.snapFinSearch = () => {
  const fins = {}, scoreOf = id => snapTuneEval({}, { fins }).res.find(r => r.id === id).acc1;
  for (const Lt of SNAP_TUNE_SET) {
    const id = Lt.id; fins[id] = Lt.sec.strokes.map(() => [null, null]);
    let best = scoreOf(id);
    for (let i = 0; i < fins[id].length; i++) for (const e of [0, 1]) for (const v of ['stop', 'flick']) {
      const keep = fins[id][i][e]; fins[id][i][e] = v; const sc = scoreOf(id);
      if (sc > best + 0.05) best = sc; else fins[id][i][e] = keep;
    }
  }
  const r = snapTuneEval({}, { fins });
  return { mean: r.mean, res: r.res.map(x => [x.id, +x.acc1.toFixed(1)]), fins };
};
