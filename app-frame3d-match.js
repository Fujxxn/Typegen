/* Typegen app: Photo match, a 3D frame plugin. It gives a picture a floor: pin the corners of a real rectangle on the
   picture's floor (or two pairs of floor lines at right angles), enter its width, and the frame's camera is fitted to
   the picture (photomatch.js). The frame then sees through to the picture under it, objects stand on the floor
   (z = 0), Move slides them along it, and the floor catches their sun shadow and a soft contact shadow (gl3d.js).
   Start: right-click a picture › Photo match (a frame over it), or inside a frame: right-click › Photo match.
   The pins show while the sidebar's (N) Photo tab is open. Data: scene.match (pins, size, focal), scene.ground
   (shadow, contact), scene.light.soft. Registers itself in F3D_PLUGINS (app-frame3d.js); shares the app scope. */

/* ---------------- data ---------------- */
const PM_DEF = { mode: 'quad', W: 4, D: 4, lockD: false, autoF: true, fov: 50, scaleBy: 'width', camH: 1.6 };
function pmClean(m) {
  if (!m || typeof m !== 'object') return null;
  const n = (v, d, lo, hi) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
  const pt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) ? [+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)] : null;
  const corners = Array.isArray(m.corners) && m.corners.length === 4 ? m.corners.map(pt) : null;
  const out = {
    mode: m.mode === 'lines' ? 'lines' : 'quad', corners: corners && corners.every(Boolean) ? corners : TGPhotoMatch.defaultCorners(),
    W: n(m.W, 4, 0.01, 1e4), D: n(m.D, 4, 0.01, 1e4), lockD: !!m.lockD, autoF: m.autoF !== false, fov: n(m.fov, 50, 5, 120),
    scaleBy: m.scaleBy === 'height' ? 'height' : 'width', camH: n(m.camH, 1.6, 0.01, 1e4),
  };
  const lines = Array.isArray(m.lines) && m.lines.length === 4 ? m.lines.map(L => Array.isArray(L) && L.length === 2 ? L.map(pt) : null) : null;
  if (lines && lines.every(L => L && L.every(Boolean))) out.lines = lines;
  return out;
}
const pmOn = l => !!(l && l.kind === 'frame3d' && l.scene && l.scene.match);
const pmCache = new Map();      // layer id -> { key, r, cam, warm }
// the fitted camera for a frame (null when the pins fit no camera)
function pmSolve(l) {
  if (!pmOn(l)) return null;
  const m = l.scene.match, w = Math.max(1e-6, l.w), h = Math.max(1e-6, l.h), key = JSON.stringify(m) + '|' + (w / h).toFixed(6);
  const c = pmCache.get(l.id);
  if (c && c.key === key) return c;
  let px = m.corners.map(p => [p[0] * w, p[1] * h]);
  if (m.mode === 'lines' && m.lines) { const k = TGPhotoMatch.cornersFromLines(m.lines.map(L => L.map(p => [p[0] * w, p[1] * h])), w, h); if (k) px = k; }
  const r = TGPhotoMatch.solve({ corners: px, w, h, W: m.W, D: m.D, lockD: m.lockD, autoF: m.autoF, fov: m.fov, scaleBy: m.scaleBy, camHeight: m.camH, last: c && c.warm });
  const out = { key, r: r && isFinite(r.f) ? r : null, px, cam: null, warm: r ? r.warm : c && c.warm };
  if (out.r) out.cam = TGPhotoMatch.camera(out.r);
  pmCache.set(l.id, out);
  return out;
}
// after a change to the pins or sizes: the frame's camera follows, and so does the view while looking through it
function pmApply(l = f3dLayer()) {
  const s = pmSolve(l);
  if (!s || !s.cam) return s;
  l.scene.camera = { ...s.cam };
  if (F3D && F3D.id === l.id && l.scene.inCam !== false && F3D.cam) { Object.assign(F3D.cam, s.cam, { axis: null }); TGCam3D.update(F3D.cam); }
  return s;
}

