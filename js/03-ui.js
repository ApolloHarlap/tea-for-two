'use strict';
/* ---------- звук (WebAudio, без файлов) ---------- */
const SFX = { ctx:null, master:null };
function audioUnlock(){
  if(SFX.ctx || !state.settings.sound) return;
  try{
    SFX.ctx = new (window.AudioContext||window.webkitAudioContext)();
    SFX.master = SFX.ctx.createGain(); SFX.master.gain.value = .9;
    SFX.master.connect(SFX.ctx.destination);
  }catch(e){}
}
function tone(f, t, d, type='sine', v=.055){
  const o = SFX.ctx.createOscillator(), g = SFX.ctx.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t+.008);
  g.gain.exponentialRampToValueAtTime(.0001, t+d);
  o.connect(g); g.connect(SFX.master);
  o.start(t); o.stop(t+d+.03);
}
function play(name){
  if(!state.settings.sound || !SFX.ctx) return;
  if(SFX.ctx.state==='suspended') SFX.ctx.resume();
  const t = SFX.ctx.currentTime + .01;
  switch(name){
    case 'send':    tone(523,t,.1); tone(784,t+.08,.14); break;
    case 'receive': tone(659,t,.09); tone(523,t+.07,.13); break;
    case 'pop':     tone(880,t,.07,'triangle',.05); break;
    case 'trash':   tone(392,t,.09,'triangle'); tone(196,t+.07,.14,'triangle'); break;
    case 'ui':      tone(1046,t,.045,'sine',.035); break;
    case 'success': tone(523,t,.08); tone(659,t+.07,.08); tone(784,t+.14,.16); break;
    case 'error':   tone(220,t,.14,'sawtooth',.03); break;
  }
}

/* ---------- тосты + отмена ---------- */
function toast(text, opts={}){
  const box = $('#toasts');
  while(box.children.length >= 3){
    const victim = [...box.children].find(x=>!x.classList.contains('sticky'));
    if(!victim) break;
    victim.remove();
  }
  const dur = opts.dur === 0 ? 0 : (opts.dur || 4200);
  const el = document.createElement('div');
  el.className = 'toast' + (opts.sticky ? ' sticky' : '') + (opts.cls ? ' ' + opts.cls : '');
  el.innerHTML = icon(opts.icon||'spark',18) + `<span>${esc(text)}</span>` +
    (opts.action ? `<button class="t-act">${esc(opts.action.label)}</button>` : '') +
    (dur ? `<i class="t-bar" style="animation-duration:${dur}ms"></i>` : '');
  const kill = ()=>{ el.classList.add('out'); setTimeout(()=>el.remove(),240); };
  const timer = dur ? setTimeout(kill, dur) : null;
  if(opts.action) el.querySelector('.t-act').addEventListener('click', ()=>{ if(timer) clearTimeout(timer); kill(); opts.action.fn(); });
  box.appendChild(el);
  return kill;
}
function undoToast(text, restore){
  play('trash');
  toast(text, {icon:'trash', dur:8000, action:{label:'Вернуть', fn:()=>{ restore(); play('ui'); }}});
}

/* ---------- текст: ссылки + подсветка поиска ---------- */
function mdLite(html){
  return html
    .replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>')
    .replace(/~~([^~\n]+)~~/g,'<s>$1</s>')
    .replace(/__([^_\n]+)__/g,'<u>$1</u>')
    .replace(/\*([^*\n]+)\*/g,'<i>$1</i>');
}
function highlightRaw(raw, q){
  if(!q) return mdLite(esc(raw));
  const re = new RegExp('('+escRe(q)+')','gi');
  return mdLite(raw.split(re).map((p,i)=> i%2 ? '<mark>'+esc(p)+'</mark>' : esc(p)).join(''));
}
function renderRich(text, q){
  const parts = String(text).split(/(https?:\/\/[^\s]+)/g);
  const html = parts.map(p => /^https?:\/\//.test(p)
    ? `<a href="${esc(p)}" target="_blank" rel="noopener">${esc(p)}</a>`
    : highlightRaw(p, q)
  ).join('').replace(/\n/g,'<br>');
  return (typeof emojifyHTML === 'function') ? emojifyHTML(html, text) : html;
}
const COLLAPSE_AT = 1200;

/* ---------- оформление выделения ---------- */
const FMT_MARKS = {bold:'**', italic:'*', under:'__', strike:'~~'};
function wrapSel(ta, mark){
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value, L = mark.length;
  const sel = v.slice(s,e);
  if(s>=L && v.slice(s-L,s)===mark && v.slice(e,e+L)===mark){
    ta.value = v.slice(0,s-L) + sel + v.slice(e+L);
    ta.selectionStart = s-L; ta.selectionEnd = e-L; return;
  }
  if(sel.length>=2*L && sel.startsWith(mark) && sel.endsWith(mark)){
    const inner = sel.slice(L, sel.length-L);
    ta.value = v.slice(0,s) + inner + v.slice(e);
    ta.selectionStart = s; ta.selectionEnd = s+inner.length; return;
  }
  ta.value = v.slice(0,s) + mark + sel + mark + v.slice(e);
  ta.selectionStart = s+L; ta.selectionEnd = s+L+sel.length;
}
function applyFmt(kind, targetId){
  const ta = document.getElementById(targetId);
  const mark = FMT_MARKS[kind];
  if(!ta || !mark) return;
  ta.focus();
  wrapSel(ta, mark);
  ta.dispatchEvent(new Event('input',{bubbles:true}));
  play('ui');
}
function fmtBarHTML(targetId){
  return `<div class="fmt-bar">
    <button class="fmt-btn" data-fmt="bold" data-target="${esc(targetId)}" title="Жирный — Ctrl+B"><b>B</b></button>
    <button class="fmt-btn" data-fmt="italic" data-target="${esc(targetId)}" title="Курсив — Ctrl+I"><i>I</i></button>
    <button class="fmt-btn u" data-fmt="under" data-target="${esc(targetId)}" title="Подчёркнутый — Ctrl+U">U</button>
    <button class="fmt-btn s" data-fmt="strike" data-target="${esc(targetId)}" title="Зачёркнутый — Ctrl+Shift+X">S</button>
  </div>`;
}
document.addEventListener('click', e=>{
  const b = e.target.closest('[data-fmt]');
  if(!b) return;
  e.preventDefault(); e.stopPropagation();
  applyFmt(b.dataset.fmt, b.dataset.target);
});
document.addEventListener('mousedown', e=>{
  if(e.target.closest('[data-fmt]')) e.preventDefault();
});

/* ---------- шапка / футер ---------- */
function renderHeader(){
  const me = P(identity||'a');
  const th = themeById(state.settings.theme);
  $('#app-header').innerHTML = `
    <button class="logo-btn" data-action="home" title="К альбомам">${LOGO}<span class="logo-name">Чай <em>на двоих</em></span></button>
    <div class="head-spacer"></div>
    <button class="badge ${cloud.subscribed?'online':''}" data-action="settings" id="mode-badge" title="${cloud.client?'Общий архив в Supabase':'Данные только в этом браузере — подключите облако в настройках'}">
      <i class="dot"></i>${icon('cloud',15)}<span>${cloud.client?(cloud.needsLogin?'Облако · вход':(cloud.subscribed?'Облако':'Облако · связь…')):'Локально'}</span>
    </button>
    <button class="icon-btn ${state.settings.sound?'on':''}" data-action="sound" title="${state.settings.sound?'Звук включён — выключить':'Звук выключен — включить'}" aria-pressed="${state.settings.sound}">${icon(state.settings.sound?'vol':'volx',19)}</button>
    <button class="icon-btn" data-action="theme" title="Тема «${esc(th.hint)}» · сменить">${icon(th.icon,19)}</button>
    <button class="icon-btn" data-action="prompter" title="Суфлёр — ИИ-чат по фф">${icon('spark',19)}</button>
    <button class="icon-btn" data-action="settings" title="Настройки, профили, синхронизация">${icon('sliders',19)}</button>
    <button class="id-chip" style="${cvars(me.color)}" data-action="identity" title="Сменить, от чьего лица пишете">
      <span class="ava">${esc(me.emoji)}</span><span class="nm">${esc(me.name)}</span>
    </button>`;
  document.querySelector('meta[name="theme-color"]').content = th.meta;
}
function renderFooter(){
  const n=state.settings.nightly;
  const nb=n&&n.lastRun?` · ${icon('moon',14)} копия: ${relTime(n.lastRun)}`:'';
  $('#footer').innerHTML=(cloud.client
    ? `${icon('cloud',15)} Общий архив · изменения прилетают подруге мгновенно · <button data-action="settings">настройки синхронизации</button>`
    : `${icon('chat',15)} Архив живёт в этом браузере. Чтобы он стал общим для двоих — <button data-action="settings">подключите облако (2 строки)</button>`)+nb;
}

/* ---------- ГАЛЕРЕЯ ---------- */
function isIdeaTopic(t){
  if((t.status||'active')==='archived') return false;
  if(t.stage) return t.stage==='idea';
  return topicMsgs(t.id).length===0;
}
function gallerySorted(){
  let arr = [...state.topics].filter(t=>!t.bot);
  if(ui.statusFilter==='idea') arr = arr.filter(isIdeaTopic);
  else if(ui.statusFilter==='active') arr = arr.filter(t=>(t.status||'active')==='active' && !isIdeaTopic(t));
  else if(ui.statusFilter!=='all') arr = arr.filter(t=>(t.status||'active')===ui.statusFilter);
  if(ui.q){ const q = ui.q.toLowerCase();
    arr = arr.filter(t => (t.title+' '+t.desc).toLowerCase().includes(q)); }
  switch(ui.sort){
    case 'activity': arr.sort((a,b)=>lastTs(b.id)-lastTs(a.id)); break;
    case 'title':    arr.sort((a,b)=>a.title.localeCompare(b.title,'ru')); break;
    case 'count':    arr.sort((a,b)=>topicMsgs(b.id).length-topicMsgs(a.id).length); break;
    default:         arr.sort((a,b)=>(a.sort??0)-(b.sort??0));
  }
  return arr;
}
function renderGallery(){
  flushDraft();
  if(window.__teaResetThreadBar) window.__teaResetThreadBar();
  ui.view = 'gallery'; ui.topicId = null;
  const realTopics = state.topics.filter(t=>!t.bot);
  const realMsgs = state.messages.filter(m=>!isLocalTopic(m.topicId));
  const totalChars = realMsgs.reduce((s,m)=>s+(m.body||'').length,0);
  $('#main').innerHTML = `
    <section class="hero">
      <h1>${STEAM} Чай на двоих ${isNYSeason()?'<span style="font-size:.55em;background:var(--grad-primary);-webkit-background-clip:text;-webkit-text-fill-color:transparent;white-space:nowrap">· С Новым Годом! 🎄</span>':''}</h1>
      <p>${isNYSeason()?'Тёплые истории этого года ✨':'Наш архив переписок под фотографиями 🫖'}</p>
      <div class="stats">
        <div class="stat-chip"><b id="stat-topics">0</b><span>тем</span></div>
        <div class="stat-chip"><b id="stat-msgs">0</b><span>сообщений</span></div>
        <div class="stat-chip"><b id="stat-chars">0</b><span>знаков</span></div>
      </div>
    </section>
    <div class="toolbar">
      <div class="search-wrap">${icon('search',17)}<input class="input" id="topic-search" data-input="topic-search" placeholder="Найти тему…" value="${esc(ui.q)}"></div>
      <select class="select" id="sort-select" title="Сортировка альбомов">
        <option value="manual" ${ui.sort==='manual'?'selected':''}>Свой порядок (перетаскивайте)</option>
        <option value="activity" ${ui.sort==='activity'?'selected':''} title="Темы, где последнее сообщение новее, — выше">Сначала свежие</option>
        <option value="title" ${ui.sort==='title'?'selected':''}>По названию</option>
        <option value="count" ${ui.sort==='count'?'selected':''}>Больше сообщений</option>
      </select>
      <button class="btn btn-primary" data-action="new-topic">${icon('plus',17)} Новая тема</button>
    </div>
    <div class="feed-chips" id="status-chips" style="margin-bottom:14px"></div>
    <div class="grid" id="topic-grid"></div>`;
  renderGrid(); renderStatusChips();
  mountJumpNav();
  countUp($('#stat-topics'), realTopics.length);
  countUp($('#stat-msgs'), realMsgs.length);
  countUp($('#stat-chars'), totalChars);
}
function countUp(el, to){
  if(!el) return;
  to = Math.max(0, Math.round(Number(to) || 0));
  if(el._cuRaf){ cancelAnimationFrame(el._cuRaf); el._cuRaf = 0; }
  if(el._cuTo === to && el._cuVal === to) return;
  const from = Math.max(0, Number(el._cuVal) || 0);
  el._cuTo = to;
  if(from === to){ el.textContent = fmt(to); el._cuVal = to; return; }
  const t0 = performance.now(), dur = 700;
  const step = t => {
    /* rAF отдаёт метку начала кадра — она бывает раньше t0, и без нижней
       границы прогресс уходил в минус, а счётчик на кадр показывал «-14». */
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    const e = 1 - Math.pow(1 - p, 3);
    const v = Math.round(from + (to - from) * e);
    el.textContent = fmt(Math.max(0, v)); el._cuVal = Math.max(0, v);
    if(p < 1) el._cuRaf = requestAnimationFrame(step);
    else { el._cuRaf = 0; el._cuVal = to; el.textContent = fmt(to); }
  };
  el._cuRaf = requestAnimationFrame(step);
}
function scrollDecoHTML(){
  return `<div class="scroll-shell" aria-hidden="true">
    <span class="scroll-rail scroll-rail-top"><span class="scroll-pendant scroll-pendant-left"></span><span class="scroll-pendant"></span></span>
    <span class="scroll-rail scroll-rail-bottom"></span>
    <span class="scroll-cap scroll-cap-tl"></span>
    <span class="scroll-cap scroll-cap-tr"></span>
    <span class="scroll-cap scroll-cap-bl"></span>
    <span class="scroll-cap scroll-cap-br"></span>
    <span class="scroll-fog scroll-fog-top"></span>
    <span class="scroll-fog scroll-fog-bottom"></span>
    <span class="scroll-frame"></span>
    <span class="scroll-corner scroll-corner-tl"></span>
    <span class="scroll-corner scroll-corner-tr"></span>
    <span class="scroll-corner scroll-corner-bl"></span>
    <span class="scroll-corner scroll-corner-br"></span>
    <span class="scroll-edge scroll-edge-l"></span>
    <span class="scroll-edge scroll-edge-r"></span>
  </div>`;
}
function renderGrid(){
  const grid = $('#topic-grid'); if(!grid) return;
  const arr = gallerySorted();
  const draggable = ui.sort==='manual' && !ui.q;
  ensureWorkTopic();
  const workCard = (ui.statusFilter==='all' && !ui.q) ? `<article class="card work-card" style="--i:-1" data-action="open-work" tabindex="0" role="button" aria-label="Открыть рабочее">
    ${scrollDecoHTML()}
    <div class="cover work-cover">${coverHTML('art:tea')}</div>
    <div class="card-body">
      <span class="status-badge work">${icon('spark',12)} программа</span>
      <h3>Рабочее</h3>
      <div class="desc">Чат с программой: пришлите картинку — сохраню стикер и привяжу подсказку для вызова.</div>
      <div class="card-meta">
        <span class="avas"><span class="ava" style="${cvars(P('bot').color)}">${esc(P('bot').emoji)}</span></span>
        <span class="cnt">${typeof stickerCache!=='undefined'?fmt(stickerCache.length):0} стикеров</span>·<span>локально</span>
      </div>
    </div>
  </article>` : '';
  let html = workCard + arr.map((t,i)=>{
    const mm = topicMsgs(t.id), last = mm.length?mm[mm.length-1].ts:0;
    const chars = mm.reduce((s,m)=>s+(m.body||'').length,0);
    const idea = (t.status||'active')!=='archived' && ((t.stage||'')==='idea' || (!t.stage && !mm.length));
    const badge = t.status==='archived' ? ['book','архив'] : idea ? ['spark','идея'] : ['edit','в работе'];
    return `<article class="card" style="--i:${i}" data-action="open-topic" data-id="${esc(t.id)}" tabindex="0" role="button" aria-label="Открыть тему: ${esc(t.title)}" ${draggable?'draggable="true"':''}>
      ${scrollDecoHTML()}
      <div class="cover">${t.cover?coverHTML(t.cover):'<div class="art card-cover-art" aria-hidden="true"></div>'}
        ${draggable?`<span class="grip" title="Перетащите, чтобы поменять порядок">${icon('grip',16)}</span>`:''}
        <button class="cover-menu" data-action="card-menu" data-id="${esc(t.id)}" title="Действия с темой">${icon('dots',18)}</button>
      </div>
      <div class="card-body">
        <span class="status-badge ${t.status==='archived'?'arch':''}">${icon(badge[0],12)} ${badge[1]}</span>
        <h3>${esc(t.title)}</h3>
        <div class="desc">${esc(t.desc)||'Без описания — пока что.'}</div>
        <div class="card-meta">
          <span class="avas"><span class="ava" style="${cvars(P('a').color)}">${esc(P('a').emoji)}</span><span class="ava" style="${cvars(P('b').color)}">${esc(P('b').emoji)}</span></span>
          <span class="cnt">${fmt(mm.length)} сообщ.</span>·<span>${fmt(chars)} зн.</span>${last?`·<span>${relTime(last)}</span>`:''}
        </div>
      </div>
    </article>`;
  }).join('');
  if(!arr.length && ui.q){
    html = `<div class="empty" style="grid-column:1/-1"><h3>Ничего не нашлось по «${esc(ui.q)}»</h3><p>Попробуйте другое слово — или создайте новую тему с таким названием.</p><div class="row"><button class="btn btn-soft" data-action="reset-search">Сбросить поиск</button><button class="btn btn-primary" data-action="new-topic">${icon('plus',16)} Новая тема</button></div></div>`;
  } else if(!state.topics.length){
    html = `<div class="empty" style="grid-column:1/-1">${artHTML('tea')}<h3>Пока ни одной темы</h3><p>Создайте первую фото-карточку — и под ней начнётся ваша переписка на двоих. Или верните демо-архив, чтобы посмотреть, как всё устроено.</p><div class="row"><button class="btn btn-primary" data-action="new-topic">${icon('plus',16)} Создать первую тему</button><button class="btn btn-soft" data-action="empty-reseed">${icon('spark',16)} Вернуть демо-архив</button></div></div>`;
  } else if(!arr.length && ui.statusFilter==='idea'){
    html = `<div class="empty" style="grid-column:1/-1"><h3>Идей пока нет</h3><p>Здесь появятся темы на доске идей — пока в них нет сообщений. Создайте тему без галочки «Открывать с начала».</p><div class="row"><button class="btn btn-primary" data-action="new-topic">${icon('plus',16)} Новая тема</button></div></div>`;
  } else {
    html += `<button class="card card-new" style="--i:${arr.length}" data-action="new-topic"><span class="plus">${icon('plus',26)}</span>Новая фото-тема<span style="font-size:12.5px;font-weight:700;color:var(--ink3)">картинка + название + ваша история</span></button>`;
  }
  grid.innerHTML = html;
}

