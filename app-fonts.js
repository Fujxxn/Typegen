/* Typegen app: installed fonts. Every font on the computer, for text layers: the list, each face loaded from its own
   file when it is first wanted, and the font menu (search, each name in its own face).
   Where the list comes from, first that answers:
     the watcher (autoupdate.py, GET /fonts)   it reads the font folders every second, so a font installed while Typegen
                                               is open is in the menu a moment later, with no restart
     queryLocalFonts()                         when the watcher is not running; the browser asks once for permission
                                               and lists fonts as they were when it started
   A face is drawn from its bytes (FontFace), never by name, so a font the browser has not heard of still draws.
   A text layer names an installed font as family 'sys:<Family>' and, optionally, style '<Style name>'.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- installed fonts ---------------- */
// (checks: ?regress turns the watcher off; ?fontsrv=<port> names a test copy of it)
const FONT_BASE = /[?&]fontsrv=\d+/.test(location.search) ? 'http://127.0.0.1:' + /[?&]fontsrv=(\d+)/.exec(location.search)[1] : /regress/.test(location.search) ? null : 'http://127.0.0.1:47321';
// fams: family -> its faces [{ f, s, w, i, v, z, id, css, state, data }], lightest first. token changes whenever what text
// would draw with changes (the list, a face loaded), so layouts worked out before are worked out again.
const sysFonts = { rev: 0, src: '', fams: new Map(), names: [], token: 0, seen: false, busy: false, misses: 0 };
let sysFaceN = 0, sysTokenTimer = 0;
const isSysFont = fam => typeof fam === 'string' && fam.startsWith('sys:');
const fontToken = () => sysFonts.token;
function sysTokenSoon() {               // several faces loading at once: one redraw
  clearTimeout(sysTokenTimer);
  sysTokenTimer = setTimeout(() => { sysFonts.token++; draw(); layersSoon(); }, 30);
}

async function fontFetch(path) {
  const go = () => fetch(FONT_BASE + path, { cache: 'no-store', headers: { 'X-Typegen-Token': String(window.TG_TOKEN || '') } });
  let r = await go();
  if (r.status === 403) {               // the watcher was started again: it has a new token
    await new Promise(done => { const s = document.createElement('script'); s.src = 'engines/token.js?t=' + Date.now(); s.onload = s.onerror = () => { s.remove(); done(); }; document.head.append(s); });
    r = await go();
  }
  if (!r.ok) throw new Error('fonts: ' + r.status);
  return r;
}

function setFontList(list, src, rev) {
  const old = sysFonts.fams, fams = new Map();
  for (const f of list) {
    if (!f || typeof f.f !== 'string' || typeof f.s !== 'string') continue;
    const was = (old.get(f.f) || []).find(e => e.s === f.s && e.z === f.z);      // (the same file: its loaded face is kept)
    const e = was ? Object.assign(was, { id: f.id, data: f.data }) : { ...f, css: 'TGS' + (++sysFaceN), state: '' };
    if (!fams.has(f.f)) fams.set(f.f, []);
    fams.get(f.f).push(e);
  }
  for (const faces of fams.values()) faces.sort((a, b) => a.w - b.w || a.i - b.i || a.s.localeCompare(b.s));
  const added = sysFonts.seen ? [...fams.keys()].filter(n => !old.has(n)) : [];
  Object.assign(sysFonts, { fams, src, rev, seen: true, names: [...fams.keys()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })) });
  sysFonts.token++;
  if (added.length) toast(added.length === 1 ? `Font added: ${added[0]}` : `${added.length} fonts added: ${added.slice(0, 3).join(', ')}${added.length > 3 ? '…' : ''}`);
  if (typeof syncTextBar === 'function') syncTextBar();
  fontPopRefresh();
  draw(); layersSoon();
}

