// How near the user's own PSDs look in Typegen to the picture Photoshop stored in each: opens every file of
// training-data/psd/set.txt (files.txt with --all; one path a line, not versioned) in headless Edge, draws it and compares.
//   node _test/measure/psd.js [--all] [--max <MB, 150>] [--only <text in the name>] [--side <px, 1024>] [--pictures] [--worst]
// mean: mean difference 0-255 over RGB; bad: share of 32 px tiles whose mean difference is over 12. Target: mean <= 3, bad <= 2 %.
// --live: every smart object turned live first (app-smart.js; those with a PDF or smart filters stay pictures, unless --filters)
// --pictures: passes/psd/<name>.png, Photoshop | Typegen | difference. --worst: for the worst tile, which layer it comes from.
// Writes passes/psd/score.json and score.md. Read-only for the PSDs.
'use strict';
const fs = require('fs'), path = require('path');
const { open } = require('../tools/live.js');
const root = path.join(__dirname, '..', '..'), args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const data = path.join(root, 'training-data', 'psd'), out = path.join(root, 'passes', 'psd');
fs.mkdirSync(out, { recursive: true });
const list = fs.readFileSync(path.join(data, args.includes('--all') || !fs.existsSync(path.join(data, 'set.txt')) ? 'files.txt' : 'set.txt'), 'utf8').split(/\r?\n/).filter(Boolean)
  .filter(f => fs.existsSync(f) && fs.statSync(f).size <= opt('max', 150) * 1e6 && (!opt('only') || f.toLowerCase().includes(opt('only').toLowerCase())));
