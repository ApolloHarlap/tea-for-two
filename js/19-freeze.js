'use strict';
/* ---------- ЗАМОРОЗКА ТЕМЫ: облако → локальный архив ----------
   Фото старых тем занимают бесплатные 1 ГБ в Supabase. Морозим так, чтобы
   ничего не потерять:
   1) скачиваем все ещё не кэшированные sb:-файлы в локальный архив (idx по id),
   2) читаем каждый файл обратно с диска и только потом трогаем облако,
   3) обновляем строку в облаке (frozen jsonb, image пустой),
   4) и лишь после успешного обновления удаляем объекты из бакета.
   Любой сбой на шаге 1–3 не меняет ни облако, ни state: повтор продолжит
   с того же сообщения. */

const FREEZE_ORPHANS = 'tea4two.orphans';
const FREEZE_SQL_HINT = 'В Supabase не хватает колонки frozen. Откройте настройки → «Облако» и выполните обновлённый SQL-скрипт, затем повторите.';

function plural(n, one, few, many){
  const a = Math.abs(Number(n) || 0) % 100, b = a % 10;
  if(a > 10 && a < 20) return many;
  if(b === 1) return one;
  if(b >= 2 && b <= 4) return few;
  return many;
}
function freezeErr(kind, detail){
  const e = new Error('freeze-' + kind);
  e.freezeKind = kind;
  if(detail) e.freezeDetail = detail;
  return e;
}
/* ---------- сбор данных ---------- */
function freezeStoragePath(v){
  if(!v || typeof v !== 'string') return '';
  if(v.startsWith('sb:')) return v.slice(3);
  if(window.Media && Media.isFile(v)){
    const f = Media.parseFile(v);
    if(f && typeof f.d === 'string' && f.d.startsWith('sb:')) return f.d.slice(3);
  }
  return '';
}
function freezeItemsOf(m){
  const items = [];
  const list = msgImages(m);
  list.forEach((v,i)=>{
    const path = freezeStoragePath(v);
    if(!path) return;
    const isFile = isFileAtt(v);
    const meta = isFile ? (fileMeta(v) || {}) : {};
    items.push({
      k: isFile ? 'f' : 'p',
      p: path,
      src: v,
      n: meta.n || (isFile ? 'файл' : 'фото ' + (i+1)),
      t: meta.t || ''
    });
  });
  return items;
}
function freezeStats(topicId){
  const msgs = typeof topicMsgs === 'function' ? topicMsgs(topicId) : [];
  let cloud = 0, frozen = 0;
  msgs.forEach(m=>{
    if(m.frozen){ frozen++; return; }
    cloud += freezeItemsOf(m).length;
  });
  return {cloud, frozen};
}
function freezeHubRowsHTML(topicId){
  const st = freezeStats(topicId);
  if(!st.cloud && !st.frozen) return '';
  const rows = [];
  if(st.cloud) rows.push(`<button class="hub-row" data-action="freeze-media" data-id="${esc(topicId)}">${icon('archive',18)}<span class="hub-row-txt"><b>Заморозить медиа</b><small>${st.cloud} файлов из облака → в память телефона</small></span><span class="hub-chev">›</span></button>`);
  if(st.frozen) rows.push(`<button class="hub-row" data-action="unfreeze-media" data-id="${esc(topicId)}">${icon('upload',18)}<span class="hub-row-txt"><b>Вернуть в облако</b><small>${st.frozen} сообщений с размытыми превью</small></span><span class="hub-chev">›</span></button>`);
  return rows.join('');
}

/* ---------- план (dry-run) ---------- */
async function freezePlan(topicId){
  const msgs = (typeof topicMsgs === 'function' ? topicMsgs(topicId) : []).filter(m=>m && !m.frozen);
  const jobs = [];
  const paths = new Set();
  let photos = 0, files = 0;
  msgs.forEach(m=>{
    const items = freezeItemsOf(m);
    if(!items.length) return;
    jobs.push({m, items});
    items.forEach(it=>{ paths.add(it.p); if(it.k === 'f') files++; else photos++; });
  });
  if(!jobs.length) return {jobs, photos:0, files:0, total:0, bytes:0, unknown:0, ready:0, local:0};
  if(window.Media){
    await Media.arcWarm();
    if(Media.mirrorWarm) await Media.mirrorWarm();
  }
  const listing = (paths.size && window.Media && Media.cloudListing) ? await Media.cloudListing() : null;
  let bytes = 0, unknown = 0, ready = 0;
  jobs.forEach(job=>{
    job.items.forEach((it,i)=>{
      const size = listing && listing.sizes ? listing.sizes.get(it.p) : null;
      if(Number.isFinite(size) && size > 0) bytes += size; else unknown++;
      const has = window.Media && (Media.arcHasSync(Media.arcKey(job.m.id, i)) || Media.mirrorHasSync(it.p));
      if(has) ready++;
    });
  });
  return {jobs, photos, files, total: photos + files, bytes, unknown, ready,
    approx: !!(listing && (listing.approx || listing.error))};
}

