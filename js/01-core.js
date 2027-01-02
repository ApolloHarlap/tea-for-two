'use strict';
/* ================================================================
   ЧАЙ НА ДВОИХ · архив переписок под фотографиями
   Ядро: утилиты, иконки, рисованные обложки, цвета авторов.
================================================================ */

/* ---------- утилиты ---------- */
const $ = s => document.querySelector(s);
const NF = new Intl.NumberFormat('ru-RU');
const fmt = n => NF.format(n);
function plural(n, one, few, many){
  const a = Math.abs(Number(n) || 0) % 100, b = a % 10;
  if(a > 10 && a < 20) return many;
  if(b === 1) return one;
  if(b >= 2 && b <= 4) return few;
  return many;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c==='x'?r:(r&3|8)).toString(16); }));
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } },
  del(k){ try{ localStorage.removeItem(k); }catch(e){} }
};
const K = { data:'tea4two.archive', id:'tea4two.identity', prefs:'tea4two.prefs', cloud:'tea4two.cloud', device:'tea4two.device' };
/* Список тем: единственное место, где перечислены оформления. id совпадает с
   data-theme и блоком переменных в css/theme.css. */
const THEMES = [
  {id:'latte',   label:'Латте', icon:'sun',  dark:false, meta:'#F4E9DC', hint:'Молочный чай'},
  {id:'night',   label:'Ночь',  icon:'moon', dark:true,  meta:'#191014', hint:'Ночной какао'},
  {id:'glacier', label:'Лёд',   icon:'ice',  dark:true,  meta:'#101317', hint:'Лёд и рубин'},
  {id:'layla',   label:'Луна',  icon:'star4',dark:true,  meta:'#0B1021', hint:'Лунная колыбель'}
];
const themeById = id => THEMES.find(t => t.id === id) || THEMES[0];
const APP_VERSION = '80';
/* Бот для уведомлений: имя без @ или полная ссылка. Можно оставить пустым и
   вписать ссылку прямо в настройках — она хранится в prefs.tgBot. */
