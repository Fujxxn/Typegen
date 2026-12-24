/* Typegen app: ways to reach things that take no room on screen until they are wanted.
   - the command palette (Ctrl P): type a few letters of any menu item, tool, window, mode or brush, Enter runs it
   - the tool pie (hold `): the tools in a ring round the pointer; let go over one to take it. A quick flick in a
     tool's direction, let go before the ring has even shown, takes it too (a marking menu)
   - Shift \ : the window in use fills the work area, and back
   - keys that depend on where the pointer is: Ctrl D copies the layer (Design, with no selection; the node editor copies a node), Del over
     the Layers window removes the layer in hand
   - right-click on a glyph tile: what the canvas menu offers for that glyph
   None of this changes the Switcher (hold Tab), the Variant Switcher (Shift Tab), hold B or the held stroke keys.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- commands ---------------- */
let cmdAt = [0, 0];                     // where the pointer is (client px), for the pie's centre and the scoped keys
let cmdOver = null;                     // the element under it
addEventListener('pointermove', e => { cmdAt = [e.clientX, e.clientY]; cmdOver = e.target; }, true);
addEventListener('pointerdown', e => { cmdAt = [e.clientX, e.clientY]; cmdOver = e.target; }, true);
const cmdOverIs = sel => !!(cmdOver && cmdOver.closest && cmdOver.closest(sel));
const cmdTyping = e => e.target.matches?.('input, select, textarea') || !!document.querySelector('dialog[open]');

