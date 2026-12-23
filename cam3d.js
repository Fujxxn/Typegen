/* TGCam3D: camera for a 3D frame. Orbit, pan, zoom, axis views, framing and smooth moves, with Blender's feel and
   numbers. Screen coordinates are the browser's (y down). No DOM outside attach(). Test: _test/cam3d.test.js. */
(function () {
'use strict';

/* ---------------- vectors and quaternions ---------------- */
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vMul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vLen = a => Math.hypot(a[0], a[1], a[2]);
const vUnit = a => { const l = vLen(a); return l > 0 ? vMul(a, 1 / l) : [0, 0, 0]; };
const vMix = (a, b, t) => vAdd(a, vMul(vSub(b, a), t));
const vAngle = (a, b) => { const ua = vUnit(a), ub = vUnit(b), d = vDot(ua, ub); return d >= 0 ? 2 * Math.asin(Math.min(1, vLen(vSub(ua, ub)) / 2)) : Math.PI - 2 * Math.asin(Math.min(1, vLen(vAdd(ua, ub)) / 2)); };

const Q_ID = [0, 0, 0, 1];
const qAxis = (axis, angle) => { const u = vUnit(axis); if (!vLen(u)) return Q_ID.slice(); const s = Math.sin(angle / 2); return [u[0] * s, u[1] * s, u[2] * s, Math.cos(angle / 2)]; };
const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qInv = q => [-q[0], -q[1], -q[2], q[3]];
const qUnit = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]); return l > 0 ? q.map(v => v / l) : Q_ID.slice(); };
const qDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
function qApply(q, v) {
  const u = [q[0], q[1], q[2]], t = vMul(vCross(u, v), 2);
  return vAdd(vAdd(v, vMul(t, q[3])), vCross(u, t));
}
const qAngle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(qDot(a, b))));
function qSlerp(a, b, t) {
  let d = qDot(a, b), s = 1;
  if (d < 0) { d = -d; s = -1; }
  let ka, kb;
  if (d > 1 - 1e-4) { ka = 1 - t; kb = t; }
  else { const om = Math.acos(d), so = Math.sin(om); ka = Math.sin((1 - t) * om) / so; kb = Math.sin(t * om) / so; }
  return [0, 1, 2, 3].map(i => a[i] * ka * s + b[i] * kb);
}
function qFromRows(r, u, b) {
  const t = r[0] + u[1] + b[2];
  let q;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); q = [(b[1] - u[2]) / s, (r[2] - b[0]) / s, (u[0] - r[1]) / s, s / 4]; }
  else if (r[0] > u[1] && r[0] > b[2]) { const s = 2 * Math.sqrt(1 + r[0] - u[1] - b[2]); q = [s / 4, (r[1] + u[0]) / s, (r[2] + b[0]) / s, (b[1] - u[2]) / s]; }
  else if (u[1] > b[2]) { const s = 2 * Math.sqrt(1 + u[1] - r[0] - b[2]); q = [(r[1] + u[0]) / s, s / 4, (u[2] + b[1]) / s, (r[2] - b[0]) / s]; }
  else { const s = 2 * Math.sqrt(1 + b[2] - r[0] - u[1]); q = [(r[2] + b[0]) / s, (u[2] + b[1]) / s, s / 4, (u[0] - r[1]) / s]; }
  return qUnit(q);
}
function qLookAlong(dir, up) {
  const back = vUnit(vMul(dir, -1));
  const right = vUnit(vCross(up, back));
  return qFromRows(right, vCross(back, right), back);
}

/* ---------------- matrices (column-major, 16 numbers) ---------------- */
function mMul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const mApply = (m, p) => [0, 1, 2, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * (p[3] ?? 1));

