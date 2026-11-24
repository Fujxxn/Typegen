// Tests model-io.js (OBJ / glTF / GLB import, GLB export), with round trips through real Blender when it is installed: node --test _test/model-io.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const IO = require('../model-io.js');
const GL = require('../gl3d.js');

const BLENDER = 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe';
const hasBlender = fs.existsSync(BLENDER);

const close = (a, b, eps, what) => {
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) <= eps, `${what}: [${a}] vs [${b}]`);
};
const closeQuat = (a, b, eps, what) => {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  close(d < 0 ? a.map(v => -v) : a, b, eps, what);
};
const hexDiff = (a, b) => Math.max(...[1, 3, 5].map(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
const meshOf = o => o.mesh ? o.mesh : GL.mesh(o.type);
function qApply(q, p) {
  const [x, y, z, w] = q, [px, py, pz] = p;
  const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px);
  return [px + w * tx + (y * tz - z * ty), py + w * ty + (z * tx - x * tz), pz + w * tz + (x * ty - y * tx)];
}
function worldBounds(o) {
  const m = meshOf(o), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < m.pos.length; k += 3) {
    const r = qApply(o.rot, [m.pos[k] * o.scale[0], m.pos[k + 1] * o.scale[1], m.pos[k + 2] * o.scale[2]]);
    for (let a = 0; a < 3; a++) { const v = r[a] + o.pos[a]; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
  }
  return [lo, hi];
}
function localDims(o) {
  const m = meshOf(o), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < m.pos.length; k += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.pos[k + a]); hi[a] = Math.max(hi[a], m.pos[k + a]); }
  return [0, 1, 2].map(a => (hi[a] - lo[a]) * Math.abs(o.scale[a]));
}
function axisAngle(axis, ang) {
  const l = Math.hypot(...axis), s = Math.sin(ang / 2);
  return [axis[0] / l * s, axis[1] / l * s, axis[2] / l * s, Math.cos(ang / 2)];
}
function runBlender(script) {
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '--python-expr', script], { encoding: 'utf8', timeout: 180000, maxBuffer: 64 << 20 });
  const line = (r.stdout || '').split(/\r?\n/).find(s => s.startsWith('JSON:'));
  assert.ok(line, 'Blender printed no result:\n' + (r.stdout || '').slice(-2000) + (r.stderr || '').slice(-2000));
  return JSON.parse(line.slice(5));
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tg-modelio-'));
const py = s => JSON.stringify(s.replace(/\\/g, '/'));

const REPORT = `
import bpy, json
def principled(o):
    for slot in o.material_slots:
        m = slot.material
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED':
                    return list(n.inputs['Base Color'].default_value)[:3], n.inputs['Metallic'].default_value, n.inputs['Roughness'].default_value
    return None, None, None
def report():
    out = []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.context.scene.objects:
        if o.type != 'MESH': continue
        loc, rot, sca = o.matrix_world.decompose()
        ws = [o.matrix_world @ v.co for v in o.data.vertices]
        col, met, rou = principled(o)
        out.append(dict(name=o.name, loc=list(loc), rot=[rot.x, rot.y, rot.z, rot.w], scale=list(sca), dims=list(o.dimensions),
            lo=[min(p[i] for p in ws) for i in range(3)], hi=[max(p[i] for p in ws) for i in range(3)], color=col, metal=met, rough=rou))
    return out
`;

