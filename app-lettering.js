/* Typegen app: lettering mode: one hand-drawn word, its material, PNG export, switching modes.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- lettering mode ---------------- */
// One hand-drawn word instead of a font. Each letter of font.piece is drawn on like a glyph (it has strokes and
// paths of its own, in its own local coordinates) and carries its own placement, so it can be moved, scaled and
// turned without touching the drawing. While this mode is on, G() is the letter being drawn on and gpos() gives
// positions inside that letter, which is what lets every drawing tool above work here unchanged.
// Materials (material.js) are rendered from the finished ink of the whole piece.

const lettering = () => font.mode === 'lettering';
const piece = () => font.piece;
let active = null;                      // the letter the drawing tools act on
let selL = null;                        // the letter selected with the Move tool
let letterClip = null;                  // a copied drawing
const lcache = new WeakMap();           // letter -> { cs, p, bb }
const letterG = () => active || newGlyph(0);
const guideSpec = fam => TRACE_FONTS[fam] || TRACE_FONTS.sans;
const meas = document.createElement('canvas').getContext('2d');
const capPxOf = new Map();
function capPx(fam) {                   // cap height of the guide font at 200 px
  if (!capPxOf.has(fam)) { meas.font = guideSpec(fam).replace('{s}', 200); capPxOf.set(fam, meas.measureText('H').actualBoundingBoxAscent || 143); }
  return capPxOf.get(fam);
}
const guideDir = t => (t.includes('\u200d') ? 'rtl' : 'ltr');      // (from left to right, a joiner at the end counts as past the letter and does not join it)
function guideWidth(ch, fam) {
  const u = font.metrics.cap / capPx(fam);
  meas.font = guideSpec(fam).replace('{s}', 200);
  meas.direction = guideDir(ch);
  const w = meas.measureText(ch).width;
  meas.direction = 'ltr';
  return clamp(Math.round(w * u * 100) / 100, 0.5, 60);
}
// What each letter's guide is drawn as: itself, or in a joined script (Arabic) the form its neighbours give it, a joiner (U+200D)
// on each side that holds on to one. The letters stood there one by one, and the word could not be traced.
const guideForms = p => {
  const out = new Map(), t = p.text, on = TGBidi.hasJoined(t);
  let i = 0, k = 0;
  for (const c of t) { if (c.trim() !== '') out.set(p.letters[k++], (on && TGBidi.joinsAt(t, i) ? '\u200d' : '') + c + (on && TGBidi.joinsAt(t, i + c.length) ? '\u200d' : '')); i += c.length; }
  return out;
};
function prepLetter(L) { if (!L.cells) L.cells = new Set(); L.adv = L.w; LT.setPivot(L, font.metrics.cap); return L; }
function layoutPiece() {
  const p = piece();
  p.letters.forEach(prepLetter);
  LT.layout(p, guideWidth('n', p.family));
}
function lpath(L) {
  let e = lcache.get(L);
  if (!e) {
    if (!L.cells) prepLetter(L);        // a letter straight from a file
    const cs = buildContours(L);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of cs) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) {
      if (s[i] < x0) x0 = s[i]; if (s[i] > x1) x1 = s[i];
      if (s[i + 1] < y0) y0 = s[i + 1]; if (s[i + 1] > y1) y1 = s[i + 1];
    }
    const d = toD(cs);
    e = { cs, d, p: new Path2D(d), bb: x0 <= x1 ? [x0, y0, x1, y1] : null };
    lcache.set(L, e);
  }
  return e;
}
// the letter's box in its own coordinates: the guide, grown to hold the ink
function letterBox(L) {
  const bb = lpath(L).bb, cap = font.metrics.cap;
  return bb ? [Math.min(0, bb[0]), Math.min(-cap, bb[1]), Math.max(L.w, bb[2]), Math.max(0, bb[3])] : [0, -cap, L.w, 0];
}
const boxCorners = L => { const b = letterBox(L); return [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(c => LT.toPiece(L, c[0], c[1])); };
const piecePos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; };
const toScreen = q => [view.x + q[0] * view.z, view.y + q[1] * view.z];
const meanScale = L => (L ? Math.sqrt(Math.abs(L.sx * L.sy)) : 1);

// Which letter is at this point of the piece: ink first, then the guide box, then the box grown by the ink, then (loose)
// the nearest box. (The guide before the grown box: a swash reaching under its neighbour took the neighbour's strokes too.)
function pickLetter(x, y, loose) {
  const ls = piece().letters;
  for (let i = ls.length - 1; i >= 0; i--) {
    const q = LT.toLocal(ls[i], x, y);
    if (meas.isPointInPath(lpath(ls[i]).p, q[0], q[1], 'nonzero')) return ls[i];
  }
  let best = null, bestD = loose ? 3 : 0;
  const order = selL ? [selL, ...ls.filter(l => l !== selL)] : ls, cap = font.metrics.cap;
  const own = order.find(L => { const q = LT.toLocal(L, x, y); return q[0] >= 0 && q[0] <= L.w && q[1] >= -cap && q[1] <= 0; });
  if (own) return own;
  for (const L of order) {
    const q = LT.toLocal(L, x, y), b = letterBox(L);
    const dx = Math.max(b[0] - q[0], 0, q[0] - b[2]) * Math.abs(L.sx), dy = Math.max(b[1] - q[1], 0, q[1] - b[3]) * Math.abs(L.sy), d = Math.hypot(dx, dy);
    if (d === 0) return L;
    if (d < bestD) { bestD = d; best = L; }
  }
  return best;
}

