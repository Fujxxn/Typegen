#!/usr/bin/env node
/* Real-clock timings of the running app, measured in headless Edge through the DevTools protocol.
   (Plain --dump-dom runs on virtual time, where performance.now() stands still inside a task, so it cannot time anything.)
     node _test/tools/perf.js                 every scenario
     node _test/tools/perf.js switcher        one scenario (see SCENARIOS)
     node _test/tools/perf.js --root <dir>    measure another copy of the app (e.g. an older commit) the same way
   Each scenario runs inside the page and returns { name: ms, ... }. Numbers vary run to run by ~20%: compare
   before / after on the same machine, a few runs each. Needs Edge at the usual path (or EDGE=<path>). */
'use strict';
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = n => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
const ROOT = path.resolve(opt('root') || path.join(__dirname, '..', '..'));
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PICK = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--root');

// In-page helpers every scenario gets: T (window.typegen), frame() (wait for a painted frame), key()/wheel() events.
const PRELUDE = `
const T = window.typegen;
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const idle = ms => new Promise(r => setTimeout(r, ms));
const key = (type, k, extra) => window.dispatchEvent(new KeyboardEvent(type, Object.assign({ key: k, code: k === 'Tab' ? 'Tab' : k, bubbles: true, cancelable: true }, extra || {})));
const wheel = dy => window.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true, clientX: 400, clientY: 300 }));
const ms = (t0) => +(performance.now() - t0).toFixed(1);
// time a synchronous action, and the time until the next painted frame after it
async function timed(fn) { const t0 = performance.now(); fn(); const sync = ms(t0); await frame(); return { sync, paint: ms(t0) }; }
`;
const SCENARIOS = {
  // hold Tab with the Cyber sigil brush: first open (cold) and later opens, scroll steps, Shift+Tab
  switcher: `
    const out = {};
    T.ui.nib = 'brush:cybersigil'; T.setTool('brush'); T.refresh();
    await idle(${'${WAIT}'});
    let r = await timed(() => key('keydown', 'Tab')); out.openFirst = r.paint; out.openFirstSync = r.sync;
    const steps = [];
    for (let i = 0; i < 4; i++) steps.push((await timed(() => wheel(100))).paint);
    out.stepFirstPass = Math.max(...steps); out.steps = steps.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab')); out.openAgain = r.paint;
    const steps2 = [];
    for (let i = 0; i < 4; i++) steps2.push((await timed(() => wheel(-100))).paint);
    out.stepAgain = Math.max(...steps2); out.steps2 = steps2.join(' / ');
    key('keyup', 'Tab'); await frame();
    r = await timed(() => key('keydown', 'Tab', { shiftKey: true })); out.openVariant = r.paint;
    key('keyup', 'Tab', { shiftKey: true }); await frame();
    await idle(3000);
    try { out.storedPreviews = String(Object.keys(JSON.parse(localStorage.getItem('typegen.previews.v1') || '{}')).length); } catch (e) { out.storedPreviews = 'err'; }
    out.lockPending = String(Locks.pending());
    return out;`,
};

function edge(url, port, keep) {
  const prof = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-'));
  const p = cp.spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files', '--window-size=1400,900',
    '--remote-debugging-port=' + port, '--user-data-dir=' + prof, url], { stdio: 'ignore' });
  return { p, prof };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function target(port) {
  for (let i = 0; i < 100; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const t = l.find(x => x.type === 'page' && /index\.html/.test(x.url)); if (t) return t; } catch (e) { /* not up yet */ }
    await sleep(150);
  }
  throw new Error('Edge did not come up');
}
function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map();
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } };
  const send = (method, params) => new Promise(res => { const i = ++id; wait.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return new Promise(res => { ws.onopen = () => res({ send, close: () => ws.close() }); });
}
async function evalIn(c, expr) {
  const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (!r.result) throw new Error('DevTools: ' + JSON.stringify(r.error || r).slice(0, 300));
  if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
  return r.result.result.value;
}

async function runScenario(name, waitMs, keep) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const url = 'file:///' + path.join(ROOT, 'index.html').split(path.sep).join('/');
  const { p, prof } = edge(url, port, keep);
  try {
    const t = await target(port), c = await cdp(t.webSocketDebuggerUrl);
    await evalIn(c, `new Promise(r => { const go = () => window.typegen ? setTimeout(r, 300) : setTimeout(go, 50); go(); })`);
    const body = SCENARIOS[name].replace('${WAIT}', String(waitMs));
    const res = await evalIn(c, `(async () => { ${PRELUDE} ${body} })()`);
    c.close();
    // close Edge properly, so what the page wrote to localStorage reaches the profile (a kill can lose it)
    try { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(), bc = await cdp(v.webSocketDebuggerUrl); bc.send('Browser.close'); await new Promise(r => { p.once('exit', r); setTimeout(r, 5000); }); } catch (e) { /* killed below */ }
    return res;
  } finally {
    p.kill();
    await sleep(300);
    if (!keep) try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
}

(async () => {
  const names = PICK.length ? PICK : Object.keys(SCENARIOS);
  for (const n of names) {
    if (!SCENARIOS[n]) { console.error('no scenario ' + n + ' (have: ' + Object.keys(SCENARIOS).join(', ') + ')'); process.exit(2); }
    // a first session straight after load (nothing warmed), one after 3 s of idle time, and a second session on the
    // first one's browser profile (what the app kept in localStorage is there), straight after load
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgperf-keep-'));
    const runs = [['first session, right after load', 0, prof], ['first session, after 3 s idle', 3000, null], ['second session, right after load', 0, prof]];
    for (const [label, w, keep] of runs) {
      const r = await runScenario(n, w, keep);
      console.log(`${n} (${label}): ` + Object.entries(r).map(([k, v]) => `${k} ${v}${typeof v === 'number' ? 'ms' : ''}`).join(', '));
    }
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ }
  }
})().catch(e => { console.error(e.message); process.exit(1); });
