/* ============================================================
   Typegen geometry helpers, shared by app.js and the brush engine (brushes.js).
   A factory like brushes.js, so its whole source (TGHelpers.toString()) can be frozen into an engine snapshot
   (locks.js) and a locked brush draws with the helpers as they were when it was locked.
   Keep it self-contained: everything these five call lives inside the factory. app.js keeps its own copies of
   K and arcSeg for its other geometry.
   ============================================================ */
window.TGHelpers = function () {
'use strict';
const K = 0.5522847498;               // circle-to-bezier constant
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const arcSeg = (cx, cy, ax, ay, bx, by, r) =>
  ['C', cx + (ax + K * bx) * r, cy + (ay + K * by) * r, cx + (bx + K * ax) * r, cy + (by + K * ay) * r, cx + bx * r, cy + by * r];

function circleContour(cx, cy, r) {
  return [['M', cx, cy - r], arcSeg(cx, cy, 0, -1, 1, 0, r), arcSeg(cx, cy, 1, 0, 0, 1, r),
    arcSeg(cx, cy, 0, 1, -1, 0, r), arcSeg(cx, cy, -1, 0, 0, -1, r)];
}

// Closed loop through a list of points, smoothed with quadratic curves between midpoints.
function smoothLoop(pts) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]), out = [['M', m0[0], m0[1]]];
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = mid(p, pts[(i + 1) % n]);
    out.push(['Q', p[0], p[1], m[0], m[1]]);
  }
  return out;
}

// Variable-width stroke: one smooth outline around the centre line, round caps,
// and a disc wherever the line bends tighter than its own width (keeps tight turns solid).
function roundStroke(p, radius, out) {
  const n = p.length / 2, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1);
    let dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    dx /= l; dy /= l;
    const x = p[i * 2], y = p[i * 2 + 1], r = radius(i);
    L.push([x + dy * r, y - dx * r]);
    R.push([x - dy * r, y + dx * r]);
    if (i > 0 && i < n - 1) {
      const ax = x - p[i * 2 - 2], ay = y - p[i * 2 - 1], bx = p[i * 2 + 2] - x, by = p[i * 2 + 3] - y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la > 1e-6 && lb > 1e-6) {
        const turn = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1));
        if (turn > 0.02 && (la + lb) / 2 / turn < r * 1.6) out.push(circleContour(x, y, r));
      }
    }
  }
  if (L.length < 2) return false;
  out.push(smoothLoop(L.concat(R.reverse())));
  out.push(circleContour(p[0], p[1], radius(0)), circleContour(p[n * 2 - 2], p[n * 2 - 1], radius(n - 1)));
  return true;
}

function polyArea(pts) {               // positive = clockwise on screen
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

return { clamp, circleContour, roundStroke, polyArea, smoothLoop };
};
