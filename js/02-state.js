'use strict';
/* ---------- состояние ---------- */
const CLOUD_DEFAULTS = {url:'', key:''};
let state = null;
let identity = LS.get(K.id, null);
let deviceId = LS.get(K.device, null);
if(!deviceId){ deviceId = uuid(); LS.set(K.device, deviceId); }
const prefs = LS.get(K.prefs, {sort:'manual', authorByTopic:{}, drafts:{}});
if(!prefs.drafts) prefs.drafts={};
if(!prefs.authorByTopic) prefs.authorByTopic={};
if(!prefs.sort) prefs.sort='manual';
if(!prefs.readPos) prefs.readPos={};
if(typeof prefs.tgBot!=='string') prefs.tgBot='';
if(!prefs.drawerSections) prefs.drawerSections={};

/* ---------- надгробия ----------
   Удаление офлайн доезжает до облака не сразу, а poll/realtime всё это время
   возвращают ещё живую строку — без метки удалённое сообщение воскресает.
   Метка живёт неделю: этого хватает, чтобы отсечь запоздавшие ответы. */
const TOMB_TTL = 7*86400000, TOMB_MAX = 3000;
function tombMaps(){
  if(!prefs.tomb || typeof prefs.tomb!=='object') prefs.tomb={m:{}, t:{}};
  if(!prefs.tomb.m || typeof prefs.tomb.m!=='object') prefs.tomb.m={};
  if(!prefs.tomb.t || typeof prefs.tomb.t!=='object') prefs.tomb.t={};
  return prefs.tomb;
}
const tombKind = kind => (kind==='topic'||kind==='topics') ? 't' : 'm';
function pruneTombs(){
  const all = tombMaps(), cut = Date.now()-TOMB_TTL;
  Object.keys(all).forEach(k=>{
    const map = all[k];
    Object.keys(map).forEach(id=>{ if(!(Number(map[id])>cut)) delete map[id]; });
    const ids = Object.keys(map);
    if(ids.length > TOMB_MAX) ids.sort((a,b)=>map[a]-map[b]).slice(0, ids.length-TOMB_MAX).forEach(id=>delete map[id]);
  });
}
function tombAdd(kind, ids){
  const map = tombMaps()[tombKind(kind)], now = Date.now();
  (Array.isArray(ids)?ids:[ids]).forEach(id=>{ if(id) map[id]=now; });
  pruneTombs();
  if(!LS.set(K.prefs, prefs)) ui.quotaWarned = true;
}
function isTomb(kind, id){
  if(!id) return false;
  return Number(tombMaps()[tombKind(kind)][id]) > 0;
}
/* Осознанно вернули строку (undo удаления, импорт, пересоздание) — метку снимаем,
   иначе правки этой строки с другого устройства будут отфильтрованы неделю. */
function tombClear(kind, ids){
  const map = tombMaps()[tombKind(kind)];
  let changed = false;
  (Array.isArray(ids)?ids:[ids]).forEach(id=>{ if(id && map[id]){ delete map[id]; changed = true; } });
  if(changed) LS.set(K.prefs, prefs);
  return changed;
}
function tombIds(kind){
  pruneTombs();
  return Object.keys(tombMaps()[tombKind(kind)]);
}

let draftTimer = 0, pendingDraft = null;
function commitDraft(){
  if(!pendingDraft) return;
  prefs.drafts[pendingDraft.topicId] = pendingDraft.value;
  const ok = LS.set(K.prefs, prefs);
  if(!ok){
    ui.quotaWarned = true;
    if(window.StorageGuard) StorageGuard.fail('localStorage');
    return;
  }
  pendingDraft = null;
}
function saveDraft(){
  if(!ui.topicId) return;
  const topicId = ui.topicId;
  const value = (document.getElementById('composer-ta') || {}).value || '';
  if(pendingDraft && pendingDraft.topicId !== topicId) commitDraft();
  pendingDraft = {topicId, value};
  clearTimeout(draftTimer);
  draftTimer = setTimeout(()=>{ draftTimer = 0; commitDraft(); }, 300);
}
function flushDraft(){
  if(draftTimer){ clearTimeout(draftTimer); draftTimer = 0; }
  commitDraft();
}
const ui = {
  view:'gallery', topicId:null, q:'', mq:'', author:'all', sort:prefs.sort||'manual',
  selectMode:false, selected:new Set(), expanded:new Set(),
  editingId:null, editDraft:'', attach:null, attachs:[], galleryScroll:0,
  connecting:false, onlineFriends:{}, pasteText:null, quotaWarned:false, replyTo:null,
  reader:false, statusFilter:prefs.statusFilter||'all', aside:false
};
let cloud = { client:null, channel:null, subscribed:false, creds:LS.get(K.cloud, CLOUD_DEFAULTS) };
let cloudDown = false;
let cloudProbeErrors = 0;

