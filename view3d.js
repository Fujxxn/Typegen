/* TGView3D: Blender 3D viewport navigation (source/blender/editors/space_view3d/view3d_navigate*.cc and the code they call),
   ported to JavaScript. Blender is GPL-2.0-or-later; this port is a derived work under the same licence. */
(function () {
'use strict';

/* ---------------- blenlib maths ---------------- */
const M_PI = Math.PI, M_PI_2 = Math.PI / 2, M_SQRT2 = Math.SQRT2, M_SQRT1_2 = Math.SQRT1_2, FLT_EPSILON = 1.1920929e-7;
const DEG2RADF = d => d * (M_PI / 180);
const safe_acosf = a => Math.acos(Math.max(-1, Math.min(1, a)));
const safe_asinf = a => Math.asin(Math.max(-1, Math.min(1, a)));
const angle_wrap_rad = a => ((a + M_PI) % (2 * M_PI) + 2 * M_PI) % (2 * M_PI) - M_PI;
const interpf = (target, origin, fac) => fac * target + (1 - fac) * origin;

const dot_v3v3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len_v3 = a => Math.sqrt(dot_v3v3(a, a));
const len_v3v3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const len_squared_v3v3 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const sub_v3_v3v3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add_v3_v3v3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul_v3_fl = (a, f) => [a[0] * f, a[1] * f, a[2] * f];
const madd_v3_v3fl = (r, a, f) => [r[0] + a[0] * f, r[1] + a[1] * f, r[2] + a[2] * f];
const negate_v3 = a => [-a[0], -a[1], -a[2]];
const mid_v3_v3v3 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const interp_v3_v3v3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross_v3_v3v3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const equals_v3v3 = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const equals_v4v4 = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
const len_v2 = a => Math.hypot(a[0], a[1]);
const len_v2v2_int = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function normalize_v3(a) { const l = len_v3(a); return [l !== 0 ? a.map(v => v / l) : [0, 0, 0], l]; }
function angle_normalized_v3v3(v1, v2) {
  if (dot_v3v3(v1, v2) >= 0) return 2 * safe_asinf(len_v3v3(v1, v2) / 2);
  return M_PI - 2 * safe_asinf(len_v3v3(v1, negate_v3(v2)) / 2);
}
const angle_v3v3 = (a, b) => angle_normalized_v3v3(normalize_v3(a)[0], normalize_v3(b)[0]);
function axis_dominant_v3_single(v) { const x = Math.abs(v[0]), y = Math.abs(v[1]), z = Math.abs(v[2]); return x > y ? (x > z ? 0 : 2) : (y > z ? 1 : 2); }
function ortho_v3_v3(v) {
  switch (axis_dominant_v3_single(v)) {
    case 0: return [-v[1] - v[2], v[0], v[0]];
    case 1: return [v[1], -v[0] - v[2], v[1]];
    default: return [v[2], v[2], -v[0] - v[1]];
  }
}

const unit_qt = () => [1, 0, 0, 0];
const dot_qtqt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const conjugate_qt = q => [q[0], -q[1], -q[2], -q[3]];
const invert_qt_normalized = conjugate_qt;
function normalize_qt(q) {
  const len = Math.sqrt(dot_qtqt(q, q));
  return len !== 0 ? q.map(v => v / len) : [0, 1, 0, 0];
}
function mul_qt_qtqt(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] + a[2] * b[0] + a[3] * b[1] - a[1] * b[3],
    a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1],
  ];
}
function mul_qt_v3(q, v) {
  let r0 = v[0], r1 = v[1], r2 = v[2];
  const t0 = -q[1] * r0 - q[2] * r1 - q[3] * r2;
  let t1 = q[0] * r0 + q[2] * r2 - q[3] * r1;
  let t2 = q[0] * r1 + q[3] * r0 - q[1] * r2;
  r2 = q[0] * r2 + q[1] * r1 - q[2] * r0;
  r0 = t1; r1 = t2;
  t1 = t0 * -q[1] + r0 * q[0] - r1 * q[3] + r2 * q[2];
  t2 = t0 * -q[2] + r1 * q[0] - r2 * q[1] + r0 * q[3];
  r2 = t0 * -q[3] + r2 * q[0] - r0 * q[2] + r1 * q[1];
  return [t1, t2, r2];
}
function axis_angle_normalized_to_quat(axis, angle) { const phi = 0.5 * angle, si = Math.sin(phi); return [Math.cos(phi), axis[0] * si, axis[1] * si, axis[2] * si]; }
function axis_angle_to_quat(axis, angle) { const [nor, l] = normalize_v3(axis); return l !== 0 ? axis_angle_normalized_to_quat(nor, angle) : unit_qt(); }
function axis_angle_to_quat_single(axis, angle) { const q = [Math.cos(angle * 0.5), 0, 0, 0]; q['XYZ'.indexOf(axis) + 1] = Math.sin(angle * 0.5); return q; }
function rotation_between_vecs_to_quat(v1, v2) {
  const [axis, l] = normalize_v3(cross_v3_v3v3(v1, v2));
  if (l > FLT_EPSILON) return axis_angle_normalized_to_quat(axis, angle_normalized_v3v3(v1, v2));
  if (dot_v3v3(v1, v2) > 0) return unit_qt();
  return axis_angle_to_quat(ortho_v3_v3(v1), M_PI);
}
function rotation_between_quats_to_quat(q1, q2) { const t = conjugate_qt(q1), k = 1 / dot_qtqt(t, t); return mul_qt_qtqt(t.map(v => v * k), q2); }
const angle_normalized_qt = q => 2 * safe_acosf(q[0]);
const angle_normalized_qtqt = (q1, q2) => angle_normalized_qt(rotation_between_quats_to_quat(q1, q2));
const angle_qtqt = (q1, q2) => angle_normalized_qtqt(normalize_qt(q1), normalize_qt(q2));
function angle_signed_normalized_qtqt(q1, q2) { return dot_qtqt(q1, q2) >= 0 ? angle_normalized_qtqt(q1, q2) : -angle_normalized_qtqt(q1, q2.map(v => -v)); }
function angle_signed_qtqt(q1, q2) { return dot_qtqt(q1, q2) >= 0 ? angle_qtqt(q1, q2) : -angle_qtqt(q1, q2.map(v => -v)); }
function interp_dot_slerp(t, cosom) {
  const eps = 1e-4;
  if (Math.abs(cosom) < 1 - eps) { const omega = Math.acos(cosom), sinom = Math.sin(omega); return [Math.sin((1 - t) * omega) / sinom, Math.sin(t * omega) / sinom]; }
  return [1 - t, t];
}
function interp_qt_qtqt(a, b, t) {
  let cosom = dot_qtqt(a, b), quat = a;
  if (cosom < 0) { cosom = -cosom; quat = a.map(v => -v); }
  const w = interp_dot_slerp(t, cosom);
  return [0, 1, 2, 3].map(i => w[0] * quat[i] + w[1] * b[i]);
}
function quat_to_mat3(q) {
  const q0 = M_SQRT2 * q[0], q1 = M_SQRT2 * q[1], q2 = M_SQRT2 * q[2], q3 = M_SQRT2 * q[3];
  const qda = q0 * q1, qdb = q0 * q2, qdc = q0 * q3, qaa = q1 * q1, qab = q1 * q2, qac = q1 * q3, qbb = q2 * q2, qbc = q2 * q3, qcc = q3 * q3;
  return [[1 - qbb - qcc, qdc + qab, -qdb + qac], [-qdc + qab, 1 - qaa - qcc, qda + qbc], [qdb + qac, -qda + qbc, 1 - qaa - qbb]];
}
const F = Math.fround;
function vec_to_quat(vec, axis, upflag) {
  const eps = F(1e-4);
  vec = vec.map(F);
  let q = unit_qt();
  const len = F(Math.sqrt(F(F(F(vec[0] * vec[0]) + F(vec[1] * vec[1])) + F(vec[2] * vec[2]))));
  if (len === 0) return q;
  let tvec, nor, co;
  if (axis > 2) { tvec = vec.slice(); axis -= 3; } else tvec = vec.map(v => -v);
  if (axis === 0) { nor = [0, -tvec[2], tvec[1]]; if (F(Math.abs(tvec[1]) + Math.abs(tvec[2])) < eps) nor[1] = 1; co = tvec[0]; }
  else if (axis === 1) { nor = [tvec[2], 0, -tvec[0]]; if (F(Math.abs(tvec[0]) + Math.abs(tvec[2])) < eps) nor[2] = 1; co = tvec[1]; }
  else { nor = [-tvec[1], tvec[0], 0]; if (F(Math.abs(tvec[0]) + Math.abs(tvec[1])) < eps) nor[0] = 1; co = tvec[2]; }
  co = F(co / len);
  const nl = F(Math.sqrt(F(F(F(nor[0] * nor[0]) + F(nor[1] * nor[1])) + F(nor[2] * nor[2]))));
  nor = nl !== 0 ? nor.map(v => F(v / nl)) : [0, 0, 0];
  const phi = F(0.5 * F(Math.acos(Math.max(-1, Math.min(1, co))))), si0 = F(Math.sin(phi)), co0 = F(Math.cos(phi));
  q = [co0, F(nor[0] * si0), F(nor[1] * si0), F(nor[2] * si0)];
  if (axis !== upflag) {
    const fp = quat_to_mat3(q)[2].map(F);
    let angle;
    if (axis === 0) angle = upflag === 1 ? 0.5 * Math.atan2(fp[2], fp[1]) : -0.5 * Math.atan2(fp[1], fp[2]);
    else if (axis === 1) angle = upflag === 0 ? -0.5 * Math.atan2(fp[2], fp[0]) : 0.5 * Math.atan2(fp[0], fp[2]);
    else angle = upflag === 0 ? 0.5 * Math.atan2(-fp[1], -fp[0]) : -0.5 * Math.atan2(-fp[0], -fp[1]);
    angle = F(angle);
    const c = F(Math.cos(angle)), si = F(F(Math.sin(angle)) / len);
    q = mul_qt_qtqt([c, F(tvec[0] * si), F(tvec[1] * si), F(tvec[2] * si)], q).map(F);
  }
  return q;
}
const OB_POSY = 1, OB_NEGZ = 5;

