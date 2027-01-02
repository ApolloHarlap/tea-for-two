'use strict';
/* ---------- глобальные события ---------- */
/* ---------- удержание аватара = все действия с сообщением ----------
   В ряду под сообщением остались только сердечко, ответ и атмосфера: восемь
   значков на телефоне не прочитать. Остальное — по удержанию аватара (или
   правому клику на нём). */
const AVA_HOLD_MS = 450;
let avaTimer = null, avaStart = null, avaHoldAt = 0, avaOpenedFor = null;
function openAvaMenu(el, fromContext){
  const id = el && el.dataset.id;
  if(!id || !msgById(id)) return false;
  /* На Android долгое нажатие приходит дважды: нашим таймером и событием
     contextmenu. Второй вызов — эхо первого, его пропускаем. */
  if(fromContext && avaOpenedFor === id && Date.now() - avaHoldAt < 900) return false;
  avaOpenedFor = id;
  openMsgMenu(el, id);
  play('ui');
  return true;
}
document.addEventListener('pointerdown', e=>{
  const ava = e.target.closest('.ava[data-id]');
  if(!ava || e.button === 2) return;
  avaStart = { x:e.clientX, y:e.clientY };
  clearTimeout(avaTimer);
  avaTimer = setTimeout(()=>{ if(openAvaMenu(ava)) avaHoldAt = Date.now(); }, AVA_HOLD_MS);
});
document.addEventListener('pointermove', e=>{
  if(!avaStart) return;
  if(Math.abs(e.clientX-avaStart.x) > 10 || Math.abs(e.clientY-avaStart.y) > 10){
    clearTimeout(avaTimer); avaStart = null;
  }
}, {passive:true});
document.addEventListener('pointerup', ()=>{ clearTimeout(avaTimer); avaStart = null; });
document.addEventListener('pointercancel', ()=>{ clearTimeout(avaTimer); avaStart = null; });
document.addEventListener('contextmenu', e=>{
  const ava = e.target.closest('.ava[data-id]');
  if(!ava) return;
  e.preventDefault();
  openAvaMenu(ava, true);
});
/* Тап сразу после меню не должен заодно включать фильтр по автору. */
document.addEventListener('click', e=>{
  if(!avaHoldAt || Date.now() - avaHoldAt > 900) return;
  avaHoldAt = 0;
  if(e.target.closest('.ava[data-id]')){ e.preventDefault(); e.stopPropagation(); }
}, true);

