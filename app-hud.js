/* Typegen app: switchers: wing blade icons and tooltips, hold Tab / Shift+Tab style switchers, hold B brush picker.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ----- wing blade: icons, animated tooltips, hold-a-key switcher ----- */


// --- animated tooltip: every wing control shows what it does, drawn by the brush itself on a loop ---
// A tip is { g: group, id }. wingScene turns it, at time t (0..1 through one loop), into strokes to draw:
// { add: [strokes], cut: [strokes], axis: draw the mirror line, tag: a word in the corner, over: brush settings for this scene }.
const WT = { W: 10, H: 5.6 };            // the scene's size in cells
function wingScene(tip, t) {
  const b = wingBrush(), base = b ? BR.paramsOf(BR.wingNode(b)) : {};
  const calm = { fins: 0, feathers: 0, weld: 0, body: 0, mirror: 0 };
  const grow = f => { const u = clamp(f, 0, 1); return u * u * (3 - 2 * u); };
  const g = grow(t / 0.55), A = [1.1, 4.0], B = [9.0, 1.6], mix = (a, c, f) => [a[0] + (c[0] - a[0]) * f, a[1] + (c[1] - a[1]) * f];
  const S = (kind, a, c, w, f = 1) => { const e = mix(a, c, Math.max(f, 0.04)); const st = { w, pts: [a[0], a[1], e[0], e[1]], s: 1, seed: 7 }; if (kind) st.kind = kind; return st; };
  const blade = (f = 1) => S('', A, B, 0.95, f), fat = (f = 1) => S('', [0.9, 3.4], [9.3, 2.2], 1.9, f);
  const two = t < 0.5 ? 0 : 1, tagOf = on => (on ? 'on' : 'off');
  switch (tip.g) {
    case 'piece': {
      if (tip.id === 'auto') return { over: calm, add: [blade(grow(t / 0.4)), ...(t > 0.45 ? [S('shard', [4.6, 2.75], [5.6, 0.7], 0.8, grow((t - 0.45) / 0.3))] : [])] };
      if (tip.id === 'vents') return { over: calm, add: [fat()], cut: [S('vents', [3.0, 3.05], [6.4, 2.6], 1.0, g)] };
      if (tip.id === 'wing') return { over: { ...calm }, add: [S('wing', [1.0, 1.2], [9.2, 0.9], 0.5, g)] };
      if (tip.id === 'panel') return { over: calm, add: [S('panel', [0.9, 3.0], [9.2, 2.2], 1.2, g)] };
      if (tip.id === 'joint') return { over: calm, add: [S('joint', [5, 2.8], [6.6, 2.4], 0.6, g)] };
      if (tip.id === 'strut') return { over: calm, add: [S('strut', [1.6, 4.2], [8.4, 1.4], 0.8, g)] };
      if (tip.id === 'shard') return { over: calm, add: [S('shard', [3.2, 4.6], [6.4, 0.9], 2.2, g)] };
      return { over: calm, add: [S(tip.id, A, B, 0.95, g)] };
    }
    case 'design': return { over: { ...calm, wing: tip.id }, add: [S('wing', tip.id === 'crest' ? [5.0, 2.9] : tip.id === 'pair' ? [3.0, 1.2] : [1.0, 1.2], tip.id === 'crest' ? [9.4, 1.7] : tip.id === 'pair' ? [8.6, 5.2] : [9.2, 0.9], tip.id === 'crest' ? 0.6 : 0.45, g)] };
    case 'cut': return { over: { ...calm, panel: tip.id }, add: [S('panel', [0.9, 3.0], [9.2, 2.2], 1.2, g)] };
    case 'vent': return { over: { ...calm, vent: tip.id }, add: [fat()], cut: [S('vents', [3.0, 3.05], [6.6, 2.55], 1.0, g)] };
    case 'look': return { over: { ...calm, ...WING_LOOKS.find(x => x[0] === tip.id)[4], fins: 0 }, add: [blade(g)] };
    case 'tip': return { over: { ...calm, tipStyle: tip.id }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6, g)] };
    case 'edge': return { over: { ...calm, edge: tip.id }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6, g)] };
    case 'pin':
      if (tip.id === 'mirror') return { over: calm, axis: true, add: [S('', [4.4, 1.0], [0.8, 4.8], 0.8, g), { ...S('', [5.6, 1.0], [9.2, 4.8], 0.8, g), fl: 1 }] };
      return { over: calm, add: [fat()], cut: [S('spike', [2.6, 3.0], [8.0, 2.35], 0.3, g)] };
    case 'switch': {
      const on = two ? tip.on : 0, tag = tagOf(two);
      if (tip.id === 'body') return { tag, over: { ...calm, body: on }, add: [S('', [4.2, 2.2], [0.8, 0.8], 0.9), S('', [5.8, 2.2], [9.2, 0.8], 0.9), S('', [4.3, 3.4], [1.0, 5.0], 0.9), S('', [5.7, 3.4], [9.0, 5.0], 0.9)] };
      if (tip.id === 'weld') return { tag, over: { ...calm, weld: on ? 0.6 : 0 }, add: [S('', [1.0, 4.4], [9.0, 1.2], 0.8), S('', [3.2, 3.4], [8.6, 4.6], 0.7)] };
      if (tip.id === 'fins') return { tag, over: { ...calm, fins: on }, add: [S('', [3.4, 3.6], [9.2, 1.4], 0.8)] };
      if (tip.id === 'join') return { tag, over: { ...calm, join: on }, add: [S('', [0.8, 3.6], [9.4, 2.6], 0.7), S('shard', [4.6, 3.1], [6.2, 0.6], 1.9)] };
      if (tip.id === 'soft') return { tag, over: { ...calm, soft: on, panel: 'vane' }, add: [S('panel', [0.9, 3.2], [9.2, 2.0], 1.4)] };
      if (tip.id === 'detail') return { tag, over: { ...calm, detail: on, panel: 'vane' }, add: [S('panel', [0.9, 3.2], [9.2, 2.0], 1.4)] };
      if (tip.id === 'seam') return { tag, over: { ...calm, seam: on }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6)] };
      if (tip.id === 'notch') return { tag, over: { ...calm, notch: on }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.6)] };
      if (tip.id === 'straight') return { tag, over: { ...calm, straight: on }, add: [{ w: 0.9, s: 1, seed: 7, pts: [1.0, 4.4, 2.6, 2.6, 4.6, 1.7, 6.8, 1.9, 9.0, 3.2] }] };
      return { tag, over: calm, add: [blade()] };
    }
    case 'slider': {
      const tri = 1 - Math.abs(2 * t - 1), v = tip.min + (tip.max - tip.min) * tri, r = ['quills', 'feathers'].includes(tip.id) ? Math.round(v) : v;
      const tag = String(+r.toFixed(2));
      if (['quills', 'spread', 'sweep', 'falloff'].includes(tip.id)) return { tag, over: { ...calm, [tip.id]: r }, add: [S('wing', [1.0, 1.2], [9.2, 0.9], 0.5)] };
      if (tip.id === 'panelW') return { tag, over: { ...calm, panelW: r }, add: [S('panel', [0.9, 3.0], [9.2, 2.4], 0.6)] };
      if (tip.id === 'size') return { tag, over: { ...calm, fins: 1, size: r }, add: [S('', [3.6, 3.4], [9.2, 1.6], 0.7)] };
      return { tag, over: { ...calm, [tip.id]: r }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.4)] };
    }
    case 'thumb':                                        // the brush's picture in the hold-B picker
      return { over: { ...calm, fins: 1, body: 2.5, tipStyle: 'cut', edge: 'clean', feathers: 0, panel: 'vane' },
        add: [S('', [4.6, 3.0], [0.5, 0.7], 0.75), S('', [4.7, 3.1], [0.7, 5.2], 0.7), S('', [5.4, 3.0], [9.6, 0.6], 0.75), S('', [5.3, 3.2], [9.4, 5.1], 0.7), S('panel', [5.2, 3.6], [8.6, 4.6], 0.42)], cut: [] };
    case 'chip': {
      if (tip.id === 'style') { const L = WING_LOOKS[Math.min(WING_LOOKS.length - 1, Math.floor(t * WING_LOOKS.length))]; return { tag: L[1], over: { ...calm, ...L[4], fins: 0 }, add: [blade()] }; }
      if (tip.id === 'adjust') { const tri = 1 - Math.abs(2 * t - 1); return { over: { ...calm, belly: 1 + 3 * tri }, add: [S('', [0.6, 3.6], [9.2, 2.0], 1.4)] }; }
      return { tag: tagOf(two), over: { ...calm, fins: two }, add: [S('', [3.4, 3.6], [9.2, 1.4], 0.8)] };
    }
  }
  return { over: calm, add: [blade(g)] };
}
// Draw one frame of a scene into a canvas, with the real brush.
function wingScenePaint(cvs, tip, t, brush) {
  const b = brush || wingBrush();
  if (!b) return;
  const sc = wingScene(tip, t), node = BR.wingNode(b), bb = { ...b, nodes: b.nodes.map(n => (n === node ? { ...n, params: { ...n.params, ...sc.over } } : n)) };
  const p = BR.paramsOf(BR.wingNode(bb)), g = cvs.getContext('2d'), k = cvs.width / WT.W;
  const prep = st => { const o = { ...st, brush: b.id }; const sty = BR.wingStyleOf(p, o.kind || ''); if (sty) o.sty = sty; return o; };
  let add = (sc.add || []).map(prep).flatMap(st => { const m = st.kind === 'wing' ? BR.wingMulti(p, st, st.pts) : null; return m ? m.map((q, i) => { const o = { ...st, pts: q.pts.flat(), seed: st.seed + i, w: st.w * (q.wk || 1) }; if (q.kind) o.kind = q.kind; else delete o.kind; return o; }) : [st]; });
  add.forEach(st => { if (st.kind === 'wing') delete st.kind; });
  const trace = (path, cs) => { for (const c of cs) { c.forEach((q, i) => (i ? path.lineTo(q[1], q[2]) : path.moveTo(q[1], q[2]))); path.closePath(); } };
  const ink = new Path2D(), cut = new Path2D();
  const cuts = (sc.cut || []).map(prep).map(st => ({ ...st, neg: 1 })), parts = partsOf(previewRun(add.concat(cuts), [bb]));      // (a Cut bites out of everything)
  trace(ink, parts.ink); trace(cut, parts.cut);
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#111'; g.fill(ink, 'nonzero');
  g.globalCompositeOperation = 'destination-out'; g.fill(cut, 'nonzero'); g.globalCompositeOperation = 'source-over';
  if (sc.axis) { g.strokeStyle = 'rgba(13,153,255,0.8)'; g.lineWidth = 1.5 / k; g.setLineDash([0.15, 0.15]); g.beginPath(); g.moveTo(WT.W / 2, 0.2); g.lineTo(WT.W / 2, WT.H - 0.2); g.stroke(); g.setLineDash([]); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (sc.tag) { g.font = '600 20px Inter, system-ui, sans-serif'; g.fillStyle = '#0d99ff'; g.textAlign = 'right'; g.fillText(sc.tag, cvs.width - 12, 26); g.textAlign = 'left'; }
}
var wingTipRaf = 0;                    // var: hideWingTip runs from the strip's first draw, before this line is reached
function hideWingTip() {
  clearTimeout(wingTipWait); wingTipWait = 0;
  cancelAnimationFrame(wingTipRaf); wingTipRaf = 0;
  const el = $('#wingTip');
  if (el && !el.hidden) { el.hidden = true; wingTipSeen = performance.now(); }
}
function wingPlay(cvs, tip, key) {                      // loop a scene in a canvas until `key()` stops being true
  const t0 = performance.now(), span = ['slider', 'chip'].includes(tip.g) ? 2600 : tip.g === 'switch' ? 1800 : 2100;
  const frame = now => {
    if (!key()) return 0;
    try { wingScenePaint(cvs, tip, ((now - t0) % span) / span); } catch (err) { /* a tooltip must never break the app */ }
    return requestAnimationFrame(frame);
  };
  return requestAnimationFrame(frame);
}
// When a tooltip may appear, and where:
//   - only after the pointer has rested on a control for a moment (0.55 s); once one has been shown, the next control
//     answers at once, so reading along a row is quick, and after a pause it is slow to start again;
//   - never while a mouse button is down, while the switcher is open, or on the strip while a sheet is open above it
//     (that is exactly where the tip would have to go);
//   - any press, scroll or key takes it away;
//   - it never lies over the sheet or the strip: beside the sheet for the sheet's own controls, above the strip otherwise.
function showWingTip(anchor, o) {
  if (!wingBrush() || wingHud || !anchor.isConnected || !anchor.matches(':hover')) return;
  const inSheet = barPopEl.contains(anchor);
  if (!inSheet && !barPopEl.hidden) return;
  let el = $('#wingTip');
  if (!el) {
    el = document.createElement('div'); el.id = 'wingTip'; el.className = 'ui';
    el.innerHTML = '<canvas width="400" height="224"></canvas><div class="wt-name"></div><p></p>';
    document.body.append(el);
  }
  el.querySelector('.wt-name').textContent = o.label || '';
  el.querySelector('p').textContent = o.hint || '';
  el.querySelector('p').hidden = !o.hint;
  el.hidden = false;
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  if (inSheet) {
    const sr = barPopEl.getBoundingClientRect(), right = sr.right + 10 + w <= innerWidth - 8;
    el.style.left = (right ? sr.right + 10 : Math.max(8, sr.left - 10 - w)) + 'px';
    el.style.top = clamp(r.top + r.height / 2 - h / 2, BAR_H + 8, innerHeight - h - 8) + 'px';
  } else {
    el.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
    el.style.top = Math.min(innerHeight - h - 8, $('#brushBar').getBoundingClientRect().bottom + 10) + 'px';
  }
  cancelAnimationFrame(wingTipRaf);
  const cvs = el.querySelector('.wh-side canvas'), stamp = {};
  el._stamp = stamp;
  const t0 = performance.now(), span = ['slider', 'chip'].includes(o.tip.g) ? 2600 : o.tip.g === 'switch' ? 1800 : 2100;
  const loop = now => { if (el.hidden || el._stamp !== stamp) return; try { wingScenePaint(cvs, o.tip, ((now - t0) % span) / span); } catch (err) { /* never break the app */ } wingTipRaf = requestAnimationFrame(loop); };
  wingTipRaf = requestAnimationFrame(loop);
}
var wingTipWait = 0, wingTipSeen = -1e9;
function wingTipOn(el, o) {
  el.addEventListener('mouseenter', e => {
    clearTimeout(wingTipWait);
    if (e.buttons) return;
    wingTipWait = setTimeout(() => showWingTip(el, o), performance.now() - wingTipSeen < 450 ? 60 : 550);
  });
  el.addEventListener('mouseleave', hideWingTip);
}
for (const ev of ['pointerdown', 'wheel', 'keydown']) addEventListener(ev, () => { hideWingTip(); wingTipSeen = -1e9; }, true);

// --- Ribcage: hold Tab for its styles (same card as the wing switcher) ---
const ribSamples = new Map();
function ribPreview(cvs, sty) {
  const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height, key = ui.nib + '|' + sty;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  let out = ribSamples.get(key);
  if (!out) {
    const b = font.brushes.find(x => x.id === ui.nib.slice(6));
    if (!b) return;
    const pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(1 + t * 10, 3.2 - Math.sin(t * Math.PI) * 1.6 + t * 0.4); }
    try {
      out = previewInk([{ w: 1.6, pts, s: 1, brush: b.id, seed: 7, sty }], [b], { budget: 3e5 });
    } catch (err) { out = []; }
    ribSamples.set(key, out);
  }
  const k = Math.min(W / 12, H / 6.4);
  g.save(); g.translate(0, H * 0.06); g.scale(k, k);
  const path = new Path2D();
  for (const c of out) { for (const q of c) { if (q[0] === 'M') path.moveTo(q[1], q[2]); else if (q[0] === 'L') path.lineTo(q[1], q[2]); else if (q[0] === 'Q') path.quadraticCurveTo(q[1], q[2], q[3], q[4]); else if (q[0] === 'C') path.bezierCurveTo(q[1], q[2], q[3], q[4], q[5], q[6]); } path.closePath(); }
  g.fillStyle = '#111'; g.fill(path, 'nonzero');
  g.restore();
}
// --- Cyber sigil: the Switcher (hold Tab: styles) and the Variant Switcher (hold Shift + Tab: variations of that style) ---
const SIGIL_STYLE_LIST = [
  ['blade', 'Blaydz', 'The original Cyber sigil blade: thick where you start, running out to a point. Its tips run out like the blades of its reference. Switch Precise on (Shift + Tab, or the strip) to keep each stroke exactly where you draw it.',
    '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/>'],
  // Bramble: thorn, scroll and web merged. What is drawn decides what appears (see sigilShape / sigilRoles).
  ['bramble', 'Bramble', 'Thorn, scroll and web in one. Thick strokes grow thorned spines, thin ones scroll vines; a short stroke off another is a spike you place; strokes side by side are webbed together.',
    '<path d="M4 25 Q13 22 19 14 Q23 8 28 5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M10 23 L7 15 M15 19 L20 24 M18 15 L13 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M23 9 Q28 11 29 16 Q28 20 25 19 Q23 17 25 15" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'],
  // Spire: from the second reference. Bramble's stem and ink outline, its own structures (see SPIRE_MOTIFS).
  ['spire', 'Spire', 'Gothic cyber-sigil on the Bramble ink line: barbed spires, sparkles, bead chains, eyes, crescent claws, knots, drips, star swags and arches, with needle ends. Draws in the same outline as Bramble, so the two mix.',
    '<path d="M16 29 V3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M16 9 Q21 10 23 7 M16 13 Q21 14 22 11 M16 17 Q20 18 21 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M7 20 L8 17 L9 20 L12 21 L9 22 L8 25 L7 22 L4 21 Z" fill="currentColor"/><path d="M16 22 Q10 24 9 29 M16 22 Q22 24 23 29" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
  // Marble: from the marbled-paper reference (references/sigil/marble.webp). The stroke is a river of ink; a web of rounded cells grows round it (see marbleInk).
  // Snap: from the "devolution" lettering (references/sigil/snap.png). Solid blades whose strokes snap to the guides, to 15-degree angles, to one width and onto each other (see snapInk).
  ['snap', 'Snap', 'Blade lettering with magnetic strokes: ends and curves snap to the baseline, x-height and cap lines, straight runs to 15-degree angles, widths to the first stroke, and ends onto the strokes they reach. Free ends lash out into needles. How you finish picks the end: flick off quickly for a needle, pause a moment before lifting for a blunt end.',
    '<path d="M3 22 H11 L16 9 L21 22 H29" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="miter"/><path d="M16 9 L16 2 M3 22 L0 22 M29 22 L32 22" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M2 28 H30" stroke="currentColor" stroke-width="0.8" stroke-dasharray="2 2"/>'],
  ['marble', 'Marble', 'Marbled ink web: the stroke is a river of heavy ink, and rounded cells grow around it, small and inky near the line, larger with hairline walls further out. Ink pools where cells meet; Marble strokes that come near each other share one web.',
    '<path d="M3 22 Q12 14 29 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><ellipse cx="9" cy="10" rx="4.5" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="20" cy="6" rx="3.6" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="14" cy="25" rx="5" ry="3.4" fill="none" stroke="currentColor" stroke-width="1.1"/><ellipse cx="25" cy="20" rx="4" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.1"/>'],
];
// Blaydz's "variations" are its Precise switch: off (the stroke is smoothed and settled) or on (kept where drawn)
const BLAYDZ_MODES = [
  ['free', 'Blaydz', 'Smoothed and settled, the way the original draws.', '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/>'],
  ['precise', 'Precise', 'Kept exactly where you draw it. For tracing a picture.', '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M24 18 V30 M18 24 H30" stroke="currentColor" stroke-width="1.2"/>'],
];
const SIGIL_VARIANTS = {
  thorn: [
    ['spike', 'Spike', 'Short and straight.', '<path d="M4 22 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M9 22 L11 9 M17 22 L19 7 M24 22 L26 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
    ['hook', 'Hook', 'Thin arcs that curve back.', '<path d="M4 22 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M8 22 Q10 10 18 9 M17 22 Q19 12 27 11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
    ['cross', 'Cross', 'A spike on each side.', '<path d="M4 16 H28" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M10 16 L12 5 M10 16 L12 27 M21 16 L23 5 M21 16 L23 27" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ],
  scroll: [
    ['hook', 'Hook', 'An open hooked end.', '<path d="M4 24 Q14 22 20 14 Q24 6 28 10 Q30 14 26 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
    ['spiral', 'Spiral', 'A tighter, full curl.', '<path d="M4 24 Q13 22 18 15 Q22 6 28 10 Q31 16 25 18 Q20 17 22 13 Q25 11 26 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'],
    ['pair', 'Pair', 'Two curls from one point.', '<path d="M4 26 Q16 24 28 12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M15 22 Q17 14 13 13 Q10 14 12 17 M15 22 Q9 20 7 15 Q8 11 11 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'],
  ],
  web: [
    ['lobes', 'Lobes', 'Fat bridges, round holes.', '<path d="M3 9 H29 M3 23 H29" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M9 9 Q7 16 9 23 M17 9 Q15 16 17 23 M25 9 Q23 16 25 23" fill="none" stroke="currentColor" stroke-width="2.4"/>'],
    ['cells', 'Cells', 'Even dividers, a finial outside each.', '<path d="M3 12 H29 M3 24 H29" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M8 4 V24 M16 4 V24 M24 4 V24" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
    ['membrane', 'Membrane', 'Hair-thin bridges, stretched holes.', '<path d="M3 9 H29 M3 23 H29" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7 9 Q4 16 7 23 M12 9 Q9 16 12 23 M17 9 Q14 16 17 23 M22 9 Q19 16 22 23 M27 9 Q24 16 27 23" fill="none" stroke="currentColor" stroke-width="0.8"/>'],
  ],
};
const sigilLabel = () => {
  const s = SIGIL_STYLE_LIST.find(x => x[0] === ui.sigilStyle), v = SIGIL_VARIANTS[ui.sigilStyle] && SIGIL_VARIANTS[ui.sigilStyle].find(x => x[0] === ui.sigilVar[ui.sigilStyle]);
  if (s && ui.sigilStyle === 'blade') return s[1] + (ui.precise ? ' · Precise' : '');
  return s ? s[1] + (v ? ' · ' + v[1] : '') : '';
};
/* ----- Switcher previews: worked out in idle time, kept between sessions ----- */
// A preview is a small drawing made with the real engine, and some take a second (Snap). So they are worked out ahead:
// in idle time (only once the pointer and the keys have been still PV_STILL ms, so drawing and scrolling never wait on
// them), and kept in localStorage under a key made of everything that shapes them: the engine and data the stroke's lock
// draws with (a fork is never kept: it can change under the same id), the brush's graph, the style / variation / growth,
// the Snap brain, and the code that draws them. The stored form is toD()'s path text, which is what gets painted anyway.
// Kept in IndexedDB (database typegen-cache, one record): previews and brush pictures run to megabytes, more than
// localStorage (which also holds the font) should carry. Loaded once at startup into pvStore; until then nothing counts
// as ready and the warm-up waits for it. pvCost: how long each warm-up job took last time (a slow one waits for a longer
// stillness, see warmStep). Previews kept in localStorage by the version before are moved over once.
const PV_LEGACY = 'typegen.previews.v1', PV_MAX = 6e6, PV_STILL = 600, PV_STILL_SLOW = 2000, PV_SLOW_MS = 150;
let pvStore = {}, pvCost = {}, pvLoaded = false, pvSaveTimer = 0, pvCode = '';
const pvDb = () => new Promise((ok, no) => {
  const r = indexedDB.open('typegen-cache', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
(async function pvOpen() {
  try {
    const db = await pvDb();
    const rec = await new Promise((ok, no) => { const q = db.transaction('kv').objectStore('kv').get('previews'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
    if (rec && typeof rec === 'object') { pvStore = Object.assign(rec.items || {}, pvStore); pvCost = Object.assign(rec.cost || {}, pvCost); }
    db.close();
  } catch (e) { /* no IndexedDB (private window): previews live for this session only */ }
  try {
    const old = localStorage.getItem(PV_LEGACY);
    if (old) { const o = JSON.parse(old); if (o && typeof o === 'object') for (const k in o) if (!(k in pvStore)) pvStore[k] = o[k]; localStorage.removeItem(PV_LEGACY); pvSave(); }
  } catch (e) { /* nothing to move */ }
  pvLoaded = true;
})();
const pvLoad = () => pvStore;
// written at most 1 s after the first change not yet kept (a run of new previews does not keep postponing it), and when
// the page goes away
function pvSave() {
  if (pvSaveTimer) return;
  pvSaveTimer = setTimeout(pvWrite, 1000);
}
addEventListener('pagehide', () => { if (pvSaveTimer) pvWrite(); });
async function pvWrite() {
  clearTimeout(pvSaveTimer); pvSaveTimer = 0;
  let size = 0;
  for (const k in pvStore) size += k.length + JSON.stringify(pvStore[k]).length;
  for (const k of Object.keys(pvStore)) { if (size <= PV_MAX) break; size -= k.length + JSON.stringify(pvStore[k]).length; delete pvStore[k]; }   // oldest first
  try {
    const db = await pvDb();
    await new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put({ items: pvStore, cost: pvCost }, 'previews'); t.oncomplete = ok; t.onerror = () => no(t.error); });
    db.close();
  } catch (e) { /* storage full or unavailable: kept in memory for this session */ }
}
// the key part saying who draws the stroke: its locked engine + data, or the live code; null = do not keep (a fork)
function pvWho(st, b) {
  const k = Locks.keyOf(st, [b]), l = k && font.locks && Object.prototype.hasOwnProperty.call(font.locks, k) && !(font.unlocked && font.unlocked[k]) ? font.locks[k] : null;
  if (l) return /^fork-/.test(String(l.engine)) ? null : l.engine + '+' + l.data;
  const c = Locks.current();
  return c.engine.id + '+' + c.data.id;
}
// kept only when it was drawn by the engine its key names: not while a lock's engine is still loading or is missing
// (its strokes are then drawn by the live code, as a fallback)
function pvDrewTrue(b, st) {
  if (Locks.pending && Locks.pending()) return false;
  const k = Locks.keyOf(st, [b]), l = k && font.locks && Object.prototype.hasOwnProperty.call(font.locks, k) && !(font.unlocked && font.unlocked[k]) ? font.locks[k] : null;
  return !l || !!Locks.engineFor(l.engine, l.data);
}
function pvKey(b, st, rest) {
  const who = pvWho(st, b);
  if (!who) return null;
  if (!pvCode) pvCode = Locks.hash(sigilPreviewD.toString() + previewInk.toString() + toD.toString());
  const meta = (window.SNAP_BRAIN_TRAINED && window.SNAP_BRAIN_TRAINED.meta) || {};
  return [pvCode, who, Locks.hash(JSON.stringify([b.nodes, b.links])), rest, snapBrain.on ? 1 : 0, meta.steps || 0, meta.memories || 0].join('|');
}

// A small fixed drawing (a carrier, a blade leaving it, a stroke alongside) in the given style, for the card's picture.
// sigilPreviewD(b, style, variant) -> the drawing as path text (worked out, or from memory / the stored previews);
// sigilPreviewReady() says whether that is instant; sigilPreview() paints it into a canvas.
const sigilSamples = new Map();
const sigilMemKey = (b, style, variant) => b.id + '|' + style + '|' + variant + '|' + ui.sigilGrow;
function sigilPreviewReady(style, variant, b = flowBrush()) {
  if (!b || sigilSamples.has(sigilMemKey(b, style, variant))) return true;
  if (!pvLoaded) return false;
  const pk = pvKey(b, sigilProbe(b, style, variant), sigilRest(style, variant));
  return !!(pk && Object.prototype.hasOwnProperty.call(pvLoad(), pk));
}
// one stroke as the preview draws it, for its lock key (all three strokes share it)
const sigilProbe = (b, style, variant) => { const sty = BR.SIGIL_STYLES[style] ? [style, variant, ui.sigilGrow].join('|') : ''; return { brush: b.id, ...(sty ? { sty } : {}), ...(style === 'precise' || (style === 'blade' && variant === 'precise') ? { pc: 1 } : {}) }; };
// what else shapes it: the style, variation, growth, and the font's guide lines (Snap draws on its own fixed ones)
const sigilRest = (style, variant) => style + '|' + variant + '|' + ui.sigilGrow + '|' + (style === 'snap' ? '' : JSON.stringify(font.metrics));
function sigilPreview(cvs, style, variant) {
  const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height, b = flowBrush();
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  if (!b) return;
  const d = sigilPreviewD(b, style, variant);
  const k = Math.min(W / 12, H / 6.4);
  g.save(); g.scale(k, k); g.fillStyle = '#111'; g.fill(new Path2D(d), 'nonzero'); g.restore();
}
function sigilPreviewD(b, style, variant) {
  const key = sigilMemKey(b, style, variant);
  let d = sigilSamples.get(key);
  if (d !== undefined) return d;
  const pk = pvKey(b, sigilProbe(b, style, variant), sigilRest(style, variant)), store = pvLoad();
  if (pk && Object.prototype.hasOwnProperty.call(store, pk)) { d = store[pk]; sigilSamples.set(key, d); return d; }
  let out = [];
  {
    try {
      const sty = BR.SIGIL_STYLES[style] ? [style, variant, ui.sigilGrow].join('|') : '', line = (f, n = 40) => { const p = []; for (let i = 0; i <= n; i++) p.push(...f(i / n)); return p; };
      const drawn = [
        line(t => [1 + t * 10, 4.6 - Math.sin(t * Math.PI) * 2.2 - t * 0.6]),
        line(t => [4.2 + t * 2.6, 2.75 - t * 2.1 + Math.sin(t * Math.PI) * 0.35], 24),
        line(t => [2.2 + t * 7.6, 5.75 - Math.sin(t * Math.PI) * 1.35 - t * 0.5], 34),
      ].map((pts, i) => ({ w: style === 'bramble' || style === 'spire' ? [0.8, 0.8, 0.38][i] : style === 'marble' ? 0.3 : style === 'snap' ? 0.7 : 0.42, pts, s: 1, seed: 11 + i, brush: b.id, ...(sty ? { sty } : {}), ...(style === 'precise' || (style === 'blade' && variant === 'precise') ? { pc: 1 } : {}) }));
      // (Snap and Marble are drawn coarsely: their snapped blades and webs are the slow ones)
      out = previewInk(drawn.map(st => (style === 'snap' ? { ...st, amount: ui.sigilGrow } : st)), [b], { quick: style === 'snap' || style === 'marble', budget: 3e5, metrics: style === 'snap' ? { ascent: 99, descent: 99, cap: 99, xh: 99 } : font.metrics, brain: style === 'snap' ? brainUse() : null });
    } catch (err) { out = []; }
  }
  d = toD(out);
  sigilSamples.set(key, d);
  if (pk && out.length && pvDrewTrue(b, sigilProbe(b, style, variant))) { store[pk] = d; pvSave(); }   // (a failed or fallback drawing is not kept)
  return d;
}
function sigilHudOpen(sub) {
  if (tool !== 'brush' || !flowBrush()) return false;
  const bid = flowBrush().id, styleName = id => (SIGIL_STYLE_LIST.find(x => x[0] === id) || [])[1] || id;
  const keys = 'scroll to switch<br><kbd>Tab</kbd> style &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> variation';
  const sty = ui.sigilStyle, name = (SIGIL_STYLE_LIST.find(x => x[0] === sty) || SIGIL_STYLE_LIST[0])[1], vars = SIGIL_VARIANTS[sty];
  if (!sub) wingHud = { key: 'sigil', title: 'Cyber sigil style', list: SIGIL_STYLE_LIST, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, id, ui.sigilVar[id] || ''), ready: id => sigilPreviewReady(id, ui.sigilVar[id] || ''),
    idx: Math.max(0, SIGIL_STYLE_LIST.findIndex(x => x[0] === sty)), pick: id => { ui.sigilStyle = id; hudPicked(); } };
  else if (sty === 'blade') wingHud = { key: 'sigilvar', title: name + ': Precise', list: BLAYDZ_MODES, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, 'blade', id), ready: id => sigilPreviewReady('blade', id),
    idx: ui.precise ? 1 : 0, pick: id => { ui.precise = id === 'precise'; hudPicked(); } };
  else if (vars) wingHud = { key: 'sigilvar', title: name + ' variation', list: vars, g: 'sigil', keys, preview: (cvs, id) => sigilPreview(cvs, sty, id), ready: id => sigilPreviewReady(sty, id),
    idx: Math.max(0, vars.findIndex(x => x[0] === ui.sigilVar[sty])), pick: id => { ui.sigilVar[sty] = id; hudPicked(); } };
  else wingHud = { key: 'sigilvar', title: name + ' variation', list: [['', 'No variations', name + ' has no variations. Press Shift for its styles.', '']], g: 'sigil', keys,
    preview: cvs => sigilPreview(cvs, sty, ''), idx: 0, pick: () => {} };
  wingHud.cats = [['sigil', 'Style', () => sigilHudOpen(false)], ['sigilvar', 'Variation', () => sigilHudOpen(true)]];
  wingHudDraw();
  sigilWarm();
  return true;
}
function ribHudOpen(sub) {
  if (tool !== 'brush' || !ui.nib.startsWith('brush:') || !ribOf(ui.nib.slice(6))) return false;
  const keys = 'scroll to switch<br><kbd>Tab</kbd> style &nbsp; <kbd>Shift</kbd><kbd>Tab</kbd> mode', bid = ui.nib.slice(6);
  if (!sub) wingHud = { key: 'rib', title: 'Ribcage spine', list: RIB_STYLES, g: 'rib', keys,
    preview: (cvs, id) => ribPreview(cvs, id === 'bands' ? 'bands' : RW.styFor(+id.slice(1), ui.ribRib)), idx: Math.max(0, RIB_STYLES.findIndex(x => x[0] === ribCur())), pick: ribPick };
  else if (ribIsLoop(ui.ribStyle)) wingHud = { key: 'ribmode', title: 'Ribs', list: RIB_RIBS, g: 'rib', keys, preview: (cvs, id) => ribPreview(cvs, RW.styFor(ui.ribCol, +id.slice(1))),
    idx: ui.ribRib, pick: id => { ui.ribRib = +id.slice(1) || 0; } };
  else wingHud = { key: 'ribmode', title: 'Bands mode', list: [['', 'No modes', 'Bands has no modes. Press Shift for the styles.', '']], g: 'rib', keys,
    preview: cvs => ribPreview(cvs, 'bands'), idx: 0, pick: () => {} };
  wingHud.cats = [['rib', 'Style', () => ribHudOpen(false)], ['ribmode', 'Mode', () => ribHudOpen(true)]];
  wingHudDraw();
  return true;
}

// --- hold a key and scroll: the switcher ---
//   Tab            the piece in hand
//   Shift + Tab    the type of that piece: its armour cut, wing layout or vent shape; for a blade, its look
//   Alt + `        the vent shape (the key above Tab; Alt + Tab itself belongs to Windows and never reaches the app)
// While the key is down a row of choices shows above the strip, the one in hand lit and its animation playing.
// Scroll to move along the row, or click one; let the key go to carry on drawing.
var wingHud = null;                      // { key, title, list, g, idx, pick }
function wingHudOpen(group) {
  const b = wingBrush();
  if (!b || tool !== 'brush') return false;
  hideWingTip();
  const p = BR.paramsOf(BR.wingNode(b)), look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
  const blade = !['wing', 'panel', 'vents', 'strut', 'joint'].includes(ui.wing);
  const G = group === 'vent' || (group === 'sub' && ui.wing === 'vents') ? { title: 'Vent shape', list: WING_VENTS, g: 'vent', cur: p.vent, pick: id => wingSet({ vent: id }) }
    : group === 'sub' && ui.wing === 'wing' ? { title: 'Wing layout', list: WING_DESIGNS, g: 'design', cur: p.wing, pick: id => wingSet({ wing: id }) }
    : group === 'sub' && ui.wing === 'panel' ? { title: 'Armour cut', list: WING_PANELS, g: 'cut', cur: p.panel, pick: id => wingSet({ panel: id }) }
    : group === 'sub' && blade ? { title: 'Look', list: WING_LOOKS, g: 'look', cur: look ? look[0] : null, pick: id => wingSet(WING_LOOKS.find(x => x[0] === id)[4]) }
    : { title: 'Piece', list: WING_ELS, g: 'piece', cur: ui.wing, pick: id => { ui.wing = id; draw(); } };
  // the tabs along the top: the piece, its type (when it has one), the vents
  const subName = ui.wing === 'wing' ? 'Wing layout' : ui.wing === 'panel' ? 'Armour cut' : blade ? 'Look' : null;
  const key = G.title === 'Vent shape' ? 'vent' : G.title === 'Piece' ? 'piece' : 'sub';
  wingHud = { ...G, key, idx: Math.max(0, G.list.findIndex(x => x[0] === G.cur)),
    cats: [['piece', 'Piece', () => wingHudOpen('piece')], subName && ['sub', subName, () => wingHudOpen('sub')], ['vent', 'Vents', () => wingHudOpen('vent')]].filter(Boolean) };
  wingHudDraw();
  return true;
}
// Clicking anywhere in the card keeps it open after the key is let go (pinned): Esc, Enter, a tap on Tab or a click
// outside closes it. Shift (or Left / Right) moves to the next tab while it is open, held or pinned.
var wingHudPinned = false;
// Double tap and hold (tap the key, then press and hold it again straight away) opens the card pinned: it stays when
// the key is let go, as if it had been clicked.
const TAP_MS = 250, DOUBLE_MS = 350;
let hudTabDownAt = -1e9, hudTabTapAt = -1e9;
function tabDouble(e) {
  hudTabDownAt = e.timeStamp;
  if (e.timeStamp - hudTabTapAt > DOUBLE_MS || !wingHud) return;
  hudTabTapAt = -1e9;
  wingHudPinned = true;
  const el = $('#wingHud'); el.classList.add('pinned'); el.querySelector('.wh-keys').innerHTML = wingHudKeys(wingHud);
}
function wingHudClose() {
  wingHudPinned = false;
  if (!wingHud) return;
  wingHud = null;
  const el = $('#wingHud');
  if (el) { el.hidden = true; el.classList.remove('pinned'); }
}
function wingHudCat(d) {
  const h = wingHud;
  if (!h || !h.cats || h.cats.length < 2) return;
  const n = h.cats.length, i = Math.max(0, h.cats.findIndex(c => c[0] === h.key));
  h.cats[((i + d) % n + n) % n][2]();
}
// Each preview is drawn once and kept, so the first pass through a list should not wait on it: the previews are drawn
// ahead of time, one per idle moment (warmQueue), and only once the pointer, wheel and keys have been still PV_STILL ms
// (a preview can take a second, and must not land in the middle of a stroke or a scroll).
const hudWarmCvs = document.createElement('canvas'); hudWarmCvs.width = 40; hudWarmCvs.height = 22;
let lastInput = 0, warmQ = [], warmOn = false;
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
const onIdle = window.requestIdleCallback ? fn => requestIdleCallback(fn, { timeout: 3000 }) : fn => setTimeout(fn, 60);
// jobs: [{ ready() -> bool, run() }]; a new call puts its jobs first (the card in hand matters most), old ones after
function warmQueue(jobs) {
  warmQ = [...jobs, ...warmQ.filter(j => !jobs.some(n => n.id === j.id))];
  if (!warmOn) { warmOn = true; onIdle(warmStep); }
}
function warmStep() {
  if (!pvLoaded) { setTimeout(() => onIdle(warmStep), 50); return; }      // (what was kept may already hold them)
  while (warmQ.length && warmQ[0].ready()) warmQ.shift();
  if (!warmQ.length) { warmOn = false; return; }
  // a job that took long last time (Snap's preview: a second or more) waits for a longer stillness: it cannot be cut
  // short once started, so it should start when the hand has clearly stopped
  const cost = pvCost[warmQ[0].id], need = warmQ[0].still || (cost === undefined || cost > PV_SLOW_MS ? PV_STILL_SLOW : PV_STILL), still = performance.now() - lastInput;   // (never timed yet: treated as slow; a job for the card in hand says its own)
  if (still < need) { setTimeout(() => onIdle(warmStep), need - still + 20); return; }
  const job = warmQ.shift(), t0 = performance.now();
  // (a job handed to the picture worker - app-pvwork.js - answers later with the time the page itself spent on it: that
  //  is its cost here, and the next job waits for it, one at a time as before)
  const done = ms => { const took = Math.round(ms); if (took !== pvCost[job.id]) { pvCost[job.id] = took; pvSave(); } onIdle(warmStep); };
  let r = null;
  try { r = job.run(); } catch (err) { /* left for when it is asked for */ }
  if (r && typeof r.then === 'function') r.then(x => done(x && typeof x.ms === 'number' ? x.ms : performance.now() - t0), () => done(performance.now() - t0));
  else done(performance.now() - t0);
}
function hudWarm(h) {
  if (!h.preview) return;
  warmQueue(h.list.map(x => x[0]).filter((_, i) => i !== h.idx).map(id => ({
    id: h.key + ':' + id,
    ready: () => !!(h.ready && h.ready(id)) || (!h.ready && h._done && h._done.has(id)),
    run: () => pvOffload(() => h.preview(hudWarmCvs, id), { text: h.g === 'sigil' }).then(x => { if (x.drawn) (h._done || (h._done = new Set())).add(id); return x; }),
  })));
}
// The Cyber sigil previews for every brush that has them, from the start: by the time Tab is first held they are there.
function sigilWarm() {
  const jobs = [];
  for (const b of font.brushes) {
    if (!b.nodes.some(n => n.type === 'flow')) continue;
    const add = (style, variant) => jobs.push({ id: 'sigil:' + b.id + ':' + style + ':' + variant, ready: () => sigilPreviewReady(style, variant, b), run: () => pvOffload(() => sigilPreviewD(b, style, variant), { text: true }) });
    const cur = SIGIL_STYLE_LIST.find(x => x[0] === ui.sigilStyle) ? ui.sigilStyle : 'blade';
    for (const [id] of [...SIGIL_STYLE_LIST].sort((x, y) => (y[0] === cur) - (x[0] === cur) || (x[0] === 'snap') - (y[0] === 'snap'))) add(id, ui.sigilVar[id] || '');   // the one in hand first, Snap (the slow one) last
    for (const [id] of BLAYDZ_MODES) add('blade', id);
  }
  warmQueue(jobs);
}
setTimeout(sigilWarm, 800);                    // (after boot: app-boot.js runs once every app file is in)
// a pick made on the card: the strip and the canvas follow once per frame, however fast the wheel turns
let hudSyncReq = 0;
function hudPicked() { if (!hudSyncReq) hudSyncReq = requestAnimationFrame(() => { hudSyncReq = 0; syncBar(); draw(); }); }
// while a preview is being worked out: the card shows at once, with this where the picture goes
function pvPlaceholder(cvs) {
  const g = cvs.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, cvs.width, cvs.height);
  g.fillStyle = '#b8b8b8'; g.font = Math.round(cvs.height / 12) + 'px Inter, "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('drawing preview…', cvs.width / 2, cvs.height / 2);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
function wingHudStep(d) {
  if (!wingHud) return;
  const n = wingHud.list.length;
  wingHud.idx = ((wingHud.idx + d) % n + n) % n;
  wingHud.pick(wingHud.list[wingHud.idx][0]);
  wingHudDraw();
}
// The card opens beside the pointer, where the eye already is: a vertical list of the choices on the left, the one in
// hand lit, and its animation with a line of text on the right. It stays where it opened while you scroll.
var wingMouse = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointermove', e => { wingMouse = { x: e.clientX, y: e.clientY }; }, true);
const wingHudKeys = h => {
  const worn = switchSkinKeys(); if (worn) return worn;      // (app-switchskin.js: the Arcade skin)
  const cats = h.cats && h.cats.length > 1;
  return wingHudPinned
    ? 'scroll or <kbd>↑</kbd><kbd>↓</kbd> to switch' + (cats ? '<br><kbd>Shift</kbd> next tab' : '') + '<br><kbd>Esc</kbd> or <kbd>Tab</kbd> to close'
    : 'scroll to switch' + (cats ? ' &nbsp; <kbd>Shift</kbd> next tab' : '') + '<br>click to keep it open<br>let <kbd>Tab</kbd> go to draw';
};
function wingHudDraw() {
  let el = $('#wingHud');
  const fresh = !el || el.hidden;
  if (!el) {
    el = document.createElement('div'); el.id = 'wingHud'; el.className = 'ui';
    el.innerHTML = '<div class="wh-list"></div><div class="wh-side"><div class="wh-title"></div><canvas width="400" height="224"></canvas><div class="wh-name"></div><p></p><div class="wh-keys"></div></div>';
    document.body.append(el);
  }
  const h = wingHud, cur = h.list[h.idx], cats = h.cats && h.cats.length > 1 ? h.cats : null;
  el.hidden = false;
  el.classList.toggle('pinned', wingHudPinned);
  const title = el.querySelector('.wh-title');
  title.replaceChildren();
  title.classList.toggle('wh-cats', !!cats);
  if (cats) for (const [id, label, go] of cats) {
    const b = document.createElement('button');
    b.textContent = label; b.className = id === h.key ? 'on' : '';
    b.onclick = () => { if (id !== h.key) go(); };
    title.append(b);
  } else title.textContent = h.title;
  el.querySelector('.wh-name').textContent = cur[1];
  el.querySelector('p').textContent = cur[2];
  el.querySelector('.wh-keys').innerHTML = wingHudKeys(h);
  if (h._warmed !== true) { h._warmed = true; hudWarm(h); }
  const list = el.querySelector('.wh-list');
  if (list._of !== h.list) {                             // built once per list; a scroll step only moves the lit one
    list._of = h.list;
    list.replaceChildren();
    h.list.forEach(([id, name, , svg], i) => {
      const bt = document.createElement('button');
      bt.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
      bt.onclick = () => { const H = wingHud; if (!H) return; H.idx = i; H.pick(H.list[i][0]); wingHudDraw(); };
      list.append(bt);
    });
  }
  [...list.children].forEach((bt, i) => { bt.className = i === h.idx ? 'on' : ''; });
  switchSkinDraw(el, h, fresh);                          // the Arcade skin, when it is on (app-switchskin.js)
  if (fresh) {                                           // placed once, beside the pointer, kept on screen
    const { width: w, height: hh } = el.getBoundingClientRect();
    el.style.left = (wingMouse.x + 18 + w <= innerWidth - 8 ? wingMouse.x + 18 : Math.max(8, wingMouse.x - 18 - w)) + 'px';
    el.style.top = clamp(wingMouse.y - hh / 2, BAR_H + 8, innerHeight - hh - 8) + 'px';
  }
  const on = list.querySelector('.on');
  if (on) list.scrollTop = clamp(on.offsetTop - list.clientHeight / 2 + on.offsetHeight / 2, 0, list.scrollHeight);
  const cvs = el.querySelector('.wh-side canvas'), stamp = {};
  el._stamp = stamp;
  if (h.preview) {
    if (!h.ready || h.ready(cur[0])) { h.preview(cvs, cur[0]); return; }
    // not worked out yet: the card goes up now, the picture follows once it is on screen, the wheel and keys have rested
    // a moment (scrolling straight past a slow one never waits on it), and it is still the one in hand
    pvPlaceholder(cvs);
    const id = cur[0], wanted = () => wingHud === h && el._stamp === stamp && !el.hidden && h.list[h.idx][0] === id;
    const later = () => {
      if (!wanted()) return;
      const rest = performance.now() - lastInput;
      if (rest < 250) { setTimeout(later, 260 - rest); return; }
      // (worked out by the picture worker: the card stays live meanwhile, and the picture is painted here only if this
      //  is still the one in hand when it comes back)
      pvOffload(real => h.preview(real && wanted() ? cvs : hudWarmCvs, id), { text: h.g === 'sigil' }).catch(() => { /* the placeholder stays */ });
    };
    requestAnimationFrame(() => setTimeout(later, 0));
    return;
  }
  wingPlay(cvs, { g: h.g, id: cur[0] }, () => wingHud === h && el._stamp === stamp && !el.hidden);
}
// These listeners run before the app's own key handling, and keep Tab from opening the glyph picker while the wing
// blade brush is in hand.
addEventListener('keydown', e => {
  if (e.target.matches?.('input, select, textarea') || document.querySelector('dialog[open]')) return;      // (a question box is up: it owns the keys)
  if (brushHud) return;                                    // the brush catalogue owns the keyboard while it is up
  if (!wingHud && kbdNav(e)) return;                       // a control has focus: Tab moves on from it (a11y.js)
  if (modeHook('ownsPlainKeys')) return;                   // (a mode whose view owns the keys, the 3D mode: no Switcher, no glyph peek)
  const ventKey = e.code === 'Backquote' && e.altKey, tab = e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey;
  if (wingHud) {                                           // the card is up, held or pinned
    const own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Escape' || e.key === 'Enter') { own(); wingHudClose(); return; }
    if (e.key === 'Shift') { own(); if (!e.repeat) wingHudCat(1); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { own(); wingHudCat(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { own(); wingHudStep(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (tab || ventKey) {
      own();
      if (e.repeat) return;
      if (wingHudPinned) { wingHudClose(); hudTabTapAt = -1e9; return; }   // a tap on Tab puts a pinned card away (and is not half a double tap)
    }
  }
  if (!ventKey && !tab) return;
  if (tab && tool === 'brush' && flowBrush()) {            // Cyber sigil: the Switcher (its styles); with Shift, the Variant Switcher
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && sigilHudOpen(e.shiftKey)) tabDouble(e);
    return;
  }
  if (tab && tool === 'brush' && brushId() === 'tatreez' && typeof tzHudOpen === 'function') {   // Tatreez: the motif categories; with Shift, the motifs (app-tatreez.js)
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && tzHudOpen(e.shiftKey)) tabDouble(e);
    return;
  }
  if (tab && !wingBrush() && tool === 'brush' && ui.nib.startsWith('brush:') && ribOf(ui.nib.slice(6))) {   // Ribcage: its styles
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && ribHudOpen(e.shiftKey)) tabDouble(e);
    return;
  }
  if (tab && !wingBrush() && tool === 'brush' && !inFont()) {   // a brush without styles says so (Font: Tab shows the glyphs)
    e.preventDefault(); e.stopImmediatePropagation();
    const b = ui.nib.startsWith('brush:') && font.brushes.find(x => x.id === ui.nib.slice(6));
    if (!e.repeat) toast(`${b ? b.name : 'This brush'} has no styles to switch. Hold B for the other brushes`);
    return;
  }
  if (!wingBrush() || tool !== 'brush') return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat) return;
  if (wingHudOpen(ventKey ? 'vent' : e.shiftKey ? 'sub' : 'piece')) tabDouble(e);
}, true);
addEventListener('keyup', e => {
  if (!wingHud) return;
  if (e.key === 'Tab' || e.code === 'Backquote' || (e.key === 'Alt' && wingHud.key === 'vent')) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key !== 'Alt' && e.timeStamp - hudTabDownAt < TAP_MS) hudTabTapAt = e.timeStamp;   // a short press: the first half of a double tap
    if (!wingHudPinned) wingHudClose();
  }
}, true);
addEventListener('pointerdown', e => {
  if (!wingHud) return;
  if (e.target.closest?.('dialog')) return;
  if (e.target.closest?.('#wingHud')) {                  // pin it, without redrawing what is about to be clicked
    if (!wingHudPinned) { wingHudPinned = true; const el = $('#wingHud'); el.classList.add('pinned'); el.querySelector('.wh-keys').innerHTML = wingHudKeys(wingHud); }
    return;
  }
  if (wingHudPinned) wingHudClose();                       // a click outside puts a pinned card away
}, true);
addEventListener('wheel', e => {
  if (!wingHud) return;
  if (wingHudPinned && !e.target.closest?.('#wingHud')) return;   // pinned: the wheel only switches over the card
  e.preventDefault(); e.stopImmediatePropagation();
  wingHudStep(e.deltaY > 0 ? 1 : -1);
}, { capture: true, passive: false });
addEventListener('blur', () => { if (!wingHudPinned) wingHudClose(); });

/* ----- hold B: every brush, each with a picture of what it is for ----- */
// A tap on B is still "the brush tool". Held a moment longer it opens this card beside the pointer: the three plain
// nibs and every brush of the project, each drawn by itself on a small sample so you can see what it is for.
// Scroll to move through them (the brush changes as you go), or click one; let B go to carry on.
const BRUSH_USES = {
  round: 'An even line. Plain lettering, quick sketches.',
  ink: 'Thick where the hand slows, thin where it speeds up. Ink lettering.',
  flat: 'A broad nib held at an angle. Calligraphy.',
  liquid: 'Gooey lettering: lumpy strokes, soft joins, stray drops.',
  cybersigil: 'Tribal and cyber-sigil blades. Hold Tab for its styles: Blaydz (the original; Precise is its switch, Shift + Tab), Bramble, Spire, Marble and Snap.',
  pencil: 'Chunky hand-cut pencil letters; tap for a star. Colour comes from the Pencil material.',
  outlinesketch: 'Graffiti outline sketch: only the edge, in one thin pen line.',
  ribcage: 'One long stroke becomes ribs, claws and a holed spine.',
  signscript: 'Sign-painter script with a worn, printed edge.',
  sigil: 'Circuit-board artwork: traces on 45 degree runs, drilled pads.',
  ironwork: 'Wrought-iron gate work: bars, scrolls, rings, whole gates.',
  wingblade: 'Mecha wings: lances from shared hubs, armour, fins, cuts.',
  dotmatrix: 'Whatever you draw, redrawn as a screen of dots.',
  wildstyle: 'Graffiti blades: every straight run of a stroke a shard, with a block behind it.',
  thornlace: 'Gothic bone lace: spines, thorns and webs along a stroke.',
  tatreez: 'Palestinian cross-stitch: lines and motifs, stitch by stitch on a grid.',
};
function brushEntries() {
  return NIBS.map(([id, label]) => ({ key: id, name: label.split(' — ')[0], use: BRUSH_USES[id] || '', nib: id }))
    .concat(font.brushes.map(b => ({ key: 'brush:' + b.id, name: b.name, use: BRUSH_USES[b.id] || 'A brush built in the node editor.', brush: b })));
}
// One brush drawn on a 10 x 5.6 cell sample.
// Brush pictures are kept with the Switcher previews (pvStore), as the path text they are painted from: the ink and the
// holes cut out of it. The key: the picture code, who draws the brush (its lock) and the live engine (the iron and circuit
// pictures tidy their strokes with it), the brush's graph, the Snap brain, the guides. Wing pictures are animated scenes
// and are not kept.
let thumbCode = '';
function thumbKey(e) {
  if (!thumbCode) thumbCode = Locks.hash(brushThumb.toString() + brushThumbPaint.toString() + previewRun.toString() + previewInk.toString() + stackInk.toString() + partsOf.toString() + toD.toString() + strokeContours.toString());
  const c = Locks.current(), live = c.engine.id + '+' + c.data.id;
  if (e.nib) return ['thumb', thumbCode, 'nib', e.nib, live].join('|');
  const who = pvWho({ brush: e.brush.id }, e.brush);
  if (!who) return null;
  return ['thumb', thumbCode, who, live, Locks.hash(JSON.stringify([e.brush.nodes, e.brush.links])), snapBrain.on ? 1 : 0, JSON.stringify(font.metrics)].join('|');
}
const thumbKept = e => { if (!pvLoaded || (e.brush && BR.wingNode(e.brush))) return false; const k = thumbKey(e); return !!k && Object.prototype.hasOwnProperty.call(pvStore, k); };
function brushThumbPaint(g, k, ink, holes) {
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#111'; g.fill(new Path2D(ink), 'nonzero');
  if (holes) { g.globalCompositeOperation = 'destination-out'; g.fill(new Path2D(holes), 'nonzero'); g.globalCompositeOperation = 'source-over'; }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function brushThumb(cvs, e) {
  const g = cvs.getContext('2d'), k = cvs.width / 10;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cvs.width, cvs.height);
  const tk = e.brush && BR.wingNode(e.brush) ? null : thumbKey(e), kept = tk && pvLoaded && Object.prototype.hasOwnProperty.call(pvStore, tk) ? pvStore[tk] : null;
  if (kept) return brushThumbPaint(g, k, kept.o, kept.h);
  const curve = (P, n = 26) => { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push(u * u * u * P[0][0] + 3 * u * u * t * P[1][0] + 3 * u * t * t * P[2][0] + t * t * t * P[3][0], u * u * u * P[0][1] + 3 * u * u * t * P[1][1] + 3 * u * t * t * P[2][1] + t * t * t * P[3][1]); } return o; };
  const A = curve([[0.9, 4.4], [3.2, 0.2], [5.6, 5.6], [9.2, 1.3]]), B = curve([[4.3, 2.9], [5.2, 1.8], [6.2, 1.2], [7.4, 0.7]], 14), C = curve([[2.3, 2.6], [1.8, 1.9], [1.5, 1.4], [1.0, 1.0]], 10);
  const out = [], holes = [];
  try {
    if (e.nib) {
      for (const pts of [A, B]) { const st = { w: e.nib === 'flat' ? 0.8 : 0.55, pts, s: 1 }; if (e.nib === 'flat') { st.nib = 'flat'; st.a = -0.7; } if (e.nib === 'ink') st.pr = pts.filter((_, i) => i % 2 === 0).map((_, i, a) => 0.35 + 0.95 * Math.sin(Math.PI * i / (a.length - 1))); strokeContours(st, out); }
    } else if (BR.wingNode(e.brush)) {
      return wingScenePaint(cvs, { g: 'thumb' }, 1, e.brush);
    } else if (BR.ironNode(e.brush)) {
      const p = BR.paramsOf(BR.ironNode(e.brush)), mk = (kind, pts) => { const st = { w: 0.14, pts, s: 1, seed: 3, brush: e.brush.id }; if (kind) st.kind = kind; return st; }, done = [];
      for (const [kind, pts] of [['arch', [2.4, 0.5, 7.6, 5.2]], ['', [2.4, 3.9, 7.6, 3.9]], ['', [3.7, 3.9, 3.7, 1.4]], ['', [5.0, 3.9, 5.0, 0.8]], ['', [6.3, 3.9, 6.3, 1.4]], ['scroll', curve([[5.0, 5.2], [4.0, 5.1], [3.4, 4.9], [3.3, 4.4]], 12)], ['scroll', curve([[5.0, 5.2], [6.0, 5.1], [6.6, 4.9], [6.7, 4.4]], 12)]]) {
        const st = mk(kind, pts), plans = done.length ? BR.ironLayout(done.map(o => ({ p, st: o, pts: o.pts, pr: o.pr }))) : [];
        const tidy = BR.ironFinish(p, st, st.pts, plans);
        if (tidy && tidy.length) st.pts = tidy.flat();
        st.rt = 1; done.push(st);
      }
      out.push(...previewInk(done, [e.brush]));
    } else if (BR.circuitNode(e.brush)) {
      for (const pts of [[1.0, 4.4, 3.4, 4.4, 4.9, 2.9, 9.0, 2.9], [1.0, 1.2, 4.0, 1.2, 5.2, 2.4, 5.2, 2.9], [6.6, 2.9, 6.6, 4.6, 9.0, 4.6]]) {      // (each trace by itself: the sample shows a pad on every end)
        const parts = partsOf(previewRun([{ w: 0.24, pts, s: 1, rt: 1, seed: 3, brush: e.brush.id }], [e.brush]));
        out.push(...parts.ink); holes.push(...parts.cut);
      }
    } else {
      const parts = partsOf(previewRun([A, B, C].map((pts, i) => ({ w: 0.55, pts, s: 1, seed: 3 + i, brush: e.brush.id })), [e.brush], { budget: 4e5 }));
      out.push(...parts.ink); holes.push(...parts.cut);
    }
  } catch (err) { out.length = 0; }                      // a picture that cannot be drawn is left blank, never an error
  const ink = toD(out), cut = holes.length ? toD(holes) : '';
  if (tk && out.length && (e.nib || pvDrewTrue(e.brush, { brush: e.brush.id }))) { pvStore[tk] = { o: ink, h: cut }; pvSave(); }
  brushThumbPaint(g, k, ink, cut);
}
// The pictures are kept: each is drawn once, ahead of time, and only again when its brush has changed. Opening the
// card never waits for one; a picture that is out of date shows as it was and is replaced a moment later.
const brushThumbs = new Map();                        // key -> { cvs, sig }
let brushThumbJob = 0;
function brushThumbOf(e) {
  let t = brushThumbs.get(e.key);
  if (!t) { const cvs = document.createElement('canvas'); cvs.width = 300; cvs.height = 168; brushThumbs.set(e.key, t = { cvs, sig: null }); }
  return t;
}
function brushThumbWarm(list) {
  clearTimeout(brushThumbJob);
  let todo;
  try { todo = (list || brushEntries()).map(e => [e, e.nib || JSON.stringify(e.brush)]).filter(([e, sig]) => brushThumbOf(e).sig !== sig); } catch (err) { return; }
  // (a picture that takes real engine work goes to the picture worker, app-pvwork.js; the plain nibs, the wing, ironwork
  //  and circuit pictures and any picture already kept are quick and painted here at once)
  const draw1 = ([e, sig]) => {
    const t = brushThumbOf(e);
    if (e.nib || BR.wingNode(e.brush) || BR.ironNode(e.brush) || BR.circuitNode(e.brush) || thumbKept(e)) { t.sig = sig; brushThumb(t.cvs, e); return null; }
    return pvOffload(real => brushThumb(real ? t.cvs : pvwScratch(t.cvs), e), { text: true }).then(x => { if (x.drawn) t.sig = sig; return x; });
  };
  if (!list) {
    // the warm-up at startup goes through the shared queue: after what was kept is read, one picture per idle moment,
    // and only once the pointer and keys are still (2 s before one that was slow last time or is new: Ribcage's takes
    // over a second). Kept pictures (pvStore) are painted at once.
    warmQueue(todo.map(job => ({ id: 'thumb:' + job[0].key, ready: () => brushThumbOf(job[0]).sig === job[1] || thumbKept(job[0]), run: () => draw1(job) })));
    return;
  }
  // the card is up: kept pictures are painted at once; the rest go first in the queue and need only a short rest
  // (250 ms) of the pointer, wheel and keys, so the card answers while they come in
  const later = [];
  for (const job of todo) { if (thumbKept(job[0])) draw1(job); else later.push(job); }
  warmQueue(later.map(job => ({ id: 'thumb:' + job[0].key, still: 250, ready: () => brushThumbOf(job[0]).sig === job[1], run: () => draw1(job) })));
}
setTimeout(() => brushThumbWarm(), 400);
// The catalogue. Held, it works as before: scroll or click, let B go to draw. As soon as you type, click a tab, a star
// or the view switch, it stays open (pinned) until Esc, Enter, a click outside, or a click on a brush.
//   left:   All, Favourites, Recent, then one tab per family (with counts)
//   top:    a search box (just start typing), and large cards / compact rows
//   cards:  a star to keep a brush in Favourites; the last few you picked are kept in Recent
const BRUSH_FAMILIES = [
  ['pens', 'Pens', 'Plain nibs: marker, ink, calligraphy.'],
  ['lettering', 'Lettering', 'Brushes made for letters.'],
  ['ornament', 'Ornament', 'Sigils, ribs, circuits, iron work, lace, cross-stitch.'],
  ['mecha', 'Mecha', 'Hard-surface pieces.'],
  ['effects', 'Effects', 'Redraw what you draw.'],
  ['custom', 'Custom', 'Brushes you built in the node editor.'],
];
const BRUSH_FAMILY = {
  round: 'pens', ink: 'pens', flat: 'pens',
  liquid: 'lettering', signscript: 'lettering', pencil: 'lettering', outlinesketch: 'lettering', wildstyle: 'lettering',
  thornlace: 'ornament', tatreez: 'ornament', cybersigil: 'ornament', ribcage: 'ornament', sigil: 'ornament', ironwork: 'ornament',
  wingblade: 'mecha',
  dotmatrix: 'effects',
};
const familyOf = e => (e.brush && e.brush.family && BRUSH_FAMILIES.some(f => f[0] === e.brush.family) ? e.brush.family : BRUSH_FAMILY[e.brush ? e.brush.id : e.nib] || 'custom');
const CAT_KEY = 'typegen.brushCatalogue';
const catPrefs = (() => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(CAT_KEY)); } catch (err) { /* storage unavailable */ }
  s = s && typeof s === 'object' ? s : {};
  return { fav: Array.isArray(s.fav) ? s.fav : [], recent: Array.isArray(s.recent) ? s.recent : [], view: s.view === 'list' ? 'list' : 'grid',
    use: s.use && typeof s.use === 'object' ? s.use : {} };
})();
const catSave = () => { try { localStorage.setItem(CAT_KEY, JSON.stringify(catPrefs)); } catch (err) { /* storage unavailable */ } };
// One stroke drawn is one use. Saved a moment later, so a burst of strokes is one write.
let catUseTimer = 0;
function brushUsed(key) {
  catPrefs.use[key] = (catPrefs.use[key] || 0) + 1;
  clearTimeout(catUseTimer); catUseTimer = setTimeout(catSave, 800);
}
const usesOf = e => catPrefs.use[e.key] || 0;

var brushHud = null, brushHoldTimer = 0, bHeld = false;   // { all, shown, key, pinned, tab, q, start }; bHeld: B is down
const CAT_ICON = {
  grid: '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/></svg>',
  list: '<svg viewBox="0 0 16 16"><rect x="2" y="2.5" width="4" height="3" rx="0.8"/><rect x="2" y="10.5" width="4" height="3" rx="0.8"/><path d="M8 4h6M8 12h6"/></svg>',
  star: '<svg viewBox="0 0 16 16"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z"/></svg>',
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2L14 14"/></svg>',
};
// What the content shows: a list of sections, each [title, entries]. The order of every entry shown, de-duplicated, is
// what the wheel and the arrow keys step through.
function catSections(h) {
  const q = h.q.trim().toLowerCase();
  if (q) {
    const words = q.split(/\s+/);
    const score = e => {
      const fam = (BRUSH_FAMILIES.find(f => f[0] === familyOf(e)) || [])[1] || '', name = e.name.toLowerCase(), hay = (name + ' ' + e.use + ' ' + fam).toLowerCase();
      if (!words.every(w => hay.includes(w))) return -1;
      return (name.startsWith(q) ? 3 : 0) + (name.includes(q) ? 2 : 0) + (catPrefs.fav.includes(e.key) ? 1 : 0);
    };
    const hits = h.all.map(e => [e, score(e)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    return [['Results for “' + h.q.trim() + '”', hits]];
  }
  const byKey = k => h.all.find(e => e.key === k), favs = catPrefs.fav.map(byKey).filter(Boolean), rec = catPrefs.recent.map(byKey).filter(Boolean);
  if (h.tab === 'fav') return [['Favourites', favs]];
  if (h.tab === 'recent') return [['Recent', rec]];
  if (h.tab !== 'all') { const f = BRUSH_FAMILIES.find(x => x[0] === h.tab); return [[f ? f[1] : '', h.all.filter(e => familyOf(e) === h.tab)]]; }
  // All: the brushes you use most first, most strokes at the top; then favourites; then each family with what is
  // left, so no brush shows twice
  const seen = new Set(), take = list => list.filter(e => !seen.has(e.key) && seen.add(e.key));
  const used = h.all.filter(e => usesOf(e) > 0).sort((a, b) => usesOf(b) - usesOf(a)).slice(0, 8);
  const out = [['Most used', take(used)], ['Favourites', take(favs)]];
  for (const [id, name] of BRUSH_FAMILIES) out.push([name, take(h.all.filter(e => familyOf(e) === id))]);
  return out.filter(s => s[1].length);
}
function catPin() {
  const h = brushHud;
  if (!h || h.pinned) return;
  h.pinned = true;
  clearTimeout(brushHoldTimer);
  $('#brushHud').classList.add('pinned');
}
function catPick(e, close) {
  const h = brushHud;
  if (!h) return;
  h.key = e.key;
  ui.nib = e.key; setTool('brush'); if (e.brush) nodeUI.refresh();
  for (const c of $('#brushHud').querySelectorAll('.bh-card')) c.classList.toggle('on', c.dataset.key === e.key);
  $('#brushHud .bh-card.on')?.scrollIntoView({ block: 'nearest' });
  if (close) brushHudClose();
}
function catStep(d) {
  const h = brushHud, n = h.shown.length;
  if (!n) return;
  const i = h.shown.findIndex(e => e.key === h.key);
  catPick(h.shown[i < 0 ? (d > 0 ? 0 : n - 1) : ((i + d) % n + n) % n]);
}
function catRender() {
  const h = brushHud, el = $('#brushHud'), body = el.querySelector('.bh-body');
  el.classList.toggle('list', catPrefs.view === 'list');
  for (const b of el.querySelectorAll('.bh-view button')) b.classList.toggle('on', b.dataset.view === catPrefs.view);
  // tabs, with counts
  const counts = { all: h.all.length, fav: catPrefs.fav.filter(k => h.all.some(e => e.key === k)).length, recent: catPrefs.recent.filter(k => h.all.some(e => e.key === k)).length };
  for (const [id] of BRUSH_FAMILIES) counts[id] = h.all.filter(e => familyOf(e) === id).length;
  const tabs = el.querySelector('.bh-tabs');
  tabs.replaceChildren();
  const tabRow = (id, name, sep) => {
    if (id !== 'all' && id !== 'fav' && id !== 'recent' && !counts[id]) return;
    const b = document.createElement('button');
    b.className = (h.tab === id && !h.q.trim() ? 'on' : '') + (sep ? ' sep' : '');
    b.innerHTML = (id === 'fav' ? CAT_ICON.star : '') + '<span></span><i>' + counts[id] + '</i>';
    b.querySelector('span').textContent = name;
    b.onclick = () => { catPin(); h.tab = id; h.q = ''; el.querySelector('.bh-search input').value = ''; catRender(); };
    tabs.append(b);
  };
  tabRow('all', 'All'); tabRow('fav', 'Favourites'); tabRow('recent', 'Recent');
  BRUSH_FAMILIES.forEach(([id, name], i) => tabRow(id, name, i === 0));
  // content
  const secs = catSections(h);
  h.shown = []; const seen = new Set();
  for (const [, list] of secs) for (const e of list) if (!seen.has(e.key)) { seen.add(e.key); h.shown.push(e); }
  body.replaceChildren();
  if (!h.shown.length) {
    const p = document.createElement('div'); p.className = 'bh-empty';
    p.textContent = h.q.trim() ? 'No brush matches “' + h.q.trim() + '”.' : h.tab === 'fav' ? 'No favourites yet. Click the star on a brush to keep it here.' : 'Nothing here yet.';
    body.append(p);
  }
  for (const [title, list] of secs) {
    if (!list.length) continue;
    const head = document.createElement('div'); head.className = 'bh-sec'; head.textContent = title;
    const grid = document.createElement('div'); grid.className = 'bh-grid';
    for (const e of list) {
      const card = document.createElement('div'), fav = catPrefs.fav.includes(e.key);
      card.className = 'bh-card' + (e.key === h.key ? ' on' : '');
      card.dataset.key = e.key; card.title = e.name + ': ' + e.use + (usesOf(e) ? ' · ' + usesOf(e) + (usesOf(e) === 1 ? ' stroke' : ' strokes') : '');
      card.innerHTML = '<div class="bh-txt"><b></b><span></span></div><button class="bh-star' + (fav ? ' on' : '') + '" title="' + (fav ? 'Remove from' : 'Add to') + ' Favourites">' + CAT_ICON.star + '</button>';
      card.prepend(brushThumbOf(e).cvs);
      card.querySelector('b').textContent = e.name;
      card.querySelector('span').textContent = e.use;
      card.onclick = () => catPick(e, h.pinned);
      card.querySelector('.bh-star').onclick = ev => {
        ev.stopPropagation(); catPin();
        catPrefs.fav = fav ? catPrefs.fav.filter(k => k !== e.key) : catPrefs.fav.concat(e.key); catSave(); catRender();
      };
      grid.append(card);
    }
    body.append(head, grid);
  }
  body.querySelector('.bh-card.on')?.scrollIntoView({ block: 'nearest' });
}
function brushHudOpen(pinned) {
  if (brushHud || wingHud) return;
  hideWingTip();
  const all = brushEntries();
  brushHud = { all, shown: [], key: ui.nib, start: ui.nib, pinned: false, tab: 'all', q: '' };   // always opens on All
  let el = $('#brushHud');
  if (!el) {
    el = document.createElement('div'); el.id = 'brushHud'; el.className = 'ui';
    el.innerHTML = '<div class="bh-head"><b>Brushes</b><label class="bh-search">' + CAT_ICON.search + '<input type="text" placeholder="Type to search" spellcheck="false"></label>'
      + '<div class="bh-view"><button data-view="grid" title="Large cards">' + CAT_ICON.grid + '</button><button data-view="list" title="Compact rows">' + CAT_ICON.list + '</button></div></div>'
      + '<div class="bh-main"><div class="bh-tabs"></div><div class="bh-body"></div></div>'
      + '<div class="bh-keys"><span class="held">scroll or click &nbsp;·&nbsp; let <kbd>B</kbd> go to draw &nbsp;·&nbsp; type to search</span><span class="pin"><kbd>↑</kbd><kbd>↓</kbd> move &nbsp; <kbd>Enter</kbd> pick &nbsp; <kbd>Esc</kbd> close</span></div>';
    document.body.append(el);
    const input = el.querySelector('.bh-search input');
    input.addEventListener('input', () => { if (!brushHud) return; catPin(); brushHud.q = input.value; catRender(); });
    input.addEventListener('focus', catPin);
    for (const b of el.querySelectorAll('.bh-view button')) b.onclick = () => { catPin(); catPrefs.view = b.dataset.view; catSave(); catRender(); };
    el.addEventListener('pointerdown', () => catPin());
  }
  el.classList.remove('pinned');
  el.querySelector('.bh-search input').value = '';
  el.hidden = false;
  catRender();
  brushThumbWarm(all);                                   // only the brushes that changed since their picture was drawn
  const w = el.offsetWidth, hh = el.offsetHeight;
  el.style.left = clamp(wingMouse.x - w / 2, 8, Math.max(8, innerWidth - w - 8)) + 'px';
  el.style.top = clamp(wingMouse.y - hh / 2, BAR_H + 8, Math.max(BAR_H + 8, innerHeight - hh - 8)) + 'px';
  if (pinned) { catPin(); el.querySelector('.bh-search input').focus(); }
}
function brushHudClose() {
  clearTimeout(brushHoldTimer); brushHoldTimer = 0;
  if (!brushHud) return;
  const h = brushHud;
  brushHud = null;
  if (ui.nib !== h.start || h.pinned) { catPrefs.recent = [ui.nib].concat(catPrefs.recent.filter(k => k !== ui.nib)).slice(0, 8); catSave(); }
  const el = $('#brushHud');
  if (el) { el.hidden = true; const i = el.querySelector('input'); if (document.activeElement === i) i.blur(); }
}
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;     // (a question box is up: it owns the keys)
  if (modeHook('ownsPlainKeys') && !brushHud) return;    // (a mode whose view owns the keys, the 3D mode: no brush catalogue)
  if (brushHud) {                                        // while the card is open it owns the keyboard
    const inSearch = e.target === $('#brushHud input');
    if (bHeld && e.code === 'KeyB') { e.preventDefault(); e.stopImmediatePropagation(); return; }   // the B that opened it, held or repeating: never typed
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (brushHud.q && inSearch) { e.target.value = ''; brushHud.q = ''; catRender(); } else brushHudClose(); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); const h = brushHud, cur = h.shown.find(x => x.key === h.key) || h.shown[0]; if (cur) catPick(cur, true); else brushHudClose(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      if (inSearch && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.stopImmediatePropagation(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); catPin();
      const cols = catPrefs.view === 'list' ? 1 : 4, d = e.key === 'ArrowDown' ? cols : e.key === 'ArrowUp' ? -cols : e.key === 'ArrowRight' ? 1 : -1;
      catStep(d); return;
    }
    if (inSearch) { e.stopImmediatePropagation(); return; }   // typing in the box: no app shortcuts
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1 && !(e.key.toLowerCase() === 'b' && !brushHud.pinned)) {   // start typing: pin and search
      e.preventDefault(); e.stopImmediatePropagation(); catPin();
      const input = $('#brushHud input');
      input.value += e.key; brushHud.q = input.value; input.focus(); catRender();
      return;
    }
    if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); const input = $('#brushHud input'); input.value = input.value.slice(0, -1); brushHud.q = input.value; input.focus(); catRender(); return; }
    if (e.key.toLowerCase() === 'b' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); }
    return;
  }
  if (e.key.toLowerCase() !== 'b' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.matches?.('input, select, textarea')) return;
  bHeld = true;
  if (e.shiftKey) { e.preventDefault(); brushHudOpen(true); return; }      // Shift + B: open it pinned, ready to search
  clearTimeout(brushHoldTimer);
  const dbl = e.timeStamp - bTapAt < DOUBLE_MS;
  bDownAt = e.timeStamp; bTapAt = -1e9;
  if (dbl) { brushHudOpen(); catPin(); return; }        // double tap and hold: open now, and keep it open
  brushHoldTimer = setTimeout(brushHudOpen, 150);        // a tap never gets this far: it is just "the brush tool"
}, true);
let bDownAt = -1e9, bTapAt = -1e9;
addEventListener('keyup', e => { if (e.code === 'KeyB') { bHeld = false; if (!brushHud && e.timeStamp - bDownAt < TAP_MS) bTapAt = e.timeStamp; } if (e.key.toLowerCase() === 'b') { clearTimeout(brushHoldTimer); if (brushHud && !brushHud.pinned) brushHudClose(); } });
addEventListener('pointerdown', e => { if (brushHud && brushHud.pinned && !e.target.closest?.('#brushHud, dialog')) brushHudClose(); }, true);
addEventListener('wheel', e => {
  if (!brushHud) return;
  if (brushHud.pinned) return;                           // pinned: the wheel scrolls the card like any list
  e.preventDefault(); e.stopImmediatePropagation();
  catStep(e.deltaY > 0 ? 1 : -1);
}, { capture: true, passive: false });
addEventListener('blur', () => { bHeld = false; if (brushHud && !brushHud.pinned) brushHudClose(); });
