/* Typegen app: Drive: exporting as a stick of drives. Shares one scope with the other app files (see app.js).
   - the drive itself, drawn here as SVG (dvStick): a glossy plastic body (DV_PLASTIC), metal plug, clear cap, black label
     window, carbon grip, two lamps, round buttons, made-up machine codes, a price tag; the design's own picture on it as a
     die-cut sticker (dvSticker)
   - the rack (#driveRack): the Export button's menu as one stick per kind of file. Its rows are the mode's own
     (modeHook('exportItems'), app-modes.js): the sizes are the round buttons, what is no kind of file is a row at its foot
   - the card of a file being written (#exportCard, app-export.js) as the drive being filled: the figure is how far it is, the
     lamp blinks, and when the file is there the plug clicks into its port and the file's size is on the price tag (#driveDone)
   Nothing here is asked for by an export or waited for by one: it only listens (download, expCard).
   Edit › Preferences › Skins › Drive; off under ?regress. Check: node _test/regress/ui.js drive */
'use strict';

/* ---------------- the drive, drawn ---------------- */
// per plastic: the glare, lit, body, shade, foot (almost black), ink of the wordmark
const DV_PLASTIC = {
  red: ['#ff8d94', '#ff2a3c', '#e3132a', '#a90a1e', '#2a0308', '#ffe9ea'],
  blue: ['#9cc4ff', '#2f7bff', '#1355e4', '#0b37a4', '#030c2c', '#e8f0ff'],
  green: ['#e6ff7a', '#2fe23c', '#14b92a', '#0b7f1c', '#02240a', '#0a2a10'],
  yellow: ['#fffbc0', '#ffe11f', '#e4bb06', '#9c7c03', '#2a2101', '#33290a'],
  violet: ['#dcb8ff', '#9a55ff', '#7a30e6', '#501ba3', '#150530', '#f3e9ff'],
  orange: ['#ffd9a0', '#ff8f1f', '#ee6c06', '#a64604', '#2b1201', '#2e1505'],
  smoke: ['#eef1f7', '#9aa0ae', '#6d7280', '#454955', '#111218', '#f5f6fa'],
};
const DV_KINDS = { PNG: 'blue', SVG: 'green', PDF: 'red', JPEG: 'yellow', WEBP: 'violet', OTF: 'orange', GLB: 'smoke' };
const DV_W = 1060, DV_H = 360;
const DV_BODY = 'M226 14H424Q436 14 436 26V32Q436 42 448 42H594Q606 42 606 32V26Q606 14 618 14H936L952 30V104H1040V328Q1040 346 1022 346H226Q210 346 210 330Q236 180 210 30Q210 14 226 14Z';
const DV_WIN = 'M238 116H572Q616 116 616 76V36H850V316H238Z';
// where the round buttons go, by how many there are
const DV_KEYS = { 1: [[960, 206]], 2: [[988, 202], [908, 258]], 3: [[990, 180], [904, 226], [984, 268]] };
const DV_KEY_R = 33, DV_KEY_INK = ['#e29207', '#1746e8', '#0c9c5c'];
let dvN = 0;
// o: { plastic, seed, head (large), sub, pill, word, keys: [labels], cap, foot }
function dvStick(o) {
  const id = 'dv' + ++dvN, P = DV_PLASTIC[o.plastic] || DV_PLASTIC.red, R = skRand(o.seed || o.head), u = n => `url(#${id}${n})`;
  const word = skType(o.word || 'TYPEGEN', { h: 27, k: 1.22, r: 7, gap: 11, x: 239, y: 70 });
  const head = skTypeFit(o.head || '', { h: 56, k: 0.6, r: 10, gap: 12, x: 262, y: 130 }, o.wide || 280);
  const keys = o.keys || [], at = DV_KEYS[keys.length] || [];
  let scr = '', specks = '';                         // handled a little: fine scratches and dust in the gloss
  for (let i = 0; i < 26; i++) { const x = 230 + R() * 790, y = 24 + R() * 300, a = R() * 3.1, l = 6 + R() * R() * 46; scr += `M${x.toFixed(1)} ${y.toFixed(1)}l${(Math.cos(a) * l).toFixed(1)} ${(Math.sin(a) * l).toFixed(1)}`; }
  for (let i = 0; i < 60; i++) specks += `M${(220 + R() * 810).toFixed(1)} ${(20 + R() * 320).toFixed(1)}h1.6`;
  const lin = (n, stops, dir = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}${n}" ${dir}>${stops.map(([a, c, q]) => `<stop offset="${a}" stop-color="${c}"${q == null ? '' : ` stop-opacity="${q}"`}/>`).join('')}</linearGradient>`;
  const hole = (x, y) => `<rect x="${x}" y="${y}" width="28" height="46" rx="6" fill="${u('h')}" stroke="#fff" stroke-opacity=".75" stroke-width="1.6"/>`;
  return `<svg class="dv-svg" stroke="none" viewBox="0 0 ${DV_W} ${DV_H}" aria-hidden="true"><defs>
    ${lin('b', [[0, P[2]], [0.03, P[3]], [0.1, P[2]], [0.165, P[1]], [0.19, P[0]], [0.215, P[1]], [0.3, P[2]], [0.62, P[1]], [0.7, P[1]], [0.8, P[3]], [0.86, P[4]], [0.955, P[4]], [1, P[3]]])}
    ${lin('m', [[0, '#e9eaf0'], [0.05, '#fdfdff'], [0.16, '#c3c5ce'], [0.3, '#a9abb6'], [0.4, '#e6e7ee'], [0.47, '#ffffff'], [0.56, '#f1f1f6'], [0.7, '#cccdd6'], [0.86, '#fafaff'], [0.95, '#b6b7c2'], [1, '#6d6e7a']])}
    ${lin('h', [[0, '#23242f'], [0.5, '#4c4e60'], [1, '#6e7084']])}
    ${lin('w', [[0, '#2c2630'], [0.14, '#141117'], [0.34, '#1c1920'], [0.42, '#0c0a0e'], [0.78, '#060507'], [0.8, '#26222a'], [1, '#100e12']])}
    ${lin('c', [[0, '#d9b8e6', 0.62], [0.07, '#7c6a86', 0.55], [0.2, '#5d5168', 0.5], [0.235, '#f5c8ff', 0.8], [0.26, '#a98bb8', 0.5], [0.56, '#7d6a8b', 0.42], [0.6, '#e3a9f4', 0.62], [0.78, '#8b709b', 0.46], [0.82, '#3d3347', 0.72], [0.96, '#2a2230', 0.78], [1, '#a78ab4', 0.7]])}
    ${lin('g', [[0, '#b7b7c0'], [0.2, '#8a8a93'], [0.55, '#66666f'], [1, '#4b4b54']])}
    ${lin('i', [[0, '#f0e4f2'], [0.6, '#c9bccd'], [1, '#8d8292']])}
    ${lin('t', [[0, '#fff', 0], [0.42, '#fff', 0.14], [0.5, '#fff', 0.02], [1, '#fff', 0]], 'x1="0" y1="0" x2="1" y2=".7"')}
    <pattern id="${id}k" width="15" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><rect width="15" height="15" fill="#1d1a22"/><path d="M0 0h7.500v7.500H0zM7.500 7.500h7.500v7.500H7.500z" fill="#3d3945"/><path d="M0 .6h7.500M7.500 8.100h7.500" stroke="#57515f" stroke-width="1.200"/></pattern>
    <clipPath id="${id}B"><path d="${DV_BODY}"/></clipPath><clipPath id="${id}W"><path d="${DV_WIN}"/></clipPath>
  </defs>
  <g class="dv-plug"><rect x="38" y="88" width="184" height="184" rx="5" fill="${u('m')}"/><path d="M38 180h30q5 0 5-6v-10q-7-3-7-10h28q0 7-7 10v10q0 6 5 6h52q5 0 5-6v-10q-7-3-7-10h28q0 7-7 10v10q0 6 5 6h52" fill="none" stroke="#8d8f9b" stroke-width="1.8"/><path d="M38 182h30q7 0 7-6M92 182h52" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/>
    ${hole(98, 110)}${hole(98, 202)}<path d="M39 92v176" stroke="#fff" stroke-width="2"/></g>
  <path d="M210 26Q240 180 210 334L202 322Q196 180 202 38Z" fill="#f3e2f7"/><path d="M203 40Q197 180 203 320" stroke="#a48fae" stroke-width="1.6" fill="none"/>
  <path d="M948 26H1000Q1030 26 1032 60V108H948Z" fill="${u('g')}" stroke="#d6d6de" stroke-opacity=".5" stroke-width="1.6"/><circle cx="992" cy="66" r="19" fill="#08080b"/><path d="M973 66a19 19 0 0 1 38 0" fill="none" stroke="#2b2b32" stroke-width="3"/><path d="M974 72a19 19 0 0 0 36 0" fill="none" stroke="#e9e9f0" stroke-opacity=".7" stroke-width="2"/>
  <rect x="442" y="24" width="158" height="24" rx="4" fill="${u('i')}"/>
  <path d="${DV_BODY}" fill="${u('b')}"/>
  <g clip-path="url(#${id}B)"><path d="${DV_BODY}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3.4"/><path d="M212 344H1040" stroke="#fff" stroke-opacity=".32" stroke-width="3"/><path d="M1036 106V340" stroke="#000" stroke-opacity=".35" stroke-width="6"/><path d="M215 40Q240 180 215 322" stroke="#fff" stroke-opacity=".4" stroke-width="3" fill="none"/></g>
  <rect x="238" y="27" width="78" height="20" rx="10" fill="#050407"/><path d="M247 47.500h60" stroke="#fff" stroke-opacity=".5" stroke-width="1.6"/>
  <path d="${word.d}" fill="none" stroke="${P[5]}" stroke-width="3" stroke-linecap="square"/>
  <g transform="translate(${238 + word.w + 14} 70)"><rect width="${o.pill && o.pill.length > 5 ? 74 : 58}" height="23" rx="11.500" fill="${P[5]}"/><text x="${o.pill && o.pill.length > 5 ? 37 : 29}" y="16.500" text-anchor="middle" font-size="14" font-weight="700" fill="${P[5][1] < 'a' ? P[1] : P[3]}">${skEsc(o.pill || 'DRIVE')}</text></g>
  <path d="${DV_WIN}" fill="${u('w')}"/><g clip-path="url(#${id}W)"><path d="${DV_WIN}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"/><path d="M540 30L700 30L470 330L300 330Z" fill="${u('t')}"/></g>
  <path class="dv-head" d="${head.d}" fill="none" stroke="#fff" stroke-width="7.200" stroke-linecap="square"/>
  <path d="${skCells(o.seed || o.head, 262, 238, 64)}${skBars(o.seed || o.head, 338, 239, 92, 46)}" fill="#fff" fill-rule="evenodd"/>
  <g font-weight="600" fill="#fff"><text class="dv-sub" x="261" y="219" font-size="25" font-weight="500" letter-spacing=".2">${skEsc(o.sub || '')}</text><text x="338" y="300" font-size="9.500" letter-spacing=".6">${skEsc(o.foot || 'MADE WITH TYPEGEN')}</text></g>
  <text x="262" y="333" font-size="10" letter-spacing=".8" fill="${P[0]}" fill-opacity=".72">${skEsc(('TG-' + (o.head || '') + '-' + Math.floor(R() * 9e6 + 1e6)).toUpperCase())}   U26A</text>
  <rect x="864" y="36" width="68" height="${keys.length > 2 ? 140 : 172}" fill="url(#${id}k)" stroke="${P[4]}" stroke-width="2.500"/><path d="M865 ${keys.length > 2 ? 178 : 210}h68v-${keys.length > 2 ? 142 : 174}" fill="none" stroke="${P[0]}" stroke-opacity=".6" stroke-width="1.400"/>
  <g stroke="#000" stroke-opacity=".5" stroke-width="1.500"><circle cx="966" cy="130" r="7" fill="#b9b3bf"/><circle class="dv-led" cx="1006" cy="130" r="7" fill="#17a33a"/></g><path d="M962 127q3-3 7-1M1002 127q3-3 7-1" stroke="#fff" stroke-opacity=".8" stroke-width="1.600" fill="none"/>
  ${keys.length > 2 ? '' : `<path d="M${at[0] ? at[0][0] + 26 : 1000} 232v16l14 14 14-14M${at[1] ? at[1][0] : 930} 288v16l-20 18" fill="none" stroke="#000" stroke-opacity=".34" stroke-width="2"/><g stroke="${P[4]}" stroke-width="10" stroke-linecap="round"><path d="M954 284l24 28M984 284l24 28M1014 284l12 14" /></g><g stroke="#fff" stroke-opacity=".3" stroke-width="1.400"><path d="M948 288l24 28M978 288l24 28"/></g>`}
  ${at.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${DV_KEY_R + 6}" fill="#15121a"/><path d="M${x - 36} ${y + 14}a39 39 0 0 0 72 0" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.800"/><circle cx="${x}" cy="${y}" r="${DV_KEY_R - 1}" fill="#050407"/>`).join('')}
  <g clip-path="url(#${id}B)" stroke="#fff" fill="none"><path d="${scr}" stroke-opacity=".13" stroke-width="1"/><path d="${specks}" stroke-opacity=".2" stroke-width="1.500"/></g>
  ${o.cap ? `<g class="dv-cap"><path d="M92 6H122l4 8h16l4-8h16l4 8h16l4-8h22V28Q230 180 208 332V354H186l-4-8h-16l-4 8h-16l-4-8h-16l-4 8H92Q14 346 14 270V90Q14 14 92 6Z" fill="${u('c')}" stroke="#d8b9e4" stroke-opacity=".75" stroke-width="2"/><path d="M96 24H200M96 336H198M32 96Q32 32 96 24M32 264Q32 330 96 336M32 96V264" fill="none" stroke="#efd3fa" stroke-opacity=".55" stroke-width="1.800"/><path d="M38 84h162M38 206h168" stroke="#fff" stroke-opacity=".32" stroke-width="6"/></g>` : ''}
  </svg>`;
}
const dvKeyAt = (n, i) => { const [x, y] = DV_KEYS[n][i], d = DV_KEY_R * 2 - 4; return `left:${((x - d / 2) / DV_W * 100).toFixed(3)}%;top:${((y - d / 2) / DV_H * 100).toFixed(3)}%;width:${(d / DV_W * 100).toFixed(3)}%;height:${(d / DV_H * 100).toFixed(3)}%;--ki:${DV_KEY_INK[i % 3]}`; };
// a paper price tag: what a file weighs
function dvTag(text, seed = '') {
  const id = 'dt' + ++dvN, t = skTypeFit(text, { h: 40, k: 0.6, r: 9, gap: 8, x: 14, y: 40 }, 168);
  return `<svg class="dv-tag" stroke="none" viewBox="0 0 196 92" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfbfb"/><stop offset=".45" stop-color="#d7d8da"/><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#bfc0c4"/></linearGradient></defs>
    <path d="M2 2H190L194 8V90H6L2 84Z" fill="url(#${id})" stroke="#8b8c92" stroke-width="1"/><path d="${skBars(seed + text, 14, 9, 112, 21)}" fill="#111"/><text x="132" y="17" font-size="8" font-weight="700" fill="#111">TYPEGEN</text><text x="132" y="27" font-size="8" fill="#111">FILE SIZE</text><path d="${t.d}" fill="none" stroke="#0b0b0d" stroke-width="4.600" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* ----- the design as a die-cut sticker ----- */
