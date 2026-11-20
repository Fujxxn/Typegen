const test = require('node:test'), assert = require('node:assert');
const BR = require('./sigil-load.js');
const plain = v => JSON.parse(JSON.stringify(v));        // values made inside the engine's own context compare by content

// ----- helpers -----
const mk = (P, w, extra) => ({ pts: P.flat(), w, seed: 7, brush: 'cybersigil', ...extra });
const line = (x0, y0, x1, y1, w, extra) => mk(Array.from({ length: 21 }, (_, i) => [x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20]), w, extra);
const arcR = (R, w, extra) => mk(Array.from({ length: 31 }, (_, i) => [R * Math.cos(i / 30 * Math.PI / 2), R * Math.sin(i / 30 * Math.PI / 2)]), w, extra);
const arc = (w, sty) => arcR(6, w, sty ? { sty } : {});
const grow = (S, opts) => plain(BR.sigilGrowth(S, BR.linkStrokes(S), opts));
const segX = (a, b, c, d) => {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const s1 = o(a, b, c), s2 = o(a, b, d), s3 = o(c, d, a), s4 = o(c, d, b);
  return s1 * s2 < 0 && s3 * s4 < 0;
};
const crosses = (a, b) => {
  for (let i = 0; i + 3 < a.length; i += 2) for (let j = 0; j + 3 < b.length; j += 2)
    if (segX([a[i], a[i + 1]], [a[i + 2], a[i + 3]], [b[j], b[j + 1]], [b[j + 2], b[j + 3]])) return true;
  return false;
};
const turn = p => {
  let sum = 0, prev = null;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const a = Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]);
    if (prev !== null) { let d = a - prev; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; sum += Math.abs(d); }
    prev = a;
  }
  return sum * 180 / Math.PI;
};
const onLine = (x, y, s) => {
  let best = Infinity; const p = s.pts;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l2 = dx * dx + dy * dy, t = l2 ? Math.min(1, Math.max(0, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - p[i] - t * dx, y - p[i + 1] - t * dy));
  }
  return best;
};

// ----- Task 1 -----
test('parseSigilSty', () => {
  assert.deepEqual(plain(BR.parseSigilSty('thorn|hook|0.3')), { style: 'thorn', variant: 'hook', amount: 0.3 });
  assert.deepEqual(plain(BR.parseSigilSty('web')), { style: 'web', variant: 'lobes', amount: 0.6 });
  assert.deepEqual(plain(BR.parseSigilSty('thorn|zzz|9')), { style: 'thorn', variant: 'spike', amount: 1 });
  assert.deepEqual(plain(BR.parseSigilSty('scroll|pair|-2')), { style: 'scroll', variant: 'pair', amount: 0 });
  for (const s of ['', 'claws', 'claws|weave', undefined]) assert.equal(BR.parseSigilSty(s), null);
});

// ----- Task 2 -----
test('a grown stroke leaves drawn links untouched', () => {
  const host = line(0, 0, 10, 0, 1), other = line(0, 3, 10, 3, 1);
  const kid = line(5, 0, 5, 1.4, 0.9, { grown: 1, kind: 'thorn' });   // as wide as the host on purpose
  const pick = k => plain({ join: k.join, host: k.host, pts: k.pts, load: k.load, budget: k.budget, room: k.room, roomW: k.roomW, webs: k.webs });
  const before = BR.linkStrokes([host, other]).map(pick);
  const after = BR.linkStrokes([host, other, kid]);
  assert.deepEqual(after.slice(0, 2).map(pick), before);
  assert.deepEqual(plain(after[2].join), [true, false]);
  assert.ok(after[2].webs.length >= 1);
});
test('a grown thorn is not peeled', () => {
  const host = line(0, 0, 10, 0, 1), kid = line(5, 0, 5, 3, 0.3, { grown: 1, kind: 'thorn' });
  assert.deepEqual(plain(BR.linkStrokes([host, kid])[1].pts), kid.pts);
});

// ----- Task 3: growth core and Thorn -----
test('no style, no growth', () => {
  assert.deepEqual(grow([arc(1)]), []);
  assert.deepEqual(grow([arc(1, 'thorn|cross|0')]), []);
  assert.deepEqual(grow([{ ...arc(1, 'thorn|cross'), pc: 1 }]), []);
  assert.deepEqual(grow([line(0, 0, 2, 0, 1, { sty: 'thorn|cross' })]), []);    // shorter than 3 widths
  assert.deepEqual(grow([{ pts: [1, 1], w: 1, seed: 1, brush: 'cybersigil', sty: 'thorn|cross' }]), []);   // a tap
  assert.deepEqual(grow([arc(1, 'thorn|spike')]), []);                          // Spike is drawn whole (sigilShape), it grows no pieces
  assert.ok(grow([arc(1, 'thorn|cross')]).length > 0);
  assert.deepEqual(grow([arc(1, 'claws|weave')]), []);                          // another brush's style string
});
test('thin strokes grow more, finer pieces than thick ones', () => {
  const thin = grow([arc(0.3, 'thorn|cross')]).length, thick = grow([arc(1.5, 'thorn|cross')]).length;
  assert.ok(thin > thick, thin + ' vs ' + thick);
});
test('cross doubles, hook bends', () => {
  const cross = grow([arc(1, 'thorn|cross')]).filter(k => k.kind === 'thorn'), at = new Map();
  for (const k of cross) { const key = k.pts[0].toFixed(3) + ',' + k.pts[1].toFixed(3); at.set(key, (at.get(key) || 0) + 1); }
  assert.ok(cross.length >= 4 && [...at.values()].every(n => n === 2));          // one each side of every root
  assert.ok(grow([arc(1, 'thorn|hook')]).filter(k => k.kind === 'thorn').every(k => k.pts.length > 4));
});
test('growth never crosses a drawn stroke', () => {
  const wall = arcR(7.2, 0.5);
  const kids = grow([arc(1, 'thorn|cross'), wall]);
  assert.ok(kids.length > 0);
  for (const k of kids) assert.ok(!crosses(k.pts, wall.pts));
  const eight = mk(Array.from({ length: 81 }, (_, i) => { const a = i / 80 * 2 * Math.PI; return [6 * Math.sin(a), 4 * Math.sin(2 * a)]; }), 0.6, { sty: 'thorn|hook' });
  const k8 = grow([eight]);
  assert.ok(k8.length > 0);
  for (const k of k8) assert.ok(!crosses(k.pts.slice(4), eight.pts));           // away from its root
});
test('the cap spreads evenly and skip is honoured', () => {
  const S = Array.from({ length: 20 }, (_, i) => line(0, i * 9, 40, i * 9, 0.3, { sty: 'thorn|cross|1' }));
  assert.ok(grow(S).length > 60);
  const kids = grow(S, { cap: 60 });
  assert.ok(kids.length <= 60 && kids.length >= 40, 'kept ' + kids.length);
  for (let i = 0; i < 20; i++) assert.ok(kids.some(k => k.parent === i));
  assert.ok(grow(S, { cap: 60, skip: new Set([S[0]]) }).every(k => k.parent !== 0));
});

