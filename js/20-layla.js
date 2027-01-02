'use strict';
/* ============ ЛУННАЯ КОЛЫБЕЛЬ: ЖИВАЯ HERO-СЦЕНА ============ */
(function(){
  const STAR_SIZES = [13,22,16,19,14,21,17,20,15,22,18,14,16];
  const STAR_COUNT = STAR_SIZES.length;
  const isLayla = () => document.documentElement.dataset.theme === 'layla';
  const clamp = (v,a,b) => v < a ? a : (v > b ? b : v);
  const M = window.Matter;
  const supportsMotion = typeof window.DeviceMotionEvent !== 'undefined';
  const needsMotionPermission = supportsMotion && typeof DeviceMotionEvent.requestPermission === 'function';
  const reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  let hero=null, scene=null, starsBox=null, sphereConst=null;
  let pends=[], stars=[], engine=null, runner=null, walls=[];
  let raf=0, running=false, lastTs=0, starW=0, starH=0, sphereAngle=0, settleClock=0;
  let tilt=0, targetTilt=0, motionSeen=false;
  let gravX=0, gravY=1, targetGravX=0, targetGravY=1;
  let pointerBound=false, askBound=false, motionBound=false;
  let motionPermissionAsked=false, motionGranted=false;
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
          <linearGradient id="layla-crescent" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F4FCFF" stop-opacity=".9"/>
            <stop offset="55%" stop-color="#BCE8FF" stop-opacity=".62"/>
            <stop offset="100%" stop-color="#8ED6FF" stop-opacity=".24"/>
          </linearGradient>
          <radialGradient id="layla-fog" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#EAF9FF" stop-opacity=".22"/>
            <stop offset="55%" stop-color="#BCE8FF" stop-opacity=".12"/>
            <stop offset="100%" stop-color="#BCE8FF" stop-opacity="0"/>
          </radialGradient>
          <filter id="layla-glow" x="-90%" y="-90%" width="280%" height="280%">
            <feGaussianBlur stdDeviation="3.2" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <filter id="layla-softglow" x="-120%" y="-120%" width="340%" height="340%">
            <feGaussianBlur stdDeviation="9"/>
          </filter>
          <clipPath id="layla-sphere-clip"><circle cx="340" cy="140" r="52"/></clipPath>
          <mask id="layla-crescent-cut">
            <rect width="560" height="420" fill="#fff"/>
            <circle cx="348" cy="137" r="15" fill="#000"/>
          </mask>
        </defs>

        <g class="layla-hoop" fill="none">
          <ellipse cx="340" cy="60" rx="132" ry="31" stroke="url(#layla-gold)" stroke-width="2" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".95"/>
          <ellipse cx="340" cy="57" rx="124" ry="26" stroke="url(#layla-silver)" stroke-width=".9" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".68"/>
          <path d="M208 60Q340 98 472 60" stroke="url(#layla-gold)" stroke-width=".8" opacity=".4"/>
          <path d="M208 60Q340 22 472 60" stroke="url(#layla-gold)" stroke-width="1" opacity=".46"/>
          <path d="M212 55Q340 85 468 55" stroke="url(#layla-silver)" stroke-width=".6" opacity=".3"/>
          <g fill="#E5C585">
            <circle cx="208" cy="60" r="2.3"/>
            <circle cx="472" cy="60" r="2.3"/>
            <circle cx="340" cy="29" r="1.8"/>
            <circle cx="340" cy="91" r="1.5" opacity=".6"/>
          </g>
        </g>

        <g class="layla-spindle" filter="url(#layla-glow)" transform="translate(0 2)">
          <line x1="340" y1="52" x2="340" y2="94" stroke="url(#layla-gold)" stroke-width=".7" opacity=".7"/>
          <polygon points="340,18 354,50 340,90 326,50" fill="url(#layla-ice)" stroke="rgba(229,197,133,.9)" stroke-width=".8"/>
          <path d="M340 18L340 90M326 50L340 54L354 50" stroke="rgba(229,197,133,.58)" stroke-width=".55" fill="none"/>
          <polygon points="340,18 326,50 340,54" fill="#fff" opacity=".3"/>
          <circle cx="340" cy="18" r="1.6" fill="#EAF9FF"/>
        </g>

        <line class="layla-thread" x1="340" y1="60" x2="340" y2="88" stroke="url(#layla-ice)" stroke-width=".7" opacity=".72"/>

        <g class="layla-pend" data-pivot="250 60">
          <line x1="250" y1="60" x2="250" y2="103" stroke="url(#layla-ice)" stroke-width=".65" opacity=".8"/>
          <circle cx="250" cy="60" r="2.1" fill="#E5C585"/>
          <g transform="translate(250,110)" filter="url(#layla-glow)">
            <path d="M0 -15L3.2 -3.2L15 0L3.2 3.2L0 15L-3.2 3.2L-15 0L-3.2 -3.2Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.85)" stroke-width=".65"/>
            <circle r="1.7" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="430 60">
          <line x1="430" y1="60" x2="430" y2="143" stroke="url(#layla-ice)" stroke-width=".65" opacity=".72"/>
          <circle cx="430" cy="60" r="2.1" fill="#E5C585"/>
          <g transform="translate(430,150)" filter="url(#layla-glow)">
            <path d="M0 -12L2.6 -2.6L12 0L2.6 2.6L0 12L-2.6 2.6L-12 0L-2.6 -2.6Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.8)" stroke-width=".6"/>
            <circle r="1.4" fill="#fff" opacity=".8"/>
          </g>
        </g>

        <circle cx="340" cy="140" r="60" fill="rgba(142,214,255,.16)" filter="url(#layla-softglow)"/>
        <g class="layla-sphere">
          <circle cx="340" cy="140" r="52" fill="url(#layla-sphere)" stroke="rgba(214,230,240,.62)" stroke-width="1"/>
          <g clip-path="url(#layla-sphere-clip)">
            <ellipse cx="328" cy="126" rx="45" ry="34" fill="url(#layla-fog)"/>
            <ellipse cx="356" cy="156" rx="38" ry="24" fill="url(#layla-fog)" opacity=".8"/>
            <g class="layla-constellation">
              <circle cx="334" cy="137" r="18" fill="#EAF9FF" mask="url(#layla-crescent-cut)" opacity=".16" filter="url(#layla-softglow)"/>
              <circle cx="334" cy="137" r="18" fill="url(#layla-crescent)" mask="url(#layla-crescent-cut)" opacity=".72"/>
              <path d="M331 135q3 2.5 6 0" stroke="#355C86" stroke-width=".8" fill="none" stroke-linecap="round" opacity=".55"/>
              <text x="348" y="125" fill="#EAF9FF" font-size="7" font-family="ui-rounded,system-ui,sans-serif" opacity=".45">z</text>
              <text x="355" y="119" fill="#EAF9FF" font-size="5.5" font-family="ui-rounded,system-ui,sans-serif" opacity=".38">z</text>
              <path d="M362 116l1.4 4.6 4.6 1.4-4.6 1.4-1.4 4.6-1.4-4.6-4.6-1.4 4.6-1.4z" fill="#EAF9FF" opacity=".7"/>
              <path d="M369 153l1.1 3.6 3.6 1.1-3.6 1.1-1.1 3.6-1.1-3.6-3.6-1.1 3.6-1.1z" fill="#EAF9FF" opacity=".72"/>
              <path d="M316 161l1 3.2 3.2 1-3.2 1-1 3.2-1-3.2-3.2-1 3.2-1z" fill="#EAF9FF" opacity=".62"/>
              <path d="M318 113l.9 2.8 2.8.9-2.8.9-.9 2.8-.9-2.8-2.8-.9 2.8-.9z" fill="#EAF9FF" opacity=".58"/>
              <circle cx="354" cy="165" r="1" fill="#EAF9FF" opacity=".6"/>
              <circle cx="362" cy="131" r=".8" fill="#EAF9FF" opacity=".55"/>
            </g>
            <ellipse cx="320" cy="116" rx="25" ry="9" fill="#fff" opacity=".13" transform="rotate(-28 320 116)"/>
          </g>
          <circle cx="326" cy="116" r="6" fill="#fff" opacity=".18"/>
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
    if(motionGranted){
      attachMotion();
    } else if(supportsMotion){
      if(needsMotionPermission){
        if(!motionPermissionAsked && !askBound){
          document.addEventListener('pointerdown', onAsk, {passive:true});
          askBound = true;
        }
      } else {
        attachMotion();
      }
    }
  }

  function unbindInput(){
    if(pointerBound){
      hero.removeEventListener('pointermove', onPointerMove);
      hero.removeEventListener('pointerleave', onPointerLeave);
      pointerBound = false;
    }
    if(askBound){
      document.removeEventListener('pointerdown', onAsk);
      askBound = false;
    }
    if(motionBound){
      window.removeEventListener('devicemotion', onMotion);
      motionBound = false;
    }
    motionSeen = false;
  }

  function attachMotion(){
    if(motionBound || !supportsMotion) return;
    window.addEventListener('devicemotion', onMotion, {passive:true});
    motionBound = true;
  }

  function setGravityTarget(x, y){
    const nx = clamp(Number(x) || 0, -1.0, 1.0);
    const ny = Math.max(0.7, Math.abs(Number(y)) || 0);
    if(Math.abs(nx - targetGravX) > 0.02 || Math.abs(ny - targetGravY) > 0.02){
      settleClock = 0;
      wakeStars();
    }
    targetGravX = nx;
    targetGravY = ny;
  }

  function onAsk(){
    if(motionPermissionAsked) return;
    motionPermissionAsked = true;
    try{
      DeviceMotionEvent.requestPermission().then(r=>{
        if(r === 'granted'){
          motionGranted = true;
          attachMotion();
        }
      }).catch(()=>{});
    }catch(e){}
    if(askBound){
      document.removeEventListener('pointerdown', onAsk);
      askBound = false;
    }
  }

  function onMotion(e){
    const a = e.accelerationIncludingGravity;
    if(!a || !isFinite(a.x) || !isFinite(a.y)) return;
    motionSeen = true;
    const ax = Number(a.x) || 0;
    const ay = Number(a.y) || 0;
    const gx = Math.abs(ax) < 0.35 ? 0 : clamp(-ax * 0.20, -1.0, 1.0);
    const gy = Math.max(0.7, -ay * 0.15);
    setGravityTarget(gx, gy);
    targetTilt = clamp(gx * 2.4, -1, 1);
  }

  function onPointerMove(e){
    if(motionSeen || !hero) return;
    const r = hero.getBoundingClientRect();
    if(!r.width) return;
    const side = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1);
    targetTilt = side;
    setGravityTarget(side * 0.9, 1);
  }

  function onPointerLeave(){
    if(!motionSeen){ targetTilt = 0; setGravityTarget(0, 1); }
  }

  function resizeScene(){
    if(!starsBox) return;
    const nw = starsBox.clientWidth || 0;
    const nh = starsBox.clientHeight || 0;
    if(!nw || !nh) return;
    if(nw === starW && nh === starH) return;
    starW = nw;
    starH = nh;
    if(!engine) return;
    buildWalls();
    for(const s of stars){
      const b = s.body;
      M.Body.setPosition(b, {
        x: clamp(b.position.x, s.half, Math.max(s.half, starW - s.half)),
        y: clamp(b.position.y, s.half, Math.max(s.half, starH - s.half))
      });
      M.Sleeping.set(b, false);
    }
  }

  function starSVG(i){
    const five = i % 2 === 0;
    const gold = i % 5 === 0;
    const d5 = 'M12 1.3 14.9 8.5 22.6 9.2 16.7 14.1 18.5 21.6 12 17.4 5.5 21.6 7.3 14.1 1.4 9.2 9.1 8.5Z';
    const d4 = 'M12 1.2 14.6 9.4 22.8 12 14.6 14.6 12 22.8 9.4 14.6 1.2 12 9.4 9.4Z';
    const d = five ? d5 : d4;
    const fill = gold ? 'rgba(229,197,133,.92)' : 'rgba(188,232,255,.94)';
    const inner = gold ? 'rgba(255,248,228,.42)' : 'rgba(244,252,255,.42)';
    const stroke = gold ? 'rgba(188,232,255,.7)' : 'rgba(229,197,133,.85)';
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width=".65"/><path d="${d}" fill="${inner}" transform="translate(12 12) scale(.58) translate(-12 -12)"/><path d="M12 2.4L12 12L21.6 12M12 21.6L12 12L2.4 12" stroke="rgba(255,255,255,.32)" stroke-width=".45" fill="none"/><circle cx="12" cy="12" r="1.45" fill="#fff" opacity=".78"/></svg>`;
  }

  function wakeStars(){
    if(!M) return;
    for(const s of stars) M.Sleeping.set(s.body, false);
  }

  function buildWalls(){
    if(!engine || !starW || !starH) return;
    if(walls.length){ M.Composite.remove(engine.world, walls); walls = []; }
    const t = 48;
    const opts = { isStatic:true, friction:0.12, frictionStatic:0.14, restitution:0.16, label:'layla-wall' };
    walls = [
      M.Bodies.rectangle(starW / 2, starH + t / 2, starW + t * 2, t, opts),
      M.Bodies.rectangle(-t / 2, starH / 2, t, starH * 2, opts),
      M.Bodies.rectangle(starW + t / 2, starH / 2, t, starH * 2, opts),
      M.Bodies.rectangle(starW / 2, -t / 2, starW + t * 2, t, opts)
    ];
    M.Composite.add(engine.world, walls);
  }

  function destroyPhysics(){
    if(runner && M) M.Runner.stop(runner);
    runner = null;
    if(engine && M){
      M.Composite.clear(engine.world, false);
      M.Engine.clear(engine);
    }
    engine = null;
    walls = [];
    for(const s of stars){ if(s.el && s.el.parentNode) s.el.parentNode.removeChild(s.el); }
    stars = [];
  }

  function buildPhysics(){
    if(!M || !starsBox) return;
    destroyPhysics();
    starW = starsBox.clientWidth || 0;
    starH = starsBox.clientHeight || 0;
    if(!starW || !starH) return;
    engine = M.Engine.create({ enableSleeping:true });
    engine.gravity.x = gravX;
    engine.gravity.y = gravY;
    engine.positionIterations = 8;
    engine.velocityIterations = 6;
    engine.timing.timeScale = 0.78;
    runner = M.Runner.create();
    buildWalls();
    stars = STAR_SIZES.map((size, i) => {
      const el = document.createElement('div');
      el.className = 'layla-star';
      el.style.width = size + 'px';
      el.style.height = size + 'px';
      el.innerHTML = starSVG(i);
      starsBox.appendChild(el);
      const half = size / 2;
      const r = size * 0.48;
      const x = clamp(starW / 2 + (Math.random() - 0.5) * starW * 0.3, r, Math.max(r, starW - r));
      const y = starH - r - Math.random() * Math.min(starH * 0.22, 16);
      const large = size >= 20;
      const body = M.Bodies.circle(x, y, r, {
        label:'layla-star',
        friction:0.12,
        frictionStatic:0.14,
        restitution:0.16,
        frictionAir:large ? 0.028 : (size >= 17 ? 0.05 : 0.07),
        density:large ? 0.004 : (size >= 17 ? 0.0018 : 0.001),
        sleepThreshold:45,
        slop:0.02
      });
      M.Body.setAngle(body, Math.random() * Math.PI * 2);
      body.angularVelocity = 0;
      return { el, body, size, half };
    });
    M.Composite.add(engine.world, stars.map(s => s.body));
    syncStars();
  }

  function syncStars(){
    for(const s of stars){
      const p = s.body.position;
      s.el.style.transform = 'translate3d(' + (p.x - s.half).toFixed(2) + 'px,' + (p.y - s.half).toFixed(2) + 'px,0) rotate(' + (s.body.angle * 180 / Math.PI).toFixed(2) + 'deg)';
    }
  }

  function tick(ts){
    if(!running) return;
    if(!isLayla() || !scene || !scene.isConnected || !hero || !hero.isConnected){ stop(); return; }
    if(!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    gravX += (targetGravX - gravX) * Math.min(1, dt * 5);
    gravY += (targetGravY - gravY) * Math.min(1, dt * 5);
    if(engine){ engine.gravity.x = gravX; engine.gravity.y = gravY; }
    tilt += (targetTilt - tilt) * Math.min(1, dt * 6.5);
    if(Math.abs(tilt) < 0.0015 && Math.abs(targetTilt) < 0.0015) tilt = 0;
    settleClock += dt;
    const motion = reduceMotion ? 0 : 1;
    const freeze = settleClock > 2.2 && Math.abs(tilt) < 0.0015;

    for(const p of pends){
      if(freeze || (Math.abs(p.angle) < 0.0015 && Math.abs(p.vel) < 0.002 && Math.abs(tilt) < 0.0015)){
        p.angle = 0; p.vel = 0;
      } else {
        const acc = -p.k * Math.sin(p.angle) - p.d * p.vel + tilt * 1.05 * motion;
        p.vel += acc * dt;
        p.angle = clamp(p.angle + p.vel * dt, -0.62, 0.62);
      }
      p.el.setAttribute('transform', 'rotate(' + (p.angle * 180 / Math.PI).toFixed(2) + ' ' + p.px + ' ' + p.py + ')');
    }

    if(sphereConst){
      if(Math.abs(tilt) > 0.0002) sphereAngle += tilt * dt * 18;
      sphereConst.setAttribute('transform', 'rotate(' + sphereAngle.toFixed(2) + ' 340 140)');
    }

    syncStars();
    raf = requestAnimationFrame(tick);
  }

  function start(){
    if(running || !scene || !engine) return;
    running = true;
    lastTs = 0;
    if(runner) M.Runner.run(runner, engine);
    raf = requestAnimationFrame(tick);
  }

  function stop(){
    running = false;
    if(raf) cancelAnimationFrame(raf);
    raf = 0;
    lastTs = 0;
    if(runner && M) M.Runner.stop(runner);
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
      return { el, px: pt[0], py: pt[1], angle: 0, vel: 0, k: 2.35 + i * 0.18, d: 3.2 + i * 0.12 };
    });

    starsBox = document.createElement('div');
    starsBox.className = 'layla-stars';
    starsBox.setAttribute('aria-hidden', 'true');
    hero.appendChild(starsBox);
    setGravityTarget(0, 1);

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
    buildPhysics();
    resizeScene();
    requestAnimationFrame(() => { if(scene){ resizeScene(); start(); } });
  }

  function unmount(){
    stop();
    if(mainObs){ mainObs.disconnect(); mainObs = null; }
    if(resizeObs){ resizeObs.disconnect(); resizeObs = null; }
    unbindInput();
    destroyPhysics();
    if(starsBox && starsBox.parentNode) starsBox.parentNode.removeChild(starsBox);
    if(scene && scene.parentNode) scene.parentNode.removeChild(scene);
    hero = null; scene = null; starsBox = null; sphereConst = null;
    pends = []; stars = [];
    tilt = 0; targetTilt = 0; starW = 0; starH = 0; sphereAngle = 0; settleClock = 0;
    targetGravX = 0; targetGravY = 1; gravX = 0; gravY = 1;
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
