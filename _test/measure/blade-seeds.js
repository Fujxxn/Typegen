// Blade seeds: every blade of a reference picture, followed along its centre line from its tip back to where it joins
// the body, with its width all the way. Made for the original Cyber sigil's reference (assets/sigil-ref.png), whose
// long curved blades the spike tracer (_test/measure/sigil-measure.js) loses. Load in the app served from localhost, then:
//   const B = await bladeSeeds('assets/sigil-ref.png')        { W, H, foot, blades: [{ tip, root, line, widths, len, turn }] }
//   bladeSeedsShow(B)                                         the picture with every blade drawn on it (click to close)
//   bladeSeedProfiles(B)                                      the seeds: 17 widths root -> tip as a share of the foot
// How: ink = dark pixels; distance to the paper for every ink pixel; the ink thinned to one-pixel centre lines
// (Zhang-Suen); from every end of a centre line, walk to the first fork. Width at a point = twice its distance.
window.bladeSeeds = async (src, opts = {}) => {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const sc = opts.scale || 2, W = Math.round(img.width * sc), H = Math.round(img.height * sc), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, ink = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ink[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < (opts.dark || 128) ? 1 : 0;
  // distance to the paper (two-pass chamfer)
  const dt = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) dt[i] = ink[i] ? 1e6 : 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (dt[i]) dt[i] = Math.min(dt[i], dt[i - 1] + 1, dt[i - W] + 1, dt[i - W - 1] + 1.414, dt[i - W + 1] + 1.414); }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; if (dt[i]) dt[i] = Math.min(dt[i], dt[i + 1] + 1, dt[i + W] + 1, dt[i + W + 1] + 1.414, dt[i + W - 1] + 1.414); }
  // Zhang-Suen thinning
  const sk = ink.slice(), N8 = i => [sk[i - W], sk[i - W + 1], sk[i + 1], sk[i + W + 1], sk[i + W], sk[i + W - 1], sk[i - 1], sk[i - W - 1]];
  for (let changed = true, it = 0; changed && it < 200; it++) {
    changed = false;
    for (const step of [0, 1]) {
      const del = [];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x; if (!sk[i]) continue;
        const p = N8(i), B = p.reduce((a, v) => a + v, 0); if (B < 2 || B > 6) continue;
        let A = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++;
        if (A !== 1) continue;
        if (step === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue;
        del.push(i);
      }
      for (const i of del) sk[i] = 0;
      if (del.length) changed = true;
    }
  }
  const nb = i => { const o = []; for (const dd of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) if (sk[i + dd]) o.push(i + dd); return o; };
  // the foot: a blade's typical width where it is fullest (median of the widest point of every blade)
  // the forks: centre-line pixels with three or more separate runs of line round them, and the pixels touching them
  // (a walk steps over single pixels, so a fork is marked a pixel wide all round)
  const fork = new Uint8Array(W * H);
  for (let i = W + 1; i < W * (H - 1) - 1; i++) {
    if (!sk[i]) continue;
    const ring = N8(i); let runs = 0; for (let k = 0; k < 8; k++) if (!ring[k] && ring[(k + 1) % 8]) runs++;
    if (runs >= 3) for (const dd of [0, -W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) fork[i + dd] = 1;
  }
  // from every end of a centre line (a tip), walk to the first fork: that stretch is one blade, the fork its root
  const blades = [];
  for (let i = W + 1; i < W * (H - 1) - 1; i++) {
    if (!sk[i] || nb(i).length !== 1) continue;
    const path = [i], seen = new Set([i]);
    let cur = i;
    for (;;) {
      const near = new Set(); for (const p of path.slice(-3, -1)) { near.add(p); for (const q of nb(p)) near.add(q); }
      const nx = nb(cur).filter(j => !seen.has(j) && !near.has(j));
      if (!nx.length) break;                               // the other end of the line (a stroke on its own)
      if (path.length > 3 && nx.some(j => fork[j])) break; // the fork it grows from
      const from = path[Math.max(0, path.length - 6)], fx = cur % W - from % W, fy = Math.floor(cur / W) - Math.floor(from / W), fl = Math.hypot(fx, fy) || 1;
      cur = nx.reduce((a, b) => ((b % W - cur % W) * fx + (Math.floor(b / W) - Math.floor(cur / W)) * fy) / fl > ((a % W - cur % W) * fx + (Math.floor(a / W) - Math.floor(cur / W)) * fy) / fl ? b : a);
      for (const j of nx) seen.add(j);
      path.push(cur);
    }
    if (path.length < 12) continue;                        // a burr of the thinning, not a blade
    const line = path.map(j => [(j % W) / sc, Math.floor(j / W) / sc]), widths = path.map(j => 2 * dt[j] / sc);
    let len = 0; for (let k = 1; k < line.length; k++) len += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
    const a0 = Math.atan2(line[Math.min(8, line.length - 1)][1] - line[0][1], line[Math.min(8, line.length - 1)][0] - line[0][0]);
    const n1 = line.length - 1, a1 = Math.atan2(line[n1][1] - line[Math.max(0, n1 - 8)][1], line[n1][0] - line[Math.max(0, n1 - 8)][0]);
    let turn = (a1 - a0) * 180 / Math.PI; while (turn > 180) turn -= 360; while (turn < -180) turn += 360;
    blades.push({ tip: line[0], root: line[n1], line, widths, len, turn: Math.round(turn) });
  }
  const fulls = blades.map(b => Math.max(...b.widths)).sort((a, b) => a - b), foot = fulls[Math.floor(fulls.length / 2)] || 1;
  return { src, W: img.width, H: img.height, foot, blades, img };
};
// 17 widths from root (0) to tip (16) as a share of the blade's own fullest width near its root (the fork itself is
// skipped: there the ink of the body swells the reading)
window.bladeSeedProfiles = (B, opts = {}) => {
  const out = [];
  for (const b of B.blades) {
    const n = b.widths.length, rev = b.widths.slice().reverse();          // root first
    const skip = Math.min(Math.floor(n * 0.12), Math.round(0.8 * B.foot * 2));   // past the swelling of the fork
    const span = rev.slice(skip);
    if (span.length < 10 || b.len < (opts.minLen || 0.8) * B.foot) continue;
    const w = Array.from({ length: 17 }, (_, k) => { const i = Math.min(span.length - 1, Math.round(k / 16 * (span.length - 1))), a = Math.max(0, i - 1), z = Math.min(span.length - 1, i + 1); return (span[a] + span[i] + span[z]) / 3; });
    // the foot: where the blade is fullest once clear of the fork (stations 2-6); up to there it keeps that width, as the
    // reference's blades do, and from there it runs out the way this blade does (smoothed: the ink's ragged edge is not its shape)
    let mi = 2; for (let k = 3; k <= 6; k++) if (w[k] > w[mi]) mi = k;
    const m = w[mi] || 1, r = w.map((v, k) => k <= mi ? 1 : Math.min(1, v / m));
    const q = r.map((v, k) => k === 0 || k === 16 ? v : k === 1 || k === 15 ? (r[k - 1] + 2 * v + r[k + 1]) / 4 : (r[k - 2] + 2 * r[k - 1] + 3 * v + 2 * r[k + 1] + r[k + 2]) / 9);
    for (let k = 1; k < 16; k++) q[k] = Math.min(q[k], q[k - 1]);       // a blade only narrows on its way to the point
    q[0] = 1; q[16] = Math.min(q[16], 0.05);
    const a = Math.abs(b.turn);
    out.push({ kind: a < 28 ? 'needle' : 'horn', ref: B.src.split('/').pop().replace(/\.\w+$/, ''), len: +(b.len / B.foot).toFixed(2), turn: b.turn, w: q.map(v => +v.toFixed(3)),
      at: (() => { const xs = b.line.map(p => p[0]), ys = b.line.map(p => p[1]), pad = 0.8 * B.foot; return [Math.round(Math.min(...xs) - pad), Math.round(Math.min(...ys) - pad), Math.round(Math.max(...xs) + pad), Math.round(Math.max(...ys) + pad)]; })(),
      line: b.line.filter((_, i) => i % 4 === 0).map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]) });
  }
  return out;
};
window.bladeSeedsShow = (B, opts = {}) => {
  const z = opts.zoom || 1.5, s = document.createElement('canvas'); s.width = B.W * z; s.height = B.H * z; const x = s.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height); x.globalAlpha = 0.35; x.drawImage(B.img, 0, 0, s.width, s.height); x.globalAlpha = 1;
  B.blades.forEach((b, n) => {
    x.strokeStyle = Math.abs(b.turn) < 28 ? '#e00' : '#06f'; x.lineWidth = 2; x.beginPath(); b.line.forEach((p, i) => i ? x.lineTo(p[0] * z, p[1] * z) : x.moveTo(p[0] * z, p[1] * z)); x.stroke();
    x.fillStyle = '#000'; x.font = '12px sans-serif'; x.fillText(String(n), b.tip[0] * z + 3, b.tip[1] * z - 3);
  });
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  return s;
};
