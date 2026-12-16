'use strict';
/* Top bar, topic panel, actions nub, context menu, delete/undo */
/* ---------- refresh / panel / top ---------- */
function refresh(){render();renderPanel();renderTop();saveSoon()}
function select(id){
  sel=id;
  if((teacher.open||quick.open)&&id&&S.nodes[id]&&id!==teacher.focus){teacher.focus=id;if(teacher.log.length)teacher.log.push({role:'note',content:`Focus moved to “${S.nodes[id].title}”`})}
  render();renderPanel();
}
function renderTop(){
  const el=$('#subj');el.innerHTML='';
  if(S.rootId){const total=Object.keys(S.nodes).length,done=Object.values(S.nodes).filter(n=>n.status==='done').length;el.append(h('b',{},S.subject),` · ${pct(S.rootId)}% · ${done}/${total} done`,' · ',h('button',{class:'fchip',title:(profileLines(S.profile).join('\n')||S.hint||'Optional: tell Prof. Mavie what you already know'),onclick:openProfileEditor},(profileLines(S.profile).length||S.hint)?'🎯 Customized':'🎯 Customize learning'))}
  const used=chat.lastIn+chat.lastOut,lim=cfg.ctxLimit||0,r=lim?used/lim:0;
  const t=$('#tok');t.className='tok'+(r>=.9?' danger':r>=.7?' warn':'');t.innerHTML='';
  t.title=`Last call: ${fmt(chat.lastIn)} in / ${fmt(chat.lastOut)} out${chat.lastCached?' ('+fmt(chat.lastCached)+' cached)':''}. Session totals: ${chat.totIn} in / ${chat.totOut} out tokens.`;
  const msgs=Math.max(0,chat.messages.length-1);
  t.append(h('span',{},`ctx ${fmt(used)}/${fmt(lim)}`),h('span',{class:'bar'},h('i',{style:`width:${Math.min(100,r*100)}%`})),h('span',{},`last in ${fmt(chat.lastIn)} · out ${fmt(chat.lastOut)}`+(chat.lastCached?` · cached ${fmt(chat.lastCached)}`:'')+` · ${msgs} msgs`));
  $('#bUndo').disabled=!undoStack.length;
}
/* lesson and/or practical: whichever exist are shown, and the missing one is offered. With neither, both are offered side by side */
function learnBlocks(n){
  const bz=busy.has(n.id),lb=h('button',{class:'btn',disabled:bz,onclick:()=>teach(n.id)},bz?'Working…':'📚 Create Lesson'),pb=h('button',{class:'btn',disabled:bz,onclick:()=>teachPractical(n.id)},bz?'Working…':'🛠 Create Practical');
  if(n.lesson&&n.practical)return[lessonBlock(n),practicalBlock(n)];
  if(n.lesson)return[lessonBlock(n),h('div',{},h('div',{class:'label'},'Practical'),h('div',{class:'empty'},h('p',{},'Want to try it hands-on? A practical gives you tasks and practice material.'),pb))];
  if(n.practical)return[practicalBlock(n),h('div',{},h('div',{class:'label'},'Lesson'),h('div',{class:'empty'},h('p',{},'Not generated yet.'),lb))];
  return[h('div',{},h('div',{class:'label'},'Lesson or practical'),h('div',{class:'empty'},h('p',{},'Not generated yet. Make a lesson for a topic you read about, or a practical for a topic you learn by doing.'),h('div',{class:'row'},lb,pb)))];
}
function renderPanel(){
  const p=$('#panel');syncChrome();hideNub();
  if(teacher.open&&S.rootId){renderTeacher(p);return}
  p.classList.remove('teacher');p.innerHTML='';const n=S.nodes[sel];
  if(!n&&mode==='page'){p.append(h('div',{class:'empty'},h('p',{style:'font-size:34px;margin:18px 0 6px'},'🗺'),h('p',{},h('b',{},'Click a node to explore it.')),h('p',{},'Nothing is in focus right now, so the whole map is clear to look at. Pick any topic to see its explanation, lesson or practical here.'),h('p',{},'Right-click a node for more actions, or use / to find a topic.')));return}
  if(!n){p.append(h('div',{class:'empty'},h('p',{},'Click a node to see its details, notes and progress.'),h('p',{},'Right-click (or long-press on touch) a node for Create Lesson, Create Practical, Prof. Mavie, Explain, Explore, Search, Complete and Delete.'),h('p',{},'Shortcuts: / find a topic · M map or page · F fit the map · Ctrl+Z undo delete.'),h('p',{},'Start with “Explore” on the root to break the subject into sub-topics, then use “✨ What next?” to decide where to go.')));return}
  const hc=n.children.length;
  p.append(h('div',{class:'crumb'},pathStr(n)),
    h('h2',{},n.title),
    h('div',{class:'badges'},n.difficulty&&h('span',{class:'badge'},n.difficulty),n.hours>0&&h('span',{class:'badge'},'~'+n.hours+'h'),hc>0&&h('span',{class:'badge'},pct(n.id)+'% complete · '+hc+' sub-topics'),n.test&&n.test.passed&&h('span',{class:'badge'},`✅ test ${n.test.score}/${n.test.total}`)),
    h('div',{class:'seg'},...[['todo','Not started'],['progress','In progress'],['done','Done']].map(([s,l])=>h('button',{class:(n.status===s?'on ':'')+s,onclick:()=>setStatus(n.id,s)},l))),
    trailNav(n),
    n.desc?h('div',{class:'label'},'About'):'',n.desc?h('div',{},n.desc):'',
    h('div',{class:'label'},'Explanation'),
    n.explanation?h('div',{class:'explain'},n.explanation):h('div',{class:'empty'},h('p',{},'Not generated yet.'),h('button',{class:'btn',disabled:busy.has(n.id),onclick:()=>explain(n.id)},busy.has(n.id)?'Working…':'💡 Explain')),
    ...learnBlocks(n),
    n.lesson&&cfg.progMode&&typeof hasCode==='function'&&hasCode(n)?simBar(n):'',
    h('div',{class:'label'},'My notes'));
  fillNub(n);
  const ta=h('textarea',{placeholder:'Links, resources, thoughts…'});ta.value=n.notes;ta.addEventListener('input',()=>{n.notes=ta.value;saveSoon()});p.append(ta);
}
/* ---------- topic actions nub ---------- */
function hideNub(){const nb=$('#nub');if(nb)nb.classList.remove('show','open')}
function fillNub(n){
  const nb=$('#nub'),box=$('#nubMenu'),bz=busy.has(n.id);
  const item=(label,fn,o={})=>h('button',{class:o.cls||'',disabled:!!o.disabled,onclick:()=>{nb.classList.remove('open');fn()}},label);
  box.innerHTML='';
  box.append(
    item('✎ Rename topic',()=>{const t=prompt('Rename topic',n.title);if(t&&t.trim()){n.title=t.trim().slice(0,80);refresh()}}),
    h('hr'),
    item(n.explanation?'↻ Re-explain':'💡 Explain',()=>explain(n.id),{disabled:bz}),
    item('🔎 Search',()=>search(n.id)),
    h('hr'),
    item(bz?'📚 Working…':(n.lesson?'↻ Regenerate Lesson':'📚 Create Lesson'),()=>n.lesson?regenerateLesson(n.id):teach(n.id),{disabled:bz}),
    item(bz?'🛠 Working…':(n.practical?'↻ Regenerate Practical':'🛠 Create Practical'),()=>n.practical?regeneratePractical(n.id):teachPractical(n.id),{disabled:bz}),
    n.lesson?item('🎓 Ask Prof. Mavie about this lesson',()=>askAboutLesson(n.id)):null,
    n.practical?item('🎓 Ask Prof. Mavie about this practical',()=>askAboutPractical(n.id)):null,
    item('🎨 Play with concept',()=>openViz(n.id),{disabled:bz}),
    ...(cfg.progMode&&typeof openSim==='function'?[item('💻 Simulate code run',()=>openSim(n.id))]:[]),
    item(bz?'🔍 Working…':'🔍 Learn this topic deeper',()=>deepen(n.id),{disabled:bz}),
    h('hr'),
    item(bz?'🧪 Working…':(n.status==='done'?'🧪 Retake the test':'🧪 Test me: pass to mark as done'),()=>takeTest(n.id),{disabled:bz})
  );
  nb.classList.add('show');
}
const nubEl=$('#nub');
nubEl.addEventListener('mouseenter',()=>nubEl.classList.add('open'));
nubEl.addEventListener('mouseleave',()=>nubEl.classList.remove('open'));
$('#nubTab').addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')nubEl.classList.toggle('open')});

