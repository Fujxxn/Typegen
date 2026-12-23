/* Typegen app: the Modifier console (design mode; Window › Modifier console, Ctrl Alt M, the button beside Add modifier).
   The current layer's modifier stack (app-stack.js, the same data: l.fx.stack) as a machine: an upright console with a bay
   per modifier, first applied at the top, and every modifier a see-through cartridge plugged into it (drawn by
   app-console-gl.js; a plastic per shelf of Add modifier).
   - An empty bay opens the tray beside it: every cartridge by shelf, searchable. Drag one into a bay, or click it to plug
     it in at the end. A cartridge under the pointer turns towards it and the console's screen plays its preview.
   - A plugged cartridge: click for its settings (the stack's own window, beside the bay), drag to another bay to reorder,
     drag it out of the console to take it off; the light beside it turns it on and off; right-click for the stack's menu.
     Keys: Enter settings, Alt ↑ ↓ move, Delete takes it off.
   Nothing is kept here but where the console stands and its sound (localStorage 'typegen.console'). Off under ?regress until
   it is asked for. Shares one scope with the other app files (classic scripts, loaded in order by index.html). */

/* ---------------- the Modifier console ---------------- */
const CON_KEY = 'typegen.console';
const CON = { on: false, x: null, y: null, snd: true };
const CON_W = 144, CON_HEAD = [18, 14, 108, 56], CON_BED = [18, 84, 108, 60], CON_PITCH = 68, CON_FOOT = 28, CON_MIN = 5;
const CON_SQ = CON_CARD.h * 2 * CON_CARD.pad;      // (a card's drawn square, css px)
const CON_OUT = 58;                                // (how far a card stands out of its slot before it is pushed in)
const CON_REST = { x: 0.16, y: -0.14, z: 0 }, CON_IN = { x: 0.1, y: 0, z: 0 };
const CON_CSS = `
.con{position:fixed;z-index:58;width:${CON_W}px;max-height:calc(100vh - 16px);border-radius:15px;filter:drop-shadow(0 14px 26px rgba(0,0,0,.5));user-select:none}
.con[hidden]{display:none}
.con-in{position:relative;width:${CON_W}px;max-height:calc(100vh - 16px);border-radius:15px;cursor:grab;scrollbar-width:none}
.con-in.long{overflow-x:hidden;overflow-y:auto}
.con-deck{display:block;width:${CON_W}px;pointer-events:none}
.con-screen{position:absolute;left:${CON_HEAD[0]}px;top:${CON_HEAD[1]}px;width:${CON_HEAD[2]}px;height:${CON_HEAD[3]}px;border-radius:5px;pointer-events:none}
.con-bay{position:absolute;left:${CON_BED[0]}px;width:${CON_BED[2]}px;height:${CON_BED[3]}px}
.con-clip{position:absolute;inset:0;clip-path:inset(9px -40px -40px -40px);pointer-events:none}
.con-clip::after{content:'';position:absolute;left:6px;right:6px;top:9px;height:13px;background:linear-gradient(rgba(0,0,0,.85),transparent);opacity:0}
.con-bay.full .con-clip::after{opacity:1}
.con-clip canvas{position:absolute;left:${CON_BED[2] / 2}px;top:-2px;width:${CON_SQ}px;height:${CON_SQ}px;transform:translate(-50%,-50%);transition:transform .16s var(--ease-pop),filter .16s}
.con-bay.full:hover .con-clip canvas,.con-card:focus-visible~.con-clip canvas{transform:translate(-50%,-50%) translateY(3px)}
.con-bay.open .con-clip canvas{transform:translate(-50%,-50%) translateY(5px);filter:brightness(1.18)}
.con-bay.away .con-clip canvas{visibility:hidden}
.con-card,.con-empty{position:absolute;left:4px;top:10px;width:100px;height:52px;padding:0;border:0;background:none;border-radius:8px;cursor:pointer;z-index:1}
.con-card{touch-action:none}
.con-empty{color:rgba(255,255,255,.22);display:grid;place-items:center}
.con-empty svg{width:12px;height:12px;margin-top:8px;opacity:0;transition:opacity .12s}
.con-empty:hover svg,.con-empty:focus-visible svg,.con-bay.next .con-empty svg{opacity:1}
.con-empty:hover{color:rgba(255,255,255,.7)}
.con-empty:disabled{cursor:default;visibility:hidden}
.con .con-in button:hover:not(.con-power),.con-tray .con-tile:hover{background:none}
.con-led{position:absolute;left:108px;top:18px;width:16px;height:28px;padding:0;border:0;background:none;display:grid;place-items:center;cursor:pointer}
.con-led::before{content:'';width:5px;height:5px;border-radius:50%;background:#2b2c30;box-shadow:inset 0 1px 1px rgba(0,0,0,.8),0 1px 0 rgba(255,255,255,.07)}
.con-led[aria-pressed=true]::before{background:var(--led,#f33);box-shadow:0 0 5px var(--led,#f33),0 0 1px #fff inset}
.con-led:hover::before{outline:2px solid rgba(255,255,255,.28);outline-offset:1px}
.con-bay.aim::before{content:'';position:absolute;left:4px;right:4px;top:12px;height:2px;border-radius:2px;background:var(--aim,#fff);box-shadow:0 0 10px 2px var(--aim,#fff);z-index:2}
.con-power{position:absolute;right:15px;bottom:7px;width:18px;height:18px;padding:0;border-radius:50%;border:0;background:radial-gradient(circle at 50% 35%,#2b2c30,#131417);color:rgba(255,255,255,.5);display:grid;place-items:center;box-shadow:0 1px 1px rgba(0,0,0,.8),inset 0 1px 0 rgba(255,255,255,.1);cursor:pointer}
.con-power:hover{color:#fff}
.con-power svg{width:10px;height:10px}
.con-tray{position:fixed;z-index:57;width:464px;display:flex;flex-direction:column;background:#040405;border:1px solid #26272b;border-radius:14px;box-shadow:0 14px 34px rgba(0,0,0,.5);overflow:hidden}
.con-top{display:flex;align-items:center;gap:8px;padding:8px 10px}
.con-tabs{display:flex;gap:2px}
.con-tabs button{width:24px;height:24px;padding:0;border:0;background:none;display:grid;place-items:center;border-radius:5px;cursor:pointer}
.con-tabs button::before{content:'';width:11px;height:14px;border-radius:1px 2px 4px 4px;background:linear-gradient(rgba(0,0,0,.6) 55%,transparent 55%) center/6px 100% no-repeat,var(--c);opacity:.75}
.con-tabs button:hover{background:rgba(255,255,255,.09)}
.con-tabs button:hover::before,.con-tabs button.on::before{opacity:1}
.con-tabs button.on{background:rgba(255,255,255,.13)}
.con-q{flex:1;min-width:0;height:24px;padding:0 8px;border-radius:6px;border:1px solid #2c2d32;background:#0c0c0e;color:var(--text);font-size:var(--fs-small)}
.con-list{flex:1;overflow:hidden auto;padding:0 10px 10px;scrollbar-width:thin;scrollbar-color:#333 transparent;display:flex;flex-wrap:wrap;align-content:flex-start;position:relative}
.con-tile[hidden]{display:none}
.con-grid{display:contents}
.con-tile{position:relative;width:106px;height:138px;padding:0;border:0;background:none;border-radius:10px;cursor:grab;touch-action:none}
.con-tile canvas{position:absolute;left:50%;top:50%;width:${CON_SQ}px;height:${CON_SQ}px;transform:translate(-50%,-50%);pointer-events:none;transition:transform .18s var(--ease-pop)}
.con-tile:hover,.con-tile:focus-visible{z-index:2}
.con-tile:hover canvas,.con-tile:focus-visible canvas{transform:translate(-50%,-50%) scale(1.07)}
.con-tile.away canvas{opacity:.16}
.con-held{position:fixed;left:0;top:0;width:${CON_SQ}px;height:${CON_SQ}px;margin:${-CON_SQ / 2}px 0 0 ${-CON_SQ / 2}px;z-index:70;pointer-events:none;filter:drop-shadow(0 18px 18px rgba(0,0,0,.45))}
.con-held canvas{width:100%;height:100%}
.stk-add-row{display:flex;gap:4px;margin-top:2px}
.stk-add-row .stk-add{flex:1;margin-top:0}
.stk-console{width:30px;height:26px;padding:0;border:1px solid var(--line-2);border-radius:6px;background:rgba(255,255,255,.06);color:var(--text);display:grid;place-items:center;cursor:pointer}
.stk-console:hover,.stk-console.on{color:var(--text);border-color:var(--muted)}
.stk-console svg{width:14px;height:14px}
.no-motion .con *{transition:none}`;
const CON_ICON = '<path d="M3.5 2.5h9v4.2l.8.8v4a2 2 0 0 1-2 2H4.7a2 2 0 0 1-2-2v-4l.8-.8z"/><path d="M5.5 4.5v2.4M8 4.5v2.4M10.5 4.5v2.4M5 10.6h6"/>';
const conStill = () => document.documentElement.classList.contains('no-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
const conLayer = () => { const l = designing() ? currentLayer() : null; return l && l.kind ? l : null; };
const conSave = () => { if (/[?&]regress\b/.test(location.search)) return; try { localStorage.setItem(CON_KEY, JSON.stringify(CON)); } catch (e) { /* not kept */ } };
const conShelf = type => { const s = STK_SHELVES.find(([, ids]) => ids.includes(type)); return s ? s[0] : 'Brush nodes'; };
// every modifier that can be plugged in, by shelf (the effects that are one per layer, and the brush's nodes, stay in Add modifier)
const conShelves = () => STK_SHELVES.map(([title, ids]) => [title, ids.filter(id => id !== 'brush' && !id.startsWith('item:'))]).filter(([, ids]) => ids.length);

/* ----- cards ----- */
// { type, name, shelf, icon, seed, on, glow, pose, to, v, cv }: one drawn card; pose springs to `to` while it is live
function conCard(type, name, pose) {
  const cv = document.createElement('canvas'), k = window.devicePixelRatio || 1;
  cv.width = cv.height = Math.round(CON_SQ * k);
  let seed = 0; for (const c of type) seed = (seed * 31 + c.charCodeAt(0)) % 997;
  return { type, name: name || stkTypeName(type), shelf: conShelf(type), icon: stkSvg(type), seed: seed / 97, on: true, glow: 1, pose: { ...pose }, to: { ...pose }, v: { x: 0, y: 0, z: 0 }, cv, drawn: '' };
}
function conPaint(c, fast) {
  c.drawn = c.name + c.on;
  CON_GL.card(c.cv.getContext('2d'), { ...c, fast });
}
const conLive = new Set();
let conRaf = 0, conThen = 0;
// turn a card: to a pose, on a spring
function conTurn(c, to) {
  Object.assign(c.to, to);
  if (conStill()) { Object.assign(c.pose, c.to); c.v = { x: 0, y: 0, z: 0 }; conPaint(c); return; }
  conLive.add(c);
  if (!conRaf) { conThen = performance.now(); conRaf = requestAnimationFrame(conFrame); }
}
function conFrame(now) {
  const dt = Math.min(0.033, Math.max(0.001, (now - conThen) / 1000)); conThen = now;
  for (const c of conLive) {
    let move = 0;
    for (const a of ['x', 'y', 'z']) { c.v[a] += ((c.to[a] - c.pose[a]) * 190 - c.v[a] * 20) * dt; c.pose[a] += c.v[a] * dt; move += Math.abs(c.v[a]) + Math.abs(c.to[a] - c.pose[a]); }
    const still = move < 0.004;
    if (still) { Object.assign(c.pose, c.to); conLive.delete(c); }
    conPaint(c);
  }
  if (conShow && conShow.p) conScreen(now);
  conRaf = conLive.size || (conShow && conShow.p) ? requestAnimationFrame(conFrame) : 0;
}
// cards of the tray, drawn a few a frame once they come into view
const conQueue = [];
let conDrawing = 0;
function conBake() {
  const t = performance.now();
  while (conQueue.length && performance.now() - t < 9) { const c = conQueue.shift(); if (!c.drawn) conPaint(c); }
  conDrawing = conQueue.length ? requestAnimationFrame(conBake) : 0;
}

/* ----- sound: a cartridge pushed in, pulled out ----- */
let conAudio = null;
function conClack(out) {
  if (!CON.snd || /[?&]regress\b/.test(location.search)) return;
  try {
    const A = conAudio = conAudio || new AudioContext({ latencyHint: 'interactive' }), t = A.currentTime + 0.005;
    if (A.state === 'suspended') A.resume();
    const knock = (at, f, len, vol) => {      // a short filtered burst with a falling thump under it
      const n = A.createBufferSource(), b = A.createBuffer(1, Math.ceil(A.sampleRate * len), A.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5);
      const q = A.createBiquadFilter(), g = A.createGain(); n.buffer = b; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 1.1; g.gain.value = vol;
      n.connect(q).connect(g).connect(A.destination); n.start(at);
      const o = A.createOscillator(), h = A.createGain(); o.frequency.setValueAtTime(f / 9, at); o.frequency.exponentialRampToValueAtTime(f / 20, at + len);
      h.gain.setValueAtTime(vol * 0.5, at); h.gain.exponentialRampToValueAtTime(0.001, at + len); o.connect(h).connect(A.destination); o.start(at); o.stop(at + len);
    };
    if (out) { knock(t, 2400, 0.04, 0.22); knock(t + 0.05, 1200, 0.05, 0.1); } else { knock(t, 2900, 0.03, 0.14); knock(t + 0.075, 1500, 0.09, 0.42); }
  } catch (e) { /* no sound */ }
}

/* ----- the console ----- */
let conEl = null, conBays = null, conDeckCv = null, conScr = null, conN = 0, conSig = '', conPend = null, conDrag = null, conShow = null, conWas = null;
const CON_CARDS = new WeakMap();      // a modifier -> its card
function conBuild() {
  document.head.append(mk('style', { id: 'conCss', textContent: CON_CSS }));
  conDeckCv = mk('canvas', { className: 'con-deck' }); conScr = mk('canvas', { className: 'con-screen' });
  conBays = mk('div'); conBays.setAttribute('role', 'group'); conBays.setAttribute('aria-label', 'Bays: the modifiers, first applied at the top');
  const power = mk('button', { type: 'button', className: 'con-power', title: 'Put the console away (Ctrl Alt M)', innerHTML: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 2v6M4.5 4.5a5 5 0 1 0 7 0"/></svg>' });
  power.onclick = () => conToggle(false);
  const inner = mk('div', { className: 'con-in' }, conDeckCv, conScr, conBays, power);
  conEl = mk('div', { className: 'con', hidden: true }, inner);
  conEl.setAttribute('role', 'dialog'); conEl.setAttribute('aria-label', 'Modifier console');
  inner.onpointerdown = e => {      // (drag it by its body)
    if (e.button || e.target.closest('button')) return;
    const r = conEl.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    e.preventDefault(); inner.setPointerCapture(e.pointerId); inner.style.cursor = 'grabbing';
    inner.onpointermove = m => { CON.x = m.clientX - dx; CON.y = m.clientY - dy; conPlace(); };
    inner.onpointerup = inner.onpointercancel = () => { inner.onpointermove = inner.onpointerup = inner.onpointercancel = null; inner.style.cursor = ''; conSave(); };
  };
  inner.oncontextmenu = e => {
    e.preventDefault();
    if (!e.target.closest('.con-card')) openPop([{ label: 'Sound', checked: CON.snd, run: () => { CON.snd = !CON.snd; conSave(); } }, 'sep', { label: 'Put the console away', kbd: 'Ctrl Alt M', run: () => conToggle(false) }], e.clientX, e.clientY, false, 'conMenu');
  };
  document.body.append(conEl);
}
function conToggle(on = !CON.on) {
  CON.on = on;
  if (!on) conTrayClose();
  conSave(); conSig = '';
  conSync();
  if (designing()) renderProps();      // (its button there)
}
// shown for the current layer in design mode; called after Properties is drawn again
function conSync() {
  const show = CON.on && designing();
  if (!show) { if (conEl && !conEl.hidden) { conTrayClose(); conEl.hidden = true; conSig = ''; conWas = null; holoPlace(); } return; }
  if (!conEl) conBuild();
  if (conPend && conPend.l !== conLayer() && (!conLayer() || conPend.l.id !== conLayer().id)) conPend = null;
  conRender();
}
// what stands in the bays: the stack, with a card on its way in taken into account
function conItems(l) {
  const list = l ? stkOf(l).map(s => ({ s })) : [];
  if (!conPend || !conPend.card) return list;
  const rest = list.filter(x => x.s !== conPend.s);
  rest.splice(conPend.i, 0, { s: conPend.s, card: conPend.card });
  return rest;
}
function conRender() {
  const l = conLayer(), items = conItems(l), n = Math.max(CON_MIN, items.length + 1);
  const sig = [l && l.id, l && l.name, n, !!(conPend && conPend.card), conDrag && conDrag.s ? 'd' : '', stkOpen && stkOpen.l.id === (l && l.id) ? stkOpen.i : -1, ...items.map(x => (x.s ? stkName(l, x.s) + (x.s.on !== false) : '+'))].join('|');
  const same = sig === conSig && conWas && conWas.length === items.length && items.every((x, i) => conWas[i] === x.s);
  if (same) return;
  conSig = sig;
  if (n !== conN || conEl.hidden) conDeck(n);
  conEl.hidden = false;
  const focus = conBays.contains(document.activeElement) ? document.activeElement.dataset.i : null;
  const was = conWas, sameLayer = conEl.dataset.layer === (l ? l.id : ''), fresh = items.filter(x => x.s && !(was || []).includes(x.s)).length;
  conEl.dataset.layer = l ? l.id : '';
  conBays.replaceChildren(...Array.from({ length: n }, (_, i) => conBay(l, items[i], i, items.length)));
  // a card in a new bay is pushed in again; one new to a stack otherwise unchanged (Add modifier) too
  if (sameLayer && was && !conStill()) items.forEach((x, i) => {
    const at = was.indexOf(x.s), cv = conBays.children[i].querySelector('canvas');
    if (cv && (x.card ? conPend && conPend.card === x.card : at >= 0 ? at !== i && !conPend : fresh === 1 && !(CON_CARDS.get(x.s) || {}).seated)) conPushIn(cv, x.card ? 0 : Math.abs(i - Math.max(at, 0)) * 18);
  });
  for (const x of items) if (x.s && CON_CARDS.has(x.s)) CON_CARDS.get(x.s).seated = true;
  conWas = items.map(x => x.s);
  if (focus != null) { const b = conBays.querySelector(`.con-card[data-i="${focus}"]`) || conBays.querySelector('.con-empty'); if (b) b.focus(); }
  conPlace();
  conScreen();
}
function conPushIn(cv, delay) {
  const at = y => ({ transform: `translate(-50%,-50%) translateY(${y}px)` });
  cv.animate([{ ...at(CON_OUT), easing: 'cubic-bezier(.5,0,.9,.6)' }, { ...at(-3), offset: 0.72, easing: 'ease-out' }, at(0)], { duration: 170, delay, fill: 'backwards' });
}
function conDeck(n) {
  conN = n;
  const k = window.devicePixelRatio || 1, h = CON_BED[1] + n * CON_PITCH + CON_FOOT;
  conDeckCv.width = Math.round(CON_W * k); conDeckCv.height = Math.round(h * k); conDeckCv.style.height = h + 'px';
  conEl.firstChild.classList.toggle('long', h > innerHeight - 16);
  CON_GL.deck(conDeckCv.getContext('2d'), { w: CON_W, h, head: CON_HEAD, bed: CON_BED, n, pitch: CON_PITCH });
}
function conBay(l, it, i, count) {
  const bay = mk('div', { className: 'con-bay' }), clip = mk('div', { className: 'con-clip' });
  bay.style.top = CON_BED[1] + i * CON_PITCH + 'px';
  if (!it) {
    const b = mk('button', { type: 'button', className: 'con-empty', title: 'Plug in a modifier', disabled: !l, innerHTML: `<svg viewBox="0 0 16 16">${PI.plus}</svg>` });
    b.dataset.i = i;
    b.onclick = () => (conTray ? conTrayClose() : conTrayOpen());
    bay.classList.toggle('next', i === count);
    bay.append(b, clip);
    return bay;
  }
  const s = it.s, name = s ? stkName(l, s) : it.card.name, on = !s || s.on !== false;
  let c = it.card || CON_CARDS.get(s);
  if (!c) { c = conCard(s.type, name, CON_IN); CON_CARDS.set(s, c); }
  if (!conLive.has(c)) Object.assign(c.pose, CON_IN);
  if (c.drawn !== name + on || c.glow !== 0.6) { c.name = name; c.on = on; c.glow = 0.6; conPaint(c); }
  bay.classList.add('full');
  clip.append(c.cv);
  bay.append(clip);
  if (!s) return bay;
  const open = stkOpen && stkOpen.s === s;
  bay.classList.toggle('open', !!open);
  bay.classList.toggle('away', !!(conDrag && conDrag.s === s));
  const b = mk('button', { type: 'button', className: 'con-card', title: name + ': click for its settings, drag to move it or pull it out' });
  b.dataset.i = i; b.setAttribute('aria-label', name);
  b.onclick = () => { if (b.dataset.dragged) return; conTrayClose(); stkShow(l, i); };
  b.onpointerdown = e => conPress(e, b, { l, s, i, type: s.type, name, on });
  b.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); openPop(stkMenu(l, i), e.clientX, e.clientY, false, 'stkMenu'); };
  b.onpointerenter = () => conSay({ type: s.type, name });
  b.onpointerleave = () => conSay(null);
  b.onkeydown = e => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); e.stopPropagation(); const to = i + (e.key === 'ArrowUp' ? -1 : 1); if (to >= 0 && to < stkOf(l).length) { stkMove(l, i, to); conClack(); const f = conBays.querySelector(`.con-card[data-i="${to}"]`); if (f) f.focus(); } }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); conClack(true); stkRemove(l, i); }
  };
  const led = mk('button', { type: 'button', className: 'con-led', title: (on ? 'Turn off ' : 'Turn on ') + name });
  led.setAttribute('aria-pressed', on ? 'true' : 'false'); led.setAttribute('aria-label', name + ' on');
  led.style.setProperty('--led', conPlastic(c.shelf)[0]);
  led.onclick = () => { checkpoint(); s.on = !on; stkChanged(); };
  bay.append(b, led);
  return bay;
}
// where it stands: where it was dragged to, else beside Properties
function conPlace() {
  if (!conEl || conEl.hidden) return;
  const h = conEl.offsetHeight;
  let x = CON.x, y = CON.y;
  if (x == null) { const p = lyProps.getBoundingClientRect(); x = (p.width ? p.left : innerWidth - 60) - CON_W - 14; y = 74; }
  conEl.style.left = clamp(x, 4, Math.max(4, innerWidth - CON_W - 4)) + 'px';
  conEl.style.top = clamp(y, 4, Math.max(4, innerHeight - h - 4)) + 'px';
  conTrayPlace(); holoPlace();
}