const M = (c, r) => c * 4 + r;
function unit_m4() { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; }
function quat_to_mat4(q) { const m3 = quat_to_mat3(q), m = unit_m4(); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[M(c, r)] = m3[c][r]; return m; }
function translate_m4(m, tx, ty, tz) { for (let r = 0; r < 4; r++) m[M(3, r)] += tx * m[M(0, r)] + ty * m[M(1, r)] + tz * m[M(2, r)]; }
function mul_m4_m4m4(a, b) {
  const m = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[M(k, r)] * b[M(c, k)]; m[M(c, r)] = s; }
  return m;
}
function invert_m4_m4(a) {
  const m = a, inv = new Float64Array(16);
  inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
  inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
  inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
  inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
  inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
  inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
  inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
  inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
  inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
  inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
  inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
  inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
  inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
  inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
  inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
  inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
  const det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
  if (det === 0) return null;
  for (let i = 0; i < 16; i++) inv[i] /= det;
  return inv;
}
const mul_project_m4_v3_zfac = (m, co) => m[M(0, 3)] * co[0] + m[M(1, 3)] * co[1] + m[M(2, 3)] * co[2] + m[M(3, 3)];
const mul_mat3_m4_v3 = (m, v) => [0, 1, 2].map(r => m[M(0, r)] * v[0] + m[M(1, r)] * v[1] + m[M(2, r)] * v[2]);
const mul_m4_v4 = (m, v) => [0, 1, 2, 3].map(r => m[M(0, r)] * v[0] + m[M(1, r)] * v[1] + m[M(2, r)] * v[2] + m[M(3, r)] * v[3]);
const col3 = (m, c) => [m[M(c, 0)], m[M(c, 1)], m[M(c, 2)]];
function frustum_m4(l, r, b, t, n, f) {
  const m = new Float64Array(16);
  m[M(0, 0)] = 2 * n / (r - l); m[M(1, 1)] = 2 * n / (t - b);
  m[M(2, 0)] = (r + l) / (r - l); m[M(2, 1)] = (t + b) / (t - b); m[M(2, 2)] = -(f + n) / (f - n); m[M(2, 3)] = -1;
  m[M(3, 2)] = -2 * f * n / (f - n);
  return m;
}
function ortho_m4(l, r, b, t, n, f) {
  const m = unit_m4();
  m[M(0, 0)] = 2 / (r - l); m[M(1, 1)] = 2 / (t - b); m[M(2, 2)] = -2 / (f - n);
  m[M(3, 0)] = -(r + l) / (r - l); m[M(3, 1)] = -(t + b) / (t - b); m[M(3, 2)] = -(f + n) / (f - n);
  return m;
}

/* ---------------- the view's data (DNA_view3d_types.h) and Blender's factory defaults ---------------- */
const RV3D_VIEW_USER = 0, RV3D_VIEW_FRONT = 1, RV3D_VIEW_BACK = 2, RV3D_VIEW_LEFT = 3, RV3D_VIEW_RIGHT = 4, RV3D_VIEW_TOP = 5, RV3D_VIEW_BOTTOM = 6;
const RV3D_VIEW_IS_AXIS = v => v >= RV3D_VIEW_FRONT && v <= RV3D_VIEW_BOTTOM;
const RV3D_PERSP = 'PERSP', RV3D_ORTHO = 'ORTHO';
const DEFAULT_SENSOR_WIDTH = 36, CAMERA_PARAM_ZOOM_INIT_PERSP = 2;
const V3D_OP_TRACKBALLSIZE = 1.1, VIEW3D_MARGIN = 1.4;
const U = {
  view_rotate_sensitivity_turntable: DEG2RADF(0.4), view_rotate_sensitivity_trackball: 1,
  trackball: false,
  viewzoom: 'DOLLY',
  zoom_horiz: false, zoom_invert: false,
  zoom_to_mousepos: false,
  orbit_selection: false,
  autopersp: true,
  smooth_viewtx: 200,
  pad_rot_angle: 15,
  scale_fac: 1,
};
const view3d_quat_axis = [
  [[M_SQRT1_2, -M_SQRT1_2, 0, 0], [0.5, -0.5, -0.5, 0.5], [0, 0, -M_SQRT1_2, M_SQRT1_2], [-0.5, 0.5, -0.5, 0.5]],
  [[0, 0, -M_SQRT1_2, -M_SQRT1_2], [0.5, 0.5, -0.5, -0.5], [M_SQRT1_2, M_SQRT1_2, 0, 0], [0.5, 0.5, 0.5, 0.5]],
  [[0.5, -0.5, 0.5, 0.5], [0, -M_SQRT1_2, 0, M_SQRT1_2], [-0.5, -0.5, -0.5, 0.5], [-M_SQRT1_2, 0, -M_SQRT1_2, 0]],
  [[0.5, -0.5, -0.5, -0.5], [M_SQRT1_2, 0, -M_SQRT1_2, 0], [0.5, 0.5, -0.5, 0.5], [0, M_SQRT1_2, 0, M_SQRT1_2]],
  [[1, 0, 0, 0], [M_SQRT1_2, 0, 0, M_SQRT1_2], [0, 0, 0, 1], [-M_SQRT1_2, 0, 0, M_SQRT1_2]],
  [[0, -1, 0, 0], [0, -M_SQRT1_2, -M_SQRT1_2, 0], [0, 0, -1, 0], [0, M_SQRT1_2, -M_SQRT1_2, 0]],
];