/* ---------------- settings ---------------- */
const SETTINGS = {
  turnPerPx: 0.4 * Math.PI / 180, trackballSpeed: 1, trackball: false,
  wheelStep: 1.2, smoothMs: 200, keyTurnDeg: 15, frameMargin: 1.4,
  zoomToPointer: false, orbitAroundSelection: false, autoOrtho: true,
  keyPanPx: [32, 25],
};
const VIEW_SPAN = 36;
const AXIS_VIEWS = {
  front: { look: [0, 1, 0], up: [0, 0, 1], opposite: 'back' }, back: { look: [0, -1, 0], up: [0, 0, 1], opposite: 'front' },
  right: { look: [-1, 0, 0], up: [0, 0, 1], opposite: 'left' }, left: { look: [1, 0, 0], up: [0, 0, 1], opposite: 'right' },
  top: { look: [0, 0, -1], up: [0, 1, 0], opposite: 'bottom' }, bottom: { look: [0, 0, 1], up: [0, -1, 0], opposite: 'top' },
};
const axisRot = name => qLookAlong(AXIS_VIEWS[name].look, AXIS_VIEWS[name].up);

/* ---------------- the camera ---------------- */
function create(o = {}) {
  const cam = {
    target: [0, 0, 0], rot: qUnit([-0.4835360646, -0.2087036222, -0.3368716240, 0.7804826498]), dist: 14.9888010025,
    ortho: false, lens: 50, near: 0.01, far: 1000, w: 800, h: 600, axis: null,
    set: { ...SETTINGS }, anim: null,
    ...o,
  };
  cam.set = { ...SETTINGS, ...(o.set || {}) };
  update(cam);
  return cam;
}
// cam.zoom (default 1) widens the view without touching the lens, like Blender's camera-view zoom: a 3D frame shown
// full screen draws its camera's shot as a rectangle inside a bigger viewport
const spanTan = cam => VIEW_SPAN / cam.lens / (cam.zoom > 0 ? cam.zoom : 1);
const wide = cam => Math.max(cam.w, cam.h);
const right = cam => qApply(qInv(cam.rot), [1, 0, 0]);
const up = cam => qApply(qInv(cam.rot), [0, 1, 0]);
const back = cam => qApply(qInv(cam.rot), [0, 0, 1]);
const eye = cam => cam.ortho ? cam.target.slice() : vAdd(cam.target, vMul(back(cam), cam.dist));
const distMin = cam => 0.001;
const distMax = cam => cam.far * 10;

function update(cam) {
  const r = right(cam), u = up(cam), b = back(cam), e = eye(cam);
  cam.view = new Float64Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -vDot(r, e), -vDot(u, e), -vDot(b, e), 1]);
  const t = spanTan(cam), sx = cam.w >= cam.h ? 1 : cam.w / cam.h, sy = cam.w >= cam.h ? cam.h / cam.w : 1;
  const p = new Float64Array(16);
  if (cam.ortho) {
    const hw = cam.dist * t * sx, hh = cam.dist * t * sy, n = -cam.far / 2, f = cam.far / 2;
    p[0] = 1 / hw; p[5] = 1 / hh; p[10] = -2 / (f - n); p[14] = -(f + n) / (f - n); p[15] = 1;
  } else {
    const n = cam.near, f = cam.far;
    p[0] = 1 / (t * sx); p[5] = 1 / (t * sy); p[10] = -(f + n) / (f - n); p[11] = -1; p[14] = -2 * f * n / (f - n);
  }
  cam.proj = p;
  cam.viewProj = mMul(p, cam.view);
  return cam;
}
function toScreen(cam, p) {
  const c = mApply(cam.viewProj, p);
  if (c[3] <= 0) return null;
  return [cam.w / 2 * (1 + c[0] / c[3]), cam.h / 2 * (1 - c[1] / c[3]), c[3]];
}
function depthOf(cam, p) { const d = mApply(cam.viewProj, p)[3]; return Math.abs(d) < 1e-6 ? 1 : Math.abs(d); }
function pxSize(cam, depth) { return 2 * spanTan(cam) * (cam.ortho ? cam.dist : depth) / wide(cam); }
function screenToWorldDelta(cam, dx, dy, depth) { const k = pxSize(cam, depth); return vAdd(vMul(right(cam), dx * k), vMul(up(cam), -dy * k)); }
function rayAt(cam, x, y) {
  const k = pxSize(cam, cam.dist), off = vAdd(vMul(right(cam), (x - cam.w / 2) * k), vMul(up(cam), (cam.h / 2 - y) * k));
  if (cam.ortho) return { from: vAdd(vAdd(cam.target, off), vMul(back(cam), cam.far / 2)), dir: vMul(back(cam), -1) };
  const e = eye(cam);
  return { from: e, dir: vUnit(vSub(vAdd(cam.target, off), e)) };
}

