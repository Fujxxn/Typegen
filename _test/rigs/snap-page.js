// Snap as the user's locks draw it: sheets at several sizes, and a stroke grown point by point (as while the pen is down).
// node _test/rigs/snap-page.js <out dir, e.g. passes/snap/page> --mode sizes|far|big|where|grow|growbig|growpage [--root <another copy of the app>]
// far / big / growpage: the word as one corner of a big drawing (a Design page); where: far from the glyph frame, Snap brain on and off.
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = (() => { const i = process.argv.indexOf('--root'); return i > 0 ? path.resolve(process.argv[i + 1]) : path.join(__dirname, '..', '..'); })();
const { open, sleep } = require('../tools/live.js');
const OUT = path.resolve(process.argv[2] || '.');
const MODE = (() => { const i = process.argv.indexOf('--mode'); return i > 0 ? process.argv[i + 1] : 'sizes'; })();
fs.mkdirSync(OUT, { recursive: true });
const page = async (table, applied, mode) => {
  const T = window.typegen, L = window.Locks;
  T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
  T.font.brushes = T.BR.defaultBrushes();
  T.font.forksApplied = L.cleanApplied(applied);
  T.font.locks = L.cleanLocks(table, T.font.forksApplied);
  T.font.unlocked = L.cleanUnlocked(L.allKeys(T.font.brushes).filter(k => !T.font.locks[k]));
  L.warnings.clear();
  await L.preload(T.font);
  const arc = (cx, cy, rx, ry, a0, a1, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  const WORD = [
    arc(3.2, -3.4, 2.2, 3.3, -40, -320), [[5.6, -11.5], [5.45, -5], [5.5, 0.4]], [[7.6, -3.7], [11.3, -3.3]],
    [[11.2, -3.6], ...arc(9.6, -3.4, 2.0, 3.2, -10, -330).slice(1), [11.6, -0.5]],
    [[13.0, -6.5], [14.6, -2.5], [15.6, 0.3], [16.6, -3], [18.2, -7.4]], arc(21.3, -3.5, 2.1, 3.3, -100, 255)];
  // a hand's line: dense points with a little wobble
  let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  const hand = (pl, step = 0.06, wob = 0.03) => { const o = []; let ph = rnd() * 6; for (let i = 0; i + 1 < pl.length; i++) { const [ax, ay] = pl[i], [bx, by] = pl[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step)); for (let k = 0; k < n; k++) { const f = k / n; ph += 0.35; o.push([ax + (bx - ax) * f + Math.sin(ph) * wob + rnd() * wob * 0.3, ay + (by - ay) * f + Math.cos(ph * 0.7) * wob + rnd() * wob * 0.3]); } } o.push(pl[pl.length - 1]); return o; };
  const mk = (pl, w, i) => ({ pts: pl.flatMap(p => [+p[0].toFixed(3), +p[1].toFixed(3)]), w, s: 1, seed: 11 + i, brush: 'cybersigil', sty: 'snap|auto|0.6' });
  const K = 22, WW = 25 * K, HH = 17 * K;
  const pic = (shown, quick, real, sc = 1) => {
    const strokes = real || shown;
    const g = document.createElement('canvas'); g.width = WW; g.height = HH; const c = g.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#fff'; c.fillRect(0, 0, WW, HH);
    const t0 = performance.now();
    const cs = buildContours({ strokes, cells: new Set(), paths: [] }, quick === undefined ? undefined : { quick });
    const ms = performance.now() - t0;
    c.setTransform(K / sc, 0, 0, K / sc, 0.5 * K - (real && sc === 1 ? (real[0].pts[0] - shown[0].pts[0]) * K : 0), 12.5 * K - (real && sc === 1 ? (real[0].pts[1] - shown[0].pts[1]) * K : 0));
    c.fillStyle = '#000'; c.fill(new Path2D(toD(cs)), 'nonzero');
    c.setTransform(1, 0, 0, 1, 0, 0);
    const d = c.getImageData(0, 0, WW, HH).data; let n = 0; const m = new Uint8Array(WW * HH);
    for (let i = 0; i < m.length; i++) if (d[i * 4] < 128) { m[i] = 1; n++; }
    return { g, m, n, ms };
  };
  const out = { engine: T.font.locks['cybersigil|snap'], warnings: [...L.warnings], rows: [], shots: {} };
  if (mode === 'sizes') {
    for (const w of [0.15, 0.3, 0.6, 1.0, 1.3, 1.6, 2.0, 3.0]) {
      const strokes = WORD.map((p, i) => mk(p, w, i));
      const p = pic(strokes, false);
      const len = strokes.reduce((a, st) => { let l = 0; for (let i = 2; i < st.pts.length; i += 2) l += Math.hypot(st.pts[i] - st.pts[i - 2], st.pts[i + 1] - st.pts[i - 1]); return a + l; }, 0);
      out.rows.push({ w, ink: +(p.n / K / K).toFixed(2), perLen: +(p.n / K / K / len / w).toFixed(2), ms: Math.round(p.ms) });
      out.shots['size-' + w] = p.g.toDataURL();
    }
  } else if (mode === 'far') {
    // the same word, alone and as one corner of a big drawing (copies far away, as on a Design page)
    for (const w of [0.6, 0.25]) for (const [ex, ey] of [[0, 0], [60, 30], [150, 80], [400, 250]]) for (const quick of [false, true]) {
      const offs = ex ? [[0, 0], [ex, 0], [0, ey], [ex, ey]] : [[0, 0]];
      const strokes = offs.flatMap(([ox, oy], k) => WORD.map((p, i) => mk(p.map(q => [q[0] + ox, q[1] + oy]), w, i + k * 10)));
      let p; try { p = pic(strokes, quick); } catch (e) { out.rows.push({ w, ex, quick, err: String(e.message || e) }); continue; }
      out.rows.push({ w, extent: ex + 'x' + ey, quick, ink: +(p.n / K / K).toFixed(2), ms: Math.round(p.ms) });
      out.shots['far-w' + w + '-' + ex + (quick ? '-quick' : '')] = p.g.toDataURL();
    }
  } else if (mode === 'big') {
    // big letters with a big brush, and big letters with a fine brush, alone and on a page (as drawn in Design)
    for (const [sc, w] of [[6, 3.6], [6, 0.6], [15, 1.2], [15, 9]]) for (const far of [0, 1]) for (const quick of [false, true]) {
      const offs = far ? [[0, 0], [400, 0], [0, 300], [400, 300]] : [[0, 0]];
      const strokes = offs.flatMap(([ox, oy], k) => WORD.map((p, i) => mk(p.map(q => [q[0] * sc + ox, q[1] * sc + oy]), w, i + k * 10)));
      const m0 = font.metrics; let p;
      try { p = pic(strokes.map(st => ({ ...st, w: st.w / sc, pts: st.pts.map(v => v / sc) })), quick, strokes, sc); } catch (e) { out.rows.push({ sc, w, far, quick, err: String(e.message || e) }); continue; }
      out.rows.push({ sc, w, far, quick, ink: +(p.n / K / K).toFixed(2), ms: Math.round(p.ms) });
      out.shots['big-x' + sc + '-w' + w + (far ? '-page' : '') + (quick ? '-quick' : '')] = p.g.toDataURL();
    }
  } else if (mode === 'where') {
    // the same word in the glyph frame and far from it (as anywhere on a Design page), with the Snap brain and without
    for (const oy of [0, -60, 60, 300]) for (const on of [true, false]) {
      snapBrain.on = on;
      const strokes = WORD.map((p, i) => mk(p.map(q => [q[0] + 40, q[1] + oy]), 0.6, i));
      let p; try { p = pic(strokes.map(st => ({ ...st, pts: st.pts.map((v, i) => v - (i % 2 ? oy : 40)) })), false, strokes); } catch (e) { out.rows.push({ oy, on, err: String(e.message || e) }); continue; }
      out.rows.push({ oy, brain: on, ink: +(p.n / K / K).toFixed(2) });
      out.shots['where-y' + oy + (on ? '' : '-nobrain')] = p.g.toDataURL();
    }
    snapBrain.on = true;
  } else if (mode === 'grow' || mode === 'growbig' || mode === 'growpage') {
    // each stroke of the word drawn by a hand: grown a few points at a time with the pen down, then let go
    const w = mode === 'growbig' ? 2.0 : mode === 'growpage' ? 0.3 : 0.6, done = [], PG = mode === 'growpage', OX = PG ? 200 : 0, OY = PG ? 150 : 0;
    if (PG) for (const [ax, ay] of [[0, 0], [420, 0], [0, 320], [420, 320], [200, 20], [30, 160]]) WORD.forEach((p, i) => done.push(mk(p.map(q => [q[0] + ax, q[1] + ay]), w, i)));
    const show = sts => sts.map(st => ({ ...st, pts: st.pts.map((v, i) => v - (i % 2 ? OY : OX)) }));
    view.z = 30;
    for (let si = 0; si < WORD.length; si++) {
      const raw = hand(WORD[si]).map((p, i) => ({ x: p[0] + OX, y: p[1] + OY, t: i * 8, p: 0, pen: false }));
      const st = mk([[raw[0].x, raw[0].y]], w, si); st.dk = si;
      const strokes = [...done, st];
      let prev = null, worst = 0, worstAt = -1, peak = 0, slow = 0, low = Infinity, sum = 0, fr = 0;
      for (let n = 3; n <= raw.length; n += 3) {
        st.pts = raw.slice(0, n).flatMap(q => [q.x, q.y]);
        drag = { k: 'brush', st, raw: raw.slice(0, n) };
        let p; try { p = pic(show(strokes), undefined, strokes); } catch (e) { out.rows.push({ si, n, err: String(e.message || e) }); continue; } finally { drag = null; }
        if (prev) { let lost = 0, gained = 0; for (let i = 0; i < p.m.length; i++) { if (prev.m[i] && !p.m[i]) lost++; else if (!prev.m[i] && p.m[i]) gained++; } const ch = (lost + gained) / K / K; if (ch > worst) { worst = ch; worstAt = n; out.shots['grow' + (mode === 'growbig' ? 'big' : '') + '-s' + si + '-before'] = prev.g.toDataURL(); out.shots['grow' + (mode === 'growbig' ? 'big' : '') + '-s' + si + '-after'] = p.g.toDataURL(); } }
        peak = Math.max(peak, p.n / K / K); if (fr) { slow = Math.max(slow, p.ms); sum += p.ms; } fr++; if (n > 30) low = Math.min(low, p.n / K / K); prev = p;
      }
      finishStroke(st, raw, raw[raw.length - 1].t + 20, strokes);
      const fin = pic(show(strokes), false, strokes);
      let lost = 0, gained = 0; if (prev) for (let i = 0; i < fin.m.length; i++) { if (prev.m[i] && !fin.m[i]) lost++; else if (!prev.m[i] && fin.m[i]) gained++; }
      out.rows.push({ si, pts: raw.length, worstJump: +worst.toFixed(2), worstAt, slowestMs: Math.round(slow), meanMs: Math.round(sum / Math.max(1, fr - 1)), liftMs: Math.round(fin.ms), lowInk: +low.toFixed(1), peakInk: +peak.toFixed(1), finalInk: +(fin.n / K / K).toFixed(1), liftLost: +(lost / K / K).toFixed(2), liftGained: +(gained / K / K).toFixed(2), fin: st.fin || null });
      out.shots['grow' + (mode === 'growbig' ? 'big' : '') + '-s' + si + '-final'] = fin.g.toDataURL(); if (PG && prev) out.shots['growpage-s' + si + '-pen'] = prev.g.toDataURL();
      done.length = 0; done.push(...strokes);
    }
  }
  out.warnings = [...L.warnings];
  return JSON.stringify(out);
};
(async () => {
  const c = await open('about:blank', { size: '900,700' });
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + ROOT.split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(800);
  const table = fs.readFileSync(path.join(ROOT, 'engines/locks.json'), 'utf8');
  let applied = '{}'; try { applied = fs.readFileSync(path.join(ROOT, 'engines/forks-applied.json'), 'utf8'); } catch (e) { /* none */ }
  try {
    const r = JSON.parse(await c.eval('(' + page.toString() + ')(' + table + ',' + applied + ',' + JSON.stringify(MODE) + ')', 600000));
    for (const k in r.shots) fs.writeFileSync(path.join(OUT, k + '.png'), Buffer.from(r.shots[k].split(',')[1], 'base64'));
    delete r.shots; console.log(JSON.stringify(r.engine), 'warnings', r.warnings); for (const row of r.rows) console.log(JSON.stringify(row));
  } catch (e) { console.error('ERROR', e.message); }
  c.close(); setTimeout(() => process.exit(0), 300);
})();
