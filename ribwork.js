/* ribwork.js: the Ribcage brush's Loop style, drawn with Ribwork's method and model (Ribwork.html, ChatGPT's freehand
   rib brush). Each joint is a small 3D bone (a scalloped plate with real windows, ribs that turn in perspective, a
   strut back to the spine) built in a rolling frame of the stroke and projected onto it; joints are laid by arc length,
   so a shaky hand or a fast pen still gives even spacing; a twin tail ends the stroke. Ribwork paints every joint as
   white-filled tubes with a dark outline, the later joint over the earlier one.

   Typegen's engine draws a stroke in one colour, so that painting is done here: every joint's outline is put down,
   then its inside erased (later joints erase what they cover), on a fine signed field that is traced into contours.
   Those contours ARE the pen line (marked .band / .pen, the way Ribcage's Ribbed spine was), and the first carries
   .cover, the whole silhouette, so the Outline node lays the stroke over what was drawn before it.

   Brush node: Ribwork (path → shape), plugged into every engine by install(e) (Locks' wire(), the picture worker).
   install also routes Ribcage: a stroke on a brush with a Rib sweep node, in any style but Bands, is drawn through a
   copy of its brush whose Rib sweep node is this node, so old Claw / Ribbed / Mixed strokes redraw as Ribwork too,
   locked engines included. A stroke's families ride in st.sty: 'ribwork|<meet>|<spine family>.<rib family>'.
   The model block below is Ribwork's own code, unchanged. No DOM. Test: node --test _test/ribwork.test.js */
