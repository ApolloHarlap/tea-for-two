'use strict';
/* ---------- панель смайлов ----------
   Базовый набор — графика Twemoji (CC-BY 4.0), картинки лежат локально
   в assets/emojis-twemoji/ (не системный шрифт — не превращаются в квадратики).
   Кастомные — из assets/emojis-xhs/ по списку в js/xhs-emojis.js.
*/
const BASE_EMOJIS = [
  { ch:'🤙', file:'1f919', label:'Круто' },
  { ch:'🗿', file:'1f5ff', label:'Моаи' },
  { ch:'🤏', file:'1f90f', label:'Чуть-чуть' },
  { ch:'😑', file:'1f611', label:'Без эмоций' },
  { ch:'🥵', file:'1f975', label:'Жарко' },
  { ch:'🤣', file:'1f923', label:'Смех до слёз' },
  { ch:'🐱', file:'1f431', label:'Котик' },
  { ch:'😬', file:'1f62c', label:'Неловко' },
  { ch:'✌', file:'270c', label:'Мир' },
  { ch:'👉', file:'1f449', label:'Туда' },
  { ch:'👈', file:'1f448', label:'Сюда' },
  { ch:'❤', file:'2764', label:'Сердце' },
  { ch:'😴', file:'1f634', label:'Спит' },
  { ch:'👋', file:'1f44b', label:'Привет' },
  { ch:'😰', file:'1f630', label:'Тревожно' },
  { ch:'😱', file:'1f631', label:'Крик' },
  { ch:'😸', file:'1f638', label:'Котик смеётся' },
  { ch:'😂', file:'1f602', label:'Слёзы от смеха' }
];
const BASE_SRC = e => `assets/emojis-twemoji/${e.file}.svg`;
const xhsList = () => (window.XHS_EMOJIS || []).filter(e => e && e.id && e.src);
const xhsById = id => xhsList().find(e => e.id === id);

function emojiPanelHTML(){
  const base = BASE_EMOJIS.map(e =>
    `<button type="button" class="ep-btn" data-emoji-pick="${esc(e.ch)}" title="${esc(e.label)}" aria-label="${esc(e.label)}"><img src="${esc(BASE_SRC(e))}" alt="${e.ch}" loading="lazy"></button>`
  ).join('');
  const xhs = xhsList().map(e =>
    `<button type="button" class="ep-btn ep-xhs" data-emoji-pick=":xhs:${esc(e.id)}:" title="${esc(e.label)}" aria-label="${esc(e.label)}"><img src="${esc(e.src)}" alt="${esc(e.label)}" loading="lazy"></button>`
  ).join('');
  const stickers = `<div class="ep-section ep-stickers">
    <div class="ep-title">Стикеры <span class="ep-hint">PNG / WebP / JPG · на этом устройстве</span></div>
    <div class="ep-grid ep-sticker-grid" id="ep-sticker-grid"></div>
  </div>`;
  return `<div class="ep-section"><div class="ep-title">Базовые</div><div class="ep-grid">${base}</div></div>` +
    (xhs ? `<div class="ep-section"><div class="ep-title">Сяохуншу <span class="ep-hint">${xhsList().length} смайлов · свои — в assets/emojis-xhs/</span></div><div class="ep-grid">${xhs}</div></div>` : '') +
    stickers;
}

let emojiComposerWasFocused = false;
function toggleEmojiPanel(force){
  const panel = document.getElementById('emoji-panel');
  if(!panel) return;
  const btn = document.querySelector('[data-emoji-toggle]');
  const open = force === undefined ? panel.hasAttribute('hidden') : force;
  if(open){
    if(document.activeElement === document.getElementById('composer-ta')) emojiComposerWasFocused = true;
    panel.innerHTML = emojiPanelHTML();
    renderStickerGrid();
    panel.removeAttribute('hidden');
    if(btn) btn.classList.add('on');
  } else {
    panel.setAttribute('hidden','');
    if(btn) btn.classList.remove('on');
    emojiComposerWasFocused = false;
  }
}