// ----- Task 4: Scroll -----
test('a free end curls, a joined end does not', () => {
  const free = grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|hook' })]);
  assert.ok(free.filter(k => turn(k.pts) > 150).length >= 2);                   // both ends are free
  const host = line(12, -5, 12, 5, 0.5), into = line(0, 0, 12, 0, 0.5, { sty: 'scroll|hook' });
  const ends = grow([into, host]).filter(k => k.pts[0] > 6);
  assert.equal(ends.length, 0);
});
test('spiral turns further than hook; pair doubles the buds', () => {
  const big = v => Math.max(...grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|' + v })]).map(k => turn(k.pts)));
  assert.ok(big('spiral') > big('hook') + 150);
  const buds = v => grow([arc(0.5, 'scroll|' + v)]).filter(k => Math.hypot(k.pts[0], k.pts[1]) < 6.3 && turn(k.pts) > 90).length;
  assert.ok(buds('pair') >= 2 * buds('hook') - 2 && buds('pair') > buds('hook'), buds('pair') + ' vs ' + buds('hook'));
});
test('a curl fits the room it has', () => {
  const wall = line(13.5, -5, 13.5, 5, 0.5);
  const kids = grow([line(0, 0, 12, 0, 0.5, { sty: 'scroll|spiral' }), wall]);
  assert.ok(kids.length > 0);
  for (const k of kids) assert.ok(!crosses(k.pts, wall.pts));
});

// ----- Task 5: Web -----
test('bridges span the gap and land on both strokes', () => {
  const a = line(0, 0, 20, 0, 0.5, { sty: 'web|lobes' }), b = line(0, 3, 20, 3, 0.5);
  const br = grow([a, b]).filter(k => k.kind === 'body');
  assert.ok(br.length >= 3);
  for (const k of br) { const n = k.pts.length; assert.ok(onLine(k.pts[0], k.pts[1], a) < 0.25 && onLine(k.pts[n - 2], k.pts[n - 1], b) < 0.25); }
});
test('alone, or out of reach, nothing is bridged', () => {
  assert.equal(grow([line(0, 0, 20, 0, 0.5, { sty: 'web' })]).filter(k => k.kind === 'body').length, 0);
  assert.equal(grow([line(0, 0, 20, 0, 0.5, { sty: 'web' }), line(0, 30, 20, 30, 0.5)]).length, 0);
});
test('cells are evenly spaced with a finial each; membrane is hair-thin', () => {
  const pair = v => [line(0, 0, 20, 0, 0.5, { sty: 'web|' + v }), line(0, 3, 20, 3, 0.5)];
  const cells = grow(pair('cells')), xs = cells.filter(k => k.kind === 'body').map(k => k.pts[0]).sort((p, q) => p - q);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(xs.length >= 3 && Math.max(...gaps) - Math.min(...gaps) < 0.05);
  assert.equal(cells.filter(k => k.kind === 'thorn').length, xs.length);
  const mem = grow(pair('membrane'));
  assert.ok(mem.length >= 3 && mem.every(k => k.kind === 'thread' && k.w <= 0.5 * 0.13));
});
test('two web strokes side by side bridge the gap once', () => {
  const one = grow([line(0, 0, 20, 0, 0.5, { sty: 'web|lobes' }), line(0, 3, 20, 3, 0.5)]).filter(k => k.kind === 'body').length;
  const both = grow([line(0, 0, 20, 0, 0.5, { sty: 'web|lobes' }), line(0, 3, 20, 3, 0.5, { sty: 'web|lobes' })]).filter(k => k.kind === 'body').length;
  assert.equal(both, one);
});

// ----- Task 8: holes in thick ink -----
// ----- review fixes -----
test('the cap is never exceeded, however uneven the strokes', () => {
  const S = [line(0, 0, 120, 0, 0.3, { sty: 'thorn|cross|1' }), ...Array.from({ length: 4 }, (_, i) => line(0, 20 + i * 9, 4, 20 + i * 9, 0.3, { sty: 'thorn|hook|0.2' }))];
  const all = grow(S, { cap: 1e9 });
  assert.ok(all.filter(k => k.parent === 0).length > 100 && [1, 2, 3, 4].every(i => all.some(k => k.parent === i)));
  const linked = k => k.filter(c => c.kind !== 'carve' && !c.loose);      // loose pieces and cut-outs have their own limit
  assert.ok(linked(grow(S, { cap: 5 })).length <= 5 && grow(S, { cap: 5 }).length <= 5 + 15);
  assert.ok(linked(grow(S, { cap: 12 })).length <= 12);
  const few = linked(grow(S, { cap: 3 }));         // fewer places than strokes: some still grow, none over
  assert.ok(few.length <= 3 && few.length >= 1);
  assert.equal(grow(S, { cap: 0 }).length, 0);
});
test('a piece stops short of a neighbour\'s ink, not just its centre line', () => {
  const mid = line(0, 0, 30, 0, 0.5, { sty: 'thorn|cross|1' }), up = line(0, -1.8, 30, -1.8, 1), down = line(0, 1.8, 30, 1.8, 1);
  const kids = grow([mid, up, down]).filter(k => k.kind === 'thorn');
  assert.ok(kids.length > 6);
  for (const k of kids) for (let i = 0; i < k.pts.length; i += 2) for (const o of [up, down])
    assert.ok(onLine(k.pts[i], k.pts[i + 1], o) >= 0.5 * o.w + 0.5 * k.w - 0.02, 'a tip sits ' + onLine(k.pts[i], k.pts[i + 1], o).toFixed(2) + ' from a centre line');
});

// ----- crescent round 2 -----
// ----- spike shapes, types, notches, grain -----
const longOne = () => grow([line(0, 0, 60, 0, 1.2, { sty: 'thorn|spike|0.6' })]);
const widthAt = (k, u) => k.pr[Math.round(u * (k.pr.length - 1))] / k.pr[0];
// ----- shape refinement -----
// ----- Thorn / Spike, drawn from scratch -----
// BR.sigilShape(stroke, link) -> { contours, parts } : the whole outline of a Spike stroke, made directly. Nothing of the
// plain blade is underneath. parts: [{ role, type, poly, hole }] in the order of contours, for these tests.
const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const shapeOf = (st, join) => { const r = BR.sigilShape(st, { pts: st.pts, join: join || [false, false] }); return r && plain(r); };
const spine = (w, extra) => line(0, 0, 60, 0, w || 1.2, { sty: 'thorn|spike|0.6', ...extra });
const mid = p => { let x = 0, y = 0; for (const q of p.poly) { x += q[0]; y += q[1]; } return [x / p.poly.length, y / p.poly.length]; };
test('only Spike is drawn from scratch', () => {
  assert.ok(shapeOf(spine()));
  for (const sty of ['', 'thorn|hook', 'thorn|cross', 'scroll', 'web', 'claws']) assert.equal(BR.sigilShape(line(0, 0, 60, 0, 1.2, { sty }), null), null);
  assert.equal(BR.sigilShape(spine(1.2, { pc: 1 }), null), null);
  assert.equal(BR.sigilShape(line(0, 0, 2, 0, 1, { sty: 'thorn|spike' }), null), null);          // too short: left to the plain stroke
  assert.equal(BR.sigilShape({ pts: [1, 1], w: 1, seed: 1, sty: 'thorn|spike' }, null), null);
  const r = shapeOf(spine());
  assert.equal(r.contours.length, r.parts.length);
  for (const c of r.contours) for (const q of c) for (let i = 1; i < q.length; i++) assert.ok(Number.isFinite(q[i]));
  assert.deepEqual(shapeOf(spine()), shapeOf(spine()));
});
test('the spine is one outline, pointed where it ends free and full where it joins', () => {
  const r = shapeOf(spine()), body = r.parts.filter(p => p.role === 'body');
  assert.equal(body.length, 1);
  assert.ok(area(body[0].poly) > 0);                                              // ink runs clockwise on screen, like the app's own outlines
  const halfAt = (b, x0, x1) => Math.max(...b.poly.filter(p => p[0] >= x0 && p[0] <= x1).map(p => Math.abs(p[1])));
  assert.ok(halfAt(body[0], 0, 0.4) < 0.25 && halfAt(body[0], 59.6, 60) < 0.25);  // both free ends come to a point
  assert.ok(halfAt(body[0], 25, 35) > 0.45 && halfAt(body[0], 25, 35) < 1.1);     // full in the middle (size 1.2)
  const joined = shapeOf(spine(), [true, false]).parts.find(p => p.role === 'body');
  assert.ok(halfAt(joined, 0, 0.6) > 0.4);                                        // an end that sits in another stroke is not pointed
});
test('the spine is a ladder: big round-cornered holes between two rails', () => {
  const r = shapeOf(spine()), body = r.parts.find(p => p.role === 'body'), holes = r.parts.filter(p => p.role === 'hole');
  assert.ok(holes.length >= 12, 'holes ' + holes.length);
  for (const h of holes) {
    assert.ok(h.hole === true && area(h.poly) < 0);                                // wound the other way: it shows as white
    for (const p of h.poly) assert.ok(inside(body.poly, p[0], p[1]));
    const ys = h.poly.map(p => p[1]), xs = h.poly.map(p => p[0]), wide = Math.max(...ys) - Math.min(...ys), long = Math.max(...xs) - Math.min(...xs);
    assert.ok(wide > 0.1 && wide < 0.98 && long > 0.25, wide + ' x ' + long);      // never the whole spine across: strands of ink are left either side
  }
  const ink = r.parts.filter(p => !p.hole && p.role !== 'body');                   // nothing else is laid over a hole
  for (const h of holes) { const c = mid(h); assert.ok(!ink.some(p => inside(p.poly, c[0], c[1]))); }
});
test('spikes are whole shapes of four kinds, standing on the rails', () => {
  const r = shapeOf(spine()), spikes = r.parts.filter(p => p.role === 'spike'), by = t => spikes.filter(p => p.type === t);
  for (const t of ['needle', 'horn', 'barb', 'prong']) assert.ok(by(t).length >= 2, t + ': ' + by(t).length);
  for (const p of spikes) {
    assert.ok(area(p.poly) > 0 && p.prof.length >= 8);
    assert.ok(Math.abs(p.root[1]) > 0.05 && Math.abs(p.root[1]) < 0.75, 'root ' + p.root[1]);   // on a rail, not on the centre line (the rails close in toward a pointed end)
    assert.ok(Math.abs(p.tip[1]) > Math.abs(p.root[1]));
  }
  const at = (p, u) => p.prof[Math.round(u * (p.prof.length - 1))] / p.prof[0];
  for (const p of by('needle')) { assert.ok(at(p, 0.5) > 0.12 && at(p, 0.5) < 0.6, 'needle mid ' + at(p, 0.5)); assert.ok(at(p, 0.15) < 0.9); }   // scooped foot, then a sturdy wedge
  for (const p of by('horn')) assert.ok(at(p, 0.4) > 0.25 && p.sweep > 38);        // keeps a body most of the way, and curves
  assert.ok(by('prong').length % 2 === 0);
  const big = spikes.filter(p => p.type === 'needle' || p.type === 'horn').map(p => p.len), small = spikes.filter(p => p.type === 'barb').map(p => p.len);
  assert.ok(Math.max(...big) > 3 * Math.min(...small));                            // long spikes and small teeth
});
test('both free ends finish in a burst', () => {
  const spikes = shapeOf(spine()).parts.filter(p => p.role === 'spike');
  assert.ok(spikes.filter(p => p.root[0] < 2.5).length >= 3 && spikes.filter(p => p.root[0] > 57.5).length >= 3);
});
test('the edge is notched and rough, and there is grain', () => {
  const r = shapeOf(spine()), body = r.parts.find(p => p.role === 'body');
  assert.ok(r.notches.length >= 4);
  for (const n of r.notches) assert.ok(n.depth > 0.05 && n.depth < 0.3 && n.width < 0.3);   // a bite out of a rail, never through it
  const top = body.poly.filter(p => p[1] < 0 && p[0] > 20 && p[0] < 40).map(p => -p[1]);
  let wiggle = 0; for (let i = 2; i < top.length; i++) wiggle += Math.abs(top[i] - 2 * top[i - 1] + top[i - 2]);
  assert.ok(wiggle / top.length > 0.0008, 'edge wiggle ' + wiggle / top.length);  // not a clean curve
  assert.ok(r.parts.filter(p => p.role === 'fleck').length >= 4);
  assert.ok(r.parts.filter(p => p.role === 'tail').length >= 1);                   // a needle that broke off and carries on
  const calm = BR.sigilShape(spine(), { pts: spine().pts, join: [false, false] }, { grain: 0 });
  assert.equal(plain(calm).parts.filter(p => p.role === 'fleck' || p.role === 'tail').length, 0);
});
test('a fine stroke gets the same build, smaller', () => {
  const r = shapeOf(spine(0.35));
  assert.ok(r.parts.filter(p => p.role === 'spike').length >= 8);
  assert.equal(r.parts.filter(p => p.role === 'hole').length, 0);                  // too fine to pierce
});

// ----- Spike refinement -----
test('neighbouring spikes are webbed together, leaving round-bottomed bays', () => {
  const r = shapeOf(spine()), webs = r.parts.filter(p => p.role === 'web'), spikes = r.parts.filter(p => p.role === 'spike');
  assert.ok(webs.length >= spikes.length * 0.5, webs.length + ' webs for ' + spikes.length + ' spikes');
  for (const p of webs) { assert.ok(area(p.poly) > 0 && p.poly.length >= 8); assert.ok(Math.max(...p.poly.map(q => Math.abs(q[1]))) < 2.2); }   // low on the spikes: a web, not a sail
});
test('small teeth crowd round each knot', () => {
  const r = shapeOf(spine()), teeth = r.parts.filter(p => p.role === 'tooth');
  assert.ok(teeth.length >= 10, 'teeth ' + teeth.length);
  for (const p of teeth) assert.ok(p.len < 1.2 && area(p.poly) > 0);
});
test('holes vary: thin bridges between some, pinholes in the rungs', () => {
  const r = shapeOf(spine()), body = r.parts.find(p => p.role === 'body');
  const holes = r.parts.filter(p => p.role === 'hole').map(h => { const xs = h.poly.map(q => q[0]); return [Math.min(...xs), Math.max(...xs)]; }).sort((a, b) => a[0] - b[0]);
  const gaps = holes.slice(1).map((h, i) => h[0] - holes[i][1]);
  assert.ok(gaps.some(g => g < 0.2) && gaps.some(g => g > 0.25), 'bridges ' + gaps.map(g => g.toFixed(2)).join(' '));
  const pins = r.parts.filter(p => p.role === 'pin');
  assert.ok(pins.length >= 3);
  for (const p of pins) { assert.ok(p.hole && area(p.poly) < 0 && Math.abs(area(p.poly)) < 0.02); for (const q of p.poly) assert.ok(inside(body.poly, q[0], q[1])); }
});
test('spikes give way to other strokes', () => {
  const st = spine(), wall = line(0, 2.4, 60, 2.4, 0.5), free = shapeOf(st);
  const reach = r => Math.max(...r.parts.filter(p => !p.hole && p.role !== 'fleck').flatMap(p => p.poly.map(q => q[1])));
  assert.ok(reach(free) > 3);                                                     // left alone, spikes run well past where the wall will be
  const held = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }, { others: [wall] }));
  assert.ok(reach(held) < 2.4 - 0.25 + 0.02, 'reaches ' + reach(held));          // with the wall there, nothing touches its ink
  assert.ok(held.parts.filter(p => p.role === 'spike').length > 0.6 * free.parts.filter(p => p.role === 'spike').length);   // shortened, mostly not dropped
});

// ----- Spike refinement 2 -----
test('the spine is braided: gaps of very different lengths, some off-centre, some side by side', () => {
  const holes = shapeOf(spine()).parts.filter(p => p.role === 'hole').map(h => { const xs = h.poly.map(q => q[0]), ys = h.poly.map(q => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), cy: (Math.min(...ys) + Math.max(...ys)) / 2 }; });
  const long = holes.map(h => h.x1 - h.x0);
  assert.ok(Math.max(...long) > 1.9 && Math.min(...long) < 0.8, 'lengths ' + Math.min(...long).toFixed(2) + ' .. ' + Math.max(...long).toFixed(2));   // slits and small holes
  assert.ok(holes.filter(h => Math.abs(h.cy) > 0.08).length >= 3);                 // off the centre line: one strand fat, one thin
  let beside = 0; for (const a of holes) for (const b of holes) if (a !== b && a.cy * b.cy < 0 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5) beside++;
  assert.ok(beside >= 2, 'side by side ' + beside);                                // two slits abreast: three strands
});
test('tapers follow what was measured on the references', () => {
  // _test/measure/sigil-measure.js traced about 135 spikes on the crescent and the sword. Width along a spike, as a share of
  // its foot, root to tip: needle 1 .66 .47 .40 .37 .35 .32 .29 .26 ... ; horn 1 .64 .48 .47 .46 .40 .38 .36 .35 ...
  assert.ok(BR.SIGIL_MEASURED.needle.length === 17 && BR.SIGIL_MEASURED.horn.length === 17 && BR.SIGIL_MEASURED.needle[0] === 1);
  const calm = plain(BR.sigilShape(spine(), { pts: spine().pts, join: [false, false] }, { grain: 0 })).parts.filter(p => p.role === 'spike');
  const at = (p, u) => p.prof[Math.round(u * (p.prof.length - 1))] / p.prof[0];
  const needles = calm.filter(p => p.type === 'needle' && p.len > 2.5), horns = calm.filter(p => p.type === 'horn' && p.len > 2);
  assert.ok(needles.length >= 3 && horns.length >= 2);
  for (const p of needles) { assert.ok(at(p, 0.125) > 0.3 && at(p, 0.125) < 0.66, 'needle at 1/8: ' + at(p, 0.125)); assert.ok(at(p, 0.5) > 0.15 && at(p, 0.5) < 0.45, 'needle at 1/2: ' + at(p, 0.5)); }
  for (const p of horns) {
    assert.ok(at(p, 0.125) > 0.36 && at(p, 0.125) < 0.62, 'horn at 1/8: ' + at(p, 0.125)); assert.ok(at(p, 0.5) > 0.25 && at(p, 0.5) < 0.45, 'horn at 1/2: ' + at(p, 0.5));
    assert.ok(p.sweep >= 40 && p.sweep <= 90);                                     // measured: 45 to 70 degrees, one even curve
    for (let i = 2; i < p.prof.length; i++) assert.ok(p.prof[i] <= p.prof[i - 1] * 1.02);      // no lumps on a horn
  }
  const avg = a => a.reduce((n, v) => n + v, 0) / a.length;
  assert.ok(avg(horns.map(p => p.prof[0])) > 0.7 * avg(needles.map(p => p.prof[0])));          // a horn has a needle's flared foot
});
test('the long spikes are on one side of each knot; the other side has only small ones', () => {
  const spikes = shapeOf(spine()).parts.filter(p => p.role === 'spike' && p.root[0] > 4 && p.root[0] < 56), knots = new Map();
  for (const p of spikes) { const key = Math.round(p.root[0] / 1.6); const k = knots.get(key) || { up: 0, down: 0 }; if (p.root[1] < 0) k.up = Math.max(k.up, p.len); else k.down = Math.max(k.down, p.len); knots.set(key, k); }
  const both = [...knots.values()].filter(k => k.up > 0 && k.down > 0);
  assert.ok(both.length >= 4);
  assert.ok(both.filter(k => Math.max(k.up, k.down) > 2 * Math.min(k.up, k.down)).length >= 0.7 * both.length);
});

