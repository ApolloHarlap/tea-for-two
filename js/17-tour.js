'use strict';
/* ================================================================
   ИНТЕРАКТИВНЫЙ ТУР-КВЕСТ
   Полностью локальная песочница: тренировочная тема помечена
   local + tour, поэтому db-функции её не отправляют, persist()
   во время тура пишет архив без тур-данных, а при выходе тема,
   сообщения и тренировочный стикер удаляются из памяти.
================================================================ */

const TOUR_KEY = 'tea4two.tour.session';
const TOUR_DONE_KEY = 'tea4two.tour.done';
const TOUR_PROMPT_KEY = 'tea4two.tour.prompt';
const TOUR_RELEASE = '51'; // версия приглашения тура, не кэша
const TOUR_STICKER_ID = 'tour-training-sticker';
const TOUR_STICKER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="56" fill="#2A1B24"/>
  <circle cx="128" cy="142" r="72" fill="#3B2430"/>
  <path d="M78 112h92v50a34 34 0 0 1-34 34h-24a34 34 0 0 1-34-34z" fill="#F4E9DC"/>
  <path d="M170 122h12a20 20 0 0 1 0 40h-14" fill="none" stroke="#F4E9DC" stroke-width="10" stroke-linecap="round"/>
  <path d="M108 100c-8-8 8-14 0-24M128 98c-8-8 8-14 0-24M148 100c-8-8 8-14 0-24" fill="none" stroke="#E8930C" stroke-width="6" stroke-linecap="round"/>
  <path d="M128 46l6 12 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2z" fill="#E23D7B"/>
</svg>`;
const TOUR_STICKER_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(TOUR_STICKER_SVG);
const TOUR_TAUT_SEED = 'Марина сказала, что Марина очень любит тихий вечер. Сегодня тихий вечер в этом городе особенно красив, и мы снова ждём его.';
const TOUR_LONG_NOTE = `Тренировочная карточка для тура. Здесь можно смело пробовать всё: текст длинный, чтобы появилась кнопка «Показать больше».

Доска идей — это черновик сюжета: карточки с правилами, референсами и характерами. Их можно двигать, редактировать и раскрывать.

На этапе «Идея» тема сразу открывается на доске. Когда сюжет готов — переключаем этап на «Текст» через единое меню «⋯» и начинаем переписку.

