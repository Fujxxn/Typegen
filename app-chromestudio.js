/* The 3D Render panel (design mode): one wide panel docked on the right for rendered (PBR) 3D, the canvas beside it as the
   live picture. Pages:
     Generate  an array of extruded profiles: a profile (Arc, Spike, Serrated, Curl, or From selection: the selected layer's
               outline), an arrangement (Spiral, Radial, Mirrored fan, Concentric: vortex.js's patterns), a material set and a
               background; Generate makes a 3D frame of it (csMake); with such a frame selected the controls edit it (csMakeSet)
     Text      a word, a typeface and a preset (each a live render of the word): extruded text centred in the view (csCreate),
               a text layer with a rendered Volume; Metal + spiral array adds an array behind it (app-vortex.js)
     Material  presets on the layer in hand, variations (six, each a picture), the surface, a base colour and gloss
     Lighting  the environment and its area lights (app-render3d.js's rows); a drag on the canvas aims the selected light
     Geometry  extrusion depth, bevel, rotation, perspective
     Output    tone mapping, exposure, bloom, reflections, ambient occlusion, depth of field, samples
   Names say what a control does technically, never a look. Opened by File › New 3D render…, Window › 3D Render, the Volume
   card's Open the 3D Render panel. Data: only what the layers, frames and font.design.world / .render hold. Checks:
   node _test/regress/ui.js chromestudio,studio-make; look: node _test/rigs/generate.js */

const CS = { open: false, el: null, tab: 'make', word: 'TYPE', font: 0, light: 0, vars: [], thumbs: new Map(), aim: null, queue: [] };
const CS_FONTS = [['Inter', 'Inter, system-ui, sans-serif', 900], ['Arial Black', '"Arial Black", Arial, sans-serif', 900], ['Impact', 'Impact, sans-serif', 400],
  ['Georgia', 'Georgia, serif', 700], ['Courier', '"Courier New", monospace', 700], ['Script', '"Segoe Script", "Brush Script MT", cursive', 700]];
const CS_CHROME = { depth: 40, bevel: 6, round: 3, tilt: 10, turn: -25, spin: 0, persp: 30, surface: 'chrome' };
const CS_RECIPES = [
  { id: 'chrome', name: 'Polished metal', hint: 'Mirror metal lit by coloured strip lights on black', v: CS_CHROME, world: 'dark', render: { look: 'punchy', bloom: { on: true, intensity: 0.05 } }, color: '#cccccc' },
  { id: 'vortex', name: 'Metal + spiral array', hint: 'Polished metal text over a spiral array of extruded profiles', v: CS_CHROME, world: 'dark', render: { look: 'punchy', bloom: { on: true, intensity: 0.06 } }, color: '#cccccc', vortex: true },
  { id: 'neon', name: 'Emissive', hint: 'Self-lit surface with bloom', v: { depth: 8, bevel: 3, round: 3, tilt: 0, turn: -12, spin: 0, persp: 20, surface: 'neon' }, world: 'neon', render: { look: 'punchy', bloom: { on: true, intensity: 0.2, radius: 7 } }, color: '#ff2a6d' },
  { id: 'gold', name: 'Gold metal', hint: 'Deep extrusion, round bevel, bright environment', v: { depth: 60, bevel: 10, round: 5, tilt: 8, turn: -18, spin: 0, persp: 25, surface: 'gold' }, world: 'studio', render: { look: 'punchy', bloom: { on: true, intensity: 0.04 } }, color: '#e6bf6b' },
  { id: 'prism', name: 'Spectral reflection', hint: 'Silver reflecting a spectrum strip light', v: { depth: 25, bevel: 8, round: 4, tilt: 14, turn: -30, spin: 0, persp: 35, surface: 'silver' }, world: 'prism', render: { look: 'high', bloom: { on: true, intensity: 0.08 } }, color: '#cccccc' },
  { id: 'toy', name: 'Gloss plastic', hint: 'Deep bevelled dielectric, diffuse light', v: { depth: 45, bevel: 12, round: 6, tilt: 12, turn: -14, spin: 0, persp: 25, surface: 'plastic' }, world: 'overcast', render: { look: 'base', bloom: { on: false } }, color: '#ff4f6d' },
];
const csFont = () => CS_FONTS[CS.font] || CS_FONTS[0];
// the layer the studio works on: the selected one with a Rendered Volume (or any Volume), else none
const csLayer = () => { const l = typeof designSel !== 'undefined' && designSel ? layerById(designSel) : null; return l && csVol(l) ? l : null; };
const csVol = l => (l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack.find(s => s && s.type === 'volume') : null);
const csRend = () => { const d = font.design; if (!d.render) d.render = TGRender.cleanRender(null); return d.render; };
const csClone = o => JSON.parse(JSON.stringify(o));
// a layer's box as { x, y, w, h } (layerBox gives [x0, y0, x1, y1]), or null
const csBox = l => { const b = l && layerBox(l); return b && b.length === 4 && b.every(Number.isFinite) ? { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] } : null; };