/* ---------- ТРЕД ---------- */
/* Флаг режима чтения живёт в canon: он уже синхронизируется облаком без миграции схемы. */
function topicOpenAtStart(t){ return !!(t && t.canon && t.canon.openAtStart); }
function setTopicOpenAtStart(t,on){
  t.canon = t.canon && typeof t.canon==='object' ? t.canon : {};
  if(on) t.canon.openAtStart = true; else delete t.canon.openAtStart;
}
function cancelThreadEntry(){
  const e = ui.threadEntry; if(!e) return;
  e.cancelled = true;
  if(e.cleanup) e.cleanup();
  ui.threadEntry = null;
}
/* При открытии темы прокрутка должна стоять на месте сразу, несмотря на html{scroll-behavior:smooth}. */
function scrollPageInstant(top){
  const html=document.documentElement, prev=html.style.scrollBehavior;
  html.style.scrollBehavior='auto';
  void html.offsetHeight;
  window.scrollTo(0,top);
  html.style.scrollBehavior=prev;
}
function scrollElInstant(el, block){
  if(!el) return;
  const html=document.documentElement, prev=html.style.scrollBehavior;
  html.style.scrollBehavior='auto';
  void html.offsetHeight;
  el.scrollIntoView({block:block||'start',behavior:'auto'});
  html.style.scrollBehavior=prev;
}
/* Верхняя кромка, под которой не должно прятаться сообщение: высота шапки
   плюс приклеенная шапка темы (на телефоне она fixed и лежит поверх контента). */
function threadTopInset(){
  const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hh'))||0;
  const bar = document.querySelector('.thread-top');
  if(!bar) return base;
  const cs = getComputedStyle(bar);
  if(cs.position!=='fixed' && cs.position!=='sticky') return base;
  return base + Math.max(0, Math.round(bar.getBoundingClientRect().height));
}
function scrollThreadToEntry(entry){
  if(!entry || entry.cancelled || ui.view!=='thread' || ui.topicId!==entry.topicId) return;
  if(entry.mode==='top'){ scrollPageInstant(0); return; }
  if(entry.mode==='unread' && entry.msgId){
    const el = document.querySelector((ui.reader?'.rp[data-id="':'.msg[data-id="')+entry.msgId+'"]');
    if(el){
      scrollPageInstant(Math.max(0,window.scrollY+el.getBoundingClientRect().top-threadTopInset()-28));
      return;
    }
  }
  if(ui.reader){ scrollPageInstant(document.body.scrollHeight); return; }
  const list=$('#msg-list');
  syncComposerGap();
  const last=list&&list.lastElementChild;
  if(last) scrollElInstant(last,'end');
  else scrollPageInstant(document.body.scrollHeight);
}
function pinThreadEntry(entry){
  if(!entry || entry.cancelled) return;
  const pin = ()=>{ if(!entry.cancelled) scrollThreadToEntry(entry); };
  /* Картинки и шрифты приезжают уже после отрисовки и меняют высоту над
     сообщением: один «пин» промахивается. Держим якорь, пока его позиция в
     документе не совпадёт шесть кадров подряд. */
  const anchorKey = ()=>{
    if(entry.mode!=='unread' || !entry.msgId) return null;
    const el = document.querySelector((ui.reader?'.rp[data-id="':'.msg[data-id="')+entry.msgId+'"]');
    return el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
  };
  let running = false, lastKey = null, stable = 0, frames = 0;
  const startedAt = performance.now();
  const tick = ()=>{
    if(entry.cancelled){ running = false; return; }
    pin();
    const k = anchorKey();
    if(k != null){ stable = (k === lastKey) ? stable + 1 : 0; lastKey = k; }
    else stable = 0;
    frames++;
    if(stable < 6 && frames < 120) requestAnimationFrame(tick);
    else running = false;
  };
  /* Догоняем вёрстку не дольше четырёх секунд: потом любой внешний скролл
     (кнопка, переход, отладка) не должен отменяться нашим пином. */
  const kick = ()=>{
    if(running || entry.cancelled || performance.now() - startedAt > 4000) return;
    running = true; stable = 0; lastKey = null;
    requestAnimationFrame(tick);
  };
  kick();
  const host = document.querySelector(ui.reader?'#reader':'#msg-list');
  let ro = null;
  if(host && typeof ResizeObserver==='function'){
    ro = new ResizeObserver(kick); ro.observe(host);
  }
  document.querySelectorAll(ui.reader?'#reader img':'#msg-list img').forEach(im=>{
    if(!im.complete) im.addEventListener('load',kick,{once:true});
  });
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(kick);
  const cancel = ()=>cancelThreadEntry();
  window.addEventListener('wheel',cancel,{passive:true});
  window.addEventListener('touchmove',cancel,{passive:true});
  const finish = ()=>{
    if(ui.threadEntry===entry) ui.threadEntry=null;
    entry.cancelled = true;
    if(ro) ro.disconnect();
    window.removeEventListener('wheel',cancel);
    window.removeEventListener('touchmove',cancel);
  };
  const timer = setTimeout(finish,15000);
  entry.cleanup = ()=>{ clearTimeout(timer); if(ro) ro.disconnect(); window.removeEventListener('wheel',cancel); window.removeEventListener('touchmove',cancel); };
}
function openTopic(id, opts={}){
  const t = topicById(id); if(!t) return;
  flushDraft();
  ui.galleryScroll = window.scrollY;
  ui.view = 'thread'; ui.topicId = id;
  if(window.teaSyncRoute) window.teaSyncRoute({tea:'topic',id}, '#t='+id);
  else if(!(history.state&&history.state.tea==='topic'&&history.state.id===id)) history.pushState({tea:'topic',id},'','#t='+id);
  ui.mq = ''; ui.selectMode = false; ui.selected.clear(); ui.editingId = null; ui.attach = null; ui.attachs = []; ui.pasteText = null; ui.replyTo = null;
  ui.reader = t.status==='archived';
  ui.author = t.bot ? 'all' : (prefs.authorByTopic[id] || 'all');
  if(opts._entry && opts._entry.mode==='unread') ui.author='all';
  if(typeof cancelThreadEndPin==='function') cancelThreadEndPin();
  if(opts._entry){
    cancelThreadEntry();
    ui.threadEntry = Object.assign({topicId:id,cancelled:false}, opts._entry);
  } else if(ui.threadEntry && ui.threadEntry.topicId!==id){
    cancelThreadEntry();
  }
  if(!opts.thread && isIdeaTopic(t) && t.status!=='archived' && typeof openIdeaBoard==='function'){
    cancelThreadEntry();
    ui.view='board';
    openIdeaBoard();
  } else {
    renderThread(!opts._entry);
  }
}
function goGallery(){
  flushDraft();
  if(typeof cancelThreadEntry==='function') cancelThreadEntry();
  readerCleanup();
  ui.view = 'gallery';
  if(window.teaSyncRoute) window.teaSyncRoute({tea:'gallery'}, location.pathname+location.search);
  else if(!(history.state&&history.state.tea==='gallery')) history.pushState({tea:'gallery'},'',location.pathname+location.search);
  renderGallery(); renderFooter();
  /* мгновенно: со smooth-поведением галерея «доезжала» до места на глазах */
  requestAnimationFrame(()=>scrollPageInstant(ui.galleryScroll||0));
}
function renderThread(scrollBottom=false){
  const t = topicById(ui.topicId);
  if(!t){ goGallery(); return; }
  if(scrollBottom && ui.threadEntry) cancelThreadEntry();
  const entry = ui.threadEntry && ui.threadEntry.topicId===t.id ? ui.threadEntry : null;
  if(window.__teaResetThreadBar) window.__teaResetThreadBar();
  readerCleanup();
  if(ui.reader){ renderReaderPage(t); if(entry) pinThreadEntry(entry); return; }
  const mm = topicMsgs(t.id);
  const chars = mm.reduce((s,m)=>s+(m.body||'').length,0);
  const created = t.createdAt ? new Date(t.createdAt).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}) : '—';
  const stageLabel = t.stage==='idea' ? 'идея' : t.stage==='fic' ? 'текст' : '';
  const cards = (t.notes||[]).length;
  $('#main').innerHTML = `
    <div class="thread-top">
      <button class="icon-btn" data-action="back" title="К альбомам" aria-label="К альбомам">${icon('back',20)}</button>
      <div class="thread-heading">
        <div class="thread-title">${esc(t.title)}</div>
        <div class="thread-meta">${stageLabel?`<span class="thread-stage ${t.stage==='fic'?'fic':''}">${stageLabel}</span> · `:''}${fmt(mm.length)} сообщений${cards?` · ${fmt(cards)} карточек`:''}</div>
      </div>
      <div class="search-wrap">${icon('search',16)}<input class="input" id="msg-search" data-input="msg-search" placeholder="Поиск в переписке…" value="${esc(ui.mq)}"><button class="icon-btn" data-action="thread-search-close" title="Закрыть поиск" aria-label="Закрыть поиск">${icon('x',16)}</button></div>
      <button class="icon-btn" data-action="topic-hub" title="Меню темы" aria-label="Меню темы">${icon('dots',19)}</button>
    </div>
    <div class="thread-cols">
      <aside class="topic-info">
        <div class="cover">${coverHTML(t.cover)}</div>
        <div class="ti-body">
          <h2>${esc(t.title)}</h2>
          <div class="desc">${esc(t.desc)}</div>
          <div class="ti-stats">
            <div><span>Сообщений</span><b id="ti-count">${fmt(mm.length)}</b></div>
            <div><span>Знаков</span><b id="ti-chars">${fmt(chars)}</b></div>
            <div><span>Создана</span><b>${created}</b></div>
          </div>
          ${t.bot ? '' : `<div class="ti-people">
            ${['a','b'].map(k=>{const p=P(k);return `<div class="ti-person"><span class="ava" style="${cvars(p.color)}">${esc(p.emoji)}</span><span class="who" style="${cvars(p.color)}">${esc(p.name)}</span>${k!==identity?`<span class="friend-dot" data-friend="${esc(k)}"><i></i><span>не в сети</span></span>`:''}</div>`;}).join('')}
          </div>`}
        </div>
      </aside>
      <section class="feed">
        <div class="feed-chips" id="feed-chips"></div>
        <div id="msg-list"></div>
        <div class="composer" id="composer"></div>
      </section>
    </div>`;
  if(t.stage==='idea'){
    const feed=$('#main').querySelector('.feed');
    if(feed && !feed.querySelector('.idea-banner')){
      feed.insertAdjacentHTML('afterbegin',`
        <div class="idea-banner">${icon('edit',16)} Этап идеи — прежде чем писать, набросайте план на доске. <button data-action="notes-open">Открыть доску</button> · когда сюжет готов — «Этап» в меню темы.</div>`);
    }
  }
  renderChips(); renderList(entry ? false : scrollBottom); renderComposer(); renderFriendPresence();
  mountJumpNav();
  watchComposer();
  if(entry) pinThreadEntry(entry);
  else if(scrollBottom) requestAnimationFrame(()=>scrollToEnd(false));
}
function renderChips(){
  const el = $('#feed-chips'); if(!el) return;
  const t = topicById(ui.topicId);
  if(t && t.bot){ el.innerHTML = ''; return; }
  const mm = topicMsgs(ui.topicId);
  const cnt = k => k==='all' ? mm.length : mm.filter(m=>m.author===k).length;
  el.innerHTML = ['all','a','b'].map(k=>{
    const p = k==='all'?null:P(k);
    const style = p?`style="${cvars(p.color)}"`:'';
    const label = k==='all'?'Все':`${esc(p.emoji)} ${esc(p.name)}`;
    return `<button class="chip ${ui.author===k?'active':''}" ${style} data-action="filter-author" data-author="${esc(k)}">${label}<span class="n">${fmt(cnt(k))}</span></button>`;
  }).join('') + (ui.mq?`<span style="font-size:12.5px;font-weight:800;color:var(--amber-ink)">· поиск: «${esc(ui.mq)}»</span>`:'');
}
function filteredMsgs(){
  let mm = topicMsgs(ui.topicId);
  if(ui.author!=='all') mm = mm.filter(m=>m.author===ui.author);
  if(ui.mq){ const q = ui.mq.toLowerCase(); mm = mm.filter(m=>(m.body||'').toLowerCase().includes(q)); }
  return mm;
}

const MAX_ATTACH = 15;
/* ---------- замороженные медиа ----------
   В облачной строке от них остаётся frozen: описание (путь, размер, размытое
   превью), а сами байты живут в локальном архиве устройства, которое морозило. */
function frozenItems(m){ return (m && m.frozen && Array.isArray(m.frozen.items)) ? m.frozen.items : []; }
function frozenPhotoValue(m, it, i){
  if(!it) return '';
  if(window.Media){
    const key = Media.arcKey(m.id, i);
    if(Media.arcHasSync(key)) return Media.ARC + key;          // своя копия на диске
    if(it.p && Media.mirrorHasSync(it.p)) return 'sb:' + it.p; // знакомая картинка из зеркала
  }
  return it.b || '';                                           // размытая подложка
}
function frozenPhotos(m){
  if(!m || !m.frozen) return [];
  const out = [];
  frozenItems(m).forEach((it,i)=>{ if(it && it.k === 'p') out.push(frozenPhotoValue(m, it, i)); });
  return out;
}
const isFrozenBlur = (m, v) => !!(m && m.frozen && typeof v === 'string' && v.startsWith('data:image/'));
/* ---------- заметки на полях ----------
   «Мимо полотна» — служебный ключ в reactions (как __album у альбомов),
   поэтому схема в Supabase не меняется, а флаг всё равно синхронизируется. */
const ASIDE_KEY = '__aside';
const isAside = m => !!(m && m.reactions && m.reactions[ASIDE_KEY]);
/* Текст темы для полотна, экспорта и разбивки на главы: без болтовни. */
const canvasMsgs = id => topicMsgs(id).filter(m=>!isAside(m));
function toggleAside(id){
  const m = msgById(id); if(!m) return;
  m.reactions = m.reactions || {};
  const on = !m.reactions[ASIDE_KEY];
  if(on) m.reactions[ASIDE_KEY] = 1; else delete m.reactions[ASIDE_KEY];
  persist(); dbUpdateMsg(m);
  if(ui.view === 'thread'){
    if(ui.reader && topicById(ui.topicId)) renderReaderPage(topicById(ui.topicId));
    else renderList();
  }
  play('ui');
  toast(on ? 'Убрано из полотна — в тексте темы этой фразы не будет' : 'Возвращено в полотно — текст снова читается',
    {icon:'note', action:{label:'Отменить', fn:()=>toggleAside(id)}});
}
/* Режим композера: включён — следующее сообщение уходит мимо полотна. */
function setAsideMode(on){
  ui.aside = !!on;
  const ta = $('#composer-ta'), chip = $('#aside-chip');
  const btn = document.querySelector('#composer [data-action="toggle-aside-mode"]');
  if(ta) ta.classList.toggle('aside-mode', ui.aside);
  if(chip) chip.hidden = !ui.aside;
  if(btn){ btn.classList.toggle('on', ui.aside); btn.setAttribute('aria-pressed', ui.aside ? 'true' : 'false'); }
  if(ta){
    if(ta.dataset.ph == null) ta.dataset.ph = ta.getAttribute('placeholder') || '';
    ta.setAttribute('placeholder', ui.aside ? 'Комментарий на полях — в текст темы не попадёт…' : ta.dataset.ph);
  }
  play('ui');
  if(ta && !isMobileLayout()) ta.focus();
}
function msgImages(m){
  if(!m) return [];
  if(m.sticker && m.image) return [m.image];
  if(Array.isArray(m.images) && m.images.filter(Boolean).length) return m.images.filter(Boolean);
  if(m.image) return [m.image];
  if(m.frozen) return frozenPhotos(m);
  return [];
}
function frozenFilesHTML(m){
  const items = frozenItems(m);
  if(!items.length) return '';
  const out = [];
  items.forEach((it,i)=>{
    if(!it || it.k !== 'f') return;
    const key = window.Media ? Media.arcKey(m.id, i) : '';
    const local = !!(key && window.Media && Media.arcHasSync(key));
    out.push(`<div class="arc-file ${local?'':'off'}" ${local?`data-action="arc-download" data-mid="${esc(m.id)}" data-i="${i}" role="button" tabindex="0"`:'role="note"'}>
      <span class="arc-file-ic">${icon('file',18)}</span>
      <span class="arc-file-tx"><b>${esc(it.n||'файл')}</b><small>${esc(humanSize(it.s||0))}${local?'':' · в локальном архиве'}</small></span>
      ${local?`<span class="arc-file-dl">${icon('download',15)}</span>`:''}
    </div>`);
  });
  return out.join('');
}
function hasAttach(){ return !!(ui.attach || (Array.isArray(ui.attachs) && ui.attachs.length)); }
const ARC_BADGE = `<span class="arc-badge">${icon('lock',11)} В локальном архиве</span>`;
function msgImagesHTML(m, cap){
  const p = P(m.author);
  const imgs = msgImages(m);
  if(!imgs.length) return '';
  const isSticker = !!m.sticker;
  if(imgs.length === 1 || isSticker){
    const src = imgs[0];
    const shown = window.Media ? Media.src(src) : src;
    const blur = isFrozenBlur(m, src);
    const act = blur ? 'frozen-info' : 'lightbox';
    return src.startsWith('art:')
      ? `<div class="art-img" data-action="lightbox" data-mid="${esc(m.id)}" data-src="${esc(src)}" data-cap="${esc(cap||'')}">${ART[src.slice(4)]||''}</div>`
      : isSticker
        ? `<span class="msg-photo${blur?' is-frozen':''}"><img class="msg-sticker" src="${esc(shown)}" alt="Стикер от ${esc(p.name)}" loading="lazy">${blur?ARC_BADGE:''}</span>`
        : `<span class="msg-photo${blur?' is-frozen':''}"><img class="msg-img" src="${esc(shown)}" alt="Изображение от ${esc(p.name)}" loading="lazy" data-action="${act}" data-mid="${esc(m.id)}" data-src="${esc(src)}" data-cap="${esc(cap||'')}">${blur?ARC_BADGE:''}</span>`;
  }
  const show = imgs.slice(0,4), more = imgs.length - 4;
  const anyBlur = show.some(s=>isFrozenBlur(m,s));
  return `<div class="msg-collage n-${Math.min(imgs.length,4)}" role="group" aria-label="Альбом: ${imgs.length} фото">${show.map((src,i)=>{
    const blur = isFrozenBlur(m, src);
    const inner = src.startsWith('art:')
      ? (ART[src.slice(4)]||'')
      : `<img src="${esc(window.Media ? Media.src(src) : src)}" alt="Фото ${i+1} из ${imgs.length} от ${esc(p.name)}" loading="lazy">`;
    return `<button type="button" class="msg-collage-item${blur?' is-frozen':''}" data-action="${blur?'frozen-info':'lightbox'}" data-mid="${esc(m.id)}" data-src="${esc(src)}" data-cap="${esc(cap||'')}" aria-label="Открыть фото ${i+1} из ${imgs.length}">${inner}${more>0&&i===3?`<span class="msg-collage-more">+${more}</span>`:''}</button>`;
  }).join('')}${anyBlur?ARC_BADGE:''}</div>`;
}

