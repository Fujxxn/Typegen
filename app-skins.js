/* Typegen app: skins and playful touches: the settings they share, the lettering drawn for them, their sounds, and
   Edit › Preferences › Skins. Shares one scope with the other app files: classic scripts, loaded in order by index.html.
     app-drive.js     Drive: exporting as a stick of drives
     app-deck.js      Command deck: the app's places on a board of tiles (F4)
     app-touches.js   the small things that answer an ordinary action
     skins.css        how all of it looks, the skins of the windows too (a class on body, only colours and light: no control moves)
   Kept in this browser. All of it is off under ?regress (?skins=on, or skSet in a scene). Check: node _test/regress/ui.js skins */
'use strict';

/* ---------------- the settings ---------------- */
const SK_KEY = 'typegen.skins.v1', skRegress = /[?&]regress\b/.test(location.search), skAsked = /[?&]skins=on\b/.test(location.search);
const SK_PANELS = ['plain', 'drive', 'deck'], SK_PLASTICS = { red: ['Red', '#e0182c'], blue: ['Blue', '#1557e6'], green: ['Green', '#17b42c'], yellow: ['Yellow', '#e2ba08'], violet: ['Violet', '#7a35e0'], smoke: ['Smoke', '#6a6f7c'] };
// play: Playful touches, over all of the touches; drive: the export card and rack; the rest one touch each
const SK_START = { panels: 'plain', plastic: 'red', drive: true, play: true, sound: false, peel: true, slot: true, stamp: true, combo: true, tag: true };
const SK = { ...SK_START };
if (skRegress && !skAsked) SK.drive = SK.play = false;
else if (!skRegress) try {
  const o = JSON.parse(localStorage.getItem(SK_KEY) || '{}');
  for (const k in SK_START) if (typeof o[k] === typeof SK_START[k]) SK[k] = o[k];
  if (!SK_PANELS.includes(SK.panels)) SK.panels = 'plain';
  if (!SK_PLASTICS[SK.plastic]) SK.plastic = 'red';
} catch (e) { /* storage off */ }
const skOn = k => SK.play && SK[k];                                  // a touch is wanted
const skStill = () => document.documentElement.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
function skDress() {
  const c = document.body.classList;
  c.toggle('sk-drive', SK.panels === 'drive'); c.toggle('sk-deck', SK.panels === 'deck');
  if (SK.panels === 'drive') document.body.dataset.plastic = SK.plastic; else delete document.body.dataset.plastic;
}
function skSet(k, v) {
  SK[k] = v;
  if (!skRegress) try { localStorage.setItem(SK_KEY, JSON.stringify(SK)); } catch (e) { /* storage off */ }
  skDress(); skPrefs();
}