/* ----- material image: rendered when the ink settles, never while a stroke is being drawn ----- */
let matImg = null, matKey = '', matTimer = 0, matLow = false;
// raw: the letters only (the word's grown parts, app-growth.js, are included otherwise)
function pieceBounds(raw) {
  if (!raw && typeof pieceGrowth === 'function') {
    const gr = pieceGrowth(), b = pieceBounds(true);
    if (gr && gr.box) return b ? [Math.min(b[0], gr.box[0]), Math.min(b[1], gr.box[1]), Math.max(b[2], gr.box[2]), Math.max(b[3], gr.box[3])] : gr.box.slice();
    return b;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const L of piece().letters) {
    const bb = lpath(L).bb;
    if (!bb) continue;
    for (const c of [[bb[0], bb[1]], [bb[2], bb[1]], [bb[2], bb[3]], [bb[0], bb[3]]]) {
      const q = LT.toPiece(L, c[0], c[1]);
      if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0];
      if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1];
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}
// All ink of the piece, shaded with its material, on a canvas of its own. null when nothing is drawn.
function renderPiece(ppu, pad, maxPx) {
  const b = pieceBounds();
  if (!b) return null;
  if (['gel', 'acrylic', 'tar', 'balloon'].includes(piece().material.type)) pad = Math.max(pad, TGMaterial.padFor(piece().material, 0));
  const wu = b[2] - b[0] + 2 * pad, hu = b[3] - b[1] + 2 * pad;
  ppu = Math.min(ppu, Math.sqrt(maxPx / (wu * hu)), 16000 / Math.max(wu, hu));
  const w = Math.max(1, Math.ceil(wu * ppu)), h = Math.max(1, Math.ceil(hu * ppu));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  const gr = typeof pieceGrowth === 'function' ? pieceGrowth() : null;      // the word's grown parts (app-growth.js)
  g.setTransform(ppu, 0, 0, ppu, -(b[0] - pad) * ppu, -(b[1] - pad) * ppu);
  growFill(g, gr, () => {
    for (const L of piece().letters) { g.save(); g.transform(...LT.matrix(L)); g.fill(lpath(L).p, 'nonzero'); g.restore(); }
    if (gr && gr.add) g.fill(gr.add, 'nonzero');
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  const src = g.getImageData(0, 0, w, h).data, alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  // part heights: live from the word's growth, or baked into the letters (their tags, in each letter's own units)
  let ops = null;
  if (gr) ops = growOpsPx(gr.paths, b[0] - pad, b[1] - pad, ppu);
  else {
    const baked = [];
    for (const L of piece().letters) for (const q of L.paths) if (q.grow) baked.push(growMapLetter(L, q));
    if (baked.length) ops = growOpsPx(baked, b[0] - pad, b[1] - pad, ppu);
  }
  const det = gr && piece().growth.parts && piece().growth.parts.detail;
  const extra = ops ? { heightOps: ops, detail: det ? (det.on ? det : null) : piece().material.detail || null } : undefined;
  const px = matShade(alpha, w, h, ppu, piece().material, extra);
  if (!px) return null;                 // (a file's, still being shaded: app-export.js)
  g.putImageData(new ImageData(px, w, h), 0, 0);
  return { canvas: c, x0: b[0] - pad, y0: b[1] - pad, box: b, ppu, refract: px.refract || null };
}
function scheduleMaterial(delay = 40) {
  clearTimeout(matTimer);
  if (!lettering() || piece().material.type === 'none') return;
  matTimer = setTimeout(() => {
    if (drag || (pieceGrowOn() && !pieceGrowth())) return scheduleMaterial(120);      // (parts still growing: shaded with them, not once without)
    matNow();
    draw();
  }, delay);
}
function matNow() {
  const want = Math.min(view.z * dpr, 90) * (matLow ? 0.5 : 1);
  matImg = renderPiece(want, 1.2, 5e6);                 // (1.2: room for the Pencil halo, which reaches up to TGMaterial.PENCIL_REACH)
  matKey = Math.round(view.z) + '|' + matLow;
  matHold = matImg && { img: matImg, mat: matHoldMat(), cuts: new Map(), letters: piece().letters.map(L => { const e = lpath(L); return { L, d: e.d, p: e.p, bb: e.bb, m: LT.matrix(L) }; }) };
}
/* ----- the last shaded picture, kept on screen while the word is another one: shading takes too long to follow a stroke or a
   drag. What is the same ink stays or goes where its letter went; ink that is new is plain until it is shaded; ink that is
   gone shows no more. Told by what the letters hold, not by what was done, so undo, typing and erasing need nothing here ----- */
let matHold = null;                     // { img, mat, letters: [{ L, d, p, bb, m }], cuts }: the word as it was in img
const matHoldMat = () => JSON.stringify({ ...piece().material, shadow: 0 }) + pieceGrowOn();
const matHoldBent = h => h.img.refract && h.img.bents?.get(cv)?.can;      // (what is seen through the letters, as last drawn: paintMat, app-design.js)
// what to draw now: { parts: [{ img, m, bent, clip: the letter whose ink it is cut to }], plain: [{ L, old }] }; null: no picture that fits
function matHoldLook() {
  const h = matHold;
  if (!h || h.mat !== matHoldMat()) return null;
  const ls = piece().letters, H = h.letters, now = ls.map(lpath), of = new Array(ls.length).fill(-1), used = new Set(), take = (i, k) => { of[i] = k; used.add(k); };
  now.forEach((e, i) => { if (e.d && H[i] && H[i].d === e.d) take(i, i); });
  now.forEach((e, i) => { if (e.d && of[i] < 0) { const k = H.findIndex((q, k) => !used.has(k) && q.d === e.d); if (k >= 0) take(i, k); } });
  now.forEach((e, i) => { if (e.d && of[i] < 0) { let k = H.findIndex(q => q.L === ls[i]); if (k < 0 && H.length === ls.length) k = i; if (k >= 0 && !used.has(k) && H[k].d) take(i, k); } });
  const groups = new Map(), plain = [];
  ls.forEach((L, i) => {
    const k = of[i], e = now[i];
    if (!e.d) return;
    if (k < 0) { plain.push({ L }); return; }
    const q = H[k], m = LT.matrix(L), same = q.d === e.d, clip = same || matHoldHas(q, e) ? null : L;
    if (!same) plain.push({ L, old: q.p });
    const by = q.m.some((v, j) => Math.abs(v - m[j]) > 1e-6) ? new DOMMatrix(m).multiply(new DOMMatrix(q.m).inverse()) : null;
    const key = clip ? 'x' + i : by ? [by.a, by.b, by.c, by.d, by.e, by.f].map(v => v.toFixed(3)).join() : '';
    if (!groups.has(key)) groups.set(key, { m: by, clip, ks: [] });
    groups.get(key).ks.push(k);
  });
  const all = H.filter(q => q.d).length, G = [...groups.values()], parts = G.map(o => (o.ks.length === all ? { img: h.img, m: o.m, bent: matHoldBent(h), clip: o.clip } : { img: matHoldCut(h, o.ks), m: o.m, clip: o.clip }));
  return { parts, plain };
}
// all of the letter's ink as it was is still there (a stroke was added to it), looked at small
let matSmall = null;
function matHoldHas(q, e) {
  if (e.has && e.has.q === q) return e.has.v;
  const N = 200, g = matSmall || (matSmall = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d', { willReadFrequently: true })), b = q.bb, k = (N - 4) / Math.max(b[2] - b[0], b[3] - b[1], 1e-6);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, N, N);
  g.setTransform(k, 0, 0, k, 2 - b[0] * k, 2 - b[1] * k); g.fill(q.p, 'nonzero');
  g.globalCompositeOperation = 'destination-out'; g.lineWidth = 2.5 / k; g.fill(e.p, 'nonzero'); g.stroke(e.p);
  const d = g.getImageData(0, 0, N, N).data; let v = true;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 24) { v = false; break; }
  e.has = { q, v };
  return v;
}
// which letter is nearest at every place of the picture, small: what a material does past the ink (a halo, puffed edges, grown
// parts) goes with it. { w, h, at: letter + 1, a: the picture's own cover }
function matHoldNear(h) {
  if (h.near) return h.near;
  const { canvas, x0, y0, ppu } = h.img, k = Math.min(1, Math.sqrt(250000 / (canvas.width * canvas.height))), w = Math.max(1, Math.ceil(canvas.width * k)), hh = Math.max(1, Math.ceil(canvas.height * k)), kx = w / canvas.width * ppu, ky = hh / canvas.height * ppu;
  const g = Object.assign(document.createElement('canvas'), { width: w, height: hh }).getContext('2d', { willReadFrequently: true }), at = new Uint16Array(w * hh), far = new Int32Array(w * hh).fill(1e8);
  const cover = () => { const d = g.getImageData(0, 0, w, hh).data; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, hh); return d; };
  h.letters.forEach((q, i) => {
    if (!q.d) return;
    g.setTransform(kx, 0, 0, ky, -x0 * kx, -y0 * ky); g.transform(...q.m); g.fill(q.p, 'nonzero');
    const d = cover(); for (let j = 0; j < at.length; j++) if (d[j * 4 + 3] > 8) { at[j] = i + 1; far[j] = 0; }
  });
  const from = (j, o, c) => { if (far[o] + c < far[j]) { far[j] = far[o] + c; at[j] = at[o]; } };
  for (let y = 0, j = 0; y < hh; y++) for (let x = 0; x < w; x++, j++) { if (x) from(j, j - 1, 3); if (y) { from(j, j - w, 3); if (x) from(j, j - w - 1, 4); if (x < w - 1) from(j, j - w + 1, 4); } }
  for (let y = hh - 1, j = at.length - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, j--) { if (x < w - 1) from(j, j + 1, 3); if (y < hh - 1) { from(j, j + w, 3); if (x < w - 1) from(j, j + w + 1, 4); if (x) from(j, j + w - 1, 4); } }
  g.drawImage(canvas, 0, 0, w, hh);
  const d = cover(), a = new Uint8Array(w * hh); for (let j = 0; j < a.length; j++) a[j] = d[j * 4 + 3];
  return (h.near = { w, h: hh, at, a });
}
// the picture's part of the letters ks (places in h.letters), as a picture of its own
function matHoldCut(h, ks) {
  const key = ks.slice().sort((a, b) => a - b).join();
  if (h.cuts.has(key)) return h.cuts.get(key);
  if (h.cuts.size > 24) h.cuts.clear();
  const { canvas, x0, y0, ppu } = h.img, N = matHoldNear(h), fx = canvas.width / N.w, fy = canvas.height / N.h, mine = new Set(ks), im = new ImageData(N.w, N.h);
  let a0 = N.w, b0 = N.h, a1 = 0, b1 = 0;
  for (let y = 0, j = 0; y < N.h; y++) for (let x = 0; x < N.w; x++, j++) if (N.at[j] && mine.has(N.at[j] - 1)) { im.data[j * 4 + 3] = 255; if (N.a[j]) { if (x < a0) a0 = x; if (x >= a1) a1 = x + 1; if (y < b0) b0 = y; b1 = y + 1; } }
  const X = Math.max(0, Math.floor((a0 - 1) * fx)), Y = Math.max(0, Math.floor((b0 - 1) * fy)), W = Math.max(1, Math.min(canvas.width, Math.ceil((a1 + 1) * fx)) - X), hh = Math.max(1, Math.min(canvas.height, Math.ceil((b1 + 1) * fy)) - Y);
  const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d'), s = sheet(N.w, N.h), k = sheet(W, hh), g = sheet(W, hh);
  s.putImageData(im, 0, 0);
  k.imageSmoothingEnabled = false; k.drawImage(s.canvas, -X, -Y, canvas.width, canvas.height);
  for (const on of [false, true]) {     // (ink where two letters lie over each other stays with both: no hole opens)
    k.globalCompositeOperation = on ? 'source-over' : 'destination-out';
    h.letters.forEach((q, i) => { if (q.d && mine.has(i) === on) { k.setTransform(ppu, 0, 0, ppu, -x0 * ppu - X, -y0 * ppu - Y); k.transform(...q.m); k.fill(q.p, 'nonzero'); } });
  }
  const bent = matHoldBent(h);
  if (bent) g.drawImage(bent, -X, -Y);
  g.drawImage(canvas, -X, -Y); g.globalCompositeOperation = 'destination-in'; g.drawImage(k.canvas, 0, 0);
  const out = { canvas: g.canvas, x0: x0 + X / ppu, y0: y0 + Y / ppu, ppu };
  h.cuts.set(key, out);
  return out;
}
let matStill = null;                    // { cv, key }: the shaded parts as they stand on the screen, so a stroke's next step only lays them down again
function matHoldPaint(g, look) {
  const W = g.canvas.width, H = g.canvas.height, T = g.getTransform(), n = [T.a, T.b, T.c, T.d, T.e, T.f];
  if (look.parts.some(q => q.clip)) matHoldParts(g, look);
  else if (look.parts.length) {
    const key = [W, H, ...n, ...look.parts.map(q => tokenOf(q.img) + (q.bent ? 'b' : '') + (q.m ? [q.m.a, q.m.b, q.m.c, q.m.d, q.m.e, q.m.f] : ''))].join('|');
    if (!matStill || matStill.key !== key) {
      const c = matStill ? matStill.cv : document.createElement('canvas'), k = (c.width = W, c.height = H, c.getContext('2d'));
      k.setTransform(T); matHoldParts(k, look); matStill = { cv: c, key };
    }
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(matStill.cv, 0, 0); g.restore();
  }
  for (const { L, old } of look.plain) {      // (worked out on a sheet as large as the letter is on the screen)
    const e = lpath(L), M = new DOMMatrix(n).multiply(new DOMMatrix(LT.matrix(L))), q = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([a, b]) => M.transformPoint({ x: e.bb[a], y: e.bb[b] }));
    const x0 = Math.max(0, Math.floor(Math.min(...q.map(p => p.x))) - 1), y0 = Math.max(0, Math.floor(Math.min(...q.map(p => p.y))) - 1), w = Math.min(W, Math.ceil(Math.max(...q.map(p => p.x))) + 1) - x0, h = Math.min(H, Math.ceil(Math.max(...q.map(p => p.y))) + 1) - y0;
    if (w <= 0 || h <= 0) continue;
    const t = (matInk || (matInk = document.createElement('canvas').getContext('2d')));
    if (t.canvas.width < w || t.canvas.height < h) { t.canvas.width = Math.max(w, t.canvas.width); t.canvas.height = Math.max(h, t.canvas.height); }
    t.setTransform(1, 0, 0, 1, 0, 0); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, w, h);
    t.setTransform(new DOMMatrix([1, 0, 0, 1, -x0, -y0]).multiply(M)); t.fillStyle = '#111'; t.fill(e.p, 'nonzero');
    if (old) { t.globalCompositeOperation = 'destination-out'; t.lineWidth = 1 / (Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1); t.fill(old, 'nonzero'); t.stroke(old); }      // (a hair wider: no dark line round what was there)
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(t.canvas, 0, 0, w, h, x0, y0, w, h); g.restore();
  }
}
let matInk = null;
function matHoldParts(g, look) {
  const put = c => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c.canvas, 0, 0); g.restore(); };
  for (const { img, m, bent, clip } of look.parts) {
    const t = clip ? scratchFor(g, 7) : g;
    t.save();
    if (m) t.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    for (const c of [bent, img.canvas]) if (c) t.drawImage(c, img.x0, img.y0, c.width / img.ppu, c.height / img.ppu);
    t.restore();
    if (clip) { t.globalCompositeOperation = 'destination-in'; t.save(); t.transform(...LT.matrix(clip)); t.fillStyle = '#000'; t.fill(lpath(clip).p, 'nonzero'); t.restore(); put(t); }
  }
}
const shadowOf = (g, ppu) => {          // a soft contact shadow, thrown away from the light
  const m = piece().material;
  if (!m.shadow) return;
  g.shadowColor = 'rgba(0,0,0,0.32)'; g.shadowBlur = 0.35 * ppu;
  g.shadowOffsetX = -Math.cos(m.light) * 0.22 * ppu; g.shadowOffsetY = -Math.sin(m.light) * 0.22 * ppu;
};

