// Close-up matching for the Snap style against references/sigil/snap.png (574 x 115 px).
// Strokes are given in reference pixels, the way a hand would draw the letter; they are drawn with BR.snapInk at the
// same scale and saved beside the reference crop, plus an overlay (reference red, Snap black), into passes/renders.
//   await snapCloseup('d')        one section        await snapCloseupAll()        every section
(() => {
  const PX = 7 / 25.5, BASE = 82;          // the reference's bars are centred on y 56.5 and 82 px (measured): x-height and baseline (7 units); tall letters reach the cap line
  window.SNAP_MAP = { PX, BASE };
  window.SNAP_REF_SECTIONS = {
    // 'd' (reads as a reversed c with a stem): top bar, bowl swept into the bottom bar, stem flicked up-left through the bar, a short spike
    d: { crop: [30, 22, 120, 85], strokes: [
      { pts: [[40, 57], [70, 57], [99, 57]] },
      { pts: [[40, 58], [46, 63], [55, 72], [63, 81], [78, 84], [97, 84]] },
      { pts: [[100, 84], [102, 70], [101, 60], [93, 54]] },
      { pts: [[97, 56], [90, 38]], w: 0.9 },
    ] },
    // 'e' / 'v' junction: bars, a crescent spike rising from the top bar, a diagonal
    v: { crop: [135, 22, 120, 85], strokes: [
      { pts: [[138, 84], [160, 84], [178, 84]] },
      { pts: [[163, 83], [168, 66], [178, 55], [194, 34]], w: 1.0 },
      { pts: [[192, 57], [212, 57], [220, 62], [218, 78], [222, 84], [246, 86]] },
    ] },
    // 'o': top bar lashing right, left side, bottom bar lashing right; the inner right side
    o: { crop: [240, 22, 120, 85], strokes: [
      { pts: [[332, 42], [312, 42], [302, 47], [294, 62], [289, 76], [293, 82], [318, 83], [348, 83]] },
      { pts: [[318, 56], [324, 68], [331, 80]], w: 1.1 },
    ] },
    // 'n': top bar with a needle start, rounded shoulder, right leg sweeping down-left; the left leg
    n: { crop: [450, 22, 120, 85], strokes: [
      { pts: [[488, 52], [520, 53], [545, 54], [553, 60], [553, 74], [545, 90]] },
      { pts: [[507, 57], [501, 70], [496, 82]], w: 1.2 },
    ] },
    // 'l' / 'u': a long bar starting as a needle, a crescent spike dropping onto it, the right leg rounding into the bottom bar
    lu: { crop: [300, 25, 90, 80], strokes: [
      { pts: [[326, 47], [350, 47], [372, 48], [388, 48]] },
      { pts: [[300, 84], [330, 84], [358, 85]] },
      { pts: [[348, 33], [357, 41], [365, 48]], w: 0.9 },
      { pts: [[366, 50], [366, 70], [370, 80], [388, 83]], w: 1.3 },
      { pts: [[318, 56], [330, 71], [342, 81]], w: 1.2 },
    ] },
    // 't' / 'i': a bar into a hooked head that curls down to a blunt end, a heavy diagonal standing on the baseline,
    // the bottom bar, a crescent rising from it, a needle dropping into the head from the upper left
    ti: { crop: [380, 25, 90, 80], strokes: [
      { pts: [[380, 49], [400, 48]] },
      { pts: [[398, 50], [406, 42], [420, 41], [430, 47], [432, 57]] },
      { pts: [[418, 47], [408, 66], [398, 82]], w: 1.6 },
      { pts: [[403, 83], [440, 83], [470, 83]] },
      { pts: [[426, 83], [440, 62], [452, 44], [466, 31]], w: 1.0 },
      { pts: [[384, 31], [398, 40], [406, 45]], w: 0.9 },
    ] },
  };
  // one character at a time: [crop, strokes], read off the reference on a 10 px grid (passes/renders/grid-*.png)
  const C = (crop, strokes) => ({ crop, strokes, char: true });
  Object.assign(window.SNAP_REF_SECTIONS, {
    'c-d': C([28, 20, 100, 85], [
      { pts: [[37, 58], [70, 58], [100, 58]] },                                                  // top bar
      { pts: [[101, 80], [100, 70], [99, 60]] },                                                // stem (from just above the bottom bar, where the inks merge)
      { pts: [[100, 62], [80, 49], [60, 37], [38, 25]] },                                         // the big needle, growing out of the junction
      { pts: [[40, 59], [48, 68], [57, 78], [66, 83], [85, 84], [106, 86]] },                    // bowl into the bottom bar, on through the stem
      { pts: [[95, 61], [88, 36]], w: 0.9 },                                                     // the short spike
    ]),
    'c-e': C([98, 20, 75, 85], [
      { pts: [[104, 58], [135, 58], [158, 57]] },                                                // top bar
      { pts: [[104, 84], [132, 84], [160, 83]] },                                                // bottom bar
      { pts: [[159, 59], [150, 65], [140, 68], [124, 70]], w: 1.3 },                             // the right side, turning into the tongue
      { pts: [[101, 84], [101, 70], [99, 60]] },                                                 // the stem it shares with the d
      { pts: [[150, 83], [160, 82], [168, 78], [174, 74]], w: 1.3 },                             // the bottom bar rising into the v
    ]),
    'c-v': C([160, 20, 75, 85], [
      { pts: [[160, 83], [195, 83], [222, 84]] },                                                // bottom bar
      { pts: [[178, 83], [177, 70], [183, 52], [195, 31]], w: 1.3 },                             // left arm, a crescent
      { pts: [[188, 57], [210, 57], [218, 62], [217, 72], [212, 82]] },                          // right arm: a bar hooked down
    ]),
    'c-i': C([418, 20, 55, 85], [
      { pts: [[410, 83], [440, 83], [460, 83]] },                                                // the bar it stands on
      { pts: [[428, 83], [438, 64], [450, 46], [465, 32]], w: 1.2 },                             // the crescent
    ]),
    'c-o': C([430, 20, 70, 95], [
      { pts: [[428, 83], [440, 62], [452, 44], [466, 31]], w: 1.2 },                             // the crescent rising from the bar: the o's left side
      { pts: [[452, 57], [470, 56.5], [490, 56.5]] },                                            // top bar
      { pts: [[440, 83], [465, 83], [490, 83]] },                                                // bottom bar
      { pts: [[487, 58], [484, 70], [480, 82]], w: 1.4 },                                        // right side
      { pts: [[472, 85], [462, 96], [454, 107]], w: 1.1 },                                       // the needle dropping below
    ]),
    'c-n': C([480, 20, 85, 95], [
      { pts: [[480, 49], [500, 55], [530, 56.5], [544, 56.5], [548.5, 60], [548.5, 66], [547.5, 70], [543.5, 80], [536.5, 92], [525.5, 104]] },   // needle, bar, shoulder, leg sweeping down-left (centres measured off the reference)
      { pts: [[503, 58], [499, 70], [495, 83]], w: 1.6 },                                        // inner leg standing on the baseline
    ]),
  });
  // a stroke as a pen would give it: a smooth curve through the points (Catmull-Rom), sharp only where it turns more
  // than 50 degrees
  window.snapPenPts = pts => {
    const n = pts.length; if (n < 3) return pts;
    const turn = i => { if (i === 0 || i === n - 1) return 0; const a = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]], b = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]]; return Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1)))); };
    const out = [pts[0]];
    for (let i = 0; i + 1 < n; i++) {
      const p1 = pts[i], p2 = pts[i + 1], p0 = i > 0 && turn(i) < 0.87 ? pts[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]], p3 = i + 2 < n && turn(i + 1) < 0.87 ? pts[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
      for (let k = 1; k <= 12; k++) { const u = k / 12, u2 = u * u, u3 = u2 * u; out.push([0, 1].map(j => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * u3))); }
    }
    return out;
  };
  const toU =p => [(p[0] - 30) * PX, (p[1] - BASE) * PX];
  window.snapCloseup = async (id, opts = {}) => {
    const sec = SNAP_REF_SECTIONS[id], [cx, cy, cw, ch] = sec.crop, S = opts.S || 5, BR = typegen.BR;
    const im = await createImageBitmap(await (await fetch('references/sigil/snap.png')).blob());      // (Image.decode can stall in a hidden pane)
    const items = sec.strokes.map(s => ({ pts: (sec.char ? snapPenPts(s.pts) : s.pts).map(toU).flat(), w: s.w || opts.w || (sec.char ? 1.65 : 1.3), /* (Snap draws 1.3x heavier than the brush size: these give the reference's bar weight) */ amount: opts.amount ?? 0.6 }));
    const ink = BR.snapInk(items, { metrics: typegen.font.metrics, tune: opts.tune });
    const c = document.createElement('canvas'); c.width = cw * S * 3 + 20; c.height = ch * S; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high'; g.drawImage(im, cx, cy, cw, ch, 0, 0, cw * S, ch * S);
    const draw = (ox, col) => {
      g.save(); g.translate(ox, 0); g.beginPath(); g.rect(0, 0, cw * S, ch * S); g.clip();
      g.scale(S / PX, S / PX); g.translate(-(cx - 30) * PX, -(cy - BASE) * PX);
      const P = new Path2D(); for (const ct of ink) for (const cmd of ct) cmd[0] === 'M' ? P.moveTo(cmd[1], cmd[2]) : P.lineTo(cmd[1], cmd[2]);
      g.fillStyle = col; g.fill(P, 'nonzero'); g.restore();
    };
    draw(cw * S + 10, '#111');
    // overlay: the reference, reddened, under the Snap ink at half strength
    const ox = 2 * (cw * S + 10); g.drawImage(im, cx, cy, cw, ch, ox, 0, cw * S, ch * S);
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#ff6060'; g.fillRect(ox, 0, cw * S, ch * S); g.restore();
    g.save(); g.globalAlpha = 0.55; draw(ox, '#000'); g.restore();
    if (opts.lines !== false) {            // the drawn strokes, thin blue, on the Snap panel
      g.save(); g.translate(cw * S + 10, 0); g.strokeStyle = '#29f'; g.lineWidth = 1.5;
      for (const s of sec.strokes) { g.beginPath(); s.pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] - cx) * S, (p[1] - cy) * S)); g.stroke(); }
      g.restore();
    }
    await fetch('/save/snap-close-' + id + '.png', { method: 'POST', body: c.toDataURL('image/png') });
    return 'snap-close-' + id + '.png';
  };
  window.snapCloseupAll = async (opts, only) => { const out = []; for (const id of Object.keys(SNAP_REF_SECTIONS)) if (!only || only(id)) out.push(await snapCloseup(id, opts)); return out; };
  window.snapCharsAll = opts => snapCloseupAll({ S: 7, ...opts }, id => id.startsWith('c-'));
})();
