#!/usr/bin/env node
/* Code map generator. Writes docs/map/ so a reader can find code without opening 9k-line files.
     docs/map/README.md       every app file: size, role, load order, its sections with line ranges
     docs/map/<file>.md       per file: every top-level function / table, its line, and the comment above it
     docs/map/registries.md   brush nodes, preset brushes, sigil styles, menu items, TGBrush exports
   Run:  node _test/tools/map.js           (rewrite docs/map/)
         node _test/tools/map.js --check   (exit 1 if docs/map/ is out of date)
   The git pre-commit hook (.githooks/pre-commit) runs it, so the map matches every commit.
   No dependencies; reads only the root *.js files that index.html loads. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'docs', 'map');
const GENERATED = new Set(['outline-seeds.js', 'rib-seeds.js', 'sigil-seeds.js', 'snap-brain-data.js']);
const CLIP = 130;

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const splitLines = src => { const l = src.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

// Places where a big file has no section marker but a reader needs one. brushes.js bytes are part of the
// brush-lock hash, so instead of adding a marker there, the map adds it: [symbol it starts at, title, level (1 = section,
// 2 = sub-section; default 1)]. Big functions also get their inner helpers listed (see INNER_MIN).
const LANDMARKS = {
  'brushes.js': [
    ['RSEEDS', 'rib sweep: seeds and band style (bandMass, bandPlan, bandLay)', 2],
    ['spineMass', 'rib sweep: spine style', 2],
    ['polySd', 'rib sweep: claws, then ribInk (the whole Ribcage drawing)', 2],
    ['ironNear', 'iron: strokes snapped to bars, waves, circles, boxes', 2],
    ['ironFinish', 'iron: finishing a stroke, splines, several pieces at once (ironMulti)', 2],
    ['ironLayout', 'iron: gate layout', 2],
    ['wingLayout', 'wing: layout, geometry, hull, welds, seat, cut fit, pick, snap', 2],
    ['wingThorn', 'wing: the pieces (thorn, cut, lance, panel, hub, link)', 2],
    ['WING_STY', 'wing: styles and soft edges, several pieces at once (wingMulti), fins', 2],
    ['NODE_DEFS', 'node definitions: every node type (NODE_DEFS), then NODE_MENU'],
    ['SIGIL_STYLES', 'Cyber sigil: styles, stroke joins (findJoins, linkStrokes), growth, Bramble / Spire shapes'],
    ['findJoins', 'Cyber sigil: stroke joins (findJoins, linkStrokes)', 2],
    ['GROW', 'Cyber sigil: growth and roles (sigilGrowth, sigilRoles)', 2],
    ['SIGIL_MEASURED', 'Cyber sigil: measured values, seeds, tapers, motifs (Bramble, Spire)', 2],
    ['sigilShape', 'Cyber sigil: sigilShape, the whole Bramble / Spire stroke (one big function: see its inner list)', 2],
    ['MARBLE_SEEDS', 'Marble: seeds, strands, threads, holes', 2],
    ['marbleInk', 'Marble: marbleInk, every Marble stroke of a letter as one web', 2],
    ['SNAP_BRAIN_PARAMS', 'Snap: the brain (features, ends, output)', 2],
    ['snapInk', 'Snap: snapInk, the whole Snap letter (one big function: see its inner list)', 2],
    ['snapEdt', 'Snap: repair and loops', 2],
    ['rimRaster', 'outline: rim raster, noise, hole shapes', 2],
    ['rimContours', 'outline: rimContours, the whole outline drawing (one big function: see its inner list)', 2],
    ['defaultBrushes', 'presets: defaultBrushes, blankBrush, sanitizeBrush', 2],
    ['circuitNode', 'engine plug: node wrappers, ENGINE_API, hit tests, ironPlansOf', 2],
    ['drawGlyph', 'drawGlyph: the entry point that draws one glyph', 2],
    ['SEED_LIBS', 'seed registry (SEED_LIBS) and the engine\'s exports', 2],
  ],
};
const INNER_MIN = 150;       // a top-level function longer than this gets its inner helpers and inner markers listed
const clip = (s, n = CLIP) => (s = s.replace(/\s+/g, ' ').trim()).length > n ? s.slice(0, n - 1) + '…' : s;
const md = s => s.replace(/\|/g, '\\|');

/* ---------- which files, in load order ---------- */
function appFiles() {
  const html = read('index.html');
  const order = [...html.matchAll(/<script src="([^"?]+\.js)/g)].map(m => m[1]).filter(f => !f.includes('/'));
  const all = fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && f !== 'version.js');
  const rest = all.filter(f => !order.includes(f)).sort();
  return { order, files: [...order.filter(f => all.includes(f)), ...rest] };
}

