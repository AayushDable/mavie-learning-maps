'use strict';
/* Text to speech: a reusable "Listen" player.
   Usage anywhere:   parent.append(audioPlayer(markdownText))
   - Shows a headphone "Listen" button. Click it: the text is turned into speech by the backend (POST /api/tts, model = TTS_MODEL in .env)
     and starts playing right away, with restart, back 5s, play/pause, forward 5s, a seek bar and a close button.
   - Only one thing plays at a time. Playback lives in one shared <audio>, so a chat that re-draws itself while you listen
     just picks the same player up again instead of cutting the audio off.
   - Finished audio is kept in memory for the session, so replaying the same text costs nothing. */
const AUDIO_SKIP=5;
const AUDIO_RATES={min:0.5,max:2,step:0.25};   /* speed buttons; pitch stays natural (the browser stretches time, it does not resample) */
const AUDIO_SS=safeStore('sessionStorage');
const AUD_ICON={
  head:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16v-4a8 8 0 0 1 16 0v4"/><rect x="3" y="14" width="4.5" height="7" rx="1.6" fill="currentColor"/><rect x="16.5" y="14" width="4.5" height="7" rx="1.6" fill="currentColor"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  restart:'<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 5v14" fill="none" stroke-linecap="round"/><path d="M19 5.5v13L9 12z"/></svg>',
  back:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6"/><text x="12" y="16.6" font-size="9" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">${AUDIO_SKIP}</text></svg>`,
  fwd:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6"/><text x="12" y="16.6" font-size="9" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">${AUDIO_SKIP}</text></svg>`,
  close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};

