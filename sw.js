const CACHE = 'tea4two-v42';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg',
  './css/theme.css', './css/base.css', './css/components.css', './css/extras.css', './css/custom.css', './css/vibe.css', './css/tour.css',
  './js/01-core.js', './js/02-state.js', './js/18-media.js', './js/03-ui.js', './js/12-proxy.js', './js/04-cloud.js', './js/05-ai.js',
  './js/06-reader.js', './js/07-guard.js', './js/08-events.js', './js/09-extras.js', './js/11-history.js', './js/xhs-emojis.js',
  './js/13-emoji.js', './js/15-tautology.js', './js/14-workbot.js', './js/16-vibe.js', './js/17-tour.js', './js/10-boot.js',
  './assets/emojis-twemoji/1f919.svg', './assets/emojis-twemoji/1f5ff.svg', './assets/emojis-twemoji/1f90f.svg',
  './assets/emojis-twemoji/1f611.svg', './assets/emojis-twemoji/1f975.svg', './assets/emojis-twemoji/1f923.svg',
  './assets/emojis-twemoji/1f431.svg', './assets/emojis-twemoji/1f62c.svg', './assets/emojis-twemoji/270c.svg',
  './assets/emojis-twemoji/1f449.svg', './assets/emojis-twemoji/1f448.svg',
  './assets/emojis-twemoji/2764.svg', './assets/emojis-twemoji/1f634.svg', './assets/emojis-twemoji/1f44b.svg',
  './assets/emojis-twemoji/1f630.svg', './assets/emojis-twemoji/1f631.svg', './assets/emojis-twemoji/1f638.svg',
  './assets/emojis-twemoji/1f602.svg',
  './assets/emojis-xhs/laugh-cry.png', './assets/emojis-xhs/face-pull.png', './assets/emojis-xhs/shy.png',
  './assets/emojis-xhs/heart-eyes.png', './assets/emojis-xhs/sweat.png', './assets/emojis-xhs/facepalm.png',
  './assets/emojis-xhs/doge.png', './assets/emojis-xhs/yawning-cat.svg',
  './assets/emojis-xhs/side-eye.png', './assets/emojis-xhs/selfie.png', './assets/emojis-xhs/awkward.png',
  './assets/emojis-xhs/giggle.png', './assets/emojis-xhs/disdain.png', './assets/emojis-xhs/crying.png',
  './assets/emojis-xhs/snicker.png', './assets/emojis-xhs/panicked.png', './assets/emojis-xhs/thumbs-up.png',
  './assets/emojis-xhs/lurking.png', './assets/emojis-xhs/smitten.png', './assets/emojis-xhs/fairy.png',
  './assets/emojis-xhs/good-night.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {})));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== location.origin) {
    if (url.hostname.indexOf('fonts.g') === 0) {
      e.respondWith(caches.open(CACHE).then(async c => {
        const hit = await c.match(req);
        const net = fetch(req).then(r => { c.put(req, r.clone()); return r; }).catch(() => hit);
        return hit || net;
      }));
    }
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => {
      const cp = r.clone();
      caches.open(CACHE).then(c => c.put('./index.html', cp));
      return r;
    }).catch(() => caches.match('./index.html').then(r => r || caches.match('./'))));
    return;
  }

  e.respondWith(caches.match(req, {ignoreSearch:true}).then(hit => hit || fetch(req).then(r => {
    const cp = r.clone();
    caches.open(CACHE).then(c => c.put(req, cp));
    return r;
  })));
});
self.addEventListener('push',e=>{
  let d={};
  try{ d=e.data?e.data.json():{}; }catch(_){ d={body:e.data?e.data.text():''}; }
  e.waitUntil(self.registration.showNotification(d.title||'Чай на двоих',{
    body:d.body||'', icon:'icon.svg', badge:'icon.svg', tag:d.tag||'tea4two', data:{url:d.url||'/'}
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const c of list){ if('focus' in c) return c.focus(); }
    return clients.openWindow((e.notification.data&&e.notification.data.url)||'/');
  }));
});