/* ---------------- without Blender ---------------- */
test('OBJ: cube with usemtl, Blender axes, triangulated, normals', () => {
  const mtl = 'newmtl Red\nKd 1 0 0\nNs 250\n';
  const obj = [
    'mtllib c.mtl', 'o Box',
    'v -1 -1 1', 'v 1 -1 1', 'v 1 1 1', 'v -1 1 1', 'v -1 -1 -3', 'v 1 -1 -3', 'v 1 1 -3', 'v -1 1 -3',
    'vn 0 0 1', 'usemtl Red',
    'f 1//1 2//1 3//1 4//1', 'f 8 7 6 5', 'f 4 3 7 8', 'f 5 6 2 1', 'f 2 6 7 3', 'f 5 1 4 8',
    'o Tri', 'v 0 5 0', 'v 1 5 0', 'v 0 6 0', 'f -3 -2 -1',
  ].join('\n');
  const { objects } = IO.parseOBJ(obj, mtl);
  assert.strictEqual(objects.length, 2);
  const [box, tri] = objects;
  assert.strictEqual(box.name, 'Box');
  assert.strictEqual(box.type, 'mesh');
  assert.strictEqual(box.color, '#ff0000');
  close([box.rough], [0.5], 1e-9, 'rough from Ns');
  assert.strictEqual(box.mesh.idx.length, 6 * 2 * 3);
  const [lo, hi] = worldBounds(box);
  close(lo, [-1, -1, -1], 1e-9, 'box lo (file z 1..-3 is Blender y -1..3)');
  close(hi, [1, 3, 1], 1e-9, 'box hi');
  close(box.mesh.nrm.slice(0, 3), [0, -1, 0], 1e-9, 'file +Z normal is Blender -Y');
  for (let k = 0; k < box.mesh.nrm.length; k += 3) close([Math.hypot(...box.mesh.nrm.slice(k, k + 3))], [1], 1e-6, 'unit normal');
  assert.strictEqual(tri.mesh.idx.length, 3);
  close(tri.mesh.pos.slice(0, 3), [0, 0, 5], 1e-9, 'negative indices');
});

test('GLB: write then read gives the same scene', () => {
  const scene = [
    { id: 'a', type: 'cube', name: 'Box', pos: [1, 2, 3], rot: axisAngle([1, 2, 0.5], 0.7), scale: [1.5, 0.5, 2], color: '#3366cc', rough: 0.3, metal: 0.8 },
    { id: 'b', type: 'torus', name: 'Ring', pos: [-2, 0, 1], rot: [0, 0, 0, 1], scale: [0.75, 0.75, 0.75], color: '#ff8000', rough: 0.6, metal: 0 },
  ];
  const buf = IO.writeGLB(scene, meshOf);
  assert.strictEqual(buf.byteLength % 4, 0);
  const { objects } = IO.parseGLB(buf);
  assert.deepStrictEqual(objects.map(o => o.name), ['Box', 'Ring']);
  objects.forEach((o, i) => {
    const s = scene[i];
    close(o.pos, s.pos, 1e-5, 'pos'); closeQuat(o.rot, s.rot, 1e-5, 'rot'); close(o.scale, s.scale, 1e-5, 'scale');
    assert.ok(hexDiff(o.color, s.color) <= 1, o.color + ' vs ' + s.color);
    close([o.rough, o.metal], [s.rough, s.metal], 1e-6, 'rough/metal');
    close(o.mesh.pos, Array.from(meshOf(s).pos), 1e-6, 'vertices');
  });
});

test('glTF: hierarchy flattened, data: buffers, shear baked', () => {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const uri = 'data:application/octet-stream;base64,' + Buffer.from(pos.buffer).toString('base64');
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 2] }],
    nodes: [{ name: 'Parent', translation: [0, 1, 0], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], children: [1] }, { name: 'Child', mesh: 0, translation: [0, 0, 2] },
      { name: 'Sheared', mesh: 0, matrix: [1, 0, 0, 0, 0.5, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    bufferViews: [{ buffer: 0, byteLength: 36 }], buffers: [{ byteLength: 36, uri }],
  };
  const { objects } = IO.parseGLTF(json);
  assert.deepStrictEqual(objects.map(o => o.name), ['Child', 'Sheared']);
  close(objects[0].pos, [2, 0, 1], 1e-6, 'child world location (glTF (2,1,0) in Z up)');
  const sh = objects[1];
  close(sh.pos.concat(sh.scale), [0, 0, 0, 1, 1, 1], 0, 'baked keeps identity TRS');
  close(sh.mesh.pos.slice(6, 9), [0.5, 0, 1], 1e-6, 'sheared vertex');
});

