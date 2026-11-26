#!/usr/bin/env node
/* Candidate Liquid graphs against the reference: each one redrawn (liquid_redraw.js) and scored (liquid_measure.py).
     node _test/measure/liquid_fit.js [names]      (the candidates are in CANDS below; --seeds 1,2,3 scores each over seeds)
   The graph that wins goes into defaultBrushes() (brushes.js) as Liquid's preset. */
'use strict';
const cp = require('child_process'), path = require('path');
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const N = (id, type, x, y, params = {}) => ({ id, type, x, y, params }), L = (from, to) => ({ from, to });
// v2: the reference (references/liquid/woke.png) has no stubs, round swollen ends, a calm body with fine bumps on its
// edge, smooth fillets where lines meet, and round drops about half the body's width, half a width off it
function v2(o = {}) {
  const k = Object.assign({ swell: 0.3, swellLen: 3, fine: 0.12, fineLen: 0.8, bulb: 1.5, bulbLen: 0.7, scale: 0.85, blend: 0.32,
    lineDrop: 0.45, lineSpacing: 7, lineSpread: 0.45, dropSize: 0.5, dropVary: 0.5, endDrop: 0.5, endSpread: 0.35, endSize: 0.55, dropBlend: 0.3 }, o);
  return { id: 'liquid', name: 'Liquid', nodes: [
    N('n1', 'stroke', 20, 150), N('n2', 'smooth', 220, 20, { amount: 0.45 }), N('n3', 'pressure', 420, 20, { amount: 0.4 }),
    N('n4', 'swell', 620, 20, { amount: k.swell, length: k.swellLen }), N('n14', 'swell', 820, 20, { amount: k.fine, length: k.fineLen }),
    N('n5', 'bulb', 1020, 20, { size: k.bulb, length: k.bulbLen, only: k.free ? 'free ends' : 'any end' }), N('n15', 'width', 1220, 20, { scale: k.scale }),
    N('n6', 'blobs', 1420, 20, { size: 1, blend: k.blend }),
    N('n11', 'droplets', 420, 210, { spacing: k.lineSpacing, spread: k.lineSpread, size: k.dropSize, vary: k.dropVary, count: 1, chance: k.lineDrop }),
    N('n13', 'blobs', 660, 210, { size: 1, blend: k.dropBlend }),
    N('n7', 'ends', 220, 400, { which: 'both', only: k.free ? 'free ends' : 'any end' }), N('n8', 'droplets', 420, 400, { spread: k.endSpread, size: k.endSize, vary: k.dropVary, count: 1, chance: k.endDrop }),
    N('n9', 'blobs', 660, 420, { size: 1, blend: k.dropBlend }),
    N('n10', 'output', 1650, 150),
  ], links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n4'), L('n4', 'n14'), L('n14', 'n5'), L('n5', 'n15'), L('n15', 'n6'), L('n2', 'n11'), L('n11', 'n13'),
    L('n1', 'n7'), L('n7', 'n8'), L('n8', 'n9'), L('n6', 'n10'), L('n13', 'n10'), L('n9', 'n10')] };
}
const B = { blend: 0.15, dropBlend: 0.15, scale: 1, swell: 0.5, swellLen: 4, fine: 0, bulb: 1.2, bulbLen: 0.6, lineDrop: 0, endDrop: 0.4, endSize: 0.45, endSpread: 0.5, dropVary: 0.6 };
const CANDS = {
  c0: v2(B),
  c1: v2({ ...B, swell: 0.35, fine: 0.1, fineLen: 0.8, scale: 0.92 }),
  c2: v2({ ...B, swell: 0.35, fine: 0.1, fineLen: 0.8, scale: 0.92, bulb: 1.45, lineDrop: 0.4, lineSpacing: 7, lineSpread: 0.5, dropSize: 1.0, endDrop: 0.5, endSize: 1.0, endSpread: 0.45 }),
  c4: v2({ ...B, swell: 0.45, swellLen: 4, fine: 0.1, fineLen: 1.3, scale: 0.9, bulb: 1.65, bulbLen: 0.8, lineDrop: 0.55, lineSpacing: 6, lineSpread: 0.9, dropSize: 0.9, endDrop: 0.6, endSize: 0.95, endSpread: 0.9 }),
  c5: v2({ ...B, swell: 0.55, swellLen: 4.5, fine: 0.08, fineLen: 1.5, scale: 0.88, bulb: 1.8, bulbLen: 0.8, lineDrop: 0.6, lineSpacing: 5.5, lineSpread: 1.1, dropSize: 0.85, endDrop: 0.7, endSize: 1.0, endSpread: 1.0 }),
  c6: v2({ ...B, swell: 0.45, swellLen: 4, fine: 0.1, fineLen: 1.3, scale: 0.9, bulb: 1.65, bulbLen: 0.8, lineDrop: 0.55, lineSpacing: 6, lineSpread: 0.9, dropSize: 0.9, endDrop: 0.6, endSize: 0.95, endSpread: 0.9, dropBlend: 0.12 }),
  c7: v2({ ...B, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.45, bulbLen: 0.7, lineDrop: 0.45, lineSpacing: 7, lineSpread: 1.0, dropSize: 0.8, endDrop: 0.5, endSize: 0.85, endSpread: 1.0 }),
  c8: v2({ ...B, swell: 0.4, swellLen: 4.5, fine: 0.1, fineLen: 1.1, scale: 0.9, bulb: 1.55, bulbLen: 0.6, lineDrop: 0.5, lineSpacing: 6.5, lineSpread: 1.1, dropSize: 0.75, endDrop: 0.6, endSize: 0.8, endSpread: 1.1 }),
  c9: v2({ ...B, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.45, bulbLen: 0.7, lineDrop: 0, endDrop: 0.55, endSize: 0.85, endSpread: 1.0 }),
  c10: v2({ ...B, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.45, bulbLen: 0.7, lineDrop: 0.2, lineSpacing: 9, lineSpread: 1.3, dropSize: 0.7, endDrop: 0.55, endSize: 0.85, endSpread: 1.0 }),
  f9: v2({ ...B, free: 1, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.45, bulbLen: 0.7, lineDrop: 0, endDrop: 0.55, endSize: 0.85, endSpread: 1.0 }),
  f10: v2({ ...B, free: 1, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.45, bulbLen: 0.7, lineDrop: 0.2, lineSpacing: 9, lineSpread: 1.3, dropSize: 0.7, endDrop: 0.55, endSize: 0.85, endSpread: 1.0 }),
  f11: v2({ ...B, free: 1, swell: 0.35, fine: 0.1, fineLen: 1.1, scale: 0.92, bulb: 1.6, bulbLen: 0.8, lineDrop: 0.2, lineSpacing: 9, lineSpread: 1.3, dropSize: 0.7, endDrop: 0.7, endSize: 0.9, endSpread: 0.9 }),
  f12: v2({ ...B, free: 1, swell: 0.45, swellLen: 3.5, fine: 0.1, fineLen: 1.6, scale: 0.9, bulb: 1.8, bulbLen: 0.8, lineDrop: 0.2, lineSpacing: 9, lineSpread: 0.8, dropSize: 0.7, endDrop: 0.7, endSize: 0.9, endSpread: 0.55 }),
  f13: v2({ ...B, free: 1, swell: 0.4, swellLen: 3.5, fine: 0.1, fineLen: 1.4, scale: 0.9, bulb: 1.7, bulbLen: 0.8, lineDrop: 0.2, lineSpacing: 9, lineSpread: 0.9, dropSize: 0.7, endDrop: 0.7, endSize: 0.9, endSpread: 0.65 }),
  f14: v2({ ...B, free: 1, swell: 0.45, swellLen: 3.5, fine: 0.12, fineLen: 1.6, scale: 0.88, bulb: 2.0, bulbLen: 0.7, lineDrop: 0.2, lineSpacing: 9, lineSpread: 0.8, dropSize: 0.7, endDrop: 0.7, endSize: 0.9, endSpread: 0.55 }),
  c3: v2({ ...B, swell: 0.3, swellLen: 3, fine: 0.12, fineLen: 0.7, scale: 0.9, bulb: 1.5, bulbLen: 0.7, lineDrop: 0.45, lineSpacing: 6, lineSpread: 0.55, dropSize: 0.9, endDrop: 0.6, endSize: 0.9, endSpread: 0.5 }),
};
module.exports = { v2, CANDS };
if (require.main === module) {
  const names = args.filter(a => !a.startsWith('--') && CANDS[a]).length ? args.filter(a => CANDS[a]) : Object.keys(CANDS);
  const seeds = opt('seeds', '1').split(',');
  for (const n of names) {
    let tot = 0, iou = 0;
    for (const s of seeds) {
      const tag = 'fit-' + n + (seeds.length > 1 ? '-' + s : '');
      cp.execFileSync('node', [path.join(__dirname, 'liquid_redraw.js'), '--tag', tag, '--seed', s, '--brush', JSON.stringify(CANDS[n])], { stdio: 'pipe' });
      const out = cp.execFileSync('python', [path.join(__dirname, 'liquid_measure.py'), path.join(__dirname, '..', '..', 'passes', 'liquid', tag + '.png')]).toString();
      tot += +/score[^\d]*([\d.]+)/.exec(out)[1]; iou += +/IoU\) ([\d.]+)/.exec(out)[1];
      if (args.includes('-v')) console.log(out);
    }
    console.log(n.padEnd(4), 'score', (tot / seeds.length).toFixed(2), 'IoU', (iou / seeds.length).toFixed(3));
  }
}