function persist(){
  let migrated = null;
  if(window.Media && state){
    if(cloud.client && cloud.userEmail && !cloud.needsLogin && typeof Media.migratePublicState === 'function')
      migrated = Media.migratePublicState(state);
    Media.sanitizeState(state);
  }
  const ok = LS.set(K.data, {v:1, profiles:state.profiles, settings:state.settings, topics:state.topics, messages:state.messages});
  if(migrated && migrated.count){
    /* Тост — только один раз на устройство: дальше миграция идёт молча. */
    if(!prefs.publicMigratedAt){
      prefs.publicMigratedAt = Date.now();
      LS.set(K.prefs, prefs);
      if(typeof toast === 'function')
        toast(`Старые публичные ссылки переведены в приватные: ${migrated.count}`, {icon:'cloud',dur:6000});
    }
    if(typeof dbUpdateMsg === 'function') migrated.messages.forEach(m => dbUpdateMsg(m));
    if(typeof dbUpdateTopic === 'function') migrated.topics.forEach(t => dbUpdateTopic(t));
  }
  if(!ok){
    ui.quotaWarned = true;
    if(window.StorageGuard) StorageGuard.fail('localStorage');
    else toast('Хранилище браузера переполнено. Сделайте экспорт и освободите место.', {icon:'warning', dur:8000});
  }
  return ok;
}
function savePrefs(){ prefs.sort = ui.sort; LS.set(K.prefs, prefs); }
const P = k => state.profiles[k] || {name:k==='a'?'Первая':'Вторая', emoji:'🫖', color:'rose'};
const topicById = id => state.topics.find(t=>t.id===id);
const msgById = id => state.messages.find(m=>m.id===id);
const topicMsgs = id => state.messages.filter(m=>m.topicId===id).sort((a,b)=>a.ts-b.ts);
const lastTs = id => { const mm = topicMsgs(id); return mm.length ? mm[mm.length-1].ts : 0; };

/* ---------- «Рабочее»: локальный чат с программой ---------- */
const WORK_ID = 'work-bot';
const isLocalTopic = id => { if(!state) return false; const t = state.topics.find(x=>x.id===id); return !!(t && (t.local || t.bot)); };
function ensureWorkTopic(){
  if(!state) return null;
  let dirty = false;
  if(!state.profiles.bot){ state.profiles.bot = {name:'Рабочий', emoji:'🛠', color:'teal'}; dirty = true; }
  let t = state.topics.find(x=>x.id===WORK_ID);
  if(!t){
    t = { id:WORK_ID, title:'Рабочее', desc:'Чат с программой: пришлите картинку — сохраню стикер и привяжу подсказку для вызова.', cover:'art:tea', sort:-100, createdAt:Date.now(), status:'active', stage:'fic', notes:[], pins:{}, local:true, bot:true, botPending:null };
    state.topics.push(t);
    state.messages.push({id:uuid(), topicId:WORK_ID, author:'bot', body:'Привет! Пришли картинку — сохраню её как стикер и привяжу подсказку для вызова. Команды: «список», «помощь».', image:'', ts:Date.now(), editedAt:null, reactions:{}, replyTo:null});
    dirty = true;
  } else {
    t.local = true; t.bot = true;
  }
  if(dirty) persist();
  return t;
}

