/* Typegen app: the Text window (design mode), a slim upright window over the canvas that holds every setting a text layer
   has, all of them scrubbed: drag a field left / right (Shift 10x, Alt a tenth), wheel over it, arrow keys in focus; a
   click on its value types one (72*1.5, +10, /2) or lists the choices; a double-click on its name puts the default back.
   Names are fields too: drag the font's name to leaf through the fonts. A strip of switches is swept.
   Only the essentials stand there, a row each. Resting on a row projects its finer settings beside it (hxOpen), gone again
   when the pointer leaves; a notch at a row's edge says there are some, and is lit when one of them is set. Its name at
   the top holds the window's own (size, sound, close).
   It shows while the Text tool is in hand or a text layer is selected (Window › Text, Ctrl Alt T; off under ?regress
   unless ?holo=on), sets every selected text layer at once, and with none selected what the next text starts with.
   Two skins (Preferences › Skins): glass, the app's own, and cyber, the hologram (holoSkin). What follows is the hologram's.
   It answers typing: each key sounds (HOLO.vol, HOLO.kit), knocks the rows from the top down, and a stage projects
   beside it while the typing goes on: the letter, the text as it is and was, a sheet of its letters. Everything shown is
   read from the text.
     colours      hxColour (three fields) and hxArea (the area and the hues under it)
     settings     HT_GROUPS: a row (main) and what it hides (rows), made of num / pick / flags (one entry is one field)
     motion       HX: springs per pane and row, energy of the last keys; one frame loop that stops when all is at rest
     look         symbols (HX_IC) and the stage's pictures (hxLetter, hxScans, hxSheet): app-typeholo-look.js. Colours mean:
                  red the window, cyan what is set (not its default), blue what is live (scrubbed, open, being typed)
   Data: the layer's own (app-text.js). Where it is, its size and the sound: this browser, HOLO_KEY.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- the Text window (hologram) ---------------- */
const HOLO_KEY = 'typegen.holo.v2';
const HOLO = { on: true, x: null, y: null, k: 1, vol: 0.5, kit: 'tick' };
try { const s = JSON.parse(localStorage.getItem(HOLO_KEY)); if (s && typeof s === 'object') for (const k in HOLO) if (typeof s[k] === typeof HOLO[k] || (HOLO[k] === null && Number.isFinite(s[k]))) HOLO[k] = s[k]; } catch (e) { /* the defaults */ }
if (/[?&]regress\b/.test(location.search)) { HOLO.on = /[?&]holo=on/.test(location.search); HOLO.vol = 0; HOLO.x = HOLO.y = null; }
const holoSave = () => { if (/[?&]regress\b/.test(location.search)) return; try { localStorage.setItem(HOLO_KEY, JSON.stringify(HOLO)); } catch (e) { /* storage off */ } };
// Skins (Edit › Preferences › Skins): glass, the app's own (the default), or cyber, the hologram: tilt, glow, springs, the
// stage, the sound. Both are the same window; glass only leaves those out and is drawn by its own styles (styles.css).
const SKIN_KEY = 'typegen.skin.v1';
let holoSkin = 'glass';
try { if (localStorage.getItem(SKIN_KEY) === 'cyber') holoSkin = 'cyber'; } catch (e) { /* the app's own */ }
const hxCyber = () => holoSkin === 'cyber';
const hxStill = () => !hxCyber() || document.documentElement.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ----- what it edits ----- */
// the text layers it sets: every selected one that is not locked; none: TEXT_DEF, what the next text starts with
function holoTargets() {
  const one = textTarget();
  if (!one) return [TEXT_DEF];
  const ids = typeof msIds === 'function' ? msIds() : [], all = ids.map(layerById).filter(l => l && l.kind === 'text' && !l.locked);
  return all.length > 1 ? all : [one];
}
const holoT = () => { const l = textTarget(); return l ? textPart(l) : TEXT_DEF; };      // (letters selected: the window shows and sets theirs, textPart in app-text.js)
const holoReal = () => holoT() !== TEXT_DEF;
let holoBurst = 0;                      // a wheel or key burst is one undo step: ended a moment after its last step
function holoStart() { if (holoReal()) propStart(); }
function holoEnd() { clearTimeout(holoBurst); holoBurst = 0; if (holoReal()) { propEnd(); renderLayers(); syncTextBar(); } else { propGesture = false; syncTextBar(); } }
function holoSet(fn) { for (const t of holoTargets()) fn(textPart(t)); if (textEd) placeTextEditor(); draw(); holoSync(true); }
function holoOnce(fn) { holoStart(); holoSet(fn); holoEnd(); }
// (a setting every text has is written even at its default: Leading put back to 120 % was taken off, and the text's lines and
// box were not a number any more)
const hxPut = (t, k, v, def) => { if (k in TEXT_DEF) t[k] = v; else if (v === def || v === undefined || v === false || v === '') delete t[k]; else t[k] = v; };

/* ----- colour as hue, saturation, brightness ----- */
const hxHsbMemo = new Map();            // a grey keeps the hue it was scrubbed from
function hexHsb(hex) {
  if (hxHsbMemo.has(hex)) return hxHsbMemo.get(hex);
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), hi ? Math.round(d / hi * 100) : 0, Math.round(hi * 100)];
}
function hsbHex(h, s, b) {
  const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * b / 100 * (1 - s / 100 * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); };
  const hex = '#' + f(5) + f(3) + f(1);
  if (hxHsbMemo.size > 200) hxHsbMemo.clear();
  hxHsbMemo.set(hex, [h, s, b]);
  return hex;
}

