/* Typegen app: how the Text window (app-typeholo.js) looks: the symbols of its rows, which move with their value, and the
   pictures of its stage: the letter (its impact), the word as a turning relief, the scans of how it was, the
   sheet of its letters. All of it is read from the text.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- the Text window: its look ---------------- */

/* ----- symbols: a field's id -> the drawing (18 x 14) for how far along it stands (u, 0..1) and the text ----- */
const hxN = v => v.toFixed(2);
const hxT = (x, y, w, h) => `M${hxN(x - w / 2)} ${hxN(y - h / 2)}h${hxN(w)}M${hxN(x)} ${hxN(y - h / 2)}v${hxN(h)}`;
const hxBars = (list, o = '') => list.map(([x, y, w, h, a]) => `<rect x="${hxN(x)}" y="${hxN(y)}" width="${hxN(w)}" height="${hxN(h)}"${a === undefined ? '' : ` opacity="${hxN(a)}"`}${o}/>`).join('');
const HX_IC = {
  size: u => { const k = 0.35 + 0.65 * Math.sqrt(u); return `<path d="${hxT(9, 7, 13 * k, 11.5 * k)}"/><path class="d" d="M1.5 1.500v11M16.500 1.500v11"/>`; },
  weight: (u, t) => `<path d="${hxT(9, 7, 11, 10)}" stroke-width="${hxN(0.5 + t.weight / 900 * 3)}"/>`,
  hs: u => { const w = 3 + 12 * Math.sqrt(u); return `<path d="${hxT(9, 7, w, 10)}"/>`; },
  vs: u => { const h = 2.5 + 10 * Math.sqrt(u); return `<path d="${hxT(9, 13 - h / 2, 9, h)}"/><path class="d" d="M1 13.300h16"/>`; },
  shift: u => `<path class="d" d="M1 10h16"/><path d="${hxT(9, 10 - 3 + (0.5 - u) * 8, 6, 6)}"/>`,
  lead: (u, t) => { const g = 1.6 + Math.min(1, (t.leading - 0.5) / 1.7) * 4.1; return `<path d="M3 ${hxN(7 - g)}h12M3 7h12M3 ${hxN(7 + g)}h8"/>`; },
  sb: u => `<path class="d" d="M3 2h12"/><path d="M3 ${hxN(5 + u * 5)}h12M3 ${hxN(7.5 + u * 5)}h7"/>`,
  sa: u => `<path d="M3 2h12M3 4.500h7"/><path class="d" d="M3 ${hxN(7 + u * 5)}h12"/>`,
  track: (u, t) => { const g = 1 + Math.max(-0.6, Math.min(1, t.tracking * 2.2)) * 5 + 1; return `<path d="M${hxN(9 - g - 1)} 2.500v9M9 2.500v9M${hxN(9 + g + 1)} 2.500v9"/>`; },
  wgap: u => { const g = 1 + u * 5; return hxBars([[1 + 4 - Math.min(4, g), 4.5, 4, 5], [13 - 4 + Math.min(4, g), 4.5, 4, 5]], ' class="f"') + `<path class="d" d="M${hxN(8 - u * 2)} 7h${hxN(2 + u * 4)}"/>`; },
  shape: (u, t) => `<g transform="translate(2.2 .2) scale(.85)">${DYN_ICONS[t === TEXT_DEF ? '' : textDyn(t) || ''] || ''}</g>`,
  jr: u => [[4, -1], [9, 0.8], [14, -0.6]].map(([x, s]) => `<path d="M${x} 3v8" transform="rotate(${hxN(s * u * 80)} ${x} 7)"/>`).join(''),
  js: u => [[4, -1], [9, 0.8], [14, -0.5]].map(([x, s]) => `<path d="M${x} ${hxN(4 + s * u * 4)}v6"/>`).join(''),
  jz: u => [[4, 0.9], [9, -0.7], [14, 0.4]].map(([x, s]) => { const h = 6 * (1 + s * u); return `<path d="M${x} ${hxN(7 - h / 2)}v${hxN(h)}"/>`; }).join(''),
  en: (u, t) => { const n = Math.min(4, t.echoN | 0); let s = ''; for (let i = n; i >= 0; i--) s += `<path d="${hxT(5.5 + i * 2.2, 5 + i * 1.6, 6, 6)}" opacity="${hxN(1 / (1 + i * 0.8))}"/>`; return s; },
  ef: u => [0, 1, 2, 3].map(i => `<path d="M${3 + i * 4} 3v8" opacity="${hxN(Math.max(0.08, Math.pow(u, i)))}"/>`).join(''),
  bgarea: (u, t) => { const on = t.bg && t.bg.on, a = on ? hxBg(t).area : ''; return (a === 'box' ? hxBars([[1, 1, 16, 12]], ' class="f" opacity=".45"') : a === 'text' ? hxBars([[2.5, 3, 12, 8.5]], ' class="f" opacity=".45"') : a === 'lines' ? hxBars([[2, 2.6, 14, 3.6], [2, 7.8, 9, 3.6]], ' class="f" opacity=".45"') : '<rect class="d" x="1.500" y="1.500" width="15" height="11"/>') + '<path d="M4 4.500h10M4 9.600h5"/>'; },
};

