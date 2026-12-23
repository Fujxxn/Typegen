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
    // only while something is being typed: a slider, tick box or list that was merely used last keeps focus for good,
    // and used to hold the update back until something else was clicked
    const a = document.activeElement;
    if (a && a.matches('textarea, [contenteditable="true"], input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="button"])')) return false;
    if (document.querySelector('dialog[open]')) return false;
    return true;
  }

  // A reload drops what is in memory, so it only happens once the work is in storage: when the save fails (storage full or
  // turned off) the update waits, says so once, and tries again at each look; the work in this window is never lost to it.
  let saveFailedSaid = false;
  function reloadNow() {
    const t = window.typegen;
    let saved = !t || !t.saveNow;
    try { if (t && t.saveNow) { const r = t.saveNow(); if (r === null) return; saved = r !== false; } } catch (e) { saved = false; }      // (null: a picture is still being stored, the next look tries again)
    if (!saved) {
      if (!saveFailedSaid) { saveFailedSaid = true; toast('Update waiting: your work could not be saved to browser storage (full or turned off). Save the project to a file, then reload.', 8000); }
      return;
    }
    try {
      const ui = t ? { nib: t.ui.nib, brushW: t.ui.brushW, ribStyle: t.ui.ribStyle, mirror: t.ui.mirror, sigilStyle: t.ui.sigilStyle, sigilVar: t.ui.sigilVar, sigilGrow: t.ui.sigilGrow } : null;
      sessionStorage.setItem(KEY, JSON.stringify({ cp: t && t.curCp, mode: t && t.font && t.font.mode, view: t ? { x: t.view.x, y: t.view.y, z: t.view.z } : null, ui }));
    } catch (e) { /* private mode */ }
    location.reload();
  }

  // Served by a local web server (not opened as a file), the page can see changes by itself, so it updates even when the
  // watcher is not running: every edit to an app file also changes its ?v= tag in index.html, so index.html's change
  // time is enough; every fifth look also asks each loaded script and stylesheet, for an edit that did not bump a tag.
  const overHttp = /^https?:$/.test(location.protocol);
  const seen = new Map();
  let looks = 0;
  async function lookHttp() {
    const urls = ['index.html'];
    if (++looks % 5 === 0) for (const el of document.querySelectorAll('script[src], link[rel="stylesheet"]')) {
      const u = new URL(el.src || el.href, location.href);
      if (u.origin === location.origin && !/version\.js$/.test(u.pathname)) urls.push(u.pathname);
    }
    for (const u of urls) {
      try {
        const r = await fetch(u, { method: 'HEAD', cache: 'no-store' }), m = r.ok && r.headers.get('last-modified');
        if (!m) continue;
        if (seen.has(u) && seen.get(u) !== m && !pending) { pending = true; showBuild(); }
        seen.set(u, m);
      } catch (e) { /* the server went away: nothing to do */ }
    }
  }
  if (overHttp) { lookHttp(); setInterval(lookHttp, 2000); }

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

  function toast(text, ms = 1600) {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = 'position:fixed;left:50%;top:calc(var(--bar-h,32px) + 10px);transform:translateX(-50%);z-index:99999;padding:6px 12px;border-radius:8px;' +
      'background:#1f6feb;color:#fff;font:12px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);transition:opacity .4s';
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; }, ms);
    setTimeout(() => el.remove(), ms + 500);
  }

  // the version in this window, shown top right: when the running build was made
  function showBuild() {
    const el = document.getElementById('buildTag');
    if (!el) return;
    if (!base) {                                          // no build number: the watcher has never run here
      el.textContent = pending ? 'updating…' : '';
      el.title = overHttp ? 'Typegen updates itself when the app changes' : 'Auto update is off: start Typegen with Typegen.bat';
      return;
    }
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