/* ---------------- turning ---------------- */
function horizonAxis(cam) {
  const Z = [0, 0, 1], r = right(cam), b = back(cam);
  if (vDot(vSub(Z, b), vSub(Z, b)) <= 0.001) return r;
  let h = vCross(Z, b);
  if (vDot(h, r) < 0) h = vMul(h, -1);
  const tilt = vAngle(Z, b) / Math.PI, f = (Math.abs(tilt - 0.5) * 2) ** 2;
  return vMix(h, r, f);
}
function turntableStep(cam, dx, dy, flip) {
  const k = cam.set.turnPerPx;
  const pitched = qMul(cam.rot, qAxis(horizonAxis(cam), k * dy));
  return qUnit(qMul(pitched, qAxis([0, 0, 1], k * flip * dx)));
}
function ballPoint(cam, x, y) {
  const R = 1.1, W = cam.w - 1, H = cam.h - 1, half = Math.min(W, H) / 2;
  const px = (x - Math.trunc(W / 2)) / half, py = (cam.h - y - Math.trunc(H / 2)) / half, d = Math.hypot(px, py), edge = R / Math.SQRT2;
  return [px, py, d < edge ? Math.sqrt(R * R - d * d) : edge * edge / d];
}
function trackballRot(cam, start, from, to) {
  let a = vLen(vSub(to, from)) / 2.2 * Math.PI * cam.set.trackballSpeed;
  a = ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return qUnit(qMul(qAxis(vCross(from, to), a), start));
}
function keepPointStill(target0, rot0, rot1, p) { return vSub(p, qApply(qMul(qInv(rot1), rot0), vSub(p, target0))); }
function nearestAxisView(rot) {
  const looking = vMul(qApply(qInv(rot), [0, 0, 1]), -1), limit = 15 * Math.PI / 180;
  let dir = null;
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    if ((x || y || z) && vAngle([x, y, z], looking) < limit) dir = vUnit([x, y, z]);
  }
  if (!dir) return null;
  const tilt = vCross(looking, dir), swing = qAxis(tilt, vAngle(looking, dir));
  const aligned = vLen(tilt) > 1e-12 ? qUnit(qMul(rot, qInv(swing))) : rot;
  const base = Math.abs(dir[2]) > 0.99 ? qLookAlong(dir, [0, dir[2] > 0 ? -1 : 1, 0]) : qLookAlong(dir, [0, 0, 1]);
  const wantRight = qApply(qInv(aligned), [1, 0, 0]);
  let best = null, bestA = limit;
  for (let j = 0; j < 8; j++) {
    const c = qUnit(qMul(qAxis([0, 0, 1], j * Math.PI / 4), base)), a = vAngle(qApply(qInv(c), [1, 0, 0]), wantRight);
    if (a <= bestA) { bestA = a; best = c; }
  }
  const out = best || aligned;
  for (const name in AXIS_VIEWS) for (let j = 0; j < 4; j++) {
    const c = qUnit(qMul(qAxis([0, 0, 1], j * Math.PI / 2), axisRot(name)));
    if (qAngle(c, out) < 0.01) return { rot: c, axis: name };
  }
  return { rot: out, axis: null };
}