// ----- hand-placed spikes -----
// BR.sigilRoles(strokes, links) -> per stroke, the options to hand to sigilShape: a short Spike stroke that starts (or
// ends) on a longer Spike stroke is that stroke's spike { asSpike, flip, host }; the longer one learns where { knots }.
const rolesOf = S => { const L = BR.linkStrokes(S); return { L, R: plain(BR.sigilRoles(S, L)) }; };
const SP = { sty: 'thorn|spike|0.6' };
test('a short Spike stroke drawn off a Spike spine becomes its spike', () => {
  const S = [line(0, 0, 60, 0, 1, SP), line(20, 0, 20, -6, 1, SP), line(40, 7, 40, 0, 1, SP)], { R } = rolesOf(S);
  assert.ok(R[1].asSpike && R[1].host === 0 && !R[1].flip);
  assert.ok(R[2].asSpike && R[2].host === 0 && R[2].flip);                        // drawn toward the spine: read from the joint outward all the same
  assert.equal(R[0].knots.length, 2);
  const k = R[0].knots.find(q => Math.abs(q.p[0] - 20) < 0.5);
  assert.ok(k && Math.abs(k.p[1]) < 0.5 && k.dir[1] < -0.9 && k.len > 5);
  const lone = rolesOf([line(0, 0, 60, 0, 1, SP), line(0, 9, 60, 9, 1, SP)]).R;   // two spines side by side: neither is a spike
  assert.ok(lone.every(r => !r || (!r.asSpike && !(r.knots && r.knots.length))));
  const blade = rolesOf([line(0, 0, 60, 0, 1, SP), line(20, 0, 20, -6, 1)]).R;    // a plain blade off a spine stays a blade
  assert.ok(!blade[1] || !blade[1].asSpike);
});
test('a hand-placed spike follows the drawn line: straight is a needle, curved is a horn', () => {
  const S = [line(0, 0, 60, 0, 1, SP), line(20, 0, 20, -6, 1, SP)], { L, R } = rolesOf(S);
  const r = plain(BR.sigilShape(S[1], L[1], R[1]));
  assert.equal(r.parts.filter(p => p.role === 'spike').length, 1);
  const sp = r.parts.find(p => p.role === 'spike');
  assert.equal(sp.type, 'needle');
  assert.ok(Math.abs(sp.tip[0] - 20) < 0.3 && Math.abs(sp.tip[1] + 6) < 0.3 && Math.abs(sp.root[0] - 20) < 0.3 && sp.root[1] > -1 && area(sp.poly) > 0);
  assert.equal(r.parts.filter(p => p.role === 'body' || p.role === 'hole').length, 0);            // it is a spike, not a little spine
  const bow = mk(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * 1.6; return [20 - 5 * (1 - Math.cos(a)), -5 * Math.sin(a)]; }), 1, SP);
  const S2 = [S[0], bow], q = rolesOf(S2), h = plain(BR.sigilShape(bow, q.L[1], q.R[1])).parts.find(p => p.role === 'spike');
  assert.equal(h.type, 'horn');
  const S3 = [S[0], line(30, 0, 30, -1.6, 1, SP)], q3 = rolesOf(S3);                // a short one is still a spike
  assert.ok(q3.R[1].asSpike && plain(BR.sigilShape(S3[1], q3.L[1], q3.R[1])).parts.some(p => p.role === 'spike'));
});
test('where a spike is placed by hand the spine throws no long spike of its own, but still webs and teeth', () => {
  const S = [line(0, 0, 60, 0, 1, SP), line(20, 0, 20, -6, 1, SP)], { L, R } = rolesOf(S);
  const withHand = plain(BR.sigilShape(S[0], L[0], R[0])), sp = withHand.parts.filter(p => p.role === 'spike');
  assert.ok(!sp.some(p => p.root[1] < 0 && Math.abs(p.root[0] - 20) < 0.25 && p.len > 2));       // no rival for the drawn one
  assert.ok(withHand.parts.some(p => p.role === 'web' && p.poly.some(q => Math.abs(q[0] - 20) < 1.2 && q[1] < -0.4)));   // its foot is webbed into the spine
  const far = sp.filter(p => p.len > 3.9 && Math.abs(p.root[0] - 20) < 1.6 * 1 && Math.abs(p.root[0] - 20) > 0.25);      // (the small ones aslant may reach 3.7)
  assert.equal(far.length, 0);                                                    // and no chance burst right beside it
});

// ----- Bramble: thorn, scroll and web in one style -----
// One style, no variations. What is drawn decides what appears:
//   a thick stroke  - a thorned spine (the ladder, bursts of spikes)
//   a thin stroke   - a vine: no ladder, scroll curls where a thick stroke would throw spikes
//   a short stroke off a longer one - a spike placed by hand; if it curls right round, a scroll
//   two strokes running side by side - webbed together with bridges (thick: lobed cells; thin: fine cells with finials)
// A stroke's character - thorned spine (0) to scroll vine (1) - comes from its seed (BR.sigilCharacter), not its size.
// These tests were written about "a thick stroke" (a spine) and "a thin stroke" (a vine): they now pick a seed of that
// character, so each still tests what it was written to test, at whatever size.
// (2026-11-19, later: the user took the thorned version out - "remove the thorny version". Every Bramble stroke is a vine.)
// (later still: a stroke's seed sets its temper - curled hooks or sharp arcs. The tests below that are about curled
//  hooks use seeds whose temper is all curls; the temper test at the end covers the rest.)
const curly = from => { for (let s = from; s < 5000; s++) if (BR.sigilTemper(s).curl === 1) return s; throw new Error('no all-curl seed'); };
const THORN_SEED = curly(1), VINE_SEED = curly(THORN_SEED + 1), MIXED_SEED = curly(VINE_SEED + 1);
// The brush that draws a Bramble / Spire stroke at drawn width d (the inverse of sigilVineW in brushes.js: above 0.3 a
// stroke is drawn at 0.3 * (brush / 0.3)^0.4). Tests that describe the vine at a given width use W(width).
const W = d => d <= 0.3 ? d : 0.3 * Math.pow(d / 0.3, 2.5);
const BR_STY = { sty: 'bramble|auto|0.6', seed: THORN_SEED }, bramble = (w, extra) => line(0, 0, 60, 0, w, { ...BR_STY, seed: w < 0.5 ? VINE_SEED : THORN_SEED, ...extra });
const count = (r, f) => r.parts.filter(f).length;
test('Bramble is one style, drawn whole', () => {
  assert.deepEqual(plain(BR.parseSigilSty('bramble|auto|0.6')), { style: 'bramble', variant: 'auto', amount: 0.6 });
  assert.deepEqual(plain(BR.parseSigilSty('bramble')), { style: 'bramble', variant: 'auto', amount: 0.6 });
  assert.ok(shapeOf(bramble(1.2)));
  assert.deepEqual(grow([bramble(1.2), line(10, 0, 10, 8, 1.2)]), []);            // nothing is grown on a blade underneath: there is no blade
});
test('a Bramble stroke is a vine of claw-shaped hooks on a plain ribbon stem, thick or thin', () => {
  // (vine reference, close-ups: the stem is two fine lines with nothing between; a hook leaves it as a narrow stalk,
  //  is fattest about two thirds of the way round, stays full through its curl and comes quickly to a point; the
  //  outside of its curve is a heavy black arc)
  for (const w of [0.35, 1.2]) {
    const r = shapeOf(bramble(w)), curls = r.parts.filter(p => p.role === 'curl'), own = curls.filter(p => !p.nested && !p.sprig && !p.aux && !p.ess);
    assert.ok(own.length >= 5, w + ': hooks ' + own.length);
    assert.equal(count(r, p => p.role === 'hole' || p.role === 'pin' || p.role === 'spike' || p.role === 'tooth'), 0);
    for (const c of curls) {
      assert.ok(c.sweep > 130 && c.sweep < (c.spiral ? 470 : 330) && area(c.poly) > 0, 'sweep ' + c.sweep);      // (a spiral winds past a full turn)       // (a tight-tempered stroke winds its hooks most of the way round)
      const full = Math.max(...c.prof), at = u => c.prof[Math.round(u * (c.prof.length - 1))], peak = c.prof.indexOf(full) / (c.prof.length - 1);
      if (!c.crook) assert.ok(c.prof[0] < 0.5 * full && peak > 0.5 && peak < 0.8 && at(0.85) > 0.7 * full && at(1) < 0.3 * full, 'not a claw: ' + c.prof[0] + ' ' + peak + ' ' + full);
    }
    const shades = r.parts.filter(p => p.role === 'shade');
    assert.equal(shades.length, curls.length);                                     // every hook has its heavy outer edge
    assert.equal(plain(BR.sigilShape(bramble(w), { pts: bramble(w).pts, join: [false, false] })).solid.length, shades.length + count(r, p => p.role === 'drop' || p.role === 'hair' || p.role === 'bead'));   // which is filled, not outlined
    const full = c => Math.max(...c.prof);
    for (const c of own) {                                                         // it lies on the outside of the curve: further from the hook's tip-ward centre than the hook's own middle line
      const sh = shades[curls.indexOf(c)], n = sh.poly.length, d = q => Math.hypot(q[0] - c.tip[0], q[1] - c.tip[1]), a = d(sh.poly[Math.floor(n / 4)]), b = d(sh.poly[Math.floor(3 * n / 4)]);
      assert.ok(Math.abs(a - b) > 0.1 * full(c), 'no heavy edge');                 // (its two long sides: one on the hook's edge, one inside it)
    }
  }
  const thin = [7, 8, 9, 10, 11].flatMap(seed => shapeOf(bramble(0.35, { seed })).parts);      // (over a few seeds: there are 22 structures to pick from)
  assert.ok(thin.filter(p => p.role === 'curl' && p.nested).length >= 1);         // some hooks carry a smaller one inside
  assert.ok(thin.filter(p => p.role === 'curl' && p.sprig).length >= 1);          // some fork a small one off the back, curling the other way
});
test('a short Bramble stroke off a longer one: a spike, or a scroll if it curls right round', () => {
  const ring = mk(Array.from({ length: 41 }, (_, i) => { const a = i / 40 * 4.2; return [20 + 2 * Math.sin(a), -2 * (1 - Math.cos(a))]; }), 1, BR_STY);
  const S = [bramble(1), line(40, 0, 40, -6, 1, BR_STY), ring], { L, R } = rolesOf(S);
  assert.ok(R[1].asSpike && R[2].asSpike && R[0].knots.length === 2);
  assert.equal(plain(BR.sigilShape(S[1], L[1], R[1])).parts.find(p => p.role === 'spike').type, 'needle');
  const sc = plain(BR.sigilShape(S[2], L[2], R[2])).parts;
  assert.ok(sc.some(p => p.role === 'curl') && !sc.some(p => p.role === 'spike'));
});
test('two Bramble strokes side by side are webbed together, once', () => {
  const pair = (w, gap, len = 60) => [line(0, 0, len, 0, w, BR_STY), line(0, gap * w, len, gap * w, w, BR_STY)];
  for (const w of [1, 0.35]) {
    const S = pair(w, 6), { L, R } = rolesOf(S);
    assert.ok(R[0].bridges.length >= 3 && !(R[1] && R[1].bridges && R[1].bridges.length), w + ': ' + (R[0].bridges || []).length);
    const r = plain(BR.sigilShape(S[0], L[0], R[0])), br = r.parts.filter(p => p.role === 'bridge');
    assert.equal(br.length, R[0].bridges.length);
    for (const b of br) {
      const ys = b.poly.map(q => q[1]);
      assert.ok(Math.min(...ys) < 1.2 * w && Math.max(...ys) > 4.8 * w && area(b.poly) > 0);    // from one stroke across to the other
    }
  }
  const far = rolesOf([line(0, 0, 40, 0, 1, BR_STY), line(0, 30, 40, 30, 1, BR_STY)]).R;
  assert.ok(far.every(r => !r || !(r.bridges && r.bridges.length)));
  assert.equal(count(shapeOf(bramble(1)), p => p.role === 'bridge'), 0);
});
test('the web is cut to the sword: one strand per cell, flared feet, cusps, needles radiating', () => {
  // measured on references/sigil/sword.png, in body-widths (its thickest ink): cells 4.7 to 7.9 across, centres 7 to
  // 9 apart, strands about 0.75 at the waist and more than double where they meet the rims, 1 to 3 cusps in a cell,
  // needles 5 to 10 long. The web's own lines are about 0.55 of a body-width, so in the rims' widths: centres 13 to
  // 16 apart, strands about as thick as a rim, needles 9 to 18.
  const S = [line(0, 0, 120, 0, W(1), BR_STY), line(0, 6, 120, 6, W(1), BR_STY)], { L, R } = rolesOf(S);
  const xs = R[0].bridges.map(b => b.a[0]).sort((p, q) => p - q), gaps = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(gaps.length >= 5 && Math.min(...gaps) > 7.5 && Math.max(...gaps) < 12.5, 'spacing ' + gaps.map(g => g.toFixed(1)).join(' '));
  const r = plain(BR.sigilShape(S[0], L[0], R[0]));
  for (const b of r.parts.filter(p => p.role === 'bridge')) {
    const waist = 2 * Math.min(...b.prof), foot = 2 * Math.max(b.prof[0], b.prof[b.prof.length - 1]);
    assert.ok(waist > 0.8 && waist < 1.5, 'waist ' + waist); assert.ok(foot > 2.1 * waist, 'foot ' + foot + ' on waist ' + waist);
  }
  const rays = r.parts.filter(p => p.role === 'ray'), cusps = r.parts.filter(p => p.role === 'cusp');
  assert.ok(rays.length >= R[0].bridges.length, 'rays ' + rays.length);
  for (const p of rays) { assert.ok(p.len > 3.5 && p.len < 17, 'ray ' + p.len);      /* (a needle that breaks is counted to its break) */ assert.ok(p.tip[1] > 6.5 || p.tip[1] < -0.5); }   // out past a rim, never into the cells
  assert.ok(cusps.length >= 2 * gaps.length && cusps.length <= 5 * (gaps.length + 1), 'cusps ' + cusps.length);
  for (const p of cusps) { assert.ok(p.tip[1] > -1.6 && p.tip[1] < 7.6 && p.len < 3.7); if (Math.abs(p.root[1] - 3) > 2.5) assert.ok(Math.abs(p.tip[1] - 3) < Math.abs(p.root[1] - 3)); }   // short points; one standing on a rim (which has bowed out) points into the cell
  // with the other stroke known (as in the app) the needles still leave the rim they stand on, and run out past it
  const inApp = plain(BR.sigilShape(S[0], L[0], { ...R[0], others: [S[1]] })).parts.filter(p => p.role === 'ray');
  assert.ok(inApp.filter(p => p.tip[1] > 9).length >= 3, 'rays past the far rim: ' + inApp.filter(p => p.tip[1] > 9).length);
});
test('where two strokes are webbed, neither throws chance bursts into the web', () => {
  const S = [line(0, 0, 120, 0, 1, BR_STY), line(0, 6, 120, 6, 1, BR_STY)], { L, R } = rolesOf(S);
  assert.ok(R[1].quiet && R[1].quiet.length >= 1 && R[0].quiet.length >= 1);
  for (const i of [0, 1]) {
    const sp = plain(BR.sigilShape(S[i], L[i], R[i])).parts.filter(p => p.role === 'spike' && p.len > 3);
    const lo = Math.min(...R[0].bridges.map(b => b.a[0])), hi = Math.max(...R[0].bridges.map(b => b.a[0]));
    assert.equal(sp.filter(p => p.root[0] > lo + 1 && p.root[0] < hi - 1).length, 0, 'stroke ' + i);
  }
});