function create(o = {}) {
  const view = {
    v3d: { lens: 50, clip_start: 0.01, clip_end: 1000, grid: 1, ...(o.v3d || {}) },
    rv3d: {
      ofs: [0, 0, 0], viewquat: normalize_qt([0.7804826498, -0.4835360646, -0.2087036222, -0.3368716240]), dist: 14.9888010025,
      persp: RV3D_PERSP, view: RV3D_VIEW_USER, view_axis_roll: 0, lpersp: RV3D_PERSP,
      viewmat: null, viewinv: null, winmat: null, persmat: null, persinv: null, is_persp: true, sms: null,
      ...(o.rv3d || {}),
    },
    region: { winx: o.winx || 800, winy: o.winy || 600 },
    U: { ...U, ...(o.U || {}) },
  };
  view3d_update(view);
  return view;
}
const winrct = r => ({ xmin: 0, ymin: 0, xmax: r.winx - 1, ymax: r.winy - 1 });
const BLI_rcti_size_x = rc => rc.xmax - rc.xmin, BLI_rcti_size_y = rc => rc.ymax - rc.ymin;
const BLI_rcti_cent_x = rc => Math.trunc((rc.xmin + rc.xmax) / 2), BLI_rcti_cent_y = rc => Math.trunc((rc.ymin + rc.ymax) / 2);

/* ---------------- matrices: view3d_winmatrix_set, view3d_viewmatrix_set ---------------- */
function ED_view3d_viewplane_get(view) {
  const { v3d, rv3d, region } = view, winx = region.winx, winy = region.winy;
  const p = { lens: v3d.lens, clip_start: v3d.clip_start, clip_end: v3d.clip_end, zoom: 1, is_ortho: false, ortho_scale: 6 };
  const sensor_size = DEFAULT_SENSOR_WIDTH;
  if (rv3d.persp === RV3D_ORTHO) {
    p.clip_end *= 0.5; p.clip_start = -p.clip_end;
    p.is_ortho = true;
    p.ortho_scale = rv3d.dist * sensor_size / v3d.lens;
    p.zoom = CAMERA_PARAM_ZOOM_INIT_PERSP;
  } else p.zoom = CAMERA_PARAM_ZOOM_INIT_PERSP;
  p.lens = Math.max(p.lens, 1e-9); p.ortho_scale = Math.max(p.ortho_scale, 1e-9); p.clip_end = Math.max(p.clip_end, p.clip_start + 1e-3);
  const ycor = 1, winy_cor = ycor * winy, frame_aspect = winy_cor / winx;
  const frame_x = Math.min(winx, winy_cor / frame_aspect), frame_size = [frame_x, frame_x * frame_aspect];
  let pixsize = p.is_ortho ? p.ortho_scale : (sensor_size * p.clip_start) / p.lens;
  const fit_hor = 1 >= frame_aspect;
  const viewfac = fit_hor ? frame_size[0] : frame_size[1];
  pixsize /= viewfac;
  pixsize *= p.zoom;
  return { xmin: -0.5 * winx * pixsize, ymin: -0.5 * ycor * winy * pixsize, xmax: 0.5 * winx * pixsize, ymax: 0.5 * ycor * winy * pixsize,
    clip_start: p.clip_start, clip_end: p.clip_end, is_ortho: p.is_ortho, pixsize };
}
function view3d_winmatrix_set(view) {
  const vp = ED_view3d_viewplane_get(view);
  view.rv3d.is_persp = !vp.is_ortho;
  view.rv3d.winmat = (vp.is_ortho ? ortho_m4 : frustum_m4)(vp.xmin, vp.xmax, vp.ymin, vp.ymax, vp.clip_start, vp.clip_end);
  view.rv3d.pixsize = vp.pixsize;
}
function view3d_viewmatrix_set(view) {
  const rv3d = view.rv3d, m = quat_to_mat4(rv3d.viewquat);
  if (rv3d.persp === RV3D_PERSP) m[M(3, 2)] -= rv3d.dist;
  translate_m4(m, rv3d.ofs[0], rv3d.ofs[1], rv3d.ofs[2]);
  rv3d.viewmat = m;
}
function view3d_update(view) {
  view3d_winmatrix_set(view);
  view3d_viewmatrix_set(view);
  const rv3d = view.rv3d;
  rv3d.viewinv = invert_m4_m4(rv3d.viewmat);
  rv3d.persmat = mul_m4_m4m4(rv3d.winmat, rv3d.viewmat);
  rv3d.persinv = invert_m4_m4(rv3d.persmat);
}

/* ---------------- projection helpers ---------------- */
function ED_view3d_calc_zfac(rv3d, co) {
  let zfac = mul_project_m4_v3_zfac(rv3d.persmat, co);
  if (zfac < 1e-6 && zfac > -1e-6) zfac = 1;
  if (zfac < 0) zfac = -zfac;
  return zfac;
}
function ED_view3d_win_to_delta(view, xy_delta, zfac, precise = false) {
  const { rv3d, region } = view;
  const dx = 2 * xy_delta[0] * zfac / region.winx, dy = 2 * xy_delta[1] * zfac / region.winy;
  if (precise) {
    const wininv = invert_m4_m4(rv3d.winmat);
    const r = [wininv[M(0, 0)] * dx + wininv[M(1, 0)] * dy, wininv[M(0, 1)] * dx + wininv[M(1, 1)] * dy, wininv[M(0, 2)] * dx + wininv[M(1, 2)] * dy];
    return mul_mat3_m4_v3(rv3d.viewinv, r);
  }
  const p = rv3d.persinv;
  return [p[M(0, 0)] * dx + p[M(1, 0)] * dy, p[M(0, 1)] * dx + p[M(1, 1)] * dy, p[M(0, 2)] * dx + p[M(1, 2)] * dy];
}
function project(view, co) {
  const v = mul_m4_v4(view.rv3d.persmat, [co[0], co[1], co[2], 1]);
  if (v[3] <= 0) return null;
  return [(view.region.winx / 2) + (view.region.winx / 2) * v[0] / v[3], (view.region.winy / 2) + (view.region.winy / 2) * v[1] / v[3], v[3]];
}