Эта карточка исчезнет вместе с тренировочной темой, когда тур закончится. Настоящий архив останется нетронутым.`;

const Tour = {
  active:false, completed:false, stepIndex:0, advancing:false,
  topicId:null, backup:null, targetEl:null, targetKey:'', lastText:'',
  scenarioSeeded:false, tautSeed:'', tautInitial:0, firstMsgId:null, lastMsgId:null,
  sceneScrollStart:null, poll:0, boardOpenedAt:0
};

function tourTopic(){ return Tour.topicId ? topicById(Tour.topicId) : null; }
function tourMsgs(){ return Tour.topicId ? topicMsgs(Tour.topicId) : []; }
function tourHasVibe(m, value){ return !!m && m.vibe !== undefined && typeof vibeCanon === 'function' && vibeCanon(m.vibe) === value; }
function tourVisible(sel){
  if(!sel) return null;
  if(typeof sel !== 'string') return sel.isConnected ? sel : null;
  const nodes = [...document.querySelectorAll(sel)];
  return nodes.find(n => {
    if(!n.isConnected) return false;
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden';
  }) || null;
}
function tourClamp(n, min, max){ return Math.max(min, Math.min(max, n)); }
function tourScrollTo(y){
  const d = document.documentElement, prev = d.style.scrollBehavior;
  d.style.scrollBehavior = 'auto';
  window.scrollTo(0, y);
  d.style.scrollBehavior = prev;
}
function tourPrefsSnapshot(){ try{ return JSON.parse(JSON.stringify(prefs)); }catch(e){ return null; } }
function tourRestorePrefs(snapshot){
  if(!snapshot) return;
  Object.keys(prefs).forEach(k=>delete prefs[k]);
  Object.assign(prefs, snapshot);
  LS.set(K.prefs, prefs);
}

/* ---------- изоляция: persist без тур-данных и без ночных копий ---------- */
const _tourPersistBase = persist;
persist = function(){
  if(!Tour.active) return _tourPersistBase.apply(this, arguments);
  const ids = new Set(state.topics.filter(t=>t.tour).map(t=>t.id));
  if(Tour.topicId) ids.add(Tour.topicId);
  return LS.set(K.data, {
    v:1,
    profiles:state.profiles,
    settings:state.settings,
    topics:state.topics.filter(t=>!ids.has(t.id)),
    messages:state.messages.filter(m=>!ids.has(m.topicId))
  });
};
if(typeof nightlyRun === 'function'){
  const _tourNightlyRun = nightlyRun;
  nightlyRun = function(reason){
    if(Tour.active){
      if(reason !== 'silent-boot') toast('Во время тура ночная копия не делается — архив в песочнице', {icon:'moon'});
      return;
    }
    return _tourNightlyRun.apply(this, arguments);
  };
}

/* ---------- тренировочные данные ---------- */
function tourAddSticker(){
  if(!Array.isArray(stickerCache)) return;
  if(stickerCache.some(s=>s.id===TOUR_STICKER_ID)) return;
  stickerCache.unshift({
    id:TOUR_STICKER_ID, pack:'tour', name:'Тренировочный стикер', dataUrl:TOUR_STICKER_URL,
    trigger:'', ts:Date.now(), tour:true
  });
}
function tourRemoveSticker(){
  if(Array.isArray(stickerCache)){
    for(let i=stickerCache.length-1;i>=0;i--){
      if(stickerCache[i].id===TOUR_STICKER_ID || stickerCache[i].tour) stickerCache.splice(i,1);
    }
  }
  if(typeof renderStickerGrid === 'function') renderStickerGrid();
}
function tourUpdateBackup(extra){
  if(!Tour.backup) return;
  Object.assign(Tour.backup, extra||{});
  LS.set(TOUR_KEY, Tour.backup);
}
function tourCreateTopic(){
  if(Tour.topicId && topicById(Tour.topicId)) return topicById(Tour.topicId);
  const t = {
    id:'tour-' + uuid(),
    title:'Тренировочная тема',
    desc:'Песочница тура: пробуйте идеи, стикеры, повторы и атмосферу, не трогая настоящий архив.',
    cover:'art:tea',
    sort:(state.topics.reduce((m,x)=>Math.max(m, x.sort??0), -1) + 1),
    createdAt:Date.now(), status:'active', stage:'idea',
    notes:[{id:uuid(), title:'Сцена первая', text:TOUR_LONG_NOTE, image:'', color:'teal', shape:'tape', ts:Date.now()}],
    local:true, tour:true
  };
  state.topics.push(t);
  Tour.topicId = t.id;
  Tour.boardOpenedAt = Date.now();
  tourUpdateBackup({topicId:t.id});
  ui.topicId = t.id; ui.reader = false; ui.view = 'board'; ui.editingId = null;
  openIdeaBoard();
  play('success');
  return t;
}
function tourEnsureTopic(){
  let t = tourTopic();
  if(t) return t;
  t = state.topics.find(x=>x.tour);
  if(t){ Tour.topicId = t.id; return t; }
  return tourCreateTopic();
}
function tourEnsureBoard(){
  const t = tourEnsureTopic(); if(!t) return null;
  if(ui.view !== 'board' || ui.topicId !== t.id){
    ui.topicId = t.id; ui.reader = false;
    openIdeaBoard();
  }
  return t;
}
function tourEnsureChat(){
  const t = tourEnsureTopic(); if(!t) return null;
  if(t.status === 'archived') t.status = 'active';
  if(t.stage !== 'fic') t.stage = 'fic';
  if(ui.view !== 'thread' || ui.topicId !== t.id) openTopic(t.id, {thread:true});
  return t;
}
function tourSeedScenario(){
  if(Tour.scenarioSeeded) return;
  const t = tourEnsureChat(); if(!t) return;
  const existing = topicMsgs(t.id);
  const lastTs = existing.length ? existing[existing.length-1].ts : Date.now();
  const introTs = existing.length ? existing[0].ts - 180000 : Date.now() - 240000;
  const bodies = [
    'Тур: тихий вечер начинается с чашки чая. Здесь мы просто пробуем, как живёт тренировочная тема.',
    'На подоконнике снова снег, а в чате — три новых сообщения. Самое время повесить атмосферу на первое из них.',
    'Сцена меняется, когда меняется погода: дождь со снегом сверху и тёплые огоньки ближе к финалу.',
    'Новогодние огоньки уже горят. Привяжите «Новогодний вайб» к нижнему сообщению и пролистайте чат.'
  ];
  bodies.forEach((body, i)=>{
    state.messages.push({
      id:uuid(), topicId:t.id, author:i%2 ? 'a' : 'b', body,
      image:'', ts:i===0 ? introTs : lastTs + i*60000,
      editedAt:null, reactions:{}, replyTo:null, tour:true
    });
  });
  Tour.scenarioSeeded = true;
  const sorted = topicMsgs(t.id);
  Tour.firstMsgId = sorted[0] && sorted[0].id;
  Tour.lastMsgId = sorted.length ? sorted[sorted.length-1].id : null;
  renderList(false);
  tourScrollTo(0);
}
function tourVibeBtn(id){
  return tourVisible(`#msg-list .msg[data-id="${esc(id)}"] [data-action="msg-vibe"]`) ||
         tourVisible(`#reader .rp[data-id="${esc(id)}"] [data-action="msg-vibe"]`);
}
function tourVibeDialog(){ return document.querySelector('.vibe-dialog'); }
function tourClearToasts(){ const box=document.getElementById('toasts'); if(box) box.innerHTML=''; }

