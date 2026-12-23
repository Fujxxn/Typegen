/* Typegen as a desktop program (Electron). The window loads the same index.html the browser route loads, from file://,
   so the app files run unchanged: brush locks, the disk mirror and auto update behave as they do under Typegen.bat.

   Which files it runs, first match:
     --root=<folder>             given on the command line
     the folder above this one   when started from source (npm start)
     live-root.json's folder     the working folder this program was built from, while its index.html is still there
     resources/app-files         the copy packed into the program

   What the shell adds: its own window and icon, native Save dialogs for every download the app starts, prompt() (which
   Electron leaves out), the watcher (autoupdate.py) started when the files are a live folder, and a one-time hand-over of
   the work kept in the browser (migrate.html). */
'use strict';
const { app, BrowserWindow, Menu, dialog, shell, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const cp = require('child_process');
const nearby = require('./nearby.js');

app.setName('Typegen');
if (process.platform === 'win32') app.setAppUserModelId('local.typegen.app');

const arg = name => { const a = process.argv.find(x => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
const has = name => process.argv.includes('--' + name);
if (arg('profile')) app.setPath('userData', path.resolve(arg('profile')));     // (checks only) a throwaway profile, not the user's
const isApp = dir => !!dir && fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'brushes.js'));

function findRoot() {
  const given = arg('root');
  if (isApp(given)) return { dir: path.resolve(given), live: true };
  if (!app.isPackaged) return { dir: path.resolve(__dirname, '..'), live: true };
  try {
    const live = JSON.parse(fs.readFileSync(path.join(__dirname, 'live-root.json'), 'utf8')).root;
    if (isApp(live)) return { dir: live, live: true };
  } catch (e) { /* built without one */ }
  return { dir: path.join(process.resourcesPath, 'app-files'), live: false };
}
const ROOT = findRoot();
// Interface scale. Windows' 125% / 150% display scaling is ignored, as Photoshop ignores it (a browser multiplies every
// size by it, so 12 px type came out 18 px on a 150% display). The scale comes from desktop/settings.json in the app
// folder ({ "uiScale": 1.2 }), read at every start, so changing it needs a restart and no rebuild. 1 is one interface
// pixel per screen pixel (the exact Photoshop sizes), 1.5 the browser's sizes on this display, "system" follows Windows.
// --ui-scale=<n|system> overrides the file for one run.
const SETTINGS = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT.dir, 'desktop', 'settings.json'), 'utf8')) || {}; } catch (e) { return {}; } })();
const UI_SCALE = String(arg('ui-scale') || SETTINGS.uiScale || '1.2');
if (UI_SCALE !== 'system' && +UI_SCALE > 0) app.commandLine.appendSwitch('force-device-scale-factor', String(+UI_SCALE));
const ICON = path.join(__dirname, 'icon.png');

/* ---------------- kept between runs: window place, last save folder, whether the hand-over was offered ---------------- */
const STATE_FILE = () => path.join(app.getPath('userData'), 'desktop-state.json');
let state = {};
const loadState = () => { try { state = JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8')) || {}; } catch (e) { state = {}; } };
const saveState = () => { try { fs.writeFileSync(STATE_FILE(), JSON.stringify(state)); } catch (e) { /* read-only profile */ } };

/* ---------------- the watcher: live reload and the brush-lock disk mirror, as Typegen.bat starts it ---------------- */
function startWatcher() {
  if (!ROOT.live || has('no-watcher') || process.platform !== 'win32') return;
  const script = path.join(ROOT.dir, 'autoupdate.py');
  if (!fs.existsSync(script)) return;
  cp.execFile('where', ['pythonw'], { windowsHide: true }, (err, out) => {
    const exe = !err && String(out).split(/\r?\n/).map(s => s.trim()).find(Boolean);
    if (!exe) return;                                    // no Python: the app still runs, it just does not auto update
    try { cp.spawn(exe, [script], { cwd: ROOT.dir, detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) { /* same */ }
  });
}

/* ---------------- the window ---------------- */
let win = null;
function createWindow() {
  const b = state.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1440, height: b.height || 900, x: b.x, y: b.y,
    minWidth: 720, minHeight: 480,
    title: 'Typegen', icon: ICON, backgroundColor: '#1e1e1e', show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: false,             // the preload replaces window.prompt for the app; only local files are ever loaded
      nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  if (state.maximized !== false) win.maximize();          // the first time too: it starts filling the screen
  win.once('ready-to-show', () => win.show());

  const keep = () => { if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) state.bounds = win.getBounds(); state.maximized = win.isMaximized(); };
  win.on('resize', keep); win.on('move', keep);
  // Closing waits for the page to have kept the last change and the pictures on their way into its store (typegenSettle, app-essentials.js):
  // a page that goes while it writes a big project lost what was done last. Never for long, and not for a page that answers no more
  let settled = false;
  win.on('close', e => {
    keep(); saveState();
    if (settled || win.webContents.isCrashed()) return;
    e.preventDefault();
    settle().then(() => { settled = true; if (win) win.close(); });
  });
  win.on('closed', () => { win = null; });
  win.on('page-title-updated', e => e.preventDefault());   // the title stays "Typegen"

  // only local pages in this window; a web link opens in the browser
  const local = url => /^file:/i.test(url);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!local(url)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });

  // keys a browser window has and the app does not use: F5 reload, F11 full screen, F12 developer tools
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.alt || input.meta) return;
    if (input.key === 'F12' || (input.control && input.shift && input.key.toUpperCase() === 'I')) { win.webContents.toggleDevTools(); e.preventDefault(); }
    else if (input.key === 'F5' && !input.shift) { e.preventDefault(); settle().then(() => { if (win) win.webContents.reload(); }); }
    else if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  return win;
}
const settle = () => Promise.race([
  win.webContents.executeJavaScript('window.typegenSettle ? window.typegenSettle() : 0').catch(() => 0),
  new Promise(done => setTimeout(done, 5000)),
]);
const loadApp = () => win && win.loadFile(path.join(ROOT.dir, 'index.html'));

