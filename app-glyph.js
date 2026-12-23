/* Typegen app: glyph actions, the preview strip, export (.otf, project files).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- glyph actions ---------------- */

// { x0, x1 }: how far a glyph's ink reaches across, from its own cells, strokes and paths (null when empty). Not called
// inkBounds: app-design.js has a function of that name ([x0, y0, x1, y1] of a design layer) that loads later and would
// replace this one.
function glyphInkBounds(g) {
  let x0 = Infinity, x1 = -Infinity;
  for (const k of g.cells) { const c = +k.slice(0, k.indexOf(',')); x0 = Math.min(x0, c); x1 = Math.max(x1, c + 1); }
  for (const st of g.strokes) for (let i = 0; i < st.pts.length; i += 2) {
    x0 = Math.min(x0, st.pts[i] - st.w / 2); x1 = Math.max(x1, st.pts[i] + st.w / 2);
  }
  for (const pt of g.paths) if (!pt.guide) for (const [x] of flattenPath(pt.nodes)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  return x1 > x0 ? { x0, x1 } : null;
}

function traceGlyph(cp, family) {
  const m = font.metrics, S = 16;
  const c = traceGlyph.cv || (traceGlyph.cv = document.createElement('canvas'));
  const t = c.getContext('2d', { willReadFrequently: true });
  const spec = TRACE_FONTS[family] || TRACE_FONTS.sans;
  t.font = spec.replace('{s}', 200);
  const capPx = t.measureText('H').actualBoundingBoxAscent || 143;
  const fs = 200 * (m.cap * S) / capPx;
  t.font = spec.replace('{s}', fs);
  const ch = String.fromCodePoint(cp);
  const mt = t.measureText(ch);
  const inkW = mt.actualBoundingBoxLeft + mt.actualBoundingBoxRight;
  if (!(inkW > 0)) return null;
  const cols = clamp(Math.round(inkW / S), 1, 40), R = rows();
  c.width = cols * S; c.height = R * S;
  t.clearRect(0, 0, c.width, c.height);
  t.font = spec.replace('{s}', fs);
  t.fillStyle = '#000';
  t.setTransform(cols * S / inkW, 0, 0, 1, 0, 0);     // squeeze ink onto whole columns
  t.fillText(ch, mt.actualBoundingBoxLeft, m.ascent * S);
  t.setTransform(1, 0, 0, 1, 0, 0);
  const img = t.getImageData(0, 0, c.width, c.height).data;
  const cells = new Set();
  for (let r = 0; r < R; r++) for (let col = 0; col < cols; col++) {
    let sum = 0;
    for (let y = 0; y < S; y++) {
      let i = ((r * S + y) * c.width + col * S) * 4 + 3;
      for (let x = 0; x < S; x++, i += 4) sum += img[i];
    }
    if (sum / (S * S * 255) > 0.48) cells.add(col + ',' + (r - m.ascent));
  }
  return cells.size ? { adv: cols + 1, cells, strokes: [], paths: [] } : null;
}

function traceAll(onlyEmpty) {
  const fam = $('#traceFamily').value;
  let n = 0;
  for (const cp of SET_CPS) {
    if (cp === 32 || (onlyEmpty && !isEmpty(font.glyphs[cp]))) continue;
    const g = traceGlyph(cp, fam);
    if (g) { font.glyphs[cp] = g; n++; }
  }
  return n;
}

const glyphActions = {
  fit() {
    const g = G(), ink = glyphInkBox(), b = ink ? { x0: ink[0], x1: ink[2] } : glyphInkBounds(g);      // (as drawn: a brush's thorns and blocks reach past its stroke)
    if (!b) return;
    checkpoint();
    shiftGlyph(g, -Math.floor(b.x0), 0);
    g.adv = clamp(Math.ceil(b.x1 - Math.floor(b.x0)) + 1, 1, 60);
    stepIdle();                       // (it fits already: no step)
    fitView();
  },
  flipH() {
    const g = G(), tw = tzGrid(g); checkpoint();
    g.cells = new Set([...g.cells].map(k => { const [c, r] = k.split(',').map(Number); return (Math.round(g.adv) - 1 - c) + ',' + r; }));
    g.strokes = g.strokes.map(st => tw && tzIs(st) ? tzFlipStroke(st, false, g.adv / 2, tw) : ({ ...st, a: st.a == null ? undefined : Math.PI - st.a, pts: st.pts.map((v, i) => i % 2 ? v : g.adv - v) }));
    g.paths = g.paths.map(pt => mapPath(pt, x => g.adv - x, y => y));
  },
  flipV() {
    const g = G(), cap = font.metrics.cap, tw = tzGrid(g); checkpoint();
    g.cells = new Set([...g.cells].map(k => { const [c, r] = k.split(',').map(Number); return c + ',' + (-cap - r - 1); }));
    g.strokes = g.strokes.map(st => tw && tzIs(st) ? tzFlipStroke(st, true, -cap / 2, tw) : ({ ...st, a: st.a == null ? undefined : -st.a, pts: st.pts.map((v, i) => i % 2 ? -cap - v : v) }));
    g.paths = g.paths.map(pt => mapPath(pt, x => x, y => -cap - y));
  },
  clear() {
    const g = G();
    if (isEmpty(g)) return;
    checkpoint(); g.cells = new Set(); g.strokes = []; g.paths = [];
  },
  copy() {
    const g = G();
    clipboard = JSON.stringify({ adv: g.adv, cells: [...g.cells], strokes: g.strokes, paths: g.paths });
    toast(designing() ? 'Drawing copied' : 'Glyph copied');
  },
  paste() {
    if (!clipboard) return;
    const o = JSON.parse(clipboard), label = G().label;
    if (designing()) {                 // design mode: the glyph is added to the canvas, nothing is replaced
      // (where it can be seen: into the view when its own place is out of it, a glyph's always is somewhere round the origin; and
      // over the picture that is in hand or covers it, as a stroke drawn there: it went into the lowest drawing layer)
      const g = { cells: new Set(o.cells), strokes: cleanStrokes(o.strokes), paths: cleanPaths(o.paths) }, box = () => { const b = pathBox({ cs: buildContours(g).filter(goodContour) }); return b || [0, 0, 1, 1]; }, m = viewMid(), s = insets();
      let b = box();
      if (b[2] < (s.l - view.x) / view.z || b[0] > (cw - s.r - view.x) / view.z || b[3] < (s.t - view.y) / view.z || b[1] > (chh - s.b - view.y) / view.z) { shiftGlyph(g, Math.round(m[0] - (b[0] + b[2]) / 2), Math.round(m[1] - (b[1] + b[3]) / 2)); b = box(); }
      Object.assign(o, { cells: [...g.cells], strokes: g.strokes, paths: g.paths });
      inkForDrawing({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 });
      if (!designCanDraw()) return;
      checkpoint();
      const d = designInk();
      for (const c of o.cells) d.cells.add(c);
      d.strokes.push(...freshIds(o.strokes)); d.paths.push(...freshIds(o.paths || []));      // (ids of their own: with those copied from, an undo and redo gave them others)
      return;
    }
    checkpoint();
    font.glyphs[curCp] = { adv: o.adv, cells: new Set(o.cells), strokes: o.strokes, paths: o.paths || [], label };
    stepIdle();                       // (the same drawing, or nothing on nothing: no step)
    fitView();
  },
  trace() {
    if (isPUA(curCp) || curCp === 32) return toast('Custom symbols have no system shape to start from');
    const g = traceGlyph(curCp, $('#traceFamily').value);
    if (!g) return toast('No system shape found for this character');
    checkpoint();
    font.glyphs[curCp] = g;
    fitView();
  },
  traceAll() {
    checkpoint();
    const n = traceAll(true);
    toast(n ? `Filled ${n} empty glyphs` : 'No empty glyphs left to fill');
    if (!n) return stepBack();
    fontChanged();
  },
  toPreview() {
    $('#pvText').value += String.fromCodePoint(curCp);
    togglePanel('preview', true);
    drawPreview();
  },
  remove() {
    if (SET_CPS.has(curCp)) return;
    checkpoint();
    delete font.glyphs[curCp];
    curCp = 65;
    afterLoad();
  },
};

/* ---------------- preview strip ---------------- */

const pv = $('#pvCanvas'), pctx = pv.getContext('2d');
// what the strip was last painted in: the typeface's styles, Volume and light. draw() paints it again when they change
// (the Layer Style window only asks for the canvas). null: never painted, or its window is closed.
let pvLook = null, pvAt = null;
const pvLookNow = () => (fontFxOn() ? JSON.stringify([font.fx, font.volume, font.design && [font.design.light, font.volume && font.design.world]]) : '');

function drawPreview() {
  const s = font.style, m = font.metrics, R = rows();
  const size = +$('#pvSize').value, k = size / R, pad = 14;
  const W = $('.pv-scroll').clientWidth;
  if (!W) { pvLook = null; return; }   // preview panel is closed
  pvLook = pvLookNow();
  const tan = slantTan();
  const items = [];
  let x = pad, line = 0;
  const advOf = cp => {
    const g = font.glyphs[cp], has = g && (!isEmpty(g) || cp === 32);
    return { has, adv: Math.max(0, (has ? g.adv : cp === 32 ? 4 : 6) * s.width + s.tracking) * k };
  };
  const said = $('#pvText').value, bi = TGBidi.has(said), all = [];      // (bi, all: a line that reads right to left is put in order once it is known where it ends)
  let i = 0;
  for (const word of said.split(/(\s+)/)) {      // wrap on whole words
    const cps = [...word].map(c => c.codePointAt(0));
    const wordW = cps.reduce((sum, cp) => sum + advOf(cp).adv, 0);
    if (word.trim() && x + wordW > W - pad && x > pad) { x = pad; line++; }
    for (const cp of cps) {
      const { has, adv } = advOf(cp);
      const place = i; i += cp > 0xffff ? 2 : 1;
      if (x + adv > W - pad && x > pad) { x = pad; line++; }
      if (cp === 32 && x === pad && line) continue;      // (the space a line breaks at does not indent the next one)
      const it = { cp, x, line, has };
      if (cp !== 32) items.push(it);
      if (bi) all.push({ it, i: place, adv });
      x += adv;
    }
  }
  if (bi) {
    const P = TGBidi.levels(said);
    for (let q = 0; q <= line; q++) {
      const row = all.filter(a => a.it.line === q);
      if (!row.length) continue;
      const lv = TGBidi.lineLevels(P, row[0].i, row[row.length - 1].i + 1), w = row.reduce((a, b) => a + b.adv, 0);
      let at = P.base ? Math.max(pad, W - pad - w) : pad;
      for (const r of TGBidi.visualRuns(lv)) {
        const run = row.filter(a => a.i - row[0].i >= r.a && a.i - row[0].i < r.b);
        for (const a of r.level & 1 ? run.reverse() : run) { a.it.x = at; at += a.adv; if (r.level & 1) { const m = TGBidi.mirror(String.fromCodePoint(a.it.cp)).codePointAt(0); if (m !== a.it.cp) { a.it.cp = m; a.it.has = advOf(m).has; } } }
      }
    }
  }
  // boxes only (a drawn B under "The quick brown fox"): why, and what to do, instead of a preview that seems not to work
  const none = $('#pvNone'), hint = !items.length || items.some(it => it.has) ? '' : Object.values(font.glyphs).some(g => !isEmpty(g)) ? 'None of these letters is drawn yet: type ones you have drawn' : 'The letters you draw show here';
  if (none.textContent !== hint) none.textContent = hint;
  none.hidden = !hint;
  pvAt = { items, k, pad, lh: size * 1.12, size };      // (where each letter lies: app-fun-font.js)
  const lh = size * 1.12, H = Math.max((line + 1) * lh + pad * 2, 10);
  pv.width = Math.round(W * dpr); pv.height = Math.round(H * dpr);
  pv.style.width = W + 'px'; pv.style.height = H + 'px';
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  typefaceFxPaint(pctx, pctx => { for (const it of items) {      // (the typeface's styles over the whole strip, app-fx.js)
    pctx.save();
    pctx.translate(it.x, pad + it.line * lh + m.ascent * k);
    pctx.scale(k, k);
    if (it.has) {
      pctx.transform(s.width, 0, -tan, 1, 0, 0);
      pctx.fillStyle = '#fff';
      pctx.fill(gpath(it.cp).p, 'nonzero');
    } else {                          // not drawn yet
      pctx.strokeStyle = 'rgba(255,255,255,0.25)';
      pctx.lineWidth = 1 / k;
      pctx.strokeRect(0.5, -m.cap, 4.5, m.cap);
    }
    pctx.restore();
  } }, false, 'pv|' + W + '|' + size + '|' + $('#pvText').value + '|' + items.map(it => it.has ? tokenOf(gpath(it.cp)) : 0).join(','));
  if (typeof albumPreview === 'function') albumPreview();      // (its empty slots: app-fun-font.js)
}

/* ---------------- export ---------------- */

// A letter of a font file holds at most 65,535 bytes of outline: one letter over it (a long Ribcage stroke) and no program
// opens the font. Such a letter is written with fewer points, no further off than it takes to fit. A font with a letter of so
// much detail is also written on a finer grid (4000 units, not 1000), or rounding breaks its hairlines up.
const OTF_LETTER = 64000, OTF_FINE = 16000;
const otfNum = v => ((v = Math.abs(v)) <= 107 ? 1 : v <= 1131 ? 2 : 3);
function otfBytes(cmds) {
  let n = 0, x = 0, y = 0;
  const to = (a, b) => { n += otfNum(a - x) + otfNum(b - y); x = a; y = b; };
  for (const c of cmds) {
    if (c.type === 'Z') continue;
    n++;
    if (c.type === 'C') { to(c.x1, c.y1); to(c.x2, c.y2); to(c.x, c.y); }
    else if (c.type === 'Q') { const x0 = x, y0 = y; to(c.x1, c.y1); to(c.x, c.y); n += otfNum(x - x0) + otfNum(y - y0); }      // (written as a cubic)
    else to(c.x, c.y);
  }
  return n;
}
function otfPath(cs, X, Y) {
  const path = new opentype.Path();
  for (const c of cs) {
    for (const q of c) {
      if (q[0] === 'M') path.moveTo(X(q[1], q[2]), Y(q[2]));
      else if (q[0] === 'L') path.lineTo(X(q[1], q[2]), Y(q[2]));
      else if (q[0] === 'Q') path.quadraticCurveTo(X(q[1], q[2]), Y(q[2]), X(q[3], q[4]), Y(q[4]));
      else path.curveTo(X(q[1], q[2]), Y(q[2]), X(q[3], q[4]), Y(q[4]), X(q[5], q[6]), Y(q[6]));
    }
    path.close();
  }
  return path;
}
function otfFit(path) {                 // path: its places not rounded yet
  const rings = TGHeavyFont.lines(path.commands, 1, 0.2);
  for (let eps = 0.4, p; ; eps *= 1.25) {
    p = new opentype.Path();
    for (const r of rings) {
      const q = TGHeavyFont.simplify(r, eps), m = q.length;
      if (m < 6) continue;             // (a speck thinner than the error)
      for (let i = 0; i < m; i += 2) p[i ? 'lineTo' : 'moveTo'](Math.round(q[i]), Math.round(-q[i + 1]));
      p.close();
    }
    if (otfBytes(p.commands) <= OTF_LETTER) return p;
  }
}

function buildOpenType(em = 1000) {
  const m = font.metrics, s = font.style, U = em / rows(), tan = slantTan();
  const X = (x, y) => Math.round((x * s.width - y * tan) * U), Y = y => Math.round(-y * U);
  const glyphs = [new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: Math.round(6 * U), path: new opentype.Path() })];
  const cps = Object.keys(font.glyphs).map(Number).filter(cp => cp !== 32 && !isEmpty(font.glyphs[cp])).sort((a, b) => a - b);
  const sp = font.glyphs[32];
  glyphs.push(new opentype.Glyph({
    name: 'space', unicode: 32, path: new opentype.Path(),
    advanceWidth: Math.max(0, Math.round(((sp ? sp.adv : 4) * s.width + s.tracking) * U)),
  }));
  for (const cp of cps) {
    const g = font.glyphs[cp], cs = gpath(cp).cs;
    let path = otfPath(cs, X, Y);
    const n = otfBytes(path.commands);
    if (n > OTF_FINE && em === 1000) return buildOpenType(4000);
    if (n > OTF_LETTER) path = otfFit(otfPath(cs, (x, y) => (x * s.width - y * tan) * U, y => -y * U));
    glyphs.push(new opentype.Glyph({
      name: (cp > 0xffff ? 'u' : 'uni') + cp.toString(16).toUpperCase().padStart(4, '0'), unicode: cp,      // (Adobe's glyph names: uniXXXX has four digits only)
      advanceWidth: Math.max(0, Math.round((g.adv * s.width + s.tracking) * U)), path,      // (a font file has no negative widths)
    }));
  }
  const otf = new opentype.Font({
    familyName: font.name.trim() || 'Untitled', styleName: 'Regular', unitsPerEm: em,
    ascender: Math.round(m.ascent * U), descender: -Math.round(m.descent * U), glyphs,
  });
  // Line heights on Windows, cap and x-height: the typeface's own metrics (opentype.js measures the drawn glyphs, so a font
  // with a few low letters was set with its lines on top of each other, or clipped)
  let top = 0, low = 0;
  for (const g of glyphs) { const b = g.getBoundingBox(); top = Math.max(top, b.y2); low = Math.min(low, b.y1); }
  Object.assign(otf.tables.os2, { usWinAscent: Math.ceil(Math.max(top, otf.ascender)), usWinDescent: Math.ceil(Math.max(-low, -otf.descender)), sCapHeight: Math.round(m.cap * U), sxHeight: Math.round(m.xh * U) });
  return { otf, count: cps.length };
}