/* ---------- карточка и подсветка ---------- */
function tourEnsureUI(){
  if(document.getElementById('tour-root')) return;
  const root = document.createElement('div');
  root.id = 'tour-root';
  root.innerHTML = '<div class="tour-spot" id="tour-spot" aria-hidden="true"></div><section class="tour-card" id="tour-card" role="dialog" aria-live="polite" aria-label="Интерактивный тур"></section>';
  document.body.appendChild(root);
  root.addEventListener('click', e=>{
    if(e.target.closest('[data-tour-skip]')){ e.preventDefault(); e.stopPropagation(); tourSkipStep(); return; }
    if(e.target.closest('[data-tour-exit]')){ e.preventDefault(); e.stopPropagation(); tourExit(); return; }
    if(e.target.closest('[data-tour-close]')){ e.preventDefault(); e.stopPropagation(); tourCloseOverlay(); toast('Архив снова ваш — тур ничего не изменил', {icon:'shield'}); play('success'); }
  });
}
function tourPlaceSpot(el){
  const spot = document.getElementById('tour-spot');
  if(!spot) return;
  if(!el){ spot.classList.remove('on'); return; }
  const r = el.getBoundingClientRect();
  if(r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight){ spot.classList.remove('on'); return; }
  const pad = 6;
  spot.style.left = (r.left-pad)+'px';
  spot.style.top = (r.top-pad)+'px';
  spot.style.width = (r.width+pad*2)+'px';
  spot.style.height = (r.height+pad*2)+'px';
  spot.classList.add('on');
}
function tourLayout(){
  const card = document.getElementById('tour-card');
  if(!card || card.classList.contains('final')) return;
  const margin = 10;
  const cw = card.offsetWidth || Math.min(392, innerWidth-24);
  const ch = card.offsetHeight || 180;
  const r = Tour.targetEl && Tour.targetEl.isConnected ? Tour.targetEl.getBoundingClientRect() : null;
  let left, top;
  if(r && r.width > 0){
    left = tourClamp(r.left + r.width/2 - cw/2, margin, innerWidth-cw-margin);
    const centerY = r.top + r.height/2;
    top = centerY > innerHeight/2 ? margin : innerHeight-ch-margin;
    const overlaps = top < r.bottom+8 && top+ch > r.top-8;
    if(overlaps){
      const alt = centerY > innerHeight/2 ? margin : innerHeight-ch-margin;
      if(!(alt < r.bottom+8 && alt+ch > r.top-8)) top = alt;
    }
  } else {
    left = (innerWidth-cw)/2;
    top = innerHeight-ch-margin-8;
  }
  top = tourClamp(top, margin, innerHeight-ch-margin);
  card.style.left = left+'px';
  card.style.top = top+'px';
}
function tourScrollTargetIntoView(el){
  if(!el) return;
  const box = el.closest('#topic-sheet, #emoji-panel, #taut-panel, .drawer-body, .dlg-body, .vibe-dialog .dlg-body, .thin-scroll');
  if(box && box.scrollHeight > box.clientHeight + 2){
    const br = box.getBoundingClientRect(), er = el.getBoundingClientRect();
    if(er.top < br.top+10 || er.bottom > br.bottom-10){
      box.scrollTop += er.top - br.top - (br.height - er.height)/2;
      return;
    }
  }
  const r = el.getBoundingClientRect();
  if(r.top < 84 || r.bottom > innerHeight-150){
    try{ el.scrollIntoView({block:'center', behavior:'smooth'}); }catch(e){}
  }
}
function tourRenderCard(){
  tourEnsureUI();
  const card = document.getElementById('tour-card');
  if(!card) return;
  card.className = 'tour-card';
  const step = Tour.steps[Tour.stepIndex];
  if(!step) return;
  const dots = Tour.steps.map((s,i)=>`<i class="tc-dot ${i<Tour.stepIndex?'past':''} ${i===Tour.stepIndex?'on':''}"></i>`).join('');
  card.innerHTML = `<div class="tc-top"><span class="tc-step">Шаг ${Tour.stepIndex+1} из ${Tour.steps.length}</span><button type="button" class="tc-exit" data-tour-exit>Выйти из тура</button></div>
    <div class="tc-dots" aria-hidden="true">${dots}</div>
    <h3>${icon(step.icon||'spark',18)} ${step.title}</h3>
    <div class="tc-body" id="tour-card-body">${step.text()}</div>
    <div class="tc-foot"><button type="button" class="btn btn-soft btn-sm" data-tour-skip>Пропустить шаг</button><span class="tc-sandbox">локальная песочница</span></div>`;
  Tour.lastText = step.text();
  tourPlaceSpot(Tour.targetEl);
  tourLayout();
}
function tourUpdateText(){
  const step = Tour.steps[Tour.stepIndex];
  const body = document.getElementById('tour-card-body');
  if(!step || !body) return;
  const text = step.text();
  if(text !== Tour.lastText){
    body.innerHTML = text;
    Tour.lastText = text;
    tourLayout();
  }
}
function tourRenderFinal(){
  tourEnsureUI();
  const card = document.getElementById('tour-card');
  if(!card) return;
  card.className = 'tour-card final';
  card.innerHTML = `<div class="tc-top"><span class="tour-final-badge">${icon('check',14)} Тур пройден!</span></div>
    <h3>Теперь вы знаете всё главное</h3>
    <p class="tour-final-sub">Семь шагов — весь цикл темы: от идеи до архива.</p>
    <div class="tc-body">
      <div class="tour-cheats">
        <div class="tour-cheat"><span class="tch-ico">${icon('board',14)}</span><span><b>Идеи и Доска</b><span>Широкая колонка карточек, «Показать больше» и переход к тексту.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('menu',14)}</span><span><b>Единое меню «⋯»</b><span>Материалы, Переписка, Архив и опасное — всё в одной шторке.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('image',14)}</span><span><b>Сяохуншу и стикеры</b><span>21 смайл, раздел «Стикеры» и загрузка своих через «+».</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('search',14)}</span><span><b>Повторы</b><span>Пилюля «Повторы» и удаление лишнего одним нажатием по подсветке.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('vibe',14)}</span><span><b>Атмосфера сцен</b><span>Якоря vibe, снегодождь, новогодний вайб и плавная смена погоды.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('dots',14)}</span><span><b>Действия с сообщением</b><span>Внизу три значка, остальное — удержание аватара или правый клик по нему.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('spark',14)}</span><span><b>«Рабочее» — программа</b><span>Служебный чат в галерее: присылаешь картинку — сохраняет стикер и спрашивает подсказку. Команды: «список», «помощь». Это не тема и не полотно.</span></span></div>
        <div class="tour-cheat"><span class="tch-ico">${icon('archive',14)}</span><span><b>Архив</b><span>Закрытие темы и чтение как полотно — полный цикл завершён.</span></span></div>
      </div>
      <div class="tour-final-note">Тренировочная тема, сообщения и стикер удалены. В Supabase ничего не отправлялось, настоящий архив не изменён.</div>
    </div>
    <div class="tour-final-actions"><button type="button" class="btn btn-primary" data-tour-close>${icon('check',15)} Вернуться в чистый архив</button></div>`;
  tourPlaceSpot(null);
  setTimeout(()=>{ const b=card.querySelector('[data-tour-close]'); if(b) b.focus(); },60);
}
function tourSync(force){
  const step = Tour.steps[Tour.stepIndex];
  if(!step) return;
  const picked = step.target ? step.target() : null;
  const el = picked ? tourVisible(picked) : null;
  const key = el ? (el.id || el.dataset.action || el.dataset.preset || el.className || el.tagName) : 'none';
  if(force || el !== Tour.targetEl || key !== Tour.targetKey){
    Tour.targetEl = el;
    Tour.targetKey = key;
    if(step.id !== 'taut') tourClearToasts();
    if(el) tourScrollTargetIntoView(el);
  }
  /* Пересчитываем подсветку каждый тик: цель может появиться позже, чем
     отрисовалась карточка, или уехать вместе со скроллом. */
  tourPlaceSpot(el);
  if(force) tourRenderCard(); else tourUpdateText();
  tourLayout();
}
function tourTick(){
  if(!Tour.active || Tour.completed) return;
  const step = Tour.steps[Tour.stepIndex];
  if(!step) return;
  try{ tourSync(false); }catch(e){}
  let done = false;
  try{ done = !!(step.done && step.done()); }catch(e){}
  if(done && !Tour.advancing){
    Tour.advancing = true;
    const at = Tour.stepIndex;
    const delay = step.advanceDelay || 620;
    setTimeout(()=>{
      if(!Tour.active || Tour.completed || Tour.stepIndex !== at) return;
      Tour.advancing = false;
      play('ui');
      tourGo(Tour.stepIndex + 1);
    }, delay);
  }
}
function tourGo(index){
  if(index >= Tour.steps.length){ tourFinish(); return; }
  Tour.stepIndex = index;
  Tour.advancing = false;
  Tour.targetEl = null;
  Tour.targetKey = '';
  Tour.lastText = '';
  const step = Tour.steps[index];
  if(step && step.onEnter) step.onEnter();
  tourClearToasts();
  tourEnsureUI();
  tourRenderCard();
  tourSync(true);
}
function tourSkipStep(){
  const step = Tour.steps[Tour.stepIndex];
  if(!step) return;
  if(step.skip){ try{ step.skip(); }catch(e){} }
  play('ui');
  tourGo(Tour.stepIndex + 1);
}

