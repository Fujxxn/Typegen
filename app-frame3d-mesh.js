/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): Object Mode and Edit Mode, as Blender's. Tab (or the mode
   button at the left of the frame's header) takes the active object into Edit Mode: a primitive becomes a mesh, vertices
   at one place are welded and flat neighbours make one face (TGMeshEdit, meshedit.js). 1 / 2 / 3 pick vertex, edge or
   face select; click, Shift click (toggle), drag a box (Shift adds, Ctrl takes away), A / Alt A / Ctrl I, Ctrl L linked.
   G / R / S and the gizmo work on the selected vertices (the Move / Rotate / Scale of app-frame3d-edit.js, handed one
   stand-in per vertex through modalItems / modalSync / modalEnd); E extrudes (faces along their normal), Shift D
   duplicates faces, X deletes (Vertices / Edges / Faces), M merges (At Center / At Cursor), Alt Z X-ray. The vertices,
   edges and faces are drawn on a layer of their own over the frame. Shares one scope with the other app files. */

let f3dMeMode = 'vert';      // the select mode last used (kept between objects and frames)
// Typegen's colours on its dark view: unselected wires and points light, the selection in Typegen blue (Blender: orange)
const F3D_ME_COL = { edge: 'rgba(232, 232, 236, 0.55)', sel: '#0d99ff', face: 'rgba(13, 153, 255, 0.22)', vert: '#e8e8ec' };
const f3dMeOn = () => !!(F3D && F3D.me);
function f3dMeObj() {
  const l = f3dLayer();
  return l && F3D.me ? l.scene.objects.find(o => o.id === F3D.me.id && o.type === 'mesh' && o.mesh) || null : null;
}
function f3dMeTopo(o) {
  const me = F3D.me, m = o.mesh;
  if (me.topoIdx !== m.idx || me.topoFg !== m.fg) {
    me.topo = TGMeshEdit.topo(m); me.topoIdx = m.idx; me.topoFg = m.fg;
    me.topo.closed = [...me.topo.edgeMap.values()].every(e => e.tris.length === 2);      // (an open mesh is seen from both sides)
  }
  return me.topo;
}
const f3dMeWorld = (o, M, i) => { const P = o.mesh.pos, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return [0, 1, 2].map(k => M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k]); };
function f3dMeLocal(o, p) {
  const r = TGGL3D.qApply([-o.rot[0], -o.rot[1], -o.rot[2], o.rot[3]], [p[0] - o.pos[0], p[1] - o.pos[1], p[2] - o.pos[2]]);
  return r.map((v, k) => v / (o.scale[k] || 1e-9));
}

/* ---------------- going in and out ---------------- */
function f3dMeEnter() {
  if (!F3D || F3D.me) return;
  const l = f3dLayer();
  let o = l && (l.scene.objects.find(x => x.id === F3D.active && F3D.sel.has(x.id)) || f3dSelObjs()[0]);
  if (!o || o.hidden) { const why = 'Select an object to edit: click it, then Tab'; toast(why); return f3dHint(why); }      // (on the page: the line at the foot was not seen)
  const tris = o.type === 'mesh' ? (o.mesh.idx || []).length / 3 : TGGL3D.mesh(o.type).idx.length / 3;
  if (tris > 60000) { const why = `“${o.name}” has ${Math.round(tris).toLocaleString('en-US')} triangles: Edit Mode takes up to 60,000`; toast(why, 5000); return f3dHint(why); }      // (the line at the frame's foot, or the status bar, alone was not seen)
  const ready = o.type === 'mesh' && !o.src && !o.mesh.nrm && Array.isArray(o.mesh.fg) && o.mesh.fg.length === o.mesh.idx.length / 3;
  if (!ready) {      // a primitive becomes a mesh; a mesh is welded and gets its faces (one undo step)
    checkpoint();
    o = f3dLayer().scene.objects.find(x => x.id === o.id);
    const src = o.type === 'mesh' ? o.mesh : (g => ({ pos: Array.from(g.pos), idx: Array.from(g.idx) }))(TGGL3D.mesh(o.type));
    const m = TGMeshEdit.weld({ pos: src.pos, idx: src.idx, ...(src.uv ? { uv: src.uv } : {}), ...(src.fg && !src.nrm ? { fg: src.fg } : {}) });
    if (o.type === 'mesh' && src.nrm && o.smooth) delete o.smooth;      // (its own normals had the hard edges; welded, it shades flat)
    if (o.src) { delete o.src; toast('Edit Mode: the object no longer follows its layer'); }
    o.type = 'mesh'; o.mesh = m;
  }
  F3D.me = { id: o.id, sel: new Set(Array.from({ length: o.mesh.pos.length / 3 }, (_, i) => i)), xray: false };
  F3D.sel = new Set([o.id]); F3D.active = o.id;
  f3dChanged(!ready);
}
function f3dMeLeave() {
  if (!F3D || !F3D.me) return;
  if (F3D.modal) f3dModalEnd(true);
  if (F3D.me.box && F3D.me.box.div) F3D.me.box.div.remove();
  F3D.me = null;
  f3dChanged(false);
}
const f3dMeToggle = () => f3dMeOn() ? f3dMeLeave() : f3dMeEnter();
function f3dMeSetMode(mode) {
  const o = f3dMeObj();
  f3dMeMode = mode;
  if (o) F3D.me.sel = TGMeshEdit.flush(o.mesh, F3D.me.sel, mode);
  f3dChanged(false);
}