// src: a canvas (what is see-through is cut away), or null: the app's own mark. A white edge, a dark line inside it, a tear
// (o: m the white edge, fit the room round the picture, plain: no tear)
function dvSticker(src, W, H, seed = '', o = {}) {
  const c = skEl('canvas', { width: W, height: H }), g = c.getContext('2d'), R = skRand('s' + seed), m = o.m || Math.round(Math.max(6, W / 34));
  src = src || dvMark();
  const room = 2 * (o.fit || 1.7 * m), k = Math.min((W - room) / src.width, (H - room) / src.height), w = src.width * k, h = src.height * k, x = (W - w) / 2, y = (H - h) / 2;
  g.imageSmoothingQuality = 'high';
  const flat = (color, r) => {                       // the outline grown by r, in one colour
    const f = skEl('canvas', { width: W, height: H }), q = f.getContext('2d'), n = Math.round(clamp(10 + r * 2.2, 14, 96));      // (enough of them that a wide edge is smooth)
   
    for (let i = 0; i < n; i++) q.drawImage(src, x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r, w, h);
    for (let i = 0; i < 8 && r > 4; i++) q.drawImage(src, x + Math.cos(i / 8 * 6.2832) * r * 0.5, y + Math.sin(i / 8 * 6.2832) * r * 0.5, w, h);
    q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, W, H);
    return f;
  };
  const edge = flat('#f7f5f6', m * 1.35);
  g.drawImage(edge, 0, 0); g.drawImage(edge, 0, 0);      // (twice: a soft edge grown is still soft)
  g.drawImage(flat('#0c0a0e', m * 0.36), 0, 0);
  g.drawImage(src, x, y, w, h);
  g.globalCompositeOperation = 'source-atop';
  const s = g.createLinearGradient(0, 0, W * 0.8, H);
  s.addColorStop(0, 'rgba(255,255,255,.26)'); s.addColorStop(0.38, 'rgba(255,255,255,.03)'); s.addColorStop(0.5, 'rgba(255,255,255,.16)'); s.addColorStop(0.56, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(30,10,40,.22)');
  g.fillStyle = s; g.fillRect(0, 0, W, H);
  if (o.plain) return c;
  // (a tear across one corner: the paper shows beside the crack)
  const P = [], x0 = W * (0.8 + R() * 0.08), x1 = W * (0.62 + R() * 0.08), n = 9;
  for (let i = 0; i <= n; i++) P.push([x0 + (x1 - x0) * i / n + (R() - 0.5) * W * 0.035, H * (0.42 + 0.62 * i / n)]);
  const line = (dx, lw, color) => { g.beginPath(); P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] + dx, p[1])); g.lineWidth = lw; g.strokeStyle = color; g.lineJoin = 'round'; g.stroke(); };
  line(m * 0.35, m * 0.5, '#fff'); line(0, m * 0.34, '#141018');
  return c;
}
// the app's mark, for a file with nothing to show
function dvMark() {
  const c = skEl('canvas', { width: 330, height: 200 }), g = c.getContext('2d'), t = skType('Tg', { h: 104, k: 0.95, r: 20, gap: 40, x: 40, y: 48 });
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#ffd21f'; g.stroke(new Path2D(t.d));
  g.lineWidth = 8; g.strokeStyle = '#e3132a'; g.stroke(new Path2D(t.d));
  return c;
}