function msgHTML(m){
  const p = P(m.author);
  const mine = m.author === identity;
  const sel = ui.selected.has(m.id);
  const editing = ui.editingId === m.id;
  const re = m.reactions||{};
  const reCount = Object.keys(re).filter(k=>k!=='__album' && k!==ASIDE_KEY && re[k]).length;
  const asideOn = !!re[ASIDE_KEY];
  const body = m.body||'';
  const isSticker = !!m.sticker;
  const long = body.length > COLLAPSE_AT;
  const expanded = ui.expanded.has(m.id);
  let bodyHtml = '';
  if(long && !expanded){
    let cut = body.slice(0, COLLAPSE_AT); const sp = cut.lastIndexOf(' '); if(sp>800) cut = cut.slice(0,sp);
    bodyHtml = renderRich(cut, ui.mq) + '…' +
      `<br><button class="collapse-btn" data-action="msg-expand" data-id="${esc(m.id)}">${icon('down',14)} Показать полностью · ${fmt(body.length)} знаков</button>`;
  } else {
    bodyHtml = renderRich(body, ui.mq) + (long?`<br><button class="collapse-btn" data-action="msg-expand" data-id="${esc(m.id)}">${icon('up',14)} Свернуть</button>`:'');
  }
  const imgHtml = msgImagesHTML(m, `${p.name} · ${stamp(m.ts)}`) + frozenFilesHTML(m);
  const inner = editing ? `
    <div class="edit-box">
      <textarea id="edit-area" data-input="edit-area" class="thin-scroll">${esc(ui.editDraft)}</textarea>
      <div class="edit-foot">
        ${fmtBarHTML('edit-area')}
        <span class="cnt" id="edit-count">${fmt(ui.editDraft.length)} знаков</span>
        <button class="btn btn-soft btn-sm" data-action="edit-cancel">Отмена</button>
        <button class="btn btn-primary btn-sm" data-action="edit-save" data-id="${esc(m.id)}">${icon('check',14)} Сохранить</button>
      </div>
    </div>` : `
    <div class="bubble${isSticker && !body ? ' sticker-only' : ''}${asideOn?' aside':''}" style="${cvars(p.color)}" ${ui.selectMode?`data-action="msg-check" data-id="${esc(m.id)}"`:''}>
      ${asideOn?`<div class="aside-mark">${icon('note',12)} мимо полотна</div>`:''}
      ${replyQuoteHTML(m)}${bodyHtml}${imgHtml}
    </div>
    <div class="msg-actions">
      ${reCount?`<button class="react-pill ${re[identity]?'mine':''}" data-action="msg-react" data-id="${esc(m.id)}" title="${re[identity]?'Убрать сердечко':'Поставить сердечко'}">❤️ ${reCount}</button>`:''}
      <button class="mini-btn" data-action="msg-react" data-id="${esc(m.id)}" title="Сердечко" aria-label="Сердечко">${icon('heart',15,!!re[identity])}</button>
      <button class="mini-btn" data-action="msg-reply" data-id="${esc(m.id)}" title="Ответить" aria-label="Ответить">${icon('reply',15)}</button>
      <button class="mini-btn${m.vibe!==undefined?' vibe-on':''}" data-action="msg-vibe" data-id="${esc(m.id)}" title="Атмосфера сцены" aria-label="Атмосфера сцены">${icon('vibe',15)}</button>
    </div>`;
  const t=topicById(m.topicId); const c=t&&t.canon?canonOf(t):null;
  const hasViolation=c&&c.violations.some(v=>v.msgId===m.id&&v.state==='pending');
  return `<div class="msg ${mine?'mine':''} ${sel?'selected':''} ${hasViolation?'violation':''}${asideOn?' is-aside':''}" data-id="${esc(m.id)}" style="${cvars(p.color)}">
    ${hasViolation?`<span class="violation-badge" title="Нарушает правило канона">${icon('warning',12)}</span>`:''}
    ${ui.selectMode?`<div class="sel-box" data-action="msg-check" data-id="${esc(m.id)}" role="checkbox" aria-checked="${sel}">${sel?icon('check',15):''}</div>`:''}
    <span class="ava" style="${cvars(p.color)}" data-action="filter-author" data-author="${esc(m.author)}" data-id="${esc(m.id)}" title="Показать только ${esc(p.name)} · удержание — действия с сообщением">${esc(p.emoji)}</span>
    <div class="bwrap">
      <div class="meta"><span class="who" style="${cvars(p.color)}" data-action="filter-author" data-author="${esc(m.author)}">${esc(p.name)}</span><span>${timeHM(m.ts)}</span>${m.editedAt?'<span title="Изменено '+stamp(m.editedAt)+'">· изменено</span>':''}</div>
      ${inner}
    </div>
  </div>`;
}
/* Редкие действия сообщения живут в меню «⋯» — с подписями, а не значками:
   иначе под каждым сообщением висит ряд из восьми непонятных иконок. */
function msgMenuItems(m){
  const asideOn = !!((m.reactions||{})[ASIDE_KEY]);
  const items = [];
  if(m.body) items.push({icon:'copy', label:'Скопировать текст', fn:()=>copyText(m.body||'')});
  items.push({icon:'edit', label:'Редактировать', fn:()=>{ const mm=msgById(m.id); if(mm&&isPhone()) openEditFull(mm); else startEdit(m.id); }});
  items.push({icon:'note', label: asideOn?'Вернуть в полотно':'Мимо полотна', fn:()=>toggleAside(m.id)});
  items.push('-');
  items.push({icon:'trash', label:'Удалить (можно вернуть)', danger:true, fn:()=>deleteMessages([m.id])});
  return items;
}
function openMsgMenu(anchor, id){
  const m = msgById(id);
  if(m) openMenu(anchor, msgMenuItems(m));
}
function renderList(scrollBottom=false){
  const list = $('#msg-list'); if(!list || ui.view!=='thread') return;
  const y = window.scrollY;
  const mm = filteredMsgs();
  let html = '', day = '';
  for(const m of mm){
    const d = dayLabel(m.ts);
    if(d!==day){ day = d; html += `<div class="day-sep">${d}</div>`; }
    html += msgHTML(m);
  }
  if(!mm.length){
    html = ui.mq || ui.author!=='all'
      ? `<div class="empty"><h3>Пусто по этому фильтру</h3><p>Ни одного сообщения не нашлось. Сбросьте поиск или выберите «Все».</p></div>`
      : `<div class="empty">${artHTML('tea')}<h3>Здесь пока тихо</h3><p>Напишите первое сообщение — или вставьте целый кусок старой переписки из ВК, она разложится по авторам и датам.</p><div class="row"><button class="btn btn-primary" data-action="composer-focus">${icon('edit',16)} Написать</button><button class="btn btn-soft" data-action="open-import">${icon('upload',16)} Импорт из ВК</button></div></div>`;
  }
  list.innerHTML = html;
  renderChips();
  if(!prefs.avaMenuHint && mm.length && !window.__tourActive){
    prefs.avaMenuHint = 1; LS.set(K.prefs, prefs);
    toast('Долгое нажатие (или правый клик) на аватар — все действия с сообщением', {icon:'note'});
  }
  const t = topicById(ui.topicId);
  if(t){
    const all = topicMsgs(t.id);
    const c1 = $('#ti-count'), c2 = $('#ti-chars');
    if(c1) c1.textContent = fmt(all.length);
    if(c2) c2.textContent = fmt(all.reduce((s,m)=>s+(m.body||'').length,0));
  }
  if(scrollBottom) scrollToEnd(true); else window.scrollTo(0,y);
  if(ui.editingId){ const ta = $('#edit-area'); if(ta){ ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; } }
}
function scrollToEnd(smooth){
  const list = $('#msg-list'); if(!list) return;
  syncComposerGap();
  const last = list.lastElementChild;
  if(isMobileLayout()){
    if(last) last.scrollIntoView({block:'end', behavior: smooth?'smooth':'auto'});
    else window.scrollTo({top: document.body.scrollHeight, behavior: smooth?'smooth':'auto'});
    return;
  }
  if(last) last.scrollIntoView({block:'end', behavior:smooth?'smooth':'auto'});
  else window.scrollTo(0, document.body.scrollHeight);
}

/* Держим тред у последнего сообщения, пока после отправки закрываются
   клавиатура и панель смайлов: браузер может вернуть старый scrollY. */
let threadEndPinUntil = 0, threadEndPinTimers = [], threadEndPinRAF = 0;
let viewportMaxH = 0, viewportWidth = window.innerWidth;

function clearThreadEndPinTimers(){
  threadEndPinTimers.forEach(clearTimeout);
  threadEndPinTimers = [];
  if(threadEndPinRAF){ cancelAnimationFrame(threadEndPinRAF); threadEndPinRAF = 0; }
}
function cancelThreadEndPin(){
  threadEndPinUntil = 0;
  clearThreadEndPinTimers();
  document.documentElement.classList.remove('tea-pin-end');
}
function runThreadEndPin(){
  if(!threadEndPinUntil || Date.now() > threadEndPinUntil || ui.view !== 'thread') return;
  scrollToEnd(false);
}
function pinThreadEnd(duration=4000){
  if(ui.view !== 'thread') return;
  threadEndPinUntil = Date.now() + duration;
  document.documentElement.classList.add('tea-pin-end');
  clearThreadEndPinTimers();
  requestAnimationFrame(()=>{ runThreadEndPin(); requestAnimationFrame(runThreadEndPin); });
  [80,180,320,520,800,1200,1800,2500,3200].forEach(ms=>threadEndPinTimers.push(setTimeout(runThreadEndPin, ms)));
  threadEndPinTimers.push(setTimeout(()=>{ if(Date.now() >= threadEndPinUntil) cancelThreadEndPin(); }, duration + 60));
}
function scheduleViewportEndPin(){
  if(!threadEndPinUntil || Date.now() > threadEndPinUntil || ui.view !== 'thread') return;
  if(threadEndPinRAF) cancelAnimationFrame(threadEndPinRAF);
  threadEndPinRAF = requestAnimationFrame(()=>{
    threadEndPinRAF = requestAnimationFrame(()=>{ threadEndPinRAF = 0; runThreadEndPin(); });
  });
}
function handleViewportResize(){
  if(window.innerWidth !== viewportWidth){ viewportWidth = window.innerWidth; viewportMaxH = 0; }
  watchComposer();
  const vv = window.visualViewport;
  const h = vv ? vv.height : window.innerHeight;
  viewportMaxH = Math.max(viewportMaxH, window.innerHeight, h);
  if(h >= viewportMaxH - 2) scheduleViewportEndPin();
}
function threadEndIsVisible(){
  const list = document.getElementById('msg-list'), comp = document.getElementById('composer');
  const last = list && list.lastElementChild;
  if(!last || !comp) return true;
  return last.getBoundingClientRect().bottom <= comp.getBoundingClientRect().top + 2;
}
function handleThreadScroll(){
  if(!threadEndPinUntil || Date.now() > threadEndPinUntil || ui.view !== 'thread') return;
  if(!threadEndIsVisible()) scheduleViewportEndPin();
}
window.addEventListener('scroll', handleThreadScroll, {passive:true});
if(window.visualViewport) window.visualViewport.addEventListener('scroll', handleThreadScroll, {passive:true});
['touchstart','pointerdown','wheel'].forEach(ev=>window.addEventListener(ev, ()=>{ if(threadEndPinUntil) cancelThreadEndPin(); }, {passive:true}));
window.addEventListener('keydown', e=>{ if(threadEndPinUntil && ['PageUp','PageDown','ArrowUp','ArrowDown','Home','End',' '].includes(e.key)) cancelThreadEndPin(); }, {passive:true});
const nearBottom = () => window.innerHeight + window.scrollY > document.body.scrollHeight - 320;

/* ---------- запас под закреплённый композер (мобильная вёрстка) ---------- */
const isMobileLayout = () => window.matchMedia('(max-width:760px)').matches;
let composerScrollRAF = 0;
function syncComposerGap(){
  const comp = document.getElementById('composer');
  const h = (comp && isMobileLayout()) ? Math.ceil(comp.getBoundingClientRect().height) : 0;
  const prev = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--composer-h')) || 0;
  const atBottom = window.innerHeight + window.scrollY >= document.body.scrollHeight - 12;
  document.documentElement.style.setProperty('--composer-h', h + 'px');
  if(h !== prev && atBottom && isMobileLayout() && ui.view==='thread' && !ui.threadEntry){
    if(h > prev) window.scrollBy(0, h - prev);
    cancelAnimationFrame(composerScrollRAF);
    composerScrollRAF = requestAnimationFrame(()=>{
      composerScrollRAF = requestAnimationFrame(()=>{ composerScrollRAF = 0; if(ui.view==='thread') scrollToEnd(false); });
    });
  }
}
let composerRO = null, composerEl = null;
function watchComposer(){
  const comp = document.getElementById('composer');
  if(comp !== composerEl){
    if(composerRO) composerRO.disconnect();
    composerEl = comp;
    composerRO = null;
    if(comp && typeof ResizeObserver === 'function'){
      composerRO = new ResizeObserver(syncComposerGap);
      composerRO.observe(comp);
    }
  }
  syncComposerGap();
}
window.addEventListener('resize', handleViewportResize, {passive:true});
window.addEventListener('orientationchange', ()=>{ viewportMaxH = 0; watchComposer(); }, {passive:true});
if(window.visualViewport) window.visualViewport.addEventListener('resize', handleViewportResize, {passive:true});

/* ---------- ответы (как в ВК) ---------- */
const oneLine=(s,n=90)=>{const t=String(s||'').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n-1).trimEnd()+'…':t;};
function replyQuoteHTML(m){
  if(!m.replyTo) return '';
  const o=msgById(m.replyTo);
  if(!o) return `<div class="quote deleted"><b>Ответ</b><span>исходное сообщение удалено</span></div>`;
  const op=P(o.author);
  return `<button class="quote" style="${cvars(op.color)}" data-action="jump-msg" data-id="${esc(o.id)}" title="Перейти к исходному сообщению"><b>${esc(op.emoji)} ${esc(op.name)} · ${timeHM(o.ts)}</b><span>${esc(oneLine(o.body)||(o.image?'[изображение]':''))}</span></button>`;
}
function setReply(id){
  const m=msgById(id); if(!m) return;
  ui.replyTo=id; renderReplyBar(); play('ui');
  const ta=$('#composer-ta'); if(ta){ta.focus();ta.scrollIntoView({block:'center',behavior:'smooth'});}
}
function cancelReply(){ ui.replyTo=null; renderReplyBar(); }
function renderReplyBar(){
  const slot=$('#reply-slot'); if(!slot) return;
  const m=ui.replyTo?msgById(ui.replyTo):null;
  if(!m){ ui.replyTo=null; slot.innerHTML=''; return; }
  const p=P(m.author);
  slot.innerHTML=`<div class="reply-bar" style="${cvars(p.color)}">${icon('reply',16)}
    <div class="rb-txt"><b>Ответ ${esc(p.name)}</b><span>${esc(oneLine(m.body)||(m.image?'[изображение]':''))}</span>${isAside(m)?'<i class="rb-aside">останется мимо полотна</i>':''}</div>
    <button class="mini-btn" data-action="reply-cancel" title="Отменить ответ">${icon('x',15)}</button></div>`;
}
function jumpToMsg(id){
  if(typeof cancelThreadEntry==='function') cancelThreadEntry();
  let el=document.querySelector(`.msg[data-id="${esc(id)}"]`);
  if(!el){ ui.mq=''; ui.author='all'; const s=$('#msg-search'); if(s)s.value=''; renderList();
    el=document.querySelector(`.msg[data-id="${esc(id)}"]`); }
  if(!el){ toast('Исходное сообщение не найдено',{icon:'chat'}); return; }
  document.querySelectorAll('.msg.flash').forEach(x=>x.classList.remove('flash'));
  el.scrollIntoView({block:'center',behavior:'smooth'});
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  setTimeout(()=>el.classList.remove('flash'),1700);
}

