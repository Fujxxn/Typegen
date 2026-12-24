/* ============================================================
   Typegen processor
   The Brush group of the Layer Style window (app-fx.js): extra nodes stacked onto the brush in hand, for this workspace only.
   Its controls are made in api.host, which the window shows.
   The stack lives in memory (BR.setProcessor) and is spliced into the brush graph whenever it runs:
   it never goes into the brush or the project file, and it is dropped when another project is
   opened or a new one started. Like filters: the saved brush itself is never changed.
   The stack is kept on the live engine; a stroke drawn by a locked (frozen) engine gets the same list
   copied onto that engine just before it draws (Locks.draw -> engine.setProcessor), so the stack works
   on whichever engine draws the stroke. A stacked node type the frozen engine does not have is skipped
   there, and that stroke's lock key goes to Locks.warnings (the padlock warning).
   ============================================================ */
window.TGProcessor = function (api) {
'use strict';
const { BR } = api;
const $ = s => document.querySelector(s);
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const SLOT_NAME = { line: 'Line effect · after Stroke', draw: 'Drawn alongside the brush', shape: 'Shape effect · before Output' };
const SKIP = new Set(['stroke', 'output', 'circuit', 'iron', 'wing', 'shapeAlong']);      // (shapeAlong: its outline comes from a brush shape, made in the node editor or by Make a brush)   // these three need the app's own layout pass

const host = api.host || document.createElement('div');
const addSel = make('select', 'head-add'), who = make('span', 'proc-brush'), clearBtn = make('button', 'icon-btn', 'Clear');
const list = make('div', 'proc-list'), empty = make('p', 'muted proc-empty');
addSel.title = 'Add a temporary node to the brush in hand'; addSel.setAttribute('aria-label', 'Add node');
clearBtn.title = 'Clear: remove every temporary node from this brush (nothing here is saved with the project)';
host.replaceChildren(make('div', 'proc-bar'), list, empty);
host.firstChild.append(addSel, who, clearBtn);
let shownId = undefined, uid = 0;

const brush = () => { const id = api.current(); return id ? api.brushes().find(b => b.id === id) || null : null; };
const stack = () => { const b = brush(); return b ? BR.processorOf(b.id) : []; };
function put(next, structural) {
  const b = brush();
  if (!b) return;
  BR.setProcessor(b.id, next);
  if (structural) { render(); api.commit(); } else api.changed();
}

// The add menu: every node that fits one of the three slots, grouped like the node editor's.
function fillAdd() {
  addSel.replaceChildren(new Option('Add node…', ''));
  for (const [group, types] of BR.NODE_MENU) {
    const og = document.createElement('optgroup');
    og.label = group;
    for (const t of types) if (!SKIP.has(t) && BR.procSlot(t)) { const o = new Option(BR.NODE_DEFS[t].name, t); o.title = BR.NODE_DEFS[t].hint || ''; og.append(o); }
    if (og.children.length) addSel.append(og);
  }
}
addSel.addEventListener('change', () => {
  const type = addSel.value;
  addSel.value = '';
  if (!type || !brush()) return;
  const params = BR.paramsOf({ type, params: {} });
  put([...stack(), { id: 'p~' + (++uid), type, params, on: true, open: true }], true);
  list.lastElementChild?.scrollIntoView({ block: 'nearest' });
});

function card(p, i, all) {
  const d = BR.NODE_DEFS[p.type], el = make('div', 'pc' + (p.on === false ? ' off' : '') + (p.open ? ' open' : ''));
  const head = make('div', 'pc-head');
  const on = make('input');
  on.type = 'checkbox'; on.checked = p.on !== false; on.title = 'Switch this node on or off';
  on.onchange = () => { p.on = on.checked; el.classList.toggle('off', !p.on); put(stack(), false); api.commit(); };
  const name = make('button', 'pc-name');
  name.append(make('b', '', d.name), make('small', '', SLOT_NAME[BR.procSlot(p.type)]));
  name.title = (d.hint || '') + ' — click to show or hide its controls';
  name.onclick = () => { p.open = !p.open; el.classList.toggle('open', p.open); };
  const btn = (label, title, fn, off) => { const b = make('button', 'icon-btn pc-btn', label); b.title = title; b.disabled = !!off; b.onclick = fn; return b; };
  const move = dir => { const s = stack().slice(), [x] = s.splice(i, 1); s.splice(i + dir, 0, x); put(s, true); };
  head.append(on, name,
    btn('↑', 'Move up', () => move(-1), i === 0),
    btn('↓', 'Move down', () => move(1), i === all.length - 1),
    btn('✕', 'Remove', () => put(stack().filter(x => x !== p), true)));
  el.append(head);

  const body = make('div', 'pc-body');
  for (const key in d.params) {
    if (d.params[key].hidden) continue;      // (a saved outline, artbrush.js: not a number to type)
    const spec = d.params[key], row = make('label', 'gn-row');
    row.append(make('span', '', key));
    if (spec.options) {
      const pick = document.createElement('select');
      for (const o of spec.options) pick.append(new Option(o, o));
      pick.value = p.params[key];
      pick.onchange = () => { p.params = { ...p.params, [key]: pick.value }; api.changed(); api.commit(); };
      row.append(pick);
    } else {
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', min: spec.min, step: spec.step });
      input.value = p.params[key];
      input.resetTo = () => spec.def; row.firstChild.title = key + ' · double-click: back to its start';
      const update = () => { p.params = { ...p.params, [key]: input.valueAsNumber }; api.changed(); };
      input.oninput = () => { if (Number.isFinite(input.valueAsNumber) && input.valueAsNumber >= spec.min) update(); };
      input.onchange = () => {
        input.value = Number.isFinite(input.valueAsNumber) ? Math.max(spec.min, input.valueAsNumber) : p.params[key];
        if (input.valueAsNumber !== p.params[key]) update();
        api.commit();
      };
      row.append(input);
    }
    body.append(row);
  }
  if (!Object.keys(d.params).length) body.append(make('div', 'gn-note', d.hint || 'No settings'));
  el.append(body);
  return el;
}

function render() {
  const b = brush(), s = stack();
  shownId = b ? b.id : null;
  who.textContent = b ? b.name : 'No node brush';
  who.title = b ? 'Temporary nodes on "' + b.name + '"' : '';
  addSel.disabled = !b;
  list.replaceChildren(...s.map((p, i) => card(p, i, s)));
  empty.textContent = !b
    ? 'For a brush like Liquid or Cyber sigil: take one first (hold the Brush button in the toolbar for the list).'
    : 'Nodes added here change this brush only while this project is open. The saved brush never changes.';
  empty.hidden = !!s.length && !!b;
  clearBtn.disabled = !s.length;
}

// Called from the app's redraw: only rebuilds when the brush in hand changes.
function sync() { if (host.isConnected && (brush()?.id ?? null) !== shownId) render(); }

clearBtn.onclick = () => { const b = brush(); if (!b) return; BR.setProcessor(b.id, []); render(); api.commit(); };

// A new workspace (project opened or started): every temporary stack goes.
function reset() { BR.clearProcessors(); render(); }

fillAdd();
render();
return { render, sync, reset, host };
};
