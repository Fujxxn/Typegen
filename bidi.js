/* TGBidi: text direction. Which way each letter of a line reads and the order they are drawn in, by the Unicode
   Bidirectional Algorithm (UAX 9: explicit marks, isolates, numbers, brackets, spaces at a line's end), and which letters
   of a joined script (Arabic, Syriac, N'Ko…) hold on to each other, so a word is never cut where its letters join.
   No DOM. Places are places in the string (UTF-16), as everywhere in the app.
   The tables are Unicode 15's (Bidi_Class, Joining_Type, bracket and mirror pairs): runs of characters as gaps and
   lengths in base 36, all others left-to-right letters / letters that do not join.
   Test: node --test _test/bidi.test.js */
(() => {
'use strict';
const CLASSES = {
  R: '13k,1a,2,3,3,2.1j,ch.16,a.1,5.2,2.n,5,a,4,6.16,4.3,4og,179q,2.9,2.11,2i9.7y,2.68,4,3.4,5.13,4.3,2.4k,3.29,8.cf,1t.7z,'
    + 'w.17,3.i,1t.1b,1t.h,5.3d,16o1.5r,8.30,8.mc,29.1r,29.4v,75.73',
  AL: '16w,3,2,e.1b,z.2,2.2s,g.1,8.1,b.m,2.t,s.2i,c.e,4h.1b,3.5,9.15,1bwn.dp,j.3i,y.c,38.3y,2rm.z,5.7,b.5,ap.1o,1g.l,c.u,'
    + '17nl.27,1t.27,4x.6n,3.d',
  AN: '16o.5,2j.9,2.1,35,c3.1,29,1ff2.9,87.u',
  EN: '1c.9,3d.1,6,187.9,513,4.5,7.9,sf.j,175h.9,qw.q,161f.1d,4xt.a,25i.9',
  ES: '17,2,6dp.1,f.1,av,16vr,mx.1,4o,2',
  ET: 'z.2,3h.3,b.1,ym,3e.1,2o,p4.1,8,6u,7c,g6,1wc,1n9.4,30.1b,2n,6d,qhx.1,h0m,a.1,49.2,63.1,4.1,6bb.3,12jj',
  CS: '18,2.1,b,2u,12k,55v,l,17v0,2,3,53,2.1,b',
  NSM: 'lc.33,7o.6,7c.18,2,2.1,2.1,2,21.a,1d.k,h,2u.6,3.5,3.1,2.3,10,v.q,2k.a,1n.8,a,p.3,2.8,2.2,2.4,18.2,1p.7,17.n,2.v,1k,2,'
    + '5.7,5,4.6,b.1,u,1n,5.3,9,l.1,r,3.1,1m,5.1,5.1,3.2,4,v.1,4,c.1,1m,5.4,2.1,5,l.1,n.5,2,1n,3,2.3,9,8.1,c.1,v,1q,d,1f,4,'
    + '1k,2.2,6.2,2.3,8.1,c.1,u,1n,g.1,l.1,t.1,1m.1,5.3,9,l.1,u,21,8.2,2,2j,3.6,d.7,2r,3.8,c.6,22.1,s,2,2,1k.d,2.4,2.1,6.a,'
    + '2.z,a,2v.3,2.5,2.1,3.1,q.1,5.2,h.3,e,3.1,7,g,jk.2,qb.2,u.1,v.1,v.1,1t.1,2.6,9,3.a,a,1a.2,2,3a.1,z,3b.2,5.1,a,7.2,64.1,'
    + '3,1n,2.6,2,2,3.7,7.9,3,1d.u,1e.3,1d,2.4,2,6,15.8,d.1,x.3,3.1,2.2,1l,2.1,4,2.2,1n.7,3.1,49.2,2.c,2.6,5,7,4.1,5j.1r,'
    + 'k1.w,2db.2,3y,2p.v,ff.3,30.1,n9x.3,2.9,x.1,29.1,7l,4,5,q.1,6,48.1,r.h,e,13.7,q.a,1b.2,1d,3.3,3.1,14,1w.5,3.1,3.1,d,9,'
    + '1c,1g,2.2,3.1,6.1,2,17.1,9,6n,3,5,fn5,ki.f,h.f,r2,6b,46.4,1af.2,2.1,6.3,15.2,5,4m.1,fy.3,as.1,29.2,1z.a,1e.3,3g,1j.e,'
    + '16,3.1,b.2,1e.3,3.1,8,1q.2,11.4,2.7,1r,d.1,1h.8,b.3,3,2o.2,3,2.1,7,3,4e,4.7,m.1,1m.1,4,12.6,4.4,5g.7,3.2,2,o,2d.5,2,'
    + '5.1,2.1,6n.3,7.1,2.1,s.1,2e.7,3,2.1,2z,2,3.5,2,2u.2,3.3,2.4,78.8,2.1,75.1,2,5,41.3,3.1,5,x.5,3.1,15.5,3.3,9,a.5,3.2,'
    + '1b.c,2.1,bb.6,2.5,2d.l,3.6,2.1,2.1,3f.5,4,2.1,2.6,2,21.1,4,2,9o.1,c.1,1h.4,6,2,45a,7.e,asb.4,1o.6,t5,1s.3,2a,f5l.1,'
    + '3mq.19,3.m,f5.2,i.7,3.6,v.3,45.2,1j0.1i,5.1d,9,f,n.4,2.e,11t.6,2.g,3.6,2.1,2.4,2t,4h.6,ag,1q.3,e5.3,rl.6,32.6,gzhy.6n',
  BN: '0.8,6.d,2s.5,2.p,e,4m9,1kt.2,2b.5,5.5,17q9.v,7k,6p.8,6.1,119d.3,440.7,96s.1,1ekf.1,1ekf.1,1ekf.1,1ekf.1,1ekf.1,1ekf.1,'
    + '1ekf.1,1ekf.1,1ekf.1,1ekf.1,1ekf.1,1ekf.75,6p.f',
  B: 'a,3,f.2,2v,690',
  S: '9,2,k',
  WS: 'c,k,4f4,1vk.a,u,1j,335',
  ON: 'x.1,4.4,h.5,r.5,r.3,z,5.3,2.1,2.1,5,2.2,3.4,o,w,ci.1,8.d,3.d,6.8,2.g,39.1,9,6.1,2,33,b8,3.1,3c.1,7.1,5r,b,7h.3,sa.5,2,'
    + '3i.6,jg.3,ur.9,2v,ij.1,9g.9,7.a,8m,4.1,49.x,14u,2.2,c.2,e.2,e.2,e.1,i.n,e.e,2.p,u.2,e.2,36.1,2.3,2.1,b,2.2,6.5,2,2,2,'
    + 'h.1,5.4,6.3,3.f,16.2,5.3l,3.81,1y.p,2.40,q.a,m.13,2r.ch,2.9e,75.hf,3.v,2.2w,6e.5,f.6,75.2l,z.p,2.2g,d.5x,r.b,6.3,4.o,'
    + 'g,6.1,6.2,2k.1,4,2j,5h.z,1m.1,1e.f,t.2,1f.e,d.3,4o.3,2s.1,w,535.1r,h3l.1i,93.2,2s,b.1,3l.x,2v,4g.3,21.3,kz.1,g5v.h,3k,'
    + '1a.2,h.9,n.v,2,3,2.8,2.1,3.2,2,3,46.1,4.4,h.5,r.5,r.a,3h.2,4.6,b.4,78,1r.24,4.c,4,1hb,ey.6,103.j,16j.c,1ux.7,5.g,fsh,'
    + 'jd3.1,m.1t,4,57.2e,p1,1m,1m,1m,1m,4kt.1,7j.17,5.2r,d.e,3.e,2.e,2.10,m.4,w,1n.5,1q,4z.5,4b.rb,5.g,4.c,4.3a,5.2m,7.b,5,'
    + 'g.b,5.1j,9.9,7.13,9.t,3.1,27.9f,d.d,3.c,4.8,8.19,2.6,9.d,5.8,8.8,8.42,2.1i',
  LRE: '6cq',
  RLE: '6cr',
  LRO: '6ct',
  RLO: '6cu',
  PDF: '6cs',
  LRI: '6ee',
  RLI: '6ef',
  FSI: '6eg',
  PDI: '6eh',
};
const JOINING = {
  D: '17k,6,2,2.4,5.c,2.6,2.1,10.1,9.f,j.11,2.1,a,2,2.1,15.2,3,j.2,6.3,2.8,2,2,2.1,w.a,4.e,3.3,2,3.2,3.5,23.w,2f.4,3,2.9,2,'
    + 'b,2.3,3,u,3.4,j.9,6.1,3.5,2.e,30f,p.2g,f.x,2,sd2.1d,jf3.4,f.3,2.4,2.2,b.3,42,2,4.2,2.1,2,3,t.1,9f.w,2,el.2,2.g,d.2,'
    + 't.3,3.b,1b,2.1,5,3.1,2.1,2,3,6,16wm.1v',
  R: '17m.3,2,2,6.3,m,15.2,2.2,h.h,13,3.8,2,2,3.1,2,p.1,x,5.4,5,a,2,2,3,u,c.2,g.1,5,2.1,4.1,5j,6.1,2,b,2.2,f,2.1,6.i,c,s.2,'
    + '2,3.1,7,1ez0,2,2.1,4.4,b,4,3,b,42,2.2,4,3,2.1,2,o.3,ae,ep,x,w.1,1r.2,3.1,3,5.1,6',
  L: 'x9u,jff,a,fd,jv',
  C: '18g,ca,3t.2,32d,1kz',
  T: '4t,gj.33,7o.6,7c.18,2,2.1,2.1,2,21.a,2,1b.k,h,2u.6,3.5,3.1,2.3,y,2,v.q,2k.a,1n.8,a,p.3,2.8,2.2,2.4,18.2,1p.7,17.n,2.v,'
    + '1k,2,5.7,5,4.6,b.1,u,1n,5.3,9,l.1,r,3.1,1m,5.1,5.1,3.2,4,v.1,4,c.1,1m,5.4,2.1,5,l.1,n.5,2,1n,3,2.3,9,8.1,c.1,v,1q,d,'
    + '1f,4,1k,2.2,6.2,2.3,8.1,c.1,u,1n,3,7,6.1,l.1,t.1,1m.1,5.3,9,l.1,u,21,8.2,2,2j,3.6,d.7,2r,3.8,c.6,22.1,s,2,2,1k.d,2.4,'
    + '2.1,6.a,2.z,a,2v.3,2.5,2.1,3.1,q.1,5.2,h.3,e,3.1,7,g,jk.2,qb.2,u.1,v.1,v.1,1t.1,2.6,9,3.a,a,1a.2,2,3a.1,z,3b.2,5.1,a,'
    + '7.2,64.1,3,1n,2.6,2,2,3.7,7.9,3,1d.u,1e.3,1d,2.4,2,6,15.8,d.1,x.3,3.1,2.2,1l,2.1,4,2.2,1n.7,3.1,49.2,2.c,2.6,5,7,4.1,'
    + '5j.1r,ek,3.1,r.4,1e.4,6.5,2p.w,2db.2,3y,2p.v,ff.3,30.1,n9x.3,2.9,x.1,29.1,7l,4,5,q.1,6,48.1,r.h,e,13.7,q.a,1b.2,1d,'
    + '3.3,3.1,14,1w.5,3.1,3.1,d,9,1c,1g,2.2,3.1,6.1,2,17.1,9,6n,3,5,fn5,ki.f,h.f,5s,6y.2,ea,6b,46.4,1af.2,2.1,6.3,15.2,5,'
    + '4m.1,fy.3,as.1,29.2,1z.a,1e.3,3g,1j.e,16,3.1,b.2,1e.3,3.1,8,1q.2,11.4,2.7,1r,d.1,1h.8,b.3,3,2o.2,3,2.1,7,3,4e,4.7,m.1,'
    + '1m.1,4,12.6,4.4,5g.7,3.2,2,o,2d.5,2,5.1,2.1,6n.3,7.1,2.1,s.1,2e.7,3,2.1,2z,2,3.5,2,2u.2,3.3,2.4,78.8,2.1,75.1,2,5,'
    + '41.3,3.1,5,x.9,15.5,3.3,9,a.5,3.2,1b.c,2.1,bb.6,2.5,2,2b.l,3.6,2.1,2.1,3f.5,4,2.1,2.6,2,21.1,4,2,9o.1,c.1,1h.4,6,2,'
    + '44u.g,7.e,asb.4,1o.6,t5,1s.3,2a,f5l.1,2.3,3ml.19,3.m,f5.2,a.f,3.6,v.3,45.2,1j0.1i,5.1d,9,f,n.4,2.e,11t.6,2.g,3.6,2.1,'
    + '2.4,2t,4h.6,ag,1q.3,e5.3,rl.6,32.7,gzau,v.2n,3l.6n',
};
const MIRROR = '()<>[]{}«»༺༻༼༽᚛᚜‹›⁅⁆⁽⁾₍₎∈∋∉∌∊∍∕⧵∟⯾∠⦣∡⦛∢⦠∤⫮∼∽≃⋍≅≌≒≓≔≕≤≥≦≧≨≩≪≫≮≯≰≱≲≳≴≵≶≷≸≹≺≻≼≽≾≿⊀⊁⊂⊃⊄⊅⊆⊇⊈⊉⊊⊋⊏⊐⊑⊒⊘⦸⊢⊣⊦⫞⊨⫤⊩⫣⊫⫥⊰⊱⊲⊳⊴⊵⊶⊷⊸⟜⋉⋊⋋⋌⋐⋑⋖⋗⋘⋙⋚⋛⋜⋝⋞⋟⋠⋡⋢⋣⋤⋥⋦⋧⋨⋩⋪⋫⋬⋭⋰⋱⋲⋺⋳⋻⋴⋼⋶⋽⋷⋾⌈⌉⌊⌋〈〉❨❩❪❫❬❭❮❯❰❱❲❳❴❵⟃⟄⟅⟆⟈⟉⟋⟍⟕⟖⟝⟞⟢⟣⟤⟥⟦⟧⟨⟩⟪⟫⟬⟭⟮⟯⦃⦄⦅⦆⦇⦈⦉⦊⦋⦌⦍⦐⦎⦏⦑⦒⦓⦔⦕⦖⦗⦘⦤⦥⦨⦩⦪⦫⦬⦭⦮⦯⧀⧁⧄⧅⧏⧐⧑⧒⧔⧕⧘⧙⧚⧛⧨⧩⧸⧹⧼⧽⨫⨬⨭⨮⨴⨵⨼⨽⩤⩥⩹⩺⩻⩼⩽⩾⩿⪀⪁⪂⪃⪄⪅⪆⪇⪈⪉⪊⪋⪌⪍⪎⪏⪐⪑⪒⪓⪔⪕⪖⪗⪘⪙⪚⪛⪜⪝⪞⪟⪠⪡⪢⪦⪧⪨⪩⪪⪫⪬⪭⪯⪰⪱⪲⪳⪴⪵⪶⪷⪸⪹⪺⪻⪼⪽⪾⪿⫀⫁⫂⫃⫄⫅⫆⫇⫈⫉⫊⫋⫌⫍⫎⫏⫐⫑⫒⫓⫔⫕⫖⫬⫭⫷⫸⫹⫺⸂⸃⸄⸅⸉⸊⸌⸍⸜⸝⸠⸡⸢⸣⸤⸥⸦⸧⸨⸩⹕⹖⹗⹘⹙⹚⹛⹜〈〉《》「」『』【】〔〕〖〗〘〙〚〛﹙﹚﹛﹜﹝﹞﹤﹥（）＜＞［］｛｝｟｠｢｣', BRACKETS = '()[]{}༺༻༼༽᚛᚜⁅⁆⁽⁾₍₎⌈⌉⌊⌋〈〉❨❩❪❫❬❭❮❯❰❱❲❳❴❵⟅⟆⟦⟧⟨⟩⟪⟫⟬⟭⟮⟯⦃⦄⦅⦆⦇⦈⦉⦊⦋⦌⦍⦐⦏⦎⦑⦒⦓⦔⦕⦖⦗⦘⧘⧙⧚⧛⧼⧽⸢⸣⸤⸥⸦⸧⸨⸩⹕⹖⹗⹘⹙⹚⹛⹜〈〉《》「」『』【】〔〕〖〗〘〙〚〛﹙﹚﹛﹜﹝﹞（）［］｛｝｟｠｢｣';

// a table → fn(code point) = its key, or null
function table(src) {
  const runs = [];
  for (const [k, s] of Object.entries(src)) { let at = 0; for (const q of s.split(',')) { const [gap, len] = q.split('.'); const a = at + parseInt(gap, 36), b = a + (len ? parseInt(len, 36) : 0); runs.push([a, b, k]); at = b; } }
  runs.sort((x, y) => x[0] - y[0]);
  return c => {
    let lo = 0, hi = runs.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1, r = runs[m]; if (c < r[0]) hi = m - 1; else if (c > r[1]) lo = m + 1; else return r[2]; }
    return null;
  };
}
let classTable = null, joinTable = null;      // (read when first asked for: most projects never are)
const classOf = c => (c < 128 && c > 64 && (c | 32) >= 97 && (c | 32) <= 122 ? 'L' : (classTable = classTable || table(CLASSES))(c) || 'L');
const joinOf = c => (c < 0x300 && c !== 0xad ? 'U' : (joinTable = joinTable || table(JOINING))(c) || 'U');
const pairs = s => { const m = new Map(), q = Array.from(s); for (let i = 0; i < q.length; i += 2) m.set(q[i], q[i + 1]); return m; };
const open = pairs(BRACKETS), close = new Map([...open].map(([a, b]) => [b, a])), mirror = new Map([...pairs(MIRROR)].flatMap(([a, b]) => [[a, b], [b, a]]));
const sameBracket = b => (b === '\u232a' ? '\u3009' : b);      // (two code points for one bracket: canonically equal)

// is there anything in the text that reads right to left, or a mark that turns the direction?
const RTL = /[\u0590-\u08ff\u200f\u202a-\u202e\u2066-\u2069\ufb1d-\ufdff\ufe70-\ufefc]|[\ud802\ud803\ud83a\ud83b]/;
const has = t => RTL.test(t);

// the paragraph's direction by its first strong letter (those inside an isolate do not count): 1 right to left, 0 left to
// right, null when it has none
function baseOf(text, from = 0) {
  let deep = 0;
  for (const ch of from ? text.slice(from) : text) {
    const k = classOf(ch.codePointAt(0));
    if (k === 'LRI' || k === 'RLI' || k === 'FSI') deep++;
    else if (k === 'PDI') { if (deep) deep--; else if (from) return null; }      // (an isolate's own end)
    else if (k === 'B') return null;
    else if (!deep) { if (k === 'L') return 0; if (k === 'R' || k === 'AL') return 1; }
  }
  return null;
}

// The level of every place of one paragraph (even: left to right, odd: right to left). base: 0 | 1, or null for the first
// strong letter's. → { base, levels: Uint8Array, kinds } (kinds: each character's class, for lineLevels)
function levels(text, base = null) {
  const cs = Array.from(text), n = cs.length, orig = cs.map(ch => classOf(ch.codePointAt(0))), k = orig.slice(), lv = new Uint8Array(n);
  if (base === null || base === undefined) base = baseOf(text) || 0;
  // X1-X8: marks that turn the direction. match: an isolate's start ↔ its end
  const match = new Int32Array(n).fill(-1), stackI = [];
  for (let i = 0; i < n; i++) { if (/^(LRI|RLI|FSI)$/.test(k[i])) stackI.push(i); else if (k[i] === 'PDI' && stackI.length) { const a = stackI.pop(); match[a] = i; match[i] = a; } }
  const st = [{ lv: base, ov: null, iso: false }], MAX = 125, top = () => st[st.length - 1], removed = new Uint8Array(n);
  let overI = 0, overE = 0, valid = 0;
  const up = (l, odd) => (odd ? (l + 1) | 1 : (l + 2) & ~1);
  for (let i = 0; i < n; i++) {
    const t = k[i];
    if (t === 'RLE' || t === 'LRE' || t === 'RLO' || t === 'LRO') {
      lv[i] = top().lv; removed[i] = 1;
      const l = up(top().lv, t[0] === 'R');
      if (l <= MAX && !overI && !overE) st.push({ lv: l, ov: t === 'RLO' ? 'R' : t === 'LRO' ? 'L' : null, iso: false }); else if (!overI) overE++;
    } else if (t === 'RLI' || t === 'LRI' || t === 'FSI') {
      lv[i] = top().lv; if (top().ov) k[i] = top().ov;
      let odd = t === 'RLI';
      if (t === 'FSI') odd = isolateBase(cs, orig, i + 1, match[i] < 0 ? n : match[i]) === 1;
      const l = up(top().lv, odd);
      if (l <= MAX && !overI && !overE) { valid++; st.push({ lv: l, ov: null, iso: true }); } else overI++;
    } else if (t === 'PDI') {
      if (overI) overI--; else if (valid) { overE = 0; while (!top().iso) st.pop(); st.pop(); valid--; }
      lv[i] = top().lv; if (top().ov) k[i] = top().ov;
    } else if (t === 'PDF') {
      removed[i] = 1;
      if (!overI) { if (overE) overE--; else if (!top().iso && st.length > 1) st.pop(); }
      lv[i] = top().lv;
    } else if (t === 'B') lv[i] = base;
    else if (t === 'BN') { lv[i] = top().lv; removed[i] = 1; }
    else { lv[i] = top().lv; if (top().ov) k[i] = top().ov; }
  }
  // X10: level runs, joined across isolates into the sequences the rest works on
  const runs = [], runAt = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    if (removed[i]) continue;
    const r = runs[runs.length - 1];
    if (r && lv[r[0]] === lv[i]) r.push(i); else runs.push([i]);
    runAt[i] = runs.length - 1;
  }
  const lv0 = lv.slice(), isoStart = i => orig[i] === 'LRI' || orig[i] === 'RLI' || orig[i] === 'FSI';
  for (const first of runs) {
    if (orig[first[0]] === 'PDI' && match[first[0]] >= 0) continue;      // (part of an earlier run's sequence)
    let seq = first.slice();
    for (;;) { const e = seq[seq.length - 1]; if (isoStart(e) && match[e] >= 0) seq = seq.concat(runs[runAt[match[e]]]); else break; }
    const L = lv0[seq[0]], a = seq[0], z = seq[seq.length - 1];
    let p = a - 1; while (p >= 0 && removed[p]) p--;
    let q = z + 1; while (q < n && removed[q]) q++;
    const nextL = isoStart(z) && match[z] < 0 ? base : q < n ? lv0[q] : base, sos = Math.max(L, p < 0 ? base : lv0[p]) & 1 ? 'R' : 'L', eos = Math.max(L, nextL) & 1 ? 'R' : 'L';
    weak(seq, k, orig, sos);
    brackets(seq, k, orig, cs, L, sos);
    neutral(seq, k, L, sos, eos);
    for (const i of seq) lv[i] += L & 1 ? (k[i] === 'L' || k[i] === 'EN' || k[i] === 'AN' ? 1 : 0) : k[i] === 'R' ? 1 : k[i] === 'AN' || k[i] === 'EN' ? 2 : 0;
  }
  for (let i = 0; i < n; i++) if (removed[i]) lv[i] = i ? lv[i - 1] : base;      // (marks that draw nothing go with what is before them)
  // each place in the string
  const out = new Uint8Array(text.length), kinds = new Array(text.length);
  let at = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < cs[i].length; j++) { out[at] = lv[i]; kinds[at++] = orig[i]; }
  return { base, levels: out, kinds };
}
function isolateBase(cs, orig, a, b) {
  let deep = 0;
  for (let i = a; i < b; i++) { const k = orig[i]; if (k === 'LRI' || k === 'RLI' || k === 'FSI') deep++; else if (k === 'PDI') { if (deep) deep--; } else if (!deep) { if (k === 'L') return 0; if (k === 'R' || k === 'AL') return 1; } }
  return null;
}
// W1-W7: marks, numbers and what stands beside numbers
function weak(seq, k, orig, sos) {
  const n = seq.length, K = i => k[seq[i]], S = (i, v) => { k[seq[i]] = v; };
  for (let i = 0, was = sos; i < n; i++) {
    if (K(i) === 'NSM') S(i, was);
    was = /^(LRI|RLI|FSI|PDI)$/.test(K(i)) ? 'ON' : K(i);
  }
  for (let i = 0, s = sos; i < n; i++) { const t = K(i); if (t === 'L' || t === 'R' || t === 'AL') s = t; else if (t === 'EN' && s === 'AL') S(i, 'AN'); }
  for (let i = 0; i < n; i++) if (K(i) === 'AL') S(i, 'R');
  for (let i = 1; i + 1 < n; i++) { const a = K(i - 1), b = K(i + 1), t = K(i); if (t === 'ES' && a === 'EN' && b === 'EN') S(i, 'EN'); else if (t === 'CS' && a === b && (a === 'EN' || a === 'AN')) S(i, a); }
  for (let i = 0; i < n; i++) if (K(i) === 'ET') { let j = i; while (j < n && K(j) === 'ET') j++; const num = (i > 0 && K(i - 1) === 'EN') || (j < n && K(j) === 'EN'); if (num) for (let q = i; q < j; q++) S(q, 'EN'); i = j - 1; }
  for (let i = 0; i < n; i++) if (K(i) === 'ES' || K(i) === 'ET' || K(i) === 'CS') S(i, 'ON');
  for (let i = 0, s = sos; i < n; i++) { const t = K(i); if (t === 'L' || t === 'R') s = t; else if (t === 'EN' && s === 'L') S(i, 'L'); }
}
const strong = t => (t === 'L' ? 'L' : t === 'R' || t === 'EN' || t === 'AN' ? 'R' : null);
// N0: a pair of brackets takes the direction of what it holds, or of what is round it
function brackets(seq, k, orig, cs, L, sos) {
  const stack = [], found = [], E = L & 1 ? 'R' : 'L';
  for (let i = 0; i < seq.length; i++) {
    if (k[seq[i]] !== 'ON') continue;
    const ch = cs[seq[i]];
    if (open.has(ch)) { if (stack.length === 63) return; stack.push([sameBracket(open.get(ch)), i]); }
    else if (close.has(ch)) { const c = sameBracket(ch); for (let j = stack.length - 1; j >= 0; j--) if (stack[j][0] === c) { found.push([stack[j][1], i]); stack.length = j; break; } }
  }
  found.sort((a, b) => a[0] - b[0]);
  for (const [a, b] of found) {
    let own = false, other = false;
    for (let i = a + 1; i < b; i++) { const s = strong(k[seq[i]]); if (s === E) { own = true; break; } if (s) other = true; }
    let to = null;
    if (own) to = E;
    else if (other) { let s = sos; for (let i = a - 1; i >= 0; i--) { const q = strong(k[seq[i]]); if (q) { s = q; break; } } to = s === E ? E : s; }
    if (!to) continue;
    for (const p of [a, b]) { k[seq[p]] = to; for (let i = p + 1; i < seq.length && orig[seq[i]] === 'NSM'; i++) k[seq[i]] = to; }
  }
}
// N1, N2: spaces, signs and isolates between letters
const NEUTRAL = new Set(['B', 'S', 'WS', 'ON', 'LRI', 'RLI', 'FSI', 'PDI']);
function neutral(seq, k, L, sos, eos) {
  const n = seq.length;
  for (let i = 0; i < n; i++) {
    if (!NEUTRAL.has(k[seq[i]])) continue;
    let j = i;
    while (j < n && NEUTRAL.has(k[seq[j]])) j++;
    const a = i ? strong(k[seq[i - 1]]) : sos, b = j < n ? strong(k[seq[j]]) : eos, to = a === b ? a : L & 1 ? 'R' : 'L';
    for (let q = i; q < j; q++) k[seq[q]] = to;
    i = j - 1;
  }
}
// L1: the levels of one line, the places a..b of a paragraph P (levels): spaces at its end stand at the paragraph's level
function lineLevels(P, a = 0, b = P.levels.length) {
  const out = P.levels.slice(a, b), sp = t => t === 'WS' || t === 'LRI' || t === 'RLI' || t === 'FSI' || t === 'PDI' || t === 'BN' || /^(LR|RL)[EO]$|^PDF$/.test(t);
  let tail = true;
  for (let i = b - 1; i >= a; i--) {
    const t = P.kinds[i];
    if (t === 'S' || t === 'B') { out[i - a] = P.base; tail = true; } else if (sp(t)) { if (tail) out[i - a] = P.base; } else tail = false;
  }
  return out;
}
// L2: a line's runs of one level, from its left end to its right: [{ a, b, level }]
function visualRuns(lv) {
  const runs = [];
  let top = 0, low = 255;
  for (let i = 0; i < lv.length; i++) { const r = runs[runs.length - 1]; if (r && r.level === lv[i]) r.b = i + 1; else runs.push({ a: i, b: i + 1, level: lv[i] }); top = Math.max(top, lv[i]); if (lv[i] & 1) low = Math.min(low, lv[i]); }
  return orderRuns(runs, top, low);
}
// any list of { level }, in the order of the text → the order they stand in from left to right
function orderRuns(runs, top = Math.max(0, ...runs.map(r => r.level)), low = Math.min(255, ...runs.filter(r => r.level & 1).map(r => r.level))) {
  const out = runs.slice();
  for (let l = top; l >= low; l--) for (let i = 0; i < out.length; i++) {
    if (out[i].level < l) continue;
    let j = i;
    while (j < out.length && out[j].level >= l) j++;
    for (let p = i, q = j - 1; p < q; p++, q--) { const t = out[p]; out[p] = out[q]; out[q] = t; }
    i = j;
  }
  return out;
}
// one line for what draws letters one by one: its characters from left to right, a mark after the letter it belongs to (L3),
// each { ch, i: its place in the text, rtl }
function order(text, base = null) {
  if (!has(text) && base !== 1) { let i = 0; return Array.from(text, ch => { const o = { ch, i, rtl: false }; i += ch.length; return o; }); }
  return visualRuns(lineLevels(levels(text, base))).flatMap(r => {
    const rtl = !!(r.level & 1), units = [];
    let i = r.a;
    for (const ch of text.slice(r.a, r.b)) { const o = { ch, i, rtl }; i += ch.length; if (rtl && units.length && classOf(ch.codePointAt(0)) === 'NSM') units[units.length - 1].push(o); else units.push([o]); }
    return (rtl ? units.reverse() : units).flat();
  });
}
// the same as a string, brackets that read to the left turned (L4)
const visual = (text, base = null) => (has(text) || base === 1 ? order(text, base).map(o => (o.rtl && mirror.get(o.ch)) || o.ch).join('') : text);

