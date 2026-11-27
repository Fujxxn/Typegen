/* Typegen app: groups of strokes, the box that selects strokes, and their order in the stack, as Illustrator's, in design
   mode with the Move tool (the strokes themselves: app-strokes.js).
   Box: a drag from empty space takes every stroke it touches, whole groups (Shift turns them on or off); a box that reaches
   several layers, or a picture or text, selects layers instead (app-multisel.js), one started inside the current drawing's
   own bounds is always about its strokes.
   Groups: st.sg / pt.sg = ids of the groups it is in, outermost first, joined with '/' (saved, cleaned by SG_OK in app.js).
   Ctrl G, Ctrl Shift G, Alt Shift G (all levels). Double-click isolates one (SG_ISO): the rest is veiled and not pickable.
   Order: Ctrl ] / [ a step, with Shift all the way, in one of two modes (ui.strokeOrder, Arrange): 'all' = against the other
   layers (part of a drawing becomes a layer of its own), 'drawing' = among the drawing's own strokes. A stroke moved in the
   stack keeps its place in the seed deck (st.di, read by dealPlaces in app.js), so its design stays.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Spec: docs/superpowers/specs/2026-11-24-stroke-groups-design.md. Check: node _test/regress/ui.js strokegroups */
'use strict';

const SG_ORDER_KEY = 'typegen.strokeorder.v1';
try { ui.strokeOrder = localStorage.getItem(SG_ORDER_KEY) === 'drawing' ? 'drawing' : 'all'; } catch (e) { ui.strokeOrder = 'all'; }
function sgSetOrder(m) { ui.strokeOrder = m; try { localStorage.setItem(SG_ORDER_KEY, m); } catch (e) { /* storage off */ } }