// Resolves with how it ended: 'completed', 'cancelled' or 'interrupted' in the desktop program (its native Save dialog
// reports back, desktop/main.js), 'started' in a browser, which never says (its download bar is the only word on it).
const DL_WAIT = new Map();              // file name -> resolvers, oldest first (the desktop program answers by name)
if (window.typegenDownloads) window.typegenDownloads.onDone((name, how) => { const q = DL_WAIT.get(name); if (q && q.length) { q.shift()(how); if (!q.length) DL_WAIT.delete(name); } });
function download(data, filename, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = filename;
  const told = window.typegenDownloads ? new Promise(res => { if (!DL_WAIT.has(filename)) DL_WAIT.set(filename, []); DL_WAIT.get(filename).push(res); }) : Promise.resolve('started');
  a.click();
  told.then(() => URL.revokeObjectURL(a.href));      // (a native dialog can stay open for minutes: the blob is kept until it closes)
  return told;
}
// a name as a file's: letters and digits of any script (an Arabic or accented name keeps its letters), spaces as dashes
const fileWords = (s, or) => String(s || '').normalize('NFC').replace(/[\ufe00-\ufe0f\u20d0-\u20ff]/g, '').replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu, '-').replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').trim().replace(/\s+/g, '-') || or;
const fileBase = () => fileWords(font.name.trim() || 'Untitled', 'font');

