/* Typegen app: colour management for print (design mode), as Photoshop's Color Settings and Proof Setup.
   COLOR (kept in this browser): the working CMYK profile (by file name), rendering intent, black point compensation,
   whether pure black (#000) prints as K only, and what PDF exports write (CMYK or RGB). The profile's bytes are kept in
   IndexedDB `typegen-color`; the installed ones are listed by the watcher (autoupdate.py GET /icc: Adobe's and the
   system's), and any .icc / .icm file can be loaded. Default: Coated FOGRA39, relative colorimetric with black point
   compensation (Adobe's "Europe General Purpose 3").
   Edit › Colour settings… (Ctrl Shift K) opens Preferences › Colour. View › Proof colours (Ctrl Alt Y; Ctrl Y is Redo here)
   shows the canvas as it prints: each colour through the CMYK profile and back, in one WebGL pass over a 33³ cube after
   the layers are drawn (`boardFocusMask` is wrapped: over the layers, under the overlays); View › Gamut warning
   (Ctrl Shift Y) greys what the press cannot print (the profile's own gamut table). PDF exports in CMYK: app-pdf.js asks
   `colorPdf()`. Maths in icc.js (TGIcc). Shares one scope with the other app files (see app.js). Check: ui.js color
*/
'use strict';

/* ---------------- colour settings ---------------- */
const COLOR_KEY = 'typegen.color.v1';
const COLOR_DEFAULT = { file: 'CoatedFOGRA39.icc', intent: 'relative', bpc: true, kOnly: true, pdf: 'cmyk', proof: false, gamut: false };
const COLOR = { ...COLOR_DEFAULT };
try { const o = JSON.parse(localStorage.getItem(COLOR_KEY)); if (o && typeof o === 'object') for (const k of Object.keys(COLOR_DEFAULT)) if (typeof o[k] === typeof COLOR_DEFAULT[k]) COLOR[k] = o[k]; } catch (e) { /* storage off */ }
const COLOR_INTENTS = [['perceptual', 'Perceptual'], ['relative', 'Relative Colorimetric'], ['saturation', 'Saturation']];
function colorSave() { try { localStorage.setItem(COLOR_KEY, JSON.stringify(COLOR)); } catch (e) { /* storage off */ } }

let colorProf = null;                   // the working CMYK profile (TGIcc.parse), with .file and .name; null until loaded
let colorKept = null;                   // { key, ...transforms and tables } for the current settings
let colorBusy = null;                   // the load in progress (a Promise)