/* ---------------- groups ---------------- */
const sgParts = x => (x && x.sg ? x.sg.split('/') : []);
const sgSet = (x, parts) => { const o = { ...x }; if (parts.length) o.sg = parts.slice(0, 16).join('/'); else delete o.sg; return o; };
const sgIn = (x, P) => { const q = sgParts(x); return P.every((id, i) => q[i] === id); };
// the isolated group's path in l ([] = none): what is inside it is all that can be picked
const sgPath = l => { const z = sgIsoNow(); return z && z.l === l ? z.path : []; };
const sgOk = l => { const P = sgPath(l); return P.length ? (k, i) => sgIn((k === 's' ? l.strokes : l.paths)[i], P) : null; };
// what one hit stands for: its outermost group (inside the isolated one), or itself
function sgUnit(l, hit) {
  const P = sgPath(l), x = hit.s !== undefined ? l.strokes[hit.s] : l.paths[hit.p], id = sgParts(x)[P.length];
  if (!id || !sgIn(x, P)) return { s: hit.s !== undefined ? [hit.s] : [], p: hit.p !== undefined ? [hit.p] : [] };
  const of = a => a.map((y, i) => i).filter(i => sgIn(a[i], [...P, id]));
  return { s: of(l.strokes), p: of(l.paths) };
}
// { s, p } with every group it touches whole
function sgWhole(l, s, p) {
  const S = new Set(), Q = new Set();
  for (const i of s) if (!S.has(i)) { const u = sgUnit(l, { s: i }); u.s.forEach(j => S.add(j)); u.p.forEach(j => Q.add(j)); }
  for (const i of p) if (!Q.has(i)) { const u = sgUnit(l, { p: i }); u.s.forEach(j => S.add(j)); u.p.forEach(j => Q.add(j)); }
  return { s: [...S].sort((a, b) => a - b), p: [...Q].sort((a, b) => a - b) };
}
// copies of strokes and paths whose groups are new ones, put inside the path `into`
function sgFresh(c, into = []) {
  const ids = new Map(), re = x => sgSet(JSON.parse(JSON.stringify(x)), [...into, ...sgParts(x).map(id => { if (!ids.has(id)) ids.set(id, layerId('g')); return ids.get(id); })]);
  return { strokes: c.strokes.map(re), paths: c.paths.map(re) };
}
// the items at `pos` written in another order; the new list, and where each index went
function sgWrite(a, pos, order) {
  const out = a.slice(), to = a.map((_, i) => i);
  pos.forEach((at, k) => { out[at] = a[order[k]]; to[order[k]] = at; });
  return { out, to, same: pos.every((at, k) => at === order[k]) };
}
const sgStay = (a, was) => a.map(st => (st.di === undefined ? { ...st, di: was.indexOf(st) } : st));      // (keeps the design it was dealt)
// l's strokes and paths as reordered, the selection carried over
function sgApply(l, S, P, q) {
  l.strokes = S.out; l.paths = P.out;
  strokeSelect(l, q.s.map(i => S.to[i]), q.p.map(i => P.to[i]));
  if (!S.same || !P.same) { designCache.delete(l); glyphChanged(); }
  scheduleSave(); layersSoon(); draw();
}
function sgGroup() {
  const q = strokeSelNow();
  if (!q || q.l.locked) return false;
  const l = q.l, P = sgPath(l), id = layerId('g'), put = x => sgSet(x, [...P, id, ...sgParts(x).slice(P.length)]);
  checkpoint();
  // gathered where the topmost of them is
  const gather = (a, sel) => {
    const pos = a.map((_, i) => i).filter(i => sgIn(a[i], P)), top = Math.max(-1, ...sel), S = new Set(sel);
    return sgWrite(a, pos, [...pos.filter(i => i < top && !S.has(i)), ...sel.slice().sort((x, y) => x - y), ...pos.filter(i => i > top)]);
  };
  const S = gather(l.strokes, q.s), Q = gather(l.paths, q.p);
  if (!S.same) S.out = sgStay(S.out, l.strokes);
  for (const i of q.s) S.out[S.to[i]] = put(S.out[S.to[i]]);
  for (const i of q.p) Q.out[Q.to[i]] = put(Q.out[Q.to[i]]);
  sgApply(l, S, Q, q);
  return true;
}
// all: every level (Ungroup All)
function sgUngroup(all) {
  const q = strokeSelNow();
  if (!q || q.l.locked) return false;
  if (!sgGrouped()) { toast('No group is selected'); return true; }
  const l = q.l, P = sgPath(l), n = P.length;
  checkpoint();
  const cut = (a, sel) => { const S = new Set(sel); return { out: a.map((x, i) => (S.has(i) && sgParts(x).length > n ? sgSet(x, all ? P : [...P, ...sgParts(x).slice(n + 1)]) : x)), to: a.map((_, i) => i), same: true }; };
  sgApply(l, cut(l.strokes, q.s), cut(l.paths, q.p), q);
  return true;
}
const sgGrouped = () => { const q = strokeSelNow(), n = q ? sgPath(q.l).length : 0; return !!q && [...q.s.map(i => q.l.strokes[i]), ...q.p.map(i => q.l.paths[i])].some(x => sgParts(x).length > n); };
// new strokes and paths put into l and selected: on top, or right above / below what is selected (`where`)
function sgInsert(l, strokes, paths, where) {
  const q = strokeSelNow(), on = q && q.l === l ? q : { s: [], p: [] }, ok = sgOk(l);
  const at = (a, sel, kind) => {
    const all = a.map((_, i) => i).filter(i => !ok || ok(kind, i)), from = where && sel.length ? sel : all;
    return !from.length ? a.length : where === 'back' ? Math.min(...from) : Math.max(...from) + 1;
  };
  const i = at(l.strokes, on.s, 's'), j = at(l.paths, on.p, 'p'), was = l.strokes;
  l.strokes = [...was.slice(0, i), ...strokes, ...(strokes.length ? sgStay(was, was).slice(i) : was.slice(i))];
  l.paths = [...l.paths.slice(0, j), ...paths, ...l.paths.slice(j)];
  if (SG_ISO && SG_ISO.id === l.id) SG_ISO.n = [l.strokes.length, l.paths.length];
  strokeSelect(l, strokes.map((_, k) => i + k), paths.map((_, k) => j + k));
}