/* ---------------- distance helpers ---------------- */
const ED_view3d_dist_soft_min_get = (v3d, use_persp_range) => use_persp_range ? v3d.clip_start * 1.5 : v3d.grid * 0.001;
const ED_view3d_dist_soft_range_get = (v3d, use_persp_range) => ({ min: ED_view3d_dist_soft_min_get(v3d, use_persp_range), max: v3d.clip_end * 10 });
const focallength_to_fov = (focal_length, sensor) => 2 * Math.atan((sensor / 2) / focal_length);
const ED_view3d_radius_to_dist_persp = (angle, radius) => radius * (1 / Math.tan(angle / 2));
const ED_view3d_radius_to_dist_ortho = (lens, radius) => radius / (DEFAULT_SENSOR_WIDTH / lens);
function ED_view3d_radius_to_dist(view, persp, use_aspect, radius) {
  const { v3d, region } = view;
  let dist;
  if (persp === RV3D_ORTHO) dist = ED_view3d_radius_to_dist_ortho(v3d.lens, radius);
  else {
    let angle = focallength_to_fov(v3d.lens, DEFAULT_SENSOR_WIDTH);
    angle = Math.atan(Math.tan(angle / 2) * CAMERA_PARAM_ZOOM_INIT_PERSP) * 2;
    dist = ED_view3d_radius_to_dist_persp(angle, radius);
  }
  if (use_aspect && region.winx && region.winy) { let aspect = region.winx / region.winy; if (aspect < 1) aspect = 1 / aspect; dist *= aspect; }
  return dist;
}
function ED_view3d_quat_from_axis_view(view, roll) { return RV3D_VIEW_IS_AXIS(view) ? view3d_quat_axis[view - RV3D_VIEW_FRONT][roll].slice() : null; }
function ED_view3d_quat_to_axis_view(quat, epsilon) {
  if (epsilon < Math.PI / 4) {
    for (let v = RV3D_VIEW_FRONT; v <= RV3D_VIEW_BOTTOM; v++) for (let r = 0; r <= 3; r++)
      if (Math.abs(angle_signed_qtqt(quat, view3d_quat_axis[v - 1][r])) < epsilon) return { view: v, roll: r };
    return null;
  }
  let best = Infinity, res = null;
  for (let v = RV3D_VIEW_FRONT; v <= RV3D_VIEW_BOTTOM; v++) for (let r = 0; r <= 3; r++) {
    const d = Math.abs(angle_signed_qtqt(quat, view3d_quat_axis[v - 1][r]));
    if (best > d) { best = d; res = { view: v, roll: r }; }
  }
  return res;
}
const ED_view3d_axis_view_opposite = v => ({ 1: 2, 2: 1, 3: 4, 4: 3, 5: 6, 6: 5 })[v] || RV3D_VIEW_USER;
function ED_view3d_persp_ensure(view) {
  const rv3d = view.rv3d;
  if (rv3d.persp !== RV3D_PERSP) { if (view.U.autopersp && RV3D_VIEW_IS_AXIS(rv3d.view)) rv3d.persp = RV3D_PERSP; return true; }
  return false;
}

/* ---------------- orbit helpers ---------------- */
function calctrackballvec(rect, event_xy) {
  const radius = V3D_OP_TRACKBALLSIZE, t = radius / M_SQRT2;
  const size = [BLI_rcti_size_x(rect), BLI_rcti_size_y(rect)], size_min = Math.min(size[0], size[1]);
  const aspect = [size_min / size[0], size_min / size[1]];
  const r = [(event_xy[0] - BLI_rcti_cent_x(rect)) / ((size[0] * aspect[0]) / 2), (event_xy[1] - BLI_rcti_cent_y(rect)) / ((size[1] * aspect[1]) / 2), 0];
  const d = len_v2(r);
  r[2] = d < t ? Math.sqrt(radius * radius - d * d) : (t * t) / d;
  return r;
}
function view3d_orbit_apply_dyn_ofs(ofs_old, viewquat_old, viewquat_new, dyn_ofs) {
  let q = mul_qt_qtqt(invert_qt_normalized(viewquat_old), viewquat_new);
  q = invert_qt_normalized(q);
  return add_v3_v3v3(mul_qt_v3(q, sub_v3_v3v3(ofs_old, dyn_ofs)), dyn_ofs);
}
function view3d_orbit_apply_dyn_ofs_ortho_correction(ofs, viewquat_old, viewquat_new, dyn_ofs) {
  const view_z_init = mul_qt_v3(invert_qt_normalized(viewquat_old), [0, 0, 1]);
  const view_z_curr = mul_qt_v3(invert_qt_normalized(viewquat_new), [0, 0, 1]);
  const angle_cos = Math.max(0, dot_v3v3(view_z_init, view_z_curr));
  if (angle_cos < 1) {
    const ofs_delta = dot_v3v3(view_z_curr, dyn_ofs) - dot_v3v3(view_z_curr, ofs);
    if (ofs_delta !== 0) return madd_v3_v3fl(ofs, view_z_curr, ofs_delta * (Math.acos(angle_cos) / M_PI_2));
  }
  return ofs;
}
function viewrotate_apply_dyn_ofs(vod, viewquat_new) {
  if (!vod.use_dyn_ofs) return;
  const rv3d = vod.view.rv3d;
  rv3d.ofs = view3d_orbit_apply_dyn_ofs(vod.init.ofs, vod.init.quat, viewquat_new, vod.dyn_ofs);
  if (vod.use_dyn_ofs_ortho_correction) rv3d.ofs = view3d_orbit_apply_dyn_ofs_ortho_correction(rv3d.ofs, vod.init.quat, viewquat_new, vod.dyn_ofs);
}

/* ---------------- ViewOpsData: one navigation gesture ---------------- */
function viewops_data_create(view, nav, xy, opts = {}) {
  const { rv3d, region } = view, U = view.U;
  const vod = { view, nav, init: {}, prev: {}, curr: {}, reverse: 1, axis_snap: false, use_dyn_ofs: false, dyn_ofs: [0, 0, 0], use_dyn_ofs_ortho_correction: false };
  vod.init.dist = rv3d.dist; vod.init.ofs = rv3d.ofs.slice(); vod.init.quat = rv3d.viewquat.slice(); vod.init.persp = rv3d.persp; vod.init.view = rv3d.view; vod.init.view_axis_roll = rv3d.view_axis_roll;
  if (nav.persp_ensure && ED_view3d_persp_ensure(view)) view3d_update(view);
  if (nav.orbit_select && U.orbit_selection && opts.orbit_center) {
    const c = opts.orbit_center();
    if (c) { vod.dyn_ofs = negate_v3(c); vod.use_dyn_ofs = true; vod.init.dist = rv3d.dist; vod.init.ofs = rv3d.ofs.slice(); }
  }
  if (nav.init_zfac) vod.init.zfac = ED_view3d_calc_zfac(rv3d, negate_v3(rv3d.ofs));
  vod.init.persp_with_auto_persp_applied = rv3d.persp;
  vod.init.event_xy = xy.slice(); vod.prev.event_xy = xy.slice(); vod.init.event_xy_offset = [0, 0];
  vod.init.trackvec = calctrackballvec(winrct(region), xy);
  vod.curr.viewquat = rv3d.viewquat.slice();
  if (rv3d.persmat[M(2, 1)] < 0) vod.reverse = -1;
  vod.prev.time = performanceNow();
  return vod;
}
function state_restore(vod) {
  const rv3d = vod.view.rv3d;
  rv3d.dist = vod.init.dist; rv3d.ofs = vod.init.ofs.slice(); rv3d.viewquat = vod.init.quat.slice();
  rv3d.persp = vod.init.persp; rv3d.view = vod.init.view; rv3d.view_axis_roll = vod.init.view_axis_roll;
  view3d_update(vod.view);
}
const performanceNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
const NAV = {
  rotate: { name: 'rotate', persp_ensure: true, orbit_select: true },
  move: { name: 'move', init_zfac: true },
  zoom: { name: 'zoom', zoom_to_mouse: true },
  orbit: { name: 'orbit', orbit_select: true },
  pan: { name: 'pan', init_zfac: true },
};