/* ---------- шаги ---------- */
Tour.steps = [
  {
    id:'ideas', icon:'board', title:'Идеи и Доска',
    onEnter(){
      closeTopicSheet();
      if(typeof toggleEmojiPanel==='function') toggleEmojiPanel(false);
      if(!Tour.topicId && ui.view!=='gallery') goGallery();
      if(Tour.topicId){ const t=tourTopic(); if(t){ ui.topicId=t.id; openIdeaBoard(); } }
    },
    target(){
      if(!Tour.topicId) return '[data-action="new-topic"]';
      return tourVisible('.ib-more') || tourVisible('.ib-card') || tourVisible('[data-action="board-to-thread"]');
    },
    text(){
      if(!Tour.topicId){
        return '<p>Начнём с идеи. Нажмите <b>«+ Новая»</b> — мы создадим <b>тренировочную тему</b> в песочнице. Настоящий архив не изменится.</p><div class="tc-tip">Всё, что появится в туре, удалится при выходе.</div>';
      }
      return '<p>Тема сразу открылась на <b>«Доске идей»</b>: одна широкая колонка с карточкой. Нажмите <b>«Показать больше»</b> под текстом — карточка раскроется целиком.</p>';
    },
    done(){
      if(document.querySelector('.ib-card.ib-open')) return true;
      return !!(Tour.topicId && ui.view==='board' && !document.querySelector('.ib-more') && Date.now()-Tour.boardOpenedAt>1500);
    },
    skip(){ tourEnsureBoard(); }
  },
  {
    id:'menu', icon:'menu', title:'Единое меню и Текст',
    onEnter(){ closeTopicSheet(); tourEnsureBoard(); },
    target(){
      if(ui.view === 'board') return tourVisible('[data-action="board-to-thread"]');
      const sheet = document.getElementById('topic-sheet');
      if(!(sheet && sheet.classList.contains('show'))) return tourVisible('[data-action="topic-hub"]');
      return tourVisible('#topic-sheet [data-action="stage-set"][data-stage="fic"]') || tourVisible('#topic-sheet [data-action="stage-set"]');
    },
    text(){
      if(ui.view === 'board'){
        return '<p>Доска — это материалы. Нажмите <b>«К переписке»</b>, чтобы перейти в чат темы.</p>';
      }
      const sheet = document.getElementById('topic-sheet');
      if(!(sheet && sheet.classList.contains('show'))){
        return '<p>В шапке чата нажмите <b>«⋯»</b> — это единое меню темы.</p><div class="tc-tip">Внутри три секции: «Материалы», «Переписка», «Архив и опасное».</div>';
      }
      return '<p>Перед вами единая шторка с тремя секциями. В секции <b>«Переписка»</b> переключите этап на <b>«Текст»</b>.</p>';
    },
    done(){
      const t = tourTopic();
      return !!(t && t.stage === 'fic' && ui.view === 'thread');
    },
    skip(){ tourEnsureChat(); }
  },
  {
    id:'stickers', icon:'image', title:'Сяохуншу и стикеры',
    onEnter(){
      closeTopicSheet();
      tourEnsureChat();
      tourAddSticker();
      const panel = document.getElementById('emoji-panel');
      if(panel && !panel.hasAttribute('hidden') && typeof renderStickerGrid==='function') renderStickerGrid();
    },
    target(){
      const panel = document.getElementById('emoji-panel');
      const open = panel && !panel.hasAttribute('hidden');
      if(!open) return tourVisible('[data-emoji-toggle]');
      return tourVisible(`[data-sticker-send="${esc(TOUR_STICKER_ID)}"]`) || tourVisible('.ep-stickers') || tourVisible('#emoji-panel');
    },
    text(){
      const panel = document.getElementById('emoji-panel');
      const open = panel && !panel.hasAttribute('hidden');
      if(!open){
        return '<p>Нажмите <b>кнопку смайлов</b> в композере. Внутри — базовые смайлы, <b>21 смайл «Сяохуншу»</b> и раздел <b>«Стикеры»</b>.</p>';
      }
      return '<p>Ниже в панели — раздел <b>«Стикеры»</b>. Нажмите <b>готовый тренировочный стикер</b>, чтобы отправить его в учебный чат.</p><div class="tc-tip">Кнопка «+» в туре не открывает файлы — библиотека стикеров остаётся нетронутой.</div>';
    },
    done(){
      /* сравнивать картинку с TOUR_STICKER_URL нельзя: Media перекладывает
         стикер в idb:… — шаг раньше не закрывался без «Пропустить». */
      return tourMsgs().some(m=>m.sticker && !!m.image);
    },
    skip(){ tourEnsureChat(); }
  },
  {
    id:'taut', icon:'search', title:'Детектор тавтологий', advanceDelay:1600,
    onEnter(){
      closeTopicSheet();
      if(typeof toggleEmojiPanel==='function') toggleEmojiPanel(false);
      tourEnsureChat();
      const ta = document.getElementById('composer-ta');
      if(ta){
        ta.value = TOUR_TAUT_SEED;
        ta.dispatchEvent(new Event('input', {bubbles:true}));
        ta.focus();
        try{ ta.setSelectionRange(ta.value.length, ta.value.length); }catch(e){}
      }
      Tour.tautSeed = TOUR_TAUT_SEED;
      Tour.tautInitial = (window.Tautology && Tautology.analyze) ? Tautology.analyze(TOUR_TAUT_SEED).count : 1;
      if(typeof updateTautIndicator === 'function') updateTautIndicator();
    },
    target(){
      const panel = document.getElementById('taut-panel');
      if(panel && !panel.hasAttribute('hidden')) return tourVisible('.taut-hl[data-taut-dup]') || tourVisible('#taut-panel');
      return tourVisible('#taut-pill') || tourVisible('#composer-ta');
    },
    text(){
      const panel = document.getElementById('taut-panel');
      if(panel && !panel.hasAttribute('hidden')){
        return '<p>Теперь тапните по <b>подсветке повтора</b>. Лишнее слово исчезнет одним нажатием — а если передумаете, в тосте будет «Вернуть».</p>';
      }
      return '<p>В поле ввода уже подставлен абзац с намеренными повторами имени и слова. Нажмите <b>пилюлю «Повторы»</b> над полем.</p>';
    },
    done(){
      const ta = document.getElementById('composer-ta');
      if(!ta || ta.value === Tour.tautSeed) return false;
      return !!window.Tautology && Tautology.analyze(ta.value).count < Tour.tautInitial;
    },
    skip(){ tourEnsureChat(); }
  },
  {
    id:'vibe', icon:'vibe', title:'Атмосфера сцен',
    onEnter(){
      closeTopicSheet();
      if(typeof toggleEmojiPanel==='function') toggleEmojiPanel(false);
      if(typeof closeTautPanel==='function') closeTautPanel();
      tourEnsureChat();
      tourSeedScenario();
      const ta = document.getElementById('composer-ta');
      if(ta && ta.value){ ta.value=''; ta.dispatchEvent(new Event('input',{bubbles:true})); }
      tourScrollTo(0);
      Tour.sceneScrollStart = window.scrollY;
    },
    target(){
      const msgs = tourMsgs(); if(!msgs.length) return null;
      const first = msgs[0], last = msgs[msgs.length-1];
      const dlg = tourVibeDialog();
      if(dlg){
        const needFirst = !tourHasVibe(first, 'rain+snow');
        const desired = needFirst ? 'sleet' : 'ny';
        const preset = dlg.querySelector(`[data-preset="${esc(desired)}"]`);
        if(preset && !preset.classList.contains('on')) return preset;
        return dlg.querySelector('[data-v="save"]') || preset;
      }
      if(!tourHasVibe(first, 'rain+snow')) return tourVibeBtn(first.id);
      if(!tourHasVibe(last, 'snow+lights')) return tourVibeBtn(last.id);
      return null;
    },
    text(){
      const msgs = tourMsgs(); if(!msgs.length) return '<p>Готовим учебную переписку…</p>';
      const first = msgs[0], last = msgs[msgs.length-1];
      const dlg = tourVibeDialog();
      if(dlg){
        const needFirst = !tourHasVibe(first, 'rain+snow');
        return needFirst
          ? '<p>Выберите пресет <b>«Снегодождь»</b> и нажмите <b>«Сохранить сцену»</b>.</p>'
          : '<p>Для нижнего сообщения выберите <b>«Новогодний вайб»</b> и сохраните сцену.</p>';
      }
      if(!tourHasVibe(first, 'rain+snow')){
        return '<p>В учебный чат добавлены сообщения. У <b>первого сообщения</b> нажмите <b>значок атмосферы</b> (искры под пузырём) → пресет <b>«Снегодождь»</b>.</p>';
      }
      if(!tourHasVibe(last, 'snow+lights')){
        return '<p>Теперь у <b>нижнего сообщения</b> нажмите тот же <b>значок атмосферы</b> и повесьте <b>«Новогодний вайб»</b>.</p>';
      }
      return '<p>Оба якоря на месте. <b>Пролистайте чат</b> — погода плавно сменится. Или откройте «⋯» → <b>«Читать как полотно»</b>.</p>';
    },
    done(){
      const msgs = tourMsgs(); if(msgs.length < 2) return false;
      const first = msgs[0], last = msgs[msgs.length-1];
      if(!(tourHasVibe(first, 'rain+snow') && tourHasVibe(last, 'snow+lights'))) return false;
      if(ui.reader) return true;
      /* Листать можно в любую сторону — раньше шаг требовал прокрутки уже
         после обоих якорей и на телефоне упирался в низ страницы. */
      if(Math.abs(window.scrollY - (Tour.sceneScrollStart || 0)) > 80) return true;
      return document.documentElement.scrollHeight <= window.innerHeight + 40;
    },
    skip(){ tourEnsureChat(); }
  },
  {
    id:'msgmenu', icon:'dots', title:'Действия с сообщением',
    onEnter(){
      closeTopicSheet();
      tourEnsureChat();
      tourSeedScenario();
      if(typeof closeMenu === 'function') closeMenu();
      tourScrollTo(0);
    },
    target(){
      const menu = tourVisible('.menu');
      if(menu) return menu;
      const msgs = tourMsgs(); if(!msgs.length) return null;
      const id = Tour.firstMsgId || msgs[0].id;
      return tourVisible(`#msg-list .msg[data-id="${esc(id)}"] .ava`) || tourVisible('#msg-list .msg .ava');
    },
    text(){
      return '<p>У сообщения снизу всего три значка: сердечко, ответ и атмосфера. Остальное спрятано, чтобы не мешать читать.</p>'
        + '<p><b>Нажмите и удерживайте палец</b> на аватаре сообщения — круглом значке слева от пузыря. Через полсекунды откроется меню: скопировать, редактировать, «мимо полотна», пинборд, удалить.</p>'
        + '<div class="tc-tip">На компьютере то же самое — правый клик по аватару. Короткий тап по аватару показывает переписку только этого автора.</div>';
    },
    done(){ return !!document.querySelector('.menu'); },
    skip(){ if(typeof closeMenu === 'function') closeMenu(); tourEnsureChat(); }
  },
  {
    id:'archive', icon:'archive', title:'Архивация',
    onEnter(){
      if(typeof closeMenu === 'function') closeMenu();
      tourEnsureChat();
    },
    target(){
      const sheet = document.getElementById('topic-sheet');
      if(sheet && sheet.classList.contains('show')){
        return tourVisible('#topic-sheet [data-action="close-topic"]') || tourVisible('#topic-sheet [data-action="reopen-topic"]');
      }
      return tourVisible('[data-action="topic-hub"]');
    },
    text(){
      const sheet = document.getElementById('topic-sheet');
      if(sheet && sheet.classList.contains('show')){
        return '<p>Завершим цикл: в секции <b>«Архив и опасное»</b> нажмите <b>«В архив»</b>.</p>';
      }
      return '<p>Остался последний шаг. Нажмите <b>«⋯»</b> в шапке, затем <b>«В архив»</b>.</p>';
    },
    done(){
      const t = tourTopic();
      return !!(t && t.status === 'archived');
    },
    skip(){ tourEnsureChat(); }
  }
];

