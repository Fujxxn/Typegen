/* The files beside a 3D model the user dropped or picked: an FBX or OBJ names its pictures, and a web page may not look for
   them. list(model) gives the pictures, .mtl and .bin files in the model's own folder and in texture folders in or beside
   it (names only); read(path) one of them, only if a list gave it. Nothing else on the disk is reached: the model must be a
   model file that exists, and what is read must be one of the kinds listed. */
'use strict';
const fs = require('fs');
const path = require('path');

const MODEL = /\.(obj|fbx|gltf|glb)$/i, KIND = /\.(png|jpe?g|webp|avif|gif|bmp|tiff?|mtl|bin)$/i;
const FOLDER = /^(tex(ture)?s?|maps?|materials?|images?|imgs?|pictures?|source|.*\.fbm|.*[_\- ]textures?)$/i;
const MOST = 4000, BIG = 256 * 1024 * 1024;
const given = new Set();

const entries = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return []; } };
// [{ name, path, own (in the model's own folder), size }], the model's own folder first
function list(model) {
  try { if (typeof model !== 'string' || !path.isAbsolute(model) || !MODEL.test(model) || !fs.statSync(model).isFile()) return []; } catch (e) { return []; }
  const home = path.dirname(model), out = [], seen = new Set();
  const take = (dir, own, deep) => {
    if (seen.has(dir.toLowerCase())) return;
    seen.add(dir.toLowerCase());
    for (const e of entries(dir)) {
      if (out.length >= MOST) return;
      const p = path.join(dir, e.name);
      if (e.isFile() && KIND.test(e.name)) { out.push({ name: e.name, path: p, own }); given.add(p); }
      else if (e.isDirectory() && deep > 0) take(p, false, deep - 1);
    }
  };
  take(home, true, 0);
  for (const e of entries(home)) if (e.isDirectory() && FOLDER.test(e.name)) take(path.join(home, e.name), false, 2);
  const up = path.dirname(home);
  if (up !== home) for (const e of entries(up)) if (e.isDirectory() && /^(tex(ture)?s?|maps?|materials?|images?)$/i.test(e.name)) take(path.join(up, e.name), false, 2);
  return out;
}
function read(p) {
  if (!given.has(p) || !KIND.test(p)) return null;
  try { const s = fs.statSync(p); return s.isFile() && s.size <= BIG ? fs.readFileSync(p) : null; } catch (e) { return null; }
}
module.exports = { list, read };
