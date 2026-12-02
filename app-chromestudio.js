/* The Chrome studio (design mode): one wide panel docked on the right for making Rendered pieces, the canvas beside it as
   the live picture. Pages:
     New      a word, a typeface and a recipe card (each a live render of the word): the piece is made at once, centred in
              the view (csCreate): a text layer with a Rendered Volume, the room and tone that suit it; Chrome vortex adds the
              vortex and sigil behind it (app-vortex.js)
     Look     the recipes again (on the layer in hand), Shuffle (six variations, each a picture: surface, room, tone, angle),
              the surface, a colour and a shine of its own
     Lights   the room and its lights (app-render3d.js's rows, the dial bigger); a drag on the canvas over the piece aims the
              light in hand where the pointer is (top right of the letters: the light comes from the top right)
     Shape    depth, bevel, angle
     Picture  tone, exposure, glow, reflections, crevices, focus blur, quality
   Opened by File › New chrome piece…, Window › Chrome studio, the Volume card's Open the Chrome studio. Off under ?regress until
   opened. Data: only what the layers and font.design.world / .render already hold. Check: node _test/regress/ui.js chromestudio */

const CS = { open: false, el: null, tab: 'new', word: 'CHROME', font: 0, light: 0, vars: [], thumbs: new Map(), aim: null, queue: [] };
const CS_FONTS = [['Inter', 'Inter, system-ui, sans-serif', 900], ['Arial Black', '"Arial Black", Arial, sans-serif', 900], ['Impact', 'Impact, sans-serif', 400],
  ['Georgia', 'Georgia, serif', 700], ['Courier', '"Courier New", monospace', 700], ['Script', '"Segoe Script", "Brush Script MT", cursive', 700]];
