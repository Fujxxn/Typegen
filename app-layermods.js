/* Typegen app: Blender's Array, Mirror and Solidify as modifiers in a layer's Effects stack (app-stack.js, Add modifier ›
   Generate), outside 3D frames: each works on everything above it in the stack, as Blender's work on the mesh above
   them, and the ones below get its result (a Volume below an Array extrudes the whole row). Settings use Blender's names:
   Array (count, relative offset in sizes of the shape, constant offset in px at 100 %), Mirror (X / Y; the line through
   the middle of the shape, Blender's origin, or along an edge), Solidify (thickness in px at 100 %, offset: -1 inward,
   0 centred, 1 outward; the shape becomes a wall of that thickness along its edge, the outside part coloured as the
   nearest edge). Data: a stack entry { type, on, v } (cleanStackList in app.js). Shares one scope with the other app
   files: classic scripts, loaded in order by index.html (see app.js). */

/* ---------------- the three modifiers ---------------- */
const lmB = v => !!v, lmN = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const lmV2 = (v, d, lo, hi) => (Array.isArray(v) && v.length === 2 ? v.map((x, i) => lmN(x, d[i], lo, hi)) : d.slice());
const LMOD = {
  array: {
    name: 'Array', icon: '<rect x="1.5" y="5" width="4" height="6" rx=".8"/><rect x="6" y="5" width="4" height="6" rx=".8"/><rect x="10.5" y="5" width="4" height="6" rx=".8"/>',
    clean: v => (v = v || {}, { count: Math.round(lmN(v.count, 2, 1, 100)), use_relative_offset: v.use_relative_offset === undefined ? true : lmB(v.use_relative_offset),
      relative_offset_displace: lmV2(v.relative_offset_displace, [1, 0], -20, 20), use_constant_offset: lmB(v.use_constant_offset),
      constant_offset_displace: lmV2(v.constant_offset_displace, [30, 0], -5000, 5000) }),
  },
  mirror: {
    name: 'Mirror', icon: '<path d="M8 1.5v13" stroke-dasharray="1.6 1.4"/><path d="M6 4 2 8l4 4zM10 4l4 4-4 4z"/>',
    // line: 'centre' / 'start' / 'end' of the shape, 'board' the middle of its artboard, 'line' a line drawn on the canvas
    // (at: [x of the upright line, y of the level line] in design units)
    clean: v => (v = v || {}, { use_axis: Array.isArray(v.use_axis) && v.use_axis.length === 2 ? v.use_axis.map(lmB) : [true, false],
      line: ['centre', 'start', 'end', 'board', 'line'].includes(v.line) ? v.line : 'centre',
      at: Array.isArray(v.at) && v.at.length === 2 ? v.at.map(x => (Number.isFinite(+x) && x !== null ? +x : null)) : [null, null] }),
  },
  solidify: {
    name: 'Solidify', icon: '<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><rect x="5.5" y="5.5" width="5" height="5" rx="1"/>',
    clean: v => (v = v || {}, { thickness: lmN(v.thickness, 8, 0.25, 2000), offset: lmN(v.offset, -1, -1, 1) }),
  },
  grain: {
    name: 'Grain',
    words: 'graphite pencil noise film texture paper dust stipple gradient color coloured speckles',
    icon: '<circle cx="4" cy="4" r=".65"/><circle cx="10" cy="3" r=".75"/><circle cx="7" cy="7" r="1"/><circle cx="12" cy="9" r=".6"/><circle cx="3" cy="11" r=".8"/><circle cx="9" cy="13" r=".75"/>',
    clean: v => lmGrainClean(v),
    reach: v => v.pattern === 'graphite' && !lmGrainIsPlainGraphite(v) ? TGMaterial.padFor({ type: 'graphite' }, 0) : 0,
    pass: lmGrainPass,
    key: (l, v, k, t) => lmGrainPixelPoints(v, l, t)?.flat().map(n => n.toFixed(2)).join(',') || '',
    rows: lmGrainRows,
  },
  ascii: {
    name: 'ASCII',
    words: 'binary digits typography characters symbols halftone raster pixel text overlay mosaic image tiles',
    icon: '<rect x="2" y="3" width="5" height="10" rx="2.5"/><path d="m9 6 3-3v10m-2 0h4"/>',
    clean: lmAsciiClean,
    reach: v => v.opacity ? v.cell / Z100 : 0,
    key: (l, v, k, t) => lmAsciiGrid(v, k, t).slice(0, v.shuffle ? 5 : 3).join(','),
    pass: lmAscii,
    rows: lmAsciiRows,
  },
  fractalGlass: {
    name: 'Fractal Glass',
    words: 'ribbed fluted reeded glass refraction prism lens flutes strips slices repeat distortion',
    icon: '<path d="M3 4v8m3-10v12m4-11v10m3-8v6M2 8l2-1m1 2 2-3m2 4 2-4m1 3 2-1"/>',
    clean: lmGlassClean,
    reach: v => (v.strength && (v.refraction || v.stretch) ? ((v.refraction + v.stretch) * v.strength + 2) / Z100 : 0),
    pass: lmFractalGlass,
    rows: lmGlassRows,
  },
};
const lmodOf = type => (Object.prototype.hasOwnProperty.call(LMOD, type) ? LMOD[type] : null);
const lmodNew = type => ({ type, on: true, v: LMOD[type].clean() });

/* ----- ASCII ----- */
const LM_ASCII_IMAGE_SIZE = 32;
const LM_ASCII_IMAGE_LIMIT = 8;
const LM_ASCII_IMAGE_BYTES = LM_ASCII_IMAGE_SIZE ** 2 * 4;

function lmAsciiCharacters(text) {
  const characters = typeof Intl.Segmenter === 'function'
    ? Array.from(new Intl.Segmenter().segment(text), item => item.segment) : Array.from(text);
  return characters.filter(ch => /\S/u.test(ch)).slice(0, 32);
}

function lmAsciiClean(v) {
  const text = typeof v?.characters === 'string' ? v.characters.slice(0, 256) : '10';
  // Carry small RGBA tiles inside the modifier so project reloads and exports can draw them synchronously.
  const tiles = (Array.isArray(v?.tiles) ? v.tiles.slice(0, LM_ASCII_IMAGE_LIMIT) : []).filter(tile =>
    typeof tile?.pixels === 'string' && tile.pixels.length === Math.ceil(LM_ASCII_IMAGE_BYTES / 3) * 4
    && /^[A-Za-z0-9+/]+==$/.test(tile.pixels)).map(tile => ({
    name: typeof tile.name === 'string' ? tile.name.slice(0, 80) : 'Image', pixels: tile.pixels,
  }));
  return {
    cell: lmN(v?.cell ?? 18, 18, 4, 120),
    tightness: lmN(v?.tightness ?? 0, 0, 0, Infinity),
    cutoff: lmN(v?.cutoff ?? 0.12, 0.12, 0, 1),
    split: lmN(v?.split ?? 0.46, 0.46, 0, 1),
    opacity: lmN(v?.opacity ?? 1, 1, 0, 1),
    source: lmN(v?.source ?? 0.72, 0.72, 0, 1),
    color: typeof v?.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : '#000000',
    characters: /\S/u.test(text) ? text : '10', tiles,
    images: v?.images === true, rebuild: v?.rebuild === true, shuffle: v?.shuffle === true,
    seed: Math.round(lmN(v?.seed ?? 1, 1, 0, Infinity)),
    size: lmN(v?.size ?? 1, 1, 0.25, 1),
  };
}

async function lmAsciiReadTile(file) {
  const image = await createImageBitmap(file);
  try {
    const size = LM_ASCII_IMAGE_SIZE, c = stkCanvas(size, size), g = c.getContext('2d');
    const scale = size / Math.max(image.width, image.height), w = image.width * scale, h = image.height * scale;
    g.drawImage(image, (size - w) / 2, (size - h) / 2, w, h);
    const pixels = g.getImageData(0, 0, size, size).data;
    return { name: file.name.slice(0, 80), pixels: btoa(String.fromCharCode(...pixels)) };
  } finally { image.close(); }
}

function lmAsciiTilePixels(tile) {
  return Uint8ClampedArray.from(atob(tile.pixels), ch => ch.charCodeAt(0));
}