function pieceChanged(L) {              // ink, placement or material changed
  if (L) lcache.delete(L); else for (const l of piece().letters) lcache.delete(l);
  matImg = null;
  scheduleMaterial();
  draw();
  scheduleSave();
}

/* ----- drawing the piece ----- */
function drawGuide(g, L, form = L.ch) {
  const fam = piece().family, u = font.metrics.cap / capPx(fam);
  g.save();
  g.scale(u, u);
  g.font = guideSpec(fam).replace('{s}', 200);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.direction = guideDir(form);
  g.fillStyle = 'rgba(13,153,255,0.16)';
  g.fillText(form, 0, 0);
  g.restore();
}
function drawPiece(g, opts) {
  const gr = opts.ink && typeof pieceGrowth === 'function' ? pieceGrowth() : null;      // the word's grown parts (app-growth.js)
  const forms = opts.guides && guideForms(piece());
  for (const L of piece().letters) {
    g.save();
    g.transform(...LT.matrix(L));
    if (forms) drawGuide(g, L, forms.get(L));
    if (opts.ink && !gr) { g.fillStyle = opts.ink; g.fill(lpath(L).p, 'nonzero'); }
    g.restore();
  }
  if (gr) growFill(g, gr, () => {        // (holes cut letters and parts alike)
    g.fillStyle = opts.ink;
    for (const L of piece().letters) { g.save(); g.transform(...LT.matrix(L)); g.fill(lpath(L).p, 'nonzero'); g.restore(); }
    if (gr.add) g.fill(gr.add, 'nonzero');
  });
}
// the gaps that can be kerned: between neighbours on the line, one moved or turned a little included
function kernGaps() {
  const ls = LT.across(piece()).filter(Boolean), out = [];
  for (let i = 0; i + 1 < ls.length; i++) {
    const a = ls[i], b = ls[i + 1];
    if (Math.max(Math.abs(a.y), Math.abs(b.y)) > font.metrics.cap / 2 || b.x < a.x + a.w / 2) continue;
    out.push({ L: a, x: (a.x + a.w + b.x) / 2 });
  }
  return out;
}
function selHandles(L) {
  const c = boxCorners(L).map(toScreen), mid = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
  const cx = (c[0][0] + c[2][0]) / 2, cy = (c[0][1] + c[2][1]) / 2, d = Math.hypot(mid[0] - cx, mid[1] - cy) || 1;
  return { c, mid, rot: [mid[0] + (mid[0] - cx) / d * 22, mid[1] + (mid[1] - cy) / d * 22] };
}