// the watcher's list; when it does not answer, the browser's own (only once it may be read without asking)
// (a watcher that does not answer is asked less and less often, up to every 20 s; pressing the font menu asks at once)
async function pollFonts(now) {
  if (sysFonts.busy || document.hidden || (!now && Date.now() < (sysFonts.wait || 0))) return;
  sysFonts.busy = true;
  try {
    if (!FONT_BASE) return;
    const j = await (await fontFetch('/fonts?rev=' + (sysFonts.src === 'watcher' ? sysFonts.rev : ''))).json();
    if (Array.isArray(j.fonts) && j.rev) setFontList(j.fonts, 'watcher', j.rev);
  } catch (e) {
    sysFonts.gap = Math.min((sysFonts.gap || 1500) * 2, 20000); sysFonts.wait = Date.now() + sysFonts.gap;
    if (sysFonts.src !== 'watcher') localFonts(false);
    else if (++sysFonts.misses > 4) { sysFonts.src = ''; sysFonts.misses = 0; }      // (the watcher is gone: the list stays, the browser's takes over)
    return;
  } finally { sysFonts.busy = false; }
  sysFonts.misses = 0; sysFonts.gap = 0; sysFonts.wait = 0;
}
async function localFonts(asked) {
  if (typeof queryLocalFonts !== 'function' || sysFonts.src === 'watcher') return;
  try {
    if (!asked) { const p = await navigator.permissions.query({ name: 'local-fonts' }); if (p.state !== 'granted') return; }
    const got = await queryLocalFonts(), rev = got.map(d => d.postscriptName).join('|');
    if (sysFonts.src === 'watcher' || (sysFonts.src === 'local' && rev === sysFonts.rev)) return;
    const wOf = s => [[/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/semi ?light|light/i, 300], [/medium/i, 500], [/semi ?bold|demi/i, 600], [/extra ?bold|ultra ?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]].find(([re]) => re.test(s));
    setFontList(got.map(d => ({ f: d.family, s: d.style || 'Regular', w: (wOf(d.style || '') || [0, 400])[1], i: /italic|oblique/i.test(d.style || '') ? 1 : 0, v: 0, z: 0, id: d.postscriptName, data: d })), 'local', rev);
  } catch (e) { /* refused, or not in this browser */ }
}

