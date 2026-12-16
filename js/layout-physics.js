'use strict';
/* Radial seed layout and live force simulation */
/* ---------- layout / render (radial mindmap) ---------- */
const WD=[220,176,156];
const _mc={};let _mz=null;
function titleLines(t,w,fs){
  if(typeof document==='undefined'||!document.body){const cpl=Math.max(6,Math.floor((w-30)/(fs*.6)));return Math.min(3,Math.max(1,Math.ceil(t.length*1.15/cpl)))}
  const k=t+'|'+w+'|'+fs;if(_mc[k]!==undefined)return _mc[k];
  if(!_mz){_mz=document.createElement('div');_mz.style.cssText='position:absolute;left:-99999px;top:0;visibility:hidden;font-weight:700;line-height:1.2;word-break:break-word;';document.body.appendChild(_mz)}
  _mz.style.width=(w-30)+'px';_mz.style.fontSize=fs+'px';_mz.textContent=t;
  return _mc[k]=Math.min(3,Math.max(1,Math.round(_mz.scrollHeight/(fs*1.2))));
}
function sizeFor(id,d){const w=WD[Math.min(d,2)],fs=d===0?17:13,lines=titleLines(S.nodes[id].title,w,fs);return{w,h:Math.round(48+lines*fs*1.2)}}
const HUES=[258,212,330,12,188,285,232,350];
function tg(p,ang){const c=Math.cos(ang),s=Math.sin(ang),t=Math.min((p.w/2)/(Math.abs(c)||1e-6),(p.h/2)/(Math.abs(s)||1e-6));return[Math.round(p.w/2+c*t-11),Math.round(p.h/2+s*t-11)]}
const SPLAY=.16,GAP=22,FWD=50,ARC=.08,FIT=.55,PULL=.1,ITER=100;
/* ---------- physics layout (live force simulation) ----------
   Every visible node is a rectangular body. Forces:
   - spring  parent<->child, rest length measured between rectangle EDGES (so wide nodes get room)
   - charge  soft repulsion between every pair, heavier for nodes that carry big subtrees
   - collide hard rectangle separation, so nothing ever overlaps
   - branch  children are nudged to stay on the ray grandparent->parent, so branches grow outward like arms
   - gravity a faint pull to the centre so unrelated branches do not drift apart
   The root is pinned; dragging any node pins it while held and the rest of the map reacts. */