/* ---------------- gestures ---------------- */
function begin(cam, kind, x, y, opts = {}) {
  stopAnim(cam, true);
  const g = { kind, x, y, x0: x, y0: y, saved: { target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist, ortho: cam.ortho, axis: cam.axis }, snap: false };
  if (kind === 'orbit' && cam.ortho && cam.set.autoOrtho && cam.axis) { cam.ortho = false; update(cam); }
  g.orthoAtStart = cam.ortho;
  g.rot0 = cam.rot.slice(); g.target0 = cam.target.slice(); g.dist0 = cam.dist;
  g.flip = qApply(cam.rot, [0, 0, 1])[1] < 0 ? -1 : 1;
  g.ball0 = ballPoint(cam, x, y);
  g.depth = depthOf(cam, cam.target);
  g.about = kind === 'orbit' && cam.set.orbitAroundSelection && opts.selectionCentre ? opts.selectionCentre() : null;
  return g;
}
function drag(cam, g, x, y) {
  if (g.kind === 'orbit') {
    cam.axis = null;
    let rot = cam.set.trackball ? trackballRot(cam, g.rot0, g.ball0, ballPoint(cam, x, y)) : turntableStep(cam, x - g.x, y - g.y, g.flip);
    cam.rot = rot;
    if (g.about) cam.target = keepPointStill(g.target0, g.rot0, rot, g.about);
    if (g.snap) {
      const s = nearestAxisView(rot);
      if (s) {
        cam.rot = s.rot; cam.axis = s.axis;
        if (g.about) cam.target = keepPointStill(g.target0, g.rot0, s.rot, g.about);
        if (cam.set.autoOrtho && s.axis && !cam.ortho) cam.ortho = true;
      } else if (cam.set.autoOrtho) cam.ortho = g.orthoAtStart;
    }
  } else if (g.kind === 'pan') {
    cam.target = vSub(cam.target, screenToWorldDelta(cam, x - g.x, y - g.y, g.depth));
  } else if (g.kind === 'zoom') {
    const from = 4 + g.y0, now = 4 + y, want = g.dist0 * (2 * (now / Math.max(from, 1) - 1) + 1);
    let k = want / cam.dist;
    k = Math.min(Math.max(k, distMin(cam) / cam.dist), distMax(cam) / cam.dist);
    if (k !== 1) zoomBy(cam, k, cam.set.zoomToPointer ? [g.x, g.y] : null);
    cam.dist = Math.min(Math.max(cam.dist, distMin(cam)), distMax(cam));
  }
  g.x = x; g.y = y;
  update(cam);
}
function setSnap(cam, g, on) {
  g.snap = on;
  if (!on) cam.ortho = g.orthoAtStart;
  drag(cam, g, g.x, g.y);
}
function cancel(cam, g) { Object.assign(cam, { target: g.saved.target, rot: g.saved.rot, dist: g.saved.dist, ortho: g.saved.ortho, axis: g.saved.axis }); update(cam); }

/* ---------------- zoom ---------------- */
function zoomBy(cam, k, at) {
  if (at) {
    const d = screenToWorldDelta(cam, at[0] - cam.w / 2, at[1] - cam.h / 2, depthOf(cam, cam.target));
    cam.target = vAdd(cam.target, vMul(d, 1 - k));
  }
  cam.dist *= k;
}
function wheel(cam, dir, at) {
  stopAnim(cam, true);
  if (dir < 0 && cam.dist < distMax(cam)) zoomBy(cam, cam.set.wheelStep, at);
  else if (dir > 0 && cam.dist > distMin(cam)) zoomBy(cam, 1 / cam.set.wheelStep, at);
  update(cam);
}

/* ---------------- smooth moves ---------------- */
function now() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; }
function moveTo(cam, to, opts = {}) {
  const from = { target: cam.target.slice(), rot: cam.rot.slice(), dist: cam.dist };
  const goal = { target: to.target ? to.target.slice() : from.target, rot: to.rot ? to.rot.slice() : from.rot, dist: to.dist ?? from.dist };
  if (to.about) goal.target = keepPointStill(from.target, from.rot, goal.rot, to.about);
  const endAxis = to.axis !== undefined ? to.axis : cam.axis;
  if (goal.dist === from.dist && goal.target.every((v, i) => v === from.target[i]) && goal.rot.every((v, i) => v === from.rot[i])) { cam.axis = endAxis; return false; }
  let secs = cam.set.smoothMs / 1000;
  if (!secs) { Object.assign(cam, goal); cam.axis = endAxis; update(cam); return false; }
  if (to.rot && !to.target && to.dist == null) secs *= qAngle(goal.rot, from.rot) / Math.PI;
  cam.axis = null;
  cam.anim = { from, goal, about: to.about || null, start: opts.now ?? now(), secs, endAxis };
  return true;
}
function step(cam, t = now()) {
  const a = cam.anim;
  if (!a) return false;
  let f = a.secs > 0 ? (t - a.start) / a.secs : 1;
  if (f >= 1) { stopAnim(cam, true); return false; }
  f = f * f * (3 - 2 * f);
  cam.rot = qSlerp(a.from.rot, a.goal.rot, f);
  cam.target = a.about ? keepPointStill(a.from.target, a.from.rot, cam.rot, a.about) : vMix(a.from.target, a.goal.target, f);
  cam.dist = a.from.dist + (a.goal.dist - a.from.dist) * f;
  update(cam);
  return true;
}
function stopAnim(cam, finish) {
  const a = cam.anim;
  if (!a) return;
  cam.anim = null;
  if (finish) { cam.rot = a.goal.rot.slice(); cam.target = a.goal.target.slice(); cam.dist = a.goal.dist; cam.axis = a.endAxis; }
  update(cam);
}