/* ---------------- order ---------------- */
// how: 'front' | 'forward' | 'backward' | 'back'
function sgArrange(how) {
  const q = strokeSelNow();
  if (!q) return false;
  if (q.l.locked) { toast('This drawing is locked'); return true; }
  if (ui.strokeOrder === 'drawing' || sgPath(q.l).length) sgOrderIn(q, how); else sgOrderAll(q, how);
  return true;
}
// among the drawing's own strokes (and its pen paths among themselves), a group as one thing
function sgOrderIn(q, how) {
  const l = q.l, P = sgPath(l);
  const move = (a, sel) => {
    const pos = a.map((_, i) => i).filter(i => sgIn(a[i], P)), units = new Map(), S = new Set(sel);
    for (const i of pos) { const k = sgParts(a[i])[P.length] || '#' + i; if (!units.has(k)) units.set(k, []); units.get(k).push(i); }
    const seq = [...units.values()], mine = u => S.has(u[0]);
    if (how === 'front') seq.sort((x, y) => mine(x) - mine(y));
    else if (how === 'back') seq.sort((x, y) => mine(y) - mine(x));
    else if (how === 'forward') { for (let i = seq.length - 2; i >= 0; i--) if (mine(seq[i]) && !mine(seq[i + 1])) [seq[i], seq[i + 1]] = [seq[i + 1], seq[i]]; }
    else for (let i = 1; i < seq.length; i++) if (mine(seq[i]) && !mine(seq[i - 1])) [seq[i], seq[i - 1]] = [seq[i - 1], seq[i]];
    return sgWrite(a, pos, seq.flat());
  };
  const S = move(l.strokes, q.s), Q = move(l.paths, q.p);
  if (S.same && Q.same) return;
  checkpoint();
  if (!S.same) S.out = sgStay(S.out, l.strokes);
  sgApply(l, S, Q, q);
}
// against the other layers: part of a drawing first becomes a drawing layer of its own, with the same look
function sgOrderAll(q, how) {
  const l = q.l;
  if (q.s.length === l.strokes.length && q.p.length === l.paths.length && !l.cells.size) {
    selectLayer(l.id);
    arrangeSel(how);
    return strokeSelect(l, q.s, q.p);
  }
  checkpoint();
  const { id, cells, strokes, paths, ...look } = l, S = new Set(q.s), Q = new Set(q.p), kept = sgStay(strokes, strokes);
  const nl = { ...JSON.parse(JSON.stringify(look, (k, v) => (k[0] === '_' ? undefined : v))), id: layerId('L'), name: (l.name + ' part').slice(0, 40), cells: new Set(), strokes: q.s.map(i => kept[i]), paths: q.p.map(i => paths[i]) };
  l.strokes = kept.filter((_, i) => !S.has(i)); l.paths = paths.filter((_, i) => !Q.has(i));
  const ls = font.design.layers, up = how === 'front' || how === 'forward';
  let at = ls.indexOf(l) + (up ? 1 : 0);
  if (up && !l.clip) while (ls[at] && ls[at].clip && ls[at].board === l.board && ls[at].group === l.group) at++;      // (above what is clipped to it)
  ls.splice(at, 0, nl);
  selectLayer(nl.id);
  if (how === 'front' || how === 'back') { const held = fxHold; fxHold = true; try { arrangeSel(how); } finally { fxHold = held; } }      // (one undo step: the one above)
  designCache.delete(l);
  strokeSelect(nl, nl.strokes.map((_, i) => i), nl.paths.map((_, i) => i));
  glyphChanged(); renderLayers(); scheduleSave();
  toast(`On its own layer: “${nl.name}”`);
}
// Illustrator's Next Object Above / Below
function sgStep(up) {
  const q = strokeSelNow();
  if (!q) return false;
  const l = q.l, P = sgPath(l), list = [], seen = new Set();
  for (const [k, a] of [['s', l.strokes], ['p', l.paths]]) a.forEach((x, i) => { if (!sgIn(x, P)) return; const key = sgParts(x)[P.length] || '#' + k + i; if (!seen.has(key)) { seen.add(key); list.push({ [k]: i }); } });
  const on = list.map(h => (h.s !== undefined ? q.s.includes(h.s) : q.p.includes(h.p))), i = up ? on.lastIndexOf(true) + 1 : on.indexOf(true) - 1;
  if (list[i]) { const u = sgUnit(l, list[i]); strokeSelect(l, u.s, u.p); }
  return true;
}
// Illustrator's Send to Current Layer: the drawing layer selected in Layers
function sgToCurrent() {
  const q = strokeSelNow(), to = designInk();
  if (!q || !to || to === q.l || to.locked || q.l.locked) return false;
  checkpoint();
  const c = sgFresh({ strokes: q.s.map(i => q.l.strokes[i]), paths: q.p.map(i => q.l.paths[i]) }), S = new Set(q.s), Q = new Set(q.p), was = sgStay(q.l.strokes, q.l.strokes);
  q.l.strokes = was.filter((_, i) => !S.has(i)); q.l.paths = q.l.paths.filter((_, i) => !Q.has(i));
  sgInsert(to, c.strokes, c.paths);
  designCache.delete(q.l); designCache.delete(to);
  glyphChanged(); renderLayers(); scheduleSave();
  return true;
}
// the arrow keys (Shift: 10), one undo step each
function sgNudge(dx, dy) {
  const q = strokeSelNow();
  if (!q || q.l.locked) return;
  checkpoint();
  const S = new Set(q.s), Q = new Set(q.p), l = q.l;
  l.strokes = l.strokes.map((st, i) => (S.has(i) ? { ...st, pts: st.pts.map((v, j) => v + (j % 2 ? dy : dx)) } : st));
  l.paths = l.paths.map((pt, i) => (Q.has(i) ? mapPath(pt, x => x + dx, y => y + dy) : pt));
  strokeSelect(l, q.s, q.p);
  designCache.delete(l); glyphChanged(); scheduleSave(); layersSoon();
}

