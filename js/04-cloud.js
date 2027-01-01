'use strict';
/* ---------- ОБЛАКО (Supabase) ---------- */
let sbLoading = null;
function loadSupabase(){
  if(window.supabase && window.supabase.createClient) return Promise.resolve();
  if(sbLoading) return sbLoading;
  sbLoading = new Promise((res, rej)=>{
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js';
    s.onload = ()=>res(); s.onerror = ()=>{ sbLoading=null; rej(new Error('cdn')); };
    document.head.appendChild(s);
  });
  return sbLoading;
}

const rowTopic = t => ({id:t.id, title:t.title, description:t.desc||'', cover:t.cover||'', sort:t.sort??0, created_at:new Date(t.createdAt||Date.now()).toISOString(), status:t.status||'active', closed_at:t.closedAt||null, chapters:t.chapters||[], pins:t.pins||{}, notes:t.notes||[], stage:t.stage||'idea', canon:t.canon||{}});
/* Альбом без новой колонки: первая картинка остаётся в image, остальные — в reactions.__album. */
const rowMsg = m => {
  const reactions = Object.assign({}, m.reactions||{});
  if(Array.isArray(m.images) && m.images.length>1) reactions.__album = m.images.slice(1);
  const row = {id:m.id, topic_id:m.topicId, author:m.author, body:m.body||'', image:m.image||'', ts:m.ts, edited_at:m.editedAt||null, reactions, reply_to:m.replyTo||null};
  /* Колонка frozen появляется отдельной миграцией. Без неё обычная синхронизация
     должна работать, поэтому поле шлём только когда оно реально нужно. */
  if(m.frozen !== undefined) row.frozen = m.frozen || null;
  return row;
};
const fromTopic = r => ({id:r.id, title:r.title, desc:r.description||'', cover:r.cover||'art:tea', sort:r.sort??0, createdAt:Date.parse(r.created_at)||Date.now(), status:r.status||'active', closedAt:r.closed_at||null, chapters:r.chapters||[], pins:r.pins||{}, notes:r.notes||[], stage:r.stage||'idea', canon:r.canon||{}});
const fromMsg = r => {
  const reactions = Object.assign({}, r.reactions||{});
  const extra = Array.isArray(reactions.__album) ? reactions.__album : [];
  delete reactions.__album;
  const images = extra.length ? (r.image ? [r.image, ...extra] : extra.slice()).filter(Boolean) : null;
  return {id:r.id, topicId:r.topic_id, author:r.author, body:r.body||'', image:(images&&images[0])||r.image||'', images: images||null, ts:Number(r.ts), editedAt:r.edited_at?Number(r.edited_at):null, reactions, replyTo:r.reply_to||null, frozen: r.frozen || null};
};
let cloudErrShown = {msg:'', at:0};
function cloudErr(error, ctx=''){
  if(!error) return;
  console.warn('supabase:', error);
  let msg = 'Облако не ответило — изменения пока только локально.';
  if(String(error.message||'').includes('relation') || error.code==='42P01') msg = 'Таблицы не найдены — выполните SQL-скрипт в настройках синхронизации.';
  else if(String(error.message||'').includes('JWT') || error.code==='PGRST301') msg = 'Ключ не принят — проверьте anon public key.';
  const now = Date.now();
  if(cloudErrShown.msg === msg && now - cloudErrShown.at < 30000) return;
  cloudErrShown = {msg, at: now};
  toast(msg,{icon:'cloud', dur:6000}); play('error');
}
/* Ошибку делим на два сорта: сетевую (повторить) и смысловую (повторять бесполезно). */
const TRANSIENT_CODES = new Set(['', 'PGRST301', 'PGRST000', '57014', '429', '500', '502', '503', '504']);
function isTransientError(error){
  if(!error) return false;
  const code = String(error.code||'');
  if(TRANSIENT_CODES.has(code)) return true;
  return /fetch|network|timeout|timed out|abort|failed to/i.test(String(error.message||''));
}
function opResult(error){
  if(!error) return {ok:true};
  cloudErr(error);
  return {ok:false, error:{message:String(error.message||error), code:String(error.code||'')}, transient:isTransientError(error)};
}
const cloudOffline = () => Promise.resolve({ok:false, offline:true, transient:true});
function dbInsertTopic(t){ if(!t || t.local || t.bot) return Promise.resolve({ok:true, skipped:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('topics').insert(rowTopic(t)).then(({error})=>opResult(error)); }
function dbUpdateTopic(t){ if(!t || t.local || t.bot) return Promise.resolve({ok:true, skipped:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('topics').upsert(rowTopic(t)).then(({error})=>opResult(error)); }
function dbUpsertTopics(arr){ arr=(arr||[]).filter(t=>t && !t.local && !t.bot); if(!arr.length) return Promise.resolve({ok:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('topics').upsert(arr.map(rowTopic)).then(({error})=>opResult(error)); }
function dbDeleteTopic(id){ if(isLocalTopic(id)) return Promise.resolve({ok:true, skipped:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('topics').delete().eq('id',id).then(({error})=>opResult(error)); }
function dbInsertMsgs(arr){
  arr=(arr||[]).filter(m=>m && !isLocalTopic(m.topicId));
  if(!arr.length) return Promise.resolve({ok:true});
  if(!cloud.client) return cloudOffline();
  let chain = Promise.resolve({ok:true});
  for(let i=0;i<arr.length;i+=100){
    const chunk = arr.slice(i,i+100).map(rowMsg);
    chain = chain.then(prev => prev.ok === false ? prev : cloud.client.from('messages').upsert(chunk).then(({error})=>opResult(error)));
  }
  return chain;
}
function dbUpdateMsg(m){ if(!m || isLocalTopic(m.topicId)) return Promise.resolve({ok:true, skipped:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('messages').upsert(rowMsg(m)).then(({error})=>opResult(error)); }
function dbDeleteMsgs(ids){ if(!ids || !ids.length) return Promise.resolve({ok:true}); if(!cloud.client) return cloudOffline(); return cloud.client.from('messages').delete().in('id',ids).then(({error})=>opResult(error)); }
function dbUpsertProfiles(){
  if(!cloud.client) return cloudOffline();
  return cloud.client.from('profiles').upsert(['a','b'].map(k=>({id:k,...state.profiles[k]}))).then(({error})=>opResult(error));
}
async function connectCloud(url, key, silent=false){
  if(ui.connecting) return;
  ui.connecting = true;
  cloudDown = false;
  cloudProbeErrors = 0;
  const btn=$('#sync-on'); if(btn){btn.disabled=true;btn.innerHTML=icon('refresh',16)+' Подключаю…';}
  try{
    if(cloud.channel&&cloud.client){try{cloud.client.removeChannel(cloud.channel);}catch(e){}}
    await loadSupabase();
    cloud.creds={url,key}; LS.set(K.cloud,cloud.creds);
    /* До первого запроса выясняем, пропускает ли сеть прямой доступ к Supabase:
       иначе на заблокированной сети первое подключение падало без курьера. */
    if(typeof probeRoute==='function'){ try{ await probeRoute(url); }catch(e){} }
    cloud.client=window.supabase.createClient(url,key);
    const {data:{session}}=await cloud.client.auth.getSession();
    if(!session){
      cloud.needsLogin=true;
      if(typeof markCloudCheck==='function') markCloudCheck(true);
      renderHeader(); renderFooter(); if($('#drawer').classList.contains('show'))renderDrawer(); authModal(); return;
    }
    await cloudProceed(silent);
}catch(e){
  cloud.client=null;
  cloudDown=true;
  cloudProbeErrors=0;
  if(typeof markCloudCheck==='function') markCloudCheck(false);
  let msg='Не удалось подключиться.';
  const em=String(e.message||'');
  if(/relation|42P01/i.test(em)) msg='Таблицы не найдены — выполните SQL-скрипт в настройках.';
  else if(/invalid api key|jwt|PGRST301|permission denied/i.test(em)) msg='Ключ не принят — проверьте anon public key в настройках.';
  else if(/network|fetch|failed to fetch/i.test(em)) msg='Сеть недоступна — проверьте интернет.';
  else if(e.message==='cdn') msg='Не загрузилась библиотека Supabase — проверьте интернет.';
  else msg='Не удалось подключиться: '+em.slice(0,80);
  if(!silent){toast(msg,{icon:'cloud',dur:8000});play('error');}
  renderHeader();renderFooter();if($('#drawer').classList.contains('show'))renderDrawer();
}
  finally{
    ui.connecting=false;
    const b=$('#sync-on'); if(b){b.disabled=false;b.innerHTML=icon('cloud',16)+' Подключить облако';}
  }
}

async function cloudProceed(silent=false){
  const client=cloud.client;
  const test=await client.from('topics').select('id',{count:'exact',head:true});
  if(test.error)throw test.error;
  const {data:{session}}=await client.auth.getSession();
  cloud.userEmail=(session&&session.user&&session.user.email)||''; cloud.needsLogin=false;
  cloudDown=false; cloudProbeErrors=0;
  if(typeof markCloudCheck==='function') markCloudCheck(true);
  const [rt,rm,rp]=await Promise.all([client.from('topics').select('*').order('sort'),client.from('messages').select('*').order('ts'),client.from('profiles').select('*')]);
  if(rt.error)throw rt.error; if(rm.error)throw rm.error;
  const cTopics=(rt.data||[]).map(fromTopic).filter(t=>t.id!==WORK_ID && !isTomb('topic',t.id));
  const cMsgs=(rm.data||[]).map(fromMsg).filter(m=>m.topicId!==WORK_ID && !isTomb('msg',m.id) && !isTomb('topic',m.topicId));
  const localVibe=new Map(state.messages.filter(m=>m.vibe!==undefined).map(m=>[m.id,m.vibe]));
  const localImages=new Map(state.messages.filter(m=>Array.isArray(m.images)&&m.images.length).map(m=>[m.id,m.images]));
  cMsgs.forEach(m=>{
    if(m.frozen){ m.images = null; return; }   // фото заморожено: локальный альбом не возвращаем
    if(localVibe.has(m.id)) m.vibe=localVibe.get(m.id);
    if(localImages.has(m.id)) m.images=localImages.get(m.id);
  });
  const tMap=new Map(cTopics.map(t=>[t.id,t]));
  state.topics.filter(t=>t.local||t.bot).forEach(t=>tMap.set(t.id,t));
  const pushT=state.topics.filter(t=>!t.local && !t.bot && !tMap.has(t.id)); pushT.forEach(t=>tMap.set(t.id,t));
  const mMap=new Map(cMsgs.map(m=>[m.id,m]));
  state.messages.filter(m=>isLocalTopic(m.topicId)).forEach(m=>mMap.set(m.id,m));
  const pushM=state.messages.filter(m=>!isLocalTopic(m.topicId) && !mMap.has(m.id) && tMap.has(m.topicId)); pushM.forEach(m=>mMap.set(m.id,m));
  state.topics=[...tMap.values()].sort((a,b)=>(a.sort??0)-(b.sort??0)); state.messages=[...mMap.values()];
  if(rp.data&&rp.data.length)rp.data.forEach(r=>{ if(r.id==='bot') return; state.profiles[r.id]={name:r.name,emoji:r.emoji||'🍵',color:r.color||'rose'}; }); else dbUpsertProfiles();
  if(pushT.length)dbUpsertTopics(pushT); if(pushM.length)dbInsertMsgs(pushM);
  if(typeof flushTombstones==='function') flushTombstones();
  subscribeCloud(); persist();
  renderHeader();renderFooter();
  if(ui.view==='thread'&&topicById(ui.topicId))renderThread(); else goGallery();
  if($('#drawer').classList.contains('show'))renderDrawer();
  if(!silent)toast(`Облако подключено: ${state.topics.length} тем, ${state.messages.length} сообщений — доступ только у вас двоих`,{icon:'cloud',dur:6000});
  play('success');
}

function authModal(){
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog"><div class="dlg-head">${LOGO}<h3>Вход для двоих</h3></div>
    <div class="dlg-body"><p style="color:var(--ink2);font-weight:600">Архив закрыт: входят только ваши два аккаунта. Регистрация в приложении отключена — аккаунты создаются в Supabase.</p>
    <div class="field"><label>Email</label><input class="input" id="au-email" type="email" autocomplete="username"></div>
    <div class="field"><label>Пароль</label><input class="input" id="au-pass" type="password" autocomplete="current-password"></div>
    <div class="d-note warn" id="au-err" style="display:none"></div></div>
    <div class="dlg-foot"><button class="btn btn-soft" id="au-later">Позже (локально)</button><button class="btn btn-primary" id="au-go">${icon('lock',15)} Войти</button></div></div></div>`;
  $('#au-later').addEventListener('click',()=>{closeModal();disconnectCloud();toast('Остались локально — облако подключишь позже',{icon:'cloud'});});
  $('#au-go').addEventListener('click',async()=>{
    const em=$('#au-email').value.trim(), pw=$('#au-pass').value;
    const err=$('#au-err');
    if(!em||!pw){err.style.display='';err.textContent='Введи email и пароль.';return;}
    const b=$('#au-go'); b.disabled=true; b.innerHTML=icon('refresh',15)+' Вхожу…';
    const {error}=await cloud.client.auth.signInWithPassword({email:em,password:pw});
    if(error){err.style.display='';err.textContent=/confirm/i.test(error.message)?'Email не подтверждён — выключи Confirm email в Supabase или подтверди адрес.':'Неверный email или пароль.';b.disabled=false;b.innerHTML=icon('lock',15)+' Войти';play('error');return;}
    closeModal();
    try{await cloudProceed(false);}
    catch(e){
      cloudDown=true;
      if(typeof markCloudCheck==='function') markCloudCheck(false);
      toast(prErr(e),{icon:'cloud',dur:7000});
      if($('#drawer').classList.contains('show')) renderDrawer();
    }
  });
  setTimeout(()=>$('#au-email').focus(),60);
}
async function cloudLogout(){
  if(cloud.client){try{await cloud.client.auth.signOut();}catch(e){}}
  disconnectCloud(); toast('Вышли из облака — данные остались в этом браузере',{icon:'unlock'});
}
/* ---------- умная связь: fallback на polling ---------- */
let pollTimer=null, pollMode=false, pollLast=0;
function startPolling(){
  if(pollMode) return;
  pollMode=true;
  renderHeader();
  toast('Realtime не поднялся — переключаюсь на опрос раз в 5 секунд',{icon:'cloud',dur:6000});
  pollTick();
  pollTimer=setInterval(pollTick,5000);
}
function stopPolling(){
  if(!pollMode) return;
  pollMode=false;
  clearInterval(pollTimer); pollTimer=null;
  renderHeader();
  toast('Realtime восстановился — возвращаюсь на быстрый канал',{icon:'cloud'});
  play('success');
}
function pollTick(){
  if(window.__tourActive) return;
  if(!cloud.client||!cloud.subscribed) return;
  const now=Date.now();
  if(now-pollLast<3000) return;
  pollLast=now;
  Promise.all([
    cloud.client.from('messages').select('*').order('ts').gt('ts',pollLast-5000),
    cloud.client.from('topics').select('*').order('sort'),
    cloud.client.from('profiles').select('*')
  ]).then(([rm,rt,rp])=>{
    if(rm.error||rt.error) return;
    (rm.data||[]).forEach(r=>{
      const m=fromMsg(r); if(isLocalTopic(m.topicId)) return; if(isTomb('msg',m.id) || isTomb('topic',m.topicId)) return; const ex=msgById(m.id);
      if(ex) Object.assign(ex,m); else state.messages.push(m);
    });
    (rt.data||[]).forEach(r=>{
      if(r.id===WORK_ID) return;
      const t=fromTopic(r); const ex=topicById(t.id);
      if(isTomb('topic',t.id)) return;
      if(ex && (ex.local||ex.bot)) return;
      if(ex) Object.assign(ex,t); else state.topics.push(t);
    });
    (rp.data||[]).forEach(r=>{ if(r.id==='bot') return; state.profiles[r.id]={name:r.name,emoji:r.emoji||'🫖',color:r.color||'rose'}; });
    persist();
    if(ui.view==='thread') renderList(); else if(ui.view==='gallery') renderGrid();
  }).catch(()=>{});
}
function subscribeCloud(){
  const ch = cloud.client.channel('duo-room', {config:{presence:{key:deviceId}}});
  ch.on('postgres_changes', {event:'*', schema:'public', table:'messages'}, p=>{
    if(p.eventType==='DELETE'){ const id = p.old && p.old.id; if(!id) return;
      const oldMsg = msgById(id); if(oldMsg && isLocalTopic(oldMsg.topicId)) return;
      state.messages = state.messages.filter(m=>m.id!==id); persist();
      if(ui.view==='thread') renderList(); return; }
    const m = fromMsg(p.new);
    if(isLocalTopic(m.topicId)) return;
    if(isTomb('msg', m.id) || isTomb('topic', m.topicId)) return;
    const ex = msgById(m.id);
    if(ex){
      if(ui.editingId===m.id && m.author!==identity){
        const t = toast(`${P(m.author).name} только что обновила это сообщение`,{icon:'edit',dur:8000,action:{label:'Её версия',fn:()=>{ui.editDraft=m.body||'';renderList();}}});
        Object.assign(ex, m); persist();
        return;
      }
      Object.assign(ex, m);
    }
    else{
      state.messages.push(m);
      checkCanon(m);
      if(m.author !== identity){
        play('receive');
        if(!(ui.view==='thread' && ui.topicId===m.topicId)){
          const t = topicById(m.topicId);
          toast(`${P(m.author).name} написала в «${t?t.title:'…'}»`, {icon:'chat', action:{label:'Открыть', fn:()=>openTopic(m.topicId,{thread:true})}});
        }
      }
    }
    persist();
    if(ui.view==='thread' && ui.topicId===m.topicId) renderList(m.author===identity ? false : nearBottom());
    else if(ui.view==='gallery') renderGrid();
  });
  ch.on('postgres_changes', {event:'*', schema:'public', table:'topics'}, p=>{
    if(p.eventType==='DELETE'){ const id = p.old && p.old.id; if(!id) return;
      if(id===WORK_ID) return;
      const exT = topicById(id); if(exT && (exT.local||exT.bot)) return;
      state.topics = state.topics.filter(t=>t.id!==id);
      state.messages = state.messages.filter(m=>m.topicId!==id);
      persist();
      if(ui.view==='thread' && ui.topicId===id){ goGallery(); toast('Тема удалена на другом устройстве',{icon:'trash'}); }
      else if(ui.view==='gallery') renderGrid();
      return; }
    const t = fromTopic(p.new);
    if(t.id===WORK_ID) return;
    if(isTomb('topic', t.id)) return;
    const ex = topicById(t.id);
    if(ex && (ex.local||ex.bot)) return;
    if(ex) Object.assign(ex, t); else state.topics.push(t);
    persist();
    if(ui.view==='gallery') renderGrid();
    else if(ui.topicId===t.id) renderThread();
  });
  ch.on('postgres_changes', {event:'*', schema:'public', table:'profiles'}, p=>{
    if(!p.new || !p.new.id || p.new.id==='bot') return;
    state.profiles[p.new.id] = {name:p.new.name, emoji:p.new.emoji||'🫖', color:p.new.color||'rose'};
    persist(); renderHeader();
    if(ui.view==='thread'){ renderList(); renderComposer(); } else renderGrid();
  });
  ch.on('broadcast', {event:'typing'}, ({payload})=>{
    if(!payload || payload.device===deviceId) return;
    if(ui.view!=='thread' || ui.topicId!==payload.topicId) return;
    showTyping(payload.who);
  });
  ch.on('presence', {event:'sync'}, ()=>{
    const ps = ch.presenceState();
    ui.onlineFriends = {};
    Object.values(ps).flat().forEach(v=>{ if(v.device!==deviceId && v.who) ui.onlineFriends[v.who] = true; });
    renderFriendPresence();
  });
  // таймаут: если realtime не поднялся за 5 секунд — включаем polling
  const rtTimeout=setTimeout(()=>{ if(!cloud.subscribed) startPolling(); },5000);
  ch.subscribe(async st=>{
    cloud.subscribed = st==='SUBSCRIBED';
    if(cloud.subscribed){ clearTimeout(rtTimeout); if(pollMode) stopPolling(); }
    renderHeader(); renderFooter();
    const ss = $('#sync-status');
    if(ss){ ss.classList.toggle('on', cloud.subscribed);
      ss.textContent = pollMode?'Облако · опрос каждые 5 сек':(cloud.subscribed?'Облако подключено · realtime работает':'Подключено · устанавливаем связь…'); }
    if(cloud.subscribed){ try{ await ch.track({who:identity||'a', device:deviceId, at:Date.now()}); }catch(e){} }
  });
  cloud.channel = ch;
}
function renderFriendPresence(){
  document.querySelectorAll('[data-friend]').forEach(el=>{
    const on = !!ui.onlineFriends[el.dataset.friend];
    el.classList.toggle('on', on && !!cloud.client);
    el.querySelector('span').textContent = cloud.client ? (on?'в сети':'не в сети') : 'локально';
  });
}
let lastTyping = 0, typingHide = null;
function sendTyping(){
  if(!cloud.channel || !cloud.subscribed || ui.view!=='thread') return;
  const now = Date.now();
  if(now - lastTyping < 1300) return;
  lastTyping = now;
  try{ cloud.channel.send({type:'broadcast', event:'typing', payload:{who:identity||'a', topicId:ui.topicId, device:deviceId}}); }catch(e){}
}
function showTyping(who){
  const slot = $('#typing-slot'); if(!slot) return;
  slot.innerHTML = `<div class="typing">${esc(P(who).emoji)} ${esc(P(who).name)} печатает<span class="dots-anim"><i></i><i></i><i></i></span></div>`;
  clearTimeout(typingHide);
  typingHide = setTimeout(()=>{ const s = $('#typing-slot'); if(s) s.innerHTML=''; }, 2600);
}
async function refreshFromCloud(){
  if(!cloud.client) return;
  const [rt, rm, rp] = await Promise.all([
    cloud.client.from('topics').select('*').order('sort'),
    cloud.client.from('messages').select('*').order('ts'),
    cloud.client.from('profiles').select('*')
  ]);
  if(rt.error || rm.error){ cloudErr(rt.error||rm.error); return; }
  const isEmpty = v => v==null || (Array.isArray(v)&&!v.length) || (typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length);
  const tMap=new Map(state.topics.map(t=>[t.id,t]));
  (rt.data||[]).map(fromTopic).filter(c=>!isTomb('topic',c.id)).forEach(c=>{
    const l=tMap.get(c.id);
    if(!l){ tMap.set(c.id,c); return; }
    const merged=Object.assign({},l,c);
    ['notes','canon','pins','chapters'].forEach(k=>{ if(isEmpty(c[k]) && !isEmpty(l[k])) merged[k]=l[k]; });
    if(c.stage==='idea' && l.stage && l.stage!=='idea') merged.stage=l.stage;
    tMap.set(c.id,merged);
  });
  const mMap=new Map(state.messages.map(m=>[m.id,m]));
  (rm.data||[]).map(fromMsg).filter(c=>!isTomb('msg',c.id) && !isTomb('topic',c.topicId)).forEach(c=>{
    const l=mMap.get(c.id);
    if(!l){ mMap.set(c.id,c); return; }
    const le=l.editedAt||l.ts, ce=c.editedAt||c.ts;
    const pick = ce>=le ? c : l;
    if(l.vibe!==undefined && pick.vibe===undefined) pick.vibe=l.vibe;
    if(Array.isArray(l.images)&&l.images.length && !(Array.isArray(pick.images)&&pick.images.length)) pick.images=l.images;
    mMap.set(c.id, pick);
  });
  state.topics=[...tMap.values()].sort((a,b)=>(a.sort??0)-(b.sort??0));
  state.messages=[...mMap.values()];
  (rp.data||[]).forEach(r=>state.profiles[r.id]={name:r.name,emoji:r.emoji||'🫖',color:r.color||'rose'});
  persist(); renderHeader();
  if(ui.view==='thread' && topicById(ui.topicId)) renderThread(); else goGallery();
  toast('Архив обновлён из облака — локальное не потеряно',{icon:'refresh'}); play('success');
}
async function pushLocal(force){
  if(!cloud.client) return;
  const [rt,rm]=await Promise.all([
    cloud.client.from('topics').select('*'),
    cloud.client.from('messages').select('id')
  ]);
  if(rt.error||rm.error){ cloudErr(rt.error||rm.error); return; }
  const cT=new Map((rt.data||[]).map(r=>[r.id,r]));
  const cM=new Set((rm.data||[]).map(r=>r.id));
  const isEmpty = v => v==null || (Array.isArray(v)&&!v.length) || (typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length) || v==='';
  const upT=[];
  state.topics.forEach(t=>{
    if(t.local || t.bot) return;
    const c=cT.get(t.id);
    if(!c){ upT.push(rowTopic(t)); return; }
    const row=rowTopic(t); let changed=false;
    ['notes','canon','pins','chapters'].forEach(k=>{
      if(isEmpty(c[k]) && !isEmpty(row[k])) changed=true; else row[k]=c[k];
    });
    if(c.stage==='idea' && row.stage!=='idea') changed=true; else row.stage=c.stage;
    ['title','description','cover','status'].forEach(k=>{ if(c[k]) row[k]=c[k]; });
    if(changed) upT.push(row);
  });
  const addM=state.messages.filter(m=>!cM.has(m.id) && !isLocalTopic(m.topicId) && !isTomb('msg',m.id));
  dbUpsertProfiles();
  if(upT.length) cloud.client.from('topics').upsert(upT).then(({error})=>cloudErr(error));
  if(addM.length) dbInsertMsgs(addM);
  toast(`Отправлено безопасно: дополнено ${upT.length} тем, новых сообщений ${addM.length}`,{icon:'upload',dur:5000});
  play('success');
}
function disconnectCloud(){
  if(pollTimer){ clearInterval(pollTimer); pollTimer=null; pollMode=false; }
  if(cloud.channel && cloud.client){ try{ cloud.client.removeChannel(cloud.channel); }catch(e){} }
  cloud = {client:null, channel:null, subscribed:false, creds:null, needsLogin:false, userEmail:''};
  cloudDown=false;
  cloudProbeErrors=0;
  if(typeof cloudCheckBusy!=='undefined') cloudCheckBusy=false;
  LS.del(K.cloud);
  ui.onlineFriends = {};
  renderHeader(); renderFooter(); renderDrawer(); renderFriendPresence();
  toast('Облако отключено — архив остался в этом браузере',{icon:'cloud'});
}