/* ---------------- commands ---------------- */
function frameBox(cam, min, max) {
  stopAnim(cam, true);
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]), centre = vMul(vAdd(min, max), 0.5);
  let dist = null;
  if (!cam.ortho || size >= 1e-4) {
    dist = size / 2 * cam.set.frameMargin / spanTan(cam) * (wide(cam) / Math.min(cam.w, cam.h));
    if (!cam.ortho) dist = Math.max(dist, cam.near * 1.5);
  }
  return moveTo(cam, { target: centre, dist: dist ?? undefined });
}
function viewAxis(cam, name, selectionCentre) {
  stopAnim(cam, true);
  if (cam.set.autoOrtho) cam.ortho = true;
  update(cam);
  const about = cam.set.orbitAroundSelection && selectionCentre ? selectionCentre() : null;
  return moveTo(cam, { rot: axisRot(name), axis: name, about });
}
function orbitKey(cam, dir, deg = cam.set.keyTurnDeg, selectionCentre) {
  stopAnim(cam, true);
  const a = deg * Math.PI / 180, half = Math.abs(deg) === 180;
  let rot = dir === 'left' || dir === 'right' ? qMul(cam.rot, qAxis([0, 0, 1], dir === 'right' ? -a : a)) : qMul(cam.rot, qAxis(right(cam), dir === 'down' ? -a : a));
  rot = qUnit(rot);
  let axis = null;
  if (half && cam.axis) { axis = AXIS_VIEWS[cam.axis].opposite; rot = axisRot(axis); }
  const about = cam.set.orbitAroundSelection && selectionCentre ? selectionCentre() : null;
  return moveTo(cam, { rot, axis, about });
}
function panKey(cam, dir) {
  stopAnim(cam, true);
  const [px, py] = cam.set.keyPanPx, d = { left: [px, 0], right: [-px, 0], up: [0, py], down: [0, -py] }[dir];
  cam.target = vSub(cam.target, screenToWorldDelta(cam, d[0], d[1], depthOf(cam, cam.target)));
  update(cam);
}
function toggleOrtho(cam) { stopAnim(cam, true); cam.ortho = !cam.ortho; update(cam); }