/* ---------------- the box ---------------- */
// does the segment a-b reach the rectangle (Liang-Barsky)
function sgSegRect(ax, ay, bx, by, r) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dy = by - ay;
  for (const [p, q] of [[-dx, ax - r[0]], [dx, r[2] - ax], [-dy, ay - r[1]], [dy, r[3] - ay]]) {
    if (!p) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
}
// the strokes and paths of l that the rectangle touches (those that can be picked)
function sgTouched(l, r) {
  const ok = sgOk(l), s = [], p = [];
  (l.strokes || []).forEach((st, i) => {
    if (ok && !ok('s', i)) return;
    const q = st.pts || [], h = (st.w || 0) / 2, R = [r[0] - h, r[1] - h, r[2] + h, r[3] + h];
    if (q.length === 2 ? sgSegRect(q[0], q[1], q[0], q[1], R) : q.some((_, k) => k % 2 === 0 && k + 3 < q.length && sgSegRect(q[k], q[k + 1], q[k + 2], q[k + 3], R))) s.push(i);
  });
  (l.paths || []).forEach((pt, i) => {
    if (ok && !ok('p', i)) return;
    const q = strokePathPoly(pt), n = q.length;
    if (n < 2) return;
    if (q.some((a, k) => (k + 1 < n || pt.closed) && sgSegRect(a[0], a[1], q[(k + 1) % n][0], q[(k + 1) % n][1], r)) || ((pt.closed || pt.fill) && n > 2 && strokeInPoly(q, r[0], r[1]))) p.push(i);
  });
  return { s, p };
}
// what the box being dragged takes: { l, s, p }, strokes of one drawing, or null: layers (app-multisel.js)
function sgBandPick(d) {
  if (d.sgTo !== d.to) { d.sgTo = d.to; d.sgV = sgBandWork(d); }
  return d.sgV;
}
function sgBandWork(d) {
  const r = [Math.min(d.at[0], d.to[0]), Math.min(d.at[1], d.to[1]), Math.max(d.at[0], d.to[0]), Math.max(d.at[1], d.to[1])];
  let l = d.sgIn ? layerById(d.sgIn) : d.add && d.sgSel ? layerById(d.sgSel.id) : null, t = l && sgTouched(l, r);
  if (!l) {
    if (d.add && d.base.length) return null;
    for (const x of msBandHits(d)) {
      if (x.kind !== 'ink') return null;
      if (x.adjust) continue;
      const u = sgTouched(x, r);
      if (!u.s.length && !u.p.length && !x.cells.size) continue;
      if (l) return null;
      l = x; t = u;
    }
    if (!l || (!t.s.length && !t.p.length)) return null;
  }
  const u = sgWhole(l, t.s, t.p);
  if (d.add && d.sgSel && d.sgSel.id === l.id) {      // Shift: each on or off
    const flip = (a, b) => [...a.filter(i => !b.includes(i)), ...b.filter(i => !a.includes(i))].sort((x, y) => x - y);
    return { l, s: flip(d.sgSel.s, u.s), p: flip(d.sgSel.p, u.p) };
  }
  return { l, ...u };
}
// the pen lifts (app-strokes.js): true when the box was about strokes, else app-multisel.js has it
function sgBandEnd(e) {
  const d = drag, still = Math.hypot(e.clientX - d.s0[0], e.clientY - d.s0[1]) <= 3;
  if (still && !d.sgIn) return false;
  const v = still ? null : sgBandPick(d);
  if (!still && !v) return false;
  drag = null;
  if (typeof flushDeferred === 'function') flushDeferred();
  if (still) { if (!d.add) strokeSelClear(); draw(); return true; }
  if (designSel || msIds().length || font.design.active !== v.l.id) selectLayer(v.l.id);
  strokeSelect(v.l, v.s, v.p);
  return true;
}
{
  const md0 = msDown, msd0 = msDraw, menu0 = layerMenuItems, dm0 = designMenu, mode0 = syncMode;
  const selKept = () => { const q = strokeSelNow(); return q && { id: q.l.id, s: q.s, p: q.p }; };
  const band = (p, e, inId) => {
    drag = { k: 'band', at: [p.x, p.y], to: [p.x, p.y], s0: [e.clientX, e.clientY], add: e.shiftKey || e.ctrlKey || e.metaKey, base: [], sgIn: inId, sgSel: selKept() };
    draw();
    return true;
  };
  msDown = function (p, e) {
    if (!e || e.button !== 0 || tool !== 'move' || textEd) return md0.apply(this, arguments);
    const z = sgIsoNow();
    if (z) return !z.l.locked && strokeAt(z.l, p, sgOk(z.l)) ? strokeDown(z.l, p, e) : band(p, e, z.l.id);
    if (md0.apply(this, arguments)) {
      if (drag && drag.k === 'band') drag.sgSel = selKept();
      return true;
    }
    // empty space inside the current drawing's own bounds: the box, as everywhere else (a press close to a thin stroke takes it)
    const l = designInk();
    if (designSel || !l || !l.visible || l.locked || (!l.strokes.length && !l.paths.length) || pickStack(p).length) return false;
    if (strokeAt(l, p)) return strokeDown(l, p, e);
    const b = inkBounds(l);
    return !!b && p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3] ? band(p, e, l.id) : false;
  };
  msDraw = function () {
    const d = drag, v = designing() && d && d.k === 'band' ? sgBandPick(d) : null;
    if (!v) return msd0.apply(this, arguments);
    const X = x => Math.round(view.x + x * view.z) + 0.5, Y = y => Math.round(view.y + y * view.z) + 0.5;
    if (v.s.length || v.p.length) strokeSelDraw(v);
    const x = X(Math.min(d.at[0], d.to[0])), y = Y(Math.min(d.at[1], d.to[1])), w = X(Math.max(d.at[0], d.to[0])) - x, h = Y(Math.max(d.at[1], d.to[1])) - y;
    ctx.save();
    ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(13, 153, 255, 0.12)'; ctx.fillRect(x, y, w, h);
    ctx.setLineDash([4, 3]); ctx.strokeRect(x, y, w, h);
    ctx.restore();
  };
  // the Layer menu (and the command palette): the same commands, about the strokes selected
  layerMenuItems = function () { const r = menu0.apply(this, arguments), n = designing() && !msIds().length ? sgMenuItems() : []; return n.length ? [...n, ...r] : r; };
  // a right-click on a stroke selects it, as Illustrator's
  designMenu = function (e) {
    if (tool === 'move' && e && e.clientX !== undefined && !msIds().length) {
      const p = gpos(e), z = sgIsoNow(), top = z ? null : pickStack(p)[0], l = z ? z.l : top && isInk(top) && !top.locked ? top : null, hit = l && strokeAt(l, p, sgOk(l)), q = strokeSelNow();
      if (hit && !(q && q.l === l && (hit.s !== undefined ? q.s.includes(hit.s) : q.p.includes(hit.p)))) {
        if (designSel || font.design.active !== l.id) selectLayer(l.id);
        const u = sgUnit(l, hit); strokeSelect(l, u.s, u.p);
      }
    }
    return dm0.apply(this, arguments);
  };
  syncMode = function () { const r = mode0.apply(this, arguments); sgIsoBar(); return r; };
}

