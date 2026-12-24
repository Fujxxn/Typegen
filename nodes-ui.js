/* ============================================================
   Typegen brush node editor
   Shows one brush as a graph. Nodes are compact until selected; the selected node
   shows its controls. Tab (or double-click / right-click on empty space) opens a
   search palette to add a node; dragging a wire into empty space does the same and
   connects the result. Scroll zooms, F fits, Ctrl+F jumps to a node in the graph.
   ============================================================ */
window.TGNodeUI = function (api) {
'use strict';
const { BR } = api;
const $ = s => document.querySelector(s);
const SVG_NS = 'http://www.w3.org/2000/svg';
const NODE_W = 172, PORT_Y = 15, ZOOM_MIN = 0.3, ZOOM_MAX = 2;
const TYPE_COLOR = { path: '#0d99ff', shape: '#a259ff' };
const RECENT_KEY = 'typegen.nodeRecent';
const FIXED = { stroke: 1, output: 1 };        // every brush keeps exactly one of each

const panel = $('#p-brush'), area = $('#nodeArea'), layer = $('#nodeLayer'), wires = $('#nodeWires');
const brushSel = $('#brushSel'), nameIn = $('#brushName'), pv = $('#brushPreview');
let brush = null, view = { x: 10, y: 10, k: 1 }, sel = null, tempWire = null, hotLink = null;
let dirty = false, needFit = true, lastPt = null;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// The live engine's node list. A node whose type it does not have (stored raw from a project made with other brush code;
// a locked stroke's engine may still draw it) is kept and shown greyed, with no ports or controls.
const known = type => Object.prototype.hasOwnProperty.call(BR.NODE_DEFS, type);
const UNKNOWN = type => ({ name: String(type), unknown: true, params: {}, hint: 'This brush code has no "' + type + '" node. It is kept in the brush, and drawn only by a locked engine that has it.' });
const def = node => known(node.type) ? BR.NODE_DEFS[node.type] : UNKNOWN(node.type);
const byId = id => brush.nodes.find(n => n.id === id);
const elOf = id => layer.querySelector(`.gnode[data-id="${id}"]`);
const outPort = n => [n.x + NODE_W, n.y + PORT_Y];
const inPort = n => [n.x, n.y + PORT_Y];
const toLayer = e => { const r = area.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function structural(fn) {             // any change to nodes or wiring: one undo step
  api.checkpoint();
  fn();
  render();
  api.commit();
}

/* ----- view: pan, zoom, fit ----- */

function applyView() {
  layer.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
  area.style.backgroundSize = `${20 * view.k}px ${20 * view.k}px`;
  area.style.backgroundPosition = `${view.x}px ${view.y}px`;
  layer.style.setProperty?.('--nk', (1 / view.k).toFixed(3));      // (far: names keep a readable size on screen, styles.css)
  area.classList.toggle('far', view.k < 0.62);      // (zoomed out: names only, larger; the settings line comes back up close)
}

function fit() {
  const W = area.clientWidth, H = area.clientHeight;
  if (!brush || !brush.nodes.length || !W || !H) return false;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of brush.nodes) {
    const el = elOf(n.id), h = el ? el.offsetHeight : 54;
    x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x + NODE_W); y1 = Math.max(y1, n.y + h);
  }
  const pad = 26, k = clamp(Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0)), ZOOM_MIN, 1);
  view = { k, x: (W - (x1 - x0) * k) / 2 - x0 * k, y: (H - (y1 - y0) * k) / 2 - y0 * k };
  applyView();
  return true;
}

function centerOn(node, least = 0.8) {
  const el = elOf(node.id), h = el ? el.offsetHeight : 54;
  view.k = Math.max(view.k, least);
  view.x = area.clientWidth / 2 - (node.x + NODE_W / 2) * view.k;
  view.y = area.clientHeight / 2 - (node.y + h / 2) * view.k;
  applyView();
}

function reveal(node) {               // bring a node into view only if it is outside
  const x = node.x * view.k + view.x, y = node.y * view.k + view.y;
  if (view.k < 0.62 && !pressing) return centerOn(node, 1);      // (its settings, open now, are too small to read from here)
  if (x < 0 || y < 0 || x + NODE_W * view.k > area.clientWidth || y + 40 * view.k > area.clientHeight) centerOn(node);
}

let pressing = false;                   // (a press may be the start of a drag: the view holds still under it)
area.addEventListener('pointerdown', () => { pressing = true; }, true);
window.addEventListener('pointerup', () => { pressing = false; }, true);
area.addEventListener('wheel', e => {
  if (!brush) return;
  e.preventDefault();
  const r = area.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const k = clamp(view.k * Math.exp(-e.deltaY * 0.0015), ZOOM_MIN, ZOOM_MAX);
  view.x = mx - (mx - view.x) * k / view.k;
  view.y = my - (my - view.y) * k / view.k;
  view.k = k;
  applyView();
}, { passive: false });

/* ----- drawing the graph ----- */

function wireCtl(a, b) {
  const gap = b[0] - a[0], dx = Math.max(gap >= 0 ? Math.min(40, gap) : 40, Math.abs(gap) / 2);      // (two nodes close together: no longer than the gap, or the wire loops)
  return [a, [a[0] + dx, a[1]], [b[0] - dx, b[1]], b];
}
function wirePath(a, b) {
  const [p0, p1, p2, p3] = wireCtl(a, b);
  return `M${p0[0]} ${p0[1]}C${p1[0]} ${p1[1]} ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]}`;
}

