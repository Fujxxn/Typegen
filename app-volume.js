/* Typegen app: Volume, a modifier in the Effects stack (app-stack.js) that gives a drawing or text layer real depth,
   outside 3D frames: everything above it in the stack is traced, extruded with a round bevel (Blender's text / curve
   extrude, mesh3d.js) and turned in 3D (volume.js). The front keeps the layer's own pixels (a brush's grain, a font's
   colours); sides and bevel take the side colour (the face's own, darker, by default), lit by the modifier's light.
   Modifiers after it work on the solid shape (a Drop Shadow under it, a Material over it).
   Data: a stack entry { type: 'volume', on, v: TGVolume.clean(...) } (cleanStackList in app.js).
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the Volume modifier ---------------- */
const VOL_ICON = '<path d="M3 5.5l5-3 5 3v5l-5 3-5-3z"/><path d="M3 5.5l5 3 5-3M8 8.5v5"/>';
// the traced and extruded mesh, kept by the shape and the settings that change it (a turn or a light reuses it)
const VOL_MESH = new Map();
function volMesh(data, w, h, v, k) {
  const key = stkSig(data) + '|' + w + 'x' + h + '|' + v.depth + '|' + v.bevel + '|' + v.round + (fxLive.on ? '|q' : '');
  if (VOL_MESH.has(key)) { const m = VOL_MESH.get(key); VOL_MESH.delete(key); VOL_MESH.set(key, m); return m; }
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
  const m = TGVolume.mesh(alpha, w, h, v, fxLive.on ? 320 : 900);
  VOL_MESH.set(key, m);
  while (VOL_MESH.size > 6) VOL_MESH.delete(VOL_MESH.keys().next().value);
  return m;
}
// one pass (stkLookPass): RGBA crop -> { canvas, ox, oy }, or null (nothing to extrude, or no WebGL2: the layer as it was)
function volPass(data, w, h, s, k) {
  const v = TGVolume.clean(s.v), m = volMesh(data, w, h, v, k);
  if (!m) return null;
  const r = TGVolume.render(m, data, w, h, v);
  if (!r) return null;
  if (r.k === 1) return { canvas: r.canvas, ox: r.ox, oy: r.oy };
  const c = stkCanvas(r.canvas.width / r.k, r.canvas.height / r.k);      // (drawn smaller than asked: stretched back)
  c.getContext('2d').drawImage(r.canvas, 0, 0, c.width, c.height);
  return { canvas: c, ox: r.ox / r.k, oy: r.oy / r.k };
}
// how far it reaches past the shape (units): turned and seen in perspective, a deep shape grows past its own box, by
// about its depth (a share of its larger side) and a little more for the perspective
function volReach(s, l) {
  let b = null; try { b = l && (l.kind === 'ink' || l.kind === 'text') ? ownBounds(l) : (l && l.w ? [0, 0, l.w, l.h] : null); } catch (e) { /* no bounds: a guess */ }
  const v = TGVolume.clean(s.v), S = b ? Math.max(b[2] - b[0], b[3] - b[1]) : 10;
  return S * (0.06 + v.depth / 100 * 0.75 + v.persp / 100 * 0.15);
}
// ready-made looks: a click sets the angles and depth
const VOL_LOOKS = [
  ['Front', { tilt: 0, turn: 0, persp: 0 }],
  ['Three quarter', { tilt: 18, turn: -24, persp: 35 }],
  ['From below', { tilt: -28, turn: 16, persp: 45 }],
  ['Side on', { tilt: 6, turn: -58, persp: 30 }],
  ['Deep block', { depth: 60, bevel: 2, round: 1, tilt: 22, turn: -30, persp: 50 }],
  ['Soft pillow', { depth: 14, bevel: 7, round: 6, tilt: 12, turn: -14, persp: 25 }],
];
function volRows(l, s) {
  s.v = TGVolume.clean(s.v);
  const v = s.v, live = () => { fxRev++; };
  const sl = (icon, title, key, lo, hi, unit) => pSlider(icon, title, lo, hi, 1, () => Math.round(v[key]), x => { v[key] = x; live(); }, x => x + unit);
  const looks = mk('div', { className: 'ly-tools vol-looks' });
  for (const [name, set] of VOL_LOOKS) looks.append(mk('button', { type: 'button', className: 'ly-chip', textContent: name, title: 'Look: ' + name, onclick: () => { checkpoint(); Object.assign(v, set); stkChanged(); stkFill(); } }));
  return [looks,
    sl('size', 'Depth: how deep the shape goes, in % of its larger side', 'depth', 0, 200, '%'),
    sl('width', 'Bevel: the rounded edge, in % of its larger side', 'bevel', 0, 30, '%'),
    sl('leading', 'Bevel steps: how round the edge is (0: a flat chamfer)', 'round', 0, 8, ''),
    sl('turns', 'Tilt: turned about the across axis, top away or toward you', 'tilt', -89, 89, '°'),
    sl('turns', 'Turn: turned about the up axis, left or right side toward you', 'turn', -89, 89, '°'),
    sl('size', 'Perspective: 0 is flat (orthographic), more is a closer camera', 'persp', 0, 100, '%'),
    sl('turns', 'Light angle (as Photoshop\'s: 135° is from the top left)', 'light', -180, 180, '°'),
    sl('leading', 'Light height: 90° straight on, lower rakes across the sides', 'height', 0, 90, '°'),
    sl('opacity', 'Shine: the highlight on the bevel and sides', 'shine', 0, 100, '%'),
    pRow('colour', 'Side colour (off: the face\'s own colour, darker)',
      pToggle('fx', 'Own side colour: off uses the face\'s own colour, darker', () => !!v.side, x => { v.side = x ? '#3a3a3a' : ''; fxRev++; stkFill(); }),
      ...(v.side ? [pColor(() => v.side, x => { v.side = x; live(); }, 'Side colour')] : [])),
  ];
}
