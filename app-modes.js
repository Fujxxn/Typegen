/* ---------------- the mode registry ---------------- */
// Each mode (font.mode: 'design', 'font', 'lettering', '3d') says in one place what it shows and handles, as named
// hooks, instead of `if (designing()) … else if (lettering()) … else <font>` checks spread over the app files, where a
// new mode silently ran font mode's code. defineMode(id, hooks) adds hooks from any file (each concern's file keeps the
// hooks of the modes it serves; app-mode3d.js holds all of the 3D mode's), and modeHook(name, …) calls the current
// mode's. A hook in MODE_HOOKS is either required (missing: modesCheck() at boot names it, and calling it throws) or has
// a fallback. A new mode: defineMode('<id>', { …every required hook… }), then `node _test/regress/ui.js modes`.
// Feature gates (`designing()` meaning "this design-only feature exists") stay as they are: they are off in a new mode.
// Loaded just before app.js (it needs nothing at load), so every app file can call defineMode.
// Spec: docs/superpowers/specs/2026-11-24-mode-registry-design.md
const MODES = {};
// font mode by name: for a font-only feature, never `!designing() && !lettering()` (that is true in any other mode too)
const inFont = () => font.mode === 'font';
const MODE_HOOKS = {
  // windows (app-dock.js)
  windows: { required: true, about: '(id) → whether the window is offered in the mode' },
  preset: { required: true, about: '() → the name of its window layout in LAYOUT_PRESETS' },
  // status bar (app-status.js)
  status: { required: true, about: '() → { sel, count, countTip, pos, posTip } for the status bar' },
  // what is drawn on, and its changes (app.js)
  ink: { required: true, about: '() → what the tools draw on: G() (a glyph, the active letter, the design\'s ink layer)' },
  changed: { required: true, about: '(what, cp) → redraw after a change: what = \'glyph\' | \'redraw\' (nothing saved) | \'font\'' },
  // drawing and the view (app-canvas.js, app-finish.js)
  draw: { required: true, about: '() → paint the canvas (draw() calls it after its shared preamble)' },
  fit: { required: true, about: '() → fit the view to the work (Zoom to fit, window resize)' },
  inkBox: { required: true, about: '() → the ink in canvas units [x0, y0, x1, y1], or null (Zoom to drawing)' },
  zoomRange: { fallback: () => [ZOOM_MIN, ZOOM_MAX], about: '() → [min, max] zoom' },
  // export, print, copy picture (app-lettering.js, app-essentials.js; the Export button in app-ui.js)
  picture: { required: true, about: '(scale) → Promise of the PNG blob Print, Copy picture, JPEG / WebP use' },
  quickExport: { required: true, about: '() → Ctrl E' },
  exportButton: { required: true, about: '() → { label, title, run? }: the top bar Export button (run: no menu)' },
  exportItems: { required: true, about: '() → the Export button\'s menu rows' },
  fileExports: { required: true, about: '() → the File menu\'s export rows' },
  svg: { required: true, about: '() → Export SVG (app-svg.js exportSVG)' },
  // tools (app-ui.js setTool, app-commands.js)
  toolOk: { required: true, about: '(t) → whether the mode has tool t (setTool picks the Brush otherwise)' },
  pieTools: { required: true, about: '() → the tools on the tool pie (hold `)' },
  paletteTools: { required: true, about: '() → the tools the command palette offers' },
  // keys (app-ui.js, app-commands.js, app-hud.js)
  ownsPlainKeys: { fallback: () => false, about: '() → true: the mode\'s own view takes keys without Ctrl (no app shortcuts, tool pie, Switcher)' },
  keys: { fallback: () => false, about: '(e, k) → true when the mode handled the key (first look, after text fields and focused controls)' },
  // menus (app-ui.js)
  menus: { fallback: (name, items) => items, about: '(name, items) → the menu bar menu `name` as the mode shows it' },
  canvasMenu: { required: true, about: '(e) → the right-click menu on the canvas' },
};
function defineMode(id, hooks) {
  const m = MODES[id] || (MODES[id] = { id });
  for (const k of Object.keys(hooks)) {
    if (!MODE_HOOKS[k]) throw new Error(`defineMode('${id}'): unknown hook "${k}" (add it to MODE_HOOKS, app-modes.js)`);
    m[k] = hooks[k];
  }
  return m;
}
function modeOf(id = font.mode) {
  const m = MODES[id];
  if (!m) throw new Error(`No mode "${id}" in MODES (app-modes.js)`);
  return m;
}
function modeHook(name, ...args) {
  const spec = MODE_HOOKS[name];
  if (!spec) throw new Error(`modeHook: unknown hook "${name}"`);
  return modeHookIn(font.mode, name, ...args);
}
function modeHookIn(id, name, ...args) {
  const m = modeOf(id), spec = MODE_HOOKS[name];
  const h = m[name] || (spec.required ? null : spec.fallback);
  if (!h) throw new Error(`Mode "${id}" has no "${name}" hook (${spec.about}; app-modes.js)`);
  return h(...args);
}
// every mode has every required hook: run at boot, so a half-made mode is caught before anything falls through
function modesMissing() {
  const out = [];
  for (const id of Object.keys(MODES)) for (const [k, spec] of Object.entries(MODE_HOOKS)) if (spec.required && typeof MODES[id][k] !== 'function') out.push(id + '.' + k);
  return out;
}
function modesCheck() {
  const miss = modesMissing();
  if (miss.length) { console.error('Typegen modes miss hooks:', miss.join(', ')); throw new Error('Modes miss hooks: ' + miss.join(', ')); }
}
