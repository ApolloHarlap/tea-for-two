'use strict';
/* ---------- новогодний снег (только декабрь–январь) ---------- */
function isNYSeason(){ const m = new Date().getMonth(); return m===11 || m===0; }
function initSnow(){
  if(!isNYSeason()) return;
  const box = document.createElement('div');
  box.className = 'snowflakes'; box.setAttribute('aria-hidden','true');
  document.body.appendChild(box);
  const chars = ['❄','❅','❆','•'];
  for(let i=0;i<25;i++){
    const f = document.createElement('div');
    f.className = 'snowflake';
    f.textContent = chars[Math.floor(Math.random()*chars.length)];
    f.style.left = Math.random()*100+'vw';
    f.style.animationDuration = (Math.random()*6+6)+'s';
    f.style.animationDelay = (Math.random()*6)+'s';
    f.style.fontSize = (Math.random()*10+10)+'px';
    f.style.opacity = Math.random()*0.4+0.2;
    box.appendChild(f);
  }
}
/* ---------- APP SHELL: установка, непрочитанное, поиск, виды, печать, уведомления, офлайн ---------- */
Object.assign(IC,{
  bell:'<path d="M18 8a6 6 0 10-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10.3 21a2 2 0 003.4 0"/>',
  bellOff:'<path d="M18 8a6 6 0 00-9.3-5"/><path d="M6 8c0 7-3 7-3 9h13"/><path d="M10.3 21a2 2 0 003.4 0"/><path d="M3 3l18 18"/>',
  print:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/>',
  bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
  install:'<path d="M12 3v12M7 10l5 5 5-5"/><rect x="4" y="17" width="16" height="4" rx="2"/>'
});
if(!prefs.lastRead) prefs.lastRead={};
if(!prefs.views) prefs.views=[];
if(prefs.notify==null) prefs.notify=false;

function unreadCount(id){
  const since = prefs.lastRead[id]||0;
  return state.messages.filter(m=>m.topicId===id && m.author!==identity && m.ts>since).length;
}
function markTopicRead(id){
  if(!id) return;
  const mm=topicMsgs(id);
  prefs.lastRead[id]= mm.length?mm[mm.length-1].ts:Date.now();
  LS.set(K.prefs,prefs);
}
function firstUnreadMessage(id){
  const since=Number(prefs.lastRead&&prefs.lastRead[id])||0;
  return topicMsgs(id).find(m=>m.author!==identity && m.ts>since)||null;
}
function totalUnread(){ return state.topics.reduce((s,t)=>s+unreadCount(t.id),0); }
function decorateUnread(){
  document.querySelectorAll('#topic-grid .card[data-id]').forEach(card=>{
    const id=card.dataset.id, n=unreadCount(id), cover=card.querySelector('.cover');
    if(!cover) return;
    let b=cover.querySelector('.unread-badge');
    if(n>0){
      if(!b){ b=document.createElement('span'); b.className='unread-badge'; cover.appendChild(b); }
      b.textContent = n>99?'99+':String(n);
      b.title = 'Непрочитанных: '+n;
      card.classList.add('has-unread');
    } else if(b){ b.remove(); card.classList.remove('has-unread'); }
  });
}
const _renderGridBase=renderGrid;
renderGrid=function(){ _renderGridBase(); decorateUnread(); };
const _openTopicBase=openTopic;
openTopic=function(id,opts){
  readPosNow();
  const first=firstUnreadMessage(id);
  markTopicRead(id);
  const t=topicById(id);
  const entry = topicOpenAtStart(t) ? {mode:'top'} : first ? {mode:'unread',msgId:first.id} : {mode:'bottom'};
  _openTopicBase(id, Object.assign({},opts,{_entry:entry}));
};
const _goGalleryBase=goGallery;
goGallery=function(){ readPosNow(); if(ui.topicId) markTopicRead(ui.topicId); _goGalleryBase(); };

function isStandalone(){ return matchMedia('(display-mode: standalone)').matches || navigator.standalone===true; }
let deferredPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); deferredPrompt=e; renderHeader(); });
window.addEventListener('appinstalled',()=>{ deferredPrompt=null; renderHeader(); toast('Приложение установлено',{icon:'check'}); });
function installApp(){
  if(deferredPrompt){ deferredPrompt.prompt(); deferredPrompt.userChoice.then(()=>{ deferredPrompt=null; renderHeader(); }); return; }
  toast('В меню браузера выбери «Установить приложение» или «На экран Домой»',{icon:'install',dur:7000});
}
let swReg=null, swCheckPromise=null;
function checkSWUpdate(manual=true){
  if(!swReg){
    if(manual) toast('Регистрация обновлений ещё не завершилась — попробуйте через пару секунд',{icon:'refresh',dur:5000});
    return Promise.resolve(false);
  }
  if(swCheckPromise){
    if(!manual) return swCheckPromise;
    return swCheckPromise.then(found=> found ? true : checkSWUpdate(true));
  }
  swCheckPromise=(async()=>{
    let found=false, failed=false;
    const showWaiting=()=>{
      if(!swReg || !swReg.waiting) return false;
      showSWUpdate(swReg.waiting);
      return true;
    };
    if(showWaiting()) found=true;
    if(swReg.installing){ found=true; watchSWWorker(swReg.installing); }
    try{ await swReg.update(); }catch(e){ failed=true; }
    if(showWaiting()) found=true;
    if(swReg.installing){ found=true; watchSWWorker(swReg.installing); }
    if(manual){
      if(failed) toast('Не удалось проверить обновление — проверьте интернет',{icon:'warning',dur:6000});
      else if(!found) toast('Установлена последняя версия',{icon:'check'});
      else if(!swReg.waiting) toast('Скачиваю обновление — баннер появится, когда оно будет готово',{icon:'refresh',dur:5000});
    }
    return found;
  })().finally(()=>{ swCheckPromise=null; });
  return swCheckPromise;
}
let swReloading=false, shownSWWorker=null, swUpdateToastKill=null;
function showSWUpdate(worker){
  if(!worker || worker===shownSWWorker) return;
  shownSWWorker=worker;
  if(swUpdateToastKill) swUpdateToastKill();
  swUpdateToastKill=toast('Доступна новая версия',{icon:'refresh',dur:0,sticky:true,action:{label:'Обновить',fn:()=>{
    swReloading=true;
    worker.postMessage('SKIP_WAITING');
    setTimeout(()=>{ if(swReloading) location.reload(); },1200);
  }}});
}
function watchSWWorker(worker){
  if(!worker || worker.__teaWatched) return;
  worker.__teaWatched=true;
  const onState=()=>{
    if(worker.state==='installed' && navigator.serviceWorker.controller) showSWUpdate(worker);
  };
  if(worker.state==='installed') onState();
  else worker.addEventListener('statechange',onState);
}
function registerSW(){
  if(!('serviceWorker' in navigator) || location.protocol==='file:') return;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{ if(swReloading) location.reload(); });
  /* Версия в URL скрипта — единственный переключатель кэша: меняется APP_VERSION,
     браузер видит новый sw.js, ставит новый воркер с новой корзиной и чистит старую. */
  const url='sw.js?v='+encodeURIComponent(APP_VERSION);
  navigator.serviceWorker.register(url,{updateViaCache:'none'}).then(reg=>{
    swReg=reg;
    if(reg.waiting) showSWUpdate(reg.waiting);
    if(reg.installing) watchSWWorker(reg.installing);
    reg.addEventListener('updatefound',()=>watchSWWorker(reg.installing));
    checkSWUpdate(false);
    const check=()=>{ if(document.visibilityState==='visible') checkSWUpdate(false); };
    document.addEventListener('visibilitychange',check);
    setInterval(check,15*60*1000);
  }).catch(()=>{});
}
function injectHeaderTools(){
  const h=$('#app-header'); if(!h) return;
  const anchor=h.querySelector('.icon-btn[data-action="settings"]'); if(!anchor) return;
  const mk=(act,ic,title,on)=>{ const b=document.createElement('button'); b.className='icon-btn'+(on?' on':''); b.dataset.action=act; b.title=title; b.innerHTML=icon(ic,19); return b; };
  if(!h.querySelector('[data-action="global-search"]')) h.insertBefore(mk('global-search','search','Поиск по всему архиву — Ctrl+K'),anchor);
  if(!h.querySelector('[data-action="notify-toggle"]')) h.insertBefore(mk('notify-toggle',prefs.notify?'bell':'bellOff','Уведомления о новых сообщениях',prefs.notify),anchor);
  if(!isStandalone() && !h.querySelector('[data-action="install-app"]')) h.insertBefore(mk('install-app','install','Установить как приложение'),anchor);
  const n=totalUnread(), logo=h.querySelector('.logo-btn');
  let dot=h.querySelector('.unread-total');
  if(n>0 && logo){
    if(!dot){
      dot=document.createElement('span'); dot.className='unread-total';
      dot.title='Открыть список непрочитанных'; dot.style.cursor='pointer';
      dot.style.pointerEvents='auto'; dot.style.position='relative'; dot.style.zIndex='5';
      logo.appendChild(dot);
      dot.addEventListener('click',e=>{ e.stopPropagation(); e.preventDefault(); openUnreadMenu(dot); });
    }
    dot.textContent=n>99?'99+':String(n);
  }
  else if(dot) dot.remove();
}
const _renderHeaderBase=renderHeader;
renderHeader=function(){ _renderHeaderBase(); injectHeaderTools(); renderOfflineBadge(); };
function openUnreadMenu(anchor){
  const rows=state.topics.map(t=>({t:t,n:unreadCount(t.id),last:topicMsgs(t.id).slice(-1)[0]}))
    .filter(r=>r.n>0)
    .sort((a,b)=>(b.last?b.last.ts:0)-(a.last?a.last.ts:0));
  if(!rows.length){ toast('Непрочитанных нет — всё прочитано 🫖',{icon:'check'}); return; }
  openMenu(anchor,rows.map(r=>({
    icon:'chat',
    label:r.t.title+' · '+r.n+' непрочит.',
    fn:()=>{
      const since=prefs.lastRead[r.t.id]||0;
      const first=state.messages.filter(m=>m.topicId===r.t.id&&m.author!==identity&&m.ts>since).sort((a,b)=>a.ts-b.ts)[0];
      openTopic(r.t.id,{thread:true});
      if(first) setTimeout(()=>jumpToMsg(first.id),300);
    }
  })));
}
function snippetAround(body,q){
  const t=String(body||'').replace(/\s+/g,' '), i=t.toLowerCase().indexOf(q);
  if(i<0) return oneLine(t,140);
  const a=Math.max(0,i-60), b=Math.min(t.length,i+q.length+90);
  return (a>0?'…':'')+t.slice(a,b)+(b<t.length?'…':'');
}
function runGlobalSearch(q){
  const box=$('#gs-out'); if(!box) return;
  const s=String(q||'').trim().toLowerCase();
  if(!s){ box.innerHTML='<div class="d-note">Введи слово — найду по всем темам и сообщениям. Ctrl+K открывает это окно отовсюду.</div>'; return; }
  const hits=state.messages.filter(m=>(m.body||'').toLowerCase().includes(s)).sort((a,b)=>b.ts-a.ts);
  const top=hits.slice(0,60);
  if(!top.length){ box.innerHTML='<div class="d-note warn">Ничего не нашлось по «'+esc(q)+'».</div>'; return; }
  box.innerHTML='<div class="import-meta">Найдено: '+fmt(hits.length)+' · показаны свежие '+top.length+'</div>'+
    top.map(m=>{ const t=topicById(m.topicId), p=P(m.author);
      return '<button class="gs-row" data-action="gs-open" data-id="'+m.topicId+'" data-mid="'+m.id+'">'+
        '<span class="gs-top"><b>'+esc(t?t.title:'Без темы')+'</b><small>'+esc(p.emoji)+' '+esc(p.name)+' · '+stamp(m.ts)+'</small></span>'+
        '<span class="gs-snip">'+esc(snippetAround(m.body,s))+'</span></button>'; }).join('');
}
function openGlobalSearch(){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('search',18)} Поиск по всему архиву</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <input class="input" id="gs-q" placeholder="Слово, реплика, имя персонажа…" autocomplete="off">
      <div id="gs-out" style="margin-top:12px"></div>
    </div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Закрыть</button></div>
  </div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',ev=>{ if(ev.target.hasAttribute('data-scrim')) closeModal(); });
  const inp=$('#gs-q');
  inp.addEventListener('input',debounce(()=>runGlobalSearch(inp.value),160));
  runGlobalSearch('');
  setTimeout(()=>inp.focus(),60);
}
function saveView(){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog"><div class="dlg-head"><h3>Сохранить вид</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body"><div class="field"><label>Название</label><input class="input" id="sv-name" maxlength="40" placeholder="Например: Архив по названию"></div>
    <div class="d-note">Сохранятся текущий поиск, сортировка и фильтр статуса.</div></div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="sv-ok">${icon('check',15)} Сохранить</button></div></div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',ev=>{ if(ev.target.hasAttribute('data-scrim')) closeModal(); });
  $('#sv-ok').addEventListener('click',()=>{
    const n=$('#sv-name').value.trim()||'Вид';
    prefs.views.push({name:n,q:ui.q,sort:ui.sort,status:ui.statusFilter});
    LS.set(K.prefs,prefs); closeModal(); renderGallery(); play('success'); toast('Вид сохранён',{icon:'bookmark'});
  });
  setTimeout(()=>$('#sv-name').focus(),60);
}
function applyView(i){
  const v=prefs.views[i]; if(!v) return;
  ui.q=v.q||''; ui.sort=v.sort||'manual'; ui.statusFilter=v.status||'all';
  prefs.sort=ui.sort; prefs.statusFilter=ui.statusFilter; LS.set(K.prefs,prefs);
  renderGallery(); play('ui');
}
function delView(i){ prefs.views.splice(i,1); LS.set(K.prefs,prefs); renderGallery(); play('trash'); }
function decorateViews(){
  const tb=document.querySelector('.toolbar'); if(!tb || document.getElementById('views-bar')) return;
  const bar=document.createElement('div'); bar.id='views-bar'; bar.className='views-bar';
  bar.innerHTML='<span class="vb-label">'+icon('bookmark',14)+' Виды</span>'+
    prefs.views.map((v,i)=>'<button class="chip" data-action="view-apply" data-i="'+i+'">'+esc(v.name)+'<span class="n" data-action="view-del" data-i="'+i+'" title="Удалить вид">×</span></button>').join('')+
    '<button class="btn btn-soft btn-sm" data-action="view-save">'+icon('plus',14)+' Сохранить текущий</button>';
  tb.parentNode.insertBefore(bar,tb.nextSibling);
}
const _renderGalleryBase=renderGallery;
renderGallery=function(){ _renderGalleryBase(); decorateViews(); };

const _renderReaderPageBase=renderReaderPage;
renderReaderPage=function(t){
  _renderReaderPageBase(t);
  const top=document.querySelector('.thread-top');
  if(top && !top.querySelector('[data-action="print-reader"]')){
    const b=document.createElement('button'); b.className='btn btn-soft btn-sm'; b.dataset.action='print-reader';
    b.innerHTML=icon('print',14)+' Печать / PDF';
    top.insertBefore(b, top.lastElementChild);
  }
};

function toggleNotify(){
  if(!('Notification' in window)){ toast('Браузер не умеет уведомления',{icon:'bellOff'}); return; }
  if(prefs.notify){ prefs.notify=false; LS.set(K.prefs,prefs); renderHeader(); toast('Уведомления выключены',{icon:'bellOff'}); return; }
  Notification.requestPermission().then(p=>{
    prefs.notify = p==='granted'; LS.set(K.prefs,prefs); renderHeader();
    toast(p==='granted'?'Уведомления включены':'Браузер не дал разрешение',{icon:p==='granted'?'bell':'bellOff'});
  });
}
const _toastBase=toast;
toast=function(text,opts){
  const kill=_toastBase(text,opts);
  try{
    if(prefs.notify && document.hidden && opts && opts.icon==='chat' && 'Notification' in window && Notification.permission==='granted'){
      const n=new Notification('Чай на двоих',{body:text,icon:'icon.svg',tag:'tea4two'});
      n.onclick=()=>{ window.focus(); n.close(); };
    }
  }catch(e){}
  return kill;
};

const OUTBOX_KEY='tea4two.outbox';
/* Вставки и правки — «состояние»: устаревшие можно выбросить, актуальное всё равно в state.
   Удаления — «факты»: выброшенное удаление вернёт сообщение из облака, поэтому лимит
   отдельный и куда больше, а подстраховкой работают надгробия (prefs.tomb). */
const OUTBOX_OPS = {
  dbInsertTopic:'push', dbUpdateTopic:'push', dbUpsertTopics:'push',
  dbInsertMsgs:'push', dbUpdateMsg:'push', dbUpsertProfiles:'push',
  dbDeleteTopic:'sync', dbDeleteMsgs:'sync'
};
const OUTBOX_PUSH_MAX = 400, OUTBOX_SYNC_MAX = 2000, OUTBOX_TRIES_MAX = 6;
let outbox = loadOutbox();
let flushBusy = false, flushTimer = 0, flushFails = 0;

function loadOutbox(){
  const list = LS.get(OUTBOX_KEY, []);
  if(!Array.isArray(list)) return [];
  return list.filter(op => op && typeof op.fn === 'string' && OUTBOX_OPS[op.fn]);
}
function saveOutbox(){ LS.set(OUTBOX_KEY, outbox); renderOfflineBadge(); }
function trimOutbox(){
  const count = kind => outbox.reduce((n,op)=>n + (OUTBOX_OPS[op.fn]===kind ? 1 : 0), 0);
  const cut = (kind, limit) => {
    let drop = count(kind) - limit;
    if(drop <= 0) return;
    outbox = outbox.filter(op => { if(drop > 0 && OUTBOX_OPS[op.fn] === kind){ drop--; return false; } return true; });
  };
  cut('push', OUTBOX_PUSH_MAX);
  if(count('sync') > OUTBOX_SYNC_MAX){
    console.warn('outbox: удалений больше лимита, самые старые срезаны — их довыполнят надгробия');
    cut('sync', OUTBOX_SYNC_MAX);
  }
}
function queueRetry(fn, args){
  try{ outbox.push({fn, args:JSON.parse(JSON.stringify(args || [])), at:Date.now()}); }
  catch(e){ console.warn('outbox: операция не сериализуется', fn, e); return false; }
  trimOutbox(); saveOutbox();
  return true;
}
['dbInsertTopic','dbUpdateTopic','dbUpsertTopics','dbDeleteTopic','dbInsertMsgs','dbUpdateMsg','dbDeleteMsgs','dbUpsertProfiles'].forEach(name=>{
  const orig=window[name];
  if(typeof orig!=='function') return;
  window[name]=function(){
    const args=Array.prototype.slice.call(arguments);
    if(!cloud.client){
      queueRetry(name, args);
      return Promise.resolve({ok:false, offline:true, transient:true, queued:true});
    }
    const res = orig.apply(null, args);
    if(flushBusy || !res || typeof res.then !== 'function') return res;
    /* Сеть моргнула на прямой записи — операция не потеряется: встанет в очередь. */
    return res.then(r => {
      if(r && r.ok === false && r.transient && !r.queued) queueRetry(name, args);
      return r;
    });
  };
});
/* Метку снимаем, когда строку осознанно записывают обратно: undo удаления,
   импорт, пересоздание темы. Иначе правки с другого устройства отфильтруются. */
function tombClearFor(fn, args){
  const list = Array.isArray(args) ? args : [];
  const pick = v => (Array.isArray(v) ? v : [v]);
  const ids = v => pick(v).map(x => (x && typeof x==='object') ? x.id : null).filter(Boolean);
  if(fn==='dbInsertMsgs' || fn==='dbUpdateMsg') return tombClear('msg', ids(list[0]));
  if(fn==='dbUpsertTopics' || fn==='dbInsertTopic' || fn==='dbUpdateTopic') return tombClear('topic', ids(list[0]));
  return false;
}
['dbInsertMsgs','dbUpdateMsg','dbUpsertTopics','dbInsertTopic','dbUpdateTopic'].forEach(name=>{
  const orig=window[name];
  if(typeof orig!=='function') return;
  window[name]=function(){
    if(cloud.client) tombClearFor(name, Array.prototype.slice.call(arguments));
    return orig.apply(null, arguments);
  };
});
/* Надгробия ставим поверх очереди: удаление фиксируется и офлайн, и онлайн. */
['dbDeleteMsgs','dbDeleteTopic'].forEach(name=>{
  const orig=window[name];
  if(typeof orig!=='function') return;
  window[name]=function(arg){
    const ids = Array.isArray(arg) ? arg : [arg];
    tombAdd(name==='dbDeleteTopic' ? 'topic' : 'msg', ids);
    return orig.apply(null, arguments);
  };
});
/* Досылаем удаления, которые уже выпали из очереди или потерялись при сбросе очереди. */
let tombSending = false;
async function flushTombstones(){
  if(tombSending || !cloud.client) return;
  const msgs = tombIds('msg'), topics = tombIds('topic');
  if(!msgs.length && !topics.length) return;
  const last = Number(LS.get('tea4two.tombSent', 0)) || 0;
  if(Date.now() - last < 30000) return;
  tombSending = true;
  try{
    const chunks = a => { const out=[]; for(let i=0;i<a.length;i+=100) out.push(a.slice(i,i+100)); return out; };
    for(const part of chunks(msgs)){ const {error} = await cloud.client.from('messages').delete().in('id', part); if(error) throw error; }
    for(const part of chunks(topics)){ const {error} = await cloud.client.from('topics').delete().in('id', part); if(error) throw error; }
    LS.set('tea4two.tombSent', Date.now());
  }catch(e){ console.warn('tombstones:', e); }
  finally{ tombSending = false; }
}
function scheduleFlush(ms){
  if(flushTimer) return;
  flushTimer = setTimeout(()=>{ flushTimer=0; flushOutbox(); }, ms);
}
function scheduleBackoff(){
  scheduleFlush(Math.min(120000, 5000 * Math.pow(2, Math.min(flushFails, 5))));
}
/* Одна операция: сеть → повторить позже, невыгруженное вложение → строку не шлём,
   смысловая ошибка (RLS, кривая колонка) → повторять бесполезно. */
async function runOutboxOp(op){
  const fn = window[op.fn];
  if(typeof fn !== 'function') return {ok:true, skipped:true};
  let res;
  try{ res = await fn.apply(null, op.args); }
  catch(e){ console.warn('outbox:', op.fn, e); return {ok:false, transient:true}; }
  if(res === undefined || res === null) return {ok:true};
  if(typeof res !== 'object') return {ok:true};
  if(res.mediaPending) return res;
  if(res.offline) return {ok:false, transient:true};
  if(res.ok === false) return {ok:false, transient: !!res.transient};
  tombClearFor(op.fn, op.args);
  return {ok:true};
}
async function flushOutbox(){
  if(flushBusy || !cloud.client || !outbox.length) return;
  flushBusy = true;
  let sent = 0, dropped = 0;
  try{
    while(outbox.length){
      const op = outbox[0];
      const res = await runOutboxOp(op);
      if(res && (res.transient || res.mediaPending)){
        op.tries = (op.tries||0) + 1;
        if(op.tries > OUTBOX_TRIES_MAX){
          outbox.shift(); dropped++;
          toast(res.mediaPending
            ? 'Вложение не удалось отправить — сообщение осталось только на этом устройстве'
            : 'Часть офлайн-очереди не ушла в облако — данные остались на этом устройстве',
            {icon:'warning', dur:9000});
        } else {
          flushFails++;
          outbox.shift(); outbox.push(op);   // в конец, чтобы одно «тяжёлое» не держало остальное
          saveOutbox();
          scheduleBackoff();
          break;
        }
        saveOutbox();
        continue;
      }
      outbox.shift(); sent++;
      saveOutbox();
    }
  } finally {
    flushBusy = false;
  }
  if(sent){
    flushFails = 0;
    toast('Из офлайн-очереди отправлено: '+sent, {icon:'cloud'});
    flushTombstones();
  }
  if(dropped) renderOfflineBadge();
}
function renderOfflineBadge(){
  const h=$('#app-header'); if(!h) return;
  let b=h.querySelector('.offline-chip');
  const off=cloudDown || !navigator.onLine || outbox.length>0;
  if(off){
    if(!b){ b=document.createElement('span'); b.className='offline-chip'; const sp=h.querySelector('.head-spacer'); h.insertBefore(b, sp?sp.nextSibling:h.firstChild); }
    b.classList.toggle('down',cloudDown);
    b.textContent = cloudDown?'облако недоступно':(pollMode?'опрос 5с':(navigator.onLine?('в очереди: '+outbox.length):'офлайн'));
    b.title = cloudDown?'Сеть обрывает соединения к облаку. Всё пишется локально и в очередь, выгрузится само при связи.':(pollMode?'Realtime не поднялся — опрос каждые 5 секунд':'Изменения сохраняются локально и уйдут в облако при связи');
  } else if(b) b.remove();
}
window.addEventListener('online',()=>{ renderOfflineBadge(); flushOutbox(); });
window.addEventListener('offline',renderOfflineBadge);

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]'); if(!el) return;
  const a=el.dataset.action;
  if(a==='global-search') openGlobalSearch();
  else if(a==='notify-toggle') toggleNotify();
  else if(a==='install-app') installApp();
  else if(a==='print-reader') window.print();
  else if(a==='view-save') saveView();
  else if(a==='view-apply') applyView(+el.dataset.i);
  else if(a==='view-del') delView(+el.dataset.i);
  else if(a==='gs-open'){ const id=el.dataset.id, mid=el.dataset.mid; closeModal(); openTopic(id,{thread:true}); setTimeout(()=>jumpToMsg(mid),300); }
  });
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); openGlobalSearch(); }
});

