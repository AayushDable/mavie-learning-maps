'use strict';
/* Start screen, preferences, toast, theme, boot */
/* ---------- start screen ---------- */
function beginMap(s,hint,profile){
  wizShow(false);
  S={subject:s,hint,profile,trail:[],rootId:null,nextId:1,nodes:{}};S.rootId=addNode(null,{title:s,desc:'Your learning subject'});
  sel=S.rootId;recs=[];undoStack=[];busy.clear();newChat(true);$('#start').classList.add('hidden');toMapNow();refresh();renderRecs();fit();teacherGreet();toast('Right-click the root node and choose “Explore” to begin.')}
/* ---------- creation wizard: subject → how to learn → (optional) one question per screen → start ---------- */
let wizTok=0;/* bumps whenever the wizard is left, so a slow question request can't pop up after Back */
const wizShow=on=>{$('#step0').style.display=on?'none':'';$('#wiz').style.display=on?'':'none';if(!on){wizTok++;$('#inSubject').focus()}};
function wizDots(i,n){return h('div',{class:'wizdots','aria-label':`Step ${i+1} of ${n}`},...Array.from({length:n},(_,k)=>h('span',{class:k<i?'done':k===i?'now':''})))}
function wizNav(...btns){return h('div',{class:'actions'},...btns)}
function wizOpt(icon,title,desc,go,rec){return h('button',{type:'button',class:'wizopt',onclick:go},h('span',{class:'wizic'},icon),h('span',{},h('b',{},title),rec?h('em',{},' Recommended'):'',h('small',{},desc)))}
function wizChoose(s){
  $('#wiz').replaceChildren(wizDots(1,3),h('h1',{},`How do you want to learn “${s.length>40?s.slice(0,38)+'…':s}”?`),h('p',{},'You can change this any time later in Preferences.'),
    wizOpt('📘','Learn from basics','Every lesson starts from the ground up and builds step by step.',()=>beginMap(s,'',null),true),
    wizOpt('🎯','Customize learning','Answer a few quick questions so Prof. Mavie can skip what you already know.',()=>wizCustom(s)),
    wizNav(h('button',{type:'button',onclick:()=>wizShow(false)},'← Back')));
  wizShow(true)}
async function wizCustom(s){
  const tok=++wizTok;
  $('#wiz').replaceChildren(wizDots(2,3),h('h1',{},'Thinking up a few questions…'),h('p',{},'Just a moment. Nothing to prepare, and you can skip any of them.'),wizNav(h('button',{type:'button',onclick:()=>{wizTok++;wizChoose(s)}},'← Back')));
  const qs=await profileQuestions(s,'');
  if(tok!==wizTok)return;
  wizQ(s,qs,0,{hint:''})}
function wizQ(s,qs,i,st){
  const total=qs.length+1,w=$('#wiz');
  if(i>=qs.length)return wizFinal(s,qs,st);
  const q=qs[i],body=h('div',{},...profileBlocks([q]));
  const next=h('button',{type:'button',class:'primary',onclick:()=>wizQ(s,qs,i+1,st)});
  const paint=()=>{next.textContent=(q.sel.length||q.other.trim())?'Next →':'Skip →'};paint();
  body.addEventListener('click',()=>setTimeout(paint));body.addEventListener('input',paint);
  w.replaceChildren(wizDots(2,3),h('div',{class:'wizcount'},`Question ${i+1} of ${qs.length}`),body,
    wizNav(h('button',{type:'button',onclick:()=>i?wizQ(s,qs,i-1,st):wizChoose(s)},'← Back'),next,
      h('button',{type:'button',class:'wizlink',onclick:()=>beginMap(s,'',null)},'Skip customizing')))}
function wizFinal(s,qs,st){
  const L=profileLines({qs}),hint=h('input',{type:'text',value:st.hint,placeholder:'e.g. beginner, practical, ~3 months, I know Python'});
  hint.addEventListener('input',()=>{st.hint=hint.value});
  $('#wiz').replaceChildren(wizDots(2,3),h('h1',{},'Anything else?'),h('p',{},'Optional. A focus or constraint for Prof. Mavie.'),hint,
    h('div',{class:'wizsum'},L.length?h('div',{},h('b',{},'Your choices'),...L.map(l=>h('div',{},l.replace(/^- /,'• ')))):'Nothing selected, so every lesson will start from the basics.'),
    wizNav(h('button',{type:'button',onclick:()=>wizQ(s,qs,qs.length-1,st)},'← Back'),
      h('button',{type:'button',class:'primary',onclick:()=>{const hv=st.hint.trim();beginMap(s,hv,L.length||hv?cleanProfile({qs}):null)}},'Start mapping')));
  hint.focus()}
