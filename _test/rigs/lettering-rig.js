// Test rig for lettering mode. Load the app from localhost, then run letteringTest() in the console (or inject this
// file). It types a word, draws on letters through real pointer events and reports where the ink went.
window.letteringTest = (word = 'AB') => {
  const t = window.typegen, cv = document.querySelector('#cv'); cv.setPointerCapture = () => {};
  t.setMode('lettering');
  const inp = document.querySelector('#wordIn'); inp.value = ''; inp.dispatchEvent(new Event('input')); inp.value = word; inp.dispatchEvent(new Event('input'));
  const r = cv.getBoundingClientRect();
  const scr = (x, y) => [r.left + t.view.x + x * t.view.z, r.top + t.view.y + y * t.view.z];
  const pe = (type, x, y, extra = {}) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, pressure: 0.5, ...extra }));
  const stroke = (pts, extra) => {                     // pts in piece units
    const s = pts.map(p => scr(p[0], p[1]));
    pe('pointerdown', s[0][0], s[0][1], extra);
    for (let i = 1; i < s.length; i++) for (let j = 1; j <= 12; j++) pe('pointermove', s[i - 1][0] + (s[i][0] - s[i - 1][0]) * j / 12, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * j / 12, extra);
    pe('pointerup', s.at(-1)[0], s.at(-1)[1], extra);
  };
  const tool = name => document.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const L = () => t.piece.letters, cap = t.font.metrics.cap;
  tool('b'); t.ui.nib = 'ink'; t.ui.brushW = 1.4;
  stroke([[L()[0].x + 2, -1], [L()[0].x + 4, -cap + 1], [L()[0].x + 7, -1]]);
  t.ui.nib = 'brush:ironwork';
  stroke([[L()[1].x + 2, -1], [L()[1].x + 2, -cap + 1]]);
  t.ui.nib = 'ink';
  return { strokes: L().map(l => l.strokes.length), contours: L().map(l => t.renderPiece ? l.strokes.length && 1 : 0), stroke, scr, pe, tool, L };
};