/* ---------------- drawn lettering ---------------- */
// Letters drawn as lines, so they look the same on every computer: polylines on a grid 4 tall, corners rounded except those
// marked sharp ('!'); small letters and figures are the Arcade skin's (SW_FONT, app-switchskin.js), capitals are here.
const SK_FONT = {
  A: '0,4 0,0 4,0 4,4|0,2.4 4,2.4', B: '!0,0 3.7,0 3.7,1.9 !0,1.9 !0,0z|!0,1.9 4,1.9 4,4 !0,4 !0,1.9z', C: '4,0 0,0 0,4 4,4', D: '!0,0 4,0 4,4 !0,4 !0,0z', E: '!4,0 !0,0 !0,4 !4,4|0,2 3.4,2', F: '!4,0 !0,0 0,4|0,2 3.2,2',
  G: '4,0 0,0 0,4 4,4 !4,2.1 2.2,2.1', H: '0,0 0,4|4,0 4,4|0,2 4,2', I: '0,0 0,4', J: '3.4,0 3.4,4 0,4 0,2.9', K: '0,0 0,4|4,0 !1,2 4,4|0,2 1,2', L: '0,0 !0,4 3.6,4', M: '0,4 !0,0 !2.5,2.6 !5,0 5,4', N: '0,4 !0,0 !4,4 4,0',
  P: '0,4 !0,0 4,0 4,2.2 0,2.2', R: '0,4 !0,0 4,0 4,2.1 0,2.1|2,2.1 4,4', T: '0,0 4,0|2,0 2,4', V: '0,0 !2,4 4,0', W: '0,0 !1.5,4 !3,0.6 !4.5,4 6,0', X: '0,0 4,4|4,0 0,4', Y: '0,0 !2,2 4,0|2,2 2,4', Z: '0,0 !4,0 !0,4 4,4',
  '%': '0,0 1.7,0 1.7,1.7 0,1.7 0,0z|2.9,2.3 4.6,2.3 4.6,4 2.9,4 2.9,2.3z|4.2,0 .4,4', '×': '0,1.2 2.6,3.8|2.6,1.2 0,3.8', ':': '0,1.1 0,1.2|0,3.1 0,3.2', '#': '1,0 1,4|3,0 3,4|0,1.3 4,1.3|0,2.7 4,2.7',
};
// text as one path: h tall, letters k times as wide as they are drawn, corners of r, `gap` between them; { d, w }
function skType(text, { h = 40, k = 1, r = 6, gap = 8, x = 0, y = 0 } = {}) {
  const u = h / 4, f = v => +v.toFixed(2);
  let d = '', at = x;
  for (const ch of String(text)) {
    const src = SK_FONT[ch] || SW_FONT[ch] || SK_FONT[ch.toUpperCase()] || SW_FONT[ch.toLowerCase()];
    if (!src) { at += h * 0.35 * k + gap; continue; }
    let w = 0;
    for (const part of src.split('|')) {
      const shut = part.endsWith('z'), P = part.replace('z', '').split(' ').map(s => { const sharp = s[0] === '!', [px, py] = s.slice(sharp ? 1 : 0).split(',').map(Number); w = Math.max(w, px); return { x: at + px * u * k, y: y + py * u, sharp }; });
      if (shut) P.pop();
      const n = P.length, pt = i => P[(i + n) % n], cut = (p, q) => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1, t = Math.min(r, l / 2) / l; return `${f(p.x + (q.x - p.x) * t)} ${f(p.y + (q.y - p.y) * t)}`; };
      P.forEach((p, i) => {
        const c = i ? 'L' : 'M';
        d += p.sharp || (!shut && (i === 0 || i === n - 1)) ? `${c}${f(p.x)} ${f(p.y)}` : `${c}${cut(p, pt(i - 1))}Q${f(p.x)} ${f(p.y)} ${cut(p, pt(i + 1))}`;
      });
      if (shut) d += 'Z';
    }
    at += w * u * k + gap;
  }
  return { d, w: Math.max(0, at - gap - x) };
}
// the same, no wider than `fit`
function skTypeFit(text, o, fit) {
  const t = skType(text, o);
  if (t.w <= fit) return t;
  const q = fit / t.w;
  return skType(text, { ...o, k: (o.k || 1) * q, gap: (o.gap ?? 8) * q, r: (o.r ?? 6) * Math.max(q, 0.5) });
}
// always the same numbers for the same words
function skRand(seed) { let s = 2166136261; for (const c of String(seed)) s = Math.imul(s ^ c.charCodeAt(0), 16777619); return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }
const skSize = n => n < 1000 ? n + ' B' : n < 1e6 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB';
const skEl = (tag, props, html) => { const e = Object.assign(document.createElement(tag), props); if (html != null) e.innerHTML = html; return e; };
const skEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// print that looks like machine codes: bars and squares from the letters of a name (nothing reads them)
function skBars(name, x, y, w, h) {
  const R = skRand('b' + name);
  let d = '', at = x;
  while (at < x + w) { const b = Math.min((1 + Math.floor(R() * 3)) * w / 70, x + w - at); d += `M${at.toFixed(2)} ${y}h${b.toFixed(2)}v${h}h-${b.toFixed(2)}z`; at += b + (1 + Math.floor(R() * 2.6)) * w / 70; }
  return d;
}
function skCells(name, x, y, s, n = 21) {
  const R = skRand('q' + name), u = s / n;
  let d = '';
  const eye = (i, j) => (i < 8 && j < 8) || (i > n - 9 && j < 8) || (i < 8 && j > n - 9);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!eye(i, j) && R() < 0.5) d += `M${(x + i * u).toFixed(2)} ${(y + j * u).toFixed(2)}h${u.toFixed(2)}v${u.toFixed(2)}h-${u.toFixed(2)}z`;
  const box = (i, j) => { const a = x + i * u, b = y + j * u, sq = (o, q) => `M${(a + o * u).toFixed(2)} ${(b + o * u).toFixed(2)}h${(q * u).toFixed(2)}v${(q * u).toFixed(2)}h-${(q * u).toFixed(2)}z`; return sq(0, 7) + sq(1, 5) + sq(2, 3); };
  return d + box(0, 0) + box(n - 7, 0) + box(0, n - 7);
}