/* ----- the screen ----- */
// what is under the pointer: { type, name, p: its preview's frames (app-stack-thumbs.js), at }; null: the layer and its chain
function conSay(o) {
  conShow = o && { ...o, p: THUMB_ON && !conStill() ? thumbMake(o.type) : null, at: performance.now() };
  conScreen();
  if (conShow && conShow.p && !conRaf) { conThen = performance.now(); conRaf = requestAnimationFrame(conFrame); }
}
function conScreen(now = performance.now()) {
  if (!conScr || conEl.hidden) return;
  const k = window.devicePixelRatio || 1, W = CON_HEAD[2], HH = CON_HEAD[3], g = conScr.getContext('2d');
  if (conScr.width !== Math.round(W * k)) { conScr.width = Math.round(W * k); conScr.height = Math.round(HH * k); }
  g.setTransform(conScr.width / W, 0, 0, conScr.width / W, 0, 0);
  const bg = g.createRadialGradient(W / 2, HH * 0.4, 4, W / 2, HH / 2, W * 0.7);
  bg.addColorStop(0, '#12283c'); bg.addColorStop(1, '#050b12');
  g.fillStyle = bg; g.fillRect(0, 0, W, HH);
  const l = conLayer(), line = (t, x, y, size, col, w) => { g.font = `600 ${size}px ${CON_FACE}`; g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(conCut(g, t, w), x, y); };
  if (conShow) {
    if (conShow.p) {
      const p = conShow.p, [x0, y0, x1, y1] = p.box, bw = W - 8, bh = HH - 20, sc = Math.min(bw / (x1 - x0), bh / (y1 - y0)), dx = (W - (x1 - x0) * sc) / 2 - x0 * sc, dy = 4 + (bh - (y1 - y0) * sc) / 2 - y0 * sc;
      const ease = x => { x = clamp(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); }, t = ((now - conShow.at) / 2600) % 1, nf = p.frames.length;
      const put = (f, a) => { g.globalAlpha = a; g.drawImage(f.canvas, dx - f.ox * sc, dy - f.oy * sc, f.canvas.width * sc, f.canvas.height * sc); };
      const u = (t < 0.5 ? ease((t - 0.06) / 0.38) : ease((0.94 - t) / 0.38)) * (nf - 1), i = Math.min(nf - 2, Math.floor(u)), a = u - i;
      g.imageSmoothingQuality = 'high';
      put(p.frames[i], p.sweep ? 1 : 1 - a); if (a > 0.001) put(p.frames[i + 1], a);
      g.globalAlpha = 1;
      line(conShow.name, 5, HH - 8, 10, '#bfe4ff', W - 10);
    } else line(conShow.name, 7, HH / 2, 13, '#d9f0ff', W - 14);
  } else if (!l) line('No layer', 7, HH / 2, 12, 'rgba(160,205,240,.6)', W - 14);
  else {
    line(l.name || 'Layer', 7, 14, 12, '#d9f0ff', W - 14);
    // the chain: a small card per modifier, in order
    const stk = stkOf(l), step = Math.min(13, (W - 14) / Math.max(1, stk.length));
    g.fillStyle = 'rgba(160,205,240,.25)'; g.fillRect(7, 38, W - 14, 1);
    stk.forEach((s, i) => { g.globalAlpha = s.on === false ? 0.28 : 1; g.fillStyle = conPlastic(conShelf(s.type))[0]; g.beginPath(); g.roundRect(7 + i * step, 32, Math.max(3, step - 3), 13, [1, 1.5, 2.5, 2.5]); g.fill(); });
    g.globalAlpha = 1;
  }
  // glass: scan lines and a reflection
  g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < HH; y += 2) g.fillRect(0, y, W, 1);
  const gl = g.createLinearGradient(0, 0, W * 0.6, HH); gl.addColorStop(0, 'rgba(255,255,255,.15)'); gl.addColorStop(0.45, 'rgba(255,255,255,.03)'); gl.addColorStop(0.46, 'rgba(255,255,255,0)');
  g.fillStyle = gl; g.fillRect(0, 0, W, HH);
}
function conCut(g, t, w) {
  if (g.measureText(t).width <= w) return t;
  while (t.length > 1 && g.measureText(t + '…').width > w) t = t.slice(0, -1);
  return t + '…';
}

