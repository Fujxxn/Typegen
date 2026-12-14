/* app-tatreez-stitch.js: the Stitched look of a Tatreez layer (l.tzLook.look === 'stitched'): every stitch as floss on cloth.
   tzLookOf / tzLookClean / tzLookSet and the menu and Properties rows are in app-tatreez.js; tzPaint hands over here.
   For now it paints what the Chart look paints. Check: node _test/regress/ui.js tatreez-stitched */

// Painted into c in the layer's units, like tzChartPaint; look = tzLookOf(l)
function tzStitchPaint(c, l, look) {
  return tzChartPaint(c, l);
}