function appBoot(){
  renderHeader(); decorateUnread(); renderOfflineBadge(); registerSW(); scheduleCleanupTimer();
  /* Зеркало облачных фото: прогреваем индекс, чтобы скачанное отдавалось сразу;
     persist() просим без модалок — если браузер откажет, просто покажем статус. */
  if(window.Media){
    if(Media.mirrorWarm) setTimeout(()=>{ try{ Media.mirrorWarm(); }catch(e){} }, 400);
    if(Media.requestPersist) setTimeout(()=>{ Media.requestPersist().then(()=>{ const g=$('#local-guard'); if(g && typeof localGuardHTML==='function') g.outerHTML=localGuardHTML(); }).catch(()=>{}); }, 1500);
  }
  /* Раньше очередь выгружалась только при живом realtime: в режиме опроса она висела. */
  setInterval(()=>{ if(cloud.client) flushOutbox(); renderOfflineBadge(); },20000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden && ui.view==='thread') markTopicRead(ui.topicId); });
}
window.addEventListener('load',appBoot);

/* ---------- ПИНБОРД: фото и файлы диалога сбоку ---------- */
Object.assign(IC,{
  pin:'<path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6z"/>',
  shield:'<path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/>',
  archive:'<path d="M4 8h16v12H4z"/><path d="M3 4h18v4H3zM9 12h6"/>',
  warning:'<path d="M12 2L2 20h20L12 2z"/><path d="M12 9v4M12 17h.01"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="M3 3l18 18"/><path d="M10.6 10.6a3 3 0 004.2 4.2"/><path d="M9.4 5.2A9.7 9.7 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1"/><path d="M6.2 6.2A17 17 0 002 12s3.5 7 10 7a9.6 9.6 0 003.4-.6"/>',
  file:'<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>',
  paperclip:'<path d="M21 11.5l-8.5 8.5a5 5 0 01-7-7l9-9a3.5 3.5 0 015 5l-9 9a2 2 0 01-3-3l8-8"/>',
  board:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>'
});
if(prefs.boardOpen==null) prefs.boardOpen=true;
if(prefs.boardOpenMobile==null) prefs.boardOpenMobile=false;
if(!prefs.boardFilter) prefs.boardFilter='all';
if(!prefs.boardType) prefs.boardType='all';
if(prefs.boardQ==null) prefs.boardQ='';
const boardSel=new Set();
const boardAlbums=new Set();
let boardDrag=null;

function isNarrowBoard(){ return window.innerWidth<=1020; }
function boardOpen(){ return isNarrowBoard() ? prefs.boardOpenMobile===true : prefs.boardOpen!==false; }
function setBoardOpen(v){ if(isNarrowBoard()) prefs.boardOpenMobile=v; else prefs.boardOpen=v; LS.set(K.prefs,prefs); }
function isFileAtt(v){ return typeof v==='string' && v.startsWith('file:'); }
function fileMeta(v){ try{ return JSON.parse(String(v).slice(5)); }catch(e){ return null; } }
function humanSize(n){ n=Number(n)||0; if(n<1024) return n+' Б'; if(n<1048576) return Math.round(n/1024)+' КБ'; return (n/1048576).toFixed(1)+' МБ'; }
function fileExt(n){ const m=String(n||'').match(/\.([a-z0-9]{1,6})$/i); return m?m[1].toUpperCase():'FILE'; }
function attKind(v){ if(!v) return ''; if(isFileAtt(v)) return 'file'; if(v.startsWith('art:')) return 'art'; return 'image'; }
function pinState(t,id){ return (t&&t.pins&&t.pins[id]&&t.pins[id].s)||''; }
function boardItems(){
  const t=topicById(ui.topicId); if(!t) return [];
  return topicMsgs(t.id).filter(m=>{
    if(msgImages(m).length) return true;
    if(m.body){ const st=pinState(t,m.id); if(st==='pin') return true; }
    return false;
  }).map(m=>{ const imgs=msgImages(m); return {m:m,kind:imgs.length?attKind(imgs[0]):'text',st:pinState(t,m.id),o:(t.pins&&t.pins[m.id]&&t.pins[m.id].o)||0}; });
}
function setPinState(id,s){
  const t=topicById(ui.topicId); if(!t) return;
  t.pins=t.pins||{};
  const cur=t.pins[id]||{};
  if(!s) delete t.pins[id]; else t.pins[id]={s:s,o:cur.o||Date.now()};
  persist(); dbUpdateTopic(t); renderBoard(); syncBoardToggle(); play(s==='pin'?'pop':'ui');
}
async function downloadAtt(m){
  const v=m.image||'';
  if(isFileAtt(v)){
    const f=fileMeta(v); if(!f) return;
    if(window.Media){
      const blob=await Media.getBlob(f.d);
      if(blob){ downloadBlob(blob, f.n||'file'); return; }
    }
    if(String(f.d||'').startsWith('data:')){
      const a=document.createElement('a'); a.href=f.d; a.download=f.n||'file';
      document.body.appendChild(a); a.click(); a.remove(); return;
    }
    if(/^https?:/i.test(String(f.d||''))){ window.open(f.d,'_blank','noopener'); return; }
    return;
  }
  if(window.Media && (Media.isRef(v)||Media.isCloudRef(v)||/^https?:/i.test(v))){
    const blob=await Media.getBlob(v);
    if(blob){ downloadBlob(blob,'photo.jpg'); return; }
  }
  if(v.startsWith('art:')){ downloadBlob(new Blob([ART[v.slice(4)]||''],{type:'image/svg+xml'}),'oblozhka.svg'); return; }
  if(v.startsWith('data:')){ const a=document.createElement('a'); a.href=v; a.download='photo.jpg'; document.body.appendChild(a); a.click(); a.remove(); return; }
  window.open(v,'_blank','noopener');
}
function fileCardHTML(m){
  const f=fileMeta(m.image)||{n:'файл',s:0};
  return `<div class="file-card"><span class="fc-ico">${icon('file',20)}<i>${esc(fileExt(f.n))}</i></span>
    <span class="fc-meta"><b>${esc(f.n)}</b><small>${esc(humanSize(f.s))}</small></span>
    <button class="btn btn-soft btn-sm" data-action="file-dl" data-id="${esc(m.id)}">${icon('download',14)} Скачать</button></div>`;
}
function readFileDataUrl(file){
  return new Promise((resolve, reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(String(r.result));
    r.onerror=()=>reject(r.error || new Error('read'));
    r.readAsDataURL(file);
  });
}
async function attachDoc(file){
  if(!file) return;
  if(file.size>2*1024*1024){ toast('Файл больше 2 МБ — лучше поделиться ссылкой.',{icon:'file'}); play('error'); return; }
  if(window.StorageGuard && !(await StorageGuard.ensure(file.size))) return;
  if(cloud.client && file.size>600*1024) toast('Файл крупный: у подруги он может появиться только после «Обновить из облака».',{icon:'cloud',dur:6500});
  try{
    let d=await readFileDataUrl(file);
    if(window.Media) d=await Media.storeDataUrl(d, {name:file.name, type:file.type});
    ui.attach='file:'+JSON.stringify({n:file.name,t:file.type||'application/octet-stream',s:file.size,d}); ui.attachs=[]; renderAttach(); play('pop');
  }catch(e){
    if(window.StorageGuard) StorageGuard.fail('media');
    else toast('Не удалось прочитать файл.',{icon:'file'});
    play('error');
  }
}
function tileHTML(x){
  const m=x.m, p=P(m.author), sel=boardSel.has(m.id);
  let thumb;
  if(x.kind==='text'){
    const preview=oneLine(m.body||'',60);
    thumb=`<button class="pb-text" data-action="board-jump" data-id="${esc(m.id)}" title="Перейти к сообщению"><span>${esc(preview)}</span><small>${esc(p.emoji)} ${esc(p.name)} · ${timeHM(m.ts)}</small></button>`;
  } else if(x.kind==='file'){
    const f=fileMeta(m.image)||{n:'файл'};
    thumb=`<button class="pb-file" data-action="file-dl" data-id="${esc(m.id)}" title="Скачать ${esc(f.n)}">${icon('file',22)}<i>${esc(fileExt(f.n))}</i></button>`;
  } else if(x.kind==='art'){
    const lb=m.sticker?'':` data-action="lightbox" data-mid="${esc(m.id)}" data-src="${esc(m.image)}" data-cap="${esc(p.name)} · ${stamp(m.ts)}"`;
    thumb=`<button class="pb-thumb"${lb}>${ART[m.image.slice(4)]||''}</button>`;
  } else {
    const imgs=msgImages(m);
    if(imgs.length>1 && !m.sticker){
      const open=boardAlbums.has(m.id), first=imgs[0];
      const cover=first.startsWith('art:')?artHTML(first.slice(4)):`<img src="${esc(window.Media ? Media.src(first) : first)}" alt="" loading="lazy">`;
      thumb=`<div class="pb-album">
        <button class="pb-album-cover" data-action="board-album-toggle" data-id="${esc(m.id)}" title="${open?'Свернуть альбом':'Развернуть альбом'}">${cover}<span class="pb-album-count">${icon('image',11)} ${imgs.length}</span></button>
        <button class="pb-album-expand" data-action="board-album-toggle" data-id="${esc(m.id)}">${icon(open?'up':'down',13)} ${open?'Свернуть альбом':'Развернуть альбом'}</button>
        <div class="pb-album-grid"${open?'':' hidden'}>${imgs.map((src,i)=>`<button class="pb-album-thumb" data-action="lightbox" data-mid="${esc(m.id)}" data-src="${esc(src)}" data-cap="${esc(p.name)} · ${stamp(m.ts)}" title="Фото ${i+1} из ${imgs.length}">${src.startsWith('art:')?artHTML(src.slice(4)):`<img src="${esc(window.Media ? Media.src(src) : src)}" alt="" loading="lazy">`}</button>`).join('')}</div>
      </div>`;
    } else {
      const lb=m.sticker?'':` data-action="lightbox" data-mid="${esc(m.id)}" data-src="${esc(m.image)}" data-cap="${esc(p.name)} · ${stamp(m.ts)}"`;
      thumb=`<button class="pb-thumb"${lb}><img src="${esc(window.Media ? Media.src(m.image) : m.image)}" alt="" loading="lazy"></button>`;
    }
  }
  const albumCls = x.kind==='image' && msgImages(m).length>1 && !m.sticker ? ' pb-album-tile' : '';
  return `<div class="pb-tile ${x.st==='pin'?'pinned':''} ${x.st==='hide'?'hidden':''} ${sel?'sel':''}${albumCls}" data-mid="${esc(m.id)}" ${x.st==='pin'?'draggable="true"':''}>
    <span class="pb-check" data-action="board-sel" data-id="${esc(m.id)}">${sel?icon('check',12):''}</span>
    ${x.st==='pin'?`<span class="pb-badge">${icon('pin',11)}</span>`:''}
    ${thumb}
    <div class="pb-acts">
      <button class="mini-btn ${x.st==='pin'?'on':''}" data-action="board-pin" data-id="${esc(m.id)}" title="${x.st==='pin'?'Открепить':'Закрепить на доске'}">${icon('pin',13)}</button>
      <button class="mini-btn ${x.st==='hide'?'on':''}" data-action="board-hide" data-id="${esc(m.id)}" title="${x.st==='hide'?'Вернуть на доску':'Скрыть с доски — останется в сообщении'}">${icon(x.st==='hide'?'eye':'eyeOff',13)}</button>
      <button class="mini-btn" data-action="board-jump" data-id="${esc(m.id)}" title="Перейти к сообщению">${icon('reply',13)}</button>
      <button class="mini-btn" data-action="file-dl" data-id="${esc(m.id)}" title="Скачать">${icon('download',13)}</button>
    </div>
  </div>`;
}
function renderBoard(){
  const b=document.getElementById('pinboard'); if(!b) return;
  const t=topicById(ui.topicId); if(!t){ b.innerHTML=''; return; }
  const all=boardItems();
  const q=String(prefs.boardQ||'').toLowerCase(), type=prefs.boardType||'all', filt=prefs.boardFilter||'all';
  const list=all.filter(x=>{
    if(filt==='pin'&&x.st!=='pin') return false;
    if(filt==='hide'&&x.st!=='hide') return false;
    if(filt==='all'&&x.st==='hide') return false;
    if(type!=='all'&&x.kind!==type) return false;
    if(q){ const fn=x.kind==='file'?((fileMeta(x.m.image)||{}).n||''):''; const hay=((x.m.body||'')+' '+fn+' '+P(x.m.author).name).toLowerCase(); if(hay.indexOf(q)<0) return false; }
    return true;
  });
  list.sort((a,c)=>{
    if((a.st==='pin')!==(c.st==='pin')) return a.st==='pin'?-1:1;
    if(a.st==='pin'&&c.st==='pin') return (a.o||0)-(c.o||0);
    return c.m.ts-a.m.ts;
  });
  const nPin=all.filter(x=>x.st==='pin').length, nHide=all.filter(x=>x.st==='hide').length;
  b.innerHTML=`
    <div class="pb-head"><h4>${icon('board',15)} Пинборд</h4><span class="cnt">${all.length}</span>
      <button class="icon-btn" data-action="board-close" title="Свернуть доску">${icon('x',17)}</button></div>
    <div class="pb-tools">
      <div class="pb-search">${icon('search',14)}<input class="input" id="pb-q" placeholder="Поиск по медиа…" value="${esc(prefs.boardQ||'')}"></div>
      <div class="pb-chips">
        <button class="chip ${filt==='all'?'active':''}" data-action="board-filter" data-f="all">Архив<span class="n">${all.length-nHide}</span></button>
        <button class="chip ${filt==='pin'?'active':''}" data-action="board-filter" data-f="pin">${icon('pin',12)} Закреп<span class="n">${nPin}</span></button>
        <button class="chip ${filt==='hide'?'active':''}" data-action="board-filter" data-f="hide">${icon('eyeOff',12)} Скрытые<span class="n">${nHide}</span></button>
      </div>
      <select class="select" id="pb-type" aria-label="Тип медиа на доске" style="padding:7px 30px 7px 11px;font-size:13px">
        <option value="all" ${type==='all'?'selected':''}>Все типы</option>
        <option value="image" ${type==='image'?'selected':''}>Фото</option>
        <option value="art" ${type==='art'?'selected':''}>Рисованные арты</option>
        <option value="file" ${type==='file'?'selected':''}>Файлы</option>
      </select>
    </div>
    <div class="pb-body thin-scroll">${list.length?`<div class="pb-grid">${list.map(tileHTML).join('')}</div>`:`<div class="pb-empty">Здесь появятся фото и файлы<br>из этого диалога.<br><br>Закрепи важное — оно будет<br>всегда под рукой. Лишнее скрой:<br>оно останется в переписке.</div>`}</div>
    ${boardSel.size?`<div class="pb-bulk"><b>${boardSel.size}</b>
      <button class="btn btn-soft btn-sm" data-action="board-bulk" data-s="pin">${icon('pin',13)} Закрепить</button>
      <button class="btn btn-soft btn-sm" data-action="board-bulk" data-s="hide">${icon('eyeOff',13)} Скрыть</button>
      <button class="btn btn-soft btn-sm" data-action="board-bulk" data-s="">Вернуть</button>
      <button class="btn btn-primary btn-sm" data-action="board-bulk-clear">Готово</button></div>`:''}`;
  const qi=b.querySelector('#pb-q');
  if(qi) qi.addEventListener('input',debounce(()=>{
    prefs.boardQ=qi.value; LS.set(K.prefs,prefs); renderBoard();
    const n=document.getElementById('pb-q'); if(n){ n.focus(); n.selectionStart=n.selectionEnd=n.value.length; }
  },240));
  const ty=b.querySelector('#pb-type');
  if(ty) ty.addEventListener('change',()=>{ prefs.boardType=ty.value; LS.set(K.prefs,prefs); renderBoard(); });
  bindBoardDnD();
}
function bindBoardDnD(){
  const b=document.getElementById('pinboard'); if(!b) return;
  b.querySelectorAll('.pb-tile[draggable="true"]').forEach(el=>{
    el.addEventListener('dragstart',e=>{ boardDrag=el.dataset.mid; e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain',boardDrag); el.classList.add('dragging'); });
    el.addEventListener('dragend',()=>{ boardDrag=null; b.querySelectorAll('.pb-drop,.dragging').forEach(x=>x.classList.remove('pb-drop','dragging')); });
    el.addEventListener('dragover',e=>{ if(!boardDrag||boardDrag===el.dataset.mid) return; e.preventDefault(); el.classList.add('pb-drop'); });
    el.addEventListener('dragleave',()=>el.classList.remove('pb-drop'));
    el.addEventListener('drop',e=>{
      e.preventDefault(); el.classList.remove('pb-drop');
      const t=topicById(ui.topicId); if(!t||!boardDrag) return;
      const order=boardItems().filter(x=>x.st==='pin').sort((a,c)=>(a.o||0)-(c.o||0)).map(x=>x.m.id);
      const from=order.indexOf(boardDrag), to=order.indexOf(el.dataset.mid);
      if(from<0||to<0) return;
      order.splice(to,0,order.splice(from,1)[0]);
      t.pins=t.pins||{}; order.forEach((id,i)=>{ t.pins[id]={s:'pin',o:i}; });
      persist(); dbUpdateTopic(t); renderBoard(); play('pop');
    });
  });
}
function syncBoardToggle(){
  const btn=document.querySelector('[data-action="board-toggle"]'); if(!btn) return;
  const n=ui.topicId?boardItems().length:0;
  btn.classList.toggle('on',boardOpen());
  btn.innerHTML=icon('board',18)+(n?`<i class="bt-n">${n}</i>`:'');
}
function injectBoardToggle(){
  const top=document.querySelector('.thread-top'); if(!top) return;
  if(!top.querySelector('[data-action="board-toggle"]')){
    const anchor=top.querySelector('[data-action="topic-hub"]')||top.lastElementChild;
    const b=document.createElement('button'); b.className='icon-btn'; b.dataset.action='board-toggle'; b.title='Пинборд: фото и файлы этого диалога';
    if(anchor) top.insertBefore(b,anchor); else top.appendChild(b);
  }
  syncBoardToggle();
}
function mountBoard(){
  let b=document.getElementById('pinboard');
  if(ui.view!=='thread'){ if(b) b.remove(); const s0=document.getElementById('board-scrim'); if(s0) s0.classList.remove('show'); return; }
  if(!b){ b=document.createElement('aside'); b.id='pinboard'; b.className='pinboard thin-scroll'; b.setAttribute('aria-label','Пинборд медиа'); }
  const cols=document.querySelector('.thread-cols');
  const floating=!cols||isNarrowBoard();
  if(floating){ document.body.appendChild(b); b.classList.add('floating'); b.classList.toggle('show',boardOpen()); if(cols) cols.classList.remove('has-board'); }
  else { cols.appendChild(b); b.classList.remove('floating','show'); cols.classList.toggle('has-board',boardOpen()); }
  let s=document.getElementById('board-scrim');
  if(!s){ s=document.createElement('div'); s.id='board-scrim'; s.className='board-scrim';
    s.addEventListener('click',()=>{ setBoardOpen(false); mountBoard(); syncBoardToggle(); });
    document.body.appendChild(s); }
  s.classList.toggle('show', floating && boardOpen());
}
const _renderThreadBoard=renderThread;
renderThread=function(sb){ _renderThreadBoard(sb); if(ui.view!=='thread') return; injectBoardToggle(); mountBoard(); renderBoard(); };
const _renderReaderBoard=renderReaderPage;
renderReaderPage=function(t){
  _renderReaderBoard(t);
  document.querySelectorAll('.rp[data-id]').forEach(el=>{
    const m=msgById(el.dataset.id); if(!m||!isFileAtt(m.image)) return;
    const fig=el.querySelector('figure'); if(fig) fig.outerHTML=fileCardHTML(m);
  });
  injectBoardToggle(); mountBoard(); renderBoard();
};
const _renderListBoard=renderList;
renderList=function(sb){
  _renderListBoard(sb);
  document.querySelectorAll('.msg[data-id]').forEach(el=>{
    const m=msgById(el.dataset.id); if(!m||!isFileAtt(m.image)) return;
    const holder=el.querySelector('.msg-img,.art-img'); if(holder) holder.outerHTML=fileCardHTML(m);
  });
  renderBoard(); syncBoardToggle();
};
const _goGalleryBoard=goGallery;
goGallery=function(){ boardSel.clear(); boardAlbums.clear(); _goGalleryBoard(); mountBoard(); };
const _renderAttachBoard=renderAttach;
renderAttach=function(){
  _renderAttachBoard();
  if(!isFileAtt(ui.attach)) return;
  const slot=$('#attach-slot'), f=fileMeta(ui.attach)||{n:'файл',s:0};
  if(slot) slot.innerHTML=`<div class="attach-prev"><span class="ap-file">${icon('file',22)}</span>
    <span>${esc(f.n)} · ${esc(humanSize(f.s))}</span>
    <button class="mini-btn danger" data-action="attach-remove" title="Убрать">${icon('x',15)}</button></div>`;
  const btn=$('#send-btn'), ta=$('#composer-ta');
  if(btn&&ta) btn.disabled=!ta.value.trim()&&!hasAttach();
};
const _attachFileBoard=attachFile;
attachFile=async function(file){
  if(file && !String(file.type||'').startsWith('image/')){ await attachDoc(file); return; }
  await _attachFileBoard(file);
};
const _openMenuBoard=openMenu;
openMenu=function(anchor,items){
  if(anchor && anchor.dataset && anchor.dataset.action==='attach-menu'){
    items=items.concat([{icon:'paperclip',label:'Загрузить файл (до 2 МБ)',fn:()=>pickFile('*/*',attachDoc)}]);
  }
  _openMenuBoard(anchor,items);
};
const _msgToTextBoard=msgToText;
msgToText=function(m){
  let s=_msgToTextBoard(m);
  if(isFileAtt(m.image)){ const f=fileMeta(m.image)||{n:'файл'}; s=s.replace('[изображение]','[файл: '+f.n+']'); }
  return s;
};
const _cloudErrBoard=cloudErr;
cloudErr=function(error,ctx){
  const msg=String((error&&error.message)||'');
  if(/pins/i.test(msg) && /column|schema|cache/i.test(msg)){
    toast('В базе нет колонки pins — открой настройки, скопируй SQL и прогони его ещё раз.',{icon:'cloud',dur:9000}); play('error'); return;
  }
  _cloudErrBoard(error,ctx);
};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]'); if(!el) return;
  const a=el.dataset.action, id=el.dataset.id;
  if(a==='board-toggle'){ closeTopicSheet(); setBoardOpen(!boardOpen()); mountBoard(); renderBoard(); syncBoardToggle(); play('ui'); }
  else if(a==='board-close'){ setBoardOpen(false); mountBoard(); syncBoardToggle(); play('ui'); }
  else if(a==='board-filter'){ prefs.boardFilter=el.dataset.f; LS.set(K.prefs,prefs); renderBoard(); play('ui'); }
  else if(a==='board-album-toggle'){ if(boardAlbums.has(id)) boardAlbums.delete(id); else boardAlbums.add(id); renderBoard(); play('ui'); }
  else if(a==='board-pin'){ const t=topicById(ui.topicId); setPinState(id, pinState(t,id)==='pin'?'':'pin'); }
  else if(a==='board-hide'){ const t=topicById(ui.topicId); setPinState(id, pinState(t,id)==='hide'?'':'hide'); }
  else if(a==='board-jump'){ if(ui.reader){ ui.reader=false; renderThread(); setTimeout(()=>jumpToMsg(id),280); } else jumpToMsg(id); }
  else if(a==='board-sel'){ if(boardSel.has(id)) boardSel.delete(id); else boardSel.add(id); renderBoard(); play('ui'); }
  else if(a==='board-bulk'){
    const t=topicById(ui.topicId); if(!t) return;
    t.pins=t.pins||{}; let i=Date.now();
    boardSel.forEach(mid=>{ const s=el.dataset.s; if(!s) delete t.pins[mid]; else t.pins[mid]={s:s,o:i++}; });
    boardSel.clear(); persist(); dbUpdateTopic(t); renderBoard(); syncBoardToggle(); play('success');
  }
  else if(a==='board-bulk-clear'){ boardSel.clear(); renderBoard(); }
  else if(a==='file-dl'){ const m=msgById(id); if(m) downloadAtt(m); }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    const b=document.getElementById('pinboard');
    if(b && b.classList.contains('floating') && b.classList.contains('show')){ setBoardOpen(false); mountBoard(); syncBoardToggle(); }
  }
});
window.addEventListener('resize',debounce(()=>{ if(ui.view==='thread'){ mountBoard(); renderBoard(); syncBoardToggle(); } },220));
/* ---------- булавка прямо на сообщении ---------- */
const _msgHTMLPin=msgHTML;
msgHTML=function(m){
  let s=_msgHTMLPin(m);
  if(m && (m.image||m.body) && s.indexOf('<div class="msg-actions">')>=0){
    const t=topicById(m.topicId); const st=pinState(t,m.id);
    if(st==='pin') s=s.replace('<div class="msg ','<div class="msg is-pinned ');
    s=s.replace('<div class="msg-actions">','<div class="msg-actions">'+
      '<button class="mini-btn '+(st==='pin'?'on':'')+'" data-action="board-pin" data-id="'+m.id+'" title="'+(st==='pin'?'Открепить с пинборда':'Закрепить на пинборде')+'">'+icon('pin',15)+'</button>');
  }
  return s;
};
function syncPinButtons(id){
  const t=topicById(ui.topicId); const st=pinState(t,id);
  document.querySelectorAll('.msg-actions [data-action="board-pin"][data-id="'+id+'"]').forEach(b=>{
    b.classList.toggle('on', st==='pin');
    b.title = st==='pin'?'Открепить с пинборда':'Закрепить на пинборде';
  });
  document.querySelectorAll('.msg[data-id="'+id+'"]').forEach(el=>el.classList.toggle('is-pinned', st==='pin'));
}
const _setPinStatePin=setPinState;
setPinState=function(id,s){ _setPinStatePin(id,s); syncPinButtons(id); };
/* ---------- справка, горячие клавиши и выключатель снега ---------- */
Object.assign(IC,{
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 014.9.6c0 1.6-2.4 2-2.4 3.4"/><circle cx="12" cy="17" r="0.7" fill="currentColor"/>',
  keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>'
});
function openHelp(){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('help',18)} Шпаргалка и горячие клавиши</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll"><div class="help-grid">
      <div class="help-sec"><h5>${icon('board',15)} Альбомы</h5><p>Каждая карточка — фото-тема со своей перепиской. Карточки можно перетаскивать за уголок, сортировать, искать и прятать в архив. Кнопка «Виды» запоминает удобную раскладку одним нажатием.</p></div>
      <div class="help-sec"><h5>${icon('chat',15)} В диалоге</h5><p>Ответы — кнопка со стрелкой, сердечки — реакция, карандаш — правка (удалённое возвращается через «Вернуть»). Текст оформляется: выдели и нажми Ctrl+B / I / U или кнопки B I U S над полем ввода. Черновик не теряется, если уйти.</p></div>
      <div class="help-sec"><h5>${icon('board',15)} Пинборд</h5><p>Кнопка с рамкой в шапке диалога собирает все фото и файлы разговора сбоку. Булавка закрепляет важное наверху, глаз прячет лишнее (оно останется в переписке). Булавка есть и прямо на сообщении с фото.</p></div>
      <div class="help-sec"><h5>${icon('book',15)} Полотно</h5><p>«Закрыть диалог → в архив» превращает переписку в читаемый текст с буквицами, оглавлением и прогрессом. Глава ставится значком ⁋ у абзаца, кнопку «ИИ: главы» Суфлёр предложит разбивку сам. «Печать / PDF» отдаёт сцену файлом.</p></div>
      <div class="help-sec"><h5>${icon('spark',15)} Суфлёр</h5><p>Панель справа сверху помогает с репликами и поворотами: пресеты под полем ввода, галка «контекст темы» решает, отдавать ли модели переписку. Ответ можно вставить в черновик одной кнопкой.</p></div>
      <div class="help-sec"><h5>${icon('cloud',15)} Облако и копии</h5><p>При подключённом облаке всё долетает до подруги мгновенно, даже «печатает…». Без сети изменения копятся и уходят сами. Ночная копия раз в сутки снимает слепок архива, восстановить можно из настроек.</p></div>
      <div class="help-sec"><h5>${icon('keyboard',15)} Горячие клавиши</h5>
        <div class="kbd-grid">
          <span class="kbd">Ctrl + K</span><span>поиск по всему архиву</span>
          <span class="kbd">Ctrl + B / I / U</span><span>жирный / курсив / подчёркнутый</span>
          <span class="kbd">Ctrl + Shift + X</span><span>зачёркнутый</span>
          <span class="kbd">Ctrl + Enter</span><span>отправить сообщение или сохранить правку</span>
          <span class="kbd">Esc</span><span>закрыть окно, панель или правку</span>
          <span class="kbd">?</span><span>эта справка</span>
        </div>
      </div>
    </div></div>
    <div class="dlg-foot"><button class="btn btn-primary" data-close>Понятно</button></div>
  </div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
}
const _renderFooterHelp=renderFooter;
renderFooter=function(){
  _renderFooterHelp();
  const f=$('#footer');
  if(f&&!f.querySelector('[data-action="open-help"]')){
    const b=document.createElement('button'); b.dataset.action='open-help'; b.textContent='справка и горячие клавиши';
    f.appendChild(b);
  }
};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]'); if(!el) return;
  if(el.dataset.action==='open-help') openHelp();
});
document.addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase();
  if(e.key==='?' && tag!=='input' && tag!=='textarea' && !e.ctrlKey && !e.metaKey && !e.altKey){ e.preventDefault(); openHelp(); }
});