/* ---------------- making a piece ---------------- */
function csCreate(word = CS.word, id = 'chrome') {
  const R = CS_RECIPES.find(r => r.id === id) || CS_RECIPES[0], [, family, weight] = csFont();
  word = String(word || 'TYPE').slice(0, 40) || 'TYPE';
  checkpoint();
  // (the part of the canvas the studio leaves in view: the piece is centred and sized there)
  const z = view.z, cvR = cv.getBoundingClientRect(), panelL = CS.el ? CS.el.getBoundingClientRect().left : Infinity, seenW = Math.max(200, Math.min(cw, panelL - cvR.left));
  const cx = (seenW / 2 - view.x) / z, cy = (chh / 2 - view.y) / z, visW = seenW / z;
  const size = Math.max(0.5, Math.min(60, 0.5 * visW / (0.62 * Math.max(1, word.length))));
  const l = { ...newTextLayer(word, cx, cy), name: word, autoName: false, family, weight, size, color: R.color || '#cccccc',
    fx: { element: [], layer: [], stack: [{ type: 'volume', on: true, v: TGVolume.clean({ ...R.v, render: 'rendered' }) }] } };
  if (R.vortex) {      // (the swirl behind: a vortex frame filling the view, its own Dark studio)
    const W = visW * 1.15, H = (chh / z) * 1.15, vx = { ...TGVortex.clean(null), edits: {} };
    const fr = { id: layerId('F'), kind: 'frame3d', name: 'Spiral array', visible: true, locked: false, opacity: 1, x: cx - W / 2, y: cy - H / 2, w: W, h: H,
      scene: { objects: vxParts(vx), camera: { target: [0.3, -0.6, 0], rot: TGCam3D.math.qLookAlong([0.05, 0.12, -1], [0, 1, 0]), dist: 13, ortho: false, lens: 40 }, inCam: true, camLock: true,
        background: '#000000', look: 'rendered', world: TGRender.cleanWorld({ preset: 'dark' }), render: TGRender.cleanRender({ look: 'punchy' }), vortex: vx, _vxFrom: TGVortex.clean(vx) } };
    insertLayer(fr); CS.frame = fr;
  }
  insertLayer(l);
  if (R.vortex) { const ls = font.design.layers, fi = ls.indexOf(CS.frame); ls.splice(fi, 1); ls.splice(ls.indexOf(l), 0, CS.frame); CS.frame = null; }      // (the swirl right under the word)
  font.design.world = TGRender.cleanWorld({ preset: R.world });
  font.design.render = TGRender.cleanRender(R.render);
  // centred in the view by its own box
  try { const b = csBox(l); if (b && b.w > 0) { l.x += cx - (b.x + b.w / 2); l.y += cy - (b.y + b.h / 2); } } catch (e) { /* its box comes with the next paint */ }
  selectLayer(l.id);
  fxRev++; if (typeof f3dCache !== 'undefined') f3dCache.clear();
  renderLayers(); renderProps(); scheduleSave(); draw();
  csGo('look');
  return l;
}
// a recipe on the layer in hand: its surface, shape, room and tone (its words and typeface stay)
function csApplyRecipe(id) {
  const l = csLayer(), R = CS_RECIPES.find(r => r.id === id);
  if (!l || !R) return;
  checkpoint();
  const s = csVol(l);
  s.v = TGVolume.clean({ ...R.v, render: 'rendered' });
  if (R.color && l.kind === 'text') l.color = R.color;
  font.design.world = TGRender.cleanWorld({ preset: R.world }); font.design.render = TGRender.cleanRender(R.render);
  fxRev++; renderProps(); draw(); csRefresh();
}

/* ---------------- Shuffle ---------------- */
const CS_METALS = ['chrome', 'darkchrome', 'silver', 'gold', 'chrome', 'chrome'], CS_WORLDS = ['dark', 'neon', 'prism', 'studio', 'dark', 'overcast'], CS_TONES = ['punchy', 'high', 'punchy', 'base'];
// six variations of the layer in hand (surface, room with its lights' colours turned, tone, angle), each with its picture
function csShuffle() {
  const l = csLayer();
  if (!l) return [];
  const s = csVol(l), pick = a => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a);
  CS.vars = [];
  for (let i = 0; i < 6; i++) {
    const world = csClone(TGRender.WORLDS[pick(CS_WORLDS)]), hue = rnd(0, 360);
    if (world.base === 'flat') for (const p of world.panels) if (!p.spectral && p.color !== '#ffffff') p.color = csHue(p.color, hue);
    world.panels.forEach(p => { p.dir = r3Dir(r3AzEl(p.dir)[0] + rnd(-40, 40), r3AzEl(p.dir)[1]); });
    const v = TGVolume.clean({ ...s.v, surface: pick(CS_METALS), tint: undefined, rough: undefined, tilt: Math.round(rnd(-15, 25)), turn: Math.round(rnd(-45, 45)), persp: Math.round(rnd(10, 50)), depth: Math.round(rnd(20, 70)), bevel: Math.round(rnd(3, 12)), render: 'rendered' });
    const render = TGRender.cleanRender({ look: pick(CS_TONES), bloom: { on: true, intensity: rnd(0.03, 0.12) } });
    CS.vars.push({ v, world: TGRender.cleanWorld(world), render, thumb: csThumb(l, v, TGRender.cleanWorld(world), render) });
  }
  if (CS.open && CS.tab === 'look') csRender();
  return CS.vars;
}
function csApplyVariant(i) {
  const l = csLayer(), x = CS.vars[i];
  if (!l || !x) return;
  checkpoint();
  csVol(l).v = csClone(x.v); font.design.world = csClone(x.world); font.design.render = csClone(x.render);
  fxRev++; renderProps(); draw(); csRefresh();
}
// a colour turned round the colour wheel by deg (lightness kept)
function csHue(hex, deg) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-6) return hex;
  const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = ((h * 60 + deg) % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2, k = Math.floor(h / 60);
  const [R1, G1, B1] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k];
  return '#' + [R1, G1, B1].map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

