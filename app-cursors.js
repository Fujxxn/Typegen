/* Typegen app: the pointer's look over the canvas, one per tool. `cur(name)` names a cursor of CURSORS, `toolCursor` is the
   tool's own, `canvasCursor` the one for a place on the canvas with the keys held (handles, guides and steps come before the
   tool). Two kinds: a thing whose tip is the point that acts (pen, lasso, wand, bucket, eyedropper, arrows), and a fine cross
   with a small badge of the tool (marquees, line, eraser, artboard, shape…). Black with a white edge, so each reads on any
   colour. A new tool needs a row in CURSORS or, to share one, in TOOL_CURSOR.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
   Check: node _test/regress/ui.js cursors
*/
'use strict';

/* ---------------- the pictures ---------------- */
// name: [the point that acts (x, y in 24 x 24), what the system shows when the picture can't, the drawing]
const CURSORS = (() => {
  const cross = badge => [9, 9, 'crosshair', `<path d="M9 3v4.2M9 10.8V15M3 9h4.2M10.8 9H15"/>${badge}`];
  const arrow = fill => `<path fill="${fill}" d="M3 2v14.6l3.6-3.4 2.6 6 2.5-1.1-2.6-5.8H14z"/>`, knot = '<circle cx="6.3" cy="15" r="1.7" fill="#fff"/><path d="M5.9 16.7c.7 2-.6 3.8-2.9 4.3"/>';
  const pen = '<path fill="#fff" d="M2 2l10 2.8 3 6.2-4 4-6.2-3z"/><path d="M2 2l6 6"/><circle cx="8.9" cy="8.9" r="1.1" fill="#111"/><path fill="#111" d="M15.4 11.4l2.6 2.6-4 4-2.6-2.6z"/>';
  return {
    move: [3, 2, 'move', arrow('#111') + '<path d="M18 12.5v9M13.5 17h9M16.6 13.9l1.4-1.4 1.4 1.4M16.6 20.1l1.4 1.4 1.4-1.4M14.9 15.6L13.5 17l1.4 1.4M21.1 15.6l1.4 1.4-1.4 1.4"/>'],
    rotate: [12, 12, 'grab', '<path d="M4.5 16.5a8.2 8.2 0 0115 0"/><path d="M3.2 11.9l1.3 4.6 4.5-1.6M20.8 11.9l-1.3 4.6-4.5-1.6"/>'],
    dot: [12, 12, 'crosshair', '<path d="M12 8v8M8 12h8"/>'],
    target: [12, 12, 'crosshair', '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v6M12 15.5v6M2.5 12h6M15.5 12h6"/><circle cx="12" cy="12" r=".8" fill="#111"/>'],
    pen: [2, 2, 'crosshair', pen],
    penClose: [2, 2, 'crosshair', pen + '<circle cx="19.5" cy="6" r="2.6" fill="#fff"/>'],
    node: [3, 2, 'default', arrow('#fff')],
    nodeOn: [3, 2, 'default', arrow('#fff') + '<rect x="16" y="15" width="5.5" height="5.5" fill="#111"/>'],
    width: [12, 12, 'ns-resize', '<path fill="#fff" d="M3 12c3.5-3.6 14.5-3.6 18 0-3.5 3.6-14.5 3.6-18 0z"/><path d="M12 7V1.8M9.8 4L12 1.8 14.2 4M12 17v5.2M9.8 20l2.2 2.2 2.2-2.2"/>'],
    widthOff: [3, 2, 'default', arrow('#111') + '<path fill="#fff" d="M13 18.5c2-2.4 8-2.4 10 0-2 2.4-8 2.4-10 0z"/>'],
    lasso: [3, 21, 'crosshair', '<path d="M7.8 15.4c4 .8 8.7-.2 11.4-2.6 3-2.7 2.7-6.6-.7-8.5C14.8 2.2 8.6 3 5.4 6.2c-2.3 2.4-2.2 5.3.1 7.2"/>' + knot],
    plasso: [3, 21, 'crosshair', '<path d="M8 15h9.5L21.5 7 13 2.5 3.5 6.5l2.2 6.8"/>' + knot],
    mlasso: [3, 21, 'crosshair', '<path d="M5.7 13.3L3.5 6.5 13 2.5l8.5 4.5-1.6 3.4"/>' + knot + '<path stroke-width="2" d="M13 13v4.3a3.7 3.7 0 007.4 0V13"/><path stroke="#fff" stroke-width=".9" d="M11.7 14.8h2.6M19.1 14.8h2.6"/>'],
    wand: [3, 3, 'crosshair', '<path stroke-width="2.4" d="M8.5 8.5L20 20"/><path d="M3 3l2.3 2.3M8.5 1.8v2.7M1.8 8.5h2.7M12.2 4.6l-1.6 1.6M4.6 12.2l1.6-1.6"/>'],
    bucket: [3, 21, 'crosshair', '<path d="M13 3.5l-2.2-2.2"/><path fill="#fff" d="M13 3.5l8 8-6.4 6.4a1.8 1.8 0 01-2.6 0l-5.4-5.4a1.8 1.8 0 010-2.6z"/><path fill="#111" d="M6.3 11.5H21l-6.4 6.4a1.8 1.8 0 01-2.6 0z"/><path fill="#111" d="M6.3 10.2C3.4 12 2.2 15.5 3 21c1.5-2.6 2-5.2 4.3-8.2z"/>'],
    eyedropper: [2, 22, 'crosshair', '<path fill="#fff" d="M2 22l.9-3.7 8.3-8.3 2.8 2.8-8.3 8.3z"/><path fill="#111" d="M12.3 9.3l4.7-5.4a2.5 2.5 0 013.5-.2 2.5 2.5 0 01-.2 3.5l-5.4 4.7z"/><path stroke-width="2.2" d="M9.5 7.7l6.8 6.8"/>'],
    pencil: [3, 21, 'crosshair', '<path fill="#fff" d="M3 21l1.3-5L16 4.3 19.7 8 8 19.7z"/><path d="M13.4 6.9l3.7 3.7"/><path fill="#111" d="M3 21l.6-2.3 1.7 1.7z"/>'],
    text: [12, 12, 'text', '<path stroke-dasharray="1.8 1.6" d="M4 3.5h16v17H4z"/><path d="M12 8v8M9.8 7c1.3 0 2.2.4 2.2 1.2C12 7.4 12.9 7 14.2 7M9.8 17c1.3 0 2.2-.4 2.2-1.2 0 .8.9 1.2 2.2 1.2"/>'],
    crop: [12, 12, 'crosshair', '<path stroke-width="1.7" d="M7 2v15h15M2 7h15v15"/>'],
    line: cross('<path d="M15 21l6-6"/>'),
    eraser: cross('<path fill="#fff" d="M14.5 18.3l4.8-4.8 3 3-5.3 5.3h-1.5l-1-1.2z"/><path d="M16.3 16.5l3 3"/>'),
    rect: cross('<rect x="15" y="15" width="6" height="6" fill="#111"/>'),
    mrect: cross('<path stroke-dasharray="2 1.5" d="M14.5 15.5h8V22h-8z"/>'),
    moval: cross('<ellipse cx="18.3" cy="18.5" rx="4.2" ry="3.5" stroke-dasharray="2 1.5"/>'),
    mrow: cross('<path stroke-dasharray="2 1.5" d="M13.5 18.5h9"/><path d="M13.5 16.5v4M22.5 16.5v4"/>'),
    mcol: cross('<path stroke-dasharray="2 1.5" d="M18.5 13.5v9"/><path d="M16.5 13.5h4M16.5 22.5h4"/>'),
    osel: cross('<path d="M14.5 16.8v-2.3h2.3M20.2 14.5h2.3v2.3M14.5 20.2v2.3h2.3M20.2 22.5h2.3v-2.3"/><circle cx="18.5" cy="18.5" r="1.5" fill="#111"/>'),
    grad: cross('<path fill="#fff" d="M14.5 15.5h8v6h-8z"/><path fill="#111" d="M14.5 15.5h4v6h-4z"/>'),
    board: cross('<path d="M16 13.5v9M21 13.5v9M14 15.5h9M14 20.5h9"/>'),
    frame3d: cross('<path fill="#fff" d="M18.5 13.5l4 2.3v4.4l-4 2.3-4-2.3v-4.4z"/><path d="M14.5 15.8l4 2.3 4-2.3M18.5 18.1v4.4"/>'),
    shapes: cross('<rect x="14.5" y="14.5" width="8" height="8" rx="2.6" fill="#fff"/>'),
    stamp: cross('<path fill="#fff" d="M17.3 18.6c0-1.5-.9-1.8-.9-3a2.1 2.1 0 014.2 0c0 1.2-.9 1.5-.9 3H22v2h-7v-2z"/><path d="M15 22.5h7"/>'),
    heal: cross('<g transform="rotate(-45 18.5 18.5)"><rect x="13.5" y="16.2" width="10" height="4.6" rx="2.3" fill="#fff"/><path d="M16.8 16.2v4.6M20.2 16.2v4.6"/></g>'),
    spot: cross('<circle cx="18.5" cy="18.5" r="3.8" fill="#fff" stroke-dasharray="1.6 1.4"/><circle cx="18.5" cy="18.5" r="1" fill="#111"/>'),
    sbuild: cross('<path stroke-width="1.8" d="M18.5 14v9M14 18.5h9"/>'),
    sbuildDel: cross('<path stroke-width="1.8" d="M14 18.5h9"/>'),
    surface: cross('<path fill="#fff" d="M13.5 21.5l2.5-6h7l-2.5 6z"/>'),
  };
})();
const cur = name => `var(--cur-${name})`;
{
  // drawn twice: its white edge (every line wider by 2), then itself
  const edge = body => body.replace(/ stroke-width="([^"]*)"/g, (m, w) => ` stroke-width="${+w + 2}"`).replace(/ stroke(-dasharray)?="[^"]*"/g, '');
  const uri = body => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#fff" stroke-width="3.2">${edge(body)}</g><g stroke="#111" stroke-width="1.25">${body}</g></svg>`)}")`;
  const s = document.createElement('style');
  s.id = 'curVars';
  s.textContent = ':root{' + Object.entries(CURSORS).map(([n, [x, y, sys, body]]) => `--cur-${n}:${uri(body)} ${x} ${y},${sys}`).join(';') + '}';
  document.head.append(s);
}

