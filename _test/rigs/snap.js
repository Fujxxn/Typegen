// Test rig for the Cyber sigil style Snap (BR.snapInk). Load into the app served by _test/savesrv.py, then:
//   await snapRender('snap-word.png', { w: 1.3, amount: 0.6 })     draws "devo" by hand-like gestures and saves the glyph
// Saved into passes/renders. Compare with references/sigil/snap.png.
(() => {
  const arc = (cx, cy, rx, ry, a0, a1, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  // deliberately a little off: the magnets should pull them onto the guides and onto each other
  window.SNAP_WORD = [
    { pts: arc(3.2, -3.4, 2.2, 3.3, -40, -320) },                                              // d: bowl
    { pts: [[5.6, -11.5], [5.45, -5], [5.5, 0.4]] },                                            // d: stem
    { pts: [[7.6, -3.7], [11.3, -3.3]] },                                                       // e: bar
    { pts: [[11.2, -3.6], ...arc(9.6, -3.4, 2.0, 3.2, -10, -330).slice(1), [11.6, -0.5]] },      // e: bowl
    { pts: [[13.0, -6.5], [14.6, -2.5], [15.6, 0.3], [16.6, -3], [18.2, -7.4]] },                // v
    { pts: arc(21.3, -3.5, 2.1, 3.3, -100, 255) },                                              // o
  ];
  // the same word drawn angular, as one would draw toward the reference
  window.SNAP_ANGULAR = [
    { pts: [[5.0, -6.6], [2.2, -6.2], [0.8, -3.2], [1.6, -0.6], [3.4, 0.2], [5.2, -1.2]] },
    { pts: [[5.3, -11.6], [5.4, 0.3]] },
    { pts: [[6.4, -3.4], [10.6, -3.6], [9.8, -6.2], [8.0, -6.9], [7.0, -5.2], [7.2, -1.2], [9.0, 0.1], [11.0, -0.8]] },
    { pts: [[12.2, -6.9], [14.4, 0.2], [17.4, -7.1]] },
    { pts: [[20.4, -7], [18.6, -5], [18.8, -1.4], [20.6, 0.1], [22.6, -1.6], [22.8, -5.2], [20.4, -7]] },
  ];
  window.snapRender =async (name, opts = {}) => {
    const adv = opts.adv || 25, k = opts.k || 40;
    // strokes are written straight into the glyph (the pane is too small to draw the tall ones with the pointer)
    const t = typegen, sty = 'snap|auto|' + (opts.amount ?? 0.6);
    t.font.glyphs[69] = { adv, cells: new Set(), paths: [], strokes: (opts.gestures || SNAP_WORD).map((g, i) => ({ pts: (g.pts || g).flatMap(p => [+p[0].toFixed(3), +p[1].toFixed(3)]), w: g.w || opts.w || 1.3, s: 1, seed: 11 + i, brush: 'cybersigil', sty })) };
    t.selectGlyph(69); t.refresh && t.refresh();
    const c = sigilShow(k, adv, 69);
    if (opts.guides !== false) {          // the guides, faintly
      const x = c.getContext('2d'), m = typegen.font.metrics; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'multiply'; x.strokeStyle = '#7ab'; x.lineWidth = 1;
      for (const y of [0, -m.xh, -m.cap, -m.ascent, m.descent]) { x.beginPath(); x.moveTo(0, (y + m.ascent) * k + 0.5); x.lineTo(c.width, (y + m.ascent) * k + 0.5); x.stroke(); }
      x.restore();
    }
    await fetch('/save/' + name, { method: 'POST', body: c.toDataURL('image/png') });
    return name;
  };
})();