function drawLettering() {
  const p = piece(), m = font.metrics, z = view.z, mat = p.material;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#f4f4f2';
  ctx.fillRect(0, 0, cw, chh);
  ctx.lineWidth = 1;
  for (const [row, col] of [[m.cap, 'rgba(13,153,255,0.22)'], [0, 'rgba(242,72,34,0.4)']]) {
    const y = Math.round(view.y - row * z) + 0.5;
    ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
  }
  if (!p.letters.length) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.font = '13px Inter, "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center';
    if (!skOn('start')) { const ins = insets(); ctx.fillText('Type a word in the field above, then draw over the letters', (ins.l + cw - ins.r) / 2, view.y - m.cap * z / 2); }      // (centred in the canvas between the docks; the stickers of app-fun-start.js say it where they show)
    ctx.textAlign = 'left';
  }
  ctx.save();
  ctx.translate(view.x, view.y);
  ctx.scale(z, z);
  const shaded = mat.type !== 'none' && matImg && !(drag && drag.k !== 'pan');
  const held = mat.type !== 'none' && !shaded && matHoldLook();      // (the word as last shaded, what is new of it plain)
  if (fontFxOn()) {      // the typeface's styles over the word (app-fx.js): the guides stay plain
    drawPiece(ctx, { guides: p.showGuides, ink: null });
    typefaceFxPaint(ctx, g => { if (shaded) g.drawImage(matImg.canvas, matImg.x0, matImg.y0, matImg.canvas.width / matImg.ppu, matImg.canvas.height / matImg.ppu); else if (held) matHoldPaint(g, held); else drawPiece(g, { guides: false, ink: '#111' }); }, false, 'lt|' + JSON.stringify(p.letters.map(L => [tokenOf(lpath(L).p), ...LT.matrix(L)])) + '|' + (shaded ? tokenOf(matImg) : held ? 'held' + tokenOf(matHold.img) : '') + '|' + (pieceGrowth()?.key || ''));
  } else drawPiece(ctx, { guides: p.showGuides, ink: shaded || held ? null : '#111' });
  if (held && !fontFxOn() && !mat.shadow) matHoldPaint(ctx, held);
  else if (held && !fontFxOn()) {         // (on a sheet first: one shadow for the word)
    const g = scratchFor(ctx, 6);
    matHoldPaint(g, held);
    ctx.save(); shadowOf(ctx, z * dpr); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(g.canvas, 0, 0); ctx.restore();
  }
  if (shaded && !fontFxOn()) {
    ctx.save();
    shadowOf(ctx, z * dpr);
    paintMat(ctx, matImg);      // (liquid: the guides and paper behind it bent through the water; app-design.js)
    ctx.restore();
    if (matKey !== Math.round(z) + '|' + matLow) scheduleMaterial(250);            // zoomed: sharpen when it settles
  }
  if (drag?.k === 'line' && active) {
    const tmp = [];
    strokeContours({ w: ui.brushW, pts: [drag.a.x, drag.a.y, drag.b.x, drag.b.y] }, tmp);
    ctx.transform(...LT.matrix(active));
    ctx.fillStyle = 'rgba(13,153,255,0.7)';
    ctx.fill(new Path2D(toD(tmp)));
  }
  ctx.restore();

  if (active) {                                          // onion skin of the wing blade stroke in hand, in the letter being drawn on
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(z, z); ctx.transform(...LT.matrix(active));
    paintWingGhost(z);
    ctx.restore();
  }

  // the vector and thickness overlays draw in glyph space: carry them into the letter's placement
  if (active && (tool === 'pen' || tool === 'node' || tool === 'width')) {
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(z, z); ctx.transform(...LT.matrix(active)); ctx.scale(1 / z, 1 / z); ctx.translate(-view.x, -view.y);
    if (tool === 'width') drawStrokeLines(active); else drawVectorOverlay(active);
    ctx.restore();
  }

  ctx.strokeStyle = '#0d99ff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 1;
  if (tool === 'move') {
    for (const k of kernGaps()) {                                                   // kerning handles
      const x = Math.round(view.x + k.x * z) + 0.5, on = drag?.k === 'kern' && drag.L === k.L;
      ctx.strokeStyle = on ? '#0d99ff' : 'rgba(13,153,255,0.45)';
      ctx.beginPath(); ctx.moveTo(x, view.y - m.cap * z - 6); ctx.lineTo(x, view.y + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 4, view.y + 10); ctx.lineTo(x, view.y + 6); ctx.lineTo(x + 4, view.y + 10); ctx.stroke();
    }
    ctx.strokeStyle = '#0d99ff';
    const over = hover && !drag && hover.px !== undefined && !kernAt({ x: hover.px, y: hover.py }) ? pickLetter(hover.px, hover.py, false) : null;
    if (over && over !== selL && CUE.on) { ctx.beginPath(); boxCorners(over).map(toScreen).forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); strokeSel(1.5); ctx.lineWidth = 1; }      // the letter a press would take
    if (selL && p.letters.includes(selL)) {
      const h = selHandles(selL);
      ctx.beginPath(); h.c.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(h.mid[0], h.mid[1]); ctx.lineTo(h.rot[0], h.rot[1]); ctx.stroke();
      for (const q of h.c) { ctx.fillRect(q[0] - 3.5, q[1] - 3.5, 7, 7); ctx.strokeRect(q[0] - 3.5, q[1] - 3.5, 7, 7); }
      ctx.beginPath(); ctx.arc(h.rot[0], h.rot[1], 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else if (active && p.letters.includes(active) && ['brush', 'line', 'pen', 'node', 'width', 'eraser'].includes(tool)) {
    const c = boxCorners(active).map(toScreen);                                     // which letter the ink is going to
    ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(13,153,255,0.5)';
    ctx.beginPath(); c.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
  }
  if (hover && ['brush', 'line', 'eraser'].includes(tool)) {                        // brush ring
    const L = drag ? active : pickLetter(hover.px, hover.py, true);
    const rad = Math.max((tool === 'eraser' ? 0.5 : ui.brushW / 2) * z * meanScale(L), 2);
    ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hover.sx, hover.sy, rad, 0, Math.PI * 2); strokeSel();
    if (drag && drag.k === 'size') { ctx.font = '11px Inter, system-ui, sans-serif'; ctx.fillStyle = '#0d99ff'; ctx.fillText(fmtSize(ui.brushW), hover.sx + rad + 8, hover.sy + 4); }
  }
  syncBar();
}

function fitLettering() {
  const m = font.metrics, ls = piece().letters;
  let x0 = 0, y0 = -m.ascent, x1 = 24, y1 = m.descent;
  if (ls.length) {
    x0 = Infinity; x1 = -Infinity;
    for (const L of ls) for (const q of boxCorners(L)) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  }
  const ins = insets(), aw = cw - ins.l - ins.r, ah = chh - ins.t - ins.b - 40;
  view.z = clamp(Math.min((aw - 120) / (x1 - x0), (ah - 80) / (y1 - y0)), 3, 70);
  view.user = false;
  view.x = Math.round(ins.l + (aw - (x1 - x0) * view.z) / 2 - x0 * view.z);
  view.y = Math.round(ins.t + 40 + (ah - (y1 - y0) * view.z) / 2 - y0 * view.z);
  syncZoom();
}