/* ---------- финал и очистка ---------- */
function tourCleanupData(){
  const ids = new Set();
  state.topics.forEach(t=>{ if(t.tour || t.id === Tour.topicId) ids.add(t.id); });
  if(Tour.backup && Tour.backup.topicId) ids.add(Tour.backup.topicId);
  const wasTourTopic = !!(ui.topicId && ids.has(ui.topicId));
  Tour.active = false;
  window.__tourActive = false;
  Tour.completed = false;
  if(ids.size){
    state.topics = state.topics.filter(t=>!ids.has(t.id) && !t.tour);
    state.messages = state.messages.filter(m=>!ids.has(m.topicId) && !m.tour);
  } else {
    state.messages = state.messages.filter(m=>!m.tour);
  }
  tourRemoveSticker();
  closeModal();
  closeTopicSheet();
  closeDrawer();
  if(typeof closeMenu === 'function') closeMenu();
  if(typeof toggleEmojiPanel === 'function') toggleEmojiPanel(false);
  if(typeof closeTautPanel === 'function') closeTautPanel();
  if(wasTourTopic || !ui.topicId || !topicById(ui.topicId)){
    ui.topicId = null; ui.reader = false; ui.editingId = null;
    ui.selectMode = false; if(ui.selected) ui.selected.clear();
  }
  if(Tour.backup && Tour.backup.prefs) tourRestorePrefs(Tour.backup.prefs);
  LS.del(TOUR_KEY);
  Tour.topicId = null;
  Tour.scenarioSeeded = false;
  Tour.firstMsgId = null; Tour.lastMsgId = null;
  Tour.sceneScrollStart = null;
  Tour.backup = null;
  tourPlaceSpot(null);
  try{ renderHeader(); renderFooter(); renderGallery(); persist(); }catch(e){}
}
function tourFinish(){
  if(Tour.completed) return;
  Tour.completed = true;
  if(Tour.poll){ clearInterval(Tour.poll); Tour.poll = 0; }
  tourCleanupData();
  Tour.completed = true;
  LS.set(TOUR_DONE_KEY, true);
  tourRenderFinal();
  play('success');
}
function tourExit(){
  if(!Tour.active){ tourCloseOverlay(); return; }
  if(Tour.poll){ clearInterval(Tour.poll); Tour.poll = 0; }
  tourCleanupData();
  tourCloseOverlay();
  toast('Тур остановлен — временные данные удалены', {icon:'check'});
}
function tourCloseOverlay(){
  if(Tour.poll){ clearInterval(Tour.poll); Tour.poll = 0; }
  const root = document.getElementById('tour-root');
  if(root) root.remove();
  Tour.targetEl = null;
  Tour.targetKey = '';
  Tour.lastText = '';
}

