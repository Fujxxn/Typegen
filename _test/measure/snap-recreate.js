// Snap redraws its reference (references/sigil/snap.png) with the engines the user's lock names: the engine the fork
// was cut from, and the fork as it is now, each with the plain rules and with the Snap brain. Per letter: overlay
// accuracy (snap-measure.js's snapScore on strokes fitted to the reference's centre lines); a sheet of the whole word.
//   node _test/measure/snap-recreate.js [out dir, default passes/snap/recreate] [--root <another copy of the app>] [--old <file of an older fork>] [--wobble [--rules]]
//   --wobble: steadiness instead: each letter redrawn by unsteady hands against the same letter from a steady one (sheets wobble-<engine>.png)
'use strict';
const path = require('path'), fs = require('fs');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const HERE = path.join(__dirname, '..', '..'), ROOT = arg('--root') ? path.resolve(arg('--root')) : HERE;
const { open, sleep } = require('../tools/live.js');
const OUT = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(HERE, 'passes/snap/recreate'));
fs.mkdirSync(OUT, { recursive: true });
const page = async (table, applied, refUrl, closeSrc, measureSrc, oldSrc, wobSrc, WOB) => {
  const T = window.typegen, L = window.Locks;
  T.font.metrics = { ascent: 12, descent: 4, cap: 10, xh: 7 };
  T.font.brushes = T.BR.defaultBrushes();
  T.font.forksApplied = L.cleanApplied(applied);
  T.font.locks = L.cleanLocks(table, T.font.forksApplied);
  L.warnings.clear();
  await L.preload(T.font);
  const lock = T.font.locks['cybersigil|snap'], fork = L.engineFor(lock.engine, lock.data);
  const from = (window.TGForks && window.TGForks['cybersigil|snap'] || {}).from || '8e2fda21ad504452';
  await L.preload({ ...T.font, locks: { 'cybersigil|snap': { engine: from, data: lock.data } } }).catch(() => {});
  const base = L.engineFor(from, lock.data);
  const engines = [['base ' + from, base], ['fork now', fork]];
  if (oldSrc) {
    (0, eval)(oldSrc.replace(/fork-cybersigil-snap-1/g, 'fork-snap-old'));
    const o = window.TGEngines['fork-snap-old'], hs = (window.TGEngines[lock.engine] || {}).helpers || o.helpers;
    try { engines.splice(1, 0, ['fork before', L.build({ engineSrc: o.engine.toString(), helpersSrc: (o.helpers || hs).toString(), data: JSON.parse(L.DATA_JSON ? L.DATA_JSON(lock.data) : 'null') })]); } catch (e) { engines.splice(1, 0, ['fork before', null]); }
  }
  const shots = {}, realFetch = window.fetch.bind(window);
  window.fetch = (u, o) => typeof u === 'string' && u.startsWith('references/sigil/snap.png') ? realFetch(refUrl)
    : typeof u === 'string' && u.startsWith('/save/') ? (shots[CUR + '--' + u.slice(6)] = o.body, Promise.resolve({ ok: true })) : realFetch(u, o);
  let CUR = '', BRNOW = null;
  const shim = { get BR() { return BRNOW; }, font: T.font };
  new Function('typegen', closeSrc)(shim); new Function('typegen', measureSrc)(shim);
  const brain = typeof snapBrain !== 'undefined' ? snapBrain : null;
  if (WOB) {
    // steadiness: each letter redrawn by unsteady hands (snap-wobble.js's snapWobbly: drift, tremor, ends that miss),
    // against the same letter drawn with a steady one. same = shared ink / all ink of either, 12 px a unit.
    new Function('typegen', wobSrc)(shim);
    const ids = ['c-d', 'c-e', 'c-v', 'c-i', 'c-o', 'c-n'], amps = [0.12, 0.25, 0.4], takes = 3, K = 12, CW = 26 * K, CH = 16 * K, out = { lock, rows: [], warnings: [...L.warnings] };
    const PXu = SNAP_MAP.PX, BASEu = SNAP_MAP.BASE;
    const ras = (eng, items) => { const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, CW, CH);
      let x0 = 1e9; for (const it of items) for (let k = 0; k < it.pts.length; k += 2) x0 = Math.min(x0, it.pts[k]);
      const ink = eng.snapInk(items.map(it => ({ ...it, pts: it.pts.map((v, k) => k % 2 ? v : v - x0 + 3) })), { metrics: T.font.metrics, brain: WOB === 'rules' ? null : brain });
      g.setTransform(K, 0, 0, K, 0, 12 * K); const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]); g.fillStyle = '#111'; g.fill(P, 'nonzero'); g.setTransform(1, 0, 0, 1, 0, 0);
      const d = g.getImageData(0, 0, CW, CH).data, m = new Uint8Array(CW * CH); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] < 128 ? 1 : 0; return { c, m }; };
    for (const [name, eng] of engines) {
      if (!eng) continue;
      const sheet = document.createElement('canvas'); sheet.width = CW * (1 + amps.length * takes) / 2; sheet.height = CH * ids.length / 2; const sg = sheet.getContext('2d'); sg.fillStyle = '#fff'; sg.fillRect(0, 0, sheet.width, sheet.height);
      const per = amps.map(() => []);
      ids.forEach((id, row) => {
        const sec = SNAP_REF_SECTIONS[id], base = sec.strokes.map(s => ({ pts: snapPenPts(s.pts).map(p => [(p[0] - 30) * PXu, (p[1] - BASEu) * PXu]).flat(), w: s.w || 1.65, amount: 0.6 }));
        const clean = ras(eng, base); sg.drawImage(clean.c, 0, row * CH / 2, CW / 2, CH / 2);
        amps.forEach((amp, ai) => { for (let t = 0; t < takes; t++) {
          const wob = ras(eng, base.map((it, i) => ({ ...it, pts: snapWobbly(it.pts, 1000 * row + 31 * t + i + 7 * ai, amp) })));
          let both = 0, any = 0; for (let i = 0; i < clean.m.length; i++) { if (clean.m[i] || wob.m[i]) any++; if (clean.m[i] && wob.m[i]) both++; }
          per[ai].push(both / (any || 1)); sg.drawImage(wob.c, (1 + ai * takes + t) * CW / 2, row * CH / 2, CW / 2, CH / 2);
        } });
      });
      out.rows.push({ name, same: amps.map((a, ai) => 'wobble ' + a + ': ' + (100 * per[ai].reduce((x, y) => x + y, 0) / per[ai].length).toFixed(1) + ' % (worst ' + (100 * Math.min(...per[ai])).toFixed(1) + ')').join('   ') });
      shots['wobble-' + name.replace(/\s+/g, '-') + '.png'] = sheet.toDataURL();
    }
    out.shots = shots; return JSON.stringify(out);
  }
  const im = await createImageBitmap(await (await realFetch(refUrl)).blob());
  const PX = SNAP_MAP.PX, BASE = SNAP_MAP.BASE, S = 3, W = im.width, H = im.height;
  // the whole word: every section's strokes once (a stroke two sections share is drawn by the first)
  const SKIP = { 'c-e': [3], lu: [4], ti: [4] }, WORD = ['c-d', 'c-e', 'c-v', 'w-o1', 'o', 'lu', 'ti', 'c-o', 'c-n'];
  // the first o (x 222-290), which no section traces: read off the reference on a 10 px grid (passes/snap/recreate/grid-o.png)
  SNAP_REF_SECTIONS['w-o1'] = { char: true, strokes: [
    { pts: [[236, 57], [260, 57], [279, 57], [286, 61], [283, 72], [278, 83]] },                 // top bar, shoulder, right side
    { pts: [[238, 59], [232, 70], [226, 82]], w: 1.6 },                                          // left side
    { pts: [[222, 83], [250, 83], [279, 83]] },                                                  // bottom bar
    { pts: [[221, 36], [240, 55], [258, 70], [275, 85], [288, 97]], w: 1.2 },                    // the long needle through it
    { pts: [[226, 86], [238, 93], [251, 100]], w: 1.0 },                                         // the needle dropping below
  ] };
  const word = () => WORD.flatMap(id => { const sec = SNAP_REF_SECTIONS[id]; return sec.strokes.filter((s, i) => !(SKIP[id] || []).includes(i)).map(s => ({ pts: (sec.char ? snapPenPts(s.pts) : s.pts).map(p => [(p[0] - 30) * PX, (p[1] - BASE) * PX]).flat(), w: s.w || (sec.char ? 1.65 : 1.3), amount: 0.6 })); });
  const sheet = document.createElement('canvas'); sheet.width = W * S; const rowsN = engines.length * 2 * 2 + 1; sheet.height = H * S * rowsN; const g = sheet.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, sheet.width, sheet.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, W * S, H * S);
  const out = { lock, rows: [], warnings: [...L.warnings] }; let row = 1;
  for (const [name, eng] of engines) for (const br of [null, brain]) {
    if (!eng) { out.rows.push({ name, err: 'not built' }); row += 2; continue; }
    CUR = (name + (br ? ' brain' : ' rules')).replace(/\s+/g, '-');
    const shakes = []; BRNOW = { SNAP: eng.SNAP, snapInk: (items, o) => { const r = eng.snapInk(items, { ...o, brain: br }); if (eng.snapInk.lastShake) shakes.push(eng.snapInk.lastShake.map(v => +v.toFixed(3)).join(' ')); return r; } };
    const sc = await snapScoreAll({ fit: true });
    const mean = k => +(sc.reduce((a, r) => a + r[k], 0) / sc.length).toFixed(1);
    out.rows.push({ name: CUR, acc1: mean('acc1'), iou: mean('iou'), each: sc.map(r => r.id.slice(2) + ' ' + r.acc1 + '/' + r.iou).join('  '), ...(shakes.some(x => x) ? { shake: shakes.join(' | ') } : {}) });
    const ink = eng.snapInk(word(), { metrics: T.font.metrics, brain: br });
    const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
    for (const over of [false, true]) {
      g.save(); g.translate(0, row * H * S); g.beginPath(); g.rect(0, 0, W * S, H * S); g.clip();
      if (over) { g.drawImage(im, 0, 0, W * S, H * S); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ff6060'; g.fillRect(0, 0, W * S, H * S); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.55; }
      g.scale(S / PX, S / PX); g.translate(30 * PX, BASE * PX); g.fillStyle = '#000'; g.fill(P, 'nonzero'); g.restore();
      g.fillStyle = '#06c'; g.font = '14px sans-serif'; g.fillText(CUR + (over ? ' (over the reference, red)' : ''), 6, row * H * S + 16);
      row++;
    }
  }
  shots['word-sheet.png'] = sheet.toDataURL();
  out.shots = shots; return JSON.stringify(out);
};
(async () => {
  const c = await open('about:blank', { size: '900,700' });
  await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:47321*', '*localhost:47321*'] });
  await c.send('Page.navigate', { url: 'file:///' + ROOT.split(path.sep).join('/') + '/index.html?regress=1' });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await c.eval('!!window.typegen', 5000)) break; } catch (e) { /* loading */ } }
  await sleep(800);
  const table = fs.readFileSync(path.join(ROOT, 'engines/locks.json'), 'utf8');
  let applied = '{}'; try { applied = fs.readFileSync(path.join(ROOT, 'engines/forks-applied.json'), 'utf8'); } catch (e) { /* none */ }
  const ref = 'data:image/png;base64,' + fs.readFileSync(path.join(HERE, 'references/sigil/snap.png')).toString('base64');
  const src = f => fs.readFileSync(path.join(HERE, '_test/measure', f), 'utf8');
  const old = arg('--old') ? fs.readFileSync(path.resolve(arg('--old')), 'utf8') : null;
  try {
    const r = JSON.parse(await c.eval('(' + page.toString() + ')(' + table + ',' + applied + ',' + [ref, src('snap-closeup.js'), src('snap-measure.js'), old, fs.readFileSync(path.join(HERE, '_test/stress/snap-wobble.js'), 'utf8'), process.argv.includes('--wobble') ? (process.argv.includes('--rules') ? 'rules' : 'brain') : false].map(x => JSON.stringify(x)).join(',') + ')', 600000));
    for (const k in r.shots) fs.writeFileSync(path.join(OUT, k), Buffer.from(r.shots[k].split(',')[1], 'base64'));
    delete r.shots; console.log(JSON.stringify(r.lock), 'warnings', r.warnings); for (const row of r.rows) console.log(JSON.stringify(row));
  } catch (e) { console.error('ERROR', e.message); }
  c.close(); setTimeout(() => process.exit(0), 300);
})();
