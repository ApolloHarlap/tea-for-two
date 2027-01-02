'use strict';
/* ---------- старт ---------- */
function init(){
  loadState();
  ensureWorkTopic();
  state.settings.theme = themeById(state.settings.theme).id;
  document.documentElement.dataset.theme = state.settings.theme;
  renderHeader(); renderGallery(); renderFooter();
  const hm=location.hash.match(/^#t=([0-9a-f-]+)$/i);
  if(hm&&topicById(hm[1])) openTopic(hm[1]);
  initSnow();
  if(!identity) identityModal(true);
  const cfgBootPending = window.__teaCfgBootPending;
  if(!cfgBootPending && cloud.creds && cloud.creds.url && cloud.creds.key)
    connectCloud(cloud.creds.url, cloud.creds.key, true);
  window.__teaCfgBootPending = false;
  window.__teaInitDone = true;
}
init();
nightlyBoot();