/* ----- fields: a number, a choice, a strip of switches ----- */
// num: value on the layer -> number shown. px: drag distance for one step. pick: opts() [[value, name], …]
const hxNum = (id, label, title, min, max, step, get, set, o = {}) => ({ kind: 'num', id, label, title, min, max, step, get, set, ...o });
const hxPick = (id, label, title, opts, get, set, o = {}) => ({ kind: 'pick', id, label, title, opts, get, set, ...o });
const hxFlags = (id, title, list, o = {}) => ({ kind: 'flags', id, title, list, ...o });
const hxPx = (id, label, title, key, min, max, o = {}) => hxNum(id, label, title, min, max, 1, t => Math.round((t[key] || 0) * Z100), (t, v) => hxPut(t, key, v / Z100, 0), { def: 0, unit: 'px', ...o });
const hxPct = (id, label, title, key, min, max, def = 0, o = {}) => hxNum(id, label, title, min, max, 1, t => Math.round((t[key] == null ? def / 100 : t[key]) * 100), (t, v) => hxPut(t, key, v / 100, def / 100), { def, unit: '%', ...o });
const hxFlag = (id, name, key, show) => ({ id, name, show, get: t => !!t[key], set: (t, v) => hxPut(t, key, v, false) });
const hxIcon = k => `<svg viewBox="0 0 16 16">${PI[k] || DYN_ICONS[k] || ''}</svg>`;
// a colour: its hue, saturation, brightness (def: the colour a double-click puts back)
const hxColour = (key, get, put, def = '#111111') => ['Hue', 'Sat', 'Bright'].map((n, i) => hxNum(key + n, n, n === 'Sat' ? 'Colour: saturation' : n === 'Hue' ? 'Colour: hue' : 'Colour: brightness', 0, i ? 100 : 360, 1, t => hexHsb(get(t))[i], (t, v) => { const c = hexHsb(get(t)).slice(); c[i] = v; put(t, hsbHex(c[0] % 360.001, c[1], c[2])); }, { unit: i ? '%' : '°', px: i ? 2 : 1, def: hexHsb(def)[i] }));
// a colour area: saturation across, brightness up, at the colour's hue; under it the hues
const hxArea = (key, get, put) => ({ kind: 'area', id: key + 'Area', title: 'Colour area: saturation across, brightness up', get: t => hexHsb(get(t)), set: (t, c) => put(t, hsbHex(...c)) });
const hxBg = t => ({ ...TEXT_BG_DEF, ...t.bg });
const hxBgSet = (t, k, v) => { t.bg = { ...TEXT_BG_DEF, on: true, ...t.bg, [k]: v }; };
const hxDyn = t => (t === TEXT_DEF ? '' : textDyn(t) || '');
const hxFlow = t => !!t.bw && ['', 'fit', 'stair'].includes(hxDyn(t));      // (a box its lines wrap in)
const hxFonts = () => ['own', ...TEXT_FONTS.map(f => f[0]).filter(f => f !== 'own'), ...sysFonts.names.map(n => 'sys:' + n)];
const hxFace = t => (isSysFont(t.family) ? sysFaceOf(t.family, t.style, t.weight, t.italic) : null);
const hxVar = t => { const e = hxFace(t); return !!(e && e.v); };
// OpenType features in plain words (the tag is in the tooltip); the sets a font has are added
const HX_OT = [['dlig', 'Fancy joins'], ['swsh', 'Swashes'], ['salt', 'Other shapes'], ['titl', 'Titling'], ['frac', 'Fractions ½'], ['ordn', 'Ordinals 1st'], ['onum', 'Old figures'], ['lnum', 'Tall figures'], ['tnum', 'Even figures'], ['pnum', 'Fitted figures'], ['zero', 'Slashed 0'], ['hist', 'Historic'], ['case', 'Cap marks']];
function hxOtList(t) {
  const e = hxFace(t), tags = e ? sysFaceTags(e, () => holoSync(true)) : [];
  const list = [{ id: 'liga', name: 'Joined letters', title: 'Ligatures: fi, fl and the like drawn as one', get: q => !q.noliga, set: (q, v) => hxPut(q, 'noliga', !v, false) }];
  for (const [tag, name] of [...HX_OT, ...(tags || []).filter(x => /^ss\d\d$/.test(x)).map(x => [x, 'Set ' + +x.slice(2)])]) {
    if (!tags || !tags.includes(tag)) continue;
    list.push({ id: tag, name, title: `${name} (${tag})`, get: q => (q.ot || []).includes(tag), set: (q, v) => { const l = (q.ot || []).filter(x => x !== tag); if (v) l.push(tag); if (l.length) q.ot = l; else delete q.ot; } });
  }
  return list;
}
const HT_ALIGNS = [['left', 'alignleft', 'Align left'], ['center', 'aligncenter', 'Align centre'], ['right', 'alignright', 'Align right'], ['justify', 'justify', 'Justify, last line left'], ['justify-center', 'justifycenter', 'Justify, last line centred'], ['justify-right', 'justifyright', 'Justify, last line right'], ['justify-all', 'justifyall', 'Justify all lines']];
// a group: main(t) the field that stands in the window, rows(t) what it hides (a line of fields per array). layer: only with
// a text selected. t is the text shown
const HT_GROUPS = [
  { id: 'font', title: 'Font', main: () => hxPick('font', 'Font', 'Font', () => hxFonts().map(f => [f, fontLabel(f)]), q => q.family, (q, v) => { q.family = v; delete q.style; }, { wide: 1, font: 1, def: 'Inter, system-ui, sans-serif' }), rows: t => [
    [hxPick('style', 'Style', 'Style: the faces this font has', q => textStyleOpts(q), q => textStyleValue(q), (q, v) => { const p = textStyleProps(q, v); delete q.style; Object.assign(q, p); })],
    [hxNum('weight', 'Weight', 'Weight', hxVar(t) ? 1 : 100, hxVar(t) ? 1000 : 900, hxVar(t) ? 1 : 100, q => q.weight, (q, v) => { q.weight = v; if (!hxVar(q)) delete q.style; }, { def: 600, px: hxVar(t) ? 0.4 : 22 })],
    [hxFlags('ot', 'OpenType features of this font', hxOtList(t), { chips: 1 })],
  ] },
  { id: 'size', title: 'Size', main: t => hxNum('size', 'Size', 'Size', 1, 6000, 1, q => Math.round(q.size * Z100 * 10) / 10, (q, v) => { q.size = Math.max(v / Z100, 0.02); }, { unit: 'px', def: 72, soft: 400, px: 1, big: 1, off: hxDyn(t) ? 'The size follows the box' : '' }), rows: () => [
    [hxPct('hs', 'Width', 'Horizontal scale: the letters\' width', 'hs', 5, 1000, 100, { soft: 300 })], [hxPct('vs', 'Height', 'Vertical scale: the letters\' height', 'vs', 5, 1000, 100, { soft: 300 })],
    [hxPx('shift', 'Baseline', 'Baseline shift: the letters up or down from their line', 'shift', -6000, 6000, { soft: 200 })],
    [hxPick('script', 'Script', 'Superscript, subscript', () => [['', 'Normal'], ['super', 'Super'], ['sub', 'Sub']], q => q.script || '', (q, v) => hxPut(q, 'script', v, ''), { def: '' })],
  ] },
  { id: 'lead', title: 'Leading', main: () => hxPct('lead', 'Leading', 'Leading: the distance from line to line', 'leading', 50, 400, 120), rows: t => [
    hxDyn(t) && hxDyn(t) !== 'fit' ? [hxPct('lgap', 'Line gap', 'Extra space between lines', 'lineGap', -100, 400, 0, { soft: 200 })] : null,
    hxFlow(t) ? [hxPx('sb', 'Before', 'Space before a paragraph', 'spaceBefore', 0, 60000, { soft: 200 })] : null, hxFlow(t) ? [hxPx('sa', 'After', 'Space after a paragraph', 'spaceAfter', 0, 60000, { soft: 200 })] : null,
  ] },
  { id: 'track', title: 'Tracking', main: () => hxNum('track', 'Tracking', 'Tracking: space between all letters, in thousandths of the size', -500, 2000, 5, q => Math.round(q.tracking * 1000), (q, v) => { q.tracking = v / 1000; }, { def: 0, soft: 400, px: 2 }), rows: () => [
    [hxPct('wgap', 'Words', 'Word space: extra space between words', 'wordGap', -50, 400, 0, { soft: 150 })],
    [hxPick('kern', 'Kerning', 'Kerning: the font\'s own fitting of letter pairs', () => [['', 'Metrics'], ['0', 'Off']], q => (q.nokern ? '0' : ''), (q, v) => hxPut(q, 'nokern', !!v, false), { def: '' })],
  ] },
  { id: 'case', title: 'Letter style', main: () => hxFlags('styles', 'Letter style', [
    { id: 'fb', name: 'T', title: 'Faux bold', cls: 'b', get: q => !!q.fauxB, set: (q, v) => hxPut(q, 'fauxB', v, false) },
    { id: 'it', name: 'T', title: 'Italic', cls: 'i', get: q => !!q.italic, set: (q, v) => { q.italic = v; delete q.style; } },
    { id: 'ac', name: 'TT', title: 'All caps', get: q => q.caps === 'all', set: (q, v) => hxPut(q, 'caps', v ? 'all' : '', '') },
    { ...hxFlag('un', 'T', 'under'), title: 'Underline', cls: 'u' }]), rows: () => [
    [hxFlags('styles2', 'Letter style', [
      { id: 'sc', name: 'Small caps', get: q => q.caps === 'small', set: (q, v) => hxPut(q, 'caps', v ? 'small' : '', '') },
      { ...hxFlag('st', 'Strikethrough', 'strike') },
      { id: 'sp', name: 'Super', title: 'Superscript', get: q => q.script === 'super', set: (q, v) => hxPut(q, 'script', v ? 'super' : '', '') },
      { id: 'sb', name: 'Sub', title: 'Subscript', get: q => q.script === 'sub', set: (q, v) => hxPut(q, 'script', v ? 'sub' : '', '') }], { chips: 1 })],
  ] },
  { id: 'align', title: 'Paragraph', main: () => hxFlags('align', 'Alignment', HT_ALIGNS.slice(0, 3).map(hxAlign), { radio: 1 }), rows: t => [
    [hxFlags('just', 'Justify', HT_ALIGNS.slice(3).filter(a => hxFlow(t) || (textCurveOf(t) && a[0] === 'justify')).map(hxAlign), { radio: 1 })],
    [hxFlags('dir', 'Direction', TEXT_DIRS.map(([v, n, title]) => ({ id: v || 'auto', name: { '': 'Auto', ltr: 'Left to right', rtl: 'Right to left' }[v], title, get: q => (q.dir || '') === v, set: q => textSetDir(q, v) })), { radio: 1, chips: 1 })],
    [hxFlags('valign', 'In the box', t.bw && ['', 'block'].includes(hxDyn(t)) ? ['top', 'middle', 'bottom'].map(v => ({ id: v, name: hxIcon('v' + v), title: { top: 'Top', middle: 'Middle', bottom: 'Bottom' }[v] + ' of the box', get: q => (q.valign || 'top') === v, set: q => hxPut(q, 'valign', v, 'top') })) : [], { radio: 1 })],
    [hxFlags('flow', 'Lines', [
      hxFlow(t) && { ...hxFlag('hyph', 'Hyphens', 'hyphenate'), title: 'Hyphenate: long words may break' }, hxFlow(t) && { ...hxFlag('hang', 'Hang', 'hang'), title: 'Hanging punctuation' },
      t !== TEXT_DEF && { id: 'box', name: 'Box', title: 'Text box: lines wrap (off: point text, a line per Enter)', get: q => !!q.bw, set: (q, v) => { if (!!q.bw !== v) textConvert(q); } }].filter(Boolean), { chips: 1 })],
    t.bw ? [hxPx('bw', 'W', 'Width of the text box', 'bw', 6, 60000, { soft: 2000, def: null }), hxPx('bh', 'H', 'Height of the text box', 'bh', 6, 60000, { soft: 2000, def: null })] : null,
    hxFlow(t) ? [hxPx('inl', 'Left', 'Indent left', 'indentL', 0, 60000, { soft: 300 }), hxPx('inr', 'Right', 'Indent right', 'indentR', 0, 60000, { soft: 300 })] : null,
    hxFlow(t) ? [hxPx('inf', 'First line', 'Indent of the first line (below 0: a hanging indent)', 'indentFirst', -60000, 60000, { soft: 300 })] : null,
  ] },
  { id: 'colour', title: 'Colour', main: () => ({ ...HT_COLOUR[0], swatch: 1 }), rows: () => [[HT_AREA], [HT_COLOUR[1], HT_COLOUR[2]]] },
  { id: 'shape', title: 'Shape', layer: 1, main: () => hxPick('shape', 'Shape', 'Shape: how the text fills its box', () => TEXT_SHAPES.map(([v, n]) => [v, n.replace(' (one size)', '')]), q => hxDyn(q), (q, v) => textSetShape(q, v), { def: '' }), rows: t => {
    const d = hxDyn(t), out = [];
    if (d === 'warp') out.push([hxPick('warp', 'Outline', 'The outline the letters fill', () => TEXT_WARPS, q => q.warp || 'lens', (q, v) => hxPut(q, 'warp', v, 'lens'), { def: 'lens' })], [hxPct('wamt', 'Amount', 'How far the outline departs from the box', 'warpAmt', 5, 100, 80)]);
    if (d === 'warp' && t.warp === 'stack') out.push([hxNum('wseed', 'Shuffle', 'Which side the big letters start', 0, 999, 1, q => q.warpSeed | 0, (q, v) => hxPut(q, 'warpSeed', v, 0), { def: 0, px: 12 })]);
    if (d === 'block') {
      out.push([hxPick('bfill', 'Fill', 'How a line is made to fill the box', () => [['', 'Size'], ['stretch', 'Stretch'], ['letters', 'Letters'], ['space', 'Spacing']], q => q.blockFill || '', (q, v) => hxPut(q, 'blockFill', v, ''), { def: '' })],
        [hxPick('bend', 'Sides', 'The sides the lines follow', () => [['', 'Straight'], ['taper', 'Taper up'], ['taper-down', 'Taper down'], ['bulge', 'Bulge'], ['pinch', 'Pinch']], q => q.bend || '', (q, v) => { hxPut(q, 'bend', v, ''); if (!v) delete q.bendAmt; }, { def: '' })],
        t.bend ? [hxPct('bamt', 'Bend', 'How far the side comes in', 'bendAmt', 5, 90, 50)] : null,
        [hxFlags('emph', 'Emphasis', [{ ...hxFlag('emph', 'Big lines bold', 'emph'), title: 'Weight by emphasis: a larger line is heavier' }], { chips: 1 })]);
    }
    if (d === 'wave') out.push([hxNum('waves', 'Waves', 'Waves across the box', 0.5, 12, 0.1, q => q.waves || 1, (q, v) => hxPut(q, 'waves', v, 1), { def: 1, px: 6 })]);
    if (d === 'spiral') out.push([hxNum('turns', 'Turns', 'Times round', 1, 12, 0.1, q => q.turns || 3, (q, v) => hxPut(q, 'turns', v, 3), { def: 3, px: 6 })]);
    if (textCurveOf(t)) out.push([hxPick('ppos', 'Sits', 'Where the letters sit on the curve', () => [['above', 'Above'], ['center', 'Centre'], ['below', 'Below']], q => q.pathPos || 'above', (q, v) => hxPut(q, 'pathPos', v, 'above'), { def: 'above' })]);
    return out;
  } },
  { id: 'loose', title: 'Scatter', layer: 1, main: () => hxNum('jr', 'Scatter', 'Scatter: each letter turned by chance', 0, 180, 1, q => q.jitRot || 0, (q, v) => hxPut(q, 'jitRot', v, 0), { def: 0, unit: '°', soft: 90 }), rows: t => [
    [hxPct('js', 'Shift', 'Each letter off its line by chance', 'jitShift', 0, 200, 0, { soft: 100 })], [hxPct('jz', 'Sizes', 'Each letter larger or smaller by chance', 'jitSize', 0, 95)],
    [hxNum('jd', 'Shuffle', 'Scattered another way', 0, 999, 1, q => q.jitSeed | 0, (q, v) => hxPut(q, 'jitSeed', v, 0), { def: 0, px: 12 })],
    [hxNum('mix', 'Mix fonts', 'Fonts mixed in: each letter dealt one', 0, 10, 1, q => (q.mix || []).length, (q, v) => { if (!v) { delete q.mix; delete q.mixSeed; return; } const pool = [...(q.mix || []), ...textMixPick(v, [q.family, ...(q.mix || [])])]; q.mix = [...new Set(pool)].slice(0, v); }, { def: 0, px: 20 })],
    textMixOn(t) ? [hxNum('mixd', 'Deal', 'The fonts dealt another way', 0, 999, 1, q => q.mixSeed | 0, (q, v) => hxPut(q, 'mixSeed', v, 0), { def: 0, px: 12 })] : null,
    [hxFlags('fillbox', 'Letters', [t.bw && !hxDyn(t) && { ...hxFlag('repeat', 'Texture', 'repeat'), title: 'Fill the box with the text, over and over' },
      { id: 'mask', name: 'Mask', title: 'The layer above shows only inside these letters', get: q => { const a = font.design.layers[layerIndex(q.id) + 1]; return !!(a && a.clip); }, set: (q, v) => { const a = font.design.layers[layerIndex(q.id) + 1]; if (!a) return toast('Put a picture or a drawing layer above this text first'); hxPut(a, 'clip', v, false); } }].filter(Boolean), { chips: 1 })],
  ] },
  { id: 'echo', title: 'Echo', layer: 1, main: () => hxNum('en', 'Echo', 'Echo: copies of the text behind it', 0, 40, 1, q => q.echoN | 0, (q, v) => { if (!v) { delete q.echoN; return; } if (!q.echoN && q.echoX == null && q.echoY == null) { q.echoX = 0; q.echoY = Math.round(q.size * 35) / 100; } q.echoN = v; }, { def: 0, px: 8 }), rows: () => [
    [hxPct('ef', 'Fade', 'How opaque each copy is against the one before', 'echoFade', 0, 100, 75)],
    [hxPx('ex', 'Across', 'Step across', 'echoX', -6000, 6000, { soft: 200 })], [hxPx('ey', 'Down', 'Step down', 'echoY', -6000, 6000, { soft: 200 })],
    [hxFlags('el', 'Echo', [{ ...hxFlag('echoLine', 'Outlines', 'echoLine'), title: 'The copies as outlines only' }], { chips: 1 })],
  ] },
  { id: 'panel', title: 'Background', layer: 1, main: () => hxPick('bgarea', 'Panel', 'A panel behind the text: what it covers', () => [['', 'Off'], ['box', 'Box'], ['text', 'Text'], ['lines', 'Lines']], q => (q.bg && q.bg.on ? hxBg(q).area : ''), (q, v) => { if (!v) { if (q.bg) hxBgSet(q, 'on', false); } else { hxBgSet(q, 'on', true); hxBgSet(q, 'area', v); } }, { def: '' }), rows: t => {
    if (!t.bg || !t.bg.on) return [];
    const u = (id, label, title, k, min, max) => hxNum(id, label, title, min, max, 1, q => Math.round(hxBg(q)[k] * Z100), (q, v) => hxBgSet(q, k, v / Z100), { unit: 'px', def: Math.round(TEXT_BG_DEF[k] * Z100) });
    const get = q => hxBg(q).color, put = (q, v) => hxBgSet(q, 'color', v), c = hxColour('bg', get, put, TEXT_BG_DEF.color);
    return [[hxPick('bgshape', 'Form', 'Its form', () => TEXT_BG_SHAPES, q => hxBg(q).shape, (q, v) => hxBgSet(q, 'shape', v), { def: 'rect' })],
      ['slant', 'burst'].includes(hxBg(t).shape) ? [hxNum('bgamt', 'Amount', 'How slanted, how spiky', 0, 100, 1, q => Math.round(hxBg(q).amt * 100), (q, v) => hxBgSet(q, 'amt', v / 100), { unit: '%', def: 50 })] : null,
      [hxArea('bg', get, put)], [c[0], c[1]], [c[2], hxNum('bgo', 'Alpha', 'Opacity', 0, 100, 1, q => Math.round(hxBg(q).opacity * 100), (q, v) => hxBgSet(q, 'opacity', v / 100), { unit: '%', def: 100 })],
      [u('bgpx', 'Pad X', 'Room left and right', 'padX', -100, 600), u('bgpy', 'Pad Y', 'Room above and below', 'padY', -100, 600)],
      [u('bgr', 'Round', 'Corner rounding', 'radius', 0, 300), u('bgl', 'Line', 'Outline', 'line', 0, 100)],
      [u('bgdx', 'Drop X', 'Offset shadow across', 'dropX', -200, 200), u('bgdy', 'Drop Y', 'Offset shadow down', 'dropY', -200, 200)]];
  } },
];
const hxAlign = ([v, icon, title]) => ({ id: v, name: hxIcon(icon), title, get: q => textAlign(q) === v, set: q => { q.align = v; } });
const HT_AREA = hxArea('ink', t => t.color || '#111111', (t, v) => { t.color = v; });
const HT_COLOUR = hxColour('ink', t => t.color || '#111111', (t, v) => { t.color = v; });
// the window's own values (not part of the drawing), hidden behind its name
const HT_OWN = { id: 'own', title: 'This window', rows: () => [[hxNum('hk', 'Size', 'Size of this window', 70, 160, 1, () => Math.round(HOLO.k * 100), (t, v) => { HOLO.k = v / 100; holoPlace(); holoSave(); }, { unit: '%', def: 100, own: 1 })],
  hxCyber() && [hxNum('hv', 'Sound', 'Loudness of the keys (0: none)', 0, 100, 1, () => Math.round(HOLO.vol * 100), (t, v) => { HOLO.vol = v / 100; holoSave(); }, { unit: '%', def: 50, own: 1 })],
  hxCyber() && [hxPick('hkit', 'Keys', 'Which recording the keys play', () => HX_KITS, () => HOLO.kit, (t, v) => { HOLO.kit = typeof v === 'number' ? HX_KITS[v][0] : v; holoSave(); hxPop('full'); }, { def: 'tick', own: 1 })]] };
