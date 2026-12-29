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
    `<button type="button" class="ep-btn" data-emoji-pick="${e.ch}" title="${esc(e.label)}" aria-label="${esc(e.label)}"><img src="${esc(BASE_SRC(e))}" alt="${e.ch}" loading="lazy"></button>`
  ).join('');
  const xhs = xhsList().map(e =>
    `<button type="button" class="ep-btn ep-xhs" data-emoji-pick=":xhs:${esc(e.id)}:" title="${esc(e.label)}" aria-label="${esc(e.label)}"><img src="${esc(e.src)}" alt="${esc(e.label)}" loading="lazy"></button>`
  ).join('');
  const packs = Object.entries(STK_PACKS).map(([k,v]) =>
    `<button type="button" class="ep-tab${k===stickerPack?' on':''}" data-sticker-pack="${k}">${esc(v)}</button>`).join('');
  const stickers = `<div class="ep-section ep-stickers">
    <div class="ep-title">Стикеры <span class="ep-hint">PNG / WebP / JPG · на этом устройстве</span></div>
    <div class="ep-tabs">${packs}</div>
    <div class="ep-grid ep-sticker-grid" id="ep-sticker-grid"></div>
  </div>`;
  return `<div class="ep-section"><div class="ep-title">Базовые</div><div class="ep-grid">${base}</div></div>` +
    (xhs ? `<div class="ep-section"><div class="ep-title">Сяохуншу <span class="ep-hint">свои — в assets/emojis-xhs/</span></div><div class="ep-grid">${xhs}</div></div>` : '') +
    stickers;
}

function toggleEmojiPanel(force){
  const panel = document.getElementById('emoji-panel');
  if(!panel) return;
  const btn = document.querySelector('[data-emoji-toggle]');
  const open = force === undefined ? panel.hasAttribute('hidden') : force;
  if(open){
    panel.innerHTML = emojiPanelHTML();
    renderStickerGrid();
    panel.removeAttribute('hidden');
    if(btn) btn.classList.add('on');
  } else {
    panel.setAttribute('hidden','');
    if(btn) btn.classList.remove('on');
  }
}

function insertEmoji(token){
  const ta = document.getElementById('composer-ta');
  if(!ta || !token) return;
  ta.focus();
  const s = ta.selectionStart ?? ta.value.length;
  const e = ta.selectionEnd ?? ta.value.length;
  ta.value = ta.value.slice(0, s) + token + ta.value.slice(e);
  const pos = s + token.length;
  ta.selectionStart = ta.selectionEnd = pos;
  ta.dispatchEvent(new Event('input', { bubbles:true }));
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
const STK_PACKS = { personal:'Личные', work:'Рабочие' };
let stickerCache = [];
let stickerPack = (()=>{ try{ const p = LS.get(STK_LS + '.pack', 'personal'); return STK_PACKS[p] ? p : 'personal'; }catch(e){ return 'personal'; } })();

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
function stickerToDataURL(file){
  return new Promise((res, rej)=>{
    const img = new Image();
    const u = URL.createObjectURL(file);
    img.onload = () => {
      const max = 256;
      const sc = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.width * sc));
      cv.height = Math.max(1, Math.round(img.height * sc));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      let out = cv.toDataURL('image/webp', 0.92);
      if(!out.startsWith('data:image/webp')) out = cv.toDataURL('image/png');
      URL.revokeObjectURL(u);
      res(out);
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('bad-image')); };
    img.src = u;
  });
}
function stickerGridHTML(){
  const list = stickerCache.filter(s => s.pack === stickerPack);
  const items = list.map(s =>
    `<div class="ep-sticker"><button type="button" class="ep-sticker-btn" data-sticker-send="${esc(s.id)}" title="Отправить стикер" aria-label="Отправить стикер ${esc(s.name||'')}"><img src="${esc(s.dataUrl)}" alt="${esc(s.name||'стикер')}" loading="lazy"></button><button type="button" class="ep-sticker-del" data-sticker-del="${esc(s.id)}" title="Удалить стикер" aria-label="Удалить стикер">×</button></div>`
  ).join('');
  return items + `<button type="button" class="ep-sticker-add" data-sticker-add title="Загрузить стикеры" aria-label="Загрузить стикеры">+</button>`;
}
function renderStickerGrid(){
  const grid = document.getElementById('ep-sticker-grid');
  if(grid) grid.innerHTML = stickerGridHTML();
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
        const rec = { id: uuid(), pack: stickerPack, name: (f.name || 'стикер').replace(/\.[^.]+$/, ''), dataUrl, ts: Date.now() };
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
function sendSticker(st){
  if(!st || !st.dataUrl) return;
  if(ui.view !== 'thread' || !ui.topicId){ toast('Откройте тему, чтобы отправить стикер', { icon:'chat' }); return; }
  const m = { id:uuid(), topicId:ui.topicId, author:identity||'a', body:'', image:st.dataUrl, sticker:true, ts:Date.now(), editedAt:null, reactions:{}, replyTo:ui.replyTo||null };
  state.messages.push(m);
  persist();
  dbInsertMsgs([m]);
  if(typeof checkCanon === 'function') checkCanon(m);
  ui.replyTo = null;
  if(typeof renderReplyBar === 'function') renderReplyBar();
  renderList(true);
  play('send');
  toast('Стикер отправлен', { icon:'spark' });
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
  const tab = e.target.closest('[data-sticker-pack]');
  if(tab){ e.preventDefault(); stickerPack = tab.dataset.stickerPack; try{ LS.set(STK_LS + '.pack', stickerPack); }catch(_){} document.querySelectorAll('[data-sticker-pack]').forEach(b => b.classList.toggle('on', b === tab)); renderStickerGrid(); play('ui'); }
});

stickerLoadAll().then(list => { stickerCache = list; renderStickerGrid(); });
