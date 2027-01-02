'use strict';
/* ============ ЛУННАЯ КОЛЫБЕЛЬ: ЖИВАЯ HERO-СЦЕНА ============ */
(function(){
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const GEM_SIZES = [7,10,8,12,9,11,7,13,8,10];
  const GEM_COUNT = GEM_SIZES.length;
  const isLayla = () => document.documentElement.dataset.theme === 'layla';
  const clamp = (v,a,b) => v < a ? a : (v > b ? b : v);
  const supportsOrientation = typeof window.DeviceOrientationEvent !== 'undefined';
  const needsPermission = supportsOrientation && typeof DeviceOrientationEvent.requestPermission === 'function';
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  let hero=null, scene=null, gemsBox=null, sphereConst=null;
  let pends=[], gems=[];
  let raf=0, running=false, lastTs=0, elapsed=0, gemWidth=0;
  let tilt=0, targetTilt=0, orientationSeen=false, betaVal=0;
  let pointerBound=false, askBound=false, orientationBound=false;
  let permissionAsked=false, orientationGranted=false;
  let resizeObs=null, mainObs=null;

  function svgMarkup(){
    return `
      <div class="layla-sky"></div>
      <div class="layla-mist" aria-hidden="true"><i></i><i></i><i></i></div>
      <svg class="layla-astrolabe" viewBox="0 0 560 420" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <radialGradient id="layla-sphere" cx="36%" cy="27%" r="74%">
            <stop offset="0%" stop-color="#F4FCFF"/>
            <stop offset="29%" stop-color="#BCE8FF"/>
            <stop offset="72%" stop-color="#8ED6FF"/>
            <stop offset="100%" stop-color="#4D8EC4" stop-opacity=".3"/>
          </radialGradient>
          <linearGradient id="layla-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#D4AF6A"/>
            <stop offset="52%" stop-color="#E5C585"/>
            <stop offset="100%" stop-color="#D4AF6A"/>
          </linearGradient>
          <linearGradient id="layla-silver" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#E8EFF5"/>
            <stop offset="55%" stop-color="#A8C6D8"/>
            <stop offset="100%" stop-color="#D6E6F0"/>
          </linearGradient>
          <linearGradient id="layla-ice" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#EAF9FF"/>
            <stop offset="45%" stop-color="#BCE8FF"/>
            <stop offset="100%" stop-color="#8ED6FF"/>
          </linearGradient>
          <filter id="layla-glow" x="-90%" y="-90%" width="280%" height="280%">
            <feGaussianBlur stdDeviation="3.2" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <filter id="layla-softglow" x="-120%" y="-120%" width="340%" height="340%">
            <feGaussianBlur stdDeviation="9"/>
          </filter>
          <clipPath id="layla-sphere-clip"><circle cx="340" cy="208" r="52"/></clipPath>
          <mask id="layla-crescent-cut">
            <rect width="560" height="420" fill="#fff"/>
            <circle cx="348" cy="205" r="15" fill="#000"/>
          </mask>
        </defs>

        <g class="layla-hoop" fill="none">
          <ellipse cx="340" cy="96" rx="132" ry="31" stroke="url(#layla-gold)" stroke-width="2" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".95"/>
          <ellipse cx="340" cy="93" rx="124" ry="26" stroke="url(#layla-silver)" stroke-width=".9" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".68"/>
          <path d="M208 96Q340 134 472 96" stroke="url(#layla-gold)" stroke-width=".8" opacity=".4"/>
          <path d="M208 96Q340 58 472 96" stroke="url(#layla-gold)" stroke-width="1" opacity=".46"/>
          <path d="M212 91Q340 121 468 91" stroke="url(#layla-silver)" stroke-width=".6" opacity=".3"/>
          <g fill="#E5C585">
            <circle cx="208" cy="96" r="2.3"/>
            <circle cx="472" cy="96" r="2.3"/>
            <circle cx="340" cy="65" r="1.8"/>
            <circle cx="340" cy="127" r="1.5" opacity=".6"/>
          </g>
        </g>

        <g class="layla-spindle" filter="url(#layla-glow)" transform="translate(0 22)">
          <line x1="340" y1="52" x2="340" y2="94" stroke="url(#layla-gold)" stroke-width=".7" opacity=".7"/>
          <polygon points="340,18 354,50 340,90 326,50" fill="url(#layla-ice)" stroke="rgba(229,197,133,.9)" stroke-width=".8"/>
          <path d="M340 18L340 90M326 50L340 54L354 50" stroke="rgba(229,197,133,.58)" stroke-width=".55" fill="none"/>
          <polygon points="340,18 326,50 340,54" fill="#fff" opacity=".3"/>
          <circle cx="340" cy="18" r="1.6" fill="#EAF9FF"/>
        </g>

        <line class="layla-thread" x1="340" y1="96" x2="340" y2="156" stroke="url(#layla-ice)" stroke-width=".7" opacity=".72"/>

        <g class="layla-pend" data-pivot="250 96">
          <line x1="250" y1="96" x2="250" y2="143" stroke="url(#layla-ice)" stroke-width=".65" opacity=".8"/>
          <circle cx="250" cy="96" r="2.1" fill="#E5C585"/>
          <g transform="translate(250,150)" filter="url(#layla-glow)">
            <path d="M0 -15L3.2 -3.2L15 0L3.2 3.2L0 15L-3.2 3.2L-15 0L-3.2 -3.2Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.85)" stroke-width=".65"/>
            <circle r="1.7" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="430 96">
          <line x1="430" y1="96" x2="430" y2="175" stroke="url(#layla-ice)" stroke-width=".65" opacity=".72"/>
          <circle cx="430" cy="96" r="2.1" fill="#E5C585"/>
          <g transform="translate(430,182)" filter="url(#layla-glow)">
            <path d="M0 -12L2.6 -2.6L12 0L2.6 2.6L0 12L-2.6 2.6L-12 0L-2.6 -2.6Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.8)" stroke-width=".6"/>
            <circle r="1.4" fill="#fff" opacity=".8"/>
          </g>
        </g>

        <circle cx="340" cy="208" r="60" fill="rgba(142,214,255,.16)" filter="url(#layla-softglow)"/>
        <g class="layla-sphere">
          <circle cx="340" cy="208" r="52" fill="url(#layla-sphere)" stroke="rgba(214,230,240,.62)" stroke-width="1"/>
          <g clip-path="url(#layla-sphere-clip)">
            <g class="layla-constellation">
              <circle cx="334" cy="205" r="18" fill="#EAF9FF" mask="url(#layla-crescent-cut)" opacity=".9"/>
              <path d="M331 203q3 2.5 6 0" stroke="#355C86" stroke-width=".8" fill="none" stroke-linecap="round" opacity=".75"/>
              <text x="348" y="193" fill="#EAF9FF" font-size="7" font-family="ui-rounded,system-ui,sans-serif" opacity=".6">z</text>
              <text x="355" y="187" fill="#EAF9FF" font-size="5.5" font-family="ui-rounded,system-ui,sans-serif" opacity=".5">z</text>
              <path d="M362 184l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4z" fill="#EAF9FF" opacity=".9"/>
              <path d="M369 221l1.1 3.6 3.6 1.1-3.6 1.1-1.1 3.6-1.1-3.6-3.6-1.1 3.6-1.1z" fill="#EAF9FF" opacity=".72"/>
              <path d="M316 229l1 3.2 3.2 1-3.2 1-1 3.2-1-3.2-3.2-1 3.2-1z" fill="#EAF9FF" opacity=".62"/>
              <path d="M318 181l.9 2.8 2.8.9-2.8.9-.9 2.8-.9-2.8-2.8-.9 2.8-.9z" fill="#EAF9FF" opacity=".58"/>
              <circle cx="354" cy="233" r="1" fill="#EAF9FF" opacity=".6"/>
              <circle cx="362" cy="199" r=".8" fill="#EAF9FF" opacity=".55"/>
            </g>
            <ellipse cx="320" cy="184" rx="25" ry="9" fill="#fff" opacity=".2" transform="rotate(-28 320 184)"/>
          </g>
          <circle cx="326" cy="184" r="6" fill="#fff" opacity=".28"/>
        </g>
      </svg>`;
  }

  function bindInput(){
    if(!hero) return;
    if(!pointerBound){
      hero.addEventListener('pointermove', onPointerMove, {passive:true});
      hero.addEventListener('pointerleave', onPointerLeave, {passive:true});
      pointerBound = true;
    }
    if(orientationGranted){
      attachOrientation();
    } else if(supportsOrientation){
      if(needsPermission){
        if(!permissionAsked && !askBound){
          hero.addEventListener('pointerdown', onAsk, {passive:true});
          askBound = true;
        }
      } else {
        attachOrientation();
      }
    }
  }

  function unbindInput(){
    if(hero){
      if(pointerBound){
        hero.removeEventListener('pointermove', onPointerMove);
        hero.removeEventListener('pointerleave', onPointerLeave);
        pointerBound = false;
      }
      if(askBound){
        hero.removeEventListener('pointerdown', onAsk);
        askBound = false;
      }
    }
    if(orientationBound){
      window.removeEventListener('deviceorientation', onOrientation);
      orientationBound = false;
    }
    orientationSeen = false;
  }

  function attachOrientation(){
    if(orientationBound || !supportsOrientation) return;
    window.addEventListener('deviceorientation', onOrientation, {passive:true});
    orientationBound = true;
  }

  function onAsk(){
    if(permissionAsked) return;
    permissionAsked = true;
    try{
      DeviceOrientationEvent.requestPermission().then(r=>{
        if(r === 'granted'){
          orientationGranted = true;
          attachOrientation();
        }
      }).catch(()=>{});
    }catch(e){}
    if(hero) hero.removeEventListener('pointerdown', onAsk);
    askBound = false;
  }

  function onOrientation(e){
    if(e.gamma == null || !isFinite(e.gamma)) return;
    orientationSeen = true;
    betaVal = Number(e.beta) || 0;
    targetTilt = clamp(e.gamma / 28, -1, 1);
  }

  function onPointerMove(e){
    if(orientationSeen || !hero) return;
    const r = hero.getBoundingClientRect();
    if(!r.width) return;
    targetTilt = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1);
  }

  function onPointerLeave(){
    if(!orientationSeen) targetTilt = 0;
  }

  function resizeScene(){
    if(!gemsBox) return;
    gemWidth = gemsBox.clientWidth || (hero ? hero.clientWidth : 0);
    gems.forEach(g => { g.x = clamp(g.x, 0, Math.max(0, gemWidth - g.size)); });
  }

  function seedGems(){
    if(!gemsBox) return;
    gemWidth = gemsBox.clientWidth || (hero ? hero.clientWidth : 0);
    gems = Array.from(gemsBox.children).map((el, i) => ({
      el, size: GEM_SIZES[i] || 8, x: 0, vx: 0, rot: i * 17
    }));
    const step = gemWidth / GEM_COUNT;
    gems.forEach((g, i) => {
      g.x = clamp(step * (i + 0.5) - g.size / 2, 0, Math.max(0, gemWidth - g.size));
      drawGem(g);
    });
  }

  function drawGem(g){
    /* Кристаллы всегда лежат на нижней кромке: никакой вертикальной скорости. */
    g.el.style.transform = 'translate3d(' + g.x.toFixed(2) + 'px,0,0) rotate(' + (g.rot % 360).toFixed(2) + 'deg)';
  }

  function settleGems(w){
    /* Несколько проходов: у края ромбики не должны слипаться в одну точку. */
    for(let pass=0; pass<10; pass++){
      for(let i=0;i<gems.length;i++){
        const a = gems[i];
        for(let j=i+1;j<gems.length;j++){
          const b = gems[j];
          const min = (a.size + b.size) * 0.8 + 2;
          let d = b.x - a.x;
          if(Math.abs(d) < min){
            const dir = d >= 0 ? 1 : -1;
            const push = (min - Math.abs(d)) * 0.5;
            a.x -= push * dir;
            b.x += push * dir;
            const avg = (a.vx + b.vx) / 2;
            a.vx += (avg - a.vx) * 0.18;
            b.vx += (avg - b.vx) * 0.18;
          }
        }
      }
      for(const g of gems){
        g.x = clamp(g.x, 0, Math.max(0, w - g.size));
      }
    }
  }

  function tick(ts){
    if(!running) return;
    if(!isLayla() || !scene || !scene.isConnected || !hero || !hero.isConnected){ stop(); return; }
    if(!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    elapsed += dt;
    tilt += (targetTilt - tilt) * Math.min(1, dt * 6.5);
    const motion = reduceMotion ? 0 : 1;

    for(const p of pends){
      const acc = -p.k * Math.sin(p.angle) - p.d * p.vel + tilt * 1.05 * motion;
      p.vel += acc * dt;
      p.angle = clamp(p.angle + p.vel * dt, -0.62, 0.62);
      p.el.setAttribute('transform', 'rotate(' + (p.angle * 180 / Math.PI).toFixed(2) + ' ' + p.px + ' ' + p.py + ')');
    }

    if(sphereConst && motion) sphereConst.setAttribute('transform', 'rotate(' + ((elapsed * 5) % 360).toFixed(2) + ' 340 208)');

    const w = gemWidth || (gemsBox ? gemsBox.clientWidth : 0);
    /* beta>0 — телефон держат к себе; низ остаётся низом, поэтому гравитация
       только прижимает ромбики к bottom, а gamma катит их по x. */
    const grounded = betaVal > 0 ? 1 : 0.85;
    for(const g of gems){
      g.vx += tilt * 760 * dt * motion * grounded;
      g.vx = clamp(g.vx * Math.pow(0.18, dt), -950, 950);
      g.x += g.vx * dt;
      const max = Math.max(0, w - g.size);
      if(g.x < 0){ g.x = 0; g.vx = -g.vx * 0.42; }
      else if(g.x > max){ g.x = max; g.vx = -g.vx * 0.42; }
      g.rot += g.vx * dt * 1.8;
    }
    settleGems(w);
    for(const g of gems) drawGem(g);
    raf = requestAnimationFrame(tick);
  }

  function start(){
    if(running || !scene) return;
    running = true;
    lastTs = 0;
    raf = requestAnimationFrame(tick);
  }

  function stop(){
    running = false;
    if(raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
  }

  function mount(){
    if(!isLayla()){ unmount(); return; }
    const h = document.querySelector('#main .hero');
    if(!h){ unmount(); return; }
    if(scene && hero === h && scene.isConnected) return;
    unmount();

    hero = h;
    const wrap = document.createElement('div');
    wrap.className = 'layla-scene';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = svgMarkup();
    hero.appendChild(wrap);
    scene = wrap;
    sphereConst = wrap.querySelector('.layla-constellation');
    pends = Array.from(wrap.querySelectorAll('.layla-pend')).map((el, i) => {
      const pt = (el.dataset.pivot || '0 0').split(/\s+/).map(Number);
      return { el, px: pt[0], py: pt[1], angle: 0, vel: 0, k: 2.35 + i * 0.18, d: 0.85 + i * 0.08 };
    });

    gemsBox = document.createElement('div');
    gemsBox.className = 'layla-gems';
    GEM_SIZES.forEach(size => {
      const g = document.createElement('i');
      g.className = 'layla-gem';
      g.style.setProperty('--gs', size + 'px');
      gemsBox.appendChild(g);
    });
    hero.appendChild(gemsBox);

    if(typeof ResizeObserver !== 'undefined'){
      resizeObs = new ResizeObserver(() => { if(scene){ resizeScene(); } });
      resizeObs.observe(hero);
    }
    if(typeof MutationObserver !== 'undefined' && !mainObs){
      const main = document.getElementById('main');
      if(main){
        mainObs = new MutationObserver(() => {
          if(!document.querySelector('#main .hero')) unmount();
        });
        mainObs.observe(main, {childList:true});
      }
    }

    bindInput();
    resizeScene();
    seedGems();
    requestAnimationFrame(() => { if(scene){ resizeScene(); start(); } });
  }

  function unmount(){
    stop();
    if(mainObs){ mainObs.disconnect(); mainObs = null; }
    if(resizeObs){ resizeObs.disconnect(); resizeObs = null; }
    unbindInput();
    if(gemsBox && gemsBox.parentNode) gemsBox.parentNode.removeChild(gemsBox);
    if(scene && scene.parentNode) scene.parentNode.removeChild(scene);
    hero = null; scene = null; gemsBox = null; sphereConst = null;
    pends = []; gems = [];
    tilt = 0; targetTilt = 0; elapsed = 0; gemWidth = 0; betaVal = 0;
  }

  function sync(){
    if(isLayla()) mount();
    else unmount();
  }

  const Public = {
    sync,
    setTilt(v){ targetTilt = clamp(Number(v) || 0, -1, 1); },
    isRunning(){ return running; },
    isActive(){ return !!scene; },
    tilt(){ return tilt; }
  };
  window.LaylaHero = Public;

  const _laylaRenderGallery = renderGallery;
  renderGallery = function(){
    const out = _laylaRenderGallery.apply(this, arguments);
    Public.sync();
    return out;
  };
  const _laylaSetTheme = setTheme;
  setTheme = function(){
    const out = _laylaSetTheme.apply(this, arguments);
    Public.sync();
    return out;
  };
  Public.sync();
})();
