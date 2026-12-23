/* ============================================================
   How-to HUD: a small corner panel that plays, step by step, how each of the four reference designs is made with
   the Sweep & fill tool (J) - or, in its Paint mode, with Paint & sharpen (U), painted by a deliberately loose hand. Every frame is worked out by the tool's own code (SweepFill / ShapeTool)
   from recorded strokes, so what it shows is what the tool gives.
   SweepHUD.show() / hide() / toggle(); app.js shows it the first times the Sweep tool is picked.
   Recipes: picture pixels of the reference images (see training-data/shapes/sweep-gestures.json, thinned to 40 points a line).
   ============================================================ */
(function (root) {
'use strict';
const RECIPES = {"1":{"size":[736,920],"mirror":true,"axis":368,"turns":1,"centre":null,"seed":[210,257],"strokes":[[[272,5],[254,19],[236,34],[218,51],[201,69],[186,87],[173,107],[156,136],[145,159],[134,182],[123,206],[114,231],[106,256],[100,281],[95,307],[89,334],[85,362],[82,390],[81,418],[81,446],[81,482],[82,509],[84,537],[86,565],[91,592],[97,619],[104,646],[110,671],[118,696],[127,720],[139,743],[150,766],[162,788],[180,816],[193,835],[208,853],[225,870],[243,885],[262,899],[280,912]],[[371,-26],[392,-24],[413,-19],[432,-9],[451,1],[472,20],[485,38],[495,56],[501,78],[505,99],[505,121],[502,143],[496,163],[487,184],[475,200],[457,220],[439,234],[420,242],[399,249],[377,252],[356,252],[335,248],[314,241],[296,231],[279,217],[261,197],[249,180],[240,159],[234,139],[232,116],[233,95],[238,74],[246,53],[257,35],[271,17],[291,-1],[309,-11],[328,-20],[349,-24],[371,-26]],[[371,265],[403,270],[435,282],[465,303],[493,330],[524,373],[544,416],[560,461],[570,511],[576,562],[576,614],[572,667],[562,716],[548,765],[530,807],[502,854],[475,886],[445,908],[414,925],[381,932],[348,932],[316,924],[285,907],[256,884],[230,852],[203,804],[184,762],[171,713],[162,663],[158,610],[160,558],[167,507],[180,458],[196,413],[217,371],[248,327],[276,302],[306,281],[338,270],[370,265]]]},"2":{"size":[736,736],"mirror":true,"axis":367.3,"turns":1,"centre":null,"seed":[367,364],"strokes":[[[367,192],[366,199],[367,203],[367,209],[365,214],[364,219],[365,226],[363,231],[361,236],[360,243],[360,246],[358,252],[356,258],[355,263],[354,269],[351,274],[350,279],[350,285],[349,289],[347,294],[346,300],[347,304],[346,310],[345,313]],[[346,313],[339,315],[334,315],[319,318],[312,318],[306,320],[298,319],[290,319],[285,320],[275,319],[270,319],[266,317],[261,317],[255,316],[246,315],[240,313],[234,312],[230,312],[226,309],[220,308],[211,304],[205,303],[197,299],[190,296],[185,294],[179,289],[167,282],[163,276],[157,273],[152,268],[149,262],[142,252],[139,246],[138,242],[137,234],[135,229],[134,223],[136,209],[136,202],[138,198]],[[138,199],[124,208],[118,214],[104,224],[99,230],[87,240],[82,247],[73,257],[67,264],[61,275],[56,281],[50,293],[47,298],[41,311],[37,323],[34,329],[33,341],[30,347],[30,360],[29,365],[29,378],[30,383],[30,396],[32,401],[35,414],[36,419],[42,431],[46,444],[51,448],[56,460],[61,465],[69,476],[73,481],[85,491],[89,497],[102,506],[108,512],[120,520],[128,526],[141,533]],[[142,533],[132,520],[121,509],[109,492],[101,482],[95,470],[90,459],[83,444],[79,426],[77,411],[79,395],[88,376],[95,364],[106,354],[118,348],[132,342],[157,336],[172,334],[191,334],[209,337],[236,344],[256,352],[272,359],[282,364],[295,373],[301,380],[310,388],[316,394],[325,402],[334,415],[339,425],[346,435],[349,445],[356,462],[361,472],[362,485],[366,499],[367,519],[368,533],[368,546]]]},"3":{"size":[736,736],"mirror":false,"axis":368,"turns":4,"centre":[368,368.1],"seed":[368,268],"strokes":[[[367,376],[365,372],[364,365],[361,362],[357,357],[355,351],[353,348],[350,342],[346,337],[344,334],[341,327],[337,322],[333,318],[332,312],[329,309],[326,305],[322,298],[320,295],[317,288],[313,283],[310,279],[309,273],[305,269]],[[305,269],[308,266],[312,260],[315,257],[317,252],[321,245],[325,241],[328,235],[330,229],[334,225],[338,219],[339,214],[341,209],[345,203],[347,199],[348,193],[350,188],[354,184],[355,178],[356,173],[358,169],[360,163],[361,158],[362,152],[364,145],[366,141],[366,135],[366,129],[368,125],[368,119]],[[367,119],[368,126],[370,131],[371,138],[371,143],[372,148],[375,156],[376,161],[377,166],[379,172],[381,176],[382,181],[383,187],[386,190],[389,196],[390,201],[392,205],[396,212],[398,216],[399,221],[403,227],[407,230],[409,236],[411,242],[416,246],[420,253],[422,257],[426,262],[430,268],[431,268]],[[430,268],[427,273],[426,277],[423,283],[419,288],[417,292],[415,297],[412,301],[408,305],[406,311],[404,314],[400,320],[397,325],[395,328],[392,334],[388,339],[385,343],[384,349],[381,352],[377,357],[375,362],[373,366],[370,371],[366,376]]]},"4":{"size":[736,1104],"mirror":false,"turns":1,"centre":null,"seed":[255,578],"strokes":[[[61,14],[76,25],[89,37],[103,49],[116,61],[130,74],[144,87],[162,107],[176,123],[189,139],[202,156],[214,172],[227,189],[241,206],[253,224],[264,243],[275,262],[287,282],[299,302],[310,322],[324,347],[333,367],[342,387],[350,408],[359,429],[368,450],[376,470],[382,491],[388,511],[394,531],[400,551],[405,571],[409,591],[413,619],[415,638],[416,657],[417,675],[419,694],[418,712],[416,730]],[[416,731],[416,726],[417,719],[417,714],[415,707],[414,700],[414,694],[412,686],[410,679],[409,673],[408,664],[405,660],[403,656],[403,650],[402,646],[398,639],[395,631],[394,626],[391,618],[387,612],[384,607],[383,600],[379,596],[375,592],[373,586],[370,583],[365,579],[360,575],[357,575],[352,576],[347,581],[345,588],[345,592],[343,599],[342,607],[342,611],[343,619],[341,625],[341,632]],[[341,632],[340,628],[339,621],[337,617],[333,612],[331,606],[329,603],[325,597],[321,593],[318,590],[315,584],[310,581],[305,578],[302,574],[297,574],[291,576],[289,579],[289,586],[289,590],[288,596],[289,603],[291,605]],[[290,606],[293,621],[297,637],[300,652],[303,661],[309,677],[315,692],[320,707],[327,722],[334,736],[343,751],[352,765],[356,776],[365,790],[376,804],[386,818],[395,832],[405,846],[416,860],[428,873],[435,881],[446,894],[459,907],[472,920],[484,932],[496,943],[508,954],[521,965],[531,972],[544,982],[556,992],[570,1001],[584,1009],[598,1018],[611,1026],[624,1033],[634,1038],[656,1048],[682,1059],[708,1068]],[[708,1068],[688,1063],[668,1056],[647,1048],[626,1040],[607,1030],[588,1019],[562,1006],[543,994],[524,982],[505,970],[486,956],[469,941],[453,926],[436,911],[418,895],[401,880],[386,863],[371,847],[357,830],[338,804],[324,786],[310,767],[297,749],[286,730],[276,711],[265,691],[254,671],[245,650],[236,629],[229,608],[223,587],[216,566],[209,540],[204,518],[200,496],[198,475],[197,453],[196,432],[195,411]],[[195,412],[195,419],[197,424],[198,432],[198,439],[199,444],[202,453],[204,459],[205,465],[208,474],[212,479],[214,486],[216,493],[220,498],[224,505],[226,511],[229,516],[234,522],[237,526],[239,530],[243,535],[249,539],[253,543],[256,547],[262,548],[268,549],[272,546],[275,541],[278,537],[280,530],[279,524],[280,518],[281,511],[281,507],[280,501],[280,493],[280,488],[278,479]],[[279,479],[280,485],[284,488],[287,494],[289,498],[292,501],[296,507],[299,511],[302,515],[306,520],[311,523],[314,527],[317,531],[322,533],[327,537],[331,539],[337,538],[343,537],[347,532],[347,530]],[[348,530],[346,513],[339,486],[335,468],[329,444],[324,435],[319,420],[317,411],[312,400],[306,385],[302,374],[295,359],[292,349],[285,334],[279,325],[272,309],[268,300],[261,289],[254,275],[249,264],[240,249],[236,239],[227,224],[220,216],[216,207],[206,193],[200,183],[192,170],[185,160],[176,147],[171,138],[162,125],[155,117],[147,107],[128,84],[116,70],[100,51],[87,38],[71,23],[62,14]]]}};
// Paint recipes: a relaxed, wobbly hand (see training-data/shapes/paint-gestures-relaxed.json, thinned to 60 points a stroke)
const PAINT = {"1":{"mirror":367.5,"turns":1,"centre":null,"strokes":[{"w":105,"pts":[[253,19],[243,31],[230,44],[217,63],[208,74],[200,93],[194,109],[193,128],[193,150],[196,160],[196,178],[200,195],[201,208],[208,227],[216,240],[232,250],[235,267],[221,276],[205,282],[188,293],[185,298],[171,311],[156,327],[149,342],[144,362],[139,376],[141,397],[136,415],[134,435],[131,450],[133,448],[126,470],[128,489],[127,503],[130,523],[135,542],[132,559],[132,575],[128,590],[128,604],[126,625],[127,641],[132,661],[135,679],[140,696],[144,717],[148,734],[152,753],[147,749],[157,764],[167,782],[178,795],[194,811],[206,825],[217,835],[218,832],[225,851],[238,865],[251,879],[264,889]]},{"w":26,"pts":[[299,265],[301,262],[303,264],[305,263],[307,264],[308,263],[310,262],[310,261],[313,263],[313,263],[315,261],[315,262],[319,261],[318,261],[320,261],[323,261],[323,263],[326,261],[325,262],[329,262],[329,262],[330,260],[331,261],[333,261],[333,259],[336,261],[338,261],[340,262],[341,262],[343,262],[344,260],[346,260],[348,260],[349,262],[351,261],[353,261],[353,260],[353,262],[355,261],[356,263],[359,262],[360,263],[364,262],[365,261],[366,263],[366,260],[367,262]]}]},"2":{"mirror":367,"turns":1,"centre":null,"strokes":[{"w":62,"pts":[[132,202],[128,207],[124,214],[120,218],[118,226],[111,230],[108,236],[103,243],[98,248],[96,251],[88,255],[83,262],[79,266],[75,271],[69,280],[65,288],[65,296],[65,301],[64,308],[65,316],[63,322],[63,323],[62,329],[63,335],[61,343],[61,348],[62,358],[58,365],[58,370],[54,382],[53,378],[54,385],[58,392],[60,399],[62,405],[61,413],[64,422],[66,427],[67,432],[67,433],[70,439],[74,446],[76,454],[78,461],[83,465],[85,470],[90,476],[95,481],[99,484],[104,491],[109,496],[113,502],[117,509],[123,514],[125,520],[125,519],[129,528],[134,532],[139,538],[145,544]]},{"w":46,"pts":[[117,297],[122,297],[125,299],[130,301],[136,300],[140,301],[142,304],[146,304],[151,305],[157,308],[158,307],[164,312],[168,312],[171,315],[177,316],[179,316],[183,320],[187,321],[194,325],[199,324],[202,327],[207,326],[213,328],[217,327],[222,327],[226,328],[229,326],[235,328],[241,325],[243,326],[247,323],[252,324],[257,324],[259,322],[256,321],[249,324],[264,322],[268,319],[272,318],[277,318],[284,319],[287,317],[289,317],[294,316],[299,315],[304,314],[308,316],[312,316],[316,313],[319,313],[326,316],[329,317],[334,316],[337,317],[342,315],[348,318],[352,318],[357,319],[362,316],[365,317]]},{"w":28,"pts":[[373,331],[374,327],[373,325],[373,324],[372,321],[371,319],[372,319],[373,316],[371,315],[372,311],[372,308],[371,307],[372,304],[371,303],[370,302],[369,299],[370,297],[369,294],[371,293],[372,291],[371,290],[370,284],[371,283],[371,282],[371,279],[371,276],[370,276],[370,274],[372,272],[371,271],[372,266],[373,267],[371,264],[372,261],[372,259],[372,254],[371,253],[372,249],[372,250],[371,246],[374,245],[373,244],[373,243],[374,240],[372,235],[372,235],[374,233],[373,231],[374,230],[372,228],[371,228],[374,223],[373,219],[372,220],[373,216],[371,214],[371,211],[371,211],[369,208],[371,205]]},{"w":50,"pts":[[360,320],[362,323],[360,329],[360,329],[363,335],[363,337],[362,342],[362,346],[362,352],[361,354],[361,358],[362,362],[360,365],[362,369],[362,374],[360,377],[360,381],[361,385],[358,388],[358,390],[357,393],[357,401],[357,404],[358,405],[356,409],[355,415],[354,418],[357,424],[357,425],[357,429],[357,431],[358,438],[358,440],[362,443],[362,446],[361,452],[361,454],[364,460],[366,460],[368,463],[365,461],[364,460],[366,467],[368,471],[368,475],[370,476],[371,479],[372,483],[374,491],[373,494],[373,496],[373,497],[377,502],[375,505],[375,511],[375,514],[375,516],[375,519],[375,524],[375,526]]}]},"3":{"mirror":null,"turns":4,"centre":[367.5,367.5],"strokes":[{"w":112,"pts":[[373,363],[374,357],[372,355],[373,352],[372,346],[371,339],[371,340],[372,334],[370,331],[371,325],[372,321],[369,316],[371,314],[372,311],[372,306],[372,301],[372,296],[371,295],[372,288],[374,285],[374,281],[374,275],[372,274],[373,272],[375,264],[375,259],[371,256],[373,253],[373,248],[371,242],[372,241],[371,234],[367,233],[367,228],[368,225],[367,221],[367,221],[366,222],[366,216],[363,212],[363,206],[363,201],[362,198],[362,196],[360,194],[358,186],[358,180],[359,177],[357,174],[358,171],[357,164],[358,161],[359,156],[359,155],[359,151],[360,148],[361,142],[363,137],[363,132],[365,128]]}]},"4":{"mirror":null,"turns":1,"centre":null,"strokes":[{"w":40,"pts":[[83,46],[97,56],[107,65],[122,78],[132,90],[143,103],[153,115],[165,127],[178,137],[185,143],[198,154],[209,165],[219,175],[227,192],[236,206],[242,220],[249,235],[251,242],[261,256],[270,270],[279,286],[285,299],[290,316],[293,331],[300,347],[300,361],[307,375],[318,391],[327,407],[334,418],[337,428],[346,442],[353,457],[356,472],[361,488],[366,504],[372,518],[374,538],[354,551],[337,551],[334,551],[327,554],[309,550],[308,555],[308,570],[325,573],[343,577],[359,579],[375,580],[385,582],[393,593],[396,609],[396,621],[400,638],[401,653],[405,665],[411,675],[412,691],[418,707],[420,722]]},{"w":52,"pts":[[189,425],[196,443],[198,461],[200,479],[201,498],[205,514],[214,531],[232,540],[250,538],[258,539],[276,535],[295,535],[314,550],[316,571],[291,575],[273,575],[273,576],[258,576],[256,589],[261,607],[265,622],[269,639],[271,658],[272,675],[276,690],[282,705],[290,714],[302,730],[311,741],[322,758],[334,773],[343,786],[352,803],[364,814],[370,823],[385,836],[400,848],[414,859],[421,869],[433,889],[440,901],[449,916],[451,912],[462,928],[473,939],[487,951],[503,961],[514,974],[529,985],[544,997],[559,1009],[574,1017],[589,1023],[607,1028],[626,1033],[639,1034],[655,1042],[669,1049],[686,1053],[704,1064]]},{"w":22,"pts":[[305,543],[305,539],[305,540],[304,538],[303,539],[302,538],[302,537],[300,534],[301,536],[300,533],[301,530],[298,530],[300,527],[297,525],[296,524],[296,523],[294,524],[294,521],[292,521],[293,519],[291,518],[290,515],[290,516],[291,514],[289,511],[289,511],[290,509],[289,508],[288,507],[286,505],[285,502],[286,501],[286,501],[286,501],[285,498],[285,498],[285,495],[284,495],[284,493],[283,492],[285,489],[283,488],[284,486],[283,483],[282,484],[280,480],[279,481],[279,478]]},{"w":18,"pts":[[328,587],[330,586],[330,589],[330,590],[331,593],[331,595],[332,596],[332,595],[334,599],[333,600],[336,600],[334,602],[337,602],[335,603],[336,605],[338,608],[337,611],[338,610],[337,613],[339,614],[338,615],[338,615],[338,618],[340,618],[339,618],[340,621],[341,622],[341,624],[340,626],[340,628],[339,628],[341,630],[341,632],[342,636],[342,636],[343,638]]}]}};
const NAMES = { 1: 'Pointed oval', 2: 'Crest', 3: 'Star', 4: 'Swoosh' };
const SF = root.SweepFill, PSH = root.PaintShape;
let mode = 'paint';
const W = 248, H = 220;                        // drawing area of the panel (CSS px)

// timings (ms)
const T = { setup: 1300, draw: 1000, snap: 350, copies: 450, move: 500, click: 450, fill: 700, hold: 2200, paint: 1300, sharpen: 650 };

let el = null, cv = null, ctx = null, cap = null, pick = null, raf = 0, timer = 0, cur = '1', plan = null, t0 = 0, paused = false, pausedAt = 0;

// ---------- the plan for one design: lines (as the tool makes them, in order), their copies, the fill ----------
function build(k) {
  const R = RECIPES[k], px = 1.6, sweeps = [], steps = [];
  const turns = R.turns || 1;
  const copiesOf = sw => {
    let out = [sw];
    if (R.mirror) out.push(SF.mirrorSweep(sw, R.axis));
    if (turns > 1) { const all = []; for (let i = 0; i < turns; i++) for (const s of out) all.push(i ? SF.turnSweep(s, R.centre, i * 2 * Math.PI / turns) : s); out = all; }
    return out;
  };
  for (const pts of R.strokes) {
    const sw = SF.sweepFromStroke(pts, { px, smooth: 0.8 });
    if (!sw) continue;
    const fresh = copiesOf(sw);
    sweeps.push(...fresh);
    SF.joinEnds(sweeps, fresh, 16 * px);
    steps.push({ pts, fresh });
  }
  // the fill, and its copies (the click is copied too)
  let seeds = [R.seed];
  if (R.mirror) seeds.push([2 * R.axis - R.seed[0], R.seed[1]]);
  if (turns > 1) { const all = []; for (let i = 0; i < turns; i++) { const a = i * 2 * Math.PI / turns, c = Math.cos(a), s = Math.sin(a); for (const p of seeds) all.push([R.centre[0] + (p[0] - R.centre[0]) * c - (p[1] - R.centre[1]) * s, R.centre[1] + (p[0] - R.centre[0]) * s + (p[1] - R.centre[1]) * c]); } seeds = all; }
  const fills = [];
  for (const sd of seeds) {
    if (fills.some(f => inside(f, sd))) continue;
    const r = SF.fillAt(sweeps, sd, { px: 2 });
    if (r.path) fills.push(r.path);
  }
  // fit the design (its lines and fill) in the panel
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); };
  for (const s of sweeps) for (const b of SF.piecesOf(s)) for (const p of b) grow(p);
  for (const f of fills) for (const n of f.nodes) grow([n.x, n.y]);
  const sc = Math.min((W - 24) / (x1 - x0), (H - 20) / (y1 - y0)), ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oy = (H - (y1 - y0) * sc) / 2 - y0 * sc;
  // the timeline
  const tl = [];
  let at = 0;
  const add = (kind, dur, extra) => { tl.push({ kind, at, dur, ...extra }); at += dur; };
  const mode = R.mirror ? 'mirror' : turns > 1 ? 'turns' : null;
  add('setup', T.setup, { mode });
  steps.forEach((s, i) => { add('draw', T.draw, { i }); add('snap', T.snap, { i }); if (s.fresh.length > 1) add('copies', T.copies, { i }); });
  add('move', T.move); add('click', T.click); add('fill', T.fill); add('hold', T.hold);
  return { R, steps, sweeps, fills, sc, ox, oy, tl, total: at, mode, turns };
}
// the plan for painting one design: after each stroke (with its copies), the crisp shape so far
function buildPaint(k) {
  const R = PAINT[k], turns = R.turns || 1, px = 1.6, steps = [], all = [];
  const copiesOf = pts => {
    let out = [pts];
    if (R.mirror) out.push(pts.map(([x, y]) => [2 * R.mirror - x, y]));
    if (turns > 1) { const a = []; for (let i = 0; i < turns; i++) { const t = i * 2 * Math.PI / turns, c = Math.cos(t), sn = Math.sin(t); for (const q of out) a.push(q.map(([x, y]) => [R.centre[0] + (x - R.centre[0]) * c - (y - R.centre[1]) * sn, R.centre[1] + (x - R.centre[0]) * sn + (y - R.centre[1]) * c])); } out = a; }
    return out;
  };
  for (const st of R.strokes) {
    const cps = copiesOf(st.pts);
    // does this stroke start on ink already there? (it will grow out of it)
    const rooted = all.some(o => o.pts.some(q => Math.hypot(q[0] - st.pts[0][0], q[1] - st.pts[0][1]) < o.w / 2));
    for (const c of cps) all.push({ pts: c, w: st.w });
    steps.push({ st, cps, rooted, result: PSH.paintShape(all.slice(), { px, smooth: 0.7 }) });
  }
  const fills = steps[steps.length - 1].result;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); };
  for (const st of all) for (const q of st.pts) { grow([q[0] - st.w / 2, q[1] - st.w / 2]); grow([q[0] + st.w / 2, q[1] + st.w / 2]); }
  for (const f of fills) for (const n of f.nodes) grow([n.x, n.y]);
  const sc = Math.min((W - 24) / (x1 - x0), (H - 20) / (y1 - y0)), ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oy = (H - (y1 - y0) * sc) / 2 - y0 * sc;
  const tl = []; let at = 0;
  const add = (kind, dur, extra) => { tl.push({ kind, at, dur, ...extra }); at += dur; };
  const md = R.mirror ? 'mirror' : turns > 1 ? 'turns' : null;
  add('setup', T.setup, { mode: md });
  steps.forEach((_, i) => { add('paint', T.paint, { i }); add('sharpen', T.sharpen, { i }); });
  add('hold', T.hold);
  return { paint: true, R: { ...R, axis: R.mirror }, steps, fills, sc, ox, oy, tl, total: at, mode: md, turns };
}
function framePaint(time, P, X) {
  const cur = P.tl.find(s => time >= s.at && time < s.at + s.dur) || P.tl[P.tl.length - 1], u = Math.min(1, (time - cur.at) / cur.dur);
  // the crisp shape as it stands: after the last finished stroke; while a stroke is sharpening, fading to the next
  const doneI = P.tl.filter(s => s.kind === 'sharpen' && time >= s.at + s.dur).length - 1;
  const solid = (res, a) => { ctx.fillStyle = `rgba(240,240,240,${a})`; for (const f of res) ctx.fill(pathOf(f, X), 'evenodd'); };
  let pen = null;
  if (cur.kind === 'sharpen') {
    const before = cur.i > 0 ? P.steps[cur.i - 1].result : [];
    if (before.length) solid(before, 1 - ease(u));
    solid(P.steps[cur.i].result, ease(u));
    brushes(P, X, cur.i, 1, 0.22 * (1 - ease(u)));
  } else {
    if (doneI >= 0) solid(P.steps[Math.min(doneI, P.steps.length - 1)].result, 1);
    if (cur.kind === 'paint') pen = brushes(P, X, cur.i, ease(u), 0.3);
  }
  if (pen) { ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(pen[0], pen[1], pen[2], 0, 7); ctx.fill(); ctx.stroke(); }
  return cur;
}
// the brush strokes of step i (and their copies), painted up to `share` of their length; returns the brush under the pointer
function brushes(P, X, i, share, alpha) {
  const st = P.steps[i];
  let pen = null;
  st.cps.forEach((pts, c) => {
    const n = Math.max(2, Math.round(pts.length * share));
    ctx.strokeStyle = `rgba(13,153,255,${c ? alpha * 0.6 : alpha})`; ctx.lineWidth = st.st.w * P.sc; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); pts.slice(0, n).forEach((q, j) => { const r = X(q); j ? ctx.lineTo(r[0], r[1]) : ctx.moveTo(r[0], r[1]); }); ctx.stroke();
    if (!c) { const r = X(pts[n - 1]); pen = [r[0], r[1], st.st.w * P.sc / 2]; }
  });
  return pen;
}
function inside(path, [x, y]) {
  const P = []; const n = path.nodes.length;
  for (let i = 0; i < n; i++) { const a = path.nodes[i], b = path.nodes[(i + 1) % n]; for (let s = 0; s < 16; s++) P.push(SF.bez([[a.x, a.y], [a.ox, a.oy], [b.ix, b.iy], [b.x, b.y]], s / 16)); }
  let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}