/* ---------- модалка подтверждения ---------- */
function openFreezeModal(topicId){
  const run = async ()=>{
    const plan = await freezePlan(topicId);
    if(!plan.total){ toast('В этой теме уже нечего выгружать — все медиа локальные', {icon:'check'}); return; }
    const persistOk = !!(window.Media && Media.persistInfo && Media.persistInfo() && Media.persistInfo().ok);
    const sizeText = plan.bytes ? ' · ' + humanSize(plan.bytes) + (plan.approx || plan.unknown ? ' ≈' : '') : '';
    const root = document.getElementById('modal-root');
    if(!root){ return; }
    const rows = [
      ['Фото', plan.photos],
      ['Файлы', plan.files],
      ['Уже в памяти телефона', plan.ready + ' из ' + plan.total]
    ].filter(r=>r[1] > 0);
    root.innerHTML = `<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="freeze-title">
      <div class="dlg-head"><h3 id="freeze-title">${icon('archive',18)} Заморозить медиа темы</h3><button class="icon-btn" data-fclose aria-label="Закрыть">${icon('x',18)}</button></div>
      <div class="dlg-body">
        <p style="color:var(--ink2);font-weight:600">Из облака будет выгружено ${plan.total} ${plural(plan.total, 'файл', 'файла', 'файлов')}${esc(sizeText)}. Здесь они останутся — в памяти этого телефона.</p>
        <div class="freeze-plan">${rows.map(r=>`<div><b>${esc(String(r[1]))}</b><span>${esc(r[0])}</span></div>`).join('')}</div>
        <div class="d-note">На втором устройстве вместо фото останется размытая подложка с пометкой «В локальном архиве». Если там понадобится оригинал — вернём его кнопкой «Вернуть в облако» с этого телефона.</div>
        ${persistOk ? '' : `<div class="d-note warn">Браузер не подтвердил защиту памяти: он может сам очистить хранилище. Перед выгрузкой скачаем резервную копию темы в .json.</div>`}
      </div>
      <div class="dlg-foot">
        <button class="btn btn-soft" data-fclose>Отмена</button>
        ${persistOk
          ? `<button class="btn btn-primary" id="fz-go">${icon('archive',15)} Заморозить</button>`
          : `<button class="btn btn-soft" id="fz-plain">Без копии</button><button class="btn btn-primary" id="fz-go">${icon('download',15)} Копия и заморозка</button>`}
      </div></div></div>`;
    const close = ()=>{ root.innerHTML = ''; };
    root.querySelectorAll('[data-fclose]').forEach(b=>b.addEventListener('click', close));
    root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
    const go = root.querySelector('#fz-go');
    if(go) go.addEventListener('click', ()=>{ close(); runFreeze(topicId, {backup: !persistOk}); });
    const plain = root.querySelector('#fz-plain');
    if(plain) plain.addEventListener('click', ()=>{ close(); runFreeze(topicId, {backup: false}); });
  };
  run().catch(e=>{ console.warn('freeze:', e); toast('Не удалось посчитать план заморозки', {icon:'warning'}); });
}

/* Шторка темы остаётся открытой после заморозки — обновляем её содержимое,
   чтобы строка «Заморозить» превратилась в «Вернуть в облако». */
function refreshHubIfOpen(){
  const sheet = document.getElementById('topic-sheet');
  if(sheet && sheet.classList.contains('show') && typeof openTopicHub === 'function') openTopicHub();
}

