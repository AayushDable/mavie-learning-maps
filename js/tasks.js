'use strict';
/* Background tasks: explore, deepen, explain, search */
function runTask(id,fn){busy.add(id);render();renderPanel();progressUpdate();return enqueue(fn).catch(e=>toast(e.message||String(e),{kind:'err',ms:8000})).finally(()=>{busy.delete(id);refresh();progressUpdate()})}

async function exploreCore(id,extra='',quiet=false){
  {
    const n=S.nodes[id];if(!n)return 0;const existing=n.children.map(c=>S.nodes[c].title);
    let p=`Explore the topic “${n.title}” (path: ${pathStr(n)}).\nList the key sub-topics a learner should study, in a sensible learning order.`;
    if(existing.length)p+=`\nThese are already on the map, do not repeat them: ${existing.join('; ')}. Add only genuinely new, complementary sub-topics (return [] if nothing is missing).`;
    if(profileBlock())p+='\nFit these sub-topics to the learner profile (goal, level, theory vs. practice balance, chosen focus).';
    if(extra)p+='\n'+extra;
    p+=`\nReply with ONLY a JSON array of 4-8 objects, each: {"title": short name (max 6 words), "description": one sentence on what it covers, "difficulty": "beginner"|"intermediate"|"advanced", "hours": estimated study hours as a number}.`;
    const res=await chatAsk(p,{node:n,json:true});
    const list=Array.isArray(res)?res:(res.subtopics||res.items||res.children||res.topics||[]);
    const have=new Set(existing.map(t=>t.toLowerCase()));let added=0;
    for(const it of list){const o=typeof it==='string'?{title:it}:{title:it.title||it.name,desc:it.description||it.desc||'',difficulty:it.difficulty,hours:it.hours};if(!o.title||have.has(String(o.title).toLowerCase()))continue;have.add(String(o.title).toLowerCase());addNode(id,o);added++}
    n.collapsed=false;if(!quiet)toast(added?`Added ${added} sub-topics to “${n.title}”`:'No new sub-topics suggested.');
    if(teacher.open||teacher.log.length)teacher.log.push({role:'note',content:added?`🌱 Added ${added} sub-topics to “${n.title}”`:`🌱 No new sub-topics for “${n.title}”`});
    if(added){render();centerOn(id)}
    return added;
  }
}
function explore(id,extra=''){return runTask(id,()=>exploreCore(id,extra))}
function deepen(id){
  select(id);const n=S.nodes[id];if(!n)return;
  const srcs=n.lesson?(n.lesson.sources||[]).slice(0,5).map((x,i)=>`[${i+1}] ${x.title}${x.hl?': '+x.hl:''}`).join('\n'):'';
  const extra=n.lesson
    ?`The learner has already read the lesson on this topic (it is in the conversation above)${srcs?' which drew on these web sources:\n'+srcs:''}\nGenerate sub-topics that let them go deeper: the concepts, steps and ideas from that lesson worth studying on their own, plus the natural next layer of detail, in learning order.`
    :'Generate sub-topics that let the learner study this topic in more depth, in learning order.';
  return runTask(id,()=>{if(n.lesson)lessonCtx(n);return exploreCore(id,extra)});
}
/* the explanation itself, without the task wrapper, so Teach me can reuse it inside its own task */
async function explainCore(id){
  const n=S.nodes[id];if(!n)return;
  n.explanation=(await chatAsk(`Write a short orientation to “${n.title}” (path: ${pathStr(n)}) in about 80-120 words, as plain text with no markdown, pitched at the learner's level (a curious beginner unless their profile says otherwise).${explainOpen(id)} Say what area it belongs to, what question it answers and why it is worth knowing, in everyday words. It is a doorway into the topic, not a summary of the lesson, so keep the detailed explanation for the lesson itself.`,{node:n})).trim();
  if(!n.desc)n.desc='';
  if(teacher.open||teacher.log.length)teacher.log.push({role:'note',content:`💡 Explanation saved for “${n.title}”`});
}
function explain(id){
  setMode('page');select(id);trailAdd(id);
  return runTask(id,()=>explainCore(id));
}
function search(id){const n=S.nodes[id];const q=encodeURIComponent(id===S.rootId?n.title:`${n.title} ${S.subject}`);const tpl=cfg.engine==='custom'?(cfg.custom||ENGINES.google[1]):(ENGINES[cfg.engine]||ENGINES.google)[1];window.open(tpl.replace('{q}',q),'_blank','noopener')}
const engineLabel=()=>cfg.engine==='custom'?'custom engine':(ENGINES[cfg.engine]||ENGINES.google)[0];