/* ---------------- the picture of what is exported ---------------- */
const DV = { pic: null, key: '', kind: '', card: null, tick: 0, done: 0, first: true };
// slow to draw even small (materials, styles, 3D, thousands of layers): what is on the canvas now is taken instead
const dvSlow = () => designing() && (font.design.layers.length > 150 || expHeavy());
const dvBox = () => { const b = designing() && boardToExport(); if (b) { const r = boardCut(b); return [r[0], r[1], r[0] + r[2], r[1] + r[3]]; } return designing() ? designBox() : null; };
function dvCrop() {                                  // cut out of the canvas as it stands: no drawing at all
  const b = dvBox(), q = devicePixelRatio || 1, z = view.z * q;
  let x0 = 0, y0 = 0, x1 = cv.width, y1 = cv.height;
  if (b) { x0 = clamp(view.x * q + b[0] * z, 0, cv.width); y0 = clamp(view.y * q + b[1] * z, 0, cv.height); x1 = clamp(view.x * q + b[2] * z, 0, cv.width); y1 = clamp(view.y * q + b[3] * z, 0, cv.height); }
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  const k = Math.min(1, 320 / Math.max(x1 - x0, y1 - y0)), c = skEl('canvas', { width: Math.ceil((x1 - x0) * k), height: Math.ceil((y1 - y0) * k) }), g = c.getContext('2d');
  g.drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  return c;
}
function dvPicture() {
  try {
    if (in3d()) return null;
    if (lettering()) { const c = letteringPNG(0.35); return c && c.width > 2 ? c : null; }
    if (!designing()) return dvLetters();
    if (dvSlow()) return dvCrop();
    const bd = boardToExport(), b = dvBox();
    if (!b) return null;
    const m = bd ? 0 : 0.04 * Math.max(b[2] - b[0], b[3] - b[1]), w = b[2] - b[0] + 2 * m, h = b[3] - b[1] + 2 * m, k = 320 / Math.max(w, h), c = skEl('canvas', { width: Math.max(8, Math.round(w * k)), height: Math.max(8, Math.round(h * k)) }), g = c.getContext('2d');
    const sheet = bd && boardSheet(bd);
    if (sheet) { g.fillStyle = sheet; g.fillRect(0, 0, c.width, c.height); }
    g.setTransform(k, 0, 0, k, (m - b[0]) * k, (m - b[1]) * k);
    matAt(k, () => drawDesignLayers(g, true, bd ? boardShown(bd) : undefined));
    return trimmed(c);
  } catch (e) { return null; }
}
// a few letters of the font being drawn
function dvLetters() {
  const has = cp => font.glyphs[cp] && !isEmpty(font.glyphs[cp]), all = Object.keys(font.glyphs).map(Number).filter(has), cps = [...new Set([curCp, ...(font.name || '').split('').map(c => c.codePointAt(0)), ...all])].filter(has).slice(0, 3);
  if (!cps.length) return null;
  const c = skEl('canvas', { width: 420, height: 260 }), g = c.getContext('2d'), k = 150 / rows();
  let x = 30;
  for (const cp of cps) {
    g.setTransform(k * font.style.width, 0, -slantTan() * k, k, x, 30 + font.metrics.ascent * k);
    g.fillStyle = '#ffd21f'; g.fill(new Path2D(gpath(cp).d));
    x += Math.max(1, font.glyphs[cp].adv * font.style.width + font.style.tracking) * k;
    if (x > 330) break;
  }
  return trimmed(c);
}
// what that picture was of: another artboard, mode or step since, and it is made again
const dvWhat = () => [font.mode, designing() && (boardToExport() || {}).id, hist.length, fxRev].join();
const dvStuck = (el, src, seed) => { const s = dvSticker(src, 460, 400, seed); s.className = 'dv-sticker'; s.style.rotate = [-6, 4, -4, 6, 3, -5][Math.floor(skRand(seed)() * 6)] + 'deg'; el.querySelector('.dv-sticker')?.remove(); el.querySelector('.dv-svg').after(s); };

