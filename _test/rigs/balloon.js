// Look at the Inflated Balloon material (material.js, shadeBalloon) against references/balloon/balloon-ref.png.
// Draws a figure like the reference's (a body with two arms, two legs and spikes on its head) and a short word of pen
// strokes, shades them with Inflated Balloon over black, writes passes/balloon/balloon-figure.png and balloon-letters.png.
// Also the reference's own figure (training-data/balloon/ref-front-mask.u8, when present) as balloon-refshape.png.
// Run: node _test/rigs/balloon.js [--backing 0.72] [--seam 0.75] [--pleats 0.68] [--panels 0.4] [--depth 0.85] [--rough 0.26] [--tag name]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..', '..'), M = require(path.join(ROOT, 'material.js'));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const tag = process.argv.includes('--tag') ? '-' + process.argv[process.argv.indexOf('--tag') + 1] : '';
const OUT = path.join(ROOT, 'passes', 'balloon'); fs.mkdirSync(OUT, { recursive: true });

function raster(W, H, strokes) {              // strokes: [[x0,y0, x1,y1, x2,y2, x3,y3], w0, w1] cubic, width tapering w0 -> w1
  const a = new Uint8ClampedArray(W * H);
  for (const [p, w0, w1] of strokes) {
    let prev = null;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const u = 1 - t, x = u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6], y = u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7];
      const r = (w0 + (w1 - w0) * t) / 2;
      if (prev) {
        const [ax, ay, ra] = prev, bx = x, by = y, rb = r;
        const R = Math.max(ra, rb) + 2, x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + R));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + R));
        const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
          const px = xx + 0.5, py = yy + 0.5, s = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
          const v = Math.round(255 * Math.max(0, Math.min(1, ra + (rb - ra) * s - Math.hypot(px - ax - s * dx, py - ay - s * dy) + 0.5)));
          if (v > a[yy * W + xx]) a[yy * W + xx] = v;
        }
      }
      prev = [x, y, r];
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
const onBlack = (px, n) => { const o = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) { const a = px[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.round(px[i * 4 + c] * a); o[i * 4 + 3] = 255; } return o; };

const mat = { type: 'balloon', ...M.PRESETS.balloon };
for (const k of ['backing', 'seam', 'pleats', 'panels', 'depth', 'rough', 'light']) if (arg(k, null) !== null) mat[k] = arg(k);
const render = (name, W, H, strokes, ppu) => {
  const a = raster(W, H, strokes), t = Date.now();
  fs.writeFileSync(path.join(OUT, name + tag + '.png'), png(onBlack(M.shade(a, W, H, ppu, mat), W * H), W, H));
  console.log(name, Date.now() - t, 'ms');
};

// the reference's figure: a body, an arm out to the left and one curling right, two legs, five spikes on the head
render('balloon-figure', 560, 540, [
  [[250, 190, 260, 240, 260, 280, 255, 320], 150, 140],                                    // body
  [[230, 230, 170, 250, 110, 290, 60, 330], 92, 70],                                     // left arm
  [[300, 230, 360, 210, 420, 210, 440, 260], 86, 70],                                    // right arm, curling down
  [[230, 320, 190, 360, 140, 410, 110, 460], 104, 92],                                   // left leg
  [[290, 320, 330, 370, 360, 420, 390, 460], 104, 90],                                   // right leg
  [[260, 160, 262, 120, 265, 80, 268, 40], 36, 2], [[240, 170, 220, 140, 205, 115, 190, 95], 30, 2],
  [[285, 170, 305, 140, 320, 118, 335, 100], 30, 2], [[230, 190, 210, 180, 190, 172, 170, 168], 24, 2],
  [[295, 190, 315, 182, 335, 176, 352, 172], 24, 2],
], 200);
// letters: pen strokes, as typed lettering would give
render('balloon-letters', 900, 380, [
  [[300, 70, 120, 20, 60, 190, 200, 210], 56, 56], [[200, 210, 340, 230, 320, 360, 100, 330], 56, 56],
  [[420, 330, 420, 240, 430, 160, 440, 70], 50, 50], [[520, 330, 560, 120, 640, 80, 700, 330], 46, 42], [[560, 240, 600, 230, 640, 230, 680, 240], 36, 36],
  [[780, 80, 780, 200, 790, 280, 820, 330], 44, 36],
], 260);
console.log('written to', OUT);

// the reference's own black figure (traced into training-data/balloon/ref-front-mask.u8, 546 x 528), beside the reference
{
  const file = path.join(ROOT, 'training-data', 'balloon', 'ref-front-mask.u8');
  if (fs.existsSync(file)) {
    const W = 546, H = 528, a = new Uint8ClampedArray(fs.readFileSync(file)), t = Date.now();
    fs.writeFileSync(path.join(OUT, 'balloon-refshape' + tag + '.png'), png(onBlack(M.shade(a, W, H, 160, mat), W * H), W, H));
    console.log('balloon-refshape', Date.now() - t, 'ms');
  }
}