function exportFont() {
  if (typeof opentype === 'undefined') return toast('Font export is unavailable: vendor/opentype.min.js is missing from the Typegen folder');
  const { otf, count } = buildOpenType();
  if (!count) return toast('Draw at least one glyph before exporting');
  download(otf.toArrayBuffer(), fileBase() + '.otf', 'font/otf');
  toast(`Exported ${count} glyph${count === 1 ? '' : 's'} to ${fileBase()}.otf`);
}
const projectJSON = () => projectText(true);         // a .typegen.json: the project plus the frozen engines its locks use
const saveProject = async name => {     // (a .typegen.json, or past 50 MB of pictures a .typegen: app-media.js)
  const base = name || fileBase();
  let f;
  try { f = await projectFile(); } catch (err) { console.error(err); return toast('The project was not saved: ' + (err && err.message || err), 8000); }
  const how = await download(f.blob, base + f.ext, f.blob.type);
  if (how === 'cancelled') return toast('Not saved');
  if (how === 'interrupted') return toast('The project was not saved: the file could not be written', 8000);
  if (f.mark === essChanges) essSetDirty(false);      // (nothing changed while it was written)
  const lost = f.lost ? ` · ${f.lost} missing picture${f.lost > 1 ? 's' : ''} left out (not in this browser any more)` : '';
  toast((f.ext === '.typegen' ? `Project saved with its pictures (${Math.round(f.blob.size / 1e6)} MB)` : 'Project saved') + lost, lost ? 8000 : undefined);
};