/* ---------- прогресс ---------- */
function showFreezeProgress(total){
  const root = document.getElementById('modal-root');
  if(!root) return;
  root.innerHTML = `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('archive',18)} Замораживаю…</h3></div>
    <div class="dlg-body">
      <p id="fz-step" style="color:var(--ink2);font-weight:600">0 из ${total}</p>
      <div class="usage"><i id="fz-bar" style="width:0%"></i></div>
      <div class="d-note">Скачиваю в память телефона, проверяю копию, потом выгружаю из облака. Если прервётся — продолжу с этого же места.</div>
    </div></div></div>`;
}
function setFreezeProgress(done, total, label){
  const step = document.getElementById('fz-step');
  const bar = document.getElementById('fz-bar');
  if(step) step.textContent = `${done} из ${total}${label ? ' · ' + label : ''}`;
  if(bar) bar.style.width = Math.min(100, total ? done/total*100 : 0) + '%';
}
const hideFreezeProgress = ()=>{ const root = document.getElementById('modal-root'); if(root) root.innerHTML = ''; };

/* ---------- удаление объектов из бакета ---------- */
async function teaRemovePaths(paths){
  const list = (paths || []).filter(Boolean);
  if(!list.length) return {ok:true, failed:[]};
  if(typeof cloud === 'undefined' || !cloud || !cloud.client) {
    return {ok:false, failed:list.map(p=>({path:p, size:0}))};
  }
  for(let i=0;i<list.length;i+=100){
    const part = list.slice(i, i+100);
    try{
      const {error} = await cloud.client.storage.from(TEA_BUCKET).remove(part);
      if(error) throw error;
    }catch(e){
      console.warn('freeze: remove', e);
      return {ok:false, failed:list.map(p=>({path:p, size:0}))};
    }
  }
  return {ok:true, failed:[]};
}
function queueOrphans(items){
  const cur = LS.get(FREEZE_ORPHANS, []);
  const map = new Map((Array.isArray(cur) ? cur : []).map(x=>[x.path, x]));
  (items || []).forEach(x=>{ if(x && x.path) map.set(x.path, {path:x.path, size:Number(x.size)||0, at:Date.now()}); });
  LS.set(FREEZE_ORPHANS, [...map.values()]);
}
/* Объекты, которые не удалось удалить сразу, сносим при следующей связи:
   файл уже не нужен (в облаке на него никто не ссылается), но место занимает. */
async function processCloudOrphans(){
  if(typeof cloud === 'undefined' || !cloud || !cloud.client || cloud.needsLogin) return 0;
  const list = LS.get(FREEZE_ORPHANS, []);
  if(!Array.isArray(list) || !list.length) return 0;
  const r = await teaRemovePaths(list.map(x=>x.path));
  if(!r.ok) return 0;
  LS.set(FREEZE_ORPHANS, []);
  const bytes = list.reduce((s,x)=>s + (Number(x.size)||0), 0);
  if(bytes && window.Media && Media.subUsage) Media.subUsage(bytes, list.length);
  return list.length;
}

/* ---------- одна строка: архив → облако → удаление ---------- */
async function freezeOneMessage(job){
  const {m, items} = job;
  let bytes = 0;
  for(let i=0;i<items.length;i++){
    const it = items[i];
    const key = Media.arcKey(m.id, i);
    let blob = Media.arcHasSync(key) ? await Media.arcGet(key) : null;
    if(!blob){
      blob = await Media.getBlob(it.src);          // зеркало, иначе сеть
      if(!blob) throw freezeErr('download', it.n);
      await Media.arcPut(key, blob);
      blob = await Media.arcGet(key);              // проверяем, что реально лежит на диске
      if(!blob) throw freezeErr('verify', it.n);
    }
    it.size = blob.size;
    it.type = blob.type || it.t || '';
    bytes += blob.size;
    if(it.k === 'p' && !it.blur){
      const l = await Media.lqip(blob);
      it.blur = l.b; it.w = l.w; it.h = l.h;
    }
  }
  const payload = {at: Date.now(), items: items.map(it=>({
    k: it.k, p: it.p, s: it.size, t: it.type, n: it.n,
    ...(it.k === 'p' ? {b: it.blur, w: it.w, h: it.h} : {})
  }))};
  /* Облако — до удаления файлов. Если колонки frozen нет, строка не изменится. */
  const res = await dbUpdateMsg(Object.assign({}, m, {frozen: payload, image:'', images:null}));
  if(res && res.ok === false){
    const err = res.error || {};
    const code = String(err.code || '');
    if(code === '42703' || code === 'PGRST204' || /frozen/i.test(String(err.message || ''))) throw freezeErr('sql');
    throw freezeErr(res.transient ? 'offline' : 'cloud', err.message);
  }
  m.frozen = payload;
  m.image = '';
  delete m.images;
  persist();
  const removed = await teaRemovePaths(items.map(it=>({path: it.p, size: it.size})).map(x=>x.path));
  if(!removed.ok) queueOrphans(items.map(it=>({path: it.p, size: it.size})));
  if(window.Media && Media.subUsage) Media.subUsage(bytes, items.length);
  return bytes;
}

