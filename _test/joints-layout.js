// Joint options side by side: a thorn and a branch growing from a blade, drawn the way a hand does (root near the edge).
(() => {
const brush = BR.defaultBrushes().find(b => b.id === 'cybersigil');
const arc = (a, b, bend, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1; return [a[0] + (b[0] - a[0]) * t + nx / l * bend * Math.sin(Math.PI * t), a[1] + (b[1] - a[1]) * t + ny / l * bend * Math.sin(Math.PI * t)]; }).flat();
const HOST = arc([2.0, 9.6], [2.7, 0.6], 0.55), hp = t => { const i = Math.round(t * (HOST.length / 2 - 1)) * 2; return [HOST[i], HOST[i + 1]]; };
const from = (t, dx, dy) => { const p = hp(t); return [p[0] + dx, p[1] + dy]; };
const strokes = () => [
  { w: 0.95, pts: HOST, s: 1, seed: 1, brush: 'cybersigil' },                                                                   // the blade
  { w: 0.5, pts: arc(from(0.4, 0.3, 0), from(0.4, 2.1, -3.6), 0.35, 24), s: 1, seed: 2, brush: 'cybersigil', kind: 'thorn' },   // thorn, root near the right edge
  { w: 0.42, pts: arc(from(0.24, -0.28, 0), from(0.24, -1.7, -2.9), -0.3, 24), s: 1, seed: 3, brush: 'cybersigil' },            // a branching blade, left
  { w: 0.36, pts: arc(from(0.14, 0.3, 0.05), from(0.14, 1.7, 0.9), 0.15, 16), s: 1, seed: 4, brush: 'cybersigil', kind: 'thorn' }, // a small thorn pointing down
];
const variants = [
  ['Now', {}],
  ['A  tuck the root', { jointTuck: 1 }],
  ['A + B  tuck and peel off', { jointTuck: 1, jointPeel: 1 }],
  ['A + C  tuck and fill', { jointTuck: 1, jointFill: 1 }],
  ['A + B + a little C', { jointTuck: 1, jointPeel: 1, jointFill: 0.5 }],
];
const build = tune => {
  const keep = { ...BR.TUNE }; Object.assign(BR.TUNE, { jointTuck: 0, jointPeel: 0, jointFill: 0 }, tune);
  const S = strokes(), out = [], caps = [], blobs = [], links = BR.linkStrokes(S);
  S.forEach((st, i) => { const k = links[i], r = BR.evalBrush(brush, k.pts === st.pts ? st : { ...st, pts: k.pts, pr: k.pr }, k.join, k.host, k); for (const c of r.contours) out.push(c); for (const c of r.caps) caps.push(c); for (const b of r.blobs) blobs.push(b); });
  BR.meltContours(caps, out); BR.metaContours(blobs, out);
  Object.assign(BR.TUNE, keep);
  return { d: toD(out), S };
};
const cv = document.getElementById('c'); cv.width = 2524; cv.height = 1536;
const g = cv.getContext('2d'); g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, cv.width, cv.height);
const PW = 480, K = 86;
variants.forEach(([name, tune], i) => {
  const { d, S } = build(tune), x0 = 20 + i * (PW + 16);
  // whole scene
  g.fillStyle = '#fff'; g.fillRect(x0, 60, PW, 880);
  g.save(); g.beginPath(); g.rect(x0, 60, PW, 880); g.clip(); g.translate(x0 + 10, 60); g.scale(K, K); g.fillStyle = '#1b1b1b'; g.fill(new Path2D(d), 'nonzero');
  g.strokeStyle = 'rgba(255,70,70,0.75)'; g.lineWidth = 0.02; g.setLineDash([0.08, 0.06]);
  S.slice(1).forEach(st => { g.beginPath(); for (let j = 0; j < st.pts.length; j += 2) j ? g.lineTo(st.pts[j], st.pts[j + 1]) : g.moveTo(st.pts[j], st.pts[j + 1]); g.stroke(); });
  g.restore();
  // close-up of the thorn's joint
  g.fillStyle = '#fff'; g.fillRect(x0, 960, PW, 540);
  g.save(); g.beginPath(); g.rect(x0, 960, PW, 540); g.clip(); g.translate(x0 + PW / 2, 960 + 290); g.scale(K * 2.6, K * 2.6); const jp = from(0.4, 0.25, -0.15); g.translate(-jp[0], -jp[1]); g.fillStyle = '#1b1b1b'; g.fill(new Path2D(d), 'nonzero'); g.restore();
  g.fillStyle = '#111'; g.font = '600 26px Segoe UI, sans-serif'; g.fillText(name, x0 + 4, 44);
});
g.fillStyle = '#666'; g.font = '18px Segoe UI, sans-serif'; g.fillText('red dashes: where the hand drew each thorn and branch. Bottom row: close-up of the upper thorn\'s joint.', 20, 1524);
document.title = 'done';
})();