/* ---------------- a frame on the page ---------------- */
const FRAMES = new Set();
function attach(el, cam, opts = {}) {
  const o = { onChange() {}, bounds: null, selected: null, selectionCentre: null, threeButtonAlt: false, onKey: null, onKeyUp: null, onPointer: null, busy: null, passWheel: null, ...opts };
  let g = null, gBtn = -1, gId = null, raf = 0, last = null;
  const changed = () => o.onChange(cam);
  const local = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const animate = started => {
    changed();
    if (!started || raf) return;
    const tick = () => { const more = step(cam); changed(); raf = more ? requestAnimationFrame(tick) : 0; };
    raf = requestAnimationFrame(tick);
  };
  const stop = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  const btnMask = b => ({ 0: 1, 1: 4, 2: 2 })[b] || 0;

  function onDown(e) {
    e.stopPropagation();
    if (!g && o.onPointer && o.onPointer('down', e, local(e))) { e.preventDefault(); return; }
    const mid = e.button === 1 || (o.threeButtonAlt && e.button === 0 && e.altKey);
    if (!mid || g) return;
    e.preventDefault();
    const kind = e.shiftKey && e.ctrlKey ? null : e.shiftKey ? 'pan' : e.ctrlKey ? 'zoom' : 'orbit';
    if (!kind) return;
    stop();
    last = local(e);
    g = begin(cam, kind, last[0], last[1], o);
    gBtn = e.button; gId = e.pointerId;
    try { el.setPointerCapture(e.pointerId); } catch (err) { }
    el.focus({ preventScroll: true });
    changed();
  }
  function onMove(e) {
    e.stopPropagation();
    if (!g) { if (o.onPointer) o.onPointer('move', e, local(e)); return; }
    if (e.pointerId !== gId) return;
    if (!(e.buttons & btnMask(gBtn))) { g = null; changed(); return; }
    last = local(e);
    drag(cam, g, last[0], last[1]);
    changed();
  }
  function onUp(e) { e.stopPropagation(); if (g && e.button === gBtn) { g = null; changed(); } else if (!g && o.onPointer) o.onPointer('up', e, local(e)); }
  function onWheel(e) {
    e.preventDefault();
    if (g) return;
    stop();
    wheel(cam, e.deltaY < 0 ? 1 : -1, cam.set.zoomToPointer ? local(e) : null);
    changed();
  }
  function onKey(e) {
    if (g) {
      if (e.key === 'Escape') { cancel(cam, g); g = null; changed(); e.preventDefault(); }
      else if (e.key === 'Alt' && g.kind === 'orbit' && !g.snap) { e.preventDefault(); setSnap(cam, g, true); changed(); }
      return;
    }
    if (o.onKey && o.onKey(e)) { e.preventDefault(); return; }
    const views = { Numpad1: ['front', 'back'], Numpad3: ['right', 'left'], Numpad7: ['top', 'bottom'] }[e.code];
    const turn = { Numpad4: 'left', Numpad6: 'right', Numpad8: 'up', Numpad2: 'down' }[e.code];
    let started = false;
    stop();
    if (views) started = viewAxis(cam, views[e.ctrlKey ? 1 : 0], o.selectionCentre);
    else if (turn && e.ctrlKey) panKey(cam, turn);
    else if (turn && !e.shiftKey) started = orbitKey(cam, turn, undefined, o.selectionCentre);
    else if (e.code === 'Numpad9') started = orbitKey(cam, 'right', 180, o.selectionCentre);
    else if (e.code === 'Numpad5') toggleOrtho(cam);
    else if (e.code === 'NumpadAdd') wheel(cam, 1, null);
    else if (e.code === 'NumpadSubtract') wheel(cam, -1, null);
    else if (e.code === 'NumpadDecimal' && o.selected) { const b = o.selected(); if (b) started = frameBox(cam, b[0], b[1]); }
    else if (e.code === 'Home' && o.bounds) { const b = o.bounds(); if (b) started = frameBox(cam, b[0], b[1]); }
    else return;
    e.preventDefault();
    animate(started);
  }
  function onKeyUp(e) { if (!g && o.onKeyUp) o.onKeyUp(e); if (g && e.key === 'Alt' && g.kind === 'orbit' && g.snap) { e.preventDefault(); setSnap(cam, g, false); changed(); } }
  const onAux = e => { e.stopPropagation(); if (e.button === 1) e.preventDefault(); };
  const fit = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) { cam.w = r.width; cam.h = r.height; update(cam); changed(); } };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
  ro?.observe(el); fit();
  if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
  const enter = () => setKeyMode('3d', frame), leave = () => { if (!frame.busy()) setKeyMode('design', frame); };
  const down3d = () => setKeyMode('3d', frame);
  el.addEventListener('pointerdown', down3d, true);
  el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', leave);
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('auxclick', onAux);
  const frame = { el, left: () => o.onLeave && o.onLeave(), key: onKey, keyup: onKeyUp, wheel: onWheel, passWheel: o.passWheel, busy: () => !!g || !!(o.busy && o.busy()), drop: () => { if (g) { cancel(cam, g); g = null; changed(); } }, onMode: o.onKeyMode, lock: !!o.lockKeys, passKey: o.passKey || null };      // (lock: keys stay 3D)
  FRAMES.add(frame);
  KEYS.frame = frame;
  setKeyMode('3d', frame);
  return {
    frame(b) { if (b) animate(frameBox(cam, b[0], b[1])); },
    detach() {
      FRAMES.delete(frame); ro?.disconnect(); stop();
      if (KEYS.frame === frame) { KEYS.frame = null; KEYS.mode = 'design'; }
      el.removeEventListener('pointerdown', down3d, true); el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('auxclick', onAux);
    },
  };
}