/* ---------- прогон по теме ---------- */
async function runFreeze(topicId, opts={}){
  const plan = await freezePlan(topicId);
  if(!plan.jobs.length){ toast('Уже нечего выгружать', {icon:'check'}); return; }
  if(opts.backup){
    try{ await backupTopic(topicId); }
    catch(e){ console.warn('freeze backup:', e); toast('Не удалось сделать копию темы', {icon:'warning'}); }
  }
  showFreezeProgress(plan.jobs.length);
  let done = 0, frozen = 0, failed = 0, freed = 0, stopped = '';
  for(const job of plan.jobs){
    try{
      freed += await freezeOneMessage(job);
      frozen++;
    }catch(e){
      failed++;
      const kind = e && e.freezeKind;
      console.warn('freeze:', kind, e && (e.freezeDetail || e.message));
      if(kind === 'sql'){ stopped = 'sql'; break; }
      if(kind === 'offline'){ stopped = 'offline'; break; }
    }
    setFreezeProgress(++done, plan.jobs.length, job.m.body ? String(job.m.body).slice(0,24) : '');
  }
  hideFreezeProgress();
  if(window.Media && Media.usage) Media.usage({force:true}).catch(()=>{});
  const where = stopped === 'sql' ? FREEZE_SQL_HINT
    : stopped === 'offline' ? 'Связь прервалась. Уже замороженное сохранено — запустите заморозку снова, она продолжит с места остановки.'
    : '';
  if(frozen && !stopped){
    toast(`Заморожено ${frozen} ${plural(frozen, 'сообщение', 'сообщения', 'сообщений')}, из облака освободилось ${humanSize(freed)}`, {icon:'check', dur:8000});
    play('success');
  } else if(where){
    toast(where, {icon:'warning', dur:12000});
  } else if(failed){
    toast('Часть медиа не удалось перенести: копии не подтвердились, облако не тронуто', {icon:'warning', dur:10000});
  }
  if(ui.view === 'thread') renderList(); else if(ui.view === 'gallery') renderGrid();
  refreshHubIfOpen();
}

/* ---------- резервная копия темы ---------- */
async function backupTopic(topicId){
  const t = topicById(topicId);
  if(!t || typeof downloadBlob !== 'function') return false;
  const msgs = topicMsgs(t.id);
  const raw = {v:1, profiles: state.profiles, settings: state.settings, topics:[t], messages: msgs};
  const clone = window.Media ? await Media.inlineState(raw) : JSON.parse(JSON.stringify(raw));
  const name = 'tea-topic-' + (String(t.title || 'tema').replace(/[^\wа-яё\-]+/gi, '-').slice(0,40) || 'tema') + '-' + new Date().toISOString().slice(0,10) + '.json';
  downloadBlob(new Blob([JSON.stringify(clone)], {type:'application/json'}), name);
  toast('Резервная копия темы сохранена в загрузки', {icon:'download'});
  return true;
}

