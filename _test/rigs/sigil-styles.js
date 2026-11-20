// Test rig for the Cyber sigil styles: draws a few plain gestures into glyph E with mouse-like pointer events, in the
// style asked for, and shows the finished glyph enlarged. Load this file into the app served from localhost, then:
//   sigilStyleTest({ style: 'thorn', variant: 'hook', w: 0.5, amount: 0.6 })     one style
//   sigilStyleTest({ style: 'web', gestures: [[[x, y], ...], ...] })             your own gestures (glyph units, y down)
//   sigilStyleTest({ style: 'scroll', keep: true })                              add to what is there
//   sigilStyleSheet()                                                            all nine variations, thin and thick
// A gesture may be [points] or { pts, style, variant, w, kind } to mix styles in one drawing.
window.sigilShow = (k = 60, adv = 12, cp = 69) => {
  const t = window.typegen, m = t.font.metrics; document.getElementById('tov')?.remove();
  const c = document.createElement('canvas'); c.id = 'tov'; c.width = adv * k; c.height = (m.ascent + m.descent) * k;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;height:100vh';
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(0, m.ascent * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(t.gpath(cp).p, 'nonzero');
  document.body.appendChild(c);
  return c;
};
// a smooth line through a few points
window.sigilSweep = (pts, n = 14) => {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let k = 0; k < n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u;
      out.push([0, 1].map(a => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * u + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * u3)));
    }
  }
  out.push(pts.at(-1));
  return out;
};
window.SIGIL_GESTURES = [
  sigilSweep([[2.2, -9.6], [5.6, -7.6], [3.6, -4.2], [6.6, -1.6], [5.2, 2.2]]),       // the carrier: a long S
  sigilSweep([[4.9, -6.4], [6.9, -6.6], [8.6, -8.3]]),                                // a blade leaving it
  sigilSweep([[4.6, -3.0], [2.6, -2.4], [1.2, -0.6]]),                                // a second blade, the other way
  sigilSweep([[6.9, -5.2], [5.1, -3.4], [7.6, -0.9], [7.0, 1.6]]),                    // a stroke running alongside
  sigilSweep([[3.9, -4.6], [2.0, -5.6], [1.0, -7.6]]),                                // three strokes meet near (3.8, -4.4)
];
window.sigilStyleTest = (opts = {}) => {
  const t = window.typegen, cv = document.querySelector('#cv'), cp = opts.cp || 69; cv.setPointerCapture = () => {};
  if (!opts.keep) t.font.glyphs[cp] = { adv: opts.adv || 10, cells: new Set(), paths: [], strokes: [] };
  t.selectGlyph(cp);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[cp];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:' + (opts.brush || 'cybersigil'); t.ui.kind = ''; t.ui.latch = '';
  const set = o => {
    t.ui.brushW = o.w || opts.w || 0.5;
    t.ui.sigilStyle = o.style || opts.style || 'blade';
    const v = o.variant || opts.variant; if (v && t.ui.sigilVar[t.ui.sigilStyle] !== undefined) t.ui.sigilVar[t.ui.sigilStyle] = v;
    t.ui.sigilGrow = o.amount ?? opts.amount ?? 0.6;
    t.ui.kind = t.ui.latch = o.kind || opts.kind || '';      // a stroke kind, e.g. 'spindle' (pointed at both ends)
  };
  const shake = opts.shake ?? 0.03, times = [];
  for (const gs of opts.gestures || SIGIL_GESTURES) {
    const o = Array.isArray(gs) ? { pts: gs } : gs; set(o);
    const s = o.pts.map(p => [ox + p[0] * zoom, oy + p[1] * zoom]), t0 = performance.now();
    pe('pointerdown', s[0][0], s[0][1]);
    let c = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 1; j <= n; j++) { c++; pe('pointermove', a[0] + (b[0] - a[0]) * j / n + Math.sin(c * 0.21) * shake * zoom, a[1] + (b[1] - a[1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    }
    const e = s.at(-1); for (let k = 0; k < 20; k++) pe('pointermove', e[0], e[1]); pe('pointerup', e[0], e[1]);
    times.push(Math.round((performance.now() - t0) / (c + 21) * 10) / 10);
  }
  if (opts.show !== false) sigilShow(opts.k || 60, opts.adv || 10, cp);
  return { strokes: g().strokes.length, sty: g().strokes.map(st => st.sty || (st.pc ? 'precise' : '')), msPerMove: times };
};
// every variation, thin and thick, on one sheet
window.sigilStyleSheet = (opts = {}) => {
  const t = window.typegen, m = t.font.metrics, k = opts.k || 26, adv = 10, list = [['thorn', 'spike'], ['thorn', 'hook'], ['thorn', 'cross'], ['scroll', 'hook'], ['scroll', 'spiral'], ['scroll', 'pair'], ['web', 'lobes'], ['web', 'cells'], ['web', 'membrane']];
  const sizes = opts.sizes || [0.3, 1.2], cw = adv * k, ch = (m.ascent + m.descent) * k;
  const sheet = document.createElement('canvas'); sheet.width = cw * list.length; sheet.height = (ch + 16) * sizes.length;
  const x = sheet.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, sheet.width, sheet.height);
  sizes.forEach((w, row) => list.forEach(([style, variant], col) => {
    sigilStyleTest({ style, variant, w, show: false, gestures: opts.gestures });
    x.save(); x.translate(col * cw, row * (ch + 16) + 16 + m.ascent * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(t.gpath(69).p, 'nonzero'); x.restore();
    x.fillStyle = '#06c'; x.font = '12px sans-serif'; x.fillText(style + ' / ' + variant + '  w ' + w, col * cw + 6, row * (ch + 16) + 12);
  }));
  document.getElementById('tov')?.remove();
  sheet.id = 'tov'; sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw';
  document.body.appendChild(sheet);
  return sheet;
};
// Gestures that follow each reference's carrier lines (not its ornament), and a sheet that puts every reference above
// what the brush makes of those gestures:   await sigilCompare()
window.sigilArc = (cx, cy, r, a0, a1, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
window.SIGIL_REF_GESTURES = {
  ring: [{ pts: sigilArc(5, -4, 2.5, -250, 70), style: 'web', variant: 'cells', w: 0.22 }, { pts: sigilArc(5, -4, 3.4, -250, 70), style: 'blade', w: 0.2 }],
  crescent: [{ pts: sigilSweep([[6.4, -10.2], [4.6, -8.6], [4.0, -6.2], [4.9, -3.6], [7.2, -1.6], [9.2, -0.9]]), style: 'thorn', variant: 'spike', w: 1.1 }],      // one stroke: the spine
  vine: [{ pts: sigilSweep([[4.5, -10], [6.5, -7.5], [3.8, -4.5], [5.8, -1.5], [4.6, 2.5]]), style: 'scroll', variant: 'hook', w: 0.3 }, { pts: sigilSweep([[5.9, -7.6], [7.8, -7], [8.6, -8.6]]), style: 'scroll', variant: 'pair', w: 0.25 }, { pts: sigilSweep([[4.0, -4.9], [2.2, -5.2], [1.4, -7]]), style: 'scroll', variant: 'hook', w: 0.25 }, { pts: sigilSweep([[5.5, -1.9], [7.4, -2.6], [8.4, -1.2]]), style: 'scroll', variant: 'spiral', w: 0.25 }, { pts: sigilSweep([[4.2, -3.6], [2.4, -2.2], [2.6, 0.2]]), style: 'scroll', variant: 'pair', w: 0.25 }],
  sword: [{ pts: [[3.2, -10.2], [3.3, 2.6]], style: 'thorn', variant: 'hook', w: 0.55 }, { pts: sigilSweep([[3.4, -8.6], [7.2, -7.4], [8.0, -3.6], [5.2, -0.4]]), style: 'web', variant: 'lobes', w: 0.5 }, { pts: sigilSweep([[3.5, -7.2], [5.6, -6.0], [6.0, -3.6], [4.4, -1.4]]), style: 'blade', w: 0.4 }, { pts: [[1.2, -7.6], [5.4, -7.5]], style: 'thorn', variant: 'spike', w: 0.5 }],
  needles: [{ pts: [[5.0, -10.4], [5.1, 2.8]], style: 'thorn', variant: 'cross', w: 0.2 }, { pts: [[7.6, -10], [7.6, -3.2]], style: 'thorn', variant: 'cross', w: 0.18 }, { pts: sigilArc(3.4, -6.6, 1.3, 0, 359), style: 'web', variant: 'membrane', w: 0.2 }, { pts: sigilArc(3.4, -6.6, 2.3, 100, 290), style: 'thorn', variant: 'hook', w: 0.18 }, { pts: [[5.0, -7.9], [8.6, -7.8]], style: 'thorn', variant: 'spike', w: 0.18 }],
};
window.sigilCompare = async (names = Object.keys(SIGIL_REF_GESTURES)) => {
  const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const t = window.typegen, m = t.font.metrics, cw = 300, ch = 440, k = 30;
  const s = document.createElement('canvas'); s.width = cw * names.length; s.height = ch * 2;
  const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height);
  for (let i = 0; i < names.length; i++) {
    const im = await img('references/sigil/' + names[i] + '.png'), sc = Math.min(cw / im.width, ch / im.height) * 0.95;
    x.drawImage(im, i * cw + (cw - im.width * sc) / 2, (ch - im.height * sc) / 2, im.width * sc, im.height * sc);
    sigilStyleTest({ show: false, gestures: SIGIL_REF_GESTURES[names[i]] });
    x.save(); x.translate(i * cw, ch + 20 + m.ascent * k * 0.9); x.scale(k, k); x.fillStyle = '#000'; x.fill(t.gpath(69).p, 'nonzero'); x.restore();
    x.fillStyle = '#06c'; x.font = '14px sans-serif'; x.fillText('reference: ' + names[i], i * cw + 6, 14); x.fillText('brush', i * cw + 6, ch + 14);
  }
  document.getElementById('tov')?.remove(); s.id = 'tov';
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; s.title = 'click to close'; s.onclick = () => s.remove();
  document.body.append(s);
  return s;
};
// A reference close-up beside what the brush makes, at a chosen zoom:
//   await sigilCloseup('sword', [300, 130, 450, 560], gestures, { k: 62, cx: 4.5, cy: -4.8 })
// crop: [x, y, w, h] in the picture's pixels. view: k = pixels per glyph unit, cx / cy = the glyph point put at the
// middle of the right half. gestures as for sigilStyleTest ({ pts, style, w } ...). Always draws with a fixed seed.
window.sigilArcPts = (cx, cy, r, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
window.sigilCloseup = async (ref, crop, gestures, view = {}) => {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/' + ref + '.png'; });
  const t = window.typegen, s = document.createElement('canvas'); s.width = 1200; s.height = 600; const x = s.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 600);
  const sc = Math.min(590 / crop[2], 600 / crop[3]); x.drawImage(img, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2] * sc, crop[3] * sc);
  let a = 12345; const keep = Math.random; Math.random = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  sigilStyleTest({ show: false, adv: 11, gestures, style: 'bramble' }); Math.random = keep;
  const k = view.k || 46, cx = view.cx ?? 5, cy = view.cy ?? -4;
  x.save(); x.beginPath(); x.rect(600, 0, 600, 600); x.clip(); x.translate(900 - cx * k, 300 - cy * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(t.gpath(69).p, 'nonzero'); x.restore();
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  await new Promise(q => setTimeout(q, 350));
  return s;
};
// the sword laid out as five strokes: shaft, the web's two rims, the two arms of the guard
window.SIGIL_SWORD = [{ pts: [[2.0, -10.4], [2.1, 2.6]], w: 0.62 }, { pts: sigilArcPts(1.5, -4.8, 3.2, -80, 72), w: 0.2 }, { pts: sigilArcPts(1.5, -4.8, 5.2, -74, 64), w: 0.2 }, { pts: [[2.0, -8.0], [0.2, -8.1]], w: 0.62 }, { pts: [[2.1, -8.0], [3.9, -7.9]], w: 0.62 }];
// The Hand, before and after: the same Bramble strokes drawn with each stroke styled by its own size (left) and with
// the drawing's shared Hand and thickness blending (right, what the app does).   sigilHandCompare()  or  (gestures, view)
window.SIGIL_MIXED = [{ pts: sigilSweep([[1.2, -9.4], [4.2, -7.4], [4.6, -4.2], [7.4, -1.8]]), w: 1.0 }, { pts: sigilSweep([[4.5, -6.6], [7.0, -7.2], [9.6, -9.4]]), w: 0.4 }, { pts: sigilSweep([[1.0, -4.6], [2.6, -2.6], [5.6, -0.4]]), w: 0.28 }, { pts: sigilSweep([[6.6, -5.6], [5.2, -3.0], [2.4, -1.0]]), w: 0.55 }];
window.sigilHandCompare = async (gestures = SIGIL_MIXED, view = {}) => {
  const t = window.typegen, BR = t.BR;
  let a = 12345; const keep = Math.random; Math.random = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  sigilStyleTest({ show: false, adv: 11, gestures, style: 'bramble' }); Math.random = keep;
  const S = t.font.glyphs[69].strokes, L = BR.linkStrokes(S), R = BR.sigilRoles(S, L);
  const own = () => { const path = new Path2D(), caps = [], out = [];
    S.forEach((st, i) => { const o = { others: S.filter((q, qi) => q !== st && !(R[qi] && R[qi].asSpike && R[qi].host === i)), ...(R[i] || {}) }; delete o.hand; const sh = BR.sigilShape(st, { ...L[i], host: [0, 0] }, o); if (!sh) return; out.push(...sh.contours); caps.push(...(sh.caps || [])); });
    BR.meltContours(caps, out);
    for (const c of out) { for (const q of c) { if (q[0] === 'M') path.moveTo(q[1], q[2]); else if (q[0] === 'L') path.lineTo(q[1], q[2]); else if (q[0] === 'Q') path.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') path.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } path.closePath(); }
    return path; };
  const s = document.createElement('canvas'); s.width = 1200; s.height = 600; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 600);
  const k = view.k || 52, cx = view.cx ?? 5.3, cy = view.cy ?? -5.2;
  [[0, own()], [1, t.gpath(69).p]].forEach(([i, p]) => { x.save(); x.beginPath(); x.rect(i * 600, 0, 600, 600); x.clip(); x.translate(i * 600 + 300 - cx * k, 300 - cy * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore(); });
  x.fillStyle = '#06c'; x.font = '14px sans-serif'; x.fillText('before: each stroke styled by its own size', 8, 16); x.fillText('after: one Hand for the drawing', 608, 16);
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  await new Promise(q => setTimeout(q, 350));
  return { sizes: S.map(st => st.w), key: R.map(r => r && r.hand && r.hand.key) };
};
// Quick look: Bramble strokes put straight into glyph E (no pointer events, so it is fast) and shown beside a crop of
// a reference.   await sigilQuick('vine', [230, 60, 250, 380], [SIGIL_QUICK.vine, SIGIL_QUICK.spine])
// each set: { strokes: [{ pts, w }], k: pixels per unit, cx, cy: the glyph point put in the middle of its panel }
window.SIGIL_QUICK = {
  vine: { strokes: [{ pts: sigilSweep([[4.6, -10.2], [6.4, -7.6], [3.9, -4.6], [5.9, -1.6], [4.7, 2.4]]), w: 0.3 }, { pts: sigilSweep([[6.4, -7.6], [8.2, -7.4], [9.0, -9.2]]), w: 0.28 }, { pts: sigilSweep([[3.9, -4.6], [2.2, -5.2], [1.2, -7.4]]), w: 0.28 }], k: 62, cx: 5.2, cy: -6.2 },
  spine: { strokes: [{ pts: sigilSweep([[6.4, -10.2], [4.6, -8.6], [4.0, -6.2], [4.9, -3.6], [7.2, -1.6], [9.2, -0.9]]), w: 0.9 }], k: 62, cx: 5.6, cy: -5.6 },
  sword: { strokes: SIGIL_SWORD, k: 44, cx: 4.4, cy: -4.4 },
};
window.sigilQuick = async (ref, crop, sets, k = 50) => {
  const t = window.typegen, img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/' + ref + '.png'; });
  const n = sets.length, cw = 1200 / (n + 1), s = document.createElement('canvas'); s.width = 1200; s.height = 600; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 600);
  const sc = Math.min((cw - 10) / crop[2], 600 / crop[3]); x.drawImage(img, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2] * sc, crop[3] * sc);
  const ms = [];
  sets.forEach((set, i) => {
    t.font.glyphs[69] = { adv: 11, cells: new Set(), paths: [], strokes: set.strokes.map((g, j) => ({ w: g.w, pts: g.pts.flat(), s: 1, seed: g.seed ?? 11 + j * 7, brush: 'cybersigil', sty: 'bramble|auto|0.6' })) };
    t.selectGlyph(69); const t0 = performance.now(); t.refresh(); const p = t.gpath(69).p; ms.push(Math.round(performance.now() - t0));
    const kk = set.k || k; x.save(); x.beginPath(); x.rect(cw * (i + 1), 0, cw, 600); x.clip(); x.translate(cw * (i + 1) + cw / 2 - (set.cx ?? 5) * kk, 300 - (set.cy ?? -4.5) * kk); x.scale(kk, kk); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore();
  });
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  await new Promise(q => setTimeout(q, 300));
  return { rebuildMs: ms };
};
// A long vine with two branches, for comparing with the vine reference:
//   await sigilQuick('vine', [215, 20, 300, 440], [SIGIL_VINE_LONG])
window.SIGIL_VINE_LONG = { strokes: [{ pts: sigilSweep([[5.0, -15], [8.5, -11], [4.5, -6], [7.5, -1], [5.5, 5]]), w: 0.3 }, { pts: sigilSweep([[7.9, -10], [10.5, -10.5], [12, -13.5]]), w: 0.26 }, { pts: sigilSweep([[4.9, -5.6], [2.2, -6.2], [0.6, -9.4]]), w: 0.26 }], k: 27, cx: 6.2, cy: -5 };
// Temper sheet: one Bramble stroke drawn with several seeds, each labelled with its temper (the share of its branches
// that curl, and how tightly). Seeds are picked to run from mostly sharp arcs to all curls, open and tight.
//   await sigilTemperSheet()      or  (0.6)  for a heavier stroke
window.sigilTemperSheet = async (w = 0.3) => {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));      // holds the app's auto-reload off while this runs
  const t = window.typegen, BR = t.BR, pick = ok => { for (let s = 1; s < 5000; s++) if (ok(BR.sigilTemper(s))) return s; return 1; };
  const seeds = [pick(m => m.curl < 0.3), pick(m => m.curl > 0.45 && m.curl < 0.6), pick(m => m.curl === 1 && m.tight < 0.15), pick(m => m.curl === 1 && m.tight > 0.4 && m.tight < 0.6), pick(m => m.curl === 1 && m.tight > 0.9)];
  const pts = sigilSweep([[3.0, -9.6], [6.4, -7.0], [3.6, -4.2], [6.6, -1.4], [5.0, 1.8]]);
  const s = document.createElement('canvas'); s.width = 1200; s.height = 600; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 600);
  const k = 25;
  seeds.forEach((seed, col) => {
    t.font.glyphs[69] = { adv: 10, cells: new Set(), paths: [], strokes: [{ w, pts: pts.flat(), s: 1, seed, brush: 'cybersigil', sty: 'bramble|auto|0.6' }] }; t.selectGlyph(69); t.refresh(); const p = t.gpath(69).p;
    x.save(); x.beginPath(); x.rect(col * 240, 0, 240, 600); x.clip(); x.translate(col * 240 + 120 - 4.9 * k, 310 + 3.9 * k); x.scale(k, k); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore();
    const m = BR.sigilTemper(seed); x.fillStyle = '#06c'; x.font = '12px sans-serif'; x.fillText('seed ' + seed + '   curls ' + m.curl.toFixed(2) + '   tight ' + m.tight.toFixed(2), col * 240 + 6, 14);
  });
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;height:100vh;object-fit:contain'; document.body.append(s);
  await new Promise(q => setTimeout(q, 300));
  return { seeds };
};
// The vine reference cut into twelve overlapping segments (two columns, six rows), for going over it piece by piece.
//   await sigilSegments([0, 1, 2])    shows those segments side by side, enlarged
window.SIGIL_VINE_SEGMENTS = [20, 240, 460, 680, 900, 1060].flatMap(y => [[40, y, 270, y === 1060 ? 248 : 270], [280, y, 290, y === 1060 ? 248 : 270]]);
window.sigilSegments = async (which = [0, 1, 2]) => {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/vine.png'; });
  const s = document.createElement('canvas'); s.width = 1200; s.height = 640; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 640);
  const cw = 1200 / which.length;
  which.forEach((n, i) => { const c = SIGIL_VINE_SEGMENTS[n], sc = Math.min((cw - 8) / c[2], 620 / c[3]); x.drawImage(img, c[0], c[1], c[2], c[3], i * cw, 18, c[2] * sc, c[3] * sc); x.fillStyle = '#06c'; x.font = '13px sans-serif'; x.fillText('segment ' + n + '  (' + c.join(', ') + ')', i * cw + 4, 13); });
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:1200px;height:640px'; document.body.append(s);
  await new Promise(q => setTimeout(q, 300));
};
// The close-up pass: small crops of the vine reference, one per structure, each beside that structure as Bramble
// draws it (found by trying seeds on a plain stroke until it turns up).   await sigilCloseupSheet()  or  (['spiral', 'echo'])
// Crops are [x0, y0, x1, y1] in the reference's pixels; the same crops are saved enlarged in passes/sigil-samples.
window.SIGIL_CLOSEUPS = { spiral: [230, 940, 350, 1060], echo: [440, 110, 540, 250], crook: [140, 380, 300, 520], pendant: [330, 660, 430, 840], bracket: [330, 900, 430, 1000], fleur: [420, 200, 520, 300], beaded: [330, 320, 460, 440] };
window.SPIRE_CLOSEUPS = { yoke: [230, 380, 440, 520], lancet: [440, 380, 560, 560], flick: [230, 700, 420, 880], pickets: [700, 1180, 900, 1440], canopy: [230, 1020, 480, 1240], cradle: [360, 1380, 560, 1520], sickle: [600, 1780, 820, 1960], steeple: [580, 1120, 760, 1520], nest: [740, 1470, 900, 1810], eyelet: [290, 1280, 440, 1500], crossarc: [620, 1680, 860, 1960], thornarc: [340, 1220, 540, 1420], pendcurl: [470, 1370, 650, 1480], tassel: [370, 1480, 720, 1790], garland: [370, 1480, 720, 1790], spire: [370, 10, 500, 230], sparkle: [370, 780, 545, 1010], chain: [315, 480, 375, 1040], eye: [250, 380, 380, 500], crescent: [140, 890, 330, 1070], knot: [190, 1050, 320, 1380], drip: [190, 1050, 320, 1380], swag: [370, 1480, 720, 1790], harpoon: [30, 620, 210, 750], arch: [310, 170, 440, 380], melt: [180, 690, 330, 930] };
// the same for Spire and its reference:   await sigilCloseupSheet(Object.keys(SPIRE_CLOSEUPS), 0.3, 'spire')
window.sigilCloseupSheet = async (ids = Object.keys(SIGIL_CLOSEUPS), w = 0.3, style = 'bramble') => {
  const CROPS = style === 'spire' ? SPIRE_CLOSEUPS : SIGIL_CLOSEUPS, REF = style === 'spire' ? 'spire' : 'vine';
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const t = window.typegen, BR = t.BR, img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/' + REF + '.png'; });
  const cols = Math.min(window.SHEET_COLS || 4, ids.length), rows = Math.ceil(ids.length / cols), cw = window.SHEET_CELL || 300, ch = window.SHEET_CELL || 300;
  const s = document.createElement('canvas'); s.width = cols * cw * 2; s.height = rows * ch; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height);
  const span = style === 'spire' ? 18 : 9, pts = Array.from({ length: 61 }, (_, i) => [1 + span * i / 60, -2 + 0.4 * Math.sin(i / 60 * 3.1)]).flat(), found = {};
  ids.forEach((id, n) => {
    const X = (n % cols) * cw * 2, Y = Math.floor(n / cols) * ch, c = CROPS[id];
    if (c) { const sc = Math.min((cw - 8) / (c[2] - c[0]), (ch - 20) / (c[3] - c[1])); x.drawImage(img, c[0], c[1], c[2] - c[0], c[3] - c[1], X + 4, Y + 18, (c[2] - c[0]) * sc, (c[3] - c[1]) * sc); }
    let part = null;
    for (let seed = 1; seed < 600 && !part; seed++) {
      const st = { w, pts, s: 1, seed, brush: 'cybersigil', sty: style + '|auto|0.6' }, L = BR.linkStrokes([st]), R = BR.sigilRoles([st], L), sh = BR.sigilShape(st, L[0], R[0]);
      const p = sh && sh.parts.find(q => q.motif === id && (q.root ? q.root[0] > 0.2 * span && q.root[0] < 0.85 * span : q.poly[0][0] > 0.2 * span && q.poly[0][0] < 0.85 * span));
      if (p) { part = p; found[id] = seed; t.font.glyphs[69] = { adv: 11, cells: new Set(), paths: [], strokes: [st] }; }
    }
    if (part) {
      t.selectGlyph(69); t.refresh(); const p = t.gpath(69).p, k = 9 * 0.3 / w * (style === 'spire' ? 0.8 : 1) * cw / 300, xs = part.poly.map(v => v[0]), ys = part.poly.map(v => v[1]), mx = part.root ? (part.root[0] + part.tip[0]) / 2 : (Math.min(...xs) + Math.max(...xs)) / 2, my = part.root ? (part.root[1] + part.tip[1]) / 2 : (Math.min(...ys) + Math.max(...ys)) / 2;
      x.save(); x.beginPath(); x.rect(X + cw, Y, cw, ch); x.clip(); x.translate(X + cw + cw / 2 - mx * k * 4.5, Y + ch / 2 - my * k * 4.5); x.scale(k * 4.5, k * 4.5); x.fillStyle = '#000'; x.fill(p, 'nonzero'); x.restore();
    }
    x.fillStyle = '#06c'; x.font = '13px sans-serif'; x.fillText('reference: ' + id, X + 4, Y + 13); x.fillText((style === 'spire' ? 'Spire' : 'Bramble') + (found[id] ? '  seed ' + found[id] : '  (not found)'), X + cw + 4, Y + 13);
    x.strokeStyle = '#ccc'; x.strokeRect(X + 0.5, Y + 0.5, cw * 2 - 1, ch - 1);
  });
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;width:100vw;object-fit:contain'; document.body.append(s);
  await new Promise(q => setTimeout(q, 300));
  return found;
};
// The whole second reference, laid out as the strokes a hand would draw: its stems and crossbars in Spire, the vine at
// the bottom in Bramble (reference pixels / 40, y moved up by 27). Shown beside the reference:  await sigilSpireFull()
const SPIRE_FULL_PX = [
  [[430, 20], [426, 300], [420, 600], [412, 900], [402, 1080]],       // the right column
  [[240, 430], [236, 700], [250, 950], [262, 1380]],                  // the left column
  [[340, 190], [344, 600], [346, 1030]],                              // the middle column (the reference's bead chain runs down it)
  [[190, 520], [320, 505], [450, 482]],                               // upper crossbar
  [[170, 940], [320, 935], [530, 942]],                               // lower crossbar
];
const SPIRE_FULL_VINE = [[300, 1090], [330, 1300], [450, 1400], [650, 1420], [780, 1500], [820, 1700], [700, 1880]];
window.sigilSpireFull = async (opts = {}) => {
  window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const t = window.typegen, f = p => [p[0] / 40, p[1] / 40 - 27], w = opts.w || 0.18;
  const mk = (pts, w, sty, seed) => ({ w, pts: sigilSweep(pts.map(f)).flat(), s: 1, seed, brush: 'cybersigil', sty });
  t.font.glyphs[69] = { adv: 24, cells: new Set(), paths: [], strokes: SPIRE_FULL_PX.map((pts, i) => mk(pts, i === 2 ? 0.5 * w : i < 3 ? w : 0.8 * w, 'spire|auto|0.6', (opts.seed || 3) + 7 * i)).concat([mk(SPIRE_FULL_VINE, 0.85 * w, 'bramble|auto|0.6', (opts.seed || 3) + 50)]) };
  t.selectGlyph(69); t.refresh(); const path = t.gpath(69).p;
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'references/sigil/spire.png'; });
  const H = 1000, sc = H / 1950, s = document.createElement('canvas'); s.width = 2 * 900 * sc + 20; s.height = H; const x = s.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, s.width, s.height);
  x.drawImage(img, 0, 0, 900, 1950, 0, 0, 900 * sc, H);
  x.save(); x.translate(900 * sc + 20, 27 * 40 * sc); x.scale(40 * sc, 40 * sc); x.fillStyle = '#000'; x.fill(path, 'nonzero'); x.restore();
  document.getElementById('tov')?.remove(); s.id = 'tov'; s.title = 'click to close'; s.onclick = () => s.remove();
  s.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#fff;height:100vh'; document.body.append(s);
  await new Promise(q => setTimeout(q, 300));
  return s;
};
