'use strict';
/* Floating quick chat blob and popup */
/* ---------- floating quick chat (blob + popup), shares teacher.log and the teacher agent with the sidebar chat ---------- */
const quickVisible=()=>!teacher.open&&!!S.rootId;/* the blob floats over the map too, not only beside the sidebar */
function syncQuickFocus(){
  /* nothing selected on the map (the learner clicked empty space): the chat keeps its last topic, or the main subject */
  if(!S.nodes[sel]){if(!S.nodes[teacher.focus])teacher.focus=S.rootId;return}
  if(teacher.focus!==sel){
    if(S.nodes[teacher.focus]&&teacher.log.length)teacher.log.push({role:'note',content:`Focus moved to “${S.nodes[sel].title}”`});
    teacher.focus=sel;
  }
}
/* repaint the teacher view that is on screen without rebuilding the page sidebar (that would reset the lesson scroll) */
function teacherPaint(){if(teacher.open)renderPanel();else syncQuick()}
function syncQuick(){
  const f=$('#fab'),q=$('#quick');if(!f||!q)return;
  const vis=quickVisible();
  f.style.display=vis?'flex':'none';   /* the blob stays: the chat opens beside it, like the teacher talking */
  q.style.display=vis&&quick.open?'flex':'none';
  f.classList.toggle('busy',!!teacher.busy);f.classList.toggle('ping',!!quick.unread);faceMood();
  if(vis&&quick.open){renderQuick();quickPlace()}
}
/* ---------- keep the reading position when switching between quick view and full view ----------
   Each rendered chat message carries data-i (its index in teacher.log). Before switching we remember which message is at the top of the
   screen (and how far into it we are); after the other view renders we scroll that same message to the same place. */
function chatAnchor(box,to){
  if(!box)return null;
  const top=box.getBoundingClientRect().top;
  for(const el of box.querySelectorAll('[data-i]')){
    const r=el.getBoundingClientRect();
    if(r.bottom>top+1){const off=r.top-top;return{i:+el.dataset.i,to,off:off>=0?off:0,frac:off<0&&r.height?-off/r.height:0}}
  }
  return null;
}
function chatRestore(box,a){
  const el=a&&box.querySelector(`[data-i="${a.i}"]`);if(!el)return false;
  const top=box.getBoundingClientRect().top,r=el.getBoundingClientRect();
  box.scrollTop+=r.top-top-(a.off||0)+(a.frac||0)*r.height;
  return true;
}
function logNodes(){
  return teacher.log.map((m,idx)=>{
    if(m.role==='user')return userMsgEl(m);
    if(m.role==='assistant'){
      const cited=(m.sources||[]).map((s,i)=>[s,i+1]).filter(([s,k])=>new RegExp('\\['+k+'\\]').test(m.content));
      return h('div',{class:'msg a'},talkBody(m),audioPlayer(m.content),cited.length?h('div',{class:'tsrc'},'Sources: ',...cited.flatMap(([s,k],j)=>[j?' · ':'',h('a',{href:s.url,target:'_blank',rel:'noopener noreferrer',title:s.title},`[${k}] ${String(s.title).slice(0,40)}`)])):null);
    }
    if(m.role==='note')return h('div',{class:'tnote'},m.content);
    if(m.role==='error')return h('div',{class:'msg err'},m.content,h('button',{onclick:()=>{let k=idx-1;while(k>=0&&teacher.log[k].role!=='user')k--;if(k<0)return;const u=teacher.log[k];teacher.log.splice(k,idx-k+1);quickSend(u.content,u.images||[])}},'↻ Retry'));
    return null;
  }).map((el,i)=>{if(el&&el.dataset)el.dataset.i=i;return el}).filter(Boolean);
}
function renderQuick(){
  const box=$('#quickMsgs');if(!box)return;
  if(!S.nodes[teacher.focus])syncQuickFocus();
  const n=S.nodes[teacher.focus];if(!n)return;
  $('#qFocus').textContent='Focus: '+pathStr(n);$('#qFocus').title=pathStr(n);
  const top=box.scrollTop,atEnd=box.scrollHeight-box.scrollTop-box.clientHeight<60;
  const kids=[];
  if(!teacher.log.length)kids.push(h('div',{class:'msg a'},mdToDom(`Hi! I'm Prof. Mavie. Quick question about **${n.title}**? Ask away.`)));
  kids.push(...logNodes());
  if(teacher.busy)kids.push(liveMsg());
  box.replaceChildren(...kids);
  if(teacher.anchor&&teacher.anchor.to==='quick'&&chatRestore(box,teacher.anchor))teacher.anchor=null;
  else box.scrollTop=atEnd?box.scrollHeight:top;
  const chips=!teacher.log.length?(n.lesson?['Explain this more simply','Give me another example','Quiz me on this lesson']:['Explain this like I\'m new','Give me a real-world example','What should I learn first?']):greetOnly()?GREET_CHIPS:[];
  $('#qChips').replaceChildren(...chips.map(t=>h('button',{disabled:teacher.busy,onclick:()=>quickSend(t)},t)));
  const qv=$('#qVoice');if(qv&&!qv.firstChild)qv.append(voiceToggle());
  $('#qSend').disabled=!!teacher.busy;
  $('#qAttach').replaceChildren(...attachThumbs());
}
function openQuick(){
  if(!quickVisible())return;
  quick.open=true;quick.unread=false;qInside=true;qGhostSet();syncQuickFocus();
  const qi=$('#qIn');qi.value=quick.draft||'';syncQuick();quickFit();
  setTimeout(()=>qi.focus(),0);
}
function closeQuick(){
  qPos=null;/* next open attaches to the blob again, wherever it is now */
  quick.open=false;qGhostSet();syncQuick();
}
function quickFit(){const t=$('#qIn');t.style.height='auto';t.style.height=Math.min(120,t.scrollHeight)+'px'}
function quickSend(text,images){syncQuickFocus();return teacherSend(text,images)}
/* ---------- where the chat opens ----------
   The chat grows out of the blob, wherever the blob is. Before it opens we work out where the box would sit (its corner on the blob's corner,
   on the side that has the room), check that the whole box is on screen, and if any part would be clipped we slide it to the nearest
   spot that fits, keeping a margin from the window edges. */
