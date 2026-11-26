// Look at the Tar material (material.js, tarShape / shadeTar) against references/tar/ink-web.png.
// Draws a band of loose hand strokes like the reference's (and an S and a word-like row of strokes), shades them with
// Tar over white, writes passes/tar/tar-band.png, tar-letters.png, and tar-mask.png (the strokes before the material).
// Run: node _test/rigs/tar.js [--seed 0] [--fibres 0.5] [--strands 0.6] [--drips 0.5] [--splash 0.4] [--web 0.5] [--gravity 0.6] [--tag name]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..', '..'), M = require(path.join(ROOT, 'material.js'));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const OUT = path.join(ROOT, 'passes', 'tar'); fs.mkdirSync(OUT, { recursive: true });

function raster(W, H, strokes) {              // strokes: [[x0,y0, x1,y1, x2,y2, x3,y3], w0, w1] cubic, width tapering w0 -> w1
  const segs = [];
  for (const [p, w0, w1] of strokes) {
    let prev = null;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const u = 1 - t, x = u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], y = u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7];
      const r = (w0 + (w1 - w0) * t) / 2;
      if (prev) segs.push([prev[0], prev[1], x, y, prev[2], r]);
      prev = [x, y, r];
    }
  }
  const a = new Uint8ClampedArray(W * H);
  for (const [ax, ay, bx, by, ra, rb] of segs) {
    const R = Math.max(ra, rb) + 2, x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + R));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + R));
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
      const v = Math.round(255 * Math.max(0, Math.min(1, ra + (rb - ra) * t - Math.hypot(px - ax - t * dx, py - ay - t * dy) + 0.5)));
      if (v > a[y * W + x]) a[y * W + x] = v;
    }
  }
  return a;
}
function png(px, w, h) {
  const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const onWhite = (px, n) => { const o = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const a = px[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.round(px[i * 4 + c] * a + 255 * (1 - a)); o[i * 4 + 3] = 255; } return o; };
const maskPx = (a, n) => { const o = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = 255 - a[i]; o[i * 4 + 3] = 255; } return o; };

const mat = { type: 'tar', ...M.PRESETS.tar };
for (const k of ['seed', 'fibres', 'strands', 'drips', 'splash', 'web', 'gravity', 'texture', 'depth', 'rough']) if (arg(k, null) !== null) mat[k] = arg(k);

// the reference's band: loose strokes from the lower left up to the upper right, crossing and parting
const BW = 736, BH = 1104;
const band = [
  [[-20, 780, 160, 640, 230, 420, 330, 250], 70, 46], [[-20, 860, 150, 700, 260, 430, 420, 170], 52, 30],
  [[40, 1110, 120, 900, 220, 600, 260, 300], 44, 34], [[150, 1110, 170, 900, 220, 700, 300, 520], 40, 22],
  [[330, 250, 380, 160, 420, 80, 450, -20], 34, 18], [[330, 250, 420, 200, 560, 120, 700, -20], 30, 14],
  [[260, 300, 250, 180, 230, 80, 220, -20], 26, 16], [[420, 170, 470, 120, 500, 60, 540, -20], 18, 10],
  [[90, 700, 150, 560, 160, 380, 120, 200], 18, 8], [[-20, 980, 60, 860, 110, 760, 170, 620], 26, 20],
];
const n1 = BW * BH, a1 = raster(BW, BH, band);
fs.writeFileSync(path.join(OUT, 'tar-mask.png'), png(maskPx(a1, n1), BW, BH));
let t = Date.now();
fs.writeFileSync(path.join(OUT, 'tar-band.png'), png(onWhite(M.shade(a1, BW, BH, 400, mat), n1), BW, BH));
console.log('band', Date.now() - t, 'ms');

// letters: an S and an i-like pair, ordinary pen strokes
const LW = 900, LH = 420, letters = [
  [[300, 70, 120, 20, 60, 190, 200, 210], 46, 46], [[200, 210, 340, 230, 320, 380, 100, 350], 46, 46],
  [[420, 360, 420, 260, 430, 160, 440, 70], 40, 40], [[520, 360, 560, 120, 640, 80, 700, 360], 34, 30], [[560, 250, 600, 240, 640, 240, 680, 250], 28, 28],
  [[760, 80, 760, 200, 780, 300, 820, 360], 30, 24],
];
const n2 = LW * LH, a2 = raster(LW, LH, letters);
t = Date.now();
fs.writeFileSync(path.join(OUT, 'tar-letters' + (process.argv.includes('--tag') ? '-' + process.argv[process.argv.indexOf('--tag') + 1] : '') + '.png'), png(onWhite(M.shade(a2, LW, LH, 300, mat), n2), LW, LH));
console.log('letters', Date.now() - t, 'ms; written to', OUT);
