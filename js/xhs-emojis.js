'use strict';
/* ---------- кастомные смайлы «Сяохуншу» ----------
   Как добавить свой смайл (прямо через интерфейс GitHub):
   1. Загрузите картинку (PNG / WebP / SVG) в папку assets/emojis-xhs/
   2. Добавьте в массив ниже одну строку:
        { id:'имя', label:'подпись', src:'assets/emojis-xhs/файл.png' }
   id — латиница/цифры/дефис; в тексте сообщения он живёт как :xhs:имя:
*/
window.XHS_EMOJIS = [
  { id:'sly',         label:'Хитрая ухмылка',     src:'assets/emojis-xhs/sly.svg' },
  { id:'dog',         label:'Собачка-мем',        src:'assets/emojis-xhs/dog.svg' },
  { id:'cry-cute',    label:'Плачет от умиления', src:'assets/emojis-xhs/cry-cute.svg' },
  { id:'sweat-smile', label:'Неловкая улыбка',    src:'assets/emojis-xhs/sweat-smile.svg' },
  { id:'love',        label:'Влюблённый',         src:'assets/emojis-xhs/love.svg' },
  { id:'wink',        label:'Подмигивает',        src:'assets/emojis-xhs/wink.svg' }
];