$('#bStart').onclick=()=>{const s=$('#inSubject').value.trim();if(!s){$('#inSubject').focus();return}wizChoose(s)};
$('#inSubject').addEventListener('keydown',e=>{if(e.key==='Enter')$('#bStart').click()});
try{const m=JSON.parse(LS.getItem('mm.map')||'null');if(m&&m.rootId&&m.nodes&&m.nodes[m.rootId]){const b=$('#bResume');b.style.display='';b.textContent='Resume “'+(m.subject||'last map').slice(0,28)+'”';b.onclick=()=>{try{adopt(m)}catch(e){toast(e.message,{kind:'err'})}}}}catch{}

/* ---------- preferences (client-side only) ---------- */
const eng=$('#sEngine');for(const k in ENGINES)eng.append(h('option',{value:k},ENGINES[k][0]));
eng.onchange=()=>{$('#sCustom').style.display=eng.value==='custom'?'':'none'};
/* Programmer specific features: the checkbox is added here so no HTML change is needed */
const progBox=h('input',{type:'checkbox',id:'sProg'});
{const a=$('#sCache'),row=h('label',{style:'display:flex;gap:8px;align-items:center;margin-top:12px'},progBox,h('span',{},h('b',{},'Programmer features'),' · show “💻 Simulate code run” (a fake terminal where the AI plays the machine)'));
 if(a)(a.closest('label')||a.parentElement).after(row)}
function setTab(t){$('#paneGen').style.display=t==='learn'?'none':'';$('#paneLearn').style.display=t==='learn'?'':'none';$('#tabGen').classList.toggle('on',t!=='learn');$('#tabLearn').classList.toggle('on',t==='learn');if(t==='learn')renderLearnPane()}
$('#tabGen').onclick=()=>setTab('gen');$('#tabLearn').onclick=()=>setTab('learn');$('#bLearn').onclick=()=>openSettings('learn');
function openSettings(tab){learnDraft=null;setTab(tab);progBox.checked=cfg.progMode!==false;eng.value=cfg.engine;$('#sCustom').value=cfg.custom;$('#sCtx').value=cfg.ctxLimit;$('#sCache').checked=cfg.cacheCtl;$('#sExaN').value=cfg.exaN||5;eng.onchange();$('#settings').classList.remove('hidden')}
function closeSettings(){learnDraft=null;$('#settings').classList.add('hidden');renderTop()}
$('#sSave').onclick=()=>{cfg.engine=eng.value;cfg.custom=$('#sCustom').value.trim();cfg.ctxLimit=Math.max(1000,parseInt($('#sCtx').value,10)||32000);cfg.cacheCtl=$('#sCache').checked;cfg.progMode=progBox.checked;renderPanel();cfg.exaN=Math.min(10,Math.max(1,parseInt($('#sExaN').value,10)||5));saveCfg();const learned=saveLearn();closeSettings();toast(learned?'Preferences saved. New sub-topics and lessons will follow your learning preferences.':'Preferences saved.')};
$('#sClose').onclick=closeSettings;$('#bSet').onclick=()=>openSettings();

/* ---------- toast ---------- */
function toast(msg,{kind='',label='',action=null,ms=5000}={}){const t=h('div',{class:'toast '+kind},msg,label&&h('button',{onclick:()=>{t.remove();action&&action()}},label));$('#toasts').append(t);setTimeout(()=>t.remove(),ms)}

/* ---------- theme ---------- */
function applyTheme(){document.documentElement.dataset.theme=cfg.theme==='dark'?'dark':'light';$('#bTheme').textContent=cfg.theme==='dark'?'🌙 Mode: Dark':'☀️ Mode: Light';$('#bTheme').title=cfg.theme==='dark'?'Switch to light theme':'Switch to dark theme'}
$('#bTheme').onclick=()=>{cfg.theme=cfg.theme==='dark'?'light':'dark';saveCfg();applyTheme()};
applyTheme();
document.fonts&&document.fonts.ready.then(()=>{for(const k in _mc)delete _mc[k];if(S.rootId)render()});
/* ---------- boot ---------- */
renderTop();renderPanel();
window.addEventListener('load',()=>{try{renderPanel()}catch{}});