/* ---------------- with Blender ---------------- */
test('Blender imports our GLB the way we wrote it', { skip: !hasBlender && 'Blender 5.2 not installed' }, () => {
  const dir = tmp();
  try {
    const scene = [
      { id: 'a', type: 'cube', name: 'Box', pos: [1, 2, 3], rot: axisAngle([1, 2, 0.5], 0.7), scale: [1.5, 0.5, 2], color: '#3366cc', rough: 0.3, metal: 0.8 },
      { id: 'b', type: 'sphere', name: 'Ball', pos: [-2, 0.5, 1], rot: axisAngle([0, 0, 1], 1.2), scale: [0.75, 0.75, 0.75], color: '#ff8000', rough: 0.6, metal: 0 },
    ];
    const file = path.join(dir, 'ours.glb');
    fs.writeFileSync(file, Buffer.from(IO.writeGLB(scene, meshOf)));
    const res = runBlender(REPORT + `
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.import_scene.gltf(filepath=${py(file)})
print('JSON:' + json.dumps(report()))
`);
    assert.deepStrictEqual(res.map(o => o.name).sort(), ['Ball', 'Box']);
    for (const s of scene) {
      const b = res.find(o => o.name === s.name);
      close(b.loc, s.pos, 1e-4, s.name + ' location');
      closeQuat(b.rot, s.rot, 1e-4, s.name + ' rotation');
      close(b.scale, s.scale, 1e-4, s.name + ' scale');
      close(b.dims, localDims(s), 1e-4, s.name + ' dimensions');
      assert.ok(hexDiff(IO.hexFromLinear(b.color), s.color) <= 1, s.name + ' colour ' + IO.hexFromLinear(b.color));
      close([b.metal, b.rough], [s.metal, s.rough], 1e-4, s.name + ' metal/rough');
      const [lo, hi] = worldBounds(s);
      close(b.lo.concat(b.hi), lo.concat(hi), 1e-4, s.name + ' world bounds');
      console.log(`  Blender ${s.name}: loc ${b.loc.map(v => v.toFixed(4))} dims ${b.dims.map(v => v.toFixed(4))} colour ${IO.hexFromLinear(b.color)} (ours ${s.color})`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Blender exports GLB and OBJ that we read in place', { skip: !hasBlender && 'Blender 5.2 not installed' }, () => {
  const dir = tmp();
  try {
    const glb = path.join(dir, 'theirs.glb'), obj = path.join(dir, 'theirs.obj');
    const res = runBlender(REPORT + `
import math
cube = bpy.data.objects['Cube']
cube.location = (1, -2, 0.5)
cube.rotation_euler = (0.3, 0.2, 1.1)
cube.scale = (1, 2, 0.5)
bsdf = [n for n in cube.active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
bsdf.inputs['Base Color'].default_value = (0.2, 0.5, 0.1, 1)
bsdf.inputs['Roughness'].default_value = 0.4
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.8, location=(3, 1, 2))
ball = bpy.context.active_object
ball.name = 'Ball'
ball.rotation_euler = (0, 0, 0.5)
red = bpy.data.materials.new('Red')
red.use_nodes = True
b2 = [n for n in red.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
b2.inputs['Base Color'].default_value = (1, 0, 0, 1)
b2.inputs['Metallic'].default_value = 0.25
b2.inputs['Roughness'].default_value = 0.7
ball.data.materials.append(red)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=${py(glb)}, export_format='GLB')
bpy.ops.wm.obj_export(filepath=${py(obj)})
print('JSON:' + json.dumps(report()))
`);
    assert.deepStrictEqual(res.map(o => o.name).sort(), ['Ball', 'Cube']);
    const g = IO.parseGLB(fs.readFileSync(glb)).objects;
    const objText = fs.readFileSync(obj, 'utf8'), mtl = fs.readFileSync(obj.replace(/\.obj$/, '.mtl'), 'utf8');
    const o = IO.parseOBJ(objText, mtl).objects;
    assert.deepStrictEqual(g.map(x => x.name).sort(), ['Ball', 'Cube']);
    assert.deepStrictEqual(o.map(x => x.name).sort(), ['Ball', 'Cube']);
    for (const b of res) {
      const og = g.find(x => x.name === b.name), oo = o.find(x => x.name === b.name);
      close(og.pos, b.loc, 1e-4, b.name + ' GLB location');
      closeQuat(og.rot, b.rot, 1e-4, b.name + ' GLB rotation');
      close(og.scale, b.scale, 1e-4, b.name + ' GLB scale');
      for (const [x, kind] of [[og, 'GLB'], [oo, 'OBJ']]) {
        const [lo, hi] = worldBounds(x);
        close(lo.concat(hi), b.lo.concat(b.hi), 1e-4, `${b.name} ${kind} world bounds`);
        assert.ok(hexDiff(x.color, IO.hexFromLinear(b.color)) <= 1, `${b.name} ${kind} colour ${x.color} vs ${IO.hexFromLinear(b.color)}`);
      }
      close([og.metal, og.rough], [b.metal, b.rough], 1e-4, b.name + ' GLB metal/rough');
      close([oo.rough, oo.metal], [b.rough, b.metal], 0.02, b.name + ' OBJ roughness/metal');
      console.log(`  ${b.name}: Blender bounds ${b.lo.map(v => v.toFixed(4))} .. ${b.hi.map(v => v.toFixed(4))}; GLB ${worldBounds(og).flat().map(v => v.toFixed(4))}; OBJ ${worldBounds(oo).flat().map(v => v.toFixed(4))}; colour ${og.color} / ${oo.color}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// see-through and pictures (FBX import plan, Task 2)
const QUAD = { pos: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2, 0, 2, 3], uv: [0, 0, 1, 0, 1, 1, 0, 1] };
const PNG2 = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwHwyBNAMDACnmA/2JzYvPAAAAAElFTkSuQmCC', 'base64'));
const glbJson = buf => { const u8 = new Uint8Array(buf), dv = new DataView(buf), len = dv.getUint32(12, true); return JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + len))); };

test('glb alpha round trip', () => {
  const o = { type: 'mesh', name: 'Glass', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#88ccff', rough: 0.1, metal: 0, alpha: 0.35, mesh: QUAD };
  const buf = IO.writeGLB([o], x => x.mesh);
  assert.strictEqual(glbJson(buf).materials[0].alphaMode, 'BLEND');
  const back = IO.parseGLB(buf).objects[0];
  assert.ok(Math.abs(back.alpha - 0.35) < 1e-6, 'alpha ' + back.alpha);
});

test('glb texture round trip', () => {
  const o = { type: 'mesh', name: 'Pic', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ffffff', mesh: QUAD };
  const buf = IO.writeGLB([o], x => x.mesh, { textureOf: () => ({ bytes: PNG2, mime: 'image/png', name: 'two.png' }) });
  const r = IO.parseGLB(buf);
  assert.strictEqual(r.objects[0].tex, 0);
  assert.deepStrictEqual([...r.textures[0].bytes], [...PNG2]);
  assert.strictEqual(r.textures[0].mime, 'image/png');
  // the uv of corner (0,0) is still (0,0) after the round trip (v flipped on write and read)
  const m = r.objects[0].mesh, i = [0, 1, 2, 3].find(k => Math.abs(m.pos[k * 3]) < 1e-6 && Math.abs(m.pos[k * 3 + 1]) < 1e-6 && Math.abs(m.pos[k * 3 + 2]) < 1e-6);
  assert.deepStrictEqual([m.uv[i * 2], m.uv[i * 2 + 1]].map(v => +v.toFixed(6)), [0, 0]);
});

test('glb of an opaque object has no alphaMode and no images', () => {
  const o = { type: 'mesh', name: 'Solid', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ff0000', mesh: QUAD };
  const j = glbJson(IO.writeGLB([o], x => x.mesh));
  assert.strictEqual(j.materials[0].alphaMode, undefined);
  assert.strictEqual(j.images, undefined);
  assert.strictEqual(IO.parseGLB(IO.writeGLB([o], x => x.mesh)).objects[0].alpha, undefined);
});

test('OBJ: UVs, pictures and see-through from the MTL, a part per material', () => {
  const mtl = 'newmtl red\nKd 1 0 0\nmap_Kd -s 1 1 1 tex/Red Wall.png\nnorm red_normal.png\nmap_Pr red_rough.png\nd 0.5\nnewmtl blue\nKd 0 0 1\nKe 0 1 0\nmap_Ke glow.png\n';
  const obj = 'mtllib a.mtl\no Box\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nvn 0 0 1\nusemtl red\nf 1/1/1 2/2/1 3/3/1\nusemtl blue\nf 1/1/1 3/3/1 4/4/1\nusemtl red\nf 2/2/1 3/3/1 4/4/1\n';
  const r = IO.parseOBJ(obj, mtl, { name: 'x' });
  assert.strictEqual(r.objects.length, 2);
  const [a, b] = r.objects;
  assert.strictEqual(a.mesh.idx.length, 6); assert.strictEqual(b.mesh.idx.length, 3);
  assert.deepStrictEqual(r.textures.map(t => t.name), ['Red Wall.png', 'red_normal.png', 'red_rough.png', 'glow.png']);
  assert.strictEqual(a.tex, 0); assert.strictEqual(a.maps.normal.tex, 1); assert.deepStrictEqual(a.maps.rough, { tex: 2, ch: 'r' }); assert.strictEqual(a.rough, 1);
  assert.strictEqual(a.alpha, 0.5); assert.strictEqual(a.smooth, true);
  assert.deepStrictEqual(a.mesh.uv.slice(0, 6), [0, 0, 1, 0, 1, 1]);
  assert.strictEqual(b.maps.emit.tex, 3); assert.strictEqual(b.emissive, '#00ff00'); assert.strictEqual(b.material, 'blue');
});
test('GLB: normal, roughness, metal and emissive pictures round trip', () => {
  const png = k => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, k]), files = { base: png(1), normal: png(2), orm: png(3), emit: png(4) };
  const mesh = { pos: [0, 0, 0, 1, 0, 0, 0, 1, 0], nrm: [0, 0, 1, 0, 0, 1, 0, 0, 1], idx: [0, 1, 2], uv: [0, 0, 1, 0, 0, 1] };
  const o = { id: 'a', type: 'mesh', name: 'T', pos: [0, 0, 0], rot: [0, 0, 0, 1], scale: [1, 1, 1], color: '#ffffff', rough: 1, metal: 1, emissive: '#ffffff', mesh, image: { id: 'base' }, maps: { normal: { id: 'normal', scale: 0.5 }, rough: { id: 'orm', ch: 'g' }, metal: { id: 'orm', ch: 'b' }, emit: { id: 'emit' } } };
  const buf = IO.writeGLB([o], x => x.mesh, { textureOf: () => ({ bytes: files.base, mime: 'image/png' }), mapOf: (x, k) => x.maps[k] && { bytes: files[x.maps[k].id], mime: 'image/png' } }), r = IO.parseGLB(buf), b = r.objects[0];
  const of = i => r.textures[i].bytes[4];
  assert.strictEqual(of(b.tex), 1); assert.strictEqual(of(b.maps.normal.tex), 2); assert.strictEqual(b.maps.normal.scale, 0.5);
  assert.strictEqual(of(b.maps.rough.tex), 3); assert.strictEqual(b.maps.rough.ch, 'g'); assert.strictEqual(b.maps.metal.tex, b.maps.rough.tex); assert.strictEqual(b.maps.metal.ch, 'b');
  assert.strictEqual(of(b.maps.emit.tex), 4); assert.strictEqual(b.emissive, '#ffffff'); assert.strictEqual(r.textures.length, 4);
});
test('reduce brings a dense mesh down and keeps its shape', () => {
  const n = 200, pos = [], nrm = [], uv = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / n, t = u * Math.PI * 2, p = v * Math.PI, q = [Math.sin(p) * Math.cos(t), Math.sin(p) * Math.sin(t), Math.cos(p)]; pos.push(...q); nrm.push(...q); uv.push(u, v); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const m = IO.reduce({ pos, nrm, uv, idx }, 8000), k = m.pos.length / 3;
  assert.ok(k <= 8000 && k > 3000, 'points ' + k);
  assert.ok(m.idx.every(i => i >= 0 && i < k) && m.uv.length === k * 2 && m.nrm.length === k * 3);
  for (let i = 0; i < k; i++) { const r = Math.hypot(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); assert.ok(r > 0.97 && r < 1.001); }
  const same = { pos, nrm, uv, idx };
  assert.strictEqual(IO.reduce(same, 1e6), same);
});
