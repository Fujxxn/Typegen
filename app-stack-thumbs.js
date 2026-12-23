/* Typegen app: Add modifier's moving previews (app-stack.js's wide menu). Hovering a tile shows a small card at the pointer,
   following it (a tile reached with the arrow keys: beside the menu): a sample (a star, a leaf, a picture, a word: whichever shows that modifier's use best) with it at work, made by the modifier's own code. Array
   adds copies one by one, Solidify hollows it, Volume turns round (all on ease-in-out curves), Blender's others take their main setting from none to
   plenty; the rest (Layer Style effects, Colour & blur, Material, Growth, Mirror) fade from the word as it is to the word
   with it and back. Under it, one plain line on what it is good for (THUMB_TIPS).
   A preview's frames are made on its first hover and kept; the card animates only while it shows. Off under ?regress
   unless ?thumbs=on. Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

const THUMB_ON = !/[?&]regress/.test(location.search) || /[?&]thumbs=on/.test(location.search);
const THUMB_W = 132, THUMB_H = 88, THUMB_K = 30;      // (the card in CSS px; the sample is drawn at 100 %: 30 device px per unit)
const THUMB_CSS = `.stk-thumb{position:fixed;z-index:65;pointer-events:none;padding:5px;border-radius:10px;background:linear-gradient(145deg,rgba(40,44,52,.55),rgba(20,22,28,.35));border:1px solid rgba(255,255,255,.22);box-shadow:0 10px 30px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.28);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%)}
.stk-thumb canvas{display:block;width:${THUMB_W}px;height:${THUMB_H}px;border-radius:6px;background:#e4e4e4}
.stk-thumb p{margin:5px 2px 1px;width:${THUMB_W - 4}px;font-size:var(--fs-small,11px);line-height:14px;color:rgba(255,255,255,.92)}`;
// what each one is good for, under its preview: one plain line
const THUMB_TIPS = {
  render: 'Metals, gloss and emission with real reflections, on the solid a Volume makes',
  array3d: 'Repeat pieces round a point in 3D: fans, rings, spirals',
  deform3d: 'Twist, bend or taper solid pieces',
  path3d: 'Sweep pieces along a stroke you drew',
  displace3d: 'A rough, hammered or melted surface',
  random3d: 'Scatter pieces in depth so no two sit the same',
  stroke: 'Outline a shape, a drawing or a word so it stands out',
  bevel: 'Raised or carved look for badges, buttons, logos and type',
  dropShadow: 'Lift anything off the background: a photo, a sticker, a title',
  innerShadow: 'Shapes pressed or cut into the surface',
  outerGlow: 'Neon signs, or a halo to separate something from a photo',
  innerGlow: 'A soft light inside the edges: candy, glass, backlit signs',
  satin: 'Silky folds of light for fabric, ribbon or metal',
  colorOverlay: 'Recolour a whole layer in one go: a drawing, an icon, a picture',
  gradientOverlay: 'Sunset fades, chrome bands, two-tone shapes and titles',
  patternOverlay: 'Fill a shape with a texture or a picture',
  array: 'Repeat a shape into a row, a border, a pattern',
  mirror: 'Draw half a heart, a face or a logo: the other half comes free',
  screw: 'Wreaths, rosettes, mandalas and rings of shapes or text',
  solidify: 'Turn solid shapes into hollow outlines and frames',
  facets: 'Low-poly triangles, mosaic blocks or honeycomb cells, with gaps, lines and lit facets',
  smooth: 'Round off corners, close gaps, fill holes and clear specks in one place',
  wireframe: 'Blueprint or grid-filled technical look',
  displace: 'Rough, distressed, torn or grungy edges',
  wave: 'Flags, water, wobbly or psychedelic shapes',
  simpledeform: 'Bend a shape into an arc, twist or taper it',
  cast: 'Bulge a shape round, as if wrapped on a ball',
  warp: 'Pull one part of a shape, like pinching it',
  explode: 'Shattered, scattered or breaking-apart pieces',
  fractalGlass: 'Repeat and stretch details through vertical ribs of glass',
  material: 'Gold, chrome, plastic or wood; after a Volume, on its 3D shape',
  grain: 'Add film grain, paper tooth or speckles, with gradient and colour controls',
  ascii: 'Overlay characters or image tiles, or use them to rebuild a layer',
  growth: 'Thorns, bones or blades growing out of a drawing or letters',
  volume: 'Real 3D extruded shapes, logos and type, turned in space',
  depth3d: 'A photo, a cut-out or a drawing as a full 3D object, turned in space',
  adj: 'Tweak colour, contrast or blur without touching the layer',
};
// a modifier whose settings sweep (t from 0 to 1) shows them changing; the rest fade between before and after
const THUMB_SWEEP = {
  array: (s, t) => { s.v.count = 1 + Math.round(t * 3); },
  solidify: (s, t) => { s.v.thickness = 16 - t * 13; },      // (from nearly solid to a thin wall: the word hollows)
  // Blender's other modifiers, their main setting taken further than its default so the change reads at this size
  screw: (s, t) => { s.v.angle = t * 360; },
  facets: (s, t) => { Object.assign(s.v, { size: 26 - t * 18, jitter: 0.6, shade: 0.5, gap: 1.2 }); },
  smooth: (s, t) => { s.v.soften = 1 + t * 16; },
  wireframe: (s, t) => { s.v.size = 40 - t * 28; },
  displace: (s, t) => { s.v.strength = t * 18; },
  wave: (s, t) => { s.v.height = t * 22; s.v.width = 70; },
  simpledeform: (s, t) => { s.v.angle = t * 120; },
  cast: (s, t) => { s.v.factor = t; },
  warp: (s, t) => { s.v.strength = t * 2; },
  explode: (s, t) => { s.v.spread = t * 1.6; },
  volume: (s, t) => { Object.assign(s.v, { tilt: 14, turn: -55 + 110 * t, persp: 35 }); },
  depth3d: (s, t) => { Object.assign(s.v, { tilt: 12, turn: -60 + 120 * t, persp: 30, res: 80 }); },
};
const THUMB_N = 12;      // (frames in a sweep; played eased, each blended into the next)
const THUMB_FRAMES = new Map();      // type -> { frames: [{ canvas, ox, oy }], box: [x0, y0, x1, y1] in the sample's px, sweep } | null
let thumbEl = null, thumbRaf = 0, thumbT = 0, thumbType = null, thumbAt = 0;

/* ----- the sample and the frames ----- */
// The samples: modifiers work on drawings, shapes, pictures and type alike, so each preview uses the subject that shows its
// use best (THUMB_SUBJECT). All drawn here, 230 x 150 px.
const THUMB_RED = '#e0402a';
const THUMB_DRAW = {
  star: g => { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 26 : 62, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(115 + r * Math.cos(a), 78 + r * Math.sin(a)); } g.closePath(); g.fill(); },
  leaf: g => { g.beginPath(); g.moveTo(115, 30); g.bezierCurveTo(160, 55, 150, 110, 115, 128); g.bezierCurveTo(80, 110, 70, 55, 115, 30); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.moveTo(115, 40); g.lineTo(115, 122); g.stroke(); },
  halfheart: g => { g.beginPath(); g.moveTo(115, 128); g.bezierCurveTo(70, 95, 40, 70, 55, 42); g.bezierCurveTo(68, 20, 103, 22, 115, 48); g.closePath(); g.fill(); },
  heart: g => { g.beginPath(); g.moveTo(115, 128); g.bezierCurveTo(70, 95, 40, 70, 55, 42); g.bezierCurveTo(68, 20, 103, 22, 115, 48); g.bezierCurveTo(127, 22, 162, 20, 175, 42); g.bezierCurveTo(190, 70, 160, 95, 115, 128); g.fill(); },
  badge: g => { g.beginPath(); g.arc(115, 76, 58, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 13 : 32, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(115 + r * Math.cos(a), 78 + r * Math.sin(a)); } g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over'; },
  flag: g => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f2b134' : THUMB_RED; g.fillRect(35, 30 + i * 22, 160, 22); } },
  bar: g => { g.beginPath(); g.roundRect(30, 62, 170, 30, 15); g.fill(); },
  square: g => { g.fillRect(65, 28, 100, 100); g.fillStyle = '#f2b134'; g.fillRect(90, 53, 50, 50); },
  dots: g => { for (const [x, y, r] of [[80, 60, 20], [118, 52, 17], [150, 72, 22], [100, 98, 19], [138, 108, 15]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } },
  stroke: g => { g.strokeStyle = THUMB_RED; g.lineWidth = 22; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(30, 105); g.bezierCurveTo(70, 20, 110, 130, 145, 60); g.bezierCurveTo(165, 25, 190, 50, 200, 75); g.stroke(); },
  picture: g => { const sky = g.createLinearGradient(0, 18, 0, 132); sky.addColorStop(0, '#6db3f2'); sky.addColorStop(1, '#f6d6a8'); g.fillStyle = sky; g.beginPath(); g.roundRect(30, 18, 170, 114, 8); g.fill();
    g.fillStyle = '#ffcf3a'; g.beginPath(); g.arc(150, 52, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3f8f4a'; g.beginPath(); g.moveTo(30, 132); g.lineTo(30, 100); g.quadraticCurveTo(80, 60, 120, 98); g.quadraticCurveTo(160, 78, 200, 96); g.lineTo(200, 124); g.quadraticCurveTo(200, 132, 192, 132); g.closePath(); g.fill(); },
  word: g => { g.font = '800 104px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Ag', 115, 80); },
  tones: g => { const tone = g.createLinearGradient(40, 30, 180, 120); tone.addColorStop(0, '#222'); tone.addColorStop(1, '#eee'); g.fillStyle = tone; g.beginPath(); g.ellipse(115, 75, 83, 54, -0.18, 0, Math.PI * 2); g.fill(); },
};
// which subject each modifier shows itself on (the star for any not listed)
const THUMB_SUBJECT = {
  render: 'badge', array3d: 'bar', deform3d: 'bar', path3d: 'bar', displace3d: 'badge', random3d: 'star',
  stroke: 'heart', bevel: 'badge', dropShadow: 'picture', innerShadow: 'badge', outerGlow: 'star', innerGlow: 'heart', satin: 'word',
  colorOverlay: 'stroke', gradientOverlay: 'word', patternOverlay: 'heart',
  array: 'star', mirror: 'halfheart', screw: 'leaf', solidify: 'badge', facets: 'heart', smooth: 'square', wireframe: 'heart', displace: 'badge', wave: 'flag', simpledeform: 'bar', cast: 'square', warp: 'square', explode: 'star',
  fractalGlass: 'word',
  material: 'star', grain: 'heart', ascii: 'tones', growth: 'stroke', volume: 'star', depth3d: 'star', adj: 'picture',
};
const THUMB_SAMPLES = new Map();
function thumbSample(kind = 'star') {
  if (THUMB_SAMPLES.has(kind)) return THUMB_SAMPLES.get(kind);
  const c = document.createElement('canvas'); c.width = 230; c.height = 150;
  const g = c.getContext('2d');
  g.fillStyle = THUMB_RED; (THUMB_DRAW[kind] || THUMB_DRAW.star)(g);
  const smp = { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, canvas: c };
  THUMB_SAMPLES.set(kind, smp);
  return smp;
}
// one pass of a modifier over the sample, as the stack runs it (a stand-in drawing layer holding just this modifier)
function thumbPass(smp, s) {
  // (Render and the 3D modifiers work on a Volume's solid: shown inside a run of their own, the sample as one piece)
  if (s.type === 'render' || MOD3D_TYPES.has(s.type)) {
    const v = { ...volCardClean({ depth: 40, bevel: 6, round: 3, tilt: 14, turn: -24, persp: 30 }), pieces: 'whole' };
    s = { type: 'volume', on: true, at: 0, v: s.type === 'render' ? { ...v, ...rmClean(s.v), render: 'rendered' } : v, run: { mods: s.type === 'render' ? [] : [s], render: s.type === 'render' ? s : null } };
  }
  const l = { id: '__thumb', kind: 'ink', name: 'Sample', color: '#e0402a', strokes: [], paths: [], cells: [], fx: { element: [], layer: [], stack: [s] } };
  const at0 = fxPassAt; fxPassAt = null;      // (no place on the design: a stale one would put the sample's pieces there)
  try { return thumbPassRun(smp, s, l); } finally { fxPassAt = at0; }
}
function thumbPassRun(smp, s, l) {
  const T = typeof DOMMatrix !== 'undefined' ? new DOMMatrix([THUMB_K, 0, 0, THUMB_K, 0, 0]) : { a: THUMB_K, b: 0, c: 0, d: THUMB_K, e: 0, f: 0 };
  const r = STACK_LOOKS[s.type] ? stkLookPass(smp.data.slice(), smp.w, smp.h, s, THUMB_K, l, true, T) : fxRun(smp.data.slice(), smp.w, smp.h, [s], THUMB_K, 1, true);
  return r && !r.later ? { canvas: r.canvas, ox: r.ox, oy: r.oy } : null;
}
function thumbMake(type) {
  if (THUMB_FRAMES.has(type)) return THUMB_FRAMES.get(type);
  let out = null;
  try {
    const smp = thumbSample(THUMB_SUBJECT[type]), plain = { canvas: smp.canvas, ox: 0, oy: 0 }, sweep = THUMB_SWEEP[type], frames = [];
    let any = !sweep;
    if (sweep) for (let i = 0; i < THUMB_N; i++) { const s = stkNew(type); sweep(s, i / (THUMB_N - 1)); const f = thumbPass(smp, s); frames.push(f || plain); any = any || !!f; }      // (no change, an Array of one: the word as it is)
    else { const s = stkNew(type); if (type === 'mirror') s.v.line = 'end'; const f = thumbPass(smp, s); if (f) frames.push(plain, f); }
    if (any && frames.length >= 2) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const f of frames) { box[0] = Math.min(box[0], -f.ox); box[1] = Math.min(box[1], -f.oy); box[2] = Math.max(box[2], f.canvas.width - f.ox); box[3] = Math.max(box[3], f.canvas.height - f.oy); }
      out = { frames, box, sweep: !!sweep };
    }
  } catch (e) { out = null; }
  THUMB_FRAMES.set(type, out);
  return out;
}