function TGRibworkFactory() {
'use strict';
/* All dimensions below are relative to the current joint radius. The model
   is built in a rolling local 3D frame and projected onto the pen stroke. */
const TAU=Math.PI*2;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const defaults={width:151,spacing:100,curl:68,twist:62,taper:53};
function random(seed,index,channel){
 let h=(seed|0)^Math.imul(index+29,0x45d9f3b)^Math.imul(channel+13,0x27d4eb2d);
 h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
 return ((h^(h>>>16))>>>0)/4294967296;
}
function measure(points){
 const s=[0];for(let i=1;i<points.length;i++)s.push(s[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
 return {p:points,s,total:s.at(-1)||0};
}
function sample(line,d){
 const {p,s,total}=line;if(p.length===1)return p[0];d=clamp(d,0,total);
 let a=0,b=p.length-1;while(b-a>1){const m=(a+b)>>1;if(s[m]<=d)a=m;else b=m}
 const t=(d-s[a])/(s[b]-s[a]||1);return [mix(p[a][0],p[b][0],t),mix(p[a][1],p[b][1],t),mix(p[a][2]??1,p[b][2]??1,t)];
}
function direction(line,d,span){
 const a=sample(line,d-span),b=sample(line,d+span);let dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
 if(l<.001){const q=sample(line,d+.65),p=sample(line,d-.2);dx=q[0]-p[0];dy=q[1]-p[1];l=Math.hypot(dx,dy)}
 return l>.001?[dx/l,dy/l]:[0,1];
}
function strokeFrame(line,d,width){
 const span=clamp(width*.09,3,17),p=sample(line,d),a=direction(line,d,span);
 const b=direction(line,d-span,span),c=direction(line,d+span,span);
 return {x:p[0],y:p[1],pressure:p[2]??1,tx:a[0],ty:a[1],
 bend:Math.atan2(b[0]*c[1]-b[1]*c[0],b[0]*c[0]+b[1]*c[1])};
}
function bone(stroke,frame,d,i,r,pitch){
 const {settings:s,seed}=stroke,rand=k=>random(seed,i,k),phase=random(seed,0,21)*TAU;
 const turnScale=1-.42*ease((Math.abs(frame.bend)-.32)/1.65);
 r*=turnScale;pitch*=turnScale;
 const twist=s.twist/100,curl=s.curl/100;
 const roll=.10+twist*(2.10*Math.sin(d/(s.width*1.65)+phase)+.34*Math.sin(d/(s.width*.67)+phase*.5)) + .23*frame.bend;
 const cr=Math.cos(roll),sr=Math.sin(roll),tilt=.38+.13*Math.sin(d/(s.width*1.9)+phase);
 const polygons=[];const pitchRatio=pitch/r;
 function project(x,y,z){
  const side=x*cr+z*sr,depth=z*cr-x*sr,along=y+tilt*depth;
  return [frame.x+r*(frame.ty*side+frame.tx*along),frame.y+r*(-frame.tx*side+frame.ty*along)];
 }
 // A variable-width swept tube. A common winding lets the fill merge the
 // processes where they meet, leaving open windows between the struts.
 function tube(curve,radius,steps){
  const points=[],left=[],right=[];
  for(let k=0;k<=steps;k++){const t=k/steps;points.push(project(...curve(t)))}
  for(let k=0;k<=steps;k++){const a=points[Math.max(0,k-1)],b=points[Math.min(steps,k+1)],p=points[k],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,h=Math.max(.025,radius(k/steps)*r);
   const nx=-dy/len*h,ny=dx/len*h;left.push([p[0]+nx,p[1]+ny]);right.push([p[0]-nx,p[1]-ny])}
  const ring=left.concat(right.reverse());let area=0;
  for(let k=0;k<ring.length;k++){const a=ring[k],b=ring[(k+1)%ring.length];area+=a[0]*b[1]-b[0]*a[1]}
  if(area<0)ring.reverse();polygons.push(ring);
 }
 function ligament(a,b,bow,thickness){
  const bump=.57+.13*Math.sin(a[0]*17+b[1]*9+i*.41);
  tube(t=>a.map((v,k)=>mix(v,b[k],t)+bow[k]*Math.sin(Math.PI*t)+.16*bow[k]*Math.sin(TAU*t)),t=>thickness*(.70+.37*Math.cos(TAU*t)+.53*Math.exp(-((t-bump)**2)/.012)),10);
 }
 const core=.155+.027*Math.sin(d/55+phase),lobe=.09+.045*rand(2),height=.09+.07*rand(3);
 // The centrum has two bowed margins. Their separation forms a real foramen.
 const front=[0,height,.04],back=[0,-height*.92,-.07];
 for(const side of [-1,1]){
  const wing=[side*(core+.045*(rand(side+6)-.5)),.015, .035];
  ligament(front,wing,[side*.035,.03,.04],.032+.013*rand(side+7));
  ligament(wing,back,[side*.04,-.018,-.018],.034);
 }
 // A central process and its paired articular lobes interlock with the next joint.
 const peak=[.045*(rand(18)-.5),pitchRatio*.73+.055,-.10-.16*rand(17)];
 tube(t=>[mix(front[0],peak[0],t)+.02*Math.sin(TAU*t),mix(front[1],peak[1],t),mix(front[2],peak[2],t)],
  t=>.013+.034*(1-t)+.024*Math.exp(-((t-.83)**2)/.013),9);
 const order=sr<0?[1,-1]:[-1,1];
 for(const side of order){
  const k=side===1?30:45;
  const short=1-.45*clamp(-side*frame.bend,0,1);
  const spread=short*(.89+.11*Math.sin(d/85+phase+side*.75)+.07*(rand(k)-.5));
  const angle=1.36+1.03*curl+.23*Math.sin(d/113+side)+.15*(rand(k+1)-.5);
  const sweep=(.24+curl*.85)*(.88+.25*rand(k+2)),zdepth=.53+.19*Math.sin(d/112+phase+side*.24);
  const start=[side*core,.025,.036], shoulder=[side*(core+lobe+.08),.005,-.025];
  const flank=[side*(core+.08),-height*.86,-.035];
  ligament(start,shoulder,[side*.025,.036,.019],.03);
  ligament(flank,back,[side*.03,-.018,0],.033);
  ligament(flank,shoulder,[side*.02,.01,-.018],.027);
  const crown=[side*(core+.028),height*(1.05+.38*rand(k+4)),.03+.09*rand(k+5)];
  ligament(front,crown,[0,-.012,.008],.023);ligament(crown,shoulder,[side*.02,-.022,.01],.023);
  const rib=t=>{
   const bend=angle*t;
   return [shoulder[0]+side*spread*(.86*Math.sin(bend)+.032*Math.sin(Math.PI*t)),
    shoulder[1]+.15*Math.sin(bend)-sweep*t**1.72,
    shoulder[2]+zdepth*(1-Math.cos(bend))];
  };
  tube(rib,t=>.008*(1-t)+.003+.043*(1-t)**2+.013*Math.exp(-((t-.13)**2)/.004),23);
  // A secondary strut reconnects farther down the rib and encloses a narrow
  // opening. Varying its reach changes the topology of successive joints.
  const join=.22+.20*rand(k+6),tip=rib(join);
  ligament(flank,tip,[side*.045,-.04-.037*rand(k+7),.02],.018+.008*rand(k+8));
  if(rand(k+9)>.66){
   const root=rib(.10),end=[root[0]+side*(.09+.07*rand(k+10)),root[1]+.09,root[2]-.07];
   tube(t=>[mix(root[0],end[0],t),mix(root[1],end[1],t)+.024*Math.sin(Math.PI*t),mix(root[2],end[2],t)],t=>.020*(1-t)+.002,6);
  }
  if(rand(k+12)>.79){
   const reach=.11+.12*rand(k+13);
   tube(t=>{const p=rib(.37+t*reach);return [p[0]+side*(.037+.020*Math.sin(Math.PI*t)),p[1]+.050,p[2]]},
    t=>.002+.009*Math.sin(Math.PI*t),8)
  }
 }
 return {polygons,ink:clamp(.88+r*.0018+.09*(rand(80)-.5),.8,1.25),
  joint:{d,r,x:frame.x,y:frame.y,ends:[project(-core,0,.035),project(core,0,.035)]}};
}
function connectJoints(line,a,b,side){
 // Each ligament bridges two actual joint positions along the input curve.
 // This continuous backbone also follows corners between widely spaced ribs.
 const mid=[],left=[],right=[],p=a.ends[side],q=b.ends[side];
 for(let j=0;j<=9;j++){const t=j/9,u=mix(a.d,b.d,t),c=sample(line,u),v=direction(line,u,4);
  const bow=(side?1:-1)*Math.sin(Math.PI*t)*mix(a.r,b.r,t)*.035;
  mid.push([c[0]+mix(p[0]-a.x,q[0]-b.x,t)+bow*v[1],c[1]+mix(p[1]-a.y,q[1]-b.y,t)-bow*v[0]])}
 for(let j=0;j<mid.length;j++){
  const v=mid[Math.max(0,j-1)],w=mid[Math.min(mid.length-1,j+1)],dx=w[0]-v[0],dy=w[1]-v[1],l=Math.hypot(dx,dy)||1;
  const t=j/9,h=mix(a.r,b.r,t)*(.013+.018*(2*t-1)**2),n=-dy/l*h,m=dx/l*h;
  left.push([mid[j][0]+n,mid[j][1]+m]);right.push([mid[j][0]-n,mid[j][1]-m])
 }return right.concat(left.reverse())
}
// width, fenestra size, crest height, crest count, shoulders, rim lobing, pitch
const columnFamilies=[
 ['Knuckled',1.08,.85,1.05,1,1.12,1.00,.98],
 ['Wide windows',1.26,1.32,.66,1,1.20,.78,1.16],
 ['Split crown',.96,.89,1.25,2,.98,.94,1.06],
 ['Low saddle',1.34,.77,.56,1,1.26,.78,.85],
 ['Tall crest',.80,.91,1.70,1,.85,1.12,1.10],
 ['Perforated',1.24,.94,.82,2,1.28,1.27,.94],
 ['Narrow column',.70,.72,.96,1,.65,.92,.79],
 ['Scalloped',1.14,.86,.88,3,1.08,1.48,1.03],
 ['Twin windows',1.33,1.10,.75,1,1.10,.80,1.09],['Antler crest',.93,.83,1.42,2,1.04,1.06,1.10],
 ['Ladder keel',1.16,.94,.67,2,.79,.74,.86],['Offset shield',1.37,1.11,1.27,1,1.19,1.07,1.15],
 ['Ring joint',.85,1.30,.46,1,.72,.67,1.06],['Split saddle',1.31,.92,.60,2,1.30,.86,1.02],
 ['Pierced fan',1.43,.85,1.18,3,1.18,1.13,1.07],['Sawtooth',.92,.71,1.34,3,.90,1.60,.92]
];
// reach, angular sweep, axial rake, blade width, side branch, detached splinter
const ribFamilies=[
 ['Recurved',1.08,1.10,1.05,.84,.17,.19],
 ['Long sickle',1.40,1.09,1.25,.70,.04,.13],
 ['Fine comb',.73,.86,.74,.52,.02,.24],
 ['Forked tips',1.04,1.03,.98,.80,.72,.09],
 ['Swept blades',1.17,.77,1.43,1.26,.10,.10],
 ['Deep hooks',.99,1.39,1.05,.80,.11,.16],
 ['Paired ribs',1.00,.99,.97,.68,.92,.04],
 ['Splintered',1.12,1.13,1.05,.69,.24,.73],
 ['Return barb',1.16,1.15,1.02,.78,.12,.18],['Fractured hooks',1.21,1.19,1.15,.84,.14,.43],
 ['Fishhook',1.08,1.28,.99,.72,.06,.09],['Separated tips',.98,1.08,1.17,.66,.41,.54]
];
// Planar contour geometry shared by the rib tips and the bifurcating terminal.
function xyStrip(curve,halfWidth,steps){
 const p=Array.from({length:steps+1},(_,j)=>curve(j/steps)),a=[],b=[];
 for(let j=0;j<p.length;j++){
  const lo=p[Math.max(0,j-1)],hi=p[Math.min(steps,j+1)],dx=hi[0]-lo[0],dy=hi[1]-lo[1],len=Math.hypot(dx,dy)||1;
  const h=Math.max(.012,halfWidth(j/steps)),nx=-dy*h/len,ny=dx*h/len;
  a.push([p[j][0]+nx,p[j][1]+ny]);b.push([p[j][0]-nx,p[j][1]-ny])
 }return winding(a.concat(b.reverse()))
}
function bezier2(a,b,c,d,t){
 const u=1-t;return [0,1].map(j=>u*u*u*a[j]+3*u*u*t*b[j]+3*u*t*t*c[j]+t*t*t*d[j])
}
function distalRib(polygons,curve,thickness,r,roll,kind,side){
 const chipChance=kind===9||kind===7?.71:kind===11?.48:.23;
 const withChip=roll(2)<chipChance&&r>12;
 const point=(t,offset=0)=>{
  const p=curve(t);if(!offset)return p;
  const a=curve(Math.max(0,t-.01)),b=curve(Math.min(1,t+.01)),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;
  return [p[0]-offset*dy/l,p[1]+offset*dx/l]
 };
 const strip=(a,b,offset=0,isChip=false)=>{
  polygons.push(xyStrip(t=>point(mix(a,b,t),offset*(.8+.4*t)),t=>{
   const h=thickness(mix(a,b,t))*r;
   return isChip?Math.max(.08,r*.0065)*(.22+.78*Math.sin(Math.PI*t)**.65):h
  },Math.max(6,Math.ceil(39*(b-a)))))
 };
 if(withChip){
  const cut=.49+.27*roll(3),gap=.016+.021*roll(4),shard=.036+.056*roll(5);
  strip(0,cut);strip(cut+gap,cut+gap+shard,r*(.011+.015*roll(6))*side,true);
  strip(cut+gap+shard+gap*.8,1)
 }else strip(0,1);
 // A short return barb changes direction at the extreme tip. The shoulder
 // gives it a triangular outline and its narrow return dissolves to a point.
 if(roll(0)>(kind===8||kind===10?.97:.78)||r<5)return;
 const end=curve(1),a=curve(.97),b=curve(.92),dx=end[0]-a[0],dy=end[1]-a[1],l=Math.hypot(dx,dy)||1,tx=dx/l,ty=dy/l;
 const cross=(a[0]-b[0])*dy-(a[1]-b[1])*dx,hand=Math.abs(cross)>.015?Math.sign(cross):side,nx=-ty*hand,ny=tx*hand;
 const length=r*(.062+.074*roll(7))*(kind===10?1.4:1),width=r*(.029+.034*roll(8));
 const loc=(t,n)=>[end[0]+tx*t+nx*n,end[1]+ty*t+ny*n];
 const toe=loc(.017*r,width*.10),pointBack=loc(-length,width);
 const lip=[loc(-.013*r,-.002*r),loc(.009*r,-.006*r),toe];
 for(let j=1;j<=9;j++)lip.push(bezier2(toe,loc(.011*r,width*.37),loc(-length*.51,width*.75),pointBack,j/9));
 lip.push(loc(-length*.44,width*.65),loc(-length*.23,width*.43),loc(-.008*r,width*.12),loc(-.016*r,.003*r));
 polygons.push(winding(lip));
 if(withChip&&roll(9)>.58){
  const q=loc(-length*.32,width*1.52);
  polygons.push(xyStrip(t=>[q[0]-tx*length*.43*t+nx*width*.14*t,q[1]-ty*length*.43*t+ny*width*.14*t],
   t=>r*(.001+.004*Math.sin(Math.PI*t)),7))
 }
}
function dualTail(stroke,line,span,atStart,visit,hybrid){
 const v=stroke.anatomy,s=stroke.settings,seed=v.rib,root=atStart?span:line.total-span,dir=atStart?-1:1;
 const rand=k=>hybrid?hybrid.noise('rib',47,k):random(seed,47,k),p=sample(line,root),normal0=direction(line,root,Math.min(12,span*.09));
 const handed=rand(91)>.5?-1:1,room=Math.min(span,s.width*1.50);
 const feature=(polygons,ink,kind)=>visit({polygons,ink,feature:kind,joint:{d:root,r:room*.05,x:p[0],y:p[1],ends:[p.slice(0,2),p.slice(0,2)]}},false,null);
 for(const fork of [1,0]){
  const length=fork?.78+.13*rand(13):1,reach=fork?(.18+.13*rand(14))*room:0;
  function position(t){
   const dist=root+dir*span*length*t,c=sample(line,dist),a=direction(line,dist,Math.max(2,span*.055));
   const ax=mix(normal0[0],a[0],.38),ay=mix(normal0[1],a[1],.38),l=Math.hypot(ax,ay)||1;
   const spread=reach*(.58*t+.42*t*t);const bow=(fork?.034:-.071)*room*Math.sin(Math.PI*t)*t;
   return [c[0]+dir*handed*(-ay/l)*(spread+bow),c[1]+dir*handed*(ax/l)*(spread+bow)]
  }
  function frame(t){
   const q=position(t),a=position(Math.max(0,t-.009)),b=position(Math.min(1,t+.009)),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;
   return [q[0],q[1],dx/l,dy/l,-dy/l,dx/l]
  }
  const shaftHalf=t=>Math.max(.065,room*(fork?.011:.021)*(1-t)**.76);
  const width=t=>shaftHalf(t)*(.86+.09*Math.sin(t*TAU*3+rand(2)*4)+.10*Math.sin(t*TAU*12+rand(8)*3)*(1-t));
  const plates=[];
  const runs=fork?[[0,.24],[.265,.46],[.487,.67],[.695,1]]:[[0,1]];
  for(const [a,b] of runs)plates.push(xyStrip(t=>position(mix(a,b,t)),t=>width(mix(a,b,t)),Math.max(10,Math.ceil(52*(b-a)))));
  // Short, individually curved teeth on the facing edges of the two tails.
  const inside=-handed;
  const start=(fork?.19:.08)+.05*rand(fork+17),limit=fork?.78:.73;
  const count=Math.max(4,Math.round(span*length/((fork?6.5:4.6)+.025*s.width)));
  for(let j=0;j<count;j++){
   const u=(j+.26*(rand(330+j+fork*66)-.5))/Math.max(1,count-1),t=mix(start,limit,u),f=frame(t);
   const ar=rand(150+j+fork*80),pitch=span*length*(limit-start)/Math.max(1,count-1);
   const h=room*(fork?.048:.071)*(.68+.59*ar)*(1-.74*u),tilt=pitch*(.62+.51*ar);
   const g=fork?width(t)*1.9+room*.008:(j%5===3||u>.66?Math.max(.65,room*.007):0);
   const xy=(a,n)=>[f[0]+a*f[2]+n*f[4]*inside,f[1]+a*f[3]+n*f[5]*inside];
   const a=xy(0,width(t)*.40+g),b=xy(pitch*.32,width(t)+h*.25+g),c=xy(-tilt*.4,width(t)+h*.90+g),e=xy(-tilt,width(t)+h+g);
   plates.push(xyStrip(k=>bezier2(a,b,c,e,k),k=>Math.max(.05,room*(fork?.0044:.0062))*(.15+.85*Math.sin(Math.PI*(.09+.88*k))**.78),12));
   if((j+fork)%3===0&&u<.84){
    const pos=(k)=>xy(pitch*(.08-.48*k),-(width(t)+room*.018+k*h*.44));
    plates.push(xyStrip(pos,k=>Math.max(.045,room*.0045)*(.22+.78*Math.sin(Math.PI*k)),7))
   }
  }
  feature(plates,clamp(room*.0061,.28,.86),'tail shaft');
  // An interrupted longitudinal incision follows the taper and stays inside
  // the rail. Its endpoint precedes the bare, smooth needle tip.
  const marks=[];for(const [from,to] of [[.13,.39],[.42,.64],[.67,.81]]){
   for(const [a,b] of runs){
    const lo=Math.max(from,a+.008),hi=Math.min(to,b-.008);
    if(hi-lo<.025||width(lo)<.54)continue;
    marks.push(xyStrip(u=>{const t=mix(lo,hi,u),f=frame(t),off=width(t)*(.20+.14*Math.sin(Math.PI*u))*inside;
     return [f[0]+f[4]*off,f[1]+f[5]*off]},u=>.025+.085*Math.sin(Math.PI*u),15))
   }
  }if(marks.length)feature(marks,clamp(room*.0019,.11,.32),'tail striations');
  if(!fork&&room>30){
   const rootT=.73+.04*rand(44),f=frame(rootT),a=position(rootT);
   const loc=(along,n)=>[a[0]+f[2]*along+f[4]*n*inside,a[1]+f[3]*along+f[5]*n*inside];
   const b=loc(room*.048,room*.034),c=loc(-room*.020,room*.070),e=loc(-room*.074,room*.099);
   feature([xyStrip(t=>bezier2(a,b,c,e,t),t=>room*(.006*(1-t)+.0005),18)],clamp(room*.004,.22,.65),'tail spur')
  }
 }
}
const pairBook=[
 ['Reference · split quill',0,8,55248,39056],
 ['Twin windows · fishhook',8,10,19037,62481],
 ['Antler crest · chipped sickle',9,9,56293,17827],
 ['Ladder keel · fine comb',10,2,28031,71369],
 ['Offset shield · return barb',11,8,37097,54059],
 ['Ring joint · separated tips',12,11,86573,21961],
 ['Split saddle · paired ribs',13,6,47963,68351],
 ['Pierced fan · deep hooks',14,5,39419,82373],
 ['Sawtooth · fractured hooks',15,9,62311,41443],
 ['Wide windows · long sickle',1,1,95471,31469],
 ['Tall crest · needle hook',4,10,14741,87103],
 ['Scalloped · splintered',7,7,73679,35753],
 ['Perforated · forked tips',5,3,29531,76919],
 ['Narrow column · split quill',6,8,19603,49727],
 ['Split crown · swept blades',2,4,85933,26489],
 ['Low saddle · recurved',3,0,65809,16703]
];

columnFamilies.push(
 ['Keyhole crest',1.18,1.08,1.23,1,1.18,.92,1.07],
 ['Bridge plate',1.36,1.02,.68,2,1.16,.85,1.09],
 ['Forked keel',.96,.88,1.35,2,.94,1.18,.98],
 ['Honeycomb plate',1.45,.82,.89,3,1.20,1.08,1.14]
);
ribFamilies.push(
 ['Notched sickle',1.29,1.19,1.09,.98,.16,.42],
 ['Spur hook',1.09,1.27,1.12,.83,.10,.19],
 ['Drawn needle',1.47,.91,1.23,.55,.035,.16],
 ['Double barb',1.12,1.15,1.03,.79,.14,.24]
);
pairBook.push(
 ['Keyhole · double barb',16,15,48163,70241],['Bridge plate · notched sickle',17,12,83719,26183],
 ['Forked keel · spur hook',18,13,26417,75391],['Honeycomb · drawn needle',19,14,59387,14249],
 ['Keyhole · chipped blade',16,9,72431,28657],['Bridge plate · paired quill',17,6,15383,82471],
 ['Forked keel · long sickle',18,1,68473,51913],['Honeycomb · return barb',19,8,27947,95021],
 ['Antler crest · notched sickle',9,12,34981,67289],['Twin windows · drawn needle',8,14,61223,45709],
 ['Perforated · double barb',5,15,83537,31477],['Offset shield · spur hook',11,13,21683,93761],
 ['Pierced fan · fine comb',14,2,76847,42043],['Ring joint · deep hooks',12,5,46867,28663],
 ['Narrow column · fishhook',6,10,30259,66137],['Stepped crown · split tip',2,11,91331,58403]
);
function genes(a){return {column:a.column,rib:a.rib,columnFamily:a.columnFamily,ribFamily:a.ribFamily}}
function bookGenes(index){const [,columnFamily,ribFamily,column,rib]=pairBook[index];return {columnFamily,ribFamily,column,rib}}
function compareGenes(a,b){for(const k of ['columnFamily','column','ribFamily','rib'])if(a[k]!==b[k])return a[k]-b[k];return 0}
function compileBlend(v){
 const second=v?.second;
 if(!second||!Number.isInteger(v.percent)||v.percent<=0)return null;
 if(!Number.isInteger(second.column)||!Number.isInteger(second.rib)||!columnFamilies[second.columnFamily]||!ribFamilies[second.ribFamily]||compareGenes(v,second)===0)return null;
 if(v.percent>=100)return {only:v.second};
 // Canonical ordering makes swapping the parents and complementing the
 // percentage exactly reproducible, including all discrete choices.
 const forward=compareGenes(v,v.second)<0;
 const a=forward?v:v.second,b=forward?v.second:v,amount=(forward?v.percent:100-v.percent)/100;
 const cs=(a.column^b.column)>>>0;
 const weight=i=>clamp(amount+(.50-coherent(cs,i/6.2,560))*.68*amount*(1-amount),0,1);
 function noise(part,i,k,w=amount){return mix(random(a[part],i,k),random(b[part],i,k),w)}
 function drift(part,u,k,w=amount){return mix(coherent(a[part],u,k),coherent(b[part],u,k),w)}
 function phase(k,factor=1){const x=random(a.column,0,k)*TAU*factor,y=random(b.column,0,k)*TAU*factor;return x+amount*Math.atan2(Math.sin(y-x),Math.cos(y-x))}
 function joint(i){
  const w=weight(i),cf=coherent(cs,i/4.9,568)<w?b.columnFamily:a.columnFamily;
  const rf=coherent((a.rib^b.rib)>>>0,i/4.1,573)<w?b.ribFamily:a.ribFamily;
  const C=columnFamilies[a.columnFamily].map((n,k)=>k===0?columnFamilies[cf][0]:k===4?columnFamilies[cf][4]:mix(n,columnFamilies[b.columnFamily][k],w));
  const R=ribFamilies[a.ribFamily].map((n,k)=>k===0?ribFamilies[rf][0]:mix(n,ribFamilies[b.ribFamily][k],w));
  return {w,cf,rf,C,R,col:k=>noise('column',i,k,w),rib:k=>noise('rib',i,k,w),cn:k=>drift('column',i/4.6,k,w),rn:k=>drift('rib',i/4.1,k,w)}
 }
 return {noise,drift,phase,joint};
}

const referencePair={column:55248,rib:39056,columnFamily:0,ribFamily:8,detail:2,tail:'twin'};
function coherent(seed,u,channel){
 const i=Math.floor(u);return mix(random(seed,i,channel),random(seed,i+1,channel),ease(u-i))
}
function winding(ring,positive=true){
 let area=0;for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];area+=a[0]*b[1]-a[1]*b[0]}
 return (area>0)===positive?ring:ring.reverse()
}
function roundLoop(points,steps=4){
 const out=[],n=points.length;
 for(let i=0;i<n;i++){
  const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],d=points[(i+2)%n];
  for(let k=0;k<steps;k++){const t=k/steps,t2=t*t,t3=t2*t;out.push(b.map((x,j)=>.5*(2*x+(-a[j]+c[j])*t+(2*a[j]-5*x+4*c[j]-d[j])*t2+(-a[j]+3*x-3*c[j]+d[j])*t3)))}
 }return out
}
function developedBone(stroke,f,d,i,r,pitch,hybrid=null,traits=null){
 const s=stroke.settings,a0=stroke.anatomy,v=traits?{...a0,columnFamily:traits.cf,ribFamily:traits.rf}:a0;
 const cs=v.column,rs=v.rib,C=traits?.C??columnFamilies[v.columnFamily],R=traits?.R??ribFamilies[v.ribFamily];
 const col=traits?.col??(k=>random(cs,i,k)),rib=traits?.rib??(k=>random(rs,i,k)),cn=traits?.cn??(k=>coherent(cs,i/4.6,k)),rn=traits?.rn??(k=>coherent(rs,i/4.1,k));
 const bend=1-.38*ease((Math.abs(f.bend)-.30)/1.7);r*=bend;pitch*=bend;
 const phase=hybrid?hybrid.phase(39):random(cs,0,39)*TAU,tw=s.twist/100;
 const roll=.18+tw*(1.04*Math.sin(d/(s.width*1.32)+phase)+.36*Math.sin(d/(s.width*.63)+(hybrid?hybrid.phase(39,.5):.5*phase)))+.19*f.bend;
 const cr=Math.cos(roll),sr=Math.sin(roll),tilt=.36+.20*(cn(5)-.5);
 const project=(x,y,z=0,hang=0)=>{const n=x*cr+z*sr,a=y+(z*cr-x*sr)*tilt,up=-f.tx*n+f.ty*a;
  return [f.x+r*(f.ty*n+f.tx*a),f.y+r*(up-Math.min(0,up)*.76*ease(4.2*hang)+hang)]};
 const polygons=[];
 function sweep(fn,size,n){
  const line=Array.from({length:n+1},(_,k)=>project(...fn(k/n))),a=[],b=[];
  for(let k=0;k<=n;k++){const p=line[k],v=line[Math.max(0,k-1)],w=line[Math.min(k+1,n)],dx=w[0]-v[0],dy=w[1]-v[1],l=Math.hypot(dx,dy)||1,h=Math.max(.014,r*size(k/n)),nx=-dy/l*h,ny=dx/l*h;a.push([p[0]+nx,p[1]+ny]);b.push([p[0]-nx,p[1]-ny])}
  polygons.push(winding(a.concat(b.reverse())))
 }
 // Enclose a scalloped plate with a shoulder at each rib root. The two
 // borders have different rhythms, so neighboring joints interlock loosely.
 const half=.445*C[1]*(.85+.30*cn(11)),h=Math.min(.26,(.18+.06*cn(9))*Math.sqrt(pitch/(.33*r)));
 const lean=(cn(17)-.5)*.17;
 const plateZ=(x,y)=>.073+.15*x+lean*y;
 const knots=[];
 for(let j=0;j<=20;j++){
  const t=j/20,x=(t*2-1)*half,env=Math.sin(Math.PI*t)**.57;
  let y=env*(.54+.26*Math.sin(t*TAU*3+cn(8)*3)+.34*(col(77+j)-.5)*C[6]);
  for(let j2=0;j2<C[4];j2++){
   const pos=(j2+1)/(C[4]+1)+(cn(12+j2)-.5)*.12;
   const shoulder=Math.exp(-(((t-pos)/.080)**4));
   y+=C[3]*(.72+.50*col(15+j2))*shoulder*(.89+.14*Math.cos((t-pos)*44))
  }
  if(v.columnFamily===11)y+=.72*Math.exp(-(((t-.72)/.10)**2))-.28*Math.exp(-(((t-.30)/.10)**2));
  if(v.columnFamily===13)y-=.93*Math.exp(-(((t-.50)/.075)**2));
  if(v.columnFamily===15)y+=.42*(t*6-Math.floor(t*6))*env;
  knots.push([x,h*y]);
 }
 for(let j=19;j>=1;j--){const t=j/20,env=Math.sin(t*Math.PI)**.5;
  knots.push([(2*t-1)*half,-h*env*(.71+.28*Math.sin(t*TAU*3.4+cn(14)*4)+.42*(col(107+j)-.5)*C[6])])}
 polygons.push(winding(roundLoop(knots).map(([x,y])=>project(x,y,plateZ(x,y)))));
 // True counter-wound apertures leave the earlier ribs visible through them.
 function aperture(x,y,rx,ry,key){
  if(Math.min(rx,ry)*r<.75)return;
  const phase1=col(130+key)*TAU,phase2=cn(30+key)*TAU,tilt2=(col(145+key)-.5)*.34;
  const ring=[];for(let k=0;k<34;k++){const a=TAU*k/34;
   const ripple=1+.15*Math.cos(3*a+phase1)+.075*Math.sin(5*a+phase2)+.065*Math.cos(2*a+phase2);
   const xx=x+rx*Math.cos(a)*ripple,yy=y+ry*(Math.sin(a)+tilt2*Math.cos(a))*ripple;
   ring.push(project(xx,yy,plateZ(xx,yy)))
  }polygons.push(winding(ring,false))
 }
 const opening=.83+.34*cn(111);
 if(v.columnFamily===16){
  const keyhole=[[-.24,-.18],[-.24,.10],[-.17,.36],[-.08,.42],[-.08,.72],[.10,.72],[.09,.40],[.21,.28],[.25,.04],[.20,-.24],[.0,-.39]];
  polygons.push(winding(roundLoop(keyhole).map(([x,y])=>{const px=x*half*opening,py=y*h;return project(px,py,plateZ(px,py))}),false))
 }else if(v.columnFamily===17){
  for(const side of [-1,1])aperture(side*half*.34,-h*.06,half*.18,h*.48,100+side);
  aperture(0,h*.25,.065*half,.18*h,104)
 }else if(v.columnFamily===19){
  for(const [x,y,rx,ry,k] of [[-.29,-.21,.145,.25,108],[.18,-.24,.15,.23,109],[-.06,.17,.15,.22,110],[.37,.18,.09,.15,111],[-.46,.17,.07,.13,112]])aperture(x*half,y*h,rx*half,ry*h,k)
 }else if(v.columnFamily===8||v.columnFamily===13){
  for(const side of [-1,1])aperture(side*.29*half,-.04*h,.21*half*opening,.48*h,side+42)
 }else if(v.columnFamily===10){
  for(const j of [-1,0,1])aperture(j*.31*half,0,.10*half,.50*h,39+j)
 }else if(v.columnFamily===12)aperture(0,-.02*h,half*.50,h*.64,19);
 else aperture(-half*.074,-h*.035,half*Math.min(.49,.39*C[2]*opening),h*Math.min(.74,.58*C[2]*opening),0);
 if(v.columnFamily===18){
  for(const side of [-1,1])sweep(t=>[side*half*(.16+.24*t),h*(.58+1.32*t),plateZ(side*half*.22,h)+.12*t],t=>.030*(1-t)+.002,12)
 }
 if(v.columnFamily===9){
  for(const side of [-1,1]){
   const x=half*.31*side;sweep(t=>[x+side*half*.23*t,h*(1.22+1.1*t),plateZ(x,h)],t=>.031*(1-t)+.002,12);
   sweep(t=>[x+side*half*(.11-.10*t),h*(1.74+.48*t),plateZ(x,h)],t=>.017*(1-t)+.001,8)
  }
 }
 for(const side of [-1,1]){
  const a=side>0?5:12;
  if(col(a)>.16||C[4]>1)aperture(side*half*(.62+.055*col(a+1)),h*(col(a+2)-.52)*.22,half*(.085+.03*col(a+3)),h*(.23+.10*col(a+4)),a);
  if(v.columnFamily===5||v.columnFamily===14)aperture(side*half*.43,h*.15,half*.04,h*.14,a+18)
 }
 for(const side of [-1,1]){
  const k=side>0?25:65,short=1-.46*clamp(-side*f.bend,0,1);
  const shoulder=side*half*(.79+.08*col(k)),rootY=.006+.026*(cn(k)-.5);
  const reach=R[1]*short*(.64+.49*rn(k)+.14*(rib(k)-.5));
  const angle=clamp((1.42+1.04*s.curl/100)*R[2]+.28*(rn(k+1)-.5),1.1,3.28);
  const rake=R[3]*(.78+.47*rn(k+2)),depth=.36+.32*rn(k+3);
  const shape=t=>{const a=angle*t,neck=Math.sin(Math.PI*Math.min(1,t/.42));
   return [shoulder+side*reach*(Math.sin(a)+.042*neck-.069*ease((t-.90)/.10)),rootY+.15*Math.sin(a)-.55*rake*t**1.82,
    plateZ(shoulder,rootY)+depth*(1-Math.cos(a))-.043*neck,(.76+.48*rn(k+14))*R[3]*t**1.55]
  };
  // A thick, fenestrated neck falls away quickly into a hairline hook.
  const rootMass=(.061+.026*rn(k+5))*C[5];
  const thickness=t=>(v.ribFamily===12?1-.62*Math.exp(-(((t-.27)/.038)**2)):1)*(.0018+.006*(1-t)+rootMass*(1-t)**4+.024*Math.exp(-(((t-.17)/.066)**2)))*R[4];
  if(v.detail===2){
   distalRib(polygons,t=>project(...shape(t)),thickness,r,j=>rib(250+k*11+j),v.ribFamily,side)
  }else if(rib(k+15)<(v.ribFamily===7?.57:.12)){
   const cut=.42+.26*rn(k+16),resume=cut+.032+.045*rib(k+17);
   sweep(t=>shape(t*cut),t=>thickness(t*cut)*(.24+.76*ease((1-t)/.12)),22);
   sweep(t=>shape(mix(resume,1,t)),t=>thickness(mix(resume,1,t))*(.25+.75*ease(t/.12)),18)
  }else sweep(shape,thickness,36);
  const end=.22+.24*rn(k+6),tip=shape(end),base=[shoulder*.64,-h*.62,plateZ(shoulder*.64,-h*.62),0];
  sweep(t=>base.map((n,j)=>mix(n,tip[j],t)+[side*.055,-.15-.045*rn(k+13),.035,0][j]*Math.sin(Math.PI*t)),t=>.017+.026*(1-t)**2+.011*Math.exp(-(((t-.60)/.12)**2)),17);
  if(v.ribFamily===13||v.ribFamily===15){
   const bases=v.ribFamily===15?[.69,.87]:[.78];
   for(const u of bases){const start=shape(u);sweep(t=>[start[0]+side*.064*t,start[1]+.089*t+.018*Math.sin(Math.PI*t),start[2]-.054*t,start[3]-.028*t],t=>.012*(1-t)+.0008,8)}
  }
  if(rib(k+7)<R[5]){
   const start=v.ribFamily===6?.08:.41+.28*rn(k+8),length=v.ribFamily===6?.78:.20+.19*rib(k+9);
   sweep(t=>{const p=shape(Math.min(1,start+length*t)),lift=Math.sin(t*Math.PI*.73)*t**.55;
    return [p[0]+side*.12*lift,p[1]+(.09+.09*rn(k+11))*lift,p[2]-.07*lift,p[3]]},
    t=>(.017*(1-t)**1.5+.0017)*R[4],20)
  }
  if(rib(k+10)<R[6]){
   const start=.27+.40*rn(k+12),size=.075+.12*rib(k+13);
   sweep(t=>{const p=shape(start+size*t);return [p[0]+side*.054,p[1]+.044+.02*Math.sin(t*Math.PI),p[2],p[3]]},
    t=>.0017+.008*Math.sin(Math.PI*t),10)
  }
 }
 return {polygons,ink:clamp(.79+.0012*r+.15*(col(202)-.5),.66,1.06)*mix(.36,1,ease(r/24)),
  joint:{d,r,x:f.x,y:f.y,ends:[project(-half*.49,0,plateZ(-half*.49,0)),project(half*.49,0,plateZ(half*.49,0))]}};
}