function lmAsciiImageRows(v, { current, redo }) {
  const file = mk('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  const add = mk('button', { type: 'button', textContent: `Add images (${v.tiles.length}/${LM_ASCII_IMAGE_LIMIT})`, disabled: v.tiles.length >= LM_ASCII_IMAGE_LIMIT });
  add.onclick = e => { e.stopPropagation(); file.click(); };
  file.onchange = async () => {
    const files = Array.from(file.files).slice(0, LM_ASCII_IMAGE_LIMIT - v.tiles.length);
    file.value = '';
    if (!files.length) return;
    const owner = font.design;
    const results = await Promise.allSettled(files.map(lmAsciiReadTile));
    const latest = owner === font.design && current();
    if (!latest) return;
    const tiles = results.filter(result => result.status === 'fulfilled').map(result => result.value)
      .slice(0, LM_ASCII_IMAGE_LIMIT - latest.tiles.length);
    if (tiles.length) { checkpoint(); latest.tiles.push(...tiles); redo(); }
    if (results.some(result => result.status === 'rejected')) toast('Some images could not be opened');
  };
  return [pRow('stipple', 'Image seeds', mk('div', { className: 'stk-ascii-tiles' }, add, file)), ...v.tiles.map((tile, i) => {
    const preview = stkFrom(lmAsciiTilePixels(tile), LM_ASCII_IMAGE_SIZE, LM_ASCII_IMAGE_SIZE);
    preview.title = tile.name;
    const button = (label, text, disabled, edit) => {
      const b = mk('button', { type: 'button', title: label, textContent: text, disabled });
      b.setAttribute('aria-label', label);
      b.onclick = e => { e.stopPropagation(); checkpoint(); edit(); redo(); };
      return b;
    };
    const move = j => { [v.tiles[i], v.tiles[j]] = [v.tiles[j], v.tiles[i]]; };
    return pRow('stipple', `Image ${i + 1}: ${tile.name}`, mk('div', { className: 'stk-ascii-tiles' }, preview,
      button(`Move ${tile.name} earlier`, '↑', !i, () => move(i - 1)),
      button(`Move ${tile.name} later`, '↓', i === v.tiles.length - 1, () => move(i + 1)),
      button(`Remove ${tile.name}`, '×', false, () => v.tiles.splice(i, 1))));
  })];
}

function lmAsciiRows(v, controls) {
  const { live, redo } = controls, pct = x => Math.round(x * 100) + '%';
  const set = (key, x) => { v[key] = x; live(); };
  const row = (icon, title, key, lo, hi, step, fmt = pct) => pSlider(icon, title, lo, hi, step, () => v[key], x => set(key, x), fmt);
  const select = (title, key, options) => pSelect('stipple', title, options, () => String(v[key]), x => set(key, x === 'true'));
  const input = mk('input', { type: 'text', value: v.characters, maxLength: 256, spellcheck: false, title: 'Enter up to 32 characters in order from light to dark' });
  input.setAttribute('aria-label', 'Characters');
  input.onchange = () => { checkpoint(); v.characters = lmAsciiCharacters(input.value).join('') || '10'; redo(); };
  input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
  const count = v.images ? v.tiles.length : lmAsciiCharacters(v.characters).length;
  return [
    select('Output', 'rebuild', [['false', 'Overlay'], ['true', 'Rebuild image']]),
    select('Seed type', 'images', [['false', 'Characters'], ['true', 'Images']]),
    ...(v.images ? lmAsciiImageRows(v, controls) : [pRow('stipple', 'Characters: order from light to dark', input)]),
    select('Placement: reordering seeds changes their assigned tones', 'shuffle', [['false', 'By tone'], ['true', 'Seeded shuffle']]),
    ...(v.shuffle ? [row('stipple', 'Random seed', 'seed', 0, 9999, 1, String)] : []),
    row('size', 'Grid size: base spacing and tile size at 100% zoom', 'cell', 4, 120, 1, x => Math.round(x) + ' px'),
    row('size', 'Tightness: pack tiles closer without shrinking them', 'tightness', 0, Infinity, 0.01),
    row('size', 'Tile size: percentage of the base grid size', 'size', 0.25, 1, 0.01),
    ...(!v.rebuild ? [row('stipple', 'Highlight cutoff: leave brighter areas blank', 'cutoff', 0, 1, 0.01)] : []),
    ...(!v.shuffle && count === 2 ? [row('stipple', 'Tone threshold: above this darkness, use the second seed', 'split', 0, 1, 0.01)] : []),
    row('opacity', 'Tile opacity', 'opacity', 0, 1, 0.01),
    ...(!v.rebuild ? [row('opacity', 'Artwork opacity', 'source', 0, 1, 0.01)] : []),
    ...(!v.rebuild && !v.images ? [pRow('colour', 'Character color', pColor(() => v.color, x => set('color', x), 'Character color'))] : []),
  ];
}

const lmAsciiCell = (v, k) => Math.max(3, v.cell * k / Z100);
function lmAsciiGrid(v, k, t) {
  const pitch = Math.max(3, lmAsciiCell(v, k) / (1 + v.tightness));
  const at = typeof fxPassAt !== 'undefined' && fxPassAt?.t === t ? fxPassAt : null;
  if (!at) return [pitch, 0, 0, 0, 0];
  // Align to the design origin, including any offset added by earlier stack passes.
  const x = at.x0 - at.ox + (at.R[0] - t.e) * at.s, y = at.y0 - at.oy + (at.R[1] - t.f) * at.s;
  const col = Math.floor(x / pitch), row = Math.floor(y / pitch);
  return [pitch, x - col * pitch, y - row * pitch, col, row];
}

function lmAsciiImagePainter(g, tiles, size, rebuild) {
  const side = LM_ASCII_IMAGE_SIZE, pixels = tiles.map(lmAsciiTilePixels), tinted = new Map();
  const originals = rebuild ? null : pixels.map(data => stkFrom(data, side, side));
  return (i, x, y, sampleRed, sampleGreen, sampleBlue) => {
    let image = originals?.[i];
    if (rebuild) {
      // Quantize sampled colors to reuse tint tiles across nearby cells. Keep the tile's shading and alpha.
      const red = Math.round(sampleRed / 17), green = Math.round(sampleGreen / 17), blue = Math.round(sampleBlue / 17);
      const key = i * 4096 + red * 256 + green * 16 + blue;
      image = tinted.get(key);
      if (!image) {
        const data = pixels[i].slice();
        const rr = red * 17, gg = green * 17, bb = blue * 17;
        for (let j = 0; j < data.length; j += 4) {
          const light = (0.2126 * data[j] + 0.7152 * data[j + 1] + 0.0722 * data[j + 2]) / 255;
          data[j] = 0.78 * rr + light * (0.10 * rr + 30.6);
          data[j + 1] = 0.78 * gg + light * (0.10 * gg + 30.6);
          data[j + 2] = 0.78 * bb + light * (0.10 * bb + 30.6);
        }
        image = stkFrom(data, side, side);
        tinted.set(key, image);
        if (tinted.size > 192) tinted.delete(tinted.keys().next().value);
      }
    }
    g.drawImage(image, x - size / 2, y - size / 2, size, size);
  };
}

function lmAscii(data, w, h, v, k, t) {
  const source = v.rebuild ? 0 : v.source;
  const seeds = v.images ? v.tiles : lmAsciiCharacters(v.characters);
  const [pitch, phaseX, phaseY, firstCol, firstRow] = lmAsciiGrid(v, k, t);
  const baseCell = lmAsciiCell(v, k);
  const hasTiles = v.opacity && seeds.length, pad = hasTiles ? Math.ceil(baseCell) : 0;
  if (!hasTiles && source === 1) return { canvas: stkFrom(data, w, h), ox: 0, oy: 0 };
  const canvas = stkCanvas(w + 2 * pad, h + 2 * pad), g = canvas.getContext('2d');
  if (source) {
    g.globalAlpha = source;
    g.drawImage(stkFrom(data, w, h), pad, pad);
  }
  if (!hasTiles) return { canvas, ox: pad, oy: pad };

  g.globalAlpha = v.opacity;
  g.fillStyle = v.color;
  const size = baseCell * v.size;
  g.font = `600 ${size}px monospace`;
  g.textAlign = 'center';
  const baselines = v.images ? null : seeds.map(ch => {
    const metrics = g.measureText(ch);
    return (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  });
  const drawImage = v.images ? lmAsciiImagePainter(g, seeds, size, v.rebuild) : null;
  const cutoff = v.rebuild ? 0 : v.cutoff;
  for (let y = -phaseY, gy = firstRow; y < h; y += pitch, gy++) {
    const top = Math.max(0, Math.round(y)), bottom = Math.min(h, Math.round(y + pitch));
    for (let x = -phaseX, gx = firstCol; x < w; x += pitch, gx++) {
      const left = Math.max(0, Math.round(x)), right = Math.min(w, Math.round(x + pitch));
      if (left >= right || top >= bottom) continue;
      let total = 0, peak = 0, coverage = 0, peakAlpha = 0, red = 0, green = 0, blue = 0;
      for (let row = top; row < bottom; row++) {
        for (let i = (row * w + left) * 4, end = (row * w + right) * 4; i < end; i += 4) {
          const alpha = data[i + 3];
          if (!alpha) continue;
          if (v.rebuild) {
            coverage += alpha;
            peakAlpha = Math.max(peakAlpha, alpha);
            red += data[i] * alpha;
            green += data[i + 1] * alpha;
            blue += data[i + 2] * alpha;
          } else {
            const luma = (2126 * data[i] + 7152 * data[i + 1] + 722 * data[i + 2]) / 10000;
            const tone = (255 - luma) * alpha / (255 * 255);
            total += tone;
            peak = Math.max(peak, tone);
          }
        }
      }
      const area = (right - left) * (bottom - top);
      // A little peak weight retains narrow details that would disappear in the cell average.
      let tone = 0.75 * total / area + 0.25 * peak;
      if (v.rebuild) {
        if (!coverage) continue;
        red = Math.round(red / coverage); green = Math.round(green / coverage); blue = Math.round(blue / coverage);
        tone = 1 - (2126 * red + 7152 * green + 722 * blue) / (255 * 10000);
        g.globalAlpha = v.opacity * (0.80 * coverage / area + 0.20 * peakAlpha) / 255;
        if (!v.images) g.fillStyle = `rgb(${red},${green},${blue})`;
      } else if (tone <= cutoff) continue;

      let i = 0;
      if (v.shuffle) i = Math.floor(lbHash(gx, gy, v.seed) * seeds.length);
      else if (seeds.length === 2) i = Number(tone >= v.split);
      else i = Math.min(seeds.length - 1, Math.floor((tone - cutoff) / (1 - cutoff) * seeds.length));
      const cx = x + pitch / 2 + pad, cy = y + pitch / 2 + pad;
      if (drawImage) drawImage(i, cx, cy, red, green, blue);
      else g.fillText(seeds[i], cx, cy + baselines[i], size);
    }
  }
  return { canvas, ox: pad, oy: pad };
}

/* ----- Fractal Glass ----- */
const LM_GLASS_DEFAULT = { width: 32, refraction: 32, stretch: 68, variation: 0.65, strength: 1, angle: 0, profile: 'rounded', bend: 0, taper: 1 };
const LM_GLASS_LOOKS = {
  Reeded: LM_GLASS_DEFAULT,
  Fine: { ...LM_GLASS_DEFAULT, width: 12, refraction: 10, stretch: 6, variation: 0.12, taper: 0 },
  Prism: { ...LM_GLASS_DEFAULT, width: 46, refraction: 43, stretch: 18, variation: 0.25, angle: 45, profile: 'mirrored' },
  Ripple: { ...LM_GLASS_DEFAULT, width: 30, refraction: 21, stretch: 31, variation: 0.22, angle: 90, bend: 0.9, taper: 0.3 },
};
const LM_GLASS_PROFILES = [['rounded', 'Rounded'], ['stepped', 'Stepped'], ['mirrored', 'Mirrored']];
const LM_GLASS_DIRECTIONS = [['0', 'Vertical'], ['90', 'Horizontal'], ['45', 'Diagonal 45°'], ['-45', 'Diagonal −45°']];
const LM_GLASS_PREVIEWS = new Map();
let lmGlassAdvancedOpen = false;

function lmGlassClean(v) {
  const n = (key, lo, hi) => lmN(v?.[key] ?? LM_GLASS_DEFAULT[key], LM_GLASS_DEFAULT[key], lo, hi);
  return {
    width: n('width', 4, 240), refraction: n('refraction', 0, 240), stretch: n('stretch', 0, 400),
    variation: n('variation', 0, 1), strength: n('strength', 0, 2), angle: n('angle', -Infinity, Infinity),
    profile: LM_GLASS_PROFILES.some(([id]) => id === v?.profile) ? v.profile : LM_GLASS_DEFAULT.profile,
    bend: n('bend', -1, 1), taper: n('taper', 0, 1),
    seed: Math.round(lmN(v?.seed ?? 23, 23, 0, Infinity)),
  };
}

function lmGlassPreview(name, look) {
  let preview = LM_GLASS_PREVIEWS.get(name);
  if (!preview) {
    const sample = thumbSample('word'), frame = thumbPass(sample, { type: 'fractalGlass', on: true, v: lmGlassClean(look) });
    preview = stkCanvas(120, 72);
    const g = preview.getContext('2d'), scale = 0.51;
    g.imageSmoothingQuality = 'high';
    const { canvas, ox, oy } = frame || { canvas: sample.canvas, ox: 0, oy: 0 };
    g.drawImage(canvas, (preview.width - sample.w * scale) / 2 - ox * scale,
      (preview.height - sample.h * scale) / 2 - oy * scale, canvas.width * scale, canvas.height * scale);
    LM_GLASS_PREVIEWS.set(name, preview);
  }
  const copy = stkCanvas(preview.width, preview.height);
  copy.getContext('2d').drawImage(preview, 0, 0);
  copy.setAttribute('aria-hidden', 'true');
  return copy;
}

function lmGlassRows(v, { live, redo }) {
  const presets = mk('div', { className: 'stk-glass-looks' });
  presets.setAttribute('role', 'group');
  presets.setAttribute('aria-label', 'Glass presets');
  const matches = look => Object.keys(look).every(key => look[key] === v[key]);
  const syncPresets = () => {
    for (const button of presets.children) button.setAttribute('aria-pressed', String(matches(LM_GLASS_LOOKS[button.dataset.look])));
  };
  for (const [name, look] of Object.entries(LM_GLASS_LOOKS)) {
    const button = mk('button', { type: 'button' }, lmGlassPreview(name, look), mk('span', { textContent: name }));
    button.dataset.look = name;
    button.onclick = e => {
      e.stopPropagation();
      if (matches(look)) return;
      checkpoint();
      Object.assign(v, look);
      redo();
      stkPop.querySelector(`[data-look="${name}"]`)?.focus({ preventScroll: true });
    };
    presets.append(button);
  }
  syncPresets();

  const directionOf = () => LM_GLASS_DIRECTIONS.some(([key]) => +key === v.angle) ? String(v.angle) : 'custom';
  const direction = pSelect('turns', 'Direction', [...LM_GLASS_DIRECTIONS, ['custom', 'Custom angle']],
    directionOf, x => { v.angle = +x; live(); });
  const directionSelect = direction.querySelector('select');
  directionSelect.lastElementChild.disabled = true;
  const set = (key, x) => {
    v[key] = x;
    if (key === 'angle') directionSelect.value = directionOf();
    syncPresets();
    live();
  };
  const row = (icon, title, key, lo, hi, step, fmt) => pSlider(icon, title, lo, hi, step, () => v[key], x => set(key, x), fmt);
  const px = x => Math.round(x) + ' px', percent = x => Math.round(x * 100) + '%';
  const seed = pNum('Seed', 'Pattern seed', () => v.seed, x => {
    set('seed', Math.round(lmN(x, 23, 0, Infinity)));
    seed.querySelector('input').value = v.seed;
  });
  const shuffle = pAction('reset', 'Shuffle rib pattern', () => {
    checkpoint(); set('seed', (v.seed + 1 + Math.floor(Math.random() * 9999)) % 10000);
    seed.querySelector('input').value = v.seed; propDone();
  });
  shuffle.dataset.label = 'Shuffle';
  shuffle.addEventListener('click', e => e.stopPropagation());
  const advanced = mk('details', { className: 'stk-group', open: lmGlassAdvancedOpen },
    mk('summary', { textContent: 'Advanced' }),
    pSelect('width', 'Lens shape', LM_GLASS_PROFILES, () => v.profile, x => set('profile', x)),
    row('turns', 'Angle: tilt the ribs relative to the layer', 'angle', -Infinity, Infinity, 1, x => Math.round(x) + '°'),
    row('width', 'Refraction: how far adjacent ribs repeat the same details', 'refraction', 0, 240, 1, px),
    row('size', 'Stretch: how far the ribs lengthen the layer', 'stretch', 0, 400, 1, px),
    row('size', 'Taper: concentrate the stretch at the centre', 'taper', 0, 1, 0.01, percent),
    row('turns', 'Bend: curve the ribs to either side', 'bend', -1, 1, 0.01, percent),
    row('stipple', 'Variation: uneven rib widths and offsets', 'variation', 0, 1, 0.01, percent),
    pRow('stipple', 'Seed', mk('div', { className: 'stk-glass-seed' }, seed, shuffle)));
  advanced.ontoggle = () => {
    if (!advanced.isConnected) return;
    lmGlassAdvancedOpen = advanced.open;
    stkPlace();
  };
  return [presets,
    row('opacity', 'Strength: overall amount of the glass distortion', 'strength', 0, 2, 0.01, percent),
    row('size', 'Rib width: average spacing between the glass ribs', 'width', 4, 240, 1, px),
    direction, advanced];
}

function lmFractalGlass(data, w, h, v, k, t, l) {
  const scale = k / Z100, pitch = v.width * scale;
  // Fade out ribs that fall below the render's pixel spacing.
  const strength = v.strength * Math.min(1, Math.max(0, pitch - 1)), depth = v.refraction * scale * strength;
  if (!strength || (!depth && !v.stretch)) return null;
  // A perpendicular pair keeps the lenses rectangular even when the source is skewed.
  const [[ax, ay]] = lmAxes(t, l), angle = (v.angle % 360) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle), ux = ax * cos - ay * sin, uy = ax * sin + ay * cos;
  const F = lbFrame(data, w, h, t, l, [[ux, uy], [-uy, ux]]);
  if (!F) return null;
  const lift = Math.min(v.stretch * scale * strength, F.hh * 0.45);
  const limitU = F.hw + depth + 1, limitV = F.hh + lift + 1;
  const pad = Math.max(depth * Math.abs(F.a) + lift * Math.abs(F.c), depth * Math.abs(F.b) + lift * Math.abs(F.d)) + 1;

  // Jitter the shared boundaries. Each rib samples a strip wide enough to overlap
  // its neighbour's source, so details repeat across the sharp seams.
  const edge = i => pitch * (i - 0.5 + (lbHash(i, 0, v.seed) * 2 - 1) * 0.3 * v.variation);
  const bend = v.bend * pitch * 0.75 * strength, ribLimit = limitU + Math.abs(bend);
  const first = Math.floor(-ribLimit / pitch) - 2, last = Math.ceil(ribLimit / pitch) + 2;
  const ribs = [];
  for (let i = first; i <= last; i++) {
    const lo = edge(i), hi = edge(i + 1);
    ribs.push({ lo, hi, invWidth: 1 / (hi - lo), shift: (lbHash(i, 1, v.seed) * 2 - 1) * 0.28 * v.variation });
  }
  const stretch = lift / F.hh;
  const lens = v.profile === 'mirrored' ? phase => (2 * Math.abs(phase) - 1) * 0.72
    : v.profile === 'stepped' ? phase => (phase < 0 ? -0.6 : 0.6)
      : (phase, bulge) => phase * (0.72 + 0.25 * bulge);
  return lbRemap(data, w, h, F, pad, (x, y, q) => {
    if (Math.abs(x) > limitU || Math.abs(y) > limitV) return false;
    const u = bend ? x + bend * (2 * (y / limitV) ** 2 - 1) : x;
    const i = Math.floor(u / pitch + 0.5) - first;
    let rib = ribs[i];
    if (u < rib.lo) rib = ribs[i - 1];
    else if (u >= rib.hi) rib = ribs[i + 1];
    const phase = 2 * (u - rib.lo) * rib.invWidth - 1, bulge = 1 - phase * phase;
    const centre = 1 - v.taper * (Math.abs(x) / limitU);
    q[0] = x + depth * (lens(phase, bulge) + rib.shift);
    q[1] = y / (1 + stretch * (0.12 + 0.63 * centre + 0.25 * bulge));
    return true;
  });
}

// The first Vesper Veil stroke adds the Graphite preset of Grain to the layer. Removing it stays effective on later strokes.
function veilGrainFor(st) {
  if (!designing() || !st || !st.brush) return;
  const veil = id => { const b = font.brushes.find(x => x.id === id); return !!b && b.nodes.some(n => n.type === 'thornlace'); };
  const l = G();
  const at = l && l.strokes ? l.strokes.indexOf(st) : -1;      // (pieces split off it at its corners come after it)
  if (at < 0 || !veil(st.brush) || l.strokes.slice(0, at).some(x => veil(x.brush))) return;
  const stack = stkMake(l);
  if (stack.length < STACK_MAX && !stack.some(s => s.type === 'grain' && s.v?.pattern === 'graphite')) {
    stack.push(lmodGraphiteCard()); fxRev++;
    if (at > 0 || (l.paths || []).length) toast('Vesper Veil gave the whole layer its Graphite grain. Take it off in Properties › Effects, or draw it on a layer of its own', 6000);      // (what was there changes too: never without a word)
  }
}
function lmodGraphiteCard(m = {}, on = true) {
  const base = TGMaterial.PRESETS.graphite;
  return { type: 'grain', on, v: lmGrainClean({
    ...base, ...m, pattern: 'graphite', preset: Object.keys(m).length ? 'custom' : 'graphite', colorMode: 'single',
    colorA: m.tint || base.tint, amount: 1,
  }) };
}

/* ----- modifiers that became others: an old file's cards, as what they are now (cleanStackList in app.js) ----- */
// Graphite and Graphite material cards -> Grain; Remesh, Decimate and the Triangles node -> Facets; Subdivision Surface, Weld
// and the Softer shape node -> Smooth. Remesh, Decimate, Subdivision Surface and Weld draw as before; the two nodes nearly so.
function lmodLegacy(s) {
  const v = (s && s.v) || {}, on = s.on !== false, num = (x, d) => (Number.isFinite(+x) && x !== null ? +x : d);
  switch (s && s.type) {
    case 'material': return s.m?.type === 'graphite' ? lmodGraphiteCard({ ...s.m, tint: s.m.tint ?? LT.newMaterial().tint }, on) : s;
    case 'graphite': {
      const map = { tone: 'tone', fade: 'fade', weight: 'weight', line: 'edgeLine', lineSize: 'edgeSize', vein: 'vein', veinSize: 'veinSize', grain: 'paper', size: 'paperSize',
        smudge: 'smudge', smudgeSize: 'smudgeSize', streak: 'streak', angle: 'streakAngle', edge: 'wear', seed: 'paperSeed' }, m = {};
      for (const k in map) if (v[k] !== undefined) m[map[k]] = v[k];
      m.gLook = v.look === 'reference' || v.look === undefined ? 'study' : v.look;
      return lmodGraphiteCard(m, on);
    }
    case 'remesh': return { type: 'facets', on, v: { style: 'blocks', size: num(v.voxel_size, 10), melt: v.mode === 'smooth' ? 1 : 0 } };
    case 'decimate': return { type: 'facets', on, v: { style: 'triangles', unit: 'shape', rel: 0.45 * (1 - Math.min(1, num(v.ratio, 0.6))) ** 1.5 } };
    case 'node-geoTriangles': { const w = num(v.size, 30), p = v.p || {}; return { type: 'facets', on, v: { style: 'triangles', size: num(p.detail, 1.5) * w * 1.6, jitter: 0.5, edge: 'shape', gap: num(p.gap, 0.15) * num(p.detail, 1.5) * w * 0.5 } }; }
    case 'subsurf': return { type: 'smooth', on, v: { soften: 1.5 * 2 ** (Math.round(num(v.levels, 2)) - 1) } };
    case 'weld': return { type: 'smooth', on, v: { soften: 0, inner: num(v.merge_threshold, 6) } };
    case 'node-geoSofter': return { type: 'smooth', on, v: { soften: num(v.size, 30) * 0.35 * num((v.p || {}).times, 2) } };
  }
  return s;
}

/* ----- shared ----- */
// the layer's own axes on the device (unit vectors): x along its width, y along its height, so a turned layer's copies
// and folds follow it, as Blender's work in the object's own space
// (a box layer's own turn / slant, tfMat, is drawn inside the layer: it is added to the view's)
function lmAxes(t, l) {
  const n = (x, y) => { const q = Math.hypot(x, y) || 1; return [x / q, y / q]; };
  const A = t ? [t.a, t.b, t.c, t.d] : [1, 0, 0, 1], m = l && isBox(l) && tfOn(l) ? tfMat(l) : [1, 0, 0, 1];
  return [n(A[0] * m[0] + A[2] * m[1], A[1] * m[0] + A[3] * m[1]), n(A[0] * m[2] + A[2] * m[3], A[1] * m[2] + A[3] * m[3])];
}
// the extent of the visible pixels of an RGBA crop along each axis: [[lo, hi] along x, [lo, hi] along y], or null
function lmExtent(data, w, h, ax) {
  const e = [[Infinity, -Infinity], [Infinity, -Infinity]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] <= 8) continue;
    for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) for (let i = 0; i < 2; i++) { const u = cx * ax[i][0] + cy * ax[i][1]; if (u < e[i][0]) e[i][0] = u; if (u > e[i][1]) e[i][1] = u; }
  }
  return e[0][0] <= e[0][1] ? e : null;
}
const LM_MOST = 36e6;      // (device pixels a pass may make)
// how far a modifier reaches past what it is given (units), from the layer's own size
function lmodReach(s, l) {
  let b = null; try { b = l && l.kind ? ownBounds(l) : null; } catch (e) { /* a guess */ }
  const ok = b && b.every(Number.isFinite), W = ok ? b[2] - b[0] : 10, H = ok ? b[3] - b[1] : 10, v = LMOD[s.type].clean(s.v);      // (a text layer not laid out yet has no size: a guess)
  if (LMOD[s.type].reach) return LMOD[s.type].reach(v, W, H);      // (the modifiers of app-layermods-blender.js)
  if (s.type === 'array') {
    const n = v.count - 1, r = v.use_relative_offset ? v.relative_offset_displace : [0, 0], c = v.use_constant_offset ? v.constant_offset_displace.map(p => p / Z100) : [0, 0];
    return n * Math.max(Math.abs(r[0] * W + c[0]), Math.abs(r[1] * H + c[1]));
  }
  if (s.type === 'mirror') {
    const at = lmMirrorAt(v, l);
    if (at && l) {      // (a fold on a line of the design: the copy lands as far past it as the shape is short of it)
      let q = null; try { q = layerBox(l); } catch (e) { /* not laid out yet */ }      // (layerBox: a drawing layer has no quad)
      if (!q || !q.every(Number.isFinite)) return Math.max(W, H);
      return Math.max(...[0, 1].map(i => (v.use_axis[i] && at[i] !== null ? Math.abs(2 * at[i] - q[i] - q[i + 2]) : 0)));
    }
    return (v.line === 'centre' ? 0.5 : 1) * Math.max(W, H);
  }
  return v.thickness / Z100 * (1 + v.offset) / 2 + 0.2;
}

