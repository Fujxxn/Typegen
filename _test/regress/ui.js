// Padlock UI checks (Task 13): node _test/regress/ui.js [scene[,scene]] [--shots]
// Loads index.html?regress&ui=<scene> in headless Edge (fresh profile), prints the DOM facts the rig writes to #regress-out, and with
// --shots also saves a screenshot of each scene to _test/regress/ui-shots/<scene>.png.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const root = path.resolve(__dirname, '..', '..'), EDGE = process.env.EDGE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const args = process.argv.slice(2), shots = args.includes('--shots'), pick = args.find(a => !a.startsWith('--'));
const SCENES = [

  ['prefs', ''], ['nopadlocks', ''], ['toast', ''], ['toggle', ''], ['menubar', ''], ['modes', ''], ['gallery', ''], ['kinds', ''], ['bigproject', ''], ['psd', ''], ['blend', ''], ['smart', ''], ['vector', ''], ['shapebuild', ''], ['mtfree', ''], ['essentials', ''], ['scaledesign', ''], ['undokeep', ''], ['multisel', ''], ['groups', ''], ['layermask', ''], ['adjust', ''], ['layerops', ''], ['cues', ''], ['cues-tools', ''], ['pixsel', ''], ['pixsel-object', ''], ['modeldl', ''], ['savesafety', ''], ['toolgroups', ''], ['cursors', ''], ['raster', ''], ['bucket', ''], ['gradtool', ''], ['stroketf', ''], ['procmods', ''],['a11y', ''], ['layer-ink', ''], ['textbox', ''], ['typeholo', ''], ['switchskin', ''], ['textspace', ''], ['heavyfont', ''], ['transform', ''], ['artboard', ''], ['boardfocus', ''], ['boardcolor', ''], ['boardcopy', ''], ['altdupe', ''], ['printmarks', ''], ['boardprint', ''], ['boardpdf', ''], ['color', ''], ['vectext', ''], ['import-vector', ''], ['paste-vector', ''], ['pickstack', ''], ['distort', ''], ['tfmodes', ''], ['tfhint', ''], ['tflabel', ''], ['tftext', ''], ['textpart', ''], ['tftextsize', ''], ['reach', ''], ['design', ''], ['layers', ''], ['looks', ''], ['growth', ''], ['growth-ui', ''], ['growth-bake', ''], ['growth-letter', ''], ['growth-look', ''], ['growth-look-gel', ''], ['liquid', ''], ['liquid-text', ''], ['real-mat', ''],['windows', ''], ['windows-robust', ''], ['overflow', ''], ['text', ''], ['icons-font', ''], ['icons-lettering', ''], ['import', ''], ['import-yes', ''], ['import-no', ''], ['import-fail', ''], ['depth', ''], ['depth-fail', ''], ['ios', ''], ['ios-depth', ''], ['mask', ''], ['cutout', ''], ['cutout-fail', ''], ['select', ''], ['relight', ''], ['surface', ''], ['surface-curved', ''], ['plane', ''], ['behind', ''], ['fxdepth', ''], ['fxdepth-fail', ''], ['depthmodel', ''], ['depthmod', ''], ['depthmod-solid', ''], ['erase', ''], ['retouch', ''], ['fxold', ''], ['fxdraw', ''], ['fxgpu', ''], ['fxwin', ''], ['fxkeys', ''], ['fxtype', ''], ['fxsvg', ''], ['fxreview', ''], ['stack', ''], ['console', ''], ['strokezoom', ''], ['brushsizes', ''], ['stack-thumbs', ''], ['volume', ''], ['volume-type', ''], ['volume-row', ''], ['array-select', ''], ['volume-gizmo', ''], ['volume-old', ''], ['volume-pieces', ''], ['mods3d', ''], ['brushshape', ''], ['pieces-review', ''], ['pieces-minors', ''], ['volrender', ''], ['volrender-undo', ''], ['volrender-type', ''], ['render-split', ''], ['array-transform', ''], ['snap', ''], ['strokes', ''], ['stroke-ids', ''], ['strokegroups', ''], ['layermods', ''], ['asciimarks', ''], ['blendermods', ''], ['rendered-world', ''], ['rendered', ''], ['rendered-context-lost', ''], ['rendered-old-project', ''], ['rendered-reflect', ''], ['rendered-glow', ''], ['rendered-film', ''], ['rendered-settle', ''], ['rendered-export-huge', ''], ['rendered-props', ''], ['vortex', ''], ['review-render', ''], ['review-volume', ''], ['review-vortex', ''], ['chromestudio', ''], ['frame3d', ''], ['fbx', ''], ['modelmats', ''], ['frame3d-tools', ''], ['frame3d-mesh', ''], ['frame3d-match', ''], ['frame3d-mouse', ''], ['mode3d', ''], ['endless', ''], ['shapes', ''], ['wild', ''], ['wildbrush', ''], ['tatreez', ''], ['tatreez-build', ''], ['tatreez-text', ''], ['tatreez-tf', ''], ['ribwork', ''], ['wildref', ''], ['wildref-spines', ''], ['wildref-mouse', ''], ['geonodes', ''],
];
SCENES.push(['fractal-glass', ''], ['grain', '']);
// the picture-model scenes (vision.js): which stub each one runs with (never a download)
const VISION_STUB = { mask: 'stub', bigproject: 'stub', 'pixsel-object': 'stub', cutout: 'stub', 'cutout-fail': 'fail', select: 'stub', relight: 'stub-sphere', surface: 'stub-plane-blob', 'surface-curved': 'stub-sphere', plane: 'stub-plane-blob', behind: 'stub-plane-blob', fxdepth: 'stub-plane-blob', 'fxdepth-fail': 'fail', depthmodel: 'stub-sphere', depthmod: 'stub-sphere', erase: 'stub', retouch: 'stub' };
// scenes with real file and worker work run on a real clock (tools/live.js)
const LIVE = new Set(['heavyfont', 'psd', 'smart']);
const live = (scene, shot) => cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'live.js'), 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&ui=' + scene, '90', ...(shot ? [shot] : [])], { encoding: 'utf8', timeout: 150000 });
const run = (scene, unlock, extra) => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgui-'));
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&ui=' + scene + (scene === 'stack-thumbs' ? '&thumbs=on' : '') + (scene.startsWith('depth') ? '&depth=' + (scene === 'depth-fail' ? 'fail' : 'stub') : '') + (VISION_STUB[scene] ? '&vision=' + VISION_STUB[scene] : '') + (unlock ? '&unlock=' + encodeURIComponent(unlock) : '') + (scene === 'fxgpu' ? '&fxgpu=on' : '') + (scene === 'blend' ? '&blendgpu=on' : '');
  const r = cp.spawnSync(EDGE, ['--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--user-data-dir=' + prof, '--virtual-time-budget=' + (scene === 'ios-depth' ? 600000 : 60000), ...((scene === 'fxgpu' || scene === 'blend' || scene.startsWith('volume') || scene === 'stack-thumbs' || scene === 'array-select' || scene === 'layermods' || scene === 'asciimarks' || scene === 'blendermods' || scene.startsWith('frame3d') || scene.startsWith('rendered') || scene.startsWith('volrender') || scene === 'render-split' || scene === 'mods3d' || scene === 'brushshape' || scene === 'pieces-review' || scene === 'pieces-minors' || scene === 'vortex' || scene.startsWith('review-') || scene === 'chromestudio' || scene === 'fbx' || scene === 'modelmats' || scene.startsWith('depthmod')) ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), ...extra, url], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120000 });
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* edge may still hold it */ }
  return r;
};
// the picture baseline (scene gallery): every tile's hash against gallery-baseline.json. --write: kept as the new baseline
const galleryCheck = text => {
  const file = path.join(__dirname, 'gallery-baseline.json');
  let t = null; try { t = JSON.parse(text).tiles; } catch (e) { /* the scene failed: its ERROR is printed above */ }
  if (!t) { process.exitCode = 1; return; }
  if (args.includes('--write')) { fs.writeFileSync(file, JSON.stringify(t, null, 1) + '\n'); console.log('   gallery: baseline written, ' + Object.keys(t).length + ' tiles'); return; }
  const was = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!was) { console.log('ERROR gallery: no baseline (node _test/regress/ui.js gallery --write)'); process.exitCode = 1; return; }
  const diff = [...new Set([...Object.keys(was), ...Object.keys(t)])].filter(k => was[k] !== t[k]);
  console.log(diff.length ? 'ERROR gallery: ' + diff.length + ' tiles differ: ' + diff.join(', ') : '   gallery: ' + Object.keys(t).length + ' tiles, all as the baseline');
  if (diff.length) process.exitCode = 1;
};
for (const [scene, unlock] of SCENES) {
  if (pick && !pick.split(',').includes(scene)) continue;
  const tag = scene + (unlock ? '-unlock-' + unlock.split('|')[1] : '');
  if (LIVE.has(scene)) { const file = shots ? path.join(__dirname, 'ui-shots', tag + '.png') : '', r = live(scene, file); console.log('== ' + tag + '\n' + ((r.stdout || '').trim() || 'NO OUTPUT ' + (r.stderr || '').slice(0, 300))); continue; }
  const r = run(scene, unlock, ['--dump-dom']);
  const m = (r.stdout || '').match(/<pre id="regress-out"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m) console.log('status', r.status, r.error && r.error.message, (r.stdout||'').length, (r.stderr||'').slice(0,200));
  const text = m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : 'NO OUTPUT ' + (r.stderr || '').slice(0, 300);
  console.log('== ' + tag + '\n' + text);
  if (scene === 'gallery') galleryCheck(text);
  if (shots) {
    const file = path.join(__dirname, 'ui-shots', tag + '.png');
    run(scene, unlock, ['--screenshot=' + file, '--window-size=1280,800']);
    console.log('   shot: ' + (fs.existsSync(file) ? file : 'MISSING'));
  }
}