/* ----- the font's name in its own letters, and a letter of the text beside it ----- */
const HX_SYMBOLS = /wingding|webding|symbol|marlett|mdl2|fluent|emoji|barcode|dingbat|ornament|icons?\b|outlook|reference specialty/i;      // (fonts with no letters: their names in the window's own)
function hxFontFace(el, t) {
  const fam = t.family, name = el.querySelector('.hx-v'), samp = el.querySelector('.hx-samp');
  let css = fam === 'own' ? (ownHv ? '' : '"TG Own", Bahnschrift, sans-serif') : fam;      // (a font of enormous glyphs: its name in the window's own letters)
  if (isSysFont(fam)) {
    const e = hxFace(t);
    css = e && e.hv ? '' : e ? `"${t.ot && t.ot.length ? sysFeatCss(e, t.ot) : e.css}", Bahnschrift, sans-serif` : 'Bahnschrift, sans-serif';
    if (e && !e.state) loadSysFace(e);      // (drawn in it once it has come: the list's token makes the window look again)
  }
  name.style.fontFamily = HX_SYMBOLS.test(fam) ? '' : css;
  const ch = (t === TEXT_DEF ? '' : Array.from(textShown(t) || '').find(c => c.trim())) || 'A';
  if (samp.textContent !== ch) samp.textContent = ch;
  Object.assign(samp.style, { fontFamily: css, fontWeight: t.weight, fontStyle: t.italic ? 'italic' : 'normal' });
}