// how far a pass makes its own room past what it is given: an Array, Mirror or Solidify all of its reach, a Growth past
// the first 3 units, a Volume where its 3D modifiers take the pieces past the solid's own (counted as padding, copies
// sent far off left the layer itself smaller than a pixel of its work box: nothing to make pieces of, and it stayed gone
// after the value was put back)
const lmodRoom = (s, l) => (lmodOf(s.type) ? lmodReach(s, l) : s.type === 'volume' && typeof pcReach === 'function' ? Math.max(0, pcReach(l) - volReach(s, l))
  : s.type === 'growth' ? stkLookReach(s, l) - 3 : 0);
// the part of a layer's reach that is such room (fxBoundsOf leaves it out)
const lmodStackReach = l => (l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack.reduce((r, s) => r + (s && s.on !== false ? lmodRoom(s, l) : 0), 0) : 0);

/* ----- where an Array's copies are, for selecting: the outline round them all and clicks on any copy (app-pick.js) ----- */
// the step between copies in design units, as the Array last drew it (by layer and settings); until it has drawn, a guess
// from the layer's box
const LM_STEPS = new Map();
function lmStepPut(l, v, st) {
  LM_STEPS.set(l.id + '|' + JSON.stringify(v), st);
  while (LM_STEPS.size > 200) LM_STEPS.delete(LM_STEPS.keys().next().value);
}
function lmStepOf(l, v) {
  const kept = LM_STEPS.get(l.id + '|' + JSON.stringify(v));
  if (kept) return kept;
  let b = null; try { b = layerBox(l); } catch (e) { /* none yet */ }
  const W = b ? b[2] - b[0] : 0, H = b ? b[3] - b[1] : 0;
  const d = [0, 1].map(i => (v.use_relative_offset ? v.relative_offset_displace[i] * (i ? H : W) : 0) + (v.use_constant_offset ? v.constant_offset_displace[i] / Z100 : 0));
  const a = (+l.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [c * d[0] - s * d[1], s * d[0] + c * d[1]];
}
// every copy's offset from the layer (design units), [0, 0] first; Arrays one after another multiply (at most 400)
function lmodCopies(l) {
  let offs = [[0, 0]];
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : null;
  if (!st) return offs;
  for (const s of st) {
    if (!s || s.on === false || s.type !== 'array') continue;
    const v = LMOD.array.clean(s.v), d = lmStepOf(l, v), next = [];
    for (const o of offs) for (let i = 0; i < v.count && next.length < 400; i++) next.push([o[0] + d[0] * i, o[1] + d[1] * i]);
    offs = next;
  }
  return offs;
}
// Mirror's copies are folds, not steps. A map [a, b, c, d, e, f] takes a point of the design to its place in a copy
// (x' = ax + cy + e, y' = bx + dy + f).
const lmAfMul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const lmAfInv = A => { const q = A[0] * A[3] - A[1] * A[2] || 1e-12; return [A[3] / q, -A[1] / q, -A[2] / q, A[0] / q, (A[2] * A[5] - A[3] * A[4]) / q, (A[1] * A[4] - A[0] * A[5]) / q]; };
const lmAfAt = (A, x, y) => [A[0] * x + A[2] * y + A[4], A[1] * x + A[3] * y + A[5]];
// the folds a Mirror last drew with, as maps of the design, by layer, place in the stack and settings; b: where the
// layer's box was then (a fold on the shape's own middle or edge moves with the layer)
const LM_FOLDS = new Map();
function lmFoldPut(l, s, v, i, M) {
  const idx = l && l.id && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack.indexOf(s) : -1;
  if (idx < 0 || !M.every(Number.isFinite)) return;
  const key = l.id + '|' + idx + '|' + JSON.stringify(v);
  let b = null; try { b = layerBox(l); } catch (e) { /* none yet */ }
  let r = LM_FOLDS.get(key);
  if (!r || i === 0 || !v.use_axis[0]) { r = { b: b ? [b[0], b[1]] : null, f: [null, null] }; LM_FOLDS.delete(key); LM_FOLDS.set(key, r); }
  r.f[i] = M;
  while (LM_FOLDS.size > 400) LM_FOLDS.delete(LM_FOLDS.keys().next().value);
}
// the folds of the Mirror card s (the idx-th of l's stack), as maps of the design, X's first; none until it has drawn
function lmFoldsOf(l, s, idx) {
  const v = LMOD.mirror.clean(s.v), at = lmMirrorAt(v, l);
  if (at) return [0, 1].filter(i => v.use_axis[i] && at[i] !== null).map(i => (i ? [1, 0, 0, -1, 0, 2 * at[1]] : [-1, 0, 0, 1, 2 * at[0], 0]));      // (a line of the design)
  const r = LM_FOLDS.get(l.id + '|' + idx + '|' + JSON.stringify(v));
  if (!r) return [];
  let b = null; try { b = layerBox(l); } catch (e) { /* none yet */ }
  const dx = b && r.b ? b[0] - r.b[0] : 0, dy = b && r.b ? b[1] - r.b[1] : 0;
  return [0, 1].filter(i => v.use_axis[i] && r.f[i]).map(i => lmAfMul([1, 0, 0, 1, dx, dy], lmAfMul(r.f[i], [1, 0, 0, 1, -dx, -dy])));
}
// every copy of the layer, as a map of the design, the layer itself first: each Array steps what is above it in the
// stack, each Mirror folds it (at most 400)
function lmodMaps(l) {
  let maps = [[1, 0, 0, 1, 0, 0]];
  const st = l && l.fx && Array.isArray(l.fx.stack) ? l.fx.stack : null;
  if (!st) return maps;
  st.forEach((s, idx) => {
    if (!s || s.on === false) return;
    if (s.type === 'array') {
      const v = LMOD.array.clean(s.v), d = lmStepOf(l, v), next = [];
      for (const m of maps) for (let i = 0; i < v.count && next.length < 400; i++) next.push(lmAfMul([1, 0, 0, 1, d[0] * i, d[1] * i], m));
      maps = next;
    } else if (s.type === 'mirror') {
      for (const F of lmFoldsOf(l, s, idx)) if (maps.length * 2 <= 400) maps = maps.concat(maps.map(m => lmAfMul(F, m)));
    }
  });
  return maps;
}
// where the point p of the design is in the layer itself, for each copy that could hold it (p itself first): a click
// on any copy is a click on the layer (app-pick.js)
const lmodPoints = (l, p) => lmodMaps(l).map((m, i) => { if (!i) return p; const q = lmAfAt(lmAfInv(m), p.x, p.y); return { x: q[0], y: q[1] }; });
// a Mirror on a line of the design is on: the copies do not grow with the layer (no handles on the whole row's corners)
const lmodFixed = l => !!(l && l.fx && Array.isArray(l.fx.stack) && l.fx.stack.some(s => s && s.on !== false && s.type === 'mirror' && lmMirrorAt(LMOD.mirror.clean(s.v), l)));
// the box round every copy (units), or the layer's own box
function lmodBox(l) {
  const b = layerBox(l);
  if (!b) return null;
  const maps = lmodMaps(l);
  if (maps.length < 2) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const own = isBox(l) && !growOn(l) ? worldOutline(l) : [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];      // (a turned or slanted box: its own corners, or a fold would take the box round it too far)
  for (const m of maps) for (const [x, y] of own) { const q = lmAfAt(m, x, y); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  return [x0, y0, x1, y1];
}
// the selected layer with an Array or a Mirror: an outline round all its copies (the layer's own box keeps its handles)
function lmodDrawSel() {
  const l = typeof selMedia === 'function' ? selMedia() : null;
  if (!l || !l.visible || lmodMaps(l).length < 2) return;
  const b = lmodBox(l);
  if (!b) return;
  const x0 = Math.round(view.x + b[0] * view.z) + 0.5, y0 = Math.round(view.y + b[1] * view.z) + 0.5;
  const x1 = Math.round(view.x + b[2] * view.z) + 0.5, y1 = Math.round(view.y + b[3] * view.z) + 0.5;
  ctx.save(); ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  if (typeof tfActive === 'function' && tfActive(l) && tfModeOf(l) === 'free' && !lmodFixed(l)) {      // Free transform (Ctrl T): handles on the whole row's corners too
    ctx.fillStyle = '#fff';
    for (const [x, y] of lmodCorners(l)) { ctx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); ctx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); }
  }
  ctx.restore();
}

