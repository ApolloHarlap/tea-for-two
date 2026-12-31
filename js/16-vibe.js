'use strict';
/* ================================================================
   АТМОСФЕРА СЦЕН
   Якорь vibe на сообщении задаёт тон и погоду от этого сообщения
   и ниже — до следующего якоря. Погода рисуется на лёгком Canvas,
   фон меняется через CSS-переходы. Поле vibe сознательно хранится
   только в локальном архиве: rowMsg() его не отправляет, поэтому
   схема Supabase остаётся прежней.
================================================================ */

Object.assign(IC, {
  vibe:'<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  rain:'<path d="M7 15l-2 5M12 15l-2 5M17 15l-2 5"/><path d="M17.5 11a4.5 4.5 0 00-8.8-1.3A4 4 0 008 17.8h9.5a3.5 3.5 0 000-7z"/>',
  flame:'<path d="M12 3s5 4.2 5 8.5A5 5 0 017 11.5C7 8 10 5 12 3z"/><path d="M12 21a3.2 3.2 0 003.2-3.2c0-2-3.2-4.8-3.2-4.8s-3.2 2.8-3.2 4.8A3.2 3.2 0 0012 21z"/>'
});

const VIBE_ORDER = ['rain','snow','lights','fire'];
const VIBE_FX_LABEL = {rain:'Дождь', snow:'Снег', lights:'Огни', fire:'Камин'};
const VIBE_FX_EMOJI = {rain:'🌧', snow:'❄', lights:'✨', fire:'🔥'};
const VIBE_PRESETS = [
  {id:'rain',  tokens:['rain'],          label:'Ночной дождь',    hint:'прохладный синий тон', emoji:'🌧'},
  {id:'snow',  tokens:['snow'],          label:'Мягкий снег',     hint:'тихий зимний вечер',   emoji:'❄'},
  {id:'sleet', tokens:['rain','snow'],   label:'Снегодождь',      hint:'дождь со снегом',      emoji:'🌨'},
  {id:'ny',    tokens:['snow','lights'], label:'Новогодний вайб', hint:'огоньки и лёгкий снег', emoji:'🎄'},
  {id:'fire',  tokens:['fire'],          label:'Тёплый вечер',    hint:'камин и янтарный свет', emoji:'🔥'}
];
const VIBE_LABELS = {
  'rain':'Ночной дождь', 'snow':'Мягкий снег', 'rain+snow':'Снегодождь',
  'lights':'Тёплые огоньки', 'snow+lights':'Новогодний вайб', 'fire':'Тёплый вечер · Камин',
  'rain+lights':'Дождь и огоньки', 'rain+fire':'Дождь у камина', 'snow+fire':'Снег у камина',
  'lights+fire':'Камин с огоньками', 'rain+snow+lights':'Снегодождь с огоньками',
  'rain+snow+fire':'Снегодождь у камина', 'rain+snow+lights+fire':'Всё сразу'
};
const VIBE_TINTS = {
  '':'rgba(0,0,0,0)',
  'rain':'rgba(10,21,40,.58)', 'snow':'rgba(34,52,78,.42)', 'rain+snow':'rgba(18,32,54,.52)',
  'lights':'rgba(48,26,12,.42)', 'snow+lights':'rgba(40,23,16,.5)', 'fire':'rgba(56,26,7,.5)',
  'rain+lights':'rgba(26,22,38,.54)', 'rain+fire':'rgba(48,24,12,.52)', 'snow+fire':'rgba(44,26,20,.5)',
  'lights+fire':'rgba(58,30,10,.5)', 'rain+snow+lights':'rgba(32,24,36,.52)',
  'rain+snow+fire':'rgba(42,25,18,.52)', 'rain+snow+lights+fire':'rgba(34,22,22,.54)'
};

let vibeCurrent = '';
let vibeAnchors = [];
let vibeObserver = null;
let vibePickRaf = 0;

