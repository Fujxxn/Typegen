/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): object operations as Blender's. Ctrl J joins the selected
   objects into the active one; Ctrl A applies Location / Rotation / Scale / All transforms / Rotation & Scale (the shape
   is moved into the object's data and that part of its transform reset); Set Origin: Origin to Geometry, Origin to 3D
   Cursor, Geometry to Origin; Convert to Mesh (an object made from a layer stops following it; its modifiers are
   applied). Join and the transform operations work on the shape before its modifiers, as Blender's. Shares one scope with
   the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- affine maths (column-major 4 x 4, as TGGL3D.modelMatrix) ---------------- */
function f3dAffInv(M) {
  const a = M[0], b = M[1], c = M[2], d = M[4], e = M[5], f = M[6], g = M[8], h = M[9], i = M[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const k = 1 / det;
  const R = [A * k, (c * h - b * i) * k, (b * f - c * e) * k, B * k, (a * i - c * g) * k, (c * d - a * f) * k, C * k, (b * g - a * h) * k, (a * e - b * d) * k];
  const t = [M[12], M[13], M[14]], it = [0, 1, 2].map(r => -(R[r] * t[0] + R[3 + r] * t[1] + R[6 + r] * t[2]));
  return new Float64Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, it[0], it[1], it[2], 1]);
}
const f3dAffMul = (A, B) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k * 4 + r] * B[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const f3dAffPt = (M, p) => [0, 1, 2].map(r => M[r] * p[0] + M[4 + r] * p[1] + M[8 + r] * p[2] + M[12 + r]);
// the shape of o carried through M (normals through M's inverse-transpose); flat-shaded shapes keep their flat look
function f3dBake(o, M, evaluated) {
  const g0 = evaluated ? TGGL3D.geometry(o) : TGGL3D.baseGeometry(o), g = o.smooth ? g0 : TGGL3D.flatten(g0), P = g.pos, N = g.nrm, inv = f3dAffInv(M);
  const pos = new Array(P.length), nrm = new Array(N.length), flip = inv && (M[0] * (M[5] * M[10] - M[6] * M[9]) - M[4] * (M[1] * M[10] - M[2] * M[9]) + M[8] * (M[1] * M[6] - M[2] * M[5])) < 0;
  for (let v = 0; v < P.length; v += 3) {
    const p = f3dAffPt(M, [P[v], P[v + 1], P[v + 2]]);
    pos[v] = +p[0].toFixed(5); pos[v + 1] = +p[1].toFixed(5); pos[v + 2] = +p[2].toFixed(5);
    let n = inv ? [0, 1, 2].map(r => inv[r * 4] * N[v] + inv[r * 4 + 1] * N[v + 1] + inv[r * 4 + 2] * N[v + 2]) : [N[v], N[v + 1], N[v + 2]];
    const l = Math.hypot(...n) || 1; n = n.map(x => +(x / l).toFixed(4));
    nrm[v] = n[0]; nrm[v + 1] = n[1]; nrm[v + 2] = n[2];
  }
  const idx = Array.from(g.idx);
  if (flip) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2], idx[t + 1]];
  return g.uv ? { pos, nrm, idx, uv: Array.from(g.uv, v => +v.toFixed(5)) } : { pos, nrm, idx };
}
function f3dToMesh(o, mesh) {
  o.type = 'mesh'; o.mesh = mesh; o.smooth = true;
  delete o.src;
}
const f3dTRS = (pos, rot, scale) => TGGL3D.modelMatrix({ pos, rot, scale });