/* ----- Free transform on the whole row: a corner of the outline round every copy scales the layer about the opposite one ----- */
// The layer's own handles stay on its own box (the first copy); these sit on the row's corners, and win where both meet.
// Scaling the layer scales its copies' steps with it (relative offsets are in sizes of the shape), so the row keeps its
// shape; the opposite corner of the row stays put. One undo step.
const lmodCorners = l => { const b = lmodBox(l); return b ? [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [view.x + x * view.z, view.y + y * view.z]) : []; };
let lmScale = null;                      // the drag: { l, A (fixed corner, units), C0 (dragged corner, units), size, x, y, w, h, bw, bh }
function lmScaleAt(e) {
  if (!designing() || tool !== 'move' || e.button !== 0) return null;
  const l = selMedia();
  if (!l || l.locked || !l.visible || !tfActive(l) || tfModeOf(l) !== 'free' || lmodMaps(l).length < 2 || lmodFixed(l)) return null;
  const r = cv.getBoundingClientRect(), q = [e.clientX - r.left, e.clientY - r.top];
  const i = lmodCorners(l).findIndex(([x, y]) => Math.abs(q[0] - x) <= HANDLE + 3 && Math.abs(q[1] - y) <= HANDLE + 3);
  return i < 0 ? null : { l, i };
}
cv.addEventListener('pointerdown', e => {
  const hit = lmScaleAt(e);
  if (!hit) return;
  e.preventDefault(); e.stopPropagation();
  try { cv.setPointerCapture(e.pointerId); } catch (er) { /* a synthetic pointer */ }
  const { l, i } = hit, b = lmodBox(l), P = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  checkpoint();
  lmScale = { l, A: P[(i + 2) % 4], C0: P[i], size: l.size, x: l.x, y: l.y, w: l.w, h: l.h, bw: l.bw, bh: l.bh };
}, true);
addEventListener('pointermove', e => {
  if (!lmScale) { const h = e.target === cv && lmScaleAt({ ...e, button: 0, clientX: e.clientX, clientY: e.clientY }); if (h) cv.style.cursor = h.i % 2 ? 'nesw-resize' : 'nwse-resize'; return; }
  e.stopPropagation();
  const g = lmScale, l = g.l, r = cv.getBoundingClientRect(), u = [(e.clientX - r.left - view.x) / view.z, (e.clientY - r.top - view.y) / view.z];
  const d = [g.C0[0] - g.A[0], g.C0[1] - g.A[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1;
  const f = Math.max(0.05, ((u[0] - g.A[0]) * d[0] + (u[1] - g.A[1]) * d[1]) / L2);      // (along the diagonal: the row keeps its proportions)
  kindHook(l, 'grow', f, g);
  l.x = g.A[0] + (g.x - g.A[0]) * f; l.y = g.A[1] + (g.y - g.A[1]) * f;
  fxRev++; draw();
}, true);
addEventListener('pointerup', e => {
  if (!lmScale) return;
  e.stopPropagation();
  lmScale = null;
  scheduleSave(); if (typeof renderProps === 'function') renderProps(); draw();
}, true);

/* ----- Array: copies stepped by the shape's size and / or a distance, along the layer's axes; the first copy in front ----- */
function lmArray(data, w, h, v, k, t, l) {
  const ax = lmAxes(t, l), e = lmExtent(data, w, h, ax);
  if (!e || v.count < 2) return null;
  const d = [0, 1].map(i => (v.use_relative_offset ? v.relative_offset_displace[i] * (e[i][1] - e[i][0]) : 0) + (v.use_constant_offset ? v.constant_offset_displace[i] / Z100 * k : 0));
  const st = [ax[0][0] * d[0] + ax[1][0] * d[1], ax[0][1] * d[0] + ax[1][1] * d[1]];
  if (l && k > 0) lmStepPut(l, v, [st[0] / k, st[1] / k]);      // (the step in design units: selecting and clicking the copies, lmodCopies)
  let n = v.count;
  const size = m => [Math.ceil(w + Math.abs(st[0]) * (m - 1)), Math.ceil(h + Math.abs(st[1]) * (m - 1))];
  while (n > 2 && size(n)[0] * size(n)[1] > LM_MOST) n--;
  const [W, H] = size(n), ox = st[0] < 0 ? -st[0] * (n - 1) : 0, oy = st[1] < 0 ? -st[1] * (n - 1) : 0;
  const c = stkCanvas(W, H), g = c.getContext('2d'), src = stkFrom(data, w, h);
  for (let i = n - 1; i >= 0; i--) g.drawImage(src, ox + st[0] * i, oy + st[1] * i);
  return { canvas: c, ox, oy };
}

/* ----- Mirror: a flipped copy across the layer's X, then Y; the fold through the middle of the shape or along an edge ----- */
// A fold may also be on a line of the design: the middle of the layer's artboard ('board'), or a line drawn on the canvas
// ('line'). Those lines are upright and level in the design, not in the layer's own turn. -> [x, y] in design units (null:
// no line that way), or null when the fold is the shape's own
function lmMirrorAt(v, l) {
  if (v.line === 'line') return v.at;
  if (v.line !== 'board') return null;
  const b = l && typeof boardOf === 'function' ? boardOf(l) : null;
  return b ? [b.x + b.w / 2, b.y + b.h / 2] : null;
}
// (a slanted layer's axes are not square to each other: its X fold runs along its own Y axis, as Blender's does in the
// object's own space, so the place along X is measured square to Y: N)
function lmNormals(ax) {
  if (Math.abs(ax[0][0] * ax[1][0] + ax[0][1] * ax[1][1]) < 1e-9) return ax;
  return [0, 1].map(i => { const o = ax[1 - i], n = [-o[1], o[0]], sg = n[0] * ax[i][0] + n[1] * ax[i][1] < 0 ? -1 : 1; return [n[0] * sg, n[1] * sg]; });
}
function lmMirror(data, w, h, v, t, l, s) {
  let ax = lmAxes(t, l), N = lmNormals(ax), e = lmExtent(data, w, h, N);
  if (!e || (!v.use_axis[0] && !v.use_axis[1])) return null;
  const P = typeof fxPassAt !== 'undefined' ? fxPassAt : null;
  // (a line of the design: where it is in this pass's pixels, fxPassAt: fxPaint says where the pixels it hands on are)
  const at = lmMirrorAt(v, l), F = at && typeof fxPassAt !== 'undefined' ? fxPassAt : null;
  let lines = null;
  if (F) {
    const T = F.t, dev = (x, y) => [((T.a * x + T.c * y + T.e) - F.R[0]) * F.s - (F.x0 - F.ox), ((T.b * x + T.d * y + T.f) - F.R[1]) * F.s - (F.y0 - F.oy)];
    const n = (x, y) => { const q = Math.hypot(x, y) || 1; return [x / q, y / q]; };
    ax = [n(T.a, T.b), n(T.c, T.d)]; N = lmNormals(ax);
    e = lmExtent(data, w, h, N);
    lines = [0, 1].map(i => { if (at[i] === null) return null; const p = dev(i ? 0 : at[0], i ? at[1] : 0); return p[0] * ax[i][0] + p[1] * ax[i][1]; });
  }
  let cur = stkFrom(data, w, h), ox = 0, oy = 0;
  for (const i of [0, 1]) {
    if (!v.use_axis[i] || (lines && lines[i] === null)) continue;
    const [nx, ny] = N[i], [dx, dy] = ax[i], dn = dx * nx + dy * ny, [lo, hi] = e[i], L = lines ? lines[i] + ox * nx + oy * ny : v.line === 'start' ? lo : v.line === 'end' ? hi : (lo + hi) / 2;
    if (lines && Math.abs(2 * L - lo - hi) * Math.max(cur.width, cur.height) > LM_MOST) continue;      // (a line too far off for the copy to be made)
    if (Math.abs(dn) < 1e-6) continue;      // (a layer slanted flat: no fold)
    const q = 2 / dn, M = [1 - q * dx * nx, -q * dy * nx, -q * dx * ny, 1 - q * dy * ny, q * L * dx, q * L * dy];
    if (P && s && l && !lines) {      // (the fold as a map of the design: selecting and clicking the copy, lmodMaps)
      const T = P.t, G = lmAfMul(lmAfInv([T.a, T.b, T.c, T.d, T.e, T.f]), [1 / P.s, 0, 0, 1 / P.s, (P.x0 - P.ox - ox) / P.s + P.R[0], (P.y0 - P.oy - oy) / P.s + P.R[1]]);
      lmFoldPut(l, s, v, i, lmAfMul(G, lmAfMul(M, lmAfInv(G))));
    }
    const cw = cur.width, ch = cur.height, pts = [[0, 0], [cw, 0], [0, ch], [cw, ch]];
    const xs = [], ys = [];
    for (const [x, y] of pts) { xs.push(x, M[0] * x + M[2] * y + M[4]); ys.push(y, M[1] * x + M[3] * y + M[5]); }
    const sx = -Math.floor(Math.min(...xs)), sy = -Math.floor(Math.min(...ys));
    const c = stkCanvas(Math.ceil(Math.max(...xs)) + sx, Math.ceil(Math.max(...ys)) + sy), g = c.getContext('2d');
    g.drawImage(cur, sx, sy);
    g.setTransform(M[0], M[1], M[2], M[3], M[4] + sx, M[5] + sy);
    g.drawImage(cur, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    ox += sx; oy += sy;
    for (const j of [0, 1]) { const sh = sx * N[j][0] + sy * N[j][1]; e[j][0] += sh; e[j][1] += sh; }      // (the shape moved with the canvas)
    if (i === 0) { const [a, b] = [e[0][0], e[0][1]]; e[0] = [Math.min(a, 2 * (L + sx * nx + sy * ny) - b), Math.max(b, 2 * (L + sx * nx + sy * ny) - a)]; }
    cur = c;
  }
  return { canvas: cur, ox, oy };
}

/* ----- Solidify: the shape as a wall along its edge, t thick, from -1 (all inside) to 1 (all outside) ----- */
// exact distance to the nearest site (Felzenszwalb's lower envelope, rows then columns), with the nearest site's index
function lmEdt(site, W, H) {
  const INF = 1e20, N = Math.max(W, H), f = new Float64Array(N), d = new Float64Array(N), arg = new Int32Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  const d2 = new Float64Array(W * H), col = new Int32Array(W * H), near = new Int32Array(W * H);
  const line = n => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      if (f[q] >= INF) continue;
      if (f[v[0]] >= INF) { v[0] = q; continue; }
      let s;
      while (true) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[k] = q; z[k + 1] = INF; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    if (f[v[0]] >= INF) { for (let q = 0; q < n; q++) { d[q] = INF; arg[q] = -1; } return; }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; arg[q] = p; }
  };
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = site[y * W + x] ? 0 : INF;
    line(H);
    for (let y = 0; y < H; y++) { d2[y * W + x] = d[y]; col[y * W + x] = arg[y]; }
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = d2[y * W + x];
    line(W);
    for (let x = 0; x < W; x++) { const i = y * W + x, ax = arg[x]; out[i] = Math.sqrt(d[x]); near[i] = ax < 0 || col[y * W + ax] < 0 ? -1 : col[y * W + ax] * W + ax; }
  }
  return { d: out, near };
}
function lmSolidify(data, w, h, v, k) {
  const t = v.thickness / Z100 * k, tOut = t * (1 + v.offset) / 2, tIn = t * (1 - v.offset) / 2, p = Math.ceil(tOut) + 2, W = w + 2 * p, H = h + 2 * p;
  if (W * H > LM_MOST) return null;
  const src = new Uint8ClampedArray(W * H * 4), inside = new Uint8Array(W * H), outside = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) src.set(data.subarray(y * w * 4, (y + 1) * w * 4), ((y + p) * W + p) * 4);
  let any = false;
  for (let i = 0; i < W * H; i++) { const a = src[i * 4 + 3] >= 128; inside[i] = a ? 1 : 0; outside[i] = a ? 0 : 1; any = any || a; }
  if (!any) return null;
  const toIn = lmEdt(inside, W, H), toOut = lmEdt(outside, W, H), out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (inside[i]) {
      const cov = Math.max(0, Math.min(1, tIn - toOut.d[i] + 1));
      out[i * 4] = src[i * 4]; out[i * 4 + 1] = src[i * 4 + 1]; out[i * 4 + 2] = src[i * 4 + 2]; out[i * 4 + 3] = src[i * 4 + 3] * cov;
    } else {
      const cov = Math.max(0, Math.min(1, tOut - toIn.d[i] + 1)), j = toIn.near[i];
      const band = j >= 0 ? 255 * cov : 0, a = Math.max(band, tIn > 0.5 ? src[i * 4 + 3] : 0);      // (an inward wall keeps the shape's soft outer edge)
      if (a <= 0) continue;
      const c = band >= src[i * 4 + 3] && j >= 0 ? j : i;
      out[i * 4] = src[c * 4]; out[i * 4 + 1] = src[c * 4 + 1]; out[i * 4 + 2] = src[c * 4 + 2]; out[i * 4 + 3] = a;
    }
  }
  const c = stkCanvas(W, H);
  c.getContext('2d').putImageData(new ImageData(out, W, H), 0, 0);
  return { canvas: c, ox: p, oy: p };
}