function fabRect(){/* where the blob is right now, even while it is hidden behind the open chat */
  const prev=fabEl.style.display;fabEl.style.display='flex';
  const r=fabEl.getBoundingClientRect();fabEl.style.display=prev;return r;
}
/* where the chat box would sit for a given blob rectangle (pure: nothing is moved).
   Like a speech bubble: its bottom-left corner sits just above and to the right of the blob, a small gap away. If that would be clipped on the right the box
   slides left (so it sits straight above the blob); if there is no room above it goes below; if neither side has room for the whole box it shrinks to the bigger side. */
function quickSpot(f,w,hh){
  const m=12,g=12,vw=document.documentElement.clientWidth,vh=window.innerHeight;
  if(!f||!f.width)f={left:vw-82,right:vw-22,top:vh-82,bottom:vh-22};
  const cx=(f.left+f.right)/2,cy=(f.top+f.bottom)/2;
  const left=Math.max(m,Math.min(f.right-8,vw-w-m));
  const above=f.top-g-m,below=vh-f.bottom-g-m;let top,H=hh;
  if(hh<=above)top=f.top-g-hh;
  else if(hh<=below)top=f.bottom+g;
  else{const R=Math.max(above,below);
    if(R>=300){H=R;top=above>=below?f.top-g-H:f.bottom+g}   /* a short window: shrink the box instead of covering the blob */
    else top=Math.max(m,Math.min(f.top-g-hh,vh-hh-m))}      /* really no room: nearest spot that is on screen */
  return{left,top,w,h:H,ox:Math.max(0,Math.min(w,cx-left)),oy:Math.max(0,Math.min(H,cy-top))};
}
let qPos=null;/* {left,top} once the learner has moved the chat; null = sit next to the blob */
let qSize=null;/* {w,h} once the learner has resized the chat (kept between opens and sessions); null = the default size */
try{const z=JSON.parse(LS.getItem('mm.qsize')||'null');if(z&&z.w>=300&&z.h>=340)qSize={w:Math.round(z.w),h:Math.round(z.h)}}catch{}
function quickPlace(){
  const q=$('#quick');if(!q||q.style.display==='none')return;
  const m=12,vw=document.documentElement.clientWidth,vh=window.innerHeight;
  q.style.maxWidth=(vw-2*m)+'px';q.style.maxHeight=(vh-2*m)+'px';/* a box bigger than the window shrinks to fit */
  if(qSize&&vw>700){q.style.width=qSize.w+'px';q.style.height=qSize.h+'px'}else{q.style.width='';q.style.height=''}/* phones keep the full-width card */
  const s=quickSpot(fabRect(),q.offsetWidth,q.offsetHeight);
  if(qPos){/* the learner dragged the box by its top bar: keep it there (kept on screen) instead of snapping back to the blob */
    s.left=Math.max(m,Math.min(qPos.left,vw-q.offsetWidth-m));s.top=Math.max(m,Math.min(qPos.top,vh-q.offsetHeight-m));
    s.ox=q.offsetWidth/2;s.oy=q.offsetHeight/2}
  if(!qPos&&s.h<q.offsetHeight)q.style.maxHeight=s.h+'px';
  q.style.left=s.left+'px';q.style.top=s.top+'px';q.style.right='auto';q.style.bottom='auto';
  q.style.transformOrigin=`${s.ox}px ${s.oy}px`;/* the pop-in animation starts at the blob */
}
/* The lesson opens in the sidebar on the right. If the chat would sit on top of it, the chat folds into the blob, the blob glides to the left edge (about a quarter of a second),
   and the chat opens again from there. Resolves when the chat is back, or at once when nothing needs to move. */
