// Rig: close-ups of single Spire / Bramble structures as the user's REAL locked engine draws them (engines/locks.json,
// forks applied, so a fork being edited is what gets drawn), through the app's glyph pipeline (ink-line pen included).
// Each row: one structure, `per` seeds, each a square cropped round that structure, and the whole stroke beside it.
// Needs the save server (launch config typegen-rib). Saves passes/renders/sigilfix-<name>.png.
//   await import('/_test/rigs/sigilfix.js?b=' + Date.now()); await sigilFix('before', { sty: 'spire', ids: ['knot', 'cradle'], w: 1.2 })
window.sigilFix = async (name, opts = {}) => {
  const T = window.typegen, f = T.font, S = 260, n = opts.per || 4, w = opts.w || 1.2, sty = opts.sty || 'spire';
  const read = rel => { const x = new XMLHttpRequest(); x.open('GET', rel + '?b=' + Date.now(), false); x.send(); return x.responseText; };
  try { Locks.setDisk(null); } catch (e) { /* older page */ }
  if (!window.__sigilFixLocked) {
    let applied = {}; try { applied = JSON.parse(read('/engines/forks-applied.json')); } catch (e) { applied = {}; }
    f.brushes = T.BR.defaultBrushes();
    f.forksApplied = Locks.cleanApplied(applied);
    f.locks = Locks.cleanLocks(JSON.parse(read('/engines/locks.json')), f.forksApplied);
    f.unlocked = Locks.cleanUnlocked(Locks.allKeys(f.brushes).filter(k => !f.locks[k]));
    await Locks.preload(f);
    window.__sigilFixLocked = true;
  }
  if (T.setMode) T.setMode('font');
  const lk = f.locks['cybersigil|' + sty] || {}, E = Locks.engineFor(lk.engine, lk.data) || T.BR;
  const ids = opts.ids || [];
  const c = document.createElement('canvas'); c.width = S * (n + 1); c.height = S * ids.length; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  const base = 0xE000 + Math.floor(Math.random() * 0x1400); let slot = 0;
  // the stroke: a gentle bend (or opts.line(seed) -> [[x, y], ...]), in em units, y down
  const line = seed => opts.line ? opts.line(seed) : Array.from({ length: 41 }, (_, i) => { const a = [0, 0.45, -0.35, 0.9][seed % 4]; return [i * 14 / 40 * Math.cos(a), -6 + i * 14 / 40 * Math.sin(a) + Math.sin(i / 9) * 0.6]; });
  const out = { engine: lk.engine || 'live', rows: {} };
  ids.forEach((id, row) => {
    let found = 0; out.rows[id] = [];
    for (let seed = opts.seed0 || 1; seed <= 900 && found < n; seed++) {
      const P = line(seed), st = { pts: P.flat(), w, seed, brush: 'cybersigil', sty: sty + '|auto|0.6' };
      const L = E.linkStrokes([st]), R = E.sigilRoles([st], L), r = E.sigilShape(st, L[0], { others: [], avoid: [], ...(R[0] || {}) });      // (as drawGlyph calls it)
      const mine = (r && r.parts || []).filter(p => p.motif === id);
      if (!mine.length) continue;
      let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
      for (const p of mine) for (const q of p.poly) { bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); by0 = Math.min(by0, q[1]); by1 = Math.max(by1, q[1]); }
      const half = Math.max(bx1 - bx0, by1 - by0) / 2 * 1.35 + 0.3, cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, k = S / (2 * half);
      const cp = base + slot++; f.glyphs[cp] = { adv: 20, cells: new Set(), paths: [], strokes: [st] };
      const path = T.gpath(cp).p, ox = S * (1 + found);
      x.save(); x.beginPath(); x.rect(ox, row * S, S, S); x.clip(); x.translate(ox + S / 2 - cx * k, row * S + S / 2 - cy * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(path, 'nonzero');
      if (opts.guide) { x.strokeStyle = 'rgba(255,0,0,0.5)'; x.lineWidth = 1 / k; x.beginPath(); P.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke(); }
      if (opts.overlay) { x.strokeStyle = 'rgba(230,0,0,0.8)'; x.lineWidth = 1 / k; for (const p of mine) { x.beginPath(); p.poly.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); x.stroke(); } }
      x.restore();
      if (found === 0) {      // the whole stroke, first seed
        let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9; for (const q of P) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); }
        const hh = Math.max(a1 - a0, b1 - b0) / 2 + 4, kk = S / (2 * hh);
        x.save(); x.beginPath(); x.rect(0, row * S, S, S); x.clip(); x.translate(S / 2 - (a0 + a1) / 2 * kk, row * S + S / 2 - (b0 + b1) / 2 * kk); x.scale(kk, kk); x.fillStyle = '#000'; x.fill(path, 'nonzero');
        x.strokeStyle = '#e00'; x.lineWidth = 2 / kk; x.strokeRect(cx - half, cy - half, 2 * half, 2 * half); x.restore();
      }
      x.fillStyle = '#06c'; x.font = '13px sans-serif'; x.fillText(id + ' seed ' + seed, ox + 5, row * S + 15);
      out.rows[id].push(seed); found++;
    }
    x.strokeStyle = '#ccc'; for (let k2 = 0; k2 <= n; k2++) x.strokeRect(S * k2, row * S, S, S);
  });
  await fetch('/save/sigilfix-' + name + '.png', { method: 'POST', body: c.toDataURL('image/png') });
  return out;
};