/* ---------- запуск ---------- */
function tourStart(){
  if(!state) return;
  if(Tour.active){ toast('Тур уже идёт', {icon:'spark'}); return; }
  if(Tour.completed) tourCloseOverlay();
  closeDrawer(); closeModal(); closeTopicSheet();
  if(typeof closeMenu === 'function') closeMenu();
  Tour.active = true;
  window.__tourActive = true;
  Tour.completed = false;
  Tour.stepIndex = 0;
  Tour.advancing = false;
  Tour.topicId = null;
  Tour.scenarioSeeded = false;
  Tour.tautSeed = ''; Tour.tautInitial = 0;
  Tour.firstMsgId = null; Tour.lastMsgId = null;
  Tour.sceneScrollStart = null;
  Tour.targetEl = null; Tour.targetKey = ''; Tour.lastText = '';
  Tour.backup = {at:Date.now(), prefs:tourPrefsSnapshot(), topicId:null, stickerId:TOUR_STICKER_ID};
  LS.set(TOUR_KEY, Tour.backup);
  tourAddSticker();
  if(ui.view !== 'gallery'){
    ui.topicId = null; ui.reader = false;
    goGallery();
  } else {
    renderGallery();
  }
  tourEnsureUI();
  tourGo(0);
  if(Tour.poll) clearInterval(Tour.poll);
  Tour.poll = setInterval(tourTick, 260);
  play('success');
}