/* ---------------- the rack: what can be exported ---------------- */
// how large a file at this scale is, in px: an artboard's exactly, a canvas's to a pixel or two from a small paint of it
// (DV.box: where something shows, dvSeen; null: not known yet)
function dvSeen() {
  const b = designing() && !boardToExport() ? designBox() : null;
  if (!b || dvSlow()) return b;
  const m = 0.02 * Math.max(b[2] - b[0], b[3] - b[1]) + fxReachAll(), R = [b[0] - m, b[1] - m, b[2] + m, b[3] + m], s = matAt(Z100, () => designSeen(R)), q = Math.sqrt((R[2] - R[0]) * (R[3] - R[1]) / 1e6);
  return s ? [s[0] + q, s[1] + q, s[2] - q, s[3] - q] : b;
}
function dvPx(scale) {
  if (!designing()) return null;
  const bd = boardToExport();
  if (bd) return boardOutPx(bd, false, scale);
  const b = DV.box;
  if (!b) return null;
  let k = Z100 * scale;
  const w = b[2] - b[0], h = b[3] - b[1];
  if (w * h * k * k > 16e6) k = Math.sqrt(16e6 / (w * h));
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
const dvGlyphs = () => { let n = 0; for (const cp in font.glyphs) if (!isEmpty(font.glyphs[cp])) n++; return n; };
const dvMany = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
function dvSub(kind, scale) {
  const px = dvPx(scale), bd = designing() && boardToExport(), rough = bd ? '' : '≈ ';
  if (kind === 'OTF') return dvMany(dvGlyphs(), 'glyph');
  if (kind === 'GLB') return dvMany(((font.scene3d && font.scene3d.objects) || []).length, 'object');
  if ((kind === 'PDF' || kind === 'SVG') && bd && boardPhys(bd)) return boardPhys(bd).replace(/ · .*/, '');
  if (px) return `${rough}${px[0]} × ${px[1]} px`;
  if (lettering()) return '“' + (font.piece.text || '').slice(0, 14) + '”';
  return kind === 'SVG' ? 'lines, any size' : in3d() ? 'as the view is' : '';
}
// the mode's export rows sorted into one stick per kind of file, and the rest
function dvSorted() {
  const more = essentialsMenu('fileExport'), items = popFlat([...modeHook('exportItems'), ...(in3d() ? [] : more)]), sticks = new Map(), rest = [], bd = designing() && boardToExport(), base = bd ? 1 : 2;
  for (const it of items) {
    if (!it.run || it.disabled) continue;
    const l = it.label, kind = (l.match(/\b(PNG|SVG|PDF|JPEG|WebP)\b/i) || l.match(/\.(otf|glb)\b/i) || [])[1]?.toUpperCase();
    const odd = /selected|whole canvas|trim|chart|copy|sheet|print/i.test(bd ? l.replace(bd.name, '') : l);
    if (!kind || odd) { rest.push(it); continue; }
    if (!sticks.has(kind)) sticks.set(kind, []);
    const at = +(l.match(/ at (\d)×/) || [])[1] || (kind === 'PNG' && bd ? 1 : 0);
    sticks.get(kind).push({ at, short: at ? at + '×' : '', label: l, kbd: it.kbd, get now() { return dvSub(kind, at || (kind === 'SVG' || kind === 'PDF' ? 1 : base)); }, run: it.run });
  }
  return { sticks: [...sticks].map(([kind, runs]) => ({ kind, runs, main: runs.find(r => r.at === base) || runs[0] })), rest };
}
const dvSaid = (kind, r) => kind + (r.short ? ' at ' + r.short : '') + (r.now ? ', ' + r.now : '');
let dvRack = null;
function dvRackOpen() {
  DV.box = null;
  const { sticks, rest } = dvSorted(), bd = designing() && boardToExport(), name = bd ? bd.name : (font.name || '').trim() || 'Untitled', back = document.activeElement;
  closePop();
  if (!dvRack) {
    dvRack = skEl('dialog', { id: 'driveRack' });
    dvRack.setAttribute('aria-label', 'Export');
    document.body.append(dvRack);
    dvRack.addEventListener('click', e => { if (e.target === dvRack) dvRack.close(); });
    dvRack.addEventListener('keydown', e => { e.stopPropagation(); skArrows(dvRack, e); });
  }
  const T = skType('EXPORT', { h: 17, k: 1.3, r: 5, gap: 8, x: 2, y: 3 });
  // (what is no kind of file: in the place an odd number of sticks leaves free, else along the foot; the name is in the title)
  const plain = l => (bd ? l.replace(`“${bd.name}” `, '') : l), tray = sticks.length % 2 && rest.length < 7;
  const list = rest.length ? `<footer>${rest.map((r, i) => `<button type="button" data-rest="${i}" title="${skEsc(r.label)}">${skEsc(plain(r.label))}</button>`).join('')}</footer>` : '';
  dvRack.innerHTML = `<header><h3><svg width="${Math.ceil(T.w + 6)}" height="24" aria-hidden="true"><path d="${T.d}" fill="none" stroke="#fff" stroke-width="2.200"/></svg><b>${skEsc(name)}</b></h3>
    <button type="button" class="dv-x" data-do="look" title="How exporting looks: Preferences › Skins">Look…</button><button type="button" class="dv-x" data-do="close" title="Close (Esc)" aria-label="Close"><svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></header>
    <div class="dv-shelf">${sticks.map((s, i) => { const keys = s.runs.length > 1 ? s.runs.slice(0, 3) : []; return `<div class="dv" data-i="${i}">${dvStick({ plastic: DV_KINDS[s.kind], seed: s.kind + name, head: s.kind, sub: s.main.now, keys: keys.map(k => k.short), cap: true })}
      <button type="button" class="dv-go" data-r="${s.runs.indexOf(s.main)}" title="${skEsc(s.main.label)}" aria-label="${skEsc(dvSaid(s.kind, s.main))}"></button>${keys.map((k, j) => `<button type="button" class="dv-key" data-r="${j}" style="${dvKeyAt(keys.length, j)}" title="${skEsc(k.label)}" aria-label="${skEsc(dvSaid(s.kind, k))}">${k.short}</button>`).join('')}</div>`; }).join('')}${tray ? list : ''}</div>${tray ? '' : list}`;
  const run = f => { dvRack.close(); f(); };
  dvRack.onclose = () => { if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); };
  for (const b of dvRack.querySelectorAll('button')) {
    const st = b.closest('.dv'), s = st && sticks[+st.dataset.i], r = s && s.runs[+b.dataset.r];
    b.onclick = () => (b.dataset.do === 'look' ? run(() => openPrefs('skins')) : b.dataset.do ? dvRack.close() : run(r ? r.run : rest[+b.dataset.rest].run));
    if (r) for (const t of ['pointerenter', 'focus']) b.addEventListener(t, () => { st.querySelector('.dv-sub').textContent = r.now; });      // (the size of the button under the pointer)
  }
  for (const el of dvRack.querySelectorAll('.dv')) for (const t of ['pointerleave', 'focusout']) el.addEventListener(t, () => { el.querySelector('.dv-sub').textContent = sticks[+el.dataset.i].main.now; });
  dvRack.showModal();
  (dvRack.querySelector('.dv-go') || dvRack.querySelector('footer button'))?.focus();
  // the stickers come a moment later: the rack is up at once
  const put = () => { if (!dvRack.open) return; DV.pic = dvPicture(); DV.key = dvWhat(); try { DV.box = dvSeen(); } catch (e) { /* a picture that cannot be read: no size */ }
    for (const el of dvRack.querySelectorAll('.dv')) { const s = sticks[+el.dataset.i]; el.querySelector('.dv-sub').textContent = s.main.now; el.querySelector('.dv-go').setAttribute('aria-label', dvSaid(s.kind, s.main)); el.querySelectorAll('.dv-key').forEach((b, j) => { b.setAttribute('aria-label', dvSaid(s.kind, s.runs[j])); b.title = s.runs[j].label + (s.runs[j].now ? ', ' + s.runs[j].now : ''); }); }
    for (const el of dvRack.querySelectorAll('.dv')) dvStuck(el, DV.pic, sticks[+el.dataset.i].kind + name); };
  if (skStill()) put(); else requestAnimationFrame(() => setTimeout(put, 0));
}
{
  const menu0 = exportMenu;
  exportMenu = function (anchor) { return SK.drive ? dvRackOpen() : menu0(anchor); };
}

