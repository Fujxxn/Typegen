// Measuring the references: every point (spike, horn, curl) in a reference picture is found, followed from its tip back
// to its root, and its width along the way and the turning of its line are recorded. Load in the app served from
// localhost, then:
//   const M = await sigilMeasure('crescent')            { W, H, body, traces: [{ tip, root, len, turn, widths, heads }] }
//   sigilMeasureShow(M)                                 the picture with every trace drawn on it (red needle, blue horn, green curl)
//   sigilMeasureSummary(M)                              typical profiles per kind, as shares of the foot width
// opts.fill: treat the picture as outlines and fill what they enclose first (the vine is drawn hollow).
window.sigilMeasure = async (name, opts = {}) => {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/' + name + '.png'; });
  const sc = opts.scale || 2, W = Math.round(img.width * sc), H = Math.round(img.height * sc), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, ink = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ink[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < (opts.dark || 128) ? 1 : 0;
  if (opts.fill) {                                 // whatever the background cannot reach from the border is inside an outline
    const out = new Uint8Array(W * H), st = [];
    const push = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; if (out[i] || ink[i]) return; out[i] = 1; st.push(i); };
    for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); } for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
    while (st.length) { const i = st.pop(), x = i % W, y = (i / W) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
    for (let i = 0; i < W * H; i++) ink[i] = out[i] ? 0 : 1;
  }
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && ink[y * W + x] === 1; };
  // distance to the edge of the ink
  const dt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) dt[i] = ink[i] ? 1e6 : 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (dt[i]) dt[i] = Math.min(dt[i], dt[i - 1] + 1, dt[i - W] + 1, dt[i - W - 1] + 1.414, dt[i - W + 1] + 1.414); }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; if (dt[i]) dt[i] = Math.min(dt[i], dt[i + 1] + 1, dt[i + W] + 1, dt[i + W + 1] + 1.414, dt[i + W - 1] + 1.414); }
  // the body's width: twice a high percentile of that distance
  const ds = []; for (let i = 0; i < W * H; i += 7) if (dt[i] > 0 && dt[i] < 1e5) ds.push(dt[i]); ds.sort((a, b) => a - b);
  const body = 2 * (ds[Math.floor(ds.length * 0.97)] || 1);
  // tips: thin ink with little ink around it
  const R = Math.max(5, Math.round(body * 0.45)), cand = [];
  for (let y = R; y < H - R; y += 1) for (let x = R; x < W - R; x += 1) {
    const i = y * W + x; if (!ink[i] || dt[i] > Math.max(2.2, body * 0.12)) continue;
    let n = 0, tot = 0, sx = 0, sy = 0;
    for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) if (u * u + v * v <= R * R) { tot++; if (ink[(y + v) * W + x + u]) { n++; sx += u; sy += v; } }
    if (n / tot < 0.17 && n > 2) cand.push({ x, y, f: n / tot, dx: sx / n, dy: sy / n });
  }
  // one tip per cluster: the candidate furthest out against the way the ink lies
  const tips = [], used = new Uint8Array(cand.length);
  for (let i = 0; i < cand.length; i++) {
    if (used[i]) continue;
    const grp = [i]; used[i] = 1;
    for (let k = 0; k < grp.length; k++) for (let j = 0; j < cand.length; j++) if (!used[j] && Math.abs(cand[j].x - cand[grp[k]].x) <= 3 && Math.abs(cand[j].y - cand[grp[k]].y) <= 3) { used[j] = 1; grp.push(j); }
    let mx = 0, my = 0; for (const k of grp) { mx += cand[k].dx; my += cand[k].dy; }
    const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
    let best = grp[0], bv = Infinity; for (const k of grp) { const v = cand[k].x * mx + cand[k].y * my; if (v < bv) { bv = v; best = k; } }
    tips.push({ x: cand[best].x, y: cand[best].y, dx: mx, dy: my, n: grp.length });
  }
  // follow each from the tip inward: step, measure across, recentre, turn with the ink
  const across = (x, y, nx, ny, cap) => { let a = 0, b = 0; while (a < cap && at(x + nx * (a + 1), y + ny * (a + 1))) a++; while (b < cap && at(x - nx * (b + 1), y - ny * (b + 1))) b++; return [a, b]; };
  const traces = [], step = 1.5, cap = Math.round(body * 1.6);
  for (const t of tips) {
    let x = t.x, y = t.y, hx = t.dx, hy = t.dy; const P = [], Wd = [];
    for (let k = 0; k < 900; k++) {
      x += hx * step; y += hy * step;
      if (!at(x, y)) { let ok = false; for (const a of [0.35, -0.35, 0.7, -0.7]) { const cx = Math.cos(a), sn = Math.sin(a), qx = hx * cx - hy * sn, qy = hx * sn + hy * cx; if (at(x - hx * step + qx * step, y - hy * step + qy * step)) { x = x - hx * step + qx * step; y = y - hy * step + qy * step; hx = qx; hy = qy; ok = true; break; } } if (!ok) break; }
      const [a, b] = across(x, y, -hy, hx, cap);
      if (a >= cap || b >= cap) break;               // out in the body
      x += -hy * (a - b) / 2; y += hx * (a - b) / 2;
      const wd = a + b + 1; P.push([x, y]); Wd.push(wd);
      if (P.length > 8) { const q = P[P.length - 7], l = Math.hypot(x - q[0], y - q[1]) || 1; hx = (x - q[0]) / l; hy = (y - q[1]) / l; }
      if (wd > body * 1.25) break;                   // it has run into the body
      if (P.length > 30) { const early = Wd.slice(4, Math.floor(P.length * 0.6)).sort((p, q) => p - q), md = early[Math.floor(early.length / 2)]; if (wd > 5.5 * md && wd > 0.6 * body) break; }
    }
    if (P.length < 14) continue;
    let len = 0, turn = 0, absTurn = 0; const heads = [];
    for (let k = 1; k < P.length; k++) len += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]);
    const hop = 6; for (let k = hop; k + hop < P.length; k += hop) { const a = Math.atan2(P[k][1] - P[k - hop][1], P[k][0] - P[k - hop][0]), b = Math.atan2(P[k + hop][1] - P[k][1], P[k + hop][0] - P[k][0]); let dd = b - a; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI; turn += dd; absTurn += Math.abs(dd); heads.push(dd); }
    traces.push({ tip: [t.x / sc, t.y / sc], root: [x / sc, y / sc], len: len / sc, turn: turn * 180 / Math.PI, wiggle: (absTurn - Math.abs(turn)) * 180 / Math.PI, P: P.map(p => [p[0] / sc, p[1] / sc]), widths: Wd.map(v => v / sc), heads });
  }
  return { name, W: img.width, H: img.height, sc, body: body / sc, tips: tips.length, traces, img };
};
// a trace as 17 stations from root (0) to tip (1): width as a share of the body width, and the turning per station
window.sigilTraceProfile = (t, body) => {
  const n = t.widths.length, out = [];
  for (let k = 0; k <= 16; k++) { const i = Math.min(n - 1, Math.max(0, Math.round((1 - k / 16) * (n - 1)))); const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); out.push((t.widths[a] + t.widths[i] + t.widths[b]) / 3 / body); }
  return out;
};
window.sigilMeasureSummary = (M, opts = {}) => {
  const minLen = (opts.minLen || 1.2) * M.body, kinds = { needle: [], horn: [], curl: [] };
  for (const t of M.traces) { if (t.len < minLen || t.wiggle > 70) continue; const a = Math.abs(t.turn); (a < 28 ? kinds.needle : a < 150 ? kinds.horn : kinds.curl).push(t); }
  const med = a => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; }, r2 = v => Math.round(v * 100) / 100;
  const out = { body: r2(M.body), found: M.traces.length };
  for (const k of Object.keys(kinds)) {
    const T = kinds[k]; if (!T.length) { out[k] = null; continue; }
    const profs = T.map(t => sigilTraceProfile(t, M.body));
    // turning along the line, root to tip, in 8 parts, as a share of the whole turn (how a curl tightens)
    const bend = Array.from({ length: 8 }, (_, j) => med(T.filter(t => t.heads.length >= 8 && Math.abs(t.turn) > 10).map(t => { const h = t.heads.slice().reverse(), a = Math.floor(j * h.length / 8), b = Math.max(a + 1, Math.floor((j + 1) * h.length / 8)); let s = 0; for (let i = a; i < b; i++) s += h[i]; return s / (t.turn * Math.PI / 180 || 1); })));
    out[k] = { n: T.length, len: r2(med(T.map(t => t.len / M.body))), lenMax: r2(Math.max(...T.map(t => t.len / M.body))), turn: Math.round(med(T.map(t => Math.abs(t.turn)))), profile: Array.from({ length: 17 }, (_, j) => r2(med(profs.map(p => p[j])))), bend: bend.map(r2) };
  }
  return out;
};
window.sigilMeasureShow = (M, opts = {}) => {
  const z = opts.zoom || 2, crop = opts.crop || [0, 0, M.W, M.H], s = document.createElement('canvas'); s.width = crop[2] * z; s.height = crop[3] * z; const x = s.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height); x.globalAlpha = 0.45; x.drawImage(M.img, crop[0], crop[1], crop[2], crop[3], 0, 0, s.width, s.height); x.globalAlpha = 1;
  x.lineWidth = 1.5;
  for (const t of M.traces) { const a = Math.abs(t.turn); x.strokeStyle = t.wiggle > 70 ? '#999' : a < 28 ? '#e00' : a < 150 ? '#06f' : '#0a0'; x.beginPath(); t.P.forEach((p, i) => { const X = (p[0] - crop[0]) * z, Y = (p[1] - crop[1]) * z; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); }
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  return s;
};