const textCurveOf = t => (t === TEXT_DEF ? null : textCurve(t));

/* ----- the sounds: two recordings of a key, cut into its going down, its coming up and both (typeholo-sfx.js) ----- */
// A key plays its going down when it is pressed and its coming up when it is let go, as a key does. Enter plays the
// recording whole, Backspace what comes up, Space a little lower. The same letter always sounds a hair different from the
// next one (pitch), and no two presses are the same (pitch, loudness, brightness), so a run of them is not one sound
// repeated. At most HX_VOICES at once: the oldest is faded out.
const HX_KITS = [['tick', 'Tick'], ['soft', 'Soft']], HX_VOICES = 8;
let hxAudio = null, hxLastTick = 0, hxClips = null;
const hxVoices = [];
function hxClipsLoad() {                // decoded once, before the first key (no sound is made, so no press is needed for it)
  if (hxClips || typeof TG_HOLO_SFX === 'undefined') return;
  hxClips = {};
  const dec = new OfflineAudioContext(1, 1, 48000);
  for (const [kit, parts] of Object.entries(TG_HOLO_SFX)) for (const [part, b64] of Object.entries(parts)) dec.decodeAudioData(Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer).then(buf => { (hxClips[kit] = hxClips[kit] || {})[part] = buf; }, () => {});
}
function hxSound() {
  if (!(HOLO.vol > 0)) return null;
  hxClipsLoad();
  try { hxAudio = hxAudio || new AudioContext({ latencyHint: 'interactive' }); if (hxAudio.state === 'suspended') hxAudio.resume(); } catch (e) { return null; }
  return hxAudio;
}
// everything goes out through a limiter: keys that fall together never clip
const hxLimits = new WeakMap();
function hxOut(a) {
  let c = hxLimits.get(a);
  if (!c) { c = a.createDynamicsCompressor(); c.threshold.value = -9; c.knee.value = 4; c.ratio.value = 12; c.attack.value = 0.002; c.release.value = 0.08; c.connect(a.destination); hxLimits.set(a, c); }
  return c;
}
// part: 'down' | 'up' | 'full'. rate: how fast it is played (its pitch). len: cut off after so long (s)
function hxPop(part, o) { if (hxCyber()) hxPopNow(part, o); }
function hxPopNow(part, { gain = 1, rate = 1, len = 0, at = 0, steady = false } = {}) {
  const a = hxSound(), kit = hxClips && (hxClips[HOLO.kit] || hxClips.tick), buf = kit && kit[part];
  if (!a || !buf) return;
  const t = a.currentTime + at, s = a.createBufferSource(), g = a.createGain(), hs = a.createBiquadFilter(), dr = k => (steady ? 0 : (Math.random() - 0.5) * k);
  s.buffer = buf; s.playbackRate.value = rate * (1 + dr(0.016));
  hs.type = 'highshelf'; hs.frequency.value = 3500; hs.gain.value = dr(3);
  const v = 1.5 * HOLO.vol * gain * 10 ** (dr(2) / 20);
  g.gain.setValueAtTime(v, t);
  if (len) { g.gain.setValueAtTime(v, t + len * 0.5); g.gain.linearRampToValueAtTime(0, t + len); }
  s.connect(hs).connect(g).connect(hxOut(a));
  s.start(t); if (len) s.stop(t + len + 0.01);
  const voice = { s, g };
  hxVoices.push(voice);
  s.onended = () => { const i = hxVoices.indexOf(voice); if (i >= 0) hxVoices.splice(i, 1); };
  if (hxVoices.length > HX_VOICES) { const old = hxVoices.shift(); old.g.gain.cancelScheduledValues(a.currentTime); old.g.gain.setTargetAtTime(0, a.currentTime, 0.006); old.s.stop(a.currentTime + 0.04); }
}
// a letter's own pitch: within a semitone's third either way
const hxRateOf = ch => 1 + ((((ch || 'a').codePointAt(0) * 37) % 13) / 12 - 0.5) * 0.04;
let hxDown = null;                      // the key held: what its letting go plays
function hxKeySound(kind, ch) {
  const r = hxRateOf(ch);
  hxDown = kind === 'key' ? { rate: r, gain: 0.8 } : kind === 'space' ? { rate: 0.88, gain: 0.8 } : null;
  if (kind === 'del') hxPop('up', { rate: 1.07, gain: HOLO.kit === 'tick' ? 1.6 : 0.9 });
  else if (kind === 'enter') hxPop('full', { rate: 0.93, gain: 1.05 });
  else if (kind === 'space') hxPop('down', { rate: 0.86, gain: 0.95 });
  else hxPop('down', { rate: r });
}
addEventListener('keyup', e => { if (hxDown && (textEd || (document.activeElement && document.activeElement.classList.contains('hx-edit')))) { const d = hxDown; hxDown = null; hxPop('up', d); } }, true);
const hxTick = p => { const n = performance.now(); if (n - hxLastTick < 34) return; hxLastTick = n; hxPop('down', { gain: 0.3, len: 0.05, rate: 1.1 + 0.35 * p, steady: true }); };

