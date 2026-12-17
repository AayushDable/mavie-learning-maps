'use strict';
/* AI Teacher sidebar chat and agent tools */
/* the placeholder while the teacher works. In voice mode the answer is not streamed to the screen: it appears together with the voice. */
function liveMsg(){
  if(teacher.stream&&!teacher.hold)return h('div',{class:'msg a live'},mdToDom(teacher.stream,teacher.streamImgs));
  return h('div',{class:'msg think'},teacher.thinkText||'Prof. Mavie is thinking…');
}
let _ps=0;
function paintStream(){
  if(_ps)return;
  _ps=setTimeout(()=>{_ps=0;
    if(!teacher.busy)return;
    const boxes=[];
    if(teacher.open){const m=document.querySelector('#panel .tmsgs');if(m)boxes.push(m)}
    if(quick.open&&quickVisible()){const q=$('#quickMsgs');if(q)boxes.push(q)}
    for(const msgs of boxes){
      const keepTop=msgs.scrollTop;/* the view never follows new tokens: the learner scrolls down at their own pace */
      const live=msgs.querySelector('.msg.live'),old=live||msgs.querySelector('.msg.think');
      const nb=liveMsg();
      old?old.replaceWith(nb):msgs.append(nb);
      msgs.scrollTop=keepTop;
    }
  },60);
}
/* ---------- greeting: right after a map is created the teacher says hi and offers to start ---------- */
const GREET_CHIPS=['📚 Create a lesson for me','🌱 Explore it deeper first','What should I learn first?'];
const greetOnly=()=>teacher.log.length===1&&!!teacher.log[0].greet;
function teacherGreet(){
  const n=S.nodes[S.rootId];if(!n)return;
  const text=`Hi! 👋 I'm Professor Mavie, your tutor. Great choice: **${n.title}**.\n\nWould you like to start learning it? I can write a first lesson for you right now, or we can explore ${n.title} deeper first and break it into sub-topics, so you can see the whole path. Tell me which you'd like, or just ask me anything.`;
  teacher.log.push({role:'assistant',content:text,greet:true});
  teacher.greet=text;/* goes into the model's memory with the first real message, so a plain "yes" makes sense to it */
  openQuick();
}
function openTeacher(id){
  const n=S.nodes[id];if(!n)return;
  quick.open=false;quick.unread=false;
  if(teacher.focus&&teacher.focus!==id&&teacher.log.length)teacher.log.push({role:'note',content:`Focus moved to “${n.title}”`});
  setMode('page');teacher.open=true;teacher.focus=id;sel=id;render();renderPanel();
  setTimeout(()=>{const t=$('#panel .tin');if(t)t.focus()},0);
}
function closeTeacher(){teacher.anchor=chatAnchor(document.querySelector('#panel .tmsgs'),'quick');teacher.open=false;renderPanel()}
function renderTeacher(p){
  if(!S.nodes[teacher.focus])teacher.focus=S.nodes[sel]?sel:S.rootId;
  const n=S.nodes[teacher.focus];
  const oldM=p.querySelector('.tmsgs'),oldT=p.querySelector('.tin');
  const keep=oldM?{top:oldM.scrollTop,bottom:oldM.scrollHeight-oldM.scrollTop-oldM.clientHeight<60}:null;
  const hadFocus=!!oldT&&document.activeElement===oldT;
  if(oldT)teacher.draft=oldT.value;
  p.innerHTML='';p.classList.add('teacher');
  const msgs=h('div',{class:'tmsgs'});
  if(!(teacher.log[0]&&teacher.log[0].greet))msgs.append(h('div',{class:'msg a'},mdToDom(`Hi! I'm Professor Mavie, your tutor for **${n.title}**. Ask me anything, or pick a starter below. I can search the web, look through your whole map, add or remove topics, and take you to any topic. Just tell me what you want to learn. I share context with your Explain and Explore actions, so I already know what you have explored on this map.${n.lesson?' I have also read the lesson on this topic, so ask me anything about it.':''}`)));
  teacher.log.forEach((m,idx)=>{
    const _b=msgs.lastChild;
    if(m.role==='user')msgs.append(userMsgEl(m));
    else if(m.role==='assistant'){
      const cited=(m.sources||[]).map((s,i)=>[s,i+1]).filter(([s,k])=>new RegExp('\\['+k+'\\]').test(m.content));
      msgs.append(h('div',{class:'msg a'},talkBody(m),audioPlayer(m.content),cited.length?h('div',{class:'tsrc'},'Sources: ',...cited.flatMap(([s,k],j)=>[j?' · ':'',h('a',{href:s.url,target:'_blank',rel:'noopener noreferrer',title:s.title},`[${k}] ${String(s.title).slice(0,40)}`)])):null))}
    else if(m.role==='note')msgs.append(h('div',{class:'tnote'},m.content));
    else if(m.role==='error')msgs.append(h('div',{class:'msg err'},m.content,h('button',{onclick:()=>{let k=idx-1;while(k>=0&&teacher.log[k].role!=='user')k--;if(k<0)return;const u=teacher.log[k];teacher.log.splice(k,idx-k+1);teacherSend(u.content,u.images||[])}},'↻ Retry')));
    if(msgs.lastChild!==_b)msgs.lastChild.dataset.i=idx;
  });
  if(teacher.busy)msgs.append(liveMsg());
  const ta=h('textarea',{class:'tin',placeholder:'Ask your teacher…',title:'Enter to send · Shift+Enter for a new line',rows:1});
  ta.value=teacher.draft||'';
  const fit2=()=>{ta.style.height='auto';ta.style.height=Math.min(140,ta.scrollHeight)+'px'};
  ta.addEventListener('input',()=>{teacher.draft=ta.value;fit2()});
  const go=()=>{const t=ta.value.trim();if(!t&&!teacher.pending.length)return;ta.value='';teacher.draft='';fit2();teacherSend(t)};
  ta.addEventListener('paste',onPasteImages);
  ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();go()}});
  const chips=!teacher.log.length?h('div',{class:'tchips'},...(n.lesson ? ['Explain the lesson more simply','Give me a quiz on this lesson','Give me a hands-on practical','What do people usually get wrong?']
         : ['Explain this like I\'m new to it','Give me a real-world example','Give me a hands-on practical','Give me a quiz on this topic']).map(t=>h('button',{disabled:teacher.busy,onclick:()=>teacherSend(t)},t))):greetOnly()?h('div',{class:'tchips'},...GREET_CHIPS.map(t=>h('button',{disabled:teacher.busy,onclick:()=>teacherSend(t)},t))):null;
  p.append(
    h('div',{class:'thead'},h('div',{class:'ttl'},h('b',{},'🎓 Prof. Mavie'),h('small',{title:pathStr(n)},'Focus: '+pathStr(n))),voiceToggle(),h('button',{title:'Back to node details',onclick:closeTeacher},'← Details')),
    msgs,
    h('div',{class:'tbar'},chips,
      h('div',{class:'row',style:'margin-bottom:8px'},h('button',{disabled:busy.has(n.id)||teacher.busy,title:'Ask for new sub-topics, using everything we have discussed so far',onclick:()=>explore(n.id,'Take our conversation so far into account: include sub-topics that cover what the learner asked about, struggled with, or should clearly learn next.')},busy.has(n.id)?'🌱 Working…':'🌱 Add sub-topics from this chat')),
      h('div',{class:'attach'},...attachThumbs()),
      h('div',{class:'tsend'},attachBtn(),ta,h('button',{class:'primary',disabled:teacher.busy,onclick:go},'Send'))));
  fit2();
  if(teacher.anchor&&teacher.anchor.to==='full'&&chatRestore(msgs,teacher.anchor))teacher.anchor=null;
  else if(keep&&!keep.bottom)msgs.scrollTop=keep.top;else msgs.scrollTop=msgs.scrollHeight;
  if(hadFocus){ta.focus();try{ta.setSelectionRange(ta.value.length,ta.value.length)}catch{}}
}
/* ---------- AI Teacher as an agent (tools: web search, quiz, and map tools: view the map, add / remove sub-topics, switch focus, move topics, create a lesson or a practical) ---------- */
const TEACHER_TOOLS=[
  {type:'function',function:{name:'search_web',description:'Search the web for current, accurate information, explanations, tutorials, examples or images about a topic. Use it when the learner asks about something recent, specific or technical, when you are not sure, or when they ask for sources, examples or pictures. Skip it for things you already explain well from your own knowledge.',parameters:{type:'object',properties:{query:{type:'string',description:'A specific natural-language search query'},num_results:{type:'integer',minimum:1,maximum:6}},required:['query']}}},
  {type:'function',function:{name:'view_map',description:'Read the learner’s whole mind map as an indented text outline: every topic with its id, its status, and which topic is in focus. Call it before adding, removing or switching topics whenever you need to know what is already on the map or where something belongs, and whenever the learner asks what is on their map or where something is. Pass node_id to read only one branch of a very large map.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Optional id of the topic whose branch to read, such as n12. Omit for the whole map.'}}}}},
  {type:'function',function:{name:'add_subtopics',description:'Add sub-topics to a topic on the learner’s mind map. By default they go under the topic currently in focus; pass parent_id to add them under another topic on the map (get ids from view_map). Call this ONLY when the learner clearly says they want to learn or study something (for example "I want to learn X", "add that to my map", "let’s cover that next"). If they are merely curious, offer instead of adding. Add only what they asked for (usually 1-5 items), never repeat topics already on the map, and never add a topic whose natural parent is not on the map yet.',parameters:{type:'object',properties:{parent_id:{type:'string',description:'Optional id of the topic to add under. Defaults to the topic in focus.'},topics:{type:'array',minItems:1,maxItems:8,items:{type:'object',properties:{title:{type:'string',description:'Short name, max 6 words'},description:{type:'string',description:'One sentence on what it covers'},difficulty:{type:'string',enum:['beginner','intermediate','advanced']},hours:{type:'number',description:'Estimated study hours'}},required:['title']}}},required:['topics']}}},
  {type:'function',function:{name:'remove_subtopic',description:'Remove a sub-topic (and everything under it) from the topic currently in focus. Call ONLY when the learner clearly asks to remove, delete or drop that topic. Get the id from view_map. The learner is asked to confirm on screen and can undo afterwards. It cannot remove the topic in focus itself, the main subject, or topics outside the focused topic’s branch.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Id of the topic to remove, such as n12'}},required:['node_id']}}},
  {type:'function',function:{name:'switch_focus',description:'Move the learner to a different topic on the map, so that topic becomes the one in focus (the map highlights it and the conversation continues there). Use it when the learner asks to go to, open or study a topic that is already on the map, or says to start on a topic you just added. Get the id from view_map or from the result of add_subtopics. Do not switch unprompted.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Id of the topic to move to, such as n12'}},required:['node_id']}}},
  {type:'function',function:{name:'move_topics',description:'Move one or more existing topics (each keeps its lesson, notes, status and everything under it) to sit under a different topic on the map. Use it when the learner wants topics reorganised, for example “put those under Project Structure”, or when a topic you placed belongs somewhere else. Never recreate a topic to move it: add_subtopics skips titles already on the map, and removing then re-adding loses the lesson. Get ids from view_map or from the result of add_subtopics. The new parent must already be on the map and cannot be one of the moved topics or inside them. The main subject cannot be moved. The learner can undo it from the notice on screen.',parameters:{type:'object',properties:{node_ids:{type:'array',minItems:1,maxItems:8,items:{type:'string'},description:'Ids of the topics to move, such as ["n12","n13"]'},new_parent_id:{type:'string',description:'Id of the topic they should go under'}},required:['node_ids','new_parent_id']}}},
  {type:'function',function:{name:'create_lesson',description:'Write the lesson for a topic and open it for the learner: the app takes them to that topic and opens the lesson sidebar. Call this when the learner says they want to start learning a topic, asks you to teach it or to make its lesson (for example "let’s start", "yes, teach me that", "start with X"). The topic must already be on the map. Pass node_id (from view_map or add_subtopics), or omit it for the topic currently in focus. It takes a little while. If the topic already has a lesson, that lesson is simply opened. Do not call it unprompted.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Id of the topic to write the lesson for, such as n12. Omit for the topic in focus.'}}}}},
  {type:'function',function:{name:'read_node_docs',description:'Read the written material that was generated for a topic on the map: its lesson, its practical (worksheet with tasks and practice links), and its short explanation, exactly as the learner sees them. Call it whenever the learner asks about, refers to, is stuck on, or wants help with a lesson or practical, especially when it is not already in this conversation (another topic, an earlier session, or something you do not remember reading), for example "I do not get task 3", "what did the lesson say about X", "help me with this practical". Topics tagged “has lesson” or “has practical” in view_map have something to read. Pass node_id (from view_map), or omit it for the topic in focus. Use kind to read only one of them. Do not call it for questions you can answer without the text.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Id of the topic, such as n12. Omit for the topic in focus.'},kind:{type:'string',enum:['lesson','practical','both'],description:'Which to read. Default both.'}}}}},
  {type:'function',function:{name:'create_practical',description:'Write a hands-on PRACTICAL (a worksheet of tasks with real practice material found on the web, such as datasets, starter files, tools or sample projects) for a topic and open it for the learner, instead of a lesson. Choose it over create_lesson when the topic is a skill learned by doing (coding, data analysis, building, designing, drawing, music, lab or spreadsheet work, exercises, projects), or when the learner asks to practise, do exercises, get a worksheet, a project, a lab or datasets to work with. Choose create_lesson for conceptual topics that are mainly understood by reading. The topic must already be on the map. Pass node_id (from view_map or add_subtopics), or omit it for the topic in focus. It takes a little while. If the topic already has a practical, that practical is simply opened. Do not call it unprompted.',parameters:{type:'object',properties:{node_id:{type:'string',description:'Id of the topic to write the practical for, such as n12. Omit for the topic in focus.'}}}}},
  {type:'function',function:{name:'start_quiz',description:'Open an interactive multiple-choice quiz for the learner. Call ONLY when they explicitly ask for a quiz, test or practice questions (not for questions asked one at a time in the chat). Omit topic to quiz on the topic currently in focus; pass topic for something specific they named, or the overall subject for a general quiz.',parameters:{type:'object',properties:{topic:{type:'string',description:'What to quiz on. Optional.'},num_questions:{type:'integer',minimum:3,maximum:10,description:'Default 5'}}}}},
  {type:'function',function:{name:'set_scenario',description:'Set up the learner’s practice machine in the code-run terminal and open it beside the chat. Call it when the learner wants to practise something hands-on in a terminal (git, shell commands, Python, SQL, Node, any command line tool) or asks for a scenario or an exercise. You design the starting situation. Stop exactly BEFORE the step being practised: never include the commits, files or commands the learner is supposed to create or run themselves. A scenario already in progress is replaced, so do that only when they asked for a new one. Afterwards describe the situation and the goal in a few plain sentences, without the solution commands.',parameters:{type:'object',properties:{title:{type:'string',description:'Short name of the exercise, max 8 words'},goal:{type:'string',description:'What the learner should achieve, one or two sentences. They see it at the top of the terminal, so do not put the commands in it.'},environment:{type:'string',enum:['bash','python','node','sql'],description:'The prompt the learner starts in. Default bash. Use python, node or sql only to start straight inside that interpreter or database client.'},machine_state:{type:'string',description:'The complete starting state of the machine as plain text under 3000 characters, in this layout:\nenv: bash (or python REPL, node REPL, psql with the database name)\ncwd: ~/project\nfiles: one per line as “path — full content if it is small, otherwise a short description”\ngit: only if a repository exists: branch; commits newest first as “hash message (files)”; staged files; modified and untracked files; remotes\nvars/tables/packages: anything else that exists (variables, database tables with their rows, installed extras)\nMake it realistic: believable 7-character hashes, dates and file contents. Include the full text of any file the learner may open or run.'}},required:['title','goal','machine_state']}}},
  {type:'function',function:{name:'reset_scenario',description:'Put the practice machine back exactly as the current scenario began and clear the terminal screen. Call it when the learner asks to reset, start over, restore the scenario or undo everything they did in the terminal.',parameters:{type:'object',properties:{}}}},
  {type:'function',function:{name:'view_terminal',description:'Read the practice terminal: the scenario and its goal, the last commands the learner typed with what the simulated machine printed, and the machine’s state. Call it when the learner refers to something in the terminal that is older than the terminal block already attached to their message, or asks you to look at what they did.',parameters:{type:'object',properties:{}}}}
];
async function runTeacherTool(name,args,node,turn){
  if(name==='search_web'){
    const q=String(args.query||'').trim().slice(0,200);if(!q)return{error:'The query was empty.'};
    teacher.log.push({role:'note',content:`🔎 Searching the web: “${q}”`});teacherPaint();
    const r=await exaSearch(q,{n:Math.min(6,Math.max(1,parseInt(args.num_results,10)||4)),imageLinks:2});
    const sBase=turn.sources.length,iBase=turn.images.length,imgs=r.images.slice(0,4);
    r.sources.forEach(x=>turn.sources.push({title:x.title,url:x.url}));
    imgs.forEach(m=>turn.images.push(m));
    return{results:r.sources.map((x,i)=>({id:sBase+i+1,title:x.title,url:x.url,excerpt:(x.hl||'').slice(0,700)})),
      images:imgs.map((m,i)=>`[img:${iBase+i+1}] ${m.title}`),
      note:'Cite sources inline as [id]. Paraphrase; never copy their wording. To show an image that clearly fits, put [[img:N]] on its own line after the paragraph it illustrates.'};
  }
  const cur=S.nodes[turn.focus]||node;/* the topic in focus right now (switch_focus can change it mid-turn) */
  if(name==='view_map'){
    const root=S.nodes[String(args.node_id||'').trim()]||S.nodes[S.rootId];if(!root)return{error:'There is no map yet.'};
    teacher.log.push({role:'note',content:'🗺 Looking through your map…'});teacherPaint();
    const lines=[];
    (function walk(id,d){
      const x=S.nodes[id];if(!x)return;
      const tags=[x.status==='done'?'done':x.status==='progress'?'in progress':'',x.lesson?'has lesson':'',x.practical?'has practical':''].filter(Boolean);
      lines.push(`${'  '.repeat(d)}${d?'- ':''}${x.title} [${id}]${tags.length?' · '+tags.join(' · '):''}${x.id===cur.id?'   ← CURRENT FOCUS':''}`);
      x.children.forEach(c=>walk(c,d+1));
    })(root.id,0);
    let text=lines.join('\n'),truncated=false;
    if(text.length>9000){text=text.slice(0,text.lastIndexOf('\n',9000))+'\n… (map cut short: call view_map with a node_id to read one branch)';truncated=true}
    return{focus:{id:cur.id,title:cur.title},total_topics:Object.keys(S.nodes).length,map:text,truncated,note:'Ids in [brackets] are what the other map tools need. Never show ids to the learner.'};
  }
  if(name==='add_subtopics'){
    const list=Array.isArray(args.topics)?args.topics:[];
    const pid=String(args.parent_id||'').trim(),parent=pid?S.nodes[pid]:cur;
    if(!parent)return{error:'No topic has that id. Call view_map to get the right one.'};
    const all=new Map(Object.values(S.nodes).map(x=>[x.title.toLowerCase(),x])),added=[],ids=[],skipped=[];
    for(const it of list.slice(0,8)){
      const o=typeof it==='string'?{title:it}:(it||{});const t=String(o.title||'').trim();if(!t)continue;
      const dup=all.get(t.toLowerCase());
      if(dup){skipped.push({title:dup.title,id:dup.id,path:pathStr(dup)});continue}
      const nid=addNode(parent.id,{title:t,desc:o.description||o.desc||'',difficulty:o.difficulty,hours:o.hours});
      all.set(t.toLowerCase(),S.nodes[nid]);added.push(t);ids.push(nid);
    }
    if(added.length){parent.collapsed=false;teacher.log.push({role:'note',content:`🌱 Added to “${parent.title}”: ${added.join(', ')}`});refresh();centerOn(parent.id)}
    return{added,added_ids:ids,added_under:{id:parent.id,title:parent.title,path:pathStr(parent)},already_on_map:skipped,sub_topics_now:parent.children.length,
      note:parent.id!==cur.id?'These went under a topic other than the one in focus. Say where they are, and offer to take the learner there.':undefined};
  }
  if(name==='remove_subtopic'){
    const id=String(args.node_id||'').trim(),t=S.nodes[id];
    if(!t)return{error:'No topic has that id. Call view_map to get the right one.'};
    if(id===S.rootId)return{removed:false,reason:'The main subject cannot be removed.'};
    if(id===cur.id)return{removed:false,reason:'That is the topic currently in focus. Only its sub-topics can be removed from here.'};
    if(!descendants(cur.id).includes(id))return{removed:false,reason:`That topic is not inside “${cur.title}”. Offer to switch to its parent first, then remove it.`};
    const ids=descendants(id),lessons=ids.filter(i=>S.nodes[i].lesson||S.nodes[i].practical).length,title=t.title;
    if(ids.length===1&&lessons&&!confirm(`Remove “${title}”? Its lesson or practical will be deleted too.\n\nYou can undo right after.`))return{removed:false,reason:'The learner cancelled, so nothing was removed.'};
    deleteNode(id);/* asks the learner to confirm when there are sub-topics, and offers Undo */
    if(S.nodes[id])return{removed:false,reason:'The learner cancelled, so nothing was removed.'};
    teacher.log.push({role:'note',content:`🗑 Removed “${title}”${ids.length>1?` and ${ids.length-1} sub-topic(s)`:''}`});
    return{removed:true,title,sub_topics_removed:ids.length-1,note:'The learner can undo this from the notice on screen.'};
  }
  if(name==='switch_focus'){
    const id=String(args.node_id||'').trim(),t=S.nodes[id];
    if(!t)return{error:'No topic has that id. Call view_map to get the right one.'};
    if(id===cur.id)return{switched:false,note:'That topic is already in focus.'};
    select(id);centerOn(id);turn.focus=id;
    return{switched:true,now_in_focus:{id,title:t.title,path:pathStr(t),status:t.status,has_lesson:!!t.lesson,has_practical:!!t.practical,description:t.desc||''},note:'The learner is now on this topic. Carry on from here, and do not ask them to find it themselves.'};
  }
  if(name==='move_topics'){
    const dest=S.nodes[String(args.new_parent_id||'').trim()];
    if(!dest)return{error:'No topic has that id for the new parent. Call view_map to get the right one.'};
    const ids=[...new Set((Array.isArray(args.node_ids)?args.node_ids:[args.node_ids]).map(x=>String(x||'').trim()).filter(Boolean))].slice(0,8);
    if(!ids.length)return{error:'No topics were given to move.'};
    const moved=[],skipped=[],undo=[];
    for(const id of ids){
      const t=S.nodes[id];
      if(!t){skipped.push({id,reason:'No topic has that id.'});continue}
      if(id===S.rootId){skipped.push({title:t.title,reason:'The main subject cannot be moved.'});continue}
      if(descendants(id).includes(dest.id)){skipped.push({title:t.title,reason:`“${dest.title}” is the topic itself or sits inside it, so it cannot go there.`});continue}
      if(t.parent===dest.id){skipped.push({title:t.title,reason:`Already under “${dest.title}”.`});continue}
      const from=S.nodes[t.parent],idx=from.children.indexOf(id);
      from.children.splice(idx,1);dest.children.push(id);t.parent=dest.id;
      undo.push({id,from:from.id,idx});moved.push(t.title);
    }
    if(moved.length){
      dest.collapsed=false;
      teacher.log.push({role:'note',content:`↪ Moved ${moved.map(m=>'“'+m+'”').join(', ')} under “${dest.title}”`});
      refresh();wake(.9);centerOn(dest.id);/* wake: lets the map re-arrange itself around the new branch */
      toast(`Moved ${moved.length>1?moved.length+' topics':'“'+moved[0]+'”'} under “${dest.title}”`,{label:'Undo',ms:9000,action:()=>{
        for(const u of undo.reverse()){const t=S.nodes[u.id],from=S.nodes[u.from],cur=t&&S.nodes[t.parent];if(!t||!from||!cur)continue;
          cur.children.splice(cur.children.indexOf(u.id),1);from.children.splice(Math.min(u.idx,from.children.length),0,u.id);t.parent=from.id}
        refresh();wake(.9)}});
    }
    return{moved,skipped,now_under:{id:dest.id,title:dest.title,path:pathStr(dest)},children_of_it_now:dest.children.map(c=>S.nodes[c].title),note:'The learner can undo this from the notice on screen. Say in one friendly sentence what moved and where.'};
  }
  if(name==='read_node_docs'){
    const id=String(args.node_id||'').trim()||cur.id,t=S.nodes[id];
    if(!t)return{error:'No topic has that id. Call view_map to get the right one.'};
    const kind=['lesson','practical'].includes(args.kind)?args.kind:'both',CAP=14000,cut=s=>s.length>CAP?s.slice(0,CAP)+'\n… (cut short)':s;
    const out={topic:t.title,path:pathStr(t),status:t.status};
    if(t.explanation)out.explanation=t.explanation;
    if(kind!=='practical'&&t.lesson)out.lesson=cut(lessonPlain(t));
    if(kind!=='lesson'&&t.practical){
      out.practical=cut(practicalPlain(t));
      out.practice_links=(t.practical.resources||[]).map(r=>({title:r.title,url:r.url,note:r.note}));
    }
    if(!out.lesson&&!out.practical){
      out.nothing_to_read=true;
      out.note=`This topic has no ${kind==='both'?'lesson or practical':kind} yet. Tell the learner, and offer to create ${kind==='lesson'?'a lesson':kind==='practical'?'a practical':'a lesson (for reading) or a practical (for hands-on work)'}.`;
      return out;
    }
    teacher.log.push({role:'note',content:`📖 Reading ${[out.lesson&&'the lesson',out.practical&&'the practical'].filter(Boolean).join(' and ')} on “${t.title}”`});teacherPaint();
    out.note='This is exactly what the learner has on screen. Use it to answer their question or unstick them: point to the specific part, explain it in your own words, give hints before answers. Do not paste it back or summarise it unasked. Never show topic ids.';
    return out;
  }
  if(name==='create_lesson'||name==='create_practical'){
    const prac=name==='create_practical',what=prac?'practical':'lesson';
    const id=String(args.node_id||'').trim()||cur.id,t=S.nodes[id];
    if(!t)return{error:'No topic has that id. Call view_map to get the right one.'};
    const had=!!(prac?t.practical:t.lesson);
    if(!had&&busy.has(id))return{error:'A lesson for this topic is already being written. Ask the learner to wait a moment.'};
    /* 1. open the sidebar on that topic right away (a full chat lives in the same sidebar, so it hands over to the floating chat) */
    const wasFull=teacher.open;
    if(wasFull)closeTeacher();
    setMode('page');teacher.focus=id;turn.focus=id;select(id);centerOn(id);
    /* 2. start writing at once, without waiting for any animation */
    let job=null;
    if(!had){
      teacher.log.push({role:'note',content:prac?`🛠 Writing a practical for “${t.title}” and looking for practice material…`:`📚 Writing the lesson on “${t.title}”…`});
      busy.add(id);render();renderPanel();progressUpdate();
      job=(async()=>{try{trailAdd(id);await(prac?practicalCore(id):teachCore(id))}finally{busy.delete(id);progressUpdate()}})();
    }
    /* 3. meanwhile the chat steps aside so it does not cover the lesson */
    try{await chatToLeft()}catch{}
    if(wasFull&&!quick.open)openQuick();/* the full chat comes back as the floating one */
    if(job)await job;
    refresh();
    if(!had&&(!S.nodes[id]||!(prac?t.practical:t.lesson)))return{created:false,reason:`The ${what} could not be written. Say so kindly and offer to try again.`};
    if(had)return{created:false,already_exists:true,topic:t.title,note:`This topic already had a ${what}, and it is now open in the sidebar. Tell the learner, and offer to rewrite it if they want a different version.`};
    if(prac)return{created:true,kind:'practical',topic:t.title,path:pathStr(t),sidebar_opened:true,practice_links:(t.practical.resources||[]).length,note:'The practical is written and open in the sidebar on the learner’s screen, with practice material and links at the end. Do not repeat or summarise it. In one or two warm sentences tell them the practical is ready, mention that it includes places to get practice material, and that if they get stuck on any task they should just ask.'};
    return{created:true,topic:t.title,path:pathStr(t),sidebar_opened:true,note:'The lesson is written and open in the sidebar on the learner’s screen. Do not repeat or summarise it. In one or two warm sentences tell them the lesson is ready, and that if anything is unclear or they have any doubts they should just ask.'};
  }
  if(name==='start_quiz'){
    const topic=String(args.topic||'').trim().slice(0,120),count=Math.min(10,Math.max(3,parseInt(args.num_questions,10)||5));
    const custom=!!topic&&topic.toLowerCase()!==node.title.toLowerCase();
    teacher.log.push({role:'note',content:`🧪 Preparing a quiz on “${custom?topic:node.title}”…`});teacherPaint();
    const qs=await makeTest(node,topic,count,false);/* nested inside a teacher turn: that turn's tool result is what goes into history */
    openTest(node.id,qs,{award:!custom,title:custom?topic:node.title,topic:custom?topic:''});
    return{opened:true,questions:qs.length,topic:custom?topic:node.title,note:'The quiz is now open on the learner\'s screen. Do not repeat the questions or answers.'};
  }
  if(name==='set_scenario'||name==='reset_scenario'||name==='view_terminal'){
    const out=name==='set_scenario'?simToolSet(args,cur):name==='reset_scenario'?simToolReset(cur):simToolView(cur);
    if(out.ready||out.reset){teacher.log.push({role:'note',content:out.ready?`💻 Terminal ready: “${out.title}”`:`↻ Terminal reset: “${out.title}”`});teacher.simSeen=simRev;teacherPaint()}/* she wrote or restored this state herself, so she does not need it echoed back */
    return out;
  }
  return{error:'Unknown tool: '+name};
}
async function teacherAgent(text,n,imgs=[]){
  ensureSystem();seedIfFresh(n);
  if(teacher.greet){chat.messages.push({role:'user',content:`[The learner has just started a new learning map on “${S.subject}”.]`},{role:'assistant',content:teacher.greet});teacher.greet=null}
  if(teacher.memos&&teacher.memos.length){for(const mm of teacher.memos.splice(0))chat.messages.push({role:'user',content:mm.u},{role:'assistant',content:mm.a})}
  const sys0=chat.messages[0],user={role:'user',content:imgs.length?[{type:'text',text},...imgs.map(i=>({type:'image_url',image_url:{url:i.src}}))]:text},base=chat.messages.length,msgs=[...chat.messages,user],turn={sources:[],images:[],focus:n.id};
  let final=null;
  const gen=teacher.gen;teacher.streamImgs=turn.images;teacher.stream='';
  const onD=t=>{if(gen!==teacher.gen)return;teacher.stream=hideMoodStream(String(t).replace(/<think>[\s\S]*?(<\/think>|$)/gi,''));paintStream()};
  for(let step=0;step<6&&final==null;step++){
    teacher.stream='';
    const m=await callModel(msgs,'auto',onD);
    const calls=Array.isArray(m.tool_calls)?m.tool_calls:[];
    if(!calls.length){final=asText(m);break}
    teacher.stream='';paintStream();
    msgs.push({role:'assistant',content:m.content||null,tool_calls:calls});
    for(const c of calls){
      let args={};try{args=JSON.parse((c.function&&c.function.arguments)||'{}')}catch{}
      let out;try{out=await runTeacherTool(c.function&&c.function.name,args,n,turn)}catch(e){out={error:e.message||String(e)}}
      msgs.push({role:'tool',tool_call_id:c.id,content:JSON.stringify(out).slice(0,12000)});
    }
  }
  if(final==null)final=asText(await callModel([...msgs,{role:'user',content:'Now answer the learner using what you found. Do not call any more tools.'}],'none',onD));
  const clean=String(final).replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
  /* append the whole turn (user, tool calls, tool results, answer) so the next request's prefix is exactly this request's prefix + the new turn */
  if(chat.messages[0]===sys0)chat.messages.push(...msgs.slice(base),{role:'assistant',content:clean.replace(/^\s*\[\[img:\d+\]\]\s*$/gm,'').replace(/\n{3,}/g,'\n\n')});
  renderTop();
  const sm=splitMood(clean);   /* the hidden [mood:..] tag stays in the chat history (so she keeps using it) but never reaches the screen or the voice */
  return{text:sm.text,mood:sm.mood,sources:turn.sources,images:turn.images};
}
const VOICE_HINT='\n[Voice mode: the learner will hear this answer read aloud, so say it the way you would speak it: natural, conversational and fairly brief, in short sentences. No tables, and avoid code blocks or long lists unless they asked for them.]';
async function teacherSend(text,images){
  text=String(text||'').trim();
  const imgs=Array.isArray(images)?images:teacher.pending.splice(0);
  if(!text&&imgs.length)text=IMG_DEFAULT_Q;
  if(!text||teacher.busy||(!teacher.open&&!quick.open)){if(Array.isArray(images)===false&&imgs.length)teacher.pending.unshift(...imgs);return}
  const n=S.nodes[teacher.focus];if(!n)return;const gen=teacher.gen;
  const voiceTurn=TTS.voice,voiceHint=voiceTurn?VOICE_HINT:'';if(voiceTurn)TTS.close();/* a new question stops the last answer */
  teacher.hold=voiceTurn;teacher.thinkText='Prof. Mavie is thinking…';
  faceReact(faceWords(text),2600);   /* a quick reaction to what the learner said, until she is thinking */
  teacher.anchor=null;teacher.log.push({role:'user',content:text,images:imgs});teacher.busy=true;teacherPaint();progressUpdate();
  try{
    const res=await enqueue(()=>{lessonCtx(n);return teacherAgent(`[Teacher chat · focus: ${pathStr(n)}]${voiceHint}${typeof simContext==='function'?simContext():''}\n${text}`,n,imgs)});
    if(gen!==teacher.gen)return;
    /* voice mode: get the whole voice ready first, then show the answer while it is spoken */
    let talk=null;
    if(voiceTurn&&TTS.voice){
      const key=ttsHash(res.text);
      /* the bubble keeps saying "Prof. Mavie is thinking…" while the voice is made: to the learner it is all one step */
      await TTS.open(key,()=>res.text);
      if(gen!==teacher.gen){if(TTS.key===key)TTS.close();return}
      if(TTS.key===key&&TTS.status==='ready'&&TTS.el&&!TTS.el.paused)talk=key;   /* if the browser blocked autoplay there is nothing to sync to: show the text */
    }
    teacher.log.push({role:'assistant',content:res.text,sources:res.sources,images:res.images,talk});
    if(res.mood)faceReact(res.mood,FACE_HOLD[res.mood]||2400);   /* her own mood: a short moment (a wink is a flick), then back to her normal face */
    if(!teacher.open&&!quick.open)quick.unread=true;
  }catch(e){
    if(gen===teacher.gen){
      let msg=e.message||String(e);
      if(imgs.length)msg+='\n\nYou shared an image. If this keeps failing, check that your LLM_MODEL accepts images, then try attaching the picture as a file.';
      teacher.log.push({role:'error',content:msg});teacher.simSeen=-1;
    }
  }
  finally{if(gen===teacher.gen){teacher.hold=false;teacher.busy=false;teacher.stream='';teacherPaint();progressUpdate()}}
}