/* TGPsdMap: an open Photoshop file (psd.js) as Typegen layers: what goes where, with no pixels and no DOM.
     plan(doc, { z, ox, oy, id, place }) -> Promise<{ name, boards, groups, guides, items, report }>
   z: px per unit (30); ox, oy: where the document's corner goes (units); id(letter) -> a new id; place: one group for all of
   it, cut at the document's (or artboard's) edge by a mask, and no artboards.
   items, bottom first: { out: the layer as a project file holds it (a picture without its file), L: its record, draw: how its
   picture is had ('stored' | { fill, rect } | { shape } | null), mask: { outside, off, density, feather } | null, live }
   Groups carry L and mask too. report: [{ layer, says }] what is different from Photoshop, and why.
   Test: node --test _test/psd-map.test.js */
function TGPsdMapFactory() {
  'use strict';
  const V = typeof TGVec !== 'undefined' ? TGVec : require('./vecshape.js'), Pt = typeof TGPaint !== 'undefined' ? TGPaint : require('./paint.js');
  const num = (x, d = 0) => (typeof x === 'number' ? x : x && typeof x.value === 'number' ? x.value : d);
  const enu = x => (x && x.enum) || '';
  const hex = c => '#' + (c || [0, 0, 0]).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const r4 = v => Math.round(v * 1e4) / 1e4, r7 = v => Math.round(v * 1e7) / 1e7;      // (places to a 30,000th of a px: pictures land on whole pixels)

  /* ---------------- blend modes ---------------- */
  // Photoshop's key -> [Typegen's, its own name when Typegen draws the nearest one instead]
  const BLEND = {
    norm: ['source-over'], 'mul ': ['multiply'], scrn: ['screen'], over: ['overlay'], dark: ['darken'], lite: ['lighten'], 'div ': ['color-dodge'], idiv: ['color-burn'], hLit: ['hard-light'], sLit: ['soft-light'], diff: ['difference'], smud: ['exclusion'],
    'hue ': ['hue'], 'sat ': ['saturation'], colr: ['color'], 'lum ': ['luminosity'], pass: ['source-over'],
    lbrn: ['linear-burn'], lddg: ['linear-dodge'], vLit: ['vivid-light'], lLit: ['linear-light'], pLit: ['pin-light'], hMix: ['hard-mix'], dkCl: ['darker-color'], lgCl: ['lighter-color'], fsub: ['subtract'], fdiv: ['divide'], diss: ['dissolve'],
  };
  const LONG = { Nrml: 'norm', normal: 'norm', Mltp: 'mul ', multiply: 'mul ', Scrn: 'scrn', screen: 'scrn', Ovrl: 'over', overlay: 'over', Drkn: 'dark', darken: 'dark', Lghn: 'lite', lighten: 'lite', CDdg: 'div ', colorDodge: 'div ', CBrn: 'idiv', colorBurn: 'idiv', HrdL: 'hLit', hardLight: 'hLit', SftL: 'sLit', softLight: 'sLit', Dfrn: 'diff', difference: 'diff', Xclu: 'smud', exclusion: 'smud', 'H   ': 'hue ', hue: 'hue ',
    Strt: 'sat ', saturation: 'sat ', 'Clr ': 'colr', color: 'colr', Lmns: 'lum ', luminosity: 'lum ', linearBurn: 'lbrn', linearDodge: 'lddg', vividLight: 'vLit', linearLight: 'lLit', pinLight: 'pLit', hardMix: 'hMix', darkerColor: 'dkCl', lighterColor: 'lgCl', blendSubtraction: 'fsub', blendDivide: 'fdiv', Dslv: 'diss', dissolve: 'diss' };
  const fxBlend = b => { const n = (BLEND[LONG[enu(b)]] || BLEND.norm)[0]; return n === 'source-over' ? 'normal' : n; };

  /* ---------------- layer styles ---------------- */
  // Photoshop's list -> Typegen's (layerfx.js), lengths in units
  function styles(fx, doc, z, says) {
    const out = [], k = 1 / z,      // (lengths are in px as they stand: the list’s own scale is the document’s ppi / 72)
       pct = (x, d) => num(x, d) / 100, turn = a => { a = ((a % 360) + 360) % 360; return a > 180 ? a - 360 : a; };
    const light = v => (v.uglg ? { angle: turn(doc.light.angle), global: false } : { angle: turn(num(v.lagl, 120)), global: false });
    const grad = v => {
      const g = v.Grad || {}, at = s => num(s.Lctn) / 4096, st = (Array.isArray(g.Clrs) ? g.Clrs : []).map(s => [r4(at(s)), hex(colourOf(s['Clr ']))]).sort((a, b) => a[0] - b[0]);
      if ((Array.isArray(g.Trns) ? g.Trns : []).some(s => num(s.Opct, 100) < 100)) says('its gradient’s see-through stops are drawn solid');
      return st.length >= 2 ? { stops: st.slice(0, 16) } : null;
    };
    const styleOf = v => ({ 'Lnr ': 'linear', Lnr: 'linear', 'Rdl ': 'radial', Rdl: 'radial', Angl: 'angle', Rflc: 'reflected', Dmnd: 'diamond' }[enu(v.Type)] || 'linear');
    for (const { key, on, v } of fx.list) {
      const base = { on: on && fx.on };
      if (key === 'DrSh' || key === 'IrSh') out.push({ type: key === 'DrSh' ? 'dropShadow' : 'innerShadow', ...base, blend: fxBlend(v['Md  ']), color: hex(colourOf(v['Clr '])), opacity: pct(v.Opct, 75), ...light(v), distance: r4(num(v.Dstn) * k), [key === 'DrSh' ? 'spread' : 'choke']: pct(v.Ckmt), size: r4(num(v.blur) * k) });
      else if (key === 'OrGl' || key === 'IrGl') out.push({ type: key === 'OrGl' ? 'outerGlow' : 'innerGlow', ...base, blend: fxBlend(v['Md  ']), opacity: pct(v.Opct, 75), color: hex(colourOf(v['Clr '])), gradient: v.Grad ? grad(v) : null, [key === 'OrGl' ? 'spread' : 'choke']: pct(v.Ckmt), size: r4(num(v.blur) * k), ...(key === 'IrGl' ? { source: enu(v.glwS) === 'SrcC' ? 'center' : 'edge' } : {}) });
      else if (key === 'SoFi') out.push({ type: 'colorOverlay', ...base, blend: fxBlend(v['Md  ']), opacity: pct(v.Opct, 100), color: hex(colourOf(v['Clr '])) });
      else if (key === 'GrFl') out.push({ type: 'gradientOverlay', ...base, blend: fxBlend(v['Md  ']), opacity: pct(v.Opct, 100), gradient: grad(v) || undefined, style: styleOf(v), angle: turn(num(v.Angl, 90)), scale: Math.max(0.1, pct(v['Scl '], 100)), reverse: !!v.Rvrs });
      else if (key === 'FrFX') {
        const kind = enu(v.PntT);
        if (kind === 'Ptrn') { if (on) says('its pattern stroke is drawn in one colour'); }
        out.push({ type: 'stroke', ...base, size: r4(num(v['Sz  '], 1) * k), position: { InsF: 'inside', CtrF: 'center' }[enu(v.Styl)] || 'outside', blend: fxBlend(v['Md  ']), opacity: pct(v.Opct, 100), fill: kind === 'GrFl' ? 'gradient' : 'color', color: hex(colourOf(v['Clr '])), gradient: kind === 'GrFl' ? grad(v) : null });
      } else if (key === 'ebbl') out.push({ type: 'bevel', ...base, style: { OtrB: 'outer', InrB: 'inner', Embs: 'emboss', PlEb: 'pillow', strokeEmboss: 'stroke' }[enu(v.bvlS)] || 'inner', technique: { PrBL: 'hard', Slmt: 'soft' }[enu(v.bvlT)] || 'smooth', depth: Math.max(0.01, pct(v.srgR, 100)), dir: enu(v.bvlD) === 'Out ' || enu(v.bvlD) === 'Out' ? 'down' : 'up', size: r4(num(v.blur) * k), soften: r4(num(v.Sftn) * k),
        ...(v.uglg ? { angle: turn(doc.light.angle), altitude: Math.max(0, Math.min(90, doc.light.altitude)), global: false } : { angle: turn(num(v.lagl, 120)), altitude: Math.max(0, Math.min(90, num(v.Lald, 30))), global: false }),
        hiBlend: fxBlend(v.hglM), hiColor: hex(colourOf(v.hglC)), hiOpacity: pct(v.hglO, 75), shBlend: fxBlend(v.sdwM), shColor: hex(colourOf(v.sdwC)), shOpacity: pct(v.sdwO, 75) });
      else if (key === 'ChFX') out.push({ type: 'satin', ...base, blend: fxBlend(v['Md  ']), color: hex(colourOf(v['Clr '])), opacity: pct(v.Opct, 50), angle: turn(num(v.lagl, 19)), distance: r4(num(v.Dstn) * k), size: r4(num(v.blur) * k), invert: v.Invr !== false });
      else if (key === 'patternFill') { if (on && fx.on) says('its Pattern Overlay is left out'); }
      const last = out[out.length - 1];
      if (last && last.gradient === undefined) delete last.gradient;
    }
    // Photoshop lists several of one style top first; Typegen draws a list bottom first
    const seen = {};
    for (const s of out) (seen[s.type] || (seen[s.type] = [])).push(s);
    return Object.values(seen).flatMap(l => l.reverse());
  }
  // (TGPsd.colour is handed over by plan, so this file needs nothing at load)
  let colourOf = () => [0, 0, 0];

  /* ---------------- adjustments ---------------- */
  function adjust(a, mode, says) {
    const cmyk = mode === 'CMYK';
    if (!a) return null;
    if (a.type === 'unknown') { says(a.name + ' is not one Typegen has: the layer is kept, without it'); return null; }
    if (cmyk && ['levels', 'curves', 'selective', 'mixer', 'balance'].includes(a.type)) says('an adjustment made on inks is approximate here');
    const NAMES = ['rgb', 'r', 'g', 'b'];
    if (a.type === 'levels') {
      const ch = {};
      a.ch.slice(0, 4).forEach((c, i) => { ch[NAMES[i]] = cmyk && i ? { inBlack: 255 - c.inWhite, inWhite: 255 - c.inBlack, outBlack: 255 - c.outWhite, outWhite: 255 - c.outBlack, gamma: r4(1 / (c.gamma || 1)) } : c; });
      return { type: 'levels', ch };
    }
    if (a.type === 'curves') {
      const ch = {};
      a.ch.slice(0, 4).forEach((pts, i) => { ch[NAMES[i]] = cmyk && i ? pts.map(([x, y]) => [255 - x, 255 - y]).reverse() : pts; });
      return { type: 'curves', spline: 'natural', ch };
    }
    if (a.type === 'hue') { if (a.ranges) says('Hue/Saturation’s changes to single colours are left out'); return { type: 'hueSaturation', hue: a.hue > 180 ? a.hue - 360 : a.hue, saturation: a.saturation, lightness: a.lightness, colorize: a.colorize }; }
    if (a.type === 'brightness') { if (a.legacy && (a.brightness || a.contrast)) says('Brightness/Contrast set to “Use Legacy” is approximate'); return { type: 'brightnessContrast', brightness: a.brightness, contrast: Math.max(-50, a.contrast) }; }
    if (a.type === 'invert') return { type: 'invert' };
    if (a.type === 'posterize') return { type: 'posterization', levels: a.levels };
    if (a.type === 'threshold') return { type: 'thresholdClassEvent', level: a.level };
    if (a.type === 'exposure') return { type: 'exposure', exposure: a.exposure, offset: a.offset, gamma: a.gamma };
    if (a.type === 'vibrance') return { type: 'vibrance', vibrance: a.vibrance, saturation: a.saturation };
    if (a.type === 'balance') { const o = { type: 'colorBalance', preserveLuminosity: a.preserve }; [['sh', a.shadows], ['mi', a.midtones], ['hi', a.highlights]].forEach(([p, v]) => ['C', 'M', 'Y'].forEach((c, i) => { o[p + c] = v[i]; })); return o; }
    if (a.type === 'blackwhite') return { type: 'blackAndWhite', red: a.red, yellow: a.yellow, green: a.green, cyan: a.cyan, blue: a.blue, magenta: a.magenta, useTint: !!a.tint, ...(a.tint ? { tint: hex(a.tint) } : {}) };
    if (a.type === 'mixer') { const o = { type: 'channelMixer', monochrome: a.mono }; ['r', 'g', 'b'].forEach((c, i) => ['r', 'g', 'b'].forEach((s, j) => { o[c + s] = a.rows[i][j]; o[c + 'k'] = a.rows[i][4]; })); return o; }
    if (a.type === 'selective') { const o = { type: 'selectiveColor', absolute: !a.relative }; ['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas', 'whites', 'neutrals', 'blacks'].forEach((c, i) => ['C', 'M', 'Y', 'K'].forEach((k, j) => { o[c + k] = a.rows[i][j]; })); return o; }
    return null;
  }

  /* ---------------- the plan ---------------- */
  async function plan(doc, o) {
    const z = o.z || 30, ox = o.ox || 0, oy = o.oy || 0, id = o.id, u = v => r7(v / z), X = v => r7(v / z + ox), Y = v => r7(v / z + oy);
    colourOf = o.colour || colourOf;
    const boards = [], groups = [], items = [], report = [], name = s => String(s || '').slice(0, 40);
    const tell = (layer, says) => report.push({ layer, says });
    for (const n of doc.notes) tell('', n.charAt(0).toUpperCase() + n.slice(1));
    const tops = doc.tree.filter(n => n.children && (n.layer.tags.artb || n.layer.tags.artd));
    const boardsOf = new Map();
    for (const n of tops) {
      const a = await doc.read(n.layer, 'artboard').catch(() => null);
      if (a && a.w > 0 && a.h > 0) boardsOf.set(n, a);
    }
    const single = !boardsOf.size;
    const rootGroup = o.place ? { id: id('G'), name: name(o.name || 'Photoshop file'), visible: true, opacity: 1, open: true, L: null, mask: null, cut: single ? [X(0), Y(0), u(doc.w), u(doc.h)] : null } : null;
    if (rootGroup) groups.push(rootGroup);
    if (!o.place && single) boards.push({ id: id('B'), name: name(o.name || 'Artboard'), x: X(0), y: Y(0), w: u(doc.w), h: u(doc.h) });
    const maskOf = (L, frame, says) => {
      const M = L.mask;
      if (!M) return null;
      // (a shape’s own outline is in its pixels already: only what was painted is a mask)
      const shape = !!((L.tags.vmsk || L.tags.vsms) && (L.tags.vscg || L.tags.SoCo || L.tags.GdFl || L.tags.PtFl)), painted = shape && !!M.real && L.channels.some(k => k.id === -3), R = painted ? M.real : M, any = R.r > R.l && R.b > R.t;
      if (!any && R.outside) return null;
      if (M.fromVector && !M.real && shape) return null;
      return { outside: R.outside, off: !!R.off, density: r4(M.density / 255), feather: Math.min(1000, Math.round(M.feather || 0)), any, painted };
    };
    const rectOf = (n, ctx) => (ctx.rect || [0, 0, doc.w, doc.h]);
    async function one(n, ctx) {
      const L = n.layer, says = t => tell(L.name, t);
      if (n.children && boardsOf.has(n)) {
        const a = boardsOf.get(n), rect = [a.x, a.y, a.w, a.h], b = { id: id('B'), name: name(L.name || 'Artboard'), x: X(a.x), y: Y(a.y), w: u(a.w), h: u(a.h) };
        let ctx2 = { ...ctx, rect, board: b.id, shown: ctx.shown && L.visible };
        if (o.place) { const g = { id: id('G'), name: b.name, visible: L.visible, opacity: 1, open: true, parent: rootGroup.id, L: null, mask: null, cut: [b.x, b.y, b.w, b.h] }; groups.push(g); ctx2 = { ...ctx2, board: null, group: g.id }; } else boards.push(b);
        if (a.background === 'black' || a.background === 'color') items.push({ out: { id: id('S'), kind: 'shape', name: 'Artboard background', visible: ctx2.shown, locked: true, opacity: 1, x: b.x, y: b.y, w: b.w, h: b.h, color: a.background === 'black' ? '#000000' : hex(a.color), shape: {}, ...place(ctx2) }, L: null, draw: null, mask: null, live: null });
        for (const c of n.children) await one(c, ctx2);
        return;
      }
      const [blend, lacks] = BLEND[n.children ? L.groupBlend : L.blend] || ['source-over', 'a blend mode that is not known'];
      if (lacks) says(`${lacks} is drawn as ${blend.replace(/-/g, ' ').replace('source over', 'normal')}`);
      if (n.children) {
        const g = { id: id('G'), name: name(L.name || 'Group'), visible: L.visible, opacity: r4(L.opacity / 255), open: L.section === 1, L, mask: maskOf(L) };
        if (ctx.group) g.parent = ctx.group;
        if (L.groupBlend !== 'pass') g.blend = blend;
        groups.push(g);
        if (L.tags.lfx2 || L.tags.lmfx || L.tags.lfxs) { const fx = await doc.read(L, 'fx').catch(() => null); if (fx && fx.on && fx.list.some(f => f.on)) says('styles on a group are left out'); }
        if (L.fill < 255) says('a group’s fill opacity is left out');
        for (const c of n.children) await one(c, { ...ctx, group: g.id, shown: ctx.shown && L.visible, clip: false });
        return;
      }
      const out = { id: '', kind: 'media', name: name(L.name || 'Layer'), visible: L.visible && ctx.shown, locked: L.locked.all || L.locked.position, opacity: r4(L.opacity / 255), ...place(ctx) };
      if (L.visible && !ctx.shown) out.gHid = true;
      if (blend !== 'source-over') out.blend = blend;
      if (L.fill < 255) { out.fill = r4(L.fill / 255); out.fillPs = true; }
      if (L.clip) out.clip = true;
      const fx = await doc.read(L, 'fx').catch(e => { says('its styles could not be read'); return null; });
      if (fx) { const st = styles(fx, doc, z, says); if (st.length) out.fx = { element: [], layer: st }; }
      if (L.ranges && rangesSet(L.ranges)) says('Blend If is left out');
      const adj = await doc.read(L, 'adjust').catch(e => { says('its adjustment could not be read'); return { type: 'unknown', name: 'The adjustment' }; });
      const w = L.r - L.l, h = L.b - L.t, has = w > 0 && h > 0 && L.channels.some(k => k.id === 0 && k.size > 2), item = { out, L, draw: null, mask: maskOf(L), live: null };
      if (adj) {
        const a = adjust(adj, doc.mode, says);
        Object.assign(out, { id: id('L'), kind: 'ink', cells: [], strokes: [], paths: [] });
        if (a) { out.adjust = a; if (!item.mask) item.mask = { outside: 255, off: false, density: 1, feather: 0, any: false, all: true }; } else out.visible = false;
        items.push(item);
        return;
      }
      const isText = !!L.tags.TySh, smart = L.tags.SoLd || L.tags.SoLE;
      const vec = isText || smart ? null : await vector(L, ctx, says).catch(() => null);
      if (vec) { Object.assign(out, vec, { id: id('V'), kind: 'vec' }); items.push(item); return; }
      const fill = await doc.read(L, 'fill').catch(() => null), path = L.tags.vmsk || L.tags.vsms ? await doc.read(L, 'path').catch(() => null) : null, stroke = L.tags.vstk ? await doc.read(L, 'stroke').catch(() => null) : null;
      if (has) {
        Object.assign(out, { id: id('M'), x: X(L.l), y: Y(L.t), w: u(w), h: u(h) });
        item.draw = 'stored';
      } else if (fill && path && path.subpaths.length) {
        Object.assign(out, { id: id('M') });
        item.draw = { shape: { fill, stroke, path, rect: rectOf(n, ctx) } };
      } else if (fill) {
        const [rx, ry, rw, rh] = rectOf(n, ctx);
        if (fill.kind === 'solid') Object.assign(out, { id: id('S'), kind: 'shape', x: X(rx), y: Y(ry), w: u(rw), h: u(rh), color: hex(fill.color), shape: {} });
        else { Object.assign(out, { id: id('M'), x: X(rx), y: Y(ry), w: u(rw), h: u(rh) }); item.draw = { fill, rect: [rx, ry, rw, rh] }; }
      } else Object.assign(out, { id: id('L'), kind: 'ink', cells: [], strokes: [], paths: [] });      // (an empty layer)
      if (L.tags.TySh && item.draw) { const t = await doc.read(L, 'text').catch(e => { says('its text could not be read: it is a picture'); return null; }); if (t) item.live = { type: 'text', data: { ...t, l: L.l, t: L.t, r: L.r, b: L.b } }; }
      else if (smart && item.draw) { const s = await doc.read(L, 'smart').catch(() => null); if (s) { item.live = { type: 'smart', data: { ...s, l: L.l, t: L.t, r: L.r, b: L.b } }; if (!doc.links.has(s.id)) says('its smart object’s file is not in the document'); } }
      else if (path && fill && item.draw) item.live = { type: 'shape', data: { fill, stroke, path, l: L.l, t: L.t, r: L.r, b: L.b } };
      // (a background layer: no see-through channel, at the bottom)
      if (has && !L.channels.some(k => k.id === -1) && n === doc.tree[0]) out.locked = true;
      items.push(item);
    }
    // a shape or a fill layer as Typegen's own: { x, y, w, h, vec, color, paint?, stroke? }, or null (it stays a picture)
    async function vector(L, ctx, says) {
      const fill = await doc.read(L, 'fill').catch(() => null);
      if (!fill || fill.kind === 'pattern' || (fill.kind === 'gradient' && (fill.noise || fill.style === 'shapeburst'))) return null;
      const hasPath = L.tags.vmsk || L.tags.vsms, path = hasPath ? await doc.read(L, 'path').catch(() => null) : null, M = L.mask;
      if (hasPath && (!path || path.disabled || path.invert || path.whole || !path.subpaths.length || path.subpaths[0].op === 'subtract' || path.subpaths.length > 200)) return null;
      if (M && (M.vectorFeather > 0 || (M.vectorDensity !== undefined && M.vectorDensity < 255))) return null;
      const [rx, ry, rw, rh] = rectOf(null, ctx), got = path ? V.fromPs(path, path.origin, z, ox, oy) : { box: { x: X(rx), y: Y(ry), w: u(rw), h: u(rh) }, v: { t: 'rect', r: [0, 0, 0, 0] } };
      if (!got) return null;
      const paint = p => (p && p.kind === 'gradient' ? Pt.fromPs(p, Math.max(1, got.box.w * z), Math.max(1, got.box.h * z)) : undefined), color = p => (p && p.kind === 'solid' ? hex(p.color) : p && p.kind === 'gradient' && p.stops.length ? hex(p.stops[0].color) : '#000000');
      const res = { ...got.box, vec: got.v, color: color(fill) }, pf = paint(fill), s = L.tags.vstk ? await doc.read(L, 'stroke').catch(() => null) : null;
      if (s && s.fill === false) res.paint = { kind: 'none' }; else if (pf) res.paint = pf;
      if (s && s.on && s.width > 0) {
        if (!s.paint || s.paint.kind === 'pattern') says('its pattern stroke is drawn in one colour');
        const sp = paint(s.paint);
        res.stroke = { on: true, w: r7(s.width / z), align: s.align, cap: s.cap, join: s.join, miter: Math.max(1, s.miter || 10), dash: s.dash || [], off: s.dashOffset || 0, opacity: s.opacity === undefined ? 1 : s.opacity, color: color(s.paint), ...(sp ? { paint: sp } : {}) };
      }
      return res;
    }
    const place = ctx => ({ ...(ctx.group ? { group: ctx.group } : {}), ...(ctx.board ? { board: ctx.board, pin: true } : {}) });
    const root = { group: rootGroup ? rootGroup.id : null, board: !o.place && single ? boards[0].id : null, rect: null, shown: true };
    for (const n of doc.tree) await one(n, root);
    if (!doc.layers.length) items.push({ out: { id: id('M'), kind: 'media', name: name(o.name || 'Background'), visible: true, locked: false, opacity: 1, x: X(0), y: Y(0), w: u(doc.w), h: u(doc.h), ...place(root) }, L: null, draw: 'composite', mask: null, live: null });
    const guides = o.place ? [] : doc.guides.map(g => ({ axis: g.axis, at: g.axis === 'x' ? X(g.at) : Y(g.at) }));
    return { name: name(o.name), boards, groups, guides, items, report };
  }
  // Blend If: 8 bytes a channel, black 0 0 and white 255 255 for this layer and the one under it when nothing is set
  function rangesSet(u) { for (let i = 0; i + 8 <= u.length; i += 8) for (const k of [0, 4]) if (u[i + k] || u[i + k + 1] || u[i + k + 2] !== 255 || u[i + k + 3] !== 255) return true; return false; }

  return { plan, styles, adjust, BLEND, hex };
}
const TGPsdMap = TGPsdMapFactory();
if (typeof module !== 'undefined' && module.exports) module.exports = TGPsdMap;