/* ---------------- the stack's hooks (app-stack.js, app-fx.js, app.js) ---------------- */
function lmodPass(data, w, h, s, k, t, l) {
  const v = LMOD[s.type].clean(s.v);
  if (LMOD[s.type].pass) {      // (the modifiers of app-layermods-blender.js: kept by what they were given, as Solidify)
    const ax = lmAxes(t, l).flat().map(x => x.toFixed(3)).join(',');
    return stkMemo(s.type + '|' + JSON.stringify(v) + '|' + w + 'x' + h + '|' + k.toFixed(3) + '|' + ax + '|' + (LMOD[s.type].key ? LMOD[s.type].key(l, v, k, t) + (fxLive.on ? 'q' : '') + '|' : '') + stkSig(data), () => LMOD[s.type].pass(data, w, h, v, k, t, l));
  }
  if (s.type === 'array') return lmArray(data, w, h, v, k, t, l);
  if (s.type === 'mirror') return lmMirror(data, w, h, v, t, l, s);
  return stkMemo('solidify|' + JSON.stringify(v) + '|' + w + 'x' + h + '|' + k.toFixed(3) + '|' + stkSig(data), () => lmSolidify(data, w, h, v, k));
}
// the card's controls
function lmodRows(l, s) {
  s.v = LMOD[s.type].clean(s.v);
  const v = s.v, live = () => { fxRev++; }, redo = () => { stkChanged(); stkFill(); };
  const tog = (icon, title, get, set) => pToggle(icon, title, get, x => { set(x); fxRev++; redo(); });
  const XY = ['X: across', 'Y: down'];
  const current = () => layerFx(l).stack.includes(s) ? s.v : null;
  if (LMOD[s.type].rows) return LMOD[s.type].rows(v, { live, redo, tog, current, card: s, layer: l });
  if (s.type === 'array') return [
    pSlider('leading', 'Count: how many copies, the shape included', 1, 50, 1, () => v.count, x => { v.count = Math.round(x); live(); }, x => String(Math.round(x))),
    pRow('size', 'Relative offset: each copy steps by the shape\'s own size',
      tog('size', 'Relative offset: steps in sizes of the shape', () => v.use_relative_offset, x => { v.use_relative_offset = x; })),
    ...(v.use_relative_offset ? [0, 1].map(i => pSlider('size', 'Relative offset ' + XY[i] + ' (sizes of the shape)', -3, 3, 0.05, () => v.relative_offset_displace[i], x => { v.relative_offset_displace[i] = x; live(); }, x => (+x).toFixed(2) + '×')) : []),
    pRow('width', 'Constant offset: each copy steps by a distance',
      tog('width', 'Constant offset: steps by a distance (px at 100 %)', () => v.use_constant_offset, x => { v.use_constant_offset = x; })),
    ...(v.use_constant_offset ? [0, 1].map(i => pSlider('width', 'Constant offset ' + XY[i] + ' (px at 100 %)', -500, 500, 1, () => v.constant_offset_displace[i], x => { v.constant_offset_displace[i] = x; live(); }, x => Math.round(x) + ' px')) : []),
  ];
  if (s.type === 'mirror') return [
    pRow('turns', 'Mirror across: X makes a flipped copy beside it, Y one below or above',
      tog('turns', 'Mirror across X (left and right)', () => v.use_axis[0], x => { v.use_axis[0] = x; }),
      tog('turns', 'Mirror across Y (up and down)', () => v.use_axis[1], x => { v.use_axis[1] = x; })),
    pSelect('width', 'Mirror line: where the shape is folded over', [['centre', 'Middle of the shape'], ['start', 'Left / top edge'], ['end', 'Right / bottom edge'], ['board', 'Middle of the artboard'], ['line', 'A line I draw']], () => v.line,
      x => { v.line = x; fxRev++; if (x === 'line' && v.at[0] === null && v.at[1] === null) lmLineStart(l, s); else redo(); }),
    ...(v.line === 'line' ? [pRow('turns', 'Mirror line: drag a vertical or horizontal line on the canvas', pAction('turns', 'Draw the mirror line: drag up or down for a vertical line, across for a horizontal one', () => lmLineStart(l, s)))] : []),
    ...(v.line === 'board' && !boardOf(l) ? [pRow('turns', 'This layer is on no artboard: it is folded over its own middle', mk('span', { className: 'ly-note', textContent: 'Not on an artboard' }))] : []),
  ];
  return [
    pSlider('width', 'Thickness: how thick the wall is (px at 100 %)', 1, 200, 1, () => v.thickness, x => { v.thickness = x; live(); }, x => Math.round(x) + ' px'),
    pSlider('size', 'Offset: -1 the wall inside the edge, 0 centred on it, 1 outside', -1, 1, 0.05, () => v.offset, x => { v.offset = x; live(); }, x => (+x).toFixed(2)),
  ];
}