function rememberEmojiComposerFocus(e){
  if(!e.target || !e.target.closest || !e.target.closest('[data-emoji-toggle]')) return;
  const ta = document.getElementById('composer-ta');
  emojiComposerWasFocused = !!ta && document.activeElement === ta;
}
document.addEventListener('pointerdown', rememberEmojiComposerFocus, true);
if(!window.PointerEvent) document.addEventListener('touchstart', rememberEmojiComposerFocus, true);
document.addEventListener('focusin', e => {
  if(e.target && e.target.id === 'composer-ta') emojiComposerWasFocused = true;
});

function insertEmoji(token){
  const ta = document.getElementById('composer-ta');
  if(!ta || !token) return;
  const mobile = window.matchMedia('(max-width:760px)').matches;
  const hadFocus = emojiComposerWasFocused;
  const s = hadFocus ? (ta.selectionStart ?? ta.value.length) : ta.value.length;
  const e = hadFocus ? (ta.selectionEnd ?? ta.value.length) : s;
  ta.value = ta.value.slice(0, s) + token + ta.value.slice(e);
  const pos = s + token.length;
  ta.selectionStart = ta.selectionEnd = pos;
  ta.dispatchEvent(new Event('input', { bubbles:true }));
  if(hadFocus || !mobile) ta.focus();
  play('ui');
}

/* Превращает готовый HTML сообщения в картинки-смайлы.
   Одиночный кастомный смайл (без текста) — крупным акцентом. */
function emojifyHTML(html, raw){
  const one = String(raw || '').trim().match(/^:xhs:([a-z0-9_-]+):$/i);
  const large = one && xhsById(one[1]);
  html = html.replace(/:xhs:([a-z0-9_-]+):/gi, (all, id) => {
    const e = xhsById(id);
    if(!e) return all;
    return `<img class="emoji emoji-xhs${large ? ' emoji-lg' : ''}" src="${esc(e.src)}" alt="${esc(e.label)}" title="${esc(e.label)}" loading="lazy">`;
  });
  for(const e of BASE_EMOJIS){
    const re = new RegExp(escRe(e.ch) + '\\uFE0F?', 'g');
    html = html.replace(re, `<img class="emoji emoji-base" src="${esc(BASE_SRC(e))}" alt="${e.ch}" loading="lazy">`);
  }
  return html;
}

document.addEventListener('click', e => {
  const pick = e.target.closest('[data-emoji-pick]');
  if(pick){ e.preventDefault(); insertEmoji(pick.dataset.emojiPick); return; }
  const tog = e.target.closest('[data-emoji-toggle]');
  if(tog){ e.preventDefault(); toggleEmojiPanel(); return; }
  const panel = document.getElementById('emoji-panel');
  if(panel && !panel.hasAttribute('hidden') && !panel.contains(e.target)) toggleEmojiPanel(false);
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape') toggleEmojiPanel(false);
});

/* ---------- стикеры: локальная библиотека (IndexedDB) ---------- */
const STK_DB = 'tea4two-stickers', STK_STORE = 'stickers', STK_LS = 'tea4two.stickers';
let stickerCache = [];

