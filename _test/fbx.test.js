// Tests fbx.js (binary FBX import with materials and textures) on files made by Blender
// (_test/tools/make-fbx-fixtures.py into _test/regress/fixtures/fbx): node --test _test/fbx.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const FBX = require('../fbx.js');

const DIR = path.join(__dirname, 'regress', 'fixtures', 'fbx');
const load = name => { const b = fs.readFileSync(path.join(DIR, name)); return FBX.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
function qApply(q, p) {
  const [x, y, z, w] = q, [px, py, pz] = p;
  const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px);
  return [px + w * tx + (y * tz - z * ty), py + w * ty + (z * tx - x * tz), pz + w * tz + (x * ty - y * tx)];
}
const worldPoints = o => { const P = []; for (let i = 0; i < o.mesh.pos.length; i += 3) { const s = [o.mesh.pos[i] * o.scale[0], o.mesh.pos[i + 1] * o.scale[1], o.mesh.pos[i + 2] * o.scale[2]], r = qApply(o.rot, s); P.push([r[0] + o.pos[0], r[1] + o.pos[1], r[2] + o.pos[2]]); } return P; };
function bounds(objects) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const o of objects) for (const p of worldPoints(o)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  return { lo, hi, size: hi.map((v, k) => v - lo[k]), mid: hi.map((v, k) => (v + lo[k]) / 2) };
}
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);
const tris = objects => objects.reduce((s, o) => s + o.mesh.idx.length / 3, 0);

test('two-mats: one object per material, colours and alpha', async () => {
  const { objects } = await load('two-mats.fbx');
  const names = objects.map(o => o.name).sort();
  assert.deepStrictEqual(names, ['Cube.Blue', 'Cube.Red']);
  const red = objects.find(o => o.name === 'Cube.Red'), blue = objects.find(o => o.name === 'Cube.Blue');
  assert.strictEqual(red.color, '#ff0000');
  assert.strictEqual(red.alpha, undefined);
  near(blue.alpha, 0.4, 0.01, 'blue alpha');
  const b = bounds(objects);
  b.size.forEach((s, k) => near(s, 2, 1e-4, 'size ' + k));
  assert.strictEqual(tris(objects), 12);
  near(bounds([red]).lo[2], 1, 1e-4, 'red is the top face');
});

test('version 7400 and 7500 read the same', async () => {
  const a = await load('two-mats.fbx'), b = await load('two-mats-7500.fbx');
  const strip = r => r.objects.map(o => ({ ...o, id: 0 }));
  assert.deepStrictEqual(strip(b), strip(a));
});

test('textured-plane: UVs and the embedded picture', async () => {
  const { objects, textures } = await load('textured-plane.fbx');
  assert.strictEqual(objects.length, 1);
  const o = objects[0];
  assert.ok(o.mesh.uv && o.mesh.uv.length * 3 === o.mesh.pos.length * 2, 'uv per vertex');
  assert.strictEqual(o.tex, 0);
  assert.strictEqual(textures[0].mime, 'image/png');
  assert.deepStrictEqual([...textures[0].bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.strictEqual(textures[0].name, 'checker.png');
  // the corner at (-0.5,-0.5) has uv (0,0): v up, as gl3d draws pictures
  const P = worldPoints(o);
  const i = P.findIndex(p => p[0] < 0 && p[1] < 0);
  assert.deepStrictEqual([o.mesh.uv[i * 2], o.mesh.uv[i * 2 + 1]], [0, 0]);
});

test('external-tex: the picture is named, not carried', async () => {
  const { objects, textures } = await load('external-tex.fbx');
  assert.strictEqual(objects[0].tex, 0);
  assert.strictEqual(textures[0].bytes, undefined);
  assert.strictEqual(textures[0].name, 'checker.png');
});

test('parented: the parent turn and place carry to the child', async () => {
  const { objects } = await load('parented.fbx');
  assert.strictEqual(objects.length, 1);
  const b = bounds(objects);
  [1, 3, 3].forEach((v, k) => near(b.mid[k], v, 1e-4, 'centre ' + k));
  b.size.forEach((s, k) => near(s, 1, 1e-4, 'size ' + k));
});

test('unit scale: a centimetre file comes in at its real size', async () => {
  const r = await load('cm-units.fbx');
  bounds(r.objects).size.forEach((s, k) => near(s, 1, 1e-4, 'size ' + k));
});

test('y-up file: turned to Z up', async () => {
  const r = await load('y-up.fbx');
  const s = bounds(r.objects).size;
  [1, 2, 3].forEach((v, k) => near(s[k], v, 1e-4, 'size ' + k));
});

test('smooth shading: a smooth sphere is smooth, a box is not', async () => {
  assert.strictEqual((await load('smooth-sphere.fbx')).objects[0].smooth, true);
  assert.ok((await load('two-mats.fbx')).objects.every(o => !o.smooth));
});

test('concave n-gon: an L made of 4 triangles, all facing up', async () => {
  const { objects } = await load('concave.fbx');
  const o = objects[0], P = worldPoints(o);
  assert.strictEqual(o.mesh.idx.length / 3, 4);
  let area = 0;
  for (let t = 0; t < o.mesh.idx.length; t += 3) {
    const [a, b, c] = [P[o.mesh.idx[t]], P[o.mesh.idx[t + 1]], P[o.mesh.idx[t + 2]]];
    const z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.ok(z > 0, 'triangle faces +Z');
    area += z / 2;
  }
  near(area, 3, 1e-6, 'area');
});

test('not an FBX: a clear error', async () => {
  await assert.rejects(FBX.parse(new TextEncoder().encode('; FBX 7.3.0 project file\n').buffer), /ASCII/);
  await assert.rejects(FBX.parse(new Uint8Array(40).buffer), /Not an FBX/);
});

const FIRSTLANE = 'C:/Users/ADNAN/Downloads/FIRSTLANE9X3-REVIT-0.fbx';
test('FirstLane from the Revit converter', { skip: !fs.existsSync(FIRSTLANE) && 'converter output not here' }, async () => {
  const b = fs.readFileSync(FIRSTLANE);
  const { objects } = await FBX.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  assert.strictEqual(objects.length, 8);
  const s = bounds(objects).size;
  near(s[0], 0.99, 0.005, 'x'); near(s[1], 1.30, 0.005, 'y'); near(s[2], 0.983, 0.005, 'z');
  const cab = objects.find(o => /Cabine/.test(o.name)), bar = objects.find(o => !/Cabine/.test(o.name));
  assert.ok(cab.metal >= 0.9, 'steel is metal: ' + cab.metal);
  assert.ok(parseInt(bar.color.slice(1, 3), 16) < 0x40, 'bars are dark: ' + bar.color);
});