const PH={GAP:14,LINK:30,KL:.1,STR:.08,CH:4200,RANGE:380,GRAV:.003,DAMP:.6,DECAY:.024,MIN:.004,VMAX:40,EG:34,KE:.5,NM:10,KN:.5};
let P={},PS=null,alpha=0,raf=0,dragging=false,els={},edges={},togs={};
const reach=(a,b,c,s)=>Math.min(a/(Math.abs(c)||1e-6),b/(Math.abs(s)||1e-6));
function visList(){const out=[];(function w(id,d,par){out.push([id,d,par]);const n=S.nodes[id];if(!n.collapsed)n.children.forEach(c=>w(c,d+1,id))})(S.rootId,0,null);return out}
/* bring the body set in line with the visible tree: new nodes bloom out of their parent, removed ones vanish */
function syncSim(){
  if(!S.rootId){P={};PS=S;return}
  const fresh=PS!==S;if(fresh){P={};PS=S}
  const vis=visList(),seed=fresh?computeLayout():null,root=S.rootId,rootKids=S.nodes[root].children;
  const keep=new Set();let changed=false;
  vis.forEach(([id,d,par])=>{
    keep.add(id);const sz=sizeFor(id,d);let p=P[id];
    if(!p){
      let x=0,y=0;
      if(seed&&seed[id]){x=seed[id].x;y=seed[id].y}
      else if(par&&P[par]){
        const q=P[par],g=q.par?P[q.par]:null,sib=S.nodes[par].children,m=sib.length,i=sib.indexOf(id);
        let ux,uy;
        if(g){const dx=q.x-g.x,dy=q.y-g.y,L=Math.hypot(dx,dy)||1;ux=dx/L;uy=dy/L}
        else{const a=(i/Math.max(1,m))*Math.PI*2+Math.random()*.3;ux=Math.cos(a);uy=Math.sin(a)}
        const lat=(i-(m-1)/2)*26;
        x=q.x+ux*24-uy*lat+(Math.random()-.5)*4;y=q.y+uy*24+ux*lat+(Math.random()-.5)*4;
      }
      p=P[id]={x,y,vx:0,vy:0,fx:0,fy:0,w:sz.w,h:sz.h};changed=true;
    }
    if(Math.abs(p.w-sz.w)>1||Math.abs(p.h-sz.h)>1)changed=true;
    p.w=sz.w;p.h=sz.h;p.d=d;p.par=par;p.sub=1;p.fixed=d===0;
    if(d===0){p.hue=215;p.br=null}
    else if(d===1){p.hue=HUES[rootKids.indexOf(id)%HUES.length];p.br=id}
    else{p.hue=P[par].hue;p.br=P[par].br}
  });
  for(let i=vis.length-1;i>0;i--){const p=P[vis[i][0]];P[p.par].sub+=p.sub}
  for(const id in P)if(!keep.has(id)){delete P[id];changed=true}
  if(fresh){settle()}else if(changed)wake(.7);
}
/* run the simulation to rest without drawing (used for the first layout of a map) */
function settle(){alpha=1;for(let i=0;i<500&&alpha>PH.MIN;i++){step();alpha*=1-PH.DECAY}alpha=0;polish(120)}
function layout(){if(PS!==S)syncSim();return P}
/* closest points between segments p1-q1 and p2-q2; cross=true when they intersect */
function segGap(p1,q1,p2,q2){
  const d1x=q1.x-p1.x,d1y=q1.y-p1.y,d2x=q2.x-p2.x,d2y=q2.y-p2.y,rx=p1.x-p2.x,ry=p1.y-p2.y;
  const a=d1x*d1x+d1y*d1y,e=d2x*d2x+d2y*d2y,f=d2x*rx+d2y*ry,cl=x=>x<0?0:x>1?1:x;
  let s,t;
  if(a<1e-9&&e<1e-9){s=t=0}
  else if(a<1e-9){s=0;t=cl(f/e)}
  else{const c=d1x*rx+d1y*ry;
    if(e<1e-9){t=0;s=cl(-c/a)}
    else{const b=d1x*d2x+d1y*d2y,den=a*e-b*b;s=den>1e-9?cl((b*f-c*e)/den):0;t=(b*s+f)/e;
      if(t<0){t=0;s=cl(-c/a)}else if(t>1){t=1;s=cl((b-c)/a)}}}
  const ax=p1.x+d1x*s,ay=p1.y+d1y*s,bx=p2.x+d2x*t,by=p2.y+d2y*t;
  const o=(ux,uy,vx,vy,wx,wy)=>(vx-ux)*(wy-uy)-(vy-uy)*(wx-ux);
  const cross=o(p1.x,p1.y,q1.x,q1.y,p2.x,p2.y)*o(p1.x,p1.y,q1.x,q1.y,q2.x,q2.y)<0&&o(p2.x,p2.y,q2.x,q2.y,p1.x,p1.y)*o(p2.x,p2.y,q2.x,q2.y,q1.x,q1.y)<0;
  return{d:cross?0:Math.hypot(ax-bx,ay-by),ax,ay,bx,by,t:s,u:t,cross};
}
const movable=q=>!q.fixed&&!q.held;
/* hard constraints, solved by moving bodies directly (so they hold even when the simulation has cooled):
   1. boxes never overlap   2. paths never cross and keep EG apart   3. a path never runs through an unrelated box */
