// A page in headless Edge on a real clock, driven over DevTools (plain --dump-dom runs on virtual time, which runs out while a
// worker or a file is at work). require('./live.js').open(url, { args }) -> { eval(expr), close() }
// node _test/tools/live.js <url> [seconds]   prints what the rig writes to #regress-out (ui.js uses it for its LIVE scenes)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
// (--edge-skip-compat-layer-relaunch, here and wherever Edge is started: without it Edge 159 starts itself again and exits at once,
// so its output is lost and killing the process leaves the real browser running)
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Edge never outlives the script that started it (leftover headless Edges, each with its renderer, piled up and slowed the whole PC):
// guard(p) ends it when this script ends, however it ends; a script killed outright leaves tg-owner.json in the profile, and the next
// open() ends that Edge and removes the profile (sweep).
const LIVE = new Set(), TMP = os.tmpdir();
function guard(p) { LIVE.add(p); p.once('exit', () => LIVE.delete(p)); return p; }
process.on('exit', () => { for (const p of LIVE) try { p.kill(); } catch (e) { /* gone */ } });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => process.exit(130));
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function sweep() {
  let names = []; try { names = fs.readdirSync(TMP).filter(n => n.startsWith('tglive-')); } catch (e) { /* no temp folder */ }
  for (const n of names) {
    const dir = path.join(TMP, n); let o = null;
    try { o = JSON.parse(fs.readFileSync(path.join(dir, 'tg-owner.json'), 'utf8')); } catch (e) { /* none */ }
    if (o && alive(o.node)) continue;                                                              // its script still runs
    if (!o) { try { if (Date.now() - fs.statSync(dir).mtimeMs < 3600e3) continue; } catch (e) { continue; } }   // no owner: just being made, or from before this; an hour old is nobody's
    if (o && o.edge) try { cp.spawnSync('taskkill', ['/PID', String(o.edge), '/T', '/F', '/FI', 'IMAGENAME eq msedge.exe'], { stdio: 'ignore' }); } catch (e) { /* gone */ }
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* still held */ }
  }
}
async function open(url, { args = [], size = '1280,800', onCrash } = {}) {
  sweep();
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tglive-'));
  const p = cp.spawn(EDGE, ['--headless=new', '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', '--user-data-dir=' + prof, '--window-size=' + size, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...args, 'about:blank'], { stdio: 'ignore' });
  guard(p);
  try { fs.writeFileSync(path.join(prof, 'tg-owner.json'), JSON.stringify({ node: process.pid, edge: p.pid })); } catch (e) { /* profile gone */ }
  let port = 0;
  for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) { /* not yet */ } }
  if (!port) { p.kill(); throw new Error('Edge did not start'); }
  let page = null;
  for (let i = 0; i < 50 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch (e) { /* not yet */ } if (!page) await sleep(100); }
  const ws = new WebSocket(page.webSocketDebuggerUrl), wait = new Map();
  let id = 0, dead = '';
  ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id && wait.has(j.id)) { wait.get(j.id)(j); wait.delete(j.id); } if (j.method === 'Inspector.targetCrashed') { dead = 'the page crashed'; for (const f of wait.values()) f({ error: { message: dead } }); wait.clear(); if (onCrash) onCrash(); } };
  ws.onclose = () => { dead = dead || 'the page closed'; for (const f of wait.values()) f({ error: { message: dead } }); wait.clear(); };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('no DevTools')); });
  const send = (method, params = {}) => (dead ? Promise.resolve({ error: { message: dead } }) : new Promise(r => { const n = ++id; wait.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); }));
  await send('Inspector.enable'); await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url });
  return {
    send,
    async eval(expression, ms = 600000) {
      const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), sleep(ms).then(() => ({ error: { message: 'no answer in ' + ms / 1000 + ' s' } }))]);
      if (r.error) throw new Error(r.error.message);
      if (r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result.result.value;
    },
    async shot(file) { const r = await send('Page.captureScreenshot', { format: 'png' }); if (r.result) fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); },
    close() { try { ws.close(); } catch (e) { /* gone */ } p.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Edge may still hold it */ } }, 800); },
  };
}
module.exports = { open, sleep, guard, sweep };
if (require.main === module) (async () => {
  const [url, secs = '90', shot] = process.argv.slice(2);
  const c = await open(url);
  let text = '';
  for (let i = 0; i < secs * 5; i++) { await sleep(200); try { text = await c.eval("(document.getElementById('regress-out') || {}).textContent || ''", 20000); } catch (e) { text = 'NO OUTPUT ' + e.message; break; } if (text) break; }
  if (shot) await c.shot(shot);
  console.log(text || 'NO OUTPUT in ' + secs + ' s');
  c.close();
  setTimeout(() => process.exit(0), 1200);
})();
