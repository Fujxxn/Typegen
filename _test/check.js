#!/usr/bin/env node
/* One command for the project's checks. Prints one line per check and a summary; exit 1 if any check failed.
     node _test/check.js            fast (default, ~10 s): syntax of every root .js, ?v= tags, code map, Node unit
                                    tests except the slow sigil-growth one, the plug test
     node _test/check.js --unit     + sigil-growth (~2.5 min) and the autoupdate Python tests
     node _test/check.js --render   the 35-letter pixel-exact regression only (headless Edge, ~1 min)
     node _test/check.js --ui       every headless UI scene (~30 s each)
     node _test/check.js --full     everything above, plus lock routing (run.js --locks)
   Add -v to print each failing check's output in full (it is always printed, trimmed, on failure).
   Headless Edge checks run one at a time: two at once can time out. */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const has = f => args.includes(f);
const verbose = has('-v');
const tier = has('--full') ? 'full' : has('--unit') ? 'unit' : has('--render') ? 'render' : has('--ui') ? 'ui' : 'fast';

const tests = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js'));
const SLOW = ['sigil-growth.test.js'];
const rootJs = fs.readdirSync(ROOT).filter(f => f.endsWith('.js'));

const node = a => [process.execPath, a];
const CHECKS = {
  syntax: { what: 'every root .js parses', tiers: ['fast', 'unit', 'full'], run: () => {
    const bad = [];
    for (const f of rootJs) { const r = cp.spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' }); if (r.status) bad.push(f + ': ' + (r.stderr || '').split('\n').slice(0, 5).join(' ')); }
    return { ok: !bad.length, out: bad.join('\n') || rootJs.length + ' files' };
  } },
  // app.js and app-*.js are classic scripts sharing one top-level scope: a name declared in two of them stops the later
  // file loading (SyntaxError: Identifier has already been declared). Parsed together, in index.html order, it shows here.
  scope: { what: 'no top-level name declared twice across the app files', tiers: ['fast', 'unit', 'full'], run: () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const files = [...html.matchAll(/<script src="(app(?:-[\w-]+)?\.js)[?"]/g)].map(m => m[1]);
    const tmp = path.join(require('os').tmpdir(), 'typegen-scope-check.js');
    fs.writeFileSync(tmp, files.map(f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^'use strict';/m, '')).join('\n;\n'));
    const r = cp.spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    fs.rmSync(tmp, { force: true });
    if (r.status) return { ok: false, out: (r.stderr || '').split('\n').filter(l => /Error/.test(l)).slice(0, 3).join(' ') };
    // a top-level function declared twice is no error: the later file's silently replaces the earlier one everywhere
    // (app-stack-thumbs.js's thumbPaint once blanked every hold-B brush picture this way)
    const seen = new Map(), twice = [];
    for (const f of files) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/^(?:async\s+)?function\s*\*?\s*([\w$]+)/gm)) {
      if (seen.has(m[1]) && seen.get(m[1]) !== f) twice.push(m[1] + ' (' + seen.get(m[1]) + ', ' + f + ')'); else seen.set(m[1], f);
    }
    return { ok: !twice.length, out: twice.length ? 'function declared twice: ' + twice.join('; ') : files.length + ' app files' };
  } },
  // the app's scripts loaded in index.html order with a stand-in browser: a name used at load before its file has loaded
  // (it stops the rest of that file in the browser, silently)
  load: { what: 'every script loads in index.html order (no name used before its file loads)', tiers: ['fast', 'unit', 'full'], cmd: node(path.join(__dirname, 'tools', 'load-order.js')) },
  tags: { what: '?v= tag bumped for every changed root file', tiers: ['fast', 'unit', 'full'], cmd: node(path.join(__dirname, 'tools', 'bump-version.js')).concat('--check') },
  map: { what: 'docs/map matches the code (fix: node _test/tools/map.js)', tiers: ['fast', 'unit', 'full'], cmd: node(path.join(__dirname, 'tools', 'map.js')).concat('--check'), warnOnly: true },
  unit: { what: 'Node unit tests' + (tier === 'fast' ? ' (without ' + SLOW.join(', ') + ')' : ''), tiers: ['fast', 'unit', 'full'],
    cmd: () => [process.execPath, '--test', ...tests.filter(t => tier !== 'fast' || !SLOW.includes(t)).map(t => path.join(__dirname, t))] },
  plug: { what: 'app files reach the engine only through the plug', tiers: ['fast', 'unit', 'full'], cmd: [process.execPath, '--test', path.join(__dirname, 'regress', 'plug.test.js')] },
  python: { what: 'autoupdate.py: watcher, --fork, --snapshot', tiers: ['unit', 'full'], cmd: ['python', '-W', 'ignore', '-m', 'unittest', '_test/test_autoupdate.py'] },
  render: { what: '35 letters pixel-exact vs baseline.json', tiers: ['render', 'full'], cmd: node(path.join(__dirname, 'regress', 'run.js')), edge: true },
  locks: { what: 'lock routing, isolation, forks (run.js --locks)', tiers: ['full'], cmd: node(path.join(__dirname, 'regress', 'run.js')).concat('--locks'), edge: true },
  ui: { what: 'headless UI scenes', tiers: ['ui', 'full'], edge: true, run: () => {
    const src = fs.readFileSync(path.join(__dirname, 'regress', 'ui.js'), 'utf8');
    const scenes = [...(src.match(/const SCENES = \[([\s\S]*?)\n\];/) || ['', ''])[1].matchAll(/\['([^']+)'/g)].map(m => m[1]);
    const bad = [];
    for (const s of scenes) {
      const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'regress', 'ui.js'), s], { cwd: ROOT, encoding: 'utf8', timeout: 300000 });
      const out = r.stdout || '';
      // a scene fails when it prints no result, or a result with "ok":false , an "error", or an ERROR line (a scene that threw)
      if (r.status || !/^== /m.test(out) || /NO OUTPUT|^ERROR |"ok":false|"error"/m.test(out)) bad.push(s + ': ' + (out + (r.stderr || '')).replace(/\s+/g, ' ').slice(0, 300));
    }
    return { ok: !bad.length, out: bad.length ? bad.join('\n') : scenes.length + ' scenes: ' + scenes.join(', ') };
  } },
};

