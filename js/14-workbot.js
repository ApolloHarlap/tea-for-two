'use strict';
/* ---------- «Рабочее»: чат с программой ----------
   Локальный системный тред: картинка → стикер → подсказка-триггер.
   Без ИИ и без облака: только правила формата, размера и дубликатов.
*/
const WB_SKIP = ['без подсказки','без подсказки.','пропустить','/skip','-'];

function workNormTrigger(s){
  return String(s||'').trim().replace(/\s+/g,' ').replace(/^["«»'“”]+|["«»'“”]+$/g,'');
}
function workStickerById(id){ return stickerCache.find(s => s.id === id) || null; }
function workFindByTrigger(trig, exceptId){
  const k = workNormTrigger(trig).toLowerCase();
  if(!k) return null;
  return stickerCache.find(s => s.id !== exceptId && (s.trigger||'').toLowerCase() === k) || null;
}
function botSay(text){
  ensureWorkTopic();
  const m = {id:uuid(), topicId:WORK_ID, author:'bot', body:text, image:'', ts:Date.now(), editedAt:null, reactions:{}, replyTo:null};
  state.messages.push(m); persist(); dbInsertMsgs([m]);
  if(ui.view==='thread' && ui.topicId===WORK_ID) renderList(true);
  play('pop');
}
function workListText(){
  const list = stickerCache.filter(s => s.trigger).sort((a,b)=>a.trigger.localeCompare(b.trigger,'ru'));
  if(!list.length) return 'Пока нет стикеров с подсказками. Пришли картинку — и я попрошу подсказку.';
  return `Стикеры с подсказками (${list.length}):\n` + list.map(s=>`• «${s.trigger}» — ${s.name||'стикер'}`).join('\n');
}
function workHelpText(){
  return 'Как это работает:\n1. Пришли картинку (PNG, WebP или JPG, до 12 МБ, не меньше 32×32).\n2. Я сохраню её как стикер и спрошу подсказку.\n3. Напиши слово или фразу — стикер привяжется к ней.\n4. В любом чате при вводе этого слова появится подсказка со стикером.\n\nКоманды: «список», «удалить <подсказка>», «без подсказки».';
}
function workSayHelp(){ botSay(workHelpText()); }
function workSayList(){ botSay(workListText()); }

function workImageInfo(src){
  return new Promise((res, rej)=>{
    const img = new Image();
    img.onload = () => res({w:img.naturalWidth, h:img.naturalHeight});
    img.onerror = () => rej(new Error('bad-image'));
    img.src = src;
  });
}
async function workValidateImage(m){
  const raw = String(m.image||'');
  if(!raw) return {ok:false, reason:'в сообщении нет картинки'};
  if(raw.startsWith('art:')) return {ok:false, reason:'это встроенная открытка, а нужен PNG, WebP или JPG'};
  let src = raw;
  if(window.Media && (Media.isRef(raw) || Media.isCloudRef(raw))){
    src = await Media.toDataUrl(raw);
    if(!src || !src.startsWith('data:image/')) return {ok:false, reason:'не удалось прочитать картинку из хранилища'};
  }
  if(raw.startsWith('file:')){
    try{
      const f = JSON.parse(raw.slice(5));
      if(!String(f.t||'').startsWith('image/')) return {ok:false, reason:'это файл, а не картинка'};
      src = f.d;
      if(window.Media && (Media.isRef(src) || Media.isCloudRef(src))) src = await Media.toDataUrl(src);
    }catch(e){ return {ok:false, reason:'не удалось прочитать файл'}; }
  }
  if(src.startsWith('data:')){
    const mm = src.match(/^data:image\/([a-z0-9.+-]+);base64,/i);
    if(!mm) return {ok:false, reason:'поддерживаются PNG, WebP и JPG'};
    const mime = 'image/' + mm[1].toLowerCase();
    if(!/^image\/(png|webp|jpeg|jpg)$/.test(mime)) return {ok:false, reason:'поддерживаются PNG, WebP и JPG'};
    const bytes = Math.round((src.length - src.indexOf(',') - 1) * 3 / 4);
    if(bytes > 12*1024*1024) return {ok:false, reason:'файл больше 12 МБ'};
  } else if(!/^https?:\/\//i.test(src)){
    return {ok:false, reason:'не понимаю такой формат картинки'};
  }
  return {ok:true, src};
}

let workBusy = false;
async function workAcceptImage(m){
  if(workBusy){ botSay('Секунду, обрабатываю прошлую картинку…'); return; }
  workBusy = true;
  try{ await workAcceptImageNow(m); }
  finally{ workBusy = false; }
}
async function workAcceptImageNow(m){
  const t = ensureWorkTopic(); if(!t) return;
  if(t.botPending){
    if(workStickerById(t.botPending)){ botSay('Сначала закончим с прошлой картинкой: напиши подсказку для неё или «без подсказки».'); return; }
    t.botPending = null; persist();
  }
  const v = await workValidateImage(m);
  if(!v.ok){ botSay('Не принята, потому что ' + v.reason + '.'); return; }
  let info;
  try{ info = await workImageInfo(v.src); }
  catch(e){ botSay('Не принята, потому что не удалось прочитать картинку.'); return; }
  if(info.w < 32 || info.h < 32){ botSay('Не принята, потому что картинка слишком маленькая — нужно минимум 32×32.'); return; }
  let compressed;
  try{ compressed = await compressStickerSrc(v.src); }
  catch(e){ botSay('Не принята, потому что не удалось сжать картинку (возможно, она с другого сайта).'); return; }
  if(stickerCache.some(s => s.dataUrl === compressed)){
    botSay('Не принята, потому что такая картинка уже есть в библиотеке.');
    return;
  }
  const rec = { id:uuid(), pack:'personal', name:(m.sticker ? 'стикер' : 'картинка') + '-' + new Date().toISOString().slice(0,10), dataUrl:compressed, trigger:'', ts:Date.now() };
  stickerCache.unshift(rec);
  await stickerSave(rec);
  t.botPending = rec.id;
  persist();
  renderStickerGrid();
  botSay('Картинка принята. Хочешь добавить подсказку для вызова? Напиши слово или фразу. Если не нужна — напиши «без подсказки».');
}

function workHandleText(m){
  const t = ensureWorkTopic(); if(!t) return;
  const txt = String(m.body||'').trim();
  if(!txt) return;
  if(workBusy){ botSay('Секунду, обрабатываю картинку…'); return; }
  const low = txt.toLowerCase();

  if(low === 'список' || low === '/list'){ botSay(workListText()); return; }
  if(low === 'помощь' || low === '/help'){ botSay(workHelpText()); return; }
  const del = txt.match(/^(?:удалить|\/delete)\s+(.+)$/i);
  if(del){
    const trig = workNormTrigger(del[1]);
    const rec = stickerCache.find(s => (s.trigger||'').toLowerCase() === trig.toLowerCase());
    if(!rec){ botSay(`Не нашла подсказку «${trig}».`); return; }
    stickerRemove(rec.id).then(()=>{
      renderStickerGrid(); renderStickerSuggest();
      botSay(`Удалено: «${trig}».`);
    });
    return;
  }

  if(t.botPending){
    const rec = workStickerById(t.botPending);
    if(!rec){ t.botPending = null; persist(); botSay('Не нашла этот стикер — возможно, он удалён. Пришли картинку заново.'); return; }
    if(WB_SKIP.includes(low)){
      t.botPending = null; persist(); renderStickerGrid();
      botSay('Хорошо, сохранила без подсказки. Стикер уже в библиотеке.');
      return;
    }
    const trig = workNormTrigger(txt);
    if(!trig){ botSay('Подсказка пустая. Напиши слово или фразу.'); return; }
    if(trig.length > 40){ botSay('Подсказка слишком длинная — до 40 символов.'); return; }
    const dup = workFindByTrigger(trig, rec.id);
    if(dup){ botSay(`Подсказка «${trig}» уже занята стикером «${dup.name||'без имени'}». Напиши другую.`); return; }
    rec.trigger = trig;
    stickerSave(rec);
    t.botPending = null; persist();
    renderStickerGrid(); renderStickerSuggest();
    botSay(`Готово: стикер привязан к «${trig}». Теперь при вводе этого слова появится подсказка.`);
    return;
  }

  botSay('Не поняла команду. Пришли картинку — сохраню её как стикер. Или напиши «список» / «удалить <подсказка>».');
}

function workBotOnMessage(m){
  if(!m || m.author === 'bot' || m.topicId !== WORK_ID) return;
  if(m.image){ workAcceptImage(m).catch(()=>botSay('Не принята, потому что не удалось обработать картинку.')); return; }
  workHandleText(m);
}