/* ----- the command palette ----- */
const cmdBox = document.createElement('div');
cmdBox.id = 'cmdPal'; cmdBox.className = 'ui'; cmdBox.hidden = true;
cmdBox.setAttribute('role', 'dialog'); cmdBox.setAttribute('aria-label', 'Search commands');
cmdBox.innerHTML = '<input type="text" spellcheck="false" autocomplete="off" placeholder="Search commands, tools, windows, brushes…" aria-label="Search commands" role="combobox" aria-expanded="true" aria-controls="cmdList"><div id="cmdList" role="listbox"></div>';
document.body.append(cmdBox);
const cmdIn = cmdBox.querySelector('input'), cmdList = cmdBox.querySelector('#cmdList');
let cmdItems = [], cmdShown = [], cmdSel = 0, cmdFrom = null;
// Words people know a command by (Photoshop's, Illustrator's, Figma's, everyday ones) that are not in its name: [the row,
// 'Group: Label', its phrases, separated by commas]. A row found by one of them shows it. What has no row yet gets one in cmdMore
const CMD_WORDS = [
  [/^File: New design canvas/, 'new document, new file, start over, start again, clear all, clear canvas, blank canvas, reset canvas, empty'],
  [/^File: Place image/, 'import image, insert picture, add photo, upload, open image, jpg, video, gif, svg, pdf, embed'],
  [/^File: Trace over/, 'image trace, tracing, template, sketch'],
  [/^File: Import a font/, 'open font, edit a font, load font, otf, ttf'],
  [/^File: New (blank|pixel)/, 'make a font, create font, typeface, my own font'],
  [/^File: Open project/, 'load, recent, my work, file'],
  [/^File: Open Photoshop/, 'psd, psb, adobe'],
  [/^File: Save project/, 'save my work, download project, keep, share, send'],
  [/^File: Take snapshot/, 'version, backup, checkpoint'],
  [/^File: Restore snapshot/, 'backup, recover, version history, lost work, autosave, go back'],
  [/^(File|Export): .*(PNG)/, 'save as png, transparent png, share, download, save image, save for web, export as'],
  [/^(File|Export): .*PNG at [24]/, 'high resolution, high res, quality, bigger, larger, retina, scale up'],
  [/^Export: Selected layer/, 'export selection, export only this, save one layer, export selected'],
  [/^(File|Export): .*SVG/, 'vector, illustrator, figma, download'],
  [/^(File|Export): .*PDF/, 'print, vector, press, printer, print shop, save as pdf'],
  [/^(File|Export): .*(JPEG|WebP)/, 'jpg, save as jpg, save image, download, photo'],
  [/^File: Copy picture/, 'copy as png, clipboard'],
  [/^File: Export font/, 'otf, install my font, save font, download font'],
  [/^Edit: Undo/, 'go back, step back, mistake, bring back, deleted, recover'],
  [/^Edit: Redo/, 'step forward'],
  [/^Edit: History/, 'undo history, recover, steps, go back, deleted'],
  [/^Edit: Scale design/, 'resize everything, image size, resize all, document size, enlarge'],
  [/^Edit: Colour settings/, 'cmyk, icc profile, colour management, print colours'],
  [/^Edit: Preferences/, 'settings, options, theme, skin, interface, config'],
  [/^Edit: Cut/, 'clipboard'], [/^Edit: Paste/, 'clipboard, insert'],
  [/^(Edit|Transform): Free transform/, 'resize, scale, rotate, turn, stretch, size, bigger, smaller, enlarge, stretch text, bigger text, bigger picture'],
  [/^Transform: .*[Rr]otate/, 'turn, spin, angle'],
  [/^Transform: .*[Ww]arp/, 'liquify, bend, curve, envelope, mesh'], [/^Transform: .*([Dd]istort|[Pp]erspective)/, 'liquify, corners, tilt'],
  [/^Edit: Flip/, 'mirror, reflect, reverse, invert, mirror text, backwards text, mirror image, flip picture'],
  [/^Layer: New layer/, 'add layer, create layer'],
  [/^Layer: New fill layer/, 'background, solid colour, coloured background, backdrop'],
  [/^Layer: Duplicate/, 'copy layer, clone, repeat'], [/^Layer: Delete/, 'remove, trash, erase layer'],
  [/^Layer: Group/, 'folder, combine, join together, link'], [/^Layer: Lock$/, 'protect, freeze'], [/^Layer: Hide$/, 'visibility, invisible, eye'],
  [/^Layer: Lock transparent/, 'alpha lock, preserve transparency'],
  [/^Layer: Create clipping/, 'clip, put image inside text, put photo in a shape, crop photo to a circle, rounded photo, round corners of a picture, mask, fill text with photo, use as mask'], [/^Layer: Add layer mask/, 'hide part, vector mask'],
  [/^Layer: Arrange/, 'z order, stacking, move to front, on top, behind, layer order'],
  [/^Layer: (Align|Distribute)/, 'centre, middle, line up, even spacing, space evenly, justify'],
  [/^Layer: Merge/, 'flatten, combine, join'], [/^Layer: Stamp/, 'flatten copy'], [/^Layer: Rasterize/, 'convert to picture, flatten, pixels, bitmap'],
  [/^Layer: Copy Layer Style/, 'copy effects, copy style, copy appearance, same style, format painter'], [/^Layer: Paste Layer Style/, 'paste effects, paste style, paste appearance, same style, format painter'],
  [/^Layer: Convert to path/, 'outline, vector, create outlines, outline text, text to outlines, text to shape, convert to shape, expand, expand appearance, vectorize text, curves, convert to curves'], [/^Layer: Convert to vector shape/, 'outline, path, expand, trace, create outlines, vectorise'], [/^Layer: Smart object/, 'component, symbol, convert to smart object'],
  [/^Select: All$/, 'select everything'], [/^Select: Inverse/, 'invert selection'], [/^Select: Subject/, 'cut out, cutout, person, remove background, ai'],
  [/^Select: Select and mask/, 'refine edge, hair'], [/^Select: Colour range/, 'color range, by colour, similar colour'],
  [/^View: Show grid/, 'gridlines, hide grid, squares, lines on the background'], [/^View: Show rulers/, 'measure, units'],
  [/^View: Snap/, 'smart guides, magnet, stick'], [/^View: New guide/, 'margin, line'], [/^View: Layout grid/, 'columns, margins, baseline'],
  [/^View: Zoom to (fit|drawing|selection)/, 'zoom to selection, fit to screen, see everything, centre view, find my drawing, lost, show all'], [/^View: Zoom to 100/, 'actual size, real size'],
  [/^View: Hide interface/, 'hide panels, distraction free, zen, preview, presentation'], [/^View: Full screen/, 'presentation, bigger window'],
  [/^File: Place in design/, 'use in a poster, put 3d in my design, send to design, insert, copy to design'],
  [/^View: Proof/, 'proof colors, cmyk preview, soft proof'],
  [/^Window: Layout: |^Window: Reset layout/, 'workspace, restore panels, missing panel, lost panel'], [/^Window: Properties/, 'inspector, settings, options'],
  [/^Window: Colours/, 'color picker, swatches, palette, eyedropper, fill, recolour'], [/^Window: Glyphs/, 'characters, letters, alphabet'],
  [/^Window: Text/, 'character, paragraph, type settings, font, letter spacing, kerning, tracking, leading, line spacing, space between lines, bold, text size, text bigger, text smaller, bigger letters, size of letters'], [/^Window: Brush nodes/, 'brush settings, brush editor, make a brush, save my brush, duplicate brush, export brush, rename brush'],
  [/^Window: Typeface style/, 'font settings, slant, spacing'], [/^Window: Modifier console/, 'effects'],
  [/^Window: 3D Render/, 'chrome, realistic, light, metal'], [/^Window: Material/, 'chrome, gold, texture, gel'],
  [/^Help: Shortcuts/, 'keyboard, hotkeys, keys, help, how to, tutorial, guide, manual'],
  [/^Tool: Move/, 'select, selection tool, arrow, pointer, drag'], [/^Tool: Hand/, 'pan, scroll'], [/^Tool: Text/, 'type tool, add text, write, words, label, heading, font'],
  [/^Tool: Artboard/, 'canvas size, page size, document size, image size, frame, a4, letter, instagram, story, poster, banner, new page, second page, duplicate page, copy artboard, business card, dimensions, landscape, portrait, millimetres, inches, units, bleed, dpi, resolution'],
  [/^Tool: Shape layer/, 'star, polygon, triangle, arrow, speech bubble, badge, heart, custom shape, circle, square'],
  [/^Tool: Rectangle$/, 'square, box, draw a rectangle, button, rounded corners, frame for a photo'], [/^Tool: Ellipse$/, 'circle, oval, round, ring'], [/^Tool: Line shape/, 'straight line, arrow, rule, divider, dashed line, dotted line'],
  [/^Tool: Shape builder/, 'pathfinder, unite, subtract, intersect, exclude, boolean, union, merge shapes, combine shapes, cut out'],
  [/^Tool: Gradient$/, 'fade, blend colours, ramp'], [/^Tool: Crop/, 'trim, cut picture, resize picture'], [/^Tool: Paint bucket/, 'fill, flood, colour in'],
  [/^Tool: Pen$/, 'bezier, vector, curve, path'], [/^Tool: Edit points/, 'direct selection, anchor points, nodes, node tool, reshape'], [/^Tool: Brush$/, 'draw, paint, pencil, marker, freehand, change brush'],
  [/^Tool: Line$/, 'straight line'], [/^Tool: Thickness/, 'width tool, stroke width, thicker, thinner, line weight'], [/^Tool: Eraser/, 'rubber, rub out, delete part'],
  [/^Tool: Clone stamp/, 'copy part, duplicate part'], [/^Tool: (Spot healing|Healing)/, 'remove blemish, retouch, remove object, fix'],
  [/^Tool: Magic wand/, 'select by colour, background'], [/^Tool: (Quick|Object) selection/, 'cut out, select subject, remove background'], [/^Tool: .*[Ll]asso/, 'freehand selection, cut out'],
  [/^Tool: Rectangular marquee/, 'select area, box selection'], [/^Tool: Selection brush/, 'mask, paint selection'], [/^Tool: 3D frame/, 'cube, 3d object, model, import 3d, obj, glb'],
  [/^Mode: Font/, 'make a font, create a typeface, glyph editor, otf'], [/^Mode: Lettering/, 'logo, wordmark, draw a word'], [/^Mode: 3D/, 'blender, model, scene'], [/^Mode: Design/, 'canvas, photoshop, layers'],
  [/^Picture: Remove background/, 'cut out, cutout, background remover, transparent background, isolate, knock out, delete background'], [/^Picture: Erase/, 'remove object, magic eraser, inpaint, generative fill, clean up, remove text'],
  [/^Picture: Select object/, 'cut out, isolate, segment'], [/^Picture: Remove backdrop/, 'remove background, glass, transparent, cut out'], [/^Picture: (Content-aware fill|Spot)/, 'remove object, inpaint, fix'], [/^Picture: Depth/, '3d photo, relight, blur background, text behind subject'],
  [/^Adjustment layer: Brightness/, 'lighten, darken, exposure, brighter, lighter photo, darker photo, brighten picture'], [/^Adjustment layer: Black/, 'grayscale, greyscale, monochrome, desaturate, remove colour'],
  [/^Adjustment layer: Hue/, 'recolour, change colour, desaturate, tint'], [/^Adjustment layer: Invert/, 'negative'], [/^Adjustment layer: Gradient Map/, 'duotone'], [/^Adjustment layer: Vibrance/, 'more colour'], [/^Adjustment layer: Colour Balance/, 'white balance, warmth, temperature'],
  [/^Layer Style: Layer Style/, 'effects, fx, blending options'], [/^Layer Style: Stroke/, 'outline, border, edge'], [/^Layer Style: Drop Shadow/, 'shadow, elevation'], [/^Layer Style: Bevel/, 'emboss, 3d, raised'], [/^Layer Style: Outer Glow/, 'neon, light'], [/^Layer Style: Colour Overlay/, 'recolour, tint, change colour'],
  [/^Effect: Volume/, 'extrude, 3d text, make 3d, depth, thickness'], [/^Effect: 3D Model/, 'inflate, make 3d, mesh'], [/^Effect: Colour & blur/, 'gaussian blur, soften, saturation, grayscale, hue'], [/^Effect: Array/, 'repeat, pattern, tile, copies, step and repeat'],
  [/^Effect: Mirror/, 'symmetry, reflect, flip'], [/^Effect: Solidify/, 'outline, offset path, thicken'], [/^Effect: Grain/, 'noise, texture, film'], [/^Effect: ASCII/, 'halftone, text art, dither'], [/^Effect: Dot matrix/, 'halftone, dots'], [/^Effect: Material/, 'chrome, gold, metal, plastic, texture'], [/^Effect: (Displace|Wave|Warp)/, 'distort, liquify, ripple'], [/^Effect: Block shadow/, 'long shadow, extrude'], [/^Effect: Smooth/, 'round corners, soften'], [/^Effect: Fractal/, 'reeded glass, ribbed glass, blur'],
  [/^Preferences: Interface/, 'theme, dark mode, settings'], [/^Preferences: Skins/, 'theme, skin, look, playful, fun, gimmicks, plain'], [/^Skin: Everything plain/, 'turn off fun, no gimmicks, simple, serious, boring, playful off'], [/^Skin: Everything playful/, 'fun, gimmicks on'], [/^Skin: (Plain|Drive|Command)/, 'theme, look, colours of the windows'], [/^Preferences: Brush AI/, 'snap brain'],
];
// Everyday words that are in many names, and the row they mean most often: it comes first when it can be run (typed alone)
const CMD_FIRST = [
  [/^(color|recolor)$/, /^Colour: Fill colour/], [/^background$/, /^Colour: Background colour/], [/^(photo|picture|image|import|insert|place)$/, /^File: Place image/], [/^(outline|border)$/, /^Layer Style: Stroke/],
  [/^circle$/, /^Tool: Ellipse/], [/^(square|box)$/, /^Tool: Rectangle$/], [/^arrow$/, /^Tool: Line shape/], [/^(frame|canvas size|page)$/, /^Tool: Artboard/], [/^select(ion)?$/, /^Tool: (Move|Rectangular marquee)/],
  [/^(mirror|reflect)$/, /^Edit: Flip horizontally/], [/^grid$/, /^View: Show grid/], [/^guides?$/, /^View: Show guides/], [/^layer$/, /^Layer: New layer$/], [/^text$/, /^Tool: Text$/], [/^(font|typeface)$/, /^Text: Font…/],
  [/^(jpg|jpeg)$/, /^File: Export JPEG/], [/^(settings|options)$/, /^Edit: Preferences/], [/^clear$/, /^(Edit: Clear glyph|File: New design canvas)/], [/^align$/, /^Layer: Align/], [/^(size|scale)$/, /^Edit: Free transform/],
  [/^(hue|saturation)$/, /^Adjustment layer: Hue/], [/^contrast$/, /^Adjustment layer: Brightness/], [/^(subtract|union)$/, /^Tool: Shape builder/], [/^(black|white)$/, /^Colour: Fill colour/], [/^material$/, /^Window: Material/],
];
// the commands used last, newest first, kept in this browser: they stand first when nothing is typed yet
const CMD_RECENT_KEY = 'typegen.commands.recent.v1';
let cmdRecent = [];
try { cmdRecent = (JSON.parse(localStorage.getItem(CMD_RECENT_KEY)) || []).filter(x => typeof x === 'string').slice(0, 8); } catch (e) { /* private mode, or not a list */ }
const cmdId = it => it.group + ': ' + it.label;
function cmdUsed(it) {
  cmdRecent = [cmdId(it), ...cmdRecent.filter(x => x !== cmdId(it))].slice(0, 8);
  try { localStorage.setItem(CMD_RECENT_KEY, JSON.stringify(cmdRecent)); } catch (e) { /* private mode */ }
}
// Rows for what else lives in a panel or on a bar: the layer in hand's own (transform, picture tools, text shapes, effects), the
// colours, the sizes. [group, label, run, kbd, on, why]: with a why the row is shown greyed and says it.
function cmdMore(add) {
  add('Brush', 'Bigger brush', () => nudgeSize(1), ']', false, null, 'brush size, thicker, larger, stroke width'); add('Brush', 'Smaller brush', () => nudgeSize(-1), '[', false, null, 'brush size, thinner, stroke width');
  add('Brush', 'All brushes…', () => { setTool('brush'); openFlyout($('#toolbar [data-slot="draw"]')); }, '', false, null, 'change brush, brush library, choose a brush, brush size, thickness, steady, stabilizer, smooth my stroke, smoothing');
  if (!designing()) {                   // (else only in the canvas's right-click menu)
    add('Design', lettering() ? 'Rasterize the word into the design' : inFont() ? 'Rasterize the glyph into the design' : 'Rasterize the scene into the design', rasterToDesign, '', false, null, 'place in design, use in design, send to design, picture, poster');
    return;
  }
  const l = currentLayer(), box = isBox(l) && !l.locked, pic = depthIsPic(l), txt = l.kind === 'text', ink = isInk(l) && !isEmpty(l);
  const colours = k => () => { colourTarget = k; togglePanel('colours', true); renderColours(); };
  add('Colour', 'Background colour…', colours('bg'), '', false, null, 'canvas colour, page colour, make the background black, white background');
  add('Colour', 'Transparent background', () => { checkpoint(); if (font.design.bg === 'transparent') delete font.design.bg; else font.design.bg = 'transparent'; draw(); renderLayers(); scheduleSave(); }, '', font.design.bg === 'transparent', null, 'no background, see-through, checkerboard, remove white background');
  add('Colour', 'Fill colour…', colours('fill'), '', false, null, 'change colour, recolour, colour picker, eyedropper, ink colour, text colour');
  add('Colour', 'Outline colour…', colours('outline'), '', false, null, 'border colour, stroke colour');
  const no = 'Select a picture, text, shape or drawing first';
  const tf = box ? tfMenuItems(l) : ink && !l.locked ? stRows() : null;
  if (tf) for (const it of tf) { if (it !== 'sep' && !/^(Apply|Cancel|Free)|^Flip/.test(it.label)) add('Transform', it.label.replace(/^Transform: /, ''), it.run, it.kbd, it.checked); }
  else for (const t of ['Rotate', 'Skew', 'Distort', 'Perspective', 'Warp']) add('Transform', t, null, '', false, l.locked ? `“${l.name}” is locked` : no);
  const pics = pic ? PIC_ROWS.map(p => p.row(l, innerWidth / 2 - 120, 160)).filter(Boolean) : null, was = ['Remove background', 'Select object…', 'Erase…', 'Crop…'];
  if (pics) for (const it of pics) add('Picture', it.label, () => it.run(innerWidth / 2 - 120, 160), it.kbd);
  else for (const t of was) add('Picture', t, null, '', false, 'Select a picture first (File › Place image)');
  add('Picture', 'Replace picture…', l.kind === 'media' && !l.locked ? () => mediaReplacePick(l) : null, '', false, 'Select a picture first (File › Place image)', 'swap image, change photo, relink, replace contents, new picture same size');
  if (pic) add('Picture', 'Depth Map & picture…', () => openFx({ kind: 'layer', layer: l }, 'depth'));
  if (pic) add('Picture', 'Extract layout grid…', () => extractLayout(l), '', false, null, 'columns, margins, guides from a picture, read a layout, trace a layout');
  if (pic && seeThruPic(l)) add('Picture', seeThruLabel(l), () => seeThru(l, innerWidth / 2 - 120, 160));
  for (const [v, name] of TEXT_SHAPES.slice(1)) add('Text', name === 'Warp' ? 'Shape: Warp' : 'Shape: ' + name, txt && !l.locked ? () => { checkpoint(); textSetShape(l, v); draw(); renderLayers(); scheduleSave(); } : null, '', txt && textDyn(l) === v, 'Select a text first', 'dynamic text' + (['circle', 'arch', 'bow', 'wave', 'spiral'].includes(v) ? ', curve text, bend text, text on a path, type on a path' : v === 'warp' ? ', warp text, bend text, distort text' : '') + (v === 'arch' || v === 'bow' ? ', arc text' : ''));
  if (!pathRow(selLayers())) add('Layer', 'Convert to path (outlines)', null, '', false, l.locked ? `“${l.name}” is locked` : 'Select a text or a shape first', 'create outlines, outline text, convert to shape, expand, convert to curves');
  const setT = (label, props, words) => add('Text', label, txt && !l.locked ? () => setText(props) : null, '', false, 'Select a text first', words);
  add('Text', 'Font…', txt && !l.locked ? () => { setTool('text'); selectLayer(l.id); setTool('text'); setTimeout(() => $('#textBar .font-pick')?.click(), 0); } : null, '', false, 'Select a text first', 'change font, typeface, font family, choose a font');
  setT('Bold', { weight: 700, style: undefined }, 'heavy, strong, font weight'); setT('Regular weight', { weight: 400, style: undefined }, 'not bold, normal'); setT('Italic', { italic: !(txt && l.italic), style: undefined }, 'slanted, oblique');
  setT('Align left', { align: 'left' }, 'left align'); setT('Align centre', { align: 'center' }, 'center text'); setT('Align right', { align: 'right' }, 'right align');
  for (const [v, n] of TEXT_DIRS) add('Text', 'Direction: ' + n, txt && !l.locked ? () => { checkpoint(); for (const o of textAll(l)) textSetDir(o, v); draw(); renderLayers(); syncTextBar(); scheduleSave(); } : null, '', txt && (l.dir || '') === v, 'Select a text first', 'right to left, rtl, hebrew, arabic, bidi, reading direction');
  setT('Capitals', { caps: txt && l.caps === 'all' ? undefined : 'all' }, 'uppercase, all caps, upper case'); setT('Underline', { under: !(txt && l.under) }, 'underlined, line under text'); setT('Strikethrough', { strike: !(txt && l.strike) }, 'crossed out, line through');
  const each = f => (l.locked ? null : f), locked = `“${l.name}” is locked`;
  const has = !l.adjust && (!isInk(l) || !isEmpty(l));
  for (const it of has ? bsRows(l) : []) add('Layer', it.label, it.run, '', false, null, 'custom brush, shape brush, pattern brush, art brush, stamp brush');
  if (has) add('Layer', 'Copy as SVG', () => copySVG(l), '', false, null, 'copy vector, illustrator, figma, clipboard');
  for (const v of [75, 50, 25, 100]) add('Layer', `Opacity ${v}%`, each(() => setLayer(l.id, { opacity: v / 100 })), '', Math.round(l.opacity * 100) === v, locked, 'transparency, see-through, fade, transparent layer');
  for (const b of BLENDS) if (b) add('Blend mode', b[1], each(() => setLayer(l.id, { blend: b[0] === 'source-over' ? undefined : b[0] })), '', (l.blend || 'source-over') === b[0], locked, 'blending mode, layer mode');
  const fit = !l.locked && (l.kind !== 'ink' && isBox(l) || ink || txt);
  for (const [, ids] of STK_SHELVES) for (const id of ids) {
    if (id === 'brush' || id.startsWith('item:')) continue;
    add('Effect', stkTypeName(id), fit ? () => { checkpoint(); stkMake(l).push(stkNew(id, l)); stkChanged(); togglePanel('props', true); stkShow(l, stkOf(l).length - 1); } : null, '', false, l.locked ? `“${l.name}” is locked` : no, String(FX_WORDS[id] || (lmodOf(id) && lmodOf(id).words) || '').replace(/ /g, ', '));
  }
}
// everything that can be run, gathered when the palette opens (so ticks, names and what is available are current). A submenu's
// rows are listed with its name before theirs. What can't be run now has no run: `why` says what it needs
function cmdGather() {
  const out = [], seen = new Set();
  const add = (group, label, run, kbd, on, why, more) => {
    label = String(label).trim(); const key = group + label; if (seen.has(key) || (!run && !why)) return; seen.add(key);
    const id = group + ': ' + label;
    out.push({ group, label, run, kbd: kbd || '', on: !!on, why: run ? '' : why, words: [...CMD_WORDS.filter(w => w[0].test(id)).map(w => w[1]), more].filter(Boolean).join(', ') });
  };
  const rows = (name, list, pre) => {
    for (const it of list) {
      if (!it || it === 'sep' || !it.label || it.slider || it.input || /^Typegen |^New adjustment layer/.test(it.label)) continue;      // (adjustments have a group of their own)
      const label = pre + it.label.trim(), kids = it.run && it.run.items || (Array.isArray(it.sub) ? it.sub : null);
      if (it.disabled) add(name, label, null, it.kbd, it.checked, menuWhy(it));
      else if (kids) rows(name, kids, label + ' › ');
      else if (it.run && !it.more) add(name, label, it.run, it.kbd, it.checked);
      else if (it.run) add(name, label, () => { cmdAt = [innerWidth / 2 - 120, 160]; it.run(); }, it.kbd, it.checked);      // (it opens a menu: in the middle, where the palette was)
    }
  };
  const MENUS = [['file', 'File'], ['edit', 'Edit'], ['layer', 'Layer'], ['select', 'Select'], ['view', 'View'], ['window', 'Window'], ['help', 'Help']];
  for (const [id, name] of MENUS) rows(name, menuItems(id), '');
  rows('Export', modeHook('exportItems'), '');
  if (designing() && !boardToExport()) add('Export', 'PDF with bleed and trim marks', null, '', false, 'Needs an artboard: draw one with Shift V', 'pdf for print, press, print shop');
  for (const t of modeHook('paletteTools')) if (TOOL_INFO[t]) add('Tool', TOOL_INFO[t][0].split(' — ')[0], () => setTool(t), TOOL_INFO[t][1], tool === t);
  for (const [m, name] of [['design', 'Design'], ['font', 'Font'], ['lettering', 'Lettering'], ['3d', '3D']]) add('Mode', name, () => setMode(m), '', font.mode === m);
  if (!in3d()) cmdMore(add);
  for (const b of font.brushes) add('Brush', b.name, () => { ui.nib = 'brush:' + b.id; setTool('brush'); nodeUI.refresh(); }, '', ui.nib === 'brush:' + b.id);
  add('Preferences', 'Brush locks', () => openPrefs('locks')); add('Preferences', 'Interface', () => openPrefs('interface')); add('Preferences', 'Brush AI', () => openPrefs('brain')); add('Preferences', 'Skins', () => openPrefs('skins'));
  for (const [k, n] of [['plain', 'Plain'], ['drive', 'Drive'], ['deck', 'Command deck']]) add('Skin', n, () => skSet('panels', k), '', SK.panels === k);
  add('Skin', 'Everything plain (playful touches off)', () => skAll(false)); add('Skin', 'Everything playful', () => skAll(true));
  if (designing()) for (const it of adjustMenuItems()) if (it !== 'sep') add('Adjustment layer', it.label, it.run);
  if (designing()) { add('Layer Style', 'Layer Style…', () => openFx({ kind: 'layer' }), 'Shift F'); for (const t of TGLayerFx.TYPES) add('Layer Style', FX_NAMES[t] + '…', () => openFx({ kind: 'layer' }, t)); }
  else add('Layer Style', 'Typeface styles…', () => openFx({ kind: 'typeface' }), 'F');
  add('Layer Style', 'Brush processor', () => openFx({ kind: 'brush' }), 'Shift N');
  add('Window', 'Maximize the window in use', () => cmdMaximize(), 'Shift \\');
  return out;
}
// Every word typed must be in the row's name, or start a word of what it is also known by. Little words (a, the, add, make…) are left
// out unless they are all there is; spelling is met half way (color, center, gray, a plural s). Best first: names that start
// with what was typed, then names, then other words, rows that can't run now last. Nothing: the rows most of the words fit.
const CMD_SMALL = new Set('a an the to my your of on in into for with and or it this that i is how do can add make change set put use get want something'.split(' '));
const cmdNorm = s => s.toLowerCase().replace(/×/g, 'x').replace(/colou?r/g, 'color').replace(/centre/g, 'center').replace(/grey/g, 'gray').replace(/[’']/g, '').replace(/ise\b/g, 'ize');
const cmdStem = w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
function cmdFilter(q) {
  const typed = cmdNorm(q).split(/[\s,/]+/).filter(Boolean);
  if (!typed.length) {
    for (const it of cmdItems) it.via = '';
    const last = cmdRecent.map(id => cmdItems.find(it => it.run && cmdId(it) === id)).filter(Boolean);
    for (const it of last) it.via = 'recent';
    return [...last, ...cmdItems.filter(it => it.run && !last.includes(it)).slice(0, 80)];
  }
  const main = typed.filter(w => !CMD_SMALL.has(w)), words = (main.length ? main : typed).map(cmdStem), first = typed.join(' '), means = (CMD_FIRST.find(f => f[0].test(first)) || [])[1];
  const score = it => {
    const label = cmdNorm(it.label), group = cmdNorm(it.group), known = it.words ? cmdNorm(it.words) : '', starts = (s, w) => (' ' + s.replace(/[^\p{L}\p{N}%+]+/gu, ' ')).includes(' ' + w);
    let sum = 0, n = 0, via = '';
    for (const w of words) {
      const v = starts(label, w) ? 6 : label.includes(w) ? 3 : starts(known, w) ? 4 : group.includes(w) ? 2 : 0;
      if (v === 4 && !via) via = w;
      if (v) n++; sum += v;
    }
    if (label === first) sum += 20; else if (label.startsWith(first)) sum += 12; else if (label.includes(first)) sum += 6;
    if (means && it.run && means.test(cmdId(it))) { sum += 40; n = words.length; } else if (it.run && cmdRecent.includes(cmdId(it))) sum += 1;      // (used lately: before its equals)
    const all = known.split(', '), k = all.findIndex(p => p === first), k2 = k >= 0 ? k : all.findIndex(p => p.startsWith(first) || words.every(w => starts(p, w)));      // (the whole phrase is what it is known by)
    if (k >= 0) sum += 8; else if (k2 >= 0) sum += 4;
    it.via = via && it.words ? it.words.split(', ')[k2 >= 0 ? k2 : all.findIndex(p => starts(p, via))] || '' : '';
    return [sum - (it.run ? 0 : 5), n];
  };
  const scored = cmdItems.map((it, i) => [it, score(it), i]), best = (list) => list.sort((a, b) => b[1][0] - a[1][0] || a[2] - b[2]).map(s => s[0]).slice(0, 60);
  const hit = scored.filter(s => s[1][1] === words.length);
  if (hit.length) return best(hit);
  const most = Math.max(...scored.map(s => s[1][1]));
  return words.length > 1 && most ? best(scored.filter(s => s[1][1] === most && s[1][0] >= 4)).slice(0, 12) : [];
}
function cmdRender() {
  cmdShown = cmdFilter(cmdIn.value);
  cmdSel = clamp(cmdSel, 0, Math.max(0, cmdShown.length - 1));
  cmdList.replaceChildren(...cmdShown.map((it, i) => {
    const row = document.createElement('div');
    row.className = 'cmd-row' + (i === cmdSel ? ' on' : '') + (it.run ? '' : ' off'); row.id = 'cmd-' + i;
    row.setAttribute('role', 'option'); row.setAttribute('aria-selected', i === cmdSel ? 'true' : 'false');
    const g = document.createElement('span'); g.className = 'cmd-g'; g.textContent = it.group;
    const l = document.createElement('span'); l.className = 'cmd-l'; l.textContent = (it.on ? '✓ ' : '') + it.label;
    row.append(g, l);
    if (!it.run) { row.setAttribute('aria-disabled', 'true'); const w = document.createElement('span'); w.className = 'cmd-w'; w.textContent = it.why; row.append(w); }
    else if (it.via) { const w = document.createElement('span'); w.className = 'cmd-w'; w.textContent = it.via; row.append(w); }      // (the word it was found by)
    if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; row.append(k); }
    row.addEventListener('pointerdown', ev => { ev.preventDefault(); cmdRun(it); });
    row.addEventListener('pointermove', () => { if (cmdSel !== i) { cmdSel = i; cmdMark(); } });
    return row;
  }));
  if (!cmdShown.length) cmdList.append(Object.assign(document.createElement('div'), { className: 'cmd-none', textContent: 'Nothing found. Try another word for it, or ? for every shortcut' }));
  cmdIn.setAttribute('aria-activedescendant', cmdShown.length ? 'cmd-' + cmdSel : '');
}
function cmdMark() {
  [...cmdList.children].forEach((r, i) => { r.classList.toggle('on', i === cmdSel); r.setAttribute('aria-selected', i === cmdSel ? 'true' : 'false'); });
  cmdList.children[cmdSel]?.scrollIntoView({ block: 'nearest' });
  cmdIn.setAttribute('aria-activedescendant', 'cmd-' + cmdSel);
}
function cmdOpen() {
  if (!cmdBox.hidden) return cmdClose();
  closePop();
  cmdFrom = document.activeElement !== document.body ? document.activeElement : null;
  cmdItems = cmdGather(); cmdIn.value = ''; cmdSel = 0;
  cmdBox.hidden = false;
  cmdRender();
  cmdIn.focus();
}
function cmdClose() {
  if (cmdBox.hidden) return;
  cmdBox.hidden = true;
  if (cmdBox.contains(document.activeElement)) document.activeElement.blur();
  if (cmdFrom && cmdFrom.isConnected && kbdMode()) cmdFrom.focus();
  cmdFrom = null;
}
function cmdRun(it) { if (!it.run) return toast(it.why); cmdUsed(it); cmdClose(); try { it.run(); } catch (e) { toast('That did not work: ' + (e && e.message || e)); } }
cmdIn.addEventListener('input', () => { cmdSel = 0; cmdRender(); });
cmdIn.addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (cmdShown.length) { cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + cmdShown.length) % cmdShown.length; cmdMark(); } }
  else if (e.key === 'Enter') { e.preventDefault(); if (cmdShown[cmdSel]) cmdRun(cmdShown[cmdSel]); }
  else if (e.key === 'Escape' || e.key === 'Tab' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p')) { e.preventDefault(); cmdClose(); }
});
addEventListener('pointerdown', e => { if (!cmdBox.hidden && !cmdBox.contains(e.target)) cmdClose(); }, true);