function runOne(c) {
  if (c.run) return c.run();
  const cmd = typeof c.cmd === 'function' ? c.cmd() : c.cmd;
  const r = cp.spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, encoding: 'utf8', timeout: 600000, maxBuffer: 1 << 26 });
  const out = ((r.stdout || '') + (r.stderr || '')).trim() || (r.error ? r.error.message : '');
  return { ok: r.status === 0, out };
}
const summary = out => {
  const pass = out.match(/^ℹ pass (\d+)/m), fail = out.match(/^ℹ fail (\d+)/m);
  if (pass) return `${pass[1]} passed, ${fail ? fail[1] : 0} failed`;
  const last = out.split('\n').map(l => l.trim()).filter(l => l && !/fallback_task_provider|^\[\d+:\d+:/.test(l)).pop() || '';
  return last.slice(0, 110);
};

const picked = Object.entries(CHECKS).filter(([, c]) => c.tiers.includes(tier));
console.log(`checks: ${tier} (${picked.map(([k]) => k).join(', ')})`);
const t0 = Date.now();
let failed = 0, warned = 0;
for (const [name, c] of picked) {
  const t = Date.now(), r = runOne(c), s = ((Date.now() - t) / 1000).toFixed(1) + 's';
  const mark = r.ok ? 'ok  ' : c.warnOnly ? 'WARN' : 'FAIL';
  if (!r.ok) { if (c.warnOnly) warned++; else failed++; }
  console.log(`${mark} ${name.padEnd(7)} ${s.padStart(7)}  ${c.what} — ${summary(r.out)}`);
  if (!r.ok && !c.warnOnly) {
    const lines = r.out.split('\n').filter(l => !/fallback_task_provider/.test(l));
    console.log((verbose ? lines : lines.filter(l => /✖|not ok|Error|FAIL|DIFF|differ|bad|:\d+ /.test(l)).slice(0, 25)).map(l => '       ' + l).join('\n'));
  }
}
console.log(`${failed ? 'FAILED' : 'passed'}: ${picked.length - failed - warned} ok, ${failed} failed, ${warned} warnings, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(failed ? 1 : 0);
