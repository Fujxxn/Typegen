/* Typegen app: instruments for 3D (the switch 'dash', app-fun.js), in the Command deck's style. In 3D mode a cluster at the foot
   of the view: where the camera looks (a compass), how far up or down (a horizon), its lens and distance, and the size of the
   object in hand, all live; nothing there takes the pointer. In the 3D Render panel a gauge cluster over each page: a ball in the
   layer's material, the block in its turn, the tone curve at its exposure, the lights that burn. They read, they never set.
   Shares one scope with the other app files (see app.js). Check: node _test/regress/ui.js fun-3d */
'use strict';

/* ---------------- 3D mode: the cluster ---------------- */
const DASH = { el: null, key: '', dims: null, raf: 0 };
const dashDeg = v => String(Math.round(((v % 360) + 360) % 360) % 360).padStart(3, '0') + '°';
function dashBuild() {
  const ticks = Array.from({ length: 36 }, (_, i) => `<path d="M0-30v${i % 9 ? (i % 3 ? 3 : 5) : 7}" transform="rotate(${i * 10})"/>`).join('');
  const el = skEl('div', { id: 'fnDash' }, `
    <span class="dh" data-hue="blue"><svg viewBox="-40 -40 80 80" width="76" height="76"><circle r="34" class="dh-bowl"/><g data-g="rose"><g class="dh-tk">${ticks}</g><g class="dh-ax"><path d="M0-19L4-9H-4z" fill="#8bdc00"/><path d="M19 0L9 4V-4z" fill="#ff4d62"/></g></g><path d="M0-38l4.500 7h-9z" class="dh-pt"/><circle r="4.500" class="dh-hub"/></svg><b data-g="head"></b><small>Facing</small></span>
    <span class="dh" data-hue="amber"><svg viewBox="-40 -40 80 80" width="76" height="76"><defs><clipPath id="dhc"><circle r="34"/></clipPath></defs><g clip-path="url(#dhc)"><g data-g="sky"><path d="M-60-190H60V0H-60z" fill="#2c6fb8"/><path d="M-60 0H60V190H-60z" fill="#5b4632"/><path d="M-60 0H60" stroke="#fff" stroke-width="1.600"/><path d="M-12-20h24M-7-10h14M-7 10h14M-12 20h24M-12-40h24M-12 40h24" stroke="#fff" stroke-opacity=".75" stroke-width="1.200"/></g></g><circle r="34" fill="none" stroke="#10131a" stroke-width="3"/><path d="M-24 0h15l4 5M24 0H9l-4 5" fill="none" stroke="#ffb20f" stroke-width="3"/><circle r="2" fill="#ffb20f"/></svg><b data-g="pitch"></b><small>Up / down</small></span>
    <span class="dh flat" data-hue="lime"><b data-g="lens"></b><small>Lens</small><b data-g="dist"></b><small>Distance</small></span>
    <span class="dh wide" data-hue=""><em data-g="name"></em><b data-g="size"></b><small>Width, depth, height</small></span>`);
  el.setAttribute('aria-hidden', 'true');
  DASH.g = Object.fromEntries([...el.querySelectorAll('[data-g]')].map(n => [n.dataset.g, n]));
  DASH.key = ''; DASH.el = el;
  return el;
}
function dashShow() {
  const on = skOn('dash') && F3D && m3dOn() && F3D.cam && F3D.el;
  if (!on) { if (DASH.el) { DASH.el.remove(); DASH.el = null; } return; }
  if (!DASH.el || DASH.el.parentNode !== F3D.el) { if (DASH.el) DASH.el.remove(); F3D.el.append(dashBuild()); }
  // through the camera its frame reaches down to where the cluster stands: one line of figures under the frame then
  const s = f3dShot(), H = F3D.el.clientHeight;
  DASH.el.classList.toggle('slim', !!(f3dLayer() && f3dLayer().scene.inCam) && s.x < 480 && s.y + s.h > H - 144);
  const c = F3D.cam, q = c.rot, l = f3dLayer(), o = l && l.scene.objects.find(x => x.id === F3D.active && !x.hidden) || null;
  // the way it looks, 0 along Y, 90 along X
  const M = TGCam3D.math, [fx, fy, fz] = M.qApply(M.qInv(q), [0, 0, -1]), [ux, uy] = M.qApply(M.qInv(q), [0, 1, 0]), flat = Math.hypot(fx, fy) > 1e-3;      // (straight down: the top of the view says where it faces)
  const head = Math.atan2(flat ? fx : ux * (fz < 0 ? 1 : -1), flat ? fy : uy * (fz < 0 ? 1 : -1)) * 180 / Math.PI, pitch = Math.asin(Math.max(-1, Math.min(1, fz))) * 180 / Math.PI;
  const size = o ? JSON.stringify([o.id, o.scale, o.mods, o.extrude, o.bevel]) : '';
  if (!DASH.dims || DASH.dims.key !== size || DASH.dims.mesh !== (o && o.mesh)) { let d = null; try { d = o && TGGL3D.dimensions(o); } catch (e) { /* no size to say */ } DASH.dims = { key: size, mesh: o && o.mesh, d }; }
  const key = [head.toFixed(1), pitch.toFixed(1), c.lens, c.ortho, c.dist.toFixed(2), o && o.name, size].join('|');
  if (key === DASH.key) return;
  DASH.key = key;
  const G = DASH.g, d = DASH.dims.d, m = v => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  G.rose.setAttribute('transform', `rotate(${(-head).toFixed(1)})`); G.head.textContent = dashDeg(head);
  G.sky.setAttribute('transform', `translate(0 ${(pitch * 0.6).toFixed(1)})`); G.pitch.textContent = (pitch > 0.5 ? '+' : pitch < -0.5 ? '−' : '') + Math.abs(Math.round(pitch)) + '°';
  G.lens.textContent = c.ortho ? 'ORTHO' : Math.round(c.lens) + ' mm'; G.dist.textContent = m(c.dist) + ' m';
  G.name.textContent = o ? o.name : 'Nothing in hand'; G.size.textContent = d ? d.map(v => m(Math.abs(v))).join(' × ') : '–';
}
{
  const full0 = f3dFullDraw;
  f3dFullDraw = function () { const r = full0.apply(this, arguments); try { dashShow(); } catch (e) { /* the view is there all the same */ } return r; };
}

