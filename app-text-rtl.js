/* Typegen app: text that reads right to left (Hebrew, Arabic…) and lines that mix both ways, for the text layers of
   app-text.js. bidi.js says which way each letter reads and which letters join; here is what the layouts and the caret
   ask of it. A layer with nothing right-to-left in it (textBidiOn false) never comes here and is laid, drawn and typed in
   as before.
     l.dir     'ltr' | 'rtl', or none: Auto, each paragraph the way its first letter reads
     l.align   'start' | 'end' | 'justify-start' | 'justify-end' follow the paragraph's direction (new text starts with
               'start'); 'left', 'right', 'justify' (last line left) and the rest stay what they say
   Lines are laid as pieces (textSpanLay), one for each run of letters of one direction and one setting, each drawn by the
   browser with that direction. A piece that starts or ends inside a joined word has a zero-width joiner there, so its
   letters keep the forms they have in the whole word. Letter spacing would tear joined letters apart: it is left out
   between them. Where letters are placed one by one (a curve, scatter, mixed fonts…) letters that join stay one piece.
   Shares one scope with the other app files. */
'use strict';
const textBidiOn = l => l.dir === 'rtl' || TGBidi.has(String(l.text || ''));
// does a paragraph of this layer read right to left? One with no letters goes as the text's first letter does
function textParaRtl(l, t) {
  if (l.dir) return l.dir === 'rtl';
  const b = TGBidi.baseOf(t);
  if (b !== null) return b === 1;
  for (const q of String(l.text || '').split('\n')) { const v = TGBidi.baseOf(q); if (v !== null) return v === 1; }
  return false;
}
const textRtl = l => textBidiOn(l) && textParaRtl(l, String(l.text || '').split('\n')[0]);
// the alignment as a side: 'left' | 'center' | 'right' | 'justify'…, for a paragraph read this way
const TEXT_SIDES = { start: ['left', 'right'], end: ['right', 'left'], 'justify-start': ['justify', 'justify-right'], 'justify-end': ['justify-right', 'justify'] };
const textSide = (a, rtl) => (TEXT_SIDES[a] ? TEXT_SIDES[a][rtl ? 1 : 0] : a || 'left');
const textAlign = l => textSide(l.align, TEXT_SIDES[l.align] ? textRtl(l) : false);
const textFollows = l => !!TEXT_SIDES[l.align];
// 'left' said as the side the text starts or ends on, and back
function textFollow(l, on) {
  const a = textAlign(l), rtl = textRtl(l), k = on && Object.keys(TEXT_SIDES).find(k => TEXT_SIDES[k][rtl ? 1 : 0] === a);
  l.align = k || a;
}
// a direction set by hand: text that was on the side it starts from is put on the side it starts from now, as other
// programs do; set to the other side by hand it stays there
function textSetDir(l, v) {
  const a = textAlign(l), rtl = textRtl(l);
  if (a === TEXT_SIDES.start[rtl ? 1 : 0]) l.align = 'start'; else if (a === TEXT_SIDES['justify-start'][rtl ? 1 : 0]) l.align = 'justify-start';
  if (v) l.dir = v; else delete l.dir;
}
// for the layouts that take the text apart themselves (Block, Stair, Warp, the curves): the direction of one of its rows,
// { rtl }, or null when nothing in the text reads right to left. A row is a paragraph when the text has Enters, else a part of the one
function textRowDirs(l) {
  if (!textBidiOn(l)) return () => null;
  const raw = String(l.text || ''), many = raw.includes('\n'), one = textParaRtl(l, raw);
  return t => ({ rtl: many ? textParaRtl(l, t) : one });
}
const TEXT_DIRS = [['', 'Auto', 'Direction: Auto, each paragraph the way its first letter reads'], ['ltr', 'Left to right', 'Direction: left to right'], ['rtl', 'Right to left', 'Direction: right to left (Hebrew, Arabic…)']];
// letter spacing that joined letters do not take
const textTrackLost = l => (!!l.tracking || (l.spans || []).some(s => s.tracking)) && TGBidi.hasJoined(String(l.text || ''));

