/* Typegen app: brush panels (circuit, ironwork, wing blade), the brush status strip, how-to thumbnails.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ----- circuit elements panel: shown while a circuit brush is in hand ----- */

const CIRCUIT_ELS = [
  ['', 'Trace', 'Draw a trace. Each free end gets a drilled pad; an end let go on another trace joins it.', '<path d="M6 22h8l8-8h4"/><circle cx="5" cy="22" r="3"/><circle cx="27" cy="14" r="3"/>'],
  ['bare', 'Link', 'A trace with no pads, for joining things up.', '<path d="M4 22h10l8-8h6"/>'],
  ['bundle', 'Bundle', 'Several nested traces side by side. Lanes and gap are set below.', '<path d="M4 17h9l7-7h8M4 22h11l7-7h6M4 27h13l7-7h4"/>'],
  ['pad', 'Pad', 'Click for one drilled pad, drag for a row of them.', '<circle cx="16" cy="16" r="8"/><circle cx="16" cy="16" r="3"/>'],
  ['via', 'Via', 'A small drilled dot. Click for one, drag for a row.', '<circle cx="16" cy="16" r="4.5"/><circle cx="16" cy="16" r="1.6"/>'],
  ['ring', 'Ring', 'A large pad with a wide hole, like the ones along a board edge. Click, or drag for a row.', '<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="6"/>'],
  ['plane', 'Fill', 'Draw round an area to fill it solid. The outline is straightened to 45° runs.', '<path d="M6 8h14l6 6v10H6z" fill="currentColor" fill-opacity="0.35"/>'],
];
const CIRCUIT_SLIDERS = [['grid', 'Grid', 0, 1, 0.125], ['pad', 'Pad size', 1, 5, 0.1], ['hole', 'Hole', 0, 0.8, 0.02], ['bend', 'Bend', 0, 3, 0.05], ['lanes', 'Lanes', 2, 8, 1], ['gap', 'Lane gap', 0.3, 4, 0.1]];

(function buildCircuitPanel() {
  const grid = $('#circuitEls'), body = $('#circuitRows');
  for (const [id, name, hint, svg] of CIRCUIT_ELS) {
    const b = document.createElement('button');
    b.dataset.el = id; b.title = hint;
    b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
    b.onclick = () => { ui.element = id; syncCircuit(); draw(); };
    grid.append(b);
  }
  const row = (label, min, max, step, get, set, done) => {
    const el = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output');
    el.className = 'row'; name.textContent = label;
    Object.assign(input, { type: 'range', min, max, step });
    const show = () => { input.value = get(); out.textContent = (+get()).toFixed(step < 0.1 || step === 0.125 ? 2 : step < 1 ? 1 : 0); };
    input.addEventListener('input', () => { set(+input.value); show(); });
    if (done) input.addEventListener('change', done);
    el.append(name, input, out); el.show = show;
    body.append(el);
  };
  row('Trace width', 0.05, 2, 0.05, () => ui.brushW, v => { ui.brushW = v; nodeUI.preview(); draw(); });
  const node = () => BR.circuitNode(circuitBrush());
  let armed = false;                               // one undo step per slider drag
  for (const [k, label, min, max, step] of CIRCUIT_SLIDERS)
    row(label, min, max, step, () => { const n = node(); return n ? BR.paramsOf(n)[k] : min; }, v => {
      const n = node();
      if (!n) return;
      if (!armed) { checkpoint(); armed = true; }
      n.params[k] = v; cache.clear(); draw(); drawPreview(); scheduleSave();
    }, () => { armed = false; fontChanged(); nodeUI.refresh(); });
  $('#circuitVia').addEventListener('change', e => {
    const n = node();
    if (!n) return;
    checkpoint(); n.params.joints = e.target.checked ? 'via' : 'plain'; fontChanged(); nodeUI.refresh();
  });
})();

