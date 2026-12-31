'use strict';
/* Умный корректор тавтологий: только предпросмотр, без записи в базу. */
(function(){
  const MIN_CHARS = 60;
  const WINDOW_SENTENCES = 3;
  const WORD_RE = /[A-Za-zА-Яа-яЁё]+(?:[-’'][A-Za-zА-Яа-яЁё]+)*/g;

  const SERVICE = [
    'и','а','но','или','либо','не','ни','я','ты','он','она','оно','они','мы','вы',
    'это','этот','эта','эти','тот','та','те','все','всё','каждый','кто','что','как',
    'когда','если','пока','хотя','чтобы','потому','поэтому','значит','также','тоже',
    'только','даже','именно','уже','ещё','очень','слишком','почти','совсем','просто',
    'тут','там','где','куда','откуда','здесь','сейчас','потом','затем','теперь',
    'сегодня','вчера','завтра','всегда','никогда','иногда','снова','опять','вдруг',
    'наконец','конечно','наверное','возможно','может','кажется','пожалуй','рядом',
    'утром','днем','вечером','ночью','весной','летом','осенью','зимой','вскоре','позже','раньше','вначале','справа','слева','тихо','громко','быстро','медленно','странно','важно','вечер','утро','день','ночь','весна','лето','осень','зима',
    'вокруг','впереди','позади','наверху','внизу','однажды','сначала','после','перед',
    'через','между','около','возле','кроме','среди','для','без','при','про','над','под',
    'за','до','от','по','из','об','с','к','в','на','во','со','ко','обо',
    'который','которая','которое','которые','которого','которой','которым','которую',
    'которых','свой','своя','своё','свои','себя','себе','собой','меня','тебя','него',
    'неё','нее','них','нам','вам','им','ей','ему','его','её','ее','их','чем','тем','того','тому','свое','еще'
  ];
  const CONTENT_STARTERS = new Set([
    'сегодня','вчера','завтра','потом','затем','теперь','сейчас','здесь','там','тут',
    'где','куда','откуда','всегда','никогда','иногда','снова','опять','вдруг','наконец',
    'конечно','наверное','возможно','может','кажется','пожалуй','рядом','вокруг','впереди',
    'позади','наверху','внизу','однажды','сначала','утром','днем','вечером','ночью',
    'весной','летом','осенью','зимой','вскоре','позже','раньше','вначале','справа','слева',
    'тихо','громко','быстро','медленно','странно','важно','очень','слишком','почти',
    'совсем','просто','вечер','утро','день','ночь','весна','лето','осень','зима'
  ]);
  const NON_NAME = new Set(SERVICE);
  const STOP = new Set(SERVICE.filter(w => !CONTENT_STARTERS.has(w)));

  const ENDINGS = [
    'иями','ями','ами','ыми','ими','ого','ему','ому','его','ать','ять','ить','еть',
    'уть','ыть','ться','тся','ишь','ешь','ист','ина','ины','ине','ину','ние','ния',
    'нию','нием','нии','ний','ная','ное','ные','ного','ному','ным','ной','ную','ый',
    'ий','ой','ая','яя','ое','ее','ые','ие','ых','их','ым','им','ую','юю','ом','ем',
    'ах','ях','ам','ям','ов','ев','ёв','ел','ал','ял','ил','ул','ыл','ит','ет','ют',
    'ут','ат','ят','ла','ло','ли','ть','ся','сь','на','ин','у','ю','а','я','о','е',
    'ы','и','ь','й','л'
  ];
  const PREFIXES = ['пере','про','при','под','над','раз','рас','из','ис','вы','до','за','на','по','от','об'];
  const NAME_ENDINGS = [
    'ыми','ими','ого','ему','ому','его','ой','ей','ая','яя','ое','ее','ые','ие','ых',
    'их','ым','им','ую','юю','ом','ем','ах','ях','ам','ям','у','ю','а','я','о','е',
    'ы','и','ь','й'
  ];

  const norm = s => s.toLowerCase().replace(/ё/g, 'е');
  const isCap = s => /^[A-ZА-ЯЁ]/.test(s);

  function normalizeConsonant(s){
    if(!s) return s;
    const map = {х:'ш',к:'ч',г:'ж',з:'ж',с:'ш',т:'ч',д:'ж',б:'п'};
    const last = s[s.length - 1];
    return s.slice(0, -1) + (map[last] || last);
  }

  function stemCandidates(word){
    const out = new Set();
    const walk = (s, depth) => {
      out.add(s);
      if(depth >= 2 || s.length <= 4) return;
      for(const end of ENDINGS){
        if(s.endsWith(end) && s.length - end.length >= 3){
          walk(s.slice(0, -end.length), depth + 1);
          break;
        }
      }
    };
    walk(word, 0);
    for(const s of [...out]){
      for(const p of PREFIXES){
        if(s.startsWith(p) && s.length - p.length >= 4) out.add(s.slice(p.length));
      }
    }
    return [...out];
  }

  function canonWord(word){
    const clean = norm(word).replace(/[^a-zа-я]/g, '');
    if(clean.length < 4) return '';
    let best = '';
    for(const c of stemCandidates(clean)){
      const n = normalizeConsonant(c);
      if(n.length >= 3 && (!best || n.length < best.length)) best = n;
    }
    return best;
  }

  function canonName(word){
    let s = norm(word);
    if(s.length <= 2) return s;
    for(const end of NAME_ENDINGS){
      if(s.endsWith(end) && s.length - end.length >= 2){
        s = s.slice(0, -end.length);
        break;
      }
    }
    return s;
  }

  function tokenize(text){
    const tokens = [];
    let m, last = 0, sentence = 0, paragraph = 0;
    WORD_RE.lastIndex = 0;
    while((m = WORD_RE.exec(text))){
      const gap = text.slice(last, m.index);
      const sents = (gap.match(/[.!?…]+/g) || []).length;
      const paras = (gap.match(/\n/g) || []).length;
      sentence += sents + (paras ? 1 : 0);
      paragraph += paras;
      const start = last === 0 || sents > 0 || paras > 0;
      tokens.push({
        text: m[0], start: m.index, end: m.index + m[0].length,
        lower: norm(m[0]), cap: isCap(m[0]),
        sentence, paragraph, sentenceStart: start, index: tokens.length
      });
      last = m.index + m[0].length;
    }
    return tokens;
  }

  function looksLikeCommonStart(word){
    return /(?:ться|тся|ать|ять|ить|еть|уть|ыть|ал|ял|ил|ел|ул|ыл|ла|ло|ли|ит|ет|ют|ут|ат|ят|ишь|ешь|ась|ясь|ись|есь|ая|яя|ое|ее|ые|ие|ый|ий|ой|ым|им|ых|их)$/.test(word);
  }

  function findNames(text, tokens){
    const names = [];
    const consumed = new Set();
    const evidence = new Set();

    for(let i = 0; i < tokens.length; i++){
      const t = tokens[i];
      if(!t.cap || NON_NAME.has(t.lower)) continue;
      if(t.sentenceStart && looksLikeCommonStart(t.lower)) continue;
      const n = tokens[i + 1];
      if(n && n.cap && !NON_NAME.has(n.lower) &&
         n.sentence === t.sentence && n.paragraph === t.paragraph &&
         /^[ \t\u00a0]+$/.test(text.slice(t.end, n.start))){
        names.push({
          start: t.start, end: n.end, key: canonName(t.text) + '|' + canonName(n.text),
          type: 'name', sentence: t.sentence, paragraph: t.paragraph
        });
        consumed.add(i); consumed.add(i + 1);
        evidence.add(t.lower); evidence.add(n.lower);
        i++;
      } else if(!t.sentenceStart){
        evidence.add(t.lower);
      }
    }

    for(let i = 0; i < tokens.length; i++){
      if(consumed.has(i)) continue;
      const t = tokens[i];
      if(!t.cap || NON_NAME.has(t.lower)) continue;
      const isShort = t.lower.length <= 2;
      if(!(isShort || !t.sentenceStart || evidence.has(t.lower))) continue;
      names.push({
        start: t.start, end: t.end, key: canonName(t.text),
        type: 'name', sentence: t.sentence, paragraph: t.paragraph
      });
      consumed.add(i);
    }
    return {names, consumed};
  }

  function collectRepeats(items, windowSentences){
    const byKey = new Map();
    items.forEach(item => {
      if(!byKey.has(item.key)) byKey.set(item.key, []);
      byKey.get(item.key).push(item);
    });
    const marked = new Set();
    const keys = new Set();
    for(const [key, arr] of byKey){
      if(arr.length < 2) continue;
      let hit = false;
      for(let i = 0; i < arr.length; i++){
        for(let j = i + 1; j < arr.length; j++){
          const a = arr[i], b = arr[j];
          if(a.paragraph === b.paragraph || Math.abs(a.sentence - b.sentence) <= windowSentences){
            marked.add(a); marked.add(b); hit = true;
          }
        }
      }
      if(hit) keys.add(key);
    }
    return {marked, keys};
  }

  function analyze(text){
    const source = String(text || '');
    const tokens = tokenize(source);
    const {names, consumed} = findNames(source, tokens);
    const words = [];
    for(let i = 0; i < tokens.length; i++){
      if(consumed.has(i)) continue;
      const t = tokens[i];
      if(t.lower.length < 4 || STOP.has(t.lower)) continue;
      const key = canonWord(t.text);
      if(!key) continue;
      words.push({start: t.start, end: t.end, key, type: 'word', sentence: t.sentence, paragraph: t.paragraph});
    }
    const wordHits = collectRepeats(words, WINDOW_SENTENCES);
    const nameHits = collectRepeats(names, WINDOW_SENTENCES);
    const spans = [];
    wordHits.marked.forEach(o => spans.push({start: o.start, end: o.end, type: 'word', key: 'w:' + o.key}));
    nameHits.marked.forEach(o => spans.push({start: o.start, end: o.end, type: 'name', key: 'n:' + o.key}));
    spans.sort((a, b) => a.start - b.start || b.end - a.end);
    const seenKeys = new Set();
    for(const span of spans){
      if(seenKeys.has(span.key)) span.dup = true;
      else seenKeys.add(span.key);
    }
    return {
      text: source,
      tokens,
      spans,
      count: wordHits.keys.size + nameHits.keys.size,
      wordCount: wordHits.keys.size,
      nameCount: nameHits.keys.size
    };
  }

  let tautTimer = 0;

  function panelEl(){ return document.getElementById('taut-panel'); }
  function pillEl(){ return document.getElementById('taut-pill'); }

  function highlightHTML(analysis){
    let html = '', pos = 0;
    for(const span of analysis.spans){
      html += esc(analysis.text.slice(pos, span.start));
      const cls = span.type === 'name' ? 'taut-name' : 'taut-word';
      const title = span.dup
        ? (span.type === 'name' ? 'Повтор имени — нажмите, чтобы убрать лишнее' : 'Повтор слова — нажмите, чтобы убрать лишнее')
        : (span.type === 'name' ? 'Имя встречается ещё раз — перейти к нему' : 'Слово встречается ещё раз — перейти к нему');
      html += `<mark class="taut-hl ${cls}" data-taut-start="${esc(span.start)}" data-taut-end="${esc(span.end)}"${span.dup ? ' data-taut-dup="1"' : ''} title="${title}">${esc(analysis.text.slice(span.start, span.end))}</mark>`;
      pos = span.end;
    }
    html += esc(analysis.text.slice(pos));
    return html;
  }

  function renderPanel(analysis){
    const panel = panelEl();
    if(!panel) return;
    const badge = analysis.count
      ? `<span class="taut-badge has">Повторы: ${analysis.count}</span>`
      : `<span class="taut-badge clean">Повторов нет</span>`;
    const legend = analysis.count
      ? `<span class="taut-legend"><i class="taut-dot word"></i> слова <i class="taut-dot name"></i> имена</span>`
      : `<span class="taut-legend taut-legend-clean">Можно отправлять</span>`;
    panel.innerHTML = `<div class="taut-head">
        <span class="taut-title">${icon('search', 15)} Проверка повторов</span>
        ${badge}
        <button class="mini-btn" data-taut-close title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
      </div>
      ${analysis.count ? '<div class="taut-hint">Тапните по повтору — лишнее уберётся одним нажатием. Первое упоминание — переход к нему.</div>' : ''}
      <div class="taut-body">${highlightHTML(analysis)}</div>
      <div class="taut-foot">
        ${legend}
        <button class="btn btn-soft btn-sm" data-taut-edit>${icon('edit', 14)} Вернуться к редактированию</button>
      </div>`;
    panel.removeAttribute('hidden');
  }

  function closeTautPanel(){
    const panel = panelEl();
    if(panel) panel.setAttribute('hidden', '');
    const pill = pillEl();
    if(pill) pill.setAttribute('aria-expanded', 'false');
  }

  function openTautPanel(){
    const ta = document.getElementById('composer-ta');
    const panel = panelEl();
    if(!ta || !panel) return;
    const analysis = analyze(ta.value);
    if(analysis.text.trim().length < MIN_CHARS){ closeTautPanel(); return; }
    if(typeof toggleEmojiPanel === 'function') toggleEmojiPanel(false);
    renderPanel(analysis);
    const pill = pillEl();
    if(pill) pill.setAttribute('aria-expanded', 'true');
  }

  function updateTautIndicator(){
    const ta = document.getElementById('composer-ta');
    const pill = pillEl();
    if(!ta || !pill) return;
    clearTimeout(tautTimer);
    const text = ta.value;
    if(text.trim().length < MIN_CHARS){
      pill.hidden = true;
      pill.innerHTML = '';
      closeTautPanel();
      return;
    }
    tautTimer = setTimeout(() => {
      const analysis = analyze(ta.value);
      pill.hidden = false;
      pill.className = 'taut-pill ' + (analysis.count ? 'has' : 'clean');
      if(analysis.count){
        pill.innerHTML = `${icon('edit', 13)}<span>Повторы: ${analysis.count}</span>`;
        pill.title = `Найдено повторов: ${analysis.count}. Открыть проверку`;
        pill.setAttribute('aria-label', `Повторы: ${analysis.count}. Открыть проверку`);
      } else {
        pill.innerHTML = `${icon('search', 13)}<span class="sr-only">Повторов нет</span>`;
        pill.title = 'Повторов не найдено. Открыть предпросмотр';
        pill.setAttribute('aria-label', 'Повторов нет. Открыть предпросмотр');
      }
      const panel = panelEl();
      if(panel && !panel.hasAttribute('hidden')) renderPanel(analysis);
    }, 180);
  }

  function jumpToSpan(start, end){
    const ta = document.getElementById('composer-ta');
    if(!ta) return;
    closeTautPanel();
    ta.focus();
    ta.setSelectionRange(start, end);
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 22;
    const before = ta.value.slice(0, start).split('\n').length - 1;
    ta.scrollTop = Math.max(0, before * lineHeight - ta.clientHeight / 3);
  }

  function removeRepeatAt(start, end){
    const ta = document.getElementById('composer-ta');
    if(!ta) return;
    const before = ta.value;
    if(!(start >= 0 && end <= before.length && end > start)) return;
    let a = start, b = end;
    if(before[a - 1] === ' ' && before[b] === ' ') b++;
    else if(before[b] === ' ') b++;
    else if(before[a - 1] === ' ') a--;
    const next = before.slice(0, a) + before.slice(b);
    if(next === before) return;
    ta.value = next;
    ta.dispatchEvent(new Event('input', {bubbles:true}));
    ta.focus();
    const pos = Math.min(a, next.length);
    ta.setSelectionRange(pos, pos);
    if(typeof updateTautIndicator === 'function') updateTautIndicator();
    play('success');
    toast('Повтор убран одним нажатием', {icon:'check', dur:6500, action:{label:'Вернуть', fn:()=>{
      ta.value = before;
      ta.dispatchEvent(new Event('input', {bubbles:true}));
      ta.focus(); play('ui');
    }}});
  }

  document.addEventListener('click', e => {
    if(e.target.closest('[data-taut-open]')){
      const panel = panelEl();
      if(panel && !panel.hasAttribute('hidden')) closeTautPanel();
      else openTautPanel();
      return;
    }
    if(e.target.closest('[data-taut-close]')){ closeTautPanel(); return; }
    if(e.target.closest('[data-taut-edit]')){
      closeTautPanel();
      const ta = document.getElementById('composer-ta');
      if(ta) ta.focus();
      return;
    }
    const mark = e.target.closest('[data-taut-start]');
    if(mark){
      if(mark.dataset.tautDup){
        e.preventDefault();
        removeRepeatAt(Number(mark.dataset.tautStart), Number(mark.dataset.tautEnd));
      } else {
        jumpToSpan(Number(mark.dataset.tautStart), Number(mark.dataset.tautEnd));
      }
      return;
    }
    const panel = panelEl();
    if(panel && !panel.hasAttribute('hidden') && !panel.contains(e.target)) closeTautPanel();
  });

  document.addEventListener('keydown', e => {
    if(e.key === 'Escape'){
      const panel = panelEl();
      if(panel && !panel.hasAttribute('hidden')) closeTautPanel();
    }
  });

  window.Tautology = { analyze, MIN_CHARS, canonWord, canonName };
  window.updateTautIndicator = updateTautIndicator;
  window.closeTautPanel = closeTautPanel;
})();