const textClusters = t => (textSeg ? Array.from(textSeg.segment(t), q => q.segment) : Array.from(t));
// which of these clusters take no letter spacing: joined letters, and the spaces and signs between them
function textUntracked(us) {
  const j = us.map(u => TGBidi.hasJoined(u));
  let last = -1;
  for (let i = 0; i < us.length; i++) { if (!j[i]) { if (/^(L|R|AL|EN|AN)$/.test(TGBidi.classOf(us[i]))) last = -1; continue; } if (last >= 0) for (let k = last + 1; k < i; k++) j[k] = true; last = i; }
  return j;
}
// how much of a measured width is letter spacing between joined letters (textMeasure takes it off)
function textTrackOff(g, raw, t) {
  const ls = g.letterSpacing;
  if (ls === '0px' || ls === '0.001px' || !TGBidi.hasJoined(t)) return 0;
  const us = textClusters(t), un = textUntracked(us);
  let off = 0;
  for (let i = 0; i < us.length; i++) {
    if (!un[i]) continue;
    let s = '';
    for (; i < us.length && un[i]; i++) s += us[i];
    const w = raw(s).width;
    g.letterSpacing = '0px'; off += w - raw(s).width; g.letterSpacing = ls;
  }
  return off;
}

// One line in clusters, and where they stand: { us: [{ t, i (its place in the line), lv, un, tie (joined to the one before) }] }
// all: { P: the levels of the whole paragraph, S: its text, at: the line's place in it }, when the line is a part of one
function textDirLine(t, rtl, all) {
  const us = textClusters(t), P = all ? all.P : TGBidi.levels(t, rtl ? 1 : 0), at = all ? all.at : 0, S = all ? all.S : t;
  const end = Math.min(at + t.length, S.length), lv = TGBidi.lineLevels(P, at, end), un = textUntracked(us);
  let i = 0;
  return us.map((u, k) => {
    const same = i < lv.length && S.startsWith(u, at + i), o = { t: u, i, lv: i < lv.length ? lv[i] : rtl ? 1 : 0, un: un[k], tie: same && TGBidi.joinsAt(S, at + i), S, p: at + i };
    i += u.length;
    return o;
  });
}
// a piece r (its letters r.t, from place r.p of S) given a joiner at an end that cuts a joined word; r.z: how many characters
// that put in at its start and end. (A joiner that ends the text is thrown away by the browser: a direction mark after it keeps it)
const TEXT_TIE_END = '\u200d\u200f';
function textJoinEnds(r, S) {
  const a = TGBidi.joinsAt(S, r.p), b = TGBidi.joinsAt(S, r.p + r.t.length);
  if (a || b) { r.t = (a ? '\u200d' : '') + r.t + (b ? TEXT_TIE_END : ''); r.z = [a ? 1 : 0, b ? TEXT_TIE_END.length : 0]; }
}

// textGlyphRun for such a line: a glyph per letter, letters that join as one; gs in the order of the text, each at its
// place (c) from the line's left end, vis the same from left to right
function textDirRun(l, t, rtl) {
  const g = textMeasure, gs = [];
  textSetFont(g, l, TS);
  let pre = '', w0 = 0;
  const us = textDirLine(t, rtl);
  us.forEach((u, k) => {
    const last = gs[gs.length - 1];
    if (last && u.tie) last.ch += u.t; else gs.push({ ch: u.t, level: u.lv, ...(u.lv & 1 ? { rtl: true } : {}), ...(u.un ? { un: true } : {}), n: gs.length });
    pre += u.t;
    if (us[k + 1] && us[k + 1].tie) return;
    const w = Math.max(w0, g.measureText(pre).width / TS), q = gs[gs.length - 1];
    q.w = w - w0; q.hw = q.w / 2; w0 = w;
  });
  const vis = TGBidi.orderRuns(gs);
  let x = 0;
  vis.forEach((q, i) => { q.c = x + q.hw; x += q.w; q.vo = i; });
  return { gs, vis, T: x };
}
// what a glyph of such a line carries over to the layout: its direction, no letter spacing, its line and place across it
const textDirOf = (q, li) => (q.vo === undefined ? null : { ...(q.rtl ? { rtl: true } : {}), ...(q.un ? { un: true } : {}), li, vo: q.vo, ...(q.z ? { z: q.z } : {}) });

