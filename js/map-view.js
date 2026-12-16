'use strict';
/* Map rendering, fit, pan/zoom/drag */
const vp=$('#vp'),world=$('#world');
function applyView(){world.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.k})`}
function render(){
  world.innerHTML='';els={};edges={};togs={};
  if(!S.rootId)return;
  syncSim();const pos=P;const NS='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(NS,'svg');svg.setAttribute('width',1);svg.setAttribute('height',1);
  for(const id in pos){const n=S.nodes[id];if(n.collapsed)continue;const p=pos[id];
    for(const k of n.children){const q=pos[k];if(!q)continue;
      const dx=q.x-p.x,dy=q.y-p.y,dist=Math.hypot(dx,dy)||1;
      const ux=id===S.rootId?dx/dist:Math.cos(p.ang),uy=id===S.rootId?dy/dist:Math.sin(p.ang);
      const path=document.createElementNS(NS,'path');
      path.setAttribute('d',`M${p.x},${p.y} C${p.x+ux*dist*.5},${p.y+uy*dist*.5} ${q.x-Math.cos(q.ang)*dist*.4},${q.y-Math.sin(q.ang)*dist*.4} ${q.x},${q.y}`);
      path.setAttribute('fill','none');path.setAttribute('stroke',`hsl(${q.hue} 70% 58%)`);path.setAttribute('stroke-opacity',sel&&S.nodes[sel]&&id!==sel?'.1':'.9');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-width',q.d===1?8:q.d===2?5:3);
      edges[k]=path;svg.appendChild(path)}}
  world.appendChild(svg);
  const recIds=new Set(recs.map(r=>r.id));
  const focus=sel&&S.nodes[sel]?new Set([sel,...S.nodes[sel].children]):null;
  for(const id in pos){const n=S.nodes[id],p=pos[id];
    const meta=[];if(n.difficulty)meta.push({beginner:'Beg',intermediate:'Int',advanced:'Adv'}[n.difficulty]);if(n.hours)meta.push(n.hours+'h');
    const hasKids=n.children.length>0,pc=hasKids?pct(id):null;if(pc!==null)meta.push(pc+'%');
    const ta=p.par!=null?Math.atan2(p.y-P[p.par].y,p.x-P[p.par].x):Math.PI/2;
    const el=h('div',{class:`node d${Math.min(p.d,2)} ${n.status}`+(sel===id?' sel':'')+(recIds.has(id)?' rec':'')+(busy.has(id)?' busy':'')+(focus&&!focus.has(id)?' dim':''),style:`left:${p.x-p.w/2}px;top:${p.y-p.h/2}px;width:${p.w}px;height:${p.h}px;--bh:${p.hue}`,title:n.title+(n.desc?'\n'+n.desc:''),'data-id':id},
      h('div',{class:'t'},n.title),meta.length?h('div',{class:'m'},meta.join(' · ')):null,
      pc!==null?h('div',{class:'bar'},h('i',{style:`width:${pc}%`})):null,
      n.status!=='todo'?h('span',{class:'st'},n.status==='done'?'✓':'…'):null,
      hasKids?h('button',{class:'tog',style:`left:${tg(p,ta)[0]}px;top:${tg(p,ta)[1]}px`,title:n.collapsed?'Expand':'Collapse',onclick:e=>{e.stopPropagation();toggleCollapse(id)},onpointerdown:e=>e.stopPropagation(),ondblclick:e=>e.stopPropagation()},n.collapsed?'+'+countDesc(id):'−'):null);
    el.addEventListener('contextmenu',e=>openMenu(e,id));
    els[id]=el;togs[id]=el.querySelector('.tog');
    world.appendChild(el);
  }
  paint();
  if(autoFit){if(alpha>PH.MIN)applyView();else fit()}else applyView();
}
const countDesc=id=>descendants(id).length-1;
function toggleCollapse(id){S.nodes[id].collapsed=!S.nodes[id].collapsed;refresh()}
function fit(){if(!S.rootId)return;Object.assign(view,fitBox());applyView()}
function centerOn(id,xFrac=.5){
  if(autoFit){if(alpha<=PH.MIN)fit();return}
  const p=layout()[id];if(!p)return;const r=vp.getBoundingClientRect();
  view.x=r.width*xFrac-p.x*view.k;view.y=r.height/2-p.y*view.k;world.classList.add('anim');applyView();setTimeout(()=>world.classList.remove('anim'),320)
}
/* keep the map framed while the map box resizes (hover-grow, window resize) */

new ResizeObserver(()=>{
  const r=vp.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h)return;
  if(S.rootId&&lastVW&&lastVH&&(Math.abs(w-lastVW)>.5||Math.abs(h-lastVH)>.5)){
    if(mode!=='page'&&autoFit)fit();
    else{
      /* keep zoom; keep the same world point at the centre of the resized box */
      const wx=(lastVW/2-view.x)/view.k,wy=(lastVH/2-view.y)/view.k;
      view.x=w/2-wx*view.k;view.y=h/2-wy*view.k;applyView();
    }
  }
  lastVW=w;lastVH=h;
}).observe(vp);

/* pan / zoom / blob drag */
let drag=null,lastClick={id:null,t:0},pressT=0;

function endDrag(e){
  clearTimeout(pressT);
  if(!drag)return;const d=drag;drag=null;vp.classList.remove('panning');
  if(d.node&&P[d.node]&&P[d.node].held){P[d.node].held=false;dragging=false;wake(.4)}
  try{if(e&&e.pointerId!=null)vp.releasePointerCapture(e.pointerId)}catch{}
  if(e&&e.type==='pointerup'&&!d.moved){
    const id=d.node;
    const now=Date.now();

    if(id&&S.nodes[id]){
      if(lastClick.id===id&&now-lastClick.t<350&&S.nodes[id].children.length){lastClick={id:null,t:0};toggleCollapse(id)}
      else{lastClick={id,t:now};select(id);if(mode!=='page')setMode('page')}
    }
    else if(!id&&sel){sel=null;render();renderPanel()}/* empty map: nothing in focus, in the full map and beside the sidebar alike */
  }
}

vp.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  if(e.target.closest('.tog,#recs,button'))return;
  e.preventDefault();closeMenu();
  const ae=document.activeElement;if(ae&&ae!==document.body&&ae.blur)ae.blur();
  const nd=e.target.closest('.node');
  drag={x:e.clientX,y:e.clientY,vx:view.x,vy:view.y,moved:false,node:nd?nd.dataset.id:null,pid:e.pointerId};
  if(nd&&P[nd.dataset.id]){const r=vp.getBoundingClientRect(),q=P[nd.dataset.id];drag.ox=q.x-(e.clientX-r.left-view.x)/view.k;drag.oy=q.y-(e.clientY-r.top-view.y)/view.k}
  /* touch has no right-click: long-press a node to open its action menu */
  clearTimeout(pressT);
  if(e.pointerType==='touch'&&drag.node){const d=drag;pressT=setTimeout(()=>{
    if(drag===d&&!d.moved&&S.nodes[d.node]){drag=null;vp.classList.remove('panning');openMenu({clientX:d.x,clientY:d.y,preventDefault(){},stopPropagation(){}},d.node)}},550)}
});

vp.addEventListener('pointermove',e=>{
  if(!drag)return;
  if(!(e.buttons&1)){endDrag(e);return}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved){if(Math.abs(dx)+Math.abs(dy)<5)return;drag.moved=true;clearTimeout(pressT);autoFit=false;vp.classList.add('panning');try{vp.setPointerCapture(drag.pid)}catch{}}
  if(drag.node&&P[drag.node]&&drag.ox!==undefined){ /* drag a node: pin it to the pointer, the rest of the map reacts */
    const r=vp.getBoundingClientRect(),q=P[drag.node];
    q.x=drag.ox+(e.clientX-r.left-view.x)/view.k;q.y=drag.oy+(e.clientY-r.top-view.y)/view.k;q.held=true;dragging=true;wake(.35);return}
  view.x=drag.vx+dx;view.y=drag.vy+dy;applyView();
});


vp.addEventListener('pointerup',endDrag);
vp.addEventListener('pointercancel',endDrag);
vp.addEventListener('lostpointercapture',endDrag);
window.addEventListener('blur',()=>endDrag(null));
vp.addEventListener('dragstart',e=>e.preventDefault());
vp.addEventListener('selectstart',e=>e.preventDefault());
vp.addEventListener('wheel',e=>{e.preventDefault();autoFit=false;const k0=view.k,k=Math.min(2.2,Math.max(.03,k0*Math.exp(-e.deltaY*.0015)));const r=vp.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;view.x=mx-(mx-view.x)*(k/k0);view.y=my-(my-view.y)*(k/k0);view.k=k;applyView()},{passive:false});
