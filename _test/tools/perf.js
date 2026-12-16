#!/usr/bin/env node
/* Real-clock timings of the running app, measured in headless Edge through the DevTools protocol.
   (Plain --dump-dom runs on virtual time, where performance.now() stands still inside a task, so it cannot time anything.)
     node _test/tools/perf.js                 every scenario
     node _test/tools/perf.js switcher        one scenario: ui (startup + every panel), switcher, nodeopen, jobs (each
                                              background picture job, timed)
     node _test/tools/perf.js ui --profile    also a CPU profile: the functions that took the most time
     node _test/tools/perf.js --root <dir>    measure another copy of the app (e.g. an older commit) the same way
     node _test/tools/perf.js warm            the picture jobs' warm-up from nothing kept, hands off: the longest stretch
                                              the page was held (longest task, widest gap between frames)
     node _test/tools/perf.js warmswitch      the Switcher opened and scrolled while that warm-up runs: how late each
                                              key or wheel step reaches the screen
     node _test/tools/perf.js warm --query ?pvwork=off     the same page opened with switches in its address (here: the
                                              picture worker off, so every job runs on the page as it used to)
     node _test/tools/perf.js warm --gpu      Edge with the graphics card (the default passes --disable-gpu)
   Each scenario runs inside the page and returns { name: ms, ... }. Numbers vary run to run by ~20%: compare
   before / after on the same machine, a few runs each. Needs Edge at the usual path (or EDGE=<path>). */
'use strict';
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const ROOT = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// --project <file>: the project the moveproj scenario opens (as a string literal in the page)
const PROJECT_JSON = JSON.stringify(opt('project') ? fs.readFileSync(opt('project'), 'utf8') : '{}');
const PROFILE = args.includes('--profile'), GPU = args.includes('--gpu'), QUERY = opt('query') || '';
// self time per function from a CPU profile (Profiler.stop), largest first
function topSelf(p) {
  const byId = new Map(p.nodes.map(n => [n.id, n])), self = new Map(), dt = p.timeDeltas || [];
  p.samples.forEach((id, i) => { const n = byId.get(id), cf = n.callFrame, k = (cf.functionName || '(anon)') + ' ' + (cf.url.split('/').pop() || '') + ':' + (cf.lineNumber + 1); self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000); });
  return [...self.entries()].filter(([k]) => !/(idle)|(program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' ' + v.toFixed(1) + 'ms').join(' | ');
}
const PICK = args.filter((a, i) => !a.startsWith('--') && !['--root', '--query', '--project'].includes(args[i - 1]));