/* ---------------- which one ---------------- */
// the tools that share a cursor (the rest have their own, by their name): a brush draws its size round the pointer, a small cross marks its middle
const TOOL_CURSOR = { brush: 'dot', shape: 'dot', sweep: 'dot', paint: 'dot', qsel: 'dot', sbrush: 'dot', fill: 'bucket' };
const toolCursor = (t = tool) => (t === 'hand' ? 'grab' : cur(TOOL_CURSOR[t] || (CURSORS[t] ? t : 'dot')));

// a step that owns the canvas (retouching, a transform, picking…): its cursor, or null
function stepCursor(p, e) {
  if (PCR) return cur('eyedropper');
  if (PSM) return 'default';
  if (PST) { const cs = pstCorners(), mids = cs.map((q, i) => [(q[0] + cs[(i + 1) % 4][0]) / 2, (q[1] + cs[(i + 1) % 4][1]) / 2]); return turnCursor([...cs, ...mids], p, inQuad(cs, p.x, p.y), Infinity); }
  if (MT) { const b = mtBox(), c = b && turnCursor(mtPts(b), p, p.x > b[0] && p.x < b[2] && p.y > b[1] && p.y < b[3], 34); if (c) return c; }
  if (RT) {
    if (RT.mode === 'crop') { const h = cropHit(RT, p.sx, p.sy); return h === 'move' ? cur('move') : h ? { n: 'ns', s: 'ns', e: 'ew', w: 'ew', nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw' }[h] + '-resize' : cur('crop'); }
    return !RT_PAINT_MODES.includes(RT.mode) ? null : cur(e.altKey && (RT.mode === 'stamp' || RT.mode === 'heal') ? 'target' : 'dot');
  }
  if (SEL) return cur('osel');
  if (ERASE) return cur('dot');
  if (SURF) return cur('surface');
  if (typeof LM_LINE !== 'undefined' && LM_LINE) return cur('line');
  return VG || vgHover >= 0 ? cur('rotate') : null;      // (a 3D layer's rotate rings: app-volgizmo.js)
}
// a box being transformed, p in units: on a handle (corners first, then sides), inside, or near enough outside to turn it
function turnCursor(pts, p, inside, far) {
  const ds = pts.map(q => Math.hypot(q[0] - p.x, q[1] - p.y) * view.z), i = ds.indexOf(Math.min(...ds));
  if (ds[i] < 9) {
    const dx = pts[i][0] - (pts[0][0] + pts[2][0]) / 2, dy = pts[i][1] - (pts[0][1] + pts[2][1]) / 2;
    return i < 4 ? (dx * dy > 0 ? 'nwse-resize' : 'nesw-resize') : Math.abs(dx) > Math.abs(dy) ? 'ew-resize' : 'ns-resize';
  }
  return inside ? cur('move') : ds[i] <= far ? cur('rotate') : null;
}
// design mode, the tool in hand at p: what differs from the tool's own
function designToolCursor(p, e) {
  if (tool === 'move') {
    const r = cv.getBoundingClientRect(), h = typeof lmScaleAt === 'function' && lmScaleAt({ button: 0, clientX: p.sx + r.left, clientY: p.sy + r.top });      // (a row of copies: app-layermods.js)
    if (h) return h.i % 2 ? 'nesw-resize' : 'nwse-resize';
    const c = designCursor(p);
    return c === 'move' ? cur('move') : c;
  }
  if (tool === 'text') return textTarget() && cornerAt(p, selMedia()) >= 0 ? designCursor(p) : textAt(p) ? 'text' : cur('text');
  if (tool === 'shapes') { const s = selMedia(); return s && s.kind === 'shape' && cornerAt(p, s) >= 0 ? designCursor(p) : cur('shapes'); }
  if (tool === 'bucket') return cur(e.altKey ? 'eyedropper' : 'bucket');
  if ((tool === 'stamp' || tool === 'heal') && e.altKey) return cur('target');
  if (['mrect', 'moval', 'mrow', 'mcol', 'lasso'].includes(tool) && pselUi.mode === 'new' && !e.shiftKey && !e.altKey && pselInside(p)) return cur('move');
  return null;
}
// the cursor at p (gpos) with the keys e holds; no drag going on
function canvasCursor(p, e) {
  if (zoomKey) return e.altKey ? 'zoom-out' : 'zoom-in';
  if (designing() && !spaceDown && lmGrainCanvasActive()) return 'crosshair';
  if (spaceDown || tool === 'hand') return 'grab';
  if (designing()) {
    const step = stepCursor(p, e);
    if (step) return step;
    if (shpHover(p)) return 'grab';      // the selected shape's handles (app-shapes.js)
    const c = guideCursor(p) || boardCursor(p);
    if (c) return c === 'crosshair' ? cur('board') : c;
    const d = designToolCursor(p, e);
    if (d) return d;
  } else if (!lettering() && !['shape', 'sweep', 'paint'].includes(tool)) {
    if (nearEdge(p)) return 'ew-resize';
    if (nearGuide(p)) return 'ns-resize';
  }
  switch (tool) {
    case 'move': return lettering() ? letteringCursor(p) : cur('move');
    case 'width': return cur(hitStroke(p) ? 'width' : 'widthOff');
    case 'pen': return cur(penPath && penPath.nodes.length >= 3 && Math.hypot(p.x - penPath.nodes[0].x, p.y - penPath.nodes[0].y) < 9 / view.z ? 'penClose' : 'pen');
    case 'node': return cur(hitHandle(p) || hitNode(p) ? 'nodeOn' : 'node');
    case 'brush': case 'line':
      if (typeof tzCursorOn === 'function' && tzCursorOn()) return 'none';      // (Tatreez: the cell cursor is drawn on its own canvas, app-tatreez.js)
      if (e.altKey && !(tool === 'brush' && wingBrush())) return 'ew-resize';      // (Alt + drag: the brush size)
  }
  return toolCursor();
}
// the cursor now, without a pointer move: the tool changed, a key went down or up, a drag ended
const CUR_KEYS = { altKey: false, shiftKey: false };
function syncCursor() { cv.style.cursor = hover && !drag && !LM && !in3d() && cv.matches(':hover') ? canvasCursor(hover, CUR_KEYS) : toolCursor(); }
for (const type of ['keydown', 'keyup']) addEventListener(type, e => {
  if (CUR_KEYS.altKey === e.altKey && CUR_KEYS.shiftKey === e.shiftKey) return;
  Object.assign(CUR_KEYS, { altKey: e.altKey, shiftKey: e.shiftKey });
  if (hover && !drag && !PSD && !LM && !ST && cv.matches(':hover')) syncCursor();
});
addEventListener('blur', () => Object.assign(CUR_KEYS, { altKey: false, shiftKey: false }));
