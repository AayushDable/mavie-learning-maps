'use strict';
/* Teach me: web search, lessons, lesson rendering */
/* ---------- Teach me (Exa web search via backend -> lesson) ---------- */
async function exaSearch(q,opt={}){
  await envReady;
  let r;
  try{
    r=await fetch(`${backendUrl}/api/exa`,{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({query:q,numResults:Math.min(10,Math.max(1,opt.n||cfg.exaN||5)),imageLinks:opt.imageLinks??3})
    });
  }catch(e){
    throw new Error('Could not reach backend for Exa search.');
  }
  const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}
  if(!r.ok)throw new Error(`Exa error ${r.status}: ${(j&&(j.error||j.message))||t.slice(0,160)}`);
  const res=((j&&j.results)||[]).filter(x=>x&&/^https?:\/\//i.test(x.url||''));
  const seen=new Set(),images=[];
  for(const x of res){for(const u of [x.image,...((x.extras&&x.extras.imageLinks)||[])]){
    if(typeof u!=='string'||!/^https?:\/\//i.test(u)||seen.has(u))continue;seen.add(u);
    images.push({src:u,page:x.url,title:String(x.title||x.url).slice(0,120)})}}
  return{sources:res.map(x=>({title:String(x.title||x.url).slice(0,120),url:x.url,hl:(Array.isArray(x.highlights)?x.highlights.join(' … '):'').slice(0,1500)})),images:images.slice(0,16)};
}
function openLightbox(i){
  const close=()=>lb.remove();
  const lb=h('div',{class:'lb',onclick:close},
    h('img',{src:i.src,alt:i.title||'',referrerpolicy:'no-referrer'}),
    h('a',{href:i.page||i.src,target:'_blank',rel:'noopener noreferrer',onclick:e=>e.stopPropagation()},'Source: '+(i.title||i.page||i.src)));
  document.body.append(lb);
}
function figEl(im){
  const img=h('img',{src:im.src,alt:im.title||'',loading:'lazy',referrerpolicy:'no-referrer',onclick:()=>openLightbox(im)});
  const f=h('figure',{class:'fig'},img,h('figcaption',{},h('a',{href:im.page||im.src,target:'_blank',rel:'noopener noreferrer'},im.title||'source')));
  img.addEventListener('contextmenu',e=>openImageMenu(e,im));
  img.addEventListener('error',()=>f.remove());
  img.addEventListener('load',()=>{if(img.naturalWidth<160||img.naturalHeight<100)f.remove()});
  return f;
}
/* if the model placed no [[img:N]] markers, drop up to 3 images after the first paragraph of later sections (from the 2nd, or from the 1st when the lesson is short and has fewer than 3 headings) */
function placeImages(text,count){
  if(!count||/\[\[img:\d+\]\]/.test(text))return text;
  const L=text.split('\n'),out=[],slots=Math.min(count,3);let heads=0,want=0,seen=false,used=0;
  const first=L.filter(ln=>/^#{1,6}\s/.test(ln)).length>=3?2:1;
  for(const ln of L){
    out.push(ln);
    if(/^#{1,6}\s/.test(ln)){heads++;seen=false;want=(heads>=first&&used<slots)?1:0;continue}
    if(want&&ln.trim()&&!/^\s*([-*•]|\d+[.)])\s/.test(ln)&&!/^\s*```/.test(ln))seen=true;
    if(want&&seen&&!ln.trim()){out.push(`[[img:${++used}]]`,'');want=0}
  }
  return out.join('\n');
}
/* the web-search query for a topic: the topic plus its parent (and the map subject when that adds context), so a generic title like “Ways to split text” is searched inside “Tokens and Tokenization” and not on its own */
function lessonQuery(n){
  if(n.id===S.rootId)return `Best beginner explanation of ${n.title}`;
  const par=n.parent&&S.nodes[n.parent],ctx=[];
  if(par&&par.id!==S.rootId)ctx.push(par.title);
  const head=ctx.length?`${ctx[0]}: ${n.title}`:n.title,low=head.toLowerCase();
  return `Best explanation and tutorial of ${head}${low.includes(String(S.subject).toLowerCase())?'':' in '+S.subject}`;
}
function teach(id,feedback=''){
  setMode('page');
  select(id);trailAdd(id);
  return runTask(id,()=>teachCore(id,feedback));
}
/* the lesson itself, without the task queue, so the AI Teacher's create_lesson tool can run it inside its own turn (queueing from inside a queued turn would wait on itself forever) */
async function teachCore(id,feedback=''){
  feedback=String(feedback||'').trim().slice(0,1500);
  {
    const n=S.nodes[id];if(!n)return;
    /* no explanation yet? write it first (it also shows up in the panel right away), then carry on with the lesson */
    if(!n.explanation){
      try{await explainCore(id);renderPanel();saveSoon()}
      catch(e){toast((e.message||String(e))+' Skipping the explanation and writing the lesson.',{kind:'err',ms:6000})}
    }
    let src=[],imgs=[];
    try{const r=await exaSearch(lessonQuery(n),{imageLinks:3});src=r.sources;imgs=r.images.slice(0,8)}
    catch(e){toast((e.message||String(e))+' Writing the lesson without web sources.',{kind:'err',ms:8000})}
    const ctx=src.length?'Web sources (use them for facts and cite them inline as [1], [2]…; ignore anything irrelevant):\n'+src.map((s,i)=>`[${i+1}] ${s.title} — ${s.url}\n${s.hl||'(no excerpt)'}`).join('\n\n'):'No web sources are available. Teach from your own knowledge and do not cite.';
    const imgCtx=imgs.length?'Images you can place (you cannot see them, you only know the title of the page each came from):\n'+imgs.map((m,i)=>`[img:${i+1}] ${m.title}`).join('\n'):'';
    const prevLesson=feedback&&n.lesson?lessonPlain(n).slice(0,6000):'';
    const rev=feedback?`\n\nLEARNER FEEDBACK: the learner has already read an earlier lesson on this topic and asked for a new one. Here is what they said, in their own words:\n<feedback>\n${feedback}\n</feedback>${prevLesson?`\nThe earlier lesson, for reference:\n<previous_lesson>\n${prevLesson}\n</previous_lesson>`:''}\nWrite a fresh lesson that genuinely fixes what they raised, rather than lightly editing the old one. Where their feedback conflicts with the style, shape or length guidance above, follow their feedback. Do not mention the earlier lesson or the feedback in the text.`:'';
    const p=`Write a lesson on “${n.title}” (path: ${pathStr(n)}) for a ${n.difficulty||'beginner'} learner, unless the learner focus above says otherwise.\n${ctx}\n${imgCtx}\n\n${continuityText(id)}WHAT A GOOD LESSON DOES: it reads like a well-made textbook chapter. It is a connected build-up in which each idea is prepared by the ones before it, so the learner is never handed something they have not yet been given the tools to understand. By the end they should truly understand the idea, be able to explain it in their own words, and know what to try next.\n\nVOICE: clear, patient and warm, in plain everyday language. Bring in a technical term only when the learner needs it, and explain it in ordinary words the first time. Go at the pace of someone meeting the idea for the first time: one new idea at a time, no skipped steps, and say what a number, symbol or formula stands for before you use it. A little wit, a vivid image or a surprising fact are welcome wherever they help understanding or make the page a pleasure to read, never forced. Pitch it at a newcomer's level unless the learner customization above says what they already know, and when in doubt, go simpler. Don't mention these instructions.\n\nSHAPE: the topic decides the details, but keep the build-up. Usually that means: start by linking to what the learner already knows and raising the question or situation this lesson is about, without giving the answer away yet. Then develop the idea in stages, each resting on the one before. Work at least one example through slowly, showing the reasoning and not just the answer. Then pull the pieces together so the learner can state the whole idea. Finish with a few questions or a small thing to try (no answers) and a pointer to what comes next. Open in whatever way suits the topic best. Use light markdown: ## headings, short paragraphs, bullets only where they truly help, a code block or LaTeX ($...$ or $$...$$) only where it genuinely helps, and never dollar signs for money. Make headings specific and about the topic rather than generic labels such as "Introduction" or "Summary". Include a "common mistakes" part only if the topic has real traps.\n\nLENGTH: as long as the idea needs to be understood comfortably, and no longer. As a guide: about 250-350 words for a small idea, 450-700 for a normal one, up to about 1000 for a big or tricky one. Spend the room on explanation and slow examples, never on filler.${imgs.length?'\n\nIMAGES: put 2-3 of the listed images whose page titles clearly relate to the topic on a line of their own, written exactly as [[img:N]], right after the paragraph they illustrate (never inside a heading, a list or a sentence). Use each at most once and skip any that do not clearly fit. Never describe or mention the images in the text.':''}\n\nSCOPE: teach “${n.title}” as it sits in the path above, that is, as part of its parent topic. Some web sources may be about a different subject that only shares similar words (for example a neighbouring idea with a similar name); ignore those completely, even if they rank first. If the sources do not cover this topic well, teach it from your own knowledge within its place in the path.\n\nSOURCES: use the web sources for facts only. They are written for experts, so do not borrow their wording, density or terminology. Cite what you use inline as [1], [2], only cite sources you actually used, and never paste links or source titles into the text.${rev}`;
    let text=String(await chatAsk(p,{node:n,store:false})).replace(/<think>[\s\S]*?<\/think>/gi,'').trim();text=placeImages(text,imgs.length);
    n.lesson={text,images:imgs,sources:src.map(({title,url,hl})=>({title,url,hl:String(hl||'').slice(0,300)})),web:src.length>0,at:Date.now()};
    if(n.status==='todo')n.status='progress';
    trailAdd(id,'lesson');
    chat.messages.push({role:'user',content:feedback?`Teach me “${n.title}” again (path: ${pathStr(n)}). My feedback on the last lesson: ${feedback}`:p},{role:'assistant',content:lessonPlain(n)});/* same prompt we just sent, so its cached prefix is reused (a feedback run stores a short note instead, so the old lesson is not duplicated in the chat) */
    toast(`Lesson ready: “${n.title}”`);
    if(teacher.open||teacher.log.length)teacher.log.push({role:'note',content:`📚 Lesson ready for “${n.title}”`});
  }
}
/* \"Regenerate Lesson\": a window where the learner says what to change, then a fresh lesson is written with that feedback */
function regenerateLesson(id){
  const n=S.nodes[id];if(!n||busy.has(id))return;
  const ov=h('div',{class:'overlay'}),close=()=>ov.remove();
  const ta=h('textarea',{placeholder:'e.g. The last lesson felt rushed. Please go slower, explain each new term before using it, and add one more worked example.'});
  const chips=['Go slower and in smaller steps','Use simpler words','Add more examples','Explain the maths step by step','Make it shorter','Go a bit deeper'];
  const row=h('div',{class:'pills'},...chips.map(c=>h('button',{type:'button',class:'pill',onclick:()=>{const v=ta.value.trim();ta.value=(v?v+(/[.!?]$/.test(v)?' ':'. '):'')+c+'.';ta.focus()}},c)));
  const go=()=>{const fb=ta.value;close();teach(id,fb)};
  ov.append(h('div',{class:'card'},
    h('h1',{},'↻ Regenerate lesson'),
    h('p',{},`What should be different about the lesson on “${n.title}”? Tell Prof. Mavie anything: too fast, too hard, too abstract, missing examples. Leave it empty to simply write a new version.`),
    row,
    h('label',{},'Your feedback (optional)'),ta,
    h('div',{class:'actions'},h('button',{class:'primary',onclick:go},'Regenerate'),h('button',{onclick:close},'Cancel'))));
  document.body.append(ov);ta.focus();
}
function lessonPlain(n){return n.lesson.text.replace(/^\s*\[\[img:\d+\]\]\s*$/gm,'').replace(/\n{3,}/g,'\n\n').trim()}
function lessonCtx(n,force){
  if(!n||!n.lesson)return;
  ensureSystem();
  if(!force&&chat.messages.some(m=>m.role==='assistant'&&m.content===lessonPlain(n)))return;
  seedIfFresh(n);
  chat.messages.push({role:'user',content:`Teach me “${n.title}” (path: ${pathStr(n)}).`},{role:'assistant',content:lessonPlain(n)});
}
/* the lesson as a message-like object, so it can be emptied and revealed in step with the voice (kept in memory only, never saved) */
const lessonTalks=new Map();
function lessonTalk(n){
  const L=n.lesson;let t=lessonTalks.get(n.id);
  if(!t||t.content!==L.text){t={content:L.text,images:L.images,talk:null};lessonTalks.set(n.id,t)}
  return t;
}
function lessonBlock(n){
  const lt=lessonTalk(n),L=n.lesson,srcs=(L.sources||[]).filter(s=>s&&/^https?:\/\//i.test(s.url||''));
  return h('div',{},
    h('div',{class:'label'},'📚 Lesson'+(L.web?'':' (no web sources)')),
    h('div',{class:'lessonwrap'},
      h('div',{class:'lesson'},talkBody(lt,{watch:true})),
      audioPlayer(lessonPlain(n),{reveal:lt,replay:true,sticky:true})),   /* under the text, and pinned to the bottom of the panel while the lesson is on screen */
    srcs.length?h('div',{class:'label'},'Sources'):null,
    srcs.length?h('ol',{class:'srcs'},...srcs.map(s=>h('li',{},h('a',{href:s.url,target:'_blank',rel:'noopener noreferrer'},s.title||s.url)))):null,
    null);
}
function askAboutLesson(id){openTeacher(id);enqueue(async()=>lessonCtx(S.nodes[id]))}