function drawWires() {
  wires.replaceChildren();
  for (const link of brush.links) {
    const a = byId(link.from), b = byId(link.to);
    if (!a || !b) continue;
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', wirePath(outPort(a), inPort(b)));
    p.setAttribute('stroke', TYPE_COLOR[def(a).out] || '#777');
    p.setAttribute('class', 'wire' + (link === hotLink ? ' hot' : ''));
    const cut = e => { e.preventDefault(); e.stopPropagation(); structural(() => { brush.links = brush.links.filter(l => l !== link); }); };
    p.addEventListener('contextmenu', cut);
    p.addEventListener('dblclick', cut);
    const tip = document.createElementNS(SVG_NS, 'title');
    tip.textContent = 'Right-click or double-click to disconnect';
    p.append(tip);
    wires.append(p);
  }
  if (tempWire) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', wirePath(tempWire.a, tempWire.b));
    p.setAttribute('stroke', tempWire.color);
    p.setAttribute('class', 'wire temp');
    wires.append(p);
  }
}

// One line that says what a node is set to, shown while it is collapsed.
function summary(node) {
  const d = def(node);
  if (d.unknown) return 'Not in this brush code';
  const params = BR.paramsOf(node), keys = Object.keys(d.params).filter(k => !d.params[k].hidden);      // (hidden: a saved outline, artbrush.js)
  if (!keys.length) return d.hint || '';
  return keys.map(k => `${k} ${params[k]}`).join(' · ');
}

/* ----- thumbnails: every node run on the same small sample stroke, so its picture is what it really does ----- */

const TH = { w: 42, h: 28, vw: 7, pen: 0.5 };          // css px; the sample lives in a 7-unit-wide view
const STAMPS = new Set((BR.NODE_MENU.find(g => g[0] === 'Stamp on points') || ['', []])[1]);
const thumbCache = new Map();                          // type + settings -> finished picture
let thumbJobs = [], thumbRaf = 0;

// Nodes that only act where a stroke meets another get a sample that is joined at both ends.
const THUMB_CTX = { joinends: { join: [true, true], host: [TH.pen, TH.pen] } };

function thumbSample() {                               // a hump, a sharp corner, a straight leg
  const pts = [], pr = [];
  const put = (x, y, t) => { pts.push([x, y]); pr.push(0.8 + 0.35 * Math.sin(Math.PI * t)); };
  for (let i = 0; i <= 30; i++) { const t = i / 30; put(0.4 + 3.2 * t, 3 - 2.1 * Math.sin(Math.PI * t), t, i); }
  for (let i = 1; i <= 16; i++) { const t = i / 16; put(3.6 + 1.9 * t, 3 - 2.3 * t, t, i + 30); }
  return { pts, pr };
}

// The live engine as a thumbnail engine: the only place nodes-ui.js reaches the live drawing functions directly. Used by
// the node-type icons in the add-node palette (drawn with default params, not any brush's settings) and as the fallback
// when a brush's own engine is missing or fails. Everything that pictures a brush goes through thumbPaint's `eng`.
let liveEng = null;
function thumbLive() {
  return liveEng || (liveEng = { NODE_DEFS: BR.NODE_DEFS, run: BR.run, meltContours: BR.meltContours, metaContours: BR.metaContours, rimContours: BR.rimContours });
}
const ENG_FNS = ['run', 'meltContours', 'metaContours', 'rimContours'];
const engIds = new WeakMap();
let engN = 0;
const engNorm = e => !e || e === BR || e === thumbLive() ? thumbLive() : e;      // (BR itself = the live engine)
const engId = e => e === thumbLive() ? 'live' : engIds.get(e) || (engIds.set(e, ++engN), engN);
// The engine that draws the brush being edited (the app resolves its lock key: frozen, fork or live); null = live.
const brushEng = () => { try { return brush && api.engineOf ? api.engineOf(brush) || null : null; } catch (e) { return null; } };

