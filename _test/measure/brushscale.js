#!/usr/bin/env node
/* Does every brush look like itself at any size? Each regression case (_test/regress/cases.js) is drawn as it is and with
   its strokes (points and widths) scaled by k, in the app (headless Edge, ?regress), every picture brought back to the same
   size; printed: overlap (IoU) with the case as tuned, and how many separate pieces of ink.
     node _test/measure/brushscale.js [--pairs] [--k 0.01,0.1,10,100] [--only id,id] [--root <older copy>] [--shots passes/brushscale]
   --pairs: each k against the k before it (0.01 against 0.001: far outside a brush's sizes, scaling further must change nothing).
   Exits 1 if a case falls under --min (default 0.85) at any k. */
'use strict';
const path = require('path'), fs = require('fs'), { open, sleep } = require('../tools/live.js');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const ROOT = path.resolve(opt('root', path.join(__dirname, '..', '..'))), KS = opt('k', '0.01,0.1,10,100').split(',').map(Number), ONLY = opt('only', ''), MIN = +opt('min', '0.85'), SHOTS = opt('shots', '');
const cases = require(path.join(__dirname, '..', 'regress', 'cases.js')).filter(c => !ONLY || ONLY.split(',').some(o => c.id.includes(o)));
const PAIRS = args.includes('--pairs');
const page = async (cs, ks, shots, pairs) => {
  const W = 360, out = [], seen = new Uint8Array(W * W);
  const pic = (strokes, k) => {
    const g = document.createElement('canvas'); g.width = g.height = W; const c = g.getContext('2d', { willReadFrequently: true });
    const cs = buildContours({ strokes, cells: new Set(), paths: [] }, { quick: false });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const st of strokes) for (let i = 0; i + 1 < st.pts.length; i += 2) { x0 = Math.min(x0, st.pts[i] - 2 * st.w); x1 = Math.max(x1, st.pts[i] + 2 * st.w); y0 = Math.min(y0, st.pts[i + 1] - 2 * st.w); y1 = Math.max(y1, st.pts[i + 1] + 2 * st.w); }
    const z = W / Math.max(x1 - x0, y1 - y0) / 1.6;
    c.setTransform(z, 0, 0, z, W / 2 - (x0 + x1) / 2 * z, W / 2 - (y0 + y1) / 2 * z);
    c.fill(new Path2D(toD(cs)), 'nonzero');
    const d = c.getImageData(0, 0, W, W).data, m = new Uint8Array(W * W);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    seen.fill(0); let parts = 0; const stk = [];
    for (let i = 0; i < m.length; i++) if (m[i] && !seen[i]) { let n = 0; seen[i] = 1; stk.push(i); while (stk.length) { const q = stk.pop(); n++; for (const r of [q - 1, q + 1, q - W, q + W]) if (r >= 0 && r < m.length && m[r] && !seen[r]) { seen[r] = 1; stk.push(r); } } if (n > 12) parts++; }
    return { m, parts, url: shots ? g.toDataURL() : '' };
  };
  for (const cs1 of cs) {
    const row = { id: cs1.id, at: [], shots: {} };
    let ref;
    try { ref = pic(cs1.strokes, 1); } catch (e) { row.err = String(e.message || e); out.push(row); continue; }
    row.parts = ref.parts; if (shots) row.shots[1] = ref.url;
    for (const k of ks) {
      const t = performance.now();
      const m0 = font.metrics; font.metrics = Object.fromEntries(Object.entries(m0).map(([q, v]) => [q, typeof v === 'number' ? v * k : v]));      // (the guides Snap snaps to grow with the drawing)
      let p; try { p = pic(cs1.strokes.map(st => ({ ...st, w: st.w * k, pts: st.pts.map(v => v * k) })), k); } catch (e) { row.at.push({ k, err: String(e.message || e).slice(0, 80) }); continue; }
      const cmp = pairs && row.prev ? row.prev : ref; row.prev = p;
      font.metrics = m0;
      let a = 0, o = 0; for (let i = 0; i < p.m.length; i++) { if (p.m[i] && cmp.m[i]) a++; if (p.m[i] || cmp.m[i]) o++; }
      row.at.push({ k, iou: o ? a / o : 1, parts: p.parts, ms: Math.round(performance.now() - t) });
      if (shots) row.shots[k] = p.url;
    }
    delete row.prev; out.push(row);
  }
  return JSON.stringify(out);
};
(async () => {
  const c = await open('about:blank', { size: '800,600' });
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + ROOT.split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(800);
  const rows = JSON.parse(await c.eval('(' + page.toString() + ')(' + JSON.stringify(cases) + ',' + JSON.stringify(KS) + ',' + !!SHOTS + ',' + PAIRS + ')', 900000));
  let bad = 0;
  console.log('case'.padEnd(30) + KS.map(k => ('x' + k).padStart(17)).join(''));
  for (const r of rows) {
    if (r.err) { console.log(r.id.padEnd(30) + ' ERROR ' + r.err); bad++; continue; }
    const cells = r.at.map(a => a.err ? '    error'.padStart(17) : ((a.iou * 100).toFixed(0) + '% ' + a.parts + '/' + r.parts + ' ' + a.ms + 'ms').padStart(17));
    const low = r.at.some(a => a.err || a.iou < MIN); if (low) bad++;
    console.log((low ? '! ' : '  ') + r.id.padEnd(28) + cells.join(''));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); for (const k in r.shots) fs.writeFileSync(path.join(SHOTS, r.id + '@' + k + '.png'), Buffer.from(r.shots[k].split(',')[1], 'base64')); }
  }
  console.log(bad ? bad + ' case(s) unlike themselves at some size' : 'every case like itself at every size');
  c.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1200);
})().catch(e => { console.error(e); process.exit(1); });
