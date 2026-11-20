// "New user" sheet for Snap: the test letters redrawn by unsteady hands - slow drift (a wandering line), tremor (fast
// wobble), endpoints that miss by a little, and overshoot - several takes each, rendered side by side.
//   await snapWobbleSheet({ wobble: 1 })     saves passes/renders/snap-wobble.png
//   snapPopTest()                             how much the stroke in hand jumps between consecutive pen samples
(() => {
  const mk = seed => { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  // smooth noise along a stroke: a few random sine waves (drift) plus fine tremor
  const wobbleOf = (rnd, amp) => { const waves = [0, 1, 2].map(() => ({ f: 2 + rnd() * 5, p: rnd() * 6.3, a: (0.5 + rnd()) })); const fine = { f: 25 + rnd() * 20, p: rnd() * 6.3 };
    return (u, k) => k * amp * (waves.reduce((a, w) => a + w.a * Math.sin(u * w.f + w.p), 0) / 3 + 0.35 * Math.sin(u * fine.f + fine.p)); };
  // a stroke [x, y, ...] (glyph units) as an unsteady hand draws it: wobble across the line, ends that miss
  window.snapWobbly = (pts, seed, amp = 0.12) => {
    const rnd = mk(seed), P = []; for (let i = 0; i + 1 < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
    const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const tot = L[L.length - 1] || 1, dense = [], n = Math.max(20, Math.ceil(tot / 0.08)), wob = wobbleOf(rnd, amp), shift = [(rnd() - 0.5) * amp * 3, (rnd() - 0.5) * amp * 3];
    for (let k = 0, j = 0; k <= n; k++) {
      const d = tot * k / n; while (j < P.length - 2 && L[j + 1] < d) j++;
      const f = (d - L[j]) / ((L[j + 1] - L[j]) || 1), a = P[j], b = P[j + 1], x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      const o = wob(d, 1); dense.push(x + nx * o + shift[0], y + ny * o + shift[1]);
    }
    return dense;
  };
  window.snapWobbleSheet = async (o = {}) => {
    const { PX, BASE } = SNAP_MAP, BR = typegen.BR, ids = o.ids || ['c-d', 'c-e', 'c-v', 'c-i', 'c-o', 'c-n'], takes = o.takes || 4, S = o.S || 26;
    const cellW = o.cellW || 100, cellH = o.cellH || 80, c = document.createElement('canvas'); c.width = cellW * takes * 2; c.height = cellH * ids.length * 2;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    ids.forEach((id, row) => {
      const sec = SNAP_REF_SECTIONS[id];
      for (let t = 0; t < takes; t++) {
        const items = sec.strokes.map((s, i) => ({ pts: snapWobbly((sec.char ? snapPenPts(s.pts) : s.pts).map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), 1000 * row + 31 * t + i + (o.seed || 0), (o.wobble ?? 1) * 0.12), w: s.w || 1.65, amount: 0.6, fin: o.fin ? o.fin(t, i) : null }));
        const ink = BR.snapInk(items, { metrics: typegen.font.metrics, tune: o.tune });
        let x0 = 1e9, y0 = 1e9; for (const it of items) for (let k = 0; k + 1 < it.pts.length; k += 2) { x0 = Math.min(x0, it.pts[k]); y0 = Math.min(y0, it.pts[k + 1]); }
        g.save(); g.translate(t * cellW * 2 + 20, row * cellH * 2 + 20); g.scale(S / 4.5, S / 4.5); g.translate(-x0 + 1, -y0 + 1.5);
        const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
        g.fillStyle = '#111'; g.fill(P, 'nonzero');
        if (o.colors) { const pal = ['#e33', '#29f', '#2b2', '#e9a000', '#a3d', '#0bb']; items.forEach((_, si) => { const ink2 = BR.snapInk(items, { metrics: typegen.font.metrics, tune: o.tune, only: si }), P2 = new Path2D(); for (const ct of ink2) for (const cmd of ct) cmd[0] === 'M' ? P2.moveTo(cmd[1], cmd[2]) : P2.lineTo(cmd[1], cmd[2]); g.globalAlpha = 0.55; g.fillStyle = pal[si % pal.length]; g.fill(P2, 'nonzero'); g.globalAlpha = 1; }); }
        if (o.lines) { g.strokeStyle = 'rgba(30,140,255,.8)'; g.lineWidth = 0.06; for (const it of items) { g.beginPath(); for (let k = 0; k + 1 < it.pts.length; k += 2) g[k ? 'lineTo' : 'moveTo'](it.pts[k], it.pts[k + 1]); g.stroke(); } }
        g.restore();
      }
    });
    await fetch('/save/' + (o.name || 'snap-wobble.png'), { method: 'POST', body: c.toDataURL('image/png') });
    return o.name || 'snap-wobble.png';
  };
  // pops: draw a wobbly stroke growing point by point (as while drawing) next to a fixed one, and measure how far the
  // ink's outline jumps from one pen sample to the next (glyph units; the largest few count)
  // repair off / on, side by side, for one drawing (pass the items), with the repairs it made marked in colour:
  // red = ink it removed, blue = cracks it sealed
  window.snapRepairCompare = async (items, name, S = 60) => {
    const BR = typegen.BR, render = tune => BR.snapInk(items.map(i => ({ ...i, amount: (i.amount || 0.6) + Math.random() * 1e-9 })), { metrics: typegen.font.metrics, tune });
    const off = render({ repair: 0 }), on = render({}), fix = BR.snapInk.lastFix;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const c of on.concat(off)) for (const p of c) { x0 = Math.min(x0, p[1]); y0 = Math.min(y0, p[2]); x1 = Math.max(x1, p[1]); y1 = Math.max(y1, p[2]); }
    const w = Math.ceil((x1 - x0) * S) + 20, h = Math.ceil((y1 - y0) * S) + 20, c = document.createElement('canvas'); c.width = w * 3; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const path = ink => { const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]); return P; };
    const at = (ox, f) => { g.save(); g.translate(ox + 10, 10); g.scale(S, S); g.translate(-x0, -y0); f(); g.restore(); };
    at(0, () => { g.fillStyle = '#111'; g.fill(path(off)); });
    at(w, () => { g.fillStyle = '#111'; g.fill(path(on)); });
    // the difference, as pixels
    const a = document.createElement('canvas'); a.width = w; a.height = h; const ga = a.getContext('2d'), b = document.createElement('canvas'); b.width = w; b.height = h; const gb = b.getContext('2d');
    for (const [cv, gg, ink] of [[a, ga, off], [b, gb, on]]) { gg.fillStyle = '#fff'; gg.fillRect(0, 0, w, h); gg.save(); gg.translate(10, 10); gg.scale(S, S); gg.translate(-x0, -y0); gg.fillStyle = '#000'; gg.fill(path(ink)); gg.restore(); }
    const da = ga.getImageData(0, 0, w, h).data, db = gb.getImageData(0, 0, w, h).data, out = g.createImageData(w, h);
    for (let i = 0; i < da.length; i += 4) { const A = da[i] < 128, B = db[i] < 128; const col = A && B ? [40, 40, 40] : A ? [230, 50, 50] : B ? [40, 140, 255] : [255, 255, 255]; out.data[i] = col[0]; out.data[i + 1] = col[1]; out.data[i + 2] = col[2]; out.data[i + 3] = 255; }
    g.putImageData(out, 2 * w, 0);
    await fetch('/save/' + name, { method: 'POST', body: c.toDataURL('image/png') });
    return fix;
  };
  window.snapPopTest = (o = {}) => {
    const BR = typegen.BR, { PX, BASE } = SNAP_MAP, res = [];
    for (const id of o.ids || ['c-d', 'c-e', 'c-n', 'c-o']) {
      const sec = SNAP_REF_SECTIONS[id], full = sec.strokes.map((s, i) => ({ pts: snapWobbly((sec.char ? snapPenPts(s.pts) : s.pts).map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), 77 + i, (o.wobble ?? 1) * 0.12), w: s.w || 1.65, amount: 0.6 }));
      const last = full.length - 1, done = full.slice(0, last), grow = full[last];
      let prev = null, worst = 0, sum = 0, cnt = 0;
      for (let m = 8; m <= grow.pts.length; m += 4) {
        const ink = BR.snapInk(done.concat([{ ...grow, pts: grow.pts.slice(0, m) }]), { metrics: typegen.font.metrics, tune: o.tune, quick: true });
        // the drawn part's centre line, after snapping, read back from the stroke's own placed line
        const Q = BR.snapInk.lastQ[last];
        if (prev) { let mx = 0; const nC = Math.min(prev.length, Q.length) - 6; for (let k = 0; k < nC; k += 3) { let best = Infinity; for (let j = Math.max(0, k - 12); j < Math.min(Q.length, k + 12); j++) best = Math.min(best, Math.hypot(Q[j][0] - prev[k][0], Q[j][1] - prev[k][1])); mx = Math.max(mx, best); } worst = Math.max(worst, mx); sum += mx; cnt++; }
        prev = Q.map(q => q.slice());
      }
      res.push({ id, worst: +worst.toFixed(3), mean: +(sum / Math.max(1, cnt)).toFixed(3) });
    }
    return res;
  };
})();