// A thumbnail never breaks the editor: an engine that lacks a function or throws is replaced by the live one.
function thumbPaint(type, params, eng) {
  eng = engNorm(eng);
  if (eng !== thumbLive()) {
    try {
      if (ENG_FNS.every(f => typeof eng[f] === 'function') && eng.NODE_DEFS && eng.NODE_DEFS[type]) return thumbRender(type, params, eng, true);
    } catch (e) { /* fall back to the live engine below */ }
  }
  try { return thumbRender(type, params, thumbLive(), false); }
  catch (e) { const c = document.createElement('canvas'); c.width = Math.round(TH.w); c.height = Math.round(TH.h); return c; }
}
function thumbRender(type, params, eng, strict) {
  const S = Math.min(4, 2 * (window.devicePixelRatio || 1)), c = document.createElement('canvas');
  c.width = Math.round(TH.w * S); c.height = Math.round(TH.h * S);
  const ctx = c.getContext('2d'), k = c.width / TH.vw, d = eng.NODE_DEFS[type];
  ctx.scale(k, k);
  ctx.translate(0.55, 0.45);
  const N = (id, t) => ({ id, type: t, x: 0, y: 0, params: t === type ? params : {} });
  const graph = steps => {                             // Stroke -> the steps in a row -> Output
    const nodes = [N('s', 'stroke'), ...steps.map((t, i) => N('n' + i, t)), N('o', 'output')];
    return { id: '~thumb', name: '', nodes, links: nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id })) };
  };
  const quiet = f => (eng.seedQuiet ? eng.seedQuiet(f) : f());      // (a picture deals no seed: the Seed library's count is of what was drawn)
  let ghosted = false;
  const ghost = alpha => {
    ghosted = true;
    ctx.beginPath();
    thumbSample().pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.lineWidth = 0.14; ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.stroke();
  };
  const ink = steps => {
    const r = quiet(() => eng.run(graph(steps), [thumbSample()], TH.pen, 7, null, THUMB_CTX[type])), contours = [...r.contours];
    eng.meltContours(r.caps, contours);
    eng.metaContours(r.blobs, contours);
    eng.rimContours(r.rims || [], contours, 4e5);
    ctx.fillStyle = '#fff';
    ctx.fill(new Path2D(api.toD(contours)), 'nonzero');
    if (r.holes.length) { ctx.globalCompositeOperation = 'destination-out'; ctx.fill(new Path2D(api.toD(r.holes)), 'nonzero'); ctx.globalCompositeOperation = 'source-over'; }
  };
  try {
    if (type === 'stroke') ghost(0.9);
    else if (d.in === 'shape') ink(d.fn ? ['round', type] : ['round']);
    else if (d.out === 'shape') { if (STAMPS.has(type)) { ghost(0.3); ink(['scatter', type]); } else ink([type]); }
    else {                                             // line in, line out: a changed line, or loose points
      const v = quiet(() => eng.run(graph([type]), [thumbSample()], TH.pen, 7, 'n0', THUMB_CTX[type])), paths = v ? v.paths : [];
      ghost(0.3);
      if (paths.some(q => q.pts.length > 1)) ink([type, 'round']);
      else {
        ctx.fillStyle = '#fff';
        for (const q of paths) for (const p of q.pts) { ctx.beginPath(); ctx.arc(p[0], p[1], 0.24, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  } catch (e) { if (strict) throw e; /* a node that cannot run alone keeps an empty picture (a brush's own engine: the live one tries) */ }
  if (!ghosted) {                                      // little or no ink (tips only, or nothing on a lone stroke): show the line it sits on
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 40) n++;
    if (n < 0.03 * c.width * c.height) { ctx.globalCompositeOperation = 'destination-over'; ghost(0.3); ctx.globalCompositeOperation = 'source-over'; }
  }
  return c;
}

function thumbFlush() {
  thumbRaf = 0;
  const t0 = performance.now();
  while (thumbJobs.length && performance.now() - t0 < 8) {
    const job = thumbJobs.shift();
    if (job.el._key !== job.key || !job.el.isConnected) continue;      // replaced by newer settings, or already gone
    let pic = thumbCache.get(job.key);
    if (!pic) {
      if (thumbCache.size > 400) thumbCache.clear();
      thumbCache.set(job.key, pic = thumbPaint(job.type, job.params, job.eng));
    }
    thumbBlit(job.el, pic);
  }
  if (thumbJobs.length) thumbRaf = requestAnimationFrame(thumbFlush);
}
function thumbBlit(el, pic) {
  if (el.width !== pic.width) { el.width = pic.width; el.height = pic.height; }
  const ctx = el.getContext('2d');
  ctx.clearRect(0, 0, el.width, el.height);
  ctx.drawImage(pic, 0, 0);
}
// Show `type` with these settings in a thumbnail canvas: at once if the picture is known, else within a frame or two.
function thumbDraw(el, type, params, eng) {
  if (!known(type)) return;                            // (a node this brush code does not have: no picture)
  params = BR.paramsOf({ type, params });
  eng = engNorm(eng);
  const key = type + '|' + engId(eng) + '|' + JSON.stringify(params), pic = thumbCache.get(key);
  el._key = key;
  if (pic) return thumbBlit(el, pic);
  thumbJobs.push({ el, type, params, eng, key });
  if (!thumbRaf) thumbRaf = requestAnimationFrame(thumbFlush);
}
// eng: the engine to picture it with (a brush's own); left out = the live engine
function thumbEl(type, params, eng) {
  const el = make('canvas', 'gn-thumb');
  thumbDraw(el, type, params, eng);
  return el;
}

function setSel(id) {
  sel = id;
  layer.querySelectorAll('.gnode').forEach(el => el.classList.toggle('sel', el.dataset.id === id));
}

function nodeEl(node) {
  const d = def(node), el = make('div', 'gnode' + (node.id === sel ? ' sel' : '') + (d.unknown ? ' unknown' : ''));
  el.dataset.id = node.id;
  if (d.unknown) { el.style.opacity = '0.45'; el.style.filter = 'grayscale(1)'; }
  el.style.left = node.x + 'px';
  el.style.top = node.y + 'px';
  el.style.width = NODE_W + 'px';

  const head = make('div', 'gn-head');
  head.title = d.hint || '';
  if (d.in) {
    const port = make('span', 'port in');
    port.style.background = TYPE_COLOR[d.in];
    port.title = 'Input — click to disconnect';
    port.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (brush.links.some(l => l.to === node.id)) structural(() => {
        const last = brush.links.filter(l => l.to === node.id).pop();
        brush.links = brush.links.filter(l => l !== last);
      });
    });
    head.append(port);
  }
  const thumb = thumbEl(node.type, node.params, brushEng());
  thumb._node = node;
  head.append(thumb, make('span', 'gn-title', d.name));
  if (d.out) {
    const port = make('span', 'port out');
    port.style.background = TYPE_COLOR[d.out];
    port.title = 'Drag onto a node to connect, or into empty space to add one';
    port.addEventListener('pointerdown', e => startWire(e, node));
    head.append(port);
  }
  el.append(head);

  const sum = make('div', 'gn-sum', summary(node));
  el.append(sum);
  head.addEventListener('pointerdown', e => startMove(e, node, el));
  sum.addEventListener('pointerdown', e => startMove(e, node, el));

  const body = make('div', 'gn-body');
  const params = d.unknown ? {} : BR.paramsOf(node);
  for (const key in d.params) {
    if (d.params[key].hidden) {      // (a saved outline: picked from the brush shapes, app-brushshape.js)
      const lib = typeof font !== 'undefined' && font.brushShapes ? font.brushShapes : [];
      if (d.params[key].kind === 'shape' && lib.length) {
        const row = make('label', 'gn-row'), sel = document.createElement('select');
        row.append(make('span', '', 'shape'));
        sel.append(new Option('Pick a brush shape…', ''), ...lib.map((e, i) => new Option(e.name, String(i))));
        sel.onchange = () => { const e = lib[+sel.value]; if (!e) return; api.checkpoint(); node.params = { ...params, ...node.params, [key]: e.rings.map(r => r.map(p => p.slice())) }; sum.textContent = summary(node); api.changed(); preview(); };
        row.append(sel); body.append(row);
      }
      continue;
    }
    const spec = d.params[key], row = make('label', 'gn-row');
    row.append(make('span', '', key));
    const set = v => {
      if (!dirty) { api.checkpoint(); dirty = true; }
      node.params = { ...params, ...node.params, [key]: v };
      sum.textContent = summary(node);
      thumbDraw(thumb, node.type, node.params, brushEng());
      api.changed();
      preview();
    };
    if (spec.options) {
      const pick = document.createElement('select');
      for (const o of spec.options) { const op = document.createElement('option'); op.value = op.textContent = o; pick.append(op); }
      pick.value = params[key];
      pick.addEventListener('change', () => { set(pick.value); dirty = false; api.commit(); });
      row.append(pick);
    } else {
      const input = document.createElement('input'), out = document.createElement('output');
      Object.assign(input, { type: 'range', min: spec.min, max: spec.max, step: spec.step });
      input.value = params[key];
      out.textContent = params[key];
      // (its name pressed twice: the ready-made brush's own value, else the node's: app-scrub.js; a click on the number types it)
      input.resetTo = () => { const b = api.preset && api.preset(brush.id), m = b && b.nodes.find(q => q.id === node.id && q.type === node.type); return BR.paramsOf(m || { type: node.type, params: {} })[key]; };
      row.firstChild.title = key + ' · double-click: back to its start';
      input.addEventListener('input', () => { out.textContent = input.value; set(+input.value); });
      input.addEventListener('change', () => { dirty = false; api.commit(); });
      row.append(input, out);
    }
    body.append(row);
  }
  if (!Object.keys(d.params).length) body.append(make('div', 'gn-note', d.hint || ''));
  el.append(body);

  el.addEventListener('pointerdown', e => { if (!e.target.closest('.port')) setSel(node.id); });
  // ----- from the keyboard: a node takes focus (Tab), which selects it and opens its controls -----
  // Left / Right follow its wires, Up / Down step through the nodes in reading order, Alt + arrows move it (Shift: further),
  // Del removes it, Ctrl D copies it, the menu key (or Shift F10) opens its menu: connect to…, disconnect, add after, delete.
  el.tabIndex = 0;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', nodeSays(node));
  el.addEventListener('focus', () => { if (sel !== node.id) setSel(node.id); reveal(node); });
  el.addEventListener('keydown', e => {
    if (e.target !== el) return;                       // (a slider or list inside the node keeps its own keys)
    const k = e.key, mod = e.ctrlKey || e.metaKey, own = () => { e.preventDefault(); e.stopPropagation(); };
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (dirs[k] && e.altKey) {
      own();
      const step = e.shiftKey ? 40 : 10;
      api.checkpoint();
      node.x += dirs[k][0] * step; node.y += dirs[k][1] * step;
      el.style.left = node.x + 'px'; el.style.top = node.y + 'px';
      drawWires(); reveal(node); api.save();
    } else if (dirs[k]) {
      own();
      const order = [...brush.nodes].sort((a, b) => a.x - b.x || a.y - b.y);
      const next = k === 'ArrowRight' ? byId((brush.links.find(l => l.from === node.id) || {}).to)
        : k === 'ArrowLeft' ? byId((brush.links.find(l => l.to === node.id) || {}).from)
        : order[order.indexOf(node) + dirs[k][1]];
      if (next) focusNode(next.id); else if (window.announce) announce(k === 'ArrowRight' ? 'Nothing is connected after ' + d.name : k === 'ArrowLeft' ? 'Nothing is connected before ' + d.name : 'No more nodes');
    } else if (k === 'Delete' || k === 'Backspace') {
      own();
      if (FIXED[node.type]) return api.toast(d.name + ' cannot be removed: every brush has one');
      const order = brush.nodes, near = order[order.indexOf(node) + 1] || order[order.indexOf(node) - 1];
      deleteNode(node);
      if (near) focusNode(near.id);
    } else if (mod && k.toLowerCase() === 'd') { own(); duplicateNode(node); focusNode(sel); }
  });
  el.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    setSel(node.id);
    const fixed = FIXED[node.type];
    // the nodes this one's output can go to: the same as dropping its wire on them
    const targets = d.out ? brush.nodes.filter(n => n !== node && def(n).in === d.out && !brush.links.some(l => l.from === node.id && l.to === n.id) && !reaches(n.id, node.id)) : [];
    api.openPop([
      ...targets.map(n => ({ label: 'Connect to ' + def(n).name + (brush.nodes.filter(x => x.type === n.type).length > 1 ? ' (' + summary(n).slice(0, 28) + ')' : ''), run: () => { const problem = connect(node, n); if (problem) api.toast(problem); else { api.toast(d.name + ' connected to ' + def(n).name); focusNode(node.id); } } })),
      d.out === 'path' && { label: 'Add a node after this…', kbd: 'Tab', run: () => { setSel(node.id); quickAdd(); } },
      (targets.length || d.out === 'path') && 'sep',
      { label: 'Disconnect', disabled: !brush.links.some(l => l.from === node.id || l.to === node.id),
        run: () => structural(() => { brush.links = brush.links.filter(l => l.from !== node.id && l.to !== node.id); }) },
      { label: 'Duplicate node', kbd: 'Ctrl D', disabled: fixed, run: () => duplicateNode(node) },
      { label: 'Delete node', kbd: 'Del', disabled: fixed, run: () => deleteNode(node) },
    ].filter(Boolean), e.clientX, e.clientY);
  });
  return el;
}
// What a screen reader says for a node: its name, what it is set to, and what it is wired to.
function nodeSays(node) {
  const d = def(node), names = ids => ids.map(id => byId(id)).filter(Boolean).map(n => def(n).name).join(', ');
  const from = names(brush.links.filter(l => l.to === node.id).map(l => l.from)), to = names(brush.links.filter(l => l.from === node.id).map(l => l.to));
  return [d.name + ' node', Object.keys(d.params || {}).length ? summary(node) : '', d.in ? (from ? 'input from ' + from : 'no input connected') : '', d.out ? (to ? 'output to ' + to : 'output not connected') : ''].filter(Boolean).join('; ');
}
function focusNode(id) { const el = id && elOf(id); if (el) el.focus({ preventScroll: true }); }

