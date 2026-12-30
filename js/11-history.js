'use strict';
/* ---------- шторки и модалки в истории браузера ----------
   Одна запись истории на всю цепочку оверлеев: «Назад» закрывает
   верхний слой, не выкидывая из темы на галерею. */
(function(){
  if('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const stack = [];
  let entryActive = false;
  let ignorePop = 0;
  let pendingBack = 0;
  let popNav = false;

  const el = id => document.getElementById(id);

  function cancelPending(){
    if(pendingBack){ clearTimeout(pendingBack); pendingBack = 0; }
  }
  function goBack(){
    if(!entryActive) return;
    entryActive = false;
    ignorePop++;
    history.back();
  }
  function scheduleBack(){
    if(stack.length) return;
    cancelPending();
    pendingBack = setTimeout(()=>{
      pendingBack = 0;
      if(!stack.length) goBack();
    }, 0);
  }
  function open(id, closeFn){
    if(stack.some(x=>x.id===id)) return;
    stack.push({id, close:closeFn});
    if(entryActive) history.replaceState(Object.assign({}, history.state||{}, {teaOverlay:id}), '');
    else { history.pushState({teaOverlay:id}, ''); entryActive = true; }
  }
  function close(id){
    const i = stack.findIndex(x=>x.id===id);
    if(i < 0) return;
    stack.splice(i,1);
    scheduleBack();
  }
  function closeAll(){
    cancelPending();
    const list = stack.splice(0);
    list.reverse().forEach(x=>{ try{ x.close(); }catch(_){} });
    entryActive = false;
  }
  function watch(rootId, id, closeFn){
    const root = el(rootId);
    if(!root) return;
    new MutationObserver(()=>{
      const isOpen = root.children.length > 0;
      const inStack = stack.some(x=>x.id===id);
      if(isOpen && !inStack) open(id, closeFn);
      else if(!isOpen && inStack) close(id);
    }).observe(root, {childList:true});
  }

  window.teaOverlayOnPop = function(){
    if(ignorePop > 0){ ignorePop--; return true; }
    if(stack.length){
      entryActive = false;
      cancelPending();
      const list = stack.splice(0);
      list.reverse().forEach(x=>{ try{ x.close(); }catch(_){} });
      return true;
    }
    entryActive = false;
    return false;
  };
  window.teaPopNav = v => { popNav = !!v; };
  window.teaSyncRoute = function(state, url){
    if(entryActive || stack.length){
      closeAll();
      history.replaceState(state, '', url);
      return;
    }
    if(popNav) return;
    const cur = history.state || {};
    if(state.tea==='topic' && cur.tea==='topic' && cur.id===state.id) return;
    if(state.tea==='gallery' && cur.tea==='gallery') return;
    history.pushState(state, '', url);
  };

  /* «Меню темы» — класс show, поэтому подписываемся на открытие/закрытие вручную */
  const baseOpenHub = openTopicHub;
  openTopicHub = function(){
    baseOpenHub.apply(this, arguments);
    const s = el('topic-sheet');
    if(s && s.classList.contains('show')){
      open('hub', ()=>{
        s.classList.remove('show');
        const sc = el('sheet-scrim'); if(sc) sc.classList.remove('show');
      });
    }
  };
  const baseCloseHub = closeTopicSheet;
  closeTopicSheet = function(){
    const s = el('topic-sheet');
    const wasOpen = !!(s && s.classList.contains('show'));
    baseCloseHub.apply(this, arguments);
    if(wasOpen) close('hub');
  };

  /* Настройки */
  const baseOpenDrawer = openDrawer;
  openDrawer = function(){
    baseOpenDrawer.apply(this, arguments);
    open('drawer', ()=>{
      const d = el('drawer'); if(d) d.classList.remove('show');
      const sc = el('drawer-scrim'); if(sc) sc.classList.remove('show');
    });
  };
  const baseCloseDrawer = closeDrawer;
  closeDrawer = function(){
    const d = el('drawer');
    const wasOpen = !!(d && d.classList.contains('show'));
    baseCloseDrawer.apply(this, arguments);
    if(wasOpen) close('drawer');
  };

  /* Суфлёр */
  const baseTogglePrompter = togglePrompter;
  togglePrompter = function(){
    const before = el('prompter');
    const wasOpen = !!(before && before.classList.contains('show'));
    baseTogglePrompter.apply(this, arguments);
    const p = el('prompter');
    const isOpen = !!(p && p.classList.contains('show'));
    if(isOpen && !wasOpen){
      open('prompter', ()=>{
        p.classList.remove('show');
        const sc = el('pr-scrim'); if(sc) sc.classList.remove('show');
      });
    } else if(!isOpen && wasOpen) close('prompter');
  };
  const baseClosePrompter = closePrompter;
  closePrompter = function(){
    const p = el('prompter');
    const wasOpen = !!(p && p.classList.contains('show'));
    baseClosePrompter.apply(this, arguments);
    if(wasOpen) close('prompter');
  };

  /* Модалки, лайтбокс и поповер-меню живут в контейнерах */
  watch('modal-root', 'modal', ()=>{
    if(document.getElementById('editfull') && typeof efClose==='function'){ efClose(false); return; }
    const btn = document.querySelector('#modal-root [data-close]');
    if(btn){ btn.click(); return; }
    if(typeof closeModal==='function') closeModal();
  });
  watch('lightbox-root', 'lightbox', ()=>{ const r = el('lightbox-root'); if(r) r.innerHTML = ''; });
  watch('menu-root', 'menu', ()=>{ if(typeof closeMenu==='function') closeMenu(); });
})();