/* ----- the Letter pane: the letter at the caret, with the lines it stands between ----- */
const hxMask = document.createElement('canvas'), hxGhost = document.createElement('canvas');
let hxGlyph = null;                     // { ch, key, asc, cap, xh, base, adv }
function hxFitCanvas(c, w, h) { const d = Math.min(3, (devicePixelRatio || 1) * 1.25); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return g; }
// the letter to show: the one before the caret while typing, else the text's first
function hxLetterOf(t, at) {
  const s = t === TEXT_DEF ? '' : textShown(t) || '', all = Array.from(at == null ? s : s.slice(0, at)), chars = all.filter(c => c.trim());
  const ch = at == null ? chars[0] || '' : all[all.length - 1] === ' ' ? ' ' : chars[chars.length - 1] || '';      // (a space is shown as one)
  HX.ch = ch || (t === TEXT_DEF ? 'A' : '');
}
function hxGlyphMake(t) {
  const ch = HX.ch, key = [ch, t.family, t.style, t.weight, t.italic, t.caps, t.ot, t.hs, t.vs, t.fauxB, sysFonts.token, ownToken].join('|');
  if (hxGlyph && hxGlyph.key === key) return hxGlyph;
  const S = 3, W = 92, H = 92, g = hxMask.getContext('2d');
  hxMask.width = W * S; hxMask.height = H * S;
  const q = Object.assign(Object.create(t), { tracking: 0, wordGap: 0 }), px = 100;
  textSetFont(g, q, px);
  g.textBaseline = 'alphabetic';
  const box = c => g.measureText(c), m = box(ch || 'H'), hs = t.hs || 1, vs = t.vs || 1;
  const asc = Math.max(box('H').actualBoundingBoxAscent, m.actualBoundingBoxAscent), desc = Math.max(box('p').actualBoundingBoxDescent, m.actualBoundingBoxDescent), wide = (ch === ' ' ? Math.max(m.width, 8) : Math.max(m.actualBoundingBoxRight + m.actualBoundingBoxLeft, 1)) * hs;
  const k = Math.min((H - 18) / ((asc + desc) * vs), (W - 18) / wide), base = 9 + asc * vs * k;
  g.setTransform(S * k * hs, 0, 0, S * k * vs, S * (W / 2 - (ch === ' ' ? Math.max(m.width, 8) : m.actualBoundingBoxRight - m.actualBoundingBoxLeft) * hs * k / 2), S * base);
  g.fillStyle = '#fff';
  if (ch === ' ') {                     // a space: its room, marked out on the line
    const w = Math.max(m.width, 8), u = 5 / hs;
    g.lineWidth = u * 0.5; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 0); g.lineTo(w, 0); g.lineTo(w, -14); g.stroke();
  } else if (ch) g.fillText(ch, 0, 0);
  if (ch && ch !== ' ' && t.fauxB) { g.strokeStyle = '#fff'; g.lineWidth = px * FAUX_BOLD; g.strokeText(ch, 0, 0); }
  hxTints.clear();
  return (hxGlyph = { key, ch, base, cap: base - box('H').actualBoundingBoxAscent * vs * k, xh: base - box('x').actualBoundingBoxAscent * vs * k, desc: base + box('p').actualBoundingBoxDescent * vs * k, adv: Math.round(m.width / px * 1000 * hs), code: ch ? 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : '' });
}
const hxTints = new Map();              // colour -> the letter's mask in it, with the lines of a scan cut out (kept while the letter stays)
function hxTint(colour) {
  let c = hxTints.get(colour);
  if (c) return c;
  c = document.createElement('canvas'); c.width = hxMask.width; c.height = hxMask.height;
  const g = c.getContext('2d');
  g.drawImage(hxMask, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.34)';
  for (let y = 0; y < c.height; y += 9) g.fillRect(0, y, c.width, 3);
  hxTints.set(colour, c);
  return c;
}
// The impact: a letter comes at the pane (80 ms), hits the line and is stopped by it: it squashes and springs back, burns
// white and cools, its middle is torn sideways for a moment, a ring runs out along the line and sparks jump off it. One
// tone throughout (the window's red to white). A letter taken away goes up in scan lines. HX.beam (0..1, 600 ms) is the clock.
const HX_RND = Array.from({ length: 48 }, (q, i) => { const r = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return r - Math.floor(r); });
const HX_HIT = 80;
let hxLetterRest = '';
function hxLetter() {
  const t = holoT(), q = hxGlyphMake(t), rest = HX.beam >= 1 && !HX.flash && !HX.cut ? q.key : '';
  if (rest && rest === hxLetterRest) return;      // (nothing in it moves)
  hxLetterRest = rest;
  const W = 92, H = 110, g = hxFitCanvas(hxLetterCv, W, H), T = HX.beam * 600, k = HX.cut > 0 || HX.beam >= 1 ? 1e4 : T - HX_HIT, mid = W / 2;
  // how hard it is still feeling it: out of one spring
  const ring = k < 0 ? 0 : Math.exp(-k / 75) * Math.cos(k / 26), hot = k < 0 ? 0 : Math.exp(-k / 130);
  g.lineWidth = 0.5;
  g.strokeStyle = 'rgba(255,90,84,.12)';
  g.beginPath(); for (let x = 2; x < W; x += 11) { g.moveTo(x, 0); g.lineTo(x, 92); } for (let y = 4; y < 92; y += 11) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
  const line = (y, al) => { g.strokeStyle = `rgba(255,170,160,${al})`; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]); };
  line(q.cap, 0.3); line(q.xh, 0.18); line(q.desc, 0.18); line(q.base, 0.6);
  // light on the line it stands on
  const lg = g.createRadialGradient(mid, q.base, 1, mid, q.base, 40 + hot * 26);
  lg.addColorStop(0, `rgba(255,96,86,${0.22 + hot * 0.5})`); lg.addColorStop(1, 'rgba(255,70,64,0)');
  g.fillStyle = lg; g.fillRect(0, 0, W, 92);
  g.save();
  g.beginPath(); g.rect(0, 0, W, 92); g.clip();
  const red = hxTint('#ff6a5f'), pale = hxTint('#ffe1da');
  // a piece of the letter (rows from..to of it) about its place on the line: sx sy stretched there, dx aside, dy lifted
  const piece = (c, al, sx, sy, dx = 0, dy = 0, from = 0, to = 1) => {
    if (al <= 0.003) return;
    g.globalAlpha = Math.min(1, al);
    const w = W * sx, h = 92 * sy, top = q.base - q.base * sy + dy;
    g.drawImage(c, 0, hxMask.height * from, hxMask.width, hxMask.height * (to - from), mid - w / 2 + dx, top + h * from, w, h * (to - from) + 0.25);
  };
  g.globalCompositeOperation = 'lighter';
  if (HX.cut > 0 && HX.gone && HX.beam < 1) {      // taken away: its lines come off one by one and rise
    const n = 30, u = T / 420;
    for (let i = 0; i < n; i++) { const own = clamp(u * 1.7 - HX_RND[i] * 0.7, 0, 1); g.globalAlpha = (1 - own) ** 2; if (g.globalAlpha > 0.01) { const sh = HX.gone.height / n, up = own * own * 26 * (0.4 + HX_RND[i + 8]); g.drawImage(HX.gone, 0, i * sh, HX.gone.width, sh * (1 - own * 0.7), mid - W / 2 * (1 + own * 0.12), i * 92 / n - up, W * (1 + own * 0.12), 92 / n * (1 - own * 0.7)); } }
    piece(red, clamp(u * 1.4 - 0.5, 0, 1), 1, 1); piece(pale, 0.3 * clamp(u * 1.4 - 0.5, 0, 1), 1, 1);
  } else if (k < 0) {                   // on its way: from in front of the pane, faster and faster
    const u = (T / HX_HIT) ** 2.4, s = 1.75 - 0.75 * u;
    for (let i = 3; i >= 1; i--) piece(red, 0.1 * u, s + i * 0.09, s + i * 0.09, 0, -(1 - u) * 9);
    piece(red, 0.25 + 0.75 * u, s, s, 0, -(1 - u) * 9);
    piece(pale, 0.6 * u, s, s, 0, -(1 - u) * 9);
  } else {
    const sx = 1 + ring * 0.11, sy = 1 - ring * 0.16, torn = k < 90 ? (1 - k / 90) ** 2 : 0;
    if (torn > 0.01) {                  // the tear: three bands of it thrown aside
      const cuts = [0, 0.2 + HX_RND[q.adv % 11] * 0.1, 0.42, 0.55 + HX_RND[q.adv % 7] * 0.1, 0.78, 1];
      for (let i = 0; i < 5; i++) { const dx = [0, 7, -9, 5, 0][i] * torn; piece(red, 1, sx, sy, dx, 0, cuts[i], cuts[i + 1]); piece(pale, 0.35 + hot * 0.65, sx, sy, dx, 0, cuts[i], cuts[i + 1]); }
    } else { piece(red, 1, sx, sy); piece(pale, 0.32 + hot * 0.65, sx, sy); }
    if (k < 600) {
      const out = 1 - (1 - clamp(k / 420, 0, 1)) ** 3;
      g.globalAlpha = Math.max(0, 1 - k / 420) * 0.8; g.strokeStyle = '#ffd4cb'; g.lineWidth = 0.4 + 1.1 * (1 - out);
      g.beginPath(); g.ellipse(mid, q.base, 6 + 62 * out, (6 + 62 * out) * 0.22, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = hot; g.fillStyle = '#fff4f1'; const fw = W * clamp(0.25 + k / 110, 0, 1); g.fillRect(mid - fw / 2, q.base - 0.7, fw, 1.4);
      g.fillStyle = '#ffe1da';
      for (let i = 0; i < 16; i++) {    // sparks
        const life = 180 + HX_RND[i + 16] * 260, s = k / life;
        if (s >= 1) continue;
        const ang = -Math.PI * (0.12 + 0.76 * HX_RND[i]), v = 26 + HX_RND[i + 32] * 34, x = mid + (HX_RND[(i * 3) % 48] - 0.5) * 30 + Math.cos(ang) * v * s, y = q.base + Math.sin(ang) * v * s * 0.9 + 26 * s * s, z = 0.7 + 0.9 * HX_RND[(i * 5) % 48];
        g.globalAlpha = (1 - s) ** 1.4 * 0.95; g.fillRect(x, y, z, z);
      }
    }
  }
  g.restore();
  g.globalAlpha = 1;
  g.font = '300 10px Bahnschrift, "Segoe UI", sans-serif'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#ffb3a9'; g.textAlign = 'left'; g.fillText(q.code, 5, 105);
  g.fillStyle = '#ffe3dd'; g.textAlign = 'right'; g.fillText(q.ch ? q.adv : '', W - 10, 105);
}

