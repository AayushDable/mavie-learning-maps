'use strict';
/* Autosave, save/load, exports */
/* ---------- save / load / export ---------- */
let saveT=null;
let saveWarned=false;
function saveSoon(){clearTimeout(saveT);saveT=setTimeout(()=>{if(S.rootId)try{LS.setItem('mm.map',JSON.stringify(S))}catch{if(!saveWarned){saveWarned=true;toast('Autosave failed (browser storage is full or blocked). Use ⋯ Menu → Save map to keep your work.',{kind:'err',ms:9000})}}},400)}
function download(name,text,type){const a=h('a',{href:URL.createObjectURL(new Blob([text],{type})),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
const slug=s=>(s||'map').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'map';
function adopt(m){
  if(!m||!m.nodes||!m.rootId||!m.nodes[m.rootId])throw new Error('This file is not a valid mindmap.');
  let max=0;for(const id in m.nodes){const n=m.nodes[id];n.children=Array.isArray(n.children)?n.children.filter(c=>m.nodes[c]):[];n.status=['todo','progress','done'].includes(n.status)?n.status:'todo';n.explanation=n.explanation||'';n.notes=n.notes||'';n.lesson=(n.lesson&&typeof n.lesson.text==='string')?n.lesson:null;n.practical=(n.practical&&typeof n.practical.text==='string')?n.practical:null;n.images=(Array.isArray(n.images)?n.images:[]).filter(i=>i&&/^https?:\/\//i.test(i.src||''));n.desc=n.desc||'';n.hours=n.hours||0;n.difficulty=normDiff(n.difficulty);const k=parseInt(String(id).replace(/\D/g,''),10);if(k>max)max=k}
  S={subject:m.subject||m.nodes[m.rootId].title,hint:m.hint||'',profile:cleanProfile(m.profile),trail:cleanTrail(m.trail),rootId:m.rootId,nextId:Math.max(m.nextId||1,max+1),nodes:m.nodes};
  sel=S.rootId;recs=[];undoStack=[];busy.clear();newChat(true);$('#start').classList.add('hidden');toMapNow();refresh();renderRecs();fit();
}
$('#bSave').onclick=()=>{if(!S.rootId)return;download(`mindmap-${slug(S.subject)}.json`,JSON.stringify({app:'learning-mindmap',version:1,savedAt:new Date().toISOString(),map:S},null,1),'application/json');toast('Saved.')};
const pickFile=()=>$('#file').click();
$('#bLoad').onclick=pickFile;$('#bStartLoad').onclick=pickFile;
$('#file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const j=JSON.parse(await f.text());adopt(j.map||j);toast('Loaded “'+S.subject+'”')}catch(err){toast(err.message||'Could not read that file.',{kind:'err'})}};
$('#bMd').onclick=()=>{if(!S.rootId)return;const L=['# '+S.subject+' — learning map',''];(function w(id,d){const n=S.nodes[id];if(id!==S.rootId)L.push(`${'  '.repeat(d-1)}- [${n.status==='done'?'x':' '}] **${n.title}**${n.hours?` (~${n.hours}h)`:''}${n.desc?` — ${n.desc}`:''}${n.lesson?' 📚':''}${n.practical?' 🛠':''}`);n.children.forEach(c=>w(c,d+1))})(S.rootId,0);download(`mindmap-${slug(S.subject)}.md`,L.join('\n'),'text/markdown')};

$('#bNotes').onclick=()=>{
  if(!S.rootId)return;
  const L=['# '+S.subject+' — study notes','',`_Exported ${new Date().toLocaleDateString()} · ${pct(S.rootId)}% complete_`,''];
  if((S.trail||[]).length)L.push('## Learning trail','',...S.trail.map((e,i)=>`${i+1}. ${e.title}`),'');
  let any=false;
  (function w(id,d){const n=S.nodes[id];
    if(n.lesson||n.practical||n.explanation||n.notes.trim()){
      any=true;L.push('#'.repeat(Math.min(6,d+2))+' '+n.title+(n.status==='done'?' ✅':''),'');
      if(n.explanation)L.push('> '+n.explanation.replace(/\n+/g,' '),'');
      if(n.lesson)L.push(lessonPlain(n).replace(/^#{1,6}\s+(.*)$/gm,'**$1**'),'');
      const srcs=n.lesson?(n.lesson.sources||[]).filter(s=>s&&/^https?:\/\//i.test(s.url||'')):[];
      if(srcs.length)L.push('Sources:',...srcs.map((s,i)=>`${i+1}. [${s.title||s.url}](${s.url})`),'');
      if(n.practical){L.push('**🛠 Practical**','',practicalPlain(n).replace(/^#{1,6}\s+(.*)$/gm,'**$1**'),'');
        const rs=(n.practical.resources||[]).filter(r=>r&&/^https?:\/\//i.test(r.url||''));
        if(rs.length)L.push('Practice material:',...rs.map(r=>`- [${r.title||r.url}](${r.url})${r.note?' — '+r.note:''}`),'')}
      if(n.notes.trim())L.push('**My notes:**','',n.notes.trim(),'');
    }
    n.children.forEach(c=>w(c,d+1))})(S.rootId,0);
  if(!any){toast('Nothing to export yet. Generate a lesson or explanation first.');return}
  download(`study-notes-${slug(S.subject)}.md`,L.join('\n'),'text/markdown');
};