/* ----- where profiles come from: IndexedDB, the watcher's list, a file ----- */
function colorDb() {
  return new Promise((ok, no) => { const r = indexedDB.open('typegen-color', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
async function colorDbGet() { try { const db = await colorDb(); return await new Promise(ok => { const q = db.transaction('p').objectStore('p').get('cmyk'); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); } catch (e) { return null; } }
async function colorDbPut(rec) { try { const db = await colorDb(); await new Promise(ok => { const t = db.transaction('p', 'readwrite'); t.objectStore('p').put(rec, 'cmyk'); t.oncomplete = t.onerror = () => ok(); }); } catch (e) { /* storage off */ } }
// the installed profiles (the watcher's list), CMYK output ones first; [] without the watcher
async function colorList() {
  if (typeof FONT_BASE !== 'string' || !FONT_BASE) return [];
  try { const j = await (await fontFetch('/icc')).json(); return (j.profiles || []).filter(p => p.space === 'CMYK'); } catch (e) { return []; }
}
// take a profile's bytes as the working CMYK (checked, kept); file: its file name
function colorUse(bytes, file) {
  const p = TGIcc.parse(bytes);
  if (p.space !== 'CMYK') throw new Error('not a CMYK profile');
  if (!p.lut('B2A1') && !p.lut('B2A0')) throw new Error('this profile cannot convert to CMYK (no output tables)');
  p.file = file; p.name = p.name || file.replace(/\.ic[cm]$/i, '');
  colorProf = p; colorKept = null;
  COLOR.file = file; colorSave();
  colorDbPut({ file, bytes: p.bytes });
  colorRedraw();
  return p;
}
// the working profile, loading it if need be (kept copy, else the watcher's file of that name); null when there is none
function colorLoad() {
  if (colorProf) return Promise.resolve(colorProf);
  return colorBusy || (colorBusy = (async () => {
    try {
      const rec = await colorDbGet();
      if (rec && rec.bytes && (!COLOR.file || rec.file === COLOR.file)) { try { return colorUse(rec.bytes, rec.file); } catch (e) { /* a bad copy: look again */ } }
      const pick = (await colorList()).find(p => p.file.toLowerCase() === COLOR.file.toLowerCase());
      if (pick) return colorUse(new Uint8Array(await (await fontFetch('/iccfile?id=' + pick.id)).arrayBuffer()), pick.file);
      return null;
    } catch (e) { return null; } finally { colorBusy = null; }
  })());
}
function colorLoadFile() {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.icc,.icm' });
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    try { const p = colorUse(new Uint8Array(await f.arrayBuffer()), f.name); toast(`Working CMYK: ${p.name}`); } catch (err) { toast('Not loaded: ' + (err && err.message || err)); }
    colorRender();
  };
  inp.click();
}

/* ----- the transforms for the current settings ----- */
function colorFns() {
  const p = colorProf;
  if (!p) return null;
  const key = [p.file, COLOR.intent, COLOR.bpc, COLOR.kOnly].join('|');
  if (colorKept && colorKept.key === key) return colorKept;
  const to = TGIcc.fromSrgb(p, { intent: COLOR.intent, bpc: COLOR.bpc }), back = TGIcc.toSrgb(p, { intent: 'relative' });
  const k = colorKept = { key, to, back };
  // a flat colour: pure black (text, rules) as K only, as Illustrator's black; the rest through the profile
  // (under half a percent of an ink is no ink: paper white stays 0 0 0 0, as Photoshop rounds it)
  k.ink = rgb => (COLOR.kOnly && rgb[0] < 0.5 / 255 && rgb[1] < 0.5 / 255 && rgb[2] < 0.5 / 255 ? [0, 0, 0, 1] : to(rgb).map(v => (v < 0.005 ? 0 : v > 0.995 ? 1 : v)));
  return k;
}
// sRGB → CMYK table for pictures (65 a side: within half a percent of the transform itself)
function colorImageLut() { const k = colorFns(); return k && (k.img || (k.img = TGIcc.bake(k.to, 4, 65))); }
// the proof cube: RGBA8, red fastest (a WebGL 3D texture): the colour as printed, alpha 255 where the press cannot reach it
function colorCube() {
  const k = colorFns();
  if (!k) return null;
  if (k.cube) return k.cube;
  const n = 33, t = new Uint8Array(n * n * n * 4), out = TGIcc.gamut(colorProf), rgb = [0, 0, 0];
  for (let b = 0, i = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++, i += 4) {
    rgb[0] = r / (n - 1); rgb[1] = g / (n - 1); rgb[2] = b / (n - 1);
    const v = k.back(k.to(rgb));
    t[i] = Math.round(v[0] * 255); t[i + 1] = Math.round(v[1] * 255); t[i + 2] = Math.round(v[2] * 255); t[i + 3] = out(rgb) ? 255 : 0;
  }
  return (k.cube = { n, t });
}
// what PDF export needs: null for RGB (or no profile)
async function colorPdf() {
  if (COLOR.pdf !== 'cmyk' || !await colorLoad()) return null;
  const k = colorFns(), lut = colorImageLut();
  return { ink: k.ink, image: rgba => TGIcc.applyRgba(lut, rgba), icc: colorProf.bytes, name: colorProf.name };
}

/* ----- proof on screen: one WebGL pass (or the processor) over the canvas after the layers ----- */
const PROOF = { gl: null, cv: null, loc: null, cubeKey: '', dead: false };
function proofGl(src, cube, warn) {
  if (PROOF.dead) return null;
  try {
    let gl = PROOF.gl;
    if (!gl) {
      PROOF.cv = document.createElement('canvas');
      gl = PROOF.gl = PROOF.cv.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true });
      if (!gl) { PROOF.dead = true; return null; }
      const sh = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nconst vec2 P[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.));out vec2 uv;void main(){vec2 p=P[gl_VertexID];uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler2D src; uniform sampler3D cube; uniform float n; uniform int warn;
in vec2 uv; out vec4 o;
void main(){ vec4 s = texture(src, uv); vec4 c = texture(cube, s.rgb * ((n - 1.) / n) + .5 / n); o = vec4(warn == 1 && c.a > .5 ? vec3(.5) : c.rgb, s.a); }`));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      PROOF.loc = { src: gl.getUniformLocation(prog, 'src'), cube: gl.getUniformLocation(prog, 'cube'), n: gl.getUniformLocation(prog, 'n'), warn: gl.getUniformLocation(prog, 'warn') };
      const tex = (unit, target) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t);
        for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(target, p, v); };
      tex(0, gl.TEXTURE_2D); tex(1, gl.TEXTURE_3D);
      gl.uniform1i(PROOF.loc.src, 0); gl.uniform1i(PROOF.loc.cube, 1);
      gl.bindVertexArray(gl.createVertexArray());
    }
    const w = src.width, h = src.height;
    if (PROOF.cv.width !== w || PROOF.cv.height !== h) { PROOF.cv.width = w; PROOF.cv.height = h; }
    gl.viewport(0, 0, w, h);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.activeTexture(gl.TEXTURE0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (PROOF.cubeKey !== colorKept.key) { gl.activeTexture(gl.TEXTURE1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, cube.n, cube.n, cube.n, 0, gl.RGBA, gl.UNSIGNED_BYTE, cube.t); PROOF.cubeKey = colorKept.key; }
    gl.uniform1f(PROOF.loc.n, cube.n); gl.uniform1i(PROOF.loc.warn, warn ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return gl.getError() ? null : PROOF.cv;
  } catch (e) { PROOF.dead = true; return null; }
}
// the same on the processor (no WebGL): trilinear in the cube
function proofCpu(c, cube, warn) {
  const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), px = im.data, { n, t } = cube, s = (n - 1) / 255, memo = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const key = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
    let v = memo.get(key);
    if (!v) {
      const fr = px[i] * s, fg = px[i + 1] * s, fb = px[i + 2] * s, r0 = Math.min(n - 2, fr | 0), g0 = Math.min(n - 2, fg | 0), b0 = Math.min(n - 2, fb | 0), dr = fr - r0, dg = fg - g0, db = fb - b0;
      v = [0, 0, 0, 0];
      for (let k = 0; k < 8; k++) {
        const R = k & 1, G = (k >> 1) & 1, B = k >> 2, wt = (R ? dr : 1 - dr) * (G ? dg : 1 - dg) * (B ? db : 1 - db), at = (((b0 + B) * n + g0 + G) * n + r0 + R) * 4;
        for (let ch = 0; ch < 4; ch++) v[ch] += t[at + ch] * wt;
      }
      if (memo.size < 65536) memo.set(key, v);
    }
    if (warn && v[3] > 127) { px[i] = px[i + 1] = px[i + 2] = 128; } else { px[i] = v[0]; px[i + 1] = v[1]; px[i + 2] = v[2]; }
  }
  g.putImageData(im, 0, 0);
}
let colorProofMissing = false;
function colorProofPaint() {
  if (!(COLOR.proof || COLOR.gamut) || !designing()) return;
  if (!colorProf) { if (!colorProofMissing) { colorProofMissing = true; colorLoad().then(p => { if (p) draw(); else toast('No CMYK profile: Edit › Colour settings… to choose one'); }); } return; }
  const cube = colorCube(), out = proofGl(cv, cube, COLOR.gamut);
  if (out) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(out, 0, 0); ctx.restore(); }
  else proofCpu(cv, cube, COLOR.gamut);
}
function colorRedraw() { if (typeof draw === 'function') draw(); if ($('#prefsDlg').open) colorRender(); }
function colorSet(props) { Object.assign(COLOR, props); colorSave(); colorRedraw(); }      // (colorFns makes new transforms when the settings differ)
// (with no profile there is nothing to show: they stay off and say what is missing, instead of a tick that did nothing)
async function colorView(k, on, off) {
  if (!COLOR[k] && !colorProf && !(await colorLoad())) { toast('No CMYK profile: Edit › Colour settings… to choose one'); return colorRedraw(); }
  colorSet({ [k]: !COLOR[k] }); toast(COLOR[k] ? on() : off);
}
const colorProofToggle = () => colorView('proof', () => `Proof colours: ${colorProf ? colorProf.name : 'CMYK'}`, 'Proof colours off');
const colorGamutToggle = () => colorView('gamut', () => 'Gamut warning: grey where the press cannot reach', 'Gamut warning off');

/* ----- Preferences › Colour ----- */
function colorRender() {
  const sec = $('#prefsDlg .pf-page[data-page="color"]');
  if (!sec) return;
  const row = (title, note, control) => { const d = document.createElement('div'); d.className = 'pf-opt'; const t = document.createElement('div'); t.innerHTML = `<span></span><p class="muted"></p>`; t.firstChild.textContent = title; t.lastChild.textContent = note; d.append(t, control); return d; };
  const sel = (opts, value, on, label) => { const s = document.createElement('select'); s.setAttribute('aria-label', label); for (const [v, t] of opts) s.append(Object.assign(document.createElement('option'), { value: v, textContent: t })); s.value = value; s.onchange = () => on(s.value); return s; };
  const sw = (on, label, flip, off) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'lock-switch'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', label); b.setAttribute('aria-checked', on ? 'true' : 'false'); b.onclick = flip; b.disabled = !!off; return b; };
  const head = document.createElement('header'); head.className = 'pf-head';
  head.innerHTML = '<div><h4>Colour</h4><p></p></div>';
  head.querySelector('p').textContent = colorProf ? `Working CMYK: ${colorProf.name}` : 'Looking for the CMYK profile…';
  const prof = document.createElement('div'); prof.className = 'pf-color-prof';
  const pick = sel([[COLOR.file, colorProf ? colorProf.name : COLOR.file]], COLOR.file, async v => {
    if (v === '#load') { pick.value = COLOR.file; return colorLoadFile(); }
    const p = (await colorList()).find(x => x.file === v);
    if (!p) return;
    try { colorUse(new Uint8Array(await (await fontFetch('/iccfile?id=' + p.id)).arrayBuffer()), p.file); toast(`Working CMYK: ${colorProf.name}`); } catch (err) { toast('Not loaded: ' + (err && err.message || err)); }
    colorRender();
  }, 'Working CMYK profile');
  pick.append(Object.assign(document.createElement('option'), { value: '#load', textContent: 'Load a profile file…' }));
  // (a profile is read when first needed: here, so the page says which there is, or that there is none)
  if (!colorProf) colorLoad().then(p => {
    if (p) return colorRender();
    if (!pick.isConnected) return;
    head.querySelector('p').textContent = `No CMYK profile yet (${COLOR.file} is not on this computer): PDFs come out RGB. Choose one below, or load an .icc file.`;
    pick.options[0].textContent = 'None: choose or load one';
  });
  colorList().then(list => {      // the installed ones, as Photoshop's list
    if (!list.length) return;
    for (const p of list) if (p.file !== COLOR.file) pick.insertBefore(Object.assign(document.createElement('option'), { value: p.file, textContent: p.name }), pick.lastChild);
  });
  prof.append(pick);
  sec.replaceChildren(head,
    row('Working CMYK', 'Ask your print shop. Europe and the Gulf: Coated FOGRA39', prof),
    row('Intent', 'Relative keeps printable colours exact',
      sel(COLOR_INTENTS, COLOR.intent, v => colorSet({ intent: v }), 'Rendering intent')),
    row('Black point compensation', 'Keeps shadow detail', sw(COLOR.bpc, 'Black point compensation', () => colorSet({ bpc: !COLOR.bpc }))),
    row('Pure black as K only', '#000000 prints with black ink only', sw(COLOR.kOnly, 'Pure black as K only', () => colorSet({ kOnly: !COLOR.kOnly }))),
    row('PDF colour', 'CMYK embeds this profile',
      sel([['cmyk', 'CMYK'], ['rgb', 'RGB']], COLOR.pdf, v => colorSet({ pdf: v }), 'PDF colour')),
    row('Proof colours', colorProf ? 'Ctrl Alt Y' : 'Choose a CMYK profile first', sw(COLOR.proof, 'Proof colours', colorProofToggle, !colorProf && !COLOR.proof)),
    row('Gamut warning', colorProf ? 'Ctrl Shift Y' : 'Choose a CMYK profile first', sw(COLOR.gamut, 'Gamut warning', colorGamutToggle, !colorProf && !COLOR.gamut)));
}

/* ----- menus, keys, and the wraps (once every app file has loaded) ----- */
function colorMenu(name) {
  if (name === 'edit') return [{ label: 'Colour settings…', kbd: 'Ctrl Shift K', run: () => openPrefs('color') }];
  if (name === 'view' && designing()) return ['sep', { label: 'Proof colours', kbd: 'Ctrl Alt Y', checked: COLOR.proof, run: colorProofToggle }, { label: 'Gamut warning', kbd: 'Ctrl Shift Y', checked: COLOR.gamut, run: colorGamutToggle }];
  return [];
}
window.addEventListener('keydown', e => {      // (before app-ui.js: Ctrl Y is Redo there and Ctrl K Preferences)
  const mod = e.ctrlKey || e.metaKey, k = (e.key || '').toLowerCase();
  if (!mod || e.target.matches && e.target.matches('input, textarea, select, [contenteditable="true"]')) return;
  if (k === 'k' && e.shiftKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); openPrefs('color'); }
  else if (k === 'y' && e.altKey && !e.shiftKey && designing()) { e.preventDefault(); e.stopImmediatePropagation(); colorProofToggle(); }
  else if (k === 'y' && e.shiftKey && !e.altKey && designing()) { e.preventDefault(); e.stopImmediatePropagation(); colorGamutToggle(); }
}, true);
document.addEventListener('DOMContentLoaded', () => {
  const op = openPrefs;
  openPrefs = function (page) { const r = op.apply(this, arguments); if (page === 'color') colorRender(); return r; };
  const em = essentialsMenu;
  essentialsMenu = function (name) { return [...em.apply(this, arguments), ...colorMenu(name)]; };
  const fm = boardFocusMask;
  boardFocusMask = function () { colorProofPaint(); return fm.apply(this, arguments); };      // (the proof goes under the pasteboard grey and the overlays)
  if (COLOR.proof || COLOR.gamut) colorLoad().then(() => draw());
});