/* ---------- file header: first comment block, first sentence or two ---------- */
function headerOf(src) {
  const at = src.split('\n').slice(0, 5).join('\n').search(/\/\*|\/\//);      // app.js opens with `(() => {` first
  if (at < 0) return '';
  const rest = src.slice(at);
  const m = rest.match(/^\/\*([\s\S]*?)\*\//) || rest.match(/^((?:\s*\/\/.*\n)+)/);
  if (!m) return '';
  const text = m[1].split('\n').map(l => l.replace(/^\s*(\/\/|\*)?\s?/, '').replace(/^=+$/, '').trim()).filter(Boolean);
  // Skip a bare title line ("Typegen brush engine") when a sentence follows.
  return clip(text.slice(0, 3).join(' '), 200);
}

/* ---------- sections: /* ------- title ------- *\/ (major) and /* ----- title ----- *\/ (minor) ---------- */
function sectionsOf(lines, file) {
  const out = [];
  lines.forEach((l, i) => {
    const m = l.match(/^(\s*)\/\*\s*(-{4,})\s*(.*?)\s*(-{4,}\s*)?(\*\/)?\s*$/);
    if (!m || !m[3] || /^-+$/.test(m[3])) return;
    out.push({ line: i + 1, title: m[3].replace(/-+$/, '').trim(), level: m[2].length >= 8 && !m[1] ? 1 : 2 });
  });
  for (const [sym, title, level] of LANDMARKS[file] || []) {
    const i = lines.findIndex(l => new RegExp('^(?:const|let|var|function)\\s+' + sym.replace(/\$/g, '\\$') + '\\b').test(l));
    if (i < 0) continue;
    // a landmark sits on the symbol's comment, not between the comment and the symbol
    let at = i; while (at > 0 && /^\s*\/\//.test(lines[at - 1])) at--;
    out.push({ line: at + 1, title: title + ' *(map landmark)*', level: level || 1 });
  }
  out.sort((a, b) => a.line - b.line);
  // end line: next section of the same or higher level, else end of file
  out.forEach((s, k) => {
    const next = out.slice(k + 1).find(t => t.level <= s.level);
    s.end = next ? next.line - 1 : lines.length;
  });
  return out;
}

/* ---------- comment directly above line i (contiguous // lines, or a one-line /* *\/) ---------- */
function commentAbove(lines, i) {
  const got = [];
  for (let j = i - 1; j >= 0 && got.length < 15; j--) {
    const t = lines[j].trim();
    if (t.startsWith('//')) { got.unshift(t.replace(/^\/\/\s?/, '')); continue; }
    if (/^\/\*.*\*\/$/.test(t) && !/^\/\*\s*-{4,}/.test(t)) { got.unshift(t.replace(/^\/\*+\s?|\s?\*\/$/g, '')); break; }
    break;
  }
  return got.slice(0, 2).join(' ');
}
const trailing = l => { const m = l.match(/\)\s*\{?\s*\/\/\s*(.+)$/) || l.match(/;\s*\/\/\s*(.+)$/); return m ? m[1] : ''; };

/* ---------- top-level symbols ---------- */
function symbolsOf(lines) {
  const fnAt = ind => new RegExp('^' + ind + '(?:async\\s+)?function\\s*\\*?\\s*([A-Za-z_$][\\w$]*)\\s*\\(');
  const count = ind => lines.filter(l => fnAt(ind).test(l)).length;
  const ind = count('') >= count('  ') ? '' : '  ';
  const reFn = fnAt(ind);
  const reArrow = new RegExp('^' + ind + '(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*=>|[A-Za-z_$][\\w$]*\\s*=>)');
  const reTable = new RegExp('^' + ind + '(?:const|let|var)\\s+([A-Z][A-Z0-9_]{2,})\\s*=');
  const reWindow = /^\s*window\.([A-Za-z_$][\w$]*)\s*=/;
  const out = [];
  lines.forEach((l, i) => {
    let m, kind;
    if ((m = l.match(reFn))) kind = 'fn';
    else if ((m = l.match(reArrow))) kind = 'fn';
    else if ((m = l.match(reTable))) kind = 'table';
    else if ((m = l.match(reWindow))) kind = 'global';
    if (!m) return;
    out.push({ name: m[1], line: i + 1, kind, note: clip(commentAbove(lines, i) || trailing(l)) });
  });
  // big functions: list what is inside them (helpers one level in, and `// ----- title -----` markers)
  const inInd = ind + '  ';
  const reInFn = new RegExp('^' + inInd + '(?:(?:async\\s+)?function\\s*\\*?\\s*([A-Za-z_$][\\w$]*)\\s*\\(|(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(?:async\\s*)?(?:function\\b|\\([^)]*\\)\\s*=>|[A-Za-z_$][\\w$]*\\s*=>))');
  const reInMark = new RegExp('^' + inInd + '(?:\\/\\/|\\/\\*)\\s*-{3,}\\s*(.*?)\\s*-{3,}\\s*(?:\\*\\/)?\\s*$');
  out.forEach((s, k) => {
    if (s.kind !== 'fn') return;
    const end = k + 1 < out.length ? out[k + 1].line - 1 : lines.length;
    if (end - s.line < INNER_MIN) return;
    s.span = end - s.line + 1;
    s.inner = [];
    for (let i = s.line; i < end; i++) {
      let m;
      if ((m = lines[i].match(reInMark))) s.inner.push({ mark: true, title: m[1], line: i + 1 });
      else if ((m = lines[i].match(reInFn))) s.inner.push({ name: m[1] || m[2], line: i + 1, note: clip(commentAbove(lines, i) || trailing(lines[i]), 100) });
    }
  });
  return out;
}

/* ---------- registries ---------- */
function blockLines(lines, startRe) {
  const s = lines.findIndex(l => startRe.test(l));
  if (s < 0) return null;
  let depth = 0, e = s;
  for (; e < lines.length; e++) {
    for (const ch of lines[e].replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|\/\/.*$/g, '')) {
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') depth--;
    }
    if (depth <= 0 && e > s) break;
  }
  return { start: s, end: e };
}

function nodeRegistry(lines) {
  const b = blockLines(lines, /^const NODE_DEFS\s*=/);
  if (!b) return [];
  const menu = {};
  const mb = blockLines(lines, /^const NODE_MENU\s*=/);
  if (mb) lines.slice(mb.start, mb.end + 1).join('\n').replace(/\[\s*'([^']+)'\s*,\s*\[([^\]]*)\]/g, (_, cat, ids) => {
    ids.replace(/'([^']+)'/g, (__, id) => { menu[id] = cat; });
  });
  let group = '';
  const out = [];
  for (let i = b.start + 1; i < b.end; i++) {
    const l = lines[i];
    const g = l.match(/^\s{2}\/\*\s*-+\s*(.*?)\s*-+\s*\*\/\s*$/);
    if (g) { group = g[1]; continue; }
    const m = l.match(/^ {2}([A-Za-z_$][\w$]*):\s*\{/);
    if (!m) continue;
    const head = lines.slice(i, i + 4).join(' ');
    const name = (head.match(/name:\s*'([^']*)'/) || [])[1] || '';
    const hint = ((head.match(/hint:\s*'((?:[^'\\]|\\.)*)'/) || [])[1] || '').replace(/\\(.)/g, '$1');
    const io = [(head.match(/in:\s*'(\w+)'/) || [])[1], (head.match(/out:\s*'(\w+)'/) || [])[1]].map(x => x || '–').join(' → ');
    out.push({ id: m[1], line: i + 1, name, hint: clip(hint, 90), io, group, menu: menu[m[1]] || '' });
  }
  return out;
}

