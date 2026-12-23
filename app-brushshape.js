/* Typegen app: brush shapes. Any layer's outline (a shape, a drawing, a word, a picture's cut-out) saved as a brush shape
   (font.brushShapes = [{ id, name, rings }], saved with the project, at most 64; rings in the shape's own units: its long
   side along x from 0 to 1, centred on y = 0), and a brush made from one: stroke → Shape along stroke (artbrush.js, the
   rings copied into the node, so deleting the library entry or pasting into another project never changes the brush) →
   output. Its strokes are ordinary strokes: a Volume By stroke makes each one a piece (app-pieces.js).
   Reached from a layer's right-click menu (Save as brush shape, Make a brush from this shape) and the node editor's
   Shape along stroke card (a picker of the saved shapes).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

// a brush shape's rings checked (as the node's own param) and the library read from a project file
const bsClean = list => (Array.isArray(list) ? list : []).slice(-64).map(e => {
  const rings = e && TGArtBrush.cleanShape(e.rings);
  return rings ? { id: typeof e.id === 'string' && /^[\w-]{1,24}$/.test(e.id) ? e.id : 'bs' + Math.random().toString(36).slice(2, 8), name: String(e.name || 'Shape').slice(0, 40), rings } : null;
}).filter(Boolean);
// a layer's outline: painted plain on a canvas of its own, traced (y up), up to four rings, normalised (long side along x)
function bsOutline(l) {
  if (!l || l.kind === 'frame3d') return null;
  const b = layerBox(l);
  if (!b || !(b[2] > b[0]) || !(b[3] > b[1])) return null;
  const bw = b[2] - b[0], bh = b[3] - b[1], k = 320 / Math.max(bw, bh), W = Math.ceil(bw * k) + 8, H = Math.ceil(bh * k) + 8, c = stkCanvas(W, H);
  const g = c.getContext('2d', { willReadFrequently: true }); g.translate(4 - b[0] * k, 4 - b[1] * k); g.scale(k, k);
  const was = fxNoFx;
  try { fxNoFx = true; paintLayer(g, l, true, true); } catch (e) { return null; } finally { fxNoFx = was; }
  const d = g.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  const tr = TGVolume.trace(a, W, H);
  if (!tr || !tr.even.length) return null;
  let rings = tr.even.map(r => r.map(([x, y]) => [x, y])).sort((p, q) => Math.abs(bsArea(q)) - Math.abs(bsArea(p))).slice(0, 4);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (y1 - y0 > x1 - x0) { rings = rings.map(r => r.map(([x, y]) => [y, -x])); [x0, y0, x1, y1] = [y0, -x1, y1, -x0]; }      // (upright: turned so its long side runs along the stroke)
  const L = Math.max(x1 - x0, 1e-9), cy = (y0 + y1) / 2;
  return TGArtBrush.cleanShape(rings.map(r => r.map(([x, y]) => [(x - x0) / L, (y - cy) / L])));
}
const bsArea = P => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
// the layer's outline into the library (one undo step); the entry, or null when it has none
function bsSave(l, step = true) {
  const rings = bsOutline(l);
  if (!rings) { toast('This layer has no outline to save'); return null; }
  if (step) checkpoint();
  const e = { id: 'bs' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5), name: (l.name || 'Shape').slice(0, 40), rings };
  font.brushShapes = [...(font.brushShapes || []), e].slice(-64);
  scheduleSave(); toast(`Saved “${e.name}” as a brush shape`);
  return e;
}
// a brush drawing the shape along each stroke, added and taken in hand (one undo step)
function bsMakeBrush(e, step = true) {
  if (!e || !e.rings) return null;
  if (step) checkpoint();
  const id = 'shape-' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
  const b = { id, name: e.name + ' brush', nodes: [{ id: 'n1', type: 'stroke', x: 20, y: 60, params: {} }, { id: 'n2', type: 'shapeAlong', x: 220, y: 60, params: { shape: e.rings.map(r => r.map(p => p.slice())), width: 1, mode: 'stretch', flip: 'no', taper: 0 } }, { id: 'n3', type: 'output', x: 420, y: 60, params: {} }],
    links: [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3' }] };
  font.brushes.push(b);
  ui.nib = 'brush:' + id; setTool('brush');
  if (typeof nodeUI !== 'undefined' && nodeUI.refresh) nodeUI.refresh();
  scheduleSave(); toast(`Made the brush “${b.name}”: draw to lay the shape along your strokes`);
  return b;
}
// the right-click rows for a layer
const bsRows = l => (l && l.kind !== 'frame3d' ? [{ label: 'Save as brush shape', fold: 'Brush shape', run: () => bsSave(l) },
  { label: 'Make a brush from this shape', fold: 'Brush shape', run: () => { if (!bsOutline(l)) return toast('This layer has no outline to save'); checkpoint(); bsMakeBrush(bsSave(l, false), false); } }] : []);