/* ---------------- rotate ---------------- */
function viewrotate_apply_snap(vod) {
  const axis_limit = DEG2RADF(45 / 3), view = vod.view, rv3d = view.rv3d;
  const zaxis = normalize_v3(mul_qt_v3(invert_qt_normalized(vod.curr.viewquat), [0, 0, 1]))[0];
  let zaxis_best = null;
  for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) {
    if (!(x || y || z)) continue;
    const zaxis_test = normalize_v3([x, y, z])[0];
    if (angle_normalized_v3v3(zaxis_test, zaxis) < axis_limit) zaxis_best = zaxis_test;
  }
  if (zaxis_best) {
    let viewquat_align = normalize_qt(rotation_between_vecs_to_quat(zaxis_best, zaxis));
    viewquat_align = normalize_qt(mul_qt_qtqt(vod.curr.viewquat, viewquat_align));
    const viewquat_align_inv = invert_qt_normalized(viewquat_align);
    const quat_snap = invert_qt_normalized(normalize_qt(vec_to_quat(zaxis_best, OB_NEGZ, OB_POSY)));
    let best_angle = axis_limit, quat_best = null;
    for (let j = 0; j < 8; j++) {
      const quat_roll = normalize_qt(axis_angle_to_quat(zaxis_best, j * DEG2RADF(45)));
      const quat_final = normalize_qt(mul_qt_qtqt(quat_snap, quat_roll));
      const angle = angle_v3v3(mul_qt_v3(viewquat_align_inv, [1, 0, 0]), mul_qt_v3(invert_qt_normalized(quat_final), [1, 0, 0]));
      if (angle <= best_angle) { best_angle = angle; quat_best = quat_final; }
    }
    if (quat_best) {
      const a = ED_view3d_quat_to_axis_view(quat_best, 0.01);
      if (a) { rv3d.view = a.view; rv3d.view_axis_roll = a.roll; quat_best = ED_view3d_quat_from_axis_view(a.view, a.roll); }
      else { rv3d.view = RV3D_VIEW_USER; rv3d.view_axis_roll = 0; }
    } else quat_best = viewquat_align;
    rv3d.viewquat = quat_best;
    viewrotate_apply_dyn_ofs(vod, rv3d.viewquat);
    if (view.U.autopersp) { if (RV3D_VIEW_IS_AXIS(rv3d.view) && rv3d.persp === RV3D_PERSP) rv3d.persp = RV3D_ORTHO; }
  } else if (view.U.autopersp) rv3d.persp = vod.init.persp_with_auto_persp_applied;
}
function viewrotate_apply(vod, event_xy) {
  const view = vod.view, rv3d = view.rv3d, U = view.U;
  rv3d.view = RV3D_VIEW_USER;
  if (U.trackball) {
    const newvec = calctrackballvec(winrct(view.region), [event_xy[0] + vod.init.event_xy_offset[0], event_xy[1] + vod.init.event_xy_offset[1]]);
    const dvec = sub_v3_v3v3(newvec, vod.init.trackvec);
    let angle = (len_v3(dvec) / (2 * V3D_OP_TRACKBALLSIZE)) * M_PI;
    angle *= U.view_rotate_sensitivity_trackball;
    angle = angle_wrap_rad(angle);
    const q1 = axis_angle_to_quat(cross_v3_v3v3(vod.init.trackvec, newvec), angle);
    vod.curr.viewquat = mul_qt_qtqt(q1, vod.init.quat);
    viewrotate_apply_dyn_ofs(vod, vod.curr.viewquat);
  } else {
    const zvec_global = [0, 0, 1], sensitivity = U.view_rotate_sensitivity_turntable / U.scale_fac;
    const m = quat_to_mat3(vod.curr.viewquat);
    const m_inv = [[m[0][0], m[1][0], m[2][0]], [m[0][1], m[1][1], m[2][1]], [m[0][2], m[1][2], m[2][2]]];
    let xaxis;
    if (len_squared_v3v3(zvec_global, m_inv[2]) > 0.001) {
      xaxis = cross_v3_v3v3(zvec_global, m_inv[2]);
      if (dot_v3v3(xaxis, m_inv[0]) < 0) xaxis = negate_v3(xaxis);
      let fac = angle_normalized_v3v3(zvec_global, m_inv[2]) / M_PI;
      fac = Math.abs(fac - 0.5) * 2;
      fac = fac * fac;
      xaxis = interp_v3_v3v3(xaxis, m_inv[0], fac);
    } else xaxis = m_inv[0].slice();
    let quat_local_x = axis_angle_to_quat(xaxis, sensitivity * -(event_xy[1] - vod.prev.event_xy[1]));
    quat_local_x = mul_qt_qtqt(vod.curr.viewquat, quat_local_x);
    const quat_global_z = axis_angle_to_quat_single('Z', sensitivity * vod.reverse * (event_xy[0] - vod.prev.event_xy[0]));
    vod.curr.viewquat = mul_qt_qtqt(quat_local_x, quat_global_z);
    viewrotate_apply_dyn_ofs(vod, vod.curr.viewquat);
  }
  vod.curr.viewquat = normalize_qt(vod.curr.viewquat);
  rv3d.viewquat = vod.curr.viewquat.slice();
  if (vod.axis_snap) viewrotate_apply_snap(vod);
  vod.prev.event_xy = event_xy.slice();
  view3d_update(view);
}

/* ---------------- move ---------------- */
function viewmove_apply(vod, x, y) {
  const view = vod.view, event_ofs = [vod.prev.event_xy[0] - x, vod.prev.event_xy[1] - y];
  const dvec = ED_view3d_win_to_delta(view, event_ofs, vod.init.zfac, true);
  view.rv3d.ofs = sub_v3_v3v3(view.rv3d.ofs, dvec);
  vod.prev.event_xy = [x, y];
  view3d_update(view);
}