function snowEnabled(){ return prefs.snow!==false && isNYSeason(); }
const _initSnowHelp=initSnow;
initSnow=function(){
  if(!snowEnabled()){ const s=document.querySelector('.snowflakes'); if(s) s.remove(); return; }
  _initSnowHelp();
};
function toggleSnow(){
  prefs.snow = (prefs.snow===false);
  LS.set(K.prefs,prefs);
  const s=document.querySelector('.snowflakes'); if(s) s.remove();
  if(snowEnabled()) _initSnowHelp();
  renderDrawer();
  toast(prefs.snow?'Снег включён':'Снег выключен',{icon:'spark'});
}
const _renderDrawerHelp=renderDrawer;
renderDrawer=function(){
  _renderDrawerHelp();
  const seg=document.querySelector('#theme-seg'); if(!seg) return;
  if(!seg.parentNode.querySelector('#snow-sw')){
    const row=document.createElement('div'); row.className='switch-row'; row.style.marginTop='12px';
    row.innerHTML=`<span>Новогодний снег</span><button class="switch ${prefs.snow!==false?'on':''}" id="snow-sw" role="switch" aria-checked="${prefs.snow!==false}"></button>`;
    seg.parentNode.appendChild(row);
    row.querySelector('#snow-sw').addEventListener('click',toggleSnow);
  }
  if(!document.getElementById('hdr-sound-sw')){
    const box=document.createElement('div'); box.style.marginTop='12px';
    box.innerHTML='<div class="switch-row"><span>Звук интерфейса</span><button class="switch" id="hdr-sound-sw" role="switch"></button></div>'+
      '<div class="switch-row" style="margin-top:10px"><span>Тёмная тема</span><button class="switch" id="hdr-theme-sw" role="switch"></button></div>';
    seg.parentNode.appendChild(box);
    const sync=()=>{
      const p=window.__hdr||hdrPick();
      const s=document.getElementById('hdr-sound-sw'), th=document.getElementById('hdr-theme-sw');
      if(s){ const on=!!(p.sound&&p.sound.classList.contains('on')); s.classList.toggle('on',on); s.setAttribute('aria-checked',String(on)); }
      if(th){ const d=(document.documentElement.getAttribute('data-theme')||prefs.theme||'')==='dark'; th.classList.toggle('on',d); th.setAttribute('aria-checked',String(d)); }
    };
    box.querySelector('#hdr-sound-sw').addEventListener('click',()=>{ const p=window.__hdr||hdrPick(); if(p.sound) p.sound.click(); setTimeout(sync,60); });
    box.querySelector('#hdr-theme-sw').addEventListener('click',()=>{
      const p=window.__hdr||hdrPick(); if(!p.theme) return;
      const dark=()=> (document.documentElement.getAttribute('data-theme')||prefs.theme||'')==='dark';
      const want=!dark(); let n=0; while(n<3&&dark()!==want){ p.theme.click(); n++; }
      setTimeout(sync,60);
    });
    sync();
  }
};
/* ---------- спойлеры и воспоминания ---------- */
Object.assign(IC,{
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shuffle:'<path d="M16 3h5v5"/><path d="M4 20L21 3"/><path d="M21 16v5h-5"/><path d="M15 15l6 6"/><path d="M4 4l5 5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'
});
const _mdLiteSpo=mdLite;
mdLite=function(h){
  return _mdLiteSpo(h).replace(/\|\|([\s\S]+?)\|\|/g,'<span class="spoiler" data-spoiler title="Спойлер — нажми, чтобы открыть">$1</span>');
};
FMT_MARKS.spoiler='||';
const _fmtBarSpo=fmtBarHTML;
fmtBarHTML=function(t){
  return _fmtBarSpo(t).replace('</div>',
    '<button class="fmt-btn sp" data-fmt="spoiler" data-target="'+t+'" title="Спойлер — скроет текст до нажатия">'+icon('eyeOff',14)+'</button></div>');
};

