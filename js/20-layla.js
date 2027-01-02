'use strict';
/* ============ ЛУННАЯ КОЛЫБЕЛЬ: ЖИВАЯ HERO-СЦЕНА ============ */
(function(){
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const GEM_SIZES = [9,13,8,16,10,12,8,14,9,11];
  const GEM_COUNT = GEM_SIZES.length;
  const isLayla = () => document.documentElement.dataset.theme === 'layla';
  const clamp = (v,a,b) => v < a ? a : (v > b ? b : v);
  const supportsOrientation = typeof window.DeviceOrientationEvent !== 'undefined';
  const needsPermission = supportsOrientation && typeof DeviceOrientationEvent.requestPermission === 'function';
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  let hero=null, scene=null, gemsBox=null, sphereConst=null, sphereRing=null;
  let pends=[], gems=[];
  let raf=0, running=false, lastTs=0, elapsed=0, gemWidth=0;
  let tilt=0, targetTilt=0, orientationSeen=false;
  let pointerBound=false, askBound=false, orientationBound=false;
  let permissionAsked=false, orientationGranted=false;
  let resizeObs=null, mainObs=null;

  function svgMarkup(){
    return `
      <div class="layla-sky"></div>
      <div class="layla-mist" aria-hidden="true"><i></i><i></i><i></i></div>
      <svg class="layla-astrolabe" viewBox="0 0 560 420" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <radialGradient id="layla-sphere" cx="36%" cy="30%" r="74%">
            <stop offset="0%" stop-color="#F4FCFF"/>
            <stop offset="30%" stop-color="#BCE8FF"/>
            <stop offset="68%" stop-color="#8ED6FF"/>
            <stop offset="100%" stop-color="#4D8EC4" stop-opacity=".3"/>
          </radialGradient>
          <linearGradient id="layla-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#D4AF6A"/>
            <stop offset="52%" stop-color="#E5C585"/>
            <stop offset="100%" stop-color="#D4AF6A"/>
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
          <clipPath id="layla-sphere-clip"><circle cx="340" cy="170" r="54"/></clipPath>
        </defs>

        <g class="layla-rings" fill="none" stroke="url(#layla-gold)">
          <circle cx="340" cy="170" r="70" stroke-width=".8" opacity=".9"/>
          <circle cx="340" cy="170" r="112" stroke-width=".7" opacity=".55" stroke-dasharray="2 7"/>
          <circle cx="340" cy="170" r="154" stroke-width=".8" opacity=".36"/>
          <circle cx="340" cy="170" r="198" stroke-width=".6" opacity=".2" stroke-dasharray="1 11"/>
          <path d="M340 8A162 162 0 0 1 502 170" stroke-width=".7" opacity=".34"/>
          <path d="M340 12A158 158 0 0 0 182 170" stroke-width=".7" opacity=".24"/>
          <path d="M340 24A146 146 0 0 1 486 170" stroke-width=".6" opacity=".2"/>
        </g>
        <g class="layla-ticks" stroke="url(#layla-gold)" stroke-width=".65" opacity=".52"></g>

        <circle cx="340" cy="170" r="64" fill="rgba(142,214,255,.15)" filter="url(#layla-softglow)"/>
        <g class="layla-sphere">
          <circle cx="340" cy="170" r="54" fill="url(#layla-sphere)" stroke="rgba(214,230,240,.6)" stroke-width="1"/>
          <circle cx="340" cy="170" r="58" fill="none" stroke="url(#layla-gold)" stroke-width=".7" opacity=".35" stroke-dasharray="1 5"/>
          <g clip-path="url(#layla-sphere-clip)">
            <g class="layla-constellation" fill="none" stroke="#EAF8FF" stroke-width=".8" opacity=".68">
              <path d="M302 151l13 9 12-15 11 17 15-7 10 11"/>
              <path d="M318 187l11-10 13 6 9-13"/>
              <circle cx="302" cy="151" r="1.7" fill="#fff" stroke="none"/>
              <circle cx="315" cy="160" r="2.2" fill="#fff" stroke="none"/>
              <circle cx="327" cy="145" r="1.5" fill="#fff" stroke="none"/>
              <circle cx="338" cy="162" r="1.8" fill="#fff" stroke="none"/>
              <circle cx="353" cy="155" r="1.3" fill="#fff" stroke="none"/>
              <circle cx="363" cy="166" r="1.9" fill="#fff" stroke="none"/>
              <circle cx="329" cy="177" r="1.4" fill="#fff" stroke="none"/>
              <circle cx="342" cy="183" r="1.2" fill="#fff" stroke="none"/>
            </g>
            <ellipse cx="321" cy="148" rx="25" ry="9" fill="#fff" opacity=".2" transform="rotate(-28 321 148)"/>
            <circle class="layla-sphere-ring" cx="340" cy="170" r="45" fill="none" stroke="rgba(234,248,255,.45)" stroke-width=".7" stroke-dasharray="2 6"/>
          </g>
          <circle cx="326" cy="151" r="7" fill="#fff" opacity=".34"/>
        </g>

        <g class="layla-pend" data-pivot="285 205">
          <line x1="285" y1="205" x2="285" y2="235" stroke="url(#layla-gold)" stroke-width=".75" opacity=".85"/>
          <circle cx="285" cy="205" r="2.2" fill="#E5C585"/>
          <g transform="translate(285,242)" filter="url(#layla-glow)">
            <path d="M0 -15L3.2 -3.2L15 0L3.2 3.2L0 15L-3.2 3.2L-15 0L-3.2 -3.2Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.8)" stroke-width=".6"/>
            <circle r="1.8" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="401 205">
          <line x1="401" y1="205" x2="401" y2="235" stroke="url(#layla-gold)" stroke-width=".75" opacity=".8"/>
          <circle cx="401" cy="205" r="2.2" fill="#E5C585"/>
          <g transform="translate(401,242)" filter="url(#layla-glow)">
            <path d="M0 -12L2.6 -2.6L12 0L2.6 2.6L0 12L-2.6 2.6L-12 0L-2.6 -2.6Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.8)" stroke-width=".55"/>
            <circle r="1.5" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="315 220">
          <line x1="315" y1="220" x2="315" y2="250" stroke="url(#layla-gold)" stroke-width=".7" opacity=".75"/>
          <circle cx="315" cy="220" r="2" fill="#E5C585"/>
          <g transform="translate(315,257)" filter="url(#layla-glow)">
            <path d="M0 -10L2.2 -2.2L10 0L2.2 2.2L0 10L-2.2 2.2L-10 0L-2.2 -2.2Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.75)" stroke-width=".5"/>
            <circle r="1.3" fill="#fff" opacity=".8"/>
          </g>
        </g>
      </svg>`;
  }

  function buildTicks(){
    const host = scene && scene.querySelector('.layla-ticks');
    if(!host) return;
    for(let i=0;i<24;i++){
      const a = i * 15 * Math.PI / 180;
      const big = i % 6 === 0;
      const r1 = big ? 190 : 195;
      const r2 = big ? 205 : 200;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', (340 + Math.cos(a) * r1).toFixed(1));
      line.setAttribute('y1', (170 + Math.sin(a) * r1).toFixed(1));
      line.setAttribute('x2', (340 + Math.cos(a) * r2).toFixed(1));
      line.setAttribute('y2', (170 + Math.sin(a) * r2).toFixed(1));
      host.appendChild(line);
    }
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
      el, size: GEM_SIZES[i] || 8, x: 0, vx: 0, rot: i * 17, lift: 0
    }));
    const step = gemWidth / GEM_COUNT;
    gems.forEach((g, i) => {
      g.x = clamp(step * (i + 0.5) - g.size / 2, 0, Math.max(0, gemWidth - g.size));
      drawGem(g);
    });
  }

  function drawGem(g){
    g.el.style.transform = 'translate3d(' + g.x.toFixed(2) + 'px,' + (-g.lift).toFixed(2) + 'px,0) rotate(' + (g.rot % 360).toFixed(2) + 'deg)';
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

    if(sphereConst && motion) sphereConst.setAttribute('transform', 'rotate(' + ((elapsed * 5) % 360).toFixed(2) + ' 340 170)');
    if(sphereRing && motion) sphereRing.setAttribute('transform', 'rotate(' + ((-elapsed * 3) % 360).toFixed(2) + ' 340 170)');

    const w = gemWidth || (gemsBox ? gemsBox.clientWidth : 0);
    for(const g of gems){
      g.vx += tilt * 760 * dt * motion;
      g.vx = clamp(g.vx * Math.pow(0.18, dt), -950, 950);
      g.x += g.vx * dt;
      const max = Math.max(0, w - g.size);
      if(g.x < 0){ g.x = 0; g.vx = -g.vx * 0.42; g.lift = Math.min(7, Math.abs(g.vx) * 0.012); }
      else if(g.x > max){ g.x = max; g.vx = -g.vx * 0.42; g.lift = Math.min(7, Math.abs(g.vx) * 0.012); }
      g.lift *= Math.pow(0.05, dt);
      g.rot += g.vx * dt * 1.8;
      drawGem(g);
    }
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
    buildTicks();
    sphereConst = wrap.querySelector('.layla-constellation');
    sphereRing = wrap.querySelector('.layla-sphere-ring');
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
    hero = null; scene = null; gemsBox = null; sphereConst = null; sphereRing = null;
    pends = []; gems = [];
    tilt = 0; targetTilt = 0; elapsed = 0; gemWidth = 0;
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
