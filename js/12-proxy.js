/* ---------- маршрут к облаку: напрямую или через курьера Cloudflare ----------
   Маршрут проверяется лениво и запоминается для хоста Supabase: probeRoute()
   вызывается из connectCloud() до createClient(), поэтому первое подключение
   уже знает, режет ли сеть прямой доступ. Плюс к этому любой сетевой обрыв
   на прямом маршруте один раз повторяется через курьера. */
const CLOUD_PROXY_BASE = 'https://tea-proxy.mukuro-ananas69-96.workers.dev';
let cloudRoute = 'direct';
const routeCache = new Map();   // host → 'direct' | 'proxy'
const routeProbing = new Map(); // host → Promise
let routeNoticeShown = false;
const _origFetch = window.fetch.bind(window);

function cloudHost(){
  try{ return new URL((cloud.creds && cloud.creds.url) || '').host; }catch(e){ return ''; }
}
function hostOf(target){
  const s = String(target || '');
  if(!s) return '';
  try{ return new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s).host; }catch(e){ return ''; }
}
function proxyUrl(url, host){
  host = host || cloudHost();
  const s = String(url || '');
  if(!host) return url;
  const base = 'https://' + host;
  const at = s.indexOf(base);
  return at < 0 ? url : CLOUD_PROXY_BASE + s.slice(at + base.length);
}
function routeNotice(){
  if(routeNoticeShown) return;
  routeNoticeShown = true;
  try{ toast('Рабочая сеть режет Supabase — иду через курьера Cloudflare', {icon:'cloud', dur:6000}); }catch(_){}
}
function markProxy(host){
  cloudRoute = 'proxy';
  if(host) routeCache.set(host, 'proxy');
  routeNotice();
}
async function probeRoute(target, force){
  const host = hostOf(target) || cloudHost();
  if(!host) return cloudRoute;
  if(!force && routeCache.has(host)){ cloudRoute = routeCache.get(host); return cloudRoute; }
  if(routeProbing.has(host)) return routeProbing.get(host);
  const job = (async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    let route = 'direct';
    try{
      await _origFetch('https://' + host + '/rest/v1/', { method: 'HEAD', signal: ctl.signal });
    }catch(e){
      route = 'proxy';
    }finally{
      clearTimeout(timer);
      routeProbing.delete(host);
    }
    routeCache.set(host, route);
    cloudRoute = route;
    if(route === 'proxy') routeNotice();
    return route;
  })();
  routeProbing.set(host, job);
  return job;
}
function toProxy(input, host){
  if(typeof input === 'string') return proxyUrl(input, host);
  if(input instanceof Request){
    const target = proxyUrl(input.url, host);
    try{ return new Request(target, input); }catch(e){ return target; }
  }
  return input;
}
window.fetch = function(input, init){
  const host = cloudHost();
  const raw = typeof input === 'string' ? input : (input && input.url) || '';
  if(!host || !raw || raw.indexOf(host) < 0 || raw.indexOf(CLOUD_PROXY_BASE) === 0) return _origFetch(input, init);
  if(cloudRoute === 'proxy') return _origFetch(toProxy(input, host), init);
  /* Прямой маршрут: клонируем запрос заранее, чтобы после обрыва его можно
     было повторить через курьера (тело оригинала к этому моменту уже съедено). */
  let retry = null;
  if(input instanceof Request){ try{ retry = input.clone(); }catch(e){ retry = null; } }
  return _origFetch(input, init).catch(err => {
    if(!retry && typeof input !== 'string') throw err;
    markProxy(host);
    return _origFetch(retry ? new Request(proxyUrl(raw, host), retry) : proxyUrl(raw, host), init);
  });
};
(async () => {
  const host = cloudHost();
  if(host) probeRoute(host);
})();