/* ---------- защита реального архива во время тура ---------- */
document.addEventListener('click', e => {
  if(!Tour.active) return;
  const block = (msg) => { e.preventDefault(); e.stopPropagation(); if(msg) toast(msg, {icon:'shield'}); };

  if(e.target.closest('[data-sticker-add]')){
    block('В туре доступен готовый тренировочный стикер — библиотека не меняется');
    const st = document.querySelector(`[data-sticker-send="${esc(TOUR_STICKER_ID)}"]`);
    if(st) try{ st.scrollIntoView({block:'center', behavior:'smooth'}); }catch(_){}
    return;
  }
  if(e.target.closest('[data-sticker-del]')){ block('В туре библиотека стикеров не меняется'); return; }

  const nt = e.target.closest('[data-action="new-topic"]');
  if(nt){
    const step = Tour.steps[Tour.stepIndex];
    if(step && step.id === 'ideas'){ e.preventDefault(); e.stopPropagation(); tourCreateTopic(); }
    else block('Во время тура создаём только тренировочную тему');
    return;
  }
  const realTopic = e.target.closest('[data-action="open-topic"]');
  if(realTopic && realTopic.dataset.id !== Tour.topicId){ block('Сначала завершите или выйдите из тура — архив защищён'); return; }
  if(e.target.closest('[data-action="open-work"]')){ block('Во время тура рабочий чат закрыт'); return; }
  if(e.target.closest('[data-action="delete-topic"], [data-action="wipe"], [data-action="empty-reseed"], [data-action="open-import"]')){
    block('Это действие недоступно в туре — настоящий архив защищён');
  }
}, true);

document.addEventListener('click', e => {
  if(e.target.closest('[data-tour-start]')){ e.preventDefault(); tourStart(); }
});

