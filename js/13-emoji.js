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
  return `<div class="ep-section"><div class="ep-title">Базовые</div><div class="ep-grid">${base}</div></div>` +
    (xhs ? `<div class="ep-section"><div class="ep-title">Сяохуншу <span class="ep-hint">свои — в assets/emojis-xhs/</span></div><div class="ep-grid">${xhs}</div></div>` : '');
}

function toggleEmojiPanel(force){
  const panel = document.getElementById('emoji-panel');
  if(!panel) return;
  const btn = document.querySelector('[data-emoji-toggle]');
  const open = force === undefined ? panel.hasAttribute('hidden') : force;
  if(open){
    panel.innerHTML = emojiPanelHTML();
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