// ----- small portions: the web's cells -----
test('a web cell is cloud-shaped: wide-footed cusps stand on both rims, scooped between', () => {
  // (sword close-up: a cell's edge is a run of scooped arcs that meet at short points of ink; each point is as wide at
  //  its foot as it is long, with hollow sides)
  const arcS = (r, w) => mk(Array.from({ length: 61 }, (_, i) => { const a = (-70 + 140 * i / 60) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; }), w, BR_STY);
  const S = [arcS(40, 1), arcS(46, 1)], { L, R } = rolesOf(S);
  assert.ok(R[0].bridges.length >= 4);
  for (const b of R[0].bridges.slice(0, -1)) assert.ok(b.cell && b.cell.length >= 2);            // places on the rims between this strand and the next
  const r = plain(BR.sigilShape(S[0], L[0], R[0])), cusps = r.parts.filter(p => p.role === 'cusp');
  const rad = p => Math.hypot(p[0], p[1]);
  let onInner = 0, onOuter = 0;
  for (const p of cusps) {
    const rr = rad(p.root);
    const inner = rr > 38.2 && rr < 40.7, outer = rr > 45.3 && rr < 47.8;      // (a rim bows away from its cell by up to 1.8 widths)
    assert.ok(inner || outer || (rr > 40.5 && rr < 45.5), 'cusp root at radius ' + rr);   // on a rim (the real curve, not a chord) or on a strand
    if (inner) onInner++; if (outer) onOuter++;
    assert.ok(rad(p.tip) > 38.6 && rad(p.tip) < 47.4); if (inner || outer) assert.ok(Math.abs(rad(p.tip) - 43) < Math.abs(rr - 43));   // one on a rim points into the cell
  }
  assert.ok(onInner >= 3 && onOuter >= 3, onInner + ' / ' + onOuter);
  const rim = cusps.filter(p => rad(p.root) < 40.7 || rad(p.root) > 45.3);
  for (const p of rim) { assert.ok(2 * p.prof[0] > 0.55 * p.len, 'foot ' + 2 * p.prof[0] + ' for length ' + p.len); assert.ok(p.prof[Math.round(0.25 * (p.prof.length - 1))] < 0.65 * p.prof[0]); }   // wide foot, hollow sides
});

test('a rim bows round each cell and is drawn in at the junctions', () => {
  // (sword close-up: between two strands a rim swings out, away from the cell; at a strand it is pulled back in)
  const arcS = (r, w) => mk(Array.from({ length: 61 }, (_, i) => { const a = (-70 + 140 * i / 60) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; }), w, BR_STY);
  const S = [arcS(40, 1), arcS(46, 1)], { L, R } = rolesOf(S), rad = p => Math.hypot(p[0], p[1]);
  assert.ok(R[0].scallop.length === R[0].bridges.length && R[1].scallop.length === R[0].bridges.length);
  const mids = poly => { const c = []; for (let i = 0; i < poly.length / 2; i++) { const a = poly[i], b = poly[poly.length - 1 - i]; c.push((rad(a) + rad(b)) / 2); } return c; };      // the body's middle, sample by sample
  const inner = mids(plain(BR.sigilShape(S[0], L[0], R[0])).parts.find(p => p.role === 'body').poly), outer = mids(plain(BR.sigilShape(S[1], L[1], R[1])).parts.find(p => p.role === 'body').poly);
  assert.ok(Math.min(...inner) < 39.3 && Math.max(...inner) < 40.4, 'inner rim ' + Math.min(...inner) + ' .. ' + Math.max(...inner));   // swings toward the centre, never into the cells
  assert.ok(Math.max(...outer) > 46.7 && Math.min(...outer) > 45.6, 'outer rim ' + Math.min(...outer) + ' .. ' + Math.max(...outer));
  const plainBody = mids(plain(BR.sigilShape(S[0], L[0], { ...R[0], scallop: null })).parts.find(p => p.role === 'body').poly);
  assert.ok(Math.min(...plainBody) > 39.6);                                       // without a web it keeps the drawn line
});

test('a web junction is a fan of fine fibres across each corner, round a smaller solid core', () => {
  // (sword close-up: where a strand meets a rim, the corner is filled with hair lines stretched from the strand down
  //  onto the rim, slivers of white between them)
  const S = [line(0, 0, 120, 0, W(1), BR_STY), line(0, 6, 120, 6, W(1), BR_STY)], { L, R } = rolesOf(S);
  const r = plain(BR.sigilShape(S[0], L[0], R[0])), fibres = r.parts.filter(p => p.role === 'fibre'), bridges = r.parts.filter(p => p.role === 'bridge');
  assert.ok(fibres.length >= 6 * bridges.length, fibres.length + ' fibres for ' + bridges.length + ' strands');      // both feet, both corners
  for (const f of fibres) {
    assert.ok(area(f.poly) > 0 && 2 * Math.max(...f.prof) < 0.22, 'fibre width ' + 2 * Math.max(...f.prof));           // hair-thin
    const ys = [f.from[1], f.to[1]];
    assert.ok(ys[0] > 0.6 && ys[0] < 5.4, 'starts on a strand, at ' + ys[0]);                                            // up the strand
    assert.ok((ys[1] > -1.9 && ys[1] < 0.45) || (ys[1] > 5.55 && ys[1] < 7.9), 'ends on a rim, at ' + ys[1]);         // down on a rim (which may have bowed out)
    const strandX = bridges.map(b => (b.poly[0][0] + b.poly[b.poly.length - 1][0]) / 2), dx = Math.min(...strandX.map(x => Math.abs(x - f.to[0])));
    assert.ok(dx > 1 && dx < 4.5, 'reaches ' + dx + ' along the rim');                                                   // well out along the rim, but not half way to the next strand
  }
  for (const b of bridges) assert.ok(Math.max(b.prof[0], b.prof[b.prof.length - 1]) < 4 * Math.min(...b.prof));       // the solid core is smaller than before
});

// ----- melt: where pieces meet, the ink flows together -----
// sigilShape also returns caps: soft ink laid round every meeting point (a spike's foot and the rail it stands on, a
// strand's foot and its rim, the rails where two strokes meet). The app hands them to meltContours with everything
// else's, which blurs them and re-cuts the outline, so inside corners fill in.
const melted = caps => { const out = []; BR.meltContours(caps.map(c => ({ ...c })), out); return out; };      // loops of [x, y] (the test's smoothLoop keeps the points)
const inAny = (loops, p) => loops.reduce((n, l) => n + (inside(l, p[0], p[1]) ? Math.sign(area(l)) : 0), 0) !== 0;      // by winding: a loop inside a loop is a hole in the melt
test('every spike that stands on the spine is melted into it, and no hole is filled', () => {
  const r = plain(BR.sigilShape(spine(), { pts: spine().pts, join: [false, false] })), ink = r.parts.filter(p => !p.hole), holes = r.parts.filter(p => p.hole);
  assert.ok(r.caps.length > 100);
  for (const c of r.caps) assert.ok(c.level !== 0.5 && c.sigma > 0.05 && c.sigma < 0.5 && c.ar <= 0.75 && c.br <= 0.75);      // its own melt, apart from the original brush's; nothing fatter than the spine
  const loops = melted(r.caps);
  assert.ok(loops.length >= 1 && area(loops.slice().sort((p, q) => Math.abs(area(q)) - Math.abs(area(p)))[0]) > 0);   // wound like ink, so it adds to the shapes and never cancels them
  for (const h of holes) assert.ok(!inAny(loops, mid(h)), 'a hole is filled');
  // the corner between a long spike and the rail: a point just outside the spike's edge, low down, is now ink
  const lead = r.parts.filter(p => p.role === 'spike' && p.len > 3 && Math.abs(p.root[1]) > 0.2);
  let corners = 0, filled = 0;
  for (const p of lead) {
    const d = [p.tip[0] - p.root[0], p.tip[1] - p.root[1]], l = Math.hypot(d[0], d[1]), u = [d[0] / l, d[1] / l], out = 0.34;      // just above the rail it stands on (its root is in the middle of the rail)
    const hw = p.prof[Math.round(out / p.len * (p.prof.length - 1))];
    for (const sd of [1, -1]) { const q = [p.root[0] + u[0] * out - u[1] * sd * (hw + 0.07), p.root[1] + u[1] * out + u[0] * sd * (hw + 0.07)]; if (ink.some(k => inside(k.poly, q[0], q[1]))) continue; corners++; if (inAny(loops, q)) filled++; }
  }
  assert.ok(corners >= 6 && filled >= 0.6 * corners, filled + ' of ' + corners + ' corners filled');
});
test('melt stays local: away from any meeting point nothing is added', () => {
  const r = plain(BR.sigilShape(spine(), { pts: spine().pts, join: [false, false] })), loops = melted(r.caps), ink = r.parts.filter(p => !p.hole);
  let grew = 0, tried = 0;
  for (const p of r.parts.filter(q => q.role === 'spike' && q.len > 3)) { const q = [p.tip[0] + (p.tip[0] - p.root[0]) * 0.03, p.tip[1] + (p.tip[1] - p.root[1]) * 0.03]; tried++; if (inAny(loops, q)) grew++; const m = [(p.tip[0] + p.root[0] * 0.25) / 1.25, (p.tip[1] + p.root[1] * 0.25) / 1.25]; assert.ok(!inAny(loops, [m[0] + 0.5, m[1]]) || ink.some(k => inside(k.poly, m[0] + 0.5, m[1]))); }
  assert.ok(tried >= 4 && grew === 0);                                             // no blob on a tip
});
test('two Bramble strokes that cross melt into each other', () => {
  const S = [line(0, 0, 40, 0, W(1), BR_STY), line(20, -18, 20, 18, W(1), BR_STY)], L = BR.linkStrokes(S), R = BR.sigilRoles(S, L);
  const A = plain(BR.sigilShape(S[0], L[0], R[0] || {})), Bq = plain(BR.sigilShape(S[1], L[1], R[1] || {})), loops = melted(A.caps.concat(Bq.caps)), ink = A.parts.concat(Bq.parts).filter(p => !p.hole);
  let filled = 0, open = 0;
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const o of [0.7, 0.76, 0.82]) { const q = [20 + sx * o, sy * o]; if (ink.some(k => inside(k.poly, q[0], q[1]))) continue; open++; if (inAny(loops, q)) filled++; }
  assert.ok(open >= 4 && filled >= 0.3 * open, filled + ' of ' + open + ' corner points filled');      // (how far the pool reaches varies with the two strokes' edges)
  assert.ok(!inAny(loops, [20 + 2.6, 2.6]));                                       // the web of ink stays in the corner
});
test('a strand melts into both rims; a spike placed by hand melts into its spine', () => {
  const S = [line(0, 0, 120, 0, 1, BR_STY), line(0, 6, 120, 6, 1, BR_STY)], { L, R } = rolesOf(S), r = plain(BR.sigilShape(S[0], L[0], R[0]));
  for (const b of R[0].bridges) { assert.ok(r.caps.some(c => Math.hypot(c.ax - b.a[0], c.ay - b.a[1]) < 1.2), 'no soft ink at a strand foot'); assert.ok(r.caps.some(c => Math.hypot(c.ax - b.b[0], c.ay - b.b[1]) < 1.6), 'no soft ink at the far rim'); }
  const H = [line(0, 0, 60, 0, 1, BR_STY), line(20, 0, 20, -6, 1, BR_STY)], q = rolesOf(H);
  const sp = plain(BR.sigilShape(H[1], q.L[1], q.R[1])), host = plain(BR.sigilShape(H[0], q.L[0], q.R[0]));
  assert.ok(sp.caps.length >= 3 && sp.caps.every(c => c.ay <= 0.1 && c.ay > -3.2));                 // round its foot only
  assert.ok(host.caps.some(c => Math.abs(c.ax - 20) < 1.4 && c.ay < 0));                            // and the rail it stands on
});

// ----- the Hand: one style for every Bramble stroke in a drawing -----
// The first Bramble stroke of a drawing sets its Hand: a key size. Every Bramble stroke, whatever its own thickness,
// takes from the Hand the things that make strokes look like one hand drew them:
//   texture   - the grain of the edge is the same size on a thick stroke and a thin one
//   softness  - one melt for all, so strokes of different thickness pool into each other
//   ornament  - spikes, hooks and their arcs are scaled between the stroke's own size and the key
//   hairlines - fibres and flecks are one weight
// A stroke's own thickness still sets its body, and whether it is a thorned spine or a vine.
const withHand = (st, key, link) => plain(BR.sigilShape(st, link || { pts: st.pts, join: [false, false] }, { hand: { key } }));
// how rough an edge is, whatever its sampling: how far each point of the top edge sits from the average of its neighbours within a quarter unit
const wiggle = r => { const b = r.parts.find(p => p.role === 'body'), top = b.poly.filter(p => p[1] < 0 && p[0] > 20 && p[0] < 40).sort((p, q) => p[0] - q[0]); let v = 0, n = 0;
  for (let i = 0; i < top.length; i += 3) { let s = 0, c = 0; for (let j = i; j >= 0 && top[i][0] - top[j][0] < 0.25; j--) { s += top[j][1]; c++; } for (let j = i + 1; j < top.length && top[j][0] - top[i][0] < 0.25; j++) { s += top[j][1]; c++; } v += Math.abs(top[i][1] - s / c); n++; } return v / n; };