function memCard(m){
  const t=topicById(m.topicId), p=P(m.author);
  return `<div class="mem-card">
    <div class="mem-top"><b>${esc(t?t.title:'Без темы')}</b><small>${esc(p.emoji)} ${esc(p.name)} · ${stamp(m.ts)}</small></div>
    <div class="mem-body">${esc(oneLine(m.body||(m.image?'[изображение]':''),220))}</div>
    <div class="mem-acts"><button class="btn btn-soft btn-sm" data-action="mem-open" data-id="${esc(m.topicId)}" data-mid="${esc(m.id)}">${icon('reply',14)} Открыть</button></div>
  </div>`;
}
function memPool(){ return state.messages.filter(m=>m.body||m.image); }
function memRandom(){
  const pool=memPool(); if(!pool.length) return '<div class="d-note">В архиве пока пусто.</div>';
  return memCard(pool[Math.floor(Math.random()*pool.length)]);
}
function memOnThisDay(){
  const now=new Date(), key=now.getMonth()+'-'+now.getDate();
  const pool=memPool().filter(m=>{ const d=new Date(m.ts); return (d.getMonth()+'-'+d.getDate())===key && d.getFullYear()<now.getFullYear(); });
  if(!pool.length) return '<div class="d-note">В прошлые годы в этот день записей не было. Зато сегодня можно создать первую 🫖</div>';
  return pool.sort((a,b)=>b.ts-a.ts).slice(0,8).map(memCard).join('');
}
function memToDate(val){
  if(!val) return '<div class="d-note">Выбери дату — покажу первые сообщения не раньше неё.</div>';
  const target=new Date(val+'T00:00:00').getTime();
  if(isNaN(target)) return '<div class="d-note warn">Не понимаю дату.</div>';
  const pool=memPool().filter(m=>m.ts>=target).sort((a,b)=>a.ts-b.ts);
  if(!pool.length) return '<div class="d-note warn">После этой даты записей нет.</div>';
  return pool.slice(0,8).map(memCard).join('');
}
function openMemory(tab){
  tab=tab||'random';
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('clock',18)} Воспоминания</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="cover-tabs" id="mem-tabs">
        <button data-mt="random" class="${tab==='random'?'on':''}">${icon('shuffle',14)} Случайное</button>
        <button data-mt="day" class="${tab==='day'?'on':''}">${icon('clock',14)} В этот день</button>
        <button data-mt="date" class="${tab==='date'?'on':''}">${icon('calendar',14)} К дате</button>
      </div>
      <div id="mem-date-slot" style="${tab==='date'?'':'display:none;'}margin-bottom:10px"><input type="date" class="input" id="mem-date"></div>
      <div id="mem-out"></div>
    </div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Закрыть</button><button class="btn btn-primary" id="mem-again">${icon('refresh',15)} Ещё</button></div>
  </div></div>`;
  const draw=()=>{
    const out=$('#mem-out'); if(!out) return;
    if(tab==='random') out.innerHTML=memRandom();
    else if(tab==='day') out.innerHTML=memOnThisDay();
    else out.innerHTML=memToDate(($('#mem-date')||{}).value);
  };
  root.querySelectorAll('[data-mt]').forEach(b=>b.addEventListener('click',()=>openMemory(b.dataset.mt)));
  const d=$('#mem-date'); if(d) d.addEventListener('change',draw);
  $('#mem-again').addEventListener('click',draw);
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
  draw();
}
document.addEventListener('click',e=>{
  const sp=e.target.closest('[data-spoiler]');
  if(sp){ e.stopPropagation(); sp.classList.toggle('open'); return; }
  const el=e.target.closest('[data-action]'); if(!el) return;
  if(el.dataset.action==='open-memory') openMemory('random');
  else if(el.dataset.action==='mem-open'){ const id=el.dataset.id, mid=el.dataset.mid; closeModal(); openTopic(id,{thread:true}); setTimeout(()=>jumpToMsg(mid),300); }
});
/* ---------- Шторка вкладок темы ---------- */
function openTopicHub(){
  let s=document.getElementById('topic-sheet'), sc=document.getElementById('sheet-scrim');
  if(!s){ sc=document.createElement('div'); sc.id='sheet-scrim'; sc.className='sheet-scrim'; document.body.appendChild(sc);
    s=document.createElement('div'); s.id='topic-sheet'; s.className='sheet thin-scroll'; s.setAttribute('role','dialog'); s.setAttribute('aria-modal','true'); s.setAttribute('aria-label','Меню темы'); document.body.appendChild(s);
    sc.addEventListener('click',closeTopicSheet); }
  const t=topicById(ui.topicId); if(!t) return;
  const mm=topicMsgs(t.id);
  const cards=(t.notes||[]).length;
  const stage=t.stage==='fic'?'текст':t.stage==='idea'?'идея':'';
  const pin=typeof boardItems==='function'?boardItems().length:0;
  const isOpen=typeof boardOpen==='function'&&boardOpen();
  s.innerHTML=`<div class="hub-head">
      <div class="hub-cover">${coverHTML(t.cover)}</div>
      <div class="hub-head-txt">
        <div class="hub-title">${esc(t.title)}</div>
        <div class="hub-meta">${stage?`<span class="hub-stage ${t.stage==='fic'?'fic':''}">${stage}</span> · `:''}${fmt(mm.length)} сообщений${cards?` · ${fmt(cards)} карточек`:''}</div>
      </div>
      <button class="btn btn-soft btn-sm hub-edit" data-action="edit-topic" data-id="${esc(t.id)}" aria-label="Изменить тему: название, обложка, описание">${icon('edit',15)} Изменить</button>
      <button class="icon-btn hub-close" data-action="hub-close" aria-label="Закрыть меню">${icon('x',18)}</button>
    </div>
    <div class="hub-section">Материалы</div>
    <button class="hub-row ${isOpen?'on':''}" data-action="board-toggle">${icon('board',18)}<span class="hub-row-txt"><b>Пинборд</b><small>${pin} фото и файлов</small></span><span class="hub-badge">${pin}</span><span class="hub-chev">›</span></button>
    <button class="hub-row" data-action="notes-open">${icon('edit',18)}<span class="hub-row-txt"><b>Доска идей</b><small>${cards} карточек</small></span><span class="hub-chev">›</span></button>
    <button class="hub-row" data-action="open-canon">${icon('shield',18)}<span class="hub-row-txt"><b>Канон</b><small>правила и состав</small></span><span class="hub-chev">›</span></button>
    <button class="hub-row" data-action="thread-search">${icon('search',18)}<span class="hub-row-txt"><b>Поиск по теме</b><small>по сообщениям</small></span><span class="hub-chev">›</span></button>
    <button class="hub-row" data-action="toggle-select">${icon('check',18)}<span class="hub-row-txt"><b>Выбрать сообщения</b><small>для экспорта или удаления</small></span><span class="hub-chev">›</span></button>
    ${t.bot?`<button class="hub-row" data-action="work-help">${icon('chat',18)}<span class="hub-row-txt"><b>Как это работает</b><small>подсказки рабочего чата</small></span><span class="hub-chev">›</span></button>
    <button class="hub-row" data-action="work-list">${icon('image',18)}<span class="hub-row-txt"><b>Список стикеров</b><small>что можно отправить</small></span><span class="hub-chev">›</span></button>`
    :`<button class="hub-row" data-action="open-import">${icon('upload',18)}<span class="hub-row-txt"><b>Импорт переписки ВК</b><small>загрузить старую переписку</small></span><span class="hub-chev">›</span></button>`}
    <div class="hub-section">Переписка</div>
    <button class="hub-row" data-action="toggle-reader">${icon('book',18)}<span class="hub-row-txt"><b>${ui.reader?'Вернуться в чат':'Читать как полотно'}</b><small>${ui.reader?'обычный чат':'режим чтения'}</small></span><span class="hub-switch ${ui.reader?'on':''}"></span></button>
    <div class="hub-row hub-stage-row">${icon('sliders',18)}<span class="hub-row-txt"><b>Этап</b><small>идея — сначала доска, текст — читаем</small></span><div class="hub-seg"><button class="${t.stage!='fic'?'on':''}" data-action="stage-set" data-stage="idea">Идея</button><button class="${t.stage==='fic'?'on':''}" data-action="stage-set" data-stage="fic">Текст</button></div></div>
    <button class="hub-row" data-action="hub-export">${icon('download',18)}<span class="hub-row-txt"><b>Экспорт</b><small>TXT или JSON</small></span><span class="hub-chev">›</span></button>
    <div class="hub-section">Архив и опасное</div>
    ${typeof freezeHubRowsHTML==='function'?freezeHubRowsHTML(t.id):''}
    <button class="hub-row" data-action="${esc(t.status==='archived'?'reopen-topic':'close-topic')}">${icon(t.status==='archived'?'unlock':'archive',18)}<span class="hub-row-txt"><b>${t.status==='archived'?'Вернуть в работу':'В архив'}</b><small>${t.status==='archived'?'тема снова в работе':'можно вернуть'}</small></span><span class="hub-chev">›</span></button>
    <button class="hub-row danger" data-action="delete-topic" data-id="${esc(t.id)}">${icon('trash',18)}<span class="hub-row-txt"><b>Удалить тему</b><small>без возможности вернуть</small></span><span class="hub-chev">›</span></button>`;
  s.classList.add('show'); sc.classList.add('show');
  const focus=s.querySelector('[data-action="hub-close"]'); if(focus) setTimeout(()=>focus.focus(),50);
}
function closeTopicSheet(){ const s=document.getElementById('topic-sheet'), sc=document.getElementById('sheet-scrim'); if(s)s.classList.remove('show'); if(sc)sc.classList.remove('show'); }
/* ---------- Плавающий якорь прокрутки: перетаскивание + развёртывание ---------- */
const JUMP_KEY='tea4two.jumpPos';
function mountJumpNav(){
  let anchor=document.getElementById('jump-anchor');
  const up=document.getElementById('jump-arrow-up');
  const down=document.getElementById('jump-arrow-down');
  if(anchor){ anchor.remove(); }
  if(up) up.remove();
  if(down) down.remove();
  if(ui.view!=='thread') return;

  anchor=document.createElement('button');
  anchor.id='jump-anchor'; anchor.className='jump-anchor';
  anchor.innerHTML=icon('up',14)+icon('down',14);
  anchor.title='Зажми и перетащи · тапни — развернуть стрелки';
  document.body.appendChild(anchor);

  const upEl=document.createElement('button');
  upEl.id='jump-arrow-up'; upEl.className='jump-arrow up';
  upEl.innerHTML=icon('up',16); upEl.title='В самый верх';
  document.body.appendChild(upEl);

  const downEl=document.createElement('button');
  downEl.id='jump-arrow-down'; downEl.className='jump-arrow down';
  downEl.innerHTML=icon('down',16); downEl.title='В самый низ';
  document.body.appendChild(downEl);

  // --- позиция (в процентах, чтобы пережить поворот экрана) ---
  const saved=LS.get(JUMP_KEY,{x:92,y:55});
  const place=(xPct,yPct)=>{
    const w=innerWidth, h=innerHeight;
    const x=Math.max(8,Math.min(w-52, w*xPct/100-22));
    const y=Math.max(80,Math.min(h-60, h*yPct/100-22));
    anchor.style.left=x+'px'; anchor.style.top=y+'px';
    upEl.style.left=x+'px';   upEl.style.top=(y-54)+'px';
    downEl.style.left=x+'px'; downEl.style.top=(y+54)+'px';
  };
  place(saved.x,saved.y);

  // --- перетаскивание vs тап ---
  let dragging=false, moved=false, sx=0, sy=0, ox=0, oy=0;
  anchor.addEventListener('pointerdown',e=>{
    dragging=true; moved=false;
    sx=e.clientX; sy=e.clientY;
    const r=anchor.getBoundingClientRect();
    ox=r.left; oy=r.top;
    anchor.setPointerCapture(e.pointerId);
  });
  anchor.addEventListener('pointermove',e=>{
    if(!dragging) return;
    const dx=e.clientX-sx, dy=e.clientY-sy;
    if(!moved && Math.hypot(dx,dy)>6){ moved=true; anchor.classList.add('dragging'); }
    if(moved){
      const nx=Math.max(8,Math.min(innerWidth-52, ox+dx));
      const ny=Math.max(80,Math.min(innerHeight-60, oy+dy));
      anchor.style.left=nx+'px'; anchor.style.top=ny+'px';
      upEl.style.left=nx+'px';   upEl.style.top=(ny-54)+'px';
      downEl.style.left=nx+'px'; downEl.style.top=(ny+54)+'px';
    }
  });
  const endDrag=e=>{
    if(!dragging) return;
    dragging=false; anchor.classList.remove('dragging');
    if(moved){
      const r=anchor.getBoundingClientRect();
      LS.set(JUMP_KEY,{x:(r.left+22)/innerWidth*100, y:(r.top+22)/innerHeight*100});
      e.preventDefault();
    }
  };
  anchor.addEventListener('pointerup',endDrag);
  anchor.addEventListener('pointercancel',endDrag);

  // --- тап = toggle / сворачивание ---
  anchor.addEventListener('click',e=>{
    if(moved) return;
    anchor.classList.toggle('expanded');
  });
  const collapse=()=>anchor.classList.remove('expanded');
  [upEl,downEl].forEach(el=>el.addEventListener('click',collapse));
  document.addEventListener('click',e=>{
    if(!anchor.contains(e.target) && !upEl.contains(e.target) && !downEl.contains(e.target)) collapse();
  });

  // --- действия стрелок (с тем же «Вернуться») ---
  upEl.addEventListener('click',()=>{
    const from=scrollY;
    window.scrollTo({top:0,behavior:'smooth'});
    toast('В начало',{icon:'up',dur:4000,action:{label:'Вернуться',fn:()=>window.scrollTo({top:from,behavior:'smooth'})}});
  });
  downEl.addEventListener('click',()=>{
    const from=scrollY;
    window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'});
    toast('В конец',{icon:'down',dur:4000,action:{label:'Вернуться',fn:()=>window.scrollTo({top:from,behavior:'smooth'})}});
  });

  // --- переадресация поворота экрана ---
  window.addEventListener('resize',debounce(()=>{ place(saved.x,saved.y); },120));
}
/* ---------- закладка чтения v2: якорь по символу, не по пикселям ---------- */
const RP_LINE=140;
let rpLock=0;
function rpTextHost(el){ return ui.reader ? el : (el.querySelector('.bubble')||el); }
function rpCharOf(host,node,off){
  const w=document.createTreeWalker(host,NodeFilter.SHOW_TEXT); let n,sum=0;
  while((n=w.nextNode())){ if(n===node) return sum+off; sum+=n.nodeValue.length; }
  return sum;
}
function rpNodeAt(host,char){
  const w=document.createTreeWalker(host,NodeFilter.SHOW_TEXT); let n,sum=0;
  while((n=w.nextNode())){ const len=n.nodeValue.length; if(char<=sum+len) return {node:n,off:Math.max(0,Math.min(len,char-sum))}; sum+=len; }
  return null;
}
function readPosNow(){
  const tid=ui.topicId; if(!tid||ui.view!=='thread') return;
  if(rpLock>Date.now()) return;
  const sel=ui.reader?'.rp[data-id]':'.msg[data-id]';
  let host=null;
  document.querySelectorAll(sel).forEach(el=>{ const r=el.getBoundingClientRect(); if(r.top<=RP_LINE) host=el; });
  if(!host) return;
  const th=rpTextHost(host);
  let char=0, node=null, off=0;
  const x=Math.max(24,Math.min(innerWidth-24,innerWidth/2));
  if(document.caretRangeFromPoint){ const r=document.caretRangeFromPoint(x,RP_LINE); if(r&&th.contains(r.startContainer)){ node=r.startContainer; off=r.startOffset; } }
  else if(document.caretPositionFromPoint){ const p=document.caretPositionFromPoint(x,RP_LINE); if(p&&th.contains(p.offsetNode)){ node=p.offsetNode; off=p.offset; } }
  if(node) char=rpCharOf(th,node,off);
  prefs.readPos[tid]={msg:host.dataset.id,char,y:Math.round(scrollY),view:ui.reader?'reader':'thread',ts:Date.now()};
  LS.set(K.prefs,prefs);
}
const readPosSave=debounce(()=>{ if(rpLock>Date.now()) return; readPosNow(); },400);
window.addEventListener('scroll',readPosSave,{passive:true});
function readPosRestore(t){
  if(!t) return false;
  if(ui.threadEntry && ui.threadEntry.topicId===t.id) return false;
  const rp=prefs.readPos[t.id]; if(!rp||!rp.msg) return false;
  rpLock=Date.now()+1200;
  const apply=()=>{
    const el=document.querySelector((ui.reader?'.rp[data-id="':'.msg[data-id="')+rp.msg+'"]');
    if(!el){ window.scrollTo(0,rp.y||0); return; }
    const th=rpTextHost(el);
    const target=(rp.char!=null)?rpNodeAt(th,rp.char):null;
    let top=null;
    if(target){
      const range=document.createRange(); range.setStart(target.node,target.off); range.collapse(true);
      let rect=range.getBoundingClientRect();
      if(!rect||(rect.top===0&&rect.height===0)){ const r2=document.createRange(); r2.selectNodeContents(target.node); rect=r2.getBoundingClientRect(); }
      if(rect) top=rect.top;
    }
    if(top==null) top=el.getBoundingClientRect().top;
    window.scrollTo(0,Math.max(0,scrollY+top-RP_LINE-6));
  };
  requestAnimationFrame(apply);
  let n=0;
  const reassert=()=>{ if(++n>6||Date.now()>rpLock+4000) return; rpLock=Date.now()+300; apply(); };
  document.querySelectorAll('.msg img,.rp img').forEach(im=>{ if(!im.complete) im.addEventListener('load',reassert,{once:true}); });
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(reassert);
  setTimeout(reassert,600);
  return true;
}
const _renderThreadPos=renderThread;
renderThread=function(sb){ _renderThreadPos(sb); if(ui.view==='thread'&&!ui.reader) readPosRestore(topicById(ui.topicId)); };
const _renderReaderPos=renderReaderPage;
renderReaderPage=function(t){ _renderReaderPos(t); if(ui.view==='thread'&&ui.reader) readPosRestore(t); };
/* ---------- Полноэкранная правка на телефоне + поиск внутри правки ---------- */
const isPhone=()=>window.innerWidth<=760;
let efState=null, efFit=null;
/* Считаем совпадения молча: ввод в поиске не должен дёргать ни фокус, ни текст. */
function efBuild(q){
  const ta=$('#ef-ta'); if(!ta||!efState) return;
  efState.matches=[]; efState.idx=0;
  const s=String(q||'').toLowerCase(), v=ta.value.toLowerCase();
  if(s){ let i=v.indexOf(s); while(i>=0&&efState.matches.length<500){ efState.matches.push(i); i=v.indexOf(s,i+1); } }
  efPaint();
}
function efPaint(){
  const c=$('#ef-count'); if(!c||!efState) return;
  const q=$('#ef-q');
  c.textContent = efState.matches.length
    ? `${Math.min(efState.idx+1,efState.matches.length)} из ${efState.matches.length}`
    : (q && q.value ? 'нет совпадений' : '');
}
function efJump(d,abs){
  const ta=$('#ef-ta'), q=$('#ef-q'); if(!ta||!efState||!efState.matches.length) return;
  const len=(q&&q.value?q.value.length:1);
  efState.idx=abs?0:(efState.idx+d+efState.matches.length)%efState.matches.length;
  const pos=efState.matches[efState.idx];
  const wasInText = document.activeElement === ta;
  ta.setSelectionRange(pos,pos+len);
  if(wasInText) ta.focus();
  const lh=parseFloat(getComputedStyle(ta).lineHeight)||24;
  const line=(ta.value.slice(0,pos).match(/\n/g)||[]).length;
  ta.scrollTop=Math.max(0,line*lh-ta.clientHeight/2);
  efPaint();
}
function efClick(e){
  const b=e.target.closest('[data-ef]'); if(!b) return;
  const a=b.dataset.ef, ta=$('#ef-ta');
  if(a==='close'||a==='cancel'){ efClose(false); }
  else if(a==='prev'){ efJump(-1); }
  else if(a==='next'){ efJump(1); }
  else if(a==='save'){
    const m=msgById(efState?efState.id:null); if(!m) return;
    const body=ta.value.trim();
    if(!body&&!m.image){ toast('Пустое сообщение можно удалить, а не сохранять 🙂',{icon:'edit'}); return; }
    m.body=body; m.editedAt=Date.now();
    efClose(false);
    persist(); dbUpdateMsg(m); renderList(); play('send');
    toast('Сообщение изменено',{icon:'edit'});
  }
}
function efClose(keep){
  if(!keep){ delete prefs.editFull; LS.set(K.prefs,prefs); }
  $('#modal-root').innerHTML='';
  if(efFit&&window.visualViewport) window.visualViewport.removeEventListener('resize',efFit);
  efFit=null; efState=null;
}
/* ---------- Хранитель канона: правила мира и состав ---------- */
function canonOf(t){ t.canon=t.canon||{}; t.canon.rules=t.canon.rules||[]; t.canon.cast=t.canon.cast||[]; t.canon.violations=t.canon.violations||[]; return t.canon; }
function openCanon(tab, editId){
  tab=tab||'rules';
  const t=topicById(ui.topicId); if(!t) return;
  const c=canonOf(t);
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide"><div class="dlg-head"><h3>${icon('shield',18)} Канон: ${esc(t.title)}</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="cover-tabs" id="cn-tabs">
        <button data-cn-tab="rules" class="${tab==='rules'?'on':''}">${icon('book',14)} Правила мира</button>
        <button data-cn-tab="cast" class="${tab==='cast'?'on':''}">${icon('chat',14)} Кто участвует</button>
        <button data-cn-tab="violations" class="${tab==='violations'?'on':''}">${icon('warning',14)} Нарушения <span style="background:var(--amber);color:#fff;border-radius:999px;padding:1px 7px;font-size:11px;margin-left:4px">${c.violations.filter(v=>v.state==='pending').length}</span></button>
      </div>
      <div id="cn-list"></div>
      <div id="cn-form" style="margin-top:14px"></div>
    </div>
    <div class="dlg-foot"><button class="btn btn-primary" data-close>Готово</button></div></div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
  root.querySelectorAll('[data-cn-tab]').forEach(b=>b.addEventListener('click',()=>openCanon(b.dataset.cnTab)));
  const drawList=()=>{
    const box=$('#cn-list');
    if(tab==='rules'){
      box.innerHTML=c.rules.length?c.rules.map(r=>`<div class="cn-row"><div class="cn-txt">${esc(r.text)}<small>${esc(r.by)} · ${dateShort(r.ts)}</small></div>
        <div class="cn-acts"><button class="mini-btn" data-action="canon-rule-edit" data-id="${esc(r.id)}" title="Править">${icon('edit',14)}</button><button class="mini-btn danger" data-action="canon-rule-del" data-id="${esc(r.id)}" title="Удалить">${icon('trash',14)}</button></div></div>`).join('')
        :'<div class="d-note">Правил пока нет. Добавь первое ниже — например: «Коко не говорит по-человечески» или «действие происходит только в Питере».</div>';
    } else {
      box.innerHTML=c.cast.length?c.cast.map(p=>`<div class="cn-row"><div class="cn-txt"><b>${esc(p.name)}</b>${p.role?` — ${esc(p.role)}`:''}${p.notes?`<small>${esc(p.notes)}</small>`:''}</div>
        <div class="cn-acts"><button class="mini-btn" data-action="canon-cast-edit" data-id="${esc(p.id)}" title="Править">${icon('edit',14)}</button><button class="mini-btn danger" data-action="canon-cast-del" data-id="${esc(p.id)}" title="Убрать">${icon('trash',14)}</button></div></div>`).join('')
        :'<div class="d-note">Состав пуст. Добавь персонажей: имя, роль, пара слов о характере.</div>';
    }
  };
  const drawForm=()=>{
    const box=$('#cn-form');
    const er=tab==='rules'?c.rules.find(x=>x.id===editId):null;
    const ec=tab==='cast'?c.cast.find(x=>x.id===editId):null;
    if(tab==='rules'){
      box.innerHTML=`<div class="field"><label>${er?'Правило':'Новое правило'}</label><textarea class="textarea" id="cn-rule-ta" rows="2" placeholder="Например: магия в этом мире работает только ночью">${er?esc(er.text):''}</textarea></div>
        <button class="btn btn-primary btn-sm" id="cn-rule-save">${icon('check',14)} ${er?'Сохранить':'Добавить правило'}</button>`;
      $('#cn-rule-save').addEventListener('click',()=>{
        const v=$('#cn-rule-ta').value.trim(); if(!v){ play('error'); return; }
        if(er){ er.text=v; } else { c.rules.push({id:uuid(),text:v,by:P(identity||'a').name,ts:Date.now()}); }
        persist(); dbUpdateTopic(t); openCanon('rules'); play('success');
      });
    } else {
      box.innerHTML=`<div class="field"><label>Имя</label><input class="input" id="cn-cast-name" value="${ec?esc(ec.name):''}" placeholder="Имя персонажа"></div>
        <div class="field"><label>Роль</label><input class="input" id="cn-cast-role" value="${ec?esc(ec.role||''):''}" placeholder="Кем является в истории"></div>
        <div class="field"><label>Заметки</label><textarea class="textarea" id="cn-cast-notes" rows="2" placeholder="Характер, речи, табу">${ec?esc(ec.notes||''):''}</textarea></div>
        <button class="btn btn-primary btn-sm" id="cn-cast-save">${icon('check',14)} ${ec?'Сохранить':'Добавить в состав'}</button>`;
      $('#cn-cast-save').addEventListener('click',()=>{
        const n=$('#cn-cast-name').value.trim(); if(!n){ play('error'); return; }
        const r=$('#cn-cast-role').value.trim(), no=$('#cn-cast-notes').value.trim();
        if(ec){ ec.name=n; ec.role=r; ec.notes=no; } else { c.cast.push({id:uuid(),name:n,role:r,notes:no}); }
        persist(); dbUpdateTopic(t); openCanon('cast'); play('success');
      });
    }
  };
  drawList(); drawForm();
  // --- кнопка «Проверить канон сейчас» ---
  const checkBtn=document.createElement('button');
  checkBtn.className='btn btn-soft btn-sm'; checkBtn.style.marginTop='12px';
  checkBtn.innerHTML=icon('warning',14)+' Проверить все сообщения';
  checkBtn.addEventListener('click',async()=>{
    const mm=topicMsgs(t.id);
    toast(`Хранитель проверяет ${mm.length} сообщений…`,{icon:'warning'});
    for(const m of mm) await checkCanon(m);
    toast('Проверка завершена',{icon:'check'});
    openCanon('violations');
  });
  root.querySelector('.dlg-body').appendChild(checkBtn);
    // --- вкладка нарушений ---
  const drawViolations=()=>{
    const box=$('#cn-list');
    const pending=c.violations.filter(v=>v.state==='pending');
    box.innerHTML=pending.length?pending.map(v=>{
      const m=msgById(v.msgId); const rule=c.rules.find(r=>r.id===v.ruleId);
      return `<div class="cn-viol-row">
        <div class="cn-viol-txt"><b>Сообщение:</b> ${esc(m?m.body:'(удалено)')}</div>
        <div class="cn-viol-txt" style="margin-top:6px"><b>Нарушает правило:</b> ${rule?esc(rule.text):'(правило удалено)'}</div>
        <div class="cn-viol-txt" style="margin-top:4px;font-size:12px">${esc(v.text)}</div>
        <div class="cn-viol-acts">
          <button class="btn btn-soft btn-sm" data-action="canon-v-keep" data-id="${esc(v.id)}">Подтвердить</button>
          <button class="btn btn-soft btn-sm" data-action="canon-v-dismiss" data-id="${esc(v.id)}">Отклонить</button>
        </div>
      </div>`;
    }).join(''):'<div class="d-note">Нарушений пока нет. Хранитель проверит новые сообщения автоматически.</div>';
  };
  if(tab==='violations') drawViolations();
} 
/* ---------- Автопроверка канона через Суфлёра ---------- */
async function checkCanon(msg){
  if(!msg||!msg.body) return;
  const t=topicById(msg.topicId); if(!t) return;
  const c=canonOf(t);
  if(!c.rules.length) return;
  if(!prConfigured()) return;
  if(AI.busy) return;
  const rules=c.rules.map(r=>`- ${r.text}`).join('\n');
  const cast=c.cast.length?`\nСостав:\n${c.cast.map(p=>`- ${p.name}${p.role?` (${p.role})`:''}${p.notes?`: ${p.notes}`:''}`).join('\n')}`:'';
  const prompt=`Проверь сообщение на соответствие канону.\n\nПравила мира:\n${rules}${cast}\n\nСообщение:\n${msg.body}\n\nЕсли есть нарушения, верни JSON-массив: [{"ruleIndex":0,"text":"краткое объяснение"}]. ruleIndex — номер правила (с 0). Если нарушений нет, верни пустой массив [].`;
  const msgs=[{role:'system',content:'Ты — Хранитель канона. Проверяешь сообщения на противоречия правилам мира. Отвечай только JSON.'},{role:'user',content:prompt}];
  let acc=''; AI.abort=new AbortController();
  try{
    if(AI.cfg.provider==='ollama') await prOllama(msgs,c=>acc+=c); else await prAPI(msgs,c=>acc+=c);
    const raw=acc.replace(/```json|```/g,''); const a=raw.indexOf('['), b=raw.lastIndexOf(']');
    if(a<0||b<a) return;
    const violations=JSON.parse(raw.slice(a,b+1));
    if(!Array.isArray(violations)) return;
    violations.forEach(v=>{
      if(typeof v.ruleIndex==='number' && v.ruleIndex>=0 && v.ruleIndex<c.rules.length){
        c.violations.push({id:uuid(),msgId:msg.id,ruleId:c.rules[v.ruleIndex].id,text:v.text||'',state:'pending',ts:Date.now()});
      }
    });
    persist(); dbUpdateTopic(t);
    if(violations.length) toast(`Хранитель нашёл ${violations.length} нарушений`,{icon:'warning',dur:5000});
  }catch(e){}
  finally{ AI.abort=null; }
}
/* ---------- Полноэкранный композер ---------- */
function openComposeFull(){
  const ta0 = $('#composer-ta'); if(!ta0) return;
  const root = $('#modal-root');
  root.innerHTML = `<div class="compose-full" id="compose-full">
    <div class="cf-head">
      <button class="icon-btn" data-cf="close" title="Свернуть">${icon('x',18)}</button>
      <span class="cf-title">Новое сообщение</span>
    </div>
