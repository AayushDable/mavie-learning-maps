'use strict';
/* Test me quizzes */
/* ---------- "Test me": pass a short quiz and the topic counts as done ---------- */
const TEST_PASS=.8;
async function makeTest(n,topic='',count=5,store=true){
  const custom=!!topic&&topic.trim().toLowerCase()!==n.title.toLowerCase(),subj=custom?topic.trim():n.title;
  const base=custom?`Test the core ideas someone should understand about this topic at a ${n.difficulty||'beginner'} level. It sits inside the learning-map topic “${n.title}”, so use that as context.`:n.lesson?`Base the questions on this lesson the learner just read:\n<lesson>\n${lessonPlain(n).slice(0,6000)}\n</lesson>`:n.practical?`The learner just worked through this hands-on practical. Test the understanding behind it (why each step is done, what results mean, common pitfalls), not exact commands:\n<practical>\n${practicalPlain(n).slice(0,6000)}\n</practical>`:`There is no lesson, so test the core ideas someone should understand after studying this topic at a ${n.difficulty||'beginner'} level.`;
  const p=`Write a short test for “${subj}” (path: ${pathStr(n)}) that checks real understanding.\n${base}\n\nRules: exactly ${count} multiple-choice questions, ordered easy to hard. Test understanding and reasoning (what happens, why, which one applies), not memorised trivia or exact wording. Each question has exactly 4 options with exactly one clearly correct answer; the wrong options must be plausible mistakes, never jokes, and never "all of the above" or "none of the above". Keep questions and options short. Use LaTeX math as $...$ only if a formula is really needed. For each question add "why": one or two friendly sentences explaining the correct answer.\nReply with ONLY JSON: {"questions":[{"q":"...","options":["...","...","...","..."],"answer":<index 0-3 of the correct option>,"why":"..."}]}`;
  const res=await chatAsk(p,{node:n,json:true,store});
  const list=Array.isArray(res)?res:(res.questions||[]),out=[];
  for(const it of list){
    if(!it||typeof it.q!=='string'||!Array.isArray(it.options))continue;
    const opts=it.options.map(String).filter(Boolean).slice(0,5),a=parseInt(it.answer,10);
    if(opts.length<2||!(a>=0&&a<opts.length))continue;
    const idx=opts.map((_,i)=>i);for(let i=idx.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}
    out.push({q:it.q,options:idx.map(i=>opts[i]),answer:idx.indexOf(a),why:String(it.why||'')});
  }
  if(out.length<Math.min(3,count))throw new Error('The model did not produce a usable test. Try again.');
  return out.slice(0,count);
}
function teacherQuiz(id,topic,count){return runTask(id,async()=>{const n=S.nodes[id];if(!n)return;openTest(id,await makeTest(n,topic,count),{award:false,title:topic,topic})})}
function takeTest(id){
  return runTask(id,async()=>{const n=S.nodes[id];if(!n)return;openTest(id,await makeTest(n))});
}
function openTest(id,qs,opts={}){
  const n=S.nodes[id],need=Math.ceil(qs.length*TEST_PASS),picks=qs.map(()=>-1),award=opts.award!==false,qtitle=opts.title||n.title;
  const card=h('div',{class:'card quiz'}),ov=h('div',{class:'overlay'},card),close=()=>ov.remove();
  document.body.append(ov);
  function drawQuiz(){
    card.innerHTML='';
    const sub=h('button',{class:'primary',disabled:true,onclick:grade},'Submit answers');
    card.append(h('h1',{},'🧪 Quick test: '+qtitle),h('p',{},`Get at least ${need} of ${qs.length} right`+(award?' and this topic is marked as done.':'.')));
    qs.forEach((q,qi)=>card.append(h('div',{class:'qq'},
      h('div',{class:'qt'},`${qi+1}. `,mdToDom(q.q)),
      ...q.options.map((o,oi)=>h('label',{class:'qo'},h('input',{type:'radio',name:'q'+qi,onchange:()=>{picks[qi]=oi;sub.disabled=picks.some(x=>x<0)}}),mdToDom(o))))));
    card.append(h('div',{class:'actions'},sub,h('button',{onclick:close},'Cancel')));
  }
  function grade(){
    const score=qs.reduce((t,q,i)=>t+(picks[i]===q.answer?1:0),0),pass=score>=need;
    if(award&&(pass||!(n.test&&n.test.passed)))n.test={passed:pass,score,total:qs.length,at:Date.now()};
    if(award&&pass)n.status='done';
    refresh();
    if(award&&pass)toast(`Test passed (${score}/${qs.length}). “${n.title}” is marked as done.`);
    card.innerHTML='';
    card.append(h('h1',{},pass?'🎉 You passed!':'Not quite yet'),
      h('div',{class:'score'},`You got ${score} of ${qs.length} right.`+(pass?(award?' This topic is now marked as done.':''):` You need ${need} to pass, so have a look at what tripped you up.`)));
    qs.forEach((q,qi)=>{const ok=picks[qi]===q.answer;
      card.append(h('div',{class:'qq '+(ok?'ok':'bad')},
        h('div',{class:'qt'},(ok?'✓ ':'✗ ')+`${qi+1}. `,mdToDom(q.q)),
        h('div',{class:'qa'},'Your answer: ',mdToDom(q.options[picks[qi]])),
        ok?null:h('div',{class:'qa'},'Correct answer: ',mdToDom(q.options[q.answer])),
        q.why?h('div',{class:'qw'},mdToDom(q.why)):null))});
    const missed=qs.map((q,i)=>[q,i]).filter(([q,i])=>picks[i]!==q.answer);
    card.append(h('div',{class:'actions'},
      pass?h('button',{class:'primary',onclick:close},'Close'):h('button',{class:'primary',onclick:()=>{close();award?takeTest(id):teacherQuiz(id,opts.topic,qs.length)}},'Try a new test'),
      missed.length?h('button',{onclick:()=>{close();openTeacher(id);teacherSend(`I just took a quick test on this topic and missed ${missed.length} question(s). Please go through them with me one at a time, starting with the first, and help me really understand each one rather than just handing over the answer:\n`+missed.map(([q,i])=>`- Question: ${q.q} | I answered: ${q.options[picks[i]]} | Correct answer: ${q.options[q.answer]}`).join('\n'))}},'🎓 Go through what I missed with the AI Teacher'):null,
      pass?null:h('button',{onclick:close},'Close')));
  }
  drawQuiz();
}