/* ----- the word: a relief that turns, its letters raised out of a field of lines; under it, how it was ----- */
const hxHist = [];                      // { cv, t, rel }: the text as a picture, newest first; rel: its heights on a grid
let hxHistKey = '', hxHistId = '', hxHistRev = 0;
function hxScanPush(t) {
  const id = t === TEXT_DEF ? '' : t.id;
  if (id !== hxHistId) { hxHistId = id; hxHist.length = 0; hxHistKey = ''; }
  if (t === TEXT_DEF) return;
  const key = textLayout(t).key + t.color;
  if (key === hxHistKey) return;
  hxHistKey = key; hxHistRev++;
  const now = performance.now(), shot = { cv: hxShot(t), t: now };
  if (hxHist[0] && now - hxHist[0].t < 140 && !textEd) { hxHist[0] = shot; return; }      // (a scrub: one scan until it rests)
  hxHist.unshift(shot); hxHist.length = Math.min(hxHist.length, 4);
}
function hxShot(t) {                    // the text alone, white, in a frame
  const W = 96, H = 34, S = 3, c = document.createElement('canvas'), g = c.getContext('2d'), lay = textLayout(t), pad = lay.pad || 0;
  c.width = W * S; c.height = H * S;
  const bw = lay.w + pad * 2, bh = lay.h + pad * 2, k = Math.min((W - 12) / bw, (H - 10) / bh);
  g.setTransform(S * k, 0, 0, S * k, S * (W / 2 - (t.x + lay.w / 2) * k), S * (H / 2 - (t.y + lay.h / 2) * k));
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  try { textPaint(g, t, (s, x, y) => { g.fillStyle = '#fff'; g.fillText(s, x, y); }); } catch (e) { /* nothing to show */ }
  return c;
}
const HX_REL = { cols: 96, rows: 26 };
function hxHeights(q) {                 // the picture's cover on a coarse grid, softened: a raised, rounded letter
  if (q.rel) return q.rel;
  const { cols, rows } = HX_REL, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  c.width = cols; c.height = rows;
  g.imageSmoothingQuality = 'high'; g.filter = 'blur(0.45px)';
  g.drawImage(q.cv, 0, 0, cols, rows);
  const d = g.getImageData(0, 0, cols, rows).data, rel = (q.rel = new Float32Array(cols * rows));
  for (let i = 0; i < rel.length; i++) rel[i] = d[i * 4 + 3] / 255;
  return rel;
}
// the lines of the grid as they stand in space: turned about the upright axis by a, raised by the heights; low parts blue,
// up through red to near white
const HX_HEAT = ['rgba(84,96,255,.42)', 'rgba(150,86,230,.7)', 'rgba(255,92,86,.85)', 'rgba(255,150,138,1)'];
function hxRelief(g, x0, y0, W, H, q, a, grow) {
  const { cols, rows } = HX_REL, rel = hxHeights(q), co = Math.cos(a), si = Math.sin(a), sc = W / 112, paths = HX_HEAT.map(() => new Path2D());
  const cx = x0 + W / 2, cy = y0 + H / 2 + 1;
  for (let r = 0; r < rows; r++) {
    let px = 0, py = 0, ph = 0;
    for (let c = 0; c < cols; c++) {
      const h = rel[r * cols + c] * grow, x = (c / (cols - 1) - 0.5) * 100, y = (r / (rows - 1) - 0.5) * 46, z = h * 9;
      const X = x * co + z * si, Z = -x * si + z * co, k = sc / (1 - Z / 260), sx = cx + X * k, sy = cy + (y - z * 0.2) * k;
      if (c) { const m = Math.max(h, ph); paths[m < 0.14 ? 0 : m < 0.5 ? 1 : m < 0.88 ? 2 : 3].moveTo(px, py); paths[m < 0.14 ? 0 : m < 0.5 ? 1 : m < 0.88 ? 2 : 3].lineTo(sx, sy); }
      px = sx; py = sy; ph = h;
    }
  }
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  paths.forEach((p, i) => { g.strokeStyle = HX_HEAT[i]; g.lineWidth = [0.4, 0.5, 0.7, 0.8][i]; g.stroke(p); });
  g.restore();
}
const hxOld = document.createElement('canvas');      // the two scans of how it was, kept until they change
let hxOldRev = -1;
function hxOldScans(w, h, gap) {
  if (hxOldRev === hxHistRev) return;
  hxOldRev = hxHistRev;
  const g = hxFitCanvas(hxOld, w + 30, (h + gap) * 2), tint = document.createElement('canvas'), tg = tint.getContext('2d');
  for (let i = 1; i < 3; i++) {
    const x = 30 - i * 10, y = (i - 1) * (h + gap), q = hxHist[i];
    hxChamfer(g, x, y, w, h);
    g.fillStyle = ['', 'rgba(24,8,40,.72)', 'rgba(10,10,44,.6)'][i]; g.fill();
    g.strokeStyle = ['', 'rgba(150,120,240,.75)', 'rgba(110,120,255,.55)'][i]; g.lineWidth = 0.7; g.stroke();
    if (!q) continue;
    tint.width = q.cv.width; tint.height = q.cv.height;
    tg.drawImage(q.cv, 0, 0); tg.globalCompositeOperation = 'source-in';
    const lg = tg.createLinearGradient(0, 0, tint.width, 0);
    lg.addColorStop(0, ['', '#b0a0ff', '#8790ff'][i]); lg.addColorStop(1, ['', '#8a7bff', '#5561ff'][i]);
    tg.fillStyle = lg; tg.fillRect(0, 0, tint.width, tint.height);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.globalCompositeOperation = 'lighter';
    const n = [0, 9, 14][i], reach = [0, 22, 36][i];
    for (let k = n; k >= 1; k--) { g.globalAlpha = 0.17 * (1 - k / (n + 1)); g.drawImage(tint, x - k / n * reach, y, w, h); }
    g.globalAlpha = [0, 0.75, 0.5][i];
    g.drawImage(tint, x, y, w, h);
    g.restore();
  }
}
function hxChamfer(g, x, y, w, h) { g.beginPath(); g.moveTo(x + 0.5, y + 0.5); g.lineTo(x + w - 0.5, y + 0.5); g.lineTo(x + w - 0.5, y + h - 8); g.lineTo(x + w - 8, y + h - 0.5); g.lineTo(x + 0.5, y + h - 0.5); g.closePath(); }
function hxScans(now) {
  const W = 126, RH = 58, w = 96, h = 30, gap = 5, g = hxFitCanvas(hxScanCv, W, RH + gap + (h + gap) * 2), q = hxHist[0];
  hxChamfer(g, 0, 0, W, RH);
  g.fillStyle = 'rgba(22,4,20,.74)'; g.fill();
  g.strokeStyle = 'rgba(255,120,110,.8)'; g.lineWidth = 0.7; g.stroke();
  g.strokeStyle = '#ffc9bf'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0.6, 7); g.lineTo(0.6, 0.6); g.lineTo(7, 0.6); g.moveTo(W - 7, 0.6); g.lineTo(W - 0.6, 0.6); g.lineTo(W - 0.6, 7); g.stroke();
  if (q) {
    g.save(); g.beginPath(); g.rect(1, 1, W - 2, RH - 2); g.clip();
    hxRelief(g, 0, 0, W, RH, q, hxStill() ? -0.4 : Math.sin(now * 0.0013) * 0.62, 0.75 + 0.25 * HX.pop + HX.flash * 0.5);
    g.restore();
  }
  hxOldScans(w, h, gap);
  g.drawImage(hxOld, 0, RH + gap, w + 30, (h + gap) * 2);
}