/* ---------------- Join, Apply, Set Origin, Convert ---------------- */
function f3dJoin() {
  const l = f3dLayer(), os = f3dSelObjs(), a = l && l.scene.objects.find(o => o.id === F3D.active && F3D.sel.has(o.id));
  if (!a) return f3dHint('Join needs an active object: click the one to join into last');
  if (os.length < 2) return f3dHint('Select two or more objects to join');
  checkpoint();
  const L = f3dLayer(), A = L.scene.objects.find(o => o.id === a.id), Ainv = f3dAffInv(TGGL3D.modelMatrix(A));
  if (!Ainv) return f3dHint('The active object has no size: it cannot take the others');
  const parts = L.scene.objects.filter(o => F3D.sel.has(o.id)), pos = [], nrm = [], idx = [];
  for (const o of parts) {
    const m = f3dBake(o, f3dAffMul(Ainv, TGGL3D.modelMatrix(o))), base = pos.length / 3;
    pos.push(...m.pos); nrm.push(...m.nrm); for (const i of m.idx) idx.push(i + base);
  }
  f3dToMesh(A, { pos, nrm, idx });
  L.scene.objects = L.scene.objects.filter(o => o === A || !F3D.sel.has(o.id));
  F3D.sel = new Set([A.id]); F3D.active = A.id;
  f3dChanged();
}
function f3dApply(what) {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dLayer().scene.objects) {
    if (!F3D.sel.has(o.id)) continue;
    const pos = what.loc ? [0, 0, 0] : o.pos.slice(), rot = what.rot ? [0, 0, 0, 1] : o.rot.slice(), scale = what.scale ? [1, 1, 1] : o.scale.slice();
    const inv = f3dAffInv(f3dTRS(pos, rot, scale));
    if (!inv) continue;
    f3dToMesh(o, f3dBake(o, f3dAffMul(inv, TGGL3D.modelMatrix(o))));
    o.pos = pos; o.rot = rot; o.scale = scale;
  }
  f3dChanged();
}
function f3dOrigin(mode) {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dLayer().scene.objects) {
    if (!F3D.sel.has(o.id)) continue;
    const M = TGGL3D.modelMatrix(o), inv = f3dAffInv(M);
    if (!inv) continue;
    const P = TGGL3D.geometry(o).pos;
    let c;
    if (mode === 'cursor') c = f3dAffPt(inv, f3dCursor());
    else { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let v = 0; v < P.length; v += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[v + k]); mx[k] = Math.max(mx[k], P[v + k]); } c = mn.map((v, k) => (v + mx[k]) / 2); }
    if (c.every(v => Math.abs(v) < 1e-9)) continue;
    const shift = f3dTRS([-c[0], -c[1], -c[2]], [0, 0, 0, 1], [1, 1, 1]);
    f3dToMesh(o, f3dBake(o, shift));
    o.pos = f3dAffPt(M, c);
  }
  f3dChanged();
}
function f3dGeometryToOrigin() {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dLayer().scene.objects) {
    if (!F3D.sel.has(o.id)) continue;
    const P = TGGL3D.geometry(o).pos, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < P.length; v += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[v + k]); mx[k] = Math.max(mx[k], P[v + k]); }
    const c = mn.map((v, k) => (v + mx[k]) / 2);
    if (c.every(v => Math.abs(v) < 1e-9)) continue;
    f3dToMesh(o, f3dBake(o, f3dTRS([-c[0], -c[1], -c[2]], [0, 0, 0, 1], [1, 1, 1])));
  }
  f3dChanged();
}
function f3dConvert() {
  const live = o => o.type !== 'mesh' || o.src || (o.mods && o.mods.length);
  const os = f3dSelObjs().filter(live);
  if (!os.length) return f3dHint('The selection is already plain meshes');
  checkpoint();
  for (const o of f3dLayer().scene.objects) if (F3D.sel.has(o.id) && live(o)) { f3dToMesh(o, f3dBake(o, f3dTRS([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]), true)); delete o.mods; }
  f3dChanged();
}
function f3dApplyMenu() {
  const r = F3D.el.getBoundingClientRect();
  openPop([
    { label: 'Location', run: () => f3dApply({ loc: true }) },
    { label: 'Rotation', run: () => f3dApply({ rot: true }) },
    { label: 'Scale', run: () => f3dApply({ scale: true }) },
    { label: 'All Transforms', run: () => f3dApply({ loc: true, rot: true, scale: true }) },
    { label: 'Rotation & Scale', run: () => f3dApply({ rot: true, scale: true }) },
  ], r.left + F3D.last[0], r.top + F3D.last[1]);
}
function f3dOriginMenu(x, y) {
  const r = F3D.el.getBoundingClientRect();
  openPop([
    { label: 'Geometry to Origin', run: f3dGeometryToOrigin },
    { label: 'Origin to Geometry', run: () => f3dOrigin('bounds') },
    { label: 'Origin to 3D Cursor', run: () => f3dOrigin('cursor') },
  ], x ?? r.left + F3D.last[0], y ?? r.top + F3D.last[1]);
}

F3D_PLUGINS.push({
  key(e) {
    if (F3D.modal || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
    const k = e.key.toLowerCase();
    if (k === 'j') { f3dJoin(); return true; }
    if (k === 'a') { f3dApplyMenu(); return true; }
    return false;
  },
  menu() {
    const has = f3dSelObjs().length > 0;
    return [
      { label: 'Join', kbd: 'Ctrl J', disabled: f3dSelObjs().length < 2, run: f3dJoin },
      { label: 'Apply', kbd: 'Ctrl A', more: true, disabled: !has, run: f3dApplyMenu },
      { label: 'Set Origin', more: true, disabled: !has, run: () => f3dOriginMenu() },
      { label: 'Convert to Mesh', disabled: !has, run: f3dConvert },
    ];
  },
});