/* ----- the tool pie: hold ` ----- */
const PIE_WAIT = 170, PIE_R = 92, PIE_W = 1.3, PIE_DEAD = 22;      // ms before the ring shows; its radius, and how much wider than high it is (the names lay over one another on a circle); how far the pointer must go to pick
const pieEl = document.createElement('div');
pieEl.id = 'toolPie'; pieEl.className = 'ui'; pieEl.hidden = true; pieEl.setAttribute('aria-hidden', 'true');
document.body.append(pieEl);
let pie = null;                         // { c: [x, y], tools, timer, shown, pick }
// each mode's tools in the command palette (`paletteTools`) and on the tool pie (`pieTools`), app-modes.js
const pieTools = () => modeHook('pieTools');
defineMode('design', { pieTools: () => ['move', 'hand', 'pen', 'node', 'text', 'brush', 'line', 'eraser'], paletteTools: () => ['move', 'hand', ...PSEL_TOOLS, 'pen', 'node', 'text', 'board', 'frame3d', 'shapes', 'vrect', 'vellipse', 'vline', 'sbuild', 'crop', 'bucket', 'gradient', 'brush', 'line', 'width', 'shape', 'eraser', 'stamp', 'heal', 'spot'] });
defineMode('lettering', { pieTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'eraser'], paletteTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'eraser'] });
defineMode('font', { pieTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'pencil', 'eraser'], paletteTools: () => ['move', 'pen', 'node', 'brush', 'line', 'width', 'shape', 'pencil', 'rect', 'fill', 'eraser'] });
// the tool the pointer points at from the centre: the first is straight up, the rest go round clockwise
function piePick() {
  const dx = cmdAt[0] - pie.c[0], dy = cmdAt[1] - pie.c[1];
  if (Math.hypot(dx, dy) < PIE_DEAD) return -1;
  const n = pie.tools.length, a = (Math.atan2(dy, dx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / (Math.PI * 2 / n)) % n;
}
function pieShow() {
  pie.shown = true;
  const n = pie.tools.length;
  pieEl.replaceChildren(...pie.tools.map((t, i) => {
    const a = -Math.PI / 2 + i * Math.PI * 2 / n, b = document.createElement('div');
    b.className = 'pie-item' + (t === tool ? ' cur' : '');
    b.style.left = (Math.cos(a) * PIE_R * PIE_W) + 'px'; b.style.top = (Math.sin(a) * PIE_R) + 'px';
    b.innerHTML = icon(t) + '<span></span><kbd></kbd>';
    b.querySelector('span').textContent = TOOL_INFO[t][0].split(' — ')[0];
    b.querySelector('kbd').textContent = TOOL_INFO[t][1];
    return b;
  }));
  pieEl.style.left = pie.c[0] + 'px'; pieEl.style.top = pie.c[1] + 'px';
  pieEl.hidden = false;
  pieMark();
}
function pieMark() {
  if (!pie) return;
  pie.pick = piePick();
  if (pie.shown) [...pieEl.children].forEach((b, i) => b.classList.toggle('on', i === pie.pick));
}
function pieEnd(take) {
  if (!pie) return;
  clearTimeout(pie.timer);
  const p = pie; pie = null;
  pieEl.hidden = true;
  if (take && p.pick >= 0) { setTool(p.tools[p.pick]); if (!p.shown) toast(TOOL_INFO[p.tools[p.pick]][0].split(' — ')[0]); }      // (a flick: say what was taken)
}
addEventListener('pointermove', () => { if (pie) pieMark(); }, true);
addEventListener('blur', () => pieEnd(false));

/* ----- the window in use, filling the work area (Shift \) ----- */
function cmdMaximize() {
  const was = document.querySelector('.panel.maxed');
  if (was) { was.classList.remove('maxed'); relayout(); afterShow(was.id.slice(2)); return; }
  const id = activeWin && shownIn(activeWin) ? activeWin : PANEL_IDS.find(shownIn);
  if (!id) return toast('No window is open to maximize');
  panelEl(id).classList.add('maxed');
  afterShow(id);
  if (id === 'brush') setTimeout(() => nodeUI.refresh(), 0);
  toast(panelName(id) + ' fills the work area: Shift \\ or Esc puts it back');
}

/* ----- keys ----- */
addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && !e.altKey && k === 'p') { e.preventDefault(); e.stopImmediatePropagation(); return cmdOpen(); }      // (never the browser's Print)
  if (modeHook('ownsPlainKeys')) return;      // (a mode whose view owns the keys, the 3D mode: no tool pie or pointer-scoped keys)
  if (!cmdBox.hidden || cmdTyping(e)) return;
  if (e.key === 'Escape' && document.querySelector('.panel.maxed')) cmdMaximize();
  if (kbdNav(e)) return;
  if (e.code === 'Backquote' && !mod && !e.altKey && !e.shiftKey) {      // hold `: the tool pie
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || pie) return;
    pie = { c: cmdAt.slice(), tools: pieTools().filter(t => TOOL_INFO[t]), shown: false, pick: -1, timer: 0 };
    if (!pie.c[0] && !pie.c[1]) pie.c = [innerWidth / 2, innerHeight / 2];
    pie.timer = setTimeout(() => { if (pie) pieShow(); }, PIE_WAIT);
    return;
  }
  if (e.key === '|' && !mod && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); return cmdMaximize(); }
  // where the pointer is decides what a key means
  if (mod && !e.altKey && !e.shiftKey && k === 'd' && designing() && !cmdOverIs('#p-brush') && !e.target.closest?.('#p-brush')) {      // (a pixel selection, a selection tool or a step takes Ctrl D first: pselDeselectKey, app-select.js)
    e.preventDefault(); e.stopImmediatePropagation(); return duplicateLayer(currentLayer().id); }
  if ((k === 'delete' || k === 'backspace') && !mod && designing() && cmdOverIs('#p-layers')) { e.preventDefault(); e.stopImmediatePropagation(); return selBoard() && !selMedia() ? deleteBoard(selBoard().id) : deleteLayer(currentLayer().id); }      // (an artboard picked by its row: it goes, not the drawing layer used last)
}, true);
addEventListener('keyup', e => { if (e.code === 'Backquote' && pie) { pieMark(); pieEnd(true); } }, true);

/* ----- right-click a glyph tile: that glyph's own menu ----- */
$('#glyphList').addEventListener('contextmenu', e => {
  const t = e.target.closest('.tile');
  if (!t) return;
  e.preventDefault();
  selectGlyph(+t.dataset.cp);
  const empty = isEmpty(G());
  openPop([
    { label: 'Copy glyph', kbd: 'Ctrl C', disabled: empty, run: () => runAct('copy') },
    { label: 'Paste glyph', kbd: 'Ctrl V', disabled: !clipboard, run: () => runAct('paste') },
    'sep',
    { label: 'Flip horizontally', disabled: empty, run: () => runAct('flipH') },
    { label: 'Flip vertically', disabled: empty, run: () => runAct('flipV') },
    { label: 'Fit width to shape', disabled: empty, run: () => runAct('fit') },
    { label: 'Pixel starter shape', run: () => runAct('trace') },
    'sep',
    { label: 'Clear glyph', kbd: 'Del', disabled: empty, run: () => runAct('clear') },
    !SET_CPS.has(curCp) && { label: 'Remove this character', run: () => runAct('remove') },      // (it was in the canvas's menu only)
  ].filter(Boolean), e.clientX, e.clientY, false, 'tileMenu');
});