// the face a text layer draws with: its named style, else the nearest in weight and slant
function sysFaceOf(family, style, weight, italic) {
  const faces = sysFonts.fams.get(family.slice(4));
  if (!faces) return null;
  return (style && faces.find(e => e.s === style)) || faces.reduce((a, b) => {
    const d = e => Math.abs(e.w - (weight || 400)) + (!!e.i === !!italic ? 0 : 2000) + (/^(regular|italic|bold|bold italic|book|roman|normal|medium|light|semibold|black)$/i.test(e.s) || e.v ? 0 : 500);
    return d(b) < d(a) ? b : a;
  });
}
// While a scrub flies through the fonts nothing is loaded but the face it rests on (sysFaceOnly(face) says which may be;
// null: any). A font of enormous glyphs is never given to the browser, which would stand still for seconds at every size of
// it: it is drawn from its outlines (heavyfont.js; e.hv is its id there).
let sysFaceOnly = null;
function loadSysFace(e) {
  if (e.state) return e.loading;
  if (sysFaceOnly && !sysFaceOnly(e)) return undefined;
  e.state = 'loading';
  return (e.loading = (async () => {
    try {
      const buf = await sysFaceBytes(e);
      if (typeof TGFontFeat !== 'undefined') e.tags = TGFontFeat.tags(buf);
      if (typeof TGHeavyFont !== 'undefined' && TGHeavyFont.heavy(buf)) { e.hv = TGHeavyFont.add(opentype.parse(buf)); e.tags = []; e.state = 'ready'; sysTokenSoon(); return; }
      const face = new FontFace(e.css, buf, e.v ? { weight: '1 1000' } : {});
      await face.load();
      document.fonts.add(face);
      e.state = 'ready';
      sysTokenSoon();
    } catch (err) { e.state = sysFonts.fams.get(e.f)?.includes(e) ? 'failed' : ''; }
  })());
}
// OpenType features (l.ot): a copy of the face with them always on (fontfeat.js), made once for each set. The plain face
// draws until the copy is ready, and when the font has none of them.
const sysFaceBytes = async e => (e.data ? (await e.data.blob()).arrayBuffer() : (await fontFetch(`/fontfile?rev=${sysFonts.rev}&id=${e.id}`)).arrayBuffer());
function sysFeatCss(e, on) {
  if (typeof TGFontFeat === 'undefined') return e.css;
  const key = on.slice().sort().join(), made = (e.baked || (e.baked = new Map()));
  if (!made.has(key)) {
    const b = { css: e.css + 'f' + made.size, ok: false };
    made.set(key, b);
    (async () => {
      try {
        const buf = TGFontFeat.bake(await sysFaceBytes(e), on);
        if (!buf) return;
        const face = new FontFace(b.css, buf, e.v ? { weight: '1 1000' } : {});
        await face.load();
        document.fonts.add(face);
        b.ok = true;
        sysTokenSoon();
      } catch (er) { /* the plain face */ }
    })();
  }
  const b = made.get(key);
  return b.ok ? b.css : e.css;
}
// what a face can do: its OpenType feature tags (null until its file has been read; then() is called once it has)
function sysFaceTags(e, then) {
  if (!e || e.state === 'failed' || typeof TGFontFeat === 'undefined') return [];
  if (e.tags) return e.tags;
  const w = loadSysFace(e);             // (its file is read once: the tags come with the face)
  if (w && then && !e.tagsAsked) { e.tagsAsked = true; w.then(then); }
  return null;
}
// the CSS font shorthand for an installed font (the face starts loading; until it has, the stand-in draws)
function sysFontCss(l, px) {
  const e = sysFaceOf(l.family, l.style, l.weight, l.italic);
  if (!e) return `${l.italic ? 'italic ' : ''}${l.weight} ${px}px Inter, system-ui, sans-serif`;
  loadSysFace(e);
  if (e.hv) return `${l.italic && !e.i ? 'italic ' : ''}${px}px "TGHV${e.hv}", Inter, sans-serif`;
  return `${l.italic && !e.i ? 'italic ' : ''}${e.v ? l.weight : 'normal'} ${px}px "${l.ot && l.ot.length ? sysFeatCss(e, l.ot) : e.css}", Inter, sans-serif`;
}
const fontLabel = fam => fam === 'own' ? (font.name || 'This font') + ' (yours)'
  : isSysFont(fam) ? fam.slice(4) + (sysFonts.seen && !sysFonts.fams.has(fam.slice(4)) ? ' (missing)' : '')
  : (TEXT_FONTS.find(([v]) => v === fam) || [0, fam.split(',')[0].replace(/"/g, '')])[1];

/* ----- the font menu: a button that names the font; pressed, a list to search ----- */
let fontPop = null;
function fontPicker(get, set) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'font-pick', title: 'Font', textContent: fontLabel(get()) });
  b.setAttribute('aria-haspopup', 'listbox');
  b.onclick = () => (fontPop && fontPop.owner === b ? closeFontPop() : openFontPop(b, get, set));
  return b;
}
function closeFontPop() {
  if (!fontPop) return;
  fontPop.el.remove(); fontPop.io.disconnect();
  removeEventListener('pointerdown', fontPop.away, true);
  fontPop = null;
}
function fontPopRefresh() { if (fontPop) fontPop.fill(); }
function openFontPop(owner, get, set) {
  closeFontPop();
  const mkE = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const search = mkE('input', { type: 'search', placeholder: 'Search fonts', spellcheck: false });
  search.setAttribute('aria-label', 'Search fonts');
  const list = mkE('div', { className: 'font-list' }); list.setAttribute('role', 'listbox');
  const note = mkE('div', { className: 'font-note' });
  const el = mkE('div', { id: 'fontPop' }, search, list, note);
  // a name is drawn in its own face once its row has been on screen (small files only: some fonts are 20 MB)
  const io = new IntersectionObserver(ents => {
    for (const en of ents) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const e = sysFaceOf('sys:' + en.target.dataset.fam, '', 400, false);
      if (e && (e.z || 0) < 4e6) Promise.resolve(loadSysFace(e)).then(() => { if (e.state === 'ready' && !e.hv) en.target.style.fontFamily = `"${e.css}", Inter, sans-serif`; });
    }
  }, { root: list, rootMargin: '80px' });
  let active = -1, rows = [];
  const pick = v => { closeFontPop(); set(v); };
  const mark = i => { rows[active]?.classList.remove('act'); active = i; rows[i]?.classList.add('act'); rows[i]?.scrollIntoView({ block: 'nearest' }); };
  const fill = () => {
    const q = search.value.trim().toLowerCase(), cur = get(), out = [];
    io.disconnect();
    const row = (value, label, fam) => {
      if (q && !label.toLowerCase().includes(q)) return;
      const r = mkE('button', { type: 'button', className: 'font-row' + (value === cur ? ' on' : ''), textContent: label });
      r.setAttribute('role', 'option'); r.setAttribute('aria-selected', value === cur ? 'true' : 'false');
      r.onclick = () => pick(value);
      if (fam) { r.dataset.fam = fam; io.observe(r); } else if (value !== 'own') r.style.fontFamily = value;
      out.push(r);
    };
    row('own', fontLabel('own'));
    for (const [v, n] of TEXT_FONTS) if (v !== 'own') row(v, n);
    const head = out.length;
    for (const n of sysFonts.names) row('sys:' + n, n, n);
    if (out.length > head && head) out.splice(head, 0, mkE('div', { className: 'font-sep' }));
    rows = out.filter(r => r.tagName === 'BUTTON');
    list.replaceChildren(...out);
    active = -1;
    if (q) mark(0); else { const on = rows.findIndex(r => r.classList.contains('on')); if (on >= 0) { active = on; rows[on].scrollIntoView({ block: 'center' }); } }
    note.textContent = sysFonts.names.length ? `${sysFonts.names.length} installed`
      : FONT_BASE && !sysFonts.seen ? 'Reading the installed fonts…'
      : 'Installed fonts are listed when Typegen is started with Typegen.bat';
  };
  search.addEventListener('input', fill);
  search.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (rows.length) mark((active + (ev.key === 'ArrowDown' ? 1 : rows.length - 1) + (active < 0 && ev.key === 'ArrowUp' ? 1 : 0)) % rows.length); }
    else if (ev.key === 'Enter') { ev.preventDefault(); rows[Math.max(active, 0)]?.click(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); closeFontPop(); owner.focus(); }
  });
  const away = ev => { if (!el.contains(ev.target) && ev.target !== owner) closeFontPop(); };
  addEventListener('pointerdown', away, true);
  document.body.append(el);
  const r = owner.getBoundingClientRect(), w = 260, h = Math.min(420, innerHeight - 16);
  Object.assign(el.style, { left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px', top: (r.bottom + h + 4 > innerHeight ? Math.max(8, innerHeight - h - 8) : r.bottom + 4) + 'px', width: w + 'px', maxHeight: h + 'px' });
  fontPop = { el, owner, io, away, fill };
  fill();
  search.focus();
  if (!sysFonts.seen) { pollFonts(true); localFonts(true); }      // (a press: the browser may now ask for its own list)
}

if (FONT_BASE) { setTimeout(pollFonts, 400); setInterval(pollFonts, 1500); }
addEventListener('focus', () => { if (sysFonts.src === 'local') localFonts(false); else pollFonts(true); });