function geometry(stroke,visit,start){
 const {settings:s,points}=stroke;if(!points.length)return;
 const hybrid=compileBlend(stroke.anatomy);
 if(hybrid?.only){const anatomy={...stroke.anatomy,...hybrid.only,second:null,percent:0};return geometry({...stroke,anatomy},visit,start)}
 const line=measure(points);
 const width=s.width,tip=s.taper/100,baseSeed=stroke.anatomy?.column??stroke.seed,phase=hybrid?hybrid.phase(21):random(baseSeed,0,21)*TAU;
 const twin=stroke.anatomy?.detail===2&&stroke.anatomy.tail==='twin'&&line.total>=28;
 const span=twin?Math.min(width*1.20,line.total*.35):0,atStart=twin&&!!stroke.tailAtStart;
 const limit=atStart?line.total:line.total-span;
 let d=start?.d??(atStart?span:0),i=start?.i||0,previous=start?.previous;
 if(atStart&&!start){const settled=line.total>=width*1.20/.35;
  dualTail(stroke,line,span,true,part=>visit(part,settled,settled?{d:span,i:0,previous:null}:null),hybrid)}
 while(d<=limit+.0001){
  // Spacing is determined by local arc length and contact pressure. The tail
  // can grow without moving any joints that have already been laid down.
  const f=strokeFrame(line,d,width),body=width*.5*(.88+.12*Math.sin(d/(width*1.2)+phase))*(.36+.64*clamp(f.pressure,.04,1));
  const lead=1-tip*(1-ease(d/(width*.78))),tail=1-tip*(1-ease((line.total-d)/(width*.78)));
  const base=Math.max(2.1,body*lead),radius=Math.max(1.1,base*tail)*(twin?mix(.20,1,ease((atStart?d-span:limit-d)/(width*.33))):1);
  const anatomy=stroke.anatomy;
  const traits=hybrid?.joint(i);
  const spacing=traits?traits.C[7]*(.31+.11*hybrid.drift('column',i/4,81,traits.w)+.05*(traits.col(0)-.5)):anatomy?columnFamilies[anatomy.columnFamily][7]*(.31+.11*coherent(baseSeed,i/4,81)+.05*(random(baseSeed,i,0)-.5)):(.32+.07*random(baseSeed,i,0));
  const step=Math.max(anatomy?3.6:2.3,base*spacing*s.spacing/100);
  const part=(anatomy?developedBone:bone)(stroke,f,d,i,radius,step*tail,hybrid,traits);
  if(previous){
   if(anatomy){const side=(traits?hybrid.drift('column',i/4,90,traits.w):coherent(baseSeed,i/4,90))>.5?1:0;
    if((traits?traits.col(91):random(baseSeed,i,91))>.31)part.polygons.unshift(connectJoints(line,previous,part.joint,side));
    if((traits?traits.col(92):random(baseSeed,i,92))>.80)part.polygons.unshift(connectJoints(line,previous,part.joint,1-side))
   }else part.polygons.unshift(connectJoints(line,previous,part.joint,0),connectJoints(line,previous,part.joint,1))
  }
  previous=part.joint;
  // Include the root itself so there is no gap between the final joint and fork.
  const previousD=d;d+=step;if(twin&&!atStart&&previousD<limit-.001&&d>limit)d=limit;i++;
  const safe=twin?(atStart?line.total>=width*1.20/.35&&line.total-d>width*1.02:limit-d>width*1.02):line.total-d>width*1.02;
  visit(part,safe,{d,i,previous});
 }
 if(twin&&!atStart)dualTail(stroke,line,span,false,visit,hybrid);
}