/* ---------------- a file being written ---------------- */
// which kind it is: the name of what was asked for (only for the look of the card)
for (const [n, k] of [['exportPNG', 'PNG'], ['exportBoardPNG', 'PNG'], ['exportDesignPNG', 'PNG'], ['exportLayersPNG', 'PNG'], ['exportSVG', 'SVG'], ['exportBoardSVG', 'SVG'], ['exportDesignSVG', 'SVG'], ['exportBoardPDF', 'PDF'], ['essExportAs', (t, x) => (x === 'jpg' ? 'JPEG' : 'WEBP')], ['essCopyPicture', 'PNG'], ['essPrint', 'PNG']]) {
  const f0 = window[n];
  if (typeof f0 !== 'function') continue;
  window[n] = function (...a) { if (!EXP) DV.kind = typeof k === 'function' ? k(...a) : k; return f0.apply(this, a); };
}
// at the foot of the canvas, over a model's card (app-modeldl.js) when there is one
function skFoot(el) {
  const b = cv.getBoundingClientRect(), m = $('#modelCard'), up = m && !m.hidden ? m.offsetHeight + 12 : 0;
  el.style.left = Math.round(b.left + b.width / 2) + 'px'; el.style.bottom = Math.round(Math.max(12, innerHeight - b.bottom + 44) + up) + 'px';
}
const dvHold = (kind, seed, o) => `<span class="dv-port" aria-hidden="true"><i></i></span><span class="dv-way"><span class="dv">${dvStick({ plastic: DV_KINDS[kind] || 'red', seed, pill: kind, keys: ['', ''], ...o })}<span class="dv-key" style="${dvKeyAt(2, 0)}"></span><span class="dv-key" style="${dvKeyAt(2, 1)}"></span></span></span>`;
const dvHead = (el, text) => { if (el._t === text) return; el._t = text; el.setAttribute('d', skTypeFit(text, { h: 56, k: 0.6, r: 10, gap: 12, x: 262, y: 130 }, 280).d); };
function dvCard(job) {
  const on = SK.drive && job && !expEl.hidden;
  if (!on) { if (!SK.drive || !job) { clearInterval(DV.tick); DV.tick = 0; DV.card?.remove(); DV.card = null; expEl.classList.remove('dv-on'); } return; }
  if (!DV.card) {
    dvGone();
    expEl.classList.add('dv-on');
    DV.card = skEl('span', { className: 'dv-hold busy' }, dvHold(DV.kind || 'PNG', fileBase(), { head: '' }));
    DV.card.setAttribute('aria-hidden', 'true');
    expEl.append(DV.card); skFoot(expEl);
    dvStuck(DV.card.querySelector('.dv'), DV.key === dvWhat() && DV.pic || (in3d() ? null : dvCrop()), fileBase());
    DV.tick = setInterval(() => dvCount(job), 250);
  }
  dvCount(job);
}
// the figure: how much is done, where there are several things to work out; else the seconds it has taken
function dvCount(job) {
  if (!DV.card) return;
  const n = job.of > 1 ? Math.floor(job.done / job.of * 100) : -1;
  dvHead(DV.card.querySelector('.dv-head'), n >= 0 ? n + '%' : Math.floor((performance.now() - job.t0) / 1000) + 'S');
  const s = DV.card.querySelector('.dv-sub'), t = n >= 0 ? `${Math.min(job.done + 1, job.of)} of ${job.of} to work out` : 'writing…';
  if (s.textContent !== t) s.textContent = t;
}
{
  const card0 = expCard;
  expCard = function (job, soon) { card0(job, soon); dvCard(job); };
}

