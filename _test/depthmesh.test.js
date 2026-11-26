// TGDepthMesh (depthmesh.js): a depth map made into a heightfield model; solid models closed; files written.
// Run: node --test _test/depthmesh.test.js
const test = require('node:test'), assert = require('node:assert');
const DM = require('../depthmesh.js'), IO = require('../model-io.js');

// a 64 x 48 map: a far wall (0.2) with a near dome (up to 1) in the middle
function dome() {
  const w = 64, h = 48, data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - 32, y - 24) / 14;
    data[y * w + x] = r < 1 ? 0.2 + 0.8 * Math.sqrt(1 - r * r) : 0.2;
  }
  return { w, h, data };
}
const range = (m, a) => { let lo = Infinity, hi = -Infinity; for (let i = a; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } return [lo, hi]; };

test('clean keeps settings in range and fills defaults', () => {
  assert.deepStrictEqual(DM.clean(), DM.clean(DM.DEF));
  const c = DM.clean({ res: 9999, strength: -1, smooth: 2.6, cut: 2, back: 'sideways' });
  assert.strictEqual(c.res, 512); assert.strictEqual(c.strength, 0); assert.strictEqual(c.smooth, 3); assert.strictEqual(c.cut, 1); assert.strictEqual(c.back, 'open');
});
test('build: 1 tall, as wide as the picture, nearest part highest, farthest at z = 0, UVs over the picture', () => {
  const m = DM.build(dome(), { res: 32, strength: 0.5, smooth: 0, tear: 0, aspect: 4 / 3 });
  assert.ok(m && m.idx.length % 3 === 0);
  assert.strictEqual(m.cols, 32); assert.strictEqual(m.rows, 24);
  assert.strictEqual(m.pos.length / 3, 33 * 25);
  assert.strictEqual(m.idx.length / 3, 32 * 24 * 2);
  const [x0, x1] = range(m, 0), [y0, y1] = range(m, 1), [z0, z1] = range(m, 2);
  assert.ok(Math.abs(x0 + 2 / 3) < 1e-6 && Math.abs(x1 - 2 / 3) < 1e-6);
  assert.ok(Math.abs(y0 + 0.5) < 1e-6 && Math.abs(y1 - 0.5) < 1e-6);
  assert.ok(Math.abs(z0) < 1e-6 && Math.abs(z1 - 0.8 * 0.5) < 0.02, 'depth range ' + z1);
  // the middle point (u 0.5, v 0.5) is the nearest
  const mid = 12 * 33 + 16;
  assert.ok(Math.abs(m.pos[mid * 3 + 2] - z1) < 0.02);
  assert.ok(Math.abs(m.uv[mid * 2] - 0.5) < 1e-6 && Math.abs(m.uv[mid * 2 + 1] - 0.5) < 1e-6);
  // faces point to +Z (towards the viewer)
  const P = m.pos, [a, b, c] = [m.idx[0] * 3, m.idx[1] * 3, m.idx[2] * 3];
  const nz = (P[b] - P[a]) * (P[c + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[c] - P[a]);
  assert.ok(nz > 0);
});
test('cut and mask drop parts; tear splits a jump without a gap', () => {
  const full = DM.build(dome(), { res: 32, smooth: 0, tear: 0 });
  const cut = DM.build(dome(), { res: 32, smooth: 0, tear: 0, cut: 0.3 });
  assert.ok(cut.idx.length < full.idx.length / 3, 'only the dome is left');
  const [x0, x1] = range(cut, 0);
  assert.ok(x1 - x0 < 0.6);
  // a mask keeping the left half
  const mk = { w: 2, h: 1, data: new Float32Array([1, 0]) };
  const half = DM.build(dome(), { res: 32, smooth: 0, tear: 0, mask: mk });
  assert.ok(Math.abs(range(half, 0)[1]) < 0.02);
  assert.strictEqual(DM.build(dome(), { res: 32, mask: mk, useMask: false, tear: 0 }).idx.length, full.idx.length);
  // a step from 0.2 to 1 is torn apart; a gentle slope is not
  const step = { w: 10, h: 10, data: new Float32Array(100).map((_, i) => (i % 10 < 5 ? 0.2 : 1)) };
  const torn = DM.build(step, { res: 20, smooth: 0, tear: 0.3 }), whole = DM.build(step, { res: 20, smooth: 0, tear: 0 });
  assert.strictEqual(torn.idx.length, whole.idx.length, 'the wall goes on under the near part: no gap seen straight on');
  const tall = m => { let t = 0; for (let i = 0; i < m.idx.length; i += 3) { const z = [0, 1, 2].map(e => m.pos[m.idx[i + e] * 3 + 2]); t = Math.max(t, Math.max(...z) - Math.min(...z)); } return t; };
  assert.ok(tall(torn) < 1e-6 && tall(whole) > 0.1, 'no stretched triangle is left: ' + tall(torn));
  // a slope, however steep, is left as it is (a floor running towards the viewer)
  const floor = { w: 40, h: 40, data: new Float32Array(1600).map((_, i) => Math.floor(i / 40) / 39) };
  for (const res of [16, 40]) {
    const f = DM.build(floor, { res, smooth: 0, tear: 0.05 }), g = DM.build(floor, { res, smooth: 0, tear: 0 });
    assert.deepStrictEqual(Array.from(f.pos), Array.from(g.pos), 'the slope was stepped at ' + res);
  }
  // a jump spread over a few cells (a depth model's soft outline) is split the same, smoothing on or off
  const soft = { w: 40, h: 10, data: new Float32Array(400).map((_, i) => { const x = i % 40; return x < 18 ? 0.2 : x > 22 ? 1 : 0.2 + (x - 18) * 0.16; }) };
  for (const smooth of [0, 2]) assert.ok(tall(DM.build(soft, { res: 40, smooth, tear: 0.3 })) < 0.035, 'a soft outline stayed a curtain, smooth ' + smooth + ': ' + tall(DM.build(soft, { res: 40, smooth, tear: 0.3 })));
  assert.strictEqual(DM.build(dome(), { res: 16, smooth: 0, tear: 0.9 }).idx.length, DM.build(dome(), { res: 16, smooth: 0, tear: 0 }).idx.length);
  assert.strictEqual(DM.build(dome(), { cut: 1.01 > 1 ? 1 : 1, mask: { w: 1, h: 1, data: [0] } }), null);
});
test('flat back: closed (every edge on two faces), outward, back at -base', () => {
  for (const o of [{ cut: 0 }, { cut: 0.3 }, { tear: 0.1 }]) {
    const m = DM.build(dome(), { res: 24, smooth: 1, back: 'flat', base: 0.05, ...o }), c = DM.check(m);
    assert.strictEqual(c.open, 0, JSON.stringify(o));
    assert.ok(c.volume > 0, 'faces point outwards');
    assert.ok(Math.abs(range(m, 2)[0] + 0.05) < 1e-6);
  }
  const open = DM.check(DM.build(dome(), { res: 24 }));
  assert.ok(open.open > 0);
});
// a round cut-out (radius 0.3 of the height), maybe with a hole, on a map whose edge is mixed with the far background
function disc(hole) {
  const w = 120, h = 120, depth = new Float32Array(w * h), m = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = Math.hypot(x - 59.5, y - 59.5) / 119;
    m[y * w + x] = Math.max(0, Math.min(1, (0.3 - r) * 60 + 0.5)) * (hole ? Math.max(0, Math.min(1, (r - 0.1) * 60 + 0.5)) : 1);
    depth[y * w + x] = 0.7 * Math.max(0, Math.min(1, (0.31 - r) * 40));
  }
  return [{ w, h, data: depth }, { w, h, data: m }];
}
test('mirrored back: a full closed object, the same on both sides, round, its seam on the outline', () => {
  for (const hole of [false, true]) for (const res of [24, 60, 97, 160]) {
    const [dep, mask] = disc(hole), m = DM.build(dep, { res, back: 'mirror', body: 1, rim: 0.1, strength: 0, mask, texel: 0.01 }), c = DM.check(m), at = ' at ' + res + (hole ? ' with a hole' : '');
    assert.strictEqual(c.open, 0, 'not closed' + at);
    assert.ok(c.volume > 0, 'faces point inwards' + at);
    const [z0, z1] = range(m, 2);
    assert.ok(Math.abs(z0 + z1) < 1e-6, 'front and back are not mirrored' + at);
    // (a disc, compact, comes out nearly a ball: 0.8 to 1.05 of its radius high; a ring 0.2 wide about as deep as wide, flatter)
    assert.ok(hole ? z1 > 0.045 && z1 < 0.12 : z1 > 0.24 && z1 < 0.315, 'height ' + z1 + at);
    const R = [];
    for (let i = 0; i < m.pos.length; i += 3) { const r = Math.hypot(m.pos[i], m.pos[i + 1]); if (r > 0.2 && m.pos[i + 2] === 0) R.push(r); }
    assert.ok(R.length > res && Math.min(...R) > 0.3 - 0.6 / res && Math.max(...R) < 0.3 + 0.6 / res, 'outline ' + Math.min(...R) + ' .. ' + Math.max(...R) + at);
    // no cliff at the seam: at 60 and up every edge is short
    if (res >= 60) {
      let long = 0;
      for (let i = 0; i < m.idx.length; i += 3) for (let e = 0; e < 3; e++) { const p = m.idx[i + e] * 3, q = m.idx[i + (e + 1) % 3] * 3; long = Math.max(long, Math.hypot(m.pos[p] - m.pos[q], m.pos[p + 1] - m.pos[q + 1], m.pos[p + 2] - m.pos[q + 2])); }
      assert.ok(long < 6.5 / res, 'an edge of ' + (long * res).toFixed(2) + ' cells' + at);
    }
  }
});
test('mirrored back: each part by its own width', () => {
  // a body (0.4 wide) with a limb (0.1 wide) below it
  const w = 120, h = 160, mask = new Float32Array(w * h), dep = new Float32Array(w * h).fill(0.6);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if ((y > 10 && y < 80 && x > 28 && x < 92) || (y >= 80 && y < 150 && x > 52 && x < 68)) mask[y * w + x] = 1;
  const m = DM.build({ w, h, data: dep }, { res: 120, back: 'mirror', strength: 0, mask: { w, h, data: mask } });
  let limb = 0, body = 0;
  for (let i = 0; i < m.pos.length; i += 3) { if (m.pos[i + 1] < -0.2 && m.pos[i + 1] > -0.4) limb = Math.max(limb, m.pos[i + 2]); if (m.pos[i + 1] > 0.1) body = Math.max(body, m.pos[i + 2]); }
  assert.ok(limb > 0.04 && limb < 0.06, 'the limb (half 0.05 wide) is ' + limb + ' deep');
  assert.ok(body > 0.1 && body < 0.18, 'the body (half 0.2 wide) is ' + body + ' deep');
});
test('smooth evens out noise', () => {
  const w = 40, h = 40, data = new Float32Array(w * h).map((_, i) => 0.5 + ((i * 7919) % 13 - 6) / 60);
  const rough = DM.build({ w, h, data }, { res: 40, smooth: 0, tear: 0 }), soft = DM.build({ w, h, data }, { res: 40, smooth: 3, tear: 0 });
  const spread = m => { const [a, b] = range(m, 2); return b - a; };
  assert.ok(spread(soft) < spread(rough) / 2);
});
test('OBJ and STL: Y up, UVs, one record per triangle; the OBJ reads back', () => {
  const m = DM.build(dome(), { res: 16, back: 'flat' });
  const obj = DM.toOBJ(m, { name: 'Dome' });
  assert.ok(/^vt /m.test(obj) && /^f \d+\/\d+ /m.test(obj));
  const back = IO.parseOBJ(obj).objects[0];
  assert.strictEqual(back.mesh.idx.length, m.idx.length);
  const stl = DM.toSTL(m);
  assert.strictEqual(stl.byteLength, 84 + (m.idx.length / 3) * 50);
  assert.strictEqual(new DataView(stl).getUint32(80, true), m.idx.length / 3);
});
test('GLB: the picture goes in as a texture with UVs (top-left origin), and the model reads back', () => {
  const m = DM.build(dome(), { res: 16 });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const o = { id: 'a', type: 'mesh', name: 'Dome', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ffffff', mesh: m };
  const buf = IO.writeGLB([o], x => x.mesh, { textureOf: () => ({ bytes: png, mime: 'image/png', doubleSided: true }) });
  const dv = new DataView(buf), jl = dv.getUint32(12, true), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  assert.strictEqual(doc.images.length, 1); assert.strictEqual(doc.images[0].mimeType, 'image/png');
  const prim = doc.meshes[0].primitives[0], mat = doc.materials[prim.material];
  assert.ok(prim.attributes.TEXCOORD_0 >= 0);
  assert.strictEqual(mat.pbrMetallicRoughness.baseColorTexture.index, 0); assert.strictEqual(mat.doubleSided, true);
  // the image bytes are in the binary chunk where its view says
  const bin = 20 + jl + 8, v = doc.bufferViews[doc.images[0].bufferView];
  assert.deepStrictEqual(Array.from(new Uint8Array(buf, bin + v.byteOffset, v.byteLength)), Array.from(png));
  // v flipped: the top row (uv v = 1 inside) is v = 0 in the file
  const tv = doc.bufferViews[doc.accessors[prim.attributes.TEXCOORD_0].bufferView], uv = new Float32Array(buf.slice(bin + tv.byteOffset, bin + tv.byteOffset + tv.byteLength));
  assert.ok(Math.abs(uv[1] - (1 - m.uv[1])) < 1e-6);
  const back = IO.parseGLB(buf).objects[0];
  assert.strictEqual(back.mesh.idx.length, m.idx.length);
  // without a texture nothing changes
  const plain = IO.writeGLB([o], x => x.mesh), pdoc = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 20, new DataView(plain).getUint32(12, true))));
  assert.ok(!pdoc.images && !pdoc.meshes[0].primitives[0].attributes.TEXCOORD_0);
});
test('solid back: a hard-surface object, closed, an even slab with upright walls, the bevel in steps, the relief whole', () => {
  const [dep, mask] = disc(false);
  for (const steps of [1, 4]) {
    const m = DM.build(dep, { res: 80, back: 'solid', body: 1, bevel: 0.4, steps, strength: 0, mask }), c = DM.check(m);
    assert.strictEqual(c.open, 0, 'not closed at ' + steps + ' steps');
    assert.ok(c.volume > 0, 'faces point inwards');
    const [z0, z1] = range(m, 2);
    assert.ok(Math.abs(z0 + z1) < 1e-6 && Math.abs(z1 - 0.06) < 1e-3, 'slab half thickness ' + z1);
    // the outline stands as a wall: points on it at both the top of the wall (0.06 - 0.048) and its foot on the back
    let wall = 0;
    for (let i = 0; i < m.pos.length; i += 3) if (Math.abs(Math.hypot(m.pos[i], m.pos[i + 1]) - 0.3) < 0.01 && Math.abs(Math.abs(m.pos[i + 2]) - 0.012) < 1e-3) wall++;
    assert.ok(wall > 40, 'no upright wall: ' + wall);
  }
  // with depth, the relief is the depth map's own, whole: a cone from 0.2 at the outline to 1 in the middle, at strength 0.5, adds about 0.4
  const cone = { w: dep.w, h: dep.h, data: dep.data.map((_, i) => { const x = i % dep.w, y = (i - x) / dep.w, r = Math.hypot(x / dep.w - 0.5, (y - dep.h / 2) / dep.w); return 0.2 + 0.8 * Math.max(0, 1 - r / 0.3); }) };
  const m = DM.build(cone, { res: 80, back: 'solid', body: 1, bevel: 0, strength: 0.5, smooth: 0, mask });
  const [, z1] = range(m, 2);
  assert.ok(z1 > 0.06 + 0.33, 'relief capped: ' + z1);
});
