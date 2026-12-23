/* Typegen app: 3D frame plugin (F3D_PLUGINS, app-frame3d.js): modifiers on objects, as Blender's: Array, Mirror and
   Solidify (mods3d.js), kept per object as o.mods (Blender's setting names) and worked out live by gl3d.js, so drawing,
   picking, bounds and shadows follow them. Object menu and right-click > Add Modifier; the active object's stack in
   Properties (Modifiers): each card shows / hides, moves up / down, is removed or applied, and holds its settings.
   Convert to Mesh applies them (app-frame3d-ops.js). Shares one scope with the other app files. */

Object.assign(PI, {
  f3marray: '<rect x="1.5" y="5" width="4" height="6" rx=".8"/><rect x="6" y="5" width="4" height="6" rx=".8"/><rect x="10.5" y="5" width="4" height="6" rx=".8"/>',
  f3mmirror: '<path d="M8 1.5v13" stroke-dasharray="1.6 1.4"/><path d="M6 4 2 8l4 4zM10 4l4 4-4 4z"/>',
  f3msolid: '<path d="M2 6.5 8 3.5l6 3-6 3z"/><path d="M2 6.5v3l6 3 6-3v-3"/>',
  f3mup: '<path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7"/>', f3mdown: '<path d="M8 3.5v9M4.5 9 8 12.5 11.5 9"/>',
  f3mdel: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9"/>', f3mapply: '<path d="M3 8.5 6.5 12 13 4.5"/>',
  f3mcount: '<path d="M3 4.5h10M3 8h10M3 11.5h10"/>', f3mmerge: '<path d="M3 3.5c0 4 5 4 5 9M13 3.5c0 4-5 4-5 9"/>',
  f3mthick: '<path d="M2.5 5.5h11M2.5 10.5h11"/><path d="M8 3v10" stroke-dasharray="1.4 1.2"/>', f3moffset: '<path d="M2.5 8h11"/><circle cx="8" cy="8" r="2"/>',
  f3meven: '<path d="M3 12.5 8 3.5l5 9z"/><path d="M5.5 12.5 8 8l2.5 4.5"/>', f3mrim: '<rect x="2.5" y="4.5" width="11" height="7" rx="1"/><path d="M2.5 8h11"/>',
  f3mflip: '<path d="M4 6.5h8l-2.5-2.5M12 9.5H4l2.5 2.5"/>', f3mrel: '<rect x="2" y="5" width="5" height="6" rx=".8"/><path d="M9 8h5M12 6l2 2-2 2"/>',
  f3mconst: '<path d="M2.5 8h11M10.5 5.5l3 2.5-3 2.5M2.5 5v6"/>',
});
const F3M_ICON = { array: 'f3marray', mirror: 'f3mmirror', solidify: 'f3msolid' };
const F3M_CSS = `#lyProps .f3m-card{border-top:1px solid var(--border);padding-top:4px;margin-top:4px}#lyProps .f3m-card:first-child{border-top:0;margin-top:0;padding-top:0}
#lyProps .f3m-head{display:flex;align-items:center;gap:2px;height:24px}#lyProps .f3m-head>svg{width:14px;height:14px;flex:none;margin:0 4px 0 2px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round;color:var(--muted)}
#lyProps .f3m-head>span{flex:1;min-width:0;font-size:var(--fs-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lyProps .f3m-b{flex:none;width:22px;height:22px;padding:0;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--muted);cursor:pointer}#lyProps .f3m-b:hover{background:var(--panel-2);color:var(--text)}
#lyProps .f3m-b svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}#lyProps .f3m-card.off .f3m-head>span{color:var(--muted)}
body #lyProps .f3m-add.ly-tools>.ly-tog[data-label]::after{content:attr(data-label)!important;font-size:var(--fs-body);white-space:nowrap}`;