/* ---------------- pictures: a word in a look ---------------- */
// the word (the layer's, or the one typed) drawn as a Rendered Volume in its own world, on a dark card: a recipe's or a
// variation's picture (rvAlone: 4 samples)
function csThumb(l, v, world, render, w = 168, h = 92) {
  const word = (l && l.text) || CS.word || 'TYPE', [, family, weight] = l ? [0, l.family || csFont()[1], l.weight || csFont()[2]] : csFont();
  const out = document.createElement('canvas'); out.width = w * 2; out.height = h * 2;
  const g = out.getContext('2d'), bg = g.createLinearGradient(0, 0, 0, out.height); bg.addColorStop(0, '#101014'); bg.addColorStop(1, '#050507');
  g.fillStyle = bg; g.fillRect(0, 0, out.width, out.height);
  try {
    const px = 90, W = Math.ceil(Math.max(60, word.length * px * 0.7)), H = Math.ceil(px * 1.35), c = document.createElement('canvas'); c.width = W; c.height = H;
    const cg = c.getContext('2d'); cg.font = `${weight} ${px}px ${family}`; cg.textAlign = 'center'; cg.textBaseline = 'middle'; cg.fillStyle = (l && l.color) || '#cccccc';
    const tw = cg.measureText(word).width; if (tw > W - 8) { cg.font = `${weight} ${Math.floor(px * (W - 8) / tw)}px ${family}`; }
    cg.fillText(word, W / 2, H / 2);
    const data = cg.getImageData(0, 0, W, H).data, vv = TGVolume.clean({ ...v, render: 'rendered' }), m = volMesh(data, W, H, vv, px);
    RV_OVERRIDE = { world, render: { ...render, samples: 4 } };
    const r = m ? rvAlone(m, vv, data, W, H, px) : null;
    RV_OVERRIDE = null;
    if (r && r.canvas) {
      const k = Math.min(out.width * 0.9 / r.canvas.width, out.height * 0.85 / r.canvas.height);
      g.drawImage(r.canvas, (out.width - r.canvas.width * k) / 2, (out.height - r.canvas.height * k) / 2, r.canvas.width * k, r.canvas.height * k);
    }
  } catch (err) { RV_OVERRIDE = null; }
  return out;
}

/* ---------------- Generate: an array of extruded profiles ---------------- */
// A profile (2D outline, extruded and bevelled), an arrangement (how copies of it are placed: vortex.js's patterns), a material
// set and a background: Generate makes a 3D frame of it (csMake, one undo step), Rendered. With such a frame selected the
// same controls edit it (csMakeSet: rebuilt, per-part edits kept by app-vortex.js). Data: scene.vortex (TGVortex.clean).
const CS_SHAPES = [['crescent', 'Arc', 'A curved profile pointed at both ends'], ['thorn', 'Spike', 'A profile with three spikes along its back'],
  ['feather', 'Serrated', 'A profile with a saw-tooth edge'], ['hook', 'Curl', 'A profile that curls tighter toward its tip'], ['custom', 'From selection', 'The selected layer’s outline as the profile']];
const CS_RULES = [['vortex', 'Spiral', 'Copies swept round the centre, outward and through the depth'], ['ring', 'Radial', 'Copies round a circle, in rings'],
  ['wings', 'Mirrored fan', 'A fan of copies mirrored across the centre line'], ['emblem', 'Concentric', 'Rings of copies round a centre plate']];