document.addEventListener('click', e=>{
  const el = e.target.closest('[data-action]');
  if(!el) return;
  const a = el.dataset.action, id = el.dataset.id;
  if(a!=='topic-hub') closeTopicSheet();
  switch(a){
    case 'topic-hub': openTopicHub(); break;
    case 'hub-close': closeTopicSheet(); break;
    case 'thread-search': { closeTopicSheet(); const top=document.querySelector('.thread-top'); if(top) top.classList.add('searching'); setTimeout(()=>{ const inp=$('#msg-search'); if(inp){ inp.focus(); inp.select(); } },60); } break;
    case 'thread-search-close': { const top=document.querySelector('.thread-top'); if(top) top.classList.remove('searching'); ui.mq=''; const inp=$('#msg-search'); if(inp) inp.value=''; renderList(); } break;
    case 'stage-set': { const t=topicById(ui.topicId); if(!t) break; const st=el.dataset.stage; if(st!=='idea'&&st!=='fic') break; if(t.stage===st){ closeTopicSheet(); break; } t.stage=st; persist(); dbUpdateTopic(t); closeTopicSheet(); renderThread(); toast(st==='fic'?'Этап: пишем текст':'Этап: обсуждаем идею',{icon:'book'}); play('ui'); } break;
    case 'hub-export': { const t=topicById(ui.topicId); if(t) openExportSheet(t); } break;
    case 'freeze-media': { const t=topicById(id||ui.topicId); if(t) openFreezeModal(t.id); break; }
    case 'unfreeze-media': { const t=topicById(id||ui.topicId); if(t) openUnfreezeModal(t.id); break; }
    case 'frozen-info': frozenInfoToast(); break;
    case 'arc-download': { const el=e.target.closest('[data-mid]'); if(el) downloadFromArc(el.dataset.mid, Number(el.dataset.i)||0); break; }
    case 'expand-composer': openComposeFull(); break;
    case 'home': if(ui.view!=='gallery') goGallery(); break;
    case 'open-topic': openTopic(id); break;
    case 'new-topic': topicModal(null); play('ui'); break;
    case 'card-menu': e.stopPropagation(); { const t = topicById(id); if(t) topicMenuItems(t, el); } break;
    case 'edit-topic': topicModal(topicById(id || ui.topicId)); break;
    case 'delete-topic': deleteTopic(id || ui.topicId); break;
    case 'export-txt': exportTopicTxt(ui.topicId); break;
    case 'export-json-topic': exportTopicJson(ui.topicId); break;
    case 'back': goGallery(); break;
    case 'reset-search': ui.q=''; { const i=$('#topic-search'); if(i) i.value=''; } renderGrid(); break;
    case 'empty-reseed': { const s = seedState();
      const tIds = new Set(state.topics.map(t=>t.id));
      s.topics.forEach(t=>{ if(!tIds.has(t.id)) state.topics.push(t); });
      const mIds = new Set(state.messages.map(m=>m.id));
      s.messages.forEach(m=>{ if(!mIds.has(m.id)) state.messages.push(m); });
      persist(); dbUpsertTopics(state.topics); dbInsertMsgs(state.messages);
      renderGallery(); toast('Демо-архив вернулся',{icon:'spark'}); play('success'); } break;
    case 'toggle-select': ui.selectMode = !ui.selectMode; ui.selected.clear();
      { const b = document.querySelector('[data-action="toggle-select"].icon-btn'); if(b) b.classList.toggle('on', ui.selectMode); }
      renderList(); renderComposer(); play('ui'); break;
    case 'msg-check': { if(ui.selected.has(id)) ui.selected.delete(id); else ui.selected.add(id);
      renderList(); renderComposer(); play('ui'); } break;
    case 'sel-copy': { const ids=[...ui.selected]; const txt = topicMsgs(ui.topicId).filter(m=>ids.includes(m.id)).map(msgToText).join('\n\n');
      if(txt) copyText(txt, `Скопировано сообщений: ${ids.length}`); } break;
    case 'sel-export': exportTopicTxt(ui.topicId, [...ui.selected]); break;
    case 'sel-delete': deleteMessages([...ui.selected]); break;
    case 'filter-author': ui.author = el.dataset.author;
      prefs.authorByTopic[ui.topicId] = ui.author; LS.set(K.prefs, prefs);
      renderList(); play('ui'); break;
    case 'msg-reply': setReply(id); break;
    case 'msg-aside': toggleAside(id); break;
    case 'toggle-aside-mode': setAsideMode(!ui.aside); break;
    case 'show-asides': { ui.reader=false; renderThread(); toast('Заметки на полях видны в переписке', {icon:'note'}); break; }
    case 'reply-cancel': cancelReply(); break;
    case 'jump-msg': e.stopPropagation(); jumpToMsg(id); break;
    case 'msg-edit': { const m=msgById(id); if(m&&isPhone()) openEditFull(m); else startEdit(id); } break;
    case 'edit-save': saveEdit(id); break;
    case 'edit-cancel': ui.editingId=null; ui.editDraft=''; renderList(); break;
    case 'msg-copy': { const m = msgById(id); if(m) copyText(m.body||''); } break;
    case 'msg-delete': deleteMessages([id]); break;
    case 'msg-react': toggleReact(id); break;
    case 'msg-expand': { if(ui.expanded.has(id)) ui.expanded.delete(id); else ui.expanded.add(id); renderList(); play('ui'); } break;
    case 'lightbox': e.stopPropagation(); openLightbox(el.dataset.src, el.dataset.cap, el.dataset.mid); break;
    case 'send': sendMessage(); break;
    case 'attach-menu': openMenu(el, [
      {icon:'upload', label:'Загрузить фото (можно несколько)', fn:()=>pickFiles('image/*', attachFiles)},
      {icon:'link', label:'Вставить ссылку', fn:()=>{
        const root = $('#modal-root');
        root.innerHTML = `<div class="scrim" data-scrim><div class="dialog"><div class="dlg-head"><h3>Картинка по ссылке</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
          <div class="dlg-body"><input class="input" id="att-url" placeholder="https://… .jpg / .png"><div class="d-note">Прямая ссылка на файл изображения.</div></div>
          <div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="att-ok">${icon('check',15)} Прикрепить</button></div></div></div>`;
        root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', closeModal));
        root.querySelector('[data-scrim]').addEventListener('click', ev=>{ if(ev.target.hasAttribute('data-scrim')) closeModal(); });
        $('#att-ok').addEventListener('click', ()=>{ const v = $('#att-url').value.trim();
          if(!/^https?:\/\//.test(v)){ $('#att-url').classList.add('err'); play('error'); return; }
          ui.attach = v; ui.attachs = []; closeModal(); renderAttach(); play('pop'); });
        setTimeout(()=>$('#att-url').focus(),60);
      }}
    ]); break;
    case 'attach-remove': {
      const i = Number(el.dataset.i);
      if(Number.isInteger(i) && ui.attachs && ui.attachs[i] !== undefined){
        ui.attachs.splice(i,1); ui.attach = ui.attachs[0] || null;
      } else { ui.attach = null; ui.attachs = []; }
      renderAttach(); composerInput(); break;
    }
    case 'attach-more': pickFiles('image/*', attachFiles); break;
    case 'open-import': importModal(); break;
    case 'paste-split': { const txt = ui.pasteText; ui.pasteText = null; renderPasteHint();
      const ta = $('#composer-ta'); if(ta){ ta.value=''; composerInput(); }
      importModal(txt||''); } break;
    case 'paste-dismiss': ui.pasteText = null; renderPasteHint(); break;
    case 'composer-focus': { const ta = $('#composer-ta'); if(ta){ ta.focus(); ta.scrollIntoView({block:'center', behavior:'smooth'}); } } break;
    case 'identity': identityModal(false); break;
    case 'theme': cycleTheme(); break;
    case 'sound': toggleSound(); break;
    case 'prompter': togglePrompter(); break;
    case 'close-topic': closeTopic(id||ui.topicId); break;
    case 'reopen-topic': reopenTopic(id||ui.topicId); break;
    case 'toggle-reader': toggleReader(); break;
    case 'reader-size': readerSize(+el.dataset.d); break;
    case 'toc-toggle': { const t=$('#toc'); if(t)t.classList.toggle('open'); } break;
    case 'toc-jump': { if(!id){ window.scrollTo({top:0,behavior:'smooth'}); break; } const h=document.getElementById('ch-'+id); if(h)h.scrollIntoView({block:'start',behavior:'smooth'}); } break;
    case 'chap-add': chapterModal(id,null); break;
    case 'chap-edit': { const t=topicById(ui.topicId); const ch=(t.chapters||[]).find(c=>c.id===id); if(ch)chapterModal(ch.msgId,ch); } break;
    case 'chap-del': deleteChapter(id); break;
    case 'chap-ai': chapAI(); break;
    case 'status-filter': ui.statusFilter=el.dataset.f; prefs.statusFilter=ui.statusFilter; LS.set(K.prefs,prefs); renderGrid(); renderStatusChips(); play('ui'); break;
    case 'open-work': ensureWorkTopic(); openTopic(WORK_ID); play('ui'); break;
    case 'work-help': if(typeof workSayHelp==='function') workSayHelp(); break;
    case 'work-list': if(typeof workSayList==='function') workSayList(); break;
    case 'stage-toggle': {
      const t=topicById(ui.topicId); if(!t) break;
      if(t.bot){ toast('Для рабочего чата этап не меняется.',{icon:'info'}); break; }
      t.stage = t.stage==='fic' ? 'idea' : 'fic';
      persist(); dbUpdateTopic(t); renderThread();
      toast(t.stage==='fic'?'Этап: пишем текст':'Этап: обсуждаем идею',{icon:'book'});
      play('ui');
    } break;
    case 'canon-v-keep': { const t=topicById(ui.topicId); const c=canonOf(t); const v=c.violations.find(x=>x.id===id); if(v) v.state='keep'; persist(); dbUpdateTopic(t); openCanon('violations'); } break;
    case 'canon-v-dismiss': { const t=topicById(ui.topicId); const c=canonOf(t); const v=c.violations.find(x=>x.id===id); if(v) v.state='dismiss'; persist(); dbUpdateTopic(t); openCanon('violations'); } break;
    case 'open-canon': openCanon(); break;
    case 'canon-rule-edit': openCanon('rules', id); break;
    case 'canon-cast-edit': openCanon('cast', id); break;
    case 'canon-rule-del': { const t=topicById(ui.topicId); const c=canonOf(t); c.rules=c.rules.filter(r=>r.id!==id); persist(); dbUpdateTopic(t); openCanon('rules'); toast('Правило удалено',{icon:'trash'}); } break;
    case 'canon-cast-del': { const t=topicById(ui.topicId); const c=canonOf(t); c.cast=c.cast.filter(p=>p.id!==id); persist(); dbUpdateTopic(t); openCanon('cast'); toast('Персонаж убран из состава',{icon:'trash'}); } break;
    case 'notes-open': openIdeaBoard(); break;
    case 'board-to-thread': {
      const t=topicById(ui.topicId); if(!t) break;
      ui.view='thread';
      renderThread(false);
      scrollToEnd(false);
      requestAnimationFrame(()=>{ scrollToEnd(false); requestAnimationFrame(()=>scrollToEnd(false)); });
      setTimeout(()=>scrollToEnd(false),300);
      toast('Перешли к переписке',{icon:'chat'});
    } break;
    case 'note-edit': {
      const t=topicById(ui.topicId);
      if(!t||!t.notes.find(n=>n.id===id)) break;
      renderIdeaCreate(id);
    } break;
    case 'note-edit-cancel': renderIdeaCreate(); break;
    case 'note-del': { const t=topicById(ui.topicId); t.notes=(t.notes||[]).filter(n=>n.id!==id); persist(); dbUpdateTopic(t); renderIdeaCards(); toast('Карточка удалена',{icon:'trash'}); } break;
    case 'note-up': case 'note-down': { const t=topicById(ui.topicId); const arr=t.notes||[]; const i=arr.findIndex(n=>n.id===id), j=i+(a==='note-up'?-1:1); if(i<0||j<0||j>=arr.length) break; [arr[i],arr[j]]=[arr[j],arr[i]]; persist(); dbUpdateTopic(t); renderIdeaCards(); play('ui'); } break;
    case 'settings': openDrawer(); break;
  }
});
document.addEventListener('input', e=>{
  const k = e.target.dataset.input;
  if(!k) return;
  if(k==='topic-search'){ ui.q = e.target.value; renderGrid(); }
  else if(k==='msg-search'){ ui.mq = e.target.value; debouncedMsgSearch(); }
  else if(k==='composer') composerInput();
  else if(k==='edit-area'){ ui.editDraft = e.target.value;
    const c = $('#edit-count'); if(c) c.textContent = fmt(e.target.value.length)+' знаков'; }
});
const debouncedMsgSearch = debounce(()=>renderList(), 140);
document.addEventListener('change', e=>{
  if(e.target.id==='sort-select'){ ui.sort = e.target.value; savePrefs(); renderGrid(); play('ui'); }
});

document.addEventListener('keydown', e=>{
  const hub=document.getElementById('topic-sheet');
  if(hub && hub.classList.contains('show') && e.key==='Tab'){
    const f=[...hub.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled && x.offsetParent!==null);
    if(f.length){ const first=f[0], last=f[f.length-1]; if(e.shiftKey && document.activeElement===first){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && document.activeElement===last){ e.preventDefault(); first.focus(); } }
    return;
  }
  if(document.getElementById('lb')){
    if(e.key==='Escape'){ e.preventDefault(); $('#lightbox-root').innerHTML=''; return; }
    if(e.key==='ArrowLeft'){ e.preventDefault(); lbNav(-1); return; }
    if(e.key==='ArrowRight'){ e.preventDefault(); lbNav(1); return; }
  }
  if(e.key==='Escape'){
    if(document.getElementById('editfull')){ efClose(true); return; }
    if($('#topic-sheet') && $('#topic-sheet').classList.contains('show')){ closeTopicSheet(); return; }
    if(document.querySelector('.thread-top.searching')){ const c=document.querySelector('[data-action="thread-search-close"]'); if(c){ c.click(); return; } }
    if($('#menu-root').children.length){ closeMenu(); return; }
    if($('#lightbox-root').children.length){ $('#lightbox-root').innerHTML=''; return; }
    if($('#modal-root').children.length){ const sc = $('#modal-root [data-close]'); if(sc) sc.click(); else closeModal(); return; }
    if($('#drawer').classList.contains('show')){ closeDrawer(); return; }
    if($('#prompter') && $('#prompter').classList.contains('show')){ closePrompter(); return; }
    if(ui.editingId){ ui.editingId=null; renderList(); }
    else if(ui.replyTo){ cancelReply(); }
  }
  const inComposer = e.target.id==='composer-ta';
  const inEdit = e.target.id==='edit-area';
  if((e.ctrlKey||e.metaKey) && !e.altKey && (inComposer||inEdit)){
    const k = e.key.toLowerCase();
    if(k==='b'){ e.preventDefault(); applyFmt('bold', e.target.id); return; }
    if(k==='i'){ e.preventDefault(); applyFmt('italic', e.target.id); return; }
    if(k==='u'){ e.preventDefault(); applyFmt('under', e.target.id); return; }
    if(k==='x' && e.shiftKey){ e.preventDefault(); applyFmt('strike', e.target.id); return; }
  }
  if((e.ctrlKey||e.metaKey) && e.key==='Enter'){
    if(inComposer){ e.preventDefault(); sendMessage(); }
    else if(inEdit && ui.editingId){ e.preventDefault(); saveEdit(ui.editingId); }
  }
});
/* битые картинки → рисованный фолбэк */
document.addEventListener('error', e=>{
  const t = e.target;
  if(t.tagName==='IMG' && (t.classList.contains('cover-img')||t.classList.contains('msg-img'))){
    const d = document.createElement('div'); d.className = 'art'; d.innerHTML = ART.tea;
    d.title = 'Картинка по ссылке не загрузилась — показана рисованная обложка';
    t.replaceWith(d);
  }
}, true);
/* drag & drop порядок карточек: короткое удержание, чтобы не хватать карточку при скролле */
const CARD_DRAG_DELAY_MS = 150;
let dragId = null;
let cardPointerDownAt = 0;
document.addEventListener('pointerdown', e=>{
  const card = e.target.closest && e.target.closest('.card[draggable="true"]');
  if(card) cardPointerDownAt = performance.now();
}, {capture:true, passive:true});
document.addEventListener('dragstart', e=>{
  const card = e.target.closest && e.target.closest('.card[draggable="true"]');
  if(!card) return;
  if(performance.now() - cardPointerDownAt < CARD_DRAG_DELAY_MS){ e.preventDefault(); return; }
  dragId = card.dataset.id;
  e.dataTransfer.setData('text/plain', dragId);
  e.dataTransfer.effectAllowed = 'move';
  requestAnimationFrame(()=>card.classList.add('dragging'));
});
document.addEventListener('dragover', e=>{
  const card = e.target.closest && e.target.closest('.card[draggable="true"]');
  if(!card || !dragId || card.dataset.id===dragId) return;
  e.preventDefault();
  document.querySelectorAll('.drop-before,.drop-after').forEach(c=>c.classList.remove('drop-before','drop-after'));
  const r = card.getBoundingClientRect();
  card.classList.add(e.clientX < r.left + r.width/2 ? 'drop-before' : 'drop-after');
});
document.addEventListener('drop', e=>{
  const card = e.target.closest && e.target.closest('.card[draggable="true"]');
  if(!card || !dragId) return;
  e.preventDefault();
  const before = card.classList.contains('drop-before');
  const arr = state.topics.slice().sort((a,b)=>(a.sort??0)-(b.sort??0));
  const from = arr.findIndex(t=>t.id===dragId);
  if(from<0) return;
  const [moved] = arr.splice(from,1);
  let to = arr.findIndex(t=>t.id===card.dataset.id);
  if(!before) to++;
  arr.splice(to,0,moved);
  arr.forEach((t,k)=>t.sort=k);
  state.topics = arr;
  persist(); dbUpsertTopics(arr); renderGrid(); play('pop');
});
document.addEventListener('dragend', ()=>{
  dragId = null;
  cardPointerDownAt = 0;
  document.querySelectorAll('.dragging,.drop-before,.drop-after').forEach(c=>c.classList.remove('dragging','drop-before','drop-after'));
});
$('#drawer-scrim').addEventListener('click', ()=>closeDrawer());
/* две вкладки одного браузера тоже синхронны */
window.addEventListener('storage', e=>{
  if(e.key!==K.data || cloud.client || !e.newValue) return;
  try{
    const s = JSON.parse(e.newValue);
    if(s && s.v===1){ state = s; renderHeader();
      if(ui.view==='thread' && topicById(ui.topicId)) renderList(); else if(ui.view==='gallery') renderGrid(); }
  }catch(err){}
});
document.addEventListener('pointerdown', audioUnlock, {once:false});
/* ---------- системная «Назад» телефона → закрывает шторку, затем галерея ---------- */
window.addEventListener('popstate',e=>{
  if(window.teaOverlayOnPop && window.teaOverlayOnPop()) return;
  if(window.teaPopNav) window.teaPopNav(true);
  try{
    const s=e.state;
    if(s&&s.tea==='topic'&&topicById(s.id)){
      if(ui.view!=='thread'||ui.topicId!==s.id) openTopic(s.id);
    } else if(ui.view!=='gallery') goGallery();
  } finally {
    if(window.teaPopNav) window.teaPopNav(false);
  }
});
/* ---------- защита от случайного закрытия при правке или вложении ---------- */
window.addEventListener('pagehide', ()=>flushDraft());
window.addEventListener('beforeunload', e => {
  flushDraft();
  if (ui.editingId || ui.attach) {
    e.preventDefault();
    e.returnValue = '';
  }
});
/* карточки тем доступны с клавиатуры */
document.addEventListener('keydown', e => {
  if(e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest && e.target.closest('.card[data-action="open-topic"], .card[data-action="open-work"]');
  if(!card || e.target !== card) return;
  e.preventDefault();
  card.click();
});