function render() {
  const fo = document.activeElement, held = fo && fo.closest && layer.contains(fo) ? (fo.closest('.gnode') || {}).dataset : null;      // (a node in focus keeps it when the graph is drawn again)
  const heldId = held && held.id, heldInner = heldId && !fo.classList.contains('gnode');
  layer.querySelectorAll('.gnode').forEach(n => n.remove());
  if (!brush) return;
  if (sel && !byId(sel)) sel = null;
  for (const node of brush.nodes) layer.append(nodeEl(node));
  if (heldId && !heldInner) focusNode(byId(heldId) ? heldId : sel);
  if (needFit && fit()) needFit = false;
  applyView();
  drawWires();
  preview();
}

/* ----- interactions ----- */

const newId = () => {
  let i = 1;
  while (brush.nodes.some(n => n.id === 'n' + i)) i++;
  return 'n' + i;
};

function deleteNode(node) {
  if (!node || FIXED[node.type]) return;
  structural(() => {
    brush.nodes = brush.nodes.filter(n => n !== node);
    brush.links = brush.links.filter(l => l.from !== node.id && l.to !== node.id);
    if (sel === node.id) sel = null;
  });
}

function duplicateNode(node) {
  if (!node || FIXED[node.type]) return;
  structural(() => {
    const id = newId();
    brush.nodes.push({ id, type: node.type, x: node.x + 24, y: node.y + 24, params: { ...node.params } });
    sel = id;
  });
}