/* ---------- композер ---------- */
function renderComposer(){
  const c = $('#composer'); if(!c) return;
  const tt = topicById(ui.topicId);
  const ph = tt && tt.bot ? 'Пришли картинку или напиши подсказку…' : '**жирный**, *курсив*, __подчёркнутый__, ~~зачёркнутый~~, ||спойлер||';
  if(tt && tt.status==='archived'){
    c.innerHTML = `<div class="closed-banner">${icon('book',18)}<span>Диалог закрыт — читается как полотно. Писать снова: «Переоткрыть»; править старое можно в режиме переписки.</span>
      <button class="btn btn-soft btn-sm" data-action="toggle-reader">${icon('book',14)} Полотно</button>
      <button class="btn btn-primary btn-sm" data-action="reopen-topic" data-id="${esc(tt.id)}">${icon('unlock',14)} Переоткрыть</button></div>`;
    syncComposerGap();
    return;
  }
  if(ui.selectMode){
    const n = ui.selected.size;
    c.innerHTML = `<div class="sel-bar">
      <b>Выбрано: ${n}</b>
      <button class="btn btn-soft btn-sm" data-action="sel-copy" ${n?'':'disabled'}>${icon('copy',14)} Копировать</button>
      <button class="btn btn-soft btn-sm" data-action="sel-export" ${n?'':'disabled'}>${icon('download',14)} В .txt</button>
      <button class="btn btn-danger btn-sm" data-action="sel-delete" ${n?'':'disabled'}>${icon('trash',14)} Удалить</button>
      <span style="flex:1"></span>
      <button class="btn btn-primary btn-sm" data-action="toggle-select">${icon('x',14)} Готово</button>
    </div>`;
    syncComposerGap();
    return;
  }
  const me = P(identity||'a');
  c.innerHTML = `
    <div id="typing-slot"></div>
    <div id="paste-slot"></div>
    <div id="attach-slot"></div>
    <div id="reply-slot"></div>
    <div id="sticker-suggest" class="sticker-suggest" hidden></div>
    <div id="emoji-panel" class="emoji-panel" hidden></div>
    <div id="taut-panel" class="taut-panel" role="dialog" aria-label="Проверка повторов" hidden></div>
    <div class="comp-top">
      <span class="comp-who" style="${cvars(me.color)}"><span class="ava" style="${cvars(me.color)}">${esc(me.emoji)}</span>Пишет <b style="color:var(--aci)">${esc(me.name)}</b> · <button data-action="identity">сменить</button></span>
      <span class="sp"></span>
      ${fmtBarHTML('composer-ta')}
      <button class="icon-btn aside-btn${ui.aside?' on':''}" data-action="toggle-aside-mode" aria-pressed="${ui.aside?'true':'false'}" title="Не добавлять в полотно — комментарий на полях" aria-label="Не добавлять в полотно">${icon('note',18)}</button>
      <button class="icon-btn" data-action="expand-composer" title="На весь экран">${icon('up',18)}</button>
      <button class="icon-btn" data-emoji-toggle title="Смайлы" aria-label="Смайлы"><span class="sr-only">Смайлы</span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.3 14.4c.9 1.3 2.2 2 3.7 2s2.8-.7 3.7-2"/><circle cx="9" cy="9.8" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="9.8" r=".9" fill="currentColor" stroke="none"/></svg></button>
      <button class="icon-btn" data-action="attach-menu" title="Прикрепить картинку (файл или ссылка)">${icon('image',18)}</button>
      <button class="icon-btn" data-action="open-import" title="Вставить старую переписку из ВК — разложим по сообщениям">${icon('upload',18)}</button>
    </div>
    <div id="aside-chip" class="aside-chip" ${ui.aside?'':'hidden'}>
      ${icon('note',14)}<span>Комментарий мимо полотна — в текст темы не попадёт</span>
      <button class="mini-btn" data-action="toggle-aside-mode" aria-label="Выключить режим заметки">${icon('x',13)}</button>
    </div>
    <textarea id="composer-ta" data-input="composer" class="thin-scroll${ui.aside?' aside-mode':''}" placeholder="${esc(ph)}"></textarea>
    <div class="comp-foot">
      <span class="counter" id="char-count"><b>0</b> знаков · <b>0</b> слов <span class="inf" title="Ограничения на длину нет">· ∞</span></span>
      <button class="taut-pill" id="taut-pill" data-taut-open hidden title="Проверить повторы" aria-label="Проверить повторы" aria-expanded="false"></button>
      <span class="comp-hint">Ctrl+B / I / U — оформление · Ctrl+Enter — отправить · фото можно перетащить</span>
      <button class="send-btn" id="send-btn" data-action="send" disabled title="Отправить">${icon('send',20)}</button>
    </div>`;
  bindComposer();
  renderAttach();
  renderReplyBar();
  const ta0=$('#composer-ta'); ta0.value=prefs.drafts[ui.topicId]||''; composerInput();
  syncComposerGap();
}

function bindComposer(){
  const ta = $('#composer-ta'), c = $('#composer');
  if(!ta) return;
  ta.addEventListener('paste', e=>{
    const files = e.clipboardData && e.clipboardData.files;
    if(files && files.length && Array.from(files).some(f=>String(f.type||'').startsWith('image/'))){
      e.preventDefault(); attachFiles(files); return;
    }
    const text = e.clipboardData ? e.clipboardData.getData('text') : '';
    if(text && looksLikeVK(text)){
      ui.pasteText = text;
      setTimeout(renderPasteHint, 0);
    }
  });
  c.addEventListener('dragover', e=>{ if(e.dataTransfer.types.includes('Files')){ e.preventDefault(); c.classList.add('dragover'); } });
  c.addEventListener('dragleave', ()=>c.classList.remove('dragover'));
  c.addEventListener('drop', e=>{
    c.classList.remove('dragover');
    if(e.dataTransfer.files && e.dataTransfer.files.length){ e.preventDefault(); attachFiles(e.dataTransfer.files); }
  });
}
function composerInput(){
  const ta = $('#composer-ta'); if(!ta) return;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, window.innerHeight*.42) + 'px';
  const v = ta.value;
  const words = v.trim() ? v.trim().split(/\s+/).length : 0;
  $('#char-count').innerHTML = `<b>${fmt(v.length)}</b> знаков · <b>${fmt(words)}</b> слов <span class="inf" title="Ограничения на длину нет">· ∞</span>`;
  $('#send-btn').disabled = !v.trim() && !hasAttach(); saveDraft();
  if(typeof renderStickerSuggest === 'function') renderStickerSuggest();
  if(typeof updateTautIndicator === 'function') updateTautIndicator();
  sendTyping();
}
function renderAttach(){
  const slot = $('#attach-slot'); if(!slot) return;
  const imgs = (ui.attachs||[]).filter(Boolean);
  if(imgs.length){
    slot.innerHTML = `<div class="attach-strip" role="list" aria-label="Прикреплённые фото: ${imgs.length}">
      ${imgs.map((src,i)=>`<div class="attach-thumb" role="listitem">
        ${src.startsWith('art:')?artHTML(src.slice(4)):`<img src="${esc(window.Media ? Media.src(src) : src)}" alt="Фото ${i+1}" loading="lazy">`}
        <button class="attach-x" type="button" data-action="attach-remove" data-i="${esc(i)}" title="Убрать фото" aria-label="Убрать фото ${i+1}">${icon('x',13)}</button>
      </div>`).join('')}
      <button class="attach-more" type="button" data-action="attach-more" title="Добавить ещё фото" aria-label="Добавить ещё фото">${icon('plus',17)}<span>${imgs.length}/${MAX_ATTACH}</span></button>
    </div>`;
  } else {
    slot.innerHTML = ui.attach ? `<div class="attach-prev">
        ${ui.attach.startsWith('art:')?artHTML(ui.attach.slice(4)):`<img src="${esc(window.Media ? Media.src(ui.attach) : ui.attach)}" alt="">`}
        <span>Картинка готова к отправке</span>
        <button class="mini-btn danger" data-action="attach-remove" title="Убрать">${icon('x',15)}</button>
      </div>` : '';
  }
  const btn = $('#send-btn'), ta = $('#composer-ta');
  if(btn && ta) btn.disabled = !ta.value.trim() && !hasAttach();
}
function renderPasteHint(){
  const slot = $('#paste-slot'); if(!slot) return;
  slot.innerHTML = ui.pasteText ? `<div class="paste-hint">${icon('spark',16)}
    <span>Похоже на переписку из ВК. Разбить на отдельные сообщения по авторам и датам?</span>
    <button class="btn btn-primary btn-sm" data-action="paste-split">Разбить</button>
    <button class="btn btn-soft btn-sm" data-action="paste-dismiss">Оставить текстом</button>
  </div>` : '';
}
async function attachFile(file){
  return attachFiles([file]);
}
async function attachFiles(files){
  const list = Array.from(files||[]).filter(f=>f && String(f.type||'').startsWith('image/'));
  if(!list.length){ toast('Это не картинки — прикрепите изображения.',{icon:'image'}); play('error'); return; }
  if(window.StorageGuard && !(await StorageGuard.ensure(0))) return;
  if(!Array.isArray(ui.attachs)) ui.attachs = [];
  if(ui.attach && !ui.attachs.length){
    const v = String(ui.attach);
    if(v.startsWith('file:') || v.startsWith('art:')) ui.attach = null;
    else ui.attachs = [ui.attach];
  }
  let ok = 0, skipped = 0;
  for(const file of list){
    if(ui.attachs.length >= MAX_ATTACH){ skipped++; continue; }
    if(file.size > 12*1024*1024){ skipped++; continue; }
    try{
      const url = await fileToDataURL(file, cloud.client ? 1100 : 1400, cloud.client ? 0.72 : 0.85);
      const stored = window.Media ? await Media.storeDataUrl(url, {name:file.name, type:file.type}) : url;
      ui.attachs.push(stored); ok++;
    }catch(e){
      skipped++;
      if(window.StorageGuard) StorageGuard.fail('media');
    }
  }
  if(ok){
    ui.attach = ui.attachs[0];
    renderAttach(); composerInput(); play('pop');
    if(ok > 1) toast(`Добавлено фото: ${ok}`, {icon:'image'});
  }
  if(skipped) toast(`Не добавлено: ${skipped}${ui.attachs.length>=MAX_ATTACH?` · лимит ${MAX_ATTACH} фото`:''}`, {icon:'warning'});
}
/* WebP на том же качестве легче JPEG примерно на треть, а прозрачность держит
   без раздутого PNG. Проверяем реальный кодер: старые Safari молча отдают PNG. */
const WEBP_OK = (()=>{
  try{ return document.createElement('canvas').toDataURL('image/webp').indexOf('data:image/webp') === 0; }
  catch(e){ return false; }
})();
function fileToDataURL(file, max=1400, q=.85){
  return new Promise((res, rej)=>{
    /* GIF не пережимаем: canvas убьёт анимацию. */
    if(/^image\/gif$/i.test(String(file.type||''))){
      const rd = new FileReader();
      rd.onload = ()=>res(String(rd.result||''));
      rd.onerror = ()=>rej(new Error('bad image'));
      rd.readAsDataURL(file);
      return;
    }
    const img = new Image();
    const u = URL.createObjectURL(file);
    const hasAlpha = /^image\/(png|webp|gif|avif)$/i.test(String(file.type||''));
    const mime = WEBP_OK ? 'image/webp' : (hasAlpha ? 'image/png' : 'image/jpeg');
    const keepAlpha = hasAlpha && mime !== 'image/jpeg';
    img.onload = ()=>{
      let side = max, quality = q;
      const draw = ()=>{
        const sc = Math.min(1, side/Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width*sc); cv.height = Math.round(img.height*sc);
        const cx = cv.getContext('2d', {alpha:keepAlpha});
        if(keepAlpha) cx.clearRect(0,0,cv.width,cv.height);
        else { cx.fillStyle = '#fff'; cx.fillRect(0,0,cv.width,cv.height); }
        cx.drawImage(img,0,0,cv.width,cv.height);
        return cv.toDataURL(mime, quality);
      };
      let out = draw();
      /* Цель в символах data-URL: WebP той же чёткости занимает меньше, поэтому планка ниже. */
      const target = cloud.client ? (WEBP_OK ? 120000 : 180000) : 300000;
      let guard = 0;
      while(out.length > target && guard < 8){
        guard++;
        if(!keepAlpha && quality > 0.5) quality -= 0.12;
        else side = Math.round(side*0.8);
        out = draw();
      }
      URL.revokeObjectURL(u);
      res(out);
    };
    img.onerror = ()=>{ URL.revokeObjectURL(u); rej(new Error('bad image')); };
    img.src = u;
  });
}
function pickFile(accept, cb){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
  inp.addEventListener('change', ()=>{ if(inp.files[0]) cb(inp.files[0]); inp.remove(); });
  document.body.appendChild(inp); inp.click();
}
function pickFiles(accept, cb){
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = accept; inp.multiple = true; inp.style.display = 'none';
  inp.addEventListener('change', ()=>{ const files=Array.from(inp.files||[]); inp.remove(); if(files.length) cb(files); });
  document.body.appendChild(inp); inp.click();
}
let sendingMessage = false;
async function sendMessage(){
  if(sendingMessage) return;
  const ta = $('#composer-ta'); if(!ta) return;
  const body = ta.value.trim();
  let imgs = (ui.attachs||[]).filter(Boolean);
  let attach = ui.attach || '';
  if(!body && !imgs.length && !attach) return;
  sendingMessage = true;
  try{
    if(window.StorageGuard && !(await StorageGuard.ensure(0))) return;
    if(typeof toggleEmojiPanel === 'function') toggleEmojiPanel(false);
    if(typeof closeTautPanel === 'function') closeTautPanel();
    if(window.Media){
      imgs = await Promise.all(imgs.map(v => Media.storeValue(v, {name:'message-image'})));
      if(attach) attach = await Media.storeValue(attach, {name:'message-image'});
    }
    const image = imgs[0] || attach || '';
    /* Ответ на заметку «мимо полотна» тоже остаётся мимо полотна: иначе ветка
       разговора разрывается — реплика в полотне, а её повод нет. */
    const parent = ui.replyTo ? msgById(ui.replyTo) : null;
    const reactions = (ui.aside || isAside(parent)) ? {[ASIDE_KEY]:1} : {};
    const m = { id:uuid(), topicId:ui.topicId, author:identity||'a', body, image, ts:Date.now(), editedAt:null, reactions, replyTo:ui.replyTo||null };
    if(imgs.length) m.images = imgs.slice();
    state.messages.push(m);
    if(!persist()){
      state.messages = state.messages.filter(x => x.id !== m.id);
      return;
    }
    dbInsertMsgs([m]);
    checkCanon(m);
    flushDraft();
    ta.value = ''; prefs.drafts[ui.topicId]=''; LS.set(K.prefs,prefs); ui.attach = null; ui.attachs = []; ui.pasteText = null; ui.replyTo = null; renderReplyBar();
    renderPasteHint(); renderAttach(); composerInput();
    renderList(true); pinThreadEnd();
    play('send');
    if(ui.aside) toast('Ушло мимо полотна — в текст темы не попадёт', {icon:'note', dur:6000, action:{label:'В полотно', fn:()=>toggleAside(m.id)}});
    if(typeof workBotOnMessage === 'function') workBotOnMessage(m);
    if(!isMobileLayout()) ta.focus();
  }catch(e){
    if(window.StorageGuard) StorageGuard.fail('media');
    else toast('Не удалось сохранить вложение — попробуйте ещё раз.', {icon:'warning'});
  }finally{
    sendingMessage = false;
  }
}

/* ---------- действия с сообщениями ---------- */
function copyText(text, okMsg='Скопировано в буфер обмена'){
  const done = ()=>{ toast(okMsg,{icon:'copy'}); play('pop'); };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(done).catch(()=>fallbackCopy(text, done));
  } else fallbackCopy(text, done);
}
function fallbackCopy(text, done){
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){ toast('Не удалось скопировать — выделите текст вручную.',{icon:'copy'}); }
  ta.remove();
}
function startEdit(id){
  const m = msgById(id); if(!m) return;
  ui.editingId = id; ui.editDraft = m.body||'';
  renderList(); play('ui');
}
function saveEdit(id){
  const m = msgById(id); if(!m) return;
  const body = ui.editDraft.trim();
  if(!body && !m.image){ toast('Пустое сообщение можно удалить, а не сохранять 🙂',{icon:'edit'}); return; }
  m.body = body; m.editedAt = Date.now();
  ui.editingId = null; ui.editDraft = '';
  persist(); dbUpdateMsg(m); renderList(); play('send');
  toast('Сообщение изменено',{icon:'edit'});
}
function deleteMessages(ids){
  const removed = state.messages.filter(m=>ids.includes(m.id));
  if(!removed.length) return;
  state.messages = state.messages.filter(m=>!ids.includes(m.id));
  ids.forEach(id=>ui.selected.delete(id));
  persist(); dbDeleteMsgs(ids);
  if(typeof queueMediaCleanup==='function') queueMediaCleanup(removed);
  if(ui.selectMode) renderComposer();
  renderList();
  undoToast(removed.length===1?'Сообщение удалено':`Удалено сообщений: ${removed.length}`, ()=>{
    state.messages.push(...removed);
    persist(); dbInsertMsgs(removed); renderList();
    if(ui.selectMode) renderComposer();
    toast('Возвращено на место',{icon:'check'});
  });
}
function toggleReact(id){
  const m = msgById(id); if(!m) return;
  m.reactions = m.reactions||{};
  if(m.reactions[identity]) delete m.reactions[identity]; else m.reactions[identity] = true;
  persist(); dbUpdateMsg(m); renderList(); play('pop');
}
function msgToText(m){
  const o=m.replyTo?msgById(m.replyTo):null;
  const q=m.replyTo?(o?`> в ответ на [${stamp(o.ts)}] ${P(o.author).name}: ${oneLine(o.body,80)||'[изображение]'}\n`:'> в ответ на удалённое сообщение\n'):'';
  return `[${stamp(m.ts)}] ${P(m.author).name}:\n${q}${m.body||''}${m.image?'\n[изображение'+(m.image.startsWith('http')?': '+m.image:'')+']':''}`;
}