// Open the panel while a circuit brush is in hand, close it otherwise, and show the current choices.
let circuitOn = false;
function syncCircuit() {
  const b = circuitBrush(), on = !!b && (tool === 'brush' || tool === 'line');
  if (layout.circuit.open) { layout.circuit.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (circuitOn !== on) {
    circuitOn = on;
    if (on && ui.brushW > 0.6) { ui.brushW = 0.2; nodeUI.preview(); }          // a trace is a thin thing: don't start with a marker-sized one
  }
  if (!on) return;
  $$('#circuitEls button').forEach(x => x.classList.toggle('on', x.dataset.el === ui.element));
  $('#circuitHint').textContent = CIRCUIT_ELS.find(x => x[0] === ui.element)[2];
  $$('#circuitRows .row').forEach(r => r.show && r.show());
  $('#circuitVia').checked = BR.paramsOf(BR.circuitNode(b)).joints === 'via';
}

/* ----- ironwork elements panel: shown while an ironwork brush is in hand ----- */

const IRON_ELS = [
  ['', 'Bar', 'A straight bar, turned level, upright or onto 45° when drawn close to it. An end let go near another piece runs onto it, and beside a row of bars it takes their spacing. Click for a rivet.', '<path d="M16 4v24"/>'],
  ['post', 'Post', 'A heavy bar, for gate posts and rails. Its weight is Frame weight times the bar width.', '<path d="M16 4v24" stroke-width="4.5"/>'],
  ['gate', 'Gate', 'Drag a box for a whole gate in the design picked below. It is made of ordinary pieces: erase, move or add to any of them.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 23h20M11 23V9M16 23V5M21 23V9"/>'],
  ['pales', 'Pales', 'Drag across a space for a row of evenly spaced bars. Each runs from the piece below it to the piece above it, so under an arch they come out at the right heights. Drag along a rail to stand them on it. They take the spacing of bars already standing.', '<path d="M5 27h22M5 27V12M10.5 27V8M16 27V6M21.5 27V8M27 27V12M5 12c4-9 18-9 22 0"/>'],
  ['fill', 'Fill', 'Click inside a gap to compose scrollwork that fits it. Pick what below, or click a filled gap again to try the next motif. In a long gap each click takes the next even slot.', '<path d="M5 5h22v22H5zM16 27c-3-1-8-4-8-10 0-4 5-5 5-1M16 27c3-1 8-4 8-10 0-4-5-5-5-1"/>'],
  ['scroll', 'Scroll', 'Draw a sweep. A free end curls up, as large as the room allows; an end let go on another piece joins it instead.', '<path d="M8 27c-3-9 1-18 9-20 5-1 8 3 7 6s-5 3-6 1"/>'],
  ['twist', 'Twist', 'A twisted bar. Fits other pieces the way a bar does.', '<path d="M16 3v26M12 7l8 4M12 13l8 4M12 19l8 4"/>'],
  ['wave', 'Wave', 'An evenly waved bar, with a whole number of waves between its two ends.', '<path d="M16 3c-6 3-6 5 0 8s6 5 0 8-6 5 0 8"/>'],
  ['hoop', 'Ring', 'Click in a gap for a ring that fills it, or drag from the centre for a ring that size.', '<circle cx="16" cy="16" r="10"/>'],
  ['frame', 'Frame', 'Drag a box for a frame.', '<path d="M7 5h18v22H7z"/>'],
  ['arch', 'Arch', 'Drag a box for a frame with a round top.', '<path d="M7 27V14a9 9 0 0118 0v13z"/>'],
  ['spear', 'Finial', 'Click near the end of a bar for a fleur-de-lis on it, or drag from the end to make it as long as the drag. Elsewhere, drag the way it should point.', '<path d="M16 29V19M16 3c-3 5-3 11 0 16 3-5 3-11 0-16zM16 19c-1-5-6-8-9-5-2 2 0 5 2 4M16 19c1-5 6-8 9-5 2 2 0 5-2 4M12 21h8"/>'],
  ['knot', 'Knot', 'Click on a bar for a cast knot: the bar swells and a pair of hooks curls out above a bead. Drag along the bar to size it (downwards turns it over), or across several bars to put one on each. Knots snap to the grid along the bar, so they line up across bars.', '<path d="M16 3v26M12 23h8M16 19c-2 1-8 1-8-4 0-4 5-5 5-1M16 19c2 1 8 1 8-4 0-4-5-5-5-1"/>'],
  ['husk', 'Husk', 'Click on a bar for a pair of pointed leaves round it, or drag along the bar to size it. Near the free end of a bar it caps the end. Drag across several bars for one on each.', '<path d="M16 29V5M16 22c-1-6-4-9-8-11M16 22c1-6 4-9 8-11M13 23h6"/>'],
  ['basket', 'Basket', 'Click on a bar to open it into a cage with small curls inside, or drag along the bar to size it. Drag across several bars for one on each.', '<path d="M16 3v26M16 7c-7 5-7 13 0 18M16 7c7 5 7 13 0 18M13 7h6M13 25h6"/>'],
];
// What Fill composes, as pictures to pick from (shown while Fill is the element in hand).
const IRON_MOTIFS = [
  ['auto', 'Auto', 'A heart, or an S scroll in a tall gap.', '<path d="M6 6h20v20H6z" stroke-dasharray="3 3"/><path d="M12 20l4-8 4 8"/>'],
  ['heart', 'Heart', 'Two scrolls rising from the floor of the gap.', '<path d="M16 27c-4-2-9-6-9-12 0-5 6-6 6-1M16 27c4-2 9-6 9-12 0-5-6-6-6-1"/>'],
  ['s', 'S', 'One S scroll with a curl at each end.', '<path d="M12 27c-5-1-5-8 0-10l8-2c5-2 5-9 0-10"/>'],
  ['lyre', 'Lyre', 'Two scrolls that bow out, draw in at the waist and open again.', '<path d="M16 28c-5-1-9-5-7-10 1-3 5-4 5-8 0-3-2-5-5-5M16 28c5-1 9-5 7-10-1-3-5-4-5-8 0-3 2-5 5-5"/>'],
  ['cees', 'C scrolls', 'Two C scrolls back to back, with a ring where they meet.', '<path d="M7 5c5 2 8 6 8 11s-3 9-8 11M25 5c-5 2-8 6-8 11s3 9 8 11"/><circle cx="16" cy="16" r="1.5"/>'],
  ['quatre', 'Quatrefoil', 'Four lobes round a ring.', '<circle cx="16" cy="16" r="2"/><path d="M12 12c-2-5 10-5 8 0M20 12c5-2 5 10 0 8M20 20c2 5-10 5-8 0M12 20c-5 2-5-10 0-8"/>'],
  ['rings', 'Rings', 'Rings touching each other and the sides, as many as fit.', '<circle cx="9.5" cy="16" r="5.5"/><circle cx="22.5" cy="16" r="5.5"/>'],
];

// What a Gate drag lays out, as pictures to pick from (shown while Gate is the element in hand).
const IRON_GATES = [
  ['railing', 'Railing', 'Bars under an arch, a row of knots and of husks, rings along the bottom.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 23h20M11 23V9M16 23V5M21 23V9M9 14h14"/><circle cx="11" cy="25.5" r="1.6"/><circle cx="16" cy="25.5" r="1.6"/><circle cx="21" cy="25.5" r="1.6"/>'],
  ['grid', 'Scroll grid', 'Bars and rails under an arch with every cell filled: a rosette, rings, two tiers of scrolls leaning alternate ways, rings.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 13h20M6 16h20M6 25h20M6 20.5h20M11 13v15M16 13v15M21 13v15M9 20l1-3M13 17l1 3M19 20l1-3M23 17l1 3"/><circle cx="16" cy="8.5" r="2.5"/>'],
  ['scrolls', 'Scrolls', 'Two leaves under an arch: C scrolls, lyres, and hearts below the rail.', '<path d="M6 28V13a10 10 0 0120 0v15zM6 20h20M16 4v16M9 9c3 2 3 6 0 8M13 9c-3 2-3 6 0 8M19 9c3 2 3 6 0 8M23 9c-3 2-3 6 0 8M11 27c-3-2-3-5 0-5M21 27c3-2 3-5 0-5"/>'],
  ['nested', 'Arch in arch', 'A heavy inner gate inside a light outer arch, with a strip of scrolls down each side.', '<path d="M5 28V14a11 11 0 0122 0v14z" stroke-width="1"/><path d="M10 28V15a6 6 0 0112 0v13zM16 9v19M10 20h12M10 23h12"/><path d="M7 17c2 1 2 3 0 4M25 17c-2 1-2 3 0 4" stroke-width="1"/>'],
  ['panels', 'Panels', 'A flat-topped gate in three bands: quatrefoils, bars with knots, hearts.', '<path d="M6 5h20v23H6zM6 11h20M6 22h20M11 11v11M16 11v11M21 11v11"/><circle cx="11" cy="8" r="1.6"/><circle cx="21" cy="8" r="1.6"/><path d="M13 27c-3-2-2-4 0-3M19 27c3-2 2-4 0-3"/>'],
];

// The panel has no sliders. Sizes come from the drawing itself: a ring, finial, knot, husk or basket is as large as it
// is dragged, a curl as large as its scroll and its room allow, a row of pales as close as the bars already standing.
// Bar width is the size control of the brush strip. (Every number is still there in the node editor.)
(function buildIronPanel() {
  const fill = (grid, list, pick) => {
    for (const [id, name, hint, svg] of list) {
      const b = document.createElement('button');
      b.dataset.el = id; b.title = hint;
      b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
      b.onclick = () => pick(id);
      grid.append(b);
    }
  };
  const node = () => BR.ironNode(ironBrush());
  const set = (k, v) => { const n = node(); if (!n) return; checkpoint(); n.params[k] = v; fontChanged(); nodeUI.refresh(); syncIron(); };
  fill($('#ironEls'), IRON_ELS, id => { ui.iron = id; syncIron(); draw(); });
  fill($('#ironMotifs'), IRON_MOTIFS, id => { set('motif', id); ui.iron = 'fill'; syncIron(); });
  fill($('#ironGates'), IRON_GATES, id => { set('gate', id); ui.iron = 'gate'; syncIron(); });
  $('#ironMirror').addEventListener('change', e => { ui.mirror = e.target.checked; });
  $('#ironCurl').addEventListener('change', e => set('ends', e.target.checked ? 'curl' : 'taper'));
  $('#ironTops').addEventListener('change', e => set('tops', e.target.checked ? 'husk' : 'none'));
  $('#ironCollars').addEventListener('change', e => set('collars', e.target.checked ? 'on' : 'off'));
})();

// Open the panel while an ironwork brush is in hand, close it otherwise, and show the current choices.
let ironOn = false;
function syncIron() {
  const b = ironBrush(), on = !!b && !circuitBrush() && (tool === 'brush' || tool === 'line');
  if (layout.iron.open) { layout.iron.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (ironOn !== on) {
    ironOn = on;
    if (on && ui.brushW > 0.3) { ui.brushW = 0.12; nodeUI.preview(); }         // iron bars are thin: don't start with a marker-sized one
  }
  if (!on) return;
  const p = BR.paramsOf(BR.ironNode(b));
  $$('#ironEls button').forEach(x => x.classList.toggle('on', x.dataset.el === ui.iron));
  $('#ironHint').textContent = IRON_ELS.find(x => x[0] === ui.iron)[2];
  $('#ironMotifs').hidden = ui.iron !== 'fill';                                // the motif pictures belong to Fill
  $$('#ironMotifs button').forEach(x => x.classList.toggle('on', x.dataset.el === p.motif));
  $('#ironGates').hidden = ui.iron !== 'gate';                                 // and the designs to Gate
  $$('#ironGates button').forEach(x => x.classList.toggle('on', x.dataset.el === p.gate));
  $('#ironCollars').checked = p.collars === 'on';
  $('#ironMirror').checked = ui.mirror;
  $('#ironCurl').checked = p.ends === 'curl';
  $('#ironTops').checked = p.tops !== 'none';
}
/* ----- Wing blade panel: pieces, one-drag wings, armour cuts, looks ----- */
// [id, name, hint, picture]
// Pictures for the strip's switches and chips (defined up here: the strip is first drawn while the file is still loading).
const WING_ICONS = {
  cut: '<path d="M5 22l3 4 19-18-2-2z"/><path d="M13 14l5 4-1-7z" fill="currentColor" stroke="none"/><path d="M4 8h6M7 5v6" stroke-width="0"/>',
  mirror: '<path d="M16 4v24" stroke-dasharray="3 3"/><path d="M12 9L4 23h8zM20 9l8 14h-8z"/>',
  style: '<path d="M5 24l3 3 19-19-2-2z"/><path d="M19 5l1.5 3L24 9.5 20.5 11 19 14l-1.5-3L14 9.5 17.500 8z" fill="currentColor" stroke="none"/>',
  adjust: '<path d="M5 10h22M5 16h22M5 22h22"/><circle cx="11" cy="10" r="2.6" fill="var(--panel)"/><circle cx="21" cy="16" r="2.6" fill="var(--panel)"/><circle cx="14" cy="22" r="2.6" fill="var(--panel)"/>',
  switches: '<rect x="5" y="7" width="22" height="8" rx="4"/><circle cx="23" cy="11" r="2" fill="currentColor"/><rect x="5" y="18" width="22" height="8" rx="4"/><circle cx="9" cy="22" r="2" fill="currentColor"/>',
};
const WING_ELS = [
  ['auto', 'Auto', 'Just draw. A long stroke is a lance, a short one a thorn, one rooted in the side of a blade a spike, one bridging two pieces a plate.', '<path d="M5 26L27 6"/><path d="M19 7l2-3 2 3 3 1-3 1-2 3-2-3-3-1z" fill="currentColor" stroke="none"/>'],
  ['', 'Lance', 'Start at the root, pull out to the end. Start several at one place and they share a hub of fins.', '<path d="M5 22l3 4 19-18-2-2z"/>'],
  ['panel', 'Armour', 'An armour blade along the drag: broad at the root, cut on the slant, never quite the same twice. Pick a cut below; the brush size sets how broad it is.', '<path d="M4 20l1-9 9 1 1 3 13 2-1 4-14 3-8-1z"/>'],
  ['vents', 'Vents', 'A cluster of vent slots along the drag, cut out of whatever is under it - armour has none until you cut them. Hold Alt and ` to pick the slot shape.', '<path d="M5 22l3-12h3l-3 12zM12 22l3-12h3l-3 12zM19 22l3-12h3l-3 12z"/>'],
  ['wing', 'Wing', 'One drag is a whole wing: the drag is the spar, the feathers go to the side you bow the stroke towards. Pick a layout below.', '<path d="M4 8l24 3M4 8l21 9M4 8l16 14M4 8l10 17"/>'],
  ['spike', 'Spike', 'The same blade run out to a sharp point.', '<path d="M5 22l3 4 20-21z"/>'],
  ['shard', 'Shard', 'One thorn placed by hand, foot to point. Drawn from a hub it replaces the fin that would grow there.', '<path d="M8 26l8-5 9-15-17 9z"/>'],
  ['plate', 'Plate', 'A faceted slab, blunt at both ends, for the body between hubs.', '<path d="M5 19l3-6 14-5 5 5-3 6-14 5z"/>'],
  ['strut', 'Link', 'A slender tapering bar with a knuckle at each end, to hang one part off another.', '<path d="M6 25l2-5 3 1 16-15-14 17 1 3z"/>'],
  ['joint', 'Hub', 'Click for a burst of thorns round a small core, different every time. Drag to size and turn it.', '<path d="M16 3l2 9 9-3-7 7 8 6-10-2-1 9-3-9-9 4 7-8-8-5 10 1z"/>'],
];
// Vent slot shapes, for armour and for a Vents cut: [id, name, hint, picture]
const WING_VENTS = [
  ['slant', 'Slanted', 'Slots leaning the way the blade runs.', '<path d="M5 23l4-14h4l-4 14zM13 23l4-14h4l-4 14zM21 23l4-14h3l-4 14z"/>'],
  ['straight', 'Upright', 'Slots standing square to the blade.', '<path d="M6 9h4v14H6zM14 9h4v14h-4zM22 9h4v14h-4z"/>'],
  ['chevron', 'Chevron', 'V-shaped slots pointing down the blade.', '<path d="M4 9h4l4 7-4 7H4l4-7zM13 9h4l4 7-4 7h-4l4-7zM22 9h3l4 7-4 7h-3l4-7z"/>'],
  ['dash', 'Dashes', 'Two or three long slits one above the other, each a little shorter.', '<path d="M4 9h24v3H4zM4 15h20v3H4zM4 21h16v3H4z"/>'],
];
const WING_DESIGNS = [
  ['fan', 'Fan', 'A wing opened from its hinge: jet fins fanned to one side, each shorter than the last.', '<path d="M4 9l24-2-1 3-16 3zM4 9l22 7-2 2-14-4zM4 9l17 13-3 1-11-9zM4 9l8 17-3-1-5-11z"/>'],
  ['comb', 'Sweep', 'A wing folded back: a broad spar with jet fins leaving it one after another, all trailing nearly the same way.', '<path d="M3 8l26 2-1 3-25-1zM6 11l22 6-2 2-18-5zM10 13l17 9-3 1-13-7zM14 15l11 11-3-1-8-8z"/>'],
  ['tier', 'Two tiers', 'Long jet fins fanned from the hinge, and a shorter row under them.', '<path d="M4 8l24-1-1 3-17 2zM4 8l22 8-2 2-15-5zM5 13l14 8-2 1-10-5zM5 13l9 13-3-1-5-9z"/>'],
  ['stack', 'Feathers', 'Fat blunt blades side by side from one root, each a step out and shorter.', '<path d="M3 10l26-3-1 3-24 4zM4 15l21-1-1 3-19 2zM5 20l16 1-1 3-14-1z"/>'],
  ['crest', 'Cross', 'Four fat blades crossing at one middle, a shorter one beside them, thorns in the gaps: the first reference.', '<path d="M16 16L3 21l1-3zM16 16l13-6-1 3zM16 16l12 7-3 0zM16 16L5 8l3 0zM16 16l-2-8 3 6zM16 16l3 8-4-6z"/>'],
  ['pair', 'Lances', 'Two long slender lances from one hub, a spike thrown back, thorns round it: half of the second reference - draw it with Mirror.', '<path d="M12 9L5 29l2 0zM12 9l5 20-2 0zM12 9l3-7 0 6zM12 9L6 5l5 2zM12 9l7-2-5 3zM9 14l-5-2 5 0z"/>'],
];
const WING_PANELS = [
  ['chamfer', 'Slab', 'A broad blade with one shoulder stepping in.', '<path d="M3 21l1-10 9 1 1 3 14 2-1 4-14 3-8-1z"/>'],
  ['split', 'Twin', 'Two blades from one root, the lower one shorter, an open V between them.', '<path d="M3 16l2-7 13 2 11 3-1 2-18 1 12 5-1 2-16-3z"/>'],
  ['vent', 'Rake', 'The far half splits into three fingers of different lengths.', '<path d="M3 16l2-7 12 1 12 2v2l-13 1 10 2v2l-11-1 7 4-1 2-15-4z"/>'],
  ['arm', 'Arm', 'A limb with a knuckle at the root and one spur leaving its back.', '<path d="M3 17l1-5 3-2 4 2 4-8v9l14 3-1 2-18 4-6-2z"/>'],
  ['jet', 'Jet fin', 'A swept wing: straight leading edge, a step in the trailing edge, a clipped end. What wings are made of.', '<path d="M3 21l1-12 8 1 1 4 14 3 1 4-13 2-9-1z"/>'],
  ['vane', 'Vane', 'A long wing blade with a stepped shoulder.', '<path d="M3 21l1-11 8 1 1 3 16 4-1 2-14 3-8-1z"/>'],
  ['pauldron', 'Pauldron', 'A long lower plate with a shorter shoulder plate laid over it.', '<path d="M3 16l1 6 9-1 16-5-1-2-17 1zM4 14l1-6 8 1 4 5z"/>'],
  ['greave', 'Greave', 'A long limb plate with a knee and a forked end.', '<path d="M3 17l1-6 3-2 3 1 2 3 14 2 3 1-3 1 2 2-11 3-10-1z"/>'],
  ['crest', 'Crest', 'A centre piece, pointed, the same both sides.', '<path d="M4 16l3-8 9 2 13 6-13 6-9 2z"/>'],
  ['fin', 'Fin', 'A short stepped blade.', '<path d="M5 20l1-11 6 1 2 4 14 5-11 3-9-1z"/>'],
  ['pod', 'Pod', 'A chunky wing block over a shorter jaw, its end cut on the slant.', '<path d="M3 13l2-6 12 1 3 2 9 3-1 4-12-1-11-1zM5 18l10 1 8 2-2 4-11 2-5-3z"/>'],
  ['slat', 'Slats', 'Three loose slivers riding side by side, each shorter than the last.', '<path d="M3 9h22l3 3H6zM7 15h15l2 3H9zM10 21h9l2 2H11z"/>'],
  ['chevron', 'Chevrons', 'A spine of V shapes pointing down the stroke, each smaller than the last.', '<path d="M3 8h4l5 8-5 8H3l5-8zM13 10h3l4 6-4 6h-3l4-6zM21 12h2l4 4-4 4h-2l3-4z"/>'],
  ['block', 'Block', 'A heavy faceted plate with a bite out of its lower edge.', '<path d="M4 15l3-9 13 2 8 6-5 4 1 6-14 3-3-6z"/>'],
  ['shield', 'Guard', 'A lopsided kite with a hook thrown back from its shoulder.', '<path d="M6 16L3 8l6 2 5-2 15 8-1 2-12 4-8 1z"/>'],
];
const WING_TIPS = [
  ['cut', 'Cut', 'A blunt end cut on the slant.', '<path d="M4 12l18-1 6 9H4z"/>'],
  ['point', 'Point', 'A sharp point.', '<path d="M4 11l24 5-24 5z"/>'],
  ['chisel', 'Chisel', 'A square end.', '<path d="M4 11l22 2v6L4 21z"/>'],
  ['fork', 'Fork', 'A V bitten out of the end.', '<path d="M4 11l24 2-7 3 7 3-24 2z"/>'],
];
const WING_EDGES = [
  ['clean', 'Clean', 'Plain edges.', '<path d="M4 10l24 4v4L4 22z"/>'],
  ['step', 'Stepped', 'One edge comes in by stairs.', '<path d="M4 10l24 4v3h-7v2h-7v2H4z"/>'],
  ['serrate', 'Serrated', 'One edge is saw teeth.', '<path d="M4 10l24 4v3l-5 3v-3l-5 4v-3l-5 4v-3l-5 4z"/>'],
];
// Looks: one click sets the character of what is drawn next (the blade's end, edge, belly, side feathers, panel lines).
// Blades already drawn keep the look they were drawn with.
const WING_LOOKS = [
  ['lancer', 'Lancer', 'Clean wedges with blunt cut ends: the references.', '<path d="M5 24l3 3 19-19-2-2z"/>', { tipStyle: 'cut', edge: 'clean', seam: 0, notch: 0, belly: 2.2, tip: 0.04, feathers: 0, fan: 9, fins: 1, size: 0.16 }],
  ['seraph', 'Seraph', 'Pointed blades, each with three feathers; long fins.', '<path d="M5 25L28 5 9 20zM5 25L24 3 8 17zM5 25L18 3 6 15z"/>', { tipStyle: 'point', edge: 'clean', seam: 0, notch: 0, belly: 1.6, tip: 0.04, feathers: 3, fan: 8, fins: 1, size: 0.22 }],
  ['heavy', 'Heavy', 'Square-ended slabs with stepped edges and nicks.', '<path d="M4 22l2 5 21-14-1-6-5 2-1-2-6 4-1-2z"/><path d="M9 21l11-7"/>', { tipStyle: 'chisel', edge: 'step', seam: 1, notch: 1, belly: 3, tip: 0.07, feathers: 0, fan: 9, fins: 0.6, size: 0.12 }],
  ['razor', 'Razor', 'Thin serrated points, a feather each, many fins.', '<path d="M5 25L28 5l-6 9 1-4-5 8 1-4-5 8 1-4z"/>', { tipStyle: 'point', edge: 'serrate', seam: 0, notch: 0, belly: 1.4, tip: 0.02, feathers: 1, fan: 12, fins: 1.4, size: 0.2 }],
  ['raptor', 'Raptor', 'Forked ends, two feathers, nicks.', '<path d="M5 24l3 3 20-22-8 6 3-8z"/><path d="M10 21l8-8"/>', { tipStyle: 'fork', edge: 'clean', seam: 1, notch: 0, belly: 2.6, tip: 0.06, feathers: 2, fan: 10, fins: 1, size: 0.16 }],
];
// Sliders, shown only with the piece they belong to: [setting, label, min, max, step, when]
const WING_ROWS = [
  ['quills', 'Feathers', 2, 14, 1, 'wing'], ['spread', 'Spread', 10, 170, 1, 'wing'], ['sweep', 'Sweep', 10, 85, 1, 'wing'], ['falloff', 'Shortening', 0.6, 1, 0.01, 'wing'],
  ['panelW', 'Width', 1, 6, 0.1, 'panel'],
  ['belly', 'Belly', 1, 4, 0.1, 'blade'], ['tip', 'End width', 0, 0.2, 0.005, 'blade'], ['feathers', 'Side feathers', 0, 4, 1, 'blade'], ['size', 'Fin length', 0.03, 0.6, 0.01, 'blade'],
];
// Switches for the whole brush (they change every stroke drawn with it): [setting, label, value when on, hint]
const WING_SWITCHES = [
  ['body', 'Body', 2.5, 'Blades whose roots stop near each other are bridged, so a ring of blades closes into a body'],
  ['weld', 'Weld', 0.3, 'Pieces that touch are joined by a flat web in the crotch between them'],
  ['join', 'Smart joints', 1, 'Pieces settle into what they touch: a root begun just short of its host is run back into it, and armour laid along a blade lines up with it and overhangs its edge'],
  ['fins', 'Fins', 1, 'Hubs grow their own fins in the gaps between the blades'],
  ['soft', 'Soft', 1, 'Corners and points are rounded off, as in the printed references; off = knife-sharp'],
  ['detail', 'Detail', 1, 'Armour carries the slits that run with its edge; off = flat plates. Vents are always cut by hand.'],
  ['seam', 'Nicks', 1, 'The lances drawn next have a couple of nicks bitten out of one edge'],
  ['notch', 'Notch', 1, 'A machined step in each edge near the root'],
  ['straight', 'Straight', 0.1, 'Blades are drawn dead straight; off = they follow the hand'],
];
const wingP = () => { const b = wingBrush(); return b ? BR.paramsOf(BR.wingNode(b)) : null; };
function wingSet(vals) {
  const b = wingBrush(), n = b && BR.wingNode(b);
  if (!n) return;
  checkpoint(); Object.assign(n.params, vals); fontChanged(); nodeUI.refresh(); syncWing(); draw();
}
(function buildWingPanel() {
  const fill = (grid, list, pick) => {
    for (const [id, name, hint, svg] of list) {
      const b = document.createElement('button');
      b.dataset.el = id; b.title = hint;
      b.innerHTML = `<svg viewBox="0 0 32 32">${svg}</svg><span>${name}</span>`;
      b.onclick = () => pick(id);
      grid.append(b);
    }
  };
  fill($('#wingEls'), WING_ELS, id => { ui.wing = id; syncWing(); draw(); });
  fill($('#wingDesigns'), WING_DESIGNS, id => { ui.wing = 'wing'; wingSet({ wing: id }); });
  fill($('#wingPanels'), WING_PANELS, id => { ui.wing = 'panel'; wingSet({ panel: id }); });
  fill($('#wingLooks'), WING_LOOKS, id => wingSet(WING_LOOKS.find(x => x[0] === id)[4]));
  fill($('#wingTips'), WING_TIPS, id => wingSet({ tipStyle: id }));
  fill($('#wingEdges'), WING_EDGES, id => wingSet({ edge: id }));
  for (const [key, label, min, max, step, when] of WING_ROWS) {
    const row = document.createElement('label');
    row.className = 'row'; row.dataset.when = when; row.dataset.key = key;
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
    const inp = row.querySelector('input');
    inp.addEventListener('pointerdown', () => checkpoint());
    inp.addEventListener('input', () => { const n = BR.wingNode(wingBrush()); if (!n) return; n.params[key] = +inp.value; row.querySelector('output').textContent = inp.value; fontChanged(); nodeUI.refresh(); });
    $('#wingRows').append(row);
  }
  for (const [key, label, on, hint] of WING_SWITCHES) {
    const row = document.createElement('label');
    row.className = 'row check'; row.title = hint;
    row.innerHTML = `<input type="checkbox" data-key="${key}"><span>${label}</span>`;
    row.querySelector('input').addEventListener('change', e => wingSet({ [key]: e.target.checked ? on : 0 }));
    $('#wingChecks').append(row);
  }
  $('#wingMirror').addEventListener('change', e => { ui.mirror = e.target.checked; draw(); });
  $('#wingNeg').addEventListener('change', e => { ui.neg = e.target.checked; draw(); });
})();

// Open the panel while a wing blade brush is in hand, close it otherwise, and show the current choices.
// Wing blades are slender: picking the brush with a marker-sized tip in hand brings the size down once.
let wingOn = false;
function syncWing() {
  const on = !!wingBrush() && (tool === 'brush' || tool === 'line');
  if (on && !wingOn && ui.brushW > 0.7) { ui.brushW = 0.45; nodeUI.preview(); }
  wingOn = on;
  if (layout.wing.open) { layout.wing.open = false; applyPanels(); saveUI(); }   // its controls live on the brush strip now; the panel no longer opens by itself
  if (!on) return;
  const p = wingP(), piece = ui.wing === 'wing' ? 'wing' : ui.wing === 'panel' ? 'panel' : ['strut', 'joint'].includes(ui.wing) ? '' : 'blade';
  const mark = (sel, cur) => $$(sel + ' button').forEach(x => x.classList.toggle('on', x.dataset.el === cur));
  mark('#wingEls', ui.wing);
  $('#wingHint').textContent = (WING_ELS.find(x => x[0] === ui.wing) || WING_ELS[0])[2];
  $('#wingDesigns').hidden = ui.wing !== 'wing'; mark('#wingDesigns', p.wing);
  $('#wingPanels').hidden = ui.wing !== 'panel'; mark('#wingPanels', p.panel);
  mark('#wingTips', p.tipStyle); mark('#wingEdges', p.edge);
  const look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
  mark('#wingLooks', look ? look[0] : null);
  $$('#wingRows .row').forEach(r => {
    const w = r.dataset.when, key = r.dataset.key;
    r.hidden = w !== piece || (key === 'spread' && !['fan', 'crest'].includes(p.wing)) || (key === 'sweep' && !['comb', 'tier'].includes(p.wing)) || (key === 'falloff' && ['comb', 'tier'].includes(p.wing));
    const inp = r.querySelector('input');
    if (document.activeElement !== inp) inp.value = p[key];
    r.querySelector('output').textContent = +(+p[key]).toFixed(3);
  });
  $$('#wingChecks input').forEach(c => { c.checked = p[c.dataset.key] > 0; });
  $('#wingMirror').checked = ui.mirror;
  $('#wingNeg').checked = ui.neg;
}
function syncElements() { syncCircuit(); syncIron(); syncWing(); }

/* ----- brush status strip: what is in hand right now, always on screen with the brush and line tools ----- */
// Brush name (click to change), the stroke kind with the key that holds it (click to keep it on), and the size.

// [id, name, what it is for, icon]
// The Switcher (hold Tab) lists the two references: Loop and Bands. Loop has three modes on the Variant Switcher
// (Shift + Tab), the old Claws and Spines styles merged (user: "merge them, but keep both styles as toggleable ...
// claw, ribbed, mixed"). A stroke keeps its mode as st.sty ('claws' / 'spines' / 'mixed'), so old strokes draw as before.
const RIB_LOOP_MODES = [
  ['claws', 'Claw', 'Ribs across a holed spine, and the reference\'s own claws hanging off the outside of each bend: hooked, tapering, combed one way.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M14 10 q1 10 -2 16 M20 10 q2 9 -1 15 M26 11 q2 8 0 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ['spines', 'Ribbed', 'The reference\'s own ribbed spine, its pen lines laid along the stroke, with long clean arcs tapering to needle points.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M7 11 L4 28 M12 10 L10 29 M17 10 L16 29 M22 10 L23 28 M27 11 L29 26" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>'],
  ['mixed', 'Mixed', 'Both claws together: a reference claw on every rib and a sharp clean arc between each two.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M20 10 q2 9 -1 15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M14 10 L13 29 M26 11 L28 27" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>'],
];
const ribIsLoop = sty => sty !== 'bands';
const RIB_STYLES = [
  ['loop', 'Loop', 'The loop reference: a ribbed body with claws. Shift + Tab for its modes: Claw, Ribbed, Mixed.',
    '<path d="M4 10 Q16 6 28 10" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 11 q1 9 -3 15 M14 10 q1 10 -2 16 M20 10 q2 9 -1 15 M26 11 q2 8 0 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'],
  ['bands', 'Bands', 'One lumpy band with slanted stripes, combed into streaks where it starts (the band reference).',
    '<path d="M5 28 L13 4 L27 6 L19 30 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 22 L16 10 M16 24 L20 12 M20 25 L23 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'],
];
// The Adjust sheet of a node brush: the sliders worth having at hand, by the node they belong to. A brush shows the
// rows of the nodes it is built from, so every brush (yours too) gets its own strip. [node type, setting, label]
const BAR_NODE_ROWS = [
  ['smooth', 'amount', 'Smoothing'],
  ['pencil', 'jag', 'Jaggedness'], ['pencil', 'flare', 'Flared ends'], ['pencil', 'slant', 'Slanted ends'], ['pencil', 'vary', 'Uneven width'], ['pencil', 'wobble', 'Unsteady sides'], ['pencil', 'points', 'Star points'],
  ['room', 'gap', 'Room between strokes'], ['melt', 'size', 'Web at joins'],
  ['swell', 'amount', 'Lumpiness'], ['branches', 'length', 'Drip length'], ['branches', 'spacing', 'Drip spacing'], ['droplets', 'chance', 'Stray drops'],
  ['contrast', 'thin', 'Thin strokes'], ['worn', 'rough', 'Rough edge'], ['worn', 'grit', 'Grit'],
  ['tip', 'length', 'Tip length'], ['sharp', 'slant', 'Knife-cut ends'],
  ['outline', 'line', 'Pen width'], ['outline', 'wobble', 'Pen wobble'], ['outline', 'windows', 'Windows'], ['outline', 'holes', 'Holes'],
  ['ribs', 'spacing', 'Rib spacing'], ['ribs', 'claws', 'Claw reach'], ['ribs', 'stripes', 'Stripes'], ['ribs', 'fray', 'Frayed start'],
  ['dots', 'spacing', 'Dot spacing'], ['dots', 'dot', 'Dot size'], ['dots', 'fade', 'Fade at the edge'], ['dots', 'angle', 'Screen angle'],
];
// "Pick one" settings shown as chips of their own. [node type, setting, title, { value: [label, icon] }]
const BAR_NODE_PICKS = [
  ['dots', 'shape', 'Dot shape', { round: ['Round', '<circle cx="16" cy="16" r="8" fill="currentColor" stroke="none"/>'], square: ['Square', '<rect x="8" y="8" width="16" height="16" fill="currentColor" stroke="none"/>'], diamond: ['Diamond', '<path d="M16 6l10 10-10 10L6 16z" fill="currentColor" stroke="none"/>'] }],
  ['dots', 'grid', 'Dot grid', { square: ['Square grid', '<g fill="currentColor" stroke="none"><circle cx="9" cy="9" r="3"/><circle cx="23" cy="9" r="3"/><circle cx="9" cy="23" r="3"/><circle cx="23" cy="23" r="3"/></g>'], hex: ['Hex grid', '<g fill="currentColor" stroke="none"><circle cx="9" cy="8" r="3"/><circle cx="23" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><circle cx="9" cy="24" r="3"/><circle cx="23" cy="24" r="3"/></g>'] }],
];
const BAR_KINDS = [['', 'Blade', ''], ...Object.entries(HOLD_KEYS).map(([key, kind]) => [kind, KIND_NAMES[kind], key.toUpperCase()])];
const SIZE_MIN = 0.03, SIZE_MAX = 4;    // the slider is finer at the thin end, where most of the work happens
const sizeToT = w => Math.sqrt((clamp(w, SIZE_MIN, SIZE_MAX) - SIZE_MIN) / (SIZE_MAX - SIZE_MIN));
const tToSize = t => Math.round((SIZE_MIN + t * t * (SIZE_MAX - SIZE_MIN)) * 100) / 100;
let barState = '';

/* What the brush in hand offers, as data. The strip and its sheets are drawn from this and nothing else, so a new
   brush (or a new setting on an old one) is one more entry here:
     options + cur + pick   the "pick one" set shown on the strip itself
     parts                  everything else, each drawn by its type:
       { type: 'choice',   title, options, cur, pick }   pictures to pick from
       { type: 'sliders',  rows: [{ label, min, max, step, get, set, done }] }
       { type: 'switches', items: [{ label, hint, on, set, pin }] }   pin: also a button on the strip
     A part with `chip: 'Name'` shares the sheet of that name with the other parts that say the same.
     A choice without one gets a chip of its own that shows its current pick. */
let barPop = null, barArmed = false;
function barControls(mode) {
  const els = list => list.map(([id, label, hint, svg]) => ({ id, label, hint, svg }));
  const node = () => { const c = circuitBrush(); if (c) return BR.circuitNode(c); const i = ironBrush(); if (i) return BR.ironNode(i); const w = wingBrush(); return w ? BR.wingNode(w) : null; };
  const n = node(), p = n ? BR.paramsOf(n) : {};
  const setP = vals => { const x = node(); if (!x) return; checkpoint(); Object.assign(x.params, vals); fontChanged(); nodeUI.refresh(); syncElements(); draw(); };
  const sliderOn = (node, [k, label, min, max, step]) => ({
    label, min, max, step,
    get: () => { const x = node(); return x ? BR.paramsOf(x)[k] : min; },
    set: v => { const x = node(); if (!x) return; if (!barArmed) { checkpoint(); barArmed = true; } x.params[k] = v; cache.clear(); draw(); drawPreview(); scheduleSave(); },   // one undo step per drag
    done: () => { barArmed = false; fontChanged(); nodeUI.refresh(); syncElements(); },
  });
  const slider = row => sliderOn(node, row);
  const mirror = { label: 'Mirror', pin: true, on: ui.mirror, hint: 'Draw one side; the other side is drawn for you, mirrored across the middle of the glyph',
    set: v => { ui.mirror = v; syncElements(); draw(); } };
  if (mode === 'circuit') return {
    options: els(CIRCUIT_ELS), cur: ui.element, pick: id => { ui.element = id; syncCircuit(); draw(); },
    parts: [
      { type: 'sliders', chip: 'Adjust', rows: CIRCUIT_SLIDERS.map(slider) },
      { type: 'switches', chip: 'Switches', items: [{ label: 'Via where traces join', on: p.joints === 'via', set: v => setP({ joints: v ? 'via' : 'plain' }) }] },
    ],
  };
  if (mode === 'iron') return {
    options: els(IRON_ELS), cur: ui.iron, pick: id => { ui.iron = id; syncIron(); draw(); },
    parts: [
      ui.iron === 'fill' && { type: 'choice', title: 'Fill with', options: els(IRON_MOTIFS), cur: p.motif, pick: id => setP({ motif: id }) },
      ui.iron === 'gate' && { type: 'choice', title: 'Gate design', options: els(IRON_GATES), cur: p.gate, pick: id => setP({ gate: id }) },
      { type: 'switches', chip: 'Switches', items: [mirror,
        { label: 'Curl free scroll ends', on: p.ends === 'curl', set: v => setP({ ends: v ? 'curl' : 'taper' }) },
        { label: 'Cap free bar tops', on: p.tops !== 'none', set: v => setP({ tops: v ? 'husk' : 'none' }) },
        { label: 'Collars at joins', on: p.collars === 'on', set: v => setP({ collars: v ? 'on' : 'off' }) }] },
    ].filter(Boolean),
  };
  if (mode === 'wing') {
    // The strip shows one piece (the one in hand), two icon switches, and four icon chips. Everything else is reached
    // by holding a key and scrolling (see the wing switcher below) or from the piece menu. Every control carries a
    // `tip`: what the animated tooltip plays for it.
    const piece = ui.wing === 'wing' ? 'wing' : ui.wing === 'panel' ? 'panel' : ['strut', 'joint', 'vents'].includes(ui.wing) ? '' : 'blade';
    const look = WING_LOOKS.find(l => Object.entries(l[4]).every(([k, v]) => p[k] === v));
    const rows = WING_ROWS.filter(([k, , , , , when]) => when === piece && !(k === 'quills' && ['crest', 'pair'].includes(p.wing)) && !(k === 'spread' && !['fan', 'tier'].includes(p.wing))
      && !(k === 'sweep' && p.wing !== 'comb') && !(k === 'falloff' && !['fan', 'tier', 'stack'].includes(p.wing)));
    const elsT = (list, g) => list.map(([id, label, hint, svg]) => ({ id, label, hint, svg, tip: { g, id } }));
    const sub = ui.wing === 'wing' ? { type: 'choice', title: 'Wing layout', options: elsT(WING_DESIGNS, 'design'), cur: p.wing, pick: id => setP({ wing: id }) }
      : ui.wing === 'panel' ? { type: 'choice', title: 'Armour cut', options: elsT(WING_PANELS, 'cut'), cur: p.panel, pick: id => setP({ panel: id }) }
      : ui.wing === 'vents' ? { type: 'choice', title: 'Vent shape', options: elsT(WING_VENTS, 'vent'), cur: p.vent, pick: id => setP({ vent: id }) } : null;
    return {
      fold: true, options: elsT(WING_ELS, 'piece'), cur: ui.wing, pick: id => { ui.wing = id; syncWing(); draw(); },
      parts: [
        sub,
        { type: 'choice', chip: 'Style', icon: WING_ICONS.style, chipTip: { label: 'Style', hint: 'The look of what is drawn next: a ready-made look, or the blade end and edge on their own.', tip: { g: 'chip', id: 'style' } },
          title: 'Look', options: elsT(WING_LOOKS, 'look'), cur: look ? look[0] : null, pick: id => setP(WING_LOOKS.find(x => x[0] === id)[4]) },
        { type: 'choice', chip: 'Style', title: 'Blade end', options: elsT(WING_TIPS, 'tip'), cur: p.tipStyle, pick: id => setP({ tipStyle: id }) },
        { type: 'choice', chip: 'Style', title: 'Blade edge', options: elsT(WING_EDGES, 'edge'), cur: p.edge, pick: id => setP({ edge: id }) },
        rows.length && { type: 'sliders', chip: 'Adjust', icon: WING_ICONS.adjust, chipTip: { label: 'Adjust', hint: 'Fine settings for the piece in hand.', tip: { g: 'chip', id: 'adjust' } },
          rows: rows.map(r => ({ ...slider(r), hint: '', tip: { g: 'slider', id: r[0], min: r[2], max: r[3] } })) },
        { type: 'switches', chip: 'Switches', icon: WING_ICONS.switches, chipTip: { label: 'Switches', hint: 'What the brush does on its own: bridge roots into a body, grow fins, soften corners, and so on.', tip: { g: 'chip', id: 'switches' } }, items: [
          // Cut: the piece in hand is bitten out of the design instead of added
          { label: 'Cut', pin: true, svg: WING_ICONS.cut, on: ui.neg, hint: 'Take the piece in hand out of the design instead of adding it. Or just hold Alt while you draw.', tip: { g: 'pin', id: 'cut' }, set: v => { ui.neg = v; syncElements(); draw(); } },
          { ...mirror, svg: WING_ICONS.mirror, tip: { g: 'pin', id: 'mirror' } },
          ...WING_SWITCHES.map(([k, label, onVal, hint]) => ({ label, hint, on: p[k] > 0, tip: { g: 'switch', id: k, on: onVal }, set: v => setP({ [k]: v ? onVal : 0 }) }))] },
      ].filter(Boolean),
    };
  }
  if (mode === 'node') {
    // Any other node brush: what it shows comes from the nodes it is built from.
    const bid = brushId(), brush = () => font.brushes.find(x => x.id === bid), b = brush(), has = t => !!(b && b.nodes.some(x => x.type === t));
    const at = id => () => { const x = brush(); return x && x.nodes.find(q => q.id === id); };
    const rows = [], parts = [];
    for (const [type, key, label] of b ? BAR_NODE_ROWS : []) {
      if ((type === 'smooth' && has('flow')) || (type === 'outline' && has('ribs'))) continue;      // Cyber sigil: Precise does it. Ribcage: its pen is set with the style
      const nd = b.nodes.find(x => x.type === type), d = nd && BR.NODE_DEFS[type].params[key];
      if (d && !d.options) rows.push(sliderOn(at(nd.id), [key, label, d.min, d.max, d.step]));
    }
    for (const [type, key, title, opts] of b ? BAR_NODE_PICKS : []) {
      const nd = b.nodes.find(x => x.type === type);
      if (!nd) continue;
      parts.push({ type: 'choice', title, options: Object.entries(opts).map(([id, [label, svg]]) => ({ id, label, svg })), cur: BR.paramsOf(nd)[key],
        pick: id => { const x = at(nd.id)(); if (!x) return; checkpoint(); x.params[key] = id; fontChanged(); nodeUI.refresh(); draw(); } });
    }
    if (rows.length) parts.push({ type: 'sliders', chip: 'Adjust', rows });
    if (has('flow')) {
      const vars = SIGIL_VARIANTS[ui.sigilStyle];
      return {
        options: BAR_KINDS.map(([id, label, key]) => ({ id, label, key: key || 'B', demo: !!DEMOS[id],
          hint: key ? `Hold ${key} while drawing, or click to keep ${label.toLowerCase()} on` : 'The plain stroke of this brush' })),
        cur: ui.kind, pick: id => { ui.latch = id; ui.kind = id; draw(); },
        // the same choices as the Switcher (hold Tab) and the Variant Switcher (Shift + Tab)
        parts: [{ type: 'choice', title: 'Style', options: els(SIGIL_STYLE_LIST), cur: ui.sigilStyle, pick: id => { ui.sigilStyle = id; syncBar(); draw(); } },
          vars && { type: 'choice', title: 'Variation', options: els(vars), cur: ui.sigilVar[ui.sigilStyle], pick: id => { ui.sigilVar[ui.sigilStyle] = id; syncBar(); draw(); } },
          ui.sigilStyle === 'blade' && { type: 'switches', chip: 'Switches', items: [{ label: 'Precise', pin: true, on: !!ui.precise, svg: '<path d="M4 26 Q14 22 28 5 Q16 18 4 26 Z" fill="currentColor"/><circle cx="24" cy="24" r="4" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M24 18 V30 M18 24 H30" stroke="currentColor" stroke-width="1.2"/>',
            hint: 'Keep each stroke exactly where you draw it (for tracing a picture). Also on Shift + Tab.', set: v => { ui.precise = !!v; syncBar(); draw(); } }] },
          BR.SIGIL_STYLES[ui.sigilStyle] && { type: 'sliders', chip: 'Growth', rows: [{ label: 'Growth', min: 0, max: 1, step: 0.05, get: () => ui.sigilGrow, set: v => { ui.sigilGrow = v; }, done: () => { syncBar(); } }] },
          ...parts].filter(Boolean),
      };
    }
    if (has('ribs')) return { options: els(RIB_STYLES), cur: ribIsLoop(ui.ribStyle) ? 'loop' : ui.ribStyle, pick: id => { ui.ribStyle = id === 'loop' ? ui.ribLoop : id; syncBar(); draw(); },
      parts: [ribIsLoop(ui.ribStyle) && { type: 'choice', title: 'Loop mode', options: els(RIB_LOOP_MODES), cur: ui.ribStyle, pick: id => { ui.ribStyle = ui.ribLoop = id; syncBar(); draw(); } }, ...parts].filter(Boolean) };
    return { options: [], cur: '', pick: () => {}, parts };
  }
  return { options: [], cur: '', pick: () => {}, parts: [] };
}

// Parts grouped into the chips that open them.
function barChips(parts) {
  const chips = [];
  for (const part of parts) {
    if (part.bare) continue;                             // only its pinned switches show, on the strip itself
    const name = part.chip || part.title;
    let c = chips.find(x => x.name === name);
    if (!c) chips.push(c = { name, own: !part.chip, parts: [] });
    c.parts.push(part);
  }
  for (const c of chips) {
    const first = c.parts[0], now = c.own && first.options.find(o => o.id === first.cur);
    c.label = now ? now.label : c.name;
    c.svg = now ? now.svg : '';
    c.count = c.own ? 0 : c.parts.filter(x => x.type === 'switches').flatMap(x => x.items).filter(x => x.on).length;
    c.icon = first.icon || '';                           // a chip that is a picture, not a word
    c.tip = first.chipTip || (now && now.tip ? now : null);
  }
  return chips;
}

const barPopEl = document.createElement('div');
barPopEl.className = 'bb-pop ui';
barPopEl.hidden = true;
document.body.append(barPopEl);

function fillBarPop(chip) {
  barPopEl.replaceChildren();
  for (const part of chip.parts) {
    if (part.title) { const h = document.createElement('div'); h.className = 'bp-head'; h.textContent = part.title; barPopEl.append(h); }
    if (part.type === 'choice') {
      const grid = document.createElement('div');
      grid.className = 'el-grid';
      for (const o of part.options) {
        const b = document.createElement('button');
        b.className = o.id === part.cur ? 'on' : '';
        b.title = o.hint || '';
        if (o.tip) { b.title = ''; wingTipOn(b, o); }
        b.innerHTML = `<svg viewBox="0 0 32 32">${o.svg || ''}</svg>`;
        const name = document.createElement('span');
        name.textContent = o.label;
        b.append(name);
        b.onclick = () => part.pick(o.id);
        grid.append(b);
      }
      barPopEl.append(grid);
    } else if (part.type === 'sliders') {
      for (const r of part.rows) {
        const row = document.createElement('label'), name = document.createElement('span'), input = document.createElement('input'), out = document.createElement('output');
        row.className = 'row';
        if (r.tip) wingTipOn(row, r);
        name.textContent = r.label;
        Object.assign(input, { type: 'range', min: r.min, max: r.max, step: r.step });
        input.value = r.get();
        out.textContent = +(+r.get()).toFixed(3);
        input.addEventListener('input', () => { r.set(+input.value); out.textContent = +(+input.value).toFixed(3); });
        input.addEventListener('change', () => { r.done(); input.blur(); barState = ''; syncBar(); });
        row.append(name, input, out);
        barPopEl.append(row);
      }
    } else if (part.type === 'switches') {
      for (const it of part.items) {
        const row = document.createElement('label'), box = document.createElement('input'), name = document.createElement('span');
        row.className = 'row check';
        row.title = it.hint || '';
        if (it.tip) { row.title = ''; wingTipOn(row, it); }
        box.type = 'checkbox';
        box.checked = !!it.on;
        box.addEventListener('change', () => it.set(box.checked));
        name.textContent = it.label;
        row.append(box, name);
        barPopEl.append(row);
      }
    }
  }
}

// Keep the open sheet (if any) in step with the strip, sitting just above its chip.
function syncBarPop(chips) {
  const chip = chips.find(c => c.name === barPop);
  const anchor = chip && [...$$('#bbKinds .bb-chip')].find(b => b.dataset.chip === chip.name);
  if (!chip || !anchor) { barPop = null; barPopEl.hidden = true; return; }
  const dragging = !barPopEl.hidden && barPopEl.contains(document.activeElement) && document.activeElement.type === 'range';
  if (!dragging) fillBarPop(chip);              // a slider being dragged must not be rebuilt under the hand
  barPopEl.hidden = false;
  const r = anchor.getBoundingClientRect(), w = barPopEl.offsetWidth;
  barPopEl.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px';
  barPopEl.style.bottom = (innerHeight - r.top + 10) + 'px';
}
const closeBarPop = () => { if (barPop) { barPop = null; barState = ''; syncBar(); } };
document.addEventListener('pointerdown', e => { if (barPop && !barPopEl.contains(e.target) && !e.target.closest('.bb-chip')) closeBarPop(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBarPop(); });

function syncBar() {
  const show = tool === 'brush' || tool === 'line', bid = brushId(), circ = circuitBrush(), iron = !circ && ironBrush(), wing = !circ && !iron && wingBrush();
  const name = tool === 'line' && !bid ? 'Straight line' : bid ? font.brushes.find(b => b.id === bid).name
    : (NIBS.find(n => n[0] === ui.nib) || NIBS[1])[1].split(' — ')[0];
  const mode = circ ? 'circuit' : iron ? 'iron' : wing ? 'wing' : bid && tool === 'brush' ? 'node' : '';
  const cur = mode === 'circuit' ? ui.element : mode === 'iron' ? ui.iron : mode === 'wing' ? ui.wing : ui.kind;
  const own = mode === 'node' ? [ui.ribStyle, ui.sigilStyle, ui.precise, JSON.stringify(ui.sigilVar), ui.sigilGrow, JSON.stringify(font.brushes.find(b => b.id === bid).nodes.map(n => [n.type, n.params]))].join('|') : '';
  const state = [show, name, mode, cur, ui.latch, ui.brushW, ui.mirror, ui.neg, JSON.stringify((circ ? BR.circuitNode(circ) : iron ? BR.ironNode(iron) : wing ? BR.wingNode(wing) : null)?.params || 0), own].join('|');
  if (state === barState) return;
  barState = state;
  try { nodeUI.thumbs(); } catch (e) { /* (the node editor is not built yet) */ }      // a style picked in the bar: the node cards follow its engine
  $('#brushBar').hidden = !show;
  if (!show) { barPop = null; barPopEl.hidden = true; return; }
  $('#bbName').textContent = name;
  // One row whatever a brush offers. Its pieces come from barControls(): the "pick one" options sit on the strip
  // (the one in hand shows its name, the rest fold into a "more" menu when the window is narrow), and every other
  // control lives in a chip that opens a small sheet above the strip.
  const kinds = $('#bbKinds');
  kinds.replaceChildren();
  hideDemo(); hideWingTip();
  const ctl = barControls(mode), options = ctl.options, chips = barChips(ctl.parts);
  const pins = ctl.parts.filter(x => x.type === 'switches').flatMap(x => x.items).filter(x => x.pin);
  $('#bbKindSep').hidden = kinds.hidden = !options.length && !chips.length;
  const buttons = options.map(o => {
    const b = document.createElement('button'), label = document.createElement('span');
    b.className = 'bb-opt' + (o.id === ctl.cur ? ' on' : '');
    if (o.svg) b.innerHTML = `<svg viewBox="0 0 32 32">${o.svg}</svg>`;
    else { const k = document.createElement('kbd'); k.textContent = o.key; b.append(k); }
    label.textContent = o.label;
    b.append(label);
    if (o.demo) { b.onmouseenter = () => showDemo(o.id, b); b.onmouseleave = hideDemo; } else b.title = o.label + (o.hint ? ' — ' + o.hint : '');
    if (o.tip) { b.title = ''; wingTipOn(b, o); }
    b.setAttribute('aria-label', o.label);
    b.onclick = () => ctl.pick(o.id);
    kinds.append(b);
    return b;
  });
  if (options.length && (pins.length || chips.length)) { const sep = document.createElement('span'); sep.className = 'sep'; kinds.append(sep); }
  for (const t of pins) {
    const b = document.createElement('button');
    b.className = 'bb-toggle' + (t.on ? ' on' : '');
    if (t.svg) { b.innerHTML = `<svg viewBox="0 0 32 32">${t.svg}</svg>`; b.classList.add('icon'); b.setAttribute('aria-label', t.label); } else b.textContent = t.label;
    b.title = t.hint || '';
    if (t.tip) { b.title = ''; wingTipOn(b, t); }
    b.onclick = () => t.set(!t.on);
    kinds.append(b);
  }
  for (const c of chips) {
    const b = document.createElement('button'), label = document.createElement('span');
    b.className = 'bb-chip' + (barPop === c.name ? ' on' : '');
    b.dataset.chip = c.name;
    b.title = c.own ? c.name : '';
    if (c.icon) { b.innerHTML = `<svg viewBox="0 0 32 32">${c.icon}</svg>`; b.classList.add('icon'); b.setAttribute('aria-label', c.name); }
    else { if (c.svg) b.innerHTML = `<svg viewBox="0 0 32 32">${c.svg}</svg>`; label.textContent = c.label; b.append(label); }
    if (c.tip) { b.title = ''; wingTipOn(b, c.tip); }
    if (c.count) { const n = document.createElement('i'); n.textContent = c.count; b.append(n); }
    b.insertAdjacentHTML('beforeend', '<svg class="caret" viewBox="0 0 8 8"><path d="M1 5.5l3-3 3 3"/></svg>');
    b.onclick = () => { barPop = barPop === c.name ? null : c.name; barState = ''; syncBar(); };
    kinds.append(b);
  }
  // fold options off the end (never the one in hand) until the strip fits the window
  const bar = $('#brushBar'), room = Math.min(innerWidth - 16, 900), folded = [];
  let more = null;
  for (let n = options.length - 1; n >= 0 && (ctl.fold || bar.scrollWidth + 2 > room) && options.length - folded.length > (ctl.fold ? 1 : 2); n--) {   // fold: only the one in hand stays
    if (options[n].id === ctl.cur) continue;
    if (!more) {
      more = document.createElement('button');
      more.className = 'bb-more';
      more.title = ctl.fold ? 'All pieces — or hold Tab and scroll' : 'More options';
      more.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.2"/></svg>';
      more.onclick = () => {
        if (justClosed('barMore')) return;
        const r = more.getBoundingClientRect();
        openPop(folded.map(o => ({ label: o.label, kbd: o.svg ? '' : o.key, hint: o.hint, run: () => ctl.pick(o.id) })), r.left, r.top, true, 'barMore');
      };
      (buttons[options.length - 1]).after(more);
    }
    buttons[n].remove();
    folded.unshift(options[n]);
  }
  syncBarPop(chips);
  if (document.activeElement !== $('#bbSizeIn')) $('#bbSizeIn').value = sizeToT(ui.brushW);
  $('#bbSizeOut').textContent = ui.brushW.toFixed(2);
}

/* ----- how-to thumbnails: hover a stroke kind and watch it being drawn where the reference sigil uses it ----- */
// Each demo is a real stroke of the reference (centre line in the picture's pixels, 96 to a cell), drawn by the real brush.
// pts: [x, y, the reference's own half-width there]. `w` is the brush size that reproduces that stroke best (fitted, see _test/rigs/demofit.js).
const DEMOS = {
  '': { key: 'B', box: [150, 820, 500, 1260], w: 0.42, join: [true, false], text: 'Blade. Start where it is thick, pull out to the tip. Start on another blade to branch from it.',
    pts: [[447,858,24.7],[438,860,19.7],[425,863,14.1],[415,865,13.0],[405,870,12.0],[395,874,12.4],[382,877,13.1],[372,880,17.9],[359,889,22.2],[347,905,20.8],[324,931,17.2],[311,947,15.7],[296,967,14.3],[284,985,13.5],[275,999,13.0],[266,1013,12.4],[258,1027,11.9],[249,1044,11.5],[244,1056,11.9],[237,1070,10.8],[231,1081,9.9],[224,1098,8.8],[219,1108,8.4],[215,1119,7.6],[210,1132,7.0],[207,1143,6.4],[203,1154,5.8],[200,1164,5.2],[197,1177,4.7],[194,1188,4.0],[192,1199,3.8],[191,1208,3.4],[189,1220,2.5],[188,1230,2.2]] },
  thread: { key: 'X', box: [170, 840, 520, 1100], w: 0.03, join: [true, true], text: 'Thread. A thin strand strung from one blade to another.',
    pts: [[436,905,2.2],[431,907,1.1],[423,910,0.8],[417,912,0.8],[404,919,0.8],[400,921,0.8],[391,926,0.8],[383,930,0.8],[377,934,0.8],[374,937,0.8],[366,942,0.8],[361,946,0.8],[345,958,0.8],[333,969,0.6],[326,976,0.8],[296,1006,0.8],[286,1018,0.8],[274,1033,1.1],[261,1050,1.1],[259,1054,0.8]] },
  spindle: { key: 'D', box: [330, 370, 600, 800], w: 0.26, join: [false, false], text: 'Spindle. Pointed at both ends and fattest in the middle: one stroke, tip to tip.',
    pts: [[500,394,1.1],[491,410,2.1],[485,422,2.8],[481,433,3.2],[477,444,4.0],[473,455,4.5],[470,466,5.2],[468,475,5.8],[466,486,6.5],[465,496,7.5],[464,506,8.6],[463,516,9.2],[463,526,10.6],[463,536,11.8],[465,545,11.5],[467,555,11.9],[470,566,12.8],[472,576,13.9],[474,586,15.6],[473,598,15.8],[467,608,13.1],[451,627,11.9],[443,644,11.2],[440,654,9.7],[439,664,8.8],[438,674,8.6],[437,684,8.1],[437,694,7.4],[438,704,7.0],[439,714,6.0],[439,724,5.2],[441,735,4.5],[443,745,3.5],[446,755,2.8],[449,765,1.6],[452,775,0.6]] },
  body: { key: 'F', box: [520, 580, 780, 810], w: 0.29, join: [true, true], text: 'Body. Even width from end to end, for the trunk between two joints.',
    pts: [[725,636,7.5],[714,648,8.7],[702,659,10.2],[693,667,12.1],[684,672,13.3],[675,675,14.6],[665,678,17.6],[657,678,18.9],[649,678,16.8],[640,679,14.6],[633,680,14.4],[625,681,14.5],[616,681,15.2],[608,683,18.3],[601,687,22.1],[595,696,15.2],[592,707,14.2],[588,715,14.2],[582,725,14.6],[577,735,16.1],[575,743,16.3],[570,752,20.6]] },
  thorn: { key: 'Q', box: [290, 770, 470, 940], w: 0.4, join: [true, false], text: 'Thorn. A short spur: widest where it leaves the blade, tapering all the way.',
    pts: [[366,882,22.6],[365,878,20.0],[364,874,17.4],[364,870,15.1],[365,868,13.5],[365,864,11.3],[366,860,9.6],[367,855,8.1],[368,851,7.2],[370,847,6.0],[371,845,5.4],[375,837,4.0],[377,833,3.4],[384,824,1.9]] },
  carve: { key: 'O', box: [560, 505, 735, 675], w: 0.2, join: [false, false], fillFirst: 26, text: 'Carve. Draw through solid ink to cut a slit out of it.',
    pts: [[672,562,0],[660,573,0],[644,589,0],[630,603,0],[615,618,0]] },
};
let demoRaf = 0, demoImg = null, demoBrush = null;
function hideDemo() {
  cancelAnimationFrame(demoRaf); demoRaf = 0;
  const tip = $('#kindTip');
  if (tip) tip.hidden = true;
}
function showDemo(id, anchor) {
  const demo = DEMOS[id];
  let tip = $('#kindTip');
  if (!tip) {
    tip = document.createElement('div'); tip.id = 'kindTip'; tip.className = 'ui';
    tip.innerHTML = '<canvas width="360" height="400"></canvas><div class="kt-key"></div><p></p><p class="kt-note"><i></i> the reference&rsquo;s own stroke &nbsp; <b></b> what the brush draws &nbsp; grey: the rest of the reference</p>';
    document.body.append(tip);
  }
  if (!demoImg) { demoImg = new Image(); demoImg.src = 'assets/sigil-ref.png'; }
  if (!demoBrush) demoBrush = BR.defaultBrushes().find(b => b.id === 'cybersigil');
  tip.querySelector('p').textContent = demo.text;
  tip.querySelector('.kt-key').innerHTML = id ? `Hold <kbd>${demo.key}</kbd> and draw &nbsp;·&nbsp; tap <kbd>${demo.key}</kbd> to keep it on` : `Just draw &nbsp;·&nbsp; <kbd>B</kbd> brings you back here`;
  tip.hidden = false;
  const r = anchor.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = clamp(r.left + r.width / 2 - tw / 2, 8, innerWidth - tw - 8) + 'px';
  tip.style.top = Math.max(BAR_H + 8, r.top - th - 10) + 'px';
  const cvs = tip.querySelector('canvas'), g = cvs.getContext('2d'), CELL = 96;
  const [x0, y0, x1, y1] = demo.box, k = Math.min(cvs.width / (x1 - x0), cvs.height / (y1 - y0)), ox = (cvs.width - (x1 - x0) * k) / 2 - x0 * k, oy = (cvs.height - (y1 - y0) * k) / 2 - y0 * k;
  const len = [0];
  for (let i = 1; i < demo.pts.length; i++) len.push(len[i - 1] + Math.hypot(demo.pts[i][0] - demo.pts[i - 1][0], demo.pts[i][1] - demo.pts[i - 1][1]));
  const total = len[len.length - 1], t0 = performance.now();
  let context = null;
  const partial = f => {                 // the first share f of the line, in cells
    const out = [], stop = f * total;
    for (let i = 0; i < demo.pts.length; i++) {
      if (len[i] <= stop) { out.push(demo.pts[i][0] / CELL, demo.pts[i][1] / CELL); continue; }
      const a = demo.pts[i - 1], b = demo.pts[i], u = (stop - len[i - 1]) / (len[i] - len[i - 1]);
      out.push((a[0] + (b[0] - a[0]) * u) / CELL, (a[1] + (b[1] - a[1]) * u) / CELL);
      break;
    }
    return out;
  };
  const frame = now => {
    const t = ((now - t0) / 2800) % 1, f = clamp(t / 0.62, 0.02, 1);       // draw for 62% of the loop, then hold the result
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff'; g.fillRect(0, 0, cvs.width, cvs.height);
    if (!context && demoImg.complete && demoImg.naturalWidth) {
      // the rest of the reference, with this one stroke lifted out of it: the demo draws it back in
      context = document.createElement('canvas'); context.width = cvs.width; context.height = cvs.height;
      const q = context.getContext('2d');
      q.drawImage(demoImg, x0 / 2, y0 / 2, (x1 - x0) / 2, (y1 - y0) / 2, x0 * k + ox, y0 * k + oy, (x1 - x0) * k, (y1 - y0) * k);
      if (!demo.fillFirst) {
        q.setTransform(k, 0, 0, k, ox, oy); q.fillStyle = '#fff';
        for (let i = 1; i < demo.pts.length; i++) {
          const a = demo.pts[i - 1], b = demo.pts[i], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
          for (let j = 0; j <= steps; j++) { const u = j / steps; q.beginPath(); q.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + 2, 0, 7); q.fill(); }
        }
      }
    }
    if (context) { g.globalAlpha = demo.fillFirst ? 1 : 0.5; g.drawImage(context, 0, 0); g.globalAlpha = 1; }
    g.setTransform(k, 0, 0, k, ox, oy);
    if (demo.fillFirst) {                                                    // carve: the slit starts out filled in, then gets cut
      g.strokeStyle = '#000'; g.lineWidth = demo.fillFirst; g.lineCap = 'round'; g.beginPath();
      demo.pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
    }
    if (!demo.fillFirst) {
      g.fillStyle = 'rgba(13,153,255,0.45)';
      for (let i = 1; i < demo.pts.length; i++) {
        const a = demo.pts[i - 1], b = demo.pts[i], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let j = 0; j <= steps; j++) { const u = j / steps; g.beginPath(); g.arc(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.max(0.6, a[2] + (b[2] - a[2]) * u), 0, 7); g.fill(); }
      }
    }
    const pts = partial(f), done = f >= 1;
    if (pts.length >= 4) {
      const L = f * total / CELL, joined = [demo.join[0], demo.join[1] && done];
      const st = { w: demo.w, pts, s: 1, seed: 1, kind: id, thread: id === 'thread' ? 1 : 0, brush: demoBrush.id };
      const link = { join: joined, host: [joined[0] ? 0.5 : 0, joined[1] ? 0.5 : 0], frac: [0, 1], load: [joined[0] ? L : 0, joined[1] ? L : 0] };
      let contours = [];
      try { const q = partsOf(previewRun([st], [demoBrush], { budget: 3e5, links: [id === '' ? link : { join: link.join, host: link.host }] })); contours = q.ink.concat(q.cut); /* (a carve demo is all cut) */ } catch (err) { /* a demo must never break the app */ }
      g.setTransform(k * CELL, 0, 0, k * CELL, ox, oy);
      g.fillStyle = id === 'carve' ? '#fff' : '#000';
      g.fill(new Path2D(toD(contours)), 'nonzero');
    }
    g.setTransform(1, 0, 0, 1, 0, 0);                                       // the pointer
    const hx = pts[pts.length - 2] * CELL * k + ox, hy = pts[pts.length - 1] * CELL * k + oy;
    g.strokeStyle = '#0d99ff'; g.lineWidth = 3; g.beginPath(); g.arc(hx, hy, done ? 9 : 13, 0, Math.PI * 2); g.stroke();
    if (!done) { g.fillStyle = '#0d99ff'; g.beginPath(); g.arc(hx, hy, 4, 0, Math.PI * 2); g.fill(); }
    demoRaf = requestAnimationFrame(frame);
  };
  cancelAnimationFrame(demoRaf);
  demoRaf = requestAnimationFrame(frame);
}

$('#bbBrush').onclick = () => { if (!justClosed('bar')) openFlyout($('#toolbar [data-slot="draw"]'), $('#bbBrush'), 'bar'); };
$('#bbSizeIn').addEventListener('input', e => { ui.brushW = tToSize(+e.target.value); nodeUI.preview(); draw(); });
$('#bbSizeIn').addEventListener('change', e => e.target.blur());        // hand the keyboard back to the canvas