/* ----- the tray: every cartridge, beside the console while one is being picked ----- */
let conTray = null;
const conTiles = new Map();      // type -> its card, kept drawn
let conSee = null;
function conTrayOpen() {
  if (conTray || !conLayer()) return;
  stkLibClose(); stkClose();
  const q = mk('input', { type: 'search', className: 'con-q', placeholder: 'Search…', spellcheck: false, title: 'Find a modifier by name or by what it does' });
  q.setAttribute('aria-label', 'Search modifiers');
  const tabs = mk('div', { className: 'con-tabs' }), list = mk('div', { className: 'con-list' });
  conTray = mk('div', { className: 'con-tray' }, mk('div', { className: 'con-top' }, tabs, q), list);
  conTray.setAttribute('role', 'dialog'); conTray.setAttribute('aria-label', 'Modifiers');
  conSee = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { const c = conTiles.get(e.target.dataset.id); if (c && !c.drawn && !conQueue.includes(c)) conQueue.push(c); }
    if (conQueue.length && !conDrawing) conDrawing = requestAnimationFrame(conBake);
  }, { root: list, rootMargin: '160px' });
  for (const [title, ids] of conShelves()) {
    const grid = mk('div', { className: 'con-grid' });
    grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', title);
    for (const id of ids) grid.append(conTile(id, title));
    const tab = mk('button', { type: 'button', title });
    tab.style.setProperty('--c', conPlastic(title)[0]); tab.setAttribute('aria-label', title);
    tab.onclick = () => { q.value = ''; filter(); list.scrollTop = grid.firstChild.offsetTop; };
    tabs.append(tab); list.append(grid);
  }
  const tiles = () => [...list.querySelectorAll('.con-tile')].filter(t => !t.hidden);
  const filter = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const t of list.querySelectorAll('.con-tile')) t.hidden = !words.every(w => t.dataset.q.includes(w));
    mark();
  };
  const mark = () => { const at = [...list.children].findIndex(g => { const t = [...g.children].reverse().find(x => !x.hidden); return t && t.offsetTop + 60 > list.scrollTop; }); [...tabs.children].forEach((t, i) => t.classList.toggle('on', i === at)); };
  list.onscroll = mark;
  q.oninput = filter;
  q.onkeydown = e => { const t = tiles()[0]; if (e.key === 'Enter' && t) { e.preventDefault(); t.click(); } else if (e.key === 'ArrowDown' && t) { e.preventDefault(); t.focus(); } };
  list.onkeydown = e => {      // arrows: along the row, and to the tile above or below
    const all = tiles(), i = all.indexOf(document.activeElement);
    if (i < 0 || !/^Arrow/.test(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const r = all[i].getBoundingClientRect(), up = e.key === 'ArrowUp', near = t => Math.abs(t.getBoundingClientRect().left - r.left);
    let to;
    if (e.key === 'ArrowRight') to = all[i + 1]; else if (e.key === 'ArrowLeft') to = all[i - 1];
    else {
      const rows = all.filter(t => (up ? t.getBoundingClientRect().top < r.top - 4 : t.getBoundingClientRect().top > r.top + 4)), y = up ? Math.max(...rows.map(t => t.getBoundingClientRect().top)) : Math.min(...rows.map(t => t.getBoundingClientRect().top));
      to = rows.filter(t => Math.abs(t.getBoundingClientRect().top - y) < 2).sort((a, b) => near(a) - near(b))[0];
      if (!to && up) to = q;
    }
    if (to) to.focus();
  };
  document.body.append(conTray);
  for (const t of tiles()) conSee.observe(t);
  conTrayPlace(); mark(); q.focus({ preventScroll: true });
}
function conTile(id, shelf) {
  let c = conTiles.get(id);
  if (!c) { c = conCard(id, null, CON_REST); conTiles.set(id, c); }
  const t = mk('button', { type: 'button', className: 'con-tile', title: THUMB_TIPS[id] || (lmodOf(id) && lmodOf(id).tip) || c.name }, c.cv), words = FX_WORDS[id] || (lmodOf(id) && lmodOf(id).words) || '';
  t.dataset.id = id; t.dataset.q = (c.name + ' ' + words + ' ' + shelf).toLowerCase(); t.setAttribute('aria-label', c.name);
  t.onclick = () => { if (!t.dataset.dragged) conPlugIn(id, t); };
  t.onpointerdown = e => conPress(e, t, { l: conLayer(), type: id, name: c.name, on: true });
  t.onpointerenter = t.onfocus = () => conSay({ type: id, name: c.name });
  t.onpointermove = e => {
    if (conDrag) return;
    const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    conTurn(c, { x: y * 0.75, y: x * 0.85, z: 0 });
  };
  t.onpointerleave = t.onblur = () => { conSay(null); if (c.drawn) conTurn(c, CON_REST); };
  return t;
}
function conTrayPlace() {
  if (!conTray) return;
  const r = conEl.getBoundingClientRect(), w = Math.min(464, innerWidth - 16), h = clamp(r.height, Math.min(340, innerHeight - 16), innerHeight - 16), left = r.left - w - 8;
  conTray.style.width = w + 'px'; conTray.style.height = h + 'px';
  conTray.style.left = (left >= 4 || r.right + 8 + w > innerWidth - 4 ? Math.max(4, left) : r.right + 8) + 'px';
  conTray.style.top = clamp(r.top, 4, Math.max(4, innerHeight - h - 4)) + 'px';
}
function conTrayClose() {
  if (!conTray) return;
  const back = conTray.contains(document.activeElement);
  conSee.disconnect(); conQueue.length = 0;
  conTray.remove(); conTray = null; conSay(null);
  for (const c of conTiles.values()) { conLive.delete(c); if (c.drawn && (c.pose.x !== CON_REST.x || c.pose.y !== CON_REST.y)) { c.pose = { ...CON_REST }; c.to = { ...CON_REST }; c.drawn = ''; } }
  if (back && conBays) { const b = conBays.querySelector('.con-bay.next .con-empty'); if (b) b.focus({ preventScroll: true }); }
}
// a click in the tray: the card flies to the first free bay
function conPlugIn(type, tile) {
  const l = conLayer();
  if (!l || conPend) return;
  const n = stkOf(l).length, r = tile.getBoundingClientRect();
  const held = conHold(type, stkTypeName(type), r.left + r.width / 2, r.top + r.height / 2);
  conSeat(held, n, { l });
}

/* ----- plugging in, pulling out, reordering ----- */
// a card in the hand: { card, el, x, y }
function conHold(type, name, x, y, on = true) {
  const card = conCard(type, name, CON_REST);
  card.on = on;
  const el = mk('div', { className: 'con-held' }, card.cv), h = { card, el, x, y };
  conPaint(card); conMoveHeld(h, x, y);
  document.body.append(el);
  return h;
}
function conMoveHeld(h, x, y) { h.x = x; h.y = y; h.el.style.transform = `translate(${x}px,${y}px)`; }
// the bay a card let go at (x, y) goes into, or -1: off the console
function conAim(x, y, count) {
  const r = conEl.getBoundingClientRect();
  if (x < r.left - 46 || x > r.right + 46 || y < r.top - 20 || y > r.bottom + 60) return -1;
  const v = (y - r.top + conEl.firstChild.scrollTop - CON_BED[1]) / CON_PITCH;
  return clamp(Math.floor(v + 0.25), 0, count);
}
// where a card stands, drawn out of bay i (its middle, client px)
function conMouth(i) {
  const r = conEl.getBoundingClientRect();
  return { x: r.left + CON_BED[0] + CON_BED[2] / 2, y: r.top - conEl.firstChild.scrollTop + CON_BED[1] + i * CON_PITCH - 2 + CON_OUT };
}
// a press on a tile or on a plugged card: dragging it takes the card in hand. d: { l, type, name, on, s, i } (s, i: plugged)
function conPress(e, btn, d) {
  delete btn.dataset.dragged;
  if (e.button || !d.l || conPend || conDrag) return;
  const x0 = e.clientX, y0 = e.clientY, r = btn.getBoundingClientRect();
  let held = null, aim = -1, last = { x: x0, y: y0, t: e.timeStamp }, rest = 0;
  const mid = d.s ? conMouth(d.i) : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const off = { x: clamp(mid.x - x0, -30, 30), y: clamp(mid.y - y0, -40, 40) };
  const count = () => stkOf(d.l).length - (d.s ? 1 : 0);
  const light = i => {
    if (aim === i) return;
    aim = i;
    [...conBays.children].forEach((b, k) => { b.classList.toggle('aim', k === i); if (k === i) b.style.setProperty('--aim', conPlastic(conShelf(d.type))[0]); });
  };
  const move = m => {
    if (!held) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      stkClose();
      conDrag = d; btn.dataset.dragged = '1';
      held = conHold(d.type, d.name, x0 + off.x, y0 + off.y, d.on);
      if (d.s) { const b = conBays.children[d.i]; if (b) b.classList.add('away'); conClack(true); } else btn.classList.add('away');
      document.body.style.cursor = 'grabbing';
      conSay({ type: d.type, name: d.name });
    }
    light(conAim(m.clientX, m.clientY, count()));
    const dt = Math.max(8, m.timeStamp - last.t), vx = (m.clientX - last.x) / dt, vy = (m.clientY - last.y) / dt;
    last = { x: m.clientX, y: m.clientY, t: m.timeStamp };
    let x = m.clientX + off.x, y = m.clientY + off.y;
    if (aim >= 0) {      // near a bay: it lines up with the slot
      const at = conMouth(aim);
      x = at.x + (x - at.x) * 0.25; y = at.y + 8 + (y - at.y) * 0.3;
      conTurn(held.card, { x: 0.12 - clamp(vy * 0.1, -0.2, 0.2), y: clamp(vx * 0.15, -0.25, 0.25), z: 0 });
    } else conTurn(held.card, { x: -0.12 - clamp(vy * 0.3, -0.5, 0.5), y: -0.22 + clamp(vx * 0.35, -0.6, 0.6), z: 0.2 - clamp(vx * 0.16, -0.35, 0.35) });
    conMoveHeld(held, x, y);
    clearTimeout(rest); rest = setTimeout(() => held && conTurn(held.card, aim >= 0 ? CON_IN : { x: -0.12, y: -0.22, z: 0.2 }), 90);
  };
  const done = (u, drop) => {
    clearTimeout(rest);
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true);
    if (!held) return;
    document.body.style.cursor = '';
    const i = aim;
    light(-1); btn.classList.remove('away'); conSay(null);
    setTimeout(() => { delete btn.dataset.dragged; });
    if (drop && i >= 0) conSeat(held, i, d);
    else if (drop && d.s) {      // pulled out: it comes off
      conDrag = null;
      conGone(held);
      const at = stkOf(d.l).indexOf(d.s);
      if (at >= 0) stkRemove(d.l, at);
    } else if (d.s) conSeat(held, d.i, d);      // (put back)
    else { conDrag = null; conGone(held); }
    conSig = ''; conSync();
  };
  const up = u => done(u, true), cancel = u => done(u, false), key = k => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); done(k, false); } };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true);
}
function conGone(h) {
  conLive.delete(h.card);
  if (conStill()) return h.el.remove();
  h.el.animate([{ opacity: 1, transform: `translate(${h.x}px,${h.y}px)` }, { opacity: 0, transform: `translate(${h.x}px,${h.y + 26}px) scale(.8)` }], { duration: 170, easing: 'ease-in', fill: 'forwards' }).onfinish = () => h.el.remove();
}
// a held card goes to bay i's mouth and is pushed in; what it changes is done as it clicks home. d.s: one already in the stack
function conSeat(h, i, d) {
  const l = d.l, finish = () => {
    conPend = null; conDrag = null;
    if (conLayer() !== l) { if (conEl) { conSig = ''; conSync(); } return; }      // (the layer changed on the way)
    if (d.s) {
      const from = stkOf(l).indexOf(d.s);
      if (from >= 0) { CON_CARDS.set(d.s, h.card); if (from !== i) stkMove(l, from, i); }
    } else if (!stkFull(l)) {
      const s = stkNew(d.type || h.card.type, l);      // (the layer: a Volume on a drawing starts By stroke, thin)
      h.card.seated = true; CON_CARDS.set(s, h.card);
      checkpoint(); stkMake(l).splice(Math.min(i, stkOf(l).length), 0, s); stkChanged();
    }
    conSig = ''; conSync();
  };
  if (conStill()) { h.el.remove(); return finish(); }
  const n = Math.max(CON_MIN, stkOf(l).length + (d.s ? 1 : 2));
  if (!d.s && n > conN) conDeck(n);
  const m = conMouth(i), far = Math.hypot(m.x - h.x, m.y - h.y), from = h.el.style.transform;
  conTurn(h.card, CON_IN);
  const a = h.el.animate([{ transform: from }, { transform: `translate(${m.x}px,${m.y}px)` }], { duration: clamp(60 + far * 0.5, 70, 300), easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'forwards' });
  conPend = { i: -1, l };      // (nothing else is taken in hand meanwhile)
  const home = () => {
    if (!conPend || conPend.l !== l) { h.el.remove(); conDrag = null; return; }
    conLive.delete(h.card); Object.assign(h.card.pose, CON_IN);
    conPend = { i, s: d.s || null, card: h.card, l };
    conDrag = null; conSig = '';
    conRender();
    h.el.remove(); conClack();
    setTimeout(finish, 160);
  };
  a.onfinish = home;
}

