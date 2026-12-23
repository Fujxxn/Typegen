/* Typegen app: windows with a character of their own: Colours as paint chips and stickers here, and the switches of all of
   them. Shares one scope with the other app files (see app.js); drawn with the kit of app-skins.js.
     app-fun-font.js    Glyphs as a sticker album, Preview's empty slots
     app-fun-rack.js    Material as chips on a rack, History as a tape
     app-fun-3d.js      3D mode and 3D Render: instruments
     app-fun-packs.js   Seed library, Tatreez motifs and Wildstyle as packs and sticker sheets
     app-fun-start.js   the empty canvas and the first-run hint
     fun.css            how they look; every rule hangs on a class of body, fun-<switch>
   Each only dresses what the app has put there: same buttons, same order, same names and keys. A switch per window in Edit ›
   Preferences › Skins, Playful touches over all of them (skOn): off, the window is the plain one. All off under ?regress
   (?skins=on, or skSet in a scene). Check: node _test/regress/ui.js fun-colours,fun-album,fun-rack,fun-tape,fun-3d,fun-packs,fun-start */
'use strict';

/* ---------------- the switches ---------------- */
const FUN_ROWS = [['chips', 'Colours', 'Swatches as paint chips with their names, the colours used lately as stickers'], ['album', 'Glyphs and Preview', 'An album: each letter drawn is a sticker in its slot'], ['rack', 'Material', 'Samples on a rack that catch the light of the pointer'], ['tape', 'History', 'The steps on a tape to wind back and forth'], ['dash', '3D and 3D Render', 'Instruments with live figures'], ['packs', 'Seed library, Tatreez, Wildstyle', 'Packs and sticker sheets'], ['start', 'Empty canvas', 'A drawn hint for how to begin, gone when work starts']];
{
  let kept = {};
  if (!skRegress) try { kept = JSON.parse(localStorage.getItem(SK_KEY) || '{}'); } catch (e) { /* storage off */ }
  for (const [k] of FUN_ROWS) { SK_START[k] = true; SK[k] = typeof kept[k] === 'boolean' ? kept[k] : true; }
}
const FUN_ON = {};                                   // switch → what to do when it changes (each file adds its own)
function funDress(first) {
  for (const [k] of FUN_ROWS) {
    const was = document.body.classList.contains('fun-' + k), is = skOn(k);
    document.body.classList.toggle('fun-' + k, is);
    if (!first && was !== is && FUN_ON[k]) FUN_ON[k](is);
  }
}
{
  const dress0 = skDress, prefs0 = skPrefs, build0 = skBuild;
  skDress = function () { dress0(); funDress(); };
  skBuild = function () {
    build0();
    const at = $('#pfPlay').closest('.pf-opt');
    at.nextElementSibling.insertAdjacentHTML('beforebegin', `<div class="sk-touches sk-rooms">${FUN_ROWS.map(([k, n, t]) => skRow('pfT_' + k, '', n, t)).join('')}</div>`);
  };
  skPrefs = function () { prefs0(); for (const [k] of FUN_ROWS) { const b = $('#pfT_' + k); if (b) b.setAttribute('aria-checked', SK[k] ? 'true' : 'false'); } };
}

/* ---------------- Colours: paint chips ---------------- */
// plain names for colours, the nearest by eye (OKLab) is said
const FUN_NAMES = `Ink 111111,Black 000000,Coal 26262a,Graphite 3f4146,Slate 5b6470,Steel 7d8790,Ash 9b9b9b,Silver c2c5c9,Fog dcdee2,White ffffff,Chalk f4f2ec,Cream fff3d1,Ivory fffbe6,Bone e8dfc8,Sand dcc79c,Oat cdb891,Khaki b0a26a,Camel c19a5b,Bronze 9a6b2f,Umber 6b4a2b,Cocoa 4f3325,Espresso 32201a,Chestnut 7b3f2a,Rust a8431f,Brick a63a2e,Terra cc6a4a,Clay b97a5f,Blush f2c4b8,Peach ffc9a0,Apricot ffab6b,Salmon ff8c76,Coral ff6f55,Tomato f0432e,Scarlet e8212b,Red e00f1f,Cherry c0102f,Ruby 9d0f35,Wine 6b1029,Berry e01e5a,Rose f0628c,Candy ff8fb8,Baby ffc6da,Hot pink ff2f92,Magenta e6129c,Fuchsia d01fd0,Orchid c86fd6,Lilac d3b8f0,Lavender b7a7ee,Violet 8a4bd1,Purple 6d28c9,Grape 53207f,Aubergine 34163f,Indigo 3a2fb0,Ultra 2433d6,Cobalt 1350d6,Royal 2f6bea,Blue 0d99ff,Azure 3fb1ff,Sky 8fd0ff,Ice d5eefc,Powder b3cfe6,Denim 3f6a9a,Navy 13264f,Midnight 0b1330,Petrol 0c4a5c,Teal 0d8a8a,Lagoon 16b0b0,Turquoise 2fd3c6,Aqua 7fe6e0,Mint a8f0cf,Seafoam 7fd6ab,Jade 17a37c,Emerald 13b15a,Green 18c22e,Leaf 4fa832,Grass 6cbf1f,Lime a6e00f,Acid d8ff1f,Pistachio c5de90,Sage 98ab85,Olive 74782a,Moss 4f6b2f,Forest 1f5a33,Pine 113a2b,Bottle 0a2a1c,Lemon fff04a,Canary ffe11a,Yellow ffd400,Sunflower ffc21a,Amber ffa800,Marigold ff9212,Orange ff7a00,Tangerine ff5c14,Burnt d1560f,Ochre c98f1b,Mustard d6b01e,Butter ffe99a,Brass b8973f`
  .split(',').map(s => [s.slice(0, -7), funLab(...hexToRgb('#' + s.slice(-6)))]);