// In-page helpers every scenario gets: T (window.typegen), frame() (wait for a painted frame), key()/wheel() events.
const PRELUDE = `
let out0 = {};
const T = window.typegen;
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const idle = ms => new Promise(r => setTimeout(r, ms));
const key = (type, k, extra) => window.dispatchEvent(new KeyboardEvent(type, Object.assign({ key: k, code: k === 'Tab' ? 'Tab' : k, bubbles: true, cancelable: true }, extra || {})));
const wheel = dy => window.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true, clientX: 400, clientY: 300 }));
const ms = (t0) => +(performance.now() - t0).toFixed(1);
// time a synchronous action, and the time until the next painted frame after it
// every action is preceded by a pointer move, as a real click or key press is (the app holds background work while input comes)
const touch = () => window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 600, clientY: 400 }));
// a screen point (canvas px) on nothing: no layer's pixels, no stroke of drawing layer l, no artboard label, so a Move press
// there moves the current drawing layer whole (a press on a stroke selects it: app-strokes.js)
const emptyAt = l => { const lb = l && l.kind === 'ink' ? inkBounds(l) : null; for (let y = 40; y < chh - 40; y += 23) for (let x = 40; x < cw - 40; x += 23) { const q = { x: (x - view.x) / view.z, y: (y - view.y) / view.z, sx: x, sy: y }; if (lb && !(q.x >= lb[0] && q.x <= lb[2] && q.y >= lb[1] && q.y <= lb[3])) continue;      /* (inside the drawing layer's own box: outside it a press on nothing starts a selection box, app-multisel.js) */ if (!pickStack(q).length && !(typeof boardLabelAt === 'function' && boardLabelAt(q)) && !(typeof strokeAt === 'function' && l && strokeAt(l, q) != null && strokeAt(l, q) !== false)) return [x, y]; } return null; };
async function timed(fn) { touch(); const t0 = performance.now(); fn(); const sync = ms(t0); await frame(); return { sync, paint: ms(t0) }; }
`;
const SCENARIOS = {
  // a huge design: 150 artboards with 20 layers each (3000 layers: plain-pen drawings and text), zoomed in on one board
  // as you would work. Times the first paint, a pan step, a whole-canvas paint (zoomed out), the Layers panel built and
  // built again, and one undo. Compare with --root <older copy> to see what a change bought.
  many: `
    const out = {};
    setMode('design');
    font.design = newDesign(); designCache = new WeakMap();
    const B = 36, boards = font.design.boards = [], ls = font.design.layers = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 15; c++) {
      const id = 'B' + r + '_' + c, x = c * (B + 6), y = r * (B + 6);
      boards.push({ id, name: 'Board ' + (boards.length + 1), x, y, w: B, h: B });
      for (let k = 0; k < 20; k++) {
        const fx = x + 2 + (k % 5) * 6.5, fy = y + 3 + Math.floor(k / 5) * 8;
        if (k % 2) { const l = newTextLayer('Line ' + k, fx, fy); l.board = id; ls.push(l); }
        else { const l = newInkLayer('ink ' + k); l.board = id; l.strokes.push({ w: 0.8, pts: [fx, fy, fx + 2, fy + 3, fx + 4, fy + 1, fx + 5, fy + 4] }); ls.push(l); }
      }
    }
    font.design.active = ls[0].id;
    out.layers = ls.length; out.boards = boards.length;
    if (!layout.layers.open) togglePanel('layers', true);
    view.z = Math.min(cw, chh) / (B * 1.1); view.x = cw / 2 - (B / 2) * view.z; view.y = chh / 2 - (B / 2) * view.z;
    await frame();
    let t0 = performance.now(); draw(); out.firstPaint = ms(t0);
    t0 = performance.now(); for (let i = 0; i < 20; i++) { view.x += 3; draw(); } out.panStep = +(ms(t0) / 20).toFixed(2);
    const z0 = view.z, x0 = view.x, y0 = view.y;
    view.z = Math.min(cw / (15 * (B + 6)), chh / (10 * (B + 6))); view.x = 0; view.y = 0;
    t0 = performance.now(); draw(); out.wholeCanvasPaint = ms(t0);
    view.z = z0; view.x = x0 - 300; view.y = y0 - 200; draw();
    { const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; out.viewHash = String(h); }      // (the same picture old and new: nothing in view was skipped)
    view.x = x0; view.y = y0; draw();
    t0 = performance.now(); renderLayers(); out.layersPanelFirst = ms(t0);
    await frame(); await frame();
    t0 = performance.now(); renderLayers(); out.layersPanelAgain = ms(t0);
    checkpoint(); ls[5].opacity = 0.5;
    t0 = performance.now(); undo(); draw(); out.undo = ms(t0);
    await frame();
    t0 = performance.now(); draw(); out.paintAfterUndo = ms(t0);
    out.histChars = hist.reduce((n, s) => n + s.length, 0);
    return out;`,
  // undo and redo on a design like the user's: three drawing layers of Cyber sigil strokes (48, 144, 144) each with a
  // Volume, a word with Layer Style, a plain word. Each of: a text layer's opacity changed, a stroke added to a big
  // drawing layer, a text layer moved -> undo, then redo. Per step: the key's own time (sync), to its painted frame,
  // and where the sync time went (parts of undo / afterLoad, wrapped here).
  undo: `
    const out = {};
    const sty = undefined;      // (Blaydz: Cyber sigil's own stroke)
    const inkL = (id, n, ox, oy) => ({ id, kind: 'ink', name: id, visible: true, locked: false, opacity: 1, cells: [], paths: [],
      strokes: Array.from({ length: n }, (_, i) => ({ w: 0.6, s: 1, seed: 100 + i, brush: 'cybersigil', sty, pts: [ox + (i % 24) * 1.1, oy + Math.floor(i / 24) * 3, ox + (i % 24) * 1.1 + 0.5, oy + Math.floor(i / 24) * 3 + 1.2, ox + (i % 24) * 1.1 + 0.2, oy + Math.floor(i / 24) * 3 + 2.4] })),
      fx: { element: [], layer: [], stack: [{ type: 'volume', on: true }] } });
    const proj = { app: 'typegen', version: 1, name: 'undo', brushes: T.font.brushes, brushVersion: 41, wildBrush: 1, mode: 'design', glyphs: {}, design: { active: 'Li2', bg: '#e6e6e6', layers: [
      inkL('Li1', 48, -30, -22), inkL('Li2', 144, -30, -14), inkL('Li3', 144, -30, 6),
      { id: 'Lt1', kind: 'text', name: 'Row', visible: true, locked: false, opacity: 1, text: 'go', color: '#2040ff', family: 'Inter, system-ui, sans-serif', size: 2, weight: 700, x: 2, y: -22,
        fx: { element: [], layer: [{ type: 'outerGlow', on: true }, { type: 'bevel', on: true }, { type: 'dropShadow', on: true }], stack: [{ type: 'array', on: true, v: { count: 12 } }] } },
      { id: 'Lt2', kind: 'text', name: 'Plain', visible: true, locked: false, opacity: 1, text: 'hi', color: '#202020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: 2, y: -16 }] } };
    await T.openProject(JSON.stringify(proj)); await idle(300);
    setMode('design'); T.setTool('move'); if (typeof fitView === 'function') fitView();
    draw(); await idle(3000); draw(); await frame(); await idle(500);
    let t0 = performance.now(); draw(); out.paint = ms(t0);
    // where the time goes: global functions wrapped (function declarations of the classic scripts can be reassigned)
    const parts = {}, wrap = (name, get, set) => { try { const f = get(); set(function () { const t = performance.now(); try { return f.apply(this, arguments); } finally { parts[name] = (parts[name] || 0) + performance.now() - t; } }); } catch (e) { /* a const: left alone */ } };
    wrap('serialize', () => serialize, f => { serialize = f; }); wrap('deserialize', () => deserialize, f => { deserialize = f; });
    wrap('designKeep', () => designKeep, f => { designKeep = f; }); wrap('designReuse', () => designReuse, f => { designReuse = f; });
    wrap('glyphPanel', () => buildGlyphPanel, f => { buildGlyphPanel = f; }); wrap('syncInputs', () => syncInputs, f => { syncInputs = f; });
    wrap('syncGlyphUI', () => syncGlyphUI, f => { syncGlyphUI = f; }); wrap('preview', () => drawPreview, f => { drawPreview = f; });
    wrap('pieceLoaded', () => pieceLoaded, f => { pieceLoaded = f; }); wrap('draw', () => draw, f => { draw = f; });
    wrap('buildContours', () => buildContours, f => { buildContours = f; }); wrap('renderLayers', () => renderLayers, f => { renderLayers = f; });
    wrap('renderProps', () => renderProps, f => { renderProps = f; }); wrap('lockAll', () => Locks.lockAll, f => { Locks.lockAll = f; });
    wrap('preload', () => Locks.preload, f => { Locks.preload = f; }); wrap('nodeUI', () => nodeUI.refresh, f => { nodeUI.refresh = f; });
    const step = async (tag, f) => {
      for (const k in parts) delete parts[k];
      const m0 = fxStats.misses; touch(); const t = performance.now(); f(); const sync = ms(t); await frame(); const paint = ms(t);
      out[tag] = 'sync ' + sync + ' painted ' + paint + ' fxMisses ' + (fxStats.misses - m0) + ' [' + Object.entries(parts).filter(e => e[1] >= 1).sort((a, b) => b[1] - a[1]).map(e => e[0] + ' ' + e[1].toFixed(0)).join(', ') + ']';
      await idle(1500); draw(); await frame();
    };
    const edits = { opacity: () => { layerById('Lt2').opacity = 0.5; }, stroke: () => { layerById('Li2').strokes.push({ w: 0.6, s: 1, seed: 7, brush: 'cybersigil', sty, pts: [-20, -20, -18, -17, -19, -15] }); designCache.delete(layerById('Li2')); },
      moveText: () => { layerById('Lt2').x += 3; } };
    for (const [name, edit] of Object.entries(edits)) {
      checkpoint(); edit(); draw(); await idle(1500); draw(); await frame();
      await step(name + 'Undo', () => undo());
      await step(name + 'Redo', () => redo());
      await step(name + 'Undo2', () => undo());
    }
    out.histChars = hist.reduce((n, s) => n + s.length, 0) + fut.reduce((n, s) => n + s.length, 0);
    return out;`,
  // Relight on a 12 MP picture (run with --query "?regress=1&vision=stub-sphere": the stub depth, no model): a light
  // dragged round in 16 steps and then its strength in 16, each step's time (worked out and painted); then, once the
  // light rests, how long the sharp pass took (relightStats; an older copy has none)
  relight: `
    const out = {};
    setMode('design');
    const c = document.createElement('canvas'); c.width = 4032; c.height = 3024;
    { const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 4032, 3024); gr.addColorStop(0, '#b9a58c'); gr.addColorStop(1, '#5d6a78'); g.fillStyle = gr; g.fillRect(0, 0, 4032, 3024); g.fillStyle = '#c8553d'; g.beginPath(); g.arc(2016, 1512, 1100, 0, 7); g.fill(); }
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    await T.addMediaFiles([new File([blob], 'photo.jpg', { type: 'image/jpeg' })], [0, 0]);
    const l = font.design.layers.find(x => x.kind === 'media');
    mediaFrame(l);
    for (let i = 0; i < 200 && !(MEDIA.get(l.media.id) && MEDIA.get(l.media.id).status === 'ready'); i++) await idle(50);
    await detectDepth(l);
    for (let i = 0; i < 200 && !depthReady(l); i++) await idle(50);
    out.depth = String(depthReady(l));
    T.selectLayer(l.id); if (typeof fitView === 'function') fitView();
    let t0 = performance.now(); l.relight = { ...RELIGHT_DEF, on: true }; draw(); out.lightOn = ms(t0);
    await idle(900); draw(); await frame();
    const sum = ts => 'mean ' + (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(0) + ' worst ' + Math.max(...ts).toFixed(0);
    const steps = async f => { const ts = []; for (let i = 0; i < 16; i++) { touch(); const t = performance.now(); f(i); draw(); ts.push(performance.now() - t); await frame(); } return sum(ts); };
    out.dragDirection = await steps(() => { l.relight.angle += 0.06; });
    await idle(900); draw(); await frame();
    out.dragStrength = await steps(i => { l.relight.strength = 0.5 + i * 0.03; });
    await idle(900); draw(); await frame();
    if (typeof relightStats !== 'undefined') { out.quickPass = Math.round(relightStats.live); out.sharpPass = Math.round(relightStats.sharp); out.prepOnce = Math.round(relightStats.prep); const k = relightKept.get(l); out.restedSharp = String(!!(k && k.sharp)) + ' at ' + (k && k.P.prep.w) + ' px'; }
    return out;`,
  // a few very heavy layers: a word repeated 14 times by an Array and given Volume (the volume-row scene), a word with a
  // 40-copy Array and Layer Style (glow, bevel, shadow), and a big picture. Times the wheel zooming in and out (Ctrl +
  // wheel on the canvas) and panning (plain wheel), each step's paint (worst and mean), and how long after the last step
  // the sharp picture is on screen; then checks that what settles is the same as a paint from nothing kept.
  heavy: `
    const out = {};
    const pic = document.createElement('canvas'); pic.width = 3000; pic.height = 2000;
    { const g = pic.getContext('2d'), gr = g.createLinearGradient(0, 0, 3000, 2000); gr.addColorStop(0, '#2a6'); gr.addColorStop(1, '#a26'); g.fillStyle = gr; g.fillRect(0, 0, 3000, 2000); }
    const proj = { app: 'typegen', version: 1, name: 'heavy', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lh1', bg: '#e6e6e6', layers: [
      { id: 'Lh1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'yes', color: '#ff2020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -30, y: -2,
        fx: { element: [], layer: [], stack: [{ type: 'array', on: true, v: { count: 14 } }, { type: 'volume', on: true }] } },
      { id: 'Lh2', kind: 'text', name: 'Row', visible: true, locked: false, opacity: 1, text: 'go', color: '#2040ff', family: 'Inter, system-ui, sans-serif', size: 2, weight: 700, x: -30, y: 4,
        fx: { element: [], layer: [{ type: 'outerGlow', on: true }, { type: 'bevel', on: true }, { type: 'dropShadow', on: true }], stack: [{ type: 'array', on: true, v: { count: 40 } }] } }] } };
    await T.openProject(JSON.stringify(proj)); await idle(300);
    T.selectLayer('Lh1'); T.refresh();
    const fxPending = () => typeof fxSettlePending === 'function' && fxSettlePending();      // (a sharp paint still to come after a zoom or pan)
    await idle(1000);
    view.z = 30; view.x = cw / 2; view.y = chh / 2; draw(); await idle(400); draw(); await frame();
    const r = cv.getBoundingClientRect(), wh = (dy, ctrl) => cv.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, ctrlKey: ctrl, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    const steps = async (n, f) => { const ts = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); f(i); ts.push(performance.now() - t0); await frame(); } return ts; };
    const sum = ts => ({ worst: +Math.max(...ts).toFixed(1), mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(1) });
    let t0 = performance.now(); draw(); out.paint = ms(t0);
    const zin = sum(await steps(8, () => wh(-100, true))); out.zoomInWorst = zin.worst; out.zoomInMean = zin.mean;
    const px = () => ctx.getImageData(0, 0, cv.width, cv.height).data, before = px();
    t0 = performance.now(); await idle(20); while (performance.now() - t0 < 10000 && fxPending()) await frame(); out.sharpAfterZoomIn = ms(t0);
    { const after = px(); let n = 0, m = 0; for (let i = 0; i < after.length; i += 4) { const d = Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]); if (d > 30) m++; if (d > 150) n++; }
      out.standInVsSharp = (100 * m / (after.length / 4)).toFixed(2) + '% px differ, ' + (100 * n / (after.length / 4)).toFixed(2) + '% a lot'; }      // (the shown-meanwhile result lines up with the sharp one: blurrier, not moved)
    const zout = sum(await steps(12, () => wh(100, true))); out.zoomOutWorst = zout.worst; out.zoomOutMean = zout.mean;
    t0 = performance.now(); await idle(20); while (performance.now() - t0 < 10000 && fxPending()) await frame(); out.sharpAfterZoomOut = ms(t0);
    const pan = sum(await steps(20, i => wh(i < 10 ? 60 : -60, false))); out.panWorst = pan.worst; out.panMean = pan.mean;
    t0 = performance.now(); await idle(20); while (performance.now() - t0 < 10000 && fxPending()) await frame(); out.sharpAfterPan = ms(t0);
    await idle(300); draw();
    const hash = () => { const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; return h; };
    const settled = hash(); FX_CACHE.clear(); FX_CHAIN.clear(); fxCachePx = 0; draw(); out.settledSameAsFresh = String(settled === hash());
    return out;`,
  // the Rendered look (render3d.js) on the chrome vortex (vortex.js: 78 blades, ribs, thorns, the sigil) at 1920 x 1080:
  // each frame of a turning camera (one sample, as while orbiting) and the time to settle to 16 samples, each timed until
  // the graphics card is done (a one-pixel read)
  rendered: `
    const out = {}, gl = TGGL3D.glContext(), done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const parts = TGVortex.build({}), mat = { chrome: { color: '#34373f', metal: 1, rough: 0.08 }, rib: { color: '#3a3d45', metal: 1, rough: 0.05 }, neon: { color: '#000000', metal: 0, rough: 0.3, emissive: '#ff1a1a', emitStrength: 12 } };
    const scene = { objects: parts.map((x, i) => ({ id: 'p' + i, type: 'mesh', pos: x.pos, rot: x.rot, scale: x.scale, mesh: x.mesh, smooth: true, ...mat[x.mat] })), background: null, look: 'rendered', world: TGRender.WORLDS.dark, render: { look: 'punchy' } };
    out.points = parts.reduce((s, x) => s + x.mesh.pos.length / 3, 0);
    const W = 1920, H = 1080, cam = a => ({ target: [0.3, -0.6, 0], rot: TGCam3D.math.qLookAlong([Math.sin(a) * 0.3, 0.12 + Math.cos(a) * 0.3, -1], [0, 1, 0]), dist: 15, ortho: false, lens: 40 });
    let t0 = performance.now(); TGGL3D.render(scene, cam(0), W, H, {}); done(); out.first = ms(t0);
    const ts = [];
    for (let i = 0; i < 60; i++) { const t = performance.now(); TGGL3D.render(scene, cam(i * 0.02), W, H, { accKey: 'orbit' + i, moving: true }); done(); ts.push(performance.now() - t); await frame(); }
    ts.sort((a, b) => a - b); out.movingMedian = +ts[30].toFixed(1); out.movingWorst = +ts[59].toFixed(1);
    t0 = performance.now(); let n = 0;
    for (; n < 40; n++) { TGGL3D.render(scene, cam(0.5), W, H, { accKey: 'still' }); done(); if (TGRender.settle().done) break; await frame(); }
    out.settle = ms(t0); out.samples = TGRender.settle().n;
    return out;`,
  // a Move-tool drag, by real pointer events on the canvas, of each of: a word with an Array of 14 and a Volume, a word
  // with Layer Style and an Array of 40, and a plain word beside them. Each move's time from the event to its painted
  // frame (worst and mean), and how many Layer Style results were worked out (misses) during each drag.
  move: `
    const out = {};
    const proj = { app: 'typegen', version: 1, name: 'move', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'Lh1', bg: '#e6e6e6', layers: [
      { id: 'Lh1', kind: 'text', name: 'Word', visible: true, locked: false, opacity: 1, text: 'yes', color: '#ff2020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -30, y: -2,
        fx: { element: [], layer: [], stack: [{ type: 'array', on: true, v: { count: 14 } }, { type: 'volume', on: true }] } },
      { id: 'Lh2', kind: 'text', name: 'Row', visible: true, locked: false, opacity: 1, text: 'go', color: '#2040ff', family: 'Inter, system-ui, sans-serif', size: 2, weight: 700, x: -30, y: 4,
        fx: { element: [], layer: [{ type: 'outerGlow', on: true }, { type: 'bevel', on: true }, { type: 'dropShadow', on: true }], stack: [{ type: 'array', on: true, v: { count: 40 } }] } },
      { id: 'Lh3', kind: 'text', name: 'Plain', visible: true, locked: false, opacity: 1, text: 'hi', color: '#202020', family: 'Inter, system-ui, sans-serif', size: 3, weight: 600, x: -30, y: 9 }] } };
    await T.openProject(JSON.stringify(proj)); await idle(300);
    T.setTool('move'); T.refresh();
    view.z = 30; view.x = cw / 2; view.y = chh / 2; draw(); await idle(1500); draw(); await frame(); await idle(300);
    const r = cv.getBoundingClientRect();
    const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y }));
    const sum = ts => ({ worst: +Math.max(...ts).toFixed(1), mean: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(1) });
    const dragOf = async (id, tag) => {
      const l = layerById(id), b = quadBounds(l), x0 = view.x + (b[0] + 0.3) * view.z, y0 = view.y + (b[1] + b[3]) / 2 * view.z;
      ev('pointerdown', x0, y0); await frame();
      const m0 = fxStats.misses, ts = [];
      for (let i = 1; i <= 24; i++) { const t0 = performance.now(); ev('pointermove', x0 + i * 6, y0 + (i % 5)); await frame(); ts.push(performance.now() - t0); }
      const s = sum(ts); out[tag + 'Worst'] = s.worst; out[tag + 'Mean'] = s.mean; out[tag + 'Misses'] = fxStats.misses - m0;
      out[tag + 'Took'] = String(!!(drag && drag.id === id));
      const t0 = performance.now(); ev('pointerup', x0 + 144, y0); await frame(); out[tag + 'Release'] = ms(t0);
      await idle(400); draw();
      const hash = () => { const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) >>> 0; return h; };
      const settled = hash(); FX_CACHE.clear(); FX_CHAIN.clear(); fxCachePx = 0; draw(); out[tag + 'ExactAfter'] = String(settled === hash());      // (what shows after the pen lifts is the exact result)
    };
    await dragOf('Lh1', 'volumeArray'); await dragOf('Lh2', 'styleArray'); await dragOf('Lh3', 'plain');
    // a drawing layer of 30 pen strokes with an outer glow and an Array of 6 (the Move tool shifts its strokes by whole units)
    const ink0 = newInkLayer('ink'); ink0.fx = { element: [], layer: [{ type: 'outerGlow', on: true }], stack: [{ type: 'array', on: true, v: { count: 6 } }] };
    for (let i = 0; i < 30; i++) ink0.strokes.push({ w: 0.5, pts: [-30 + i * 0.4, 14, -29 + i * 0.4, 16, -30 + i * 0.4, 18] });
    proj.design.layers.push(JSON.parse(JSON.stringify({ ...ink0, cells: [...(ink0.cells || [])] }))); proj.design.active = ink0.id;
    await T.openProject(JSON.stringify(proj)); await idle(300); T.setTool('move');
    const ink = layerById(ink0.id); T.selectLayer(ink.id); designSel = null; draw(); await idle(1500); draw(); await frame();
    { const [x0, y0] = emptyAt(ink);
      ev('pointerdown', x0, y0); await frame();
      const m0 = fxStats.misses, ts = [];
      for (let i = 1; i <= 24; i++) { const t0 = performance.now(); ev('pointermove', x0 + i * 6, y0); await frame(); ts.push(performance.now() - t0); }
      const s = sum(ts); out.inkWorst = s.worst; out.inkMean = s.mean; out.inkMisses = fxStats.misses - m0; out.inkTook = String(!!(drag && drag.k === 'move'));
      const before = ink.strokes[0].pts[0], off = drag && drag.off ? drag.off[0] : NaN;
      ev('pointerup', x0 + 144, y0); await frame();
      out.inkShifted = String(layerById(ink.id).strokes[0].pts[0] === before + off && off > 0) + ' by ' + off;      // (the strokes moved once, by what the drag showed)
      undo(); out.inkUndoBack = String(layerById(ink.id).strokes[0].pts[0] === before); }
    return out;`,
  // a real project (--project <file.typegen.json>): every visible layer dragged in turn with the Move tool, 24 moves each,
  // fitted to the window. Per layer: each move's time to its painted frame (worst / mean) and Layer Style misses.
  moveproj: `
    const out = {};
    await T.openProject(\${PROJECT}); await idle(500);
    setMode('design'); T.setTool('move');
    if (typeof fitView === 'function') fitView(); draw(); await idle(2500); draw(); await frame(); await idle(500);
    const r = cv.getBoundingClientRect();
    const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + x, clientY: r.top + y }));
    let t0 = performance.now(); draw(); out.paint = ms(t0);
    for (const l of font.design.layers.slice()) {
      if (!l.visible || l.locked) continue;
      const b = isBox(l) ? quadBounds(l) : l.kind === 'ink' ? inkBounds(l) : null;
      if (!b) continue;
      if (l.kind === 'ink') { T.selectLayer(l.id); designSel = null; } else T.selectLayer(l.id);
      draw(); await idle(600); draw(); await frame();
      const [x0, y0] = l.kind === 'ink' ? emptyAt(l) : [view.x + (b[0] + b[2]) / 2 * view.z, view.y + (b[1] + b[3]) / 2 * view.z];
      ev('pointerdown', x0, y0); await frame();
      const m0 = fxStats.misses, ts = [], tag = font.design.layers.indexOf(l) + ':' + l.kind + ':' + l.name.split(' ').join('_').slice(0, 16);
      for (let i = 1; i <= 24; i++) { const t1 = performance.now(); ev('pointermove', x0 + i * 4, y0 + i * 2); await frame(); ts.push(performance.now() - t1); }
      out[tag] = 'worst ' + Math.max(...ts).toFixed(0) + ' mean ' + (ts.reduce((a, c) => a + c, 0) / ts.length).toFixed(0) + ' misses ' + (fxStats.misses - m0) + ' took ' + (drag ? drag.k : 'none');
      const reused = l.kind === 'ink' && drag && drag.k === 'move';
      t0 = performance.now(); ev('pointerup', x0 + 96, y0 + 48); await frame(); out[tag] += ' release ' + ms(t0);
      if (reused) {      // (the contours kept after the release, shifted or traced, against a full trace from nothing)
        const L = layerById(l.id), kept = layerPath(L).cs, fresh = buildContours(L, { quick: false });
        out[tag] += ' shifted ' + (typeof inkShiftCs === 'function' && inkSameCs(kept, fresh)) + (inkSameCs(kept, fresh) ? '' : ' MISMATCH');
      }
      undo(); await idle(800);
    }
    return out;`,
  // a drawing layer moved whole keeps its traced contours, shifted, only when its brushes draw the same wherever they are
  // (inkShifted, app-design.js): every Cyber sigil style and variation, and the plain pen, each as four strokes moved
  // by (3, 0) and (0, 1); whenever the shift is taken it must equal a trace from nothing. -> per style: shift / trace
  inkshift: `
    const out = {}, bad = [];
    setMode('design');
    const sets = [['pen', null, '']];
    for (const [k, vs] of Object.entries(BR.SIGIL_STYLES)) for (const v of vs) sets.push(['cybersigil', k + '|' + v, k + '|' + v + '|1']);
    for (const [brush, name, sty] of sets) {
      const strokes = [];
      for (let i = 0; i < 4; i++) { const st = { w: 0.9, s: 1, seed: 100 + i, pts: [i * 2.3, 0.4, i * 2.3 + 0.8, 3.1, i * 2.3 + 1.7, 5.2, i * 2.3 + 0.6, 7.4] }; if (brush !== 'pen') st.brush = brush; if (sty) st.sty = sty; strokes.push(st); }
      const g = { cells: new Set(), paths: [], strokes }, e = { cs: buildContours(g, { quick: false }) };
      const res = [];
      for (const [dx, dy] of [[3, 0], [0, 1]]) {
        const m = inkShifted(g, e, dx, dy);
        if (!m) { res.push('trace'); continue; }
        const g2 = { cells: new Set(), paths: [], strokes: strokes.map(st => ({ ...st, pts: st.pts.map((v, i) => v + (i % 2 ? dy : dx)) })) };
        const ok = inkSameCs(m.cs, buildContours(g2, { quick: false }));
        res.push(ok ? 'shift' : 'WRONG');
        if (!ok) bad.push((name || brush) + ' ' + dx + ',' + dy);
      }
      out[name || brush] = res.join('/');
    }
    out.wrong = bad.length ? bad.join('; ') : 'none';
    return out;`,
  // the picture jobs (Switcher previews, hold-B brush pictures) worked out from nothing kept, nobody touching anything:
  // how long the page was held at a stretch while they ran. In the second session they are all kept: nothing to do.
  warm: `
    const out = {}, long = [], t0 = performance.now();
    try { new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.startTime >= t0) long.push(e.duration); })).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not supported */ }
    let gap = 0, last = performance.now(), on = true;
    const tick = () => { const n = performance.now(); if (n - last > gap) gap = n - last; last = n; if (on) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await idle(1500);
    while ((warmOn || warmQ.length) && performance.now() - t0 < 120000) await idle(100);
    out.warmUpTook = ms(t0);
    await idle(1600); on = false;                               // (and what was made is written to the cache: within a second)
    long.sort((a, b) => b - a);
    out.longestTask = Math.round(long[0] || 0); out.longTasks = long.length + ' (' + long.slice(0, 8).map(Math.round).join(', ') + ')'; out.widestFrameGap = Math.round(gap);
    out.pictures = typeof pvwInfo === 'function' ? JSON.stringify(pvwInfo()) : 'page only';
    out.kept = Object.keys(pvStore).length; out.pageMsPerJob = Object.entries(pvCost).map(([k, v]) => k.replace('thumb:brush:', 'b:').replace('sigil:cybersigil:', 's:') + ' ' + v).join(', ');
    return out;`,
  // the same warm-up with a hand on the Switcher: four times over, the hand rests 2.3 s (a slow job starts after 2 s of
  // stillness), then Tab goes down, the wheel turns eight steps 100 ms apart and Tab comes up. Each of those is due at
  // a set time; how long after that time it is on screen is its lateness (a step that waits behind a job is late by it).
  warmswitch: `
    const out = {}, late = [], rounds = [];
    T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); T.refresh();
    let due = performance.now();
    const at = async (wait, fn) => { due += wait; const w = due - performance.now(); await idle(Math.max(0, w)); fn(); await frame(); const l = performance.now() - due; late.push(l); return l; };
    for (let r = 0; r < 4; r++) {
      let worst = await at(2300, () => key('keydown', 'Tab'));
      for (let i = 0; i < 8; i++) worst = Math.max(worst, await at(100, () => wheel(i < 4 ? 100 : -100)));
      worst = Math.max(worst, await at(100, () => key('keyup', 'Tab')));
      rounds.push(Math.round(worst));
      due = performance.now();
    }
    late.sort((a, b) => b - a);
    out.latestStep = Math.round(late[0]); out.worstPerRound = rounds.join(' / '); out.stepsOver50 = late.filter(v => v > 50).length + ' of ' + late.length; out.medianStep = Math.round(late[late.length >> 1]);
    out.pictures = typeof pvwInfo === 'function' ? JSON.stringify(pvwInfo()) : 'page only';
    return out;`,
  nodeopen: `
    out0 = { nib: T.ui.nib, tool: T.tool }; await idle(${'${WAIT}'} + 50);
    const out = out0;
    for (let i = 0; i < 4; i++) { const r = await timed(() => T.togglePanel('brush', true)); out['open' + i] = r.sync + '/' + r.paint; T.togglePanel('brush', false); await frame(); await idle(40); }
    return out;`,
  jobs: `
    const out = {}; await idle(50); const c = document.createElement('canvas'); c.width = 300; c.height = 168;
    for (const e of brushEntries()) { const t0 = performance.now(); try { brushThumb(c, e); } catch (x) {} out['thumb:' + e.key] = ms(t0); }
    const b = font.brushes.find(x => x.id === 'cybersigil');
    for (const [id] of SIGIL_STYLE_LIST) { const t0 = performance.now(); sigilPreviewD(b, id, ''); out['preview:' + id] = ms(t0); }
    return out;`,
  // drawing: on each brush, a letter with 8 strokes already in it, then a ninth drawn as a pen would (one move per
  // screen frame): how long each move takes to reach the screen (median / worst), and letting go (the finished stroke)
  stroke: `
    const out = {};
    T.setMode('font'); T.setTool('brush');
    const r = cv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, s = Math.min(r.width, r.height) / 5;
    const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'pen', pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1, button: 0, clientX: x, clientY: y }));
    const path = (k, n) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push([cx + s * (Math.cos(k * 1.3) * (t * 2 - 1) + Math.sin(t * 3 + k) * 0.25), cy + s * (Math.sin(k * 1.3) * (t * 2 - 1) * 0.8 + (k % 3 - 1) * 0.5)]); } return pts; };
    const stroke = async (k, timeIt) => {
      const pts = path(k, 40), t = [];
      ev('pointerdown', pts[0][0], pts[0][1]); await frame();
      for (let i = 1; i < pts.length; i++) { const t0 = performance.now(); ev('pointermove', pts[i][0], pts[i][1]); await frame(); t.push(performance.now() - t0); }
      const t0 = performance.now(); ev('pointerup', pts[pts.length - 1][0], pts[pts.length - 1][1]); await frame(); const up = performance.now() - t0;
      return { t, up };
    };
    const only = (/[?&]nibs=([a-z,]+)/.exec(location.search) || [])[1];      // (--query ?nibs=cybersigil,ribcage: those brushes only)
    for (const nib of ['ink', 'brush:cybersigil', 'brush:ironwork', 'brush:wingblade', 'brush:ribcage'].filter(n => !only || only.split(',').includes(n.replace('brush:', '')))) {
      if (nib !== 'ink' && !font.brushes.some(b => 'brush:' + b.id === nib)) continue;
      const g = font.glyphs[curCp]; if (g) { g.strokes = []; g.cells = new Set(); } T.ui.nib = nib; T.setTool('brush'); T.refresh && T.refresh();
      for (let k = 0; k < 8; k++) await stroke(k, false);
      const { t, up } = await stroke(8, true); t.sort((a, b) => a - b);
      out[nib.replace('brush:', '')] = Math.round(t[t.length >> 1]) + ' / ' + Math.round(t[t.length - 1]) + ' / up ' + Math.round(up);
    }
    return out;`,
  // panning a working design: 24 layers (Cyber sigil ink with Layer Styles and a modifier stack, text with styles, a big
  // photo), dragged with the Hand as a hand would (one move per screen frame), fitted to the screen and zoomed in:
  // each move's time to the screen (median / worst)
  pan: `
    const out = {};
    const F = TGLayerFx, glow = () => ({ ...F.make('outerGlow'), size: 0.4, spread: 0.2 }), ish = () => ({ ...F.make('innerShadow'), size: 0.2 }), ds = () => ({ ...F.make('dropShadow'), size: 0.5, distance: 0.3 }), stk = () => ({ ...F.make('stroke'), size: 0.15 });
    const layers = [];
    for (let i = 0; i < 12; i++) {
      const x = (i % 4) * 14 - 21, y = Math.floor(i / 4) * 12 - 12;
      layers.push({ id: 'L' + i, kind: 'ink', name: 'Ink ' + i, visible: true, locked: false, opacity: 1, cells: [], paths: [],
        strokes: [{ w: 1.2, brush: 'cybersigil', seed: i + 1, pts: [x - 4, y - 3, x - 1, y + 2, x + 2, y - 2, x + 4, y + 3] }, { w: 1, brush: 'cybersigil', seed: i + 7, pts: [x - 3, y + 3, x + 3, y - 3] }],
        fx: { element: [ish()], layer: [glow(), ds()], stack: i % 3 ? [] : [{ type: 'stroke', on: true, a: stk() }] } });
      layers.push({ id: 'T' + i, kind: 'text', name: 'Text ' + i, visible: true, locked: false, opacity: 1, text: 'Type ' + i, family: 'Inter, system-ui, sans-serif', size: 2, weight: 800, x: x - 4, y: y + 5, fx: { element: [], layer: [ds()] } });
    }
    await T.openProject(JSON.stringify({ app: 'typegen', version: 1, name: 'pan', brushes: T.font.brushes, brushVersion: 40, mode: 'design', glyphs: {}, design: { active: 'L0', bg: '#ffffff', layers } }));
    try {      // a photo-sized picture under it all
      const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const g = c.getContext('2d');
      for (let i = 0; i < 400; i++) { g.fillStyle = 'hsl(' + (i * 37 % 360) + ',60%,' + (30 + i % 50) + '%)'; g.fillRect((i * 97) % 2400, (i * 53) % 1600, 180, 120); }
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
      await T.addMediaFiles([new File([blob], 'photo.jpg', { type: 'image/jpeg' })]);
    } catch (e) { out.photo = 'not added: ' + e.message; }
    await idle(1500); await frame();
    T.setTool('hand');
    const r = cv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const ev = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', buttons: type === 'pointerup' ? 0 : 1, button: 0, clientX: x, clientY: y }));
    const pan = async () => {
      const t = []; ev('pointerdown', cx, cy); await frame();
      for (let i = 1; i <= 60; i++) { const t0 = performance.now(); ev('pointermove', cx + Math.sin(i / 10) * 200, cy + Math.cos(i / 13) * 120); await frame(); t.push(performance.now() - t0); }
      ev('pointerup', cx, cy); await frame();
      t.sort((a, b) => a - b); return Math.round(t[t.length >> 1]) + ' / ' + Math.round(t[t.length - 1]);
    };
    T.zoomFit ? T.zoomFit() : (typeof zoomToFit === 'function' && zoomToFit()); await frame(); await idle(500);
    out.fitted = await pan(); out.fitted2 = await pan();
    view.z *= 3; draw(); await idle(500);
    out.zoomedIn = await pan(); out.zoomedIn2 = await pan();
    return out;`,
  // startup, and the first / second opening of every panel, card and mode (each timed to the next painted frame)
  ui: `
    const out = {};
    const nav = performance.getEntriesByType('navigation')[0];
    out.bootDomReady = +nav.domContentLoadedEventEnd.toFixed(0); out.bootLoaded = +nav.loadEventEnd.toFixed(0);
    const long = [];
    try { new PerformanceObserver(l => l.getEntries().forEach(e => long.push(e))).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not supported */ }
    await idle(${'${WAIT}'} + 50);
    out.longTasksSoFar = long.length + ' (' + long.map(e => Math.round(e.duration)).sort((a, b) => b - a).slice(0, 6).join(', ') + ')';
    const both = async (name, open, close) => {
      const a = await timed(open); await idle(30); if (close) { close(); await frame(); }
      const b = await timed(open); await idle(30); if (close) { close(); await frame(); }
      out[name] = a.paint + ' / ' + b.paint;
    };
    await both('nodeEditor', () => T.togglePanel('brush', true), () => T.togglePanel('brush', false));
    await both('prefs', () => T.openPrefs(), () => document.getElementById('prefsDlg').close());
    await both('brushPicker', () => brushHudOpen(false), () => brushHudClose());
    await both('seedLibrary', () => SeedLib.open(), () => SeedLib.close());
    await both('menuFile', () => T.openMenu('file'), () => T.closeMenu());
    await both('glyphPanel', () => T.togglePanel('glyphs', true), () => T.togglePanel('glyphs', false));
    await both('stylePanel', () => T.togglePanel('style', true), () => T.togglePanel('style', false));
    await both('help', () => toggleHelp(true), () => toggleHelp(false));
    await both('selectGlyph', () => T.selectGlyph(66), () => T.selectGlyph(65));
    await both('toolBrush', () => T.setTool('brush'), () => T.setTool('pen'));
    await both('lettering', () => T.setMode('lettering'), () => T.setMode('font'));
    return out;`,
  // hold Tab with the Cyber sigil brush: first open (cold) and later opens, scroll steps, Shift+Tab
  switcher: `
    const out = {};
    T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); T.refresh();
    await idle(${'${WAIT}'});
    let r = await timed(() => key('keydown', 'Tab')); out.openFirst = r.paint; out.openFirstSync = r.sync;
    const steps = [];
    for (let i = 0; i < 4; i++) steps.push((await timed(() => wheel(100))).paint);
    out.stepFirstPass = Math.max(...steps); out.steps = steps.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab')); out.openAgain = r.paint;
    const steps2 = [];
    for (let i = 0; i < 4; i++) steps2.push((await timed(() => wheel(-100))).paint);
    out.stepAgain = Math.max(...steps2); out.steps2 = steps2.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab', { shiftKey: true })); out.openVariant = r.paint;
    key('keyup', 'Tab', { shiftKey: true }); await frame();
    await idle(3000);
    try { out.storedPreviews = String(Object.keys(JSON.parse(localStorage.getItem('typegen.previews.v1') || '{}')).length); } catch (e) { out.storedPreviews = 'err'; }
    out.lockPending = String(Locks.pending());
    return out;`,
};