function stkOpen(){
  return new Promise((res, rej)=>{
    if(!('indexedDB' in window)) return rej(new Error('no-idb'));
    let rq;
    try{ rq = indexedDB.open(STK_DB, 1); }catch(e){ return rej(e); }
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if(!db.objectStoreNames.contains(STK_STORE)) db.createObjectStore(STK_STORE, { keyPath:'id' });
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function stickerLoadAll(){
  try{
    const db = await stkOpen();
    const list = await new Promise((res, rej)=>{
      const tx = db.transaction(STK_STORE, 'readonly');
      const q = tx.objectStore(STK_STORE).getAll();
      q.onsuccess = () => res(q.result || []);
      q.onerror = () => rej(q.error);
    });
    return list.sort((a,b)=>b.ts-a.ts);
  }catch(e){
    try{ return (LS.get(STK_LS, []) || []).sort((a,b)=>b.ts-a.ts); }catch(_){ return []; }
  }
}
async function stickerSave(rec){
  try{
    const db = await stkOpen();
    await new Promise((res, rej)=>{
      const tx = db.transaction(STK_STORE, 'readwrite');
      tx.objectStore(STK_STORE).put(rec);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  }catch(e){
    try{ LS.set(STK_LS, stickerCache); }catch(_){}
  }
}
async function stickerRemove(id){
  stickerCache = stickerCache.filter(s => s.id !== id);
  try{
    const db = await stkOpen();
    await new Promise((res, rej)=>{
      const tx = db.transaction(STK_STORE, 'readwrite');
      tx.objectStore(STK_STORE).delete(id);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  }catch(e){
    try{ LS.set(STK_LS, stickerCache); }catch(_){}
  }
}
function stickerHasAlpha(ctx, w, h){
  const d = ctx.getImageData(0, 0, w, h).data;
  for(let i = 3; i < d.length; i += 4){ if(d[i] < 250) return true; }
  return false;
}
/* Android photo pickers sometimes flatten a cut-out PNG onto black.
   Remove only the black region connected to the border, so black details
   inside the sticker stay intact. */
function stickerRemoveBlackBackground(ctx, w, h){
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const dark = i => Math.max(d[i], d[i+1], d[i+2]) <= 64;
  let border = 0, black = 0;
  const scan = (x, y) => {
    border++;
    if(dark((y*w + x)*4)) black++;
  };
  for(let x = 0; x < w; x++){ scan(x, 0); if(h > 1) scan(x, h-1); }
  for(let y = 1; y < h-1; y++){ scan(0, y); if(w > 1) scan(w-1, y); }
  if(!border || black / border < 0.65) return false;

  const seen = new Uint8Array(w*h);
  const bg = new Uint8Array(w*h);
  const stack = [];
  const visit = (x, y) => {
    const p = y*w + x;
    if(seen[p]) return;
    seen[p] = 1;
    if(dark(p*4)) stack.push(p);
  };
  for(let x = 0; x < w; x++){ visit(x, 0); visit(x, h-1); }
  for(let y = 0; y < h; y++){ visit(0, y); visit(w-1, y); }
  while(stack.length){
    const p = stack.pop();
    bg[p] = 1;
    d[p*4 + 3] = 0;
    const x = p % w, y = (p - x) / w;
    if(x > 0) visit(x-1, y);
    if(x < w-1) visit(x+1, y);
    if(y > 0) visit(x, y-1);
    if(y < h-1) visit(x, y+1);
  }
  for(let y = 0; y < h; y++){
    for(let x = 0; x < w; x++){
      const p = y*w + x;
      if(bg[p]) continue;
      const near = (x > 0 && bg[p-1]) || (x < w-1 && bg[p+1]) || (y > 0 && bg[p-w]) || (y < h-1 && bg[p+w]);
      if(!near) continue;
      const i = p*4;
      const lum = Math.max(d[i], d[i+1], d[i+2]);
      if(lum <= 140) d[i+3] = Math.min(d[i+3], Math.round(lum/140*255));
    }
  }
  ctx.putImageData(img, 0, 0);
  return true;
}
function compressStickerSrc(src){
  return new Promise((res, rej)=>{
    const img = new Image();
    img.onload = () => {
      const max = 256;
      const sc = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * sc));
      cv.height = Math.max(1, Math.round(img.height * sc));
      const ctx = cv.getContext('2d', { alpha:true });
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      let alpha = stickerHasAlpha(ctx, cv.width, cv.height);
      if(!alpha) alpha = stickerRemoveBlackBackground(ctx, cv.width, cv.height);
      let out;
      if(alpha){
        /* PNG keeps the alpha channel intact on every picker/browser path. */
        out = cv.toDataURL('image/png');
      } else {
        out = cv.toDataURL('image/webp', 0.92);
        if(!out.startsWith('data:image/webp')) out = cv.toDataURL('image/png');
      }
      res(out);
    };
    img.onerror = () => rej(new Error('bad-image'));
    img.src = src;
  });
}
function stickerToDataURL(file){
  const u = URL.createObjectURL(file);
  return compressStickerSrc(u).finally(()=>URL.revokeObjectURL(u));
}
function stickerGridHTML(){
  const items = stickerCache.map(s => {
    const title = `Отправить стикер${s.trigger ? ` · подсказка «${s.trigger}»` : ''}`;
    return `<div class="ep-sticker"><button type="button" class="ep-sticker-btn" data-sticker-send="${esc(s.id)}" title="${esc(title)}" aria-label="${esc(title)}"><img src="${esc(s.dataUrl)}" alt="${esc(s.name||'стикер')}" loading="lazy"></button><button type="button" class="ep-sticker-del" data-sticker-del="${esc(s.id)}" title="Удалить стикер" aria-label="Удалить стикер">×</button></div>`;
  }).join('');
  return items + `<button type="button" class="ep-sticker-add" data-sticker-add title="Загрузить стикеры" aria-label="Загрузить стикеры">+</button>`;
}
function renderStickerGrid(){
  const grid = document.getElementById('ep-sticker-grid');
  if(grid) grid.innerHTML = stickerGridHTML();
  if(state && ui.view==='gallery' && typeof renderGrid === 'function') renderGrid();
  if(typeof renderStickerSuggest === 'function') renderStickerSuggest();
}
function stickerPickFiles(){
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/png,image/webp,image/jpeg';
  inp.multiple = true;
  inp.style.display = 'none';
  inp.addEventListener('click', ev => ev.stopPropagation());
  inp.addEventListener('change', async () => {
    const files = Array.from(inp.files || []);
    inp.remove();
    let ok = 0, fail = 0;
    for(const f of files){
      if(!/^image\/(png|webp|jpeg)$/.test(f.type) || f.size > 12*1024*1024){ fail++; continue; }
      try{
        const dataUrl = await stickerToDataURL(f);
        const rec = { id: uuid(), pack:'personal', name: (f.name || 'стикер').replace(/\.[^.]+$/, ''), dataUrl, trigger:'', ts: Date.now() };
        stickerCache.unshift(rec);
        await stickerSave(rec);
        ok++;
      }catch(e){ fail++; }
    }
    renderStickerGrid();
    if(ok){ toast(ok === 1 ? 'Стикер добавлен' : `Добавлено стикеров: ${ok}`, { icon:'check' }); play('success'); }
    if(fail){ toast(fail === 1 ? 'Файл не подошёл — нужен PNG, WebP или JPG' : `Не подошло файлов: ${fail}`, { icon:'warning' }); play('error'); }
  });
  document.body.appendChild(inp);
  inp.click();
}
async function sendSticker(st){
  if(!st || !st.dataUrl) return;
  if(ui.view !== 'thread' || !ui.topicId){ toast('Откройте тему, чтобы отправить стикер', { icon:'chat' }); return; }
  if(window.StorageGuard && !(await StorageGuard.ensure(0))) return;
  let image = st.dataUrl;
  if(window.Media){
    try{ image = await Media.storeDataUrl(st.dataUrl, {name:st.name||'sticker', type:'image/png'}); }
    catch(e){ if(window.StorageGuard) StorageGuard.fail('media'); return; }
  }
  const m = { id:uuid(), topicId:ui.topicId, author:identity||'a', body:'', image, sticker:true, ts:Date.now(), editedAt:null, reactions:{}, replyTo:ui.replyTo||null };
  state.messages.push(m);
  if(!persist()){ state.messages = state.messages.filter(x => x.id !== m.id); return; }
  dbInsertMsgs([m]);
  if(typeof checkCanon === 'function') checkCanon(m);
  ui.replyTo = null;
  if(typeof renderReplyBar === 'function') renderReplyBar();
  renderList(true);
  play('send');
  toast('Стикер отправлен', { icon:'spark' });
  if(typeof workBotOnMessage === 'function') workBotOnMessage(m);
}
function askDeleteSticker(id){
  if(!stickerCache.some(s => s.id === id)) return;
  const doDel = () => {
    stickerRemove(id).then(() => {
      renderStickerGrid();
      toast('Стикер удалён', { icon:'trash' });
      play('trash');
    });
  };
  if(typeof confirmModal === 'function'){
    confirmModal({ title:'Удалить стикер?', text:'Он исчезнет из вашей библиотеки. Уже отправленные стикеры в переписке останутся.', okLabel:'Удалить', danger:true, onOk:doDel });
  } else if(window.confirm('Удалить стикер?')) doDel();
}

document.addEventListener('click', e => {
  const send = e.target.closest('[data-sticker-send]');
  if(send){ e.preventDefault(); const st = stickerCache.find(s => s.id === send.dataset.stickerSend); if(st) sendSticker(st); return; }
  const del = e.target.closest('[data-sticker-del]');
  if(del){ e.preventDefault(); e.stopPropagation(); askDeleteSticker(del.dataset.stickerDel); return; }
  const add = e.target.closest('[data-sticker-add]');
  if(add){ e.preventDefault(); stickerPickFiles(); return; }
  const trig = e.target.closest('[data-trigger-send]');
  if(trig){
    e.preventDefault();
    const st = stickerCache.find(s => s.id === trig.dataset.triggerSend);
    if(st){
      const ta = document.getElementById('composer-ta');
      if(ta && st.trigger && ta.value.trim().toLowerCase() === st.trigger.toLowerCase()){
        ta.value = '';
        ta.dispatchEvent(new Event('input', { bubbles:true }));
      }
      sendSticker(st);
    }
  }
});

function stickerHasTrigger(text, trig){
  const t = String(text||'').toLowerCase(), k = String(trig||'').toLowerCase();
  if(!k) return false;
  const word = ch => /[\p{L}\p{N}_]/u.test(ch || '');
  let i = t.indexOf(k);
  while(i >= 0){
    const before = i > 0 ? t[i-1] : '';
    const after = t[i+k.length] || '';
    if(!word(before) && !word(after)) return true;
    i = t.indexOf(k, i+1);
  }
  return false;
}
function renderStickerSuggest(){
  const box = document.getElementById('sticker-suggest');
  const ta = document.getElementById('composer-ta');
  if(!box || !ta){ if(box) box.hidden = true; return; }
  if(ui.topicId === WORK_ID || !ta.value.trim()){ box.hidden = true; box.innerHTML = ''; return; }
  const list = stickerCache.filter(s => s.trigger).sort((a,b)=>b.trigger.length-a.trigger.length);
  const hits = [];
  for(const s of list){
    if(stickerHasTrigger(ta.value, s.trigger) && !hits.some(x=>x.id===s.id)){
      hits.push(s); if(hits.length >= 3) break;
    }
  }
  if(!hits.length){ box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<span class="ss-label">Стикер по слову</span>` + hits.map(s =>
    `<button type="button" class="ss-item" data-trigger-send="${esc(s.id)}" title="Отправить стикер по «${esc(s.trigger)}»"><img src="${esc(s.dataUrl)}" alt=""><span>«${esc(s.trigger)}»</span></button>`).join('');
}

stickerLoadAll().then(list => {
  const local = stickerCache.filter(s => !list.some(x => x.id === s.id));
  stickerCache = local.concat(list).sort((a,b)=>b.ts-a.ts);
  const t = ensureWorkTopic();
  if(t && t.botPending && !stickerCache.some(s => s.id === t.botPending)){ t.botPending = null; persist(); }
  renderStickerGrid();
});