/* ----- the panes: the spine (always), the side (a row's finer settings), the stage (while typing) ----- */
const holo = mk('div', { id: 'holo', hidden: true });
holo.setAttribute('role', 'region'); holo.setAttribute('aria-label', 'Text');
const hxRig = mk('div', { className: 'hx-rig' }), hxLink = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
hxLink.id = 'hxLink'; hxLink.innerHTML = '<path class="a"/><path class="b"/><circle r="2.5"/>'; hxLink.setAttribute('aria-hidden', 'true');
holo.append(hxRig);
document.body.append(hxLink, holo);
holo.classList.add(holoSkin); hxLink.classList.add(holoSkin);
function setSkin(skin, keep = true) {
  if (skin === holoSkin) return;
  for (const el of [holo, hxLink]) { el.classList.remove(holoSkin); el.classList.add(skin); }
  holoSkin = skin;
  if (keep && !/[?&]regress\b/.test(location.search)) try { if (skin === 'glass') localStorage.removeItem(SKIN_KEY); else localStorage.setItem(SKIN_KEY, skin); } catch (e) { /* storage off */ }
  hxListClose(); hxOpen(null);
  for (const p of hxPanes.values()) { p.z = p.vz = p.r = p.vr = p.hit = 0; p.wait.length = 0; }
  HX.yaw = HX.yawTo = hxRestYaw(); HX.heat = HX.flash = HX.cut = HX.link = 0; HX.beam = HX.pop = 1;
  hxStageSync(); holoPlace(); holoSync(true);
}
const hxRestYaw = () => (hxCyber() ? -17 : 0);
const hxPanes = new Map();              // id -> { el, body, svg, z, vz, r, vr, wait: [] }: what moves on a spring of its own
function hxSpring(id, el, dist, o = {}) { const p = { id, el, z: 0, vz: 0, r: 0, vr: 0, wait: [], dist, ...o }; el.dataset.pane = id; hxPanes.set(id, p); return p; }
function hxPane(id, title, edge, dist) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'hx-edge'); svg.setAttribute('aria-hidden', 'true');
  const body = mk('div', { className: 'hx-body' }), bloom = svg.cloneNode(), ghosts = edge === 'spine' ? [1, 2, 3].map(i => { const q = svg.cloneNode(); q.setAttribute('class', 'hx-gh g' + i); return q; }) : [];
  bloom.setAttribute('class', 'hx-bloom');
  const el = mk('section', { className: 'hx-pane hx-' + edge }, ...ghosts, mk('i', { className: 'hx-shade' }), mk('i', { className: 'hx-bg' }), bloom, svg, mk('i', { className: 'hx-glow' }), body);
  el.setAttribute('aria-label', title);
  const p = hxSpring(id, el, dist, { body, svg, bloom, ghosts, edge });
  hxSizes.observe(el);
  return p;
}
// the outline of a pane: a hairline with gaps in it, its corners picked out, a cut corner; one bright slab (the spine's
// outer side, a pane's top). The same lines wide and soft under it are its glow (bloom), and, for the spine, stand
// behind it as ghosts.
const hxSizes = new ResizeObserver(list => { for (const en of list) { const p = hxPanes.get(en.target.dataset.pane); if (p) hxEdge(p); } });
function hxEdge(p) {
  const w = p.el.offsetWidth, h = p.el.offsetHeight, c = p.edge === 'spine' ? 12 : 9, f = p.edge === 'spine', r = w - 0.5, b = h - 0.5, k = 8;
  if (!w || !h || p.size === w + 'x' + h) return;
  p.size = w + 'x' + h;
  for (const s of [p.svg, p.bloom, ...p.ghosts]) s.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const line = f ? `M.5 .5H${w - 4.5}V${b}H${c}L.5 ${h - c}Z` : `M.5 .5H${r}V${h - c}L${w - c} ${b}H.5Z`;
  const slab = f ? `M${w - 4} 0H${w}V${h}H${w - 4}Z` : `M0 0H${w * 0.5}L${w * 0.5 - 3} 2.500H0Z`;
  const corners = f ? `M.6 ${k}V.6H${k}M${w - 5 - k} ${b}H${w - 5}M.6 ${h - c - k}V${h - c}L${c} ${b}H${c + k}` : `M${r - k} .6H${r}V${k}M.6 ${h - k}V${b}H${k}M${r} ${h - c - k}V${h - c}L${w - c} ${b}H${w - c - k}`;
  const marks = f ? `M${c + 16} ${h - 4}h5M${c + 23} ${h - 4}h5M${c + 30} ${h - 4}h2M.5 ${h * 0.42}h3M.5 ${h * 0.42 + 4}h3M.5 ${h * 0.42 + 8}h3` : '';
  p.svg.innerHTML = `<path class="l" d="${line}" pathLength="100" stroke-dasharray="${f ? '19 1.2 2 1.2 34 2 1 1 14 1.6 23' : '26 1.5 3 1.5 22 2 44'}"/><path class="s" d="${slab}"/><path class="k" d="${corners}"/><path class="t" d="${marks}"/>${f ? `<path class="c" d="M${w - 2} 1V${h - 1}"/>` : ''}`;
  p.bloom.innerHTML = `<path class="b1" d="${line}"/><path class="b2" d="${slab}"/><path class="b3" d="${line}"/>`;
  for (const g of p.ghosts) g.innerHTML = `<path d="${line}"/>`;
  p.el.style.setProperty('--cut', f ? `polygon(0 0, 100% 0, 100% 100%, ${c}px 100%, 0 calc(100% - ${c}px))` : `polygon(0 0, 100% 0, 100% calc(100% - ${c}px), calc(100% - ${c}px) 100%, 0 100%)`);
}
const hxSheetCv = mk('canvas', { className: 'hx-sheet' }), hxLetterCv = mk('canvas'), hxScanCv = mk('canvas');
for (const c of [hxSheetCv, hxLetterCv, hxScanCv]) c.setAttribute('aria-hidden', 'true');
const hxStage = mk('div', { className: 'hx-stage' }), hxName = mk('span', { className: 'hx-name' });
const hxSwatch = mk('input', { type: 'color', className: 'hx-swatch', title: 'Text colour' });
hxSwatch.setAttribute('aria-label', 'Text colour');
hxSwatch.addEventListener('input', () => { holoStart(); holoSet(t => { t.color = hxSwatch.value; }); });
hxSwatch.addEventListener('change', holoEnd);
const hxSpine = hxPane('spine', 'Text', 'spine', 1), hxSide = hxPane('side', 'More', 'side', 2);
const hxGroups = new Map();             // id -> { def, el, host, side rows… }
(function build() {
  const letter = hxPane('letter', 'Letter', 'tile', 0);
  letter.body.append(hxLetterCv);
  hxStage.append(hxSheetCv, letter.el, hxScanCv);
  hxSide.host = mk('div', { className: 'hx-rows' });
  hxSide.body.append(hxSide.host);
  hxSide.el.prepend(mk('i', { className: 'hx-beam' }, ...Array.from({ length: 9 }, (q, i) => { const d = mk('b'); d.style.cssText = `--x:${(i * 37 % 100) / 100};--y:${(i * 61 % 100) / 100};--d:${(i * 0.31 % 1.9).toFixed(2)}s`; return d; })));
  const close = mk('button', { type: 'button', className: 'hx-x', title: 'Close (Window › Text opens it again)', textContent: 'Close' });
  close.onclick = () => holoToggle(false);
  hxSide.close = close;
  const add = (def, i) => {
    const el = mk('div', { className: 'hx-g' + (def === HT_OWN ? ' hx-top' : '') }, mk('i', { className: 'hx-notch' }), mk('i', { className: 'hx-hit' })), g = { def, el, host: mk('div', { className: 'hx-main' }) };
    if (def === HT_OWN) { hxName.tabIndex = 0; g.host.append(hxName); }
    if (def.id === 'colour') { el.append(hxSwatch); el.classList.add('hx-col'); }
    el.append(g.host);
    el.dataset.g = def.id;
    g.spring = hxSpring('g-' + def.id, el, 1 + i * 0.32, { row: true });
    el.addEventListener('pointerenter', () => hxOpenSoon(g));
    el.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) hxOpen(g); });
    el.addEventListener('focusout', e => { if (!el.contains(e.relatedTarget) && !el.matches(':hover')) hxOpenSoon(null); });
    hxGroups.set(def.id, g);
    hxSpine.body.append(el);
  };
  [HT_OWN, ...HT_GROUPS].forEach(add);
  hxRig.append(hxStage, hxSpine.el);
})();
// the side: what a row hides, beside it. Resting on a row opens it, the pointer crossing other rows on its way does not
// change it; gone a moment after the pointer leaves; kept while a field of it is scrubbed, typed in or listed.
let hxOpenG = null, hxOpenWait = 0, hxScale = 1;
function hxOpenSoon(g) { clearTimeout(hxOpenWait); hxOpenWait = setTimeout(() => { if (!g && (holoScrub || hxListEl || fontPop || holo.querySelector('.hx-edit'))) return hxOpenSoon(null); hxOpen(g); }, g ? (hxOpenG ? 150 : 90) : 260); }
function hxOpen(g) {
  clearTimeout(hxOpenWait);
  if (holoScrub && holoScrub.moved) return;
  if (hxOpenG === g && (!g || hxSide.el.parentNode === g.el)) return;
  if (hxOpenG) hxOpenG.el.classList.remove('open');
  hxOpenG = g;
  hxSide.el.remove(); hxSide.sig = '';
  if (!g || !hxHidden(g).length) { if (g) g.el.classList.add('open'); hxStageSync(); return; }
  g.el.classList.add('open');
  hxSide.size = '';
  g.el.append(hxSide.el);
  hxSideSync();
  hxSideAt();
  hxSide.z = hxStill() ? 0 : -50; hxSide.vz = 0;
  hxStageSync(); hxWake();
}
const hxHidden = g => g.def.rows(holoT()).filter(r => r && r.some(f => f && (f.kind !== 'flags' || f.list.length)));
function hxSideSync() {
  if (!hxOpenG || hxSide.el.parentNode !== hxOpenG.el) return;
  const rows = hxHidden(hxOpenG);
  if (!rows.length) { hxSide.el.remove(); return; }
  hxSide.el.setAttribute('aria-label', hxOpenG.def.title);
  hxRowsInto(hxSide, rows, holoT());
  if (hxOpenG.def === HT_OWN) { if (hxSide.close.parentNode !== hxSide.host) hxSide.host.append(hxSide.close); } else hxSide.close.remove();
}
// its place: level with its row, inside the window's height; to the left, or to the right where there is no room
function hxSideAt() {
  const r = hxOpenG.el.getBoundingClientRect(), k = hxScale, h = hxSide.el.offsetHeight * k, up = Math.max(0, r.top - 4 * k + h - (innerHeight - 30));
  hxSide.el.style.top = (-4 - up / k).toFixed(1) + 'px';
  hxSide.el.style.setProperty('--ry', (hxOpenG.el.offsetHeight / 2 + 4 + up / k).toFixed(1) + 'px');      // (the row's middle: where the beam comes from)
  holo.classList.toggle('flip', holo.offsetLeft < 230 * k);
}