/* ---------- приглашение после обновления ---------- */
function tourDone(){ return LS.get(TOUR_DONE_KEY, false) === true; }
function tourPromptSeen(){ return LS.get(TOUR_PROMPT_KEY, '') === TOUR_RELEASE; }
function tourInviteMaybe(){
  if(!state || !identity || Tour.active || tourDone() || tourPromptSeen()) return;
  if(ui.view === 'thread') return;
  if(!state.topics.some(t=>!t.bot && !t.local)) return;
  const mr = document.getElementById('modal-root');
  if(mr && mr.children.length) return;
  LS.set(TOUR_PROMPT_KEY, TOUR_RELEASE);
  tourInviteRender();
}
function tourInviteRender(){
  const root = document.getElementById('modal-root');
  if(!root) return;
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog tour-invite" role="dialog" aria-modal="true" aria-labelledby="tour-invite-title">
    <div class="dlg-head"><span class="tour-invite-ico">${icon('spark',18)}</span><h3 id="tour-invite-title">Что нового?</h3><button class="icon-btn" type="button" data-tour-invite-close aria-label="Закрыть">${icon('x',18)}</button></div>
    <div class="dlg-body">
      <p style="color:var(--ink2);font-weight:600;margin:0 0 10px">В «Чае на двоих» есть <b>интерактивный тур из семи шагов</b>: всё можно потрогать своими руками, не трогая настоящий архив.</p>
      <div class="tour-invite-steps">
        <span class="tour-invite-step">${icon('board',12)} Идеи и Доска</span>
        <span class="tour-invite-step">${icon('menu',12)} Единое меню</span>
        <span class="tour-invite-step">${icon('image',12)} Смайлы и стикеры</span>
        <span class="tour-invite-step">${icon('search',12)} Повторы</span>
        <span class="tour-invite-step">${icon('vibe',12)} Атмосфера</span>
        <span class="tour-invite-step">${icon('dots',12)} Действия</span>
        <span class="tour-invite-step">${icon('archive',12)} Архив</span>
      </div>
      <div class="d-note">Тур идёт в локальной песочнице: тема, сообщения и стикер удалятся при выходе. Настоящий архив и Supabase не затрагиваются.</div>
    </div>
    <div class="dlg-foot">
      <button class="btn btn-soft" type="button" data-tour-invite-close>Позже</button>
      <button class="btn btn-primary" type="button" data-tour-start>${icon('spark',15)} Пройти тур</button>
    </div>
  </div></div>`;
  const close = ()=>{ closeModal(); play('ui'); };
  root.querySelectorAll('[data-tour-invite-close]').forEach(b=>b.addEventListener('click', close));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
  setTimeout(()=>{ const b=root.querySelector('[data-tour-start]'); if(b) b.focus(); }, 80);
}

setTimeout(tourInviteMaybe, 1500);

/* ---------- входы: настройки, справка, меню инструментов ---------- */
const _tourRenderDrawer = renderDrawer;
renderDrawer = function(){
  _tourRenderDrawer.apply(this, arguments);
  const d = document.getElementById('drawer');
  if(!d) return;
  const body = d.querySelector('.drawer-body');
  if(!body || body.querySelector('[data-tour-start]')) return;
  const sec = document.createElement('div');
  sec.className = 'd-section';
  sec.innerHTML = `<h4>${icon('spark',15)} Обучение</h4>
    <button type="button" class="btn btn-primary tour-launch" data-tour-start>${icon('spark',16)} Интерактивный тур: что нового</button>
    <div class="d-note">Семь шагов в песочнице: идеи, меню, смайлы и стикеры, повторы, атмосфера, действия с сообщением, архив. Настоящий архив и облако не затрагиваются. Отдельная карточка — про «Рабочее», чат с программой.</div>`;
  body.insertBefore(sec, body.firstChild);
};
const _tourOpenHelp = openHelp;
openHelp = function(){
  _tourOpenHelp.apply(this, arguments);
  const body = document.querySelector('#modal-root .dlg-body');
  if(!body || body.querySelector('[data-tour-start]')) return;
  const cta = document.createElement('div');
  cta.className = 'tour-help-cta';
  cta.innerHTML = `<div class="thc-txt"><b>Интерактивный тур: что нового</b><span>Пройдите семь шагов своими руками в безопасной песочнице.</span></div><button type="button" class="btn btn-primary btn-sm" data-tour-start>${icon('spark',15)} Начать тур</button>`;
  body.insertBefore(cta, body.firstChild);
};

/* ---------- очистка прерванного тура после перезагрузки ---------- */
function tourBootCleanup(){
  if(!state) return;
  const backup = LS.get(TOUR_KEY, null);
  const ids = new Set(state.topics.filter(t=>t.tour).map(t=>t.id));
  if(backup && backup.topicId) ids.add(backup.topicId);
  if(!ids.size && !backup) return;
  state.topics = state.topics.filter(t=>!ids.has(t.id) && !t.tour);
  state.messages = state.messages.filter(m=>!ids.has(m.topicId) && !m.tour);
  if(backup && backup.prefs) tourRestorePrefs(backup.prefs);
  LS.del(TOUR_KEY);
  if(ui.topicId && ids.has(ui.topicId)){ ui.topicId = null; ui.reader = false; }
  tourRemoveSticker();
  try{ renderHeader(); renderFooter(); renderGallery(); persist(); }catch(e){}
  setTimeout(()=>{ try{ toast('Незавершённый тур убран — архив чист', {icon:'shield'}); }catch(e){} }, 500);
}
setTimeout(tourBootCleanup, 0);

window.tourStart = tourStart;
window.__tour = {
  start:tourStart,
  invite:tourInviteMaybe,
  exit:tourExit,
  active:()=>Tour.active,
  step:()=>Tour.stepIndex,
  completed:()=>Tour.completed,
  topicId:()=>Tour.topicId,
  state:Tour
};
