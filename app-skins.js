/* Typegen app: skins and playful touches: the settings they share, the lettering drawn for them, their sounds, and
   Edit › Preferences › Skins. Shares one scope with the other app files: classic scripts, loaded in order by index.html.
     here             the kit: the parts the skins are made of, for any window (see "the kit")
     app-drive.js     Drive: exporting as a stick of drives
     app-deck.js      Command deck: the app's places on a board of tiles (F4)
     app-cartridges.js  Restore snapshot as a rack of cartridges
     app-touches.js   the small things that answer an ordinary action
     skins.css        how all of it looks, the skins of the windows too (a class on body, only colours and light: no control moves)
   Kept in this browser. All of it is off under ?regress (?skins=on, or skSet in a scene). Check: node _test/regress/ui.js skins */
'use strict';

/* ---------------- the settings ---------------- */
const SK_KEY = 'typegen.skins.v1', skRegress = /[?&]regress\b/.test(location.search), skAsked = /[?&]skins=on\b/.test(location.search);
const SK_PANELS = ['plain', 'drive', 'deck'], SK_PLASTICS = { red: ['Red', '#e0182c'], blue: ['Blue', '#1557e6'], green: ['Green', '#17b42c'], yellow: ['Yellow', '#e2ba08'], violet: ['Violet', '#7a35e0'], smoke: ['Smoke', '#6a6f7c'] };
// (every switch of the skins and touches lives here, app-fun.js adds its own: no two may share a name)
// play: Playful touches, over all of the touches; drive: the export card and rack; the rest one touch each
const SK_START = { panels: 'plain', plastic: 'red', drive: true, carts: true, play: true, sound: false, peel: true, slot: true, stamp: true, combo: true, tag: true };
const SK = { ...SK_START };
if (skRegress && !skAsked) SK.drive = SK.carts = SK.play = false;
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
  if (k === 'panels' || k === 'plastic') dispatchEvent(new Event('skinchange'));
}