/* ----- the card ----- */
function thumbCard() {
  if (!document.getElementById('stkThumbCss')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'stkThumbCss', textContent: THUMB_CSS }));
  if (!thumbEl) {
    const cv = document.createElement('canvas'), k = window.devicePixelRatio || 1;
    cv.width = Math.round(THUMB_W * k); cv.height = Math.round(THUMB_H * k);
    thumbEl = mk('div', { className: 'stk-thumb', hidden: true }, cv, mk('p'));
    thumbEl.setAttribute('aria-hidden', 'true');
    document.body.append(thumbEl);
  }
  return thumbEl;
}
function thumbDraw(now) {
  if (!thumbPaint(now)) { thumbRaf = 0; return; }
  thumbRaf = requestAnimationFrame(thumbDraw);
}
// the card's picture at a moment (ms on performance.now's clock); false when there is nothing to show
function thumbPaint(now) {
  const p = thumbType && THUMB_FRAMES.get(thumbType);
  if (!thumbEl || thumbEl.hidden || !p) return false;
  const cv = thumbEl.firstChild, g = cv.getContext('2d'), W = cv.width, H = cv.height, [x0, y0, x1, y1] = p.box;
  const sc = Math.min(W * 0.86 / (x1 - x0), H * 0.82 / (y1 - y0)), dx = (W - (x1 - x0) * sc) / 2 - x0 * sc, dy = (H - (y1 - y0) * sc) / 2 - y0 * sc;
  const put = (f, a) => { g.globalAlpha = a; g.drawImage(f.canvas, dx - f.ox * sc, dy - f.oy * sc, f.canvas.width * sc, f.canvas.height * sc); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  // one round every 2.6 s, every move on an ease-in-out curve (smootherstep): a sweep goes there and back with a rest at
  // each end, blending each frame into the next so the motion is continuous; the rest fade from before to after and back
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10); };
  const t = ((now - thumbAt) / 2600) % 1;
  if (p.sweep) {
    const n = p.frames.length, u = t < 0.5 ? ease((t - 0.06) / 0.38) : ease((0.94 - t) / 0.38), f = u * (n - 1), i = Math.min(n - 2, Math.floor(f)), a = f - i;
    put(p.frames[i], 1); if (a > 0.001) put(p.frames[i + 1], a);
  } else {
    const a = t < 0.5 ? ease((t - 0.12) / 0.26) : ease((0.88 - t) / 0.26);
    put(p.frames[0], 1 - a); put(p.frames[1], a);
  }
  g.globalAlpha = 1;
  return true;
}
// pt: the pointer ({ x, y }, CSS px) when the tile is hovered: the card sits at it and follows it; null from the keyboard
function thumbShow(tile, pt) {
  const type = tile && tile.dataset.id;
  if (!THUMB_ON || !type || type === 'brush' || type.startsWith('item:')) return thumbHide();
  const p = thumbMake(type);
  if (!p) return thumbHide();
  const el = thumbCard(), tip = THUMB_TIPS[type] || '';
  el.lastChild.textContent = tip; el.lastChild.hidden = !tip;
  const r = tile.getBoundingClientRect(), menu = tile.closest('.stk-lib'), m = menu ? menu.getBoundingClientRect() : r;
  el.hidden = false;
  if (pt) thumbAtPointer(pt); else {
  const w = el.offsetWidth, h = el.offsetHeight;
  // from the keyboard: beside the menu, level with the tile (left of it, else right); a menu as wide as the window: under it, below the tile
  // (else above it); never over the tiles unless the window has no room at all
  let x, y = clamp(r.top + r.height / 2 - h / 2, 8, Math.max(8, innerHeight - h - 8));
  if (m.left - w - 8 >= 8) x = m.left - w - 8;
  else if (m.right + 8 + w <= innerWidth - 8) x = m.right + 8;
  else {
    x = clamp(r.left + r.width / 2 - w / 2, 8, Math.max(8, innerWidth - w - 8));
    y = m.bottom + 8 + h <= innerHeight - 8 ? m.bottom + 8 : m.top - h - 8 >= 8 ? m.top - h - 8 : clamp(r.bottom + 6, 8, Math.max(8, innerHeight - h - 8));
  }
  el.style.left = x + 'px'; el.style.top = y + 'px';
  }
  if (thumbType !== type) { thumbType = type; thumbAt = performance.now(); }
  if (!thumbRaf) thumbRaf = requestAnimationFrame(thumbDraw);
}
// at the pointer: just below and right of it, flipped to the other side near the window's edge, the pointer never covered
function thumbAtPointer(pt) {
  const el = thumbEl;
  if (!el || el.hidden) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  let x = pt.x + 14, y = pt.y + 18;
  if (x + w > innerWidth - 8) x = pt.x - w - 14;
  if (y + h > innerHeight - 8) y = pt.y - h - 14;
  el.style.left = clamp(x, 8, Math.max(8, innerWidth - w - 8)) + 'px'; el.style.top = clamp(y, 8, Math.max(8, innerHeight - h - 8)) + 'px';
}
function thumbHide() {
  if (thumbEl) thumbEl.hidden = true;
  thumbType = null;
  if (thumbRaf) { cancelAnimationFrame(thumbRaf); thumbRaf = 0; }
}