/* ---------- возврат в облако ---------- */
function unfreezePlan(topicId){
  const msgs = (typeof topicMsgs === 'function' ? topicMsgs(topicId) : []).filter(m=>m && m.frozen);
  const jobs = [];
  let missing = 0, bytes = 0;
  msgs.forEach(m=>{
    const items = frozenItems(m);
    let ok = true, size = 0;
    items.forEach((it,i)=>{
      const key = Media.arcKey(m.id, i);
      const has = Media.arcHasSync(key) || (it.p && Media.mirrorHasSync(it.p));
      if(!has) ok = false;
      size += Number(it.s) || 0;
    });
    if(ok) jobs.push({m, items, size});
    else missing++;
    bytes += size;
  });
  return {jobs, missing, bytes};
}
async function unfreezeOneMessage(job){
  const {m, items} = job;
  const photos = [], files = [];
  let bytes = 0;
  for(let i=0;i<items.length;i++){
    const it = items[i];
    const key = Media.arcKey(m.id, i);
    let blob = Media.arcHasSync(key) ? await Media.arcGet(key) : null;
    if(!blob && it.p) blob = await Media.getBlob('sb:' + it.p);   // копия из зеркала
    if(!blob) throw freezeErr('download', it.n);
    let ref = '';
    try{ ref = await teaUploadBlob(blob instanceof Blob ? blob : new Blob([blob], {type: it.t || ''})); }
    catch(e){ throw freezeErr(e && e.cloudQuota ? 'cloudfull' : 'upload', it.n); }
    bytes += blob.size || 0;
    if(it.k === 'f') files.push(Media.fileValue({n: it.n || 'file', t: it.t || blob.type || '', s: blob.size || Number(it.s) || 0, d: ref}));
    else photos.push(ref);
  }
  const next = Object.assign({}, m, {frozen: null, image: photos[0] || (files[0] || ''), images: photos.length > 1 ? photos : null});
  const res = await dbUpdateMsg(next);
  if(res && res.ok === false) throw freezeErr(res.transient ? 'offline' : 'cloud');
  m.frozen = null;
  m.image = next.image;
  if(next.images) m.images = next.images; else delete m.images;
  persist();
  return bytes;
}
function openUnfreezeModal(topicId){
  const run = async ()=>{
    if(window.Media){
      await Media.arcWarm();
      if(Media.mirrorWarm) await Media.mirrorWarm();
    }
    const plan = unfreezePlan(topicId);
    if(!plan.jobs.length){
      toast(plan.missing ? 'Копий нет на этом устройстве — вернуть может только тот телефон, где тему морозили' : 'В этой теме нет замороженных фото', {icon:'warning', dur:10000});
      return;
    }
    confirmModal({
      title:'Вернуть фото в облако?',
      text: `${plan.jobs.length} ${plural(plan.jobs.length, 'сообщение', 'сообщения', 'сообщений')} и примерно ${humanSize(plan.bytes)} снова уедут в Supabase. Второе устройство увидит оригиналы.${plan.missing ? ` Не хватает копий у ${plan.missing} — эти останутся размытыми.` : ''}`,
      okLabel:'Вернуть',
      onOk: ()=> runUnfreeze(topicId)
    });
  };
  run().catch(e=>{ console.warn('unfreeze:', e); toast('Не удалось подготовить возврат', {icon:'warning'}); });
}
async function runUnfreeze(topicId){
  const plan = unfreezePlan(topicId);
  showFreezeProgress(plan.jobs.length);
  let done = 0, ok = 0, failed = 0, bytes = 0, stopped = '';
  for(const job of plan.jobs){
    try{
      bytes += await unfreezeOneMessage(job);
      ok++;
    }catch(e){
      failed++;
      const kind = e && e.freezeKind;
      console.warn('unfreeze:', kind, e && (e.freezeDetail || e.message));
      if(kind === 'offline' || kind === 'cloudfull'){ stopped = kind; break; }
    }
    setFreezeProgress(++done, plan.jobs.length);
  }
  hideFreezeProgress();
  if(window.Media && Media.usage) Media.usage({force:true}).catch(()=>{});
  if(ok && !stopped){
    toast(`В облако вернулось ${ok} ${plural(ok, 'сообщение', 'сообщения', 'сообщений')} (${humanSize(bytes)})`, {icon:'cloud', dur:8000});
    play('success');
  } else if(stopped === 'cloudfull'){
    toast('В облаке нет места для возврата. Освободите его или заморозьте другую тему.', {icon:'warning', dur:12000});
  } else if(stopped){
    toast('Связь прервалась — продолжите возврат, когда появится сеть', {icon:'warning', dur:10000});
  } else if(failed){
    toast('Не удалось вернуть часть фото — они остались в локальном архиве', {icon:'warning', dur:10000});
  }
  if(ui.view === 'thread') renderList(); else if(ui.view === 'gallery') renderGrid();
  refreshHubIfOpen();
}

/* ---------- сервисные действия ---------- */
async function downloadFromArc(mid, i){
  if(!window.Media) return;
  const key = Media.arcKey(mid, i);
  const blob = await Media.arcGet(key);
  if(!blob) return;
  const m = msgById(mid);
  const it = frozenItems(m)[i];
  downloadBlob(blob, (it && it.n) || 'file');
}
function frozenInfoToast(){
  toast('Это фото выгружено из облака: оригинал лежит в памяти телефона, где тему заморозили. Вернуть его в облако можно оттуда же.', {icon:'lock', dur:9000});
}