/* ---------------- what is seen ---------------- */
// every vertex on screen, which triangles face the viewer and what stands behind the surface (X-ray and wireframe: all is seen)
function f3dMeView(o) {
  const cam = F3D.cam, M = TGGL3D.modelMatrix(o), n = o.mesh.pos.length / 3, W = new Array(n), S = new Float32Array(n * 2), on = new Uint8Array(n);
  for (let i = 0; i < n; i++) { W[i] = f3dMeWorld(o, M, i); const s = TGCam3D.toScreen(cam, W[i]); if (s) { S[i * 2] = s[0]; S[i * 2 + 1] = s[1]; on[i] = 1; } }
  const t = f3dMeTopo(o), I = o.mesh.idx, T = I.length / 3, front = new Uint8Array(T), all = F3D.me.xray || F3D.shading === 'wire';
  const ray = TGCam3D.rayAt(cam, cam.w / 2, cam.h / 2);
  for (let tr = 0; tr < T; tr++) {
    if (all || !t.closed) { front[tr] = 1; continue; }      // (an open mesh is seen from both sides)
    const a = W[I[tr * 3]], b = W[I[tr * 3 + 1]], c = W[I[tr * 3 + 2]];
    const nn = v3cross(v3sub(b, a), v3sub(c, a)), toEye = cam.ortho ? v3mul(ray.dir, -1) : v3sub(ray.from, a);
    front[tr] = v3dot(nn, toEye) > 0 ? 1 : 0;
  }
  const vis = new Uint8Array(n), v = { W, S, on, front, vis, t, all };
  if (!all) f3dMeDepth(o, v);
  for (let i = 0; i < n; i++) vis[i] = on[i] && (all || (t.vertTris[i].some(x => front[x]) && v.seen(S[i * 2], S[i * 2 + 1], v.D[i]))) ? 1 : 0;
  return v;
}
// Which triangle is nearest at every pixel (v.top, -1 none), drawn here in numbers: front faces alone leave the points in a
// hollow, or on a part behind another, on show. v.seen(x, y, depth): nothing of the mesh stands before that place.
// (Depths are kept as K / depth, straight across the screen in perspective; seen from nowhere near, the depth itself)
function f3dMeDepth(o, v) {
  const { cam } = F3D, w = Math.max(1, Math.ceil(cam.w)), h = Math.max(1, Math.ceil(cam.h)), { W, S, on, front } = v, I = o.mesh.idx, n = W.length, V = cam.view, me = F3D.me;
  if (!me.top || me.top.length !== w * h) { me.top = new Int32Array(w * h); me.near = new Float32Array(w * h); }
  const top = me.top.fill(-1), near = me.near.fill(-Infinity), D = v.D = new Float64Array(n), Q = new Float64Array(n), q = cam.ortho ? d => -d : d => 1 / d;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const p = W[i], d = D[i] = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]); Q[i] = q(d); if (on[i]) { if (d < lo) lo = d; if (d > hi) hi = d; } }
  const eps = Math.max(1e-6, (hi - lo) * 1e-3);
  for (let tr = 0; tr < front.length; tr++) {
    const a = I[tr * 3], b = I[tr * 3 + 1], c = I[tr * 3 + 2];
    if (!front[tr] || !on[a] || !on[b] || !on[c]) continue;
    const ax = S[a * 2], ay = S[a * 2 + 1], bx = S[b * 2] - ax, by = S[b * 2 + 1] - ay, cx = S[c * 2] - ax, cy = S[c * 2 + 1] - ay, det = bx * cy - by * cx;
    if (Math.abs(det) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx) - 0.5)), x1 = Math.min(w - 1, Math.floor(ax + Math.max(0, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy) - 0.5)), y1 = Math.min(h - 1, Math.floor(ay + Math.max(0, by, cy) - 0.5));
    const qb = Q[b] - Q[a], qc = Q[c] - Q[a];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, e = (px * cy - py * cx) / det, g = (bx * py - by * px) / det;
      if (e < 0 || g < 0 || e + g > 1) continue;
      const z = Q[a] + qb * e + qc * g, k = y * w + x;
      if (z > near[k]) { near[k] = z; top[k] = tr; }
    }
  }
  v.top = top; v.w = w; v.h = h;
  v.seen = (x, y, d) => {
    const X = Math.floor(x), Y = Math.floor(y), lim = q(d - eps);
    if (X < 0 || Y < 0 || X >= w || Y >= h) return true;
    let round = true;      // (every pixel round it has something wholly before it)
    for (let j = Y - 1; j <= Y + 1; j++) for (let i = X - 1; i <= X + 1; i++) {
      const tr = i < 0 || j < 0 || i >= w || j >= h ? -1 : top[j * w + i];
      if (tr < 0) { round = false; continue; }
      const a = I[tr * 3], b = I[tr * 3 + 1], c = I[tr * 3 + 2];
      if (Math.max(D[a], D[b], D[c]) >= d - eps) round = false;
      // right over the place itself, and nearer
      const ax = S[a * 2], ay = S[a * 2 + 1], bx = S[b * 2] - ax, by = S[b * 2 + 1] - ay, cx = S[c * 2] - ax, cy = S[c * 2 + 1] - ay, det = bx * cy - by * cx, e = ((x - ax) * cy - (y - ay) * cx) / det, g = (bx * (y - ay) - by * (x - ax)) / det;
      if (e > 1e-4 && g > 1e-4 && e + g < 0.9999 && Q[a] + (Q[b] - Q[a]) * e + (Q[c] - Q[a]) * g > lim) return false;
    }
    return !round;
  };
  // a place on the edge from a to b, u of the way across the screen
  v.edgeSeen = (e, u) => { const z = Q[e.a] + (Q[e.b] - Q[e.a]) * u; return v.seen(S[e.a * 2] + (S[e.b * 2] - S[e.a * 2]) * u, S[e.a * 2 + 1] + (S[e.b * 2 + 1] - S[e.a * 2 + 1]) * u, cam.ortho ? -z : 1 / z); };
  v.faceSeen = f => { let d = 0; for (const i of f.verts) d += D[i]; const c = f3dMeFaceXY(f, S, on); return !!c && v.seen(c[0], c[1], d / f.verts.length); };
}
function f3dMeCanvas() {
  if (F3D.meCv && F3D.meCv.isConnected) return F3D.meCv;
  const c = document.createElement('canvas');
  c.className = 'f3d-mesh';
  Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 });
  F3D.el.insertBefore(c, F3D.el.firstChild);
  return (F3D.meCv = c);
}
function f3dMeDraw() {
  if (!F3D) return;
  const o = f3dMeObj();
  if (!o && !F3D.meCv) return;
  const c = f3dMeCanvas(), cam = F3D.cam, k = window.devicePixelRatio || 1, w = Math.max(1, Math.round(cam.w * k)), h = Math.max(1, Math.round(cam.h * k));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  if (!o) return;
  g.setTransform(k, 0, 0, k, 0, 0);
  const v = f3dMeView(o), { S, on, front, vis, t } = v, sel = F3D.me.sel, I = o.mesh.idx, mode = f3dMeMode;
  const xy = i => [S[i * 2], S[i * 2 + 1]];
  g.fillStyle = F3D_ME_COL.face;
  if (!v.all && sel.size) {      // (what is seen of the selected faces, pixel by pixel)
    const lit = new Set(t.faces.filter(f => f.verts.every(x => sel.has(x))).flatMap(f => f.tris));
    if (lit.size) {
      const im = new ImageData(v.w, v.h), px = new Uint32Array(im.data.buffer), s = (F3D.meFill = F3D.meFill || document.createElement('canvas'));
      const [R, G, B, A] = F3D_ME_COL.face.match(/[\d.]+/g).map(Number), ink = (Math.round(A * 255) << 24 | B << 16 | G << 8 | R) >>> 0;
      for (let i = 0; i < px.length; i++) if (v.top[i] >= 0 && lit.has(v.top[i])) px[i] = ink;
      s.width = v.w; s.height = v.h; s.getContext('2d').putImageData(im, 0, 0); g.drawImage(s, 0, 0);
    }
  } else for (const f of t.faces) {
    if (!f.verts.every(x => sel.has(x))) continue;
    g.beginPath();
    for (const tr of f.tris) {
      if (!front[tr] || ![0, 1, 2].every(j => on[I[tr * 3 + j]])) continue;
      g.moveTo(...xy(I[tr * 3])); g.lineTo(...xy(I[tr * 3 + 1])); g.lineTo(...xy(I[tr * 3 + 2])); g.closePath();
    }
    g.fill();
  }
  g.lineWidth = 1.2; g.lineCap = 'round';
  for (const pass of [false, true]) {
    g.strokeStyle = pass ? F3D_ME_COL.sel : F3D_ME_COL.edge;
    g.beginPath();
    for (const e of t.edges) {
      if (!on[e.a] || !on[e.b] || !(v.all || e.tris.some(x => front[x]))) continue;
      if ((sel.has(e.a) && sel.has(e.b)) !== pass) continue;
      if (v.all) { g.moveTo(...xy(e.a)); g.lineTo(...xy(e.b)); continue; }
      const ax = S[e.a * 2], ay = S[e.a * 2 + 1], bx = S[e.b * 2] - ax, by = S[e.b * 2 + 1] - ay, n = Math.max(1, Math.min(200, Math.round(Math.hypot(bx, by) / 4)));      // (only the pieces nothing stands before)
      for (let i = 0, from = -1; i <= n; i++) {
        const see = i < n && v.edgeSeen(e, (i + 0.5) / n);
        if (see && from < 0) from = i;
        if (!see && from >= 0) { g.moveTo(ax + bx * from / n, ay + by * from / n); g.lineTo(ax + bx * i / n, ay + by * i / n); from = -1; }
      }
    }
    g.stroke();
  }
  if (mode === 'vert') {
    for (let i = 0; i < S.length / 2; i++) {
      if (!vis[i]) continue;
      g.fillStyle = sel.has(i) ? F3D_ME_COL.sel : F3D_ME_COL.vert;
      g.fillRect(S[i * 2] - 2, S[i * 2 + 1] - 2, 4, 4);
    }
  } else if (mode === 'face') {
    for (const f of t.faces) {
      if (!f.tris.some(x => front[x]) || !(v.all || v.faceSeen(f))) continue;
      const cxy = f3dMeFaceXY(f, S, on);
      if (!cxy) continue;
      g.fillStyle = f.verts.every(x => sel.has(x)) ? F3D_ME_COL.sel : F3D_ME_COL.vert;
      g.fillRect(cxy[0] - 1.5, cxy[1] - 1.5, 3, 3);
    }
  }
}
function f3dMeFaceXY(f, S, on) {
  if (!f.verts.every(i => on[i])) return null;
  let x = 0, y = 0;
  for (const i of f.verts) { x += S[i * 2]; y += S[i * 2 + 1]; }
  return [x / f.verts.length, y / f.verts.length];
}
function f3dMeText() {
  const o = f3dMeObj();
  if (!o || F3D.modal) return;
  const t = f3dMeTopo(o), sel = F3D.me.sel, n = o.mesh.pos.length / 3;
  const fs = TGMeshEdit.selFaces(t, sel).length, es = TGMeshEdit.selEdges(t, sel).length;
  F3D.text.textContent = `Edit Mode · ${o.name} · Verts ${sel.size}/${n} · Edges ${es}/${t.edges.length} · Faces ${fs}/${t.faces.length}${F3D.me.xray ? ' · X-ray' : ''}`;
  if (F3D.id === M3D_ID) statusSoon();
}

