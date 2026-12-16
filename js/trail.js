'use strict';
/* Learning trail: the order in which the learner started on topics. Saved with the map (S.trail).
   It does two jobs: (1) a readable timeline so a returning learner can see where they came from, and
   (2) a compact "what you have already studied" note that is appended to lesson/explain requests, so the
   teacher keeps teaching one continuous course even after a reload or a fresh chat. */
function cleanTrail(t){return Array.isArray(t)?t.filter(e=>e&&e.id&&e.title).map(e=>({id:String(e.id),title:String(e.title).slice(0,80),path:String(e.path||'').slice(0,240),at:Number(e.at)||0,lesson:!!e.lesson,practical:!!e.practical})).slice(-500):[]}
/* call when the learner starts on a topic (first time creates the entry), and again with 'lesson' once its lesson exists */
function trailAdd(id,kind){
  const n=S.nodes[id];if(!n)return;
  S.trail=S.trail||[];
  let e=S.trail.find(x=>x.id===id);
  if(!e){e={id,title:n.title,path:pathStr(n),at:Date.now(),lesson:false};S.trail.push(e)}
  e.title=n.title;e.path=pathStr(n);if(kind==='lesson')e.lesson=true;if(kind==='practical')e.practical=true;
  saveSoon();renderPanel();
}
const trailBefore=id=>{const t=S.trail||[],i=t.findIndex(e=>e.id===id);return i<0?t:t.slice(0,i)};
/* "1. Title — gist" lines for what was studied before this node (null when nothing) */
function trailBlock(id,limit=10,gists=3){
  const prev=trailBefore(id);if(!prev.length)return null;
  const recent=prev.slice(-limit),skip=prev.length-recent.length;
  const lines=recent.map((e,i)=>{const n=S.nodes[e.id],g=n&&i>=recent.length-gists?(n.explanation||n.desc||'').replace(/\s+/g,' ').trim().slice(0,220):'';return `${skip+i+1}. ${e.title}${g?` — ${g}`:''}`});
  return(skip?`(${skip} earlier topics not listed)\n`:'')+lines.join('\n');
}
function nextStepHint(n){
  for(const c of n.children){if(S.nodes[c]&&S.nodes[c].status!=='done')return S.nodes[c].title}
  if(n.parent&&S.nodes[n.parent]){const sib=S.nodes[n.parent].children;for(const c of sib.slice(sib.indexOf(n.id)+1))if(S.nodes[c]&&S.nodes[c].status!=='done')return S.nodes[c].title}
  return '';
}
function continuityText(id){
  const n=S.nodes[id],prev=trailBlock(id),next=nextStepHint(n);
  if(!prev)return `CONTINUITY: this is the learner's first topic on this map, so it can start from scratch. It is the beginning of one continuous course, so finish by pointing toward what comes next${next?` (likely “${next}”)`:''}.\n\n`;
  return `CONTINUITY: this is one ongoing course taught by the same teacher, not a standalone article. The learner has already studied these topics, in order (oldest first):\n${prev}\nBuild on this naturally: a light link to what they just learned is welcome, then teach THIS topic fully, in plain words, with its own examples. Don't recap earlier lessons, and if you reuse a technical term from them, re-explain it in a few plain words, because you should not assume more than they were actually taught. Continuity is about flow, never about getting denser or more advanced. Vary how lessons open so the course doesn't feel formulaic.${next?` End by pointing toward what comes next on their map (likely “${next}”).`:''}\n\n`;
}
function explainOpen(id){
  const prev=trailBlock(id,5,2);
  return prev?` The learner is mid-course and has already studied:\n${prev}\nYou may link this to what they just learned in a sentence, then explain it simply, in everyday words.`:' Start from something familiar and everyday.';
}
/* ---------- UI ---------- */
function goToNode(id){if(!S.nodes[id])return;reveal(id);select(id);if(typeof centerOn==='function')centerOn(id)}
function trailNav(n){
  const t=S.trail||[],i=t.findIndex(e=>e.id===n.id);if(i<0)return '';
  const link=e=>S.nodes[e.id]?h('a',{href:'#',class:'tl',onclick:ev=>{ev.preventDefault();goToNode(e.id)}},e.title):h('span',{},e.title);
  return h('div',{class:'trailnav'},'🧭 Step '+(i+1)+' of '+t.length,
    i>0&&[' · came after ',link(t[i-1])],
    i<t.length-1&&[' · then ',link(t[i+1])],
    ' · ',h('a',{href:'#',class:'tl',onclick:ev=>{ev.preventDefault();openTrail()}},'full trail'));
}
function openTrail(){
  if(!S.rootId)return;
  const t=S.trail||[],ov=h('div',{class:'overlay'}),close=()=>ov.remove();
  const rows=t.map((e,i)=>{
    const n=S.nodes[e.id],last=i===t.length-1;
    return h('div',{class:'trow'+(last?' now':'')},
      h('div',{class:'tnum'},i+1),
      h('div',{class:'tbody'},
        h('div',{class:'ttitle'},e.title,e.lesson?' 📚':'',e.practical?' 🛠':'',n&&n.status==='done'?' ✅':'',!n&&h('span',{class:'tgone'},' (removed from map)')),
        e.path&&e.path!==e.title&&h('div',{class:'tpath'},e.path),
        h('div',{class:'tmeta'},(e.at?new Date(e.at).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})+' · ':'')+(last?'you left off here':''))),
      n&&h('button',{onclick:()=>{close();setMode('page');goToNode(e.id)}},'Open'));
  });
  const list=h('div',{class:'trail'},...(rows.length?rows:[h('p',{},'Nothing here yet. Topics appear as you start learning them with Explain or Create Lesson.')]));
  ov.append(h('div',{class:'card'},h('h1',{},'🧭 Learning trail'),h('p',{},'The order you started topics in, oldest first. Lost the thread? Open an earlier step to re-read it.'),list,h('div',{class:'actions'},h('button',{class:'primary',onclick:close},'Close'))));
  document.body.append(ov);
  const nowRow=list.querySelector('.now');if(nowRow)nowRow.scrollIntoView({block:'center'});
}
$('#bTrail').onclick=openTrail;