function vibeHas(m){ return !!m && Object.prototype.hasOwnProperty.call(m,'vibe') && m.vibe !== undefined; }
function vibeTokens(v){
  if(v==null || v==='') return [];
  if(v==='ny') return ['snow','lights'];
  if(v==='sleet') return ['rain','snow'];
  if(v==='warm') return ['fire'];
  return String(v).split('+').map(s=>s.trim()).filter(t=>VIBE_ORDER.includes(t));
}
function vibeCanon(v){
  const set = new Set(vibeTokens(v));
  return VIBE_ORDER.filter(t=>set.has(t)).join('+');
}
function vibeLabel(v){
  const c = vibeCanon(v);
  if(!c) return 'Обычный фон';
  return VIBE_LABELS[c] || c.split('+').map(t=>VIBE_FX_LABEL[t]).join(' · ');
}
function vibeEmoji(v){
  const c = vibeCanon(v);
  if(!c) return '☀';
  if(c==='rain+snow') return '🌨';
  if(c==='snow+lights') return '🎄';
  if(c==='fire') return '🔥';
  return c.split('+').map(t=>VIBE_FX_EMOJI[t]).join('');
}
function vibeEffects(v){
  const set = new Set(vibeTokens(v));
  return {rain:set.has('rain'), snow:set.has('snow'), lights:set.has('lights'), fire:set.has('fire')};
}

/* ---------- фон: тонировка + тёплые огни ---------- */
function vibeApply(value, opts={}){
  const norm = vibeCanon(value);
  const fx = vibeEffects(norm);
  document.documentElement.dataset.vibe = norm || 'none';
  document.documentElement.classList.toggle('vibe-warm-on', !!(fx.lights || fx.fire));
  const tint = document.getElementById('vibe-tint');
  if(tint){
    if(opts.instant) tint.style.transition = 'none';
    tint.style.backgroundColor = VIBE_TINTS[norm] || (fx.fire||fx.lights ? 'rgba(52,26,10,.5)' : 'rgba(22,34,52,.5)');
    if(opts.instant) requestAnimationFrame(()=>{ tint.style.transition = ''; });
  }
  VibeCanvas.set(fx);
  vibeCurrent = norm;
}
function vibeSetTone(deep){
  prefs.vibeTone = deep ? 'deep' : 'normal';
  LS.set(K.prefs, prefs);
  document.documentElement.classList.toggle('vibe-deep', !!deep);
  document.documentElement.dataset.vibeTone = prefs.vibeTone;
  play('ui');
}