/* ---------------- selecting ---------------- */
function f3dMeHit(o, xy) {
  const v = f3dMeView(o), { S, vis, t } = v, d2 = (x, y) => (x - xy[0]) ** 2 + (y - xy[1]) ** 2;
  if (f3dMeMode === 'vert') {
    let best = null, bd = 12 * 12;
    for (let i = 0; i < S.length / 2; i++) if (vis[i]) { const d = d2(S[i * 2], S[i * 2 + 1]); if (d < bd) { bd = d; best = [i]; } }
    return best;
  }
  if (f3dMeMode === 'edge') {
    let best = null, bd = 9 * 9;
    for (const e of t.edges) {
      if (!v.on[e.a] || !v.on[e.b] || !(v.all || e.tris.some(x => v.front[x]))) continue;
      const ax = S[e.a * 2], ay = S[e.a * 2 + 1], bx = S[e.b * 2], by = S[e.b * 2 + 1], L = (bx - ax) ** 2 + (by - ay) ** 2;
      const u = L > 0 ? Math.max(0, Math.min(1, ((xy[0] - ax) * (bx - ax) + (xy[1] - ay) * (by - ay)) / L)) : 0;
      const d = d2(ax + (bx - ax) * u, ay + (by - ay) * u);
      if (d < bd && (v.all || v.edgeSeen(e, u))) { bd = d; best = [e.a, e.b]; }
    }
    return best;
  }
  const ray = TGCam3D.rayAt(F3D.cam, xy[0], xy[1]), I = o.mesh.idx, W = v.W;      // faces: the nearest one under the pointer
  let bt = Infinity, bf = -1;
  for (let tr = 0; tr < I.length / 3; tr++) {
    const a = W[I[tr * 3]], e1 = v3sub(W[I[tr * 3 + 1]], a), e2 = v3sub(W[I[tr * 3 + 2]], a), p = v3cross(ray.dir, e2), det = v3dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s = v3sub(ray.from, a), u = v3dot(s, p) / det;
    if (u < 0 || u > 1) continue;
    const q = v3cross(s, e1), w = v3dot(ray.dir, q) / det;
    if (w < 0 || u + w > 1) continue;
    const tt = v3dot(e2, q) / det;
    if (tt > 1e-6 && tt < bt) { bt = tt; bf = t.fg[tr]; }
  }
  const f = bf >= 0 && t.faces.find(x => x.id === bf);
  return f ? f.verts.slice() : null;
}
function f3dMeClick(xy, e) {
  const o = f3dMeObj(), me = F3D.me, hit = f3dMeHit(o, xy);
  if (e.shiftKey) {
    if (!hit) return;
    if (hit.every(i => me.sel.has(i))) for (const i of hit) me.sel.delete(i); else for (const i of hit) me.sel.add(i);
  } else me.sel = new Set(hit || []);
  if (f3dMeMode !== 'vert') me.sel = TGMeshEdit.flush(o.mesh, me.sel, f3dMeMode);
  f3dChanged(false);
}
function f3dMeBoxDraw(b) {
  if (!b.div) {
    b.div = Object.assign(document.createElement('div'), { className: 'f3d-box' });
    Object.assign(b.div.style, { position: 'absolute', border: '1px dashed #fff', background: 'rgba(255,255,255,0.06)', pointerEvents: 'none', zIndex: 2 });
    F3D.el.appendChild(b.div);
  }
  Object.assign(b.div.style, { left: Math.min(b.at[0], b.to[0]) + 'px', top: Math.min(b.at[1], b.to[1]) + 'px', width: Math.abs(b.to[0] - b.at[0]) + 'px', height: Math.abs(b.to[1] - b.at[1]) + 'px' });
}
function f3dMeBoxEnd(b) {
  if (b.div) b.div.remove();
  const o = f3dMeObj(), me = F3D.me;
  if (!o) return;
  const v = f3dMeView(o), { S, vis, t } = v, x0 = Math.min(b.at[0], b.to[0]), x1 = Math.max(b.at[0], b.to[0]), y0 = Math.min(b.at[1], b.to[1]), y1 = Math.max(b.at[1], b.to[1]);
  const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1, inV = i => vis[i] && inside(S[i * 2], S[i * 2 + 1]);
  let got = [];
  if (f3dMeMode === 'vert') got = [...Array(S.length / 2).keys()].filter(inV);
  else if (f3dMeMode === 'edge') got = t.edges.filter(e => inV(e.a) && inV(e.b)).flatMap(e => [e.a, e.b]);
  else got = t.faces.filter(f => (v.all || (f.tris.some(x => v.front[x]) && v.faceSeen(f))) && (c => c && inside(...c))(f3dMeFaceXY(f, S, v.on))).flatMap(f => f.verts);
  if (b.mode === 'set') me.sel = new Set(got);
  else if (b.mode === 'add') for (const i of got) me.sel.add(i);
  else { const drop = b.mode === 'sub' && f3dMeMode !== 'vert' ? TGMeshEdit.flush(o.mesh, new Set(got), f3dMeMode) : new Set(got); for (const i of drop) me.sel.delete(i); }
  if (f3dMeMode !== 'vert') me.sel = TGMeshEdit.flush(o.mesh, me.sel, f3dMeMode);
  f3dChanged(false);
}
function f3dMeSelectAll(on) {
  const o = f3dMeObj();
  if (!o) return;
  F3D.me.sel = on ? new Set(Array.from({ length: o.mesh.pos.length / 3 }, (_, i) => i)) : new Set();
  f3dChanged(false);
}
function f3dMeInvert() {
  const o = f3dMeObj();
  if (!o) return;
  const s = new Set();
  for (let i = 0; i < o.mesh.pos.length / 3; i++) if (!F3D.me.sel.has(i)) s.add(i);
  F3D.me.sel = TGMeshEdit.flush(o.mesh, s, f3dMeMode);
  f3dChanged(false);
}
function f3dMeLinked() {
  const o = f3dMeObj();
  if (!o) return;
  if (!F3D.me.sel.size) return f3dHint('Select something first, then Ctrl L');
  F3D.me.sel = TGMeshEdit.linked(o.mesh, F3D.me.sel);
  f3dChanged(false);
}