/* ----- letters that join ----- */
const CP = (t, i) => t.codePointAt(i > 0 && t.charCodeAt(i) >= 0xdc00 && t.charCodeAt(i) < 0xe000 ? i - 1 : i);
// does this letter belong to a joined script (it joins to a neighbour on one side or both)?
const joiner = ch => { const k = joinOf(ch.codePointAt(0)); return k === 'D' || k === 'R' || k === 'L' || k === 'C'; };
const JOINED = /[\u0610-\u07fa\u0840-\u08ff\u1807-\u18aa\u200d\ua840-\ua872\ufb50-\ufdff\ufe70-\ufefc]|[\ud802\ud803\ud83a]/;
const hasJoined = t => { if (!JOINED.test(t)) return false; for (const ch of t) if (ch !== '\u200d' && joiner(ch)) return true; return false; };
// do the letters either side of place i hold on to each other (marks over them passed by)?
function joinsAt(text, i) {
  if (i <= 0 || i >= text.length) return false;
  let a = i - 1, b = i;
  while (a >= 0 && joinOf(CP(text, a)) === 'T') a--;
  while (b < text.length && joinOf(CP(text, b)) === 'T') b++;
  if (a < 0 || b >= text.length) return false;
  const x = joinOf(CP(text, a)), y = joinOf(CP(text, b));
  return (x === 'D' || x === 'L' || x === 'C') && (y === 'D' || y === 'R' || y === 'C');
}

const TGBidi = { has, baseOf: t => baseOf(t), levels, lineLevels, visualRuns, orderRuns, order, visual, mirror: ch => mirror.get(ch) || ch, classOf: ch => classOf(ch.codePointAt(0)), joiner, hasJoined, joinsAt };
if (typeof module !== 'undefined' && module.exports) module.exports = TGBidi;
if (typeof window !== 'undefined') window.TGBidi = TGBidi;
})();