// A wire this unconnected node could be spliced into, if it is being held over one.
function wireUnder(node) {
  const d = def(node), c = [node.x + NODE_W / 2, node.y + PORT_Y];
  let best = null, bestD = 28;
  for (const link of brush.links) {
    const a = byId(link.from), b = byId(link.to);
    if (!a || !b || def(a).out !== d.in || d.out !== def(b).in) continue;
    const [p0, p1, p2, p3] = wireCtl(outPort(a), inPort(b));
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, u = 1 - t;
      const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
      const dist = Math.hypot(x - c[0], y - c[1]);
      if (dist < bestD) { bestD = dist; best = link; }
    }
  }
  return best;
}

function startMove(e, node, el) {
  if (e.button || e.target.closest('.port')) return;
  const sx = e.clientX, sy = e.clientY, ox = node.x, oy = node.y, d = def(node);
  const free = d.in && d.out && !brush.links.some(l => l.from === node.id || l.to === node.id);
  let moved = false;
  const move = ev => {
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
    if (!moved) { moved = true; api.checkpoint(); }
    node.x = Math.round(ox + (ev.clientX - sx) / view.k);
    node.y = Math.round(oy + (ev.clientY - sy) / view.k);
    el.style.left = node.x + 'px';
    el.style.top = node.y + 'px';
    if (free) hotLink = wireUnder(node);
    drawWires();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!moved) { if (view.k < 0.62) centerOn(node, 1); return; }      // (opened from far out: brought near, or its settings are too small to read)
    if (hotLink) {                    // dropped on a wire: splice in, same undo step as the move
      const link = hotLink;
      hotLink = null;
      brush.links = brush.links.filter(l => l !== link);
      brush.links.push({ from: link.from, to: node.id }, { from: node.id, to: link.to });
      render();
      api.commit();
    } else api.save();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// Would connecting from -> to create a loop?
function reaches(fromId, targetId) {
  const seen = new Set(), stack = [fromId];
  while (stack.length) {
    const id = stack.pop();
    if (id === targetId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const l of brush.links) if (l.from === id) stack.push(l.to);
  }
  return false;
}

function connect(from, to) {
  if (!to || from === to) return 'Drop the wire on another node';
  if (def(to).in !== def(from).out) {
    return def(to).in ? `"${def(to).name}" needs a ${def(to).in === 'shape' ? 'shape (purple)' : 'line (blue)'} input` : `"${def(to).name}" has no input`;
  }
  if (brush.links.some(l => l.from === from.id && l.to === to.id)) return null;
  if (reaches(to.id, from.id)) return 'That would make a loop';
  structural(() => { brush.links.push({ from: from.id, to: to.id }); });
  return null;
}

function startWire(e, node) {
  if (e.button) return;
  e.stopPropagation();
  e.preventDefault();
  tempWire = { a: outPort(node), b: toLayer(e), color: TYPE_COLOR[def(node).out] };
  const move = ev => { tempWire.b = toLayer(ev); drawWires(); };
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    tempWire = null;
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const target = under?.closest('.gnode');
    let problem = null;
    if (target) problem = connect(node, byId(target.dataset.id));
    else if (under && area.contains(under)) {
      if (def(node).out === 'shape') {             // only Output takes a shape
        const out = brush.nodes.find(n => n.type === 'output');
        if (out) problem = connect(node, out);
      } else {
        const p = toLayer(ev);
        openPalette({ clientX: ev.clientX, clientY: ev.clientY, at: [p[0], p[1] - PORT_Y], need: def(node).out, from: node });
      }
    }
    if (problem) api.toast(problem);
    drawWires();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  drawWires();
}

function addNode(type, at, from) {
  structural(() => {
    const id = newId();
    brush.nodes.push({ id, type, x: Math.round(at[0]), y: Math.round(at[1]), params: {} });
    if (from && byId(from.id) && def(from).out === BR.NODE_DEFS[type].in) brush.links.push({ from: from.id, to: id });
    sel = id;
  });
  const node = byId(sel);
  if (node) reveal(node);
  if (node && window.kbdMode && kbdMode()) focusNode(node.id);      // (added from the keyboard: carry on from the new node)
}

area.addEventListener('pointermove', e => { lastPt = [e.clientX, e.clientY]; });
area.addEventListener('pointerleave', () => { lastPt = null; });
area.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('.gnode') || e.target.closest('.wire')) return;
  const sx = e.clientX, sy = e.clientY, px = view.x, py = view.y;
  let moved = false;
  area.classList.add('panning');
  const move = ev => {
    if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true;
    view.x = px + ev.clientX - sx;
    view.y = py + ev.clientY - sy;
    applyView();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    area.classList.remove('panning');
    if (!moved) setSel(null);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});

