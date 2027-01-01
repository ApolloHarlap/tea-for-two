'use strict';
/* ---------- Суфлёр: ИИ-чат по фф ---------- */
const AI={cfg:LS.get('tea4two.ai',{provider:location.protocol==='https:'?'api':'ollama',ollamaUrl:'http://127.0.0.1:11434',ollamaModel:'qwen2.5:3b',apiUrl:'https://api.openai.com/v1',apiKey:'',apiModel:'gpt-4o-mini',ctx:true,ctxN:12}),
  hist:LS.get('tea4two.ai.hist',{}),busy:false,abort:null,showCfg:false,draft:''};
const aiSave=()=>{Object.keys(AI.hist).forEach(k=>{if(Array.isArray(AI.hist[k])&&AI.hist[k].length>80)AI.hist[k]=AI.hist[k].slice(-60);});LS.set('tea4two.ai',AI.cfg);LS.set('tea4two.ai.hist',AI.hist);};
const aiKey=()=>ui.topicId||'global';
const aiFmt=t=>esc(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
function prEl(){let el=$('#prompter');if(!el){document.body.insertAdjacentHTML('beforeend',`<div class="pr-scrim" id="pr-scrim"></div><aside class="prompter" id="prompter" role="dialog" aria-label="Суфлёр"></aside>`);
  $('#pr-scrim').addEventListener('click',closePrompter);el=$('#prompter');
  el.addEventListener('click',prClick);el.addEventListener('input',prInput);el.addEventListener('change',prChange);el.addEventListener('keydown',prKey);}return el;}
function togglePrompter(){const el=prEl();const on=!el.classList.contains('show');el.classList.toggle('show',on);$('#pr-scrim').classList.toggle('show',on);if(on){renderPrompter();setTimeout(()=>{const t=$('#pr-ta');if(t)t.focus();},320);}}
function closePrompter(){$('#prompter').classList.remove('show');$('#pr-scrim').classList.remove('show');}
function prConfigured(){return AI.cfg.provider==='ollama'?!!AI.cfg.ollamaModel:(!!AI.cfg.apiKey&&!!AI.cfg.apiModel);}
function ctxText(){
  if(!AI.cfg.ctx||ui.view!=='thread'||!ui.topicId)return'';
  const t=topicById(ui.topicId);const mm=topicMsgs(ui.topicId).slice(-AI.cfg.ctxN);
  let s=`Тема: «${t.title}». ${t.desc||''}\nПереписка (последние ${mm.length}):\n`;
  mm.forEach(m=>{s+=`[${timeHM(m.ts)}]${isAside(m)?' (мимо полотна)':''} ${P(m.author).name}: ${m.body||'(изображение)'}\n`;});
  return s.length>12000?s.slice(-12000):s;
}
const PRESETS=[
  ['Продолжить сцену','Продолжи сцену следующим ходом диалога: 2–4 абзаца, в голосе того, чья очередь, без пересказа уже сказанного.'],
  ['Ответ персонажа','Напиши ответ персонажа на последнее сообщение: три варианта разной интонации — сдержанно, тепло, с подколом. Каждый готов к вставке в сообщение.'],
  ['5 поворотов','Дай пять поворотов для этой сцены, от тихого до дерзкого, по одной строке каждый.'],
  ['Проверить характер','Проверь по контексту, где кто-то говорит не в своём голосе. Формат: цитата → почему не так → правка.'],
  ['Вычитать стиль','Вычитай последнее длинное сообщение: ритм, повторы, канцелярит. Дай отредактированную версию и три коротких замечания.']];
function renderPrompter(){
  const el=prEl();const c=AI.cfg;const hist=(AI.hist[aiKey()]||[]).slice(-60);
  const ctx=ctxText();const prov=c.provider==='ollama'?'Ollama · локально':'API · облако';
  el.innerHTML=`<div class="pr-head"><h3>${icon('spark',18)} Суфлёр</h3><span class="pr-prov">${prov}</span>
    <button class="icon-btn" data-pr="cfg" title="Настройки помощника">${icon('sliders',17)}</button>
    <button class="icon-btn" data-pr="clear" title="Очистить этот диалог">${icon('trash',17)}</button>
    <button class="icon-btn" data-pr="close">${icon('x',18)}</button></div>
  <div class="pr-body thin-scroll" id="pr-body">
    ${AI.showCfg?`<div class="pr-cfg">
      <div class="field"><label>Провайдер</label><select class="select" id="pr-provider"><option value="ollama" ${c.provider==='ollama'?'selected':''}>Ollama — локально, приватно</option><option value="api" ${c.provider==='api'?'selected':''}>OpenAI-совместимый API</option></select></div>
      ${c.provider==='ollama'?`
      <div class="field"><label>Адрес Ollama</label><input class="input" id="pr-ollama-url" value="${esc(c.ollamaUrl)}"></div>
      <div class="field"><label>Модель</label><input class="input" id="pr-ollama-model" list="pr-models" value="${esc(c.ollamaModel)}" placeholder="qwen2.5:3b"></div>
      <div class="d-note">Тексты не покидают компьютер. Запусти `+'`ollama serve`'+`, скачай модель: `+'`ollama pull qwen2.5:3b`'+`. Страницу открывай через Live Server (http://127.0.0.1), не file://.</div>`:`
      <div class="field"><label>Base URL</label><input class="input" id="pr-api-url" value="${esc(c.apiUrl)}"></div>
      <div class="field"><label>Ключ (только в этом браузере)</label><input class="input" id="pr-api-key" type="password" value="${esc(c.apiKey)}"></div>
      <div class="field"><label>Модель</label><input class="input" id="pr-api-model" list="pr-models" value="${esc(c.apiModel)}"></div>
      <div class="d-note warn">Включённый контекст переписки уходит провайдеру. Ключ не попадает в код и репозиторий — он живёт только в localStorage этого браузера.</div>`}
      <datalist id="pr-models"></datalist>
      <div style="display:flex;gap:8px"><button class="btn btn-soft btn-sm" data-pr="test">${icon('refresh',14)} Проверить и загрузить модели</button><button class="btn btn-primary btn-sm" data-pr="save-cfg">${icon('check',14)} Сохранить</button></div>
    </div>`:''}
    <div class="pr-ctx"><label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="pr-ctx" ${c.ctx?'checked':''}> контекст темы</label>
      <select class="select" id="pr-ctxn">${[6,12,24,48].map(n=>`<option value="${n}" ${c.ctxN===n?'selected':''}>${n} сообщ.</option>`).join('')}</select>
      <span class="out">${ctx?`уйдёт: ${fmt(ctx.length)} зн.`:'уйдёт только вопрос'}</span></div>
    <div class="pr-presets">${PRESETS.map((p,i)=>`<button data-pr="preset" data-i="${esc(i)}">${p[0]}</button>`).join('')}</div>
    <div class="pr-log" id="pr-log">
      ${hist.length?hist.map((m,i)=>m.role==='err'?`<div class="pr-msg err">${aiFmt(m.text)}</div>`:`<div class="pr-msg ${m.role}">${aiFmt(m.text)}${m.role==='a'?`<div class="pr-acts"><button data-pr="copy" data-i="${esc(i)}">${icon('copy',12)} копировать</button><button data-pr="draft" data-i="${esc(i)}">${icon('edit',12)} в черновик</button></div>`:''}</div>`).join(''):`<div class="pr-empty">Спроси что-нибудь по фф: реплику персонажа, поворот сцены, вычитку.<br>Контекст темы прикладывается только когда включён выше — и видно, сколько знаков уйдёт.</div>`}
      ${AI.busy?`<div class="pr-msg a"><span id="pr-live"></span></div>`:''}
    </div>
  </div>
  <div class="pr-foot"><textarea id="pr-ta" class="thin-scroll" placeholder="Спроси по фф… Ctrl+Enter — отправить">${esc(AI.draft)}</textarea>
    <div class="row"><span class="hint">${prConfigured()?'готов':'настрой провайдера (⚙ сверху)'}</span>
    <button class="pr-send ${AI.busy?'stop':''}" data-pr="${esc(AI.busy?'stop':'send')}" title="${AI.busy?'Остановить':'Отправить'}">${icon(AI.busy?'stop':'send',18)}</button></div></div>`;
  const b=$('#pr-body');b.scrollTop=b.scrollHeight;
  const ta=$('#pr-ta');ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,innerHeight*.3)+'px';
}
function prClick(e){const b=e.target.closest('[data-pr]');if(!b)return;const a=b.dataset.pr;
  if(a==='close')closePrompter();
  else if(a==='cfg'){AI.showCfg=!AI.showCfg;renderPrompter();}
  else if(a==='save-cfg'){prReadCfg();aiSave();AI.showCfg=false;renderPrompter();toast('Настройки Суфлёра сохранены',{icon:'check'});play('ui');}
  else if(a==='test'){prReadCfg();aiSave();prTest();}
  else if(a==='preset'){AI.draft=PRESETS[+b.dataset.i][1];renderPrompter();$('#pr-ta').focus();play('ui');}
  else if(a==='copy'){const m=(AI.hist[aiKey()]||[])[+b.dataset.i];if(m)copyText(m.text);}
  else if(a==='draft'){const m=(AI.hist[aiKey()]||[])[+b.dataset.i];if(m)prToDraft(m.text);}
  else if(a==='clear'){confirmModal({title:'Очистить диалог с Суфлёром?',text:'История этого чата будет стёрта. Переписка архива не тронется.',okLabel:'Очистить',danger:true,onOk:()=>{AI.hist[aiKey()]=[];aiSave();renderPrompter();}});}
  else if(a==='send')prSend();
  else if(a==='stop'){if(AI.abort)AI.abort.abort();}}