/* ---------------- saving: every download the app starts (project, .otf, PNG) asks where, in a native dialog ---------------- */
const FILTERS = {
  json: { name: 'Typegen project', extensions: ['json'] }, typegen: { name: 'Typegen project', extensions: ['typegen'] }, png: { name: 'PNG picture', extensions: ['png'] },
  otf: { name: 'OpenType font', extensions: ['otf'] }, svg: { name: 'SVG picture', extensions: ['svg'] },
};
function watchDownloads() {
  session.defaultSession.on('will-download', (e, item) => {
    const name = item.getFilename(), ext = path.extname(name).slice(1).toLowerCase();
    // the page hears how it ended (completed / cancelled / interrupted), so it says "saved" only for a file on the disk
    const page = e.sender && !e.sender.isDestroyed() ? e.sender : (win && win.webContents);
    item.once('done', (ev, how) => { try { if (page && !page.isDestroyed()) page.send('typegen-download-done', name, how); } catch (err) { /* window gone */ } });
    const test = arg('save-to');                          // (checks only) save without asking, into this folder
    if (test) { item.setSavePath(path.join(test, name)); return; }
    let dir = state.saveDir;
    if (!dir || !fs.existsSync(dir)) dir = ROOT.live && fs.existsSync(path.join(ROOT.dir, 'projects')) && (ext === 'json' || ext === 'typegen') ? path.join(ROOT.dir, 'projects') : app.getPath('documents');
    item.setSaveDialogOptions({ title: 'Save', defaultPath: path.join(dir, name), filters: FILTERS[ext] ? [FILTERS[ext], { name: 'All files', extensions: ['*'] }] : [] });
    item.once('done', (ev, how) => { if (how === 'completed') { state.saveDir = path.dirname(item.getSavePath()); saveState(); } });
  });
}