/* ---------- ТЕМЫ: создание / правка / удаление ---------- */
function topicModal(existing){
  const t = existing || null;
  let cover = t ? t.cover : 'art:tea';
  let tab = cover.startsWith('art:')||!cover ? 'art' : (cover.startsWith('data:')?'upload':'url');
  const root = $('#modal-root');
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${t?'Изменить тему':'Новая фото-тема'}</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="field"><label>Название</label><input class="input" id="tm-title" maxlength="120" placeholder="Например: «Наша крыша на Васильевском»" value="${t?esc(t.title):''}"></div>
      <div class="field"><label>Описание сюжета</label><textarea class="textarea" id="tm-desc" rows="2" maxlength="400" placeholder="О чём эта переписка…">${t?esc(t.desc):''}</textarea></div>
      <label class="check-row"><input type="checkbox" id="tm-skip" ${t&&topicOpenAtStart(t)?'checked':''}> Открывать с начала (режим чтения)</label>
      <div class="d-note">Для новой темы галочка сразу открывает переписку; для существующей — только включает чтение с первого сообщения.</div>
      <div class="field"><label>Обложка</label>
        <div class="cover-preview" id="tm-preview">${coverHTML(cover)}</div>
        <div class="cover-tabs">
          <button data-tab="upload" class="${tab==='upload'?'on':''}">${icon('upload',14)} Загрузить</button>
          <button data-tab="url" class="${tab==='url'?'on':''}">${icon('link',14)} Ссылка</button>
          <button data-tab="art" class="${tab==='art'?'on':''}">${icon('spark',14)} Обложки</button>
        </div>
        <div id="tm-tab"></div>
      </div>
    </div>
    <div class="dlg-foot">
      <button class="btn btn-soft" data-close>Отмена</button>
      <button class="btn btn-primary" id="tm-save">${icon('check',16)} ${t?'Сохранить':'Создать и открыть'}</button>
    </div>
  </div></div>`;
  const preview = ()=>{ $('#tm-preview').innerHTML = coverHTML(cover); };
  const renderTab = ()=>{
    root.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on', b.dataset.tab===tab));
    const box = $('#tm-tab');
    if(tab==='upload'){
      box.innerHTML = `<div class="dropzone" id="tm-drop">${icon('upload',20)}<br>Выберите фото с устройства<br><small style="color:var(--ink3)">сожмём аккуратно, чтобы влезло в хранилище</small></div>`;
      $('#tm-drop').addEventListener('click', ()=>pickFile('image/*', async f=>{
        try{
          if(window.StorageGuard && !(await StorageGuard.ensure(0))) return;
          const raw = await fileToDataURL(f, 1400, .85);
          cover = window.Media ? await Media.storeDataUrl(raw, {name:f.name, type:f.type}) : raw;
          preview(); play('pop');
        }
        catch(e){ if(window.StorageGuard) StorageGuard.fail('media'); else toast('Не удалось прочитать файл.',{icon:'image'}); }
      }));
    } else if(tab==='url'){
      box.innerHTML = `<input class="input" id="tm-url" placeholder="https://… прямая ссылка на картинку" value="${cover.startsWith('http')?esc(cover):''}">
        <div class="d-note">Подойдёт прямая ссылка на файл (оканчивается на .jpg / .png / …). Если картинка не загрузится — покажем рисованную обложку.</div>`;
      const inp = $('#tm-url');
      inp.addEventListener('input', debounce(()=>{ const v = inp.value.trim(); if(/^https?:\/\//.test(v)){ cover = v; preview(); } }, 350));
    } else {
      box.innerHTML = `<div class="art-grid">${ART_KEYS.map(k=>`<button class="art-thumb ${cover==='art:'+k?'on':''}" data-art="${esc(k)}" title="Обложка «${k}»">${ART[k]}</button>`).join('')}</div>`;
      box.querySelectorAll('[data-art]').forEach(b=>b.addEventListener('click', ()=>{
        cover = 'art:'+b.dataset.art; preview(); play('ui');
        box.querySelectorAll('.art-thumb').forEach(x=>x.classList.toggle('on', x===b));
      }));
    }
  };
  root.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click', ()=>{ tab = b.dataset.tab; renderTab(); }));
  renderTab();
  const close = ()=>closeModal();
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', close));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
  $('#tm-save').addEventListener('click', ()=>{
    const title = $('#tm-title').value.trim();
    if(!title){ const i = $('#tm-title'); i.classList.add('err'); i.focus(); setTimeout(()=>i.classList.remove('err'),400); play('error'); return; }
    const desc = $('#tm-desc').value.trim();
    const atStart = !!($('#tm-skip') && $('#tm-skip').checked);
    if(t){
      t.title = title; t.desc = desc; t.cover = cover;
      setTopicOpenAtStart(t, atStart);
      if(atStart && t.stage==='idea') t.stage='fic';
      persist(); dbUpdateTopic(t); closeModal(); play('success');
      if(ui.view==='thread' && ui.topicId===t.id) renderThread(); else renderGrid();
      toast('Тема обновлена',{icon:'check'});
    } else {
      const skip = atStart;
      const nt = { id:uuid(), title, desc, cover, sort:(state.topics.reduce((m,x)=>Math.max(m,x.sort??0),-1)+1), createdAt:Date.now(), stage:skip?'fic':'idea', canon:skip?{openAtStart:true}:{}, notes:[] };
      state.topics.push(nt); persist(); dbInsertTopic(nt);
      closeModal(); play('success');
      if(skip){
        openTopic(nt.id);
        toast('Тема создана — напишите первое сообщение',{icon:'spark'});
      } else {
        ui.topicId = nt.id;
        openIdeaBoard();
        toast('Тема создана — накидай идеи на доске',{icon:'edit',dur:5000});
      }
    }
  });
  setTimeout(()=>$('#tm-title').focus(), 60);
}
function deleteTopic(id){
  const t = topicById(id); if(!t) return;
  if(t.bot){ toast('Рабочий чат нельзя удалить — он нужен для стикеров.',{icon:'info'}); return; }
  const msgs = state.messages.filter(m=>m.topicId===id);
  if(ui.view==='thread' && ui.topicId===id) goGallery();
  state.topics = state.topics.filter(x=>x.id!==id);
  state.messages = state.messages.filter(m=>m.topicId!==id);
  persist(); dbDeleteTopic(id);
  if(typeof queueMediaCleanup==='function') queueMediaCleanup(msgs, [t]);
  renderGrid();
  undoToast(`Тема «${t.title}» удалена (${msgs.length} сообщ.)`, ()=>{
    state.topics.push(t); state.messages.push(...msgs);
    persist(); dbInsertTopic(t); dbInsertMsgs(msgs);
    renderGrid(); toast('Тема возвращена вместе с перепиской',{icon:'check'});
  });
}
function moveTopic(id, dir){
  const arr = state.topics.slice().sort((a,b)=>(a.sort??0)-(b.sort??0));
  const i = arr.findIndex(t=>t.id===id), j = i+dir;
  if(i<0 || j<0 || j>=arr.length) return;
  [arr[i],arr[j]] = [arr[j],arr[i]];
  arr.forEach((t,k)=>t.sort=k);
  state.topics = arr;
  persist(); dbUpsertTopics(arr); renderGrid(); play('ui');
}

/* ---------- меню ---------- */
function closeMenu(){ $('#menu-root').innerHTML = ''; }
function openMenu(anchor, items){
  closeMenu();
  const r = anchor.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'menu';
  el.innerHTML = items.map((it,i)=> it==='-' ? '<hr>' :
    `<button data-mi="${esc(i)}" class="${it.danger?'danger':''}">${icon(it.icon||'spark',16)} ${esc(it.label)}</button>`).join('');
  $('#menu-root').appendChild(el);
  const mw = 230, mh = el.offsetHeight;
  let x = Math.min(Math.max(8, r.right-mw), window.innerWidth-mw-8);
  let y = r.bottom+6; if(y+mh > window.innerHeight-8) y = Math.max(8, r.top-mh-6);
  el.style.left = x+'px'; el.style.top = y+'px';
  el.querySelectorAll('[data-mi]').forEach(b=>b.addEventListener('click', ()=>{
    const it = items[+b.dataset.mi]; closeMenu(); it.fn && it.fn();
  }));
  setTimeout(()=>{
    const off = e=>{ if(!el.contains(e.target)){ closeMenu(); document.removeEventListener('pointerdown', off); } };
    document.addEventListener('pointerdown', off);
  },0);
}
function topicMenuItems(t, anchor){
  const items = [
    {icon:'chat', label:'Открыть переписку', fn:()=>openTopic(t.id,{thread:true})},
    {icon:'edit', label:'О теме', fn:()=>topicModal(t)},
    {icon:'download', label:'Экспорт', fn:()=>openExportSheet(t)}
  ];
  if(ui.view==='gallery' && ui.sort==='manual' && !ui.q){
    items.push('-', {icon:'up', label:'Выше в альбоме', fn:()=>moveTopic(t.id,-1)},
                  {icon:'down', label:'Ниже в альбоме', fn:()=>moveTopic(t.id,1)});
  }
  items.push('-', t.status==='archived'
    ? {icon:'unlock',label:'Вернуть в работу',fn:()=>reopenTopic(t.id)}
    : {icon:'lock',label:'Закрыть диалог → в архив',fn:()=>closeTopic(t.id)});
  items.push('-', {icon:'trash', label:'Удалить тему', danger:true, fn:()=>deleteTopic(t.id)});
  openMenu(anchor, items);
}

/* ---------- модалки: общее ---------- */
function closeModal(){ $('#modal-root').innerHTML = ''; }
function confirmModal({title, text, okLabel='Подтвердить', danger=false, extraLabel=null, onOk, onExtra, onCancel}){
  const root = $('#modal-root');
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body"><p style="color:var(--ink2);font-weight:600">${esc(text)}</p></div>
    <div class="dlg-foot">
      <button class="btn btn-soft" data-close>Отмена</button>
      ${extraLabel?`<button class="btn btn-soft" id="cf-extra">${esc(extraLabel)}</button>`:''}
      <button class="btn ${danger?'btn-danger':'btn-primary'}" id="cf-ok">${esc(okLabel)}</button>
    </div>
  </div></div>`;
  const cancel = ()=>{ closeModal(); onCancel && onCancel(); };
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', cancel));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) cancel(); });
  $('#cf-ok').addEventListener('click', ()=>{ closeModal(); onOk && onOk(); });
  if(extraLabel) $('#cf-extra').addEventListener('click', ()=>{ closeModal(); onExtra && onExtra(); });
}