/* markdown (and our own [[img:N]] / [1] markers) -> what a person would actually say out loud */
function ttsClean(md){
  return String(md||'')
    .replace(/<think>[\s\S]*?<\/think>/gi,'')
    .replace(/```[\s\S]*?(```|$)/g,'\n\nThere is a code example here.\n\n')
    .replace(/\[\[img:\d+\]\]/g,'')
    .replace(/!\[[^\]]*\]\([^)]*\)/g,'')
    .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
    .replace(/\$\$[\s\S]*?\$\$/g,' (a formula) ')
    .replace(/\\\[[\s\S]*?\\\]/g,' (a formula) ')
    .replace(/\$([^$\n]+)\$/g,(_,m)=>' '+m.replace(/\\[a-zA-Z]+/g,' ').replace(/[{}^_\\]/g,' ')+' ')
    .replace(/\[\d{1,2}\]/g,'')                       /* citation markers like [1] */
    .replace(/https?:\/\/\S+/g,'')
    .replace(/<[^>]+>/g,'')
    .replace(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/gm,(_,t)=>t+(/[.!?:]$/.test(t)?'':'.'))  /* headings get a pause */
    .replace(/^\s*>\s?/gm,'')
    .replace(/^\s*([-*_]\s*){3,}$/gm,'')
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm,'')  /* table divider row */
    .replace(/^\s*\|(.+)\|\s*$/gm,(_,r)=>r.split('|').map(c=>c.trim()).filter(Boolean).join(', ')+'.')
    .replace(/^\s*([-*+•]|\d+[.)])\s+/gm,'')
    .replace(/(\*\*|__|\*|_|~~|`)/g,'')
    .replace(/[ \t]+/g,' ')
    .replace(/ +([.,;:!?])/g,'$1')
    .replace(/\n{3,}/g,'\n\n')
    .trim();
}
function ttsHash(s){let a=5381,b=52711;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=((a<<5)+a^c)>>>0;b=((b<<5)+b^c)>>>0}return a.toString(36)+b.toString(36)+s.length}
const ttsTime=t=>{t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};

/* one shared engine: the <audio>, what it is playing (key), and every player on screen */
const TTS={
  el:null,key:null,status:'idle',job:0,ctl:null,
  rate:(()=>{const v=parseFloat(AUDIO_SS.getItem('mm.ttsRate'));return v>=AUDIO_RATES.min&&v<=AUDIO_RATES.max?v:1})(),   /* kept for this browser session only */
  cache:new Map(),      /* key -> blob url (kept for replays, newest 8) */
  widgets:new Set(),
  toggles:new Set(),
  followers:new Set(),   /* answer texts that are being revealed in step with the voice */
  tk:0,
  voice:AUDIO_SS.getItem('mm.ttsVoice')==='1',   /* "Voice replies": the teacher reads every answer aloud (the text still shows). Session only. */
  setVoice(on){
    this.voice=!!on;AUDIO_SS.setItem('mm.ttsVoice',on?'1':'0');
    for(const t of[...this.toggles]){if(!t.el.isConnected){this.toggles.delete(t);continue}t.paint()}
  },
  sync(){
    for(const w of [...this.widgets]){if(!w.root.isConnected){this.widgets.delete(w);continue}w.paint()}
    for(const f of [...this.followers]){if(!f.wrap.isConnected){this.followers.delete(f);continue}f.paint()}
    try{faceMood()}catch{}   /* the teacher blob's mouth follows play / pause */
    const active=[...this.followers].some(f=>f.m.talk);
    if(active)this.tick();else if(this.tk){clearInterval(this.tk);this.tk=0}
  },
  tick(){if(!this.tk)this.tk=setInterval(()=>this.sync(),120)},   /* smoother than the ~4 per second the audio element reports */
  /* start revealing message-like object m (its text appears as the voice speaks it), if this key is really playing */
  reveal(m,key){
    if(this.key===key&&this.status==='ready'&&this.el&&!this.el.paused){m.talk=key;this.sync();this.tick()}   /* paused = autoplay was blocked: nothing to follow, keep the text */
  },
  audio(){
    if(this.el)return this.el;
    const a=this.el=new Audio();a.preload='auto';
    for(const ev of['timeupdate','play','pause','ended','loadedmetadata','durationchange','seeked','ratechange'])a.addEventListener(ev,()=>this.sync());
    a.addEventListener('error',()=>{if(this.status==='ready'){toast('The audio could not be played.',{kind:'err'});this.close()}});
    return a;
  },
  /* loudness of what is playing right now (0..~0.3), so the teacher blob's mouth can follow the actual sound. -1 = not measurable (the caller falls back to a plain talking loop). */
  tap(){
    if(this.tapped||!this.el)return;this.tapped=true;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      /* Safari wants a fresh tap on the audio for every sound and can mute a routed element, so it keeps the simple loop; elsewhere the page must have been clicked already */
      if(!AC||/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent)||(navigator.userActivation&&!navigator.userActivation.hasBeenActive))return;
      const c=new AC(),s=c.createMediaElementSource(this.el),an=c.createAnalyser();
      an.fftSize=512;an.smoothingTimeConstant=.15;s.connect(an);an.connect(c.destination);
      this.ac=c;this.an=an;this.buf=new Uint8Array(an.fftSize);c.resume().catch(()=>{});
    }catch{this.an=null}
  },
  level(){
    const an=this.an;if(!an||!this.ac||this.ac.state!=='running')return -1;
    an.getByteTimeDomainData(this.buf);let s=0;
    for(let i=0;i<this.buf.length;i++){const v=(this.buf[i]-128)/128;s+=v*v}
    return Math.sqrt(s/this.buf.length);
  },
  applyRate(){const a=this.el;if(!a)return;a.defaultPlaybackRate=this.rate;a.playbackRate=this.rate;a.preservesPitch=true;a.webkitPreservesPitch=true},
  setRate(r){
    r=Math.round(Math.min(AUDIO_RATES.max,Math.max(AUDIO_RATES.min,r))*100)/100;
    this.rate=r;AUDIO_SS.setItem('mm.ttsRate',String(r));this.applyRate();this.sync();
  },
  async open(key,getText){
    if(this.key===key&&this.status==='loading'){this.close();return}   /* clicking while it prepares cancels */
    this.close();
    const my=++this.job;this.key=key;this.status='loading';this.sync();
    try{
      let url=this.cache.get(key);
      if(url){this.cache.delete(key);this.cache.set(key,url)}
      else{
        const text=ttsClean(getText());
        if(text.length<2)throw new Error('There is no text to read.');
        await envReady;
        this.ctl=new AbortController();
        let r;
        try{r=await fetch(`${backendUrl}/api/tts`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text}),signal:this.ctl.signal})}
        catch(e){if(e.name==='AbortError')return;throw new Error('Could not reach the backend for speech.')}
        if(!r.ok){let m='';try{const j=await r.json();m=(j.error&&j.error.message)||j.message||''}catch{}throw new Error(m||`Speech failed (status ${r.status}).`)}
        const blob=await r.blob();
        if(my!==this.job)return;
        if(!blob.size||(blob.type&&!/^audio\/|octet-stream/i.test(blob.type)))throw new Error('The speech service did not return audio.');
        url=URL.createObjectURL(blob);
        this.cache.set(key,url);
        while(this.cache.size>8){const[k0,u0]=this.cache.entries().next().value;this.cache.delete(k0);if(k0!==key)URL.revokeObjectURL(u0)}
        if(r.headers.get('X-TTS-Truncated'))toast('That text is very long, so only the first part is read aloud.',{ms:6000});
      }
      if(my!==this.job)return;
      const a=this.audio();a.src=url;this.applyRate();this.status='ready';this.sync();
      try{await a.play()}catch{}   /* a browser may refuse autoplay: the player is then simply showing "play" */
      this.sync();
    }catch(e){
      if(my!==this.job)return;
      this.key=null;this.status='idle';this.sync();
      toast(e.message||String(e),{kind:'err',ms:7000});
    }
  },
  close(){
    this.job++;if(this.ctl){this.ctl.abort();this.ctl=null}
    this.key=null;this.status='idle';   /* first, so the "empty src" error some browsers raise below is ignored */
    if(this.el){this.el.pause();this.el.removeAttribute('src');this.el.load()}
    this.sync();
  },
  toggle(){const a=this.el;if(!a||this.status!=='ready')return;a.paused?a.play().catch(()=>{}):a.pause()},
  restart(){const a=this.el;if(!a||this.status!=='ready')return;a.currentTime=0;a.play().catch(()=>{})},
  skip(d){const a=this.el;if(!a||this.status!=='ready')return;const end=isFinite(a.duration)?a.duration:Infinity;a.currentTime=Math.min(Math.max(0,a.currentTime+d),end)},
  seek(f){const a=this.el;if(!a||!isFinite(a.duration))return;a.currentTime=f*a.duration}
};

/* keyboard controls. One listener for the whole page, because there is only one shared player. */
document.addEventListener('keydown',e=>{
  if(TTS.status==='idle'||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;   /* no player: keys behave as usual */
  const t=e.target,is=sel=>!!(t.closest&&t.closest(sel)),onSeek=is('.aud-seek');
  if(!onSeek&&is('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return;   /* the learner is typing */
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(key===' '&&is('button,a,summary,[role="button"]'))return;   /* space already presses the focused button */
  if(key==='Escape'){e.preventDefault();TTS.close();return}
  if(TTS.status!=='ready')return;
  switch(key){
    case ' ':case 'k':if(!e.repeat)TTS.toggle();break;
    case 'ArrowLeft':TTS.skip(-AUDIO_SKIP);break;
    case 'ArrowRight':TTS.skip(AUDIO_SKIP);break;
    case 'r':if(!e.repeat)TTS.restart();break;
    case '<':TTS.setRate(TTS.rate-AUDIO_RATES.step);break;
    case '>':TTS.setRate(TTS.rate+AUDIO_RATES.step);break;
    default:return;
  }
  e.preventDefault();             /* stops the page scrolling */
  if(onSeek)t.blur();             /* paint() does not move a focused seek bar */
});

/* the player element. `text` is the markdown to read (a string, or a function returning it). */
function audioPlayer(text,opt={}){
  const get=typeof text==='function'?text:()=>text;
  const raw=String(get()||'');
  if(raw.replace(/\[\[img:\d+\]\]/g,'').trim().length<(TTS.voice?2:40))return null;   /* too short to be worth reading aloud */
  const key=ttsHash(raw);
  const ico=(name,cls,title,fn)=>{const b=h('button',{type:'button',class:'aud-b '+cls,title,'aria-label':title,onclick:fn});b.innerHTML=AUD_ICON[name];return b};
  /* opt.reveal: a message-like {content,images,talk} whose text is emptied and then shown as it is spoken (the lesson) */
  const open=h('button',{type:'button',class:'aud-open',title:'Listen to this read aloud',onclick:async()=>{await TTS.open(key,get);if(opt.reveal)TTS.reveal(opt.reveal,key)}});
  const openIcon=h('span',{class:'aud-ic'});openIcon.innerHTML=AUD_ICON.head;
  const openTxt=h('span',{},'Listen');
  open.append(openIcon,openTxt);
  const play=ico('play','aud-play','Play',()=>TTS.toggle());
  const seek=h('input',{type:'range',class:'aud-seek',min:'0',max:'1000',value:'0',step:'1','aria-label':'Seek',oninput:()=>TTS.seek(seek.value/1000)});
  const time=h('span',{class:'aud-time'},'0:00');
  /* the speed is a number box: type any value (clamped to the allowed range) or use − / + */
  const rateIn=h('input',{type:'text',inputmode:'decimal',class:'aud-rate',title:`Type a speed from ${AUDIO_RATES.min} to ${AUDIO_RATES.max}`,'aria-label':'Playback speed',size:'4'});
  const commitRate=()=>{const v=parseFloat(String(rateIn.value).replace(',','.').replace(/[^0-9.]/g,''));if(isFinite(v)&&v>0)TTS.setRate(v);rateIn.value=(+TTS.rate.toFixed(2))+'×'};
  rateIn.addEventListener('focus',()=>{rateIn.value=String(+TTS.rate.toFixed(2));rateIn.select()});
  rateIn.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commitRate();rateIn.blur()}else if(e.key==='Escape'){rateIn.value=(+TTS.rate.toFixed(2))+'×';rateIn.blur()}e.stopPropagation()});
  rateIn.addEventListener('blur',commitRate);
  const slower=h('button',{type:'button',class:'aud-sp',title:'Slower','aria-label':'Slower',onclick:()=>TTS.setRate(TTS.rate-AUDIO_RATES.step)},'−');
  const faster=h('button',{type:'button',class:'aud-sp',title:'Faster','aria-label':'Faster',onclick:()=>TTS.setRate(TTS.rate+AUDIO_RATES.step)},'+');
  const speed=h('div',{class:'aud-speed',role:'group','aria-label':'Speed'},slower,rateIn,faster);
  const bar=h('div',{class:'aud-bar',role:'group','aria-label':'Audio player'},
    ico('restart','','Restart from the beginning',()=>TTS.restart()),
    ico('back','',`Back ${AUDIO_SKIP} seconds`,()=>TTS.skip(-AUDIO_SKIP)),
    play,
    ico('fwd','',`Forward ${AUDIO_SKIP} seconds`,()=>TTS.skip(AUDIO_SKIP)),
    seek,time,speed,
    ico('close','aud-x','Close player',()=>TTS.close()));
  /* a mouse click must not leave focus on a player button, or the next space would press that button again */
  bar.addEventListener('mousedown',e=>{if(e.target.closest('button')){e.preventDefault();if(document.activeElement===rateIn)rateIn.blur()}});
  if(opt.replay&&opt.reveal){   /* play it all again, with the text appearing as it is spoken */
    bar.insertBefore(h('button',{type:'button',class:'aud-replay',title:'Replay with the text appearing as it is spoken',onclick:()=>{
      const a=TTS.el;if(!a||TTS.key!==key)return;
      a.currentTime=0;a.play().catch(()=>{});TTS.reveal(opt.reveal,key);
    }},'↻ Replay lesson'),bar.lastChild);
  }
  const root=h('div',{class:'aud'+(opt.sticky?' aud-sticky':'')},open,bar);
  const w={root,paint(){
    const mine=TTS.key===key;
    const loading=mine&&TTS.status==='loading',ready=mine&&TTS.status==='ready';
    root.classList.toggle('loading',loading);root.classList.toggle('active',ready);
    open.hidden=ready;bar.hidden=!ready;
    openTxt.textContent=loading?'Preparing audio… (tap to cancel)':'Listen';
    open.title=loading?'Cancel':'Listen to this read aloud';
    if(!ready)return;
    const a=TTS.el,d=isFinite(a.duration)?a.duration:0;
    /* redraw the icon only when it really changes: replacing it between mouse-down and mouse-up makes the browser drop the click */
    const icon=a.paused?'play':'pause';if(play.dataset.icon!==icon){play.dataset.icon=icon;play.innerHTML=AUD_ICON[icon]}
    const t=a.paused?'Play':'Pause';play.title=t;play.setAttribute('aria-label',t);
    if(document.activeElement!==seek)seek.value=d?String(Math.round(a.currentTime/d*1000)):'0';
    time.textContent=ttsTime(a.currentTime)+(d?' / '+ttsTime(d):'');
    if(document.activeElement!==rateIn)rateIn.value=(+TTS.rate.toFixed(2))+'×';
    slower.disabled=TTS.rate<=AUDIO_RATES.min;faster.disabled=TTS.rate>=AUDIO_RATES.max;
  }};
  TTS.widgets.add(w);w.paint();
  return root;
}

/* the "Voice replies" switch (put one in every chat header; they stay in step with each other) */
function voiceToggle(){
  const el=h('button',{type:'button',class:'aud-voice',onclick:()=>TTS.setVoice(!TTS.voice)});
  const t={el,paint(){
    el.classList.toggle('on',TTS.voice);el.setAttribute('aria-pressed',TTS.voice?'true':'false');
    el.textContent=TTS.voice?'🎧 Voice on':'🎧 Voice';
    el.title=TTS.voice?'Voice replies are on: Prof. Mavie reads each answer aloud. Click to turn off.':'Turn on voice replies: Prof. Mavie reads each answer aloud (the text still shows).';
  }};
  TTS.toggles.add(t);t.paint();return el;
}

/* ---------- text that flows with the voice ----------
   The speech service gives no word timestamps, so the position in the text is estimated from the position in the audio:
   (seconds played / total seconds) of the words that are actually spoken. Pause, seek, restart and speed changes all just work. */
function ttsWeights(text){
  const list=[];let cum=0,inCode=false,pos=0;
  for(const line of String(text).split('\n')){
    const start=pos;pos+=line.length+1;
    if(/^\s*```/.test(line)){if(!inCode)cum+=28;inCode=!inCode;list.push({end:Math.min(pos,text.length),cum});continue}   /* a code block is only announced, not read */
    if(inCode){list.push({end:Math.min(pos,text.length),cum});continue}
    for(const w of line.matchAll(/\S+/g)){
      const t=w[0].replace(/\[\[img:\d+\]\]/g,'').replace(/^\[\d{1,2}\]$/,'').replace(/https?:\/\/\S*/g,'').replace(/\]\([^)]*\)/g,'').replace(/[*_#`~>|\[\]]/g,'');
      if(t.length)cum+=t.length+1;
      list.push({end:start+w.index+w[0].length,cum});
    }
  }
  return{list,total:cum};
}
const TTS_W=new WeakMap();   /* per message, kept out of the message itself so it never ends up in a saved map */
function ttsRevealEnd(m,frac){
  let W=TTS_W.get(m);if(!W)TTS_W.set(m,W=ttsWeights(m.content));
  if(!W.total||frac>=1)return m.content.length;
  const target=Math.max(0,frac)*W.total+6;   /* the text runs a few letters ahead of the voice, which reads more naturally */
  for(const x of W.list)if(x.cum>=target)return x.end;
  return m.content.length;
}
/* the body of a teacher answer. When m.talk is set (the voice is playing this answer) the text is revealed as it is spoken. */
/* the nearest ancestor that scrolls */
function ttsScroller(el){
  for(let e=el.parentElement;e;e=e.parentElement){const oy=getComputedStyle(e).overflowY;if(oy==='auto'||oy==='scroll')return e}
  return null;
}
function talkBody(m,opt={}){   /* opt.watch: stay ready to start revealing later (the lesson); chat answers only follow when they were created while revealing */
  const wrap=h('div',{class:'talk'});
  const f={wrap,m,last:-1,paint(){
    const a=TTS.el,revealing=!!m.talk;let end=m.content.length;
    if(m.talk){
      if(TTS.key===m.talk&&TTS.status==='ready'&&a){
        const d=a.duration;
        end=!isFinite(d)||!d?0:a.ended?m.content.length:ttsRevealEnd(m,a.currentTime/d);
      }
      if(end>=m.content.length)m.talk=null;   /* fully revealed, or the voice was closed: from now on show everything */
    }
    if(end===f.last)return;f.last=end;
    /* while the voice is revealing text the view follows the newest word, unless the learner has scrolled up to read something earlier */
    const anchor=revealing&&wrap.isConnected?(wrap.closest('.msg,.lesson')||wrap):null,box=anchor?ttsScroller(anchor):null;
    const pin=anchor&&anchor.classList.contains('lesson')?anchor.parentElement.querySelector(':scope > .aud-sticky'):null,pinH=pin?pin.offsetHeight+14:0;   /* a pinned player covers the bottom of the view */
    const tail=!!box&&anchor.getBoundingClientRect().bottom-(box.getBoundingClientRect().bottom-pinH)<120;   /* the end of the text is on screen (or just below it) */
    wrap.replaceChildren(mdToDom(end>=m.content.length?m.content:m.content.slice(0,end),m.talk?null:m.images));   /* no images while the voice is revealing the text; they come back once it has finished or the player is closed */
    if(tail){const over=anchor.getBoundingClientRect().bottom-(box.getBoundingClientRect().bottom-pinH-20);if(over>0)box.scrollTop+=over}
    if(!m.talk&&!opt.watch)TTS.followers.delete(f);
  }};
  f.paint();
  if(m.talk||opt.watch){TTS.followers.add(f);if(m.talk)TTS.tick()}   /* not synced right now: the node is not on the page yet */
  return wrap;
}