const addAtPointer = e => {
  const p = toLayer(e);
  openPalette({ clientX: e.clientX, clientY: e.clientY, at: [p[0] - 20, p[1] - PORT_Y] });
};
area.addEventListener('contextmenu', e => { e.preventDefault(); if (brush && !e.target.closest('.gnode')) addAtPointer(e); });
area.addEventListener('dblclick', e => { if (brush && !e.target.closest('.gnode') && !e.target.closest('.wire')) addAtPointer(e); });

// Add from the keyboard or the header button: next to the selected node (and wired to it), else under the pointer.
function quickAdd(anchor) {
  if (!brush) return;
  const r = area.getBoundingClientRect();
  let from = sel ? byId(sel) : null, cx, cy, at;
  if (from && def(from).out !== 'path') from = null;      // a shape only feeds Output, so there is nothing to chain
  if (from) {
    let x = from.x + NODE_W + 40, y = from.y;
    while (brush.nodes.some(n => Math.abs(n.x - x) < NODE_W && Math.abs(n.y - y) < 50)) y += 64;
    at = [x, y];
    cx = clamp(r.left + x * view.k + view.x, r.left + 8, r.right - 40);
    cy = clamp(r.top + y * view.k + view.y, r.top + 8, r.bottom - 40);
  } else {
    [cx, cy] = lastPt || [r.left + r.width / 2 - 150, r.top + 40];
    at = [(cx - r.left - view.x) / view.k - 20, (cy - r.top - view.y) / view.k - PORT_Y];
  }
  if (anchor) { const b = anchor.getBoundingClientRect(); cx = b.right - 300; cy = b.bottom + 6; }
  openPalette({ clientX: cx, clientY: cy, at, need: from ? 'path' : null, from });
}
$('#nodeAdd').onclick = e => quickAdd(e.currentTarget);

/* ----- search palette ----- */

const pal = make('div', 'npal ui'), palIn = make('input', 'np-in'), palChips = make('div', 'np-chips'), palList = make('div', 'np-list');
pal.hidden = true;
palIn.spellcheck = false;
palIn.setAttribute('aria-label', 'Search nodes');
pal.append(palIn, palChips, palList);
document.body.append(pal);
let palOpts = null, palChip = 'All', palItems = [], palActive = 0;

const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY)) || []; } catch (e) { return []; } };
function remember(type) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([type, ...recent().filter(t => t !== type)].slice(0, 5))); } catch (e) { /* private mode: no recents */ }
}

// How well a query matches a node; 0 = not at all.
function rank(q, name, hint, group) {
  const n = name.toLowerCase(), h = hint.toLowerCase(), rest = h + ' ' + group.toLowerCase();
  if (n.startsWith(q)) return 100;
  if (n.split(/[\s-]+/).some(w => w.startsWith(q))) return 80;
  if (n.includes(q)) return 60;
  if (q.split(/\s+/).every(t => n.includes(t) || rest.includes(t))) return h.startsWith(q) ? 30 : 20;
  let i = 0;
  for (const c of n) if (c === q[i]) i++;
  return i === q.length ? 10 : 0;
}

function palEntries() {
  if (palOpts.mode === 'jump') {
    return brush.nodes.map(node => ({ node, name: def(node).name, hint: summary(node), group: '', in: def(node).in, out: def(node).out }));
  }
  const list = [];
  for (const [group, types] of BR.NODE_MENU) for (const type of types) {
    const d = BR.NODE_DEFS[type];
    if (palOpts.need && d.in !== palOpts.need) continue;
    list.push({ type, name: d.name, hint: d.hint || '', group, in: d.in, out: d.out });
  }
  return list;
}

function palRender() {
  const all = palEntries(), q = palIn.value.trim().toLowerCase(), jump = palOpts.mode === 'jump';
  const groups = jump ? [] : [...new Set(all.map(e => e.group))];
  if (!groups.includes(palChip)) palChip = 'All';

  palChips.replaceChildren();
  palChips.hidden = groups.length < 2;
  for (const g of ['All', ...groups]) {
    const b = make('button', g === palChip ? 'on' : '', g);
    b.onclick = () => { palChip = g; palActive = 0; palRender(); };
    palChips.append(b);
  }

  const pool = palChip === 'All' ? all : all.filter(e => e.group === palChip);
  const rows = [];                   // strings are headings, objects are choices
  if (q) {
    pool.map((e, i) => ({ e, i, s: rank(q, e.name, e.hint, e.group) })).filter(x => x.s)
      .sort((a, b) => b.s - a.s || a.i - b.i).forEach(x => rows.push(x.e));
  } else if (jump) rows.push(...pool);
  else {
    if (palChip === 'All') {
      const rec = recent().map(t => pool.find(e => e.type === t)).filter(Boolean);
      if (rec.length) rows.push('Recent', ...rec);
    }
    for (const g of groups) {
      const part = pool.filter(e => e.group === g);
      if (part.length) rows.push(g, ...part);
    }
  }

  palItems = rows.filter(r => typeof r !== 'string');
  palActive = clamp(palActive, 0, Math.max(0, palItems.length - 1));
  palList.replaceChildren();
  if (!palItems.length) palList.append(make('div', 'np-empty', jump ? 'No node here by that name' : 'No nodes match'));
  let i = 0;
  for (const r of rows) {
    if (typeof r === 'string') { palList.append(make('div', 'np-head', r)); continue; }
    const idx = i++, b = make('button', 'np-item' + (idx === palActive ? ' on' : ''));
    const dots = make('span', 'np-dots');
    for (const t of [r.in, r.out]) {
      const dot = make('i');
      if (t) dot.style.background = TYPE_COLOR[t]; else dot.className = 'none';
      dots.append(dot);
    }
    const text = make('span', 'np-text');
    text.append(make('b', '', r.name), make('small', '', r.hint));
    b.append(r.node ? thumbEl(r.node.type, r.node.params, brushEng()) : thumbEl(r.type), dots, text);
    b.title = r.hint;
    b.addEventListener('pointermove', () => { if (palActive !== idx) { palActive = idx; palMark(); } });
    b.onclick = () => palPick(r);
    palList.append(b);
  }
}