/* ---------- выбор «кто я» ---------- */
function identityModal(intro=false){
  const root = $('#modal-root');
  const card = k => { const p = P(k); return `<button class="id-card" style="${cvars(p.color)}" data-pick="${esc(k)}">
    <span class="ava" style="${cvars(p.color)}">${esc(p.emoji)}</span>${esc(p.name)}<small style="font-weight:700;font-size:12px;opacity:.8">это я на этом устройстве</small></button>`; };
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true">
    <div class="dlg-head">${LOGO}<h3>${intro?'Чай на двоих':'Кто пишет?'}</h3>${intro?'':'<button class="icon-btn" data-close>'+icon('x',18)+'</button>'}</div>
    <div class="dlg-body">
      <p style="color:var(--ink2);font-weight:600">${intro?'Архив переписок под фотографиями: тексты без лимитов, правки, экспорт. Выберите, от чьего лица вы пишете:':'Сообщения будут подписаны этим именем. Переключиться можно в любой момент.'}</p>
      <div class="id-cards">${card('a')}${card('b')}</div>
      <div class="d-note">Выбор хранится только на этом устройстве — подруга откроет ссылку и выберет себя. Имена и аватарки настраиваются в ${icon('sliders',13)} настройках.</div>
      ${intro?`<div class="d-note warn">Сейчас архив живёт в этом браузере. Чтобы он стал общим и обновлялся у обеих мгновенно — подключите Supabase в настройках: две строки, SQL-скрипт уже внутри.</div>`:''}
    </div>
    ${intro?`<div class="dlg-foot"><button class="btn btn-soft" data-close>Просто посмотреть</button></div>`:''}
  </div></div>`;
  const close = ()=>{ if(!identity){ identity='a'; LS.set(K.id, identity); } closeModal(); renderHeader(); if(ui.view==='thread'){ renderList(); renderComposer(); } };
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', close));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
  root.querySelectorAll('[data-pick]').forEach(b=>b.addEventListener('click', ()=>{
    setIdentity(b.dataset.pick); closeModal();
    toast(`Привет, ${P(identity).name}! Пишете от её лица ☕`,{icon:'spark'}); play('success');
  }));
}
function setIdentity(k){
  identity = k; LS.set(K.id, k);
  renderHeader();
  if(ui.view==='thread'){ renderList(); renderComposer(); renderFriendPresence(); }
  if(cloud.channel && cloud.subscribed) cloud.channel.track({who:identity, device:deviceId, at:Date.now()});
}

/* ---------- ЛАЙТБОКС с листанием ---------- */
let lbList=[], lbIdx=0, lbZoom=1, lbPanX=0, lbPanY=0;
function lbItems(){
  if(ui.view==='thread'&&ui.topicId){
    return topicMsgs(ui.topicId).filter(m=>!m.sticker && msgImages(m).some(src=>!isFileAtt(src)))
      .flatMap(m=>msgImages(m).filter(src=>!isFileAtt(src)).map(src=>({id:m.id,src,cap:`${P(m.author).name} · ${stamp(m.ts)}`})));
  }
  return [];
}
function lbNav(d){ if(lbList.length<2) return; lbIdx=(lbIdx+d+lbList.length)%lbList.length; renderLightbox(); play('ui'); }
function renderLightbox(){
  const root=$('#lightbox-root'); const it=lbList[lbIdx]; if(!it){ root.innerHTML=''; return; }
  const isArt=it.src.startsWith('art:');
  lbZoom=1; lbPanX=0; lbPanY=0;
  root.innerHTML=`<div class="lightbox" id="lb">
    <div class="lb-top">
      <span class="lb-counter">${lbIdx+1} / ${lbList.length}</span>
      <button class="lb-close" id="lb-x" title="Закрыть (Esc)" aria-label="Закрыть">${icon('x',22)}</button>
    </div>
    ${lbList.length>1?`<button class="lb-nav prev" id="lb-prev" title="Предыдущее (←)">${icon('back',24)}</button><button class="lb-nav next" id="lb-next" title="Следующее (→)">${icon('back',24)}</button>`:''}
    <div class="lb-stage" id="lb-stage">${isArt?artHTML(it.src.slice(4)):`<img src="${esc(window.Media ? Media.src(it.src) : it.src)}" alt="">`}</div>
    <div class="lb-bar"><span class="lb-cap">${esc(it.cap||'')}</span>
      ${it.id?`<button class="btn btn-soft btn-sm" id="lb-go">${icon('chat',15)} К сообщению</button>`:''}
      <button class="btn btn-soft btn-sm" id="lb-dl">${icon('download',15)} Скачать</button></div>
  </div>`;
  const close=()=>{ root.innerHTML=''; lbZoom=1; lbPanX=0; lbPanY=0; };
  const doClose=(e)=>{ e.stopPropagation(); close(); };
  const doDl=async(e)=>{
    e.stopPropagation(); const src=it.src;
    if(isArt){ downloadBlob(new Blob([ART[src.slice(4)]],{type:'image/svg+xml'}),'oblozhka.svg'); return; }
    if(window.Media && (Media.isRef(src) || Media.isCloudRef(src) || /^https?:/i.test(src))){
      const blob = await Media.getBlob(src); if(blob){ downloadBlob(blob,'photo.jpg'); return; }
    }
    if(src.startsWith('data:')){ const a=document.createElement('a'); a.href=src; a.download='photo.jpg'; document.body.appendChild(a); a.click(); a.remove(); }
    else window.open(src,'_blank','noopener');
  };
  const media=()=>$('#lb-stage') ? $('#lb-stage').querySelector('img, .art') : null;
  const applyZoom=()=>{ const m=media(); if(!m) return; m.style.transformOrigin='center center'; m.style.transform = lbZoom===1 ? '' : `translate(${lbPanX}px, ${lbPanY}px) scale(${lbZoom})`; };
  $('#lb').addEventListener('click',e=>{ if(e.target.id==='lb') close(); });
  $('#lb-x').addEventListener('click',doClose);
  $('#lb-dl').addEventListener('click',doDl);
  const doGo=(e)=>{ e.stopPropagation(); close(); if(ui.reader){ ui.reader=false; renderThread(false); } if(it.id) jumpToMsg(it.id); };
  if($('#lb-go')){ $('#lb-go').addEventListener('click',doGo); $('#lb-go').addEventListener('pointerup',doGo); }
  const pv=$('#lb-prev'), nx=$('#lb-next');
  if(pv) pv.addEventListener('click',e=>{ e.stopPropagation(); lbNav(-1); });
  if(nx) nx.addEventListener('click',e=>{ e.stopPropagation(); lbNav(1); });
  $('#lb').addEventListener('pointerup',e=>{ if(e.target.id==='lb') close(); });
  $('#lb-x').addEventListener('pointerup',doClose);
  $('#lb-dl').addEventListener('pointerup',doDl);
  if(pv) pv.addEventListener('pointerup',e=>{ e.stopPropagation(); lbNav(-1); });
  if(nx) nx.addEventListener('pointerup',e=>{ e.stopPropagation(); lbNav(1); });
  const stage=$('#lb-stage');
  const pointers=new Map();
  let pinchStart=null, dragStart=null, lastTap=0, lastTapX=0, lastTapY=0, moved=false;
  const dist=(a,b)=>Math.hypot(a.x-b.x, a.y-b.y);
  stage.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse' && e.button!==0) return;
    if(stage.setPointerCapture) try{ stage.setPointerCapture(e.pointerId); }catch(_){}
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      const [a,b]=[...pointers.values()];
      pinchStart={d:Math.max(1,dist(a,b)), zoom:lbZoom};
      dragStart=null; moved=false;
    } else if(pointers.size===1){
      dragStart={x:e.clientX,y:e.clientY, panX:lbPanX, panY:lbPanY};
      moved=false;
    }
  });
  stage.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2 && pinchStart){
      const [a,b]=[...pointers.values()];
      lbZoom=Math.max(1,Math.min(4, pinchStart.zoom * dist(a,b)/pinchStart.d));
      if(lbZoom===1){ lbPanX=0; lbPanY=0; }
      applyZoom(); moved=true; e.preventDefault();
    } else if(pointers.size===1 && dragStart){
      const dx=e.clientX-dragStart.x, dy=e.clientY-dragStart.y;
      if(Math.abs(dx)>6 || Math.abs(dy)>6) moved=true;
      if(lbZoom>1){ lbPanX=dragStart.panX+dx; lbPanY=dragStart.panY+dy; applyZoom(); e.preventDefault(); }
    }
  });
  const endPointer=e=>{
    if(!pointers.has(e.pointerId)) return;
    const wasPinch=pointers.size===2;
    pointers.delete(e.pointerId);
    if(wasPinch){ pinchStart=null; dragStart=null; if(lbZoom<=1){ lbZoom=1; lbPanX=0; lbPanY=0; applyZoom(); } return; }
    if(!dragStart) return;
    const dx=e.clientX-dragStart.x, dy=e.clientY-dragStart.y;
    const wasZoomed=lbZoom>1;
    dragStart=null;
    if(!moved){
      const now=Date.now();
      if(now-lastTap<320 && Math.hypot(e.clientX-lastTapX,e.clientY-lastTapY)<28){
        lbZoom = lbZoom>1 ? 1 : 2; lbPanX=0; lbPanY=0; applyZoom(); lastTap=0; play('ui');
        return;
      }
      lastTap=now; lastTapX=e.clientX; lastTapY=e.clientY;
    }
    if(!wasZoomed && Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)){ lbNav(dx<0?1:-1); return; }
    if(lbZoom<=1){ lbZoom=1; lbPanX=0; lbPanY=0; applyZoom(); }
  };
  stage.addEventListener('pointerup',endPointer);
  stage.addEventListener('pointercancel',e=>{ pointers.delete(e.pointerId); pinchStart=null; dragStart=null; });
  applyZoom();
}
function openLightbox(src, cap, msgId){
  lbList=lbItems();
  lbIdx = msgId ? lbList.findIndex(x=>x.id===msgId && x.src===src) : -1;
  if(lbIdx<0 && msgId) lbIdx=lbList.findIndex(x=>x.id===msgId);
  if(lbIdx<0) lbIdx=lbList.findIndex(x=>x.src===src);
  if(lbIdx<0){ lbList=[{id:msgId||null,src:src,cap:cap||''}]; lbIdx=0; }
  renderLightbox();
}

/* ---------- экспорт / импорт ---------- */
function downloadBlob(blob, name){
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = u; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(u), 1500);
}
const safeName = s => s.replace(/[\\/:*?"<>|]/g,'').trim().slice(0,60) || 'tema';
function topicTxt(id, onlyIds=null){
  const t = topicById(id); if(!t) return '';
  let mm = topicMsgs(id);
  /* Явный выбор пользователя уважаем, а полотно собираем только из самого текста. */
  if(onlyIds) mm = mm.filter(m=>onlyIds.includes(m.id));
  else mm = mm.filter(m=>!isAside(m));
  return `«${t.title}» — Чай на двоих\n${t.desc||''}\nЭкспорт: ${stamp(Date.now())}\n${'—'.repeat(40)}\n\n` +
    mm.map(m=>(onlyIds && isAside(m) ? '[мимо полотна] ' : '') + msgToText(m)).join('\n\n') + '\n';
}
function exportTopicTxt(id, onlyIds=null){
  const t = topicById(id); if(!t) return;
  downloadBlob(new Blob([topicTxt(id, onlyIds)],{type:'text/plain;charset=utf-8'}), safeName(t.title)+'.txt');
  toast('Переписка сохранена в .txt',{icon:'download'}); play('success');
}
async function exportTopicJson(id){
  const t = topicById(id); if(!t) return;
  let data = {app:'tea-for-two', version:1, exportedAt:Date.now(), profiles:state.profiles, topics:[t], messages:topicMsgs(id)};
  if(window.Media) data = await Media.inlineState(data);
  downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}), safeName(t.title)+'.json');
  toast('Тема сохранена в .json',{icon:'download'}); play('success');
}

function openExportSheet(t){
  if(!t) return;
  const root=$('#modal-root');
  root.innerHTML=`<div class="scrim" data-scrim><div class="dialog" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>${icon('download',18)} Экспорт темы</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body export-list">
      <button class="export-row" id="ex-txt"><b>TXT</b><span>Только текст переписки</span></button>
      <button class="export-row" id="ex-json"><b>JSON</b><span>С картинками и структурой</span></button>
    </div>
    <div class="dlg-foot"><button class="btn btn-soft" data-close>Закрыть</button></div>
  </div></div>`;
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
  const txt=root.querySelector('#ex-txt'); if(txt) txt.addEventListener('click',()=>{ closeModal(); exportTopicTxt(t.id); });
  const json=root.querySelector('#ex-json'); if(json) json.addEventListener('click',()=>{ closeModal(); exportTopicJson(t.id); });
}
async function exportAll(){
  let data = {app:'tea-for-two', version:1, exportedAt:Date.now(), profiles:state.profiles, settings:state.settings, topics:state.topics, messages:state.messages};
  if(window.Media) data = await Media.inlineState(data);
  const d = new Date(), p = n=>String(n).padStart(2,'0');
  const sizeMB = (new Blob([JSON.stringify(data)]).size / 1048576).toFixed(1);
  downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}), `tea-for-two-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}.json`);
  toast(`Полный бэкап: ${state.topics.length} тем, ${state.messages.length} сообщений, ${sizeMB} МБ`,{icon:'download',dur:6000}); play('success');
}
/* ---------- строгая проверка импортируемого JSON ---------- */
const IMPORT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMPORT_TOP_KEYS = new Set(['app','version','v','exportedAt','profiles','settings','topics','messages','type','title','desc','cover']);
const IMPORT_MAX = {topics:5000, messages:200000, title:300, desc:20000, body:500000, image:8*1024*1024, images:20, notes:500, chapters:500, canon:2000, pins:5000};
function importFail(msg){ const e = new Error(msg); e.importError = true; throw e; }
function importId(v, where, allowWork=false){
  if(typeof v !== 'string' || !(IMPORT_UUID.test(v) || (allowWork && v === 'work-bot'))) importFail(`${where}: неверный id`);
  return v;
}
function importStr(v, where, max, empty=true){
  if(v == null) v = '';
  if(typeof v !== 'string') importFail(`${where}: ожидается строка`);
  if(v.length > max) importFail(`${where}: слишком длинная строка`);
  if(!empty && !v.trim()) importFail(`${where}: пустое значение`);
  return v;
}
function importNum(v, where, min=0, max=Number.MAX_SAFE_INTEGER){
  if(typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) importFail(`${where}: неверное число`);
  return v;
}
function importMedia(v, where, max=IMPORT_MAX.image, allowAnyData=false){
  if(v == null || v === '') return '';
  if(typeof v !== 'string') importFail(`${where}: ожидается ссылка на картинку`);
  if(v.length > max + 1024) importFail(`${where}: картинка слишком большая`);
  if(v.startsWith('data:')){
    if(!allowAnyData && !/^data:image\//i.test(v)) importFail(`${where}: неизвестный формат data-URL`);
    if(v.length > max) importFail(`${where}: картинка больше лимита`);
    return v;
  }
  if(v.startsWith('art:')) return v;
  if(v.startsWith('idb:') || v.startsWith('sb:')){
    const key = v.slice(4);
    if(!key || key.length > 300 || !/^[a-z0-9._/-]+$/i.test(key)) importFail(`${where}: неверная ссылка на хранилище`);
    return v;
  }
  if(/^https?:\/\//i.test(v)) return v;
  if(v.startsWith('file:')){
    let f; try{ f = JSON.parse(v.slice(5)); }catch(e){ importFail(`${where}: повреждённое вложение`); }
    if(!f || typeof f !== 'object') importFail(`${where}: повреждённое вложение`);
    f.n = importStr(f.n, where+'.n', 200);
    f.t = importStr(f.t, where+'.t', 120);
    f.s = importNum(Number(f.s) || 0, where+'.s', 0, 50*1024*1024);
    f.d = importMedia(f.d, where+'.d', max, true);
    return 'file:' + JSON.stringify(f);
  }
  importFail(`${where}: неподдерживаемая ссылка на картинку`);
}
function importDeep(v, where, depth=0, budget={n:0}){
  if(++budget.n > 20000 || depth > 8) importFail(`${where}: слишком сложная структура`);
  if(v == null || typeof v === 'boolean' || typeof v === 'number'){
    if(typeof v === 'number' && !Number.isFinite(v)) importFail(`${where}: неверное число`);
    return v;
  }
  if(typeof v === 'string') return importStr(v, where, 500000);
  if(Array.isArray(v)){
    if(v.length > 2000) importFail(`${where}: слишком длинный массив`);
    return v.map((x,i)=>importDeep(x, `${where}[${i}]`, depth+1, budget));
  }
  if(typeof v === 'object'){
    const out = {};
    for(const k of Object.keys(v)){
      if(k === '__proto__' || k === 'constructor' || k === 'prototype') importFail(`${where}: недопустимый ключ`);
      out[k] = importDeep(v[k], `${where}.${k}`, depth+1, budget);
    }
    return out;
  }
  importFail(`${where}: недопустимый тип`);
}
function cleanImportNote(n, where){
  if(!n || typeof n !== 'object' || Array.isArray(n)) importFail(`${where}: ожидается объект карточки`);
  return {
    id: importId(n.id, where+'.id'),
    title: importStr(n.title, where+'.title', IMPORT_MAX.title),
    text: importStr(n.text, where+'.text', 50000),
    image: importMedia(n.image, where+'.image'),
    color: importStr(n.color, where+'.color', 30),
    shape: importStr(n.shape, where+'.shape', 30),
    ts: importNum(Number(n.ts) || Date.now(), where+'.ts')
  };
}
function cleanImportTopic(t, i){
  const where = `Тема #${i+1}`;
  if(!t || typeof t !== 'object' || Array.isArray(t)) importFail(`${where}: ожидается объект`);
  const id = importId(t.id, where+'.id', true);
  const notes = t.notes == null ? [] : t.notes;
  if(!Array.isArray(notes) || notes.length > IMPORT_MAX.notes) importFail(`${where}.notes: неверный массив`);
  const chapters = t.chapters == null ? [] : t.chapters;
  if(!Array.isArray(chapters) || chapters.length > IMPORT_MAX.chapters) importFail(`${where}.chapters: неверный массив`);
  return {
    id,
    title: importStr(t.title, where+'.title', IMPORT_MAX.title, false),
    desc: importStr(t.desc, where+'.desc', IMPORT_MAX.desc),
    cover: importMedia(t.cover, where+'.cover'),
    sort: t.sort == null ? i : importNum(Number(t.sort) || 0, where+'.sort', -1e9, 1e9),
    createdAt: importNum(Number(t.createdAt) || Date.now(), where+'.createdAt'),
    stage: ['idea','fic'].includes(t.stage) ? t.stage : 'idea',
    status: t.status === 'archived' ? 'archived' : 'active',
    closedAt: t.closedAt == null ? null : importNum(Number(t.closedAt), where+'.closedAt'),
    notes: notes.map((n,j)=>cleanImportNote(n, `${where}.notes[${j}]`)),
    chapters: importDeep(chapters, where+'.chapters'),
    pins: t.pins == null ? {} : importDeep(t.pins, where+'.pins'),
    canon: t.canon == null ? {} : importDeep(t.canon, where+'.canon'),
    ...(t.local ? {local:true} : {}),
    ...(t.bot ? {bot:true} : {})
  };
}
function cleanImportMessage(m, i){
  const where = `Сообщение #${i+1}`;
  if(!m || typeof m !== 'object' || Array.isArray(m)) importFail(`${where}: ожидается объект`);
  const id = importId(m.id, where+'.id');
  const topicId = importId(m.topicId, where+'.topicId', true);
  const author = m.author;
  if(author !== 'a' && author !== 'b' && author !== 'bot') importFail(`${where}.author: неизвестный автор`);
  const images = m.images == null ? null : m.images;
  if(images != null && (!Array.isArray(images) || images.length > IMPORT_MAX.images)) importFail(`${where}.images: неверный массив`);
  const reactions = m.reactions == null ? {} : m.reactions;
  if(!reactions || typeof reactions !== 'object' || Array.isArray(reactions)) importFail(`${where}.reactions: ожидается объект`);
  return {
    id, topicId, author,
    body: importStr(m.body, where+'.body', IMPORT_MAX.body),
    image: importMedia(m.image, where+'.image'),
    ...(images ? {images: images.map((x,j)=>importMedia(x, `${where}.images[${j}]`))} : {}),
    ts: importNum(Number(m.ts), where+'.ts'),
    editedAt: m.editedAt == null ? null : importNum(Number(m.editedAt), where+'.editedAt'),
    reactions: importDeep(reactions, where+'.reactions'),
    replyTo: m.replyTo == null ? null : importId(m.replyTo, where+'.replyTo'),
    ...(m.sticker ? {sticker:true} : {}),
    ...(m.vibe == null ? {} : {vibe: importDeep(m.vibe, where+'.vibe')})
  };
}
function validateImportData(data, mode='merge'){
  if(!data || typeof data !== 'object' || Array.isArray(data)) importFail('В файле нет JSON-объекта архива.');
  for(const k of Object.keys(data)) if(!IMPORT_TOP_KEYS.has(k)) importFail(`Неизвестное поле архива: ${k}`);
  if(!Array.isArray(data.topics) || !Array.isArray(data.messages)) importFail('В файле нет массивов topics и messages.');
  if(data.topics.length > IMPORT_MAX.topics) importFail('Слишком много тем в файле.');
  if(data.messages.length > IMPORT_MAX.messages) importFail('Слишком много сообщений в файле.');
  if(data.app != null && data.app !== 'tea-for-two') importFail('Это архив другого приложения.');
  if(data.version != null && (typeof data.version !== 'number' || data.version < 1 || data.version > 10)) importFail('Неподдерживаемая версия архива.');
  const topics = data.topics.map(cleanImportTopic);
  const tIds = new Set();
  for(const t of topics){ if(tIds.has(t.id)) importFail(`Повторяющийся id темы: ${t.id}`); tIds.add(t.id); }
  const messages = data.messages.map(cleanImportMessage);
  const mIds = new Set();
  for(const m of messages){ if(mIds.has(m.id)) importFail(`Повторяющийся id сообщения: ${m.id}`); mIds.add(m.id); }
  const allowedTopics = new Set([...state.topics.map(t=>t.id), ...topics.map(t=>t.id)]);
  for(const m of messages){
    if(!allowedTopics.has(m.topicId)) importFail(`Сообщение ${m.id} ссылается на неизвестную тему.`);
    if(mode === 'replace' && !topics.some(t=>t.id === m.topicId)) importFail(`В заменяющем архиве нет темы для сообщения ${m.id}.`);
  }
  let profiles = null;
  if(data.profiles != null){
    if(typeof data.profiles !== 'object' || Array.isArray(data.profiles)) importFail('profiles должен быть объектом.');
    profiles = {};
    for(const k of Object.keys(data.profiles)){
      if(!['a','b','bot'].includes(k)) importFail(`Неизвестный профиль: ${k}`);
      const p = data.profiles[k];
      if(!p || typeof p !== 'object' || Array.isArray(p)) importFail(`Профиль ${k} повреждён.`);
      profiles[k] = {
        name: importStr(p.name, `profiles.${k}.name`, 40, false),
        emoji: importStr(p.emoji, `profiles.${k}.emoji`, 16),
        color: Object.prototype.hasOwnProperty.call(COLORS, p.color) ? p.color : 'rose'
      };
    }
  }
  return {app:'tea-for-two', version:1, exportedAt:Number(data.exportedAt) || Date.now(), profiles, topics, messages};
}
function importAllFile(){
  pickFile('.json,application/json', f=>{
    const rd = new FileReader();
    rd.onload = ()=>{
      let data; try{ data = JSON.parse(rd.result); }catch(e){ toast('Файл не похож на JSON-архив.',{icon:'x'}); play('error'); return; }
      try{ validateImportData(data, 'merge'); }
      catch(e){ toast('Импорт отклонён: ' + (e.message || 'неверная структура файла'), {icon:'x',dur:8000}); play('error'); return; }
      const sizeMB = (f.size / 1048576).toFixed(1);
      const exportedAt = data.exportedAt ? stamp(data.exportedAt) : 'неизвестно';
      const root = $('#modal-root');
      root.innerHTML = `<div class="scrim" data-scrim><div class="dialog wide"><div class="dlg-head"><h3>${icon('upload',18)} Импорт архива</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
        <div class="dlg-body">
          <div class="import-meta">
            <div><b>Файл:</b> ${esc(f.name)}</div>
            <div><b>Размер:</b> ${sizeMB} МБ</div>
            <div><b>Создан:</b> ${exportedAt}</div>
            <div><b>Тем:</b> ${data.topics.length}</div>
            <div><b>Сообщений:</b> ${data.messages.length}</div>
            <div><b>Профили:</b> ${data.profiles?Object.keys(data.profiles).length:0}</div>
          </div>
          <div class="d-note warn" style="margin-top:12px">Твой текущий архив: ${state.topics.length} тем, ${state.messages.length} сообщений. Выбери, что сделать.</div>
        </div>
        <div class="dlg-foot">
          <button class="btn btn-soft" data-close>Отмена</button>
          <button class="btn btn-soft" id="imp-merge">${icon('plus',14)} Добавить к текущему</button>
          <button class="btn btn-danger" id="imp-replace">${icon('refresh',14)} Заменить текущий</button>
        </div></div></div>`;
      root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
      root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
      $('#imp-merge').addEventListener('click',()=>{ closeModal(); applyImport(data,'merge'); });
      $('#imp-replace').addEventListener('click',()=>{ closeModal(); applyImport(data,'replace'); });
    };
    rd.readAsText(f);
  });
}
async function applyImport(data, mode){
  let clean;
  try{ clean = validateImportData(data, mode); }
  catch(e){ toast('Импорт отклонён: ' + (e.message || 'неверная структура файла'), {icon:'x',dur:8000}); play('error'); return; }
  const bytes = new Blob([JSON.stringify(clean)]).size;
  if(window.StorageGuard && !(await StorageGuard.ensure(bytes))) return;
  let addT=[], addM=[];
  const oldTopics = state.topics.slice(), oldMessages = state.messages.slice(), oldProfiles = state.profiles;
  if(mode==='replace'){
    addT=clean.topics; addM=clean.messages;
    state.topics = clean.topics; state.messages = clean.messages;
    if(clean.profiles) state.profiles = clean.profiles;
  } else {
    const tIds = new Set(state.topics.map(t=>t.id));
    clean.topics.forEach(t=>{ if(!tIds.has(t.id)){ state.topics.push(t); addT.push(t); } });
    const mIds = new Set(state.messages.map(m=>m.id));
    clean.messages.forEach(m=>{ if(!mIds.has(m.id)){ state.messages.push(m); addM.push(m); } });
  }
  state.topics.forEach((t,i)=>{ if(t.sort==null) t.sort=i; });
  try{
    if(window.Media) await Media.migrateState(state);
    if(!persist()) throw new Error('quota');
  }catch(e){
    state.topics = oldTopics; state.messages = oldMessages; state.profiles = oldProfiles;
    if(window.StorageGuard) StorageGuard.fail('localStorage');
    else toast('Не хватило места — импорт отменён, старый архив сохранён.', {icon:'warning',dur:8000});
    return;
  }
  if(cloud.client){ dbUpsertProfiles(); if(addT.length) dbUpsertTopics(addT); if(addM.length) dbInsertMsgs(addM); }
  if(ui.view==='thread' && !topicById(ui.topicId)) goGallery(); else if(ui.view==='thread') renderThread(); else renderGallery();
  toast(`Импортировано: ${clean.topics.length} тем, ${clean.messages.length} сообщений`,{icon:'check'}); play('success');
}
function wipeAll(){
  confirmModal({
    title:'Стереть весь архив?',
    text:`Тем: ${state.topics.length}, сообщений: ${state.messages.length}. После удаления будет 8 секунд, чтобы передумать и вернуть всё.`,
    okLabel:'Стереть', danger:true,
    onOk:()=>{
      const backup = {topics:state.topics, messages:state.messages};
      const ids = state.topics.map(t=>t.id);
      state.topics = []; state.messages = [];
      persist(); ids.forEach(dbDeleteTopic);
      if(typeof queueMediaCleanup==='function') queueMediaCleanup(backup.messages, backup.topics);
      if(ui.view==='thread') goGallery(); else renderGallery();
      undoToast('Архив стёрт', ()=>{
        state.topics = backup.topics; state.messages = backup.messages;
        persist(); dbUpsertTopics(backup.topics); dbInsertMsgs(backup.messages);
        renderGallery(); toast('Архив восстановлен целиком',{icon:'check'});
      });
    }
  });
}