test('every Bramble stroke of a drawing gets the same Hand, set by the first', () => {
  const S = [line(0, 0, 60, 0, 0.9, BR_STY), line(0, 12, 60, 12, 0.3, BR_STY), line(0, 24, 60, 24, 1.4, BR_STY), line(0, 36, 60, 36, 0.5)], { R } = rolesOf(S);
  for (const i of [0, 1, 2]) assert.deepEqual(R[i].hand, { key: 0.9 });
  assert.ok(!R[3] || !R[3].hand);                                                 // a plain blade has no part in it
  const later = rolesOf([line(0, 36, 60, 36, 0.5), line(0, 12, 60, 12, 0.3, BR_STY), line(0, 0, 60, 0, 0.9, BR_STY)]).R;
  assert.deepEqual(later[1].hand, { key: 0.3 }); assert.deepEqual(later[2].hand, { key: 0.3 });   // the first BRAMBLE stroke, in drawing order
});
test('without a Hand a stroke is its own key: nothing changes', () => {
  for (const w of [0.35, 1.2]) assert.deepEqual(withHand(bramble(w), w), shapeOf(bramble(w)));
});
test('texture and softness are the same on a thick stroke and a thin one that share a Hand', () => {
  const V = { seed: VINE_SEED };              // (vines: their edge carries the grain alone, with no notches to muddy the measure)
  const thick = withHand(bramble(W(1.0), V), W(1.0)), thinShared = withHand(bramble(W(0.45), V), W(1.0)), thinAlone = withHand(bramble(W(0.45), V), W(0.45));
  const a = wiggle(thick), b = wiggle(thinShared), c = wiggle(thinAlone);
  assert.ok(b > 0.55 * a && b < 1.8 * a, 'grain: thick ' + a + ', thin sharing ' + b);
  assert.ok(c < 0.75 * b, 'thin on its own is finer: ' + c + ' against ' + b);
  const sig = r => [...new Set(r.caps.map(q => q.sigma.toFixed(4)))];
  assert.deepEqual(sig(thinShared).filter(v => sig(thick).includes(v)).length > 0, true);          // they land in the same melt
  assert.ok(Math.min(...thinShared.caps.map(q => q.sigma)) > 1.8 * Math.min(...thinAlone.caps.map(q => q.sigma)));
});
test('ornaments on a thin stroke are scaled toward the Hand', () => {
  const lead = r => Math.max(...r.parts.filter(p => p.role === 'curl' && !p.nested && !p.sprig && !p.aux && !p.ess).map(p => p.len));      // (hooks against hooks)
  const thick = lead(withHand(bramble(W(1.0)), W(1.0))), shared = lead(withHand(bramble(W(0.45), { seed: THORN_SEED }), W(1.0))), alone = lead(withHand(bramble(W(0.45), { seed: THORN_SEED }), W(0.45)));
  assert.ok(shared > alone && shared < thick, alone + ' < ' + shared + ' < ' + thick);    // bigger than its own size would give, still smaller than the thick stroke's
  // (was "1.2 times its own": since heavy strokes are held to letter scale - user, "certain brush thickness threshold
  //  makes the strokes extremely huge" - the thick stroke sits much nearer the thin one, leaving less room to lift into)
  const S = [line(0, 0, 120, 0, W(0.4), BR_STY), line(0, 2.6, 120, 2.6, W(0.4), BR_STY)], { L, R } = rolesOf(S);
  const hairs = key => plain(BR.sigilShape(S[0], L[0], { ...R[0], hand: { key } })).parts.filter(p => p.role === 'fibre').map(p => 2 * Math.max(...p.prof));
  const a = hairs(W(0.4)), b = hairs(W(1.0));
  assert.ok(a.length >= 6 && b.length >= 6 && Math.min(...b) > 1.6 * Math.min(...a));             // hairlines take their weight from the Hand
});
test('a web between a heavy stroke and a fine one is as fine as the fine one', () => {
  const S = [line(0, 0, 120, 0, 1.0, BR_STY), line(0, 5, 120, 5, 0.3, BR_STY)], { L, R } = rolesOf(S);
  assert.ok(R[0].bridges.length >= 2);
  const r = plain(BR.sigilShape(S[0], L[0], R[0]));
  for (const b of r.parts.filter(p => p.role === 'bridge')) assert.ok(2 * Math.max(...b.prof) < 1.6, 'a strand ' + 2 * Math.max(...b.prof) + ' wide');   // (it was 3.6 wide: a blob)
  for (const c of r.caps) assert.ok(c.ar < 0.8 && c.br < 0.8);
  for (const p of r.parts.filter(q => q.role === 'ray')) assert.ok(p.prof[0] < 0.2);
});
test('where a thin stroke leaves a thick one it swells into it; a thick one narrows into a thin one', () => {
  const thin = line(0, 0, 40, 0, W(0.4), BR_STY), halfAt = (r, x0, x1) => Math.max(...r.parts.find(p => p.role === 'body').poly.filter(p => p[0] >= x0 && p[0] <= x1).map(p => Math.abs(p[1])));
  const joined = plain(BR.sigilShape(thin, { pts: thin.pts, join: [true, false], host: [W(1.2), 0] }, { hand: { key: W(1.2) } })), free = plain(BR.sigilShape(thin, { pts: thin.pts, join: [true, false], host: [W(0.4), 0] }, { hand: { key: W(1.2) } }));
  assert.ok(halfAt(joined, 0, 0.3) > 1.7 * halfAt(free, 0, 0.3), 'at the joint ' + halfAt(joined, 0, 0.3) + ' against ' + halfAt(free, 0, 0.3));   // a wide foot
  assert.ok(halfAt(joined, 0.9, 1.2) < 0.8 * halfAt(joined, 0, 0.3) && halfAt(joined, 0.9, 1.2) > halfAt(joined, 3.2, 3.6) * 0.95);                // scooped, not a step
  assert.ok(Math.abs(halfAt(joined, 16, 24) - halfAt(free, 16, 24)) < 0.06);                                                                        // back to itself further along
  const thick = line(0, 0, 40, 0, W(1.2), BR_STY), into = plain(BR.sigilShape(thick, { pts: thick.pts, join: [true, false], host: [W(0.4), 0] }, { hand: { key: W(1.2) } })), same = plain(BR.sigilShape(thick, { pts: thick.pts, join: [true, false], host: [W(1.2), 0] }, { hand: { key: W(1.2) } }));
  assert.ok(halfAt(into, 0, 0.3) < 0.75 * halfAt(same, 0, 0.3));                                 // it does not blot out the thin stroke it joins
});

// ----- vine hooks: uncluttered, harmonious -----
test('a branch is not webbed to the stem it grows from', () => {
  const stem = line(0, 0, 60, 0, 0.3, BR_STY), branch = mk(Array.from({ length: 41 }, (_, i) => [20 + i * 0.9, -0.05 - i * 0.07]), 0.3, BR_STY);      // leaves the stem and runs alongside it
  const { R } = rolesOf([stem, branch]);
  assert.ok(!(R[0].bridges && R[0].bridges.length) && !(R[1] && R[1].bridges && R[1].bridges.length));
  const apart = rolesOf([stem, line(20, -1.6, 56, -3.0, 0.3, BR_STY)]).R;          // the same run, not joined: webbed as before
  assert.ok(apart[0].bridges && apart[0].bridges.length >= 3);
  const brief = rolesOf([stem, line(20, -1.6, 26, -2.2, 0.3, BR_STY)]).R;          // a short stroke that only passes near: no lone strands
  assert.ok(!(brief[0] && brief[0].bridges && brief[0].bridges.length));
});
test('a vine throws one hook at a place (sometimes one nested inside it), on alternating sides, well apart', () => {
  // (vine reference: a single open hook at each place, the next one further along on the other side; never a cluster)
  const thin = shapeOf(bramble(0.3)), curls = thin.parts.filter(p => p.role === 'curl'), own = curls.filter(p => !p.nested && !p.sprig && !p.aux).sort((a, b) => a.root[0] - b.root[0]);
  assert.ok(own.length >= 6);
  const mid = own.filter(p => p.root[0] > 3 && p.root[0] < 57);
  for (let i = 1; i < mid.length; i++) assert.ok(mid[i].root[0] - mid[i - 1].root[0] > 4 * 0.3, 'hooks ' + (mid[i].root[0] - mid[i - 1].root[0]) + ' apart');   // more than four line-widths between neighbours
  let swaps = 0; for (let i = 1; i < mid.length; i++) if (mid[i].root[1] * mid[i - 1].root[1] < 0) swaps++;
  assert.ok(swaps >= 0.7 * (mid.length - 1), swaps + ' side changes in ' + (mid.length - 1));      // (places alternate sides; where a bud or a tuft stands between two hooks, those two are on the same side)
  assert.ok(curls.filter(p => p.nested || p.sprig).length <= 0.6 * own.length);
  assert.ok(curls.filter(p => p.aux).length <= 1.2 * own.length);                 // (a fan, a pair or a tuft adds a few small ones at its own place)
  const small = thin.parts.filter(p => (p.role === 'spike' || p.role === 'tooth' || p.role === 'nub') && p.root[0] > 3 && p.root[0] < 57);
  assert.ok(small.length <= 0.35 * own.length, small.length + ' thorns among ' + own.length + ' hooks');                 // a vine is not thorny
});
test('a hook peels off along the stem, sweeps a long open arc, and curls in only at its tip', () => {
  const own = shapeOf(bramble(0.3)).parts.filter(p => p.role === 'curl' && !p.nested && !p.sprig && !p.aux && !p.ess && !p.spiral && !p.crook && !p.bracket && !p.echo && p.root[0] > 3 && p.root[0] < 57);      // (spiral, crook, bracket and echo leave the stem their own way)
  for (const c of own) {
    assert.ok(Math.abs(c.dir[0]) > 0.82, 'leaves at ' + Math.round(Math.acos(Math.min(1, Math.abs(c.dir[0]))) * 180 / Math.PI) + ' degrees to the stem');   // within about 35 degrees of the stem's direction
    assert.ok(c.dir[1] * c.root[1] > 0);                                           // and away from it, not across it
    assert.ok(c.turnFirstHalf < 0.42 * c.sweep, 'first half turns ' + c.turnFirstHalf + ' of ' + c.sweep);              // the long open part: most of the turning is at the tip
    const reach = Math.hypot(c.tip[0] - c.root[0], c.tip[1] - c.root[1]);
    if (c.root[0] > 8 && c.root[0] < 52) assert.ok(reach > 3 * 0.3 && c.len > 4.5 * 0.3, 'a stubby hook: ' + c.len);      // (the smallest of the run is about 0.6 of the largest; near a pointed end they shrink with the stem)
  }
});

// ----- ink follows thickness: a thin Bramble stroke is drawn as a light, grainy outline -----
test('every Bramble stroke asks to be outlined, thick or thin, with one pen', () => {
  // (the user's choice: the whole style is drawn as light, grainy outlines, like the vine reference - not only fine strokes)
  const thin = shapeOf(bramble(0.3)), thick = shapeOf(bramble(1.0)), heavy = shapeOf(bramble(1.6));
  assert.ok(thin.outline && thick.outline && heavy.outline);
  assert.ok(thick.outline.lw <= 0.09 && heavy.outline.lw <= 0.09 && thick.outline.lw >= thin.outline.lw);   // the pen does not grow with the stroke: a fat stroke is a big hollow shape, not a fat line
  assert.equal(heavy.parts.filter(p => p.role === 'hole').length, 0);            // (a vine's stem is a plain ribbon: no windows)
  assert.equal(thin.parts.filter(p => p.role === 'hole').length, 0);
  assert.equal(thick.parts.filter(p => p.role === 'fleck').length, 0);
  const o = thin.outline;
  assert.ok(o.look === 'outline' && o.lw > 0.02 && o.lw < 0.25 * 0.3 && o.sketch > 0.3 && o.sketch <= 1 && o.wob > 0 && o.grain > 0 && o.over === false);   // a pen far thinner than the stroke, lightly held
  assert.equal(thin.parts.filter(p => p.role === 'fleck').length, 0);             // no specks: each would be drawn as a tiny ring
  const calm = plain(BR.sigilShape(bramble(0.3), { pts: bramble(0.3).pts, join: [false, false] }, { grain: 0 }));
  assert.ok(calm.outline && calm.outline.sketch === 0);                           // with no grain the line is whole
  const S = [bramble(0.3), line(20, 0, 20, -4, 0.3, BR_STY)], { L, R } = rolesOf(S);
  assert.ok(plain(BR.sigilShape(S[1], L[1], R[1])).outline);                      // a hook or spike placed by hand on it is outlined with it
  assert.ok(!shapeOf(line(0, 0, 60, 0, 0.3, { sty: 'thorn|spike|0.6' })).outline);   // (the older Spike style is left as it was)
});

