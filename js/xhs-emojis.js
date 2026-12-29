'use strict';
/* ---------- кастомные смайлы «Сяохуншу» ----------
   Как добавить свой смайл (прямо через интерфейс GitHub):
   1. Загрузите картинку (PNG / WebP / SVG) в папку assets/emojis-xhs/
   2. Добавьте в массив ниже одну строку:
        { id:'имя', label:'подпись', src:'assets/emojis-xhs/файл.png' }
   id — латиница/цифры/дефис; в тексте сообщения он живёт как :xhs:имя:
*/
window.XHS_EMOJIS = [
  { id:'laugh-cry',  label:'Смеётся до слёз', src:'assets/emojis-xhs/laugh-cry.png' },
  { id:'face-pull',  label:'Тянет лицо',      src:'assets/emojis-xhs/face-pull.png' },
  { id:'shy',        label:'Стесняется',      src:'assets/emojis-xhs/shy.png' },
  { id:'heart-eyes', label:'Глаза-сердечки',  src:'assets/emojis-xhs/heart-eyes.png' },
  { id:'sweat',      label:'Пот от стыда',    src:'assets/emojis-xhs/sweat.png' },
  { id:'facepalm',   label:'Закрывает лицо',  src:'assets/emojis-xhs/facepalm.png' },
  { id:'doge',       label:'Doge',            src:'assets/emojis-xhs/doge.png' },
  { id:'yawning-cat', label:'Зевает в горшке', src:'assets/emojis-xhs/yawning-cat.svg' }
];
