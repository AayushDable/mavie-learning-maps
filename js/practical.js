'use strict';
/* Practicals: hands-on worksheets for topics that are about doing, not reading.
   Like a lesson it is web-search backed, but it searches twice: once for good exercises / tutorials, and once for the
   practice MATERIAL itself (datasets, starter files, tools, templates, sample projects). Stored on the node as n.practical. */

/* where a “search:” resource line may point. Links are built here, never invented by the model */
const PRAC_SITES={
  kaggle:q=>'https://www.kaggle.com/search?q='+encodeURIComponent(q),
  github:q=>'https://github.com/search?q='+encodeURIComponent(q)+'&type=repositories',
  huggingface:q=>'https://huggingface.co/datasets?search='+encodeURIComponent(q),
  youtube:q=>'https://www.youtube.com/results?search_query='+encodeURIComponent(q),
  google:q=>'https://www.google.com/search?q='+encodeURIComponent(q)
};
const PRAC_SITE_NAMES={kaggle:'Kaggle',github:'GitHub',huggingface:'Hugging Face',youtube:'YouTube',google:'Google'};
/* the topic with its parent for context, same idea as lessonQuery */
function practicalHead(n){
  const par=n.parent&&S.nodes[n.parent];
  const head=par&&par.id!==S.rootId?`${par.title}: ${n.title}`:n.title;
  return head.toLowerCase().includes(String(S.subject).toLowerCase())?head:`${head} in ${S.subject}`;
}
const practicalQueries=n=>{const head=practicalHead(n);return[
  `Hands-on practice exercises and project ideas for ${head}`,
  `Free datasets, starter files, sample data or tools to practice ${head}`
]};
/* the model ends its text with a RESOURCES block: one line per resource, either “[n] | note” (a web source it was given) or “search:site | query | note” */
function splitPractical(raw,src){
  let text=String(raw).replace(/<think>[\s\S]*?<\/think>/gi,'').trim(),block='';
  const m=text.match(/\n[ \t#*]*RESOURCES[ \t*:]*\n([\s\S]*)$/i);
  if(m){block=m[1];text=text.slice(0,m.index).trim()}
  const res=[],seen=new Set();
  const add=(title,url,note)=>{if(!/^https?:\/\//i.test(url)||seen.has(url))return;seen.add(url);res.push({title:String(title).slice(0,120),url,note:String(note||'').trim().slice(0,220)})};
  for(const ln of block.split('\n')){
    const l=ln.replace(/^\s*[-*•\d.)]+\s*/,'').trim();if(!l)continue;
    let k=/^\[(\d+)\]\s*\|?\s*(.*)$/.exec(l);
    if(k){const s=src[+k[1]-1];if(s)add(s.title||s.url,s.url,k[2]);continue}
    k=/^search:\s*([a-z]+)\s*\|\s*([^|]+?)\s*(?:\|\s*(.*))?$/i.exec(l);
    if(k&&PRAC_SITES[k[1].toLowerCase()]){const site=k[1].toLowerCase(),q=k[2].trim().slice(0,120);add(`Search ${PRAC_SITE_NAMES[site]}: ${q}`,PRAC_SITES[site](q),k[3])}
  }
  return{text,resources:res};
}
function teachPractical(id,feedback=''){
  setMode('page');select(id);trailAdd(id);
  return runTask(id,()=>practicalCore(id,feedback));
}
/* the practical itself, without the task queue, so the AI Teacher's create_practical tool can run it inside its own turn */
async function practicalCore(id,feedback=''){
  feedback=String(feedback||'').trim().slice(0,1500);
  const n=S.nodes[id];if(!n)return;
  if(!n.explanation){
    try{await explainCore(id);renderPanel();saveSoon()}
    catch(e){toast((e.message||String(e))+' Skipping the explanation and writing the practical.',{kind:'err',ms:6000})}
  }
  /* two searches in parallel: how to practise it, and what to practise on */
  const [q1,q2]=practicalQueries(n);
  const got=await Promise.allSettled([exaSearch(q1,{n:4,imageLinks:0}),exaSearch(q2,{n:6,imageLinks:0})]);
  const seen=new Set(),src=[];
  for(const g of got)if(g.status==='fulfilled')for(const s of g.value.sources){if(seen.has(s.url))continue;seen.add(s.url);src.push(s)}
  if(got.every(g=>g.status==='rejected'))toast((got[0].reason&&got[0].reason.message||'Search failed.')+' Writing the practical without web sources.',{kind:'err',ms:8000});
  const sources=src.slice(0,10);
  const ctx=sources.length?'Web sources (facts, exercise ideas, and places to get practice material; ignore anything irrelevant):\n'+sources.map((s,i)=>`[${i+1}] ${s.title} — ${s.url}\n${s.hl||'(no excerpt)'}`).join('\n\n'):'No web sources are available. Write the practical from your own knowledge, and only point to material through “search:” lines.';
  const prev=feedback&&n.practical?practicalPlain(n).slice(0,6000):'';
  const rev=feedback?`\n\nLEARNER FEEDBACK: the learner already tried an earlier practical on this topic and asked for a new one. In their own words:\n<feedback>\n${feedback}\n</feedback>${prev?`\nThe earlier practical, for reference:\n<previous_practical>\n${prev}\n</previous_practical>`:''}\nWrite a fresh practical that genuinely fixes what they raised. Where their feedback conflicts with the guidance above, follow their feedback. Do not mention the earlier practical or the feedback.`:'';
  const lessonNote=n.lesson?`\nThe learner has read the lesson on this topic (it is in the conversation above), so build on it and do not re-teach it.`:'';
  const p=`Write a hands-on PRACTICAL (a worksheet the learner does, not an article they read) for “${n.title}” (path: ${pathStr(n)}) for a ${n.difficulty||'beginner'} learner, unless the learner focus above says otherwise.${lessonNote}\n${ctx}\n\n${continuityText(id)}WHAT A GOOD PRACTICAL DOES: the learner finishes it having actually DONE the thing and can show the result. It is a short guided build: concrete tasks, in order, each one a little harder than the last, each with a way to check it worked. It never leaves the learner staring at a blank page: say exactly what to open, what to type or make, and what they should see.\n\nSHAPE (use light markdown with ## headings, and make headings specific to this topic):\n1. A one-or-two sentence goal: what they will have made or be able to do at the end, and roughly how long it takes.\n2. “What you need”: the tools, software, accounts, files or data required. Name the specific practice material, such as a dataset, starter files, a template or sample project, and cite where to get it as [n] from the web sources. If no concrete source fits, say what kind of material to look for.\n3. “Setup”: the smallest steps to get ready (skip if there is nothing to set up).\n4. “Tasks”: 3-6 numbered tasks, easy to harder. Each says what to do in plain, exact words, gives a tiny hint where people usually get stuck (no full solutions), and ends with “You should see…” or a check so they know it worked. Code, commands or formulas go in fenced code blocks or LaTeX only where genuinely needed.\n5. “Stretch it”: 1-2 optional harder ideas.\n6. “Reflect”: 2-3 questions to think about afterwards (no answers).\nAdapt this to the field: for data work use a real dataset and questions to answer; for programming a small project with checkpoints; for design, writing, music, science or lab work, a concrete brief with materials and success criteria. Pitch it at a newcomer's level unless the learner customization says otherwise, in plain, warm language. Keep it doable in one sitting: about 450-800 words.\n\nSOURCES: use them for facts, exercise ideas and where to find material. Cite inline as [1], [2], only cite sources you actually used, and never paste raw links into the text. Never invent a URL, dataset name or file that is not in the sources.\n\nRESOURCES: after the worksheet, end with a line containing only RESOURCES, then 2-6 lines, one per practice resource the learner could open. Two kinds are allowed:\n[n] | one short note on what it offers and how to use it   (n is a web source above)\nsearch:SITE | search words | one short note   (SITE is one of kaggle, github, huggingface, youtube, google; use it when no listed source is a concrete fit, for example search:kaggle | customer churn dataset | tabular data to practise cleaning and plotting)\nPick the site that actually holds this kind of material. Write nothing after the last resource line.${rev}`;
  const raw=await chatAsk(p,{node:n,store:false});
  const out=splitPractical(raw,sources);
  let resources=out.resources;
  if(!resources.length){/* never leave the learner without somewhere to start */
    const q=`${n.title} ${S.subject} practice exercises`.slice(0,120);
    resources=[{title:'Search Google: '+q,url:PRAC_SITES.google(q),note:'No concrete material was found automatically, so start here.'}];
  }
  n.practical={text:out.text,resources,sources:sources.map(({title,url,hl})=>({title,url,hl:String(hl||'').slice(0,300)})),web:sources.length>0,at:Date.now()};
  if(n.status==='todo')n.status='progress';
  trailAdd(id,'practical');
  chat.messages.push({role:'user',content:feedback?`Give me a practical for “${n.title}” again (path: ${pathStr(n)}). My feedback on the last one: ${feedback}`:`Give me a hands-on practical for “${n.title}” (path: ${pathStr(n)}).`},{role:'assistant',content:practicalPlain(n)});
  toast(`Practical ready: “${n.title}”`);
  if(teacher.open||teacher.log.length)teacher.log.push({role:'note',content:`🛠 Practical ready for “${n.title}”`});
}
/* “Regenerate Practical”: a window where the learner says what to change */
function regeneratePractical(id){
  const n=S.nodes[id];if(!n||busy.has(id))return;
  const ov=h('div',{class:'overlay'}),close=()=>ov.remove();
  const ta=h('textarea',{placeholder:'e.g. The dataset was too big for my laptop. Use something smaller, and add a task that plots the results.'});
  const chips=['Make it easier','Make it harder','Use different data or tools','Fewer, shorter tasks','More hints per step','Make it a bigger project'];
  const row=h('div',{class:'pills'},...chips.map(c=>h('button',{type:'button',class:'pill',onclick:()=>{const v=ta.value.trim();ta.value=(v?v+(/[.!?]$/.test(v)?' ':'. '):'')+c+'.';ta.focus()}},c)));
  const go=()=>{const fb=ta.value;close();teachPractical(id,fb)};
  ov.append(h('div',{class:'card'},
    h('h1',{},'↻ Regenerate practical'),
    h('p',{},`What should be different about the practical for “${n.title}”? Leave it empty to simply write a new version.`),
    row,h('label',{},'Your feedback (optional)'),ta,
    h('div',{class:'actions'},h('button',{class:'primary',onclick:go},'Regenerate'),h('button',{onclick:close},'Cancel'))));
  document.body.append(ov);ta.focus();
}
const practicalPlain=n=>n.practical.text.replace(/\n{3,}/g,'\n\n').trim();
function practicalCtx(n){
  if(!n||!n.practical)return;
  ensureSystem();
  if(chat.messages.some(m=>m.role==='assistant'&&m.content===practicalPlain(n)))return;
  seedIfFresh(n);
  chat.messages.push({role:'user',content:`Give me a hands-on practical for “${n.title}” (path: ${pathStr(n)}).`},{role:'assistant',content:practicalPlain(n)});
}
function practicalBlock(n){
  const P=n.practical,res=(P.resources||[]).filter(r=>r&&/^https?:\/\//i.test(r.url||'')),srcs=(P.sources||[]).filter(s=>s&&/^https?:\/\//i.test(s.url||''));
  return h('div',{},
    h('div',{class:'label'},'🛠 Practical'+(P.web?'':' (no web sources)')),
    h('div',{class:'lesson practical'},mdToDom(P.text)),
    res.length?h('div',{class:'label'},'Practice material & links'):null,
    res.length?h('ul',{class:'reslist'},...res.map(r=>h('li',{},h('a',{href:r.url,target:'_blank',rel:'noopener noreferrer'},r.title||r.url),r.note?h('span',{class:'resnote'},' — '+r.note):null))):null,
    srcs.length?h('div',{class:'label'},'Sources'):null,
    srcs.length?h('ol',{class:'srcs'},...srcs.map(s=>h('li',{},h('a',{href:s.url,target:'_blank',rel:'noopener noreferrer'},s.title||s.url)))):null);
}
function askAboutPractical(id){openTeacher(id);enqueue(async()=>practicalCtx(S.nodes[id]))}