function edge(url, port, keep) {
  const prof = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-'));
  const p = cp.spawn(EDGE, ['--headless=new', '--edge-skip-compat-layer-relaunch', ...(GPU ? [] : ['--disable-gpu']), '--no-first-run', '--allow-file-access-from-files', '--window-size=1400,900',
    '--remote-debugging-port=' + port, '--user-data-dir=' + prof, url], { stdio: 'ignore' });
  require('./live.js').guard(p);
  return { p, prof };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function target(port) {
  for (let i = 0; i < 100; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const t = l.find(x => x.type === 'page'); if (t) return t; } catch (e) { /* not up yet */ }
    await sleep(150);
  }
  throw new Error('Edge did not come up');
}
function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map();
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } };
  const send = (method, params) => new Promise(res => { const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return new Promise(res => { ws.onopen = () => res({ send, close: () => ws.close() }); });
}
async function evalIn(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (!r.result) throw new Error('DevTools: ' + JSON.stringify(r.error || r).slice(0, 300));
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
  return r.result.result.value;
}

async function runScenario(name, waitMs, keep) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const url = 'file:///' + path.join(ROOT, 'index.html').split(path.sep).join('/') + QUERY;
  // Edge starts on a blank page, so the watcher's endpoint can be blocked before the app loads: a test page in a fresh
  // profile locks every brush to the current engine, and must never post that lock table to engines/locks.json
  const { p, prof } = edge('about:blank', port, keep);
  try {
    const t = await target(port), c = await cdp(t.webSocketDebuggerUrl);
    await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
    await c.send('Page.enable'); await c.send('Page.navigate', { url });
    for (let i = 0; i < 200; i++) { try { if (await evalIn(c, '!!window.typegen')) break; } catch (e) { /* still loading */ } await sleep(50); }
    await evalIn(c, `new Promise(r => { const go = () => window.typegen ? setTimeout(r, 300) : setTimeout(go, 50); go(); })`);
    const body = SCENARIOS[name].replace('${WAIT}', String(waitMs)).replace('${PROJECT}', () => PROJECT_JSON);
    if (PROFILE) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start'); }
    const res = await evalIn(c, `(async () => { ${PRELUDE} ${body} })()`);
    if (PROFILE) { const { profile } = (await c.send('Profiler.stop')).result; res.profileTop = topSelf(profile); }
    c.close();
    // close Edge properly, so what the page wrote to localStorage reaches the profile (a kill can lose it)
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), bc = await cdp(v.webSocketDebuggerUrl); bc.send('Browser.close'); await new Promise(r => { p.once('exit', r); setTimeout(r, 5000); }); } catch (e) { /* killed below */ }
    return res;
  } finally {
    p.kill();
    await sleep(300);
    if (!keep) try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
}

(async () => {
  const names = PICK.length ? PICK : Object.keys(SCENARIOS);
  for (const n of names) {
    if (!SCENARIOS[n]) { console.error('no scenario ' + n + ' (have: ' + Object.keys(SCENARIOS).join(', ') + ')'); process.exit(2); }
    // a first session straight after load (nothing warmed), one after 3 s of idle time, and a second session on the
    // first one's browser profile (what the app kept in localStorage is there), straight after load
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-keep-'));
    const runs = [['first session, right after load', 0, prof], ['first session, after 3 s idle', 3000, null], ['second session, right after load', 0, prof]];
    for (const [label, w, keep] of runs) {
      const r = await runScenario(n, w, keep);
      console.log(`${n} (${label}): ` + Object.entries(r).map(([k, v]) => `${k} ${v}${typeof v === 'number' ? 'ms' : ''}`).join(', '));
    }
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
})().catch(e => { console.error(e.message); process.exit(1); });