/* ---------------- isolation ---------------- */
let SG_ISO = null, sgVeil = null, sgHole = null;      // SG_ISO: { id: the layer, path: the group's, n: strokes and paths it had }
function sgIsoNow() {
  const z = SG_ISO;
  if (!z) return null;
  const l = designing() ? layerById(z.id) : null;
  if (!l || l.kind !== 'ink' || !l.visible || designSel || designInk() !== l || !(l.strokes.some(x => sgIn(x, z.path)) || l.paths.some(x => sgIn(x, z.path)))) { SG_ISO = null; sgHole = null; sgIsoBar(); return null; }
  return { l, path: z.path };
}
function sgIsolate(l, path) {
  SG_ISO = { id: l.id, path, n: [l.strokes.length, l.paths.length] };
  sgHole = null;
  sgIsoBar(); draw();
}
function sgIsoExit() { if (SG_ISO) { SG_ISO = null; sgHole = null; strokeSelClear(); sgIsoBar(); draw(); } }
function sgIsoBack() { const z = sgIsoNow(); if (!z) return; if (z.path.length < 2) return sgIsoExit(); strokeSelClear(); sgIsolate(z.l, z.path.slice(0, -1)); }
// the bar at the top of the canvas: back, the layer, its groups down to this one
const sgBarEl = document.createElement('div');
sgBarEl.className = 'iso-bar'; sgBarEl.hidden = true; sgBarEl.setAttribute('role', 'navigation'); sgBarEl.setAttribute('aria-label', 'Isolation mode');
document.body.append(sgBarEl);
function sgIsoBar() {
  const z = SG_ISO && designing() ? layerById(SG_ISO.id) : null;
  if (!z) { if (!sgBarEl.hidden) { sgBarEl.hidden = true; sgBarEl.dataset.k = ''; } return; }
  const r = cv.getBoundingClientRect(), ins = insets(), rule = ui.rulers ? 20 : 0;
  sgBarEl.style.left = Math.round(r.left + (ins.l + rule + r.width - ins.r) / 2) + 'px'; sgBarEl.style.top = Math.round(r.top + ins.t + rule + 8) + 'px';
  const path = SG_ISO.path, key = z.id + z.name + path.join('/');
  if (sgBarEl.dataset.k === key && !sgBarEl.hidden) return;
  sgBarEl.dataset.k = key; sgBarEl.hidden = false;
  const btn = (text, title, run, on) => { const b = document.createElement('button'); b.type = 'button'; b.title = title; b.textContent = text; b.onclick = run; if (on) b.className = 'on'; return b; };
  const back = btn('', 'Back one level', sgIsoBack), name = document.createElement('span');
  back.innerHTML = '<svg viewBox="0 0 16 16"><path d="M13 8H3.5M7.5 4 3.5 8l4 4"/></svg>';
  name.textContent = z.name;
  sgBarEl.replaceChildren(back, name, ...path.map((_, i) => btn('Group', i === path.length - 1 ? 'Current isolated group' : 'Containing group', () => { if (i < path.length - 1) { strokeSelClear(); sgIsolate(layerById(z.id), path.slice(0, i + 1)); } }, i === path.length - 1)));
}
addEventListener('dblclick', e => {
  if (e.target !== cv || !designing() || tool !== 'move' || textEd) return;
  const p = gpos(e), z = sgIsoNow(), top = z ? null : pickStack(p)[0] || null, l = z ? z.l : top ? (top.kind === 'ink' ? top : null) : designInk();
  if (!l || l.locked || !l.visible || (!z && !top && designSel)) return;
  const hit = strokeAt(l, p, sgOk(l));
  if (!hit) { if (z) { e.preventDefault(); e.stopPropagation(); sgIsoExit(); } return; }
  const P = sgPath(l), id = sgParts(hit.s !== undefined ? l.strokes[hit.s] : l.paths[hit.p])[P.length];
  if (!id) return;
  e.preventDefault(); e.stopPropagation();
  if (designSel || font.design.active !== l.id) selectLayer(l.id);
  sgIsolate(l, [...P, id]);
  const u = sgUnit(l, hit);
  strokeSelect(l, u.s, u.p);
}, true);
// drawn over the design (strokeSelOverlay): everything but the isolated group under a white veil
function sgOverlay() {
  const z = sgIsoNow();
  if (!z) return;
  sgIsoBar();
  const l = z.l, n = [l.strokes.length, l.paths.length];
  if (!drag && (SG_ISO.n[0] !== n[0] || SG_ISO.n[1] !== n[1])) {      // what was just drawn inside joins the group
    for (const [a, was] of [[l.strokes, SG_ISO.n[0]], [l.paths, SG_ISO.n[1]]]) for (let i = was; i < a.length; i++) if (!a[i].sg) a[i].sg = z.path.join('/');
    SG_ISO.n = n;
  }
  const moving = drag && drag.k === 'strokes' && drag.id === l.id, S = l.strokes.filter(x => sgIn(x, z.path)), P = l.paths.filter(x => sgIn(x, z.path)), seen = [...S, ...P];
  if (!sgHole || (!drag && (sgHole.seen.length !== seen.length || sgHole.seen.some((x, i) => x !== seen[i])))) {
    const g = { adv: l.adv, cells: new Set(), paths: P, strokes: S.map(st => ({ ...st, di: st.di === undefined ? l.strokes.indexOf(st) : st.di })) };
    sgHole = { seen, p: new Path2D(toD(buildContours(g, { quick: false }).filter(c => c.every(s => s.every((v, i) => i === 0 || Number.isFinite(v)))))) };
  }
  if (!sgVeil) sgVeil = document.createElement('canvas');
  if (sgVeil.width !== cv.width || sgVeil.height !== cv.height) { sgVeil.width = cv.width; sgVeil.height = cv.height; }
  const c = sgVeil.getContext('2d'), d = cv.width / cw;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'copy'; c.fillStyle = 'rgba(255, 255, 255, 0.62)'; c.fillRect(0, 0, sgVeil.width, sgVeil.height);
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
  c.setTransform(d * view.z, 0, 0, d * view.z, d * view.x, d * view.y); c.fill(sgHole.p);
  if (moving) { c.translate(drag.off[0], drag.off[1]); c.fill(sgHole.p); }      // (while it moves: let through where it was and where it is)
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(sgVeil, 0, 0); ctx.restore();
}

