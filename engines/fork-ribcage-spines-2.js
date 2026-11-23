window.TGEngines = window.TGEngines || {};
/* Fork for lock key ribcage|spines. Edit freely (this file is watched: the open app reloads on save). Keep the layout:
   `engine:` and the helpers marker line below are how --diff finds the two sources. */
window.TGEngines['fork-ribcage-spines-2'] = {
  id: 'fork-ribcage-spines-2',
  engine: function (h) {
'use strict';
const { clamp, circleContour, roundStroke, polyArea, smoothLoop } = h;
// Seed data: a frozen engine (locks.js) gets its own copy in h.data; the live engine reads window, as always.
const DATA = h.data || (typeof window !== 'undefined' ? window : {});

/* ----- Ribwork procedural (prototype): the ribcage built joint by joint along the stroke ----- */
// Ribwork.html's freehand generator (Typegen's changes are marked) (see Reference-to-Freehand-Brush.txt): joints laid by distance
// along the stroke, each a scalloped plate with windows, two ribs grown from its shoulder sockets with hooks, chips and
// splinters, ligaments to the previous joint, and one forked, toothed tail. Its numbers are relative to the joint
// radius; its few fixed sizes are in the loop reference's own pixels, which is the scale it is run at here.
const ribProc = (() => {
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
// Typegen additions. Column: width, window size, crest height, crest count, shoulders, rim lobing, pitch.
columnFamilies.push(
 ['Sponge',1.30,.80,.70,1,1.15,1.10,1.00],['Lobed knuckle',1.20,.90,.95,2,1.30,1.45,1.02],
 ['Hourglass',1.10,.95,.80,1,1.05,.90,1.04],['Crown spikes',.95,.80,1.55,4,.95,1.20,1.08],
 ['Shield ring',1.28,1.25,.70,1,1.00,.75,1.10],['Tri-window',1.32,1.00,.85,1,1.12,.95,1.06],
 ['Fused pair',1.48,.95,.72,2,1.25,.88,1.12],['Thorn keel',1.00,.86,1.20,2,.92,1.10,1.00]
);
// Rib: reach, angular sweep, axial rake, blade width, side branch, detached splinter.
ribFamilies.push(
 ['Reference claw',1.30,1.05,.95,.90,.10,.15],['Bristle',.62,.80,.70,.45,.03,.10],
 ['Scythe',1.45,1.22,1.30,1.15,.05,.12],['Serrated',1.10,1.08,1.02,.85,.08,.10],
 ['Twin hook',1.05,1.25,1.00,.80,.06,.12],['Broken comb',.85,.95,.88,.60,.10,.80],
 ['Webbed',1.05,1.02,.98,.78,.85,.05],['Knotted',1.12,1.10,1.04,.82,.12,.14]
);
pairBook.push(
 ['Sponge · reference claw',20,16,40961,77213],['Lobed knuckle · serrated',21,19,18839,52361],
 ['Hourglass · scythe',22,18,63017,29437],['Crown spikes · bristle',23,17,35159,84011],
 ['Shield ring · twin hook',24,20,71633,13859],['Tri-window · knotted',25,23,26893,60527],
 ['Fused pair · webbed',26,22,88741,47123],['Thorn keel · broken comb',27,21,52807,31963],
 ['Knuckled · reference claw',0,16,55248,39056],['Sponge · split quill',20,8,61471,39056],
 ['Wide windows · serrated',1,19,95471,72931],['Tri-window · twin hook',25,20,41203,58889],
 ['Hourglass · knotted',22,23,30137,65231],['Shield ring · scythe',24,18,77351,21599],
 ['Lobed knuckle · reference claw',21,16,13597,90821],['Crown spikes · serrated',23,19,84467,36097]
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
 const roll=PR_TUNE.roll*prSideAt(d)+.18+tw*(1.04*Math.sin(d/(s.width*1.32)+phase)+.36*Math.sin(d/(s.width*.63)+(hybrid?hybrid.phase(39,.5):.5*phase)))+.19*f.bend;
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
 const half=.445*PR_TUNE.plate*C[1]*(.85+.30*cn(11)),h=Math.min(.26,(.18+.06*cn(9))*Math.sqrt(pitch/(.33*r)));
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
  if(v.columnFamily===22)y-=.50*Math.exp(-(((t-.50)/.11)**2));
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
 if(v.columnFamily===20){
  // a sponge of small pores on a jittered 4 x 2 grid (never touching each other)
  for(let q=0;q<8;q++){const gx=[-.45,-.15,.15,.45][q&3],gy=q<4?-.22:.22;
   aperture((gx+.05*(col(160+q)-.5))*half,(gy+.06*(col(170+q)-.5))*h,half*(.06+.045*col(180+q)),h*(.10+.06*col(190+q)),160+q)}
 }else if(v.columnFamily===22){
  for(const side of [-1,1])aperture(side*.30*half,-.06*h,.17*half*opening,.42*h,side+200)
 }else if(v.columnFamily===24){
  aperture(0,0,half*.55,h*.66,210)
 }else if(v.columnFamily===25){
  for(const [x,y,rx,ry,k] of [[-.30,-.18,.17,.30,220],[.30,-.18,.17,.30,221],[0,.32,.12,.22,222]])aperture(x*half,y*h,rx*half*opening,ry*h,k)
 }else if(v.columnFamily===26){
  for(const side of [-1,1])aperture(side*.40*half,-.05*h,.22*half,.50*h,side+230);
  aperture(0,.20*h,.05*half,.20*h,233)
 }else if(v.columnFamily===16){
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
 if(v.columnFamily===27){
  for(const side of [-1,1])for(const q of [0,1])sweep(t=>[side*half*(.12+.20*q+.18*t),h*(.55+1.0*t)-(.35+.20*q)*t*t,plateZ(side*half*.22,h)+.10*t],t=>.026*(1-t)+.002,12)
 }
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
  const thickness=t=>(v.ribFamily===12?1-.62*Math.exp(-(((t-.27)/.038)**2)):1)*(v.ribFamily===23?1+.9*Math.exp(-(((t-.34)/.035)**2))+.7*Math.exp(-(((t-.58)/.03)**2)):1)*(.0018+.006*(1-t)+rootMass*(1-t)**4+.024*Math.exp(-(((t-.17)/.066)**2)))*R[4];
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
  if(v.ribFamily===19){
   for(let q=0;q<4;q++){const s0=shape(.38+.12*q+.03*(rib(k+40+q)-.5));
    sweep(t=>[s0[0]+side*(.035+.01*q)*t,s0[1]+.045*t-.01*Math.sin(Math.PI*t),s0[2]-.02*t,s0[3]],t=>.010*(1-t)+.0008,6)}
  }
  if(v.ribFamily===20){const s0=shape(.93);
   sweep(t=>[s0[0]-side*.07*t,s0[1]+.06*t+.02*Math.sin(Math.PI*t),s0[2]-.03*t,s0[3]],t=>.011*(1-t)+.0008,8)}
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

function demo(anatomy=referencePair){
 const tracks=[
  [[161,326,.89],[167,278,.89],[185,197,.86],[223,127,.97],[270,66,.93],[336,47,.91],[399,78,.79],[443,146,.75],[467,213,.46],[500,256,.18]],
  [[259,678,.55],[240,630,.92],[238,548,.96],[262,472,.99],[303,404,.95],[362,340,1],[420,302,.96],[468,270,.74],[514,250,.27]],
  [[278,660,.64],[299,713,.81],[347,754,.96],[408,776,1],[473,776,.99],[530,743,.97],[576,677,.85],[616,603,.66],[621,538,.52],[605,465,.48],[579,386,.47],[561,308,.45],[549,246,.38],[573,183,.27],[620,133,.16],[686,104,.08]],
  [[545,248,.38],[553,217,.63],[569,178,.58],[588,143,.42],[613,110,.27],[638,85,.07]]
 ];
 const strokes=tracks.slice(0,anatomy.detail===2?3:4).map((path,j)=>{
  const points=[];
  for(let i=0;i<path.length-1;i++){const a=path[Math.max(0,i-1)],b=path[i],c=path[i+1],d=path[Math.min(path.length-1,i+2)];
   for(let k=0;k<20;k++){const t=k/20;points.push(b.map((v,n)=>.5*(2*v+(-a[n]+c[n])*t+(2*a[n]-5*v+4*c[n]-d[n])*t*t+(-a[n]+3*v-3*c[n]+d[n])*t*t*t)))}
  }points.push(path.at(-1));if(j>0)points.reverse();return {points,seed:anatomy.column,anatomy:{...anatomy,tail:j<2?'plain':anatomy.tail},tailAtStart:j===2,settings:{...defaults,width:[248,290,231,61][j],spacing:[98,94,98,111][j],curl:78,twist:[67,75,62,20][j],taper:[12,33,36,72][j]}}
 })
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const stroke of strokes)geometry(stroke,b=>{for(const poly of b.polygons)for(const [x,y] of poly){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)}});
 const k=Math.min(1,718/(x1-x0),951/(y1-y0)),dx=Math.max(8-k*x0,Math.min(0,728-k*x1)),dy=9-k*y0;
 return strokes.map(s=>({...s,settings:{...s.settings,width:s.settings.width*k},points:s.points.map(([x,y,p])=>[k*x+dx,k*y+dy,p])}));
}


// ---- Typegen side: the stroke in, the visible pen line out ----
// Units: the generator works in the loop reference's own pixels (a body PR_UNIT px wide), where its fixed sizes (line
// weight, smallest window, smallest chip) were set; the stroke is scaled into them and the result back out.
const PR_UNIT = 137;
// fitted to the loop reference (rib-ref-loop.webp): width 1.7 body units is the width Ribwork's own reference demo is
// drawn at; roll leans the joints so the ribs fan out on the stroke's outside; ink gives the reference's ink cover
// (10.0% of the picture on the loop test stroke against the reference's 8.9%)
const PR_TUNE = { width: 1.7, ink: 1.25, cell: 0.6, maxPx: 5e6, twist: 60, roll: -0.3, spacing: 0.9, curl: 78, plate: 1.35, pair: -1 };
const PR_TIME = {};
let prCanvas = null;
function prSeed(seed, ch) { return Math.floor(random(Math.round(seed * 7919) | 0, 17, ch) * 4294967296) >>> 0; }

/* ----- anatomy deck: which column and rib families a letter is built from ----- */
// Every saved pair (Ribwork's pairBook, and the pairs added here) is a card; the strokes of one letter share a card
// (their own seeds still differ), and the letters of a font are dealt round the deck so each pair comes up in turn.
// The reference pair is in the deck twice, so the reference look stays the most common one.
// What a letter was dealt is noted under rib.pairs / rib.columns / rib.ribfams (the Seed library's dots).
const PR_DECK = pairBook.map((r, i) => ({ id: r[0], i, wt: 1 })).concat([{ id: pairBook[0][0] + ' (again)', i: 0, wt: 1 }]);
function prPair(seed) {
  if (PR_TUNE.pair >= 0 && pairBook[PR_TUNE.pair]) return pairBook[PR_TUNE.pair];      // (a test sheet's or a sample's choice)
  const at = typeof CUR !== 'undefined' && CUR && Number.isFinite(+CUR.deal) ? Math.floor(Math.abs(+CUR.deal) / 1000) * 1000 : null;
  const k = typeof dealSeed === 'function' && at !== null ? dealSeed(PR_DECK, 'rib.deck', 0, null, at) : Math.floor(random(Math.round(seed * 7919) | 0, 23, 5) * PR_DECK.length);
  const i = PR_DECK[Math.max(0, k)].i, r = pairBook[i];
  if (typeof noteDealt === 'function') { noteDealt('rib.pairs', i); noteDealt('rib.columns', r[1]); noteDealt('rib.ribfams', r[2]); }
  return r;
}
// A card for the Seed library: one pair, or one family (with the reference pair's other half), drawn on a short
// gentle stroke at the reference's own scale (y down). Returns { main, box } or null.
const prSamples = new Map();
function prSample(kind, i) {
  const key = kind + ':' + i;
  if (prSamples.has(key)) return prSamples.get(key);
  const ref = pairBook[0], row = kind === 'pair' ? pairBook[i] : kind === 'col' ? ['', i, ref[2], ref[3], ref[4]] : ['', ref[1], i, ref[3], ref[4]];
  let crop = null;
  if (row) {
    const save = PR_TUNE.pair, B = 137, pts = [];
    for (let q = 0; q <= 90; q++) { const t = q / 90; pts.push([t * (kind === 'pair' ? 380 : 260), -30 * Math.sin(t * 3.1)]); }
    const S = [0]; for (let q = 1; q < pts.length; q++) S.push(S[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]));
    const T = pts.map((q, j) => { const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    pairBook.push(row); PR_TUNE.pair = pairBook.length - 1;
    try {
      const out = procLay(pts, S, T, pts.map(() => 1), B, { tail: kind === 'pair' ? 1 : 0, spacing: 0.2, hook: 0.9 }, 5 + i);
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const c of out) for (const sg of c) { b[0] = Math.min(b[0], sg[1]); b[1] = Math.min(b[1], sg[2]); b[2] = Math.max(b[2], sg[1]); b[3] = Math.max(b[3], sg[2]); }
      if (out.length) crop = { main: out, box: b };
    } finally { pairBook.pop(); PR_TUNE.pair = save; }
  }
  prSamples.set(key, crop);
  return crop;
}

/* ----- tracing: the drawn raster back to pen-line outlines ----- */
// Marching squares on the coverage raster (the border is kept clear, so every loop closes inside it). Each loop is
// wound so the ink is on one side: outer loops come out one way round, holes the other, and the engine's nonzero fill
// gives back exactly the drawn line. Typed arrays throughout: an edge is a number (cell * 2 + 0 top / 1 left), its
// successor is kept in one reused array, and its point is worked out from the raster when the loop is walked.
const PR_JOIN = (() => {
  // per corner pattern (TL 1, TR 2, BR 4, BL 8; corners clockwise on screen, edge e from corner e to e+1): each edge
  // entering the ink joined to the next edge leaving it, clockwise
  const t = [];
  for (let c = 0; c < 16; c++) {
    const ins = [c & 1, c & 2, c & 4, c & 8].map(Boolean), pairs = [];
    for (let e = 0; e < 4; e++) {
      if (ins[e] || !ins[(e + 1) & 3]) continue;
      let f = (e + 1) & 3; while (!(ins[f] && !ins[(f + 1) & 3])) f = (f + 1) & 3;
      pairs.push(e, f);
    }
    t.push(pairs);
  }
  return t;
})();
let prNext = new Int32Array(0), prStarts = new Int32Array(0);
function prTrace(A, W, H, cell, ox, oy, k, thr = 128) {
  for (let i = 0; i < W; i++) { A[i] = 0; A[(H - 1) * W + i] = 0; }
  for (let j = 0; j < H; j++) { A[j * W] = 0; A[j * W + W - 1] = 0; }
  if (prNext.length < 2 * W * H) prNext = new Int32Array(2 * W * H);
  const next = prNext, T = thr, TI = thr - 0.5;
  let ns = 0;
  const eid = [0, 0, 0, 0];
  for (let j = 0; j < H - 1; j++) {
    let p = j * W;
    for (let i = 0; i < W - 1; i++, p++) {
      const c = (A[p] >= T ? 1 : 0) | (A[p + 1] >= T ? 2 : 0) | (A[p + W + 1] >= T ? 4 : 0) | (A[p + W] >= T ? 8 : 0);
      if (c === 0 || c === 15) continue;
      eid[0] = 2 * p; eid[1] = 2 * (p + 1) + 1; eid[2] = 2 * (p + W); eid[3] = 2 * p + 1;
      const pr = PR_JOIN[c];
      for (let q = 0; q < pr.length; q += 2) {
        const from = eid[pr[q]];
        next[from] = eid[pr[q + 1]];
        if (ns >= prStarts.length) { const g = new Int32Array(Math.max(4096, prStarts.length * 2)); g.set(prStarts); prStarts = g; }
        prStarts[ns++] = from;
      }
    }
  }
  const loops = [], eps = 0.6 * cell, xy = [];
  for (let s = 0; s < ns; s++) {
    const start = prStarts[s];
    if (next[start] < 0) continue;
    xy.length = 0;
    let e = start, g = 0;
    do {
      const p = e >> 1, i = p % W, j = (p - i) / W, va = A[p];
      if (e & 1) { const vb = A[p + W]; xy.push(ox + (i + 0.5) * cell, oy + (j + (TI - va) / (vb - va) + 0.5) * cell); }
      else { const vb = A[p + 1]; xy.push(ox + (i + (TI - va) / (vb - va) + 0.5) * cell, oy + (j + 0.5) * cell); }
      const n2 = next[e]; next[e] = -1; e = n2;
    } while (e >= 0 && e !== start && g++ < 4e6);
    if (xy.length < 6) continue;
    const sp = prSimplify(xy, eps);
    let ar = 0; const m = sp.length >> 1;
    for (let q = 0; q < m; q++) { const z = (q + 1) % m; ar += sp[2 * q] * sp[2 * z + 1] - sp[2 * z] * sp[2 * q + 1]; }
    if (m < 3 || Math.abs(ar) < 0.6 * cell * cell) continue;
    loops.push({ s: sp, ar });
  }
  // the engine's way round: the outermost loops with a positive turn
  let big = null; for (const l of loops) if (!big || Math.abs(l.ar) > Math.abs(big.ar)) big = l;
  const flip = big && big.ar < 0;
  return loops.map(({ s }) => {
    const m = s.length >> 1, c = [];
    for (let q = 0; q < m; q++) { const z = flip ? m - 1 - q : q; c.push([q ? 'L' : 'M', s[2 * z] * k, s[2 * z + 1] * k]); }
    return c;
  });
}
function prSimplify(xy, eps) {
  const m = xy.length >> 1; if (m < 8) return xy.slice();
  const keep = new Uint8Array(m); keep[0] = 1;
  let far = 0, fd = -1; for (let q = 1; q < m; q++) { const d = (xy[2 * q] - xy[0]) ** 2 + (xy[2 * q + 1] - xy[1]) ** 2; if (d > fd) { fd = d; far = q; } }
  keep[far] = 1;
  const st = [0, far, far, m];
  while (st.length) {
    const b = st.pop(), a = st.pop(), bb = b % m, ax = xy[2 * a], ay = xy[2 * a + 1], bx = xy[2 * bb], by = xy[2 * bb + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bd = eps;
    for (let q = a + 1; q < b; q++) { const d = Math.abs((xy[2 * q] - ax) * dy - (xy[2 * q + 1] - ay) * dx) / l; if (d > bd) { bd = d; best = q; } }
    if (best >= 0) { keep[best] = 1; st.push(a, best, best, b); }
  }
  const o = []; for (let q = 0; q < m; q++) if (keep[q]) o.push(xy[2 * q], xy[2 * q + 1]);
  return o;
}

/* ----- drawing on the graphics card (WebGL2) ----- */
// Ribwork's painter, on the card (at twice the size, see prGpuRaster): each part's outline as thick lines (quads, with a round disc where the line turns),
// then its inside cleared by a stencil (winding counted up for front-facing fan triangles, down for back-facing: the
// nonzero rule) and a cover pass that writes paper where the count is not 0 and resets it. Multisampled for smooth
// edges, resolved, and read back one byte per pixel. Off under ?regress (pixel-exact baselines come from the canvas
// path), with ?ribgpu=off or localStorage['typegen.rib.gpu'] = 'off', and after any failure; the canvas path then draws.
let prGL = null, prGLdead = false;
function prGpuOn() {
  if (prGLdead || typeof document === 'undefined') return false;
  const q = typeof location !== 'undefined' ? location.search || '' : '';
  if (/[?&]ribgpu=off/.test(q)) return false;
  if (/[?&]regress/.test(q) && !/[?&]ribgpu=on/.test(q)) return false;
  try { if (localStorage.getItem('typegen.rib.gpu') === 'off') return false; } catch (e) { /* no storage */ }
  return true;
}
function prGpuInit() {
  if (prGL) return prGL;
  const cv = document.createElement('canvas'); cv.width = cv.height = 4;
  const gl = cv.getContext('webgl2', { antialias: false, depth: false, stencil: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; uniform vec4 m; void main(){ gl_Position = vec4(p * m.xy + m.zw, 0.0, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; uniform float v; out vec4 o; void main(){ o = vec4(v, 0.0, 0.0, 1.0); }'));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  // the 2 x 2 average: drawn into the read-back texture, each pixel sampling the double-size picture between its four texels
  const avg = gl.createProgram();
  gl.attachShader(avg, sh(gl.VERTEX_SHADER, '#version 300 es\nconst vec2 q[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0)); void main(){ gl_Position = vec4(q[gl_VertexID], 0.0, 1.0); }'));
  gl.attachShader(avg, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float; uniform sampler2D t; uniform vec2 s; out vec4 o; void main(){ o = vec4(texture(t, gl_FragCoord.xy / s).r, 0.0, 0.0, 1.0); }'));
  gl.linkProgram(avg);
  if (!gl.getProgramParameter(avg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(avg));
  cv.addEventListener('webglcontextlost', () => { prGL = null; prGLdead = true; });
  prGL = { gl, prog, uM: gl.getUniformLocation(prog, 'm'), uV: gl.getUniformLocation(prog, 'v'), aP: gl.getAttribLocation(prog, 'p'),
    vbo: gl.createBuffer(), vao: gl.createVertexArray(), fbo: gl.createFramebuffer(), rfbo: gl.createFramebuffer(), cRb: gl.createRenderbuffer(), sRb: gl.createRenderbuffer(), tex: gl.createTexture(), cw: 0, ch: 0,
    avg, uT: gl.getUniformLocation(avg, 't'), uS: gl.getUniformLocation(avg, 's'), ofbo: gl.createFramebuffer(), otex: gl.createTexture(), evao: gl.createVertexArray(),
    samples: Math.max(1, ...Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R8, gl.SAMPLES) || [4]).filter(n => n <= 8)), maxSize: Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE)) };
  gl.bindVertexArray(prGL.vao); gl.bindBuffer(gl.ARRAY_BUFFER, prGL.vbo);
  gl.enableVertexAttribArray(prGL.aP); gl.vertexAttribPointer(prGL.aP, 2, gl.FLOAT, false, 0, 0);
  return prGL;
}
// the triangles of one part: its outline (lineWidth wide) and the fans of its rings
function prPartTris(b, half, S, F) {
  for (const poly of b.polygons) {
    const m = poly.length;
    if (m < 2) continue;
    for (let q = 0; q < m; q++) {
      const a = poly[q], c = poly[(q + 1) % m], dx = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dx, dy);
      if (l > 1e-9) {
        const nx = -dy / l * half, ny = dx / l * half;
        S.push(a[0] + nx, a[1] + ny, a[0] - nx, a[1] - ny, c[0] + nx, c[1] + ny, c[0] + nx, c[1] + ny, a[0] - nx, a[1] - ny, c[0] - nx, c[1] - ny);
      }
      // a round disc where the line turns (a straight run needs none: its quads already meet)
      const z = poly[(q + m - 1) % m], ux = a[0] - z[0], uy = a[1] - z[1], lu = Math.hypot(ux, uy);
      if (lu > 1e-9 && l > 1e-9 && (ux * dx + uy * dy) / (lu * l) < 0.97) {
        for (let s = 0; s < 8; s++) {
          const t0 = s / 8 * 6.2831853, t1 = (s + 1) / 8 * 6.2831853;
          S.push(a[0], a[1], a[0] + Math.cos(t0) * half, a[1] + Math.sin(t0) * half, a[0] + Math.cos(t1) * half, a[1] + Math.sin(t1) * half);
        }
      }
    }
    for (let q = 1; q + 1 < m; q++) F.push(poly[0][0], poly[0][1], poly[q][0], poly[q][1], poly[q + 1][0], poly[q + 1][1]);
  }
}
function prGpuRaster(parts, W, H, cell, x0, y0, clear = [], ss = 2) {
  const P = prGpuInit(), gl = P.gl;
  // ss 2: drawn at twice the size, multisampled, then averaged 2 x 2: 16 or more samples a pixel, so a thin line's
  // coverage is smooth (four samples alone give five levels, and a line sitting on the threshold breaks into dashes).
  // ss 1 (the stroke's live tip while the pen moves): multisampled only.
  // The targets only grow (a quarter more than asked), and each drawing uses the corner it needs: a live tip changes
  // size every move, and making new targets each time cost more than the drawing.
  const W2 = W * ss, H2 = H * ss;
  if (W2 > P.maxSize || H2 > P.maxSize) return null;
  if (W2 > P.cw || H2 > P.ch) {
    const cw = Math.min(P.maxSize, Math.max(W2, Math.ceil((P.cw || 0) * 1.25), 256)), ch = Math.min(P.maxSize, Math.max(H2, Math.ceil((P.ch || 0) * 1.25), 256));
    gl.bindRenderbuffer(gl.RENDERBUFFER, P.cRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, P.samples, gl.R8, cw, ch);
    gl.bindRenderbuffer(gl.RENDERBUFFER, P.sRb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, P.samples, gl.DEPTH24_STENCIL8, cw, ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.fbo);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, P.cRb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, P.sRb);
    gl.bindTexture(gl.TEXTURE_2D, P.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, cw, ch, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, P.otex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, Math.ceil(cw / 2), Math.ceil(ch / 2), 0, gl.RED, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.ofbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, P.otex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('read-back target incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.rfbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, P.tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('resolve target incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.fbo);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('draw target incomplete');
    P.cw = cw; P.ch = ch;
  }
  // all parts in one buffer: per part its outline triangles, then its fan triangles
  const tb = performance.now();
  const S = [], F = [], ranges = [];
  for (const b of parts) {
    const half = b.ink * PR_TUNE.ink, s0 = S.length, f0 = F.length;
    prPartTris(b, half, S, F);
    ranges.push([s0, S.length - s0, f0, F.length - f0]);
  }
  // later bones over these: their insides only
  for (const b of clear) {
    const s0 = S.length, f0 = F.length;
    prPartTris(b, b.ink * PR_TUNE.ink, [], F);
    ranges.push([s0, 0, f0, F.length - f0]);
  }
  const data = new Float32Array(S.length + F.length); data.set(S, 0); data.set(F, S.length);
  const fBase = S.length / 2;
  PR_TIME.build = performance.now() - tb; PR_TIME.verts = data.length / 2; const tg = performance.now();
  gl.bindFramebuffer(gl.FRAMEBUFFER, P.fbo); gl.viewport(0, 0, W2, H2);
  gl.useProgram(P.prog); gl.bindVertexArray(P.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, P.vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
  // page -> clip (of the corner in use), rows kept top-down in the read-back (GL row 0 = page y0)
  gl.uniform4f(P.uM, 2 / (W * cell), 2 / (H * cell), -1 - 2 * x0 / (W * cell), -1 - 2 * y0 / (H * cell));
  gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, W2, H2);
  gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.STENCIL_TEST);
  for (const [s0, sn, f0, fn] of ranges) {
    // the outline: ink
    gl.colorMask(true, true, true, true); gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.uniform1f(P.uV, 1); if (sn) gl.drawArrays(gl.TRIANGLES, s0 / 2, sn / 2);
    if (!fn) continue;
    // the inside: winding counted in the stencil
    gl.colorMask(false, false, false, false);
    gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
    gl.drawArrays(gl.TRIANGLES, fBase + f0 / 2, fn / 2);
    // ... cleared to paper where the count is not 0, and the count reset
    gl.colorMask(true, true, true, true); gl.stencilFunc(gl.NOTEQUAL, 0, 0xff); gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
    gl.uniform1f(P.uV, 0); gl.drawArrays(gl.TRIANGLES, fBase + f0 / 2, fn / 2);
  }
  gl.disable(gl.STENCIL_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, P.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, P.rfbo);
  gl.blitFramebuffer(0, 0, W2, H2, 0, 0, W2, H2, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  if (ss === 2) {
    // each pixel samples the double-size picture between its four texels (the texture is the grown target's size)
    gl.bindFramebuffer(gl.FRAMEBUFFER, P.ofbo); gl.viewport(0, 0, W, H);
    gl.useProgram(P.avg); gl.bindVertexArray(P.evao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, P.tex); gl.uniform1i(P.uT, 0); gl.uniform2f(P.uS, P.cw / 2, P.ch / 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  } else gl.bindFramebuffer(gl.FRAMEBUFFER, P.rfbo);
  const fmt = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT), typ = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE);
  let A;
  if (fmt === gl.RED && typ === gl.UNSIGNED_BYTE) {
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1); A = new Uint8Array(W * H); gl.readPixels(0, 0, W, H, gl.RED, gl.UNSIGNED_BYTE, A);
  } else {
    const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    A = new Uint8Array(W * H); for (let q = 0; q < A.length; q++) A[q] = px[q * 4];
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  PR_TIME.gl = performance.now() - tg;
  return A;
}
// the same on a 2D canvas (the fallback, and the pixel-exact path the regression baselines come from)
function prCpuRaster(parts, W, H, cell, x0, y0, clear = []) {
  const cv = prCanvas || (prCanvas = document.createElement('canvas'));
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.setTransform(1 / cell, 0, 0, 1 / cell, -x0 / cell, -y0 / cell);
  g.lineJoin = 'round'; g.strokeStyle = '#000'; g.fillStyle = '#000';
  // drawn in travel order, as Ribwork paints: each part's outline, then its inside cleared, so a later bone hides
  // the ink behind it and its windows show what is behind
  for (const b of parts) {
    const path = new Path2D();
    for (const poly of b.polygons) { path.moveTo(poly[0][0], poly[0][1]); for (let q = 1; q < poly.length; q++) path.lineTo(poly[q][0], poly[q][1]); path.closePath(); }
    g.globalCompositeOperation = 'source-over'; g.lineWidth = b.ink * 2 * PR_TUNE.ink; g.stroke(path);
    g.globalCompositeOperation = 'destination-out'; g.fill(path, 'nonzero');
  }
  // later bones over these: their insides only (each on its own, as each clears in turn)
  for (const b of clear) {
    const path = new Path2D();
    for (const poly of b.polygons) { path.moveTo(poly[0][0], poly[0][1]); for (let q = 1; q < poly.length; q++) path.lineTo(poly[q][0], poly[q][1]); path.closePath(); }
    g.fill(path, 'nonzero');
  }
  g.globalCompositeOperation = 'source-over';
  const px = g.getImageData(0, 0, W, H).data, A = new Uint8Array(W * H);
  for (let q = 0; q < A.length; q++) A[q] = px[q * 4 + 3];
  return A;
}

/* ----- the side the ribs lean to ----- */
// The outside of each bend, read from the stroke's own curvature (smoothed over about a body width) and carried on
// along straight runs; a stroke that starts straight leans by its heading. It depends only on the stroke up to a little
// past each point, so ribs already laid stay as they are while the stroke goes on (see the live stroke below).
let prSideS = null, prSideA = null, prSideK = 1;
function prSides(pts, S, T, B) {
  const n = pts.length, K = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) { const a = T[i - 1], b = T[i + 1], ds = S[i + 1] - S[i - 1] || 1; K[i] = (a[0] * b[1] - a[1] * b[0]) / ds; }
  const avg = n > 1 ? S[n - 1] / (n - 1) : 1, win = Math.max(1, Math.round(0.4 * B / (avg || 1)));
  let Kx = K;
  for (let pass = 0; pass < 3; pass++) {
    const k2 = new Float64Array(n); let s = 0, c = 0, lo = 0, hi = -1;
    for (let i = 0; i < n; i++) {
      while (hi < Math.min(n - 1, i + win)) { hi++; s += Kx[hi]; c++; }
      while (lo < i - win) { s -= Kx[lo]; c--; lo++; }
      k2[i] = s / c;
    }
    Kx = k2;
  }
  const A = new Float64Array(n);
  let last = n > 1 && T[0][0] < 0 ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(-1, Math.min(1, -Kx[i] * B * 3));
    if (Math.abs(a) > 0.2) last = Math.sign(a);
    A[i] = Math.abs(a) > 0.2 ? a : last * Math.max(0.6, Math.abs(a));
  }
  for (let pass = 0; pass < 2; pass++) { const a2 = A.slice(); for (let i = 1; i < n - 1; i++) a2[i] = (A[i - 1] + 2 * A[i] + A[i + 1]) / 4; A.set(a2); }
  prSideS = S; prSideA = A;
}
// the side at arc length d of the generator's stroke (reference px)
function prSideAt(d) {
  const S = prSideS, A = prSideA;
  if (!S || !S.length) return 1;
  const s = d * prSideK, n = S.length;
  if (s <= S[0]) return A[0];
  if (s >= S[n - 1]) return A[n - 1];
  let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; }
  const t = (s - S[a]) / ((S[b] - S[a]) || 1);
  return A[a] + (A[b] - A[a]) * t;
}

/* ----- drawing parts to pen-line outlines ----- */
// parts drawn in order (outline, then inside cleared), then the insides only of `clear` parts (later bones that lie
// over them); traced at `cell` (reference px), the edge taken at coverage `thr`; outlines returned in the stroke's units
function prBox(b) {
  if (b.box) return b.box;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const poly of b.polygons) for (const [x, y] of poly) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const e = b.ink * PR_TUNE.ink + 1;
  return (b.box = [x0 - e, y0 - e, x1 + e, y1 + e]);
}
const prMeets = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
function prInk(parts, clear, cell, thr, k, out, ss = 2) {
  if (!parts.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of parts) { const q = prBox(b); if (q[0] < x0) x0 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[2] > x1) x1 = q[2]; if (q[3] > y1) y1 = q[3]; }
  if (!(x1 > x0)) return;
  const own = [x0, y0, x1, y1], cl = clear.filter(b => prMeets(prBox(b), own));
  x0 -= 3; y0 -= 3; x1 += 3; y1 += 3;
  while ((x1 - x0) * (y1 - y0) / (cell * cell) > PR_TUNE.maxPx) cell *= 1.1;
  const W = Math.ceil((x1 - x0) / cell) + 2, H = Math.ceil((y1 - y0) / cell) + 2;
  const t1 = performance.now();
  let A = null;
  if (prGpuOn()) { try { A = prGpuRaster(parts, W, H, cell, x0, y0, cl, ss); PR_TIME.gpu = !!A; } catch (e) { prGLdead = true; PR_TIME.gpuError = String(e && e.message || e); } }
  if (!A) { A = prCpuRaster(parts, W, H, cell, x0, y0, cl); PR_TIME.gpu = false; }
  PR_TIME.raster += performance.now() - t1; const t2 = performance.now();
  for (const c of prTrace(A, W, H, cell, x0, y0, k, thr)) { c.pen = 1; c.band = 1; c.fin = 1; out.push(c); }      // (.fin: a finished pen line)
  PR_TIME.trace += performance.now() - t2; PR_TIME.px += W * H;
}

/* ----- the live stroke: what is redrawn while the pen moves ----- */
// While a stroke is being drawn (the engine's QUICK pass) only its tip is new. Joints the generator calls settled
// (safe: nothing ahead can still reach them) are kept with the state to carry on from, so each move builds only the
// tip; settled joints are drawn to outlines once, a few at a time (a piece), at full detail, each piece cleared by every
// later bone that lies over it (the neighbours just ahead included, as they are at that moment), and drawn again only if
// the stroke comes back over it (crossing itself).
// The rest, from the last piece to the tip, is drawn every move at two thirds of the detail (its edge taken a little
// lower, so the line stays whole). When the pen lifts the stroke is drawn whole, as always.
const prLives = [];      // the live strokes (a few, so two strokes drawn by turns do not undo each other's work)
const PR_PIECE = 8, PR_NEAR = 40;
// How much of the last move's stroke is still where it was: the arc length up to the first point that moved (Infinity:
// none did, up to what the kept joints were built on). The brush's Smooth node fits its curve to the whole stroke, so
// as the stroke grows its points near the tip move (a hair far back). Laid joints hold still through that, like ink
// already down: a point counts as moved only past a quarter of a body width (the fit changed its mind), and then only
// the joints from there on are built again. The stroke drawn whole when the pen lifts takes the final fit.
function prKept(L, b, B) {
  const a = L.pts, S = L.S, tol = 0.25 * B;
  if (!a || b.length < 2) return -1;
  if (Math.abs(a[0][0] - b[0][0]) > tol || Math.abs(a[0][1] - b[0][1]) > tol) return -1;
  for (let i = 1; i < a.length && S[i] <= L.upTo; i++) if (i >= b.length || Math.abs(a[i][0] - b[i][0]) > tol || Math.abs(a[i][1] - b[i][1]) > tol) return S[i];
  return Infinity;
}

function procLay(pts, S, T, PRs, B, p, seed) {
  const k = B / PR_UNIT, n = pts.length;
  const column = prSeed(seed, 1), ribS = prSeed(seed, 2), pair = prPair(seed);
  const stroke = {
    points: pts.map((q, i) => [q[0] / k, q[1] / k, clamp(PRs[i] ?? 1, 0.04, 1)]), seed: column, tailAtStart: false,
    anatomy: { ...referencePair, columnFamily: pair[1], ribFamily: pair[2], column: (pair[3] ^ column) >>> 0, rib: (pair[4] ^ ribS) >>> 0, tail: p.tail > 0 ? 'twin' : 'plain' },
    settings: { width: PR_TUNE.width * PR_UNIT, spacing: clamp(100 * PR_TUNE.spacing * (p.spacing ?? 0.2) / 0.2, 40, 250), curl: clamp(PR_TUNE.curl * (p.hook ?? 0.9) / 0.9, 0, 100),
      twist: PR_TUNE.twist, taper: clamp(53 * (p.tail ?? 1), 0, 95) }
  };
  PR_TIME.pair = pair[0]; PR_TIME.raster = 0; PR_TIME.trace = 0; PR_TIME.px = 0;
  prSides(pts, S, T, B); prSideK = k;
  const quick = typeof QUICK !== 'undefined' && QUICK;
  const id = [seed, B, JSON.stringify(p), pair[0]].join('|');
  const out = [], t0 = performance.now();
  if (!quick) {
    { const j = prLives.findIndex(e => e.id === id); if (j >= 0) prLives.splice(j, 1); }
    const parts = [];
    geometry(stroke, part => parts.push(part));
    PR_TIME.geo = performance.now() - t0;
    prInk(parts, [], PR_TUNE.cell, 128, k, out);
  } else {
    // carry on from the settled joints of the last move, if this is the same stroke grown longer
    let L = prLives.find(e => e.id === id) || null;
    const kept = L && L.id === id ? prKept(L, pts, B) : -1;
    if (L && kept >= 0 && kept < Infinity) {
      // the stroke moved from arc length `kept` on: joints up to a little before it stay, and the pieces made of them
      let n = 0; while (n < L.safeN && L.states[n].d * k + 0.6 * B < kept) n++;
      L.safeN = n; L.parts.length = n; L.states.length = n;
      L.pieces = L.pieces.filter(pc => pc.to <= n); L.frozen = L.pieces.length ? L.pieces[L.pieces.length - 1].to : 0;
    }
    if (!L || L.id !== id || kept < 0) {
      if (L) prLives.splice(prLives.indexOf(L), 1);
      L = { id, pts: null, parts: [], states: [], safeN: 0, pieces: [], frozen: 0 };
      prLives.unshift(L); if (prLives.length > 4) prLives.pop();
    }
    const parts = L.parts.slice(0, L.safeN), states = L.states.slice(0, L.safeN), safe = parts.map(() => true);
    geometry(stroke, (part, ok, state) => { parts.push(part); states.push(state); safe.push(!!ok && !!state); }, L.safeN ? states[L.safeN - 1] : undefined);
    let safeN = 0; while (safeN < parts.length && safe[safeN]) safeN++;
    L.parts = parts; L.states = states; L.safeN = safeN; L.pts = pts.map(q => q.slice()); L.S = S.slice();
    L.upTo = safeN ? states[safeN - 1].d * k + 0.6 * B : -1;
    PR_TIME.geo = performance.now() - t0;
    // pieces the stroke has come back over (a bone well along it, not one of the neighbours that always overlap) are
    // drawn again, cleared by every bone known now
    for (const pc of L.pieces) {
      let stale = false;
      for (let j = Math.max(pc.clearTo, pc.to + PR_NEAR); j < parts.length && !stale; j++) if (prMeets(prBox(parts[j]), pc.box)) stale = true;
      if (!stale) continue;
      pc.out = []; prInk(parts.slice(pc.from, pc.to), parts.slice(pc.to), PR_TUNE.cell, 128, k, pc.out);
      pc.clearTo = parts.length;
    }
    // one new piece a move, of settled joints, cleared by every bone known now (the neighbours just ahead may still
    // change a little before they settle: what they hide of it is put right when the pen lifts)
    if (safeN - L.frozen >= PR_PIECE) {
      const from = L.frozen, to = from + PR_PIECE, own = parts.slice(from, to);
      const box = own.reduce((q, b) => { const r = prBox(b); return [Math.min(q[0], r[0]), Math.min(q[1], r[1]), Math.max(q[2], r[2]), Math.max(q[3], r[3])]; }, [Infinity, Infinity, -Infinity, -Infinity]);
      const pc = { from, to, box, clearTo: parts.length, out: [] };
      prInk(own, parts.slice(to), PR_TUNE.cell, 128, k, pc.out);
      L.pieces.push(pc); L.frozen = to;
    }
    for (const pc of L.pieces) for (const c of pc.out) out.push(c);
    prInk(parts.slice(L.frozen), [], PR_TUNE.cell * 1.25, 110, k, out, 1);
    PR_TIME.pieces = L.pieces.length; PR_TIME.live = parts.length - L.frozen;
  }
  // what the body hides (for weaving over and under other strokes): a band along the stroke, without the ribs
  const cover = [], l = [], r = [], Eb = 0.42 * B;
  for (let i = 0; i < n; i++) { const e = Eb * (PRs[i] || 1); l.push(pts[i][0] - T[i][1] * e, pts[i][1] + T[i][0] * e); r.push(pts[i][0] + T[i][1] * e, pts[i][1] - T[i][0] * e); }
  const ring = l.slice();
  for (let i = n - 1; i >= 0; i--) ring.push(r[2 * i], r[2 * i + 1]);
  {
    let a = 0; const m = ring.length >> 1;
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; a += ring[2 * i] * ring[2 * j + 1] - ring[2 * j] * ring[2 * i + 1]; }
    const c = [];
    for (let i = 0; i < m; i++) { const z = a > 0 ? i : m - 1 - i; c.push([i ? 'L' : 'M', ring[2 * z], ring[2 * z + 1]]); }
    if (m >= 3) { c.outer = 1; cover.push(c); }
  }
  if (out.length) { out[0].cover = cover; out[0].spine = pts; }
  PR_TIME.total = performance.now() - t0;
  return out;
}

return { lay: procLay, sample: prSample, tune: PR_TUNE, time: PR_TIME, pairs: pairBook, families: { columnFamilies, ribFamilies } };
})();

// What the stroke being drawn knows about its surroundings; set by run() for the nodes to read.
// join / host: does each end sit in another stroke, and how thick is that stroke.
// frac, load, room, roomW: measured along the stroke by linkStrokes (see there); null when the stroke stands alone.
// budget: this point's share of thickness handed down from the trunk. webs: where this stroke meets others.
let CUR = { deal: 0, join: [false, false], host: [0, 0], frac: null, load: null, room: null, roomW: null, budget: null, webs: null, traced: false, measured: false };

const num = (def, min, max, step) => ({ def, min, max, step });
// Shapes chopped out of the F-055 outline reference (outline-seeds.js, made by _test/seeds/extract.py):
// holes as unit polygons, the reference's stroke ends as left/right half-width profiles, its threads' width along them.
const SEEDS = () => {
  const L = DATA.OUTLINE_SEEDS || {};
  return { holes: L.holes || [], clusters: L.clusters || [], ends: L.ends || [], threads: L.threads || [], bumps: L.bumps || [], notches: L.notches || [] };
};
const opt = (def, options) => ({ def, options });
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const point = (x, y, pr, ux, uy) => ({ pts: [[x, y]], pr: [pr], dir: [ux, uy] });

// Closed polygon as a clockwise contour (so overlapping pieces always add up, never cancel).
function poly(pts) {
  if (polyArea(pts) < 0) pts = pts.slice().reverse();
  return pts.map((c, k) => [k ? 'L' : 'M', c[0], c[1]]);
}

// Add points so no gap is longer than `spacing`; original corners are kept.
function resample(p, spacing) {
  const pts = [p.pts[0]], pr = [p.pr[0]];
  for (let i = 1; i < p.pts.length; i++) {
    const a = p.pts[i - 1], b = p.pts[i], n = Math.max(1, Math.ceil(dist(a, b) / spacing));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      pr.push(p.pr[i - 1] + (p.pr[i] - p.pr[i - 1]) * t);
    }
  }
  return { pts, pr };
}

function lengths(pts) {
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i], pts[i - 1]));
  return len;
}

// Evenly spaced stations along a path, each with its travel direction.
function walk(p, spacing) {
  const out = [];
  let next = 0, travelled = 0;
  for (let i = 1; i < p.pts.length; i++) {
    const a = p.pts[i - 1], b = p.pts[i], l = dist(a, b);
    if (l < 1e-6) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
    while (next <= travelled + l) {
      const t = (next - travelled) / l;
      out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ux, uy, pr: p.pr[i - 1] + (p.pr[i] - p.pr[i - 1]) * t });
      next += spacing;
    }
    travelled += l;
  }
  return out;
}

// Indices of the points that survive Ramer–Douglas–Peucker simplification.
function rdp(pts, eps) {
  const n = pts.length;
  if (n < 3) return pts.map((_, i) => i);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), A = pts[a], B = pts[b];
    const dx = B[0] - A[0], dy = B[1] - A[1], l2 = dx * dx + dy * dy;
    let worst = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? clamp(((pts[i][0] - A[0]) * dx + (pts[i][1] - A[1]) * dy) / l2, 0, 1) : 0;
      const d = Math.hypot(pts[i][0] - A[0] - t * dx, pts[i][1] - A[1] - t * dy);
      if (d > worst) { worst = d; idx = i; }
    }
    if (worst > eps) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

// Smooth random value in [-1, 1] that drifts as t grows (organic wobble instead of zigzag).
function noise(t, seed) {
  const rnd = i => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
  const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f);
  return rnd(i) * (1 - u) + rnd(i + 1) * u;
}
const rand01 = (i, seed) => { const s = Math.sin(i * 91.7 + seed * 53.3) * 24634.6345; return s - Math.floor(s); };

// ----- The seed deck -----
// Every library of seeds chopped out of a reference (outline-seeds.js, rib-seeds.js) is dealt like a shuffled deck,
// not rolled afresh for each pick, so every seed comes up before any comes up twice (user: "i wanna make sure every
// design from a reference gets used"). Each library has one fixed shuffle. A stroke starts dealing where its place in
// the drawing puts it (st.dk = letter * 1000 + stroke, set by the app), spread round the deck by the golden ratio, so
// the strokes of a drawing deal from different stretches of it and neighbours never share a seed; each pick inside the
// stroke takes the card `slot` on from there. With `fit` (index -> badness, 0 = fits its room) a pick looks on from
// its card for the first seed that fits where it lands, and takes the least bad one if none does - so a seed that is
// too long for a short stroke is kept for a stroke it fits, rather than used badly or thrown away.
// A new library needs nothing but a name here: every seed in it is in the deck. BR.seedUse() reports what was dealt.
const deckShuffles = new Map(), deckUsed = new Map();
let deckQuiet = 0;          // >0 while the Seed library draws its samples: nothing it draws counts as dealt
const PHI = 0.6180339887498949;
const gcd = (a, b) => b ? gcd(b, a % b) : a;
// A seed with a weight (`wt`, a whole number) has that many cards in the deck, spread apart, so it is dealt that much
// more often - the Ribcage claws are weighted by the reference's own mix of claws and by how clean each is
// (_test/ribseeds/merge_claws.py). Every seed still has at least one card, so every one still comes up.
function deckOrder(name, n, lib) {
  const wts = lib && lib.some(x => x && Number.isFinite(x.wt)) ? lib.map(x => Math.max(1, Math.round((x && x.wt) || 1))) : null;
  const key = name + ':' + n + (wts ? ':' + wts.join(',') : '');
  let d = deckShuffles.get(key);
  if (!d) {
    let h = 7; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 9973;
    d = wts ? wts.flatMap((w, i) => Array(w).fill(i)) : Array.from({ length: n }, (_, i) => i);
    const M = d.length;
    for (let i = M - 1; i > 0; i--) { const j = Math.floor(rand01(i + 0.5, h + 17) * (i + 1)) % (i + 1); const t = d[i]; d[i] = d[j]; d[j] = t; }
    // copies of one seed never side by side (so neighbouring picks differ)
    if (wts) for (let pass = 0; pass < 3; pass++) for (let i = 1; i < M; i++) if (d[i] === d[i - 1]) {
      for (let j = (i + 2) % M, t = 0; t < M; t++, j = (j + 1) % M) if (d[j] !== d[i] && d[(j + M - 1) % M] !== d[i] && d[(j + 1) % M] !== d[i]) { const x = d[i]; d[i] = d[j]; d[j] = x; break; }
    }
    deckShuffles.set(key, d);
  }
  return d;
}
// the index into `lib` of the seed dealt to this pick; -1 for an empty library. `at`: where the dealing starts
// (default: the stroke's place in the drawing).
function dealSeed(lib, name, slot = 0, fit = null, at = CUR.deal) {
  const n = lib ? lib.length : 0;
  if (!n) return -1;
  // `at` = letter * 1000 + stroke. Counted in steps round the deck (a step ~0.62 of it, with no factor in common with
  // its size, so n steps visit every card once), each letter starts at its own golden-ratio place and its strokes take
  // the next steps: the strokes of a letter never land on one card, and the letters of a font tile the deck between them.
  const d = deckOrder(name, n, lib), M = d.length, a = Math.abs(Math.round(+at || 0)), L = Math.floor(a / 1000), S = a % 1000;
  let step = Math.max(1, Math.round(M * PHI)); while (gcd(step, M) !== 1) step++;
  const start = (Math.floor((L * PHI) % 1 * M) + S) * step, base = ((start + Math.round(+slot || 0)) % M + M) % M;
  let pick = d[base];
  if (fit) {
    let best = Infinity;
    for (let t = 0; t < M; t++) {
      const i = d[(base + t) % M], bad = fit(i);
      if (bad <= 0) { pick = i; break; }
      if (bad < best) { best = bad; pick = i; }
    }
  }
  if (!deckQuiet) { let u = deckUsed.get(name); if (!u) deckUsed.set(name, u = new Set()); u.add(pick); }
  return pick;
}
// The same idea for designs that are recipes rather than outlines (Bramble's and Spire's structures, Marble's cells,
// strands and holes): each candidate's weight is cut to 0.15 for every time it has been used more than the least-used
// one, so a drawing works through all of them before it comes back to any. `base` is the weight before that.
function favourLeastUsed(cands, usesOf, base = c => c.wt) {
  if (!cands.length) return cands;
  const low = Math.min(...cands.map(usesOf));
  return cands.map(c => ({ ...c, wt: base(c) * Math.pow(0.15, usesOf(c) - low) }));
}
// mark design `i` of library `name` as dealt (for BR.seedUse and the Seed library)
function noteDealt(name, i) { if (deckQuiet) return; let u = deckUsed.get(name); if (!u) deckUsed.set(name, u = new Set()); u.add(i); }
// run fn without counting what it deals (the Seed library's own samples)
function seedQuiet(fn) { deckQuiet++; try { return fn(); } finally { deckQuiet--; } }
// which seeds of each library have been dealt since the page opened (or since seedUse(true) cleared it)
function seedUse(clear) {
  const out = {};
  for (const [name, u] of deckUsed) out[name] = [...u].sort((a, b) => a - b);
  if (clear) deckUsed.clear();
  return out;
}

// How much field a straight line of blobs builds up at its own surface, relative to one blob.
// Dividing by it makes a metaball line exactly as thick as asked, whatever the blend.
const lineNorm = (() => {
  const cache = new Map();
  return a => {                                    // a = radius / blend
    const key = Math.round(clamp(a, 0.05, 60) * 10);
    let v = cache.get(key);
    if (v === undefined) {
      const A = key / 10, U = 1 + 14 / A, n = 300;
      let s = 0;
      for (let i = 0; i < n; i++) { const u = (i + 0.5) / n * U; s += Math.exp(-A * (Math.sqrt(u * u + 1) - 1)); }
      cache.set(key, v = 2 * s * U / n);
    }
    return v;
  };
})();

// Fit a chain of cubic beziers through a list of points, never straying further than `tol` from them
// (Schneider's algorithm). A whole shaky stroke usually becomes one or two clean sweeps.
function fitCurve(P, tol) {
  const n = P.length, out = [], tol2 = tol * tol;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const bez = (b, t) => {
    const u = 1 - t, a = u * u * u, c = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    return [a * b[0][0] + c * b[1][0] + d * b[2][0] + e * b[3][0], a * b[0][1] + c * b[1][1] + d * b[2][1] + e * b[3][1]];
  };
  // direction of the line at point i, judged over a stretch long enough to ignore jitter
  const tangent = (i, dir, bound) => {
    let j = i + dir;
    while (j !== bound && dist(P[j], P[i]) < tol * 1.5) j += dir;
    return unit(sub(P[j], P[i]));
  };
  const generate = (first, last, u, t1, t2) => {
    const p0 = P[first], p3 = P[last];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i <= last - first; i++) {
      const t = u[i], s = 1 - t, b1 = 3 * t * s * s, b2 = 3 * t * t * s, b03 = s * s * s + b1, b23 = b2 + t * t * t;
      const a0 = [t1[0] * b1, t1[1] * b1], a1 = [t2[0] * b2, t2[1] * b2];
      const tmp = [P[first + i][0] - p0[0] * b03 - p3[0] * b23, P[first + i][1] - p0[1] * b03 - p3[1] * b23];
      c00 += dot(a0, a0); c01 += dot(a0, a1); c11 += dot(a1, a1); x0 += dot(a0, tmp); x1 += dot(a1, tmp);
    }
    const det = c00 * c11 - c01 * c01, seg = dist(p0, p3);
    let al = det ? (x0 * c11 - x1 * c01) / det : 0, ar = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (al < seg * 0.02 || ar < seg * 0.02 || al > seg * 3 || ar > seg * 3) al = ar = seg / 3;      // degenerate fit: fall back to a plain sweep
    return [p0, [p0[0] + t1[0] * al, p0[1] + t1[1] * al], [p3[0] + t2[0] * ar, p3[1] + t2[1] * ar], p3];
  };
  const worst = (first, last, b, u) => {
    let max = 0, at = Math.floor((first + last) / 2);
    for (let i = 1; i < last - first; i++) {
      const q = bez(b, u[i]), d = (q[0] - P[first + i][0]) ** 2 + (q[1] - P[first + i][1]) ** 2;
      if (d > max) { max = d; at = first + i; }
    }
    return [max, at];
  };
  const fit = (first, last, t1, t2, depth) => {
    if (last - first === 1) {
      const d = dist(P[first], P[last]) / 3;
      out.push({ b: [P[first], [P[first][0] + t1[0] * d, P[first][1] + t1[1] * d], [P[last][0] + t2[0] * d, P[last][1] + t2[1] * d], P[last]], i0: first, i1: last });
      return;
    }
    const u = [0];
    for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1] + dist(P[i], P[i - 1]));
    const total = u[u.length - 1] || 1;
    for (let i = 0; i < u.length; i++) u[i] /= total;
    const b = generate(first, last, u, t1, t2), [err, split] = worst(first, last, b, u);
    if (err <= tol2 || depth > 10) { out.push({ b, i0: first, i1: last }); return; }
    const tc = unit(sub(P[Math.max(split - 1, first)], P[Math.min(split + 1, last)]));              // pieces join without a kink
    fit(first, split, t1, tc, depth + 1);
    fit(split, last, [-tc[0], -tc[1]], t2, depth + 1);
  };
  if (n >= 2) fit(0, n - 1, tangent(0, 1, n - 1), tangent(n - 1, -1, 0), 0);
  return out.map(s => ({ ...s, at: t => bez(s.b, t) }));
}

// Visit every point of every path with its thickness value and heading.
function eachPoint(paths, cb) {
  for (const q of paths) {
    const n = q.pts.length;
    for (let i = 0; i < n; i++) {
      let ux = 1, uy = 0;
      if (n === 1) { if (q.dir) { ux = q.dir[0]; uy = q.dir[1]; } }
      else {
        const a = q.pts[Math.max(i - 1, 0)], b = q.pts[Math.min(i + 1, n - 1)], l = dist(a, b) || 1;
        ux = (b[0] - a[0]) / l; uy = (b[1] - a[1]) / l;
      }
      cb(q.pts[i][0], q.pts[i][1], q.pr[i], ux, uy);
    }
  }
}

// Read a measurement taken along the original stroke (values at fractions `frac` of its length) at fraction f.
function along(frac, vals, f) {
  let i = 1;
  while (i < frac.length - 1 && frac[i] < f) i++;
  const a = frac[i - 1], b = frac[i], t = b > a ? clamp((f - a) / (b - a), 0, 1) : 0;
  return vals[i - 1] + (vals[i] - vals[i - 1]) * t;
}

// Wrappers: line effects leave lone points alone.
const perLine = f => (paths, p, w, seed) => paths.map((q, i) => q.pts.length < 2 ? q : f(q, p, w, seed, i));
const perLineMany = f => (paths, p, w, seed) => paths.flatMap((q, i) => q.pts.length < 2 ? [q] : f(q, p, w, seed, i));
const stamp = f => (paths, p, w) => {
  const contours = [];
  eachPoint(paths, (x, y, pr, ux, uy) => f(contours, x, y, Math.max(0.004, w / 2 * p.size * pr), ux, uy, p, w));
  return { contours, blobs: [] };
};
const shape = contours => ({ contours, blobs: [] });

/* ---------------- node library: one small effect each ---------------- */

// How the reference sigil draws each kind of stroke: thickness from root (first value) to tip (last), 1 = the brush size.
const SIGIL_LANGUAGE = {
  blade: [1.47, 0.95, 0.97, 1.07, 1.14, 1.11, 1.07, 1.12, 1.14, 1.02, 0.93, 0.82, 0.73, 0.66, 0.58, 0.51, 0.44, 0.35, 0.26, 0.18, 0.09],
  spur: [1.14, 1.02, 0.97, 0.92, 0.95, 0.99, 0.95, 0.88, 0.84, 0.81, 0.81, 0.78, 0.64, 0.48, 0.34, 0.28, 0.21, 0.17, 0.13, 0.1, 0.07],
  spindle: [0.09, 0.17, 0.26, 0.35, 0.44, 0.56, 0.7, 0.86, 0.99, 1.17, 1.26, 1.17, 1.04, 1.02, 0.89, 0.71, 0.59, 0.48, 0.34, 0.19, 0.05],
  body: [1.03, 0.99, 0.95, 0.91, 0.92, 0.95, 0.99, 1.05, 1.06, 0.96, 0.95, 0.95, 1.02, 1.17, 1.04, 1, 1.03, 1.07, 1.17, 1.31, 1.52],
};

// A thread: a thin strand of ink strung between blades, like a drop being pulled apart. Thinnest in the middle,
// swelling into a small bead where it runs into another stroke, and running out to nothing at an end left in the open.
function threadLine(q0, w) {
  const q = resample(q0, 0.05), len = lengths(q.pts), total = len[len.length - 1] || 1, L = Math.max(3 * w, Math.min(8 * w, total * 0.3));
  return { pts: q.pts, pr: q.pr.map((v, i) => {
    const t = len[i] / total;
    let g = 0.75 + 0.25 * Math.abs(2 * t - 1);                     // a little thinner mid-way
    [[len[i], 0], [total - len[i], 1]].forEach(([d, e]) => {
      if (CUR.join && CUR.join[e]) g += TUNE.threadBead * Math.exp(-(d / L) * (d / L) * 3);       // the bead where it meets a stroke
      else g *= 0.12 + 0.88 * clamp(d / (L * 1.5), 0, 1);                             // an open end runs out
    });
    return v * g;
  }) };
}

// Strokes the user drew as a particular kind (a key held while drawing) have their shape decided by that, not by structure.
//   spindle: pointed at both ends, fattest in the middle (the reference's long spine)      carve: the same shape, cut out
//   body:    full width end to end, a little fatter than a blade (the trunk between joints)
//   thorn:   widest at its root, tapering the whole way (the reference's small spurs)
function kindLine(q0, w) {
  const kind = CUR.kind;
  if (kind === 'thread') return threadLine(q0, w);
  if (kind !== 'spindle' && kind !== 'carve' && kind !== 'body' && kind !== 'thorn') return null;
  let q = resample(q0, 0.08);
  if (kind === 'body' && q.pts.length > 4) {      // the body member is one sweep: iron the line into a clean arc, ends held
    let P = q.pts.map(c => c.slice());
    for (let k = 0, passes = clamp(Math.round(q.pts.length * 0.8), 6, 60); k < passes; k++) P = P.map((c, i) => (i && i < P.length - 1) ? [(P[i - 1][0] + 2 * c[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * c[1] + P[i + 1][1]) / 4] : c);
    q = { pts: P, pr: q.pr };
  }
  const len = lengths(q.pts), total = len[len.length - 1] || 1;
  const T = SIGIL_LANGUAGE.spindle, n = T.length - 1;
  const at = t => { const x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return T[i] + (T[i + 1] - T[i]) * (x - i); };
  const flip = kind === 'thorn' && CUR.join && CUR.join[1] && !CUR.join[0];        // a thorn drawn into a stroke has its root there
  return { pts: q.pts, pr: q.pr.map((v, i) => {
    const t = len[i] / total, u = flip ? 1 - t : t;
    let g = at(t);
    if (kind === 'body') {                         // the reference's body members: even width, flaring only into a joint
      const e = t < 0.5 ? 0 : 1, s = Math.pow(Math.abs(2 * t - 1), TUNE.bodyArc);      // 0 at the waist, 1 at this end
      g = TUNE.bodyWaist + ((CUR.join && CUR.join[e] ? TUNE.bodyFlare : TUNE.bodyOpen) - TUNE.bodyWaist) * s;
    } else if (kind === 'thorn') {
      g = 0.03 + 1.1 * Math.pow(1 - u, TUNE.thornCurve);
      if (TUNE.thornMeasured) { const P = SIGIL_LANGUAGE.spur, x = clamp(u, 0, 1) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)); g = P[i] + (P[i + 1] - P[i]) * (x - i); }
    }
    if (TUNE.jointTuck && kind === 'thorn') {
      const e = flip ? 1 : 0;
      if (TUNE.jointPoint > 0 && CUR.join && CUR.join[e] && CUR.host[e]) g *= clamp((flip ? total - len[i] : len[i]) / (TUNE.jointPoint * w), 0, 1);
    }
    return v * g;
  }) };
}

// ----- the heel: where a branch or thorn grows out of another stroke -----
let TRACE = null;                       // while set, Round notes the centre line and half-widths it was asked to draw

// Works out the heel of a line whose root (first point here) is joined to a host. h = { r0: where the hand started,
// at / dir: the host's centre line there, hw: the host's half-width there }. Null when there is nothing to shape:
// the root is buried inside the host, or the branch runs along it.
function heelPlan(P, R, radFn, h) {
  const n0 = P.length;
  if (!h || n0 < 6) return null;
  let k0 = 0, bd = Infinity;
  for (let i = 0; i < Math.floor(n0 * 0.5); i++) { const dd = Math.hypot(P[i][0] - h.r0[0], P[i][1] - h.r0[1]); if (dd < bd) { bd = dd; k0 = i; } }
  let rr = radFn(R[k0]), k1 = k0;
  for (let pass = 0; pass < 2; pass++) {
    k1 = k0; let run = 0;
    while (k1 < n0 - 2 && run < Math.max(1.15 * rr, 0.06)) { run += dist(P[k1 + 1], P[k1]); k1++; }
    rr = radFn(R[k1]);
  }
  if (k1 >= n0 * 0.6 || k1 === k0) return null;
  const dl = dist(P[k1], P[k0]) || 1, d = [(P[k1][0] - P[k0][0]) / dl, (P[k1][1] - P[k0][1]) / dl];
  const sg = d[0] * h.dir[0] + d[1] * h.dir[1] >= 0 ? 1 : -1, t = [h.dir[0] * sg, h.dir[1] * sg], td = t[0] * d[0] + t[1] * d[1];
  const px = t[0] - d[0] * td, py = t[1] - d[1] * td, pl = Math.hypot(px, py);
  if (pl < 0.15) return null;                                   // runs along the host: no shoulder to make
  const n = [-px / pl, -py / pl];                               // the side of the branch away from the crotch
  const C = [P[k0][0] + n[0] * rr, P[k0][1] + n[1] * rr];       // the corner: the branch's outer edge, where the hand started
  const b = [-t[0], -t[1]], rel = [C[0] - h.at[0], C[1] - h.at[1]], along = rel[0] * b[0] + rel[1] * b[1];
  const mx = rel[0] - b[0] * along, my = rel[1] - b[1] * along, ml = Math.hypot(mx, my);
  if (ml < 1e-6) return null;
  const rc = [P[k0][0] - h.at[0], P[k0][1] - h.at[1]], ra = rc[0] * b[0] + rc[1] * b[1], out = Math.hypot(rc[0] - b[0] * ra, rc[1] - b[1] * ra) + rr - h.hw;
  if (out < 0.02 * rr) return null;                             // the root's round end is wholly inside the host: nothing shows
  return { k0, k1, rr, d, n, C, b, m: [mx / ml, my / ml], along, arch: ml - h.hw >= 0.02 * rr };
}

// Draws the heel and returns the line with its buried root taken off. From the corner the underside arches in and
// lands running down along the host's edge.
function heelShape(q, radFn, contours) {
  let out = q;
  for (const e of [0, 1]) {
    const h = CUR.heel[e];
    if (!h) continue;
    let P = out.pts, R = out.pr;
    if (e) { P = P.slice().reverse(); R = R.slice().reverse(); }
    const pl = heelPlan(P, R, radFn, h);
    if (!pl) continue;
    const { k0, k1, rr, n, C, b, m, along } = pl, Ld = TUNE.heelLength * rr;
    // the host's real edge further down: hosts taper and bend, so read it off the host's own line where there is one
    const edge = s => {
      const tx = h.at[0] + b[0] * (along + s), ty = h.at[1] + b[1] * (along + s);
      let c = [tx, ty], r = h.hw, bd = Infinity;
      if (h.line) h.line.pts.forEach((q, i) => { const dd = Math.hypot(q[0] - tx, q[1] - ty); if (dd < bd) { bd = dd; c = q; r = h.line.r[i]; } });
      return [c[0] + m[0] * r, c[1] + m[1] * r];
    };
    const K = edge(TUNE.heelPull * Ld), E0 = edge(Ld), E = [E0[0] - m[0] * 0.012, E0[1] - m[1] * 0.012];
    const arch = [];
    for (let j = 1; j <= 12; j++) { const u = j / 12, a = (1 - u) * (1 - u), c = 2 * u * (1 - u), f = u * u; arch.push([a * C[0] + c * K[0] + f * E[0], a * C[1] + c * K[1] + f * E[1]]); }
    const U0 = [P[k0][0] - n[0] * rr, P[k0][1] - n[1] * rr], Cin = [h.at[0] + b[0] * along, h.at[1] + b[1] * along];
    const polys = [[U0, [P[k1][0] - n[0] * rr, P[k1][1] - n[1] * rr], [P[k1][0] + n[0] * rr, P[k1][1] + n[1] * rr], C]];      // the branch, cut off square at the corner
    if (pl.arch) polys.push(
      [C, ...arch, [h.at[0] + b[0] * (along + Ld), h.at[1] + b[1] * (along + Ld)], Cin],      // the shoulder, solid with the host
      [C, Cin, U0]);                                                                         // and the wedge between the two
    for (let poly of polys) { if (polyArea(poly) < 0) poly = poly.slice().reverse(); contours.push(poly.map((p, i) => [i ? 'L' : 'M', p[0], p[1]])); }
    P = P.slice(k1); R = R.slice(k1);
    if (e) { P.reverse(); R.reverse(); }
    out = { pts: P, pr: R };
  }
  return out;
}

// Fills in how wide each host really is where something grows from it (the brush size alone is not enough: hosts taper).
// brushOf(stroke) gives the stroke's brush graph.
function prepareHeels(strokes, links, brushOf) {
  const cache = new Map();
  links.forEach(k => {
    if (!k.heel) return;
    k.heel.forEach(h => {
      if (!h || !(h.host >= 0)) return;
      if (!cache.has(h.host)) {
        const st = strokes[h.host], hk = links[h.host], brush = brushOf(st);
        let lines = [];
        if (brush) { TRACE = []; try { evalBrush(brush, hk.pts === st.pts ? st : { ...st, pts: hk.pts, pr: hk.pr }, hk.join, hk.host, { ...hk, heel: null }); } catch (err) { /* keep the default width */ } lines = TRACE; TRACE = null; }
        cache.set(h.host, lines);
      }
      let bd = Infinity;
      for (const line of cache.get(h.host)) line.pts.forEach((p, i) => { const dd = Math.hypot(p[0] - h.at[0], p[1] - h.at[1]); if (dd < bd) { bd = dd; h.hw = line.r[i]; h.line = line; } });
    });
  });
}

// Claw: the tip keeps turning past where the hand stopped, tighter and tighter, the way the hand was already turning.
function clawPath(q0, w) {
  const n = q0.pts.length;
  if (n < 3) return q0;
  const len = lengths(q0.pts), total = len[n - 1] || 1;
  let k = n - 2; while (k > 0 && total - len[k] < Math.max(0.5, 1.5 * w)) k--;
  const a = q0.pts[k], b = q0.pts[n - 1], m = q0.pts[Math.max(0, Math.round((k + n - 1) / 2))];
  let th = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cross = (m[0] - a[0]) * (b[1] - a[1]) - (m[1] - a[1]) * (b[0] - a[0]);      // which side the last stretch bows to
  let turn = 0;
  for (let i = 2; i < n; i++) { const p0 = q0.pts[i - 2], p1 = q0.pts[i - 1], p2 = q0.pts[i]; turn += (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]); }
  const sign = Math.abs(cross) > 1e-4 ? -Math.sign(cross) : (turn >= 0 ? 1 : -1);
  const L = Math.max(2.5 * w, 0.22 * total), ds = 0.04, kMax = 1 / Math.max(0.05, 0.42 * w), pts = q0.pts.slice(), pr = q0.pr.slice();
  let x = b[0], y = b[1];
  for (let s = ds; s <= L; s += ds) {
    th += sign * kMax * (0.15 + 0.85 * s / L) * ds;
    x += Math.cos(th) * ds; y += Math.sin(th) * ds;
    pts.push([x, y]); pr.push(pr[pr.length - 1]);
  }
  return { pts, pr };
}

// Web: a stroke dragged across the gap between two blades fills the pocket between it and the place they meet.
// Returns the pocket as one outline, or null when the stroke is not strung between two different strokes.
function webFill(st, strokes) {
  const n = st.pts.length;
  if (n < 4) return null;
  const near = (x, y, o) => { let best = null, bd = Infinity; for (let i = 0; i + 3 < o.pts.length; i += 2) { const ax = o.pts[i], ay = o.pts[i + 1], dx = o.pts[i + 2] - ax, dy = o.pts[i + 3] - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0, cx = ax + t * dx, cy = ay + t * dy, d = Math.hypot(x - cx, y - cy); if (d < bd) { bd = d; best = [cx, cy]; } } return best && { d: bd, at: best }; };
  const hosts = strokes.filter(o => o !== st && o.pts.length >= 4 && o.kind !== 'web' && o.kind !== 'carve' && o.kind !== 'thread' && !o.thread);
  const pick = (x, y, not) => { let best = null; for (const o of hosts) { if (o === not) continue; const h = near(x, y, o); if (h && h.d < o.w * 0.5 + 1 && (!best || h.d < best.d)) best = { ...h, o }; } return best; };
  const A = pick(st.pts[0], st.pts[1], null), B = A && pick(st.pts[n - 2], st.pts[n - 1], A.o);
  if (!A || !B) return null;
  let j = null, jd = Infinity;                        // where the two blades come closest: the joint the pocket hangs from
  for (let i = 0; i + 1 < A.o.pts.length; i += 2) { const h = near(A.o.pts[i], A.o.pts[i + 1], B.o); if (h && h.d < jd) { jd = h.d; j = [(A.o.pts[i] + h.at[0]) / 2, (A.o.pts[i + 1] + h.at[1]) / 2]; } }
  if (!j) return null;
  const poly = [A.at];
  for (let i = 0; i < n; i += 2) {                    // the drawn line is the pocket's open edge; let it sag toward the joint like a film
    const t = i / (n - 2), s = 0.18 * Math.sin(Math.PI * t);
    poly.push([st.pts[i] + (j[0] - st.pts[i]) * s, st.pts[i + 1] + (j[1] - st.pts[i + 1]) * s]);
  }
  poly.push(B.at, j);
  if (polyArea(poly) < 0) poly.reverse();
  return poly.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);
}

// The points of a closed outline that matter: drop every point lying within `tol` of the straight run between its neighbours.
function thinLoop(pts, tol) {
  const n = pts.length;
  if (n < 8) return pts;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n + 1), ring = pts.concat([pts[0]]), stack = [[0, far], [far, n]];
  keep[0] = keep[far] = 1;
  while (stack.length) {
    const [i0, i1] = stack.pop();
    if (i1 - i0 < 2) continue;
    const ax = ring[i0][0], ay = ring[i0][1], dx = ring[i1][0] - ax, dy = ring[i1][1] - ay, l = Math.hypot(dx, dy) || 1e-9;
    let worst = 0, wi = -1;
    for (let i = i0 + 1; i < i1; i++) { const d = Math.abs((ring[i][0] - ax) * dy - (ring[i][1] - ay) * dx) / l; if (d > worst) { worst = d; wi = i; } }
    if (worst > tol) { keep[wi] = 1; stack.push([i0, wi], [wi, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Carve: cut shapes out of ink. The ink is painted, the cuts rubbed out, and the outline traced again.
// `crisp` keeps the traced outline as it is (straight edges stay straight, corners stay corners) instead of redrawing
// it as soft curves: right for drilled holes in board artwork, wrong for a slit carved in liquid ink.
function carveInk(ink, cuts, pixels, crisp, mayEmpty) {      // mayEmpty: a cut that takes everything leaves nothing (otherwise the ink is handed back untouched)
  if (!cuts.length || !ink.length) return ink;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of ink) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  if (!(x1 > x0) || !(y1 > y0)) return ink;
  const res = clamp(Math.sqrt((pixels || 2.5e6) / ((x1 - x0 + 1) * (y1 - y0 + 1))), 10, crisp ? 110 : 72), pad = 0.4;
  const W = Math.ceil((x1 - x0 + 2 * pad) * res), H = Math.ceil((y1 - y0 + 2 * pad) * res);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const path = list => { const p = new Path2D(); for (const c of list) { for (const s of c) { if (s[0] === 'M') p.moveTo(s[1], s[2]); else if (s[0] === 'L') p.lineTo(s[1], s[2]); else if (s[0] === 'Q') p.quadraticCurveTo(s[1], s[2], s[3], s[4]); else if (s[0] === 'C') p.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6]); } p.closePath(); } return p; };
  g.setTransform(res, 0, 0, res, (pad - x0) * res, (pad - y0) * res);
  g.fillStyle = '#000'; g.fill(path(ink), 'nonzero');
  g.globalCompositeOperation = 'destination-out'; g.fill(path(cuts), 'nonzero');
  const d = g.getImageData(0, 0, W, H).data, F = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) F[i] = Math.exp((d[i * 4 + 3] / 255 - 0.5) * 4);      // 1 where the pixel is half covered
  const out = [];
  for (const loop of isoLoops(F, W, H)) {
    const pts = [];
    for (const [gx, gy] of loop) { const x = x0 - pad + (gx + 0.5) / res, y = y0 - pad + (gy + 0.5) / res, last = pts[pts.length - 1]; if (!last || Math.hypot(x - last[0], y - last[1]) > 0.6 / res) pts.push([x, y]); }
    const thin = thinLoop(pts, (crisp ? 0.2 : 0.3) / res);           // a traced outline has a point per pixel: keep only the ones that shape it
    if (thin.length >= 4) out.push(crisp ? thin.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]) : smoothLoop(thin));
  }
  return out.length || mayEmpty ? out : ink;
}

/* ---------------- rib sweep: a body of slanted ribs, claws and a holed spine (ribcage / feather) ---------------- */

// Every point near the stroke is measured in the stroke's own frame: s = how far along it, u = how far across it as a
// share of the half width (-1..1 inside the body). Each piece of the look is a rule in that frame, all of them add up
// to one ink field (signed distance, + inside), and the field is traced. So ribs, claws, holes and lumps come out as
// one connected mass, ready for the Outline node. See docs/superpowers/specs/2026-11-18-ribcage-brush-study.md.
const ribCache = new Map();
// Pieces chopped out of the loop reference (rib-seeds.js, made by _test/ribseeds/extract.py): claws (centre line,
// width along it, length), spine cells, dots. Every use reshapes one a little (size, stretch, mirror, turn).
const RSEEDS = () => DATA.RIB_SEEDS || { claws: [], cells: [], dots: [] };
// The band reference as ink, in vector form, unrolled along its own centre line (_test/ribseeds/band_mass.py):
// closed loops in strip units (x along, u across, both in band widths), the body and loose specks one way round,
// the stripes (holes) the other. `seams` are slanted lines (x = c + lean * u) where the band can be cut across
// while crossing few stripes: [c, stripe edges crossed, body edge low, body edge high].
let bandMassCache = null;
function bandMass() {
  const M = RSEEDS().bandMass;
  if (!M || !M.loops) return null;
  if (bandMassCache && bandMassCache.src === M) return bandMassCache;
  const loops = M.loops.map(l => {
    const n = l.p.length >> 1, x = new Float64Array(n), u = new Float64Array(n);
    let lo = Infinity, hi = -Infinity, far = 0;
    for (let i = 0; i < n; i++) { x[i] = l.p[2 * i]; u[i] = l.p[2 * i + 1]; const q = x[i] - M.lean * u[i]; if (q < lo) lo = q; if (q > hi) hi = q; far = Math.max(far, Math.abs(u[i])); }
    return { hole: !!l.h, x, u, n, lo, hi, mid: (lo + hi) / 2, far };
  });
  loops.filter(l => !l.hole).reduce((a, b) => (b.hi - b.lo > a.hi - a.lo ? b : a)).main = true;   // the body: the longest outline
  return (bandMassCache = { src: M, loops, len: M.len, head: M.head, tail: M.tail, lean: M.lean, seams: M.seams });
}
// Where a stroke's own line crosses itself: [{ s1, s2 }], the two places along it (arc length), s1 < s2. Two passes
// only count as a crossing when they are more than about two body widths apart along the stroke (a wobble is not a
// loop), and crossings closer than a body width to the last one found are the same crossing.
function selfCrossings(pts, S, B) {
  const n = pts.length, st = Math.max(1, Math.round(n / 500)), I = [], out = [];
  for (let i = 0; i < n; i += st) I.push(i);
  if (I[I.length - 1] !== n - 1) I.push(n - 1);
  for (let a = 0; a + 1 < I.length; a++) {
    const p1 = pts[I[a]], p2 = pts[I[a + 1]], d1x = p2[0] - p1[0], d1y = p2[1] - p1[1];
    for (let b = a + 2; b + 1 < I.length; b++) {
      if (S[I[b]] - S[I[a + 1]] < 2.2 * B) continue;
      const p3 = pts[I[b]], p4 = pts[I[b + 1]], d2x = p4[0] - p3[0], d2y = p4[1] - p3[1], den = d1x * d2y - d1y * d2x;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / den, u = ((p3[0] - p1[0]) * d1y - (p3[1] - p1[1]) * d1x) / den;
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      const s1 = S[I[a]] + (S[I[a + 1]] - S[I[a]]) * t, s2 = S[I[b]] + (S[I[b + 1]] - S[I[b]]) * u;
      if (!out.some(o => Math.abs(o.s1 - s1) < B && Math.abs(o.s2 - s2) < B)) out.push({ s1, s2, x: p1[0] + d1x * t, y: p1[1] + d1y * t });
    }
  }
  return out.sort((x, y) => x.s1 - y.s1).slice(0, 12);
}
// Which stretches of the reference band a stroke `T` band widths long is made of. Every stroke starts with the
// reference's own start and ends with its own end; what lies between is cut from the reference at its seams, a
// different run of stretches for every seed. Where two stretches meet, the pair of seams whose body edges agree best
// is taken, so the edge carries on without a step. Returns the stretches ({ c0, c1 }: sheared strip positions;
// x0: the strip position that lands on `base`, band widths along the stroke) and the factor that makes them fit.
function bandPlan(M, T, seed, plain, jn, vary) {
  const rnd = k => rand01(k * 1.618 + 0.37, seed + 97);
  if (plain || M.seams.length < 4) return { pieces: [{ c0: -Infinity, c1: Infinity, base: 0, x0: 0, k: 1 }], k: T / M.len };
  // the cleanest seams only (fewest outlines cut), as long as that leaves enough places to cut
  let good = M.seams;
  for (let lim = 0; lim <= 6; lim++) { const g = M.seams.filter(s => s[1] <= lim); if (g.length >= Math.min(40, M.seams.length * 0.4)) { good = g; break; } }
  const cost = (a, b) => a === b ? 0 : Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]) + 0.04 * (a[1] + b[1]);
  const pickNear = (prev, ok, salt, tries) => {            // the best match to `prev` among a few seams drawn by the seed
    const list = good.filter(ok);
    if (!list.length) return null;
    let best = null, bc = Infinity;
    for (let t = 0; t < tries; t++) { const c = list[Math.floor(rnd(salt + t * 0.173) * list.length) % list.length], v = prev ? cost(prev, c) : 0; if (v < bc) { bc = v; best = c; } }
    return best;
  };
  const midLo = M.head + 1, midHi = M.len - 1.5;           // the middle never borrows the frayed start or the cap
  // An end that sits inside another stroke grows out of it: it gets no frayed start (or no cap) of its own, the band
  // simply begins (or stops) as body there, cut where the other stroke hides it.
  const j0 = !!(jn && jn[0]), j1 = !!(jn && jn[1]);
  const tlWant = j1 ? 0 : clamp(0.8 + 2.4 * rnd(2), 0.5, Math.max(0.6, T * 0.35));
  const pieces = [], used = [];
  let prev = null, R = T - tlWant, guard = 0;
  if (!j0) {
    // the start: up to its seam (on a short stroke it is drawn shorter, so it does not take the stroke over)
    const a = pickNear(null, s => s[0] >= M.head * 0.6 && s[0] <= M.head + 1.4, 1, 1) || good[0];
    // (and by its own amount from stroke to stroke: a long frayed point with its thrown streaks, or a short blunt one)
    const kHead = clamp(0.34 * T / a[0], 0.3, 1) * clamp(1 - 0.6 * (vary || 0) * rnd(3), 0.4, 1);
    pieces.push({ c0: -Infinity, c1: a[0], x0: 0, len: a[0], k: kHead, e1: a });
    prev = a; R -= a[0] * kHead;
  }
  while ((R > 0.45 || !pieces.length) && guard++ < 40) {
    const free = s => s[0] >= midLo && s[0] < midHi - 1 && (!prev || Math.abs(s[0] - prev[0]) > 0.9);
    const b = pickNear(prev, s => free(s) && !used.some(v => Math.abs(v - s[0]) < 1.5), 10 + guard * 3, 6) || pickNear(prev, free, 10 + guard * 3, 6);
    if (!b) break;
    used.push(b[0]);
    const kq = clamp(1 + (vary || 0) * 0.55 * (rnd(12 + guard * 3) - 0.42), 0.72, 1.45);       // this stretch's own pace: bars closer or wider apart
    let want = Math.min(Math.max(R, 0.6), 2 + 3.5 * rnd(11 + guard * 3));
    if (R - want < 1.2) want = Math.max(R, 0.6);
    want /= kq;
    let c = null, cd = Infinity;
    for (const s of good) { const d = Math.abs(s[0] - (b[0] + want)); if (s[0] > b[0] + 0.35 && s[0] <= midHi && d < cd) { cd = d; c = s; } }
    if (!c) continue;
    pieces.push({ c0: b[0], c1: c[0], x0: b[0], len: c[0] - b[0], k: kq, e0: b, e1: c });
    R -= (c[0] - b[0]) * kq; prev = c;
  }
  if (!j1 || !pieces.length) {
    const tl = tlWant + Math.max(-0.3, Math.min(R, 0.6));
    const d = pickNear(prev, s => Math.abs(M.len - s[0] - tl) < 0.6 && s !== prev, 5, 8) || pickNear(prev, s => M.len - s[0] < Math.max(1, T * 0.6) && s !== prev, 6, 8) || good[good.length - 1];
    pieces.push({ c0: d[0], c1: Infinity, x0: d[0], len: M.len - d[0], k: 1, e0: d });
  }
  let total = 0;
  for (let i = 0; i < pieces.length; i++) {
    const q = pieces[i], nx = pieces[i + 1];
    q.base = total; total += q.len * q.k;
    // where two stretches meet, both are drawn in or out across the band so their edges meet half way
    if (nx) { const lo = (q.e1[2] + nx.e0[2]) / 2, hi = (q.e1[3] + nx.e0[3]) / 2; q.j1 = [q.e1[2], q.e1[3], lo, hi]; nx.j0 = [nx.e0[2], nx.e0[3], lo, hi]; }
  }
  return { pieces, k: T / total };
}
// The band laid along a stroke: stations pts (arc lengths S, tangents T, half widths HW). Returns contours, each
// marked .band; the body's own outlines (not the stripes) also .outer - together they are what the band covers.
function bandLay(pts, S, T, HW, B, p, seed) {
  const M = bandMass(), n = pts.length, L = S[n - 1], plain = p.phase >= 0;
  const vary = plain ? 0 : (p.vary ?? 1);
  const { pieces, k } = bandPlan(M, L / B, seed, plain, p.jn, vary);
  // no two strokes alike: the whole band is pulled about a little, smoothly (never where it was asked for as drawn)
  // Every stroke draws a character of its own from its seed, all in the reference's own language (the same body,
  // stripes, streaks and ends): which side is the ragged one, how the bars lean and where the lean changes, whether
  // they bend into chevrons, where the band swells and pinches, how open or how solid it is, how restless its line.
  const vr = j => rand01(j * 2.39 + 0.11, seed + 131), LBk = L / B;
  const V = { flip: vary > 0 && vr(1) < 0.5, bias: vary * 0.3 * (vr(2) * 2 - 1), lean: vary * 0.45 * (0.3 + 0.7 * vr(3)),
    chev: vr(4) < 0.55 ? vary * 0.2 * (0.4 + 0.6 * vr(5)) * (vr(6) < 0.5 ? 1 : -1) : 0, chevF: 0.8 + 0.9 * vr(7),
    wid: vary * (0.1 + 0.2 * vr(8)), solid: vary * 0.3 * vr(9) * vr(9), shrink: vary * (0.15 + 0.3 * vr(10)) };
  const amp = plain ? 0 : 0.055 * p.organic * (vary > 0 ? 0.6 + 1.1 * vr(11) * Math.min(1.5, vary) : 1);
  const n3 = vary > 0 ? rimNoise(seed + 73, -4, -2, LBk * 0.4 + 4, 2) : null, n4 = vary > 0 ? rimNoise(seed + 79, -4, -2, LBk * 0.4 + 4, 2) : null;
  const n1 = amp ? rimNoise(seed + 61, -4, -4, LBk * 0.8 + 4, 4) : null, n2 = amp ? rimNoise(seed + 67, -4, -4, LBk * 0.8 + 4, 4) : null;
  let K = pts.map((_, i) => { if (i === 0 || i === n - 1) return 0; const a = T[i - 1], b = T[i + 1]; return (a[0] * b[1] - a[1] * b[0]) / ((S[i + 1] - S[i - 1]) || 1); });
  for (let pass = 0; pass < 2; pass++) { const k2 = K.slice(); for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) { sum += K[j]; c++; } k2[i] = sum / c; } K = k2; }
  const out = [];
  const put = (xs, us, hole, q, sh) => {
    const m = xs.length;
    if (m < 3) return;
    let cxs = 0, cus = 0;
    if (sh < 1) { for (let i = 0; i < m; i++) { cxs += xs[i]; cus += us[i]; } cxs /= m; cus /= m; }
    const c = [];
    let li = 0;
    const bl = Math.min(1, isFinite(q.c1 - q.c0) ? (q.c1 - q.c0) * 0.5 : 1);        // how far from a seam the drawing-in reaches
    const fit = (j, u0, w0) => { const w = Math.min(1, w0), u = clamp(u0, j[0], j[1]); return w <= 0 ? 0 : w * w * (3 - 2 * w) * (j[2] + (u - j[0]) * (j[3] - j[2]) / ((j[1] - j[0]) || 1) - u); };   // (what lies outside the body moves with its edge)
    const sqM = 0.4, sqG = 0.06, sq = d => (sqM - sqG) * (1 - Math.exp(-d / (sqM - sqG)));
    for (let i = 0; i < m; i++) {
      const X0 = sh < 1 ? cxs + (xs[i] - cxs) * sh : xs[i], U0 = sh < 1 ? cus + (us[i] - cus) * sh : us[i];   // (a stripe drawn smaller, about its own middle)
      let xq = X0 - M.lean * U0;
      if (hole) { if (xq > q.c1 - sqM) xq = q.c1 - sqM + sq(xq - (q.c1 - sqM)); if (xq < q.c0 + sqM) xq = q.c0 + sqM - sq(q.c0 + sqM - xq); }
      let u = U0;
      if (q.j0 || q.j1) u += (q.j0 ? fit(q.j0, U0, 1 - (xq - q.c0) / bl) : 0) + (q.j1 ? fit(q.j1, U0, 1 - (q.c1 - xq) / bl) : 0);
      if (q.k < 0.8 && Math.abs(u) > 0.75) u = Math.sign(u) * (0.75 + (Math.abs(u) - 0.75) * q.k);   // a start drawn shorter is flung less far, too
      let sB = (q.base + (xq - q.x0) * q.k + M.lean * u) * k;
      if (vary > 0) {
        const Xs = clamp(sB, -3, LBk + 3) * 0.4, uc = clamp(u, -1.6, 1.6);
        // the bars lean more here, less there (and one way overall); bend into chevrons; the band swells and pinches
        sB += (V.bias + V.lean * n3(Xs, 0.5)) * uc + V.chev * Math.sin(uc * Math.PI * V.chevF);
        u *= 1 + V.wid * n4(Xs, 0.5);
      }
      if (amp) { const X = clamp(sB, -3, LBk + 3) * 0.8, Y = clamp(u, -2.5, 2.5) * 1.4; sB += amp * 1.4 * n1(X, Y); u += amp * n2(X, Y); }
      if (V.flip) u = -u;                                       // the ragged edge on the other side
      const s = sB * B;
      let x, y, tx, ty, hw, kv = 0;
      if (s <= 0) { tx = T[0][0]; ty = T[0][1]; x = pts[0][0] + tx * s; y = pts[0][1] + ty * s; hw = HW[0]; }
      else if (s >= L) { tx = T[n - 1][0]; ty = T[n - 1][1]; x = pts[n - 1][0] + tx * (s - L); y = pts[n - 1][1] + ty * (s - L); hw = HW[n - 1]; }
      else {
        if (S[li] > s) li = 0;
        let lo = li, hi = n - 1;
        if (S[Math.min(n - 1, lo + 8)] >= s) hi = Math.min(n - 1, lo + 8);
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
        li = lo;
        const f = (s - S[lo]) / ((S[hi] - S[lo]) || 1);
        x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f; y = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
        tx = T[lo][0] + (T[hi][0] - T[lo][0]) * f; ty = T[lo][1] + (T[hi][1] - T[lo][1]) * f;
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        hw = HW[lo] + (HW[hi] - HW[lo]) * f; kv = K[lo] + (K[hi] - K[lo]) * f;
      }
      let d = u * 2 * hw;
      if (d * kv > 0) {                                        // the inside of the bend: the centre of the turn is 1 / kv away
        const r = 1 / Math.abs(kv), a = Math.abs(d), soft = 0.45 * r, lim = 0.85 * r;
        if (a > soft) d = Math.sign(d) * (soft + (lim - soft) * (1 - Math.exp(-(a - soft) / (lim - soft))));
      }
      c.push([i ? 'L' : 'M', x - ty * d, y + tx * d]);
    }
    c.band = 1; if (!hole) c.outer = 1;
    return c;
  };
  // one side of a slanted cut kept (Sutherland-Hodgman): keep * (x - lean * u - c) >= 0
  const clipSide = (xs, us, c, keep) => {
    const ox = [], ou = [], m = xs.length;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, fi = keep * (xs[i] - M.lean * us[i] - c), fj = keep * (xs[j] - M.lean * us[j] - c);
      if (fi >= 0) { ox.push(xs[i]); ou.push(us[i]); }
      if ((fi >= 0) !== (fj >= 0)) { const t = fi / (fi - fj); ox.push(xs[i] + (xs[j] - xs[i]) * t); ou.push(us[i] + (us[j] - us[i]) * t); }
    }
    return [ox, ou];
  };
  // (win: only what lies between two places along the stroke, in band widths - used for the stroke crossing itself)
  const emit = (into, win) => {
    for (const q of pieces) {
      const c0 = win ? Math.max(q.c0, q.x0 + (win[0] / k - q.base) / q.k - 0.5) : q.c0, c1 = win ? Math.min(q.c1, q.x0 + (win[1] / k - q.base) / q.k + 0.5) : q.c1;
      if (!(c1 > c0)) continue;
      for (const lp of M.loops) {
        if (lp.hi <= c0 || lp.lo >= c1) continue;
        let xs = lp.x, us = lp.u;
        // only the body is cut at a seam (ink meets ink there, so no line shows); a stripe or a loose streak goes
        // whole to the stretch its middle lies in
        // (the long streaks flung far off the reference's start are left out where a short stroke draws its start shorter)
        if (!lp.main) {
          if (!(lp.mid > c0 && lp.mid <= c1) || (q.k < 0.8 && lp.far > (lp.hole ? 1 : 0.8))) continue;
          let sh = 1;
          if (lp.hole && vary > 0) {
            // some stretches of a band are left solid (their stripes not cut), and every stripe is its own size
            const id = lp.mid * 7.31 + q.c1 * 0.173 + (isFinite(q.c0) ? q.c0 : 0), at = (q.base + (lp.mid - q.x0) * q.k) * k;
            if (rand01(id, seed + 137) < V.solid * (1 + n3(clamp(at, -3, LBk + 3) * 0.4, 1.5))) continue;
            sh = 1 - V.shrink * rand01(id, seed + 139);
          }
          const c = put(xs, us, lp.hole, q, sh);
          if (c) into.push(c);
          continue;
        }
        if (lp.lo < c0) [xs, us] = clipSide(xs, us, c0, 1);
        if (lp.hi > c1) [xs, us] = clipSide(xs, us, c1, -1);
        const c = put(xs, us, lp.hole, q, 1);
        if (c) into.push(c);
      }
    }
  };
  emit(out, null);
  // Where the stroke crosses itself one pass lies over the other, turn and turn about along the stroke (the later
  // pass over at the first crossing). For each crossing the upper pass's own ink and cover, and the lower pass's
  // cover, are handed on: whoever outlines the band clears a gap round the upper pass and puts it back alone.
  const bridges = [];
  selfCrossings(pts, S, B).forEach((x, i) => {
    const hwin = clamp((x.s2 - x.s1) / 2 - 0.3 * B, 0.7 * B, 1.8 * B) / B, up = (i % 2 === 0 ? x.s2 : x.s1) / B, lo = (i % 2 === 0 ? x.s1 : x.s2) / B;
    const U = [], Lw = [];
    emit(U, [up - hwin, up + hwin]); emit(Lw, [lo - hwin, lo + hwin]);
    if (U.length && Lw.length) bridges.push({ ink: U, cover: U.filter(c => c.outer), low: Lw.filter(c => c.outer), x: x.x, y: x.y, r: Math.min(1.2, hwin + 0.2) * B });
  });
  if (out.length && bridges.length) out[0].bridges = bridges;
  if (out.length) out[0].spine = pts;                          // the centre line, for whoever needs to know where along the band something is
  return out;
}
// The loop reference's spine (_test/ribseeds/spine_mass.py): stretches of it where the body lies alone, unrolled
// along their own centre line. That drawing is not closed shapes (its spines are drawn across one another), so what
// is kept is the pen line itself, as thin ink (`loops`: outlines of the line, strip units = body widths), and what
// the body covers (`cover`). The long spines are on the +u side; a strip with `tail` ends in the reference's comb tail.
let spineMassCache = null;
function spineMass() {
  const M = RSEEDS().spineMass;
  if (!M || !M.length) return null;
  if (spineMassCache && spineMassCache.src === M) return spineMassCache.strips;
  const unpack = (flat, hole) => {
    const n = flat.length >> 1, x = new Float64Array(n), u = new Float64Array(n);
    let lo = Infinity, hi = -Infinity, ulo = Infinity, uhi = -Infinity;
    for (let i = 0; i < n; i++) { x[i] = flat[2 * i]; u[i] = flat[2 * i + 1]; if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; if (u[i] < ulo) ulo = u[i]; if (u[i] > uhi) uhi = u[i]; }
    return { hole, x, u, n, lo, hi, size: Math.max(hi - lo, uhi - ulo) };
  };
  const strips = M.map(st => ({ len: st.len, tail: !!st.tail, loops: st.loops.map(l => unpack(l.p, !!l.h)), cover: (st.cover || []).map(c => unpack(c, false)) }));
  // how far the spines reach, along each strip (per tenth of a body width): a stretch is best cut where they are short
  for (const st of strips) {
    const R = new Float32Array(Math.ceil(st.len * 10) + 1);
    for (const lp of st.loops) for (let i = 0; i < lp.n; i++) { const k = clamp(Math.round(lp.x[i] * 10), 0, R.length - 1); if (lp.u[i] > R[k]) R[k] = lp.u[i]; }
    st.shortAt = x => { for (let k = Math.round((x - 0.45) * 10); k <= Math.round((x + 0.45) * 10); k++) if (k >= 0 && k < R.length && R[k] > 0.85) return false; return true; };
    st.shorts = []; for (let x = 0.5; x < st.len - 0.5; x += 0.1) if (st.shortAt(x)) st.shorts.push(x);
  }
  spineMassCache = { src: M, strips };
  return strips;
}
// The spine laid along a stroke. No two strokes take the same piece of the reference the same way: the seed picks
// the stretch, its pace along the stroke, where the body swells, how long the spines are from place to place and
// which way they sweep, and how restless the line is. The spines grow on the outside of the stroke's bend (as the
// reference's do); a straight stroke hangs them downward. A free end comes to a point, or (the stroke's end, about
// two strokes in three) runs out into the reference's comb tail; an end inside another stroke just grows out of it.
// Returns the pen line as contours marked .band and .pen (ink that is the line itself, not a shape to outline);
// the first one carries .cover (what the body hides) and .spine (the centre line).
function spineLay(pts, S, T, HW, B, p, seed) {
  const strips = spineMass(), n = pts.length, L = S[n - 1], LB = L / B, plain = p.phase >= 0, vary = plain ? 0 : (p.vary ?? 1);
  const rnd = j => rand01(j * 2.39 + 0.11, seed + 211), sm = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const j0 = !!(p.jn && p.jn[0]), j1 = !!(p.jn && p.jn[1]);
  // which stretch of the reference: any the stroke is not too long for (drawn as it is: the first); else the longest
  const fits = strips.filter(st => LB <= st.len * 1.35), longest = strips.reduce((a, b) => (b.len > a.len ? b : a));
  const M = plain ? strips[0] : fits.length ? fits[Math.floor(rnd(1) * fits.length) % fits.length] : longest;
  // the stretch (or, for a stroke longer than the reference, a chain of stretches meeting at pinched waists)
  let pace = plain ? 1 : clamp(1 + vary * 0.4 * (rnd(3) - 0.5), 0.78, 1.3), span = LB / pace;
  // (a stroke a little longer than the reference is drawn out rather than made of two stretches)
  if (span > M.len * 0.95 && LB / (M.len * 0.95) <= 1.4) { pace = LB / (M.len * (plain ? 1 : 0.95)); span = LB / pace; }
  const nP = Math.max(1, Math.ceil(span / (M.len * 0.96))), each = span / nP;
  const useTail = M.tail && !j1 && (plain ? span >= M.len * 0.98 : p.tail > 0 && rnd(2) < 0.66);
  let pieces = null;
  const pickShort = (ok, salt) => { const L0 = M.shorts.filter(ok); return L0.length ? L0[Math.floor(rnd(salt) * L0.length) % L0.length] : null; };
  if (nP === 1 && vary > 0 && span > 5 && rnd(12) < 0.55 * Math.min(1, vary)) {
    // A long stroke is, about half the time, two stretches of the reference in an order of their own, meeting at a
    // waist - otherwise every long stroke would be the same run of vertebrae. Both are cut where the spines are short.
    const len2 = clamp(span * (0.3 + 0.25 * rnd(13)), 1.8, Math.min(4.6, span - 1.8)), len1 = span - len2;
    const a2 = useTail ? M.len - len2 : pickShort(x => x + len2 <= M.len - 0.2, 14), b1 = pickShort(x => x >= len1 + 0.1 && (a2 === null || Math.abs(x - a2) > 0.8), 15);
    if (a2 !== null && b1 !== null && M.shortAt(a2) && len1 <= M.len)
      pieces = [{ x0: b1 - len1, len: len1, base: 0, rev: false }, { x0: a2, len: len2, base: len1, rev: false }];
  }
  if (!pieces && nP === 1) {
    const len = Math.min(span, M.len), room = Math.max(0, M.len - len);
    let x0 = useTail ? room : plain ? clamp(p.phase, 0, 1) * room : rnd(10) * Math.max(0, room - (M.tail ? 2.2 : 0));
    // (a free end that is not the comb tail is cut where the spines are short, so it comes to a clean point)
    if (!plain && !useTail && !j1) { const b = pickShort(x => x >= len && x <= M.len - 1.5, 16); if (b !== null) x0 = b - len; }
    // (a stretch that does not end in the tail may be laid the other way round: its ribs then lean the other way)
    pieces = [{ x0, len, base: 0, rev: vary > 0 && !useTail && M.shortAt(x0 + 0.3) && rnd(20) < 0.4 }];
  }
  if (!pieces) {
    // A stroke longer than the reference: a chain of stretches, each of its own length (3.5 to 6 body widths) and
    // from any part of any strip, meeting at waists. Of a few places the seed offers for each, the one whose two
    // ends fall where the spines are shortest is taken, so the waists stay clean.
    pieces = [];
    const k = Math.max(2, Math.round(span / 4.6)), cuts = [0];
    for (let i = 1; i < k; i++) cuts.push((i + (plain ? 0 : 0.5 * (rnd(30 + i) - 0.5))) * span / k);
    cuts.push(span);
    for (let i = 0; i < k; i++) {
      const last = i === k - 1, len0 = cuts[i + 1] - cuts[i];
      let best = null, score = -1;
      for (let t = 0; t < (plain ? 1 : 8); t++) {
        const St = last && useTail ? M : plain ? strips[0] : strips[Math.floor(rnd(40 + i * 9 + t) * strips.length) % strips.length], len = Math.min(len0, St.len);
        const room = Math.max(0, St.len - len), x0 = last && useTail ? room : plain ? 0 : rnd(50 + i * 9 + t) * Math.max(0, room - (St.tail ? 2.2 : 0));
        const sc = (St.shortAt(x0) ? 1 : 0) + (last && useTail ? 1 : St.shortAt(x0 + len) ? 1 : 0) + 0.01 * rnd(60 + i * 9 + t);
        if (sc > score) { score = sc; best = { M: St, x0, len, base: cuts[i], rev: false }; }
        if (last && useTail) break;
      }
      pieces.push(best);
    }
  }
  for (const q of pieces) if (!q.M) q.M = M;
  const joints = pieces.slice(1).map(q => q.base * pace);
  // the spines' side: the outside of the bend
  let turn = 0, down = 0;
  for (let i = 1; i < n; i++) { turn += T[i - 1][0] * T[i][1] - T[i - 1][1] * T[i][0]; down += T[i][0]; }
  let side = Math.abs(turn) > 0.25 ? (turn < 0 ? 1 : -1) : down >= 0 ? 1 : -1;
  if (p.side === 'left') side = -1; else if (p.side === 'right') side = 1;
  const V = { wid: vary * (0.1 + 0.22 * rnd(4)), reach: vary * (0.3 + 0.4 * rnd(5)), sweep: vary * 0.3 * (rnd(6) * 2 - 1), drift: vary * (0.2 + 0.45 * rnd(7)),
    lean: vary * 0.25 * (rnd(8) * 2 - 1), long: (p.claws / 0.72) * (plain ? 1 : 0.8 + 0.5 * rnd(9) * Math.min(1, vary)) };
  const amp = plain ? 0 : 0.03 * p.organic * (0.5 + 1.2 * rnd(11) * Math.min(1.5, vary || 1));
  const NZ = (k, f) => rimNoise(seed + k, -4, -4, LB * f + 4, 4);
  const n1 = amp ? NZ(261, 0.8) : null, n2 = amp ? NZ(267, 0.8) : null, n3 = vary > 0 ? NZ(273, 0.5) : null, n4 = vary > 0 ? NZ(279, 0.4) : null, n5 = vary > 0 ? NZ(283, 0.3) : null;
  let K = pts.map((_, i) => { if (i === 0 || i === n - 1) return 0; const a = T[i - 1], b = T[i + 1]; return (a[0] * b[1] - a[1] * b[0]) / ((S[i + 1] - S[i - 1]) || 1); });
  for (let pass = 0; pass < 2; pass++) { const k2 = K.slice(); for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) { sum += K[j]; c++; } k2[i] = sum / c; } K = k2; }
  { const k2 = K.slice(); for (let i = 0; i < n; i++) { let m = K[i]; for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) if (Math.abs(K[j]) > Math.abs(m)) m = K[j]; k2[i] = m; } K = k2; }   // (the tightest turn nearby: a corner's apex is not underestimated)
  const EDGE = 0.42;                                           // where the body ends and the spines begin, body widths from the centre
  const lay = (xs, us, q, tag) => {
    const m = xs.length;
    if (m < 3) return null;
    const c = [];
    let li = 0;
    for (let i = 0; i < m; i++) {
      let sB = (q.base + (q.rev ? q.x0 + q.len - xs[i] : xs[i] - q.x0)) * pace, u = us[i];
      let sAt = sB;                                            // where along the stroke this point sits before it is leaned or swept
      if (vary > 0) {
        const Xs = clamp(sB, -3, LB + 3);
        sB += V.drift * n5(Xs * 0.3, 0.5); sAt = sB;                                  // vertebrae closer here, wider there
        sB += V.lean * clamp(u, -1.5, 2);                                             // the ribs lean
        u *= 1 + V.wid * n4(Xs * 0.4, 0.5);                                           // the body swells and thins
      }
      if (u > EDGE) {                                          // the spines: longer here, shorter there, and swept along the stroke
        const o = u - EDGE, g = clamp(V.long * (1 + (vary > 0 ? V.reach * n3(clamp(sB, -3, LB + 3) * 0.5, 0.5) : 0)), 0.3, Math.max(1.45, p.claws / 0.72));
        if (vary > 0) sB += V.sweep * 0.7 * o * Math.min(o, 1);
        u = EDGE + o * g;
      }
      if (amp) { const X = clamp(sB, -3, LB + 3) * 0.8, Y = clamp(u, -2.5, 2.5) * 1.4; sB += amp * 1.4 * n1(X, Y); u += amp * n2(X, Y); }
      // ends and waists: a free end comes to a point, two stretches meet at a narrow waist
      if (!plain) {
        let w = 1;
        if (!j0) w *= Math.pow(sm(sAt / 0.6), 0.7);
        if (!j1 && !useTail) w *= Math.pow(sm((LB - sAt) / 0.6), 0.7);
        for (const jt of joints) { const d = Math.abs(sAt - jt) / 0.5; if (d < 1) w *= 0.45 + 0.55 * sm(d); }
        // (the spines shorten faster than the body narrows, so an end is a neat point, not a broom of long lines)
        u = u > EDGE ? (EDGE + (u - EDGE) * w * w) * Math.max(0.02, w) : u * Math.max(0.02, w);
      }
      u *= side;
      // (nothing is flung past a free end: what would land beyond it stays at the point)
      const s = clamp(sB, j0 || plain ? -0.5 : -0.04, j1 || useTail || plain ? LB + 0.5 : LB + 0.04) * B;
      let x, y, tx, ty, hw, kv = 0;
      if (s <= 0) { tx = T[0][0]; ty = T[0][1]; x = pts[0][0] + tx * s; y = pts[0][1] + ty * s; hw = HW[0]; }
      else if (s >= L) { tx = T[n - 1][0]; ty = T[n - 1][1]; x = pts[n - 1][0] + tx * (s - L); y = pts[n - 1][1] + ty * (s - L); hw = HW[n - 1]; }
      else {
        if (S[li] > s) li = 0;
        let lo = li, hi = n - 1;
        if (S[Math.min(n - 1, lo + 8)] >= s) hi = Math.min(n - 1, lo + 8);
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
        li = lo;
        const f = (s - S[lo]) / ((S[hi] - S[lo]) || 1);
        x = pts[lo][0] + (pts[hi][0] - pts[lo][0]) * f; y = pts[lo][1] + (pts[hi][1] - pts[lo][1]) * f;
        tx = T[lo][0] + (T[hi][0] - T[lo][0]) * f; ty = T[lo][1] + (T[hi][1] - T[lo][1]) * f;
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        hw = HW[lo] + (HW[hi] - HW[lo]) * f; kv = K[lo] + (K[hi] - K[lo]) * f;
      }
      let d = u * 2 * hw;
      if (d * kv > 0) {
        // The inside of a bend: everything on that side is drawn in toward the centre line by one factor, so that
        // its farthest reach (the spines' tips, if the spines are on that side) stays short of the centre of the
        // turn. Lines keep their order and their spacing: nothing folds over, nothing piles up into a black knot.
        const r = 1 / Math.abs(kv), reach = (Math.sign(d) === side ? 2.4 : 0.65) * 2 * hw;
        d *= Math.min(1, 0.85 * r / reach);
      }
      c.push([i ? 'L' : 'M', x - ty * d, y + tx * d]);
    }
    c[tag] = 1;
    return c;
  };
  const clipX = (xs, us, cx, keep) => {                        // one side of a cut straight across kept
    const ox = [], ou = [], m = xs.length;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m, fi = keep * (xs[i] - cx), fj = keep * (xs[j] - cx);
      if (fi >= 0) { ox.push(xs[i]); ou.push(us[i]); }
      if ((fi >= 0) !== (fj >= 0)) { const t = fi / (fi - fj); ox.push(cx); ou.push(us[i] + (us[j] - us[i]) * t); }
    }
    // The cut leaves edges running along it. Laid on the stroke the cut is a curve, not a straight line, so those
    // edges are given points at fixed places across (the same places for every edge: edges lying on each other
    // then still cancel exactly, and no sliver of ink is left along the cut).
    const rx = [], ru = [], G = 0.03, k = ox.length;
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      rx.push(ox[i]); ru.push(ou[i]);
      if (ox[i] === cx && ox[j] === cx && Math.abs(ou[j] - ou[i]) > G) {
        const a = ou[i], b = ou[j];
        if (b > a) for (let g = Math.floor(a / G) + 1; g * G < b; g++) { rx.push(cx); ru.push(g * G); }
        else for (let g = Math.ceil(a / G) - 1; g * G > b; g--) { rx.push(cx); ru.push(g * G); }
      }
    }
    return [rx, ru];
  };
  // Detail no one can see is not laid: on a thin stroke (or a very long one) loops too small to show are left out
  // and the rest are drawn with fewer points. (B is in em: a body 0.25 em wide or more keeps everything.)
  const thinStep = clamp(Math.round(0.25 / B), 1, 10), longStep = Math.ceil(span * 1500 / 60000), step = Math.max(thinStep, longStep), minSize = Math.max(step > 1 ? 0.012 * step / Math.max(B, 0.02) / thinStep * (thinStep > 1 ? 1 : 0.5) : 0, B < 0.4 ? 0.045 / Math.max(B, 0.02) - 0.1 : 0);   // (a thin body keeps only its larger shapes: drawn in full it would close up into a black bar)
  const fewer = lp => { const m = Math.max(3, Math.ceil(lp.n / step)), x = new Float64Array(m), u = new Float64Array(m); for (let i = 0; i < m; i++) { const k = Math.min(lp.n - 1, i * step); x[i] = lp.x[k]; u[i] = lp.u[k]; } return [x, u]; };
  const each1 = (key, tag, into, list) => {
    for (const q of list || pieces) for (const lp of q.M[key]) {
      const a = q.ca ?? q.x0, b = q.cb ?? q.x0 + q.len;
      if (lp.hi <= a || lp.lo >= b || lp.size < minSize) continue;
      let xs = lp.x, us = lp.u;
      if (step > 1 && lp.n > 12) [xs, us] = fewer(lp);
      if (lp.lo < a) [xs, us] = clipX(xs, us, a, 1);
      if (lp.hi > b) [xs, us] = clipX(xs, us, b, -1);
      const c = lay(xs, us, q, tag);
      if (c) into.push(c);
    }
  };
  const out = [], cover = [];
  each1('loops', 'pen', out);
  each1('cover', 'outer', cover);
  for (const c of out) c.band = 1;
  // The stroke crossing itself (see bandLay): for each crossing, the upper pass's own lines and cover, and the lower's cover.
  const windowed = (w0, w1) => pieces.map(q => {
    const t0 = w0 / pace - q.base, t1 = w1 / pace - q.base, a = q.rev ? q.x0 + q.len - t1 : q.x0 + t0, b = q.rev ? q.x0 + q.len - t0 : q.x0 + t1;
    const ca = Math.max(q.x0, a - 0.4), cb = Math.min(q.x0 + q.len, b + 0.4);
    return cb > ca ? { ...q, ca, cb } : null;
  }).filter(Boolean);
  const bridges = [];
  selfCrossings(pts, S, B).forEach((x, i) => {
    const hwin = clamp((x.s2 - x.s1) / 2 - 0.3 * B, 0.7 * B, 1.8 * B) / B, up = (i % 2 === 0 ? x.s2 : x.s1) / B, lo = (i % 2 === 0 ? x.s1 : x.s2) / B;
    const U = [], Uc = [], Lc = [], wu = windowed(up - hwin, up + hwin), wl = windowed(lo - hwin, lo + hwin);
    each1('loops', 'pen', U, wu); each1('cover', 'outer', Uc, wu); each1('cover', 'outer', Lc, wl);
    if (U.length && Uc.length && Lc.length) bridges.push({ ink: U, cover: Uc, low: Lc, x: x.x, y: x.y, r: Math.min(1.2, hwin + 0.2) * B });
  });
  if (out.length) { out[0].cover = cover; out[0].spine = pts; if (bridges.length) out[0].bridges = bridges; }
  return out;
}
// Signed distance to a closed polygon given as flat [x0, y0, x1, y1, ...]: + inside.
function polySd(x, y, P) {
  let d = Infinity, inside = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const ax = P[j], ay = P[j + 1], bx = P[i], by = P[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-12;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1), ex = x - ax - dx * t, ey = y - ay - dy * t;
    d = Math.min(d, ex * ex + ey * ey);
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside ? Math.sqrt(d) : -Math.sqrt(d);
}
// Signed distance to a claw: a centre line with a half width at every point (+ inside).
function clawSd(x, y, C) {
  if (x < C.bx0 || x > C.bx1 || y < C.by0 || y > C.by1) return -Infinity;
  let best = -Infinity;
  for (let m = 1; m < C.n; m++) {
    const ax = C.px[m - 1], ay = C.py[m - 1], dx = C.px[m] - ax, dy = C.py[m] - ay, l2 = dx * dx + dy * dy || 1e-12;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1), d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    best = Math.max(best, C.hw[m - 1] + (C.hw[m] - C.hw[m - 1]) * t - d);
  }
  return best;
}
// While a stroke is being drawn the app says so (setQuick): a stroke not yet known is then worked out on a coarse grid,
// and the fine one is made once the pen lifts. Strokes already finished keep their fine ink.
let QUICK = false;
function setQuick(v) { QUICK = !!v; }
// A field provider (rib-gpu.js: the graphics card) may fill ribInk's grid in place of the loop that does it here:
// setRibField(fn), fn(job) -> true once it has written job.F. With none set, or when it returns anything else, the loop runs.
let RIB_FIELD = null;
function setRibField(fn) { RIB_FIELD = typeof fn === 'function' ? fn : null; }
function ribInk(path, p, w, seed) {
  if (typeof document === 'undefined' || path.pts.length < 2) return [];
  let key = ((RSEEDS().spineMass || []).length) + ':' + RSEEDS().claws.length + ':' + (RSEEDS().stripes || []).length + ':' + ((RSEEDS().bandMass || {}).len || 0) + ':' + seed + ':' + CUR.deal + ':' + w.toFixed(5) + ':' + JSON.stringify(p) + ':';
  { let h = 0; path.pts.forEach((q, i) => { h = (h * 31 + Math.round(q[0] * 4096) * 7 + Math.round(q[1] * 4096) + Math.round((path.pr[i] || 1) * 64)) | 0; }); key += h + ':' + path.pts.length; }
  const hitKey = ribCache.has(key) ? key : QUICK && ribCache.has(key + ':q') ? key + ':q' : null, hit = hitKey && ribCache.get(hitKey);
  if (hit) { ribCache.delete(hitKey); ribCache.set(hitKey, hit); return hit; }
  const quick = QUICK;
  const B = Math.max(0.02, w * p.size), hw0 = B / 2, bands = p.style === 'bands';
  // stations along the stroke, lightly smoothed so the normals do not flicker with the hand
  const R = resample(path, B * 0.04);
  let pts = R.pts.map(q => q.slice());
  for (let pass = 0; pass < 3; pass++) pts = pts.map((q, i) => i === 0 || i === pts.length - 1 ? q : [(pts[i - 1][0] + 2 * q[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * q[1] + pts[i + 1][1]) / 4]);
  const n = pts.length;
  if (n < 2) return [];
  const S = lengths(pts), L = S[n - 1];
  if (L < B * 0.05) return [];
  const T = pts.map((q, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  // width: the hand's pressure, a short rounded head and a long narrowing tail (so the tail turns into a comb)
  const sm = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const tailLen = Math.min(L * 0.4, B * 2.5) * p.tail, headLen = Math.min(L * 0.15, B * 0.6);
  const HW = pts.map((_, i) => hw0 * (R.pr[i] || 1) * (0.45 + 0.55 * sm(S[i] / (headLen || 1))) * (p.tail > 0 && !bands ? 0.14 + 0.86 * sm((L - S[i]) / (tailLen || 1)) : bands ? (bandMass() ? 1 : (0.75 + 0.25 * sm((L - S[i]) / (B * 0.8))) * (p.fray > 0 ? 0.3 + 0.7 * sm(S[i] / (B * p.fray * 1.4)) : 1)) : 1));   // a band keeps its width, rounding off at the end and narrowing to a point where it starts
  if (p.style === 'spines' && spineMass()) {                    // the spine is the reference's own pen line, laid along the stroke
    // A spine cannot turn a corner sharper than its own body: the line it is laid along is rounded over about a
    // third of a body width (ends stay put), so a zigzag becomes a wave instead of folding the body over itself.
    let sp = pts;
    for (let pass = 0; pass < 120; pass++) sp = sp.map((q, i) => i === 0 || i === n - 1 ? q : [(sp[i - 1][0] + 2 * q[0] + sp[i + 1][0]) / 4, (sp[i - 1][1] + 2 * q[1] + sp[i + 1][1]) / 4]);
    const sS = lengths(sp), sT = sp.map((q, i) => { const a = sp[Math.max(0, i - 1)], b = sp[Math.min(n - 1, i + 1)], l = dist(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
    const out = sS[n - 1] < B * 0.05 ? [] : ribProc.lay(pts, S, T, pts.map((_, i) => R.pr[i] || 1), B, p, seed);   // Ribwork procedural (spineLay kept, unused)
    if (quick) {
      ribCache.set(key + ':q', out);
      const qs = [...ribCache.keys()].filter(q => q.endsWith(':q'));
      for (let i = 0; i < qs.length - 4; i++) ribCache.delete(qs[i]);
    } else ribCache.set(key, out);
    while (ribCache.size > 90) ribCache.delete(ribCache.keys().next().value);
    return out;
  }
  if (bands && bandMass()) {                                   // the band is the reference's own ink, laid along the stroke
    const out = bandLay(pts, S, T, HW, B, p, seed);
    if (ribCache.size > 60) ribCache.clear();
    ribCache.set(key, out);
    return out;
  }
  // rib phase: one rib per `spacing` body widths of the local width, so a narrow stretch packs its ribs tighter
  const PH = [0];
  for (let i = 1; i < n; i++) PH.push(PH[i - 1] + (S[i] - S[i - 1]) / (p.spacing * 2 * Math.max(HW[i - 1], hw0 * 0.35)));   // (never so tight the bars run together)
  // Which side the claws grow on: the outside of the bend, read from the stroke's own curvature (smoothed over about a
  // body width). On a straight run the side last used carries on; a stroke with no bend at all hangs them downward.
  let K = pts.map((_, i) => { if (i === 0 || i === n - 1) return 0; const a = T[i - 1], b = T[i + 1], ds = S[i + 1] - S[i - 1] || 1; return (a[0] * b[1] - a[1] * b[0]) / ds; });
  const win = Math.max(1, Math.round(B / (B * 0.04)));
  for (let pass = 0; pass < 3; pass++) { const k2 = K.slice(); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) { s += K[j]; c++; } k2[i] = s / c; } K = k2; }
  let A = K.map(k => clamp(-k * B * 3, -1, 1));             // + : the claws are on the +normal side
  let last = 0;
  for (const a of A) if (Math.abs(a) > 0.2) { last = Math.sign(a); break; }
  if (!last) { const ny = T.reduce((s, t) => s + t[0], 0); last = ny >= 0 ? 1 : -1; }   // normal (-ty, tx): +side points down when heading right
  if (p.side === 'left') A = A.map(() => -1); else if (p.side === 'right') A = A.map(() => 1);
  else A = A.map(a => { if (Math.abs(a) > 0.2) last = Math.sign(a); return Math.abs(a) > 0.2 ? a : last * Math.max(0.6, Math.abs(a)); });
  for (let pass = 0; pass < 2; pass++) { const a2 = A.slice(); for (let i = 1; i < n - 1; i++) a2[i] = (A[i - 1] + 2 * A[i] + A[i + 1]) / 4; A = a2; }
  // the grid: fine enough for a rib to be several cells across, bounded so a long stroke stays quick
  // how far out from the centre line the ink can reach, in half widths: the reference's claws (Claw, Mixed) hang about
  // two body widths past the edge, so the field reaches twice as far for them as for the sharp arcs
  const uMax = 1 + (p.style === 'claws' || p.style === 'mixed' ? 3.2 : 2) * p.claws + 0.5, reach = hw0 * 1.3 * uMax;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  x0 -= reach; y0 -= reach; x1 += reach; y1 += reach;
  const lineBand = false;
  let cs = B / (quick ? (lineBand ? 45 : 20) : lineBand ? 170 : 70);
  while ((x1 - x0) * (y1 - y0) / (cs * cs) > (quick ? (lineBand ? 1.5e5 : 6e4) : lineBand ? 2.6e6 : 1.4e6)) cs *= 1.12;
  const GW = Math.ceil((x1 - x0) / cs) + 1, GH = Math.ceil((y1 - y0) / cs) + 1, N = GW * GH;
  const BEST = new Float32Array(N).fill(Infinity), SS = new Float32Array(N), DD = new Float32Array(N), FI = new Float32Array(N);
  // nearest point of the centre line for every cell within reach
  const stp = Math.max(1, Math.round(B * 0.12 / (B * 0.04)));
  let neared = false;
  const near = () => {                                         // (run when the field is worked out here: a field provider finds the nearest points itself)
  if (neared) return;
  neared = true;
  for (let i = 0; i < n - 1; i += stp) {
    const j = Math.min(n - 1, i + stp), a = pts[i], b = pts[j], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, l = Math.sqrt(l2) || 1e-9;
    const rr = Math.max(HW[i], HW[j], hw0 * 0.5) * uMax * 1.05, first = i === 0, lastSeg = j === n - 1;
    const ca = Math.max(0, Math.floor((Math.min(a[0], b[0]) - rr - x0) / cs)), cb = Math.min(GW - 1, Math.ceil((Math.max(a[0], b[0]) + rr - x0) / cs));
    const ra = Math.max(0, Math.floor((Math.min(a[1], b[1]) - rr - y0) / cs)), rb = Math.min(GH - 1, Math.ceil((Math.max(a[1], b[1]) + rr - y0) / cs));
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
      const X = x0 + c * cs, Y = y0 + r * cs;
      let t = l2 ? ((X - a[0]) * dx + (Y - a[1]) * dy) / l2 : 0;
      t = clamp(t, first ? -rr / l : 0, lastSeg ? 1 + rr / l : 1);
      const px = a[0] + dx * t, py = a[1] + dy * t, dd = Math.hypot(X - px, Y - py), k = r * GW + c;
      if (dd >= BEST[k] || dd > rr) continue;
      BEST[k] = dd; SS[k] = S[i] + (S[j] - S[i]) * t; DD[k] = ((X - a[0]) * -dy + (Y - a[1]) * dx >= 0 ? dd : -dd); FI[k] = i + (j - i) * t;
    }
  }
  };
  // smooth noise in the stroke frame (s in fifths of a body width, u in thirds of the half width)
  const NX0 = -uMax * 6, NX1 = L / (B * 0.2) + uMax * 6, NY = uMax * 3 + 2;
  const nzA = rimNoise(seed + 11, NX0, -NY, NX1, NY), nzB = rimNoise(seed + 23, NX0 * 2, -NY * 2, NX1 * 2, NY * 2), nzC = rimNoise(seed + 37, NX0 * 3, -NY * 3, NX1 * 3, NY * 3), nzD = rimNoise(seed + 53, NX0 * 7, -NY * 7, NX1 * 7, NY * 7);
  const TY = T.map(t => t[1]);
  const at = (V, f) => { const i = clamp(Math.floor(f), 0, n - 1), j = Math.min(n - 1, i + 1), u = clamp(f - i, 0, 1); return V[i] + (V[j] - V[i]) * u; };
  const rnd = (k, salt) => rand01(k * 1.618 + salt * 7.31, seed);
  // A tail that has narrowed to a comb ends in two long hooks, carrying on the way the tail was going, one curling
  // a little more than the other, both bending as the stroke was bending at its end.
  const hooks = [];
  if (!bands && p.tail > 0 && HW[n - 1] < hw0 * 0.5 && p.claws > 0) {
    // the comb stops where the tail gets too thin to hold bars; the hooks grow from there and reach past the stroke's end
    let iz = n - 1;
    while (iz > 0 && HW[iz] < hw0 * 0.3) iz--;
    const E = pts[iz], te = T[iz], ke = K[iz] || 0, rest = L - S[iz];
    // The reference's own end hooks (rib-seeds.js hooks, _test/ribseeds/extract_hooks.py: the tail end's and the left
    // lobe's hooks and the long sickles of the fringe): each hook here takes one for its curve, its length and its taper
    // to a point, at the reference's weight (the claws' width rule) - not two even hairlines bent by a formula (user:
    // "the hooks on the end needs more weight and more seeds"). Two hooks, a third now and then, as the reference's tail has.
    const hookLib = (RSEEDS().hooks || []).length ? RSEEDS().hooks : null;
    const setHooks = [[1, 0.75, 0.35], [-1, 0.5, 0.7]].concat(rnd(7, 91) < 0.5 ? [[1, 0.55, 0.5]] : []);
    setHooks.forEach(([side, len, turn], hi) => {
      let ang = Math.atan2(te[1], te[0]) + side * (0.18 + 0.1 * hi), x = E[0] - te[1] * side * hw0 * 0.12, y = E[1] + te[0] * side * hw0 * 0.12;
      const hp = [[x, y]], hwH = [];
      if (hookLib) {
        const sd = hookLib[dealSeed(hookLib, 'rib.hooks', hi)];
        const Lh = sd.len * B * (0.9 + 0.4 * p.claws) * (hi === 2 ? 0.7 : 1), c = Math.cos(ang), sn = Math.sin(ang);
        let qx = -sn * side, qy = c * side;                                 // which way it curls: as the stroke was turning at its end
        if (ke) { const sg = Math.sign(-ke); qx = -sn * sg; qy = c * sg; }
        hp.length = 0;
        sd.pts.forEach(([u, v], m) => {
          hp.push([x + c * u * Lh + qx * v * Lh, y + sn * u * Lh + qy * v * Lh]);
          const tt = m / (sd.pts.length - 1);
          hwH.push(Math.max(0.009 * B * (1 - 0.9 * tt), 0.55 * sd.w[m] * B * (tt > 0.8 ? Math.pow((1 - tt) / 0.2, 0.7) : 1)));
        });
      } else {
        const L0 = rest + len * B * (0.6 + 0.6 * p.claws), stepH = L0 / 14, bend = ke * B * 2 || 0;
        for (let m = 0; m < 14; m++) { ang += (bend * 0.15 + turn * Math.sign(-ke || 1) * 0.08); x += Math.cos(ang) * stepH; y += Math.sin(ang) * stepH; hp.push([x, y]); }
        for (let m = 0; m < hp.length; m++) hwH.push(B * (0.03 - 0.012 * m / (hp.length - 1)));
      }
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const [hx, hy] of hp) { bx0 = Math.min(bx0, hx); bx1 = Math.max(bx1, hx); by0 = Math.min(by0, hy); by1 = Math.max(by1, hy); }
      const mg = B * 0.06;
      hooks.push({ pts: hp, hw: hwH, bx0: bx0 - mg, bx1: bx1 + mg, by0: by0 - mg, by1: by1 + mg });
    });
  }
  const hookSd = k => {                                        // the tail's long end hooks
    let best = -Infinity;
    if (!hooks.length) return best;
    const X0 = x0 + (k % GW) * cs, Y0 = y0 + Math.floor(k / GW) * cs;
    for (const hk of hooks) {
      if (X0 < hk.bx0 || X0 > hk.bx1 || Y0 < hk.by0 || Y0 > hk.by1) continue;
      let bd = Infinity, bt = 0;
      for (let m = 1; m < hk.pts.length; m++) {
        const A0 = hk.pts[m - 1], B0 = hk.pts[m], dx = B0[0] - A0[0], dy = B0[1] - A0[1], l2 = dx * dx + dy * dy || 1e-12;
        const tt = clamp(((X0 - A0[0]) * dx + (Y0 - A0[1]) * dy) / l2, 0, 1), dd = Math.hypot(X0 - A0[0] - dx * tt, Y0 - A0[1] - dy * tt);
        if (dd < bd) { bd = dd; bt = (m - 1 + tt) / (hk.pts.length - 1); }
      }
      const fh = bt * (hk.hw.length - 1), ih = Math.min(hk.hw.length - 2, Math.floor(fh));
      best = Math.max(best, hk.hw[ih] + (hk.hw[ih + 1] - hk.hw[ih]) * (fh - ih) - bd);
    }
    return best;
  };
  const F = new Float32Array(N);
  const coreW = p.core;
  // ---- the band style: one lumpy body; the reference band's own stripes (chopped by _test/ribseeds/extract_band.py)
  // two or three across, leaning as they lean there; where the stroke starts the body frays into streaks along it
  // (only the bar-sized stripes: the specks and slivers in the library read as scratches, not stripes)
  const SDb = RSEEDS(), stripeList = SDb.stripes || [], stripePolys = stripeList.map(c => c.pts.flat());
  const stripeMemo = new Map();
  const stripeAt = (id, m, j) => {
    let T0 = stripeMemo.get(id);
    if (T0 !== undefined) return T0;
    T0 = null;
    if (rnd(id, 51) <= p.stripes * (m === 2 ? 0.4 : 1)) {
      const pick = dealSeed(stripeList, 'rib.stripes', id), S0 = stripeList[pick], th = Math.abs(S0.tilt) * p.lean;   // one lean for the whole band
      T0 = { S0, pick, half: clamp(S0.len, 0.3, 1.2) * B * 1.05 * (0.8 + 0.4 * rnd(id, 53)), th, open: rnd(id, 57) < 0.4,
        uc: m === 0 ? -0.6 + 0.45 * rnd(id, 55) : m === 1 ? 0.15 + 0.45 * rnd(id, 55) : -0.2 + 0.4 * rnd(id, 55),
        ph: j + m / 3 + 0.3 * (rnd(id, 54) - 0.5) };
    }
    stripeMemo.set(id, T0);
    return T0;
  };
  const bandSd = (s, u, hw, phi, nA, nB, nD) => {
    const spW = p.spacing * 2 * hw;
    // the start: a long wedge where the stripes stretch out along the stroke into streaks (1 at the start, 0 past it)
    const fh = p.fray > 0 ? 1 - sm(s / (B * p.fray * 1.5)) : 0;
    // ragged on the left of the way it was drawn, long and clean on the right (as the reference band is)
    const rag = u < 0 ? 1 : 0.25;
    let sd = (1 + p.organic * rag * (0.17 * nA + 0.1 * nD) - Math.abs(u)) * hw;
    // the far end is a rounded cap
    if (s > L - hw) sd = Math.min(sd, hw * (1 + 0.12 * nA) - Math.hypot(s - (L - hw), u * hw));
    // flakes and dots lying off the ragged edge: the reference's own specks
    let flake = -Infinity;
    if (u < -0.85 && dotPolys.length && p.spray > 0) {
      const fi = Math.round(s / (0.08 * B));
      if (rnd(fi + 0.71, 61) < Math.min(0.85, p.spray * 2.2)) {
        const fu = -(1.05 + 0.25 * rnd(fi + 0.71, 62));
        flake = seededShape(dotPolys, fi * 1.7 + 0.3, s - fi * 0.08 * B, (u - fu) * hw, B * (0.012 + 0.02 * rnd(fi + 0.71, 63)), 91);
      }
    }
    let hole = -Infinity, hole2 = -Infinity, open = false;
    if (stripePolys.length) {
      const j0 = Math.round(phi), J = fh > 0.05 ? 8 : 5;
      for (let j = j0 - J; j <= j0 + J; j += 1) for (let m = 0; m < 3; m++) {        // (the reference packs its stripes about a stripe apart)
        const T0 = stripeAt(j * 6 + m + 0.13, m, j);              // (worked out once per stroke)
        if (!T0) continue;
        // (in the wedge the stripes keep their length as it narrows)
        const stretch = 1 + 1.6 * fh, half = T0.half * Math.pow(hw / hw0, 1 - fh) * stretch, along = (phi - T0.ph) * spW, across = (u - T0.uc) * hw;
        if (along * along + across * across > half * half * 1.1) continue;
        const th = T0.th * (1 - 0.85 * fh), c = Math.cos(th), sn = Math.sin(th);      // in the wedge they turn to lie along the stroke
        const lx = (along * c + across * sn) / half, ly = (-along * sn + across * c) / half * (1.3 + 0.6 * fh);   // slim bars, slimmer streaks
        const S0 = T0.S0, h = quick ? (1 - Math.hypot(lx, ly / Math.max(0.25, S0.wid))) * half * Math.max(0.25, S0.wid) / (1.3 + 0.6 * fh)
          : polySd(lx, ly, stripePolys[T0.pick]) * half / (1.3 + 0.6 * fh);
        if (h > hole) { hole2 = hole; hole = h; open = T0.open; } else if (h > hole2) hole2 = h;
      }
    }
    // the wedge is combed into long parallel streaks: thin gaps in lanes along the stroke, each running from somewhere
    // near the point to somewhere past the wedge, a few breaking out at the point
    if (fh > 0.02) {
      const li = Math.round((u + 0.84) / 0.24), lu = li * 0.24 - 0.84 + 0.04 * nB, id = li + 0.29;
      if (Math.abs(li * 0.24 - 0.84) <= 0.9 && rnd(id, 71) < 0.8) {
        const s0 = B * p.fray * 0.25 * rnd(id, 72), s1 = B * p.fray * (0.8 + 0.7 * rnd(id, 73)), gw = B * (0.012 + 0.012 * rnd(id, 74));
        const lane = Math.min(gw - Math.abs(u - lu) * hw, s - s0, s1 - s);
        if (lane > hole) { hole2 = hole; hole = lane; open = s < B * 0.35; } else if (lane > hole2) hole2 = lane;
      }
    }
    // two stripes never run into one another: a wall of ink stays between (as in the reference). Most stay inside the
    // edge too; on the ragged side some break out through it, which notches the edge
    const wh = 0.026 * B;
    if (hole2 > -Infinity) hole = Math.min(hole, (hole - hole2) * 0.5 - wh);
    if (!(open && (u < 0 || fh > 0.3))) hole = Math.min(hole, sd - wh * 1.5);   // (in the wedge streaks split off on both sides)
    sd = Math.min(sd, -hole, L + B * 0.05 - s, s + B * 0.1);
    return Math.max(sd, flake);
  };
  // The claws are the reference's own: rib k's claw is one of the chopped claws, set where the rib leaves the body on
  // the outside of the bend, pointing the way the rib runs there, turned toward the bottom of the page by `drape`,
  // curling toward the bottom, sized to the local width. Built once per rib, when first needed.
  const SDc = RSEEDS(), seedClaws = SDc.claws.length ? SDc.claws : null, clawGeo = new Map();
  const PX = pts.map(q => q[0]), PY = pts.map(q => q[1]);
  const phiAt = target => {                                    // the station where the rib phase reaches `target`
    if (target <= PH[0] || target >= PH[n - 1]) return -1;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (PH[mid] <= target) lo = mid; else hi = mid; }
    return lo + (target - PH[lo]) / ((PH[hi] - PH[lo]) || 1);
  };
  const clawOf = kr => {
    if (clawGeo.has(kr)) return clawGeo.get(kr);
    let C = null;
    const f0 = phiAt(kr), sd0 = f0 >= 0 && at(A, f0) < 0 ? -1 : 1;          // the outside of the bend there
    // Mixed (the loop reference's two kinds of claw together): a seeded claw on every rib, a sharp clean arc on the half-ribs between
    const sharp = p.style === 'spines' || (p.style === 'mixed' && kr % 1 !== 0);
    // a seeded claw stands a little off its rib, this way or that: the reference's fringe is not evenly spaced
    const fi = phiAt(kr + (p.slant * sd0 + p.bow) / (2 * p.spacing) + (sharp ? 0 : (rnd(kr, 27) - 0.5) * 0.14));      // (measured, _test/ribseeds/claw_spacing.py: the reference packs ~8.5 claws a body width, parallel and apart - a bigger shift or tilt runs neighbours into each other)
    if (fi >= 0) {
      const hw = at(HW, fi), aH = Math.abs(at(A, fi));
      // (Claw: one claw a rib, as the reference spaces them - no in-between claws; Ribbed and Mixed fill the half-ribs with sharp arcs)
      // (the reference packs its claws close: one on every rib and a shorter one between, as often as not)
      if (hw > hw0 * 0.55 && rnd(kr, 22) < (sharp ? (kr % 1 ? 0.8 : 1) : (kr % 1 ? 0.5 + 0.35 * aH : 1) * (0.85 + 0.15 * aH))) {
        const i = clamp(Math.floor(fi), 0, n - 1), tx = T[i][0], ty = T[i][1], nx = -ty, ny = tx;
        const bx = at(PX, fi) + nx * sd0 * hw * 0.6, by = at(PY, fi) + ny * sd0 * hw * 0.6;   // rooted inside the body, so rib and claw read as one arc
        const slope = (p.slant + 2 * p.bow * sd0) * sd0;
        let dx = nx * sd0 + tx * slope, dy = ny * sd0 + ty * slope, dl = Math.hypot(dx, dy) || 1;
        dx /= dl; dy /= dl; dy += p.drape * 2.2; dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        { const out = dx * nx * sd0 + dy * ny * sd0;              // never draped back into the body: on top of a loop the claws still stand out
          if (out < 0.45) { dx += (0.45 - out) * nx * sd0 * 1.6; dy += (0.45 - out) * ny * sd0 * 1.6; dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl; } }
        let qx = -dy, qy = dx;
        // curl toward the bottom of the page (so claws on top of a loop bow over), unless that would tuck them back under the body
        if (qy < 0) { qx = -qx; qy = -qy; }
        if (qx * nx * sd0 + qy * ny * sd0 < -0.3) { qx = -qx; qy = -qy; }
        if (sharp) {
          // the sharp style, set to the loop reference's own spines (29 measured round the bottom of the loop):
          // length 0.18 / 0.48 / 0.71 body widths (10th / median / 90th), an even arc bowing 0.03 / 0.05 / 0.12 of its
          // length, deepest in the middle; about 0.025 body widths wide all the way, coming to a point over the last
          // tenth; roots about 0.17 body widths apart. (Measured width is the inside only, so the pen lines are added back,
          // ~0.038; the chopper dropped the most curved ones, so the bow used is 0.06-0.16.) All bow back toward where the stroke came from (combed).
          const rL = rnd(kr, 23), Ls = B * (hw / hw0) * (p.claws / 0.72) * (0.16 + 0.6 * Math.pow(rL, 0.85)) * 1.35 * (0.75 + 0.25 * aH) + 0.25 * hw;   // (x1.35: the chopper measured from the junction, not from inside the body)
          const sag = (0.06 + 0.1 * Math.pow(rnd(kr, 24), 1.3)) * (p.hook / 0.9), W0 = 0.019 * B * Math.sqrt(hw / hw0), back = 0.06 * B, NS = 18;
          let sx = qx, sy = qy; if (sx * tx + sy * ty > 0) { sx = -sx; sy = -sy; }
          const CS = { n: NS, px: [], py: [], hw: [] };
          for (let m = 0; m < NS; m++) {
            const tt = m / (NS - 1), yy = 4 * sag * tt * (1 - tt) + sag * 0.6 * tt * tt;   // an even arc, turning a touch more at the tip
            CS.px.push(bx - dx * back + dx * tt * Ls + sx * yy * Ls);
            CS.py.push(by - dy * back + dy * tt * Ls + sy * yy * Ls);
            CS.hw.push(Math.max(0.002 * B, W0 * (tt < 0.88 ? 1 + 0.35 * (1 - tt / 0.88) * (1 - tt / 0.88) : Math.pow((1 - tt) / 0.12, 0.75))));
          }
          const mgS = 0.05 * B;
          CS.bx0 = Math.min(...CS.px) - mgS; CS.bx1 = Math.max(...CS.px) + mgS; CS.by0 = Math.min(...CS.py) - mgS; CS.by1 = Math.max(...CS.py) + mgS;
          clawGeo.set(kr, CS);
          return CS;
        }
        // A claw of the reference, as it was drawn (rib-seeds.js claws, chopped by _test/ribseeds/extract_claws.py: only
        // ink outside the body, so never a rib): its own curve, its own length and its own taper to a point, sized to the
        // body here. All bow the same way - back toward where the stroke came from - so a row of them reads combed, as
        // the reference's fringe does. (The old seeds were rib bars; the extra bend, the x2.1 length and the fat minimum
        // width that dressed them up as claws are gone.)
        // which claw: the reference's claws are long where the body bends hard (the fringe hanging off the bottom of
        // the loop) and shorter along straighter stretches, so each place takes a seed of about the length it wants
        const want = (0.45 + 0.8 * clamp(aH, 0, 1)) * (kr % 1 ? 0.65 : 1);
        const sc = seedClaws[dealSeed(seedClaws, 'rib.claws', Math.round(kr * 4), j => Math.max(0, Math.abs(Math.log(seedClaws[j].len / want)) - Math.log(1.35)))];
        // (x1.8: the chopper measured a claw only from where it leaves the body's dense ink; on the page it reaches about
        // twice that past the body's edge - the reference's bottom fringe hangs two body widths)
        // (uneven, as the reference's fringe is: most a little shorter or longer, now and then one much longer)
        // its length is the place's, not the seed's (the seed gives its shape): about 0.9 body widths past the edge on a
        // straight stretch, up to two where the body bends hard (the fringe off the bottom of the loop), each a little
        // longer or shorter than the next
        // (measured on the reference at its own scale, _test/ribseeds/measure_weights.py: past the body's edge a claw
        //  reaches about 0.3 body widths on a straight stretch, up to about one where the body bends hard)
        const Lc = B * (hw / hw0) * (p.claws / 0.72) * (0.3 + 0.95 * clamp(aH * 1.4, 0, 1)) * (0.7 + 0.6 * Math.pow(rnd(kr, 28), 1.3)) * (kr % 1 ? (p.style === 'claws' ? 0.85 : 0.65) : 1) + 0.3 * hw;
        // tilted a little this way or that, so neighbours are not parallel and now and then cross, as in the reference
        { const ta = (rnd(kr, 29) - 0.5) * 0.12, c = Math.cos(ta), sn = Math.sin(ta), ex = dx * c - dy * sn; dy = dx * sn + dy * c; dx = ex; }
        // its curve: the seed's own bend, made half again as deep, and a sickle's curl over its last part
        const deep = 2.2, curlT = 0.16 + 0.18 * rnd(kr, 30);
        if (typeof window !== 'undefined' && window.RIB_DEBUG) (window.RIB_DEBUG.claws = window.RIB_DEBUG.claws || []).push([+(Lc / B).toFixed(2), +aH.toFixed(2), +(hw / hw0).toFixed(2)]);      // (for the rig)
        const back = 0.06 * B;
        let cx = qx, cy = qy; if (cx * tx + cy * ty > 0) { cx = -cx; cy = -cy; }      // the comb: every claw bows back along the stroke
        const C0 = { n: sc.pts.length, px: [], py: [], hw: [] };
        sc.pts.forEach(([x, y], m) => {
          const yy = y * deep + curlT * Math.pow(Math.max(0, x), 2.5);
          C0.px.push(bx - dx * back + dx * x * Lc + cx * yy * Lc);
          C0.py.push(by - dy * back + dy * x * Lc + cy * yy * Lc);
          // the reference's own width along it (it comes to its point by itself); only so thin the pen can still go round it
          // (wide enough that the pen draws it as an outlined sickle with paper inside, as the reference's are)
          // the reference's claws are slender sickles, nearly even until they come to their point: the seed's width is
          // read past its root (where it meets the body's ink and reads fat), held to a slender claw, and run out to a point
          const tt = m / (sc.pts.length - 1), mid = sc.w[Math.round((sc.pts.length - 1) * 0.4)], ws = Math.min(sc.w[m], 1.25 * mid, 0.045);
          // (the reference's claws are about 0.029 body widths across, pen included, with a thin white core: the ink drawn
          //  here is that less the pen line round it - about 0.4 of the seed's measured width, never so thin the pen closes it)
          C0.hw.push(Math.max(0.009 * B, 0.55 * ws * B * Math.sqrt(hw / hw0) * (tt > 0.75 ? Math.pow((1 - tt) / 0.25, 0.7) : 1)));
        });
        const mg = 0.05 * B;
        C0.bx0 = Math.min(...C0.px) - mg; C0.bx1 = Math.max(...C0.px) + mg; C0.by0 = Math.min(...C0.py) - mg; C0.by1 = Math.max(...C0.py) + mg;
        C = C0;
      }
    }
    clawGeo.set(kr, C);
    return C;
  };
  // spine cells and dots: the reference's own outlines, flat [x, y, ...], radius 1
  const cellPolys = (SDc.cells || []).map(c => c.pts.flat()), dotPolys = (SDc.dots || []).map(c => c.pts.flat());
  const seededShape = (list, h, x, y, r, salt) => {          // distance (+ inside) to seed shape h at radius r, turned and stretched
    const P = list[dealSeed(list, list === cellPolys ? 'rib.cells' : 'rib.dots', Math.round(h * 7) + salt)], th = rand01(h, seed + salt + 1) * 6.283;
    const st = 0.8 + 0.4 * rand01(h, seed + salt + 2), c = Math.cos(th), sn = Math.sin(th);
    const lx = (x * c + y * sn) / (r * st), ly = (-x * sn + y * c) / (r / st);
    return polySd(lx, ly, P) * r;
  };
  // the field: from the provider when one is set and takes this stroke (it is handed all the loop below reads), else worked out here
  const given = !!RIB_FIELD && !bands && RIB_FIELD({ v: 1, F, GW, GH, cs, x0, y0, B, hw0, L, n, p, seed, quick, uMax, coreW, BEST, SS, DD, FI, near, pts, S, stp, HW, A, PH, TY, nz: [nzA, nzB, nzC, nzD], nzBox: [NX0, NY, NX1], hooks, rnd, rand01, clawOf, cellPolys, dotPolys, seedClaws: !!seedClaws, deal: dealSeed }) === true;
  if (!given) near();
  for (let k = given ? N : 0; k < N; k++) {
    if (BEST[k] === Infinity) { if (hooks.length) { const h = hookSd(k); if (h > -B) F[k] = Math.exp(clamp(h / cs, -30, 30)); } continue; }
    const fi = FI[k], s = SS[k], hw = Math.max(at(HW, fi), hw0 * 0.05), a = at(A, fi);
    let phi = at(PH, clamp(fi, 0, n - 1));
    if (s < 0) phi += s / (p.spacing * 2 * HW[0]); else if (s > L) phi += (s - L) / (p.spacing * 2 * Math.max(HW[n - 1], hw0 * 0.35));
    const u = DD[k] / hw, X = s / (B * 0.2), Y = u * 3;
    const nA = nzA(X, Y), nB = nzB(X * 2, Y * 2), nC = nzC(X * 3, Y * 3), nD = nzD(X * 7, Y * 7);
    if (bands) { F[k] = Math.exp(clamp(bandSd(s, u, hw, phi, nA, nB, nD) / cs, -30, 30)); continue; }
    const uu = u + 0.06 * p.organic * nA, au = Math.abs(uu), sg = uu >= 0 ? 1 : -1;
    const beyond = Math.max(0, au - 1);
    const spW = p.spacing * 2 * hw;                          // one rib period, in page units
    // ---- ribs: slanted, bowed, tapering to points past the edge
    // how far along the stroke the rib line has moved by this point across it, in half widths: a slanted, bowed rib in
    // the body; past the edge the claw carries on in the rib's own direction, turned toward the bottom of the page by
    // `drape` and curled further that way by `hook` (claws hang, whichever side of the body they are on)
    const ue = clamp(uu, -1, 1), down = clamp(at(TY, fi) * 3, -1, 1);
    // (the turn toward the bottom starts gently at the edge, so a rib runs on into its claw as one smooth arc)
    let off = p.slant * ue + p.bow * ue * ue;
    const bq = beyond * beyond / (beyond + 0.35);
    if (beyond > 0) { const slope = (p.slant + 2 * p.bow * ue) * sg; off += beyond * slope + p.drape * (1.4 * down - slope) * bq + p.hook * down * beyond * bq; }
    let q = phi - off / (2 * p.spacing) + 0.05 * p.organic * nB;
    const kr = Math.round(q), e = Math.abs(q - kr);
    const outer = sg * a > 0, oa = outer ? Math.abs(a) : 0;
    const r1 = rnd(kr, 1), r2 = rnd(kr, 2), r3 = rnd(kr, 3);
    const thinB = sm((0.55 - hw / hw0) / 0.25);              // 1 where the body has narrowed to a comb
    const clawL = r1 < 0.2 ? 0.95 + 0.3 * rnd(kr, 16) : 0.2 + 0.6 * r1;  // a few very long claws among shorter ones
    let uEnd = outer ? 1 + 2 * p.claws * (0.15 + 0.85 * oa) * clawL : (r3 < 0.8 ? 0.3 + 0.5 * r2 : 0.85 + p.fringe * 0.35 * r2);
    if (thinB > 0) uEnd = uEnd * (1 - thinB) + (1.3 + 0.25 * r2) * thinB;   // a comb: short even bars on both sides
    const th0 = p.rib / 2 * (0.8 + 0.4 * r3) * (1 + 0.4 * thinB);
    // a claw keeps its full thickness most of the way and comes to a point over its last part (so the pen can still
    // go round it); a rib ending on the inner side just stops, with a round end
    let f = 1;
    const fMin = Math.min(1, 0.024 * B / (th0 * spW));        // never thinner than the pen can go round
    if (outer || thinB > 0) { const taperFrom = 1 + (uEnd - 1) * 0.2; f = au < taperFrom ? 1 : fMin + (1 - fMin) * Math.pow(clamp((uEnd - au) / (uEnd - taperFrom), 0, 1), 0.8); }
    let ribSd = Math.max(th0 * f * spW, 0.018 * B) - e * spW;
    let layerSd = -Infinity, moatSd = Infinity;
    // a second, sparser layer of long ribs laid over the spine at a steeper slant: the reference's ribs cross in layers
    if (p.layer > 0 && thinB < 0.5) {
      const off2 = (p.slant + 0.55) * ue + p.bow * 2.4 * ue * ue, q2 = phi + 0.5 - off2 / (2 * p.spacing) + 0.025 * p.organic * nA;
      const k2 = Math.round(q2), e2 = Math.abs(q2 - k2);
      if (rnd(k2, 31) < p.layer) {
        const v = uu * (a >= 0 ? 1 : -1), lo = -0.95 + 0.3 * rnd(k2, 32), hi = 0.8 + 0.15 * rnd(k2, 33);
        // it lies over the spine as a bar of its own: a pen-wide gap round it, so its outline shows across the cells
        layerSd = Math.min(Math.max(1.1 * th0 * spW, 0.026 * B) - e2 * spW, (v - lo) * hw, (hi - v) * hw);
        moatSd = Math.abs(-layerSd - 0.007 * B) - 0.007 * B;
      }
    }
    // inside the spine some ribs break off for a stretch, so the holes either side run into one bigger, blobbier hole
    if (rnd(kr, 13) < p.mesh * 0.3) { const c0 = (rnd(kr, 14) - 0.5) * coreW, hl = 0.15 + 0.3 * rnd(kr, 15); ribSd = Math.min(ribSd, (Math.abs(uu - c0) - hl) * hw); }
    if (outer && r2 > 0.6 && uEnd > 1.3) { const gu = 1 + (uEnd - 1) * (0.25 + 0.4 * rnd(kr, 17)); ribSd = Math.min(ribSd, (Math.abs(au - gu) - 0.07) * hw); }
    if (au > uEnd) ribSd = th0 * (outer || thinB > 0 ? fMin : 1) * spW - Math.hypot(e * spW, (au - uEnd) * hw);   // a round end
    let clawInk = -Infinity;
    if (seedClaws && outer && thinB < 0.5) {
      ribSd = Math.min(ribSd, (0.72 - au) * hw);            // the rib stops short of the edge; the reference's claw carries on from there
      if (au > 0.45) {
        const X0 = x0 + (k % GW) * cs, Y0 = y0 + Math.floor(k / GW) * cs;
        // (the reference's long claws drape across many ribs: a point here may belong to a claw rooted several ribs away)
        const longC = p.style === 'claws' || p.style === 'mixed';
        // (Claw: a claw place every quarter rib - the reference's fringe, measured across, packs ~8 claws a body width
        //  along the outside of the bend, where the edge is longer than the centre line the ribs are counted on)
        for (let J = longC ? (quick ? 4 : 6) : quick ? 2 : 3, js = quick ? 1 : p.style === 'claws' ? 0.25 : 0.5, j = -J; j <= J; j += js) { const C = clawOf(kr + j); if (C) clawInk = Math.max(clawInk, clawSd(X0, Y0, C)); }   // (half steps: a shorter claw between two ribs, as the reference packs them)
      }
    }
    // ---- the spine: a sponge of thin cell walls (a Voronoi network, shaken by the noise) between and across the ribs,
    // with a solid lump here and there; it stops at a lumpy line, leaving the outer cells open as ragged stubs
    const narrow = sm((hw / hw0 - 0.3) / 0.35);                 // the spine dies out where the body narrows to a comb
    const ce = (coreW * (1 + 0.2 * p.organic * nA) + (outer ? 0 : p.fringe * (0.18 * (nB + 0.6) + 0.22 * Math.max(0, nD)))) * narrow;
    const bodySd = (ce - au) * hw;
    let coreSd = -Infinity;
    if (narrow > 0 && bodySd > -hw * 0.2) {
      const cz = p.pore * 2 * hw, wx = phi * p.spacing / p.pore + 0.35 * p.organic * nA, uw = u + 0.07 * p.organic * nC, wy = uw * (1 + 1.1 * uw * uw) / (2 * p.pore);
      const ix = Math.floor(wx), iy = Math.floor(wy);
      let d1 = 9, d2 = 9, c1 = 0, c1x = 0, c1y = 0;
      for (let a1 = -1; a1 <= 1; a1++) for (let b1 = -1; b1 <= 1; b1++) {
        const h = (ix + a1) * 7.13 + (iy + b1) * 131.71;
        const dd = Math.hypot(wx - (ix + a1 + 0.1 + 0.8 * rand01(h, seed + 41)), wy - (iy + b1 + 0.1 + 0.8 * rand01(h, seed + 43)));
        if (dd < d1) { d2 = d1; d1 = dd; c1 = h; c1x = ix + a1 + 0.1 + 0.8 * rand01(h, seed + 41); c1y = iy + b1 + 0.1 + 0.8 * rand01(h, seed + 43); } else if (dd < d2) d2 = dd;
      }
      // walls of uneven thickness, knobbly, with spurs poking into the cells
      let net = (p.wall * B / cz * (0.6 + 0.8 * (nB * 0.5 + 0.5)) - (d2 - d1)) * 0.5 * cz + 0.012 * B * p.organic * nD;
      if (nD > 0.35 && d2 - d1 < 0.45) net = Math.max(net, (p.wall * B / cz * 0.5 - (d2 - d1) * 0.35) * cz * 0.5 * (nD - 0.35) / 0.3);
      if (cellPolys.length && !quick) {                        // the hole itself has the shape of one of the reference's cells
        const hr = 0.6 + 0.25 * rand01(c1, seed + 51);
        net = Math.max(net, -seededShape(cellPolys, c1, (wx - c1x) * cz, (wy - c1y) * cz, hr * cz, 61));
      }
      // a loose island floating in the cell, or (less often) the cell filled solid
      const lr = rand01(c1, seed + 47);
      if (lr < p.lumps * 0.4) net = Math.max(net, (0.22 + 0.15 * rand01(c1, seed + 49) - d1) * cz);
      else if (lr < p.lumps * 1.6) net = Math.max(net, dotPolys.length ? seededShape(dotPolys, c1, (wx - c1x) * cz, (wy - c1y) * cz, (0.07 + 0.08 * rand01(c1, seed + 49)) * cz, 71)
        : (0.05 + 0.08 * rand01(c1, seed + 49) - d1 * (1 + 0.6 * nC)) * cz);
      coreSd = Math.min(bodySd, net);
    }
    // ---- spray: a dot or dash flicked off the end of a rib, on its own line
    let dropSd = -Infinity;
    if (p.spray > 0 && rnd(kr, 8) < p.spray) {
      const uc = Math.max(1, uEnd) + 0.1 + 0.18 * rnd(kr, 9), rd = 0.022 * B * (0.6 + rnd(kr, 10));
      if (sg === (rnd(kr, 11) < 0.5 + 0.4 * a ? 1 : -1)) dropSd = dotPolys.length ? seededShape(dotPolys, kr * 3.1 + 0.7, (q - kr) * spW, (au - uc) * hw, rd * 1.3, 81)
        : rd - Math.hypot(e * spW, (au - uc) * hw * 0.55);
    }
    let sd = Math.max(Math.min(Math.max(ribSd, coreSd, dropSd, clawInk), moatSd), layerSd);
    // the ends: the head is cut off lumpily, the tail stops where the stroke stops
    sd = Math.min(sd, s + B * 0.08 * (1 + nB), L - s + B * 0.1 * (1 + nA));
    if (p.tail > 0) sd = Math.min(sd, (hw / hw0 - 0.3) * B * 0.6);    // no bars where the tail is thinner than the hooks
    sd = Math.max(sd, hookSd(k));
    F[k] = Math.exp(clamp(sd / cs, -30, 30));
  }
  const out = [];
  for (const loop of isoLoops(F, GW, GH)) {
    const ptsL = loop.map(([gx, gy]) => [x0 + (gx - 0.5) * cs, y0 + (gy - 0.5) * cs]);
    if (Math.abs(polyArea(ptsL)) < cs * cs * 6) continue;
    const thin = thinLoop(ptsL, 0.3 * cs);
    if (thin.length >= 4) out.push(smoothLoop(thin));
  }
  if (ribCache.size > 60) ribCache.clear();
  ribCache.set(quick ? key + ':q' : key, out);
  return out;
}

/* ---------------- circuit: printed-circuit artwork ---------------- */

// Straight runs at 0 / 45 / 90 degrees between the corners of the drawn line. The corners stay (within `tol`) where
// they were drawn, so a trace ends where the hand put it: each run is a straight leg plus a diagonal leg.
// `pick(from, legs, heading)` may choose which leg of a run goes first (return true to swap them); without it the leg that turns least leads.
function circuitRoute(pts, tol, pick) {
  const out = [pts[0].slice()];
  let pd = null;                                        // the way the trace was last going
  for (let k = 1; k < pts.length; k++) {
    const a = out[out.length - 1], b = pts[k];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    if (Math.hypot(dx, dy) < tol * 0.5 && k < pts.length - 1) continue;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ay < tol && ay <= ax) dy = 0;                   // nearly level, upright or diagonal: make it exactly so
    else if (ax < tol) dx = 0;
    else if (Math.abs(ax - ay) < tol) { const m = (ax + ay) / 2; dx = Math.sign(dx) * m; dy = Math.sign(dy) * m; }
    const m = Math.min(Math.abs(dx), Math.abs(dy));
    const diag = [Math.sign(dx) * m, Math.sign(dy) * m], legs = [[dx - diag[0], dy - diag[1]], diag].filter(v => Math.hypot(v[0], v[1]) > 1e-6);
    if (legs.length === 2) {
      const cos = v => pd ? (v[0] * pd[0] + v[1] * pd[1]) / Math.hypot(v[0], v[1]) : 0;
      const turn = cos(legs[1]) > cos(legs[0]) + 1e-6, choice = pick ? pick(a, legs, turn) : null;   // lead with the leg that turns least
      if (choice === null || choice === undefined ? turn : choice) legs.reverse();
    }
    for (const v of legs) {
      const p = out[out.length - 1], l = Math.hypot(v[0], v[1]), d = [v[0] / l, v[1] / l];
      if (pd && Math.abs(d[0] * pd[1] - d[1] * pd[0]) < 1e-6 && d[0] * pd[0] + d[1] * pd[1] > 0) out[out.length - 1] = [p[0] + v[0], p[1] + v[1]];   // straight on: one run
      else out.push([p[0] + v[0], p[1] + v[1]]);
      pd = d;
    }
  }
  return out;
}

// Bends rounded off like bent tape: each corner is replaced by a short curve reaching `r` along both runs.
function circuitFillet(pts, r) {
  const n = pts.length;
  if (n < 3 || r <= 1e-4) return pts;
  const out = [pts[0]];
  for (let i = 1; i < n - 1; i++) {
    const P = pts[i], A = pts[i - 1], B = pts[i + 1], la = dist(A, P), lb = dist(P, B), d = Math.min(r, la * 0.5, lb * 0.5);
    if (d < 1e-4) { out.push(P); continue; }
    const p1 = [P[0] + (A[0] - P[0]) / la * d, P[1] + (A[1] - P[1]) / la * d], p2 = [P[0] + (B[0] - P[0]) / lb * d, P[1] + (B[1] - P[1]) / lb * d];
    for (let s = 0; s <= 6; s++) { const t = s / 6, u = 1 - t; out.push([u * u * p1[0] + 2 * u * t * P[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * P[1] + t * t * p2[1]]); }
  }
  out.push(pts[n - 1]);
  return out;
}

// A copy of a routed line shifted sideways, corners mitred so the two stay parallel.
function circuitOffset(pts, d) {
  const n = pts.length;
  if (n < 2 || !d) return pts;
  const normal = (a, b) => { const l = dist(a, b) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  return pts.map((c, i) => {
    const n1 = normal(pts[Math.max(i - 1, 0)], pts[Math.max(i, 1)]), n2 = normal(pts[Math.min(i, n - 2)], pts[Math.min(i + 1, n - 1)]);
    let mx = n1[0] + n2[0], my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my) || 1;
    mx /= ml; my /= ml;
    const k = d / Math.max(0.35, mx * n1[0] + my * n1[1]);
    return [c[0] + mx * k, c[1] + my * k];
  });
}

// Cut `a` off the start and `b` off the end of a line, measured along it.
function circuitTrim(pts, a, b) {
  const len = lengths(pts), total = len[len.length - 1];
  if (total < a + b + 1e-3) return pts;
  const at = s => { let i = 1; while (i < pts.length - 1 && len[i] < s) i++; const t = (s - len[i - 1]) / ((len[i] - len[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const out = [at(a)];
  for (let i = 1; i < pts.length - 1; i++) if (len[i] > a + 1e-6 && len[i] < total - b - 1e-6) out.push(pts[i]);
  out.push(at(total - b));
  return out;
}

// The round, drilled parts of a board: [radius, hole radius] for a trace `w` wide. p = the Circuit node's settings.
function circuitDot(p, kind, w) {
  const hw = Math.max(0.004, w / 2), pad = hw * p.pad;
  if (kind === 'via') { const r = hw * Math.max(1.35, p.pad * 0.62); return [r, r * 0.45]; }
  if (kind === 'ring') { const r = pad * 1.7; return [r, r * Math.max(0.5, p.hole)]; }
  return [pad, pad * p.hole];
}

// Everything on a board sits on one grid, so traces drawn at different times line up, run evenly spaced and meet squarely.
const circuitSnap = (v, g) => g > 0 ? Math.round(v / g) * g : v;

// Distance between the lanes of a bundle, and between the dots of a row: whole grid steps when there is a grid.
function circuitPitch(p, w) {
  const raw = w * (1 + p.gap);
  return p.grid > 0 ? Math.max(p.grid, Math.round(raw / p.grid) * p.grid) : raw;
}
function circuitDotPitch(p, kind, w) {
  const raw = 2 * circuitDot(p, kind, w)[0] + Math.max(0.04, w * 0.35);
  return p.grid > 0 ? Math.max(p.grid, Math.ceil(raw / p.grid - 1e-6) * p.grid) : raw + w * 0.65;
}

// The corners of a stroke as the board draws it. A stroke the app has already tidied (`routed`) is taken as it is;
// a raw line (while it is still being drawn, or in the node editor's sample) is straightened and put on the grid here.
function circuitCorners(p, pts, w, routed, closed) {
  if (routed) return closed ? pts : circuitRoute(pts, 0.004);
  const eps = p.detail * Math.max(w, 0.15) * 0.6, g = p.grid, out = [];
  for (const i of rdp(pts, eps)) {
    const c = [circuitSnap(pts[i][0], g), circuitSnap(pts[i][1], g)], l = out[out.length - 1];
    if (!l || dist(l, c) > 1e-6) out.push(c);
  }
  return closed ? out : circuitRoute(out, g > 0 ? 0.004 : clamp(w * 0.5, 0.06, 0.3));
}

// What a circuit stroke puts on the board, as plain geometry: the centre lines of its traces (one per lane),
// its drilled dots [x, y, radius], or the outline of its solid fill. The node draws from this, and the app uses the
// same thing to decide what touches what - so the two can never disagree.
function circuitSkeleton(p, st, flat) {
  const pts = [], w = st.w, kind = st.kind || '', out = { lines: [], dots: [], poly: null, hw: Math.max(0.004, w / 2), kind };
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  if (!pts.length) return out;
  const dot = kind === 'pad' || kind === 'via' || kind === 'ring';
  if (dot || pts.length < 2) { out.dots.push([pts[0][0], pts[0][1], circuitDot(p, dot ? kind : 'pad', w)[0], dot ? kind : 'pad']); return out; }
  if (kind === 'plane') {
    const c = circuitCorners(p, pts, w, !!st.rt, true);
    if (c.length >= 3) { const loop = circuitRoute(c.concat([c[0]]), 0.004); if (loop.length >= 4) { out.poly = loop.slice(0, -1); return out; } }
  }
  const route = circuitCorners(p, pts, w, !!st.rt, false);
  if (route.length < 2) { out.dots.push([route[0][0], route[0][1], circuitDot(p, 'pad', w)[0], 'pad']); return out; }
  const n = kind === 'bundle' ? Math.round(p.lanes) : 1, pitch = circuitPitch(p, w), mid = p.grid > 0 ? Math.floor((n - 1) / 2) : (n - 1) / 2;
  for (let i = 0; i < n; i++) out.lines.push(circuitOffset(route, (i - mid) * pitch));
  return out;
}

/* ---------------- iron: wrought-iron gate work ---------------- */
// Stroke kinds: '' bar, post (a heavy bar), scroll, twist, wave, hoop (a ring), frame, arch, spear (a finial), and the
// ornaments that sit on a bar: knot, husk, basket.
// A stroke the app has tidied (`rt`) is stored as its finished centre line - a ring as its circle, a frame as its
// outline - so every other tool can treat it as an ordinary line. What changes with the surroundings is worked out
// afresh on every rebuild by ironLayout: which scroll ends are free and curl up, how big each curl can be, and where
// collars go.

const IRON_SHAPED = ['scroll', 'hoop', 'frame', 'arch', 'spear', 'knot', 'husk', 'basket'];
const IRON_ON_BAR = ['knot', 'husk', 'basket'];                       // ornaments clicked onto a bar       // every other kind is a straight piece
const ironHw = w => Math.max(0.004, w / 2);
const toPts = flat => { const o = []; for (let i = 0; i + 1 < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; };
const unit = (x, y) => { const l = Math.hypot(x, y); return l > 1e-9 ? [x / l, y / l] : [1, 0]; };

// Nearest point on a line of [x, y] points: how far, where, and which way the line runs there.
function ironNear(x, y, line) {
  let bd = Infinity, at = line[0], dir = [1, 0];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0, cx = a[0] + t * dx, cy = a[1] + t * dy, d = Math.hypot(x - cx, y - cy);
    if (d < bd) { bd = d; at = [cx, cy]; if (l2 > 1e-12) { const l = Math.sqrt(l2); dir = [dx / l, dy / l]; } }
  }
  if (line.length === 1) bd = Math.hypot(x - line[0][0], y - line[0][1]);
  return { d: bd, at, dir };
}

// The point `s` along a line (measured from its start) and the way the line runs there.
function ironAlong(line, len, s) {
  let i = 1;
  while (i < line.length - 1 && len[i] < s) i++;
  const a = line[i - 1], b = line[i], l = (len[i] - len[i - 1]) || 1, t = clamp((s - len[i - 1]) / l, 0, 1);
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: unit(b[0] - a[0], b[1] - a[1]) };
}

// A straight piece from a to b. Within `snapDeg` of level, upright or 45° it is turned exactly onto it, and its length
// is kept on the grid so pieces drawn at different times line up.
function ironStraight(a, b, snapDeg, g) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  if (l < 1e-6) return [a, a];
  const ang = Math.atan2(dy, dx), q = Math.round(ang / (Math.PI / 4)) * Math.PI / 4;
  if (Math.abs(ang - q) * 180 / Math.PI > snapDeg) return [a, b];
  const k = Math.round(q / (Math.PI / 4)), ux = Math.round(Math.cos(q)), uy = Math.round(Math.sin(q));      // -1, 0 or 1 each
  const reach = k % 2 ? (Math.abs(dx) + Math.abs(dy)) / 2 : l, m = circuitSnap(reach, g) || reach;
  return [a, [a[0] + ux * m, a[1] + uy * m]];
}

// An even wave between two points: a whole number of half-waves, so both ends sit on the line between them.
function ironWave(a, b, p, w) {
  const l = dist(a, b);
  if (l < 1e-6) return [a];
  const half = Math.max(2, Math.round(l / (p.pitch * w / 2))), amp = Math.min(p.wave * w, l / half * 0.7), [ux, uy] = unit(b[0] - a[0], b[1] - a[1]), n = half * 10, out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, s = Math.sin(Math.PI * half * t) * amp; out.push([a[0] + ux * l * t - uy * s, a[1] + uy * l * t + ux * s]); }
  return out;
}

// A hand-drawn curve replaced by clean ones. The line is not smoothed - smoothing keeps the hand's wobble, only
// softer. It is fitted: one curve (a cubic) is laid through the whole stroke, leaving and arriving the way the stroke
// does; only if that strays too far from what was drawn is the stroke cut where it strays most and each part fitted
// again, the parts meeting without a corner. So a sweep becomes one clean arch and an S two. `amount` (the brush's
// Smoothing) sets how far the clean curve may stray: more = fewer, simpler curves.
// `t1` / `t2` (optional) fix the heading at the start and the heading back from the end, instead of reading them off the stroke.
function ironSmooth(pts, w, amount, t1, t2) {
  if (pts.length < 3) return pts;
  const q = resample({ pts, pr: pts.map(() => 1) }, clamp(w * 0.5, 0.08, 0.25)).pts, n = q.length, len = lengths(q), total = len[n - 1];
  if (total < w * 3 || n < 6) return q;
  const tol = Math.max(total * (0.02 + 0.09 * amount), w * 0.5);
  const reachOf = (i, d) => { let k = i; while (k + Math.sign(d) >= 0 && k + Math.sign(d) < n && Math.abs(len[k] - len[i]) < Math.abs(d)) k += Math.sign(d); return k; };
  // Which way the stroke heads at one of its ends. Over a short and a twice-as-long stretch the chord turns away from
  // the true heading by an angle that doubles, so the heading is the short chord's angle taken back by their difference.
  const endDir = (i, sgn) => {
    const a = reachOf(i, sgn * total * 0.09), b = reachOf(i, sgn * total * 0.18);
    if (a === i || b === a) return unit(q[b][0] - q[i][0], q[b][1] - q[i][1]);
    const a1 = Math.atan2(q[a][1] - q[i][1], q[a][0] - q[i][0]), a2 = Math.atan2(q[b][1] - q[i][1], q[b][0] - q[i][0]);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    return [Math.cos(a1 - d), Math.sin(a1 - d)];
  };
  const midDir = i => { const a = reachOf(i, -total * 0.08), b = reachOf(i, total * 0.08); return unit(q[b][0] - q[a][0], q[b][1] - q[a][1]); };
  const at = (B, u) => { const v = 1 - u, c = [v * v * v, 3 * u * v * v, 3 * u * u * v, u * u * u]; return [c[0] * B[0][0] + c[1] * B[1][0] + c[2] * B[2][0] + c[3] * B[3][0], c[0] * B[0][1] + c[1] * B[1][1] + c[2] * B[2][1] + c[3] * B[3][1]]; };
  // t1: the heading on leaving q[a]; t2: the heading back from q[b] (so both point into the curve)
  const fit = (a, b, t1, t2, depth) => {
    const P0 = q[a], P3 = q[b], L = len[b] - len[a];
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = a; i <= b; i++) {
      const u = (len[i] - len[a]) / (L || 1), v = 1 - u, b1 = 3 * u * v * v, b2 = 3 * u * u * v, k0 = v * v * v + b1, k3 = b2 + u * u * u;
      const rx = q[i][0] - P0[0] * k0 - P3[0] * k3, ry = q[i][1] - P0[1] * k0 - P3[1] * k3;
      c00 += b1 * b1; c11 += b2 * b2; c01 += b1 * b2 * (t1[0] * t2[0] + t1[1] * t2[1]);
      x0 += b1 * (t1[0] * rx + t1[1] * ry); x1 += b2 * (t2[0] * rx + t2[1] * ry);
    }
    const det = c00 * c11 - c01 * c01;
    let a1 = Math.abs(det) > 1e-9 ? (x0 * c11 - x1 * c01) / det : 0, a2 = Math.abs(det) > 1e-9 ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(a1 > L * 0.05) || !(a2 > L * 0.05) || a1 > L * 1.2 || a2 > L * 1.2) a1 = a2 = L / 3;
    const B = [P0, [P0[0] + t1[0] * a1, P0[1] + t1[1] * a1], [P3[0] + t2[0] * a2, P3[1] + t2[1] * a2], P3];
    let worst = 0, wi = a;
    for (let i = a + 1; i < b; i++) { const c = at(B, (len[i] - len[a]) / (L || 1)), d = dist(c, q[i]); if (d > worst) { worst = d; wi = i; } }
    if (worst <= tol || depth >= 1 || b - a < 10) return [[B, L]];
    // Where to cut: an S is cut where it stops bending one way and starts bending the other - the point where its
    // heading has swung furthest - so each half is a plain arch. Only a stroke with no such point is cut where the
    // single curve fits it worst.
    let h = Math.atan2(t1[1], t1[0]), hMax = -Infinity, hMin = Infinity, iMax = a, iMin = a, prev = h;
    const h0 = h;
    for (let i = a + 1; i < b; i++) {
      const d = midDir(i); let ang = Math.atan2(d[1], d[0]);
      while (ang - prev > Math.PI) ang -= 2 * Math.PI; while (ang - prev < -Math.PI) ang += 2 * Math.PI;
      prev = ang;
      if (ang > hMax) { hMax = ang; iMax = i; } if (ang < hMin) { hMin = ang; iMin = i; }
    }
    const h1 = prev, lo = Math.min(h0, h1), hi = Math.max(h0, h1);
    if (hMax - hi > 0.35 && hMax - hi >= lo - hMin) wi = iMax; else if (lo - hMin > 0.35) wi = iMin;
    wi = clamp(wi, a + 4, b - 4);
    const tc = midDir(wi);
    return fit(a, wi, t1, [-tc[0], -tc[1]], depth + 1).concat(fit(wi, b, tc, t2, depth + 1));
  };
  const out = [q[0]];
  for (const [B, L] of fit(0, n - 1, t1 || endDir(0, 1), t2 || endDir(n - 1, -1), 0)) { const k = Math.max(6, Math.ceil(L / Math.max(w * 0.6, 0.06))); for (let i = 1; i <= k; i++) out.push(at(B, i / k)); }
  return out;
}

function ironCircle(c, R) {
  const out = [];
  for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; out.push([c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]); }
  out[48] = out[0].slice();
  return out;
}

// The outline of a frame between two dragged corners, as a closed line starting in the middle of its bottom rail.
// An arch has a round top reaching the top of the box.
function ironBox(a, b, arch, w) {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), W = x1 - x0, H = y1 - y0, xm = (x0 + x1) / 2;
  if (W < 0.2 || H < 0.2) return [a];
  const r = Math.min(w * 0.8, W * 0.2, H * 0.2);
  if (!arch) return circuitFillet([[xm, y1], [x1, y1], [x1, y0], [x0, y0], [x0, y1], [xm, y1]], r);
  const rise = Math.min(W / 2, H * 0.7), top = [];
  for (let k = 1; k < 24; k++) { const t = Math.PI * k / 24; top.push([xm + Math.cos(t) * W / 2, y0 + rise - Math.sin(t) * rise]); }
  return circuitFillet([[xm, y1], [x1, y1], [x1, y0 + rise]], r).concat(top, circuitFillet([[x0, y0 + rise], [x0, y1], [xm, y1]], r));
}

// A raw drawn line as the tidy centre line of its element, before it has been fitted to anything else.
function ironTidy(p, kind, raw, w) {
  const a = raw[0], b = raw[raw.length - 1], g = p.grid, sn = c => [circuitSnap(c[0], g), circuitSnap(c[1], g)];
  if (kind === 'scroll') return raw.length < 2 ? [a] : ironSmooth(raw, w, p.smooth);
  if (kind === 'hoop') { const R = dist(a, b); return ironCircle(R < w * 0.75 ? a : sn(a), R < w * 0.75 ? p.ring * w : R); }
  if (kind === 'frame' || kind === 'arch' || kind === 'gate') return ironBox(sn(a), sn(b), kind !== 'frame' && p.gate !== 'panels', w);      // a gate shows its frame while it is dragged
  if (kind === 'spear') { const d = dist(a, b), u = d > 0.3 ? unit(b[0] - a[0], b[1] - a[1]) : [0, -1], S = d > p.spear * w * 0.5 ? clamp(d, p.spear * w * 0.5, p.spear * w * 3) : p.spear * w; return [a, [a[0] + u[0] * S, a[1] + u[1] * S]]; }   // dragged: as long as the drag
  if (IRON_ON_BAR.includes(kind)) return [a, [a[0], a[1] - p[kind] * w]];
  const A = sn(a), s = ironStraight(A, b, p.snap, g);
  if (dist(s[0], s[1]) < Math.max(w * 0.5, 0.05)) return [A];                // a click: a single rivet
  return kind === 'wave' ? ironWave(s[0], s[1], p, w) : s;
}

// A stroke just drawn, fitted to the ironwork already there. `others` is ironLayout() of the other strokes.
// Returns the centre line to store.
function ironFinish(p, st, flat, others) {
  const raw = toPts(flat), w = st.w, kind = st.kind || '', hw = ironHw(w);
  if (!raw.length) return raw;
  const reach = Math.max(w * p.reach, 0.02);          // how near an end must be let go to join something
  const hit = (x, y) => {
    let best = null;
    for (const s of others) for (const line of s.lines) {
      const h = ironNear(x, y, line), gap = h.d - s.hw;
      if (gap < reach && (!best || gap < best.gap)) best = { d: h.d, at: h.at, dir: h.dir, gap, hw: s.hw, line };
    }
    return best;
  };
  if (kind === 'scroll') {
    // An end let go near another piece joins it. Arriving at a shallow angle on something straight it is laid alongside,
    // touching; otherwise it stops on that piece's centre line. The end is moved there, the move eased back along the
    // scroll, and then the whole scroll is fitted again - so a joined scroll is as clean a curve as a free one, with no
    // patched-on tail. (It is never laid alongside something that bends, such as another scroll's curl.)
    let pts = ironTidy(p, kind, raw, w);
    const force = [null, null];
    for (const e of [1, 0]) {
      const n = pts.length;
      if (n < 3) break;
      const E = e ? pts[n - 1] : pts[0], h = hit(E[0], E[1]);
      if (!h) continue;
      const len = lengths(pts), total = len[n - 1];
      if (total < 1e-4) break;
      const back = pts[e ? Math.max(0, n - 1 - Math.ceil(n * 0.15)) : Math.min(n - 1, Math.ceil(n * 0.15))], hd = unit(E[0] - back[0], E[1] - back[1]);
      let dir = h.dir, c = hd[0] * dir[0] + hd[1] * dir[1];
      if (c < 0) { dir = [-dir[0], -dir[1]]; c = -c; }
      const straight = h.line.length > 1 && [1, -1].every(sg => { const g = ironNear(h.at[0] + dir[0] * w * 2 * sg, h.at[1] + dir[1] * w * 2 * sg, h.line); return g.d < w * 0.5 && Math.abs(g.dir[0] * dir[0] + g.dir[1] * dir[1]) > 0.97; });
      let T = h.at;
      if (c > 0.55 && straight) {
        const px = -dir[1], py = dir[0], side = (back[0] - h.at[0]) * px + (back[1] - h.at[1]) * py < 0 ? -1 : 1, off = (hw + h.hw) * 0.92;
        T = [h.at[0] + px * side * off, h.at[1] + py * side * off]; force[e] = dir;
      }
      const D = Math.min(total * 0.6, Math.max(total * 0.35, w * 6)), dx = T[0] - E[0], dy = T[1] - E[1];
      pts = pts.map((q, i) => { const d = e ? total - len[i] : len[i]; if (d >= D) return q; let f = 1 - d / D; f = f * f * (3 - 2 * f); return [q[0] + dx * f, q[1] + dy * f]; });
    }
    // both headings point into the curve: at the start against the way it was arriving there, at the end likewise
    const into = d => d && [-d[0], -d[1]];
    return ironSmooth(pts, w, p.smooth, into(force[0]), into(force[1]));
  }
  if (kind === 'hoop') {
    // how big a ring centred here can be before it touches something
    const free = c => { let m = Infinity; for (const s of others) for (const line of s.lines) m = Math.min(m, ironNear(c[0], c[1], line).d - s.hw); return m - hw; };
    const c0 = raw[0], drag = dist(c0, raw[raw.length - 1]), R0 = p.ring * w, cap = R0 * 2.5, weld = hw * 0.25;
    if (drag >= w * 0.75) {                         // dragged: centre and size as drawn, the size nudged to touch what is close
      const c = [circuitSnap(c0[0], p.grid), circuitSnap(c0[1], p.grid)], f = free(c);
      return ironCircle(c, Math.max(hw * 2, Math.abs(f - drag) < Math.max(drag * 0.35, w) ? f + weld : drag));
    }
    // clicked: move to the middle of the gap it was clicked in and fill it. In the open it is the default size.
    let c = c0, f = free(c), step = R0 * 0.5;
    while (step > 0.01 && f < cap && dist(c, c0) < cap) {
      let best = null;
      for (let k = 0; k < 8; k++) { const q = [c[0] + Math.cos(k * Math.PI / 4) * step, c[1] + Math.sin(k * Math.PI / 4) * step], fq = free(q); if (fq > f + 1e-6 && (!best || fq > best.f)) best = { q, f: fq }; }
      if (best) { c = best.q; f = best.f; } else step /= 2;
    }
    if (f >= cap || dist(c, c0) >= cap) { const f0 = free(c0); return ironCircle(c0, Math.max(hw * 2, f0 < R0 ? f0 + weld : R0)); }
    return ironCircle(c, Math.max(hw * 2, f + weld));
  }
  if (kind === 'frame' || kind === 'arch') return ironTidy(p, kind, raw, w);
  if (IRON_ON_BAR.includes(kind)) {
    // onto the piece it was clicked on, lying along it; on the grid along that piece, so knots on neighbouring bars line up.
    // A husk clicked near the free end of a straight bar caps that end and points on out of it.
    // its size is the length of the drag along the bar (a click, or a short drag just to turn it over, gives the usual size)
    const c0 = raw[0], S0 = p[kind] * w, dl = dist(c0, raw[raw.length - 1]), S = dl > S0 * 0.75 ? clamp(dl, S0 * 0.75, S0 * 3) : S0, sn = [circuitSnap(c0[0], p.grid), circuitSnap(c0[1], p.grid)];
    let best = null;
    for (const s of others) for (const line of s.lines) {
      if (line.length < 2) continue;
      const h = ironNear(c0[0], c0[1], line);
      if (h.d - s.hw < Math.max(reach, S * 0.6) && (!best || h.d < best.d)) {
        const g = ironNear(sn[0], sn[1], line); best = { d: h.d, at: g.at, dir: g.dir, line };
        if (kind === 'husk' && line.length === 2) for (const [E, P] of [[line[0], line[1]], [line[1], line[0]]]) if (dist(c0, E) < Math.max(reach, S * 0.8)) best = { d: h.d, at: E, dir: unit(E[0] - P[0], E[1] - P[1]), end: true };
      }
    }
    if (!best) return [c0, [c0[0], c0[1] - S]];
    // It lines up with the same ornament on the bars beside it: if one of those, carried across to this bar, lands
    // close to where this one was put, this one goes exactly there - so a row comes out level from separate clicks.
    if (!best.end && best.line) {
      let near = S * 0.9;
      for (const s of others) {
        if (s.kind !== kind || !s.orn || s.orn.length < 2) continue;
        const od = unit(s.orn[1][0] - s.orn[0][0], s.orn[1][1] - s.orn[0][1]), ol = dist(s.orn[0], s.orn[1]) * (kind === 'knot' ? 0.55 : 0);
        const g = ironNear(s.orn[0][0] + od[0] * ol, s.orn[0][1] + od[1] * ol, best.line), d = dist(g.at, best.at);
        if (g.d > w && d < near) { near = d; best = { ...best, at: g.at, dir: g.dir }; }      // g.d > w: not an ornament on this same bar
      }
    }
    // it points up the bar, or the way it was dragged
    const e = raw[raw.length - 1], drag = dist(c0, e) > 0.3 ? (e[0] - c0[0]) * best.dir[0] + (e[1] - c0[1]) * best.dir[1] : 0;
    const up = best.dir[1] > 1e-6 || (Math.abs(best.dir[1]) <= 1e-6 && best.dir[0] < 0) ? [-best.dir[0], -best.dir[1]] : best.dir;
    const d = best.end ? best.dir : drag ? [best.dir[0] * Math.sign(drag), best.dir[1] * Math.sign(drag)] : up;
    // a knot is placed by its hooks (where the eye puts it), which sit past the bead that anchors it
    const B = kind === 'knot' ? [best.at[0] - d[0] * S * 0.55, best.at[1] - d[1] * S * 0.55] : best.at;
    return [B, [B[0] + d[0] * S, B[1] + d[1] * S]];
  }
  if (kind === 'spear') {
    // onto the nearest end of a straight piece, pointing the way that piece runs
    let line = ironTidy(p, kind, raw, w), bd = Math.max(reach, 0.5);
    for (const s of others) {
      if (IRON_SHAPED.includes(s.kind) || !s.lines.length || s.lines[0].length < 2) continue;
      const l = s.lines[0], n = l.length;
      for (const [E, P] of [[l[0], l[1]], [l[n - 1], l[n - 2]]]) {
        const d = dist(raw[0], E) - s.hw;
        if (d < bd) { bd = d; const u = unit(E[0] - P[0], E[1] - P[1]), S = dist(line[0], line[1]); line = [E, [E[0] + u[0] * S, E[1] + u[1] * S]]; }
      }
    }
    return line;
  }
  // straight pieces: an end let go near another piece is carried straight on (or cut back) to where it crosses that
  // piece's centre line, so it meets it with nothing poking through; if it would never cross, to the nearest point on it
  const sn = c => [circuitSnap(c[0], p.grid), circuitSnap(c[1], p.grid)];
  let [A, B] = ironStraight(sn(raw[0]), raw[raw.length - 1], p.snap, p.grid);
  if (dist(A, B) < Math.max(w * 0.5, 0.05)) return [A];
  // It falls into the rhythm of the bars already standing its way: where two or more run parallel to it at a regular
  // spacing, a bar drawn within a third of that spacing of the next place in the row is moved onto it.
  {
    const u = unit(B[0] - A[0], B[1] - A[1]), nx = -u[1], ny = u[0], stood = [];
    for (const s of others) for (const line of s.lines) if (line.length === 2 && !IRON_SHAPED.includes(s.kind)) { const d = unit(line[1][0] - line[0][0], line[1][1] - line[0][1]); if (Math.abs(d[0] * u[0] + d[1] * u[1]) > 0.985) stood.push(((line[0][0] + line[1][0]) / 2 - A[0]) * nx + ((line[0][1] + line[1][1]) / 2 - A[1]) * ny); }
    stood.sort((a, b) => a - b);
    const gaps = stood.slice(1).map((v, i) => v - stood[i]).filter(v => v > w * 2 && v < w * 40).sort((a, b) => a - b);
    if (gaps.length) {
      const g = gaps[gaps.length >> 1];
      let move = null;
      for (const v of stood) for (const k of [-3, -2, -1, 1, 2, 3]) { const t = v + k * g; if (Math.abs(t) < g * 0.34 && !stood.some(o => Math.abs(o - t) < g * 0.4) && (move === null || Math.abs(t) < Math.abs(move))) move = t; }
      if (move !== null) { A = [A[0] + nx * move, A[1] + ny * move]; B = [B[0] + nx * move, B[1] + ny * move]; }
    }
  }
  for (const e of [1, 0]) {
    // judged from where the hand let go, not from where the grid then put the end
    const E = e ? B : A, P = e ? A : B, Q = e ? raw[raw.length - 1] : raw[0], h = hit(Q[0], Q[1]) || hit(E[0], E[1]);
    if (!h) continue;
    const L = dist(P, E), [ux, uy] = unit(E[0] - P[0], E[1] - P[1]), slack = h.d + reach + h.hw + dist(Q, E);
    let tgt = h.at, be = Infinity;
    for (let i = 0; i + 1 < h.line.length; i++) {
      const a = h.line[i], b = h.line[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], den = ux * vy - uy * vx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - P[0]) * vy - (a[1] - P[1]) * vx) / den, k = ((a[0] - P[0]) * uy - (a[1] - P[1]) * ux) / den;
      if (k < -1e-6 || k > 1 + 1e-6 || t < Math.min(0.1, L * 0.5) || Math.abs(t - L) > slack || Math.abs(t - L) >= be) continue;
      be = Math.abs(t - L); tgt = [P[0] + ux * t, P[1] + uy * t];
    }
    if (e) B = tgt; else A = tgt;
  }
  if (dist(A, B) < 1e-4) return [A];
  return kind === 'wave' ? ironWave(A, B, p, w) : [A, B];
}

// A smooth curve through a few points (Catmull-Rom), `k` steps between each pair.
function ironSpline(pts, k) {
  const out = [], n = pts.length, P = i => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < k; j++) {
    const u = j / k, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    out.push([0, 1].map(m => 0.5 * (2 * b[m] + (c[m] - a[m]) * u + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * u * u + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * u * u * u)));
  }
  out.push(pts[n - 1]);
  return out;
}

// Strokes that read the ironwork round them and become several pieces at once. Returns [{ kind, pts }] - the pieces
// to put in place of the stroke, already fitted - or null when this stroke is an ordinary single piece.
//   gate:   a dragged box becomes a whole gate, after the brush's `gate` design.
//   pales:  a drag lays a row of evenly spaced bars across it. Each bar runs from the piece below it to the piece above
//           it, whatever those are - so under an arch the bars come out at the heights the arch gives them.
//   fill:   a click inside a gap composes scrollwork for that cell, after the brush's `motif`: heart, S, lyre, two C
//           scrolls back to back, a quatrefoil, or rings (auto = heart, or S in a tall cell). The pieces are ordinary
//           scrolls and rings, so their free ends then curl to fit like any scroll's.
//   knot / husk / basket dragged across several bars: one on every bar crossed, all at the height of the drag.
function ironMulti(p, st, flat, others) {
  const raw = toPts(flat), kind = st.kind || '', w = st.w, hw = ironHw(w);
  if (!raw.length || !['pales', 'fill', 'gate'].concat(IRON_ON_BAR).includes(kind)) return null;
  const A = raw[0], Z = raw[raw.length - 1], len = dist(A, Z), reach = Math.max(w * p.reach, 0.02);
  if (kind === 'gate') {
    // A whole gate from one dragged box. Nothing here is drawn specially: the design is a short list of the same
    // strokes a hand would make - a frame, rails, a drag for the pales, a drag for a row of knots, clicks to fill the
    // panels - each fitted to the pieces before it by the rules above. So every piece can be erased, moved or added to.
    const x0 = Math.min(A[0], Z[0]), x1 = Math.max(A[0], Z[0]), y0 = Math.min(A[1], Z[1]), y1 = Math.max(A[1], Z[1]), W = x1 - x0, H = y1 - y0;
    if (W < w * 20 || H < w * 20) return [];
    const made = [], walls = [], e = w * 1.2, xm = (x0 + x1) / 2;
    // `light`: this piece is made that much thinner than the brush (a light outer frame round a heavy inner one)
    const add = (k, pts, set, against, light) => {
      const st = { kind: k, w }, pp = set ? { ...p, ...set } : p, flat = pts.flat(), oth = against || walls;
      for (const m of ironMulti(pp, st, flat, oth) || [{ kind: k, pts: ironFinish(pp, st, flat, oth) }]) {
        if (m.pts.length < 2) continue;
        if (light) m.wk = light;
        made.push(m);
        if (m.kind !== 'spear' && !IRON_ON_BAR.includes(m.kind)) walls.push({ kind: m.kind || '', hw: ironHw(w) * (light || 1) * (['frame', 'arch', 'post'].includes(m.kind) ? p.frame : 1), lines: [m.pts] });
      }
    };
    const rail = y => add('', [[x0 - e, y], [x1 + e, y]]);
    // one click per even slot along a band; every click sees the band as it was, not the motifs put in before it
    const band = (ya, yb, motif, xa = x0, xb = x1) => { const seen = walls.slice(), n = Math.max(1, Math.round((xb - xa) / Math.max(yb - ya, w * 6))); for (let i = 0; i < n; i++) add('fill', [[xa + (xb - xa) * (i + 0.5) / n, (ya + yb) / 2]], { motif }, seen); };
    const row = (k, y) => add(k, [[x0 + e * 2, y], [x1 - e * 2, y]]);
    if (p.gate === 'nested') {
      // An arch inside an arch: a light outer frame, a heavy inner gate, and a strip of scrollwork down each side between
      // them. The inner gate is in two leaves: C scrolls under its arch, a band of a few short bars with knots, lyres below.
      const xa = x0 + W * 0.21, xb = x1 - W * 0.21, yi = y0 + H * 0.12, hi = y1 - yi, ya = yi + hi * 0.45, yb = yi + hi * 0.56, ys = y0 + H * 0.52;
      add('arch', [[x0, y0], [x1, y1]], null, null, 1 / p.frame); add('arch', [[xa, yi], [xb, y1]]);
      add('', [[xm, yi - e], [xm, y1]]);
      add('', [[xa - e, ya], [xb + e, ya]]); add('', [[xa - e, yb], [xb + e, yb]]);
      add('', [[x0 - e, ys], [xa + e, ys]]); add('', [[xb - e, ys], [x1 + e, ys]]);
      add('pales', [[xa + e, (ya + yb) / 2], [xb - e, (ya + yb) / 2]], { pales: p.pales * 2 });
      add('knot', [[xa + e * 2, (ya + yb) / 2 + w], [xb - e * 2, (ya + yb) / 2 + w]], { knot: Math.min(p.knot, (yb - ya) / w * 0.5) });
      const seen = walls.slice();
      for (const [x, lean] of [[(xa + xm) / 2, 0], [(xm + xb) / 2, 1]]) { add('fill', [[x, yi + (ya - yi) * 0.62]], { motif: 'cees' }, seen); add('fill', [[x, (yb + y1) / 2]], { motif: 'lyre' }, seen); }
      for (const [x, up, down] of [[(x0 + xa) / 2, 's', 'z'], [(xb + x1) / 2, 'z', 's']]) { add('fill', [[x, ys - (ys - y0) * 0.3]], { motif: up }, seen); add('fill', [[x, (ys + y1) / 2]], { motif: down }, seen); }
      add('fill', [[xm, (y0 + yi) / 2]], { motif: 'cees' }, seen);
    } else if (p.gate === 'grid') {
      // An arched gate of bars and rails with something in every cell: a rosette under the arch, a row of rings, two
      // tiers of S scrolls that lean one way and then the other (side by side they read as hearts), a row of rings.
      const rise = Math.min(W / 2, H * 0.7), ys = y0 + rise, n = Math.max(3, Math.round(W / (p.pales * w * 1.4))), cw = W / n, ya = ys + cw, yc = y1 - cw, ym = (ya + yc) / 2;
      add('arch', [[x0, y0], [x1, y1]]); rail(ys);
      add('pales', [[x0 + e, ym], [x1 - e, ym]], { pales: cw / w });          // the bars first, so they run the whole height
      rail(ya); rail(ym); rail(yc);
      const seen = walls.slice();
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + 0.5) * cw, lean = i % 2 ? 's' : 'z';
        add('fill', [[x, (ys + ya) / 2]], { motif: 'rings' }, seen); add('fill', [[x, (yc + y1) / 2]], { motif: 'rings' }, seen);
        add('fill', [[x, (ya + ym) / 2]], { motif: lean }, seen); add('fill', [[x, (ym + yc) / 2]], { motif: lean }, seen);
      }
      add('fill', [[xm, y0 + rise * 0.55]], { motif: 'quatre' }, seen);
    } else if (p.gate === 'panels') {
      // a flat-topped gate in three bands: quatrefoils, bars with a row of knots, hearts
      const ya = y0 + H * 0.2, yb = y1 - H * 0.24;
      add('frame', [[x0, y0], [x1, y1]]); rail(ya); rail(yb);
      add('pales', [[x0 + e, (ya + yb) / 2], [x1 - e, (ya + yb) / 2]]);
      row('knot', (ya + yb) / 2);
      band(y0, ya, 'quatre'); band(yb, y1, 'heart');
    } else if (p.gate === 'scrolls') {
      // an arched gate in two leaves: C scrolls under the arch, lyres standing on the rail, a row of hearts below
      const yr = y0 + H * 0.72, top = y0 + Math.min(W / 2, H * 0.7) * 0.55;
      add('arch', [[x0, y0], [x1, y1]]); rail(yr); add('', [[xm, y0 - e], [xm, yr]]);
      const seen = walls.slice();
      for (const x of [(x0 + xm) / 2, (xm + x1) / 2]) { add('fill', [[x, top + (yr - top) * 0.25]], { motif: 'cees' }, seen); add('fill', [[x, yr - (yr - top) * 0.2]], { motif: 'lyre' }, seen); }
      band(yr, y1, 'heart');
    } else {
      // a railing gate: bars under an arch, each ending on it, two rows of ornaments, a band of rings along the bottom
      const yr = y1 - H * 0.13, rise = Math.min(W / 2, H * 0.7);
      add('arch', [[x0, y0], [x1, y1]]); rail(yr);
      add('pales', [[x0 + e, yr - H * 0.2], [x1 - e, yr - H * 0.2]]);
      row('knot', yr - (yr - y0 - rise) * 0.3); row('husk', y0 + rise + (yr - y0 - rise) * 0.12);
      add('fill', [[xm, (yr + y1) / 2]], { motif: 'rings' });
    }
    return made;
  }
  // every place a ray from P along u meets a piece, nearest first
  const hits = (P, u, max) => {
    const out = [];
    for (const s of others) for (const line of s.lines) for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], vx = b[0] - a[0], vy = b[1] - a[1], den = u[0] * vy - u[1] * vx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - P[0]) * vy - (a[1] - P[1]) * vx) / den, k = ((a[0] - P[0]) * u[1] - (a[1] - P[1]) * u[0]) / den;
      if (k < 0 || k > 1 || t < 1e-4 || t > max) continue;
      if (out.some(h => Math.abs(h.t - t) < 1e-3)) continue;                 // the shared corner of two segments
      out.push({ t, at: [P[0] + u[0] * t, P[1] + u[1] * t], hw: s.hw, dir: unit(vx, vy), line });
    }
    return out.sort((x, y) => x.t - y.t);
  };
  const onPiece = P => { for (const s of others) for (const line of s.lines) if (line.length > 1 && ironNear(P[0], P[1], line).d < s.hw + reach) return true; return false; };
  const up = d => d[1] > 1e-6 || (Math.abs(d[1]) <= 1e-6 && d[0] < 0) ? [-d[0], -d[1]] : d;
  if (kind === 'pales') {
    if (len < w * 2) return null;
    const S = ironStraight(A, Z, p.snap, 0), u = unit(S[1][0] - A[0], S[1][1] - A[1]), n = [-u[1], u[0]], L = dist(A, S[1]);
    // between two pieces the bars divide the space evenly and none sits on a wall; in the open the row starts and ends with a bar
    // The spacing is read off the ironwork: if bars already stand this way, the new row takes their spacing.
    const stood = [];
    for (const s of others) for (const line of s.lines) if (line.length === 2 && !IRON_SHAPED.includes(s.kind)) { const d = unit(line[1][0] - line[0][0], line[1][1] - line[0][1]); if (Math.abs(d[0] * n[0] + d[1] * n[1]) > 0.98) stood.push(((line[0][0] + line[1][0]) / 2 - A[0]) * u[0] + ((line[0][1] + line[1][1]) / 2 - A[1]) * u[1]); }
    stood.sort((x, y) => x - y);
    const gaps = stood.slice(1).map((v, i) => v - stood[i]).filter(v => v > w * 2 && v < w * 40).sort((x, y) => x - y), gap = gaps.length ? gaps[gaps.length >> 1] : p.pales * w;
    const wallA = onPiece(A), wallZ = onPiece(S[1]), k = Math.max(1, Math.round(L / gap)), out = [];
    for (let i = wallA ? 1 : 0; i <= (wallZ ? k - 1 : k); i++) {
      if (stood.some(v => Math.abs(v - L * i / k) < gap * 0.4)) continue;       // a bar stands here already
      const P = [A[0] + u[0] * L * i / k, A[1] + u[1] * L * i / k], a = hits(P, n, 400)[0], b = hits(P, [-n[0], -n[1]], 400)[0];
      const seat = (() => { for (const s of others) for (const line of s.lines) { if (line.length < 2) continue; const h = ironNear(P[0], P[1], line); if (h.d < s.hw + 0.02) return h.at; } return null; })();
      if (seat && (a || b)) out.push({ kind: '', pts: [seat, (a && b ? (a.t < b.t ? a : b) : a || b).at] });   // drawn along a rail: from the rail to the nearer piece
      else if (a && b) out.push({ kind: '', pts: [b.at, a.at] });
      else if (a || b) out.push({ kind: '', pts: [(a || b).at, P] });
    }
    return out.length ? out : null;
  }
  if (kind === 'fill') {
    const c = A, far = w * 150;
    // Where a motif's own centre line may reach before its edge meets the piece in that direction (they just weld).
    const face = (P, u) => { const h = hits(P, u, far)[0]; return h ? (u[0] ? h.at[0] : h.at[1]) - (u[0] + u[1]) * (h.hw + hw * 0.8) : null; };
    let x0 = face(c, [-1, 0]), x1 = face(c, [1, 0]), y0 = face(c, [0, -1]), y1 = face(c, [0, 1]);
    if (x0 === null || x1 === null || y0 === null || y1 === null) return [];   // not inside anything: nothing to fill
    // The cell is not always a box: under an arch or beside a scroll its sides close in. Feel for the top and floor
    // near both sides, then for the sides near the top and floor, and keep to the box that is clear everywhere.
    // A probe that would take away more than a third of the cell has met something sticking into it (a neighbour's
    // curl, say) rather than the cell's own side: it is left out, and the motif's curls fit round that thing instead.
    for (let it = 0; it < 2; it++) {
      const h = y1 - y0, wd = x1 - x0;
      for (const x of [x0 + wd * 0.2, x1 - wd * 0.2]) { const a = face([x, c[1]], [0, -1]), b = face([x, c[1]], [0, 1]); if (a !== null && a < c[1] && a - y0 < h / 3) y0 = Math.max(y0, a); if (b !== null && b > c[1] && y1 - b < h / 3) y1 = Math.min(y1, b); }
      for (const y of [y0 + (y1 - y0) * 0.1, y1 - (y1 - y0) * 0.1]) { const a = face([c[0], y], [-1, 0]), b = face([c[0], y], [1, 0]); if (a !== null && a < c[0] && a - x0 < wd / 3) x0 = Math.max(x0, a); if (b !== null && b > c[0] && x1 - b < wd / 3) x1 = Math.min(x1, b); }
    }
    const W = x1 - x0, H = y1 - y0;
    if (W < w * 4 || H < w * 4) return [];
    const motif = p.motif === 'auto' ? (H > W * 1.6 ? 's' : 'heart') : p.motif === 'z' ? 's' : p.motif, lean = p.motif === 'z', flip = q => q.map(([x, y]) => [1 - x, y]);
    // A motif snaps into a slot. A cell much wider than the motif is divided into equal slots and the motif takes the
    // one that was clicked, centred in it - so clicks along a long panel give an evenly spaced row. The same up a tall
    // cell, for motifs that do not stand on the floor.
    // A click on the middle of the cell means the middle: with an even number of slots there is none there, so one fewer is used.
    const slot = (lo, span, size, at) => { let n = Math.max(1, Math.round(span / size)); if (n % 2 === 0 && Math.abs(at - lo - span / 2) < span * 0.06) n--; const s = span / n, i = clamp(Math.floor((at - lo) / s), 0, n - 1), use = Math.min(size, s); return [lo + i * s + (s - use) / 2, use]; };
    const box = (bx, bw, top, bottom) => q => q.map(([x, y]) => [bx + x * bw, top + y * (bottom - top)]);
    // the floor under a standing motif is taken where the motif stands, not where the cell was clicked
    const floorAt = x => { const h = hits([x, c[1]], [0, 1], far)[0]; return h ? h.at[1] : y1; };
    // each scroll of a motif carries `cr`, the largest its curls may be: in proportion to the motif, not to the brush
    const scroll = (m, q, cr) => ({ kind: 'scroll', pts: ironSpline(m(q), 10), cr: Math.max(cr * 1.15, w * 1.8) }), ring = (cx, cy, R) => ({ kind: 'hoop', pts: ironCircle([cx, cy], R) });
    if (motif === 's') {
      const [bx, bw] = slot(x0, W, Math.min(W, H * 0.62), c[0]), [top, h] = slot(y0, H, Math.min(H, bw * 4.2), c[1]);      // an S may be drawn out tall, to fill a narrow cell
      const sPts = [[0.3, 0.92], [0.04, 0.74], [0.3, 0.57], [0.7, 0.43], [0.96, 0.26], [0.7, 0.08]];
      return [scroll(box(bx, bw, top, top + h), lean ? flip(sPts) : sPts, bw * 0.22)];      // `z` is the S leaning the other way
    }
    if (motif === 'lyre') {
      // two scrolls rising from the floor, bowing out, drawing in at the waist and opening again at the top
      const [bx, bw] = slot(x0, W, Math.min(W, H * 0.8), c[0]), fl = floorAt(bx + bw / 2), m = box(bx, bw, Math.max(y0, fl - bw * 1.5), fl);
      const half = [[0.5, 1], [0.26, 0.9], [0.01, 0.72], [0.14, 0.52], [0.35, 0.38], [0.36, 0.22], [0.2, 0.1]];
      return [scroll(m, half, bw * 0.1), scroll(m, flip(half), bw * 0.1)];
    }
    if (motif === 'cees') {
      // two C scrolls back to back, held by a ring where they meet
      const [bx, bw] = slot(x0, W, Math.min(W, H * 0.9), c[0]), [top, h] = slot(y0, H, Math.min(H, bw * 1.25), c[1]), m = box(bx, bw, top, top + h);
      const half = [[0.12, 0.1], [0.34, 0.25], [0.44, 0.5], [0.34, 0.75], [0.12, 0.9]], o = m([[0.5, 0.5]])[0];
      return [scroll(m, half, bw * 0.11), scroll(m, flip(half), bw * 0.11), ring(o[0], o[1], Math.max(hw * 2.4, bw * 0.05))];
    }
    if (motif === 'quatre') {
      // a quatrefoil: four lobes round a ring. Each lobe is an arc lying against one side of a square, its two ends
      // turning in towards the middle, where they curl.
      const side = Math.min(W, H), [bx, S] = slot(x0, W, side, c[0]), [top] = slot(y0, H, side, c[1]), m = box(bx, S, top, top + S), o = m([[0.5, 0.5]])[0];
      const lobe = [[-36, 0.25], [-33, 0.42], [-16, 0.49], [0, 0.5], [16, 0.49], [33, 0.42], [36, 0.25]].map(([a, r]) => [0.5 + Math.sin(a * Math.PI / 180) * r, 0.5 - Math.cos(a * Math.PI / 180) * r]);
      const turn = q => q.map(([x, y]) => [1 - y, x]);                        // a quarter turn about the middle of the box
      return [lobe, turn(lobe), turn(turn(lobe)), turn(turn(turn(lobe)))].map(q => scroll(m, q, S * 0.075)).concat([ring(o[0], o[1], S * 0.07)]);
    }
    if (motif === 'rings') {
      // rings touching each other and the sides of the cell, as many as fit along its longer way
      // They always touch one another. If they cannot also reach both ends they sit as a group in the middle.
      const tall = H >= W, long = tall ? H : W, across = tall ? W : H, n = Math.max(1, Math.round(long / across)), R = Math.min(across, long / n) / 2, out = [];
      for (let i = 0; i < n; i++) { const along = long / 2 + (i - (n - 1) / 2) * 2 * R; out.push(tall ? ring((x0 + x1) / 2, y0 + along, R) : ring(x0 + along, (y0 + y1) / 2, R)); }
      return out;
    }
    const [bx, bw] = slot(x0, W, Math.min(W, H), c[0]), fl = floorAt(bx + bw / 2), m = box(bx, bw, Math.max(y0, fl - bw * 1.15), fl);
    const half = [[0.5, 1], [0.36, 0.9], [0.11, 0.72], [0, 0.46], [0.13, 0.24], [0.34, 0.2]];
    return [scroll(m, half, bw * 0.105), scroll(m, flip(half), bw * 0.105)];
  }
  // an ornament dragged across bars
  const S = p[kind] * w;
  if (len < S) return null;
  const u = unit(Z[0] - A[0], Z[1] - A[1]), cross = hits(A, u, len).filter(h => h.line.length > 1);
  if (cross.length < 2) return null;
  return cross.map(h => { const d = up(h.dir), B = kind === 'knot' ? [h.at[0] - d[0] * S * 0.55, h.at[1] - d[1] * S * 0.55] : h.at; return { kind, pts: [B, [B[0] + d[0] * S, B[1] + d[1] * S]] }; });
}

// The curl on the free end of a scroll, as forged: a volute. From E, heading T, it winds to `side`, each turn `tight`
// times the size of the one before (an equal-angle spiral), and the bar thins as it goes. It stops when the turns
// would close up on each other or the curl gets tighter than the bar can bend. Returns the centre line and, per point, the bar's thickness there (1 = full).
function ironSpiral(E, T, side, R, p, w, lead = 1.3) {
  const k = clamp(p.tight, 0.3, 0.9), b = -Math.log(k) / (2 * Math.PI), N = [-T[1] * side, T[0] * side];
  // The curl does not start at its own tightness. It is led into: over the first `lead` of turning the bar swings in
  // from a radius about three times the curl's, so the arm of the scroll bends into the spiral instead of suddenly
  // hooking round. `u` is the turning measured from where the curl proper begins (negative in the lead-in).
  // (`lead` 0 = no lead-in: the plain tight curl, for an end with no room to swing.)
  const wide = 0.9, rad = u => u < 0 ? R * (1 + wide * u * u) : R * Math.exp(-b * u);
  const r0 = rad(-lead), al = lead ? Math.atan2(2 * wide * lead * R, r0) : Math.atan(b);          // how far the bar is already turning inwards as it sets off
  const C = [E[0] + r0 * (Math.cos(al) * N[0] + Math.sin(al) * T[0]), E[1] + r0 * (Math.cos(al) * N[1] + Math.sin(al) * T[1])], a0 = Math.atan2(E[1] - C[1], E[0] - C[0]);
  const step = Math.PI * 2 / 26, pts = [], wd = [];
  for (let th = step; th <= lead + p.turns * 2 * Math.PI + 1e-6; th += step) {
    const u = th - lead, r = rad(u), thick = u < 0 ? 1 : p.taper + (1 - p.taper) * Math.sqrt(r / R);
    // past one full turn the curl lies inside its own previous turn: stop before the two would touch
    if (pts.length > 5 && u > 0 && (r < w * thick * 0.75 || (u >= Math.PI * 2 && r * (1 - k) / k < w * thick * 1.3))) break;
    pts.push([C[0] + Math.cos(a0 + side * th) * r, C[1] + Math.sin(a0 + side * th) * r]); wd.push(thick);
  }
  return { pts, wd, C };
}

// Every iron stroke of a glyph laid out together. items: [{ p, st: { w, kind, rt }, pts: flat }], in drawing order.
// Returns, per stroke: { kind, hw, w, lines: [centre lines, curls included], wid: [thickness along each line, or null],
// tips: [curl ends], collars, orn: the two points of a spear or knot }.
// A scroll end that touches another piece is a joint; a free one curls up, as large as the room allows: it stops
// growing where it touches a neighbour. Curls are fitted in rounds - first against the bare pieces, then against each
// other's curls - so the result does not depend on drawing order and mirrored scrolls stay mirrored.
// `prev` (optional, one entry per item) hands back layouts already worked out: those strokes are taken as they are and
// only the others are fitted - which is what keeps drawing quick in a glyph full of ironwork.
// An item may carry `pr`: the stroke's own thickness at each of its points (1 = the bar's width). A tidied stroke keeps it.
function ironLayout(items, prev) {
  const out = items.map(({ p, st, pts, pr }, i) => {
    if (prev && prev[i]) return prev[i];
    const raw = toPts(pts), kind = st.kind || '', base = !raw.length ? [] : st.rt ? raw : ironTidy(p, kind, raw, st.w);
    const orn = kind === 'spear' || IRON_ON_BAR.includes(kind), heavy = kind === 'frame' || kind === 'arch' || kind === 'post' ? p.frame : 1;
    const own = st.rt && pr && pr.length === base.length && base.length > 1 ? pr : null;
    return { kind, hw: ironHw(st.w) * heavy, w: st.w, p, base, own, cr: st.cr > 0 ? st.cr : 0, lines: orn || !base.length ? [] : [base], wid: [own], tips: [], collars: [], orn: orn ? base : null };
  });
  // every piece's bounding box, so a curl is only measured against the pieces that are anywhere near it
  const boxes = new Map();
  const box = line => {
    let b = boxes.get(line);
    if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const c of line) { if (c[0] < b[0]) b[0] = c[0]; if (c[1] < b[1]) b[1] = c[1]; if (c[0] > b[2]) b[2] = c[0]; if (c[1] > b[3]) b[3] = c[1]; } boxes.set(line, b); }
    return b;
  };
  // a piece as something to keep clear of: its centre line with points no closer than they need to be
  const thinned = new Map();
  const thin = (line, hw) => {
    let t = thinned.get(line);
    if (!t) {
      const gap = Math.max(hw * 1.2, 0.04); t = [line[0]];
      for (let i = 1; i < line.length - 1; i++) if (dist(line[i], t[t.length - 1]) >= gap) t.push(line[i]);
      if (line.length > 1) t.push(line[line.length - 1]);
      thinned.set(line, t);
    }
    return t;
  };
  const far = (line, x, y, d) => { const b = box(line); return x < b[0] - d || y < b[1] - d || x > b[2] + d || y > b[3] + d; };
  const fit = s => {
    if (s.kind !== 'scroll' || s.base.length < 2) return null;
    const w = s.w, hw = s.hw, total = lengths(s.base)[s.base.length - 1];
    if (total < w) return null;
    const obstacles = [], collars = [], tips = [], curlR = [null, null], myDiscs = [null, null], baseW = s.own ? s.own.slice() : s.base.map(() => 1);
    for (const o of out) if (o !== s) for (const line of o.lines) obstacles.push({ line: thin(line, o.hw), hw: o.hw });
    // other scrolls' curls also count as the whole round they fill: two spirals can interleave without ever touching
    const discs = [];
    for (const o of out) if (o !== s && o.discs) for (const d of o.discs) if (d) discs.push(d);
    const curls = [null, null];
    for (const e of [1, 0]) {
      const line = e ? s.base : s.base.slice().reverse(), n = line.length, E = line[n - 1], len = lengths(line);
      let joint = null;
      for (const o of obstacles) { if (far(o.line, E[0], E[1], o.hw + hw + 0.03)) continue; const h = ironNear(E[0], E[1], o.line); if (h.d < o.hw + hw + 0.03 && (!joint || h.d < joint.h.d)) joint = { h, o }; }
      if (joint) {
        if (joint.o.line.length > 1) collars.push({ at: [(E[0] + joint.h.at[0]) / 2, (E[1] + joint.h.at[1]) / 2], dir: joint.h.dir, across: joint.h.d / 2 + Math.max(hw, joint.o.hw) + w * 0.2 });
        continue;
      }
      let ib = n - 2;
      while (ib > 0 && total - len[ib] < Math.max(w, 0.3)) ib--;
      const T = unit(E[0] - line[ib][0], E[1] - line[ib][1]);
      // which way it winds: the way the sweep is already bending as it reaches this end
      const turning = from => {
        let sum = 0;
        for (let i = 1; i + 1 < n; i++) {
          if (len[i] < from) continue;
          const ax = line[i][0] - line[i - 1][0], ay = line[i][1] - line[i - 1][1], bx = line[i + 1][0] - line[i][0], by = line[i + 1][1] - line[i][1];
          sum += Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
        }
        return sum;
      };
      // An end that was drawn already wound into its own spiral is left as drawn - it is not given a second curl -
      // and so is every free end when the brush is set not to curl them. Such an end thins out to a fine tip instead.
      const wound = Math.abs(turning(Math.max(0, total - Math.min(total * 0.6, w * 40)))) > Math.PI * 1.5;
      if (s.p.ends !== 'curl' || wound) {
        if (s.p.ends !== 'plain') {
          const reachT = Math.min(total * 0.45, w * 14), L = lengths(s.base);
          s.base.forEach((c, i) => { const d = e ? total - L[i] : L[i]; if (d < reachT) baseW[i] = Math.min(baseW[i], s.p.taper + (1 - s.p.taper) * Math.pow(d / reachT, 0.6)); });
          tips.push([E[0], E[1], s.p.taper]);
        }
        continue;
      }
      let bend = turning(total * 0.6);
      if (Math.abs(bend) < 0.12) bend = turning(0);
      const side = bend < -0.12 ? -1 : 1;
      // a scroll made by Fill brings its own limit (`cr`) and is not let grow past it
      const Rd = s.cr ? Math.min(s.cr, s.p.curl * w) : clamp(total * 0.3, w * 2.2, s.p.curl * w), Rmax = Rd * (s.cr ? 1 : 1.35), Rmin = Math.min(Rd, w * 1.2);
      // only the stretches of other pieces that the curl could possibly reach are measured against
      const near = [];
      for (const o of obstacles) {
        const D = Rmax * 2.2 + o.hw + w;
        if (far(o.line, E[0], E[1], D)) continue;
        if (o.line.length === 1) { if (dist(o.line[0], E) < D) near.push(o); continue; }
        let run = null;
        for (let i = 0; i + 1 < o.line.length; i++) {
          const a = o.line[i], b = o.line[i + 1];
          if (Math.min(dist(a, E), dist(b, E)) < D + dist(a, b)) { if (!run) run = [a]; run.push(b); }
          else if (run) { near.push({ line: run, hw: o.hw, whole: o.line }); run = null; }
        }
        if (run) near.push({ line: run, hw: o.hw, whole: o.line });
      }
      // the scroll must not run into itself either: its own far part, and the curl already put on its other end
      let own = n - 1;
      while (own > 0 && total - len[own] < Rmax * 2.5) own--;
      if (own > 1) near.push({ line: line.slice(0, own + 1), hw, own: true });
      if (curls[1 - e]) near.push({ line: curls[1 - e].pts, hw, own: true });
      // a scroll laid by Fill is already drawn curving into its ends, so its curls start tight; a hand-drawn one is led in
      let lead = 0;                                  // the curl is fitted tight; how the scroll flows into it is settled below (`blend`)
      const clear = R => {
        let m = Infinity, at = null;
        for (const q of ironSpiral(E, T, side, R, s.p, w, lead).pts) for (const o of near) {
          const h = ironNear(q[0], q[1], o.line), c = h.d - o.hw - hw;
          if (c < m) { m = c; at = { q, h, o }; }
        }
        return { m, at };
      };
      // does a curl this size run into anything? (stops at the first place it does)
      const tol = -0.15 * hw;
      const mine = s.discs && s.discs[1 - e];
      const hits = R => {
        const sp = ironSpiral(E, T, side, R, s.p, w, lead);
        for (const d of discs) if (dist(sp.C, d.c) < (R + d.r) * 0.94) return true;
        if (mine && dist(sp.C, mine.c) < (R + mine.r) * 0.94) return true;
        for (const q of sp.pts) for (const o of near) if (ironNear(q[0], q[1], o.line).d - o.hw - hw < tol) return true;
        return false;
      };
      const solve = () => {
      let R = Rd, col = null, blocked = false;
      if ((near.length || discs.length || mine) && hits(Rmax)) {              // if even the largest curl is clear there is nothing to fit to
        const steps = 8;
        let lo = null, hi = Rmax;
        for (let k = 0; k < steps; k++) { const r = Rmin + (Rmax - Rmin) * k / steps; if (hits(r)) { hi = r; break; } lo = r; }
        if (lo === null) { R = Rmin; blocked = true; }
        else {
          for (let k = 0; k < 4; k++) { const mid = (lo + hi) / 2; if (hits(mid)) hi = mid; else lo = mid; }
          R = lo;
          const t = clear(R).at;
          if (t && !t.o.own && (t.o.whole || t.o.line).length > 1) col = { at: [(t.q[0] + t.h.at[0]) / 2, (t.q[1] + t.h.at[1]) / 2], dir: t.h.dir, across: t.h.d / 2 + Math.max(hw, t.o.hw) + w * 0.2 };
        }
      }
      return [R, col, blocked];
      };
      // A curl is led into gently where there is room. Where the lead-in would leave it less than 0.6 of its size - an
      // end close under a rail, or facing its twin - the plain tight curl is tried instead and kept if it comes out larger.
      let [R, col, blocked] = solve();
      if (lead && R < Rd * 0.6) { lead = 0; const alt = solve(); if (alt[0] > R * 1.25 || (blocked && !alt[2])) [R, col, blocked] = alt; else lead = 1.3; }
      // no room for even the smallest curl: the end finishes plain, with its ball, rather than squeezing in a knot
      if (blocked) { tips.push([E[0], E[1], 1]); continue; }
      if (col) collars.push(col);
      // Two curls that want the same room settle it between them: after the first round each gives up half of what the
      // other's curl takes from it, and the last round only ever shrinks - so neither is squeezed to nothing.
      if (round > 0 && s.curlR && s.curlR[e] != null) R = round < ROUNDS - 1 ? (R + s.curlR[e]) / 2 : Math.min(R, s.curlR[e]);
      curlR[e] = R;
      curls[e] = ironSpiral(E, T, side, R, s.p, w, lead);
      myDiscs[e] = { c: curls[e].C, r: R };
      tips.push(curls[e].pts[curls[e].pts.length - 1].concat(curls[e].wd[curls[e].wd.length - 1]));
    }
    // How the scroll flows into a curl. Butted together, the scroll runs on almost straight and then suddenly turns
    // at the curl's own tightness. So the two are blended: the scroll is cut back some three curl-radii before its end,
    // the curl is entered about a fifth of a turn in, and one curve is laid between the two, leaving the scroll the way
    // it was heading and arriving in the curl with the curl's own heading and tightness. The bend builds up steadily.
    const blend = e => {
      const c = curls[e];
      if (!c || c.pts.length < 9) return null;
      const line = e ? s.base : s.base.slice().reverse(), n = line.length, len = lengths(line), tot = len[n - 1], back = Math.min(tot * 0.45, curlR[e] * 3.2);
      let ia = n - 1;
      while (ia > 0 && tot - len[ia] < back) ia--;
      if (ia >= n - 1) return null;
      const A = line[ia], tA = unit(line[Math.min(ia + 1, n - 1)][0] - line[Math.max(ia - 1, 0)][0], line[Math.min(ia + 1, n - 1)][1] - line[Math.max(ia - 1, 0)][1]);
      const k = Math.min(c.pts.length - 2, 5), P = c.pts[k], t3 = unit(c.pts[k + 1][0] - c.pts[k - 1][0], c.pts[k + 1][1] - c.pts[k - 1][1]), chord = dist(A, P);
      const a = chord * 0.42, P1 = [A[0] + tA[0] * a, A[1] + tA[1] * a], r = dist(P, c.C);
      // the handle at the curl end is the length that makes the curve arrive as tight as the curl is there
      const b = clamp(Math.sqrt(Math.max(1e-9, 2 / 3 * Math.abs(t3[0] * (P1[1] - P[1]) - t3[1] * (P1[0] - P[0])) * r)), chord * 0.15, chord * 0.6), P2 = [P[0] - t3[0] * b, P[1] - t3[1] * b];
      const m = Math.max(8, Math.ceil(chord / Math.max(w * 0.5, 0.05))), pts = [];
      for (let i = 1; i < m; i++) { const u = i / m, v = 1 - u, f = [v * v * v, 3 * u * v * v, 3 * u * u * v, u * u * u]; pts.push([f[0] * A[0] + f[1] * P1[0] + f[2] * P2[0] + f[3] * P[0], f[0] * A[1] + f[1] * P1[1] + f[2] * P2[1] + f[3] * P[1]]); }
      return { keep: ia + 1, pts: pts.concat(c.pts.slice(k)), wd: pts.map(() => 1).concat(c.wd.slice(k)) };
    };
    const j0 = blend(0), j1 = blend(1), nb = s.base.length, from = j0 ? nb - j0.keep : 0, to = j1 ? j1.keep : nb;
    const head = j0 || (curls[0] && { pts: curls[0].pts, wd: curls[0].wd }), tail = j1 || (curls[1] && { pts: curls[1].pts, wd: curls[1].wd });
    return { lines: [(head ? head.pts.slice().reverse() : []).concat(s.base.slice(from, to), tail ? tail.pts : [])],
      wid: [(head ? head.wd.slice().reverse() : []).concat(baseW.slice(from, to), tail ? tail.wd : [])], tips, collars, curlR, discs: myDiscs };
  };
  const ROUNDS = 3;
  let round = 0;
  for (round = 0; round < ROUNDS; round++) { boxes.clear(); thinned.clear(); const r = out.map((s, i) => prev && prev[i] ? null : fit(s)); out.forEach((s, i) => { if (r[i]) Object.assign(s, r[i]); }); }
  // Bar tops that finish themselves: the upper end of a straight bar that reaches nothing is capped with a husk or a
  // finial. Run it up to a rail or lay something across it and the cap goes; a finial or husk put there by hand wins.
  boxes.clear();
  out.forEach((s, i) => {
    if (prev && prev[i]) return;
    s.caps = [];
    if (s.p.tops === 'none' || IRON_SHAPED.includes(s.kind) || s.kind === 'wave' || s.base.length !== 2 || dist(s.base[0], s.base[1]) < s.w * 3) return;
    for (const e of [0, 1]) {
      const E = s.base[e], P = s.base[1 - e], d = unit(E[0] - P[0], E[1] - P[1]);
      if (d[1] > -0.3) continue;                                             // only ends that point up
      let free = true;
      for (const o of out) {
        if (o === s || !free) continue;
        if (o.orn && dist(o.orn[0], E) < s.w * 3) free = false;
        for (const line of o.lines) if (free && !far(line, E[0], E[1], o.hw + s.hw + 0.03) && ironNear(E[0], E[1], line).d < o.hw + s.hw + 0.03) free = false;
      }
      const size = (s.p.tops === 'finial' ? s.p.spear : s.p.husk) * s.w;
      if (free) s.caps.push([E, [E[0] + d[0] * size, E[1] + d[1] * size], s.p.tops === 'finial' ? 'spear' : 'husk']);
    }
  });
  return out;
}

/* ---------------- wing blades: hard-edged lances that share a hub of fins ---------------- */
// A stroke is a lance: a straight-sided wedge, full width at the start (its root), a blunt slanted cut at the end.
// Lances that start at the same place form a hub. The hub belongs to the first of them, and that one grows the fins:
// they are fitted into the gaps between the blades, longest where there is most room (or straight back, behind a lone
// blade). A shard drawn from a hub takes the place of the fin that would have grown there.

// items: [{ st }] in drawing order -> per stroke { own: grows the hub's fins, dirs: headings of the other blades in the hub }
function wingLayout(items) {
  const n = items.length, info = items.map(({ st }) => {
    const m = st.pts.length;
    return m < 4 ? null : { x: st.pts[0], y: st.pts[1], a: Math.atan2(st.pts[m - 1] - st.pts[1], st.pts[m - 2] - st.pts[0]), w: st.w, lance: !['shard', 'plate', 'panel', 'strut', 'joint', 'vents'].includes(st.kind) };
  });
  const root = items.map((_, i) => i), find = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = info[i], b = info[j];
    if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < Math.max(0.1, 0.5 * Math.max(a.w, b.w))) root[find(j)] = find(i);
  }
  const owner = new Map();
  for (let i = 0; i < n; i++) if (info[i] && info[i].lance && !owner.has(find(i))) owner.set(find(i), i);
  const plans = items.map((_, i) => {
    if (!info[i] || owner.get(find(i)) !== i) return { own: false, dirs: [] };
    const dirs = [];
    for (let j = 0; j < n; j++) if (j !== i && info[j] && find(j) === find(i)) dirs.push(info[j].a);
    return { own: true, dirs };
  });
  wingWelds(items, plans);
  return plans;
}

// A piece as the other pieces see it: its chord from root A to end B, and how wide it is along the way.
function wingGeom(st, p) {
  const m = st.pts.length;
  if (m < 4) return null;
  const A = [st.pts[0], st.pts[1]], B = [st.pts[m - 2], st.pts[m - 1]], L = dist(A, B);
  if (L < 1e-4) return null;
  const kind = st.kind || '', H = st.w / 2 * (kind === 'panel' ? Math.min((p && p.panelW) || 1.8, 0.6 * L / st.w) : 1), Ht = clamp(((p && p.tip) || 0.04) * L / 2, 0, 0.85 * H), belly = (p && p.belly) || 2.2;
  const half = t => kind === 'vents' ? H : kind === 'panel' ? H * (1 - 0.7 * t) : kind === 'strut' ? H * (0.8 - 0.6 * t) : kind === 'joint' ? 0 : kind === 'plate' ? H : kind === 'shard' ? H * (t < 0.5 ? 1 - 0.76 * t : 1.24 * (1 - t)) : kind === 'spike' ? H * (1 - t) : Ht + (H - Ht) * (1 - Math.pow(clamp(t, 0, 1), belly));
  return { A, B, L, H, kind, half, u: [(B[0] - A[0]) / L, (B[1] - A[1]) / L] };
}
// where along piece q (0 root .. 1 end) the point lies nearest, and how far off its centre line
function wingAt(q, P) {
  const t = clamp(((P[0] - q.A[0]) * q.u[0] + (P[1] - q.A[1]) * q.u[1]) / q.L, 0, 1);
  return { t, d: Math.hypot(P[0] - q.A[0] - q.u[0] * t * q.L, P[1] - q.A[1] - q.u[1] * t * q.L) };
}

// Convex outline round a handful of points.
function wingHull(P) {
  P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const c of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], c) <= 0) lo.pop(); lo.push(c); }
  for (const c of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], c) <= 0) up.pop(); up.push(c); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// Joints between pieces, worked out for the whole design on every rebuild (nothing stored, so they follow when a
// piece is moved or erased). Three things come out of it, all handed to the pieces' plans:
//   Body   - two blade roots (not armour, links or thorns) that stop near each other (within `body` blade-widths) are bridged, shoulder to shoulder. A ring
//            of blades pointing away from one middle so closes up into a body without anything being drawn there.
//   seat   - a piece rooted in another (not sharing its hub) is told how deep the host is behind its root, and keeps
//            its butt inside the host instead of poking out of the far side (see wingLance / wingPanel).
//   webs   - only with `weld` on: a flat web in the crotch wherever two pieces cross or one is rooted in the other,
//            as deep as it takes for the gap between their edges to open to `weld` blade-widths. (Small gussets at
//            every rooted joint were tried with `join` and dropped: the references keep their crotches sharp.)
// The webs are handed to the earlier piece of each pair to draw.
function wingWelds(items, plans) {
  const G = items.map(({ st, p }) => (p && (p.weld > 0 || p.body > 0 || p.join > 0) && st.kind !== 'joint' && st.kind !== 'vents' ? wingGeom(st, p) : null));
  const web = (i, pts) => (plans[i].webs || (plans[i].webs = [])).push(pts);
  // is x rooted in y? -> where along y, how far off its centre line, y's half-width there, and how far x's root could
  // run on backwards before it came out of y's far side
  const rootIn = (x, y) => {
    const dx = x.A[0] - y.A[0], dy = x.A[1] - y.A[1], t = (dx * y.u[0] + dy * y.u[1]) / y.L, b = -dx * y.u[1] + dy * y.u[0];
    if (t < 0.02 || t > 1.02) return null;
    const h = y.half(clamp(t, 0, 1));
    if (Math.abs(b) > h + 0.25 * x.H) return null;
    const dn = x.u[0] * y.u[1] - x.u[1] * y.u[0];        // how fast going backwards along x climbs across y
    return { t: clamp(t, 0, 1), b, h, depth: Math.abs(dn) < 0.15 ? 4 * x.H : Math.max(0, (dn > 0 ? h - b : h + b) / Math.abs(dn)) };
  };
  const seat = (k, r) => { const s0 = plans[k].seat; if (!s0 || r.depth < s0.depth) plans[k].seat = { depth: r.depth, half: r.h }; };
  for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
    const a = G[i], b = G[j];
    if (!a || !b) continue;
    const P = items[i].p, weld = P.weld, body = P.body, join = P.join;
    const gapAB = dist(a.A, b.A);
    const bridges = q => !['shard', 'panel', 'strut'].includes(q.kind);     // Body is for blades. Armour is wide, so its "near" reached cells away and filled the space between plates that never touched.
    if (body > 0 && bridges(a) && bridges(b) && gapAB > 1e-3 && gapAB < body * (a.H + b.H)) {
      const sh = q => [[q.A[0] - q.u[1] * q.H, q.A[1] + q.u[0] * q.H], [q.A[0] + q.u[1] * q.H, q.A[1] - q.u[0] * q.H]];
      const hull = wingHull(sh(a).concat(sh(b)));
      // not when the bridge would be a sliver: two blades lying side by side have their roots in line, and are left apart
      if (hull.length >= 3 && Math.abs(polyArea(hull)) > 0.35 * gapAB * (a.H + b.H)) web(i, hull);
    }
    const hub = gapAB < Math.max(0.1, Math.max(a.H, b.H));      // the two share a hub: neither is the other's host
    const rb = hub ? null : rootIn(b, a), ra = hub ? null : rootIn(a, b);
    if (join > 0) { if (rb) seat(j, rb); if (ra) seat(i, ra); }
    let J = null, ta = 0, tb = 0, w = weld;
    const den = a.u[0] * b.u[1] - a.u[1] * b.u[0], dx = b.A[0] - a.A[0], dy = b.A[1] - a.A[1];
    if (weld > 0 && Math.abs(den) > 1e-6) {              // the centre lines cross
      const sa = (dx * b.u[1] - dy * b.u[0]) / den, sb = (dx * a.u[1] - dy * a.u[0]) / den;
      if (sa >= 0 && sa <= a.L && sb >= 0 && sb <= b.L) { ta = sa / a.L; tb = sb / b.L; J = [a.A[0] + a.u[0] * sa, a.A[1] + a.u[1] * sa]; }
    }
    if (!J && (rb || ra)) {                              // or one is rooted in the other
      const [x, y, r] = rb ? [b, a, rb] : [a, b, ra];
      J = [y.A[0] + y.u[0] * r.t * y.L, y.A[1] + y.u[1] * r.t * y.L];
      if (rb) { ta = r.t; tb = 0; } else { ta = 0; tb = r.t; }
      if (!(weld > 0)) w = 0;                           // no web without Weld: pieces overlap and the crotch between them stays sharp
    }
    if (!J || !(w > 0)) continue;
    const arms = [];
    for (const [q, t] of [[a, ta], [b, tb]]) {
      const h = Math.max(q.half(t), 0.15 * q.H), ang = Math.atan2(q.u[1], q.u[0]);
      if ((1 - t) * q.L > 2 * h) arms.push({ ang, len: (1 - t) * q.L, h, q });
      if (t * q.L > 2 * h) arms.push({ ang: ang + Math.PI, len: t * q.L, h, q });
    }
    arms.forEach(m => { m.ang = ((m.ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); });
    arms.sort((m, n) => m.ang - n.ang);
    for (let k = 0; k < arms.length; k++) {
      const m = arms[k], n = arms[(k + 1) % arms.length], gap = ((n.ang - m.ang) + 2 * Math.PI) % (2 * Math.PI);
      if (m.q === n.q || gap < 0.1 || gap > 1.9) continue;
      const d = (m.h + n.h) * (1 + w) / (2 * Math.sin(gap / 2)), dm = Math.min(d, 0.6 * m.len), dn = Math.min(d, 0.6 * n.len);
      web(i, [J, [J[0] + Math.cos(m.ang) * dm, J[1] + Math.sin(m.ang) * dm], [J[0] + Math.cos(n.ang) * dn, J[1] + Math.sin(n.ang) * dn]]);
    }
  }
}

// Seat: what is done to a piece once, when it is let go, so that it sits in what it touches.
//   root  - a piece begun just short of another, and growing away from it, is run back along its own line until its
//           root is well inside. Its far end is never touched: ends stay free, as every blade's does in the references.
//   clad  - armour drawn along a blade it starts on takes the blade's direction. A plate that would lie wholly inside
//           the blade is pushed out to the side it already leans to, until it overhangs the blade's edge - armour
//           makes the silhouette, it is not a decal on it.
// Returns { A, B, w, fl } (new root, end, brush size, and which way round the plate is) or null when nothing changes.
function wingSeat(st, others, p) {
  const me = wingGeom(st, p);
  if (!me || !(p.join > 0)) return null;
  const G = others.map(o => wingGeom(o, p)).filter(q => q && q.kind !== 'joint' && q.kind !== 'vents');
  const loc = (q, P) => { const dx = P[0] - q.A[0], dy = P[1] - q.A[1]; return [(dx * q.u[0] + dy * q.u[1]) / q.L, -dx * q.u[1] + dy * q.u[0]]; };
  const across = q => -me.u[0] * q.u[1] + me.u[1] * q.u[0];       // how much of the piece's heading goes across q
  let A = me.A.slice(), B = me.B.slice(), w = st.w, fl = st.fl ? 1 : 0, host = null, near = null, moved = false;
  for (const q of G) {
    const [t, b] = loc(q, A);
    if (t < -0.03 || t > 1.03) continue;
    const h = q.half(clamp(t, 0, 1)), gap = Math.abs(b) - h, away = Math.sign(b) * across(q);
    if (gap <= 0) { host = q; near = null; break; }
    if (p.body > 0 && !['shard', 'panel', 'strut'].includes(me.kind) && !['shard', 'panel', 'strut'].includes(q.kind) && dist(A, q.A) < p.body * (me.H + q.H)) continue;      // blade root beside blade root: that pair is bridged into a body, not seated
    if (gap < 0.9 * 2 * me.H + 0.05 && away > 0.2 && (!near || gap < near.gap)) near = { q, gap, h, away };      // within about its own width (armour: its real width)
  }
  if (near) { const d = Math.min((near.gap + 0.45 * near.h) / near.away, 2.5 * 2 * me.H); A = [A[0] - me.u[0] * d, A[1] - me.u[1] * d]; host = near.q; moved = true; }
  if (st.kind === 'panel' && host && host.kind !== 'panel') {
    const al = me.u[0] * host.u[0] + me.u[1] * host.u[1], [tm, bm] = loc(host, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]);
    if (Math.abs(al) > 0.9 && tm > 0 && tm < 1 && Math.abs(bm) < host.half(tm) * 1.3) {
      const L = dist(A, B), sg = al > 0 ? 1 : -1, n = [-host.u[1], host.u[0]];
      B = [A[0] + sg * host.u[0] * L, A[1] + sg * host.u[1] * L];
      const [t0, b0] = loc(host, A), h0 = host.half(clamp(t0, 0, 1)), side = (Math.abs(b0) > 0.05 * h0 ? b0 : bm) >= 0 ? 1 : -1;
      const over = 1.3 * h0 - (Math.abs(b0) + me.H);     // how far short of overhanging the blade's edge its root is
      if (over > 0) { A = [A[0] + n[0] * side * over, A[1] + n[1] * side * over]; B = [B[0] + n[0] * side * over, B[1] + n[1] * side * over]; }
      moved = true;
    }
  }
  return moved ? { A, B, w, fl } : null;
}

// A Cut does not slash. On release it reads the piece it was drawn on and becomes one of the three things the design
// language takes out of a blade, fitted to that blade:
//   drawn along the blade, inside it     -> a slit that runs with the blade's edge and thins towards its end
//   a short stroke at an edge            -> a notch: a thorn-shaped bite standing on that edge, leaning the way the blade runs
//   a short stroke in the middle         -> vents: a row of slanted slots lined up with the blade
//   drawn right across                   -> a plate gap: a thin break leaning along the blade, never square across it
// Returns { pts: [root, end], kind, w } or null when there is no blade under the stroke (then it cuts as drawn).
function wingCutFit(st, others, p) {
  const me = wingGeom(st, p);
  if (!me) return null;
  const G = others.map(o => wingGeom(o, p)).filter(q => q && q.kind !== 'joint' && q.kind !== 'vents');
  const loc = (q, P) => { const dx = P[0] - q.A[0], dy = P[1] - q.A[1]; return [(dx * q.u[0] + dy * q.u[1]) / q.L, -dx * q.u[1] + dy * q.u[0]]; };   // [share of the way along, signed distance off the centre line]
  const ins = (q, P) => { const [t, b] = loc(q, P); return t > -0.02 && t < 1.02 && Math.abs(b) < q.half(clamp(t, 0, 1)); };
  const M = [(me.A[0] + me.B[0]) / 2, (me.A[1] + me.B[1]) / 2];
  let q = null, best = 0;
  for (const g of G) { const sc = (ins(g, M) ? 2 : 0) + (ins(g, me.A) ? 1 : 0) + (ins(g, me.B) ? 1 : 0); if (sc > best) { best = sc; q = g; } }
  if (!q) return null;
  const [ta, ba] = loc(q, me.A), [tb, bb] = loc(q, me.B), tm = clamp((ta + tb) / 2, 0.04, 0.96), hm = Math.max(q.half(tm), 1e-3);
  const inA = ins(q, me.A), inB = ins(q, me.B), along = Math.abs(me.u[0] * q.u[0] + me.u[1] * q.u[1]), nrm = [-q.u[1], q.u[0]];
  const P = (t, b) => [q.A[0] + q.u[0] * t * q.L + nrm[0] * b, q.A[1] + q.u[1] * t * q.L + nrm[1] * b];
  if (inA && inB && along > 0.8 && me.L > 2 * hm) {       // slit: keeps the same share of the blade's width all the way, so it runs with the edge
    const k = clamp((ba + bb) / 2 / hm, -0.62, 0.62), t0 = clamp(Math.min(ta, tb), 0.06, 0.9), t1 = clamp(Math.max(ta, tb), t0 + 0.05, 0.95);
    return { pts: [P(t0, k * q.half(t0)), P(t1, k * q.half(t1))], kind: 'spike', w: clamp(st.w, 0.02, 0.3 * hm) };
  }
  if (me.L < 3 * hm && inA && inB) {                     // vents: lined up with the blade, slots a little over half its width tall
    const len = Math.max(me.L, 2 * hm) / q.L, t0 = clamp(tm - len / 2, 0.04, 0.9), k = clamp((ba + bb) / 2 / hm, -0.3, 0.3);
    return { pts: [P(t0, k * q.half(t0)), P(Math.min(t0 + len, 0.96), k * q.half(Math.min(t0 + len, 0.96)))], kind: 'vents', w: 1.1 * hm };
  }
  if (me.L < 3.2 * hm && (inA || inB)) {                 // notch: foot on the edge nearest the outer end, point inwards and forwards
    const sd = (inA ? bb : ba) >= 0 ? 1 : -1, te = clamp(inA ? tb : ta, 0.05, 0.92), he = q.half(te), depth = clamp(me.L, 0.5 * he, 1.3 * he);
    const foot = P(te, sd * he * 1.12), dir = unit(q.u[0] * 0.75 - sd * nrm[0], q.u[1] * 0.75 - sd * nrm[1]);
    return { pts: [foot, [foot[0] + dir[0] * depth * 1.3, foot[1] + dir[1] * depth * 1.3]], kind: 'shard', w: clamp(st.w, 0.5 * depth, 1.1 * depth) };
  }
  // plate gap: through the point where it crossed, leaning 35 degrees off the blade's line, a little past both edges
  const tc = clamp(tm, 0.08, 0.92), hc = q.half(tc), sgn = (tb - ta) * (bb - ba) >= 0 ? 1 : -1, reach = hc * 1.25 / Math.sin(0.61);
  const d = unit(q.u[0] * Math.cos(0.61) + sgn * nrm[0] * Math.sin(0.61), q.u[1] * Math.cos(0.61) + sgn * nrm[1] * Math.sin(0.61)), C0 = P(tc, 0);
  return { pts: [[C0[0] - d[0] * reach, C0[1] - d[1] * reach], [C0[0] + d[0] * reach, C0[1] + d[1] * reach]], kind: 'plate', w: clamp(st.w, 0.03, 0.22 * hc) };
}

// Auto: what a stroke just drawn should be, from where it starts and stops among the pieces already there.
//   both ends in ink, and stubby      -> plate (it is bridging two things: body)
//   short for its width               -> shard (a thorn)
//   rooted in the flank of a blade    -> spike (a feather off that blade)
//   anything else                     -> lance
function wingPick(st, others, p) {
  const me = wingGeom(st, p);
  if (!me) return '';
  const G = others.map(o => wingGeom(o, p)).filter(Boolean);
  const inInk = P => G.some(q => { const h = wingAt(q, P); return h.d < Math.max(q.half(h.t), 0.2 * q.H); });
  const r = me.L / st.w, a = inInk(me.A), b = inInk(me.B);
  if (a && b && r < 8) return 'plate';
  if (r < 4.5) return 'shard';
  if (a && !wingSnap(st, others) && G.some(q => { const h = wingAt(q, me.A); return h.d < q.half(h.t) && h.t > 0.12; })) return 'spike';
  return '';
}

// Where a new lance should start: on the hub it was begun near, if any.
function wingSnap(st, others) {
  let best = null, bd = Infinity;
  for (const o of others) {
    if (o.pts.length < 4 || ['shard', 'plate', 'panel', 'strut', 'joint'].includes(o.kind)) continue;
    const d = Math.hypot(o.pts[0] - st.pts[0], o.pts[1] - st.pts[1]);
    if (d < Math.max(0.1, 0.5 * Math.max(o.w, st.w)) && d < bd) { bd = d; best = [o.pts[0], o.pts[1]]; }
  }
  return best;
}

// A fin or shard: a thorn standing on O, heading `ang`, `l` long and `b` wide at its foot. `lean` moves the point
// sideways a little, so one edge is the steeper one, as on a cut plate.
function wingThorn(O, ang, l, b, lean, contours) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, h = b / 2, k = lean * h * 0.5;
  contours.push(poly([[O[0] - dx * h * 0.6, O[1] - dy * h * 0.6], [O[0] + nx * h, O[1] + ny * h],
    [O[0] + dx * l * 0.45 + nx * (h * 0.5 + k), O[1] + dy * l * 0.45 + ny * (h * 0.5 + k)],
    [O[0] + dx * l, O[1] + dy * l],
    [O[0] + dx * l * 0.45 - nx * (h * 0.5 - k), O[1] + dy * l * 0.45 - ny * (h * 0.5 - k)], [O[0] - nx * h, O[1] - ny * h]]));
}

// A cut: the same outline wound the other way, so it takes ink away from the piece it lies in (a panel line, a slot,
// a pin hole). Ink of another piece lying over the same spot is left alone.
const wingCut = pts => poly(pts).slice().reverse().map((c, k) => [k ? 'L' : 'M', c[1], c[2]]);
const wingGon = (c, r, n, rot) => { const o = []; for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2; o.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); } return o; };

// One piece along the corners C. H = half its width at the root. What it is depends on `kind`:
//   lance (''): a wedge that narrows to a blunt end. The end's width follows the blade's length (`tip`, a share of the
//               length), so a short fat blade tapers hard and a long slender one hardly at all - as measured on the
//               reference blades. `tipStyle` shapes the end (cut on the slant, point, square chisel, forked),
//               `edge` one of its edges (clean, stepped like a stair, serrated), `seam` adds a panel line.
//   spike:      the same wedge run out to a sharp point.
//   shard:      a thorn - wide foot, sharp point.
//   plate:      a faceted slab, blunt at both ends, for the body between hubs.
function wingLance(C, H, p, flip, kind, contours) {
  const n = C.length, len = lengths(C), L = len[n - 1];
  if (L < 1e-4) return;
  const lance = !kind || kind === 'lance', tipS = lance ? p.tipStyle || 'cut' : 'cut', edge = lance ? p.edge || 'clean' : 'clean';
  const Ht = !lance || tipS === 'point' ? 0 : clamp(p.tip * L / 2, Math.min(0.1 * H, 0.004), 0.85 * H), cut = lance && tipS === 'cut' ? Math.min(2 * Ht * p.cut, L * 0.2) : 0;
  const u = Math.min(H, L * 0.1), k = lance ? clamp(p.notch, 0, 2) : 0;
  const lin = (s, K) => { let i = 1; while (i < K.length - 1 && K[i][0] < s) i++; const A = K[i - 1], B = K[i]; return A[1] + (B[1] - A[1]) * clamp((s - A[0]) / Math.max(B[0] - A[0], 1e-9), 0, 1); };
  const keys = kind === 'shard' ? [[0, H], [0.5 * L, 0.62 * H], [L, 0]]
    : kind === 'plate' ? [[0, 0.45 * H], [Math.min(0.2 * L, 1.2 * H), H], [L - Math.min(0.2 * L, 1.2 * H), 0.92 * H], [L, 0.35 * H]]
    : kind === 'spike' ? [[0, H], [L, 0]]
    : [0, 0.2, 0.38, 0.54, 0.68, 0.8, 0.9, 1].map(t => [t * (L - cut), Ht + (H - Ht) * (1 - Math.pow(t, p.belly))]).concat([[L, Ht]]);   // the edge bows out a little: full width for the first stretch, most of the taper near the end
  // Nothing on a blade repeats evenly: steps, teeth and nicks are placed and sized a little differently each time (by the stroke's seed).
  const sd = p._seed || 1, rr = i => rand01(i, sd);
  const steps = edge === 'step' ? [0.27, 0.5, 0.72].map((t, i) => [(t + 0.08 * (rr(20 + i) - 0.5)) * L, 0.1 + 0.1 * rr(30 + i)]) : [], pitch = Math.max(1.6 * H, L / 14), teeth = [];
  if (edge === 'serrate') for (let s = 0.14 * L, i = 0; s < 0.86 * L; s += pitch * (0.65 + 0.7 * rr(40 + i)), i++) teeth.push([s, 0.22 + 0.2 * rr(60 + i)]);
  const nicks = lance && p.seam > 0 && L > 8 * H ? [[(0.2 + 0.06 * rr(80)) * L, 0.22 + 0.14 * rr(81)], [(0.55 + 0.1 * rr(82)) * L, 0.16 + 0.12 * rr(83)]] : [];
  // Rooted in another piece (`_seat`): only the butt is kept inside the host (see below); the root keeps its full width.
  const seat = p._seat || null, neck = 0;      // (necking a fat root down to a thin host was tried and dropped: every shape in the references is widest where it leaves the mass)
  const side = (s, a, late) => {                        // a: where this edge steps in (only with `notch`)
    let v = lin(s, keys);
    if (neck) v = Math.min(v, neck + (H - neck) * clamp(s / (2.2 * H), 0, 1));
    if (k > 0) v *= 1 - 0.14 * k * clamp((s - a) / (0.4 * u), 0, 1);
    if (late) {
      for (const [sa, dep] of steps) v *= 1 - dep * clamp((s - sa) / (0.3 * u), 0, 1);           // a stair down the edge
      for (let j = 0; j + 1 < teeth.length; j++) if (s >= teeth[j][0] - 1e-9 && s < teeth[j + 1][0] - 1e-9) v *= 1 - teeth[j][1] * (1 - (s - teeth[j][0]) / (teeth[j + 1][0] - teeth[j][0]));   // saw teeth, each its own size
      if (cut > 0 && s > L - cut) v *= clamp((L - s) / cut, 0, 1);      // the slanted cut: this edge ends early
    } else for (const [sa, dep] of nicks) v *= 1 - Math.min(0.6, dep * p.seam) * Math.max(0, s < sa ? 1 - (sa - s) / (0.5 * u) : 1 - (s - sa) / (1.1 * u));   // a nick bitten out of the other edge
    return v;
  };
  let S = keys.map(q => q[0]).concat(neck ? [2.2 * H] : [], k > 0 ? [2.4 * u, 2.8 * u, 4.2 * u, 4.6 * u] : [], len.slice(1, -1), steps.flatMap(v => [v[0], v[0] + 0.3 * u]), teeth.flatMap(v => [v[0] - 1e-4 * L, v[0]]), nicks.flatMap(v => [v[0] - 0.5 * u, v[0], v[0] + 1.1 * u]));
  S = S.filter(s => s >= 0 && s <= L).sort((a, b) => a - b).filter((s, i, A) => !i || s - A[i - 1] > 1e-7);
  const seg = i => unit(C[i + 1][0] - C[i][0], C[i + 1][1] - C[i][1]);
  const left = [], right = [];
  for (const s of S) {
    let i = 0;
    while (i < n - 2 && len[i + 1] < s - 1e-9) i++;
    const t = (s - len[i]) / Math.max(len[i + 1] - len[i], 1e-9), P = [C[i][0] + (C[i + 1][0] - C[i][0]) * t, C[i][1] + (C[i + 1][1] - C[i][1]) * t];
    let [ux, uy] = seg(i), nx = -uy, ny = ux;
    if (i < n - 2 && Math.abs(s - len[i + 1]) < 1e-6) {    // on a corner: mitre
      const [vx, vy] = seg(i + 1), mx = nx - vy, my = ny + vx, ml2 = mx * mx + my * my;
      if (ml2 > 0.5) { nx = mx * 2 / ml2; ny = my * 2 / ml2; }
    }
    const wl = side(s, 2.4 * u, true), wr = side(s, 4.2 * u, false), a = flip ? wr : wl, b = flip ? wl : wr;
    left.push([P[0] + nx * a, P[1] + ny * a]);
    if (a + b > 1e-9) right.push([P[0] - nx * b, P[1] - ny * b]);
  }
  const d0 = seg(0), d1 = seg(n - 2), E = C[n - 1], back = kind === 'plate' ? 0.3 : kind === 'shard' ? 0.5 : 0.8;
  const fork = tipS === 'fork' && Ht > 0 ? [[E[0] - d1[0] * Math.min(5 * Ht, 0.14 * L), E[1] - d1[1] * Math.min(5 * Ht, 0.14 * L)]] : [];   // a V bitten out of the end
  const bk = seat ? Math.min(back * H, 0.85 * seat.depth) : back * H;       // the butt never comes out of the far side of the host
  contours.push(poly([[C[0][0] - d0[0] * bk, C[0][1] - d0[1] * bk], ...left, ...fork, ...right.reverse()]));
}

// Armour plate from A to B, `Hp` to each side at its root. Built by the same rules as the blades: a solid shape with no
// lines or holes inside it, wide where it starts and running out to a slanted end, one edge straighter than the other,
// and never quite the same twice (`seed`). Five cuts.
function wingPanel(A, B, Hp, p, flip, seed, contours) {
  const L = dist(A, B), [ux, uy] = unit(B[0] - A[0], B[1] - A[1]), sg = flip ? -1 : 1;
  Hp = Math.min(Hp, 0.3 * L);
  const at = (a, b) => [A[0] + ux * a - uy * b * sg, A[1] + uy * a + ux * b * sg];
  const R = i => 1 + p.vary * 0.6 * (2 * rand01(i, seed) - 1), bm = p._seat ? Math.min(0.14, 0.85 * p._seat.depth / L) : 0.14, add = q => contours.push(poly(q.map(v => at(Math.max(v[0], -bm) * L, v[1] * Hp))));   // (seated: what lies behind the root stays inside the host)
  const kind = p.panel;
  // Armour is flat. Vents are never put on a plate for you: they are cut by hand (the Vents piece, or an Alt dab).
  // With `detail` on, a plate carries the slits that run with its edge; off (the default) it is a bare silhouette.
  const gb = Math.max(0.1, 0.02 / Hp) * p.detail;
  const sub = q => { if (p.detail > 0) contours.push(wingCut(q.map(v => at(v[0] * L, v[1] * Hp)))); };
  const slit = (a0, b0, a1, b1) => sub([[a0, b0 + gb], [a1, b1 + gb * 0.45], [a1, b1 - gb * 0.45], [a0, b0 - gb]]);
  if (kind === 'jet') {                                  // jet fin: a swept wing - straight leading edge, stepped trailing edge, and a clipped end, never a point
    const st = 0.3 * R(1), tip = 0.3 * R(2);
    add([[-0.04, 0], [0, 1], [st, 0.96], [st + 0.06, 0.64], [0.95, tip + 0.06], [1, tip - 0.08], [1, -0.14], [0.52, -0.5 * R(3)], [0.08, -0.84]]);
    slit(st + 0.04, 0.56, 0.84, 0.2);
  } else if (kind === 'vane') {                          // vane: a long wing blade, a slit running out from its shoulder step, vents at the root
    const st = 0.33 * R(1);
    add([[-0.04, 0], [0, 1], [st, 0.93], [st + 0.05, 0.58], [1, 0.05], [0.985, -0.07], [0.5, -0.58 * R(2)], [0.09, -0.86]]);
    slit(st + 0.035, 0.6, 0.88, 0);
  } else if (kind === 'pauldron') {                      // pauldron: a long lower plate with a shorter shoulder plate laid over it
    const e = R(1);
    add([[-0.03, -0.3], [0, 0.22], [0.34, 0.26], [1, -0.2], [0.97, -0.34], [0.45, -0.76 * R(2)], [0.05, -0.9]]);
    add([[0.02, 0.42], [0.07, 1], [0.4 * e, 0.96], [0.6 * e, 0.46], [0.33, 0.42]]);
    slit(0.42, -0.42, 0.9, -0.28);
  } else if (kind === 'greave') {                        // greave: a long limb plate with a knee, a forked end, vents and two slits
    add([[-0.03, 0], [0, 0.7], [0.1, 1], [0.22, 0.95], [0.3, 0.62], [0.7, 0.4], [1, 0.12], [0.9, 0.02], [0.97, -0.14], [0.6, -0.42], [0.28, -0.6 * R(2)], [0.06, -0.8]]);
    slit(0.36, 0.3, 0.8, 0.17);
    slit(0.38, -0.3, 0.72, -0.2);
  } else if (kind === 'crest') {                         // crest: a centre piece, a V of slits closing on its point
    add([[0, 0], [0.1, 0.95], [0.42, 0.7 * R(1)], [1, 0], [0.42, -0.7 * R(1)], [0.1, -0.95]]);
    slit(0.3, 0.42, 0.86, 0.04); slit(0.3, -0.42, 0.86, -0.04);
  } else if (kind === 'fin') {                           // fin: a short stepped blade with a pair of vents
    add([[-0.03, 0], [0, 1], [0.22 * R(1), 0.9], [0.28 * R(1), 0.55], [1, 0], [0.5, -0.5], [0.08, -0.8]]);
  } else if (kind === 'pod') {                           // pod: a chunky wing block over a shorter jaw, its end cut on the slant
    add([[0, 0.2], [0.06, 1], [0.5, 1], [0.62, 0.8], [1, 0.55 * R(1)], [0.96, 0.1], [0.5, -0.05], [0.1, -0.05]]);
    add([[0.04, -0.22], [0.45, -0.24], [0.8, -0.08], [0.74 * R(2), -0.5], [0.3, -0.86], [0.08, -0.7]]);
  } else if (kind === 'slat') {                          // slats: three loose slivers riding side by side, each shorter and starting later
    const len = [1, 0.7 * R(1), 0.44 * R(2)], off = [0.72, -0.1, -0.84], th = [0.26, 0.22, 0.16];
    for (let i = 0; i < 3; i++) { const a0 = 0.11 * i * R(3 + i), a1 = Math.min(1, a0 + len[i]), b = off[i]; add([[a0, b + th[i]], [a1 - 0.07, b + th[i]], [a1, b - th[i] * 0.6], [a0 + 0.05, b - th[i]]]); }
  } else if (kind === 'chevron') {                       // chevrons: a spine of V shapes pointing down the stroke, each smaller than the last
    const cnt = clamp(Math.round(L / (1.3 * Hp)), 3, 8), sz = [];
    let sum = 0;
    for (let i = 0; i < cnt; i++) { sz.push((1 - 0.72 * i / (cnt - 1)) * R(i + 1)); sum += sz[i]; }
    let a = 0;
    for (let i = 0; i < cnt; i++) { const d = sz[i] / sum, e = a + d * 0.86, m = sz[i]; add([[e, 0], [a + d * 0.3, m], [a, m], [a + d * 0.5, 0], [a, -m], [a + d * 0.3, -m]]); a += d; }
  } else if (kind === 'block') {                         // block: a heavy faceted plate with a bite out of its lower edge
    add([[0, 0.1], [0.12, 1], [0.7, 0.8 * R(1)], [1, 0.2], [0.8, -0.2], [0.86, -0.76], [0.3, -1], [0.18, -0.45 * R(2)], [0.02, -0.4]]);
    slit(0.24, 0.5, 0.78, 0.32);
  } else if (kind === 'split') {                         // twin: two blades from one root, the lower one shorter, an open V between them
    const b = 0.72 * R(1);
    add([[-0.05, 0], [0, 1], [0.5, 0.78], [1, 0.4], [0.97, 0.22], [0.3 * R(2), 0.04], [b, -0.42], [b - 0.03, -0.62], [0.1, -0.9]]);
  } else if (kind === 'vent') {                          // rake: the far half splits into three fingers of different lengths
    const f2 = 0.86 * R(1), f3 = 0.68 * R(2);
    add([[-0.05, 0], [0, 1], [0.6, 0.86], [1, 0.62], [0.98, 0.45], [0.5 * R(3), 0.3], [f2, 0.14], [f2 - 0.02, -0.08], [0.42 * R(4), -0.28], [f3, -0.5], [f3 - 0.03, -0.72], [0.1, -0.92]]);
  } else if (kind === 'arm') {                           // arm: a limb with a knuckle at the root and one spur leaving its back
    const sp = 0.4 * R(1);
    add([[-0.06, 0], [0, 0.8], [0.1, 1], [0.22, 0.72], [sp, 1.5 * R(2)], [sp - 0.05, 0.6], [0.95, 0.2], [1, 0], [0.96, -0.16], [0.3, -0.6], [0.05, -0.86]]);
  } else if (kind === 'shield') {                        // guard: a lopsided kite with a hook thrown back from its shoulder
    add([[0, 0], [-0.13 * R(1), 0.92], [0.1, 0.74], [0.3 * R(2), 1], [1, 0.1], [0.96, -0.1], [0.45, -0.56], [0.12, -0.72]]);
  } else {                                               // slab: a broad blade with one shoulder stepping in, cut on the slant
    const st = 0.32 * R(1);
    add([[-0.05, 0], [0, 1], [st, 0.95], [st + 0.06, 0.62], [0.94, 0.3], [1, -0.04], [0.97, -0.28], [0.5, -0.64 * R(2)], [0.08, -0.82]]);
  }
}

// A hub: a burst of thorns of different lengths round a small faceted core. No two come out alike.
function wingHub(O, r, rot, seed, flip, contours) {
  const sg = flip ? -1 : 1, n = 5 + Math.floor(rand01(1, seed) * 3), ring = [], big = Math.floor(rand01(2, seed) * n);
  for (let i = 0; i < n; i++) {
    const a = rot + sg * (i + 0.7 * (rand01(10 + i, seed) - 0.5)) * 2 * Math.PI / n, l = r * (0.55 + 0.6 * rand01(20 + i, seed)) * (i === big ? 1.6 : 1);
    wingThorn(O, a, l, clamp(0.34 * l, 0.3 * r, 0.6 * r), sg * (rand01(30 + i, seed) * 2 - 1), contours);
    ring.push([O[0] + Math.cos(a) * r * 0.42, O[1] + Math.sin(a) * r * 0.42]);
  }
  contours.push(poly(ring));
}

// A link: a slender tapering bar, with a lopsided knuckle where it starts and a smaller one where it ends.
function wingLink(A, B, H, flip, contours) {
  const [ux, uy] = unit(B[0] - A[0], B[1] - A[1]), a = 0.8 * H, b = 0.2 * H, sg = flip ? -1 : 1, ang = Math.atan2(uy, ux);
  contours.push(poly([[A[0] - ux * 0.5 * H, A[1] - uy * 0.5 * H], [A[0] - uy * a, A[1] + ux * a], [B[0] - uy * b, B[1] + ux * b], [B[0] + ux * 0.5 * H, B[1] + uy * 0.5 * H], [B[0] + uy * b, B[1] - ux * b], [A[0] + uy * a, A[1] - ux * a]]));
  wingThorn(A, ang + sg * 1.9, 1.7 * H, 1.1 * H, sg * 0.6, contours);
  wingThorn(A, ang - sg * 2.5, 1.0 * H, 0.9 * H, -sg * 0.4, contours);
  wingThorn(B, ang - sg * 2.1, 1.1 * H, 0.7 * H, sg * 0.5, contours);
}

// The look a stroke was drawn with travels with the stroke (`sty`), so one design can mix blade ends, edges and armour
// cuts: changing the look in the panel only changes what is drawn next. For armour it is the cut; for a blade it is
// end | edge | nicks | notch | side feathers | fan | belly | end width.
const WING_STY = ['tipStyle', 'edge', 'seam', 'notch', 'feathers', 'fan', 'belly', 'tip'];
function wingStyleOf(p, kind) {
  return kind === 'panel' ? p.panel + '|' + p.vent : kind === 'vents' ? p.vent : ['strut', 'joint'].includes(kind) ? '' : WING_STY.map(k => p[k]).join('|');
}
function wingStyled(p, kind, sty) {
  if (!sty) return p;
  const D = NODE_DEFS.wing.params, o = { ...p };
  if (kind === 'panel') { const [cut, vent] = sty.split('|'); if (D.panel.options.includes(cut)) o.panel = cut; if (D.vent.options.includes(vent)) o.vent = vent; return o; }   // armour: its cut and its vent type
  if (kind === 'vents') { if (D.vent.options.includes(sty)) o.vent = sty; return o; }
  sty.split('|').forEach((v, i) => {
    const k = WING_STY[i], d = k && D[k];
    if (!d) return;
    if (d.options) { if (d.options.includes(v)) o[k] = v; } else if (v !== '' && Number.isFinite(+v)) o[k] = clamp(+v, d.min, d.max);
  });
  return o;
}

// Soften: the references are not knife-sharp. Every corner of an outline is taken off with a small round, and a needle
// point becomes a blunt soft end, the way the printed artwork reads. `r` = the round's size; a corner never gives up
// more than 0.4 of either edge beside it, so thin slits and small vents keep their shape and just lose their spikes.
// The outline keeps its direction, so a cut stays a cut.
function wingSoft(c, r) {
  if (r <= 0 || c.length < 3 || c.some((q, i) => q[0] !== (i ? 'L' : 'M'))) return c;
  const P = c.map(q => [q[1], q[2]]), n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], d = P[(i + 1) % n], la = dist(a, b), lb = dist(b, d);
    if (la < 1e-6 || lb < 1e-6) { out.push(b); continue; }
    const ux = (b[0] - a[0]) / la, uy = (b[1] - a[1]) / la, vx = (d[0] - b[0]) / lb, vy = (d[1] - b[1]) / lb;
    const turn = Math.acos(clamp(ux * vx + uy * vy, -1, 1));            // 0 = straight on
    if (turn < 0.12) { out.push(b); continue; }
    const t = Math.min(r * Math.tan(turn / 2), 2.2 * r, 0.4 * la, 0.4 * lb), p0 = [b[0] - ux * t, b[1] - uy * t], p1 = [b[0] + vx * t, b[1] + vy * t];
    for (let k = 0; k <= 4; k++) { const s = k / 4, e = 1 - s; out.push([e * e * p0[0] + 2 * e * s * b[0] + s * s * p1[0], e * e * p0[1] + 2 * e * s * b[1] + s * s * p1[1]]); }
  }
  return out.map((q, k) => [k ? 'L' : 'M', q[0], q[1]]);
}

// One drag = a whole wing, built only from the references' own pieces (stepped feathers, fat blades, thorns).
// The drag is the leading feather or blade; the rest are laid to the side the hand bowed towards
// (downwards on the page if it did not), in the layout picked as `wing`. Returns ordinary pieces, each a stroke of
// its own, so they can be moved, erased and added to afterwards: [{ pts: [root, end], kind, wk: width factor }].
function wingMulti(p, st, flat) {
  if (st.kind !== 'wing') return null;
  const P = toPts(flat), A = P[0], B = P[P.length - 1], L = dist(A, B);
  if (P.length < 2 || L < 3 * st.w) return [{ pts: [A, B], kind: '' }];
  const u = unit(B[0] - A[0], B[1] - A[1]);
  let bow = 0;
  for (const c of P) { const d = ((c[0] - A[0]) * u[1] - (c[1] - A[1]) * u[0]); if (Math.abs(d) > Math.abs(bow)) bow = d; }
  // feathers trail on the hollow side of the drawn curve; a straight drag puts them below the spar
  const sd = Math.abs(bow) > 0.04 * L ? Math.sign(bow) : (u[0] >= 0 ? 1 : -1), rad = Math.PI / 180;
  const head = ang => { const c = Math.cos(sd * ang), sn = Math.sin(sd * ang); return [u[0] * c - u[1] * sn, u[1] * c + u[0] * sn]; };
  const n = clamp(Math.round(p.quills), 2, 14), fall = p.falloff, out = [], w = st.w;
  // No two feathers alike: each one's place, heading, length and weight is off by a little (the stroke's seed decides).
  const v = p.vary / 0.3, sdd = st.seed || 1, jit = (i, amt) => 1 + amt * v * (2 * rand01(i, sdd) - 1), R01 = i => rand01(i, sdd);
  const at = (O, ang, d) => { const h = head(ang); return [O[0] + h[0] * d, O[1] + h[1] * d]; };
  // The pieces a wing is made of, all in the references' own shapes:
  //   feather - a jet fin (the Jet armour cut): broad binder at the root, a step in the trailing edge, a clipped end.
  //             `f` = its width in brush sizes. The step faces the side the wing trails to.
  //   blade   - a lance with a blunt cut end;  thorn - a short fat shard at a hub (softened, never a needle).
  const feather = (O, ang, len, f) => out.push({ pts: [O, at(O, ang, len)], kind: 'panel', sty: 'jet|' + p.vent, wk: f / p.panelW, flip: sd < 0 });
  // A wing never ends in a needle, whatever look is in hand: its blades are cut off blunt, with no side feathers of their own.
  const blunt = ['cut', p.edge === 'serrate' ? 'clean' : p.edge, 0, p.notch, 0, p.fan, p.belly, Math.max(p.tip, 0.04)].join('|');
  const blade = (O, ang, len, wk, kind) => out.push({ pts: [O, at(O, ang, len)], kind: kind === 'plate' ? 'plate' : '', wk, sty: blunt });
  const thorn = (O, ang, len, wk) => out.push({ pts: [O, at(O, ang, len)], kind: 'shard', wk });
  // uneven shares of a whole: where k things fall along 0..1 when no two gaps are equal
  const shares = (k, k0) => { const q = []; let sum = 0; for (let i = 0; i < k; i++) { q.push(0.6 + 0.8 * v * R01(k0 + i) + 0.4 * (1 - v)); sum += q[i]; } let acc = 0; return q.map(x => (acc += x / sum)); };
  const design = p.wing, sp = p.spread * rad;
  if (design === 'comb') {
    // Sweep: a broad spar, and feathers leaving it one after another along its first half, all trailing nearly the
    // same way and reaching almost as far as the spar - a wing folded back.
    blade(A, 0, L, 1.25, '');
    const pos = shares(n, 100), lean = (8 + 0.3 * p.sweep) * rad;
    for (let i = 0; i < n; i++) {
      const t = 0.04 + 0.42 * (pos[i] - pos[0] * 0.5), O = at(A, 0, t * L);
      feather(O, lean * (0.7 + 0.6 * (i + 1) / n) * jit(200 + i, 0.12), (1 - t) * L * (0.98 - 0.09 * i) * jit(300 + i, 0.08), 1.6 * Math.pow(0.95, i));
    }
  } else if (design === 'tier') {
    // Two tiers: a few long feathers fanned from the hinge, and a second, shorter row under them from a hinge a little lower.
    const top = Math.ceil(n / 2), low = n - top, pos = shares(top, 100), pl = low ? shares(low, 150) : [], O2 = at(A, Math.PI / 2, 0.7 * w);
    for (let i = 0; i < top; i++) feather(A, i ? sp * 0.55 * pos[i - 1] : 0, L * Math.pow(fall, i) * jit(300 + i, 0.08), 1.8 * Math.pow(0.95, i));
    for (let i = 0; i < low; i++) feather(O2, sp * (0.5 + 0.7 * pl[i]), L * 0.58 * Math.pow(fall, i) * jit(350 + i, 0.1), 1.4 * Math.pow(0.95, i));
    blade(at(A, Math.PI, 0.5 * w), sp * 0.5, 1.9 * w, 1.6, 'plate');
  } else if (design === 'stack') {
    // Feathers: fat blades side by side from one root, each a step out, a few degrees round and shorter - the upper
    // left of the first reference.
    blade(A, 0, L, 1.1, '');
    for (let i = 1; i < n; i++) { const o = i * 0.7 * w * jit(100 + i, 0.2); blade(at(at(A, Math.PI / 2, o), 0, i * 0.35 * w), i * 7 * rad * jit(200 + i, 0.3), L * Math.pow(fall, i) * jit(300 + i, 0.1), Math.pow(0.95, i), R01(400 + i) < 0.35 ? 'spike' : ''); }
  } else if (design === 'crest') {
    // Cross: the first reference, laid out from its own measurements (headings in degrees from the drag, lengths and
    // root distances as shares of the drag, widths in brush sizes). The drag is the long upper blade, from the middle
    // of the figure to its tip. Two long blades run opposite ways, a third leaves below the first, three shorter
    // ones stand in the quarter behind it; the roots sit apart round the middle, so Body closes them into the mass.
    const D = d => d * rad, O = (ang, r) => at(A, D(ang), r * L);
    for (const [ra, rr, ang, len, wk, kind] of [[0, 0.25, 0, 0.75, 1, ''], [185, 0.25, 185, 0.71, 1.23, ''], [113, 0.14, 33, 0.85, 1.1, ''],
      [205, 0.12, -116, 0.7, 0.63, ''], [185, 0.45, -104, 0.52, 0.8, ''], [-8, 0.28, -130, 0.5, 0.77, '']])
      blade(O(ra, rr), D(ang) * jit(20 + ang, 0.03), len * L * jit(40 + ang, 0.05), wk, kind);
    for (const [ra, rr, ang, len, wk] of [[185, 0.07, -76, 0.16, 0.55], [0, 0.17, -77, 0.35, 0.9], [0, 0.24, -54, 0.13, 0.55], [100, 0.18, 192, 0.2, 0.45]])
      thorn(O(ra, rr), D(ang) * jit(60 + ang, 0.04), len * L * jit(80 + ang, 0.12), wk);
  } else if (design === 'pair') {
    // Lances: one half of the second reference, from its own measurements (draw it with Mirror on for the whole
    // figure). The drag is the outer lance. The inner one leaves the same hub 37 degrees round and a little shorter;
    // a fat spike is thrown back behind the hub, leaning the inner way; two long thorns and a short one stand on the
    // outer side; a second small cluster rides on the outer lance a sixth of the way down.
    const D = d => d * rad;
    blade(A, 0, L, 1, '');
    blade(at(A, D(60), 0.03 * L), D(37) * jit(11, 0.04), 0.83 * L * jit(12, 0.03), 1.05, '');
    thorn(A, D(197) * jit(13, 0.02), 0.25 * L * jit(14, 0.1), 2.0);
    for (const [ang, len, wk] of [[-110, 0.21, 0.75], [-117, 0.22, 0.45], [-59, 0.07, 0.5]]) thorn(A, D(ang) * jit(20 + ang, 0.03), len * L * jit(30 + ang, 0.12), wk);
    const O2 = at(A, 0, 0.17 * L);
    for (const [ang, len, wk] of [[-142, 0.15, 0.75], [-83, 0.07, 0.6], [-11, 0.08, 0.65]]) thorn(O2, D(ang) * jit(40 + ang, 0.03), len * L * jit(50 + ang, 0.12), wk);
  } else {
    // Fan: a wing opened from its hinge. The drag is the leading feather; the others open from the same hinge over
    // `spread`, each shorter than the last, a broad plate over the hinge where their binders pile up.
    const pos = shares(n - 1, 100);
    for (let i = 0; i < n; i++) feather(A, i ? sp * pos[i - 1] : 0, L * Math.pow(fall, i) * jit(300 + i, 0.08), 1.9 * Math.pow(0.95, i));
    blade(at(A, Math.PI, 0.5 * w), sp * 0.5, 2.2 * w, 1.9, 'plate');
  }
  return out;
}

// The fins of a hub at O. `a0` = heading of the blade that owns it, `dirs` = headings of the other blades there.
// Fins are sized from the blade's length (`size`), since that is what the references do: a long slender lance carries
// long spikes, a short fat one short ones.
function wingFins(O, a0, dirs, L, w, p, seed, flip, contours) {
  const TAU = Math.PI * 2, sg = flip ? -1 : 1, rel = a => ((sg * (a - a0)) % TAU + TAU) % TAU;
  const occ = [0, ...dirs.map(rel)].sort((a, b) => a - b);
  let mx = 0, my = 0, r = 0;
  for (const a of occ) { mx += Math.cos(a); my += Math.sin(a); }
  const m = Math.hypot(mx, my) / occ.length, mean = Math.atan2(my, mx);    // m near 1: the blades all go one way, so there is a "behind"
  const R = () => rand01(++r, seed), vary = () => 1 + p.vary * (2 * R() - 1);
  const base = p.size * L, fins = [];
  const add = (a, t) => {
    const back = (1 - Math.cos(a - mean)) / 2;
    const f = m * (0.55 + (p.tail - 0.55) * back * back) + (1 - m) * (0.6 + 0.4 * Math.sin(Math.PI * t));
    fins.push({ a, l: Math.max(base * f * vary(), 0.6 * w) });
  };
  for (let i = 0; i < occ.length; i++) {
    const g0 = occ[i], g1 = i + 1 < occ.length ? occ[i + 1] : occ[0] + TAU, G = g1 - g0;
    if (G < 1) continue;                                  // blades too close together for anything between them
    const lo = g0 + 0.5, span = g1 - 0.5 - lo;
    const cnt = Math.max(1, Math.round(span / (1.05 / Math.max(p.fins, 0.05))));
    for (let j = 0; j < cnt; j++) { const a = lo + span * (j + 0.5 + (R() - 0.5) * 0.6 * p.vary) / cnt; add(a, (a - g0) / G); }
  }
  const ring = occ.map(a => ({ a, r: 0.5 * w }));
  for (const f of fins) {
    wingThorn(O, a0 + sg * f.a, f.l, clamp(0.3 * f.l, 0.35 * w, w), sg * (R() < 0.5 ? 1 : -1) * R(), contours);
    ring.push({ a: f.a, r: p.hub * w * (0.5 + 0.2 * R()) });
  }
  ring.sort((a, b) => a.a - b.a);                         // the body of the hub: a faceted plate under the roots
  if (ring.length >= 3) contours.push(poly(ring.map(v => [O[0] + Math.cos(a0 + sg * v.a) * v.r, O[1] + Math.sin(a0 + sg * v.a) * v.r])));
}

const NODE_DEFS = {
  stroke: { name: 'Stroke', out: 'path', params: {}, hint: 'The line you draw' },

  /* ----- line effects: path -> path ----- */

  smooth: {
    name: 'Smooth', in: 'path', out: 'path', hint: 'Redraw a shaky line as clean sweeping curves',
    params: { amount: num(0.5, 0, 1, 0.05) },
    fn: perLine((q, p, w) => {
      if (p.amount <= 0) return q;
      const a0 = CUR.precise ? Math.min(p.amount, 0.15) : p.amount;                 // a stroke drawn Precise stays where it was drawn
      const amount = CUR.measured ? Math.min(a0, TUNE.measured) : CUR.traced ? Math.min(a0, TUNE.traced) : a0;   // snapped to a picture: only take the kinks off
      const pts = [q.pts[0]], src = [0];                    // drop repeated points, they confuse the fit
      q.pts.forEach((c, i) => { if (i && dist(c, pts[pts.length - 1]) > 1e-4) { pts.push(c); src.push(i); } });
      if (pts.length < 3) return q;
      const length = lengths(pts)[pts.length - 1];
      // How far the clean curve may wander from what was drawn. Kept small: the cleanliness comes from the line
      // being redrawn as smooth curve pieces, not from moving it. A little more for thicker lines (their edges
      // exaggerate every wobble), and never so much that a short stroke loses its bend.
      // How far the clean curve may sit from what was drawn. This is a plain strength setting: slow hand wobble
      // cannot be told apart from an intended curve, so the brush does not try to guess. High = clean sweeps
      // from a shaky hand; low = follow the stroke closely (for careful tracing).
      const tol = Math.max(0.004, Math.min(TUNE.smoothTol * amount * amount * (0.2 + 0.15 * w), length * 0.05));
      let pr = src.map(i => q.pr[i]);                       // even out thickness along the line as well
      for (let k = 0; k < Math.round(p.amount * 4); k++) pr = pr.map((v, i) => (i && i < pr.length - 1) ? (pr[i - 1] + 2 * v + pr[i + 1]) / 4 : v);
      const out = [], opr = [];
      for (const s of fitCurve(pts, tol)) {
        const steps = Math.max(2, Math.ceil((dist(s.b[0], s.b[1]) + dist(s.b[1], s.b[2]) + dist(s.b[2], s.b[3])) / 0.12));
        for (let k = out.length ? 1 : 0; k <= steps; k++) {
          const t = k / steps, f = s.i0 + t * (s.i1 - s.i0), i = Math.min(Math.floor(f), pr.length - 2);
          out.push(s.at(t));
          opr.push(pr[i] + (pr[i + 1] - pr[i]) * (f - i));
        }
      }
      return out.length >= 2 ? { pts: out, pr: opr } : q;
    }),
  },
  simplify: {
    name: 'Simplify', in: 'path', out: 'path', hint: 'Reduce to a few straight runs',
    params: { detail: num(1, 0.1, 5, 0.1) },
    fn: perLine((q, p, w) => {
      const idx = rdp(q.pts, p.detail * w * 0.4);
      return { pts: idx.map(i => q.pts[i]), pr: idx.map(i => q.pr[i]) };
    }),
  },
  snap: {
    name: 'Angle snap', in: 'path', out: 'path', hint: 'Force runs onto fixed angles (use after Simplify)',
    params: { angle: num(45, 15, 90, 15), rotate: num(0, 0, 45, 1) },
    fn: perLine((q, p) => {
      const step = p.angle * Math.PI / 180, turn = p.rotate * Math.PI / 180, pts = [q.pts[0].slice()], pr = [q.pr[0]];
      let lastA = null;
      for (let k = 1; k < q.pts.length; k++) {
        const a = q.pts[k - 1], b = q.pts[k], len = dist(a, b);
        if (len < 1e-6) continue;
        const ang = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) - turn) / step) * step + turn, prev = pts[pts.length - 1];
        const np = [prev[0] + Math.cos(ang) * len, prev[1] + Math.sin(ang) * len];
        if (lastA !== null && Math.abs(ang - lastA) < 1e-6) { pts[pts.length - 1] = np; pr[pr.length - 1] = q.pr[k]; }
        else { pts.push(np); pr.push(q.pr[k]); }
        lastA = ang;
      }
      return { pts, pr };
    }),
  },
  jitter: {
    name: 'Roughen', in: 'path', out: 'path', hint: 'Shaky, hand-made wobble',
    params: { amount: num(0.15, 0, 1, 0.01), scale: num(0.6, 0.2, 3, 0.1) },
    fn: perLine((q0, p, w, seed, pi) => {
      const q = resample(q0, 0.12), n = q.pts.length, len = lengths(q.pts);
      const pts = q.pts.map((c, i) => {
        if (!i || i === n - 1) return c;
        const a = q.pts[i - 1], b = q.pts[i + 1], l = dist(a, b) || 1;
        const d = noise(len[i] / (p.scale * w), seed + pi * 7) * p.amount * w * 1.6;
        return [c[0] - (b[1] - a[1]) / l * d, c[1] + (b[0] - a[0]) / l * d];
      });
      return { pts, pr: q.pr };
    }),
  },
  wave: {
    name: 'Wave', in: 'path', out: 'path', hint: 'Regular ripple along the line',
    params: { height: num(0.4, 0, 3, 0.05), length: num(2, 0.3, 10, 0.1) },
    fn: perLine((q0, p, w) => {
      const q = resample(q0, 0.12), n = q.pts.length, len = lengths(q.pts);
      const pts = q.pts.map((c, i) => {
        const a = q.pts[Math.max(i - 1, 0)], b = q.pts[Math.min(i + 1, n - 1)], l = dist(a, b) || 1;
        const d = Math.sin(len[i] / (p.length * w) * Math.PI * 2) * p.height * w;
        return [c[0] - (b[1] - a[1]) / l * d, c[1] + (b[0] - a[0]) / l * d];
      });
      return { pts, pr: q.pr };
    }),
  },
  taper: {
    name: 'Taper', in: 'path', out: 'path', hint: 'Thin out the ends',
    params: { start: num(0.3, 0, 1, 0.05), end: num(0.3, 0, 1, 0.05), min: num(0.1, 0, 1, 0.01), curve: num(1, 0.3, 3, 0.05),
      joined: opt('stay thick', ['stay thick', 'taper']) },
    fn: perLine((q0, p, w) => {
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
      const pr = q.pr.map((v, i) => {
        const s = len[i] / total;
        // the two ramps (in from the start, in from the end) are blended where they meet, so the widest
        // point is a smooth belly rather than a corner on the blade's edge
        // an end buried in another stroke keeps its full width (it is a root, not a tip)
        const keep = p.joined === 'stay thick' ? CUR.join : [false, false];
        const a = p.start > 0 && !keep[0] ? Math.max(s / p.start, 1e-4) : 1e4, b = p.end > 0 && !keep[1] ? Math.max((1 - s) / p.end, 1e-4) : 1e4;
        const f = Math.pow(Math.pow(a, -5) + Math.pow(b, -5) + 1, -1 / 5);
        let fit = 1;                                                    // tuck a joined end inside its host
        [[len[i], 0], [total - len[i], 1]].forEach(([d, e]) => {
          if (!keep[e] || !CUR.host[e]) return;
          const cap = Math.min(1, 0.8 * CUR.host[e] / w), t = clamp(d / (1.2 * w), 0, 1), ease = t * t * (3 - 2 * t);
          fit = Math.min(fit, cap + (1 - cap) * ease);
        });
        return v * Math.max(p.min, Math.pow(f, p.curve)) * fit;         // curve < 1 = leaf, > 1 = needle
      });
      return { pts: q.pts, pr };
    }),
  },
  thread: {
    name: 'Thread', in: 'path', out: 'path', hint: 'A stroke much thinner than the one it grows out of runs out into a long needle, like a hair of ink pulled from the mass',
    // ratio: how much thinner than its host a stroke must be to count as a thread
    // length: how much of the thread's length the taper takes     curve: < 1 stays full longer, > 1 thins sooner
    // vary: how much a thread swells and pinches along its length the way the reference's threads do
    params: { ratio: num(0.55, 0.1, 1, 0.05), length: num(0.7, 0.1, 1, 0.05), curve: num(0.8, 0.3, 2, 0.05), vary: num(0, 0, 1, 0.05) },
    fn: perLine((q0, p, w, seed) => {
      const e = CUR.join[0] && CUR.host[0] ? 0 : CUR.join[1] && CUR.host[1] ? 1 : -1;     // the end that grows out of a host
      if (e < 0 || w >= p.ratio * CUR.host[e]) return q0;
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
      const lib = SEEDS().threads, prof = lib.length && p.vary > 0 ? lib[dealSeed(lib, 'outline.threads')] : null;
      const along = f => { const x = clamp(f, 0, 1) * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(x)), u = x - i; return prof[i] * (1 - u) + prof[i + 1] * u; };
      return { pts: q.pts, pr: q.pr.map((v, i) => {
        const d = e === 0 ? total - len[i] : len[i];                                        // distance from the free end
        const sw = prof ? 1 - p.vary * (1 - along(len[i] / total)) : 1;
        return v * sw * Math.max(0.03, Math.pow(clamp(d / (p.length * total), 0, 1), p.curve));
      }) };
    }),
  },
  tip: {
    name: 'Needle tip', in: 'path', out: 'path', hint: 'A point of fixed length; the rest of the line keeps its full width',
    // Measured from real blades: width grows with the square root of the distance from the point,
    // reaching full width after a set number of widths, however long the line is.
    params: { length: num(5.5, 0.3, 20, 0.1), curve: num(0.5, 0.2, 2, 0.05), which: opt('end', ['end', 'start', 'both']) },
    fn: perLine((q0, p, w) => {
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1], L = Math.max(0.05, p.length * w);
      const grow = d => Math.pow(clamp(d / L, 0, 1), p.curve);
      return { pts: q.pts, pr: q.pr.map((v, i) => v * Math.min(p.which !== 'end' ? grow(len[i]) : 1, p.which !== 'start' ? grow(total - len[i]) : 1)) };
    }),
  },
  follow: {
    name: 'Follow-through', in: 'path', out: 'path', hint: 'Carries a free end on past where the hand stopped, so the needle runs out fully',
    // Only ends that are not joined to another stroke. 'length' is in stroke-widths.
    params: { length: num(0.5, 0, 6, 0.1) },
    fn: perLine((q, p, w) => {
      const pts = q.pts.map(c => c.slice()), pr = q.pr.slice(), d = p.length * w;
      if (d <= 0 || CUR.measured) return q;      // thickness and tips already taken from a picture
      const carry = end => {
        if (CUR.join[end]) return;
        const seq = end ? pts.slice().reverse() : pts, tip = seq[0];
        let k = 1, run = 0;                          // judge the direction over a stretch about one width long, not the last wobble
        while (k < seq.length - 1 && run < Math.max(0.4, w)) { run += dist(seq[k], seq[k - 1]); k++; }
        const l = dist(tip, seq[k]) || 1, np = [tip[0] + (tip[0] - seq[k][0]) / l * d, tip[1] + (tip[1] - seq[k][1]) / l * d];
        if (end) { pts.push(np); pr.push(pr[pr.length - 1]); } else { pts.unshift(np); pr.unshift(pr[0]); }
      };
      carry(1); carry(0);
      return { pts, pr };
    }),
  },
  flow: {
    name: 'Load', in: 'path', out: 'path', hint: 'Thickness from structure: every point is as thick as the amount of drawing that hangs off it',
    // Cut the drawing at a point and it falls into two parts; the smaller part is what that point carries.
    // A tip carries nothing and comes to a needle. The root of a long blade carries the whole blade and is thick;
    // the root of a short spur is thin. The trunk carries everything and is thickest where the design is heaviest.
    // 'reach' = how much must hang off a point (in stroke-widths) before it gets the full thickness.
    // Defaults are fitted to a real tribal sigil: thickness there rose steadily with load and levelled off once
    // about 8 stroke-widths of drawing hung off a point.
    // 'branching' = how much a side branch gives up to the line it grows from (0 = nothing, every branch full width;
    // higher = side branches and body members get slimmer, the main line keeps its width).
    // 'grow' = which way a stroke that starts in the open is a blade. 'from the start': it is thick where the hand
    // began and runs out to a needle where it stopped, like a blade drawn root-first; whatever it carries further
    // along is carried all the way back to its start. 'from the middle': no direction, both open ends are needles.
    // 'butt' = how quickly an open start comes to its point, in stroke-widths (0 = left round).
    params: { reach: num(8, 0.5, 20, 0.1), curve: num(0.8, 0.2, 1.5, 0.05), branching: num(0, 0, 1, 0.05), amount: num(1, 0, 1, 0.05),
      grow: opt('from the start', ['from the start', 'from the middle']), butt: num(1.2, 0, 4, 0.1),
      // Measured on the reference sigil: a blade keeps the brush's width for the first half or so of its own length
      // and tapers over the rest ('tip' = that tapering share), whatever its length; only spurs shorter than a few
      // widths are thinner all the way. Members that carry much more than themselves (the trunk) are fatter ('body').
      tip: num(1, 0.1, 1, 0.05), body: num(0, 0, 1.5, 0.05),
      // 'seeds' = how far a free tip runs out like a blade traced on the reference (Blade's deck, sigil-seeds.js); 0 = the plain curve
      seeds: num(1, 0, 1, 0.05) },
    fn: perLine((q0, p, w) => {
      if (CUR.measured) return q0;                   // thickness was read off a picture: nothing to work out
      const special = kindLine(q0, w);               // the stroke was drawn as a thread, spindle, body, thorn...
      if (special) return special;
      if (CUR.kind === 'claw') q0 = clawPath(q0, w);
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
      const need = Math.max(0.05, clamp(p.tip * total, Math.min(3.5, p.reach) * w, p.reach * w));
      // alone, a stroke carries only itself: the load at a point is the distance to its nearer end
      const loads = q.pts.map((_, i) => CUR.load ? along(CUR.frac, CUR.load, len[i] / total) : Math.min(len[i], total - len[i]));
      // an open start is the blade's root - unless the stroke was drawn into another stroke: then its root is that end
      const heavy = e => !!(CUR.join && CUR.join[e] && !(CUR.host && CUR.host[e] < 0.4 * w));
      const rooted = p.grow !== 'from the middle' && !heavy(0) && !heavy(1);
      if (rooted) for (let i = loads.length - 1; i >= 0; i--) loads[i] = Math.max(loads[i], total - len[i], i < loads.length - 1 ? loads[i + 1] : 0);
      let f = q.pts.map((_, i) => {
        const share = CUR.budget ? Math.pow(clamp(along(CUR.frac, CUR.budget, len[i] / total), 0.001, 1), p.branching) : 1;
        return Math.pow(clamp(loads[i] / need, 0, 1), p.curve) * share * (1 + p.body * clamp((loads[i] - need) / (3 * need), 0, 1));
      });
      // how squarely each end meets what it joins (0 = it simply carries on from another stroke, 1 = square on)
      const endAngle = [1, 1];
      if (CUR.webs) for (const web of CUR.webs) { if (web.f < 0.06) endAngle[0] = Math.min(endAngle[0], web.s); if (web.f > 0.94) endAngle[1] = Math.min(endAngle[1], web.s); }
      // The original Cyber sigil (Blade / Precise: no style): each free tip runs out the way one of the reference's own
      // blades does - from where the taper starts (load = need) to the point, the width follows a blade traced on
      // assets/sigil-ref.png, dealt from Blade's deck (a needle for a straight tip, a horn for a curving one, of a length
      // near this tip's). Where the thickness comes from - the load - is as before; only the run-out is the reference's.
      if (!CUR.sty && p.seeds > 0) {
        const D = SIGSEEDS().blade;
        for (const e of [0, 1]) {
          if (CUR.join[e] || (rooted && e === 0)) continue;       // a joined end tucks in; a rooted start is the blade's root
          const idx = [];                                        // the tip stretch, root side first
          for (let i = 0; i < f.length; i++) { const k = e ? i : f.length - 1 - i; if (loads[k] < need) idx.push(k); }
          if (idx.length < 4) continue;
          const a = q.pts[idx[0]], m = q.pts[idx[idx.length >> 1]], z = q.pts[idx[idx.length - 1]];
          let turn = Math.atan2(z[1] - m[1], z[0] - m[0]) - Math.atan2(m[1] - a[1], m[0] - a[0]); while (turn > Math.PI) turn -= 2 * Math.PI; while (turn < -Math.PI) turn += 2 * Math.PI;
          const lib = Math.abs(turn) < 28 * Math.PI / 180 ? (D.needles.length ? D.needles : D.horns) : (D.horns.length ? D.horns : D.needles);
          if (!lib.length) continue;
          const want = Math.max(0.3, need / Math.max(w, 1e-6));
          const sd = lib[dealSeed(lib, lib === D.needles ? 'blade.needles' : 'blade.horns', e, i => Math.max(0, Math.abs(Math.log(lib[i].len / want)) - Math.log(2)))].w;
          for (const k of idx) { const u = 1 - clamp(loads[k] / need, 0, 1), sv = seedTaper(sd, u); f[k] = f[k] * (1 - p.seeds) + sv * p.seeds; }
        }
      }
      // round off the place where the load peaks, so the widest point is a belly and not a corner on the edge
      const n = f.length, passes = Math.round(clamp(total / 0.1 * 0.04, 2, 30));
      for (let k = 0; k < passes; k++) f = f.map((v, i) => (i && i < n - 1) ? (f[i - 1] + 2 * v + f[i + 1]) / 4 : v);
      return { pts: q.pts, pr: q.pr.map((v, i) => {
        let g = f[i];
        [[len[i], 0], [total - len[i], 1]].forEach(([d, e]) => {            // a joined end tucks inside the stroke it joins
          if (!CUR.join[e] || !CUR.host[e]) return;
          const full = Math.min(1, 0.8 * CUR.host[e] / w), cap = 1 - (1 - full) * endAngle[e], t = clamp(d / (1.2 * w), 0, 1);
          g = Math.min(g, cap + (1 - cap) * t * t * (3 - 2 * t));
        });
        if (rooted && p.butt > 0) { const t = clamp(len[i] / Math.max(1e-6, p.butt * w * Math.max(0.3, f[0])), 0, 1); g *= 0.08 + 0.92 * Math.sqrt(t * (2 - t)); }   // the root's own short point
        if (TUNE.jointPoint > 0) [[len[i], 0], [total - len[i], 1]].forEach(([d, e]) => { if (heavy(e) && CUR.host[e]) g *= clamp(d / (TUNE.jointPoint * w), 0, 1); });
        return v * (1 - p.amount + p.amount * g);
      }) };
    }),
  },
  profile: {
    name: 'Blade language', in: 'path', out: 'path', hint: 'Redraws the thickness of every stroke the way the reference sigil draws that kind of stroke: blade, spur, spindle or body member',
    // The profiles in SIGIL_LANGUAGE were measured on the reference: thickness along each stroke, as a share of the
    // brush size, from root (0) to tip (1), averaged over all strokes of the kind. Which kind a stroke is comes from the
    // other strokes: joined at both ends = a body member; joined at one end = a blade growing from that joint (or a
    // spur, if it is short for its width); open at both ends = a blade whose root is where the hand started
    // ('from the start') or a spindle pointed at both ends ('from the middle').
    // 'body' = how much fatter a stroke gets where much more than itself hangs off it (the trunk of the design).
    params: { amount: num(1, 0, 1, 0.05), grow: opt('from the start', ['from the start', 'from the middle']), butt: num(1.2, 0, 4, 0.1), body: num(0, 0, 1.5, 0.05) },
    fn: perLine((q0, p, w) => {
      if (CUR.measured) return q0;                   // thickness was read off a picture
      const special = kindLine(q0, w);
      if (special) return special;
      if (CUR.kind === 'claw') q0 = clawPath(q0, w);
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
      const j = [0, 1].map(e => !!(CUR.join && CUR.join[e] && !(CUR.host && CUR.host[e] < 0.4 * w)));   // joined to something of its own weight
      let kind = 'blade', flip = false, open = false;
      if (j[0] && j[1]) kind = 'body';
      else if (j[1]) flip = true;                    // drawn into another stroke: the root is that end
      else if (!j[0]) { open = true; if (p.grow === 'from the middle') kind = 'spindle'; }
      if (kind === 'blade' && total < 4 * w) kind = 'spur';
      const T = SIGIL_LANGUAGE[kind], n = T.length - 1;
      const at = t => { const x = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return T[i] + (T[i + 1] - T[i]) * (x - i); };
      return { pts: q.pts, pr: q.pr.map((v, i) => {
        const t = len[i] / total;
        let g = at(flip ? 1 - t : t);
        if (open && kind !== 'spindle') {            // a root standing in the open has no joint to flare into: it comes to its own short point
          g = Math.min(g, at(0.2));
          if (p.butt > 0) { const u = clamp(len[i] / Math.max(1e-6, p.butt * w), 0, 1); g *= 0.08 + 0.92 * Math.sqrt(u * (2 - u)); }
        }
        if (p.body > 0 && CUR.load) { const load = along(CUR.frac, CUR.load, t), own = Math.max(total, 4 * w); g *= 1 + p.body * clamp((load - own) / (3 * own), 0, 1); }
        return v * (1 - p.amount + p.amount * g);
      }) };
    }),
  },
  room: {
    name: 'Room', in: 'path', out: 'path', hint: 'Thins the line where another stroke runs alongside, so a channel of white always stays open',
    // 'gap' = the white left between two strokes, in stroke-widths. Strokes that actually meet are left alone near the joint.
    params: { gap: num(0.45, 0, 2, 0.05), min: num(0.12, 0.02, 1, 0.01) },
    fn: perLine((q0, p, w) => {
      if (!CUR.room || CUR.measured || CUR.thread) return q0;   // a thread is never squeezed: it is already as thin as it gets
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
      let pr = q.pr.map((v, i) => {
        const f = len[i] / total, d = along(CUR.frac, CUR.room, f), wo = along(CUR.frac, CUR.roomW, f);
        if (!(d < 1e8)) return v;
        const allowed = (d - p.gap * w) * w / (w + wo);                     // this stroke's share of the space between the two
        const squeezed = Math.min(v, Math.max(p.min, allowed / (w / 2)));
        const merge = clamp((0.5 * (w + wo) - d) / (0.25 * (w + wo)), 0, 1);  // 0 = edges just touching, 1 = lying on top of each other
        return squeezed + (v - squeezed) * merge * merge * (3 - 2 * merge);
      });
      for (let k = 0; k < 6; k++) pr = pr.map((v, i) => (i && i < pr.length - 1) ? Math.min(v, (pr[i - 1] + 2 * v + pr[i + 1]) / 4 + 0.02) : v);   // ease into the squeeze
      return { pts: q.pts, pr };
    }),
  },
  bulb: {
    name: 'Bulb ends', in: 'path', out: 'path', hint: 'Fatter, rounded terminals, like a drop gathering',
    params: { size: num(1.4, 0.5, 3, 0.05), length: num(1, 0.2, 5, 0.1), which: opt('both', ['both', 'start', 'end']),
      only: opt('any end', ['any end', 'joined ends']) },
    fn: perLine((q0, p, w) => {
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1], L = Math.max(0.05, p.length * w);
      const bump = d => { const t = clamp(1 - d / L, 0, 1); return t * t * (3 - 2 * t); };      // 1 at the tip, easing to 0
      return { pts: q.pts, pr: q.pr.map((v, i) => {
        const ok = p.only === 'joined ends' ? CUR.join : [true, true];
        const b = Math.max(p.which !== 'end' && ok[0] ? bump(len[i]) : 0, p.which !== 'start' && ok[1] ? bump(total - len[i]) : 0);
        return v * (1 + (p.size - 1) * b);
      }) };
    }),
  },
  swell: {
    name: 'Swell', in: 'path', out: 'path', hint: 'Lumpy thickness, like poured liquid',
    params: { amount: num(0.5, 0, 1, 0.05), length: num(2.5, 0.4, 10, 0.1) },
    fn: perLine((q0, p, w, seed, pi) => {
      const q = resample(q0, 0.12), len = lengths(q.pts);
      return { pts: q.pts, pr: q.pr.map((v, i) => Math.max(0.05, v * (1 + p.amount * noise(len[i] / (p.length * w), seed * 3 + pi + 17)))) };
    }),
  },
  branches: {
    name: 'Branches', in: 'path', out: 'path', hint: 'Curved thorns growing off the line, thinning to a point',
    params: { spacing: num(2.2, 0.4, 10, 0.1), length: num(2.2, 0.2, 14, 0.1), angle: num(55, 5, 150, 5), curl: num(0.6, -1, 2.5, 0.05),
      side: opt('alternate', ['alternate', 'both', 'left', 'right']), vary: num(0.3, 0, 1, 0.05), taper: num(1, 0, 1, 0.05),
      belly: num(0, 0, 2, 0.05), flow: opt('forward', ['forward', 'backward', 'outward']) },
    fn: perLineMany((q, p, w, seed, pi) => {
      const out = [], a0 = p.angle * Math.PI / 180;
      const stations = walk(q, Math.max(0.2, p.spacing * w));
      stations.forEach((s, k) => {
        if (!k) return;                                // nothing right at the start tip
        // 'outward': thorns in the first half sweep back toward the start, the rest sweep on toward the end,
        // so the whole thing bristles away from its middle
        const back = p.flow === 'backward' || (p.flow === 'outward' && k < stations.length / 2);
        const sides = p.side === 'both' ? [1, -1] : p.side === 'left' ? [-1] : p.side === 'right' ? [1] : [k % 2 ? 1 : -1];
        for (const sg of sides) {
          if (rand01(k * 5 + sg + 300, seed + pi) < p.vary * 0.5) continue;        // variety also means some are missing
          const L = p.length * w * s.pr * (1 - p.vary * rand01(k * 2 + sg, seed + pi)), N = 16;
          const base = back ? Math.atan2(-s.uy, -s.ux) : Math.atan2(s.uy, s.ux);
          const pts = [[s.x, s.y]], pr = [s.pr * 0.75];
          for (let i = 1; i <= N; i++) {
            const t = i / N, ang = base + sg * a0 * (1 - p.curl * t), prev = pts[i - 1];   // curl bends it back along the line
            pts.push([prev[0] + Math.cos(ang) * L / N, prev[1] + Math.sin(ang) * L / N]);
            const thin = 1 - p.taper + p.taper * Math.pow(1 - t, 0.9), swell = 1 + p.belly * Math.sin(Math.min(1, t / 0.6) * Math.PI) * (1 - t);
            pr.push(Math.max(0.01, s.pr * 0.75 * thin * swell));
          }
          out.push({ pts, pr });
        }
      });
      return out;
    }),
  },
  width: {
    name: 'Thickness', in: 'path', out: 'path', hint: 'Make everything after this thicker or thinner',
    params: { scale: num(1, 0.05, 4, 0.05) },
    fn: (paths, p) => paths.map(q => ({ ...q, pr: q.pr.map(v => v * p.scale) })),
  },
  pressure: {
    name: 'Pressure', in: 'path', out: 'path', hint: 'How much pen pressure or speed changes thickness',
    params: { amount: num(0, 0, 2, 0.05) },
    fn: (paths, p) => paths.map(q => ({ ...q, pr: q.pr.map(v => Math.max(0.02, 1 + (v - 1) * p.amount)) })),
  },
  contrast: {
    name: 'Script contrast', in: 'path', out: 'path', hint: 'Thick where the hand pulls down, thin where it pushes up, like a sign-painter\'s brush',
    // Thickness comes from the way the line is heading, so a mouse gives the same thick-and-thin as a brush pen.
    // 'thin'   = how thin the thinnest stroke gets, as a share of the brush size (1 = no contrast, a monoline).
    // 'angle'  = the heading that is drawn fattest, in degrees: 90 is straight down, 100 leans with a slanted script.
    // 'sharp'  = how quickly a stroke thins as it turns away from that heading (low = sideways strokes stay fat).
    // 'ease'   = over how many stroke-widths the thickness changes, so a turn swells gradually instead of stepping.
    // 'stroke' = 'follows the hand': down is fat, up is thin. 'either way': fat along the angle whichever way it is drawn.
    params: { thin: num(0.28, 0.05, 1, 0.01), angle: num(100, 0, 180, 5), sharp: num(1.4, 0.4, 4, 0.1), ease: num(1.2, 0, 4, 0.1),
      stroke: opt('follows the hand', ['follows the hand', 'either way']) },
    fn: perLine((q0, p, w) => {
      const step = 0.08, q = resample(q0, step), n = q.pts.length;
      const a = p.angle * Math.PI / 180, px = Math.cos(a), py = Math.sin(a), k = clamp(Math.round(0.3 * w / step), 1, 6);
      let f = q.pts.map((_, i) => {
        const A = q.pts[Math.max(i - k, 0)], B = q.pts[Math.min(i + k, n - 1)], l = dist(A, B);
        if (l < 1e-6) return 0.5;
        const d = ((B[0] - A[0]) * px + (B[1] - A[1]) * py) / l;
        return Math.pow(p.stroke === 'either way' ? Math.abs(d) : (d + 1) / 2, p.sharp);
      });
      const sigma = p.ease * w / 2 / step, passes = Math.min(200, Math.round(2 * sigma * sigma));
      for (let s = 0; s < passes; s++) f = f.map((v, i) => (i && i < n - 1) ? (f[i - 1] + 2 * v + f[i + 1]) / 4 : v);
      return { pts: q.pts, pr: q.pr.map((v, i) => v * (p.thin + (1 - p.thin) * f[i])) };
    }),
  },
  offset: {
    name: 'Parallel', in: 'path', out: 'path', hint: 'A copy shifted sideways',
    params: { distance: num(0.8, -4, 4, 0.05) },
    fn: perLine((q, p, w) => {
      const n = q.pts.length, d = p.distance * w;
      const normal = (a, b) => { const l = dist(a, b) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      const pts = q.pts.map((c, i) => {
        const n1 = normal(q.pts[Math.max(i - 1, 0)], q.pts[Math.max(i, 1)]);
        const n2 = normal(q.pts[Math.min(i, n - 2)], q.pts[Math.min(i + 1, n - 1)]);
        let mx = n1[0] + n2[0], my = n1[1] + n2[1];
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml; my /= ml;
        const k = d / Math.max(0.35, mx * n1[0] + my * n1[1]);     // mitre so corners stay parallel
        return [c[0] + mx * k, c[1] + my * k];
      });
      return { pts, pr: q.pr };
    }),
  },
  extend: {
    name: 'Extend', in: 'path', out: 'path', hint: 'Push the ends further out',
    params: { start: num(1, 0, 6, 0.1), end: num(1, 0, 6, 0.1) },
    fn: perLine((q, p, w) => {
      const pts = q.pts.map(c => c.slice()), n = pts.length;
      const push = (c, from, d) => { const l = dist(c, from) || 1; c[0] += (c[0] - from[0]) / l * d; c[1] += (c[1] - from[1]) / l * d; };
      push(pts[0], q.pts[1], p.start * w);
      push(pts[n - 1], q.pts[n - 2], p.end * w);
      return { pts, pr: q.pr };
    }),
  },
  trim: {
    name: 'Trim', in: 'path', out: 'path', hint: 'Cut some off each end',
    params: { start: num(0.1, 0, 0.9, 0.01), end: num(0.1, 0, 0.9, 0.01) },
    fn: perLineMany((q0, p) => {
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1];
      const lo = total * p.start, hi = total * (1 - p.end), pts = [], pr = [];
      q.pts.forEach((c, i) => { if (len[i] >= lo && len[i] <= hi) { pts.push(c); pr.push(q.pr[i]); } });
      return pts.length >= 2 ? [{ pts, pr }] : [];
    }),
  },
  dash: {
    name: 'Dash', in: 'path', out: 'path', hint: 'Break the line into pieces',
    params: { dash: num(1.5, 0.2, 8, 0.1), gap: num(0.8, 0.1, 8, 0.1) },
    fn: perLineMany((q0, p, w) => {
      const q = resample(q0, 0.08), len = lengths(q.pts), period = (p.dash + p.gap) * w, out = [];
      let cur = null;
      q.pts.forEach((c, i) => {
        if (len[i] % period < p.dash * w) { if (!cur) out.push(cur = { pts: [], pr: [] }); cur.pts.push(c); cur.pr.push(q.pr[i]); }
        else cur = null;
      });
      return out.filter(d => d.pts.length >= 2);
    }),
  },

  joinends: {
    name: 'Joined ends', in: 'path', out: 'path', hint: 'Only the part of the line near an end that sits inside another stroke',
    // Feed this to a Metaball to get a web of ink exactly where blades grow out of each other, and nowhere else.
    params: { length: num(1.5, 0.2, 6, 0.1) },
    fn: perLineMany((q0, p, w) => {
      const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1], L = p.length * w, out = [];
      const piece = keep => { const pts = [], pr = []; q.pts.forEach((c, i) => { if (keep(len[i])) { pts.push(c); pr.push(q.pr[i]); } }); if (pts.length >= 2) out.push({ pts, pr }); };
      if (CUR.join[0]) piece(d => d <= L);
      if (CUR.join[1]) piece(d => d >= total - L);
      return out;
    }),
  },

  /* ----- point makers: path -> points ----- */

  scatter: {
    name: 'Points along', in: 'path', out: 'path', hint: 'Evenly spaced points on the line',
    params: { spacing: num(1.5, 0.2, 8, 0.05), random: num(0, 0, 1, 0.05) },
    fn: perLineMany((q, p, w, seed, pi) => walk(q, Math.max(0.06, p.spacing * w * 0.25)).filter((s, k) => {
      // stations are laid four times too dense, then thinned: evenly, or by chance as `random` rises
      const even = k % 4 === 0, lucky = rand01(k, seed + pi) < 0.25;
      return rand01(k + 500, seed) < p.random ? lucky : even;
    }).map(s => point(s.x, s.y, s.pr, s.ux, s.uy))),
  },
  droplets: {
    name: 'Droplets', in: 'path', out: 'path', hint: 'Stray drops beside a line, or clustered round each point',
    params: { spacing: num(2.5, 0.3, 10, 0.1), spread: num(0.8, 0, 5, 0.05), size: num(0.4, 0.05, 2, 0.01), vary: num(0.6, 0, 1, 0.05),
      count: num(1, 1, 5, 1), chance: num(1, 0, 1, 0.05) },
    fn: (paths, p, w, seed) => {
      const out = [];
      paths.forEach((q, pi) => {
        const sd = seed + pi * 3.7;
        if (q.pts.length < 2) {                      // a point: throw a little cluster outward from it
          if (rand01(pi + 7, seed) > p.chance) return;
          const d = q.dir || [1, 0], base = Math.atan2(d[1], d[0]);
          for (let c = 0; c < p.count; c++) {
            const a = base + (rand01(c * 3 + 1, sd) - 0.5) * 2.4, size = p.size * (1 - p.vary * rand01(c * 3 + 3, sd));
            const r = (q.pr[0] * 0.5 + size * 0.5 + 0.15 + rand01(c * 3 + 2, sd) * p.spread) * w;     // clear of the tip, never touching it
            out.push(point(q.pts[0][0] + Math.cos(a) * r, q.pts[0][1] + Math.sin(a) * r, size, d[0], d[1]));
          }
          return;
        }
        walk(q, Math.max(0.15, p.spacing * w)).forEach((s, k) => {
          if (rand01(k + 200, sd) > p.chance) return;
          for (let c = 0; c < p.count; c++) {
            const i = k * 7 + c, side = rand01(i, sd) < 0.5 ? -1 : 1, along = (rand01(i + 40, sd) - 0.5) * p.spacing * w * 0.8;
            const size = p.size * (1 - p.vary * rand01(i + 120, sd));
            const dd = side * (s.pr * 0.5 + size * 0.5 + 0.15 + rand01(i + 80, sd) * p.spread) * w;   // just clear of the line's edge
            out.push(point(s.x + s.ux * along - s.uy * dd, s.y + s.uy * along + s.ux * dd, size, s.ux, s.uy));
          }
        });
      });
      return out;
    },
  },
  corners: {
    name: 'Corner points', in: 'path', out: 'path', hint: 'A point at every bend',
    params: { sensitivity: num(0.6, 0.1, 3, 0.05) },
    fn: perLineMany((q, p, w) => {
      const idx = rdp(q.pts, p.sensitivity * w * 0.4), out = [];
      for (let k = 1; k < idx.length - 1; k++) {
        const a = q.pts[idx[k - 1]], c = q.pts[idx[k]], l = dist(a, c) || 1;
        out.push(point(c[0], c[1], q.pr[idx[k]], (c[0] - a[0]) / l, (c[1] - a[1]) / l));
      }
      return out;
    }),
  },
  ends: {
    name: 'End points', in: 'path', out: 'path', hint: 'Points at the tips, facing outward',
    params: { which: opt('both', ['both', 'start', 'end']) },
    fn: (paths, p) => paths.flatMap(q => {
      const n = q.pts.length, out = [];
      if (n < 2) return out;
      const tip = (c, from, pr) => { const l = dist(c, from) || 1; out.push(point(c[0], c[1], pr, (c[0] - from[0]) / l, (c[1] - from[1]) / l)); };
      if (p.which !== 'end') tip(q.pts[0], q.pts[1], q.pr[0]);
      if (p.which !== 'start') tip(q.pts[n - 1], q.pts[n - 2], q.pr[n - 1]);
      return out;
    }),
  },

  /* ----- line shapes: path -> shape ----- */

  pencil: {
    name: 'Hand-cut line', in: 'path', out: 'shape', hint: 'Chunky pencil lettering: the stroke redrawn as a few straight runs with hard corners, uneven width and slanted, flared ends (a star on points)',
    //   jag:    how few straight runs a curve is cut into (0 = follows the hand)      flare: how much wider the two ends are
    //   vary:   how uneven the width is from corner to corner, each side on its own   slant: how far the end cuts lean
    //   wobble: how unsteady the long sides are                                        points: the star a tap makes
    params: { size: num(1, 0.05, 4, 0.05), jag: num(0.6, 0, 2, 0.05), flare: num(0.35, 0, 1, 0.05), vary: num(0.35, 0, 1, 0.05),
      slant: num(0.5, 0, 2, 0.05), wobble: num(0.5, 0, 2, 0.05), points: num(5, 3, 9, 1) },
    fn: (paths, p, w, seed) => {
      const contours = [], sd = seed || 1, r1 = (i, k) => rand01(i * 7 + k, sd) * 2 - 1;
      // a side from a to b, drawn a little unsteadily: points along it pushed off the straight line, its two ends kept
      const side = (a, b, k) => {
        const l = dist(a, b), n = p.wobble > 0 ? clamp(Math.round(l / (0.8 * w)), 1, 8) : 1, out = [];
        const nx = -(b[1] - a[1]) / (l || 1), ny = (b[0] - a[0]) / (l || 1), amp = p.wobble * w * 0.04;
        for (let j = 1; j < n; j++) { const t = j / n, d = r1(k * 13 + j, 5) * amp; out.push([a[0] + (b[0] - a[0]) * t + nx * d, a[1] + (b[1] - a[1]) * t + ny * d]); }
        return out;
      };
      paths.forEach((q, pi) => {
        const K = pi * 101, H0 = Math.max(0.004, w / 2 * p.size), total = q.pts.length > 1 ? lengths(q.pts)[q.pts.length - 1] : 0;
        if (total < 0.25 * w) {                         // a tap: a star, cut as roughly as the letters
          const c = q.pts[0], n = Math.round(p.points), R = H0 * 1.7 * (q.pr[0] || 1), a0 = -Math.PI / 2 + r1(K, 1) * 0.25, pts = [];
          for (let j = 0; j < n * 2; j++) {
            const a = a0 + j * Math.PI / n + r1(K + j, 2) * 0.12 * p.vary, r = (j % 2 ? 0.44 : 1) * R * (1 + r1(K + j, 3) * 0.22 * p.vary);
            pts.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
          }
          contours.push(poly(pts));
          return;
        }
        // the corners that are kept: the line between them is drawn dead straight
        let idx = rdp(q.pts, p.jag * w * 0.3 + 1e-4);
        const V = [], PR = [], near = p.jag > 0 ? 0.6 * w : 1e-4, last = q.pts[q.pts.length - 1];
        // (a run shorter than the line is wide would only be a spur on the corner: a hook at the end of a stroke is dropped)
        idx.forEach((i, k) => { if (!k || k === idx.length - 1 || (dist(q.pts[i], V[V.length - 1]) > near && dist(q.pts[i], last) > near)) { V.push(q.pts[i]); PR.push(q.pr[i]); } });
        if (V.length > 2 && dist(V[0], V[1]) < near) { V.splice(1, 1); PR.splice(1, 1); }
        if (V.length < 2) return;
        const len = lengths(V), m = V.length, hl = [], hr = [], span = len[m - 1];
        for (let i = 0; i < m; i++) {
          const end = Math.max(0, 1 - Math.min(len[i], span - len[i]) / (1.5 * w)), h = H0 * PR[i] * (1 + p.flare * 0.45 * end);
          hl.push(h * (1 + p.vary * 0.3 * r1(K + i, 11))); hr.push(h * (1 + p.vary * 0.3 * r1(K + i, 12)));
        }
        const U = [];
        for (let i = 0; i < m - 1; i++) { const l = dist(V[i], V[i + 1]) || 1; U.push([(V[i + 1][0] - V[i][0]) / l, (V[i + 1][1] - V[i][1]) / l]); }
        for (let i = 0; i < m - 1; i++) {
          const a = V[i], b = V[i + 1], u = U[i], nx = -u[1], ny = u[0];
          // a free end is cut on a slope: each of its two corners runs on a different way past the end
          const sa = i === 0 ? [p.slant * hl[i] * 0.6 * rand01(K + 31, sd), p.slant * hr[i] * 0.6 * rand01(K + 32, sd)] : [0, 0];
          const sb = i === m - 2 ? [p.slant * hl[i + 1] * 0.6 * rand01(K + 33, sd), p.slant * hr[i + 1] * 0.6 * rand01(K + 34, sd)] : [0, 0];
          const A1 = [a[0] + nx * hl[i] - u[0] * sa[0], a[1] + ny * hl[i] - u[1] * sa[0]], B1 = [b[0] + nx * hl[i + 1] + u[0] * sb[0], b[1] + ny * hl[i + 1] + u[1] * sb[0]];
          const B2 = [b[0] - nx * hr[i + 1] + u[0] * sb[1], b[1] - ny * hr[i + 1] + u[1] * sb[1]], A2 = [a[0] - nx * hr[i] - u[0] * sa[1], a[1] - ny * hr[i] - u[1] * sa[1]];
          contours.push(poly([A1, ...side(A1, B1, K + i * 2), B1, B2, ...side(B2, A2, K + i * 2 + 1), A2]));
        }
        for (let i = 1; i < m - 1; i++) {               // a hard corner where two runs meet: both sides carried to their mitre point
          const c = V[i], u0 = U[i - 1], u1 = U[i];
          for (const [sg, h] of [[1, hl[i]], [-1, hr[i]]]) {
            const n0 = [-u0[1] * sg, u0[0] * sg], n1 = [-u1[1] * sg, u1[0] * sg], mx = n0[0] + n1[0], my = n0[1] + n1[1], ml = Math.hypot(mx, my);
            const P0 = [c[0] + n0[0] * h, c[1] + n0[1] * h], P1 = [c[0] + n1[0] * h, c[1] + n1[1] * h];
            if (ml < 0.25) { contours.push(poly([c, P0, P1])); continue; }
            const reach = Math.min(h * 2 / ml, h * 1.8);
            contours.push(poly([c, P0, [c[0] + mx / ml * reach, c[1] + my / ml * reach], P1]));
          }
        }
      });
      return shape(contours);
    },
  },
  round: {
    name: 'Round line', in: 'path', out: 'shape', hint: 'Soft line with round ends (dots on points)',
    params: { size: num(1, 0.05, 4, 0.05) },
    fn: (paths, p, w) => {
      const contours = [], hw = v => Math.max(0.004, w / 2 * p.size * v);
      for (const q0 of paths) {
        if (q0.pts.length < 2) { contours.push(circleContour(q0.pts[0][0], q0.pts[0][1], hw(q0.pr[0]))); continue; }
        let q = resample(q0, clamp(w * 0.2, 0.03, 0.18));
        if (TRACE) TRACE.push({ pts: q.pts, r: q.pr.map(hw) });
        if (TUNE.jointHeel && CUR.heel) q = heelShape(q, hw, contours);
        if (!roundStroke(q.pts.flat(), i => hw(q.pr[i]), contours)) contours.push(circleContour(q.pts[0][0], q.pts[0][1], hw(q.pr[0])));
      }
      return shape(contours);
    },
  },
  worn: {
    name: 'Worn line', in: 'path', out: 'shape', hint: 'Round line with a ragged edge, like old print (dots on points)',
    // The centre line stays where it is; each edge is roughened on its own, so the stroke looks printed and worn, not shaky.
    // 'rough' = how far the edge strays (0 = a clean round line). 'grain' = the size of the nicks, in stroke-widths.
    // 'grit'  = fine, sharp grain on top: a sandy edge with the odd chip bitten out of it, like ink on rough paper (0 = none).
    params: { size: num(1, 0.05, 4, 0.05), rough: num(0.5, 0, 2, 0.05), grain: num(0.25, 0.05, 2, 0.05), grit: num(0, 0, 2, 0.05) },
    fn: (paths, p, w, seed) => {
      const contours = [], hw = v => Math.max(0.004, w / 2 * p.size * v), amp = p.rough * w * 0.08, G = Math.max(0.02, p.grain * w);
      const gs = Math.max(0.024, 0.07 * w), gritAmp = p.grit * w * 0.03, fine = p.grit > 0 ? Math.min(G * 0.35, gs * 0.5) : G * 0.35;
      const rag = (s, k) => noise(s / G, seed + k) * 0.65 + noise(s / (G * 0.37), seed + k + 40) * 0.35;
      // grit: sand (a different value at every point, no smoothing) plus chips (short, deeper bites, only inward)
      const sand = (s, k) => {
        const i = Math.round(s / fine), chip = Math.max(0, noise(s / (gs * 2.5), seed + k + 90) - 0.55);
        return (rand01(i, seed + k + 11) * 2 - 1) * 0.6 + noise(s / gs, seed + k + 70) * 0.5 - chip * 7;
      };
      const edge = (r, s, k) => r + Math.min(amp, r * 0.5) * rag(s, k) + (gritAmp ? Math.max(-r * 0.6, Math.min(gritAmp, r * 0.35) * sand(s, k)) : 0);
      const loop = pts => p.grit > 0 ? pts.map((c, i) => [i ? 'L' : 'M', c[0], c[1]]) : smoothLoop(pts);      // grit keeps its sharp corners
      const disc = (x, y, r, k) => {
        const m = clamp(Math.ceil(2 * Math.PI * r / fine), 12, 240), round = 2 * Math.PI * r, pts = [];
        for (let j = 0; j < m; j++) {
          const t = j / m, s = t * round, rr = (1 - t) * edge(r, s, k) + t * edge(r, s - round, k);   // the nicks meet up where the circle closes
          pts.push([x + Math.cos(t * 2 * Math.PI) * rr, y + Math.sin(t * 2 * Math.PI) * rr]);
        }
        contours.push(loop(pts));
      };
      paths.forEach((q0, pi) => {
        const K = pi * 7;
        if (q0.pts.length < 2) return disc(q0.pts[0][0], q0.pts[0][1], hw(q0.pr[0]), K);
        const q = resample(q0, clamp(fine, 0.012, 0.12)), P = q.pts, n = P.length, len = lengths(P), L = [], R = [];
        let first = null, last = null;
        for (let i = 0; i < n; i++) {
          const A = P[Math.max(i - 1, 0)], B = P[Math.min(i + 1, n - 1)], l = dist(A, B);
          if (l < 1e-6) continue;
          const dx = (B[0] - A[0]) / l, dy = (B[1] - A[1]) / l, x = P[i][0], y = P[i][1], r = hw(q.pr[i]);
          const rl = edge(r, len[i], K + 1), rr = edge(r, len[i], K + 2);
          L.push([x + dy * rl, y - dx * rl]);
          R.push([x - dy * rr, y + dx * rr]);
          last = { x, y, dx, dy, r, rl, rr };
          if (!first) first = last;
          if (i > 0 && i < n - 1) {                          // a bend tighter than the line is wide: keep it solid
            const la = dist(P[i - 1], P[i]), lb = dist(P[i], P[i + 1]);
            if (la > 1e-6 && lb > 1e-6) {
              const turn = Math.acos(clamp(((x - P[i - 1][0]) * (P[i + 1][0] - x) + (y - P[i - 1][1]) * (P[i + 1][1] - y)) / (la * lb), -1, 1));
              if (turn > 0.02 && (la + lb) / 2 / turn < r * 1.6) contours.push(circleContour(x, y, r * 0.92));
            }
          }
        }
        if (L.length < 2) return disc(P[0][0], P[0][1], hw(q.pr[0]), K);
        // a round, equally worn cap on each end, running on from one edge to the other
        const cap = (e, from, to, sign, k) => {
          const m = clamp(Math.ceil(Math.PI * e.r / fine), 4, 120), out = [];
          for (let j = 1; j < m; j++) {
            const t = j / m, ph = t * Math.PI, rc = from + (to - from) * t + Math.sin(ph) * (edge(e.r, ph * e.r, k) - e.r);
            out.push([e.x + sign * rc * (Math.cos(ph) * e.dy + Math.sin(ph) * e.dx), e.y + sign * rc * (-Math.cos(ph) * e.dx + Math.sin(ph) * e.dy)]);
          }
          return out;
        };
        contours.push(loop(L.concat(cap(last, last.rl, last.rr, 1, K + 3), R.reverse(), cap(first, first.rr, first.rl, -1, K + 4))));
      });
      return shape(contours);
    },
  },
  sharp: {
    name: 'Sharp line', in: 'path', out: 'shape', hint: 'Hard edges and mitred corners, flat ends (slant: ends cut on a slope, like a knife)',
    // slant: how far one corner of each end runs past the other, in half-widths (0 = square ends). Which corner leads
    // is picked per stroke, so a piece gets cuts both ways.
    // round: the share of strokes whose free start is a round lobe instead (picked per stroke)
    // fork: the share of strokes whose free start is notched into a fishtail
    // ends: the share of strokes whose free start is one of the reference's own stroke ends (round tips, chisels, ragged cuts)
    params: { size: num(0.5, 0.03, 4, 0.01), slant: num(0, 0, 3, 0.05), round: num(0, 0, 1, 0.05), fork: num(0, 0, 1, 0.05), ends: num(0, 0, 1, 0.05) },
    fn: (paths, p, w, seed) => {
      const contours = [], lead = rand01(seed || 1, 17) < 0.5 ? 1 : -1, lobe = p.round > 0 && rand01(seed || 1, 23) < p.round,
        fork = !lobe && p.fork > 0 && rand01(seed || 1, 29) < p.fork;
      for (const q of paths) {
        const H = i => Math.max(0.004, w / 2 * p.size * q.pr[i]), segs = [];
        for (let i = 0; i < q.pts.length - 1; i++) {
          const a = q.pts[i], b = q.pts[i + 1], l = dist(a, b);
          if (l < 1e-6) continue;
          const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
          segs.push({ a, b, ha: H(i), hb: H(i + 1), ux, uy, nx: -uy, ny: ux, l });
        }
        // An end from the reference: its left and right edges, measured every tenth of a bar width in from the tip,
        // are laid along the drawn line from where it starts; the plain bar only begins where that end has settled.
        let skip = 0, seeded = false;
        const lib = SEEDS().ends;
        if (lib.length && p.ends > 0 && segs.length && !CUR.join[0] && rand01(seed || 1, 31) < p.ends) {
          // dealt from the deck, passing over ends too long for this stroke (they wait for a stroke they fit)
          const bw = 2 * segs[0].ha, total = segs.reduce((t, g) => t + g.l, 0);
          const prof = lib[dealSeed(lib, 'outline.ends', 0, i => Math.max(0, (lib[i].length - 1) * 0.1 * bw * 1.3 - total))], fl = rand01(seed || 1, 41) < 0.5;
          const dmax = (prof.length - 1) * 0.1 * bw;
          if (total > dmax * 1.3) {
            const at = d => {                                  // the point of the drawn line `d` in, and its normal there
              for (const g of segs) { if (d <= g.l) return [g.a[0] + g.ux * d, g.a[1] + g.uy * d, g.nx, g.ny]; d -= g.l; }
              const g = segs[segs.length - 1]; return [g.b[0], g.b[1], g.nx, g.ny];
            };
            const left = [], right = [];
            prof.forEach(([L0, R0], j) => {
              // over its last stretch the end eases into the bar's own width, so there is no step where they meet
              const e = clamp((j / (prof.length - 1) - 0.55) / 0.45, 0, 1), L = L0 * (1 - e) + 0.5 * e, R = R0 * (1 - e) + 0.5 * e;
              const [x, y, nx, ny] = at(j * 0.1 * bw), l = (fl ? R : L) * bw, r = (fl ? L : R) * bw;
              left.push([x - nx * l, y - ny * l]); right.push([x + nx * r, y + ny * r]);
            });
            contours.push(poly(left.concat(right.reverse())));
            skip = dmax * 0.97; seeded = true;
          }
        }
        let run = 0;
        segs.forEach((s0, k) => {
          // the plain bar starts where a seeded end has settled
          const from = run; run += s0.l;
          if (run <= skip) return;
          let s = s0;
          if (from < skip) {
            const u = (skip - from) / s0.l;
            s = { ...s0, a: [s0.a[0] + (s0.b[0] - s0.a[0]) * u, s0.a[1] + (s0.b[1] - s0.a[1]) * u], ha: s0.ha + (s0.hb - s0.ha) * u, l: s0.l * (1 - u) };
          }
          const first = k === 0 && !seeded;                  // no slant, lobe or fork on an end the reference already shaped
          // a slanted end: one corner pushed out along the line, the other pulled in (never past the segment)
          const cut = (h, sgn) => clamp(p.slant * h, 0, s.l * 0.45) * sgn;
          // an end buried in another stroke stays square, or its leading corner pokes out of the host's edge
          const c0 = first && !CUR.join[0] && !lobe ? cut(s.ha, lead) : 0, c1 = k === segs.length - 1 && !CUR.join[1] ? cut(s.hb, -lead) : 0;
          if (first && lobe && !CUR.join[0]) contours.push(circleContour(s.a[0], s.a[1], s.ha));
          if (first && fork && !CUR.join[0]) {           // a fishtail: the end cut in with a V
            const dep = Math.min(s.ha * 1.1, s.l * 0.8);
            contours.push(poly([[s.a[0] - s.nx * s.ha, s.a[1] - s.ny * s.ha], [s.b[0] - s.nx * s.hb, s.b[1] - s.ny * s.hb],
              [s.b[0] + s.nx * s.hb, s.b[1] + s.ny * s.hb], [s.a[0] + s.nx * s.ha, s.a[1] + s.ny * s.ha], [s.a[0] + s.ux * dep, s.a[1] + s.uy * dep]]));
            return;
          }
          contours.push(poly([
            [s.a[0] - s.nx * s.ha - s.ux * c0, s.a[1] - s.ny * s.ha - s.uy * c0], [s.b[0] - s.nx * s.hb - s.ux * c1, s.b[1] - s.ny * s.hb - s.uy * c1],
            [s.b[0] + s.nx * s.hb + s.ux * c1, s.b[1] + s.ny * s.hb + s.uy * c1], [s.a[0] + s.nx * s.ha + s.ux * c0, s.a[1] + s.ny * s.ha + s.uy * c0]]));
        });
        let upto = 0;
        for (let k = 1; k < segs.length; k++) {                  // fill the outside of each corner
          upto += segs[k - 1].l;
          if (upto <= skip) continue;                            // (none inside a seeded end)
          const s1 = segs[k - 1], s2 = segs[k], P = s2.a, hw = s2.ha;
          const cross = s1.ux * s2.uy - s1.uy * s2.ux;
          if (Math.abs(cross) < 1e-4) continue;
          const sg = cross > 0 ? -1 : 1;
          const p1 = [P[0] + sg * s1.nx * hw, P[1] + sg * s1.ny * hw], p2 = [P[0] + sg * s2.nx * hw, P[1] + sg * s2.ny * hw];
          const mx = s1.nx + s2.nx, my = s1.ny + s2.ny, ml2 = mx * mx + my * my;
          if (ml2 > 0.12) contours.push(poly([P, p1, [P[0] + sg * mx * 2 * hw / ml2, P[1] + sg * my * 2 * hw / ml2], p2]));
          else contours.push(poly([P, p1, p2]));
        }
      }
      return shape(contours);
    },
  },
  nib: {
    name: 'Flat nib', in: 'path', out: 'shape', hint: 'Calligraphy pen held at an angle',
    params: { size: num(1, 0.05, 4, 0.05), angle: num(-40, -90, 90, 5) },
    fn: (paths, p, w) => {
      const contours = [], a = p.angle * Math.PI / 180, vx = Math.cos(a) * w / 2 * p.size, vy = Math.sin(a) * w / 2 * p.size;
      for (const q of paths) {
        for (let i = 0; i < q.pts.length - 1; i++) {
          const A = q.pts[i], B = q.pts[i + 1];
          contours.push(poly([[A[0] + vx, A[1] + vy], [B[0] + vx, B[1] + vy], [B[0] - vx, B[1] - vy], [A[0] - vx, A[1] - vy]]));
        }
        if (q.pts.length >= 2) roundStroke(resample(q, 0.18).pts.flat(), () => Math.max(0.04, w * 0.06), contours);
      }
      return shape(contours);
    },
  },
  blobs: {
    name: 'Metaball', in: 'path', out: 'shape', hint: 'Liquid that fuses with anything nearby',
    params: { size: num(1, 0.1, 4, 0.05), blend: num(0.6, 0, 1, 0.05) },
    fn: (paths, p, w) => {
      const blobs = [];
      for (const q0 of paths) {
        const q = q0.pts.length > 1 ? resample(q0, 0.15) : q0, n = q.pts.length;   // even coverage whatever came in
        q.pts.forEach((c, i) => {
          const r = Math.max(0.006, w / 2 * p.size * q.pr[i]), k = Math.max(0.004, p.blend * r * 1.2);
          // weight each blob by the length of line it stands for, so thickness does not depend on point spacing
          let g = 1;
          if (n > 1) {
            const before = i ? dist(c, q.pts[i - 1]) : dist(c, q.pts[1]), after = i < n - 1 ? dist(c, q.pts[i + 1]) : dist(c, q.pts[n - 2]);
            g = (i === 0 || i === n - 1) ? 1 : Math.min(1, (before + after) / 2 / (r * lineNorm(r / k)));   // each end is a full round cap
          }
          blobs.push({ x: c[0], y: c[1], r, k, g });
        });
      }
      return { contours: [], blobs };
    },
  },
  melt: {
    name: 'Melt', in: 'path', out: 'shape', hint: 'Ink that flows together where strokes meet: a web at each joint, sized by how squarely they meet',
    // The ink is laid on a fine grid shared by the whole glyph, blurred, and the outline re-cut where it is half strength.
    // An inside corner between two strokes holds more than half and fills in as a web.
    // 'where' = joints: only around the places strokes meet, and in proportion to the angle. Two blades leaving each other
    //           at a narrow angle keep a sharp crotch; a blade meeting the trunk square-on gets a pad of ink.
    //           everywhere: the whole line melts (also bridges near misses and softens every corner).
    params: { size: num(1, 0.1, 3, 0.05), blur: num(0.6, 0.1, 3, 0.05), level: num(0.5, 0.25, 0.75, 0.01), where: opt('joints', ['joints', 'everywhere']) },
    fn: (paths, p, w) => {
      const caps = [], rad = v => Math.max(0.003, w / 2 * p.size * v);
      const lay = (q, i, sigma) => caps.push({ ax: q.pts[i][0], ay: q.pts[i][1], ar: rad(q.pr[i]), bx: q.pts[i + 1][0], by: q.pts[i + 1][1], br: rad(q.pr[i + 1]), sigma, level: p.level });
      for (const q0 of paths) {
        if (q0.pts.length < 2 || CUR.measured) continue;      // thickness read from a picture already includes the pads at joints
        if (p.where === 'everywhere' || !CUR.webs) {
          if (p.where === 'everywhere') for (let i = 0; i < q0.pts.length - 1; i++) lay(q0, i, Math.max(0.01, p.blur * w / 2));
          continue;
        }
        const q = resample(q0, 0.1), len = lengths(q.pts), total = len[len.length - 1] || 1;
        let from = 0, to = q.pts.length - 1;          // a heel cut takes the root's own end away: no soft ink is laid there either
        if (TUNE.jointHeel && CUR.heel) [0, 1].forEach(e => { const pl = heelPlan(e ? q.pts.slice().reverse() : q.pts, e ? q.pr.slice().reverse() : q.pr, rad, CUR.heel[e]); if (pl) { if (e) to = q.pts.length - 1 - pl.k1; else from = pl.k1; } });
        for (const web of CUR.webs) {
          if (TUNE.jointSharp >= 0.999) continue;      // fully angular: no ink flows at joints
          if (web.s < (TUNE.jointFill ? 0.04 : 0.3)) continue;                 // a narrow angle: leave the crotch sharp (unless joints are filled)
          const at = web.f * total, span = 1.6 * w, sigma = Math.max(0.01, p.blur * web.w / 2 * (TUNE.jointFill ? Math.max(web.s, 0.5) * (1 + TUNE.jointFill) : web.s) * (1 - TUNE.jointSharp));
          for (let i = from; i < to; i++) if (Math.abs(len[i] - at) <= span) lay(q, i, sigma);
        }
      }
      return { contours: [], blobs: [], caps };
    },
  },
  spikes: {
    name: 'Spike tips', in: 'path', out: 'shape', hint: 'Pointed ends on a line, or a spike on each point',
    params: { size: num(0.5, 0.03, 4, 0.01), length: num(1.5, 0.1, 8, 0.1), curve: num(0, -1, 1, 0.05) },
    fn: (paths, p, w) => {
      const contours = [];
      const spike = (c, ux, uy, pr) => {
        const hw = Math.max(0.004, w / 2 * p.size * pr), L = p.length * w, N = p.curve ? 8 : 1, left = [], right = [];
        for (let i = 0; i <= N; i++) {               // a claw: the centre line bends as it thins
          const t = i / N, bend = p.curve * L * t * t * 0.6, h = hw * (1 - t);
          const x = c[0] + ux * L * t - uy * bend, y = c[1] + uy * L * t + ux * bend;
          left.push([x + uy * h, y - ux * h]);
          right.push([x - uy * h, y + ux * h]);
        }
        contours.push(poly(left.concat(right.reverse().slice(1))));
      };
      for (const q of paths) {
        const n = q.pts.length;
        if (n < 2) { const d = q.dir || [1, 0]; spike(q.pts[0], d[0], d[1], q.pr[0]); continue; }
        const a = q.pts[0], a2 = q.pts[1], b = q.pts[n - 1], b2 = q.pts[n - 2], la = dist(a, a2) || 1, lb = dist(b, b2) || 1;
        spike(a, (a[0] - a2[0]) / la, (a[1] - a2[1]) / la, q.pr[0]);
        spike(b, (b[0] - b2[0]) / lb, (b[1] - b2[1]) / lb, q.pr[n - 1]);
      }
      return shape(contours);
    },
  },

  /* ----- stamps: one mark on every point ----- */

  diamond: {
    name: 'Diamond', in: 'path', out: 'shape', hint: 'A diamond on every point',
    params: { size: num(1, 0.1, 6, 0.05), stretch: num(1, 1, 6, 0.1) },
    fn: stamp((out, x, y, r, ux, uy, p) => {
      if (p.stretch === 1) return out.push(poly([[x, y - r], [x + r, y], [x, y + r], [x - r, y]]));
      const L = r * p.stretch;                       // a shard lying along the line
      out.push(poly([[x + ux * L, y + uy * L], [x - uy * r, y + ux * r], [x - ux * L, y - uy * L], [x + uy * r, y - ux * r]]));
    }),
  },
  square: {
    name: 'Square', in: 'path', out: 'shape', hint: 'A square on every point',
    params: { size: num(1, 0.1, 6, 0.05), turn: opt('upright', ['upright', 'with line']) },
    fn: stamp((out, x, y, r, ux, uy, p) => {
      if (p.turn === 'upright') { ux = 1; uy = 0; }
      out.push(poly([[x - ux * r + uy * r, y - uy * r - ux * r], [x + ux * r + uy * r, y + uy * r - ux * r],
        [x + ux * r - uy * r, y + uy * r + ux * r], [x - ux * r - uy * r, y - uy * r + ux * r]]));
    }),
  },
  cross: {
    name: 'Cross', in: 'path', out: 'shape', hint: 'A plus sign on every point',
    params: { size: num(1.2, 0.1, 6, 0.05), weight: num(0.25, 0.05, 1, 0.05) },
    fn: stamp((out, x, y, r, ux, uy, p) => {
      const t = r * p.weight;
      out.push(poly([[x - r, y - t], [x + r, y - t], [x + r, y + t], [x - r, y + t]]));
      out.push(poly([[x - t, y - r], [x + t, y - r], [x + t, y + r], [x - t, y + r]]));
    }),
  },
  bar: {
    name: 'Bar', in: 'path', out: 'shape', hint: 'A tick across the line on every point',
    params: { size: num(1.5, 0.1, 8, 0.1), weight: num(0.1, 0.02, 1, 0.01), angle: num(90, 0, 180, 5) },
    fn: stamp((out, x, y, r, ux, uy, p) => {
      const a = p.angle * Math.PI / 180, vx = ux * Math.cos(a) - uy * Math.sin(a), vy = ux * Math.sin(a) + uy * Math.cos(a), t = r * p.weight;
      out.push(poly([[x - vx * r + vy * t, y - vy * r - vx * t], [x + vx * r + vy * t, y + vy * r - vx * t],
        [x + vx * r - vy * t, y + vy * r + vx * t], [x - vx * r - vy * t, y - vy * r + vx * t]]));
    }),
  },
  arrow: {
    name: 'Arrowhead', in: 'path', out: 'shape', hint: 'A triangle pointing along the line on every point',
    params: { size: num(1.2, 0.1, 6, 0.05) },
    fn: stamp((out, x, y, r, ux, uy) => out.push(poly([[x + ux * r, y + uy * r], [x - ux * r * 0.6 + uy * r * 0.8, y - uy * r * 0.6 - ux * r * 0.8],
      [x - ux * r * 0.6 - uy * r * 0.8, y - uy * r * 0.6 + ux * r * 0.8]]))),
  },

  // One node draws a whole piece of board artwork. What a stroke becomes depends on the element it was drawn as:
  //   (plain) trace with a drilled pad on each free end      bare:   trace, no pads
  //   bundle: several nested parallel traces                  plane:  the area drawn round, filled solid
  //   pad / via / ring: one drilled dot (the app lays a row of them as separate dots)
  // Holes are returned apart from the ink (`holes`) and cut out of the finished glyph, so a hole stays open
  // whatever runs over it.
  circuit: {
    name: 'Circuit trace', in: 'path', out: 'shape', hint: 'Printed-circuit artwork: even traces on 45° runs, drilled pads on free ends',
    params: { detail: num(1, 0.2, 4, 0.1), bend: num(0.6, 0, 3, 0.05), pad: num(2.4, 1, 5, 0.1), hole: num(0.38, 0, 0.8, 0.02),
      lanes: num(3, 2, 8, 1), gap: num(1, 0.3, 4, 0.1), grid: num(0.5, 0, 1, 0.125), joints: opt('plain', ['plain', 'via']) },
    fn: (paths, p, w) => {
      const contours = [], holes = [], hw = Math.max(0.004, w / 2), kind = CUR.kind;
      const disc = (c, k) => { const [r, h] = circuitDot(p, k, w); contours.push(circleContour(c[0], c[1], r)); if (h > 0.003) holes.push(circleContour(c[0], c[1], h)); };
      const line = pts => {
        const q = resample({ pts, pr: pts.map(() => 1) }, clamp(w * 0.2, 0.03, 0.18));
        if (!roundStroke(q.pts.flat(), () => hw, contours)) contours.push(circleContour(pts[0][0], pts[0][1], hw));
      };
      const padR = circuitDot(p, 'pad', w)[0];
      for (const q of paths) {
        const sk = circuitSkeleton(p, { w, kind, rt: CUR.routed }, q.pts.flat());
        for (const d of sk.dots) disc(d, d[3]);
        if (sk.poly) { contours.push(poly(sk.poly)); line(sk.poly.concat([sk.poly[0]])); }
        sk.lines.forEach((lane0, i) => {
          // what each end of this lane touches: nothing (a pad goes on it), another trace, or a dot / solid fill (2)
          const j = (CUR.cj && CUR.cj[i]) || CUR.join;
          // every other lane of a bundle stops short at a free end, so the pads sit staggered instead of on top of each other
          const lane = sk.lines.length > 1 && i % 2 ? circuitTrim(lane0, j[0] ? 0 : padR * 2.2, j[1] ? 0 : padR * 2.2) : lane0;
          line(circuitFillet(lane, p.bend * w));
          if (kind === 'bare') return;
          [lane[0], lane[lane.length - 1]].forEach((c, e) => {
            if (!j[e]) disc(c, 'pad');
            else if (j[e] !== 2 && p.joints === 'via') disc(c, 'via');
          });
        });
      }
      return { contours, blobs: [], holes };
    },
  },
  // One node draws a whole piece of gate work. What a stroke becomes depends on the element it was drawn as
  // (see the iron section above). The app hands in the layout of the whole glyph (`CUR.iron`); without it - in the
  // node editor's sample - the stroke is laid out on its own.
  iron: {
    name: 'Wrought iron', in: 'path', out: 'shape', hint: 'Gate work: straight bars, scrolls that curl up on free ends, rings, frames',
    params: { grid: num(0.25, 0, 1, 0.125), snap: num(12, 0, 45, 1), smooth: num(0.6, 0, 1, 0.05), curl: num(5, 1.5, 16, 0.1), turns: num(1.4, 0.5, 4, 0.05),
      tight: num(0.55, 0.3, 0.9, 0.01), taper: num(0.75, 0.15, 1, 0.05), frame: num(2, 1, 4, 0.1), reach: num(2.5, 0.5, 6, 0.1), knot: num(3.3, 1.5, 10, 0.1), husk: num(4, 2, 12, 0.1), basket: num(4.5, 2, 16, 0.1), tip: num(1.8, 1, 2.5, 0.05), ring: num(3, 1.5, 10, 0.1), wave: num(1.2, 0.3, 4, 0.1), pitch: num(7, 3, 20, 0.5), twist: num(1.8, 1, 4, 0.1),
      spear: num(8, 3, 16, 0.1), pales: num(8, 3, 30, 0.5), gate: opt('railing', ['railing', 'grid', 'scrolls', 'nested', 'panels']), motif: opt('auto', ['auto', 'heart', 's', 'z', 'lyre', 'cees', 'quatre', 'rings']), tops: opt('none', ['none', 'husk', 'finial']), ends: opt('curl', ['curl', 'taper', 'plain']), collars: opt('on', ['on', 'off']) },
    fn: (paths, p, w) => {
      const contours = [], hw = ironHw(w), kind = CUR.kind;
      const line = (pts, r, wd) => {
        if (pts.length < 2) { contours.push(circleContour(pts[0][0], pts[0][1], r * 1.6)); return; }       // a click: a rivet
        // A straight bar is exactly that: a rectangle with a round end each side. (Run through the smooth outliner its
        // four corners come out as a spindle, thin at both ends.)
        if (pts.length === 2 && !wd) {
          const [a, b] = pts, [ux, uy] = unit(b[0] - a[0], b[1] - a[1]), nx = -uy * r, ny = ux * r;
          contours.push(poly([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]), circleContour(a[0], a[1], r), circleContour(b[0], b[1], r));
          return;
        }
        // Most curves arrive finely stepped: those are outlined as they are.
        // A curve whose points lie far apart (a few corner points) is stepped finer first, or its outline goes wrong.
        let sparse = false;
        const gap = Math.max(w * 1.5, 0.12);
        for (let i = 1; i < pts.length && pts.length > 2 && !sparse; i++) sparse = dist(pts[i], pts[i - 1]) > gap;
        if (sparse) { const q = resample({ pts, pr: wd || pts.map(() => 1) }, Math.max(w * 0.6, 0.04)); pts = q.pts; wd = wd && q.pr; }
        if (!roundStroke(pts.flat(), wd ? i => r * wd[i] : () => r, contours)) contours.push(circleContour(pts[0][0], pts[0][1], r));
      };
      for (const q of paths) {
        const sk = CUR.iron || ironLayout([{ p, st: { w, kind, rt: CUR.routed }, pts: q.pts.flat(), pr: q.pr }])[0];
        const ornament = (kind, B, T) => {
          // ornaments are drawn in their own frame: `a` along the bar they sit on, `b` across it
          const L = dist(B, T), [ux, uy] = unit(T[0] - B[0], T[1] - B[1]);
          const at = (a, b) => [B[0] + ux * a - uy * b, B[1] + uy * a + ux * b];
          // a petal: a short bar swept through four points, thinning to a small ball at its tip
          const petal = (P, thick, ball = true) => {
            const pts = [], wd = [];
            for (let i = 0; i <= 14; i++) {
              const t = i / 14, u = 1 - t, c = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
              pts.push(at(c[0] * P[0][0] + c[1] * P[1][0] + c[2] * P[2][0] + c[3] * P[3][0], c[0] * P[0][1] + c[1] * P[1][1] + c[2] * P[2][1] + c[3] * P[3][1]));
              wd.push(thick * (1 - (ball ? 0.6 : 0.88) * t));
            }
            line(pts, hw, wd);
            const e = pts[pts.length - 1]; if (ball) contours.push(circleContour(e[0], e[1], hw * thick * 0.4 * p.tip));
          };
          const leaf = (a0, a1, W) => {            // a pointed leaf from a0 to a1, widest a third of the way up
            const side = [];
            for (let i = 0; i <= 14; i++) { const t = i / 14; side.push([a0 + (a1 - a0) * t, Math.sin(Math.PI * Math.pow(t, 0.62)) * W]); }
            contours.push(poly(side.map(c => at(c[0], c[1])).concat(side.slice(1, -1).reverse().map(c => at(c[0], -c[1])))));
          };
          const band = (a, half, across) => contours.push(poly([at(a - half, -across), at(a + half, -across), at(a + half, across), at(a - half, across)]));
          if (kind === 'spear') {
            // a fleur-de-lis: a pointed leaf between two petals that spring from a banded neck and curl outwards
            line([B, at(L * 0.3, 0)], hw);
            leaf(L * 0.2, L, Math.max(hw * 1.9, L * 0.085));
            for (const s of [1, -1]) petal([[L * 0.2, 0], [L * 0.52, s * L * 0.02], [L * 0.74, s * L * 0.2], [L * 0.5, s * L * 0.33]], 1.25);
            band(L * 0.2, Math.max(hw * 0.7, L * 0.035), hw * 2.2);
            contours.push(circleContour(B[0], B[1], hw * 1.5));
          } else if (kind === 'husk') {
            // a husk: two pointed leaves springing from the bar round a short spike, like the tip of a lily
            for (const s of [1, -1]) petal([[0, 0], [L * 0.34, s * L * 0.03], [L * 0.6, s * L * 0.16], [L * 0.92, s * L * 0.42]], 1.5, false);
            leaf(L * 0.05, L * 1.3, hw * 1.25);
            band(L * 0.04, Math.max(hw * 0.5, L * 0.04), hw * 1.7);
          } else if (kind === 'basket') {
            // a basket: the bar opens into a pointed cage, with two pairs of small curls inside it and a band at each end
            for (const s of [1, -1]) {
              const bow = [];
              for (let i = 0; i <= 20; i++) { const a = -L + 2 * L * i / 20; bow.push(at(a, s * L * 0.46 * Math.pow(Math.max(0, Math.cos(Math.PI * a / (2 * L))), 0.75))); }      // (at the ends a can land a hair past L: cos is then a tiny negative, and its 0.75 power NaN - which blanked every outline drawn after it in the letter)
              line(bow, hw * 1.15);
            }
            for (const sa of [1, -1]) {
              band(sa * L * 1.02, Math.max(hw * 0.6, L * 0.05), hw * 1.9);
              for (const sb of [1, -1]) petal([[sa * L * 0.1, 0], [sa * L * 0.2, sb * L * 0.3], [sa * L * 0.62, sb * L * 0.34], [sa * L * 0.52, sb * L * 0.13]], 0.85);
            }
            line([at(-L * 1.15, 0), at(L * 1.15, 0)], hw);
          } else {
            // a knot on a bar, as cast railings have them: the bar swells like a vase, a pair of thick hooks springs
            // from the swelling and curls back towards the bar, and a bead rings the bar below. It points from B to T.
            const bead = [];
            for (let i = 0; i < 20; i++) { const t = i / 20 * Math.PI * 2; bead.push(at(Math.cos(t) * L * 0.13, Math.sin(t) * hw * 2.35)); }
            contours.push(poly(bead));
            leaf(L * 0.16, L * 1.12, hw * 1.95);
            for (const s of [1, -1]) petal([[L * 0.3, s * L * 0.08], [L * 0.26, s * L * 0.52], [L * 0.8, s * L * 0.66], [L * 0.84, s * L * 0.3]], 1.5);
          }
        };
        if (sk.orn && sk.orn.length > 1) { ornament(kind, sk.orn[0], sk.orn[1]); continue; }
        for (const c of sk.caps || []) ornament(c[2], c[0], c[1]);
        for (const l of sk.lines) {
          if (kind === 'twist' && l.length > 1) {
            // a twisted bar: a thin core carrying slanted beads, a whole number of them along its length
            const len = lengths(l), total = len[len.length - 1], n = Math.max(1, Math.round(total / (p.twist * w))), pitch = total / n, a = pitch * 0.6, b = hw * 0.75;
            line(l, sk.hw * 0.55);
            for (let i = 0; i < n; i++) {
              const c = ironAlong(l, len, (i + 0.5) * pitch), cs = Math.cos(0.52), sn = Math.sin(0.52), ex = [c.dir[0] * cs - c.dir[1] * sn, c.dir[1] * cs + c.dir[0] * sn], bead = [];
              for (let k = 0; k < 16; k++) { const t = k / 16 * Math.PI * 2, x = Math.cos(t) * a, y = Math.sin(t) * b; bead.push([c.at[0] + ex[0] * x - ex[1] * y, c.at[1] + ex[1] * x + ex[0] * y]); }
              contours.push(poly(bead));
            }
            for (const c of [l[0], l[l.length - 1]]) contours.push(circleContour(c[0], c[1], hw));
          } else line(l, sk.hw, sk.wid[0]);
        }
        for (const t of sk.tips) contours.push(circleContour(t[0], t[1], hw * t[2] * p.tip));
        if (p.collars === 'on') for (const c of sk.collars) {
          const along = Math.max(w * 0.38, 0.04), [dx, dy] = c.dir, a = c.across;
          contours.push(poly([[-along, -a], [along, -a], [along, a], [-along, a]].map(([x, y]) => [c.at[0] + dx * x - dy * y, c.at[1] + dy * x + dx * y])));
        }
      }
      return { contours, blobs: [], holes: [] };
    },
  },
  // One node draws a wing blade (see the wing section above). The app hands in what the stroke shares its hub with
  // (`CUR.wing`); without it - in the node editor's sample - the stroke is a lone lance with its own fins.
  // 'fins' = how many (0 = bare lances), 'size' = fin length as a share of the blade's length, 'tail' = how much longer
  // the fin straight behind a blade is, 'notch' = depth of a machined step near the root (0 = clean wedge),
  // 'tip' = width of the blunt end as a share of the blade's length, 'cut' = how slanted that end is cut (0 = square),
  // 'belly' = how much the edges bow (1 = straight wedge; higher keeps the blade wide for longer),
  // 'weld' = how far the web in the crotch between two touching pieces reaches (0 = none),
  // 'body' = roots that stop within this many blade-widths of each other are bridged into a body (0 = never),
  // 'feathers' = shorter pointed blades fanned out beside every lance, 'fan' = the angle between them (degrees),
  // 'straight' = how far a stroke may bow (share of its length) and still be drawn dead straight (0 = follow the hand).
  // 'join' = smart joints (seat, neck, gussets; see wingWelds and wingSeat; 0 = pieces are left exactly as drawn),
  // 'tipStyle' / 'edge' / 'seam' = how a lance ends, what one of its edges does, and whether the other edge has nicks bitten out of it.
  // 'panel' / 'panelW' = the cut of an armour plate and how wide it is for the brush size; 'detail' = how heavy the
  // slits of the detailed cuts are (0, the default = flat plates; vents are always added by hand); 'vent' = the shape of vent slots (slanted, upright,
  // V-shaped, or long dashes one above the other) in a Vents cut; 'soft' = how far corners and points are rounded off
  // (0 = knife-sharp), in the manner of the printed references.
  // 'wing', 'quills', 'spread', 'sweep', 'falloff' = the layout a Wing drag lays out, how many feathers, the angle a fan
  // covers, the angle a comb's feathers trail at, and how much shorter each feather is than the one before.
  wing: {
    name: 'Wing blade', in: 'path', out: 'shape', hint: 'Hard-edged lances; strokes starting at one place share a hub of fins fitted between them',
    params: { fins: num(1, 0, 2, 0.05), size: num(0.16, 0.03, 0.6, 0.01), tail: num(1.5, 0.5, 3, 0.05), notch: num(0, 0, 2, 0.05), tip: num(0.04, 0, 0.2, 0.005),
      cut: num(0.6, 0, 2, 0.05), belly: num(2.2, 1, 4, 0.1), weld: num(0, 0, 2, 0.05), body: num(2.5, 0, 6, 0.1), feathers: num(0, 0, 4, 1), fan: num(9, 3, 30, 0.5), straight: num(0.1, 0, 0.5, 0.01), hub: num(1, 0.3, 1.6, 0.05), vary: num(0.3, 0, 0.8, 0.05),
      tipStyle: opt('cut', ['cut', 'point', 'chisel', 'fork']), edge: opt('clean', ['clean', 'step', 'serrate']), seam: num(0, 0, 2, 0.1),
      panel: opt('chamfer', ['chamfer', 'split', 'vent', 'arm', 'shield', 'vane', 'pauldron', 'greave', 'crest', 'fin', 'pod', 'slat', 'chevron', 'block', 'jet']), panelW: num(1.8, 1, 6, 0.1), detail: num(0, 0, 2, 0.05), vent: opt('slant', ['slant', 'straight', 'chevron', 'dash']), join: num(1, 0, 2, 0.05), soft: num(1, 0, 2, 0.05),
      wing: opt('fan', ['fan', 'comb', 'tier', 'stack', 'crest', 'pair']), quills: num(5, 2, 14, 1), spread: num(72, 10, 170, 1), sweep: num(50, 10, 85, 1), falloff: num(0.86, 0.6, 1, 0.01) },
    fn: (paths, p0, w, seed) => {
      const contours = [], flip = !!CUR.flip, plan = CUR.wing || { own: true, dirs: [] };
      const p = { ...wingStyled(p0, CUR.kind, CUR.sty), _seed: seed, _seat: plan.seat || null };
      for (const web of plan.webs || []) contours.push(poly(web));
      const nWeb = contours.length;                       // the bridges and webs between pieces stay as they are
      for (const q of paths) {
        const H = Math.max(0.004, w / 2 * Math.max(0.2, q.pr.reduce((a, b) => a + b, 0) / q.pr.length));
        if (q.pts.length < 2) {                           // a click
          if (CUR.kind === 'joint') wingHub(q.pts[0], 3 * H, 0, seed, flip, contours); else wingThorn([q.pts[0][0] - H, q.pts[0][1]], 0, 2 * H, H, 0, contours);
          continue;
        }
        const A = q.pts[0], B = q.pts[q.pts.length - 1], L = dist(A, B);
        if (L < 1e-4) continue;
        let bow = 0;
        for (const c of q.pts) bow = Math.max(bow, Math.abs((c[0] - A[0]) * (B[1] - A[1]) - (c[1] - A[1]) * (B[0] - A[0])) / L);
        if (CUR.kind === 'panel') { wingPanel(A, B, H * p.panelW, p, flip, seed, contours); continue; }
        if (CUR.kind === 'joint') { wingHub(A, Math.max(3 * H, L), Math.atan2(B[1] - A[1], B[0] - A[0]), seed, flip, contours); continue; }
        if (CUR.kind === 'strut') { wingLink(A, B, H, flip, contours); continue; }
        if (CUR.kind === 'vents') {                       // a cluster of slanted slots along the stroke: all one size; count, width and height are the cluster's own (see `slots` in wingPanel)
          const [ux, uy] = unit(B[0] - A[0], B[1] - A[1]), sg = flip ? -1 : 1, v = p.vary / 0.3, at = (x, y) => [A[0] + ux * x - uy * y * sg, A[1] + uy * x + ux * y * sg];
          const cnt = clamp(Math.round(L / (1.1 * H)) + Math.round((rand01(50, seed) - 0.5) * 2.4 * v), 2, 5);
          const hw = (0.22 + 0.12 * v * rand01(51, seed)) * L / cnt, h = H * clamp(1 - 0.45 * v * rand01(52, seed), 0.5, 1), vt = p.vent;
          if (vt === 'dash') {                              // dashes: long slits one above the other, each a little shorter
            const rows = Math.min(cnt, 3), tb = 0.4 * h / rows;
            for (let r = 0; r < rows; r++) { const y = -h + 2 * h * (r + 0.5) / rows, e = L * (1 - 0.14 * r); contours.push(poly([at(0, y - tb), at(e, y - tb), at(e, y + tb), at(0, y + tb)])); }
          } else for (let i = 0; i < cnt; i++) {
            const c = L * (i + 0.5) / cnt, sk = vt === 'slant' ? 0.35 * h : 0;
            if (vt === 'chevron') contours.push(poly([at(c - hw, -h), at(c + 0.2 * hw, -h), at(c + hw, 0), at(c + 0.2 * hw, h), at(c - hw, h), at(c - 0.2 * hw, 0)]));
            else contours.push(poly([at(c - hw - sk, -h), at(c + hw - sk, -h), at(c + hw + sk, h), at(c - hw + sk, h)]));
          }
          continue;
        }
        const kind = CUR.kind === 'shard' || CUR.kind === 'spike' || CUR.kind === 'plate' ? CUR.kind : '';
        const C = bow <= p.straight * L ? [A, B] : rdp(q.pts, Math.max(0.05 * w, L * (p.straight > 0 ? 0.03 : 0.006))).map(i => q.pts[i]);
        wingLance(C, kind === 'shard' ? Math.min(H, L * 0.35) : H, p, flip, kind, contours);
        if (kind) continue;
        // feathers: shorter pointed blades from the same root, fanned to one side
        const sd = (rand01(3, seed) < 0.5 ? 1 : -1) * (flip ? -1 : 1);
        for (let i = 1; i <= Math.round(p.feathers); i++) {
          const t = sd * i * p.fan * Math.PI / 180, cs = Math.cos(t), sn = Math.sin(t), k = Math.pow(0.74, i);
          wingLance(C.map(c => [A[0] + ((c[0] - A[0]) * cs - (c[1] - A[1]) * sn) * k, A[1] + ((c[0] - A[0]) * sn + (c[1] - A[1]) * cs) * k]), H * Math.pow(0.82, i), p, flip, 'spike', contours);
        }
        if (plan.own && p.fins > 0) wingFins(A, Math.atan2(C[1][1] - A[1], C[1][0] - A[0]), plan.dirs, L, 2 * H, p, seed, flip, contours);
      }
      if (p.soft > 0) for (let i = nWeb; i < contours.length; i++) contours[i] = wingSoft(contours[i], p.soft * 0.3 * w);
      return { contours, blobs: [], holes: [] };
    },
  },
  /* ----- shape effects: shape -> shape ----- */

  // Redraws whatever comes in as a screen of dots, the way a halftone print or an LED sign shows a picture.
  // The ink is painted on a fine grid and softened; every dot then takes its size from how much ink lies under it,
  // so dots are full size inside the shape and shrink away across its edge. The dots sit on one grid fixed to the
  // page (not to the stroke), so every stroke of a letter lands on the same screen.
  //   spacing - distance between dots, in stroke widths.
  //   dot     - size of a full dot, in grid squares. 1 = dots just touch; from about 1.45 they close up into solid ink.
  //   fade    - width of the soft edge, in stroke widths (0 = every dot the same size, like an LED sign).
  //   reach   - above 0 the dots carry on further out past the edge, below 0 they eat into the shape.
  //   min     - dots smaller than this share of a full dot are left out.
  //   vary    - random difference in size from dot to dot (worn print).
  //   sweep   - the share of the shape, at its far side, over which the dots die away to nothing; 'toward' is the direction.
  dots: {
    name: 'Dot matrix', in: 'shape', out: 'shape', hint: 'Turn the shape into a screen of dots: halftone print, LED sign, perforation',
    params: {
      spacing: num(0.25, 0.05, 2, 0.01), dot: num(1.5, 0.1, 2.5, 0.05), fade: num(0.35, 0, 3, 0.05), reach: num(0, -1, 1, 0.05),
      min: num(0.15, 0, 1, 0.01), vary: num(0, 0, 1, 0.05),
      grid: opt('square', ['square', 'hex']), angle: num(45, 0, 90, 1), shape: opt('round', ['round', 'square', 'diamond']),
      sweep: num(0, 0, 1, 0.05), toward: num(0, -180, 180, 5),
    },
    fn: (s, p, w) => {
      const ink = s.contours.slice();
      meltContours(s.caps, ink);                         // liquid ink is set first: the dots need a finished outline
      metaContours(s.blobs, ink);
      const dots = dotScreen(ink, p, w);
      return dots ? { contours: dots, blobs: [], caps: [], holes: s.holes, rims: s.rims } : s;
    },
  },

  // Compress: the shape as a tiny picture squashed and blown back up (low-resolution, over-compressed lettering).
  //   pixel   - size of the fake pixels, in stroke widths.
  //   stretch - above 1 the pixels are tall (a smear up and down), below 1 they are wide.
  //   soften  - 0 hard stair-steps, 1 the blobby edge of an enlarged picture.
  //   bleed   - above 0 the ink grows and small gaps close into slits, below 0 it thins and breaks into ticks.
  //   blocks  - compression noise chewing at the edges.
  //   look    - 'grain' is the same picture run through a photocopier instead: the ink becomes specks of toner.
  //             There pixel is the speck size, soften how far the edge crumbles into the paper, bleed how dense
  //             the toner is, and blocks how strong the pale clouds inside the ink are.
  compress: {
    name: 'Compress', in: 'shape', out: 'shape', hint: 'Redraw the shape as a tiny picture blown back up: stair-stepped, blobby edges, gaps closing, thin strokes breaking up. Look "grain": photocopy toner, speckled with crumbling edges',
    params: { look: opt('pixels', ['pixels', 'grain']), pixel: num(0.25, 0.02, 2, 0.01), stretch: num(1, 0.25, 4, 0.05), soften: num(0.6, 0, 1, 0.05), bleed: num(0.15, -1, 1, 0.05), blocks: num(0.25, 0, 1, 0.05) },
    fn: (s, p, w) => {
      const ink = s.contours.slice();
      meltContours(s.caps, ink);                         // liquid ink is set first: the picture needs a finished outline
      metaContours(s.blobs, ink);
      const out = compressInk(ink, p, w);
      return out ? { contours: out, blobs: [], caps: [], holes: s.holes, rims: s.rims } : s;
    },
  },

  ribs: {
    name: 'Rib sweep', in: 'path', out: 'shape', hint: 'A body of slanted ribs: claws on the outside of every bend, a holed spine down the middle, a comb where it narrows. Put Outline after it for the pen-sketch look',
    //   size: body width, in stroke widths          spacing: one rib per this many body widths (of the local width)
    //   rib: rib thickness, share of the spacing     slant / bow: how far a rib leans and bends across the body
    //   hook / drape: how much a claw curls, and turns toward the bottom of the page, past the edge     claws: how far claws reach past the outer edge, in body widths
    //   core: half width of the holed spine (share of the half width)   mesh: how often a rib breaks off inside the spine
    //   layer: share of a second, steeper layer of long ribs laid over the spine
    //   pore / wall / lumps: the spine's cell size and wall thickness (body widths), and the share of cells filled solid
    //   fringe: lumps and stubs on the inner edge     spray: share of ribs that flick a dot past their end
    //   organic: how knobbly everything is            tail: how long the narrowing tail is (0 = none)
    //   side: where the claws go ('bend' = outside of each bend)
    params: { size: num(1, 0.2, 4, 0.05), spacing: num(0.2, 0.04, 0.4, 0.005), rib: num(0.4, 0.15, 0.9, 0.01), slant: num(0.45, -3, 3, 0.05),
      bow: num(0.5, -3, 3, 0.05), hook: num(0.9, 0, 3, 0.05), drape: num(0.6, 0, 1, 0.05), claws: num(0.72, 0, 1.5, 0.05), core: num(0.62, 0, 0.95, 0.01),
      mesh: num(0.6, 0, 1, 0.05), layer: num(0.65, 0, 1, 0.05), pore: num(0.28, 0.06, 0.6, 0.01), wall: num(0.026, 0.01, 0.12, 0.005), lumps: num(0.2, 0, 1, 0.05), fringe: num(0.5, 0, 1, 0.05), spray: num(0.35, 0, 1, 0.05), organic: num(1, 0, 2, 0.05),
      tail: num(1, 0, 2, 0.05), side: opt('bend', ['bend', 'left', 'right']),
      // style: 'claws' (the loop reference: ribs, hanging claws, a holed spine) or 'bands' (the band reference: one
      // lumpy body with slanted hook and Z stripes, frayed into streaks where it starts). A stroke can carry its own.
      //   'spines' is the claws style with the reference's sharp claws: long clean arcs bowing one way to a needle point.
      //   fray: how long the frayed start of a band is, in body widths   stripes: share of stripe places used   lean: how the stripes lean (-1 mirrors)
      style: opt('claws', ['claws', 'bands', 'spines', 'mixed']), fray: num(1.6, 0, 4, 0.1), stripes: num(0.85, 0, 1, 0.05), lean: num(-0.9, -2.5, 2.5, 0.05),
      // phase: where the band's middle starts in the reference strip (0..1; -1 = each stroke picks its own)
      phase: num(-1, -1, 1, 0.01),
      // vary: how far a band may stray from the reference's own proportions, stroke to stroke (0 = only the stretches are shuffled)
      vary: num(1, 0, 2, 0.05) },
    fn: (paths, p, w, seed) => {
      const contours = [];
      const sy = (CUR.sty || '').split('|')[0];              // (after a bar: how the stroke meets others - that is the Outline node's business)
      const pp = sy === 'bands' || sy === 'claws' || sy === 'spines' || sy === 'mixed' ? { ...p, style: sy } : p;   // the style the stroke was drawn with
      // a band whose end sits inside another stroke grows out of it (see bandPlan)
      const pq = (pp.style === 'bands' || pp.style === 'spines') && CUR.join && (CUR.join[0] || CUR.join[1]) ? { ...pp, jn: [!!CUR.join[0], !!CUR.join[1]] } : pp;
      paths.forEach((q, i) => { if (q.pts.length >= 2) contours.push(...ribInk(q, pq, w, (seed || 1) + i * 17)); });
      return shape(contours);
    },
  },

  outline: {
    name: 'Outline', in: 'shape', out: 'shape', hint: 'Only the edge of the ink, as one thin pen line. Everything drawn with it in a letter is joined first, so strokes crossing leave little cut-out windows (graffiti outline sketch)',
    // The ink is not drawn here: it is handed on as "rim" ink, and once every stroke of the letter is known all of it is
    // joined into one shape and only its edge is kept (rimContours). Outlining stroke by stroke would draw every
    // crossing as two overlapping rings instead of one outline with windows.
    //   line:   pen width, in stroke widths      wobble: how unsteady the pen is (0 = mechanical)
    //   grain:  how long one wobble is, in stroke widths
    //   side:   'inside' keeps the drawn shape exactly (the pen runs just inside its edge); 'centre' rides on the edge
    //   windows: where two strokes cross, the overlap is opened as a small window set in from its edges
    //            (0 = none; higher = bigger windows, as the inset shrinks)
    //   close:  gaps and notches narrower than this many pen widths are filled, so joins read as one clean line
    params: { line: num(0.07, 0.01, 0.5, 0.005), wobble: num(0.3, 0, 1, 0.05), grain: num(1.2, 0.2, 6, 0.1), side: opt('inside', ['inside', 'centre']),
      windows: num(0, 0, 1, 0.05), split: opt('triangles', ['triangles', 'whole']), close: num(0, 0, 4, 0.1),
      // melt:  how far apart body strokes may lie and still flow into one bulky mass, in stroke widths
      // lumps: how uneven the melted mass's edge is (soft bumps along the top of a piece)
      // holes: how many holes are seeded inside the mass (triangles, domes, lenses, blobs...), holesize the biggest, in stroke widths
      // thread: a stroke thinner than this share of the letter's usual stroke is a thread: it never melts and never gets holes
      melt: num(0, 0, 3, 0.05), lumps: num(0, 0, 1, 0.05), holes: num(0, 0, 1, 0.05), holesize: num(0.7, 0.2, 2, 0.05), thread: num(0, 0, 1, 0.05),
      // seeds: the share of holes cut in the shapes of the reference's own holes (the rest are made up)
      seeds: num(0, 0, 1, 0.05),
      // look: 'outline' draws only the pen line round everything; 'solid' fills the piece, holes and cracks left open
      look: opt('outline', ['outline', 'solid']),
      // dust: a hole in the ink smaller than this many pen widths across is closed over
      dust: num(8, 0, 12, 0.5) },
    fn: (s, p, w) => {
      const ink = s.contours.slice();
      meltContours(s.caps, ink);
      metaContours(s.blobs, ink);
      if (!ink.length) return { contours: [], blobs: [], caps: [], holes: s.holes, rims: s.rims || [] };
      // a Ribcage band lies over what was drawn before it: its ink is outlined on its own, and `cover` (its body with
      // the stripes filled in) hides whatever is under it
      const over = ink.some(c => c.band);
      return { contours: [], blobs: [], caps: [], holes: s.holes,
        rims: (s.rims || []).concat([{ ink, over, pen: over && ink.some(c => c.pen), cover: over ? (ink.find(c => c.cover) || {}).cover || ink.filter(c => c.outer) : null, tuck: over && CUR.join ? [!!CUR.join[0], !!CUR.join[1]] : null, spine: over ? (ink.find(c => c.spine) || {}).spine || null : null, bridges: over ? (ink.find(c => c.bridges) || {}).bridges || null : null,
          // how this stroke meets what it touches: '' (the brush decides), 'weave' or 'blend' - the stroke's own choice, kept after a bar in its style
          meet: over ? ((CUR.sty || '').split('|')[1] || '') : '', lw: Math.max(0.004, p.line * w), wob: p.wobble, grain: Math.max(0.04, p.grain * w), side: p.side, win: p.windows, split: p.split, close: p.close,
        w, melt: p.melt, lumps: p.lumps, holes: p.holes, holeSize: p.holesize, thread: p.thread, seeds: p.seeds, look: p.look, dust: p.dust }]) };
    },
  },

  output: { name: 'Output', in: 'shape', params: {}, hint: 'What ends up in the letter' },
};

// Add-node menu, grouped.
const NODE_MENU = [
  ['Line effects', ['smooth', 'simplify', 'snap', 'jitter', 'wave', 'taper', 'tip', 'thread', 'follow', 'flow', 'profile', 'room', 'bulb', 'swell', 'width', 'pressure', 'contrast', 'offset', 'extend', 'trim', 'dash', 'joinends', 'branches']],
  ['Make points', ['scatter', 'corners', 'ends', 'droplets']],
  ['Draw the line', ['round', 'worn', 'sharp', 'pencil', 'nib', 'melt', 'blobs', 'spikes', 'circuit', 'iron', 'wing', 'ribs']],
  ['Stamp on points', ['diamond', 'square', 'cross', 'bar', 'arrow']],
  ['Shape effects', ['dots', 'outline', 'compress']],
];

/* ---------------- running a graph ---------------- */

function paramsOf(node) {
  const def = NODE_DEFS[node.type], out = {};
  for (const k in def.params) out[k] = node.params && node.params[k] !== undefined ? node.params[k] : def.params[k].def;
  return out;
}

/* ---------------- processor: temporary nodes on a brush ----------------
   A stack of extra nodes per brush id, kept in memory only (never in the brush or the project file).
   Whenever the brush runs, the stack is spliced into its graph:
     line effects (line in, line out)   right after Stroke, in stack order
     line drawers (line in, shape out)  fed by the processed line, drawn alongside the brush's own ink
     shape effects (shape in/out)       right before Output, in stack order                                  */
const PROC = new Map();                 // brush id -> [{ id, type, params, on }]
const procSlot = type => { const d = NODE_DEFS[type]; return !d ? '' : d.in === 'path' && d.out === 'path' ? 'line' : d.in === 'path' && d.out === 'shape' ? 'draw' : d.in === 'shape' && d.out === 'shape' ? 'shape' : ''; };
function processorOf(id) { return PROC.get(id) || []; }
function setProcessor(id, list) { if (list && list.length) PROC.set(id, list); else PROC.delete(id); }
function clearProcessors() { PROC.clear(); }
function processed(brush, all) {        // all: include switched-off nodes too (for baking)
  const list = brush && PROC.get(brush.id);
  const act = list && list.filter(p => (all || p.on !== false) && procSlot(p.type));
  if (!act || !act.length) return brush;
  const stroke = brush.nodes.find(n => n.type === 'stroke'), out = brush.nodes.find(n => n.type === 'output');
  if (!stroke || !out) return brush;
  const nodes = brush.nodes.slice(), links = [];
  const put = (p, from) => { nodes.push({ id: p.id, type: p.type, x: 0, y: 0, params: p.params, on: p.on }); if (from) links.push({ from, to: p.id }); };
  let tail = stroke.id;
  for (const p of act) if (procSlot(p.type) === 'line') { put(p, tail); tail = p.id; }
  const fx = act.filter(p => procSlot(p.type) === 'shape'), sink = fx.length ? fx[0].id : out.id;
  for (const l of brush.links) links.push({ from: l.from === stroke.id ? tail : l.from, to: l.to === out.id ? sink : l.to });
  for (const p of act) if (procSlot(p.type) === 'draw') { put(p, tail); links.push({ from: p.id, to: sink }); }
  fx.forEach((p, i) => { put(p, i ? fx[i - 1].id : null); links.push({ from: p.id, to: fx[i + 1] ? fx[i + 1].id : out.id }); });
  return { ...brush, nodes, links };
}

// input: [{ pts: [[x, y], ...], pr: [...] }]   ->   { contours, blobs }
function run(brush, input, w, seed, probe, ctx) {
  brush = processed(brush);
  CUR = { deal: (ctx && Number.isFinite(ctx.deal)) ? ctx.deal : seed, join: (ctx && ctx.join) || [false, false], host: (ctx && ctx.host) || [0, 0],
    frac: (ctx && ctx.frac) || null, load: (ctx && ctx.load) || null, room: (ctx && ctx.room) || null, roomW: (ctx && ctx.roomW) || null,
    budget: (ctx && ctx.budget) || null, webs: (ctx && ctx.webs) || null, traced: !!(ctx && ctx.traced), measured: !!(ctx && ctx.measured), thread: !!(ctx && ctx.thread), kind: (ctx && ctx.kind) || '', cj: (ctx && ctx.cj) || null, routed: !!(ctx && ctx.routed), iron: (ctx && ctx.iron) || null, wing: (ctx && ctx.wing) || null, flip: !!(ctx && ctx.flip), sty: (ctx && ctx.sty) || '', heel: (ctx && ctx.heel) || null, precise: !!(ctx && ctx.precise) };
  const memo = new Map(), busy = new Set();
  const ev = id => {
    if (memo.has(id)) return memo.get(id);
    if (busy.has(id)) return null;                 // a loop in the wiring: ignore it
    busy.add(id);
    const node = brush.nodes.find(n => n.id === id), def = node && NODE_DEFS[node.type];
    let val = null;
    if (def && node.type === 'stroke') val = { type: 'path', paths: input };
    else if (def) {
      const ins = brush.links.filter(l => l.to === id).map(l => ev(l.from)).filter(v => v && v.type === def.in);
      if (def.in === 'path') {
        const paths = ins.flatMap(v => v.paths).filter(q => q.pts.length > 0);
        const r = def.fn(paths, paramsOf(node), w, seed);
        val = def.out === 'path' ? { type: 'path', paths: r } : { type: 'shape', contours: r.contours, blobs: r.blobs, caps: r.caps || [], holes: r.holes || [], rims: r.rims || [] };
      } else {
        val = { type: 'shape', contours: ins.flatMap(v => v.contours), blobs: ins.flatMap(v => v.blobs), caps: ins.flatMap(v => v.caps), holes: ins.flatMap(v => v.holes || []), rims: ins.flatMap(v => v.rims || []) };
        if (def.fn) {                              // a shape effect: everything plugged into it, redrawn
          const r = def.fn(val, paramsOf(node), w, seed);
          val = { type: 'shape', contours: r.contours, blobs: r.blobs || [], caps: r.caps || [], holes: r.holes || [], rims: r.rims || [] };
        }
      }
    }
    busy.delete(id);
    memo.set(id, val);
    return val;
  };
  if (probe) return ev(probe);
  const out = brush.nodes.find(n => n.type === 'output');
  const v = out && ev(out.id);
  return v ? { contours: v.contours, blobs: v.blobs, caps: v.caps, holes: v.holes || [], rims: v.rims || [] } : { contours: [], blobs: [], caps: [], holes: [], rims: [] };
}

function evalBrush(brush, st, join, host, link) {
  const pts = [];
  for (let i = 0; i + 1 < st.pts.length; i += 2) pts.push([st.pts[i], st.pts[i + 1]]);
  return run(brush, [{ pts, pr: st.pr && st.pr.length === pts.length ? st.pr.map(v => clamp(+v || 0, 0, 4)) : pts.map(() => 1) }], st.w, st.seed || 1, null, { ...(link || { join, host }), traced: !!st.traced, measured: !!st.fit, routed: !!st.rt, thread: !!st.thread || st.kind === 'thread', kind: st.kind || (st.thread ? 'thread' : ''), flip: !!st.fl, sty: st.sty || '', precise: !!st.pc, deal: Number.isFinite(st.dk) ? st.dk : (st.seed || 1) });
}

// ----- Cyber sigil styles -----
// A stroke drawn with a style carries it as 'style|variant|amount' in st.sty. The first variant of a style is its default.
// 'bramble' is the three merged: one style, no variations, drawn whole (sigilShape); what is drawn decides what appears.
// 'spire' is a fourth, from the second reference (_test/sigil-refs/spire.png): Bramble's stem, pen and Hand, its own
// structures - barbed spires, sparkles, bead chains, the eye, crescent claws, knots, drips, star swags, harpoons, arches,
// melted ink - and needle ends instead of curled-over ones. It is drawn by sigilShape alongside Bramble, which it leaves as it was.
const SIGIL_STYLES = { thorn: ['spike', 'hook', 'cross'], scroll: ['hook', 'spiral', 'pair'], web: ['lobes', 'cells', 'membrane'], bramble: ['auto'], spire: ['auto'], marble: ['auto'], snap: ['auto'] };      // marble: drawn by marbleInk, every Marble stroke in a letter together
const sigilWhole = o => !!o && ((o.style === 'thorn' && o.variant === 'spike') || o.style === 'bramble' || o.style === 'spire');      // styles drawn whole, from scratch
const sigilVineStyle = style => style === 'bramble' || style === 'spire';      // drawn on Bramble's stem, pen and Hand
// The width a Bramble or Spire stroke is drawn at, from the brush. Up to 0.3 (the size the styles were tuned at) it is
// the brush; above, it grows as brush^0.4, so a heavier brush draws a bolder vine - the same vine scaled up - not a fat
// lumpy body (user: "brush size is fragile...", then of the lumps in a thick stem: "can u fix it").
const sigilVineW = v => v <= 0.3 ? v : 0.3 * Math.pow(v / 0.3, 0.4);
function parseSigilSty(sty) {
  if (typeof sty !== 'string' || !sty) return null;
  const [style, variant, amount] = sty.split('|'), list = Object.prototype.hasOwnProperty.call(SIGIL_STYLES, style) ? SIGIL_STYLES[style] : null;
  if (!list) return null;
  const a = amount === undefined || amount === '' || isNaN(+amount) ? 0.6 : clamp(+amount, 0, 1);
  return { style, variant: list.includes(variant) ? variant : list[0], amount: a };
}

// For every stroke: does its start / its end sit inside another stroke's body?
// A blade can then stay full width where it grows out of something, and come to a point where it is free.
function findJoins(strokes) {
  const segDist = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const inside = (x, y, self) => strokes.some(o => {
    if (o === self || o.pts.length < 4) return false;
    const reach = o.w * 0.5;
    for (let i = 0; i + 3 < o.pts.length; i += 2) if (segDist(x, y, o.pts[i], o.pts[i + 1], o.pts[i + 2], o.pts[i + 3]) < reach) return true;
    return false;
  });
  return strokes.map(s => {
    const n = s.pts.length;
    return n < 4 ? [false, false] : [inside(s.pts[0], s.pts[1], s), inside(s.pts[n - 2], s.pts[n - 1], s)];
  });
}

// Strokes that notice each other. For every stroke end:
//   - if it sits inside another stroke, it is a joint (the blade keeps its full width there);
//   - if it stops just short of another stroke (within about one stroke-width), it is carried on to that stroke's
//     middle and treated as a joint. So a blade drawn roughly toward a body attaches to it.
// Returns, per stroke, { join: [start, end], pts, pr } with any carried-on ends added.
function linkStrokes(strokes) {
  const nearest = (x, y, o) => {
    let best = null, bd = Infinity, bdir = [1, 0];
    for (let i = 0; i + 3 < o.pts.length; i += 2) {
      const ax = o.pts[i], ay = o.pts[i + 1], dx = o.pts[i + 2] - ax, dy = o.pts[i + 3] - ay, l2 = dx * dx + dy * dy;
      const t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0, cx = ax + t * dx, cy = ay + t * dy, d = Math.hypot(x - cx, y - cy);
      if (d < bd) { bd = d; best = [cx, cy]; bdir = l2 ? [dx / Math.sqrt(l2), dy / Math.sqrt(l2)] : [1, 0]; }
    }
    return best && { d: bd, at: best, dir: bdir };
  };
  // Strokes this stroke lies on top of for most of its length (the hand went over a line again). The two are the same
  // ink: neither joins the other, closes a loop with it, or squeezes it. Each is drawn as it would be alone.
  const over = strokes.map(s => {
    const set = new Set(), n = s.pts.length;
    if (n < 4) return set;
    const step = Math.max(2, Math.floor(n / 48) * 2);
    strokes.forEach((o, oi) => {
      if (o === s || o.pts.length < 4 || o.w < 0.4 * s.w || s.w < 0.4 * o.w || s.grown || o.grown) return;      // grown pieces are placed, never "drawn over"
      let near = 0, tot = 0;
      for (let i = 0; i < n; i += step) { tot++; const h = nearest(s.pts[i], s.pts[i + 1], o); if (h && h.d < 0.25 * (s.w + o.w)) near++; }
      if (tot >= 3 && near >= 0.6 * tot) set.add(oi);
    });
    return set;
  });
  const same = (i, j) => over[i].has(j) || over[j].has(i);
  const links = strokes.map((s, si) => {
    const n = s.pts.length, res = { join: [false, false], host: [0, 0], pts: s.pts, pr: s.pr, over: over[si] };
    if (n < 4) return res;
    const ends = [[s.pts[0], s.pts[1]], [s.pts[n - 2], s.pts[n - 1]]], carry = [null, null], hostAt = [null, null];
    ends.forEach(([x, y], e) => {
      const isTip = s.fit && s.pr && s.pr.length === n / 2 && (e ? s.pr[s.pr.length - 1] : s.pr[0]) < 0.4;
      let hx = 0, hy = 0;                               // which way this end is heading, judged over its last third of a cell
      for (let j = e ? n - 4 : 2; j >= 0 && j < n; j += e ? -2 : 2) { hx = x - s.pts[j]; hy = y - s.pts[j + 1]; if (Math.hypot(hx, hy) >= 0.3) break; }
      const hl = Math.hypot(hx, hy) || 1;
      const toward = at => { const d = Math.hypot(at[0] - x, at[1] - y); return d < 1e-6 || ((at[0] - x) * hx + (at[1] - y) * hy) / (d * hl) > 0.5; };
      let reach = null;
      for (let oi = 0; oi < strokes.length; oi++) {
        const o = strokes[oi];
        if (o === s || o.pts.length < 4 || same(si, oi) || o.grown) continue;      // nothing joins a grown piece: it is decoration on what was drawn
        const hit = nearest(x, y, o);
        if (!hit) continue;
        if (hit.d < o.w * 0.5) { res.join[e] = true; res.host[e] = o.w; reach = null; hostAt[e] = { ...hit, o }; break; } // already inside it
        if (!isTip && hit.d < o.w * 0.5 + (s.thread ? Math.max(0.35, s.w * 0.9) : s.w * 0.9) && toward(hit.at) && (!reach || hit.d < reach.d)) reach = { d: hit.d, at: hit.at, w: o.w, dir: hit.dir, o };   // close, and heading for it: carry it on
      }
      if (reach && !res.join[e]) { res.join[e] = true; res.host[e] = reach.w; carry[e] = reach.at; hostAt[e] = reach; }
      else if (TUNE.jointTuck && hostAt[e] && hostAt[e].d > 0.03 && !s.fit) carry[e] = hostAt[e].at;      // inside it but off its middle: start from the middle
    });
    if (carry[0] || carry[1]) {
      res.pts = s.pts.slice();
      if (s.pr && s.pr.length === n / 2) res.pr = s.pr.slice();
      if (carry[1]) { res.pts.push(carry[1][0], carry[1][1]); if (res.pr) res.pr.push(res.pr[res.pr.length - 1]); }
      if (carry[0]) { res.pts.unshift(carry[0][0], carry[0][1]); if (res.pr) res.pr.unshift(res.pr[0]); }
    }
    // Peel: a blade or thorn rooted on another stroke leaves along it and curves away, instead of sticking out of its side.
    const root = res.join[0] && !res.join[1] ? 0 : res.join[1] && !res.join[0] ? 1 : -1;
    if (TUNE.jointHeel && root >= 0 && hostAt[root] && !s.fit && !s.thread && !s.grown && (!s.kind || s.kind === 'thorn') && hostAt[root].o.w >= 0.4 * s.w)
      res.heel = root ? [null, { r0: ends[1], at: hostAt[1].at, dir: hostAt[1].dir, host: strokes.indexOf(hostAt[1].o), hw: hostAt[1].o.w * 0.5 }]
        : [{ r0: ends[0], at: hostAt[0].at, dir: hostAt[0].dir, host: strokes.indexOf(hostAt[0].o), hw: hostAt[0].o.w * 0.5 }, null];
    if (TUNE.jointPeel && root >= 0 && hostAt[root] && !s.fit && !s.thread && !s.grown && (!s.kind || s.kind === 'thorn')) {
      const h = hostAt[root];
      let P = [], R = res.pr ? res.pr.slice() : null;
      for (let i = 0; i < res.pts.length; i += 2) P.push([res.pts[i], res.pts[i + 1]]);
      if (root) { P.reverse(); if (R) R.reverse(); }
      const D = Math.max(0.3, 1.5 * s.w + 0.5 * h.o.w);            // how far out along the stroke the bend is over
      let k = 1, run = 0;
      while (k < P.length - 1 && run < D) { run += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); k++; }
      const far = P[k], sg = ((far[0] - h.at[0]) * h.dir[0] + (far[1] - h.at[1]) * h.dir[1]) >= 0 ? 1 : -1;
      const back = TUNE.jointPeel * (0.5 * h.o.w + s.w);
      const on = nearest(h.at[0] - sg * h.dir[0] * back, h.at[1] - sg * h.dir[1] * back, h.o), P0 = on ? on.at : h.at;
      const N = 10, curve = [];
      for (let j = 0; j < N; j++) { const u = j / N, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; curve.push([a * P0[0] + b * h.at[0] + c * far[0], a * P0[1] + b * h.at[1] + c * far[1]]); }
      P = curve.concat(P.slice(k));
      if (R) R = Array(N).fill(R[0]).concat(R.slice(k));
      if (root) { P.reverse(); if (R) R.reverse(); }
      res.pts = P.flat(); if (R) res.pr = R;
    }
    return res;
  });
  if (strokes.length <= 400) measureStructure(strokes, links);
  return links;
}

// Growth: the pieces a styled stroke adds to itself, worked out from the drawing as it stands.
// strokes / links are what linkStrokes takes and returns (drawn strokes only). Returns child strokes
// { pts, w, seed, brush, kind, grown: 1, parent } that are linked and drawn like any stroke, but never stored and never
// allowed to change a drawn stroke (see `grown` in linkStrokes). opts: { cap: most children in all, skip: Set of strokes
// that grow nothing (the stroke in hand) }.
//   thorn  - spikes on the outside of bends and at joints; the tip runs on as a hair
//   scroll - a curl forking off just before each free end, and small curls budding on the inside of bends
//   web    - bridges across to the stroke running alongside, so the gap is cut into cells
// Thin strokes grow many fine pieces, thick strokes fewer and heavier ones (t: 0 thin .. 1 thick).
const GROW = { thinW: 0.3, thickW: 1.5, spacing: [2.2, 4.5], childW: [0.22, 0.38], thornLen: [3.5, 2.2], thornLean: 20, hookLean: 45, hookTurn: 70,
  needle: 4, curlR: [4, 2.5], curlW: [0.34, 0.42], curlBack: 3, hookSweep: 200, spiralSweep: 450, reach: [7.5, 5],
  holeAt: 0.45, holeW: 0.32, holeLen: 0.7, knotGap: [4.4, 3.0], knotLen: [4.6, 3.8], knotW: [0.3, 0.5], flare: 1.6, swell: 1.3, foot: [0.8, 1.0], grain: 0.6, lobeW: 0.38, lobeBow: 0.25, cellW: 0.3, finial: 1.5, skinW: 0.12, skinBow: 0.4, skinPack: 0.6, hairW: 0.1 };
function sigilGrowth(strokes, links, opts) {
  const cap = opts && opts.cap !== undefined ? Math.max(0, opts.cap) : 250, skip = (opts && opts.skip) || null;
  const mix = (a, t) => a[0] + (a[1] - a[0]) * t, rad = d => d * Math.PI / 180;
  // every drawn stroke as a clean polyline with running length
  const G = strokes.map((st, i) => {
    const f = (links[i] && links[i].pts) || st.pts, P = [], L = [];
    for (let k = 0; k + 1 < f.length; k += 2) {
      const last = P[P.length - 1], d = last ? Math.hypot(f[k] - last[0], f[k + 1] - last[1]) : 0;
      if (last && d < 1e-6) continue;
      L.push(last ? L[L.length - 1] + d : 0); P.push([f[k], f[k + 1]]);
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return { P, L, total: L.length ? L[L.length - 1] : 0, w: st.w, box: [x0, y0, x1, y1], grown: !!st.grown };
  });
  const at = (g, s) => {
    s = clamp(s, 0, g.total);
    let lo = 0, hi = g.L.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.L[m] <= s) lo = m; else hi = m; }
    const a = g.P[lo], b = g.P[hi], d = g.L[hi] - g.L[lo], u = d > 0 ? (s - g.L[lo]) / d : 0;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
  const tan = (g, s, d) => { const a = at(g, s - d), b = at(g, s + d), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  // signed bend at s: radians turned per unit length; positive = turning to the left of travel
  const bend = (g, s, d) => { const a = tan(g, s - d, d * 0.5), b = tan(g, s + d, d * 0.5); return Math.asin(clamp(a[0] * b[1] - a[1] * b[0], -1, 1)) / (2 * d); };
  const nearestOn = (g, x, y) => {
    let bd = Infinity, bs = 0, bp = null;
    for (let k = 0; k + 1 < g.P.length; k++) {
      const a = g.P[k], b = g.P[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0;
      const px = a[0] + u * dx, py = a[1] + u * dy, d = Math.hypot(x - px, y - py);
      if (d < bd) { bd = d; bs = g.L[k] + u * (g.L[k + 1] - g.L[k]); bp = [px, py]; }
    }
    return { d: bd, s: bs, p: bp };
  };
  const hit = (a, b, c, d) => {                    // where along a-b it properly crosses c-d, or -1
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return -1;
    const u = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, v = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
    return u > 1e-9 && u < 1 - 1e-9 && v > 1e-9 && v < 1 - 1e-9 ? u : -1;
  };
  // A piece stops short of the first drawn stroke it would cross, and short of any other stroke's ink it would run into
  // (half that stroke's width plus half its own). free: strokes it is meant to end on. Its own parent does not count
  // near the root (rootS = where on the parent it stands), and only when actually crossed.
  // ownRun: how far along itself the piece may still be tangled with its own stroke's root (a hooked horn that sweeps
  // back over the stroke further out than that is cut like anything else).
  const fit = (P, wc, pi, rootS, free, ownRun) => {
    const own = G[pi], guard = Math.max(1.2 * own.w, 0.3);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const seg = [0];
    for (let k = 1; k < P.length; k++) seg.push(seg[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    const run = seg[seg.length - 1], step = Math.max(0.25 * wc, 0.02), tangle = ownRun || Math.min(1.5 * own.w, 0.5 * run);
    let keep = run;
    for (let j = 0; j < G.length; j++) {
      const g = G[j];
      if (g.grown || g.P.length < 2 || (free === 'own' ? j === pi : free && free.has(j))) continue;      // 'own': it runs along its own stroke
      const lim = j === pi ? 0 : 0.5 * wc + 0.5 * g.w;
      if (g.box[0] - lim > x1 || g.box[2] + lim < x0 || g.box[1] - lim > y1 || g.box[3] + lim < y0) continue;
      for (let k = 1; k < P.length && seg[k - 1] < keep; k++) for (let m = 0; m + 1 < g.P.length; m++) {      // crossings
        if (j === pi && rootS !== null && seg[k - 1] < tangle && Math.abs((g.L[m] + g.L[m + 1]) / 2 - rootS) < guard) continue;
        const u = hit(P[k - 1], P[k], g.P[m], g.P[m + 1]);
        if (u >= 0) keep = Math.min(keep, seg[k - 1] + u * (seg[k] - seg[k - 1]) - 0.5 * wc - 0.5 * g.w);
      }
      if (j === pi) continue;
      for (let k = 1; k < P.length && seg[k - 1] < keep; k++) {                                                // running into its ink
        const len = seg[k] - seg[k - 1], n = Math.max(1, Math.ceil(len / step));
        for (let q = 0; q <= n; q++) {
          const d = seg[k - 1] + len * q / n;
          if (d >= keep) break;
          const x = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * q / n, y = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * q / n;
          if (nearestOn(g, x, y).d < lim) { keep = Math.min(keep, d - step); break; }
        }
      }
    }
    if (keep >= run) return run >= 1.5 * wc ? P : null;
    if (keep < 1.5 * wc) return null;
    const out = [P[0]];
    for (let k = 1; k < P.length; k++) {
      if (seg[k] <= keep) { out.push(P[k]); continue; }
      const u = (keep - seg[k - 1]) / (seg[k] - seg[k - 1] || 1);
      out.push([P[k - 1][0] + (P[k][0] - P[k - 1][0]) * u, P[k - 1][1] + (P[k][1] - P[k - 1][1]) * u]);
      break;
    }
    return out.length >= 2 ? out : null;
  };
  // strokes that bridge gaps themselves (so the one facing them need not)
  const webber = strokes.map(st => { const o = parseSigilSty(st.sty); return !!(o && o.style === 'web' && o.amount > 0 && !st.pc && !st.grown && !(skip && skip.has(st))); });
  const per = [];                                  // children, parent by parent
  strokes.forEach((st, pi) => {
    const sty = parseSigilSty(st.sty), g = G[pi], w = st.w, k = links[pi] || {}, kids = [];
    per.push(kids);
    if (!sty || !(sty.amount > 0) || st.grown || st.pc || st.fit || st.thread || (st.kind && st.kind !== 'body' && st.kind !== 'spindle')) return;
    if ((skip && skip.has(st)) || g.P.length < 2 || !(w > 0) || g.total < 3 * w) return;
    if (sigilWhole(sty)) return;      // drawn whole, from scratch (sigilShape): it grows no pieces
    if (sty.style === 'marble') return;      // Marble grows its web as a whole (marbleInk), not as pieces
    if (sty.style === 'snap') return;      // Snap draws its blades as a whole (snapInk)
    let seedN = ((st.seed || 1) * 2654435761 + pi * 97) >>> 0;
    const rnd = () => { seedN = (seedN + 0x6D2B79F5) >>> 0; let x = seedN; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const t = clamp((w - GROW.thinW) / (GROW.thickW - GROW.thinW), 0, 1), d = Math.max(0.75 * w, 0.05);
    const spacing = w * mix(GROW.spacing, t) * 0.6 / Math.max(sty.amount, 0.05);
    const join = k.join || [false, false];
    const put = (P, cw, kind, rootS, free, extra) => {
      const Q = fit(P, cw, pi, rootS, free, extra && extra.ownRun);
      if (!Q) return false;
      const kid = { pts: Q.flat(), w: cw, seed: 1 + Math.floor(rnd() * 1e6), brush: st.brush, kind, grown: 1, parent: pi, ...extra };
      delete kid.ownRun;
      if (kid.flare) {                               // a wide foot that narrows fast: thickness along the piece, root to tip
        const L = [0]; for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
        const tot = L[L.length - 1] || 1, n = Math.max(7, Q.length), P2 = [], pr = [];
        for (let i = 0, q = 0; i < n; i++) {
          const d = tot * i / (n - 1);
          while (q < Q.length - 2 && L[q + 1] < d) q++;
          const u = clamp((d - L[q]) / (L[q + 1] - L[q] || 1), 0, 1);
          P2.push(Q[q][0] + (Q[q + 1][0] - Q[q][0]) * u, Q[q][1] + (Q[q + 1][1] - Q[q][1]) * u);
          pr.push(1 + kid.flare * Math.pow(1 - i / (n - 1), 3));
        }
        kid.pts = P2; kid.pr = pr; delete kid.flare;
      }
      kids.push(kid);
      return true;
    };
    const frame = s => { const T = tan(g, s, d), b = bend(g, s, Math.max(1.5 * w, 0.04 * g.total)); return { p: at(g, s), T, N: [-T[1], T[0]], b }; };
    const turnBy = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
    // an arc: starts at p heading dir, turns `sweep` radians (signed) while its radius goes from r0 to r1
    const curl = (p, dir, sweep, r0, r1) => {
      const n = Math.max(6, Math.ceil(Math.abs(sweep) / rad(12))), P = [p.slice()];
      let a = Math.atan2(dir[1], dir[0]), q = p.slice();
      for (let i = 0; i < n; i++) { const r = r0 + (r1 - r0) * (i + 0.5) / n, da = sweep / n; a += da / 2; q = [q[0] + Math.cos(a) * r * Math.abs(da), q[1] + Math.sin(a) * r * Math.abs(da)]; a += da / 2; P.push(q); }
      return P;
    };
    // thick ink is pierced where strokes meet: a small slit cut out of everything at each joint (kind 'carve': the app
    // cuts these out, they are not linked with the rest)
    if (t > GROW.holeAt && sty.style !== 'scroll') for (const wb of k.webs || []) {
      const s = wb.f * g.total, h = 0.5 * GROW.holeLen * w, a = at(g, s - h), m = at(g, s), b = at(g, s + h);
      kids.push({ pts: [a[0], a[1], m[0], m[1], b[0], b[1]], w: GROW.holeW * w, seed: 1 + Math.floor(rnd() * 1e6), brush: st.brush, kind: 'carve', grown: 1, parent: pi, role: 'hole' });
    }
    if (sty.style === 'thorn') {
      const cw = w * mix(GROW.childW, t), len0 = w * mix(GROW.thornLen, t), bw = Math.max(1.5 * w, 0.04 * g.total);
      const tipEnd = !join[1] ? 1 : !join[0] ? 0 : -1;        // which end is the free tip the stroke thins toward
      // roughly how wide the stroke still is at s (1 = full): it runs out to a needle at its tip
      const body = s => st.kind === 'spindle' ? clamp(1.25 * Math.pow(2 * Math.min(s, g.total - s) / g.total, 0.6), 0.3, 1)      // a spindle thins toward both ends
        : tipEnd < 0 ? 1 : clamp(1.25 * Math.pow((tipEnd ? g.total - s : s) / g.total, 0.6), 0.3, 1);
      const outOf = (f, i) => Math.abs(f.b) * w > 0.02 ? -Math.sign(f.b) : (i % 2 ? 1 : -1);
      if (sty.variant === 'spike') {
        // (never reached: a Spike stroke is drawn whole, from scratch - see sigilShape)
      } else {
        const roots = [];
        for (let s = Math.max(w, 0.5 * spacing); s < g.total - w;) {
          const b = Math.abs(bend(g, s, bw)) * spacing;
          roots.push({ s, side: 0 });
          s += spacing * (b > 0.35 ? 0.5 : b < 0.08 ? 2 : 1);
        }
        for (const wb of k.webs || []) {             // a pair either side of every joint
          const s = wb.f * g.total;
          if (s - 0.9 * w > 0.5 * w) roots.push({ s: s - 0.9 * w, side: 1 });
          if (s + 0.9 * w < g.total - 0.5 * w) roots.push({ s: s + 0.9 * w, side: -1 });
        }
        roots.forEach((r, ri) => {
          const f = frame(r.s), out = r.side || outOf(f, ri);
          const len = len0 * (0.8 + 0.4 * rnd()) * (0.6 + 0.4 * clamp(Math.min(r.s, g.total - r.s) / (4 * w), 0, 1));
          for (const side of sty.variant === 'cross' ? [out, -out] : [out]) {
            const N = [f.N[0] * side, f.N[1] * side];
            if (sty.variant === 'hook') {
              const dir = turnBy(N, -side * rad(GROW.hookLean)), sweep = -side * rad(GROW.hookTurn), R = 1.3 * len / Math.abs(sweep);
              put(curl(f.p, dir, sweep, R, R), cw * 0.8, 'thorn', r.s, null);
            } else {
              const dir = turnBy(N, -side * rad(GROW.thornLean));
              put([f.p, [f.p[0] + dir[0] * len, f.p[1] + dir[1] * len]], cw, 'thorn', r.s, null);
            }
          }
        });
      }
      if (tipEnd >= 0 && t < 0.5) {                  // a fine stroke's free tip runs on as a hair (a heavy one ends in its own needle)
        // (it starts back inside the stroke, where there is still ink for it to come out of)
        const s = tipEnd ? g.total : 0, back = Math.min(2 * w, 0.2 * g.total), T = tan(g, tipEnd ? g.total - d : d, d), dir = tipEnd ? T : [-T[0], -T[1]], len = w * GROW.needle * sty.amount, p = at(g, s), p0 = at(g, tipEnd ? g.total - back : back);
        put([p0, p, [p[0] + dir[0] * len * 0.5, p[1] + dir[1] * len * 0.5], [p[0] + dir[0] * len, p[1] + dir[1] * len]], Math.max(0.02, w * GROW.hairW), 'thread', tipEnd ? g.total - back / 2 : back / 2, null, { thread: 1, ownRun: back + 0.3 * w });
      }
    } else if (sty.style === 'scroll') {
      const R0 = w * mix(GROW.curlR, t), cw = w * mix(GROW.curlW, t), sweepDeg = sty.variant === 'spiral' ? GROW.spiralSweep : GROW.hookSweep, shrink = sty.variant === 'spiral' ? 0.25 : 0.55;
      [0, 1].forEach(e => {
        if (join[e]) return;
        const tip = at(g, e ? g.total : 0);
        let room = Infinity;
        for (let j = 0; j < G.length; j++) if (j !== pi && !G[j].grown && G[j].P.length > 1) room = Math.min(room, nearestOn(G[j], tip[0], tip[1]).d);
        if (room < 1.2 * w) return;
        const R = Math.min(R0, 0.45 * room), back = Math.min(GROW.curlBack * w, 0.25 * g.total), s = e ? g.total - back : back, f = frame(s);
        const T = e ? f.T : [-f.T[0], -f.T[1]], b = e ? f.b : -f.b, side = Math.abs(b) * w > 0.02 ? Math.sign(b) : (rnd() < 0.5 ? 1 : -1);
        put(curl(f.p, turnBy(T, side * rad(12)), side * rad(sweepDeg), R, R * shrink), cw, '', s, null);
      });
      const gap = 2 * spacing, bw = Math.max(1.5 * w, 0.04 * g.total);        // buds on the inside of bends
      for (let s = Math.max(GROW.curlBack * w + gap * 0.5, gap * 0.5); s < g.total - GROW.curlBack * w - 0.5 * w; s += gap) {
        const f = frame(s);
        if (Math.abs(bend(g, s, bw)) * w < 0.03) continue;
        const side = Math.sign(f.b), R = 0.5 * R0;
        for (const way of sty.variant === 'pair' ? [1, -1] : [1]) {
          const T = [f.T[0] * way, f.T[1] * way];
          put(curl(f.p, turnBy(T, side * way * rad(25)), side * way * rad(GROW.hookSweep), R, R * 0.55), cw * 0.85, '', s, null);
        }
      }
    } else if (sty.style === 'web') {
      const reach = w * mix(GROW.reach, t), v = sty.variant, step0 = spacing * (v === 'membrane' ? GROW.skinPack : v === 'lobes' ? 0.85 : 1);
      const cw = w * (v === 'lobes' ? GROW.lobeW : v === 'cells' ? GROW.cellW : GROW.skinW), bow = v === 'lobes' ? GROW.lobeBow : v === 'cells' ? 0 : GROW.skinBow;
      const hair = Math.max(0.02, w * GROW.hairW);
      // which neighbour lies off each side at s, and where on it
      const across = (s, side) => {
        const f = frame(s);
        let best = null;
        for (let j = 0; j < G.length; j++) {
          if (j === pi || G[j].grown || G[j].P.length < 2 || (k.over && k.over.has(j))) continue;
          if (webber[j] && j < pi) continue;      // that stroke bridges this gap itself
          const bx = G[j].box;
          if (f.p[0] < bx[0] - reach || f.p[0] > bx[2] + reach || f.p[1] < bx[1] - reach || f.p[1] > bx[3] + reach) continue;
          const h = nearestOn(G[j], f.p[0], f.p[1]);
          if (h.d > reach || h.d < 0.9 * (w + G[j].w)) continue;
          if (h.s < 0.02 * G[j].total || h.s > 0.98 * G[j].total) continue;      // only square across: never a long slant to the end of a stroke
          if (((h.p[0] - f.p[0]) * f.N[0] + (h.p[1] - f.p[1]) * f.N[1]) * side < 0.5 * h.d) continue;
          if (!best || h.d < best.d) best = { ...h, j, f };
        }
        return best;
      };
      for (const side of [1, -1]) {
        // runs of the stroke that have a neighbour on this side
        const probe = Math.max(0.5 * w, g.total / 120), runs = [];
        let cur = null;
        for (let s = w; s <= g.total - w + 1e-9; s += probe) {
          const h = across(s, side);
          if (h && cur && cur.j === h.j) cur.s1 = s;
          else { if (cur) runs.push(cur); cur = h ? { j: h.j, s0: s, s1: s } : null; }
        }
        if (cur) runs.push(cur);
        let count = 0;
        for (const r of runs) {
          const len = r.s1 - r.s0, n = Math.max(1, Math.round(len / step0));
          if (len < 0.5 * step0 && len < 2 * w) continue;
          for (let i = 0; i < n; i++) {
            const s = r.s0 + (i + 0.5) * len / n, h = across(s, side);
            if (!h || h.j !== r.j) continue;
            const a = h.f.p, b = h.p, L = h.d, free = new Set([r.j]);
            const c = [(a[0] + b[0]) / 2 - h.f.T[0] * bow * L, (a[1] + b[1]) / 2 - h.f.T[1] * bow * L], P = [];
            if (bow) for (let q = 0; q <= 8; q++) { const u = q / 8, m = 1 - u; P.push([m * m * a[0] + 2 * m * u * c[0] + u * u * b[0], m * m * a[1] + 2 * m * u * c[1] + u * u * b[1]]); }
            else P.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b);
            if (!put(P, cw, v === 'membrane' ? 'thread' : 'body', s, free, v === 'membrane' ? { thread: 1 } : null)) continue;
            count++;
            const dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
            if (v === 'cells') { const fl = GROW.finial * w + 0.5 * G[r.j].w; put([b, [b[0] + dir[0] * fl, b[1] + dir[1] * fl]], cw, 'thorn', null, free); }
            else if (count % 3 === 2) {              // a hair radiating on past the neighbour
              const nl = w * mix([5, 3], t) * (0.7 + 0.6 * rnd()), lean = turnBy(dir, (rnd() - 0.5) * rad(30));
              const far = [b[0] + lean[0] * nl, b[1] + lean[1] * nl];
              let open = true;                       // only out into open space: a hair that would run into ink is left out
              for (let j = 0; j < G.length && open; j++) if (j !== r.j && !G[j].grown) for (let m = 0; m + 1 < G[j].P.length; m++) if (hit(b, far, G[j].P[m], G[j].P[m + 1]) >= 0) { open = false; break; }
              if (open) put([b, [(b[0] + far[0]) / 2, (b[1] + far[1]) / 2], far], hair, 'thread', null, free, { thread: 1 });
            }
          }
        }
      }
    }
  });
  // Over a limit: every stroke keeps the same share of its pieces, evenly thinned, at least one each while there is
  // room for that; with less room than strokes, evenly chosen strokes keep one piece. Never more than the limit.
  // Two limits: pieces that are linked into the drawing (cap), and loose pieces and cut-outs (capLoose).
  const thin = (isIt, limit) => {
    const mine = per.map(a => a.filter(isIt)), total = mine.reduce((n, a) => n + a.length, 0), parents = mine.map((a, i) => a.length ? i : -1).filter(i => i >= 0);
    if (total <= limit) return;
    const keep = per.map(() => 0);
    if (limit >= parents.length) {
      let used = 0;
      for (const i of parents) { keep[i] = Math.max(1, Math.floor(mine[i].length * limit / total)); used += keep[i]; }
      while (used > limit) { let big = -1; for (const i of parents) if (keep[i] > 1 && (big < 0 || keep[i] > keep[big])) big = i; if (big < 0) break; keep[big]--; used--; }
    } else for (let k = 0; k < limit; k++) keep[parents[Math.floor(k * parents.length / limit)]] = 1;
    per.forEach((a, i) => {
      const stay = new Set();
      for (let k = 0; k < keep[i]; k++) stay.add(mine[i][Math.floor(k * mine[i].length / keep[i])]);
      const rest = a.filter(c => !isIt(c) || stay.has(c));
      a.length = 0; for (const c of rest) a.push(c);
    });
  };
  const loose = c => c.kind === 'carve' || !!c.loose;
  thin(c => !loose(c), cap);
  thin(loose, opts && opts.capLoose !== undefined ? Math.max(0, opts.capLoose) : 3 * cap);
  return per.flat();
}

// Hand-placed spikes. A short Spike stroke that starts or ends on a longer Spike stroke is that stroke's spike: it is
// drawn as one spike along the line the hand drew, and the longer stroke (the spine) knots there instead of throwing
// a long spike of its own. Returns, per stroke, what to hand to sigilShape as opts (or null):
//   { asSpike: true, flip: the joint is at its end, host: the spine's index }   or   { knots: [{ p, dir, len }] }
function sigilRoles(strokes0, links) {
  // Bramble and Spire strokes are judged here at the width they are drawn at (sigilVineW), as sigilShape draws them;
  // the Hand's key is still handed on as the brush that was set (sigilShape draws it the same way).
  const strokes = strokes0.map(st => { const o = parseSigilSty(st && st.sty); return o && sigilVineStyle(o.style) ? { ...st, w: sigilVineW(st.w) } : st; });
  const isSpike = strokes.map(st => { const o = parseSigilSty(st.sty); return sigilWhole(o) && o.amount > 0 && !st.pc && !st.grown && !st.fit && !st.thread; });
  const P = strokes.map((st, i) => { const f = (links[i] && links[i].pts) || st.pts, out = []; for (let k = 0; k + 1 < f.length; k += 2) out.push([f[k], f[k + 1]]); return out; });
  const len = P.map(p => { let t = 0; for (let k = 1; k < p.length; k++) t += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); return t; });
  const near = (q, p) => { let best = Infinity; for (let k = 0; k + 1 < p.length; k++) { const a = p[k], b = p[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? clamp(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2, 0, 1) : 0; best = Math.min(best, Math.hypot(q[0] - a[0] - u * dx, q[1] - a[1] - u * dy)); } return best; };
  const roles = strokes.map(() => null), order = strokes.map((_, i) => i).filter(i => isSpike[i] && P[i].length > 1).sort((a, b) => len[a] - len[b]);
  for (const i of order) {
    if (roles[i] && roles[i].knots) continue;        // it carries spikes itself: it is a spine
    let found = null;
    for (const e of [0, 1]) {
      if (found || !(links[i] && links[i].join && links[i].join[e])) continue;
      const q = e ? P[i][P[i].length - 1] : P[i][0];
      for (const j of order) {
        if (j === i || (roles[j] && roles[j].asSpike) || len[i] > 0.6 * len[j]) continue;
        const d = near(q, P[j]);
        if (d < 0.6 * strokes[j].w && (!found || d < found.d)) found = { d, j, e, q };
      }
    }
    if (!found) continue;
    const p = P[i], e = found.e, far = Math.max(0.5 * strokes[i].w, 0.15 * len[i]);
    let k = e ? p.length - 2 : 1, run = 0;
    while (k > 0 && k < p.length - 1 && run < far) { run += Math.hypot(p[k][0] - p[e ? k + 1 : k - 1][0], p[k][1] - p[e ? k + 1 : k - 1][1]); k += e ? -1 : 1; }
    const dx = p[k][0] - found.q[0], dy = p[k][1] - found.q[1], l = Math.hypot(dx, dy) || 1;
    roles[i] = { asSpike: true, flip: !!e, host: found.j };
    (roles[found.j] = roles[found.j] || { knots: [] }).knots.push({ p: found.q.slice(), dir: [dx / l, dy / l], len: len[i] });
  }
  // Bramble: two strokes running side by side are webbed together. Each pair once: the earlier stroke carries the
  // bridges { a: where on it, b: where on the other, wb: the other's width }.
  const isBramble = strokes.map((st, i) => { const o = parseSigilSty(st.sty); return isSpike[i] && o.style === 'bramble' && !(roles[i] && roles[i].asSpike); });      // (Spire's columns are not webbed: in its reference they stand free)
  // a stroke is never webbed to one it grows out of or runs into: a branch and its stem are joined already, and a web
  // in the crook between them is only clutter
  const joined = new Set();
  strokes.forEach((st, i) => { if (!isSpike[i] || P[i].length < 2) return; for (const e of [0, 1]) { if (!(links[i] && links[i].join && links[i].join[e])) continue; const q = e ? P[i][P[i].length - 1] : P[i][0]; strokes.forEach((o, j) => { if (j !== i && isSpike[j] && P[j].length > 1 && near(q, P[j]) < 0.6 * o.w) { joined.add(i + ':' + j); joined.add(j + ':' + i); } }); } });
  const footOn = (q, p) => { let best = null; for (let k = 0; k + 1 < p.length; k++) { const a = p[k], b = p[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? clamp(((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2, 0, 1) : 0, x = a[0] + u * dx, y = a[1] + u * dy, d = Math.hypot(q[0] - x, q[1] - y); if (!best || d < best.d) best = { d, p: [x, y], end: (k === 0 && u < 0.02) || (k === p.length - 2 && u > 0.98) }; } return best; };
  for (let i = 0; i < strokes.length; i++) {
    if (!isBramble[i] || P[i].length < 2 || len[i] < 3 * strokes[i].w) continue;
    // (measured on the sword: cell centres are 7 to 9 body-widths apart and a cell is up to 11 across the band, where
    // "body" is its thickest ink, the blade. The web's own lines are about 0.55 of that, and a web is drawn with the
    // rims' size, so in rim-widths: centres 13 to 16 apart, up to 20 across.)
    const wi = strokes[i].w, step = 10 * wi, list = [];      // (by the close-up, a cell is 9 to 10 of its own line-widths along the rim)
    let run = 0, next = 1.4 * wi + 0.3 * step;
    for (let k = 1; k < P[i].length && list.length < 60; k++) {
      const a = P[i][k - 1], b = P[i][k], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (seg > 0 && next <= run + seg && next < len[i] - 1.4 * wi) {
        const u = (next - run) / seg, p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], tx = (b[0] - a[0]) / seg, ty = (b[1] - a[1]) / seg;
        let best = null;
        for (let j = i + 1; j < strokes.length; j++) {
          if (!isBramble[j] || P[j].length < 2 || joined.has(i + ':' + j)) continue;
          const f = footOn(p, P[j]), wj = strokes[j].w;
          if (!f || f.end || f.d < 1.6 * (wi + wj) || f.d > 20 * Math.max(wi, wj)) continue;
          if (Math.abs(((f.p[0] - p[0]) * tx + (f.p[1] - p[1]) * ty) / f.d) > 0.55) continue;      // only square across
          if (!best || f.d < best.d) best = { d: f.d, a: p, b: f.p, wb: wj, j };
        }
        if (best) list.push({ a: best.a, b: best.b, wb: best.wb, j: best.j, sa: next });
        { const v = Math.sin((list.length + 1) * 12.9898 + i * 78.233 + (strokes[i].seed || 1)) * 43758.5453; next += step * (0.86 + 0.28 * (v - Math.floor(v))); }      // no two cells quite alike
      }
      run += seg;
    }
    // inside each cell (between one strand and the next to the same stroke): places on this rim and, square across,
    // on the other, where the cell's cusps will stand. Taken on the real curves.
    const along = (p, s) => { let run = 0; for (let k = 1; k < p.length; k++) { const l = Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); if (run + l >= s) { const u = l ? (s - run) / l : 0; return [p[k - 1][0] + (p[k][0] - p[k - 1][0]) * u, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * u]; } run += l; } return p[p.length - 1]; };
    for (let k = 0; k + 1 < list.length; k++) {
      const A = list[k], Bn = list[k + 1];
      if (A.j !== Bn.j || A.sa === undefined || Bn.sa === undefined) continue;
      A.cell = [0.3, 0.5, 0.7].map(u => { const a = along(P[i], A.sa + (Bn.sa - A.sa) * u), f = footOn(a, P[A.j]); return f ? { a, b: f.p } : null; }).filter(Boolean);
    }
    // A web needs a real run side by side: three strands at least. Two strokes that merely pass near each other, or
    // start close together, are left alone (a lone strand or two across a chance gap is clutter, not a web).
    if (list.length < 3 || Math.hypot(list[list.length - 1].a[0] - list[0].a[0], list[list.length - 1].a[1] - list[0].a[1]) < 2.2 * step) list.length = 0;      // (three strands, spread over more than two cells' length)
    if (list.length) {
      // both strokes keep quiet along the web: no chance bursts there (the strands' own needles and cusps take over)
      (roles[i] = roles[i] || {}).bridges = list;
      roles[i].scallop = list.map(b => ({ p: b.a, toward: b.b }));      // where the strands stand: between them a rim bows away from the cell
      (roles[i].quiet = roles[i].quiet || []).push([list[0].a, list[list.length - 1].a]);
      for (const j of new Set(list.map(b => b.j))) { const mine = list.filter(b => b.j === j); roles[j] = roles[j] || {}; (roles[j].quiet = roles[j].quiet || []).push([mine[0].b, mine[mine.length - 1].b]); roles[j].scallop = (roles[j].scallop || []).concat(mine.map(b => ({ p: b.b, toward: b.a }))); }
    }
  }
  // The Hand: one key size for the whole drawing, set by its first Bramble stroke (in drawing order) and handed to
  // every whole-drawn stroke, so texture, softness, ornament scale and hairlines agree whatever each stroke's thickness.
  const firstI = strokes.findIndex((st, i) => isSpike[i]);
  if (firstI >= 0) strokes.forEach((st, i) => { if (isSpike[i]) (roles[i] = roles[i] || {}).hand = { key: strokes0[firstI].w }; });
  // Tempers: each Bramble stroke's temper comes from its seed (sigilTemper), but two strokes drawn close together must
  // not come out alike. Taken in drawing order, a stroke whose temper is close to that of an earlier stroke nearby is
  // moved on to another, so neighbours differ in how much they curl and how tightly.
  if (firstI >= 0) {
    const done = [], reach = 20 * Math.max(strokes[firstI].w, 0.25);      // (about as far as two strokes' hooks reach toward each other)
    const segDist = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, u = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0; return Math.hypot(x - ax - u * dx, y - ay - u * dy); };
    const close = (P, Q) => { for (let a = 0; a + 1 < P.length; a += 2) for (let b = 0; b + 3 < Q.length; b += 2) if (segDist(P[a], P[a + 1], Q[b], Q[b + 1], Q[b + 2], Q[b + 3]) < reach) return true; return false; };
    strokes.forEach((st, i) => {
      if (!isSpike[i] || !sigilVineStyle(parseSigilSty(st.sty).style)) return;
      let tm = sigilTemper(st.seed);
      for (let n = 0; n < 5 && done.some(d => Math.abs(d.tm.curl - tm.curl) < 0.2 && Math.abs(d.tm.tight - tm.tight) < 0.25 && close(st.pts, d.pts)); n++) tm = { curl: 0.2 + (tm.curl - 0.2 + 0.31) % 0.8, tight: (tm.tight + 0.37) % 1 };
      done.push({ pts: st.pts, tm }); (roles[i] = roles[i] || {}).temper = tm;
    });
  }
  // Crests (Bramble only): where two Bramble strokes cross squarely, each well inside the other, the crossing grows a
  // mirrored ornament (vine reference, the cross in the middle). The longer stroke is the upright and draws it
  // (opts.crests: where, and which way the bar runs); the shorter is the bar and keeps quiet there (opts.hush).
  {
    const isB = strokes.map((st, i) => isSpike[i] && !(roles[i] && roles[i].asSpike) && parseSigilSty(st.sty).style === 'bramble' && st.pts.length >= 4);
    const lens = strokes.map((st, i) => { if (!isB[i]) return 0; let l = 0; for (let a = 2; a + 1 < st.pts.length; a += 2) l += Math.hypot(st.pts[a] - st.pts[a - 2], st.pts[a + 1] - st.pts[a - 1]); return l; });
    const crossing = (P, Q) => {                   // the first place the two lines cross: the point, how far along each (0..1 by length), their directions there
      let la = 0;
      for (let a = 0; a + 3 < P.length; a += 2) {
        const ax = P[a], ay = P[a + 1], dx = P[a + 2] - ax, dy = P[a + 3] - ay, sa = Math.hypot(dx, dy); let lb = 0;
        for (let b = 0; b + 3 < Q.length; b += 2) {
          const bx = Q[b], by = Q[b + 1], ex = Q[b + 2] - bx, ey = Q[b + 3] - by, sb = Math.hypot(ex, ey), den = dx * ey - dy * ex;
          if (Math.abs(den) > 1e-12) { const u = ((bx - ax) * ey - (by - ay) * ex) / den, v = ((bx - ax) * dy - (by - ay) * dx) / den; if (u >= 0 && u < 1 && v >= 0 && v < 1) return { p: [ax + dx * u, ay + dy * u], la: la + sa * u, lb: lb + sb * v, da: [dx / sa, dy / sa], db: [ex / sb, ey / sb] }; }
          lb += sb;
        }
        la += sa;
      }
      return null;
    };
    for (let i = 0; i < strokes.length; i++) for (let j = i + 1; j < strokes.length; j++) {
      if (!isB[i] || !isB[j]) continue;
      const x = crossing(strokes[i].pts, strokes[j].pts); if (!x) continue;
      const fa = x.la / lens[i], fb = x.lb / lens[j], cosA = Math.abs(x.da[0] * x.db[0] + x.da[1] * x.db[1]);
      if (fa < 0.12 || fa > 0.88 || fb < 0.12 || fb > 0.88 || cosA > 0.5) continue;      // (each well inside the other, and within 30 degrees of square)
      const up = lens[i] >= lens[j] ? i : j, bar = up === i ? j : i;
      ((roles[up] = roles[up] || {}).crests = roles[up].crests || []).push({ p: x.p, bar: up === i ? x.db : x.da });
      ((roles[bar] = roles[bar] || {}).hush = roles[bar].hush || []).push(x.p);
    }
  }
  return roles;
}

// Width along a spike as a share of its foot, root to tip in 17 stations. Measured on the references with
// _test/sigil-measure.js (about 135 spikes traced on the crescent and the sword; the two pictures agree closely):
//   needle - a foot as wide as the body, under half of it within the first eighth, then a steady line to the point
//   horn   - the same flared foot, a fuller band through the middle, the same run-out; it turns 45 to 70 degrees evenly
//   curl   - (by eye, from close-ups of the vine: its lines are broken outlines and could not be traced) a claw. It
//            leaves the stem as a stalk about a third of its fullest width, is fattest past the middle of its arc
//            (a little wider there than the stem) and comes quickly to a point
const SIGIL_MEASURED = {
  needle: [1, 0.66, 0.47, 0.40, 0.37, 0.35, 0.32, 0.29, 0.26, 0.24, 0.22, 0.19, 0.18, 0.16, 0.13, 0.09, 0.03],
  horn: [1, 0.64, 0.48, 0.47, 0.46, 0.40, 0.38, 0.36, 0.35, 0.34, 0.30, 0.26, 0.23, 0.18, 0.14, 0.09, 0.03],
  leaf: [0.14, 0.42, 0.68, 0.86, 0.96, 1, 0.98, 0.93, 0.86, 0.77, 0.66, 0.54, 0.42, 0.3, 0.19, 0.09, 0.02],      // a leaf: pointed at both ends, fullest a third of the way along
  blade: [0.42, 0.68, 0.86, 0.96, 1, 1, 0.97, 0.92, 0.86, 0.79, 0.71, 0.62, 0.52, 0.41, 0.29, 0.16, 0.02],      // a blade: full within a quarter of its length, then thinning all the way to a hairline
  arc: [0.4, 0.56, 0.72, 0.86, 0.95, 1, 1, 0.96, 0.9, 0.82, 0.72, 0.61, 0.5, 0.38, 0.26, 0.14, 0.02],      // a sharp crescent: full a third of the way along, then a long even run to a needle point
  curl: [0.34, 0.36, 0.4, 0.45, 0.52, 0.6, 0.7, 0.8, 0.88, 0.95, 1, 1, 0.97, 0.9, 0.78, 0.55, 0.12],      // a claw: a narrow stalk, fattest two thirds of the way round, full through the curl, then quickly to a point
};
// A spike's width from one of the spikes traced on the references (sigil-seeds.js), root (u = 0) to tip (u = 1).
// Two decks (sigil-seeds.js): 'blade' - the original Cyber sigil's own (Blade / Precise), traced on its reference;
// 'vine' - shared by Bramble and Spire (and the old Thorn / Spike style), traced on theirs and on the crescent and sword.
const SIGSEEDS = () => {
  const S = DATA.SIGIL_SEEDS || {}, E = { needles: [], horns: [] };
  return { blade: S.blade || E, vine: S.vine || E, refs: S.refs || {} };
};
const seedTaper = (tb, u) => { const x = clamp(u, 0, 1) * (tb.length - 1), i = Math.min(tb.length - 2, Math.floor(x)); return tb[i] + (tb[i + 1] - tb[i]) * (x - i); };
const sigilScallop = (len, w) => Math.min(1.8 * w, 0.14 * len);      // how far a web's rim bows out round a cell of this length
const sigilTaper = (kind, u) => { const tb = SIGIL_MEASURED[kind], x = clamp(u, 0, 1) * (tb.length - 1), i = Math.min(tb.length - 2, Math.floor(x)); return tb[i] + (tb[i + 1] - tb[i]) * (x - i); };

// A Bramble stroke's character, 0 (a thorned spine) to 1 (a scroll vine), comes from its seed: about one stroke in six
// is all spine, one in six all vine, the rest somewhere between (they throw some of each). It does NOT come from the
// stroke's thickness, so the thorned version turns up on fine strokes and the vine on heavy ones.
function sigilCharacter(seed) { const v = Math.sin(((seed | 0) || 1) * 91.3458 + 17.17) * 43758.5453, u = v - Math.floor(v); return clamp((u - 0.17) / 0.66, 0, 1); }

// A Bramble stroke's temper, from its seed. Every stroke is a vine, but no two need be alike:
//   curl  - the share of its branches that are curled hooks (0.2 to 1); the rest are sharp arcs, long open crescents
//           that run out to a needle point. About one stroke in eight is all curls, one in eight mostly arcs.
//   tight - how far round its curled hooks wind (0: open, about half a turn; 1: wound right round, three quarters and more)
// The structures a vine is built from, read off close-ups of the vine reference. One stands at each place along a
// stroke; the same one never stands at the next place or the one after. wt: how common; sharp: one of the pointed
// kind (the temper's 'curl' sets the share of curled against sharp); big: only where the place is a large one.
const SIGIL_MOTIFS = [
  { id: 'hook', wt: 3 },                  // a single claw-shaped hook
  { id: 'nested', wt: 1.5, big: true },   // a hook with a smaller one inside it
  { id: 'forked', wt: 1.2, big: true },   // a hook with a small one forking off its back, curling the other way
  { id: 'fan', wt: 1.3, big: true },      // three hooks from one place, each smaller and standing further off the stem
  { id: 'pair', wt: 1.1 },                // two hooks from one place, curling apart up and down the stem
  { id: 'ess', wt: 1.2 },                 // an S: it leaves steeply, straightens, then curls
  { id: 'tuft', wt: 1 },                  // a short stalk with a small curl either side of its tip
  { id: 'arc', wt: 3, sharp: true },      // a long open crescent to a needle point
  { id: 'spurred', wt: 1.5, sharp: true },   // the same with a small spur on its back
  { id: 'whip', wt: 1.2, sharp: true, big: true },   // a very long, fine arc
  { id: 'comb', wt: 1 },                  // a hook with two or three short teeth beside its foot
  { id: 'drop', wt: 1.2 },                // a hook whose curled tip is a solid drop of ink
  { id: 'bud', wt: 0.9 },                 // a slender closed leaf lying along the stem
  { id: 'finial', wt: 1, sharp: true },   // a straight spear with a pair of barbs swept back from its point
  { id: 'blade', wt: 3.2, sharp: true, big: true },  // the long tapered blade arc: the biggest branch there is, often with a shorter one inside it
  // from the close-up pass (the vine cut into small samples, _test/sigil-refs/samples):
  { id: 'spiral', wt: 1.3 },              // a curl wound right round, past a full turn, a hairline running under its outside
  { id: 'echo', wt: 1.3 },                // a hook with a fine hairline following the back of its curve
  { id: 'crook', wt: 1.1, big: true },    // a tall stalk, nearly straight, curling over only at the top
  { id: 'pendant', wt: 0.8, big: true },  // the cross ornament's spear: a straight point with mirrored curls turning out from it, twice
  { id: 'bracket', wt: 1 },               // a short, fat C of solid ink, a bead under it
  { id: 'fleur', wt: 0.9 },               // a short stalk ending in two curls turned out, a bead between them and a point beyond
  { id: 'beaded', wt: 1 },                // a hook with a bead of ink sitting in its curl
];
// Spire's structures, read off close-ups of the second reference (_test/sigil-refs/samples/spire-close*.png). Same rules
// as SIGIL_MOTIFS: one at each place, never the same at the next place or the one after.
const SPIRE_MOTIFS = [
  { id: 'spire', wt: 2 },                 // a straight needle off the stem with a comb of hooked barbs down one side
  { id: 'sparkle', wt: 2.2 },             // a four-pointed star standing free beside the stroke, one arm long, hairline points
  { id: 'chain', wt: 1.1 },               // a dotted line of small oval beads running alongside the stem
  { id: 'eye', wt: 0.6, big: true },      // a dark ringed oval on a short stalk, a horn curling up either side of it
  { id: 'crescent', wt: 1.3 },            // two crescent claws, mirrored, cupping the stem like a moon's horns
  { id: 'knot', wt: 1.2 },                // the stem swells into a slotted lozenge, a spike off its side ending in a dot
  { id: 'drip', wt: 1.2 },                // a broken hairline hanging straight down from the stem, a dot or two at its end
  { id: 'swag', wt: 0.8, big: true },     // a dashed chain sagging between two places on the stem, strung with little stars
  { id: 'harpoon', wt: 1.2 },             // a long, thin crescent blade with short ticks across it
  { id: 'arch', wt: 1 },                  // a round arch that leaves the stem and comes back down beside it, a bead hung inside
  // from the vine area of the same reference (close-ups _test/sigil-refs/samples/spire-blades.png): blades and arcs
  { id: 'steeple', wt: 0.9, big: true },  // a knotted needle, ram's-horn curls turned out from it, an A-frame of legs at its foot
  { id: 'nest', wt: 1.2 },                // two or three blades side by side, curving together, each flicking at its tip
  { id: 'eyelet', wt: 1 },                // a blade with a long closed loop lying in its curve near the root
  { id: 'crossarc', wt: 1 },              // two blades from one place, swinging opposite ways, crossing
  { id: 'thornarc', wt: 1.2 },            // a blade curling in at its tip, a thorn or two on its back
  // hung by gravity: whatever the stem's angle, these hang down the page
  { id: 'pendcurl', wt: 1 },              // a short stalk hanging under the stem, a curl turned out either side of its end
  { id: 'tassel', wt: 1 },                // a thread hanging straight down: a bead, a dot, a small star at the end
  { id: 'garland', wt: 0.9, big: true },  // a string of beads hanging between two places on the stem, in a true hanging-chain curve
  // blade and arc forms found going over the whole reference in tiles (_test/sigil-refs/samples/spire-tiles*.png)
  { id: 'yoke', wt: 0.9 },                // a short bar across the stem, both ends sweeping up into horns (above the eye)
  { id: 'lancet', wt: 1 },                // a long pointed teardrop loop leaving the stem and closing on itself
  { id: 'flick', wt: 1.1 },               // a blade kinked sharply at its root, then running out long and nearly straight to a hairline
  { id: 'pickets', wt: 0.8, big: true },  // two or three needles standing side by side at different heights, a knot at each foot
  { id: 'canopy', wt: 0.9, big: true },   // a big arc rising off the stem and arching over to hook down, a smaller hook nested under it
  { id: 'cradle', wt: 0.9 },              // a heavy crescent bowl hanging under the stem, opening up, a thinner crescent inside it
  { id: 'sickle', wt: 1 },                // a long heavy blade bending evenly into a wide open J
];
function sigilTemper(seed) {
  const h = k => { const v = Math.sin(((seed | 0) || 1) * k + 3.7) * 43758.5453; return v - Math.floor(v); };
  return { curl: clamp(0.2 + 0.8 * (h(57.913) - 0.12) / 0.76, 0.2, 1), tight: clamp((h(23.417) - 0.1) / 0.8, 0, 1) };
}

// ----- Thorn / Spike, drawn from scratch -----
// The whole outline of a Spike stroke, made directly from the line the hand drew. Nothing of the plain blade is under it,
// and nothing here goes through the brush's nodes: every part is its own closed outline.
//   body   - the spine: one outline, pointed where the stroke ends free, swelling at each knot, its edge notched and rough
//   hole   - the spine is a ladder: round-cornered holes down its middle leave two thin rails and the rungs between
//   spike  - needle (a scooped foot, then a sturdy wedge), horn (fat, strongly curved), barb (a small tooth), prong
//            (slender, in parallel pairs). They stand on the rails, in bursts at the knots, small ones between.
//   fleck / tail / bean - grain: specks of ink, the far part of a needle that broke, the white in a horn's base
// Ink outlines run clockwise on screen (like every outline the app makes) and holes the other way, so a plain non-zero
// fill shows them. Returns { contours, parts, notches } or null when the stroke is not a Spike stroke (or too short).
// opts.grain (0..1) overrides GROW.grain.
function sigilShape(st, link, opts) {
  const sty = parseSigilSty(st && st.sty);
  if (!sigilWhole(sty) || !(sty.amount > 0)) return null;
  if (st.pc || st.fit || st.thread || st.grown || (st.kind && st.kind !== 'body' && st.kind !== 'spindle')) return null;
  const vineW = sigilVineStyle(sty.style), w = vineW ? sigilVineW(st.w) : st.w, flat = (link && link.pts) || st.pts, raw = [];
  for (let i = 0; i + 1 < flat.length; i += 2) { const l = raw[raw.length - 1]; if (!l || Math.hypot(flat[i] - l[0], flat[i + 1] - l[1]) > 1e-6) raw.push([flat[i], flat[i + 1]]); }
  if (!(w > 0) || raw.length < 2) return null;
  const lenOf = P => { let t = 0; for (let i = 1; i < P.length; i++) t += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return t; };
  if (lenOf(raw) < (opts && opts.asSpike ? 0.8 : 3) * w) return null;      // (a spike placed by hand may be short)
  const grain = opts && opts.grain !== undefined ? opts.grain : GROW.grain, amount = Math.max(sty.amount, 0.05);
  const mix = (a, b, u) => a + (b - a) * u, rad = d => d * Math.PI / 180, t = clamp((w - GROW.thinW) / (GROW.thickW - GROW.thinW), 0, 1);
  // Bramble: ink follows thickness. vine = 1 for a fine stroke (a vine of scroll curls), 0 for a heavy one (a thorned spine)
  // Bramble: vine = this stroke's character, from its seed (see sigilCharacter): 1 a vine of scroll hooks, 0 a thorned spine
  // (2026-11-19: Bramble is a vine, always. It had a thorned-spine version too, by size and then by seed; the user took it out.)
  const spire = sty.style === 'spire', bramble = sty.style === 'bramble' || spire, vine = bramble ? 1 : 0;      // (Spire stands on Bramble's vine)
  const temper = bramble ? (opts && opts.temper) || sigilTemper(st.seed) : null;
  const fineWeb = bramble ? clamp((0.62 - w) / 0.3, 0, 1) : 0;      // a web's strands are a little lighter between fine strokes than between heavy ones
  // The Hand (see sigilRoles): K is the drawing's key size; alone, a stroke is its own key. Texture, softness and
  // hairlines are sized by K outright. Ornaments (spikes, hooks, their arcs, the gaps between knots) are sized by U,
  // between the stroke's own size and the key, so those on a thin stroke sit with those on a thick neighbour.
  const K = opts && opts.hand && opts.hand.key > 0 ? (vineW ? sigilVineW(opts.hand.key) : opts.hand.key) : w;
  let U = Math.pow(w, 0.4) * Math.pow(K, 0.6);      // (the key drawn as its stroke is: see sigilVineW)
  // Bramble is drawn in outline, thick strokes and thin alike: nothing is filled. A stroke's shapes are joined with the
  // rest of the glyph's outlined ink and only their edge is drawn, lightly, so the line thins and breaks (rimContours,
  // 'sketch'). The pen is a fifth of a fine stroke's size and never more than 0.085: a heavy stroke is a big hollow
  // shape, not a fat line, and thick and thin strokes in one drawing are drawn with much the same pen.
  // (a heavier pen draws a calmer line: the texture's lumps and bites are sized by the pen, so at three times the pen's
  //  weight they read as blots against a letter that stays the same size - user, "weird ink blots in bramble")
  // (Spire: a finer, steadier pen than Bramble's - the reference's lower half is drawn in clean thin double lines)
  const penLw = clamp(0.24 * w, 0.03, 0.09) * (spire ? 0.72 : 1), calm = clamp(Math.sqrt(0.03 / penLw), 0.6, 1) * (spire ? 0.65 : 1);
  const pen = bramble ? { over: false, lw: penLw, wob: 0.35 * calm, grain: Math.max(0.04, Math.min(1.2 * K, 5 * penLw)), side: 'inside', win: 0, split: 'whole', close: 0, w, melt: 0, lumps: 0, holes: 0, holeSize: 0.7, thread: 0, seeds: 0, look: 'outline', dust: 1.5,      // (grain held to 5 pen widths: it grew with the brush while the pen line did not, so at heavy widths the dashes and swellings came out as long blots with long gaps - user, "weird ink blots in bramble")
    sketch: clamp((opts && opts.grain !== undefined ? opts.grain : GROW.grain) / 0.6 * 0.6, 0, 1) * calm } : null;
  let seedN = ((st.seed || 1) * 2654435761) >>> 0;
  // needles and horns are the references' own traced spikes (sigil-seeds.js), dealt from the deck one per spike,
  // each the traced spike whose length best suits the room it gets
  const dealAt = Number.isFinite(st.dk) ? st.dk : (st.seed || 1);
  let spikeN = 0;
  const ownSpike = (type, len) => {
    const D = SIGSEEDS().vine, lib = type === 'needle' ? D.needles : type === 'horn' ? D.horns : null;
    if (!lib || !lib.length) return null;
    const want = Math.max(0.3, len / Math.max(w, 1e-6));       // this spike's length, in stroke widths
    return lib[dealSeed(lib, 'vine.' + type + 's', spikeN++, i => Math.max(0, Math.abs(Math.log(lib[i].len / want)) - Math.log(2.5)), dealAt)].w;
  };
  const rnd = () => { seedN = (seedN + 0x6D2B79F5) >>> 0; let x = seedN; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  // smooth, uneven noise along a line: -1..1
  const hash = i => { const v = Math.sin(i * 127.1 + (st.seed || 1) * 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  const noise = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) + (hash(i + 1) - hash(i)) * u; };
  // evenly spaced points along a polyline
  const even = (P, step) => {
    const out = [P[0]]; let carry = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let d = step - carry;
      while (d <= l) { out.push([a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]); d += step; }
      carry = l - (d - step);
    }
    const e = P[P.length - 1], q = out[out.length - 1];
    if (Math.hypot(e[0] - q[0], e[1] - q[1]) > step * 0.25) out.push(e); else out[out.length - 1] = e;
    return out;
  };
  // the hand's line, steadied: coarse points, ironed, then drawn fine again
  let C = even(raw, Math.max(0.3 * w, 0.06));
  for (let k = 0; k < 5; k++) C = C.map((p, i) => (i && i < C.length - 1) ? [(C[i - 1][0] + 2 * p[0] + C[i + 1][0]) / 4, (C[i - 1][1] + 2 * p[1] + C[i + 1][1]) / 4] : p);
  { const F = [];
    for (let i = 0; i + 1 < C.length; i++) {
      const p0 = C[Math.max(i - 1, 0)], p1 = C[i], p2 = C[i + 1], p3 = C[Math.min(i + 2, C.length - 1)];
      for (let k = 0; k < 6; k++) { const u = k / 6, u2 = u * u, u3 = u2 * u; F.push([0, 1].map(a => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * u + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * u3))); }
    }
    F.push(C[C.length - 1]); C = F; }
  const total = lenOf(C), ds = Math.max(clamp(0.03 * w, 0.012, 0.05), total / 2400);
  // (stress test: a short stroke drawn with a big brush threw blades three times its own length.) Bramble and Spire
  // size their ornaments by the stroke's length too: the unit is never more than a twelfth of it, nor less than a
  // third of the stroke's drawn width. A stroke at brush 0.3 is only touched when it is under 3.6 long.
  // (user, 2026-11-20: "certain brush thickness threshold makes the strokes extremely huge". Measured: past brush 0.3
  //  a typical ornament reached out 44% of its stem's length, the biggest 60% - the vine reference's hooks reach 10 to
  //  15%. Ornaments are sized in stem widths, so as the stem thickens against the letter they outgrew it. Now the unit
  //  is held to a 125th of the stroke: a fine stroke, where the reference is matched, is untouched; a heavier one keeps
  //  its bolder line, and its ornaments stay at letter scale.)
  //  It scales the unit rather than clipping it, so a fine stroke sized up by a heavy neighbour (the Hand) keeps its lift.)
  if (bramble) U = Math.min(U, Math.max(0.3 * w, total / 12));
  const U0 = U;      // (before the letter-scale hold: the quiet round a crossing is the crest's room, not this stroke's ornaments)
  if (bramble) { const hold = v => v * Math.min(1, Math.max(0.5 * v, total / 125) / v); U = Math.min(U * hold(w) / w, hold(K)); }      // (lifted toward the key stroke, never past what the key stroke itself is held to)
  C = even(C, ds);
  const n = C.length, S = C.map((_, i) => i * ds);
  S[n - 1] = total;
  // A web's rim: between two strands the line swings out, away from the cell, and is drawn back in where a strand stands.
  if (opts && opts.scallop && opts.scallop.length > 1) {
    const C0 = C.map(p => p.slice());
    const F = opts.scallop.map(f => { let bi = 0, bd = Infinity; for (let i = 0; i < n; i += 2) { const d = Math.hypot(C0[i][0] - f.p[0], C0[i][1] - f.p[1]); if (d < bd) { bd = d; bi = i; } } return { i: bi, toward: f.toward }; }).sort((a, b) => a.i - b.i);
    for (let k = 0; k + 1 < F.length; k++) {
      const i0 = F[k].i, i1 = F[k + 1].i;
      if (i1 - i0 < 8) continue;
      const amp = sigilScallop((i1 - i0) * ds, w), tw = [(F[k].toward[0] + F[k + 1].toward[0]) / 2, (F[k].toward[1] + F[k + 1].toward[1]) / 2];
      for (let i = i0 + 1; i < i1; i++) {
        const a = C0[Math.max(i - 3, 0)], b = C0[Math.min(i + 3, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, N = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
        const away = (tw[0] - C0[i][0]) * N[0] + (tw[1] - C0[i][1]) * N[1] >= 0 ? -1 : 1, v = amp * Math.pow(Math.sin(Math.PI * (i - i0) / (i1 - i0)), 0.8);
        C[i] = [C0[i][0] + N[0] * away * v, C0[i][1] + N[1] * away * v];
      }
    }
  }
  const T = C.map((_, i) => { const a = C[Math.max(i - 3, 0)], b = C[Math.min(i + 3, n - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  const idx = s => clamp(Math.round(s / ds), 0, n - 1);
  const bendAt = s => { const span = Math.max(1.5 * w, 0.04 * total), a = T[idx(s - span)], b = T[idx(s + span)]; return Math.asin(clamp(a[0] * b[1] - a[1] * b[0], -1, 1)); };
  // how far the hand turned over the last fifth of the stroke toward an end, signed the way it was turning going out
  const endTurn = s => { const a = s > total / 2 ? T[idx(0.78 * total)] : T[idx(0.22 * total)], b = s > total / 2 ? T[n - 1] : T[0]; return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); };
  const turnBy = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
  const join = (link && link.join) || [false, false];
  // how full the spine is at s: it comes to a point at a free end
  const tl = Math.min(3.5 * U, 0.33 * total);
  const env = s => Math.pow(clamp(Math.min(join[0] ? 1e9 : s, join[1] ? 1e9 : total - s) / tl, 0, 1), 0.75);
  // Thickness blending: where this stroke joins one of another thickness its end takes that thickness on - a thin
  // stroke swells into a thick one with a scooped foot (as a spike does), a thick one narrows into a thin one - and
  // eases back to itself over about a width and a half of the fatter of the two.
  const hostW = ((link && link.host) || [0, 0]).map(v => vineW ? sigilVineW(v) : v);      // (a host is taken as drawn the same way)
  const meet = s => { let f = 1; if (!(opts && opts.asSpike)) for (const e of [0, 1]) { if (!join[e] || !(hostW[e] > 0)) continue; const r = clamp(hostW[e] / w, 0.42, 2.4); if (Math.abs(r - 1) < 0.12) continue; f *= 1 + (r - 1) * Math.pow(1 - clamp((e ? total - s : s) / (1.6 * Math.max(hostW[e], w)), 0, 1), 2.4); } return f; };
  // knots: where the bursts of spikes stand, and the spine swells
  const gap = Math.max(U * mix(4.2, 3.0, t) * 0.6 / amount * (1 + 0.7 * vine) * (spire ? 1.25 : 1), bramble ? total / 120 : 0), knots = [];      // (stress test: at most about 120 places on one stroke, or a long hairline stroke took half a second)      // (a vine's hooks stand well apart)
  for (let s = Math.max(1.5 * w, 0.35 * gap); s < total - 1.3 * w; s += gap * (0.8 + 0.4 * rnd())) knots.push({ s, size: [1, 1, 0.8, 0.8, 0.62][Math.floor(rnd() * 5)] });
  [0, 1].forEach(e => { if (join[e]) return; const se = e ? total - 0.95 * w : 0.95 * w; for (let i = knots.length - 1; i >= 0; i--) if (Math.abs(knots[i].s - se) < 1.2 * w) knots.splice(i, 1); knots.push({ s: se, size: 1, end: true }); });
  // (Spire: an end drawn curving arcs on into a hook - see 'arcend' - so the last stretch before it is kept clear, or
  //  the structures there crowded into the hook)
  if (spire) [0, 1].forEach(e => { if (join[e]) return; const se = e ? total - 0.95 * w : 0.95 * w; if (Math.abs(endTurn(se)) <= rad(12)) return; for (let i = knots.length - 1; i >= 0; i--) if (!knots[i].end && !knots[i].hand && Math.abs(knots[i].s - se) < 0.28 * total) knots.splice(i, 1); });
  // spikes placed by hand: the spine knots exactly there, and makes no chance knot close by
  const given = ((opts && opts.knots) || []).map(kn => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = Math.hypot(C[i][0] - kn.p[0], C[i][1] - kn.p[1]); if (d < bd) { bd = d; bi = i; } }
    return { s: S[bi], size: 1, hand: { dir: kn.dir, len: kn.len, side: T[bi][0] * kn.dir[1] - T[bi][1] * kn.dir[0] >= 0 ? 1 : -1 } };
  });
  if (given.length) { for (let i = knots.length - 1; i >= 0; i--) if (given.some(q => Math.abs(q.s - knots[i].s) < 1.7 * w)) knots.splice(i, 1); knots.push(...given); }
  // along a web this stroke throws no chance bursts (spikes placed by hand stay)
  const sOf = p => { let bi = 0, bd = Infinity; for (let i = 0; i < n; i += 2) { const d = Math.hypot(C[i][0] - p[0], C[i][1] - p[1]); if (d < bd) { bd = d; bi = i; } } return S[bi]; };
  const quiet = ((opts && opts.quiet) || []).map(([p, q]) => { const a = sOf(p), b = sOf(q); return [Math.min(a, b) - 1.5 * w, Math.max(a, b) + 1.5 * w]; });
  if (quiet.length) for (let i = knots.length - 1; i >= 0; i--) if (!knots[i].hand && quiet.some(r => knots[i].s > r[0] && knots[i].s < r[1])) knots.splice(i, 1);
  const hushed = s => quiet.some(r => s > r[0] && s < r[1]);
  // a crest (see sigilRoles): the upright throws no chance structure where its ornament stands, nor the bar by the crossing
  const crests = (!spire && bramble && opts && opts.crests || []).map(c => { const sc = sOf(c.p), fw = total - sc >= sc ? 1 : -1; return { ...c, sc, fw, u: Math.min(U, (fw > 0 ? total - sc : sc) / 37, (fw > 0 ? sc : total - sc) / 10.5) }; });      // (it needs 35 key sizes down the long side and 9 up the short one: with less room it is made smaller)
  for (const c of crests) for (let i = knots.length - 1; i >= 0; i--) { const d = (knots[i].s - c.sc) * c.fw; if (!knots[i].hand && !knots[i].end && d > -10.8 * c.u && d < 37 * c.u) knots.splice(i, 1); }
  for (const p of (!spire && bramble && opts && opts.hush) || []) { const sh = sOf(p); for (let i = knots.length - 1; i >= 0; i--) if (!knots[i].hand && !knots[i].end && Math.abs(knots[i].s - sh) < 4 * U0) knots.splice(i, 1); }
  knots.sort((a, b) => a.s - b.s);
  const half = S.map(s => {
    let swell = 0;
    for (const q of knots) { const d = (s - q.s) / (0.75 * w); swell += q.size * Math.exp(-d * d); }
    return Math.max(0.004, 0.5 * w * env(s) * meet(s) * (1 + 0.07 * Math.sin(s / (0.5 * w) + (st.seed || 1))) * (1 + 0.26 * (1 - 0.7 * vine) * Math.min(swell, 1.2)));
  });
  const H = s => half[idx(s)], RAIL = 0.54;        // each rail's share of the half-width (the hole between takes the rest)
  // notches: round-bottomed bites out of a rail's outer edge, between knots
  const notches = [];
  for (let i = 0; i + 1 < knots.length; i++) for (const side of [1, -1]) {
    if (rnd() < 0.3 + 0.7 * vine) continue;         // (a vine's edge is not bitten)
    const s = mix(knots[i].s, knots[i + 1].s, 0.3 + 0.4 * rnd()), h = H(s);
    if (h < 0.3 * w) continue;
    notches.push({ s, side, depth: (0.4 + 0.3 * rnd()) * RAIL * h, width: (0.07 + 0.05 * rnd()) * w });
  }
  const rough = 0.02 * K * grain / 0.6;         // the grain's size comes from the Hand, not from this stroke
  const edge = (side, i) => {
    let e = half[i];
    for (const q of notches) if (q.side === side) { const u = (S[i] - q.s) / q.width; if (u > -1 && u < 1) e -= q.depth * Math.sqrt(1 - u * u); }
    const soft = clamp(half[i] / (0.25 * w), 0, 1), lim = 0.34 * half[i];      // (never more than a third of the ink that is there)
    return Math.max(0.003, e + soft * clamp(rough * noise(S[i] / (0.085 * K) + side * 977) + 0.03 * K * noise(S[i] / (0.6 * K) + side * 311), -lim, lim));
  };
  const parts = [];
  const area = P => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
  const add = (role, type, poly, hole, more) => {
    if (poly.length < 3) return null;
    if ((area(poly) > 0) === !!hole) poly = poly.slice().reverse();      // ink clockwise on screen, holes the other way
    const p = { role, type, poly, hole: !!hole, ...more };
    parts.push(p);
    return p;
  };
  // --- a spike placed by hand: this whole stroke is one spike, from the joint outward, along the drawn line ---
  if (opts && opts.asSpike) {
    let A = C, D = T;
    if (opts.flip) { A = C.slice().reverse(); D = T.slice().reverse().map(v => [-v[0], -v[1]]); }
    const skipN = Math.min(Math.round(0.3 * w / ds), Math.floor(n / 4));      // it starts on the spine's rail, not in its middle
    A = A.slice(skipN); D = D.slice(skipN);
    const m = A.length - 1, len = m * ds;
    let turned = 0;
    for (let i = 8; i <= m; i += 8) turned += Math.abs(Math.asin(clamp(D[i - 8][0] * D[i][1] - D[i - 8][1] * D[i][0], -1, 1)));
    const type = bramble && turned > rad(150) ? 'curl' : turned > rad(40) ? 'horn' : 'needle', foot = (type === 'curl' ? 0.4 : 0.5) * U, F = clamp(0.3 * len, 0.35 * w, 1.3 * w), nt = clamp(0.17 * w / foot, 0.12, 0.5);
    const lumps = type === 'needle' && len > 1.6 * w ? Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => ({ c: (0.32 + 0.5 * rnd()) * len, sd: (0.16 + 0.12 * rnd()) * w, a: 0.25 + 0.3 * rnd() })) : [];
    const prof = [], step = Math.max(1, Math.floor(m / 60)), Lp = [], Rp = [], k0 = rnd() * 1000, keep = [];
    for (let i = 0; i <= m; i += step) keep.push(i);
    if (keep[keep.length - 1] !== m) keep.push(m);
    const own = type === 'curl' ? null : ownSpike(type, len);
    for (const i of keep) {
      const u = i / m, d = u * len, tail = nt * (1 - u);
      let v = own ? seedTaper(own, u) : sigilTaper(type, u); void tail;
      for (const b of lumps) { const x = (d - b.c) / b.sd; v *= 1 + b.a * Math.exp(-x * x); }
      const hw = Math.max(0, foot * v); prof.push(hw);
      const jn = (type === 'needle' ? 2.4 : 0.9) * rough / Math.max(hw, 1e-6), jl = 1 + clamp(jn * noise(k0 + 50 + d / (0.085 * K)), -0.3, 0.3), jr = 1 + clamp(jn * noise(k0 - 50 + d / (0.085 * K)), -0.3, 0.3);
      Lp.push([A[i][0] - D[i][1] * hw * jl, A[i][1] + D[i][0] * hw * jl]); Rp.push([A[i][0] + D[i][1] * hw * jr, A[i][1] - D[i][0] * hw * jr]);
    }
    add(type === 'curl' ? 'curl' : 'spike', type, Lp.concat(Rp.reverse()), false, { root: A[0], tip: A[m], len, sweep: turned * 180 / Math.PI, prof, hand: true });
    const soft = [];
    for (let k = 0; k + 1 < keep.length && keep[k] * ds < Math.min(0.45 * len, 1.6 * w); k++) soft.push({ ax: A[keep[k]][0], ay: A[keep[k]][1], ar: Math.max(0.003, prof[k]), bx: A[keep[k + 1]][0], by: A[keep[k + 1]][1], br: Math.max(0.003, prof[k + 1]), sigma: 0.17 * K, level: 0.501 });
    return { contours: parts.map(p => p.poly.map((q, i) => [i ? 'L' : 'M', q[0], q[1]])), parts, notches: [], caps: soft, outline: pen };
  }
  // Spire: a stroke well finer than the drawing's key size is a bead chain - beads, dots and threads along the drawn
  // line, no stem and nothing growing off it (the reference's middle column).
  const chainLine = spire && !(opts && opts.asSpike) && opts && opts.hand && opts.hand.key > 0 && st.w < 0.62 * opts.hand.key;      // (by the brushes as set)
  // --- the spine ---
  if (!chainLine) { const L = [], R = [];
    for (let i = 0; i < n; i++) { const N = [-T[i][1], T[i][0]], a = edge(1, i), b = edge(-1, i); L.push([C[i][0] + N[0] * a, C[i][1] + N[1] * a]); R.push([C[i][0] - N[0] * b, C[i][1] - N[1] * b]); }
    add('body', '', L.concat(R.reverse()), false); }
  // --- the ladder ---
  // The spine is braided: gaps of very different lengths open along it, leaving strands of ink between and beside
  // them. A gap may sit off the middle (one strand fat, one thin), be a long slit, or come as two slits abreast.
  const holes = [];
  const gapAt = (s0, s1, c, hw, leaf, f1, ph, bean) => {      // c, hw: where across the spine it sits and how wide, as shares of the half-width
    const Lp = [], Rp = [], m = Math.max(14, Math.round((s1 - s0) / (0.12 * w)));
    for (let k = 0; k <= m; k++) {
      const u = k / m, i = idx(mix(s0, s1, u)), N = [-T[i][1], T[i][0]];
      const round = leaf ? Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7) : Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 2.6)), 1 / 2.6);
      const h = hw * half[i] * round, cc = c * half[i];
      const a = cc + h * (1 + bean * Math.sin(6.28 * u * f1 + ph)), b = cc - h * (1 + 0.6 * bean * Math.sin(6.28 * u * f1 * 1.3 + ph + 2));
      Lp.push([C[i][0] + N[0] * a, C[i][1] + N[1] * a]); Rp.push([C[i][0] + N[0] * b, C[i][1] + N[1] * b]);
    }
    add('hole', '', Lp.concat(Rp.reverse()), true);
  };
  if (w >= 0.45 && !bramble) for (let s = 0.4 * w; s < total;) {      // (a vine's stem is a plain ribbon: no windows)
    const kind = rnd(), len = (kind < 0.42 ? 0.3 + 0.4 * rnd() : kind < 0.75 ? 0.8 + 0.6 * rnd() : 1.7 + 1.2 * rnd()) * w, slit = kind >= 0.75;
    const rung = rnd() < 0.24 ? (0.06 + 0.06 * rnd()) * w : (0.2 + 0.3 * rnd()) * w, skip = rnd() < 0.1, f1 = 1 + rnd() * 1.5, ph = rnd() * 6.28, bean = 0.12 + 0.2 * rnd();
    const pair = slit && rnd() < 0.55, off = (rnd() - 0.5) * 0.44, wide = slit ? 0.15 + 0.1 * rnd() : 0.26 + 0.2 * rnd();
    const s0 = s, s1 = s + len;
    s = s1 + rung;
    if (skip || s1 > total || Math.min(H(s0), H(s1), H((s0 + s1) / 2)) < 0.36 * w) continue;      // (not where the spine has thinned toward a point)
    // Drawn in outline, a gap narrower than about three and a half pen widths would be swallowed by the pen lines on
    // either side of it and come out as a black blot: such a gap is not made (a fine stroke has none; a heavy one keeps
    // its bigger ones, as outlined windows).
    const room = v => !pen || 2 * v * H((s0 + s1) / 2) >= 3.5 * pen.lw;
    if (pair) { if (room(0.17)) { const dd = (0.1 + 0.4 * rnd()) * w; gapAt(s0, s1 - dd, 0.36, 0.17, true, f1, ph, 0.5 * bean); gapAt(s0 + dd, s1, -0.36, 0.17, true, f1, ph + 1, 0.5 * bean); } else continue; }
    else if (room(wide)) gapAt(s0, s1, clamp(off, -(0.7 - wide), 0.7 - wide), wide, slit, f1, ph, bean);
    else continue;
    holes.push([s0, s1]);
  }
  // --- giving way: how far a spike may run before it would touch another stroke's ink ---
  const others = ((opts && opts.others) || []).map(o => {
    const P = []; for (let i = 0; i + 1 < o.pts.length; i += 2) P.push([o.pts[i], o.pts[i + 1]]);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    return { P, r: 0.5 * (sigilVineStyle((parseSigilSty(o.sty) || {}).style) ? sigilVineW(o.w) : o.w), box: [x0, y0, x1, y1] };
  }).filter(o => o.P.length > 1);
  const segD = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, u = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0; return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy); };
  const clearLen = (p0, dir, len, sweep, foot) => {
    if (!others.length) return len;
    const m = 20, keep = foot + 0.08 * w, from = new Set();      // (a piece that starts in a stroke's ink grows from that stroke: it does not give way to it)
    for (const o of others) for (let k = 0; k + 1 < o.P.length; k++) if (segD(p0[0], p0[1], o.P[k], o.P[k + 1]) < o.r + 0.2 * w) { from.add(o); break; }
    let a = Math.atan2(dir[1], dir[0]), q = p0.slice();
    for (let i = 1; i <= m; i++) {
      const da = sweep / m; a += da / 2; q = [q[0] + Math.cos(a) * len / m, q[1] + Math.sin(a) * len / m]; a += da / 2;
      const room = keep * (1 - i / m) + 0.1 * w;     // the spike is thinner the further out it is
      for (const o of others) {
        if (from.has(o)) continue;
        if (q[0] < o.box[0] - o.r - room || q[0] > o.box[2] + o.r + room || q[1] < o.box[1] - o.r - room || q[1] > o.box[3] + o.r + room) continue;
        for (let k = 0; k + 1 < o.P.length; k++) if (segD(q[0], q[1], o.P[k], o.P[k + 1]) < o.r + room) return len * (i - 1) / m;
      }
    }
    return len;
  };
  // --- melt: soft ink laid round every meeting point ---
  // Each cap is a short stretch of line with a thickness at each end. meltContours (shared with the rest of the glyph)
  // paints them on a grid, blurs and re-cuts the outline, so an inside corner between two pieces fills in and the
  // pieces flow into each other. Only the ink right round a joint is laid - a spike's foot and the RAIL it stands on,
  // never the whole spine - so no hole is filled and no tip is blunted. 'level' is a hair off the original brush's
  // 0.5, which keeps Bramble's melt in a grid of its own: a plain blade in the same glyph is re-cut exactly as before.
  const caps = [], MELT_LEVEL = 0.501, SOFT = 0.17 * K, SOFTX = 0.45 * K;      // one softness for the drawing: strokes of any thickness share a melt
  const lay = (a, ar, b, br, sigma) => { if (ar > 0.004 || br > 0.004) caps.push({ ax: a[0], ay: a[1], ar: Math.max(0.003, ar), bx: b[0], by: b[1], br: Math.max(0.003, br), sigma: sigma || SOFT, level: MELT_LEVEL }); };
  const railAt = (i, sg) => { const r = (1 - 0.5 * RAIL) * half[i]; return [C[i][0] - T[i][1] * sg * r, C[i][1] + T[i][0] * sg * r]; };
  const layRail = (s, sg, span, sigma) => {      // the rail on one side of the spine, a little way either side of s
    const i0 = idx(s - span), i1 = idx(s + span), hop = Math.max(1, Math.round(0.25 * w / ds));
    for (let i = i0; i + hop <= i1; i += hop) lay(railAt(i, sg), 0.5 * RAIL * half[i], railAt(i + hop, sg), 0.5 * RAIL * half[i + hop], sigma);
  };
  // --- spikes ---
  // One spike: its middle line (an arc from p0, heading dir, turning `sweep` over its length) and its half-width along it.
  const PROF = {
    arc: u => sigilTaper('arc', u),
    blade: u => sigilTaper('blade', u),
    leaf: u => sigilTaper('leaf', u),
    // Spire's vine-area curves (reference, lower half): a tube - nearly even all the way, a little fuller at the root,
    // easing at the end to a soft round tip, never to a needle (user: "spire arcs are like blades or scythes, strokes
    // need be able to make smooth curves")
    tube: u => (1 - 0.22 * u) * Math.sqrt(clamp((1 - u) / 0.1, 0, 1)) + 0.18 * Math.max(0, 1 - u / 0.07),
    needle: u => sigilTaper('needle', u),          // measured (see SIGIL_MEASURED)
    horn: u => sigilTaper('horn', u),
    curl: u => sigilTaper('curl', u),
    crook: u => (0.62 + 0.38 * Math.sin(Math.PI * Math.min(u / 0.75, 1) / 2)) * Math.pow(clamp((1 - u) / 0.12, 0, 1), 0.7) + 0.3 * Math.max(0, 1 - u / 0.05),      // a crook's stalk: even all the way up, a little fuller in the curl, flared at the foot
    barb: u => Math.pow(1 - u, 1.2),
    prong: (u, d, o) => 0.6 * Math.pow(1 - u, 1.1) + 0.4 * Math.pow(1 - clamp(d / o.F, 0, 1), 2.2),
  };
  let spireTube = false;      // (set while a Spire structure whose curves are tubes is being drawn)
  const spike = (role, type, p0, dir, len0, foot, sweep, more) => {
    // (Spire, below: its curves are tubes, without Bramble's heavy outer edge. Needles stay needles, and the upper
    //  half's crescent claws, cradle and harpoon stay blades, as they are in the reference.)
    if (spire && spireTube && (type === 'arc' || type === 'curl') && role !== 'spear' && role !== 'tine' && role !== 'barb' && role !== 'fang' && len0 >= 5 * foot && !(more && more.needleEnd)) { more = { ...more, shape: 'tube', bare: true }; foot = Math.max(foot, 2.4 * penLw); }      // (wide enough for the ink line to draw it open, as the reference's are)
    const len = more && more.free ? len0 : clearLen(p0, dir, len0, sweep, foot);      // (a crest's pieces keep their places: they do not give way)
    if (len < Math.max(more && more.free ? 0 : 0.3 * w, 0.2 * len0)) return { part: null, A: [p0.slice()], D: [dir], prof: [0], m: 0 };      // no room for it
    const m = more && more.steps ? more.steps : type === 'curl' ? 54 : type === 'arc' ? 40 : type === 'needle' || type === 'horn' ? 34 : 14, A = [p0.slice()], D = [];
    let a = Math.atan2(dir[1], dir[0]), q = p0.slice();
    const bendAt = u => type !== 'curl' ? 1 : more && more.arch ? 0.04 + Math.exp(-Math.pow((u - 0.5) / 0.13, 2)) : more && more.spiral ? 1 / (1.22 - u) : more && more.ess && u < 0.3 ? -0.55 : 0.4 + 0.3 * u + (u > 0.45 ? ((more && more.wind) || 4.5) * Math.pow((u - 0.45) / 0.55, 2) : 0);      // a hook opens in a long shallow arc and curls in only at its tip
    let tsum = 0; for (let i = 0; i < m; i++) tsum += bendAt((i + 0.5) / m); tsum /= m;
    for (let i = 0; i < m; i++) { const da = sweep / m * bendAt((i + 0.5) / m) / tsum; a += da / 2; q = [q[0] + Math.cos(a) * len / m, q[1] + Math.sin(a) * len / m]; a += da / 2; A.push(q); }
    for (let i = 0; i <= m; i++) { const p = A[Math.max(i - 1, 0)], r = A[Math.min(i + 1, m)], l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1; D.push([(r[0] - p[0]) / l, (r[1] - p[1]) / l]); }
    const o = { F: clamp(0.3 * len, 0.35 * w, 1.3 * w), nt: clamp(0.17 * w / foot, 0.12, 0.5) };
    const lumps = type === 'needle' && len > 1.6 * w ? Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => ({ c: (0.32 + 0.5 * rnd()) * len, sd: (0.16 + 0.12 * rnd()) * w, a: 0.25 + 0.3 * rnd() })) : [];
    const k0 = rnd() * 1000, prof = [], own = !(more && more.shape) && (type === 'needle' || type === 'horn') ? ownSpike(type, len) : null;
    for (let i = 0; i <= m; i++) {
      const u = i / m, d = u * len;
      let v = own ? seedTaper(own, u) : PROF[(more && more.shape) || type](u, d, o);
      for (const b of lumps) { const x = (d - b.c) / b.sd; v *= 1 + b.a * Math.exp(-x * x); }
      prof.push(Math.max(0, foot * v));
    }
    // soft ink round its foot (a prong's slot stays crisp). At the root it is no fatter than the rail it stands on, and
    // widens only as the spike leaves the rail: its wide foot must not spill soft ink over the holes beside it.
    if (role !== 'barb' && role !== 'tail' && type !== 'prong') { const r0 = (more && more.rail) || 0.15 * w, fat = i => Math.min(prof[i], r0 + i * len / m); for (let i = 0; i < m && i * len / m < Math.min((type === 'horn' ? 0.17 : 0.45) * len, 1.6 * w); i++) lay(A[i], fat(i), A[i + 1], fat(i + 1)); }      /* (a horn may carry a bean of white from a fifth of the way up: the soft ink stops below it) */
    const side = (from, to, sg) => { const P = []; for (let i = from; i <= to; i++) { const hw = prof[i] + clamp((type === 'horn' || type === 'curl' || type === 'arc' ? 0.9 : 2.4) * rough * noise(k0 + sg * 50 + i * len / m / (0.085 * K)), -0.3 * prof[i], 0.3 * prof[i]); P.push([A[i][0] - D[i][1] * sg * hw, A[i][1] + D[i][0] * sg * hw]); } return P; };
    const piece = (from, to, r, ty) => add(r, ty, side(from, to, 1).concat(to === m ? [] : [[A[to][0] + D[to][0] * prof[to] * 0.6, A[to][1] + D[to][1] * prof[to] * 0.6]], side(from, to, -1).reverse()), false,
      { root: A[from], tip: A[to], dir: D[from], len: len * (to - from) / m, sweep: Math.abs(sweep) * 180 / Math.PI, prof: prof.slice(from, to + 1), ...more });
    // A hook's outer edge is heavy: in the reference the outside of every curl is a thick black arc and the inside a
    // hairline. A sliver of solid ink lies just inside the outer edge, fattest where the hook is (role 'shade': it is
    // filled, not outlined - see 'solid' below).
    if ((type === 'curl' || type === 'arc') && pen && !(more && more.bare)) {
      const sg = sweep >= 0 ? -1 : 1, i0 = Math.round((more && more.shape === 'blade' ? 0.05 : type === 'arc' ? 0.12 : 0.34) * m), i1 = Math.round((type === 'arc' ? 0.9 : 0.97) * m), E = [], In = [];
      for (let i = i0; i <= i1; i++) { const f = 0.78 * Math.pow(Math.max(0, Math.sin(Math.PI * (i - i0) / (i1 - i0))), 0.85), o1 = prof[i], o2 = prof[i] * (1 - f); E.push([A[i][0] - D[i][1] * sg * o1, A[i][1] + D[i][0] * sg * o1]); In.push([A[i][0] - D[i][1] * sg * o2, A[i][1] + D[i][0] * sg * o2]); }
      add('shade', '', E.concat(In.reverse()), false);
    }
    // grain: a long needle may break, and carry on after a gap
    if (type === 'needle' && len > 2.5 * w && rnd() < 1.2 * grain) {
      const i1 = Math.round((0.5 + 0.22 * rnd()) * m), i2 = i1 + 1 + Math.max(1, Math.round((0.12 + 0.16 * rnd()) * w / len * m));
      if (i2 < m - 2) { const p = piece(0, i1, role, type); piece(i2, m, 'tail', type); return { part: p, A, D, prof, m }; }
    }
    return { part: piece(0, m, role, type), A, D, prof, m };
  };
  // a horn curls whichever way carries its tip further from the spine (so it never hooks back into the ink it grew from)
  const hornWay = (p0, dir, len, deg, c) => {
    const end = sg => { const sw = sg * rad(deg), a0 = Math.atan2(dir[1], dir[0]), r = len / sw; return [p0[0] + r * (Math.sin(a0 + sw) - Math.sin(a0)), p0[1] - r * (Math.cos(a0 + sw) - Math.cos(a0))]; };
    const a = end(1), b = end(-1), da = Math.hypot(a[0] - c[0], a[1] - c[1]), db = Math.hypot(b[0] - c[0], b[1] - c[1]);
    return Math.abs(da - db) < 0.1 * Math.max(da, db) ? (rnd() < 0.5 ? 1 : -1) : da > db ? 1 : -1;
  };
  const blob = (role, c, r, hole) => { const P = [], k = 6 + Math.floor(rnd() * 3), a0 = rnd() * 6.28; for (let i = 0; i < k; i++) { const a = a0 + 6.28 * i / k, rr = r * (0.6 + 0.8 * rnd()); P.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr]); } add(role, '', P, hole); };
  // where a spike stands: on the rail on one side of the spine at s
  const stand = (s, sg) => { const i = idx(s), N = [-T[i][1] * sg, T[i][0] * sg], r = (1 - 0.5 * RAIL) * half[i]; return { p: [C[i][0] + N[0] * r, C[i][1] + N[1] * r], N, T: T[i], h: half[i], s: S[i], sg }; };
  // ----- Spire: the structures of the second reference (see SPIRE_MOTIFS) -----
  // B: where it stands on the stem; t0: along the stem, the way the place faces; sgn: the way that swings out; ft0: a
  // branch's foot here. Drawn with Bramble's own outline (user: "use the same outline style from brambles"): stars,
  // rings, the eye, knots and barbs are outlined shapes like Bramble's branches, barbs and claws carry its heavy outer
  // edge, and only hairline dashes and the smallest dots are filled, as Bramble's hairlines and beads are.
  const spireMotif = (motif, B, t0, sgn, scale, ft0, bead, named, zs, on) => {
    const u = Math.min(2.4 * U * zs, total / 8), tag = { motif },      /* (stress test: never more than an eighth of the stroke, or a short stroke at a big brush threw spires three times its length) */      // (measured against the stem: Spire's pieces run two to four times a Bramble branch)
    shape = (role, P, more) => add(role, '', P, false, { ...tag, ...more }), hole = (role, P) => add(role, '', P, true, tag);
    const ell = (c, ax, ay, d, k = 18) => { const P = [], e = [-d[1], d[0]]; for (let i = 0; i < k; i++) { const a = 6.2832 * i / k, x = Math.cos(a) * ax, y = Math.sin(a) * ay; P.push([c[0] + d[0] * x + e[0] * y, c[1] + d[1] * x + e[1] * y]); } return P; };
    // a four-pointed star: arms (right, down, left, up) of their own lengths, the sides between them drawn in to a small core
    // (pass 1: the sides are pinched right in - each runs from a tip to the next as (1-v)^3 of one arm plus v^3 of
    //  the other, held off the centre by a small lens - so the arms are hairlines, not a fat four-cusped body)
    const star = (c, arms, core, rot = 0) => { const P = [];
      for (let k = 0; k < 4; k++) { const a0 = rot + k * Math.PI / 2, a1 = a0 + Math.PI / 2, e0 = [Math.cos(a0), Math.sin(a0)], e1 = [Math.cos(a1), Math.sin(a1)], dg = [(e0[0] + e1[0]) * 0.7071, (e0[1] + e1[1]) * 0.7071], L0 = arms[k], L1 = arms[(k + 1) % 4];
        for (let j = 0; j < 12; j++) { const v = j / 12, f0 = Math.pow(1 - v, 3) * L0, f1 = Math.pow(v, 3) * L1, r = core * Math.sin(Math.PI * v); P.push([c[0] + e0[0] * f0 + e1[0] * f1 + dg[0] * r, c[1] + e0[1] * f0 + e1[1] * f1 + dg[1] * r]); } }
      return shape('star', P); };
    // a dashed hairline along a list of points: dashes `dl` long with gaps `gl`, half-width hw (filled, like Bramble's hairlines)
    const dashes = (P, dl, gl, hw) => { let run = 0, isOn = true, cur = [P[0]];
      const flush = () => { if (cur.length < 2) return; const L = [], R = []; for (let i = 0; i < cur.length; i++) { const a = cur[Math.max(i - 1, 0)], b = cur[Math.min(i + 1, cur.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; L.push([cur[i][0] + nx * hw, cur[i][1] + ny * hw]); R.push([cur[i][0] - nx * hw, cur[i][1] - ny * hw]); } shape('hair', L.concat(R.reverse())); };
      for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); run += l; if (isOn) cur.push(P[i]); if (run > (isOn ? dl : gl)) { if (isOn) flush(); isOn = !isOn; run = 0; cur = [P[i]]; } }
      if (isOn) flush(); };
    const along = (from, d, len, k = 24) => Array.from({ length: k + 1 }, (_, i) => [from[0] + d[0] * len * i / k, from[1] + d[1] * len * i / k]);
    const ring = (c, ax, ay, d) => { const p = shape('ring', ell(c, ax, ay, d, 16)); hole('ring', ell(c, 0.55 * ax, 0.5 * ay, d, 12)); return p; };      // (big enough that its eye is not taken for dust)
    const fang = (p0, dir, len, foot, sweep) => spike('fang', 'arc', p0, dir, len, foot, sweep, { aux: true, ...tag });      // a barb: outlined, with Bramble's heavy outer edge
    const down = [0, 1];                           // drips and swags hang the way the page does
    const none = p => ({ part: p || null, A: [B.p.slice()], D: [t0], prof: [0], m: 0 });
    const under = s0 => { const a = stand(s0, 1), b = stand(s0, -1); return a.N[1] >= b.N[1] ? a : b; };      // the side of the stem that faces down the page
    // a hanging chain from p0 to p1, `slack` times longer than the gap: the catenary, sampled at k+1 points (screen y is down)
    const catenary = (p0, p1, slack, k = 40) => {
      let A = p0, Bp = p1; if (A[0] > Bp[0]) { const t = A; A = Bp; Bp = t; }
      // (stress test: with its ends nearly one above the other the curve's numbers ran away, 800 units off the page.)
      // Steeper than about 1 in 4 it is drawn as a plain sag instead: down from each end to a low point beside them.
      if (Bp[0] - A[0] < 0.25 * Math.abs(Bp[1] - A[1])) {
        const gap = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), drop = 0.5 * Math.max(0, (slack - 1) * gap), low = [(A[0] + Bp[0]) / 2 + 0.15 * gap, Math.max(A[1], Bp[1]) + drop];
        return Array.from({ length: k + 1 }, (_, i) => { const v = i / k, m = 1 - v; return [m * m * A[0] + 2 * m * v * low[0] + v * v * Bp[0], m * m * A[1] + 2 * m * v * low[1] + v * v * Bp[1]]; });
      }
      const h = Math.max(Bp[0] - A[0], 1e-3), YA = -A[1], YB = -Bp[1], v = YB - YA, Lc = Math.max(slack * Math.hypot(h, v), Math.abs(v) + 1e-3), need = Math.sqrt(Lc * Lc - v * v);
      let lo = 1e-4 * h, hi = 1e4 * h; for (let it = 0; it < 80; it++) { const a = Math.sqrt(lo * hi); if (2 * a * Math.sinh(h / (2 * a)) > need) lo = a; else hi = a; }
      const a = Math.sqrt(lo * hi), x0 = (A[0] + Bp[0]) / 2 - a * Math.atanh(clamp(v / Lc, -0.999999, 0.999999)), C0 = YA - a * Math.cosh((A[0] - x0) / a);
      return Array.from({ length: k + 1 }, (_, i) => { const x = A[0] + h * i / k; return [x, -(a * Math.cosh((x - x0) / a) + C0)]; });
    };
    const lenAt = P => { const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return L; };
    if (motif === 'chainline') {                   // the whole stroke as a bead chain: upright oval bead, dot, bead, short threads between
      const P = C.filter((_, i) => i % 3 === 0).concat([C[n - 1]]);
      dashes(P, 0.25 * u, 0.3 * u, Math.max(0.012, 0.08 * ft0));
      let first = null, k = 0; for (let s0 = 0.6 * u; s0 < total - 0.4 * u; s0 += 0.75 * u, k++) { const i = idx(s0); if (k % 2 === 0) { const r = ring(C[i], 0.5 * u, 0.3 * u, T[i]); first = first || r; } else bead(C[i], 0.45 * ft0); }
      return none(first);
    }
    if (motif === 'arcend') {                      // the stem's own end, drawn curving: the curve carries on, the same way, and rolls into a hook
      const dOut = B.s < total / 2 ? [-B.T[0], -B.T[1]] : B.T, th = endTurn(B.s), k = clamp((Math.abs(th) - rad(12)) / rad(50), 0, 1);
      return named(on(B, 'curl', 'curl', dOut, (5.5 + 1.5 * rnd()) * u * (0.85 + 0.6 * k), 0.42 * Math.min(U, 1.3 * w) * zs, (th < 0 ? -1 : 1) * rad(140 + 110 * k), { wind: 4, arcEnd: true }));
    }
    if (motif === 'tip') {                         // the stem's own end: it runs on into a needle, two barbs swept back from its point
      // (full-drawing pass: the reference's columns end in tall barbed spires; its crossbars run out in long hairline points)
      const dOut = B.s < total / 2 ? [-B.T[0], -B.T[1]] : B.T, rising = dOut[1] < -0.6, sp = named(on(B, 'spear', 'arc', dOut, (rising ? 11 + 4 * rnd() : 8 + 4 * rnd()) * u, 0.42 * Math.min(U, 1.3 * w) * zs, (rnd() - 0.5) * rad(6), { shape: 'blade', bare: true, needleEnd: true }));
      if (sp.part && rising) { const side = rnd() < 0.5 ? 1 : -1, nb = 3 + Math.floor(2 * rnd()); for (let k = 0; k < nb; k++) { const i = Math.round((0.18 + 0.4 * k / nb) * sp.m); fang(sp.A[i], turnBy(sp.D[i], side * rad(84 + 12 * rnd())), (2.4 - 1.2 * k / nb) * u, 0.8 * ft0 * (1 - 0.3 * k / nb), -side * rad(60 + 20 * rnd())); } }
      else if (sp.part) { const i = Math.round(0.4 * sp.m); for (const sd of [1, -1]) if (rnd() < 0.6) fang(sp.A[i], turnBy(sp.D[i], sd * rad(140)), (1.2 + 0.4 * rnd()) * u, 0.4 * ft0, -sd * rad(30)); }
      return sp;
    }
    if (motif === 'spire') {                       // close-up 'spire': the needle, and down one side a comb of barbs, each hooked up at its tip, shorter toward the point
      const upF = -B.N[1], rise = upF > -0.3 ? (() => { const v = [B.N[0], B.N[1] - 1.6], l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; })() : B.N;      // (they rise toward the top of the page, as the reference's do, unless they stand under the stem)
      const sp = named(on(B, 'spear', 'arc', turnBy(rise, (rnd() - 0.5) * rad(12)), (12 + 5 * rnd()) * u * Math.max(scale, 0.8), 0.48 * Math.min(U, 1.3 * w) * zs, (rnd() - 0.5) * rad(6), { shape: 'blade', bare: true }));
      if (sp.part) {
        const side = rnd() < 0.5 ? 1 : -1, nb = 4 + Math.floor(3 * rnd());
        // (pass 1: the reference's barbs leave nearly square to the needle and hook UP toward its point; they stand close)
        for (let k = 0; k < nb; k++) { const f = 0.16 + 0.48 * k / nb, i = Math.round(f * sp.m), L = (3 - 1.6 * k / nb) * u * (0.85 + 0.3 * rnd());
          fang(sp.A[i], turnBy(sp.D[i], side * rad(84 + 12 * rnd())), L, Math.max(0.03, 0.95 * ft0 * (1 - 0.35 * k / nb)), -side * rad(60 + 20 * rnd())); }      // (bold: the reference's barbs are wedges of ink)
        if (rnd() < 0.55) { const i = Math.round(0.08 * sp.m); on({ p: sp.A[i], N: sp.D[i], T: B.T, h: B.h, s: B.s, sg: B.sg }, 'spear', 'arc', turnBy(sp.D[0], -side * rad(9)), 0.5 * sp.part.len, 0.32 * Math.min(U, 1.3 * w) * zs, side * rad(4), { shape: 'blade', bare: true, twin: true }); }
        for (const f of [0.18, 0.27]) bead(sp.A[Math.round(f * sp.m)], 0.42 * ft0);      // (pass 2: dots strung on the shaft near its foot)
        { const i = Math.round(0.07 * sp.m), c = sp.A[i], d = sp.D[i], e = [-d[1], d[0]], P = []; for (let k = 0; k < 16; k++) { const a = 6.2832 * k / 16, x = Math.cos(a), y = Math.sin(a); P.push([c[0] + d[0] * x * 0.9 * u + e[0] * y * 0.32 * u * (1 - 0.4 * Math.abs(x)), c[1] + d[1] * x * 0.9 * u + e[1] * y * 0.32 * u * (1 - 0.4 * Math.abs(x))]); } shape('knot', P); }
        for (let k = 0, no = Math.floor(2 * rnd()) + 1; k < no; k++) { const i = Math.round((0.3 + 0.3 * k) * sp.m); fang(sp.A[i], turnBy(sp.D[i], -side * rad(84)), 1.4 * u, 0.4 * ft0, side * rad(55)); }
      }
      return sp;
    }
    if (motif === 'sparkle') {                     // close-up 'sparkle': free of the stem, arms on the page's axes, one long, one middling, two short
      const c = [B.p[0] + B.N[0] * (3.5 + 3 * rnd()) * u + t0[0] * (rnd() - 0.5) * 3 * u, B.p[1] + B.N[1] * (3.5 + 3 * rnd()) * u + t0[1] * (rnd() - 0.5) * 3 * u];
      const L = [(5 + 3 * rnd()) * u, (2.5 + 1 * rnd()) * u, (1.3 + 0.5 * rnd()) * u, (1.3 + 0.5 * rnd()) * u],      /* (full-drawing pass: the reference's sparkles are big) */ r0 = Math.floor(4 * rnd()), arms = [0, 1, 2, 3].map(k => L[(k + r0) % 4]);
      const p = star(c, arms, 0.55 * ft0); if (rnd() < 0.55) star([c[0] + (rnd() - 0.5) * 5 * u, c[1] + (rnd() - 0.5) * 5 * u], [0, 1, 2, 3].map(() => (0.6 + 0.4 * rnd()) * u), 0.4 * ft0);
      return { part: p, A: [c], D: [t0], prof: [0], m: 0 };
    }
    if (motif === 'chain') {                       // close-up 'beadchain': off to one side, following the stem: dashes, and small oval beads, now and then a dot
      // (gravity: it is hung from two places on the stem, a little off it, and sags between them as a chain does; where
      //  those two are nearly one above the other it hangs straight down from the upper one instead, beside the stem)
      const dir = rnd() < 0.5 ? 1 : -1, len = (7 + 3 * rnd()) * u, off = (0.9 + 0.4 * rnd()) * u, Q0 = stand(B.s, B.sg), Q1 = stand(clamp(B.s + dir * len, 0, total), B.sg);
      const e0 = [Q0.p[0] + Q0.N[0] * off, Q0.p[1] + Q0.N[1] * off], e1 = [Q1.p[0] + Q1.N[0] * off, Q1.p[1] + Q1.N[1] * off], gap = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]);
      const top = e0[1] <= e1[1] ? e0 : e1, P = Math.abs(e1[0] - e0[0]) < 0.3 * gap ? along(top, [0, 1], Math.max(gap, 0.6 * len), 30) : catenary(e0, e1, 1.1 + 0.1 * rnd(), 30);
      dashes(P, 0.25 * u, 0.3 * u, Math.max(0.012, 0.08 * ft0));
      // (pass 1: the reference's chain is a tight run - an upright oval bead, a dot, a bead - with only short threads between)
      let first = null, n = 0; for (let k = 2; k < 29; k += 3, n++) { const d = [P[k + 1][0] - P[k - 1][0], P[k + 1][1] - P[k - 1][1]], l = Math.hypot(d[0], d[1]) || 1; if (n % 2 === 0) { const r = ring(P[k], 0.55 * u, 0.32 * u, [d[0] / l, d[1] / l]); first = first || r; } else bead(P[k], 0.45 * ft0); }
      return none(first);
    }
    if (motif === 'eye') {                         // close-up 'eye': a short stalk, then the oval, ringed inside, a horn curling up from either side of its foot
      on(B, 'stalk', 'arc', B.N, 1.3 * u, 0.5 * ft0, 0, { bare: true, ...tag });
      const c = [B.p[0] + B.N[0] * 3.2 * u, B.p[1] + B.N[1] * 3.2 * u], ax = 2 * u, ay = 1.25 * u;
      // (pass 1: the reference's eye is dark - its core is solid ink, a fleck of white in it - and its horns leave the
      //  UPPER sides, sweeping out and up; at its foot a small curl each side, a dot beside it)
      const p = shape('eye', ell(c, ax, ay, B.N, 24)); hole('eye', ell(c, 0.8 * ax, 0.74 * ay, B.N, 22)); add('bead', '', ell(c, 0.66 * ax, 0.6 * ay, B.N, 22), false, tag); add('bead', '', ell([c[0] + B.N[0] * 0.2 * ax + B.T[0] * 0.15 * ay, c[1] + B.N[1] * 0.2 * ax + B.T[1] * 0.15 * ay], 0.13 * ax, 0.1 * ay, B.N, 10), true, tag);
      for (const sd of [1, -1]) { const side = [B.T[0] * sd, B.T[1] * sd], up = [c[0] + B.N[0] * 0.45 * ax + side[0] * 0.85 * ay, c[1] + B.N[1] * 0.45 * ax + side[1] * 0.85 * ay], cr = side[0] * B.N[1] - side[1] * B.N[0] >= 0 ? -1 : 1;
        spike('arc', 'arc', up, turnBy(side, -cr * rad(10)), (2.8 + 0.6 * rnd()) * u, 0.55 * ft0, -cr * rad(55 + 15 * rnd()), { aux: true, ...tag });
        const lo = [c[0] - B.N[0] * 0.75 * ax + side[0] * 0.7 * ay, c[1] - B.N[1] * 0.75 * ax + side[1] * 0.7 * ay];
        spike('curl', 'curl', lo, side, (1.6 + 0.4 * rnd()) * u, 0.35 * ft0, cr * rad(220), { aux: true, wind: 5, ...tag });
        bead([lo[0] + side[0] * 0.8 * u - B.N[0] * 0.5 * u, lo[1] + side[1] * 0.8 * u - B.N[1] * 0.5 * u], 0.5 * ft0); }
      return { part: p, A: [c], D: [B.N], prof: [0], m: 0 };
    }
    if (motif === 'crescent') {                    // close-up 'crescent': out either side, then swept back along the stem to a point
      let first = null;
      // (pass 1: the reference's claws are heavy - three stems wide at the fullest - and meet at a holed lozenge on the stem)
      for (const sg of [1, -1]) { const P = stand(B.s, sg), r = on(P, 'arc', 'arc', turnBy(P.N, -sg * rad(30)), (5.5 + 2 * rnd()) * u * Math.max(scale, 0.8), 2.4 * ft0, sg * rad(165 + 25 * rnd()), { crescent: true, ...tag });      /* (close-up match: heavy solid claws) */ first = first && first.part ? first : r; }
      { const c = C[idx(B.s)], tt = B.T, nn = [-tt[1], tt[0]], la = 1.1 * u, lc = H(B.s) + 0.45 * u, P = []; for (let k = 0; k < 20; k++) { const a = 6.2832 * k / 20, x = Math.cos(a), y = Math.sin(a), f = Math.pow(Math.abs(x), 1.5) * Math.sign(x); P.push([c[0] + tt[0] * la * f + nn[0] * lc * y * (1 - 0.4 * Math.abs(f)), c[1] + tt[1] * la * f + nn[1] * lc * y * (1 - 0.4 * Math.abs(f))]); } shape('knot', P); hole('knot', ell(c, 0.45 * la, 0.3 * lc, tt, 12)); }
      return named(first);
    }
    if (motif === 'knot') {                        // close-up 'knot': a lozenge over the stem with a slot down it; off one side a spike ending in a dot
      const c = C[idx(B.s)], tt = B.T, nn = [-tt[1], tt[0]], la = (1.5 + 0.5 * rnd()) * u, lc = H(B.s) + (0.6 + 0.25 * rnd()) * u, P = [];
      for (let k = 0; k < 24; k++) { const a = 6.2832 * k / 24, x = Math.cos(a), y = Math.sin(a), f = Math.pow(Math.abs(x), 1.6) * Math.sign(x), g = Math.pow(Math.abs(y), 0.75) * Math.sign(y); P.push([c[0] + tt[0] * la * f + nn[0] * lc * g * (1 - 0.35 * Math.abs(f)), c[1] + tt[1] * la * f + nn[1] * lc * g * (1 - 0.35 * Math.abs(f))]); }
      const p = shape('knot', P); hole('knot', ell(c, 0.55 * la, 0.22 * lc, tt, 12));
      const sp = spike('tine', 'arc', [c[0] + B.N[0] * lc, c[1] + B.N[1] * lc], B.N, (1.8 + 0.8 * rnd()) * u, 0.35 * ft0, 0, { aux: true, bare: true, ...tag });
      bead(sp.A[sp.m], 0.6 * ft0);
      { const r0 = [c[0] + B.N[0] * lc, c[1] + B.N[1] * lc], w0 = 0.55 * u; add('drop', '', [[r0[0] + B.T[0] * w0, r0[1] + B.T[1] * w0], [r0[0] + B.N[0] * 0.7 * u, r0[1] + B.N[1] * 0.7 * u], [r0[0] - B.T[0] * w0, r0[1] - B.T[1] * w0], [r0[0] - B.N[0] * 0.15 * u, r0[1] - B.N[1] * 0.15 * u]], false, tag); }      // (pass 1: the web where the spike leaves)
      return { part: p, A: [c], D: [B.N], prof: [0], m: 0 };
    }
    if (motif === 'drip') {                        // a broken hairline hanging straight down, a dot at its end and now and then one below that
      const len = (3 + 3 * rnd()) * u, P = along(B.p, down, len, 30);
      dashes(P.slice(0, 12), 0.6 * len, 0.18 * u, Math.max(0.014, 0.2 * ft0)); dashes(P.slice(13), (0.7 + 0.5 * rnd()) * u, 0.18 * u, Math.max(0.012, 0.11 * ft0));      // (heavier near the stem)
      const end = P[P.length - 1]; bead(end, 0.5 * ft0); if (rnd() < 0.5) bead([end[0], end[1] + 0.6 * u], 0.35 * ft0);
      return none(parts[parts.length - 1]);
    }
    if (motif === 'swag') {                        // close-up 'swag': a dashed chain sagging from here to a place further along, strung with little stars; often a second, deeper one
      // (gravity: it hangs from the side of the stem that faces down the page, in a true hanging-chain curve)
      const dir = B.s < total / 2 ? 1 : -1, s2 = clamp(B.s + dir * (10 + 4 * rnd()) * u, 0, total), b = under(s2).p, a = under(B.s).p, span = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (span < 3 * u) return spireMotif('sparkle', B, t0, sgn, scale, ft0, bead, named, zs, on);
      let first = null;
      for (const deep of rnd() < 0.6 ? [0.35, 0.65] : [0.45]) {
        const P = catenary(a, b, 1 + 0.75 * deep);      /* (deeper: more slack) */
        dashes(P, 0.45 * u, 0.22 * u, Math.max(0.01, 0.08 * ft0));
        for (let i = 4; i < 40; i += 5) { const p = star(P[i], [0, 1, 2, 3].map(() => (0.32 + 0.08 * rnd()) * u), 0.5 * ft0, Math.PI / 4 * (rnd() < 0.3 ? 1 : 0)); first = first || p; }      // (pass 1: small, well apart)
      }
      return { part: first, A: [a], D: [down], prof: [0], m: 0 };
    }
    if (motif === 'harpoon') {                     // close-up 'harpoon': a long thin crescent, ticks laid across its outer half
      const h = named(on(B, 'arc', 'arc', turnBy(t0, sgn * rad(22 + 10 * rnd())), (13 + 4 * rnd()) * u * Math.max(scale, 0.8), 1.6 * ft0, sgn * rad(55 + 20 * rnd()), { shape: 'blade', harpoon: true }));      // (close-up match: heavier, and swept round like a half moon)
      if (h.part) for (let k = 0, nt = 3 + Math.floor(2 * rnd()); k < nt; k++) { const i = Math.round((0.32 + 0.13 * k) * h.m), n = [-h.D[i][1], h.D[i][0]], L = (2 + 0.8 * rnd()) * u; dashes(along([h.A[i][0] - n[0] * L / 2, h.A[i][1] - n[1] * L / 2], n, L, 16), 0.22 * u, 0.16 * u, Math.max(0.012, 0.11 * ft0)); }      // (pass 1: dotted, like the reference's)
      return h;
    }
    if (motif === 'arch') {                        // close-up 'arch': out, over in an even round, and back down beside the stem; an oval bead hangs inside it
      // (full-drawing pass: it stands upright, like the reference's gothic windows - up the page, over, and down - its
        //  legs parallel to a standing stem; under a lying stem it hangs from it instead)
        const up = [0, -1], side = B.N[0] >= 0 ? 1 : -1, d0 = B.N[1] < 0.6 ? up : B.N, sw = (d0 === up ? side : sgn) * rad(178 + 8 * rnd());
        const h = named(on(B, 'arch', 'curl', d0, (9.5 + 2.5 * rnd()) * u * Math.max(scale, 0.8), 0.6 * ft0, sw, { shape: 'crook', arch: true }));
      if (h.part) { const top = h.A[Math.round(0.5 * h.m)], mid = [(h.A[0][0] + h.A[h.m][0]) / 2, (h.A[0][1] + h.A[h.m][1]) / 2], d = [mid[0] - top[0], mid[1] - top[1]], l = Math.hypot(d[0], d[1]) || 1, dd = [0, 1];      /* (it hangs down the page, by gravity, whichever way the arch stands) */      // (pass 1: a short chain hangs from the apex: thread, bead, dot, bead)
        dashes(along(top, dd, 0.55 * l, 12), 0.2 * u, 0.15 * u, Math.max(0.01, 0.07 * ft0)); ring([top[0] + dd[0] * 0.25 * l, top[1] + dd[1] * 0.25 * l], 0.45 * u, 0.26 * u, dd); bead([top[0] + dd[0] * 0.4 * l, top[1] + dd[1] * 0.4 * l], 0.35 * ft0); ring([top[0] + dd[0] * 0.55 * l, top[1] + dd[1] * 0.55 * l], 0.45 * u, 0.26 * u, dd); }
      return h;
    }
    if (motif === 'melt') {                        // close-up 'melt': a lump of ink against the stem, its edge running, one or two holes in it
      // (pass 1: the reference's melt flows - a smooth lump that sags downward, stretched holes - not a jagged rock)
      // (pass 2: not one lump but a run of two to four lobes, each smaller, flowing out from the stem and down the page;
      //  their outlines join into one running shape, each lobe with its own stretched hole)
      let c = [B.p[0] + B.N[0] * 0.9 * u, B.p[1] + B.N[1] * 0.9 * u], R = (1.15 + 0.4 * rnd()) * u, p = null;
      const flow = [B.N[0] * 0.55 + (rnd() - 0.5) * 0.5, B.N[1] * 0.55 + 0.75];
      for (let lobe = 0, nl = 2 + Math.floor(3 * rnd()); lobe < nl; lobe++) {
        const P = [], k0 = rnd() * 9, k1 = rnd() * 9;
        for (let k = 0; k < 40; k++) { const a = 6.2832 * k / 40, dx = Math.cos(a), dy = Math.sin(a), rr = R * (0.85 + 0.18 * Math.sin(2 * a + k0) + 0.12 * Math.sin(3 * a + k1)) * (1 + 0.4 * Math.max(0, dy) * Math.max(0, dy)); P.push([c[0] + dx * rr, c[1] + dy * rr]); }
        const q2 = shape('melt', P); p = p || q2;
        const hc = [c[0] + (rnd() - 0.5) * 0.4 * R, c[1] + (rnd() - 0.4) * 0.4 * R], hr = (0.2 + 0.06 * rnd()) * R, st2 = 1.3 + 0.4 * rnd(), ang = Math.atan2(flow[1], flow[0]) + (rnd() - 0.5), Q = [];      // (kept well inside its lobe: a hole that strays outside the ink would print as ink)
        for (let k = 0; k < 16; k++) { const a = 6.2832 * k / 16, x = Math.cos(a) * hr * st2, y = Math.sin(a) * hr * (1 + 0.25 * Math.sin(2 * a + k0)); Q.push([hc[0] + x * Math.cos(ang) - y * Math.sin(ang), hc[1] + x * Math.sin(ang) + y * Math.cos(ang)]); }
        hole('melt', Q);
        const turn = (rnd() - 0.5) * 1.2, fl = Math.hypot(flow[0], flow[1]) || 1, fd = turnBy([flow[0] / fl, flow[1] / fl], turn);
        c = [c[0] + fd[0] * 1.25 * R, c[1] + fd[1] * 1.25 * R]; R *= 0.72 + 0.12 * rnd();
      }
      return { part: p, A: [c], D: [B.N], prof: [0], m: 0 };
    }
    // ----- from the vine area: blades and arcs -----
    if (motif === 'steeple') {                     // close-up 'steeple': a needle rising, knots on its shaft, curls turned out and down near its foot, two legs splaying to the stem
      const upF = -B.N[1], rise = upF > -0.3 ? (() => { const v = [B.N[0], B.N[1] - 1.6], l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; })() : B.N;
      const sp = named(on(B, 'spear', 'arc', turnBy(rise, (rnd() - 0.5) * rad(8)), (13 + 3 * rnd()) * u * Math.max(scale, 0.8), 0.42 * Math.min(U, 1.3 * w) * zs, (rnd() - 0.5) * rad(4), { shape: 'blade', bare: true, steeple: true }));
      if (sp.part) {
        for (const f of [0.34, 0.5]) { const i = Math.round(f * sp.m), c = sp.A[i], d = sp.D[i], e = [-d[1], d[0]], P = []; for (let k = 0; k < 14; k++) { const a = 6.2832 * k / 14, x = Math.cos(a), y = Math.sin(a); P.push([c[0] + d[0] * x * 0.45 * u + e[0] * y * 0.2 * u * (1 - 0.4 * Math.abs(x)), c[1] + d[1] * x * 0.45 * u + e[1] * y * 0.2 * u * (1 - 0.4 * Math.abs(x))]); } shape('knot', P); }
        const i = Math.round(0.3 * sp.m); for (const sd of [1, -1]) spike('curl', 'curl', sp.A[i], turnBy(sp.D[i], sd * rad(100)), (4.6 + 0.6 * rnd()) * u, 0.45 * ft0, sd * rad(250 + 20 * rnd()), { aux: true, wind: 5, ...tag });      // (close-up match: big curls, out and down)
        const j = Math.round(0.08 * sp.m), back = [-sp.D[j][0], -sp.D[j][1]]; for (const sd of [1, -1]) spike('arc', 'arc', sp.A[j], turnBy(back, sd * rad(34)), (4.6 + 0.6 * rnd()) * u, 0.5 * ft0, -sd * rad(22), { aux: true, shape: 'blade', ...tag });
      }
      return sp;
    }
    if (motif === 'nest') {                        // close-up 'nest': blades side by side, the outer one longest and heaviest, each flicking back at its tip
      const sw = sgn * rad(70 + 20 * rnd()), L0 = (9 + 2.5 * rnd()) * u * Math.max(scale, 0.8), d0 = turnBy(t0, sgn * rad(30 + 8 * rnd())), nb = 3; let first = null;
      for (let k = 0; k < nb; k++) { const off = k * Math.max(0.95 * u, 11 * penLw), p0 = [B.p[0] - B.N[0] * 0 + turnBy(d0, -sgn * Math.PI / 2)[0] * off, B.p[1] + turnBy(d0, -sgn * Math.PI / 2)[1] * off];
        const r = k === 0 ? on(B, 'curl', 'curl', d0, L0, 0.75 * ft0, sw, { nest: true, wind: 2.5 }) : spike('curl', 'curl', p0, d0, L0 * (1 - 0.15 * k), 0.75 * ft0 * (1 - 0.15 * k), sw * (1 + 0.06 * k), { aux: true, wind: 2.5, ...tag });      // (close-up match: each hooks at its tip)
        if (r.part) first = first || r; }
      return named(first);
    }
    if (motif === 'eyelet') {                      // close-up 'claw': a blade, and lying in its curve near the root a long closed loop
      const h = named(on(B, 'arc', 'arc', turnBy(t0, sgn * rad(26 + 8 * rnd())), (10 + 2.5 * rnd()) * u * Math.max(scale, 0.8), 0.8 * ft0, sgn * rad(55 + 20 * rnd()), { shape: 'blade', eyelet: true }));
      if (h.part) { const i = Math.round(0.4 * h.m), inn = [-h.D[i][1] * sgn, h.D[i][0] * sgn], c = [h.A[i][0] + inn[0] * 1.05 * u, h.A[i][1] + inn[1] * 1.05 * u]; shape('ring', ell(c, 2.6 * u, 0.62 * u, h.D[i], 26)); hole('ring', ell(c, 2.2 * u, 0.32 * u, h.D[i], 22)); }      // (close-up match: the reference's loop runs about half the arc)
      return h;
    }
    if (motif === 'crossarc') {                    // close-up 'cross': two blades from one place, swinging opposite ways, crossing a third of the way out
      const a = named(on(B, 'arc', 'arc', turnBy(t0, sgn * rad(18)), (12 + 2 * rnd()) * u * Math.max(scale, 0.8), 0.7 * ft0, sgn * rad(80 + 15 * rnd()), { shape: 'blade', crossarc: true }));      // (close-up match: longer, interlacing broadly)
      spike('curl', 'curl', B.p, turnBy(t0, sgn * rad(62)), (10 + 2 * rnd()) * u, 0.6 * ft0, -sgn * rad(200 + 30 * rnd()), { aux: true, wind: 5, ...tag });      // (close-up match: it rolls into a curl, the pair interlacing)
      return a;
    }
    if (motif === 'thornarc') {                    // close-up 'thornarc': a blade whose tip curls in, a thorn or two on its back
      const h = named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(28 + 10 * rnd())), (8 + 2 * rnd()) * u * Math.max(scale, 0.8), 0.75 * ft0, sgn * rad(150 + 30 * rnd()), { wind: 7, thornarc: true }));
      if (h.part) for (const f of rnd() < 0.5 ? [0.55] : [0.45, 0.7]) { const i = Math.round(f * h.m), out = [h.D[i][1] * sgn, -h.D[i][0] * sgn]; fang(h.A[i], turnBy(out, sgn * rad(30)), (1.1 + 0.4 * rnd()) * u, 0.4 * ft0, sgn * rad(30)); }
      return h;
    }
    if (motif === 'pendcurl') {                    // close-up 'loop', hung by gravity: from the underside a short stalk straight down, a curl turned out either side of its end
      const P = under(B.s), down = [0, 1], st0 = on(P, 'stalk', 'arc', down, (1.4 + 0.6 * rnd()) * u, 0.4 * ft0, 0, { bare: true, ...tag });
      if (st0.part) { const e = st0.A[st0.m]; for (const sd of [1, -1]) spike('curl', 'curl', e, turnBy(down, sd * rad(70)), (2.2 + 0.5 * rnd()) * u, 0.42 * ft0, -sd * rad(240 + 30 * rnd()), { aux: true, wind: 5, ...tag }); }
      return named(st0);
    }
    if (motif === 'tassel') {                      // hung by gravity: a thread straight down the page, then a bead, a dot, a small star
      const P = under(B.s), len = (2.2 + 1.2 * rnd()) * u, T0 = along(P.p, [0, 1], len, 16);
      dashes(T0, 0.3 * u, 0.15 * u, Math.max(0.012, 0.09 * ft0));
      const e = T0[T0.length - 1], r = ring([e[0], e[1] + 0.5 * u], 0.5 * u, 0.3 * u, [0, 1]); bead([e[0], e[1] + 1.25 * u], 0.4 * ft0);
      star([e[0], e[1] + 2 * u], [0.55, 0.9, 0.55, 0.35].map(v => v * u), 0.5 * ft0);      // (its longest point hangs down)
      return { part: r, A: [P.p], D: [[0, 1]], prof: [0], m: 0 };
    }
    if (motif === 'garland') {                     // hung by gravity: beads on a chain between two places on the underside, sagging in a true hanging-chain curve
      const dir = B.s < total / 2 ? 1 : -1, s2 = clamp(B.s + dir * (6 + 3 * rnd()) * u, 0, total), P0 = under(B.s), P1 = under(s2);
      if (Math.hypot(P1.p[0] - P0.p[0], P1.p[1] - P0.p[1]) < 2.5 * u) return none(null);
      const Cn = catenary(P0.p, P1.p, 1.25 + 0.15 * rnd()), Ln = lenAt(Cn), tot = Ln[Ln.length - 1];
      dashes(Cn, 0.22 * u, 0.18 * u, Math.max(0.01, 0.075 * ft0));
      let first = null, j = 0, k = 0; for (let d = 0.7 * u; d < tot - 0.5 * u; d += 0.8 * u, k++) { while (j + 1 < Ln.length - 1 && Ln[j + 1] < d) j++; const a = Cn[j], b = Cn[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = (d - Ln[j]) / l, c = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        if (k % 2 === 0) { const r = ring(c, 0.45 * u, 0.28 * u, [(b[0] - a[0]) / l, (b[1] - a[1]) / l]); first = first || r; } else bead(c, 0.4 * ft0); }
      let lo = Cn[0]; for (const q of Cn) if (q[1] > lo[1]) lo = q; star([lo[0], lo[1] + 0.9 * u], [0.45, 0.8, 0.45, 0.3].map(v => v * u), 0.5 * ft0);      // (a star hangs from its lowest point)
      return { part: first, A: [P0.p], D: [[0, 1]], prof: [0], m: 0 };
    }
    // ----- blade and arc forms found going over the whole reference in tiles -----
    // which way d turns to face up the page; when d already points up or down, the way that carries it forward along the stem (so a pair turns alike)
    const upTurn = (from, d) => { const c = -d[0]; if (Math.abs(c) >= 0.25) return Math.sign(c); const f = d[0] * t0[1] - d[1] * t0[0]; return f >= 0 ? 1 : -1; };
    if (motif === 'yoke') {                        // tile (230, 400): a short bar across the stem, its two ends sweeping up into pointed horns
      let first = null;
      for (const sd of [1, -1]) { const P = stand(B.s, sd), sw = upTurn(P.p, P.N) * rad(65 + 15 * rnd()), r = on(P, 'arc', 'arc', P.N, (1.7 + 0.4 * rnd()) * u, 0.6 * ft0, sw, { shape: 'blade', yoke: true, ...tag });      /* (short: the reference's are about a third of the eye's height) */ first = first && first.part ? first : r; }
      return named(first);
    }
    if (motif === 'lancet') {                      // tiles (440, 400), (650, 1600): a long pointed loop, slightly bowed, its inside open
      const d = turnBy(t0, sgn * rad(30 + 15 * rnd())), nrm = [-d[1] * sgn, d[0] * sgn], L = (4.5 + 1.5 * rnd()) * u, W = Math.max((0.8 + 0.15 * rnd()) * u, 9 * penLw), bow = 0.5 * u, O = [], I = [], wall = 4.8 * penLw;      // (close-up match: an open loop, its walls a tube's width - it printed as a solid leaf)
      const at = v => [B.p[0] + d[0] * L * v + nrm[0] * bow * Math.sin(Math.PI * v), B.p[1] + d[1] * L * v + nrm[1] * bow * Math.sin(Math.PI * v)];
      for (let k = 0; k <= 30; k++) { const v = k / 30, c = at(v), hw = W * Math.pow(Math.sin(Math.PI * v), 0.8) * (1 - 0.35 * v); O.push([c[0] + nrm[0] * hw, c[1] + nrm[1] * hw]); }
      for (let k = 30; k >= 0; k--) { const v = k / 30, c = at(v), hw = W * Math.pow(Math.sin(Math.PI * v), 0.8) * (1 - 0.35 * v); O.push([c[0] - nrm[0] * hw, c[1] - nrm[1] * hw]); }
      for (let k = 3; k <= 26; k++) { const v = k / 30, c = at(v), hw = Math.max(0, W * Math.pow(Math.sin(Math.PI * v), 0.8) * (1 - 0.35 * v) - wall); I.push([c[0] + nrm[0] * hw, c[1] + nrm[1] * hw]); }
      for (let k = 26; k >= 3; k--) { const v = k / 30, c = at(v), hw = Math.max(0, W * Math.pow(Math.sin(Math.PI * v), 0.8) * (1 - 0.35 * v) - wall); I.push([c[0] - nrm[0] * hw, c[1] - nrm[1] * hw]); }
      const p = shape('lancet', O); hole('lancet', I);
      return { part: p, A: [B.p], D: [d], prof: [0], m: 0 };
    }
    if (motif === 'flick') {                       // tile (230, 600): kinked at the root, then long and nearly straight to a hairline
      const k0 = on(B, 'arc', 'arc', turnBy(t0, sgn * rad(80 + 10 * rnd())), (1.4 + 0.4 * rnd()) * u, 0.8 * ft0, -sgn * rad(35 + 10 * rnd()), { shape: 'crook', bare: true, flick: true, ...tag });      /* (the kink leaves it running out at about 45 degrees) */
      if (!k0.part) return named(k0);
      const r = spike('curl', 'curl', k0.A[k0.m], k0.D[k0.m], (9 + 3 * rnd()) * u, 0.85 * ft0, -sgn * rad(95 + 25 * rnd()), { aux: true, wind: 4, ...tag });      // (close-up match: long, then rolling into a hook - it was a straight line)      /* (bowing a little further out, not back to the stem) */
      return named(k0);
    }
    if (motif === 'pickets') {                     // tile (650, 1000): two or three needles side by side, standing up, each a different height, a knot at its foot
      const upF = -B.N[1], rise = upF > -0.3 ? (() => { const v = [B.N[0], B.N[1] - 1.6], l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; })() : B.N;
      let first = null; const np = 2 + (rnd() < 0.5 ? 1 : 0);
      for (let k = 0; k < np; k++) { const P = stand(clamp(B.s + (k - (np - 1) / 2) * 0.75 * u, 0, total), B.sg), r = on(P, 'spear', 'arc', rise, (5 + 4 * rnd()) * u * Math.max(scale, 0.8), 0.36 * Math.min(U, 1.3 * w) * zs, (rnd() - 0.5) * rad(4), { shape: 'blade', bare: true, picket: true, ...tag });
        if (r.part) { const i = Math.round(0.12 * r.m), c = r.A[i], d = r.D[i], e = [-d[1], d[0]], Q = []; for (let j = 0; j < 14; j++) { const a = 6.2832 * j / 14, x = Math.cos(a), y = Math.sin(a); Q.push([c[0] + d[0] * x * 0.4 * u + e[0] * y * 0.18 * u * (1 - 0.4 * Math.abs(x)), c[1] + d[1] * x * 0.4 * u + e[1] * y * 0.18 * u * (1 - 0.4 * Math.abs(x))]); } shape('knot', Q); }
        first = first && first.part ? first : r; }
      return named(first);
    }
    if (motif === 'canopy') {                      // tile (230, 1000): a big arc rising and arching over to hook down; a smaller hook nested under it from the same root
      const d0 = turnBy(t0, sgn * rad(48 + 10 * rnd())), L = (12 + 3 * rnd()) * u * Math.max(scale, 0.8), h = named(on(B, 'curl', 'curl', d0, L, 0.8 * ft0, sgn * rad(175 + 25 * rnd()), { wind: 3, canopy: true }));
      if (h.part) spike('curl', 'curl', h.A[Math.round(0.06 * h.m)], turnBy(d0, sgn * rad(22)), 0.5 * L, 0.6 * ft0, sgn * rad(200 + 20 * rnd()), { aux: true, wind: 4, ...tag });
      return h;
    }
    if (motif === 'cradle') {                      // tile (230, 1400): under the stem, a short stalk down, then a heavy crescent bowl opening up, a thinner one inside
      const L = (4 + 1 * rnd()) * u, P = under(B.s), st0 = { part: null, A: [P.p, [P.p[0], P.p[1] + 0.85 * L]], m: 1 };      // (close-up match: the reference's bowl hangs with no stalk showing)      /* (long enough that the bowl's rims stay clear below the stem) */
      const e = st0.A[st0.m]; let first = null;
      for (const sd of [1, -1]) { const r = spike('arc', 'arc', e, [sd, 0], L, 1.1 * ft0, -sd * rad(75 + 12 * rnd()), { aux: true, cradle: true, ...tag }); first = first || r;
        spike('arc', 'arc', [e[0], e[1] - 0.55 * u], [sd, 0], 0.72 * L, 0.45 * ft0, -sd * rad(80), { aux: true, shape: 'blade', ...tag }); }
      if (first && first.part) first.part.motif = motif;
      return first || named(st0);
    }
    if (motif === 'sickle') {                      // tile (650, 1800): a long heavy blade bending evenly into a wide open J
      return named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(22 + 10 * rnd())), (10 + 3 * rnd()) * u * Math.max(scale, 0.8), 0.9 * ft0, sgn * rad(195 + 30 * rnd()), { wind: 1.4, sickle: true }));
    }
    return none(null);
  };
  const recent = [], motifs = [];                // the last two structures used along this stroke; all of them, in order
  // Spire: no structure stands near another of its kind - on this stroke or on any stroke drawn before it in the letter
  // (opts.avoid: { id, p } for each placed so far; this stroke's own go into `placed`, returned for the next stroke).
  // (user: "make sure the seeds dont become repetitive near proximity")
  const placed = [], avoid = ((bramble || spire) && opts && opts.avoid) || [], nearR = 10 * 2.4 * U;
  const crowded = (id, p) => spire && (placed.some(q => q.id === id && Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < nearR) || avoid.some(q => q.id === id && Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) < nearR));
  if (chainLine) { knots.length = 0; const ft0 = 0.58 * Math.min(U, 1.3 * w), dot = (c, r) => { const P = []; for (let i = 0; i < 12; i++) { const a = 6.2832 * i / 12; P.push([c[0] + Math.cos(a) * r, c[1] - Math.sin(a) * r]); } add('bead', '', P, false); };
    spireMotif('chainline', stand(0, 1), T[0], 1, 1, ft0, dot, x => x, 1, null); }
  knots.forEach((q, qi) => {
    const b = bendAt(q.s), out = q.hand ? q.hand.side : vine > 0.5 ? (qi % 2 ? 1 : -1) : Math.abs(b) > 0.04 ? -Math.sign(b) : (qi % 2 ? 1 : -1), z = env(q.s), zs = Math.max(z, q.end ? 0.8 : 0.6);      // (a vine goes side to side; a spine throws to the outside of its bend)
    // (measured: a long spike runs 4 to 5 body-widths in the crescent, up to 10 in the sword; its foot is one body-width)
    const Lk = U * mix(5.0, 4.2, t) * (0.8 + 0.4 * rnd()) * zs * q.size, foot = U * mix(0.48, 0.56, t) * zs * (0.55 + 0.45 * q.size);
    const O = stand(q.s, out), I = stand(q.s, -out), feet = [];
    if (q.hand) {                                 // the drawn spike stands here: it is webbed in like any other, and melted in
      feet.push({ p: O.p, dir: q.hand.dir, len: q.hand.len, sg: O.sg, s: O.s });
      layRail(O.s, O.sg, 1.4 * w);
      for (let k = 0, far = Math.min(0.45 * q.hand.len, 1.6 * w), hop = 0.2 * w; k * hop < far; k++) { const d0 = k * hop, d1 = d0 + hop; lay([O.p[0] + q.hand.dir[0] * d0, O.p[1] + q.hand.dir[1] * d0], 0.5 * w * sigilTaper('needle', d0 / q.hand.len), [O.p[0] + q.hand.dir[0] * d1, O.p[1] + q.hand.dir[1] * d1], 0.5 * w * sigilTaper('needle', d1 / q.hand.len)); }
    }
    const on = (B, role, type, dir, len, ft, sweep, more) => { const r = spike(role, type, B.p, dir, len, ft, sweep, { rail: 0.5 * RAIL * B.h, ...more }); if (r.part) layRail(B.s, B.sg, 1.3 * w); if (r.part && !['curl', 'arc', 'stalk', 'bud', 'spear'].includes(role)) feet.push({ p: B.p, dir, len: r.part.len, sg: B.sg, s: B.s + 0.01 * (dir[0] * B.T[0] + dir[1] * B.T[1]) }); return r; };
    const horn = (B, dir, len, ft, lo, hi) => { const deg = lo + (hi - lo) * rnd(); return on(B, 'spike', 'horn', dir, len, ft, hornWay(B.p, dir, len, deg, C[idx(q.s)]) * rad(deg)); };
    // the long one, off the outside
    const ldir = turnBy(O.N, (rnd() - 0.5) * rad(16));
    let main = null;
    // A scroll, the vine's hook. It peels off along the stem's own direction (forward, now and then back), swings out
    // and away in a long open arc, and curls in only at the tip. Sometimes a smaller one is nested inside it. One hook
    // at a place: the sizes run big, small, middling down the stem so no two neighbours match.
    const scroll = (B, dir, size) => {
      const fwd = rnd() < 0.78 ? 1 : -1, t0 = [B.T[0] * fwd, B.T[1] * fwd], sgn = t0[0] * B.N[1] - t0[1] * B.N[0] >= 0 ? 1 : -1;      // turning this way swings it out from the stem
      const scale = (size < 1 ? 0.9 : 1) * [1, 0.7, 0.88, 0.62, 0.95, 0.78][qi % 6];
      // What stands here: one of SIGIL_MOTIFS. The stroke's temper (from its seed) sets the share of curled against
      // sharp ones and how tightly hooks wind; whatever stood at the last two places is left out, so no structure
      // repeats close by.
      let cands = (spire ? SPIRE_MOTIFS : SIGIL_MOTIFS).filter(mo => !recent.includes(mo.id) && (scale > 0.7 || !mo.big) && (mo.sharp ? temper.curl < 1 : true));
      if (spire) { const open = cands.filter(mo => !crowded(mo.id, B.p)); if (open.length) cands = open; }      // (if every one is near already, the furthest rule gives way)
      // Bramble and Spire deal from a deck: a structure already used in the letter (this stroke or any before it) is much less likely
      // to come up again until the others have had their turn, so a drawing works through all of them, not the same few.
      // (user: "i dont think the brushes are using all the seeds we have", then "Yes, add the deck" for Bramble too)
      { const used = mo => placed.reduce((n, q) => n + (q.id === mo.id), 0) + avoid.reduce((n, q) => n + (q.id === mo.id), 0);
        cands = favourLeastUsed(cands, used, bramble ? mo => (mo.big ? 1.4 : 1) : mo => mo.wt); }
      const sum = sh => cands.reduce((a, mo) => a + (!!mo.sharp === sh ? mo.wt : 0), 0), sumS = sum(true), sumC = sum(false), share = sumS ? (sumC ? (bramble ? 0.5 * (sumS / (sumS + sumC)) + 0.5 * (1 - temper.curl) : 1 - temper.curl) : 1) : 0;      // (Bramble: half the deck's even share, half the stroke's temper - each stroke keeps its curled or sharp character, and no structure is starved)
      let pickAt = rnd(), motif = cands[cands.length - 1];
      for (const mo of cands) { const p = mo.sharp ? share * mo.wt / sumS : (1 - share) * mo.wt / sumC; if (pickAt < p) { motif = mo; break; } pickAt -= p; }
      // (a free end of the stroke is not one of these places: the stem curls over there - a crozier, below)
      if (!q.end) { placed.push({ id: motif.id, p: B.p.slice() }); noteDealt(spire ? 'spire.motifs' : 'bramble.motifs', (spire ? SPIRE_MOTIFS : SIGIL_MOTIFS).findIndex(mo => mo.id === motif.id)); }
      // (Spire: a stroke whose end was drawn curving ends in an arc carrying the curve on into a hook; a straight end
      //  is a needle - user: "make it easier to do arcing endings")
      if (q.end) motif = spire ? (Math.abs(endTurn(q.s)) > rad(12) ? 'arcend' : 'tip') : 'crozier'; else { motif = motif.id; recent.push(motif); if (recent.length > 2) recent.shift(); motifs.push(motif); }
      const way = f => { const tt = [B.T[0] * f, B.T[1] * f]; return { tt, sg: tt[0] * B.N[1] - tt[1] * B.N[0] >= 0 ? 1 : -1 }; };
      const half = h => { let a = 0; for (let i = 1; i <= Math.floor(h.m / 2); i++) a += Math.abs(Math.asin(clamp(h.D[i - 1][0] * h.D[i][1] - h.D[i - 1][1] * h.D[i][0], -1, 1))); return a * 180 / Math.PI; };
      // a sharp arc: a long open crescent, bent evenly, that runs out to a needle point
      const arcOf = (lenMul, ftMul, more) => {
        const adeg = 55 + 55 * rnd(), ft = (0.5 + 0.08 * rnd()) * Math.min(U, 1.3 * w) * zs * (0.75 + 0.25 * scale) * ftMul;
        return on(B, 'arc', 'arc', turnBy(t0, sgn * rad(20 + 14 * rnd())), Math.max(13.5 * ft, (7 + 3.5 * rnd()) * U * zs * scale) * lenMul, ft, sgn * rad(adeg), more);
      };
      // a curled hook, wound as far round as the temper is tight (f: forward or back along the stem; sc: its size; lean: how far off the stem it leaves)
      const hookOf = (f, sc, lean, more) => {
        const { tt, sg } = way(f), hd = mix(165, 265, temper.tight) + 40 * rnd(), R = (4.6 + 2.4 * rnd()) * U * zs * sc * mix(1.12, 0.92, temper.tight), hl = R * rad(hd) * mix(0.95, 0.8, temper.tight);
        const h = on(B, 'curl', 'curl', turnBy(tt, sg * rad(lean + 14 * rnd())), hl, (0.54 + 0.08 * rnd()) * Math.min(U, 1.3 * w) * zs * clamp(sc / scale, 0.5, 1), sg * rad(hd), { turnFirstHalf: 0, wind: mix(3, 6, temper.tight), ...more });
        if (h.part) h.part.turnFirstHalf = half(h);
        return { h, hl, hd, sg };
      };
      const named = h => { if (h && h.part) h.part.motif = motif; return h; };
      if (motif === 'crozier') {                    // the stem's own end: it carries on the way it was going and curls over, a smaller curl inside
        const c = hookOf(q.s < total / 2 ? -1 : 1, 1.15 * Math.max(scale, 0.8), 2, { crozier: true }), h = named(c.h);
        if (h.part) { const i = Math.round(0.2 * h.m); spike('curl', 'curl', h.A[i], turnBy(h.D[i], c.sg * rad(14)), 0.5 * c.hl, 0.8 * h.part.prof[Math.round(0.3 * (h.part.prof.length - 1))], c.sg * rad(c.hd + 20), { nested: true }); }
        return h;
      }
      if (motif === 'bud') return named(on(B, 'bud', 'arc', turnBy(t0, sgn * rad(13 + 8 * rnd())), (7 + 2 * rnd()) * U * zs, (0.48 + 0.06 * rnd()) * Math.min(U, 1.3 * w) * zs, sgn * rad(16 + 8 * rnd()), { shape: 'leaf', bare: true }));
      if (motif === 'finial') {
        const sp = named(on(B, 'spear', 'arc', turnBy(t0, sgn * rad(58 + 22 * rnd())), (7 + 3 * rnd()) * U * zs * Math.max(scale, 0.75), 0.36 * Math.min(U, 1.3 * w) * zs, sgn * rad(4 + 6 * rnd()), { shape: 'blade', bare: true }));
        if (sp.part) { const i = Math.round(0.64 * sp.m); for (const sd of [1, -1]) spike('tine', 'arc', sp.A[i], turnBy(sp.D[i], sd * rad(142)), (1.3 + 0.3 * rnd()) * U * zs, Math.max(0.03, 0.75 * sp.prof[i]), -sd * rad(34), { aux: true, bare: true }); }
        return sp;
      }
      if (motif === 'arc') return named(arcOf(1, 1));
      if (motif === 'blade') {
        // The blade (vine reference, left side): 35 to 45 stem-widths long there, about one wide, an even sweep. Here
        // 21 to 32 key sizes, so it is the longest thing on the stroke by far. It leaves the stem at a shallow angle,
        // is full within a quarter of its length and thins all the way to a hairline. Its outer edge is heavy from
        // the root. Half the time a second, shorter blade sets off beside it and runs inside its curve.
        const bdeg = 60 + 40 * rnd(), ft = (0.5 + 0.08 * rnd()) * Math.min(U, 1.3 * w) * zs, bl = Math.max(34 * 2 * ft, (21 + 11 * rnd()) * U * zs * scale), lean = 18 + 12 * rnd();
        const b = named(on(B, 'arc', 'arc', turnBy(t0, sgn * rad(lean)), bl, ft, sgn * rad(bdeg), { shape: 'blade', steps: 72 }));
        if (b.part && rnd() < 0.5) on(B, 'arc', 'arc', turnBy(t0, sgn * rad(lean + 9 + 6 * rnd())), (0.5 + 0.2 * rnd()) * b.part.len, 0.85 * ft, sgn * rad(bdeg * (0.75 + 0.2 * rnd())), { shape: 'blade', steps: 56, aux: true, twin: true });
        return b;
      }
      if (motif === 'whip') return named(arcOf(1.75, 0.62, { whip: true }));
      if (motif === 'spurred') {
        const a = named(arcOf(1, 1));
        if (a.part) { const i = Math.round(0.3 * a.m); spike('spur', 'arc', a.A[i], turnBy(a.D[i], -sgn * rad(38)), 0.24 * a.part.len, 0.55 * a.prof[i], -sgn * rad(30), { aux: true, bare: true }); }
        return a;
      }
      if (motif === 'tuft') {                       // a short stalk, a small curl either side of its tip
        const st0 = named(on(B, 'stalk', 'arc', turnBy(t0, sgn * rad(42 + 18 * rnd())), (4.4 + 1.2 * rnd()) * U * zs, 0.42 * Math.min(U, 1.3 * w) * zs, sgn * rad(14), { bare: true }));
        if (st0.part) { const i = Math.round(0.58 * st0.m); for (const sd of [1, -1]) spike('curl', 'curl', st0.A[i], turnBy(st0.D[i], sd * rad(24)), (4.2 + 0.8 * rnd()) * U * zs, 0.42 * Math.min(U, 1.3 * w) * zs, sd * rad(215 + 30 * rnd()), { aux: true, tuft: true }); }
        return st0;
      }
      if (motif === 'ess') {                        // an S: it leaves the stem steeply, straightens, then curls
        const hd = mix(165, 265, temper.tight) + 40 * rnd(), hl = (4.6 + 2.4 * rnd()) * U * zs * scale * rad(hd) * 0.95;
        return named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(58 + 12 * rnd())), hl, (0.54 + 0.08 * rnd()) * Math.min(U, 1.3 * w) * zs, sgn * rad(hd), { ess: true, wind: mix(3, 6, temper.tight) }));
      }
      // A hairline following one side of a branch, a little way off it (the vine's doubled lines): filled, thin, tapered at both ends.
      const echoOf = (h, sgn2, f0, f1, gap) => {
        if (!h || !h.part) return;
        const sg = sgn2, i0 = Math.round(f0 * h.m), i1 = Math.round(f1 * h.m), P = [], Q = [], hw0 = Math.max(0.012, 0.16 * Math.max(...h.prof));
        for (let i = i0; i <= i1; i++) { const u = (i - i0) / Math.max(1, i1 - i0), o = h.prof[i] + gap * (0.7 + 0.6 * Math.sin(Math.PI * u)), hw = hw0 * Math.pow(Math.sin(Math.PI * u), 0.6), nx = -h.D[i][1] * sg, ny = h.D[i][0] * sg;
          P.push([h.A[i][0] + nx * (o - hw), h.A[i][1] + ny * (o - hw)]); Q.push([h.A[i][0] + nx * (o + hw), h.A[i][1] + ny * (o + hw)]); }
        add('hair', '', P.concat(Q.reverse()), false);
      };
      const ft0 = (0.54 + 0.08 * rnd()) * Math.min(U, 1.3 * w) * zs;
      const bead = (c, r) => { const P = [], k = 12, a0 = rnd() * 6.28; for (let i = 0; i < k; i++) { const a = a0 + 6.28 * i / k, rr = r * (0.9 + 0.2 * rnd()); P.push([c[0] + Math.cos(a) * rr, c[1] - Math.sin(a) * rr]); } add('bead', '', P, false); };      // a round dot of ink (wound like every ink outline)
      // the eye of a curl: the centre of the circle through three points on its last stretch, and that circle's radius
      const eyeOf = h => { const a = h.A[Math.round(0.62 * h.m)], b = h.A[Math.round(0.81 * h.m)], c = h.A[h.m], d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
        if (Math.abs(d) < 1e-9) return null; const A2 = a[0] * a[0] + a[1] * a[1], B2 = b[0] * b[0] + b[1] * b[1], C2 = c[0] * c[0] + c[1] * c[1];
        const x = (A2 * (b[1] - c[1]) + B2 * (c[1] - a[1]) + C2 * (a[1] - b[1])) / d, y = (A2 * (c[0] - b[0]) + B2 * (a[0] - c[0]) + C2 * (b[0] - a[0])) / d; return { c: [x, y], r: Math.hypot(a[0] - x, a[1] - y) }; };
      if (spire) {
        // Spire's long structures (the barbed needle, harpoon, steeple, canopy, flick, a sparkle's long arm) are many
        // units long, so at heavier brushes they ran the length of their stroke - a comb or a straight line across the
        // letter (user: "fix Spire", after "certain brush thickness threshold makes the strokes extremely huge"). At
        // brush 0.1, where the reference is matched, the biggest reach about a third of the stroke: no structure may
        // reach further than that from its foot. One that would is drawn smaller, whole, about its foot, so its shape
        // is kept. (Swags, garlands and chains run along the stem between two places: they are left as they are.)
        spireTube = !['crescent', 'cradle', 'harpoon', 'tip'].includes(motif);
        const n0 = parts.length, c0 = caps.length, res = spireMotif(motif, B, t0, sgn, scale, ft0, bead, named, zs, on);
        if (!['swag', 'garland', 'chain'].includes(motif)) {
          const o = B.p, cap = 0.36 * total; let far = 0;
          for (let i = n0; i < parts.length; i++) for (const q of parts[i].poly) far = Math.max(far, Math.hypot(q[0] - o[0], q[1] - o[1]));
          if (far > cap) {
            const f = cap / far, sc = q => Array.isArray(q) && q.length === 2 && typeof q[0] === 'number' ? [o[0] + (q[0] - o[0]) * f, o[1] + (q[1] - o[1]) * f] : q;
            for (let i = n0; i < parts.length; i++) { const p = parts[i]; p.poly = p.poly.map(sc); if (p.root) p.root = sc(p.root); if (p.tip) p.tip = sc(p.tip); if (p.len) p.len *= f; if (p.prof) p.prof = p.prof.map(v => v * f); }
            for (let i = c0; i < caps.length; i++) { const c = caps[i], a = sc([c.ax, c.ay]), b = sc([c.bx, c.by]); caps[i] = { ...c, ax: a[0], ay: a[1], bx: b[0], by: b[1], ar: c.ar * f, br: c.br * f }; }
            if (res && Array.isArray(res.A)) res.A = res.A.map(sc);
          }
        }
        spireTube = false;
        return res;
      }
      if (motif === 'spiral') {                     // close-up 'spiral': wound past a full turn, round and even, a hairline under its outside
        const hd = 390 + 60 * rnd(), R = (4.4 + 1.0 * rnd()) * U * zs * Math.max(scale, 0.8), hl = R * rad(hd) * 0.75;
        const h = named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(22 + 12 * rnd())), hl, 0.9 * ft0, sgn * rad(hd), { spiral: true }));
        echoOf(h, sgn >= 0 ? -1 : 1, 0.04, 0.42, 0.9 * ft0);      // (the outside: the side the heavy edge is on)
        if (h.part) { const i = h.m; spike('tine', 'arc', h.A[i], turnBy(h.D[i], -sgn * rad(30)), (1.2 + 0.4 * rnd()) * U * zs, 0.5 * h.prof[Math.round(0.9 * h.m)] + 0.02, -sgn * rad(40), { aux: true, bare: true }); }      // its inner end flicks open
        return h;
      }
      if (motif === 'crook') {                      // close-up 'tallC': a tall stalk that leaves steeply and curls over only at the top
        const hd = 200 + 50 * rnd(), hl = (14 + 4 * rnd()) * U * zs * Math.max(scale, 0.8);
        return named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(30 + 10 * rnd())), hl, 0.8 * ft0, sgn * rad(hd), { crook: true, wind: 13, shape: 'crook' }));
      }
      if (motif === 'bracket') {                    // close-up 'bracket': short, fat, solid; a bead just under its foot
        const h = named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(34 + 12 * rnd())), (8.5 + 1.5 * rnd()) * U * zs * Math.max(scale, 0.8), 1.45 * ft0, sgn * rad(215 + 30 * rnd()), { bracket: true, wind: 2.5 }));
        if (h.part) {
          const i0 = Math.round(0.4 * h.m), P = [], Q = [];      // (the foot stays open: only the curl is solid)
          for (let i = i0; i <= h.m; i++) { const hw = h.prof[i]; P.push([h.A[i][0] - h.D[i][1] * hw, h.A[i][1] + h.D[i][0] * hw]); Q.push([h.A[i][0] + h.D[i][1] * hw, h.A[i][1] - h.D[i][0] * hw]); }
          add('drop', '', P.concat(Q.reverse()), false);
          bead([B.p[0] - t0[0] * 2.2 * ft0 + B.N[0] * 1.6 * ft0, B.p[1] - t0[1] * 2.2 * ft0 + B.N[1] * 1.6 * ft0], 0.75 * ft0);
        }
        return h;
      }
      if (motif === 'pendant') {                    // close-up 'pendant': a straight spear off the stem; at its root and again halfway, a mirrored pair of small curls turns out and back
        const sp = named(on(B, 'spear', 'arc', turnBy(B.N, (rnd() - 0.5) * rad(16)), (15 + 3 * rnd()) * U * zs * Math.max(scale, 0.8), 0.46 * Math.min(U, 1.3 * w) * zs, (rnd() - 0.5) * rad(6), { shape: 'blade', bare: true }));
        if (sp.part) for (const [f, sz] of [[0.14, 0.8], [0.42, 1]]) { const i = Math.round(f * sp.m), cl = clamp(0.5 * sp.part.len, 4 * U * zs, 8 * U * zs) * sz; for (const sd of [1, -1]) spike('curl', 'curl', sp.A[i], turnBy(sp.D[i], sd * rad(70)), cl, Math.min(0.45 * ft0, 0.075 * cl), sd * rad(265 + 25 * rnd()), { aux: true, pendant: true, wind: 6 }); }      // (turning away from the spear: out, back, and round)
        return sp;
      }
      if (motif === 'fleur') {                      // close-up 'fleur': a short stalk; two curls turn out from its tip, a bead between them, a small point carrying on
        const st0 = named(on(B, 'stalk', 'arc', turnBy(t0, sgn * rad(55 + 15 * rnd())), (5.2 + 1 * rnd()) * U * zs, 0.34 * Math.min(U, 1.3 * w) * zs, sgn * rad(10), { bare: true }));
        if (st0.part) {
          const tip = st0.A[st0.m], d = st0.D[st0.m];
          for (const sd of [1, -1]) spike('curl', 'curl', tip, turnBy(d, sd * rad(28)), (5.4 + 0.8 * rnd()) * U * zs, 0.4 * ft0, sd * rad(275 + 25 * rnd()), { aux: true, fleur: true, wind: 6 });
          bead([tip[0] + d[0] * 1.1 * ft0, tip[1] + d[1] * 1.1 * ft0], 0.7 * ft0);
          spike('tine', 'arc', [tip[0] + d[0] * 1.6 * ft0, tip[1] + d[1] * 1.6 * ft0], d, (1.5 + 0.4 * rnd()) * U * zs, 0.3 * ft0, 0, { aux: true, bare: true });
        }
        return st0;
      }
      if (motif === 'echo') {                       // close-up 'echo': a tall open arc, its tip just turning in, two hairlines following its back
        const hd = 150 + 40 * rnd(), h = named(on(B, 'curl', 'curl', turnBy(t0, sgn * rad(30 + 12 * rnd())), (13 + 3 * rnd()) * U * zs * Math.max(scale, 0.8), ft0, sgn * rad(hd), { echo: true, wind: 3.5 }));
        const out = sgn >= 0 ? -1 : 1; echoOf(h, out, 0.1, 0.78, 0.9 * ft0); echoOf(h, out, 0.22, 0.62, 2.1 * ft0);
        return h;
      }
      const first = hookOf(fwd, scale, 16), r = named(first.h), len = first.hl, deg = first.hd;
      if (motif === 'beaded' && r.part) {           // a bead sitting in the curl: at the middle of its last third
        const e = eyeOf(r); if (e) bead(e.c, clamp(0.38 * e.r, 0.6 * ft0, 1.4 * ft0));
      }
      if (motif === 'fan' && r.part) { hookOf(fwd, 0.66 * scale, 36, { aux: true, fan: true }); hookOf(fwd, 0.44 * scale, 58, { aux: true, fan: true }); }
      if (motif === 'pair' && r.part) hookOf(-fwd, 0.82 * scale, 16, { aux: true, pair: true });
      if (motif === 'comb' && r.part) for (let k = 0, nt = 2 + (rnd() < 0.5 ? 1 : 0); k < nt; k++) {      // short teeth on the stem just behind the hook's foot, leaning the hook's way, each shorter than the last
        const P = stand(clamp(q.s - fwd * (0.55 + 0.5 * k) * w, 0, total), B.sg);
        spike('tine', 'arc', P.p, turnBy(B.N, -sgn * rad(24)), (1.7 - 0.4 * k) * U * zs, 0.2 * Math.min(U, 1.3 * w) * zs, sgn * rad(26), { aux: true, bare: true });
      }
      if (motif === 'drop' && r.part) {             // the curled tip, filled
        const i0 = Math.round(0.78 * r.m), P = [], Q = [];
        for (let i = i0; i <= r.m; i++) { const hw = r.prof[i]; P.push([r.A[i][0] - r.D[i][1] * hw, r.A[i][1] + r.D[i][0] * hw]); Q.push([r.A[i][0] + r.D[i][1] * hw, r.A[i][1] - r.D[i][0] * hw]); }
        add('drop', '', P.concat(Q.reverse()), false);
      }
      if (r.part && motif === 'nested') { const i = Math.round(0.2 * r.m); spike('curl', 'curl', r.A[i], turnBy(r.D[i], sgn * rad(14)), 0.52 * len, 0.8 * r.part.prof[Math.round(0.3 * (r.part.prof.length - 1))], sgn * rad(deg + 20), { nested: true }); }
      // a sprig: now and then a small hook forks off the back of a big one and curls the other way
      else if (r.part && motif === 'forked') { const i = Math.round(0.34 * r.m); spike('curl', 'curl', r.A[i], turnBy(r.D[i], -sgn * rad(20)), 0.34 * len, 0.62 * r.part.prof[Math.round(0.34 * (r.part.prof.length - 1))], -sgn * rad(170 + 40 * rnd()), { sprig: true }); }
      return r;
    };
    if (q.hand) { /* the long one was drawn by hand */ }
    else if (rnd() < vine) main = scroll(O, ldir, q.size);
    else if (rnd() < (q.end ? 0.8 : 0.55)) {
      main = on(O, 'spike', 'needle', ldir, 1.2 * Lk, foot, (rnd() < 0.5 ? 1 : -1) * rad(8 + 12 * rnd()));
      const r = rnd(), m = main.m;
      if (main.part && r < 0.4) for (const u of [0.3 + 0.1 * rnd(), 0.52 + 0.12 * rnd()]) {        // small barbs along it, leaning toward the tip
        const i = Math.round(u * m), sg = rnd() < 0.5 ? 1 : -1;
        if (i < main.part.prof.length - 2) spike('barb', 'barb', main.A[i], turnBy(main.D[i], sg * rad(48 + 16 * rnd())), (0.45 + 0.3 * rnd()) * w * Math.min(1, Lk / (3 * w)), Math.max(0.03, 0.11 * w), 0);
      } else if (main.part && r < 0.55 && Math.round(0.66 * m) < main.part.prof.length - 2) {      // a fork near the tip
        const i = Math.round(0.66 * m);
        spike('barb', 'barb', main.A[i], turnBy(main.D[i], (rnd() < 0.5 ? 1 : -1) * rad(20 + 8 * rnd())), 0.42 * Lk, Math.max(0.03, main.prof[i] * 1.1), 0);
      }
    } else {
      main = horn(O, ldir, 0.9 * Lk, 0.95 * foot, 45, 78);
      if (w >= 0.45 && main.part && rnd() < 0.25) {  // now and then, a bean of white in a horn's base
        const i0 = Math.round(0.2 * main.m), i1 = Math.round(0.42 * main.m), P = [], Q = [];
        for (let i = i0; i <= i1; i++) { const u = (i - i0) / (i1 - i0), hh = 0.42 * main.prof[i] * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 2.4)), 1 / 2.4); P.push([main.A[i][0] - main.D[i][1] * hh, main.A[i][1] + main.D[i][0] * hh]); Q.push([main.A[i][0] + main.D[i][1] * hh, main.A[i][1] - main.D[i][0] * hh]); }
        add('bean', '', P.concat(Q.reverse()), true);
      }
    }
    // the inside: a pair of prongs side by side with a slot between, or one shorter spike (a vine keeps its inside clean)
    if (rnd() < vine) { /* nothing */ }
    else if (!q.end && rnd() < 0.4) {
      const off = 0.34 * w * zs, lean = (rnd() - 0.5) * rad(26), made = [];
      [[-off, 0.3], [off, 0.24]].forEach(([sh, share]) => made.push(spike('spike', 'prong', stand(clamp(q.s + sh, 0, total), -out).p, turnBy(I.N, lean), share * Lk, 0.17 * w * zs, 0)));
      if (made.some(r => !r.part)) for (const r of made) if (r.part) parts.splice(parts.indexOf(r.part), 1);      // prongs come in pairs or not at all
    } else on(I, 'spike', rnd() < 0.5 ? 'barb' : 'needle', turnBy(I.N, (rnd() - 0.5) * rad(24)), (0.22 + 0.12 * rnd()) * Lk, 0.5 * foot, (rnd() - 0.5) * rad(20));      // (the long spikes are all on the outside)
    // two small ones aslant, either side of the long one
    if (amount >= 0.3) for (const sg of [1, -1]) {
      const B = stand(clamp(q.s + sg * out * 0.45 * w * zs, 0, total), out), dir = turnBy(O.N, sg * rad(34 + 16 * rnd()));
      if (rnd() < vine) { /* a vine throws one hook at a place and nothing beside it */ }
      else if (rnd() < 0.55) on(B, 'spike', 'barb', dir, 0.34 * Lk, 0.3 * foot + 0.1 * w * zs, 0);
      else horn(B, dir, 0.5 * Lk, 0.6 * foot, 42, 70);
    }
    // webbing: neighbouring spikes on a rail are joined low down by a skin of ink with a hollow edge, so the gap
    // between them is a round-bottomed bay; the outermost ones run down onto the rail the same way
    for (const sg of [1, -1]) {
      const row = feet.filter(f => f.sg === sg).sort((a, b) => a.s - b.s);
      const up = f => { const r = Math.min(0.42 * f.len, 0.8 * w * zs); return [f.p[0] + f.dir[0] * r, f.p[1] + f.dir[1] * r]; };
      const skin = (p0, a, ctrl, b, p1) => { const P = [p0, a]; for (let k = 1; k < 10; k++) { const u = k / 10, m = 1 - u; P.push([m * m * a[0] + 2 * m * u * ctrl[0] + u * u * b[0], m * m * a[1] + 2 * m * u * ctrl[1] + u * u * b[1]]); } P.push(b, p1); add('web', '', P, false); };
      for (let k = 0; k + 1 < row.length; k++) {
        const A = row[k], Bq = row[k + 1], mid = [(A.p[0] + Bq.p[0]) / 2, (A.p[1] + Bq.p[1]) / 2], Bm = stand((A.s + Bq.s) / 2, sg);
        if (Math.hypot(A.p[0] - Bq.p[0], A.p[1] - Bq.p[1]) < 0.05 * w) continue;
        skin(A.p, up(A), [mid[0] + Bm.N[0] * 0.14 * w, mid[1] + Bm.N[1] * 0.14 * w], up(Bq), Bq.p);
      }
      if (row.length) for (const [f, dirS] of [[row[0], -1], [row[row.length - 1], 1]]) {
        const E = stand(clamp(f.s + dirS * (0.75 + 0.3 * rnd()) * w * zs, 0, total), sg);
        skin(f.p, up(f), [(f.p[0] + E.p[0]) / 2 + E.N[0] * 0.1 * w, (f.p[1] + E.p[1]) / 2 + E.N[1] * 0.1 * w], E.p, E.p);
      }
    }
    // small teeth crowding round the knot
    for (let k = 0, cnt = Math.round((2 + Math.floor(rnd() * 3)) * (1 - vine)); k < cnt; k++) {
      const s = clamp(q.s + (rnd() - 0.5) * 2.6 * w * zs, 0.3 * w, total - 0.3 * w), sg = rnd() < 0.5 ? 1 : -1, B = stand(s, sg);
      if (hushed(s) || feet.some(f => f.sg === sg && Math.abs(f.s - s) < 0.22 * w)) continue;
      if (spike('tooth', 'barb', B.p, turnBy(B.N, (rnd() - 0.5) * rad(50)), (0.3 + 0.4 * rnd()) * w * zs, (0.13 + 0.06 * rnd()) * w * zs, 0).part) layRail(B.s, B.sg, 0.7 * w);
    }
    // grain: flecks out beside the long spike
    if (grain > 0 && !pen && main && main.part) for (let i = 0, nf = Math.round((2 + 3 * rnd()) * grain / 0.6); i < nf; i++) {      // (an outlined stroke gets its grain from the pen, not from specks)
      const a = main.A[Math.floor((0.35 + 0.6 * rnd()) * main.m)], o = turnBy([1, 0], rnd() * 6.28), d = (0.14 + 0.3 * rnd()) * w;
      blob('fleck', [a[0] + o[0] * d, a[1] + o[1] * d], (0.015 + 0.03 * rnd()) * K, false);
    }
    // small teeth along the rails on the way to the next knot
    const nx = knots[qi + 1];
    if (nx) for (let k = 0, cnt = Math.max(1, Math.round((nx.s - q.s) / (1.3 * w))); k < cnt; k++) {
      const s = mix(q.s, nx.s, (k + 0.3 + 0.4 * rnd()) / cnt), sg = (k + qi) % 2 ? 1 : -1, B = stand(s, sg), zz = env(s);
      if (rnd() < 0.97 * vine || Math.abs(s - q.s) < 0.7 * w || Math.abs(s - nx.s) < 0.7 * w || notches.some(nq => nq.side === sg && Math.abs(nq.s - s) < 0.25 * w)) continue;
      spike('nub', 'barb', B.p, turnBy(B.N, (rnd() - 0.5) * rad(36)), (0.55 + 0.6 * rnd()) * w * Math.max(zz, 0.5), (0.2 + 0.08 * rnd()) * w * Math.max(zz, 0.5), 0);
    }
  });
  // Bramble: the web to the stroke alongside. Each bridge is waisted - wide where it stands on a stroke, thin in the
  // middle - so the gaps between bridges are lobes. Heavy ink: fat, bowed bridges. Fine ink: straight threads, and a
  // finial carrying each one on past the other stroke.
  // (Measured on the sword, in body-widths: a strand is about 0.75 at its waist and more than double that where it
  // stands on a rim; a cell carries 1 to 3 small hooked cusps; needles 5 to 10 long radiate from the strands' feet
  // out past the rims. Fine ink (a vine) gets the same net, lighter.)
  const web = (opts && opts.bridges) || [];
  web.forEach((br, bi) => {
    const L = Math.hypot(br.b[0] - br.a[0], br.b[1] - br.a[1]);
    if (L < 1.6 * w) return;
    // A web is fine work: its strands, needles and fibres take the weight of the THINNER of the two strokes it joins
    // (a heavy spine webbed to a fine stroke must not throw strands as fat as itself).
    const wm = Math.min(w, br.wb);
    const dir = [(br.b[0] - br.a[0]) / L, (br.b[1] - br.a[1]) / L], a = [br.a[0] + dir[0] * 0.3 * w, br.a[1] + dir[1] * 0.3 * w], b = [br.b[0] - dir[0] * 0.3 * br.wb, br.b[1] - dir[1] * 0.3 * br.wb];
    const bow = 0.12 * L * (rnd() < 0.5 ? 1 : -1), c = [(a[0] + b[0]) / 2 - dir[1] * bow, (a[1] + b[1]) / 2 + dir[0] * bow], waist = wm * mix(0.55, 0.45, fineWeb) * (0.85 + 0.3 * rnd()), m = 22,      /* half the strand's waist: a strand is about as thick as the rims it joins */ Lp = [], Rp = [], prof = [], ctr = [], k0 = rnd() * 1000;
    for (let i = 0; i <= m; i++) {
      const u = i / m, v = 1 - u, p = [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]];
      const tx = 2 * v * (c[0] - a[0]) + 2 * u * (b[0] - c[0]), ty = 2 * v * (c[1] - a[1]) + 2 * u * (b[1] - c[1]), tl = Math.hypot(tx, ty) || 1;
      const hw = waist * (1 + 2.3 * Math.pow(Math.abs(2 * u - 1), 2.4)) * (1 + 0.06 * (grain / 0.6) * noise(k0 + u * L / (0.1 * w)));      // flares onto the rims: the junction's solid core
      prof.push(hw); ctr.push(p);
      Lp.push([p[0] - ty / tl * hw, p[1] + tx / tl * hw]); Rp.push([p[0] + ty / tl * hw, p[1] - tx / tl * hw]);
    }
    add('bridge', '', Lp.concat(Rp.reverse()), false, { prof, len: L });
    // melted into both rims: soft ink along each end of the strand, the rail it stands on, and the near edge of the other rim
    for (let i = 0; i < m; i++) if (i < 0.3 * m || i >= 0.7 * m) lay(ctr[i], prof[i], ctr[i + 1], prof[i + 1]);
    { const sa = sOf(br.a), ia = idx(sa), sg = (dir[0] * -T[ia][1] + dir[1] * T[ia][0]) >= 0 ? 1 : -1; layRail(sa, sg, 1.5 * w);
      const px = -dir[1], py = dir[0], cx = br.b[0] - dir[0] * 0.365 * br.wb, cy = br.b[1] - dir[1] * 0.365 * br.wb, sp = 1.5 * w;
      for (let k = -3; k < 3; k++) lay([cx + px * sp * k / 3, cy + py * sp * k / 3], 0.135 * br.wb, [cx + px * sp * (k + 1) / 3, cy + py * sp * (k + 1) / 3], 0.135 * br.wb); }
    // The junction: round that core each corner is filled with a fan of fine fibres, stretched from a little way up
    // the strand down onto the rim, slivers of white between them (the sword's webbed, streaked corners).
    { const perp = [-dir[1], dir[0]], pv = web[bi - 1], nv = web[bi + 1];
      const sgn = nv ? ((nv.a[0] - br.a[0]) * perp[0] + (nv.a[1] - br.a[1]) * perp[1] >= 0 ? 1 : -1) : pv ? ((pv.a[0] - br.a[0]) * perp[0] + (pv.a[1] - br.a[1]) * perp[1] >= 0 ? -1 : 1) : 1;      // which way along the rim the next strand lies
      const gapTo = (o, key) => o && o.j === br.j ? Math.hypot(o[key][0] - br[key][0], o[key][1] - br[key][1]) : 0;
      const fan = (F, d, ww, key) => { for (const sd of [1, -1]) {
        const cellLen = gapTo(sd === sgn ? nv : pv, key), nf = 3 + Math.floor(rnd() * 3);      /* three to five, as in the close-up */
        for (let k = 1; k <= nf; k++) {
          const u = (0.9 + 0.62 * k + 0.3 * rnd()) * wm, v = (1.25 + 0.75 * k + 0.35 * rnd()) * wm;
          if (u > 0.42 * L || (cellLen && v > 0.42 * cellLen)) continue;
          const bowed = cellLen ? sigilScallop(cellLen, ww) * Math.pow(Math.max(0, Math.sin(Math.PI * v / cellLen)), 0.8) : 0;      // the rim has swung out by this much where the fibre lands
          const p0 = [F[0] + d[0] * u + perp[0] * sd * waist * 0.6, F[1] + d[1] * u + perp[1] * sd * waist * 0.6];
          const p1 = [F[0] + perp[0] * sd * v - d[0] * (bowed - 0.12 * ww), F[1] + perp[1] * sd * v - d[1] * (bowed - 0.12 * ww)];
          const cq = [F[0] + d[0] * (0.3 * u - 0.5 * bowed) + perp[0] * sd * 0.32 * v, F[1] + d[1] * (0.3 * u - 0.5 * bowed) + perp[1] * sd * 0.32 * v];
          const hair = Math.max(0.012, (0.04 + 0.035 * rnd()) * K), fl = [], fr = [], fp = [];
          for (let i = 0; i <= 10; i++) {
            const t1 = i / 10, t0 = 1 - t1, p = [t0 * t0 * p0[0] + 2 * t0 * t1 * cq[0] + t1 * t1 * p1[0], t0 * t0 * p0[1] + 2 * t0 * t1 * cq[1] + t1 * t1 * p1[1]];
            const tx = 2 * t0 * (cq[0] - p0[0]) + 2 * t1 * (p1[0] - cq[0]), ty = 2 * t0 * (cq[1] - p0[1]) + 2 * t1 * (p1[1] - cq[1]), tl = Math.hypot(tx, ty) || 1, hw = hair * (0.4 + 0.6 * Math.sin(Math.PI * t1));
            fp.push(hw); fl.push([p[0] - ty / tl * hw, p[1] + tx / tl * hw]); fr.push([p[0] + ty / tl * hw, p[1] - tx / tl * hw]);
          }
          add('fibre', '', fl.concat(fr.reverse()), false, { prof: fp, from: p0, to: p1 });
        }
      } };
      fan(br.a, dir, w, 'a');
      fan(br.b, [-dir[0], -dir[1]], br.wb, 'b');
    }
    // needles radiating from the strand's feet, out past each rim
    const ray = (p0, d, lo, hi) => spike('ray', 'needle', p0, turnBy(d, (rnd() - 0.5) * rad(34)), (lo + (hi - lo) * rnd()) * wm, mix(0.5, 0.42, fineWeb) * wm, (rnd() - 0.5) * rad(24));
    ray([br.b[0] + dir[0] * 0.3 * br.wb, br.b[1] + dir[1] * 0.3 * br.wb], dir, 9, 16);
    if (rnd() < 0.5) ray([br.b[0] + dir[0] * 0.3 * br.wb, br.b[1] + dir[1] * 0.3 * br.wb], dir, 7, 12);
    if (rnd() < 0.7) ray([br.a[0] - dir[0] * 0.3 * w, br.a[1] - dir[1] * 0.3 * w], [-dir[0], -dir[1]], 7, 13);
    // Cusps: the cell beyond this strand is cloud-shaped. Short points of ink stand on both rims, each about as wide
    // at its foot as it is long and hollow-sided (the measured needle taper), so the rim between two of them is a
    // scooped arc. Sometimes one more stands on the strand itself.
    const cell = br.cell || [];
    if (cell.length) {
      // (a cusp is sized by its cell, not by the line: about a fifth of the way across, and nearly as wide at the foot)
      const cusp = (p0, into, across) => { const len = (0.22 + 0.15 * rnd()) * across; return spike('cusp', 'needle', p0, turnBy(into, (rnd() - 0.5) * rad(44)), len, (0.3 + 0.1 * rnd()) * len, (rnd() < 0.5 ? 1 : -1) * rad(35 + 60 * rnd())); };      // and it hooks over
      const nxt = web[bi + 1], lenA = nxt ? Math.hypot(nxt.a[0] - br.a[0], nxt.a[1] - br.a[1]) : 0, lenB = nxt ? Math.hypot(nxt.b[0] - br.b[0], nxt.b[1] - br.b[1]) : 0;
      const pick = cell.length >= 3 ? [[0, 2], [1]] : [[0], [cell.length - 1]], flip = rnd() < 0.5;      // two on one rim and one on the other, or one each
      for (const side of [0, 1]) for (const ci of pick[flip ? 1 - side : side]) {
        const c = cell[ci], onA = side === 0, from = onA ? c.a : c.b, to = onA ? c.b : c.a, d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, into = [(to[0] - from[0]) / d, (to[1] - from[1]) / d], ww = onA ? w : br.wb;
        if (rnd() < 0.12) continue;                  // (now and then a rim is left bare)
        const u = cell.length >= 3 ? [0.3, 0.5, 0.7][ci] : 0.5, bowed = sigilScallop(onA ? lenA : lenB, ww) * Math.pow(Math.sin(Math.PI * u), 0.8);      // the rim has swung out by this much here
        cusp([from[0] + into[0] * (0.3 * ww - bowed), from[1] + into[1] * (0.3 * ww - bowed)], into, d + bowed);
      }
      const nx = web[bi + 1];
      if (nx && rnd() < 0.45) { const al = [nx.a[0] - br.a[0], nx.a[1] - br.a[1]], ll = Math.hypot(al[0], al[1]) || 1, t0 = 0.35 + 0.3 * rnd(); spike('cusp', 'needle', [mix(a[0], b[0], t0) + al[0] / ll * waist * 0.6, mix(a[1], b[1], t0) + al[1] / ll * waist * 0.6], turnBy([al[0] / ll, al[1] / ll], (rnd() - 0.5) * rad(50)), (1.2 + 0.8 * rnd()) * w, 0.6 * w, (rnd() - 0.5) * rad(40)); }
    }
  });
  // pinholes: a speck of white in some of the rungs
  for (let k = 1; k < holes.length; k++) {
    const gapS = holes[k][0] - holes[k - 1][1];
    if (gapS < 0.18 * w || gapS > 0.6 * w || rnd() > 0.5) continue;
    const i = idx((holes[k][0] + holes[k - 1][1]) / 2), o = (rnd() - 0.5) * 0.5 * half[i], N = [-T[i][1], T[i][0]];
    blob('pin', [C[i][0] + N[0] * o, C[i][1] + N[1] * o], Math.min(0.035 * w, 0.2 * gapS), true);
  }
  // The crest: the ornament at the middle of the vine reference, part for part (see the inventory in the tests).
  // It is laid out in a frame at the crossing: 'd' runs along the upright toward its long end ("down" in the
  // reference; negative is up the short side), 'off' is the distance out from the upright, both in key sizes.
  // A direction is an angle from "down" turning outward: 0 down, 90 straight out, 180 up. A positive sweep turns the
  // same way (down -> out -> up), a negative one the other. Every piece is made twice from the same numbers, once
  // each side, so the two halves mirror each other exactly. Pieces keep their places (they do not give way).
  for (const c of crests) {
    // (measured against the stem's width the reference ornament is big - its gable is 15 to 24 widths across. The layout
    //  below was first set at 0.7 of that and came out cramped under the pen; 'u' is 1.35 key sizes, the lines stay key-sized)
    const u = 1.35 * c.u, ft = 0.5 * Math.min(U, 1.3 * w) * (c.u / U), i = idx(c.sc), A = [T[i][0] * c.fw, T[i][1] * c.fw], O = C[i];
    const at = (d, off, sg) => [O[0] + A[0] * d * u - A[1] * sg * off * u, O[1] + A[1] * d * u + A[0] * sg * off * u];
    const put = (name, role, type, d, off, ang, len, foot, deg, more) => [1, -1].map(sg => spike(role, type, at(d, off, sg), turnBy(A, sg * rad(ang)), len * u, foot, sg * rad(deg), { crest: name, aux: true, side: sg, free: true, ...more }));
    const dot = (name, d, off, sg, rx, ry, hole) => { const P = []; for (let a = 0; a < 12; a++) { const ca = Math.cos(a * 0.5236) * rx * u, sa = Math.sin(a * 0.5236) * ry * u, q = at(d, off, sg); P.push([q[0] + A[0] * sa - A[1] * sg * ca, q[1] + A[1] * sa + A[0] * sg * ca]); } add(name === 'ring' ? 'ring' : 'bead', '', P, false, { crest: name, aux: true, side: sg }); };
    // crown: two small prongs a side on the spear, curving on up it
    put('crown', 'tine', 'arc', -5.9, 0.25, 128, 1.9, 0.42 * ft, 44, { bare: true });
    put('crown', 'tine', 'arc', -5.2, 0.25, 122, 1.3, 0.36 * ft, 40, { bare: true });
    // gable: from under the crown down and out to the bar, a shallow line that curls up only at its end
    put('gable', 'curl', 'curl', -5.0, 0.2, 44, 11.6, 0.9 * ft, 150, { wind: 9 });
    // horns: standing on the bar outside the gable, rising, and leaning in at the top
    put('horn', 'curl', 'curl', -0.15, 8.6, 156, 11, ft, 122, { wind: 5 });      // (measured: 12 stem-widths out, 14 tall, outside the gable's feet at 8)
    // brows: a short arch under the bar
    put('brow', 'brow', 'arc', 0.75, 0.9, 112, 3.0, 0.4 * ft, -62, { bare: true });
    // beads under the bar (a dot, a dash, a dot each side), and a ring on the upright below them
    for (const sg of [1, -1]) { dot('bead', 1.6, 1.5, sg, 0.26, 0.26); dot('bead', 1.45, 2.6, sg, 0.5, 0.17); dot('bead', 1.5, 3.7, sg, 0.22, 0.22); }
    dot('ring', 2.9, 0, 1, 0.55, 0.62);
    // the lyre: out and down from under the bar, curling back in and up; a smaller one nested inside it
    put('lyre', 'curl', 'curl', 1.3, 0.25, 76, 14.5, 1.1 * ft, -236, { wind: 3.2 });
    put('inner', 'curl', 'curl', 2.4, 0.25, 62, 6.2, 0.75 * ft, -230, { wind: 3.2, nested: true });
    // the lens: leaf lines hugging the upright, which make a long lens of it
    put('lens', 'bud', 'arc', 11.2, 0.12, 9, 7.4, 0.5 * ft, -18, { shape: 'leaf', bare: true });
    // the chalice: from low on the upright up and out, tips hooked over; a small curl inside each arm
    put('chalice', 'curl', 'curl', 19.2, 0.2, 153, 12.5, 0.9 * ft, -150, { wind: 4.5 });      // (measured: its arms reach 12 stem-widths out)
    put('cup', 'curl', 'curl', 15.4, 3.0, 176, 2.8, 0.5 * ft, -205, { wind: 3, nested: true });
    // the anchor foot: scrolls curling out and up, their tips solid drops; a tiny pair under them
    for (const an of put('anchor', 'curl', 'curl', 22.2, 0.2, 34, 5.4, 0.8 * ft, 222, { wind: 3.4 })) if (an.part) {
      const i0 = Math.round(0.74 * an.m), P = [], Q = [];
      for (let k = i0; k <= an.m; k++) { const hw = an.prof[k]; P.push([an.A[k][0] - an.D[k][1] * hw, an.A[k][1] + an.D[k][0] * hw]); Q.push([an.A[k][0] + an.D[k][1] * hw, an.A[k][1] - an.D[k][0] * hw]); }
      add('drop', '', P.concat(Q.reverse()), false, { crest: 'drop', aux: true, side: an.part.side });
    }
    put('toe', 'curl', 'curl', 24.6, 0.8, 24, 1.9, 0.45 * ft, 196, { wind: 3, nested: true });
  }
  // where this stroke meets another (they cross, or one runs into the other): both rails are laid soft for a stretch,
  // more softly than a spike's foot, so the two strokes' ink pools in the corners between them
  // (right at the joint the other stroke lies over this one, so the whole width is laid there, holes and all)
  for (const wb of (link && link.webs) || []) {
    const s = wb.f * total; layRail(s, 1, 2.2 * w, SOFTX); layRail(s, -1, 2.2 * w, SOFTX);
    const i0 = idx(s - 0.9 * w), i1 = idx(s + 0.9 * w), hop = Math.max(1, Math.round(0.25 * w / ds));
    for (let i = i0; i + hop <= i1; i += hop) lay(C[i], half[i], C[i + hop], half[i + hop], SOFTX);
  }
  // (the app outlines 'contours' and fills 'solid')
  const path = p => p.poly.map((q, i) => [i ? 'L' : 'M', q[0], q[1]]);
  const filled = p => p.role === 'shade' || p.role === 'drop' || p.role === 'hair' || p.role === 'bead', contours = parts.filter(p => !filled(p)).map(path), solid = parts.filter(filled).map(path);
  return bramble ? { contours, parts, notches, caps, outline: pen, solid, character: vine, temper, motifs, placed } : { contours, parts, notches, caps, outline: pen, solid, character: vine, temper, motifs };
}

// The drawing as one structure. Adds to every link (see linkStrokes), measured at fractions `frac` along the stroke:
//   load   - how much drawing hangs off that point, going outward from the heart of the design
//   budget - the share of thickness handed down to that point: 1 on the main line, less on each side branch
//   room   - distance to the nearest stroke running alongside (not counting strokes it is joined to, near the joint)
//   roomW  - that neighbour's thickness
//   webs   - where this stroke meets another: { f: how far along, s: sine of the angle they meet at, w: the thinner one's thickness }
// Weight classes: a stroke much thinner than the one it touches (a hairline, a fine spur) is decoration. It attaches,
// but it does not load the structure, close loops in it, or squeeze it.
function measureStructure(strokes, links) {
  const S = [];                                   // per stroke: thinned-out points with distance along the stroke
  links.forEach((k, si) => {
    const p = k.pts, pts = [], at = [];
    let run = 0;
    for (let i = 0; i + 1 < p.length; i += 2) {
      if (i) run += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const last = pts[pts.length - 1], final = i + 2 >= p.length;
      if (!last || final || Math.hypot(p[i] - last[0], p[i + 1] - last[1]) >= 0.15) { pts.push([p[i], p[i + 1]]); at.push(run); }
    }
    S.push({ pts, at, total: run, w: strokes[si].w, base: 0, grown: !!strokes[si].grown });
  });
  let N = 0;
  for (const s of S) { s.base = N; N += s.pts.length; }
  const adj = Array.from({ length: N }, () => []);
  const tie = (a, b, len) => { adj[a].push([b, len]); adj[b].push([a, len]); };
  S.forEach(s => { for (let i = 1; i < s.pts.length; i++) tie(s.base + i - 1, s.base + i, s.at[i] - s.at[i - 1]); });
  const contact = S.map(() => new Map()), webs = S.map(() => []);
  const lightPair = (i, j) => S[i].w < 0.4 * S[j].w || S[j].w < 0.4 * S[i].w;
  const heading = (s, k) => {
    const a = s.pts[Math.max(k - 2, 0)], b = s.pts[Math.min(k + 2, s.pts.length - 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const meet = (i, a, j, b) => {
    if (S[i].grown !== S[j].grown) {              // a grown piece on a drawn stroke: the piece knows its joint (so ink can web there); the drawn stroke is untouched
      const g = S[i].grown ? i : j, o = g === i ? j : i, k = g === i ? a : b, da = heading(S[i], a), db = heading(S[j], b);
      if (!contact[g].has(o)) contact[g].set(o, []);
      contact[g].get(o).push(S[g].pts[k]);
      webs[g].push({ f: S[g].total ? S[g].at[k] / S[g].total : 0, s: Math.abs(da[0] * db[1] - da[1] * db[0]), w: Math.min(S[i].w, S[j].w) });
      return;
    }
    if (!contact[i].has(j)) contact[i].set(j, []);
    if (!contact[j].has(i)) contact[j].set(i, []);
    contact[i].get(j).push(S[i].pts[a]); contact[j].get(i).push(S[j].pts[b]);
    if (lightPair(i, j)) return;                  // decoration: attached, but carries and loads nothing
    tie(S[i].base + a, S[j].base + b, 0);
    const da = heading(S[i], a), db = heading(S[j], b), sine = Math.abs(da[0] * db[1] - da[1] * db[0]), wm = Math.min(S[i].w, S[j].w);
    webs[i].push({ f: S[i].total ? S[i].at[a] / S[i].total : 0, s: sine, w: wm });
    webs[j].push({ f: S[j].total ? S[j].at[b] / S[j].total : 0, s: sine, w: wm });
  };
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const A = S[i], Bq = S[j];
    if (A.pts.length < 2 || Bq.pts.length < 2 || (A.grown && Bq.grown)) continue;      // grown pieces do not see each other
    if ((links[i].over && links[i].over.has(j)) || (links[j].over && links[j].over.has(i))) continue;      // one drawn over the other: no joint, no loop
    let best = Infinity, ba = 0, bb = 0;
    const ends = [[0, Infinity, 0], [A.pts.length - 1, Infinity, 0]], endsB = [[0, Infinity, 0], [Bq.pts.length - 1, Infinity, 0]];
    for (let a = 0; a < A.pts.length; a++) for (let b = 0; b < Bq.pts.length; b++) {
      const d = Math.hypot(A.pts[a][0] - Bq.pts[b][0], A.pts[a][1] - Bq.pts[b][1]);
      if (d < best) { best = d; ba = a; bb = b; }
      for (const e of ends) if (a === e[0] && d < e[1]) { e[1] = d; e[2] = b; }
      for (const e of endsB) if (b === e[0] && d < e[1]) { e[1] = d; e[2] = a; }
    }
    let met = false;
    ends.forEach((e, k) => { if (links[i].join[k] && e[1] < Bq.w * 0.6 + 0.16) { meet(i, e[0], j, e[2]); met = true; } });       // an end of A on B
    endsB.forEach((e, k) => { if (links[j].join[k] && e[1] < A.w * 0.6 + 0.16) { meet(i, e[2], j, e[0]); met = true; } });       // an end of B on A
    if (!met && best < 0.3 * Math.min(A.w, Bq.w) + 0.16) meet(i, ba, j, bb);                                                     // they cross
  }
  // A spanning tree of each connected piece, rooted at its heart (the point with the most drawing on BOTH sides).
  const parent = new Int32Array(N), plen = new Float64Array(N), depth = new Int32Array(N), comp = new Int32Array(N), sub = new Float64Array(N);
  let order = [];
  const grow = roots => {
    parent.fill(-1); comp.fill(-1); depth.fill(0); sub.fill(0); order = [];
    let c = 0;
    for (const r of roots) {
      if (comp[r] >= 0) continue;
      const stack = [r];
      comp[r] = c;
      while (stack.length) {
        const v = stack.pop();
        order.push(v);
        for (const [u, len] of adj[v]) if (comp[u] < 0) { comp[u] = c; parent[u] = v; plen[u] = len; depth[u] = depth[v] + 1; stack.push(u); }
      }
      c++;
    }
    for (let k = order.length - 1; k >= 0; k--) { const v = order[k]; if (parent[v] >= 0) sub[parent[v]] += sub[v] + plen[v]; }
    return c;
  };
  const all = Array.from({ length: N }, (_, i) => i);
  const count = grow(all), total = new Float64Array(count), heart = new Int32Array(count).fill(-1), heartScore = new Float64Array(count).fill(-1);
  for (let v = 0; v < N; v++) if (parent[v] < 0) total[comp[v]] = sub[v];
  for (let v = 0; v < N; v++) { const s = Math.min(sub[v], total[comp[v]] - sub[v]); if (s > heartScore[comp[v]]) { heartScore[comp[v]] = s; heart[comp[v]] = v; } }
  grow(Array.from(heart).concat(all));
  const load = Float64Array.from(sub), budget = new Float64Array(N).fill(1);
  // Junction budget: at a fork the heaviest way on keeps the full share; every other branch gets its weight relative to that one.
  const heaviest = new Float64Array(N);
  for (let v = 0; v < N; v++) if (parent[v] >= 0) heaviest[parent[v]] = Math.max(heaviest[parent[v]], sub[v] + plen[v]);
  for (const v of order) if (parent[v] >= 0) budget[v] = budget[parent[v]] * (heaviest[parent[v]] > 0 ? (sub[v] + plen[v]) / heaviest[parent[v]] : 1);
  // A closed loop cannot be cut in one place, so nothing on it is a tip. The tree had to cut it somewhere; undo that by
  // giving every point on the loop the loop's average load and its best share.
  for (let v = 0; v < N; v++) for (const [u] of adj[v]) {
    if (u < v || parent[u] === v || parent[v] === u) continue;
    const path = [];
    let a = v, b = u;
    while (a !== b && a >= 0 && b >= 0) { if (depth[a] >= depth[b]) { path.push(a); a = parent[a]; } else { path.push(b); b = parent[b]; } }
    if (a >= 0 && a === b) path.push(a);
    if (!path.length) continue;
    let sum = 0, top = 0;
    for (const n of path) { sum += load[n]; top = Math.max(top, budget[n]); }
    for (const n of path) { load[n] = Math.max(load[n], TUNE.loop * sum / path.length); budget[n] = top; }
  }
  // Room: the nearest stroke running alongside. A stroke it meets does not count while the gap is just the two
  // spreading apart from their joint; a much thinner stroke never squeezes a thicker one.
  const segDist = (px, py, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
  };
  S.forEach((s, i) => {
    const room = [], roomW = [];
    s.pts.forEach(p => {
      let best = 1e9, bw = s.w;
      S.forEach((o, j) => {
        if (j === i || o.pts.length < 2 || o.w < 0.4 * s.w || o.grown) return;      // a grown piece squeezes nothing
        if ((links[i].over && links[i].over.has(j)) || (links[j].over && links[j].over.has(i))) return;
        let d = Infinity;
        for (let k = 1; k < o.pts.length; k++) d = Math.min(d, segDist(p[0], p[1], o.pts[k - 1], o.pts[k]));
        if (d >= best) return;
        const joints = contact[i].get(j);
        if (joints) { let back = Infinity; for (const c of joints) back = Math.min(back, Math.hypot(p[0] - c[0], p[1] - c[1])); if (back < 4 * d + 0.8 * s.w) return; }
        best = d; bw = o.w;
      });
      room.push(best); roomW.push(bw);
    });
    const k = links[i];
    k.frac = s.at.map(v => s.total ? v / s.total : 0);
    k.load = Array.from(load.subarray(s.base, s.base + s.pts.length));
    k.budget = Array.from(budget.subarray(s.base, s.base + s.pts.length));
    k.room = room; k.roomW = roomW; k.webs = webs[i];
  });
}

/* ---------------- magnetic tracing: pull a stroke onto the middle of the ink in a picture ---------------- */

// Which pixels of a picture are the drawing. Not "dark pixels": the drawing may be light on a dark page, faint grey on
// off-white, or sit on a see-through page. The page is whatever the picture's border is made of; the drawing is the rest.
function inkMask(data, W, H) {
  const n = W * H, ink = new Uint8Array(n), lum = new Uint8Array(n);
  let clear = 0;
  for (let i = 0; i < n; i++) { const o = i * 4; lum[i] = data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11; if (data[o + 3] < 128) clear++; }
  if (clear > n * 0.05 && n - clear < n * 0.7) {             // a see-through page: whatever is painted on it is the drawing
    for (let i = 0; i < n; i++) ink[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
    return ink;
  }
  const hist = new Float64Array(256);
  let total = 0, sum = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] >= 128) { hist[lum[i]]++; total++; sum += lum[i]; }
  if (!total) return ink;
  let wB = 0, sB = 0, best = -1, cut = 128, lo = 0, hi = 255;  // the brightness that best splits the picture in two (Otsu)
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; sB += t * hist[t];
    if (!wB || wB === total) continue;
    const mB = sB / wB, mF = (sum - sB) / (total - wB), v = wB * (total - wB) * (mB - mF) * (mB - mF);
    if (v > best) { best = v; cut = t; lo = mB; hi = mF; }
  }
  if (hi - lo < 20) return ink;                               // one flat colour: nothing to trace
  let edgeDark = 0, edgeLight = 0, dark = 0;
  const ring = Math.max(1, Math.round(Math.min(W, H) * 0.02));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (data[i * 4 + 3] < 128) continue;
    const isDark = lum[i] <= cut;
    if (isDark) dark++;
    if (x < ring || y < ring || x >= W - ring || y >= H - ring) isDark ? edgeDark++ : edgeLight++;
  }
  const edge = edgeDark + edgeLight;
  const darkPage = edge > 50 && Math.max(edgeDark, edgeLight) > edge * 0.6 ? edgeDark > edgeLight : dark > total / 2;
  for (let i = 0; i < n; i++) ink[i] = data[i * 4 + 3] >= 128 && (lum[i] <= cut) !== darkPage ? 1 : 0;
  return ink;
}

// The depth map for an image (or canvas). Small pictures are enlarged first: a hairline one pixel wide has no middle
// to find, and every measurement below is in pixels.
function fieldFromImage(src, sw, sh) {
  let h = clamp(sh, 1200, 1600), w = Math.max(1, Math.round(sw * h / sh));
  if (w * h > 3.2e6) { const f = Math.sqrt(3.2e6 / (w * h)); w = Math.max(1, Math.round(w * f)); h = Math.max(1, Math.round(h * f)); }
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  return traceField(g.getImageData(0, 0, w, h).data, w, h);
}

// From a picture (RGBA pixels), how deep inside the drawing every pixel is (0 outside).
function traceField(data, W, H) {
  const d = new Float32Array(W * H), BIG = 1e6, D = 1.41421, ink = inkMask(data, W, H);
  for (let i = 0; i < W * H; i++) d[i] = ink[i] ? BIG : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let v = d[i];
    if (!v) continue;
    v = Math.min(v, x ? d[i - 1] + 1 : 1, y ? d[i - W] + 1 : 1, x && y ? d[i - W - 1] + D : 1, y && x < W - 1 ? d[i - W + 1] + D : 1);
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let v = d[i];
    if (!v) continue;
    v = Math.min(v, x < W - 1 ? d[i + 1] + 1 : 1, y < H - 1 ? d[i + W] + 1 : 1, x < W - 1 && y < H - 1 ? d[i + W + 1] + D : 1, y < H - 1 && x ? d[i + W - 1] + D : 1);
    d[i] = v;
  }
  return { d, W, H };
}

// How deep in the ink a point of the picture is (in picture pixels), read between pixels.
function inkDepth(field, u, v) {
  const { d, W, H } = field;
  if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) return 0;
  const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, i = y * W + x;
  return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + W] * (1 - fx) + d[i + W + 1] * fx) * fy;
}

// Half-thickness of the ink under each point of a stroke, in grid cells.
function inkWidths(pts, field, map) {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i += 2)
    out.push(Math.max(0, inkDepth(field, (pts[i] - map.ox) * map.k, (pts[i + 1] - map.oy) * map.k) - TUNE.inkTrim) / map.k);
  return out;
}

// Is this point of the picture a fork: does ink leave it in three or more directions? Looks at a ring just outside
// the ink's own thickness there and counts the separate arms crossing it. A blade passing through crosses twice.
// Arms much thinner than the blade (hairlines, small spurs) do not count, nor does a neighbour across a gap.
function inkFork(field, u, v, dep, hx, hy) {
  const R = 1.6 * dep + 3, N = 48, ink = new Uint8Array(N);
  let any = 0;
  for (let a = 0; a < N; a++) { const t = a / N * 6.2831853; ink[a] = inkDepth(field, u + R * Math.cos(t), v + R * Math.sin(t)) > 0.3 ? 1 : 0; any += ink[a]; }
  if (!any || any === N) return false;
  let start = 0; while (ink[start]) start++;
  let arms = 0, ahead = 0, side = 0;                 // widest arm straight ahead, widest arm off to a side
  for (let i = 1; i <= N; i++) {
    if (!ink[(start + i) % N]) continue;
    let j = i; while (j < N && ink[(start + j + 1) % N]) j++;
    const t = (start + (i + j) / 2) / N * 6.2831853, cx = Math.cos(t), cy = Math.sin(t), len = (j - i + 1) * 6.2831853 * R / N;
    if (len >= 0.9 * dep && inkDepth(field, u + cx * R * 0.5, v + cy * R * 0.5) > 0.3 && inkDepth(field, u + cx * R * 0.78, v + cy * R * 0.78) > 0.3) {
      arms++;
      const c = cx * hx + cy * hy;                   // cosine of the angle between this arm and the heading
      if (c > 0.77) ahead = Math.max(ahead, len); else if (c > -0.5) side = Math.max(side, len);
    }
    i = j;
  }
  if (arms < 3) return false;
  return !(ahead > 0 && side < 0.6 * ahead);         // a clear way straight on, and only thinner arms to the sides: not the end
}

// Finish the needle: from each end of a stroke, keep walking along the middle of the ink for as long as the ink
// keeps getting thinner, until it runs out. An end that points into thicker ink (toward the body) is left alone.
function growToTips(pts, field, map, maxCells) {
  let p = pts.slice();
  const k = map.k, at = (x, y) => inkDepth(field, (x - map.ox) * k, (y - map.oy) * k);
  let own = 0;
  for (let i = 0; i < pts.length; i += 2) own = Math.max(own, at(pts[i], pts[i + 1]));
  for (const end of [1, 0]) {
    const n = p.length / 2;
    if (n < 2) continue;
    const tip = end ? [p[n * 2 - 2], p[n * 2 - 1]] : [p[0], p[1]];
    let j = end ? n - 2 : 1, run = 0;                 // heading: over the last half cell or so
    while (j > 0 && j < n - 1 && run < 0.5) { run = Math.hypot(tip[0] - p[j * 2], tip[1] - p[j * 2 + 1]); j += end ? -1 : 1; }
    let dx = tip[0] - p[j * 2], dy = tip[1] - p[j * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    let x = tip[0], y = tip[1], depth = at(x, y), walked = 0;
    const step = 2 / k, added = [];
    for (const o of [-3, -2, -1, 1, 2, 3]) { const v = at(tip[0] - dy * o / k, tip[1] + dx * o / k); if (v > depth) { depth = v; x = tip[0] - dy * o / k; y = tip[1] + dx * o / k; } }
    if (depth <= 0.6) continue;
    let thinnest = depth, thinAt = 0, hitFat = false;
    if (inkFork(field, (x - map.ox) * k, (y - map.oy) * k, depth, dx, dy)) continue;   // this end is already where the blade joins the rest
    while (walked < maxCells) {
      let nx = x + dx * step, ny = y + dy * step;
      // re-centre across the heading, a pixel or two at most
      let best = at(nx, ny), bo = 0;
      for (const o of [-1.5, -0.75, 0.75, 1.5]) { const v = at(nx - dy * o / k, ny + dx * o / k); if (v > best) { best = v; bo = o; } }
      nx -= dy * bo / k; ny += dx * bo / k;
      if (best <= 0.6) break;                                   // ran out of ink: that is the tip
      if (best > Math.max(thinnest * 1.12 + 0.6, own * 2.2)) { hitFat = true; break; }   // fatter than this blade ever was: it has run into another one
      if (best <= thinnest) { thinnest = best; thinAt = added.length + 2; }
      const hx = nx - x, hy = ny - y, hl = Math.hypot(hx, hy) || 1;
      dx = dx * 0.6 + hx / hl * 0.4; dy = dy * 0.6 + hy / hl * 0.4;
      const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
      x = nx; y = ny; depth = best; walked += step;
      added.push(x, y);
      if (inkFork(field, (x - map.ox) * k, (y - map.oy) * k, depth, dx, dy)) break;     // reached the joint: the blade ends here
    }
    if (hitFat) added.length = thinAt;                          // back out of the other blade, to where this one was thinnest
    if (added.length >= 4) {
      if (end) p = p.concat(added);
      else { const rev = []; for (let i = added.length - 2; i >= 0; i -= 2) rev.push(added[i], added[i + 1]); p = rev.concat(p); }
    }
  }
  return p;
}

// A map of the picture's pixels that fitted strokes already cover, so the next stroke can tell traced ink from untraced.
function inkTaken(strokes, field, map) {
  const { W, H } = field, t = new Uint8Array(W * H), k = map.k;
  for (const s of strokes) {
    const n = s.pts.length / 2;
    if (!s.fit || !s.pr || n < 2 || s.pr.length !== n) continue;
    for (let i = 0; i < n - 1; i++) {
      const ax = (s.pts[i * 2] - map.ox) * k, ay = (s.pts[i * 2 + 1] - map.oy) * k, bx = (s.pts[i * 2 + 2] - map.ox) * k, by = (s.pts[i * 2 + 3] - map.oy) * k;
      const ra = s.w / 2 * s.pr[i] * k + 1.5, rb = s.w / 2 * s.pr[i + 1] * k + 1.5;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, Math.min(ra, rb) * 0.5)));
      for (let j = 0; j <= steps; j++) {
        const f = j / steps, cx = ax + (bx - ax) * f, cy = ay + (by - ay) * f, r = ra + (rb - ra) * f;
        const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
        for (let y = y0; y <= y1; y++) {
          const h = Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy))), x0 = Math.max(0, Math.round(cx - h)), x1 = Math.min(W - 1, Math.round(cx + h));
          if (x1 >= x0) t.fill(1, y * W + x0, y * W + x1 + 1);
        }
      }
    }
  }
  return t;
}

// The same line with points an even distance apart, rounding the corners a fast hand leaves between far-apart points.
function evenPoints(pts, step) {
  const n = pts.length / 2, fine = [];
  const P = i => { i = clamp(i, 0, n - 1); return [pts[i * 2], pts[i * 2 + 1]]; };
  for (let i = 0; i < n - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), parts = clamp(Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step * 2), 1, 400);
    for (let j = 0; j < parts; j++) {
      const t = j / parts, t2 = t * t, t3 = t2 * t;
      fine.push(0.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3),
                0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3));
    }
  }
  fine.push(pts[n * 2 - 2], pts[n * 2 - 1]);
  const out = [fine[0], fine[1]];
  let need = step;
  for (let i = 2; i < fine.length; i += 2) {
    let ax = fine[i - 2], ay = fine[i - 1];
    const bx = fine[i], by = fine[i + 1];
    let l = Math.hypot(bx - ax, by - ay);
    while (l >= need && l > 0) { const t = need / l; ax += (bx - ax) * t; ay += (by - ay) * t; out.push(ax, ay); l -= need; need = step; }
    need -= l;
  }
  if (Math.hypot(out[out.length - 2] - fine[fine.length - 2], out[out.length - 1] - fine[fine.length - 1]) > step * 0.3) out.push(fine[fine.length - 2], fine[fine.length - 1]);
  return out;
}

// Fit a hand-drawn stroke to the picture under it. Returns the pieces of it that lie on the drawing, each with its own
// thickness along its length:  [{ pts, w, pr }].  Empty when the stroke was not drawn over the picture's ink at all.
//   - points are evened out first, so a fast sparse stroke and a slow dense one behave the same
//   - parts that run off the ink (an overshoot past a tip, a hop across a gap to the next blade) are dropped,
//     which can leave more than one piece
//   - each piece runs on to its needle tip, then reads its thickness from the ink
function fitToInk(pts, field, map, taken) {
  if (pts.length < 4) return [];
  const k = map.k, at = (x, y) => inkDepth(field, (x - map.ox) * k, (y - map.oy) * k);
  let drawn = 0;
  for (let i = 2; i < pts.length; i += 2) drawn += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  if (!(drawn > 0)) return [];
  const a = snapToInk(evenPoints(pts, Math.min(3 / k, drawn / 5)), field, map, 0.7, taken), m = a.length / 2;
  const on = new Uint8Array(m);
  let count = 0;
  for (let i = 0; i < m; i++) if (at(a[i * 2], a[i * 2 + 1]) > 0.25) { on[i] = 1; count++; }
  if (count < Math.max(3, m * 0.25)) return [];
  for (let i = 0; i < m; i++) {                                // a gap of a few pixels is a flaw in the picture, not a gap
    if (on[i] || !i || !on[i - 1]) continue;
    let j = i; while (j < m && !on[j]) j++;
    if (j < m && j - i <= 2) for (let q = i; q < j; q++) on[q] = 1;
    i = j;
  }
  const out = [];
  for (let s = 0; s < m; s++) {
    if (!on[s]) continue;
    let e = s; while (e + 1 < m && on[e + 1]) e++;
    if (e - s >= 3) {
      const q = snapToInk(growToTips(a.slice(s * 2, e * 2 + 2), field, map, 14), field, map, 0.3);
      const r = inkWidths(q, field, map), top = Math.max(...r);
      if (top > 0.01) {
        const keep = thinPoints(q, r, k);
        let len = 0;
        for (let i = 2; i < q.length; i += 2) len += Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]);
        out.push({ pts: keep.flatMap(i => [q[i * 2], q[i * 2 + 1]]), w: Math.max(0.02, 2 * top), pr: keep.map(i => clamp(r[i] / top, 0.05, 1)), len, top });
      }
    }
    s = e;
  }
  if (out.length > 1) { const real = out.filter(p => p.len > 3 * p.top); if (real.length) return real; }
  return out;
}

// The points worth keeping of a fitted stroke: drop every point that the straight run between its neighbours already
// gives, in place and in thickness, to within half a picture pixel.
function thinPoints(q, r, k) {
  const n = r.length, keep = new Uint8Array(n), stack = [];
  for (let i = 0; i < n - 1; i += 12) { keep[i] = 1; stack.push([i, Math.min(i + 12, n - 1)]); }
  keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    let worst = 0, wi = -1;
    for (let i = a + 1; i < b; i++) {
      const t = (i - a) / (b - a);
      const e = Math.hypot(q[i * 2] - (q[a * 2] + (q[b * 2] - q[a * 2]) * t), q[i * 2 + 1] - (q[a * 2 + 1] + (q[b * 2 + 1] - q[a * 2 + 1]) * t), 2 * (r[i] - (r[a] + (r[b] - r[a]) * t))) * k;
      if (e > worst) { worst = e; wi = i; }
    }
    if (worst > 0.5) { keep[wi] = 1; stack.push([a, wi], [wi, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
}

// Slide each point of a stroke sideways (never along the stroke) onto the middle of the ink beneath it.
//   pts: flat [x, y, ...] in grid cells.   map: { k: picture pixels per cell, ox, oy: the picture's top-left corner in cells }
//   reach: how far a point may be moved, in cells. A stroke that is not over ink is left alone.
function snapToInk(pts, field, map, reach, taken) {
  const n = pts.length / 2;
  if (n < 2) return pts;
  const { d, W, H } = field, R = Math.max(1, Math.round(reach * map.k));
  const depth = (u, v) => {
    if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) return 0;
    const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, i = y * W + x;
    return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + W] * (1 - fx) + d[i + W + 1] * fx) * fy;
  };
  let off = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  const free = (u, v) => !taken || !taken[clamp(Math.round(v), 0, H - 1) * W + clamp(Math.round(u), 0, W - 1)];
  // First, where each point would start from. A point over ink starts where it is. A stretch of points beside the ink
  // (the hand drew alongside the blade) is sent to one side as a whole, so it cannot zigzag between two neighbours;
  // of the two sides it prefers ink that no earlier stroke has already traced.
  const U = new Float32Array(n), V = new Float32Array(n), from = new Float32Array(n).fill(NaN);
  const hit = [new Int16Array(n), new Int16Array(n), new Int16Array(n), new Int16Array(n)];     // +any, -any, +free, -free (0 = none)
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 2, 0), b = Math.min(i + 2, n - 1);
    const tx = pts[b * 2] - pts[a * 2], ty = pts[b * 2 + 1] - pts[a * 2 + 1], l = Math.hypot(tx, ty) || 1;
    nx[i] = -ty / l; ny[i] = tx / l;
    U[i] = (pts[i * 2] - map.ox) * map.k; V[i] = (pts[i * 2 + 1] - map.oy) * map.k;
    if (depth(U[i], V[i]) > 0) { from[i] = 0; continue; }
    for (let s = 1; s <= R; s++) for (const sg of [1, -1]) {
      const u = U[i] + nx[i] * s * sg, v = V[i] + ny[i] * s * sg;
      if (depth(u, v) <= 0) continue;
      const q = sg > 0 ? 0 : 1;
      if (!hit[q][i]) hit[q][i] = s;
      if (!hit[q + 2][i] && free(u, v)) hit[q + 2][i] = s;
    }
  }
  for (let i = 0; i < n; i++) {
    if (from[i] === 0) continue;
    let j = i; while (j + 1 < n && from[j + 1] !== 0) j++;
    const len = j - i + 1, score = [0, 0, 0, 0], hits = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) for (let p = i; p <= j; p++) if (hit[q][p]) { hits[q]++; score[q] += 1 - 0.5 * hit[q][p] / R; }
    const anyBest = score[0] >= score[1] ? 0 : 1, freeBest = score[2] >= score[3] ? 2 : 3;
    const q = taken && hits[freeBest] >= 0.4 * len && hits[freeBest] >= 0.5 * hits[anyBest] ? freeBest : anyBest;
    for (let p = i; p <= j; p++) if (hit[q][p]) from[p] = hit[q][p] * (q % 2 ? -1 : 1);
    i = j;
  }
  for (let i = 0; i < n; i++) {
    const u = U[i], v = V[i];
    const at = s => depth(u + nx[i] * s, v + ny[i] * s);
    let bs = Number.isNaN(from[i]) ? 0 : from[i], best = at(bs);
    if (best > 0) {                               // then climb to the crest of THIS piece of ink, and stop there
      for (const dir of [1, -1]) {
        let s = bs, top = at(bs);
        while (Math.abs(s + dir) <= R && at(s + dir) > top) { s += dir; top = at(s); }
        if (top > best) { best = top; bs = s; }
      }
    }
    if (best > 0.5 && Math.abs(bs) < R) {          // place the crest between pixels, not on one
      const l = at(bs - 1), c = at(bs), r = at(bs + 1), den = l - 2 * c + r;
      if (den < -1e-6) bs += clamp(0.5 * (l - r) / den, -0.5, 0.5);
    }
    off[i] = best > 0.5 ? bs / map.k : 0;
  }
  for (let k = 0; k < 8; k++) off = off.map((v, i) => (off[Math.max(i - 1, 0)] + 2 * v + off[Math.min(i + 1, n - 1)]) / 4);   // move as a line, not point by point
  const out = pts.slice();
  for (let i = 0; i < n; i++) { out[i * 2] = pts[i * 2] + nx[i] * off[i]; out[i * 2 + 1] = pts[i * 2 + 1] + ny[i] * off[i]; }
  return out;
}

// Settings of the structure pass that are not on any node (they act before the nodes run).
const TUNE = {
  // How a stroke joins the stroke it grows from. All 0 = the old joint.
  //   jointTuck: the root starts on the host's centre line and grows from nothing, so its round end cannot poke out the far side
  //   jointPeel: the root leaves ALONG the host, like a barb splitting off, then curves out to where it was drawn (0 = off, 1 = normal)
  //   jointFill: extra ink flowed into the narrow angle between the two (0 = sharp V)
  //   jointSharp: how much of the soft ink at a joint is taken away (0 = as before, 1 = none: the two outlines simply cross, all corners angular)
  //   jointHeel: the shoulder a branch or thorn leaves on its host, just below the joint. Instead of the root's round end
  //              sticking out as a blob, the branch's edge ends in a sharp corner and the underside arches back in to run
  //              down along the host's own edge. heelLength = how far down the host the arch lands (in branch half-widths);
  //              heelPull = how early it hugs the host (smaller = fuller arch).
  jointHeel: 1, heelLength: 1.9, heelPull: 0.4,
  jointTuck: 0, jointPoint: 0, jointPeel: 0, jointFill: 0, jointSharp: 0,
  threadBead: 0.8, bodyWaist: 0.82, bodyFlare: 1.7, bodyOpen: 1.25, bodyArc: 2.2, thornCurve: 1.2, thornMeasured: 0,   // shapes of the Body and Thorn stroke kinds
  smoothTol: 1,                    // scales how far Smooth may move a line from where it was drawn
  loop: 1,                         // how much of a closed loop's average load each point on it is lifted to (0 = not at all)
  measured: 0.1,                   // ...and to one that also took its thickness from the picture (a kinked centre line no longer
                                   // shows once the thickness is right, so it can follow the picture more closely)
  inkTrim: 0.35,                   // picture pixels taken off a measured half-thickness (the depth map reads slightly fat)
  traced: 0.55,                    // the most Smooth is allowed to do to a stroke that was snapped onto a picture
                                   // (0.4 keeps the kinks a picture's centre line has at every branch; 0.7 starts moving the line)
};

// Box blur in place (three of these in a row is a good stand-in for a Gaussian).
// (Every running sum is taken in the order it always was - enter, then leave - so each value is the same to the last
//  bit. What changed is how memory is walked: the pass down the columns goes row by row with one running sum a column,
//  not column by column across the whole grid, and the buffers are kept between calls.)
let blurRow = null, blurAcc = null, blurOut = null;
function boxBlur(F, W, H, r) {
  const n = 2 * r + 1, N = W * H;
  if (!blurRow || blurRow.length < W) { blurRow = new Float32Array(W); blurAcc = new Float64Array(W); }
  if (!blurOut || blurOut.length < N) blurOut = new Float32Array(N);
  const tmp = blurRow, col = blurAcc, O = blurOut, wide = W > 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const base = y * W;
    let acc = 0;
    for (let x = 0; x <= r && x < W; x++) acc += F[base + x];
    if (wide) {
      const xb = W - r - 1;
      for (let x = 0; x < r; x++) { tmp[x] = acc / n; acc += F[base + x + r + 1]; }
      for (let x = r; x < xb; x++) { tmp[x] = acc / n; acc += F[base + x + r + 1]; acc -= F[base + x - r]; }
      for (let x = xb; x < W; x++) { tmp[x] = acc / n; acc -= F[base + x - r]; }
    } else for (let x = 0; x < W; x++) { tmp[x] = acc / n; if (x + r + 1 < W) acc += F[base + x + r + 1]; if (x - r >= 0) acc -= F[base + x - r]; }
    for (let x = 0; x < W; x++) F[base + x] = tmp[x];
  }
  for (let x = 0; x < W; x++) col[x] = 0;
  for (let y = 0; y <= r && y < H; y++) { const b = y * W; for (let x = 0; x < W; x++) col[x] += F[b + x]; }
  for (let y = 0; y < H; y++) {
    const b = y * W, add = y + r + 1 < H ? (y + r + 1) * W : -1, sub = y - r >= 0 ? (y - r) * W : -1;
    if (add >= 0 && sub >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a + F[add + x] - F[sub + x]; }
    else if (add >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a + F[add + x]; }
    else if (sub >= 0) for (let x = 0; x < W; x++) { const a = col[x]; O[b + x] = a / n; col[x] = a - F[sub + x]; }
    else for (let x = 0; x < W; x++) O[b + x] = col[x] / n;
  }
  for (let i = 0; i < N; i++) F[i] = O[i];
}

// All the Melt ink in a glyph as one material: paint it on a grid, blur, re-cut the outline.
function meltContours(caps, out) {
  if (!caps.length) return;
  const groups = new Map();                        // strokes of similar softness melt together
  for (const c of caps) {
    const key = Math.round(c.sigma / 0.04) + ':' + c.level;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  for (const list of groups.values()) {
    const sigma = list.reduce((s, c) => s + c.sigma, 0) / list.length, level = list[0].level;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of list) {
      const r = Math.max(c.ar, c.br) + 3.2 * sigma;
      x0 = Math.min(x0, c.ax - r, c.bx - r); x1 = Math.max(x1, c.ax + r, c.bx + r);
      y0 = Math.min(y0, c.ay - r, c.by - r); y1 = Math.max(y1, c.ay + r, c.by + r);
    }
    let step = clamp(sigma / 3, 0.025, 0.08);
    while (((x1 - x0) / step + 3) * ((y1 - y0) / step + 3) > 700000) step *= 1.2;
    const W = Math.ceil((x1 - x0) / step) + 3, H = Math.ceil((y1 - y0) / step) + 3, ox = x0 - step, oy = y0 - step;
    const F = new Float32Array(W * H);
    for (const c of list) {                        // paint each piece of line, soft-edged to a fraction of a grid square
      const r = Math.max(c.ar, c.br) + step, dx = c.bx - c.ax, dy = c.by - c.ay, l2 = dx * dx + dy * dy;
      const c0 = Math.max(0, Math.floor((Math.min(c.ax, c.bx) - r - ox) / step)), c1 = Math.min(W - 1, Math.ceil((Math.max(c.ax, c.bx) + r - ox) / step));
      const r0 = Math.max(0, Math.floor((Math.min(c.ay, c.by) - r - oy) / step)), r1 = Math.min(H - 1, Math.ceil((Math.max(c.ay, c.by) + r - oy) / step));
      for (let gy = r0; gy <= r1; gy++) {
        const py = oy + (gy + 0.5) * step;
        for (let gx = c0; gx <= c1; gx++) {
          const px = ox + (gx + 0.5) * step, t = l2 ? clamp(((px - c.ax) * dx + (py - c.ay) * dy) / l2, 0, 1) : 0;
          const d = Math.hypot(px - c.ax - t * dx, py - c.ay - t * dy), cov = clamp((c.ar + (c.br - c.ar) * t - d) / step + 0.5, 0, 1);
          if (cov > F[gy * W + gx]) F[gy * W + gx] = cov;
        }
      }
    }
    const sg = sigma / step, br = Math.max(1, Math.round((Math.sqrt(4 * sg * sg + 1) - 1) / 2));
    for (let k = 0; k < 3; k++) boxBlur(F, W, H, br);
    for (let i = 0; i < F.length; i++) F[i] /= level;          // so the outline sits where the ink is at `level`
    for (const loop of isoLoops(F, W, H)) {
      const pts = [];
      for (const [gx, gy] of loop) {
        const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
      }
      if (pts.length >= 4) out.push(smoothLoop(pts));
    }
  }
}

/* ---------------- metaballs: fuse every blob in the glyph into smooth outlines ---------------- */

// Each blob adds exp(-(distance - radius) / blend). Where the total reaches 1 is the surface,
// so lone blobs stay round and close ones grow a neck between them.
function metaContours(blobs, out) {
  if (!blobs.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, thin = Infinity;
  for (const b of blobs) {
    const reach = b.r + 5 * b.k;
    x0 = Math.min(x0, b.x - reach); x1 = Math.max(x1, b.x + reach);
    y0 = Math.min(y0, b.y - reach); y1 = Math.max(y1, b.y + reach);
    thin = Math.min(thin, b.r);
  }
  let step = clamp(thin * 1.2, 0.035, 0.1);          // thin tips and needles get a finer field
  while (((x1 - x0) / step + 3) * ((y1 - y0) / step + 3) > 420000) step *= 1.25;
  const W = Math.ceil((x1 - x0) / step) + 3, H = Math.ceil((y1 - y0) / step) + 3;
  const ox = x0 - step, oy = y0 - step;            // one empty sample of padding all round
  const F = new Float32Array(W * H);
  for (const b of blobs) {
    const reach = b.r + 5 * b.k;
    const c0 = Math.max(0, Math.floor((b.x - reach - ox) / step)), c1 = Math.min(W - 1, Math.ceil((b.x + reach - ox) / step));
    const r0 = Math.max(0, Math.floor((b.y - reach - oy) / step)), r1 = Math.min(H - 1, Math.ceil((b.y + reach - oy) / step));
    for (let r = r0; r <= r1; r++) {
      const dy = oy + (r + 0.5) * step - b.y;
      for (let c = c0; c <= c1; c++) {
        const dx = ox + (c + 0.5) * step - b.x;
        F[r * W + c] += b.g * Math.exp(-(Math.hypot(dx, dy) - b.r) / b.k);
      }
    }
  }
  for (const loop of isoLoops(F, W, H)) {
    const pts = [];
    for (const [gx, gy] of loop) {
      const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
    }
    if (pts.length >= 4) out.push(smoothLoop(pts));
  }
}

/* ---------------- Marble: a web of rounded cells in ink (reference: _test/sigil-refs/marble.webp) ---------------- */

// Cyber sigil style 'marble'. Every Marble stroke in a letter is a river of ink; around it the paper breaks into rounded
// cells, as in marbled paper. Near the drawn line the cells are small and the ink between them heavy; further out the
// cells grow and their walls thin to hairlines; past the reach the web closes with hairlines. All Marble strokes in a
// letter share one web, and a stroke drawn later never moves the cells of one drawn before it, except where they meet.
// What the web is made of was read off close-ups of the reference (_test/rib-out/mref-*.png, six 600 px tiles):
//   cells      - pebbles; almond 'lens' cells packed in rows where the flow stretches them; giant cells far out;
//                and per cell one structure from MARBLE_SEEDS (veil, nest, chord, dent)
//   junctions  - every meeting of walls is filleted, each by its own amount: a small Y between hairlines, a heavy
//                pool where small cells crowd; heavy ink is pierced by pores
//   endings    - some hairline walls break mid-wall and run out to points; some cells at the edge of the web are
//                left open, their walls thinning out as they leave
//   weight     - walls flare toward their junctions and are thinnest mid-wall; walls running along the flow are
//                heavier than walls across it; every wall has its own weight
//   stretching - cells are longer along the river than across it, much longer in lens zones that wander over the web
//   randomness - cell sizes and stretch vary; no cell structure stands next to another of its kind
//   items: [{ pts: [x, y, x, y, ...], w, seed }] in drawing order. Returns outlines (clockwise, holes reversed).
const marbleCache = new Map();
const MARBLE = {
  reach: 6.5,        // how far the web reaches from the drawn line, in units of the stroke (most of it the hairline zone)
  heavy: 0.8,        // how far from the line the walls stay heavy, in units of the stroke
  small: 0.34,       // cell radius on the line (river cells run a third to a half the size of the outer ones)
  large: 1.05,       // cell radius at the edge of the web
  vary: 0.45,        // cell sizes vary by this much either way
  giant: 0.08,       // share of the outer cells that are oversized
  wall: 0.045,       // half-thickness of the ink between cells on the line
  hair: 0.014,       // half-thickness of a hairline wall
  pool: 0.5,         // how much ink pools where cells meet, in units of the stroke (on the line)
  pools: 2.4,        // how much junctions differ: a cell's corner pools are 0.45 to 0.45 + this times the usual
  curvy: 0.6,        // share of firm cells: rounded pebbles with bowed walls and soft corners; the rest stay straight-sided
  bow: 1.0,          // how far walls bow into the softer of their two cells
  cornerRound: 0.12, // how much a firm cell rounds its corners (ink in the corner, as the reference's)
  round: 0.2,        // how round the cells' corners are, as a share of the cell (the ink the rounding leaves in a corner)
  taper: 0.4,        // walls flare toward their junctions by this much
  along: 0.55,       // walls running along the flow are this much heavier than walls across it
  breaks: 0.12,      // share of hairline walls that break mid-wall
  strands: 0.35,     // share of the plain cells that grow a strand (spur, hook or fan)
  open: 0.3,         // share of the cells at the edge of the web left open
  holes: 0.75,       // chance that a deep point of the ink (a pool's or a wall's) gets a hole (MARBLE_HOLES)
  stretch: 1.25,     // cells are this much longer along the river than across it
  lens: 1.4,         // extra stretch in lens zones: rows of long almond cells, three to five times as long as wide
  lensZone: 0.4,     // share of the web in lens zones
  stretchVary: 0.25, // each cell's stretch varies by this much either way
  swirl: 1.3,        // how far the cells' direction turns away from the river's, in radians (more so further out)
  egg: 0.3,          // cells are fuller at one end than the other by up to this much: eggs and teardrops
  jitter: 0.7,       // how far threads wander off a clean arc, in hairline widths (short straight runs with kinks, and a slow sway)
  pulse: 0.6,        // how much a thread's weight swells and thins along it
  tension: 2.2,      // how much a thread flares where it meets heavier ink, at most (each end its own amount)
  gaps: 0.18,        // share of threads that break for a short way somewhere along them
  rough: 0.1,        // raggedness of the ink's edge, in hairline steps
  vector: 1,         // thin threads drawn as their own fine lines (1), not traced from the samples (0: they cannot be thinner than a sample)
  thinAt: 1.4,       // a thread thinner than this (in samples) is drawn as a fine line; heavier ink stays in the traced picture
  threadScale: 0.55, // fine lines' weight against the walls' (the reference's threads are about 1/150 of a cell)
  samples: 9e5,      // most samples in the picture: more gives finer hairlines but a slower web
  hairStep: 0.8,     // thinnest hairline, in samples (below about 0.6 a hairline breaks into dashes)
  warp: 0.1,         // how far the walls wander, in units of the stroke
  bend: 0.45,        // a slow deformation of the whole web, in units of the stroke: long walls bend, rows of cells sway
};
// The structures a cell can carry (one each). min: the smallest cell that takes it, in cells-on-the-line.
const MARBLE_SEEDS = [
  { id: 'pebble', wt: 5 },                // a plain rounded cell
  { id: 'veil', wt: 2.2, min: 1.6 },      // a hairline peeling off one wall, running inside it, and coming back
  { id: 'nest', wt: 1.0, min: 2.3 },      // two or three veils one inside the other (the reference's parallel arcs)
  { id: 'chord', wt: 1.0, min: 1.7 },     // a gently arced hairline right across the cell, wall to wall: a cell splitting in two
  { id: 'dent', wt: 0, min: 2.2 },        // (off: it left loose ink islands) a kidney: ink pressing a round bite into one side
];
// Strands: what lives on the walls and in the open paper rather than inside a cell, found in 2x close-ups of the reference
// (_test/rib-out/mclose-*.png). on 'wall': each wall may carry one (wt = its chance); on 'cell': a plain cell may grow one
// from a point of its wall (wt = its share), never next to another of its kind; on 'edge': an open cell at the web's edge.
const MARBLE_STRANDS = [
  { id: 'slit', on: 'wall', wt: 0.06 },            // a wall split along its length by a sliver of paper: twin hairlines
  { id: 'beads', on: 'wall', wt: 0.07 },           // a row of small almond holes along a heavy wall
  { id: 'spur', on: 'cell', wt: 1.0 },             // a hairline jutting from a wall into the cell, ending in a point
  { id: 'hook', on: 'cell', wt: 0.6 },             // a spur whose end curls over
  { id: 'fan', on: 'cell', wt: 0.6, min: 1.8 },    // two or three hairlines spraying from one point of a wall across the cell
  { id: 'drift', on: 'edge', wt: 0.3 },            // a free wavy hairline out in the open paper past the web, with a sharp tick in it
];
// Threads: each wall (a thread, between two cells) is of one kind, read off 4x close-ups of the reference's threads
// (_test/rib-out/mthreads.png). w: weight; jit / kink / sway: how it wanders (x the drawing's jitter); wave, step: a
// regular wave or a staircase of small jumps (in hairlines); the rest shape its weight along it.
const MARBLE_THREADS = [
  { id: 'plain', wt: 4 },                             // as the drawing's settings make it
  { id: 'silk', wt: 1.2, w: 0.7, pulse: 0.2, jit: 0.5, floor: 0.85 },      // the finest line the picture can hold, even
  { id: 'cord', wt: 0.9, w: 1.9, pulse: 0.5 },        // a heavier thread
  { id: 'taut', wt: 0.9, jit: 0.15, tension: 1.8 },    // pulled straight, sharp cusps at both ends
  { id: 'slack', wt: 0.8, sway: 2.6, tension: 0.25 },  // sagging, a wide slow wander, hardly any cusp
  { id: 'kinked', wt: 0.5, kink: 2 },                  // a zigzag of short straight runs
  { id: 'wavy', wt: 0, wave: 1.6 },                    // a regular small wave
  { id: 'stepped', wt: 0, step: 1.8 },               // a staircase of small sideways jumps
  { id: 'knotted', wt: 0.4, knots: 0.35 },                // small knots along it, evenly spaced
  { id: 'frayed', wt: 0, pulse: 2.2, fray: 1 },      // ragged weight and frequent short breaks
  { id: 'stitched', wt: 0, stitch: 1 },              // broken into a run of short stitches
  { id: 'tapered', wt: 0.8, taper1: 1 },               // heavy at one end, running out to a hairline at the other
  { id: 'pinched', wt: 0.6, pinch: 1 },                // heavy ends, thin in the middle
  { id: 'swelled', wt: 0.6, swell: 1 },                // thin ends, a heavy belly
  { id: 'twin', wt: 0.4, twin: 1 },                    // two hairlines with a sliver of paper between
];
const THREAD_TOT = MARBLE_THREADS.reduce((t, m) => t + m.wt, 0);
const threadOf = wl => { let p = ((wl * 2654435761) >>> 0) / 4294967296 * THREAD_TOT; for (let i = 0; i < MARBLE_THREADS.length; i++) { p -= MARBLE_THREADS[i].wt; if (p <= 0) return i; } return 0; };
// Holes: small holes in heavy ink, found in 3x close-ups of the reference's darkest parts (_test/rib-out/mholes-*.png).
// Placed at the deepest points of pools and walls; min / max: how deep the ink there must be, in hairline widths (P.hair).
const MARBLE_HOLES = [
  { id: 'pinhole', wt: 0.7, min: 3 },        // a tiny round dot
  { id: 'speckle', wt: 0.6, min: 8 },        // a fine scatter of specks, like ink mottle
  { id: 'bead', wt: 0.5, min: 3.5, max: 7 }, // one small hole along the middle of a medium wall
  { id: 'grain', wt: 2.2, min: 6 },          // a small almond along the flow, pointed both ends
  { id: 'tear', wt: 1.0, min: 6 },           // a teardrop: round one end, a tail at the other
  { id: 'sliver', wt: 1.2, min: 6 },         // a long thin hole along the flow
  { id: 'split', wt: 0.8, min: 8 },          // a grain crossed by a hairline bridge
  { id: 'kidney', wt: 0.8, min: 7 },         // a bean
  { id: 'crescent', wt: 1.1, min: 7 },       // a curved hole
  { id: 'wedge', wt: 0.7, min: 7 },          // a three-cornered hole where walls meet
  { id: 'satellite', wt: 0.8, min: 6 },      // a small hole just off a cell's wall
  { id: 'bud', wt: 0.9, min: 9 },              // a small hole joined to a cell by a thin neck of paper
  { id: 'twin', wt: 1.3, min: 9 },           // two grains side by side, a hairline of ink between
  { id: 'stack', wt: 0.9, min: 9 },          // two or three slivers stacked side by side
  { id: 'froth', wt: 0.5, min: 9 },          // a huddle of four to seven small round holes
  { id: 'scallop', wt: 0.9, min: 9 },        // small holes lined up along a cell's edge
  { id: 'chain', wt: 1.4, min: 10 },          // a row along the flow, small at both ends, fuller in the middle
  { id: 'cascade', wt: 0.6, min: 11 },        // a row of round holes growing away from the pool
];
function marbleInk(items, opts) {
  const quick = !!(opts && opts.quick) || QUICK, P = { ...MARBLE, ...((opts && opts.tune) || {}) };
  if (!items.length) return [];
  let key = (quick ? 'q' : 'f') + JSON.stringify(P);
  for (const it of items) { let h = 0; for (let i = 0; i < it.pts.length; i++) h = (h * 31 + Math.round(it.pts[i] * 1000)) | 0; key += ';' + it.w + ':' + it.seed + ':' + it.pts.length + ':' + h; }
  if (marbleCache.has(key)) return marbleCache.get(key);
  const hash = (a, b, c) => { let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647)) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const nlin = (t, s) => { const i = Math.floor(t), f = t - i, a = hash(i, s, 503), b = hash(i + 1, s, 503); return 2 * (a + (b - a) * f) - 1; };      // (straight between knots: kinks)
  const noise = (x, y, s) => {                      // smooth value noise, about -1..1
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return 2 * ((a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy) - 1;
  };
  // the unit of each stroke: its thickness, growing only as the 0.4 power above 0.4
  const unit = w => w <= 0.4 ? w : 0.4 * Math.pow(w / 0.4, 0.4);
  // each stroke as an even polyline with running length
  const S = [];
  for (const it of items) {
    const u = unit(it.w), raw = [];
    for (let i = 0; i + 1 < it.pts.length; i += 2) { const l = raw[raw.length - 1]; if (!l || Math.hypot(it.pts[i] - l[0], it.pts[i + 1] - l[1]) > 1e-6) raw.push([it.pts[i], it.pts[i + 1]]); }
    if (raw.length < 2 || !(u > 0)) continue;
    const L = [0]; for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const tot = L[L.length - 1], n = Math.max(2, Math.ceil(tot / (0.3 * u)) + 1), Q = [];
    for (let k = 0, j = 0; k < n; k++) {
      const d = tot * k / (n - 1);
      while (j < raw.length - 2 && L[j + 1] < d) j++;
      const f = clamp((d - L[j]) / (L[j + 1] - L[j] || 1), 0, 1);
      Q.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * f, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * f, d]);
    }
    const seed = (it.seed || 1) | 0;
    // the reach wanders along the stroke, and draws in toward the ends so the web does not end in a round blob
    const reachAt = s => P.reach * u * (0.78 + 0.32 * noise(s / (2.2 * u), 0.5, seed)) * (0.5 + 0.5 * sstep(0, 2.2 * P.reach * u, Math.min(s, tot - s)));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of Q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    S.push({ Q, tot, u, seed, reachAt, box: [x0, y0, x1, y1] });
  }
  if (!S.length) { marbleCache.set(key, []); return []; }
  // the drawn line a point belongs to: of every line, the one it lies deepest within the reach of (so a short line's
  // narrow end never cuts a hole in a wider web round it). How far, how far that line reaches there, its unit, its direction.
  const nearest = (x, y) => {
    let best = { d: Infinity, R: 1, u: S[0].u, tx: 1, ty: 0 }, bestF = Infinity;
    for (const s of S) {
      let sd = Infinity, ss = 0, tx = 1, ty = 0, qx = x, qy = y;
      for (let k = 0; k + 1 < s.Q.length; k++) {
        const a = s.Q[k], b = s.Q[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, f = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0;
        const d = Math.hypot(x - a[0] - f * dx, y - a[1] - f * dy);
        if (d < sd) { sd = d; ss = a[2] + f * (b[2] - a[2]); tx = dx; ty = dy; qx = a[0] + f * dx; qy = a[1] + f * dy; }
      }
      const R = s.reachAt(ss), fr = sd / Math.max(R, 1e-6);
      if (fr < bestF) { bestF = fr; const l = Math.hypot(tx, ty) || 1; best = { d: sd, R, u: s.u, tx: tx / l, ty: ty / l, ox: (x - qx) / (sd || 1), oy: (y - qy) / (sd || 1) }; }
    }
    return best;
  };
  // ---- stretching: at every point a metric that makes cells longer along the river (much longer in lens zones) ----
  // As a matrix [xx, xy, yy] with determinant 1, so a cell keeps its area: distance^2 = xx dx^2 + 2 xy dx dy + yy dy^2.
  const uMin = Math.min(...S.map(s => s.u)), th = 1 - P.lensZone;
  const stretchAt = (x, y) => P.stretch + P.lens * sstep(th - 0.1, th + 0.1, 0.5 + 0.6 * noise(x * 0.28 / uMin, y * 0.28 / uMin, 71));
  const metric = (tx, ty, st) => [tx * tx / st + ty * ty * st, tx * ty * (1 / st - st), ty * ty / st + tx * tx * st];
  const Smax = (P.stretch + P.lens) * (1 + P.stretchVary);
  // ---- the cells: one seed each, scattered so that no two overlap (measured in the metric) ----
  const sx = [], sy = [], sr = [], sg = [], ghost = [], su = [], sid = [], sm = [], stx = [], sty = [], segg = [], sox = [], soy = [];
  const cell = Math.max(0.5 * uMin, 0.45 * P.large * (1 + P.vary) * 1.6 * Math.max(...S.map(s => s.u))), grid = new Map(), gk = (i, j) => i * 73856093 ^ j * 19349663;
  const rMax = P.large * (1 + P.vary) * 1.6 * Math.max(...S.map(s => s.u));
  const fits = (x, y, r, m) => {
    const reach = Math.ceil((r + rMax) * Math.sqrt(Smax) / cell), ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      const list = grid.get(gk(i, j)); if (!list) continue;
      for (const q of list) {
        const dx = sx[q] - x, dy = sy[q] - y, n = sm[q], d2 = 0.5 * ((m[0] + n[0]) * dx * dx + 2 * (m[1] + n[1]) * dx * dy + (m[2] + n[2]) * dy * dy), lim = 0.93 * (r + sr[q]);
        if (d2 < lim * lim) return false;
      }
    }
    return true;
  };
  for (const s of S) {
    let st = (s.seed * 2654435761) >>> 0;
    const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let x = st; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const out = P.reach * s.u * 1.15 + 2.4 * P.large * s.u * Math.sqrt(Smax), bx = s.box[0] - out, by = s.box[1] - out, bw = s.box[2] - s.box[0] + 2 * out, bh = s.box[3] - s.box[1] + 2 * out;
    const tries = Math.min(quick ? 15000 : 60000, Math.ceil(bw * bh / (s.u * s.u) * (quick ? 20 : 70)));
    for (let t = 0, miss = 0; t < tries && miss < (quick ? 1200 : 5000); t++) {
      const x = bx + rnd() * bw, y = by + rnd() * bh, nb = nearest(x, y);
      if (nb.d > nb.R + 2.3 * P.large * nb.u) { miss++; continue; }
      const f = clamp(nb.d / Math.max(nb.R, 1e-6), 0, 1);
      let r = nb.u * (P.small + (P.large - P.small) * Math.pow(clamp(f / 0.6, 0, 1), 0.85)) * (1 - P.vary + 2 * P.vary * rnd());
      if (f > 0.6 && f < 1 && rnd() < P.giant) r *= 1.6;      // a giant cell
      // its direction: the river's, swirled a little (more further out); its stretch: the zone's, varied per cell
      const sw = P.swirl * noise(x * 0.3 / nb.u, y * 0.3 / nb.u, 131) * (0.35 + 0.65 * f), cs = Math.cos(sw), sn = Math.sin(sw), tx = nb.tx * cs - nb.ty * sn, ty = nb.tx * sn + nb.ty * cs;
      const m = metric(tx, ty, Math.max(1, stretchAt(x, y) * (1 + P.stretchVary * (2 * rnd() - 1)))), eg = 1 + P.egg * (2 * rnd() - 1);
      if (!fits(x, y, r, m)) { miss++; continue; }
      miss = 0;
      const id = sx.length; sx.push(x); sy.push(y); sr.push(r); su.push(nb.u); sid.push((s.seed * 7919 + id * 104729) | 0); sm.push(m); stx.push(tx); sty.push(ty); segg.push(eg); sox.push(nb.ox || 0); soy.push(nb.oy || 0);
      const out2 = nb.d > nb.R;                     // past the reach: a cell that only closes the web
      ghost.push(out2);
      sg.push(out2 ? 0 : nb.u * (P.hair + (P.wall - P.hair) * Math.exp(-Math.pow(nb.d / (P.heavy * nb.u), 2))));      // the ink this cell gives its walls
      const k = gk(Math.floor(x / cell), Math.floor(y / cell)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id);
    }
  }
  const PT = [performance.now()];      // (timing of each stage, for tuning: out.prof)
  const N = sx.length;
  if (!N) { marbleCache.set(key, []); return []; }
  // ---- each cell's pressure: a firm cell (share `curvy`, and small cells more so) bulges into its softer neighbours
  // and rounds its corners - a pebble; a soft one is pushed flat, straight-sided - geometric. A closing cell has none,
  // so the web's outer cells bulge outward.
  const spres = new Float32Array(N);
  for (let s = 0; s < N; s++) { if (ghost[s]) continue; const h = hash(sid[s], 41, 601); spres[s] = (h < P.curvy ? 0.55 + 0.45 * hash(sid[s], 43, 603) : 0.25 * hash(sid[s], 47, 607)) + 0.3 * (1 - Math.min(1, sr[s] / (P.large * su[s]))); }
  // ---- each cell's structure (MARBLE_SEEDS), never the same one close by ----
  const stype = new Uint8Array(N), spar = new Float32Array(N * 6), byType = MARBLE_SEEDS.map(() => []);
  for (let s = 0; s < N; s++) {
    if (ghost[s]) continue;
    const big = sr[s] / (P.small * su[s]), ok = MARBLE_SEEDS.map((mo, i) => i === 0 || (big >= mo.min && !byType[i].some(q => Math.hypot(sx[q] - sx[s], sy[q] - sy[s]) < 3 * (sr[s] + sr[q]))));
    // (the deck: a structure used more than the least-used one counts for less - see favourLeastUsed; the plain pebble is not a structure)
    const lowS = Math.min(...MARBLE_SEEDS.map((mo, i) => i && ok[i] && mo.wt > 0 ? byType[i].length : Infinity)), wS = i => MARBLE_SEEDS[i].wt * (i ? Math.pow(0.15, Math.max(0, byType[i].length - lowS)) : 1);
    const tot = MARBLE_SEEDS.reduce((a, mo, i) => a + (ok[i] ? wS(i) : 0), 0);
    let pick = hash(sid[s], 2, 9) * tot, ty = 0;
    for (let i = 0; i < MARBLE_SEEDS.length; i++) { if (!ok[i]) continue; pick -= wS(i); if (pick <= 0) { ty = i; break; } }
    stype[s] = ty; if (ty) { byType[ty].push(s); noteDealt('marble.cells', ty); }
    const h1 = hash(sid[s], 7, 1), h2 = hash(sid[s], 9, 2), h3 = hash(sid[s], 11, 4), p = s * 6, id = MARBLE_SEEDS[ty].id;
    if (id === 'veil' || id === 'nest') { spar[p] = h1 * 2 * Math.PI; spar[p + 1] = (0.35 + 0.45 * h2) * Math.PI; spar[p + 2] = sr[s] * (0.15 + 0.2 * h3); spar[p + 3] = id === 'nest' ? 2 + (h3 > 0.6 ? 1 : 0) : 1; }
    else if (id === 'chord') {                     // an arc of a large circle passing a little off the middle of the cell
      const a = h1 * 2 * Math.PI, R = sr[s] * (2.5 + 4 * h2), off = sr[s] * (h3 - 0.5) * 0.8;
      spar[p] = sx[s] + Math.cos(a) * (R + off); spar[p + 1] = sy[s] + Math.sin(a) * (R + off); spar[p + 2] = R;
    } else if (id === 'dent') {                    // a round bite pressing in from the cell's side
      const a = h1 * 2 * Math.PI, R = sr[s] * (0.2 + 0.14 * h2);
      spar[p] = sx[s] + Math.cos(a) * sr[s] * 1.05; spar[p + 1] = sy[s] + Math.sin(a) * sr[s] * 1.05; spar[p + 2] = R;
    }
  }
  // the cells at the edge of the web (a closing cell beside them); some of them are left open
  // (worked out from the cells, before the picture: a closing cell close enough to share a wall)
  const edge = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (ghost[s]) continue;
    const reach = Math.ceil((sr[s] + rMax) * 1.4 * Math.sqrt(Smax) / cell), ci = Math.floor(sx[s] / cell), cj = Math.floor(sy[s] / cell);
    search: for (let i2 = ci - reach; i2 <= ci + reach; i2++) for (let j2 = cj - reach; j2 <= cj + reach; j2++) {
      const list = grid.get(gk(i2, j2)); if (!list) continue;
      for (const q of list) {
        if (!ghost[q]) continue;
        const dx = sx[q] - sx[s], dy = sy[q] - sy[s], m = sm[s], n = sm[q], d2 = 0.5 * ((m[0] + n[0]) * dx * dx + 2 * (m[1] + n[1]) * dx * dy + (m[2] + n[2]) * dy * dy), lim = 1.3 * (sr[s] + sr[q]);
        if (d2 < lim * lim) { edge[s] = 1; break search; }
      }
    }
  }
  const open = new Uint8Array(N); for (let s = 0; s < N; s++) open[s] = edge[s] && hash(sid[s], 5, 77) < P.open ? 1 : 0;
  // ---- strands (MARBLE_STRANDS): spurs, hooks and fans from a cell's wall; drift lines past open edge cells ----
  const ston = new Int8Array(N).fill(-1), stp = new Float32Array(N * 4), byS = MARBLE_STRANDS.map(() => []), drifts = [];
  const cellK = MARBLE_STRANDS.map((s, i) => s.on === 'cell' ? i : -1).filter(i => i >= 0), driftK = MARBLE_STRANDS.findIndex(s => s.id === 'drift');
  for (let s = 0; s < N; s++) {
    if (ghost[s]) continue;
    const h1 = hash(sid[s], 19, 5), h2 = hash(sid[s], 23, 7), h3 = hash(sid[s], 29, 11);
    if (!open[s] && stype[s] === 0 && hash(sid[s], 17, 3) < P.strands) {
      const big = sr[s] / (P.small * su[s]), ok = cellK.filter(i => big >= (MARBLE_STRANDS[i].min || 0) && !byS[i].some(q => Math.hypot(sx[q] - sx[s], sy[q] - sy[s]) < 3 * (sr[s] + sr[q])));
      if (ok.length) {
        const lowT = Math.min(...ok.map(i => byS[i].length)), wT = i => MARBLE_STRANDS[i].wt * Math.pow(0.15, byS[i].length - lowT);      // (the deck)
        let pick = h1 * ok.reduce((t, i) => t + wT(i), 0), k = ok[0];
        for (const i of ok) { pick -= wT(i); if (pick <= 0) { k = i; break; } }
        noteDealt('marble.strands', k);
        ston[s] = k; byS[k].push(s);
        const id = MARBLE_STRANDS[k].id, p = s * 4;
        stp[p] = h2 * 2 * Math.PI;                                               // which side of the cell it grows from
        stp[p + 1] = sr[s] * (id === 'spur' ? 0.5 + 0.5 * h3 : id === 'hook' ? 0.8 + 0.4 * h3 : 9);      // how far in (a fan crosses)
        stp[p + 2] = id === 'fan' ? 2 + (h3 > 0.55 ? 1 : 0) : (h3 > 0.5 ? 1 : -1);  // a fan's count; a hook's way of curling
        stp[p + 3] = id === 'fan' ? 0.16 + 0.18 * h1 : 0;                         // a fan's spread, radians between its threads
      }
    }
    if (open[s] && driftK >= 0 && hash(sid[s], 31, 13) < MARBLE_STRANDS[driftK].wt) {
      // a free hairline: from the outside of the cell, along the flow and drifting outward, with a wave and one sharp tick
      const ox2 = sox[s], oy2 = soy[s], sg2 = h1 < 0.5 ? 1 : -1, tx = stx[s] * sg2, ty = sty[s] * sg2, dl = Math.hypot(tx + 0.35 * ox2, ty + 0.35 * oy2) || 1;
      const dvx = (tx + 0.35 * ox2) / dl, dvy = (ty + 0.35 * oy2) / dl, Ld = sr[s] * (3 + 2 * h2), A = 0.05 * sr[s], lam = sr[s] * (0.9 + 0.6 * h3), ph = h3 * 6.28;
      const st = Ld * (0.3 + 0.35 * h2), Ht = sr[s] * (0.3 + 0.2 * h3) * (h2 < 0.5 ? 1 : -1), tw = 0.03 * Ld, pts = [], kap = (h3 - 0.5) * 1.2 / sr[s], curl = h1 > 0.6, NS = 60, du = Ld / NS;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, cx = sx[s] + ox2 * sr[s] * 0.9, cy = sy[s] + oy2 * sr[s] * 0.9, ang = Math.atan2(dvy, dvx);
      for (let n = 0; n <= NS; n++) {      // (a long sweep that bends one way; some curl over at the end)
        const u = du * n, lat = A * Math.sin(2 * Math.PI * u / lam + ph) + Ht * Math.max(0, 1 - Math.abs(u - st) / tw);
        const px = cx - Math.sin(ang) * lat, py = cy + Math.cos(ang) * lat;
        pts.push(px, py); bx0 = Math.min(bx0, px); bx1 = Math.max(bx1, px); by0 = Math.min(by0, py); by1 = Math.max(by1, py);
        ang += kap * du * (curl && n > 0.8 * NS ? 7 : 1); cx += Math.cos(ang) * du; cy += Math.sin(ang) * du;
      }
      drifts.push({ pts, box: [bx0, by0, bx1, by1] });
    }
  }
  const driftAt = (x, y, w) => {                     // how deep in a drift line a point is (minus: outside it)
    let best = -Infinity;
    for (const d of drifts) {
      if (x < d.box[0] - 2 * w || x > d.box[2] + 2 * w || y < d.box[1] - 2 * w || y > d.box[3] + 2 * w) continue;
      const P2 = d.pts, n = P2.length / 2 - 1;
      for (let k = 0; k < n; k++) {
        const ax = P2[2 * k], ay = P2[2 * k + 1], dx = P2[2 * k + 2] - ax, dy = P2[2 * k + 3] - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
        const u = (k + t) / n, ww = w * Math.min(1, u / 0.12, (1 - u) / 0.2);      // (tapers at both ends)
        best = Math.max(best, ww - Math.hypot(x - ax - t * dx, y - ay - t * dy));
      }
    }
    return best;
  };
  PT.push(performance.now());
  // ---- the picture ----
  let step = (P.hair * uMin) * (quick ? 2.6 : 1.15);
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (let i = 0; i < N; i++) { if (ghost[i]) continue; const e = 2 * sr[i] * Math.sqrt(Smax); X0 = Math.min(X0, sx[i] - e); X1 = Math.max(X1, sx[i] + e); Y0 = Math.min(Y0, sy[i] - e); Y1 = Math.max(Y1, sy[i] + e); }
  if (!(X1 > X0)) { marbleCache.set(key, []); return []; }
  for (const d of drifts) { X0 = Math.min(X0, d.box[0] - 0.05); Y0 = Math.min(Y0, d.box[1] - 0.05); X1 = Math.max(X1, d.box[2] + 0.05); Y1 = Math.max(Y1, d.box[3] + 0.05); }      // (drift lines run out past the web)
  const cap = quick ? 2.2e5 : P.samples;      // (samples in the picture: more makes finer hairlines but a slower web; 1.6e6 took 8 s for a three-river letter)
  while (((X1 - X0) / step + 3) * ((Y1 - Y0) / step + 3) > cap) step *= 1.15;
  const W = Math.ceil((X1 - X0) / step) + 3, H = Math.ceil((Y1 - Y0) / step) + 3, ox = X0 - step, oy = Y0 - step, M = W * H;
  const hairMin = P.hairStep * step;      // (thinner than this, a hairline breaks into dashes on the sample grid)
  PT.push(performance.now());
  // the walls wander a little: every sample is read at a nudged place
  const wx = new Float32Array(M), wy = new Float32Array(M), wA = P.warp * uMin, wf = 0.55 / uMin, bA = P.bend * uMin, bf = 0.3 / uMin;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const x = ox + (c + 0.5) * step, y = oy + (r + 0.5) * step, i = r * W + c;
    wx[i] = x + wA * noise(x * wf, y * wf, 17) + bA * noise(x * bf, y * bf, 83); wy[i] = y + wA * noise(x * wf + 31.7, y * wf - 12.3, 29) + bA * noise(x * bf - 7.1, y * bf + 19.9, 89);
  }
  PT.push(performance.now());
  // for every sample, its five nearest seeds by power distance, each seed measuring in its own stretch (|p - s|^2 - r^2:
  // big cells hold their size; a cell's stretch is the flow's where it was placed, so its walls stay where they are)
  const K = 5, ix = new Int32Array(M * K).fill(-1), pd = new Float32Array(M * K).fill(Infinity);
  for (let s = 0; s < N; s++) {
    // (the box this cell scans: its own stretched reach, long along its direction and short across - not the most stretched cell's)
    const ms0 = sm[s], trs = ms0[0] + ms0[2], Ss = 0.5 * (trs + Math.sqrt(Math.max(trs * trs - 4, 0))), Ra = 1.7 * sr[s] * Math.sqrt(Ss) * Math.max(1, segg[s]), Rc = 1.7 * sr[s] / Math.sqrt(Ss), pad = 0.35 * su[s] + wA + bA;
    const hx = Math.hypot(Ra * stx[s], Rc * sty[s]) + pad, hy = Math.hypot(Ra * sty[s], Rc * stx[s]) + pad, rad = hx, c0 = Math.max(0, Math.floor((sx[s] - hx - ox) / step)), c1 = Math.min(W - 1, Math.ceil((sx[s] + hx - ox) / step));
    const r0 = Math.max(0, Math.floor((sy[s] - hy - oy) / step)), r1 = Math.min(H - 1, Math.ceil((sy[s] + hy - oy) / step)), w2 = sr[s] * sr[s], ms = sm[s], Mx = ms[0], My = ms[1], Mz = ms[2], tx = stx[s], ty = sty[s], ek = segg[s] - 1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * W + c, ex = wx[i] - sx[s], ey = wy[i] - sy[s], al = Math.max(ex * tx + ey * ty, 0) * ek, dx = ex + al * tx, dy = ey + al * ty, v = Mx * dx * dx + 2 * My * dx * dy + Mz * dy * dy - w2, b = i * K;
      if (v >= pd[b + K - 1]) continue;
      let k = K - 1; while (k > 0 && pd[b + k - 1] > v) { pd[b + k] = pd[b + k - 1]; ix[b + k] = ix[b + k - 1]; k--; }
      pd[b + k] = v; ix[b + k] = s;
    }
  }
  const vwD = Math.max(1.25 * hairMin, 0.75 * P.hair * uMin);
  // ---- how deep in the ink each sample is: the walls to its neighbours, melted together where they meet ----
  const threadSeen = new Int32Array(MARBLE_THREADS.length), threadWalls = new Set(), holeMarks = [];
  const wallMarked = new Set();
  const NX = new Float64Array(K + 1), NY = new Float64Array(K + 1), ES = new Float64Array(K + 1), ribS = new Map();
  const rib = (key, ord, px, py, w) => { let L = ribS.get(key); if (!L) ribS.set(key, L = []); L.push(ord, px, py, w, 0); };      // (fine lines: per wall, samples of where it runs and how heavy)
  const AL = new Float64Array(K + 1), WL = new Int32Array(K + 1), TT = new Int8Array(K + 1), hwU = Math.max(hairMin, P.hair * uMin);
  const SW = new Float64Array(K + 1), EO = new Float64Array(K + 1), WK = new Int8Array(K + 1), slitK = MARBLE_STRANDS.findIndex(s => s.id === 'slit'), beadK = MARBLE_STRANDS.findIndex(s => s.id === 'beads');
  PT.push(performance.now());
  const D = new Float32Array(M).fill(-Infinity);      // how deep in the ink each sample is (holes are cut into this, then it is traced)
  const F = new Float32Array(M), E = new Float64Array(K + 1), G = new Float64Array(K + 1), J = new Int32Array(K + 1), GH = new Uint8Array(K + 1), V = new Float64Array(K + 1), ORD = new Int32Array(K + 1);
  for (let i = 0; i < M; i++) {
    const b = i * K, a = ix[b];
    if (a < 0 || ghost[a]) { if (drifts.length && !P.vector) { const dd = driftAt(wx[i], wy[i], vwD); if (dd > -3 * step) D[i] = dd; } continue; }      // (past the web: only drift lines)
    const x = wx[i], y = wy[i], ma = sm[a], Mx = ma[0], My = ma[1], Mz = ma[2], tr = Mx + Mz, St = 0.5 * (tr + Math.sqrt(Math.max(tr * tr - 4, 0)));
    const cn = Math.sqrt(Math.max(pd[b] + sr[a] * sr[a], 0)) / sr[a];      // how far out in its cell, 1 = its radius
    if (cn > 2.6) continue;
    const f = clamp(1 - sg[a] / (P.wall * su[a] || 1), 0, 1), ty = open[a] ? 'pebble' : MARBLE_SEEDS[stype[a]].id, p6 = a * 6;
    // (deep inside a plain cell, further from any wall than the heaviest wall and corner reach: paper - no need to work it out)
    if (ty === 'pebble' && ston[a] < 0 && (0.72 - cn) * sr[a] / Math.sqrt(St) > 0.32 * su[a] + 0.4 * P.round * sr[a] + su[a] * P.pool) continue;
    let nv = 0;
    const wnz = 0.8 + 0.35 * noise(x * 1.7 / su[a], y * 1.7 / su[a], 53);      // (the wall's weight wanders along it: once per sample)
    for (let k = 1; k < K; k++) {
      const j = ix[b + k];
      if (j < 0) break;
      if (ghost[j] && open[a]) continue;           // an open cell: no wall closes it
      const dx = sx[j] - sx[a], dy = sy[j] - sy[a], mj = sm[j], ax0 = x - sx[a], ay0 = y - sy[a], bx0 = x - sx[j], by0 = y - sy[j];
      const la = Math.max(ax0 * stx[a] + ay0 * sty[a], 0) * (segg[a] - 1), lb = Math.max(bx0 * stx[j] + by0 * sty[j], 0) * (segg[j] - 1);
      const ax = ax0 + la * stx[a], ay = ay0 + la * sty[a], bx = bx0 + lb * stx[j], by = by0 + lb * sty[j];
      const gx = mj[0] * bx + mj[1] * by - (Mx * ax + My * ay), gy = mj[1] * bx + mj[2] * by - (My * ax + Mz * ay), gl = Math.hypot(gx, gy) || 1e-6;
      E[nv] = (pd[b + k] - pd[b]) / (2 * gl);      // how far to the wall, in the page's own units (first order: exact near it)
      GH[nv] = ghost[j] ? 1 : 0; J[nv] = j; NX[nv] = gx / gl; NY[nv] = gy / gl;
      {      // the thread is not a clean arc: it wanders in short straight runs with small kinks, and sways slowly. Both sides
        // of a wall work it out alike (its own seed, its own along-coordinate, sizes from the whole drawing), so it moves as one
        const lo = Math.min(a, j), hi = Math.max(a, j), ddx = sx[hi] - sx[lo], ddy = sy[hi] - sy[lo], dl0 = Math.hypot(ddx, ddy) || 1e-6, wl = (hash(lo, hi, 401) * 1e6) | 0;
        const alg = ((x - 0.5 * (sx[lo] + sx[hi])) * -ddy + (y - 0.5 * (sy[lo] + sy[hi])) * ddx) / dl0;
        const tk = threadOf(wl), tt = MARBLE_THREADS[tk]; noteDealt('marble.threads', tk);      // (a wall's thread is fixed by the wall, so both its sides agree: not dealt)
        AL[nv] = alg; WL[nv] = wl; TT[nv] = tk;
        let off = P.jitter * hwU * (tt.jit ?? 1) * ((tt.kink ?? 1) * nlin(alg / (0.06 * uMin), wl) + 1.6 * (tt.sway ?? 1) * noise(alg / (0.3 * uMin), 0.5, wl + 7));
        if (tt.wave) off += tt.wave * hwU * Math.sin(2 * Math.PI * alg / (0.22 * uMin) + (wl % 97));
        if (tt.step) off += tt.step * hwU * (2 * hash(Math.floor(alg / (0.15 * uMin)), wl, 509) - 1);
        if (P.bow > 0) { const Lh = 0.6 * (sr[lo] + sr[hi]), ub = clamp(alg / Lh, -1, 1); off += P.bow * (spres[lo] - spres[hi]) * (1 - ub * ub) * Lh * 0.22; }      // (the wall bows into the softer cell; its ends stay put)
        E[nv] += (a === lo ? 1 : -1) * off;
        ES[nv] = E[nv]; E[nv] = Math.abs(E[nv]);      // (a wall moved off its dividing line: past it is the other cell's paper, not ink - so the distance has no sign; the signed one places the fine line)
      }
      if (ghost[j]) G[nv] = Math.max(2.6 * hairMin, 2 * P.hair * su[a]);
      else {
        const dl = Math.hypot(dx, dy) || 1e-6, q = (Mx * dx * dx + 2 * My * dx * dy + Mz * dy * dy) / (dl * dl), across = St > 1.001 ? clamp((q - 1 / St) / (St - 1 / St), 0, 1) : 0.5;
        const jh = hash(Math.min(a, j), Math.max(a, j), 41), jit = (0.3 + 1.25 * jh * jh) * wnz;
        G[nv] = 0.5 * (sg[a] + sg[j]) * jit * (1 - 0.5 * P.along + P.along * across);      // (across = 1: the wall runs along the flow)
      }
      nv++;
    }
    if (ty === 'dent' && !edge[a]) { let ew = Infinity; for (let q = 0; q < nv; q++) if (E[q] < ew) ew = E[q];
      E[nv] = Math.max(Math.hypot(x - spar[p6], y - spar[p6 + 1]) - spar[p6 + 2], ew - 2.2 * spar[p6 + 2]);      /* (only where it reaches a wall: a bite, never a loose dot) */ G[nv] = 0; GH[nv] = 0; J[nv] = -2; nv++; }
    let depth = -Infinity, eMin = Infinity;
    if (nv) {
      for (let p = 0; p < nv; p++) {
        if (J[p] >= 0 && E[p] < eMin) eMin = E[p];
        if (GH[p] && P.vector && J[p] >= 0) {      // a closing wall (the web's outer edge): a fine line, not traced
          let eo2 = Infinity; for (let q = 0; q < nv; q++) if (q !== p && E[q] < eo2) eo2 = E[q];
          if (E[p] < 0.8 * step && E[p] <= eo2) { const lo3 = Math.min(a, J[p]), hi3 = Math.max(a, J[p]), key = lo3 * 65536 + hi3; let L = ribS.get(key); if (!L) ribS.set(key, L = []); L.push(AL[p], ox + (i % W + 0.5) * step - NX[p] * ES[p], oy + (Math.floor(i / W) + 0.5) * step - NY[p] * ES[p], P.hair * su[a] * 1.3 * P.threadScale * Math.max(0.55, 1 + P.pulse * noise(AL[p] / (0.12 * uMin), 1.5, WL[p] + 11)), 0); }
          G[p] = 0; continue;
        }
        if (GH[p] || J[p] < 0) continue;
        let eo = Infinity; for (let q = 0; q < nv; q++) if (q !== p && E[q] < eo) eo = E[q];
        let g = G[p] * (1 + P.taper * Math.exp(-eo / (0.45 * sr[a])));      // flaring toward the junction
        if (f > 0.55 && hash(Math.min(a, J[p]), Math.max(a, J[p]), 63) < P.breaks) { const kb = clamp((0.5 * sr[a] - eo) / (0.2 * sr[a]), 0, 1); g = kb < 0.3 ? 0 : g * kb; }      // a broken hairline: it ends, not fades into dots
        if (open[a]) g *= clamp((2.1 - cn) / 0.9, 0, 1);      // an open cell's walls run out as they leave it
        WK[p] = 0;
        // the thread's weight changes along it: pulses and thin runs; at a tension point (where it meets heavier ink) it
        // flares by an amount of its own at each end; now and then it breaks for a short way and picks up again
        if (g > 0) {
          const tt = MARBLE_THREADS[TT[p]], rs2 = Math.min(sr[a], sr[J[p]]), endS = hash(WL[p], AL[p] > 0 ? 1 : 2, 419), lo2 = Math.min(a, J[p]), hi2 = Math.max(a, J[p]);
          const ua = clamp(AL[p] / (0.6 * (sr[lo2] + sr[hi2])), -1, 1);      // (where along the wall, -1 to 1 from end to end, alike on both sides)
          g *= (tt.w ?? 1) * Math.max(0.55, 1 + P.pulse * (tt.pulse ?? 1) * (Math.max(0, noise(AL[p] / (0.12 * uMin), 1.5, WL[p] + 11)) - 0.4 * Math.max(0, -noise(AL[p] / (0.35 * uMin), 2.5, WL[p] + 13))));
          g *= 1 + P.tension * (tt.tension ?? 1) * endS * endS * Math.exp(-eo / (0.1 * rs2));
          if (tt.taper1) g *= 0.6 + 2.2 * sstep(-1, 1, ua * (hash(WL[p], 5, 431) < 0.5 ? 1 : -1));
          if (tt.pinch) g *= 0.7 + 1.8 * ua * ua;
          if (tt.swell) g *= 0.8 + 1.8 * (1 - ua * ua);
          if (tt.knots) { const fr = AL[p] / (0.2 * uMin) - Math.floor(AL[p] / (0.2 * uMin)); g *= 1 + 2 * tt.knots * Math.exp(-Math.pow((fr - 0.5) / 0.1, 2)); }
          if ((hash(WL[p], 3, 421) < P.gaps || tt.fray) && eo > 0.15 * rs2 && nlin(AL[p] / ((tt.fray ? 0.12 : 0.25) * uMin), WL[p] + 17) < (tt.fray ? -0.3 : -0.55)) g = 0;
          if (tt.stitch && eo > 0.1 * rs2) { const sv = AL[p] / (0.14 * uMin) + hash(WL[p], 7, 433); if (sv - Math.floor(sv) < 0.22) g = 0; }
          if (threadSeen[TT[p]] < 3 && Math.abs(E[p]) < step && eo > 0.3 * rs2 && sg[a] + sg[J[p]] < 3 * P.hair * su[a] && !threadWalls.has(WL[p])) { threadWalls.add(WL[p]); threadSeen[TT[p]]++; holeMarks.push(['thread:' + tt.id, ox + (i % W + 0.5) * step, oy + (Math.floor(i / W) + 0.5) * step]); }      // (the sample's own place, not its nudged one)      // (where to look at each kind, for the close-up rig)
          // a thin thread is drawn as a fine line of its own (any weight, as fine as the reference's); the picture keeps
          // only where it is heavy (its cusps at tension points). Samples next to the wall are put back onto it and kept.
          const vec = P.vector && g < 3 * hairMin;
          if (vec) {
            if (E[p] < 0.8 * step && E[p] <= eo) {
              const key = lo2 * 65536 + hi2, cx = ox + (i % W + 0.5) * step, cy = oy + (Math.floor(i / W) + 0.5) * step;
              let L = ribS.get(key); if (!L) ribS.set(key, L = []);
              L.push(AL[p], cx - NX[p] * ES[p], cy - NY[p] * ES[p], g * (P.threadScale + (1 - P.threadScale) * sstep(hairMin, 3 * hairMin, g)), tt.twin ? 1 : 0);      // (only the thinnest go finer; medium walls keep their weight)
            }
            g = g >= P.thinAt * hairMin && eo < 0.18 * rs2 ? g : 0;      // (the picture keeps only the cusp where it meets the junction; a pulse mid-thread stays in the fine line)
          } else {
            g = Math.max(g, (tt.floor ?? 1) * hairMin);      // (traced: never thinner than the picture can hold)
            if (tt.twin && !edge[a] && !edge[J[p]]) { WK[p] = 3; SW[p] = 1.2 * hairMin; g = Math.max(g, SW[p] + 1.3 * hairMin); }      // (a sliver narrower than a sample breaks into dashes)
          }
        }
        // the wall's strand: a slit (twin hairlines round a sliver of paper) or a row of beads (holes along a heavy wall)
        const lo = Math.min(a, J[p]), hi = Math.max(a, J[p]), hw = hash(lo, hi, 223), heavy = 0.5 * (sg[a] + sg[J[p]]) > 0.35 * P.wall * su[a];
        if (WK[p] !== 3) WK[p] = 0; EO[p] = eo;
        if (WK[p] === 3 || edge[a] || edge[J[p]]) { G[p] = g; continue; }      // (not on the web's edge: there they make ragged doubled borders)
        if (g > 0 && slitK >= 0 && hw < MARBLE_STRANDS[slitK].wt) { WK[p] = 1; SW[p] = Math.max(2 * hairMin, 0.25 * (sg[a] + sg[J[p]])); g = Math.max(g, SW[p] + Math.max(1.4 * hairMin, 0.45 * g)); }
        else if (g > 4 * hairMin && heavy && beadK >= 0 && hw > 1 - MARBLE_STRANDS[beadK].wt) { WK[p] = 2; SW[p] = Math.max(2 * hairMin, 0.22 * (sg[a] + sg[J[p]])); g = Math.max(g, SW[p] + 1.4 * hairMin); }      // (only walls heavy enough for holes that read as beads, not dots)
        if (WK[p] === 1 || WK[p] === 2) { const kk = WK[p] === 1 ? slitK : beadK; noteDealt('marble.strands', kk); if (!wallMarked.has(kk)) { wallMarked.add(kk); holeMarks.push([MARBLE_STRANDS[kk].id, (sx[a] + sx[J[p]]) / 2, (sy[a] + sy[J[p]]) / 2]); } }      // (where to look, for the Seed library)
        G[p] = g;
      }
      for (let p = 0; p < nv; p++) { V[p] = E[p] - G[p]; ORD[p] = p; }
      for (let p = 1; p < nv; p++) { const o = ORD[p]; let q = p; while (q > 0 && V[ORD[q - 1]] > V[o]) { ORD[q] = ORD[q - 1]; q--; } ORD[q] = o; }
      // junction pools: each cell pools its own corners by its own amount (one per cell, so the outline never jumps)
      const hp = hash(sid[a], 13, 37), hv = clamp((sg[a] / (su[a] || 1) - P.hair) / Math.max(P.wall - P.hair, 1e-6), 0, 1);
      const kf = (P.round * (0.55 + 0.25 * P.pools * hp) + P.cornerRound * spres[a]) * sr[a] + su[a] * P.pool * hv * hv * (0.45 + P.pools * hp * hp) + 1e-6;      // (hv: how close to the river this cell is, 1 on the line - pools belong to the river, not to the light walls far out)      // (the corner rounding varies a little; the pooled ink, which only crowds where cells are small, a lot)
      let m = V[ORD[0]];
      for (let p = 1; p < nv; p++) { const v = V[ORD[p]], h = Math.max(kf - Math.abs(m - v), 0) / kf; m = Math.min(m, v) - h * h * kf * 0.25; }
      depth = -m;
      // the ink's edge is a little ragged, not vector-clean (only near the edge, and never enough to break a hairline)
      if (P.rough > 0 && depth > -2 * hairMin && depth < 3 * hairMin) depth += P.rough * hairMin * noise(x / (2.5 * step), y / (2.5 * step), 433);
      // where the web closes, the closing wall is a hairline that follows the rounded corner; beyond it nothing
      const hwE = Math.max(2.6 * hairMin, 2 * P.hair * su[a]);
      if (GH[ORD[0]] && depth > hwE) depth = hwE - (depth - hwE);
      // the walls' strands, cut out of the ink
      for (let p = 0; p < nv; p++) {
        if (!WK[p] || J[p] < 0 || GH[p]) continue;
        const rs = Math.min(sr[a], sr[J[p]]);      // (both sides of the wall cut their half with the same numbers, so the cut meets itself)
        if (WK[p] === 3) { if (EO[p] > 0.08 * rs && E[p] < SW[p]) depth = Math.min(depth, E[p] - SW[p]); continue; }      // (a twin thread: the sliver along its middle)
        if (WK[p] === 1) { const sw = SW[p] * sstep(0.1 * rs, 0.45 * rs, EO[p]); if (sw > 1.3 * hairMin && E[p] < sw) depth = Math.min(depth, E[p] - sw); }
        else if (EO[p] > 0.12 * rs) {
          const lo = Math.min(a, J[p]), hi = Math.max(a, J[p]), ddx = sx[hi] - sx[lo], ddy = sy[hi] - sy[lo], dl = Math.hypot(ddx, ddy) || 1;
          const along = ((x - 0.5 * (sx[lo] + sx[hi])) * -ddy + (y - 0.5 * (sy[lo] + sy[hi])) * ddx) / dl, rw = SW[p], rl = 2.4 * rw, sp = 2.8 * rl, ph = hash(lo, hi, 227) * sp;
          const c = Math.round((along - ph) / sp) * sp + ph, ev = Math.hypot((along - c) / rl, E[p] / rw) - 1;
          if (ev < 0) depth = Math.min(depth, ev * rw);
        }
      }
    }
    // the cell's structure
    const vw0 = Math.max(1.25 * hairMin, 0.75 * P.hair * su[a]);
    if ((ty === 'veil' || ty === 'nest') && eMin > 0.6 * spar[p6 + 2]) {
      const ang = Math.atan2(y - sy[a], x - sx[a]), da = Math.abs(((ang - spar[p6]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
      for (let n = 0; n < spar[p6 + 3]; n++) {
        const t = 1 - da / (spar[p6 + 1] * (1 - 0.22 * n));
        if (t <= 0) continue;
        const ring = sr[a] * (1 - 0.0) - spar[p6 + 2] * (1 + 0.9 * n) * sstep(0, 0.7, t), vw = vw0 * Math.sqrt(clamp(2.5 * t, 0, 1));
        if (P.vector) {      // (a fine line: this sample put back onto the ring, along the line from the seed)
          const dd = cn * sr[a] - ring, rl = Math.hypot(x - sx[a], y - sy[a]) || 1e-9, k2 = dd * rl / Math.max(cn * sr[a], 1e-9);
          if (Math.abs(k2) < 0.8 * step) { const sd = (((ang - spar[p6]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); rib(-(a * 16 + n + 1), sd * sr[a], ox + (i % W + 0.5) * step - (x - sx[a]) / rl * k2, oy + (Math.floor(i / W) + 0.5) * step - (y - sy[a]) / rl * k2, 0.75 * P.hair * su[a] * P.threadScale * 1.3 * Math.sqrt(clamp(2.5 * t, 0, 1))); }
        } else depth = Math.max(depth, vw - Math.abs(cn * sr[a] - ring));
      }
    } else if (ty === 'chord' && eMin < Infinity) {
      const rO = Math.hypot(x - spar[p6], y - spar[p6 + 1]) || 1e-9, d = Math.abs(rO - spar[p6 + 2]);
      if (P.vector) { const k2 = rO - spar[p6 + 2]; if (Math.abs(k2) < 0.8 * step) { const a0 = Math.atan2(sy[a] - spar[p6 + 1], sx[a] - spar[p6]), sd = ((Math.atan2(y - spar[p6 + 1], x - spar[p6]) - a0) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI; rib(-(a * 16 + 8), sd * spar[p6 + 2], ox + (i % W + 0.5) * step - (x - spar[p6]) / rO * k2, oy + (Math.floor(i / W) + 0.5) * step - (y - spar[p6 + 1]) / rO * k2, P.hair * su[a] * P.threadScale * (1 + 1.5 * Math.exp(-eMin / (0.15 * sr[a])))); } }
      else depth = Math.max(depth, vw0 * (1 + 1.5 * Math.exp(-eMin / (0.15 * sr[a]))) - d);      // (it thickens a little where it meets the wall)
    }
    // the cell's strand: a spur or hook from one side of its wall, or a fan of threads across it
    if (ston[a] >= 0 && eMin < Infinity) {
      const sid2 = MARBLE_STRANDS[ston[a]].id, q4 = a * 4, ux = Math.cos(stp[q4]), uy = Math.sin(stp[q4]), rx = x - sx[a], ry = y - sy[a];
      if (sid2 === 'fan') {
        const fx = sx[a] + ux * sr[a] * 1.25, fy = sy[a] + uy * sr[a] * 1.25, n = stp[q4 + 2];
        for (let k = 0; k < n; k++) {
          const o = stp[q4 + 3] * (k - (n - 1) / 2), dx = -(ux * Math.cos(o) - uy * Math.sin(o)), dy = -(ux * Math.sin(o) + uy * Math.cos(o)), vx = x - fx, vy = y - fy;
          const ld = vx * dx + vy * dy; if (ld < 0) continue;
          const lt = vx * dy - vy * dx - (hash(sid[a], 37, 3) - 0.5) * 0.5 * ld * ld / sr[a];
          if (P.vector) { if (Math.abs(lt) < 0.8 * step) rib(-(a * 16 + 9 + k), ld, ox + (i % W + 0.5) * step - dy * lt, oy + (Math.floor(i / W) + 0.5) * step + dx * lt, P.hair * su[a] * P.threadScale * (1 + 1.3 * Math.exp(-eMin / (0.12 * sr[a])))); }
          else depth = Math.max(depth, vw0 * (1 + 1.3 * Math.exp(-eMin / (0.12 * sr[a]))) - Math.abs(lt));
        }
      } else if (rx * ux + ry * uy > 0 && eMin < stp[q4 + 1]) {
        const t = eMin / stp[q4 + 1], lat = rx * uy - ry * ux, tgt = sid2 === 'hook' ? stp[q4 + 2] * stp[q4 + 1] * 1.1 * Math.pow(t, 2.2) : stp[q4 + 2] * stp[q4 + 1] * 0.12 * t * t;      // (a spur bends a little too)
        const fw = 0.75 + 0.6 * Math.pow(1 - t, 0.8) + 1.2 * Math.exp(-eMin / (0.06 * sr[a])), lt = lat - tgt;
        if (P.vector) { if (Math.abs(lt) < 0.8 * step) rib(-(a * 16 + 12), rx * ux + ry * uy, ox + (i % W + 0.5) * step - uy * lt, oy + (Math.floor(i / W) + 0.5) * step + ux * lt, P.hair * su[a] * P.threadScale * fw); }
        else depth = Math.max(depth, vw0 * fw - Math.abs(lt));      // (a hairline, flaring only where it leaves the wall)
      }
    }
    if (!P.vector && open[a] && drifts.length && cn > 1.05) depth = Math.max(depth, driftAt(x, y, vwD));      // (outside the cell only: drift runs in open paper)
    D[i] = depth;
  }
  // ---- holes (MARBLE_HOLES): small holes cut into heavy ink after it is worked out, read off 3x close-ups of the ----
  // reference (_test/rib-out/mholes-*.png). A hole sits at a site: the deepest point of a pool or of a wall (a local
  // maximum of the ink's depth on a coarse grid). It is sized to the ink there and keeps a rim to the paper, and no hole
  // stands next to another of its kind.
  PT.push(performance.now());
  if (P.holes > 0) {
    const bs = Math.max(3, Math.round(0.22 * uMin / step)), BW = Math.ceil(W / bs), BH = Math.ceil(H / bs), bi = new Int32Array(BW * BH).fill(-1), bv = new Float32Array(BW * BH).fill(-Infinity);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c, k = Math.floor(r / bs) * BW + Math.floor(c / bs); if (D[i] > bv[k]) { bv[k] = D[i]; bi[k] = i; } }
    const D0 = D.slice(), rimMin = 1.3 * hairMin, placedH = MARBLE_HOLES.map(() => []);
    const dAt = (x, y) => { const c = Math.round((x - ox) / step - 0.5), r = Math.round((y - oy) / step - 0.5); return c < 0 || r < 0 || c >= W || r >= H ? -1 : D0[r * W + c]; };
    // cut a shape out of the ink (sdf < 0 inside it); free: a neck that may break through the rim to the paper
    const carve = (sdf, cx, cy, R, free) => {
      const c0 = Math.max(0, Math.floor((cx - R - ox) / step)), c1 = Math.min(W - 1, Math.ceil((cx + R - ox) / step)), r0 = Math.max(0, Math.floor((cy - R - oy) / step)), r1 = Math.min(H - 1, Math.ceil((cy + R - oy) / step));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * W + c; if (!free && D0[i] < rimMin) continue;
        const v = sdf(ox + (c + 0.5) * step, oy + (r + 0.5) * step); if (v < D[i]) D[i] = v;
      }
    };
    const room = (cx, cy, r) => dAt(cx, cy) >= r + Math.max(1.5 * rimMin, 0.45 * r);      // (does the ink at this point hold a hole this big, with a rim?)
    const circ = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;
    // (distance to an ellipse, close to the true one outside it too - a long thin hole's rim check needs that)
    const ell = (cx, cy, ra, rc, ux, uy) => (x, y) => { const dx = x - cx, dy = y - cy, a = dx * ux + dy * uy, b = dy * ux - dx * uy, k0 = Math.hypot(a / ra, b / rc), k1 = Math.hypot(a / (ra * ra), b / (rc * rc)); return k1 > 1e-12 ? k0 * (k0 - 1) / k1 : -Math.min(ra, rc); };
    const tear = (cx, cy, r0, len, ux, uy) => (x, y) => { const dx = x - cx, dy = y - cy, t = clamp((dx * ux + dy * uy) / len, 0, 1), px = cx + ux * t * len, py = cy + uy * t * len; return Math.hypot(x - px, y - py) - r0 * Math.pow(1 - t, 0.8); };
    const tri = (cx, cy, s, a0) => (x, y) => { let m = -Infinity; for (let k = 0; k < 3; k++) { const a = a0 + k * 2.0944; m = Math.max(m, (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a) - s * 0.5); } return m + 0.15 * s; };
    for (let k = 0; k < BW * BH; k++) {
      const i = bi[k], d = bv[k]; if (i < 0 || d < 2.6 * hairMin) continue;
      const bx = k % BW, by = (k - bx) / BW; let top = true;
      for (let yy = -1; yy <= 1 && top; yy++) for (let xx = -1; xx <= 1; xx++) { if (!xx && !yy) continue; const q = (by + yy) * BW + bx + xx; if (bx + xx >= 0 && bx + xx < BW && by + yy >= 0 && by + yy < BH && bv[q] > d) { top = false; break; } }
      if (!top && d < 12 * P.hair * uMin) continue;      // (a deep pool offers every one of its blocks: it holds several holes, as the reference's do)
      const c = i % W, r = (i - c) / W, a = ix[i * K]; if (a < 0 || ghost[a]) continue;
      const x = ox + (c + 0.5) * step, y = oy + (r + 0.5) * step, hs = hash(c * 7 + 13, r * 11 + 17, 307);
      if (hs > P.holes) continue;
      const ux = stx[a], uy = sty[a], vx = -uy, vy = ux, e2 = 2 * step, ew = Math.max(e2, 0.4 * (d - rimMin)), gx = dAt(x + ew, y) - dAt(x - ew, y), gy = dAt(x, y + ew) - dAt(x, y - ew), gl = Math.hypot(gx, gy) || 1, px = -gx / gl, py = -gy / gl;      // (p: the way to the nearest paper)
      const s = d - rimMin, sh = s / (P.hair * su[a]), h1 = hash(c, r, 311), h2 = hash(c, r, 313), h3 = hash(c, r, 317);
      const ok = MARBLE_HOLES.map((mo, n) => sh >= mo.min && (!mo.max || sh <= mo.max) && !placedH[n].some(q => Math.hypot(q[0] - x, q[1] - y) < 0.9 * uMin));
      const lowH = Math.min(...MARBLE_HOLES.map((mo, n) => ok[n] && mo.wt > 0 ? placedH[n].length : Infinity)), wH = n => MARBLE_HOLES[n].wt * Math.pow(0.15, Math.max(0, placedH[n].length - lowH));      // (the deck)
      const tot = MARBLE_HOLES.reduce((t, mo, n) => t + (ok[n] ? wH(n) : 0), 0); if (!(tot > 0)) continue;
      let pick = h1 * tot, ty = -1; for (let n = 0; n < MARBLE_HOLES.length; n++) { if (!ok[n]) continue; pick -= wH(n); if (pick <= 0) { ty = n; break; } }
      if (ty < 0) continue;
      // each shape is tried at full size and then smaller, and cut only where it keeps a rim of ink all round (a dry run first)
      let did = false;
      const rimNeed = 1.5 * rimMin;
      const fits = (sdf, cx, cy, R) => {
        const c0 = Math.max(0, Math.floor((cx - R - ox) / step)), c1 = Math.min(W - 1, Math.ceil((cx + R - ox) / step)), r0 = Math.max(0, Math.floor((cy - R - oy) / step)), r1 = Math.min(H - 1, Math.ceil((cy + R - oy) / step));
        for (let r2 = r0; r2 <= r1; r2++) for (let c2 = c0; c2 <= c1; c2++) if (sdf(ox + (c2 + 0.5) * step, oy + (r2 + 0.5) * step) < rimNeed && D[r2 * W + c2] < 0.3 * hairMin) return false;
        return true;
      };
      const fitCarve = (make, cx, cy, R) => { for (const k of [1, 0.78, 0.6, 0.45]) { const sdf = make(k); if (fits(sdf, cx, cy, R * k + rimNeed)) { carve(sdf, cx, cy, R * k + rimNeed); did = true; return true; } } return false; };
      const id = MARBLE_HOLES[ty].id, gap = 1.3 * hairMin;
      if (id === 'pinhole') fitCarve(k => circ(x, y, Math.max(0.9 * hairMin, 0.25 * s * k)), x, y, s);
      else if (id === 'grain') fitCarve(k => ell(x, y, 0.75 * s * k, 0.3 * s * k, ux, uy), x, y, s);
      else if (id === 'tear') { const sg2 = h2 < 0.5 ? 1 : -1; fitCarve(k => tear(x - ux * sg2 * 0.35 * s * k, y - uy * sg2 * 0.35 * s * k, 0.35 * s * k, 1.1 * s * k, ux * sg2, uy * sg2), x, y, 1.6 * s); }
      else if (id === 'cascade') { const sg2 = h2 < 0.5 ? 1 : -1; let t = -0.6 * s; for (let n = 0; n < 5; n++) { const rr = s * (0.08 + 0.06 * n); t += rr; const qx = x + ux * sg2 * t, qy = y + uy * sg2 * t, r2 = Math.min(rr, (dAt(qx, qy) - rimNeed) / 1.4); if (r2 >= 0.8 * hairMin) fitCarve(k => circ(qx, qy, r2 * k), qx, qy, r2); t += rr + gap; } }      // (each as big as it means to be, or as the ink there allows)
      else if (id === 'chain') { const n0 = 3 + Math.floor(3 * h2), sp = 0.6 * s; for (let n = 0; n < n0; n++) { const u = (n + 0.5) / n0, gr = Math.sin(Math.PI * u), t = (n - (n0 - 1) / 2) * sp, rc = s * (0.09 + 0.15 * gr), ra = Math.min(2.4 * rc, 0.46 * sp), qx = x + ux * t, qy = y + uy * t; fitCarve(k => ell(qx, qy, ra * k, rc * k, ux, uy), qx, qy, ra); } }
      else if (id === 'sliver') fitCarve(k => ell(x, y, 1.3 * s * k, Math.max(0.9 * hairMin, 0.12 * s * k), ux, uy), x, y, 1.3 * s);
      else if (id === 'twin') { const one = (k, sg2) => ell(x + vx * (0.2 * s * k + 0.5 * gap) * sg2, y + vy * (0.2 * s * k + 0.5 * gap) * sg2, 0.6 * s * k, 0.2 * s * k, ux, uy); fitCarve(k => { const a1 = one(k, 1), a2 = one(k, -1); return (X, Y) => Math.min(a1(X, Y), a2(X, Y)); }, x, y, s); }
      else if (id === 'crescent') { const an = h2 * 6.283; fitCarve(k => { const o1 = circ(x, y, 0.6 * s * k), o2 = circ(x + Math.cos(an) * 0.3 * s * k, y + Math.sin(an) * 0.3 * s * k, 0.46 * s * k); return (X, Y) => Math.max(o1(X, Y), -o2(X, Y)); }, x, y, 0.7 * s); }
      else if (id === 'satellite') { for (const o of [0.5, 0.35, 0.2]) { const qx = x + px * o * s, qy = y + py * o * s; if (fitCarve(k => circ(qx, qy, 0.22 * s * k), qx, qy, 0.22 * s)) break; } }      // (as close to the cell as the ink allows)
      else if (id === 'froth') {      // a packed huddle: each bubble as big as the ink round it allows, none touching the next
        const got = [], want = 4 + Math.floor(4 * h2);
        for (let n = 0; n < 40 && got.length < want; n++) {
          const an = hash(c, n, 331) * 6.283, rd = 0.75 * s * Math.sqrt(hash(c, n, 337)), qx = x + Math.cos(an) * rd, qy = y + Math.sin(an) * rd;
          let rr = Math.min(0.3 * s, (D[Math.max(0, Math.min(M - 1, Math.round((qy - oy) / step - 0.5) * W + Math.round((qx - ox) / step - 0.5)))] - 1.5 * rimMin) / 1.5);      // (the ink as it is now, other holes cut)
          for (const g2 of got) rr = Math.min(rr, Math.hypot(g2[0] - qx, g2[1] - qy) - g2[2] - gap);
          if (rr < Math.max(0.9 * hairMin, 0.08 * s)) continue;
          if (fitCarve(k => circ(qx, qy, rr * k), qx, qy, rr)) got.push([qx, qy, rr]);      // (checked against holes cut before it too)
        }
      }
      else if (id === 'bud') { const bx2 = x + px * 0.25 * s, by2 = y + py * 0.25 * s; if (fitCarve(k => circ(bx2, by2, 0.3 * s * k), bx2, by2, 0.3 * s)) carve(tear(bx2, by2, 0.65 * hairMin + 0.04 * s, 1.05 * d, px, py), x, y, 1.2 * d, true); }      // (its neck runs out to the cell)
      else if (id === 'wedge') fitCarve(k => tri(x, y, 0.55 * s * k, h2 * 6.283), x, y, 0.6 * s);
      else if (id === 'speckle') { const n0 = 8 + Math.floor(6 * h2); for (let n = 0; n < n0; n++) { const an = hash(r, n, 353) * 6.283, rd = 0.8 * s * Math.sqrt(hash(r, n, 359)), qx = x + Math.cos(an) * rd, qy = y + Math.sin(an) * rd, rr = Math.max(0.7 * hairMin, s * (0.04 + 0.04 * hash(r, n, 367))); fitCarve(k => circ(qx, qy, rr), qx, qy, rr); } }
      else if (id === 'split') { const w = 0.5 * hairMin + 0.03 * s; fitCarve(k => { const o1 = ell(x, y, 0.8 * s * k, 0.35 * s * k, ux, uy); return (X, Y) => Math.max(o1(X, Y), w - Math.abs((X - x) * ux + (Y - y) * uy)); }, x, y, 0.8 * s); }
      else if (id === 'kidney') { const sg2 = h2 < 0.5 ? 1 : -1; fitCarve(k => { const o1 = ell(x, y, 0.7 * s * k, 0.38 * s * k, ux, uy), o2 = circ(x + vx * sg2 * 0.42 * s * k, y + vy * sg2 * 0.42 * s * k, 0.24 * s * k); return (X, Y) => Math.max(o1(X, Y), -o2(X, Y)); }, x, y, 0.7 * s); }
      else if (id === 'scallop') {      // small holes in a row following a cell's edge, a thin line of ink between them and the cell
        const rr = Math.max(0.9 * hairMin, 0.13 * s), target = rr + 1.6 * rimMin, half = 1 + Math.floor(1.5 * h2);
        const gradAt = (qx, qy) => { const gx3 = dAt(qx + e2, qy) - dAt(qx - e2, qy), gy3 = dAt(qx, qy + e2) - dAt(qx, qy - e2), l = Math.hypot(gx3, gy3) || 1; return [gx3 / l, gy3 / l]; };
        const onto = (q) => { for (let it = 0; it < 8; it++) { const dd = dAt(q[0], q[1]) - target; if (Math.abs(dd) < 0.25 * hairMin) break; const g3 = gradAt(q[0], q[1]); q[0] -= g3[0] * dd; q[1] -= g3[1] * dd; } return Math.abs(dAt(q[0], q[1]) - target) < 0.5 * rr; };      // (moved to where the ink is just deep enough)
        const q0 = [x + px * (d - target), y + py * (d - target)];      // (start from the pool's middle toward the nearest cell, about where the row goes)
        if (onto(q0)) {
          const row = [q0.slice()];
          for (const dir of [1, -1]) { const q = q0.slice(); for (let n = 0; n < half; n++) { const g3 = gradAt(q[0], q[1]); q[0] += -g3[1] * dir * 2.9 * rr; q[1] += g3[0] * dir * 2.9 * rr; if (!onto(q)) break; row.push(q.slice()); } }
          for (const q of row) { const g3 = gradAt(q[0], q[1]); fitCarve(k => ell(q[0], q[1], 1.5 * rr * k, rr * k, -g3[1], g3[0]), q[0], q[1], 1.5 * rr); }
        }
      }
      else if (id === 'stack') { const n0 = 2 + (h2 > 0.5 ? 1 : 0); fitCarve(k => { const rc = Math.max(0.9 * hairMin, 0.07 * s * k), parts = []; for (let n = 0; n < n0; n++) { const o = (n - (n0 - 1) / 2) * (2 * rc + gap); parts.push(ell(x + vx * o, y + vy * o, 1.3 * s * k * (1 - 0.15 * Math.abs(n - (n0 - 1) / 2)), rc, ux, uy)); } return (X, Y) => { let m = Infinity; for (const f2 of parts) m = Math.min(m, f2(X, Y)); return m; }; }, x, y, 1.4 * s); }
      else if (id === 'bead') { const rc = Math.max(0.8 * hairMin, 0.35 * s); if (s - rc >= 1.2 * hairMin) fitCarve(k => ell(x, y, 2.2 * rc * k, rc * k, ux, uy), x, y, 2.2 * rc); }      // (narrow enough to leave the wall a rim each side)
      if (did) { placedH[ty].push([x, y]); noteDealt('marble.holes', ty); holeMarks.push(['hole:' + id, x, y, Math.round(sh * 10) / 10]); }
    }
  }
  PT.push(performance.now());
  for (let i = 0; i < M; i++) F[i] = D[i] === -Infinity ? 0 : Math.exp(clamp(D[i] / step, -20, 20));
  const out = [];
  for (const loop of isoLoops(F, W, H)) {
    const pts = [];
    for (const [gx, gy] of loop) {
      const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
    }
    if (pts.length >= 4) out.push(smoothLoop(pts));
  }
  // ---- the fine lines: each thin wall's samples, in order along it, averaged, smoothed and drawn as a ribbon ----
  if (ribS.size || (P.vector && drifts.length)) {
    let sgn = 1, big = 0;
    for (const c of out) { let A = 0; const n = c.length; for (let q = 0; q < n; q++) { const p1 = c[q], p2 = c[(q + 1) % n]; A += p1[1] * p2[2] - p2[1] * p1[2]; } if (Math.abs(A) > big) { big = Math.abs(A); sgn = Math.sign(A) || 1; } }      // (the web's own outline: the largest)
    const ribbon = (run, off, wmul) => {      // run: [x, y, w, nx, ny]; one side out along the normal, back along the other
      if (run.length < 2) return;
      const L = [], R = [];
      for (let q = 0; q < run.length; q++) { const [px, py, w, nx, ny] = run[q], e = Math.min(1, (q + 0.5) / 1.5, (run.length - q - 0.5) / 1.5), hw = w * wmul * e; L.push([px + nx * (off + hw), py + ny * (off + hw)]); R.push([px + nx * (off - hw), py + ny * (off - hw)]); }
      const poly = L.concat(R.reverse());
      let A = 0; for (let q = 0; q < poly.length; q++) { const p1 = poly[q], p2 = poly[(q + 1) % poly.length]; A += p1[0] * p2[1] - p2[0] * p1[1]; }
      if (Math.sign(A) !== sgn) poly.reverse();
      out.push(poly.map((p, q) => [q ? 'L' : 'M', p[0], p[1]]));
    };
    for (const L of ribS.values()) {
      const n = L.length / 5, ord = Array.from({ length: n }, (_, q) => q).sort((u, v) => L[u * 5] - L[v * 5]), bins = [];
      for (const q of ord) { const bi = Math.floor(L[q * 5] / step); let B = bins[bins.length - 1]; if (!B || B.i !== bi) bins.push(B = { i: bi, x: 0, y: 0, w: 0, n: 0, tw: 0 }); B.x += L[q * 5 + 1]; B.y += L[q * 5 + 2]; B.w += L[q * 5 + 3]; B.tw += L[q * 5 + 4]; B.n++; }
      for (const B of bins) { B.x /= B.n; B.y /= B.n; B.w /= B.n; B.tw /= B.n; }
      for (let q = 1; q + 1 < bins.length; q++) { bins[q].sx = (bins[q - 1].x + 2 * bins[q].x + bins[q + 1].x) / 4; bins[q].sy = (bins[q - 1].y + 2 * bins[q].y + bins[q + 1].y) / 4; }      // (smoothed: the samples sit on a grid)
      for (const B of bins) { if (B.sx === undefined) { B.sx = B.x; B.sy = B.y; } }
      let run = [], twin = 0;
      const flush = () => { if (twin > 0.5) { const sl = 0.4 * hairMin; ribbon(run, sl + 0.5 * hwU * P.threadScale, 0.6); ribbon(run, -sl - 0.5 * hwU * P.threadScale, 0.6); } else ribbon(run, 0, 1); run = []; twin = 0; };
      for (let q = 0; q < bins.length; q++) {
        const B = bins[q], A = bins[Math.max(0, q - 1)], C = bins[Math.min(bins.length - 1, q + 1)];
        if (B.w <= 1e-9 || (run.length && B.i - bins[q - 1].i > 2)) { flush(); if (B.w <= 1e-9) continue; }      // (a break, or a gap in the samples)
        let tx = C.sx - A.sx, ty = C.sy - A.sy; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        run.push([B.sx, B.sy, B.w, -ty, tx]); twin = Math.max(twin, B.tw);
      }
      flush();
    }
    if (P.vector) for (const d of drifts) {      // drift lines: their own points, a fine line tapering at both ends
      const P2 = d.pts, n = P2.length / 2, run = [];
      for (let q = 0; q < n; q++) { const q0 = Math.max(0, q - 1), q1 = Math.min(n - 1, q + 1); let tx = P2[2 * q1] - P2[2 * q0], ty = P2[2 * q1 + 1] - P2[2 * q0 + 1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl; const u = q / (n - 1); run.push([P2[2 * q], P2[2 * q + 1], 0.85 * P.hair * uMin * P.threadScale * Math.min(1, u / 0.12, (1 - u) / 0.2) * Math.max(0.6, 1 + 0.6 * noise(u * 9, 0.5, n)), -ty, tx]); }
      ribbon(run, 0, 1);
    }
  }
  // where the strands are, for the close-up rig (not drawn)
  out.marks = [];
  for (let s = 0; s < N; s++) if (ston[s] >= 0) out.marks.push([MARBLE_STRANDS[ston[s]].id, sx[s], sy[s]]);
  for (const d of drifts) out.marks.push(['drift', d.pts[40], d.pts[41]]);
  { const seen = new Set(); for (let s = 0; s < N; s++) if (!open[s] && !seen.has(stype[s])) { seen.add(stype[s]); out.marks.push(['cell:' + MARBLE_SEEDS[stype[s]].id, sx[s], sy[s], sr[s]]); } }      // (each cell's structure, for the Seed library)
  PT.push(performance.now()); out.prof = { M, N, ms: PT.slice(1).map((t, i) => Math.round(t - PT[i])) };
  out.marks.push(...holeMarks);
  if (marbleCache.size > 24) marbleCache.delete(marbleCache.keys().next().value);
  marbleCache.set(key, out);
  return out;
}
const isMarble = st => { const o = st && !st.grown && !st.pc && !st.fit && !st.thread && (!st.kind || st.kind === 'body' || st.kind === 'spindle') && parseSigilSty(st.sty); return !!(o && o.style === 'marble' && o.amount > 0); };

/* ---------------- Snap: a blade typeface drawn with magnetic strokes (reference: _test/sigil-refs/snap.png) ---------------- */

// Cyber sigil style 'snap'. Solid black blades, as in the "devolution" lettering: heavy bodies, sharp corners, free ends
// that run out into long needle lashes, and a needle thrown off every sharp corner. Every stroke is magnetic, so that
// letters drawn by hand come out as one typeface:
//   - thickness: a stroke near the drawing's key width (its first Snap stroke) takes that width exactly
//   - angles: straight runs, and the lashes at free ends, snap to multiples of 15 degrees when near one
//   - guides: ends, corners and the tops and bottoms of curves near the baseline, x-height, cap height, ascender or
//     descender are pulled onto it (the pull fades along the stroke to the next turn that is not on a guide)
//   - joins: an end near a stroke drawn before it (or near its own start, closing a bowl) snaps onto it and merges
//     into it, with no lash
// All Snap strokes in a letter are drawn together; a stroke never moves one drawn before it.
//   items: [{ pts: [x, y, ...], w, seed, amount }] in drawing order; opts: { metrics, quick }.
const snapCache = new Map();
const SNAP = {
  widthTol: 0.15,    // a stroke within this share of the key width takes the key width
  angleStep: 15,     // straight runs and lashes snap to multiples of this (degrees)
  angleTol: 9,       // ... when within this many degrees of one
  straight: 0.03,
  straightAbs: 0.22,
  barAbs: 0.45,      // ... a near-level run (a bar) may stray this much and still be straightened
  barTilt: 14,       // ... level means within this many degrees of horizontal
  elbowReach: 1.6,   // an end this near another stroke's end (in the larger half-width) snaps onto it: one clean corner // ... or strays less than this (units): a wobbly bar is still a bar
  tremor: 0.12,      // fine wobble smoothed away first (units)
  steady: 0.45,      // a hand's drift smoothed at this scale between corners (units)
  cornerReach: 0.9,  // a corner is read over at least this much line either side (units), so drift is not a corner    // a run is straight when it strays from its chord by less than this share of its length (a gentle crescent stays curved)
  corner: 50,
  mitreBend: 20,
  repair: 1,         // self-repair of the finished ink (snapRepair): 1 on, 0 off
  repairCrack: 0.3,  // seal gaps narrower than this many half-widths (of the thinnest stroke)
  repairStub: 0.35,  // shave stubs narrower than twice this many half-widths ...
  repairNeedle: 1.7, // ... unless they are at least this many times longer than wide: a needle, which stays
  repairCrumb: 0.5,  // drop islands smaller than this share of a dot of the stroke's size
  repairSmooth: 0.12, // edge ripples smoothed at this scale (half-widths of the thinnest stroke), away from needles, tips and thin ink     // a bend in the line sharper than this (degrees) is square-cut and mitred; gentler ones get round joints        // a turn sharper than this (degrees) is a corner
  guideW: 0.1,       // ... or this many brush widths, if more
  guideTol: 0.45,    // how near a turn or end must come to a guide to be pulled onto it (glyph units, or 0.9 widths if more)
  joinR: 1.0,        // an end this near another stroke snaps onto it (in widths, at least 0.6 units)
  joinFall: 2.4,
  aheadReach: 1.6,   // an end stopping this many half-widths short of a stroke it heads for is carried on to meet it     // how far back along the stroke that pull fades (units)
  lash: [2.5, 8],    // a free end's lash, in half-widths, at growth 0 and 1
  lashScale: 0.9,      // all lashes longer or shorter by this
  spike: [1.6, 5],   // a corner's needle, in half-widths, at growth 0 and 1
  spikeTurn: 120,    // only a turn sharper than this (degrees) throws a needle and stays a point; a gentler one is a rounded shoulder
  shoulder: 1.3,     // how far either side of a gentle corner the line is straightened into it (half-widths)
  outerRound: 1.1,   // a shoulder's outside corner is rounded with this radius (share of the stroke's half-width)
  innerRound: 0.4,   // ... and its inside corner filleted with this one
  shoulderMerge: 3,
  shoulderKeep: 3,   // a shoulder drawn this many times rounder than the arc is a real curve and is left as drawn  // gentle turns closer than this (half-widths) are one shoulder
  root: 1.8,
  rootHold: 0,
  joinRoot: 1,       // a steep free run whose other end grows out of a stroke is a blade too, rooted there (1 = on)     // ... held for this many half-widths past its bend before it thins
  rootRamp: 1.5,     // ... reached over this many half-widths before the bend
  bladeLash: 0.2,
  bladeSteep: 0.5,   // only a run this steep (the sine of its slope) is a blade; a level one is a bar    // ... and its lash is this much of a normal lash         // a blade (a free end's last run after a bend) is this much thicker at its root, and thins evenly to its point
  blade: 0.55,       // a free end's taper reaches this share of the stroke back from the tip (up to 4.5 half-widths): long blades
  weight: 1.3,       // Snap's ink is heavier than the brush size: thick bars, narrow counters
  nib: 0,            // the nib angle (degrees): strokes running along it (up and to the right) are thinner, bars are heaviest
  contrast: 0.02,    // how much thinner (the reference's bars are about two thirds of its uprights)
  flare: 4,
  pierceLash: 1.8,   // a stroke that goes through another lashes this much longer beyond it         // a lash leans this far (degrees) away from the middle of the x-height: up at the top, down at the bottom
  lashCurl: 0.5,
  curlReach: 1.2,    // a lash's heading and bend are read over this much of the stroke's end (units)
  curlMax: 35,       // a lash turns at most this much (degrees)     // a lash carries on the bend of the stroke's end by this much (crescent needles)
  bluntSteep: 0.5,
  curl: 35,          // ... a downward end is a hooked head only if the line turned at least this much (degrees) to head down, or the stroke as a whole runs level   // an end inside the body heading back into it this steeply ends blunt, no lash
  cutSteep: 0.45,    // an end coming down onto the baseline this steeply (the sine of its angle) is cut flat along it: a foot, no lash
};

// ---- the Snap brain: a small learned model inside the brush ----
// It reads each stroke (which way it runs, how long, where it sits on the guides, how much it turns, where it falls in
// the letter) and each end of it (which way the end heads, how high it ends) and, from weights it has learned, tunes
// the brush's own mechanics for that stroke: how long its lashes are, how heavy it is, how its shoulders and blades are
// cut - and, where the hand gave no finish gesture, how each end finishes (needle, blunt stop). All-zero weights leave
// the rules exactly as they are. The weights are trained against the reference (_test/snap-brain-train.js), and every
// mistake it was trained on is kept in its log.
const SNAP_BRAIN_PARAMS = ['lashScale', 'blade', 'shoulder', 'weight', 'steady', 'outerRound', 'innerRound', 'flare', 'curlMax', 'root', 'bladeLash', 'lashCurl'];
const SNAP_BRAIN_LIM = { weight: 0.35, steady: 0.8 };      // (how far, as a log factor, the brain may move each; others 1.2)
const SNAP_BRAIN_NF = 8, SNAP_BRAIN_NE = 4;
// placements and shapes it may add to a stroke (in half-widths, or as a log factor), and how far each may go:
//   dx, dy - where the stroke sits (the hand's line moved a little before the magnets act); bow - bowed sideways at its
//   middle; swell - fuller (or slimmer) in its middle; tilt - heavier toward its start (or its end); rot - turned about its
//   middle (x 12 degrees); scale - larger or smaller about its middle; thick - heavier or lighter all along
const SNAP_BRAIN_ADDS = { dx: 1.5, dy: 1.5, bow: 1.2, swell: 0.5, tilt: 0.6, rot: 1, scale: 0.15, thick: 0.4 };
function snapBrainFeat(it, idx, count, m) {
  const P = []; for (let i = 0; i + 1 < it.pts.length; i += 2) P.push([it.pts[i], it.pts[i + 1]]);
  const xh = m.xh || 7; let len = 0, turn = 0, my = 0;
  for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  for (const q of P) my += q[1]; my /= P.length || 1;
  const step = Math.max(1, Math.round(P.length / 24)); let pa = null;
  for (let i = step; i < P.length; i += step) { const a = Math.atan2(P[i][1] - P[i - step][1], P[i][0] - P[i - step][0]); if (pa != null) { let d = a - pa; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; turn += Math.abs(d); } pa = a; }
  const a = P[0], b = P[P.length - 1], ch = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [1, (b[0] - a[0]) / ch, (b[1] - a[1]) / ch, Math.min(3, len / xh), my / xh, Math.min(3, turn / Math.PI), 1 - Math.min(1, ch / (len || 1)), count > 1 ? idx / (count - 1) : 0];
}
function snapBrainEnd(it, e, m) {
  const n = it.pts.length / 2, k = e ? n - 1 : 0, xh = m.xh || 7, X = i => it.pts[2 * i], Y = i => it.pts[2 * i + 1];
  let j = k, d = 0; while (d < 0.8 && j >= 0 && j < n) { const jj = e ? j - 1 : j + 1; if (jj < 0 || jj >= n) break; d += Math.hypot(X(jj) - X(j), Y(jj) - Y(j)); j = jj; }
  const tx = X(k) - X(j), ty = Y(k) - Y(j), l = Math.hypot(tx, ty) || 1;
  return [tx / l, ty / l, Y(k) / xh, e];
}
// how a stroke looks, for its memory: which way it runs, how long, where it sits, how much it turns, how closed it is,
// how high each end is and which way each end heads
function snapBrainKey(it, f, m) { const a = snapBrainEnd(it, 0, m), b = snapBrainEnd(it, 1, m); return [f[1], f[2], f[3], f[4], f[5], f[6], a[2], b[2], a[0], a[1], b[0], b[1]]; }
snapBrainOut.key = (it, idx, count, m) => snapBrainKey(it, snapBrainFeat(it, idx, count, m), m);
// the brain's reading of one stroke: its own copy of the brush settings, a lash factor and a finish for each end
function snapBrainOut(brain, it, idx, count, m, Pbase) {
  const f = snapBrainFeat(it, idx, count, m), W = brain.W, P = { ...Pbase }, dot = (w, x) => { let z = 0; if (w) for (let i = 0; i < x.length; i++) z += (w[i] || 0) * x[i]; return z; };
  for (const p of SNAP_BRAIN_PARAMS) { const z = dot(W[p], f); if (z) { const L = SNAP_BRAIN_LIM[p] || 1.2; P[p] = Pbase[p] * Math.exp(clamp(z, -L, L)); } }
  const add = {}; for (const k in SNAP_BRAIN_ADDS) add[k] = clamp(dot(W[k], f) + ((it.brainAdd && it.brainAdd[k]) || 0), -SNAP_BRAIN_ADDS[k], SNAP_BRAIN_ADDS[k]);      // (brainAdd: a trainer's per-stroke try)
  // its memory: strokes it was taught a fix for, each kept with how it looked. A stroke like one it remembers gets that
  // fix, blended by how alike they are; a stroke like nothing it knows gets none (so memory never makes a stranger worse)
  let memEnd = [{}, {}], memFin = [undefined, undefined];
  if (brain.mem && brain.mem.length) {
    const key = snapBrainKey(it, f, m), h = brain.memH || 0.3, acc = {}; let ws = 0;
    for (const mm of brain.mem) { let d2 = 0; for (let i = 0; i < key.length; i++) { const d = key[i] - mm.key[i]; d2 += d * d; } const w = Math.exp(-d2 / (2 * h * h)); if (w < 1e-3) continue; ws += w; for (const k in mm.add) acc[k] = (acc[k] || 0) + w * mm.add[k]; }
    for (const k in acc) if (k in SNAP_BRAIN_ADDS) add[k] = clamp(add[k] + acc[k] / (ws + 0.2), -SNAP_BRAIN_ADDS[k], SNAP_BRAIN_ADDS[k]);
    // (and the fixes it remembers for each end, matched end to end)
    // (a remembered finish counts only from a close match)
    for (const e of [0, 1]) { let bw = 0.5; for (const mm of brain.mem) { if (!mm.fin || mm.fin[e] === undefined) continue; let d2 = 0; for (let i = 0; i < key.length; i++) { const d = key[i] - mm.key[i]; d2 += d * d; } const w = Math.exp(-d2 / (2 * h * h)); if (w > bw) { bw = w; memFin[e] = mm.fin[e]; } } }
    memEnd = [0, 1].map(e => { const o = {}; let wsum = 0; for (const mm of brain.mem) { if (!mm.end || !mm.end[e]) continue; let d2 = 0; for (let i = 0; i < key.length; i++) { const d = key[i] - mm.key[i]; d2 += d * d; } const w = Math.exp(-d2 / (2 * h * h)); if (w < 1e-3) continue; wsum += w; for (const k in mm.end[e]) o[k] = (o[k] || 0) + w * mm.end[e][k]; } for (const k in o) o[k] /= wsum + 0.2; return o; });
  }
  const lashK = [1, 1], fin = [null, null], taperK = [1, 1], tpowK = [1, 1], endwK = [1, 1], lang = [0, 0];
  for (const e of [0, 1]) {
    const x = f.concat(snapBrainEnd(it, e, m)), ov = (it.brainEnd && it.brainEnd[e]) || {}, z = k => dot(W[k], x) + (ov[k] || 0) + (memEnd[e][k] || 0);      // (ov: a trainer's per-end try)
    lashK[e] = Math.exp(clamp(z('lash'), -4, 1.5));      // (down to no lash at all)
    taperK[e] = Math.exp(clamp(z('taper'), -1, 1));      // (how far back the end's taper reaches)
    tpowK[e] = Math.exp(clamp(z('tpow'), -0.8, 0.8));    // (how it thins: full then fast, or early and even)
    endwK[e] = Math.exp(clamp(z('endw'), -0.6, 0.6));    // (how heavy the end is before it thins)
    lang[e] = clamp(z('lang'), -1, 1) * 20;               // (the lash turned this many degrees)
    const zs = dot(W.stop, x), zf = dot(W.flick, x);
    fin[e] = ov.fin !== undefined ? ov.fin : memFin[e] !== undefined ? memFin[e] : zs > 1 && zs >= zf ? 'stop' : zf > 1 ? 'flick' : null;      // (a tried or remembered finish first)
  }
  return { P, lashK, fin, f, taperK, tpowK, endwK, lang, add };
}
snapBrainOut.size = { NF: SNAP_BRAIN_NF, NE: SNAP_BRAIN_NF + SNAP_BRAIN_NE, params: SNAP_BRAIN_PARAMS, ends: ['lash', 'stop', 'flick', 'taper', 'tpow', 'endw', 'lang'], adds: Object.keys(SNAP_BRAIN_ADDS) };
function snapInk(items, opts) {
  const quick = !!(opts && opts.quick) || QUICK, P = { ...SNAP, ...((opts && opts.tune) || {}) }, Pbase = P, brain = (opts && opts.brain) || null;
  const m = (opts && opts.metrics) || { ascent: 12, descent: 4, cap: 10, xh: 7 };
  if (!items.length) return [];
  let key = (quick ? 'q' : 'f') + JSON.stringify(P) + JSON.stringify(m) + (opts && opts.only != null ? 'o' + opts.only : '') + (opts && opts.keep ? 'k' + opts.keep.join(',') : '') + (brain ? 'B' + brain.id + (brain.mem ? 'm' + brain.mem.length + ':' + brain.memH : '') : '') + items.map(it => (it.brainAdd ? JSON.stringify(it.brainAdd) : '') + (it.brainEnd ? JSON.stringify(it.brainEnd) : '')).join('');
  for (const it of items) { let h = 0; for (let i = 0; i < it.pts.length; i++) h = (h * 31 + Math.round(it.pts[i] * 1000)) | 0; key += ';' + it.w + ':' + it.amount + ':' + (it.fin ? it.fin.join(',') : '') + ':' + it.pts.length + ':' + h; }
  if (snapCache.has(key)) return snapCache.get(key);
  const guides = [0, -m.xh, -m.cap, -m.ascent, m.descent].filter((v, i, a) => Number.isFinite(v) && a.indexOf(v) === i);
  const D = Math.PI / 180, nrm = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const snapAng = (a, tol) => { const st = P.angleStep * D, r = Math.round(a / st) * st, x = Math.abs(a - r) / (tol * D); if (x >= 1) return a; const g = x <= 0.5 ? 1 : 1 - (x - 0.5) * 2; return a + (r - a) * g * g * (3 - 2 * g); };      // (soft: full pull near a step, fading out by the edge - nothing pops)
  // Gaussian smoothing along a line by arc length, never across the given fixed points (ends, corners); past a fixed
  // point the line is reflected through it, so straight runs stay straight and ends do not curl
  const gsmooth = (Q, fixed, sigma) => {
    const n = Q.length; if (n < 3 || !(sigma > 0)) return Q;
    const sp = []; let acc = 0; const S = [0]; for (let k = 1; k < n; k++) { acc += Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); S.push(acc); }
    const fx = [...new Set([0, n - 1, ...fixed])].filter(k => k >= 0 && k < n).sort((a, b) => a - b), out = Q.map(q => q.slice());
    for (let f = 0; f + 1 < fx.length; f++) {
      const a = fx[f], b = fx[f + 1];
      for (let k = a + 1; k < b; k++) {
        let wx = 0, wy = 0, ws = 0;
        for (let j = k; j >= a - (b - a) && j >= 2 * a - k - 200; j--) {      // left, reflected through a past it
          const jj = j >= a ? j : 2 * a - j; if (jj > b) break; const ds = j >= a ? S[k] - S[j] : S[k] - S[a] + (S[jj] - S[a]); if (ds > 3 * sigma) break;
          const w = Math.exp(-ds * ds / (2 * sigma * sigma)), q = j >= a ? Q[j] : [2 * Q[a][0] - Q[jj][0], 2 * Q[a][1] - Q[jj][1]]; wx += w * q[0]; wy += w * q[1]; ws += w;
        }
        for (let j = k + 1; j <= b + (b - a); j++) {      // right, reflected through b past it
          const jj = j <= b ? j : 2 * b - j; if (jj < a) break; const ds = j <= b ? S[j] - S[k] : S[b] - S[k] + (S[b] - S[jj]); if (ds > 3 * sigma) break;
          const w = Math.exp(-ds * ds / (2 * sigma * sigma)), q = j <= b ? Q[j] : [2 * Q[b][0] - Q[jj][0], 2 * Q[b][1] - Q[jj][1]]; wx += w * q[0]; wy += w * q[1]; ws += w;
        }
        out[k] = [wx / ws, wy / ws];
      }
    }
    return out;
  };
  const done = [], prims = [], polys = [];      // (polys: convex corner fills)      // strokes placed so far (their snapped lines), and the ink: tapered segments [ax, ay, ar, bx, by, br]
  const seg = (a, ra, b, rb, flatA, flatB) => { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6 || ra > 0) prims.push([a[0], a[1], Math.max(ra, 0), b[0], b[1], Math.max(rb, 0), (flatA ? 1 : 0) | (flatB ? 2 : 0)]); };      // (flat ends: square, no round cap)
  const nearestOn = (x, y, list) => {
    let best = null;
    for (const s of list) for (let k = 0; k + 1 < s.Q.length; k++) {
      const a = s.Q[k], b = s.Q[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, f = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0;
      const px = a[0] + f * dx, py = a[1] + f * dy, d = Math.hypot(x - px, y - py);
      if (!best || d < best.d) best = { d, p: [px, py], R: s.R, t: [dx, dy], host: s };
    }
    return best;
  };
  // does the last stretch of a line (within reach of end e) cross another line? Then that end goes through: it pierces
  // what it crosses and lashes out beyond, instead of joining it
  const crosses = (Q, e, list, reach) => {
    const n = Q.length, q = Q[e ? n - 1 : 0], back = 2.5 * (Q.R || 0.5);
    for (const o of list) {
      const hit = nearestOn(q[0], q[1], [o]);
      if (!hit || hit.d < 0.4 * o.R || hit.d > reach) continue;      // (an end that only reaches the line it meets joins it)
      // the point a little way back along the stroke: on the other side of the line it meets?
      let B = null; for (let i = 1, d = 0; i < n; i++) { const k = e ? n - 1 - i : i, pk = e ? k + 1 : k - 1; d += Math.hypot(Q[k][0] - Q[pk][0], Q[k][1] - Q[pk][1]); if (d >= hit.d + back) { B = Q[k]; break; } }
      if (!B) continue;
      const side = v => hit.t[0] * (v[1] - hit.p[1]) - hit.t[1] * (v[0] - hit.p[0]);
      if (!(side(q) * side(B) < 0)) continue;
      let through = false;      // (it really goes through the ink, not past the end of the line it meets)
      for (let f = 0; f <= 12 && !through; f++) { const x = B[0] + (q[0] - B[0]) * f / 12, y = B[1] + (q[1] - B[1]) * f / 12, hh = nearestOn(x, y, [o]); if (hh && hh.d < 0.6 * o.R) through = true; }
      if (through) return true;
    }
    return false;
  };
  let keyW = null;
  snapInk.lastBrain = [];
  for (const it of items) {
    const bo = brain ? snapBrainOut(brain, it, items.indexOf(it), items.length, m, Pbase) : null, P = bo ? bo.P : Pbase;      // (the brain's settings for this stroke)
    if (bo) snapInk.lastBrain.push(bo);
    const amt = clamp(it.amount == null ? 0.6 : it.amount, 0, 1);
    let w = it.w;
    if (!(w > 0)) continue;
    if (keyW == null) keyW = w; else if (Math.abs(w / keyW - 1) < P.widthTol) w = keyW;      // thickness magnet
    const R = 0.5 * w * P.weight, raw = [];
    for (let i = 0; i + 1 < it.pts.length; i += 2) { const l = raw[raw.length - 1]; if (!l || Math.hypot(it.pts[i] - l[0], it.pts[i + 1] - l[1]) > 1e-6) raw.push([it.pts[i], it.pts[i + 1]]); }
    if (raw.length < 2) continue;
    if (bo && (bo.add.rot || bo.add.scale)) {      // (the brain's turn and size, about the line's middle)
      let mx = 0, my = 0; for (const q of raw) { mx += q[0]; my += q[1]; } mx /= raw.length; my /= raw.length;
      const an = bo.add.rot * 12 * Math.PI / 180, sc = Math.exp(bo.add.scale), ca = Math.cos(an) * sc, sa = Math.sin(an) * sc;
      for (let i = 0; i < raw.length; i++) { const x = raw[i][0] - mx, y = raw[i][1] - my; raw[i] = [mx + x * ca - y * sa, my + x * sa + y * ca]; }
    }
    if (bo && (bo.add.dx || bo.add.dy || bo.add.bow)) {      // (the brain's placement: the line moved and bowed a little, before any magnet)
      const a = raw[0], b = raw[raw.length - 1], cl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / cl, ny = (b[0] - a[0]) / cl;
      let tl = 0; const Lr = [0]; for (let i = 1; i < raw.length; i++) Lr.push(tl += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
      for (let i = 0; i < raw.length; i++) { const bw = bo.add.bow * R * Math.sin(Math.PI * Lr[i] / (tl || 1)); raw[i] = [raw[i][0] + bo.add.dx * R + nx * bw, raw[i][1] + bo.add.dy * R + ny * bw]; }
    }
    // ---- an even line ----
    const L0 = [0]; for (let i = 1; i < raw.length; i++) L0.push(L0[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const tot0 = L0[L0.length - 1];
    if (tot0 < 0.15) continue;
    const ds = clamp(0.35 * R, 0.04, 0.2), n = Math.max(3, Math.ceil(tot0 / ds) + 1);
    let Q = [];
    for (let k = 0, j = 0; k < n; k++) {
      const d = tot0 * k / (n - 1);
      while (j < raw.length - 2 && L0[j + 1] < d) j++;
      const f = clamp((d - L0[j]) / (L0[j + 1] - L0[j] || 1), 0, 1);
      Q.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * f, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * f]);
    }
    // ---- steadying: a hand's tremor (fine wobble) is smoothed away first, so it can not make corners or lumps ----
    Q = gsmooth(Q, [], P.tremor);
    // ---- corners: the sharpest turns, each the sharpest within its reach (never less than cornerReach: drift is not a corner) ----
    const h = Math.max(2, Math.round(Math.max(P.cornerReach, 1.1 * R) / (tot0 / (n - 1))));
    // (WHERE the corners are is read on the line with its drift smoothed out - a wobble is not a corner, a real one still
    //  is; HOW SHARP each is, on the line as drawn - smoothing would soften a deliberate V into a shoulder)
    const Qd = gsmooth(Q, [], P.steady), turnAt = (L, k) => { if (k < h || k + h >= n) return 0; const q = L[k], a = nrm(q[0] - L[k - h][0], q[1] - L[k - h][1]), b = nrm(L[k + h][0] - q[0], L[k + h][1] - q[1]); return Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)); };
    const turnS = Q.map((_, k) => turnAt(Qd, k)), turn = Q.map((_, k) => turnAt(Q, k));
    const corners = [];
    for (let k = h; k + h < n; k++) {
      if (turnS[k] < P.corner * D) continue;
      let top = true; for (let j = Math.max(0, k - h); j <= Math.min(n - 1, k + h); j++) if (turnS[j] > turnS[k] || (turnS[j] === turnS[k] && j < k)) { top = false; break; }
      if (!top) continue;
      let kb = k; for (let j = Math.max(h, k - h); j <= Math.min(n - 1 - h, k + h); j++) if (turn[j] > turn[kb]) kb = j;      // (the corner sits where the drawn line turns hardest)
      if (!corners.includes(kb)) corners.push(kb);
    }
    corners.sort((a, b) => a - b);
    // ---- angle magnet: straight runs between corners snap to the nearest 15 degrees; the rest of the line follows ----
    const br = [0, ...corners, n - 1], NB = [Q[0].slice()], Q2 = Q.map(q => q.slice());
    for (let j = 0; j + 1 < br.length; j++) {
      const i0 = br[j], i1 = br[j + 1], A = Q[i0], B = Q[i1], vx = B[0] - A[0], vy = B[1] - A[1], len = Math.hypot(vx, vy);
      let dev = 0; for (let k = i0; k <= i1; k++) dev = Math.max(dev, Math.abs((Q[k][0] - A[0]) * vy - (Q[k][1] - A[1]) * vx) / (len || 1));
      const level = Math.abs(Math.sin(Math.atan2(vy, vx))) < Math.sin(P.barTilt * D) && len > 4 * R;      // (a near-level run is a bar: drift along it is straightened more generously)
      const straight = len > 2 * R && dev < Math.max(P.straight * len, Math.min(level ? P.barAbs : P.straightAbs, (level ? 0.1 : 0.08) * len)), a0 = Math.atan2(vy, vx), a1 = straight ? snapAng(a0, P.angleTol) : a0;
      const S0 = NB[j], S1 = [S0[0] + len * Math.cos(a1), S0[1] + len * Math.sin(a1)];
      NB.push(S1);
      for (let k = i0; k <= i1; k++) {
        const f = (k - i0) / ((i1 - i0) || 1);
        if (straight) Q2[k] = [S0[0] + (S1[0] - S0[0]) * f, S0[1] + (S1[1] - S0[1]) * f];
        else { const ox0 = S0[0] - A[0], oy0 = S0[1] - A[1], ox1 = S1[0] - B[0], oy1 = S1[1] - B[1]; Q2[k] = [Q[k][0] + ox0 + (ox1 - ox0) * f, Q[k][1] + oy0 + (oy1 - oy0) * f]; }
      }
    }
    Q = Q2;
    // a gentle corner is a rounded shoulder: straight in, one true arc of fixed radius, straight out. Gentle turns close
    // together (a shoulder drawn as two small bends) are one shoulder, turned on one arc
    const sharpC = corners.filter(k => turn[k] >= P.spikeTurn * D), S0k = k => tot0 * k / (n - 1), arcPts = new Set(), bends = [], shoulders = [];      // (bends: where a blade can root - shoulders only, not sharp V corners)
    const gentle = corners.filter(k => turn[k] < P.spikeTurn * D && Math.min(S0k(k), tot0 - S0k(k)) >= 2.2 * P.shoulder * R);      // (a flick at an end is kept: it sets where the lash goes)
    const groups = [];
    for (const k of gentle) { const g = groups[groups.length - 1]; if (g && S0k(k) - S0k(g[g.length - 1]) < P.shoulderMerge * R) g.push(k); else groups.push([k]); }
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi], k0 = g[0], k1 = g[g.length - 1];
      if (k0 - h < 0 || k1 + h > n - 1) continue;
      // the straight runs either side, read a little way off the bend (a shoulder drawn round still has straight runs to it)
      const ka = Math.max(0, k0 - 2 * h), kb = Math.max(0, k0 - h), kc = Math.min(n - 1, k1 + h), kd = Math.min(n - 1, k1 + 2 * h);      // (just past the bend: a curved leg's tangent further down would push the corner out)
      const da = nrm(Q[kb][0] - Q[ka][0], Q[kb][1] - Q[ka][1]), db = nrm(Q[kd][0] - Q[kc][0], Q[kd][1] - Q[kc][1]);
      const th = Math.acos(clamp(da[0] * db[0] + da[1] * db[1], -1, 1));
      if (th < 0.12) continue;
      // the corner: where the line coming in and the line going out would meet
      const A0 = Q[kb], B0 = Q[kc], det = da[0] * -db[1] + da[1] * db[0];
      if (Math.abs(det) < 1e-6) continue;
      const wx = B0[0] - A0[0], wy = B0[1] - A0[1], t = (wx * -db[1] + wy * db[0]) / det, c = [A0[0] + da[0] * t, A0[1] + da[1] * t];
      const rho = P.shoulder * R, Tn = rho * Math.tan(th / 2);
      { let dmin = Infinity; for (let k = Math.max(0, k0 - 2 * h); k <= Math.min(n - 1, k1 + 2 * h); k++) dmin = Math.min(dmin, Math.hypot(Q[k][0] - c[0], Q[k][1] - c[1]));
        if (g.length > 1 && dmin > 1.2 * R) { groups.splice(gi + 1, 0, ...g.map(k => [k])); continue; }      // (bends that only look like one shoulder: their sides meet far off the line - each is its own)
        if (dmin >= P.shoulderKeep * (rho / Math.cos(th / 2) - rho)) { bends.push(Math.round((k0 + k1) / 2)); continue; } }      // (drawn much rounder than the arc: a curve meant as a curve, it stands, still a bend)
      let i0 = k0, i1 = k1;
      i0 = Math.min(i0, kb); i1 = Math.max(i1, kc);
      while (i0 > 1 && Math.hypot(Q[i0][0] - c[0], Q[i0][1] - c[1]) < 1.05 * Tn) i0--;
      while (i1 < n - 2 && Math.hypot(Q[i1][0] - c[0], Q[i1][1] - c[1]) < 1.05 * Tn) i1++;
      const T0 = Math.min(Tn, Math.hypot(Q[i0][0] - c[0], Q[i0][1] - c[1])), T1 = Math.min(Tn, Math.hypot(Q[i1][0] - c[0], Q[i1][1] - c[1])), Tt = Math.min(T0, T1);
      if (Math.hypot(Q[i0][0] - c[0], Q[i0][1] - c[1]) > 4 * Tn + 3 * R || Math.hypot(Q[i1][0] - c[0], Q[i1][1] - c[1]) > 4 * Tn + 3 * R) { bends.push(Math.round((k0 + k1) / 2)); continue; }      // (the runs do not meet near the bend: leave it)
      if (Tt < 0.05 * R) continue;
      // the line runs straight into the corner and straight out of it; the corner itself is shaped in ink (see the
      // shoulders below): its outside rounded off, a small fillet inside
      const path = [Q[i0].slice(), c, Q[i1].slice()], L0 = Math.hypot(c[0] - Q[i0][0], c[1] - Q[i0][1]), tl = L0 + Math.hypot(Q[i1][0] - c[0], Q[i1][1] - c[1]);
      const kq = clamp(i0 + Math.round((i1 - i0) * L0 / (tl || 1)), i0 + 1, i1 - 1);
      for (let k = i0; k <= i1; k++) {
        const f = k <= kq ? (k - i0) / ((kq - i0) || 1) : (k - kq) / ((i1 - kq) || 1), A2 = k <= kq ? path[0] : path[1], B2 = k <= kq ? path[1] : path[2];
        Q[k] = [A2[0] + (B2[0] - A2[0]) * f, A2[1] + (B2[1] - A2[1]) * f];
        arcPts.add(k);
      }
      shoulders.push({ k: kq, da, db, th });
      bends.push(kq);
    }
    // the curves between corners are eased at the scale of a hand's drift: a wandering line becomes the curve it meant
    // (corners, shoulders and ends stay put; past them the line is reflected, so nothing shrinks or curls)
    { const fixed = [...sharpC]; for (const sh of shoulders) fixed.push(sh.k); for (const k of arcPts) if (!arcPts.has(k - 1) || !arcPts.has(k + 1)) fixed.push(k);
      const Qs = gsmooth(Q, fixed, P.steady); for (let k = 0; k < n; k++) if (!arcPts.has(k)) Q[k] = Qs[k]; }
    // bars inside curves: a long stretch that runs nearly level (a bowl sweeping into its bottom bar) is made straight and
    // level, blended back into the curve either side - a sagging, drifting bar is the commonest wobble in this lettering
    { const lvl = k => { const a = Q[Math.max(0, k - 1)], b = Q[Math.min(n - 1, k + 1)]; return Math.abs(Math.sin(Math.atan2(b[1] - a[1], b[0] - a[0]))) < Math.sin(P.barTilt * D); };
      const sp = tot0 / (n - 1), minL = Math.max(4 * R, 1.5), fixedK = new Set([...sharpC, ...arcPts]);
      for (let k = 0; k < n; ) {
        if (!lvl(k)) { k++; continue; }
        let j = k; while (j + 1 < n && lvl(j + 1) && !fixedK.has(j + 1)) j++;
        if ((j - k) * sp >= minL) {
          // (straightened onto its own best-fit line - the slope it was drawn at is kept, only the sag and wobble go)
          let sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = j - k + 1; for (let i = k; i <= j; i++) { sx += Q[i][0]; sy += Q[i][1]; sxx += Q[i][0] * Q[i][0]; sxy += Q[i][0] * Q[i][1]; }
          const den = cnt * sxx - sx * sx, slope = Math.abs(den) > 1e-9 ? (cnt * sxy - sx * sy) / den : 0, icpt = (sy - slope * sx) / cnt;
          const bl = Math.max(1, Math.round(1.5 * R / sp));      // (blend length into the curve either side)
          for (let i = k; i <= j; i++) { const f = Math.min(1, (i - k) / bl, (j - i) / bl), g = f * f * (3 - 2 * f); const atEnd = (i - k < bl && k === 0) || (j - i < bl && j === n - 1); const yl = icpt + slope * Q[i][0]; Q[i][1] = Q[i][1] + (yl - Q[i][1]) * (atEnd ? 1 : g); }
        }
        k = j + 1;
      }
    }
    const S = [0]; for (let k = 1; k < n; k++) S.push(S[k - 1] + Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]));
    const tot = S[n - 1];
    // ---- guide magnet: ends, corners and the tops and bottoms of curves; between them the pull runs straight ----
    const anchors = new Set([0, n - 1, ...corners]), wy = Math.max(h, 3), extreme = new Set([0, n - 1]);
    for (let k = 1; k + 1 < n; k++) {
      let lo = true, hi = true;
      for (let j = Math.max(0, k - wy); j <= Math.min(n - 1, k + wy); j++) { if (Q[j][1] < Q[k][1] || (Q[j][1] === Q[k][1] && j < k)) lo = false; if (Q[j][1] > Q[k][1] || (Q[j][1] === Q[k][1] && j < k)) hi = false; }
      if (lo || hi) { anchors.add(k); extreme.add(k); }
    }
    const tolG = Math.max(P.guideTol, P.guideW * w), A = [...anchors].sort((a, b) => a - b).map(k => {
      let dy = 0, best = tolG;
      // an end drawn clearly past a line, still heading out, is going through it: it is not pulled back (and it lashes)
      const end = k === 0 || k === n - 1, j = k === 0 ? Math.min(n - 1, h) : Math.max(0, n - 1 - h), out = end ? Q[k][1] - Q[j][1] : 0;
      // (a corner partway down a curve, not its top or bottom, only stops a pull spreading: it is not pulled itself)
      if (extreme.has(k)) for (const g of guides) { const d = g - Q[k][1]; if (end && -d * out > 0 && Math.abs(d) > 1.0 * R) continue; if (Math.abs(d) < best) { best = Math.abs(d); dy = d; } }
      // (soft: full pull within half the reach, fading to none at its edge - a wavering pen near the limit does not pop)
      const x = best / tolG, g = x <= 0.5 ? 1 : x >= 1 ? 0 : 1 - (x - 0.5) * 2, gw = g * g * (3 - 2 * g);
      return [S[k], dy * gw, k, x <= 0.5 ? Q[k][1] + dy : null];
    });
    for (let k = 0, j = 0; k < n; k++) {
      while (j + 1 < A.length - 1 && A[j + 1][0] < S[k]) j++;
      const a = A[j], b = A[Math.min(j + 1, A.length - 1)], f = b[0] > a[0] ? clamp((S[k] - a[0]) / (b[0] - a[0]), 0, 1) : 0;
      Q[k][1] += a[1] + (b[1] - a[1]) * f;
    }
    // an end that came down (or up) onto a guide steeply is cut flat along it
    const cut = [0, 1].map(e => { const an = A.find(x => x[2] === (e ? n - 1 : 0)), j = e ? Math.max(0, n - 1 - h) : Math.min(n - 1, h), k = e ? n - 1 : 0;
      if (!an || an[3] == null || Math.abs(an[3]) > 1e-6) return null;      // (feet on the baseline only: tops and spikes stay needles)
      const d = nrm(Q[k][0] - Q[j][0], Q[k][1] - Q[j][1]); return d[1] >= P.cutSteep ? an[3] : null; });      // (coming down onto it)
    // ---- join magnet: an end near a stroke drawn before it, or near its own start, snaps onto it ----
    const join = [null, null], pierce = [false, false]; Q.R = R;
    for (const e of [0, 1]) {
      const k = e ? n - 1 : 0, q = Q[k], reach = Math.max(0.6, P.joinR * w);
      let hit = nearestOn(q[0], q[1], done);
      if (e === 1 && tot > 6 * w) { const d = Math.hypot(q[0] - Q[0][0], q[1] - Q[0][1]); if (d < reach && (!hit || d < hit.d)) hit = { d, p: Q[0].slice(), R, self: true }; }
      // a near miss: the end stops a little short of a stroke it is heading for - it is carried on to meet it (a wobbly
      // hand rarely lands exactly; a gap wider than this is meant)
      if ((!hit || hit.d > reach) && done.length) {
        const jb = e ? Math.max(0, n - 1 - h) : Math.min(n - 1, h), dir = nrm(q[0] - Q[jb][0], q[1] - Q[jb][1]);
        for (let t = 0.1; t <= P.aheadReach * R; t += 0.1) { const pt = [q[0] + dir[0] * t, q[1] + dir[1] * t], hh = nearestOn(pt[0], pt[1], done); if (hh && hh.d < 0.35 * hh.R) { hit = { ...hh, d: 0, p: hh.p }; break; } }
      }
      // end meets end: an end near another stroke's END is snapped right onto it, to make one clean corner (the elbow) -
      // ends that nearly meet are the commonest near miss, and leave a stub and a step when left as drawn
      let endHit = null;
      for (const o of done) for (const he of [0, 1]) { const hp = o.Q[he ? o.Q.length - 1 : 0], d = Math.hypot(hp[0] - q[0], hp[1] - q[1]); if (d <= P.elbowReach * Math.max(R, o.R) && (!endHit || d < endHit.d)) endHit = { d, p: hp.slice(), R: o.R, t: [1, 0], host: o, he, end: true }; }
      if (endHit) hit = endHit;
      if (!hit || hit.d > reach && !hit.end) continue;
      if (!hit.self && !hit.end && crosses(Q, e, done, 1.2 * reach)) { pierce[e] = true; continue; }      // (it went over the stroke: through, not onto it)
      // (soft: within half the reach the end is pulled all the way on and joins; further out it is only drawn toward
      //  the other stroke, less and less, and stays free - a pen tip passing near another stroke does not snap and let go)
      const xr = hit.d / reach, pull = xr <= 0.5 ? 1 : 1 - (xr - 0.5) * 2, gp = pull * pull * (3 - 2 * pull);
      if (gp < 1 && !hit.self && !hit.end) { const ox = (hit.p[0] - q[0]) * gp, oy = (hit.p[1] - q[1]) * gp, fall = Math.min(P.joinFall, 0.6 * tot); for (let j = 0; j < n; j++) { const s = e ? tot - S[j] : S[j], f = 1 - clamp(s / fall, 0, 1), g = f * f * (3 - 2 * f); Q[j][0] += ox * g; Q[j][1] += oy * g; } continue; }
      join[e] = hit;
      if (hit.end) hit.elbow = { host: hit.host, he: hit.he };
      else if (!hit.self && hit.host) {      // meeting the host at its end: the two make one corner, an elbow
        const H = hit.host.Q, he = Math.hypot(H[0][0] - hit.p[0], H[0][1] - hit.p[1]) < Math.hypot(H[H.length - 1][0] - hit.p[0], H[H.length - 1][1] - hit.p[1]) ? 0 : 1, hp = H[he ? H.length - 1 : 0];
        if (Math.hypot(hp[0] - hit.p[0], hp[1] - hit.p[1]) < 1.5 * Math.max(R, hit.host.R)) { hit.p = hp.slice(); hit.elbow = { host: hit.host, he }; }
      }
      const ox = hit.p[0] - q[0], oy = hit.p[1] - q[1], fall = Math.min(P.joinFall, 0.6 * tot);
      for (let j = 0; j < n; j++) { const s = e ? tot - S[j] : S[j], f = 1 - clamp(s / fall, 0, 1), g = f * f * (3 - 2 * f); Q[j][0] += ox * g; Q[j][1] += oy * g; }
    }
    if (join[1] && join[1].self) join[0] = join[0] || { R, self: true };
    // how the stroke was finished (snapFinish in the app): a flick always lashes; a stop is blunt, unless it came down
    // onto the baseline, where stopping is planting a foot
    const fin = [0, 1].map(e => (it.fin && it.fin[e]) || (bo && bo.fin[e]) || null);      // (the hand's gesture first, then the brain's reading)
    for (const e of [0, 1]) if (fin[e] === 'flick') cut[e] = null;
    for (const e of [0, 1]) if (join[e] || pierce[e]) cut[e] = null;
    const Qc = Q.map(q => q.slice()); Qc.R = R;
    done.push({ Q: Qc, R, n, h, ds, corners: sharpC, bends, shoulders, turn, join, cut, pierce, amt, fin, P, lang: bo ? bo.lang : [0, 0], add: bo ? bo.add : null, lashK: bo ? bo.lashK : [1, 1], taperK: bo ? bo.taperK : [1, 1], tpowK: bo ? bo.tpowK : [1, 1], endwK: bo ? bo.endwK : [1, 1] });
  }
  // ---- the blades, once every stroke has snapped: lashes on the free ends, joined ends driven into what they meet ----
  // (an end of an earlier stroke that a later stroke has reached joins it too, where it is: nothing drawn before moves)
  done.forEach((st, si) => {
    const p0 = prims.length, q0 = polys.length;      // (debug: which stroke made which ink - opts.only draws one stroke's ink alone)
    const { Q, R, n, h, ds, corners, bends, shoulders, turn, join, cut, pierce, amt, fin, P, lashK, taperK, tpowK, endwK, lang, add } = st, mid = -0.5 * m.xh;
    for (const e of [0, 1]) {
      if (join[e] || pierce[e]) continue;
      if (crosses(Q, e, done.filter((o, oi) => oi < si), 2.5 * R)) { pierce[e] = true; cut[e] = null; continue; }      // (through an earlier stroke: lashes out)
      const q = Q[e ? n - 1 : 0], hit = nearestOn(q[0], q[1], done.filter((o, oi) => oi !== si));
      // (inside means inside real ink: near a free tip the other stroke has tapered to a needle, so there is none)
      const nearTip = hit && hit.host && [0, 1].some(he => { const hq = hit.host.Q[he ? hit.host.Q.length - 1 : 0]; return !hit.host.join[he] && Math.hypot(hq[0] - hit.p[0], hq[1] - hit.p[1]) < 4 * hit.host.R; });
      if (hit && !nearTip && hit.d < hit.R + 0.35 * R) {      // (it already sits in its host's ink: no wedge)
        // near the host's own end, the two make a corner: an elbow, however it was reached (a wobbly hand often lands
        // just outside the firm join and would otherwise get two tapers meeting in a rounded lump)
        const H = hit.host && hit.host.Q, he = H ? (Math.hypot(H[0][0] - q[0], H[0][1] - q[1]) < Math.hypot(H[H.length - 1][0] - q[0], H[H.length - 1][1] - q[1]) ? 0 : 1) : 0, hp = H && H[he ? H.length - 1 : 0];
        join[e] = hp && Math.hypot(hp[0] - q[0], hp[1] - q[1]) < 1.5 * Math.max(R, hit.host.R) ? { ...hit, elbow: { host: hit.host, he, passive: true } } : { ...hit, inside: true };      // (passive: found, not snapped - no corner fill of its own, see below)
        continue;
      }
      // a near miss with ANY stroke, drawn before or after: the end stops a little short of a stroke it heads for - it is
      // carried on into it (nothing that was drawn moves; only this end grows)
      if (cut[e] != null || (fin && fin[e])) continue;      // (a foot, or an end the hand finished on purpose, stays)
      const jb = e ? Math.max(0, n - 1 - h) : Math.min(n - 1, h), dir = nrm(q[0] - Q[jb][0], q[1] - Q[jb][1]), others2 = done.filter((o, oi) => oi !== si);
      for (let t = 0.1; t <= P.aheadReach * R; t += 0.1) {
        const pt = [q[0] + dir[0] * t, q[1] + dir[1] * t], hh = nearestOn(pt[0], pt[1], others2);
        if (hh && hh.d < 0.3 * hh.R) { join[e] = { ...hh, inside: true, reachTo: [q[0] + dir[0] * (t + 0.4 * hh.R), q[1] + dir[1] * (t + 0.4 * hh.R)] }; break; }
      }
    }
    const endDir = e => { const k = e ? n - 1 : 0, j = e ? Math.max(0, n - 1 - h) : Math.min(n - 1, h); return nrm(Q[k][0] - Q[j][0], Q[k][1] - Q[j][1]); };
    // a free end that stops inside the letter's body, clear of its lines, and runs there steeply (a hooked head curling
    // down, the top of an inner stroke) ends blunt and round, as the reference's terminals do. Ends on a line, ends
    // reaching out of the body and level ends (a bar, the e's tongue) lash
    const others = done.filter((o, oi) => oi !== si);
    const blunt = [0, 1].map(e => { if (join[e] || cut[e] != null || pierce[e]) return false; const q = Q[e ? n - 1 : 0], d = endDir(e);
      if (!(q[1] > -m.cap + 0.8 * R && q[1] < -0.8 * R && Math.abs(d[1]) > P.bluntSteep)) return false;
      if (d[1] > 0) {      // (curling down into the letter: a hooked head - only if the line really turned to head down; a straight stem stopping short is not a hook)
        const hw = Math.max(h, Math.ceil(P.curlReach / ds)), jw = e ? Math.max(0, n - 1 - hw) : Math.min(n - 1, hw), dw = nrm(q[0] - Q[jw][0], q[1] - Q[jw][1]);      // (the end's heading read over a good length: a wobble at the tip is not a curl)
        const k0 = e ? Math.max(0, n - 1 - 4 * hw) : Math.min(n - 1, 4 * hw), qq = Q[k0], body = nrm(Q[jw][0] - qq[0], Q[jw][1] - qq[1]);
        if (Math.acos(clamp(body[0] * dw[0] + body[1] * dw[1], -1, 1)) > P.curl * D || Math.abs(nrm(Q[e ? 0 : n - 1][0] - q[0], Q[e ? 0 : n - 1][1] - q[1])[1]) < 0.5) return true;
      }
      for (let f = 1; f <= 3; f++) { const hit = nearestOn(q[0] + d[0] * f * R, q[1] + d[1] * f * R, others); if (hit && hit.d < hit.R) return true; }      // (stopping just short of another stroke)
      return false; }).map((b, e) => join[e] || cut[e] != null || pierce[e] ? b : fin[e] === 'stop' ? true : fin[e] === 'flick' ? false : b);      // (the finish gesture has the last word on a free end)
    // (a blade's point is about where the stroke ends: it lashes only a little further)
    // (a blade roots at its last shoulder; with none, at its other end if that end grows out of another stroke)
    // (rooted at a join only when it grows OUT of the letter - its point beyond the x-height or the baseline, like a
    //  crescent or a spike; a stem hanging inside the letter from its bar is a stroke, not a blade)
    const outOfBody = e => { const y = Q[e ? n - 1 : 0][1]; return y < -m.xh - R || y > R; };
    const rootOf = e => { const cand = e ? bends.filter(k => k < n - 1 - h) : bends.filter(k => k > h); if (cand.length) return e ? Math.max(...cand) : Math.min(...cand); return join[1 - e] && !join[1 - e].self && P.joinRoot && outOfBody(e) ? (e ? 0 : n - 1) : null; };
    const bladeEnd = [0, 1].map(e => { if (join[e] || cut[e] != null || blunt[e]) return false; const k = rootOf(e); if (k == null) return false; let run = 0; for (let i = Math.min(k, n - 1); e ? i < n - 1 : i > 0; e ? i++ : i--) run += Math.hypot(Q[e ? i + 1 : i - 1][0] - Q[i][0], Q[e ? i + 1 : i - 1][1] - Q[i][1]);
      let tot2 = 0; for (let i = 1; i < n; i++) tot2 += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]);
      const q = Q[e ? n - 1 : 0], qr = Q[k], dv = nrm(q[0] - qr[0], q[1] - qr[1]);
      return run > 2 * R && run <= (bends.length ? 0.8 : 1.01) * tot2 && Math.abs(dv[1]) > P.bladeSteep; });      // (a level run is a bar, not a blade)
    const lead = [], tail = [];
    for (const e of [0, 1]) {
      const q = Q[e ? n - 1 : 0], d = endDir(e), list = [];
      if (join[e] && join[e].reachTo) { const to = join[e].reachTo, L = Math.hypot(to[0] - q[0], to[1] - q[1]), steps = Math.max(2, Math.ceil(L / ds)); for (let i = 1; i <= steps; i++) list.push([q[0] + (to[0] - q[0]) * i / steps, q[1] + (to[1] - q[1]) * i / steps]); }      // (carried on into the stroke it nearly met)
      else if (join[e]) { const L = join[e].self || join[e].inside || join[e].elbow ? 0 : 0.8 * join[e].R, steps = Math.max(2, Math.ceil(L / ds)); if (L > 0) for (let i = 1; i <= steps; i++) list.push([q[0] + d[0] * L * i / steps, q[1] + d[1] * L * i / steps]); }
      else if (cut[e] == null && !blunt[e]) {
        // the lash: from the end's heading (snapped), leaning away from the middle of the x-height, and carrying on the
        // stroke's own bend at its end, so a curving stroke ends in a crescent
        // (heading and bend are read over a good length of the end - P.curlReach - so a wobble at the very end can not
        //  twist the lash into a knot)
        const hw = Math.max(h, Math.ceil(P.curlReach / ds)), k = e ? n - 1 : 0, j0 = e ? Math.max(0, n - 1 - hw) : Math.min(n - 1, hw), j1 = j0, j2 = e ? Math.max(0, n - 1 - 2 * hw) : Math.min(n - 1, 2 * hw);
        const dl = nrm(q[0] - Q[j0][0], q[1] - Q[j0][1]), d2 = nrm(Q[j1][0] - Q[j2][0], Q[j1][1] - Q[j2][1]), sgn = e ? 1 : -1;      // (d2: the heading one step further in, walking outward)
        let bendRate = 0; if (j2 !== j1) { const cr = d2[0] * dl[1] - d2[1] * dl[0], dt = Math.atan2(cr, d2[0] * dl[0] + d2[1] * dl[1]); bendRate = (e ? 1 : -1) * dt / Math.max(1e-6, hw * ds) * sgn; }
        let a = snapAng(Math.atan2(dl[1], dl[0]), 2 * P.angleTol);
        if (Math.abs(Math.cos(a)) > 0.6) a += (q[1] < mid ? -1 : 1) * Math.sign(Math.cos(a)) * P.flare * D;      // (lean up at the top, down at the bottom)
        a += lang[e] * D;      // (the brain's turn of the lash)
        const Ls = R * (P.lash[0] + (P.lash[1] - P.lash[0]) * amt) * P.lashScale * (pierce[e] ? P.pierceLash : 1) * (bladeEnd[e] && fin[e] !== 'flick' ? P.bladeLash : 1) * lashK[e], steps = Math.max(3, Math.ceil(Ls / ds)), turnMax = P.curlMax * D;
        const rate = clamp(bendRate * P.lashCurl, -turnMax / Ls, turnMax / Ls);
        let x = q[0], y = q[1];
        for (let i = 1; i <= steps; i++) { const st = Ls / steps, aa = a + rate * st * (i - 0.5); x += Math.cos(aa) * st; y += Math.sin(aa) * st; list.push([x, y]); }
      }
      if (e) tail.push(...list); else lead.push(...list.reverse());
    }
    const line = [...lead, ...Q, ...tail], LL = [0];
    // auto-fix: a square end that meets another stroke (an elbow, or stopping inside it) must keep both its corners
    // inside that stroke's ink - a wobbly hand leaves them poking out as little tabs - so it is pulled back until they are
    for (const e of [0, 1]) {
      const jo = join[e]; if (!jo || !(jo.elbow || jo.inside) || !jo.host) continue;
      if (jo.elbow && jo.elbow.passive) { const pt = Q[e ? n - 1 : 0], H = jo.elbow.host.Q, hq = H[0], hr = H[H.length - 1]; if (Math.min(Math.hypot(hq[0] - pt[0], hq[1] - pt[1]), Math.hypot(hr[0] - pt[0], hr[1] - pt[1])) < 0.25 * R) continue; }      // (the other stroke snapped onto this very end: the corner is theirs - this end stays put)
      const host = jo.elbow ? jo.elbow.host : jo.host, inHost = pt => { const hh = nearestOn(pt[0], pt[1], [host]); return hh && hh.d <= 0.95 * host.R; };
      for (let it = 0; it < 14 && line.length > 4; it++) {
        const k = e ? line.length - 1 : 0, kb = e ? line.length - 2 : 1, c = line[k], dv = nrm(c[0] - line[kb][0], c[1] - line[kb][1]), nn = [-dv[1], dv[0]];
        if (inHost([c[0] + nn[0] * R, c[1] + nn[1] * R]) && inHost([c[0] - nn[0] * R, c[1] - nn[1] * R])) break;
        const nc = [c[0] - dv[0] * 0.15 * R, c[1] - dv[1] * 0.15 * R];
        if (Math.hypot(nc[0] - line[kb][0], nc[1] - line[kb][1]) < 0.05 * R || (nc[0] - line[kb][0]) * dv[0] + (nc[1] - line[kb][1]) * dv[1] < 0) { if (e) line.splice(k, 1); else break; } else line[k] = nc;      // (at the start nothing is removed: indices into the line must hold)
        if (!inHost(line[e ? line.length - 1 : 0])) break;      // (never pulled out of the other stroke altogether)
      }
    }
    // a cut end stops short of its guide by as much as its slant needs, so the flat foot can be filled out to the line
    for (const e of [0, 1]) {
      if (cut[e] == null) continue;
      const d = endDir(e), sh = Math.min(2 * R, R * Math.abs(d[0] / (d[1] || 1e-6))), c = line[e ? line.length - 1 : 0];
      if (sh <= 0 || line.length < 4) continue;
      while (line.length > 3 && Math.hypot(line[e ? line.length - 2 : 1][0] - c[0], line[e ? line.length - 2 : 1][1] - c[1]) < sh) { if (e) line.splice(line.length - 2, 1); else line.splice(1, 1); }
      line[e ? line.length - 1 : 0] = [c[0] - d[0] * sh, c[1] - d[1] * sh];
    }
    for (let k = 1; k < line.length; k++) LL.push(LL[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
    const T = LL[LL.length - 1], s0 = LL[Math.min(lead.length, LL.length - 1)], s1 = LL[Math.min(lead.length + n - 1, LL.length - 1)], body = s1 - s0;
    const zone0 = join[0] || cut[0] != null ? 0 : blunt[0] ? 0.35 * Math.min(body, 2.5 * R) : s0 + Math.min(P.blade * body, 4.5 * R) * taperK[0], zone1 = join[1] || cut[1] != null ? 0 : blunt[1] ? 0.35 * Math.min(body, 2.5 * R) : (T - s1) + Math.min(P.blade * body, 4.5 * R) * taperK[1];
    // a blade: a free end whose last run comes off a bend (a leg off a shoulder, a spike off a bar) is a wedge, thickest at
    // the bend and thinning evenly to its point
    const wedge = [0, 1].map(e => {
      if (join[e] || cut[e] != null || blunt[e]) return null;
      const k = rootOf(e); if (k == null) return null;
      let sR = LL[Math.min(lead.length + k, LL.length - 1)];
      const jo = join[1 - e]; if (!bends.length && jo && jo.R) sR = e ? sR + 1.1 * jo.R : sR - 1.1 * jo.R;      // (rooted at a join: the root is where it leaves the other stroke's ink, not on its centre line)
      const run = e ? s1 - sR : sR - s0;
      return bladeEnd[e] && run > 2 * R && run <= (bends.length ? 0.8 : 1.01) * body ? sR : null;
    });
    st.dbg = { wedge, bends, n, h, body, s0, s1, T, blunt, LLb: bends.map(k => LL[Math.min(lead.length + k, LL.length - 1)]) };
    const rad = k => {
      const s = LL[k], a = line[Math.min(k + 1, line.length - 1)], b = line[Math.max(k - 1, 0)], ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
      let r = R * (1 - P.contrast * Math.abs(Math.cos(ang - P.nib * D)) ** 2);
      if (add && (add.swell || add.tilt || add.thick)) { const u = T > 0 ? s / T : 0.5; r *= Math.exp((add.thick || 0) + add.swell * (Math.sin(Math.PI * u) - 0.64) + add.tilt * (0.5 - u) * 2); }      // (the brain's width profile)
      // (the blade swells in over about one and a half half-widths after its bend, so the bend itself shows no bump)
      const sw = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      // (the blade is at its full root at the bend, swelling up to it over about one and a half half-widths before)
      // (it holds its root for about the width of what it leaves, then thins evenly)
      if (wedge[0] != null && s <= wedge[0]) return P.root * R * endwK[0] * Math.min(1, s / Math.max(1e-6, wedge[0] - P.rootHold * R));
      if (wedge[1] != null && s >= wedge[1]) return P.root * R * endwK[1] * Math.min(1, (T - s) / Math.max(1e-6, T - wedge[1] - P.rootHold * R));
      if (zone0 > 0 && s < zone0) r *= blunt[0] ? 0.7 + 0.3 * Math.sqrt(s / zone0) : Math.pow(s / zone0, 1.4 * tpowK[0]) * (1 + (endwK[0] - 1) * (1 - s / zone0));      // (a blunt end only rounds off)
      if (zone1 > 0 && T - s < zone1) r *= blunt[1] ? 0.7 + 0.3 * Math.sqrt((T - s) / zone1) : Math.pow((T - s) / zone1, 1.4 * tpowK[1]) * (1 + (endwK[1] - 1) * (1 - (T - s) / zone1));
      if (join[0] && s0 > 0 && s < s0) r *= Math.pow(s / s0, 0.8);            // a joined end: a wedge driven into its host, no knob
      if (join[1] && T > s1 && s > s1) r *= Math.pow((T - s) / (T - s1), 0.8);
      if (join[0] && join[0].inside) r *= Math.pow(clamp(s / Math.max(1e-6, (join[0].reachTo ? 0.6 : 1) * join[0].R), 0.2, 1), 0.8);      // (an end stopping inside another stroke tapers into it: a wobbly hand's square corner would poke out - measured from the end as carried on, so a carried-on stretch keeps its width until it is inside)
      if (join[1] && join[1].inside) r *= Math.pow(clamp((T - s) / Math.max(1e-6, (join[1].reachTo ? 0.6 : 1) * join[1].R), 0.2, 1), 0.8);
      if (join[0] && !join[0].self && !join[0].elbow) r *= 0.62 + 0.38 * clamp((s - s0) / (1.6 * R), 0, 1);      // (not at an elbow: there the corner needs both sides at full width)      // (and it slims as it arrives, so its shoulder does not stand out)
      if (join[1] && !join[1].self && !join[1].elbow) r *= 0.62 + 0.38 * clamp((s1 - s) / (1.6 * R), 0, 1);
      return r;
    };
    const RR = line.map((_, k) => rad(k));
    // the weight changes gradually (over about a stroke's width), so a heavy run turning into a light one shows no step
    const passes = Math.round(clamp(1.2 * R / ds, 1, 12)) ** 2 >> 1;
    const keepW = k => (wedge[0] != null && LL[k] <= wedge[0]) || (wedge[1] != null && LL[k] >= wedge[1]);      // (a blade keeps its full root: a shoulder joins it to its bar)
    for (let it = 0; it < passes; it++) { const R0 = RR.slice(); for (let k = 1; k + 1 < RR.length; k++) if (!keepW(k)) RR[k] = Math.min(R0[k], (R0[k - 1] + 2 * R0[k] + R0[k + 1]) / 4); }      // (only ever down: needles stay sharp)
    st.dbg.RR = RR.filter((_, i) => i % 10 === 0).map(v => +v.toFixed(2)); st.dbg.LLs = LL.filter((_, i) => i % 10 === 0).map(v => +v.toFixed(1));
    // the body: square-ended pieces, and at every bend a mitre filling the outside of the turn (no round knobs where a
    // heavy run meets a light one); a closed bowl is mitred where it closes too
    const closed = !!(join[1] && join[1].self), Ln = line.length;
    const bend = (p, q, c) => { const a = nrm(c[0] - p[0], c[1] - p[1]), b = nrm(q[0] - c[0], q[1] - c[1]); return Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)); };
    const sq = line.map((c, k) => k > 0 && k + 1 < Ln ? bend(line[k - 1], line[k + 1], c) >= P.mitreBend * D : closed && Ln > 3 && bend(line[Ln - 2], line[1], line[0]) >= P.mitreBend * D);      // (square ends where a mitre is placed, round joints elsewhere - a curve is all round joints, which can not leave gaps)
    for (const e of [0, 1]) {      // (an end that stops inside another stroke's ink, or meets one in an elbow, or is cut, ends square)
      if (!(cut[e] != null || (join[e] && (join[e].inside || join[e].elbow)))) continue;
      for (let i = 0; i < (cut[e] != null ? 3 : 1) && i < Ln; i++) sq[e ? Ln - 1 - i : i] = true;      // (a cut end: its last joints too, so no cap pokes below the line)
    }
    const shoulderAt = new Set(shoulders.map(sh => lead.length + sh.k)), skipSeg = new Set();      // (at a shoulder each side keeps its own width right up to the corner)
    // a shoulder: each side keeps its own thickness (the bar its own, the blade its root); their outer edges are carried
    // on until they meet and the corner they make is rounded on a true arc; the inside corner gets a small fillet
    const meet = (p1, d1, p2, d2) => { const det = d1[0] * -d2[1] + d1[1] * d2[0]; if (Math.abs(det) < 1e-9) return null; const wx = p2[0] - p1[0], wy = p2[1] - p1[1], t = (wx * -d2[1] + wy * d2[0]) / det; return [p1[0] + d1[0] * t, p1[1] + d1[1] * t]; };
    for (const sh of shoulders) {
      const li = lead.length + sh.k; if (li <= 0 || li >= Ln - 1) continue;
      const c = line[li], rA = RR[li - 1], rB = RR[li + 1], { da, db, th } = sh, o = nrm(da[0] - db[0], da[1] - db[1]);
      const side = v => { const n1 = [-v[1], v[0]]; return n1[0] * o[0] + n1[1] * o[1] >= 0 ? n1 : [v[1], -v[0]]; }, na = side(da), nb = side(db);
      const A = [c[0] + na[0] * rA, c[1] + na[1] * rA], B = [c[0] + nb[0] * rB, c[1] + nb[1] * rB], M = meet(A, da, B, db);
      if (!M) continue;
      const phi = Math.PI - th, ro = P.outerRound * Math.max(rA, rB), MB = Math.hypot(M[0] - B[0], M[1] - B[1]), MA = Math.hypot(M[0] - A[0], M[1] - A[1]);
      // (the arc may run on down the heavier side, past where the lighter one ends - but not past either side's own run)
      const runA = Math.hypot(c[0] - line[Math.max(0, li - 3 * h)][0], c[1] - line[Math.max(0, li - 3 * h)][1]), runB = Math.hypot(c[0] - line[Math.min(Ln - 1, li + 3 * h)][0], c[1] - line[Math.min(Ln - 1, li + 3 * h)][1]);
      const dT = Math.min(ro / Math.tan(phi / 2), 0.95 * MA, 1.5 * Math.max(rA, rB), 0.6 * runA, 0.6 * runB);
      const T1 = [M[0] - da[0] * dT, M[1] - da[1] * dT], T2 = [M[0] + db[0] * dT, M[1] + db[1] * dT], bis = nrm(-da[0] + db[0], -da[1] + db[1]), rr = dT * Math.tan(phi / 2), Cc = [M[0] + bis[0] * rr / Math.sin(phi / 2), M[1] + bis[1] * rr / Math.sin(phi / 2)];
      const a0 = Math.atan2(T1[1] - Cc[1], T1[0] - Cc[0]), a1 = Math.atan2(T2[1] - Cc[1], T2[0] - Cc[0]); let sw = a1 - a0; while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI;
      const poly = [c, A, T1]; for (let j = 1; j < 10; j++) { const an = a0 + sw * j / 10; poly.push([Cc[0] + rr * Math.cos(an), Cc[1] + rr * Math.sin(an)]); }
      if (dT > MB) {      // (the arc runs on down the heavier side: this piece also covers that side's first stretch, whose own square corner would poke past the arc)
        // (only while the side runs straight on from the corner: where it curves away, the piece stops, so no gaps open)
        let ke = li + 1; const off = k => Math.abs((line[k][0] - c[0]) * nb[0] + (line[k][1] - c[1]) * nb[1]);
        while (ke < Ln - 1 && (line[ke][0] - c[0]) * db[0] + (line[ke][1] - c[1]) * db[1] < dT - MB && off(ke + 1) < 0.12 * rB) ke++;
        const pr = (line[ke][0] - c[0]) * db[0] + (line[ke][1] - c[1]) * db[1];
        poly.push(T2, [B[0] + db[0] * pr, B[1] + db[1] * pr], [c[0] - nb[0] * rB + db[0] * pr, c[1] - nb[1] * rB + db[1] * pr], [c[0] - nb[0] * rB, c[1] - nb[1] * rB]);
        poly.shift();      // (from the bar's top edge round to the leg's inside edge: convex, and what it spans left of the corner is bar anyway)
        for (let k = li; k < ke; k++) skipSeg.add(k);
      } else poly.push(T2, B);
      polys.push(poly);
      const Ai = [c[0] - na[0] * rA, c[1] - na[1] * rA], Bi = [c[0] - nb[0] * rB, c[1] - nb[1] * rB], ci = meet(Ai, da, Bi, db);
      if (ci) { const t = P.innerRound * Math.max(rA, rB) / Math.tan(phi / 2); polys.push([[ci[0] - da[0] * t, ci[1] - da[1] * t], c, [ci[0] + db[0] * t, ci[1] + db[1] * t]]); }      // (a triangle over the inside corner: its far side is the fillet)
    }
    for (const li of shoulderAt) if (li < Ln) for (let k = Math.max(0, li - 8);      // (a shoulder on a stretch that was trimmed off has nothing to guard)
      k <= Math.min(Ln - 1, li + 8); k++) if (Math.hypot(line[k][0] - line[li][0], line[k][1] - line[li][1]) < 1.2 * Math.max(RR[k], RR[li])) sq[k] = true;      // (no round joint near a shoulder pokes past it)
    for (let k = 0; k + 1 < Ln; k++) if (!skipSeg.has(k)) seg(line[k], shoulderAt.has(k) ? RR[k + 1] : RR[k], line[k + 1], shoulderAt.has(k + 1) ? RR[k] : RR[k + 1], sq[k] || skipSeg.has(k - 1), sq[k + 1]);
    // a cut end: its square end is filled out to the guide, so the stroke stands on the line with a flat foot
    for (const e of [0, 1]) {
      if (cut[e] == null) continue;
      const k = e ? Ln - 1 : 0, c = line[k], d = endDir(e), nn = [-d[1], d[0]], r = RR[k], g = cut[e];
      if (Math.abs(d[1]) < 0.2) continue;
      const P1 = [c[0] + nn[0] * r, c[1] + nn[1] * r], P2 = [c[0] - nn[0] * r, c[1] - nn[1] * r], t1 = (g - P1[1]) / d[1], t2 = (g - P2[1]) / d[1];
      polys.push([P1, [P1[0] + d[0] * t1, g], [P2[0] + d[0] * t2, g], P2]);
    }
    const mitre = (p, q, c, r) => {
      const a = nrm(c[0] - p[0], c[1] - p[1]), b = nrm(q[0] - c[0], q[1] - c[1]), cs = clamp(a[0] * b[0] + a[1] * b[1], -1, 1), t = Math.acos(cs);
      if (t < P.mitreBend * D || r <= 0) return;      // (only at a real bend: along a curve the round joints are seamless)
      const o = nrm(a[0] - b[0], a[1] - b[1]), side = v => { const n1 = [-v[1], v[0]]; return n1[0] * o[0] + n1[1] * o[1] >= 0 ? n1 : [v[1], -v[0]]; }, na = side(a), nb = side(b);
      const mr = r / Math.max(0.55, Math.cos(Math.min(t, 2.6) / 2));      // (mitre limit about 1.8: a hairpin gets a short point, not a slab)
      polys.push([c, [c[0] + na[0] * r, c[1] + na[1] * r], [c[0] + o[0] * mr, c[1] + o[1] * mr], [c[0] + nb[0] * r, c[1] + nb[1] * r]]);
    };
    const footN = [cut[0] != null ? 4 : 0, cut[1] != null ? 4 : 0];      // (no mitres where a foot was trimmed: the trim can leave a kink)
    for (let k = 1; k + 1 < Ln; k++) if (k >= footN[0] && k < Ln - 1 - footN[1] && !shoulderAt.has(k)) mitre(line[k - 1], line[k + 1], line[k], RR[k]);
    if (closed && Ln > 3) mitre(line[Ln - 2], line[1], line[0], RR[0]);
    // an elbow: this end and the host's end meet in one corner; their outer edges are carried on until they meet
    for (const e of [0, 1]) {
      const el = join[e] && join[e].elbow; if (!el || el.passive) continue;      // (an elbow found without snapping keeps to the pull-back above: a corner fill from two wobbly directions would stick out)
      const H = el.host.Q, hk = el.he ? H.length - 1 : 0, hj = el.he ? Math.max(0, H.length - 1 - el.host.h) : Math.min(H.length - 1, el.host.h);
      const c = line[e ? Ln - 1 : 0], a = nrm(H[hk][0] - H[hj][0], H[hk][1] - H[hj][1]), b = endDir(e), rA = el.host.R * 0.95, rB = RR[e ? Ln - 1 : 0];
      const th = Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1));
      if (th < 0.2 || th > 2.9) continue;
      const pick = (v, w) => { const n1 = [-v[1], v[0]]; return n1[0] * w[0] + n1[1] * w[1] >= 0 ? n1 : [v[1], -v[0]]; }, nA = pick(a, b), nB = pick(b, a);      // (each body's far edge: the one facing away from the other body, which lies back along -b / -a)
      const v0 = nB[0] * rB - nA[0] * rA, v1 = nB[1] * rB - nA[1] * rA, det = -a[0] * b[1] + a[1] * b[0];
      if (Math.abs(det) < 1e-6) continue;
      const t = (v0 * -b[1] + b[0] * v1) / det;
      if (t < 0) continue;
      let M = [c[0] + nA[0] * rA + a[0] * t, c[1] + nA[1] * rA + a[1] * t];
      const lim = 3.2 * Math.max(rA, rB), dm = Math.hypot(M[0] - c[0], M[1] - c[1]);
      if (dm > lim) M = [c[0] + (M[0] - c[0]) * lim / dm, c[1] + (M[1] - c[1]) * lim / dm];
      polys.push([c, [c[0] + nA[0] * rA, c[1] + nA[1] * rA], M, [c[0] + nB[0] * rB, c[1] + nB[1] * rB]]);
    }
    // ---- off every sharp turn a needle, pointing out of the turn ----
    for (const k of corners) {
      const a = nrm(Q[k][0] - Q[k - h][0], Q[k][1] - Q[k - h][1]), b = nrm(Q[k + h][0] - Q[k][0], Q[k + h][1] - Q[k][1]), sharp = turn[k] >= P.spikeTurn * D;
      const o = nrm(a[0] - b[0], a[1] - b[1]), ang = sharp ? snapAng(Math.atan2(o[1], o[0]), 2 * P.angleTol) : Math.atan2(o[1], o[0]);
      const c = Q[k], rc = RR[clamp(lead.length + k, 0, RR.length - 1)];
      if (!sharp) continue;
      const Ls = R * (P.spike[0] + (P.spike[1] - P.spike[0]) * amt) * (0.6 + 0.4 * Math.sin(turn[k] / 2));
      const steps = Math.max(3, Math.ceil(Ls / ds)), r0 = 0.85 * rc;
      for (let i = 0; i < steps; i++) {
        const f0 = i / steps, f1 = (i + 1) / steps;
        seg([c[0] + Math.cos(ang) * Ls * f0, c[1] + Math.sin(ang) * Ls * f0], r0 * Math.pow(1 - f0, sharp ? 1.4 : 1), [c[0] + Math.cos(ang) * Ls * f1, c[1] + Math.sin(ang) * Ls * f1], r0 * Math.pow(1 - f1, sharp ? 1.4 : 1));
      }
    }
    for (let k = p0; k < prims.length; k++) prims[k].own = si; for (let k = q0; k < polys.length; k++) polys[k].own = si;
  });
  snapInk.lastPolys = polys; snapInk.lastQ = done.map(st => st.Q.map(q => q.slice()));
  snapInk.last = done.map(st => ({ dbg: st.dbg, join: st.join.map(j => j ? (j.self ? 'self' : j.inside ? 'inside' : 'join') : null), cut: st.cut, pierce: st.pierce, a: st.Q[0], b: st.Q[st.n - 1] }));      // (for the test rig)
  if (opts && opts.only != null) { for (let k = prims.length - 1; k >= 0; k--) if (prims[k].own !== opts.only) prims.splice(k, 1); for (let k = polys.length - 1; k >= 0; k--) if (polys[k].own !== opts.only) polys.splice(k, 1); }
  if (opts && opts.keep) { const keep = new Set(opts.keep); for (let k = prims.length - 1; k >= 0; k--) if (!keep.has(prims[k].own)) prims.splice(k, 1); for (let k = polys.length - 1; k >= 0; k--) if (!keep.has(polys[k].own)) polys.splice(k, 1); }      // (only these items' ink: Snap strokes on another engine shape the snapping but are drawn there)
  if (!prims.length) { snapCache.set(key, []); return []; }
  // ---- the ink: the union of every tapered segment, traced as outlines ----
  let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity, rMin = Infinity;
  for (const p of prims) { const r = Math.max(p[2], p[5]); X0 = Math.min(X0, p[0] - r, p[3] - r); X1 = Math.max(X1, p[0] + r, p[3] + r); Y0 = Math.min(Y0, p[1] - r, p[4] - r); Y1 = Math.max(Y1, p[1] + r, p[4] + r); }
  for (const st of done) rMin = Math.min(rMin, st.R);      // (the grid is sized by the strokes' half-widths, not by their needle tips)
  for (const poly of polys) for (const q of poly) { X0 = Math.min(X0, q[0]); X1 = Math.max(X1, q[0]); Y0 = Math.min(Y0, q[1]); Y1 = Math.max(Y1, q[1]); }
  let step = Math.max(0.008, (Number.isFinite(rMin) ? rMin : 0.1) * (quick ? 0.2 : 0.06));
  const cap = quick ? 2.5e5 : 1.8e6;
  // (with self-repair on, the grid keeps a margin as wide as the repairs reach: its edge must read as paper, not ink)
  const mg = P.repair ? (P.repairCrack + P.repairStub) * (Number.isFinite(rMin) ? rMin : 0.5) + 0.0 : 0;
  X0 -= mg; Y0 -= mg; X1 += mg; Y1 += mg;
  while (((X1 - X0) / step + 3) * ((Y1 - Y0) / step + 3) > cap) step *= 1.15;
  const W = Math.ceil((X1 - X0) / step) + 3, H = Math.ceil((Y1 - Y0) / step) + 3, ox = X0 - step, oy = Y0 - step;
  const depth = new Float32Array(W * H).fill(-1e9);
  const owner = new Int16Array(W * H).fill(-1);      // (which stroke's ink is deepest at each cell - the repair reads it)
  for (const pr of prims) {
    const [ax, ay, ar, bx, by, brr, flat] = pr, own = pr.own == null ? -1 : pr.own;
    const r = Math.max(ar, brr) + step, c0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - ox) / step - 0.5)), c1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + r - ox) / step));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by) - r - oy) / step - 0.5)), r1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + r - oy) / step));
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let row = r0; row <= r1; row++) {
      const y = oy + (row + 0.5) * step;
      for (let col = c0; col <= c1; col++) {
        const x = ox + (col + 0.5) * step, f0 = l2 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0, f = clamp(f0, 0, 1);
        if ((f0 < 0 && (flat & 1)) || (f0 > 1 && (flat & 2))) continue;
        const ex = x - ax - f * dx, ey = y - ay - f * dy, v = ar + (brr - ar) * f - Math.sqrt(ex * ex + ey * ey), i = row * W + col;
        if (v > depth[i]) { depth[i] = v; owner[i] = own; }
      }
    }
  }
  for (const poly of polys) {      // a convex fill: depth is the distance to its nearest edge
    let ar = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; ar += a[0] * b[1] - b[0] * a[1]; }
    const sg = ar >= 0 ? 1 : -1, E = poly.map((a, i) => { const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0], a[1], sg * -(b[1] - a[1]) / l, sg * (b[0] - a[0]) / l]; });
    const c0 = Math.max(0, Math.floor((Math.min(...poly.map(q => q[0])) - ox) / step - 1)), c1 = Math.min(W - 1, Math.ceil((Math.max(...poly.map(q => q[0])) - ox) / step + 1));
    const r0 = Math.max(0, Math.floor((Math.min(...poly.map(q => q[1])) - oy) / step - 1)), r1 = Math.min(H - 1, Math.ceil((Math.max(...poly.map(q => q[1])) - oy) / step + 1));
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const x = ox + (col + 0.5) * step, y = oy + (row + 0.5) * step, i = row * W + col;
      let v = Infinity; for (const e of E) v = Math.min(v, (x - e[0]) * e[2] + (y - e[1]) * e[3]);
      if (poly.disk) v = Math.min(v, poly.disk[2] - Math.hypot(x - poly.disk[0], y - poly.disk[1]));
      if (v > depth[i]) { depth[i] = v; owner[i] = poly.own == null ? -1 : poly.own; }
    }
  }
  // ---- self-repair: the finished ink checks itself before it is traced (see snapRepair) ----
  // (what it knows about the letter: whose ink is where, how wide each stroke is, and which strokes are joined)
  const joinedPairs = new Set(); done.forEach((st, si) => { for (const jo of st.join) { if (!jo || jo.self) continue; const host = jo.elbow ? jo.elbow.host : jo.host, hi = done.indexOf(host); if (hi >= 0) { joinedPairs.add(si + '|' + hi); joinedPairs.add(hi + '|' + si); } } for (const pi of st.piercedBy || []) { joinedPairs.add(si + '|' + pi); joinedPairs.add(pi + '|' + si); } });
  snapInk.lastFix = P.repair ? snapRepair(depth, W, H, step, rMin, P, { owner, R: done.map(st => st.R), joined: (a, b) => a === b || a < 0 || b < 0 || joinedPairs.has(a + '|' + b) }) : null;
  const F = new Float32Array(W * H);
  for (let i = 0; i < F.length; i++) F[i] = Math.exp(clamp(depth[i] / step, -20, 20));
  const out = [];
  for (const loop of isoLoops(F, W, H)) {
    const pts = [];
    for (const [gx, gy] of loop) {
      const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.3) pts.push([x, y]);
    }
    let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    if (pts.length >= 3 && Math.abs(area) > 8 * step * step) out.push(pts.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]));      // (specks left by a needle's last hair are dropped)
  }
  if (snapCache.size > 24) snapCache.delete(snapCache.keys().next().value);
  snapCache.set(key, out);
  return out;
}
// Snap's self-repair, run on the finished ink of a letter (depth: inside > 0, on a W x H grid of cell `step`):
//   1. cracks: any gap in the ink narrower than about P.repairCrack half-widths - teeth between pieces, pinholes,
//      nicks where two strokes almost meet - is sealed (a morphological closing)
//   2. stubs: bits that stick out but are too narrow to be ink of the letter - tabs, slivers, specks - are shaved off
//      (an opening), EXCEPT where what would be shaved is long and narrow: that is a needle or a lash, and it stays
//   3. crumbs: islands of ink smaller than a dot of the stroke's own size are dropped
// Returns what it fixed, for the tests.
function snapEdt(mask, W, H) {      // squared distance (cells) to the nearest set cell - Felzenszwalb & Huttenlocher
  const INF = 1e12, N = W * H, g = new Float64Array(N);
  const one = (f, n, out, v, z) => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) { let sv; while (true) { const p = v[k]; sv = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (sv <= z[k] && k > 0) k--; else break; } if (sv <= z[k]) { v[0] = q; z[0] = -INF; z[1] = INF; k = 0; continue; } k++; v[k] = q; z[k] = sv; z[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; out[q] = (q - p) * (q - p) + f[p]; } };
  const L = Math.max(W, H), f = new Float64Array(L), o = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = mask[y * W + x] ? 0 : INF; one(f, H, o, v, z); for (let y = 0; y < H; y++) g[y * W + x] = o[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = g[y * W + x]; one(f, W, o, v, z); for (let x = 0; x < W; x++) g[y * W + x] = o[x]; }
  return g;
}
function snapRepair(depth, W, H, step, rMin, P, ctx) {
  // ctx: { owner (which stroke's ink is at each cell), R (each stroke's half-width), joined(a, b) }. The repair knows the
  // letter: a gap inside one stroke or between joined strokes is a crack, but a gap between two strokes that do not
  // join is a slit and is meant; a stub is judged against the width of the stroke it grows from; edges are smoothed
  // only where the ink is solid, never on a needle or a tip.
  const N = W * H, own = ctx && ctx.owner, Rof = k => (ctx && ctx.R && ctx.R[k] > 0 ? ctx.R[k] : rMin), joined = ctx ? ctx.joined : () => true;
  const Rmax = ctx && ctx.R && ctx.R.length ? Math.max(rMin, ...ctx.R) : rMin;
  const ink = new Uint8Array(N); for (let i = 0; i < N; i++) ink[i] = depth[i] > 0 ? 1 : 0;
  const rc = P.repairCrack * Rmax / step, rc2 = rc * rc;
  // 1. cracks: grow the ink and shrink it back; a cell that this fills is sealed - unless it lies between the inks of
  //    two strokes that do not join (looking out along four axes from it): that is a slit, and stays open
  const dIn = snapEdt(ink, W, H), grown = new Uint8Array(N); for (let i = 0; i < N; i++) grown[i] = dIn[i] <= rc2 ? 1 : 0;
  const notGrown = new Uint8Array(N); for (let i = 0; i < N; i++) notGrown[i] = grown[i] ? 0 : 1;
  const dOutG = snapEdt(notGrown, W, H), closed = new Uint8Array(N); let sealed = 0, slits = 0;
  const reach = Math.ceil(2 * rc) + 1;      // (a sealed cell can lie up to two crack sizes from the far side's ink)
  for (let i = 0; i < N; i++) {
    if (ink[i]) { closed[i] = 1; continue; }
    if (!(dOutG[i] > rc2)) continue;
    // its own scale: the crack size of the thinner stroke beside it decides (a thin stroke's cracks are smaller)
    // (all the ink within reach, in a disc around it: if it belongs to two strokes that do not join, this is a slit)
    const x = i % W, y = (i / W) | 0; let slit = false, rLoc = Rmax; const seenO = [];
    for (let dy = -reach; dy <= reach && !slit; dy++) for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > reach * reach) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (!ink[j]) continue;
      const o = own ? own[j] : -1; if (o < 0 || seenO.includes(o)) continue;
      rLoc = Math.min(rLoc, Rof(o)); for (const q of seenO) if (!joined(q, o)) { slit = true; break; } seenO.push(o); if (slit) break;
    }
    if (slit) { slits++; continue; }
    if (Math.sqrt(dIn[i]) > P.repairCrack * rLoc / step + 0.5) continue;      // (wider than this stroke's own crack size)
    closed[i] = 1; sealed++;
  }
  // 2. stubs: shrink by the heaviest stroke's stub size and grow back; what does not come back is narrow. Each such
  //    piece is judged by the stroke it grows from: shaved if it is narrower than that stroke's stub size and is not
  //    long and narrow (a needle, which stays)
  const ro = P.repairStub * Rmax / step, ro2 = ro * ro;
  const notClosed = new Uint8Array(N); for (let i = 0; i < N; i++) notClosed[i] = closed[i] ? 0 : 1;
  const dOut = snapEdt(notClosed, W, H), core = new Uint8Array(N); for (let i = 0; i < N; i++) core[i] = dOut[i] > ro2 ? 1 : 0;
  const dCore = snapEdt(core, W, H), resid = new Uint8Array(N); for (let i = 0; i < N; i++) resid[i] = closed[i] && dCore[i] > ro2 ? 1 : 0;
  const seen = new Uint8Array(N), stack = new Int32Array(N), shave = [], keepTip = new Uint8Array(N);
  let stubs = 0, needles = 0, kept = 0, corners = 0;
  const nearR = Math.ceil(ro) + 3;
  const flood = (mask, seenM, s0) => { let top = 0; stack[top++] = s0; seenM[s0] = 1; const cells = [];
    while (top) { const i = stack[--top]; cells.push(i); const x = i % W, y = (i / W) | 0;
      if (x > 0 && mask[i - 1] && !seenM[i - 1]) { seenM[i - 1] = 1; stack[top++] = i - 1; } if (x < W - 1 && mask[i + 1] && !seenM[i + 1]) { seenM[i + 1] = 1; stack[top++] = i + 1; }
      if (y > 0 && mask[i - W] && !seenM[i - W]) { seenM[i - W] = 1; stack[top++] = i - W; } if (y < H - 1 && mask[i + W] && !seenM[i + W]) { seenM[i + W] = 1; stack[top++] = i + W; } }
    return cells; };
  for (let s0 = 0; s0 < N; s0++) {
    if (!resid[s0] || seen[s0]) continue;
    const cells = flood(resid, seen, s0);
    let mx = 0, my = 0, thick = 0; const votes = new Map();
    for (const i of cells) { mx += i % W; my += (i / W) | 0; thick = Math.max(thick, Math.sqrt(dOut[i])); const o = own ? own[i] : -1; votes.set(o, (votes.get(o) || 0) + 1); }
    mx /= cells.length; my /= cells.length;
    let sxx = 0, syy = 0, sxy = 0; for (const i of cells) { const dx = i % W - mx, dy = ((i / W) | 0) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; } sxx /= cells.length; syy /= cells.length; sxy /= cells.length;
    const tr = sxx + syy, det = sxx * syy - sxy * sxy, l1 = tr / 2 + Math.sqrt(Math.max(0, tr * tr / 4 - det)), l2 = Math.max(1e-6, tr / 2 - Math.sqrt(Math.max(0, tr * tr / 4 - det)));
    let ow = -1, best = -1; for (const [o, c] of votes) if (c > best) { best = c; ow = o; }
    const roOwn = P.repairStub * Rof(ow) / step;
    if (Math.sqrt(l1 / l2) >= P.repairNeedle && Math.sqrt(l1) * 3.5 >= 2.5 * roOwn) { needles++; for (const i of cells) keepTip[i] = 1; continue; }      // a needle: long and narrow
    if (thick > roOwn + 0.5) { kept++; for (const i of cells) keepTip[i] = 1; continue; }      // as thick as its own stroke allows: ink of a thinner stroke, not a stub
    // the stroke's own shape: a corner or a cut end of the stroke whose solid body is right under it - opening rounds
    // every convex corner, but only ink of another stroke poking out (a tab, an overshoot) is a stub
    if (own && ow >= 0) {
      const cv = new Map(); for (let c = 0; c < cells.length; c += Math.max(1, cells.length >> 4)) { const i = cells[c], x = i % W, y = (i / W) | 0;
        for (let dy = -nearR; dy <= nearR; dy++) for (let dx = -nearR; dx <= nearR; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const j = Y * W + X; if (core[j] && own[j] >= 0) cv.set(own[j], (cv.get(own[j]) || 0) + 1); } }
      let co = -1, cb = 0; for (const [o, c] of cv) if (c > cb) { cb = c; co = o; }
      if (co === ow || (co < 0 && cb === 0)) { corners++; continue; }
    }
    stubs++; for (const i of cells) shave.push(i);
  }
  // 3. crumbs: tiny islands of ink, measured against the stroke they belong to
  const keep = new Uint8Array(N); for (let i = 0; i < N; i++) keep[i] = closed[i]; for (const i of shave) keep[i] = 0;
  const seen2 = new Uint8Array(N), crumbCells = []; let crumbs = 0;
  for (let s0 = 0; s0 < N; s0++) {
    if (!keep[s0] || seen2[s0]) continue;
    const cells = flood(keep, seen2, s0), o = own ? own[cells[0]] : -1, minArea = Math.PI * Rof(o) * Rof(o) / (step * step) * P.repairCrumb;
    if (cells.length < minArea) { crumbs++; for (const i of cells) crumbCells.push(i); }
  }
  for (let i = 0; i < N; i++) if (closed[i] && !ink[i]) depth[i] = Math.max(depth[i], 0.5 * step);
  for (const i of shave) depth[i] = Math.min(depth[i], -0.5 * step);
  for (const i of crumbCells) depth[i] = Math.min(depth[i], -0.5 * step);
  // 4. ripples: the edge is smoothed (its signed distance blurred a little) where the ink is solid - away from needles,
  //    tips and thin ink, which smoothing would blunt
  let smoothed = 0;
  if (P.repairSmooth > 0) {
    const sig = P.repairSmooth * rMin / step, rad = Math.max(1, Math.ceil(2.5 * sig));
    if (sig >= 0.6) {
      const inkNow = new Uint8Array(N), outNow = new Uint8Array(N); for (let i = 0; i < N; i++) { inkNow[i] = depth[i] > 0 ? 1 : 0; outNow[i] = inkNow[i] ? 0 : 1; }
      const dI = snapEdt(inkNow, W, H), dO = snapEdt(outNow, W, H), sd = new Float32Array(N);
      for (let i = 0; i < N; i++) sd[i] = inkNow[i] ? Math.sqrt(dO[i]) - 0.5 : 0.5 - Math.sqrt(dI[i]);
      // protected: needles, and thin ink (where the stroke is narrower than about half its own width)
      const prot = new Uint8Array(N);
      for (let i = 0; i < N; i++) { if (keepTip[i]) prot[i] = 1; else if (inkNow[i]) { const o = own ? own[i] : -1; if (depth[i] > 0 && depth[i] < 0.5 * Rof(o) && Math.sqrt(dO[i]) * step >= depth[i] - step) { /* edge cell of solid ink: fine */ } } }
      // thin ink: cells whose distance to the outside never exceeds half the stroke's half-width in their neighbourhood
      const deep = new Uint8Array(N); for (let i = 0; i < N; i++) { const o = own ? own[i] : -1; deep[i] = inkNow[i] && Math.sqrt(dO[i]) * step > 0.5 * Rof(o) ? 1 : 0; }
      const dDeep = snapEdt(deep, W, H);
      for (let i = 0; i < N; i++) if (inkNow[i] && Math.sqrt(dDeep[i]) * step > 0.75 * Rof(own ? own[i] : -1)) prot[i] = 1;      // (no solid core nearby: a needle, a tip, a hairline)
      const protD = snapEdt(prot, W, H);
      const lim = (rad + 1) * step, df = new Float32Array(N); for (let i = 0; i < N; i++) df[i] = Math.max(-lim, Math.min(lim, depth[i]));
      const k = []; let ks = 0; for (let t = -rad; t <= rad; t++) { const w = Math.exp(-t * t / (2 * sig * sig)); k.push(w); ks += w; } for (let t = 0; t < k.length; t++) k[t] /= ks;
      const tmp = new Float32Array(N), bl = new Float32Array(N);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let t = -rad; t <= rad; t++) a += k[t + rad] * df[y * W + clamp(x + t, 0, W - 1)]; tmp[y * W + x] = a; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let t = -rad; t <= rad; t++) a += k[t + rad] * tmp[clamp(y + t, 0, H - 1) * W + x]; bl[y * W + x] = a; }
      for (let i = 0; i < N; i++) {
        if (Math.abs(sd[i]) > rad + 1) continue;      // (the edge band only; faded out towards anything protected)
        const f = Math.max(0, Math.min(1, (Math.sqrt(protD[i]) - rad - 1) / (rad + 2))); if (!f) continue;
        const nv = depth[i] + (bl[i] - df[i]) * f; if ((nv > 0) !== (depth[i] > 0)) smoothed++; depth[i] = nv;
      }
    }
  }
  return { sealed, slits, stubs, needles, kept, corners, crumbs, smoothed, shaved: shave.length };
}
const isSnapInk = st => { const o = st && !st.grown && !st.pc && !st.fit && !st.thread && (!st.kind || st.kind === 'body' || st.kind === 'spindle') && parseSigilSty(st.sty); return !!(o && o.style === 'snap'); };

// Outline of the region where F >= 1, as closed loops (clockwise outside, reversed around holes).
// Walks the border between inside and outside samples and places each point where the surface really crosses.
// (The same edges, found, listed and walked in the same order as ever, so the loops and their points are the same.
//  They are kept in flat arrays - the cell an edge belongs to and which of its four sides it is - not as a map of
//  lists of objects. A corner has at most two edges leaving it: isoA holds the first found, isoB the second.)
let isoA = null, isoB = null;
const ISO_DX = [1, 0, -1, 0], ISO_DY = [0, 1, 0, -1], ISO_NC = [0, 1, 0, -1], ISO_NR = [-1, 0, 1, 0];      // side: 0 top, 1 right, 2 bottom, 3 left
function isoLoops(F, W, H) {
  const S = W + 1, NV = S * (H + 1), ENDK = [1, S, -1, -S];
  if (!isoA || isoA.length < NV) { isoA = new Int32Array(NV); isoB = new Int32Array(NV); }
  const VA = isoA, VB = isoB;
  let cap = 4096, ne = 0, EC = new Int32Array(cap), EK = new Int32Array(cap), ES = new Uint8Array(cap);
  const add = (i, side, k) => {
    if (ne === cap) { cap *= 2; const c2 = new Int32Array(cap), k2 = new Int32Array(cap), s2 = new Uint8Array(cap); c2.set(EC); k2.set(EK); s2.set(ES); EC = c2; EK = k2; ES = s2; }
    EC[ne] = i; EK[ne] = k; ES[ne] = side;
    if (!VA[k]) VA[k] = ne + 1; else VB[k] = ne + 1;
    ne++;
  };
  for (let r = 0; r < H; r++) for (let c = 0, i = r * W, k = r * S; c < W; c++, i++, k++) {
    if (!(F[i] >= 1)) continue;
    if (r === 0 || !(F[i - W] >= 1)) add(i, 0, k);
    if (c === W - 1 || !(F[i + 1] >= 1)) add(i, 1, k + 1);
    if (r === H - 1 || !(F[i + W] >= 1)) add(i, 2, k + S + 1);
    if (c === 0 || !(F[i - 1] >= 1)) add(i, 3, k + S);
  }
  const used = new Uint8Array(ne), loops = [];
  const walk = start => {
    if (used[start]) return;
    const pts = [];
    let cur = start;
    while (cur >= 0 && !used[cur]) {
      used[cur] = 1;
      const i = EC[cur], sd = ES[cur], c = i % W, r = (i - c) / W, dc = ISO_NC[sd], dr = ISO_NR[sd], nc = c + dc, nr = r + dr;
      const va = Math.log(Math.max(F[i], 1e-9)), vb = (nc >= 0 && nr >= 0 && nc < W && nr < H) ? Math.log(Math.max(F[nr * W + nc], 1e-9)) : -20, t = clamp(va / (va - vb || 1), 0.02, 0.98);
      pts.push([c + 0.5 + dc * t, r + 0.5 + dr * t]);
      const k2 = EK[cur] + ENDK[sd], a = VA[k2] - 1, b = VB[k2] - 1;
      if (b < 0) { cur = a; continue; }
      const rx = -ISO_DY[sd], ry = ISO_DX[sd];
      cur = ISO_DX[ES[a]] === rx && ISO_DY[ES[a]] === ry ? a : ISO_DX[ES[b]] === rx && ISO_DY[ES[b]] === ry ? b : !used[a] ? a : !used[b] ? b : -1;
    }
    if (pts.length >= 4) loops.push(pts);
  };
  for (let e = 0; e < ne; e++) {
    const k = EK[e];
    if (VA[k] - 1 !== e) continue;                 // (the second edge of a corner comes right after the first, as it did in its list)
    walk(e);
    if (VB[k]) walk(VB[k] - 1);
  }
  for (let e = 0; e < ne; e++) { VA[EK[e]] = 0; VB[EK[e]] = 0; }
  return loops;
}

/* ---------------- dot matrix: a shape redrawn as a screen of dots ---------------- */

let dotCanvas = null;

// ink: outlines. Returns the dots as outlines, or null when there is nothing to work on (the caller keeps the ink).
function dotScreen(ink, p, w) {
  if (!ink.length || typeof document === 'undefined') return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of ink) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  if (!(x1 >= x0) || !(y1 >= y0)) return null;
  let P = Math.max(0.012, p.spacing * w);
  while ((x1 - x0 + P) * (y1 - y0 + P) / (P * P) > 60000) P *= 2;          // never more dots than a letter can carry
  const R = P * p.dot / 2, sigma = p.fade * w / 2, pad = 3 * sigma + 2 * P;
  // paint the ink
  const bw = x1 - x0 + 2 * pad, bh = y1 - y0 + 2 * pad, res = Math.min(clamp(5 / P, 12, 200), Math.sqrt(4e5 / (bw * bh)));
  const W = Math.max(2, Math.ceil(bw * res)), H = Math.max(2, Math.ceil(bh * res)), ox = x0 - pad, oy = y0 - pad;
  const cv = dotCanvas || (dotCanvas = document.createElement('canvas'));
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
  for (const c of ink) {
    for (const s of c) {
      if (s[0] === 'M') path.moveTo(s[1], s[2]); else if (s[0] === 'L') path.lineTo(s[1], s[2]);
      else if (s[0] === 'Q') path.quadraticCurveTo(s[1], s[2], s[3], s[4]); else if (s[0] === 'C') path.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6]);
    }
    path.closePath();
  }
  g.setTransform(res, 0, 0, res, -ox * res, -oy * res);
  g.fillStyle = '#000'; g.fill(path, 'nonzero');
  const d = g.getImageData(0, 0, W, H).data, F = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) F[i] = d[i * 4 + 3] / 255;
  // soften it: at least enough that a dot reads the ink under its own grid square, not one pixel of it
  const sg = Math.max(sigma, P * 0.2) * res, br = Math.round((Math.sqrt(4 * sg * sg + 1) - 1) / 2);
  if (br >= 1) for (let k = 0; k < 3; k++) boxBlur(F, W, H, br);
  const at = (x, y) => {
    const fx = (x - ox) * res - 0.5, fy = (y - oy) * res - 0.5, c = Math.floor(fx), r = Math.floor(fy);
    if (c < 0 || r < 0 || c >= W - 1 || r >= H - 1) return 0;
    const tx = fx - c, ty = fy - r, i = r * W + c;
    return (F[i] * (1 - tx) + F[i + 1] * tx) * (1 - ty) + (F[i + W] * (1 - tx) + F[i + W + 1] * tx) * ty;
  };
  // the screen: a grid fixed to the page, turned by `angle`
  const a = p.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), hex = p.grid === 'hex', rowH = hex ? P * Math.sqrt(3) / 2 : P;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of [[ox, oy], [ox + bw, oy], [ox, oy + bh], [ox + bw, oy + bh]]) {
    const u = x * ca + y * sa, v = -x * sa + y * ca;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  // sweep: how far across the shape each dot lies, in the direction the dots die away
  const ta = p.toward * Math.PI / 180, tx = Math.cos(ta), ty = Math.sin(ta);
  let s0 = Infinity, s1 = -Infinity;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { const q = x * tx + y * ty; s0 = Math.min(s0, q); s1 = Math.max(s1, q); }
  const gamma = Math.pow(2, -2 * p.reach), out = [];
  for (let j = Math.floor(v0 / rowH); j <= Math.ceil(v1 / rowH); j++) {
    const shift = hex && (j & 1) ? P / 2 : 0, v = j * rowH;
    for (let i = Math.floor((u0 - shift) / P); i <= Math.ceil((u1 - shift) / P); i++) {
      const u = i * P + shift, x = u * ca - v * sa, y = u * sa + v * ca;
      let tone = at(x, y);
      if (tone <= 0.002) continue;
      tone = Math.pow(Math.min(1, tone), gamma);
      if (p.sweep > 0) tone *= clamp((1 - (x * tx + y * ty - s0) / (s1 - s0 || 1)) / p.sweep, 0, 1);
      let k = Math.sqrt(tone);                           // a dot's area, not its width, follows the ink
      if (p.vary > 0) k *= 1 - p.vary * rand01(i * 7.31 + j * 131.7, 5);
      if (k < p.min || k <= 0) continue;
      const r = R * k;
      if (r < 0.002) continue;
      if (p.shape === 'round') out.push(circleContour(x, y, r));
      else {
        const t = p.shape === 'diamond' ? Math.PI / 4 : 0, ex = Math.cos(a + t) * r, ey = Math.sin(a + t) * r;
        out.push(poly([[x - ex + ey, y - ey - ex], [x + ex + ey, y + ey - ex], [x + ex - ey, y + ey + ex], [x - ex - ey, y - ey + ex]]));
      }
    }
  }
  return out;
}

/* ---------------- compress: a shape redrawn as a tiny picture blown back up ---------------- */

let compCanvas = null;

// ink: outlines. The ink is painted as coverage on a grid of fake pixels fixed to the page (so strokes side by side
// share one grid), the little picture is enlarged (nearest for stair-steps, bilinear for blobs), cut at a threshold
// and traced. Returns outlines (none, if the threshold leaves nothing), or null when there is nothing to work on.
function compressInk(ink, p, w) {
  if (!ink.length || typeof document === 'undefined') return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of ink) for (const s of c) for (let i = 1; i + 1 < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); y0 = Math.min(y0, s[i + 1]); y1 = Math.max(y1, s[i + 1]); }
  if (!(x1 >= x0) || !(y1 >= y0)) return null;
  const want = Math.max(0.01, p.pixel * w);
  let px = want;
  const grain = p.look === 'grain', fuzz = grain ? Math.round(clamp(p.soften, 0, 1) * 3) : 0;
  const st = clamp(p.stretch, 0.25, 4), kx = st < 1 ? 1 / st : 1, ky = st > 1 ? st : 1, pad = 3 + 2 * fuzz;
  while (((x1 - x0) / (px * kx) + 2 * pad + 1) * ((y1 - y0) / (px * ky) + 2 * pad + 1) > 40000) px *= 2;   // never more pixels than a letter can carry
  const cw = px * kx, ch = px * ky;
  const c0 = Math.floor(x0 / cw) - pad, r0 = Math.floor(y0 / ch) - pad;
  const W = Math.ceil(x1 / cw) + pad - c0, H = Math.ceil(y1 / ch) + pad - r0, ox = c0 * cw, oy = r0 * ch;
  const cv = compCanvas || (compCanvas = document.createElement('canvas'));
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
  for (const c of ink) {
    for (const s of c) {
      if (s[0] === 'M') path.moveTo(s[1], s[2]); else if (s[0] === 'L') path.lineTo(s[1], s[2]);
      else if (s[0] === 'Q') path.quadraticCurveTo(s[1], s[2], s[3], s[4]); else if (s[0] === 'C') path.bezierCurveTo(s[1], s[2], s[3], s[4], s[5], s[6]);
    }
    path.closePath();
  }
  g.setTransform(1 / cw, 0, 0, 1 / ch, -c0, -r0);
  g.fillStyle = '#000'; g.fill(path, 'nonzero');
  const d = g.getImageData(0, 0, W, H).data, C = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) C[i] = d[i * 4 + 3] / 255;
  // grain: a photocopy. Every pixel is a speck of toner that is there or not; the darker the picture at that spot the
  // likelier it is. `soften` fuzzes the edge first, so specks thin out into the paper; `blocks` puts pale clouds in the ink.
  if (grain) {
    if (fuzz) boxBlur(C, W, H, fuzz);
    const L = 9, lat = (a, b) => rand01(a * 12.9 + b * 78.2, 31), bias = 0.35 * clamp(p.bleed, -1, 1);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c;
      if (C[i] < 0.02) { C[i] = 0; continue; }
      const gc = c + c0, gr = r + r0, ix = Math.floor(gc / L), iy = Math.floor(gr / L);
      let tx = gc / L - ix, ty = gr / L - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const n = (lat(ix, iy) * (1 - tx) + lat(ix + 1, iy) * tx) * (1 - ty) + (lat(ix, iy + 1) * (1 - tx) + lat(ix + 1, iy + 1) * tx) * ty;
      const tone = C[i] * (1 - 0.6 * p.blocks * clamp((n - 0.45) / 0.35, 0, 1)) + bias;
      C[i] = tone + (rand01(gc * 7.31 + gr * 131.7, 11) - 0.5) * 1.1 > 0.5 ? 1 : 0;      // solid ink keeps a few pinholes; the edge is half and half
    }
  }
  // compression noise: only where there is an edge, in blocks of 4 pixels plus grit per pixel, fixed to the page
  else if (p.blocks > 0) {
    const B = C.slice();
    boxBlur(B, W, H, 1);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, e = 4 * B[i] * (1 - B[i]);
      if (e < 0.01) continue;
      const gc = c + c0, gr = r + r0;
      C[i] += p.blocks * e * ((rand01(gc * 7.31 + gr * 131.7, 11) - 0.5) * 1.1 + (rand01((gc >> 2) * 3.17 + (gr >> 2) * 57.9, 23) - 0.5) * 0.6);
    }
  }
  // enlarge and cut
  const k = grain ? 2 : clamp(Math.floor(Math.sqrt(5e5 / (W * H))), 2, 6), FW = W * k, FH = H * k, F = new Float32Array(FW * FH);
  const thr = grain ? 0.5 : 0.5 - 0.42 * clamp(p.bleed, -1, 1), sf = grain ? 0.6 : clamp(p.soften, 0, 1);   // grain: the specks are already cut
  for (let j = 0; j < FH; j++) {
    const v = (j + 0.5) / k - 0.5, r = clamp(Math.floor(v), 0, H - 2), ty = clamp(v - r, 0, 1), nr = Math.floor(j / k) * W;
    for (let i = 0; i < FW; i++) {
      const u = (i + 0.5) / k - 0.5, c = clamp(Math.floor(u), 0, W - 2), tx = clamp(u - c, 0, 1), q = r * W + c;
      const near = C[nr + Math.floor(i / k)];
      const bil = (C[q] * (1 - tx) + C[q + 1] * tx) * (1 - ty) + (C[q + W] * (1 - tx) + C[q + W + 1] * tx) * ty;
      F[j * FW + i] = Math.exp((near + (bil - near) * sf - thr) * 4);
    }
  }
  const fw = cw / k, fh = ch / k, tol = Math.min(fw, fh) * 0.2, out = [];
  for (const loop of isoLoops(F, FW, FH)) {
    const thin = thinLoop(loop.map(([gx, gy]) => [ox + gx * fw, oy + gy * fh]), tol);
    if (thin.length >= 3) out.push(thin.map((q, i) => [i ? 'L' : 'M', q[0], q[1]]));
  }
  return out.length || px === want ? out : null;         // pixels forced coarser than asked must not wipe the ink out
}

/* ---------------- outline: all the rim ink in a letter, joined, drawn as its edge only ---------------- */

let rimCanvas = null;
const rimCache = new Map();

// One stroke's ink painted on the page grid of cell size `step`: coverage 0..255 over its own box of cells.
// Kept by content, so a stroke that did not change is not painted again.
function rimRaster(ink, step) {
  let h = 0, n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of ink) for (const sg of c) for (let i = 1; i + 1 < sg.length; i += 2) {
    const x = sg[i], y = sg[i + 1];
    h = (h * 31 + Math.round(x * 4096) * 7 + Math.round(y * 4096)) | 0; n++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!n) return null;
  const key = h + ':' + n + ':' + step.toFixed(6);
  let R = rimCache.get(key);
  if (R) return R;
  holeDeal.at = h; holeDeal.n = 0;          // the shape itself says where its seeds start in the deck
  const i0 = Math.floor(x0 / step) - 1, j0 = Math.floor(y0 / step) - 1, w = Math.ceil(x1 / step) - i0 + 2, hh = Math.ceil(y1 / step) - j0 + 2;
  const cv = rimCanvas || (rimCanvas = document.createElement('canvas'));
  cv.width = w; cv.height = hh;
  const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
  for (const c of ink) {
    for (const sg of c) {
      if (sg[0] === 'M') path.moveTo(sg[1], sg[2]); else if (sg[0] === 'L') path.lineTo(sg[1], sg[2]);
      else if (sg[0] === 'Q') path.quadraticCurveTo(sg[1], sg[2], sg[3], sg[4]); else if (sg[0] === 'C') path.bezierCurveTo(sg[1], sg[2], sg[3], sg[4], sg[5], sg[6]);
    }
    path.closePath();
  }
  g.setTransform(1 / step, 0, 0, 1 / step, -i0, -j0);
  g.fillStyle = '#000'; g.fill(path, 'nonzero');
  const px = g.getImageData(0, 0, w, hh).data, d = new Uint8Array(w * hh);
  for (let i = 0; i < d.length; i++) d[i] = px[i * 4 + 3];
  R = { i0, j0, w, h: hh, d };
  rimCache.set(key, R);
  return R;
}

// Smooth value noise in -1..1 over the lattice cells x0..x1, y0..y1 (lattice units), fixed to the page so a stroke
// drawn later does not shake the rest of the letter. The lattice values are worked out once, not per sample.
function rimNoise(seed, x0, y0, x1, y1) {
  const i0 = Math.floor(x0) - 1, j0 = Math.floor(y0) - 1, nw = Math.ceil(x1) - i0 + 3, nh = Math.ceil(y1) - j0 + 3;
  const L = new Float32Array(nw * nh);
  for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) { const s = Math.sin((i + i0) * 127.1 + (j + j0) * 311.7 + seed * 74.7) * 43758.5453; L[j * nw + i] = (s - Math.floor(s)) * 2 - 1; }
  return (x, y) => {
    const fi = Math.floor(x), fj = Math.floor(y), u = x - fi, v = y - fj, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const i = clamp(fi - i0, 0, nw - 2), k = clamp(fj - j0, 0, nh - 2) * nw + i;
    return (L[k] * (1 - su) + L[k + 1] * su) * (1 - sv) + (L[k + nw] * (1 - su) + L[k + nw + 1] * su) * sv;
  };
}

// One seeded hole, as polygons in grid cells round (cx, cy): `r` its size, `th` its turn, R(k) its own random numbers,
// t the pen width in cells. The shapes are the ones a hand-cut piece is full of: triangles of every proportion,
// trapezoids, domes, blade-like lenses, soft kidney blobs, a triangle split in two, and a triangle with a bitten top.
// A hole too small for its shape is drawn as a slit instead.
const holeDeal = { at: 0, n: 0 };          // where the holes of the shape being cut deal from, and how many it has dealt
function holeShape(cx, cy, r, th, R, t, share) {
  const cs = Math.cos(th), sn = Math.sin(th);
  const P = pts => pts.map(([x, y]) => [cx + x * cs - y * sn, cy + x * sn + y * cs]);
  // most holes are the reference's own, picked at random, maybe mirrored, at this size and turn
  // Each seed is reshaped a little every time it is used - stretched, squeezed, sheared - so no two read alike,
  // then brought back inside its size. Some sites take a whole cluster from the reference (a pair, a fan of three).
  const SD = SEEDS();
  if ((SD.holes.length || SD.clusters.length) && R(30) < (share || 0)) {
    const fl = R(32) < 0.5 ? 1 : -1, sx = 0.8 + 0.45 * R(34), sy = 0.75 + 0.55 * R(35), sh = (R(36) - 0.5) * 0.45;
    const cl = SD.clusters.length && (R(33) < 0.3 || !SD.holes.length);
    const group = cl ? SD.clusters[dealSeed(SD.clusters, 'outline.clusters', holeDeal.n++, null, holeDeal.at)]
      : [SD.holes[dealSeed(SD.holes, 'outline.holes', holeDeal.n++, null, holeDeal.at)]];
    const warp = group.map(q => q.map(([x, y]) => [x * sx + y * sh, y * sy * fl]));
    let m = 0;
    for (const q of warp) for (const [x, y] of q) m = Math.max(m, Math.hypot(x, y));
    const k = r / Math.max(1, m);
    return warp.map(q => P(q.map(([x, y]) => [x * k, y * k])));
  }
  // a small hole is cut with a few straight strokes (triangle, four-sider or slit); curves need room
  const u = r < t * 5 ? R(0) * 0.47 : R(0);
  // most shapes come out slender: squeezed across their length, never past their size
  const sq = 1 / (1 + 0.9 * R(19));
  if (r < t * 3.8 && u < 0.25) {                          // a slit: a lens a pen or two across
    const h = Math.max(t * 1.1, r * 0.22), top = [], bot = [];
    for (let k = 0; k <= 8; k++) { const x = -r + 2 * r * k / 8, f = 1 - (x / r) * (x / r); top.push([x, -h * f]); bot.push([x, h * 0.55 * f]); }
    return [P(top.concat(bot.reverse()))];
  }
  if (u < 0.3) {                                          // triangle
    const a = [0, 2.0 + (R(1) - 0.5) * 1.3, 4.2 + (R(2) - 0.5) * 1.1];
    return [P(a.map((v, k) => [Math.cos(v) * r * (0.72 + 0.38 * R(3 + k)), Math.sin(v) * r * (0.72 + 0.38 * R(3 + k)) * sq]))];
  }
  if (u < 0.47) {                                         // trapezoid / irregular four-sider
    const a = [0.6, 2.5, 3.8, 5.6].map((v, k) => v + (R(1 + k) - 0.5) * 0.55);
    return [P(a.map((v, k) => [Math.cos(v) * r * (0.6 + 0.45 * R(6 + k)), Math.sin(v) * r * (0.55 + 0.4 * R(10 + k)) * Math.sqrt(sq)]))];
  }
  if (u < 0.59) {                                         // dome: a flat foot and a round back
    const pts = [], hgt = r * (1.0 + 0.5 * R(1)), sk = (R(2) - 0.5) * 0.5 * r;
    for (let k = 0; k <= 12; k++) { const a = Math.PI * k / 12; pts.push([-Math.cos(a) * r + sk * Math.sin(a), r * 0.45 - Math.sin(a) * hgt]); }
    return [P(pts)];
  }
  if (u < 0.71) {                                         // lens / blade: one side bowed, the other nearly straight
    const h1 = 0.28 + 0.2 * R(1), h2 = 0.04 + 0.14 * R(2), top = [], bot = [];
    for (let k = 0; k <= 10; k++) { const x = -r * 1.2 + 2.4 * r * k / 10, f = Math.max(0, 1 - (x / (1.2 * r)) ** 2); top.push([x, -r * h1 * f]); bot.push([x, r * h2 * Math.pow(f, 1.5)]); }
    return [P(top.concat(bot.reverse()))];
  }
  if (u < 0.8) {                                          // kidney: a soft, uneven blob
    const knots = [0, 1, 2, 3, 4].map(k => 0.62 + 0.42 * R(1 + k)), pts = [];
    for (let k = 0; k < 16; k++) {
      const s = k / 16 * 5, i = Math.floor(s), f = s - i, e = (1 - Math.cos(f * Math.PI)) / 2, rad = r * (knots[i % 5] * (1 - e) + knots[(i + 1) % 5] * e), a = k / 16 * Math.PI * 2;
      pts.push([Math.cos(a) * rad * 1.15, Math.sin(a) * rad * 0.8]);
    }
    return [P(pts)];
  }
  if (u < 0.91) {                                         // a triangle cut in two by a bar of ink
    const a = [0, 2.1 + (R(1) - 0.5) * 0.8, 4.2 + (R(2) - 0.5) * 0.8], v = a.map(x => [Math.cos(x) * r * 1.05, Math.sin(x) * r * 1.05]);
    const m = [(v[1][0] + v[2][0]) / 2, (v[1][1] + v[2][1]) / 2], dx = m[0] - v[0][0], dy = m[1] - v[0][1], l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l, ny = dx / l, c = v[0][0] * nx + v[0][1] * ny, hb = t * (1.2 + 0.8 * R(3));
    const clip = (Q, ax, ay, k) => {
      const o = [];
      for (let i = 0; i < Q.length; i++) {
        const p = Q[i], q = Q[(i + 1) % Q.length], dp = p[0] * ax + p[1] * ay - k, dq = q[0] * ax + q[1] * ay - k;
        if (dp >= 0) o.push(p);
        if ((dp >= 0) !== (dq >= 0)) { const s = dp / (dp - dq); o.push([p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s]); }
      }
      return o;
    };
    return [clip(v, nx, ny, c + hb), clip(v, -nx, -ny, -c + hb)].filter(Q => Q.length >= 3).map(P);
  }
  // a triangle with a bitten, zig-zag top
  return [P([[-r, r * 0.55], [r, r * 0.55], [r * 0.8, -r * 0.5], [r * 0.25, -r * (0.05 + 0.2 * R(1))], [-r * 0.15, -r * (0.6 + 0.3 * R(2))], [-r * 0.55, -r * 0.15]])];
}

// rims: what Outline nodes handed on ({ ink, lw, wob, grain, side }). The ink of all of them is filled as one shape,
// its signed distance to its own edge is measured, and the band within one pen width of the edge is traced as the new
// ink. Gaps strokes leave between them are holes in the shape, so they come out as small outlined windows.
// budget: how many grid cells the letter may use (a quick coarse pass while drawing, a fine one after).
const rimDone = [];
function rimContours(rims, out, budget) {
  if (!rims || !rims.length) return;
  // (the brush graph copies a stroke's outlines into a new list every time: the outlines themselves are the same objects)
  const sameList = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((c, i) => c === b[i]));
  const same = e => e.budget === budget && e.rims.length === rims.length && e.rims.every((r, i) => { const q = rims[i]; return sameList(r.ink, q.ink) && sameList(r.cover, q.cover) && r.over === q.over && r.lw === q.lw && r.w === q.w && r.meet === q.meet && !!(r.tuck && r.tuck[0]) === !!(q.tuck && q.tuck[0]) && !!(r.tuck && r.tuck[1]) === !!(q.tuck && q.tuck[1]); });
  const was = rimDone.find(same);
  if (was) { for (const c of was.out) out.push(c); return; }
  const from = out.length;
  rimContours0(rims, out, budget);
  if (rims.every(r => r.ink && r.ink.length && r.ink.some(c => c.fin))) {           // (only Ribbed's: other ink is made anew each time)
    rimDone.unshift({ budget, rims: rims.map(r => ({ ink: r.ink, cover: r.cover, over: r.over, lw: r.lw, w: r.w, meet: r.meet, tuck: r.tuck ? r.tuck.slice() : null })), out: out.slice(from) });
    if (rimDone.length > 12) rimDone.pop();
  }
}
function rimContours0(rims, out, budget) {
  if (!rims || !rims.length) return;
  if (typeof document === 'undefined') { for (const r of rims) out.push(...r.ink); return; }
  // Bands (rims marked `over`) do not join the rest: each is outlined on its own and laid over everything drawn
  // before it, later ones over earlier ones (see the end of this function).
  const allRims = rims, overs = rims.filter(r => r.over);
  rims = rims.filter(r => !r.over);
  if (!rims.length && overs.length && overs.every(r => r.pen && r.ink.some(c => c.fin))) {
    const boxOf = cs => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const c of cs || []) for (const sg of c) for (let i = 1; i + 1 < sg.length; i += 2) { if (sg[i] < b[0]) b[0] = sg[i]; if (sg[i] > b[2]) b[2] = sg[i]; if (sg[i + 1] < b[1]) b[1] = sg[i + 1]; if (sg[i + 1] > b[3]) b[3] = sg[i + 1]; } return b; };
    const bs = overs.map(r => boxOf(r.cover));
    let meet = false;
    for (let i = 0; i < bs.length && !meet; i++) for (let j = i + 1; j < bs.length && !meet; j++) meet = bs[i][0] < bs[j][2] && bs[j][0] < bs[i][2] && bs[i][1] < bs[j][3] && bs[j][1] < bs[i][3];
    // (while a stroke is being drawn - the coarse budget - crossing strokes are shown lying over each other; the weave,
    // which works on the whole letter, is done once the pen lifts)
    if (!meet || (budget || 2.5e6) < 3e5) { for (const r of overs) for (const c of r.ink) out.push(c); return; }
    // (Ribbed's line is about a reference pixel wide: the weave needs fewer cells for it than the finest pass)
    budget = Math.min(budget || 2.5e6, 1.6e6);
  }
  const R0 = rims[0] || allRims[0];
  const lws = (rims.length ? rims : allRims).map(r => r.lw).sort((a, b) => a - b), lw = lws[lws.length >> 1];
  const wob = R0.wob, grain = R0.grain, inward = R0.side !== 'centre', win = R0.win || 0, close = R0.close || 0;
  // sketch (0..1, only Bramble sets it): an ink line. It swells and thins along its way as the nib is pressed and
  // eased, lies heavier on the lower-right side of every shape (as a nib does drawn one way), carries a fine grain,
  // and only where it is at its very thinnest does it skip.
  const sketch = R0.sketch || 0;
  const solid = R0.look === 'solid', seedShare = R0.seeds || 0, melt = R0.melt || 0, lumps = R0.lumps || 0, holes = R0.holes || 0, holeSize = R0.holeSize || 0.7, thrd = R0.thread || 0;
  const ws = allRims.map(r => r.w || 0).filter(v => v > 0).sort((a, b) => a - b), mw = ws.length ? ws[ws.length >> 1] : 0.5;
  const isThread = r => thrd > 0 && (r.w || mw) < thrd * mw;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of allRims) for (const c of r.ink) for (const sg of c) for (let i = 1; i + 1 < sg.length; i += 2) {
    x0 = Math.min(x0, sg[i]); x1 = Math.max(x1, sg[i]); y0 = Math.min(y0, sg[i + 1]); y1 = Math.max(y1, sg[i + 1]);
  }
  if (!(x1 >= x0) || !(y1 >= y0)) return;
  const pad = lw * 4 + 0.02, bw = x1 - x0 + 2 * pad, bh = y1 - y0 + 2 * pad;
  let step = lw / 5;                                         // five cells across the pen line when there is room for it
  while (bw * bh / (step * step) > (budget || 2.5e6)) step *= 1.15;
  // A coarse pass (while drawing) would lose a thin pen line between cells: it is shown a little heavier instead.
  // (the finished pass is fine enough to draw a line a cell and a half wide)
  const t = Math.max(lw / step, (budget || 2.5e6) < 3e5 ? 2.5 : 1.5);
  // The grid is fixed to the page (cells on whole multiples of `step`), so a stroke painted once can be reused.
  const ci = Math.floor((x0 - pad) / step), cj = Math.floor((y0 - pad) / step), ox = ci * step, oy = cj * step;
  const W = Math.max(4, Math.ceil((x1 + pad) / step) - ci + 1), H = Math.max(4, Math.ceil((y1 + pad) / step) - cj + 1), N = W * H;
  // Each stroke is painted on its own and the coverage added up: `cnt` holds how many strokes cover each cell, which
  // gives both the joined ink and, for the windows, where strokes lie on top of each other. While a stroke is being
  // drawn only that one changes, so the others come from the cache.
  const cnt = new Float32Array(N), cntB = new Float32Array(N), A = new Float32Array(N);
  if (rimCache.size > 400) rimCache.clear();
  for (const r of rims) {
    const R = rimRaster(r.ink, step), body = !isThread(r);
    if (!R) continue;
    for (let y = 0; y < R.h; y++) {
      const gy = R.j0 + y - cj;
      if (gy < 0 || gy >= H) continue;
      const d = R.d, ro = y * R.w, go = gy * W + R.i0 - ci;      // (only the columns that land on the grid are visited)
      for (let x = Math.max(0, ci - R.i0), xb = Math.min(R.w, W + ci - R.i0); x < xb; x++) {
        const v = d[ro + x];
        if (!v) continue;
        cnt[go + x] += v / 255; if (body) cntB[go + x] += v / 255;
      }
    }
  }
  for (let i = 0; i < N; i++) A[i] = Math.min(1, cnt[i]);
  // Melt: the body strokes (not the threads) flow together. Their ink is blurred over `melt` stroke widths and ink is
  // added wherever the blur is past half, which fills the gaps between bars lying close together and rounds the
  // inward corners into soft fillets, without eating any point. `lumps` moves that level up and down along the edge,
  // so the top of a mass bulges here and there. Bd is the body as melted: holes are only seeded inside it.
  const Bd = new Float32Array(N);
  for (let i = 0; i < N; i++) Bd[i] = Math.min(1, cntB[i]);
  if (melt > 0) {
    const M = Bd.slice(), sm = melt * mw * 0.3 / step, mr = Math.max(1, Math.round((Math.sqrt(4 * sm * sm + 1) - 1) / 2));
    for (let k = 0; k < 3; k++) boxBlur(M, W, H, mr);
    const gq = mw * 0.9, nz = lumps ? rimNoise(5, ox / gq - 1, oy / gq - 1, (ox + W * step) / gq + 1, (oy + H * step) / gq + 1) : null;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, m = M[i];
      if (m < 0.3) continue;
      const lv = 0.5 - (nz ? lumps * 0.14 * nz((ox + (c + 0.5) * step) / gq, (oy + (r + 0.5) * step) / gq) : 0);
      const add = clamp((m - lv + 0.03) / 0.06, 0, 1);
      if (add > Bd[i]) Bd[i] = add;
      if (add > A[i]) A[i] = add;
    }
  }
  const lin = (x, x0, x1) => clamp((x - x0) / (x1 - x0), 0, 1);
  // Close: a slit or notch narrower than `close` pen widths is filled. Blurred ink stays above half only inside the
  // shape and in its narrow inward corners, so adding ink where it does leaves straight edges and points alone.
  if (close > 0) {
    const C = A.slice(), cr = Math.max(1, Math.round(close * t / 2.2));
    for (let k = 0; k < 3; k++) boxBlur(C, W, H, cr);
    for (let i = 0; i < N; i++) A[i] = Math.max(A[i], lin(C[i], 0.5, 0.62));
  }
  // Pockets: a hole in the ink smaller than a few pen widths across is no window, only dust; the bar closes over it
  // (neither a ring nor a blot is left).
  {
    // (the same flood, cell for cell in the same order; the stack is a flat array, the four neighbours are tried without
    //  making a list of them, and a region already too big to be a pocket - the paper round the letter - is not listed)
    const lab = new Uint8Array(N), stack = new Int32Array(N), lim = Math.pow(t * (R0.dust ?? 8), 2);
    var dashes = [];
    for (let i0 = 0; rims.length && i0 < N; i0++) {
      if (lab[i0] || A[i0] >= 0.5) continue;
      const cells = [];
      let edge = false, sp = 0, got = 0;
      lab[i0] = 1; stack[sp++] = i0;
      while (sp) {
        const i = stack[--sp], x = i % W;
        if (++got <= lim) cells.push(i);
        if (x === 0 || x === W - 1 || i < W || i >= N - W) edge = true;
        if (x > 0 && !lab[i - 1] && A[i - 1] < 0.5) { lab[i - 1] = 1; stack[sp++] = i - 1; }
        if (x < W - 1 && !lab[i + 1] && A[i + 1] < 0.5) { lab[i + 1] = 1; stack[sp++] = i + 1; }
        if (i >= W && !lab[i - W] && A[i - W] < 0.5) { lab[i - W] = 1; stack[sp++] = i - W; }
        if (i + W < N && !lab[i + W] && A[i + W] < 0.5) { lab[i + W] = 1; stack[sp++] = i + W; }
        if (got > lim) { edge = true; }
      }
      if (!edge && got <= lim) {
        for (const i of cells) A[i] = 1;
        // the speck a closed-over pocket leaves: a short dark dash along its length (not every pocket leaves one)
        if (cells.length >= t * t * 3 && rand01(i0 * 0.37, 59) < 0.6) {
          let sx = 0, sy = 0;
          for (const i of cells) { sx += i % W; sy += (i - i % W) / W; }
          const m = cells.length, cx = sx / m + 0.5, cy = sy / m + 0.5;
          let xx = 0, yy = 0, xy = 0;
          for (const i of cells) { const dx = i % W + 0.5 - cx, dy = (i - i % W) / W + 0.5 - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
          const ang = 0.5 * Math.atan2(2 * xy / m, (xx - yy) / m), l1 = (xx + yy) / 2 / m + Math.sqrt(Math.pow((xx - yy) / 2 / m, 2) + Math.pow(xy / m, 2));
          dashes.push({ cx, cy, ex: Math.cos(ang), ey: Math.sin(ang), len: Math.max(t * 1.5, 2.4 * Math.sqrt(l1)), wd: t * 1.15 });
        }
      }
    }
  }
  // Windows: where two or more strokes lie on top of each other the overlap is opened as a window. The overlap is
  // traced, straightened into a polygon, set in from every side (so its corners stay sharp, as a knife cut leaves
  // them) and split corner to corner into triangles by bars of ink. The cut's edge is then outlined like any other.
  let Wc = null;
  if (win > 0 && rims.length > 1) {
    const OF = new Float32Array(N);
    for (let i = 0; i < N; i++) OF[i] = Math.exp(clamp((cntB[i] - 1.5) * 6, -30, 30));      // threads crossing the body make no window
    const baseInset = t * (1.2 + 3.5 * (1 - win)), half = t * 2.6, pieces = [];
    // keep the part of convex polygon P on the side n.x >= c
    const clip = (P, nx, ny, c) => {
      const out = [];
      for (let k = 0; k < P.length; k++) {
        const p = P[k], q = P[(k + 1) % P.length], dp = p[0] * nx + p[1] * ny - c, dq = q[0] * nx + q[1] * ny - c;
        if (dp >= 0) out.push(p);
        if ((dp >= 0) !== (dq >= 0)) { const u = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]); }
      }
      return out;
    };
    const area = P => Math.abs(polyArea(P));
    // cut convex P along the line through a and b, leaving a bar `half` wide each side of it
    const split = (P, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, c = a[0] * nx + a[1] * ny;
      return [clip(P, nx, ny, c + half), clip(P, -nx, -ny, -c + half)];
    };
    let n = 0;
    for (const loop of isoLoops(OF, W, H)) {
      if (loop.length < 6) continue;
      const hull = wingHull(thinLoop(loop, 0.6));
      const ha = area(hull), la = area(loop);
      if (hull.length < 3 || la < baseInset * baseInset * 4 || la / ha < 0.8) continue;      // too small, or bent: no window
      // inset: every side moved in, a little more or less from window to window
      // every window is cut by hand: its own size, and each side set in by its own amount, so it sits off-centre
      const key = ++n * 3.7 + Math.round(hull[0][0]) * 0.13 + Math.round(hull[0][1]) * 0.71, rnd = k => rand01(key, k);
      // in from the edge by some pen widths, or for a big overlap by a share of its size, so a window stays a window
      const inset = Math.max(baseInset, 0.17 * Math.sqrt(la)) * (0.75 + 0.6 * rnd(11));
      const ccw = polyArea(hull) > 0 ? 1 : -1;
      let P = hull;
      for (let k = 0; k < hull.length && P.length >= 3; k++) {
        const p = hull[k], q = hull[(k + 1) % hull.length], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
        if (l < 1e-6) continue;
        const nx = -dy / l * ccw, ny = dx / l * ccw;            // inward normal
        P = clip(P, nx, ny, p[0] * nx + p[1] * ny + inset * (0.75 + 0.5 * rnd(30 + k)));
      }
      if (P.length < 3 || area(P) < t * t * 4) continue;
      // the long diagonal: the two corners farthest apart
      let a = P[0], b = P[0], best = -1;
      for (const u of P) for (const v of P) { const d = (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2; if (d > best) { best = d; a = u; b = v; } }
      const len = Math.sqrt(best), wide = 2 * area(P) / len;   // how wide the window is across that diagonal
      let parts = [P];
      // A window wide enough is split corner to corner, the bar a little off the diagonal and tilted, so the two
      // triangles differ. Some crossings keep one triangle only, some the whole window: no two read alike.
      const pick = rnd(41);
      if (wide > half * 3.2 && R0.split !== 'whole' && (pick > 0.2 || wide > half * 6)) {
        const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len, sh = (rnd(43) - 0.5) * wide * 0.18, tl = (rnd(47) - 0.5) * wide * 0.22;
        const a2 = [a[0] - uy * (sh - tl), a[1] + ux * (sh - tl)], b2 = [b[0] - uy * (sh + tl), b[1] + ux * (sh + tl)];
        parts = split(P, a2, b2);
        if (pick > 0.72 && wide < half * 9) parts = [parts[rnd(53) < 0.5 ? 0 : 1]];
      }
      // thin pieces stay: a slit a pen or two wide is drawn as a dark sliver, as in a hand-cut piece
      // a piece must be at least a slit wide (twice its area over its outline is its width, near enough)
      const per = Q => Q.reduce((s, p, k) => s + Math.hypot(Q[(k + 1) % Q.length][0] - p[0], Q[(k + 1) % Q.length][1] - p[1]), 0);
      for (const Q of parts) if (Q.length >= 3 && area(Q) > t * t * 6 && 2 * area(Q) / per(Q) > t * 1.4) pieces.push(Q);
    }
    if (pieces.length) {
      const cv = rimCanvas || (rimCanvas = document.createElement('canvas'));
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
      // isoLoops places sample (c, r) at (c + 0.5, r + 0.5); so does a canvas pixel
      for (const Q of pieces) { path.moveTo(Q[0][0], Q[0][1]); for (let k = 1; k < Q.length; k++) path.lineTo(Q[k][0], Q[k][1]); path.closePath(); }
      g.fillStyle = '#000'; g.fill(path, 'nonzero');
      const px = g.getImageData(0, 0, W, H).data;
      Wc = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = px[i * 4 + 3] / 255; if (v) { Wc[i] = v; A[i] *= 1 - v; } }
    }
  }
  // Holes: seeded through the body on a grid fixed to the page (so they stay put while the letter grows). Each site
  // draws a size - many small, a few big - and keeps shrinking it until the hole has a pen and a half of ink all round
  // it and room from its neighbours; a site with no room is left solid. Most holes lie along the nearest edge of the
  // mass, some at any angle, and some bring one or two small companions, so they gather in groups as in a hand-cut piece.
  if (holes > 0) {
    const at = (F, x, y) => { const c = Math.floor(x), r = Math.floor(y); return c < 0 || r < 0 || c >= W || r >= H ? 0 : F[r * W + c]; };
    const rmin = Math.max(t * 2.8, 0.2 * mw / step), rmax = Math.max(rmin * 2, holeSize * mw * 0.95 / step), gap = t * 2.1;
    const spU = rmax * step * (3.4 - 1.8 * holes), placed = [], shapes = [];
    // apart: the ink kept between this hole and the holes already placed (a cluster keeps only a thin bar)
    const fits = (cx, cy, r, apart = gap) => {
      if (at(A, cx, cy) < 0.98 || at(Bd, cx, cy) < 0.98) return false;
      for (const h of placed) if (Math.hypot(h.x - cx, h.y - cy) < h.r + r + apart) return false;
      for (const R of [r * 1.1 + gap * 0.6, r * 1.1 + gap]) for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
        if (at(A, x, y) < 0.98 || at(Bd, x, y) < 0.98) return false;
      }
      return true;
    };
    const nearest = (cx, cy, r) => {                    // which way, and how far, the nearest edge of the mass is
      let best = Infinity, ang = 0;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8, st = Math.max(1, r * 0.3);
        let d = 0;
        while (d < r * 8 + 30 && at(A, cx + Math.cos(a) * d, cy + Math.sin(a) * d) > 0.5) d += st;
        if (d < best) { best = d; ang = a; }
      }
      return { ang, d: best };
    };
    const along = (cx, cy, r) => nearest(cx, cy, r).ang + Math.PI / 2;
    const nicks = [], specks = [], bumps = [], inks = [];
    const i0 = Math.floor(ox / spU) - 1, j0 = Math.floor(oy / spU) - 1, i1 = Math.ceil((ox + W * step) / spU) + 1, j1 = Math.ceil((oy + H * step) / spU) + 1;
    for (let gj = j0; gj <= j1; gj++) for (let gi = i0; gi <= i1; gi++) {
      const rr = k => rand01(gi * 12.9898 + gj * 78.233 + 0.5, k);
      if (rr(1) > 0.2 + 0.55 * holes) continue;
      const cx = ((gi + 0.15 + 0.7 * rr(2)) * spU - ox) / step, cy = ((gj + 0.15 + 0.7 * rr(3)) * spU - oy) / step;
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
      let r = rmin * Math.pow(rmax / rmin, Math.pow(rr(4), 1.25));
      while (r >= rmin && !fits(cx, cy, r)) r *= 0.78;
      if (r < rmin) {
        // no room for a hole. Near the edge of the mass, a crack may run in from the outside instead;
        // elsewhere a speck may be left: a dash too small to open, which reads as a dark fleck
        const e = rr(60) < 0.3 + 0.3 * holes ? nearest(cx, cy, rmin) : null;
        if (e && e.d < rmax * 1.4 && e.d > t * 2 && at(Bd, cx, cy) > 0.98) {
          if (SEEDS().bumps.length && rr(67) < 0.45 * lumps) bumps.push({ x: cx, y: cy, e, k: rr });
          else nicks.push({ x: cx, y: cy, e, k: rr });
        }
        else if (rr(61) < 0.25 && fits(cx, cy, t * 2.4)) specks.push({ cx, cy, ang: rr(62) * Math.PI, len: t * (2.5 + 3 * rr(63)) });
        continue;
      }
      placed.push({ x: cx, y: cy, r });
      const th = rr(5) < 0.65 ? along(cx, cy, r) + (rr(6) - 0.5) * 0.7 : rr(6) * Math.PI * 2;
      shapes.push(...holeShape(cx, cy, r, th, k => rr(10 + k), t, seedShare));
      // companions: a fan of shapes turning round the first one, or a short row along it, each kept from the
      // last by a thin bar of ink only (a little over a pen), as the clusters in a hand-cut piece are
      if (rr(7) < 0.6) {
        const n2 = 1 + Math.floor(rr(8) * 3), fan = rr(9) < 0.55, side = rr(18) < 0.5 ? 1 : -1, bar = t * (1.3 + 0.6 * rr(17));
        let px = cx, py = cy, pr = r, a = th + (rr(20) < 0.5 ? 0 : Math.PI);
        for (let j = 0; j < n2; j++) {
          a += fan ? side * (0.8 + 0.6 * rr(22 + j)) : (rr(22 + j) - 0.5) * 0.5;
          const r2 = Math.max(rmin, pr * (0.5 + 0.45 * rr(24 + j)));
          const x2 = px + Math.cos(a) * (pr * 0.85 + r2 * 0.85 + bar), y2 = py + Math.sin(a) * (pr * 0.85 + r2 * 0.85 + bar);
          if (!fits(x2, y2, r2 * 0.85, bar - (pr + r2) * 0.15)) break;
          placed.push({ x: x2, y: y2, r: r2 * 0.85 });
          // a fan's pieces point back at the pivot, a row's lie along it
          shapes.push(...holeShape(x2, y2, r2, fan ? a + Math.PI / 2 : th + (rr(26 + j) - 0.5) * 0.6, k => rr(40 + j * 13 + k), t, seedShare));
          if (!fan) { px = x2; py = y2; pr = r2; }
        }
      }
    }
    // Edge features chopped from the reference, laid on the nearest edge: `out` points off the body, the seed's
    // x runs along the edge (mouth or base from -1 to 1), its y into the body (a notch) or off it (a bump).
    const onEdge = (x, y, e, q, size, inward, sink, k) => {
      const out = [Math.cos(e.ang), Math.sin(e.ang)], ax = [-out[1], out[0]], fl = k(70) < 0.5 ? 1 : -1;
      const ex = x + out[0] * e.d, ey = y + out[1] * e.d, sx = 0.85 + 0.35 * k(71), sy = 0.8 + 0.5 * k(72);
      return q.map(([u, v]) => {
        const along = u * size * sx * fl, off = (inward ? -v * sy : v * sy) * size + sink;
        return [ex + ax[0] * along + out[0] * off, ey + ax[1] * along + out[1] * off];
      });
    };
    const notchLib = SEEDS().notches, bumpLib = SEEDS().bumps;
    let bumpN = 0, notchN = 0;
    for (const { x, y, e, k } of bumps) {
      const q = bumpLib[dealSeed(bumpLib, 'outline.bumps', bumpN++, null, holeDeal.at)], size = rmin * (1.2 + 1.8 * k(74));
      inks.push(onEdge(x, y, e, q, size, false, -size * 0.25, k));       // its base sunk a little into the body
    }
    for (const { x, y, e, k } of nicks) {
      if (notchLib.length && k(68) < 0.8) {
        const q = notchLib[dealSeed(notchLib, 'outline.notches', notchN++, null, holeDeal.at)], size = rmin * (0.7 + 1.3 * k(75));
        shapes.push(onEdge(x, y, e, q, size, true, t * 2.5, k));        // its mouth opened a little past the edge
        continue;
      }
      // a thin wedge from just outside the edge, pointing in past this site
      const out = [Math.cos(e.ang), Math.sin(e.ang)], nx = -out[1], ny = out[0], tilt = (k(64) - 0.5) * 0.8;
      const ex = x + out[0] * (e.d + t * 3), ey = y + out[1] * (e.d + t * 3), L = e.d + t * 3 + rmin * (1 + 1.5 * k(65)), bw = t * (2.2 + 1.6 * k(66));
      const dx = -(out[0] * Math.cos(tilt) - out[1] * Math.sin(tilt)), dy = -(out[0] * Math.sin(tilt) + out[1] * Math.cos(tilt));
      shapes.push([[ex + nx * bw / 2, ey + ny * bw / 2], [ex - nx * bw / 2, ey - ny * bw / 2], [ex + dx * L, ey + dy * L]]);
    }
    for (const sp of specks) dashes.push({ cx: sp.cx, cy: sp.cy, ex: Math.cos(sp.ang), ey: Math.sin(sp.ang), len: sp.len, wd: t * 1.1 });
    if (inks.length) {                                   // bumps are ink: added to the piece before the holes are cut
      const cv = rimCanvas || (rimCanvas = document.createElement('canvas'));
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
      for (const Q of inks) { path.moveTo(Q[0][0], Q[0][1]); for (let k = 1; k < Q.length; k++) path.lineTo(Q[k][0], Q[k][1]); path.closePath(); }
      g.fillStyle = '#000'; g.fill(path, 'nonzero');
      const px = g.getImageData(0, 0, W, H).data;
      for (let i = 0; i < N; i++) { const v = px[i * 4 + 3] / 255; if (v > A[i]) A[i] = v; }
    }
    if (shapes.length) {
      const cv = rimCanvas || (rimCanvas = document.createElement('canvas'));
      cv.width = W; cv.height = H;
      const g = cv.getContext('2d', { willReadFrequently: true }), path = new Path2D();
      for (const Q of shapes) { if (Q.length < 3) continue; path.moveTo(Q[0][0], Q[0][1]); for (let k = 1; k < Q.length; k++) path.lineTo(Q[k][0], Q[k][1]); path.closePath(); }
      g.fillStyle = '#000'; g.fill(path, 'nonzero');
      const px = g.getImageData(0, 0, W, H).data;
      if (!Wc) Wc = new Float32Array(N);
      for (let i = 0; i < N; i++) { const v = px[i * 4 + 3] / 255; if (v) { Wc[i] = Math.max(Wc[i], v); A[i] *= 1 - v; } }
    }
  }
  // Distance from the edge, read off a blurred copy of the ink: across a straight edge a Gaussian blur of width
  // sigma rises as Phi(d / sigma), so the pen's inner edge (d = t cells in) is where the blur reaches Phi(t / sigma).
  // In a narrow point the blur never gets that high, so the point fills solid, as it does when a pen outlines one.
  const B = A.slice(), sigma = inward ? t * 0.8 : t * 0.6, br = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  if (rims.length) for (let k = 0; k < 3; k++) boxBlur(B, W, H, br);
  // Deep inside (Bramble's ink line only): more than about three pen widths in from every edge. The line's swelling
  // is kept out of there - in a wide stem it used to ink the open middle in blotches (user: "fix the blotches"). A
  // stem a few pens across never reaches this depth, so its line is as it was.
  // (read off B itself, which is fully saturated more than about two and a half pens in: no second blur, so no cost)
  const deepOn = !!sketch && allRims.some(r => (r.w || 0) > 4.5 * lw);      // (only when some stroke is wide enough to have a deep inside)
  const phi = x => { const s = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2),
    p = d * s * (0.3193815 + s * (-0.3565638 + s * (1.781478 + s * (-1.821256 + s * 1.330274)))); return x > 0 ? 1 - p : p; };
  const dens = x => 0.3989423 * Math.exp(-x * x / 2);
  // inside: the blur at depth d; the line runs from `outer` (the edge, or half a pen out) to `inner`
  const dIn = inward ? t : t / 2, thrIn = phi(dIn / sigma), slopeIn = dens(dIn / sigma) / sigma;
  const thrOut = inward ? 0.5 : phi(-t / 2 / sigma), slopeOut = inward ? 0 : dens(t / 2 / sigma) / sigma;
  let Wq = null;
  if (Wc && wob) { Wq = Wc.slice(); const qr = Math.max(1, Math.round(t * 0.8)); for (let k = 0; k < 2; k++) boxBlur(Wq, W, H, qr); }
  const F = new Float32Array(N), gs = grain / step, gx0 = ox / step / gs, gy0 = oy / step / gs, gx1 = gx0 + W / gs, gy1 = gy0 + H / gs;
  const n1 = wob ? rimNoise(1, gx0, gy0, gx1, gy1) : null, n2 = wob ? rimNoise(2, gx0 * 2.3, gy0 * 2.3, gx1 * 2.3, gy1 * 2.3) : null;
  const n3 = sketch ? rimNoise(3, gx0 * 7, gy0 * 7, gx1 * 7, gy1 * 7) : null, n4 = sketch ? rimNoise(4, gx0 * 1.6, gy0 * 1.6, gx1 * 1.6, gy1 * 1.6) : null;
  const LIFT = 4, n5 = sketch ? rimNoise(5, gx0 * LIFT, gy0 * LIFT, gx1 * LIFT, gy1 * LIFT) : null;      // where the pen leaves the page (see below)
  if (!rims.length) F.fill(1e-9);
  else if (solid) {
    // Solid: the piece itself is the ink - its edge where the coverage is half, wandering a little with the pen
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c;
      let shift = 0;
      if (wob && A[i] > 0.01 && A[i] < 0.99) {
        shift = wob * 0.25 * t * n1(gx0 + c / gs, gy0 + r / gs);
        if (Wq && Wq[i] > 0.01) shift *= 1 - Math.min(1, Wq[i] * 4);
      }
      F[i] = Math.exp(clamp((A[i] - 0.5) * 2 - clamp(shift, -0.35, 0.35), -30, 30));
    }
  } else for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const i = r * W + c, b = B[i];
    if (b < 0.005 || (b > thrIn + 6 * slopeIn && A[i] > 0.99) || (deepOn && b > 0.99999 && A[i] > 0.99)) { F[i] = 1e-9; continue; }      // (deep inside a wide shape: always paper, so not worked out)
    let shift = 0, press = 0;
    if (wob) {
      const gx = gx0 + c / gs, gy = gy0 + r / gs;
      shift = wob * 0.25 * t * n1(gx, gy);                                 // the pen strays off the edge a little
      press = wob * 0.35 * t * n2(gx * 2.3, gy * 2.3);                      // and presses harder in places
      if (Wq && Wq[i] > 0.01) { const q = 1 - Math.min(1, Wq[i] * 4); shift *= q; press *= q; }   // a window is a clean cut
    }
    // outer edge, in cells: the drawn edge itself (from coverage, a cell wide) or, for 'centre', half a pen outside it
    const o = inward ? (A[i] - 0.5) * 2 - clamp(shift, -0.35, 0.35) : (b - thrOut) / slopeOut - shift;
    let inn = (thrIn - b) / slopeIn + press + shift;
    if (n3) {
      const gx = gx0 + c / gs, gy = gy0 + r / gs;
      let side = 0;                                // which way this bit of edge faces: 1 = down and to the right
      if (c > 0 && c < W - 1 && r > 0 && r < H - 1) { const dx = B[i + 1] - B[i - 1], dy = B[i + W] - B[i - W], dl = Math.hypot(dx, dy); if (dl > 1e-6) side = -(dx * 0.6 + dy * 0.8) / dl; }
      const open = deepOn ? 1 - clamp((b - 0.999) / 0.00099, 0, 1) : 1;      // 0 deep inside a wide shape (see deepOn)
      inn += open * sketch * t * (0.8 * n4(gx * 1.6, gy * 1.6) + 0.5 * side - 0.3 * Math.max(0, n3(gx * 7, gy * 7)) + 0.4);      // (the light side is still a hairline, not a gap)
      // Dashes: the reference's line is not whole. Every so often the pen leaves the page for two or three pen widths
      // and comes down again, so a long edge is a run of dashes. Less often where the line is heavy (the side that
      // faces down and right), so the weight of a shape still reads.
      const lift = n5(gx * LIFT, gy * LIFT) - (0.56 + 0.12 * side);
      if (lift > 0) inn -= sketch / 0.6 * t * 5 * Math.min(1, lift / 0.1);
    }
    F[i] = Math.exp(clamp(Math.min(o, inn), -30, 30));
  }
  for (const d of dashes) {
    const R = d.len / 2 + 2;
    for (let r = Math.max(0, Math.floor(d.cy - R)); r <= Math.min(H - 1, Math.ceil(d.cy + R)); r++)
      for (let c = Math.max(0, Math.floor(d.cx - R)); c <= Math.min(W - 1, Math.ceil(d.cx + R)); c++) {
        const dx = c + 0.5 - d.cx, dy = r + 0.5 - d.cy, u = dx * d.ex + dy * d.ey, v = -dx * d.ey + dy * d.ex, q = 2 * u / d.len;
        const G = d.wd / 2 * (1 - q * q) - Math.abs(v), i = r * W + c;       // a lens: widest in the middle, pointed ends
        // outlined, a speck is a fleck of ink; solid, it is a fleck of paper
        if (G > -3) F[i] = solid ? Math.min(F[i], Math.exp(clamp(-G, -30, 30))) : Math.max(F[i], Math.exp(clamp(G, -30, 30)));
      }
  }
  // Bands are woven. Every place two bands lie on each other is a crossing with its own answer to "which is on
  // top", decided as a designer would: an end growing out of another stroke is tucked under it; along each band
  // the crossings then alternate - over, under, over - starting with the later-drawn band on top. At a crossing
  // the lower band's INK is cut back to a clear gap from the upper band (the gap follows the upper band's edge) and
  // only then outlined, so its outline closes along the gap instead of its lines stopping dead.
  if (overs.length) {
    const BD = overs.map(r => ({ r, Rm: rimRaster(r.ink, step), Rc: r.cover && r.cover.length ? rimRaster(r.cover, step) : null, tuck: r.tuck || [false, false] })).filter(b => b.Rm);
    // crossings: the connected patches where two bands' bodies overlap
    const X = [];
    for (let i = 0; i < BD.length; i++) for (let j = i + 1; j < BD.length; j++) {
      const a = BD[i].Rc, b = BD[j].Rc;
      if (!a || !b) continue;
      const bx0 = Math.max(a.i0, b.i0), by0 = Math.max(a.j0, b.j0), w = Math.min(a.i0 + a.w, b.i0 + b.w) - bx0, h = Math.min(a.j0 + a.h, b.j0 + b.h) - by0;
      if (w <= 0 || h <= 0) continue;
      const lab = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
        if (a.d[(by0 + y - a.j0) * a.w + bx0 + x - a.i0] > 127 && b.d[(by0 + y - b.j0) * b.w + bx0 + x - b.i0] > 127) lab[y * w + x] = 1;
      const minor = Math.pow(0.2 * Math.min(BD[i].r.w || mw, BD[j].r.w || mw) / step, 2), stack = [], near = 1.6 * Math.max(BD[i].r.w || mw, BD[j].r.w || mw), found = [];
      for (let q0 = 0; q0 < w * h; q0++) {
        if (lab[q0] !== 1) continue;
        const cells = [];
        let sx = 0, sy = 0;
        lab[q0] = 2; stack.push(q0);
        while (stack.length) {
          const q = stack.pop(), x = q % w, y = (q - x) / w;
          cells.push(q); sx += x; sy += y;
          if (x > 0 && lab[q - 1] === 1) { lab[q - 1] = 2; stack.push(q - 1); }
          if (x < w - 1 && lab[q + 1] === 1) { lab[q + 1] = 2; stack.push(q + 1); }
          if (y > 0 && lab[q - w] === 1) { lab[q - w] = 2; stack.push(q - w); }
          if (y < h - 1 && lab[q + w] === 1) { lab[q + w] = 2; stack.push(q + w); }
        }
        // A band's edge is ragged and it throws streaks, so one crossing comes as several patches: patches lying
        // within a band width or so of each other are the same crossing and get one answer.
        const px = (bx0 + sx / cells.length + 0.5) * step, py = (by0 + sy / cells.length + 0.5) * step;
        const g = found.find(f => Math.hypot(f.px - px, f.py - py) < near);
        if (g) { const n0 = g.cells.length, n1 = cells.length; g.px = (g.px * n0 + px * n1) / (n0 + n1); g.py = (g.py * n0 + py * n1) / (n0 + n1); for (const q of cells) g.cells.push(q); }
        else found.push({ i, j, bx0, by0, w, cells, px, py, top: -1, minor: false });
      }
      // (a sliver where two ragged edges brush is no crossing: the later band simply lies over it)
      for (const f of found) { if (f.cells.length < minor) { f.minor = true; f.top = j; } X.push(f); }
    }
    // where along a band a crossing lies, and how far it is from the band's two ends
    const where = (bd, c) => {
      const sp = bd.r.spine;
      if (!sp || sp.length < 2) return { k: 0, d0: Infinity, d1: Infinity };
      let k = 0, best = Infinity;
      for (let m = 0; m < sp.length; m += 2) { const d = Math.hypot(sp[m][0] - c.px, sp[m][1] - c.py); if (d < best) { best = d; k = m; } }
      return { k, d0: Math.hypot(sp[0][0] - c.px, sp[0][1] - c.py), d1: Math.hypot(sp[sp.length - 1][0] - c.px, sp[sp.length - 1][1] - c.py) };
    };
    // Two bands that run alongside each other where they overlap (within about 35 degrees of each other) are not
    // crossing: they blend. Neither is cut there - their patterns run into one another - and a band's own outer edge
    // is dropped inside the other's body, so the two read as one shape. Bands that meet at a steeper angle weave.
    const dirAt = (bd, c) => {
      const sp = bd.r.spine;
      if (!sp || sp.length < 3) return null;
      const k = where(bd, c).k, a = sp[Math.max(0, k - 4)], b = sp[Math.min(sp.length - 1, k + 4)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
    for (const c of X) {
      if (c.minor) continue;
      // (a stroke drawn with its crossings set to always weave or always blend has its way: the later-drawn of the two first)
      const force = BD[c.j].r.meet || BD[c.i].r.meet || '';
      if (force === 'blend') { c.top = -2; continue; }
      if (force === 'weave') continue;
      const u = dirAt(BD[c.i], c), v = dirAt(BD[c.j], c);
      if (u && v && Math.abs(u[0] * v[0] + u[1] * v[1]) > 0.82) c.top = -2;
    }
    const lists = BD.map((bd, bi) => X.filter(c => !c.minor && c.top !== -2 && (c.i === bi || c.j === bi)).map(c => ({ c, at: where(bd, c) })).sort((p, q) => p.at.k - q.at.k));
    // joined ends first: the crossing at such an end is the stroke it grows out of, and it goes under
    lists.forEach((list, bi) => {
      const bd = BD[bi], reach = 1.5 * (bd.r.w || mw);
      for (const e of [0, 1]) {
        if (!bd.tuck[e]) continue;
        let pick = null;
        for (const it of list) { const d = e ? it.at.d1 : it.at.d0; if (d < reach && (!pick || d < (e ? pick.at.d1 : pick.at.d0))) pick = it; }
        if (pick && pick.c.top < 0) pick.c.top = pick.c.i === bi ? pick.c.j : pick.c.i;
      }
    });
    // then along each band in turn: over, under, over...
    // (a band is walked right after one it crosses, so each band meets answers already given and carries the
    // alternation on from them: a grid of bands comes out as a true weave)
    const walked = new Set();
    for (let b0 = 0; b0 < BD.length; b0++) {
      const queue = [b0];
      while (queue.length) {
        const bi = queue.shift();
        if (walked.has(bi)) continue;
        walked.add(bi);
        const list = lists[bi], firstSet = list.findIndex(it => it.c.top >= 0);
        // from the first crossing already answered, outward both ways; with none answered, the later band starts on top
        const setAt = (m, last) => { const c = list[m].c, other = c.i === bi ? c.j : c.i; if (c.top < 0) c.top = last === null ? Math.max(c.i, c.j) : last ? other : bi; return c.top === bi; };
        let last = null;
        for (let m = Math.max(0, firstSet); m < list.length; m++) last = setAt(m, last);
        last = firstSet > 0 ? list[firstSet].c.top === bi : null;
        for (let m = firstSet - 1; m >= 0; m--) last = setAt(m, last);
        for (const { c } of list) queue.push(c.i === bi ? c.j : c.i);
      }
    }
    if (typeof window !== 'undefined' && window.RIB_DEBUG) window.RIB_DEBUG.crossings = X.filter(c => !c.minor).map(c => ({ i: c.i, j: c.j, top: c.top, x: Math.round(c.px * 100) / 100, y: Math.round(c.py * 100) / 100, cells: c.cells.length }));   // (for the rig)
    const Cov = new Float32Array(N), Pen = new Float32Array(N).fill(-9);
    BD.forEach((bd, bi) => {
      const Rm = bd.Rm, Rc = bd.Rc, gap = Math.max(t * 2.4, 0.05 * (bd.r.w || mw) / step), rr = Math.max(1, Math.round(gap / 2.2)), m = rr * 3 + 2;
      // the crossings where this band is underneath, grown by the gap
      const cw = Rm.w + 2 * m, ch = Rm.h + 2 * m, D = new Float32Array(cw * ch);
      let under = false;
      for (const c of X) {
        if ((c.i !== bi && c.j !== bi) || c.top === bi || c.top === -2) continue;
        under = true;
        for (const q of c.cells) {
          const x = q % c.w, lx = c.bx0 + x - Rm.i0 + m, ly = c.by0 + (q - x) / c.w - Rm.j0 + m;
          if (lx >= 0 && ly >= 0 && lx < cw && ly < ch) D[ly * cw + lx] = 1;
        }
      }
      if (under) for (let k = 0; k < 3; k++) boxBlur(D, cw, ch, rr);
      const a = new Float32Array(Rm.w * Rm.h);
      for (let y = 0; y < Rm.h; y++) for (let x = 0; x < Rm.w; x++)
        a[y * Rm.w + x] = Rm.d[y * Rm.w + x] / 255 * (under ? 1 - clamp((D[(y + m) * cw + x + m] - 0.04) / 0.08, 0, 1) : 1);
      // The stroke crossing itself: at each such place one pass lies over the other (the lay worked out which, and
      // handed on that pass's own ink). Round the place the two passes overlap, grown by the gap, the stroke's ink
      // is replaced by the upper pass alone: so the lower pass stops at a clear gap and the upper runs through whole.
      for (const br of (typeof window !== 'undefined' && window.RIB_DEBUG && window.RIB_DEBUG.noSelf || bd.r.meet === 'blend' ? [] : bd.r.bridges || [])) {   // (the rig can switch this off, to compare)
        const Ru = rimRaster(br.ink, step), Ucv = rimRaster(br.cover, step), Lcv = rimRaster(br.low, step);
        if (!Ru || !Ucv || !Lcv) continue;
        const P = new Float32Array(cw * ch);
        let any = false;
        const px0 = Math.max(Ucv.i0, Lcv.i0), py0 = Math.max(Ucv.j0, Lcv.j0), px1 = Math.min(Ucv.i0 + Ucv.w, Lcv.i0 + Lcv.w), py1 = Math.min(Ucv.j0 + Ucv.h, Lcv.j0 + Lcv.h);
        for (let gy = py0; gy < py1; gy++) for (let gx = px0; gx < px1; gx++) {
          if (Ucv.d[(gy - Ucv.j0) * Ucv.w + gx - Ucv.i0] <= 127 || Lcv.d[(gy - Lcv.j0) * Lcv.w + gx - Lcv.i0] <= 127) continue;
          if (Math.hypot((gx + 0.5) * step - br.x, (gy + 0.5) * step - br.y) > br.r) continue;      // (only round the crossing itself: well inside what was handed on)
          const lx = gx - Rm.i0 + m, ly = gy - Rm.j0 + m;
          if (lx >= 0 && ly >= 0 && lx < cw && ly < ch) { P[ly * cw + lx] = 1; any = true; }
        }
        if (!any) continue;
        for (let k = 0; k < 3; k++) boxBlur(P, cw, ch, rr);
        for (let y = 0; y < Rm.h; y++) for (let x = 0; x < Rm.w; x++) {
          const dv = clamp((P[(y + m) * cw + x + m] - 0.04) / 0.08, 0, 1);
          if (dv <= 0) continue;
          const ux = Rm.i0 + x - Ru.i0, uy = Rm.j0 + y - Ru.j0;
          let iu = ux >= 0 && uy >= 0 && ux < Ru.w && uy < Ru.h ? Ru.d[uy * Ru.w + ux] / 255 : 0;
          if (under) iu *= 1 - clamp((D[(y + m) * cw + x + m] - 0.04) / 0.08, 0, 1);
          a[y * Rm.w + x] += dv * (iu - a[y * Rm.w + x]);
        }
      }
      const edgePen = (src, w, h) => {                         // the pen line just inside the edge of a shape
        const o = new Float32Array(src.length), b = src.slice();
        for (let k = 0; k < 3; k++) boxBlur(b, w, h, br);
        for (let i = 0; i < src.length; i++) o[i] = src[i] < 0.004 ? -9 : Math.min((src[i] - 0.5) * 2, (thrIn - b[i]) / slopeIn);
        return o;
      };
      const stamp = (pen, R) => {
        for (let y = 0; y < R.h; y++) {
          const gy = R.j0 + y - cj;
          if (gy < 0 || gy >= H) continue;
          for (let x = 0; x < R.w; x++) {
            const v = pen[y * R.w + x], gx = R.i0 + x - ci;
            if (v > -4 && gx >= 0 && gx < W && v > Pen[gy * W + gx]) Pen[gy * W + gx] = v;
          }
        }
      };
      let pen;
      const wl = bd.r.pen ? 0.0078 * (bd.r.w || mw) / step : 9;       // the procedural spine's line is about 0.0078 body widths wide: this many cells
      if (bd.r.pen && wl < 0.5 && Rc) {
        // A spine so thin that its lines would be under half a cell wide: drawn in full it closes up into a black
        // bar. It is drawn as the outline of what it covers instead - the body and its fringe of spines as one shape.
        const cov = new Float32Array(Rc.w * Rc.h);
        for (let y = 0; y < Rc.h; y++) for (let x = 0; x < Rc.w; x++) {
          const lx = Rc.i0 + x - Rm.i0 + m, ly = Rc.j0 + y - Rm.j0 + m;
          cov[y * Rc.w + x] = Rc.d[y * Rc.w + x] / 255 * (under && lx >= 0 && ly >= 0 && lx < cw && ly < ch ? 1 - clamp((D[ly * cw + lx] - 0.04) / 0.08, 0, 1) : 1);
        }
        stamp(solid ? cov.map(v => (v - 0.5) * 2) : edgePen(cov, Rc.w, Rc.h), Rc);
        pen = new Float32Array(a.length).fill(-9);
      } else if (bd.r.pen) {
        // ink that already is the pen line (the spine): put down as it is, never thinner than the pen can draw
        // (where the line is under a cell and a half wide it is fattened to stay whole)
        // (the line already has the reference's own weight: it is thickened, and its edge taken lower, only where it is under
        //  about a cell and a half wide; drawn at full size it is put down as it is)
        //  Ribbed's finished line (.fin) is never thickened: crossing strokes keep the weight they had while drawn; its edge
        //  is taken a little low, so a line about a cell wide stays whole)
        const fin = bd.r.ink.some(c => c.fin), boost = fin ? 1 : clamp(1.5 / wl, 1, 2.4), thr = fin ? 0.4 : 0.3 + 0.15 * clamp((wl - 0.8) / 0.6, 0, 1), b = a.slice();
        if (boost > 1.05) boxBlur(b, Rm.w, Rm.h, 1);
        pen = new Float32Array(a.length);
        for (let i = 0; i < a.length; i++) { const v = boost > 1.05 ? Math.max(a[i], b[i] * boost) : a[i]; pen[i] = v < 0.02 ? -9 : (v - thr) * 4; }
        // where it is tucked under another band its lines would just stop: the cut is closed with a line of its own
        if (under && Rc) {
          const full = new Float32Array(Rc.w * Rc.h), cutA = new Float32Array(Rc.w * Rc.h);
          for (let y = 0; y < Rc.h; y++) for (let x = 0; x < Rc.w; x++) {
            const v = Rc.d[y * Rc.w + x] / 255, lx = Rc.i0 + x - Rm.i0 + m, ly = Rc.j0 + y - Rm.j0 + m;
            full[y * Rc.w + x] = v;
            cutA[y * Rc.w + x] = v * (lx >= 0 && ly >= 0 && lx < cw && ly < ch ? 1 - clamp((D[ly * cw + lx] - 0.04) / 0.08, 0, 1) : 1);
          }
          const pf = edgePen(full, Rc.w, Rc.h), pc = edgePen(cutA, Rc.w, Rc.h);
          for (let i = 0; i < pc.length; i++) if (pf[i] > -0.5 || full[i] < 0.9) pc[i] = -9;        // only the new edge, well inside the body
          stamp(pc, Rc);
        }
      } else if (solid) { pen = new Float32Array(a.length); for (let i = 0; i < a.length; i++) pen[i] = (a[i] - 0.5) * 2; }
      else pen = edgePen(a, Rm.w, Rm.h);
      // blended with another band: this band's own outer edge is dropped where it runs inside the other's body
      // (but kept where the two edges meet, so the joined outline closes)
      if (!bd.r.pen && Rc) for (const c of X) {
        if (c.top !== -2 || (c.i !== bi && c.j !== bi)) continue;
        const o = BD[c.i === bi ? c.j : c.i].Rc, tt = Math.ceil(t) + 2;
        if (!o) continue;
        const at = (R, gx, gy) => { const x = gx - R.i0, y = gy - R.j0; return x >= 0 && y >= 0 && x < R.w && y < R.h ? R.d[y * R.w + x] : 0; };
        const nearEdge = (R, gx, gy, d) => at(R, gx - d, gy) < 128 || at(R, gx + d, gy) < 128 || at(R, gx, gy - d) < 128 || at(R, gx, gy + d) < 128;
        for (const q of c.cells) {
          const x = q % c.w, gx = c.bx0 + x, gy = c.by0 + (q - x) / c.w;
          if (!nearEdge(Rc, gx, gy, tt) || nearEdge(o, gx, gy, tt + 1)) continue;
          const lx = gx - Rm.i0, ly = gy - Rm.j0;
          if (lx >= 0 && ly >= 0 && lx < Rm.w && ly < Rm.h) pen[ly * Rm.w + lx] = -9;
        }
      }
      stamp(pen, Rm);
      // everything else in the letter stops at the same gap from every band
      if (Rc) {
        const dw = Rc.w + 2 * m, dh = Rc.h + 2 * m, E = new Float32Array(dw * dh);
        for (let y = 0; y < Rc.h; y++) for (let x = 0; x < Rc.w; x++) E[(y + m) * dw + x + m] = Rc.d[y * Rc.w + x] / 255;
        for (let k = 0; k < 3; k++) boxBlur(E, dw, dh, rr);
        for (let y = 0; y < dh; y++) {
          const gy = Rc.j0 + y - m - cj;
          if (gy < 0 || gy >= H) continue;
          for (let x = 0; x < dw; x++) {
            const v = clamp((E[y * dw + x] - 0.04) / 0.08, 0, 1), gx = Rc.i0 + x - m - ci;
            if (v > 0 && gx >= 0 && gx < W && v > Cov[gy * W + gx]) Cov[gy * W + gx] = v;
          }
        }
      }
    });
    for (let i = 0; i < N; i++) {
      if (Cov[i] > 0) { const e = Math.exp((0.5 - Cov[i]) * 2); if (e < F[i]) F[i] = e; }
      if (Pen[i] > -4) { const e = Math.exp(clamp(Pen[i], -30, 30)); if (e > F[i]) F[i] = e; }
    }
  }
  // A ring whose opening is smaller than a few pen widths across reads as dust: its opening is filled, as a pen
  // would fill it, and a speck of ink no bigger than that is left out.
  const minA = (step * 2) * (step * 2), dot = (lw * 3.6) * (lw * 3.6), loops = [];
  for (const loop of isoLoops(F, W, H)) {
    const pts = [];
    for (const [gx, gy] of loop) {
      const x = ox + gx * step, y = oy + gy * step, last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > step * 0.7) pts.push([x, y]);
    }
    if (pts.length >= 4) loops.push({ pts, a: polyArea(pts) });
  }
  let big = 0;
  for (const l of loops) if (Math.abs(l.a) > Math.abs(big)) big = l.a;
  const inPoly = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  // a tiny opening goes, and so does the small ring of pen round it: no blot, no dust ring
  for (const l of loops) {
    if (Math.sign(l.a) === Math.sign(big) || Math.abs(l.a) >= dot) continue;
    l.drop = true;
    // (Bramble's ink line: only a ring that is itself a speck goes. A narrow branch whose white middle has closed up to
    //  a sliver is a ring of much the same area, but long: it stays, its sliver filled.)
    const speck = r => { if (!sketch) return true; let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity; for (const q of r.pts) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); } return Math.max(a1 - a0, b1 - b0) < 10 * lw; };
    for (const r of loops) if (!r.drop && Math.sign(r.a) === Math.sign(big) && Math.abs(r.a) < dot * 8 && inPoly(r.pts, l.pts[0][0], l.pts[0][1]) && speck(r)) r.drop = true;
  }
  for (const l of loops) if (!l.drop && Math.abs(l.a) > minA) out.push(smoothLoop(l.pts));
}

/* ---------------- presets and loading ---------------- */

const N = (id, type, x, y, params) => ({ id, type, x, y, params: params || {} });
const L = (from, to) => ({ from, to });

// Three distinct starting points. Each is meant to be reshaped in the node editor rather than swapped for a near-copy.
function defaultBrushes() {
  return [
    {
      // Gooey lettering: lumpy body, soft necks where strokes meet, stray drops at the ends.
      // To change it: Swell 'amount' sets how lumpy, Droplets 'chance' how many stray drops (0 = none),
      // and the Branches node makes the stubby drips (unplug it for clean strokes).
      id: 'liquid', name: 'Liquid',
      nodes: [
        N('n1', 'stroke', 20, 150), N('n2', 'smooth', 220, 20, { amount: 0.45 }), N('n3', 'pressure', 420, 20, { amount: 0.4 }),
        N('n4', 'swell', 620, 20, { amount: 0.5, length: 4 }), N('n5', 'bulb', 820, 20, { size: 1.2, length: 0.6 }),
        N('n6', 'blobs', 1030, 20, { size: 1, blend: 0.15 }),
        N('n11', 'branches', 420, 190, { spacing: 3.4, length: 0.75, angle: 85, curl: 0, side: 'alternate', vary: 0.7, taper: 0.25 }),
        N('n12', 'bulb', 640, 190, { size: 1.5, length: 0.5, which: 'end' }), N('n13', 'blobs', 860, 210, { size: 0.85, blend: 0.15 }),
        N('n7', 'ends', 220, 400, { which: 'both' }), N('n8', 'droplets', 420, 400, { spread: 0.5, size: 0.45, vary: 0.6, count: 2, chance: 0.4 }),
        N('n9', 'blobs', 660, 420, { size: 1, blend: 0.15 }),
        N('n10', 'output', 1250, 150),
      ],
      links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n4'), L('n4', 'n5'), L('n5', 'n6'), L('n2', 'n11'), L('n11', 'n12'), L('n12', 'n13'),
        L('n1', 'n7'), L('n7', 'n8'), L('n8', 'n9'), L('n6', 'n10'), L('n13', 'n10'), L('n9', 'n10')],
    },
    {
      // Draw plain lines with one thickness; the drawing works out the rest as a whole.
      //   Follow-through - free ends run on a little past where the hand stopped, so needles finish properly.
      //   Load  - each point is as thick as what hangs off it; side branches give up some width to the line they grow from.
      //   Room  - a stroke thins where another runs alongside, so holes in the design stay open.
      //   Melt  - a web of ink where strokes meet squarely; blades leaving each other at a narrow angle keep a sharp crotch.
      // Strokes that start on, or just short of, another stroke attach to it. A stroke drawn much thinner than what it
      // touches (a hairline) attaches without affecting the rest. The thickness slider sets the THICKEST the design gets.
      // Styles are picked on the Switcher (hold Tab) and their variations on the Variant Switcher (Shift + Tab):
      //   Blade - the plain stroke.   Precise - the plain stroke, kept where it is drawn, for tracing a picture.
      //   Bramble - thorn, scroll and web merged: the stroke is drawn whole from what the hand drew (see sigilShape).
      id: 'cybersigil', name: 'Cyber sigil',
      nodes: [
        N('n1', 'stroke', 20, 110), N('n2', 'smooth', 190, 90, { amount: 0.85 }), N('n8', 'follow', 360, 90, { length: 0 }),
        N('n3', 'pressure', 540, 90, { amount: 1 }),
        N('n4', 'flow', 710, 90, { reach: 10, curve: 0.7, branching: 0, amount: 1, grow: 'from the start', butt: 1.2, tip: 1, body: 0 }),
        N('n7', 'room', 910, 90, { gap: 0.45, min: 0.12 }),
        N('n5', 'round', 1120, 20, { size: 1 }),
        N('n6', 'melt', 1120, 130, { size: 1, blur: 0.45, level: 0.5, where: 'joints' }),
        N('n14', 'output', 1340, 110),
      ],
      links: [L('n1', 'n2'), L('n2', 'n8'), L('n8', 'n3'), L('n3', 'n4'), L('n4', 'n7'), L('n7', 'n5'), L('n7', 'n6'), L('n5', 'n14'), L('n6', 'n14')],
    },
    {
      // Sign-painter's script with a worn, printed edge. Draw each letter as plain strokes, mouse or pen.
      //   Smooth          - every curve becomes one confident sweep.
      //   Script contrast - fat where the hand pulls down, thin where it pushes up ('thin' sets how much; 1 = monoline).
      //   Worn line       - blunt round ends and a ragged, sandy edge ('rough' and 'grit' 0 = clean print).
      id: 'signscript', name: 'Sign script',
      nodes: [
        N('n1', 'stroke', 20, 110), N('n2', 'smooth', 200, 90, { amount: 0.8 }), N('n3', 'pressure', 380, 90, { amount: 0.5 }),
        N('n4', 'contrast', 560, 90, { thin: 0.28, angle: 100, sharp: 1.4, ease: 1.2, stroke: 'follows the hand' }),
        N('n5', 'worn', 780, 90, { size: 1, rough: 0.6, grain: 0.3, grit: 1 }),
        N('n6', 'output', 1000, 110),
      ],
      links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n4'), L('n4', 'n5'), L('n5', 'n6')],
    },
    {
      // Hand-taped board artwork: even traces on 45° runs with soft bends, a drilled pad on every free end.
      // Picking this brush opens the Circuit elements panel (trace, link, bundle, pad, via, ring, fill).
      id: 'sigil', name: 'Circuit lines',
      nodes: [N('n1', 'stroke', 20, 110), N('n2', 'circuit', 240, 60), N('n3', 'output', 520, 110)],
      links: [L('n1', 'n2'), L('n2', 'n3')],
    },
    {
      // Wrought-iron gate work: straight bars, scrolls whose free ends curl up to fit the room they have, rings, frames.
      // Picking this brush opens the Ironwork elements panel. Pales, Fill and ornaments dragged across bars make several pieces at once.
      id: 'ironwork', name: 'Ironwork',
      nodes: [N('n1', 'stroke', 20, 110), N('n2', 'iron', 240, 60), N('n3', 'output', 520, 110)],
      links: [L('n1', 'n2'), L('n2', 'n3')],
    },
    {
      // Mecha wing blades: every stroke is a hard-edged lance, root where you start and point where you stop.
      // Start several strokes at one place and they share a hub; its fins grow in the gaps between the blades.
      // Picking this brush opens the Wing blade panel: pieces (blades, armour panels, struts, joints, one-drag wings), looks, and switches.
      id: 'wingblade', name: 'Wing blade',
      nodes: [N('n1', 'stroke', 20, 110), N('n2', 'wing', 240, 60), N('n3', 'output', 520, 110)],
      links: [L('n1', 'n2'), L('n2', 'n3')],
    },
    {
      // Graffiti outline sketch (a wildstyle piece before it is filled): only the edge of the letter, in one thin pen line.
      // Draw fat bars with pointed ends and let them cross: every stroke is joined into one shape first, so where strokes
      // overlap there is no line, and the gaps they leave between them come out as little outlined windows.
      //   Needle tip - the point a bar finishes in ('length' how long; 'which' both = both ends pointed)
      //   Sharp line - straight sides, hard mitred corners, and a knife-cut start ('slant' 0 = square)
      //   Outline    - the pen: 'line' its width, 'wobble' how unsteady, 'windows' the cut-outs where bars cross,
      //                'close' how wide a slit between strokes is filled so joins stay clean
      // For a rounded end (like the tail of a long bar), swap Sharp line for Round line, or set Needle tip 'which' to end.
      id: 'outlinesketch', name: 'Outline sketch',
      nodes: [
        N('n1', 'stroke', 20, 110), N('n2', 'smooth', 190, 90, { amount: 0.8 }), N('n3', 'pressure', 360, 90, { amount: 0.2 }),
        N('n8', 'thread', 360, 230, { ratio: 0.55, length: 0.75, curve: 0.8, vary: 0.5 }),
        N('n4', 'tip', 530, 90, { length: 1.5, curve: 0.9, which: 'end' }),
        N('n5', 'sharp', 720, 90, { size: 1.3, slant: 1.1, round: 0.3, fork: 0.15, ends: 0.5 }),
        N('n6', 'outline', 900, 60, { line: 0.042, wobble: 0.3, grain: 0.22, side: 'inside', windows: 0.65, split: 'triangles', close: 1.4,
          melt: 0.3, lumps: 0.8, holes: 0.65, holesize: 0.8, thread: 0.55, seeds: 0.75 }),
        N('n7', 'output', 1110, 110),
      ],
      links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n8'), L('n8', 'n4'), L('n4', 'n5'), L('n5', 'n6'), L('n6', 'n7')],
    },
    {
      // Ribcage / feather sketch: one long stroke becomes a body of slanted ribs, drawn as a thin pen outline only.
      // Claws grow on the outside of every bend (a loop throws them outward), the middle is a holed spine, the inner
      // edge is lumpy, and where the stroke narrows (lift off, or less pressure) the ribs pack into a comb.
      // Strokes that cross melt into one lattice. Draw it wide (Thickness 3 or more).
      //   Rib sweep - spacing / slant / bow / hook shape the ribs; claws, core, mesh, fringe, spray the rest
      //   Outline   - the pen ('dust' 1.5 keeps the small spine holes open)
      id: 'ribcage', name: 'Ribcage',
      nodes: [
        N('n1', 'stroke', 20, 110), N('n2', 'smooth', 190, 90, { amount: 0.7 }), N('n3', 'pressure', 360, 90, { amount: 0.5 }),
        N('n4', 'ribs', 540, 40),
        N('n5', 'outline', 760, 60, { line: 0.0065, wobble: 0.15, grain: 0.3, side: 'inside', windows: 0, split: 'whole', close: 0,
          melt: 0, lumps: 0, holes: 0, holesize: 0.7, thread: 0, seeds: 0, look: 'outline', dust: 1.5 }),
        N('n6', 'output', 980, 110),
      ],
      links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n4'), L('n4', 'n5'), L('n5', 'n6')],
    },
    {
      // Pencil lettering (punk sticker, zine title): fat letters cut out of straight runs, hard corners, wedge ends.
      // Draw each bar of a letter as one stroke; tap for a star. In Lettering mode the Pencil material adds the
      // colour: a fill, a scribbled graphite line round every letter, and a halo round the whole word.
      //   Hand-cut line - 'jag' how angular, 'flare' and 'slant' the ends, 'vary' and 'wobble' how unsteady
      id: 'pencil', name: 'Pencil',
      nodes: [N('n1', 'stroke', 20, 110), N('n2', 'pencil', 240, 60), N('n3', 'output', 520, 110)],
      links: [L('n1', 'n2'), L('n2', 'n3')],
    },
    {
      // Halftone print: hard-edged lettering shown as a screen of dots, solid inside and breaking up across the edge.
      // Everything is on the Dot matrix node. 'dot' under 1 gives separate dots all the way through (LED sign);
      // 'fade' 0 makes them all one size; 'sweep' lets each stroke die away to one side.
      // The node works after any line shape: swap Sharp line for Round line, Worn line, Metaball...
      id: 'dotmatrix', name: 'Dot matrix',
      nodes: [N('n1', 'stroke', 20, 110), N('n2', 'sharp', 220, 90, { size: 1 }),
        N('n3', 'dots', 430, 30, { spacing: 0.25, dot: 1.5, fade: 0.35, reach: 0, min: 0.15, vary: 0, grid: 'square', angle: 45, shape: 'round', sweep: 0, toward: 0 }),
        N('n4', 'output', 650, 110)],
      links: [L('n1', 'n2'), L('n2', 'n3'), L('n3', 'n4')],
    },
  ];
}

function blankBrush(id, name) {
  return { id, name, nodes: [N('n1', 'stroke', 20, 50), N('n2', 'round', 230, 30), N('n3', 'output', 460, 50)], links: [L('n1', 'n2'), L('n2', 'n3')] };
}

// Accept only well-formed brushes from saved projects.
function sanitizeBrush(b) {
  if (!b || typeof b.id !== 'string' || !Array.isArray(b.nodes) || !Array.isArray(b.links)) return null;
  const nodes = [];
  for (const n of b.nodes) {
    const def = n && NODE_DEFS[n.type];
    if (!def || typeof n.id !== 'string') continue;
    const params = {};
    for (const k in def.params) {
      const d = def.params[k], v = n.params ? n.params[k] : undefined;
      if (d.options) params[k] = d.options.includes(v) ? v : d.def;
      else params[k] = (v !== null && v !== undefined && Number.isFinite(+v)) ? clamp(+v, d.min, d.max) : d.def;
    }
    nodes.push({ id: n.id.slice(0, 12), type: n.type, x: +n.x || 0, y: +n.y || 0, params });
  }
  if (!nodes.some(n => n.type === 'stroke') || !nodes.some(n => n.type === 'output')) return null;
  const ids = new Set(nodes.map(n => n.id));
  const links = b.links.filter(l => l && ids.has(l.from) && ids.has(l.to) && l.from !== l.to).map(l => ({ from: l.from, to: l.to }));
  return { id: b.id.slice(0, 24), name: String(b.name || 'Brush').slice(0, 40), nodes, links };
}

const circuitNode = b => (b && b.nodes.find(n => n.type === 'circuit')) || null;
const ironNode = b => (b && b.nodes.find(n => n.type === 'iron')) || null;
const wingNode = b => (b && b.nodes.find(n => n.type === 'wing')) || null;

// ----- The plug: drawing a whole glyph's strokes -----
// This is the only door between app.js and the brush engine. app.js hands over every stroke of a letter and gets back
// outlines; it knows nothing about how any brush draws. ENGINE_API is the plug's version (below).
//
// drawGlyph(input) -> output
//
// input
//   strokes   [stroke]   every stroke of the glyph, in drawing order (brush, kind, pts, w, seed, sty, ... as stored)
//   mine      [bool]     optional. mine[i] === false: stroke i is seen (links, structure, layouts, what it places)
//                        but nothing is drawn for it (the stroke belongs to another engine). Default: all drawn.
//                        Snap strokes not mine still go into snapInk (mine snap to them) and only mine are inked.
//                        Limitation: Marble strokes not mine are left out of the Marble web (marbleInk grows one web
//                        over the strokes it is given and cannot split the ink by stroke), so Marble strokes on two
//                        engines grow two separate webs.
//   brushes   [brush]    the project's brushes: the engine finds each stroke's brush here by id, and which kind of
//                        brush it is (flow = sigil styles, iron, wing, circuit) by its nodes
//   metrics   {ascent, descent, cap, xh}   the font's guide lines (Snap snaps to them)
//   quick     bool       draw coarsely (a stroke is being drawn); passed to every engine
//   brain     object|null  the Snap brain, if one is in use
//   drag      object|null  the drag in progress ({ k: 'brush', st }): the stroke in hand is left out of what grows
//                        from the others, and iron keeps the others' layout while it moves
//   ui        {ironParams(brush), circuitParams(brush)}   the live parameters of Ironwork / Circuit brushes
//   plain     fn(st, out)  the plain no-brush pen: it stays in app.js, it is not a brush rule
//   links     [link|null]  optional, grow-only addition, by stroke index: replaces that stroke's join / host / frac / load
//                        (a demo shows a join on a lone stroke); its points are kept as linked
//   budget    number     optional, grow-only addition: the rim (Outline ink) grid budget, instead of the
//                        quick / fine defaults (previews ask for a small fixed one)
//
// output
//   pieces    [{ order, contours }]  outlines, runs of them from one place in the drawing order (order: the stroke's
//                        index in input.strokes, -1: ink that flows between strokes, there from the start), stacked in
//                        the order they were made. A contour is a list of ['M', x, y] / ['L', x, y] / ['Q'..] / ['C'..].
//   cuts      [{ at, crisp, cut, hole? }]  what is cut out of the ink: cut = contours; at = the drawing order it
//                        cuts what came before (hole: true: drilled holes, one entry, cut out of everything at the
//                        end); crisp: only the outlines the cut reaches are redrawn. app.js applies them (BR.carveInk).
//   drilled   bool       whether any hole was drilled
//
// The plug only ever grows: fields may be added, never renamed or removed. An incompatible change gets a new
// ENGINE_API and an adapter in app.js that keeps the old version working.
const ENGINE_API = 1;
// nearest point on a line of [x, y] corners (moved from app.js)
function nearOnLine(x, y, line) {
  let bd = Infinity, at = line[0];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1) : 0, cx = a[0] + t * dx, cy = a[1] + t * dy, d = Math.hypot(x - cx, y - cy);
    if (d < bd) { bd = d; at = [cx, cy]; }
  }
  return { d: bd, at };
}
function insidePoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
// What the point (x, y) touches among the other circuit strokes: 2 = a dot or a solid fill, true = a trace, false = nothing.
function circuitTouch(x, y, self, skels) {
  let trace = false;
  for (const [o, s] of skels) {
    if (o === self) continue;
    for (const d of s.dots) if (Math.hypot(x - d[0], y - d[1]) < d[2] * 0.95) return 2;
    if (s.poly && (insidePoly(x, y, s.poly) || nearOnLine(x, y, s.poly.concat([s.poly[0]])).d < s.hw)) return 2;
    if (!trace) for (const line of s.lines) if (nearOnLine(x, y, line).d < s.hw + 0.02) { trace = true; break; }
  }
  return trace;
}
// The pieces styled strokes grow (never stored: worked out from the drawing each time it is built, kept while nothing
// they depend on changes). Kept by what the drawing IS (a signature of every stroke), not by which array holds it.
// A few recent drawings are remembered.
const sigilCache = new Map();                    // signature -> { kids, grown, links }
// Every iron stroke of a glyph laid out together (curls, joints, collars), leaving `skip` out. Returns Map stroke -> layout.
// (moved from app.js: the layout and ink caches are engine-module state; ui.ironParams(brush) is the live UI input)
const ironInk = new WeakMap();           // layout of an iron stroke -> its outlines
// While a stroke is being drawn (`d`, the drag), the layout of everything else is worked out once and kept on the drag:
// each pointer move then only fits the stroke in hand. The whole glyph is fitted together again when it is let go.
function ironPlansOf(brushes, ui, strokes, skip, d) {
  const ironOf = id => { const b = id && brushes.find(x => x.id === id); return b && ironNode(b) ? b : null; };
  const ironParams = ui.ironParams, ironPlans = (g, sk, dd) => ironPlansOf(brushes, ui, g.strokes, sk, dd);
  const g = { strokes };
  const list = g.strokes.filter(st => st !== skip && ironOf(st.brush)), map = new Map();
  if (!list.length) return map;
  let prev = null;
  if (d && d.k === 'brush' && d.st && list.includes(d.st)) {
    if (!d.ironKeep) d.ironKeep = ironPlans(g, d.st);
    prev = list.map(st => d.ironKeep.get(st) || null);
  }
  // A stroke that will become several pieces (a gate, pales, a row of ornaments) is shown as those pieces while it is
  // still being drawn: they are worked out against the kept layout on every move and carried as the stroke's `ghost`.
  if (prev && ['gate', 'pales', 'knot', 'husk', 'basket'].includes(d.st.kind) && d.st.pts.length >= 4) {
    const many = ironMulti(ironParams(ironOf(d.st.brush)), d.st, d.st.pts, [...d.ironKeep.values()]);
    if (many && many.length) {
      const others = list.filter(st => st !== d.st), temps = many.map(m => ({ w: d.st.w * (m.wk || 1), kind: m.kind || undefined, pts: m.pts.flat(), rt: 1, cr: m.cr, brush: d.st.brush }));
      const plans = ironLayout(others.concat(temps).map(st => ({ p: ironParams(ironOf(st.brush)), st, pts: st.pts, pr: st.pr })), others.map(st => d.ironKeep.get(st) || null).concat(temps.map(() => null)));
      others.forEach((st, i) => map.set(st, plans[i]));
      map.set(d.st, { ghost: temps.map((st, i) => ({ st, plan: plans[others.length + i] })) });
      return map;
    }
  }
  ironLayout(list.map(st => ({ p: ironParams(ironOf(st.brush)), st, pts: st.pts, pr: st.pr })), prev).forEach((pl, i) => map.set(list[i], pl));
  return map;
}
function drawGlyph(input) {
  const strokes = input.strokes, brushes = input.brushes || [], drag = input.drag || null, quick = !!input.quick, metrics = input.metrics, brain = input.brain || null;
  const strokeContours = input.plain || (() => {});
  // Circuit brushes: the engine finds them in input.brushes; ui.circuitParams(brush) is the live UI input
  const circuitOf = id => { const b = id && brushes.find(x => x.id === id); return b && circuitNode(b) ? b : null; };
  const circuitSkel = (st, pts) => { const b = circuitOf(st.brush); return b ? circuitSkeleton(input.ui.circuitParams(b), st, pts || st.pts) : null; };
  // Wing blade brushes: the engine finds them in input.brushes (app.js keeps its own copies for the UI)
  const wingOf = id => { const b = id && brushes.find(x => x.id === id); return b && wingNode(b) ? b : null; };
  const isWing = st => !!st.brush && st.kind !== 'web' && st.kind !== 'carve' && !!wingOf(st.brush);
  const CIRCUIT_EXTRA = ['pad', 'via', 'ring', 'plane'], SIGIL_NONE = { kids: [], grown: [], links: [] };
  // Brushes built on the Load node (Cyber sigil and copies of it) have a flow node: the engine finds them in input.brushes
  const flowOf = id => { const b = id && brushes.find(x => x.id === id); return b && b.nodes.some(n => n.type === 'flow') ? b : null; };
  // Returns { kids: every grown piece, grown: the ones that are drawn as strokes (holes are not), links: how those are
  // linked (see linkStrokes) }. links: the drawn strokes' own links, which grown pieces never change.
  function sigilKids(real, links) {
    if (!real.some(st => st.sty && st.brush && parseSigilSty(st.sty) && flowOf(st.brush))) return SIGIL_NONE;
    const hand = drag && drag.k === 'brush' && drag.st ? drag.st : null;
    let sig = '';
    for (const st of real) {
      if (st === hand) continue;
      let h = 0;
      for (let i = 0; i < st.pts.length; i++) h = (h * 31 + Math.round(st.pts[i] * 1000)) | 0;
      if (st.pr) for (let i = 0; i < st.pr.length; i++) h = (h * 31 + Math.round(st.pr[i] * 1000)) | 0;
      sig += [st.w, st.seed, st.sty || '', st.pc ? 1 : 0, st.fit ? 1 : 0, st.thread ? 1 : 0, st.kind || '', st.brush || '', st.pts.length, h].join(':') + ';';
    }
    const had = sigilCache.get(sig);
    if (had && had.kids.every(c => real[c.parent] === c.from)) return had;
    const room = Math.min(250, 400 - real.length), skip = new Set(real.filter(st => st === hand || !(st.brush && flowOf(st.brush))));      // only Cyber sigil strokes grow
    const kids = room > 0 ? sigilGrowth(real, links, { cap: room, capLoose: 500, skip }) : [];
    for (const c of kids) c.from = real[c.parent];
    const grown = kids.filter(c => c.kind !== 'carve' && !c.loose);      // loose pieces (flecks, broken-off tails, barbs on a spike) touch no stroke: drawn as they are
    const e = { kids, grown, links: grown.length ? linkStrokes(real.concat(grown)).slice(real.length) : [] };
    if (sigilCache.size >= 12) sigilCache.delete(sigilCache.keys().next().value);
    sigilCache.set(sig, e);
    return e;
  }
  const mineOf = new Map(strokes.map((st, i) => [st, !(input.mine && input.mine[i] === false)]));
  const mine = st => mineOf.get(st) !== false;
  const out = [];
  const blobs = [];
  // strokes are evaluated knowing about each other: which ends join another stroke, and ends carried on to reach one
  // iron strokes fit each other by rules of their own (ironLayout), so they too stay out of the structure
  setQuick(quick);                               // brushes with heavy ink (Ribcage) work the stroke in hand out coarsely
  const irons = ironPlansOf(brushes, input.ui, strokes, null, drag);
  const wingList = strokes.filter(st => isWing(st) && !st.neg), wings = new Map();     // a Cut stroke is not part of the structure: no hub, no bridge
  if (wingList.length) wingLayout(wingList.map(st => ({ st, p: paramsOf(wingNode(wingOf(st.brush))) }))).forEach((pl, i) => wings.set(wingList[i], pl));
  const extra = st => st.brush && (irons.has(st) || wings.has(st) || (st.neg && isWing(st)) || st.kind === 'web' || st.kind === 'carve' || CIRCUIT_EXTRA.includes(st.kind));          // not part of the structure
  let real = strokes.filter(st => !extra(st));
  let links = real.some(st => st.brush) ? linkStrokes(real) : [];
  if (input.links) real.forEach((st, i) => { const o = input.links[strokes.indexOf(st)]; if (o && links[i]) links[i] = { pts: links[i].pts, pr: links[i].pr, ...o }; });      // forced links (a demo shows a join on a lone stroke)
  // Cyber sigil styles: the drawn strokes are linked and grow their pieces; the pieces are linked onto them. A grown
  // piece never changes a drawn stroke's link, so the drawn links above stand as they are.
  const drawn = real, sg = links.length ? sigilKids(real, links) : SIGIL_NONE, grown = sg.grown;
  if (grown.length) { real = real.concat(grown); links = links.concat(sg.links); }
  // Thorn / Spike: a short Spike stroke drawn off a longer one is a spike placed by hand (see sigilRoles)
  const roles = drawn.some(st => st.sty && /^(bramble|spire|thorn\|spike)/.test(st.sty)) ? sigilRoles(drawn, links) : [];
  if (links.length) prepareHeels(real, links, st => st.brush && brushes.find(b => b.id === st.brush));      // how wide each host is where a branch leaves it
  const caps = [], cuts = [], rims = [], rimCaps = [];
  let rimPen = null;
  const spirePlaced = [];                             // Bramble's outlined strokes: their soft ink, and the pen they are drawn with
  let drilled = false;
  // every outline remembers which stroke it came from (its place in the drawing order), so a carve stroke can cut
  // only what was there before it and later strokes can be drawn across the slit
  const orderOf = new Map(strokes.map((st, i) => [st, i])), ord = [], carves = [];
  for (const c of grown) orderOf.set(c, orderOf.get(c.from));      // a grown piece sits where its stroke does in the drawing order
  for (const c of sg.kids) {                     // holes pierced in thick ink at its joints: cut out of everything drawn there
    if (!mine(c.from)) continue;
    const b = c.kind === 'carve' && brushes.find(x => x.id === c.brush);      // (crisp: only the outlines a hole reaches are redrawn)
    if (b) carves.push({ at: strokes.length + 1, crisp: true, cut: evalBrush(b, c, [false, false], [0, 0]).contours });
  }
  const stamp = o => { while (ord.length < out.length) ord.push(o); };
  stamp(-1);
  // circuit strokes: every end of every trace is checked against everything else on the board (traces, bundle lanes,
  // pads, vias, rings, fills). An end that touches something joins it and gets no pad of its own.
  const skels = new Map();
  real.forEach((st, i) => { if (circuitOf(st.brush)) skels.set(st, circuitSkel(st, links[i].pts)); });
  for (const st of strokes) if (extra(st) && CIRCUIT_EXTRA.includes(st.kind) && circuitOf(st.brush)) skels.set(st, circuitSkel(st));
  real.forEach((st, i) => {
    const sk = skels.get(st);
    if (sk) links[i].cj = sk.lines.map(line => [line[0], line[line.length - 1]].map(c => circuitTouch(c[0], c[1], st, skels)));
  });
  // Cyber sigil, Marble: every Marble stroke in the letter grows one web of cells together (marbleInk)
  // (the stroke in hand is drawn as a plain line until it is let go: the web grows when the hand lifts)
  // (a stroke that is not mine is left out of the web: its own engine grows it. Limitation: the web is one field over all
  //  the strokes given and its cells are not owned by a stroke, so the ink cannot be split by stroke afterwards - Marble
  //  strokes on two engines grow two webs, which do not share walls)
  const marbleHand = drag && drag.k === 'brush' && drag.st ? drag.st : null;
  const marbles = real.map((st, i) => i).filter(i => real[i] !== marbleHand && isMarble(real[i]) && flowOf(real[i].brush) && mine(real[i])), marbleSet = new Set(marbles.map(i => real[i]));
  if (marbles.length) {
    for (const c of marbleInk(marbles.map(i => ({ pts: real[i].pts, w: real[i].w, seed: real[i].seed })))) out.push(c);
    stamp(Math.min(...marbles.map(i => orderOf.get(real[i]))));
  }
  // Cyber sigil, Snap: every Snap stroke in the letter is drawn together, each snapping to the guides and to the strokes before it (snapInk)
  // (every Snap stroke goes in, mine or not, so mine snap to the others as they would on one engine; only the ink of
  //  mine is kept - snapInk's keep: the indices of the items whose ink is drawn - and a stroke not mine is drawn by its own engine)
  const snaps = real.map((st, i) => i).filter(i => isSnapInk(real[i]) && flowOf(real[i].brush)), snapSet = new Set(snaps.map(i => real[i]));
  const snapKeep = snaps.map((i, k) => k).filter(k => mine(real[snaps[k]]));
  if (snapKeep.length) {
    const opts = { metrics, quick, brain };
    if (snapKeep.length < snaps.length) opts.keep = snapKeep;
    for (const c of snapInk(snaps.map(i => ({ pts: (links[i] && links[i].pts) || real[i].pts, w: real[i].w, seed: real[i].seed, amount: parseSigilSty(real[i].sty).amount, fin: real[i].fin })), opts)) out.push(c);
    stamp(Math.min(...snapKeep.map(k => orderOf.get(real[snaps[k]]))));
  }
  for (let i = 0; i < real.length; i++) {
    const st = real[i], brush = st.brush && brushes.find(b => b.id === st.brush), own = mine(st.grown ? st.from : st);
    if (!brush) { if (own) strokeContours(st, out); stamp(orderOf.get(st)); continue; }
    if (marbleSet.has(st) || snapSet.has(st)) continue;
    const k = links[i];
    // Cyber sigil, Thorn / Spike: the stroke is drawn whole, from scratch (sigilShape) - the brush's nodes are not used
    const whole = st.sty && !st.grown && flowOf(st.brush)      // (its spikes stop short of the other strokes, but not of the spikes drawn onto it)
      ? sigilShape(st, k, { others: drawn.filter((o, oi) => o !== st && o.pts.length >= 4 && !(roles[oi] && roles[oi].asSpike && roles[oi].host === i)), avoid: spirePlaced, ...(roles[i] || {}) }) : null;
    if (whole && whole.placed) spirePlaced.push(...whole.placed);      // (Spire: what the strokes so far have placed, so the next does not repeat it close by)
    if (!own) continue;                          // (a stroke that is not mine still places its Spire pieces, so mine avoid them)
    // (its soft ink melts with the glyph's, below. A fine Bramble stroke is not filled: its shapes and its soft ink
    //  go to the glyph's outlined ink, whose edge alone is drawn - see the Outline step at the end)
    if (whole && whole.outline) { rims.push({ ink: whole.contours, ...whole.outline }); for (const c of whole.solid || []) out.push(c); for (const c of whole.caps || []) rimCaps.push(c); rimPen = rimPen || whole.outline; stamp(orderOf.get(st)); continue; }
    if (whole) { for (const c of whole.contours) out.push(c); for (const c of whole.caps || []) caps.push(c); stamp(orderOf.get(st)); continue; }
    const r = evalBrush(brush, k.pts === st.pts ? st : { ...st, pts: k.pts, pr: k.pr }, k.join, k.host, k);
    for (const c of r.contours) out.push(c);
    for (const b of r.blobs) blobs.push(b);
    for (const c of r.caps) caps.push(c);
    for (const c of r.rims || []) rims.push(c);
    for (const c of r.holes) { cuts.push(c); drilled = true; }       // drilled holes are cut out of everything
    stamp(orderOf.get(st));
  }
  for (const c of sg.kids) {                     // Cyber sigil styles: the loose grown pieces, each drawn by itself
    const b = c.loose && c.kind !== 'carve' && mine(c.from) && brushes.find(x => x.id === c.brush);
    if (!b) continue;
    const r = evalBrush(b, c, [false, false], [0, 0]);
    for (const q of r.contours) out.push(q);
    for (const q of r.blobs) blobs.push(q);
    for (const q of r.caps) caps.push(q);
    stamp(orderOf.get(c.from));
  }
  for (const st of strokes) {
    if (!extra(st) || !mine(st)) continue;
    const brush = brushes.find(b => b.id === st.brush);
    if (irons.has(st)) {
      // while a stroke is being drawn the other strokes keep their layout (see ironPlansOf), so their outlines are kept too
      const plan = irons.get(st);
      if (plan.ghost) { for (const gh of plan.ghost) for (const c of evalBrush(brush, gh.st, null, null, { join: [false, false], host: [0, 0], iron: gh.plan }).contours) out.push(c); stamp(orderOf.get(st)); continue; }
      let ink = ironInk.get(plan);
      if (!ink) { ink = evalBrush(brush, st, null, null, { join: [false, false], host: [0, 0], iron: plan }).contours; ironInk.set(plan, ink); }
      for (const c of ink) out.push(c);
    } else if (st.neg && isWing(st)) {                  // a Cut: the piece's shape is bitten out of what was drawn before it
      carves.push({ at: orderOf.get(st), crisp: true, cut: evalBrush(brush, st, null, null, { join: [false, false], host: [0, 0], wing: { own: false, dirs: [] } }).contours });
    } else if (wings.has(st)) {                         // wing blades: each lance knows what shares its hub
      // Armour simply lies over whatever it touches, like every other piece. (An automatic slit between a plate and the
      // ink under it was tried twice - as a ring, then along one edge - and dropped: it depended on the drawing order,
      // its side was a guess, and every plate cost a re-trace. A slit is cut by hand, Alt + draw along the plate's edge.)
      for (const c of evalBrush(brush, st, null, null, { join: [false, false], host: [0, 0], wing: wings.get(st) }).contours) out.push(c);
    } else if (st.kind === 'web') {                     // fills the pocket between two blades; drawn anywhere else it is a plain body stroke
      const fill = webFill(st, drawn);          // (a pocket hangs between drawn strokes, never off a grown piece)
      if (fill) out.push(fill);
      else if (brush) for (const c of evalBrush(brush, { ...st, kind: 'body' }, [false, false], [0, 0]).contours) out.push(c);
    } else if (CIRCUIT_EXTRA.includes(st.kind)) {          // pads, vias, rings and solid fills: ink plus the holes drilled in it
      if (!brush) continue;
      const r = evalBrush(brush, st, [false, false], [0, 0]);
      for (const c of r.contours) out.push(c);
      for (const c of r.holes) { cuts.push(c); drilled = true; }
    } else if (brush) carves.push({ at: orderOf.get(st), cut: evalBrush(brush, st, [false, false], [0, 0]).contours });
    stamp(orderOf.get(st));
  }
  meltContours(caps, out);                       // all Melt ink in the glyph flows together
  if (rimCaps.length) { const soft = []; meltContours(rimCaps, soft); if (soft.length) rims.push({ ink: soft, ...rimPen }); }      // (outlined strokes melt into each other before their edge is drawn)
  metaContours(blobs, out);
  rimContours(rims, out, input.budget || (quick ? 7e4 : 2e6));     // all Outline ink in the glyph is joined, then drawn as its edge
  stamp(-1);                                     // the ink that flows between strokes counts as there from the start
  // pieces: runs of outlines from one place in the drawing order, kept in the order they were made (carves rely on it)
  const pieces = [];
  for (let i = 0; i < out.length; i++) {
    const last = pieces[pieces.length - 1];
    if (last && last.order === ord[i]) last.contours.push(out[i]);
    else pieces.push({ order: ord[i], contours: [out[i]] });
  }
  const allCuts = carves.slice();
  if (cuts.length) allCuts.push({ at: Infinity, crisp: true, cut: cuts, hole: true });      // drilled holes: cut out of everything, after the carves
  return { pieces, cuts: allCuts, drilled };
}

// ----- The seed registry -----
// Every library of designs taken from a reference, in one place, by brush and style: the seeds chopped or traced out of
// the pictures (shapes, profiles), the structures read off close-ups and rebuilt as recipes (motifs), and the pieces a
// brush offers. The deck test (_test/seed-deck.test.js) and the Seed library (seedlib.js) both read this list, so a new
// library added here is checked and shown without touching either.
//   deal: the dealSeed / noteDealt name it is counted under (null: not dealt - used whole, or picked by hand)
//   use:  'dealt' (the deck deals it) | 'whole' (used as one piece) | 'picked' (you choose it) | 'unused' (saved, no brush uses it yet)
//   draw: how the library draws a thumbnail
// Ribcage Mixed's vertebra seeds as the Seed library shows them (the same four lobes, in the same order, that Mixed's
// engine deals as rib.vertebrae; cut from the loop reference by training-data/ribseeds/extract_vertebrae.py): the
// middle line foot (0, 0) to head, its width along it and its length, in body widths.
const RIB_VERT_SEEDS = [
    { pts: [[0, 0], [0.1427, 0.0038], [0.2775, 0.1427], [0.4203, 0.0636], [0.5554, 0.008], [0.6981, -0.0278], [0.8329, -0.0396], [0.9003, -0.0636]], w: [0.1334, 0.1312, 0.0584, 0.0916, 0.1, 0.098, 0.0874, 0.0524], len: 0.2627 },
    { pts: [[0, 0], [0.1418, 0], [0.2765, 0.0391], [0.4112, 0.0248], [0.5527, 0.0071], [0.6874, 0.0105], [0.8221, 0.0214], [0.8895, 0.0143]], w: [0.1584, 0.1584, 0.098, 0.0854, 0.1, 0.1146, 0.1084, 0.065], len: 0.294 },
    { pts: [[0, 0], [0.1354, 0.0647], [0.2711, -0.0553], [0.4002, -0.0307], [0.5359, 0.0062], [0.6651, 0.0062], [0.8005, 0.034], [0.8652, 0.0677]], w: [0.1334, 0.177, 0.0958, 0.0958, 0.075, 0.1376, 0.152, 0.0912], len: 0.3383 },
    { pts: [[0, 0], [0.1325, -0.1049], [0.265, -0.3259], [0.3975, -0.4584], [0.5299, -0.5686], [0.6624, -0.6184], [0.7949, -0.6958], [0.8612, -0.6789]], w: [0.1084, 0.148, 0.127, 0.127, 0.1354, 0.1166, 0.0874, 0.0524], len: 0.1887 },
  ];
const SEED_LIBS = (() => {
  const O = () => DATA.OUTLINE_SEEDS || {}, Rb = () => RSEEDS(), S = () => SIGSEEDS();
  const off = list => list.filter(mo => !(mo.wt > 0)).map(mo => mo.id);
  const L = (brush, style, id, title, draw, use, deal, get, about, extra) => ({ brush, style, id, title, draw, use, deal, get, about, ...(extra || {}) });
  const wingOpt = k => () => ((NODE_DEFS.wing && NODE_DEFS.wing.params[k] && NODE_DEFS.wing.params[k].options) || []).map(id => ({ id }));
  return [
    L('Outline sketch', 'F-055 reference', 'outline.holes', 'Holes', 'poly', 'dealt', 'outline.holes', () => O().holes || [], 'Holes cut into the ink mass'),
    L('Outline sketch', 'F-055 reference', 'outline.clusters', 'Hole clusters', 'multi', 'dealt', 'outline.clusters', () => O().clusters || [], 'Groups of holes taken together (a pair, a fan of three)'),
    L('Outline sketch', 'F-055 reference', 'outline.ends', 'Stroke ends', 'end', 'dealt', 'outline.ends', () => O().ends || [], 'Left / right edges every 0.1 bar widths from the tip; a stroke takes one it is long enough for'),
    L('Outline sketch', 'F-055 reference', 'outline.threads', 'Threads', 'thread', 'dealt', 'outline.threads', () => O().threads || [], 'Width of a fine thread along its length'),
    L('Outline sketch', 'F-055 reference', 'outline.bumps', 'Bumps', 'edge', 'dealt', 'outline.bumps', () => O().bumps || [], 'Lumps growing out of an edge (base on the dashed line)'),
    L('Outline sketch', 'F-055 reference', 'outline.notches', 'Notches', 'edge', 'dealt', 'outline.notches', () => O().notches || [], 'Notches running into an edge (mouth on the dashed line)'),
    L('Ribcage', 'Claws', 'rib.claws', 'Claws', 'claw', 'dealt', 'rib.claws', () => Rb().claws || [], 'Centre line and width, thick end at the left; one per rib'),
    L('Ribcage', 'Claws', 'rib.hooks', 'End hooks', 'claw', 'dealt', 'rib.hooks', () => Rb().hooks || [], "The reference's own end hooks: the tail end's, the left lobe's, and the long sickles of the fringe; the tail of a stroke ends in two or three"),
    L('Ribcage', 'Claws', 'rib.cells', 'Spine cells', 'poly', 'dealt', 'rib.cells', () => Rb().cells || [], 'Holes in the spine sponge'),
    L('Ribcage', 'Claws', 'rib.dots', 'Dots & flakes', 'poly', 'dealt', 'rib.dots', () => Rb().dots || [], 'Lumps, dots and flakes off the ragged edge'),
    L('Ribcage', 'Claws', 'rib.spine', 'Spine mass', 'mass', 'whole', null, () => Rb().spineMass || [], 'Stretches of the loop reference spine, unrolled along it (used whole)'),
    L('Ribcage', 'Mixed', 'rib.vertebrae', 'Vertebrae', 'claw', 'dealt', 'rib.vertebrae', () => RIB_VERT_SEEDS, "The reference's own spine lobes, foot at the left; Mixed stands one at every second rib place along the body's free edge"),
    L('Ribcage', 'Bands', 'rib.stripes', 'Stripes', 'poly', 'dealt', 'rib.stripes', () => Rb().stripes || [], 'The slanted bars across the band'),
    L('Ribcage', 'Bands', 'rib.streaks', 'Streaks', 'poly', 'unused', null, () => Rb().streaks || [], 'From the frayed start - saved, no brush uses them yet'),
    L('Ribcage', 'Bands', 'rib.lumps', 'Lumps', 'poly', 'unused', null, () => Rb().lumps || [], 'None saved'),
    L('Ribcage', 'Bands', 'rib.band', 'Band mass', 'mass', 'whole', null, () => Rb().bandMass ? [Rb().bandMass] : [], 'The whole band reference as ink, unrolled along its centre line (used whole)'),
    // Ribbed (the procedural ribcage): drawn by the brush on a sample stroke, each letter dealt one pair
    L('Ribcage', 'Ribbed', 'rib.pairs', 'Anatomy pairs', 'sample', 'dealt', 'rib.pairs', () => ribProc.pairs.map(r => ({ id: r[0], name: r[0] })), 'A column family with a rib family and their two seeds; each letter is dealt one, its strokes keep their own seeds', { sample: (s, i) => ribProc.sample('pair', i) }),
    L('Ribcage', 'Ribbed', 'rib.columns', 'Column families', 'sample', 'dealt', 'rib.columns', () => ribProc.families.columnFamilies.map(r => ({ id: r[0], name: r[0] })), 'The joint plates: width, windows, crests, shoulders (shown with the reference ribs)', { sample: (s, i) => ribProc.sample('col', i) }),
    L('Ribcage', 'Ribbed', 'rib.ribfams', 'Rib families', 'sample', 'dealt', 'rib.ribfams', () => ribProc.families.ribFamilies.map(r => ({ id: r[0], name: r[0] })), 'The ribs: reach, sweep, rake, blade width, side branches, splinters (shown on the reference plates)', { sample: (s, i) => ribProc.sample('rib', i) }),
    L('Cyber sigil', 'Blaydz', 'blade.needles', 'Needles', 'profile', 'dealt', 'blade.needles', () => S().blade.needles, "Straight blades of Blaydz's reference (sigil-ref), tip to the fork they grow from; a Blaydz stroke's free tip runs out like one (Precise or not)"),
    L('Cyber sigil', 'Blaydz', 'blade.horns', 'Horns', 'profile', 'dealt', 'blade.horns', () => S().blade.horns, "Curving blades of Blaydz's reference (sigil-ref); a curving Blaydz tip runs out like one"),
    L('Cyber sigil', 'Bramble & Spire', 'vine.needles', 'Spike needles', 'profile', 'dealt', 'vine.needles', () => S().vine.needles, 'Straight spikes traced on the vine, spire, crescent and sword pictures; one deck shared by Bramble and Spire'),
    L('Cyber sigil', 'Bramble & Spire', 'vine.horns', 'Spike horns', 'profile', 'dealt', 'vine.horns', () => S().vine.horns, 'Turning spikes from the same pictures, shared by Bramble and Spire'),
    L('Cyber sigil', 'Bramble & Spire', 'sigil.tapers', 'Designed tapers', 'profile', 'picked', null, () => ['leaf', 'blade', 'arc', 'curl'].map(id => ({ id, w: SIGIL_MEASURED[id] })), 'Width shapes drawn by eye where the picture could not be traced (curls, blades, leaves, arcs)'),
    L('Cyber sigil', 'Bramble', 'bramble.motifs', 'Structures', 'motif', 'dealt', 'bramble.motifs', () => SIGIL_MOTIFS, 'Read off close-ups of the vine reference; a letter works through all of them before repeating', { sty: 'bramble' }),
    L('Cyber sigil', 'Spire', 'spire.motifs', 'Structures', 'motif', 'dealt', 'spire.motifs', () => SPIRE_MOTIFS, 'Read off close-ups of the spire reference; a letter works through all of them before repeating', { sty: 'spire' }),
    L('Cyber sigil', 'Marble', 'marble.cells', 'Cell structures', 'marble', 'dealt', 'marble.cells', () => MARBLE_SEEDS, 'What a cell can carry (pebble: a plain cell)', { off: () => off(MARBLE_SEEDS) }),
    L('Cyber sigil', 'Marble', 'marble.strands', 'Strands', 'marble', 'dealt', 'marble.strands', () => MARBLE_STRANDS, 'What lives on the walls and in the open paper', { off: () => off(MARBLE_STRANDS) }),
    L('Cyber sigil', 'Marble', 'marble.threads', 'Threads', 'marble', 'dealt', 'marble.threads', () => MARBLE_THREADS, 'The kind each wall is drawn as (fixed by the wall, so both its cells agree)', { off: () => off(MARBLE_THREADS) }),
    L('Cyber sigil', 'Marble', 'marble.holes', 'Holes', 'marble', 'dealt', 'marble.holes', () => MARBLE_HOLES, 'Small holes cut into heavy ink', { off: () => off(MARBLE_HOLES) }),
    L('Wing blade', 'Pieces', 'wing.pieces', 'Lance, armour & parts', 'wing', 'picked', null, () => [{ id: '', name: 'Lance' }, { id: 'spike', name: 'Spike' }, { id: 'shard', name: 'Shard' }, { id: 'plate', name: 'Plate' }, { id: 'strut', name: 'Link' }, { id: 'joint', name: 'Hub' }, { id: 'panel', name: 'Armour' }], 'The pieces you draw with; fitted to the reference pictures by overlay tests', { piece: null }),
    L('Wing blade', 'Armour', 'wing.panel', 'Cuts', 'wing', 'picked', null, wingOpt('panel'), 'The cut an armour blade is drawn with', { piece: 'panel', param: 'panel' }),
    L('Wing blade', 'Lance', 'wing.tipStyle', 'Ends', 'wing', 'picked', null, wingOpt('tipStyle'), 'How a lance ends', { piece: '', param: 'tipStyle' }),
    L('Wing blade', 'Lance', 'wing.edge', 'Edges', 'wing', 'picked', null, wingOpt('edge'), 'A lance edge', { piece: '', param: 'edge' }),
  ];
})();

return { ENGINE_API, drawGlyph, snapInk, isSnapInk, SNAP, snapBrainOut, marbleInk, isMarble, MARBLE, MARBLE_SEEDS, MARBLE_STRANDS, MARBLE_HOLES, MARBLE_THREADS, wingNode, wingLayout, wingSnap, wingPick, wingMulti, wingStyleOf, wingCutFit, wingSeat, ironNode, ironPlansOf, ironLayout, ironFinish, ironMulti, circuitCorners, circuitNode, circuitDot, circuitDotPitch, circuitSkeleton, circuitRoute, circuitSnap, TUNE, NODE_DEFS, NODE_MENU, run, evalBrush, findJoins, linkStrokes, SIGIL_STYLES, SIGIL_MEASURED, SIGIL_MOTIFS, SPIRE_MOTIFS, sigilTemper, parseSigilSty, sigilGrowth, sigilShape, sigilRoles, GROW, meltContours, traceField, webFill, carveInk, prepareHeels, fieldFromImage, fitToInk, inkTaken, inkDepth, snapToInk, inkWidths, growToTips, metaContours, rimContours, ribInk, setQuick, setRibField, dealSeed, seedUse, noteDealt, favourLeastUsed, seedQuiet, SEED_LIBS, SEED_REFS: () => SIGSEEDS().refs, SIGIL_MEASURED, defaultBrushes, blankBrush, sanitizeBrush, paramsOf, processorOf, setProcessor, clearProcessors, processed, procSlot };
},
  /* ===== helpers (TGHelpers) ===== */
  helpers: function () {
'use strict';
const K = 0.5522847498;               // circle-to-bezier constant
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const arcSeg = (cx, cy, ax, ay, bx, by, r) =>
  ['C', cx + (ax + K * bx) * r, cy + (ay + K * by) * r, cx + (bx + K * ax) * r, cy + (by + K * ay) * r, cx + bx * r, cy + by * r];

function circleContour(cx, cy, r) {
  return [['M', cx, cy - r], arcSeg(cx, cy, 0, -1, 1, 0, r), arcSeg(cx, cy, 1, 0, 0, 1, r),
    arcSeg(cx, cy, 0, 1, -1, 0, r), arcSeg(cx, cy, -1, 0, 0, -1, r)];
}

// Closed loop through a list of points, smoothed with quadratic curves between midpoints.
function smoothLoop(pts) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]), out = [['M', m0[0], m0[1]]];
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = mid(p, pts[(i + 1) % n]);
    out.push(['Q', p[0], p[1], m[0], m[1]]);
  }
  return out;
}

// Variable-width stroke: one smooth outline around the centre line, round caps,
// and a disc wherever the line bends tighter than its own width (keeps tight turns solid).
function roundStroke(p, radius, out) {
  const n = p.length / 2, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1);
    let dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    dx /= l; dy /= l;
    const x = p[i * 2], y = p[i * 2 + 1], r = radius(i);
    L.push([x + dy * r, y - dx * r]);
    R.push([x - dy * r, y + dx * r]);
    if (i > 0 && i < n - 1) {
      const ax = x - p[i * 2 - 2], ay = y - p[i * 2 - 1], bx = p[i * 2 + 2] - x, by = p[i * 2 + 3] - y;
      const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
      if (la > 1e-6 && lb > 1e-6) {
        const turn = Math.acos(clamp((ax * bx + ay * by) / (la * lb), -1, 1));
        if (turn > 0.02 && (la + lb) / 2 / turn < r * 1.6) out.push(circleContour(x, y, r));
      }
    }
  }
  if (L.length < 2) return false;
  out.push(smoothLoop(L.concat(R.reverse())));
  out.push(circleContour(p[0], p[1], radius(0)), circleContour(p[n * 2 - 2], p[n * 2 - 1], radius(n - 1)));
  return true;
}

function polyArea(pts) {               // positive = clockwise on screen
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

return { clamp, circleContour, roundStroke, polyArea, smoothLoop };
}
};