/* ---------------- Typegen side: Ribwork's painting as ink ---------------- */

// Ribwork's look is set at its own scale: a body 151 px wide. A Typegen stroke is scaled to that, built, scaled back.
const RW_WIDTH = 151;
const RW_REFERENCE = { columnFamily: 0, ribFamily: 8 };      // Ribwork's reference pair: Knuckled spine, Return barb ribs
const COLUMN_NAMES = columnFamilies.map(f => f[0]), RIB_NAMES = ribFamilies.map(f => f[0]);
const hash32 = (seed, k) => { let h = (Math.floor(Math.abs(+seed || 0) * 9973) ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; return (h ^ (h >>> 13)) >>> 0; };

// The joints of one stroke, in Ribwork's order (each one painted over the ones before it): [{ polygons, ink }].
// pts: [[x, y]], pr: pressure per point, w: body width (same units as pts).
function parts(pts, pr, w, opt) {
  const k = RW_WIDTH / Math.max(1e-9, w), points = pts.map((c, i) => [c[0] * k, c[1] * k, clamp(pr && Number.isFinite(pr[i]) ? pr[i] : 1, 0.04, 1)]);
  const anatomy = { column: hash32(opt.seed, 1), rib: hash32(opt.seed, 2), columnFamily: clamp(opt.cf | 0, 0, columnFamilies.length - 1), ribFamily: clamp(opt.rf | 0, 0, ribFamilies.length - 1), detail: 2, tail: opt.tail === 'plain' ? 'plain' : 'twin' };
  const stroke = { points, seed: anatomy.column, anatomy, tailAtStart: false,
    settings: { width: RW_WIDTH, spacing: clamp(+opt.spacing || 100, 55, 170), curl: clamp(+opt.curl, 0, 100), twist: clamp(+opt.twist, 0, 100), taper: clamp(+opt.taper, 0, 95) } };
  const out = [];
  geometry(stroke, b => out.push(b));
  return { out, k };
}

// Ribwork strokes every joint's path (pen width ink * 2) and then fills it white (non-zero): the outer half of the pen
// stays, the inner half and every line inside the joint are covered, and a later joint covers what it lies on. Done on a
// signed field (+ ink): a joint sets every cell it touches to (pen - distance to its nearest edge) outside it and to
// -(distance) inside it, so the zero line runs exactly along its edges and the pen's outer side. The cover field (the
// whole silhouette) is the union of every joint's reach.
// box: only this window of it ([x0, y0, x1, y1]), its rim left empty so that what is traced in it closes (tiled)
function paint(list, cell, lineK, box) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, lwMax = 0;
  for (const b of list) { lwMax = Math.max(lwMax, b.ink * lineK, box && QUICK ? cell * 0.8 : 0); for (const P of b.polygons) for (const q of P) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } }
  if (!(x1 > x0) || !(y1 > y0)) return null;
  const pad = lwMax + 2 * cell;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  if (box) [x0, y0, x1, y1] = box;
  const W = Math.ceil((x1 - x0) / cell) + 1, H = Math.ceil((y1 - y0) / cell) + 1, N = W * H;
  const F = new Float32Array(N).fill(-lwMax), C = new Float32Array(N).fill(-lwMax);
  for (const b of list) {
    const lw = Math.max(b.ink * lineK, box && QUICK ? cell * 0.8 : 0), reach = lw + cell * 1.5;      // (a long stroke in hand, on coarse squares: its lines a little heavier, or they would be dots)
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const P of b.polygons) for (const q of P) { if (q[0] < bx0) bx0 = q[0]; if (q[0] > bx1) bx1 = q[0]; if (q[1] < by0) by0 = q[1]; if (q[1] > by1) by1 = q[1]; }
    const i0 = Math.max(0, Math.floor((bx0 - reach - x0) / cell)), i1 = Math.min(W - 1, Math.ceil((bx1 + reach - x0) / cell));
    const j0 = Math.max(0, Math.floor((by0 - reach - y0) / cell)), j1 = Math.min(H - 1, Math.ceil((by1 + reach - y0) / cell));
    const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
    if (bw <= 0 || bh <= 0) continue;
    const D = new Float64Array(bw * bh).fill(Infinity), Wn = new Uint8Array(bw * bh);      // (D: squared while it is gathered)
    // distance to the joint's edges, near them only
    for (const P of b.polygons) for (let e = 0, n = P.length; e < n; e++) {
      const a = P[e], c = P[(e + 1) % n], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy;
      const ia = Math.max(i0, Math.floor((Math.min(a[0], c[0]) - reach - x0) / cell)), ib = Math.min(i1, Math.ceil((Math.max(a[0], c[0]) + reach - x0) / cell));
      const ja = Math.max(j0, Math.floor((Math.min(a[1], c[1]) - reach - y0) / cell)), jb = Math.min(j1, Math.ceil((Math.max(a[1], c[1]) + reach - y0) / cell));
      const ax = a[0], ay = a[1];
      for (let j = ja; j <= jb; j++) {
        const py = y0 + j * cell, row = (j - j0) * bw - i0;
        for (let i = ia; i <= ib; i++) {
          const px = x0 + i * cell;
          let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = ax + t * dx - px, ey = ay + t * dy - py, d = ex * ex + ey * ey, q = row + i;
          if (d < D[q]) D[q] = d;
        }
      }
    }
    // non-zero winding, row by row (a hole wound the other way cancels: earlier joints show through it)
    const rows = crossings(b.polygons, j0, j1, y0, cell);
    for (let j = j0; j <= j1; j++) {
      const xs = rows[j - j0];
      if (!xs) continue;
      xs.sort((u, v) => u[0] - v[0]);
      let wn = 0, s = 0;
      for (let m = 0; m < xs.length; m++) {
        const prev = wn; wn += xs[m][1];
        if (prev === 0 && wn !== 0) s = xs[m][0];
        else if (prev !== 0 && wn === 0) {
          const ia = Math.max(i0, Math.ceil((s - x0) / cell)), ib = Math.min(i1, Math.floor((xs[m][0] - x0) / cell));
          for (let i = ia; i <= ib; i++) Wn[(j - j0) * bw + i - i0] = 1;
        }
      }
    }
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const q = j * bw + i, inside = Wn[q] === 1;
      if (!inside && D[q] === Infinity) continue;
      const g = (j0 + j) * W + i0 + i, d = Math.fround(Math.sqrt(D[q]));
      if (inside) { F[g] = -Math.min(d, lwMax); C[g] = Math.max(C[g], lw + Math.min(d, lwMax)); }
      else if (d < lw + cell) { const v = lw - d; if (v > -cell) F[g] = v; if (v > C[g]) C[g] = v; }
    }
  }
  return { F, C, W, H, x0, y0, cell };
}
const emptyRim = (f, W, H) => { for (let i = 0; i < W; i++) { f[i] = Math.min(f[i], -1e-3); f[(H - 1) * W + i] = Math.min(f[(H - 1) * W + i], -1e-3); } for (let j = 0; j < H; j++) { f[j * W] = Math.min(f[j * W], -1e-3); f[j * W + W - 1] = Math.min(f[j * W + W - 1], -1e-3); } };
// A long stroke: one field over all of it would be so coarse that the pen's lines fall between its squares (a stroke a few
// hundred widths long came out thinner and thinner, then not at all). It is painted in square windows along the stroke
// instead, each fine enough, those with nothing in them left out; they overlap by a few squares, so their ink joins.
const TILE = 360, TILE_LAP = 4;
function tiled(list, cell, lineK, each) {
  const span = (TILE - TILE_LAP) * cell, at = new Map();
  for (const b of list) {
    const m = b.ink * lineK + 3 * cell;
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const P of b.polygons) for (const q of P) { if (q[0] < bx0) bx0 = q[0]; if (q[0] > bx1) bx1 = q[0]; if (q[1] < by0) by0 = q[1]; if (q[1] > by1) by1 = q[1]; }
    if (!(bx1 >= bx0)) continue;
    for (let j = Math.floor((by0 - m) / span) - 1; j <= Math.floor((by1 + m) / span); j++) for (let i = Math.floor((bx0 - m) / span) - 1; i <= Math.floor((bx1 + m) / span); i++) {
      if ((i + 1) * span + TILE_LAP * cell < bx0 - m || (j + 1) * span + TILE_LAP * cell < by0 - m) continue;
      const k = i + ',' + j; let t = at.get(k); if (!t) at.set(k, t = { i, j, list: [] }); t.list.push(b);
    }
  }
  for (const t of at.values()) { const g = paint(t.list, cell, lineK, [t.i * span, t.j * span, t.i * span + (TILE - 1) * cell, t.j * span + (TILE - 1) * cell]); if (g) each(g); }
}
// where each grid row j0..j1 crosses the edges of `polys`: row -> [[x, up 1 / down -1], ...] in the edges' order. (Edge by
// edge over the rows it spans; every row used to walk every edge of the joint, 10 million looks for a long stroke)
function crossings(polys, j0, j1, y0, cell) {
  const rows = new Array(j1 - j0 + 1);
  for (const P of polys) for (let e = 0, n = P.length; e < n; e++) {
    const a = P[e], c = P[(e + 1) % n], ay = a[1], cy = c[1];
    if (ay === cy) continue;
    const from = Math.max(j0, Math.floor((Math.min(ay, cy) - y0) / cell) - 1), to = Math.min(j1, Math.ceil((Math.max(ay, cy) - y0) / cell) + 1);
    for (let j = from; j <= to; j++) {
      const py = y0 + j * cell;
      if ((ay <= py) === (cy <= py)) continue;
      (rows[j - j0] || (rows[j - j0] = [])).push([a[0] + (py - ay) * (c[0] - a[0]) / (cy - ay), cy > ay ? 1 : -1]);
    }
  }
  return rows;
}
// how many distances paint measures at this cell: every edge, over the squares its pen reaches (QUICK_COST: ~10 ms of them)
const QUICK_COST = 1.4e6;
function paintCost(list, cell, lineK) {
  let n = 0;
  for (const b of list) {
    const r = 2 * (b.ink * lineK / cell + 1.5) + 1;
    for (const P of b.polygons) for (let e = 0, m = P.length; e < m; e++) { const a = P[e], c = P[(e + 1) % m]; n += (Math.abs(a[0] - c[0]) / cell + r) * (Math.abs(a[1] - c[1]) / cell + r); }
  }
  return n;
}
// A later stroke lies over this one (Ribwork paints strokes in order, white inside): every line of this stroke under that
// stroke's silhouette is erased, the cut running along the silhouette's edge. polys in the field's units.
function erase(g, polys) {
  const { F, W, H, x0, y0, cell } = g, reach = 2 * cell;
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const P of polys) for (const q of P) { if (q[0] < bx0) bx0 = q[0]; if (q[0] > bx1) bx1 = q[0]; if (q[1] < by0) by0 = q[1]; if (q[1] > by1) by1 = q[1]; }
  const i0 = Math.max(0, Math.floor((bx0 - reach - x0) / cell)), i1 = Math.min(W - 1, Math.ceil((bx1 + reach - x0) / cell));
  const j0 = Math.max(0, Math.floor((by0 - reach - y0) / cell)), j1 = Math.min(H - 1, Math.ceil((by1 + reach - y0) / cell));
  const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
  if (bw <= 0 || bh <= 0) return;
  const D = new Float32Array(bw * bh).fill(reach);
  for (const P of polys) for (let e = 0, n = P.length; e < n; e++) {
    const a = P[e], c = P[(e + 1) % n], dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy;
    const ia = Math.max(i0, Math.floor((Math.min(a[0], c[0]) - reach - x0) / cell)), ib = Math.min(i1, Math.ceil((Math.max(a[0], c[0]) + reach - x0) / cell));
    const ja = Math.max(j0, Math.floor((Math.min(a[1], c[1]) - reach - y0) / cell)), jb = Math.min(j1, Math.ceil((Math.max(a[1], c[1]) + reach - y0) / cell));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const px = x0 + i * cell, py = y0 + j * cell, t = l2 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0, d = Math.hypot(a[0] + t * dx - px, a[1] + t * dy - py), q = (j - j0) * bw + i - i0;
      if (d < D[q]) D[q] = d;
    }
  }
  const rows = crossings(polys, j0, j1, y0, cell);
  for (let j = j0; j <= j1; j++) {
    const xs = rows[j - j0];
    if (!xs) continue;
    xs.sort((u, v) => u[0] - v[0]);
    let wn = 0, s = 0;
    for (const [x, dw] of xs) {
      const prev = wn; wn += dw;
      if (prev === 0 && wn !== 0) s = x;
      else if (prev !== 0 && wn === 0) {
        const ia = Math.max(i0, Math.ceil((s - x0) / cell)), ib = Math.min(i1, Math.floor((x - x0) / cell));
        for (let i = ia; i <= ib; i++) { const g2 = j * W + i, v = -D[(j - j0) * bw + i - i0]; if (v < F[g2]) F[g2] = v; }
      }
    }
  }
}