/* ----- hooked onto the menu ----- */
{
  const open = stkLibOpen, close = stkLibClose;
  let wait = 0;
  stkLibOpen = function (l) {
    open(l);
    if (!stkLibEl || !THUMB_ON) return;
    // (the preview says what it does: the plain tooltip would lie over its picture)
    for (const t of stkLibEl.querySelectorAll('.stk-tile')) if (t.title && t.dataset.id && t.dataset.id !== 'brush' && !t.dataset.id.startsWith('item:')) { t.setAttribute('aria-description', t.title); t.removeAttribute('title'); }
    let ptr = null;
    const at = (t, byPointer) => { clearTimeout(wait); wait = setTimeout(() => { if (stkLibEl && stkLibEl.contains(t) && !t.hidden) thumbShow(t, byPointer ? ptr : null); }, 140); };
    stkLibEl.addEventListener('pointerover', e => { const t = e.target.closest('.stk-tile'); ptr = { x: e.clientX, y: e.clientY }; if (t) at(t, true); else { clearTimeout(wait); thumbHide(); } });
    stkLibEl.addEventListener('pointermove', e => { ptr = { x: e.clientX, y: e.clientY }; if (thumbType && e.target.closest('.stk-tile')) thumbAtPointer(ptr); });
    stkLibEl.addEventListener('pointerleave', () => { clearTimeout(wait); thumbHide(); });
    stkLibEl.addEventListener('focusin', e => { const t = e.target.closest('.stk-tile'); if (t) at(t); else { clearTimeout(wait); thumbHide(); } });
  };
  stkLibClose = function () { clearTimeout(wait); thumbHide(); close(); };
}