/* ---------- Canvas-слой погоды ---------- */
const VibeCanvas = (() => {
  let cv = null, ctx = null, w = 0, h = 0, dpr = 1, raf = 0, lastDraw = 0, resizeT = 0, draws = 0;
  const cur = {rain:0, snow:0, lights:0, fire:0};
  const tgt = {rain:0, snow:0, lights:0, fire:0};
  let rain = [], snow = [], lights = [], fire = [];
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = () => innerWidth <= 520;
  const rnd = (a,b) => a + Math.random()*(b-a);

  function ensure(){
    if(cv) return true;
    cv = document.getElementById('vibe-canvas');
    if(!cv) return false;
    ctx = cv.getContext('2d', {alpha:true});
    if(!ctx) return false;
    resize();
    window.addEventListener('resize', ()=>{ clearTimeout(resizeT); resizeT = setTimeout(resize,180); });
    document.addEventListener('visibilitychange', ()=>{
      if(document.hidden){ if(raf){ cancelAnimationFrame(raf); raf = 0; } }
      else if(anyOn()){ lastDraw = 0; kick(); }
    });
    return true;
  }
  function resize(){
    if(!cv) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth; h = window.innerHeight;
    cv.width = Math.max(1, Math.round(w*dpr));
    cv.height = Math.max(1, Math.round(h*dpr));
    cv.style.width = w+'px'; cv.style.height = h+'px';
    ctx.setTransform(dpr,0,0,dpr,0,0);
    seed();
  }
  function seed(){
    const scale = Math.min(1.5, Math.max(.6, (w*h)/(412*915)));
    const nRain = Math.round((phone()?62:86)*scale);
    const nSnow = Math.round((phone()?52:72)*scale);
    const nLights = Math.round((phone()?16:22)*scale);
    const nFire = Math.round((phone()?22:30)*scale);
    rain = Array.from({length:nRain}, ()=>({x:rnd(0,w), y:rnd(-h,h), l:rnd(7,17), v:rnd(430,760), o:rnd(.18,.42)}));
    snow = Array.from({length:nSnow}, ()=>({x:rnd(0,w), y:rnd(-h,h), r:rnd(.9,2.4), v:rnd(18,42), sw:rnd(6,18), ph:rnd(0,Math.PI*2), o:rnd(.3,.72)}));
    lights = Array.from({length:nLights}, ()=>({x:rnd(0,w), y:rnd(0,h*.72), r:rnd(5,16), ph:rnd(0,Math.PI*2), sp:rnd(.5,1.2), o:rnd(.35,.9)}));
    fire = Array.from({length:nFire}, ()=>({x:rnd(0,w), y:rnd(0,h), r:rnd(.8,2.2), v:rnd(34,74), sw:rnd(4,14), ph:rnd(0,Math.PI*2)}));
  }
  function anyOn(){
    return VIBE_ORDER.some(k=>cur[k]>.004 || tgt[k]>.004);
  }
  function set(fx){
    tgt.rain = fx.rain?1:0; tgt.snow = fx.snow?1:0; tgt.lights = fx.lights?1:0; tgt.fire = fx.fire?1:0;
    if(reduced()){ VIBE_ORDER.forEach(k=>{ cur[k]=0; tgt[k]=0; }); return; }
    if(!anyOn()) return;
    if(!ensure()) return;
    if(!raf){ lastDraw = 0; kick(); }
  }
  function kick(){ if(!raf) raf = requestAnimationFrame(loop); }
  function loop(now){
    raf = 0;
    if(document.hidden) return;
    const minStep = 1000/(phone()?30:45) - 2;
    if(!lastDraw) lastDraw = now;
    if(now - lastDraw < minStep){ raf = requestAnimationFrame(loop); return; }
    const dt = Math.min(70, now-lastDraw);
    lastDraw = now;
    const k = 1 - Math.exp(-dt/300);
    VIBE_ORDER.forEach(key=>{ cur[key] += (tgt[key]-cur[key])*k; if(Math.abs(tgt[key]-cur[key])<.004) cur[key]=tgt[key]; });
    draw(dt, now);
    if(anyOn()) raf = requestAnimationFrame(loop);
    else if(ctx) ctx.clearRect(0,0,w,h);
  }
  function draw(dt, now){
    if(!ctx) return;
    draws++;
    ctx.clearRect(0,0,w,h);
    const sec = dt/1000, t = now/1000;
    if(cur.rain>.01){
      ctx.strokeStyle = 'rgba(178,205,255,.9)';
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = .5*cur.rain;
      ctx.beginPath();
      for(const p of rain){
        p.y += p.v*sec; p.x -= 46*sec;
        if(p.y > h+24){ p.y = -24; p.x = rnd(0,w+60); }
        if(p.x < -30) p.x = w+20;
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x-2.2, p.y+p.l);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if(cur.snow>.01){
      ctx.fillStyle = 'rgba(240,247,255,.92)';
      ctx.globalAlpha = .85*cur.snow;
      ctx.beginPath();
      for(const p of snow){
        p.y += p.v*sec;
        p.x += Math.sin(t*p.sp + p.ph)*p.sw*sec;
        if(p.y > h+8){ p.y = -8; p.x = rnd(0,w); }
        if(p.x < -10) p.x = w+8; else if(p.x > w+10) p.x = -8;
        ctx.moveTo(p.x+p.r, p.y);
        ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if(cur.lights>.01){
      for(const p of lights){
        const pulse = .55 + .45*Math.sin(t*p.sp + p.ph);
        const a = p.o*pulse*cur.lights;
        ctx.fillStyle = 'rgba(255,190,96,'+(a*.16).toFixed(3)+')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r*2.1, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = 'rgba(255,214,138,'+(a*.5).toFixed(3)+')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r*.62, 0, Math.PI*2); ctx.fill();
      }
    }
    if(cur.fire>.01){
      ctx.globalAlpha = .85*cur.fire;
      for(const p of fire){
        p.y -= p.v*sec;
        p.x += Math.sin(t*.8 + p.ph)*p.sw*sec;
        if(p.y < -12){ p.y = h+10; p.x = rnd(0,w); }
        ctx.fillStyle = p.r>1.5 ? 'rgba(255,196,104,.9)' : 'rgba(255,132,52,.9)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  return {set, stats:()=>({draws, raf, px:w*h, cur:{...cur}, tgt:{...tgt}})};
})();

/* ---------- эмбиент: только по кнопке, никогда сам ---------- */
const VibeAmbient = (() => {
  let ctx = null, master = null, src = null, kind = null, offTimer = 0;
  function ensure(){
    if(ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return false;
    try{
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    }catch(e){ ctx = null; return false; }
    document.addEventListener('visibilitychange', ()=>{
      if(!ctx) return;
      if(document.hidden) ctx.suspend(); else if(kind) ctx.resume();
    });
    window.addEventListener('pagehide', ()=>stop(true));
    return true;
  }
  function buffer(kindName){
    const dur = kindName==='rain' ? 2.4 : 3.2;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate*dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let brown = 0;
    for(let i=0;i<d.length;i++){
      const white = Math.random()*2-1;
      if(kindName==='rain'){ d[i] = white*.7; }
      else {
        brown = (brown + .02*white)/1.02;
        d[i] = brown*2.6 + (Math.random()<.0009 ? white*2.2 : 0);
      }
    }
    return buf;
  }
  function start(kindName){
    if(!ensure()) return false;
    if(ctx.state==='suspended') ctx.resume();
    src = ctx.createBufferSource();
    src.buffer = buffer(kindName);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    if(kindName==='rain'){ filter.type='bandpass'; filter.frequency.value=1500; filter.Q.value=.6; }
    else { filter.type='lowpass'; filter.frequency.value=520; filter.Q.value=.5; }
    src.connect(filter); filter.connect(master);
    clearTimeout(offTimer);
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(Math.max(.0001, master.gain.value), ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(kindName==='rain'?0.05:0.065, ctx.currentTime+.7);
    src.start();
    kind = kindName;
    return true;
  }
  function stop(immediate){
    clearTimeout(offTimer);
    if(!ctx || !src){ kind = null; return; }
    const old = src; src = null; kind = null;
    try{
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(Math.max(.0001, master.gain.value), ctx.currentTime);
      master.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime+.5);
      offTimer = setTimeout(()=>{ try{ old.stop(); old.disconnect(); }catch(e){} }, immediate?0:560);
      if(immediate){ try{ old.stop(); old.disconnect(); }catch(e){} }
    }catch(e){}
  }
  function toggle(kindName){
    if(kind===kindName) stop();
    else { stop(true); start(kindName); }
    play('pop');
    return kind;
  }
  return {toggle, current:()=>kind};
})();

/* ---------- якоря и IntersectionObserver ---------- */
function vibeTeardown(){
  if(vibeObserver){ vibeObserver.disconnect(); vibeObserver = null; }
  vibeAnchors = [];
}
function vibeSchedulePick(){
  if(vibePickRaf) return;
  vibePickRaf = requestAnimationFrame(()=>{ vibePickRaf = 0; vibePick(); });
}
function vibePick(){
  if(ui.view!=='thread'){ if(vibeCurrent) vibeApply(''); return; }
  if(!vibeAnchors.length){ if(vibeCurrent) vibeApply(''); return; }
  const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const line = atBottom ? innerHeight*.72 : Math.min(innerHeight*.27, 210);
  const rows = vibeAnchors.map(a=>({a, top:a.getBoundingClientRect().top}));
  let value = '';
  for(const r of rows){
    if(r.top <= line) value = r.a.dataset.vibe || '';
    else break;
  }
  rows.forEach(r=>r.a.classList.toggle('is-active', (r.a.dataset.vibe||'')===value && r.top <= line));
  if(vibeCanon(value)!==vibeCurrent) vibeApply(value);
}
function vibeRefresh(){
  vibeTeardown();
  document.querySelectorAll('.vibe-anchor').forEach(el=>el.remove());
  if(ui.view!=='thread'){ if(vibeCurrent) vibeApply(''); return; }
  const reader = !!ui.reader;
  const root = reader ? document.getElementById('reader') : document.getElementById('msg-list');
  if(!root){ if(vibeCurrent) vibeApply(''); return; }
  const sel = reader ? '.rp[data-id]' : '.msg[data-id]';
  root.querySelectorAll(sel).forEach(node=>{
    const m = msgById(node.dataset.id);
    if(!vibeHas(m)) return;
    const value = vibeCanon(m.vibe);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'vibe-anchor';
    row.dataset.action = 'msg-vibe';
    row.dataset.id = m.id;
    row.dataset.vibe = value;
    row.title = 'Сменить атмосферу сцены';
    row.innerHTML = `<span class="va-line"></span><span class="va-label"><span class="va-emoji">${vibeEmoji(value)}</span>${esc(vibeLabel(value))} · с этого момента</span><span class="va-line"></span>`;
    node.parentNode.insertBefore(row, node);
    vibeAnchors.push(row);
  });
  if(!vibeAnchors.length){ if(vibeCurrent) vibeApply(''); return; }
  vibeObserver = new IntersectionObserver(()=>vibeSchedulePick(), {rootMargin:'-8% 0px -80% 0px', threshold:[0,1]});
  vibeAnchors.forEach(a=>vibeObserver.observe(a));
  vibePick();
}

/* ---------- меню атмосферы у сообщения ---------- */
function vibeAtMessage(id){
  const target = document.querySelector(`#msg-list .msg[data-id="${esc(id)}"], #reader .rp[data-id="${esc(id)}"]`);
  if(!target) return '';
  let value = '';
  document.querySelectorAll('.vibe-anchor').forEach(a=>{
    if(a.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) value = a.dataset.vibe || '';
  });
  return value;
}
function vibeOpenPicker(id){
  const m = msgById(id);
  if(!m) return;
  const initial = vibeHas(m) ? vibeCanon(m.vibe) : vibeAtMessage(id);
  const tokens = new Set(vibeTokens(initial));
  const p = P(m.author);
  const root = document.getElementById('modal-root');
  if(!root) return;
  const presetMatch = preset => {
    const want = new Set(preset.tokens);
    return want.size===tokens.size && [...want].every(t=>tokens.has(t));
  };
  const toneButtons = () => `<button data-tone="normal" class="${prefs.vibeTone!=='deep'?'on':''}">☕ Обычный</button>
    <button data-tone="deep" class="${prefs.vibeTone==='deep'?'on':''}">🌙 Глубокий ночной уют</button>`;
  root.innerHTML = `<div class="scrim" data-scrim><div class="dialog vibe-dialog" role="dialog" aria-modal="true" aria-label="Атмосфера сцены">
    <div class="dlg-head"><h3>${icon('vibe',18)} Атмосфера сцены</h3><button class="icon-btn" data-close title="Закрыть">${icon('x',18)}</button></div>
    <div class="dlg-body thin-scroll">
      <div class="vibe-context">${icon('vibe',16)}<div><b>${esc(p.emoji)} ${esc(p.name)} · ${timeHM(m.ts)}</b><br>«${esc(oneLine(m.body, 80) || (m.image ? '[изображение]' : 'сообщение'))}»</div></div>
      <div class="vibe-title">Тон экрана</div>
      <div class="vibe-tone" id="vibe-tone">${toneButtons()}</div>
      <div class="d-note">Тон применяется к обоим экранам — к списку тем и к самому чату.</div>
      <div class="vibe-title">Погодные и сезонные пресеты</div>
      <div class="vibe-presets" id="vibe-presets">
        ${VIBE_PRESETS.map(x=>`<button data-preset="${esc(x.id)}"><span class="vp-emoji">${x.emoji}</span><span><strong>${x.label}</strong><small>${x.hint}</small></span></button>`).join('')}
      </div>
      <div class="vibe-title">Собрать своё</div>
      <div class="vibe-fx" id="vibe-fx">
        ${VIBE_ORDER.map(t=>`<button data-fx="${esc(t)}">${VIBE_FX_EMOJI[t]} ${VIBE_FX_LABEL[t]}</button>`).join('')}
      </div>
      <div class="vibe-preview" id="vibe-preview"></div>
      <div class="vibe-ambient">
        <span class="va-title">${icon('vol',14)} Эмбиент</span>
        <button data-amb="rain">🌧 Дождь</button>
        <button data-amb="fire">${icon('flame',14)} Камин</button>
        <small>Тихий звук по желанию. Всегда выключен по умолчанию и не включается сам.</small>
      </div>
    </div>
    <div class="dlg-foot">
      <button class="btn btn-soft" data-v="remove" ${vibeHas(m)?'':'disabled'}>Убрать метку</button>
      <button class="btn btn-soft" data-v="reset">☀ Сбросить</button>
      <button class="btn btn-primary" data-v="save">${icon('check',15)} Сохранить сцену</button>
    </div>
  </div></div>`;

  const pending = () => VIBE_ORDER.filter(t=>tokens.has(t)).join('+');
  const sync = () => {
    const mark = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    root.querySelectorAll('[data-preset]').forEach(b=>{
      const preset = VIBE_PRESETS.find(x=>x.id===b.dataset.preset);
      mark(b, !!preset && presetMatch(preset));
    });
    root.querySelectorAll('[data-fx]').forEach(b=>mark(b, tokens.has(b.dataset.fx)));
    root.querySelectorAll('[data-tone]').forEach(b=>mark(b, (b.dataset.tone==='deep')===(prefs.vibeTone==='deep')));
    root.querySelectorAll('[data-amb]').forEach(b=>mark(b, VibeAmbient.current()===b.dataset.amb));
    const canon = pending();
    const prev = document.getElementById('vibe-preview');
    if(prev){
      prev.innerHTML = `<span class="vprev-dot">${vibeEmoji(canon)}</span><span class="vprev-txt">${esc(vibeLabel(canon))}<small>${canon?'действует с этого сообщения и до следующего якоря':'с этого сообщения и ниже — обычный фон'}</small></span>`;
    }
  };
  const preview = () => vibeApply(pending());
  const close = (restore=true) => { closeModal(); if(restore) vibePick(); };

  root.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click', ()=>close()));
  root.querySelector('[data-scrim]').addEventListener('click', e=>{ if(e.target.hasAttribute('data-scrim')) close(); });
  root.querySelectorAll('[data-tone]').forEach(b=>b.addEventListener('click', ()=>{ vibeSetTone(b.dataset.tone==='deep'); sync(); }));
  root.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click', ()=>{
    const preset = VIBE_PRESETS.find(x=>x.id===b.dataset.preset);
    if(!preset) return;
    tokens.clear(); preset.tokens.forEach(t=>tokens.add(t));
    sync(); preview(); play('ui');
  }));
  root.querySelectorAll('[data-fx]').forEach(b=>b.addEventListener('click', ()=>{
    const t = b.dataset.fx;
    if(tokens.has(t)) tokens.delete(t); else tokens.add(t);
    sync(); preview(); play('ui');
  }));
  root.querySelectorAll('[data-amb]').forEach(b=>b.addEventListener('click', ()=>{
    VibeAmbient.toggle(b.dataset.amb); sync();
  }));
  root.querySelectorAll('[data-v]').forEach(b=>b.addEventListener('click', ()=>{
    const mode = b.dataset.v;
    if(mode==='save'){
      m.vibe = pending() || null;
      persist(); close(false);
      if(ui.reader) vibeRefresh(); else renderList();
      toast(`Атмосфера: ${vibeLabel(m.vibe)}`, {icon:'vibe'});
      play('success');
    } else if(mode==='reset'){
      m.vibe = null;
      persist(); close(false);
      if(ui.reader) vibeRefresh(); else renderList();
      toast('Атмосфера сброшена — обычный фон', {icon:'sun'});
      play('ui');
    } else if(mode==='remove'){
      delete m.vibe;
      persist(); close(false);
      if(ui.reader) vibeRefresh(); else renderList();
      toast('Метка снята — сцена продолжается', {icon:'vibe'});
      play('ui');
    }
  }));
  sync(); preview();
  setTimeout(()=>{ const b = root.querySelector('[data-tone]'); if(b) b.focus(); }, 60);
}

/* ---------- интеграция с рендером ---------- */
const _vibeRenderList = renderList;
renderList = function(){
  const r = _vibeRenderList.apply(this, arguments);
  if(ui.view==='thread' && !ui.reader) vibeRefresh();
  return r;
};
const _vibeRenderReaderPage = renderReaderPage;
renderReaderPage = function(){
  const r = _vibeRenderReaderPage.apply(this, arguments);
  vibeRefresh();
  return r;
};
const _vibeGoGallery = goGallery;
goGallery = function(){
  vibeTeardown();
  document.querySelectorAll('.vibe-anchor').forEach(el=>el.remove());
  if(vibeCurrent) vibeApply('');
  return _vibeGoGallery.apply(this, arguments);
};

document.addEventListener('click', e=>{
  const el = e.target.closest('[data-action="msg-vibe"]');
  if(!el) return;
  e.preventDefault();
  e.stopPropagation();
  vibeOpenPicker(el.dataset.id);
});
window.addEventListener('scroll', ()=>{ if(vibeAnchors.length) vibeSchedulePick(); }, {passive:true});

/* ---------- монтирование слоёв ---------- */
function vibeMount(){
  if(!prefs.vibeTone) prefs.vibeTone = 'normal';
  if(!document.getElementById('vibe-tint')){
    const tint = document.createElement('div'); tint.className='vibe-tint'; tint.id='vibe-tint'; tint.setAttribute('aria-hidden','true');
    document.body.appendChild(tint);
  }
  if(!document.querySelector('.vibe-warm')){
    const warm = document.createElement('div'); warm.className='vibe-warm'; warm.setAttribute('aria-hidden','true');
    document.body.appendChild(warm);
  }
  if(!document.getElementById('vibe-canvas')){
    const cv = document.createElement('canvas'); cv.id='vibe-canvas'; cv.setAttribute('aria-hidden','true');
    document.body.appendChild(cv);
  }
  if(!document.querySelector('.vibe-deep-wash')){
    const wash = document.createElement('div'); wash.className='vibe-deep-wash'; wash.setAttribute('aria-hidden','true');
    document.body.appendChild(wash);
  }
  document.documentElement.classList.toggle('vibe-deep', prefs.vibeTone==='deep');
  document.documentElement.dataset.vibeTone = prefs.vibeTone;
  vibeApply('', {instant:true});
}
vibeMount();

window.__vibe = {
  active: () => vibeCurrent,
  anchors: () => vibeAnchors.map(a=>({id:a.dataset.id, vibe:a.dataset.vibe})),
  apply: value => vibeApply(value),
  refresh: vibeRefresh,
  setTone: vibeSetTone,
  ambient: () => VibeAmbient.current(),
  stats: () => VibeCanvas.stats()
};