const CS_CHROME = { depth: 40, bevel: 6, round: 3, tilt: 10, turn: -25, spin: 0, persp: 30, surface: 'chrome' };
const CS_RECIPES = [
  { id: 'chrome', name: 'Chrome type', hint: 'Dark chrome in a black studio of coloured light strips', v: CS_CHROME, world: 'dark', render: { look: 'punchy', bloom: { on: true, intensity: 0.05 } }, color: '#cccccc' },
  { id: 'vortex', name: 'Chrome vortex', hint: 'Chrome type over a swirl of chrome blades and a neon sigil', v: CS_CHROME, world: 'dark', render: { look: 'punchy', bloom: { on: true, intensity: 0.06 } }, color: '#cccccc', vortex: true },
  { id: 'neon', name: 'Neon sign', hint: 'Glowing tubes in the dark', v: { depth: 8, bevel: 3, round: 3, tilt: 0, turn: -12, spin: 0, persp: 20, surface: 'neon' }, world: 'neon', render: { look: 'punchy', bloom: { on: true, intensity: 0.2, radius: 7 } }, color: '#ff2a6d' },
  { id: 'gold', name: 'Gold emblem', hint: 'Deep gold with soft round edges in a bright studio', v: { depth: 60, bevel: 10, round: 5, tilt: 8, turn: -18, spin: 0, persp: 25, surface: 'gold' }, world: 'studio', render: { look: 'punchy', bloom: { on: true, intensity: 0.04 } }, color: '#e6bf6b' },
  { id: 'prism', name: 'Prism foil', hint: 'Silver catching a rainbow strip', v: { depth: 25, bevel: 8, round: 4, tilt: 14, turn: -30, spin: 0, persp: 35, surface: 'silver' }, world: 'prism', render: { look: 'high', bloom: { on: true, intensity: 0.08 } }, color: '#cccccc' },
  { id: 'toy', name: 'Toy plastic', hint: 'Chunky glossy plastic, soft light', v: { depth: 45, bevel: 12, round: 6, tilt: 12, turn: -14, spin: 0, persp: 25, surface: 'plastic' }, world: 'overcast', render: { look: 'base', bloom: { on: false } }, color: '#ff4f6d' },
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
  word = String(word || 'CHROME').slice(0, 40) || 'CHROME';
  checkpoint();
  // (the part of the canvas the studio leaves in view: the piece is centred and sized there)
  const z = view.z, cvR = cv.getBoundingClientRect(), panelL = CS.el ? CS.el.getBoundingClientRect().left : Infinity, seenW = Math.max(200, Math.min(cw, panelL - cvR.left));
  const cx = (seenW / 2 - view.x) / z, cy = (chh / 2 - view.y) / z, visW = seenW / z;
  const size = Math.max(0.5, Math.min(60, 0.5 * visW / (0.62 * Math.max(1, word.length))));
  const l = { ...newTextLayer(word, cx, cy), name: word, autoName: false, family, weight, size, color: R.color || '#cccccc',
    fx: { element: [], layer: [], stack: [{ type: 'volume', on: true, v: TGVolume.clean({ ...R.v, render: 'rendered' }) }] } };
  if (R.vortex) {      // (the swirl behind: a vortex frame filling the view, its own Dark studio)
    const W = visW * 1.15, H = (chh / z) * 1.15, vx = { ...TGVortex.clean(null), edits: {} };
    const fr = { id: layerId('F'), kind: 'frame3d', name: 'Chrome vortex', visible: true, locked: false, opacity: 1, x: cx - W / 2, y: cy - H / 2, w: W, h: H,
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
  const word = (l && l.text) || CS.word || 'CHROME', [, family, weight] = l ? [0, l.family || csFont()[1], l.weight || csFont()[2]] : csFont();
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

/* ---------------- the panel ---------------- */
function csOpen(tab) {
  if (!designing()) setMode('design');
  if (!CS.el) {
    CS.el = mk('div', { id: 'csStudio', role: 'dialog', 'aria-label': 'Chrome studio' });
    document.body.append(CS.el);
  }
  CS.open = true;
  csGo(tab || (csLayer() ? 'look' : 'new'));
}
function csClose() { CS.open = false; if (CS.el) { CS.el.remove(); CS.el = null; } CS.queue = []; }
function csGo(tab) { CS.tab = tab; csRender(); }
const csTab = csGo;
const csRefresh = () => { if (CS.open) csRender(); };
const CS_TABS = [['new', 'New', 'Start a piece from a word'], ['look', 'Look', 'Recipes, Shuffle, surface'], ['lights', 'Lights', 'The room and its lights; drag on the piece to aim'], ['shape', 'Shape', 'Depth, bevel, angle'], ['picture', 'Picture', 'Tone, glow, reflections, focus']];
function csRender() {
  if (!CS.el) return;
  const el = CS.el, scroll = el.querySelector('.cs-body') ? el.querySelector('.cs-body').scrollTop : 0;
  const head = mk('div', { className: 'cs-head' }, mk('b', { textContent: 'Chrome studio' }),
    mk('button', { type: 'button', className: 'r3-x', title: 'Close the studio', textContent: '×', onclick: csClose }));
  const tabs = mk('div', { className: 'cs-tabs' }, ...CS_TABS.map(([k, n, t]) => mk('button', { type: 'button', className: 'cs-tab' + (CS.tab === k ? ' on' : ''), textContent: n, title: t, onclick: () => csGo(k) })));
  const body = mk('div', { className: 'cs-body' });
  const l = csLayer();
  if (CS.tab !== 'new' && !l) body.append(mk('div', { className: 'cs-empty' }, mk('p', { textContent: 'Select a layer with a Rendered Volume, or start a new piece.' }), mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Start a new piece', onclick: () => csGo('new') })));
  else body.append(...({ new: csPageNew, look: csPageLook, lights: csPageLights, shape: csPageShape, picture: csPagePicture }[CS.tab] || csPageNew)(l));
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
  const input = mk('input', { className: 'cs-word', value: CS.word, maxLength: 40, placeholder: 'Your word', title: 'The word to make' });
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') csCreate(input.value, 'chrome'); });
  input.addEventListener('input', () => { CS.word = input.value; clearTimeout(CS.typing); CS.typing = setTimeout(() => { CS.queue = []; csRender(); const i = CS.el && CS.el.querySelector('.cs-word'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 450); });
  const fonts = r3Chips(CS_FONTS.map(([n], i) => [n, 'Typeface: ' + n, CS.font === i, () => { CS.font = i; CS.queue = []; csRender(); }]));
  const fake = { text: CS.word || 'CHROME', family: csFont()[1], weight: csFont()[2] };
  const cards = mk('div', { className: 'cs-cards' }, ...CS_RECIPES.map(R => csCard(['new', R.id, fake.text, CS.font].join('|'), R.name, R.hint + ': click to make it', csRecipePic(R, { ...fake, color: R.color }), () => csCreate(input.value, R.id))));
  return [mk('div', { className: 'r3-label', textContent: 'Type a word' }), input, mk('div', { className: 'r3-label', textContent: 'Typeface' }), fonts,
    mk('div', { className: 'r3-label', textContent: 'Pick a recipe: the piece is made in the middle of the view' }), cards];
}
function csPageLook(l) {
  const s = csVol(l), v = s.v, rows = [];
  rows.push(mk('div', { className: 'cs-row' }, mk('div', { className: 'r3-label', textContent: 'Shuffle: six new looks for this piece' }),
    mk('button', { type: 'button', className: 'r3-chip on', textContent: 'Shuffle', title: 'Six variations: surface, room, light colours, tone, angle', onclick: () => csShuffle() })));
  if (CS.vars.length) rows.push(mk('div', { className: 'cs-cards' }, ...CS.vars.map((x, i) => { const b = mk('button', { type: 'button', className: 'cs-card', title: 'Use this one', onclick: () => csApplyVariant(i) }); b.append(mk('div', { className: 'cs-pic' }, x.thumb), mk('span', { textContent: VOL_SURFACES[x.v.surface].name + ' · ' + TGRender.PRESET_NAMES[x.world.preset] })); return b; })));
  rows.push(mk('div', { className: 'r3-label', textContent: 'Recipes' }),
    mk('div', { className: 'cs-cards small' }, ...CS_RECIPES.filter(R => !R.vortex).map(R => csCard(['look', R.id, l.text || '', l.family, l.weight, l.color].join('|'), R.name, R.hint, csRecipePic(R, l), () => csApplyRecipe(R.id)))));
  rows.push(mk('div', { className: 'r3-label', textContent: 'Surface: ' + (VOL_SURFACES[v.surface] || VOL_SURFACES.chrome).name }),
    mk('div', { className: 'r3-swatches big' }, ...Object.entries(VOL_SURFACES).map(([k, m]) => mk('button', { type: 'button', className: 'r3-sw' + (v.surface === k ? ' on' : ''), title: 'Surface: ' + m.name,
      style: 'background:' + (m.useFace ? 'conic-gradient(#e33,#fc3,#3c6,#39f,#c3f,#e33)' : 'radial-gradient(circle at 35% 30%, #fff 0, ' + m.color + ' 45%, #000 100%)'),
      onclick: () => { checkpoint(); v.surface = k; delete v.tint; delete v.rough; fxRev++; draw(); csRefresh(); renderProps(); } }))));
  rows.push(pRow('colour', 'Own colour: tints the metal, colours the glow', pColor(() => v.tint || (VOL_SURFACES[v.surface] || {}).color || '#cccccc', x => { v.tint = x; fxRev++; }, 'Own colour')),
    pSlider('f3drough', 'Shine: 100 % a mirror, less is brushed or satin', 0, 100, 1, () => Math.round((1 - (v.rough ?? (VOL_SURFACES[v.surface] || {}).rough ?? 0.1)) * 100), x => { v.rough = Math.max(0, Math.min(1, 1 - x / 100)); fxRev++; }, x => Math.round(x) + '%'),
    r3Chips([['Back to the surface’s own', 'Take off the own colour and shine', !v.tint && v.rough == null, () => { checkpoint(); delete v.tint; delete v.rough; fxRev++; draw(); csRefresh(); }]]));
  return rows;
}
// a surface of its own on the layer in hand: { tint, rough } (the studio's own colour and shine)
function csSetSurface(p) { const l = csLayer(); if (!l) return; const v = csVol(l).v; Object.assign(v, p); csVol(l).v = TGVolume.clean(v); fxRev++; draw(); csRefresh(); }
function csPageLights() {
  const rows = r3WorldRows(rvWorldEdit, checkpoint, () => { fxRev++; draw(); csRefresh(); renderProps(); });
  CS.light = Math.min(R3_SEL.get(rvWorldEdit()) ?? 0, rvWorldEdit().panels.length - 1);
  return [mk('div', { className: 'cs-hint', textContent: 'Drag on your piece to aim the light in hand: where you drag is where it comes from.' }), ...rows];
}
function csPageShape(l) {
  const v = csVol(l).v, live = () => { fxRev++; };
  const sl = (title, key, lo, hi, unit) => pSlider('size', title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  return [mk('div', { className: 'r3-label', textContent: 'Angle' }),
    r3Chips(VOL_LOOKS.map(([n, set]) => [n, 'Angle: ' + n, false, () => { checkpoint(); Object.assign(v, set); fxRev++; draw(); csRefresh(); }])),
    sl('Depth: how deep, in % of its larger side', 'depth', 0, 200, '%'), sl('Bevel: the rounded edge', 'bevel', 0, 30, '%'), sl('Roundness: of the bevel (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('Tilt: top away or toward you', 'tilt', -180, 180, '°'), sl('Turn: left or right side toward you', 'turn', -180, 180, '°'), sl('Spin: in the page', 'spin', -180, 180, '°'),
    sl('Perspective: 0 flat, more a closer camera', 'persp', 0, 100, '%')];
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
    if (designing()) list.splice(Math.max(0, list.indexOf('sep')), 0, { label: 'Chrome studio', checked: CS.open, run: () => (CS.open ? csClose() : csOpen()) });
    return list;
  };
  syncMode = function () { const r = mode0.apply(this, arguments); if (CS.open && !designing()) csClose(); return r; };
});
