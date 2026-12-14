// Contact sheet of the built-in tatreez motifs (tatreez-motifs.js), for reviewing them before they are marked reviewed.
// One tile per motif: its cells as coloured squares on a light grid, a bold line every 10 cells, name, id and cat under it.
// Run: node _test/rigs/tatreez-sheet.js [out.svg]   (default passes/tatreez/motifs.svg; no browser, no save server)
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'tatreez.js'), 'utf8') + '\n' +
  fs.readFileSync(path.join(root, 'tatreez-motifs.js'), 'utf8') + '\n;this.M = TZ_MOTIFS; this.T = TGTatreez;', ctx);
const motifs = ctx.M.map(m => ctx.T.cleanMotif(m));
const out = process.argv[2] || path.join(root, 'passes', 'tatreez', 'motifs.svg');

const C = 12, PAD = 22, TEXT = 58, MAXW = 1400;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const parts = [];
let x = PAD, y = PAD, rowH = 0, W = 0;
for (const m of motifs) {
  const tw = Math.max(m.w * C, 190), th = m.h * C + TEXT;
  if (x + tw > MAXW && x > PAD) { x = PAD; y += rowH + PAD; rowH = 0; }
  const ox = x + Math.floor((tw - m.w * C) / 2), oy = y, g = [];
  g.push(`<rect x="${ox}" y="${oy}" width="${m.w * C}" height="${m.h * C}" fill="#fbf8f1"/>`);
  for (const c of m.cells) {
    const th0 = m.threads[c[2]] || m.threads[0] || { color: '#a3201d' };
    g.push(`<rect x="${ox + c[0] * C + 1}" y="${oy + c[1] * C + 1}" width="${C - 2}" height="${C - 2}" fill="${th0.color}"/>`);
  }
  for (let i = 0; i <= m.w; i++) {
    const bold = i % 10 === 0 || i === m.w;
    g.push(`<line x1="${ox + i * C}" y1="${oy}" x2="${ox + i * C}" y2="${oy + m.h * C}" stroke="${bold ? '#666' : '#d6d0c4'}" stroke-width="${bold ? 1.5 : 0.6}"/>`);
  }
  for (let j = 0; j <= m.h; j++) {
    const bold = j % 10 === 0 || j === m.h;
    g.push(`<line x1="${ox}" y1="${oy + j * C}" x2="${ox + m.w * C}" y2="${oy + j * C}" stroke="${bold ? '#666' : '#d6d0c4'}" stroke-width="${bold ? 1.5 : 0.6}"/>`);
  }
  const cx = x + tw / 2, ty = oy + m.h * C;
  g.push(`<text x="${cx}" y="${ty + 16}" text-anchor="middle" font-size="13" font-weight="600">${esc(m.name)}</text>`);
  g.push(`<text x="${cx}" y="${ty + 31}" text-anchor="middle" font-size="10" fill="#555">${esc(m.id)}</text>`);
  g.push(`<text x="${cx}" y="${ty + 44}" text-anchor="middle" font-size="10" fill="#555">${esc(m.cat)} · ${m.w}×${m.h} · ${esc(m.sym)}${m.reviewed ? '' : ' · unreviewed'}</text>`);
  parts.push(`<g>${g.join('')}</g>`);
  x += tw + PAD; rowH = Math.max(rowH, th); W = Math.max(W, x);
}
const H = y + rowH + PAD;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Arial, sans-serif">` +
  `<rect width="100%" height="100%" fill="#fff"/>${parts.join('\n')}</svg>\n`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log(`${motifs.length} motifs -> ${out} (${W}x${H})`);