/* ----- rows: built when which fields there are changes, else only their values ----- */
const hxFieldEls = new Map();           // element -> field
const hxShown = (f, t) => { const v = f.get(t); if (f.kind === 'pick') { const o = (f.opts(t) || []).find(([k]) => k === v); return o ? o[1] : f.font ? fontLabel(v) : String(v); } return (Number.isInteger(v) ? v : +(+v).toFixed(2)) + (f.unit || ''); };
function hxFieldEl(f) {
  if (f.kind === 'area') {
    const pad = mk('div', { className: 'hx-pad', tabIndex: 0 }, mk('i', { className: 'hx-dot' })), hue = mk('div', { className: 'hx-hue', tabIndex: 0 }, mk('i', { className: 'hx-dot' })), el = mk('div', { className: 'hx-area' }, pad, hue);
    pad.setAttribute('role', 'slider'); pad.setAttribute('aria-label', f.title); hue.setAttribute('role', 'slider'); hue.setAttribute('aria-label', 'Colour: hue'); hue.setAttribute('aria-valuemin', 0); hue.setAttribute('aria-valuemax', 360); pad.setAttribute('aria-valuemin', 0); pad.setAttribute('aria-valuemax', 100);
    hxFieldEls.set(el, f);
    return el;
  }
  if (f.kind === 'flags') {
    const el = mk('div', { className: 'hx-flags' + (f.chips ? ' chips' : ''), title: f.title });
    el.setAttribute('role', f.radio ? 'radiogroup' : 'group'); el.setAttribute('aria-label', f.title);
    f.list.forEach((g, i) => {
      const b = mk('button', { type: 'button', className: 'hx-flag ' + (g.cls || ''), innerHTML: g.name, title: g.title || g.name });
      b.dataset.i = i; b.dataset.flag = g.id; b.setAttribute('aria-label', g.title || g.name);
      b.addEventListener('click', e => { if (e.detail === 0) holoOnce(t => g.set(t, f.radio ? true : !g.get(holoT()))); });      // (the keyboard; a press is the sweep's)
      el.append(b);
    });
    hxFieldEls.set(el, f);
    return el;
  }
  const el = mk('div', { className: 'hx-f' + (f.wide ? ' wide' : '') + (f.big ? ' big' : ''), tabIndex: 0, title: f.main ? '' : f.title }), lab = mk('span', { className: 'hx-l' }, mk('span', { textContent: f.label }));
  if (HX_IC[f.id]) { el.icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); el.icon.setAttribute('class', 'hx-ic'); el.icon.setAttribute('viewBox', '0 0 18 14'); el.icon.setAttribute('aria-hidden', 'true'); lab.prepend(el.icon); }
  el.val = mk('b', { className: 'hx-v' });
  el.append(lab, el.val, mk('i', { className: 'hx-p' }));
  if (f.font) el.append(mk('i', { className: 'hx-samp', ariaHidden: 'true' }));
  el.dataset.f = f.id;
  el.setAttribute('role', 'slider'); el.setAttribute('aria-label', f.title);
  hxFieldEls.set(el, f);
  return el;
}
function hxFieldSync(el, f, t) {
  if (f.kind === 'area') {
    const [h, s, b] = f.get(t), [pad, hue] = el.children;
    el.style.setProperty('--h', h); el.style.setProperty('--s', s / 100); el.style.setProperty('--b', b / 100); el.style.setProperty('--c', hsbHex(h, s, b));
    pad.setAttribute('aria-valuenow', s); pad.setAttribute('aria-valuetext', `saturation ${s}%, brightness ${b}%`); hue.setAttribute('aria-valuenow', h); hue.setAttribute('aria-valuetext', h + '°');
    return;
  }
  if (f.kind === 'flags') {
    [...el.children].forEach((b, i) => { const g = f.list[i], on = !!g.get(t), dflt = f.radio ? g.id === 'left' || g.id === 'top' : g.id === 'liga'; b.classList.toggle('on', on); b.classList.toggle('chg', f.radio ? on && !dflt : on !== dflt); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    return;
  }
  const text = hxShown(f, t), v = el.val;
  if (el.shown !== text) { const unit = f.kind === 'num' && f.unit || ''; el.shown = text; v.replaceChildren(unit ? text.slice(0, -unit.length) : text, ...(unit ? [mk('small', { textContent: unit })] : [])); if (!hxStill() && holo.classList.contains('in')) { v.classList.remove('roll'); void v.offsetWidth; v.classList.add('roll'); } }
  el.classList.toggle('off', !!f.off);
  if (f.off) el.title = f.off;
  let p;
  if (f.kind === 'num') { const lo = f.soft && f.min < 0 ? Math.max(f.min, -f.soft) : f.min, hi = f.soft || f.max; p = clamp((f.get(t) - lo) / ((hi - lo) || 1), 0, 1); el.setAttribute('aria-valuemin', f.min); el.setAttribute('aria-valuemax', f.max); el.setAttribute('aria-valuenow', f.get(t)); }
  else { const o = f.opts(t), i = Math.max(0, o.findIndex(([k]) => k === f.get(t))); p = o.length > 1 ? i / (o.length - 1) : 0; el.setAttribute('aria-valuemin', 0); el.setAttribute('aria-valuemax', Math.max(0, o.length - 1)); el.setAttribute('aria-valuenow', i); }
  el.setAttribute('aria-valuetext', text);
  el.style.setProperty('--p', p.toFixed(4));
  if (el.icon) { const d = HX_IC[f.id](p, t); if (el.drawn !== d) { el.drawn = d; el.icon.innerHTML = d; } }
  if (f.font) hxFontFace(el, t);
  el.classList.toggle('set', f.def !== undefined && f.def !== null && f.get(t) !== f.def);
}
function hxRowsInto(p, rows, t) {
  rows = rows.map(r => r.filter(f => f && (f.kind !== 'flags' || f.list.length)));
  const sig = JSON.stringify(rows.map(r => r.map(f => (f.kind === 'flags' ? [f.id, f.list.map(g => g.id)] : [f.id, f.min, f.max, f.step]))));
  if (p.sig !== sig) {
    p.sig = sig;
    for (const el of p.list || []) hxFieldEls.delete(el);
    p.host.replaceChildren(...rows.map(r => mk('div', { className: 'hx-row' }, ...r.map(hxFieldEl))));
    p.list = [...p.host.querySelectorAll('.hx-f, .hx-flags, .hx-area')];
  }
  const fs = rows.flat();
  p.list.forEach((el, i) => { hxFieldEls.set(el, fs[i]); hxFieldSync(el, fs[i], t); });
}

/* ----- shown, placed, kept in step with the text (asked every paint: placeDynBar is wrapped below) ----- */
let holoSig = '', holoOpen = false, holoHide = 0;
const holoWanted = () => HOLO.on && designing() && (tool === 'text' || !!textTarget()) && !document.body.classList.contains('zen');
function holoSync(force) {
  const want = holoWanted();
  if (want !== holoOpen) holoShow(want);
  if (!want) return;
  holo.classList.toggle('busy', !!drag && !holoScrub);      // (a drag on the canvas: the window steps back)
  const t = holoT(), sig = hxSigOf(t);
  if (!force && holoSig === sig) return;
  holoSig = sig;
  for (const g of hxGroups.values()) {
    const d = g.def;
    if (d.layer) { g.el.hidden = t === TEXT_DEF; if (g.el.hidden) { if (hxOpenG === g) hxOpen(null); continue; } }
    if (d.main) hxRowsInto(g, [[{ ...d.main(t), main: 1 }]], t);
    // a notch: this row hides something; lit: one of those is set
    const hid = hxHidden(g).flat().filter(Boolean), set = d !== HT_OWN && hid.some(f => (f.kind === 'flags' ? !f.radio && f.list.some(q => q.id !== 'box' && q.id !== 'liga' && q.get(t)) || f.list.some(q => q.id === 'liga' && !q.get(t)) || (f.radio && f.id !== 'valign' && f.list.some(q => q.get(t))) : f.def !== undefined && f.def !== null && !/^ink|weight/.test(f.id) && f.get(t) !== f.def));
    g.el.classList.toggle('more', hid.length > 0); g.el.classList.toggle('lit', set);
  }
  hxSideSync();
  if (document.activeElement !== hxSwatch) hxSwatch.value = isHex(t.color) ? t.color : '#111111';
  const n = holoTargets().length;
  hxName.textContent = t === TEXT_DEF ? 'Next text' : n > 1 ? n + ' texts' : t.name || 'Text';
  hxScanPush(t);
  if (!textEd) hxLetterOf(t, null);
  if (HOLO.x == null && !drag) holoPlace();      // (clear of the text, which may just have grown or moved)
  hxDirty = true; hxWake();
}
// what the window shows of a text, as one string
const hxSigOf = t => (t === TEXT_DEF ? 'def' : t.id) + (textEd ? '+' + (textSel(textEd.l) ? 's' : '') : '') + holoTargets().length + '#' + sysFonts.token + JSON.stringify(t, (k, v) => (k === 'x' || k === 'y' || k === 'mesh' || k === '_editing' ? undefined : v));
function holoShow(on) {
  holoOpen = on;
  clearTimeout(holoHide);
  if (on) {
    holo.hidden = false;
    holoPlace();
    holo.classList.remove('out'); void holo.offsetWidth; holo.classList.add('in');
    if (hxCyber()) { HX.heat = Math.max(HX.heat, 0.5); if (HOLO.vol > 0) hxClipsLoad(); }
    hxWake();
  } else {
    holo.classList.remove('in'); holo.classList.add('out');
    hxListClose(); hxOpen(null);
    holoHide = setTimeout(() => { if (!holoOpen) holo.hidden = true; }, document.documentElement.classList.contains('no-motion') ? 0 : 170);
  }
}
// where it stands: where it was left, else at the top right of the canvas; always reachable
const hxW = () => (hxCyber() ? 132 : 140);
// under a step's bar (a layer mask's, Select and mask's) while that lies over its place
function holoClear(x, w, y) {
  for (const b of document.querySelectorAll('.vis-bar:not([hidden])')) { const q = b.getBoundingClientRect(); if (q.width && q.left < x + w && q.right > x && y < q.bottom + 8 && y + 60 > q.top) y = q.bottom + 8; }
  return y;
}
let holoLeftOf = null;                  // the text the window stands left of the canvas for
function holoPlace() {
  if (holo.hidden) return;
  hxScale = Math.min(HOLO.k, Math.max(0.6, (innerHeight - 70) / Math.max(hxSpine.el.offsetHeight, 100)));
  const ins = insets(), r = cv.getBoundingClientRect(), w = hxW() * hxScale;
  const con = HOLO.x == null && typeof conEl !== 'undefined' && conEl && !conEl.hidden ? conEl.getBoundingClientRect() : null, x0 = r.right - ins.r - w - 14;      // (beside the Modifier console, not under it)
  let x = HOLO.x == null ? (con && con.left < x0 + w && con.right > x0 ? con.left - w - 8 : x0) : HOLO.x;
  const y = holoClear(x, w, HOLO.y == null ? r.top + ins.t + 18 : HOLO.y);
  // where it stands by itself it would lie over the very text it sets (a long title): then at the left of the canvas, beside
  // the tools, if that is clear. For that text it stays there, not to hop from side to side with every letter
  const l = HOLO.x == null && textTarget(), h = hxSpine.el.offsetHeight * hxScale;
  if (l) {
    const q = worldOutline(l).map(p => [r.left + view.x + p[0] * view.z, r.top + view.y + p[1] * view.z]), xs = q.map(p => p[0]), ys = q.map(p => p[1]);
    const over = at => Math.min(...xs) < at + w && Math.max(...xs) > at && Math.min(...ys) < y + h && Math.max(...ys) > y, left = r.left + ins.l + 66;
    if ((holoLeftOf === l.id || over(x)) && !over(left)) { x = left; holoLeftOf = l.id; } else holoLeftOf = null;
  }
  Object.assign(holo.style, { left: clamp(x, 24 - w, innerWidth - 24) + 'px', top: clamp(y, 34, Math.max(34, innerHeight - 60)) + 'px' });
  hxRig.style.setProperty('--k', hxScale.toFixed(3));
  holo.classList.toggle('flip', holo.offsetLeft < 230 * hxScale);
}
function holoToggle(on = !HOLO.on) { HOLO.on = on; holoSave(); if (on && designing() && !holoWanted()) setTool('text'); holoSync(true); }
addEventListener('resize', holoPlace);
// the stage: out while typing goes on, back in when it stops or a row is being looked at
let hxStageEnd = 0;
function hxStageSync(typed) {
  if (typed) { clearTimeout(hxStageEnd); hxStageEnd = setTimeout(() => { hxStageEnd = 0; hxStageSync(); }, 1900); }
  const on = hxCyber() && !!hxStageEnd && !hxSide.el.parentNode && !!textEd;
  if (hxStage.classList.contains('on') !== on) { hxStage.classList.toggle('on', on); hxDirty = true; }
}

/* ----- scrubbing ----- */
let holoScrub = null;
const hxRange = (f, t) => (f.kind === 'num' ? [f.min, f.max] : [0, Math.max(0, f.opts(t).length - 1)]);
const hxAt = (f, t) => (f.kind === 'num' ? f.get(t) : Math.max(0, f.opts(t).findIndex(([k]) => k === f.get(t))));
function hxGo(f, el, v) {               // set a field to v (a choice: to its place in the list)
  const t = holoT(), [lo, hi] = hxRange(f, t);
  let q = clamp(v, lo, hi);
  q = f.kind === 'num' ? +(Math.round(q / f.step) * f.step).toFixed(3) : Math.round(q);
  q = clamp(q, lo, hi);
  if (q === hxAt(f, t)) return false;
  hxFontFly(f);
  if (f.own) { f.set(t, q); holoSync(true); } else { const opt = f.kind === 'num' ? q : f.opts(t)[q][0]; holoSet(x => f.set(x, opt)); }
  hxTick(clamp((q - lo) / (((f.soft || hi) - lo) || 1), 0, 1));
  hxStep(el);
  return true;
}
// Scrubbing the font: the names fly past and no font is loaded until it rests (110 ms) or is let go. Loading each one flown
// past meant hundreds of files read and handed to the browser behind the scrub, and everything waiting on them.
let hxFontRest = 0;
function hxFontFly(f) {
  if (!f.font) return;
  sysFaceOnly = () => false;
  clearTimeout(hxFontRest);
  hxFontRest = setTimeout(hxFontLand, 110);
}
function hxFontLand() {
  if (!hxFontRest) return;
  clearTimeout(hxFontRest); hxFontRest = 0;
  const t = holoT(), e = hxFace(t);
  sysFaceOnly = holoScrub ? x => x === e || (x === 'own' && t.family === 'own') : null;
  if (e) loadSysFace(e);
  draw(); holoSync(true);
}
hxRig.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.stopPropagation();
  if (e.target === hxSwatch || e.target.closest('.hx-edit')) return;
  if (!e.target.closest('.hx-x')) e.preventDefault();      // (a press never takes the keys from the text being typed)
  const fl = e.target.closest('.hx-flags'), el = e.target.closest('.hx-f');
  if (fl) return hxSweep(e, fl);
  if (e.target.closest('.hx-area')) return hxAreaDown(e);
  if (el) return hxScrubDown(e, el);
  if (e.target.closest('.hx-x')) return;
  if (e.target.closest('.hx-name')) hxMoveDown(e);
});
function hxScrubDown(e, el) {
  const f = hxFieldEls.get(el);
  if (!f || f.off) return;
  hxListClose();
  const t = holoT(), span = hxRange(f, t), perPx = f.px ? (f.kind === 'num' ? f.step : 1) / f.px : f.kind === 'num' ? Math.max(f.step / 3, Math.min(((f.soft || f.max) - Math.max(f.min, -(f.soft || 1e9))) / 260, f.step * 4)) : 1 / Math.max(f.font ? 9 : 16, 120 / Math.max(1, span[1] + 1));
  const s = holoScrub = { f, el, v: hxAt(f, t), sx: e.clientX, last: e.clientX, moved: false, value: !!e.target.closest('.hx-v') };
  const move = ev => {
    if (!s.moved && Math.abs(ev.clientX - s.sx) < 3 && !document.pointerLockElement) return;
    if (!s.moved) { s.moved = true; s.last = s.sx; el.classList.add('scrub'); document.body.classList.add('hx-scrubbing'); if (!f.own) holoStart(); try { const q = el.requestPointerLock && el.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (er) { /* a plain drag */ } }
    const dx = document.pointerLockElement ? ev.movementX : ev.clientX - s.last;
    s.last = ev.clientX;
    const [lo, hi] = hxRange(f, holoT());
    s.v = clamp(s.v + dx * perPx * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1), lo, hi);
    hxGo(f, el, s.v);
  };
  const up = ev => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    if (document.pointerLockElement) document.exitPointerLock();
    el.classList.remove('scrub'); document.body.classList.remove('hx-scrubbing');
    holoScrub = null;
    if (f.font) { if (hxFontRest) hxFontLand(); sysFaceOnly = null; }
    if (s.moved) { if (!f.own) holoEnd(); }
    else if (ev.type === 'pointerup' && s.value) { if (f.kind === 'num') hxType(el, f); else hxList(el, f); }
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}
// the colour area: pressed, the colour is the one there; dragged, it follows (Shift: one way only, Alt: a tenth)
function hxAreaSet(f, el, c) {
  const [h, s, b] = f.get(holoT()), q = [Math.round(clamp(c[0], 0, 360)), Math.round(clamp(c[1], 0, 100)), Math.round(clamp(c[2], 0, 100))];
  if (q[0] === h && q[1] === s && q[2] === b) return;
  holoSet(t => f.set(t, q));
  hxTick(q[2] / 100); hxStep(el);
}
function hxAreaDown(e) {
  const el = e.target.closest('.hx-area'), f = hxFieldEls.get(el), hue = !!e.target.closest('.hx-hue'), box = (hue ? el.children[1] : el.children[0]).getBoundingClientRect();
  if (!f) return;
  hxListClose();
  let [h, s, b] = f.get(holoT()), x = e.clientX, y = e.clientY, axis = '', ax = 0, ay = 0;
  const at = ev => { if (hue) h = (ev.clientX - box.left) / box.width * 360; else { if (axis !== 'y') s = (ev.clientX - box.left) / box.width * 100; if (axis !== 'x') b = 100 - (ev.clientY - box.top) / box.height * 100; } };
  const hold = () => { h = clamp(h, 0, 360); s = clamp(s, 0, 100); b = clamp(b, 0, 100); hxAreaSet(f, el, [h, s, b]); };
  holoScrub = { f, el, moved: true };
  holoStart(); el.classList.add('scrub');
  if (!e.altKey) at(e);
  hold();
  const move = ev => {
    const dx = ev.clientX - x, dy = ev.clientY - y;
    x = ev.clientX; y = ev.clientY; ax += Math.abs(dx); ay += Math.abs(dy);
    if (!ev.shiftKey) { axis = ''; ax = ay = 0; } else if (!axis && ax + ay > 4) axis = ax >= ay ? 'x' : 'y';
    if (ev.altKey) { if (hue) h += dx / box.width * 36; else { if (axis !== 'y') s += dx / box.width * 10; if (axis !== 'x') b -= dy / box.height * 10; } } else at(ev);
    hold();
  };
  const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); holoScrub = null; el.classList.remove('scrub'); holoEnd(); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}
