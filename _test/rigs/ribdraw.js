// Rig for how smoothly a Ribcage stroke draws: a stroke grown a little at a time, each step built the way the app
// builds the glyph while the pen moves (quick), then once more as the pen lifts; reports the per-move times.
// Needs the rig page opened with ?regress=1 (the lock mirror stays off) and the user's real locks applied first, e.g.
//   await import('/_test/rigs/ribmatch.js'); await ribMatch({ sty: 'spines', seeds: [101] });
//   await import('/_test/rigs/ribdraw.js?b=' + Date.now()); await ribDraw({ steps: 120 })
// opts: sty ('spines'), steps (moves), w (stroke width, reference px), cross (true: the drawn stroke crosses one already
// in the letter), save (a name: the finished glyph and the last
// quick move are saved as <name>-quick.png / <name>-final.png in passes/renders/ through the save server)
window.ribDraw = async (opts = {}) => {
  const T = window.typegen, f = T.font, S = 60, asc = f.metrics.ascent, cp = 0xE0F3, steps = opts.steps || 120, sty = opts.sty || 'spines';
  const path = [];
  for (let i = 0; i <= 600; i++) { const t = i / 600; path.push(110 + 520 * t, 480 + 240 * Math.sin(t * 7) - 220 * t); }
  const st = { w: (opts.w || 110) / S, pts: [], pr: [], s: 1, brush: 'ribcage', seed: 7, sty };
  // opts.cross: a finished stroke already in the letter, which the drawn one crosses (the weave path)
  const other = { w: (opts.w || 110) / S, pts: [], pr: [], s: 1, brush: 'ribcage', seed: 3, sty };
  for (let i = 0; i <= 60; i++) { const t = i / 60; other.pts.push((380 + 40 * t) / S, (120 + 700 * t) / S - asc); other.pr.push(1); }
  const g = f.glyphs[cp] = { adv: 736 / S, cells: new Set(), paths: [], strokes: opts.cross ? [other, st] : [st] };
  const grow = n => { st.pts = []; st.pr = []; for (let i = 0; i <= n; i++) { st.pts.push(path[2 * i] / S, path[2 * i + 1] / S - asc); st.pr.push(1); } };
  const save = async (name, ink) => {
    const c = document.createElement('canvas'); c.width = 736; c.height = 981;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 736, 981); x.translate(0, asc * S); x.scale(S, S);
    const p = new Path2D();
    for (const ct of ink) { for (const sg of ct) { if (sg[0] === 'M') p.moveTo(sg[1], sg[2]); else if (sg[0] === 'L') p.lineTo(sg[1], sg[2]); else if (sg[0] === 'Q') p.quadraticCurveTo(sg[1], sg[2], sg[3], sg[4]); else if (sg[0] === 'C') p.bezierCurveTo(sg[1], sg[2], sg[3], sg[4], sg[5], sg[6]); } p.closePath(); }
    x.fillStyle = '#111'; x.fill(p, 'nonzero');
    return (await fetch('/save/' + name, { method: 'POST', body: c.toDataURL('image/png') })).text();
  };
  const times = [];
  let last = null;
  for (let k = 2; k <= steps; k++) {
    grow(Math.round(k / steps * 600));
    const t0 = performance.now(); last = T.buildContours(g, { quick: true }); times.push(performance.now() - t0);
    await new Promise(r => setTimeout(r, 0));
  }
  const t1 = performance.now(), fin = T.buildContours(g, { quick: false }), final = performance.now() - t1;
  const t2 = performance.now(); T.buildContours(g, { quick: false }); const again = performance.now() - t2;
  if (opts.save) { await save(opts.save + '-quick.png', last); await save(opts.save + '-final.png', fin); }
  delete f.glyphs[cp];
  const srt = times.slice().sort((a, b) => a - b), q = p => Math.round(srt[Math.min(srt.length - 1, Math.floor(srt.length * p))]);
  return { engine: (f.locks['ribcage|' + sty] || {}).engine || 'live', moves: times.length, median: q(0.5), p90: q(0.9), max: q(1), lastTen: Math.round(times.slice(-10).reduce((a, b) => a + b, 0) / 10), final: Math.round(final), again: Math.round(again) };
};
