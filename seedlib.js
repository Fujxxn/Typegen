/* ============================================================
   Seed library
   Every design saved from a reference, by brush and style, as thumbnails. The list is the engine's own seed registry
   (BR.SEED_LIBS in brushes.js), so a library registered there shows up here without any change to this file; so does
   one registered only by an engine a brush is locked to (a fork's own SEED_LIBS rows, e.g. Ribbed's anatomy).
     - a library drawn 'sample' draws its own cards (lib.sample), e.g. Ribbed's pairs and families on a short stroke
     - seeds chopped or traced out of the pictures are drawn as they were saved
     - structures rebuilt as recipes (Bramble, Spire, Marble) and Wing blade's pieces are drawn by the brush itself,
       on a sample stroke, and the piece is cut out of that drawing
   Each card says whether a drawing has dealt it since the page opened (blue dot), whether you pick it by hand, or
   whether it is switched off. Open from the main menu (Seed library…). Esc or the cross closes it.
   ============================================================ */
(() => {
  'use strict';
  const BR = () => window.typegen && window.typegen.BR;

  // ----- seeds as saved: outlines [[x, y], ...] (y up) and guide lines -----
  const shapeOf = (kind, s) => {
    const out = { fills: [], lines: [], evenodd: false };
    if (kind === 'poly') out.fills.push(s.pts || s);
    else if (kind === 'multi') for (const q of s) out.fills.push(q);
    else if (kind === 'edge') { out.fills.push(s); out.lines.push([[-1.4, 0], [1.4, 0]]); }
    else if (kind === 'thread') {
      const n = s.length, top = s.map((w, i) => [i / (n - 1) * 6, w / 2]), bot = s.map((w, i) => [i / (n - 1) * 6, -w / 2]).reverse();
      out.fills.push(top.concat(bot));
    } else if (kind === 'profile') {          // a spike's width, root (left) to tip; as long as it was traced, in foot widths
      const w = s.w, n = w.length, L = Math.max(1.2, s.len || 4) * 1.6;
      out.fills.push(w.map((v, j) => [j / (n - 1) * L, v / 2]).concat(w.map((v, j) => [j / (n - 1) * L, -v / 2]).reverse()));
      out.lines.push([[0, -0.8], [0, 0.8]]);
    } else if (kind === 'end') {
      const n = s.length, top = s.map(([L], j) => [j * 0.1, L]), bot = s.map(([, Rr], j) => [j * 0.1, -Rr]), x2 = (n - 1) * 0.1 + 0.6;
      out.fills.push(top.concat([[x2, 0.5], [x2, -0.5]], bot.reverse()));
    } else if (kind === 'claw') {
      const P = s.pts, W = s.w, k = 1 / (s.len || 1), L = [], Rr = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = (W[i] || 0) * k / 2;
        L.push([P[i][0] - dy / l * h, P[i][1] + dx / l * h]); Rr.push([P[i][0] + dy / l * h, P[i][1] - dx / l * h]);
      }
      out.fills.push(L.concat(Rr.reverse()));
    } else if (kind === 'mass') {
      out.evenodd = true;
      for (const lp of s.loops || []) { const q = []; for (let i = 0; i + 1 < lp.p.length; i += 2) q.push([lp.p[i], lp.p[i + 1]]); out.fills.push(q); }
    }
    return out;
  };

  // ----- drawing -----
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const setup = cv => {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 96, H = cv.clientHeight || 80;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    return { c, W, H };
  };
  // fit box [x0, y0, x1, y1] into the canvas; flip: y up (seeds) or down (page)
  const frame = (W, H, b, pad, up) => {
    const k = Math.min((W - pad * 2) / Math.max(1e-6, b[2] - b[0]), (H - pad * 2) / Math.max(1e-6, b[3] - b[1]));
    const ox = W / 2 - (b[0] + b[2]) / 2 * k, oy = up ? H / 2 + (b[1] + b[3]) / 2 * k : H / 2 - (b[1] + b[3]) / 2 * k;
    return { k, X: x => ox + x * k, Y: up ? y => oy - y * k : y => oy + y * k };
  };
  function paintSeed(cv, kind, s, pad = 8) {
    const { c, W, H } = setup(cv), g = shapeOf(kind, s);
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of g.fills.concat(g.lines)) for (const [x, y] of q) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    if (!(b[2] >= b[0])) return;
    const { X, Y } = frame(W, H, b, pad, true);
    c.strokeStyle = css('--muted') || '#888'; c.setLineDash([3, 3]); c.lineWidth = 1;
    for (const q of g.lines) { c.beginPath(); q.forEach(([x, y], i) => i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))); c.stroke(); }
    c.setLineDash([]); c.beginPath();
    for (const q of g.fills) { q.forEach(([x, y], i) => i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))); c.closePath(); }
    c.fillStyle = css('--text') || '#fff'; c.fill(g.evenodd ? 'evenodd' : 'nonzero');
  }
  // engine contours: [['M', x, y], ['L', x, y], ['Q', cx, cy, x, y], ['C', ...], ...]
  const trace = (c, contours, X, Y) => {
    for (const ct of contours) for (const sg of ct) {
      if (!Array.isArray(sg)) continue;
      const t = sg[0];
      if (t === 'M') c.moveTo(X(sg[1]), Y(sg[2])); else if (t === 'L') c.lineTo(X(sg[1]), Y(sg[2]));
      else if (t === 'Q') c.quadraticCurveTo(X(sg[1]), Y(sg[2]), X(sg[3]), Y(sg[4]));
      else if (t === 'C') c.bezierCurveTo(X(sg[1]), Y(sg[2]), X(sg[3]), Y(sg[4]), X(sg[5]), Y(sg[6]));
      else if (t === 'Z') c.closePath();
    }
  };
  const boxOf = contours => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const ct of contours) for (const sg of ct) if (Array.isArray(sg)) for (let i = 1; i + 1 < sg.length; i += 2) { b[0] = Math.min(b[0], sg[i]); b[1] = Math.min(b[1], sg[i + 1]); b[2] = Math.max(b[2], sg[i]); b[3] = Math.max(b[3], sg[i + 1]); }
    return b;
  };
  // a crop of a drawing: `main` in ink, `ctx` (the stroke around it) faint, window `b` (page coords, y down)
  function paintCrop(cv, crop, pad = 6) {
    const { c, W, H } = setup(cv);
    if (!crop) { c.fillStyle = css('--muted') || '#888'; c.font = '10px sans-serif'; c.textAlign = 'center'; c.fillText(crop === undefined ? 'drawing…' : 'not found on a sample', W / 2, H / 2); return; }
    const { X, Y } = frame(W, H, crop.box, pad, false);
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    if (crop.ctx && crop.ctx.length) { c.beginPath(); trace(c, crop.ctx, X, Y); c.globalAlpha = 0.28; c.fillStyle = css('--text') || '#fff'; c.fill('nonzero'); c.globalAlpha = 1; }
    c.beginPath(); trace(c, crop.main, X, Y); c.fillStyle = css('--text') || '#fff'; c.fill(crop.evenodd ? 'evenodd' : 'nonzero');
    if (crop.ring) { c.strokeStyle = css('--accent') || '#0d99ff'; c.lineWidth = 1.2; c.beginPath(); c.arc(X(crop.ring[0]), Y(crop.ring[1]), crop.ring[2] * (W / (crop.box[2] - crop.box[0])), 0, 6.283); c.stroke(); }
    c.restore();
  }

  // the reference pictures, loaded once
  const refImgs = new Map();
  const refImage = (src, done) => {
    let r = refImgs.get(src);
    if (!r) { r = { img: new Image(), wait: [] }; refImgs.set(src, r); r.img.onload = () => { r.ok = true; r.wait.forEach(f => f(r.img)); r.wait = []; }; r.img.src = src; }
    if (r.ok) done(r.img); else r.wait.push(done);
  };

  // ----- samples drawn by the brushes themselves (computed once, kept) -----
  const sampleCache = new Map();
  const wave = (n, span, amp, y0 = 0) => Array.from({ length: n }, (_, i) => [1 + span * i / (n - 1), y0 + amp * Math.sin(i / (n - 1) * 3.1)]).flat();
  const polyC = poly => poly.map((q, i) => [i ? 'L' : 'M', q[0], q[1]]);
  // Bramble / Spire: try sample strokes until every structure has turned up; keep each one's pieces and the stem near them
  function motifSamples(sty, ids, done) {
    const key = 'motif:' + sty;
    if (sampleCache.has(key)) return done(sampleCache.get(key));
    const found = {}, b = BR(), span = sty === 'spire' ? 18 : 9, pts = wave(61, span, 0.4, -2);
    let seed = 1;
    const step = () => {
      const t = performance.now();
      b.seedQuiet(() => {
        while (seed < 500 && performance.now() - t < 30 && ids.some(id => !found[id])) {
          const st = { w: 0.3, pts, s: 1, seed: seed++, brush: 'cybersigil', sty: sty + '|auto|0.6' }, L = b.linkStrokes([st]), R = b.sigilRoles([st], L);
          let sh = null; try { sh = b.sigilShape(st, L[0], R[0]); } catch (e) { sh = null; }
          if (!sh) continue;
          for (const id of ids) {
            if (found[id]) continue;
            const p0 = sh.parts.find(q => q.motif === id && (q.root ? q.root[0] > 0.15 * span && q.root[0] < 0.9 * span : q.poly[0][0] > 0.15 * span && q.poly[0][0] < 0.9 * span));
            if (!p0) continue;
            const at = p0.root || p0.poly[0], mine = sh.parts.filter(q => q.motif === id && Math.hypot((q.root || q.poly[0])[0] - at[0], (q.root || q.poly[0])[1] - at[1]) < 2.5);
            const main = mine.map(q => polyC(q.poly)), bx = boxOf(main), m = 0.25 * Math.max(bx[2] - bx[0], bx[3] - bx[1], 0.3);
            const box = [bx[0] - m, bx[1] - m, bx[2] + m, bx[3] + m];
            const ctx = sh.parts.filter(q => !mine.includes(q)).map(q => polyC(q.poly)).filter(ct => { const qb = boxOf([ct]); return qb[2] > box[0] && qb[0] < box[2] && qb[3] > box[1] && qb[1] < box[3]; });
            found[id] = { main, ctx, box };
          }
        }
      });
      if (seed < 500 && ids.some(id => !found[id])) setTimeout(step, 0); else { sampleCache.set(key, found); done(found); }
    };
    step();
  }
  // Marble: draw a few sample strokes and crop round the marks it leaves for each design
  function marbleSamples(done) {
    if (sampleCache.has('marble')) return done(sampleCache.get('marble'));
    const b = BR(), found = {};
    let n = 0;
    const step = () => {
      const pts = wave(41, 8, 0.6), out = b.seedQuiet(() => b.marbleInk([{ pts, w: 0.32 + 0.06 * n, seed: 5 + n * 7 }], { quick: false }));
      for (const mk of out.marks || []) {
        const [tag, x, y, r] = mk, key = String(tag).includes(':') ? String(tag) : 'strand:' + tag;
        if (found[key]) continue;
        const R = String(tag).startsWith('cell:') ? Math.max(0.12, (r || 0.08) * 1.6) : String(tag).startsWith('hole:') ? 0.09 : 0.16;
        const box = [x - R, y - R, x + R, y + R], main = out.filter(ct => { const qb = boxOf([ct]); return qb[2] > box[0] && qb[0] < box[2] && qb[3] > box[1] && qb[1] < box[3]; });
        found[key] = { main, box, ring: String(tag).startsWith('hole:') ? [x, y, 0.04] : null };
      }
      if (++n < 3) setTimeout(step, 0); else { sampleCache.set('marble', found); done(found); }
    };
    setTimeout(step, 0);
  }
  // Wing blade: one stroke per piece / option, drawn by the brush
  function wingSample(lib, item) {
    const key = 'wing:' + lib.id + ':' + item.id;
    if (sampleCache.has(key)) return sampleCache.get(key);
    const b = BR(), wb = window.typegen.font.brushes.find(x => b.wingNode(x));
    let crop = null;
    if (wb) {
      const piece = lib.piece === null || lib.piece === undefined ? item.id : lib.piece, p = { ...b.paramsOf(b.wingNode(wb)) };
      if (lib.param) p[lib.param] = item.id;
      const pts = piece === 'joint' ? [4, 3, 5.2, 2.2] : piece === 'shard' ? [2, 4, 4.5, 1.5] : piece === 'plate' ? [1.5, 3, 7, 3] : [1, 4.2, 3, 3.2, 5, 2.5, 7.5, 2];
      const st = { w: piece === 'panel' ? 1.1 : 0.8, pts, s: 1, seed: 3, brush: wb.id, sty: b.wingStyleOf(p, piece) };
      if (piece) st.kind = piece;
      try { const r = b.seedQuiet(() => b.evalBrush(wb, st, [false, false], [0, 0])); const bx = boxOf(r.contours); if (r.contours.length) crop = { main: r.contours, box: bx }; } catch (e) { crop = null; }
    }
    sampleCache.set(key, crop);
    return crop;
  }

  // ----- the panel -----
  const STYLE = `
  .seedlib { position: fixed; inset: 40px; z-index: 900; display: flex; flex-direction: column; background: var(--panel); border: 1px solid var(--border);
    border-radius: 12px; box-shadow: var(--shadow); color: var(--text); overflow: hidden; }
  .seedlib-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--border); flex-wrap: wrap; }
  .seedlib-head h2 { margin: 0; font-size: 13px; font-weight: 600; }
  .seedlib-head .sum { color: var(--muted); }
  .seedlib-head .grow { flex: 1; }
  .seedlib-head label { display: flex; align-items: center; gap: 5px; color: var(--muted); cursor: pointer; }
  .seedlib-body { display: flex; flex: 1; min-height: 0; position: relative; }
  .seedlib-head .search { flex: 0 1 240px; min-width: 120px; height: 24px; background: var(--field); border: 1px solid var(--line-2); border-radius: 5px; padding: 0 8px; }
  .seedlib:focus { outline: none; }
  .seedlib-head .search:focus { border-color: var(--accent); outline: none; }
  .seedlib-head .brushpick { display: none; background: var(--canvas); border: 1px solid var(--border); border-radius: var(--radius); padding: 4px 6px; }
  .seedlib-nav { width: 220px; flex: none; overflow: auto; padding: 8px; border-right: 1px solid var(--border); }
  .seedlib-nav .cap { color: var(--muted); padding: 2px 6px 6px; font-size: var(--fs-small); font-weight: 600; }
  .seedlib-nav .b { display: block; width: 100%; text-align: left; padding: 7px 8px; margin-bottom: 2px; }
  .seedlib-nav .b.on { background: var(--panel-2); }
  .seedlib-nav .b .nm { display: flex; justify-content: space-between; font-weight: 600; }
  .seedlib-nav .b .nm .hits { color: var(--accent); font-weight: 400; }
  .seedlib-nav .b .meta { color: var(--muted); font-size: 10px; margin-top: 1px; }
  .seedlib-nav .b .bar { height: 3px; border-radius: 2px; background: var(--border); margin-top: 5px; overflow: hidden; }
  .seedlib-nav .b .bar i { display: block; height: 100%; background: var(--accent); }
  .seedlib-nav .libs { margin: 0 0 8px 8px; padding-left: 6px; border-left: 1px solid var(--border); }
  .seedlib-nav .libs .st { color: var(--muted); font-size: 10px; padding: 5px 6px 1px; }
  .seedlib-nav .libs button { display: flex; width: 100%; justify-content: space-between; text-align: left; padding: 3px 6px; }
  .seedlib-nav .libs button .n { color: var(--muted); font-variant-numeric: tabular-nums; }
  .seedlib-nav .none { color: var(--muted); padding: 6px; }
  .seedlib-main { flex: 1; overflow: auto; padding: 0 14px 24px; }
  .seedlib-top { position: sticky; top: 0; z-index: 1; background: var(--panel); padding: 10px 0 8px; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .seedlib-top h2 { margin: 0 8px 0 0; font-size: 14px; font-weight: 600; }
  .seedlib-top .slchip { border: 1px solid var(--border); border-radius: 999px; padding: 2px 10px; color: var(--muted); }
  .seedlib-top .slchip:hover { color: var(--text); border-color: var(--accent); }
  .seedlib-top .slchip .n { margin-left: 5px; }
  .seedlib-main h2.grp { margin: 18px 0 0; font-size: 14px; font-weight: 600; padding-bottom: 4px; border-bottom: 1px solid var(--border); }
  .seedlib-sec h3 { margin: 14px 0 2px; font-size: 12px; font-weight: 600; }
  .seedlib-sec h3 .st { color: var(--muted); font-weight: 400; }
  .seedlib-sec p { margin: 0 0 8px; color: var(--muted); }
  .seedlib-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
  .seedlib-grid.wide { grid-template-columns: 1fr; }
  .seedlib-card { position: relative; background: var(--canvas); border: 1px solid var(--border); border-radius: 6px; padding: 0; cursor: pointer; text-align: left; min-width: 0; }
  .seedlib-card:hover { border-color: var(--accent); background: var(--canvas); }
  .seedlib-card canvas { display: block; width: 100%; height: 80px; }
  .seedlib-grid.wide .seedlib-card canvas { height: 120px; }
  .seedlib-card .tag { display: flex; justify-content: space-between; gap: 4px; padding: 2px 6px 4px; color: var(--muted); font-size: 10px; }
  .seedlib-card .tag span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .seedlib-card .dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--border); align-self: center; }
  .seedlib-card.used .dot { background: var(--accent); }
  .seedlib-card.picked .dot { background: transparent; border: 1px solid var(--muted); }
  .seedlib-card.off { opacity: .45; }
  .seedlib-empty { color: var(--muted); padding: 6px 0 4px; }
  .seedlib-big { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--panel); z-index: 2; }
  .seedlib-big .stage { flex: 1; position: relative; min-height: 0; background: var(--canvas); }
  .seedlib-big .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .seedlib-big .info { padding: 8px 12px; border-top: 1px solid var(--border); color: var(--muted); display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
  .seedlib-big .info b { color: var(--text); font-weight: 600; }
  @media (max-width: 640px) { .seedlib { inset: 8px; } .seedlib-nav { display: none; } .seedlib-head .brushpick { display: block; } .seedlib-head .sum { display: none; } }`;

  let root = null, onlyUnused = false, observer = null;
  // What has been dealt: every engine keeps its own count, and a locked brush is drawn by its frozen engine or fork,
  // not by the live one - so the counts of the live engine and of every engine the font's locks point at are added up.
  // (Asking the live engine alone showed 0 dealt for every locked brush.)
  const used = () => {
    const out = {}, add = e => { if (!e || !e.seedUse) return; const u = e.seedUse(); for (const k in u) out[k] = [...new Set((out[k] || []).concat(u[k]))].sort((a, b) => a - b); };
    add(BR());
    try {
      const f = window.typegen && window.typegen.font, seen = new Set();
      if (f && f.locks && window.Locks && Locks.engineFor) for (const k in f.locks) {
        const l = f.locks[k], id = l && l.engine + '|' + l.data;
        if (!l || seen.has(id)) continue;
        seen.add(id); add(Locks.engineFor(l.engine, l.data));
      }
    } catch (e) { /* the live count stands */ }
    return out;
  };
  // The libraries: the live engine's, plus any that only an engine a brush is locked to has (a fork can register its
  // own, e.g. Ribbed's anatomy). Those are drawn and counted by that engine.
  const allLibs = () => {
    const libs = ((BR() && BR().SEED_LIBS) || []).slice(), ids = new Set(libs.map(l => l.id));
    try {
      const f = window.typegen && window.typegen.font, seen = new Set();
      if (f && f.locks && window.Locks && Locks.engineFor) for (const k in f.locks) {
        const l = f.locks[k], id = l && l.engine + '|' + l.data;
        if (!l || seen.has(id)) continue;
        seen.add(id);
        const e = Locks.engineFor(l.engine, l.data);
        for (const lib of (e && e.SEED_LIBS) || []) if (!ids.has(lib.id)) { ids.add(lib.id); libs.push({ ...lib, eng: e }); }
      }
    } catch (e) { /* the live list stands */ }
    return libs;
  };
  // 'sample' libraries draw their own cards: lib.sample(design, index) -> { main, box } (page coordinates, y down)
  function ownSample(lib, s, i) {
    const key = 'own:' + lib.id + ':' + i;
    if (sampleCache.has(key)) return sampleCache.get(key);
    let crop = null;
    try { const e = lib.eng || BR(); crop = e && e.seedQuiet ? e.seedQuiet(() => lib.sample(s, i)) : lib.sample(s, i); } catch (err) { crop = null; }
    sampleCache.set(key, crop);
    return crop;
  }
  const isSampled = lib => lib.draw === 'motif' || lib.draw === 'marble' || lib.draw === 'wing' || lib.draw === 'sample';
  const labelOf = (lib, s, i) => isSampled(lib) || lib.id === 'sigil.tapers' ? (s.name || s.id || 'plain') : '#' + i;
  const stateOf = (lib, s, i, U) => {
    if (lib.off && lib.off().includes(s.id)) return 'off';
    if (lib.use === 'dealt') return U[lib.deal] && U[lib.deal].includes(i) ? 'used' : 'not';
    return lib.use;       // whole | picked | unused
  };
  const STATE_TEXT = { used: 'dealt this session', not: 'not dealt yet this session', off: 'switched off (weight 0)', whole: 'used whole', picked: 'you pick it', unused: 'saved, no brush uses it yet' };

  // the cards of one library; sampled libraries draw when their section scrolls into view
  function fillSection(sec, lib, U, keep) {
    const grid = sec.querySelector('.seedlib-grid'), list = lib.get() || [], cards = [];
    list.forEach((s, i) => {
      const state = stateOf(lib, s, i, U);
      if (onlyUnused && state !== 'not') return;
      if (keep && !keep(s, i)) return;
      const b = document.createElement('button');
      b.className = 'seedlib-card' + (state === 'used' ? ' used' : '') + (state === 'off' || state === 'unused' ? ' off' : '') + (state === 'picked' ? ' picked' : '');
      b.title = `${lib.brush} › ${lib.style} › ${lib.title}: ${labelOf(lib, s, i)} - ${STATE_TEXT[state]}`;
      const cv = document.createElement('canvas'), tag = document.createElement('div');
      tag.className = 'tag'; tag.innerHTML = `<span></span><span class="dot"></span>`; tag.firstChild.textContent = labelOf(lib, s, i);
      b.append(cv, tag); grid.append(b);
      b.onclick = () => openBig(lib, s, i, state);
      cards.push({ cv, s, i });
    });
    if (!cards.length) { const e = document.createElement('div'); e.className = 'seedlib-empty'; e.textContent = list.length ? 'All dealt.' : 'Nothing saved.'; grid.append(e); }
    sec._draw = () => {
      if (sec._drawn) return; sec._drawn = true;
      if (lib.draw === 'motif') { cards.forEach(c => paintCrop(c.cv, undefined)); motifSamples(lib.sty, list.map(m => m.id), found => cards.forEach(c => paintCrop(c.cv, found[c.s.id] || null))); }
      else if (lib.draw === 'marble') {
        const pre = lib.id === 'marble.cells' ? 'cell:' : lib.id === 'marble.threads' ? 'thread:' : lib.id === 'marble.holes' ? 'hole:' : 'strand:';
        cards.forEach(c => paintCrop(c.cv, undefined));
        marbleSamples(found => cards.forEach(c => paintCrop(c.cv, found[c.s.id === 'drift' ? 'drift' : pre + c.s.id] || null)));
      } else if (lib.draw === 'wing') cards.forEach(c => paintCrop(c.cv, wingSample(lib, c.s)));
      else if (lib.draw === 'sample') {           // one card at a time, so the window stays live while they draw
        cards.forEach(c => paintCrop(c.cv, undefined));
        let k = 0; const step = () => { if (!root || k >= cards.length) return; const c = cards[k++]; paintCrop(c.cv, ownSample(lib, c.s, c.i)); setTimeout(step, 0); }; setTimeout(step, 0);
      }
      else { let k = 0; const step = () => { const end = Math.min(cards.length, k + 60); for (; k < end; k++) paintSeed(cards[k].cv, lib.draw, cards[k].s); if (k < cards.length) requestAnimationFrame(step); }; requestAnimationFrame(step); }
    };
    if (observer) observer.observe(sec);
  }

  // What is shown: one brush at a time - the sidebar is just the brushes, the chosen one opening into its styles and
  // libraries, and its styles are chips along the top - so the list stays short however many brushes there are.
  // Typing in the search shows every match across all brushes instead (brush, style, library or a design's name).
  const BRUSH_KEY = 'typegen.seedlib.brush';
  let curBrush = null, query = '';
  try { curBrush = localStorage.getItem(BRUSH_KEY); } catch (e) { /* storage unavailable */ }
  const pickBrush = name => { curBrush = name; query = ''; const s = root && root.querySelector('.search'); if (s) s.value = ''; try { localStorage.setItem(BRUSH_KEY, name); } catch (e) { /* storage unavailable */ } render(); };
  const libHit = (lib, q) => [lib.brush, lib.style, lib.title, lib.about].some(t => String(t).toLowerCase().includes(q));
  const designHits = (lib, q) => isSampled(lib) || lib.id === 'sigil.tapers' ? (lib.get() || []).filter((s, i) => labelOf(lib, s, i).toLowerCase().includes(q)).length : 0;

  function render() {
    const main = root.querySelector('.seedlib-main'), nav = root.querySelector('.seedlib-nav'), U = used(), libs = allLibs();
    const q = query.trim().toLowerCase();
    main.innerHTML = ''; nav.innerHTML = '';
    if (observer) observer.disconnect();
    observer = 'IntersectionObserver' in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && e.target._draw) e.target._draw(); }, { root: main, rootMargin: '300px' }) : null;
    // each brush: its libraries, designs, and how many of its dealt designs a drawing has used
    const names = [...new Set(libs.map(l => l.brush))];
    if (!names.includes(curBrush)) curBrush = names[0] || null;
    const stat = names.map(name => {
      const L = libs.filter(l => l.brush === name), n = L.reduce((t, l) => t + (l.get() || []).length, 0);
      const dealable = L.filter(l => l.use === 'dealt').reduce((t, l) => t + (l.get() || []).length, 0), dealt = L.filter(l => l.use === 'dealt').reduce((t, l) => t + (U[l.deal] || []).length, 0);
      const hits = q ? L.reduce((t, l) => t + (libHit(l, q) ? 1 : 0) + designHits(l, q), 0) : 0;
      return { name, L, n, dealable, dealt, hits };
    });
    // the sidebar: the brushes; the chosen one lists its styles and libraries
    const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = q ? 'Brushes with matches' : `Brushes · ${names.length}`; nav.append(cap);
    for (const b of stat) {
      if (q && !b.hits) continue;
      const row = document.createElement('button'); row.className = 'b' + (!q && b.name === curBrush ? ' on' : '');
      row.innerHTML = '<div class="nm"><span></span><span class="hits"></span></div><div class="meta"></div><div class="bar"><i></i></div>';
      row.querySelector('.nm span').textContent = b.name;
      if (q) row.querySelector('.hits').textContent = b.hits + (b.hits === 1 ? ' match' : ' matches');
      const nS = new Set(b.L.map(l => l.style)).size, pl = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
      row.querySelector('.meta').textContent = `${pl(nS, 'style')} · ${b.L.length === 1 ? '1 library' : b.L.length + ' libraries'} · ${pl(b.n, 'design')}` + (b.dealable ? ` · ${b.dealt} dealt` : '');
      row.querySelector('.bar i').style.width = b.dealable ? (100 * b.dealt / b.dealable).toFixed(1) + '%' : '0';
      row.title = b.dealable ? `${b.dealt} of ${b.dealable} dealable designs used since the page opened` : 'Nothing dealt here: these are picked by hand or used whole';
      row.onclick = () => pickBrush(b.name);
      nav.append(row);
      if (!q && b.name === curBrush) {
        const box = document.createElement('div'); box.className = 'libs';
        let st = '';
        for (const lib of b.L) {
          if (lib.style !== st) { st = lib.style; const h = document.createElement('div'); h.className = 'st'; h.textContent = st; box.append(h); }
          const nb = document.createElement('button'), list = lib.get() || [];
          nb.innerHTML = '<span></span><span class="n"></span>';
          nb.firstChild.textContent = lib.title;
          nb.lastChild.textContent = lib.use === 'dealt' ? `${(U[lib.deal] || []).length} / ${list.length}` : String(list.length);
          nb.title = lib.use === 'dealt' ? 'dealt this session / saved' : STATE_TEXT[lib.use] || '';
          nb.onclick = () => { const sec = main.querySelector(`[data-lib="${lib.id}"]`); if (sec) { sec.scrollIntoView({ block: 'start' }); sec._draw && sec._draw(); } };
          box.append(nb);
        }
        nav.append(box);
      }
    }
    if (q && !stat.some(b => b.hits)) { const e = document.createElement('div'); e.className = 'none'; e.textContent = 'Nothing matches.'; nav.append(e); }
    // the brush picker for narrow screens (the sidebar is hidden there)
    const pick = root.querySelector('.brushpick');
    pick.innerHTML = ''; for (const b of stat) { const o = document.createElement('option'); o.value = b.name; o.textContent = b.name; pick.append(o); }
    pick.value = curBrush || '';
    // the top bar: the brush and its styles as chips, or what the search found
    const top = document.createElement('div'); top.className = 'seedlib-top'; main.append(top);
    const h = document.createElement('h2'); top.append(h);
    const shown = q ? libs.filter(l => libHit(l, q) || designHits(l, q)) : libs.filter(l => l.brush === curBrush);
    if (q) h.textContent = shown.length ? `${shown.length} ${shown.length === 1 ? 'library' : 'libraries'} matching "${query.trim()}"` : `Nothing matches "${query.trim()}"`;
    else {
      h.textContent = curBrush || 'No seeds';
      for (const st of [...new Set(shown.map(l => l.style))]) {
        const c = document.createElement('button'), n = shown.filter(l => l.style === st).reduce((t, l) => t + (l.get() || []).length, 0);
        c.className = 'slchip'; c.innerHTML = '<span></span><span class="n"></span>'; c.firstChild.textContent = st; c.lastChild.textContent = n;
        c.onclick = () => { const sec = main.querySelector(`[data-style="${CSS.escape(st)}"]`); if (sec) main.scrollTo({ top: sec.offsetTop - top.offsetHeight - 4 }); };
        top.append(c);
      }
    }
    // the libraries
    let lastBrush = '';
    for (const lib of shown) {
      if (q && lib.brush !== lastBrush) { const g = document.createElement('h2'); g.className = 'grp'; g.textContent = lib.brush; main.append(g); lastBrush = lib.brush; }
      const list = lib.get() || [];
      const sec = document.createElement('section'); sec.className = 'seedlib-sec'; sec.dataset.lib = lib.id;
      if (!main.querySelector(`[data-style="${CSS.escape(lib.style)}"]`) && !q) sec.dataset.style = lib.style;
      sec.innerHTML = '<h3><span class="t"></span> <span class="st"></span></h3><p></p>';
      sec.querySelector('.t').textContent = `${lib.style} › ${lib.title}`;
      sec.querySelector('.st').textContent = `· ${list.length} · ${lib.use === 'dealt' ? 'dealt by the deck' : STATE_TEXT[lib.use]}`;
      sec.querySelector('p').textContent = lib.about;
      const grid = document.createElement('div'); grid.className = 'seedlib-grid' + (lib.draw === 'mass' ? ' wide' : '');
      sec.append(grid); main.append(sec);
      // a search that matched only some designs by name shows just those
      const keep = q && !libHit(lib, q) ? (s, i) => labelOf(lib, s, i).toLowerCase().includes(q) : null;
      fillSection(sec, lib, U, keep);
      if (!observer) sec._draw();
    }
    const total = libs.reduce((t, l) => t + (l.get() || []).length, 0), dealtN = libs.reduce((t, l) => t + (l.use === 'dealt' ? (U[l.deal] || []).length : 0), 0);
    root.querySelector('.sum').textContent = `${names.length} brushes · ${libs.length} libraries · ${total} designs · ${dealtN} dealt`;
    main.scrollTop = 0;
  }

  function openBig(lib, s, i, state) {
    const big = document.createElement('div'); big.className = 'seedlib-big';
    const stage = document.createElement('div'); stage.className = 'stage';
    const cv = document.createElement('canvas'), info = document.createElement('div'); info.className = 'info';
    stage.append(cv);
    const facts = [];
    if (s && typeof s === 'object' && !Array.isArray(s)) for (const f of ['len', 'turn', 'arc', 'wid', 'tilt', 'r', 'wt', 'min', 'max']) if (typeof s[f] === 'number') facts.push(`${f} ${+s[f].toFixed(3)}`);
    if (s && s.ref) facts.push('from ' + s.ref);
    if (Array.isArray(s)) facts.push(`${s.length} points`); else if (s && s.pts) facts.push(`${s.pts.length} points`); else if (s && s.loops) facts.push(`${s.loops.length} loops`);
    const b = document.createElement('b'); b.textContent = `${lib.brush} › ${lib.style} › ${lib.title}: ${labelOf(lib, s, i)}`;
    const f = document.createElement('span'); f.textContent = facts.join(' · ');
    const st = document.createElement('span'); st.textContent = STATE_TEXT[state];
    const gap = document.createElement('span'); gap.style.flex = '1';
    const back = document.createElement('button'); back.textContent = 'Back to library (Esc)'; back.onclick = () => big.remove();
    info.append(b, f, st, gap, back);
    big.append(stage, info);
    root.querySelector('.seedlib-body').append(big);
    // a traced seed: side by side with the place in its reference picture it was traced from (the close-up match)
    // (seed data, incl. locked snapshots, still names the old _test/sigil-refs/ folder: the pictures now live in references/sigil/)
    const refSrc0 = s && s.at && s.ref && BR() && BR().SEED_REFS ? BR().SEED_REFS()[s.ref] : null;
    const refSrc = refSrc0 ? String(refSrc0).replace(/^_test\/sigil-refs\//, 'references/sigil/') : null;
    if (refSrc) {
      stage.style.display = 'flex';
      const left = document.createElement('div'), right = document.createElement('div'), rc = document.createElement('canvas');
      for (const [box, c, t] of [[left, rc, 'reference: ' + s.ref], [right, cv, 'the seed (root at the left)']]) {
        box.style.cssText = 'flex:1;position:relative;min-width:0'; c.style.cssText = 'position:absolute;inset:0 0 18px;width:100%;height:calc(100% - 18px)';
        const cap = document.createElement('div'); cap.textContent = t; cap.style.cssText = 'position:absolute;left:0;right:0;bottom:2px;text-align:center;color:var(--muted);font-size:10px';
        box.append(c, cap);
      }
      stage.innerHTML = ''; stage.append(left, right);
      refImage(refSrc, img => {
        const { c, W, H } = setup(rc), [x0, y0, x1, y1] = s.at, k = Math.min((W - 20) / (x1 - x0), (H - 20) / (y1 - y0)), ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
        c.fillStyle = '#fff'; c.fillRect(ox, oy, (x1 - x0) * k, (y1 - y0) * k);
        c.drawImage(img, x0, y0, x1 - x0, y1 - y0, ox, oy, (x1 - x0) * k, (y1 - y0) * k);
        if (s.line && s.line.length > 1) {
          c.strokeStyle = css('--accent') || '#0d99ff'; c.lineWidth = 2; c.beginPath();
          s.line.forEach(([x, y], n) => n ? c.lineTo(ox + (x - x0) * k, oy + (y - y0) * k) : c.moveTo(ox + (x - x0) * k, oy + (y - y0) * k)); c.stroke();
          const [tx, ty] = s.line[0]; c.fillStyle = css('--accent') || '#0d99ff'; c.beginPath(); c.arc(ox + (tx - x0) * k, oy + (ty - y0) * k, 3, 0, 6.283); c.fill();
        }
      });
    }
    requestAnimationFrame(() => {
      if (lib.draw === 'motif') motifSamples(lib.sty, lib.get().map(m => m.id), found => paintCrop(cv, found[s.id] || null, 30));
      else if (lib.draw === 'marble') { const pre = lib.id === 'marble.cells' ? 'cell:' : lib.id === 'marble.threads' ? 'thread:' : lib.id === 'marble.holes' ? 'hole:' : 'strand:'; marbleSamples(found => paintCrop(cv, found[s.id === 'drift' ? 'drift' : pre + s.id] || null, 30)); }
      else if (lib.draw === 'wing') paintCrop(cv, wingSample(lib, s), 30);
      else if (lib.draw === 'sample') paintCrop(cv, ownSample(lib, s, i), 30);
      else paintSeed(cv, lib.draw, s, 30);
    });
  }

  function open() {
    if (root) { render(); return; }
    if (!document.getElementById('seedlib-style')) { const st = document.createElement('style'); st.id = 'seedlib-style'; st.textContent = STYLE; document.head.append(st); }
    root = document.createElement('div'); root.className = 'seedlib ui';
    root.innerHTML = `<div class="seedlib-head"><h2>Seed library</h2><select class="brushpick" title="Brush"></select>
      <input class="search" type="search" placeholder="Search brushes, styles, designs  ( / )" spellcheck="false">
      <span class="sum"></span><span class="grow"></span>
      <label><input type="checkbox" class="only"> Not dealt yet only</label>
      <button class="refresh" title="Recount what the deck has dealt">Recount</button>
      <button class="x sl-x" title="Close (Esc)">✕</button></div>
      <div class="seedlib-body"><nav class="seedlib-nav"></nav><div class="seedlib-main"></div></div>`;
    root.querySelector('.only').checked = onlyUnused;
    root.querySelector('.only').onchange = e => { onlyUnused = e.target.checked; render(); };
    root.querySelector('.refresh').onclick = render;
    let typing = 0;
    root.querySelector('.search').oninput = e => { clearTimeout(typing); typing = setTimeout(() => { if (!root) return; query = e.target.value; render(); }, 160); };
    root.querySelector('.brushpick').onchange = e => pickBrush(e.target.value);
    root.querySelector('.x').onclick = close;
    root.addEventListener('pointerdown', e => e.stopPropagation());
    root.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    root.tabIndex = -1; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Seed library');
    document.body.append(root);
    render();
    root.focus({ preventScroll: true });      // (Tab goes on to what is in it)
  }
  function close() { if (!root) return; if (observer) observer.disconnect(); observer = null; root.remove(); root = null; }
  function onKey(e) {
    if (!root) return;
    const inField = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT'), search = root.querySelector('.search');
    if (e.key === 'Escape') {
      const big = root.querySelector('.seedlib-big');
      if (big) big.remove();
      else if (e.target === search && search.value) { search.value = ''; query = ''; render(); }      // Esc clears the search first
      else close();
    } else if (e.key === '/' && !inField) { e.preventDefault(); search.focus(); search.select(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !inField && !query.trim() && !root.querySelector('.seedlib-big')) {      // up / down: the next brush
      const names = [...new Set(allLibs().map(l => l.brush))], i = names.indexOf(curBrush);
      const j = Math.max(0, Math.min(names.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      if (j !== i) { e.preventDefault(); pickBrush(names[j]); }
    }
    // the app's shortcuts stay quiet while the library is open. Some of them listen on the window before anything else, so this
    // one does too, and is there before them (this file loads first): typing in the search locked a layer, picked tools, and
    // Delete hid the picture behind
    e.stopImmediatePropagation();
    if ((e.ctrlKey || e.metaKey) && !inField && !/^[rc]$/i.test(e.key)) e.preventDefault();
  }
  window.addEventListener('keydown', onKey, true);

  window.SeedLib = { open, close, get isOpen() { return !!root; } };
})();
