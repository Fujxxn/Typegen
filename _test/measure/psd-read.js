// Reads every PSD of training-data/psd/files.txt (one path a line; the user's own files, not versioned) with TGPsd and says what
// it found: layers, blocks, notes, what failed, times. Read-only. node _test/measure/psd-read.js [--pixels] [--only text] [--composite]
'use strict';
const fs = require('fs'), path = require('path');
const TGPsd = require('../../psd.js');
const root = path.join(__dirname, '..', '..'), args = process.argv.slice(2), only = args[args.indexOf('--only') + 1];
const files = fs.readFileSync(path.join(root, 'training-data', 'psd', 'files.txt'), 'utf8').split(/\r?\n/).filter(f => f && (!args.includes('--only') || f.toLowerCase().includes(only.toLowerCase())));
const fileSource = f => { const fd = fs.openSync(f, 'r'), size = fs.fstatSync(fd).size; return { size, fd, read: async (at, n) => { n = Math.max(0, Math.min(n, size - at)); const b = Buffer.allocUnsafe(n); let got = 0; while (got < n) { const k = fs.readSync(fd, b, got, Math.min(n - got, 1 << 30), at + got); if (!k) break; got += k; } return new Uint8Array(b.buffer, b.byteOffset, got); } }; };
(async () => {
  const fail = {}, tot = { files: 0, layers: 0, text: 0, smart: 0, fx: 0, adjust: 0, path: 0, fill: 0, stroke: 0 };
  for (const f of files) {
    const t0 = Date.now(), name = path.basename(f), errs = [], s = fileSource(f);
    try {
      const d = await TGPsd.open(s);
      tot.files++; tot.layers += d.layers.length;
      let none = 0, px = 0;
      for (const L of d.layers) {
        for (const what of ['fx', 'adjust', 'fill', 'stroke', 'path', 'artboard', 'smart', 'text']) { try { const r = await d.read(L, what); if (r && tot[what] !== undefined) tot[what]++; if (what === 'text' && r && !r.runs.length) errs.push(`${L.name}: text without runs`); if (what === 'smart' && r && !d.links.has(r.id)) errs.push(`${L.name}: smart object without its file`); } catch (e) { errs.push(`${L.name}.${what}: ${e.message}`); } }
        if (args.includes('--pixels')) { try { const p = await d.pixels(L); if (p) px += p.w * p.h; else none++; await d.maskPixels(L); } catch (e) { errs.push(`${L.name} pixels: ${e.message}`); } }
      }
      let c = '';
      if (args.includes('--composite')) { const p = await d.composite(64); let m = 0; for (let i = 0; i < p.rgba.length; i += 4) m += p.rgba[i]; c = ` composite ${p.w}x${p.h} mean ${Math.round(m / (p.rgba.length / 4))}`; }
      console.log(`${errs.length ? 'ERR ' : 'ok  '}${name}  ${d.w}x${d.h} ${d.mode}${d.depth} ${d.layers.length} layers${px ? ' ' + Math.round(px / 1e6) + ' Mpx' : ''}${c} ${Date.now() - t0} ms${d.notes.length ? '  [' + d.notes.join('; ') + ']' : ''}`);
      for (const e of errs.slice(0, 6)) console.log('     ' + e);
      for (const e of errs) { const k = e.replace(/^.*?(\.|: | pixels)/, '').replace(/\d+/g, 'N').slice(0, 90); fail[k] = (fail[k] || 0) + 1; }
    } catch (e) { console.log(`FAIL ${name}: ${e.stack.split('\n').slice(0, 3).join(' | ')}`); fail[e.message] = (fail[e.message] || 0) + 1; }
    fs.closeSync(s.fd);
  }
  console.log(JSON.stringify(tot)); console.log(JSON.stringify(fail, null, 1));
})();