/* ----- in the app ----- */
// the stack's settings window opens beside the bay when the console is open
{
  const place = stkPlace, sync = stkSync, close = stkClose, rows = stackRows;
  stkPlace = function () {
    if (stkPop.hidden || stkPop.dataset.moved || !conEl || conEl.hidden || !stkOpen) return place();
    const bay = conBays.children[stkOpen.i], r = (bay || conEl).getBoundingClientRect(), c = conEl.getBoundingClientRect(), w = stkPop.offsetWidth, h = stkPop.offsetHeight;
    let x = c.left - w - 8;
    if (x < 8) x = Math.min(c.right + 8, innerWidth - w - 8);
    stkPop.style.left = Math.max(8, x) + 'px'; stkPop.style.top = clamp(r.top - 6, 8, Math.max(8, innerHeight - h - 8)) + 'px';
  };
  stkSync = function () { const r = sync.apply(this, arguments); conSync(); return r; };
  stkClose = function () { const r = close.apply(this, arguments); if (conEl && !conEl.hidden) conSync(); return r; };
  stackRows = function (l) {
    const list = rows(l), add = list.pop();
    const b = mk('button', { type: 'button', className: 'stk-console' + (CON.on ? ' on' : ''), title: 'Modifier console: plug modifiers in as cartridges (Ctrl Alt M)', innerHTML: `<svg viewBox="0 0 16 16">${CON_ICON}</svg>` });
    b.setAttribute('aria-label', 'Modifier console');
    b.onclick = () => conToggle();
    list.push(mk('div', { className: 'stk-add-row' }, add, b));
    return list;
  };
}
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.code === 'KeyM' && designing()) { e.preventDefault(); e.stopPropagation(); conToggle(); return; }
  if (e.key === 'Escape' && conTray && !conDrag) {
    if (e.target.matches && e.target.matches('.con-q') && e.target.value) return;      // (Esc clears the search first)
    e.preventDefault(); e.stopPropagation(); conTrayClose();
  }
}, true);
addEventListener('pointerdown', e => { if (conTray && e.target.closest && !e.target.closest('.con-tray, .con, #pop')) conTrayClose(); }, true);
addEventListener('resize', () => { if (conEl && !conEl.hidden) { conDeck(conN); conPlace(); } });
document.addEventListener('DOMContentLoaded', () => {
  if (!/[?&]regress\b/.test(location.search)) try { Object.assign(CON, JSON.parse(localStorage.getItem(CON_KEY) || '{}')); } catch (e) { /* as it ships */ }
  document.head.append(mk('style', { textContent: CON_CSS.slice(CON_CSS.indexOf('.stk-add-row')) }));
  const mode0 = syncMode, menu0 = windowMenuItems;
  syncMode = function () { const r = mode0.apply(this, arguments); conSync(); return r; };
  windowMenuItems = function () {
    const list = menu0.apply(this, arguments);
    if (designing()) list.splice(Math.max(0, list.indexOf('sep')), 0, { label: 'Modifier console', kbd: 'Ctrl Alt M', checked: CON.on, run: () => conToggle() });
    return list;
  };
  conSync();
});