async function chatToLeft(){
  const m=12,sideLeft=$('main').getBoundingClientRect().right-(sideW||0);
  if(qPos||mode!=='page'||sideLeft<360)return;/* a box the learner placed stays where they put it *//* no sidebar, or too little room left of it to be worth moving */
  const q=$('#quick'),open=quick.open;
  const spot=quickSpot(fabRect(),q.offsetWidth||390,q.offsetHeight||540);
  if(spot.left+spot.w<=sideLeft-m)return;/* already clear of the sidebar */
  if(open)closeQuick();/* fold into the blob */
  const f=fabRect(),dx=22-f.left;
  fabEl.classList.add('glide');
  await new Promise(res=>{
    let done=false;const fin=()=>{if(done)return;done=true;clearTimeout(tm);fabEl.removeEventListener('transitionend',te);res()};
    const te=e=>{if(e.propertyName==='translate')fin()};
    const tm=setTimeout(fin,matchMedia('(prefers-reduced-motion:reduce)').matches?0:380);
    fabEl.addEventListener('transitionend',te);
    requestAnimationFrame(()=>fabSet(fabDx+dx,fabDy));
  });
  fabEl.classList.remove('glide');fabClamp();
  if(open)openQuick();/* and unfold again, now on the left */
}
/* easter egg: swing the blob around too much and her face gets dizzy → queasy → green around the gills, then she recovers.
   Pure client-side maths on the drag: distance travelled + quick direction reversals + wall bounces build up a "queasiness" that drains away over time. */
const QZ={v:0,stage:0,vx:0,vy:0,rev:0,say:null,sayT:0,tick:0};
const QZ_AT=[0,4,7,10],QZ_MOOD=['idle','dizzy','queasy','sick'];
const QZ_SAY=[[],
  ['Whoa… the room is spinning.','Easy there, easy…','Okay, that\'s a lot of swinging.'],
  ['I think I\'m going to be sick…','Please… no more swinging…','My lesson plans are getting scrambled…'],
  ['Too much swinging. I need to sit down for a minute.','I\'m a teacher, not a carnival ride!','Okay, I\'m seeing stars. Give me a moment.']];
const QZ_BETTER=['Phew, much better. Thanks.','Okay, I\'m back. Let\'s learn something.','Never do that again. (Do it again.)'];
const qzPick=a=>a[Math.floor(Math.random()*a.length)];
/* the face on the blob: its mood is what the eyes show (CSS reads #fab[data-mood]).
   Priority: easter egg stage > recovery (relief → boot) > thinking (teacher busy) > happy (hovered) > idle */
const FACE={hover:false,over:'',t:[],expr:'',xt:0,xtalk:false,last:Date.now()};
function faceMood(){
  const m=QZ.stage>0?QZ_MOOD[QZ.stage]:FACE.over||FACE.expr||(teacher.busy?'think':FACE.hover&&!fabDrag?'happy':'idle');
  if(fabEl.dataset.mood!==m)fabEl.dataset.mood=m;
  /* the blob is the teacher: whenever the voice is playing (an answer, the lesson, anything) its mouth moves. The dizzy easter egg and the recovery faces win over it. */
  const a=TTS.el,talk=QZ.stage===0&&!FACE.over&&!!a&&TTS.status==='ready'&&!a.paused&&!a.ended;
  if(fabEl.hasAttribute('data-talk')!==talk){
    fabEl.toggleAttribute('data-talk',talk);
    if(talk){TTS.tap();lipSeen=false;if(!lipRaf)lipRaf=requestAnimationFrame(lipLoop);gleeStep(true)}
    else{fabEl.removeAttribute('data-lip');fabEl.style.removeProperty('--m');lipM=0;mvSvg.removeAttribute('data-talk');gleeStep(false,true);
      if(FACE.xtalk){FACE.xtalk=false;clearTimeout(FACE.xt);FACE.xt=setTimeout(()=>{FACE.expr='';faceMood()},1400)}}   /* the expression lingers a moment after the voice stops */
  }
}
/* expressions: love, proud, laugh, wink, wow, ponder, sorry (and sleepy when idle). They sit above thinking / hover / idle, below the dizzy easter egg and the recovery faces.
   ms = how long to hold it (0 = until something else changes it). While a voice plays, the caller sets FACE.xtalk so it is held until the voice ends. */
