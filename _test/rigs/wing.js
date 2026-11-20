// Test rig for the Wing blade brush: draws the two references into glyph E with mouse-like pointer events (one event
// per screen pixel, slightly shaky, starts a little off the hub on purpose) and shows the finished glyph enlarged.
// Run wingTest('pair') or wingTest('cross') in the app served from localhost. opts.strokes replaces the built-in set.
window.wingTest = (which = 'pair', opts = {}) => {
  const t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  const adv = opts.adv || 14;
  if (t.setMode) t.setMode('font');      // the rig draws into a glyph, not into a lettering piece
  t.font.glyphs[69] = { adv, cells: new Set(), paths: [], strokes: [] };
  t.selectGlyph(69);
  document.querySelector('#toolbar [data-slot="draw"]').click();
  const pe = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5 }));
  const g = () => t.font.glyphs[69];
  const r = cv.getBoundingClientRect(), cx = r.width / 2, cy = r.height / 2;
  t.ui.nib = 'round';
  pe('pointerdown', cx, cy); for (let i = 1; i <= 200; i++) pe('pointermove', cx + Math.min(i, 100), cy); pe('pointerup', cx + 100, cy);
  const probe = g().strokes.pop(), zoom = 100 / (probe.pts[probe.pts.length - 2] - probe.pts[0]), ox = cx - probe.pts[0] * zoom, oy = cy - probe.pts[1] * zoom;
  t.ui.nib = 'brush:wingblade'; t.ui.brushW = opts.w || 0.5;
  const times = [];
  const draw = (kind, pts, w, shake = opts.shake ?? 0.04) => {
    t.ui.neg = kind[0] === '-'; t.ui.wing = kind.replace('-', ''); if (w) t.ui.brushW = w;      // a piece named with a leading '-' is drawn as a Cut
    const s = pts.map(p => [ox + p[0] * zoom, oy + p[1] * zoom]), t0 = performance.now();
    pe('pointerdown', s[0][0], s[0][1]);
    let c = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 1; j <= n; j++) { c++; pe('pointermove', a[0] + (b[0] - a[0]) * j / n + Math.sin(c * 0.21) * shake * zoom, a[1] + (b[1] - a[1]) * j / n + Math.cos(c * 0.17) * shake * zoom); }
    }
    const e = s.at(-1); for (let k = 0; k < 40; k++) pe('pointermove', e[0], e[1]); pe('pointerup', e[0], e[1]);
    times.push(Math.round((performance.now() - t0) / (c + 41) * 10) / 10);
  };
  const LOOKS = { lancer: { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fins: 0 }, seraph: { tipStyle: 'point', edge: 'clean', seam: 0, belly: 1.6, feathers: 3, fan: 8 },
    heavy: { tipStyle: 'chisel', edge: 'step', seam: 1, notch: 1, belly: 3, tip: 0.07, feathers: 0 }, razor: { tipStyle: 'point', edge: 'serrate', seam: 0, notch: 0, belly: 1.4, tip: 0.02, feathers: 1, fan: 12 }, raptor: { tipStyle: 'fork', edge: 'clean', seam: 1, belly: 2.6, tip: 0.06, feathers: 2, fan: 10 } };
  const SETS = {
    // joints: pieces put down the sloppy way a hand does - roots a little short of what they grow from, a fat thorn on
    // a thin blade, armour laid not quite along a blade, a blade stopping short of the one it aims at. Run it with
    // { set: { join: 0, gap: 0 } } and with { set: { join: 1, gap: 1 } } and compare.
    joints: { mirror: false, strokes: [
      ['', [[0.8, -10.0], [13.2, -10.6]], 0.5, { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fins: 0, detail: 1, soft: 1, vent: 'slant', weld: 0, body: 2.5 }],
      ['shard', [[4.6, -10.75], [5.6, -12.6]], 1.5],
      ['spike', [[8.4, -10.3], [11.6, -8.3]], 1.1],
      ['', [[0.8, -5.6], [13.2, -6.6]], 1.5],
      ['panel', [[2.6, -5.5], [8.6, -6.5]], 0.8, { panel: 'vane' }],
      ['panel', [[10.4, -5.3], [12.8, -2.9]], 0.7, { panel: 'arm' }],
      ['', [[0.8, -1.2], [8.6, -1.8]], 1.0],
      ['', [[12.6, 2.2], [7.0, -0.9]], 0.6],
      ['strut', [[3.0, -0.4], [4.4, 2.6]], 0.8],
      ['plate', [[9.6, -9.9], [9.9, -7.0]], 0.9],
    ] },
    // the five armour seeds taken from the detailed reference, each drawn twice (no two alike), then two with Detail off
    seeds: { mirror: false, strokes: [
      ['panel', [[0.6, -10.4], [6.6, -11.2]], 0.7, { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fins: 0, detail: 1, panel: 'vane' }],
      ['panel', [[7.4, -10.4], [13.4, -11.2]], 0.7],
      ['panel', [[0.6, -7.6], [6.6, -8.2]], 0.7, { panel: 'pauldron' }],
      ['panel', [[7.4, -7.6], [13.4, -8.2]], 0.7],
      ['panel', [[0.6, -4.8], [6.6, -5.2]], 0.6, { panel: 'greave' }],
      ['panel', [[7.4, -4.8], [13.4, -5.2]], 0.6],
      ['panel', [[0.6, -2.2], [4.6, -2.2]], 0.8, { panel: 'crest' }],
      ['panel', [[5.4, -2.2], [8.6, -2.6]], 0.7, { panel: 'fin' }],
      ['panel', [[9.4, -2.2], [13.2, -2.8]], 0.8],
    ] },
    // the four seeds read off the black mecha silhouette: pod, slats, chevron spine, block - and a small assembly of them
    seeds2: { mirror: false, strokes: [
      ['panel', [[0.6, -10.2], [5.6, -11.4]], 1.0, { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fins: 0, detail: 1, panel: 'pod' }],
      ['panel', [[7.0, -10.2], [12.6, -11.0]], 0.7, { panel: 'slat' }],
      ['panel', [[1.0, -7.6], [8.0, -7.6]], 0.6, { panel: 'chevron' }],
      ['panel', [[9.6, -7.0], [12.6, -8.6]], 1.2, { panel: 'block' }],
    ] },
    // Cut: three fat blades and an armour slab, then bites taken out of them - a thorn out of an edge, a spike slit
    // down a blade, a hub out of the middle, a lance right across - and last a blade drawn over one of the cuts
    cuts: { mirror: false, strokes: [
      ['', [[1.0, -9.0], [12.6, -10.4]], 1.5, { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fins: 0 }],
      ['', [[1.0, -5.4], [12.6, -6.2]], 1.5],
      ['panel', [[1.0, -1.4], [12.4, -2.0]], 1.3, { panel: 'chamfer' }],
      ['-shard', [[4.0, -10.6], [4.6, -8.9]], 0.9],
      ['-spike', [[6.0, -9.5], [11.0, -10.1]], 0.35],
      ['-joint', [[4.4, -5.6], [5.0, -5.5]], 0.4],
      ['-', [[8.0, -7.4], [9.6, -4.4]], 0.5],
      ['-shard', [[3.0, -0.2], [3.6, -1.6]], 0.8],
      ['-shard', [[6.0, -0.5], [6.4, -1.7]], 0.7],
      ['-', [[2.4, -5.3], [3.0, -5.5]], 0.3],                 // a dab in the middle of a blade: vents
      ['-spike', [[9.4, -2.9], [8.6, -1.2]], 0.5],
      ['spike', [[10.6, -8.2], [9.0, -3.6]], 0.5],
    ] },
    // every wing layout, one drag each
    wings: { mirror: false, strokes: [
      ['wing', [[0.8, -11.0], [6.4, -11.6]], 0.42, { ...LOOKS.lancer, soft: 1, wing: 'fan', quills: 5, spread: 72 }],
      ['wing', [[7.6, -11.0], [13.4, -11.5]], 0.42, { wing: 'comb', quills: 4, sweep: 50 }],
      ['wing', [[0.8, -5.6], [6.4, -6.2]], 0.42, { wing: 'tier', quills: 6 }],
      ['wing', [[7.6, -5.6], [13.4, -6.2]], 0.5, { wing: 'stack', quills: 4 }],
      ['wing', [[3.4, 1.0], [6.6, 0.2]], 0.5, { wing: 'crest' }],
      ['wing', [[10.4, -1.4], [8.2, 3.4]], 0.32, { wing: 'pair' }],
    ] },
    // armour cuts, strut, joints, and a lance in each look
    parts: { mirror: false, strokes: [
      ['panel', [[0.8, -10.6], [4.6, -10.6]], 0.5, { ...LOOKS.lancer, panel: 'chamfer' }],
      ['panel', [[5.4, -10.6], [9.2, -10.6]], 0.5, { panel: 'split' }],
      ['panel', [[9.9, -10.6], [13.5, -10.6]], 0.5, { panel: 'vent' }],
      ['panel', [[0.8, -7.6], [5.4, -7.9]], 0.5, { panel: 'arm' }],
      ['panel', [[6.2, -7.6], [10.2, -7.6]], 0.5, { panel: 'shield' }],
      ['strut', [[11.0, -6.9], [13.2, -8.4]], 0.45],
      ['joint', [[1.6, -5.0], [1.61, -5.0]], 0.5],
      ['joint', [[4.0, -5.0], [4.9, -4.6]], 0.5],
      ['', [[0.8, -2.6], [6.4, -3.4]], 0.6, LOOKS.lancer],
      ['', [[7.4, -2.6], [13.2, -3.4]], 0.6, LOOKS.seraph],
      ['', [[0.8, -0.2], [6.4, -1.0]], 0.6, LOOKS.heavy],
      ['', [[7.4, -0.2], [13.2, -1.0]], 0.6, LOOKS.razor],
      ['', [[0.8, 2.6], [6.4, 1.8]], 0.6, LOOKS.raptor],
    ] },
    // a small mech wing assembly, mirrored: joint, arm panel, strut, comb wing, shield
    mech: { mirror: true, strokes: [
      ['panel', [[6.6, -5.0], [3.6, -7.4]], 0.5, { ...LOOKS.heavy, fins: 0, panel: 'arm', panelW: 2.2 }],
      ['wing', [[3.6, -7.4], [0.4, -10.8]], 0.42, { wing: 'comb', quills: 6, sweep: 58 }],
      ['wing', [[3.9, -6.6], [0.6, -5.6]], 0.36, { wing: 'fan', quills: 4, spread: 55 }],
      ['joint', [[3.6, -7.4], [3.61, -7.4]], 0.42],
      ['strut', [[6.4, -4.2], [5.0, -1.6]], 0.4],
      ['panel', [[5.0, -1.6], [3.2, 2.4]], 0.4, { panel: 'shield', panelW: 2 }],
      ['panel', [[6.9, -8.4], [6.9, -4.6]], 0.45, { panel: 'vent', panelW: 1.4 }],
    ] },
    // second reference: draw the left half with Mirror on - two long lances from one hub, a smaller hub riding on the outer one
    pair: { mirror: true, strokes: [
      ['', [[5.9, -6.9], [0.5, 1.05]], 0.75],
      ['', [[5.95, -6.8], [6.4, 1.15]], 0.7],
      ['', [[4.5, -5.6], [3.6, -7.3]], 0.45],
    ] },
    // first reference: an X of lances from one hub, a second shorter blade beside the upper-left one, a small hub above
    cross: { mirror: false, strokes: [
      ['', [[7.0, -3.0], [0.6, -1.0]], 1.0],
      ['', [[7.05, -3.1], [13.4, -6.3]], 1.0],
      ['', [[6.9, -3.0], [13.4, -0.9]], 0.9],
      ['', [[7.0, -2.9], [1.6, -6.4]], 0.8],
      ['', [[6.2, -3.6], [2.6, -6.6]], 0.5],
      ['', [[8.2, -4.6], [5.9, -5.5]], 0.45],
      ['shard', [[8.2, -4.6], [9.0, -6.0]], 0.45],
    ] },
  };
  const set = opts.strokes ? { mirror: !!opts.mirror, strokes: opts.strokes } : SETS[which];
  t.ui.mirror = set.mirror;
  // a stroke may carry brush settings as a fourth entry, applied before it is drawn (e.g. { wing: 'comb' })
  const node = t.BR.wingNode(t.font.brushes.find(b => b.id === 'wingblade'));
  Object.assign(node.params, opts.set || {});
  for (const [kind, pts, w, cfg] of set.strokes.slice(0, opts.count || 99)) { if (cfg) Object.assign(node.params, cfg); draw(kind, pts, w); }
  t.ui.wing = ''; t.ui.neg = false;
  const m = t.font.metrics, k = opts.k || 56;
  document.getElementById('tov')?.remove();
  const c = document.createElement('canvas'); c.id = 'tov'; c.width = adv * k; c.height = (m.ascent + m.descent) * k;
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#000;width:100vw;height:100vh;object-fit:contain';
  const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.translate(0, m.ascent * k); x.scale(k, k); x.fillStyle = '#6f9bff'; x.fill(t.gpath(69).p, 'nonzero');
  if (!opts.quiet) document.body.appendChild(c);
  return { msPerEvent: times, strokes: g().strokes.map(s => [s.kind || 'lance', s.fl ? 'mirrored' : '', s.pts.slice(0, 2), s.pts.slice(-2)]) };
};