/* ---------------- menu rows and keys ---------------- */
function sgMenuItems() {
  const q = strokeSelNow();
  if (!q) return [];
  const z = sgIsoNow(), P = sgPath(q.l), to = designInk(), first = q.s.length ? q.l.strokes[q.s[0]] : q.l.paths[q.p[0]], g = sgParts(first)[P.length], n = q.s.length + q.p.length;
  const sub = items => Object.assign(() => { const [x, y] = cmdAt; setTimeout(() => openPop(items, x, y, false, 'strokeSub'), 0); }, { items });
  return [
    { label: n === 1 ? 'Group stroke' : `Group ${n} strokes`, kbd: 'Ctrl G', run: sgGroup },
    { label: 'Ungroup strokes', kbd: 'Ctrl Shift G', disabled: !sgGrouped(), run: () => sgUngroup() },
    { label: 'Ungroup all strokes', kbd: 'Alt Shift G', disabled: !sgGrouped(), run: () => sgUngroup(true) },
    g && { label: 'Isolate selected group', run: () => sgIsolate(q.l, [...P, g]) },
    z && { label: 'Exit isolation mode', kbd: 'Esc', run: sgIsoExit },
    { label: 'Arrange strokes', more: true, run: sub([
      { label: 'Bring to front', kbd: 'Ctrl Shift ]', run: () => sgArrange('front') },
      { label: 'Bring forward', kbd: 'Ctrl ]', run: () => sgArrange('forward') },
      { label: 'Send backward', kbd: 'Ctrl [', run: () => sgArrange('backward') },
      { label: 'Send to back', kbd: 'Ctrl Shift [', run: () => sgArrange('back') },
      'sep',
      { label: 'Among all layers', checked: ui.strokeOrder !== 'drawing', run: () => sgSetOrder('all') },
      { label: 'Within this drawing', checked: ui.strokeOrder === 'drawing', run: () => sgSetOrder('drawing') },
    ]) },
    to && to !== q.l && !to.locked && { label: `Send to “${to.name}”`, run: sgToCurrent },
    strokeClip && { label: 'Paste in front', kbd: 'Ctrl F', run: () => strokePaste('front') },
    strokeClip && { label: 'Paste in back', kbd: 'Ctrl B', run: () => strokePaste('back') },
    'sep',
  ].filter(Boolean);
}
// the keys of all this (app-strokes.js asks, with the Move tool on a drawing layer); true: taken
function sgKey(e, mod, k, take) {
  const sh = e.shiftKey, al = e.altKey, run = f => { take(); closePop(); f(); return true; };
  if (e.key === 'Escape' && pop.hidden && sgIsoNow()) return run(sgIsoExit);
  if (mod && !sh && !al && (k === 'f' || k === 'b') && strokeClip && clipOurs && !layerClip) return run(() => strokePaste(k === 'f' ? 'front' : 'back'));
  if (!strokeSelCount() || msIds().length) return false;
  if (mod && !al && k === 'g') return run(() => (sh ? sgUngroup() : sgGroup()));
  if (!mod && al && sh && e.code === 'KeyG') return run(() => sgUngroup(true));
  if (mod && (/^Bracket(Right|Left)$/.test(e.code) || /^[[\]{}]$/.test(e.key))) {
    const up = e.code ? e.code === 'BracketRight' : /[\]}]/.test(e.key);
    if (al && !sh) return run(() => sgStep(up));
    if (!al) return run(() => sgArrange(sh ? (up ? 'front' : 'back') : up ? 'forward' : 'backward'));
  }
  const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (a && pop.hidden && !mod && !al && !(e.target && e.target.closest && e.target.closest('#p-layers'))) return run(() => sgNudge(a[0] * (sh ? 10 : 1), a[1] * (sh ? 10 : 1)));
  return false;
}
