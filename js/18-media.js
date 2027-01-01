'use strict';
/* ---------- медиа: тяжёлые файлы живут в IndexedDB, в state — ссылки ----------
   idb:<key> — локальный объект, sb:<path> — объект в приватном Supabase Storage.
   В localStorage попадают только такие ссылки, поэтому архив не упирается в 5 МБ. */
(function(){
  const DB_NAME = 'tea4two-media';
  const STORE = 'media';
  const DB_VERSION = 1;
  const REF = 'idb:';
  const ARC = 'arc:';
  const CLOUD = 'sb:';
  const BUCKET = 'tea-media';
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const urlCache = new Map();
  const dataRefCache = new Map();
  const signedCache = new Map();
  const pending = new Set();
  let dbPromise = null;
  let enabled = true;
  let rerenderTimer = 0;

  const isArc = v => typeof v === 'string' && v.startsWith(ARC);
  const isRef = v => typeof v === 'string' && (v.startsWith(REF) || v.startsWith(ARC));
  const isCloudRef = v => typeof v === 'string' && v.startsWith(CLOUD);
  const isData = v => typeof v === 'string' && /^data:image\//i.test(v);
  const isAnyData = v => typeof v === 'string' && /^data:/i.test(v);
  const isFile = v => typeof v === 'string' && v.startsWith('file:');
  const publicTeaPath = v => {
    if(typeof v !== 'string' || !/^https?:\/\//i.test(v)) return '';
    const m = v.match(/\/storage\/v1\/object\/public\/tea-media\/([^?#]+)/i);
    if(!m) return '';
    try{ return decodeURIComponent(m[1]); }catch(e){ return m[1]; }
  };
  const keyOf = v => v.slice(isArc(v) ? ARC.length : REF.length);
  const cloudPathOf = v => v.slice(CLOUD.length);
  const parseFile = v => {
    if(!isFile(v)) return null;
    try{ const f = JSON.parse(v.slice(5)); return f && typeof f === 'object' ? f : null; }catch(e){ return null; }
  };
  const fileValue = f => 'file:' + JSON.stringify(f);

  function openDB(){
    if(!('indexedDB' in window)) return Promise.reject(new Error('no-indexeddb'));
    if(dbPromise) return dbPromise;
    dbPromise = new Promise((res, rej) => {
      let rq;
      try{ rq = indexedDB.open(DB_NAME, DB_VERSION); }catch(e){ return rej(e); }
      rq.onupgradeneeded = () => {
        const db = rq.result;
        if(!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, {keyPath:'key'});
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error || new Error('indexeddb'));
      rq.onblocked = () => rej(new Error('indexeddb-blocked'));
    }).catch(e => { enabled = false; throw e; });
    return dbPromise;
  }

  async function putBlob(blob, key, meta={}){
    if(!blob) throw new Error('empty-blob');
    const db = await openDB();
    await new Promise((res, rej) => {
      let tx;
      try{ tx = db.transaction(STORE, 'readwrite'); }catch(e){ return rej(e); }
      tx.objectStore(STORE).put({
        key, blob, type: meta.type || blob.type || '', name: meta.name || '',
        size: blob.size || 0, createdAt: Date.now()
      });
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error || new Error('media-write'));
      tx.onabort = () => rej(tx.error || new Error('media-write'));
    }).catch(e => {
      if(window.StorageGuard) window.StorageGuard.fail('media');
      throw e;
    });
  }

  async function deleteByKeys(keys){
    const list = (Array.isArray(keys) ? keys : [keys])
      .filter(k => typeof k === 'string' && k)
      .map(k => (isRef(k) ? keyOf(k) : k));
    if(!list.length) return 0;
    const db = await openDB();
    await new Promise((res, rej) => {
      let tx;
      try{ tx = db.transaction(STORE, 'readwrite'); }catch(e){ return rej(e); }
      const store = tx.objectStore(STORE);
      list.forEach(key => store.delete(key));
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error || new Error('media-delete'));
      tx.onabort = () => rej(tx.error || new Error('media-delete'));
    });
    /* Файл удалён — убираем его из индексов, иначе arcHasSync будет врать
       и картинка останется «есть на диске», хотя байтов уже нет. */
    let arcChanged = false, mirrorChanged = false;
    list.forEach(key => {
      if(arcMap && arcMap[key]){
        arcSum = Math.max(0, arcSum - Number((arcMap[key] && arcMap[key].size) || 0));
        delete arcMap[key]; arcChanged = true;
      }
      const mp = key.startsWith(MIRROR) ? key.slice(MIRROR.length) : '';
      if(mp && mirrorMap && mirrorMap[mp]){
        mirrorSum = Math.max(0, mirrorSum - Number((mirrorMap[mp] && mirrorMap[mp].size) || 0));
        delete mirrorMap[mp]; mirrorChanged = true;
      }
      const url = urlCache.get(key);
      if(url){
        if(url.startsWith('blob:')){ try{ URL.revokeObjectURL(url); }catch(e){} }
        urlCache.delete(key);
      }
      dataRefCache.forEach((ref, dataUrl) => { if(ref === REF + key) dataRefCache.delete(dataUrl); });
      signedCache.delete(key);
    });
    if(arcChanged) writeJson(ARC_IDX, arcMap).catch(()=>{});
    if(mirrorChanged) writeJson(MIRROR_IDX, mirrorMap).catch(()=>{});
    return list.length;
  }

  async function getBlobByKey(key){
    const db = await openDB();
    return new Promise((res, rej) => {
      let tx;
      try{ tx = db.transaction(STORE, 'readonly'); }catch(e){ return rej(e); }
      const q = tx.objectStore(STORE).get(key);
      q.onsuccess = () => res(q.result ? q.result.blob : null);
      q.onerror = () => rej(q.error || new Error('media-read'));
    });
  }

  async function blobFromDataUrl(dataUrl){
    return (await fetch(dataUrl)).blob();
  }

  async function storeDataUrl(dataUrl, meta={}){
    if(!isAnyData(dataUrl) || !enabled) return dataUrl;
    if(dataRefCache.has(dataUrl)) return dataRefCache.get(dataUrl);
    const key = uuid();
    const ref = REF + key;
    const blob = await blobFromDataUrl(dataUrl);
    await putBlob(blob, key, meta);
    dataRefCache.set(dataUrl, ref);
    urlCache.set(key, dataUrl);
    return ref;
  }

  function refForDataUrl(dataUrl, meta={}){
    if(!isAnyData(dataUrl) || !enabled) return dataUrl;
    if(dataRefCache.has(dataUrl)) return dataRefCache.get(dataUrl);
    const key = uuid();
    const ref = REF + key;
    dataRefCache.set(dataUrl, ref);
    urlCache.set(key, dataUrl);
    const job = blobFromDataUrl(dataUrl).then(blob => putBlob(blob, key, meta));
    pending.add(job);
    job.catch(()=>{}).finally(()=>pending.delete(job));
    return ref;
  }

  async function storeValue(value, meta={}){
    if(isData(value)) return storeDataUrl(value, meta);
    if(isFile(value)){
      const f = parseFile(value);
      if(f && isAnyData(f.d)) f.d = await storeDataUrl(f.d, {name:f.n, type:f.t});
      return f ? fileValue(f) : value;
    }
    return value;
  }

  async function signedUrl(path){
    if(!path) return '';
    const hit = signedCache.get(path);
    if(hit && hit.until > Date.now()) return hit.url;
    if(typeof cloud === 'undefined' || !cloud || !cloud.client) return '';
    try{
      const {data, error} = await cloud.client.storage.from(BUCKET).createSignedUrl(path, 3600);
      if(error || !data || !data.signedUrl) return '';
      signedCache.set(path, {url:data.signedUrl, until:Date.now() + 50*60*1000});
      return data.signedUrl;
    }catch(e){ return ''; }
  }

  /* ---------- счётчик облака ----------
     Серверного агрегата в Supabase нет: storage.list() отдаёт по 100 объектов,
     поэтому считаем пачками и держим результат в prefs, а в интерфейсе честно
     помечаем приблизительность. Свои загрузки правим инкрементально, чтобы
     не пересчитывать весь бакет после каждого фото. */
  const FREE_CLOUD = 1024*1024*1024;
  const CLOUD_WARN = 0.95;
  const USAGE_TTL = 10*60000;
  const USAGE_PAGE = 100, USAGE_MAX_PAGES = 120;

  const usageCached = () => (typeof prefs !== 'undefined' && prefs && prefs.cloudUsage) || null;
  function saveUsage(u){
    if(typeof prefs === 'undefined' || !prefs) return;
    prefs.cloudUsage = u;
    try{ LS.set(K.prefs, prefs); }catch(e){}
  }
  async function measureUsage(){
    if(typeof cloud === 'undefined' || !cloud || !cloud.client || cloud.needsLogin) return usageCached();
    const l = await cloudListing({force:true});
    const out = {bytes:l.bytes, count:l.count, at:l.at, approx:l.approx, complete:l.complete, error:l.error};
    if(!out.error || out.count) saveUsage(out);
    return out;
  }
  /* Один обход бакета — и для счётчика, и для dry-run заморозки (нужны размеры
     конкретных путей). Список живёт 5 минут в памяти. */
  let listingCache = null;
  async function cloudListing(opts={}){
    if(!opts.force && listingCache && Date.now() - listingCache.at < 5*60000) return listingCache;
    const out = {sizes:new Map(), bytes:0, count:0, at:Date.now(), approx:false, complete:true, error:''};
    if(typeof cloud === 'undefined' || !cloud || !cloud.client || cloud.needsLogin){
      out.error = 'no-cloud'; out.approx = true;
      return out;
    }
    try{
      for(let page=0; page<USAGE_MAX_PAGES; page++){
        const {data, error} = await cloud.client.storage.from(BUCKET)
          .list('', {limit:USAGE_PAGE, offset: page*USAGE_PAGE, sortBy:{column:'name', order:'asc'}});
        if(error) throw error;
        const rows = Array.isArray(data) ? data : [];
        rows.forEach(r=>{
          if(!r || !r.name) return;
          out.count++;
          const size = Number(r.metadata && r.metadata.size);
          if(Number.isFinite(size) && size > 0){ out.bytes += size; out.sizes.set(r.name, size); }
          else out.approx = true;            // старые объекты без метаданных
        });
        if(rows.length < USAGE_PAGE) break;
        if(page === USAGE_MAX_PAGES-1){ out.complete = false; out.approx = true; }
      }
    }catch(e){ out.error = String((e && e.message) || e); out.approx = true; }
    if(!out.error) listingCache = out;
    return out;
  }
  async function usage(opts={}){
    const cached = usageCached();
    const fresh = cached && !cached.error && (Date.now() - Number(cached.at||0) < USAGE_TTL);
    if(!opts.force && fresh) return cached;
    if(!opts.force && (typeof cloud === 'undefined' || !cloud || !cloud.client)) return cached;
    return await measureUsage();
  }
  function addUsage(bytes, count){
    const u = usageCached(); const n = Number(bytes)||0;
    if(!u || n <= 0) return;
    u.bytes = Number(u.bytes||0) + n;
    u.count = Number(u.count||0) + (Number(count)||1);
    saveUsage(u);
  }
  function subUsage(bytes, count){
    const u = usageCached(); const n = Number(bytes)||0;
    if(!u || n <= 0) return;
    u.bytes = Math.max(0, Number(u.bytes||0) - n);
    u.count = Math.max(0, Number(u.count||0) - (Number(count)||1));
    saveUsage(u);
  }
  /* Сколько ещё влезет до 95% квоты. null — ещё ни разу не считали: тогда не мешаем. */
  function quotaLeft(){
    const u = usageCached();
    if(!u || !Number.isFinite(Number(u.bytes))) return null;
    return Math.max(0, FREE_CLOUD*CLOUD_WARN - Number(u.bytes));
  }
  function markFull(){
    const u = usageCached() || {count:0, at:Date.now(), approx:true, complete:false, error:''};
    u.bytes = FREE_CLOUD; u.full = true; u.approx = true;
    saveUsage(u);
  }

  /* ---------- локальное зеркало облачных файлов ----------
     Бакет приватный, поэтому каждая картинка на втором устройстве тянется
     из Supabase заново. Скачанные байты кладём в IndexedDB под ключом sb|<path>
     и дальше отдаём blob-URL с диска: без повторного трафика и без мигания. */
  const MIRROR = 'sb|';
  const MIRROR_IDX = 'idx|mirror';
  const MIRROR_MAX = 1536*1024*1024;
  let mirrorMap = null, mirrorSum = 0;

  async function readJson(key){
    const db = await openDB();
    return new Promise((res, rej) => {
      let tx;
      try{ tx = db.transaction(STORE, 'readonly'); }catch(e){ return rej(e); }
      const q = tx.objectStore(STORE).get(key);
      q.onsuccess = () => {
        const rec = q.result;
        if(!rec) return res(null);
        try{ res(rec.json ? JSON.parse(rec.json) : null); }catch(e){ res(null); }
      };
      q.onerror = () => rej(q.error || new Error('media-read'));
    });
  }
  async function writeJson(key, obj){
    const db = await openDB();
    return new Promise((res, rej) => {
      let tx;
      try{ tx = db.transaction(STORE, 'readwrite'); }catch(e){ return rej(e); }
      tx.objectStore(STORE).put({key, json: JSON.stringify(obj || {}), createdAt: Date.now()});
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error || new Error('media-write'));
      tx.onabort = () => rej(tx.error || new Error('media-write'));
    });
  }
  async function mirrorIndex(){
    if(mirrorMap) return mirrorMap;
    mirrorMap = {};
    try{
      const raw = await readJson(MIRROR_IDX);
      if(raw && typeof raw === 'object') mirrorMap = raw;
    }catch(e){}
    mirrorSum = Object.keys(mirrorMap).reduce((s,p)=>s + Number((mirrorMap[p] && mirrorMap[p].size)||0), 0);
    return mirrorMap;
  }
  function mirrorIndexFlush(){ if(mirrorMap) writeJson(MIRROR_IDX, mirrorMap).catch(()=>{}); }
  async function mirrorHas(path){ await mirrorIndex(); return !!mirrorMap[path]; }
  async function mirrorDrop(path){
    await mirrorIndex();
    if(mirrorMap[path]){
      mirrorSum = Math.max(0, mirrorSum - Number((mirrorMap[path] && mirrorMap[path].size)||0));
      delete mirrorMap[path];
      mirrorIndexFlush();
    }
    try{ await deleteByKeys([MIRROR + path]); }catch(e){}
  }
  async function mirrorPrune(need){
    await mirrorIndex();
    if(mirrorSum + Number(need||0) <= MIRROR_MAX) return 0;
    const items = Object.keys(mirrorMap)
      .map(p=>({p, at:Number((mirrorMap[p] && mirrorMap[p].at)||0), size:Number((mirrorMap[p] && mirrorMap[p].size)||0)}))
      .sort((a,b)=>a.at-b.at);
    let i = 0;
    while(mirrorSum + Number(need||0) > MIRROR_MAX && i < items.length){ await mirrorDrop(items[i].p); i++; }
    return i;
  }
  /* Тихая проверка места: зеркало — кеш, поэтому при нехватке просто не кэшируем
     и не показываем модалку «мало места» (она про потерю данных, а не про кеш). */
  async function quietSpace(extra){
    try{
      if(!navigator.storage || !navigator.storage.estimate) return true;
      const e = await navigator.storage.estimate();
      const quota = Number(e.quota)||0, used = Number(e.usage)||0;
      return !quota || used + Number(extra||0) < quota*0.9;
    }catch(e){ return true; }
  }
  async function mirrorPut(path, blob){
    if(!path || !blob || !blob.size) return false;
    await mirrorIndex();
    if(mirrorMap[path]) return true;
    if(!(await quietSpace(blob.size))) return false;
    try{ await putBlob(blob, MIRROR + path, {name: String(path).split('/').pop()||'', type: blob.type}); }
    catch(e){ return false; }
    mirrorMap[path] = {size: blob.size, at: Date.now()};
    mirrorSum += blob.size;
    await mirrorPrune(0);
    mirrorIndexFlush();
    return true;
  }
  async function cloudToUrl(path){
    if(!path) return '';
    const key = MIRROR + path;
    if(urlCache.has(key)) return urlCache.get(key);
    await mirrorIndex();
    if(mirrorMap[path]){
      let blob = null;
      try{ blob = await getBlobByKey(key); }catch(e){}
      if(blob){
        const u = URL.createObjectURL(blob);
        urlCache.set(key, u);
        return u;
      }
      await mirrorDrop(path);            // индекс разошёлся с данными
    }
    const signed = await signedUrl(path);
    if(!signed) return '';
    try{
      const resp = await fetch(signed);
      if(!resp.ok) return signed;
      const blob = await resp.blob();
      if(!blob || !blob.size) return signed;
      if(await mirrorPut(path, blob)){
        const u = URL.createObjectURL(blob);
        urlCache.set(key, u);
        return u;
      }
      return signed;
    }catch(e){ return signed; }
  }
  const mirrorHasSync = path => !!(mirrorMap && mirrorMap[path]);
  function mirrorStats(){
    const map = mirrorMap || {};
    return {count: Object.keys(map).length, bytes: mirrorSum, limit: MIRROR_MAX};
  }

  /* ---------- локальный архив замороженных фото ----------
     Ключ — <msgId>:<i> (i — номер элемента в frozen.items), значение — сам файл.
     Это не кеш, а единственная копия: чистим только вместе с сообщением. */
  const ARC_IDX = 'idx|arc';
  let arcMap = null, arcSum = 0;
  const arcKey = (mid, i) => String(mid) + ':' + Number(i);
  const arcRef = (mid, i) => ARC + arcKey(mid, i);
  async function arcIndex(){
    if(arcMap) return arcMap;
    arcMap = {};
    try{
      const raw = await readJson(ARC_IDX);
      if(raw && typeof raw === 'object') arcMap = raw;
    }catch(e){}
    arcSum = Object.keys(arcMap).reduce((s,k)=>s + Number((arcMap[k] && arcMap[k].size)||0), 0);
    return arcMap;
  }
  const arcWarm = () => arcIndex();
  const arcHasSync = key => !!(arcMap && arcMap[key]);
  async function arcHas(key){ await arcIndex(); return arcHasSync(key); }
  async function arcGet(key){
    try{ return await getBlobByKey(key); }catch(e){ return null; }
  }
  async function arcPut(key, blob){
    if(!key || !blob) throw new Error('arc-empty');
    await putBlob(blob, key, {name:'archive', type: blob.type||''});
    await arcIndex();
    if(!arcMap[key]) arcSum += blob.size;
    arcMap[key] = {size: blob.size, at: Date.now()};
    writeJson(ARC_IDX, arcMap).catch(()=>{});
    return true;
  }
  async function arcDelete(key){
    await arcIndex();
    if(arcMap[key]){
      arcSum = Math.max(0, arcSum - Number((arcMap[key] && arcMap[key].size)||0));
      delete arcMap[key];
      writeJson(ARC_IDX, arcMap).catch(()=>{});
    }
    try{ await deleteByKeys([key]); }catch(e){}
  }
  async function arcKeysFor(mid){
    await arcIndex();
    const p = String(mid) + ':';
    return Object.keys(arcMap).filter(k=>k.startsWith(p));
  }
  function arcStats(){
    const map = arcMap || {};
    return {count: Object.keys(map).length, bytes: arcSum};
  }

  /* ---------- LQIP: размытая подложка на ~150 байт ----------
     Уменьшаем картинку до 32 px по длинной стороне и жмём: этого хватает,
     чтобы второй телефон видел силуэт, а не серый прямоугольник. */
  function loadImage(blob){
    return new Promise((res, rej)=>{
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = ()=>{ URL.revokeObjectURL(url); res(img); };
      img.onerror = ()=>{ URL.revokeObjectURL(url); rej(new Error('bad image')); };
      img.src = url;
    });
  }
  async function lqip(blob, opts={}){
    const maxLen = Number(opts.maxLen) || 260;
    const img = await loadImage(blob);
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    let best = '';
    for(const side of [24, 16, 12, 10, 8]){
      const scale = Math.min(1, side / Math.max(w || side, h || side));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round((w || side) * scale));
      cv.height = Math.max(1, Math.round((h || side) * scale));
      let cx;
      try{ cx = cv.getContext('2d', {willReadFrequently:true}); }catch(e){ cx = cv.getContext('2d'); }
      if(!cx) continue;
      cx.drawImage(img, 0, 0, cv.width, cv.height);
      /* Грубая палитра: после CSS-блюра разницы не видно, зато PNG жмётся втрое. */
      try{
        const d = cx.getImageData(0, 0, cv.width, cv.height), p = d.data;
        for(let i=0;i<p.length;i+=4){
          p[i] = Math.round(p[i]/64)*64;
          p[i+1] = Math.round(p[i+1]/64)*64;
          p[i+2] = Math.round(p[i+2]/64)*64;
        }
        cx.putImageData(d, 0, 0);
      }catch(e){}
      best = cv.toDataURL('image/png');
      if(best.length <= maxLen) return {b:best, w, h};
    }
    return {b:best, w, h};
  }

  /* Локальная память: без persist() iOS может выселить IndexedDB. */
  let persistState = null;
  async function requestPersist(){
    if(!navigator.storage || !navigator.storage.persist) return null;
    try{
      let ok = await navigator.storage.persisted();
      if(!ok) ok = await navigator.storage.persist();
      persistState = {ok:!!ok, at:Date.now()};
      if(typeof prefs !== 'undefined' && prefs){
        prefs.localPersist = persistState;
        try{ LS.set(K.prefs, prefs); }catch(e){}
      }
      return !!ok;
    }catch(e){ return null; }
  }
  function persistInfo(){
    if(typeof prefs !== 'undefined' && prefs && prefs.localPersist) return prefs.localPersist;
    return persistState;
  }

  async function resolve(value){
    if(!value || typeof value !== 'string') return value;
    if(isRef(value)){
      const key = keyOf(value);
      if(urlCache.has(key)) return urlCache.get(key);
      try{
        const blob = await getBlobByKey(key);
        if(!blob) return '';
        const url = URL.createObjectURL(blob);
        urlCache.set(key, url);
        return url;
      }catch(e){ return ''; }
    }
    if(isCloudRef(value)) return cloudToUrl(cloudPathOf(value));
    const pub = publicTeaPath(value);
    if(pub) return (await signedUrl(pub)) || value;
    if(isFile(value)){
      const f = parseFile(value);
      return f ? resolve(f.d) : '';
    }
    return value;
  }

  function src(value){
    if(!value || typeof value !== 'string') return value;
    if(isRef(value)){
      const key = keyOf(value);
      if(urlCache.has(key)) return urlCache.get(key);
      resolve(value).then(u => { if(u) scheduleRerender(); });
      return BLANK;
    }
    if(isCloudRef(value)){
      const path = cloudPathOf(value);
      const cached = urlCache.get(MIRROR + path);
      if(cached) return cached;
      resolve(value).then(u => { if(u) scheduleRerender(); });
      return BLANK;
    }
    const pub = publicTeaPath(value);
    if(pub){
      const hit = signedCache.get(pub);
      if(hit && hit.until > Date.now()) return hit.url;
      signedUrl(pub).then(u => { if(u) scheduleRerender(); });
      return value;
    }
    if(isFile(value)) return BLANK;
    return value;
  }

  async function getBlob(value){
    if(!value || typeof value !== 'string') return null;
    if(isRef(value)){
      const key = keyOf(value);
      if(urlCache.has(key)) return (await fetch(urlCache.get(key))).blob();
      try{ return await getBlobByKey(key); }catch(e){ return null; }
    }
    if(isCloudRef(value)){
      const path = cloudPathOf(value);
      if(await mirrorHas(path)){
        const local = await getBlobByKey(MIRROR + path).catch(()=>null);
        if(local) return local;
      }
      const url = await signedUrl(path);
      if(!url) return null;
      try{ return (await fetch(url)).blob(); }catch(e){ return null; }
    }
    const pub = publicTeaPath(value);
    if(pub){
      const url = (await signedUrl(pub)) || value;
      try{ return (await fetch(url)).blob(); }catch(e){ return null; }
    }
    if(isFile(value)){
      const f = parseFile(value);
      return f ? getBlob(f.d) : null;
    }
    if(isAnyData(value)){ try{ return await blobFromDataUrl(value); }catch(e){ return null; } }
    if(/^https?:\/\//i.test(value)){ try{ return (await fetch(value)).blob(); }catch(e){ return null; } }
    return null;
  }

  async function toDataUrl(value){
    if(!value || typeof value !== 'string') return value;
    if(isData(value)) return value;
    if(isFile(value)){
      const f = parseFile(value);
      if(f && f.d){ f.d = await toDataUrl(f.d); return fileValue(f); }
      return value;
    }
    if(!isRef(value) && !isCloudRef(value) && !/^https?:\/\//i.test(value)) return value;
    const blob = await getBlob(value);
    if(!blob) return value;
    return await new Promise(res => {
      const r = new FileReader();
      r.onload = () => res(String(r.result || value));
      r.onerror = () => res(value);
      r.readAsDataURL(blob);
    });
  }

  function collectValues(st){
    const out = [];
    const add = v => { if(typeof v === 'string' && (isRef(v) || isCloudRef(v) || isFile(v))) out.push(v); };
    (st.messages || []).forEach(m => { add(m.image); (m.images || []).forEach(add); });
    (st.topics || []).forEach(t => { add(t.cover); (t.notes || []).forEach(n => add(n.image)); });
    return out;
  }

  async function migrateState(st){
    if(!st || !enabled) return st;
    const jobs = [];
    const migrateValue = async (owner, key, meta={}) => {
      const v = owner[key];
      if(isData(v)) owner[key] = await storeDataUrl(v, meta);
      else if(isFile(v)){
        const f = parseFile(v);
        if(f && isAnyData(f.d)){ f.d = await storeDataUrl(f.d, {name:f.n, type:f.t}); owner[key] = fileValue(f); }
      }
    };
    (st.messages || []).forEach(m => {
      jobs.push(migrateValue(m, 'image', {name:'message-image'}));
      if(Array.isArray(m.images)) m.images.forEach((v,i) => {
        if(isData(v)) jobs.push(storeDataUrl(v, {name:'message-image'}).then(ref => { m.images[i] = ref; }));
        else if(isFile(v)) jobs.push(storeValue(v).then(x => { m.images[i] = x; }));
        else if(publicTeaPath(v)) m.images[i] = CLOUD + publicTeaPath(v);
      });
    });
    (st.topics || []).forEach(t => {
      jobs.push(migrateValue(t, 'cover', {name:'cover'}));
      (t.notes || []).forEach(n => jobs.push(migrateValue(n, 'image', {name:'note-image'})));
    });
    await Promise.all(jobs.map(p => p.catch(()=>{})));
    return st;
  }

  function sanitizeState(st){
    if(!st || !enabled) return st;
    const fix = (owner, key, meta={}) => {
      const pub = publicTeaPath(owner[key]);
      if(pub){ owner[key] = CLOUD + pub; return; }
      if(isData(owner[key])) owner[key] = refForDataUrl(owner[key], meta);
      else if(isFile(owner[key])){
        const f = parseFile(owner[key]);
        if(f && isAnyData(f.d)){ f.d = refForDataUrl(f.d, {name:f.n, type:f.t}); owner[key] = fileValue(f); }
        else if(f && publicTeaPath(f.d)){ f.d = CLOUD + publicTeaPath(f.d); owner[key] = fileValue(f); }
      }
    };
    (st.messages || []).forEach(m => {
      fix(m, 'image', {name:'message-image'});
      if(Array.isArray(m.images)) m.images.forEach((v,i) => {
        const pub = publicTeaPath(v);
        if(pub) m.images[i] = CLOUD + pub;
        else if(isData(v)) m.images[i] = refForDataUrl(v, {name:'message-image'});
        else if(isFile(v)){ const f = parseFile(v); if(f && isAnyData(f.d)){ f.d = refForDataUrl(f.d, {name:f.n,type:f.t}); m.images[i] = fileValue(f); } }
      });
    });
    (st.topics || []).forEach(t => {
      fix(t, 'cover', {name:'cover'});
      (t.notes || []).forEach(n => fix(n, 'image', {name:'note-image'}));
    });
    return st;
  }

  /* Возвращает ещё и сами изменённые строки: их надо сразу увести в облако,
     иначе при следующей синхронизации публичные ссылки вернутся и миграция
     сработает снова (и снова покажет тост). */
  function migratePublicState(st){
    if(!st) return {count:0, messages:[], topics:[]};
    let moved = 0;
    const msgs = new Set(), tps = new Set();
    const fix = (v, mark) => {
      const pub = publicTeaPath(v);
      if(pub){ moved++; mark(); return CLOUD + pub; }
      if(isFile(v)){
        const f = parseFile(v);
        const pubD = f ? publicTeaPath(f.d) : '';
        if(pubD){ f.d = CLOUD + pubD; moved++; mark(); return fileValue(f); }
      }
      return v;
    };
    (st.messages || []).forEach(m => {
      const mark = () => msgs.add(m);
      m.image = fix(m.image, mark);
      if(Array.isArray(m.images)) m.images = m.images.map(v => fix(v, mark));
    });
    (st.topics || []).forEach(t => {
      const mark = () => tps.add(t);
      t.cover = fix(t.cover, mark);
      (t.notes || []).forEach(n => { n.image = fix(n.image, mark); });
    });
    return {count:moved, messages:[...msgs], topics:[...tps]};
  }

  async function primeState(st){
    if(!st) return;
    const values = [...new Set(collectValues(st))];
    let i = 0;
    const worker = async () => {
      while(i < values.length){
        const v = values[i++];
        try{ await resolve(v); }catch(e){}
      }
    };
    await Promise.all(Array.from({length:Math.min(6, values.length)}, worker));
  }

  async function inlineState(st){
    const clone = JSON.parse(JSON.stringify(st));
    for(const m of (clone.messages || [])){
      if(m.image) m.image = await toDataUrl(m.image);
      if(Array.isArray(m.images)) m.images = await Promise.all(m.images.map(toDataUrl));
      /* Замороженное фото лежит только на диске — без этого бэкап потерял бы его. */
      if(m.frozen && !m.image){
        await arcIndex();
        const items = Array.isArray(m.frozen.items) ? m.frozen.items : [];
        const pics = [];
        for(let i=0;i<items.length;i++){
          if(!items[i] || items[i].k !== 'p') continue;
          const key = arcKey(m.id, i);
          if(!arcHasSync(key)) continue;
          const d = await toDataUrl(ARC + key);
          if(d && d.startsWith('data:image/')) pics.push(d);
        }
        if(pics.length){ m.image = pics[0]; if(pics.length>1) m.images = pics; }
      }
    }
    for(const t of (clone.topics || [])){
      if(t.cover) t.cover = await toDataUrl(t.cover);
      for(const n of (t.notes || [])) if(n.image) n.image = await toDataUrl(n.image);
    }
    return clone;
  }

  function scheduleRerender(){
    if(rerenderTimer) return;
    rerenderTimer = setTimeout(() => {
      rerenderTimer = 0;
      try{
        if(typeof ui === 'undefined' || !ui || typeof state === 'undefined' || !state) return;
        if(ui.view === 'gallery' && typeof renderGrid === 'function') renderGrid();
        else if(ui.view === 'thread'){
          if(ui.reader && typeof renderReaderPage === 'function') renderReaderPage(topicById(ui.topicId));
          else if(typeof renderList === 'function') renderList();
        }
        else if(ui.view === 'board' && typeof renderIdeaCards === 'function') renderIdeaCards();
        document.querySelectorAll('img[data-media-src]').forEach(img=>{
          const raw = img.getAttribute('data-media-src');
          if(raw){ const url = src(raw); if(url && url !== BLANK) img.src = url; }
        });
        if(typeof renderAttach === 'function') renderAttach();
        if(typeof renderBoard === 'function' && document.getElementById('pinboard')) renderBoard();
      }catch(e){}
    }, 40);
  }

  async function ensure(extra=0){
    if(!navigator.storage || !navigator.storage.estimate) return true;
    try{
      const e = await navigator.storage.estimate();
      const usage = Number(e.usage) || 0, quota = Number(e.quota) || 0;
      if(quota && usage + extra > quota * 0.9){
        StorageGuard.blocked = true;
        StorageGuard.show('space');
        return false;
      }
      if(quota && usage < quota * 0.82) StorageGuard.blocked = false;
      return true;
    }catch(e){ return true; }
  }

  const StorageGuard = {
    blocked:false, shownAt:0,
    ensure,
    fail(kind){
      this.blocked = true;
      this.show(kind || 'write');
    },
    show(kind){
      if(Date.now() - this.shownAt < 3000) return;
      this.shownAt = Date.now();
      if(document.getElementById('storage-modal')) return;
      const root = document.getElementById('modal-root');
      if(!root){ try{ toast('Не хватает места в браузере. Сделайте экспорт и освободите место.', {icon:'warning',dur:8000}); }catch(e){} return; }
      const why = kind === 'media' ? 'Не удалось сохранить фото или файл: в браузере закончилось место.' : 'Браузер не смог сохранить архив: закончилось место.';
      root.innerHTML = `<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="storage-title">
        <div class="dlg-head"><h3 id="storage-title">${icon('warning',18)} Мало места</h3><button class="icon-btn" data-storage-close aria-label="Закрыть">${icon('x',18)}</button></div>
        <div class="dlg-body"><p style="color:var(--ink2);font-weight:600">${esc(why)} Новые сообщения и файлы временно не сохраняются, чтобы не потерять старое.</p>
        <div class="d-note">Скачайте полный бэкап, затем удалите лишние темы/сообщения или старые ночные копии в настройках. После освобождения места запись снова заработает.</div></div>
        <div class="dlg-foot"><button class="btn btn-soft" data-storage-close>Понятно</button><button class="btn btn-soft" data-storage-settings>Настройки</button><button class="btn btn-primary" data-storage-backup>${icon('download',15)} Скачать бэкап</button></div>
      </div></div>`;
      const close = () => { if(root) root.innerHTML = ''; };
      root.querySelectorAll('[data-storage-close]').forEach(b => b.addEventListener('click', close));
      const scrim = root.querySelector('[data-scrim]');
      if(scrim) scrim.addEventListener('click', e => { if(e.target === scrim) close(); });
      const backup = root.querySelector('[data-storage-backup]');
      if(backup) backup.addEventListener('click', () => { close(); if(typeof fullBackup === 'function') fullBackup(); });
      const settings = root.querySelector('[data-storage-settings]');
      if(settings) settings.addEventListener('click', () => { close(); if(typeof openDrawer === 'function') openDrawer(); });
    }
  };

  window.Media = {
    REF, CLOUD, BLANK, isRef, isCloudRef, isData, isFile, parseFile, fileValue,
    storeDataUrl, storeValue, refForDataUrl, resolve, src, getBlob, toDataUrl,
    delete: deleteByKeys, deleteKeys: deleteByKeys,
    migrateState, sanitizeState, migratePublicState, primeState, inlineState, scheduleRerender,
    FREE_CLOUD, usage, usageInfo: usageCached, cloudListing, addUsage, subUsage, quotaLeft, markFull,
    mirrorStats, mirrorWarm: mirrorIndex, mirrorHasSync, requestPersist, persistInfo,
    ARC, arcKey, arcRef, arcWarm, arcHas, arcHasSync, arcGet, arcPut, arcDelete, arcKeysFor, arcStats, lqip,
    get enabled(){ return enabled; }
  };
  window.StorageGuard = StorageGuard;
})();
