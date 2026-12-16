'use strict';
/* Simulate code run: a fake terminal where the AI plays the machine. Nothing is ever executed. Programmer feature (Settings). */
(()=>{const st=document.createElement('style');st.textContent=`
.simcard{width:min(860px,94vw);height:min(80vh,680px);display:flex;flex-direction:column;gap:8px;padding:14px}
.simhead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.simhead h1{flex:1;margin:0;font-size:16px;min-width:140px}
.simscreen{flex:1;min-height:0;overflow:auto;background:#0d1117;color:#e6edf3;border-radius:10px;padding:12px;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.simscreen .cmd{color:#7ee787;white-space:pre-wrap;word-break:break-word}
.simscreen .out{white-space:pre-wrap;word-break:break-word;margin:0 0 10px}
.simscreen .snote{color:#8b949e;font:italic 12.5px/1.5 system-ui,sans-serif;white-space:pre-wrap;margin:0 0 10px}
.simscreen .serr{color:#ff7b72;white-space:pre-wrap;margin:0 0 10px}
.simscreen .dim{color:#8b949e;white-space:pre-wrap;margin:0 0 10px}
.simin{display:flex;gap:8px;align-items:flex-start;background:#0d1117;border-radius:10px;padding:8px 10px}
.simin b{color:#7ee787;font:13px/1.5 ui-monospace,Menlo,Consolas,monospace}
.simin textarea{flex:1;min-width:0;background:transparent;border:0;outline:0;resize:none;padding:0;margin:0;max-height:140px;color:#e6edf3;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.simchips{display:flex;gap:6px;flex-wrap:wrap}
.simenv{font:12px ui-monospace,Menlo,Consolas,monospace;opacity:.75;padding:2px 8px;border-radius:999px;border:1px solid currentColor}
.simenv:empty{display:none}
`;document.head.append(st)})();