function prInput(e){if(e.target.id==='pr-ta'){AI.draft=e.target.value;const t=e.target;t.style.height='auto';t.style.height=Math.min(t.scrollHeight,innerHeight*.3)+'px';}}
function prChange(e){const id=e.target.id;
  if(id==='pr-provider'){prReadCfg();AI.cfg.provider=e.target.value;aiSave();renderPrompter();}
  else if(id==='pr-ctx'){AI.cfg.ctx=e.target.checked;aiSave();renderPrompter();}
  else if(id==='pr-ctxn'){AI.cfg.ctxN=+e.target.value;aiSave();renderPrompter();}}
function prKey(e){if(e.target.id==='pr-ta'&&(e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();prSend();}}
function prReadCfg(){const g=id=>{const el=$(id);return el?el.value.trim():null;};
  const p=g('#pr-provider');if(p)AI.cfg.provider=p;
  const a=g('#pr-ollama-url');if(a!==null)AI.cfg.ollamaUrl=a;
  const m=g('#pr-ollama-model');if(m!==null)AI.cfg.ollamaModel=m;
  const u=g('#pr-api-url');if(u!==null)AI.cfg.apiUrl=u;
  const k=g('#pr-api-key');if(k!==null)AI.cfg.apiKey=k;
  const am=g('#pr-api-model');if(am!==null)AI.cfg.apiModel=am;}
async function prTest(){
  try{
    let names=[];
    if(AI.cfg.provider==='ollama'){const r=await fetch(AI.cfg.ollamaUrl.replace(/\/+$/,'')+'/api/tags');if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();names=(j.models||[]).map(m=>m.name);}
    else{const r=await fetch(AI.cfg.apiUrl.replace(/\/+$/,'')+'/models',{headers:{Authorization:'Bearer '+AI.cfg.apiKey}});if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();names=(j.data||[]).map(m=>m.id);}
    const dl=$('#pr-models');if(dl)dl.innerHTML=names.map(n=>`<option value="${esc(n)}">`).join('');
    toast(`Связь есть · моделей: ${names.length}`,{icon:'check'});play('success');
  }catch(e){toast(prErr(e),{icon:'x',dur:7000});play('error');}}
function prErr(e){const m=String(e&&e.message||e);
  if(/Failed to fetch|NetworkError|Load failed/i.test(m))return AI.cfg.provider==='ollama'?'Ollama не отвечает. Запусти ollama serve и открой страницу через Live Server (http://127.0.0.1), не file://.':'Провайдер не ответил — проверь Base URL, ключ и сеть.';
  if(/401|403/.test(m))return 'Ключ не принят (401/403).';
  if(/404/.test(m))return 'Не найдено (404) — проверь адрес и имя модели.';
  return 'Ошибка: '+m;}
function prMessages(q){
  const sys='Ты — «Суфлёр», соавтор в приватном мессенджере-архиве для двоих. Помогаешь с фанфиком: реплики персонажей, продолжение сцены, лор, характеры, стиль. Отвечай по-русски, конкретно, без воды и морализаторства. Если просят реплику — давай готовый текст для вставки в сообщение, в голосе персонажа. Опирайся на приложенный контекст и не противоречь уже сказанному. Домыслы о реальных людях помечай как варианты, а не факты.';
  const out=[{role:'system',content:sys}];
  const ctx=ctxText();if(ctx)out.push({role:'user',content:'Контекст переписки:\n'+ctx});
  (AI.hist[aiKey()]||[]).filter(m=>m.role==='u'||m.role==='a').slice(-10).forEach(m=>out.push({role:m.role==='u'?'user':'assistant',content:m.text}));
  out.push({role:'user',content:q});return out;}
async function prSend(){
  const ta=$('#pr-ta');const q=(ta?ta.value:'').trim();if(!q||AI.busy)return;
  if(!prConfigured()){AI.showCfg=true;renderPrompter();toast('Сначала настрой провайдера',{icon:'sliders'});return;}
  const key=aiKey();(AI.hist[key]=AI.hist[key]||[]).push({role:'u',text:q,ts:Date.now()});
  AI.draft='';AI.busy=true;aiSave();renderPrompter();play('send');
  const msgs=prMessages(q);let acc='';AI.abort=new AbortController();
  const onChunk=t=>{acc+=t;const live=$('#pr-live');if(live){live.textContent=acc;const b=$('#pr-body');b.scrollTop=b.scrollHeight;}};
  try{
    if(AI.cfg.provider==='ollama')await prOllama(msgs,onChunk);else await prAPI(msgs,onChunk);
    AI.hist[key].push({role:'a',text:acc.trim()||'(пустой ответ)',ts:Date.now()});play('receive');
  }catch(e){
    if(e.name==='AbortError'){if(acc.trim())AI.hist[key].push({role:'a',text:acc.trim()+'\n\n[остановлено]',ts:Date.now()});}
    else AI.hist[key].push({role:'err',text:prErr(e),ts:Date.now()});
  }finally{AI.busy=false;AI.abort=null;aiSave();renderPrompter();}}
async function prOllama(msgs,on){
  const r=await fetch(AI.cfg.ollamaUrl.replace(/\/+$/,'')+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:AI.cfg.ollamaModel,messages:msgs,stream:true}),signal:AI.abort.signal});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='';
  for(;;){const{done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});
    let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);if(!line)continue;
      let j;try{j=JSON.parse(line);}catch(e){continue;}
      if(j.message&&j.message.content)on(j.message.content);if(j.done)return;}}}
async function prAPI(msgs,on){
  const r=await fetch(AI.cfg.apiUrl.replace(/\/+$/,'')+'/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+AI.cfg.apiKey},body:JSON.stringify({model:AI.cfg.apiModel,messages:msgs,stream:true}),signal:AI.abort.signal});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const rd=r.body.getReader(),dec=new TextDecoder();let buf='';
  for(;;){const{done,value}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});
    let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i).trim();buf=buf.slice(i+1);
      if(!line.startsWith('data:'))continue;const d=line.slice(5).trim();if(d==='[DONE]')return;
      let j;try{j=JSON.parse(d);}catch(e){continue;}
      const t=j.choices&&j.choices[0]&&j.choices[0].delta&&j.choices[0].delta.content;if(t)on(t);}}}
function prToDraft(text){
  if(ui.view!=='thread'){toast('Открой тему — вставлю в черновик сообщения',{icon:'edit'});return;}
  const ta=$('#composer-ta');if(!ta)return;
  ta.value=(ta.value?ta.value+'\n\n':'')+text;composerInput();ta.focus();
  toast('В черновике — отредактируй и отправь',{icon:'edit'});play('pop');}