// ----- character is a seed, not a size -----
// ----- Bramble is a vine, always -----
test('every Bramble stroke is a scroll vine, whatever its seed or size: no thorned spine', () => {
  // (user: "remove the thorny version...focus on getting this reference accurately" - the vine reference)
  for (const w of [0.2, 0.45, 0.9, 1.5]) for (let seed = 1; seed <= 40; seed++) {
    const r = shapeOf(bramble(w, { seed }));
    assert.equal(r.character, 1);
    assert.equal(count(r, p => p.role === 'spike' || p.role === 'tooth' || p.role === 'barb' || p.role === 'hole'), 0, w + '/' + seed);
    assert.ok(count(r, p => p.role === 'nub') <= 0.5 * count(r, p => p.role === 'curl' || p.role === 'arc'));     // (the odd small tick on the stem, as in the reference - far fewer than hooks)
    assert.equal(r.notches.length, 0);
    assert.ok(count(r, p => p.role === 'curl' || p.role === 'arc') >= 2, w + '/' + seed + ': hooks ' + count(r, p => p.role === 'curl' || p.role === 'arc'));
  }
  assert.equal(BR.sigilCharacter, undefined);
});

// ----- temper: curled branches and sharp arcs, by seed -----
test('a stroke\'s seed sets its temper: how many branches curl and how many are sharp arcs, and how tightly the curls wind', () => {
  // (user: "work on variable seeds for curled branches and sharp arcs". Vine reference: beside the curled hooks stand
  //  long sharp crescents - an even, open arc with a heavy outer edge that runs out to a needle point, no curl at the tip)
  const hooksOf = r => r.parts.filter(p => (p.role === 'curl' && !p.nested && !p.sprig && !p.aux) || p.role === 'arc');
  const seen = { curly: 0, mixed: 0, sharp: 0 }, tightLo = [], tightHi = [], sharpShare = [], curlyShare = [];
  for (let seed = 1; seed <= 80; seed++) {
    const tm = plain(BR.sigilTemper(seed)), r = shapeOf(bramble(0.3, { seed }));
    assert.ok(tm.curl >= 0.2 && tm.curl <= 1 && tm.tight >= 0 && tm.tight <= 1);
    assert.deepEqual(r.temper, tm);                                                // the same seed, the same temper
    const hooks = hooksOf(r), arcs = hooks.filter(p => p.role === 'arc'), curls = hooks.filter(p => p.role === 'curl');
    assert.ok(hooks.length >= 5, seed + ': hooks ' + hooks.length);
    seen[arcs.length === 0 ? 'curly' : arcs.length > curls.length ? 'sharp' : 'mixed']++;
    if (tm.curl > 0.9) assert.ok(arcs.length <= 0.35 * hooks.length, seed + ': ' + arcs.length + ' arcs of ' + hooks.length);
    if (tm.curl < 0.35) assert.ok(arcs.length >= 0.2 * hooks.length, seed + ': ' + arcs.length + ' arcs of ' + hooks.length);      // (softened by Bramble's deck - user: "Yes, add the deck" - which shares out every structure; see the averages below)
    (tm.curl < 0.35 ? sharpShare : tm.curl > 0.9 ? curlyShare : []).push(arcs.length / hooks.length);
    for (const a of arcs) {
      const full = Math.max(...a.prof), peak = a.prof.indexOf(full) / (a.prof.length - 1);
      assert.ok(a.sweep >= 40 && a.sweep <= 125, 'arc sweep ' + a.sweep);          // an open arc, not a curl
      assert.ok(a.prof[0] < 0.6 * full && peak > 0.2 && peak < 0.5 && a.prof[a.prof.length - 1] < 0.06 * full, 'not a sharp crescent');   // fattest early, then a long run to a needle point
      assert.ok(a.len > 12 * full);                                                // long for its width
    }
    assert.equal(r.parts.filter(p => p.role === 'shade').length, r.parts.filter(p => p.role === 'curl' || p.role === 'arc').length);   // arcs carry the heavy outer edge too
    const sw = curls.map(c => c.sweep); if (sw.length >= 3) (tm.tight > 0.7 ? tightHi : tm.tight < 0.3 ? tightLo : []).push(sw.reduce((a, b) => a + b) / sw.length);
  }
  assert.ok(seen.curly >= 4 && seen.mixed >= 20 && seen.sharp >= 4, JSON.stringify(seen));     // all three kinds of stroke turn up
  const mean = a => a.reduce((x, y) => x + y) / a.length;
  assert.ok(tightLo.length >= 5 && tightHi.length >= 5 && mean(tightHi) > mean(tightLo) + 50, mean(tightLo) + ' vs ' + mean(tightHi));   // tight seeds wind their curls further round
  assert.ok(sharpShare.length >= 3 && curlyShare.length >= 3 && mean(sharpShare) > mean(curlyShare) + 0.2, mean(sharpShare) + ' vs ' + mean(curlyShare));   // sharp-tempered strokes still carry far more arcs than curly ones
});