/* how long each expression lasts (ms). Gestures like a wink are a quick flick; feelings last a little longer. Never tied to how long the voice speaks. */
const FACE_HOLD={wink:1100,wow:1800,ponder:2400,laugh:2800,love:3200,proud:3200,sorry:4200};
const FACE_EXPR=new Set(['love','proud','laugh','wink','wow','ponder','sorry']);
function faceReact(name,ms){
  clearTimeout(FACE.xt);FACE.xtalk=false;
  FACE.expr=(FACE_EXPR.has(name)||name==='sleepy')?name:'';
  if(FACE.expr&&ms)FACE.xt=setTimeout(()=>{FACE.expr='';faceMood()},ms);
  faceMood();
}
/* Mavie's own tag: [mood:laugh]. Pulled out of her text before it is shown or spoken. Returns {text,mood}. */
const MOOD_ALIAS={laugh:'laugh',joke:'laugh',haha:'laugh',love:'love',cute:'love',blush:'love',proud:'proud',sparkle:'proud',delight:'proud',wink:'wink',tease:'wink',wow:'wow',surprised:'wow',think:'ponder',ponder:'ponder',hmm:'ponder',sorry:'sorry',sympathy:'sorry',empathy:'sorry'};
function splitMood(t){
  let mood='';t=String(t||'').replace(/\s*\[mood\s*:\s*([a-z]+)\s*\]/gi,(_,w)=>{mood=MOOD_ALIAS[w.toLowerCase()]||mood;return ''}).trim();
  return{text:t,mood};
}
/* a half-written tag at the end of a streaming answer should never flash on screen */
const hideMoodStream=t=>String(t).replace(/\s*\[mood\s*:\s*[a-z]+\s*\]/gi,'').replace(/\s*\[(?:m(?:o(?:o(?:d[^\]]*)?)?)?)?$/i,'');
/* simple keyword rules for what the LEARNER wrote (checked in this order, so "thanks but I'm lost" reads as sorry) */
const FACE_WORDS=[
  ['sorry',/\b(i'?m|i am|so|really)\s+(confused|lost|stuck|frustrated|stressed|overwhelmed)\b|\bi\s+(don'?t|do not)\s+(get|understand)\b|\b(this is|it'?s|so)\s+(hard|confusing)\b|\bfrustrat|\bugh\b|😢|😭|😞/i],
  ['love',/\b(cute|adorable|so\s+sweet|love\s+you|love\s+your)\b|❤|😍|🥰/i],
  ['laugh',/\b(ha(ha)+|lol|lmao|rofl|funny|hilarious)\b|😂|🤣/i],
  ['wow',/\b(wow|whoa|woah|mind[\s-]?blown|no\s+way|amazing|incredible)\b|😮|🤯/i],
  ['proud',/\b(thanks|thank\s+you|thx|got\s+it|i\s+get\s+it|makes\s+sense|i\s+understand|awesome|great\s+(job|explanation|answer)|well\s+done|perfect)\b|👍|🙏/i]];
function faceWords(text){for(const[n,re]of FACE_WORDS)if(re.test(text))return n;return''}
/* sleepy: after a few quiet minutes the eyes get heavy; any touch, key or mouse move wakes her with a little "oh!" */
{const SLEEP_MS=150000,poke=()=>{FACE.last=Date.now();if(FACE.expr==='sleepy'){faceReact('wow',900)}};
 ['pointerdown','keydown','pointermove'].forEach(ev=>addEventListener(ev,poke,{passive:true}));
 setInterval(()=>{if(FACE.expr||teacher.busy||document.hidden||!fabEl.offsetWidth||QZ.stage||FACE.over)return;
   if(Date.now()-FACE.last>SLEEP_MS)faceReact('sleepy',0)},15000)}
/* while she explains, her eyes keep squeezing into happy ^ ^ arcs and opening again (mostly happy, with open-eyed moments in between) */
let gleeT=0;
function gleeStep(on,stop){
  clearTimeout(gleeT);gleeT=0;
  if(stop||!fabEl.hasAttribute('data-talk')){fabEl.removeAttribute('data-glee');return}
  fabEl.toggleAttribute('data-glee',on);
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;   /* no flicker: just stay happy */
  gleeT=setTimeout(()=>gleeStep(!on),on?1400+Math.random()*1800:500+Math.random()*800);
}
/* the mouth follows the loudness of the voice: sound opens it, silence (a pause between sentences) closes it. If the loudness can't be read, CSS falls back to a plain talking loop. */
let lipRaf=0,lipM=0,lipSeen=false;   /* lipSeen: the loudness meter has really heard the voice during this answer */
function lipLoop(){
  lipRaf=0;if(!fabEl.hasAttribute('data-talk'))return;
  let r=TTS.level();
  /* the very first time, the meter (a freshly made AudioContext) can read a flat 0 for a few seconds while the voice is already playing, which left her smiling with a shut mouth.
     Until it has actually heard the voice once, don't trust a silent reading: use the plain talking loop instead. */
  if(r>.02)lipSeen=true;else if(r>=0&&!lipSeen)r=-1;
  /* her mouth only talks in calm moods; a laugh or a wow keeps its own mouth */
  const mouthFree=['idle','think','happy','boot'].includes(fabEl.dataset.mood);
  if(r<0){   /* loudness can't be read: a plain talking loop */
    fabEl.removeAttribute('data-lip');
    const k=[1,2,1,0,2,1][Math.floor(performance.now()/130)%6];
    mouthFree&&k?mvSvg.setAttribute('data-talk',k):mvSvg.removeAttribute('data-talk');
  }
  else{
    const t=Math.max(0,Math.min(1,(r-.012)/.11));
    lipM+=(t-lipM)*(t>lipM?.7:.3);   /* opens quickly, closes a little slower */
    fabEl.style.setProperty('--m',lipM.toFixed(3));fabEl.setAttribute('data-lip','');
    mouthFree&&lipM>.1?mvSvg.setAttribute('data-talk',lipM>.5?2:1):mvSvg.removeAttribute('data-talk');   /* sound opens her mouth, silence closes it */
  }
  lipRaf=requestAnimationFrame(lipLoop);
}
function qzPlace(){
  const s=QZ.say;if(!s||!s.classList.contains('show'))return;
  const r=fabEl.getBoundingClientRect();if(!r.width)return;
  const w=s.offsetWidth,hh=s.offsetHeight,m=8;
  s.style.left=Math.max(m,Math.min(innerWidth-w-m,r.left+r.width/2-w/2))+'px';
  s.style.top=(r.top-hh-10<m?r.bottom+10:r.top-hh-10)+'px';
}
function qzSay(text){
  if(!fabEl.getBoundingClientRect().width)return;
  if(!QZ.say){QZ.say=h('div',{id:'fabsay',role:'status'});document.body.append(QZ.say)}
  QZ.say.textContent=text;QZ.say.classList.add('show');qzPlace();
  clearTimeout(QZ.sayT);QZ.sayT=setTimeout(()=>QZ.say.classList.remove('show'),2600);
}
function qzApply(say){
  FACE.t.forEach(clearTimeout);FACE.t=[];FACE.over='';
  fabEl.dataset.qz=QZ.stage;faceMood();
  if(say&&QZ.stage>0)qzSay(qzPick(QZ_SAY[QZ.stage]));
}
function qzAdd(n){
  QZ.v=Math.min(11,QZ.v+n);
  let s=0;QZ_AT.forEach((t,i)=>{if(QZ.v>=t)s=i});
  if(s>QZ.stage){QZ.stage=s;qzApply(true)}/* it only gets worse while you keep swinging */
  if(!QZ.tick)QZ.tick=setInterval(qzDecay,200);
}
function qzDecay(){
  QZ.v=Math.max(0,QZ.v-.18);/* about 0.9 per second */
  if(QZ.stage>1&&QZ.v<QZ_AT[QZ.stage]-1.5){QZ.stage--;qzApply(false)}
  else if(QZ.stage===1&&QZ.v<1.5){/* recovered */
    QZ.stage=0;qzApply(false);
    FACE.over='relief';faceMood();/* eyes flatten like a sigh, then spring open like a boot-up */
    FACE.t=[setTimeout(()=>{FACE.over='boot';faceMood()},1300),setTimeout(()=>{FACE.over='';faceMood()},2300)];
    qzSay(qzPick(QZ_BETTER));
  }
  if(!QZ.v&&!QZ.stage){clearInterval(QZ.tick);QZ.tick=0}
}
function qzFeed(dx,dy,dt){
  const d=Math.hypot(dx,dy);if(!d)return;
  const vx=dx/dt,vy=dy/dt,sp=Math.hypot(vx,vy),now=performance.now();
  let add=d/1100;/* roughly a thousand pixels of travel = one unit */
  if(sp>.35&&Math.hypot(QZ.vx,QZ.vy)>.35&&vx*QZ.vx+vy*QZ.vy<0&&now-QZ.rev>140){add+=.45;QZ.rev=now}/* a sharp turn around */
  QZ.vx=QZ.vx*.5+vx*.5;QZ.vy=QZ.vy*.5+vy*.5;
  qzAdd(add);qzPlace();
}
const qzBump=()=>{if(Math.hypot(fabVx,fabVy)>3)qzAdd(.5)};/* slamming into a window edge */
/* the blob can be dragged out of the way; clicking it opens the chat right where it is */
const fabEl=$('#fab');
fabEl.querySelector('.fabface').innerHTML=MAVIE_ART;   /* Professor Mavie herself (js/mavie-art.js); her mood is #fab[data-mood] */
const mvSvg=fabEl.querySelector('#mavieSvg');
let fabDrag=null,fabMoved=false,fabDx=0,fabDy=0,fabHoming=false;
const fabSet=(x,y)=>{fabDx=x;fabDy=y;fabEl.style.translate=x+'px '+y+'px';if(quick.open&&!qPos&&quickVisible())quickPlace()};   /* the chat stays attached to the blob wherever it goes */
function fabClamp(){
  if(!fabDx&&!fabDy)return;
  const r=fabEl.getBoundingClientRect();if(!r.width)return;
  const hl=r.left-fabDx,ht=r.top-fabDy,m=8;
  fabSet(Math.min(innerWidth-m-r.width-hl,Math.max(m-hl,fabDx)),Math.min(innerHeight-m-r.height-ht,Math.max(m-ht,fabDy)));
}
fabEl.addEventListener('pointerdown',e=>{
  if(e.button!==0||fabHoming)return;
  cancelAnimationFrame(fabRaf);fabRaf=0;fabVx=fabVy=0;/* grabbing a flying blob stops it */
  fabMoved=false;fabDrag={x:e.clientX,y:e.clientY,dx:fabDx,dy:fabDy};
  try{fabEl.setPointerCapture(e.pointerId)}catch{}
});
fabEl.addEventListener('pointermove',e=>{
  if(!fabDrag)return;
  const mx=e.clientX-fabDrag.x,my=e.clientY-fabDrag.y;
  if(!fabMoved){if(Math.abs(mx)+Math.abs(my)<5)return;fabMoved=true;qPos=null;fabEl.classList.add('drag')}
  const now=performance.now(),dt=Math.max(1,now-fabLast),px=fabDx,py=fabDy;
  fabSet(fabDrag.dx+mx,fabDrag.dy+my);fabClamp();
  fabVx=fabVx*.5+(fabDx-px)/dt*16.67*.5;fabVy=fabVy*.5+(fabDy-py)/dt*16.67*.5;fabLast=now;/* velocity in px per frame */
  qzFeed(fabDx-px,fabDy-py,dt);
});
/* momentum: let go while moving and the blob keeps gliding, slows with friction and bounces off the window edges */
let fabVx=0,fabVy=0,fabLast=0,fabRaf=0;
function fabGlide(){
  fabEl.classList.add('drag');let t0=performance.now();
  const tick=t=>{
    const dt=Math.min(3,(t-t0)/16.67);t0=t;
    const r=fabEl.getBoundingClientRect(),hl=r.left-fabDx,ht=r.top-fabDy,m=8;
    const x0=m-hl,x1=innerWidth-m-r.width-hl,y0=m-ht,y1=innerHeight-m-r.height-ht;
    let x=fabDx+fabVx*dt,y=fabDy+fabVy*dt;
    if(x<x0){x=x0;fabVx=Math.abs(fabVx)*.72;qzBump()}else if(x>x1){x=x1;fabVx=-Math.abs(fabVx)*.72;qzBump()}
    if(y<y0){y=y0;fabVy=Math.abs(fabVy)*.72;qzBump()}else if(y>y1){y=y1;fabVy=-Math.abs(fabVy)*.72;qzBump()}
    const f=Math.pow(.955,dt);fabVx*=f;fabVy*=f;fabSet(x,y);
    if(Math.hypot(fabVx,fabVy)>.2)fabRaf=requestAnimationFrame(tick);else{fabRaf=0;fabEl.classList.remove('drag')}
  };
  fabRaf=requestAnimationFrame(tick);
}
const fabUp=()=>{
  const was=fabDrag&&fabMoved;fabDrag=null;fabEl.classList.remove('drag');
  if(!was)return;
  if(performance.now()-fabLast>90){fabVx=fabVy=0;return}/* held still before letting go */
  const sp=Math.hypot(fabVx,fabVy);if(sp>60){fabVx*=60/sp;fabVy*=60/sp}
  if(sp>1.5)fabGlide();
};
fabEl.addEventListener('pointerup',fabUp);
fabEl.addEventListener('pointercancel',fabUp);
fabEl.addEventListener('pointerenter',()=>{FACE.hover=true;faceMood()});
fabEl.addEventListener('pointerleave',()=>{FACE.hover=false;faceMood()});
/* she is alive: she blinks every few seconds (sometimes twice) and now and then tilts her head a little */
{const rnd=(a,b)=>a+Math.random()*(b-a),calm=matchMedia('(prefers-reduced-motion:reduce)');
 const idleish=()=>fabEl.offsetWidth&&!document.hidden&&(fabEl.dataset.mood==='idle'||fabEl.dataset.mood==='think');
 const blink=()=>{fabEl.classList.add('blink');setTimeout(()=>fabEl.classList.remove('blink'),170)};
 (function loop(){setTimeout(()=>{if(idleish()){blink();if(Math.random()<.22)setTimeout(blink,260)}loop()},rnd(2200,6000))})();
 (function glance(){setTimeout(()=>{
   const face=fabEl.querySelector('.fabface');
   if(face&&!calm.matches&&idleish()&&fabEl.dataset.mood==='idle'){
     face.style.rotate=rnd(-2.2,2.2).toFixed(1)+'deg';
     setTimeout(()=>{face.style.rotate=''},rnd(900,1800))}
   glance()},rnd(2600,5600))})();
}
fabEl.addEventListener('click',()=>{
  if(fabMoved){fabMoved=false;return}/* that click was the end of a drag */
  if(quick.open&&quickVisible())closeQuick();else openQuick();/* opens beside the blob: see quickSpot */
});
/* drag the chat by its top bar (buttons in the bar still click normally) */
{const hd=$('#quick .qhead');let d=null;
 hd.addEventListener('pointerdown',e=>{
   if(e.button!==0||e.target.closest('button'))return;
   const q=$('#quick'),r=q.getBoundingClientRect();
   d={x:e.clientX,y:e.clientY,left:r.left,top:r.top};q.classList.add('moving');
   try{hd.setPointerCapture(e.pointerId)}catch{}e.preventDefault()});
 hd.addEventListener('pointermove',e=>{
   if(!d)return;const q=$('#quick'),m=12,vw=document.documentElement.clientWidth,vh=window.innerHeight;
   qPos={left:Math.max(m,Math.min(d.left+e.clientX-d.x,vw-q.offsetWidth-m)),top:Math.max(m,Math.min(d.top+e.clientY-d.y,vh-q.offsetHeight-m))};
   q.style.left=qPos.left+'px';q.style.top=qPos.top+'px';q.style.right='auto';q.style.bottom='auto'});
 const end=()=>{if(!d)return;d=null;$('#quick').classList.remove('moving')};
 hd.addEventListener('pointerup',end);hd.addEventListener('pointercancel',end);
 hd.addEventListener('dblclick',e=>{if(e.target.closest('button'))return;qPos=null;quickPlace()})/* double-click the bar: snap back next to the blob */}
/* resize from any of the four corners: the opposite corner stays put, and the box stays on screen. Double-click a corner to go back to the default size. */
{const q=$('#quick'),MINW=300,MINH=340,m=12;
 for(const c of ['nw','ne','sw','se']){
  const g=h('div',{class:'qrs '+c,title:'Drag to resize · double-click to reset'});q.append(g);
  let d=null;
  g.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    d={x:e.clientX,y:e.clientY,r:q.getBoundingClientRect()};q.classList.add('sizing');
    try{g.setPointerCapture(e.pointerId)}catch{}e.preventDefault();e.stopPropagation()});
  g.addEventListener('pointermove',e=>{
    if(!d)return;
    const vw=document.documentElement.clientWidth,vh=window.innerHeight,r=d.r,dx=e.clientX-d.x,dy=e.clientY-d.y;
    let w,hh,left=r.left,top=r.top;
    if(c.includes('e'))w=Math.max(MINW,Math.min(r.width+dx,vw-m-r.left));
    else{w=Math.max(MINW,Math.min(r.width-dx,r.right-m));left=r.right-w}
    if(c.includes('s'))hh=Math.max(MINH,Math.min(r.height+dy,vh-m-r.top));
    else{hh=Math.max(MINH,Math.min(r.height-dy,r.bottom-m));top=r.bottom-hh}
    q.style.width=w+'px';q.style.height=hh+'px';q.style.left=left+'px';q.style.top=top+'px';q.style.right='auto';q.style.bottom='auto';
    qSize={w:Math.round(w),h:Math.round(hh)};qPos={left,top};
  });
  const end=()=>{if(!d)return;d=null;q.classList.remove('sizing');if(qSize)try{LS.setItem('mm.qsize',JSON.stringify(qSize))}catch{}};
  g.addEventListener('pointerup',end);g.addEventListener('pointercancel',end);
  g.addEventListener('dblclick',()=>{qSize=null;try{LS.removeItem('mm.qsize')}catch{}quickPlace()});
 }}
