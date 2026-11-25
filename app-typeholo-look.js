/* Typegen app: how the Text window (app-typeholo.js) looks: the symbols of its rows, which move with their value, and the
   pictures of its stage: the letter (put together from slices), the word as a turning relief, the scans of how it was, the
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
  let css = fam === 'own' ? '"TG Own", Bahnschrift' : fam;
  if (isSysFont(fam)) {
    const e = hxFace(t);
    css = e ? `"${t.ot && t.ot.length ? sysFeatCss(e, t.ot) : e.css}", Bahnschrift` : 'Bahnschrift';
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
const HX_SLICES = Array.from({ length: 16 }, (q, i) => { const r = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return (r - Math.floor(r)) * 2 - 1; });
let hxLetterRest = '';
function hxLetter() {
  const t = holoT(), q = hxGlyphMake(t), rest = HX.beam >= 1 && !HX.flash && !HX.cut && HX.pop === 1 ? q.key : '';
  if (rest && rest === hxLetterRest) return;      // (nothing in it moves)
  hxLetterRest = rest;
  const W = 92, H = 110, g = hxFitCanvas(hxLetterCv, W, H), e = HX.flash, cut = HX.cut;
  g.lineWidth = 0.5;
  g.strokeStyle = 'rgba(255,90,84,.13)';
  g.beginPath(); for (let x = 2; x < W; x += 11) { g.moveTo(x, 0); g.lineTo(x, 92); } for (let y = 4; y < 92; y += 11) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
  const line = (y, a) => { g.strokeStyle = `rgba(62,226,212,${a})`; g.setLineDash([2, 2]); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]); };
  line(q.cap, 0.4); line(q.xh, 0.24); line(q.desc, 0.24); line(q.base, 0.85);
  // a light behind the letter, blue as a scan's hot spot: brighter just after a key
  const rg = g.createRadialGradient(W / 2, 46, 2, W / 2, 46, 30 + e * 16);
  rg.addColorStop(0, `rgba(86,98,255,${0.4 + e * 0.6})`); rg.addColorStop(1, 'rgba(50,60,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, 92);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const s = HX.pop, sx = W * s, off = e * 5 + cut * 9, x0 = (W - sx) / 2, y0 = (92 - 92 * s) / 2;
  const put = (col, dx, a) => { g.globalAlpha = a; g.drawImage(hxTint(col), x0 + dx, y0, sx, 92 * s); };
  if (off > 0.05) { put('#19d8cc', -off, 0.75 * Math.min(1, off)); put('#ff2d55', off, 0.75 * Math.min(1, off)); }
  if (cut > 0.05) for (let i = 0; i < 3; i++) put('#4a5cff', (Math.random() - 0.5) * 22 * cut, 0.5 * cut);
  if (HX.beam < 0.8 && !cut) {          // put together: slices come in from both sides, the top ones first
    const n = HX_SLICES.length, sh = hxMask.height / n, red = hxTint('#ff6a5f'), pale = hxTint('#ffd0c4');
    for (let i = 0; i < n; i++) {
      const u = clamp(HX.beam / 0.5 - i / n * 0.6, 0, 1), left = Math.pow(1 - u, 3), dx = HX_SLICES[i] * 64 * left;
      const dr = (c, a, d) => { g.globalAlpha = a; g.drawImage(c, 0, i * sh, hxMask.width, sh, x0 + d, y0 + i * 92 * s / n, sx, 92 * s / n + 0.3); };
      if (left > 0.02) { dr(hxTint('#5b6bff'), 0.7 * left, dx * 1.6); dr(hxTint('#19d8cc'), 0.5 * left, dx * 0.5); }
      dr(red, 1 - left * 0.6, dx); dr(pale, 0.35 + 0.5 * e, dx);
    }
  } else { put('#ff6a5f', 0, 1); put('#ffd0c4', 0, 0.35 + 0.5 * e); }
  g.restore();
  g.strokeStyle = `rgba(128,140,255,${0.55 + 0.45 * e})`; g.lineWidth = 1;
  g.beginPath(); g.arc(W / 2, 46, 25 + (1 - Math.min(1, HX.beam)) * 22, 0, Math.PI * 2); g.globalAlpha = HX.beam < 1 ? 1 - HX.beam : 0.35; g.stroke(); g.globalAlpha = 1;
  if (HX.beam < 1) { const y = 92 * HX.beam, lg = g.createLinearGradient(0, y - 16, 0, y); lg.addColorStop(0, 'rgba(120,132,255,0)'); lg.addColorStop(1, 'rgba(160,170,255,.5)'); g.fillStyle = lg; g.fillRect(0, y - 16, W, 16); g.fillStyle = '#e3e6ff'; g.fillRect(0, y, W, 0.8); }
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
