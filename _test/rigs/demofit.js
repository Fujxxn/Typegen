// Test rig: how closely does each stroke kind reproduce the reference stroke it is demonstrated on?
// Target = that stroke's own ink in the reference (discs of the measured half-width along its measured centre line).
window.demoFit = async () => {
  if (!window.REF2) { const t = await (await fetch('_test/rigs/measured.js')).text(); window.REF2 = new Function(t + '; return REF2;')(); }
  const BR = typegen.BR, T = BR.TUNE, CELL = 96, brush = BR.defaultBrushes().find(b => b.id === 'cybersigil');
  const raster = (box, paint) => { const c = document.createElement('canvas'); c.width = box[2] - box[0]; c.height = box[3] - box[1]; const g = c.getContext('2d', { willReadFrequently: true }); g.translate(-box[0], -box[1]); paint(g); const d = g.getImageData(0, 0, c.width, c.height).data, o = new Uint8Array(c.width * c.height); for (let i = 0; i < o.length; i++) o[i] = d[i * 4 + 3] > 127 ? 1 : 0; return o; };
  const iou = (a, b) => { let x = 0, y = 0; for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) x++; if (a[i] || b[i]) y++; } return +(100 * x / y).toFixed(1); };
  const path = contours => { const p = new Path2D(); for (const c of contours) { for (const s of c) { if (s[0] === 'M') p.moveTo(s[1], s[2]); else if (s[0] === 'L') p.lineTo(s[1], s[2]); else if (s[0] === 'Q') p.quadraticCurveTo(s[1], s[2], s[3], s[4]); else p.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6]); } p.closePath(); } return p; };
  const fit = (idx, kind, join, ws, variants, rev) => {
    const s = REF2.strokes[idx]; let pts = s.pts, r = s.r;
    if (rev) { pts = pts.slice().reverse(); r = r.slice().reverse(); }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), box = [Math.min(...xs) - 60, Math.min(...ys) - 60, Math.max(...xs) + 60, Math.max(...ys) + 60].map(Math.round);
    const target = raster(box, g => { g.fillStyle = '#000'; for (let i = 0; i < pts.length; i++) { const steps = i ? Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])) : 1; for (let j = 1; j <= steps; j++) { const f = i ? j / steps : 1, a = i ? pts[i - 1] : pts[i], ra = i ? r[i - 1] : r[i]; g.beginPath(); g.arc(a[0] + (pts[i][0] - a[0]) * f, a[1] + (pts[i][1] - a[1]) * f, Math.max(0.5, ra + (r[i] - ra) * f), 0, 7); g.fill(); } } });
    let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const flat = pts.flatMap(p => [p[0] / CELL, p[1] / CELL]);
    let best = null;
    for (const v of variants) {
      const keep = { ...T }; Object.assign(T, v.tune || {});
      const n4 = brush.nodes.find(n => n.id === 'n4'), keepP = { ...n4.params }; Object.assign(n4.params, v.flow || {});
      for (const w of ws) {
        const st = { w, pts: flat, s: 1, seed: 1, kind, thread: kind === 'thread' ? 1 : 0 };
        const link = { join, host: [join[0] ? 0.5 : 0, join[1] ? 0.5 : 0], ...(v.load ? { frac: [0, 1], load: [join[0] ? L / CELL : 0, join[1] ? L / CELL : 0] } : {}) };
        const c = BR.evalBrush(brush, st, link.join, link.host, link).contours;
        const mine = raster(box, g => { g.scale(CELL, CELL); g.fillStyle = '#000'; g.fill(path(c), 'nonzero'); });
        const score = iou(mine, target);
        if (!best || score > best.iou) best = { iou: score, w, variant: v.name };
        (best.all = best.all || {})[v.name] = Math.max(best.all[v.name] || 0, score);
      }
      Object.assign(T, keep); n4.params = keepP;
    }
    return best;
  };
  const range = (a, b, step) => { const o = []; for (let v = a; v <= b + 1e-9; v += step) o.push(+v.toFixed(3)); return o; };
  const bladeV = [{ name: 'load r8 c.8', load: 1 }, { name: 'r6 c.8', load: 1, flow: { reach: 6 } }, { name: 'r10 c.8', load: 1, flow: { reach: 10 } }, { name: 'r12 c.8', load: 1, flow: { reach: 12 } }, { name: 'r8 c.6', load: 1, flow: { curve: 0.6 } }, { name: 'r8 c1', load: 1, flow: { curve: 1 } }, { name: 'r10 c.6', load: 1, flow: { reach: 10, curve: 0.6 } }, { name: 'r12 c.6', load: 1, flow: { reach: 12, curve: 0.6 } }];
  const threadV = [{ name: 'bead 2.2' }, { name: 'bead 1', tune: { threadBead: 1 } }, { name: 'bead .4', tune: { threadBead: 0.4 } }, { name: 'bead 0', tune: { threadBead: 0 } }];
  if (window.DEMOFIT2) return {
    blade28: fit(28, '', [true, false], range(0.26, 0.62, 0.04), bladeV), blade26: fit(26, '', [true, false], range(0.2, 0.6, 0.04), bladeV), blade0: fit(0, '', [true, false], range(0.2, 0.6, 0.04), bladeV, true), blade1: fit(1, '', [true, false], range(0.2, 0.6, 0.04), bladeV, true),
    thread31: fit(31, 'thread', [true, true], range(0.015, 0.06, 0.005), threadV),
    spindle2: fit(2, 'spindle', [false, false], range(0.14, 0.4, 0.03), [{ name: 'spindle' }]), spindle8: fit(8, 'spindle', [false, false], range(0.14, 0.4, 0.03), [{ name: 'spindle' }]),
  };
  return {
    blade28: fit(28, '', [true, false], range(0.3, 0.62, 0.04), [{ name: 'load', load: 1 }]),
    blade26: fit(26, '', [true, false], range(0.24, 0.6, 0.04), [{ name: 'load', load: 1 }]),
    blade0: fit(0, '', [true, false], range(0.24, 0.6, 0.04), [{ name: 'load', load: 1 }], true),
    thread31: fit(31, 'thread', [true, true], range(0.015, 0.06, 0.005), [{ name: 'thread' }]),
    spindle2: fit(2, 'spindle', [false, false], range(0.26, 0.6, 0.04), [{ name: 'spindle' }]),
    spindle8: fit(8, 'spindle', [false, false], range(0.26, 0.6, 0.04), [{ name: 'spindle' }]),
    body20: fit(20, 'body', [true, true], range(0.2, 0.5, 0.03), [{ name: 'flat 1.2' }, { name: 'flat 1.0', tune: { bodyFlat: 1 } }, { name: 'measured', tune: { bodyMeasured: 1 } }]),
    body18: fit(18, 'body', [true, true], range(0.2, 0.5, 0.03), [{ name: 'flat 1.2' }, { name: 'flat 1.0', tune: { bodyFlat: 1 } }, { name: 'measured', tune: { bodyMeasured: 1 } }]),
    thorn27: fit(27, 'thorn', [true, false], range(0.2, 0.6, 0.04), [{ name: 'curve .85' }, { name: 'curve .6', tune: { thornCurve: 0.6 } }, { name: 'curve 1.2', tune: { thornCurve: 1.2 } }, { name: 'measured', tune: { thornMeasured: 1 } }], true),
    thorn23: fit(23, 'thorn', [true, false], range(0.2, 0.6, 0.04), [{ name: 'curve .85' }, { name: 'curve .6', tune: { thornCurve: 0.6 } }, { name: 'curve 1.2', tune: { thornCurve: 1.2 } }, { name: 'measured', tune: { thornMeasured: 1 } }], true),
    thorn11: fit(11, 'thorn', [true, false], range(0.2, 0.6, 0.04), [{ name: 'curve .85' }, { name: 'curve .6', tune: { thornCurve: 0.6 } }, { name: 'curve 1.2', tune: { thornCurve: 1.2 } }, { name: 'measured', tune: { thornMeasured: 1 } }], true),
  };
};
