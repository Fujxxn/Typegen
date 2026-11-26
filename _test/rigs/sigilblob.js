// Rig: whole Cyber sigil drawings (Bramble, Snap, ...) as the user's REAL locked engine draws them (engines/locks.json,
// forks applied), through the app's glyph pipeline (engine-fast's any-size scaling and the ink-line pen included), to
// look for blotches: solid lumps of ink, curl tips filled black, beads stuck to them.
// Each row: one size; each column: one seed (the strokes' `seed`). The strokes are hand-like curls, hooks, S-bends and
// long arcs (opts.lines(seed) -> [[[x, y], ...], ...] in em units, y down, to give others).
// Needs the save server (launch config typegen-rib). Saves passes/renders/sigilblob-<name>.png.
//   await import('/_test/rigs/sigilblob.js?b=' + Date.now()); await sigilBlob('bramble-before', { sty: 'bramble', sizes: [0.3, 0.6, 1.2] })
window.sigilBlob = async (name, opts = {}) => {
  const T = window.typegen, f = T.font, S = opts.cell || 420, sizes = opts.sizes || [1.2], seeds = opts.seeds || [1, 2, 3, 4];
  const read = rel => { const x = new XMLHttpRequest(); x.open('GET', rel + '?b=' + Date.now(), false); x.send(); return x.responseText; };
  try { Locks.setDisk(null); } catch (e) { /* older page */ }
  if (!window.__sigilBlobLocked) {
    let applied = {}; try { applied = JSON.parse(read('/engines/forks-applied.json')); } catch (e) { applied = {}; }
    f.brushes = T.BR.defaultBrushes();
    f.forksApplied = Locks.cleanApplied(applied);
    f.locks = Locks.cleanLocks(JSON.parse(read('/engines/locks.json')), f.forksApplied);
    f.unlocked = Locks.cleanUnlocked(Locks.allKeys(f.brushes).filter(k => !f.locks[k]));
    await Locks.preload(f);
    window.__sigilBlobLocked = true;
  }
  if (T.setMode) T.setMode('font');
  const brush = opts.brush || 'cybersigil', sty = opts.sty || 'bramble', styStr = opts.styStr || (sty + '|auto|0.6');
  const lk = f.locks[brush + '|' + sty] || f.locks[brush] || {};
  // hand-like strokes in a 16 x 16 em box: a hook curling in, an S, a long arc, a spiral end, a short tick (scaled by `k`)
  const arc = (cx, cy, r0, r1, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = a0 + (a1 - a0) * t, r = r0 + (r1 - r0) * t; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
  const lines = opts.lines || (seed => {
    const j = (seed * 0.37) % 1;
    return [
      arc(4, 4, 3.2, 0.9, Math.PI * (0.9 + 0.1 * j), Math.PI * (2.6 + 0.2 * j)),                   // hook curling in
      Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [1 + 14 * t, 9 + 1.6 * Math.sin(t * Math.PI * 2 + j)]; }),    // a long S along the bottom
      arc(12, 4.5, 3.4, 1.2, Math.PI * (1.1 - 0.1 * j), Math.PI * (2.9)),                          // a curl on the right
      arc(8.5, 15, 7, 7, Math.PI * 1.15, Math.PI * 1.55),                                           // a long gentle arc
      arc(8, 6.5, 1.6, 0.6, Math.PI * 0.2, Math.PI * 1.8, 24),                                      // a small C
    ];
  });
  const c = document.createElement('canvas'); c.width = S * seeds.length; c.height = S * sizes.length; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  const base = 0xE000 + Math.floor(Math.random() * 0x1400); let slot = 0;
  const out = { engine: lk.engine || 'live', key: brush + '|' + sty, cells: [] };
  sizes.forEach((w, row) => seeds.forEach((seed, col) => {
    const k = opts.scale ? opts.scale(w) : 1;      // (strokes drawn bigger with the size, as a hand does)
    const strokes = lines(seed).map((P, i) => ({ pts: P.flat().map(v => v * k), w, seed: seed * 10 + i, brush, sty: styStr }));
    const cp = base + slot++; f.glyphs[cp] = { adv: 20, cells: new Set(), paths: [], strokes };
    const t0 = performance.now(), path = T.gpath(cp).p, ms = performance.now() - t0;
    const kk = S / (17 * k);
    x.save(); x.beginPath(); x.rect(col * S, row * S, S, S); x.clip(); x.translate(col * S + 0.5 * kk * k, row * S + 0.5 * kk * k); x.scale(kk, kk); x.fillStyle = '#111'; x.fill(path, 'nonzero');
    if (opts.guide) { x.strokeStyle = 'rgba(255,0,0,0.5)'; x.lineWidth = 1 / kk; for (const st of strokes) { x.beginPath(); for (let i = 0; i < st.pts.length; i += 2) i ? x.lineTo(st.pts[i], st.pts[i + 1]) : x.moveTo(st.pts[i], st.pts[i + 1]); x.stroke(); } }
    if (opts.mark) {      // the solid parts (drops, beads, shade) the engine made, outlined in red with their motif's name
      const E = Locks.engineFor(lk.engine, lk.data) || T.BR, s = window.TGEngineFast ? TGEngineFast.factorOf(strokes, f.brushes) : 1;
      const sub = strokes.map(st => ({ ...st, w: st.w * s, pts: st.pts.map(v => v * s) })), L = E.linkStrokes(sub), R = E.sigilRoles(sub, L);
      x.strokeStyle = 'rgba(230,0,0,0.9)'; x.lineWidth = 1.5 / kk; x.fillStyle = '#e00'; x.font = (11 / kk) + 'px sans-serif';
      sub.forEach((st, i) => {
        const r = E.sigilShape(st, L[i], { others: sub.filter((_, j) => j !== i), avoid: [], ...(R[i] || {}) });
        for (const p of (r && r.parts) || []) if (['drop', 'shade', 'bead'].includes(p.role)) {
          x.beginPath(); p.poly.forEach((q, n) => n ? x.lineTo(q[0] / s, q[1] / s) : x.moveTo(q[0] / s, q[1] / s)); x.closePath(); x.stroke();
          if (p.role !== 'bead') x.fillText((p.motif || '?') + ':' + p.role, p.poly[0][0] / s, p.poly[0][1] / s);
        }
      });
    }
    x.restore();
    x.fillStyle = '#06c'; x.font = '13px sans-serif'; x.fillText(sty + ' size ' + w + ' seed ' + seed + ' (' + Math.round(ms) + ' ms)', col * S + 5, row * S + 15);
    x.strokeStyle = '#ccc'; x.strokeRect(col * S, row * S, S, S);
    out.cells.push({ w, seed, ms: Math.round(ms) });
  }));
  if (opts.save !== false) await fetch('/save/sigilblob-' + name + '.png', { method: 'POST', body: c.toDataURL('image/png') });
  return out;
};