// ----- motifs: the reference's different structures, none repeated close by -----
test('a vine is built from ten different structures; the same one never stands at neighbouring places', () => {
  // (user: "make sure the same seed doesnt repeat in close proximity. use reference image to create more seeds. work on
  //  getting all the different structures". From close-ups of the vine reference: the plain hook, a hook with a smaller
  //  one nested inside, a forked hook, a fan of three, a pair curling apart, an S-scroll, a three-tipped tuft, the
  //  sharp arc, a sharp arc with a spur on its back, and the long whip.)
  const ALL = ['hook', 'nested', 'forked', 'fan', 'pair', 'ess', 'tuft', 'arc', 'spurred', 'whip', 'blade', 'comb', 'drop', 'bud', 'finial', 'spiral', 'echo', 'crook', 'pendant', 'bracket', 'fleur', 'beaded'];
  assert.deepEqual(plain(BR.SIGIL_MOTIFS.map(m => m.id)).sort(), ALL.slice().sort());
  const seen = {};
  for (let seed = 1; seed <= 140; seed++) {
    const r = shapeOf(bramble(0.3, { seed })), seq = plain(r.motifs);
    assert.ok(seq.length >= 4, seed + ': places ' + seq.length);                   // (the two ends are croziers, not in this list)
    for (let i = 0; i < seq.length; i++) { assert.ok(ALL.includes(seq[i])); seen[seq[i]] = (seen[seq[i]] || 0) + 1; assert.ok(seq[i] !== seq[i + 1] && seq[i] !== seq[i + 2], seed + ': ' + seq.join(' ')); }   // not at the next place, nor the one after
    assert.ok(new Set(seq).size >= Math.min(4, seq.length - 2), seed + ': only ' + [...new Set(seq)].join(' '));
    const by = id => r.parts.filter(p => p.motif === id);
    for (const f of by('fan')) { const kids = r.parts.filter(p => p.fan && Math.hypot(p.root[0] - f.root[0], p.root[1] - f.root[1]) < 1e-6); assert.ok(kids.length <= 2 && kids.every(k => k.len < f.len * 1.3)); }   // the others of a fan are no bigger than its first
    for (const w of by('whip')) assert.ok(w.role === 'arc' && w.len > 20 * Math.max(...w.prof));                          // a whip is long and fine
    for (const t of by('tuft')) assert.equal(t.role, 'stalk');
    for (const e of by('ess')) assert.ok(e.role === 'curl' && e.ess);
  }
  for (const id of ALL) assert.ok(seen[id] >= 8, id + ' turned up ' + (seen[id] || 0) + ' times');                           // every structure is in use
  const some = id => { for (let seed = 1; seed <= 200; seed++) { const r = shapeOf(bramble(0.3, { seed })), p = r.parts.find(q => q.motif === id); if (p) return { r, p }; } throw new Error('no ' + id); };
  const fan = some('fan'), pair = some('pair'), tuft = some('tuft'), spur = some('spurred');
  const at = (r, p, f) => r.parts.filter(q => f(q) && Math.hypot(q.root[0] - p.root[0], q.root[1] - p.root[1]) < 1e-6);
  assert.ok(at(fan.r, fan.p, q => q.fan).length >= 1);                             // (one may find no room)
  const mate = at(pair.r, pair.p, q => q.pair)[0]; assert.ok(mate && mate.dir[0] * pair.p.dir[0] < 0);                     // the pair leave the same place in opposite directions along the stem
  assert.ok(tuft.r.parts.filter(q => q.tuft && Math.hypot(q.root[0] - tuft.p.tip[0], q.root[1] - tuft.p.tip[1]) < tuft.p.len).length === 2);   // two small curls near the stalk's tip, with the tip between them
  assert.ok(spur.r.parts.some(q => q.role === 'spur' && q.len < 0.4 * spur.p.len));
});
test('structures from the segment pass: comb, drop, bud, finial, and stem ends that curl over', () => {
  // (user: "chop up the reference image into segments...go over each segment and add more seeds". The reference was
  //  gone over in twelve segments - SIGIL_VINE_SEGMENTS in _test/rigs/sigil-styles.js. Found beyond what was there:
  //  segs 0, 4, 6: a hook with two or three short teeth beside its foot;  segs 3, 9: a hook whose curled tip is a solid drop;
  //  seg 1: a slender closed leaf lying along the stem;  seg 7: a straight spear with a pair of barbs near its point;
  //  segs 0, 1: the stem itself ends by curling over.)
  const some = id => { for (let seed = 1; seed <= 300; seed++) { const r = shapeOf(bramble(0.3, { seed })), p = r.parts.find(q => q.motif === id && q.root[0] > 6 && q.root[0] < 54); if (p) return { r, p }; } throw new Error('no ' + id); };
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const comb = some('comb'), tines = comb.r.parts.filter(q => q.role === 'tine' && d(q.root, comb.p.root) < 2 * 0.3 + 0.3);
  assert.ok(comb.p.role === 'curl' && tines.length >= 2 && tines.length <= 3 && tines.every(q => q.len < 0.3 * comb.p.len), 'tines ' + tines.length);
  const drop = some('drop'), blobs = drop.r.parts.filter(q => q.role === 'drop' && q.poly.some(v => d(v, drop.p.tip) < 0.05));
  assert.ok(drop.p.role === 'curl' && blobs.length === 1 && area(blobs[0].poly) > 0);
  assert.ok(plain(BR.sigilShape(bramble(0.3), { pts: bramble(0.3).pts, join: [false, false] })).solid.length >= 1);      // (drops and heavy edges are filled)
  const bud = some('bud'), bf = Math.max(...bud.p.prof), bpk = bud.p.prof.indexOf(bf) / (bud.p.prof.length - 1);
  assert.ok(bud.p.role === 'bud' && bud.p.sweep < 30 && bud.p.prof[0] < 0.3 * bf && bpk > 0.2 && bpk < 0.45 && bud.p.len > 5 * 2 * bf && bud.p.len < 14 * 2 * bf, 'bud ' + bud.p.len / (2 * bf));   // a leaf: pointed at both ends, a few times longer than wide
  assert.ok(Math.abs(bud.p.dir[0]) > 0.85);                                        // lying along the stem
  const fin = some('finial'), barbs = fin.r.parts.filter(q => q.role === 'tine' && d(q.root, fin.p.tip) < 0.6 * fin.p.len && d(q.root, fin.p.root) > 0.4 * fin.p.len);
  assert.ok(fin.p.role === 'spear' && fin.p.sweep < 15 && barbs.length === 2, 'barbs ' + barbs.length);
  assert.ok(barbs.every(q => q.dir[0] * fin.p.dir[0] + q.dir[1] * fin.p.dir[1] < 0));                                      // swept back from the point, like an arrowhead
  for (let seed = 1; seed <= 30; seed++) {
    const r = shapeOf(bramble(0.3, { seed })), cz = r.parts.filter(p => p.crozier);
    assert.equal(cz.length, 2, seed + ': croziers ' + cz.length);
    const a = cz.find(p => p.root[0] < 30), b = cz.find(p => p.root[0] > 30);
    assert.ok(a && b && a.root[0] < 1 && b.root[0] > 59);                          // at the two ends
    assert.ok(a.dir[0] < -0.92 && b.dir[0] > 0.92, seed + ': ' + a.dir + ' / ' + b.dir);   // carrying on the way the stem was going, then curling over
    assert.ok(a.role === 'curl' && a.sweep > 150);
  }
  const J = [bramble(0.3), line(30, 0, 30, -70, 0.3, BR_STY)], L = BR.linkStrokes(J), jr = plain(BR.sigilShape(J[1], L[1], BR.sigilRoles(J, L)[1]));
  assert.equal(jr.parts.filter(p => p.crozier).length, 1);                         // an end that joins another stroke does not curl over
});
test('structures from the close-up pass: spiral, echo, crook, pendant, bracket, fleur, beaded', () => {
  // (user: "chop the references im smaller close up samples and create the structures". The vine reference was cut
  //  into small close-ups (passes/sigil-samples, SIGIL_CLOSEUPS in _test/rigs/sigil-styles.js). Found beyond what was there:
  //  'spiral': a curl wound past a full turn with a hairline under it;  'echo': hooks with a fine parallel hairline;
  //  'tallC': a tall stalk curling over only at the top;  'pendant' (the cross): a spear with mirrored curls turned out;
  //  'bracket': a short fat solid C with a bead;  'fleur': two curls turned out round a bead;  'beads': dots in curls.)
  const some = id => { for (let seed = 1; seed <= 400; seed++) { const r = shapeOf(bramble(0.3, { seed })), p = r.parts.find(q => q.motif === id && q.root[0] > 6 && q.root[0] < 54); if (p) return { r, p }; } throw new Error('no ' + id); };
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), near = (r, role, c, R) => r.parts.filter(q => q.role === role && q.poly.some(v => d(v, c) < R));
  const sp = some('spiral'); assert.ok(sp.p.role === 'curl' && sp.p.sweep > 380, 'spiral sweep ' + sp.p.sweep);
  assert.ok(near(sp.r, 'hair', sp.p.root, 0.6 * sp.p.len).length >= 1);            // its hairline
  const ec = some('echo'); assert.ok(near(ec.r, 'hair', ec.p.root, ec.p.len).length >= 1);
  for (const h of ec.r.parts.filter(q => q.role === 'hair')) assert.ok(area(h.poly) > 0 && h.poly.every(v => Number.isFinite(v[0])));
  const cr = some('crook'), cf = Math.max(...cr.p.prof); assert.ok(cr.p.role === 'curl' && cr.p.crook && cr.p.len > 2.2 * 0.3 * 4);
  assert.ok(cr.p.prof[Math.round(0.3 * (cr.p.prof.length - 1))] > 0.55 * cf);     // its stalk keeps its width (a hook's root is a hairline)
  const pd = some('pendant'), curls = pd.r.parts.filter(q => q.pendant && d(q.root, pd.p.root) < 0.6 * pd.p.len);
  assert.ok(pd.p.role === 'spear' && pd.p.sweep < 10 && curls.length >= 2 && curls.length <= 4, 'pendant curls ' + curls.length);
  const l = curls.filter(q => q.sweep && (q.dir[0] * -pd.p.dir[1] + q.dir[1] * pd.p.dir[0]) > 0).length; assert.ok(l >= 1 && l < curls.length);   // mirrored: some turn out each side
  const br = some('bracket'); assert.ok(br.p.role === 'curl' && near(br.r, 'drop', br.p.tip, 0.1).length === 1 && near(br.r, 'bead', br.p.root, 1.2).length >= 1);
  const fl = some('fleur'); assert.ok(fl.p.role === 'stalk' && fl.r.parts.filter(q => q.fleur && d(q.root, fl.p.tip) < 1e-6).length === 2 && near(fl.r, 'bead', fl.p.tip, 0.5).length >= 1);
  const bd = some('beaded'); assert.ok(bd.p.role === 'curl' && near(bd.r, 'bead', bd.p.tip, bd.p.len).length >= 1);
  const s0 = plain(BR.sigilShape(bramble(0.3), { pts: bramble(0.3).pts, join: [false, false] })); assert.ok(s0.solid.length >= 1);   // hairlines and beads are filled
});
test('the blade: a long tapered blade arc, far longer than any hook, slender, fullest near its root', () => {
  // (user, circling the left of the vine reference: "focus on getting the blade like branches....long tapered blade
  //  arcs". Measured there against the stem's width: 35 to 45 long, about one wide at the fullest, an even sweep of 60
  //  to 100 degrees, fullest in the first third and thinning all the way to a hairline; often a shorter second blade
  //  runs inside the first.)
  let blades = 0, twins = 0, longest = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const r = shapeOf(bramble(0.3, { seed })), reach = p => Math.hypot(p.tip[0] - p.root[0], p.tip[1] - p.root[1]), hooks = r.parts.filter(p => p.role === 'curl' && !p.aux).map(reach);      // (how far it gets from its root: a hook's own length winds round on itself)
    for (const b of r.parts.filter(p => p.motif === 'blade')) {
      blades++; longest = Math.max(longest, b.len);
      const full = Math.max(...b.prof), peak = b.prof.indexOf(full) / (b.prof.length - 1);
      assert.equal(b.role, 'arc');
      assert.ok(b.sweep >= 55 && b.sweep <= 105, 'sweep ' + b.sweep);
      assert.ok(b.len > 30 * 2 * full, 'a stubby blade: ' + b.len / (2 * full) + ' widths long');      // at least thirty times as long as it is wide
      assert.ok(2 * full > 0.8 * 0.3 * 0.6 && 2 * full < 1.5 * 0.3, 'width ' + 2 * full);              // about as wide as the stem
      assert.ok(peak >= 0.2 && peak <= 0.34 && b.prof[Math.round(0.6 * (b.prof.length - 1))] < 0.75 * full && b.prof[b.prof.length - 1] < 0.05 * full);   // fullest in the first third, thinning all the way
      if (hooks.length) assert.ok(reach(b) > 1.4 * Math.max(...hooks), seed + ': blade reaches ' + reach(b) + ' against a hook that reaches ' + Math.max(...hooks));
      const twin = r.parts.filter(p => p.twin && Math.hypot(p.root[0] - b.root[0], p.root[1] - b.root[1]) < 1e-6);
      if (twin.length) { twins++; assert.ok(twin[0].len < 0.8 * b.len && twin[0].len > 0.35 * b.len && twin[0].dir[0] * b.dir[0] + twin[0].dir[1] * b.dir[1] > 0.9); }   // the second blade: shorter, and setting off nearly alongside
    }
  }
  for (let seed = 1; seed <= 60; seed++) for (const w of [0.3, 0.8]) for (const p of shapeOf(bramble(w, { seed })).parts) assert.ok(p.poly.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1])), seed + ': a ' + p.role + ' with a broken point');   // (a single bad point makes the whole letter vanish)
  assert.ok(blades >= 40, 'blades ' + blades);                                     // they are common
  assert.ok(twins >= 8 && twins < blades, 'twins ' + twins + ' of ' + blades);
  assert.ok(longest > 24 * 0.3, 'longest ' + longest);                             // the big ones run 25 stem-widths and more
});
test('the crest: where two Bramble strokes cross squarely, the reference ornament grows round the crossing, part for part', () => {
  // (user: "Centre ornament", then "the ornament pattern structure needs work to be identical...check what all structure
  //  the ornament is comprised of and then try". Inventory from close-ups of the vine reference (around x 378, y 430 to
  //  700), top to bottom, everything mirrored about the upright:
  //   crown   - two small up-curved prongs a side on the spear, above the bar
  //   gable   - a pair of long lines sloping from under the crown down and out to the bar, each ending in a small upturned curl
  //   horn    - a pair of tall hooks standing on the bar outside the gable, curling in at the top
  //   brow    - a short arched line a side just under the bar
  //   bead    - a row of dots under the bar, and a ring on the upright below them
  //   lyre    - a big pair hanging under the bar: out, down, and curling back in and up; a smaller pair nested inside (inner)
  //   lens    - a pair of leaf lines hugging the upright lower down, making it a long lens
  //   chalice - a pair rising from low on the upright, up and out, tips hooked over; a small curl a side inside it (cup)
  //   anchor  - a pair of scrolls at the foot curling out and up, their tips solid drops; a tiny pair under them (toe))
  const S = [bramble(0.3), line(30, -8, 30, 8, 0.3, BR_STY)], { L, R } = rolesOf(S);
  assert.equal(R[0].crests.length, 1);                                             // the longer stroke is the upright: it carries the ornament
  assert.ok(Math.hypot(R[0].crests[0].p[0] - 30, R[0].crests[0].p[1]) < 0.05 && Math.abs(R[0].crests[0].bar[1]) > 0.99);
  assert.ok(!R[1].crests && R[1].hush.length === 1);                               // the bar stays quiet round the crossing
  const r = plain(BR.sigilShape(S[0], L[0], { others: [S[1]], ...R[0] })), cr = r.parts.filter(p => p.crest), u = 1.35 * 0.3;      // (the ornament's own unit: 1.35 key sizes)
  const n = {}; for (const p of cr) if (p.role !== 'shade') n[p.crest] = (n[p.crest] || 0) + 1;
  assert.deepEqual(n, { crown: 4, gable: 2, horn: 2, brow: 2, bead: 6, ring: 1, lyre: 2, inner: 2, lens: 2, chalice: 2, cup: 2, anchor: 2, drop: 2, toe: 2 });
  for (const a of cr.filter(p => p.side === 1 && p.root)) {                        // every piece has its mirror image across the upright
    const b = cr.find(p => p.side === -1 && p.crest === a.crest && Math.abs(p.root[0] - a.root[0]) < 1e-6 && Math.abs(p.root[1] + a.root[1]) < 1e-6 && Math.abs(p.len - a.len) < 1e-6);
    assert.ok(b && Math.abs(b.tip[0] - a.tip[0]) < 1e-6 && Math.abs(b.tip[1] + a.tip[1]) < 1e-6, 'no mirror for a ' + a.crest);
  }
  const one = id => cr.find(p => p.crest === id && p.side === 1 && p.role !== 'shade'), x = p => (p.root[0] - 30) / u, tipX = p => (p.tip[0] - 30) / u, tipY = p => Math.abs(p.tip[1]) / u, rootY = p => Math.abs(p.root[1]) / u;
  // (the upright runs along x; its long side from the crossing is +x, "down" in the reference; "out" is away from the upright)
  assert.ok(x(one('crown')) < -4 && tipX(one('crown')) < x(one('crown')));                               // on the short side, pointing on up the spear
  const g = one('gable'); assert.ok(x(g) < -4 && rootY(g) < 0.5 && tipY(g) > 5 && Math.abs(tipX(g)) < 2.5, 'gable ' + tipX(g) + ', ' + tipY(g));   // from high on the spear down and out to the bar
  const h = one('horn'); assert.ok(rootY(h) > 3.5 && Math.abs(x(h)) < 1 && tipX(h) < -4 && tipY(h) < rootY(h), 'horn ' + tipX(h) + ', ' + tipY(h));   // stands on the bar, rises, leans in at the top
  const ly = one('lyre'), inn = one('inner'); assert.ok(x(ly) > 0.5 && x(ly) < 3 && ly.len > 1.6 * inn.len && ly.sweep > 180 && tipY(ly) > 1, 'lyre');   // hangs under the bar, wound more than half a turn, clear of the upright
  assert.ok(Math.max(...ly.poly.map(q => Math.abs(q[1]))) / u > 3.5);                                   // and swings well out
  const ch = one('chalice'); assert.ok(x(ch) > 14 && tipX(ch) < x(ch) - 3 && tipY(ch) > 3.5, 'chalice ' + tipX(ch) + ', ' + tipY(ch));   // rises from low on the upright, up and out
  const an = one('anchor'); assert.ok(x(an) > x(ch) && an.sweep > 180);                                // the foot is below the chalice
  assert.ok(cr.filter(p => p.crest === 'drop').every(d => d.role === 'drop') && r.solid.length >= 8);  // beads and drops are filled
  const ring = cr.find(p => p.crest === 'ring'); assert.ok(Math.abs(ring.poly.reduce((s, q) => s + q[1], 0)) < 1e-3);   // the ring sits on the upright
  const xs = cr.filter(p => p.root).map(x); assert.ok(Math.min(...xs) > -7.5 && Math.max(...xs) < 27 && Math.max(...xs) > 20);   // about 7 of its units up the short side, 26 down the long one
  assert.equal(r.parts.filter(p => p.motif && p.root[0] > 30 - 7 * u && p.root[0] < 30 + 26 * u).length, 0);     // no chance structure stands in the ornament
  const bar = plain(BR.sigilShape(S[1], L[1], { others: [S[0]], ...R[1] }));
  assert.equal(bar.parts.filter(p => p.crest).length, 0);
  assert.equal(bar.parts.filter(p => p.motif && !p.crozier && Math.abs(p.root[1]) < 1).length, 0);
  // with little room it is made smaller, never cut off
  const tight = [line(0, 0, 14, 0, 0.3, BR_STY), line(4, -3, 4, 3, 0.3, BR_STY)], q = rolesOf(tight), small = plain(BR.sigilShape(tight[0], q.L[0], { others: [tight[1]], ...q.R[0] })).parts.filter(p => p.crest && p.root);
  assert.ok(small.length >= 20 && small.every(p => p.root[0] > 0.2 && p.root[0] < 13.8));
  // not for a slanting crossing, a stroke that only touches, or another style
  const slant = rolesOf([bramble(0.3), line(20, -6, 40, 6, 0.3, BR_STY)]).R, tee = rolesOf([bramble(0.3), line(30, 0, 30, 30, 0.3, BR_STY)]).R;
  assert.ok(!(slant[0] && slant[0].crests) && !(tee[0] && tee[0].crests) && !(tee[1] && tee[1].crests));
  const sp = { sty: 'spire|auto|0.6', seed: 5 }, mixed = rolesOf([line(0, 0, 60, 0, 0.3, sp), line(30, -8, 30, 8, 0.3, sp)]).R;
  assert.ok(!(mixed[0] && mixed[0].crests));
});
test('two Bramble strokes drawn close together do not share a temper; far apart they may', () => {
  const tm = seed => plain(BR.sigilTemper(seed));
  const alike = (a, b) => Math.abs(a.curl - b.curl) < 0.2 && Math.abs(a.tight - b.tight) < 0.25;
  const near = [bramble(0.3, { seed: 9 }), line(0, 2.5, 60, 2.5, 0.3, { ...BR_STY, seed: 9 }), line(0, 5, 60, 5, 0.3, { ...BR_STY, seed: 9 })], a = rolesOf(near).R;
  assert.deepEqual(a[0].temper, tm(9));                                            // the first keeps the temper its seed gives
  assert.ok(!alike(a[0].temper, a[1].temper) && !alike(a[1].temper, a[2].temper) && !alike(a[0].temper, a[2].temper), JSON.stringify(a.map(x => x.temper)));
  const far = [bramble(0.3, { seed: 9 }), line(0, 300, 60, 300, 0.3, { ...BR_STY, seed: 9 })], b = rolesOf(far).R;
  assert.deepEqual(b[1].temper, tm(9));
  const L = BR.linkStrokes(near), r1 = plain(BR.sigilShape(near[1], L[1], a[1]));
  assert.deepEqual(r1.temper, a[1].temper);                                        // and the stroke is drawn with the temper it was given
  assert.notDeepEqual(r1.motifs, shapeOf(near[1]).motifs);
});