/* ---------------- zoom ---------------- */
function view_zoom_to_window_xy_3d(view, dfac, zoom_xy) {
  const { rv3d, region } = view, dist_new = rv3d.dist * dfac;
  if (zoom_xy) {
    const rc = winrct(region), tpos = negate_v3(rv3d.ofs);
    const xy_delta = [((zoom_xy[0] - rc.xmin) * 2 - region.winx) / 2, ((zoom_xy[1] - rc.ymin) * 2 - region.winy) / 2];
    const zfac = ED_view3d_calc_zfac(rv3d, tpos);
    const dvec = ED_view3d_win_to_delta(view, xy_delta, zfac);
    const tvec = negate_v3(add_v3_v3v3(tpos, dvec));
    rv3d.dist = dist_new;
    rv3d.ofs = madd_v3_v3fl(tvec, dvec, dfac);
  } else rv3d.dist = dist_new;
}
function viewzoom_scale_value(rc, viewzoom, zoom_invert, zoom_invert_force, xy_curr, xy_init, val, val_orig, timer, U) {
  let zfac;
  if (viewzoom === 'CONTINUE') {
    const time = performanceNow(), time_step = time - timer.last;
    let fac = U.zoom_horiz ? xy_init[0] - xy_curr[0] : xy_init[1] - xy_curr[1];
    fac /= U.scale_fac;
    if (zoom_invert !== zoom_invert_force) fac = -fac;
    zfac = 1 + (fac / 20) * time_step;
    timer.last = time;
  } else if (viewzoom === 'SCALE') {
    const ctr = [BLI_rcti_cent_x(rc), BLI_rcti_cent_y(rc)];
    let len_new = 5 * U.scale_fac + len_v2v2_int(ctr, xy_curr) / U.scale_fac, len_old = 5 * U.scale_fac + len_v2v2_int(ctr, xy_init) / U.scale_fac;
    if (zoom_invert_force) [len_new, len_old] = [len_old, len_new];
    zfac = val_orig * (len_old / Math.max(len_new, 1)) / val;
  } else {
    let len_new = 5 * U.scale_fac, len_old = 5 * U.scale_fac;
    if (U.zoom_horiz) { len_new += (rc.xmax - xy_curr[0]) / U.scale_fac; len_old += (rc.xmax - xy_init[0]) / U.scale_fac; }
    else { len_new += (rc.ymax - xy_curr[1]) / U.scale_fac; len_old += (rc.ymax - xy_init[1]) / U.scale_fac; }
    if (zoom_invert !== zoom_invert_force) [len_new, len_old] = [len_old, len_new];
    zfac = val_orig * (2 * ((len_new / Math.max(len_old, 1)) - 1) + 1) / val;
  }
  return zfac;
}
function viewzoom_apply_3d(vod, xy, zoom_to_pos) {
  const view = vod.view, rv3d = view.rv3d, U = view.U;
  const dist_range = ED_view3d_dist_soft_range_get(view.v3d, false);
  vod.prev.timer = vod.prev.timer || { last: vod.prev.time };
  let zfac = viewzoom_scale_value(winrct(view.region), U.viewzoom, U.zoom_invert, false, xy, vod.init.event_xy, rv3d.dist, vod.init.dist, vod.prev.timer, U);
  if (zfac !== 1) {
    zfac = Math.min(Math.max(zfac, dist_range.min / rv3d.dist), dist_range.max / rv3d.dist);
    view_zoom_to_window_xy_3d(view, zfac, zoom_to_pos ? vod.prev.event_xy : null);
  }
  rv3d.dist = Math.min(Math.max(rv3d.dist, dist_range.min), dist_range.max);
  view3d_update(view);
}
const viewzoom_apply = (vod, xy) => viewzoom_apply_3d(vod, xy, vod.view.U.zoom_to_mousepos);
function view_zoom_apply_step(view, delta, zoom_xy) {
  const rv3d = view.rv3d, dist_range = ED_view3d_dist_soft_range_get(view.v3d, false);
  if (delta < 0) { if (rv3d.dist < dist_range.max) view_zoom_to_window_xy_3d(view, 1.2, zoom_xy); }
  else if (rv3d.dist > dist_range.min) view_zoom_to_window_xy_3d(view, 1 / 1.2, zoom_xy);
  view3d_update(view);
}

/* ---------------- smooth view ---------------- */
const state_backup = (view) => ({ dist: view.rv3d.dist, lens: view.v3d.lens, quat: view.rv3d.viewquat.slice(), ofs: view.rv3d.ofs.slice() });
function state_apply(view, s) { view.rv3d.dist = s.dist; view.v3d.lens = s.lens; view.rv3d.viewquat = s.quat.slice(); view.rv3d.ofs = s.ofs.slice(); }
function ED_view3d_smooth_view(view, smooth_viewtx, sview) {
  const rv3d = view.rv3d, v3d = view.v3d;
  const sms = { dst: state_backup(view), src: state_backup(view), org: rv3d.sms ? rv3d.sms.org : state_backup(view), org_view: rv3d.view, org_view_axis_roll: rv3d.view_axis_roll, use_dyn_ofs: false };
  if (sview.ofs) sms.dst.ofs = sview.ofs.slice();
  if (sview.quat) sms.dst.quat = sview.quat.slice();
  if (sview.dist != null) sms.dst.dist = sview.dist;
  if (sview.lens != null) sms.dst.lens = sview.lens;
  if (sview.dyn_ofs) { sms.dyn_ofs = sview.dyn_ofs.slice(); sms.use_dyn_ofs = true; sms.dst.ofs = view3d_orbit_apply_dyn_ofs(sms.src.ofs, sms.src.quat, sms.dst.quat, sms.dyn_ofs); }
  if (sms.dst.dist === rv3d.dist && sms.dst.lens === v3d.lens && equals_v3v3(sms.dst.ofs, rv3d.ofs) && equals_v4v4(sms.dst.quat, rv3d.viewquat)) return false;
  if (smooth_viewtx) {
    rv3d.view = RV3D_VIEW_USER;
    sms.time_allowed = smooth_viewtx / 1000;
    if (sview.quat && !sview.ofs && sview.dist == null) sms.time_allowed *= Math.abs(angle_signed_normalized_qtqt(sms.dst.quat, sms.src.quat)) / M_PI;
    state_apply(view, sms.src);
    sms.time_start = performanceNow();
    rv3d.sms = sms;
    view3d_update(view);
    return true;
  }
  state_apply(view, sms.dst);
  view3d_update(view);
  return false;
}
function view3d_smoothview_apply_with_interp(view, factor) {
  const rv3d = view.rv3d, sms = rv3d.sms;
  rv3d.viewquat = interp_qt_qtqt(sms.src.quat, sms.dst.quat, factor);
  rv3d.ofs = sms.use_dyn_ofs ? view3d_orbit_apply_dyn_ofs(sms.src.ofs, sms.src.quat, rv3d.viewquat, sms.dyn_ofs) : interp_v3_v3v3(sms.src.ofs, sms.dst.ofs, factor);
  rv3d.dist = interpf(sms.dst.dist, sms.src.dist, factor);
  view.v3d.lens = interpf(sms.dst.lens, sms.src.lens, factor);
}
function view3d_smoothview_apply_and_finish(view) {
  const rv3d = view.rv3d, sms = rv3d.sms;
  state_apply(view, sms.dst);
  rv3d.view = sms.org_view; rv3d.view_axis_roll = sms.org_view_axis_roll;
  rv3d.sms = null;
}
function smoothview_step(view, now = performanceNow()) {
  const sms = view.rv3d.sms;
  if (!sms) return false;
  let factor = sms.time_allowed !== 0 ? (now - sms.time_start) / sms.time_allowed : 1;
  if (factor >= 1) view3d_smoothview_apply_and_finish(view);
  else { factor = 3 * factor * factor - 2 * factor * factor * factor; view3d_smoothview_apply_with_interp(view, factor); }
  view3d_update(view);
  return !!view.rv3d.sms;
}
function ED_view3d_smooth_view_force_finish(view) { if (view.rv3d.sms) { view3d_smoothview_apply_and_finish(view); view3d_update(view); } }