/* ----- Mirror's own line: drawn on the canvas, shown while its layer is selected ----- */
// lmLineStart puts the canvas in a step: the next drag draws the line (mostly up and down: an upright line, the layer
// mirrored left and right; mostly across: a level one, mirrored up and down). Esc or a right-click leaves the step.
let LM_LINE = null;      // { l, s, a: start point, b: where the pointer is } while the step is on
function lmLineStart(l, s) {
  LM_LINE = { l, s, a: null, b: null };
  cv.style.cursor = 'crosshair';
  toast('Drag a line on the canvas: up and down to mirror left and right, across to mirror up and down', 5000);
  draw();
}
function lmLineEnd() { LM_LINE = null; cv.style.cursor = ''; draw(); }
addEventListener('keydown', e => { if (LM_LINE && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); lmLineEnd(); } }, true);
// the canvas's pointerdown (app-pointer.js): true when the step took it
function lmLineDown(p, e) {
  if (!LM_LINE) return false;
  if (e.button !== 0) { lmLineEnd(); return true; }
  e.preventDefault();
  const st = LM_LINE;
  st.a = { x: p.x, y: p.y }; st.b = st.a;
  const snapV = q => (typeof snapPoint === 'function' ? snapPoint(q) : q);
  const move = ev => { st.b = gpos(ev); draw(); };
  const up = ev => {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    const b = gpos(ev), dx = Math.abs(b.x - st.a.x), dy = Math.abs(b.y - st.a.y);
    if (ev.type === 'pointercancel' || Math.max(dx, dy) * view.z < 6) return lmLineEnd();
    const l = layerById(st.l.id), s = l && l.fx && l.fx.stack && l.fx.stack.find(x => x === st.s || (x.type === 'mirror' && x.id && x.id === st.s.id));
    if (l && s) {
      checkpoint();
      const v = s.v = LMOD.mirror.clean(s.v), upright = dy >= dx, c = snapV({ x: (st.a.x + b.x) / 2, y: (st.a.y + b.y) / 2 });
      v.line = 'line';
      if (upright) { v.at[0] = c.x; v.use_axis[0] = true; } else { v.at[1] = c.y; v.use_axis[1] = true; }
      fxRev++; stkChanged(); if (typeof stkFill === 'function') stkFill(); scheduleSave();
    }
    lmLineEnd();
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  return true;
}
// drawn over the design (drawDesignOverlay): the line being dragged, and the selected layer's mirror lines, dashed
function lmMirrorOverlay() {
  const lines = [];
  if (LM_LINE && LM_LINE.a) {
    const { a, b } = LM_LINE, upright = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
    lines.push(upright ? { x: (a.x + b.x) / 2 } : { y: (a.y + b.y) / 2 });
  }
  const l = designSel && layerById(designSel);
  if (l && l.fx && Array.isArray(l.fx.stack)) for (const s of l.fx.stack) {
    if (!s || s.type !== 'mirror' || s.on === false) continue;
    const v = LMOD.mirror.clean(s.v), at = lmMirrorAt(v, l);
    if (!at) continue;
    if (v.use_axis[0] && at[0] !== null) lines.push({ x: at[0] });
    if (v.use_axis[1] && at[1] !== null) lines.push({ y: at[1] });
  }
  if (!lines.length) return;
  const W = cw, H = chh;      // (the overlay is drawn in CSS px, as the guides are)
  ctx.save();
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent') || '#4a8cff'; ctx.lineWidth = 1; ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (const g of lines) {
    if (g.x !== undefined) { const x = Math.round(view.x + g.x * view.z) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    else { const y = Math.round(view.y + g.y * view.z) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
  }
  ctx.stroke(); ctx.restore();
}
