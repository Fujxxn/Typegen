// Close-up matching for the Cyber sigil Marble style. Load into the app (served from localhost, with _test/rigs/sigil-styles.js
// loaded first), then:   await marbleCloseup()
// Draws a small river network in Marble, renders it large, and puts crops of it beside tiles of the reference
// (references/sigil/marble.webp): heavy river, middle of the web, sparse edge. Saved through _test/savesrv.py as
// passes/renders/marble-closeup.png when that server is the one serving the page.
window.MARBLE_NET = [
  { pts: sigilSweep([[1.0, -9.2], [3.6, -6.8], [4.6, -4.4], [6.4, -2.0], [8.6, 0.8]]) },      // the main river
  { pts: sigilSweep([[8.4, -8.6], [6.6, -6.4], [4.8, -4.6], [2.2, -1.2]]) },                   // a second, crossing it
  { pts: sigilSweep([[5.6, -3.0], [7.8, -4.0], [9.2, -6.2]]) },                                // a branch off it
];
window.MARBLE_CROPS = [      // [reference tile x, y, size] and the glyph point that matches it
  { ref: [600, 1176, 600], at: [4.7, -4.5], name: 'heavy river (where rivers meet)' },
  { ref: [600, 0, 600], at: [3.0, -6.2], name: 'middle of the web' },
  { ref: [0, 1176, 600], at: [2.4, -5.6], name: 'sparse edge' },
];
window.marbleCloseup = async (opts = {}) => {
  const k = opts.k || 300, w = opts.w || 0.5, t = window.typegen, m = t.font.metrics;
  sigilStyleTest({ style: 'marble', w, show: false, gestures: opts.gestures || MARBLE_NET });
  const adv = 10, gc = document.createElement('canvas'); gc.width = adv * k; gc.height = (m.ascent + m.descent) * k;
  const g = gc.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, gc.width, gc.height); g.translate(0, m.ascent * k); g.scale(k, k); g.fillStyle = '#000'; g.fill(t.gpath(69).p, 'nonzero');
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const crops = opts.crops || MARBLE_CROPS, T = 600, out = document.createElement('canvas'); out.width = 2 * T + 10; out.height = crops.length * (T + 10);
  const x = out.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, out.width, out.height);
  crops.forEach((c, row) => {
    const y0 = row * (T + 10);
    x.drawImage(img, c.ref[0], c.ref[1], c.ref[2], c.ref[2], 0, y0, T, T);
    const cx = c.at[0] * k, cy = (c.at[1] + m.ascent) * k;
    x.drawImage(gc, cx - T / 2, cy - T / 2, T, T, T + 10, y0, T, T);
    x.fillStyle = '#06c'; x.font = '18px sans-serif'; x.fillText('reference: ' + c.name, 8, y0 + 22); x.fillText('Marble, brush ' + w, T + 18, y0 + 22);
  });
  const name = opts.name || 'marble-closeup.png';
  await fetch('/save/' + name, { method: 'POST', body: out.toDataURL('image/png') });
  if (opts.whole) { const s = document.createElement('canvas'), f = 900 / gc.width; s.width = 900; s.height = gc.height * f; s.getContext('2d').drawImage(gc, 0, 0, s.width, s.height); await fetch('/save/marble-net.png', { method: 'POST', body: s.toDataURL('image/png') }); }
  return name;
};
// Each strand (BR.MARBLE_STRANDS) beside the 2x close-up of the reference it was read from:   await marbleStrands()
// Saves passes/renders/mstrand-a.png and mstrand-b.png (three rows each) and marble-net.png (the whole drawing).
window.marbleStrands = async (opts = {}) => {
  const t = window.typegen, m = t.font.metrics, BR = t.BR;
  sigilStyleTest({ style: 'marble', w: opts.w || 0.5, show: false, gestures: opts.gestures || MARBLE_NET });
  const sts = t.font.glyphs[69].strokes, marks = BR.marbleInk(sts.map(s => ({ pts: s.pts, w: s.w, seed: s.seed }))).marks || [];
  const k = 300, gc = document.createElement('canvas'); gc.width = 10 * k; gc.height = (m.ascent + m.descent) * k;
  const g = gc.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, gc.width, gc.height); g.translate(0, m.ascent * k); g.scale(k, k); g.fillStyle = '#000'; g.fill(t.gpath(69).p, 'nonzero');
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const rows = [['spur', [300, 1500]], ['hook', [880, 600]], ['fan', [380, 560]], ['drift', [0, 1250]], ['slit / beads (river)', [780, 1350], [4.7, -4.5]], ['slit / beads (river)', [600, 900], [3.4, -6.6]]];
  const T = 500, sheet = document.createElement('canvas'); sheet.width = 2 * T + 10; sheet.height = rows.length * (T + 10); const x = sheet.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, sheet.width, sheet.height);
  rows.forEach(([id, ref, at], r) => {
    const y0 = r * (T + 10); x.drawImage(img, ref[0], ref[1], 300, 300, 0, y0, T, T);
    const mk = at ? [id, at[0], at[1]] : marks.find(q => q[0] === id);
    if (mk) x.drawImage(gc, mk[1] * k - T / 2, (mk[2] + m.ascent) * k - T / 2, T, T, T + 10, y0, T, T);
    x.fillStyle = '#d00'; x.font = '20px sans-serif'; x.fillText('reference: ' + id, 8, y0 + 24); x.fillText('Marble: ' + id + (mk ? '' : ' (none placed)'), T + 18, y0 + 24);
  });
  const part = i => { const c = document.createElement('canvas'); c.width = sheet.width; c.height = 3 * (T + 10); c.getContext('2d').drawImage(sheet, 0, -i * 3 * (T + 10)); return c.toDataURL('image/png'); };
  await fetch('/save/mstrand-a.png', { method: 'POST', body: part(0) }); await fetch('/save/mstrand-b.png', { method: 'POST', body: part(1) });
  const s2 = document.createElement('canvas'), f2 = 900 / gc.width; s2.width = 900; s2.height = gc.height * f2; s2.getContext('2d').drawImage(gc, 0, 0, s2.width, s2.height);
  await fetch('/save/marble-net.png', { method: 'POST', body: s2.toDataURL('image/png') });
  const count = {}; for (const q of marks) count[q[0]] = (count[q[0]] || 0) + 1; return count;
};
// Every hole type (BR.MARBLE_HOLES) beside the spot of the reference it was read from:   await marbleHoles()
// Saves passes/renders/mhole-1.png, mhole-2.png, mhole-3.png (six types each). Reference crops: 120 px shown at 3x.
window.MARBLE_HOLE_REFS = { pinhole: [790, 1492], speckle: [850, 1100], bead: [1067, 572], grain: [805, 1050], tear: [1042, 1147], sliver: [845, 1475],
  split: [642, 1005], kidney: [367, 357], crescent: [1075, 805], wedge: [622, 222], satellite: [870, 1165], bud: [330, 447],
  twin: [1000, 247], stack: [170, 760], froth: [525, 175], scallop: [600, 990], chain: [825, 1075], cascade: [790, 1075] };