// ----- Spire: a fourth style, from the second reference, on Bramble's stem and ink line -----
test('Spire: eleven structures from the second reference, drawn in Bramble\'s outline, ending in needles', () => {
  // (user: "use this image for new samples. make sure to preserve the outline styles....implement new style non
  //  destructively", then "use the same outline style from brambles". Close-ups: passes/sigil-samples/spire-close*.png)
  const SP = { sty: 'spire|auto|0.6' }, ALL = ['spire', 'sparkle', 'chain', 'eye', 'crescent', 'knot', 'drip', 'swag', 'harpoon', 'arch', 'steeple', 'nest', 'eyelet', 'crossarc', 'thornarc', 'pendcurl', 'tassel', 'garland', 'yoke', 'lancet', 'flick', 'pickets', 'canopy', 'cradle', 'sickle'];
  assert.deepEqual(plain(BR.SIGIL_MOTIFS.map(m => m.id)).includes('sparkle'), false);                // Bramble's own list is untouched
  assert.deepEqual(plain(BR.SPIRE_MOTIFS.map(m => m.id)).sort(), ALL.slice().sort());
  const seen = {};
  for (let seed = 1; seed <= 120; seed++) {
    const st = line(0, 0, 60, 0, 0.3, { ...SP, seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
    assert.ok(r && r.outline && r.outline.look === 'outline' && r.outline.sketch > 0, 'drawn with Bramble\'s pen');
    const seq = r.motifs;
    for (let i = 0; i < seq.length; i++) { seen[seq[i]] = (seen[seq[i]] || 0) + 1; assert.ok(seq[i] !== seq[i + 1] && seq[i] !== seq[i + 2], seed + ': ' + seq.join(' ')); }
    assert.equal(r.parts.filter(p => p.crozier).length, 0);                       // no curled-over ends:
    assert.equal(r.parts.filter(p => p.needleEnd && p.role === 'spear' && Array.isArray(p.tip)).length, 2);      // a needle at each
    for (const p of r.parts) assert.ok(p.poly.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1])));
    const filled = new Set(['shade', 'drop', 'hair', 'bead']);
    for (const p of r.parts) if (['star', 'ring', 'eye', 'knot', 'melt', 'fang'].includes(p.role)) assert.ok(!filled.has(p.role));   // the new pieces are outlined, like Bramble's branches
  }
  for (const id of ALL) assert.ok(seen[id] >= 10, id + ' turned up ' + (seen[id] || 0));
  const S = [line(0, 0, 60, 0, 0.3, { sty: 'bramble|auto|0.6', seed: 4 }), line(0, 30, 60, 30, 0.3, { ...SP, seed: 4 })], L = BR.linkStrokes(S), R = plain(BR.sigilRoles(S, L));
  assert.ok(R[0].hand && R[1].hand && R[0].hand.key === R[1].hand.key);          // one Hand across Bramble and Spire, so they mix
});

test('Spire, from the vine area: blades and arcs added (the first eleven kept), and beads that hang by gravity', () => {
  // (user: "add more seeds related to the blades and arcs using this area of the close ups...make sure the beads reactive
  //  to gravity", then "make sure to not override any existing seeds")
  const ids = plain(BR.SPIRE_MOTIFS.map(m => m.id));
  assert.deepEqual(ids.slice(0, 10), ['spire', 'sparkle', 'chain', 'eye', 'crescent', 'knot', 'drip', 'swag', 'harpoon', 'arch']);   // the existing ones, first and in order
  const some = id => { for (let seed = 1; seed <= 400; seed++) for (const ang of [0, 0.7, 1.4]) { const P = Array.from({ length: 21 }, (_, i) => [i * 3 * Math.cos(ang), i * 3 * Math.sin(ang)]); const st = mk(P, 0.3, { sty: 'spire|auto|0.6', seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] })); if (r.parts.some(q => q.motif === id)) return { r, ang }; } throw new Error('no ' + id); };
  const box = P => { const ys = P.map(q => q[1]); return [Math.min(...ys), Math.max(...ys)]; };
  for (const id of ['tassel', 'garland', 'pendcurl']) for (const ang of [0, 0.7, 1.4]) {
    let found = null; for (let seed = 1; seed <= 400 && !found; seed++) { const P = Array.from({ length: 21 }, (_, i) => [i * 3 * Math.cos(ang), i * 3 * Math.sin(ang)]), st = mk(P, 0.3, { sty: 'spire|auto|0.6', seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] })); if (r.parts.some(q => q.motif === id)) found = r; }
    if (!found) continue;
    if (id === 'tassel') { const rg = found.parts.filter(q => q.motif === 'tassel' && q.role === 'ring'); for (const q of rg) { const [y0, y1] = box(q.poly), xs = q.poly.map(v => v[0]); assert.ok(y1 - y0 > Math.max(...xs) - Math.min(...xs), 'a hanging bead stands upright'); } }
  }
  const g = some('garland'), hair = g.r.parts.filter(q => q.motif === 'garland' && q.role === 'hair');
  assert.ok(hair.length >= 3);
  const ys = hair.map(q => Math.max(...q.poly.map(v => v[1]))), mid = ys[Math.floor(ys.length / 2)];
  assert.ok(mid > ys[0] - 1e-6 || mid > ys[ys.length - 1] - 1e-6, 'a garland sags below its ends');      // (screen y is down)
  const st = some('steeple'); assert.ok(st.r.parts.some(q => q.motif === 'steeple' && q.role === 'spear'));
  for (const id of ['nest', 'eyelet', 'crossarc', 'thornarc']) some(id);
  // (user: "find the blade and arc variants you missed within the reference and add them as seeeds")
  assert.deepEqual(ids.slice(0, 18), ['spire', 'sparkle', 'chain', 'eye', 'crescent', 'knot', 'drip', 'swag', 'harpoon', 'arch', 'steeple', 'nest', 'eyelet', 'crossarc', 'thornarc', 'pendcurl', 'tassel', 'garland']);   // the earlier ones kept, in order
  for (const id of ['yoke', 'lancet', 'flick', 'pickets', 'canopy', 'cradle', 'sickle']) some(id);
  const ln = some('lancet'), lp = ln.r.parts.filter(q => q.motif === 'lancet' && q.role === 'lancet'); assert.ok(lp.length >= 2 && lp.filter(q => q.hole).length * 2 === lp.length);   // a closed loop, open inside (each lancet one outline and one hole)
  const cr = some('cradle'), bowl = cr.r.parts.filter(q => q.cradle); assert.ok(bowl.length === 2 && bowl.every(q => q.tip[1] < q.root[1] + 1e-6), 'the bowl opens up');
});
test('Spire: the swag and the side-chain hang by gravity, at any angle of the stroke', () => {
  // (user: "Yes, gravity for them")
  const runs = { swag: 0, chain: 0 };
  for (const ang of [0, 0.5, 1.0, 1.5]) for (let seed = 1; seed <= 200; seed++) {
    const P = Array.from({ length: 21 }, (_, i) => [i * 3 * Math.cos(ang), i * 3 * Math.sin(ang)]), st = mk(P, 0.3, { sty: 'spire|auto|0.6', seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
    for (const id of ['swag', 'chain']) {
      const hair = r.parts.filter(q => q.motif === id && q.role === 'hair'); if (hair.length < 4) continue;
      const all = hair.map(q => { const xs = q.poly.map(v => v[0]), ys = q.poly.map(v => v[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; });
      const groups = [[all[0]]]; for (let k = 1; k < all.length; k++) { const l = groups[groups.length - 1], q = l[l.length - 1]; if (Math.hypot(all[k][0] - q[0], all[k][1] - q[1]) < 1.5 && !(ang > 1.3 && Math.abs(all[k][0] - q[0]) > 0.5)) l.push(all[k]); else groups.push([all[k]]); }      // (one stroke may carry two chains, or a swag's two strands; beside an upright stem a sideways step starts the next chain)
      for (const pts of groups.filter(g => g.length >= 4)) {
        const lowest = Math.max(...pts.map(q => q[1]));
        if (ang > 1.3 && id === 'chain') { const xs = pts.map(q => q[0]); assert.ok(Math.max(...xs) - Math.min(...xs) < 0.6, 'beside an upright stem it hangs straight down'); }
        else assert.ok(lowest >= Math.max(pts[0][1], pts[pts.length - 1][1]) - 1e-6, id + ': sags below its ends (screen y is down)');
      }
      runs[id]++;
    }
  }
  assert.ok(runs.swag >= 5 && runs.chain >= 5, JSON.stringify(runs));
});
test('Spire: the same structure never stands close to another of its kind, on one stroke or across strokes', () => {
  // (user: "make sure the seeds dont become repetitive near proximity". Strokes are shaped in drawing order; each is
  //  handed what the strokes before it placed (opts.avoid) and returns its own (placed).)
  let clashes = 0, pairs = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const S = [0, 3, 6].map((y, k) => line(0, y, 60, y, 0.3, { sty: 'spire|auto|0.6', seed: seed + 13 * k })), L = BR.linkStrokes(S), R = BR.sigilRoles(S, L), all = [];
    S.forEach((st, i) => { const r = BR.sigilShape(st, L[i], { avoid: all.slice(), ...(R[i] || {}) }); all.push(...plain(r.placed)); });
    const U = 0.3, nearR = 10 * 2.4 * U;
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (all[a].id === all[b].id) { pairs++; if (Math.hypot(all[a].p[0] - all[b].p[0], all[a].p[1] - all[b].p[1]) < nearR) clashes++; }
  }
  assert.ok(pairs > 100, 'pairs ' + pairs);
  assert.ok(clashes <= 0.02 * pairs, clashes + ' of ' + pairs + ' same-kind pairs stand close');   // (only where every structure is near already)
  // Bramble returns the list too (for its deck: user, "Yes, add the deck"), but keeps no proximity rule of its own
  assert.ok(Array.isArray(plain(BR.sigilShape(line(0, 0, 60, 0, 0.3, { sty: 'bramble|auto|0.6', seed: 3 }), { pts: line(0, 0, 60, 0, 0.3).pts, join: [false, false] }, { avoid: [{ id: 'hook', p: [10, 0] }] })).placed));
});

test('a heavier brush gives bolder Bramble and Spire ornaments, not giant ones', () => {
  // (user: "brush size is fragile, slightly large brush size is creating extremely large strokes". At the app's default
  //  brush of 1.2 the ornaments reached four times as far as at 0.3, the size they were tuned at.)
  const reach = (sty, w) => { let t = 0; for (let seed = 1; seed <= 12; seed++) { const st = line(0, 0, 30, 0, w, { sty, seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] })); let y0 = 1e9, y1 = -1e9; for (const p of r.parts) for (const q of p.poly) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } t += y1 - y0; } return t / 12; };
  for (const sty of ['bramble|auto|0.6', 'spire|auto|0.6']) {
    const r3 = reach(sty, 0.3), r12 = reach(sty, 1.2), r2 = reach(sty, 2);
    assert.ok(r12 < 1.8 * r3, sty + ': at 1.2 the ornaments reach ' + (r12 / r3).toFixed(2) + 'x as far as at 0.3');      // (it was about 3.8x)
    assert.ok(r2 < 2.6 * r3 && r2 > r12 * 0.95, sty + ': still grows, gently');
  }
});

test('stress cases: upright chains stay on the page, short big-brush strokes stay in scale, long hairlines stay quick', () => {
  // (user: "stress test the brushes and keep conditioning it, then apply fixes if necessary". Full run: node _test/stress/sigil-stress.js)
  const far = (st, r) => { const P = []; for (let k = 0; k + 1 < st.pts.length; k += 2) P.push([st.pts[k], st.pts[k + 1]]); let m = 0; for (const p of r.parts) for (const q of p.poly) { let b = Infinity; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], c = P[i + 1], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0; b = Math.min(b, Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy)); } m = Math.max(m, b); } return m; };
  for (let seed = 1; seed <= 6; seed++) {      // a swag on an upright stroke at the finest brush ran 860 units off the page
    const st = mk(Array.from({ length: 61 }, (_, i) => [0, -i * 0.2]), 0.03, { sty: 'spire|auto|0.6', seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
    assert.ok(far(st, r) < 2 * 12, 'seed ' + seed + ' reaches ' + far(st, r));
  }
  for (const sty of ['bramble|auto|0.6', 'spire|auto|0.6']) for (let seed = 1; seed <= 4; seed++) {      // a 6-unit stroke at brush 4 threw blades 3x its length
    const st = mk(Array.from({ length: 21 }, (_, i) => [i * 0.3, 0.2 * Math.sin(i)]), 4, { sty, seed }), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
    assert.ok(far(st, r) < 2.6 * 6, sty + ' seed ' + seed + ' reaches ' + far(st, r).toFixed(1));
  }
  const t0 = Date.now(), st = mk(Array.from({ length: 401 }, (_, i) => [i * 0.2, 4 * Math.sin(i * 0.0225)]), 0.03, BR_STY), r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
  assert.ok(r.motifs.length <= 125, 'places ' + r.motifs.length);      // an 80-unit hairline stroke had about 800
  assert.ok(Date.now() - t0 < 1500);
});

module.exports = { BR, plain, mk, line, arc, arcR, grow, crosses, turn, onLine };

test('Bramble and Spire: every saved structure can turn up, and is drawn when picked', () => {
  // (user: "i need to make sure that every type of seed has a chance to appear". A structure added to SIGIL_MOTIFS or
  //  SPIRE_MOTIFS that no stroke ever picks, or that is picked but falls back to something else, fails here.)
  for (const style of ['bramble', 'spire']) {
    const list = plain((style === 'spire' ? BR.SPIRE_MOTIFS : BR.SIGIL_MOTIFS).map(m => m.id)), drawn = {};
    for (const [L, w] of [[6, 0.3], [10, 0.5], [30, 0.3]]) for (let seed = 1; seed <= 60; seed++) {
      const P = Array.from({ length: 21 }, (_, i) => [i * L / 20, Math.sin(i / 4) * L / 12]), st = mk(P, w, { sty: style + '|auto|0.6', seed });
      const r = plain(BR.sigilShape(st, { pts: st.pts, join: [false, false] }));
      for (const q of r.parts) if (q.motif) drawn[q.motif] = (drawn[q.motif] || 0) + 1;
    }
    for (const id of list) assert.ok(drawn[id] > 0, style + ': ' + id + ' never appears');
  }
});