const TG_BOT = '';
const timeHM = ts => new Date(ts).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const dateShort = ts => new Date(ts).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
function dayLabel(ts){
  const d = new Date(ts), t = new Date(); t.setHours(0,0,0,0);
  const dd = new Date(d); dd.setHours(0,0,0,0);
  const diff = Math.round((t - dd)/864e5);
  if(diff===0) return 'Сегодня';
  if(diff===1) return 'Вчера';
  const opt = {day:'numeric',month:'long'}; if(d.getFullYear()!==t.getFullYear()) opt.year='numeric';
  return d.toLocaleDateString('ru-RU',opt);
}
function relTime(ts){
  const s = (Date.now()-ts)/1000;
  if(s<60) return 'только что';
  if(s<3600) return Math.floor(s/60)+' мин назад';
  if(s<86400) return Math.floor(s/3600)+' ч назад';
  if(s<7*86400) return Math.floor(s/86400)+' дн назад';
  return dateShort(ts);
}
const stamp = ts => { const d=new Date(ts),p=n=>String(n).padStart(2,'0');
  return `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
function debounce(fn, ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }

/* ---------- иконки ---------- */
const IC = {
  search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  x:'<path d="M18 6L6 18M6 6l12 12"/>',
  check:'<path d="M20 6L9 17l-5-5"/>',
  back:'<path d="M15 18l-6-6 6-6"/>',
  dots:'<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  send:'<path d="M3 11l18-8-8 18-2-8-8-2z"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  copy:'<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>',
  trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
  heart:'<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.6l-1-1a5.5 5.5 0 00-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 000-7.8z"/>',
  image:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
  link:'<path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/>',
  upload:'<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
  download:'<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
  sliders:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2.2" fill="var(--overlay)"/><circle cx="15" cy="12" r="2.2" fill="var(--overlay)"/><circle cx="7" cy="18" r="2.2" fill="var(--overlay)"/>',
  sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  moon:'<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  vol:'<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9.4 9.4 0 010 13"/>',
  volx:'<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/>',
  cloud:'<path d="M17.5 19H6a4 4 0 01-.9-7.9A7 7 0 0118.6 9.1 4.5 4.5 0 0117.5 19z"/>',
  grip:'<circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/>',
  spark:'<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
  up:'<path d="M12 19V5M5 12l7-7 7 7"/>',
  down:'<path d="M12 5v14M5 12l7 7 7-7"/>',
  chevron:'<path d="M6 9l6 6 6-6"/>',
  chat:'<path d="M21 12a8 8 0 01-8 8H4l2.4-2.9A8 8 0 1121 12z"/>',
  refresh:'<path d="M21 12a9 9 0 11-2.6-6.4M21 3v6h-6"/>',
  reply:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 016 6v5"/>',
  stop:'<rect x="7" y="7" width="10" height="10" rx="2"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>',
  lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  unlock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.7-1.5"/>',
  eye:'<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff:'<path d="M3 3l18 18"/><path d="M10.6 5.6A10.9 10.9 0 0112 5.5c6.5 0 10 6.5 10 6.5a17 17 0 01-3.2 4.1M6.5 7.1A17 17 0 002 12s3.5 6.5 10 6.5c1.7 0 3.2-.4 4.5-1.1"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  pilcrow:'<path d="M13 4v16M17 4v16M17 4h-4a4 4 0 000 8h4"/>',
  note:'<path d="M5.5 3.5h9L19 8v12.5H5.5z"/><path d="M14.5 3.5V8H19"/><path d="M8.5 12.5h7M8.5 16h4.5"/>',
  toc:'<path d="M4 6h16M4 12h10M4 18h14"/>',
  ice:'<path d="M12 2v20M4 7l16 10M20 7L4 17"/>',
  star4:'<path d="M12 2.2l2.1 7.7L21.8 12l-7.7 2.1L12 21.8l-2.1-7.7L2.2 12l7.7-2.1z"/>'
};
const icon = (n, s=18, fill=false) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]||''}</svg>`;
const LOGO = `<svg width="34" height="34" viewBox="0 0 48 48" fill="none" aria-hidden="true">
  <rect x="4" y="14" width="26" height="20" rx="9" fill="var(--rose)"/>
  <path d="M12 34l-3 7 8-7" fill="var(--rose)"/>
  <rect x="19" y="6" width="25" height="19" rx="9" fill="var(--teal)"/>
  <path d="M37 25l4 7-9-6" fill="var(--teal)"/>
  <circle cx="12" cy="24" r="2" fill="#fff"/><circle cx="18" cy="24" r="2" fill="#fff"/><circle cx="24" cy="24" r="2" fill="#fff"/>
  <path d="M27 15.5c1.8-2 4.6-2 5.6.4 1-2.4 3.8-2.4 5.6-.4 1.6 1.9.6 4.4-5.6 8-6.2-3.6-7.2-6.1-5.6-8z" fill="#fff" transform="translate(-1,-1) scale(.92) translate(3,1)"/>
</svg>`;
const STEAM = `<svg class="steam" width="34" height="40" viewBox="0 0 34 40" fill="none" stroke="var(--caramel)" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
  <path d="M10 36c-4-5 4-8 0-13s4-8 0-13"/><path d="M24 38c-4-5 4-8 0-13s4-8 0-13"/></svg>`;

/* ---------- рисованные обложки (self-contained SVG) ---------- */
const ART = {
tea:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="t-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8E9D2"/><stop offset=".55" stop-color="#FBD9E4"/><stop offset="1" stop-color="#D9EFEA"/></linearGradient></defs><rect width="800" height="500" fill="url(#t-bg)"/><circle cx="640" cy="90" r="130" fill="#E23D7B" opacity=".08"/><circle cx="120" cy="420" r="150" fill="#0FA093" opacity=".08"/><path d="M0 400 Q400 340 800 400 L800 500 L0 500 Z" fill="#B4652C" opacity=".22"/><g><rect x="200" y="250" width="150" height="130" rx="26" fill="#E23D7B"/><path d="M350 275 q55 8 0 70" stroke="#E23D7B" stroke-width="18" fill="none"/><ellipse cx="275" cy="253" rx="75" ry="14" fill="#C22762"/><ellipse cx="275" cy="250" rx="62" ry="10" fill="#FBE3EC"/></g><g><rect x="450" y="265" width="150" height="115" rx="26" fill="#0FA093"/><path d="M600 288 q52 8 0 62" stroke="#0FA093" stroke-width="17" fill="none"/><ellipse cx="525" cy="268" rx="75" ry="13" fill="#0B7C72"/><ellipse cx="525" cy="265" rx="62" ry="9" fill="#DCF2ED"/></g><g stroke="#B4652C" stroke-width="7" stroke-linecap="round" fill="none" opacity=".65"><path d="M262 215 c-16-20 16-32 0-52 s16-32 0-52"/><path d="M537 228 c-16-20 16-32 0-52 s16-32 0-52"/></g><path d="M383 130 c10-12 27-12 33 2 6-14 23-14 33-2 10 11 4 26-33 47-37-21-43-36-33-47z" fill="#E23D7B" opacity=".85"/><circle cx="160" cy="120" r="6" fill="#E8930C"/><circle cx="680" cy="200" r="8" fill="#E8930C" opacity=".7"/><circle cx="710" cy="330" r="5" fill="#E23D7B" opacity=".5"/></svg>`,
cat:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="c-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A1B3D"/><stop offset=".55" stop-color="#7A3B5E"/><stop offset="1" stop-color="#E8845C"/></linearGradient><radialGradient id="c-moon" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF3D6"/><stop offset=".7" stop-color="#FFE9B8"/><stop offset="1" stop-color="#FFE9B8" stop-opacity="0"/></radialGradient></defs><rect width="800" height="500" fill="url(#c-bg)"/><circle cx="500" cy="220" r="150" fill="url(#c-moon)" opacity=".55"/><circle cx="500" cy="220" r="86" fill="#FFF3D6"/><circle cx="475" cy="200" r="12" fill="#F2D9A0" opacity=".7"/><circle cx="525" cy="240" r="8" fill="#F2D9A0" opacity="6"/><g fill="#FFF3D6"><circle cx="120" cy="70" r="3"/><circle cx="220" cy="130" r="2"/><circle cx="680" cy="60" r="3"/><circle cx="740" cy="150" r="2"/><circle cx="80" cy="200" r="2"/><circle cx="320" cy="60" r="2"/></g><g stroke="#FFF3D6" opacity=".22" stroke-width="6"><rect x="60" y="40" width="680" height="380" fill="none"/><path d="M400 40v380M60 230h680"/></g><rect x="0" y="400" width="800" height="100" fill="#14091C"/><g fill="#1E1226"><ellipse cx="500" cy="332" rx="56" ry="72"/><circle cx="500" cy="238" r="35"/><path d="M474 218 l10 -38 17 32z"/><path d="M500 212 l16 -34 12 40z"/><path d="M548 384 q64 -8 58 -74 q-4 -32 -34 -36" stroke="#1E1226" stroke-width="17" fill="none" stroke-linecap="round"/></g><g><rect x="150" y="352" width="62" height="48" rx="10" fill="#E23D7B"/><path d="M212 362 q26 5 0 30" stroke="#E23D7B" stroke-width="9" fill="none"/><path d="M172 338 c-7-9 7-13 0-22" stroke="#FFF3D6" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/></g><g><path d="M660 400 v-42" stroke="#2E7A3D" stroke-width="6"/><circle cx="660" cy="346" r="17" fill="#3E9B4F"/><circle cx="646" cy="360" r="11" fill="#3E9B4F"/><rect x="640" y="398" width="40" height="8" rx="3" fill="#B4652C"/></g></svg>`,
hanzi:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="h-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F8F1E2"/><stop offset="1" stop-color="#EFE2CB"/></linearGradient></defs><rect width="800" height="500" fill="url(#h-bg)"/><g stroke="#0FA093" opacity=".18" stroke-width="2"><rect x="130" y="70" width="300" height="300" fill="none"/><path d="M130 70l300 300M430 70L130 370M280 70v300M130 220h300" stroke-dasharray="8 7"/></g><g stroke="#0FA093" opacity=".18" stroke-width="2"><rect x="450" y="120" width="260" height="260" fill="none"/><path d="M450 120l260 260M710 120L450 380M580 120v260M450 250h260" stroke-dasharray="8 7"/></g><text x="165" y="330" font-family="'Noto Serif SC','Songti SC',serif" font-size="230" font-weight="700" fill="#2B2B33">还</text><text x="465" y="345" font-family="'Noto Serif SC','Songti SC',serif" font-size="210" font-weight="700" fill="#2B2B33">没</text><path d="M150 400 Q400 440 700 396" stroke="#B4652C" stroke-width="12" fill="none" stroke-linecap="round" opacity=".8"/><text x="152" y="452" font-family="ui-monospace,monospace" font-size="30" fill="#0B7C72" font-weight="700">hái méi · ещё не</text><g transform="rotate(4 690 420)"><rect x="655" y="385" width="72" height="72" rx="9" fill="#C33B33"/><text x="668" y="416" font-family="'Noto Serif SC',serif" font-size="26" fill="#FFF3D6">波丽</text><text x="668" y="446" font-family="'Noto Serif SC',serif" font-size="26" fill="#FFF3D6">娜印</text></g><rect x="60" y="40" width="90" height="26" rx="4" fill="#E8930C" opacity=".5" transform="rotate(-8 105 53)"/></svg>`,
flat:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="f-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12365A"/><stop offset="1" stop-color="#0D2A47"/></linearGradient></defs><rect width="800" height="500" fill="url(#f-bg)"/><g stroke="#7FB4E0" opacity=".13" stroke-width="1.5"><path d="M0 40h800M0 80h800M0 120h800M0 160h800M0 200h800M0 240h800M0 280h800M0 320h800M0 360h800M0 400h800M0 440h800"/><path d="M40 0v500M80 0v500M120 0v500M160 0v500M200 0v500M240 0v500M280 0v500M320 0v500M360 0v500M400 0v500M440 0v500M480 0v500M520 0v500M560 0v500M600 0v500M640 0v500M680 0v500M720 0v500M760 0v500"/></g><g stroke="#F6E9DF" stroke-width="4" fill="none"><rect x="240" y="250" width="320" height="110" rx="55"/><path d="M270 360l-14 30M530 360l14 30"/><circle cx="300" cy="250" r="0"/></g><g stroke="#2FD4C3" stroke-width="4" fill="none" stroke-linecap="round"><path d="M560 120v70"/><circle cx="560" cy="112" r="16"/><path d="M545 205v18M560 205v22M575 205v18" stroke-dasharray="4 6"/></g><g stroke="#FFB454" stroke-width="2.5" fill="none"><path d="M240 415h320M240 408v14M560 408v14"/></g><text x="352" y="445" font-family="ui-monospace,monospace" font-size="24" fill="#FFB454">2400</text><text x="60" y="70" font-family="ui-monospace,monospace" font-size="22" fill="#F6E9DF" letter-spacing="4" opacity=".9">ВАННАЯ · МЕЧТА · СПА</text><g stroke="#7FB4E0" stroke-width="2" fill="none" opacity=".7"><circle cx="720" cy="430" r="30"/><path d="M720 405v50M720 405l-8 14M720 405l8 14"/></g><g fill="#E23D7B" opacity=".85"><rect x="620" y="250" width="34" height="34" rx="4"/><rect x="660" y="250" width="34" height="34" rx="4" opacity=".55"/><rect x="620" y="290" width="34" height="34" rx="4" opacity=".55"/><rect x="660" y="290" width="34" height="34" rx="4"/></g></svg>`,
spb:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7B267"/><stop offset=".45" stop-color="#E86A8A"/><stop offset="1" stop-color="#4A3B78"/></linearGradient><linearGradient id="s-riv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E86A8A"/><stop offset="1" stop-color="#2A2050"/></linearGradient></defs><rect width="800" height="500" fill="url(#s-bg)"/><circle cx="560" cy="250" r="52" fill="#FFE9B8" opacity=".95"/><circle cx="560" cy="250" r="80" fill="#FFE9B8" opacity=".22"/><g fill="#FFF3D6"><circle cx="90" cy="50" r="2.5"/><circle cx="200" cy="90" r="2"/><circle cx="700" cy="45" r="2.5"/><circle cx="760" cy="110" r="2"/></g><g fill="#241B3A"><rect x="0" y="290" width="120" height="90"/><rect x="120" y="310" width="90" height="70"/><rect x="250" y="270" width="130" height="110"/><path d="M270 270a45 45 0 0190 0z"/><rect x="307" y="200" width="16" height="35"/><path d="M315 165l8 40h-16z"/><rect x="420" y="300" width="100" height="80"/><rect x="640" y="285" width="160" height="95"/><rect x="580" y="310" width="60" height="70"/><path d="M600 310l14-160 14 160z"/><rect x="610" y="120" width="8" height="40"/><path d="M614 96l5 28h-10z"/></g><path d="M0 380 Q400 340 800 380 L800 400 L0 400 Z" fill="#241B3A"/><path d="M180 392 q80 -34 160 0" stroke="#241B3A" stroke-width="10" fill="none"/><rect x="0" y="398" width="800" height="102" fill="url(#s-riv)"/><g stroke="#FFE9B8" stroke-width="3" opacity=".5" stroke-linecap="round"><path d="M540 420h44M556 440h30M520 460h60M570 480h26"/></g><g stroke="#241B3A" stroke-width="3" fill="none" stroke-linecap="round"><path d="M150 150q10-12 20 0q10-12 20 0"/><path d="M230 120q8-10 16 0q8-10 16 0"/><path d="M660 180q8-10 16 0q8-10 16 0"/></g></svg>`,
stage:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17102B"/><stop offset="1" stop-color="#2B1440"/></linearGradient><radialGradient id="g-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FF5C97"/><stop offset="1" stop-color="#FF5C97" stop-opacity="0"/></radialGradient><filter id="g-blur"><feGaussianBlur stdDeviation="7"/></filter></defs><rect width="800" height="500" fill="url(#g-bg)"/><path d="M120 0 L340 500 L180 500 L20 0 Z" fill="#FF5C97" opacity=".16"/><path d="M680 0 L460 500 L620 500 L780 0 Z" fill="#2FD4C3" opacity=".15"/><path d="M400 0 L300 500 L500 500 Z" fill="#FFB454" opacity=".1"/><ellipse cx="400" cy="330" rx="270" ry="46" fill="#FF5C97" opacity=".2" filter="url(#g-blur)"/><g filter="url(#g-blur)"><circle cx="130" cy="120" r="16" fill="#FF5C97" opacity=".55"/><circle cx="670" cy="90" r="13" fill="#2FD4C3" opacity=".55"/><circle cx="720" cy="220" r="10" fill="#FFB454" opacity=".5"/><circle cx="80" cy="260" r="9" fill="#2FD4C3" opacity=".45"/><circle cx="250" cy="70" r="8" fill="#FFB454" opacity=".5"/></g><g><circle cx="565" cy="205" r="52" fill="url(#g-glow)" opacity=".8"/><circle cx="565" cy="205" r="26" fill="#FFF3D6"/><path d="M565 189l4.8 9.8 10.8 1.6-7.8 7.6 1.8 10.7-9.6-5-9.6 5 1.8-10.7-7.8-7.6 10.8-1.6z" fill="#E23D7B"/><rect x="558" y="231" width="14" height="58" rx="7" fill="#F6E9DF"/></g><g fill="#0D0818"><circle cx="60" cy="430" r="26"/><circle cx="130" cy="445" r="30"/><circle cx="210" cy="432" r="25"/><circle cx="285" cy="448" r="31"/><circle cx="365" cy="435" r="26"/><circle cx="440" cy="450" r="30"/><circle cx="520" cy="436" r="25"/><circle cx="595" cy="450" r="31"/><circle cx="675" cy="436" r="26"/><circle cx="748" cy="450" r="29"/></g><g><circle cx="105" cy="405" r="5" fill="#FF5C97"/><circle cx="250" cy="410" r="5" fill="#2FD4C3"/><circle cx="330" cy="418" r="4" fill="#FFB454"/><circle cx="480" cy="412" r="5" fill="#FF5C97"/><circle cx="640" cy="408" r="5" fill="#2FD4C3"/><circle cx="715" cy="416" r="4" fill="#FF5C97"/></g><g fill="#FFF3D6" opacity=".9"><circle cx="330" cy="300" r="5"/><circle cx="360" cy="296" r="5"/><circle cx="390" cy="293" r="5"/><circle cx="420" cy="293" r="5"/><circle cx="450" cy="296" r="5"/><circle cx="480" cy="300" r="5"/><circle cx="300" cy="307" r="5"/><circle cx="510" cy="307" r="5"/></g></svg>`,
roofs:`<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="r-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD9A0"/><stop offset=".5" stop-color="#F2955E"/><stop offset="1" stop-color="#B65C7C"/></linearGradient></defs><rect width="800" height="500" fill="url(#r-bg)"/><circle cx="400" cy="290" r="86" fill="#FFF3D6"/><circle cx="400" cy="290" r="130" fill="#FFF3D6" opacity=".25"/><g fill="#3A2340"><path d="M0 340 L90 300 L180 340 L180 500 L0 500 Z"/><path d="M180 360 L300 320 L420 360 L420 500 L180 500 Z"/><path d="M420 345 L560 300 L700 345 L700 500 L420 500 Z"/><path d="M700 365 L800 330 L800 500 L700 500 Z"/><rect x="120" y="270" width="10" height="50"/><rect x="540" y="255" width="9" height="60"/><rect x="250" y="295" width="26" height="34"/></g><g stroke="#3A2340" stroke-width="4" stroke-linecap="round"><path d="M125 270v-34M107 246h36M113 234h24"/><path d="M544 255v-40M528 228h32"/></g><g fill="#2A1830"><ellipse cx="612" cy="296" rx="17" ry="11"/><circle cx="628" cy="288" r="7"/><path d="M624 283l3-7 4 6zM631 282l4-6 3 7z"/><path d="M596 296q-12 2-11-12" stroke="#2A1830" stroke-width="5" fill="none" stroke-linecap="round"/></g><rect x="0" y="430" width="800" height="70" fill="#241326"/><g><rect x="80" y="386" width="46" height="44" rx="9" fill="#E23D7B"/><path d="M126 394q20 4 0 24" stroke="#E23D7B" stroke-width="8" fill="none"/><rect x="150" y="392" width="42" height="38" rx="9" fill="#0FA093"/><path d="M192 400q18 4 0 20" stroke="#0FA093" stroke-width="7" fill="none"/><path d="M98 374c-6-8 6-11 0-19M166 380c-6-8 6-11 0-19" stroke="#FFF3D6" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/></g><g stroke="#3A2340" stroke-width="3" fill="none" stroke-linecap="round"><path d="M600 130q9-11 18 0q9-11 18 0"/><path d="M670 160q7-9 14 0q7-9 14 0"/></g></svg>`
};
const ART_KEYS = Object.keys(ART);
const artHTML = k => `<div class="art">${ART[k]||ART.tea}</div>`;
function coverHTML(cover, cls=''){
  if(!cover) return artHTML('tea');
  if(cover.startsWith('art:')) return artHTML(cover.slice(4));
  const src = window.Media ? Media.src(cover) : cover;
  return `<img class="cover-img ${cls}" src="${esc(src)}" data-media-src="${esc(cover)}" alt="" loading="lazy">`;
}

/* ---------- цвета авторов ---------- */
const COLORS = {
  rose:  {v:'--rose',  s:'--rose-soft',  i:'--rose-ink'},
  teal:  {v:'--teal',  s:'--teal-soft',  i:'--teal-ink'},
  amber: {v:'--amber', s:'--amber-soft', i:'--amber-ink'},
  violet:{v:'--violet',s:'--violet-soft',i:'--violet-ink'},
  blue:  {v:'--blue',  s:'--blue-soft',  i:'--blue-ink'},
  green: {v:'--green', s:'--green-soft', i:'--green-ink'}
};
const cvars = key => { const c = COLORS[key]||COLORS.rose;
  return `--ac:var(${c.v});--acs:var(${c.s});--aci:var(${c.i})`; };
