/* Typegen app: a third skin of the Text window, Drive: the same slim window in glossy plastic, its rows behind the dark label
   window, what is set lit in the plastic, its switches round keys. It is the glass skin's window (app-typeholo.js: nothing moves,
   no stage, no sound) with a class on it, so every row, key and size is glass's; the look is in fun.css. Edit › Preferences ›
   Skins › Text window in Drive plastic; until that is touched it follows the windows' skin (Drive on them: on it too). The
   hologram (Cyberpunk) comes before it. Shares one scope with the other app files (see app.js).
   Check: node _test/regress/ui.js fun-text */
'use strict';

const HOLO_DRIVE_KEY = 'typegen.skin.drive.v1';
let holoDrive = null;                                // null: as the windows' skin; true, false: said in Preferences
if (!skRegress) try { const v = localStorage.getItem(HOLO_DRIVE_KEY); if (v) holoDrive = v === 'on'; } catch (e) { /* storage off */ }
const holoDriveOn = () => !hxCyber() && (holoDrive === null ? SK.panels === 'drive' : holoDrive);
function holoDriveSync() {
  const on = holoDriveOn(), was = holo.classList.contains('drive');
  holo.classList.toggle('drive', on); document.body.classList.toggle('holo-drive', on);
  if (on) holo.dataset.plastic = SK.plastic; else delete holo.dataset.plastic;
  const b = $('#pfHoloDrive'); if (b) { b.setAttribute('aria-checked', on ? 'true' : 'false'); b.closest('.pf-opt').querySelector('.sk-pic').dataset.plastic = SK.plastic; }
  if (on !== was && !holo.hidden) holoSync(true);
}
function setHoloDrive(on) {
  holoDrive = on;
  if (!skRegress) try { localStorage.setItem(HOLO_DRIVE_KEY, on ? 'on' : 'off'); } catch (e) { /* storage off */ }
  if (on && hxCyber()) { setSkin('glass'); skinsSync(); }
  holoDriveSync(); skPrefs();
}
{
  const set0 = setSkin, dress0 = skDress, build0 = skBuild, prefs0 = skPrefs, all0 = skAll;
  // (Everything plain: this one too, asked for by hand or not. It follows the windows' skin again)
  skAll = function (on) {
    if (!on) { holoDrive = null; if (!skRegress) try { localStorage.removeItem(HOLO_DRIVE_KEY); } catch (e) { /* storage off */ } }
    return all0.apply(this, arguments);
  };
  setSkin = function () { const r = set0.apply(this, arguments); holoDriveSync(); return r; };
  skDress = function () { dress0(); holoDriveSync(); };
  skBuild = function () {
    build0();
    const pic = `<svg viewBox="0 0 132 76" aria-hidden="true"><rect width="132" height="76" fill="#d9dbe2"/><g class="ht-pic"><rect x="38" y="5" width="50" height="66" rx="6" fill="var(--pl)"/><path d="M40 9q1-3 5-3h36q4 0 5 3" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.500"/><rect x="42" y="16" width="42" height="50" rx="2" fill="#121014"/><path d="M45 11h12" stroke="var(--pl-ink)" stroke-width="2.400"/>${[22, 30, 38].map(y => `<path d="M46 ${y}h14" stroke="#fff" stroke-width="2"/><path d="M70 ${y}h10" stroke="var(--pl-mark)" stroke-width="2"/>`).join('')}${[49, 59, 69, 77].map((x, i) => `<circle cx="${x}" cy="54" r="4" fill="${['#1557e6', '#c98a14', '#12912a', '#c8328f'][i]}"/>`).join('')}</g></svg>`;
    $('#pfCyber').closest('.pf-opt').insertAdjacentHTML('afterend', skRow('pfHoloDrive', '', 'Text window in Drive plastic', 'The Text window as a glossy cartridge in the plastic picked above; what is set is lit'));
    const row = $('#pfHoloDrive').closest('.pf-opt'), b = skEl('button', { type: 'button', className: 'sk-pic', tabIndex: -1 }, pic);
    b.setAttribute('aria-hidden', 'true'); b.dataset.for = 'pfHoloDrive'; row.prepend(b);
    $('#pfHoloDrive').onclick = () => setHoloDrive(!holoDriveOn());
    holoDriveSync();
  };
  skPrefs = function () { prefs0(); const p = $('.sk-plastics'); if (p && holoDriveOn()) p.hidden = false; };      // (its plastic is picked there too)
}
holoDriveSync();