/* ---------------- changing the mesh ---------------- */
// fn(mesh, sel) → { mesh, sel } | null; one undo step; the mesh's own normals go (they follow the shape from now on)
function f3dMeApply(fn, hint) {
  const o = f3dMeObj();
  if (!o) return null;
  const r = fn(o.mesh, F3D.me.sel);
  if (!r) { f3dHint(hint); return null; }
  checkpoint();
  const O = f3dMeObj();
  if (!r.mesh.pos.length) {              // (nothing left of it: the object goes too, an empty one would not come back from a file)
    const L = f3dLayer();
    f3dMeLeave();
    L.scene.objects = L.scene.objects.filter(x => x !== O);
    F3D.sel.delete(O.id); F3D.active = null; F3D.from = [];
    toast(`Nothing was left of “${O.name}”: it is deleted (Ctrl Z brings it back)`);
    f3dChanged();
    return null;
  }
  O.mesh = { pos: r.mesh.pos, idx: r.mesh.idx, fg: r.mesh.fg, ...(r.mesh.uv ? { uv: r.mesh.uv } : {}) };
  F3D.me.sel = r.sel;
  f3dChanged();
  return r;
}
// Z turned onto n (a unit vector)
function f3dMeZTo(n) {
  const Q = TGCam3D.math, ax = v3cross([0, 0, 1], n), s = Math.hypot(...ax);
  if (s < 1e-9) return n[2] > 0 ? [0, 0, 0, 1] : Q.qAxis([1, 0, 0], Math.PI);
  return Q.qAxis(v3mul(ax, 1 / s), Math.atan2(s, n[2]));
}
function f3dMeMoveAfter(normal) {      // the move that follows an extrude or a duplicate: undone with it, not on its own
  f3dModalStart('move');
  const m = F3D.modal;
  if (!m) return;
  m.joined = true;
  if (normal) {
    const o = f3dMeObj(), nw = v3unit(TGGL3D.qApply(o.rot, normal.map((v, k) => v / (o.scale[k] || 1e-9))));
    m.localRot = f3dMeZTo(nw); m.con = { axis: 'z', plane: false, local: true };
    f3dModalUpdate();
  }
}
function f3dMeExtrude() {
  const r = f3dMeApply(TGMeshEdit.extrude, 'Select edges or faces to extrude');
  if (r) f3dMeMoveAfter(r.normal);
}
function f3dMeDuplicate() {
  const r = f3dMeApply(TGMeshEdit.duplicate, 'Select whole faces to duplicate');
  if (r) f3dMeMoveAfter(null);
}
function f3dMeDelete(what) { f3dMeApply((m, s) => TGMeshEdit.remove(m, s, what), 'Nothing selected to delete'); }
function f3dMeMerge(atCursor) {
  const o = f3dMeObj();
  f3dMeApply((m, s) => TGMeshEdit.merge(m, s, atCursor ? f3dMeLocal(o, f3dCursor()) : null), 'Select two or more vertices to merge');
}
const f3dMePopAt = (x, y) => { const r = F3D.el.getBoundingClientRect(); return [x ?? r.left + F3D.last[0], y ?? r.top + F3D.last[1]]; };
function f3dMeDeleteMenu(x, y) {
  openPop([
    { label: 'Vertices', run: () => f3dMeDelete('verts') },
    { label: 'Edges', run: () => f3dMeDelete('edges') },
    { label: 'Faces', run: () => f3dMeDelete('faces') },
  ], ...f3dMePopAt(x, y));
}
function f3dMeMergeMenu(x, y) {
  openPop([{ label: 'At Center', run: () => f3dMeMerge(false) }, { label: 'At Cursor', run: () => f3dMeMerge(true) }], ...f3dMePopAt(x, y));
}
function f3dMeMeshMenu(x, y) {
  const has = F3D.me.sel.size > 0;
  return [
    { label: 'Move', inline: 'Transform', kbd: 'G', disabled: !has, run: () => f3dModalStart('move') },
    { label: 'Rotate', inline: 'Transform', kbd: 'R', disabled: !has, run: () => f3dModalStart('rotate') },
    { label: 'Scale', inline: 'Transform', kbd: 'S', disabled: !has, run: () => f3dModalStart('scale') },
    'sep',
    { label: 'Extrude', kbd: 'E', disabled: !has, run: f3dMeExtrude },
    { label: 'Duplicate', kbd: 'Shift D', disabled: !has, run: f3dMeDuplicate },
    { label: 'Merge', kbd: 'M', more: true, disabled: F3D.me.sel.size < 2, run: () => f3dMeMergeMenu(x, y) },
    { label: 'Delete', kbd: 'X', more: true, disabled: !has, run: () => f3dMeDeleteMenu(x, y) },
  ];
}
function f3dMeSelectMenu() {
  return [
    { label: 'All', inline: 'Select', kbd: 'A', run: () => f3dMeSelectAll(true) },
    { label: 'None', inline: 'Select', kbd: 'Alt A', run: () => f3dMeSelectAll(false) },
    { label: 'Invert', inline: 'Select', kbd: 'Ctrl I', run: f3dMeInvert },
    { label: 'Linked', inline: 'Select', kbd: 'Ctrl L', run: f3dMeLinked },
    'sep',
    ...[['vert', 'Vertex', '1'], ['edge', 'Edge', '2'], ['face', 'Face', '3']].map(([k, label, kbd]) => ({ label, inline: 'Pick', kbd, checked: f3dMeMode === k, run: () => f3dMeSetMode(k) })),
  ];
}