window.marbleHoles = async (opts = {}) => {
  const t = window.typegen, BR = t.BR;
  sigilStyleTest({ style: 'marble', w: opts.w || 0.5, show: false, gestures: opts.gestures || MARBLE_NET });
  const sts = t.font.glyphs[69].strokes, marks = BR.marbleInk(sts.map(s => ({ pts: s.pts, w: s.w, seed: s.seed }))).marks || [], gp = t.gpath(69).p;
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const ids = BR.MARBLE_HOLES.map(h => h.id), T = 360, k = opts.k || 720, count = {};
  for (const q of marks) if (q[0].startsWith('hole:')) count[q[0].slice(5)] = (count[q[0].slice(5)] || 0) + 1;
  for (let sh = 0; sh < Math.ceil(ids.length / 6); sh++) {
    const list = ids.slice(sh * 6, sh * 6 + 6), S = document.createElement('canvas'); S.width = 4 * T + 30; S.height = 3 * (T + 10); const x = S.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S.width, S.height);
    list.forEach((id, n) => {
      const X0 = (n % 2) * (2 * T + 20), Y0 = Math.floor(n / 2) * (T + 10), ref = MARBLE_HOLE_REFS[id];
      if (ref) x.drawImage(img, ref[0] - 60, ref[1] - 60, 120, 120, X0, Y0, T, T);
      const mk = marks.filter(q => q[0] === 'hole:' + id).sort((p, q) => (q[3] || 0) - (p[3] || 0))[opts.nth || 0];      // (the one in the deepest ink, or the nth deepest)
      if (mk) { const c = document.createElement('canvas'); c.width = T; c.height = T; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, T, T); g.translate(T / 2 - mk[1] * k, T / 2 - mk[2] * k); g.scale(k, k); g.fillStyle = '#000'; g.fill(gp, 'nonzero'); x.drawImage(c, X0 + T + 5, Y0); }
      x.fillStyle = '#d00'; x.font = '16px sans-serif'; x.fillText('ref: ' + id, X0 + 6, Y0 + 18); x.fillText(id + (mk ? ' (' + count[id] + ')' : ' - none placed'), X0 + T + 11, Y0 + 18);
      x.strokeStyle = '#f80'; x.strokeRect(X0 + T + 5 + T / 2 - 6, Y0 + T / 2 - 6, 12, 12);
    });
    await fetch('/save/mhole-' + (sh + 1) + '.png', { method: 'POST', body: S.toDataURL('image/png') });
  }
  return count;
};
// Fixed-seed measure of Marble's ink, no drawing through the app:   marbleMeasure({ tune })
//   ink: share of three 600 px crops (k 300) along one river that is ink - heavy river / middle / sparse (reference 16 / 12 / 5)
//   depth: how deep the ink is at the hole sites of a three-river drawing, in hairline widths: quartiles, 90%, max
//   holes: how many of each type; ms: how long the three-river web took
window.marbleMeasure = (opts = {}) => {
  const BR = window.typegen.BR, tune = opts.tune || {};
  const path = out => { const p = new Path2D(); for (const cc of out) { for (const q of cc) { if (q[0] === 'M') p.moveTo(q[1], q[2]); else if (q[0] === 'L') p.lineTo(q[1], q[2]); else if (q[0] === 'Q') p.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') p.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } p.closePath(); } return p; };
  const frac = (p, cx, cy) => { const W = 600, k = 300, c = document.createElement('canvas'); c.width = W; c.height = W; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, W); g.translate(W / 2 - cx * k, W / 2 - cy * k); g.scale(k, k); g.fillStyle = '#000'; g.fill(p, 'nonzero'); const d = g.getImageData(0, 0, W, W).data; let b = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) b++; return Math.round(b / 3600); };
  const one = BR.marbleInk([{ pts: sigilSweep([[1.5, -9.5], [5.0, -6.5], [3.5, -3.0], [6.5, 0.5], [8.5, 2.0]]).flat(), w: 0.5, seed: 651 }], { tune }), p1 = path(one);
  const t0 = performance.now(), net = BR.marbleInk(MARBLE_NET.map((g, i) => ({ pts: g.pts.flat(), w: 0.5, seed: 100 + i })), { tune }), ms = Math.round(performance.now() - t0);
  const hs = (net.marks || []).filter(m => m[0].startsWith('hole:')), dep = hs.map(m => m[3]).sort((a, b) => a - b), q = f => dep[Math.min(dep.length - 1, Math.floor(f * dep.length))];
  const holes = {}; for (const m of hs) holes[m[0].slice(5)] = (holes[m[0].slice(5)] || 0) + 1;
  return { ink: [frac(p1, 3.7, -3.4), frac(p1, 2.9, -3.2), frac(p1, 1.9, -3.0)].join('/'), depth: [q(0.25), q(0.5), q(0.75), q(0.9), dep[dep.length - 1]], holes, ms };
};
// Threads and tension points at 4x: reference spots beside crops of Marble's three-river drawing (fixed seeds):
//   await marbleThreads({ tune, name })   -> passes/renders/mthread-cmp.png
window.MARBLE_THREAD_REFS = [[40, 1290], [880, 230], [380, 1540], [100, 940], [1020, 820], [300, 620], [600, 380], [150, 1650], [230, 150]];
window.MARBLE_THREAD_SPOTS = [[2.3, -8.4], [7.6, -8.0], [1.7, -3.0], [8.3, -1.4], [6.9, -5.6], [3.0, -6.0], [5.6, -1.2], [2.6, -2.2], [7.9, -3.0]];
window.marbleThreads = async (opts = {}) => {
  const BR = window.typegen.BR, out = BR.marbleInk(MARBLE_NET.map((g, i) => ({ pts: g.pts.flat(), w: 0.5, seed: 100 + i })), { tune: opts.tune || {} });
  const p = new Path2D(); for (const cc of out) { for (const q of cc) { if (q[0] === 'M') p.moveTo(q[1], q[2]); else if (q[0] === 'L') p.lineTo(q[1], q[2]); else if (q[0] === 'Q') p.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') p.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } p.closePath(); }
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const T = 300, k = opts.k || 700, n = MARBLE_THREAD_SPOTS.length, S = document.createElement('canvas'); S.width = 6 * T + 20; S.height = Math.ceil(n / 3) * (T + 10); const x = S.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S.width, S.height);
  for (let i = 0; i < n; i++) {
    const X0 = (i % 3) * (2 * T + 10), Y0 = Math.floor(i / 3) * (T + 10), r = MARBLE_THREAD_REFS[i], m = MARBLE_THREAD_SPOTS[i];
    x.drawImage(img, r[0], r[1], 100, 100, X0, Y0, T, T);
    x.save(); x.beginPath(); x.rect(X0 + T, Y0, T, T); x.clip(); x.fillStyle = '#fff'; x.fillRect(X0 + T, Y0, T, T); x.translate(X0 + T + T / 2 - m[0] * k, Y0 + T / 2 - m[1] * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore();
  }
  await fetch('/save/' + (opts.name || 'mthread-cmp.png'), { method: 'POST', body: S.toDataURL('image/png') });
  return 'ok';
};
// Every thread kind (BR.MARBLE_THREADS), a few walls of each, at 4x:   await marbleThreadKinds()  -> mthread-kinds.png
window.marbleThreadKinds = async (opts = {}) => {
  const BR = window.typegen.BR, out = BR.marbleInk(MARBLE_NET.map((g, i) => ({ pts: g.pts.flat(), w: 0.5, seed: 100 + i })), { tune: opts.tune || {} });
  const p = new Path2D(); for (const cc of out) { for (const q of cc) { if (q[0] === 'M') p.moveTo(q[1], q[2]); else if (q[0] === 'L') p.lineTo(q[1], q[2]); else if (q[0] === 'Q') p.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') p.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } p.closePath(); }
  const ids = BR.MARBLE_THREADS.map(t => t.id), T = 240, k = opts.k || 600, S = document.createElement('canvas'); S.width = 5 * (2 * T + 10); S.height = 3 * (T + 26); const x = S.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S.width, S.height);
  ids.forEach((id, i) => {
    const ms = (out.marks || []).filter(m => m[0] === 'thread:' + id).slice(0, 2), X0 = (i % 5) * (2 * T + 10), Y0 = Math.floor(i / 5) * (T + 26);
    x.fillStyle = '#d00'; x.font = '15px sans-serif'; x.fillText(id + (ms.length ? '' : ' - none found'), X0 + 4, Y0 + 16);
    ms.forEach((m, n) => { x.save(); x.beginPath(); x.rect(X0 + n * T, Y0 + 22, T - 4, T); x.clip(); x.translate(X0 + n * T + T / 2 - m[1] * k, Y0 + 22 + T / 2 - m[2] * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore(); x.strokeStyle = '#f80'; x.strokeRect(X0 + n * T + T / 2 - 5, Y0 + 22 + T / 2 - 5, 10, 10); });
  });
  await fetch('/save/mthread-kinds.png', { method: 'POST', body: S.toDataURL('image/png') });
  return ids.map(id => id + ':' + (out.marks || []).filter(m => m[0] === 'thread:' + id).length).join(' ');
};
// Thread kinds against the reference at the same scale (cells the same size on both): the top row is the reference's
// threads (100 px of it per tile, about a third of a cell), then two walls of every kind (a third of a glyph unit, the
// same share of a cell).   await marbleThreadMatch()  -> passes/renders/mthread-match.png
window.marbleThreadMatch = async (opts = {}) => {
  const BR = window.typegen.BR, out = BR.marbleInk(MARBLE_NET.map((g, i) => ({ pts: g.pts.flat(), w: 0.5, seed: 100 + i })), { tune: opts.tune || {} });
  const p = new Path2D(); for (const cc of out) { for (const q of cc) { if (q[0] === 'M') p.moveTo(q[1], q[2]); else if (q[0] === 'L') p.lineTo(q[1], q[2]); else if (q[0] === 'Q') p.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') p.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } p.closePath(); }
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const ids = BR.MARBLE_THREADS.map(t => t.id), T = 200, k = T / 0.33, cols = 8, rowsK = Math.ceil(ids.length * 2 / cols);
  const S = document.createElement('canvas'); S.width = cols * (T + 6); S.height = (rowsK + 1) * (T + 22); const x = S.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, S.width, S.height);
  MARBLE_THREAD_REFS.slice(0, cols).forEach((r, i) => { x.drawImage(img, r[0], r[1], 100, 100, i * (T + 6), 20, T, T); });
  x.fillStyle = '#d00'; x.font = '14px sans-serif'; x.fillText('reference threads (same scale)', 4, 14);
  let n = 0;
  ids.forEach(id => (out.marks || []).filter(m => m[0] === 'thread:' + id).slice(0, 2).forEach(m => {
    const X0 = (n % cols) * (T + 6), Y0 = (Math.floor(n / cols) + 1) * (T + 22); n++;
    x.save(); x.beginPath(); x.rect(X0, Y0 + 20, T, T); x.clip(); x.translate(X0 + T / 2 - m[1] * k, Y0 + 20 + T / 2 - m[2] * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore();
    x.strokeStyle = '#ccc'; x.strokeRect(X0, Y0 + 20, T, T); x.fillStyle = '#d00'; x.fillText(id, X0 + 4, Y0 + 14);
  }));
  await fetch('/save/' + (opts.name || 'mthread-match.png'), { method: 'POST', body: S.toDataURL('image/png') });
  return n;
};
// Cell shapes beside the reference: two reference windows (500 px) beside two windows of the three-river drawing
// (cells the same size), and the whole drawing beside the whole reference.   await marbleCells({ tune, name })
window.marbleCells = async (opts = {}) => {
  const BR = window.typegen.BR, out = BR.marbleInk(MARBLE_NET.map((g, i) => ({ pts: g.pts.flat(), w: 0.5, seed: 100 + i })), { tune: opts.tune || {} });
  const p = new Path2D(); for (const cc of out) { for (const q of cc) { if (q[0] === 'M') p.moveTo(q[1], q[2]); else if (q[0] === 'L') p.lineTo(q[1], q[2]); else if (q[0] === 'Q') p.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') p.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } p.closePath(); }
  const img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = 'references/sigil/marble.webp'; });
  const S = document.createElement('canvas'); S.width = 1210; S.height = 1210; const x = S.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1210, 1210);
  x.drawImage(img, 150, 300, 500, 500, 0, 0, 600, 600); x.drawImage(img, 600, 450, 500, 500, 0, 610, 600, 600);
  const k = 600 / 1.65; [[4.7, -5.2], [6.3, -2.6]].forEach(([cx, cy], i) => { x.save(); x.beginPath(); x.rect(610, i * 610, 600, 600); x.clip(); x.translate(610 + 300 - cx * k, i * 610 + 300 - cy * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore(); });
  await fetch('/save/' + (opts.name || 'mcells-cmp.png'), { method: 'POST', body: S.toDataURL('image/png') });
  const A = document.createElement('canvas'); A.width = 1350; A.height = 900; const y = A.getContext('2d'); y.fillStyle = '#fff'; y.fillRect(0, 0, 1350, 900); y.drawImage(img, 0, 0, 1200, 1776, 0, 0, 608, 900);
  y.save(); y.translate(612, 0); y.scale(736 / 900 * 90, 736 / 900 * 90); y.translate(0, 10.5); y.fillStyle = '#000'; y.fill(p, 'nonzero'); y.restore();
  await fetch('/save/marble-vs-ref.png', { method: 'POST', body: A.toDataURL('image/png') });
  return 'ok';
};