// Marching squares: the zero line of a field as closed loops, ink (+) on the right of the way round, so on a page
// with y down an ink loop has positive area and a hole negative (Typegen's clockwise = ink).
const MS = {      // case (tl 8, tr 4, br 2, bl 1) -> [from edge, to edge] pairs; edges: 0 top, 1 right, 2 bottom, 3 left
  1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[1, 0]], 6: [[2, 0]], 7: [[3, 0]], 8: [[0, 3]], 9: [[0, 2]], 11: [[0, 1]], 12: [[1, 3]], 13: [[1, 2]], 14: [[2, 3]],
};
function trace(f, W, H, x0, y0, cell, tol) {
  const HN = W * H, next = new Int32Array(2 * HN).fill(-1), pos = new Float32Array(4 * HN);
  const eid = (i, j, e) => e === 0 ? j * W + i : e === 2 ? (j + 1) * W + i : e === 3 ? HN + j * W + i : HN + j * W + i + 1;
  const put = (id, i, j, e) => {
    if (pos[2 * id] || pos[2 * id + 1]) return;
    let ax, ay, bx, by, va, vb;
    if (e === 0 || e === 2) { const jj = e === 0 ? j : j + 1; ax = i; ay = jj; bx = i + 1; by = jj; va = f[jj * W + i]; vb = f[jj * W + i + 1]; }
    else { const ii = e === 3 ? i : i + 1; ax = ii; ay = j; bx = ii; by = j + 1; va = f[j * W + ii]; vb = f[(j + 1) * W + ii]; }
    const t = clamp(va / (va - vb), 0, 1);
    pos[2 * id] = x0 + (ax + (bx - ax) * t) * cell + 1e-7; pos[2 * id + 1] = y0 + (ay + (by - ay) * t) * cell;
  };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const tl = f[j * W + i] > 0, tr = f[j * W + i + 1] > 0, br = f[(j + 1) * W + i + 1] > 0, bl = f[(j + 1) * W + i] > 0;
    const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    let segs = MS[c];
    if (c === 5 || c === 10) {
      const mid = (f[j * W + i] + f[j * W + i + 1] + f[(j + 1) * W + i + 1] + f[(j + 1) * W + i]) > 0;
      segs = c === 10 ? (mid ? [[0, 1], [2, 3]] : [[0, 3], [2, 1]]) : (mid ? [[3, 0], [1, 2]] : [[1, 0], [3, 2]]);
    }
    for (const [a, b] of segs) { const A = eid(i, j, a), B = eid(i, j, b); put(A, i, j, a); put(B, i, j, b); next[A] = B; }
  }
  const loops = [];
  for (let s = 0; s < 2 * HN; s++) {
    if (next[s] < 0) continue;
    const L = [];
    let c = s;
    while (c >= 0 && next[c] >= 0) { L.push([pos[2 * c], pos[2 * c + 1]]); const n = next[c]; next[c] = -1; c = n; }
    if (L.length >= 3) loops.push(simplify(L, tol));
  }
  return loops.filter(L => L.length >= 3);
}
// fewer points on a closed loop (Ramer-Douglas-Peucker from its first point and its farthest point)
function simplify(L, tol) {
  if (L.length < 8) return L;
  let far = 0, fd = -1;
  for (let i = 1; i < L.length; i++) { const d = (L[i][0] - L[0][0]) ** 2 + (L[i][1] - L[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(L.length); keep[0] = keep[far] = 1;
  const st = [[0, far], [far, L.length]];
  while (st.length) {
    const [a, b] = st.pop(), A = L[a], B = L[b % L.length], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1e-12;
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dx * (L[i][1] - A[1]) - dy * (L[i][0] - A[0])) / l; if (d > md) { md = d; m = i; } }
    if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
  }
  return L.filter((_, i) => keep[i]);
}
const loopArea = L => { let s = 0; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const toContour = L => L.map((c, i) => [i ? 'L' : 'M', c[0], c[1]]);

// One stroke as Typegen ink: { pen: [contours], cover: [contours] } in the stroke's own units.
const inkCache = new Map(), quickField = new Map();
const ptsHash = (pts, pr) => { let h = 0; pts.forEach((q, i) => { h = (h * 31 + Math.round(q[0] * 8192) * 7 + Math.round(q[1] * 8192) + Math.round(((pr && pr[i]) || 1) * 64)) | 0; }); return h + ':' + pts.length; };
let MAX_CELLS = 2.2e6, QUICK = false, quickLeft = false;      // QUICK: while the pen is down (drawGlyph's input.quick), a coarser grid; sharp on release
function strokeInk(pts, pr, w, opt, under) {
  let key = [w.toFixed(6), opt.seed, opt.cf, opt.rf, opt.tail, opt.spacing, opt.curl, opt.twist, opt.taper, opt.line, pts.length].join(':');
  key += ':' + ptsHash(pts, pr);
  const baseKey = key;
  const ups = (under || []).map(u => strokeInk(u.pts, u.pr, u.w, u.opt)).filter(u => u.cover.length);
  if (ups.length) key += ':u' + ups.map(u => u.key).join(',');
  const hit = inkCache.get(key) || (QUICK && inkCache.get(key + ':q'));
  if (hit) { const k = inkCache.has(key) ? key : key + ':q'; inkCache.delete(k); inkCache.set(k, hit); return hit; }      // (newest last)
  if (QUICK) key += ':q';
  else if (quickField.size || quickLeft) { quickField.clear(); quickLeft = false; for (const q of [...inkCache.keys()]) if (q.endsWith(':q')) inkCache.delete(q); }      // (the pen is up: the coarse ones go)
  if (QUICK) quickLeft = true;
  // while the pen is down: a stroke under the one in hand is painted once, and only cut and traced again at each move
  const bare = QUICK && ups.length ? baseKey : '', had = bare && quickField.get(bare);
  const { out, k } = had || parts(pts, pr, w, opt);
  let res = { pen: [], cover: [], key };
  if (out.length) {
    const lineK = clamp(+opt.line || 1, 0.3, 3);      // Ribwork's pen is ink * 2 wide on the edge; its fill covers the inner half
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of out) for (const P of b.polygons) for (const q of P) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
    // a cell about a third of Ribwork's usual visible line, coarser only when the stroke is very long
    let cell = Math.max(QUICK ? 0.45 : 0.3, Math.sqrt(((x1 - x0) + 20) * ((y1 - y0) + 20) / (QUICK ? Math.min(MAX_CELLS, 3e5) : MAX_CELLS)));
    if (QUICK) { if (had) cell = had.cell; else { const c0 = cell; while (cell < c0 * 2.2 && paintCost(out, cell, lineK) > QUICK_COST) cell *= 1.15; } }
    // (cells: about what the windows of a long stroke hold together, a band two and a half body widths broad)
    const coarse = QUICK ? 4 : 1, long = cell > coarse && !had ? (cells => Math.max(coarse * 0.8, Math.sqrt(cells / (QUICK ? 5e5 : 2.5e7))))(out.reduce((n, b, i) => { const c = b.polygons[0][0], a = i ? out[i - 1].polygons[0][0] : c; return n + Math.hypot(c[0] - a[0], c[1] - a[1]); }, 100) * 2.5 * RW_WIDTH) : 0;
    if (long && long < cell * 0.8) {
      const back = L => toContour(L.map(c => [c[0] / k, c[1] / k])), pen = [], cover = [], us = ups.map(u => u.cover.map(c => c.map(q => [q[1] * k, q[2] * k])));
      tiled(out, long, lineK, g => {
        for (const u of us) erase(g, u);
        emptyRim(g.F, g.W, g.H); emptyRim(g.C, g.W, g.H);
        for (const L of trace(g.F, g.W, g.H, g.x0, g.y0, long, long * 0.12)) if (Math.abs(loopArea(L)) > long * long * 0.6) pen.push(back(L));
        for (const L of trace(g.C, g.W, g.H, g.x0, g.y0, long, long * 0.2)) if (loopArea(L) > long * long * 4) cover.push(back(L));
      });
      res = { pen, cover, cell: long / k, key };
      while (inkCache.size >= 120) inkCache.delete(inkCache.keys().next().value);
      inkCache.set(key, res);
      return res;
    }
    const kept = had && had.cell === cell ? had : null, g0 = kept ? kept.g : paint(out, cell, lineK);
    if (bare) {
      quickField.delete(bare); quickField.set(bare, kept || { out, k, cell, g: g0, cover: null });
      while (quickField.size > 24) quickField.delete(quickField.keys().next().value);
    }
    const g = bare && g0 ? { ...g0, F: g0.F.slice() } : g0;
    if (g) {
      for (const u of ups) erase(g, u.cover.map(c => c.map(q => [q[1] * k, q[2] * k])));
      const back = L => toContour(L.map(c => [c[0] / k, c[1] / k]));
      const pen = trace(g.F, g.W, g.H, g.x0, g.y0, cell, cell * 0.12).filter(L => Math.abs(loopArea(L)) > cell * cell * 0.6).map(back);
      const coverOf = () => (kept && kept.cover) || trace(g.C, g.W, g.H, g.x0, g.y0, cell, cell * 0.2).filter(L => loopArea(L) > cell * cell * 4).map(back);      // (nothing is cut out of it)
      if (bare) quickField.get(bare).cover = coverOf();
      // (while the pen is down the silhouette is traced only if another stroke asks for it)
      let cover = bare ? quickField.get(bare).cover : QUICK ? null : coverOf();
      res = { pen, get cover() { return cover || (cover = coverOf()); }, cell: cell / k, key };
    }
  }
  while (inkCache.size >= 120) inkCache.delete(inkCache.keys().next().value);      // (the oldest goes: clearing it all made every finished stroke again every dozen moves)
  inkCache.set(key, res);
  return res;
}

/* ---------------- the brush node and the Ribcage routing ---------------- */

const nnum = (def, min, max, step) => ({ def, min, max, step }), nopt = (def, options) => ({ def, options });
const NODE_DEFS = {
  ribwork: {
    name: 'Ribwork', in: 'path', out: 'shape',
    hint: 'A spine of 3D bones along the line (Ribwork): every joint a holed plate with ribs that turn in perspective, spaced by distance along the line, a twin tail at the end; each joint drawn white with a pen outline over the one before. The ink is the pen line itself: plug it straight into Output',
    //   size: body width, in stroke widths     spacing / curl / twist / taper: Ribwork's sliders (% as there)
    //   cf / rf: spine family and rib family (Ribwork's columnFamilies / ribFamilies)     tail: 'twin' or 'plain'
    //   line: pen width (1 = Ribwork's)
    params: { size: nnum(1, 0.2, 4, 0.05), spacing: nnum(100, 55, 170, 1), curl: nnum(68, 0, 100, 1), twist: nnum(62, 0, 100, 1), taper: nnum(53, 0, 95, 1),
      cf: nnum(RW_REFERENCE.columnFamily, 0, columnFamilies.length - 1, 1), rf: nnum(RW_REFERENCE.ribFamily, 0, ribFamilies.length - 1, 1), tail: nopt('twin', ['twin', 'plain']), line: nnum(1, 0.3, 3, 0.05) },
    fn: (paths, p, w, seed) => {
      const contours = [];
      paths.forEach((q, i) => {
        if (!q || !q.pts || q.pts.length < 2) return;
        const under = (UNDER && UNDER.get(ptsHash(q.pts, q.pr))) || null;
        const r = strokeInk(q.pts, q.pr, Math.max(1e-4, w * p.size), { ...p, seed: (seed || 1) + i * 17 }, under);
        for (const c of r.pen) contours.push(c);      // (one by one: a long stroke has more than a call can take)
      });
      return { contours, blobs: [] };
    },
  },
};
const NODE_MENU = [['Draw the line', ['ribwork']]];

// st.sty of a Ribcage stroke -> { cf, rf } when it draws as Ribwork, null for Bands. No style: the brush's own.
function styOf(sty, brushStyle) {
  const parts = typeof sty === 'string' ? sty.split('|') : [], s = parts[0] || brushStyle || 'claws';
  if (s === 'bands') return null;
  const m = /^(\d+)\.(\d+)$/.exec(parts[2] || '');
  return { cf: m ? clamp(+m[1], 0, columnFamilies.length - 1) : RW_REFERENCE.columnFamily, rf: m ? clamp(+m[2], 0, ribFamilies.length - 1) : RW_REFERENCE.ribFamily };
}
const styFor = (cf, rf, meet) => 'ribwork|' + (meet || '') + '|' + (cf | 0) + '.' + (rf | 0);

// drawGlyph's input with every Ribwork Ribcage stroke moved onto a brush of its own: stroke -> Ribwork -> Output (the
// ink is the pen line; Outline would rasterize it on the letter's coarse grid and fatten it). Ribwork paints strokes in
// order, so for each one the later Ribwork strokes near it are noted (UNDER, keyed by its points as the engine hands them
// to the node) and erased from it as it is built.
let UNDER = null;
const optOf = (size, cf, rf) => { const o = {}; for (const k in NODE_DEFS.ribwork.params) o[k] = NODE_DEFS.ribwork.params[k].def; return Object.assign(o, { size, cf, rf }); };
function route(e, input) {
  const strokes = input && input.strokes, brushes = input && input.brushes;
  if (!Array.isArray(strokes) || !Array.isArray(brushes)) return input;
  let made = null, out = null;
  const rw = [];
  for (let i = 0; i < strokes.length; i++) {
    const st = strokes[i];
    if (!st || typeof st.brush !== 'string' || !Array.isArray(st.pts) || st.pts.length < 4) continue;
    const b = brushes.find(x => x && x.id === st.brush), rn = b && Array.isArray(b.nodes) && b.nodes.find(n => n && n.type === 'ribs');
    if (!rn) continue;
    const fam = styOf(st.sty, rn.params && rn.params.style);
    if (!fam) continue;
    const size = Number.isFinite(rn.params && rn.params.size) ? rn.params.size : 1, id = b.id + '~rw' + fam.cf + '.' + fam.rf;
    made = made || new Map();
    if (!made.has(id)) {
      made.set(id, { ...b, id, nodes: [{ id: 's', type: 'stroke', x: 0, y: 0, params: {} }, { id: 'r', type: 'ribwork', x: 200, y: 0, params: { size, cf: fam.cf, rf: fam.rf } }, { id: 'o', type: 'output', x: 400, y: 0, params: {} }],
        links: [{ from: 's', to: 'r' }, { from: 'r', to: 'o' }] });
      try { if (e.processorOf && e.setProcessor) e.setProcessor(id, e.processorOf(b.id)); } catch (x) { /* drawn without its processor */ }
    }
    out = out || strokes.slice();
    out[i] = { ...st, brush: id };
    // as evalBrush hands it to the node: point pairs, pressure 0..4 (all 1 when it has none), the stroke's width and seed
    const pts = [];
    for (let k = 0; k + 1 < st.pts.length; k += 2) pts.push([st.pts[k], st.pts[k + 1]]);
    const pr = Array.isArray(st.pr) && st.pr.length === pts.length ? st.pr.map(v => clamp(+v || 0, 0, 4)) : pts.map(() => 1);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const bw = Math.max(1e-4, (+st.w || 1) * size), m = bw * 2.2;
    rw.push({ pts, pr, w: bw, box: [x0 - m, y0 - m, x1 + m, y1 + m], opt: { ...optOf(size, fam.cf, fam.rf), seed: st.seed || 1 } });
  }
  UNDER = new Map();
  for (let j = 0; j < rw.length; j++) {
    const A = rw[j], over = rw.slice(j + 1).filter(B => B.box[0] < A.box[2] && B.box[2] > A.box[0] && B.box[1] < A.box[3] && B.box[3] > A.box[1]);
    if (over.length) UNDER.set(ptsHash(A.pts, A.pr), over.map(B => ({ pts: B.pts, pr: B.pr, w: B.w, opt: B.opt })));
  }
  return out ? { ...input, strokes: out, brushes: brushes.concat([...made.values()]) } : input;
}

// Plug into an engine (a TGBrush instance): the node (only if it lacks one) and the Ribcage routing. Safe to call twice.
function install(e) {
  if (!e || !e.NODE_DEFS || e.__ribwork) return e;
  for (const k in NODE_DEFS) if (!Object.prototype.hasOwnProperty.call(e.NODE_DEFS, k)) e.NODE_DEFS[k] = NODE_DEFS[k];
  if (Array.isArray(e.NODE_MENU)) for (const [g, types] of NODE_MENU) {
    let row = e.NODE_MENU.find(x => x[0] === g);
    if (!row) e.NODE_MENU.push(row = [g, []]);
    for (const ty of types) if (!row[1].includes(ty) && e.NODE_DEFS[ty] === NODE_DEFS[ty]) row[1].push(ty);
  }
  if (typeof e.drawGlyph === 'function' && !e.drawGlyph.__ribwork) {
    const orig = e.drawGlyph, routed = function (input) { QUICK = !!(input && input.quick); try { return orig.call(this, route(e, input)); } finally { QUICK = false; } };
    routed.__ribwork = true;
    try { e.drawGlyph = routed; } catch (x) { /* a frozen engine object: Ribcage keeps its old look there */ }
  }
  try { Object.defineProperty(e, '__ribwork', { value: true }); } catch (x) { /* frozen */ }
  return e;
}

return { NODE_DEFS, NODE_MENU, install, route, styOf, styFor, strokeInk, parts, trace, COLUMN_NAMES, RIB_NAMES, RW_REFERENCE, columnFamilies, ribFamilies, pairBook,
  setMaxCells: n => { MAX_CELLS = n; inkCache.clear(); quickField.clear(); } };
}
if (typeof window !== 'undefined') window.TGRibwork = TGRibworkFactory();
else if (typeof self !== 'undefined' && typeof importScripts === 'function') self.TGRibwork = TGRibworkFactory();
if (typeof module !== 'undefined') module.exports = { TGRibworkFactory };
