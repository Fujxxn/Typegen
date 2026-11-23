// Render sheet of the real materials (gold, brushed, patina, carpaint, marble, walnut, jade, leather, concrete, velvet):
// each shaded on the same hand-drawn mask, written to passes/materials/real-<type>.png and one sheet real-sheet.png.
// Run: node _test/rigs/real-materials.js [--ppu 30] [--light -0.8] [--all]
// --all: every material in PRESETS (chrome, liquid, gel, … too) over a striped backdrop, so see-through ones show it
// (liquid bends it through refractOver); sheet all-sheet.png, pictures all-<type>.png.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..', '..'), M = require(path.join(ROOT, 'material.js'));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const ppu = arg('ppu', 30), light = arg('light', -0.8);
const W = 420, H = 200;

// mask: round strokes (capsules along polylines of bezier curves) + a dot, anti-aliased
function mask() {
  const segs = [], bez = (p, wd) => { let prev = null; for (let t = 0; t <= 1.0001; t += 0.02) { const u = 1 - t, x = u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], y = u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]; if (prev) segs.push([prev[0], prev[1], x, y, wd / 2]); prev = [x, y]; } };
  bez([150, 40, 40, 10, 20, 95, 85, 100], 34); bez([85, 100, 150, 105, 140, 185, 30, 165], 34);       // an S
  bez([185, 175, 190, 60, 230, 20, 260, 30], 22); bez([260, 30, 300, 45, 250, 110, 215, 110], 22);    // a P-like loop
  bez([300, 170, 330, 40, 360, 40, 400, 175], 14); bez([318, 120, 340, 112, 360, 112, 385, 120], 14);   // an A
  segs.push([380, 60, 380, 60, 16]);
  const a = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let best = -1e9; const px = x + 0.5, py = y + 0.5;
    for (const [ax, ay, bx, by, r] of segs) { const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)); best = Math.max(best, r - Math.hypot(px - ax - t * dx, py - ay - t * dy)); }
    a[y * W + x] = Math.round(255 * Math.max(0, Math.min(1, best + 0.5)));
  }
  return a;
}
function png(px, w, h) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const out = path.join(ROOT, 'passes', 'materials'); fs.mkdirSync(out, { recursive: true });
const ALL = process.argv.includes('--all'), tag = ALL ? 'all' : 'real';
// backdrop: plain paper, or (--all) paper with dark stripes so clear materials show what is behind them
const backdrop = () => { const b = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { const x = i % W, y = (i / W) | 0, s = ALL && ((x + y) % 28) < 5; b[i * 4] = s ? 40 : 236; b[i * 4 + 1] = s ? 44 : 236; b[i * 4 + 2] = s ? 52 : 232; b[i * 4 + 3] = 255; } return b; };
const comp = (px, bg) => { const o = Uint8ClampedArray.from(bg); const lay = p => { for (let i = 0; i < p.length; i += 4) { const a = p[i + 3] / 255; for (let c = 0; c < 3; c++) o[i + c] = p[i + c] * a + o[i + c] * (1 - a); } }; if (px.refract) lay(M.refractOver(bg, px.refract)); lay(px); return o; };
const a = mask(), types = ALL ? Object.keys(M.PRESETS) : Object.keys(M.REAL), cols = 2, sheet = new Uint8ClampedArray(W * cols * H * Math.ceil(types.length / cols) * 4);
const SW = W * cols;
types.forEach((t, k) => {
  const t0 = Date.now();
  const px = comp(M.shade(a, W, H, ppu, { type: t, depth: 0.6, light, ...M.PRESETS[t] }), backdrop());
  console.log(t.padEnd(9), (Date.now() - t0) + ' ms');
  fs.writeFileSync(path.join(out, `${tag}-${t}.png`), png(px, W, H));
  const ox = (k % cols) * W, oy = Math.floor(k / cols) * H;
  for (let y = 0; y < H; y++) sheet.set(px.subarray(y * W * 4, (y + 1) * W * 4), ((oy + y) * SW + ox) * 4);
});
fs.writeFileSync(path.join(out, tag + '-sheet.png'), png(sheet, SW, H * Math.ceil(types.length / cols)));
console.log('wrote', path.join(out, tag + '-sheet.png'));