const CS_SCHEMES = [['dark', 'Dark metal', 'dark'], ['bright', 'Polished metal', 'dark'], ['iris', 'Thin-film', 'dark'], ['gold', 'Gold metal', 'dark'], ['candy', 'Multicolour gloss', 'neon']];
const CS_BGS = [['#000000', 'Black'], ['#ff5a52', 'Coral'], ['#e4e4e6', 'Light grey'], ['#f6f6f6', 'White']];
const CS_SPIRAL = { count: 60, length: [2.6, 5.5], width: [0.3, 0.6], curl: [0.7, 1.4], radius: 3.2, sweep: 0.9, tilt: 0.5, mat: 'chrome' };
CS.make = { pattern: 'vortex', shape: 'crescent', scheme: 'dark', bg: '#000000', count: 1, size: 1, twist: 1, seed: 7, custom: null };
const csRuleName = p => (CS_RULES.find(r => r[0] === p) || CS_RULES[0])[1];
// the selected layer when it is a generated array (a 3D frame with scene.vortex), else null
const csFrame = () => { const l = typeof designSel !== 'undefined' && designSel ? layerById(designSel) : null; return l && l.kind === 'frame3d' && l.scene && l.scene.vortex ? l : null; };
// the arrangement's own layers, cleaned (the spiral of another profile: CS_SPIRAL)
const csRuleLayers = p => TGVortex.clean({ pattern: p, layers: p === 'vortex' ? [CS_SPIRAL] : undefined }).layers || [];
// CS.make as vortex.js settings: count, size and twist scale the arrangement's own numbers
function csMakeVx(m = CS.make) {
  const sc = (r, k) => r.map(x => +(x * k).toFixed(4)), base = { pattern: m.pattern, seed: m.seed, scheme: m.scheme, bg: m.bg };
  const custom = m.shape === 'custom' && Array.isArray(m.custom) && m.custom.length;
  if (custom) base.custom = m.custom;
  if (m.pattern === 'vortex' && m.shape === 'crescent') { const D = TGVortex.DEF; return TGVortex.clean({ ...base, count: Math.max(1, Math.round(D.count * m.count)), length: sc(D.length, m.size), width: sc(D.width, m.size), curl: sc(D.curl, m.twist) }); }
  const layers = csRuleLayers(m.pattern).map((l, i) => ({ ...l, shape: custom ? 'custom' : i === 0 ? (m.shape === 'custom' ? 'crescent' : m.shape) : l.shape,
    count: Math.max(1, Math.round(l.count * m.count)), length: sc(l.length, m.size), width: sc(l.width, m.size), curl: sc(l.curl, m.twist) }));
  return TGVortex.clean({ ...base, layers });
}
// the controls read back from a generated frame's settings
function csMakeFrom(v) {
  const L = v.layers && v.layers[0], D = L ? csRuleLayers(v.pattern)[0] || L : TGVortex.DEF, r = (a, b) => +(a / (b || 1)).toFixed(2);
  return { pattern: v.pattern || 'vortex', shape: v.custom && L && L.shape === 'custom' ? 'custom' : L ? L.shape : 'crescent', scheme: v.scheme || 'dark', bg: v.bg || '#000000', seed: v.seed,
    custom: v.custom || null, count: r(L ? L.count : v.count, D.count), size: r((L || v).length[1], D.length[1]), twist: r((L || v).curl[1], D.curl[1]) };
}
const csSchemeWorld = s => (CS_SCHEMES.find(x => x[0] === s) || CS_SCHEMES[0])[2];
// a camera that frames the parts: the spiral seen from just above its front, the flat arrangements square on
function csMakeCamera(objects, pattern) {
  const b = objects.length ? TGGL3D.bounds(objects) : null, c = b ? b[0].map((v, k) => (v + b[1][k]) / 2) : [0, 0, 0];
  const R = b ? Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1]) / 2 : 5, along = pattern === 'vortex' ? [0.05, 0.12, -1] : [0, 0.08, -1];
  return { target: c, rot: TGCam3D.math.qLookAlong(along, [0, 1, 0]), dist: R * 1.3 + (b ? (b[1][2] - b[0][2]) / 4 : 0), ortho: false, lens: 40 };
}
function csMakeScene(vx) {
  const objects = vxParts(vx);
  return { objects, camera: csMakeCamera(objects, vx.pattern), inCam: true, camLock: true, background: vx.bg || '#000000', look: 'rendered',
    world: TGRender.cleanWorld({ preset: csSchemeWorld(vx.scheme) }), render: TGRender.cleanRender({ look: 'punchy', bloom: { on: true, intensity: 0.05 } }), vortex: vx, _vxFrom: TGVortex.clean(vx) };
}
// Generate: a new frame in the middle of the part of the canvas left in view, square, one undo step
function csMake() {
  if (!designing()) setMode('design');
  const vx = { ...csMakeVx(), edits: {} };
  checkpoint();
  const z = view.z, cvR = cv.getBoundingClientRect(), panelL = CS.el ? CS.el.getBoundingClientRect().left : Infinity, seenW = Math.max(200, Math.min(cw, panelL - cvR.left));
  const cx = (seenW / 2 - view.x) / z, cy = (chh / 2 - view.y) / z, side = Math.min(seenW, chh) * 0.88 / z;
  const fr = { id: layerId('F'), kind: 'frame3d', name: csRuleName(vx.pattern), visible: true, locked: false, opacity: 1, x: cx - side / 2, y: cy - side / 2, w: side, h: side, scene: csMakeScene(vx) };
  insertLayer(fr); selectLayer(fr.id); CS.makeFor = fr.id;
  if (typeof f3dCache !== 'undefined') f3dCache.clear();
  renderLayers(); renderProps(); scheduleSave(); draw(); csRefresh();
  return fr;
}
// a change to the controls; with a generated frame selected, it is rebuilt (step: an undo step of its own; sliders have theirs)
function csMakeSet(p, step = true) {
  const l = csFrame(), was = CS.make.scheme;
  Object.assign(CS.make, p);
  if (l) {
    if (step) checkpoint();
    const sc = l.scene, edits = sc.vortex.edits || {};
    sc.vortex = { ...csMakeVx(), edits }; sc.background = CS.make.bg;
    if (CS.make.scheme !== was) sc.world = TGRender.cleanWorld({ preset: csSchemeWorld(CS.make.scheme) });
    if ('pattern' in p) { vxRebuild(sc); sc.camera = csMakeCamera(sc.objects, CS.make.pattern); l.name = csRuleName(CS.make.pattern); f3dCache.clear(); f3dChanged(); renderLayers(); }
    else vxSoon(l);
    scheduleSave();
  }
  if (step) csRefresh();
}
// From selection: the selected layer's outline (as drawn, its Layer Style left out) becomes the profile, laid along x
function csOwnShape() {
  const l = typeof designSel !== 'undefined' && designSel ? layerById(designSel) : null;
  if (!l || l.kind === 'frame3d') return false;
  const b = csBox(l);
  if (!b || !(b.w > 0) || !(b.h > 0)) return false;
  const k = 320 / Math.max(b.w, b.h), W = Math.ceil(b.w * k) + 8, H = Math.ceil(b.h * k) + 8, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.translate(4 - b.x * k, 4 - b.y * k); g.scale(k, k);
  const was = typeof fxNoFx !== 'undefined' ? fxNoFx : false;
  try { fxNoFx = true; paintLayer(g, l, true, true); } catch (e) { return false; } finally { fxNoFx = was; }
  const d = g.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  const tr = TGVolume.trace(a, W, H);
  if (!tr || !tr.even.length) return false;
  const rings = TGVortex.ownBlade(tr.even.map(r => r.map(([x, y]) => [x, -y])));      // (y up)
  if (!rings.length) return false;
  csMakeSet({ shape: 'custom', custom: rings });
  return true;
}
// pictures: a profile's outline; an arrangement as it would be made (Rendered, a few samples)
function csShapePic(shape, custom) {
  const c = document.createElement('canvas'); c.width = 160; c.height = 96;
  const g = c.getContext('2d'), rings = shape === 'custom' ? custom || [] : [TGVortex.profile(shape, 1, 0.28, shape === 'hook' ? 0.9 : 1.1, 0.3)];
  if (!rings.length) return c;
  const P = rings.flat(), x0 = Math.min(...P.map(p => p[0])), x1 = Math.max(...P.map(p => p[0])), y0 = Math.min(...P.map(p => p[1])), y1 = Math.max(...P.map(p => p[1]));
  const k = Math.min(136 / (x1 - x0 || 1), 76 / (y1 - y0 || 1)), ox = 80 - (x0 + x1) / 2 * k, oy = 48 + (y0 + y1) / 2 * k;
  const gr = g.createLinearGradient(0, 10, 0, 86); gr.addColorStop(0, '#f2f3f6'); gr.addColorStop(0.5, '#6d717a'); gr.addColorStop(1, '#d9dbe0');
  g.fillStyle = gr; g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath();
  for (const r of rings) r.forEach(([x, y], i) => (i ? g.lineTo : g.moveTo).call(g, ox + x * k, oy - y * k));
  g.fill('evenodd'); g.stroke();
  return c;
}
function csRulePic(m) {
  const out = document.createElement('canvas'); out.width = 336; out.height = 184;
  const g = out.getContext('2d'); g.fillStyle = m.bg; g.fillRect(0, 0, 336, 184);
  try {
    const vx = csMakeVx({ ...m, count: Math.min(m.count, 0.6) }), sc = csMakeScene(vx);
    sc.render = TGRender.cleanRender({ look: 'punchy', samples: 4, bloom: { on: true, intensity: 0.05 } }); sc.camera.dist *= 1.45;      // (a wide card: the square framing pulled back)
    const r = TGGL3D.render(sc, sc.camera, 336, 184, { exportFull: true });
    if (r) g.drawImage(r, 0, 0);
  } catch (e) { /* the card stays its background */ }
  return out;
}
function csPageMake() {
  const f = csFrame();
  if (f && CS.makeFor !== f.id) { CS.make = { ...CS.make, ...csMakeFrom(f.scene.vortex) }; CS.makeFor = f.id; }
  const m = CS.make, rows = [];
  rows.push(mk('div', { className: 'cs-hint', textContent: f ? 'Editing the selected array: every change rebuilds it. Generate makes a new one.'
    : '1 Choose a profile, 2 an arrangement, 3 a material set and background, then Generate. With the result selected, the same controls edit it.' }));
  const ownKey = m.custom ? m.custom.length + ':' + m.custom[0].length + ':' + m.custom[0][1] : '';
  rows.push(mk('div', { className: 'r3-label', textContent: '1  Profile' }),
    mk('div', { className: 'cs-cards small' }, ...CS_SHAPES.map(([k, n, t]) => {
      const b = k === 'custom'
        ? csCard('shape|custom|' + ownKey, n, t + ': select a drawing, text or shape first', () => csShapePic('custom', m.custom), () => { if (!csOwnShape()) toast('Select a drawing, text or shape layer to use its outline'); })
        : csCard('shape|' + k, n, t, () => csShapePic(k), () => csMakeSet({ shape: k }));
      b.classList.toggle('on', m.shape === k); return b;
    })));
  rows.push(mk('div', { className: 'r3-label', textContent: '2  Arrangement' }),
    mk('div', { className: 'cs-cards' }, ...CS_RULES.map(([k, n, t]) => {
      const mm = { ...m, pattern: k }, b = csCard(['rule', k, m.shape, ownKey, m.scheme, m.bg, m.seed].join('|'), n, t, () => csRulePic(mm), () => csMakeSet({ pattern: k }));
      b.classList.toggle('on', m.pattern === k); return b;
    })));
  rows.push(mk('div', { className: 'r3-label', textContent: '3  Material set' }), r3Chips(CS_SCHEMES.map(([k, n]) => [n, 'Materials: ' + n, m.scheme === k, () => csMakeSet({ scheme: k })])),
    mk('div', { className: 'r3-label', textContent: 'Background' }),
    mk('div', { className: 'cs-row' }, mk('div', { className: 'r3-swatches' }, ...CS_BGS.map(([c, n]) => mk('button', { type: 'button', className: 'r3-sw' + (m.bg === c ? ' on' : ''), title: 'Background: ' + n, style: 'background:' + c, onclick: () => csMakeSet({ bg: c }) }))),
      pColor(() => m.bg, x => csMakeSet({ bg: x }, false), 'Background colour')));
  rows.push(mk('div', { className: 'r3-label', textContent: 'Parameters' }),
    pSlider('f3dstrength', 'Count: copies, as a share of the arrangement’s own', 0.1, 3, 0.05, () => m.count, x => csMakeSet({ count: x }, false), x => Math.round(x * 100) + '%'),
    pSlider('size', 'Profile size', 0.3, 2.5, 0.05, () => m.size, x => csMakeSet({ size: x }, false), x => Math.round(x * 100) + '%'),
    pSlider('f3dturn', 'Bend: how far each profile curves', 0, 3, 0.05, () => m.twist, x => csMakeSet({ twist: x }, false), x => Math.round(x * 100) + '%'),
    r3Chips([['New seed', 'Another random placement of the same settings', false, () => csMakeSet({ seed: Math.floor(Math.random() * 10000) })]]));
  rows.push(mk('button', { type: 'button', className: 'cs-go', textContent: 'Generate', title: 'Make a new 3D frame of this array in the middle of the view', onclick: () => csMake() }));
  return rows;
}