/* ----- pointer: choosing the letter, and the Move tool ----- */
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) < d;
// Runs before the normal pointerdown. true: carry on with the tool as usual (on the active letter).
// no word yet: a press on the canvas puts the caret in the field to type it in
function wordFirst() { if (!piece().letters.length) setTimeout(() => $('#wordIn').focus()); }
function letteringDown(e) {
  if (e.button === 1 || spaceDown || tool === 'hand' || e.button !== 0) return true;
  if (e.altKey && (tool === 'brush' || tool === 'line')) return true;
  const P = piecePos(e), r = cv.getBoundingClientRect(), S = [e.clientX - r.left, e.clientY - r.top];
  if (tool !== 'move') {
    if (!(penPath && active)) active = pickLetter(P.x, P.y, true);          // an outline in progress keeps its letter
    if (!active) { toast(piece().letters.length ? 'Start the stroke on a letter' : 'Type a word first'); wordFirst(); return false; }
    selL = active;
    return true;
  }
  if (selL && piece().letters.includes(selL)) {
    const h = selHandles(selL), piv = LT.toPiece(selL, selL.px, selL.py);
    if (near(S, h.rot, 9)) { drag = { lt: 1, k: 'lrot', L: selL, piv, a0: Math.atan2(P.y - piv[1], P.x - piv[0]) - selL.rot }; return false; }
    const i = h.c.findIndex(q => near(S, q, 8));
    if (i >= 0) {
      const b = letterBox(selL), cx = [b[0], b[2], b[2], b[0]][i] - selL.px, cy = [b[1], b[1], b[3], b[3]][i] - selL.py;
      // (k: how far from the corner itself it was pressed: the letter does not change size at the first move)
      const c = Math.cos(-selL.rot), s = Math.sin(-selL.rot), dx = P.x - piv[0], dy = P.y - piv[1], full = Math.hypot(cx * selL.sx, cy * selL.sy) || 0.01;
      drag = { lt: 1, k: 'lscale', L: selL, piv, cx: cx || 0.01, cy: cy || 0.01, sx0: selL.sx, sy0: selL.sy, off: [cx * selL.sx - (dx * c - dy * s), cy * selL.sy - (dx * s + dy * c)], full };
      return false;
    }
  }
  const gap = kernAt(P);
  if (gap) { drag = { lt: 1, k: 'kern', L: gap.L, x0: P.x, k0: gap.L.kern }; draw(); return false; }
  selL = active = pickLetter(P.x, P.y, false);
  if (selL) drag = { lt: 1, k: 'lmove', L: selL, ox: P.x - selL.x, oy: P.y - selL.y, x0: selL.x, y0: selL.y, sx: e.clientX, sy: e.clientY };
  else wordFirst();
  draw();
  return false;
}
const kernAt = P => kernGaps().find(k => Math.abs(P.x - k.x) < 6 / view.z && P.y > -font.metrics.cap - 1 && P.y < 1 && !pickInk(P));
// what the Move tool would do at p (gpos), as a pointer (canvasCursor, app-cursors.js)
function letteringCursor(p) {
  if (selL && piece().letters.includes(selL)) {
    const h = selHandles(selL), S = [p.sx, p.sy], q = h.c.find(c => near(S, c, 8));
    if (near(S, h.rot, 9)) return cur('rotate');
    if (q) return (q[0] - (h.c[0][0] + h.c[2][0]) / 2) * (q[1] - (h.c[0][1] + h.c[2][1]) / 2) > 0 ? 'nwse-resize' : 'nesw-resize';
  }
  const P = { x: p.px, y: p.py };
  return kernAt(P) ? 'ew-resize' : pickLetter(P.x, P.y, false) ? cur('move') : 'default';
}
const pickInk = P => piece().letters.some(L => { const q = LT.toLocal(L, P.x, P.y); return meas.isPointInPath(lpath(L).p, q[0], q[1], 'nonzero'); });

function letteringDrag(e) {
  const d = drag, L = d.L, P = piecePos(e);
  if (!d.began) {
    if (d.k === 'lmove' && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;   // a click, not a drag
    checkpoint(); d.began = true;
  }
  if (d.k === 'lmove') {
    L.x = Math.round((P.x - d.ox) * 100) / 100; L.y = Math.round((P.y - d.oy) * 100) / 100; L.placed = true;
  } else if (d.k === 'kern') {
    L.kern = clamp(Math.round((d.k0 + P.x - d.x0) * 20) / 20, -40, 40);
    layoutPiece();
  } else if (d.k === 'lrot') {
    let a = Math.atan2(P.y - d.piv[1], P.x - d.piv[0]) - d.a0;
    if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    L.rot = a; L.placed = true;
  } else if (d.k === 'lscale') {
    const c = Math.cos(-L.rot), s = Math.sin(-L.rot), dx = P.x - d.piv[0], dy = P.y - d.piv[1];
    const ux = dx * c - dy * s + d.off[0], uy = dx * s + dy * c + d.off[1];                                 // the pointer, with the letter's turn taken out
    if (e.shiftKey) { L.sx = LT.clampScale(ux / d.cx); L.sy = LT.clampScale(uy / d.cy); }
    else { const f = Math.hypot(ux, uy) / d.full; L.sx = LT.clampScale(d.sx0 * f); L.sy = LT.clampScale(d.sy0 * f); }
    L.placed = true;
  }
  matImg = null;
  draw();
}
function letteringUp(d) { if (d.began) { scheduleMaterial(); scheduleSave(); } draw(); }

/* ----- keys and menus ----- */
function clearLetter(L) { checkpoint(); L.strokes = []; L.paths = []; pieceChanged(L); }
const cloneInk = L => JSON.parse(JSON.stringify({ strokes: L.strokes, paths: L.paths }));
function copyDrawing(from, to) { const c = from.strokes ? cloneInk(from) : JSON.parse(JSON.stringify(from)); to.strokes = c.strokes; to.paths = c.paths; lcache.delete(to); }
const noLetter = () => toast(piece().letters.length ? 'Click a letter first (Move, V)' : 'Type a word first');
// true: the key is dealt with here
defineMode('lettering', { keys: (e, k) => letteringKey(e, k) });      // (its keys come first, app-ui.js keydown)
function letteringKey(e, k) {
  const mod = e.ctrlKey || e.metaKey, L = selL && piece().letters.includes(selL) ? selL : null;
  if (k === 'tab') { e.preventDefault(); return true; }
  if (mod && k === 'c') { e.preventDefault(); if (L) { letterClip = cloneInk(L); toast('Drawing copied'); } else noLetter(); return true; }
  if (mod && k === 'x' && !e.shiftKey && !e.altKey) { e.preventDefault(); if (L && (L.strokes.length || L.paths.length)) { letterClip = cloneInk(L); clearLetter(L); toast('Drawing cut'); } else if (!L) noLetter(); return true; }      // (the font's cut went to its own clipboard: Ctrl V put an older drawing down)
  if (mod && k === 'v') { e.preventDefault(); if (!L) noLetter(); else if (!letterClip) toast('Copy a letter’s drawing first'); else { checkpoint(); copyDrawing(letterClip, L); pieceChanged(L); } return true; }
  if (mod) return false;
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k]) {
    e.preventDefault();
    if (!L) return true;
    checkpoint();
    if (e.altKey) { if (arrows[k][0]) { L.kern = clamp(L.kern + arrows[k][0] * 0.25, -40, 40); layoutPiece(); } }
    else { const s = e.shiftKey ? 1 : 0.25; L.x += arrows[k][0] * s; L.y += arrows[k][1] * s; L.placed = true; }
    pieceChanged();
    return true;
  }
  if (e.altKey) return false;
  if (k === 'delete' || k === 'backspace') {
    if (tool === 'node' || tool === 'pen') return false;
    if (L && (L.strokes.length || L.paths.length)) clearLetter(L);
    return true;
  }
  if (k === 'm') { togglePanel('material'); return true; }
  if (['c', 'r', 'g', 's', 't', ',', '.'].includes(k)) return true;                  // font-mode keys with no meaning here
  if ((k === '[' || k === ']') && !['brush', 'line', 'width'].includes(tool)) return true;
  return false;
}
const letterPlaceRows = (L, inline) => {
  const act = fn => () => { checkpoint(); fn(); pieceChanged(); }, moved = L && (L.placed || L.rot || L.sx !== 1 || L.sy !== 1), why = L ? undefined : 'Click a letter first (Move, V)';
  return [
    { label: 'Flip horizontally', ...(inline ? { inline: 'Flip', short: 'Horizontal' } : {}), disabled: !L, why, run: act(() => { L.sx = -L.sx; L.placed = true; }) },
    { label: 'Flip vertically', ...(inline ? { inline: 'Flip', short: 'Vertical' } : {}), disabled: !L, why, run: act(() => { L.sy = -L.sy; L.placed = true; }) },
    { label: 'Reset placement', disabled: !moved, why: why || 'It stands where the word puts it', run: act(() => { L.placed = false; L.rot = 0; L.sx = L.sy = 1; layoutPiece(); }) },
  ];
};
// the menu bar in the mode: Edit has the letter's own rows, View its guides (the grid, the reference letter and the glyph editor's
// effects are Font's: they changed nothing here), File the way into the design
defineMode('lettering', { menus(name, items) {
  const L = selL && piece().letters.includes(selL) ? selL : null, at = re => items.findIndex(i => i && re.test(i.label || ''));
  if (name === 'edit') items.splice(at(/^Paste$/) + 1, 0, ...letterPlaceRows(L, true), { label: 'Clear drawing', kbd: 'Del', disabled: !L || !LT.hasInk(L), why: L ? undefined : 'Click a letter first (Move, V)', run: () => clearLetter(L) });
  if (name === 'view') { items = items.filter(i => !/^Show (grid|reference letter|effects while editing)$/.test(i.label || '')); items.unshift({ label: 'Show guides', checked: piece().showGuides, run: () => $('#wordGuides').click() }); }
  if (name === 'file') items.splice(at(/^Export PNG/), 0, { label: 'Rasterize the word into the design', disabled: !piece().letters.some(LT.hasInk), why: 'Draw over the letters first', run: rasterToDesign }, 'sep');
  if (name === 'window') for (const i of items) if (i && /^[ST]$/.test(i.kbd || '')) delete i.kbd;      // (keys of Font mode)
  return items;
} });
function letterMenu(e) {
  const P = piecePos(e), L = pickLetter(P.x, P.y, false);
  if (!L) return;
  selL = active = L; draw();
  const ink = L.strokes.length || L.paths.length, twins = piece().letters.filter(o => o !== L && o.ch === L.ch);
  const act = fn => () => { checkpoint(); fn(); pieceChanged(); };
  openPop([
    { label: 'Copy drawing', kbd: 'Ctrl C', disabled: !ink, run: () => { letterClip = cloneInk(L); } },
    { label: 'Paste drawing', kbd: 'Ctrl V', disabled: !letterClip, run: act(() => copyDrawing(letterClip, L)) },
    twins.length && { label: `Copy this drawing to every ${L.ch}`, disabled: !ink, run: act(() => twins.forEach(t => copyDrawing(L, t))) },
    'sep',
    ...letterPlaceRows(L),
    'sep',
    { label: 'Rasterize the word into the design', run: rasterToDesign },      // (app-raster.js)
    { label: 'Clear drawing', kbd: 'Del', disabled: !ink, run: () => clearLetter(L) },
  ].filter(Boolean), e.clientX, e.clientY);
}