<textarea class="cf-ta thin-scroll" id="cf-ta" placeholder="**жирный**, *курсив*, ||спойлер||">${esc(ta0.value)}</textarea>
    <div class="cf-tools" id="cf-tools">
      ${fmtBarHTML('cf-ta')}
      <button class="icon-btn" data-cf="attach" title="Прикрепить">${icon('image',18)}</button>
    </div>
    <div class="cf-foot">
      <button class="icon-btn" data-cf="toggle-tools" title="Инструменты">${icon('plus',18)}</button>
      <span style="flex:1"></span>
      <button class="btn btn-primary btn-sm" data-cf="send">${icon('send',14)} Отправить</button>
    </div>
  </div>`;
  const ta = $('#cf-ta');
  ta.focus();
  const sync = () => { ta0.value = ta.value; composerInput(); };
  ta.addEventListener('input', debounce(sync, 300));
  root.onclick = (e) => {
    const b = e.target.closest('[data-cf]'); if(!b) return;
    const a = b.dataset.cf;
    if(a==='close'){ sync(); root.innerHTML=''; }
    else if(a==='toggle-tools'){ $('#cf-tools').classList.toggle('show'); }
    else if(a==='send'){ sync(); root.innerHTML=''; sendMessage(); }
    else if(a==='attach'){
      pickFiles('image/*', async files => {
        await attachFiles(files);
        sync(); root.innerHTML='';
        toast('Фото прикреплены', {icon:'image'});
      });
    }
  };
}
/* ---------- Долгий тап по картинке пинборда ---------- */
let longPressTimer=null;
document.addEventListener('touchstart', e=>{
  const tile=e.target.closest('.pb-tile'); if(!tile) return;
  longPressTimer=setTimeout(()=>{
    const mid=tile.dataset.mid; const m=msgById(mid); if(!m) return;
    const p=P(m.author);
    const info=document.createElement('div');
    info.className='pb-info';
    info.innerHTML=`<div class="pb-info-content">
      ${m.image&&!isFileAtt(m.image)?`<img class="pb-info-img" src="${esc(window.Media ? Media.src(m.image) : m.image)}" alt="">`:''}
      <div class="pb-info-text">${esc(m.body||'(без текста)')}</div>
      <div class="pb-info-meta">${esc(p.emoji)} ${esc(p.name)} · ${stamp(m.ts)}</div>
      <button class="btn btn-soft btn-sm" style="margin-top:12px;width:100%" data-pb-close>Закрыть</button>
    </div>`;
    document.body.appendChild(info);
    info.querySelector('[data-pb-close]').addEventListener('click',()=>info.remove());
    info.addEventListener('click',e=>{ if(e.target===info) info.remove(); });
  }, 500);
});
document.addEventListener('touchend', ()=>{ clearTimeout(longPressTimer); });
document.addEventListener('touchmove', ()=>{ clearTimeout(longPressTimer); });
/* ---------- несколько входов в одном браузере ---------- */
const ACCT_LS='tea4two.accounts';
function acctList(){ return LS.get(ACCT_LS,[]); }
function acctSave(l){ LS.set(ACCT_LS,l); }
function acctSK(email){ return 'sb-tea-'+String(email||'default').toLowerCase(); }
function acctActive(){ return prefs.activeEmail||''; }
function acctSetActive(email){ prefs.activeEmail=String(email||'').toLowerCase(); LS.set(K.prefs,prefs); }
function acctRemember(email){
  email=String(email||'').toLowerCase(); if(!email) return;
  const l=acctList().filter(a=>a.email!==email); l.unshift({email:email});
  acctSave(l.slice(0,6));
}
let _acctWrapped=false;
function ensureAcctWrap(){
  if(_acctWrapped || !window.supabase || !supabase.createClient) return;
  const base=supabase.createClient;
  supabase.createClient=function(url,key,opts){
    opts=opts||{}; opts.auth=Object.assign({},opts.auth,{storageKey:acctSK(acctActive())});
    return base.call(supabase,url,key,opts);
  };
  _acctWrapped=true;
}
const _loadSupabaseAcct=loadSupabase;
loadSupabase=function(){ return _loadSupabaseAcct().then(()=>{ ensureAcctWrap(); }); };
function acctReclient(){
  if(!cloud.creds) return;
  ensureAcctWrap();
  if(cloud.channel&&cloud.client){ try{ cloud.client.removeChannel(cloud.channel); }catch(e){} }
  cloud.client=supabase.createClient(cloud.creds.url,cloud.creds.key);
  cloud.channel=null; cloud.subscribed=false; cloudDown=false; cloudProbeErrors=0;
}
function acctMigrate(){
  if(acctActive()) return;
  try{
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(/^sb-.*-auth-token$/.test(k)){ const v=localStorage.getItem(k); if(v) localStorage.setItem(acctSK(''),v); break; }
    }
  }catch(e){}
}
function acctSwitch(email){
  acctSetActive(email); acctRemember(email); acctReclient();
  cloud.client.auth.getSession().then(({data})=>{
    if(data&&data.session){ cloudProceed(false); }
    else { authModal(); const f=$('#au-email'); if(f) f.value=email; }
  });
}
function acctMenu(anchor){
  const items=acctList().map(a=>({icon:'chat',label:a.email+(a.email===acctActive()?' · сейчас':''),fn:()=>acctSwitch(a.email)}));
  items.push({icon:'plus',label:'Войти как другой…',fn:()=>{ acctSetActive(''); acctReclient(); authModal(); }});
  openMenu(anchor,items);
}
document.addEventListener('click',e=>{
  const go=e.target.closest&&e.target.closest('#au-go'); if(!go) return;
  const em=String((($('#au-email')||{}).value)||'').trim().toLowerCase(); if(!em) return;
  if(acctActive()===em) return;
  acctSetActive(em); acctRemember(em); acctReclient();
},true);
document.addEventListener('click',e=>{
  const el=e.target.closest&&e.target.closest('[data-action="acct-menu"]'); if(!el) return;
  acctMenu(el);
});
acctMigrate();
/* ---------- фото в приватном Supabase Storage ---------- */
const TEA_BUCKET='tea-media';
function isDataImg(v){ return typeof v==='string' && v.startsWith('data:image/'); }
function isLocalMedia(v){
  if(!v) return false;
  if(isDataImg(v)) return true;
  if(window.Media && Media.isRef(v)) return true;
  if(window.Media && Media.isFile(v)){
    const f = Media.parseFile(v);
    return !!(f && (/^data:/i.test(String(f.d||'')) || Media.isRef(f.d)));
  }
  return false;
}
function mediaErrorText(e){
  if(e && e.cloudQuota) return 'в облаке закончилось место';
  return String((e && e.message) || e || 'неизвестная ошибка');
}
function mediaFail(errors, label, error, ownerId){
  const item = {label:label, error:mediaErrorText(error), id: ownerId||''};
  if(Array.isArray(errors)) errors.push(item); else console.warn('media:', label, error);
}
let mediaErrAt = 0;
function showMediaErrors(errors, title){
  if(!errors || !errors.length) return;
  console.warn('media errors:', errors);
  if(Date.now() - mediaErrAt < 60000) return;
  mediaErrAt = Date.now();
  const text = errors.slice(0,3).map(e=>e.label + (e.error ? ' — ' + e.error : '')).join(' · ');
  toast(`${title||'Не удалось отправить в облако'}: ${errors.length}. ${text}`, {icon:'warning',dur:10000});
}
const CLEANUP_KEY='tea4two.cleanup';
let cleanupQueue=LS.get(CLEANUP_KEY,[]);
if(!Array.isArray(cleanupQueue)) cleanupQueue=[];
let cleanupBusy=false, cleanupTimer=0;
function scheduleCleanupTimer(){
  if(cleanupTimer) clearTimeout(cleanupTimer);
  cleanupTimer=0;
  if(!cleanupQueue.length) return;
  const next=Math.min(...cleanupQueue.map(x=>Number(x.at)||0));
  cleanupTimer=setTimeout(processMediaCleanup, Math.max(1000, next-Date.now()+200));
}
function storagePathOf(v){
  if(window.Media && Media.isCloudRef(v)) return v.slice(Media.CLOUD.length);
  const m = String(v||'').match(/\/storage\/v1\/object\/public\/tea-media\/([^?#]+)/i);
  return m ? decodeURIComponent(m[1]) : '';
}
function collectStoragePaths(v, out){
  if(!v || typeof v!=='string') return;
  const p = storagePathOf(v);
  if(p){ out.add(p); return; }
  if(window.Media && Media.isFile(v)){
    const f = Media.parseFile(v);
    if(f) collectStoragePaths(f.d, out);
  }
}
function collectStateStoragePaths(st){
  const out = new Set();
  (st.messages || []).forEach(m=>{
    collectStoragePaths(m.image, out);
    (m.images || []).forEach(v=>collectStoragePaths(v, out));
  });
  (st.topics || []).forEach(t=>{
    collectStoragePaths(t.cover, out);
    (t.notes || []).forEach(n=>collectStoragePaths(n.image, out));
  });
  return out;
}
/* Локальные (IndexedDB) ссылки: ключи без префикса idb:. */
function collectLocalKeys(v, out){
  if(!v || typeof v!=='string' || !window.Media) return;
  if(Media.isRef(v)){ out.add(v.slice(Media.REF.length)); return; }
  if(Media.isFile(v)){ const f = Media.parseFile(v); if(f) collectLocalKeys(f.d, out); }
}
function collectStateLocalKeys(st, out){
  out = out || new Set();
  (st.messages || []).forEach(m=>{
    collectLocalKeys(m.image, out);
    (m.images || []).forEach(v=>collectLocalKeys(v, out));
  });
  (st.topics || []).forEach(t=>{
    collectLocalKeys(t.cover, out);
    (t.notes || []).forEach(n=>collectLocalKeys(n.image, out));
  });
  return out;
}
function collectObjectLocalKeys(obj, out){
  if(!obj || typeof obj!=='object') return out;
  if(Array.isArray(obj)){ obj.forEach(v=>collectObjectLocalKeys(v, out)); return out; }
  Object.values(obj).forEach(v=>{
    if(typeof v==='string') collectLocalKeys(v, out);
    else if(v && typeof v==='object') collectObjectLocalKeys(v, out);
  });
  return out;
}
/* Ключ считается занятым, если на него ссылается живое состояние, ночная копия
   (иначе откат даст битые картинки) или очередь отправки в облако — но только для
   тех записей, которые ещё существуют: операция про удалённое сообщение файл не спасает. */
function collectOutboxLocalKeys(out){
  const ops = LS.get(OUTBOX_KEY, []);
  if(!Array.isArray(ops) || !state) return out;
  const aliveMsgs = new Set((state.messages || []).map(m=>m.id));
  const aliveTopics = new Set((state.topics || []).map(t=>t.id));
  ops.forEach(op=>{
    const args = op && Array.isArray(op.args) ? op.args : [];
    args.forEach(arg=>{
      (Array.isArray(arg) ? arg : [arg]).forEach(row=>{
        if(!row || typeof row!=='object') return;
        const isMsg = 'ts' in row || 'topicId' in row;
        const isTopic = 'title' in row;
        if(isMsg && !aliveMsgs.has(row.id)) return;
        if(isTopic && !aliveTopics.has(row.id)) return;
        collectObjectLocalKeys(row, out);
      });
    });
  });
  return out;
}
async function liveLocalKeys(){
  const out = state ? collectStateLocalKeys(state) : new Set();
  try{
    if(typeof nbAll==='function') ((await nbAll()) || []).forEach(s=>{
      if(s && s.data) collectStateLocalKeys(s.data, out);
    });
  }catch(e){}
  try{ collectOutboxLocalKeys(out); }catch(e){}
  return out;
}
async function deleteStoragePaths(paths){
  if(!cloud.client || !paths.length) return {ok:0, failed:[]};
  const list = [...new Set(paths)].filter(Boolean);
  let ok = 0, failed = [];
  for(let i=0;i<list.length;i+=100){
    const chunk = list.slice(i,i+100);
    try{
      const {error} = await cloud.client.storage.from(TEA_BUCKET).remove(chunk);
      if(error) failed.push(...chunk.map(path=>({path, error:mediaErrorText(error)})));
      else ok += chunk.length;
    }catch(e){
      failed.push(...chunk.map(path=>({path, error:mediaErrorText(e)})));
    }
  }
  return {ok, failed};
}
async function processMediaCleanup(){
  if(cleanupBusy || !state || !cleanupQueue.length) return;
  cleanupBusy = true;
  try{
    const now = Date.now();
    const due = cleanupQueue.filter(x=> Number(x.at)<=now);
    if(!due.length){ scheduleCleanupTimer(); return; }
    cleanupQueue = cleanupQueue.filter(x=> Number(x.at)>now);
    LS.set(CLEANUP_KEY, cleanupQueue);

    const stillCloud = collectStateStoragePaths(state);
    const cloudTargets = [...new Set(due.filter(x=>x.path && !stillCloud.has(x.path)).map(x=>x.path))];
    const stillLocal = await liveLocalKeys();
    const localTargets = [...new Set(due.filter(x=>x.key && !stillLocal.has(x.key)).map(x=>x.key))];

    if(localTargets.length && window.Media && typeof Media.delete==='function'){
      try{
        const gone = await Media.delete(localTargets);
        if(gone) console.info('media cleanup: удалено локальных файлов —', gone);
      }catch(e){ console.warn('media cleanup failed:', e); }
    }

    if(cloudTargets.length){
      if(!cloud.client || cloud.needsLogin){
        cloudTargets.forEach(path=>cleanupQueue.push({path, at: Date.now()+60000}));
      } else {
        const res = await deleteStoragePaths(cloudTargets);
        if(res.failed.length){
          const retryAt = Date.now()+60000;
          res.failed.forEach(f=>cleanupQueue.push({path:f.path, at:retryAt}));
          console.warn('storage cleanup failed:', res.failed);
          toast(`Не удалось удалить файлов из Storage: ${res.failed.length}`, {icon:'warning',dur:8000});
        }
      }
      LS.set(CLEANUP_KEY, cleanupQueue);
    }
    scheduleCleanupTimer();
  } finally {
    cleanupBusy = false;
  }
}
function queueMediaCleanup(removedMsgs, removedTopics){
  const paths = new Set();
  const keys = new Set();
  (removedMsgs || []).forEach(m=>{
    collectStoragePaths(m.image, paths);
    collectLocalKeys(m.image, keys);
    (m.images || []).forEach(v=>{ collectStoragePaths(v, paths); collectLocalKeys(v, keys); });
    /* У замороженного сообщения в state ссылок нет — файлы адресуются по id. */
    if(m.frozen && window.Media && Media.arcKeysFor){
      (Array.isArray(m.frozen.items) ? m.frozen.items : []).forEach((it,i)=>{
        if(it && it.p) paths.add(it.p);
        keys.add(Media.arcKey(m.id, i));
      });
    }
  });
  (removedTopics || []).forEach(t=>{
    collectStoragePaths(t.cover, paths);
    collectLocalKeys(t.cover, keys);
    (t.notes || []).forEach(n=>{ collectStoragePaths(n.image, paths); collectLocalKeys(n.image, keys); });
  });
  if(!paths.size && !keys.size) return;
  const at = Date.now()+9000;
  const map = new Map(cleanupQueue.map(x=>[x.path||('idb/'+x.key),x]));
  paths.forEach(path=>map.set(path,{path,at}));
  keys.forEach(key=>map.set('idb/'+key,{key,at}));
  cleanupQueue = [...map.values()];
  LS.set(CLEANUP_KEY, cleanupQueue);
  scheduleCleanupTimer();
}
const _cloudProceedCleanup=cloudProceed;
cloudProceed=async function(){
  const r=await _cloudProceedCleanup.apply(this,arguments);
  processMediaCleanup();
  return r;
};
/* Переполнение бесплатного бакета приходит как 403/413 с текстом про лимит.
   Отличаем его от RLS: там «row-level security», тут «exceeded/quota». */
function cloudQuotaError(err){
  const msg=String((err && err.message)||err||'');
  if(!/exceeded|quota|storage limit|payload too large|entity too large|too large/i.test(msg)) return false;
  return Number(err && err.statusCode)===413 || Number(err && err.statusCode)===403 || /exceeded|quota/i.test(msg);
}
function quotaReached(){
  const e=new Error('cloud-quota'); e.cloudQuota=true;
  if(window.Media && Media.markFull) Media.markFull();
  warnCloudFull();
  return e;
}
let cloudFullAt=0;
function warnCloudFull(){
  if(Date.now()-cloudFullAt < 10*60000) return;
  cloudFullAt=Date.now();
  try{
    toast('В облаке закончилось место: новые фото остаются на этом устройстве. Освободите место в старых темах — или сделайте бэкап.', {icon:'warning', dur:12000, action:{label:'Настройки', fn:()=>{ if(typeof openDrawer==='function') openDrawer(); }}});
  }catch(e){}
}
async function teaUploadBlob(blob){
  if(!cloud.client) throw new Error('no-cloud');
  if(window.Media && typeof Media.quotaLeft==='function'){
    const left=Media.quotaLeft();
    if(left!=null && blob.size>left) throw quotaReached();
  }
  const ext=(String(blob.type||'').split('/')[1]||'jpg').replace('jpeg','jpg').replace(/[^a-z0-9]/gi,'')||'jpg';
  const path=uuid()+'.'+ext;
  const {error}=await cloud.client.storage.from(TEA_BUCKET).upload(path,blob,{contentType:blob.type||'application/octet-stream',cacheControl:'31536000',upsert:false});
  if(error){ if(cloudQuotaError(error)) throw quotaReached(); throw error; }
  if(window.Media && Media.addUsage) Media.addUsage(blob.size);
  return 'sb:'+path;
}
async function teaUpload(value){
  let blob=null;
  if(window.Media && Media.isFile(value)){
    const f=Media.parseFile(value);
    blob=f ? await Media.getBlob(f.d) : null;
  } else if(window.Media && (Media.isRef(value) || Media.isCloudRef(value))){
    blob=await Media.getBlob(value);
  } else if(isDataImg(value) || /^data:/.test(String(value||''))){
    blob=await (await fetch(value)).blob();
  }
  if(!blob) throw new Error('bad-media');
  return teaUploadBlob(blob);
}
async function teaMsgRow(m, errors){
  if(isLocalTopic(m.topicId)) return m;
  if(!cloud.client) return m;
  if(m.frozen) return m;    // медиа заморожены: в облаке только размытое превью
  const list=msgImages(m);
  for(let i=0;i<list.length;i++){
    const v=list[i];
    const owner='сообщение '+(m.id?m.id.slice(0,8):'');
    if(window.Media && Media.isFile(v)){
      const f=Media.parseFile(v);
      if(f && isLocalMedia(f.d)){
        try{ f.d=await teaUpload(f.d); list[i]=Media.fileValue(f); }
        catch(e){ mediaFail(errors, `файл «${f.n||'без имени'}» (${owner})`, e, m.id); }
      }
    } else if(isLocalMedia(v)){
      try{ list[i]=await teaUpload(v); }
      catch(e){ mediaFail(errors, `фото ${i+1} (${owner})`, e, m.id); }
    }
  }
  if(list.length){ m.image=list[0]; if(Array.isArray(m.images)) m.images=list; }
  return m;
}
/* Строка уходит в облако только с ссылками на Storage: локальная idb:-ссылка
   на другом устройстве нечитаема, и фото «пропадает» навсегда. Если вложение
   не поднялось, строку придерживаем и просим очередь повторить попытку. */
const MEDIA_PENDING = {ok:false, mediaPending:true, transient:true};
function mediaFailed(errors, ownerId){
  return errors.some(e => !ownerId || !e.id || e.id === ownerId);
}
const _dbInsertMsgsStorage=dbInsertMsgs;
dbInsertMsgs=async function(arr){
  const errors=[];
  const ready=[];
  for(const m of arr){
    const before=errors.length;
    await teaMsgRow(m, errors);
    if(errors.length===before) ready.push(m);
  }
  let r={ok:true};
  if(ready.length) r=await _dbInsertMsgsStorage(ready);
  showMediaErrors(errors, 'Не удалось загрузить вложения');
  if(errors.length){
    const queued = !flushBusy && queueRetry('dbInsertMsgs', [arr]);
    if(queued) scheduleFlush(30000);
    return Object.assign({}, r, MEDIA_PENDING, {queued});
  }
  return r;
};
const _dbUpdateMsgStorage=dbUpdateMsg;
dbUpdateMsg=async function(m){
  const errors=[];
  await teaMsgRow(m, errors);
  showMediaErrors(errors, 'Не удалось загрузить вложения');
  if(mediaFailed(errors, m && m.id)){
    const queued = !flushBusy && queueRetry('dbUpdateMsg', [m]);
    if(queued) scheduleFlush(30000);
    return Object.assign({}, MEDIA_PENDING, {queued});
  }
  return await _dbUpdateMsgStorage(m);
};
const _dbInsertTopicStorage=dbInsertTopic;
dbInsertTopic=async function(t){
  const errors=[];
  await teaTopicRow(t, errors);
  showMediaErrors(errors, 'Не удалось загрузить обложку');
  if(mediaFailed(errors, t && t.id)){
    const queued = !flushBusy && queueRetry('dbInsertTopic', [t]);
    if(queued) scheduleFlush(30000);
    return Object.assign({}, MEDIA_PENDING, {queued});
  }
  return await _dbInsertTopicStorage(t);
};
const _dbUpdateTopicStorage=dbUpdateTopic;
dbUpdateTopic=async function(t){
  const errors=[];
  await teaTopicRow(t, errors);
  showMediaErrors(errors, 'Не удалось загрузить обложку');
  if(mediaFailed(errors, t && t.id)){
    const queued = !flushBusy && queueRetry('dbUpdateTopic', [t]);
    if(queued) scheduleFlush(30000);
    return Object.assign({}, MEDIA_PENDING, {queued});
  }
  return await _dbUpdateTopicStorage(t);
};
const _dbUpsertTopicsStorage=dbUpsertTopics;
dbUpsertTopics=async function(arr){
  const errors=[];
  for(const t of arr) await teaTopicRow(t, errors);
  showMediaErrors(errors, 'Не удалось загрузить обложки');
  if(errors.length){
    const queued = !flushBusy && queueRetry('dbUpsertTopics', [arr]);
    if(queued) scheduleFlush(30000);
    return Object.assign({}, MEDIA_PENDING, {queued});
  }
  return await _dbUpsertTopicsStorage(arr);
};
const _sendMessageStorage=sendMessage;
sendMessage=async function(){
  if(!isLocalTopic(ui.topicId) && cloud.client){
    const list=Array.isArray(ui.attachs)?ui.attachs:[];
    for(let i=0;i<list.length;i++){
      if(isDataImg(list[i])){ try{ list[i]=await teaUpload(list[i]); }catch(e){} }
    }
    if(!list.length && isDataImg(ui.attach)){ try{ ui.attach=await teaUpload(ui.attach); }catch(e){} }
    if(list.length) ui.attach=list[0];
  }
  return _sendMessageStorage();
};
const _pushLocalStorage=pushLocal;
pushLocal=async function(f){ const ok=await migrateMedia(); if(ok===false) return; return _pushLocalStorage(f); };

/* ---------- ФОТОСЕЙФ: локальная копия байтов + полный бэкап ---------- */
const VAULT_DB='tea-vault', VAULT_STORE='bytes';
function vaultOpen(){
  return new Promise((res,rej)=>{
    const r=indexedDB.open(VAULT_DB,1);
    r.onupgradeneeded=()=>{ r.result.createObjectStore(VAULT_STORE); };
    r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);
  });
}
async function vaultPut(key,blob){
  try{ const db=await vaultOpen();
    await new Promise((res,rej)=>{ const tx=db.transaction(VAULT_STORE,'readwrite'); tx.objectStore(VAULT_STORE).put(blob,key); tx.oncomplete=res; tx.onerror=()=>rej(tx.error); });
    db.close();
  }catch(e){}
}
async function vaultGet(key){
  try{ const db=await vaultOpen();
    const b=await new Promise((res,rej)=>{ const tx=db.transaction(VAULT_STORE,'readonly'); const q=tx.objectStore(VAULT_STORE).get(key); q.onsuccess=()=>res(q.result||null); q.onerror=()=>rej(q.error); });
    db.close(); return b;
  }catch(e){ return null; }
}
const _teaUploadVault=teaUpload;
teaUpload=async function(value){
  const ref=await _teaUploadVault(value);
  try{
    const blob=window.Media ? await Media.getBlob(value) : await (await fetch(value)).blob();
    if(blob) await vaultPut(ref,blob);
  }catch(e){}
  return ref;
};
document.addEventListener('load',e=>{
  const img=e.target;
  if(img&&img.tagName==='IMG'){
    const src=img.getAttribute('src')||'';
    if(/supabase\.co\/storage/.test(src)&&!img.dataset.vaulted){
      img.dataset.vaulted='1';
      fetch(src).then(r=>r.blob()).then(b=>vaultPut(src,b)).catch(()=>{});
    }
  }
},true);
document.addEventListener('error',async e=>{
  const img=e.target;
  if(!img||img.tagName!=='IMG') return;
  const src=img.getAttribute('src')||'';
  if(!/supabase\.co\/storage/.test(src)||img.dataset.vaultTried) return;
  img.dataset.vaultTried='1';
  const b=await vaultGet(src);
  if(b) img.src=URL.createObjectURL(b);
},true);

/* ---------- доводка: фото карточек идей тоже в Storage / сейф / бэкап ---------- */

async function migrateMedia(){
  if(!cloud.client){ toast('Сначала подключи облако',{icon:'cloud'}); return false; }
  const jobs=[];
  state.messages.forEach(m=>{
    if(isLocalTopic(m.topicId) || !msgImages(m).some(isLocalMedia)) return;
    jobs.push({label:`сообщение ${String(m.id||'').slice(0,8)}`, run:async errors=>{
      await teaMsgRow(m, errors);
      if(!errors.length) await _dbUpdateMsgStorage(m);
    }});
  });
  state.topics.forEach(t=>{
    const need=isLocalMedia(t.cover)||(Array.isArray(t.notes)&&t.notes.some(n=>isLocalMedia(n.image)));
    if(need) jobs.push({label:`тема «${t.title||'без названия'}»`, run:async errors=>{
      await teaTopicRow(t, errors);
      if(!errors.length) await _dbUpdateTopicStorage(t);
    }});
  });
  if(!jobs.length){ toast('Все фото и файлы уже ссылкой или в Storage',{icon:'check'}); return true; }
  toast('Переношу вложения в Storage: '+jobs.length+' шт…',{icon:'upload',dur:6000});
  let done=0;
  const failed=[];
  for(const j of jobs){
    const errors=[];
    try{
      await j.run(errors);
      if(errors.length) failed.push(...errors); else done++;
    }catch(e){
      failed.push({label:j.label,error:mediaErrorText(e)});
    }
  }
  persist(); renderHeader();
  if(ui.view==='thread') renderList(); else if(ui.view==='gallery') renderGrid(); else if(ui.view==='board') renderIdeaCards();
  if(failed.length){ showMediaErrors(failed, `Перенесено ${done} из ${jobs.length}; не удалось`); return false; }
  toast('Перенесено: '+done+' из '+jobs.length,{icon:'check',dur:6000}); play('success');
  return true;
}
async function fullBackup(){
  toast('Собираю полный бэкап с фото…',{icon:'download',dur:6000});
  const raw={v:1,profiles:state.profiles,settings:state.settings,topics:state.topics,messages:state.messages};
  const clone=window.Media ? await Media.inlineState(raw) : JSON.parse(JSON.stringify(raw));
  downloadBlob(new Blob([JSON.stringify(clone)],{type:'application/json'}),'tea-full-backup-'+new Date().toISOString().slice(0,10)+'.json');
  toast('Полный бэкап скачан — внутри все фото',{icon:'check'}); play('success');
}
/* ---------- КАЛЕНДАРЬ НАШИХ ДНЕЙ ---------- */
function calKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function calCounts(){
  const map={};
  state.messages.forEach(m=>{ const k=calKey(new Date(m.ts)); map[k]=(map[k]||0)+1; });
  return map;
}
function calDayList(key){
  const mm=state.messages.filter(m=>calKey(new Date(m.ts))===key).sort((a,b)=>a.ts-b.ts);
  if(!mm.length) return '<div class="d-note">В этот день записей не было.</div>';
  return '<div class="import-meta">'+esc(key)+' · сообщений: '+mm.length+'</div>'+mm.map(memCard).join('');
}
function openCalendar(y,m,selKey){
  const now=new Date();
  if(y==null){ y=now.getFullYear(); m=now.getMonth(); }
  const counts=calCounts();
  const first=new Date(y,m,1);
  const off=(first.getDay()+6)%7;
  const days=new Date(y,m+1,0).getDate();
  const todayK=calKey(now);
  let cells='';
  for(let i=0;i<off;i++) cells+='<div class="cal-cell blank"></div>';
  for(let d=1;d<=days;d++){
    const k=calKey(new Date(y,m,d));
    const n=counts[k]||0;
    const lvl=n>=10?' l3':(n>=4?' l2':'');
    cells+='<button class="cal-cell'+(n?' has'+lvl:'')+(k===todayK?' today':'')+(k===selKey?' sel':'')+'" data-action="cal-day" data-k="'+k+'" title="'+(n?('сообщений: '+n):'пусто')+'">'+d+(n?'<span class="dot"></span>':'')+'</button>';
  }
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog wide" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('calendar',18)} Календарь наших дней</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="cal-head">
        <button class="icon-btn" data-cal-nav="-1" data-y="${esc(y)}" data-m="${esc(m)}" title="Предыдущий месяц">${icon('up',16)}</button>
        <div class="cal-title">${first.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</div>
        <button class="icon-btn" data-cal-nav="1" data-y="${esc(y)}" data-m="${esc(m)}" title="Следующий месяц">${icon('down',16)}</button>
      </div>
      <div class="cal-dows">${['пн','вт','ср','чт','пт','сб','вс'].map(d=>'<div class="cal-dow">'+d+'</div>').join('')}</div>
      <div class="cal-grid">${cells}</div>
      <div id="cal-out">${selKey?calDayList(selKey):'<div class="d-note">Нажми на день с точкой — покажу, что мы писали в тот день.</div>'}</div>
    </div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Закрыть</button></div>
  </div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
  root.querySelectorAll('[data-cal-nav]').forEach(b=>b.addEventListener('click',()=>{
    const ny=+b.dataset.y, nm=+b.dataset.m + (+b.dataset.calNav);
    const d=new Date(ny,nm,1); openCalendar(d.getFullYear(),d.getMonth());
  }));
}

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]'); if(!el) return;
  const a=el.dataset.action;
  if(a==='open-calendar') openCalendar();
  else if(a==='cal-day'){
    const k=el.dataset.k;
    document.querySelectorAll('.cal-cell.sel').forEach(c=>c.classList.remove('sel'));
    el.classList.add('sel');
    const out=$('#cal-out'); if(out) out.innerHTML=calDayList(k);
  }
});
/* ---------- КНИГА ВСЕГО АРХИВА ОДНИМ ФАЙЛОМ ---------- */
async function bookImage(src){
  if(!src) return '';
  if(src.startsWith('data:')) return src;
  if(src.startsWith('art:')) return 'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(ART[src.slice(4)]||'')));
  let b=null;
  if(window.Media) b=await Media.getBlob(src);
  if(!b) b=await vaultGet(src);
  if(!b){ try{ b=await (await fetch(src)).blob(); }catch(e){ b=null; } }
  if(!b) return '';
  return await new Promise(res=>{ const r=new FileReader(); r.onload=()=>res(String(r.result)); r.onerror=()=>res(''); r.readAsDataURL(b); });
}
function bookText(raw){
  let h=esc(String(raw||''));
  h=h.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
     .replace(/~~([^~\n]+)~~/g,'<s>$1</s>')
     .replace(/__([^_\n]+)__/g,'<u>$1</u>')
     .replace(/\|\|([\s\S]+?)\|\|/g,'<span class="spo">$1</span>')
     .replace(/\*([^*\n]+)\*/g,'<i>$1</i>');
  return h.split(/\n{2,}/).map(p=>'<p>'+p.replace(/\n/g,'<br>')+'</p>').join('');
}

/* ---------- КНИГА АРХИВА: + тёмная тема ---------- */
async function exportBook(){
  toast('Собираю книгу архива…',{icon:'book',dur:8000});
  const topics=[...state.topics].sort((a,b)=>(a.sort??0)-(b.sort??0));
  const chapters=[];
  for(const t of topics){
    const mm=topicMsgs(t.id);
    if(!mm.length) continue;
    let body='';
    for(const m of mm){
      const p=P(m.author);
      body+='<div class="who">'+esc(p.emoji)+' '+esc(p.name)+' · '+stamp(m.ts)+'</div>';
      if(m.body) body+=bookText(m.body);
      if(m.image && !isFileAtt(m.image)){
        const src=await bookImage(m.image);
        if(src) body+='<figure><img src="'+src+'" alt=""></figure>';
      }
    }
    chapters.push({t:t,body:body,n:mm.length});
  }
  const total=state.messages.length;
  const first=state.messages.length?new Date(Math.min(...state.messages.map(m=>m.ts))):new Date();
  const last=state.messages.length?new Date(Math.max(...state.messages.map(m=>m.ts))):new Date();
  const toc=chapters.map((c,i)=>'<li><a href="#ch'+i+'">'+esc(c.t.title)+'</a> <span class="cnt">'+c.n+'</span></li>').join('');
  const chs=chapters.map((c,i)=>'<section class="ch" id="ch'+i+'"><h2>'+esc(c.t.title)+'</h2>'+(c.t.desc?'<p class="desc">'+esc(c.t.desc)+'</p>':'')+c.body+'</section>').join('');
  const css=
    ':root{--bg:#fdf9f3;--ink:#2b2118;--muted:#8a6d3b;--line:#e6d9c4;--accent:#b0562f;--paper:#ffffff}'+
    '[data-theme="dark"]{--bg:#171310;--ink:#e8ddcf;--muted:#b39b78;--line:#3a322a;--accent:#e08a5e;--paper:#211b16}'+
    'body{font-family:Georgia,"Times New Roman",serif;color:var(--ink);background:var(--bg);margin:0;padding:48px 20px;line-height:1.75}'+
    '.wrap{max-width:42em;margin:0 auto}'+
    '.cover{text-align:center;padding:60px 0 40px;border-bottom:3px double var(--accent);margin-bottom:40px}'+
    '.cover h1{font-size:34px;margin:0 0 10px;letter-spacing:1px}'+
    '.cover .sub{color:var(--muted);font-style:italic}'+
    '.cover .meta{margin-top:18px;font-size:13px;color:var(--muted)}'+
    '.toc{margin:0 0 50px;padding:20px 26px;background:var(--paper);border:1px solid var(--line);border-radius:12px}'+
    '.toc h3{margin:0 0 10px;font-size:15px;letter-spacing:2px;text-transform:uppercase;color:var(--muted)}'+
    '.toc ol{margin:0;padding-left:20px}.toc li{margin:6px 0}'+
    '.toc a{color:var(--ink);text-decoration:none;border-bottom:1px dotted var(--accent)}'+
    '.toc .cnt{color:var(--muted);font-size:12px}'+
    '.ch{page-break-before:always;margin-bottom:60px}'+
    '.ch h2{font-size:26px;border-bottom:1px solid var(--line);padding-bottom:8px;margin:0 0 6px}'+
    '.ch .desc{color:var(--muted);font-style:italic;margin:0 0 20px}'+
    '.ch p{margin:0 0 14px;text-align:justify}'+
    '.ch p:first-of-type::first-letter{font-size:3.1em;float:left;line-height:.9;padding:4px 8px 0 0;color:var(--accent);font-weight:bold}'+
    '.who{font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:var(--muted);margin:22px 0 6px}'+
    'figure{margin:18px 0;text-align:center}figure img{max-width:100%;border-radius:10px;border:1px solid var(--line)}'+
    '.spo{border-bottom:1px dotted var(--accent)}'+
    '#th-btn{position:fixed;top:10px;right:10px;z-index:9;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:999px;padding:8px 14px;cursor:pointer;font-size:14px;font-family:inherit}'+
    '@media print{#th-btn{display:none}body{background:#fff;color:#000}.toc{border:none}}';
  const js=
    '(function(){var t=localStorage.getItem("tea-book-theme");'+
    'if(!t)t=(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";'+
    'document.documentElement.setAttribute("data-theme",t);'+
    'var b=document.getElementById("th-btn");function up(){b.textContent=document.documentElement.getAttribute("data-theme")==="dark"?"☀ светло":"☾ темно";}up();'+
    'b.onclick=function(){var n=document.documentElement.getAttribute("data-theme")==="dark"?"light":"dark";document.documentElement.setAttribute("data-theme",n);localStorage.setItem("tea-book-theme",n);up();};})();';
  const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Чай на двоих — книга</title><style>'+css+'</style></head><body><button id="th-btn" title="Переключить тему"></button><div class="wrap">'+
    '<div class="cover"><h1>Чай на двоих</h1><div class="sub">'+esc(state.profiles.a.name)+' и '+esc(state.profiles.b.name)+'</div>'+
    '<div class="meta">'+first.toLocaleDateString('ru-RU')+' — '+last.toLocaleDateString('ru-RU')+' · '+total+' сообщений · '+chapters.length+' глав</div></div>'+
    '<nav class="toc"><h3>Оглавление</h3><ol>'+toc+'</ol></nav>'+chs+
    '</div><script>'+js+'</script></body></html>';
  downloadBlob(new Blob([html],{type:'text/html'}),'tea-book-'+new Date().toISOString().slice(0,10)+'.html');
  toast('Книга скачана — тёмная тема внутри',{icon:'book',dur:6000}); play('success');
}
function drawerBackupButtons(){
  const d=$('#drawer'); if(!d) return;
  const host=d.querySelector('#sec-data')||d.querySelector('.drawer-body')||d;
  if(!document.getElementById('full-backup-btn')){
    const r1=document.createElement('div'); r1.className='btn-row'; r1.style.marginTop='8px';
    r1.innerHTML='<button class="btn btn-soft btn-sm" id="full-backup-btn">'+icon('download',14)+' Полный бэкап с фото</button>';
    host.appendChild(r1);
    r1.querySelector('#full-backup-btn').addEventListener('click',fullBackup);
  }
  if(!document.getElementById('book-btn')){
    const r2=document.createElement('div'); r2.className='btn-row'; r2.style.marginTop='8px';
    r2.innerHTML='<button class="btn btn-soft btn-sm" id="book-btn">'+icon('book',14)+' Книга всего архива (.html)</button>';
    host.appendChild(r2);
    r2.querySelector('#book-btn').addEventListener('click',exportBook);
  }
  if(!document.getElementById('vk-import-btn')){
    const r3=document.createElement('div'); r3.className='btn-row'; r3.style.marginTop='8px';
    r3.innerHTML='<button class="btn btn-soft btn-sm" id="vk-import-btn">'+icon('download',14)+' Импорт из ВК-архива (.json)</button>';
    host.appendChild(r3);
    r3.querySelector('#vk-import-btn').addEventListener('click',vkImportPick);
  }
}
const _renderDrawerBtns=renderDrawer;
renderDrawer=function(){ _renderDrawerBtns(); drawerBackupButtons(); };
/* ---------- ОДНА КНОПКА «ИНСТРУМЕНТЫ» ВМЕСТО ГИРЛЯНДЫ ---------- */
Object.assign(IC,{
  menu:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'
});
const TOOLS_HIDE=['global-search','notify-toggle','install-app','open-help','open-memory','open-calendar','acct-menu'];
function toolsMenu(anchor){
  const items=[
    {icon:'spark',label:'Интерактивный тур: что нового',fn:()=>{ if(typeof tourStart==='function') tourStart(); }},
    {icon:'search',label:'Поиск по всему архиву · Ctrl+K',fn:openGlobalSearch},
    {icon:prefs.notify?'bell':'bellOff',label:'Уведомления: '+(prefs.notify?'включены':'выключены'),fn:toggleNotify},
    {icon:'clock',label:'Воспоминания: случайное / в этот день',fn:()=>openMemory('random')},
    {icon:'calendar',label:'Календарь наших дней',fn:()=>openCalendar()},
    {icon:'help',label:'Справка и горячие клавиши',fn:openHelp}
  ];
  if(!isStandalone()) items.push({icon:'install',label:'Установить как приложение',fn:installApp});
  if(window.matchMedia('(max-width:760px)').matches){ const p=window.__hdr||hdrPick(); if(p.spark) items.push({icon:'spark',label:'Суфлёр: вкл/выкл',fn:()=>p.spark.click()}); }
  items.push({icon:'users',label:'Переключить вход: '+(acctActive()||'не выбран'),fn:()=>acctMenu(anchor)});
  items.push({icon:'sliders',label:'Настройки, копии и синхронизация',fn:()=>{ const s=document.querySelector('#app-header [data-action="settings"]'); if(s) s.click(); }});
  openMenu(anchor,items);
}
function hdrPick(){
  const h=$('#app-header'); if(!h) return {};
  const keep=new Set(['tools-menu','settings']);
  const rest=[...h.querySelectorAll('.icon-btn')].filter(b=>!keep.has(b.dataset.action||''));
  const by=re=>rest.find(b=>re.test((b.title||'')+' '+(b.dataset.action||'')));
  return { sound:by(/звук|sound|mute|volume/i)||rest[0]||null,
           theme:by(/тем|theme|режим/i)||rest[1]||null,
           spark:by(/суфл|spark|ии|ai/i)||rest[2]||null };
}
const _renderHeaderToolsMenu=renderHeader;
renderHeader=function(){
  _renderHeaderToolsMenu();
  const h=$('#app-header'); if(!h) return;
  TOOLS_HIDE.forEach(a=>{ const b=h.querySelector('.icon-btn[data-action="'+a+'"]'); if(b) b.remove(); });
  const anchor=h.querySelector('.icon-btn[data-action="settings"]');
  if(anchor&&!h.querySelector('[data-action="tools-menu"]')){
    const b=document.createElement('button'); b.className='icon-btn'; b.dataset.action='tools-menu';
    b.title='Инструменты'; b.innerHTML=icon('menu',19);
    h.insertBefore(b,anchor);
  }
  window.__hdr=hdrPick();
  const mob=window.matchMedia('(max-width:760px)').matches;
  ['sound','theme','spark'].forEach(k=>{ const b=window.__hdr[k]; if(b) b.style.display=mob?'none':''; });
};
window.addEventListener('resize',debounce(()=>renderHeader(),200));

document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action="tools-menu"]'); if(!el) return;
  toolsMenu(el);
});
/* ---------- НАСТОЯЩИЕ ПУШИ: Web Push ---------- */
const VAPID_PUBLIC='BCYAXGZ7NIerdoZQOwM_2iex4OEjkKVfWupx52JTVcxdt87UPfvjBoXFLUoKCsRxTE3ud8PsifJbETAX3j78l_c';
function urlB64ToUint8(s){
  const pad='='.repeat((4-s.length%4)%4);
  const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));
  const u=new Uint8Array(b.length);
  for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
  return u;
}
async function pushSubscribe(){
  if(!('serviceWorker' in navigator)||!('PushManager' in window)){ toast('Браузер не умеет пуши',{icon:'bellOff'}); return false; }
  const perm=await Notification.requestPermission();
  if(perm!=='granted'){ toast('Бразер не дал разрешение на уведомления',{icon:'bellOff'}); return false; }
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlB64ToUint8(VAPID_PUBLIC)});
  const j=sub.toJSON();
  if(cloud.client&&cloud.userEmail){
    const {error}=await cloud.client.from('push_subs').upsert({endpoint:j.endpoint,owner:cloud.userEmail,p256dh:j.keys.p256dh,auth:j.keys.auth});
    if(error){ cloudErr(error); return false; }
  }
  return true;
}
async function pushUnsubscribe(){
  try{
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.getSubscription();
    if(sub){ const ep=sub.endpoint; await sub.unsubscribe(); if(cloud.client) await cloud.client.from('push_subs').delete().eq('endpoint',ep); }
  }catch(e){}
}
async function sendPushNotify(title,body){
  if(!cloud.client) return;
  try{
    const {data}=await cloud.client.from('push_subs').select('endpoint').eq('owner',cloud.userEmail);
    const mine=(data||[]).map(r=>r.endpoint);
    await cloud.client.functions.invoke('push-notify',{body:{title,body,tag:'tea4two',except:mine}});
  }catch(e){}
}
const _toggleNotifyPush=toggleNotify;
toggleNotify=async function(){
  const before=prefs.notify;
  await _toggleNotifyPush();
  if(prefs.notify&&!before){ const ok=await pushSubscribe(); if(ok) toast('Пуши включены: уведомление придёт даже с закрытым приложением',{icon:'bell',dur:7000}); }
  if(!prefs.notify&&before){ await pushUnsubscribe(); }
};
const _sendMessagePush=sendMessage;
sendMessage=async function(){
  const r=await _sendMessagePush();
  const m=state.messages[state.messages.length-1];
  if(m&&m.author===identity) sendPushNotify('Чай на двоих', P(identity).name+': '+oneLine(m.body||'[фото]',80));
  return r;
};
/* ---------- watchdog: backoff, честный статус, авто-возврат ---------- */
let wdTimer=null, wdProbing=false, wdWasDown=false, wdStep=0;
let cloudCheckBusy=false;
const WD_STEPS=[5000,10000,20000,40000,60000];
function cloudCheckLabel(){
  const at=Number(prefs.cloudCheckAt)||0;
  if(!at) return 'Проверка ещё не выполнялась';
  const d=new Date(at), n=new Date();
  const day=d.toDateString()===n.toDateString()?'сегодня':dateShort(at);
  return `Последняя проверка: ${day}, ${timeHM(at)}`;
}
function markCloudCheck(ok){
  prefs.cloudCheckAt=Date.now(); prefs.cloudCheckOk=!!ok;
  const now=Date.now();
  if(!prefs.cloudCheckSavedAt || now-prefs.cloudCheckSavedAt>60000){ prefs.cloudCheckSavedAt=now; LS.set(K.prefs,prefs); }
}
function cloudStatusInfo(){
  const when=cloudCheckLabel();
  if(cloudCheckBusy) return {tone:'checking',title:'Проверяю связь…',detail:`${when}. Ждём ответ облака.`,canCheck:!!cloud.client&&!cloud.needsLogin};
  if(cloudDown) return {tone:'error',title:'Ошибка подключения',detail:cloud.client?`${when}. Архив локально, очередь ждёт связи.`:`${when}. Проверьте URL, ключ и сеть.`,canCheck:!!cloud.client&&!cloud.needsLogin};
  if(!cloud.client){
    const saved=cloudCfgFromObject(cloud.creds);
    return {tone:'off',title:'Не подключено',detail:saved?`Ключи сохранены. ${when}.`:`${when}. Данные только в этом браузере.`,canCheck:false};
  }
  if(cloud.needsLogin) return {tone:'warn',title:'Нужен вход',detail:`Ключи сохранены, но вход не выполнен. ${when}.`,canCheck:false};
  if(cloud.subscribed) return {tone:'on',title:'Подключено',detail:`${cloud.userEmail?'Вы вошли как '+cloud.userEmail+'. ':''}${when}.`,canCheck:true};
  return {tone:'on',title:'Подключено',detail:`Устанавливаем realtime. ${when}.`,canCheck:true};
}
function cloudStatusHTML(){
  const s=cloudStatusInfo();
  return `<div class="cloud-status ${s.tone}" id="cloud-status-card">
    <span class="cloud-status-dot"></span>
    <div class="cloud-status-main"><b>${esc(s.title)}</b><span>${esc(s.detail)}</span></div>
    ${s.canCheck?`<button class="btn btn-soft btn-sm cloud-check-btn" id="cloud-check" ${cloudCheckBusy?'disabled':''}>${icon('refresh',14)} ${cloudCheckBusy?'Проверяю…':'Проверить'}</button>`:''}
  </div>`;
}
/* ---------- сколько занято в облаке ---------- */
const bytesHuman = b => {
  const n = Number(b)||0;
  if(n >= 1073741824) return (n/1073741824).toFixed(2).replace('.',',')+' ГБ';
  if(n >= 1048576) return (n/1048576 < 10 ? (n/1048576).toFixed(1).replace('.',',') : Math.round(n/1048576))+' МБ';
  if(n >= 1024) return Math.round(n/1024)+' КБ';
  return n+' Б';
};
function cloudUsageHTML(){
  if(!cloud.client || cloud.needsLogin) return '';
  const limit = (window.Media && Media.FREE_CLOUD) || 1073741824;
  const u = (window.Media && Media.usageInfo) ? Media.usageInfo() : null;
  if(!u || !Number.isFinite(Number(u.bytes))){
    return `<div class="cloud-usage" id="cloud-usage">
      <div class="cu-head"><b>Место в облаке</b><span>ещё не считали</span></div>
      <div class="d-note">Посчитаем по списку файлов в бакете — это несколько секунд.</div>
      <button class="btn btn-soft btn-sm" id="cloud-usage-refresh">${icon('refresh',14)} Посчитать</button>
    </div>`;
  }
  const bytes = Math.max(0, Number(u.bytes)||0);
  const pct = Math.min(100, bytes/limit*100);
  const tone = pct >= 95 ? 'danger' : pct >= 80 ? 'warn' : 'ok';
  const approx = !!(u.approx || u.complete === false);
  const when = u.at ? relTime(u.at) : 'неизвестно';
  return `<div class="cloud-usage ${tone}" id="cloud-usage">
    <div class="cu-head"><b>${bytesHuman(bytes)}</b><span>из ${bytesHuman(limit)}${approx?' ≈':''} · ${pct<10?pct.toFixed(1).replace('.',','):Math.round(pct)}%</span></div>
    <div class="usage"><i style="width:${pct.toFixed(1)}%"></i></div>
    <div class="cu-note">${u.count?`${u.count} файлов · `:''}${approx?'оценка по списку · ':''}обновлено ${esc(when)}${u.error?' · '+esc(String(u.error).slice(0,60)):''}</div>
    <button class="btn btn-soft btn-sm" id="cloud-usage-refresh">${icon('refresh',14)} Пересчитать</button>
    ${pct>=95?`<div class="d-note warn">Облако заполнено: новые фото останутся на устройстве, пока не освободите место (старые темы — в архив).</div>`:''}
  </div>`;
}
let usageBusy = false;
async function refreshCloudUsage(force){
  if(usageBusy || !cloud.client || cloud.needsLogin) return;
  if(!window.Media || typeof Media.usage !== 'function') return;
  usageBusy = true;
  const btn = $('#cloud-usage-refresh');
  if(btn){ btn.disabled = true; btn.innerHTML = icon('refresh',14)+' Считаю…'; }
  try{
    await Media.usage({force: !!force});
    const box = $('#cloud-usage');
    if(box){
      box.outerHTML = cloudUsageHTML();
      const again = $('#cloud-usage-refresh');
      if(again) again.addEventListener('click', ()=>refreshCloudUsage(true));
    }
  } finally { usageBusy = false; }
}
/* Локальная память: защита от автоочистки браузером + размер зеркала облачных фото. */
function localGuardHTML(){
  const p = (window.Media && Media.persistInfo) ? Media.persistInfo() : null;
  const m = (window.Media && Media.mirrorStats) ? Media.mirrorStats() : null;
  const parts = [];
  if(p && p.ok) parts.push('<span class="lg-ok">'+icon('check',13)+' браузер не будет вычищать архив</span>');
  else if(p) parts.push('<span class="lg-warn">'+icon('warning',13)+' браузер может очистить память — сделайте бэкап</span>');
  else parts.push('<span class="lg-off">защита памяти ещё не запрашивалась</span>');
  if(m && m.count) parts.push(`<span class="lg-off">зеркало облачных фото: ${m.count} шт · ${bytesHuman(m.bytes)}</span>`);
  return `<div class="local-guard" id="local-guard">${parts.join('')}</div>`;
}
function renderCloudStatus(){
  const el=$('#cloud-status-card'); if(!el) return;
  const s=cloudStatusInfo();
  el.className='cloud-status '+s.tone;
  el.innerHTML=`<span class="cloud-status-dot"></span>
    <div class="cloud-status-main"><b>${esc(s.title)}</b><span>${esc(s.detail)}</span></div>
    ${s.canCheck?`<button class="btn btn-soft btn-sm cloud-check-btn" id="cloud-check" ${cloudCheckBusy?'disabled':''}>${icon('refresh',14)} ${cloudCheckBusy?'Проверяю…':'Проверить'}</button>`:''}`;
  const meta=document.querySelector('[data-sec-toggle="cloud"] .d-section-meta');
  if(meta){ meta.className='d-section-meta cloud-meta '+s.tone; meta.innerHTML='<i></i>'+esc(s.title); }
}
async function checkCloudStatus(opts={}){
  if(cloudCheckBusy) return;
  if(!cloud.client){ if(!opts.silent) toast('Сначала подключите облако',{icon:'cloud'}); return; }
  if(cloud.needsLogin){ if(!opts.silent) toast('Сначала войдите в облако',{icon:'cloud'}); return; }
  const silent=!!opts.silent;
  cloudCheckBusy=true; renderCloudStatus();
  try{
    const timeout=new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),8000));
    const r=await Promise.race([cloud.client.from('profiles').select('id').limit(1),timeout]);
    if(r.error) throw r.error;
    cloudDown=false; cloudProbeErrors=0; markCloudCheck(true);
    if(!silent) toast('Облако отвечает — всё на связи',{icon:'cloud'});
  }catch(e){
    if(!silent){
      cloudDown=true; cloudProbeErrors=0; markCloudCheck(false);
      toast('Облако не отвечает: '+String((e&&e.message)||e).slice(0,80),{icon:'cloud',dur:7000});
      play('error');
    } else {
      cloudProbeErrors++;
      if(cloudDown) markCloudCheck(false);
    }
  }finally{
    cloudCheckBusy=false;
    renderCloudStatus(); renderHeader(); renderFooter();
    if(typeof renderOfflineBadge==='function') renderOfflineBadge();
  }
}
let cloudCheckAutoTimer=null;
function maybeCheckCloudStatus(){
  if(!cloud.client || cloud.needsLogin || !cloud.userEmail) return;
  const sec=document.getElementById('sec-cloud');
  if(!sec || sec.hidden) return;
  const at=Number(prefs.cloudCheckAt)||0;
  if(!cloudDown && Date.now()-at<15000) return;
  clearTimeout(cloudCheckAutoTimer);
  cloudCheckAutoTimer=setTimeout(()=>{
    if($('#drawer') && $('#drawer').classList.contains('show')) checkCloudStatus({silent:true});
  },180);
}
function wdStatus(){ if($('#cloud-status-card')) renderCloudStatus(); }
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('#cloud-check');
  if(!b) return;
  e.preventDefault(); checkCloudStatus();
});
function wdDown(){
  wdStep=Math.min(wdStep+1,WD_STEPS.length-1);
  const wasDown=cloudDown;
  cloudDown=true; markCloudCheck(false);
  if(!wasDown){
    wdWasDown=true;
    if(pollTimer){ clearInterval(pollTimer); pollTimer=null; }
    renderOfflineBadge(); renderHeader(); wdStatus();
    toast('Облако недоступно в этой сети — пишу локально, выгружу само при связи',{icon:'cloud',dur:6000});
  } else if($('#cloud-status-card')) renderCloudStatus();
}
function wdUp(){
  wdStep=0;
  const wasDown=cloudDown;
  cloudDown=false; cloudProbeErrors=0; markCloudCheck(true);
  if(wasDown){
    if(pollMode && !pollTimer){ pollTimer=setInterval(pollTick,5000); }
    else if(!cloud.subscribed && !pollMode){ pollMode=true; pollTimer=setInterval(pollTick,5000); renderHeader(); }
    window.dispatchEvent(new Event('online'));
    renderOfflineBadge(); renderHeader(); wdStatus();
    if(wdWasDown){ wdWasDown=false; toast('Связь вернулась — очередь выгружается сама',{icon:'cloud'}); play('success'); }
  } else if($('#cloud-status-card')) renderCloudStatus();
}
function wdSchedule(){ clearTimeout(wdTimer); wdTimer=setTimeout(wdProbe, cloudDown?WD_STEPS[wdStep]:5000); }
function wdProbe(){
  if(window.__tourActive){ wdSchedule(); return; }
  if(!cloud.client || cloud.needsLogin || !cloud.userEmail || wdProbing){ wdSchedule(); return; }
  wdProbing=true;
  const timeout=new Promise((_,rej)=>setTimeout(()=>rej(new Error('wd timeout')),8000));
  Promise.race([cloud.client.from('profiles').select('id').limit(1), timeout])
    .then(r=>{ if(r.error) throw r.error; wdUp(); })
    .catch(()=>{
      cloudProbeErrors++;
      if(cloudDown || cloudProbeErrors>=2) wdDown();
      else if($('#cloud-status-card')) renderCloudStatus();
    })
    .finally(()=>{ wdProbing=false; wdSchedule(); });
}
wdSchedule();

/* ---------- тонкая шапка полотна: dropdown справа (v4, под реальную разметку) ---------- */
function rcIsMobile(){ return window.matchMedia('(max-width:760px)').matches; }
function rcFindBar(){
  const back = document.querySelector('.thread-top [data-action="back"]');
  if(!back) return null;
  const bar = back.closest('.thread-top');
  // только для полотна: рядом есть reader-size или toc
  if(!bar.querySelector('[data-action="reader-size"]') && !bar.querySelector('[data-action="toc-toggle"]')) return null;
  return bar;
}
function rcRestore(){
  document.querySelectorAll('[data-rc]').forEach(bar=>{
    const dd=bar.querySelector('.rc-dropdown'), more=bar.querySelector('.rc-more');
    if(dd){ while(dd.firstElementChild) bar.appendChild(dd.firstElementChild); dd.remove(); }
    if(more) more.remove();
    bar.style.position='';
    delete bar.dataset.rc;
  });
  document.removeEventListener('click', rcCloseOutside);
}
function rcCloseOutside(e){
  document.querySelectorAll('.rc-dropdown').forEach(dd=>{
    const m=dd.previousElementSibling;
    if(m && !m.contains(e.target) && !dd.contains(e.target)) dd.hidden=true;
  });
}
function rcBuild(){
  if(!rcIsMobile()){ rcRestore(); return; }
  const bar = rcFindBar(); if(!bar || bar.dataset.rc) return;
  bar.dataset.rc='1';
  bar.style.position='';
  const keep = new Set();
  // в шапке читаем: назад, название, размер шрифта + число
  bar.querySelectorAll('[data-action="back"],[data-action="topic-hub"],[data-action="reader-size"]').forEach(el=>keep.add(el));
  const rs = bar.querySelector('#rs-label'); if(rs) keep.add(rs);
  const more = document.createElement('button');
  more.type='button'; more.className='icon-btn rc-more'; more.title='Ещё'; more.textContent='⋯';
  const dd = document.createElement('div'); dd.className='rc-dropdown'; dd.hidden=true;
  bar.appendChild(more); bar.appendChild(dd);
  Array.from(bar.children).forEach(ch=>{
    if(ch===dd||ch===more||keep.has(ch)) return;
    if(ch.matches('button,select,a') || ch.querySelector('button,select,a')) dd.appendChild(ch);
  });
  more.addEventListener('click',e=>{ e.stopPropagation(); dd.hidden=!dd.hidden; });
  document.addEventListener('click', rcCloseOutside);
}
setInterval(()=>{ const bar=rcFindBar(); if(rcIsMobile() && bar) rcBuild(); else rcRestore(); }, 900);
window.addEventListener('resize', ()=>{ const bar=rcFindBar(); if(rcIsMobile() && bar) rcBuild(); else rcRestore(); });
/* ---------- страховка: «Обновить из облака» не роняет неотправленное ---------- */
document.addEventListener('click', e=>{
  const b = e.target && e.target.closest ? e.target.closest('button') : null;
  if(!b || !/Обновить из облака/.test(b.textContent||'')) return;
  if(!window.outbox || !outbox.length) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const push = Array.from(document.querySelectorAll('button')).find(x=>/Отправить локальное в облако/.test(x.textContent||''));
  toast('Сначала выгружаю очередь ('+outbox.length+'), потом обновлю…',{icon:'cloud',dur:5000});
  if(push) push.click();
  setTimeout(()=>b.click(), 1200);
}, true);
/* ---------- фото тем в Storage ---------- */
async function teaTopicRow(t, errors){
  if(!cloud.client) return t;
  const need = isLocalMedia(t.cover) || (Array.isArray(t.notes) && t.notes.some(n => isLocalMedia(n.image)));
  if(!need) return t;
  const owner = `тема «${t.title||'без названия'}»`;
  if(isLocalMedia(t.cover)){
    try{ t.cover = await teaUpload(t.cover); }
    catch(e){ mediaFail(errors, `обложка (${owner})`, e, t.id); }
  }
  if(Array.isArray(t.notes)){
    for(const n of t.notes){
      if(isLocalMedia(n.image)){
        try{ n.image = await teaUpload(n.image); }
        catch(e){ mediaFail(errors, `фото заметки (${owner})`, e, t.id); }
      }
    }
  }
  return t;
}
/* ---------- СЕЙФ ЗАМЕТОК: ничего с бордов не пропадает ---------- */
let NV={}, nvReady=false, nvSaveT=null, nvToastT=0;
const NV_KEY='nv:all';
function nvSave(){ clearTimeout(nvSaveT); nvSaveT=setTimeout(()=>{ try{ vaultPut(NV_KEY, new Blob([JSON.stringify(NV)],{type:'application/json'})); }catch(e){} },400); }
function nvEntry(tid){ if(!NV[tid]) NV[tid]={notes:[],canon:{cast:[],rules:[],violations:[]},chapters:[],tomb:{n:[],r:[],c:[],h:[]}}; return NV[tid]; }
function nvTomb(t){
  const e=nvEntry(t.id); const ct=(t.canon&&t.canon.__tomb)||{};
  return { n:[...new Set([...e.tomb.n,...(ct.n||[])])], r:[...new Set([...e.tomb.r,...(ct.r||[])])],
           c:[...new Set([...e.tomb.c,...(ct.c||[])])], h:[...new Set([...e.tomb.h,...(ct.h||[])])] };
}
function nvUnionById(dst, src){ const m=new Map(); (dst||[]).forEach(x=>m.set(x.id,x)); (src||[]).forEach(x=>m.set(x.id,x)); return Array.from(m.values()); }
function nvLearn(){
  state.topics.forEach(t=>{
    const e=nvEntry(t.id);
    e.notes=nvUnionById(e.notes, t.notes||[]);
    e.chapters=nvUnionById(e.chapters, t.chapters||[]);
    const c=t.canon||{};
    e.canon.cast=nvUnionById(e.canon.cast, c.cast||[]);
    e.canon.rules=nvUnionById(e.canon.rules, c.rules||[]);
    e.canon.violations=nvUnionById(e.canon.violations, c.violations||[]);
    const tb=nvTomb(t); e.tomb=tb;
    t.canon=t.canon||{}; t.canon.__tomb=tb;
  });
  nvSave();
}
function nvGuard(){
  if(!nvReady) return;
  let restored=0;
  state.topics.forEach(t=>{
    const e=NV[t.id]; if(!e) return;
    const tb=nvTomb(t);
    t.notes=t.notes||[]; t.chapters=t.chapters||[]; t.canon=t.canon||{};
    const have=new Set(t.notes.map(x=>x.id));
    e.notes.forEach(n=>{ if(!have.has(n.id)&&!tb.n.includes(n.id)){ t.notes.push(JSON.parse(JSON.stringify(n))); restored++; } });
    const hc=new Set(t.chapters.map(x=>x.id));
    e.chapters.forEach(c=>{ if(!hc.has(c.id)&&!tb.h.includes(c.id)){ t.chapters.push(JSON.parse(JSON.stringify(c))); restored++; } });
    [['cast','c'],['rules','r'],['violations','v']].forEach(([k,b])=>{
      t.canon[k]=t.canon[k]||[];
      const hs=new Set(t.canon[k].map(x=>x.id));
      (e.canon[k]||[]).forEach(x=>{ if(!hs.has(x.id)&&!tb[b==='v'?'r':b].includes(x.id)){ t.canon[k].push(JSON.parse(JSON.stringify(x))); restored++; } });
    });
  });
  if(restored){
    persist();
    state.topics.forEach(t=>dbUpdateTopic(t));
    if(Date.now()-nvToastT>15000){ nvToastT=Date.now(); toast('Сейф вернул '+restored+' записей на борды — ничего не потеряно',{icon:'shield',dur:6000}); }
    if(ui.view==='board') renderIdeaCards();
  }
}
// учим сейф на каждой пользовательской записи
['dbUpdateTopic','dbUpsertTopics'].forEach(name=>{
  const orig=window[name]; if(typeof orig!=='function') return;
  window[name]=function(){ const r=orig.apply(this,arguments); try{ nvLearn(); }catch(e){} return r; };
});
// явные удаления запоминаем как «удалено сознательно», чтобы сейф не воскрешал
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action="note-del"],[data-action="canon-rule-del"],[data-action="canon-cast-del"],[data-action="chap-del"]');
  if(!b) return;
  const t=topicById(ui.topicId); if(!t) return;
  const id=b.dataset.id; const bucket={'note-del':'n','canon-rule-del':'r','canon-cast-del':'c','chap-del':'h'}[b.dataset.action];
  const e2=nvEntry(t.id); e2.tomb[bucket].push(id);
  e2.notes=e2.notes.filter(x=>x.id!==id); e2.chapters=e2.chapters.filter(x=>x.id!==id);
  e2.canon.rules=e2.canon.rules.filter(x=>x.id!==id); e2.canon.cast=e2.canon.cast.filter(x=>x.id!==id);
  t.canon=t.canon||{}; t.canon.__tomb=nvTomb(t);
  nvSave();
},true);
// защита перед каждой отрисовкой + фоновый дозор
['renderIdeaCards','renderGrid','renderThread','renderList'].forEach(name=>{
  const orig=window[name]; if(typeof orig!=='function') return;
  window[name]=function(){ try{ nvGuard(); }catch(e){} return orig.apply(this,arguments); };
});
setInterval(()=>{ try{ nvGuard(); }catch(e){} },2500);
vaultGet(NV_KEY).then(b=>{ if(b){ try{ return b.text().then(s=>{ NV=JSON.parse(s)||{}; }); }catch(e){} } }).then(()=>{ nvReady=true; nvLearn(); nvGuard(); }).catch(()=>{ nvReady=true; });

/* ---------- стрелочки ↑↓ и в полотне, и уборка в галерее ---------- */
const _renderReaderJump=renderReaderPage;
renderReaderPage=function(t){ _renderReaderJump(t); if(ui.view==='thread') mountJumpNav(); };
const _renderGridJump=renderGrid;
renderGrid=function(){ _renderGridJump(); mountJumpNav(); };
/* ---------- доска: предзаполнение + Pinterest + цветные стикеры разных форм ---------- */
const IB_COLORS=[['plain','Без цвета'],['rose','Розовый'],['amber','Янтарный'],['teal','Мятный'],['violet','Сиреневый'],['caramel','Карамель']];
const IB_SHAPES=[['plain','Лист'],['fold','Загнутый уголок'],['tape','Со скотчем'],['tilt','Наклонённый']];
function ibCoverHTML(t){
  const c=t.cover||'';
  if(c.startsWith('art:')) return ART[c.slice(4)]||icon('book',28);
  if(c) return '<img src="'+esc(window.Media ? Media.src(c) : c)+'" alt="">';
  return icon('book',28);
}
function renderIdeaCards(){
  const t=topicById(ui.topicId); const grid=$('#ib-grid'); if(!grid) return;
  if(!t.notes||!t.notes.length){ grid.innerHTML='<div class="ib-empty">Пока пусто. Создай первую карточку ниже.</div>'; return; }
  grid.innerHTML=t.notes.map((n,i)=>{
    const bg = n.image ? (window.Media ? Media.src(n.image) : n.image) : '';
    return `
    <div class="ib-card st-${n.color||'plain'} sh-${n.shape||'plain'}${n.image?' ib-hasbg':''}" data-nid="${esc(n.id)}"${n.image?` style="background-image:url(${esc(JSON.stringify(bg))})"`:''}>
      ${n.image?'<div class="ib-frost"></div>':''}
      <div class="ib-glass">
        <div class="ib-kind">${icon('edit',12)} карточка ${i+1} из ${t.notes.length}</div>
        ${n.title?`<h4>${esc(n.title)}</h4>`:''}
        ${n.text?`<div class="ib-text">${esc(n.text)}</div>`:''}
        <div class="ib-meta">${dateShort(n.ts)}</div>
        <div class="ib-acts">
          ${n.image?`<button class="mini-btn" data-action="lightbox" data-src="${esc(n.image)}" title="Открыть фото">${icon('image',14)}</button>`:''}
          <button class="mini-btn" data-action="note-edit" data-id="${esc(n.id)}" title="Редактировать">${icon('edit',14)}</button>
          <button class="mini-btn" data-action="note-up" data-id="${esc(n.id)}" title="Выше">${icon('up',14)}</button>
          <button class="mini-btn" data-action="note-down" data-id="${esc(n.id)}" title="Ниже">${icon('down',14)}</button>
          <button class="mini-btn danger" data-action="note-del" data-id="${esc(n.id)}" title="Удалить">${icon('trash',14)}</button>
        </div>
      </div>
    </div>`;}).join('');
}
function renderIdeaCreate(editId){
  const box=$('#ib-create'); if(!box) return;
  const t=topicById(ui.topicId);
  const existing=editId?(t.notes||[]).find(n=>n.id===editId):null;
  const isEdit=!!existing;
  let col=(isEdit&&existing.color)?existing.color:'plain';
  let shp=isEdit?(existing.shape||'plain'):IB_SHAPES[Math.floor(Math.random()*IB_SHAPES.length)][0];
  box.innerHTML=`
    <h4>${icon(isEdit?'edit':'plus',16)} ${isEdit?'Редактировать карточку':'Новая карточка'}</h4>
    <input class="input ib-title-input" id="nc-title" placeholder="Заголовок (опционально)" value="${isEdit?esc(existing.title||''):''}">
    <textarea class="ib-ta thin-scroll" id="nc-text" placeholder="Идея, правило, референс, характер…">${isEdit?esc(existing.text||''):''}</textarea>
    <div class="ib-colors" id="nc-colors">${IB_COLORS.map(([k,label])=>`<button type="button" class="ib-sw st-${k} ${col===k?'on':''}" data-nc-color="${esc(k)}" title="${label}"></button>`).join('')}</div>
    <div class="ib-shapes" id="nc-shapes">${IB_SHAPES.map(([k,label])=>`<button type="button" class="ib-shp sh-${k} ${shp===k?'on':''}" data-nc-shape="${esc(k)}" title="${label}"></button>`).join('')}</div>
    <div class="ib-form-row">
      <button class="btn btn-soft btn-sm" id="nc-img">${icon('image',14)} ${isEdit&&existing.image?'Картинка прикреплена':'Картинка'}</button>
      <span style="flex:1"></span>
      ${isEdit?`<button class="btn btn-soft btn-sm" data-action="note-edit-cancel">Отмена</button>`:''}
      <button class="btn btn-primary btn-sm" id="nc-save">${icon('check',14)} ${isEdit?'Сохранить':'Добавить'}</button>
    </div>`;
  let img=(isEdit&&existing.image)?existing.image:'';
  $('#nc-colors').addEventListener('click',e=>{
    const b=e.target.closest('[data-nc-color]'); if(!b) return;
    col=b.dataset.ncColor;
    box.querySelectorAll('.ib-sw').forEach(x=>x.classList.toggle('on',x.dataset.ncColor===col));
    play('ui');
  });
  $('#nc-shapes').addEventListener('click',e=>{
    const b=e.target.closest('[data-nc-shape]'); if(!b) return;
    shp=b.dataset.ncShape;
    box.querySelectorAll('.ib-shp').forEach(x=>x.classList.toggle('on',x.dataset.ncShape===shp));
    play('ui');
  });
  $('#nc-img').addEventListener('click',()=>pickFile('image/*',async f=>{
    try{
      if(window.StorageGuard && !(await StorageGuard.ensure(0))) return;
      const raw=await fileToDataURL(f,1200,.8);
      img=window.Media ? await Media.storeDataUrl(raw,{name:f.name,type:f.type}) : raw;
      $('#nc-img').innerHTML=icon('image',14)+' Картинка прикреплена'; play('pop');
    }catch(e){ if(window.StorageGuard) StorageGuard.fail('media'); }
  }));
  $('#nc-save').addEventListener('click',()=>{
    const title=$('#nc-title').value.trim();
    const text=$('#nc-text').value.trim();
    if(!title&&!text&&!img){ toast('Заполни хотя бы заголовок, текст или картинку',{icon:'edit'}); play('error'); return; }
    if(isEdit){ existing.title=title; existing.text=text; existing.image=img; existing.color=col; existing.shape=shp; }
    else { t.notes.push({id:uuid(),title,text,image:img,color:col,shape:shp,ts:Date.now()}); }
    persist(); dbUpdateTopic(t); renderIdeaCards(); renderIdeaCreate(); play('success');
    toast(isEdit?'Карточка обновлена':'Карточка добавлена',{icon:'check'});
  });
  if(isEdit) setTimeout(()=>{ const ta=$('#nc-text'); if(ta) ta.focus(); },60);
}
function openIdeaBoard(){
  const t=topicById(ui.topicId); if(!t) return;
  if(window.__teaResetThreadBar) window.__teaResetThreadBar();
  t.notes=t.notes||[];
  ui.view='board';
  if(typeof mountJumpNav==='function') mountJumpNav();
  $('#main').innerHTML=`
    <div class="ib-wrap">
      <div class="ib-top">
        <button class="icon-btn" data-action="back" title="К альбомам">${icon('back',20)}</button>
        <div class="ib-title">Доска идей</div>
        <button class="btn btn-soft btn-sm" data-action="board-to-thread">${icon('chat',14)} К переписке</button>
      </div>
      <div class="ib-hero">
        <div class="ib-cover">${ibCoverHTML(t)}</div>
        <div class="ib-hero-txt">
          <span class="ib-stage ${t.stage==='fic'?'fic':''}">${t.stage==='fic'?'этап: текст':'этап: идея'}</span>
          <h3>${esc(t.title)}</h3>
          <p>${esc(t.desc||'Сюжет пока не описан — открой «О теме» и добавь его сюда.')}</p>
          <div class="ib-hero-acts">
            <button class="btn btn-soft btn-sm" data-action="edit-topic" data-id="${esc(t.id)}">${icon('sliders',14)} О теме</button>
            <button class="btn btn-soft btn-sm" data-action="open-canon">${icon('shield',14)} Канон</button>
            <span class="ib-count">${t.notes.length} карточек</span>
          </div>
        </div>
      </div>
      <div class="ib-grid" id="ib-grid"></div>
      <div class="ib-create" id="ib-create"></div>
    </div>`;
  renderIdeaCards();
  renderIdeaCreate();
  window.scrollTo(0,0);
  requestAnimationFrame(()=>window.scrollTo(0,0));
}
/* ---------- найти и заменить в правке + имена из Канона ---------- */
function efRx(s){ return new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'); }
function efTouchDraft(){
  const ta=$('#ef-ta'); if(!ta||!efState) return;
  prefs.editFull={id:efState.id,body:ta.value}; LS.set(K.prefs,prefs);
  const c=$('#ef-cnt'); if(c) c.textContent=fmt(ta.value.length)+' знаков';
}
function efReplaceOne(){
  const ta=$('#ef-ta'), q=$('#ef-q'), r=$('#ef-r');
  if(!ta||!q||!efState||!q.value||!efState.matches.length) return;
  const i=efState.idx, pos=efState.matches[i], rep=r?r.value:'';
  ta.value=ta.value.slice(0,pos)+rep+ta.value.slice(pos+q.value.length);
  efTouchDraft();
  efBuild(q.value);
  if(efState.matches.length){ efState.idx=Math.min(i,efState.matches.length-1); efJump(0); }
  efPaint(); play('ui');
  const qn=$('#ef-q'); if(qn && !efState.matches.length) toast('Больше совпадений нет',{icon:'check'});
}
function efReplaceAll(){
  const ta=$('#ef-ta'), q=$('#ef-q'), r=$('#ef-r');
  if(!ta||!q||!q.value) return;
  const rx=efRx(q.value), n=(ta.value.match(rx)||[]).length;
  if(!n){ toast('Нечего заменять',{icon:'search'}); return; }
  const rep=r?r.value:'';
  ta.value=ta.value.replace(rx, ()=>rep);
  efTouchDraft(); efBuild(q.value); efPaint();
  toast('Заменено: '+n,{icon:'check'}); play('success');
}
const _efClickBase=efClick;
efClick=function(e){
  const b=e.target.closest('[data-ef]');
  if(b){
    if(b.dataset.ef==='repl'){ efReplaceOne(); return; }
    if(b.dataset.ef==='repl-all'){ efReplaceAll(); return; }
  }
  _efClickBase(e);
};
function openEditFull(m){
  if(!m) return;
  efState={id:m.id,matches:[],idx:0};
  const t=topicById(m.topicId);
  const cast=(t&&canonOf(t).cast)||[];
  const names=[...new Set([...cast.map(p=>p.name), state.profiles.a.name, state.profiles.b.name])].filter(Boolean);
  const root=$('#modal-root');
  root.innerHTML=`<div class="editfull" id="editfull">
    <div class="ef-head">
      <button class="icon-btn" data-ef="close" title="Свернуть">${icon('x',18)}</button>
      <span class="ef-title">Правка · ${esc(P(m.author).name)}</span>
      <span class="ef-count" id="ef-count"></span>
    </div>
    <div class="ef-search">
      ${icon('search',15)}
      <input class="input" id="ef-q" placeholder="Найти в правке…" autocomplete="off">
      <button class="mini-btn" data-ef="prev" title="Предыдущее (Shift+Enter)">${icon('up',14)}</button>
      <button class="mini-btn" data-ef="next" title="Следующее (Enter)">${icon('down',14)}</button>
    </div>
    <div class="ef-replace">
      ${icon('edit',15)}
      <input class="input" id="ef-r" placeholder="Заменить на…" autocomplete="off">
      <button class="mini-btn" data-ef="repl" title="Заменить текущее совпадение">1×</button>
      <button class="mini-btn" data-ef="repl-all" title="Заменить все совпадения">Все</button>
    </div>
    ${names.length?`<div class="ef-names" id="ef-names">${names.map(n=>`<button type="button" class="ef-name" data-ef-name="${esc(n)}" title="Подставить в «заменить»">${esc(n)}</button>`).join('')}</div>`:''}
    <textarea class="ef-ta thin-scroll" id="ef-ta">${esc(m.body||'')}</textarea>
    <div class="ef-foot">
      ${fmtBarHTML('ef-ta')}
      <span class="cnt" id="ef-cnt"></span>
      <button class="btn btn-soft btn-sm" data-ef="cancel">Отмена</button>
      <button class="btn btn-primary btn-sm" data-ef="save">${icon('check',14)} Сохранить</button>
    </div>
  </div>`;
  const ta=$('#ef-ta');
  if(prefs.editFull&&prefs.editFull.id===m.id) ta.value=prefs.editFull.body;
  const efDraft=debounce(()=>{ prefs.editFull={id:m.id,body:ta.value}; LS.set(K.prefs,prefs); },300);
  const updCnt=()=>{ $('#ef-cnt').textContent=fmt(ta.value.length)+' знаков'; efDraft();
    const q0=$('#ef-q'); if(q0 && q0.value) efBuild(q0.value); };
  ta.addEventListener('input',updCnt); updCnt();
  root.onclick=efClick;
  const q=$('#ef-q');
  q.addEventListener('input',debounce(()=>efBuild(q.value),150));
  q.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); efJump(e.shiftKey?-1:1); } });
  const nm=$('#ef-names');
  if(nm) nm.addEventListener('click',e=>{
    const b=e.target.closest('[data-ef-name]'); if(!b) return;
    const r=$('#ef-r'); if(r){ r.value=b.dataset.efName; r.focus(); }
    play('ui');
  });
  efFit=()=>{ const el=$('#editfull'); if(el&&window.visualViewport) el.style.height=window.visualViewport.height+'px'; };
  efFit(); if(window.visualViewport) window.visualViewport.addEventListener('resize',efFit);
  setTimeout(()=>ta.focus(),80);
}
/* ---------- компактная галерея (финальная): только телефон, всё инлайном ---------- */
Object.assign(IC,{ bookmarkPlus:'<path d="M6 3h12v18l-6-4-6 4z"/><path d="M12 8v6M9 11h6"/>' });
const isNarrowGC=()=>window.matchMedia('(max-width:760px)').matches;
const _renderGalleryGC=renderGallery;
renderGallery=function(){
  _renderGalleryGC();
  if(ui.view!=='gallery'||!isNarrowGC()) return;
  const main=$('#main');
  const hero=main.firstElementChild;
  if(hero&&hero.lastElementChild){
    const stats=hero.lastElementChild;
    stats.style.cssText+=';display:flex;flex-wrap:nowrap;gap:6px;overflow:visible';
    Array.from(stats.children).forEach(c=>{
      c.style.cssText+=';flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 6px';
      const b=c.querySelector('b'), s=c.querySelector('span');
      if(b) b.style.cssText+=';font-size:clamp(13px,4.6vw,17px);line-height:1.1;white-space:nowrap';
      if(s) s.style.cssText+=';font-size:11px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%';
    });
  }
  const sw=main.querySelector('.search-wrap'), sel=main.querySelector('select'), nb=main.querySelector('.btn-primary');
  const vb=document.getElementById('views-bar');
  if(sw&&sel&&nb){
    const old=document.getElementById('gc-row'); if(old) old.remove();
    const row=document.createElement('div'); row.id='gc-row';
    row.style.cssText='display:flex;flex-wrap:nowrap;align-items:stretch;gap:8px;margin:12px 0;max-width:100%;overflow-x:auto;scrollbar-width:none';
    const CELL=';flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:9px 4px;margin:0;border-radius:14px;position:relative;overflow:hidden';
    const SKIN=';background:var(--surface2);border:1px solid var(--line)';
    const CAP='font-size:9.5px;font-weight:800;letter-spacing:.3px;line-height:1;color:var(--ink3)';
    const inp=sw.querySelector('input'), sico=sw.querySelector('svg');
    sw.style.cssText+=CELL+SKIN;
    if(sico) sico.style.cssText+=';position:static;transform:none;margin:0;color:var(--ink2)';
    const scap=document.createElement('span'); scap.style.cssText=CAP; scap.textContent='поиск'; sw.appendChild(scap);
    if(inp){
      inp.style.cssText+=';position:absolute;inset:0;width:100%;height:100%;opacity:0;padding:0 12px;border:none;border-radius:14px;background:var(--surface);color:var(--ink);font-size:14px';
      sw.addEventListener('focusin',()=>{ inp.style.opacity='1'; scap.style.display='none'; if(sico) sico.style.display='none'; sw.style.flex='2.2 1 0'; },{capture:true});
      sw.addEventListener('focusout',()=>{ inp.style.opacity='0'; scap.style.display=''; if(sico) sico.style.display=''; sw.style.flex='1 1 0'; },{capture:true});
    }
    const sc=document.createElement('div');
    sc.style.cssText=CELL+SKIN;
    sc.innerHTML=icon('down',17)+'<span style="'+CAP+'">порядок</span>';
    sel.style.cssText+=';position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;padding:0;border:none';
    sel.title='Порядок сортировки';
    sc.appendChild(sel);
    nb.style.cssText+=CELL+';border:none;color:#fff';
    nb.innerHTML=icon('plus',18)+'<span style="'+CAP+';color:#fff">новая</span>';
    nb.title='Новая тема';
    row.append(sw,sc,nb);
    if(vb){
      const lb=vb.querySelector('.vb-label'); if(lb) lb.remove();
      const sv=vb.querySelector('[data-action="view-save"]');
      if(sv){
        sv.style.cssText+=CELL+SKIN;
        sv.innerHTML=icon('bookmarkPlus',17)+'<span style="'+CAP+'">вид+</span>';
        sv.title='Сохранить текущий вид';
        row.appendChild(sv);
      }
      vb.querySelectorAll('.chip').forEach(c=>{ c.style.cssText+=';flex:1 1 auto;min-width:0;margin:0'; row.appendChild(c); });
      vb.remove();
    }
    const st=Array.from(main.querySelectorAll('button')).find(b=>/^Все\b/.test((b.textContent||'').trim()));
    if(st&&st.parentElement) main.insertBefore(row,st.parentElement); else main.appendChild(row);
  }
  const allBtn=Array.from(main.querySelectorAll('button')).find(b=>/^Все\b/.test((b.textContent||'').trim()));
  if(allBtn&&allBtn.parentElement){
    const r=allBtn.parentElement;
    r.style.cssText+=';display:flex;flex-wrap:wrap;overflow:visible;gap:8px;margin-top:4px';
    Array.from(r.children).forEach(c=>{ c.style.cssText+=';flex:0 0 auto'; });
  }
  const tb=main.querySelector('.toolbar');
  if(tb&&!tb.children.length) tb.style.display='none';
};
window.addEventListener('resize',debounce(()=>{ if(ui.view==='gallery') renderGallery(); },220));
/* ---------- конфиг облака: localStorage, #cfg=... и JSON ---------- */
function cloudCfgFromObject(obj){
  if(!obj || typeof obj!=='object') return null;
  const url=String(obj.url||obj.projectUrl||obj.project_url||'').trim().replace(/\/+$/,'');
  const key=String(obj.key||obj.anonKey||obj.anon_key||'').trim();
  if(!/^https:\/\/.+/i.test(url) || key.length<20) return null;
  return {url,key};
}
function cloudCfgFromText(text){
  const raw=String(text||'').trim();
  if(!raw) return null;
  if(raw[0]==='{'){
    try{ return cloudCfgFromObject(JSON.parse(raw)); }catch(e){ return null; }
  }
  let decoded=raw;
  try{ decoded=decodeURIComponent(raw); }catch(e){}
  if(decoded[0]==='{'){
    try{ return cloudCfgFromObject(JSON.parse(decoded)); }catch(e){ return null; }
  }
  try{
    let b64=decoded.replace(/-/g,'+').replace(/_/g,'/');
    while(b64.length%4) b64+='=';
    return cloudCfgFromObject(JSON.parse(atob(b64)));
  }catch(e){ return null; }
}
function cloudCfgB64(cfg){
  return btoa(JSON.stringify(cfg)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function cloudCfgSame(a, b){ return !!(a && b && a.url===b.url && a.key===b.key); }
function saveCloudCfg(cfg, note, opts={}){
  if(!cfg) return false;
  const saved = cloudCfgFromObject(cloud.creds);
  const changed = !!(saved && !cloudCfgSame(saved, cfg));
  if(changed && !opts.force){
    confirmModal({
      title:'Заменить сохранённый конфиг?',
      text:'В этом браузере уже сохранён другой Project URL или anon-ключ. Новый конфиг заменит его.',
      okLabel:'Заменить',
      danger:true,
      onOk:()=>saveCloudCfg(cfg, note, {...opts, force:true})
    });
    return false;
  }
  if(cloud.client && !cloud.needsLogin && !opts.force){
    toast('Сначала отключите текущее облако, потом сохраните другой конфиг.',{icon:'warning',dur:7000});
    return false;
  }
  if(cloud.client && opts.force && typeof disconnectCloud==='function') disconnectCloud();
  window.__teaCfgPending=null;
  cloudDown=false; cloudProbeErrors=0;
  cloud.creds={url:cfg.url,key:cfg.key};
  LS.set(K.cloud,cloud.creds);
  const u=$('#sb-url'), k=$('#sb-key');
  if(u) u.value=cfg.url;
  if(k) k.value=cfg.key;
  if(note) toast(note,{icon:'cloud'});
  if($('#drawer') && $('#drawer').classList.contains('show')) renderDrawer();
  if(opts.connect && typeof connectCloud==='function') setTimeout(()=>connectCloud(cfg.url,cfg.key),0);
  return true;
}
function saveCloudCfgFromForm(){
  const u=$('#sb-url'), k=$('#sb-key');
  const cfg=cloudCfgFromObject({url:u?u.value:'',key:k?k.value:''});
  if(!cfg){ toast('Проверьте URL и ключ — обе строки из Project Settings → API.',{icon:'cloud'}); play('error'); return false; }
  const saved=cloudCfgFromObject(cloud.creds);
  return saveCloudCfg(cfg, saved && cloudCfgSame(saved,cfg) ? 'Этот конфиг уже сохранён' : 'Конфиг сохранён — можно подключать облако');
}
function clearCloudCfg(){
  const saved=cloudCfgFromObject(cloud.creds);
  if(!saved){ toast('Сохранённого конфига нет',{icon:'cloud'}); return; }
  confirmModal({
    title:'Очистить конфиг облака?',
    text:'Project URL и anon-ключ будут удалены из этого браузера. Облако отключится, архив останется локально.',
    okLabel:'Очистить',
    danger:true,
    onOk:async()=>{
      if(cloud.client && typeof cloudLogout==='function') await cloudLogout();
      else if(cloud.client && typeof disconnectCloud==='function') disconnectCloud();
      window.__teaCfgPending=null;
      cloudDown=false; cloudProbeErrors=0;
      cloud.creds={url:'',key:''};
      LS.del(K.cloud);
      const u=$('#sb-url'), k=$('#sb-key');
      if(u) u.value='';
      if(k) k.value='';
      if($('#drawer') && $('#drawer').classList.contains('show')) renderDrawer();
      toast('Конфиг облака очищен',{icon:'unlock'});
    }
  });
}
function resolvePendingCloudCfg(){
  const cfg=window.__teaCfgPending;
  if(!cfg) return;
  if(document.querySelector('.scrim')){ setTimeout(resolvePendingCloudCfg, 400); return; }
  window.__teaCfgPending=null;
  confirmModal({
    title:'Заменить сохранённый конфиг?',
    text:'По ссылке пришёл другой Project URL или anon-ключ. Заменить сохранённый конфиг?',
    okLabel:'Заменить',
    danger:true,
    onOk:()=>saveCloudCfg(cfg,'Новый конфиг облака сохранён',{force:true,connect:true}),
    onCancel:()=>{
      const saved=cloudCfgFromObject(cloud.creds);
      if(!cloud.client && saved && typeof connectCloud==='function') connectCloud(saved.url,saved.key,true);
      toast('Оставлен текущий конфиг',{icon:'cloud'});
    }
  });
}
function cloudCfgLink(){
  const u=$('#sb-url'), k=$('#sb-key');
  const cfg=cloudCfgFromObject({url:u?u.value:'',key:k?k.value:''}) || cloud.creds;
  if(!cfg || !cfg.url || !cfg.key) return '';
  return location.href.split('#')[0]+'#cfg='+cloudCfgB64(cfg);
}
function copyCloudCfgLink(){
  const link=cloudCfgLink();
  if(!link){ toast('Сначала заполните Project URL и anon public key.',{icon:'warning'}); play('error'); return; }
  copyText(link,'Ссылка-конфиг скопирована — откройте её на телефоне');
}
function importCloudCfgFile(){
  pickFile('.json,application/json', async f=>{
    let cfg=null;
    try{ cfg=cloudCfgFromText(await f.text()); }catch(e){}
    if(!cfg){ toast('В файле нет корректного конфига: нужны url и key.',{icon:'warning',dur:7000}); play('error'); return; }
    saveCloudCfg(cfg,'Конфиг облака сохранён — нажмите «Подключить облако»');
  });
}
function cloudCfgFromHash(){
  const m=location.hash.match(/^#cfg=(.+)$/i);
  if(!m) return false;
  const cfg=cloudCfgFromText(m[1]);
  try{ history.replaceState(null,'',location.pathname+location.search); }catch(e){}
  if(!cfg){ toast('В ссылке нет корректного конфига облака.',{icon:'warning',dur:7000}); play('error'); return false; }
  const saved=cloudCfgFromObject(cloud.creds);
  if(saved && !cloudCfgSame(saved,cfg)){
    window.__teaCfgPending=cfg;
    window.__teaCfgBootPending = !window.__teaInitDone;
    setTimeout(resolvePendingCloudCfg, 0);
    return true;
  }
  if(saved && cloud.client && !cloud.needsLogin){
    toast('Этот конфиг уже подключён',{icon:'check'});
    return true;
  }
  saveCloudCfg(cfg,'Конфиг облака сохранён');
  setTimeout(()=>{ if(!document.querySelector('.scrim') && typeof openDrawer==='function') openDrawer(); },300);
  return true;
}
window.addEventListener('hashchange',()=>{ cloudCfgFromHash(); });
cloudCfgFromHash();
/* ---------- импорт ВК-архива: альбомы + комментарии ---------- */
if(!prefs.vkMap) prefs.vkMap={};
function vkImportPick(){
  pickFile('application/json,.json',async f=>{
    let j; try{ j=JSON.parse(await f.text()); }catch(e){ toast('Файл не читается как JSON',{icon:'warning'}); play('error'); return; }
    const list=Array.isArray(j)?j:(j.topics||[]);
    if(!list.length){ toast('В файле нет тем',{icon:'warning'}); play('error'); return; }
    vkMapDialog(list);
  });
}
function vkMapDialog(list){
  const authors=[...new Set(list.flatMap(t=>(t.messages||[]).map(m=>m.vkAuthor||'').filter(Boolean)))];
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog"><div class="dlg-head"><h3>${icon('download',18)} Импорт из ВК: ${list.length} тем</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="d-note">Кто есть кто в комментариях. Выбор запомнится для следующих импортов.</div>
      ${authors.length?authors.map(a=>`<div class="field"><label>${esc(a)}</label><select class="select" data-vk="${esc(a)}">
        <option value="a" ${(prefs.vkMap[a]||'')==='a'?'selected':''}>${esc(state.profiles.a.name)}</option>
        <option value="b" ${prefs.vkMap[a]==='b'?'selected':''}>${esc(state.profiles.b.name)}</option>
        <option value="skip" ${prefs.vkMap[a]==='skip'?'selected':''}>Не импортировать</option></select></div>`).join(''):'<div class="d-note">Комментариев нет — импортируются только фото-альбомы.</div>'}
      <div class="switch-row"><span>Пропускать темы с совпадающим названием</span><button class="switch on" id="vk-skip" role="switch" aria-checked="true"></button></div>
    </div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="vk-go">${icon('check',15)} Импортировать</button></div></div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
  const sw=root.querySelector('#vk-skip');
  sw.addEventListener('click',()=>{ const on=!sw.classList.contains('on'); sw.classList.toggle('on',on); sw.setAttribute('aria-checked',String(on)); });
  root.querySelector('#vk-go').addEventListener('click',()=>{
    const map={}; root.querySelectorAll('[data-vk]').forEach(s=>{ map[s.dataset.vk]=s.value; });
    prefs.vkMap=Object.assign(prefs.vkMap,map); LS.set(K.prefs,prefs);
    const skip=sw.classList.contains('on');
    closeModal(); vkRun(list,map,skip);
  });
}
async function vkRun(list,map,skip){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim"><div class="dialog"><div class="dlg-head"><h3>${icon('download',18)} Импорт из ВК</h3></div>
    <div class="dlg-body"><div class="import-meta" id="vk-prog">Начинаю…</div></div></div></div>`;
  const prog=root.querySelector('#vk-prog');
  let tCount=0,mCount=0;
  for(let i=0;i<list.length;i++){
    const t=list[i];
    const title=String(t.title||'Без названия').trim();
    prog.textContent='Тема '+(i+1)+'/'+list.length+' · '+title;
    if(skip&&state.topics.some(x=>(x.title||'').trim().toLowerCase()===title.toLowerCase())) continue;
    const tid=uuid();
    const mm=(t.messages||[]).filter(m=>m.body);
    const base=mm.length?Math.min(...mm.map(m=>m.ts||0)):Date.now();
    const msgs=[];
    if(t.cover) msgs.push({id:uuid(),topicId:tid,author:'a',body:'',image:t.cover,ts:(base||Date.now())-1000});
    mm.forEach(m=>{
      const who=map[m.vkAuthor||'']||'a'; if(who==='skip') return;
      msgs.push({id:uuid(),topicId:tid,author:who,body:m.body,ts:m.ts||((base||Date.now())+msgs.length*1000)});
    });
    if(!msgs.length) continue;
    const topic={id:tid,title,desc:'Импортировано из ВК',cover:t.cover||'',status:'active',stage:'fic',notes:[],pins:{},sort:state.topics.length,createdAt:Date.now()};
    state.topics.push(topic); state.messages.push(...msgs);
    persist(); dbInsertTopic(topic); dbInsertMsgs(msgs);
    tCount++; mCount+=msgs.length;
    await new Promise(r=>setTimeout(r,40));
  }
  closeModal(); renderGallery(); goGallery();
  toast('Импортировано тем: '+tCount+', сообщений: '+mCount,{icon:'check',dur:7000}); play('success');
}
/* ---------- доска не отпускает: чужая перерисовка не уводит в чат ---------- */
(function(){
  const keepBoard=()=>{ if(!document.querySelector('#ib-grid')) openIdeaBoard(); };
  const baseThread=renderThread;
  renderThread=function(sb){
    if(ui.view==='board'){ keepBoard(); return; }
    return baseThread.apply(this,arguments);
  };
  const baseReader=renderReaderPage;
  renderReaderPage=function(t){
    if(ui.view==='board'){ keepBoard(); return; }
    return baseReader.apply(this,arguments);
  };
})();
/* ---------- очередь подписки: телефон ляжет в push_subs даже после сетевого сбоя ---------- */
const PUSH_PENDING_KEY='tea-push-pending';
function pushPendingSave(j){ try{ localStorage.setItem(PUSH_PENDING_KEY, JSON.stringify(j)); }catch(e){} }
function pushPendingLoad(){ try{ return JSON.parse(localStorage.getItem(PUSH_PENDING_KEY)||'null'); }catch(e){ return null; } }
function pushPendingClear(){ try{ localStorage.removeItem(PUSH_PENDING_KEY); }catch(e){} }
async function pushFlushPending(){
  if(!cloud.client||!cloud.userEmail) return;
  const j=pushPendingLoad(); if(!j||!j.endpoint) return;
  const {error}=await cloud.client.from('push_subs').upsert({endpoint:j.endpoint,owner:cloud.userEmail,p256dh:j.keys&&j.keys.p256dh,auth:j.keys&&j.keys.auth});
  if(!error) pushPendingClear();
}
const _pushSubscribeQueue=pushSubscribe;
pushSubscribe=async function(){
  const r=await _pushSubscribeQueue();
  try{
    const reg=await navigator.serviceWorker.ready;
    const sub=await reg.pushManager.getSubscription();
    if(sub) pushPendingSave(sub.toJSON());
    await pushFlushPending();
  }catch(e){}
  return r;
};
const _wdUpFlush=wdUp;
wdUp=function(){ const r=_wdUpFlush.apply(this,arguments); pushFlushPending(); return r; };
const _cloudProceedFlush=cloudProceed;
cloudProceed=async function(){ const r=await _cloudProceedFlush.apply(this,arguments); pushFlushPending(); return r; };
window.addEventListener('online',()=>pushFlushPending());
window.addEventListener('load',()=>setTimeout(pushFlushPending,1500));
/* ---------- возврат полоски полотна: v4, репарентинг в body ---------- */
(function(){
  let last=null, home=null;
  const PROPS=['display','opacity','visibility','transform','position','top','left','right','width','z-index','margin'];
  /* Перенос узла в DOM сбрасывает фокус — а в шапке живёт поиск по теме,
     куда человек печатает. Возвращаем фокус и позицию курсора после переезда. */
  const moveKeepFocus=(b,move)=>{
    const a=document.activeElement;
    const keep=(a&&a!==b&&b.contains(a))?{el:a,s:a.selectionStart,e:a.selectionEnd}:null;
    move();
    if(keep&&keep.el.isConnected&&document.activeElement!==keep.el){
      try{ keep.el.focus({preventScroll:true}); }catch(err){ keep.el.focus(); }
      if(typeof keep.s==='number'&&keep.s>=0){ try{ keep.el.setSelectionRange(keep.s,keep.e); }catch(err){} }
    }
  };
  const barShow=b=>{
    if(!home&&b.parentElement!==document.body) home={parent:b.parentElement,next:b.nextSibling};
    if(b.parentElement!==document.body) moveKeepFocus(b, ()=>document.body.appendChild(b));
    const hdr=document.querySelector('#app-header');
    const hh=(hdr&&hdr.getBoundingClientRect().height)||0;
    b.style.setProperty('position','fixed','important');
    b.style.setProperty('top',Math.round(hh)+'px','important');
    b.style.setProperty('left','0','important');
    b.style.setProperty('right','0','important');
    b.style.setProperty('width','100%','important');
    b.style.setProperty('z-index','80','important');
    b.style.setProperty('display','flex','important');
    b.style.setProperty('opacity','1','important');
    b.style.setProperty('visibility','visible','important');
    b.style.setProperty('transform','none','important');
  };
  const barFree=b=>{
    PROPS.forEach(p=>b.style.removeProperty(p));
    if(home&&b.parentElement===document.body){
      const nx=(home.next&&home.next.parentElement===home.parent)?home.next:null;
      moveKeepFocus(b, ()=>{ home.parent.insertBefore(b,nx); });
      home=null;
    }
  };
  window.__teaResetThreadBar=()=>{
    const b=document.querySelector('body > .thread-top');
    if(b){ PROPS.forEach(p=>b.style.removeProperty(p)); b.remove(); }
    home=null; last=null;
  };
  document.addEventListener('scroll',e=>{
    if(ui.view!=='thread') return;
    const b=document.querySelector('.thread-top'); if(!b) return;
    const t=e.target;
    const y=(t===document||t===window||t===document.documentElement)?window.scrollY:(t.scrollTop||0);
    if(last===null){ last=y; return; }
    const dy=y-last; last=y;
    if(dy<-6) barShow(b); else if(dy>6) barFree(b);
  },true);
  const baseRR=renderReaderPage;
  renderReaderPage=function(t){ last=null; home=null; return baseRR.apply(this,arguments); };
})();
/* ---------- кнопка «В начало» для развёрнутых длинных сообщений (v2) ---------- */
(function(){
  const base=msgHTML;
  msgHTML=function(m){
    const html=base(m);
    const long=(m.body||'').length>COLLAPSE_AT;
    const expanded=ui.expanded&&ui.expanded.has(m.id);
    if(long&&expanded&&html.indexOf('msg-jump-top')<0&&html.indexOf('Свернуть</button>')>=0){
      return html.replace('Свернуть</button>',
        'Свернуть</button><button class="msg-jump-top" data-action="msg-jump-top" data-id="'+m.id+'" title="В начало сообщения">'+icon('up',14)+' В начало</button>');
    }
    return html;
  };
})();
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action="msg-jump-top"]');
  if(!b) return;
  const el=document.querySelector('.msg[data-id="'+b.dataset.id+'"]');
  if(el) el.scrollIntoView({block:'start',behavior:'smooth'});
});
/* ---------- возврат на доску после F5: проверяем сохранённый ID при загрузке ---------- */
(function(){
  const saved=LS.get('tea4two.board','');
  if(!saved) return;
  let tries=0;
  const t=setInterval(()=>{
    tries++;
    if(ui.view==='board'){ clearInterval(t); return; }
    if(state.topics.length && topicById(saved)){
      clearInterval(t);
      ui.topicId=saved;
      openIdeaBoard();
    }
    if(tries>40) clearInterval(t);
  },500);
})();
/* ---------- доска: мороз через MutationObserver (независимо от обёрток) ---------- */
(function(){
  const srcOf=(card)=>{
    const img=card.querySelector('.ib-img')||card.querySelector('img');
    if(img){ const s=img.getAttribute('src'); if(s) return {src:s, img}; }
    const bg=card.style.backgroundImage;
    if(bg){ const m=bg.match(/url\(["']?(.*?)["']?\)/); if(m&&m[1]) return {src:m[1], img:null}; }
    return null;
  };
  const addTextToggle=(card,txt)=>{
    if(card.querySelector('.ib-more')) return;
    requestAnimationFrame(()=>{
      if(card.querySelector('.ib-more') || txt.scrollHeight <= txt.clientHeight + 2) return;
      const b=document.createElement('button');
      b.className='ib-more'; b.type='button'; b.textContent='Показать больше';
      b.setAttribute('aria-expanded','false');
      b.addEventListener('click',()=>{
        const open=card.classList.toggle('ib-open');
        b.textContent=open?'Свернуть':'Показать больше';
        b.setAttribute('aria-expanded', String(open));
      });
      txt.insertAdjacentElement('afterend',b);
    });
  };
  const enhance=(card)=>{
    const txt=card.querySelector('.ib-text');
    if(txt) addTextToggle(card,txt);
    const info=srcOf(card); if(!info) return;
    if(info.img){
      card.classList.add('ib-hasbg');
      card.style.backgroundImage='url("'+info.src+'")';
      card.style.backgroundSize='cover'; card.style.backgroundPosition='center';
      info.img.remove();
    }
    card.style.position='relative'; card.style.overflow='hidden';
    let frost=card.querySelector(':scope > .ib-frost');
    if(!frost){
      frost=document.createElement('div'); frost.className='ib-frost';
      frost.style.cssText='position:absolute;inset:-12px;z-index:0;pointer-events:none;background-image:url("'+info.src+'");background-size:cover;background-position:center;filter:blur(6px) saturate(1.15) brightness(.95)';
      card.insertBefore(frost,card.firstChild);
      const scrim=document.createElement('div'); scrim.className='ib-scrim';
      scrim.style.cssText='position:absolute;inset:0;background:linear-gradient(180deg,rgba(22,15,13,.06) 0%,rgba(22,15,13,.30) 60%,rgba(22,15,13,.52) 100%)';
      frost.appendChild(scrim);
    }
    const glass=card.querySelector('.ib-glass');
    if(glass){ glass.style.position='relative'; glass.style.zIndex='1'; }
  };
  const grid=document.getElementById('ib-grid');
  if(grid){
    const obs=new MutationObserver(()=>{ grid.querySelectorAll('.ib-card').forEach(enhance); });
    obs.observe(grid,{childList:true,subtree:true});
    grid.querySelectorAll('.ib-card').forEach(enhance);
  }
  const origOpen=openIdeaBoard;
  openIdeaBoard=function(){ origOpen(); setTimeout(()=>{ const g=document.getElementById('ib-grid'); if(g) g.querySelectorAll('.ib-card').forEach(enhance); },100); };
})();