const hasCode=n=>!!(n&&n.lesson&&typeof n.lesson.text==='string'&&/^\s*```/m.test(n.lesson.text));
function lessonCode(n){
  const out=[],t=(n&&n.lesson&&n.lesson.text)||'',re=/```([\w+#.-]*)[^\n]*\n([\s\S]*?)```/g;let m;
  while((m=re.exec(t)))out.push({lang:m[1]||'',code:m[2].trim()});
  return out;
}
/* the instructions that turn the model into a terminal; stored once per session so the cached prefix stays stable */
function simIntro(n){
  const blocks=lessonCode(n);
  const code=blocks.length?'\n\nCode from the lesson the learner just read (treat each block as a file they can run, name it sensibly, e.g. main.py):\n'+blocks.map((b,i)=>`--- block ${i+1}${b.lang?' ('+b.lang+')':''} ---\n${b.code}`).join('\n\n').slice(0,5000):'';
  return `You are now a SIMULATED TERMINAL for a programming learner. Topic: “${n.title}” (path: ${pathStr(n)}). Nothing really runs; you imagine exactly what a real machine would print.\n\nENVIRONMENT: you are not tied to one tool. Work out from what the learner types (and from the lesson) what they are trying to do, and act as that environment: a shell command means bash on Linux (current directory ~/project); Python code means the Python interpreter or REPL; SQL means a database client (psql-style tables and messages); JavaScript means node; any other language means its own compiler or interpreter, including compile errors. A plain-English request is not a command, so pick the environment that best demonstrates it. If it is unclear, use the language of the lesson code, otherwise a shell. Stay in the same environment until the learner clearly switches. Files, variables, tables and installed packages persist for the whole session, whichever environment is used.\n\nPACKAGES AND INSTALLING: this is a well-equipped developer machine with internet access. Assume that every real, publicly available library or package (PyPI, npm, crates, gems and so on) that the learner's code imports or uses is already installed, at a recent version, and works, so never print ModuleNotFoundError, "command not found" or a similar missing-library error for a real package. Only show such an error when the learner explicitly asks to see it or the package genuinely does not exist. Network use, such as a library downloading a model file the first time, simply works. When the learner types an install command (pip, pip3, npm, yarn, apt, cargo, gem and so on), run it as a shell command and show realistic install output, for example "Collecting tiktoken" ... "Successfully installed tiktoken-0.9.0". This also applies when it is typed at a Python or Node prompt in notebook style (!pip install x, %pip install x) or without a shell prompt (pip install x): do not answer with a SyntaxError, because the learner clearly means the shell command, so run it and then add one short sentence after a --- line saying that in a real Python REPL this command is typed in the system shell, not at the >>> prompt. After installing, stay in the environment the learner was in.\n\nRULES:\n- Start EVERY reply with one line naming the environment, exactly like [env: bash], [env: python], [env: sql] or [env: node]. Nothing comes before it.\n- After that line, reply with terminal output only: plain text, no markdown, no code fences, no greeting, no "Sure".\n- Whatever the learner types, print exactly what the real environment would print, including real-looking errors, stack traces and exit codes when relevant. Be faithful to how the language and tools really behave. If the code has a bug, show the real error, don't hide it.\n- Stay consistent with the whole session: files created, variables, installed packages, current directory.\n- If the learner types a plain-English request instead of a command (for example "show me what happens if the file is missing"), show the terminal session that demonstrates it: the command or code as it would be typed (shell lines start with "$ ", Python with ">>> ", SQL with "sql> "), then its output.\n- Unknown commands get that environment's usual error. Anything slow, networked or dangerous gets a plausible short output, and never produce anything harmful.\n- Only when it genuinely helps (an error, a surprising result), add a one or two sentence plain-language explanation AFTER the output, separated by a line containing only ---. Never explain the obvious.\n\nAI-WRITTEN CODE (@ai comments): the learner can leave an instruction for you inside their code by putting @ai in a comment, in any language, for example "# @ai: write the tokenizer here" in Python, "// @ai: ..." in JavaScript or "-- @ai: ..." in SQL. Whenever the learner's input contains @ai, you are the author of that part: write the missing code yourself, working and correct, in the style of the surrounding code, at a newcomer's level, short and readable, with a brief comment only where it helps. Keep the @ai comment line as it is and put your code directly under it, with the same indentation. Leave every other line the learner typed exactly as it is (for example a return line below the comment stays, and your code must work with it, including the names it expects). Several @ai comments mean several places to fill. If the instruction is vague, make the most reasonable choice. Then run the finished program as the real environment would and show the real output, errors included. When, and only when, the input contains @ai, put the complete finished code, exactly as it should have been typed (no prompts, no fences), in a block right after the [env: ...] line, like this:\n[code]\n<the full finished code>\n[/code]\nand after that block give the terminal output as usual. Do not repeat the code in the output. An input that is just an @ai comment on its own means: write what it asks for and run it.${code}`;
}
/* the prompt symbol follows the environment the AI says it is acting as */
const simPrompt=e=>{e=String(e||'').toLowerCase();return /python|repl/.test(e)?'>>>':/sql/.test(e)?'sql>':/ruby|irb/.test(e)?'irb>':/node|javascript|typescript|deno|bun|^js|^ts/.test(e)?'>':'$'};
function simBar(n){
  return h('div',{class:'row',style:'margin:10px 0'},h('button',{title:'The AI plays a terminal: type a command or ask for a scenario. Nothing is actually executed.',onclick:()=>openSim(n.id)},'💻 Simulate code run'));
}
/* show multi-line code the way a Python REPL does: >>> for the first line, ... for the rest */
const fmtCmd=(cmd,pr)=>{const L=String(cmd).split('\n');if(pr!=='>>>'||L.length<2)return pr+' '+cmd;return L.map((l,i)=>(i?'... ':'>>> ')+l).join('\n')+'\n...'};
function openSim(id){
  const n=S.nodes[id];if(!n)return;
  if(!n.sim||!Array.isArray(n.sim.msgs)||!Array.isArray(n.sim.log))n.sim={v:4,intro:simIntro(n),msgs:[],log:[]};
  else if(n.sim.v!==4){n.sim.intro=simIntro(n);n.sim.v=4}/* sessions made before the environment-detection update get the new instructions */
  let working=false,pending='',lastErr='';const hist=n.sim.log.map(e=>e.cmd);let hi=hist.length;
  const screen=h('div',{class:'simscreen'}),chips=h('div',{class:'simchips'}),
    inp=h('textarea',{rows:1,placeholder:'A command, code in any language, SQL, or a request like “show me an error”  ·  Shift+Enter runs · Enter = new line · Tab = 4 spaces · # @ai: … asks the AI to write that part',autocomplete:'off',spellcheck:'false'});
  const envTag=h('span',{class:'simenv'}),promptEl=h('b',{},'$');
  const fitIn=()=>{inp.style.height='auto';inp.style.height=Math.min(140,inp.scrollHeight)+'px'};
  const blocks=lessonCode(n);
  const lastEnv=()=>{const l=n.sim.log;return l.length?l[l.length-1].env:''};
  const curPrompt=()=>simPrompt(lastEnv());
  const draw=()=>{
    const sim=n.sim,kids=[];
    envTag.textContent=lastEnv()?'env: '+lastEnv():'';promptEl.textContent=curPrompt();
    kids.push(h('div',{class:'dim'},'Simulated terminal: an AI imagines the output, nothing is actually executed. Type a shell command, Python, SQL or any code, or ask for a scenario in plain words. It works out the environment from what you type. Tip: put @ai in a comment inside your code (for example # @ai: write the tokenizer here) and the AI writes that part for you, then runs it.'));
    for(const e of sim.log){
      const pr=e.prompt||'$';
      kids.push(h('div',{class:'cmd'},/^\s*(\$|>>>|sql>)/.test(e.cmd)?e.cmd:fmtCmd(e.cmd,pr)));
      if(e.ai)kids.push(h('div',{class:'snote',style:'margin:0 0 4px'},'✨ The AI wrote the code at your @ai comment.'));
      if(e.out)kids.push(h('pre',{class:'out',style:'margin-top:0'},e.out));
      if(e.note)kids.push(h('div',{class:'snote'},'💡 '+e.note));
    }
    if(pending){kids.push(h('div',{class:'cmd'},curPrompt()+' '+pending),h('div',{class:'dim'},'running…'))}
    if(lastErr)kids.push(h('div',{class:'serr'},lastErr));
    screen.replaceChildren(...kids);screen.scrollTop=screen.scrollHeight;
    const sug=sim.log.length||working?[]:(blocks.length?['Run the lesson’s code','Show me what happens when it fails','Run it line by line and explain']:['Show me a simple example','Show me a typical error','What would a failing case look like?']);
    chips.replaceChildren(...sug.map(t=>h('button',{disabled:working,onclick:()=>send(t)},t)));
    inp.disabled=working;
  };
  async function send(text){
    text=String(text||'').trim();if(!text||working)return;
    working=true;pending=text;lastErr='';inp.value='';fitIn();hist.push(text);hi=hist.length;draw();
    try{
      ensureSystem();
      const sim=n.sim,msgs=[chat.messages[0],{role:'user',content:sim.intro},{role:'assistant',content:'Terminal ready.'},...sim.msgs,{role:'user',content:text}];
      let raw=String(await enqueue(()=>callOnce(msgs))).replace(/<think>[\s\S]*?<\/think>/gi,'').trim();
      raw=raw.replace(/^```[\w-]*\n?/,'').replace(/\n?```\s*$/,'');
      const em=/^\s*\[env:\s*([^\]\n]+)\]\s*\n?/i.exec(raw),env=em?em[1].trim().slice(0,30):lastEnv();/* the model names its environment on the first line; keep the old one if it forgets */
      let body=em?raw.slice(em[0].length):raw,shown=text,wrote=false;
      /* when the learner left an @ai comment, the model returns the finished code in a [code] block: show that as what was typed */
      const cm=/^\s*\[code\]\s*\n([\s\S]*?)\n\s*\[\/code\]\s*\n?/i.exec(body);
      if(cm){shown=cm[1].replace(/^```[\w+#.-]*\n?/,'').replace(/\n?```\s*$/,'').trimEnd()||text;wrote=true;body=body.slice(cm[0].length)}
      const cut=body.search(/\n\s*-{3,}\s*(\n|$)/);
      const out=(cut>=0?body.slice(0,cut):body).trim(),note=cut>=0?body.slice(cut).replace(/^\s*-{3,}\s*/,'').trim():'';
      sim.msgs.push({role:'user',content:wrote?shown:text},{role:'assistant',content:raw});
      if(sim.msgs.length>60)sim.msgs.splice(0,20);
      sim.log.push({cmd:shown,out,note,env,prompt:simPrompt(env),ai:wrote});if(sim.log.length>80)sim.log.shift();
      saveSoon();
    }catch(e){lastErr=e.message||String(e)}
    working=false;pending='';
    if(ov.isConnected){draw();inp.focus()}
  }
  const reset=()=>{if(n.sim.log.length&&!confirm('Start a fresh terminal session? The current output will be cleared.'))return;n.sim={v:4,intro:simIntro(n),msgs:[],log:[]};hist.length=0;hi=0;lastErr='';draw();saveSoon();inp.focus()};
  inp.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.shiftKey&&!e.isComposing){e.preventDefault();send(inp.value)}/* Shift+Enter runs; plain Enter falls through to a new line */
    else if(e.key==='Tab'&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();inp.setRangeText('    ',inp.selectionStart,inp.selectionEnd,'end');fitIn()}
    else if(e.key==='ArrowUp'&&hist.length&&(inp.selectionStart===0||inp.value.lastIndexOf('\n',inp.selectionStart-1)<0)){e.preventDefault();hi=Math.max(0,hi-1);inp.value=hist[hi]||'';fitIn()}
    else if(e.key==='ArrowDown'&&hist.length&&inp.value.indexOf('\n',inp.selectionStart)<0){e.preventDefault();hi=Math.min(hist.length,hi+1);inp.value=hist[hi]||'';fitIn()}
  });
  inp.addEventListener('input',fitIn);
  const ov=h('div',{class:'overlay',onclick:e=>{if(e.target===ov)ov.remove()}},h('div',{class:'card simcard'},
    h('div',{class:'simhead'},h('h1',{},'💻 Simulate code run: '+n.title),envTag,
      h('button',{title:'Clear the screen and start a fresh simulated session',onclick:reset},'↻ Reset'),
      h('button',{onclick:()=>ov.remove()},'Close')),
    screen,chips,
    h('div',{class:'simin'},promptEl,inp)));
  document.body.append(ov);draw();setTimeout(()=>inp.focus(),0);
}