// a strip of switches: the one pressed is turned, and those the pointer passes over follow it (one of them only: it follows the pointer)
function hxSweep(e, el) {
  const f = hxFieldEls.get(el), first = e.target.closest('.hx-flag');
  if (!f || !first) return;
  const g0 = f.list[+first.dataset.i], to = f.radio ? true : !g0.get(holoT()), seen = new Set();
  holoStart();
  const put = b => {
    const g = b && el.contains(b) && f.list[+b.dataset.i];
    if (!g || (f.radio ? g.get(holoT()) : seen.has(g.id))) return;
    seen.add(g.id);
    holoSet(t => g.set(t, to));
    hxPop(to ? 'down' : 'up', { gain: 0.7 });
    hxKick(hxPanes.get(el.closest('[data-pane]').dataset.pane), 12);
  };
  const move = ev => { const b = document.elementFromPoint(ev.clientX, ev.clientY); put(b && b.closest && b.closest('.hx-flag')); };
  const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); holoEnd(); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  put(first);
}
hxRig.addEventListener('wheel', e => {
  const el = e.target.closest('.hx-f'), f = el && hxFieldEls.get(el), hu = e.target.closest('.hx-hue');
  e.preventDefault(); e.stopPropagation();
  if (hu) {                             // (the hues: a wheel turns them)
    const af = hxFieldEls.get(hu.parentNode), c = af.get(holoT()).slice();
    if (!holoBurst) holoStart();
    clearTimeout(holoBurst);
    c[0] = (c[0] + (e.deltaY < 0 || e.deltaX < 0 ? 1 : -1) * (e.shiftKey ? 10 : 2) + 360) % 360;
    hxAreaSet(af, hu.parentNode, c);
    holoBurst = setTimeout(holoEnd, 450);
    return;
  }
  if (!f || f.off) return;
  if (!f.own && !holoBurst) holoStart();
  clearTimeout(holoBurst);
  hxGo(f, el, hxAt(f, holoT()) + (e.deltaY < 0 || e.deltaX < 0 ? 1 : -1) * (f.kind === 'num' ? f.step : 1) * (e.shiftKey ? 10 : 1));
  if (!f.own) holoBurst = setTimeout(holoEnd, 450);
}, { passive: false });
hxRig.addEventListener('keydown', e => {
  const ar = e.target.closest && e.target.closest('.hx-area'), af = ar && hxFieldEls.get(ar), ad = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (af && ad && !e.ctrlKey && !e.metaKey) {
    e.preventDefault(); e.stopPropagation();
    if (!holoBurst) holoStart();
    clearTimeout(holoBurst);
    const c = af.get(holoT()).slice(), k = e.shiftKey ? 10 : 1;
    if (e.target.classList.contains('hx-hue')) c[0] += (ad[0] + ad[1]) * k; else { c[1] += ad[0] * k; c[2] += ad[1] * k; }
    hxAreaSet(af, ar, c);
    holoBurst = setTimeout(holoEnd, 450);
    return;
  }
  const el = e.target.closest && e.target.closest('.hx-f'), f = el === e.target && hxFieldEls.get(el);
  if (!f || f.off || e.ctrlKey || e.metaKey) return;
  const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (d) {
    e.preventDefault(); e.stopPropagation();
    if (!f.own && !holoBurst) holoStart();
    clearTimeout(holoBurst);
    hxGo(f, el, hxAt(f, holoT()) + d * (f.kind === 'num' ? f.step : 1) * (e.shiftKey ? 10 : 1));
    if (!f.own) holoBurst = setTimeout(holoEnd, 450);
  } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (f.kind === 'num') hxType(el, f); else hxList(el, f); }
});
hxRig.addEventListener('dblclick', e => {
  const l = e.target.closest('.hx-l'), el = l && l.closest('.hx-f'), f = el && hxFieldEls.get(el);
  if (!f || f.off || f.def === undefined || f.def === null) return;
  if (f.own) { f.set(null, f.def); holoSync(true); } else holoOnce(t => f.set(t, f.def));
  hxPop('up', { gain: 0.8 }); hxStep(el);
});
// a value typed: a number, a sum (72*1.5), or a change (+10, *2, /2)
function hxSum(text, now) {
  let s = text.trim().replace(/,/g, '.').replace(/×/g, '*').replace(/(px|%|°)/g, '');
  if (/^[+*/]/.test(s)) s = now + s;
  if (!/^[-+*/().\d\s]+$/.test(s)) return NaN;
  try { return +Function('"use strict";return(' + s + ')')(); } catch (e) { return NaN; }
}
function hxType(el, f) {
  const t = holoT(), ed = mk('input', { className: 'hx-edit', value: String(f.get(t)), spellcheck: false, inputMode: 'decimal' });
  ed.setAttribute('aria-label', f.title);
  el.append(ed);
  const typing = textEd;
  if (typing) typing.keep = true;       // (the text being typed stays being typed)
  let done = false;
  const end = keep => {
    if (done) return;
    done = true;
    const v = hxSum(ed.value, f.get(holoT()));
    ed.remove();
    if (typing && textEd === typing) { typing.ta.focus(); setTimeout(() => { if (textEd === typing) typing.keep = false; }, 0); }
    if (!keep || !Number.isFinite(v)) return;
    const q = +clamp(v, f.min, f.max).toFixed(2);
    if (f.own) { f.set(null, q); holoSync(true); } else holoOnce(x => f.set(x, q));
    hxPop('full', { gain: 0.7, rate: 1.05 }); hxStep(el);
  };
  ed.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Enter') end(true); else if (ev.key === 'Escape') end(false);
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); const v = hxSum(ed.value, f.get(holoT())); if (Number.isFinite(v)) { ed.value = String(+clamp(v + (ev.key === 'ArrowUp' ? 1 : -1) * f.step * (ev.shiftKey ? 10 : 1), f.min, f.max).toFixed(3)); if (f.own) f.set(null, +ed.value); else { holoStart(); holoSet(x => f.set(x, +ed.value)); } hxTick(0.5); } }
    else if (ev.key.length === 1) { hxKeySound('key', ev.key); hxKick(hxPanes.get(el.closest('[data-pane]')?.dataset.pane), 14); HX.heat = Math.min(1, HX.heat + 0.12); hxWake(); }
    else if (ev.key === 'Backspace') hxKeySound('del', '0');
  });
  ed.addEventListener('blur', () => end(true));
  ed.focus(); ed.select();
}
// the choices of a field, listed (a font: the app's own font menu)
let hxListEl = null;
function hxListClose() { if (hxListEl) { hxListEl.remove(); hxListEl = null; } }
function hxList(el, f) {
  hxListClose();
  if (f.font) {
    const typing = textEd;
    if (typing) typing.keep = true;
    openFontPop(el, () => holoT().family, v => holoOnce(t => f.set(t, v)));
    if (typing) { const wait = setInterval(() => { if (fontPop && fontPop.owner === el) return; clearInterval(wait); if (textEd === typing) { typing.ta.focus(); setTimeout(() => { if (textEd === typing) typing.keep = false; }, 0); } }, 80); }
    return;
  }
  const t = holoT(), now = f.get(t), r = el.getBoundingClientRect();
  hxListEl = mk('div', { className: 'hx-list ' + holoSkin }, ...f.opts(t).map(([v, n]) => { const b = mk('button', { type: 'button', textContent: n, className: v === now ? 'on' : '' }); b.setAttribute('role', 'option'); b.setAttribute('aria-selected', v === now); b.onclick = () => { hxListClose(); if (f.own) { f.set(null, v); holoSync(true); } else holoOnce(x => f.set(x, v)); hxPop('full', { gain: 0.7, rate: 1.05 }); }; return b; }));
  hxListEl.setAttribute('role', 'listbox'); hxListEl.setAttribute('aria-label', f.title);
  hxListEl.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  document.body.append(hxListEl);
  const h = hxListEl.offsetHeight;
  Object.assign(hxListEl.style, { left: clamp(r.left, 6, innerWidth - hxListEl.offsetWidth - 6) + 'px', top: (r.bottom + h + 6 < innerHeight ? r.bottom + 2 : Math.max(6, r.top - h - 2)) + 'px', minWidth: r.width + 'px' });
}
addEventListener('pointerdown', e => { if (hxListEl && !hxListEl.contains(e.target)) hxListClose(); }, true);
addEventListener('keydown', e => { if (hxListEl && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); hxListClose(); } }, true);
// the whole window moved by its top or a pane's name
function hxMoveDown(e) {
  const x0 = e.clientX - holo.offsetLeft, y0 = e.clientY - holo.offsetTop;
  hxOpen(null);
  const move = ev => { HOLO.x = ev.clientX - x0; HOLO.y = ev.clientY - y0; HX.lean = clamp(HX.lean + (ev.movementX || 0) * 0.06, -5, 5); holoPlace(); hxWake(); };
  const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); holoSave(); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}