function presetRegistry(lines) {
  const out = [];
  lines.forEach((l, i) => {
    const m = l.match(/^\s+id:\s*'([^']+)',\s*name:\s*'([^']+)'/);
    if (m) out.push({ id: m[1], name: m[2], line: i + 1, note: clip(commentAbove(lines, i), 110) });
  });
  return out;
}

function menuRegistry(lines) {
  const out = [];
  let menu = '';
  const b = blockLines(lines, /^function menuItems\(/);
  if (!b) return out;
  for (let i = b.start; i <= b.end; i++) {
    const mm = lines[i].match(/^\s{4}(\w+):\s*\(\)\s*=>\s*\[/);
    if (mm) menu = mm[1];
    for (const m of lines[i].matchAll(/label:\s*'((?:[^'\\]|\\.)*)'(?:[^}]*?kbd:\s*'([^']*)')?/g))
      out.push({ menu, label: m[1], kbd: m[2] || '', line: i + 1 });
  }
  return out;
}

function exportRegistry(lines, symbols) {
  const r = lines.map((l, i) => [l, i]).reverse().find(([l]) => /^return \{/.test(l));
  if (!r) return [];
  const names = [...r[0].replace(/:\s*\(\)\s*=>[^,}]*/g, '').matchAll(/([A-Za-z_$][\w$]*)\s*[,}]/g)].map(m => m[1]);
  const at = Object.fromEntries(symbols.map(s => [s.name, s.line]));
  return [...new Set(names)].map(n => ({ name: n, line: at[n] || null, returnLine: r[1] + 1 }));
}

