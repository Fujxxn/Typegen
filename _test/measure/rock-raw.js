// node _test/measure/rock-raw.js shape=figure|star key=value ...  -> stdout: W, H (uint16 LE) then luminance (premultiplied) and alpha bytes
process.argv.splice(2, 0, '-');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../rigs/rock.js'), 'utf8')
  .replace(/const t0 = Date\.now\(\);[\s\S]*$/, `
const px = M.shade(a, W, H, 60, opts), out = Buffer.alloc(4 + W * H * 2);
out.writeUInt16LE(W, 0); out.writeUInt16LE(H, 2);
for (let i = 0; i < W * H; i++) { const al = px[i * 4 + 3]; out[4 + i] = Math.round((0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) * al / 255); out[4 + W * H + i] = al; }
process.stdout.write(out);`)
  .replace("require('path').join(__dirname, '../../material.js')", JSON.stringify(path.join(__dirname, '../../material.js')));
new Function('require', '__dirname', 'process', src)(require, path.join(__dirname, '../rigs'), process);