/* ---------------- adding, moving, removing, applying ---------------- */
function f3mTargets() { return F3D ? f3dSelObjs() : []; }
function f3mAdd(type, os = f3mTargets()) {
  if (!os.length) return f3dHint();
  checkpoint();
  for (const o of os) (o.mods = Array.isArray(o.mods) ? o.mods : []).push(TGMods3D.make(type));
  lyFolded.delete('f3d-mods');
  f3dChanged();
}
function f3mMenu(x, y) {
  if (!F3D) return;
  const r = F3D.el.getBoundingClientRect();
  if (x == null) { x = r.left + F3D.last[0]; y = r.top + F3D.last[1]; }
  openPop(TGMods3D.TYPES.map(t => ({ label: TGMods3D.NAMES[t], run: () => f3mAdd(t) })), x, y);
}
function f3mEdit(id, fn) {
  const L = f3dLayer(), o = L && L.scene.objects.find(x => x.id === id);
  if (!o || !o.mods) return;
  checkpoint(); fn(o); if (!o.mods.length) delete o.mods;
  f3dChanged();
}
const f3mMove = (id, i, d) => f3mEdit(id, o => { const j = i + d; if (j < 0 || j >= o.mods.length) return; [o.mods[i], o.mods[j]] = [o.mods[j], o.mods[i]]; });
const f3mRemove = (id, i) => f3mEdit(id, o => { o.mods.splice(i, 1); });
// Apply (Blender's): the modifiers up to and including this one become the shape; the ones after stay
function f3mApply(id, i) {
  f3mEdit(id, o => {
    if (i !== 0) { f3dHint('Apply the modifiers above it first: a modifier is applied from the top of the stack'); return; }
    const e = TGMods3D.evaluate(TGGL3D.baseGeometry(o), [o.mods[0]], { weld: o.type !== 'mesh' }), r5 = a => Array.from(a, v => +v.toFixed(5));
    o.type = 'mesh'; o.mesh = { pos: r5(e.pos), idx: Array.from(e.idx), ...(e.uv ? { uv: r5(e.uv) } : {}) };
    delete o.src;
    o.mods = o.mods.slice(1);
  });
}

