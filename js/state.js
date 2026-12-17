'use strict';
/* App state, tree helpers */
/* ---------- state ---------- */
let S={subject:'',hint:'',profile:null,trail:[],rootId:null,nextId:1,nodes:{}};
let sel=null,recs=[],undoStack=[];
const busy=new Set();
const view={x:40,y:40,k:1};
const chat={messages:[],lastIn:0,lastOut:0,lastCached:0,totIn:0,totOut:0,warned:false};
const teacher={open:false,focus:null,log:[],busy:false,draft:'',gen:0,stream:'',streamImgs:[],pending:[],greet:null,simSeen:-1,memos:[]};
const quick={open:false,draft:'',unread:false};

/* ---------- tree helpers ---------- */
const normDiff=d=>{d=String(d||'').toLowerCase();return['beginner','intermediate','advanced'].includes(d)?d:''};
function addNode(parent,o){const id='n'+(S.nextId++);S.nodes[id]={id,parent:parent||null,title:String(o.title||'Untitled').trim().slice(0,80),desc:String(o.desc||''),difficulty:normDiff(o.difficulty),hours:Number(o.hours)>0?Math.round(Number(o.hours)*10)/10:0,status:'todo',explanation:'',notes:'',lesson:null,practical:null,images:[],collapsed:false,children:[]};if(parent)S.nodes[parent].children.push(id);return id}
function descendants(id){const out=[];(function w(i){out.push(i);S.nodes[i].children.forEach(w)})(id);return out}
function pathNodes(id){const a=[];let n=S.nodes[id];while(n){a.unshift(n);n=n.parent?S.nodes[n.parent]:null}return a}
const pathStr=n=>pathNodes(n.id).map(x=>x.title).join(' > ');
function pct(id){const n=S.nodes[id];if(n.status==='done')return 100;if(!n.children.length)return 0;return Math.round(n.children.reduce((s,c)=>s+pct(c),0)/n.children.length)}
function reveal(id){let n=S.nodes[id];while(n&&n.parent){n=S.nodes[n.parent];n.collapsed=false}}