/* ---------- демо-архив ---------- */
function seedState(){
  const D = (d,h,m=0)=>{ const t=new Date(); t.setDate(t.getDate()-d); t.setHours(h,m,0,0); return t.getTime(); };
  const T = i => `a0000000-0000-4000-8000-00000000000${i}`;
  let mi = 0;
  const M = (t,author,d,h,m,body,opts={}) => ({
    id:`b0000000-0000-4000-8000-${String(++mi).padStart(12,'0')}`,
    topicId:T(t), author, body, image:opts.image||'', ts:D(d,h,m),
    editedAt:opts.edited?D(d,h,m)+40*60000:null, reactions:opts.re||{}
  });
  const longPost =
`Сохранила целиком наш вчерашний разбор, чтобы не потерялся в потоке.

Итак, диагноз: год приложений, словарик растёт, а рот молчит. Классическое плато: узнаём больше, чем производим. Значит, лечим производством.

План «还没, но скоро»:
1. Каждый день — три предложения вслух о своём реальном дне. Не «кошка ест рыбу», а «я ещё не сдала отчёт, потому что заказчик опять поменял плитку». Живое запоминается.
2. 还没 — конструкция недели. 我还没吃饭 — я ещё не ела. 他还没来过这里 — он ещё не был здесь. 我们还没看完这部电影 — мы ещё не досмотрели этот фильм. «Ещё не» вместо «не» — половина смысла жизни студента.
3. Раз в неделю — длинное сообщение друг другу на китайском. Пусть коряво. Ошибки — это черновик беглости.
4. HelloChinese оставляем за разговорный подход, Duolingo — только разминка в метро, Laoshi — для слов, которые реально хотим сказать.
5. Ищем разговорный клуб или созвон с носителем. Страшно — значит, туда.

И главное правило: не сравниваем свой год с чужими тридцатью. Мы не «застряли», мы 还没说流利 — ещё не заговорили свободно. Разница огромная.

P.S. Если сорвёмся — штрафуем себя молочным чаем. Да, штраф такой штраф. 加油, 波丽娜!`;
  return {
    v:1,
    profiles:{ a:{name:'Полина', emoji:'🌸', color:'rose'}, b:{name:'Стас', emoji:'🌙', color:'teal'} },
    settings:{ theme:'latte', sound:true },
    topics:[
      {id:T(1), title:'Коко — королева девятого этажа', desc:'Хроники самой мягкой начальницы квартиры: вес, драма с вычёсыванием и игнор дорогих игрушек.', cover:'art:cat', sort:0, createdAt:D(20,10)},
      {id:T(2), title:'中文角 · 还没 и наше плато', desc:'Учим китайский вдвоём и не даём друг другу слиться. Конструкция недели и штрафы молочным чаем.', cover:'art:hanzi', sort:1, createdAt:D(18,12)},
      {id:T(3), title:'Квартира мечты: ванная как спа', desc:'Чертежи, терракотовая плитка и душевая система с миллионом режимов. Инженерный подход к мечте.', cover:'art:flat', sort:2, createdAt:D(16,9)},
      {id:T(4), title:'Питерские вылазки', desc:'Маршруты, крыши, мосты и где лучший молочный чай. Термос обязателен.', cover:'art:spb', sort:3, createdAt:D(15,15)},
      {id:T(5), title:'ATEEZ · свет в наушниках', desc:'Эстетика, камбэки и Ёсан, который просто существует — и этого достаточно.', cover:'art:stage', sort:4, createdAt:D(10,20)}
    ],
    messages:[
      M(1,'b',6,11,2,'Ну что, как ваша величество сегодня? Всё ещё игнорирует дорогущую лежанку и спит на клавиатуре?'),
      M(1,'a',6,11,9,'Игнорирует! Зато взвешивание прошло официально: 3,96 кг. Ровно. Я записала в блокнот, как будто это результаты приёмки объекта 😂 Вычёсывание — по-прежнему драма в трёх актах: шипение, побег, обида.',{re:{b:true}}),
      M(1,'b',6,11,15,'3,96 — идеальная боевая масса. Коко — это имя и диагноз одновременно. А помнишь, как ты её мыла?'),
      M(1,'a',6,11,24,'Один раз за всю жизнь! Когда забрали с улицы. С тех пор она моется сама и считает, что вода — это унижение. Кстати, мататаби-игрушку на верёвочке оценила взглядом и ушла. Критик.'),
      M(1,'b',5,19,40,'Нашла открытку — это буквально она на подоконнике, только луна крупнее:',{image:'art:cat', re:{a:true}}),
      M(1,'b',1,13,5,'Передай её величеству, что я скучаю и привезу вкусняшки в субботу 🐟'),
      M(2,'a',9,20,10,'Так, честный отчёт: год в HelloChinese и Duolingo, а говорю как студент первого урока. Плато. 我还没放弃 (я ещё не сдалась), но близко 😅'),
      M(2,'b',9,20,18,'还没 — это вообще наша мантра. 我们还没失败! Давай правило: кто пропустил день — пишет три предложения с 还没 и длинное сообщение-исповедь. Голосовых тут нет, так что страдаем письменно 😄'),
      M(2,'a',8,21,14,longPost,{edited:true, re:{a:true,b:true}}),
      M(2,'b',7,9,30,'波丽娜, ты заметила? Ты уже думаешь конструкциями, а не словами. Это и есть выход с плато. 加油!'),
      M(2,'a',3,14,45,'Сегодня в кафе мысленно заказала молочный чай: 我要一杯奶茶, пожалуйста 😌 Кассир не понял, но Вселенная зачла.'),
      M(2,'b',2,18,2,'奶茶 — это святое. Суббота: чай, потом разговорная практика. 还没准备好? Уже поздно, я записала нас обеих 😈',{re:{a:true}}),
      M(3,'a',12,10,5,'Официально: копилка на квартиру пополняется, ОФЗ капают, цель всё ближе. И я уже знаю, с чего начну — с санузла. Инженер внутри меня ликует.'),
      M(3,'b',12,10,12,'Начни с главного: душевая система с тропическим душем, каскадом и ручным режимом? Я тебя знаю 😄'),
      M(3,'a',11,22,40,'Ты меня знаешь слишком хорошо. Хочу ВСЕ режимы. Чтобы вода делала массаж, туман, тропики и «дождик в Питере, но тёплый». Ванна — отдельная религия.',{re:{b:true}}),
      M(3,'b',10,17,25,'Накидала мудборд в чертёжном стиле. Оцени масштаб мечтаний:',{image:'art:flat'}),
      M(3,'a',10,17,41,'Это прекрасно. Плитку хочу тёплую: терракота и крем, чтобы даже в ноябре там было лето. И полотенцесушитель размером с радиатор — я же мёрзну всегда.'),
      M(3,'b',4,12,50,'Записала в реестр требований: 1) вода везде 2) тепло всегда 3) красиво как в спа. Утверждаю печатью 🔏',{re:{a:true}}),
      M(4,'b',15,16,0,'План на выходные: гуляем до заката, потом греться. Ты только не говори опять «мне холодно» через десять минут 😄'),
      M(4,'a',15,16,7,'Я не говорю «мне холодно». Я говорю «Питер, ты испытываешь мою любовь». Но да, через десять минут. Возьму термос с молочным чаем — компромисс.'),
      M(4,'b',14,21,30,'Вид с той крыши, куда нас почти пустили. Закат был как обещание:',{image:'art:roofs', re:{a:true}}),
      M(4,'a',13,9,15,'Сохранила навсегда. Вот за это я и люблю этот город: он мёрзлый, серый, а потом выдаёт такое небо, что прощаешь всё.'),
      M(4,'b',6,13,20,'Кстати, нашла место, где молочный чай и рис с мясом в одном меню. Это же твой личный рай?'),
      M(4,'a',5,19,5,'Это не рай, это адрес, который надо записать золотом. Идём в субботу после китайского. 还没去过 — уже идём.',{re:{b:true}}),
      M(5,'b',8,23,10,'Смотрела вчера выступление ATEEZ и поняла: мне не нужен сюжет, мне нужны восемь человек, свет и мурашки. Ты была права. Вот, с этого началось: https://www.youtube.com/results?search_query=ATEEZ+live — дальше я пропала.'),
      M(5,'a',8,23,22,'ДОБРО ПОЖАЛОВАТЬ. Я же говорила: это не про фандомные обязанности, это чистая эстетика. Ёсан просто стоит у края сцены — и всё, композиция идеальная.',{re:{b:true}}),
      M(5,'b',7,12,40,'姜吕尚 — китайское имя Ёсана, я запомнила! Звучит как имя генерала из исторической дорамы 😄'),
      M(5,'a',7,12,55,'А по-моему оно звучит как «имбирь-лю-шан», я каждый раз улыбаюсь и хочу чай. Признаю: ассоциации у меня странные. Но лицо-то какое.'),
      M(5,'b',3,20,15,'Собрала тебе открытку: свет, боке и восемь точек на сцене. Как ты любишь:',{image:'art:stage', re:{a:true}}),
      M(5,'a',1,10,30,'Это в рамку и на стену будущей квартиры. Рядом с чертежом ванной. Приоритеты расставлены.')
    ]
  };
}
function loadState(){
  const saved = LS.get(K.data, null);
  if(saved && saved.v===1 && Array.isArray(saved.topics)){ state = saved; }
  else { state = seedState(); persist(); }
}
