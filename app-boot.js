/* Typegen app: boot. Restores the saved font, lays out the panels and draws. Loaded last, so every app file is loaded before it runs.
   Shares one scope with the other app files: classic scripts, loaded in order by index.html (see app.js).
*/
'use strict';

/* ---------------- boot ---------------- */
// headless checks screenshot at once: no entrance motion there (styles.css › motion)
if (/[?&]regress\b/.test(location.search)) document.documentElement.classList.add('no-motion');
// (an undo pressed while one of these is still making its picture waits for it: stepLate, app.js)
picKeep = stepLate(picKeep); mergeLayers = stepLate(mergeLayers); stampVisible = stepLate(stampVisible); rasterizeLayers = stepLate(rasterizeLayers); rasterizeText = stepLate(rasterizeText); rasterToDesign = stepLate(rasterToDesign);
pselVia = stepLate(pselVia); pselPaste = stepLate(pselPaste); pselFill = stepLate(pselFill); pmUpload = stepLate(pmUpload); tzStitchText = stepLate(tzStitchText); smartOpenUp = stepLate(smartOpenUp);
layersToPath = stepLate(layersToPath); mediaReplace = stepLate(mediaReplace);
// the first-run message: how to start in the mode on show. Another mode picked while it is up says its own (setMode)
const FIRST_TIPS = {
  design: 'B brush · T text · drop a picture on the canvas',
  font: 'Pick a letter, then draw it: P pen · B brush · File › Import a font to start from a real one',
  lettering: 'Type a word at the top left, then draw over its letters: B brush · P pen',
  '3d': 'Shift A adds an object · click one, then G moves, R turns, S resizes it',
};
function firstTip() { if (startSays()) return; toast(FIRST_TIPS[font.mode] + ' · Ctrl P finds any command · ? shows every shortcut', 10000, true); }      // (startSays: an empty canvas shows it as stickers, app-fun-start.js)
const firstTipOn = () => !$('#toast').hidden && $('#toast').classList.contains('tip');
(function boot() {
  modesCheck();                        // every mode has every required hook (app-modes.js): a half-made mode stops here, loudly
  kindsCheck();                        // and every kind of layer (app-kinds.js)
  booted = true;                       // (every file is in: draw and fitView may run)
  let restored = false, saved = null;
  try {
    saved = localStorage.getItem(LS_KEY);
    if (saved) { font = deserialize(saved); restored = true; }
  } catch (e) { if (saved) essKeepUnread(saved); /* start fresh */ }
  const big = bigThere();              // (the last work was too big for that storage: it comes in a moment, bigOpen)
  applyPanels();
  resizeCanvas();
  // (design mode starts with Move; Font and Lettering with the Pen, as they always have, so the first drag draws and an
  // outline left unfinished in the glyph on show stays open to go on with)
  setTool(designing() ? 'move' : 'pen');
  afterLoad();
  if (big) bigOpen();
  try {
    if (!localStorage.getItem('typegen.hint.v3')) {
      localStorage.setItem('typegen.hint.v3', '1');
      firstTip();
      // (gone with the first press on the work; a press in the menu bar may be on its way to another mode, which says its own)
      const gone = e => { if (e.target.closest && e.target.closest('#menuBar')) return; removeEventListener('pointerdown', gone, true); if (firstTipOn()) $('#toast').hidden = true; };
      addEventListener('pointerdown', gone, true);
    }
  } catch (e) { /* ignore */ }
})();

// small hook for automated checks (saveNow: false when storage is full or unavailable, null while a file is still being stored;
// autoupdate.js then does not reload)
window.typegen = { get drag() { return drag; }, get curCp() { return curCp; }, saveNow: () => { if (saveHold) return false; try { const t = projectText(false, true); if (mediaComes.size) return null; clearTimeout(saveTimer); try { localStorage.setItem(LS_KEY, t); bigOver(); return true; } catch (e) { return bigNow(t, e); } } catch (e) { return false; } }, setMode, exportPNG, renderPiece, layoutPiece, pieceChanged, get piece() { return font.piece; }, get active() { return active; }, get selL() { return selL; }, refresh: () => { cache.clear(); designCache = new WeakMap(); draw(); }, gpath, get font() { return font; }, get tool() { return tool; }, view, layout, ui, BR, nodeUI, buildOpenType, serialize, selectGlyph, importFont, snapFinish, SNAP_FIN, snapBrain, G, buildContours, openProject, projectJSON, lockToggle, lockKeysOf, askDialog, lockRepaint, openProjectChecked, setTool, togglePanel, menuItems, openMenu, closeMenu, openPrefs, checkpoint, get hist() { return hist; },
  get design() { return font.design; }, get docks() { return docks; }, applyPreset, applyPanels, get designSel() { return designSel; }, addMediaFiles, mediaPrepareEmbed, textLayout, setLabels, get labelsMode() { return labelsMode; }, selectLayer, addInkLayer, deleteLayer, moveLayer, setLayer, duplicateLayer, mediaFrame, MEDIA,
  layerBox, layerShadow, layerFx, paintLayer, drawDesignLayers, fxCacheKey, openFx, closeFx, get fxWin() { return fxWin; }, undo, renderProps, cmdGather, svgDesignBody, fxStats: () => fxStats, fxScratchPx: () => fxScratch.width * fxScratch.height, fxBudget: v => fxBudgetSet(v), designPNG: s => designPNG(s), letteringPNG: s => letteringPNG(s), fxTargetAt: (x, y) => fxTargetAt(x, y), matImage, insertLayer, newTextLayer, growthShown: l => (growCache.get(l) || {}).key, growthWant: l => growKeyOf(l), growthPaths: l => (growCache.get(l) || {}).paths || [], growBake,
  pieceGrowthShown: () => pieceGr && pieceGr.key, pieceGrowthWant: () => pieceGrowOn() ? pieceGrowKey() : null, pieceGrowthPaths: () => (pieceGr && pieceGr.paths) || [], growBakePiece, exportSVG, mapPath, turnInk, growShiftPath, growthQuickMode: () => growQuick };