/* ----- motion ----- */
// heat: how lively the typing is (fades over a second or two); flash: the last key (a fifth of a second); cut: a letter
// taken away; lean / yaw: the window's own turn. At rest it stands turned a little, as a hologram does; under the pointer
// it comes round flat, so its fields are sharp and where they look.
const HX = { heat: 0, flash: 0, cut: 0, beam: 1, yaw: hxRestYaw(), yawTo: hxRestYaw(), lean: 0, link: 0, roll: 0, vroll: 0, px: 0, py: 0, pxTo: 0, pyTo: 0, raf: 0, last: 0, ch: '', pop: 1, vpop: 0, widths: [] };
let hxDirty = true;
let hxAway = 0;
// the ghosts behind the spine shift with a pointer near it
addEventListener('pointermove', e => {
  if (!holoOpen || document.pointerLockElement || hxStill()) return;
  const k = hxScale, dx = e.clientX - holo.offsetLeft - hxW() * k / 2, dy = e.clientY - holo.offsetTop - 150 * k, near = Math.abs(dx) < 520 && Math.abs(dy) < 520;
  const x = near ? clamp(dx / 420, -1, 1) : 0, y = near ? clamp(dy / 420, -1, 1) : 0;
  if (Math.abs(x - HX.pxTo) + Math.abs(y - HX.pyTo) < 0.01) return;
  HX.pxTo = x; HX.pyTo = y; hxWake();
}, { passive: true });
hxRig.addEventListener('pointerenter', () => { clearTimeout(hxAway); HX.yawTo = 0; hxWake(); });
hxRig.addEventListener('pointerleave', () => { clearTimeout(hxAway); hxOpenSoon(null); hxAway = setTimeout(() => { if (holoScrub || hxListEl || fontPop || holo.querySelector('.hx-edit')) return; HX.yawTo = hxRestYaw(); hxWake(); }, 350); });
function hxKick(p, v) { if (p && !hxStill()) { p.vz += v * 9; p.vr += (Math.random() - 0.5) * v * 1.2; hxWake(); } }
function hxStep(el) {                   // a field changed by a step: its pane answers
  const p = hxPanes.get(el.closest('[data-pane]') && el.closest('[data-pane]').dataset.pane);
  if (p && !hxStill()) { p.vz = Math.min(p.vz + 14, 60); HX.heat = Math.min(0.6, HX.heat + 0.03); hxWake(); }
}
function holoTyped(kind, ch) {
  if (!holoOpen || !hxCyber()) return;
  hxKeySound(kind, ch);
  HX.link = 1;
  if (kind === 'del') { HX.cut = 1; HX.gone = document.createElement('canvas'); HX.gone.width = hxMask.width; HX.gone.height = hxMask.height; HX.gone.getContext('2d').drawImage(hxTint('#ff8a7e'), 0, 0); HX.heat = Math.min(1, HX.heat + 0.06); }
  else { HX.flash = 1; HX.heat = Math.min(1, HX.heat + 0.14); }
  hxStageSync(true);
  HX.roll += kind === 'del' ? -1 : 1; HX.beam = 0; HX.pop = kind === 'del' ? 0.8 : 0.55; HX.vpop = 9;
  if (!hxStill()) for (const p of hxPanes.values()) p.wait.push({ t: performance.now() + (kind === 'del' ? 0 : HX_HIT) + p.dist * 38, v: (kind === 'enter' ? 30 : kind === 'space' ? 13 : 18) * (kind === 'del' ? -0.7 : 1) * (p.id === 'letter' ? 1.5 : p.id === 'spine' ? 0.5 : 1 - p.dist * 0.14) });
  hxWake();
}
function hxWake() { if (!HX.raf && holoOpen) { HX.last = performance.now(); HX.raf = requestAnimationFrame(hxFrame); } }
const hxSetNow = {};                    // what the rig's style has now (set again only when it changes)
function hxFrame(now) {
  HX.raf = 0;
  if (!holoOpen) return;
  const dt = Math.min(0.033, Math.max(0.001, (now - HX.last) / 1000)), still = hxStill();
  HX.last = now;
  let busy = false;
  const fall = (k, secs) => { HX[k] *= Math.exp(-dt / secs); if (HX[k] < 0.004) HX[k] = 0; else busy = true; };
  fall('heat', 1.1); fall('flash', 0.16); fall('cut', 0.35); fall('link', 0.5);
  if (HX.beam < 1) { HX.beam = Math.min(1, HX.beam + dt / 0.6); busy = true; }
  HX.vpop += ((1 - HX.pop) * 420 - HX.vpop * 22) * dt; HX.pop += HX.vpop * dt;
  if (Math.abs(1 - HX.pop) > 0.002 || Math.abs(HX.vpop) > 0.02) busy = true; else { HX.pop = 1; HX.vpop = 0; }
  HX.vroll += (-HX.roll * 260 - HX.vroll * 26) * dt; HX.roll = clamp(HX.roll + HX.vroll * dt, -3, 3);
  if (Math.abs(HX.roll) > 0.01 || Math.abs(HX.vroll) > 0.1) busy = true; else HX.roll = HX.vroll = 0;
  for (const a of ['px', 'py']) { const to = HX[a + 'To']; HX[a] += (to - HX[a]) * (1 - Math.exp(-dt / 0.12)); if (Math.abs(to - HX[a]) > 0.004) busy = true; else HX[a] = to; }
  if (still) { HX.roll = HX.vroll = HX.px = HX.py = 0; HX.yaw = HX.yawTo; HX.lean = 0; HX.pop = 1; HX.flash = HX.cut = 0; }
  else {
    HX.yaw += (HX.yawTo - HX.yaw) * (1 - Math.exp(-dt / 0.09)); HX.lean *= Math.exp(-dt / 0.15);
    if (Math.abs(HX.yawTo - HX.yaw) > 0.02) busy = true; else HX.yaw = HX.yawTo;
    if (Math.abs(HX.lean) > 0.02) busy = true; else HX.lean = 0;
  }
  const set = (k, v) => { if (hxSetNow[k] !== v) { hxSetNow[k] = v; hxRig.style.setProperty(k, v); } };
  set('transform', `scale(var(--k)) translateX(${hxW() / 2}px) rotateX(${(HX.yaw * -0.18).toFixed(3)}deg) rotateY(${(HX.yaw + HX.lean).toFixed(3)}deg) translateX(${-hxW() / 2}px)`);
  set('--e', Math.min(1, HX.heat * 0.55 + HX.flash * 0.6).toFixed(3));
  set('--cutx', (HX.cut * (Math.random() - 0.5) * 7).toFixed(2) + 'px');
  set('--tilt', (HX.yaw / -17).toFixed(3)); set('--px', HX.px.toFixed(3)); set('--py', HX.py.toFixed(3));
  for (const p of hxPanes.values()) {
    while (p.wait.length && p.wait[0].t <= now) { const w = p.wait.shift(); p.vz += w.v * 9; p.vr += (Math.random() - 0.5) * w.v * 1.6; p.hit = 1; }
    if (p.wait.length) busy = true;
    p.vz += (-p.z * 380 - p.vz * 17) * dt; p.z += p.vz * dt;
    p.vr += (-p.r * 420 - p.vr * 19) * dt; p.r += p.vr * dt;
    p.hit = (p.hit || 0) * Math.exp(-dt / 0.13);
    if (Math.abs(p.z) + Math.abs(p.vz) * 0.05 + Math.abs(p.r) + p.hit > 0.06) { if (p.el.isConnected) busy = true; } else p.z = p.vz = p.r = p.vr = p.hit = 0;
    const s = !p.z && !p.r ? '' : p.row ? `translateX(${(-p.z * 0.24).toFixed(2)}px)` : `translate3d(0,${(-p.z * 0.05).toFixed(2)}px,${p.z.toFixed(2)}px) rotateX(${p.r.toFixed(3)}deg)`;
    if (p.tf !== s) { p.tf = s; p.el.style.transform = s; }
    const h = p.hit.toFixed(2);
    if (p.hs !== h) { p.hs = h; p.el.style.setProperty('--hit', h); }
  }
  if (hxStage.classList.contains('on')) { hxDirty = false; if (!still) busy = true; hxLetter(); hxScans(now); hxSheet(); }      // (the word turns while the stage is out)
  hxTether();
  if (busy) HX.raf = requestAnimationFrame(hxFrame);
}