/* ---------------- sounds (off until asked for) ---------------- */
let skAudio = null;
function skSound(kind) {
  if (!SK.sound) return;
  try {
    const a = skAudio = skAudio || new AudioContext({ latencyHint: 'interactive' }), t = a.currentTime + 0.005;
    if (a.state === 'suspended') a.resume();
    // [when, how long, how loud, what frequency the noise is round, a tone under it]
    const parts = { click: [[0, 0.018, 0.5, 3800, 0], [0.045, 0.05, 0.7, 1300, 190]], stamp: [[0, 0.09, 0.9, 420, 95]], peel: [[0, 0.16, 0.16, 5200, 0]], tick: [[0, 0.02, 0.3, 2600, 640]] };
    for (const [at, len, vol, hz, tone] of parts[kind] || parts.click) {
      const n = Math.ceil(a.sampleRate * len), b = a.createBuffer(1, n, a.sampleRate), q = b.getChannelData(0), s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
      for (let i = 0; i < n; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      s.buffer = b; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = 0.9; g.gain.value = vol * 0.5;
      s.connect(f).connect(g).connect(a.destination); s.start(t + at);
      if (tone) { const o = a.createOscillator(), h = a.createGain(); o.frequency.setValueAtTime(tone, t + at); o.frequency.exponentialRampToValueAtTime(tone * 0.6, t + at + len); h.gain.setValueAtTime(vol * 0.35, t + at); h.gain.exponentialRampToValueAtTime(0.001, t + at + len); o.connect(h).connect(a.destination); o.start(t + at); o.stop(t + at + len); }
    }
  } catch (e) { /* no sound here */ }
}

skDress();

/* ---------------- arrows between things that are not in a row ---------------- */
// the button nearest in that direction (the rack, the deck)
function skArrows(root, e) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d || e.ctrlKey || e.metaKey || e.altKey) return false;
  const all = [...root.querySelectorAll('button')].filter(b => b.offsetWidth && !b.disabled), at = document.activeElement;
  e.preventDefault();
  if (!all.includes(at)) { all[0]?.focus(); return true; }
  // (from edge to edge: how far on in that direction, and how far beside it)
  const A = at.getBoundingClientRect(), side = d[0] ? [r => r.left, r => r.right, r => r.top, r => r.bottom] : [r => r.top, r => r.bottom, r => r.left, r => r.right], fwd = d[0] + d[1] > 0;
  let best = null, least = Infinity;
  for (const b of all) {
    if (b === at || b.contains(at)) continue;
    const r = b.getBoundingClientRect(), mid = (side[0](r) + side[1](r)) / 2 - (side[0](A) + side[1](A)) / 2;
    if ((fwd ? mid : -mid) < 6) continue;
    const on = Math.max(0, fwd ? side[0](r) - side[1](A) : side[0](A) - side[1](r)), over = Math.min(side[3](A), side[3](r)) - Math.max(side[2](A), side[2](r));
    const cost = on + (over > 0 ? 0 : 60 - over * 3) + Math.abs((side[2](r) + side[3](r)) - (side[2](A) + side[3](A))) * 0.12 + Math.abs(mid) * 0.05;
    if (cost < least) { least = cost; best = b; }
  }
  best?.focus();
  return true;
}