/* ---------------- the header: mode button and select modes ---------------- */
const F3D_ME_ICONS = {
  vert: '<rect x="2.5" y="2.5" width="11" height="11" rx="1" opacity=".45"/><rect x="11" y="11" width="4" height="4" fill="currentColor" stroke="none"/>',
  edge: '<rect x="2.5" y="2.5" width="11" height="11" rx="1" opacity=".45"/><path d="M13.5 2.5v11" stroke-width="2.4"/>',
  face: '<rect x="2.5" y="2.5" width="11" height="11" rx="1" fill="currentColor" fill-opacity=".55"/>',
};
function f3dMeHeader() {
  const ui = F3D && F3D.ui;
  if (!ui || !ui.hdr || !ui.hdr.isConnected) return;
  let b = ui.hdr.querySelector('.f3d-mode'), grp = ui.hdr.querySelector('.f3d-selmode');
  if (!b) {
    b = Object.assign(document.createElement('button'), { type: 'button', className: 'f3d-mode', title: 'Mode (Tab)' });
    b.onclick = () => f3dUiPop(b, [{ label: 'Object Mode', checked: !f3dMeOn(), run: () => f3dMeLeave() }, { label: 'Edit Mode', kbd: 'Tab', checked: f3dMeOn(), run: () => f3dMeEnter() }]);
    grp = Object.assign(document.createElement('span'), { className: 'f3d-selmode' });
    grp.style.display = 'flex';
    for (const [k, label] of [['vert', 'Vertex select (1)'], ['edge', 'Edge select (2)'], ['face', 'Face select (3)']]) {
      const s = Object.assign(document.createElement('button'), { type: 'button', title: label, innerHTML: `<svg viewBox="0 0 16 16">${F3D_ME_ICONS[k]}</svg>` });
      s.dataset.mode = k; s.onclick = () => f3dMeSetMode(k);
      grp.append(s);
    }
    ui.hdr.prepend(b, grp);
    for (const m of ui.hdr.querySelectorAll('button')) {      // in Edit Mode, Select and Object act on the mesh (Object reads Mesh)
      const name = m.textContent;
      if ((name !== 'Select' && name !== 'Object') || m.dataset.meWrap) continue;
      const own = m.onclick;
      m.dataset.meWrap = name;
      m.onclick = ev => f3dMeOn() ? f3dUiPop(m, name === 'Select' ? f3dMeSelectMenu() : f3dMeMeshMenu()) : own && own.call(m, ev);
    }
  }
  const on = f3dMeOn();
  b.textContent = on ? 'Edit Mode ▾' : 'Object Mode ▾';
  b.classList.toggle('on', on);
  grp.style.display = on ? 'flex' : 'none';
  for (const s of grp.children) s.classList.toggle('on', s.dataset.mode === f3dMeMode);
  const ob = ui.hdr.querySelector('[data-me-wrap="Object"]');
  if (ob) ob.textContent = on ? 'Mesh' : 'Object';
}