/* ----- the line from the caret to the Letter pane, a spark running along it after each key ----- */
function hxTether() {
  const a = HX.link;
  hxLink.style.opacity = textEd && a > 0.01 ? Math.min(1, a * 1.4).toFixed(2) : 0;
  if (!textEd || a <= 0.01) return;
  const x0 = +caretBar.getAttribute('x1'), y0 = (+caretBar.getAttribute('y1') + +caretBar.getAttribute('y2')) / 2, r = (hxStage.classList.contains('on') ? hxPanes.get('letter').el : hxSpine.el).getBoundingClientRect();
  if (!Number.isFinite(x0) || !Number.isFinite(y0)) return;
  const side = x0 < r.left ? r.left : x0 > r.right ? r.right : r.left + r.width / 2, x1 = side, y1 = r.top + r.height / 2, mx = x1 + (x0 < x1 ? -1 : 1) * Math.min(40, Math.abs(x1 - x0) * 0.4);
  const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}L${mx.toFixed(1)} ${y1.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
  const [pa, pb, dot] = hxLink.children;
  pa.setAttribute('d', d); pb.setAttribute('d', d);
  const u = clamp(1 - (a - 0.15) / 0.85, 0, 1), L = pa.getTotalLength(), p = pa.getPointAtLength(L * Math.min(1, u * 1.6));
  dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
  pb.style.strokeDasharray = `${(L * 0.12).toFixed(1)} ${L.toFixed(1)}`; pb.style.strokeDashoffset = (-L * Math.min(1, u * 1.6) + L * 0.12).toFixed(1);
}

/* ----- typing is heard here ----- */
document.addEventListener('input', e => {
  if (!textEd || e.target !== textEd.ta) return;
  const k = e.inputType || '', ch = e.data || '', kind = /^delete/.test(k) ? 'del' : /LineBreak|Paragraph/.test(k) ? 'enter' : ch === ' ' ? 'space' : 'key';
  const t = textEd.l, at = textEd.ta.selectionStart;
  hxLetterOf(t, at);
  holoTyped(kind, ch || HX.ch);
  holoSync();
});
document.addEventListener('selectionchange', () => { if (holoOpen && textEd && document.activeElement === textEd.ta) { const was = HX.ch; hxLetterOf(textEd.l, textEd.ta.selectionStart || 1); if (HX.ch !== was) { hxDirty = true; hxWake(); } } });
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.code === 'KeyT' && designing()) { e.preventDefault(); e.stopPropagation(); holoToggle(!(HOLO.on && holoWanted())); }      // (on, but no text in hand to show it for: it comes, with the Text tool)
}, true);

/* ----- in the app: every paint and every change of tool or selection comes through placeDynBar; Window › Text ----- */
document.addEventListener('DOMContentLoaded', () => {
  const place0 = placeDynBar, menu0 = windowMenuItems;
  placeDynBar = function () { const r = place0.apply(this, arguments); holoSync(); return r; };
  windowMenuItems = function () {
    const list = menu0.apply(this, arguments);
    if (designing()) list.splice(Math.max(0, list.indexOf('sep')), 0, { label: 'Text', kbd: 'Ctrl Alt T', checked: HOLO.on && holoWanted(), run: () => holoToggle(!(HOLO.on && holoWanted())) });
    return list;
  };
  holoSync();
});