/* ---------------- start, stop ---------------- */
function pmStart() {
  const l = f3dLayer();
  if (!l) return;
  checkpoint();
  const L = f3dLayer(), sc = L.scene;
  if (!sc.match) sc.match = pmClean({ ...PM_DEF });
  sc.ground = sc.ground || { shadow: 0.6, contact: 0.6 };
  sc.light = { strength: 1, azimuth: 35, elevation: 50, soft: 0.3, ...(sc.light || {}), type: 'sun' };
  sc.background = null; sc.inCam = true; sc.camLock = true;
  for (const o of sc.objects) pmToGround(o, true);
  pmApply(L);
  if (!F3D.side) f3dSideToggle();
  F3D.sideTab = 'photo';
  f3dChanged(); f3dSideSync();
  f3dHint('Drag the four corners onto a rectangle on the floor, then enter its size');
}
function pmStop() {
  checkpoint();
  const sc = f3dLayer().scene;
  delete sc.match; delete sc.ground;
  pmCache.delete(F3D.id);
  if (F3D.sideTab === 'photo') F3D.sideTab = 'scene';
  f3dChanged(); f3dSideSync();
}
// a picture layer's menu: a new 3D frame over the picture, matched to it
function pmFromPicture(pic) {
  if (!designing() || !pic) return;
  selectLayer(pic.id);
  const b = boxOf(pic);
  newFrame3d({ x: b.x, y: b.y, w: b.w, h: b.h });
  const l = f3dLayer();
  if (!l) return;
  l.name = 'Photo match';
  const cube = l.scene.objects[0];
  if (cube) cube.scale = [0.5, 0.5, 0.5];
  pmStart();
}
const pmPicItem = l => l && l.kind === 'media' && l.media && l.media.type === 'image' && !l.locked && designing()
  && { label: 'Photo match: 3D ground…', hint: 'Pin a rectangle on the floor: 3D objects stand on it, with shadows', run: () => pmFromPicture(l) };
// rest an object on the floor (only = lift it only when it sinks below)
function pmToGround(o, only) {
  const b = TGGL3D.bounds([o]);
  if (!b || (only && b[0][2] >= -1e-6)) return;
  o.pos[2] -= b[0][2];
}