function funLab(r, g, b) {
  [r, g, b] = [r, g, b].map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
const FUN_SAID = new Map();                          // (asked for every swatch at every redraw of the window)
function funColourName(hex) {
  if (FUN_SAID.has(hex)) return FUN_SAID.get(hex);
  const a = funLab(...hexToRgb(hex));
  let best = '', least = Infinity;
  for (const [n, b] of FUN_NAMES) { const d = (a[0] - b[0]) ** 2 + 2.2 * ((a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2); if (d < least) { least = d; best = n; } }
  if (FUN_SAID.size > 500) FUN_SAID.clear();
  FUN_SAID.set(hex, best);
  return best;
}
const FUN_CHIPS = 24;                                // more swatches than this: small chips, the name in the tooltip only
let funPicked = null;                                // the swatch just pressed: it alone clicks in
function funTape(hex) {                              // the colour in hand, on a strip of label tape in the area's dark corner
  const area = $('#colourBody .col-area');
  if (!area || !isHex(hex)) return;
  const tape = area.querySelector('.fn-tape') || area.appendChild(skEl('i', { className: 'fn-tape' })), n = swatchName(hex) || funColourName(hex);
  tape.setAttribute('aria-hidden', 'true');
  if (tape.textContent !== n) tape.textContent = n;
}
function funChips() {
  const box = $('#colourBody');
  if (!skOn('chips') || !box || !designing() || !layout.colours.open || colPicking) return;
  const now = colourNow();
  if (now.ok) funTape(now.hex || '#111111');
  const own = swatchesOf(), few = own.length <= FUN_CHIPS;
  for (const grid of box.querySelectorAll('.col-grid')) {
    const recent = grid.classList.contains('col-recent'), pal = grid.classList.contains('col-pal');
    grid.classList.add(recent ? 'fn-stickers' : 'fn-chips');
    if (!recent && (pal || !few)) grid.classList.add('small');
    [...grid.children].forEach((b, i) => {
      if (b.classList.contains('col-add')) return;
      const hex = recent ? recentColours[i] : pal ? null : own[i];
      b.style.setProperty('--c', b.style.backgroundColor); b.style.background = '';
      if (recent) b.style.setProperty('--r', ((i * 47) % 17 - 8) + 'deg');
      if (hex && !recent && few) b.append(skEl('span', { className: 'fn-name', ariaHidden: 'true' }, `<b>${skEsc(swatchName(hex) || funColourName(hex))}</b><small>${hex.slice(1).toUpperCase()}</small>`));
      if (hex && !b.title.includes('·')) b.title = b.title.replace(/^(#\w{6})/, '$1 · ' + funColourName(hex));
      if (hex && funPicked === hex && !recent) b.classList.add('fn-click');
    });
  }
  funPicked = null;
  measureFit('colours');
}
{
  const render0 = renderColours, apply0 = applyColour;
  renderColours = function () { const r = render0.apply(this, arguments); funChips(); return r; };
  applyColour = function (hex, live) { const r = apply0.apply(this, arguments); if (live && skOn('chips')) funTape(hex); return r; };
  // (before the window's own handler builds it anew)
  $('#colourBody').addEventListener('click', e => { const b = e.target.closest('.fn-chips .col-sw:not(.col-add)'); if (b && skOn('chips')) { funPicked = '#' + (b.title.match(/^#(\w{6})/) || ['', ''])[1].toLowerCase(); skSound('click'); } }, true);
  FUN_ON.chips = () => renderColours();
}

funDress(true);