/* ---------------- key modes: 3D keys and Design keys ---------------- */
const KEYS = { frame: null, mode: 'design' };
function setKeyMode(mode, frame = KEYS.frame) {
  if (!frame || KEYS.frame !== frame) return;
  if (frame.lock && mode !== '3d') return;      // (attach's lockKeys: a view with no design around it, e.g. Typegen's 3D mode)
  if (KEYS.mode === mode) return;
  KEYS.mode = mode;
  if (frame.onMode) frame.onMode(mode);
}
const keyMode = () => KEYS.frame ? KEYS.mode : null;
const toggleKeyMode = () => setKeyMode(KEYS.mode === '3d' ? 'design' : '3d');
const isToggle = e => e.code === 'Space' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
const isPan = e => e.code === 'Space' && !e.ctrlKey && !e.altKey && !e.metaKey;
const menuOpen = () => { const p = typeof document !== 'undefined' && document.getElementById('pop'); return !!(p && !p.hidden) || !!(typeof document !== 'undefined' && document.querySelector('dialog[open], .seedlib, #help:not([hidden]), #histTape')); };
const typing = () => { const a = typeof document !== 'undefined' && document.activeElement; return !!(a && a.closest && a.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')); };
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('keydown', e => {
    const f = KEYS.frame;
    if (!f) return;
    if (f.passKey && !f.busy() && f.passKey(e)) return;      // (attach's passKey: keys the page around the view keeps, e.g. Ctrl O)
    if (isToggle(e)) { e.preventDefault(); e.stopImmediatePropagation(); toggleKeyMode(); return; }
    if (isPan(e) && !f.busy()) return;      // plain Space is the design's hand (the frame has no use for it unless a move is running)
    if (KEYS.mode !== '3d' && !f.busy()) return;
    if (typing() || menuOpen()) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape' && !f.busy()) { e.preventDefault(); f.left?.(); return; }
    f.key(e);
  }, true);
  window.addEventListener('keyup', e => {
    const f = KEYS.frame;
    if (!f || isToggle(e) || e.code === 'Space' || (KEYS.mode !== '3d' && !f.busy())) return;      // (Space's release always reaches the design, or its hand stays held)
    e.stopImmediatePropagation();
    f.keyup(e);
  }, true);
  // A wheel gesture stays with what it started over: a design scroll that carries a frame under the pointer goes on
  // scrolling the design instead of turning into a 3D zoom. A pause of WHEEL_GAP ms starts a new gesture. In Design keys
  // the design gets the wheel over a frame too.
  const WHEEL_GAP = 300;
  let wheelAt = -1e9, wheelOwner = null;
  window.addEventListener('wheel', e => {
    let hit = null;
    for (const f of FRAMES) if (f.el.contains(e.target)) { hit = f; break; }
    const same = e.timeStamp - wheelAt < WHEEL_GAP && (wheelOwner === null || FRAMES.has(wheelOwner));
    const owner = same ? wheelOwner : hit;
    wheelAt = e.timeStamp; wheelOwner = owner;
    if (!hit) return;
    e.stopImmediatePropagation();
    if (e.target.closest && e.target.closest('[data-no-cam]')) return;
    if (hit.busy()) return hit.wheel(e);
    if (owner !== hit || (KEYS.mode !== '3d' && KEYS.frame === hit)) { e.preventDefault(); return hit.passWheel?.(e); }
    hit.wheel(e);
  }, { capture: true, passive: false });
  window.addEventListener('blur', () => { for (const f of FRAMES) f.drop(); });
}

const TGCam3D = {
  create, update, toScreen, rayAt, pxSize, screenToWorldDelta, begin, drag, setSnap, cancel, wheel, zoomBy, moveTo, step, stopAnim,
  frameBox, viewAxis, orbitKey, panKey, toggleOrtho, nearestAxisView, axisRot, attach, SETTINGS, AXIS_VIEWS, keyMode, setKeyMode, toggleKeyMode,
  math: { qAxis, qMul, qInv, qUnit, qApply, qAngle, qSlerp, qLookAlong, mApply, mMul, vAngle },
};
if (typeof module !== 'undefined') module.exports = TGCam3D; else window.TGCam3D = TGCam3D;
})();