function project(A,E,k){
  const N=A.length;
  for(let i=0;i<N;i++){const a=A[i];
    for(let j=i+1;j<N;j++){const b=A[j];
      const dx=b.x-a.x,dy=b.y-a.y,ex=Math.abs(dx)-(a.w+b.w)/2-PH.GAP,ey=Math.abs(dy)-(a.h+b.h)/2-PH.GAP;
      if(ex>=0||ey>=0)continue;
      const wa=movable(a)?1:0,wb=movable(b)?1:0,ws=wa+wb;if(!ws)continue;
      if(ex>ey){const m=-ex*.5*(dx>=0?1:-1);a.x-=m*2*wa/ws;b.x+=m*2*wb/ws}
      else{const m=-ey*.5*(dy>=0?1:-1);a.y-=m*2*wa/ws;b.y+=m*2*wb/ws}
    }
  }
  const G=PH.EG;
  for(let i=0;i<E.length;i++){const c1=E[i],p1=P[c1.par];
    for(let j=i+1;j<E.length;j++){const c2=E[j],p2=P[c2.par];
      if(c1===p2||p1===c2||p1===p2)continue;
      if(Math.max(p1.x,c1.x)+G<Math.min(p2.x,c2.x)||Math.max(p2.x,c2.x)+G<Math.min(p1.x,c1.x)||Math.max(p1.y,c1.y)+G<Math.min(p2.y,c2.y)||Math.max(p2.y,c2.y)+G<Math.min(p1.y,c1.y))continue;
      const r=segGap(p1,c1,p2,c2);if(r.d>=G)continue;
      let dx=r.bx-r.ax,dy=r.by-r.ay,dl=Math.hypot(dx,dy);
      if(r.cross||dl<1e-3){dx=(p2.x+c2.x-p1.x-c1.x)/2;dy=(p2.y+c2.y-p1.y-c1.y)/2;dl=Math.hypot(dx,dy)||1}
      dx/=dl;dy/=dl;const m=(G-r.d+(r.cross?G:0))*k;
      const mv=(q,w,sg)=>{if(movable(q)){q.x+=sg*dx*m*w;q.y+=sg*dy*m*w}};
      mv(p1,1-r.t,-1);mv(c1,r.t,-1);mv(p2,1-r.u,1);mv(c2,r.u,1);
    }
  }
  for(let i=0;i<E.length;i++){const c1=E[i],p1=P[c1.par];
    const sx=c1.x-p1.x,sy=c1.y-p1.y,sl=Math.hypot(sx,sy)||1,nx=-sy/sl,ny=sx/sl;
    for(let q=0;q<N;q++){const n=A[q];if(n===c1||n===p1)continue;
      const hx=n.w/2+PH.NM,hy=n.h/2+PH.NM,ax=p1.x-n.x,ay=p1.y-n.y,dx=c1.x-p1.x,dy=c1.y-p1.y;
      let t0=0,t1=1,ok=true;
      for(const[pp,qq]of[[-dx,ax+hx],[dx,hx-ax],[-dy,ay+hy],[dy,hy-ay]]){
        if(Math.abs(pp)<1e-9){if(qq<0){ok=false;break}}
        else{const r=qq/pp;if(pp<0){if(r>t1){ok=false;break}if(r>t0)t0=r}else{if(r<t0){ok=false;break}if(r<t1)t1=r}}}
      if(!ok||t0>t1)continue;
      const sg=(n.x-p1.x)*nx+(n.y-p1.y)*ny,side=sg>=0?1:-1,need=hx*Math.abs(nx)+hy*Math.abs(ny)-Math.abs(sg)+4,m=need*k;
      const tt=Math.max(0,Math.min(1,((n.x-p1.x)*sx+(n.y-p1.y)*sy)/(sl*sl)));
      if(movable(n)){n.x+=nx*side*m*.7;n.y+=ny*side*m*.7}
      if(movable(p1)){p1.x-=nx*side*m*.3*(1-tt);p1.y-=ny*side*m*.3*(1-tt)}
      if(movable(c1)){c1.x-=nx*side*m*.3*tt;c1.y-=ny*side*m*.3*tt}
    }
  }
}
/* final tidy once the map is at rest: only the hard constraints, no springs pulling things back into a tangle */
function hitsRect(p,c,n,m){
  const hx=n.w/2+m,hy=n.h/2+m,ax=p.x-n.x,ay=p.y-n.y,dx=c.x-p.x,dy=c.y-p.y;let t0=0,t1=1;
  for(const[pp,qq]of[[-dx,ax+hx],[dx,hx-ax],[-dy,ay+hy],[dy,hy-ay]]){
    if(Math.abs(pp)<1e-9){if(qq<0)return false}
    else{const r=qq/pp;if(pp<0){if(r>t1)return false;if(r>t0)t0=r}else{if(r<t0)return false;if(r<t1)t1=r}}}
  return t0<=t1;
}
/* every node that is part of a real violation: overlapping boxes, crossing paths, a path through a box */
function broken(A,E){
  const bad=new Set();
  for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++){const a=A[i],b=A[j];
    if(Math.abs(b.x-a.x)<(a.w+b.w)/2-1&&Math.abs(b.y-a.y)<(a.h+b.h)/2-1){bad.add(a);bad.add(b)}}
  for(let i=0;i<E.length;i++){const c1=E[i],p1=P[c1.par];
    for(let j=i+1;j<E.length;j++){const c2=E[j],p2=P[c2.par];
      if(c1===p2||p1===c2||p1===p2)continue;
      if(segGap(p1,c1,p2,c2).cross){bad.add(c1);bad.add(p1);bad.add(c2);bad.add(p2)}}
    for(const n of A){if(n===c1||n===p1)continue;if(hitsRect(p1,c1,n,0)){bad.add(n);bad.add(c1);bad.add(p1)}}}
  return bad;
}
/* final tidy once the map is at rest: only the hard constraints, no springs pulling things back into a tangle.
   If a genuine tangle is left (a node dropped across other branches), jiggle just the offenders and let it relax again. */
