/* ---------- маршрут к облаку: напрямую или через курьера Cloudflare ---------- */
const CLOUD_PROXY_BASE = 'https://tea-proxy.mukuro-ananas69-96.workers.dev';
let cloudRoute = 'direct';
const _origFetch = window.fetch.bind(window);
function cloudHost(){
  try{ return new URL((cloud.creds && cloud.creds.url) || '').host; }catch(e){ return ''; }
}
function rewriteCloud(input){
  try{
    const u = typeof input === 'string' ? input : (input && input.url) || '';
    const host = cloudHost();
    if (cloudRoute === 'proxy' && host && u.includes(host)) return u.replace('https://' + host, CLOUD_PROXY_BASE);
  }catch(e){}
  return input;
}
window.fetch = function(input, init){
  const r = rewriteCloud(input);
  if (r !== input && input instanceof Request) return _origFetch(new Request(r, input), init);
  return _origFetch(r, init);
};
(async () => {
  const host = cloudHost();
  if(!host) return;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4000);
  try{
    await _origFetch('https://' + host + '/rest/v1/', { method: 'HEAD', signal: ctl.signal });
    cloudRoute = 'direct';
  }catch(e){
    cloudRoute = 'proxy';
    try{ toast('Рабочая сеть режет Supabase — иду через курьера Cloudflare', { icon: 'cloud', dur: 6000 }); }catch(_){}
  }finally{ clearTimeout(t); }
})();