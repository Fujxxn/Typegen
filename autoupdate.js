/* Typegen auto update (the page side; autoupdate.py is the watcher).
   Every two seconds version.js is loaded again. When the build number in it changes, the app saves your work and
   reloads itself as soon as it is safe: not while the pen or mouse is down, not while you are typing in a field,
   not while a dialog is open. After the reload you are back on the same glyph, view and brush. */
(function () {
  'use strict';
  const KEY = 'typegen.autoupdate.state';
  let base = window.TYPEGEN_BUILD || null, pending = false, down = 0;

  addEventListener('pointerdown', () => { down++; }, true);
  addEventListener('pointerup', () => { down = Math.max(0, down - 1); }, true);
  addEventListener('pointercancel', () => { down = 0; }, true);
  addEventListener('blur', () => { down = 0; });

  // after a reload: back where you were
  function restore() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch (e) { /* none */ }
    const t = window.typegen;
    if (!s || !t) return;
    try {
      if (s.mode && t.setMode) t.setMode(s.mode);
      if (s.cp != null && s.mode !== 'lettering' && t.selectGlyph) t.selectGlyph(s.cp);
      if (s.view) Object.assign(t.view, s.view);
      if (s.ui) Object.assign(t.ui, s.ui);
      t.refresh && t.refresh();
    } catch (e) { /* the app changed shape: start fresh */ }
    toast('Typegen updated');
  }

  function safe() {
    const t = window.typegen;
    if (down > 0 || (t && t.drag)) return false;
    const a = document.activeElement;
    if (a && (a.matches('input, textarea, select, [contenteditable="true"]'))) return false;
    if (document.querySelector('dialog[open]')) return false;
    return true;
  }

  function reloadNow() {
    const t = window.typegen;
    try { if (t && t.saveNow) t.saveNow(); } catch (e) { /* storage full or unavailable */ }
    try {
      const ui = t ? { nib: t.ui.nib, brushW: t.ui.brushW, ribStyle: t.ui.ribStyle, mirror: t.ui.mirror, sigilStyle: t.ui.sigilStyle, sigilVar: t.ui.sigilVar, sigilGrow: t.ui.sigilGrow } : null;
      sessionStorage.setItem(KEY, JSON.stringify({ cp: t && t.curCp, mode: t && t.font && t.font.mode, view: t ? { x: t.view.x, y: t.view.y, z: t.view.z } : null, ui }));
    } catch (e) { /* private mode */ }
    location.reload();
  }

  function check() {
    const s = document.createElement('script');
    s.src = 'version.js?t=' + Date.now();
    s.onload = s.onerror = () => {
      s.remove();
      const v = window.TYPEGEN_BUILD || null;
      if (!v) return;                                   // the watcher is not running
      if (!base) { base = v; showBuild(); }
      else if (v !== base && !pending) { pending = true; showBuild(); }
      if (pending && safe()) reloadNow();
    };
    document.head.appendChild(s);
  }

  function toast(text) {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = 'position:fixed;left:50%;top:calc(var(--bar-h,32px) + 10px);transform:translateX(-50%);z-index:99999;padding:6px 12px;border-radius:8px;' +
      'background:#1f6feb;color:#fff;font:12px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);transition:opacity .4s';
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; }, 1600);
    setTimeout(() => el.remove(), 2100);
  }

  // the version in this window, shown top right: when the running build was made
  function showBuild() {
    const el = document.getElementById('buildTag');
    if (!el || !base) return;
    const d = new Date(+base), two = n => String(n).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    el.textContent = 'v ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds());
    el.classList.toggle('waiting', pending);
    el.title = pending ? 'A newer version is ready: it loads as soon as you stop drawing' : 'The version of Typegen in this window (it updates itself when the app changes)';
  }
  if (document.readyState === 'complete') { restore(); showBuild(); } else addEventListener('load', () => { restore(); showBuild(); });
  setInterval(check, 2000);
  setInterval(() => { if (pending && safe()) reloadNow(); }, 400);
})();