/* ----- the sheet behind: a row for each letter of the text: the letter, its code, its width in thousandths of the size ----- */
// The newest stands on one line; a key rolls the ones before it up (HX.roll: rows still to go).
let hxSheetKey = '';
function hxSheet() {
  const t = holoT(), W = 92, H = 268, rows = 18, home = 12, s = t === TEXT_DEF ? '' : textShown(t) || '', chars = Array.from(s).slice(-(home + 2));
  const key = s.slice(-60) + t.family + t.weight + t.style + t.hs + sysFonts.token + !!textEd + (HX.flash > 0.02 ? HX.flash.toFixed(2) : '') + '/' + HX.roll.toFixed(2);
  if (key === hxSheetKey) return;
  hxSheetKey = key;
  const g = hxFitCanvas(hxSheetCv, W, H);
  g.fillStyle = 'rgba(3,18,21,.82)'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(62,226,212,.9)'; g.fillRect(0, 0, W, 1.5);
  g.fillStyle = 'rgba(62,226,212,.6)'; for (let i = 0; i < 3; i++) g.fillRect(8 + i * 24, 7, 17, 4);
  g.beginPath(); g.rect(0, 15, W, H); g.clip();
  g.font = '300 10px Bahnschrift, Consolas, monospace'; g.textBaseline = 'top';
  textSetFont(textMeasure, Object.assign(Object.create(t), { tracking: 0, wordGap: 0 }), 100);
  for (let i = -1; i < rows; i++) {
    const ch = chars[chars.length - 1 - (home - i)], x = 8, y = 18 + (i + HX.roll) * 14, on = i === home && !!textEd;
    if (ch === undefined) { g.fillStyle = 'rgba(62,226,212,.13)'; g.fillRect(x, y + 5, 62, 0.7); continue; }
    if (on) { g.fillStyle = `rgba(116,128,255,${0.35 + HX.flash * 0.6})`; g.fillRect(x - 5, y - 2, 82, 14); }
    g.fillStyle = on ? '#fff' : 'rgba(110,238,226,.85)';
    g.fillText(ch.trim() || '·', x, y); g.fillText(ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'), x + 15, y); g.fillText(Math.round(textMeasure.measureText(ch).width * 10), x + 46, y);
  }
}
