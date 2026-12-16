'use strict';
/* What next? recommendations */
/* what next */
$('#bNext').onclick=()=>{
  if(!S.rootId)return;
  /* only look inside the topic the learner has selected (the root when nothing else is selected, which is the whole map) */
  const base=S.nodes[sel]||S.nodes[S.rootId];
  if(!base.children.length){toast(`“${base.title}” has no sub-topics yet. Use Explore on it first, or select a topic that does.`);return}
  const inside=new Set(descendants(base.id));inside.delete(base.id);
  const b=$('#bNext');b.disabled=true;b.textContent='✨ Thinking…';
  enqueue(async()=>{
    const lines=[];let c=0;(function w(id,d){if(c++>500)return;const n=S.nodes[id];lines.push(`${n.id} ${'  '.repeat(d)}- ${n.title} [${n.status}]${n.difficulty?' '+n.difficulty:''}${n.hours?' ~'+n.hours+'h':''}${n.lesson?' (lesson read)':''}${n.practical?' (practical made)':''}${n.test?(n.test.passed?' (test passed)':' (test failed)'):''}`);n.children.forEach(k=>w(k,d+1))})(base.id,0);
    const res=await chatAsk(`Here is the part of my learning map inside “${base.title}” (path: ${pathStr(base)}), listed as node id, title, [status: todo/progress/done], difficulty, estimated hours. The first line is “${base.title}” itself:\n${lines.join('\n')}\n\nWhich 1-3 sub-topics inside “${base.title}” should I learn next? Choose only from the lines below the first one, never “${base.title}” itself and nothing outside it. Prefer unfinished topics whose prerequisites are done or that are foundational, and that are ready to study (usually the lowest unfinished level, not broad parents). Reply with ONLY JSON: {"picks":[{"id":"<node id>","reason":"<one sentence>"}]}`,{json:true,seed:false});
    const picks=(Array.isArray(res)?res:(res.picks||[])).filter(p=>p&&S.nodes[p.id]&&inside.has(p.id));
    recs=picks.map(p=>({id:p.id,reason:String(p.reason||'')}));recs.forEach(r=>reveal(r.id));
    if(!recs.length)toast(`No suggestion came back for “${base.title}”. Try again.`);
  }).catch(e=>toast(e.message||String(e),{kind:'err',ms:8000})).finally(()=>{b.disabled=false;b.textContent='✨ What next?';refresh();renderRecs();if(recs[0])centerOn(recs[0].id)});
};
function renderRecs(){
  const el=$('#recs');el.innerHTML='';if(!recs.length){el.style.display='none';return}el.style.display='block';
  el.append(h('h4',{},'✨ Up next',h('button',{style:'padding:0 7px',onclick:()=>{recs=[];renderRecs();render()}},'✕')),...recs.map(r=>h('div',{class:'it',onclick:()=>{reveal(r.id);select(r.id);centerOn(r.id)}},h('b',{},S.nodes[r.id].title),h('small',{},r.reason))));
}
