/* Runs the desktop program for real, on a throwaway profile, and checks what a person would do first:
   the window opens on the app, a stroke can be drawn with the mouse, a project saves to disk and opens again,
   a PNG exports, and prompt() answers. Exit 1 if any step fails.
     node desktop/tools/smoke.js [--exe <path to a built Typegen.exe>] [--shot <png>]
   Without --exe it runs from source (desktop/node_modules/electron). Start it from PowerShell, not Git Bash.
   On Linux: xvfb-run -a node desktop/tools/smoke.js [--electron <path to an electron installed elsewhere>] */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const here = path.resolve(__dirname, '..'), root = path.resolve(here, '..');
const opt = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'typegen-desktop-'));
const saveDir = path.join(tmp, 'save'); fs.mkdirSync(saveDir);
const port = 9400 + Math.floor(Math.random() * 400);
const flags = ['--profile=' + path.join(tmp, 'profile'), '--no-import', '--no-watcher', '--save-to=' + saveDir, '--prompt-answer=Smoke layout', '--remote-debugging-port=' + port];
const exe = opt('exe'), win = process.platform === 'win32';
const child = exe ? cp.spawn(exe, ['--root=' + root, ...flags], { stdio: 'ignore' })
  : win ? cp.spawn(path.join(here, 'node_modules', 'electron', 'dist', 'electron.exe'), [here, ...flags], { stdio: 'ignore' })
    : cp.spawn(opt('electron') || path.join(here, 'node_modules', 'electron', 'dist', 'electron'), ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', here, ...flags], { stdio: 'ignore' });      // (a cloud session: no graphics card, often as root)

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const step = (name, ok, note) => { results.push(ok); console.log((ok ? 'ok   ' : 'FAIL ') + name + (note ? '  (' + note + ')' : '')); };
async function until(fn, ms, what) { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } }

(async () => {
  const target = await until(async () => (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(t => t.type === 'page' && /index\.html/.test(t.url)), 30000, 'the window');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  ws.onmessage = m => { const o = JSON.parse(m.data); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id); } };
  const send = (method, params) => new Promise(res => { const n = ++id; waiting.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description : r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const mouse = (type, x, y, buttons) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });

  await until(() => ev('!!(window.typegen && document.readyState === "complete")'), 20000, 'the app');
  step('the app loads from ' + (await ev('location.protocol')) + ' with the desktop preload', await ev('window.TYPEGEN_DESKTOP === true && document.title === "Typegen"'));
  step('storage works (localStorage, IndexedDB)', await ev(`(async () => { localStorage.setItem('typegen.smoke', '1'); const ok = localStorage.getItem('typegen.smoke') === '1'; localStorage.removeItem('typegen.smoke');
    const dbs = (await indexedDB.databases()).map(d => d.name); return ok && dbs.includes('typegen-engines'); })()`));

  // draw: a brush stroke across the middle of the canvas, with the real mouse
  await ev('typegen.setTool("brush")');
  const box = await ev('(() => { const r = document.getElementById("cv").getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()');
  const before = await ev('typegen.serialize().length');
  const x0 = box.x + box.w * 0.42, x1 = box.x + box.w * 0.58, y = box.y + box.h * 0.5;
  await mouse('mouseMoved', x0, y, 0); await mouse('mousePressed', x0, y, 1);
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / 12, y + Math.sin(i / 2) * 30, 1); await sleep(16); }
  await mouse('mouseReleased', x1, y, 0);
  await sleep(400);
  const after = await ev('typegen.serialize().length');
  step('a stroke is drawn with the mouse', after > before, before + ' -> ' + after + ' chars of project');

  // save: the app's own download goes to disk through the shell
  await ev('saveProject()');
  const proj = await until(async () => fs.readdirSync(saveDir).find(f => /\.typegen\.json$/.test(f)), 15000, 'the saved project');
  await sleep(500);
  const text = fs.readFileSync(path.join(saveDir, proj), 'utf8');
  step('a project saves to disk', text.length > 1000 && JSON.parse(text).app === 'typegen', proj + ', ' + text.length + ' bytes');

  // reopen: rename the font, then open the saved file through the app's own file input
  const name = await ev('typegen.font.name');
  await ev('typegen.font.name = "Changed since saving"; 0');
  const doc = await send('DOM.getDocument', {});
  const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#fileIn' });
  await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [path.join(saveDir, proj)] });
  await sleep(1500);
  const reopened = await ev('typegen.serialize().length');
  step('the saved project opens again', await ev('typegen.font.name') === name && Math.abs(reopened - after) < after * 0.02, reopened + ' chars');

  // export a PNG (lettering mode draws one word; font mode exports .otf instead)
  await ev('typegen.font.mode === "font" ? exportFont() : typegen.exportPNG(2)');
  const out = await until(async () => fs.readdirSync(saveDir).find(f => /\.(otf|png)$/.test(f)), 15000, 'the export');
  step('an export saves to disk', fs.statSync(path.join(saveDir, out)).size > 200, out);
  fs.rmSync(path.join(saveDir, out), { force: true });
  await ev('typegen.setMode("design")'); await sleep(300);
  await mouse('mouseMoved', x0, y, 0); await mouse('mousePressed', x0, y, 1);
  for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', x0 + (x1 - x0) * i / 12, y - Math.sin(i / 2) * 40, 1); await sleep(16); }
  await mouse('mouseReleased', x1, y, 0); await sleep(500);
  await ev('typegen.exportPNG(1)');
  const png = await until(async () => fs.readdirSync(saveDir).find(f => /\.png$/.test(f) && fs.statSync(path.join(saveDir, f)).size > 200), 15000, 'the PNG').catch(() => null);
  step('a PNG exports from Design mode', !!png && fs.readFileSync(path.join(saveDir, png)).subarray(1, 4).toString() === 'PNG', png || 'none');

  // a model picked alone finds its .mtl and pictures beside it on the disk (nearby.js), and nothing else can be read
  const md = path.join(tmp, 'model'), td = path.join(md, 'Textures');
  fs.mkdirSync(td, { recursive: true });
  const pngB = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  fs.writeFileSync(path.join(md, 'crate.obj'), 'mtllib crate.mtl\no Crate\nv 0 0 0\nv 1 0 0\nv 1 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvn 0 0 1\nusemtl red\nf 1/1/1 2/2/1 3/3/1\n');
  fs.writeFileSync(path.join(md, 'crate.mtl'), 'newmtl red\nKd 1 0 0\nmap_Kd C:/elsewhere/red.png\n');
  for (const n of ['red.png', 'red_Normal.png']) fs.writeFileSync(path.join(td, n), pngB);
  fs.writeFileSync(path.join(md, 'secret.txt'), 'no');
  await ev('(() => { const i = document.createElement("input"); i.type = "file"; i.multiple = true; i.id = "smokeModel"; document.body.append(i); })()');
  const mnode = await send('DOM.querySelector', { nodeId: (await send('DOM.getDocument', {})).result.root.nodeId, selector: '#smokeModel' });
  await send('DOM.setFileInputFiles', { nodeId: mnode.result.nodeId, files: [path.join(md, 'crate.obj')] });
  const worn = await ev('(async () => { await f3dDropModels([...document.getElementById("smokeModel").files], [0, 0]); const o = f3dLayer() && f3dLayer().scene.objects.find(x => x.name === "Crate"); const r = { image: o && o.image && o.image.name, normal: o && o.maps && o.maps.normal && o.maps.normal.name, color: o && o.color }; if (F3D) f3dLeave(); return JSON.stringify(r); })()');
  step('a model alone finds its material and pictures beside it', worn === '{"image":"red.png","normal":"red_Normal.png","color":"#ff0000"}', worn);
  step('nothing else on the disk is read', await ev('(async () => { const bad = [' + JSON.stringify(path.join(md, 'secret.txt')) + ', ' + JSON.stringify(path.join(os.homedir(), 'x.png')) + ']; for (const p of bad) if (await typegenNearby.read(p)) return false; return (await typegenNearby.list(new File(["x"], "a.obj"))).length === 0; })()'));

  step('prompt() answers', await ev('prompt("Name", "x")') === 'Smoke layout');

  const shot = opt('shot');
  if (opt('before-shot')) { console.log('before-shot ->', JSON.stringify(await ev(opt('before-shot')))); await sleep(600); }      // e.g. a state to look at
  if (shot) { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(shot, Buffer.from(r.result.data, 'base64')); console.log('shot ' + shot); }
  ws.close();
})().catch(e => { step(String(e.message || e), false); }).finally(() => {
  try { child.kill(); } catch (e) { /* gone */ }
  setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* still held */ } process.exit(results.every(Boolean) && results.length ? 0 : 1); }, 800);
});