function polish(n){
  const A=Object.values(P),E=A.filter(c=>c.par!=null),a0=alpha;
  for(let round=0;round<10;round++){
    for(let i=0;i<n;i++)project(A,E,.5);
    const bad=broken(A,E);if(!bad.size)break;
    for(const p of bad)if(movable(p)){p.x+=(Math.random()-.5)*90;p.y+=(Math.random()-.5)*90}
    alpha=.3;for(let i=0;i<30;i++){step();alpha*=.97}
    for(const p of A){p.vx=p.vy=0}
  }
  for(let i=0;i<n;i++)project(A,E,.5);
  alpha=a0;
}
function step(){
  const A=Object.values(P),N=A.length,a=alpha,E=A.filter(c=>c.par!=null);
  for(let i=0;i<N;i++){A[i].fx=0;A[i].fy=0}
  for(let i=0;i<E.length;i++){
    const c=E[i],p=P[c.par];let dx=c.x-p.x,dy=c.y-p.y;const dist=Math.hypot(dx,dy)||.01,ux=dx/dist,uy=dy/dist;
    const link=PH.LINK+(c.d===1?Math.min(150,12*Math.sqrt(c.sub)):Math.min(36,3*Math.sqrt(c.sub)));
    const rest=reach(p.w/2,p.h/2,ux,uy)+reach(c.w/2,c.h/2,ux,uy)+link;
    const f=(dist-rest)*PH.KL;
    c.fx-=ux*f;c.fy-=uy*f;p.fx+=ux*f*.5;p.fy+=uy*f*.5;
    if(p.par!=null){ /* keep the arm straight: damp sideways drift relative to the grandparent->parent ray */
      const g=P[p.par],gx=p.x-g.x,gy=p.y-g.y,gl=Math.hypot(gx,gy)||1,nx=-gy/gl,ny=gx/gl;
      const lat=(c.x-p.x)*nx+(c.y-p.y)*ny;c.fx-=nx*lat*PH.STR;c.fy-=ny*lat*PH.STR;
    }
  }
  for(let i=0;i<N;i++){const A_=A[i];
    for(let j=i+1;j<N;j++){const B=A_&&A[j];
      const dx=B.x-A_.x,dy=B.y-A_.y;
      const ex=Math.abs(dx)-(A_.w+B.w)/2-PH.GAP,ey=Math.abs(dy)-(A_.h+B.h)/2-PH.GAP;
      if(ex<0&&ey<0)continue;
      const gap=Math.hypot(Math.max(ex,0),Math.max(ey,0));if(gap>PH.RANGE)continue;
      const dl=Math.hypot(dx,dy)||.01,f=PH.CH*(1+.35*Math.sqrt(A_.sub))*(1+.35*Math.sqrt(B.sub))/(gap*gap+900);
      const fx=dx/dl*f,fy=dy/dl*f;A_.fx-=fx;A_.fy-=fy;B.fx+=fx;B.fy+=fy;
    }
  }
  for(let i=0;i<N;i++){const p=A[i];
    if(p.fixed||p.held){p.vx=p.vy=0;continue}
    p.fx-=p.x*PH.GRAV;p.fy-=p.y*PH.GRAV;
    p.vx=Math.max(-PH.VMAX,Math.min(PH.VMAX,(p.vx+p.fx*a)*PH.DAMP));p.vy=Math.max(-PH.VMAX,Math.min(PH.VMAX,(p.vy+p.fy*a)*PH.DAMP));
    p.x+=p.vx;p.y+=p.vy;
  }
  project(A,E,.35);project(A,E,.35);
}
function wake(a){alpha=Math.max(alpha,a==null?.7:a);if(!raf&&typeof requestAnimationFrame!=='undefined')raf=requestAnimationFrame(frame)}
function frame(){
  raf=0;if(dragging)alpha=Math.max(alpha,.3);
  step();paint();if(typeof autoFit!=='undefined'&&autoFit&&!dragging)follow();
  alpha*=1-PH.DECAY;
  if(alpha>PH.MIN||dragging)raf=requestAnimationFrame(frame);
  else{alpha=0;polish(60);paint();if(autoFit&&!dragging)fit()}
}
function paint(){
  for(const id in els){const p=P[id];if(!p)continue;const el=els[id];
    el.style.left=(p.x-p.w/2)+'px';el.style.top=(p.y-p.h/2)+'px';
    const t=togs[id];if(t){const ta=p.par!=null?Math.atan2(p.y-P[p.par].y,p.x-P[p.par].x):Math.PI/2,g=tg(p,ta);t.style.left=g[0]+'px';t.style.top=g[1]+'px'}
  }
  for(const id in edges){const q=P[id],p=q&&P[q.par];if(!p)continue;
    const dx=q.x-p.x,dy=q.y-p.y,dist=Math.hypot(dx,dy)||1,vx=dx/dist,vy=dy/dist;
    /* leave the parent mostly along the straight line, only lightly bent toward the arm direction, so a curve never wanders far from the chord the physics keeps clear */
    let ux=vx,uy=vy;if(p.par!=null){const g=P[p.par],gx=p.x-g.x,gy=p.y-g.y,gl=Math.hypot(gx,gy)||1,bx=.25*gx/gl+.75*vx,by=.25*gy/gl+.75*vy,bl=Math.hypot(bx,by)||1;ux=bx/bl;uy=by/bl}
    edges[id].setAttribute('d',`M${p.x},${p.y} C${p.x+ux*dist*.36},${p.y+uy*dist*.36} ${q.x-vx*dist*.36},${q.y-vy*dist*.36} ${q.x},${q.y}`);
  }
}
function fitBox(){
  const pos=layout();let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const p of Object.values(pos)){x0=Math.min(x0,p.x-p.w/2);y0=Math.min(y0,p.y-p.h/2);x1=Math.max(x1,p.x+p.w/2);y1=Math.max(y1,p.y+p.h/2)}
  const r=vp.getBoundingClientRect(),pad=80,W=x1-x0,H=y1-y0;
  const k=Math.max(.03,Math.min(1.1,(r.width-pad)/W,(r.height-pad)/H));
  return{k,x:r.width/2-(x0+W/2)*k,y:r.height/2-(y0+H/2)*k};
}
/* ease the camera toward the fitted view while the map is still moving */
function follow(){const t=fitBox(),e=.14;view.k+=(t.k-view.k)*e;view.x+=(t.x-view.x)*e;view.y+=(t.y-view.y)*e;applyView()}
/* seed layout: the old radial placement, used only to give a new map a sensible starting arrangement */
function computeLayout(){
  const pos={},TAU=Math.PI*2,root=S.rootId;
  const kidsOf=id=>{const n=S.nodes[id];return n.collapsed?[]:n.children};
  const size={},dep={};
  (function sz(id,d){dep[id]=d;size[id]=sizeFor(id,d);kidsOf(id).forEach(k=>sz(k,d+1))})(root,0);
  const re=(a,b,c,s)=>Math.min(a/(Math.abs(c)||1e-6),b/(Math.abs(s)||1e-6));
  const est={};
  (function e(id){let s=0;kidsOf(id).forEach(c=>s+=e(c));est[id]=Math.max((size[id].w+size[id].h)/2+GAP,s);return est[id]})(root);
  const th={},hue={},sec={},k0=kidsOf(root),tot=k0.reduce((s,c)=>s+est[c],0);
  th[root]=0;
  let a0=k0.length?-TAU*est[k0[0]]/tot/2:0;
  k0.forEach((k,i)=>{const sp=TAU*est[k]/tot;th[k]=a0+sp/2;sec[k]=sp;hue[k]=HUES[i%HUES.length];a0+=sp});
  (function dir(id){const k=kidsOf(id),m=k.length,sp=Math.min(SPLAY,.7/Math.max(1,m-1));
    k.forEach((c,i)=>{if(id!==root){th[c]=th[id]+(i-(m-1)/2)*sp;hue[c]=hue[id]}dir(c)})})(root);
  const room={};
  (function rm(id,pth){const k=kidsOf(id);let s=0;const pt=dep[id]===1?th[id]:pth;k.forEach(c=>s+=rm(c,th[id]));
    const c0=Math.cos(pt),s0=Math.sin(pt);room[id]=Math.max(2*(size[id].w/2*Math.abs(s0)+size[id].h/2*Math.abs(c0))+GAP,s);return room[id]})(root,0);
  const rs=size[root];pos[root]={x:0,y:0,w:rs.w,h:rs.h,hue:215,ang:Math.PI,d:0,r:0};
  const ids=[root];
  const put=(x,id)=>{pos[id]={x:x[0],y:x[1],w:size[id].w,h:size[id].h,hue:hue[id],ang:th[id],d:dep[id],r:Math.hypot(x[0],x[1])};ids.push(id)};
  k0.forEach(k=>{
    const c=Math.cos(th[k]),s=Math.sin(th[k]);
    const rmin=re(rs.w/2,rs.h/2,c,s)+re(size[k].w/2,size[k].h/2,c,s)+FWD;
    const hand=kidsOf(k).reduce((t,x)=>t+room[x],0);
    const r=Math.max(rmin,hand*FIT/sec[k]-200);
    put([r*c,r*s],k);
  });
  const placeKids=id=>{const k=kidsOf(id);if(!k.length)return;
    const P=pos[id],c=Math.cos(th[id]),s=Math.sin(th[id]);let R=0;k.forEach(x=>R+=room[x]);let lat=-R/2;
    k.forEach(x=>{const m=lat+room[x]/2;lat+=room[x];const t=R>0?(m+R/2)/R:.5;
      const f=re(P.w/2,P.h/2,c,s)+re(size[x].w/2,size[x].h/2,c,s)+FWD+Math.min(70,ARC*R)*(1-(2*t-1)*(2*t-1));
      put([P.x+c*f-s*m,P.y+s*f+c*m],x);placeKids(x)})};
  k0.forEach(placeKids);
  const N=ids.length,X=new Float64Array(N),Y=new Float64Array(N),X0=new Float64Array(N),Y0=new Float64Array(N),A=new Float64Array(N),B=new Float64Array(N);
  ids.forEach((id,i)=>{const p=pos[id];X[i]=X0[i]=p.x;Y[i]=Y0[i]=p.y;A[i]=p.w/2+GAP/2;B[i]=p.h/2+GAP/2});
  const separate=()=>{let moved=false;
    for(let i=0;i<N;i++)for(let j=i+1;j<N;j++){
      const dx=X[j]-X[i],ox=A[i]+A[j]-Math.abs(dx);if(ox<=0)continue;
      const dy=Y[j]-Y[i],oy=B[i]+B[j]-Math.abs(dy);if(oy<=0)continue;
      const wi=i===0?0:.5,wj=i===0?1:.5;
      if(ox<oy){const m=(dx>=0?1:-1)*ox;X[i]-=m*wi;X[j]+=m*wj}else{const m=(dy>=0?1:-1)*oy;Y[i]-=m*wi;Y[j]+=m*wj}
      moved=true}
    return moved};
  for(let it=0;it<ITER;it++){separate();const k=PULL*(1-it/ITER);for(let i=1;i<N;i++){X[i]+=(X0[i]-X[i])*k;Y[i]+=(Y0[i]-Y[i])*k}}
  for(let it=0;it<500&&separate();it++);
  ids.forEach((id,i)=>{const p=pos[id];p.x=X[i];p.y=Y[i];p.r=Math.hypot(p.x,p.y)});
  return pos;
}
