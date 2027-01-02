'use strict';
/* ============ ЛУННАЯ КОЛЫБЕЛЬ: ЖИВАЯ HERO-СЦЕНА ============ */
(function(){
  const STAR_SIZES = [13,22,16,19,14,21,17,20,15,22,18,14,16];
  const STAR_SPRITE_SIZE = 96;
  const STAR_SPRITE_PENDING = {};
  const starSprites = {};
  const PEND_GRAVITY_SCALE = 0.36;
  const PEND_TILT_SCALE = 0.4;
  const SPIN_ACCEL = 0.16;
  const SPIN_MAX = 0.24;
  const SPIN_MIN = 0.045;
  const SPIN_DECAY = 0.985;
  const SPIN_FORCE = 0.000006;
  const isLayla = () => document.documentElement.dataset.theme === 'layla';
  const prefersStill = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp = (v,a,b) => v < a ? a : (v > b ? b : v);
  const M = window.Matter;
  const supportsMotion = typeof window.DeviceMotionEvent !== 'undefined';
  const needsMotionPermission = supportsMotion && typeof DeviceMotionEvent.requestPermission === 'function';

  let hero=null, scene=null, starsBox=null, sphereConst=null;
  let pends=[], stars=[], engine=null, runner=null, walls=[], obstacles=[];
  let threadCanvas=null, threadCtx=null, threadCanvasBack=null, threadCtxBack=null;
  let starCanvas=null, starCtx=null;
  let raf=0, running=false, lastTs=0, starW=0, starH=0, sphereAngle=0, pendDeg=0;
  let spinVelocity=0, spinAngle=0, spinAxisX=0, spinStarted=false, pendRestTimer=0, pendFrozen=false;
  let tilt=0, targetTilt=0, motionSeen=false;
  let gravX=0, gravY=1, targetGravX=0, targetGravY=1;
  let pointerBound=false, askBound=false, motionBound=false;
  let motionPermissionAsked=false, motionGranted=false;
  let resizeObs=null, mainObs=null, visObs=null, motionMq=null, astrolabeEl=null;
  let heroVisible=true;

  const STAR_PALETTES = {
    gold: {
      base:['#f7dc88','#c9933b','#7c5116','#4e3008'],
      highlight:['#fffbe6','#ffe082','#b87d28'],
      shadow:['#3a2104','#2b1702'],
      facetLight:['#fff8d6','#d49b3b'],
      facetDark:['#8c5814','#361e03'],
      rib:'#fff5cc', edge1:'#e6b450', edge2:'#b57b24', edge3:'#c98e32',
      bulb:['#ffffff','#ffe28a','#a86e1d']
    },
    ice: {
      base:['#f4fdff','#bce8ff','#5aa9e6','#1e4d7b'],
      highlight:['#ffffff','#d6f3ff','#5aa9e6'],
      shadow:['#2c5e86','#12324d'],
      facetLight:['#f4fdff','#7cc4fa'],
      facetDark:['#3f7fae','#12324d'],
      rib:'#eaf9ff', edge1:'#7cc4fa', edge2:'#3f7fae', edge3:'#6aaed6',
      bulb:['#ffffff','#d6f3ff','#5aa9e6']
    }
  };

  function starSpriteSVG(kind, tint){
    const p = STAR_PALETTES[tint] || STAR_PALETTES.gold;
    const defs = `<defs>
      <radialGradient id="base" cx="40%" cy="35%" r="65%">
        <stop offset="0%" stop-color="${p.base[0]}"/>
        <stop offset="45%" stop-color="${p.base[1]}"/>
        <stop offset="85%" stop-color="${p.base[2]}"/>
        <stop offset="100%" stop-color="${p.base[3]}"/>
      </radialGradient>
      <linearGradient id="highlight" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${p.highlight[0]}" stop-opacity=".95"/>
        <stop offset="35%" stop-color="${p.highlight[1]}" stop-opacity=".5"/>
        <stop offset="70%" stop-color="${p.highlight[2]}" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="shadow" x1="20%" y1="20%" x2="90%" y2="90%">
        <stop offset="40%" stop-color="${p.shadow[0]}" stop-opacity="0"/>
        <stop offset="100%" stop-color="${p.shadow[1]}" stop-opacity=".85"/>
      </linearGradient>
      <linearGradient id="facet-light" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${p.facetLight[0]}" stop-opacity=".9"/>
        <stop offset="100%" stop-color="${p.facetLight[1]}" stop-opacity=".1"/>
      </linearGradient>
      <linearGradient id="facet-dark" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${p.facetDark[0]}" stop-opacity=".4"/>
        <stop offset="100%" stop-color="${p.facetDark[1]}" stop-opacity=".9"/>
      </linearGradient>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5"/></filter>
      <filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#050814" flood-opacity=".6"/></filter>
    </defs>`;
    if(kind === 'bulb'){
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="96" height="96">
        ${defs}
        <defs>
          <clipPath id="clip"><path d="M50 2 C54 36,64 46,98 50 C64 54,54 64,50 98 C46 64,36 54,2 50 C36 46,46 36,50 2 Z"/></clipPath>
          <radialGradient id="bulb" cx="42%" cy="42%" r="32%">
            <stop offset="0%" stop-color="${p.bulb[0]}" stop-opacity=".95"/>
            <stop offset="40%" stop-color="${p.bulb[1]}" stop-opacity=".65"/>
            <stop offset="100%" stop-color="${p.bulb[2]}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <g clip-path="url(#clip)" filter="url(#drop)">
          <rect width="100" height="100" fill="url(#base)"/>
          <circle cx="48" cy="48" r="24" fill="url(#bulb)" filter="url(#glow)"/>
          <path d="M50 5 L50 95 M5 50 L95 50" stroke="${p.rib}" stroke-width="2" stroke-opacity=".5" filter="url(#glow)"/>
          <rect width="100" height="100" fill="url(#shadow)"/>
        </g>
      </svg>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="96" height="96">
      ${defs}
      <g filter="url(#drop)">
        <polygon points="50,3 50,50 40,40" fill="url(#facet-light)"/>
        <polygon points="50,3 60,40 50,50" fill="url(#base)"/>
        <polygon points="97,50 50,50 60,40" fill="${p.edge1}"/>
        <polygon points="97,50 60,60 50,50" fill="url(#facet-dark)"/>
        <polygon points="50,97 50,50 60,60" fill="url(#facet-dark)"/>
        <polygon points="50,97 40,60 50,50" fill="${p.edge2}"/>
        <polygon points="3,50 50,50 40,60" fill="${p.edge3}"/>
        <polygon points="3,50 40,40 50,50" fill="url(#facet-light)"/>
        <path d="M50 8 L50 92 M8 50 L92 50" stroke="${p.rib}" stroke-width="1.5" stroke-opacity=".75" filter="url(#glow)"/>
      </g>
    </svg>`;
  }

  function initStarSprites(){
    for(const kind of ['bulb','facet']){
      for(const tint of ['gold','ice']){
        const key = kind + '-' + tint;
        if(starSprites[key] || STAR_SPRITE_PENDING[key]) continue;
        STAR_SPRITE_PENDING[key] = true;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = STAR_SPRITE_SIZE;
          c.height = STAR_SPRITE_SIZE;
          const g = c.getContext('2d');
          if(g){
            g.clearRect(0, 0, STAR_SPRITE_SIZE, STAR_SPRITE_SIZE);
            g.drawImage(img, 0, 0, STAR_SPRITE_SIZE, STAR_SPRITE_SIZE);
            starSprites[key] = c;
          }
          delete STAR_SPRITE_PENDING[key];
          if(scene) drawStars();
        };
        img.onerror = () => { delete STAR_SPRITE_PENDING[key]; };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(starSpriteSVG(kind, tint));
      }
    }
  }

  function svgMarkup(){
    return `
      <div class="layla-sky"></div>
      <div class="layla-mist" aria-hidden="true"><i></i><i></i><i></i></div>
      <svg class="layla-astrolabe" viewBox="0 0 560 420" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <radialGradient id="layla-sphere" cx="36%" cy="27%" r="74%">
            <stop offset="0%" stop-color="#F4FCFF"/>
            <stop offset="29%" stop-color="#BCE8FF"/>
            <stop offset="72%" stop-color="#7CC4FA"/>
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
          <ellipse cx="340" cy="60" rx="100" ry="24" stroke="url(#layla-gold)" stroke-width="2" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".95"/>
          <ellipse cx="340" cy="57" rx="92" ry="20" stroke="url(#layla-silver)" stroke-width=".9" pathLength="100" stroke-dasharray="21.5 3.5" opacity=".72"/>
          <path d="M240 60Q340 91 440 60" stroke="url(#layla-gold)" stroke-width=".8" opacity=".44"/>
          <path d="M240 60Q340 29 440 60" stroke="url(#layla-gold)" stroke-width="1" opacity=".5"/>
          <path d="M244 55Q340 78 436 55" stroke="url(#layla-silver)" stroke-width=".6" opacity=".32"/>
          <g fill="#E5C585">
            <circle cx="240" cy="60" r="2.3"/>
            <circle cx="440" cy="60" r="2.3"/>
            <circle cx="340" cy="36" r="1.8"/>
            <circle cx="340" cy="84" r="1.5" opacity=".6"/>
          </g>
        </g>

        <g class="layla-spindle" filter="url(#layla-glow)" transform="translate(0 2)">
          <line x1="340" y1="49" x2="340" y2="58" stroke="url(#layla-gold)" stroke-width=".5" opacity=".5"/>
          <polygon points="340,31 343.5,40 340,49 336.5,40" fill="url(#layla-ice)" stroke="rgba(229,197,133,.9)" stroke-width=".5"/>
          <path d="M340 31L340 49M336.5 40L340 42L343.5 40" stroke="rgba(229,197,133,.58)" stroke-width=".4" fill="none"/>
          <polygon points="340,31 336.5,40 340,42" fill="#fff" opacity=".3"/>
          <circle cx="340" cy="31" r=".9" fill="#EAF9FF"/>
        </g>

        <line class="layla-thread" x1="340" y1="60" x2="340" y2="88" stroke="url(#layla-ice)" stroke-width=".7" opacity=".72"/>

        <g class="layla-pend" data-pivot="252 72" data-star="252 156" data-depth="back" opacity=".76">
          <g transform="translate(252 156)" filter="url(#layla-glow)">
            <path d="M0 -12L2.8 -2.8L12 0L2.8 2.8L0 12L-2.8 2.8L-12 0L-2.8 -2.8Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.82)" stroke-width=".65"/>
            <path d="M0 -6L1.4 -1.4L6 0L1.4 1.4L0 6L-1.4 1.4L-6 0L-1.4 -1.4Z" fill="rgba(244,252,255,.42)"/>
            <circle r="1.3" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="334 84" data-star="334 188" data-depth="back" opacity=".7">
          <g transform="translate(334 188)" filter="url(#layla-glow)">
            <path d="M0 -14L3.1 -3.1L14 0L3.1 3.1L0 14L-3.1 3.1L-14 0L-3.1 -3.1Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.82)" stroke-width=".65"/>
            <path d="M0 -7L1.6 -1.6L7 0L1.6 1.6L0 7L-1.6 1.6L-7 0L-1.6 -1.6Z" fill="rgba(244,252,255,.4)"/>
            <circle r="1.5" fill="#fff" opacity=".8"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="426 72" data-star="426 154" data-depth="back" opacity=".74">
          <g transform="translate(426 154)" filter="url(#layla-glow)">
            <path d="M0 -11L2.6 -2.6L11 0L2.6 2.6L0 11L-2.6 2.6L-11 0L-2.6 -2.6Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.8)" stroke-width=".6"/>
            <path d="M0 -5.5L1.3 -1.3L5.5 0L1.3 1.3L0 5.5L-1.3 1.3L-5.5 0L-1.3 -1.3Z" fill="rgba(244,252,255,.4)"/>
            <circle r="1.2" fill="#fff" opacity=".8"/>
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

        <g class="layla-pend" data-pivot="270 43" data-star="270 118" data-depth="front">
          <g transform="translate(270 118)" filter="url(#layla-glow)">
            <path d="M0 -12L2.8 -2.8L12 0L2.8 2.8L0 12L-2.8 2.8L-12 0L-2.8 -2.8Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.88)" stroke-width=".65"/>
            <path d="M0 -6L1.4 -1.4L6 0L1.4 1.4L0 6L-1.4 1.4L-6 0L-1.4 -1.4Z" fill="rgba(244,252,255,.46)"/>
            <circle r="1.3" fill="#fff" opacity=".84"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="350 36" data-star="350 96" data-depth="front">
          <g transform="translate(350 96)" filter="url(#layla-glow)">
            <path d="M0 -10L2.4 -2.4L10 0L2.4 2.4L0 10L-2.4 2.4L-10 0L-2.4 -2.4Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.86)" stroke-width=".6"/>
            <path d="M0 -5L1.2 -1.2L5 0L1.2 1.2L0 5L-1.2 1.2L-5 0L-1.2 -1.2Z" fill="rgba(244,252,255,.46)"/>
            <circle r="1.1" fill="#fff" opacity=".84"/>
          </g>
        </g>
        <g class="layla-pend" data-pivot="414 43" data-star="414 126" data-depth="front">
          <g transform="translate(414 126)" filter="url(#layla-glow)">
            <path d="M0 -11L2.6 -2.6L11 0L2.6 2.6L0 11L-2.6 2.6L-11 0L-2.6 -2.6Z" fill="url(#layla-ice)" stroke="rgba(229,197,133,.86)" stroke-width=".6"/>
            <path d="M0 -5.5L1.3 -1.3L5.5 0L1.3 1.3L0 5.5L-1.3 1.3L-5.5 0L-1.3 -1.3Z" fill="rgba(244,252,255,.44)"/>
            <circle r="1.2" fill="#fff" opacity=".84"/>
          </g>
        </g>
        <ellipse class="layla-spin-hit" cx="340" cy="114" rx="104" ry="80" fill="transparent" pointer-events="all"/>
      </svg>`;
  }

  function bindInput(){
    if(!hero) return;
    if(!pointerBound){
      hero.addEventListener('pointermove', onPointerMove, {passive:true});
      hero.addEventListener('pointerleave', onPointerLeave, {passive:true});
      pointerBound = true;
    }
    if(!supportsMotion) return;
    attachMotion();
    if(needsMotionPermission && !motionGranted && !motionPermissionAsked && !askBound){
      document.addEventListener('pointerdown', onAsk, {passive:true});
      askBound = true;
    }
  }

  function onCarouselTap(e){
    if(e && e.button) return;
    if(e) e.preventDefault();
    spinStarted = true;
    spinVelocity = Math.min(SPIN_MAX, spinVelocity + SPIN_ACCEL);
    wakeStars();
  }

  function bindSpin(){
    const el = scene && scene.querySelector('.layla-astrolabe');
    if(!el || astrolabeEl === el) return;
    unbindSpin();
    astrolabeEl = el;
    el.addEventListener('pointerup', onCarouselTap, {passive:false});
  }

  function unbindSpin(){
    if(astrolabeEl){
      astrolabeEl.removeEventListener('pointerup', onCarouselTap);
      astrolabeEl = null;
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
    const nx = clamp(Number(x) || 0, -1.4, 1.4);
    const ny = clamp(Number(y) || 0, -1.4, 1.4);
    if(Math.abs(nx - targetGravX) > 0.02 || Math.abs(ny - targetGravY) > 0.02){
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
    const gx = Math.abs(ax) < 0.3 ? 0 : clamp(-ax * 0.28, -1.4, 1.4);
    /* ay на телефоне в обычном положении положительный: не инвертировать. */
    const gy = Math.abs(ay) < 0.3 ? 0 : clamp(ay * 0.28, -1.4, 1.4);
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
    buildObstacles();
    buildPendulums();
    resizeThreads();
    for(const s of stars){
      const b = s.body;
      M.Body.setPosition(b, {
        x: clamp(b.position.x, s.half, Math.max(s.half, starW - s.half)),
        y: clamp(b.position.y, s.half, Math.max(s.half, starH - s.half))
      });
      M.Sleeping.set(b, false);
    }
  }

  function wakeStars(){
    if(!M) return;
    pendRestTimer = 0;
    pendFrozen = false;
    for(const s of stars) M.Sleeping.set(s.body, false);
    for(const p of pends){ for(const b of p.links) M.Sleeping.set(b, false); }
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

  function buildObstacles(){
    if(!M || !engine || !hero || !starsBox) return;
    if(obstacles.length){ M.Composite.remove(engine.world, obstacles); obstacles = []; }
    const base = starsBox.getBoundingClientRect();
    const opts = { isStatic:true, friction:0.12, frictionStatic:0.14, restitution:0.16, label:'layla-obstacle' };
    for(const chip of hero.querySelectorAll('.stat-chip')){
      const r = chip.getBoundingClientRect();
      if(r.width < 2 || r.height < 2) continue;
      obstacles.push(M.Bodies.rectangle(
        r.left - base.left + r.width / 2,
        r.top - base.top + r.height / 2,
        r.width, r.height,
        Object.assign({}, opts, { chamfer:{ radius:12 } })
      ));
    }
    if(scene){
      const sphere = scene.querySelector('.layla-sphere');
      if(sphere){
        const r = sphere.getBoundingClientRect();
        if(r.width > 2 && r.height > 2){
          obstacles.push(M.Bodies.circle(
            r.left - base.left + r.width / 2,
            r.top - base.top + r.height / 2,
            Math.min(r.width, r.height) / 2,
            opts
          ));
        }
      }
    }
    if(obstacles.length) M.Composite.add(engine.world, obstacles);
  }

  function counterPendulumGravity(){
    if(!engine || !pends.length) return;
    const kx = 1 - PEND_GRAVITY_SCALE * PEND_TILT_SCALE;
    const ky = 1 - PEND_GRAVITY_SCALE;
    const gx = engine.gravity.x * engine.gravity.scale * kx;
    const gy = engine.gravity.y * engine.gravity.scale * ky;
    for(const p of pends){
      for(const b of p.links){
        b.force.x -= b.mass * gx;
        b.force.y -= b.mass * gy;
      }
    }
  }

  function updateSpinAnchors(){
    for(const p of pends){
      const theta = p.theta0 + spinAngle;
      const a = p.toStage(340 + 100 * Math.cos(theta), 60 + 24 * Math.sin(theta));
      p.anchor.x = a.x;
      p.anchor.y = a.y;
      const top = p.constraints[0];
      if(top && top.pointA){
        top.pointA.x = a.x;
        top.pointA.y = a.y;
      }
    }
  }

  function applyPendulumForces(){
    updateSpinAnchors();
    counterPendulumGravity();
    if(spinVelocity > 0.0001){
      for(const p of pends){
        p.body.force.x += (p.body.position.x - spinAxisX) * spinVelocity * SPIN_FORCE;
      }
    }
  }

  function buildPendulums(){
    if(!M || !engine || !scene || !starsBox) return;
    if(pends.length){
      for(const p of pends) M.Composite.remove(engine.world, p.links.concat(p.constraints));
      pends = [];
    }
    pendFrozen = false;
    pendRestTimer = 0;
    const svg = scene.querySelector('.layla-astrolabe');
    if(!svg) return;
    const ctm = svg.getScreenCTM();
    if(!ctm) return;
    const inv = ctm.inverse();
    const base = starsBox.getBoundingClientRect();
    const sphereEl = scene.querySelector('.layla-sphere');
    if(sphereEl){
      const sr = sphereEl.getBoundingClientRect();
      spinAxisX = sr.left - base.left + sr.width / 2;
    }
    const toStage = (x, y) => {
      const pt = svg.createSVGPoint();
      pt.x = x; pt.y = y;
      const q = pt.matrixTransform(ctm);
      return { x:q.x - base.left, y:q.y - base.top };
    };
    for(const el of scene.querySelectorAll('.layla-pend')){
      const pv = (el.dataset.pivot || '0 0').split(/\s+/).map(Number);
      const sv = (el.dataset.star || '0 0').split(/\s+/).map(Number);
      const theta0 = Math.atan2((pv[1] - 60) / 24, (pv[0] - 340) / 100);
      const anchor = toStage(pv[0], pv[1]);
      const star = toStage(sv[0], sv[1]);
      const total = Math.max(12, Math.hypot(star.x - anchor.x, star.y - anchor.y));
      const segments = 3;
      const step = total / segments;
      const links = [];
      const constraints = [];
      let prev = null;
      for(let i = 0; i < segments; i++){
        const t = (i + 1) / segments;
        const x = anchor.x + (star.x - anchor.x) * t;
        const y = anchor.y + (star.y - anchor.y) * t;
        const body = M.Bodies.circle(x, y, i === segments - 1 ? 5 : 2.2, {
          label:'layla-pend-link',
          frictionAir:0.25,
          density:0.0005,
          sleepThreshold:30,
          slop:0.02,
          collisionFilter:{ mask:0 }
        });
        const constraint = i === 0
          ? M.Constraint.create({ pointA:{ x:anchor.x, y:anchor.y }, bodyB:body, length:step, stiffness:0.25, damping:0.15 })
          : M.Constraint.create({ bodyA:prev, bodyB:body, length:step, stiffness:0.25, damping:0.15 });
        links.push(body);
        constraints.push(constraint);
        prev = body;
      }
      pends.push({
        el, starEl:el.querySelector('g'), links, constraints, body:links[links.length - 1],
        anchor, theta0, toStage, depth:el.dataset.depth || 'front', svg, inv, base
      });
      M.Composite.add(engine.world, links.concat(constraints));
    }
  }

  function resizeThreads(){
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for(const canvas of [threadCanvas, threadCanvasBack, starCanvas]){
      if(!canvas || !starW || !starH) continue;
      canvas.width = Math.max(1, Math.round(starW * dpr));
      canvas.height = Math.max(1, Math.round(starH * dpr));
      const ctx = canvas.getContext('2d');
      if(ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawThreadsTo(ctx, depth){
    if(!ctx) return;
    ctx.clearRect(0, 0, starW, starH);
    ctx.lineCap = 'round';
    for(const p of pends){
      if(p.depth !== depth) continue;
      const pts = [p.anchor].concat(p.links.map(b => b.position));
      const end = pts[pts.length - 1];
      const grad = ctx.createLinearGradient(p.anchor.x, p.anchor.y, end.x, end.y);
      grad.addColorStop(0, depth === 'back' ? 'rgba(229,197,133,.55)' : 'rgba(229,197,133,.82)');
      grad.addColorStop(0.55, depth === 'back' ? 'rgba(188,232,255,.42)' : 'rgba(188,232,255,.66)');
      grad.addColorStop(1, depth === 'back' ? 'rgba(188,232,255,.12)' : 'rgba(188,232,255,.22)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = depth === 'back' ? 0.85 : 1.05;
      ctx.beginPath();
      ctx.moveTo(p.anchor.x, p.anchor.y);
      if(pts.length >= 4){
        const l1 = pts[1], l2 = pts[2];
        ctx.quadraticCurveTo(l1.x, l1.y, (l1.x + l2.x) / 2, (l1.y + l2.y) / 2);
        ctx.quadraticCurveTo(l2.x, l2.y, end.x, end.y);
      } else {
        ctx.lineTo(end.x, end.y);
      }
      ctx.stroke();
      ctx.fillStyle = depth === 'back' ? 'rgba(229,197,133,.65)' : 'rgba(229,197,133,.92)';
      ctx.beginPath();
      ctx.arc(p.anchor.x, p.anchor.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawThreads(){
    drawThreadsTo(threadCtxBack, 'back');
    drawThreadsTo(threadCtx, 'front');
  }

  function syncPendulums(){
    for(const p of pends){
      const b = p.body.position;
      const pt = p.svg.createSVGPoint();
      pt.x = b.x + p.base.left;
      pt.y = b.y + p.base.top;
      const q = pt.matrixTransform(p.inv);
      if(p.starEl) p.starEl.setAttribute('transform', 'translate(' + q.x.toFixed(2) + ' ' + q.y.toFixed(2) + ')');
    }
    drawThreads();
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
    obstacles = [];
    pends = [];
    stars = [];
    if(threadCtx) threadCtx.clearRect(0, 0, starW, starH);
    if(threadCtxBack) threadCtxBack.clearRect(0, 0, starW, starH);
    if(starCtx) starCtx.clearRect(0, 0, starW, starH);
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
    M.Events.on(engine, 'beforeUpdate', applyPendulumForces);
    runner = M.Runner.create();
    buildWalls();
    buildObstacles();
    stars = STAR_SIZES.map((size, i) => {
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
      return { body, size, half, spriteKey:(i % 2 === 0 ? 'bulb' : 'facet') + '-' + (i % 5 === 0 ? 'gold' : 'ice') };
    });
    M.Composite.add(engine.world, stars.map(s => s.body));
    buildPendulums();
    resizeThreads();
    syncStars();
    if(!pendFrozen) syncPendulums();
  }

  function drawStars(){
    if(!starCtx || !starW || !starH) return;
    starCtx.clearRect(0, 0, starW, starH);
    starCtx.globalAlpha = 0.96;
    for(const s of stars){
      const sprite = starSprites[s.spriteKey];
      if(!sprite) continue;
      starCtx.save();
      starCtx.translate(s.body.position.x, s.body.position.y);
      starCtx.rotate(s.body.angle);
      starCtx.drawImage(sprite, -s.size / 2, -s.size / 2, s.size, s.size);
      starCtx.restore();
    }
    starCtx.globalAlpha = 1;
  }

  function syncStars(){
    drawStars();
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
    const nextPendDeg = clamp(-tilt * 12, -12, 12);
    if(Math.abs(nextPendDeg - pendDeg) > 0.05){
      pendDeg = nextPendDeg;
      document.documentElement.style.setProperty('--layla-pendulum-deg', pendDeg.toFixed(2) + 'deg');
    }
    if(spinStarted){
      spinAngle += spinVelocity;
      spinVelocity = Math.max(SPIN_MIN, spinVelocity * SPIN_DECAY);
      pendRestTimer = 0;
    } else {
      pendRestTimer += dt;
      if(pendRestTimer > 2.2){
        pendFrozen = true;
        for(const p of pends){ for(const b of p.links) M.Sleeping.set(b, true); }
      }
    }
    updateSpinAnchors();
    if(sphereConst){
      if(Math.abs(tilt) > 0.0002) sphereAngle += tilt * dt * 18;
      const shift = Math.sin(spinAngle * 1.7) * 7;
      sphereConst.setAttribute('transform', 'translate(' + shift.toFixed(2) + ' 0) rotate(' + sphereAngle.toFixed(2) + ' 340 140)');
    }

    syncStars();
    syncPendulums();
    raf = requestAnimationFrame(tick);
  }

  function start(){
    if(running || !scene || !engine) return;
    if(prefersStill()){ syncStars(); syncPendulums(); return; }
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

  function onHeroVisibility(entries){
    const e = entries[entries.length - 1];
    heroVisible = !!(e && e.isIntersecting);
    if(heroVisible) start();
    else stop();
  }

  function onMotionPrefChange(){
    if(!scene) return;
    if(prefersStill()) stop();
    else if(heroVisible) start();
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
    pends = [];

    starsBox = document.createElement('div');
    starsBox.className = 'layla-stars';
    starsBox.setAttribute('aria-hidden', 'true');
    hero.appendChild(starsBox);
    starCanvas = document.createElement('canvas');
    starCanvas.className = 'layla-stars-canvas';
    starCanvas.setAttribute('aria-hidden', 'true');
    starsBox.appendChild(starCanvas);
    starCtx = starCanvas.getContext('2d');
    threadCanvas = document.createElement('canvas');
    threadCanvas.className = 'layla-threads';
    threadCanvas.setAttribute('aria-hidden', 'true');
    starsBox.appendChild(threadCanvas);
    threadCtx = threadCanvas.getContext('2d');
    threadCanvasBack = document.createElement('canvas');
    threadCanvasBack.className = 'layla-threads layla-threads-back';
    threadCanvasBack.setAttribute('aria-hidden', 'true');
    wrap.insertBefore(threadCanvasBack, wrap.querySelector('.layla-astrolabe'));
    threadCtxBack = threadCanvasBack.getContext('2d');
    bindSpin();
    pendDeg = 0;
    document.documentElement.style.setProperty('--layla-pendulum-deg', '0deg');
    setGravityTarget(0, 1);

    if(typeof ResizeObserver !== 'undefined'){
      resizeObs = new ResizeObserver(() => { if(scene){ resizeScene(); } });
      resizeObs.observe(hero);
    }
    if(typeof IntersectionObserver !== 'undefined'){
      const r = h.getBoundingClientRect();
      heroVisible = r.bottom > 0 && r.top < (window.innerHeight || 0) && r.width > 0;
      visObs = new IntersectionObserver(onHeroVisibility, {threshold:0});
      visObs.observe(h);
    }
    if(window.matchMedia){
      motionMq = matchMedia('(prefers-reduced-motion: reduce)');
      if(motionMq.addEventListener) motionMq.addEventListener('change', onMotionPrefChange);
      else if(motionMq.addListener) motionMq.addListener(onMotionPrefChange);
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
    initStarSprites();
    buildPhysics();
    resizeScene();
    requestAnimationFrame(() => { if(scene){ resizeScene(); if(heroVisible) start(); } });
  }

  function unmount(){
    stop();
    if(mainObs){ mainObs.disconnect(); mainObs = null; }
    if(resizeObs){ resizeObs.disconnect(); resizeObs = null; }
    if(visObs){ visObs.disconnect(); visObs = null; }
    if(motionMq){
      if(motionMq.removeEventListener) motionMq.removeEventListener('change', onMotionPrefChange);
      else if(motionMq.removeListener) motionMq.removeListener(onMotionPrefChange);
      motionMq = null;
    }
    heroVisible = true;
    unbindInput();
    unbindSpin();
    destroyPhysics();
    if(starsBox && starsBox.parentNode) starsBox.parentNode.removeChild(starsBox);
    if(scene && scene.parentNode) scene.parentNode.removeChild(scene);
    hero = null; scene = null; starsBox = null; sphereConst = null;
    pends = []; stars = []; obstacles = []; threadCanvas = null; threadCtx = null; threadCanvasBack = null; threadCtxBack = null; starCanvas = null; starCtx = null;
    tilt = 0; targetTilt = 0; starW = 0; starH = 0; sphereAngle = 0; pendDeg = 0;
    document.documentElement.style.setProperty('--layla-pendulum-deg', '0deg');
    spinVelocity = 0; spinAngle = 0; spinAxisX = 0; spinStarted = false; pendRestTimer = 0; pendFrozen = false;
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
