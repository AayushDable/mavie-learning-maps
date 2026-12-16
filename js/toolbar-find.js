'use strict';
/* Toolbar buttons, keyboard shortcuts, find */
/* ---------- toolbar ---------- */
$('#bNewChat').onclick=()=>newChat();
$('#bRelayout').onclick=()=>{PS=null;autoFit=true;render();fit()};
$('#bUndo').onclick=undo;$('#bFit').onclick=()=>{autoFit=true;fit()};
$('#bNew').onclick=()=>{if(S.rootId&&!confirm('Start a new map? Save the current one first if you want to keep it.'))return;$('#start').classList.remove('hidden');$('#inSubject').focus()};
$('#pathCtx').checked=cfg.pathCtx;$('#pathCtx').onchange=e=>{cfg.pathCtx=e.target.checked;saveCfg()};
document.addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase(),typing=tag==='input'||tag==='textarea'||tag==='select';
  if(e.key==='Escape'){
    closeMenu();$('#dd').classList.remove('open');
    const lb=document.querySelector('.lb');
    if(lb)lb.remove();
    else if(!$('#settings').classList.contains('hidden'))closeSettings();
    else{const ov=[...document.querySelectorAll('.overlay')].filter(o=>o.id!=='start'&&o.id!=='settings').pop();if(ov)ov.remove()}
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openFind();return}
  if(typing)return;
  const overlayOpen=!!document.querySelector('.overlay:not(.hidden)');
  if(overlayOpen)return;
  if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(mode==='map'){if(S.nodes[sel])setMode('page')}else setMode('map')}
  if(e.key==='/'&&S.rootId){e.preventDefault();openFind()}
  if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&S.rootId){autoFit=true;fit()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}
  /* deleting is only a map-view shortcut, so it can never fire while reading a lesson */
  if((e.key==='Delete'||e.key==='Backspace')&&mode==='map'&&sel&&S.nodes[sel])deleteNode(sel);
});

/* ---------- find a topic (/ or Ctrl+K) ---------- */
function openFind(){
  if(!S.rootId||document.querySelector('.findov'))return;
  const inp=h('input',{type:'text',placeholder:'Type to search titles, descriptions and notes…',autocomplete:'off'});
  const list=h('div',{class:'findlist'});
  const ov=h('div',{class:'overlay findov',onclick:e=>{if(e.target===ov)ov.remove()}},h('div',{class:'card'},h('h1',{},'🔍 Find a topic'),inp,list));
  let hits=[];
  const go=id=>{ov.remove();reveal(id);select(id);centerOn(id)};
  const draw=()=>{
    const q=inp.value.trim().toLowerCase();list.innerHTML='';
    hits=Object.values(S.nodes).filter(n=>!q||(n.title+' '+n.desc+' '+n.notes).toLowerCase().includes(q)).slice(0,30);
    if(!hits.length){list.append(h('div',{class:'empty'},'No match.'));return}
    hits.forEach(n=>list.append(h('button',{class:'fi',onclick:()=>go(n.id)},h('b',{},n.title),' ',h('span',{class:'st2 '+n.status},{todo:'',progress:'in progress',done:'done'}[n.status]),h('small',{},pathStr(n)))));
  };
  inp.addEventListener('input',draw);
  inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&hits[0])go(hits[0].id)});
  document.body.append(ov);draw();inp.focus();
}
$('#bFind').onclick=openFind;