/* ---------------- 3D Render: the gauges ---------------- */
const DASH_HUE = { look: 'blue', lights: 'amber', shape: 'lime', picture: 'blue' };
const dashFig = (n, label, k) => `<span class="dg"${k === undefined ? '' : ` style="--k:${Math.max(0, Math.min(1, k)).toFixed(3)}"`}><b>${n}</b><small>${label}</small></span>`;
// a ball in the material: colour, how sharp and how strong what it mirrors is, its glow
function dashBall(g, S, l) {
  const v = csRen(l).v, R = S * 0.37, x = S / 2, y = S / 2 - 3, rgb = hexToRgb(v.face ? (isHex(l.color) ? l.color : '#c9ccd3') : v.color), mix = (a, b, t) => a.map((q, i) => Math.round(q + (b[i] - q) * t)), css = (c, a = 1) => `rgba(${c},${a})`;
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.ellipse(x, y + R + 5, R * 0.8, 5, 0, 0, 7); g.fill();
  if (v.emit > 0) { const gl = g.createRadialGradient(x, y, R * 0.8, x, y, S / 2); gl.addColorStop(0, css(rgb, Math.min(0.8, 0.25 + v.emit / 12))); gl.addColorStop(1, css(rgb, 0)); g.fillStyle = gl; g.fillRect(0, 0, S, S); }
  g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.clip();
  const dark = mix(rgb, [8, 9, 14], 0.78), body = g.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R * 1.15);
  body.addColorStop(0, css(mix(rgb, [255, 255, 255], 0.12))); body.addColorStop(0.55, css(mix(rgb, dark, 0.25))); body.addColorStop(1, css(dark)); g.fillStyle = body; g.fillRect(0, 0, S, S);
  if (v.metal > 0) { const b = 0.03 + v.rough * 0.42, m = g.createLinearGradient(0, y - R, 0, y + R), hot = mix(rgb, [255, 255, 255], 0.55); [[0, dark], [0.42 - b * 0.6, hot], [0.5, mix(rgb, dark, 0.2)], [Math.min(0.98, 0.5 + b), dark], [1, rgb]].forEach(([t, c]) => m.addColorStop(Math.max(0, t), css(c))); g.globalAlpha = v.metal * (1 - v.rough * 0.45); g.fillStyle = m; g.fillRect(0, 0, S, S); g.globalAlpha = 1; }
  if (v.film > 0) { const f = g.createRadialGradient(x, y, R * 0.3, x, y, R), h = v.film / 2.2; [0, 0.35, 0.65, 1].forEach((t, i) => f.addColorStop(t, `hsla(${h + i * 95},95%,62%,${i * 0.17})`)); g.fillStyle = f; g.fillRect(0, 0, S, S); }
  const s = R * (0.1 + v.rough * 0.7), hx = x - R * 0.36, hy = y - R * 0.42, h = g.createRadialGradient(hx, hy, 0, hx, hy, s); h.addColorStop(0, css([255, 255, 255], 1 - v.rough * 0.72)); h.addColorStop(v.rough < 0.3 ? 0.55 : 0.1, css([255, 255, 255], (1 - v.rough * 0.8) * 0.8)); h.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = h; g.fillRect(0, 0, S, S);
  g.restore();
  return dashFig(Math.round(v.metal * 100) + '%', 'Metallic', v.metal) + dashFig(Math.round(v.rough * 100) + '%', 'Roughness', v.rough) + dashFig(v.emit ? (+v.emit).toFixed(1) : 'Off', 'Glow', v.emit / 50) + dashFig(v.film ? Math.round(v.film) + ' nm' : 'Off', 'Thin film', v.film / 2000);
}
// the block, as deep and as turned as the layer
function dashBlock(g, S, l) {
  const v = csVol(l).v, r = Math.PI / 180, b = csBox(l) || { w: 1, h: 1 }, big = Math.max(b.w, b.h, 1e-6), k = S * 0.29, X = b.w / big * k, Y = b.h / big * k, Z = Math.max(0.02, Math.min(1.4, v.depth / 100)) * k;
  const cx = Math.cos(v.tilt * r), sx = Math.sin(v.tilt * r), cy = Math.cos(v.turn * r), sy = Math.sin(v.turn * r), cz = Math.cos(v.spin * r), sz = Math.sin(v.spin * r);
  const at = (x, y, z) => { let a = x * cz - y * sz, c = x * sz + y * cz; [a, z] = [a * cy + z * sy, z * cy - a * sy]; [c, z] = [c * cx - z * sx, c * sx + z * cx]; const p = 1 + (v.persp || 0) / 100 * z / (k * 4); return [S / 2 + a * p, S / 2 + c * p, z]; };
  const P = [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]].map(([x, y, z]) => at(x * X, y * Y, z * Z / 2)), F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [4, 5, 1, 0], [3, 2, 6, 7]];
  F.map((f, i) => ({ f, i, z: f.reduce((s, q) => s + P[q][2], 0) })).sort((a, c) => a.z - c.z).forEach(({ f, i }) => { g.beginPath(); f.forEach((q, j) => g[j ? 'lineTo' : 'moveTo'](P[q][0], P[q][1])); g.closePath(); g.fillStyle = i === 0 ? '#9bd61a' : ['#9bd61a', '#38420f', '#4d5c17', '#5d6f1c', '#6f8420', '#2c340c'][i]; g.fill(); g.strokeStyle = i ? 'rgba(255,255,255,0.45)' : '#fff'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke(); });
  const d = n => Math.round(n) + '°';
  return dashFig(Math.round(v.depth) + '%', 'Depth', v.depth / 200) + dashFig(d(v.tilt), 'Tilt', (v.tilt + 180) / 360) + dashFig(d(v.turn), 'Turn', (v.turn + 180) / 360) + dashFig(d(v.spin), 'Spin', (v.spin + 180) / 360);
}
// the tone curve: black to white in, what comes out, moved by the exposure
function dashCurve(g, S) {
  const r = csRend(), e = r.exposure || 0, m = 10, W = S - 2 * m, f = x => { const v = Math.pow(2, (x - 0.5) * 10 + e) * 0.18; return Math.pow(v * (1 + v / 16) / (1 + v), 1 / 2.2); };
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 4; i++) { const q = Math.round(m + i * W / 4) + 0.5; g.moveTo(q, m); g.lineTo(q, S - m); g.moveTo(m, q); g.lineTo(S - m, q); } g.stroke();
  const p = new Path2D(); for (let i = 0; i <= 60; i++) p[i ? 'lineTo' : 'moveTo'](m + i / 60 * W, S - m - Math.min(1, f(i / 60)) * W);
  const under = new Path2D(p); under.lineTo(S - m, S - m); under.lineTo(m, S - m); const gr = g.createLinearGradient(m, 0, S - m, 0); gr.addColorStop(0, 'rgba(47,151,255,0.05)'); gr.addColorStop(1, 'rgba(47,151,255,0.55)'); g.fillStyle = gr; g.fill(under);
  g.strokeStyle = '#6bb6ff'; g.lineWidth = 2; g.stroke(p); g.fillStyle = '#fff'; g.beginPath(); g.arc(m + W / 2, S - m - f(0.5) * W, 3.5, 0, 7); g.fill();
  const bloom = r.bloom.on ? r.bloom.intensity : 0;
  return dashFig((e > 0 ? '+' : '') + (+e).toFixed(1), 'Exposure', (e + 5) / 10) + dashFig(r.samples, 'Samples', r.samples / 128) + dashFig(bloom ? Math.round(bloom * 100) + '%' : 'Off', 'Bloom', bloom) + dashFig(r.ao.on ? 'On' : 'Off', 'Occlusion', r.ao.on ? 1 : 0);
}
// the lights: a bar for each, in its colour, as tall as it is strong; the one in hand under a mark
function dashLamps(g, S) {
  const w = rvWorldEdit(), n = w.panels.length, at = Math.min(R3_SEL.get(w) ?? 0, n - 1), m = 10, W = S - 2 * m, bw = n ? Math.min(14, W / n - 3) : 0, p = w.panels[at], top = Math.max(1, ...w.panels.map(q => q.strength));
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 4; i++) { const q = Math.round(m + i * W / 4) + 0.5; g.moveTo(m, q); g.lineTo(S - m, q); } g.stroke();
  w.panels.forEach((q, i) => { const x = m + (i + 0.5) * W / n - bw / 2, h = Math.max(2, q.strength / top * (W - 8)); g.shadowColor = q.color; g.shadowBlur = 8; g.fillStyle = q.color; g.fillRect(x, S - m - h, bw, h); g.shadowBlur = 0; if (i === at) { g.fillStyle = '#ffb20f'; g.beginPath(); g.moveTo(x + bw / 2 - 4, S - m + 7); g.lineTo(x + bw / 2 + 4, S - m + 7); g.lineTo(x + bw / 2, S - m + 1.5); g.fill(); } });
  const [az, el] = p ? r3AzEl(p.dir) : [0, 0];
  return dashFig(String(n), n === 1 ? 'Light' : 'Lights') + dashFig(p ? (+p.strength).toFixed(1) : '–', 'Strength', p ? p.strength / top : 0) + dashFig(p ? Math.round(az) + '°' : '–', 'Around', (az + 180) / 360) + dashFig(p ? Math.round(el) + '°' : '–', 'Height', (el + 90) / 180);
}
function dashPanel() {
  DASH.raf = 0;
  const el = CS.el; if (!el) return;
  let box = el.querySelector('#fnGauge');
  const l = skOn('dash') && csLayer();
  if (!l) { if (box) box.remove(); return; }
  if (!box) { box = skEl('div', { id: 'fnGauge' }, '<canvas></canvas><div></div>'); box.setAttribute('aria-hidden', 'true'); el.querySelector('.cs-tabs').after(box); }
  const c = box.firstChild, S = 104, d = window.devicePixelRatio || 1, g = (c.width = c.height = S * d, c.getContext('2d'));
  c.style.width = c.style.height = S + 'px'; g.scale(d, d);
  box.dataset.hue = DASH_HUE[CS.tab] || 'blue';
  const s = ({ look: dashBall, lights: dashLamps, shape: dashBlock, picture: dashCurve }[CS.tab] || dashBall)(g, S, l);
  if (box._s !== s) { box._s = s; box.lastChild.innerHTML = s; }
}
const dashSoon = () => { if (CS.el && !DASH.raf) DASH.raf = requestAnimationFrame(() => { try { dashPanel(); } catch (e) { DASH.raf = 0; } }); };
{
  const render0 = csRender;
  csRender = function () { const r = render0.apply(this, arguments); try { dashPanel(); } catch (e) { /* the settings are there all the same */ } return r; };
  for (const ev of ['input', 'pointermove', 'keyup']) addEventListener(ev, e => { if (CS.el && (CS.aim || (skOn('dash') && (ev !== 'pointermove' || e.buttons) && CS.el.contains(e.target)))) dashSoon(); }, true);
}
FUN_ON.dash = () => { dashShow(); dashPanel(); };