/* ----- the file is there ----- */
let dvEl = null;
function dvGone() { clearTimeout(DV.done); if (dvEl) dvEl.hidden = true; }
function dvDone(kind, size, name) {
  if (!dvEl) { dvEl = skEl('div', { id: 'driveDone', hidden: true }); dvEl.setAttribute('aria-hidden', 'true'); document.body.append(dvEl); }      // (said by the toast: this is its picture)
  dvEl.className = 'dv-hold in';
  dvEl.innerHTML = dvHold(kind, name, { head: kind, pill: 'DRIVE', sub: name.length > 21 ? name.slice(0, 19) + '…' : name }) + dvTag(skSize(size), name);
  dvStuck(dvEl.querySelector('.dv'), DV.pic, name);
  dvEl.hidden = false; skFoot(dvEl);
  setTimeout(() => skSound('click'), 170);
  clearTimeout(DV.done);
  DV.done = setTimeout(dvGone, 2800);
}
const DV_EXT = { png: 'PNG', jpg: 'JPEG', jpeg: 'JPEG', webp: 'WEBP', svg: 'SVG', pdf: 'PDF', otf: 'OTF', glb: 'GLB' };
{
  const dl0 = download;
  download = function (data, name, type) {
    const held = typeof essGrab !== 'undefined' && essGrab && expEnding && type === 'image/png' && data instanceof Blob;      // (a step of another file: app-essentials.js)
    const told = dl0.apply(this, arguments);
    if (held || !(SK.drive || SK.play)) return told;
    const kind = DV_EXT[String(name).split('.').pop().toLowerCase()], size = () => (data instanceof Blob ? data.size : data.byteLength ?? new Blob([data]).size);
    Promise.resolve(told).then(how => { if (/cancel|fail|interrupt/i.test(how || '')) return; setTimeout(() => { if (kind) { if (SK.drive) { DV.pic = dvPicture(); DV.key = dvWhat(); dvDone(kind, size(), name); } } else if (typeof touchTag === 'function') touchTag(size(), name); }, 0); }, () => {});
    return told;
  };
}