/* ----- the word field ----- */
function syncWord() {
  const p = piece();
  if (document.activeElement !== $('#wordIn')) $('#wordIn').value = p.text;
  $('#wordSpacing').value = p.spacing;
  $('#wordFamily').value = p.family;
  $('#wordGuides').checked = p.showGuides;
}
// Typing is one undo step until it rests for 1.5 s or the field is left; a letter that takes its drawing with it is a step of its own.
let wordRun = null;
$('#wordIn').addEventListener('blur', () => { wordRun = null; });
$('#wordIn').addEventListener('input', e => wordTyped(e.target.value));
// sure: asked about, the drawing of the letters taken out may go
function wordTyped(text, sure) {
  finishPen();                                                                       // an open outline must not outlive its letter
  const p = piece(), before = serialize(), keepText = p.text, ia = p.letters.indexOf(active), is = p.letters.indexOf(selL), was = guideForms(p);
  const lost = LT.retext(p, text, ch => guideWidth(ch, p.family));
  if (lost.length && !sure) {            // (the word as it was while the question is up; Yes types it again)
    const f = deserialize(before);
    f.mode = font.mode; f._active = ia; f._sel = is;
    font = f; sel = null; penPath = null;
    pieceLoaded(); draw(); $('#wordIn').value = text;
    askDialog({ text: `Remove the drawing on “${lost.map(l => l.ch).join('”, “')}”?`, yes: 'Remove', no: 'Keep it' }).then(ok => { if (ok) wordTyped(text, true); else $('#wordIn').value = keepText; });
    return;
  }
  for (const [L, form] of guideForms(p)) if (form !== (was.get(L) || L.ch)) L.w = guideWidth(form, p.family);      // (a letter that joins now, or no longer)
  const now = performance.now();
  if (lost.length || !wordRun || now - wordRun.t > 1500 || hist[hist.length - 1] !== wordRun.from) { hist.push(before); histTrim(); }
  wordRun = lost.length ? null : { from: hist[hist.length - 1], t: now };
  fut.length = 0; syncUndo();
  if (!p.letters.includes(active)) active = null;
  if (!p.letters.includes(selL)) selL = null;
  layoutPiece();
  if (!view.user) fitLettering();
  pieceChanged();
}
$('#wordIn').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.target.blur();
  if (tool === 'move' && piece().letters.length && !piece().letters.some(LT.hasInk)) setTool('brush');      // (the word is typed: drawing over it is next)
});
// one undo step for a whole slider gesture, however it is made (mouse, keys)
const gesture = el => { if (!el._g) { el._g = true; checkpoint(); } };
// a slider let go: the keyboard is the canvas's again. One moved with the arrow keys keeps it: the second press moved the drawing
const letGo = el => { if (!kbdMode()) el.blur(); };
const gestureEnd = el => { if (el._g && stepSame()) stepBack(); el._g = false; letGo(el); };      // (back where it was: no step)
$('#wordSpacing').addEventListener('input', e => { gesture(e.target); piece().spacing = +e.target.value; layoutPiece(); pieceChanged(); });
$('#wordSpacing').addEventListener('change', e => { gestureEnd(e.target); if (!view.user) { fitLettering(); draw(); } });      // (let go: the word is whole in the window again, as after typing)
$('#wordFamily').addEventListener('change', e => {
  const p = piece(); checkpoint();
  p.family = e.target.value;
  for (const [L, form] of guideForms(p)) L.w = guideWidth(form, p.family);
  layoutPiece(); pieceChanged();
});
$('#wordGuides').addEventListener('change', e => { piece().showGuides = e.target.checked; draw(); scheduleSave(); });

