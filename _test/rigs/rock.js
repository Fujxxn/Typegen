// node _test/rigs/rock.js passes/rock/out.png [key=value ...]  renders the rock material on a shape like the reference
const fs = require('fs'), zlib = require('zlib');
const M = require(require('path').join(__dirname, '../../material.js'));
// shape=star (default: like references/rock/fractured-rock-ref.png), shape=figure (a blocky toy figure, like stone-figure-ref.webp)
// or shape=text (four lines of tight Helvetica on one layer, like the user's 'anyways, ron likes…' screenshot; bg=light puts it on grey)
const figure = process.argv.includes('shape=figure'), text = process.argv.includes('shape=text');
const W = text ? 1080 : figure ? 560 : 640, H = text ? 700 : figure ? 780 : 560, a = new Uint8ClampedArray(W * H);
const box = (x0, y0, x1, y1, r) => {          // a filled rectangle with round corners
  for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) {
    const qx = Math.max(x0 + r - x, 0, x - (x1 - r)), qy = Math.max(y0 + r - y, 0, y - (y1 - r));
    const v = Math.max(0, Math.min(1, r - Math.hypot(qx, qy) + 0.5)) * 255; if (v > a[y * W + x]) a[y * W + x] = v;
  }
};
const ring = (cx, cy, r0, r1, gap) => {        // a C: a ring open at the bottom
  for (let y = cy - r1 - 1; y <= cy + r1 + 1; y++) for (let x = cx - r1 - 1; x <= cx + r1 + 1; x++) {
    const d = Math.hypot(x - cx, y - cy), ang = Math.atan2(x - cx, y - cy);
    if (Math.abs(ang) < gap) continue;
    const v = Math.max(0, Math.min(1, Math.min(d - r0, r1 - d) + 0.5)) * 255; if (v > a[y * W + x]) a[y * W + x] = v;
  }
};
const seg = (ax, ay, bx, by, r0, r1 = r0) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy), r = r0 + (r1 - r0) * t;
    const v = Math.max(0, Math.min(1, r - d + 0.5)) * 255; if (v > a[y * W + x]) a[y * W + x] = v;
  }
};
const curve = (pts, r0, r1) => { for (let i = 0; i < pts.length - 1; i++) seg(...pts[i], ...pts[i + 1], r0 + (r1 - r0) * i / (pts.length - 1), r0 + (r1 - r0) * (i + 1) / (pts.length - 1)); };
if (text) {

  const ot = require(require('path').join(__dirname, '../../vendor/opentype.min.js'));
  const fontFile = ['C:/Windows/Fonts/Helvetica.ttf', 'C:/Windows/Fonts/arial.ttf'].find(f => fs.existsSync(f));
  const buf = fs.readFileSync(fontFile), font = ot.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  const size = 210, lead = 0.8, track = -0.075, polys = [];
  ['anyways,', 'ron likes', 'to eat', 'crayons'].forEach((line, n) => {
    let x = 50; const y = 165 + n * size * lead;
    for (const g of font.stringToGlyphs(line)) {
      let ring = [], cx = 0, cy = 0;
      for (const c of g.getPath(x, y, size).commands) {
        if (c.type === 'M') { if (ring.length) polys.push(ring); ring = [[c.x, c.y]]; }
        else if (c.type === 'L') ring.push([c.x, c.y]);
        else if (c.type === 'Q' || c.type === 'C') for (let t = 1; t <= 8; t++) {
          const u = t / 8, v = 1 - u;
          ring.push(c.type === 'Q' ? [v * v * cx + 2 * v * u * c.x1 + u * u * c.x, v * v * cy + 2 * v * u * c.y1 + u * u * c.y]
            : [v * v * v * cx + 3 * v * v * u * c.x1 + 3 * v * u * u * c.x2 + u * u * u * c.x, v * v * v * cy + 3 * v * v * u * c.y1 + 3 * v * u * u * c.y2 + u * u * u * c.y]);
        }
        else if (c.type === 'Z') { if (ring.length) polys.push(ring); ring = []; }
        if (c.x !== undefined) { cx = c.x; cy = c.y; }
      }
      if (ring.length) polys.push(ring);
      x += (g.advanceWidth / font.unitsPerEm + track) * size;
    }
  });
  const S = 4, cover = new Float32Array(W * H);   // nonzero fill, 4 x 4 samples a pixel
  for (let sy = 0; sy < H * S; sy++) {
    const yy = (sy + 0.5) / S, hits = [];
    for (const r of polys) for (let k = 0; k < r.length; k++) {
      const [ax, ay] = r[k], [bx, by] = r[(k + 1) % r.length];
      if ((ay <= yy) !== (by <= yy)) hits.push([ax + (yy - ay) / (by - ay) * (bx - ax), by > ay ? 1 : -1]);
    }
    hits.sort((p, q) => p[0] - q[0]);
    let wind = 0;
    for (let k = 0; k < hits.length - 1; k++) {
      wind += hits[k][1];
      if (!wind) continue;
      for (let sx = Math.max(0, Math.ceil(hits[k][0] * S - 0.5)); sx < Math.min(W * S, hits[k + 1][0] * S - 0.5); sx++) cover[Math.floor(sy / S) * W + (sx >> 2)] += 1 / (S * S);
    }
  }
  for (let i = 0; i < W * H; i++) a[i] = Math.min(255, Math.round(cover[i] * 255));
} else if (figure) {
  box(240, 20, 320, 60, 10);                   // stud
  box(190, 55, 370, 230, 40);                  // head
  box(235, 225, 325, 265, 6);                  // neck
  box(150, 265, 410, 560, 12);                 // torso
  box(60, 290, 160, 520, 40); box(400, 290, 500, 520, 40);   // arms
  box(80, 515, 130, 560, 8); box(430, 515, 480, 560, 8);     // wrists
  ring(105, 610, 28, 58, 0.7); ring(455, 610, 28, 58, 0.7);  // hands
  box(150, 560, 410, 620, 6);                  // hips
  box(150, 615, 275, 760, 6); box(285, 615, 410, 760, 6);    // legs
} else {
curve([[50, 330], [150, 290], [260, 260], [330, 250]], 46, 60);              // left arm
curve([[330, 245], [430, 240], [510, 260], [560, 300], [570, 345]], 58, 36);   // right arm hooking down
curve([[300, 270], [240, 360], [180, 440], [130, 500]], 62, 50);              // left leg
curve([[360, 270], [420, 360], [480, 430], [520, 500]], 56, 46);              // right leg
seg(320, 290, 330, 380, 70, 40);                                              // body
for (const [x, y] of [[230, 90], [330, 30], [450, 100], [200, 200], [470, 200]]) seg(330, 190, x, y, 36, 2);   // star spikes
}
const opts = { type: 'rock', ...M.PRESETS.rock };
let crop = null;   // crop=x,y,w,h,scale: a close-up, each pixel drawn scale x scale
for (const kv of process.argv.slice(3)) { const [k, v] = kv.split('='); if (k === 'shape' || k === 'bg') continue; if (k === 'crop') crop = v.split(',').map(Number); else opts[k] = isNaN(+v) ? v : +v; }
const t0 = Date.now(); const px = M.shade(a, W, H, 60, opts); console.log('ms', Date.now() - t0);
const [cx, cy, cw, ch, k] = crop || [0, 0, W, H, 1], OW = cw * k, OH = ch * k;
const raw = Buffer.alloc((OW * 3 + 1) * OH);
for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) { const i = ((cy + Math.floor(y / k)) * W + cx + Math.floor(x / k)) * 4, al = px[i + 3] / 255, o = y * (OW * 3 + 1) + 1 + x * 3; for (let c = 0; c < 3; c++) raw[o + c] = px[i + c] * al + (process.argv.includes('bg=light') ? 224 : 0) * (1 - al); }
const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = ~0; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const chunk = (type, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(OW, 0); ih.writeUInt32BE(OH, 4); ih[8] = 8; ih[9] = 2;
fs.writeFileSync(process.argv[2], Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
