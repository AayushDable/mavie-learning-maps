'use strict';
/* Learner customization (optional, off by default): chosen on the start screen (“Customize learning” vs “Learn from basics”), or later via the 🎯 chip / Preferences tab.
   The answers live in S.profile and are written into the system prompt (see llm.js), so they ride along with
   EVERY request as part of the one shared chat context and never need their own calls (prompt caching stays intact).
   The only separate request is the one-off question generator below, which runs before any chat exists. */
const mkQ=(id,q,type,opts)=>({id,q,type,opts,sel:[],other:''});
const fixedQs=()=>[
  mkQ('goal','What is your main goal with this?','single',['Build real projects','Use it in a job or career','Pass an exam or course','Understand it deeply, out of curiosity','Just exploring']),
  mkQ('level','Where are you starting from?','single',['Complete beginner','I know the basics','Intermediate','Advanced, filling gaps']),
  mkQ('balance','How much theory vs. practice?','single',['Hands-on first, theory only when needed','A balanced mix','Theory first, I want the why'])
];
function cleanProfile(p){
  if(!p||!Array.isArray(p.qs))return null;
  const qs=p.qs.map((q,i)=>q&&q.q&&Array.isArray(q.opts)?{id:String(q.id||'q'+i),q:String(q.q).slice(0,160),type:q.type==='multi'?'multi':'single',opts:q.opts.map(o=>String(o).slice(0,80)).filter(Boolean).slice(0,6),sel:(Array.isArray(q.sel)?q.sel:[]).map(String),other:String(q.other||'').slice(0,200)}:null).filter(q=>q&&q.opts.length);
  return qs.length?{qs}:null;
}
const answerOf=q=>[...q.sel,q.other.trim()].filter(Boolean).join(', ');
const profileLines=p=>p?p.qs.map(q=>[q,answerOf(q)]).filter(x=>x[1]).map(([q,a])=>`- ${q.q} ${a}`):[];
/* the block that goes into the system prompt ('' when the learner skipped or answered nothing) */
function profileBlock(){
  const L=profileLines(S.profile);if(!L.length)return '';
  return `\n\nLEARNER CUSTOMIZATION (optional; the learner chose to tell you this about themselves, so treat it as helpful guidance):\n${L.join('\n')}\nFor sub-topic lists: favour the areas they picked and leave out what they say they already know. For lessons, explanations and answers: assume they already know whatever they said they know and do not re-teach it, and let their goal and their theory/practice preference shape the examples and emphasis. This changes WHAT you can take for granted, not HOW you teach: every new idea is still built up from its core, with the steps it depends on, never rushed or skipped.`;
}
/* one-off request: subject-specific questions. Falls back to the fixed ones alone if anything goes wrong. */
async function profileQuestions(subject,hint){
  let extra=[];
  try{
    offChat=true;
    const res=parseJSON(await callOnce([
      {role:'system',content:'You help set up a personalised learning map. Reply with ONLY valid JSON: no prose, no markdown fences.'},
      {role:'user',content:`A learner wants to learn “${subject}”.${hint?` They already said: ${hint}.`:''}\nWrite 3 or 4 multiple-choice questions whose answers would most change WHICH sub-topics belong on their learning map for this exact subject. Good examples: which branch or area they care about, what they want to use it for, what they have already used or know, which tools or context apply. Make the options concrete and specific to this subject (2 to 5 short options each, max 8 words per option). Do NOT ask about their goal, their level, or theory vs. practice, because those are asked separately.\nReply with ONLY a JSON array of objects: {"q": question, "type": "single" or "multi", "options": [..]}.`}]));
    const list=Array.isArray(res)?res:(res&&(res.questions||res.items))||[];
    extra=list.slice(0,4).map((x,i)=>x&&x.q&&Array.isArray(x.options)&&x.options.length>=2?mkQ('ai'+i,String(x.q).slice(0,160),x.type==='multi'?'multi':'single',x.options.map(o=>String(o).slice(0,80)).slice(0,5)):null).filter(Boolean);
  }catch(e){}finally{offChat=false}
  return[...extra,...fixedQs()];
}
/* the question blocks (pills + "other" box), shared by the creation card and the Learning tab in Preferences */
function profileBlocks(qs){
  return qs.map(q=>{
    const btns=[],paint=()=>btns.forEach(b=>b.classList.toggle('on',q.sel.includes(b.dataset.v)));
    q.opts.forEach(o=>btns.push(h('button',{type:'button',class:'pill','data-v':o,onclick:()=>{const i=q.sel.indexOf(o);if(q.type==='multi'){if(i>=0)q.sel.splice(i,1);else q.sel.push(o)}else q.sel=i>=0?[]:[o];paint()}},o)));
    paint();
    const other=h('input',{type:'text',class:'pother',placeholder:'Other, or add detail (optional)',value:q.other});
    other.addEventListener('input',()=>{q.other=other.value});
    return h('div',{class:'pq'},h('div',{class:'pqt'},q.q+(q.type==='multi'?' (pick any)':'')),h('div',{class:'pills'},...btns),other);
  });
}
/* ---------- Learning tab in Preferences (also opened by the 🎯 chip and the menu item) ---------- */
let learnDraft=null;/* working copy, applied only when Preferences is saved */
function renderLearnPane(){
  const box=$('#paneLearn');box.replaceChildren();
  if(!S.rootId){learnDraft=null;box.append(h('p',{},'Open or create a map first. Learning preferences belong to each map.'));return}
  if(!learnDraft)learnDraft={hint:S.hint||'',qs:JSON.parse(JSON.stringify((S.profile&&S.profile.qs)||fixedQs()))};
  const hint=h('input',{type:'text',value:learnDraft.hint,placeholder:'e.g. beginner, practical, ~3 months, I know Python'});
  hint.addEventListener('input',()=>{learnDraft.hint=hint.value});
  const nothing=!learnDraft.hint.trim()&&!learnDraft.qs.some(q=>q.sel.length||q.other.trim());
  box.append(h('div',{style:'border:1px solid var(--line);background:var(--panel2);border-radius:10px;padding:10px 12px;margin:0 0 12px;font-size:13px;line-height:1.55'},
      h('b',{},'Optional. Most people should leave this empty.'),h('br'),
      'With nothing filled in, every lesson starts from the basics and builds up step by step, which is the best way to learn a subject properly. ',
      'If you customize, the lessons will ',h('b',{},'assume you already know'),' the things you tell Prof. Mavie here (your level, what you have used, what you want to skip) and may not explain them again. ',
      'Only do this if you are confident about those basics.',
      nothing?h('div',{style:'margin-top:6px;color:var(--mut)'},'Right now: not customized (learning from the basics).'):h('div',{style:'margin-top:8px'},h('button',{type:'button',class:'btn',onclick:()=>{learnDraft.hint='';learnDraft.qs.forEach(q=>{q.sel=[];q.other=''});renderLearnPane()}},'Clear everything and learn from the basics'))),
    h('p',{},`Tell Prof. Mavie what you already know about “${S.subject}”, and what you are after. This steers every new sub-topic, lesson and answer. Topics already on the map stay as they are.`),
    h('label',{},'Focus / constraints (free text)'),hint,...profileBlocks(learnDraft.qs));
  if(!learnDraft.qs.some(q=>q.id.startsWith('ai')))
    box.append(h('button',{type:'button',class:'btn',style:'margin-top:12px',onclick:async e=>{
      const b=e.currentTarget,l=b.textContent;b.disabled=true;b.textContent='Thinking…';
      const qs=(await profileQuestions(S.subject,learnDraft?learnDraft.hint:'')).filter(q=>q.id.startsWith('ai'));
      if(!learnDraft)return;
      if(qs.length)learnDraft.qs=[...qs,...learnDraft.qs];
      renderLearnPane();if(!qs.length)toast('Could not get subject-specific questions right now.',{kind:'err'})}},'✨ Suggest questions for this subject'));
}
/* returns true if there was something to apply */
function saveLearn(){
  if(!learnDraft)return false;
  S.hint=learnDraft.hint.trim();S.profile=cleanProfile({qs:learnDraft.qs});learnDraft=null;
  /* both live in the system prompt, so refresh it in place: the chat keeps its history and only the cached prefix is rebuilt once */
  if(chat.messages.length&&chat.messages[0].role==='system')chat.messages[0]={role:'system',content:sysPrompt()};
  refresh();return true;
}
const openProfileEditor=()=>openSettings('learn');