/* ---------- writers ---------- */
const STAMP = '<!-- generated by _test/tools/map.js — do not edit; run `node _test/tools/map.js` -->';

function writeFileMap(f, lines, secs, syms) {
  const o = [STAMP, '', `# ${f} — ${lines.length} lines`, '', headerOf(lines.join('\n')), '',
    'Line numbers are as of the last map run; confirm with `grep -n "name" ' + f + '` before editing.', ''];
  const majors = secs.filter(s => s.level === 1);
  const bucket = (line) => { let cur = null; for (const s of secs) if (s.line <= line) cur = s; return cur; };
  const groups = new Map();
  for (const s of syms) {
    const sec = bucket(s.line);
    const key = sec ? sec.line : 0;
    if (!groups.has(key)) groups.set(key, { sec, items: [] });
    groups.get(key).items.push(s);
  }
  if (!majors.length && !secs.length) o.push('_(no section markers)_', '');
  for (const { sec, items } of groups.values()) {
    o.push(sec ? `${sec.level === 1 ? '##' : '###'} ${sec.title}  (${sec.line}–${sec.end})` : '## (top of file)', '');
    for (const s of items) {
      o.push(`- \`${s.name}\` :${s.line}${s.kind === 'table' ? ' [table]' : s.kind === 'global' ? ' [window]' : ''}${s.span ? ` **[${s.span} lines]**` : ''}${s.note ? ' — ' + s.note : ''}`);
      for (const n of s.inner || []) o.push(n.mark ? `  - **${n.line}: ${n.title}**` : `  - \`${n.name}\` :${n.line}${n.note ? ' — ' + n.note : ''}`);
    }
    o.push('');
  }
  return o.join('\n');
}

