// Typegen accessibility: reaching the interface from the keyboard.
// Loaded before the app and the node editor, so their key handlers can ask kbdNav(e) first.
//
// The canvas owns the keyboard while nothing in the interface has focus: Tab is the Switcher, Space pans, arrows nudge.
// A click with the mouse never leaves focus on a button (app-ui.js), so none of that changes for a mouse user.
// From the keyboard:
//   F6 / Shift F6     step through the parts of the interface: menu bar, options bar, tools, each open window, canvas
//   Tab / Shift Tab   move between controls once focus is in the interface (the app leaves these keys alone there)
//   arrows            step between the buttons of one toolbar, tab row or set of choices, or the glyphs (Up and Down: a row)
//   Enter / Space     press the control
//   Esc               back to the canvas
(function () {
  const FOCUSABLE = 'button:not(:disabled), input:not(:disabled):not([type=hidden]):not([type=file]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  const shown = el => !el.closest('[hidden]') && el.getClientRects().length > 0;
  const focusables = box => [...box.querySelectorAll(FOCUSABLE)].filter(shown);
  const NAV_KEYS = new Set(['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
  // (an open 3D frame, .f3d-edit, is focusable but is part of the canvas: Space there is still the design's hand)
  const inControl = t => { const c = t && t !== document.body && t.closest && t.closest('button, a, summary, [tabindex], [role="menu"]'); return !!c && !c.classList.contains('f3d-edit'); };

  // true: this key belongs to the control that has focus (moving between controls, pressing one), not to the canvas
  window.kbdNav = e => NAV_KEYS.has(e.key) && inControl(e.target);

  // which was used last, the keyboard or the pointer: a menu opened from the keyboard takes focus, one opened by a click does not
  let byKeys = false;
  window.kbdMode = () => byKeys;
  addEventListener('keydown', e => { if (!['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) byKeys = true; }, true);
  addEventListener('pointerdown', () => { byKeys = false; }, true);

  /* ----- said aloud: a line for screen readers that is not on screen ----- */
  const live = document.createElement('div');
  live.id = 'a11yLive'; live.className = 'sr-only'; live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
  document.body.append(live);
  let sayTimer = 0;
  window.announce = text => { live.textContent = ''; clearTimeout(sayTimer); sayTimer = setTimeout(() => { live.textContent = text; }, 40); };

  /* ----- F6: the parts of the interface, in reading order ----- */
  const partName = el => el.getAttribute('aria-label') || (el.querySelector('.p-title') || {}).title || el.id;
  function parts() {
    const fixed = ['#menuBar', '#optBar', '#toolbar'].map(s => document.querySelector(s)).filter(Boolean);
    const wins = [...document.querySelectorAll('.panel[id^="p-"]')].filter(shown)
      .sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.left - q.left || p.top - q.top; });
    // (a modifier's window, the Modifier console, the 3D Render panel: opened over the others, stepped to after them)
    const over = [...document.querySelectorAll('.stk-pop, #csStudio, .con')].filter(shown);
    return [...fixed, ...wins, ...over].filter(el => shown(el) && focusables(el).length);
  }
  function toCanvas() {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    window.announce('Canvas');
  }
  function stepPart(dir) {
    const list = parts(), at = list.findIndex(el => el.contains(document.activeElement));
    const next = at < 0 ? (dir > 0 ? 0 : list.length - 1) : at + dir;
    if (next < 0 || next >= list.length) return toCanvas();
    const el = list[next], first = focusables(el).find(b => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true') || focusables(el)[0];
    first.focus();
    window.announce(partName(el));
  }

  /* ----- arrows inside one group of buttons ----- */
  const GROUPS = '[role="toolbar"], [role="tablist"], [role="radiogroup"], [role="group"], .seg, .pf-seg, .el-grid, .p-tabs, .ly-tools, .ly-foot, .col-grid, #glyphList, #bbKinds';
  // Up and Down in rows of several (Glyphs, Material): the one above or below. -1: none there; null: one row or one column, where they step along
  function rowStep(list, i, dir) {
    const at = list.map(b => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; }), a = at[i], half = a.h / 2;
    if (at.every(q => Math.abs(q.y - a.y) < half) || at.every(q => Math.abs(q.x - a.x) < half)) return null;
    let best = -1;
    at.forEach((q, n) => { const d = (q.y - a.y) * dir; if (d < half) return; const b = at[best]; if (!b || d < (b.y - a.y) * dir - half || (d < (b.y - a.y) * dir + half && Math.abs(q.x - a.x) < Math.abs(b.x - a.x) - 1)) best = n; });
    return best;
  }
  function stepInGroup(e) {
    const t = e.target;
    if (!t.matches || !t.matches('button, [role="button"], [role="tab"]')) return false;
    if (t.dataset.menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return false;      // (a menu title: Down opens its menu, app-ui.js)
    const box = t.closest(GROUPS);
    if (!box) return false;
    const list = focusables(box).filter(b => b.matches('button, [role="button"], [role="tab"]')), i = list.indexOf(t);
    if (i < 0 || list.length < 2) return false;
    const k = e.key, row = k === 'ArrowUp' || k === 'ArrowDown' ? rowStep(list, i, k === 'ArrowUp' ? -1 : 1) : null;
    if (row !== null) { list[row]?.focus(); return true; }
    const n = k === 'Home' ? 0 : k === 'End' ? list.length - 1 : (i + (k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1) + list.length) % list.length;
    list[n].focus();
    return true;
  }

  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;        // (a dialog keeps the browser's own Tab order)
    if (e.key === 'F6' && !(e.shiftKey && document.activeElement === document.body && typeof pselNow === 'function' && pselNow()) && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); return stepPart(e.shiftKey ? -1 : 1); }
    const t = e.target;
    if (!inControl(t) || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && !t.closest('[role="menu"], .stk-pop') && !t.matches('input, select, textarea')) return toCanvas();      // (the app's own Esc still runs: it closes what is open)
    if (e.altKey && e.key === 'ArrowDown' && t.getAttribute('aria-haspopup')) {      // Alt + Down: the button's menu (the same as a right-click on it)
      e.preventDefault(); e.stopImmediatePropagation();
      const r = t.getBoundingClientRect();
      t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.right, clientY: r.top }));
      return;
    }
    if (e.altKey || t.closest('[role="menu"]')) return;
    if (/^(Arrow|Home|End)/.test(e.key) && stepInGroup(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ----- a control pressed from the keyboard keeps focus, even when its row is drawn again ----- */
  // Most panels rebuild their rows after a change, which would drop focus back to the page. The pressed control is found
  // again in the new rows: the same place in the same part, by its name when that is still there.
  const nameKey = el => el.dataset.id || el.dataset.tool || el.dataset.slot || el.dataset.tabId || el.getAttribute('aria-label') || el.title || el.textContent.trim();
  addEventListener('click', e => {
    if (e.detail || !byKeys) return;                         // (a real click: app-ui.js hands focus back to the canvas)
    const el = document.activeElement;
    if (!el || el === document.body || el.closest('dialog, [role="menu"]')) return;
    let box = el.parentElement;
    while (box && !box.id) box = box.parentElement;
    if (!box) return;
    const i = focusables(box).indexOf(el), key = nameKey(el), boxId = box.id;
    const back = () => {
      if (document.activeElement !== document.body && document.activeElement && document.activeElement.isConnected) return;
      if (el.dataset.tabId) return document.querySelector(`#p-${el.dataset.tabId} .p-tab.on`)?.focus();      // (a window's tab: on the window it brought to the front. Focus was lost, and the next keys went to the drawing)
      const now = document.getElementById(boxId);
      if (!now || !shown(now)) return;
      const list = focusables(now), same = list.filter(x => nameKey(x) === key);
      const to = same.length === 1 ? same[0] : list[Math.min(i, list.length - 1)];
      if (to) to.focus();
    };
    requestAnimationFrame(back);
    setTimeout(back, 220);                                   // (some panels draw again a little later)
  }, true);

  /* ---------------- names and states ---------------- */
  // What a screen reader is told about each control, kept in step with what the app draws. The app marks a control that
  // is switched on with the class "on" and names an icon button with its tooltip; this turns both into what assistive
  // technology reads (aria-pressed / aria-selected / aria-checked, aria-label), for every control the app makes, now or later.
  const shortTitle = t => t.split(/ — | \(|: /)[0].trim();
  function nameIt(el) {
    if (!el.title || el.hasAttribute('aria-labelledby')) return;
    const auto = el.dataset.a11yName === '1';
    if (el.hasAttribute('aria-label') && !auto) return;      // (named by the app itself)
    if (el.matches('button, [role="button"], [role="tab"]')) { const words = el.textContent.trim(); if (words.length > 2 && !auto) return; }      // (a word on the button is its name; "+", "?" or an arrow is not)
    else if (el.labels && el.labels.length) return;
    const name = shortTitle(el.title);
    if (name && el.getAttribute('aria-label') !== name) { el.setAttribute('aria-label', name); el.dataset.a11yName = '1'; }
  }
  const stateAttr = el => { const r = el.getAttribute('role'); return r === 'tab' || r === 'option' ? 'aria-selected' : r === 'radio' || r === 'switch' || r === 'menuitemcheckbox' || r === 'menuitemradio' ? 'aria-checked' : 'aria-pressed'; };
  function stateIt(el, known) {
    if (!el.matches('button, [role="button"], [role="tab"], [role="radio"]') || el.hasAttribute('aria-expanded') || el.hasAttribute('aria-haspopup') && !el.dataset.slot) return;
    const on = el.classList.contains('on'), a = stateAttr(el);
    if (!on && !known && !el.hasAttribute(a)) return;        // (never seen switched on: not known to be a switch)
    const v = on ? 'true' : 'false';
    if (el.getAttribute(a) !== v) el.setAttribute(a, v);
  }
  // in a set of choices, the buttons beside the switched-on one say "off" (elsewhere a neighbour may be a plain button, like Undo)
  const CHOICES = '.seg, .pf-seg, .el-grid, .p-tabs, .ly-tabs, #modeSeg, #bbKinds, [role="radiogroup"], [role="tablist"]';
  const withSiblings = el => {
    stateIt(el, true);
    const box = el.parentElement;
    if (!box) return;
    const all = box.matches(CHOICES);
    for (const s of box.children) if (s !== el && s.tagName === el.tagName && (all || s.dataset.tool || s.dataset.slot)) stateIt(s, true);
  };
  const CONTROLS = 'button, input, select, textarea, [role="button"], [role="tab"], [tabindex]';
  function scan(root) {
    if (root.nodeType !== 1) return;
    if (root.matches(CONTROLS)) { nameIt(root); if (root.classList.contains('on')) withSiblings(root); }
    for (const el of root.querySelectorAll(CONTROLS)) { nameIt(el); if (el.classList.contains('on')) withSiblings(el); }
  }
  scan(document.body);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') { for (const n of m.addedNodes) scan(n); continue; }
      const el = m.target;
      if (!el.matches || !el.matches(CONTROLS)) continue;
      if (m.attributeName === 'title') nameIt(el);
      else if (el.classList.contains('on') !== /(^|\s)on(\s|$)/.test(m.oldValue || '')) { if (el.classList.contains('on')) withSiblings(el); else stateIt(el, true); }
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'title'], attributeOldValue: true });
})();

/* ---------------- tooltips ---------------- */
// The app draws its own tooltip from each control's title. The system's tooltip is placed by Windows' display scaling,
// which the desktop program overrides (desktop/settings.json), so there it landed well away from the pointer.
// While the pointer is over a control its title (and its ancestors' titles: the system would show those next) is held
// aside, which keeps the system tooltip away, and is put back when the pointer leaves, so code that reads .title is not
// disturbed. The tip appears after a rest of 0.55 s (at once just after another one), under the control or above it
// when there is no room, and any press, key or scroll takes it away. It is a popover, so it also shows over a dialog.
(function () {
  let tip = null, held = [], wait = 0, seen = -1e9, anchor = null, pressed = null;
  const hide = () => { clearTimeout(wait); if (tip && !tip.hidden) { tip.hidden = true; if (tip.hidePopover) try { tip.hidePopover(); } catch (e) { /* not open */ } seen = performance.now(); } };
  const restore = keep => { held = held.filter(([el, text]) => { if (keep.includes(el)) return true; if (el.isConnected && !el.hasAttribute('title')) el.setAttribute('title', text); return false; }); };
  function show() {
    const a = anchor, rec = held.find(h => h[0] === a);
    if (!a || !rec || !a.isConnected || !a.matches(':hover')) return;
    if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); if (tip.showPopover) tip.setAttribute('popover', 'manual'); document.body.append(tip); }
    tip.textContent = rec[1]; tip.hidden = false;
    if (tip.showPopover) { try { tip.hidePopover(); } catch (e) { /* not open */ } tip.showPopover(); }      // (opened again: on top of a dialog opened since)
    const r = a.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const below = r.bottom + 6 + h <= innerHeight - 4;
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (below ? r.bottom + 6 : Math.max(4, r.top - 6 - h)) + 'px';
  }
  function over(e) {
    if (e.pointerType === 'touch') return;
    const chain = [];
    for (let el = e.target instanceof Element ? e.target : null; el && el !== document.body; el = el.parentElement) {
      if (el.hasAttribute('title')) { const text = el.getAttribute('title'); el.removeAttribute('title'); const was = held.find(h => h[0] === el); if (was) was[1] = text; else held.push([el, text]); }
      if (held.some(h => h[0] === el)) chain.push(el);
    }
    restore(chain);
    const next = chain.find(el => held.find(h => h[0] === el)[1]) || null;      // (the innermost one with words)
    if (next === anchor) return;
    anchor = next; hide();
    // (what was pressed is often drawn again under the resting pointer: its tooltip came back over what the press opened)
    if (pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) < 6) return;
    pressed = null;
    if (anchor && !e.buttons) wait = setTimeout(show, performance.now() - seen < 400 ? 60 : 550);
  }
  document.addEventListener('pointerover', over, true);
  document.addEventListener('pointermove', e => { if (e.target instanceof Element && e.target.closest('[title]')) over(e); }, true);      // (a title set again while the pointer is on it)
  document.documentElement.addEventListener('pointerleave', () => { restore([]); anchor = null; hide(); });
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'scroll']) addEventListener(ev, hide, true);
  addEventListener('pointerdown', e => { if (e.isTrusted) pressed = [e.clientX, e.clientY]; }, true);
  addEventListener('blur', () => { restore([]); anchor = null; hide(); });
})();
