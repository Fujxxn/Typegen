// A page in headless Edge on a real clock, driven over DevTools (plain --dump-dom runs on virtual time, which runs out while a
// worker or a file is at work). require('./live.js').open(url, { args }) -> { eval(expr), close() }
// node _test/tools/live.js <url> [seconds]   prints what the rig writes to #regress-out (ui.js uses it for its LIVE scenes)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function open(url, { args = [], size = '1280,800', onCrash } = {}) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tglive-'));
  const p = cp.spawn(EDGE, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--allow-file-access-from-files', '--user-data-dir=' + prof, '--window-size=' + size, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', ...args, 'about:blank'], { stdio: 'ignore' });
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
module.exports = { open, sleep };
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