/* ---------------- the pins ---------------- */
const PM_LINE_COL = ['#ff7a7a', '#ff7a7a', '#62b0ff', '#62b0ff'];
const pmPinning = () => !!(F3D && F3D.side && F3D.sideTab === 'photo' && pmOn(f3dLayer()) && f3dLayer().scene.inCam !== false);
function pmHandles(m) {
  if (m.mode === 'lines') return (m.lines || []).flatMap((L, i) => L.map((p, j) => ({ p, li: i, ei: j })));
  return m.corners.map((p, i) => ({ p, ci: i }));
}
function pmEnsureLines(m) { if (!m.lines) m.lines = TGPhotoMatch.linesFromCorners(m.corners); }
// redrawn when anything it shows changes (pins, size, the sidebar's tab, the frame's size), checked every frame while inside
function pmLoop() {
  if (!F3D) return;
  const l = f3dLayer(), key = pmPinning() ? [JSON.stringify(l.scene.match), l.w / l.h, F3D.el.clientWidth, F3D.el.clientHeight, JSON.stringify(F3D.pmHot || null)].join('|') : '';
  if (key !== F3D.pmKey) { F3D.pmKey = key; pmOverlay(); }
  F3D.pmRaf = requestAnimationFrame(pmLoop);
}
function pmOverlay() {
  if (!F3D) return;
  const on = pmPinning();
  if (!on) { if (F3D.pmSvg) { F3D.pmSvg.remove(); F3D.pmSvg = null; } return; }
  if (!F3D.pmSvg) {
    F3D.pmSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(F3D.pmSvg.style, { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' });
    F3D.el.insertBefore(F3D.pmSvg, F3D.el.firstChild);
  }
  const l = f3dLayer(), m = l.scene.match, W = F3D.el.clientWidth, H = F3D.el.clientHeight, s = pmSolve(l), r = s && s.r;
  const P = p => [p[0] * W, p[1] * H], kx = W / l.w, ky = H / l.h, PX = p => [p[0] * kx, p[1] * ky];
  let g = '';
  if (r) {
    const hz = TGPhotoMatch.horizon(r);
    if (hz) { const [a, b] = hz.map(PX); g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#ffb547" stroke-opacity=".8" stroke-dasharray="8 6"/>`; }
  }
  const C = s ? s.px.map(PX) : m.corners.map(P);
  g += `<polygon points="${C.map(c => c.join(',')).join(' ')}" fill="rgba(255,161,51,.10)" stroke="#ffa133" stroke-width="${m.mode === 'lines' ? 1 : 1.6}" ${m.mode === 'lines' ? 'stroke-opacity=".45"' : ''}/>`;
  if (r && r.err > 2.5) g += `<polygon points="${r.proj.filter(Boolean).map(p => PX(p).join(',')).join(' ')}" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="6 4"/>`;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], lbl = (p, t, anchor = 'middle') => `<text x="${p[0]}" y="${p[1]}" fill="#fff" font-size="11" font-family="Inter, system-ui, sans-serif" text-anchor="${anchor}" dominant-baseline="middle" paint-order="stroke" stroke="rgba(0,0,0,.75)" stroke-width="3">${t}</text>`;
  const Wv = r ? r.W : m.W, Dv = r ? r.D : m.D, m1 = mid(C[0], C[1]), m2 = mid(C[1], C[2]);
  g += lbl([m1[0], m1[1] - 12], `W ${Wv.toFixed(2)} m`) + lbl([m2[0] + 10, m2[1]], `D ${Dv.toFixed(2)} m${m.lockD ? '' : ' (solved)'}`, 'start');
  if (m.mode === 'lines' && m.lines) {
    m.lines.forEach((L, i) => {
      const [a, b] = L.map(P), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, E = Math.max(W, H) * 3;
      g += `<line x1="${a[0] - dx / n * E}" y1="${a[1] - dy / n * E}" x2="${b[0] + dx / n * E}" y2="${b[1] + dy / n * E}" stroke="${PM_LINE_COL[i]}" stroke-opacity=".35" stroke-dasharray="5 5"/>`;
      g += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${PM_LINE_COL[i]}" stroke-width="2.4" stroke-linecap="round"/>`;
    });
  }
  const hot = F3D.pmHot;
  for (const h of pmHandles(m)) {
    const [x, y] = P(h.p), on2 = hot && hot.li === h.li && hot.ei === h.ei && hot.ci === h.ci;
    g += `<circle cx="${x}" cy="${y}" r="7" fill="${on2 ? 'rgba(255,161,51,.45)' : 'rgba(20,20,20,.45)'}" stroke="${h.li != null ? PM_LINE_COL[h.li] : '#ffa133'}" stroke-width="1.6"/><circle cx="${x}" cy="${y}" r="1.5" fill="#fff"/>`;
    if (h.ci != null) g += lbl([x + 11, y - 11], String(h.ci + 1));
  }
  F3D.pmSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  F3D.pmSvg.innerHTML = g;
}
const pmSegDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function pmHit(xy) {
  const l = f3dLayer(), m = l.scene.match, W = F3D.el.clientWidth, H = F3D.el.clientHeight, P = p => [p[0] * W, p[1] * H];
  let best = null, bd = 12;
  for (const h of pmHandles(m)) { const q = P(h.p), d = Math.hypot(q[0] - xy[0], q[1] - xy[1]); if (d < bd) { bd = d; best = h; } }
  if (best) return best;
  if (m.mode === 'lines' && m.lines) for (let i = 0; i < 4; i++) { const [a, b] = m.lines[i].map(P); if (pmSegDist(xy, a, b) < 6) return { li: i, whole: true }; }
  return null;
}
function pmPointer(type, e, xy) {
  if (!pmPinning()) { if (F3D && F3D.pmDrag) F3D.pmDrag = null; return false; }
  const W = F3D.el.clientWidth, H = F3D.el.clientHeight, f = [xy[0] / W, xy[1] / H];
  if (type === 'down') {
    if (e.button !== 0) return false;
    const h = pmHit(xy);
    if (!h) return false;
    checkpoint();
    const m = f3dLayer().scene.match;
    F3D.pmDrag = { h, from: f, orig: JSON.parse(JSON.stringify(m.mode === 'lines' ? m.lines : m.corners)), fine: false };
    try { F3D.el.setPointerCapture(e.pointerId); } catch (err) { }
    return true;
  }
  if (type === 'move') {
    const d = F3D.pmDrag;
    if (!d) {
      const h = pmHit(xy), was = F3D.pmHot;
      F3D.pmHot = h; F3D.el.style.cursor = h ? (h.whole ? 'move' : 'crosshair') : '';
      if (!!h !== !!was || (h && was && (h.ci !== was.ci || h.li !== was.li || h.ei !== was.ei))) pmOverlay();
      return false;
    }
    const k = e.shiftKey ? 0.2 : 1, dx = (f[0] - d.from[0]) * k, dy = (f[1] - d.from[1]) * k, m = f3dLayer().scene.match, cl = v => Math.max(-0.5, Math.min(1.5, v));
    if (m.mode === 'lines') {
      const L = JSON.parse(JSON.stringify(d.orig));
      if (d.h.whole) L[d.h.li] = L[d.h.li].map(p => [cl(p[0] + dx), cl(p[1] + dy)]);
      else L[d.h.li][d.h.ei] = [cl(L[d.h.li][d.h.ei][0] + dx), cl(L[d.h.li][d.h.ei][1] + dy)];
      m.lines = L;
      const l = f3dLayer(), k2 = TGPhotoMatch.cornersFromLines(L.map(S => S.map(p => [p[0] * l.w, p[1] * l.h])), l.w, l.h);
      if (k2) m.corners = k2.map(p => [+(p[0] / l.w).toFixed(5), +(p[1] / l.h).toFixed(5)]);
    } else {
      const c = d.orig[d.h.ci];
      m.corners[d.h.ci] = [cl(c[0] + dx), cl(c[1] + dy)];
    }
    pmApply(); f3dChanged(false); pmOverlay();
    return true;
  }
  if (type === 'up' && F3D.pmDrag) {
    F3D.pmDrag = null;
    try { F3D.el.releasePointerCapture(e.pointerId); } catch (err) { }
    scheduleSave(); renderLayers(); f3dSideSync();
    return true;
  }
  return false;
}

/* ---------------- the sidebar's Photo tab ---------------- */
function pmSide(tab, kit) {
  if (tab !== 'photo') return;
  const { el, row, num, out } = kit, l = f3dLayer();
  if (!pmOn(l)) {
    out.push(el('h4', { textContent: 'Photo match' }),
      el('div', { textContent: 'Fit this frame’s camera to the picture under it: 3D objects then stand on its floor, with shadows.', style: 'color:#999;margin:2px 0 6px;line-height:1.4' }),
      row('', [btn('Start photo match', pmStart)]));
    return;
  }
  const m = l.scene.match, s = pmSolve(l), r = s && s.r;
  const btn = (t, fn) => el('button', { type: 'button', textContent: t, onclick: fn, style: 'height:20px;background:#3a3a3a;color:#e6e6e6;border:1px solid #4a4a4a;border-radius:3px;font:inherit;cursor:pointer' });
  const setM = (k, after) => v => { const M = f3dLayer().scene.match; M[k] = v; if (after) after(M); pmApply(); };
  const sel = (opts, value, onPick) => { const x = el('select', {}, opts.map(([v, t]) => el('option', { value: v, textContent: t }))); x.value = value; x.addEventListener('change', () => { checkpoint(); onPick(x.value); pmApply(); f3dChanged(); f3dSideSync(); pmOverlay(); }); return x; };
  const chk = (value, onSet, title = '') => { const x = el('input', { type: 'checkbox', checked: !!value, title, style: 'width:14px;height:14px;margin:0;justify-self:start' }); x.addEventListener('change', () => { checkpoint(); onSet(x.checked); pmApply(); f3dChanged(); f3dSideSync(); pmOverlay(); }); return x; };
  out.push(el('h4', { textContent: 'Floor' }));
  out.push(row('Pin', [sel([['quad', 'Rectangle corners'], ['lines', 'Lines at right angles']], m.mode, v => { const M = f3dLayer().scene.match; M.mode = v; if (v === 'lines') pmEnsureLines(M); })]));
  out.push(row('Width', [num(m.W, setM('W'), 0.05, 'W: 1 → 2 (metres)')]));
  out.push(row('Depth', [num(r ? +r.D.toFixed(3) : m.D, setM('D', M => { M.lockD = true; }), 0.05, 'D: 2 → 3 (metres); typing it marks it known'), chk(m.lockD, v => { f3dLayer().scene.match.lockD = v; }, 'Depth known (otherwise it is solved)')]));
  out.push(row('Scale by', [sel([['width', 'Width'], ['height', 'Camera height']], m.scaleBy, v => { f3dLayer().scene.match.scaleBy = v; })]));
  if (m.scaleBy === 'height') out.push(row('Cam height', [num(m.camH, setM('camH'), 0.05, 'metres')]));
  out.push(row('Focal', [chk(m.autoF, v => { f3dLayer().scene.match.autoF = v; }, 'Solve the focal length'), num(r && m.autoF ? +PM_view(r).fov.toFixed(1) : m.fov, setM('fov', M => { M.autoF = false; }), 0.5, 'vertical view (degrees); typing it fixes it')]));
  if (r) {
    const v = PM_view(r), errCol = r.err > 8 ? '#ff5d6c' : r.err > 2.5 ? '#ffb547' : '#6fd3a8';
    const ro = (k, t, col) => el('div', { className: 'row one' }, [el('span', { textContent: k }), el('span', { textContent: t, style: col ? `color:${col}` : '' })]);
    out.push(ro('Lens', `${v.lensFF.toFixed(0)} mm (35 mm film)`), ro('Camera', `${v.height.toFixed(2)} m up, ${v.tilt.toFixed(1)}° down`), ro('Fit', `${r.err.toFixed(1)} px off`, errCol));
    let msg = '';
    if (r.weak && r.err <= 2.5) msg = 'Seen nearly square-on: focal and depth trade off. Tick Depth known and type it, or untick Focal and type the view.';
    if (r.err > 2.5) msg = `No floor rectangle${m.lockD ? ' of this size' : ''} fits these pins (dashed: the nearest).` + (r.infeasible ? ' A corner may sit on a curve rather than a right angle.' : '') + (m.mode === 'quad' ? ' Try Lines at right angles.' : '');
    if (msg) out.push(el('div', { textContent: msg, style: 'color:#ffb547;margin:4px 0;line-height:1.4' }));
  } else out.push(el('div', { textContent: 'These pins fit no camera above a floor.', style: 'color:#ffb547;margin:4px 0' }));
  const S = l.scene, lt = S.light || {}, gr = S.ground || {};
  const setL = k => v => { const sc = f3dLayer().scene; sc.light = { ...(sc.light || {}), type: 'sun', [k]: v }; };
  const setG = (k, lo, hi) => v => { const sc = f3dLayer().scene; sc.ground = { ...(sc.ground || {}), [k]: Math.max(lo, Math.min(hi, v)) }; };
  out.push(el('h4', { textContent: 'Sun and shadows' }));
  out.push(row('Sun', [num(lt.azimuth ?? 35, setL('azimuth'), 5, 'around (degrees)'), num(lt.elevation ?? 50, v => setL('elevation')(Math.max(1, Math.min(90, v))), 2, 'height (degrees)')]));
  out.push(row('Strength', [num(lt.strength ?? 1, setL('strength'), 0.05)]));
  out.push(row('Softness', [num(lt.soft ?? 0.3, v => setL('soft')(Math.max(0, Math.min(1, v))), 0.05, '0 sharp .. 1 overcast')]));
  out.push(row('Shadow', [num(gr.shadow ?? 0.6, setG('shadow', 0, 1), 0.05, 'how dark the sun’s shadow falls on the floor')]));
  out.push(row('Contact', [num(gr.contact ?? 0.6, setG('contact', 0, 1), 0.05, 'the soft dark right under things')]));
  out.push(el('h4', { textContent: 'Do' }));
  out.push(row('', [btn('Reset pins', () => { checkpoint(); const M = f3dLayer().scene.match; M.corners = TGPhotoMatch.defaultCorners(); M.lines = TGPhotoMatch.linesFromCorners(M.corners); pmApply(); f3dChanged(); pmOverlay(); })]));
  out.push(row('', [btn('Selected onto the floor', pmDropSelected)]));
  out.push(row('', [btn('Turn photo match off', pmStop)]));
}
const PM_view = r => TGPhotoMatch.view(r);
function pmDropSelected() {
  if (!f3dSelObjs().length) return f3dHint();
  checkpoint();
  for (const o of f3dSelObjs()) pmToGround(o, false);
  f3dChanged();
}

/* ---------------- the plugin ---------------- */
F3D_PLUGINS.unshift({      // (first: a press on a pin is the pin's, before box select)
  name: 'Photo match',
  clean(raw, out) {
    const m = pmClean(raw.match);
    if (m) out.match = m;
    const g = raw.ground;
    if (g && typeof g === 'object') { const n = (v, d) => Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : d; out.ground = { shadow: n(g.shadow, 0.6), contact: n(g.contact, 0.6) }; }
    if (out.light && raw.light && Number.isFinite(+raw.light.soft)) out.light.soft = Math.max(0, Math.min(1, +raw.light.soft));
  },
  camera(l) { const s = pmSolve(l); return s && s.cam ? { ...s.cam } : null; },
  enter(l) { if (pmOn(l)) pmApply(l); pmLoop(); },
  leave(f) { cancelAnimationFrame(f.pmRaf); if (f.pmSvg) f.pmSvg.remove(); },
  // looking through the matched camera, navigation can't move it (it belongs to the picture): Numpad 0 looks around
  camLock(cam) {
    const l = f3dLayer();
    if (!pmOn(l) || l.scene.inCam === false || (F3D && F3D.camMoving)) return false;
    const s = pmSolve(l);
    if (!s || !s.cam) return false;
    const moved = Math.abs(cam.dist - s.cam.dist) > 1e-6 * s.cam.dist || cam.rot.some((v, i) => Math.abs(v - s.cam.rot[i]) > 1e-6) || cam.ortho;
    Object.assign(cam, s.cam, { axis: null });
    TGCam3D.update(cam);
    if (moved) f3dHint('The camera is matched to the picture: Numpad 0 to look around');
    return false;
  },
  pointer: pmPointer,
  menu() {
    const l = f3dLayer(), on = pmOn(l);
    return ['sep', { label: on ? 'Photo match…' : 'Photo match: fit to the picture under it…', checked: on, run: () => { if (on) { if (!F3D.side) f3dSideToggle(); F3D.sideTab = 'photo'; f3dSideSync(); pmOverlay(); } else pmStart(); } },
      on && { label: 'Selected onto the floor', disabled: !f3dSelObjs().length, run: pmDropSelected }].filter(Boolean);
  },
  added(o) { if (pmOn(f3dLayer())) pmToGround(o, true); },
  moveCon(kind) { return kind === 'move' && pmOn(f3dLayer()) ? { axis: 'z', plane: true, local: false } : null; },
  editOpts() { return pmOn(f3dLayer()) ? { backdrop: null } : {}; },
  tabs() { return [['photo', 'Photo']]; },
  side: pmSide,
});
