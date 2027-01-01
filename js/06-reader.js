'use strict';
/* ---------- полотно: закрытый диалог как книга ---------- */
function readerCleanup(){ window.removeEventListener('scroll', readerOnScroll); }
function readerOnScroll(){
  const bar=$('#read-progress i');
  if(bar){ const h=document.body.scrollHeight-innerHeight; bar.style.width=(h>0?Math.min(100,scrollY/h*100):0)+'%'; }
  let cur=null;
  document.querySelectorAll('.chap-head').forEach(h=>{ if(h.getBoundingClientRect().top<150) cur=h.id; });
  document.querySelectorAll('.toc button[data-id]').forEach(b=>b.classList.toggle('on', cur==='ch-'+b.dataset.id));
}
function sortedChapters(t){
  const mm=canvasMsgs(t.id);
  return (t.chapters||[]).map(c=>({c,i:mm.findIndex(m=>m.id===c.msgId)})).filter(x=>x.i>=0).sort((a,b)=>a.i-b.i);
}
function renderStatusChips(){
  const el=$('#status-chips'); if(!el)return;
  const real = state.topics.filter(t=>!t.bot);
  const cnt = f => f==='all' ? real.length
    : f==='idea' ? real.filter(isIdeaTopic).length
    : f==='active' ? real.filter(t=>(t.status||'active')==='active' && !isIdeaTopic(t)).length
    : real.filter(t=>(t.status||'active')===f).length;
  el.innerHTML=[['all','Все'],['idea','Идеи'],['active','В работе'],['archived','Архив']].map(([f,l])=>
    `<button class="chip ${ui.statusFilter===f?'active':''}" data-action="status-filter" data-f="${esc(f)}">${l}<span class="n">${cnt(f)}</span></button>`).join('')
    + `<button class="chip work-chip ${(ui.view==='thread'&&ui.topicId===WORK_ID)?'active':''}" data-action="open-work" title="Чат с программой: стикеры и подсказки">${icon('spark',13)} Рабочее</button>`;
}
function closeTopic(id){
  const t=topicById(id); if(!t)return;
  if(t.bot){ toast('Рабочий чат нельзя закрыть — он нужен для стикеров.',{icon:'info'}); return; }
  t.status='archived'; t.closedAt=Date.now(); persist(); dbUpdateTopic(t);
  if(ui.view==='thread'&&ui.topicId===id){ ui.reader=true; renderThread(); } else renderGrid();
  play('success');
  toast(`«${t.title}» закрыт — теперь это читается как текст`,{icon:'book',dur:6000,action:{label:'Вернуть в работу',fn:()=>reopenTopic(id)}});
}
function reopenTopic(id){
  const t=topicById(id); if(!t)return;
  t.status='active'; t.closedAt=null; persist(); dbUpdateTopic(t);
  if(ui.view==='thread'&&ui.topicId===id){ ui.reader=false; renderThread(true); } else renderGrid();
  play('ui'); toast('Диалог снова в работе — можно писать',{icon:'unlock'});
}
function toggleReader(){ if(typeof cancelThreadEntry==='function') cancelThreadEntry(); ui.reader=!ui.reader; renderThread(!ui.reader); play('ui'); }
function readerSize(d){
  prefs.readerSize=Math.min(24,Math.max(15,(prefs.readerSize||18)+d)); LS.set(K.prefs,prefs);
  const r=$('#reader'); if(r)r.style.setProperty('--rs',prefs.readerSize+'px');
  const l=$('#rs-label'); if(l)l.textContent=prefs.readerSize; play('ui');
}
function readerParas(m){
  const body=m.body||'';
  return body.split(/\n{2,}/).map(p=>`<p>${renderRich(p,'')}</p>`).join('')||'<p>…</p>';
}
function renderReaderPage(t){
  if(window.__teaResetThreadBar) window.__teaResetThreadBar();
  readerCleanup();
  const mm=canvasMsgs(t.id), chs=sortedChapters(t), arch=t.status==='archived';
  /* Заметки на полях в текст не идут, но читателю полезно знать, что они есть. */
  const asideCount = topicMsgs(t.id).length - mm.length;
  const chars = mm.reduce((s,m)=>s+(m.body||'').length,0);
  let html='', open=false, num=0;
  const headAt=i=>chs.find(x=>x.i===i);
  if(!mm.length) html=`<div class="empty"><h3>Пока пустой лист</h3><p>Верни диалог в работу и напишите первую сцену.</p></div>`;
  mm.forEach((m,i)=>{
    const h=headAt(i);
    if(h){ if(open)html+='</section>'; num++;
      html+=`<div class="chap-head" id="ch-${h.c.id}"><div class="ch-acts">
        <button class="mini-btn" data-action="chap-edit" data-id="${esc(h.c.id)}" title="Переименовать">${icon('edit',14)}</button>
        <button class="mini-btn danger" data-action="chap-del" data-id="${esc(h.c.id)}" title="Убрать главу">${icon('x',14)}</button></div>
        <div class="kick">Глава ${num}</div><h2>${esc(h.c.title)}</h2><div class="flour">⁂</div></div><section class="chap-block">`;
      open=true; }
    if(!open){ html+='<section class="chap-block">'; open=true; }
    const fig = msgImages(m).length ? `<figure>${msgImagesHTML(m, t.title)}</figure>` : '';
    html+=`<div class="rp" data-id="${esc(m.id)}">${readerParas(m)}${fig}
      <button class="rp-chap" data-action="chap-add" data-id="${esc(m.id)}" title="Начать главу здесь">${icon('pilcrow',14)}</button>
      <button class="rp-chap rp-vibe${m.vibe!==undefined?' vibe-on':''}" data-action="msg-vibe" data-id="${esc(m.id)}" title="Атмосфера сцены">${icon('vibe',13)}</button></div>`;
  });
  if(open)html+='</section>';
  $('#main').innerHTML=`
    <div class="thread-top">
      <button class="icon-btn" data-action="back">${icon('back',20)}</button>
      <button class="thread-title" data-action="topic-hub" title="Меню темы">${esc(t.title)} ${arch?'· архив':''}</button>
      <button class="icon-btn" data-action="reader-size" data-d="-1" title="Меньше шрифт">A−</button>
      <span id="rs-label" style="font-size:12px;font-weight:800;color:var(--ink3)">${prefs.readerSize||18}</span>
      <button class="icon-btn" data-action="reader-size" data-d="1" title="Больше шрифт">A+</button>
      <button class="icon-btn" data-action="toc-toggle" title="Оглавление">${icon('toc',18)}</button>
      <button class="btn btn-soft btn-sm" data-action="chap-ai">${icon('spark',14)} ИИ: главы</button>
      <button class="btn btn-soft btn-sm" data-action="toggle-reader">${icon('chat',14)} В переписку</button>
      ${arch?`<button class="btn btn-primary btn-sm" data-action="reopen-topic" data-id="${esc(t.id)}">${icon('unlock',14)} Переоткрыть</button>`
            :`<button class="btn btn-primary btn-sm" data-action="close-topic" data-id="${esc(t.id)}">${icon('lock',14)} Закрыть → архив</button>`}
    </div>
    <div id="read-progress"><i></i></div>
    <div class="reader-wrap">
      <aside class="toc" id="toc"><h4>Оглавление</h4>
        <button data-action="toc-jump" data-id="">Начало</button>
        ${chs.map((x,i)=>`<button data-action="toc-jump" data-id="${esc(x.c.id)}">${i+1}. ${esc(x.c.title)}</button>`).join('')||''}
        <div class="toc-hint">${chs.length?'':'Глав пока нет. Наведи на абзац — справа появится ⁋ «начать главу». Или попроси Суфлёра предложить разбивку.'}</div>
      </aside>
      <article class="reader" id="reader" style="--rs:${prefs.readerSize||18}px">
        <div class="reader-title">${esc(t.title)}</div>
        <div class="reader-sub">${arch?'закрытый диалог · полотно':'черновик · полотно'} · ${fmt(chars)} ${plural(chars,'знак','знака','знаков')}${asideCount?` · <button class="reader-aside-note" data-action="show-asides" title="Показать в переписке">${icon('note',12)} мимо полотна: ${asideCount}</button>`:''}</div>
        ${html}
      </article>
    </div>`;
  window.addEventListener('scroll', readerOnScroll); readerOnScroll();
  window.scrollTo(0,0);
}
function chapterModal(msgId, existing){
  const t=topicById(ui.topicId); if(!t)return;
  const n=(t.chapters||[]).length+1;
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog"><div class="dlg-head"><h3>${existing?'Переименовать главу':'Новая глава'}</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body"><div class="field"><label>Название главы</label><input class="input" id="ch-title" maxlength="90" value="${existing?esc(existing.title):'Глава '+n}" placeholder="Например: «Первый снег на крыше»"></div>
    <div class="d-note">Глава начнётся с этого абзаца. Текст не режется — только размечается.</div></div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="ch-save">${icon('check',15)} Сохранить</button></div></div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{if(e.target.hasAttribute('data-scrim'))closeModal();});
  $('#ch-save').addEventListener('click',()=>{
    const title=$('#ch-title').value.trim()||('Глава '+n);
    t.chapters=t.chapters||[];
    if(existing) existing.title=title;
    else{ t.chapters=t.chapters.filter(c=>c.msgId!==msgId); t.chapters.push({id:uuid(),msgId,title}); }
    persist(); dbUpdateTopic(t); closeModal(); renderThread(); play('success');
  });
  setTimeout(()=>{const i=$('#ch-title');i.focus();i.select();},60);
}
function deleteChapter(id){
  const t=topicById(ui.topicId); if(!t)return;
  const ch=(t.chapters||[]).find(c=>c.id===id); if(!ch)return;
  t.chapters=t.chapters.filter(c=>c.id!==id); persist(); dbUpdateTopic(t); renderThread();
  toast('Глава убрана — текст на месте',{icon:'pilcrow',action:{label:'Вернуть',fn:()=>{t.chapters.push(ch);persist();dbUpdateTopic(t);renderThread();}}});
}
async function chapAI(){
  const t=topicById(ui.topicId); if(!t)return;
  const mm=canvasMsgs(t.id); if(mm.length<4){toast('Слишком мало текста для разбивки',{icon:'spark'});return;}
  if(!prConfigured()){toast('Суфлёр не настроен — открой ✨ и укажи Ollama или API',{icon:'sliders',dur:6000});togglePrompter();AI.showCfg=true;renderPrompter();return;}
  if(AI.busy){toast('Суфлёр сейчас отвечает — подожди',{icon:'spark'});return;}
  const btn=document.querySelector('[data-action="chap-ai"]'); if(btn){btn.disabled=true;btn.innerHTML=icon('refresh',14)+' Думаю…';}
  const numbered=mm.map((m,i)=>`#${i}: ${(m.body||'').replace(/\s+/g,' ').slice(0,400)}`).join('\n');
  const msgs=[{role:'system',content:'Ты литературный редактор. Разбей текст на 3–7 глав по смысловым поворотам. Верни ТОЛЬКО JSON-массив вида [{"start":0,"title":"..."}] без пояснений. start — номер абзаца (#N), с которого начинается глава. Названия на русском, образные, без спойлеров и штампов.'},
    {role:'user',content:`Текст «${t.title}»:\n${numbered.slice(0,14000)}`}];
  let acc=''; AI.busy=true; AI.abort=new AbortController();
  try{
    if(AI.cfg.provider==='ollama') await prOllama(msgs,c=>acc+=c); else await prAPI(msgs,c=>acc+=c);
    const raw=acc.replace(/```json|```/g,''); const a=raw.indexOf('['), b=raw.lastIndexOf(']');
    if(a<0||b<a) throw new Error('модель не вернула JSON');
    const prop=JSON.parse(raw.slice(a,b+1)).filter(p=>Number.isInteger(p.start)&&p.start>=0&&p.start<mm.length&&p.title).sort((x,y)=>x.start-y.start);
    if(!prop.length) throw new Error('пустое предложение');
    chapPreview(t,mm,prop);
  }catch(e){ toast(e.name==='AbortError'?'Остановлено':'Суфлёр не справился: '+String(e.message||e),{icon:'x',dur:6000}); }
  finally{ AI.busy=false; AI.abort=null; if(btn){btn.disabled=false;btn.innerHTML=icon('spark',14)+' ИИ: главы';} }
}
function chapPreview(t,mm,prop){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide"><div class="dlg-head"><h3>Суфлёр предлагает главы</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll"><div class="d-note">Отметь нужные, поправь названия. Применение заменит текущие главы (старые можно вернуть тостом).</div>
    ${prop.map((p,i)=>`<div class="map-row"><input type="checkbox" checked data-cp="${esc(i)}" style="width:18px;height:18px;accent-color:var(--violet)">
      <input class="input" style="flex:1;min-width:140px" data-cpt="${esc(i)}" value="${esc(String(p.title).slice(0,90))}">
      <small style="color:var(--ink3);font-weight:700;width:100%">с абзаца #${p.start}: ${esc((mm[p.start].body||'').replace(/\s+/g,' ').slice(0,70))}…</small></div>`).join('')}</div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="cp-apply">${icon('check',15)} Применить</button></div></div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{if(e.target.hasAttribute('data-scrim'))closeModal();});
  $('#cp-apply').addEventListener('click',()=>{
    const prev=JSON.parse(JSON.stringify(t.chapters||[]));
    const next=[];
    prop.forEach((p,i)=>{ const cb=root.querySelector(`[data-cp="${esc(i)}"]`); if(cb&&cb.checked){ const ti=root.querySelector(`[data-cpt="${esc(i)}"]`); next.push({id:uuid(),msgId:mm[p.start].id,title:(ti?ti.value.trim():'')||p.title}); } });
    if(next.length&&next[0].msgId!==mm[0].id) next.unshift({id:uuid(),msgId:mm[0].id,title:'Пролог'});
    t.chapters=next; persist(); dbUpdateTopic(t); closeModal(); renderThread(); play('success');
    toast(`Глав применено: ${next.length}`,{icon:'book',action:{label:'Вернуть старые',fn:()=>{t.chapters=prev;persist();dbUpdateTopic(t);renderThread();}}});
  });
}