// all of it at once, from the top of its page or the search: plain, or playful (the skin of the windows stays, and so does
// each touch turned off by hand)
function skAll(on) {
  if (!on) { skSet('panels', 'plain'); setSkin('glass'); }
  for (const k of ['drive', 'carts', 'play']) skSet(k, on);
  setSwitchSkin(on); skinsSync();
  toast(on ? 'Playful touches are on. Each has its switch in Preferences › Skins' : 'Everything plain. Preferences › Skins brings the rest back');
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

/* ---------------- the kit: parts any window can use ---------------- */
/* What the skins are made of, for every other file. Pictures come as SVG strings or canvases, the rest is a class in skins.css
   ("the kit") put on an element of your own, so its size, place, name and keys stay yours.
     data-plastic="red | blue | green | yellow | violet | smoke | orange" on an element (or one round it): its plastic, as CSS
                     variables --pl (body), --pl-lit, --pl-low, --pl-ink (words on it, 4.5:1), --pl-mark (a line on black),
                     --pl-fill (under white words, 4.5:1)
     .sk-shell       a glossy plastic face in that plastic (a header, a cartridge)
     .sk-window      the black label window under words and figures; .sk-window.on: the one in hand, its edge lit in the plastic
     .sk-round       a round button (--ki: its colour)
     skLed(state)    a lamp: '' dark, 'on', 'busy' (blinks), 'warn'
     .sk-tile        a dark tile with a bar along its foot (--dk-hue: blue #2f97ff, amber #ffb20f, lime #9bd61a), white rim when
                     .on, brighter bar under the pointer; .sk-news: the small orange diamond
     skSticker(canvas, w, h, seed, { m, fit, plain }) → canvas: a picture cut out with a white edge (null: Typegen's own mark)
     skTag(text, seed) → SVG: a price tag;  skCart({ plastic, seed, label, sub, foot }) → SVG: a cartridge with a label window
     skType(text, { h, k, r, gap, x, y }) → { d, w }: drawn letters as one path;  skTypeFit(…, width)
     skBars / skCells(name, x, y, …) → path data that looks like machine codes;  skRand(seed)
     skArrows(root, event): arrow keys between buttons that are not in a row;  skSound('click' | 'stamp' | 'peel' | 'tick')
     skStill(): nothing may move;  skOn(k): a touch is wanted;  SK.panels: 'plain' | 'drive' | 'deck'
     addEventListener('skinchange', …): the skin or plastic changed (for what is drawn on a canvas; CSS needs nothing)
   In CSS a window's own look is `.sk-drive #p-xyz …` / `.sk-deck #p-xyz …`: colours, backgrounds and shadows only, never a size. */
let skN = 0;
// per plastic: the glare, lit, body, shade, foot (almost black), ink of the wordmark
const SK_PLASTIC = {
  red: ['#ff8d94', '#ff2a3c', '#e3132a', '#a90a1e', '#2a0308', '#ffe9ea'],
  blue: ['#9cc4ff', '#2f7bff', '#1355e4', '#0b37a4', '#030c2c', '#e8f0ff'],
  green: ['#e6ff7a', '#2fe23c', '#14b92a', '#0b7f1c', '#02240a', '#0a2a10'],
  yellow: ['#fffbc0', '#ffe11f', '#e4bb06', '#9c7c03', '#2a2101', '#33290a'],
  violet: ['#dcb8ff', '#9a55ff', '#7a30e6', '#501ba3', '#150530', '#f3e9ff'],
  orange: ['#ffd9a0', '#ff8f1f', '#ee6c06', '#a64604', '#2b1201', '#2e1505'],
  smoke: ['#eef1f7', '#9aa0ae', '#6d7280', '#454955', '#111218', '#f5f6fa'],
};
const skLed = (state = '') => `<i class="sk-led${state ? ' ' + state : ''}" aria-hidden="true"></i>`;
// a paper price tag: what a file weighs
function skTag(text, seed = '') {
  const id = 'dt' + ++skN, t = skTypeFit(text, { h: 40, k: 0.6, r: 9, gap: 8, x: 14, y: 40 }, 168);
  return `<svg class="dv-tag" stroke="none" viewBox="0 0 196 92" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfbfb"/><stop offset=".45" stop-color="#d7d8da"/><stop offset=".55" stop-color="#fff"/><stop offset="1" stop-color="#bfc0c4"/></linearGradient></defs>
    <path d="M2 2H190L194 8V90H6L2 84Z" fill="url(#${id})" stroke="#8b8c92" stroke-width="1"/><path d="${skBars(seed + text, 14, 9, 112, 21)}" fill="#111"/><text x="132" y="17" font-size="8" font-weight="700" fill="#111">TYPEGEN</text><text x="132" y="27" font-size="8" fill="#111">FILE SIZE</text><path d="${t.d}" fill="none" stroke="#0b0b0d" stroke-width="4.600" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
// src: a canvas (what is see-through is cut away), or null: the app's own mark. A white edge, a dark line inside it, a tear
// (o: m the white edge, fit the room round the picture, plain: no tear)
function skSticker(src, W, H, seed = '', o = {}) {
  const c = skEl('canvas', { width: W, height: H }), g = c.getContext('2d'), R = skRand('s' + seed), m = o.m || Math.round(Math.max(6, W / 34));
  src = src || skMark();
  const room = 2 * (o.fit || 1.7 * m), k = Math.min((W - room) / src.width, (H - room) / src.height), w = src.width * k, h = src.height * k, x = (W - w) / 2, y = (H - h) / 2;
  g.imageSmoothingQuality = 'high';
  const flat = (color, r) => {                       // the outline grown by r, in one colour
    const f = skEl('canvas', { width: W, height: H }), q = f.getContext('2d'), n = Math.round(clamp(10 + r * 2.2, 14, 96));      // (enough of them that a wide edge is smooth)
   
    for (let i = 0; i < n; i++) q.drawImage(src, x + Math.cos(i / n * 6.2832) * r, y + Math.sin(i / n * 6.2832) * r, w, h);
    for (let i = 0; i < 8 && r > 4; i++) q.drawImage(src, x + Math.cos(i / 8 * 6.2832) * r * 0.5, y + Math.sin(i / 8 * 6.2832) * r * 0.5, w, h);
    q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, W, H);
    return f;
  };
  const edge = flat('#f7f5f6', m * 1.35);
  g.drawImage(edge, 0, 0); g.drawImage(edge, 0, 0);      // (twice: a soft edge grown is still soft)
  g.drawImage(flat('#0c0a0e', m * 0.36), 0, 0);
  g.drawImage(src, x, y, w, h);
  g.globalCompositeOperation = 'source-atop';
  const s = g.createLinearGradient(0, 0, W * 0.8, H);
  s.addColorStop(0, 'rgba(255,255,255,.26)'); s.addColorStop(0.38, 'rgba(255,255,255,.03)'); s.addColorStop(0.5, 'rgba(255,255,255,.16)'); s.addColorStop(0.56, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(30,10,40,.22)');
  g.fillStyle = s; g.fillRect(0, 0, W, H);
  if (o.plain) return c;
  // (a tear across one corner: the paper shows beside the crack)
  const P = [], x0 = W * (0.8 + R() * 0.08), x1 = W * (0.62 + R() * 0.08), n = 9;
  for (let i = 0; i <= n; i++) P.push([x0 + (x1 - x0) * i / n + (R() - 0.5) * W * 0.035, H * (0.42 + 0.62 * i / n)]);
  const line = (dx, lw, color) => { g.beginPath(); P.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0] + dx, p[1])); g.lineWidth = lw; g.strokeStyle = color; g.lineJoin = 'round'; g.stroke(); };
  line(m * 0.35, m * 0.5, '#fff'); line(0, m * 0.34, '#141018');
  return c;
}
// the app's mark, for a file with nothing to show
function skMark() {
  const c = skEl('canvas', { width: 330, height: 200 }), g = c.getContext('2d'), t = skType('Tg', { h: 104, k: 0.95, r: 20, gap: 40, x: 40, y: 48 });
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#ffd21f'; g.stroke(new Path2D(t.d));
  g.lineWidth = 8; g.strokeStyle = '#e3132a'; g.stroke(new Path2D(t.d));
  return c;
}

// a cartridge, plug down: 200 x 236; the label window is 24..176 x 44..168 (put a picture over it), its words under the picture
function skCart({ plastic = 'red', seed = '', label = '', sub = '', foot = 'TYPEGEN', height = 26 } = {}) {
  const id = 'sc' + ++skN, P = SK_PLASTIC[plastic] || SK_PLASTIC.red, t = skTypeFit(label, { h: height, k: 0.6, r: 5, gap: 6, x: 26, y: 178 }, 148), R = skRand('c' + seed);
  let scr = '';
  for (let i = 0; i < 12; i++) scr += `M${(10 + R() * 180).toFixed(1)} ${(8 + R() * 190).toFixed(1)}l${(R() * 18 - 9).toFixed(1)} ${(R() * 18 - 9).toFixed(1)}`;
  const W = foot ? skTypeFit(foot, { h: 10, k: 1.2, r: 3, gap: 5, x: 26, y: 25 }, 104) : { d: '' };
  return `<svg class="sk-cart" viewBox="0 0 200 236" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${[[0, 2], [0.03, 1], [0.075, 0], [0.1, 1], [0.2, 2], [0.62, 1], [0.76, 2], [0.88, 3], [0.94, 4], [1, 4]].map(([a, i]) => `<stop offset="${a}" stop-color="${P[i]}"/>`).join('')}</linearGradient><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#28232c"/><stop offset=".5" stop-color="#0c0a0e"/><stop offset="1" stop-color="#151218"/></linearGradient></defs>
    <path d="M36 206H164V228Q164 233 159 233H41Q36 233 36 228Z" fill="#1a1a20"/><path d="${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `M${43 + i * 11.700} 212h7v19h-7z`).join('')}" fill="#e3bd62"/>
    <path d="M16 3H146L154 11H184Q197 11 197 24V198Q197 210 185 210H15Q3 210 3 198V16Q3 3 16 3Z" fill="url(#${id})" stroke="${P[4]}" stroke-width="1.500"/><path d="M6 197V17Q6 6 17 6H145L153 14H183Q194 14 194 25" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>
    <path d="${W.d}" fill="none" stroke="${P[5]}" stroke-width="1.700"/><g><rect x="146" y="22" width="30" height="13" rx="6.500" fill="#08070a"/><circle cx="154" cy="28.500" r="3" fill="#57ff7a"/><circle cx="166" cy="28.500" r="3" fill="#b9b3bf"/></g>
    <rect x="20" y="42" width="160" height="164" rx="5" fill="url(#${id}w)" stroke="#fff" stroke-opacity=".45" stroke-width="1.500"/>
    <path d="${t.d}" fill="none" stroke="#fff" stroke-width="${(height / 8.600).toFixed(2)}" stroke-linecap="square"/>${sub ? `<text x="174" y="${178 + height - 1}" text-anchor="end" font-size="12" font-weight="600" fill="#d8d4dc">${skEsc(sub)}</text>` : ''}
    <path d="${scr}" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width=".9"/></svg>`;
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
  const all = [...root.querySelectorAll('button:not([data-noarrow])')].filter(b => b.offsetWidth && !b.disabled), at = document.activeElement;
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
  const P = SK_PLASTIC[SK.plastic] || SK_PLASTIC.red, w = 132, h = 76, svg = (bg, s) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="${bg}"/>${s}</svg>`;
  const rows = (x, y, f) => [0, 1, 2].map(i => f(x, y + i * 14, i)).join('');
  const drive = (x, y, W, p) => `<g transform="translate(${x} ${y}) scale(${W / DV_W})">${dvStick({ plastic: p, head: 'PNG', seed: 'pic' + p, keys: ['', ''], wide: 280 }).replace(/<svg[^>]*>/, '').replace('</svg>', '')}</g>`;
  switch (kind) {
    case 'plain': return svg('#1e1e1e', `<rect x="62" width="70" height="76" fill="#2c2c2c"/><path d="M62 0v76" stroke="#444"/><rect x="69" y="6" width="26" height="4" rx="2" fill="#fff"/><rect x="66" y="31" width="62" height="13" rx="3" fill="#0d4a78"/>${rows(70, 20, (x, y) => `<rect x="${x}" y="${y}" width="10" height="7" rx="1" fill="#eee"/><rect x="${x + 14}" y="${y + 2}" width="28" height="3" rx="1.500" fill="#b9b9b9"/>`)}<g fill="#3b3b3b"><rect x="8" y="8" width="12" height="12" rx="2" fill="#0c77d8"/><rect x="8" y="21" width="12" height="12" rx="2"/><rect x="8" y="34" width="12" height="12" rx="2"/></g>`);
    case 'drive': return svg('#0c0b0e', `<rect x="62" width="70" height="76" fill="#17151a"/><rect x="62" width="70" height="15" fill="${P[2]}"/><path d="M62 2.500h70" stroke="${P[0]}" stroke-width="1.600"/><path d="M62 14h70" stroke="${P[4]}" stroke-width="2"/><rect x="69" y="6" width="26" height="4" rx="2" fill="${P[5]}"/><rect x="65" y="33" width="64" height="13" rx="2" fill="#050406" stroke="${P[1]}"/>${rows(70, 22, (x, y) => `<rect x="${x - 1}" y="${y - 1}" width="12" height="9" rx="1.500" fill="#fff"/><rect x="${x + 1}" y="${y + 1}" width="8" height="5" fill="${P[1]}"/><rect x="${x + 15}" y="${y + 2}" width="28" height="3" rx="1.500" fill="#e5e2e8"/>`)}${[0, 1, 2].map(i => `<rect x="8" y="${8 + i * 13}" width="12" height="12" rx="3" fill="${i ? '#29262e' : P[2]}" stroke="#000"/><path d="M9.500 ${10 + i * 13}h9" stroke="#fff" stroke-opacity="${i ? 0.3 : 0.7}"/>`).join('')}`);
    case 'deck': return svg('#c9cdd6', `<path d="M0 60h30l10-10h22M0 64h32l10-10h20" fill="none" stroke="#7b8292" stroke-width=".8"/><rect x="62" width="70" height="76" fill="#1b1e24"/><path d="M62 0v76" stroke="#fff" stroke-width="2"/><rect x="69" y="5" width="26" height="4" rx="2" fill="#fff"/><path d="M63 13h69" stroke="#9bd61a" stroke-width="3"/>${rows(69, 20, (x, y, i) => `<rect x="${x - 3}" y="${y - 3}" width="62" height="12.500" fill="#2a2d34" stroke="${i === 1 ? '#fff' : 'none'}"/><path d="M${x - 3} ${y + 8.500}h62" stroke="${i === 1 ? '#2f97ff' : '#4b505b'}" stroke-width="2"/><rect x="${x}" y="${y - 1}" width="9" height="7" fill="#e9ebf0"/><rect x="${x + 14}" y="${y + 1}" width="26" height="3" fill="#dfe2e8"/>`)}${['#2f97ff', '#ffb20f', '#9bd61a'].map((c, i) => `<rect x="8" y="${8 + i * 15}" width="13" height="13" fill="#26282d" stroke="#fff" stroke-width="1.200"/><path d="M8.600 ${19.400 + i * 15}h11.800" stroke="${c}" stroke-width="2.600"/>`).join('')}`);
    case 'export': return svg('#08070a', drive(-6, 5, 112, 'blue') + drive(26, 40, 112, 'yellow'));
    case 'rack': return svg('#0b0a0d', ['orange', 'blue', 'violet'].map((p, i) => `<g transform="translate(${8 + i * 40} ${i === 1 ? 4 : 12}) scale(.18)">${skCart({ plastic: p, seed: p, label: ['09:30', '12:10', '17:42'][i] }).replace(/<svg[^>]*>/, '').replace('</svg>', '')}<rect x="26" y="48" width="148" height="118" fill="#f4f3f5"/><circle cx="${80 + i * 20}" cy="106" r="34" fill="${['#ee7a12', '#1355e4', '#7a30e6'][i]}"/></g>`).join('') + '<path d="M4 52h124v20H4z" fill="#26242b"/><path d="M4 52h124" stroke="#7b7783"/>');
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
  first.insertAdjacentHTML('beforebegin', `<div class="sk-all"><button type="button" data-all="">Everything plain</button><button type="button" data-all="1">Everything playful</button></div><h5>Windows and tools</h5><div class="sk-cards" role="radiogroup" aria-label="Windows and tools">${[['plain', 'Plain'], ['drive', 'Drive'], ['deck', 'Command deck']].map(([k, n]) => `<button type="button" role="radio" data-skin="${k}"><span class="sk-pic"></span><b>${n}</b></button>`).join('')}</div>
    <div class="sk-plastics" role="radiogroup" aria-label="Plastic"><span>Plastic</span>${Object.entries(SK_PLASTICS).map(([k, [n, c]]) => `<button type="button" role="radio" data-plastic-set="${k}" title="${n}" aria-label="${n}" style="--c:${c}"></button>`).join('')}</div><h5>Moments</h5>${skRow('pfDrive', 'export', 'Drive', 'Exporting as a rack of drives, one for each kind of file; the drive fills while a file is written')}${skRow('pfRack', 'rack', 'Snapshot rack', 'Restore snapshot as cartridges, each with its own picture')}`);
  skPage.insertAdjacentHTML('beforeend', `<h5>Small touches</h5>${skRow('pfPlay', '', 'Playful touches', 'The windows below in a dress of their own, and short answers to everyday actions. They never take a click and never slow anything')}<div class="sk-touches">${SK_TOUCHES.map(([k, n, t]) => skRow('pfT_' + k, '', n, t)).join('')}${skRow('pfSound', '', 'Sounds', 'A soft click with the drive and the touches')}</div>`);
  skPage.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('all' in b.dataset) return skAll(!!b.dataset.all);
    if (b.dataset.skin) return skSet('panels', b.dataset.skin);
    if (b.dataset.plasticSet) return skSet('plastic', b.dataset.plasticSet);
    if (b.dataset.for) return $('#' + b.dataset.for).click();
    const k = { pfDrive: 'drive', pfRack: 'carts', pfPlay: 'play', pfSound: 'sound' }[b.id] || (/^pfT_/.test(b.id) && b.id.slice(4));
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
  on($('#pfDrive'), SK.drive); on($('#pfRack'), SK.carts); on($('#pfPlay'), SK.play); on($('#pfSound'), SK.sound);
  for (const [k] of SK_TOUCHES) on($('#pfT_' + k), SK[k]);
  for (const b of skPage.querySelectorAll('.sk-touches .lock-switch')) b.disabled = !SK.play;
}
{
  const open0 = openPrefs;
  openPrefs = function () { const r = open0.apply(this, arguments); skPrefs(); return r; };
}