function palMark(scroll) {
  palList.querySelectorAll('.np-item').forEach((b, i) => {
    b.classList.toggle('on', i === palActive);
    if (scroll && i === palActive) b.scrollIntoView({ block: 'nearest' });
  });
}

function palPick(entry) {
  const opts = palOpts;
  closePalette();
  if (!entry || !brush) return;
  if (opts.mode === 'jump') { setSel(entry.node.id); centerOn(entry.node); return; }
  remember(entry.type);
  addNode(entry.type, opts.at, opts.from);
}

function openPalette(opts) {
  if (!brush) return;
  palOpts = { mode: 'add', need: null, from: null, ...opts };
  palChip = 'All';
  palActive = 0;
  palIn.value = '';
  palIn.placeholder = palOpts.mode === 'jump' ? 'Jump to a node in this brush…'
    : palOpts.from ? `Add after ${def(palOpts.from).name}…` : 'Search nodes…';
  pal.hidden = false;
  palRender();
  const r = pal.getBoundingClientRect();
  pal.style.left = clamp(opts.clientX, 8, innerWidth - r.width - 8) + 'px';
  const barH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h')) || 32;      // (the menu bar: the popup stays below it)
  pal.style.top = Math.max(barH + 8, Math.min(opts.clientY, innerHeight - r.height - 8)) + 'px';      // (its own height: opened low, its last rows were under the window's edge)
  palIn.focus();
}
function closePalette() { pal.hidden = true; palOpts = null; }

palIn.addEventListener('input', () => { if (!palOpts) return; palActive = 0; palRender(); });
palIn.addEventListener('keydown', e => {
  e.stopPropagation();
  const k = e.key;
  if (k === 'Escape') closePalette();
  else if (k === 'Enter') { if (palItems[palActive]) palPick(palItems[palActive]); }
  else if (k === 'ArrowDown' || k === 'ArrowUp') {
    if (palItems.length) { palActive = (palActive + (k === 'ArrowDown' ? 1 : -1) + palItems.length) % palItems.length; palMark(true); }
  } else if (k === 'Tab') {
    const chips = [...palChips.children].map(b => b.textContent);
    if (chips.length) { palChip = chips[(chips.indexOf(palChip) + (e.shiftKey ? -1 : 1) + chips.length) % chips.length]; palActive = 0; palRender(); }
  } else return;
  e.preventDefault();
});
pal.addEventListener('mousedown', e => { if (e.target !== palIn) e.preventDefault(); });   // keep typing focus in the field
document.addEventListener('pointerdown', e => { if (!pal.hidden && !pal.contains(e.target)) closePalette(); }, true);

/* ----- keyboard (only while the pointer is over the node panel) ----- */

// Worked out from the last pointer position, so it stays right after the palette closes under a still mouse.
let mouse = null;
window.addEventListener('pointermove', e => { mouse = [e.clientX, e.clientY]; }, true);
window.addEventListener('pointerdown', e => { mouse = [e.clientX, e.clientY]; }, true);
const overPanel = () => !!mouse && panel.contains(document.elementFromPoint(mouse[0], mouse[1]));
let ateTab = false;
window.addEventListener('keydown', e => {
  if (!brush || panel.hidden || !pal.hidden || document.querySelector('dialog[open]') || !overPanel()) return;
  if (e.target.matches?.('input:not([type=range]), textarea, select')) return;
  if (window.kbdNav && kbdNav(e)) return;                  // a control has focus: Tab moves on from it (a11y.js)
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), node = sel ? byId(sel) : null;
  if (e.altKey) return;
  if (k === 'tab' && !mod) { ateTab = true; if (!e.repeat) quickAdd(); }
  else if (mod && k === 'f') openPalette({ mode: 'jump', clientX: area.getBoundingClientRect().left + 12, clientY: area.getBoundingClientRect().top + 12 });
  else if (mod && k === 'd') duplicateNode(node);
  else if (!mod && k === 'f') fit();
  else if (!mod && (k === 'delete' || k === 'backspace')) deleteNode(node);
  else return;
  e.preventDefault();
  e.stopPropagation();
}, true);
window.addEventListener('keyup', e => { if (ateTab && e.key === 'Tab') { ateTab = false; e.stopPropagation(); } }, true);

/* ----- brush list ----- */

function fillSelect() {
  brushSel.replaceChildren();
  for (const b of api.brushes()) {
    const o = document.createElement('option');
    o.value = b.id;
    o.textContent = b.name;
    brushSel.append(o);
  }
  if (brush) { brushSel.value = brush.id; nameIn.value = brush.name; }
}

function refresh() {
  const list = api.brushes(), want = api.current(), was = brush && brush.id;
  brush = list.find(b => b.id === want) || list.find(b => brush && b.id === brush.id) || list[0] || null;
  if ((brush && brush.id) !== was) { needFit = true; sel = null; }
  fillSelect();
  // a basic brush in hand (Marker, Ink brush, Calligraphy nib) is no graph: said, with whose nodes these are
  const basic = !want && api.basic ? api.basic() : '', note = $('#nodeNote');
  note.hidden = !(basic && brush);
  if (!note.hidden) {
    const use = document.createElement('button');
    use.type = 'button'; use.textContent = 'Draw with ' + brush.name;
    use.onclick = () => { api.select(brush.id); refresh(); };
    note.replaceChildren(`${basic} has no nodes. These are ${brush.name}’s.`, use);
  }
  render();
}

