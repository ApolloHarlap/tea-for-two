'use strict';
/* ---------- Ночная копия: снимок раз в сутки + файл ---------- */
const NB={db:null,ok:false,
  open(){return new Promise(res=>{ if(!('indexedDB' in window))return res(false);
    let rq; try{rq=indexedDB.open('tea4two-guard',1);}catch(e){return res(false);}
    rq.onupgradeneeded=e=>{const db=e.target.result; if(!db.objectStoreNames.contains('snaps'))db.createObjectStore('snaps',{keyPath:'id'});};
    rq.onsuccess=()=>{NB.db=rq.result;NB.ok=true;res(true);};
    rq.onerror=()=>res(false); rq.onblocked=()=>res(false);});},
  tx(mode,op){return new Promise(res=>{ if(!NB.ok)return res(null);
    try{let out;const t=NB.db.transaction('snaps',mode);const r=op(t.objectStore('snaps'));
      if(r)r.onsuccess=()=>out=r.result;
      t.oncomplete=()=>res(out===undefined?true:out); t.onerror=()=>res(null); t.onabort=()=>res(null);}catch(e){res(null);}});}
};
const nbAll=()=>NB.tx('readonly',s=>s.getAll());
const nbPut=v=>NB.tx('readwrite',s=>s.put(v));
const nbDel=id=>NB.tx('readwrite',s=>s.delete(id));
function nightlyCfg(){ return state.settings.nightly || (state.settings.nightly={enabled:true,hour:4,download:false,lastRun:0,lastChange:0}); }
let nbQuiet = false;
const _persistOrig=persist;
persist=function(){ if(!nbQuiet) nightlyCfg().lastChange=Date.now(); return _persistOrig(); };
/* Сохранение отметки о снимке: пишем архив, но не выдаём это за изменение данных,
   иначе lastChange всегда оказывается новее lastRun и снимок делается каждый день. */
