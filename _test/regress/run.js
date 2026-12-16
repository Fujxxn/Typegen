// Regression rig driver: node _test/regress/run.js [--write] [--only id,id] [--root <dir>] [--baseline <file>] [--locks | --fork | --as-locked]
// Loads <root>/index.html?regress in headless Edge, reads #regress-out and compares it with baseline.json.
// --locks: one load of index.html?regress&locks (rig.js locks mode: migrate, roundtrip, isolation, isolation-unlocked, missing, nopython, perf); each '<phase>/<id>' result
// is compared with baseline[<id>]. Never writes.
// --fork (Task 12): works on a TEMP COPY of the app (the real engines/ folder and the user's watcher are never touched): python
// autoupdate.py --snapshot, a lock table in engines/locks.json, --fork cybersigil|spire (twice: the second prints the same path and
// changes nothing). Phase fork-control loads the page with the fork unedited: every case matches the baseline. Then the fork's
// sigilShape gets one constant changed ((spire ? 0.72 : 1) -> 0.5) and phase fork loads again: only the Spire cases differ from
// the baseline, every other case (the Bramble ones too) is unchanged.
// --as-locked: every case drawn with the engine its key is REALLY locked to: <root>/engines/locks.json (the table the app
// mirrors), engines/forks.js applied once per key as the app does (engines/forks-applied.json), every engine and data file
// loaded from engines/. Read-only on engines/ (a fresh browser profile; ?regress keeps the disk mirror off: nothing is posted).
// Fails if any stroke fell back to live (missing / broken engine). Compared with _test/regress/baseline-locked.json (or
// --baseline <file>), never with baseline.json: `--as-locked --write` before editing a fork, `--as-locked` after it, and only
// that key's cases may change. No engines/locks.json: a message and exit 2. Takes --only and --root like the plain run.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const root = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const baseFile = path.resolve(opt('baseline') || path.join(__dirname, 'baseline.json'));
const only = opt('only'), write = args.includes('--write'), locks = args.includes('--locks'), forkRun = args.includes('--fork'), asLocked = args.includes('--as-locked');
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const cases = require(path.join(root, '_test', 'regress', 'cases.js'));
const cold = cases.filter(c => c.coldOnly).map(c => c.id);      // first-render-only cases: each gets a fresh page load (see rig.js)
// one headless load of <root>/index.html?regress[&only=...] in a fresh profile (no autosave, no cache); returns the rig's result
// locksMode 'perf': index.html?regress&perf (timed synchronously in the load handler, where the page's clock runs)
function load(onlyIds, locksMode, rootDir) {
  const mode = typeof locksMode === 'string' && locksMode.startsWith('fork') ? '&fork=' + locksMode : locksMode === 'perf' ? '&perf' : locksMode === 'aslocked' ? '&aslocked' : locksMode ? '&locks' : '';
  const url = 'file:///' + path.join(rootDir || root, 'index.html').split(path.sep).join('/') + '?regress' + mode + (onlyIds ? '&only=' + encodeURIComponent(onlyIds.join(',')) : '');
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgregress-'));
  const r = cp.spawnSync(EDGE, ['--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--user-data-dir=' + prof, '--virtual-time-budget=120000', '--dump-dom', url], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 280000 });
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* edge may still hold it */ }
  const m = (r.stdout || '').match(/<pre id="regress-out"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m) { console.error('no #regress-out in the page' + (r.error ? ': ' + r.error.message : '') + '\n' + (r.stderr || '').slice(0, 500)); process.exit(2); }
  const text = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  if (/^ERROR/.test(text)) { console.error(text); process.exit(2); }
  return JSON.parse(text);
}
if (asLocked) {
  // every case drawn with the engine each key is really locked to (rig.js asLockedMode); read-only on engines/
  const table = path.join(root, 'engines', 'locks.json');
  if (!fs.existsSync(table)) {
    console.error('no ' + table + ': the app has not mirrored its lock table to disk yet. Close Typegen, end any old background watcher\n'
      + '(pythonw) from before brush locks, then open Typegen with Typegen.bat once (the watcher writes engines/locks.json), and run this again.');
    process.exit(2);
  }
  const lbase = path.resolve(opt('baseline') || path.join(__dirname, 'baseline-locked.json'));
  const want = only ? only.split(',') : null, result = {};
  const warm = want ? want.filter(id => !cold.includes(id)) : null;
  if (!want || warm.length) Object.assign(result, load(warm, 'aslocked'));
  for (const id of cold) if (!want || want.includes(id)) Object.assign(result, load([id], 'aslocked'));
  const used = result['~locks'] || {};
  delete result['~locks'];
  const forked = Object.keys(used).filter(k => /^fork-/.test(used[k]));
  console.log('locks: ' + Object.keys(used).length + ' keys from engines/locks.json, ' + new Set(Object.values(used)).size + ' engines' + (forked.length ? '; on forks: ' + forked.map(k => k + ' -> ' + used[k]).join(', ') : ''));
  if (write) {
    let out = result;
    if (only && fs.existsSync(lbase)) out = Object.assign(JSON.parse(fs.readFileSync(lbase, 'utf8')), result);
    fs.writeFileSync(lbase, JSON.stringify(out, null, 1) + '\n');
    console.log('wrote ' + Object.keys(out).length + ' cases to ' + lbase);
    process.exit(0);
  }
  if (!fs.existsSync(lbase)) { console.error('no ' + lbase + ' (run --as-locked --write first, before editing a fork)'); process.exit(1); }
  const lb = JSON.parse(fs.readFileSync(lbase, 'utf8'));
  let bad = 0, n = 0;
  for (const id of want || Object.keys(Object.assign({}, lb, result))) {
    const a = lb[id], b = result[id];
    if (!a) { console.log('NEW      ' + id + ' ' + JSON.stringify(b)); bad++; continue; }
    if (!b) { console.log('MISSING  ' + id); bad++; continue; }
    n++;
    if (a.hash !== b.hash || a.n !== b.n) { console.log('CHANGED  ' + id + '  contours ' + a.n + ' -> ' + b.n + '  hash ' + a.hash + ' -> ' + b.hash); bad++; }
  }
  if (bad) process.exit(1);
  console.log('OK ' + n + ' cases (as locked)');
  process.exit(0);
}
if (forkRun) {
  if (!fs.existsSync(baseFile)) { console.error('no baseline'); process.exit(1); }
  const base = JSON.parse(fs.readFileSync(baseFile, 'utf8')), KEY = 'cybersigil|spire', PYTHON = process.env.PYTHON || 'python';
  const styOf = c => c.strokes.filter(s => s.brush === 'cybersigil' && typeof s.sty === 'string').map(s => s.sty.split('|')[0]);
  const SPIRE = new Set(cases.filter(c => styOf(c).includes('spire')).map(c => c.id));
  const BRAMBLE = new Set(cases.filter(c => styOf(c).includes('bramble')).map(c => c.id));
  if (!SPIRE.size || !BRAMBLE.size) { console.error('fixtures have no Spire / Bramble cases'); process.exit(2); }
  // a temp copy of the app: code only (no pictures, backups, docs, notes), engines/ new and empty
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tgfork-'));
  const SKIP = new Set(['backups', 'docs', 'handoff', '.superpowers', '.claude', '.git', 'node_modules', 'engines', '_test', 'assets']);
  fs.cpSync(root, tmp, { recursive: true, filter: src => { const rel = path.relative(root, src); return !SKIP.has(rel.split(path.sep)[0]) && !/\.(png|webp|jpe?g|gif|json|md)$/i.test(rel); } });
  fs.cpSync(path.join(root, 'assets'), path.join(tmp, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(tmp, '_test', 'regress'), { recursive: true });
  for (const f of ['cases.js', 'rig.js', 'old-project.typegen.json']) fs.copyFileSync(path.join(root, '_test', 'regress', f), path.join(tmp, '_test', 'regress', f));
  let bad = 0;
  const fail = m => { console.log('FAIL     ' + m); bad++; };
  try {
    const py = (...a) => { const r = cp.spawnSync(PYTHON, [path.join(tmp, 'autoupdate.py'), ...a], { encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '').trim(), err: r.stderr || '' }; };
    const snap = py('--snapshot');
    if (snap.code !== 0 || !/^[0-9a-f]{16}$/.test(snap.out)) { console.error('snapshot failed: ' + snap.err); process.exit(2); }
    const lockTable = {};
    for (const k of [KEY, 'cybersigil|bramble']) lockTable[k] = { engine: snap.out, data: '0'.repeat(16) };
    fs.writeFileSync(path.join(tmp, 'engines', 'locks.json'), JSON.stringify(lockTable));
    const f1 = py('--fork', KEY);
    if (f1.code !== 0 || !/fork-cybersigil-spire-1\.js$/.test(f1.out)) { console.error('--fork failed: ' + f1.err + f1.out); process.exit(2); }
    const forksBefore = fs.readFileSync(path.join(tmp, 'engines', 'forks.js'), 'utf8'), listBefore = fs.readdirSync(path.join(tmp, 'engines')).sort().join(',');
    const f2 = py('--fork', KEY);
    if (f2.code === 0 && f2.out === f1.out && fs.readFileSync(path.join(tmp, 'engines', 'forks.js'), 'utf8') === forksBefore && fs.readdirSync(path.join(tmp, 'engines')).sort().join(',') === listBefore) console.log('OK       --fork twice: the same path, nothing new  ' + path.basename(f1.out));
    else fail('--fork a second time did not return the same path / changed files: ' + f2.out + f2.err);
    // expectDiff(id): must this case differ from the baseline?
    const check = (res, phase, expectDiff) => {
      let n = 0;
      const diffs = [];
      for (const k in res) {
        const [ph, id] = k.split('/'), a = base[id], b = res[k];
        if (ph !== phase) continue;
        if (!a) { fail('NEW ' + k); continue; }
        n++;
        const same = a.hash === b.hash && a.n === b.n;
        if (!same) diffs.push(id);
        if (same && expectDiff(id)) fail(k + ' did not change (a Spire case must differ with the edited fork)');
        if (!same && !expectDiff(id)) fail('CHANGED ' + k + '  contours ' + a.n + ' -> ' + b.n);
      }
      if (!n) fail('no ' + phase + ' results');
      return { n, diffs };
    };
    // control: the unedited fork draws every case exactly as the baseline (the lock reached the fork, which is a copy of the engine)
    let before = bad;
    const c1 = check(load(null, 'fork-control', tmp), 'fork-control', () => false);
    console.log((bad > before ? 'FAIL' : 'OK  ') + '     fork-control: unedited fork, ' + c1.n + ' cases match the baseline');
    // the edit: one constant in the fork's sigilShape
    const file = f1.out, text = fs.readFileSync(file, 'utf8'), from = '(spire ? 0.72 : 1)';
    if (text.split(from).length !== 2) { console.error('the constant to edit was not found exactly once in ' + file); process.exit(2); }
    fs.writeFileSync(file, text.replace(from, '(spire ? 0.5 : 1)'));
    before = bad;
    const c2 = check(load(null, 'fork', tmp), 'fork', id => SPIRE.has(id));
    console.log((bad > before ? 'FAIL' : 'OK  ') + '     fork: edited fork, ' + c2.n + ' cases; changed: ' + c2.diffs.join(', ') + '; Bramble cases unchanged: ' + [...BRAMBLE].join(', '));
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* edge may still hold it */ } }
  if (bad) process.exit(1);
  console.log('OK fork');
  process.exit(0);
}
if (locks) {
  if (!fs.existsSync(baseFile)) { console.error('no baseline'); process.exit(1); }
  // (Task 10: brush params are stored raw on load, so the Ribcage preset's outline line 0.0065 is no longer clamped to
  //  0.01 and the Ribcage cases match the baseline after a load: the KNOWN exemption of Task 9 is gone.)
  // Task 10 phases: isolation (live engine swapped, everything locked: all match), isolation-unlocked (liquid unlocked
  // too: exactly the cases with a Liquid stroke differ), missing (locked to an absent engine: drawn live, all match),
  // perf/three-engines (timings and build counts: each engine built once, 3-engine average <= 1.5x the 1-engine one).
  const LIQUID = new Set(cases.filter(c => c.strokes.some(s => s.brush === 'liquid')).map(c => c.id));
  const TWO_RT = new Set(cases.filter(c => LIQUID.has(c.id) && c.strokes.some(s => s.brush !== 'liquid')).map(c => c.id));
  const base = JSON.parse(fs.readFileSync(baseFile, 'utf8')), res = Object.assign(load(null, true), load(null, 'perf')), phases = {};
  let bad = 0, n = 0;
  for (const k in res) {
    const [phase, id] = k.split('/'), a = base[id], b = res[k];
    phases[phase] = (phases[phase] || 0) + 1;
    if (phase === 'perf') {
      const ok = b.one > 0 && b.three <= 1.5 * b.one && b.builds <= 3 && b.buildsAgain === 0 && b.buildsWhileTimed === 0 && b.warnings === 0;
      console.log((ok ? 'PERF     ' : 'SLOW     ') + id + '  1 engine ' + b.one + ' ms, 3 engines ' + b.three + ' ms (x' + (b.three / b.one).toFixed(2) + '), builds ' + b.builds + ', while timed ' + b.buildsWhileTimed);
      if (!ok) bad++;
      continue;
    }
    if (!a) { console.log('NEW      ' + k); bad++; continue; }
    n++;
    const same = a.hash === b.hash && a.n === b.n;
    if (phase === 'isolation-unlocked' && LIQUID.has(id)) { if (same) { console.log('SAME     ' + k + '  (unlocked Liquid should draw with the edited live engine)'); bad++; } continue; }
    // roundtrip locks liquid to a second engine: a glyph with Liquid and another brush is then drawn by two engines, which
    // stack the same contours by drawing order. Its contours (in any order: sh) must be the one-engine migrate render's.
    if (!same && phase === 'roundtrip' && TWO_RT.has(id)) {
      const m = res['migrate/' + id];
      if (m && m.sh === b.sh && m.n === b.n && a.hash === m.hash) { console.log('ORDER    ' + k + '  (two engines: the same ' + b.n + ' contours as migrate, stacked by drawing order)'); continue; }
      console.log('CHANGED  ' + k + '  contours ' + a.n + ' -> ' + b.n + '  (two engines; contours differ from migrate, not only their order)'); bad++; continue;
    }
    if (!same) { console.log('CHANGED  ' + k + '  contours ' + a.n + ' -> ' + b.n + '  hash ' + a.hash + ' -> ' + b.hash); bad++; }
  }
  for (const ph of ['migrate', 'roundtrip', 'isolation', 'isolation-unlocked', 'missing', 'nopython', 'perf']) if (!phases[ph]) { console.log('MISSING  phase ' + ph); bad++; }
  if (bad) process.exit(1);
  console.log('OK ' + n + ' cases (locks: ' + Object.keys(phases).map(p => p + ' ' + phases[p]).join(', ') + ')');
  process.exit(0);
}
const want = only ? only.split(',') : null;
let result = {};
const warm = want ? want.filter(id => !cold.includes(id)) : null;
if (!want || warm.length) Object.assign(result, load(warm));
for (const id of cold) if (!want || want.includes(id)) Object.assign(result, load([id]));
if (write) {
  let out = result;
  if (only && fs.existsSync(baseFile)) out = Object.assign(JSON.parse(fs.readFileSync(baseFile, 'utf8')), result);      // --only --write updates just those cases
  fs.writeFileSync(baseFile, JSON.stringify(out, null, 1) + '\n');
  console.log('wrote ' + Object.keys(out).length + ' cases to ' + baseFile);
  process.exit(0);
}
if (!fs.existsSync(baseFile)) { console.error('no baseline (run with --write)'); process.exit(1); }
const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
const ids = only ? only.split(',') : Object.keys(Object.assign({}, base, result));
let bad = 0, n = 0;
for (const id of ids) {
  const a = base[id], b = result[id];
  if (!a) { console.log('NEW      ' + id + ' ' + JSON.stringify(b)); bad++; continue; }
  if (!b) { console.log('MISSING  ' + id); bad++; continue; }
  n++;
  if (a.hash !== b.hash || a.n !== b.n) { console.log('CHANGED  ' + id + '  contours ' + a.n + ' -> ' + b.n + '  hash ' + a.hash + ' -> ' + b.hash); bad++; }
}
if (bad) process.exit(1);
console.log('OK ' + n + ' cases');
