'use strict';
/* Utilities, localStorage wrapper, config and backend URL */
const $=s=>document.querySelector(s);
const safeStore=(k)=>{try{const s=window[k];s.setItem('_t','1');s.removeItem('_t');return s}catch{return{getItem:()=>null,setItem(){},removeItem(){}}}};
/* Every signed-in user gets their own slice of localStorage, so people sharing one browser never see each other's maps or settings.
   The server puts the user id in <meta name="mm-user">. */
const LS=(()=>{
  const raw=safeStore('localStorage'),meta=n=>(document.querySelector(`meta[name=${n}]`)||{}).content||'';
  const ns='u:'+(meta('mm-user')||'anon')+':';
  /* One-time carry-over: maps saved before logins existed live under the old, un-prefixed keys. The first admin inherits them. */
  if(meta('mm-legacy')==='1')for(const k of['mm.map','mm.cfg','mm.qsize']){try{const v=raw.getItem(k);if(v!=null&&raw.getItem(ns+k)==null)raw.setItem(ns+k,v)}catch{}}
  return{getItem:k=>raw.getItem(ns+k),setItem:(k,v)=>raw.setItem(ns+k,v),removeItem:k=>raw.removeItem(ns+k)};
})();
function h(tag,props={},...kids){const e=document.createElement(tag);for(const[k,v]of Object.entries(props||{})){if(k==='class')e.className=v;else if(k==='style')e.style.cssText=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v===true)e.setAttribute(k,'');else if(v!==false&&v!=null)e.setAttribute(k,v);}for(const c of kids.flat()){if(c==null||c===false)continue;e.append(c.nodeType?c:document.createTextNode(String(c)));}return e;}
const fmt=n=>n>=1000?(n/1000).toFixed(n>=10000?0:1)+'k':String(n);
const ENGINES={google:['Google','https://www.google.com/search?q={q}'],ddg:['DuckDuckGo','https://duckduckgo.com/?q={q}'],bing:['Bing','https://www.bing.com/search?q={q}'],brave:['Brave','https://search.brave.com/search?q={q}'],youtube:['YouTube','https://www.youtube.com/results?search_query={q}'],wiki:['Wikipedia','https://en.wikipedia.org/w/index.php?search={q}'],scholar:['Google Scholar','https://scholar.google.com/scholar?q={q}'],custom:['Custom','']};

/* ---------- config & .env loader ---------- */
let saved={};try{saved=JSON.parse(LS.getItem('mm.cfg')||'{}')}catch{}
const cfg=Object.assign({engine:'google',custom:'',ctxLimit:32000,cacheCtl:false,pathCtx:false,theme:'light',exaN:5,progMode:true,panelW:340,panelMin:false},saved);
const saveCfg=()=>LS.setItem('mm.cfg',JSON.stringify(cfg));

/* Set BACKEND_URL to your deployed server, e.g. 'https://my-app.example.com'. Leave '' when server.js serves this page itself. */
const BACKEND_URL='';
let backendUrl = new URL('.', document.baseURI).href.replace(/\/+$/, '');
const envReady=Promise.resolve();