/* ---------------- Properties: the active object's stack ---------------- */
function f3mCss() { if (!document.getElementById('f3mCss')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'f3mCss', textContent: F3M_CSS })); }
function f3mSection(l, K) {
  if (!F3D || F3D.id !== l.id) return [];
  const a = typeof f3pActive === 'function' ? f3pActive() : null;
  if (!a) return [];
  f3mCss();
  const n = (a.mods || []).length;
  return [K.sec('f3d-mods', n ? `Modifiers (${n})` : 'Modifiers', 'f3msolid', () => f3mRows(K, a.id))];
}
function f3mRows(K, id) {
  const { L, mk } = K, O = () => L().scene.objects.find(o => o.id === id) || {}, mods = O().mods || [];
  const add = K.strip(...TGMods3D.TYPES.map(t => { const b = K.act(F3M_ICON[t], 'Add ' + TGMods3D.NAMES[t] + ' modifier', () => f3mAdd(t, [O()])); b.dataset.label = '+ ' + TGMods3D.NAMES[t]; b.replaceChildren(); return b; }));
  add.classList.add('f3m-add');      // (by name: three small symbols alone said nothing)
  return [...withModifierFields(() => mods.map((m, i) => f3mCard(K, id, i, m)), () => mods.some(m => holdTo(m, TGMods3D.clean(JSON.parse(JSON.stringify(m)))))), add];
}
function f3mCard(K, id, i, m0) {
  const { L, mk, slider, free, pair, three, tog } = K;
  const M = () => ((L().scene.objects.find(o => o.id === id) || {}).mods || [])[i] || {}, s = () => ({ ...TGMods3D.make(M().type), ...M() });
  const set = (k, v) => { M()[k] = v; }, setAt = (k, j, v) => { const a = s()[k].slice(); a[j] = v; M()[k] = a; };
  const done = () => f3dTag(), f2 = v => (+v).toFixed(2), f3 = v => (+v).toFixed(3), shown = m0.show !== false;
  const b = (icon, title, run) => { const e = mk('button', { type: 'button', className: 'f3m-b', title, innerHTML: `<svg viewBox="0 0 16 16">${PI[icon]}</svg>` }); e.setAttribute('aria-label', title); e.onclick = run; return e; };
  const head = mk('div', { className: 'f3m-head', innerHTML: `<svg viewBox="0 0 16 16">${PI[F3M_ICON[m0.type]]}</svg>` }, ...[mk('span', { textContent: TGMods3D.NAMES[m0.type] }),
    b(shown ? 'f3deye' : 'f3deyeoff', shown ? 'Shown: click to hide' : 'Hidden: click to show', () => f3mEdit(id, o => { const m = o.mods[i]; if (m.show === false) delete m.show; else m.show = false; })),
    i > 0 ? b('f3mup', 'Move up', () => f3mMove(id, i, -1)) : null, i < (((L().scene.objects.find(o => o.id === id) || {}).mods || []).length - 1) ? b('f3mdown', 'Move down', () => f3mMove(id, i, 1)) : null,
    i === 0 ? b('f3mapply', 'Apply: make it part of the shape', () => f3mApply(id, i)) : null, b('f3mdel', 'Remove', () => f3mRemove(id, i))].filter(Boolean));
  const ax = ['f3dx', 'f3dy', 'f3dz'], XYZ = 'XYZ', rows = [];
  if (m0.type === 'array') {
    const c = s();
    rows.push(pair(slider('f3mcount', 'Count', 1, 50, 1, () => s().count, v => set('count', Math.round(v)), v => String(Math.round(v)), done), null));
    rows.push(K.strip(tog('f3mrel', 'Relative offset: steps in sizes of the shape', () => s().use_relative_offset, v => set('use_relative_offset', v), () => renderProps()),
      tog('f3mconst', 'Constant offset: steps in metres', () => s().use_constant_offset, v => set('use_constant_offset', v), () => renderProps()),
      tog('f3mmerge', 'Merge: weld the points where copies touch', () => s().use_merge_vertices, v => set('use_merge_vertices', v), () => renderProps())));
    if (c.use_relative_offset) rows.push(K.cap('Relative offset'), three(...[0, 1, 2].map(k => free(ax[k], 'Relative offset ' + XYZ[k] + ' (sizes of the shape)', 0.01, () => s().relative_offset_displace[k], v => setAt('relative_offset_displace', k, v), f2, done))));
    if (c.use_constant_offset) rows.push(K.cap('Constant offset'), three(...[0, 1, 2].map(k => free(ax[k], 'Constant offset ' + XYZ[k] + ' (metres)', 0.01, () => s().constant_offset_displace[k], v => setAt('constant_offset_displace', k, v), f2, done))));
    if (c.use_merge_vertices) rows.push(pair(slider('f3mmerge', 'Merge distance (metres)', 0, 1, 0.001, () => s().merge_threshold, v => set('merge_threshold', v), f3, done), null));
  } else if (m0.type === 'mirror') {
    rows.push(K.strip(...[0, 1, 2].map(k => tog(ax[k], 'Mirror across ' + XYZ[k], () => s().use_axis[k], v => setAt('use_axis', k, v), done)),
      tog('f3mmerge', 'Merge: weld points on the mirror', () => s().use_mirror_merge, v => set('use_mirror_merge', v), () => renderProps())));
    if (s().use_mirror_merge) rows.push(pair(slider('f3mmerge', 'Merge distance (metres)', 0, 0.1, 0.0005, () => s().merge_threshold, v => set('merge_threshold', v), v => (+v).toFixed(4), done), null));
  } else if (m0.type === 'solidify') {
    rows.push(pair(free('f3mthick', 'Thickness (metres)', 0.005, () => s().thickness, v => set('thickness', v), f3, done),
      slider('f3moffset', 'Offset: -1 inward, 0 centred, 1 outward', -1, 1, 0.05, () => s().offset, v => set('offset', v), f2, done)));
    rows.push(K.strip(tog('f3meven', 'Even thickness: keep the walls as thick at corners', () => s().use_even_offset, v => set('use_even_offset', v), done),
      tog('f3mrim', 'Fill rim: close the open edges', () => s().use_rim, v => set('use_rim', v), done),
      tog('f3mflip', 'Flip normals', () => s().use_flip_normals, v => set('use_flip_normals', v), done)));
  }
  const card = mk('div', { className: 'f3m-card' + (shown ? '' : ' off') }, head, ...(shown ? rows : []));
  return card;
}

F3D_PLUGINS.push({
  clean(raw, out) {
    const byId = new Map((Array.isArray(raw.objects) ? raw.objects : []).filter(o => o && Array.isArray(o.mods)).map(o => [o.id, o]));
    for (const o of out.objects) {
      const r = byId.get(o.id);
      if (!r) continue;
      const mods = r.mods.slice(0, 32).map(TGMods3D.clean).filter(Boolean);
      if (mods.length) o.mods = mods;
    }
  },
  menu() { return [{ label: 'Add Modifier', more: true, disabled: !f3mTargets().length, run: () => f3mMenu() }]; },
  props(l, K) { return f3mSection(l, K); },
});