/* ---------------- operators: frame, axis views, numpad orbit and pan, perspective toggle ---------------- */
function view3d_from_minmax(view, min, max, do_zoom = true) {
  const rv3d = view.rv3d;
  ED_view3d_smooth_view_force_finish(view);
  const afm = sub_v3_v3v3(max, min), size = Math.max(afm[0], afm[1], afm[2]);
  let dist_new, persp;
  if (do_zoom) {
    if (rv3d.is_persp) persp = RV3D_PERSP;
    else if (size < 0.0001) do_zoom = false;
    else persp = RV3D_ORTHO;
    if (do_zoom) {
      dist_new = ED_view3d_radius_to_dist(view, persp, true, (size / 2) * VIEW3D_MARGIN);
      if (rv3d.is_persp) dist_new = Math.max(dist_new, ED_view3d_dist_soft_min_get(view.v3d, true));
    }
  }
  return ED_view3d_smooth_view(view, view.U.smooth_viewtx, { ofs: negate_v3(mid_v3_v3v3(min, max)), dist: do_zoom ? dist_new : null });
}
function axis_set_view(view, quat_, viewnum, view_axis_roll, perspo, orbit_center) {
  const rv3d = view.rv3d, U = view.U;
  const quat = normalize_qt(quat_);
  rv3d.view = viewnum; rv3d.view_axis_roll = view_axis_roll;
  if (U.autopersp) rv3d.persp = RV3D_VIEW_IS_AXIS(viewnum) ? RV3D_ORTHO : perspo;
  view3d_update(view);
  let dyn_ofs = null;
  if (U.orbit_selection && orbit_center) { const c = orbit_center(); if (c) dyn_ofs = negate_v3(c); }
  return ED_view3d_smooth_view(view, U.smooth_viewtx, { quat, dyn_ofs });
}
let perspo = RV3D_PERSP;
function view_axis(view, viewnum, relative = false, orbit_center = null) {
  const rv3d = view.rv3d;
  ED_view3d_smooth_view_force_finish(view);
  let view_axis_roll = 0;
  if (relative) {
    const vi = rv3d.viewinv;
    const quat_rotate = viewnum === RV3D_VIEW_LEFT ? axis_angle_to_quat(col3(vi, 1), -M_PI_2) : viewnum === RV3D_VIEW_RIGHT ? axis_angle_to_quat(col3(vi, 1), M_PI_2)
      : viewnum === RV3D_VIEW_TOP ? axis_angle_to_quat(col3(vi, 0), -M_PI_2) : viewnum === RV3D_VIEW_BOTTOM ? axis_angle_to_quat(col3(vi, 0), M_PI_2)
        : viewnum === RV3D_VIEW_BACK ? axis_angle_to_quat(col3(vi, 0), M_PI) : unit_qt();
    const quat_test = mul_qt_qtqt(rv3d.viewquat, quat_rotate);
    let angle_best = Infinity, view_best = -1, roll_best = -1;
    for (let i = RV3D_VIEW_FRONT; i <= RV3D_VIEW_BOTTOM; i++) for (let j = 0; j <= 3; j++) {
      const t = Math.abs(angle_signed_qtqt(ED_view3d_quat_from_axis_view(i, j), quat_test));
      if (angle_best > t) { angle_best = t; view_best = i; roll_best = j; }
    }
    if (view_best === -1) { view_best = RV3D_VIEW_FRONT; roll_best = 0; }
    if (!view.U.trackball && view_best !== RV3D_VIEW_TOP && view_best !== RV3D_VIEW_BOTTOM) roll_best = 0;
    viewnum = view_best; view_axis_roll = roll_best;
  }
  const started = axis_set_view(view, ED_view3d_quat_from_axis_view(viewnum, view_axis_roll), viewnum, view_axis_roll, perspo, orbit_center);
  perspo = rv3d.persp;
  return started;
}
function view_orbit(view, dir, angle = DEG2RADF(view.U.pad_rot_angle), orbit_center = null) {
  const rv3d = view.rv3d;
  ED_view3d_smooth_view_force_finish(view);
  const view_opposite = Math.abs(angle) === M_PI ? ED_view3d_axis_view_opposite(rv3d.view) : RV3D_VIEW_USER;
  const vod = viewops_data_create(view, NAV.orbit, [0, 0], { orbit_center });
  let quat_mul;
  if (dir === 'LEFT' || dir === 'RIGHT') quat_mul = axis_angle_to_quat_single('Z', dir === 'RIGHT' ? -angle : angle);
  else quat_mul = axis_angle_to_quat(col3(rv3d.viewinv, 0), dir === 'DOWN' ? -angle : angle);
  let quat_new = normalize_qt(mul_qt_qtqt(vod.curr.viewquat, quat_mul));
  if (view_opposite !== RV3D_VIEW_USER) { rv3d.view = view_opposite; quat_new = ED_view3d_quat_from_axis_view(view_opposite, rv3d.view_axis_roll); }
  else rv3d.view = RV3D_VIEW_USER;
  return ED_view3d_smooth_view(view, view.U.smooth_viewtx, { quat: quat_new, lens: view.v3d.lens, dyn_ofs: vod.use_dyn_ofs ? vod.dyn_ofs : null });
}
function view_pan(view, dir) {
  const vod = viewops_data_create(view, NAV.pan, [0, 0]);
  const x = dir === 'RIGHT' ? -32 : dir === 'LEFT' ? 32 : 0, y = dir === 'UP' ? -25 : dir === 'DOWN' ? 25 : 0;
  viewmove_apply(vod, vod.prev.event_xy[0] + x, vod.prev.event_xy[1] + y);
}
function view_persportho(view) {
  ED_view3d_smooth_view_force_finish(view);
  view.rv3d.persp = view.rv3d.persp !== RV3D_ORTHO ? RV3D_ORTHO : RV3D_PERSP;
  view3d_update(view);
}