/* ---------- ВК-парсер ---------- */
const MONTHS = {янв:0,фев:1,мар:2,апр:3,май:4,мая:4,июн:5,июл:6,авг:7,сен:8,окт:9,ноя:10,дек:11};
function vkHeader(line, known){
  let m;
  // «Полина, 12 мая 2024 в 18:32:»
  m = line.match(/^(.{1,40}?),\s*(\d{1,2})\s+([а-яё]+)\.?\s+(\d{4})\s*(?:г\.?)?\s*(?:в|at)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*:?\s*$/i);
  if(m){ const mo = MONTHS[m[3].toLowerCase().slice(0,3)];
    if(mo!=null) return {name:m[1].trim(), ts:new Date(+m[4],mo,+m[2],+m[5],+m[6],+(m[7]||0)).getTime(), rest:''}; }
  // «12 мая 2024 в 18:32 | Полина»
  m = line.match(/^(\d{1,2})\s+([а-яё]+)\.?\s+(\d{4})\s*(?:г\.?)?\s*(?:в)?\s*(\d{1,2}):(\d{2})\s*[|·—–-]\s*(.{1,40})$/i);
  if(m){ const mo = MONTHS[m[2].toLowerCase().slice(0,3)];
    if(mo!=null) return {name:m[6].trim().replace(/:\s*$/,''), ts:new Date(+m[3],mo,+m[1],+m[4],+m[5]).getTime(), rest:''}; }
  // «[12.05.2024 18:32] Имя: текст» / «12.05.2024, 18:32 — Имя: текст»
  m = line.match(/^\[?(\d{1,2})[./](\d{1,2})[./](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\]?\s*(?:[—–-]\s*)?(.{1,40}?)\s*:\s*(.*)$/);
  if(m){ let y = +m[3]; if(y<100) y += 2000;
    return {name:m[7].trim(), ts:new Date(y,+m[2]-1,+m[1],+m[4],+m[5],+(m[6]||0)).getTime(), rest:m[8]||''}; }
  // «Имя (18:32): текст»
  m = line.match(/^(.{1,40}?)\s*\((\d{1,2}):(\d{2})(?::(\d{2}))?\)\s*:\s*(.*)$/);
  if(m){ const d = new Date(); d.setHours(+m[2],+m[3],+(m[4]||0),0);
    return {name:m[1].trim(), ts:d.getTime(), rest:m[5]||''}; }
  // «Имя: текст» — только для уже известных имён
  m = line.match(/^(.{1,24}?):\s+(.+)$/);
  if(m){ const nm = m[1].trim();
    if(nm.split(/\s+/).length<=3 && known.has(nm.toLowerCase())) return {name:nm, ts:null, rest:m[2]}; }
  return null;
}
function parseVK(text){
  const known = new Set([P('a').name.toLowerCase(), P('b').name.toLowerCase()]);
  const lines = text.replace(/\r/g,'').split('\n');
  const out = []; let cur = null;
  const flush = ()=>{ if(cur){ const body = cur.lines.join('\n').trim(); if(body) out.push({name:cur.name, ts:cur.ts, body}); cur = null; } };
  for(const line of lines){
    const h = vkHeader(line.trim(), known);
    if(h){ flush(); known.add(h.name.toLowerCase()); cur = {name:h.name, ts:h.ts, lines:h.rest?[h.rest]:[]}; }
    else if(cur) cur.lines.push(line);
  }
  flush();
  const names = {};
  out.forEach(m=>names[m.name]=(names[m.name]||0)+1);
  return {messages:out, names};
}
function looksLikeVK(text){
  const lines = text.replace(/\r/g,'').split('\n').slice(0,400);
  let hits = 0;
  const known = new Set([P('a').name.toLowerCase(), P('b').name.toLowerCase()]);
  for(const l of lines){ const t = l.trim();
    if(/,.\d{1,2}\s+[а-яё]+\s+\d{4}/i.test(t) || /^\[?\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}/.test(t) || /^.{1,40}\(\d{1,2}:\d{2}\)\s*:/.test(t)) hits++;
    if(hits>=3) return true;
  }
  return false;
}
function importModal(prefill=''){
  const root = $('#modal-root');
  const mapping = {};
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog wide" role="dialog" aria-modal="true">
    <div class="dlg-head"><h3>Импорт переписки из ВК</h3><button class="icon-btn" data-close>${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="fmt-hint">Понимаю форматы:<br>Полина, 12 мая 2024 в 18:32:<br>[12.05.2024 18:32] Стас: текст…<br>12.05.2024, 18:32 — Полина: текст…<br>Стас (18:32): текст…</div>
      <textarea class="textarea thin-scroll" id="imp-ta" rows="9" placeholder="Вставьте сюда кусок старой переписки — хоть на сто тысяч знаков…">${esc(prefill)}</textarea>
      <div id="imp-preview"></div>
      <label class="check-row"><input type="checkbox" id="imp-dates" checked> Сохранять исходные даты и время</label>
    </div>
    <div class="dlg-foot">
      <button class="btn btn-soft" data-close>Отмена</button>
      <button class="btn btn-primary" id="imp-run" disabled>${icon('upload',16)} Импортировать</button>
    </div>
  </div></div>`;
  const close = ()=>closeModal();
  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', close));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
  let parsed = {messages:[], names:{}};
  const guess = name => {
    const n = name.toLowerCase();
    if(n.includes(P('a').name.toLowerCase()) || P('a').name.toLowerCase().includes(n)) return 'a';
    if(n.includes(P('b').name.toLowerCase()) || P('b').name.toLowerCase().includes(n)) return 'b';
    return null;
  };
  const refresh = ()=>{
    parsed = parseVK($('#imp-ta').value);
    const box = $('#imp-preview');
    const names = Object.keys(parsed.names);
    if(!parsed.messages.length){
      box.innerHTML = $('#imp-ta').value.trim()
        ? `<div class="import-meta">Заголовков не нашёл — вставленный текст станет одним сообщением от вашего лица.</div>` : '';
      $('#imp-run').disabled = !$('#imp-ta').value.trim();
      $('#imp-run').innerHTML = icon('upload',16)+' Импортировать';
      return;
    }
    const dates = parsed.messages.filter(m=>m.ts).map(m=>m.ts);
    const range = dates.length ? `${stamp(Math.min(...dates))} — ${stamp(Math.max(...dates))}` : 'без дат';
    const namesKey = names.join('|');
    if(names.length===2){ const g0 = guess(names[0]), g1 = guess(names[1]);
      if(g0 && !g1) mapping[names[1]] = g0==='a'?'b':'a';
      if(g1 && !g0) mapping[names[0]] = g1==='a'?'b':'a'; }
    names.forEach(n=>{ if(mapping[n]==null) mapping[n] = guess(n)||'a'; });
    box.innerHTML = `<div class="import-meta">${fmt(parsed.messages.length)} сообщений · ${names.length} имён · ${range}</div>` +
      names.map(n=>`<div class="map-row"><span class="nm">${esc(n)} <small>· ${parsed.names[n]} сообщ.</small></span>
        <select class="select" data-map="${esc(n)}">
          <option value="a" ${mapping[n]==='a'?'selected':''}>${esc(P('a').emoji)} ${esc(P('a').name)}</option>
          <option value="b" ${mapping[n]==='b'?'selected':''}>${esc(P('b').emoji)} ${esc(P('b').name)}</option>
          <option value="skip" ${mapping[n]==='skip'?'selected':''}>— пропустить —</option>
        </select></div>`).join('');
    box.querySelectorAll('[data-map]').forEach(s=>s.addEventListener('change', ()=>{ mapping[s.dataset.map] = s.value; }));
    const willCount = parsed.messages.filter(m=>mapping[m.name]!=='skip').length;
    $('#imp-run').disabled = !willCount;
    $('#imp-run').innerHTML = icon('upload',16)+` Импортировать ${fmt(willCount)}`;
  };
  $('#imp-ta').addEventListener('input', debounce(refresh, 250));
  $('#imp-run').addEventListener('click', ()=>{
    const keepDates = $('#imp-dates').checked;
    const nowSeq = Date.now();
    let carry = null, added = [];
    if(parsed.messages.length){
      parsed.messages.forEach((pm,i)=>{
        const who = mapping[pm.name]; if(who==='skip') return;
        let ts;
        if(keepDates){ ts = pm.ts ?? (carry!=null ? carry+1000 : nowSeq+i); carry = ts; }
        else ts = nowSeq + i;
        added.push({id:uuid(), topicId:ui.topicId, author:who, body:pm.body, image:'', ts, editedAt:null, reactions:{}});
      });
    } else {
      const body = $('#imp-ta').value.trim(); if(!body) return;
      added.push({id:uuid(), topicId:ui.topicId, author:identity||'a', body, image:'', ts:nowSeq, editedAt:null, reactions:{}});
    }
    state.messages.push(...added);
    persist(); dbInsertMsgs(added);
    closeModal(); renderList(true); play('success');
    toast(`Импортировано сообщений: ${added.length}`,{icon:'check', dur:5000});
  });
  refresh();
  setTimeout(()=>$('#imp-ta').focus(), 60);
}

/* ---------- НАСТРОЙКИ (дравер) ---------- */
const SQL = `-- один раз в Supabase → SQL Editor
create table if not exists public.profiles (id text primary key, name text not null, emoji text, color text);
create table if not exists public.topics (
  id uuid primary key, title text not null, description text default '', cover text default '',
  sort int default 0, created_at timestamptz default now(),
  status text default 'active', closed_at bigint, chapters jsonb default '[]'::jsonb, pins jsonb default '{}'::jsonb
);
create table if not exists public.messages (
  id uuid primary key, topic_id uuid references public.topics(id) on delete cascade,
  author text not null, body text default '', image text default '',
  ts bigint not null, edited_at bigint, reactions jsonb default '{}'::jsonb, reply_to uuid
);
alter table public.profiles enable row level security;
alter table public.topics enable row level security;
alter table public.messages enable row level security;
drop policy if exists "duo profiles" on public.profiles;
drop policy if exists "duo topics" on public.topics;
drop policy if exists "duo messages" on public.messages;
create policy "duo profiles" on public.profiles for all to authenticated
  using (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "duo topics" on public.topics for all to authenticated
  using (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "duo messages" on public.messages for all to authenticated
  using (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (auth.jwt() ->> 'email' in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
alter table public.messages add column if not exists reply_to uuid;
alter table public.messages add column if not exists frozen jsonb;
insert into storage.buckets (id, name, public) values ('tea-media','tea-media',false)
  on conflict (id) do update set public=false;
drop policy if exists "tea media read" on storage.objects;
drop policy if exists "tea media write" on storage.objects;
drop policy if exists "tea media update" on storage.objects;
drop policy if exists "tea media delete" on storage.objects;
create policy "tea media read" on storage.objects for select to authenticated
  using (bucket_id='tea-media' and (auth.jwt() ->> 'email') in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "tea media write" on storage.objects for insert to authenticated
  with check (bucket_id='tea-media' and (auth.jwt() ->> 'email') in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "tea media update" on storage.objects for update to authenticated
  using (bucket_id='tea-media' and (auth.jwt() ->> 'email') in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'))
  with check (bucket_id='tea-media' and (auth.jwt() ->> 'email') in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
create policy "tea media delete" on storage.objects for delete to authenticated
  using (bucket_id='tea-media' and (auth.jwt() ->> 'email') in ('mukuro.ananas69.96@gmail.com','wonho21seventeen@gmail.com'));
alter table public.topics add column if not exists status text default 'active';
alter table public.topics add column if not exists closed_at bigint;
alter table public.topics add column if not exists chapters jsonb default '[]'::jsonb;
  alter table public.topics add column if not exists pins jsonb default '{}'::jsonb;
  alter table public.topics add column if not exists notes jsonb default '[]'::jsonb;
  alter table public.topics add column if not exists stage text default 'idea';
  alter table public.topics add column if not exists canon jsonb default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='profiles') then alter publication supabase_realtime add table public.profiles; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='topics') then alter publication supabase_realtime add table public.topics; end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then alter publication supabase_realtime add table public.messages; end if;
end $$;`;

function syncDrawerViewport(){
  const d=$('#drawer'); if(!d) return;
  const vv=window.visualViewport;
  d.style.height = (vv && d.classList.contains('show')) ? Math.round(vv.height)+'px' : '';
}
function openDrawer(){ renderDrawer(); $('#drawer').classList.add('show'); $('#drawer-scrim').classList.add('show'); syncDrawerViewport(); if(typeof maybeCheckCloudStatus==='function') maybeCheckCloudStatus(); }
function closeDrawer(){ $('#drawer').classList.remove('show'); $('#drawer-scrim').classList.remove('show'); syncDrawerViewport(); }
if(window.visualViewport){
  window.visualViewport.addEventListener('resize', syncDrawerViewport);
  window.visualViewport.addEventListener('scroll', syncDrawerViewport);
}

const DRAWER_SECTION_DEFAULTS = {pair:true, look:true, notify:true, cloud:true, updates:true, nightly:false, data:false};
function drawerSectionOpen(id){
  const v = prefs.drawerSections && prefs.drawerSections[id];
  return typeof v === 'boolean' ? v : !!DRAWER_SECTION_DEFAULTS[id];
}
function toggleDrawerSection(id, btn){
  const open = btn.getAttribute('aria-expanded') !== 'true';
  prefs.drawerSections[id] = open;
  LS.set(K.prefs, prefs);
  btn.setAttribute('aria-expanded', String(open));
  const body = document.getElementById('sec-'+id);
  if(body) body.hidden = !open;
  if(id === 'cloud'){
    const actions = $('#drawer-actions');
    if(actions) actions.hidden = !open || !!cloud.client;
    if(open && typeof maybeCheckCloudStatus==='function') maybeCheckCloudStatus();
  }
}

/* ---------- Уведомления в Telegram ----------
   Бот живёт вне приложения: Supabase Database Webhook → Cloudflare Worker →
   Telegram Bot API (см. worker/README.md). Приложению остаётся ссылка на бота:
   её сохраняем в prefs, чтобы не править код ради смены имени бота. */
function tgBotLink(){
  const raw = String(prefs.tgBot || TG_BOT || '').trim();
  if(!raw) return '';
  if(/^https?:\/\//i.test(raw)) return raw;
  return 'https://t.me/' + raw.replace(/^@/,'');
}
function tgCardHTML(){
  const link = tgBotLink();
  return `
    <div class="d-note">Когда второй человек пишет, бот присылает уведомление в Telegram — даже если приложение закрыто. Текст сообщения не уходит: только «пришло сообщение», «пришло фото» или «заметка мимо полотна», и кнопка «Открыть Чай».</div>
    <div class="field" style="margin-top:12px"><label>Ссылка на бота</label>
      <input class="input" id="tg-bot" placeholder="https://t.me/ваш_бот или @имя_бота" value="${esc(prefs.tgBot||TG_BOT||'')}" spellcheck="false" autocomplete="off">
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <button class="btn btn-primary btn-sm" id="tg-open" ${link?'':'disabled'}>${icon('send',14)} Открыть бота</button>
      <button class="btn btn-soft btn-sm" id="tg-save">${icon('check',14)} Сохранить ссылку</button>
    </div>
    <div class="d-note" style="margin-top:10px">Звук — в самом Telegram: чат с ботом → ⋮ → «Включить звук» (или «Уведомления» → звук). Если сообщения не приходят, проверьте, что в боте отправлено <b>/start</b> и что бот не в архиве.</div>
    <div class="d-note">Настройка бота (Supabase Webhook + Cloudflare Worker) делается один раз вдвоём — инструкция в <b>worker/README.md</b>.</div>`;
}
function bindTgCard(){
  const inp = $('#tg-bot'), save = $('#tg-save'), open = $('#tg-open');
  if(!inp || !save) return;
  const sync = ()=>{
    const link = tgBotLink();
    if(open){ open.disabled = !link; open.dataset.link = link; }
  };
  inp.addEventListener('input', sync);
  save.addEventListener('click', ()=>{
    prefs.tgBot = inp.value.trim();
    LS.set(K.prefs, prefs);
    sync();
    toast(prefs.tgBot ? 'Ссылка на бота сохранена' : 'Ссылка на бота очищена', {icon:'check'});
  });
  if(open) open.addEventListener('click', ()=>{
    const link = open.dataset.link;
    if(link) window.open(link, '_blank', 'noopener');
  });
  sync();
}
function renderDrawer(){
  const d = $('#drawer');
  const scroll = d.querySelector('.drawer-body') ? d.querySelector('.drawer-body').scrollTop : 0;
  const size = new Blob([JSON.stringify({topics:state.topics,messages:state.messages})]).size;
  const pct = Math.min(100, size/(5*1024*1024)*100);
  const curTheme = themeById(state.settings.theme).id;
  const creds = cloud.creds||{url:'',key:''};
  const cInfo = typeof cloudStatusInfo==='function' ? cloudStatusInfo() : {tone:'off', title:'Не подключено'};
  d.innerHTML = `
    <div class="drawer-head">${LOGO}<h3>Настройки</h3><button class="icon-btn" id="dr-close">${icon('x',18)}</button></div>
    <div class="drawer-body thin-scroll">
      <div class="d-section"><h4>${icon('chat',15)} Ваша пара</h4>
        ${['a','b'].map(k=>{const p=P(k);return `<div class="profile-row" style="${cvars(p.color)}">
          <input class="input emoji-in" data-prof="emoji" data-p="${esc(k)}" value="${esc(p.emoji)}" maxlength="4" title="Аватар-эмодзи">
          <input class="input name-in" data-prof="name" data-p="${esc(k)}" value="${esc(p.name)}" maxlength="24" title="Имя">
          <div class="swatches">${Object.keys(COLORS).map(c=>`<button class="swatch ${p.color===c?'on':''}" style="--sw:var(${COLORS[c].v})" data-color="${esc(c)}" data-p="${esc(k)}" title="${c}"></button>`).join('')}</div>
        </div>`;}).join('')}
        <div class="d-note">Имена, эмодзи и цвета станут общими для обоих устройств при подключённом облаке.</div>
      </div>
      <div class="d-section"><h4>${icon('sun',15)} Оформление</h4>
        <div class="seg" id="theme-seg">
          ${THEMES.map(t=>`<button data-th="${t.id}" class="${t.id===curTheme?'on':''}" title="${esc(t.hint)}">${icon(t.icon,15)} ${esc(t.label)}</button>`).join('')}
        </div>
        <div class="switch-row" style="margin-top:12px"><span>Звуки событий</span><button class="switch ${state.settings.sound?'on':''}" id="sound-sw" role="switch" aria-checked="${state.settings.sound}"></button></div>
      </div>
      <div class="d-section"><h4>${icon('send',15)} Уведомления в Telegram</h4>
        ${tgCardHTML()}
      </div>
      <div class="d-section"><h4>${icon('cloud',15)} Облако</h4>
        ${typeof cloudStatusHTML==='function'?cloudStatusHTML():''}
        ${typeof cloudUsageHTML==='function'?cloudUsageHTML():''}
        ${cloud.client && cloud.needsLogin ? `
          <div class="d-note warn" style="margin-bottom:10px">Облако настроено, но вход не выполнен — записи пока только в этом браузере.</div>
          <button class="btn btn-primary" id="sync-login" style="width:100%">${icon('lock',16)} Войти в облако</button>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
            <button class="btn btn-danger btn-sm" id="sync-off">${icon('x',14)} Отключить</button>
          </div>` : cloud.client ? `
          <div class="d-note good" style="margin-bottom:10px">Вы вошли как <b>${esc(cloud.userEmail||'')}</b>. Читать и писать могут только ваши два аккаунта.</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
            <button class="btn btn-soft btn-sm" id="sync-refresh">${icon('refresh',14)} Обновить из облака</button>
            <button class="btn btn-soft btn-sm" id="sync-push">${icon('upload',14)} Отправить локальное в облако</button>
            <button class="btn btn-soft btn-sm" id="sync-out">${icon('unlock',14)} Выйти</button>
            <button class="btn btn-danger btn-sm" id="sync-off">${icon('x',14)} Отключить</button>
          </div>` : `
          <div class="d-note warn">Сейчас всё хранится только в этом браузере. Подруга эти записи не видит, пока вы не подключите общую базу.</div>
          <ol class="steps" style="margin-top:12px">
            <li>На supabase.com создайте бесплатный проект (пара минут).</li>
            <li>Откройте SQL Editor, вставьте скрипт ниже и нажмите Run.</li>
            <li>В Project Settings → API скопируйте Project URL и anon public key сюда:</li>
          </ol>
          <div class="field"><label>Project URL</label><input class="input" id="sb-url" placeholder="https://xxxx.supabase.co" value="${esc(creds.url)}"></div>
          <div class="field"><label>anon public key</label>
            <div style="display:flex;gap:8px;align-items:center">
              <input class="input" id="sb-key" type="password" autocomplete="off" spellcheck="false" placeholder="eyJhbGciOi…" value="${esc(creds.key)}" style="flex:1;min-width:0">
              <button class="btn btn-soft btn-sm" id="sb-key-toggle" style="flex:none;height:46px;padding:0 12px" title="Показать ключ" aria-label="Показать ключ">${icon('eye',16)}</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <button class="btn btn-soft btn-sm" id="sb-import">${icon('upload',14)} Импорт конфига</button>
            <button class="btn btn-soft btn-sm" id="sb-link">${icon('copy',14)} Ссылка-конфиг</button>
          </div>
          <div class="d-note">Кнопки «Сохранить» и «Подключить» — внизу экрана. «Сохранить» запоминает ключи в этом браузере без подключения. Ссылка-конфиг содержит anon-ключ — отправляйте её только своему человеку.</div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:14px"><b style="font-size:13px;color:var(--ink2)">SQL-скрипт</b><span style="flex:1"></span><button class="btn btn-soft btn-sm" id="copy-sql">${icon('copy',14)} Скопировать</button></div>
          <pre class="sql thin-scroll">${esc(SQL)}</pre>
          <div class="d-note">Ключ anon публичный по замыслу Supabase, но таблицы и фото закрыты входа по e-mail из списка. Делитесь ссылкой и ключом только вдвоём.</div>`}
      </div>
      <div class="d-section"><h4>${icon('refresh',15)} Обновления</h4>
        <div class="d-note">Версия приложения: <b>v${APP_VERSION}</b>. Если выйдет новая версия, здесь появится кнопка «Обновить».</div>
        <button class="btn btn-soft btn-sm" id="check-update">${icon('refresh',14)} Проверить обновление</button>
      </div>
      <div class="d-section"><h4>${icon('moon',15)} Ночная копия</h4>
        <div class="switch-row"><span>Делать копию раз в сутки</span><button class="switch ${nightlyCfg().enabled?'on':''}" id="nb-on"></button></div>
        <div class="switch-row"><span>Скачивать .json файл</span><button class="switch ${nightlyCfg().download?'on':''}" id="nb-dl"></button></div>
        <div class="switch-row"><span>Час копии</span><select class="select" id="nb-hour" style="width:auto">${Array.from({length:24},(_,h)=>`<option value="${h}" ${nightlyCfg().hour===h?'selected':''}>${String(h).padStart(2,'0')}:00</option>`).join('')}</select></div>
        <div class="d-note">Снимок делается в выбранный час, если страница открыта; если закрыта — при первом открытии после этого часа. И только если были изменения. Семь снимков хранятся в IndexedDB отдельно от архива, файл уходит в загрузки. Закрытая вкладка не умеет просыпаться сама — поэтому копия «догоняет» при открытии.</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn btn-primary btn-sm" id="nb-now">${icon('download',14)} Копия сейчас</button><button class="btn btn-soft btn-sm" id="nb-export">${icon('download',14)} Скачать .json</button></div>
        <div id="nb-list" style="margin-top:12px"></div>
      </div>
      <div class="d-section"><h4>${icon('download',15)} Экспорт</h4>
        <div style="font-size:13px;font-weight:700;color:var(--ink2)">Занято в браузере: ${(size/1024).toFixed(0)} КБ из ~5 МБ</div>
        <div class="usage"><i style="width:${pct}%"></i></div>
        ${typeof localGuardHTML==='function'?localGuardHTML():''}
        <div style="display:grid;gap:8px;margin-top:12px">
          <button class="btn btn-primary" id="full-backup">${icon('download',16)} Полный бэкап с фото (.json)</button>
          <button class="btn btn-soft" id="exp-all">${icon('download',16)} Быстрый экспорт (.json)</button>
          <button class="btn btn-soft" id="imp-all">${icon('upload',16)} Импорт архива из файла</button>
          <button class="btn btn-soft" id="imp-topic">${icon('upload',16)} Импорт темы из JSON (ВК-архив)</button>
          <button class="btn btn-danger" id="wipe">${icon('trash',16)} Стереть всё…</button>
        </div>
        <div class="d-note">Полный бэкап — один файл со всем архивом: темы, сообщения, картинки, карточки идей, канон. Уноси на внешний диск, восстанавливай на любом устройстве. Быстрый экспорт — то же самое, но без подсказки про диск.</div>
        <div class="d-note">Экспорт — ваша страховка: файл открывается любым текстовым редактором и импортируется обратно без потерь.</div>
      </div>
      <p style="font-size:12px;color:var(--ink3);font-weight:700;text-align:center">сделано с 🫖 для двоих · v1.0 · сборка ${APP_VERSION}</p>
    </div>
    <div class="drawer-actions" id="drawer-actions" ${drawerSectionOpen('cloud')&&!cloud.client?'':'hidden'}>
      <div class="drawer-actions-row">
        <button class="btn btn-soft" id="sb-save">${icon('check',15)} Сохранить</button>
        <button class="btn btn-primary" id="sync-on">${icon('cloud',16)} Подключить</button>
      </div>
      ${creds.url&&creds.key?`<button class="btn btn-soft btn-sm drawer-clear" id="sb-clear">${icon('trash',14)} Очистить конфиг</button>`:''}
    </div>`;
  const secIds=['pair','look','notify','cloud','updates','nightly','data'];
  d.querySelectorAll('.drawer-body > .d-section').forEach((sec,i)=>{
    const id=secIds[i], h4=sec.querySelector('h4'); if(!h4) return;
    sec.dataset.sec=id;
    const open=drawerSectionOpen(id);
    const head=document.createElement('button');
    head.type='button'; head.className='d-section-head';
    head.setAttribute('data-sec-toggle',id);
    head.setAttribute('aria-expanded',String(open));
    head.setAttribute('aria-controls','sec-'+id);
    let meta='';
    if(id==='cloud') meta=`<span class="d-section-meta cloud-meta ${cInfo.tone}"><i></i>${esc(cInfo.title)}</span>`;
    if(id==='updates') meta=`<span class="d-section-meta">v${APP_VERSION}</span>`;
    if(id==='nightly') meta=`<span class="d-section-meta">${nightlyCfg().enabled?'вкл':'выкл'}</span>`;
    const headIcon=h4.querySelector('svg');
    head.innerHTML=`<span class="d-section-ic">${headIcon?headIcon.outerHTML:''}</span><span class="d-section-title">${esc(h4.textContent.trim())}</span>`+meta+`<span class="d-section-chev">${icon('chevron',16)}</span>`;
    h4.replaceWith(head);
    const body=document.createElement('div');
    body.className='d-section-body'; body.id='sec-'+id; body.hidden=!open;
    while(head.nextSibling) body.appendChild(head.nextSibling);
    sec.appendChild(body);
    head.addEventListener('click',()=>toggleDrawerSection(id,head));
  });
  d.querySelector('.drawer-body').scrollTop = scroll;
  $('#dr-close').addEventListener('click', closeDrawer);
  d.querySelectorAll('[data-prof]').forEach(inp=>inp.addEventListener('input', debounce(()=>{
    const k = inp.dataset.p, f = inp.dataset.prof;
    const v = inp.value.trim();
    if(f==='name' && !v) return;
    state.profiles[k][f] = f==='emoji' ? (v||'🫖') : v;
    persist(); dbUpsertProfiles(); renderHeader();
    if(ui.view==='thread'){ renderList(); renderComposer(); } else renderGrid();
  }, 400)));
  d.querySelectorAll('[data-color]').forEach(b=>b.addEventListener('click', ()=>{
    state.profiles[b.dataset.p].color = b.dataset.color;
    persist(); dbUpsertProfiles(); renderHeader(); renderDrawer();
    if(ui.view==='thread'){ renderList(); renderComposer(); } else renderGrid();
    play('ui');
  }));
  d.querySelectorAll('[data-th]').forEach(b=>b.addEventListener('click', ()=>{ setTheme(b.dataset.th); renderDrawer(); }));
  $('#sound-sw').addEventListener('click', ()=>{ toggleSound(); renderDrawer(); });
  bindTgCard();
  const usageBtn = $('#cloud-usage-refresh');
  if(usageBtn) usageBtn.addEventListener('click', ()=>refreshCloudUsage(true));
  if(cloud.client && !cloud.needsLogin && typeof refreshCloudUsage==='function') refreshCloudUsage(false);
  const on = $('#sync-on');
  if(on) on.addEventListener('click', ()=>{
    const cfg = cloudCfgFromObject({url:$('#sb-url').value, key:$('#sb-key').value});
    if(!cfg){ toast('Проверьте URL и ключ — обе строки из Project Settings → API.',{icon:'cloud'}); play('error'); return; }
    saveCloudCfg(cfg, null, {connect:true});
  });
  const kt = $('#sb-key-toggle');
  if(kt) kt.addEventListener('click', ()=>{
    const k = $('#sb-key'); if(!k) return;
    const show = k.type === 'password';
    k.type = show ? 'text' : 'password';
    kt.innerHTML = icon(show ? 'eyeOff' : 'eye', 16);
    kt.title = show ? 'Скрыть ключ' : 'Показать ключ';
    kt.setAttribute('aria-label', kt.title);
  });
  const sv = $('#sb-save'); if(sv) sv.addEventListener('click', saveCloudCfgFromForm);
  const scl = $('#sb-clear'); if(scl) scl.addEventListener('click', clearCloudCfg);
  const cu = $('#check-update');
  if(cu) cu.addEventListener('click', async ()=>{
    const old = cu.innerHTML;
    cu.disabled = true; cu.innerHTML = icon('refresh',14)+' Проверяю…';
    try{
      if(typeof checkSWUpdate === 'function') await checkSWUpdate();
      else toast('Проверка обновлений недоступна в этом браузере',{icon:'refresh'});
    } finally { cu.disabled = false; cu.innerHTML = old; }
  });
  const cs = $('#copy-sql'); if(cs) cs.addEventListener('click', ()=>copyText(SQL,'SQL скопирован — вставьте в SQL Editor'));
  const ci = $('#sb-import'); if(ci) ci.addEventListener('click', ()=>importCloudCfgFile());
  const cl = $('#sb-link'); if(cl) cl.addEventListener('click', ()=>copyCloudCfgLink());
  const lg = $('#sync-login'); if(lg) lg.addEventListener('click', authModal);
  const rf = $('#sync-refresh'); if(rf) rf.addEventListener('click', refreshFromCloud);
  const pu = $('#sync-push'); if(pu) pu.addEventListener('click', ()=>pushLocal(true));
  const off = $('#sync-off'); if(off) off.addEventListener('click', disconnectCloud);
  const so = $('#sync-out'); if(so) so.addEventListener('click', cloudLogout);
  $('#full-backup').addEventListener('click', fullBackup);
  $('#exp-all').addEventListener('click', exportAll);
  $('#imp-all').addEventListener('click', importAllFile);
  $('#imp-topic').addEventListener('click', importTopicFile);
  $('#wipe').addEventListener('click', wipeAll);
  const nbon=$('#nb-on'); if(nbon)nbon.addEventListener('click',()=>{const n=nightlyCfg();n.enabled=!n.enabled;persist();renderDrawer();});
  const nbdl=$('#nb-dl'); if(nbdl)nbdl.addEventListener('click',()=>{const n=nightlyCfg();n.download=!n.download;persist();renderDrawer();});
  const nbh=$('#nb-hour'); if(nbh)nbh.addEventListener('change',()=>{nightlyCfg().hour=+nbh.value;persist();renderFooter();});
  const nbnow=$('#nb-now'); if(nbnow)nbnow.addEventListener('click',()=>nightlyRun('manual'));
  const nbexp=$('#nb-export'); if(nbexp)nbexp.addEventListener('click',exportAll);
  renderNightlyList();
}

function setTheme(th){
  const t = themeById(th);
  state.settings.theme = t.id;
  document.documentElement.dataset.theme = t.id;
  if(t.dark) prefs.lastDark = t.id;
  persist();
  LS.set(K.prefs, prefs);
  renderHeader(); play('ui');
}
function cycleTheme(){
  const i = THEMES.findIndex(t => t.id === state.settings.theme);
  setTheme(THEMES[(i+1) % THEMES.length].id);
}
function toggleSound(){
  state.settings.sound = !state.settings.sound;
  persist(); renderHeader();
  if(state.settings.sound){ audioUnlock(); play('ui'); }
  toast(state.settings.sound?'Звук включён':'Звук выключен',{icon:state.settings.sound?'vol':'volx'});
}
/* ---------- импорт одной/нескольких тем из JSON (ВК-архив) ---------- */
function applyTopicImport(items, authorId, stage){
  const addT=[], addM=[];
  items.forEach(it=>{
    const src=it.topic||{};
    const id=uuid();
    addT.push({
      id, title:String(src.title||src.name||'Без названия').slice(0,140),
      desc:src.desc||src.description||'', cover:src.cover||'art:tea',
      sort:state.topics.length+addT.length, createdAt:Date.now(),
      status:'active', stage: stage==='idea'?'idea':'fic'
    });
    (it.messages||[]).forEach(m=>{
      const raw = m.ts ?? m.date ?? m.timestamp;
      const num = Number(raw);
      let ts = Number.isFinite(num) && num>0 ? num : Date.parse(raw||'');
      if(!ts || isNaN(ts)) ts = Date.now();
      addM.push({
        id:uuid(), topicId:id,
        author:(m.author==='a'||m.author==='b')?m.author:(authorId||'a'),
        body:String(m.body||m.text||''), image:m.image||'', sticker:!!m.sticker,
        ts, editedAt:null, reactions:{}
      });
    });
  });
  state.topics.push(...addT); state.messages.push(...addM);
  persist();
  if(cloud.client){ if(addT.length) dbUpsertTopics(addT); if(addM.length) dbInsertMsgs(addM); }
  if(ui.view==='thread' && !topicById(ui.topicId)) goGallery();
  else if(ui.view==='thread') renderThread(); else renderGallery();
  toast(`Импортировано тем: ${addT.length}, сообщений: ${addM.length}`,{icon:'check'}); play('success');
}
function normTopicImport(data){
  let items=[];
  if(Array.isArray(data)) items=data.map(x=>({topic:x.topic||x, messages:x.messages||[]}));
  else if(data && Array.isArray(data.topics)) items=data.topics.map(t=>({topic:t, messages:(data.messages||[]).filter(m=>m.topic_id===t.id||m.topicId===t.id)}));
  else if(data && data.topic) items=[{topic:data.topic, messages:data.messages||[]}];
  else if(data && (data.title||data.name)) items=[{topic:data, messages:data.messages||[]}];
  return items.filter(it=>it.topic && (it.topic.title||it.topic.name));
}
function importTopicFile(){
  pickFile('.json,application/json', f=>{
    const rd=new FileReader();
    rd.onload=()=>{
      let data; try{ data=JSON.parse(rd.result); }catch(e){ toast('Файл не похож на JSON.',{icon:'x'}); play('error'); return; }
      const items=normTopicImport(data);
      if(!items.length){ toast('В файле нет тем для импорта.',{icon:'x'}); play('error'); return; }
      const totalM=items.reduce((s,it)=>s+(it.messages||[]).length,0);
      const profOpts=Object.entries(state.profiles).map(([id,p])=>'<option value="'+esc(id)+'">'+esc(p.emoji||'')+' '+esc(p.name)+'</option>').join('');
      const root=$('#modal-root');
      root.innerHTML='<div class="scrim" data-scrim><div class="dialog wide"><div class="dlg-head"><h3>'+icon('upload',18)+' Импорт темы из JSON</h3><button class="icon-btn" data-close>'+icon('x',18)+'</button></div>'
        +'<div class="dlg-body">'
        +'<div class="import-meta"><div><b>Файл:</b> '+esc(f.name)+'</div><div><b>Тем:</b> '+items.length+'</div><div><b>Сообщений:</b> '+totalM+'</div></div>'
        +'<label class="imp-field">От чьего имени сообщения<select id="imp-author">'+profOpts+'</select></label>'
        +'<label class="imp-field">Этап темы<select id="imp-stage"><option value="fic">Текст (архив)</option><option value="idea">Идея</option></select></label>'
        +'<div class="d-note">Существующие темы не трогаются. Новые добавятся в галерею.</div>'
        +'</div>'
        +'<div class="dlg-foot"><button class="btn btn-soft" data-close>Отмена</button><button class="btn btn-primary" id="imp-go">'+icon('upload',14)+' Импортировать</button></div></div></div>';
      root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));
      root.querySelector('[data-scrim]').addEventListener('click',e=>{ if(e.target.hasAttribute('data-scrim')) closeModal(); });
      $('#imp-go').addEventListener('click',()=>{ const a=$('#imp-author').value, s=$('#imp-stage').value; closeModal(); applyTopicImport(items,a,s); });
    };
    rd.readAsText(f);
  });
}