/* ----- material panel ----- */
const MAT_FMT = { depth: v => Math.round(v * 100) + '%', rough: v => Math.round(v * 100) + '%', metal: v => Math.round(v * 100) + '%', light: v => Math.round(((-v * 180 / Math.PI) % 360 + 360) % 360) + '°', haloW: v => v.toFixed(2), line: v => Math.round(v * 100) + '%', grain: v => Math.round(v * 100) + '%', refract: v => Math.round(v * 100) + '%', scale: v => Math.round(v * 100) + '%', fibres: v => Math.round(v * 100) + '%', strands: v => Math.round(v * 100) + '%', drips: v => Math.round(v * 100) + '%', splash: v => Math.round(v * 100) + '%', web: v => Math.round(v * 100) + '%', gravity: v => Math.round(v * 100) + '%', texture: v => Math.round(v * 100) + '%' };
// A small rendered sample of each material (a thick S swash shaded by TGMaterial), made once and kept as a data URL.
// Shown on the Material window's buttons and in Properties › Material.
const MAT_THUMB = {}, MAT_THUMB_PX = 22;
function materialThumb(type) {
  if (MAT_THUMB[type]) return MAT_THUMB[type];
  const S = MAT_THUMB_PX * 3, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true });
  const pencil = type === 'pencil', k = pencil ? 0.62 : ['acrylic', 'tar', 'balloon'].includes(type) ? 0.72 : 0.86, o = S * (1 - k) / 2;
  g.setTransform(k, 0, 0, k, o, o);
  g.lineCap = 'round'; g.lineWidth = S * 0.2;
  g.beginPath(); g.moveTo(S * 0.78, S * 0.2); g.bezierCurveTo(S * 0.3, S * 0.02, S * 0.08, S * 0.42, S * 0.5, S * 0.5);
  g.bezierCurveTo(S * 0.92, S * 0.58, S * 0.7, S * 0.98, S * 0.22, S * 0.8); g.stroke();
  const src = g.getImageData(0, 0, S, S).data, alpha = new Uint8ClampedArray(S * S);
  for (let i = 0; i < alpha.length; i++) alpha[i] = src[i * 4 + 3];
  const m = { ...LT.newMaterial(), ...(TGMaterial.PRESETS[type] || {}), type };
  const px = TGMaterial.shade(alpha, S, S, S * 0.32, m);
  if (type === 'none') for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 215;   // flat ink, drawn light so it shows on the dark panel
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S);
  g.putImageData(new ImageData(px, S, S), 0, 0);
  // clear water, and black tar and charcoal, are lost on the dark window: each stands on a small plate it shows against
  const plate = { liquid: '#59636b', tar: '#b9c2c8', charcoal: '#b9c2c8' }[type];
  if (plate) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = plate; g.beginPath(); g.roundRect(0, 0, S, S, S * 0.22); g.fill(); g.globalCompositeOperation = 'source-over'; }
  return (MAT_THUMB[type] = c.toDataURL());
}
const matThumbImg = type => { const im = new Image(MAT_THUMB_PX, MAT_THUMB_PX); im.className = 'mat-thumb'; im.alt = ''; im.src = materialThumb(type); return im; };
function matSegThumbs() {
  $$('#matSeg button').forEach(b => { if (b.querySelector('.mat-thumb')) return; const ic = b.querySelector('svg'); if (ic) ic.replaceWith(matThumbImg(b.dataset.mat)); else b.prepend(matThumbImg(b.dataset.mat)); });
}
// the material the window edits: the lettering piece's, or the selected design layer's (attach: give it one to edit)
function matTarget(attach) {
  if (!designing()) return piece().material;
  const l = currentLayer();
  if (l.kind === 'media') return null;
  if (!l.material && attach) l.material = LT.newMaterial();
  return l.material || LT.newMaterial();
}
function matChanged(quick) { if (designing()) { draw(); renderLayers(); scheduleSave(); } else if (quick) scheduleMaterial(0); else pieceChanged(); }
function syncMaterial() {
  const m = matTarget(false) || LT.newMaterial();
  const preset = TGMaterial.PRESETS[m.type] || {};
  const charcoal = m.type === 'charcoal', balloon = m.type === 'balloon';
  matSegThumbs();
  $('#p-material').classList.toggle('dim-all', !matTarget(false));
  $$('#matSeg button').forEach(b => b.classList.toggle('on', b.dataset.mat === m.type));
  $$('[data-mat-k]').forEach(el => {
    const k = el.dataset.matK;
    if (el.type === 'checkbox') el.checked = !!m[k];
    else if (el.type === 'color') el.value = m[k] ?? preset[k] ?? '#000000';
    else {
      const v = m[k] ?? preset[k] ?? 0;
      if (k === 'rough') {
        el.min = charcoal || balloon ? 0 : 0.03;
        el.closest('.row').title = charcoal ? 'Surface detail: strength of the pores and ridges' : 'Roughness';
      }
      el.value = v;
      el.nextElementSibling.textContent = (MAT_FMT[k] || MAT_FMT.depth)(+v);
    }
    // no material: nothing for these to change, so they are off and their tooltip says what to do
    const row = el.closest('.row'), none = m.type === 'none', why = 'Pick a material above first';
    row.classList.toggle('dim', none); el.disabled = none;
    if (none && row.title !== why) { row._title = row.title; row.title = why; } else if (!none && row.title === why) row.title = row._title;
  });
  $$('[data-mat-for]').forEach(r => {
    const f = r.dataset.matFor;
    r.hidden = f === 'lit' ? m.type === 'pencil' : f === 'real' ? !(TGMaterial.REAL[m.type] || charcoal) : f !== m.type;
  });
  if (m.type === 'acrylic') ['rough', 'metal'].forEach(k => { $(`[data-mat-k="${k}"]`).closest('.row').hidden = true; });      // (acrylic: depth and light only)
  if (TGMaterial.REAL[m.type] || m.type === 'tar' || charcoal || balloon) $('[data-mat-k="metal"]').closest('.row').hidden = true;
  $('#matBtn').classList.toggle('on', layout.material.open);
  if (typeof syncMatGrowth === 'function') syncMatGrowth();      // (the word's Growth rows: app-growth.js)
}
$$('#matSeg button').forEach(b => b.onclick = () => {
  if (!matTarget(false)) return toast('Materials work on drawing and text layers');
  checkpoint();
  const m = matTarget(true);
  m.type = b.dataset.mat; delete m.off;
  if (TGMaterial.PRESETS[m.type]) Object.assign(m, TGMaterial.PRESETS[m.type]);      // a material button is a starting point
  stepIdle();                           // (the one it has already: no step)
  syncMaterial(); matChanged();
  if (lettering() && m.type !== 'none' && piece().letters.every(L => !L.strokes.length && !L.paths.length)) toast('The material shows on what you draw: draw over the letters with the brush (B) or the pen (P)');      // (picked before anything was drawn, nothing happened at all)
});
$('#matReset').onclick = () => {                                                     // every setting back to the material's tuned preset
  const m = matTarget(false);
  if (!m || m.type === 'none') return;
  checkpoint();
  const keep = { type: m.type, off: m.off };
  for (const k of Object.keys(m)) delete m[k];
  Object.assign(m, LT.newMaterial(), TGMaterial.PRESETS[keep.type] || {}, keep);
  stepIdle();
  syncMaterial(); matChanged();
};
$$('[data-mat-k]').forEach(el => {
  const k = el.dataset.matK;
  el.addEventListener('input', () => {
    if (!matTarget(false)) return;
    if (el.type === 'number' && (!Number.isFinite(el.valueAsNumber) || el.valueAsNumber < +el.min)) return;
    gesture(el);
    const m = matTarget(true);
    m[k] = el.type === 'checkbox' ? el.checked : el.type === 'color' ? el.value : +el.value;
    matLow = el.type === 'range';                                                    // quick and coarse while the slider moves
    syncMaterial();
    if (designing()) { draw(); scheduleSave(); }
    else { if (k === 'shadow') draw(); else scheduleMaterial(0); scheduleSave(); }
  });
  el.addEventListener('change', () => {
    if (el.type === 'number') syncMaterial();
    matLow = false; scheduleMaterial(0);
    if (el.type !== 'color') gestureEnd(el); else el._g = false;
  });
});
$('#matBtn').onclick = () => { togglePanel('material'); syncMaterial(); };

