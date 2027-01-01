'use strict';
/* ---------- медиа: тяжёлые файлы живут в IndexedDB, в state — ссылки ----------
   idb:<key> — локальный объект, sb:<path> — объект в приватном Supabase Storage.
   В localStorage попадают только такие ссылки, поэтому архив не упирается в 5 МБ. */
(function(){
  const DB_NAME = 'tea4two-media';
  const STORE = 'media';
  const DB_VERSION = 1;
  const REF = 'idb:';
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

  const isRef = v => typeof v === 'string' && v.startsWith(REF);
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
  const keyOf = v => v.slice(REF.length);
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
      .map(k => (k.startsWith(REF) ? keyOf(k) : k));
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
    list.forEach(key => {
      const url = urlCache.get(key);
      if(url){
        if(url.startsWith('blob:')){ try{ URL.revokeObjectURL(url); }catch(e){} }
        urlCache.delete(key);
      }
      dataRefCache.forEach((ref, dataUrl) => { if(ref === REF + key) dataRefCache.delete(dataUrl); });
      signedCache.delete(key);
    });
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
    if(isCloudRef(value)) return signedUrl(cloudPathOf(value));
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
      const hit = signedCache.get(path);
      if(hit && hit.until > Date.now()) return hit.url;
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
      const url = await signedUrl(cloudPathOf(value));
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

  function migratePublicState(st){
    if(!st) return 0;
    let moved = 0;
    const fix = v => {
      const pub = publicTeaPath(v);
      if(pub){ moved++; return CLOUD + pub; }
      if(isFile(v)){
        const f = parseFile(v);
        const pubD = f ? publicTeaPath(f.d) : '';
        if(pubD){ f.d = CLOUD + pubD; moved++; return fileValue(f); }
      }
      return v;
    };
    (st.messages || []).forEach(m => {
      m.image = fix(m.image);
      if(Array.isArray(m.images)) m.images = m.images.map(fix);
    });
    (st.topics || []).forEach(t => {
      t.cover = fix(t.cover);
      (t.notes || []).forEach(n => { n.image = fix(n.image); });
    });
    return moved;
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
    get enabled(){ return enabled; }
  };
  window.StorageGuard = StorageGuard;
})();