function nbSaveRun(ts){
  nbQuiet = true;
  try{ nightlyCfg().lastRun = ts; persist(); }
  finally{ nbQuiet = false; }
}
function nbBoundary(){ const n=nightlyCfg(); const b=new Date(); b.setHours(n.hour,0,0,0); if(b.getTime()>Date.now()) b.setDate(b.getDate()-1); return b.getTime(); }
async function nightlyRun(reason){
  const n=nightlyCfg();
  const day=new Date().toISOString().slice(0,10);
  const snap={id:uuid(),at:Date.now(),day,reason,counts:{t:state.topics.length,m:state.messages.length},
    data:{profiles:JSON.parse(JSON.stringify(state.profiles)),topics:JSON.parse(JSON.stringify(state.topics)),messages:JSON.parse(JSON.stringify(state.messages))}};
  let internal=false;
  if(NB.ok){ await nbPut(snap); const all=(await nbAll())||[]; all.sort((a,b)=>b.at-a.at); for(const s of all.slice(7)) await nbDel(s.id); internal=true; }
  nbSaveRun(Date.now());
  let filed=false;
  if(n.download){ try{ downloadBlob(new Blob([JSON.stringify({app:'tea-for-two',version:1,exportedAt:snap.at,nightly:true,profiles:snap.data.profiles,topics:snap.data.topics,messages:snap.data.messages},null,2)],{type:'application/json'}),`tea-copy-${day}.json`); filed=true; }catch(e){} }
  renderFooter(); if($('#drawer').classList.contains('show')) renderDrawer();
  if(reason!=='silent-boot') toast(internal?(filed?`Ночная копия: снимок + файл tea-copy-${day}.json`:`Ночной снимок сохранён (${snap.counts.m} сообщ.)`):'IndexedDB недоступна — скачай копию файлом',{icon:'download',dur:6000,action:filed?null:{label:'Скачать',fn:exportAll}});
  play(internal?'success':'error');
}
function nightlyTick(){ const n=nightlyCfg(); if(!n.enabled)return; const b=nbBoundary(); if(n.lastRun<b && n.lastChange>n.lastRun) nightlyRun('auto'); }
async function nightlyBoot(){
  await NB.open();
  const n=nightlyCfg();
  /* Самый первый запуск: не снимаем копию и не показываем тост поверх
     приветствия — просто запоминаем точку отсчёта. */
  if(!n.lastRun) nbSaveRun(Date.now());
  else nightlyTick();
  setInterval(nightlyTick,60000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden) nightlyTick(); });
}
async function renderNightlyList(){
  const box=$('#nb-list'); if(!box)return;
  if(prefs.nbOpen==null) prefs.nbOpen=false;
  if(!NB.ok){ box.innerHTML='<div class="d-note warn">IndexedDB недоступна в этом браузере — внутренние снимки не хранятся, работает только скачивание файла.</div>'; return; }
  const all=((await nbAll())||[]).sort((a,b)=>b.at-a.at);
  const last=all[0];
  const head=`<button class="nb-head" data-nb-toggle aria-expanded="${prefs.nbOpen?'true':'false'}" title="${prefs.nbOpen?'Свернуть список снимков':'Показать список снимков'}">
    ${icon('moon',14)}<b>Ночные копии</b><span class="cnt">${all.length}</span>
    <small>${last?'последняя: '+stamp(last.at)+' · '+last.counts.m+' сообщ.':'снимков пока нет'}</small>
    <span class="nb-chev">${icon(prefs.nbOpen?'up':'down',14)}</span></button>`;
  const items=all.length?all.map(s=>`<div class="snap-row"><span class="inf"><b>${stamp(s.at)} · ${esc(s.reason)}</b><small>${s.counts.t} тем · ${s.counts.m} сообщ.</small></span><button class="btn btn-soft btn-sm" data-nb-dl="${esc(s.id)}">${icon('download',13)}</button><button class="btn btn-soft btn-sm" data-nb-rs="${esc(s.id)}">Восстановить</button></div>`).join(''):'<div class="d-note">Снимков пока нет — первый появится в ближайший час копии или по кнопке «Копия сейчас».</div>';
  box.innerHTML=head+`<div class="nb-items" ${prefs.nbOpen?'':'hidden'}>${items}</div>`;
  box.querySelector('[data-nb-toggle]').addEventListener('click',()=>{ prefs.nbOpen=!prefs.nbOpen; LS.set(K.prefs,prefs); renderNightlyList(); });
  box.querySelectorAll('[data-nb-dl]').forEach(b=>b.addEventListener('click',()=>{ const s=all.find(x=>x.id===b.dataset.nbDl); if(s) downloadBlob(new Blob([JSON.stringify({app:'tea-for-two',version:1,exportedAt:s.at,profiles:s.data.profiles,topics:s.data.topics,messages:s.data.messages},null,2)],{type:'application/json'}),`tea-copy-${s.day}.json`); }));
  box.querySelectorAll('[data-nb-rs]').forEach(b=>b.addEventListener('click',()=>{ const s=all.find(x=>x.id===b.dataset.nbRs); if(!s)return;
    confirmModal({title:'Откатиться к снимку?',text:`Снимок от ${stamp(s.at)}: ${s.counts.m} сообщений. Текущее состояние сначала уйдёт в отдельный снимок — ничего не пропадёт.`,okLabel:'Восстановить',onOk:async()=>{
      await nightlyRun('silent-boot');
      state.profiles=JSON.parse(JSON.stringify(s.data.profiles)); state.topics=JSON.parse(JSON.stringify(s.data.topics)); state.messages=JSON.parse(JSON.stringify(s.data.messages));
      persist(); dbUpsertProfiles(); dbUpsertTopics(state.topics); dbInsertMsgs(state.messages);
      renderHeader(); if(ui.view==='thread'&&topicById(ui.topicId)) renderThread(); else renderGallery(); renderDrawer();
      toast('Снимок восстановлен',{icon:'check'}); play('success');
    }});
  }));
}
