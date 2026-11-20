// Self-check for sweepfill.js (no browser, no Typegen):   node test.js
const SF = require('./sweepfill.js');
let failed = 0;
const ok = (cond, name, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); if (!cond) failed++; };
const arc = (cx, cy, r, a0, a1) => { const o = []; for (let i = 0; i <= 60; i++) { const a = a0 + (a1 - a0) * i / 60; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };

// 1. two crossing arcs + a click between them = a lens with its tips exactly where the arcs cross (true tips at y = +-80)
const s1 = SF.sweepFromStroke(arc(0, 0, 100, -1.2, 1.2), { px: 1 }), s2 = SF.sweepFromStroke(arc(120, 0, 100, Math.PI - 1.2, Math.PI + 1.2), { px: 1 });
const lens = SF.fillAt([s1, s2], [60, 0], { px: 1 });
ok(lens.path && lens.path.nodes.length === 2, 'lens from two arcs has 2 points', lens.error || lens.path.nodes.map(n => `${n.x.toFixed(1)},${n.y.toFixed(1)}`).join(' '));
ok(lens.path && lens.path.nodes.every(n => Math.abs(Math.abs(n.y) - 80) < 1.5 && Math.abs(n.x - 60) < 1.5), 'lens tips sit on the true crossings');

// 2. clicks that must be refused
ok(!!SF.fillAt([s1, s2], [300, 0], { px: 1 }).error, 'click outside all lines is refused');
ok(!!SF.fillAt([s1, s2], [60, 95], { px: 1 }).error, 'click in an open gap is refused (leak)');

// 3. a line that stops 10 px short of another still closes the pocket (end joining)
const a = SF.sweepFromStroke([[0, 0], [100, 0]], { px: 1 }), b = SF.sweepFromStroke([[0, 0], [50, 80]], { px: 1 }), c = SF.sweepFromStroke([[100, 0], [55, 70]], { px: 1 });
const all = [a, b];
SF.joinEnds(all, [b], 16); all.push(c); SF.joinEnds(all, [c], 16);
const tri = SF.fillAt(all, [50, 25], { px: 1 });
ok(!!tri.path, 'triangle with a short line closes after joining', tri.error || tri.path.nodes.length + ' points');

// 4. bending moves the middle by exactly the drag and keeps the ends
const sw = SF.sweepFromStroke(arc(0, 0, 100, -1.2, 1.2), { px: 1 }), p0 = SF.piecesOf(sw)[0], m0 = SF.bez(p0, 0.5);
const bent = SF.bendSweep(sw, 0, 0.5, [30, 0]), p1 = SF.piecesOf(bent)[0], m1 = SF.bez(p1, 0.5);
ok(Math.abs(m1[0] - m0[0] - 30) < 1e-6 && Math.abs(m1[1] - m0[1]) < 1e-6, 'bend moves the middle by the drag');
ok(p1[0][0] === p0[0][0] && p1[3][1] === p0[3][1], 'bend keeps the ends');

// 5. a drawn loop becomes a smooth closed line; a click inside fills a round shape
const circle = SF.sweepFromStroke(arc(0, 0, 80, 0, Math.PI * 2 - 0.05), { px: 1 });
ok(circle && circle.closed, 'a loop is a closed line');
const disc = SF.fillAt([circle], [0, 0], { px: 1 });
ok(disc.path && Math.abs(Math.hypot(disc.path.nodes[0].x, disc.path.nodes[0].y) - 80) < 3, 'click inside the loop fills it', disc.error || '');

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