// ---------- drawing ----------
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function frame(now) {
  if (!plan) return;
  const time = paused ? pausedAt : (now - t0) % plan.total;
  const P = plan, X = p => [P.ox + p[0] * P.sc, P.oy + p[1] * P.sc];
  ctx.clearRect(0, 0, W, H);
  if (P.paint) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; for (const f of P.fills) ctx.fill(pathOf(f, X), 'evenodd');
    guides(P, X, P.tl[0], time < P.tl[0].dur ? Math.min(1, time / P.tl[0].dur) : 1);
    const c = framePaint(time, P, X);
    cap.textContent = caption(c, P);
    raf = requestAnimationFrame(frame);
    return;
  }
  // where in the timeline
  const cur = P.tl.find(s => time >= s.at && time < s.at + s.dur) || P.tl[P.tl.length - 1];
  const u = Math.min(1, (time - cur.at) / cur.dur);
  const done = s => time >= s.at + s.dur;
  // target ghost: the finished design, faint, from the start
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (const f of P.fills) ctx.fill(pathOf(f, X));
  guides(P, X, cur, u);
  if (false) {
    const a = 0;
    ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = `rgba(162,89,255,${0.55 * a})`; ctx.lineWidth = 1;
    if (P.mode === 'mirror') { const p = X([P.R.axis, 0]); ctx.beginPath(); ctx.moveTo(p[0], 0); ctx.lineTo(p[0], H); ctx.stroke(); }
    else { const c = X(P.R.centre); ctx.beginPath(); for (let k = 0; k < P.turns; k++) { const ang = -Math.PI / 2 + k * 2 * Math.PI / P.turns; ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + Math.cos(ang) * 300, c[1] + Math.sin(ang) * 300); } ctx.stroke(); }
    ctx.restore();
  }
  // lines: finished ones in full; the one being drawn as the hand's path, then snapping to its clean curve
  let pen = null;
  P.tl.forEach(s => {
    if (s.kind !== 'draw') return;
    const st = P.steps[s.i], snapStep = P.tl.find(q => q.kind === 'snap' && q.i === s.i), copyStep = P.tl.find(q => q.kind === 'copies' && q.i === s.i);
    if (time < s.at) return;
    if (time < s.at + s.dur) {                 // drawing: the raw hand line so far, pen at its tip
      const n = Math.max(2, Math.round(st.pts.length * ease(u)));
      ctx.strokeStyle = 'rgba(13,153,255,0.9)'; ctx.lineWidth = 1.5; ctx.lineJoin = ctx.lineCap = 'round';
      ctx.beginPath(); st.pts.slice(0, n).forEach((p, j) => { const q = X(p); j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke();
      pen = X(st.pts[n - 1]);
      return;
    }
    const snapA = time < snapStep.at + snapStep.dur ? ease((time - snapStep.at) / snapStep.dur) : 1;
    if (snapA < 1) {                            // the hand line fading as the clean curve appears
      ctx.strokeStyle = `rgba(13,153,255,${0.9 * (1 - snapA)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); st.pts.forEach((p, j) => { const q = X(p); j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke();
    }
    curve(st.fresh[0], X, `rgba(162,89,255,${0.4 + 0.5 * snapA})`, 1.4);
    if (st.fresh.length > 1 && copyStep && time >= copyStep.at) {
      const ca = time < copyStep.at + copyStep.dur ? ease((time - copyStep.at) / copyStep.dur) : 1;
      for (const c of st.fresh.slice(1)) curve(c, X, `rgba(162,89,255,${0.9 * ca})`, 1.4);
    }
    if (snapA < 1 || done(snapStep)) pen = pen || null;
  });
  // the click: pointer glides to the spot, a ring, the pocket lights up, the fill comes in
  const mv = P.tl.find(s => s.kind === 'move'), ck = P.tl.find(s => s.kind === 'click'), fl = P.tl.find(s => s.kind === 'fill');
  const seed = X(P.R.seed);
  if (time >= mv.at && time < mv.at + mv.dur) {
    const last = P.steps[P.steps.length - 1].pts, from = X(last[last.length - 1]), a = ease(u);
    pen = [from[0] + (seed[0] - from[0]) * a, from[1] + (seed[1] - from[1]) * a];
  }
  if (time >= ck.at) {
    pen = time < fl.at + fl.dur ? seed : null;
    if (time < ck.at + ck.dur) {
      const a = (time - ck.at) / ck.dur;
      ctx.strokeStyle = `rgba(13,153,255,${1 - a})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(seed[0], seed[1], 4 + 14 * a, 0, 7); ctx.stroke();
      ctx.fillStyle = `rgba(13,153,255,${0.3 * a})`; for (const f of P.fills) ctx.fill(pathOf(f, X));
    } else {
      const a = time < fl.at + fl.dur ? ease((time - fl.at) / fl.dur) : 1;
      ctx.fillStyle = `rgba(240,240,240,${a})`; for (const f of P.fills) ctx.fill(pathOf(f, X));
      ctx.globalAlpha = 1 - 0.6 * a; for (const s of P.sweeps) curve(s, X, 'rgba(162,89,255,0.9)', 1); ctx.globalAlpha = 1;
    }
  }
  // the pen / pointer
  if (pen) { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#0d99ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pen[0], pen[1], 3.5, 0, 7); ctx.fill(); ctx.stroke(); }
  // caption
  cap.textContent = caption(cur, P);
  raf = requestAnimationFrame(frame);
}
function guides(P, X, cur, u) {
  if (P.mode !== 'mirror' && P.mode !== 'turns') return;
  const a = cur.kind === 'setup' ? ease(u) : 1;
  ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = `rgba(162,89,255,${0.55 * a})`; ctx.lineWidth = 1;
  if (P.mode === 'mirror') { const p = X([P.R.axis, 0]); ctx.beginPath(); ctx.moveTo(p[0], 0); ctx.lineTo(p[0], H); ctx.stroke(); }
  else { const c = X(P.R.centre); ctx.beginPath(); for (let k = 0; k < P.turns; k++) { const ang = -Math.PI / 2 + k * 2 * Math.PI / P.turns; ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + Math.cos(ang) * 300, c[1] + Math.sin(ang) * 300); } ctx.stroke(); }
  ctx.restore();
}
function caption(s, P) {
  if (P.paint) {
    const n = P.steps.length;
    if (s.kind === 'setup') return (P.mode === 'mirror' ? 'Press K, turn on Mirror (Brush menu): paint the left half' : P.mode === 'turns' ? 'Press K, set Turns to ' + P.turns + ' (Brush menu): paint one petal' : 'Press K and just paint') + ' - no need to be neat';
    if (s.kind === 'paint') return (P.steps[s.i].rooted ? 'Start ON the ink and paint outward: it grows out of it' : 'Paint along the limb, tip to tip, any old how') + ` (${s.i + 1} of ${n}). Scroll = brush size`;
    if (s.kind === 'sharpen') return 'Let go: it becomes a clean blade, ends turned to points';
    return 'Done. Paint over it to add more, Alt-paint to carve';
  }
  const n = P.steps.length;
  if (s.kind === 'setup') return P.mode === 'mirror' ? 'Press K, turn on Mirror (Brush menu); Shift-drag lines for the left half' : P.mode === 'turns' ? 'Press K, set Turns to ' + P.turns + ' (Brush menu); Shift-drag one petal\'s lines' : 'Press K. For exact edges: Shift-drag lines';
  if (s.kind === 'draw') return `Shift-drag one quick line along an edge (${s.i + 1} of ${n}) - overshoot is fine`;
  if (s.kind === 'snap') return 'It becomes one clean curve; near ends join up';
  if (s.kind === 'copies') return P.mode === 'mirror' ? 'Mirror draws the other side' : 'Turns copies it round the centre';
  if (s.kind === 'move' || s.kind === 'click') return 'Click inside the pocket the lines close off';
  return 'Filled: tips are where lines cross. Drag a line\'s dot to reshape';
}
function curve(sw, X, color, w) {
  ctx.beginPath();
  for (const b of SF.piecesOf(sw)) { const a = X(b[0]), c1 = X(b[1]), c2 = X(b[2]), d = X(b[3]); ctx.moveTo(a[0], a[1]); ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], d[0], d[1]); }
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function pathOf(f, X) {
  const N = f.nodes, P = new Path2D(), s = X([N[0].x, N[0].y]); P.moveTo(s[0], s[1]);
  for (let i = 0; i < N.length; i++) { const a = N[i], b = N[(i + 1) % N.length], c1 = X([a.ox, a.oy]), c2 = X([b.ix, b.iy]), e = X([b.x, b.y]); P.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], e[0], e[1]); }
  P.closePath(); return P;
}

