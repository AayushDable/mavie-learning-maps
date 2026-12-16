'use strict';
/* Image support for the AI Teacher: attach (drag & drop, paste, 📎), right-click "Discuss image", chat thumbnails */
const IMG_MAX_PX=1024,IMG_MAX_N=3,IMG_DEFAULT_Q='Can you explain this image to me?';

function loadImgEl(url){return new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('That file could not be read as an image.'));i.src=url})}
/* shrink a picture to at most IMG_MAX_PX on its long side and return a JPEG data URL (fewer tokens, small request) */
async function shrinkBlob(blob){
  const u=URL.createObjectURL(blob);
  try{
    const i=await loadImgEl(u),W=i.naturalWidth||800,H=i.naturalHeight||600,s=Math.min(1,IMG_MAX_PX/Math.max(W,H));
    const w=Math.max(1,Math.round(W*s)),hh=Math.max(1,Math.round(H*s)),c=document.createElement('canvas');
    c.width=w;c.height=hh;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,hh);x.drawImage(i,0,0,w,hh);
    const out=c.toDataURL('image/jpeg',.85);
    if(!/^data:image\/jpeg;base64,.{200,}/.test(out))throw new Error('That image could not be converted.');
    return out;
  }finally{URL.revokeObjectURL(u)}
}
const pendingFull=()=>teacher.pending.length>=IMG_MAX_N;
function pushPending(im){
  if(pendingFull()){toast(`You can attach up to ${IMG_MAX_N} images per message.`);return false}
  teacher.pending.push(im);teacherPaint();return true;
}
async function addImageFiles(files){
  for(const f of [...files]){
    if(!f||!/^image\//i.test(f.type)){toast('Only image files can be attached.');continue}
    if(f.size>25*1024*1024){toast('That image is too large (over 25 MB).');continue}
    if(pendingFull()){toast(`You can attach up to ${IMG_MAX_N} images per message.`);break}
    try{pushPending({src:await shrinkBlob(f),title:f.name||'image'})}catch(e){toast(e.message||String(e),{kind:'err'})}
  }
  focusChatInput();
}
/* an image that lives on the web (a lesson figure): the server downloads it for us, we shrink it, and only real image data
   is ever sent to the model. If it cannot be fetched, nothing is attached (a bare link often fails on the provider side). */
async function addImageUrl(im){
  const title=im.title||'image';let src=im.src;
  if(/^https?:/i.test(src)){
    try{
      const r=await fetch(`${backendUrl}/api/image?url=${encodeURIComponent(src)}`);
      if(!r.ok){let m='';try{m=(await r.json()).error.message}catch{}throw new Error(m||`status ${r.status}`)}
      src=await shrinkBlob(await r.blob());
    }catch(e){toast(`Could not load that image (${e.message||e}). Save it and drop it into the chat instead.`,{kind:'err',ms:7000});return}
  }
  pushPending({src,title});focusChatInput();
}
function focusChatInput(){setTimeout(()=>{const t=teacher.open?document.querySelector('#panel .tin'):(quick.open?$('#qIn'):null);if(t)t.focus()},0)}
/* right-click "Discuss image with Prof. Mavie": use the quick chat if it is open, otherwise the full teacher */
function discussImage(im){
  const id=S.nodes[teacher.focus]&&(teacher.open||quick.open)?teacher.focus:sel;
  if(!S.nodes[id])return;
  if(!teacher.open&&!quick.open)openTeacher(id);
  else if(quick.open)syncQuickFocus();
  addImageUrl(im);
}
function openImageMenu(e,im){
  e.preventDefault();e.stopPropagation();
  menu.innerHTML='';
  const item=(label,fn)=>menu.append(h('button',{onclick:()=>{closeMenu();fn()}},label));
  item('💬 Discuss image with Prof. Mavie',()=>discussImage(im));
  item('🔍 View larger',()=>openLightbox(im));
  if(im.page&&/^https?:/i.test(im.page))item('🌐 Open source page',()=>window.open(im.page,'_blank','noopener'));
  menu.style.display='block';
  menu.style.left=Math.max(4,Math.min(e.clientX,innerWidth-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(4,Math.min(e.clientY,innerHeight-menu.offsetHeight-8))+'px';
}
/* ---------- pieces used by the chat views ---------- */
/* the little previews above the input, with a remove button each */
function attachThumbs(){
  return teacher.pending.map((im,i)=>h('div',{class:'athumb',title:im.title||''},
    h('img',{src:im.src,alt:im.title||'attached image',style:'width:100%;height:100%;object-fit:cover;display:block',referrerpolicy:'no-referrer'}),
    h('button',{title:'Remove',onclick:()=>{teacher.pending.splice(i,1);teacherPaint()}},'✕')));
}
const attachBtn=()=>h('button',{class:'attbtn',title:'Attach an image (you can also drop or paste one)',onclick:()=>$('#imgFile').click()},'📎');
/* a sent user message: thumbnails first, then the text */
function userMsgEl(m){
  const ims=(m.images||[]).filter(i=>i&&i.src);
  return h('div',{class:'msg u'},
    ims.length?h('div',{class:'uimgs'},...ims.map(im=>h('img',{src:im.src,alt:im.title||'shared image',title:'Click to enlarge',style:'width:88px;height:88px;object-fit:cover;border-radius:8px;cursor:zoom-in;display:block;background:#fff',referrerpolicy:'no-referrer',onclick:()=>openLightbox(im),oncontextmenu:e=>openImageMenu(e,im)}))):null,
    m.content);
}
/* paste an image straight into either chat box */
function onPasteImages(e){
  const files=[...(e.clipboardData&&e.clipboardData.files||[])].filter(f=>/^image\//i.test(f.type));
  if(!files.length)return;e.preventDefault();addImageFiles(files);
}
/* ---------- wiring (load time) ---------- */
$('#imgFile').addEventListener('change',e=>{const f=[...e.target.files];e.target.value='';if(f.length)addImageFiles(f)});
$('#qIn').addEventListener('paste',onPasteImages);
$('#qAttachBtn').onclick=()=>$('#imgFile').click();
/* drag & drop onto the sidebar chat or the quick chat */
function dropZone(el,active){
  let depth=0;
  const hasImg=e=>e.dataTransfer&&[...e.dataTransfer.types||[]].includes('Files');
  el.addEventListener('dragenter',e=>{if(!active()||!hasImg(e))return;e.preventDefault();depth++;el.classList.add('dropping')});
  el.addEventListener('dragover',e=>{if(!active()||!hasImg(e))return;e.preventDefault();e.dataTransfer.dropEffect='copy'});
  el.addEventListener('dragleave',e=>{if(!active())return;depth=Math.max(0,depth-1);if(!depth)el.classList.remove('dropping')});
  el.addEventListener('drop',e=>{
    if(!active()||!hasImg(e))return;
    e.preventDefault();depth=0;el.classList.remove('dropping');
    addImageFiles(e.dataTransfer.files);
  });
}
dropZone($('#panel'),()=>teacher.open);
dropZone($('#quick'),()=>quick.open);