window.addEventListener('resize',()=>{fabClamp();if(quick.open&&quickVisible())quickPlace()});
$('#qClose').onclick=closeQuick;
$('#qFull').onclick=()=>{const id=S.nodes[teacher.focus]?teacher.focus:sel;teacher.anchor=chatAnchor($('#quickMsgs'),'full');quick.open=false;openTeacher(id)};
$('#qSend').onclick=()=>{const t=$('#qIn').value.trim();if(!t&&!teacher.pending.length)return;$('#qIn').value='';quick.draft='';quickFit();quickSend(t)};
$('#qIn').addEventListener('input',e=>{quick.draft=e.target.value;qLastKey=Date.now();quickFit()});
$('#qIn').addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#qSend').click()}
  else if(e.key==='Escape')closeQuick();
});
/* ghost mode: fade the chat when the pointer leaves it (not while you are typing), restore it the moment the pointer returns */
let qInside=true,qLastKey=0,qGhostT=0;
function qGhostSet(){
  clearTimeout(qGhostT);const el=$('#quick');if(!el)return;
  if(!quick.open||qInside||qPinned){el.classList.remove('ghost');return}
  const wait=2500-(Date.now()-qLastKey);
  if(wait>0){el.classList.remove('ghost');qGhostT=setTimeout(qGhostSet,wait+20);return}
  el.classList.add('ghost');
}
/* pin: keeps the chat from fading when the pointer leaves it (remembered across sessions) */
let qPinned=false;
try{qPinned=LS.getItem('mm.qpin')==='1'}catch{}
function qPinPaint(){
  const b=$('#qPin');
  b.setAttribute('aria-pressed',qPinned);
  b.title=qPinned?'Pinned: stays in focus. Click to let it fade again':'Keep quick chat window in focus';
}
$('#qPin').onclick=()=>{qPinned=!qPinned;try{LS.setItem('mm.qpin',qPinned?'1':'0')}catch{}qPinPaint();qGhostSet()};
qPinPaint();
$('#quick').addEventListener('pointerenter',()=>{qInside=true;qGhostSet()});
$('#quick').addEventListener('pointerleave',()=>{qInside=false;clearTimeout(qGhostT);qGhostT=setTimeout(qGhostSet,250)});
/* ---------- add-on hooks (see ADDONS.md). Add-ons use only window.Mavie, so everything else here can be changed freely. ---------- */
const grabFns=[];
window.Mavie={
  api:1,
  art:mvSvg,   /* her SVG: add-ons may add their own <g class="ex ..."> layers */
  /* replace her lines while she is swung about: any of {dizzy,queasy,sick,better}, each a list of strings */
  setDizzyLines(lines={}){
    ['dizzy','queasy','sick'].forEach((k,i)=>{if(lines[k]?.length)QZ_SAY[i+1]=[...lines[k]]});
    if(lines.better?.length)QZ_BETTER.splice(0,QZ_BETTER.length,...lines.better);
  },
  addFace:name=>{FACE_EXPR.add(name)},
  react:(mood,ms)=>faceReact(mood,ms),
  /* where a pointer event landed, in the artwork's own coordinates */
  artPoint:e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(mvSvg.getScreenCTM().inverse()),
  /* fn(event) runs when she is pressed. Return {move()} to take over that press (she is then not dragged), or nothing to leave it alone. */
  onGrab(fn){grabFns.push(fn)}
};
{let grab=null;
  fabEl.addEventListener('pointerdown',e=>{
    if(e.button!==0||fabHoming)return;
    let taken=null;
    for(const fn of grabFns){try{taken=fn(e)}catch(err){console.warn('add-on:',err)}if(taken)break}
    if(!taken)return;
    e.stopImmediatePropagation();
    cancelAnimationFrame(fabRaf);fabRaf=0;fabVx=fabVy=0;fabMoved=false;
    grab={x:e.clientX,y:e.clientY,on:taken};
    try{fabEl.setPointerCapture(e.pointerId)}catch{}
  },true);
  fabEl.addEventListener('pointermove',e=>{
    if(!grab||(!fabMoved&&Math.abs(e.clientX-grab.x)+Math.abs(e.clientY-grab.y)<8))return;
    fabMoved=true;   /* that was not a click, so the chat stays as it is */
    try{grab.on.move?.(e)}catch(err){console.warn('add-on:',err)}
  });
  const end=()=>{grab=null};
  fabEl.addEventListener('pointerup',end);fabEl.addEventListener('pointercancel',end);
}