const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&psdscore';
const PAGE = `(async () => {
  const T = window.typegen, sleep = ms => new Promise(r => setTimeout(r, ms)), SIDE = ${+opt('side', 1024)}, f = window.psdScoreIn.files[0], out = { file: f.name, mb: Math.round(f.size / 1e6) };
  let t0 = performance.now();
  const doc = await TGPsd.open(TGPsd.source(f)), C = await doc.composite(SIDE);
  out.size = doc.w + 'x' + doc.h; out.mode = doc.mode + doc.depth;
  T.setMode('design');
  t0 = performance.now();
  const R = await psdImport(f);
  out.openMs = Math.round(performance.now() - t0);
  if (!R) { out.fail = document.querySelector('#toast').textContent; return out; }
  out.layers = R.layers; out.stored = R.stored; out.live = R.live; out.notes = R.rows.map(r => r.says).reduce((m, s) => { m[s] = (m[s] || 0) + 1; return m; }, {});
  const inView = l => l.kind === 'media' && l.visible;
  t0 = performance.now();
  for (let n = 0; n < 1200; n++) { let wait = 0; for (const l of font.design.layers) if (inView(l)) { T.mediaFrame(l); const s = (T.MEDIA.get(l.media.id) || {}).status; if (s !== 'ready' && s !== 'error') wait++; } if (!wait) break; await sleep(50); }
  out.lost = font.design.layers.filter(l => inView(l) && (T.MEDIA.get(l.media.id) || {}).status !== 'ready').length;
  out.decodeMs = Math.round(performance.now() - t0);
  if (${args.includes('--live')}) {
    // each layer's own change: which of them look different live
    out.smart = { live: 0, pdf: 0, filters: 0, fail: [] };
    const done = new Set();
    for (const l0 of font.design.layers.slice()) {
      const l = font.design.layers.find(x => x.id === l0.id);
      if (!l || !psdLive(l) || l.psd.type !== 'smart' || done.has(l.id)) continue;
      try {
        const t = await smartPsdTarget(l);
        if (!t) { out.smart.fail.push(l.name + ': no place'); continue; }
        for (const x of font.design.layers) if (t.has(x)) done.add(x.id);
        if (/filters/.test(t.lost) && !${args.includes('--filters')}) { out.smart.filters++; continue; }
        const rec = await t.rec();
        out.smart.live += smartGive(t, rec, { w: rec.w, h: rec.h });
      } catch (e) { if (/PDF/.test(e.message)) out.smart.pdf++; else out.smart.fail.push(l.name + ': ' + e.message); }
    }
    for (let n = 0; n < 600; n++) { let wait = 0; for (const e of SMART.values()) if (e.status === 'ready') for (const l of smartDesign(e).layers) if (l.kind === 'media' && l.visible) { T.mediaFrame(l); const s = (T.MEDIA.get(l.media.id) || {}).status; if (s !== 'ready' && s !== 'error') wait++; } if (!wait) break; await sleep(50); }
  }
  const F = Math.max(1, Math.ceil(Math.max(doc.w, doc.h) / SIDE)), full = doc.w * doc.h <= 45e6 ? F : 1, k = full / F, mk = (w = C.w, h = C.h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  // drawn at the document's own size (a big one smaller) and averaged down by whole factors, as the reference is
  const down = c => {
    if (full === 1) return c;
    const o = mk(), og = o.getContext('2d', { willReadFrequently: true }), g = c.getContext('2d', { willReadFrequently: true }), img = og.createImageData(C.w, C.h);
    for (let Y = 0; Y < C.h; Y++) {
      const rows = Math.min(F, doc.h - Y * F), d = g.getImageData(0, Y * F, doc.w, rows).data, S = new Float64Array(C.w * 3), N = new Float64Array(C.w);
      for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < doc.w; x++, i += 4) { const q = Math.floor(x / F); S[q * 3] += d[i]; S[q * 3 + 1] += d[i + 1]; S[q * 3 + 2] += d[i + 2]; N[q]++; }
      for (let X = 0; X < C.w; X++) { const o2 = (Y * C.w + X) * 4; for (let j = 0; j < 3; j++) img.data[o2 + j] = Math.round(S[X * 3 + j] / N[X]); img.data[o2 + 3] = 255; }
    }
    og.putImageData(img, 0, 0);
    return o;
  };
  const paint = () => { const c = full > 1 ? mk(doc.w, doc.h) : mk(), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.setTransform(k * Z100, 0, 0, k * Z100, 0, 0); T.drawDesignLayers(g, true); return down(c); };
  t0 = performance.now();
  paint(); await sleep(600);
  const ours = paint(); out.drawMs = Math.round(performance.now() - t0 - 600);
  const A = C.rgba, score = c => {
    const B = c.getContext('2d').getImageData(0, 0, C.w, C.h).data, tw = Math.ceil(C.w / 32), th = Math.ceil(C.h / 32), S = new Float64Array(tw * th), N = new Float64Array(tw * th);
    let sum = 0;
    for (let y = 0, i = 0; y < C.h; y++) for (let x = 0; x < C.w; x++, i += 4) { const d = (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2])) / 3, q = (y >> 5) * tw + (x >> 5); sum += d; S[q] += d; N[q]++; }
    let bad = 0, worst = 0; for (let q = 0; q < S.length; q++) { S[q] /= N[q]; if (S[q] > 12) bad++; if (S[q] > S[worst]) worst = q; }
    return { mean: sum / (C.w * C.h), bad: bad / S.length, worst: [worst % tw * 32, Math.floor(worst / tw) * 32, S[worst]], B };
  };
  const s = score(ours);
  out.mean = +s.mean.toFixed(2); out.bad = +(s.bad * 100).toFixed(1); out.worst = [s.worst[0], s.worst[1], Math.round(s.worst[2])];
  if (${args.includes('--worst')} && s.bad > 0) {
    const [wx, wy] = s.worst, tile = c => { const d = c.getContext('2d').getImageData(wx, wy, 32, 32).data; let t = 0, n = 0; for (let y = 0; y < 32 && wy + y < C.h; y++) for (let x = 0; x < 32 && wx + x < C.w; x++) { const i = (y * 32 + x) * 4, j = ((wy + y) * C.w + wx + x) * 4; t += (Math.abs(A[j] - d[i]) + Math.abs(A[j + 1] - d[i + 1]) + Math.abs(A[j + 2] - d[i + 2])) / 3; n++; } return t / n; };
    const base = tile(ours), rows = [], ux = (wx + 16) * F / Z100, uy = (wy + 16) * F / Z100;
    for (const l of font.design.layers) { if (!l.visible) continue; const b = isBox(l) ? [l.x, l.y, l.x + l.w, l.y + l.h] : [-1e9, -1e9, 1e9, 1e9]; const pad = 40 * F / Z100; if (ux < b[0] - pad || ux > b[2] + pad || uy < b[1] - pad || uy > b[3] + pad) continue; l.visible = false; const v = tile(paint()); l.visible = true; rows.push([+(base - v).toFixed(1), l.name, l.kind, l.blend || '', l.psBlend || '', l.clip ? 'clip' : '', l.userMask ? 'mask' : '', l.fx ? l.fx.layer.filter(f => f.on).map(f => f.type).join('+') : '', l.fill === undefined ? '' : 'fill ' + l.fill, l.opacity, l.group || '', l.psd ? l.psd.type : '', l.adjust ? l.adjust.type : '']); if (rows.length > 60) break; }
    out.worstLayers = rows.sort((a, b) => b[0] - a[0]).slice(0, 6); out.worstBase = +base.toFixed(1);
  }
  if (${args.includes('--pictures')}) {
    const c = document.createElement('canvas'); c.width = C.w * 3 + 20; c.height = C.h; const g = c.getContext('2d'); g.fillStyle = '#888'; g.fillRect(0, 0, c.width, c.height);
    g.putImageData(new ImageData(A, C.w, C.h), 0, 0); g.drawImage(ours, C.w + 10, 0);
    const D = new Uint8ClampedArray(A.length); for (let i = 0; i < A.length; i += 4) { for (let j = 0; j < 3; j++) D[i + j] = Math.min(255, Math.abs(A[i + j] - s.B[i + j]) * 3); D[i + 3] = 255; }
    g.putImageData(new ImageData(D, C.w, C.h), C.w * 2 + 20, 0); out.picture = c.toDataURL('image/jpeg', 0.85);
  }
  return out;
})()`;
(async () => {
  const rows = [];
  for (const f of list) {
    const t0 = Date.now(); let r = null, c = null;
    try {
      c = await open(url, { args: ['--js-flags=--max-old-space-size=8000'] });
      for (let i = 0; i < 100; i++) { if (await c.eval("typeof psdImport === 'function' && !!window.typegen && document.readyState === 'complete'", 20000).catch(() => false)) break; await new Promise(q => setTimeout(q, 100)); }
      await c.eval("window.psdScoreIn = Object.assign(document.createElement('input'), { type: 'file', id: 'psdScoreIn' }); document.body.append(window.psdScoreIn); 1");
      const o = await c.send('Runtime.evaluate', { expression: 'window.psdScoreIn' });
      await c.send('DOM.enable');
      const put = await c.send('DOM.setFileInputFiles', { objectId: o.result.result.objectId, files: [path.resolve(f)] });
      if (put.error) throw new Error(put.error.message);
      r = await c.eval(PAGE, 420000);
    } catch (e) { r = { file: path.basename(f), fail: String(e.message).slice(0, 300) }; }
    if (c) c.close();
    if (r.picture) { fs.writeFileSync(path.join(out, path.basename(f).replace(/[^\w.-]+/g, '_') + '.jpg'), Buffer.from(r.picture.split(',')[1], 'base64')); delete r.picture; }
    r.s = Math.round((Date.now() - t0) / 1000); r.path = f;
    rows.push(r);
    console.log(r.fail ? `FAIL ${r.file}: ${r.fail}` : `${r.mean <= 3 && r.bad <= 2 ? 'ok  ' : 'off '} mean ${String(r.mean).padStart(6)} bad ${String(r.bad).padStart(5)}%  ${r.file}  ${r.mode} ${r.size} ${r.layers} layers, ${r.live} live${r.smart ? ' SMART ' + JSON.stringify(r.smart).slice(0, 200) : ''}${r.lost ? ', ' + r.lost + ' LOST' : ''}  open ${(r.openMs / 1000).toFixed(1)} s draw ${r.drawMs} ms`);
    if (r.worstLayers) for (const w of r.worstLayers) console.log('       ' + JSON.stringify(w));
  }
  const ok = rows.filter(r => !r.fail && r.mean <= 3 && r.bad <= 2).length;
  console.log(`${ok} of ${rows.length} near Photoshop; ${rows.filter(r => r.fail).length} failed`);
  fs.writeFileSync(path.join(out, 'score.json'), JSON.stringify(rows, null, 1));
  fs.writeFileSync(path.join(out, 'score.md'), `# PSD score\n\n${ok} of ${rows.length} near Photoshop (mean <= 3, bad <= 2 %)\n\n| file | mean | bad % | mode | layers | notes |\n|---|---|---|---|---|---|\n` + rows.sort((a, b) => (b.mean || 99) - (a.mean || 99)).map(r => `| ${r.file} | ${r.fail ? 'FAIL ' + r.fail : r.mean} | ${r.bad ?? ''} | ${r.mode || ''} | ${r.layers || ''} | ${Object.entries(r.notes || {}).map(([k, n]) => k + (n > 1 ? ' x' + n : '')).join('; ')} |`).join('\n') + '\n');
  setTimeout(() => process.exit(0), 1500);
})();
