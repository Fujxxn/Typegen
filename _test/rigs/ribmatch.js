// Rig for matching the Ribcage loop modes to the loop reference: draws the user's REAL locked brush (engines/locks.json,
// forks applied - so a fork being edited is what gets drawn) along the reference's own centre line
// (training-data/ribseeds/spine-centre-0.json) in the reference's frame, and saves it for _test/measure/rib_profile.py.
// Needs the save server (launch config typegen-rib). Read-only for engines/ (the watcher's disk mirror is switched off).
//   await import('/_test/rigs/ribmatch.js?b=' + Date.now()); await ribMatch({ sty: 'mixed', name: 'm1.png', seeds: [101, 7] })
// Then: python _test/measure/rib_profile.py passes/renders/m1-101.png passes/renders/m1-7.png --tag m1
// opts: sty, name, seeds, piece ('centre' = the reference stretch, 'loop' = the whole loop as one stroke, or [[pts, w], ...])
window.ribMatch = async (opts = {}) => {
  await import('/_test/rigs/ribcage.js?b=' + Date.now());
  const T = window.typegen, f = T.font, S = 60, [FW, FH] = [736, 981], cp = 0xE0F2;
  const read = rel => { const x = new XMLHttpRequest(); x.open('GET', rel + '?b=' + Date.now(), false); x.send(); return x.responseText; };
  try { Locks.setDisk(null); } catch (e) { /* older page */ }
  if (!window.__ribMatchLocked) {
    let applied = {};
    try { applied = JSON.parse(read('engines/forks-applied.json')); } catch (e) { applied = {}; }
    f.brushes = T.BR.defaultBrushes();
    f.forksApplied = Locks.cleanApplied(applied);
    f.locks = Locks.cleanLocks(JSON.parse(read('engines/locks.json')), f.forksApplied);
    f.unlocked = Locks.cleanUnlocked(Locks.allKeys(f.brushes).filter(k => !f.locks[k]));
    await Locks.preload(f);
    window.__ribMatchLocked = true;
  }
  const c = JSON.parse(read('/training-data/ribseeds/spine-centre-0.json'));
  const piece = !opts.piece || opts.piece === 'centre' ? [[c.pts, c.w]] : typeof opts.piece === 'string' ? window.RIB_PIECES[opts.piece] : opts.piece;
  const dense = !opts.piece || opts.piece === 'centre';
  if (T.setMode) T.setMode('font');
  const asc = f.metrics.ascent, sty = opts.sty || 'mixed', out = { engine: (f.locks['ribcage|' + sty] || {}).engine || 'live' };
  for (const seed of opts.seeds || [101]) {
    f.glyphs[cp] = { adv: FW / S, cells: new Set(), paths: [], strokes: piece.map(([pts, w], i) => {
      let flat = [];
      if (dense) pts.forEach(q => flat.push(q[0] / S, q[1] / S - asc));
      else {
        const P = k => pts[Math.max(0, Math.min(pts.length - 1, k))];
        for (let k = 0; k < pts.length - 1; k++) {
          const p0 = P(k - 1), p1 = P(k), p2 = P(k + 1), p3 = P(k + 2), m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 8));
          for (let j = k ? 1 : 0; j <= m; j++) {
            const u = j / m, u2 = u * u, u3 = u2 * u, cr = (a, b, c2, e) => 0.5 * (2 * b + (-a + c2) * u + (2 * a - 5 * b + 4 * c2 - e) * u2 + (-a + 3 * b - 3 * c2 + e) * u3);
            flat.push(cr(p0[0], p1[0], p2[0], p3[0]) / S, cr(p0[1], p1[1], p2[1], p3[1]) / S - asc);
          }
        }
      }
      return { w: w / S, pts: flat, pr: flat.filter((_, k) => k % 2 === 0).map(() => 1), s: 1, brush: 'ribcage', seed: seed + i * 37, sty };
    }) };
    T.selectGlyph(cp);
    const t0 = performance.now(); T.refresh(); const gp = T.gpath(cp), ms = Math.round(performance.now() - t0);
    const bc = document.createElement('canvas'); bc.width = FW; bc.height = FH;
    const bx = bc.getContext('2d'); bx.fillStyle = '#fff'; bx.fillRect(0, 0, FW, FH);
    bx.translate(0, asc * S); bx.scale(S, S); bx.fillStyle = '#111'; bx.fill(gp.p, 'nonzero');
    const name = (opts.name || 'ribmatch.png').replace(/\.png$/, '') + '-' + seed + '.png';
    out[seed] = { ms, saved: await (await fetch('/save/' + name, { method: 'POST', body: bc.toDataURL('image/png') })).text() };
  }
  delete f.glyphs[cp]; T.refresh();
  return out;
};