/* ---------------- Edit › Preferences › Skins ---------------- */
// a small picture of each skin, drawn
function skPic(kind) {
  const P = DV_PLASTIC[SK.plastic] || DV_PLASTIC.red, w = 132, h = 76, svg = (bg, s) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="${bg}"/>${s}</svg>`;
  const rows = (x, y, f) => [0, 1, 2].map(i => f(x, y + i * 14, i)).join('');
  const drive = (x, y, W, p) => `<g transform="translate(${x} ${y}) scale(${W / DV_W})">${dvStick({ plastic: p, head: 'PNG', seed: 'pic' + p, keys: ['', ''], wide: 280 }).replace(/<svg[^>]*>/, '').replace('</svg>', '')}</g>`;
  switch (kind) {
    case 'plain': return svg('#1e1e1e', `<rect x="62" width="70" height="76" fill="#2c2c2c"/><path d="M62 0v76" stroke="#444"/><rect x="69" y="6" width="26" height="4" rx="2" fill="#fff"/><rect x="66" y="31" width="62" height="13" rx="3" fill="#0d4a78"/>${rows(70, 20, (x, y) => `<rect x="${x}" y="${y}" width="10" height="7" rx="1" fill="#eee"/><rect x="${x + 14}" y="${y + 2}" width="28" height="3" rx="1.500" fill="#b9b9b9"/>`)}<g fill="#3b3b3b"><rect x="8" y="8" width="12" height="12" rx="2" fill="#0c77d8"/><rect x="8" y="21" width="12" height="12" rx="2"/><rect x="8" y="34" width="12" height="12" rx="2"/></g>`);
    case 'drive': return svg('#0c0b0e', `<rect x="62" width="70" height="76" fill="#17151a"/><rect x="62" width="70" height="15" fill="${P[2]}"/><path d="M62 2.500h70" stroke="${P[0]}" stroke-width="1.600"/><path d="M62 14h70" stroke="${P[4]}" stroke-width="2"/><rect x="69" y="6" width="26" height="4" rx="2" fill="${P[5]}"/><rect x="65" y="33" width="64" height="13" rx="2" fill="#050406" stroke="${P[1]}"/>${rows(70, 22, (x, y) => `<rect x="${x - 1}" y="${y - 1}" width="12" height="9" rx="1.500" fill="#fff"/><rect x="${x + 1}" y="${y + 1}" width="8" height="5" fill="${P[1]}"/><rect x="${x + 15}" y="${y + 2}" width="28" height="3" rx="1.500" fill="#e5e2e8"/>`)}${[0, 1, 2].map(i => `<rect x="8" y="${8 + i * 13}" width="12" height="12" rx="3" fill="${i ? '#29262e' : P[2]}" stroke="#000"/><path d="M9.500 ${10 + i * 13}h9" stroke="#fff" stroke-opacity="${i ? 0.3 : 0.7}"/>`).join('')}`);
    case 'deck': return svg('#c9cdd6', `<path d="M0 60h30l10-10h22M0 64h32l10-10h20" fill="none" stroke="#7b8292" stroke-width=".8"/><rect x="62" width="70" height="76" fill="#1b1e24"/><path d="M62 0v76" stroke="#fff" stroke-width="2"/><rect x="69" y="5" width="26" height="4" rx="2" fill="#fff"/><path d="M63 13h69" stroke="#9bd61a" stroke-width="3"/>${rows(69, 20, (x, y, i) => `<rect x="${x - 3}" y="${y - 3}" width="62" height="12.500" fill="#2a2d34" stroke="${i === 1 ? '#fff' : 'none'}"/><path d="M${x - 3} ${y + 8.500}h62" stroke="${i === 1 ? '#2f97ff' : '#4b505b'}" stroke-width="2"/><rect x="${x}" y="${y - 1}" width="9" height="7" fill="#e9ebf0"/><rect x="${x + 14}" y="${y + 1}" width="26" height="3" fill="#dfe2e8"/>`)}${['#2f97ff', '#ffb20f', '#9bd61a'].map((c, i) => `<rect x="8" y="${8 + i * 15}" width="13" height="13" fill="#26282d" stroke="#fff" stroke-width="1.200"/><path d="M8.600 ${19.400 + i * 15}h11.800" stroke="${c}" stroke-width="2.600"/>`).join('')}`);
    case 'export': return svg('#08070a', drive(-6, 5, 112, 'blue') + drive(26, 40, 112, 'yellow'));
    case 'cyber': return svg('#0a0308', `<g transform="skewY(-7) translate(0 9)"><rect x="32" y="6" width="42" height="56" fill="#ff2a4a" fill-opacity=".13" stroke="#ff2a4a" stroke-width="1.400"/>${[0, 1, 2, 3, 4].map(i => `<path d="M38 ${15 + i * 10}h${14 + (i * 7) % 12}" stroke="${i === 2 ? '#24e6ff' : '#ff6b80'}" stroke-width="2.400"/><path d="M62 ${15 + i * 10}h7" stroke="#24e6ff" stroke-width="2.400"/>`).join('')}<path d="M76 34h10" stroke="#ff2a4a"/><path d="${skType('A', { h: 30, k: 0.7, r: 5, x: 92, y: 18 }).d}" fill="none" stroke="#24e6ff" stroke-width="3"/><path d="${skType('A', { h: 30, k: 0.7, r: 5, x: 95, y: 20 }).d}" fill="none" stroke="#ff2a4a" stroke-opacity=".5" stroke-width="3"/></g>`);
    case 'arcade': return svg('#359df7', `<circle cx="34" cy="38" r="34" fill="none" stroke="#86c8f9"/><circle cx="34" cy="38" r="26" fill="#86c8f9"/><circle cx="26" cy="38" r="14" fill="#0b6b50"/>${[[42, 12], [54, 24], [54, 54], [42, 66]].map(([x, y]) => `<path d="M26 38L${x} ${y}" stroke="#0b6b50" stroke-width="7"/><circle cx="${x}" cy="${y}" r="8" fill="#17a37c"/>`).join('')}<circle cx="62" cy="39" r="10" fill="#6a58e4" stroke="#fdf95c" stroke-width="4"/><path d="M58 35q3-4 7-2" stroke="#fff" stroke-width="1.600" fill="none"/><rect x="82" y="18" width="42" height="11" rx="5.500" fill="#dfe4ee"/><path d="M80 60h52v16H66z" fill="#020519"/>`);
  }
  return '';
}
const SK_TOUCHES = [['peel', 'Stickers', 'A picture dragged in is stuck down where it lands'], ['slot', 'Snapshot cartridge', 'A snapshot drops into its slot'], ['stamp', 'Lock stamp', 'A layer you lock gets a stamp in Layers'], ['combo', 'Undo counter', 'Counts quick undos in a row, bottom right'], ['tag', 'Price tag', 'How large a saved project is']];
const skRow = (id, pic, name, text, extra = '') => `<div class="pf-opt pf-skin"${extra}>${pic ? `<button type="button" class="sk-pic" data-for="${id}" tabindex="-1" aria-hidden="true">${skPic(pic)}</button>` : ''}<div><span>${name}</span><p class="muted">${text}</p></div><button type="button" id="${id}" class="lock-switch" role="switch" aria-checked="false" aria-label="${name}"></button></div>`;
const skPage = $('#prefsDlg .pf-page[data-page="skins"]');
// put together the first time it is looked at
function skBuild() {
  skPage.classList.add('sk-page');
  skPage.querySelector('.pf-head p').textContent = 'How Typegen looks. Only colours and pictures change: every button stays where it is.';
  // the two there were (Cyberpunk, Arcade) get their picture; the new ones stand round them
  for (const [id, pic] of [['pfCyber', 'cyber'], ['pfArcade', 'arcade']]) { const row = $('#' + id).closest('.pf-opt'), b = skEl('button', { type: 'button', className: 'sk-pic', tabIndex: -1 }, skPic(pic)); b.setAttribute('aria-hidden', 'true'); b.dataset.for = id; row.prepend(b); }
  const first = $('#pfCyber').closest('.pf-opt');
  first.insertAdjacentHTML('beforebegin', `<h5>Windows and tools</h5><div class="sk-cards" role="radiogroup" aria-label="Windows and tools">${[['plain', 'Plain'], ['drive', 'Drive'], ['deck', 'Command deck']].map(([k, n]) => `<button type="button" role="radio" data-skin="${k}"><span class="sk-pic"></span><b>${n}</b></button>`).join('')}</div>
    <div class="sk-plastics" role="radiogroup" aria-label="Plastic"><span>Plastic</span>${Object.entries(SK_PLASTICS).map(([k, [n, c]]) => `<button type="button" role="radio" data-plastic-set="${k}" title="${n}" aria-label="${n}" style="--c:${c}"></button>`).join('')}</div><h5>Moments</h5>${skRow('pfDrive', 'export', 'Drive', 'Exporting as a rack of drives, one for each kind of file; the drive fills while a file is written')}`);
  skPage.insertAdjacentHTML('beforeend', `<h5>Small touches</h5>${skRow('pfPlay', '', 'Playful touches', 'Short answers to everyday actions. They never take a click and never slow anything')}<div class="sk-touches">${SK_TOUCHES.map(([k, n, t]) => skRow('pfT_' + k, '', n, t)).join('')}${skRow('pfSound', '', 'Sounds', 'A soft click with the drive and the touches')}</div>`);
  skPage.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.skin) return skSet('panels', b.dataset.skin);
    if (b.dataset.plasticSet) return skSet('plastic', b.dataset.plasticSet);
    if (b.dataset.for) return $('#' + b.dataset.for).click();
    const k = { pfDrive: 'drive', pfPlay: 'play', pfSound: 'sound' }[b.id] || (/^pfT_/.test(b.id) && b.id.slice(4));
    if (!k) return;
    skSet(k, !SK[k]);
    if (k === 'sound' && SK.sound) skSound('try');
  });
  // arrows step along a row of choices
  skPage.addEventListener('keydown', e => { const g = e.target.closest('[role="radiogroup"]'), d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!g || !d) return; e.preventDefault(); const all = [...g.querySelectorAll('button')], b = all[(all.indexOf(e.target) + d + all.length) % all.length]; b.click(); b.focus(); });
}
function skPrefs() {
  if (!skPage || skPage.hidden) return;
  if (!skPage.classList.contains('sk-page')) skBuild();
  const on = (b, v) => b && b.setAttribute('aria-checked', v ? 'true' : 'false');
  for (const b of skPage.querySelectorAll('[data-skin]')) { const v = b.dataset.skin === SK.panels, p = b.querySelector('.sk-pic'); on(b, v); b.tabIndex = v ? 0 : -1; if (p._of !== b.dataset.skin + SK.plastic) { p._of = b.dataset.skin + SK.plastic; p.innerHTML = skPic(b.dataset.skin); } }
  for (const b of skPage.querySelectorAll('[data-plastic-set]')) { const v = b.dataset.plasticSet === SK.plastic; on(b, v); b.tabIndex = v ? 0 : -1; }
  skPage.querySelector('.sk-plastics').hidden = SK.panels !== 'drive';
  on($('#pfDrive'), SK.drive); on($('#pfPlay'), SK.play); on($('#pfSound'), SK.sound);
  for (const [k] of SK_TOUCHES) on($('#pfT_' + k), SK[k]);
  for (const b of skPage.querySelectorAll('.sk-touches .lock-switch')) b.disabled = !SK.play;
}
{
  const open0 = openPrefs;
  openPrefs = function () { const r = open0.apply(this, arguments); skPrefs(); return r; };
}
