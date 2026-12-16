'use strict';
/* Interactive visualizations (Play with concept) */
/* ---------- Interactive visualization: generated HTML, shown in a sandboxed iframe ---------- */
function vizExtract(t){
  const f=String(t).match(/```(?:html)?\s*\n([\s\S]*?)```/i);
  let s=(f?f[1]:String(t)).trim();
  const i=s.search(/<!doctype html|<html/i);
  if(i>0)s=s.slice(i);
  return s;
}
function vizSecure(html){
  /* block all network access from inside the visualization */
  const meta='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:">';
  if(/<head[^>]*>/i.test(html))return html.replace(/<head[^>]*>/i,m=>m+meta);
  if(/<!doctype[^>]*>/i.test(html))return html.replace(/<!doctype[^>]*>/i,m=>m+'\n<head>'+meta+'</head>');
  return '<!doctype html><head>'+meta+'</head>'+html;
}
/* 'I didn't understand this': ask what went wrong, then build a new visualization that addresses it */
function askVizProblem(id){
  const n=S.nodes[id];if(!n)return;
  const ta=h('textarea',{placeholder:'e.g. I don\'t see how the slider changes the result. / The numbers are confusing. / I expected it to show X.',style:'min-height:120px'});
  const go=h('button',{class:'primary',onclick:()=>{const t=ta.value.trim();if(!t){ta.focus();return}ov.remove();vizMake(id,t,(S.nodes[id].viz&&S.nodes[id].viz.level)||'good')}},'Make a new one');
  const ov=h('div',{class:'overlay'},h('div',{class:'card'},
    h('h1',{},'Whats the problem?'),
    h('p',{},'Tell me and I’ll make a new one for you.'),
    ta,
    h('div',{class:'actions'},go,h('button',{onclick:()=>ov.remove()},'Cancel'))));
  document.body.append(ov);
  setTimeout(()=>ta.focus(),0);
}
/* nothing built yet: ask how much help the learner wants, so a simple topic does not get a big production */
function openVizChooser(id){
  const n=S.nodes[id];if(!n)return;
  const pick=lv=>{ov.remove();vizMake(id,'',lv)};
  const opt=(lv,t,sub)=>h('button',{class:'vopt',onclick:()=>pick(lv)},h('b',{},t),h('small',{},sub));
  const ov=h('div',{class:'overlay',onclick:e=>{if(e.target===ov)ov.remove()}},h('div',{class:'card'},
    h('h1',{},'🎨 Play with “'+n.title+'”'),
    h('p',{},'Nothing here yet. How much help do you want with this one?'),
    opt('basic','⚡ Quick and simple','I know this concept well already. Just a basic one, fast.'),
    opt('good','👍 Good enough','I know the idea, but not everything. Something solid and clear.'),
    opt('great','🌟 Make it great','I’m new to this. Take your time and make it really good.'),
    h('div',{class:'actions'},h('button',{onclick:()=>ov.remove()},'Cancel'))));
  document.body.append(ov);
}
function openViz(id){
  const n=S.nodes[id];if(!n)return;
  if(!n.viz){openVizChooser(id);return}
  const mkFrame=()=>h('iframe',{class:'vizfr',sandbox:'allow-scripts',srcdoc:n.viz.html,title:'Interactive visualization: '+n.title});
  let fr=mkFrame();
  /* reset: replace the iframe with a fresh one so the same visualization starts again from its initial state */
  const reset=()=>{const nf=mkFrame();fr.replaceWith(nf);fr=nf};
  const ov=h('div',{class:'overlay'},h('div',{class:'card viz'},
    h('div',{class:'vizhead'},h('h1',{},'🎨 '+n.title),
      h('button',{title:'Reload this visualization from its starting state',onclick:reset},'⟲ Reset visualization'),
      h('button',{title:'Tell us what did not make sense and get a new visualization',onclick:()=>{ov.remove();askVizProblem(id)}},'🤔 I didn’t understand this'),
      h('button',{title:'Generate a new visualization',onclick:()=>{ov.remove();openVizChooser(id)}},'↻ New'),
      h('button',{onclick:()=>ov.remove()},'Close')),
    fr,
    h('p',{class:'vizhint'},'Use the controls inside the visualization. It runs in a sandbox and cannot see your map or the internet.')));
  document.body.append(ov);
}
function vizMake(id,problem='',level='good'){
  select(id);
  return runTask(id,async()=>{
    const n=S.nodes[id];if(!n)return;
    const prev=problem&&n.viz?`\nThe previous visualization did NOT work for the learner. Their problem with it:\n<problem>\n${problem.trim()}\n</problem>\nMake a DIFFERENT and more suitable visualization that fixes this problem. Use a simpler, more concrete model if the learner was confused.\n`:'';
    const LV={
      basic:{len:'Keep it short and simple: under 150 lines, one plain clear model, no elaborate animation or styling.',
        design:'',ctl:'1-3 controls (sliders, buttons or toggles)'},
      good:{len:'Aim for roughly 150-350 lines: tidy, clear and well styled, but focused on one model of the core idea.',
        design:'\n\nDESIGN RULES:\n- Clean modern styling (coherent palette, rounded cards, readable system-ui type) and smooth transitions when values change.\n- Handle resizing and touch as well as mouse.\n',ctl:'3-4 controls (sliders, buttons, toggles or draggable handles)'},
      great:{len:'Length is not a concern: a rich, polished piece of 300-700 lines is welcome, as long as the document is complete and well formed.',
        design:'\n\nDESIGN RULES (aim for the quality of a hand-crafted explorable explanation, not a bare demo):\n- Use real animation (requestAnimationFrame), smooth transitions, drag interaction on the canvas or SVG, hover details and, where the idea is a process, a step-through or play/pause timeline.\n- Where it fits, use simple physics or simulation, linked views (e.g. a diagram and a graph that update together) and colour that encodes meaning, with a small legend.\n- Polished modern styling: a coherent palette, rounded cards, clear typography (system-ui), generous spacing, crisp labels drawn inside the visual.\n- Handle resizing (redraw on window resize) and support touch as well as mouse.\n- Prefer one great, focused model of the core idea over many small widgets.\n',ctl:'usually 3-6 meaningful controls (sliders, buttons, toggles, draggable handles)'}
    }[level]||{};
    const p=`Create ONE interactive visualization that helps a learner understand “${n.title}” (path: ${pathStr(n)}), for a ${n.difficulty||'beginner'} learner.${n.lesson?'\nThe learner has just read the lesson on this topic (it is in the conversation above). Build the visualization around its core idea.':''}${prev}\n\nTECHNICAL RULES:\n- Reply with ONE complete HTML document inside a single \`\`\`html code block, and nothing else.\n- Inline <style> and <script> only. No external scripts, stylesheets, fonts, images or network requests.\n- Vanilla JavaScript with SVG or canvas. No alert, prompt or confirm.\n- Responsive and readable on a white background. ${LV.len}${LV.design}\n\nLEARNING RULES:\n- Show a model of the idea that the learner can change: ${LV.ctl} whose effects appear immediately.\n- Show a live readout that says in plain words what is happening and why.\n- Include a one-sentence “What to notice” hint that tells the learner what to try.\n- Be accurate. If the idea is a formula or a process, the visual must follow the real rule, not an invented one.`;
    const raw=String(await chatAsk(p,{node:n})).replace(/<think>[\s\S]*?<\/think>/gi,'');
    const html=vizExtract(raw);
    if(!/<script/i.test(html)||!/<\/html>|<body/i.test(html))throw new Error('The model did not return a usable visualization. Try again.');
    n.viz={html:vizSecure(html),at:Date.now(),level};
    toast(`Visualization ready: “${n.title}”`);
    openViz(id);
  });
}