function build() {
  const { order, files } = appFiles();
  const outputs = {};
  const readme = [STAMP, '', '# Code map', '',
    'Start here to find code. Each app file has its own page listing every top-level function and table with its line and the comment above it.',
    '`registries.md` lists brush nodes, preset brushes, sigil styles, menu items and the brush engine\'s exports.', '',
    'How to use it: grep `docs/map/` for a word (`grep -ri "thorn" docs/map/`), then open the file at that line and read only that section.',
    'Line numbers are as of the last commit (the pre-commit hook rewrites the map); grep the name in the source to confirm.', '',
    '## Files (in index.html load order)', '', '| File | Lines | Map | What it is |', '|---|---|---|---|'];
  const perFile = {};
  for (const f of files) {
    const src = read(f), lines = splitLines(src);
    const gen = GENERATED.has(f);
    const head = headerOf(src);
    const loaded = order.includes(f) ? '' : ' _(not in index.html)_';
    if (gen) { readme.push(`| \`${f}\` | ${lines.length} | — | ${md(clip(head, 110))} **Generated data; never grep-print it.**${loaded} |`); continue; }
    const secs = sectionsOf(lines, f), syms = symbolsOf(lines);
    perFile[f] = { lines, secs, syms };
    const page = f.replace(/\.js$/, '.md');
    outputs[page] = writeFileMap(f, lines, secs, syms);
    readme.push(`| \`${f}\` | ${lines.length} | [${page}](${page}) | ${md(clip(head, 140))}${loaded} |`);
  }
  readme.push('', '## Sections', '', 'Big files, section by section (line ranges). Read a range with `sed -n START,ENDp file`.', '');
  for (const f of files) {
    const p = perFile[f];
    if (!p || !p.secs.length) continue;
    readme.push(`### ${f}`, '');
    for (const s of p.secs) readme.push(`${s.level === 1 ? '- ' : '  - '}${s.line}–${s.end}  ${s.title}  _(${s.end - s.line + 1} lines)_`);
    readme.push('');
  }
  outputs['README.md'] = readme.join('\n');

  // registries
  const br = perFile['brushes.js'];
  // the app is app.js + app-*.js (one shared scope); registries look in all of them and name the file
  const appSrc = Object.keys(perFile).filter(f => /^app(-[a-z]+)?\.js$/.test(f));
  const findApp = re => { for (const f of appSrc) { const i = perFile[f].lines.findIndex(l => re.test(l)); if (i >= 0) return { f, i }; } return null; };
  const reg = [STAMP, '', '# Registries', '', 'Where named things are registered. Line numbers as of the last map run.', ''];
  if (br) {
    const nodes = nodeRegistry(br.lines);
    reg.push(`## Brush nodes — \`NODE_DEFS\` in brushes.js (${nodes.length})`, '',
      'A node is one effect in a brush graph. Menu = its group in the node editor\'s Add menu (`NODE_MENU`); blank = hidden from the menu.', '',
      '| id | line | name | in → out | menu | hint |', '|---|---|---|---|---|---|');
    for (const n of nodes) reg.push(`| \`${n.id}\` | ${n.line} | ${md(n.name)} | ${n.io} | ${md(n.menu)} | ${md(n.hint)} |`);
    const presets = presetRegistry(br.lines);
    reg.push('', `## Preset brushes — \`defaultBrushes()\` in brushes.js (${presets.length})`, '', '| id | name | line | note |', '|---|---|---|---|');
    for (const p of presets) reg.push(`| \`${p.id}\` | ${md(p.name)} | ${p.line} | ${md(p.note)} |`);
    const ss = br.lines.findIndex(l => /^const SIGIL_STYLES\s*=/.test(l));
    if (ss >= 0) {
      reg.push('', '## Cyber sigil styles', '', `- Engine list \`SIGIL_STYLES\` brushes.js:${ss + 1} — \`${clip(br.lines[ss].replace(/^const SIGIL_STYLES\s*=\s*/, '').replace(/;.*$/, ''), 220)}\``);
      for (const name of ['SIGIL_STYLE_LIST', 'SIGIL_VARIANTS', 'RIB_STYLES', 'RIB_LOOP_MODES']) {
        const at = findApp(new RegExp('^const ' + name + '\\s*='));
        if (at) reg.push(`- UI list \`${name}\` ${at.f}:${at.i + 1}`);
      }
    }
    const ex = exportRegistry(br.lines, br.syms);
    if (ex.length) {
      reg.push('', `## TGBrush exports — the engine's API (return at brushes.js:${ex[0].returnLine})`, '',
        'app.js and the other files reach the engine only through these (as `BR.name`).', '');
      reg.push(ex.map(e => `\`${e.name}\`${e.line ? ':' + e.line : ''}`).join(' · '));
    }
  }
  if (appSrc.length) {
    const mAt = findApp(/^function menuItems\(/);
    const menus = mAt ? menuRegistry(perFile[mAt.f].lines) : [];
    if (menus.length) {
      reg.push('', `## Menu bar — \`menuItems()\` in ${mAt.f}`, '', '| menu | item | shortcut | line |', '|---|---|---|---|');
      for (const m of menus) reg.push(`| ${m.menu} | ${md(m.label)} | ${m.kbd} | ${m.line} |`);
    }
    // Kinds and looks: the hooks in KIND_HOOKS (app-kinds.js), every defineKind and defineLook call
    const kAt = findApp(/^const KIND_HOOKS\s*=/);
    if (kAt) {
      const L = perFile[kAt.f].lines, rows = [], calls = [], looks = [];
      for (let i = kAt.i + 1; i < L.length && !/^\};/.test(L[i]); i++) {
        const m = L[i].match(/^\s+(\w+):\s*\{(.*?)about:\s*'(.*)'\s*\},?\s*$/);
        if (m) rows.push(`| \`${m[1]}\` | ${/value: true/.test(m[2]) ? 'value' : 'function'} | ${/required: true/.test(m[2]) ? 'required' : 'optional'} | ${md(m[3].replace(/\\'/g, "'"))} | ${i + 1} |`);
      }
      for (const af of Object.keys(perFile).filter(f => /^app(-[a-z0-9-]+)?\.js$/.test(f))) perFile[af].lines.forEach((l, i) => {
        const k = l.match(/^defineKind\('([^']+)'/), o = l.match(/^(?:for \(const k of \[([^\]]+)\]\) )?defineLook\((?:'([^']+)'|k)/);
        if (k) calls.push(`| \`${k[1]}\` | ${af}:${i + 1} |`);
        if (o) looks.push(`\`${o[2] || o[1].replace(/'/g, '')}\` ${af}:${i + 1}`);
      });
      reg.push('', `## Kinds — \`KIND_HOOKS\` / \`defineKind\` in ${kAt.f}`, '', 'What each kind of layer is and does. `kindHook(l, name, …)` calls the layer\'s hook; a required hook a kind lacks fails at boot (`kindsCheck`).', '',
        '| hook | | | | line |', '|---|---|---|---|---|', ...rows, '', '| kind | given at |', '|---|---|', ...calls, '', 'Looks (`defineLook`, checked and saved in this order): ' + looks.join(', ') + '.');
    }
    // Modes: the hooks in MODE_HOOKS (app-modes.js) and every defineMode call, with the hooks it gives
    const hAt = findApp(/^const MODE_HOOKS\s*=/);
    if (hAt) {
      const L = perFile[hAt.f].lines, hooks = [];
      for (let i = hAt.i + 1; i < L.length && !/^\};/.test(L[i]); i++) {
        const m = L[i].match(/^\s+(\w+):\s*\{\s*(required: true|fallback: [^,]+(?:, [^,]+)?),\s*about:\s*'(.*)'\s*\},?\s*$/);
        if (m) hooks.push({ name: m[1], kind: m[2].startsWith('required') ? 'required' : 'fallback', about: m[3].replace(/\\'/g, "'"), line: i + 1 });
      }
      const calls = [];
      for (const af of Object.keys(perFile).filter(f => /^app(-[a-z0-9-]+)?\.js$/.test(f))) {      // (app-mode3d.js too)
        const src = perFile[af].lines.join('\n');
        for (const m of src.matchAll(/defineMode\('([^']+)',\s*\{/g)) {
          if (src.slice(src.lastIndexOf('\n', m.index) + 1, m.index).includes('//')) continue;      // (in a comment)
          // the object's own keys (depth 1): `name:` or a method `name(`; strings and // comments skipped
          let d = 1, i = m.index + m[0].length, key = '', want = true;
          const names = [];
          for (; i < src.length && d > 0; i++) {
            const c = src[i];
            if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; key = ''; continue; }
            if (c === "'" || c === '"' || c === '`') { let j = i + 1; while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1; i = j; key = ''; continue; }
            if (/\w/.test(c)) { if (d === 1) key += c; continue; }
            if (d === 1 && key && want && (c === ':' || c === '(')) { names.push(key); want = false; }
            if (d === 1 && c === ',') want = true;      // (a key comes only after the start or a comma)
            if (c === '{' || c === '(' || c === '[') d++;
            else if (c === '}' || c === ')' || c === ']') d--;
            if (!/\s/.test(c)) key = '';
          }
          calls.push({ id: m[1], at: af + ':' + (src.slice(0, m.index).split('\n').length), names: [...new Set(names)] });
        }
      }
      if (hooks.length) {
        reg.push('', `## Modes — \`MODE_HOOKS\` / \`defineMode\` in ${hAt.f}`, '',
          'What each mode (`font.mode`) shows and handles. `modeHook(name, …)` calls the current mode\'s hook; a required hook a mode lacks fails at boot (`modesCheck`).', '',
          '| hook | kind | what it gives | line |', '|---|---|---|---|');
        for (const h of hooks) reg.push(`| \`${h.name}\` | ${h.kind} | ${md(h.about)} | ${h.line} |`);
        reg.push('', '| mode | hooks (where each is given) |', '|---|---|');
        for (const id of [...new Set(calls.map(c => c.id))]) reg.push(`| \`${id}\` | ${calls.filter(c => c.id === id).map(c => c.names.map(n => '`' + n + '`').join(' ') + ' ' + c.at).join(' · ')} |`);
      }
    }
    // Keys: every line in the app files that tests a key, with the code that follows the test.
    const keys = [];
    for (const af of appSrc) perFile[af].lines.forEach((l, i) => {
      const found = [...l.matchAll(/(?<![\w.?])(?:k|e\.key|e\.code)\s*===\s*'([^']+)'/g)].map(m => m[1]);
      if (found.length) keys.push({ keys: [...new Set(found)], at: af + ':' + (i + 1), code: clip(l.trim(), 110) });
    });
    if (keys.length) {
      reg.push('', `## Keyboard — every key test in the app files (${keys.length} lines)`, '',
        'The main handler is the `keyboard` section of app-ui.js; lettering mode has its own (`letteringKey`, app-lettering.js); the switchers theirs (app-hud.js).', '',
        '| keys | where | code |', '|---|---|---|');
      for (const k of keys) reg.push(`| ${k.keys.map(x => '`' + md(x) + '`').join(' ')} | ${k.at} | \`${md(k.code).replace(/`/g, "'")}\` |`);
    }
  }
  outputs['registries.md'] = reg.join('\n') + '\n';
  for (const k of Object.keys(outputs)) if (!outputs[k].endsWith('\n')) outputs[k] += '\n';
  return outputs;
}

function main() {
  const check = process.argv.includes('--check');
  const outputs = build();
  const existing = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(f => f.endsWith('.md')) : [];
  const stale = existing.filter(f => !(f in outputs));
  const changed = Object.keys(outputs).filter(f => !fs.existsSync(path.join(OUT, f)) || fs.readFileSync(path.join(OUT, f), 'utf8') !== outputs[f]);
  if (check) {
    if (changed.length || stale.length) { console.log('docs/map is out of date: ' + [...changed, ...stale].join(', ')); process.exit(1); }
    console.log('docs/map is up to date'); return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of changed) fs.writeFileSync(path.join(OUT, f), outputs[f]);
  for (const f of stale) fs.unlinkSync(path.join(OUT, f));
  console.log(`docs/map: ${Object.keys(outputs).length} pages, ${changed.length} rewritten, ${stale.length} removed`);
}

if (require.main === module) main();
module.exports = { build, sectionsOf, symbolsOf };