brushSel.addEventListener('change', () => { api.select(brushSel.value); refresh(); });
nameIn.addEventListener('input', () => {
  if (!brush) return;
  brush.name = nameIn.value.slice(0, 40) || 'Brush';
  if (brushSel.selectedOptions[0]) brushSel.selectedOptions[0].textContent = brush.name;
  api.save();
});
nameIn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') nameIn.blur(); });
nameIn.addEventListener('blur', () => { nameIn.hidden = true; brushSel.hidden = false; });

const freshId = () => {
  let i = 1;
  while (api.brushes().some(b => b.id === 'brush' + i)) i++;
  return 'brush' + i;
};
function renameBrush() {
  if (!brush) return;
  brushSel.hidden = true;
  nameIn.hidden = false;
  nameIn.value = brush.name;
  nameIn.focus();
  nameIn.select();
}
function newBrush() {
  api.checkpoint();
  const b = BR.blankBrush(freshId(), 'New brush');
  api.brushes().push(b);
  api.select(b.id);
  refresh();
  api.commit();
  renameBrush();
}
function duplicateBrush() {
  if (!brush) return;
  api.checkpoint();
  const b = JSON.parse(JSON.stringify(brush));
  b.id = freshId();
  b.name = copyName(brush.name, new Set(api.brushes().map(x => x.name)));      // (app-design.js: copy, copy 2… as layers are)
  api.brushes().push(b);
  api.select(b.id);
  refresh();
  api.commit();
}
async function deleteBrush() {
  if (!brush || !await askDialog({ text: `Delete the brush “${brush.name}”? Strokes drawn with it turn into plain marker lines. Undo brings it back.`, yes: 'Delete', no: 'Cancel', focus: 'yes' }) || !brush) return;
  api.checkpoint();
  const list = api.brushes();
  list.splice(list.indexOf(brush), 1);
  brush = null;
  api.select(list[0] ? list[0].id : null);
  refresh();
  api.commit();
}
// the brush as Typegen came with it, or null: one of your own, or unchanged
function presetOf() {
  const p = brush && api.preset ? api.preset(brush.id) : null, look = b => JSON.stringify([b.nodes, b.links]);
  return p && look(p) !== look(brush) ? p : null;
}
function resetBrush() {
  const p = presetOf();
  if (!p) return;
  api.checkpoint();
  brush.nodes = p.nodes; brush.links = p.links;
  refresh();
  api.commit();
}
$('#brushMenu').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  api.openPop([
    { label: 'Rename', disabled: !brush, run: renameBrush },
    { label: 'New brush', run: newBrush },
    { label: 'Duplicate brush', disabled: !brush, run: duplicateBrush },
    { label: 'Reset to the original', disabled: !presetOf(), run: resetBrush },
    { label: 'Delete brush', disabled: !brush, run: deleteBrush },
    'sep',
    { label: 'Fit graph in view', kbd: 'F', disabled: !brush, run: fit },
    { label: 'Find node in graph', kbd: 'Ctrl F', disabled: !brush,
      run: () => { const a = area.getBoundingClientRect(); openPalette({ mode: 'jump', clientX: a.left + 12, clientY: a.top + 12 }); } },
  ], r.left, r.bottom + 6);
};

/* ----- live sample of the brush ----- */

function samplePaths() {
  const a = { pts: [], pr: [] };
  for (let i = 0; i <= 44; i++) {               // a flowing curve, pressing harder in the middle
    const t = i / 44;
    a.pts.push([1 + t * 9.5, 3 + Math.sin(t * Math.PI * 2) * 1.5]);
    a.pr.push(0.55 + 0.75 * Math.sin(t * Math.PI));
  }
  const b = { pts: [], pr: [] };                // an angular zigzag
  const corners = [[12, 4.6], [13.4, 1.6], [14.8, 4.4], [16.6, 4.4], [17.6, 1.8]];
  for (let k = 0; k < corners.length - 1; k++) for (let s = 0; s < 8; s++) {
    const t = s / 8;
    b.pts.push([corners[k][0] + (corners[k + 1][0] - corners[k][0]) * t, corners[k][1] + (corners[k + 1][1] - corners[k][1]) * t]);
    b.pr.push(1);
  }
  b.pts.push(corners[corners.length - 1]); b.pr.push(1);
  return [a, b];
}

function preview() {
  const dpr = window.devicePixelRatio || 1, W = pv.clientWidth, H = pv.clientHeight;
  if (!W || !H) return;
  pv.width = Math.round(W * dpr); pv.height = Math.round(H * dpr);
  const ctx = pv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!brush || !api.sampleInk) return;
  // drawn like a letter, through the app (api.sampleInk -> previewInk -> drawGlyph): by the engine the brush's lock key
  // resolves to, with the carves and holes already cut, so the sample matches what the brush draws
  const strokes = samplePaths().map((p, i) => ({ w: api.thickness(), pts: p.pts.flat(), pr: p.pr, s: 1, brush: brush.id, seed: 7 + i }));
  const contours = api.sampleInk(strokes, brush.id);
  const k = Math.min(W / 19, H / 6.4);
  ctx.translate((W - 19 * k) / 2 + 0.2 * k, (H - 6.4 * k) / 2);
  ctx.scale(k, k);
  ctx.fillStyle = '#fff';
  ctx.fill(new Path2D(api.toD(contours)), 'nonzero');
}

new ResizeObserver(preview).observe(pv);
new ResizeObserver(() => { if (needFit && brush && fit()) needFit = false; }).observe(area);

// The brush's lock state or selected style changed (or a preload brought its engine in): picture every node card again.
function thumbs() {
  if (!brush) return;
  const eng = brushEng();
  layer.querySelectorAll('.gn-thumb').forEach(el => { if (el._node && el.isConnected) thumbDraw(el, el._node.type, el._node.params, eng); });
}

return { refresh, preview, thumbs, _test: { thumbPaint, thumbDraw, thumbLive, brushEng } };
};