// textSpanLay's pieces of one line, in the order of the text, each with its place from the left (vo).
// spanAt(i): the run at place i of the text; idx(cluster): the place of the next cluster drawn; each: a piece for every letter (scatter)
function textDirPieces(l, ln, spanAt, idx, each) {
  const src = String(l.text || ''), whole = ln.at !== undefined && !l.repeat;
  let all = null;
  if (whole) {
    const a = src.lastIndexOf('\n', ln.at - 1) + 1, z = src.indexOf('\n', ln.at), S = src.slice(ln.at ? a : 0, z < 0 ? src.length : z);
    all = { S, P: TGBidi.levels(S, ln.rtl ? 1 : 0), at: ln.at - (ln.at ? a : 0), from: ln.at ? a : 0 };
  }
  const runs = [];
  for (const u of textDirLine(ln.t, ln.rtl, all)) {
    const i = whole ? (src.startsWith(u.t, ln.at + u.i) || u.t !== '-' ? ln.at + u.i : -1) : idx(u.t), r = runs[runs.length - 1];
    const s = i === -1 && r ? r.s : i >= 0 ? spanAt(i) : null, un = u.un && !!((s && s.tracking !== undefined ? s.tracking : l.tracking));
    if (r && r.s === s && r.level === u.lv && r.un === un && (!each || u.tie)) r.t += u.t; else runs.push({ s, t: u.t, level: u.lv, un, S: u.S, p: u.p });
  }
  TGBidi.orderRuns(runs).forEach((r, i) => { r.vo = i; });
  for (const r of runs) { r.rtl = !!(r.level & 1); textJoinEnds(r, r.S); }
  return runs;
}
// a glyph of joined letters (on a curve, scattered) with several settings in it: a glyph for each, side by side in its place.
// widthOf(piece text, span): → width; make(text, span, width): the glyph
function textDirSplit(q, i0, spanAt, widthOf) {
  const parts = [];
  let k = 0;
  for (const u of textClusters(q.ch)) { const s = spanAt(i0 + k), r = parts[parts.length - 1]; if (r && r.s === s) r.t += u; else parts.push({ s, t: u, p: k }); k += u.length; }
  if (parts.length < 2) return null;
  for (const r of parts) { textJoinEnds(r, q.ch); r.w = widthOf(r.t, r.s); }
  const T = parts.reduce((a, r) => a + r.w, 0), kx = (q.k || 1) * (q.sx || 1);
  let x = 0;
  for (const r of q.rtl ? parts.slice().reverse() : parts) { const d = (x + r.w / 2 - T / 2) * kx; r.x = q.x + Math.cos(q.a) * d; r.y = q.y + Math.sin(q.a) * d; r.vo = q.vo + x / Math.max(T, 1e-9) * 0.9; x += r.w; }
  return parts;
}

// Letters that join, on a curve: one piece bent along it, as strips (textWarpRun draws them). q: the piece as it would stand
// straight; at(d): the curve's place and direction d units on from the piece's middle. straight: kept, for letters that need it
let textBendN = 1e6;
function textDirBend(l, q, at) {
  if (textClusters(q.ch).length < 2 || textHs(l) !== 1 || textVs(l) !== 1 || l.shift || l.under || l.strike) return [q];
  const w = q.hw * 2, k = q.k || 1, n = clamp(Math.ceil(w / l.size * 5), 3, 80), out = [], gi = ++textBendN;
  for (let i = 0; i < n; i++) { const u = w * (i + 0.5) / n, p = at((u - q.hw) * k); out.push({ ...q, x: p.x, y: p.y, a: p.a, hw: u, sx: 1, sy: 1, sh: 0, cw: w / n / 2, gi, gx: q.x, gy: q.y, ...(i ? {} : { straight: q }) }); }
  return out;
}

// where point text is held while it is typed: its right side when it starts there (it grows to the left), else its left. A first
// letter that turns the direction flips it over that point, as in other programs. null: a text box, its width is set
const textDirEdge = l => (l.bw ? null : l.x + (String(l.text || '') && textBidiOn(l) && textAlign(l) === 'right' ? textLayout(l).w : 0));
// The same while a setting makes it wider or narrower (its size, font, weight, spacing): textEdgeHold notes where it is held
// before the change (propStart, setText), textEdgeKeep puts it back there after it, unless it was moved itself.
let textHeld = [];
function textEdgeHold() {
  const l = designing() && textTarget();
  textHeld = (l ? textAll(l) : []).filter(o => !o.bw && textBidiOn(o) && textAlign(o) === 'right').map(o => ({ l: o, x: o.x, edge: textDirEdge(o) }));
}
function textEdgeKeep() {
  for (const h of textHeld) { if (h.l.x === h.x && !h.l.bw && textAlign(h.l) === 'right') h.l.x += h.edge - textDirEdge(h.l); h.x = h.l.x; h.edge = textDirEdge(h.l); }
}

