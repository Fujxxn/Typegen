// Padlock UI checks (Task 13): node _test/regress/ui.js [scene[,scene]] [--shots]
// Loads index.html?regress&ui=<scene> in headless Edge (fresh profile), prints the DOM facts the rig writes to #regress-out, and with
// --shots also saves a screenshot of each scene to _test/regress/ui-shots/<scene>.png.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const root = path.resolve(__dirname, '..', '..'), BROWSER = require('../tools/browser.js'), { EDGE, ROOT_ARGS } = BROWSER;
const args = process.argv.slice(2), shots = args.includes('--shots'), pick = args.find(a => !a.startsWith('--'));
if (shots) fs.mkdirSync(path.join(__dirname, 'ui-shots'), { recursive: true });      // (not versioned: missing in a fresh clone)
const SCENES = [

  ['threemodes', ''], ['fun-text', ''], ['fun-start', ''], ['fun-packs', ''], ['fun-3d', ''], ['fun-tape', ''], ['fun-rack', ''], ['fun-album', ''], ['cartridges', ''], ['skins', ''], ['drive', ''], ['deck', ''], ['touches', ''], ['fun-colours', ''], ['layersui', ''], ['panels', ''], ['panelwork', ''], ['prefs', ''], ['nopadlocks', ''], ['toast', ''], ['toggle', ''], ['menubar', ''], ['modes', ''], ['gallery', ''], ['kinds', ''], ['bigproject', ''], ['maskload', ''], ['psd', ''], ['blend', ''], ['smart', ''], ['vector', ''], ['shapebuild', ''], ['mtfree', ''], ['essentials', ''], ['scaledesign', ''], ['undokeep', ''], ['multisel', ''], ['export-edge', ''], ['export-move', ''], ['export-later', ''], ['export-later-pdf', ''], ['groups', ''], ['layermask', ''], ['adjust', ''], ['layerops', ''], ['cues', ''], ['cues-tools', ''], ['pixsel', ''], ['pixsel-object', ''], ['modeldl', ''], ['savesafety', ''], ['toolgroups', ''], ['cursors', ''], ['raster', ''], ['bucket', ''], ['gradtool', ''], ['stroketf', ''], ['procmods', ''],['a11y', ''], ['layer-ink', ''], ['textbox', ''], ['rtl', ''], ['typeholo', ''], ['switchskin', ''], ['textspace', ''], ['heavyfont', ''], ['transform', ''], ['artboard', ''], ['boardfocus', ''], ['boardcolor', ''], ['boardcopy', ''], ['altdupe', ''], ['printmarks', ''], ['boardprint', ''], ['boardpdf', ''], ['color', ''], ['vectext', ''], ['import-vector', ''], ['paste-vector', ''], ['pickstack', ''], ['distort', ''], ['tfmodes', ''], ['tfhint', ''], ['tflabel', ''], ['tftext', ''], ['textpart', ''], ['tftextsize', ''], ['reach', ''], ['design', ''], ['layers', ''], ['looks', ''], ['growth', ''], ['growth-ui', ''], ['growth-bake', ''], ['growth-letter', ''], ['growth-look', ''], ['growth-look-gel', ''], ['liquid', ''], ['liquid-text', ''], ['real-mat', ''],['windows', ''], ['windows-robust', ''], ['overflow', ''], ['text', ''], ['icons-font', ''], ['icons-lettering', ''], ['import', ''], ['import-yes', ''], ['import-no', ''], ['import-fail', ''], ['depth', ''], ['depth-fail', ''], ['ios', ''], ['ios-depth', ''], ['mask', ''], ['cutout', ''], ['cutout-fail', ''], ['select', ''], ['relight', ''], ['surface', ''], ['surface-curved', ''], ['plane', ''], ['behind', ''], ['fxdepth', ''], ['fxdepth-fail', ''], ['depthmodel', ''], ['depthmod', ''], ['depthmod-solid', ''], ['erase', ''], ['retouch', ''], ['fxold', ''], ['fxdraw', ''], ['fxgpu', ''], ['fxwin', ''], ['fxkeys', ''], ['fxtype', ''], ['fxsvg', ''], ['fxreview', ''], ['stack', ''], ['console', ''], ['strokezoom', ''], ['brushsizes', ''], ['stack-thumbs', ''], ['volume', ''], ['volume-type', ''], ['volume-row', ''], ['array-select', ''], ['volume-gizmo', ''], ['volume-old', ''], ['volume-pieces', ''], ['mods3d', ''], ['brushshape', ''], ['pieces-review', ''], ['pieces-minors', ''], ['volrender', ''], ['volrender-undo', ''], ['volrender-type', ''], ['render-split', ''], ['array-transform', ''], ['snap', ''], ['openitems', ''], ['strokes', ''], ['stroke-ids', ''], ['strokegroups', ''], ['layermods', ''], ['asciimarks', ''], ['blendermods', ''], ['rendered-world', ''], ['rendered', ''], ['rendered-context-lost', ''], ['rendered-old-project', ''], ['rendered-reflect', ''], ['rendered-glow', ''], ['rendered-film', ''], ['rendered-settle', ''], ['rendered-export-huge', ''], ['rendered-props', ''], ['vortex', ''], ['review-render', ''], ['review-volume', ''], ['review-vortex', ''], ['chromestudio', ''], ['frame3d', ''], ['fbx', ''], ['modelmats', ''], ['frame3d-tools', ''], ['frame3d-mesh', ''], ['frame3d-match', ''], ['frame3d-mouse', ''], ['mode3d', ''], ['endless', ''], ['shapes', ''], ['wild', ''], ['wildbrush', ''], ['tatreez', ''], ['tatreez-build', ''], ['tatreez-text', ''], ['tatreez-tf', ''], ['tatreez-chart', ''], ['tatreez-stitched', ''], ['ribwork', ''], ['wildref', ''], ['wildref-spines', ''], ['wildref-mouse', ''], ['geonodes', ''],
  ['corners', ''], ['canvasfeel', ''], ['menus', ''], ['pvworker', ''], ['filesafe', ''], ['fractal-glass', ''], ['grain', ''], ['designways', ''], ['fontwork', ''], ['polish3d', ''], ['find', ''], ['handling', ''], ['deepways', ''], ['wholejobs', ''], ['lastwork', ''], ['soakfinds', ''], ['posterwork', ''], ['effectfinds', ''], ['outlines', ''], ['firstuse', ''], ['freshjobs', ''],
];
// the picture-model scenes (vision.js): which stub each one runs with (never a download)
const VISION_STUB = { mask: 'stub', bigproject: 'stub', 'pixsel-object': 'stub', cutout: 'stub', 'cutout-fail': 'fail', select: 'stub', relight: 'stub-sphere', surface: 'stub-plane-blob', 'surface-curved': 'stub-sphere', plane: 'stub-plane-blob', behind: 'stub-plane-blob', fxdepth: 'stub-plane-blob', 'fxdepth-fail': 'fail', depthmodel: 'stub-sphere', depthmod: 'stub-sphere', erase: 'stub', retouch: 'stub' };
// scenes with real file and worker work run on a real clock (tools/live.js)
const LIVE = new Set(['menus', 'touches', 'cartridges', 'canvasfeel', 'savesafety', 'essentials', 'pvworker', 'export-later', 'export-later-pdf', 'heavyfont', 'psd', 'smart', 'tatreez-stitched', 'undokeep']);      // (tatreez-stitched: its paint is timed)
const live = (scene, shot) => cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'live.js'), 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&ui=' + scene, '90', ...(shot ? [shot] : [])], { encoding: 'utf8', timeout: 150000 });
const run = (scene, unlock, extra) => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'tgui-'));
  const url = 'file:///' + path.join(root, 'index.html').split(path.sep).join('/') + '?regress&ui=' + scene + (scene === 'stack-thumbs' ? '&thumbs=on' : '') + (scene.startsWith('depth') ? '&depth=' + (scene === 'depth-fail' ? 'fail' : 'stub') : '') + (VISION_STUB[scene] ? '&vision=' + VISION_STUB[scene] : '') + (unlock ? '&unlock=' + encodeURIComponent(unlock) : '') + (scene === 'fxgpu' ? '&fxgpu=on' : '') + (scene === 'blend' ? '&blendgpu=on' : '');
  const r = cp.spawnSync(EDGE, ['--headless=new', ...ROOT_ARGS, '--edge-skip-compat-layer-relaunch', '--disable-gpu', '--allow-file-access-from-files', '--no-first-run', '--user-data-dir=' + prof, ...BROWSER.ui(scene), '--virtual-time-budget=' + (scene === 'ios-depth' ? 600000 : 60000), ...((scene === 'fxgpu' || scene === 'blend' || scene.startsWith('volume') || scene === 'stack-thumbs' || scene === 'array-select' || scene === 'layermods' || scene === 'asciimarks' || scene === 'blendermods' || scene.startsWith('frame3d') || scene.startsWith('rendered') || scene.startsWith('volrender') || scene === 'render-split' || scene === 'mods3d' || scene === 'brushshape' || scene === 'pieces-review' || scene === 'pieces-minors' || scene === 'vortex' || scene.startsWith('review-') || scene === 'chromestudio' || scene === 'fbx' || scene === 'modelmats' || scene.startsWith('depthmod')) ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), ...extra, url], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 120000 });
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* edge may still hold it */ }
  return r;
};
// the picture baseline (scene gallery): every tile's hash against gallery-baseline.json. --write: kept as the new baseline
const galleryCheck = text => {
  const file = path.join(__dirname, process.platform === 'win32' ? 'gallery-baseline.json' : 'gallery-baseline-linux.json');      // (text is drawn with the fonts and the smoothing of each system)
  let t = null; try { t = JSON.parse(text).tiles; } catch (e) { /* the scene failed: its ERROR is printed above */ }
  if (!t) { process.exitCode = 1; return; }
  if (args.includes('--write')) { fs.writeFileSync(file, JSON.stringify(t, null, 1) + '\n'); console.log('   gallery: baseline written, ' + Object.keys(t).length + ' tiles'); return; }
  const was = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!was) { console.log('ERROR gallery: no baseline (node _test/regress/ui.js gallery --write)'); process.exitCode = 1; return; }
  const diff = [...new Set([...Object.keys(was), ...Object.keys(t)])].filter(k => was[k] !== t[k]);
  console.log(diff.length ? 'ERROR gallery: ' + diff.length + ' tiles differ: ' + diff.join(', ') : '   gallery: ' + Object.keys(t).length + ' tiles, all as the baseline');
  if (diff.length) process.exitCode = 1;
};
// the stitch chart (scene tatreez-chart): the PDF and PNG it made written to passes/tatreez/, the PDF read back with PyMuPDF
// (pages, the page labels, every thread of the key with its count), page 1 drawn to a PNG. → the scene's text without the files
const chartFiles = text => {
  let r = null; try { r = JSON.parse(text); } catch (e) { return text; }
  if (!r || !r.pdf) { process.exitCode = 1; return text; }
  const dir = path.join(root, 'passes', 'tatreez'); fs.mkdirSync(dir, { recursive: true });
  const pdf = path.join(dir, 'chart-sample.pdf'), png = path.join(dir, 'chart-sample.png'), page1 = path.join(dir, 'chart-sample-page1.png');
  fs.writeFileSync(pdf, Buffer.from(r.pdf, 'base64')); fs.writeFileSync(png, Buffer.from(r.png, 'base64'));
  delete r.pdf; delete r.png;
  const py = `import sys, json, pymupdf
d = pymupdf.open(sys.argv[1]); t = [p.get_text() for p in d]
d[0].get_pixmap(dpi=110).save(sys.argv[2])
print(json.dumps({'pages': len(d), 'labels': [next((l for l in x.splitlines() if l.startswith('Page ')), '') for x in t], 'key': ' '.join(t[int(sys.argv[3]):])}))`;
  const q = cp.spawnSync('python', ['-c', py, pdf, page1, String(r.gridPages)], { encoding: 'utf8' });
  let k = null; try { k = JSON.parse(q.stdout); } catch (e) { r.pymupdf = 'not read: ' + (q.stderr || q.error || '').toString().slice(0, 200); return JSON.stringify(r); }
  const bad = [];
  if (k.pages !== r.pages) bad.push(`PyMuPDF reads ${k.pages} pages, the chart has ${r.pages}`);
  k.labels.forEach((l, i) => { if (!l.startsWith(`Page ${i + 1} of ${r.pages} (`)) bad.push('page ' + (i + 1) + ' label: ' + l); });
  for (const t of r.threads) if (!k.key.includes(t.label) || !k.key.includes(t.stitches.toLocaleString('en'))) bad.push('the key lacks ' + t.label + ' ' + t.stitches);
  r.pymupdf = bad.length ? 'ERROR ' + bad.join('; ') : `${k.pages} pages, labels and key read back`;
  r.files = [pdf, png, page1];
  if (bad.length) process.exitCode = 1;
  return JSON.stringify(r);
};
// a scene that printed nothing, threw or says it is not ok: exit 1 (as check.js reads it)
const failed = text => { if (/^NO OUTPUT|^ERROR |"ok":false|"error"/m.test(text)) process.exitCode = 1; };
for (const [scene, unlock] of SCENES) {
  if (pick && !pick.split(',').includes(scene)) continue;
  const tag = scene + (unlock ? '-unlock-' + unlock.split('|')[1] : '');
  if (LIVE.has(scene)) { const file = shots ? path.join(__dirname, 'ui-shots', tag + '.png') : '', r = live(scene, file); const out = (r.stdout || '').trim() || 'NO OUTPUT ' + (r.stderr || '').slice(0, 300); failed(out); console.log('== ' + tag + '\n' + out); continue; }
  const r = run(scene, unlock, ['--dump-dom']);
  const m = (r.stdout || '').match(/<pre id="regress-out"[^>]*>([\s\S]*?)<\/pre>/);
  if (!m) console.log('status', r.status, r.error && r.error.message, (r.stdout||'').length, (r.stderr||'').slice(0,200));
  const text = m ? m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : 'NO OUTPUT ' + (r.stderr || '').slice(0, 300);
  failed(text);
  const shown = scene === 'tatreez-chart' ? chartFiles(text) : text;
  console.log('== ' + tag + '\n' + shown);
  if (scene === 'gallery') galleryCheck(text);
  if (shots) {
    const file = path.join(__dirname, 'ui-shots', tag + '.png');
    run(scene, unlock, ['--screenshot=' + file, '--window-size=1280,800']);
    console.log('   shot: ' + (fs.existsSync(file) ? file : 'MISSING'));
  }
}