/* ---------------- prompt(): Electron has none, so a small window asks and the app waits for it ---------------- */
ipcMain.on('typegen-prompt', (e, message, value) => {
  const parent = BrowserWindow.fromWebContents(e.sender);
  let answer = null, done = false;
  const finish = () => { if (!done) { done = true; e.returnValue = answer; } };
  const auto = arg('prompt-answer');                      // (checks only) answer without a window
  if (auto != null) { answer = auto; return finish(); }
  const p = new BrowserWindow({
    parent, modal: true, width: 360, height: 122, useContentSize: true, resizable: false, minimizable: false, maximizable: false,
    title: 'Typegen', icon: ICON, backgroundColor: '#2c2c2c', show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'prompt-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  p.setMenu(null);
  const onAnswer = (ev, v) => { if (ev.sender === p.webContents) { answer = v == null ? null : String(v); p.close(); } };
  ipcMain.on('typegen-prompt-answer', onAnswer);
  p.on('closed', () => { ipcMain.removeListener('typegen-prompt-answer', onAnswer); finish(); });
  p.once('ready-to-show', () => p.show());
  p.loadFile(path.join(__dirname, 'prompt.html'), { hash: encodeURIComponent(JSON.stringify({ message: String(message == null ? '' : message), value: String(value == null ? '' : value) })) });
});

/* ---------------- the textures beside a dropped 3D model (nearby.js) ---------------- */
ipcMain.handle('typegen-nearby-list', (e, model) => nearby.list(model));
ipcMain.handle('typegen-nearby-read', (e, p) => nearby.read(p));

/* ---------------- hand-over from the browser ----------------
   The browser keeps the font, layers, layouts, previews, pictures and lock snapshots in its own storage, which this
   program cannot read. migrate.html does it in two halves: opened in the browser it reads everything named typegen* and
   posts it here; opened in this window it asks for it back and writes it into this program's storage. Nothing in the
   browser is changed. The server listens on 127.0.0.1 only, on a free port, behind a one-time token in the path. */
const BROWSERS = [
  ['ProgramFiles(x86)', 'Microsoft\\Edge\\Application\\msedge.exe'], ['ProgramFiles', 'Microsoft\\Edge\\Application\\msedge.exe'],
  ['ProgramFiles', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'], ['LocalAppData', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  ['ProgramFiles', 'Google\\Chrome\\Application\\chrome.exe'], ['ProgramFiles(x86)', 'Google\\Chrome\\Application\\chrome.exe'],
];
const findBrowser = () => {                               // the same order as Typegen.bat, so it is the browser Typegen was used in
  const given = arg('browser');
  if (given && fs.existsSync(given)) return given;
  for (const [env, rel] of BROWSERS) { const p = process.env[env] && path.join(process.env[env], rel); if (p && fs.existsSync(p)) return p; }
  return null;
};
const fileUrl = p => 'file:///' + p.replace(/\\/g, '/').split('/').map((s, i) => i === 0 ? s : encodeURIComponent(s)).join('/');

function handOver() {
  return new Promise(resolve => {
    const browser = findBrowser();
    if (!browser) { dialog.showMessageBoxSync(win, { type: 'info', message: 'No browser found', detail: 'Edge, Brave or Chrome is needed to bring your work over. Typegen starts empty.' }); return resolve(false); }
    const token = crypto.randomBytes(16).toString('hex');
    const dir = path.join(app.getPath('userData'), 'hand-over');
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const page = path.join(dir, 'migrate.html');          // a real file: the browser cannot open one inside the program's archive
    fs.writeFileSync(page, fs.readFileSync(path.join(__dirname, 'migrate.html')));
    let items = 0, blobs = 0, exported = false, settled = false;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true', 'Cache-Control': 'no-store' };
    const srv = http.createServer((req, res) => {
      const send = (code, body, type) => { res.writeHead(code, { ...cors, 'Content-Type': type || 'application/json' }); res.end(body == null ? '' : body); };
      if (req.method === 'OPTIONS') return send(204);
      const m = /^\/([0-9a-f]{32})\/(\w+)(?:\/(\d+))?$/.exec((req.url || '').split('?')[0]);
      if (!m || m[1] !== token) return send(403, '{"ok":false}');
      const what = m[2], n = m[3] == null ? null : +m[3];
      const toFile = (file, then) => { const out = fs.createWriteStream(file); req.pipe(out); out.on('finish', then); out.on('error', () => send(500, '{"ok":false}')); };
      const fromFile = (file, type) => fs.existsSync(file) ? fs.createReadStream(file).pipe((res.writeHead(200, { ...cors, 'Content-Type': type }), res)) : send(404, '{"ok":false}');
      if (req.method === 'POST' && what === 'item') { const i = items++; return toFile(path.join(dir, 'item-' + i + '.json'), () => send(200, JSON.stringify({ ok: true, n: i }))); }
      if (req.method === 'POST' && what === 'blob') { const i = blobs++; return toFile(path.join(dir, 'blob-' + i + '.bin'), () => send(200, JSON.stringify({ ok: true, n: i }))); }
      if (req.method === 'POST' && what === 'exported') { exported = true; return send(200, '{"ok":true}'); }
      if (req.method === 'GET' && what === 'status') return send(200, JSON.stringify({ exported, items, blobs }));
      if (req.method === 'GET' && what === 'item' && n != null) return fromFile(path.join(dir, 'item-' + n + '.json'), 'application/json');
      if (req.method === 'GET' && what === 'blob' && n != null) return fromFile(path.join(dir, 'blob-' + n + '.bin'), 'application/octet-stream');
      if (req.method === 'POST' && (what === 'imported' || what === 'skip')) { send(200, '{"ok":true}'); return finish(what === 'imported'); }
      send(404, '{"ok":false}');
    });
    const finish = ok => {
      if (settled) return; settled = true;
      srv.close(); fs.rmSync(dir, { recursive: true, force: true });
      resolve(ok);
    };
    srv.listen(0, '127.0.0.1', () => {
      const hash = side => side + ',' + srv.address().port + ',' + token;
      win.loadFile(path.join(__dirname, 'migrate.html'), { hash: hash('import') });
      try { cp.spawn(browser, [fileUrl(page) + '#' + hash('export')], { detached: true, stdio: 'ignore' }).unref(); } catch (e) { /* the page in the window offers to skip */ }
    });
    win.once('closed', () => finish(false));
  });
}

async function firstRun() {
  if (has('no-import')) return;
  if (!has('import-browser')) {
    if (state.importOffered) return;
    const pick = dialog.showMessageBoxSync(win, {
      type: 'question', title: 'Typegen', message: 'Bring your work over from the browser?',
      detail: 'Until now Typegen kept your font, layers, layouts, pictures and brush locks inside the browser. One browser tab opens and hands them to this program. Nothing in the browser is changed.',
      buttons: ['Bring it over', 'Start empty'], defaultId: 0, cancelId: 1, noLink: true,
    });
    state.importOffered = true; saveState();
    if (pick !== 0) return;
  }
  const ok = await handOver();
  state.imported = ok ? Date.now() : state.imported; saveState();
}

/* ---------------- start ---------------- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);                        // the app has its own menu bar, and its keys must reach it
    loadState();
    watchDownloads();
    startWatcher();
    createWindow();
    await firstRun();
    if (win) loadApp();
  });
  app.on('window-all-closed', () => app.quit());
}