/* ---------------- the panel ---------------- */
function csOpen(tab) {
  if (!designing()) setMode('design');
  if (!CS.el) {
    CS.el = mk('div', { id: 'csStudio', role: 'dialog', 'aria-label': '3D Render' });
    document.body.append(CS.el);
  }
  CS.open = true;
  csGo(tab || (csLayer() ? 'look' : 'make'));
}
function csClose() { CS.open = false; if (CS.el) { CS.el.remove(); CS.el = null; } CS.queue = []; }
function csGo(tab) { CS.tab = tab; csRender(); }
const csTab = csGo;
const csRefresh = () => { if (CS.open) csRender(); };
const CS_TABS = [['make', 'Generate', 'An array of extruded profiles: profile, arrangement, materials'], ['new', 'Text', 'Extruded text from a word and a preset'], ['look', 'Material', 'Presets, variations, surface, colour, gloss'],
  ['lights', 'Lighting', 'The environment and its area lights; drag on the object to aim'], ['shape', 'Geometry', 'Extrusion depth, bevel, rotation, perspective'], ['picture', 'Output', 'Tone mapping, exposure, bloom, reflections, depth of field, samples']];
function csRender() {
  if (!CS.el) return;
  const el = CS.el, scroll = el.querySelector('.cs-body') ? el.querySelector('.cs-body').scrollTop : 0;
  const head = mk('div', { className: 'cs-head' }, mk('b', { textContent: '3D Render' }),
    mk('button', { type: 'button', className: 'r3-x', title: 'Close the panel', textContent: '×', onclick: csClose }));
  const tabs = mk('div', { className: 'cs-tabs' }, ...CS_TABS.map(([k, n, t]) => mk('button', { type: 'button', className: 'cs-tab' + (CS.tab === k ? ' on' : ''), textContent: n, title: t, onclick: () => csGo(k) })));
  const body = mk('div', { className: 'cs-body' });
  const l = csLayer();
  if (CS.tab !== 'new' && CS.tab !== 'make' && !l) body.append(mk('div', { className: 'cs-empty' }, mk('p', { textContent: 'Select a layer with a rendered Volume modifier, or make one under Text or Generate.' }), mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Extruded text', onclick: () => csGo('new') }), mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Generate an array', onclick: () => csGo('make') })));
  else body.append(...({ make: csPageMake, new: csPageNew, look: csPageLook, lights: csPageLights, shape: csPageShape, picture: csPagePicture }[CS.tab] || csPageNew)(l));
  el.replaceChildren(head, tabs, body);
  body.scrollTop = scroll;
  csPump();
}
// a picture card: its picture made in idle time (one a frame), kept by what it shows
function csCard(key, title, hint, make, onclick, cls = '') {
  const b = mk('button', { type: 'button', className: 'cs-card ' + cls, title: hint, onclick });
  const pic = CS.thumbs.get(key);
  const slot = mk('div', { className: 'cs-pic' });
  if (pic) slot.append(pic); else { slot.classList.add('wait'); CS.queue.push({ key, make, slot }); }
  b.append(slot, mk('span', { textContent: title }));
  return b;
}
function csPump() {
  if (CS.pumping || !CS.queue.length) return;
  CS.pumping = true;
  requestAnimationFrame(() => {
    CS.pumping = false;
    const j = CS.queue.shift();
    if (!j || !CS.open) return;
    if (!j.slot.isConnected) return csPump();
    let pic = CS.thumbs.get(j.key);
    if (!pic) { pic = j.make(); CS.thumbs.set(j.key, pic); if (CS.thumbs.size > 80) CS.thumbs.delete(CS.thumbs.keys().next().value); }
    j.slot.classList.remove('wait'); j.slot.replaceChildren(pic);
    csPump();
  });
}
const csRecipePic = (R, l) => () => csThumb(l, { ...R.v, render: 'rendered' }, TGRender.cleanWorld({ preset: R.world }), TGRender.cleanRender(R.render));
function csPageNew() {
  const input = mk('input', { className: 'cs-word', value: CS.word, maxLength: 40, placeholder: 'Text', title: 'The text to extrude' });
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') csCreate(input.value, 'chrome'); });
  input.addEventListener('input', () => { CS.word = input.value; clearTimeout(CS.typing); CS.typing = setTimeout(() => { CS.queue = []; csRender(); const i = CS.el && CS.el.querySelector('.cs-word'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 450); });
  const fonts = r3Chips(CS_FONTS.map(([n], i) => [n, 'Typeface: ' + n, CS.font === i, () => { CS.font = i; CS.queue = []; csRender(); }]));
  const fake = { text: CS.word || 'TYPE', family: csFont()[1], weight: csFont()[2] };
  const cards = mk('div', { className: 'cs-cards' }, ...CS_RECIPES.map(R => csCard(['new', R.id, fake.text, CS.font].join('|'), R.name, R.hint + ': click to make it', csRecipePic(R, { ...fake, color: R.color }), () => csCreate(input.value, R.id))));
  return [mk('div', { className: 'r3-label', textContent: 'Text' }), input, mk('div', { className: 'r3-label', textContent: 'Typeface' }), fonts,
    mk('div', { className: 'r3-label', textContent: 'Preset: click to create it in the middle of the view' }), cards];
}
function csPageLook(l) {
  const s = csVol(l), v = s.v, rows = [];
  rows.push(mk('div', { className: 'cs-row' }, mk('div', { className: 'r3-label', textContent: 'Variations: six random material and lighting set-ups' }),
    mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Generate variations', title: 'Six variations: surface, environment, light colours, tone mapping, rotation', onclick: () => csShuffle() })));
  if (CS.vars.length) rows.push(mk('div', { className: 'cs-cards' }, ...CS.vars.map((x, i) => { const b = mk('button', { type: 'button', className: 'cs-card', title: 'Use this one', onclick: () => csApplyVariant(i) }); b.append(mk('div', { className: 'cs-pic' }, x.thumb), mk('span', { textContent: VOL_SURFACES[x.v.surface].name + ' · ' + TGRender.PRESET_NAMES[x.world.preset] })); return b; })));
  rows.push(mk('div', { className: 'r3-label', textContent: 'Presets' }),
    mk('div', { className: 'cs-cards small' }, ...CS_RECIPES.filter(R => !R.vortex).map(R => csCard(['look', R.id, l.text || '', l.family, l.weight, l.color].join('|'), R.name, R.hint, csRecipePic(R, l), () => csApplyRecipe(R.id)))));
  rows.push(mk('div', { className: 'r3-label', textContent: 'Surface: ' + (VOL_SURFACES[v.surface] || VOL_SURFACES.chrome).name }),
    mk('div', { className: 'r3-swatches big' }, ...Object.entries(VOL_SURFACES).map(([k, m]) => mk('button', { type: 'button', className: 'r3-sw' + (v.surface === k ? ' on' : ''), title: 'Surface: ' + m.name,
      style: 'background:' + (m.useFace ? 'conic-gradient(#e33,#fc3,#3c6,#39f,#c3f,#e33)' : 'radial-gradient(circle at 35% 30%, #fff 0, ' + m.color + ' 45%, #000 100%)'),
      onclick: () => { checkpoint(); v.surface = k; delete v.tint; delete v.rough; fxRev++; draw(); csRefresh(); renderProps(); } }))));
  rows.push(pRow('colour', 'Base colour: tints a metal, sets an emissive colour', pColor(() => v.tint || (VOL_SURFACES[v.surface] || {}).color || '#cccccc', x => { v.tint = x; fxRev++; }, 'Own colour')),
    pSlider('f3drough', 'Gloss: 100 % a mirror (roughness 0), less is brushed or satin', 0, 100, 1, () => Math.round((1 - (v.rough ?? (VOL_SURFACES[v.surface] || {}).rough ?? 0.1)) * 100), x => { v.rough = Math.max(0, Math.min(1, 1 - x / 100)); fxRev++; }, x => Math.round(x) + '%'),
    r3Chips([['Reset to the surface’s defaults', 'Remove the base colour and gloss overrides', !v.tint && v.rough == null, () => { checkpoint(); delete v.tint; delete v.rough; fxRev++; draw(); csRefresh(); }]]));
  return rows;
}
// a surface of its own on the layer in hand: { tint, rough } (the studio's own colour and shine)
function csSetSurface(p) { const l = csLayer(); if (!l) return; const v = csVol(l).v; Object.assign(v, p); csVol(l).v = TGVolume.clean(v); fxRev++; draw(); csRefresh(); }
function csPageLights() {
  const rows = r3WorldRows(rvWorldEdit, checkpoint, () => { fxRev++; draw(); csRefresh(); renderProps(); });
  CS.light = Math.min(R3_SEL.get(rvWorldEdit()) ?? 0, rvWorldEdit().panels.length - 1);
  return [mk('div', { className: 'cs-hint', textContent: 'Drag on the object to aim the selected light: the drag point is the light’s direction.' }), ...rows];
}
function csPageShape(l) {
  const v = csVol(l).v, live = () => { fxRev++; };
  const sl = (title, key, lo, hi, unit) => pSlider('size', title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  return [mk('div', { className: 'r3-label', textContent: 'Rotation' }),
    r3Chips(VOL_LOOKS.map(([n, set]) => [n, 'Rotation: ' + n, false, () => { checkpoint(); Object.assign(v, set); fxRev++; draw(); csRefresh(); }])),
    sl('Extrusion depth, in % of the larger side', 'depth', 0, 200, '%'), sl('Bevel width', 'bevel', 0, 30, '%'), sl('Bevel segments (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('Rotation X (tilt)', 'tilt', -180, 180, '°'), sl('Rotation Y (turn)', 'turn', -180, 180, '°'), sl('Rotation Z (spin)', 'spin', -180, 180, '°'),
    sl('Perspective: 0 orthographic, more a wider lens', 'persp', 0, 100, '%')];
}
function csPagePicture() { return r3RenderRows(csRend, checkpoint, () => { fxRev++; draw(); csRefresh(); }); }

/* ---------------- aiming a light on the canvas ---------------- */
// While the Lights page is open, a press on the canvas aims the light in hand: where the pointer is round the piece's middle
// is where the light comes from (the middle: straight ahead; the edge of the piece's box: low and from that side). One undo
// step per drag.
function csAimAt(e) {
  const l = csLayer(), b = csBox(l), r = cv.getBoundingClientRect();
  if (!b) return null;
  const px = (e.clientX - r.left - view.x) / view.z, py = (e.clientY - r.top - view.y) / view.z;
  const dx = (px - (b.x + b.w / 2)) / Math.max(b.w / 2, 1e-6), dy = -(py - (b.y + b.h / 2)) / Math.max(b.h / 2, 1e-6), rr = Math.min(1, Math.hypot(dx, dy));
  return r3Dir(Math.atan2(dy, dx) / R3_DEG, 90 - rr * 80);
}
window.addEventListener('pointerdown', e => {
  if (!CS.open || CS.tab !== 'lights' || e.target !== cv || e.button !== 0 || !csLayer()) return;
  const w = rvWorldEdit(), i = Math.min(R3_SEL.get(w) ?? 0, w.panels.length - 1);
  if (i < 0) return;
  e.stopPropagation(); e.preventDefault();
  checkpoint();
  CS.aim = { i, id: e.pointerId };
  const d = csAimAt(e); if (d) w.panels[i].dir = d;
  fxRev++; draw();
}, true);
window.addEventListener('pointermove', e => {
  if (!CS.aim) return;
  e.stopPropagation();
  const d = csAimAt(e); if (d) { rvWorldEdit().panels[CS.aim.i].dir = d; fxRev++; draw(); }
}, true);
window.addEventListener('pointerup', e => { if (!CS.aim) return; e.stopPropagation(); CS.aim = null; csRefresh(); renderProps(); }, true);

/* ---------------- in the app ---------------- */
window.addEventListener('DOMContentLoaded', () => {
  const menu0 = windowMenuItems, mode0 = syncMode;
  windowMenuItems = function () {
    const list = menu0.apply(this, arguments);
    if (designing()) list.splice(Math.max(0, list.indexOf('sep')), 0, { label: '3D Render', checked: CS.open, run: () => (CS.open ? csClose() : csOpen()) });
    return list;
  };
  syncMode = function () { const r = mode0.apply(this, arguments); if (CS.open && !designing()) csClose(); return r; };
});
