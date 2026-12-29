'use strict';
/* ---------- старт ---------- */
function init(){
  loadState();
  ensureWorkTopic();
  document.documentElement.dataset.theme = state.settings.theme || 'latte';
  renderHeader(); renderGallery(); renderFooter();
  const hm=location.hash.match(/^#t=([0-9a-f-]+)$/i);
  if(hm&&topicById(hm[1])) openTopic(hm[1]);
  initSnow();
  if(!identity) identityModal(true);
  if(cloud.creds && cloud.creds.url && cloud.creds.key)
    connectCloud(cloud.creds.url, cloud.creds.key, true);
}
init();
nightlyBoot();