/* ---------------- the keymap, for a browser element ---------------- */
function attach(el, view, opts = {}) {
  const o = Object.assign({ onChange() {}, emulate_3_button: false }, opts);
  let vod = null, anim = 0;
  const changed = () => o.onChange(view);
  const regionXY = e => { const r = el.getBoundingClientRect(); return [Math.round(e.clientX - r.left), Math.round(view.region.winy - (e.clientY - r.top))]; };
  const play = started => {
    changed();
    if (!started || anim) return;
    const tick = () => { const more = smoothview_step(view); changed(); anim = more ? requestAnimationFrame(tick) : 0; };
    anim = requestAnimationFrame(tick);
  };
  function down(e) {
    const mmb = e.button === 1 || (o.emulate_3_button && e.button === 0 && e.altKey);
    if (!mmb || vod) return;
    e.preventDefault();
    const nav = e.ctrlKey && !e.shiftKey ? NAV.zoom : e.shiftKey && !e.ctrlKey ? NAV.move : !e.ctrlKey && !e.shiftKey ? NAV.rotate : null;
    if (!nav) return;
    if (anim) { cancelAnimationFrame(anim); anim = 0; }
    ED_view3d_smooth_view_force_finish(view);
    const xy = regionXY(e);
    vod = viewops_data_create(view, nav, xy, o);
    if (nav === NAV.rotate && vod.use_dyn_ofs && !view.rv3d.is_persp) vod.use_dyn_ofs_ortho_correction = true;
    vod.button = e.button; vod.pointerId = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    el.focus?.({ preventScroll: true });
  }
  function apply(xy) {
    if (vod.nav === NAV.rotate) viewrotate_apply(vod, xy);
    else if (vod.nav === NAV.move) viewmove_apply(vod, xy[0], xy[1]);
    else viewzoom_apply(vod, xy);
    vod.last_xy = xy;
    changed();
  }
  function move(e) {
    if (!vod || e.pointerId !== vod.pointerId) return;
    if (!(e.buttons & ({ 0: 1, 1: 4, 2: 2 }[vod.button] || 0))) { vod = null; changed(); return; }
    apply(regionXY(e));
  }
  function up(e) { if (vod && e.button === vod.button) { vod = null; changed(); } }
  function wheel(e) {
    e.preventDefault();
    if (vod) return;
    ED_view3d_smooth_view_force_finish(view);
    view_zoom_apply_step(view, e.deltaY < 0 ? 1 : -1, view.U.zoom_to_mousepos ? regionXY(e) : null);
    changed();
  }
  function key(e) {
    if (vod) {
      if (e.key === 'Escape') { state_restore(vod); vod = null; changed(); e.preventDefault(); }
      else if (e.key === 'Alt' && vod.nav === NAV.rotate) { vod.axis_snap = true; e.preventDefault(); if (vod.last_xy) apply(vod.last_xy); }
      return;
    }
    const c = e.code;
    let started = null;
    const ax = { Numpad1: [RV3D_VIEW_FRONT, RV3D_VIEW_BACK], Numpad3: [RV3D_VIEW_RIGHT, RV3D_VIEW_LEFT], Numpad7: [RV3D_VIEW_TOP, RV3D_VIEW_BOTTOM] }[c];
    const dir = { Numpad4: 'LEFT', Numpad6: 'RIGHT', Numpad8: 'UP', Numpad2: 'DOWN' }[c];
    if (ax) started = view_axis(view, ax[e.ctrlKey ? 1 : 0], false, o.orbit_center);
    else if (dir && e.ctrlKey) { view_pan(view, dir); }
    else if (dir && !e.shiftKey) started = view_orbit(view, dir, undefined, o.orbit_center);
    else if (c === 'Numpad9') started = view_orbit(view, 'RIGHT', M_PI, o.orbit_center);
    else if (c === 'Numpad5') view_persportho(view);
    else if (c === 'NumpadAdd' || c === 'NumpadSubtract') { ED_view3d_smooth_view_force_finish(view); view_zoom_apply_step(view, c === 'NumpadAdd' ? 1 : -1, null); }
    else if (c === 'NumpadDecimal' && o.selected) { const b = o.selected(); if (b) started = view3d_from_minmax(view, b[0], b[1]); }
    else if (c === 'Home' && o.bounds) { const b = o.bounds(); if (b) started = view3d_from_minmax(view, b[0], b[1]); }
    else return;
    e.preventDefault();
    play(started);
  }
  function keyup(e) {
    if (vod && e.key === 'Alt' && vod.nav === NAV.rotate) {
      view.rv3d.persp = vod.init.persp_with_auto_persp_applied; vod.axis_snap = false; e.preventDefault();
      if (vod.last_xy) apply(vod.last_xy);
    }
  }
  const resize = () => { const r = el.getBoundingClientRect(); if (r.width && r.height) { view.region.winx = Math.round(r.width); view.region.winy = Math.round(r.height); view3d_update(view); changed(); } };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(el); resize();
  const noAux = e => { if (e.button === 1) e.preventDefault(); };
  const own = f => e => { e.stopPropagation(); f(e); };
  const pDown = own(down), pMove = own(move), pUp = own(up), pAux = own(noAux);
  if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
  el.addEventListener('pointerdown', pDown); el.addEventListener('pointermove', pMove); el.addEventListener('pointerup', pUp); el.addEventListener('auxclick', pAux);
  const scope = { el, key, keyup, wheel, gesture: () => !!vod, cancel: () => { if (vod) { state_restore(vod); vod = null; changed(); } } };
  SCOPES.add(scope);
  return {
    frame(b) { if (b) play(view3d_from_minmax(view, b[0], b[1])); },
    detach() {
      SCOPES.delete(scope); ro?.disconnect(); if (anim) cancelAnimationFrame(anim);
      el.removeEventListener('pointerdown', pDown); el.removeEventListener('pointermove', pMove); el.removeEventListener('pointerup', pUp); el.removeEventListener('auxclick', pAux);
    },
  };
}

/* ---------------- keeping 3D keys apart from the design keys ---------------- */
const SCOPES = new Set();
const scopeOf = node => { for (const s of SCOPES) if (node && s.el.contains(node)) return s; return null; };
if (typeof window !== 'undefined' && window.addEventListener) {
  const route = kind => e => {
    const s = kind === 'wheel' ? scopeOf(e.target) : scopeOf(document.activeElement);
    if (!s) return;
    e.stopImmediatePropagation();
    if (kind === 'key' && e.key === 'Escape' && !s.gesture()) { s.el.blur(); e.preventDefault(); return; }
    s[kind](e);
  };
  window.addEventListener('keydown', route('key'), true);
  window.addEventListener('keyup', route('keyup'), true);
  window.addEventListener('wheel', route('wheel'), { capture: true, passive: false });
  window.addEventListener('blur', () => { for (const s of SCOPES) s.cancel(); });
}

const TGView3D = {
  create, view3d_update, project, attach, U,
  viewops_data_create, state_restore, viewrotate_apply, viewrotate_apply_snap, viewmove_apply, viewzoom_apply, view_zoom_apply_step, view_zoom_to_window_xy_3d,
  view3d_from_minmax, view_axis, view_orbit, view_pan, view_persportho, smoothview_step, ED_view3d_smooth_view, ED_view3d_smooth_view_force_finish,
  ED_view3d_calc_zfac, ED_view3d_win_to_delta, ED_view3d_radius_to_dist, ED_view3d_quat_from_axis_view, ED_view3d_quat_to_axis_view, calctrackballvec,
  view3d_orbit_apply_dyn_ofs, NAV,
  RV3D_VIEW_USER, RV3D_VIEW_FRONT, RV3D_VIEW_BACK, RV3D_VIEW_LEFT, RV3D_VIEW_RIGHT, RV3D_VIEW_TOP, RV3D_VIEW_BOTTOM, RV3D_PERSP, RV3D_ORTHO,
  math: { mul_qt_qtqt, mul_qt_v3, normalize_qt, axis_angle_to_quat, interp_qt_qtqt, angle_signed_qtqt, vec_to_quat, quat_to_mat3, quat_to_mat4, mul_m4_m4m4, invert_m4_m4, mul_m4_v4 },
};
if (typeof module !== 'undefined') module.exports = TGView3D; else window.TGView3D = TGView3D;
})();
