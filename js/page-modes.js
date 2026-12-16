'use strict';
/* Map / page sidebar layout modes, divider, stowing */
/* ---------- page / floating-map modes ---------- */
let mode='map',autoFit=true,lastVW=0,lastVH=0;
let divDrag=null,sideW=null,mapStowed=false,stowedPage=null;
const vpTop=()=>0;
/* world point currently at the centre of the visible map box (uses the current mode's top inset) */
function viewCenterWorld(){const r=vp.getBoundingClientRect(),t=vpTop();return{x:(r.width/2-view.x)/view.k,y:(t+(r.height-t)/2-view.y)/view.k}}
/* put a world point at the centre of the visible map box, keeping the zoom */
function placeWorldCenter(c){const r=vp.getBoundingClientRect(),t=vpTop();view.x=r.width/2-c.x*view.k;view.y=t+(r.height-t)/2-c.y*view.k;applyView()}

/* ---------- page sidebar ----------
   Two layouts of the same main area:
   'map'  = the map fills the window
   'page' = the map is on the left, the page sidebar is on the right, a divider sets the split */
const SIDE_MIN=260;
function setSideW(px){
  const mw=$('main').getBoundingClientRect().width;
  const min=Math.min(SIDE_MIN,mw*.5),max=Math.max(min,mw-200);
  sideW=Math.round(Math.max(min,Math.min(max,px)));
  document.documentElement.style.setProperty('--side',sideW+'px');
}
function setClasses(){
  document.body.classList.toggle('pagemode',mode==='page');
  document.body.classList.toggle('mapmode',mode==='map');
  document.body.classList.toggle('mapstowed',mode==='page'&&mapStowed);
}
function syncChrome(){
  const n=S.nodes[sel];
  const b=$('#openPage');b.classList.toggle('show',!!n&&mode==='map');b.textContent=n?'📄 Open “'+n.title+'” ›':'';
  renderStows();syncQuick();
}
function setMode(m){
  if(m===mode)return;
  if(m==='page'){
    if(!S.rootId)return;if(!S.nodes[sel])sel=S.rootId;
    if(sideW==null)setSideW($('main').getBoundingClientRect().width*.6);
  }
  if(m==='map')mapStowed=false;
  if(m==='map'&&teacher.open){teacher.anchor=null;teacher.open=false}/* the full chat lives in the sidebar: when that closes, the blob takes over */
  if(m==='page')stowedPage=null;
  mode=m;setClasses();renderPanel();
  /* the map box changes width; the ResizeObserver keeps its zoom and centre */
}
/* stowing: a window collapses into a chip in the top bar; the last open window cannot be stowed */
function stowPage(){if(mode!=='page'||mapStowed||!S.nodes[sel])return;stowedPage=sel;setMode('map')}
function restorePage(){const id=stowedPage;if(!S.nodes[id])return;setMode('page');select(id)}
function stowMap(on){
  if(on&&(mode!=='page'))return;
  mapStowed=!!on;setClasses();renderPanel();
}
function renderStows(){
  const box=$('#stows');if(!box)return;
  if(stowedPage&&!S.nodes[stowedPage])stowedPage=null;
  const kids=[];
  const chip=(label,title,fn)=>kids.push(h('button',{title,onclick:fn},label));
  if(mode==='page'){
    if(mapStowed)chip('⤢ 🗺 Map','Restore the map (split view)',()=>stowMap(false));
    else chip('⤓ 🗺 Map','Stow the map into the top bar',()=>stowMap(true));
    if(!mapStowed&&S.nodes[sel])chip('⤓ 📄 '+S.nodes[sel].title,'Stow this page into the top bar',stowPage);
  }else if(stowedPage)chip('⤢ 📄 '+S.nodes[stowedPage].title,'Restore this page',restorePage);
  box.replaceChildren(...kids);
}
function toMapNow(){
  if(mode==='map')return;
  document.body.classList.add('noanim');mode='map';setClasses();autoFit=true;
  requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.remove('noanim')));
}
$('#openPage').onclick=()=>setMode('page');
$('#sideClose').onclick=()=>setMode('map');
/* divider between the map and the sidebar */
const divider=$('#divider');
divider.addEventListener('pointerdown',e=>{
  if(e.button!==0||mode!=='page')return;
  e.preventDefault();divDrag=e.pointerId;document.body.classList.add('resizing');
  try{divider.setPointerCapture(e.pointerId)}catch{}
});
divider.addEventListener('pointermove',e=>{
  if(divDrag==null)return;
  setSideW($('main').getBoundingClientRect().right-e.clientX);
});
const endDivDrag=()=>{if(divDrag==null)return;divDrag=null;document.body.classList.remove('resizing')};
divider.addEventListener('pointerup',endDivDrag);
divider.addEventListener('pointercancel',endDivDrag);
window.addEventListener('resize',()=>{if(sideW!=null)setSideW(sideW)});