/* ----- PNG export ----- */
// the word as a PNG-ready picture at scale (null: nothing drawn), with the typeface's styles (Layer Style) and room for them
function letteringPNG(scale) {
  const want = 30 * scale, r = renderPiece(want, 1.1, 16e6);
  if (!r) return null;
  const pad = fontFxOn() ? Math.ceil((TGLayerFx.reach((font.fx || []).filter(s => s.on !== false)) * 2 + (fontVolOn() ? volReach({ v: font.volume.v }, FX_TYPEFACE) : 0)) * r.ppu) + 2 : 0;      // (volReach: the typeface's Volume, app-volume.js)
  const out = document.createElement('canvas'); out.width = r.canvas.width + 2 * pad; out.height = r.canvas.height + 2 * pad;
  const g = out.getContext('2d');
  // (in units, as on screen: the styles are measured in them. Drawn in px, an outline or a shadow came out a thirtieth as wide)
  const u = 1 / r.ppu;
  g.scale(r.ppu, r.ppu);
  typefaceFxPaint(g, gg => { shadowOf(gg, r.ppu); gg.drawImage(r.canvas, pad * u, pad * u, r.canvas.width * u, r.canvas.height * u); }, true, 'png|' + scale + '|' + out.width + 'x' + out.height + '|' + fxRev);
  const t = trimmed(out); t.ppu = r.ppu;
  return t;
}
// a picture cut to what is painted on it: the room left for a halo, a shadow or a style is no part of the file
function trimmed(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i]) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; y1 = y + 1; }
  if (x1 <= x0 || (x1 - x0 === w && y1 - y0 === h)) return c;
  const o = document.createElement('canvas'); o.width = x1 - x0; o.height = y1 - y0;
  o.getContext('2d').drawImage(c, -x0, -y0);
  return o;
}
function exportPNG(scale) {
  if (designing()) return boardToExport() ? exportBoardPNG(boardToExport(), scale) : exportDesignPNG(scale);      // (a design with artboards: one artboard alone, boardToExport)
  return expRun(function* () {
    const name = fileBase() + '.png', out = yield () => letteringPNG(scale);
    if (!out) return expSay('Draw something before exporting');
    const got = out.ppu / 30, blob = yield expBlob(out);
    expSave(blob, name, 'image/png');
    expSay(got < scale - 0.01 ? `Exported at ${got.toFixed(1)}× to stay within size limits` : `Exported ${out.width} × ${out.height} px to ${name}`);
  });
}
// what each mode exports (app-modes.js): the top bar's Export button (exportButton: a run means no menu), its menu
// (exportItems) and the File menu's rows (fileExports); 3D's in app-mode3d.js
{
  const pngMenu = () => [...[1, 2, 4].map(s => ({ label: `PNG at ${s}×`, kbd: s === 2 ? 'Ctrl E' : '', run: () => exportPNG(s) })), { label: 'SVG (vector)', run: exportSVG }];
  // (the rest of what the File menu writes: a JPEG was looked for here and not found)
  const moreMenu = (pre = '') => ['sep', { label: pre + 'JPEG', run: () => essExportAs('image/jpeg', 'jpg') }, { label: pre + 'WebP', run: () => essExportAs('image/webp', 'webp') }, { label: 'Copy picture', kbd: 'Ctrl Shift C', run: essCopyPicture }];
  const pngFile = () => [{ label: 'Export PNG', kbd: 'Ctrl E', run: () => exportPNG(2) }, { label: 'Export SVG', run: exportSVG }];
  const pngButton = more => () => ({ label: 'Export', title: 'Export: PNG, SVG' + more });      // (it opens a menu: called "Export PNG", nobody looked in it for the PDF)
  // design mode with artboards: the exports are one artboard's (boardToExport: at its own pixel size, or that size times 2 or 4
  // with everything on it scaled with it), the whole canvas one row away
  const bName = b => '“' + b.name + '”';
  // (with a bleed: these include it, as a print shop wants; *trimmed* rows cut at the board's edge, app-boards.js boardCut)
  const bleedOf = b => boardBleed(b) ? ' with bleed' : '', dpiOf = (b, s = 1) => boardPrint(b) ? `, ${TGPrintMeta.fmt(boardPrint(b).dpi * s, 1)} dpi` : '';
  const boardMenu = b => [{ label: `${bName(b)} PNG${bleedOf(b)} (${boardOutPx(b).join(' × ')} px${dpiOf(b)})`, kbd: 'Ctrl E', run: () => exportBoardPNG(b) }, ...[2, 4].map(s => ({ label: `${bName(b)} PNG at ${s}× (${boardOutPx(b, false, s).join(' × ')} px${dpiOf(b, s)})`, run: () => exportBoardPNG(b, s) })), { label: `${bName(b)} SVG${bleedOf(b)} (vector)`, run: () => exportBoardSVG(b) }, ...pdfMenuRows(b, bName(b) + ' '),      // (PDF for print: app-pdf.js)
    ...(boardBleed(b) ? [{ label: `${bName(b)} PNG trimmed (${boardOutPx(b, true).join(' × ')} px)`, run: () => exportBoardPNG(b, 1, true) }, { label: `${bName(b)} SVG trimmed`, run: () => exportBoardSVG(b, true) }] : []),
    ...moreMenu(bName(b) + ' '), 'sep', { label: 'Whole canvas PNG at 2×', run: () => exportDesignPNG(2) }, { label: 'Whole canvas SVG', run: exportDesignSVG }, { label: 'Whole canvas PDF', run: () => exportBoardPDF(null) }];
  const boardFile = b => [{ label: `Export ${bName(b)} PNG`, kbd: 'Ctrl E', run: () => exportBoardPNG(b) }, { label: `Export ${bName(b)} SVG`, run: () => exportBoardSVG(b) }, ...pdfMenuRows(b, `Export ${bName(b)} `), { label: 'Export whole canvas PNG', run: () => exportDesignPNG(2) }, { label: 'Export whole canvas PDF', run: () => exportBoardPDF(null) }];
  const pdfRow = label => ({ label, run: () => exportBoardPDF(null) });      // (design mode without an artboard: the canvas, app-pdf.js)
  const tzRows = prefix => (typeof tzChartExportRows === 'function' ? tzChartExportRows(prefix) : []);      // (a Tatreez piece's stitch chart: app-tatreez-chart.js)
  const selPng = label => { const ls = selLayers().filter(l => l.visible && !l.adjust && !(isInk(l) && isEmpty(l))); return ls.length && ls.length < font.design.layers.filter(l => !(isInk(l) && isEmpty(l))).length ? [{ label, run: () => exportLayersPNG(ls) }] : []; };      // (one of several things on the canvas, by itself)
  defineMode('design', { exportButton: pngButton(', PDF'), exportItems: () => [...(boardToExport() ? boardMenu(boardToExport()) : [...pngMenu(), pdfRow('PDF'), ...moreMenu()]), ...selPng('Selected layer PNG'), ...tzRows('')], fileExports: () => [...(boardToExport() ? boardFile(boardToExport()) : [...pngFile(), pdfRow('Export PDF')]), ...tzRows('Export ')] });
  defineMode('lettering', { exportButton: pngButton(''), exportItems: () => [...pngMenu(), ...moreMenu()], fileExports: pngFile });
  defineMode('font', {
    exportButton: () => ({ label: 'Export', title: 'Export font (.otf)', run: exportFont }),
    exportItems: () => [{ label: 'Font (.otf)', run: exportFont }, { label: 'Preview text as SVG', run: exportSVG }],
    fileExports: () => [{ label: 'Export font (.otf)', kbd: 'Ctrl E', run: exportFont }, { label: 'Export preview text as SVG', run: exportSVG }, { label: 'Export this glyph as SVG', run: exportGlyphSVG }],
  });
}
function exportMenu(anchor) {
  const r = anchor.getBoundingClientRect();
  openPop(modeHook('exportItems'), r.left, r.bottom + 6, false, 'export');
}

/* ----- switching modes, loading ----- */
// Undo and loading rebuild the piece: find the same letters again by position in the word.
function keepState(f) {
  const ls = piece().letters;
  f.mode = font.mode;
  const same = f.piece.text === piece().text;                                        // the word changed: positions no longer mean the same letters
  f._active = same ? ls.indexOf(active) : -1; f._sel = same ? ls.indexOf(selL) : -1;
  return f;
}
function pieceLoaded() {
  const p = piece();
  for (const L of p.letters) { for (const pt of L.paths) pt.closed = true; L.paths = L.paths.filter(pt => pt.nodes.length >= 2); }
  layoutPiece();
  active = p.letters[font._active] || null; selL = p.letters[font._sel] || null;
  delete font._active; delete font._sel;
  matImg = null;
  syncMode();
}
function syncMode() {
  const on = lettering(), des = designing(), m3 = in3d();
  document.body.classList.toggle('lettering', on);
  document.body.classList.toggle('design', des);
  document.body.classList.toggle('mode3d', m3);
  modeWindows(font.mode);              // each mode its own open windows (app-dock.js)
  if (on || des || m3) peek = false;
  applyPanels();
  if ((on || des) && ['pencil', 'rect', 'fill'].includes(tool)) setTool('brush');             // the pixel grid belongs to the font
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === font.mode));
  $('#wordChip').hidden = !on;
  const eb = modeHook('exportButton');      // (an icon: the word is its tooltip)
  $('#exportBtn').title = eb.title;
  $('#exportBtn').setAttribute('aria-label', eb.title);
  $('#exportBtn').dataset.label = eb.label;
  syncDesignBar();
  renderLayers();
  syncWord(); syncMaterial();
  if (on) scheduleMaterial();
  m3dSync();                           // the 3D mode's view opens or closes with the mode (app-mode3d.js)
}
const modeViews = {};                   // mode → where its canvas was left zoomed and moved to by hand (this session, this project: afterLoad)
function setMode(mode) {
  if (font.mode === mode) return;
  if (mode === '3d' && !TGGL3D.available()) { toast('3D mode ' + GL_OFF, 7000); return; }
  finishPen();
  if (!in3d()) { if (view.user) modeViews[font.mode] = { x: view.x, y: view.y, z: view.z, cw, chh }; else delete modeViews[font.mode]; }
  font.mode = mode;
  sel = null;
  if (lettering()) layoutPiece();
  syncMode();
  setTool(tool);
  if (firstTipOn()) firstTip();        // (the first-run message still up: this mode's own)
  // a mode starts with its own fit, and is found again as it was left (a look at Font and back lost the place worked on)
  const was = modeViews[mode], same = was && was.cw === cw && was.chh === chh;
  if (same) { Object.assign(view, { x: was.x, y: was.y, z: was.z }); syncZoom(); }
  view.user = !!same;
  relayout();
  scheduleSave();
  if (lettering() && !piece().text) $('#wordIn').focus();
}
$$('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

function pieceOut() {                  // what is saved: no run-time fields
  const p = font.piece;
  return { text: p.text, family: p.family, spacing: p.spacing, showGuides: p.showGuides, material: p.material, ...(p.growth ? { growth: p.growth } : {}),
    letters: p.letters.map(L => ({ ch: L.ch, x: L.x, y: L.y, rot: L.rot, sx: L.sx, sy: L.sy, kern: L.kern, w: L.w, placed: L.placed, ...(L.placed && Number.isFinite(L.home) ? { home: L.home } : {}), strokes: L.strokes, paths: L.paths })) };
}