/* ---------------- the plugin ---------------- */
F3D_PLUGINS.unshift({      // (first in line: in Edit Mode it takes the keys and clicks before the object tools)
  clean(raw, out) {      // a mesh keeps its faces (fg: a face per triangle)
    const byId = new Map((Array.isArray(raw.objects) ? raw.objects : []).map(o => [o && o.id, o]));
    for (const o of out.objects) {
      const r = byId.get(o.id), fg = r && r.mesh && r.mesh.fg;
      if (o.type !== 'mesh' || o.src || !Array.isArray(fg) || fg.length !== o.mesh.idx.length / 3 || !fg.every(v => Number.isInteger(v) && v >= 0)) continue;
      o.mesh.fg = fg.slice();
    }
  },
  leave(f) { if (f && f.meCv) f.meCv.remove(); if (f && f.me && f.me.box && f.me.box.div) f.me.box.div.remove(); },
  tag() {
    if (F3D.me && !f3dMeObj()) F3D.me = null;      // (undone to before Edit Mode, or the object went)
    if (F3D.me) {
      const n = f3dMeObj().mesh.pos.length / 3;
      for (const i of F3D.me.sel) if (i >= n) F3D.me.sel.delete(i);
      f3dMeText();
    }
    f3dMeDraw(); f3dMeHeader();
  },
  modalItems() {
    const o = f3dMeObj();
    if (!o) return null;
    const M = TGGL3D.modelMatrix(o);
    return [...F3D.me.sel].sort((a, b) => a - b).map(i => ({ id: 'v' + i, v: i, pos: f3dMeWorld(o, M, i), rot: [0, 0, 0, 1], scale: [1, 1, 1] }));
  },
  localRot() { const o = f3dMeObj(); return o ? o.rot.slice() : null; },
  modalSync(m) {
    const o = f3dMeObj();
    if (!o || !m.items || !m.items.length || m.items[0].v == null) return false;
    const P = o.mesh.pos;
    for (const it of m.items) { const p = f3dMeLocal(o, it.pos); P[it.v * 3] = p[0]; P[it.v * 3 + 1] = p[1]; P[it.v * 3 + 2] = p[2]; }
    return false;
  },
  modalEnd(m, keep) {
    if (!m.items || !m.items.length || m.items[0].v == null) return false;
    const o = f3dMeObj();
    if (!o) return true;
    const now = m.items.map(it => it.pos.slice()), sync = () => { const P = o.mesh.pos; for (const it of m.items) { const p = f3dMeLocal(o, it.pos); P[it.v * 3] = p[0]; P[it.v * 3 + 1] = p[1]; P[it.v * 3 + 2] = p[2]; } };
    for (const it of m.items) it.pos = m.orig.get(it.id).pos.slice();
    sync();
    if (keep) {
      if (!m.joined) checkpoint();      // (after an extrude, one step with it)
      const O = f3dMeObj();
      O.mesh.pos = O.mesh.pos.slice();
      m.items.forEach((it, j) => { it.pos = now[j]; });
      const P = O.mesh.pos;
      for (const it of m.items) { const p = f3dMeLocal(O, it.pos); P[it.v * 3] = p[0]; P[it.v * 3 + 1] = p[1]; P[it.v * 3 + 2] = p[2]; }
    }
    return true;
  },
  ctxMenu(x, y) {
    if (!f3dMeOn()) return false;
    openPop([
      ...f3dMeMeshMenu(x, y), 'sep', ...f3dMeSelectMenu(), 'sep',
      { label: 'X-ray', kbd: 'Alt Z', checked: F3D.me.xray, run: () => { F3D.me.xray = !F3D.me.xray; f3dChanged(false); } },
      { label: 'Object Mode', kbd: 'Tab', run: f3dMeLeave },
      F3D.id !== M3D_ID && { label: 'Leave 3D frame', kbd: 'Esc', run: f3dLeave },
    ].filter(Boolean), x, y);
    return true;
  },
  menu() { return f3dMeOn() ? [] : [{ label: 'Edit Mode', kbd: 'Tab', disabled: !f3dSelObjs().length, run: f3dMeEnter }]; },
  key(e) {
    if (F3D.modal) return false;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, plain = !ctrl && !e.altKey && !e.shiftKey;
    if (e.key === 'Tab' && plain) { f3dMeToggle(); return true; }
    if (!f3dMeOn()) return false;
    if (plain && /^Digit[123]$/.test(e.code)) { f3dMeSetMode({ Digit1: 'vert', Digit2: 'edge', Digit3: 'face' }[e.code]); return true; }
    if (ctrl) {
      if (k === 'i') { f3dMeInvert(); return true; }
      if (k === 'l') { f3dMeLinked(); return true; }
      return !['z', 'y', 's'].includes(k);      // (undo, redo, save go on; the object commands stay out of Edit Mode)
    }
    if (e.altKey) {
      if (k === 'a') { f3dMeSelectAll(false); return true; }
      if (k === 'z') { F3D.me.xray = !F3D.me.xray; f3dChanged(false); return true; }
      return true;
    }
    if (e.shiftKey) {
      if (k === 'd') { f3dMeDuplicate(); return true; }
      if (k === 'z' || k === 'c') return false;
      return /^[a-z]$/.test(k);
    }
    if (k === 'a') { f3dMeSelectAll(true); return true; }
    if (k === 'e') { f3dMeExtrude(); return true; }
    if (k === 'x' || e.key === 'Delete') { f3dMeDeleteMenu(); return true; }
    if (k === 'm') { f3dMeMergeMenu(); return true; }
    if (k === 'l') { f3dMeLinked(); return true; }
    if (k === 'b') { F3D.me.armed = true; F3D.el.style.cursor = 'crosshair'; f3dHint('Box select: drag (Shift adds, Ctrl takes away)'); return true; }
    if (['g', 'r', 's', 'n', 'z'].includes(k) || e.code === 'Period') return false;
    return /^[a-z]$/.test(k);      // (other letters are object commands: nothing in Edit Mode)
  },
  pointer(type, e, xy) {
    const me = F3D.me;
    if (!me || F3D.modal) return false;
    if (me.box || me.press) {
      const p = me.box || me.press;
      if (type === 'move') {
        if (!me.box && Math.hypot(xy[0] - p.at[0], xy[1] - p.at[1]) > 4) { me.box = { ...p, to: xy.slice() }; me.press = null; }
        if (me.box) { me.box.to = xy.slice(); f3dMeBoxDraw(me.box); }
        return true;
      }
      if (type === 'up' && e.button === 0) {
        const b = me.box, pr = me.press;
        me.box = me.press = null;
        if (b) f3dMeBoxEnd(b); else f3dMeClick(pr.at, pr.e);
        return true;
      }
      return true;
    }
    if (type !== 'down' || e.button !== 0 || e.altKey) return false;
    if (typeof f3dUiTool === 'function' && f3dUiTool() === 'cursor') return false;
    if (typeof f3dGzHit === 'function' && !e.shiftKey && !e.ctrlKey && f3dGzHit(xy)) return false;      // (the gizmo's handles work on the vertices too)
    const mode = e.ctrlKey ? 'sub' : e.shiftKey ? 'add' : 'set', at = xy.slice();
    if (me.armed) { me.armed = false; F3D.el.style.cursor = 'default'; me.box = { at, to: at.slice(), mode }; }
    else me.press = { at, mode, e: { shiftKey: e.shiftKey } };
    try { F3D.el.setPointerCapture(e.pointerId); } catch (err) { }
    F3D.el.focus({ preventScroll: true });
    return true;
  },
});
