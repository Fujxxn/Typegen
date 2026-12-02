// render3d.js without WebGL: worlds (presets, cleaning, what a direction sees), Blender's AgX, the split-sum table,
// render settings. node --test _test/render3d.test.js
const test = require('node:test'), assert = require('node:assert');
const R = require('../render3d.js');
const FX = require('./regress/fixtures/agx.json');
const dec = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const hexLin = h => [1, 3, 5].map(i => dec(parseInt(h.slice(i, i + 2), 16) / 255));
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };

test('cleanWorld keeps presets and bounds', () => {
  assert.equal(R.cleanWorld({ preset: 'nope' }).preset, 'studio');
  assert.equal(R.cleanWorld(null).preset, 'studio');
  const many = Array.from({ length: 40 }, () => ({ dir: [0, 0, 3], size: [0.2, 0.2], color: '#ffffff', strength: 5000 }));
  const w = R.cleanWorld({ preset: 'dark', panels: many });
  assert.equal(w.panels.length, 32);
  assert.deepEqual(w.panels[0].dir, [0, 0, 1]);
  assert.equal(w.panels[0].strength, 1000);
  assert.equal(R.cleanWorld({ preset: 'dark', panels: [{ dir: [0, 0, 0], color: 'red' }] }).panels.length, 0);      // no direction, no panel
  assert.deepEqual(R.cleanWorld(R.WORLDS.dark), R.WORLDS.dark);
});

test('dark studio is black between panels', () => {
  const below = R.worldAt(R.WORLDS.dark, [0, 0, -1]);
  for (const c of below) assert.ok(c < 0.002, 'below: ' + below);
  const blue = R.WORLDS.dark.panels.find(p => p.name === 'blueStrip');
  const c = R.worldAt(R.WORLDS.dark, blue.dir);
  assert.ok(c[2] > 2 * c[0] && c[2] > 1, 'blue strip: ' + c);
});

test('dark studio matches the study', () => {
  // the nine softboxes of _test/rigs/chrome-vortex.py: name, linear colour, strength, place (the scene's centre at 0)
  const STUDY = [['blueStrip', [0.15, 0.25, 1.0], 9, [-7, 3, 6]], ['violet', [0.55, 0.2, 1.0], 6, [6, 6, 5]], ['green', [0.2, 1.0, 0.35], 2.5, [5, -7, 3]],
    ['white', [1, 1, 1], 10, [-3, -6, 9]], ['rimWhite', [0.9, 0.9, 1.0], 7, [8, -1, -2]], ['topGrey', [0.8, 0.82, 0.9], 0.9, [0, 0, 22]],
    ['topWhite', [1, 1, 1], 6, [-4, 5, 18]], ['topBlue', [0.2, 0.3, 1.0], 5, [5, 3, 18]], ['topGreen', [0.25, 1.0, 0.4], 1.2, [-6, -4, 17]]];
  const P = R.WORLDS.dark.panels;
  assert.equal(P.length, STUDY.length);
  for (const [name, col, str, at] of STUDY) {
    const p = P.find(q => q.name === name);
    assert.ok(p, name);
    assert.equal(p.strength, str, name);
    hexLin(p.color).forEach((v, k) => assert.ok(Math.abs(v - col[k]) < 0.01, name + ' colour'));
    norm(at).forEach((v, k) => assert.ok(Math.abs(v - p.dir[k]) < 1e-3, name + ' direction'));
  }
  assert.equal(R.WORLDS.dark.color, '#000000');
});

test('prism has a spectral strip above white', () => {
  const p = R.WORLDS.prism.panels.find(q => q.spectral);
  assert.ok(p, 'a spectral panel');
  const hues = [];
  let peak = 0;
  for (let i = -0.45; i <= 0.451; i += 0.05) {
    // walk across the strip along its width
    const up = Math.abs(p.dir[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1];
    const u = norm([up[1] * p.dir[2] - up[2] * p.dir[1], up[2] * p.dir[0] - up[0] * p.dir[2], up[0] * p.dir[1] - up[1] * p.dir[0]]);
    const a = i * p.size[0], d = norm(p.dir.map((v, k) => v * Math.cos(a) + u[k] * Math.sin(a)));
    const c = R.worldAt(R.WORLDS.prism, d);
    peak = Math.max(peak, ...c);
    const mx = Math.max(...c), mn = Math.min(...c);
    if (mx - mn > 0.2) {
      let h = mx === c[0] ? (c[1] - c[2]) / (mx - mn) : mx === c[1] ? 2 + (c[2] - c[0]) / (mx - mn) : 4 + (c[0] - c[1]) / (mx - mn);
      hues.push(((h * 60) + 360) % 360);
    }
  }
  assert.ok(peak > 3, 'peak ' + peak);
  assert.ok(hues.some(h => h < 20 || h > 340) && hues.some(h => h > 250 && h < 300), 'red to violet: ' + hues.map(Math.round));
});

test('agx matches Blender', () => {
  for (const look of ['base', 'punchy', 'high', 'veryhigh']) {
    const rows = FX.looks[look];
    let sum = 0, n = 0, big = 0;
    for (const [i, o] of rows) {
      const g = R.agx(i, look, 0);
      const grey = i[0] === i[1] && i[1] === i[2];
      for (let k = 0; k < 3; k++) {
        const d = Math.abs(g[k] - o[k]) * 255;
        if (grey) assert.ok(d <= 2, `${look} grey ${i[0]}: ${g[k]} vs ${o[k]}`);
        sum += d; n++; if (d > 8) big++;
      }
    }
    assert.ok(sum / n <= 1, `${look} mean ${(sum / n).toFixed(2)}/255`);
    assert.ok(big / n <= 0.02, `${look} share over 8/255: ${(big / n * 100).toFixed(1)} %`);
  }
  const brighter = R.agx([0.18, 0.18, 0.18], 'base', 1)[0], plain = R.agx([0.36, 0.36, 0.36], 'base', 0)[0];
  assert.ok(Math.abs(brighter - plain) < 1e-9, 'exposure is in stops');
});

test('brdf lut is split-sum', () => {
  const n = 32, L = R.brdfLut(n);
  assert.equal(L.length, n * n * 2);
  for (const v of L) assert.ok(v >= 0 && v <= 1, 'in range');
  const at = (x, y) => [L[(y * n + x) * 2], L[(y * n + x) * 2 + 1]];
  const [a, b] = at(n - 1, 0);
  assert.ok(Math.abs(a + b - 1) < 0.02, `N.V 1, rough 0: ${a} + ${b}`);
  assert.ok(at(n - 1, n - 1)[0] + at(n - 1, n - 1)[1] < a + b, 'rough loses some');
});

test('cleanRender defaults', () => {
  const r = R.cleanRender({});
  assert.equal(r.samples, 16);
  assert.deepEqual(r.bloom, { on: true, threshold: 1, knee: 0.5, radius: 6.5, intensity: 0.05 });
  assert.deepEqual(r.ao, { on: true, distance: 0.2 });
  assert.deepEqual(r.rt, { on: true, maxRough: 0.5, thickness: 0.2 });
  assert.deepEqual(r.dof, { on: false, fstop: 2.8, focus: null });
  assert.equal(r.look, 'punchy'); assert.equal(r.exposure, 0);
  assert.equal(R.cleanRender({ samples: 999 }).samples, 128);
  assert.equal(R.cleanRender({ look: 'x' }).look, 'punchy');
});
