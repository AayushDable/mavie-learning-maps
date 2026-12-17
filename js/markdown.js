'use strict';
/* Markdown + math rendering */
/* ---------- AI Teacher ---------- */
function inlineMd(s){
  const out=[],re=/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*)/g;let last=0,m;
  while((m=re.exec(s))){if(m.index>last)out.push(s.slice(last,m.index));const t=m[0];
    out.push(t.startsWith('**')?h('b',{},t.slice(2,-2)):t[0]==='`'?inlineCopy(h('code',{},t.slice(1,-1))):h('i',{},t.slice(1,-1)));last=m.index+t.length}
  if(last<s.length)out.push(s.slice(last));return out;
}
/* a fenced code block with a copy button in its top-right corner, shown on hover (always on touch screens) */
function copyText(t){
  if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(t);
  return new Promise((ok,no)=>{/* older browsers / non-secure pages */
    const ta=h('textarea',{style:'position:fixed;left:-9999px;top:0',readonly:''});ta.value=t;document.body.append(ta);ta.select();
    try{document.execCommand('copy')?ok():no(new Error('copy failed'))}catch(e){no(e)}finally{ta.remove()}
  });
}
/* small inline `code` chips: one click copies them (a drag to select part of one is left alone) */
function inlineCopy(el){
  el.title='Click to copy';let timer=0;
  el.addEventListener('click',async e=>{
    const sel=window.getSelection&&window.getSelection().toString();if(sel)return;
    e.preventDefault();e.stopPropagation();
    clearTimeout(timer);
    try{await copyText(el.textContent);el.dataset.copied='Copied'}catch{el.dataset.copied='Press Ctrl+C'}
    el.classList.add('copied');timer=setTimeout(()=>el.classList.remove('copied'),1100);
  });
  return el;
}
function codeBox(code,pre){
  let timer=0;
  const btn=h('button',{type:'button',class:'copybtn',title:'Copy code','aria-label':'Copy code',
    onpointerdown:e=>e.stopPropagation(),
    onclick:async e=>{
      e.preventDefault();e.stopPropagation();
      clearTimeout(timer);
      try{await copyText(code);btn.textContent='✓ Copied';btn.classList.add('done')}
      catch{btn.textContent='Press Ctrl+C';btn.classList.remove('done')}
      timer=setTimeout(()=>{btn.textContent='⧉ Copy';btn.classList.remove('done')},1600);
    }},'⧉ Copy');
  return h('div',{class:'codebox'},pre||h('pre',{},h('code',{},code)),btn);
}
function mdToDomBasic(text,imgs){
  const root=h('div',{class:'md'}),L=String(text).replace(/<think>[\s\S]*?<\/think>/gi,'').trim().split('\n');
  const UL=/^\s*[-*•]\s+/,OL=/^\s*\d+[.)]\s+/,HD=/^#{1,6}\s+/,FN=/^\s*```/,IMG=/^\s*\[\[img:(\d+)\]\]\s*$/;let i=0;
  while(i<L.length){
    const ln=L[i];
    const IM=IMG.exec(ln);
    if(IM){const im=imgs&&imgs[+IM[1]-1];if(im&&/^https?:\/\//i.test(im.src||''))root.append(figEl(im));i++;continue}
    if(FN.test(ln)){const buf=[];i++;while(i<L.length&&!FN.test(L[i]))buf.push(L[i++]);i++;root.append(codeBox(buf.join('\n')));continue}
    if(UL.test(ln)){const ul=h('ul');while(i<L.length&&UL.test(L[i]))ul.append(h('li',{},inlineMd(L[i++].replace(UL,''))));root.append(ul);continue}
    if(OL.test(ln)){const ol=h('ol');while(i<L.length&&OL.test(L[i]))ol.append(h('li',{},inlineMd(L[i++].replace(OL,''))));root.append(ol);continue}
    if(HD.test(ln)){root.append(h('div',{class:'mh'},inlineMd(ln.replace(HD,''))));i++;continue}
    if(!ln.trim()){i++;continue}
    const buf=[];while(i<L.length&&L[i].trim()&&!FN.test(L[i])&&!UL.test(L[i])&&!OL.test(L[i])&&!HD.test(L[i])&&!IMG.test(L[i]))buf.push(L[i++]);
    root.append(h('p',{},inlineMd(buf.join('\n').replace(/\[\[img:\d+\]\]/g,''))));
  }
  return root;
}
/* ---------- markdown + math (marked -> DOMPurify -> KaTeX) ---------- */
function mathEl(m){
  const wrap=h('span',{class:m.display?'mathd':'mathi'});
  if(window.katex){
    try{wrap.innerHTML=window.katex.renderToString(m.tex,{displayMode:m.display,throwOnError:false,strict:'ignore',trust:false,output:'htmlAndMathml'});return wrap}catch{}
  }
  wrap.textContent=m.display?'$$'+m.tex+'$$':'$'+m.tex+'$';return wrap;
}
/* only ~~double tildes~~ cross text out: a single ~ stays as typed, so "HEAD~2 and HEAD~3" survives */
let tildeFixed=false;
function fixTilde(){
  if(tildeFixed)return;tildeFixed=true;
  window.marked.use({tokenizer:{del(src){
    const m=/^~~(?=[^\s~])([\s\S]*?[^\s~])~~(?!~)/.exec(src);
    if(m)return{type:'del',raw:m[0],text:m[1],tokens:this.lexer.inlineTokens(m[1])};
    /* returning nothing (not false) stops marked falling back to its single-tilde rule */
  }}});
}
function renderMd(src){
  const maths=[],stash=(tex,display)=>{maths.push({tex,display});return 'MATHPH'+(maths.length-1)+'Z'};
  /* pull math out first (never inside code) so markdown cannot mangle it */
  const masked=String(src).replace(/\[\[img:\d+\]\]/g,'').split(/(```[\s\S]*?```|`[^`\n]+`)/g).map((seg,i)=>i%2?seg:seg
    .replace(/\$\$([\s\S]+?)\$\$/g,(_,t)=>stash(t.trim(),true))
    .replace(/\\\[([\s\S]+?)\\\]/g,(_,t)=>stash(t.trim(),true))
    .replace(/\\\(([\s\S]+?)\\\)/g,(_,t)=>stash(t.trim(),false))
    .replace(/(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\d$\w])/g,(_,t)=>stash(t,false))).join('');
  if(!DOMPurify._mm){DOMPurify.addHook('afterSanitizeAttributes',n=>{if(n.tagName==='A'){n.setAttribute('target','_blank');n.setAttribute('rel','noopener noreferrer')}});DOMPurify._mm=true}
  fixTilde();
  const frag=DOMPurify.sanitize(window.marked.parse(masked,{gfm:true,breaks:false}),{RETURN_DOM_FRAGMENT:true,FORBID_TAGS:['img','style','form','input','button','textarea','select']});
  /* put the rendered math back (KaTeX output is generated by us, after sanitising) */
  const tw=document.createTreeWalker(frag,NodeFilter.SHOW_TEXT),nodes=[];while(tw.nextNode())nodes.push(tw.currentNode);
  for(const t of nodes){
    if(!/MATHPH\d+Z/.test(t.nodeValue))continue;
    const parts=t.nodeValue.split(/MATHPH(\d+)Z/),f=document.createDocumentFragment();
    parts.forEach((p,i)=>{if(i%2===0){if(p)f.append(p)}else f.append(mathEl(maths[+p]))});
    t.replaceWith(f);
  }
  for(const c of frag.querySelectorAll('code'))if(!c.closest('pre'))inlineCopy(c);
  /* code blocks: sanitising strips buttons, so the copy button is added to each <pre> afterwards */
  for(const pre of [...frag.querySelectorAll('pre')]){const box=codeBox(pre.textContent.replace(/\n$/,''),pre.cloneNode(true));pre.replaceWith(box)}
  return frag;
}
function mdToDom(text,imgs){
  if(!(window.marked&&window.DOMPurify))return mdToDomBasic(text,imgs);
  const root=h('div',{class:'md'}),L=String(text).replace(/<think>[\s\S]*?<\/think>/gi,'').trim().split('\n');
  const IMG=/^\s*\[\[img:(\d+)\]\]\s*$/,FN=/^\s*```/;let buf=[],fence=false;
  const flush=()=>{const t=buf.join('\n');buf=[];if(t.trim())root.append(renderMd(t))};
  for(const ln of L){
    if(FN.test(ln))fence=!fence;
    const IM=!fence&&IMG.exec(ln);
    if(IM){flush();const im=imgs&&imgs[+IM[1]-1];if(im&&/^https?:\/\//i.test(im.src||''))root.append(figEl(im));continue}
    buf.push(ln);
  }
  flush();return root;
}