/* ----- the caret in text of both ways ----- */
// Each letter drawn, in the order of the text: { i, n (its length), li (line), vo (place across it), rtl, l, r: its left and
// right edges }. A place between two letters of different directions has two spots on the line: after the letter before it
// (stops) and before the letter after it (alt). The caret stands at the first, where the next letter typed usually lands,
// unless a click or an arrow put it at the other (textEd.alt).
function textDirMap(l, lay, key) {
  const src = String(l.text || ''), cells = [];
  const same = (a, b) => a === b || a.toLowerCase() === b.toLowerCase(), g = textMeasure;
  let p = 0;
  // the glyph's letters found in the text, in order: cells for them. edge(w): the upright line at w px from the glyph's left
  const put = (q, edge) => {
    const [z0, z1] = q.z || [0, 0], t = q.ch.slice(z0, q.ch.length - z1), front = q.ch.slice(0, z0), W = g.measureText(q.ch).width;
    let w0 = 0, k = 0;
    for (const u of textClusters(t)) {
      let j = p;
      while (j < src.length && !same(src[j], u[0]) && /\s/.test(src[j])) j++;
      k += u.length;
      if (!(j < src.length && same(src[j], u[0]))) continue;      // (a hyphen put in)
      const w1 = k >= t.length ? W : clamp(g.measureText(front + t.slice(0, k) + (TGBidi.joinsAt(t, k) ? TEXT_TIE_END : '')).width, w0, W);
      cells.push({ i: j, n: u.length, li: q.li, vo: q.vo + (q.rtl ? 1 - k / (t.length + 1) : k / (t.length + 1)) * 0.01, rtl: !!q.rtl, l: edge(q.rtl ? W - w1 : w0), r: edge(q.rtl ? W - w0 : w1) });
      p = j + u.length; w0 = w1;
    }
  };
  const gl = lay.glyphs || [];
  for (let i = 0; i < gl.length;) {
    const q = gl[i], L = q.L || l, size = q.size || l.size;
    let j = i + 1;
    if (q.cw) while (j < gl.length && gl[j].cw && gl[j].gi === q.gi) j++;
    textSetFont(g, textGlyphFont(L, q), size * TS); g.wordSpacing = (((l.wordGap || 0) * size + (q.ws || 0) / textHs(L)) * TS) + 'px';
    if (q.un || q.cw) g.letterSpacing = '0px';
    if (q.cw) {                         // strips: between the two either side, along the letters
      const st = gl.slice(i, j);
      put(q, w => {
        const u = w / TS, n = clamp(st.findIndex(s => s.hw >= u), 1, st.length - 1) || st.length - 1, a = st[Math.max(0, (st[n].hw >= u ? n : st.length - 1) - 1)], b = st[st[n].hw >= u ? n : st.length - 1];
        const f = b.hw > a.hw ? (u - a.hw) / (b.hw - a.hw) : 0, m = (k, t = f) => a[k] + (b[k] - a[k]) * t, x = m('x'), y = m('y'), h = size * m('sy', clamp(f, 0, 1)) * (a.k || 1), an = q.a || b.a ? m('a') : 0, si = Math.sin(an), co = Math.cos(an);
        return [[l.x + x + si * h * 0.8, l.y + y - co * h * 0.8], [l.x + x - si * h * 0.2, l.y + y + co * h * 0.2]];
      });
    } else {                            // as textPaint puts it down
      const fm = g.measureText('Hg'), kx = (q.k || 1) * (q.sx || 1), ky = q.k || 1, vs = textVs(L), base = (q.mid ? textBaseOff(g) / TS - size / 2 : 0) - (textUp(L, size) || 0), si = Math.sin(q.a), co = Math.cos(q.a);
      const top = (base - (fm.fontBoundingBoxAscent || 0) / TS * vs) * ky, bot = (base + (fm.fontBoundingBoxDescent || 0) / TS * vs) * ky, P = (x, y) => [l.x + q.x + co * x - si * y, l.y + q.y + si * x + co * y];
      put(q, w => { const x = (w / TS - q.hw) * kx; return [P(x, top), P(x, bot)]; });
    }
    i = j;
  }
  const chars = new Array(src.length).fill(null), cell = new Array(src.length).fill(null), empty = [], lines = new Map();
  for (const q of cells) { cell[q.i] = q; for (let k = 0; k < q.n; k++) chars[q.i + k] = { a: k ? (q.rtl ? q.l : q.r) : q.l, b: k && q.rtl ? q.l : q.r, rtl: q.rtl }; if (!lines.has(q.li)) lines.set(q.li, []); lines.get(q.li).push(q); }
  for (const list of lines.values()) list.sort((a, b) => a.vo - b.vo);
  const endOf = q => (q.rtl ? q.l : q.r), startOf = q => (q.rtl ? q.r : q.l), stops = [], alt = [];
  textSetFont(textMeasure, l, TS);
  const sm = textMeasure.measureText(' '), spaceEm = sm.width / Math.max((sm.fontBoundingBoxAscent || 0) + (sm.fontBoundingBoxDescent || 0), 1e-6) / textVs(l);
  const up = (textBaseOff(textMeasure) - (sm.fontBoundingBoxAscent || 0)) / TS * l.size, tall = ((sm.fontBoundingBoxAscent || 0) + (sm.fontBoundingBoxDescent || 0)) / TS * l.size;
  for (const ln of lay.lines) if (ln.t === '' && ln.at !== undefined) { const x = l.x + ln.x, y = l.y + (lay.top || 0) + ln.y + ((ln.lh || lay.lh) - l.size) / 2 + up; empty[ln.at] = [[x, y], [x, y + tall]]; }
  let before = null;                    // (the letter that ends at place i, seen or a space at a line's end)
  for (let i = 0; i <= src.length; i++) {
    if (i && src[i - 1] === '\n') before = null;
    for (let k = i - 1; k >= 0 && k > i - 12; k--) if (cell[k]) { if (k + cell[k].n === i) before = cell[k]; break; }
    const next = cell[i] || null, inside = i && !next && chars[i] && chars[i - 1];
    if (i && !chars[i - 1] && before && (src[i - 1] === ' ' || src[i - 1] === '\u00a0') && !next) {      // (a space not drawn: the caret still goes on by its room)
      const [a, b] = stops[i - 1], w = before.rtl ? -spaceEm : spaceEm, dx = b[0] - a[0], dy = b[1] - a[1], to = [[a[0] + dy * w, a[1] - dx * w], [b[0] + dy * w, b[1] - dx * w]];
      chars[i - 1] = before.rtl ? { a: to, b: stops[i - 1], rtl: true } : { a: stops[i - 1], b: to };
      before = { ...before, n: 0, l: before.rtl ? to : before.l, r: before.rtl ? before.r : to };
    }
    const here = before && (!next || (next.li === before.li && chars[i - 1])) ? endOf(before) : null;
    if (inside) stops.push(chars[i - 1].rtl ? chars[i - 1].a : chars[i - 1].b);
    else stops.push(here || (next ? startOf(next) : empty[i] || stops[i - 1] || [[l.x, l.y + (lay.top || 0)], [l.x, l.y + (lay.top || 0) + l.size]]));
    if (here && next && startOf(next)[0] !== here[0]) alt[i] = startOf(next);
    if (next) before = null;
  }
  return { l, key, chars, stops, alt, cell, lines, bidi: true };
}
// the letter whose edge the caret at place i stands at
function textDirCell(m, i, alt) {
  const after = m.cell[i] || null;
  let prev = null;
  for (let k = i - 1; k >= 0 && k > i - 12; k--) if (m.cell[k]) { if (k + m.cell[k].n === i) prev = m.cell[k]; break; }
  return alt || !prev || (after && prev.li !== after.li) ? after : prev;
}
// the caret one step left (dir -1) or right (1) across the line as it is drawn; past the line's end, to the line after or
// before it. → [place, alt]
function textDirStep(l, i, alt, dir) {
  const m = textCaretMap(l), src = String(l.text || ''), at = textDirCell(m, i, alt), list = at && m.lines.get(at.li);
  if (list) {
    const v = list.indexOf(at);
    let g = (at.i === i) === at.rtl ? v + 1 : v;      // (before a letter that reads to the left: on its right)
    g += dir;
    if (g >= 0 && g <= list.length) { const q = list[dir > 0 ? g - 1 : g]; return (dir > 0) === q.rtl ? [q.i, true] : [q.i + q.n, false]; }
  }
  // off the line's end
  const a = src.lastIndexOf('\n', i - 1) + 1, z = src.indexOf('\n', i), para = src.slice(i ? a : 0, z < 0 ? src.length : z), forward = (dir > 0) !== textParaRtl(l, para);
  if (forward) {
    let k = i;
    if (list) k = Math.max(...list.map(q => q.i + q.n));
    if (src[k] === '\n') return [k + 1, false];
    while (k < src.length && src[k] === ' ' && !m.cell[k]) k++;
    return k > i ? [k, false] : [Math.min(src.length, i + (list ? 0 : 1)), false];
  }
  let k = i;
  if (list) k = Math.min(...list.map(q => q.i));
  if (src[k - 1] === '\n') return [k - 1, false];
  return [Math.max(0, k - 1), false];
}
// a key pressed while such a text is typed in: → true when it was taken
function textDirKey(l, ta, ev) {
  if (!textBidiOn(l) || ev.altKey || ev.metaKey) return false;
  const left = ev.key === 'ArrowLeft', right = ev.key === 'ArrowRight', src = String(l.text || '');
  if (!left && !right && ev.key !== 'Home' && ev.key !== 'End') { textEd.alt = false; return false; }
  const back = ta.selectionDirection === 'backward', from = back ? ta.selectionStart : ta.selectionEnd, anchor = back ? ta.selectionEnd : ta.selectionStart, m = textCaretMap(l);
  let to, alt = false;
  if (left || right) {
    const dir = right ? 1 : -1;
    if (ev.ctrlKey) {                   // a word on, the way the paragraph reads
      const a = src.lastIndexOf('\n', from - 1) + 1, z = src.indexOf('\n', from), word = ch => /[\p{L}\p{N}\p{M}_'’]/u.test(ch || '');
      to = from;
      if ((dir > 0) !== textParaRtl(l, src.slice(from ? a : 0, z < 0 ? src.length : z))) { while (to < src.length && word(src[to])) to++; while (to < src.length && !word(src[to])) to++; } else { while (to > 0 && !word(src[to - 1])) to--; while (to > 0 && word(src[to - 1])) to--; }
    } else if (!ev.shiftKey && ta.selectionStart !== ta.selectionEnd) {      // (a selection: to its end on that side)
      const A = m.stops[ta.selectionStart], B = m.stops[ta.selectionEnd], up = Math.abs(A[0][1] - B[0][1]) > 1e-6;
      to = (up ? (dir > 0) === (B[0][1] > A[0][1]) : (dir > 0) === (B[0][0] > A[0][0])) ? ta.selectionEnd : ta.selectionStart;
    } else [to, alt] = textDirStep(l, from, !!textEd.alt, dir);
  } else {
    if (ev.ctrlKey) to = ev.key === 'Home' ? 0 : src.length;
    else {
      const q = textDirCell(m, from, textEd.alt), list = q && m.lines.get(q.li);
      to = !list ? from : ev.key === 'Home' ? Math.min(...list.map(q => q.i)) : Math.max(...list.map(q => q.i + q.n));
    }
  }
  ev.preventDefault();
  textCaretTo(ev.shiftKey ? anchor : to, to, alt);
  return true;
}
// the letter under a point: its place in the text, or -1
function textDirChar(l, p) {
  const m = textCaretMap(l), [x, y] = boxBack(l, p.x, p.y);
  let best = -1, bd = Infinity;
  for (const list of m.lines.values()) for (const q of list) {
    const [a, b] = q.l, ux = b[0] - a[0], uy = b[1] - a[1], h = Math.hypot(ux, uy) || 1, cx = (q.l[0][0] + q.l[1][0] + q.r[0][0] + q.r[1][0]) / 4, cy = (q.l[0][1] + q.l[1][1] + q.r[0][1] + q.r[1][1]) / 4;
    const down = Math.abs((x - cx) * ux + (y - cy) * uy) / h, across = Math.abs((x - cx) * uy - (y - cy) * ux) / h, w = Math.hypot(q.r[0][0] - q.l[0][0], q.r[0][1] - q.l[0][1]) / 2;
    const d = Math.max(0, across - w) + Math.max(0, down - h / 2) * 2;
    if (d < bd) { bd = d; best = q.i; }
  }
  return best;
}
