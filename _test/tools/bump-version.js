#!/usr/bin/env node
/* Bumps the ?v= cache tag of root files in index.html, so the browser loads the new copy.
     node _test/tools/bump-version.js app-ui.js styles.css   bump these
     node _test/tools/bump-version.js --changed              bump every root file that differs from git HEAD and still has
                                                             HEAD's tag (what a commit needs)
     node _test/tools/bump-version.js --check                exit 1 if a changed root file still has HEAD's tag
     node _test/tools/bump-version.js --hook                 Claude Code PostToolUse hook: reads the hook JSON on stdin and
                                                             bumps the edited file (see .claude/settings.json)
   New tag: <yyyymmdd>-<base36 time>, e.g. 20261120-m3k9q2. Only files index.html loads with a ?v= tag are touched. */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'index.html');
const TAG_RE = file => new RegExp('((?:src|href)="' + file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\?v=)([^"]+)(")');

const tagOf = (html, file) => { const m = html.match(TAG_RE(file)); return m ? m[2] : null; };
const newTag = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${Date.now().toString(36).slice(-6)}`; };

function bump(files) {
  let html = fs.readFileSync(HTML, 'utf8');
  const done = [];
  for (const f of files) {
    const re = TAG_RE(f);
    if (!re.test(html)) continue;
    html = html.replace(re, `$1${newTag()}$3`);
    done.push(f);
  }
  if (done.length) fs.writeFileSync(HTML, html);
  return done;
}

const git = args => { try { return cp.execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return null; } };

// root files that differ from HEAD (staged or not) but whose index.html tag is still HEAD's
function stale() {
  const changed = (git(['diff', '--name-only', 'HEAD']) || '').split(/\r?\n/).filter(f => /^[^/]+\.(js|css)$/.test(f));
  const untracked = (git(['ls-files', '--others', '--exclude-standard']) || '').split(/\r?\n/).filter(f => /^[^/]+\.(js|css)$/.test(f));
  const headHtml = git(['show', 'HEAD:index.html']) || '';
  const html = fs.readFileSync(HTML, 'utf8');
  return [...changed, ...untracked].filter(f => { const now = tagOf(html, f); return now && now === tagOf(headHtml, f); });
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--hook') {
    let input = '';
    process.stdin.on('data', c => { input += c; });
    process.stdin.on('end', () => {
      try {
        const j = JSON.parse(input || '{}'), fp = j.tool_input && (j.tool_input.file_path || j.tool_input.notebook_path);
        if (!fp) return;
        const rel = path.relative(ROOT, path.resolve(fp));
        if (rel.includes(path.sep) || !/\.(js|css)$/.test(rel)) return;      // root .js / .css only
        const done = bump([rel]);
        if (done.length) console.log(`bumped ?v= for ${done.join(', ')} in index.html`);
      } catch (e) { /* a hook never blocks an edit */ }
    });
    return;
  }
  if (args[0] === '--check') {
    const s = stale();
    if (s.length) { console.log('?v= tag not bumped in index.html for: ' + s.join(', ') + '  (run: node _test/tools/bump-version.js --changed)'); process.exit(1); }
    console.log('?v= tags: every changed root file has a new tag'); return;
  }
  const files = args[0] === '--changed' ? stale() : args.map(a => path.basename(a));
  const done = bump(files);
  console.log(done.length ? 'bumped: ' + done.join(', ') : 'nothing to bump');
}
main();