function setStatus(id,s){
  const n=S.nodes[id];n.status=s;refresh();
  if(s==='done'&&n.parent){const p=S.nodes[n.parent];
    if(p&&p.status!=='done'&&p.children.every(c=>S.nodes[c].status==='done'))
      toast(`All sub-topics of “${p.title}” are done.`,{label:'Mark it done too',action:()=>setStatus(p.id,'done'),ms:8000})}
}

/* ---------- menu ---------- */
const menu=$('#menu');
function closeMenu(){menu.style.display='none'}
function openMenu(e,id){
  e.preventDefault();e.stopPropagation();select(id);const n=S.nodes[id];
  const items=[[S.nodes[id]&&S.nodes[id].lesson?'↻ Regenerate Lesson':'📚 Create Lesson',()=>S.nodes[id]&&S.nodes[id].lesson?regenerateLesson(id):teach(id)],[S.nodes[id]&&S.nodes[id].practical?'↻ Regenerate Practical':'🛠 Create Practical',()=>S.nodes[id]&&S.nodes[id].practical?regeneratePractical(id):teachPractical(id)],['🎓 Chat with Prof. Mavie',()=>openTeacher(id)],'-',['💡 Explain',()=>explain(id)],['🔍 Learn this topic deeper',()=>deepen(id)],['🌱 Explore sub-topics',()=>explore(id)],[`🔎 Search on ${engineLabel()}`,()=>search(id)],'-',
    [n.status==='progress'?'⏳ Back to not started':'⏳ Mark in progress',()=>setStatus(id,n.status==='progress'?'todo':'progress')],
    [n.status==='done'?'↩ Mark as not completed':'✅ I have completed this topic',()=>setStatus(id,n.status==='done'?'todo':'done')],'-',
    ['➕ Add sub-topic manually',()=>{const t=prompt('New sub-topic of “'+n.title+'”');if(t&&t.trim()){addNode(id,{title:t});n.collapsed=false;refresh()}}],
    n.children.length?[n.collapsed?'▸ Expand':'▾ Collapse',()=>toggleCollapse(id)]:null,
    id!==S.rootId?['🗑 Delete…',()=>deleteNode(id),'danger']:null];
  menu.innerHTML='';
  for(const it of items){if(!it)continue;if(it==='-'){menu.append(h('hr'));continue}menu.append(h('button',{class:it[2]||'',onclick:()=>{closeMenu();it[1]()}},it[0]))}
  menu.style.display='block';menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-8))+'px';
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu'))closeMenu();if(!e.target.closest('#dd'))$('#dd').classList.remove('open')});
$('#bMore').onclick=()=>{closeMenu();$('#dd').classList.toggle('open')};
$('#moreMenu').addEventListener('click',e=>{if(e.target.closest('button'))$('#dd').classList.remove('open')});
vp.addEventListener('contextmenu',e=>{if(!e.target.closest('.node'))e.preventDefault()});

/* ---------- delete / undo ---------- */
function deleteNode(id){
  if(id===S.rootId)return;const n=S.nodes[id];const ids=descendants(id);
  if(ids.length>1&&!confirm(`Delete “${n.title}” and its ${ids.length-1} sub-topic(s) (including all their sub-topics)?\n\nYou can undo right after.`))return;
  const parent=S.nodes[n.parent],idx=parent.children.indexOf(id);
  undoStack.push({nodes:ids.map(i=>S.nodes[i]),parent:n.parent,idx});
  parent.children.splice(idx,1);ids.forEach(i=>{delete S.nodes[i];busy.delete(i)});
  recs=recs.filter(r=>S.nodes[r.id]);if(!S.nodes[sel])sel=n.parent;
  refresh();renderRecs();toast(`Deleted “${n.title}”`+(ids.length>1?` and ${ids.length-1} sub-topics`:''),{label:'Undo',action:undo});
}
function undo(){const u=undoStack.pop();if(!u)return;if(!S.nodes[u.parent]){refresh();return}u.nodes.forEach(n=>S.nodes[n.id]=n);S.nodes[u.parent].children.splice(Math.min(u.idx,S.nodes[u.parent].children.length),0,u.nodes[0].id);refresh()}