// ---------- the panel ----------
const plans = {};
function play(k) {
  cur = k;
  const key = mode + k;
  if (!plans[key]) { try { plans[key] = mode === 'paint' ? buildPaint(k) : build(k); } catch (err) { plans[key] = null; } }
  plan = plans[key];
  if (el) { el.querySelector('.hud-title').textContent = 'How to: Shape'; for (const b of el.querySelectorAll('.hud-mode button')) b.classList.toggle('on', b.dataset.m === mode); }
  t0 = performance.now(); paused = false;
  for (const b of pick.children) b.classList.toggle('on', b.dataset.k === k);
  el.querySelector('.hud-pause').textContent = 'Pause';
  cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
}
function make() {
  el = document.createElement('div');
  el.id = 'sweepHud';
  el.innerHTML = `
    <style>
      #sweepHud { position: fixed; left: 16px; bottom: 76px; width: ${W}px; z-index: 30; background: rgba(28,28,31,0.94); color: #eee; border-radius: 12px;
        box-shadow: 0 8px 28px rgba(0,0,0,0.35); font: 12px/1.35 Inter, system-ui, sans-serif; overflow: hidden; user-select: none; }
      #sweepHud .hud-head { display: flex; align-items: center; gap: 6px; padding: 7px 8px 5px 10px; }
      #sweepHud .hud-title { font-weight: 600; flex: 1; }
      #sweepHud button { font: inherit; color: #ddd; background: rgba(255,255,255,0.08); border: 0; border-radius: 6px; padding: 2px 7px; cursor: pointer; }
      #sweepHud button:hover { background: rgba(255,255,255,0.16); }
      #sweepHud button.on { background: var(--accent-fill); color: #fff; }
      #sweepHud canvas { display: block; width: ${W}px; height: ${H}px; }
      #sweepHud .hud-cap { min-height: 34px; padding: 6px 10px 4px; color: #cfcfcf; }
      #sweepHud .hud-pick { display: flex; gap: 4px; padding: 0 8px 8px; flex-wrap: wrap; }
    </style>
    <div class="hud-head"><span class="hud-title">How to: Shape</span><span class="hud-mode"><button data-m="paint" title="Paint it loosely">Paint</button><button data-m="sweep" title="Exact edges from lines">Lines</button></span><button class="hud-pause" title="Pause / play">Pause</button><button class="hud-close" title="Hide (reopen from the Pen button menu)">✕</button></div>
    <canvas width="${W * 2}" height="${H * 2}"></canvas>
    <div class="hud-cap"></div>
    <div class="hud-pick"></div>`;
  document.body.appendChild(el);
  cv = el.querySelector('canvas'); ctx = cv.getContext('2d'); ctx.scale(2, 2);
  cap = el.querySelector('.hud-cap'); pick = el.querySelector('.hud-pick');
  for (const b of el.querySelectorAll('.hud-mode button')) b.onclick = () => { mode = b.dataset.m; play(cur); };
  for (const k of Object.keys(RECIPES)) { const b = document.createElement('button'); b.textContent = NAMES[k]; b.dataset.k = k; b.onclick = () => play(k); pick.appendChild(b); }
  el.querySelector('.hud-close').onclick = () => { hide(); try { localStorage.setItem('typegen.sweepHud', 'off'); } catch (err) { /* private mode */ } };
  el.querySelector('.hud-pause').onclick = e => {
    if (paused) { t0 = performance.now() - pausedAt; paused = false; e.target.textContent = 'Pause'; }
    else { pausedAt = (performance.now() - t0) % plan.total; paused = true; e.target.textContent = 'Play'; }
  };
  // keep pointer events on the panel from drawing on the canvas below
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) el.addEventListener(ev, e => e.stopPropagation());
}
function show(k, m) { if (!SF) return; if (m) mode = m === 'paint' && PSH ? 'paint' : 'sweep'; if (!el) make(); el.hidden = false; place(); play(k || cur); }
// beside the tools when they stand at the left: in the window's corner it lay over the lower tools, and in Font over the glyphs
function place() { const t = document.getElementById('toolbar'), r = t && t.getBoundingClientRect(); el.style.left = (r && r.width && r.height > r.width ? Math.round(r.right) + 12 : 16) + 'px'; }
function hide() { if (el) el.hidden = true; cancelAnimationFrame(raf); }
const visible = () => !!el && !el.hidden;
function wanted() { try { return localStorage.getItem('typegen.sweepHud') !== 'off'; } catch (err) { return true; } }

// still frame at `ms` into the current design's loop (for checking / screenshots); Play resumes
function at(ms) { if (!plan) return; paused = true; pausedAt = ((ms % plan.total) + plan.total) % plan.total; cancelAnimationFrame(raf); frame(0); cancelAnimationFrame(raf); if (el) el.querySelector('.hud-pause').textContent = 'Play'; }
const total = () => plan ? plan.total : 0;

root.SweepHUD = { show, hide, toggle: () => (visible() ? hide() : show()), visible, wanted, build, buildPaint, at, total, RECIPES, PAINT, mode: () => mode };
})(window);
