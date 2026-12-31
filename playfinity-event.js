/* PLAYFINITY Silvester-Event – eigenständige Integration für die Hauptseite */
(function(){
  'use strict';
  const menu=document.getElementById('screen-menu'),heading=menu&&menu.querySelector('.launcher-heading');
  const other=document.getElementById('screen-fivex');
  if(!heading||!other)return;
  heading.insertAdjacentHTML('afterend','<section class="category-section" data-category="event"><div class="category-header"><h2 class="category-title">EVENT</h2></div><div class="row-track" aria-label="Event"><div class="game-card card-gold card-firework" data-playfinity-event-card role="button" tabindex="0" aria-label="PLAYFINITY Event starten"><div><div class="card-badge" style="color:var(--neon-gold)">SILVESTER EVENT</div><div class="card-title"><span style="color:#00f0ff">PLAYFINITY</span></div><div class="card-desc">Feiere mit PLAYFINITY ins neue Jahr! Schreib in den Chat und lass deinen Namen als Feuerwerk am Himmel erstrahlen.</div></div><div class="card-footer"><span class="btn-play-card">Jetzt feiern ›</span></div></div></div></section>');
  other.insertAdjacentHTML('beforebegin','<section class="screen" id="screen-playfinity-event"><div class="pfw"><h1 class="pfw-title"><span>PLAYFINITY</span></h1><div class="pfw-timer"><div><b id="pfw-d">0</b><small>TAGE</small></div><div><b id="pfw-h">00</b><small>STUNDEN</small></div><div><b id="pfw-m">00</b><small>MINUTEN</small></div><div><b id="pfw-s">00</b><small>SEKUNDEN</small></div></div><p class="pfw-sub" id="pfw-sub">Feiere mit PLAYFINITY ins neue Jahr! Schreib in den Chat und lass deinen Namen als Feuerwerk am Himmel erstrahlen.</p><div class="pfw-sky"><canvas id="pfw-canvas" aria-hidden="true"></canvas></div><form class="pfw-form" id="pfw-form" autocomplete="off"><input id="pfw-name" maxlength="16" aria-label="Name für das Feuerwerk"><button type="submit">Zünden</button></form></div></section>');
  const eventCard=menu.querySelector('[data-playfinity-event-card]');
  eventCard.addEventListener('click',()=>PlayfinityRouter.go('playfinity-event'));
  eventCard.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();PlayfinityRouter.go('playfinity-event');}});
  const screen=document.getElementById('screen-playfinity-event'),canvas=document.getElementById('pfw-canvas'),c=canvas.getContext('2d');
  // Probelauf: /?feuertest#playfinity-event startet die Mitternacht 10 Sekunden nach dem Laden.
  const TARGET=/[?&]feuertest\b/.test(location.search)?Date.now()+10000:new Date(2027,0,1,0,0,0).getTime();
  const SHOW_END=TARGET+15*60*1000;
  const NEWYEAR_TEXT='Willkommen 2027! 🥂 PLAYFINITY wünscht euch Gesundheit, Glück und viele geknackte Rätsel mit eurer Community.';
  let nextBrand=0,brandHue=0;
  const HUES=[[255,196,64],[255,80,140],[70,200,255],[170,120,255],[90,255,170],[255,130,60]];
  const rnd=(a,b)=>a+Math.random()*(b-a),pick=()=>HUES[Math.floor(Math.random()*HUES.length)];
  const SLOTS=3,queue=[],lastBy=new Map(),sprites=new Map(),busy=[0,0,0];
  let w=0,h=0,raf=0,last=0,nextShell=0,rockets=[],sparks=[],letters=[];

  function sprite(rgb){const key=rgb.join(',');let s=sprites.get(key);if(s)return s;s=document.createElement('canvas');s.width=s.height=32;const g=s.getContext('2d'),r=g.createRadialGradient(16,16,0,16,16,16);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.18,'rgba('+key+',.95)');r.addColorStop(.45,'rgba('+key+',.28)');r.addColorStop(1,'rgba('+key+',0)');g.fillStyle=r;g.fillRect(0,0,32,32);sprites.set(key,s);return s;}
  function dot(x,y,size,rgb,alpha){c.globalAlpha=Math.max(0,Math.min(1,alpha));c.drawImage(sprite(rgb),x-size/2,y-size/2,size,size);}
  function size(){const nw=canvas.clientWidth,nh=canvas.clientHeight,d=Math.min(devicePixelRatio||1,2);if(!nw||!nh||(nw===w&&nh===h))return;w=nw;h=nh;canvas.width=w*d;canvas.height=h*d;c.setTransform(d,0,0,d,0,0);}
  function launch(x,y,name,slot,rgb){rockets.push({x0:x+rnd(-30,30),x1:x,y0:h+8,y1:y,x,y:h+8,age:0,dur:rnd(.7,.95),rgb:rgb||pick(),name,slot});}
  function burst(x,y,rgb,n){const power=Math.min(w,620)*rnd(.3,.45),second=pick();for(let i=0;i<n;i++){const z=rnd(-1,1),a=rnd(0,6.283),f=Math.sqrt(1-z*z)*power*rnd(.85,1.05);sparks.push({x,y,vx:Math.cos(a)*f,vy:Math.sin(a)*f,age:0,life:rnd(1,1.7),drag:2.1,g:60,rgb:i%3?rgb:second,size:8});}}
  function write(name,x,y,rgb){
    const off=document.createElement('canvas'),o=off.getContext('2d',{willReadFrequently:true}),max=w*.92;
    o.font='900 100px system-ui,Arial,sans-serif';
    const fs=Math.max(22,Math.min(64,h/(SLOTS+2.2),100*max/o.measureText(name).width));
    o.font='900 '+fs+'px system-ui,Arial,sans-serif';
    off.width=Math.ceil(Math.min(max,o.measureText(name).width)+8);off.height=Math.ceil(fs*1.4);
    o.font='900 '+fs+'px system-ui,Arial,sans-serif';o.textAlign='center';o.textBaseline='middle';o.fillStyle='#fff';o.fillText(name,off.width/2,off.height/2,off.width-4);
    const data=o.getImageData(0,0,off.width,off.height).data,step=Math.max(2,Math.round(fs/17));
    const left=Math.max(2,Math.min(w-off.width-2,x-off.width/2)),top=y-off.height/2;
    for(let py=0;py<off.height;py+=step)for(let px=0;px<off.width;px+=step){
      if(data[(py*off.width+px)*4+3]<130)continue;
      letters.push({tx:left+px,ty:top+py,ox:x,oy:y,rgb:Math.random()<.18?[255,235,170]:rgb,age:-rnd(0,.15),phase:rnd(0,6.28),dx:rnd(-12,12),fall:rnd(18,55),size:step*rnd(2,2.6)});
    }
  }
  function frame(now){
    if(!screen.classList.contains('active')){stop();return;}
    raf=requestAnimationFrame(frame);
    size();if(!w)return;
    const dt=Math.min(.033,(now-last)/1000||.016);last=now;
    const sec=now/1000,time=Date.now(),party=time>=TARGET&&time<SHOW_END;
    for(let i=0;i<SLOTS;i++){
      if(!queue.length||busy[i]>sec)continue;
      busy[i]=sec+4.4;launch(w*rnd(.4,.6),h*(.17+i*.3),queue.shift(),i);
    }
    // 15-Minuten-Show: PLAYFINITY-Explosionen in wechselnden Farben. Chat-Namen haben Vorrang.
    if(party&&sec>nextBrand){
      const free=[0,1,2].filter(i=>busy[i]<=sec);
      if(free.length){const i=free[Math.floor(Math.random()*free.length)];busy[i]=sec+2.9;launch(w*rnd(.3,.7),h*(.17+i*.3),'PLAYFINITY',i,HUES[brandHue++%HUES.length]);}
      nextBrand=sec+rnd(.5,.9);
    }
    if(sec>nextShell){launch(w*rnd(.12,.88),h*rnd(.1,.55));nextShell=sec+(party?rnd(.12,.3):rnd(1.1,2.4));}
    c.globalCompositeOperation='destination-out';c.globalAlpha=1;c.fillStyle='rgba(0,0,0,'+Math.min(1,dt*13)+')';c.fillRect(0,0,w,h);
    c.globalCompositeOperation='lighter';
    for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];r.age+=dt;const k=Math.min(1,r.age/r.dur),e=1-Math.pow(1-k,2.2);r.x=r.x0+(r.x1-r.x0)*e;r.y=r.y0+(r.y1-r.y0)*e;dot(r.x,r.y,11,r.rgb,1);
      if(k>=1){rockets.splice(i,1);burst(r.x,r.y,r.rgb,r.name?45:110);if(r.name)write(r.name,r.x,r.y,r.rgb);}}
    for(let i=sparks.length-1;i>=0;i--){const p=sparks[i];p.age+=dt;if(p.age>=p.life){sparks.splice(i,1);continue;}const d=Math.exp(-p.drag*dt);p.vx*=d;p.vy=p.vy*d+p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;dot(p.x,p.y,p.size,p.rgb,(1-Math.pow(p.age/p.life,2))*(letters.length?.6:1));}
    for(let i=letters.length-1;i>=0;i--){const l=letters[i];l.age+=dt;if(l.age<0)continue;const k=Math.min(1,l.age/.55),e=1-Math.pow(1-k,3);let x=l.ox+(l.tx-l.ox)*e,y=l.oy+(l.ty-l.oy)*e,alpha=1;
      if(l.age>2.8){const f=(l.age-2.8)/1.3;if(f>=1){letters.splice(i,1);continue;}x+=l.dx*f;y+=l.fall*f*f;alpha=(1-f)*(Math.random()<.35?.2:1.3);}
      dot(x,y,l.size*.75,l.rgb,alpha*(.55+.15*Math.sin(sec*7+l.phase)));}
    c.globalAlpha=1;
  }
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;rockets=[];sparks=[];letters=[];queue.length=0;busy.fill(0);if(w)c.clearRect(0,0,w,h);}
  function add(user,message){
    // Im Live-Chat wird der eingegebene Nachrichtentext angezeigt, nicht der Anzeigename.
    // Das lokale Testfeld nutzt weiterhin seinen eingegebenen Beispielnamen.
    const raw=message==null?(user&&user.local?user.name:''):message;
    const name=Array.from(String(raw||'').trim()).slice(0,32).join('');
    if(!name||queue.length>=40||queue.includes(name))return;
    const key=String(user&&user.id||user&&user.name||name),now=Date.now();
    if(!(user&&user.local)&&now-(lastBy.get(key)||0)<8000)return;
    lastBy.set(key,now);queue.push(name);
  }
  function tick(){
    const left=Math.max(0,TARGET-Date.now()),s=Math.ceil(left/1000),two=n=>String(n).padStart(2,'0');
    document.getElementById('pfw-d').textContent=Math.floor(s/86400);
    document.getElementById('pfw-h').textContent=two(Math.floor(s/3600)%24);
    document.getElementById('pfw-m').textContent=two(Math.floor(s/60)%60);
    document.getElementById('pfw-s').textContent=two(s%60);
    if(!left)document.getElementById('pfw-sub').textContent=NEWYEAR_TEXT;
  }
  tick();setInterval(tick,250);
  document.getElementById('pfw-form').addEventListener('submit',e=>{e.preventDefault();const input=document.getElementById('pfw-name');add({name:input.value,local:true});input.value='';});
  new MutationObserver(()=>{const on=screen.classList.contains('active');if(on&&!raf){last=performance.now();raf=requestAnimationFrame(frame);}else if(!on&&raf)stop();}).observe(screen,{attributes:true,attributeFilter:['class']});
  window.PlayfinityFeuerwerk={add};
  function installChatRoute(){
    if(typeof TikFinity==='undefined'||TikFinity.__playfinityEventRouteInstalled)return;
    const route=TikFinity.routeLiveChat;
    TikFinity.routeLiveChat=function(user,text,source){
      if(PlayfinityRouter.currentScreen==='playfinity-event'){if(String(text||'').trim())add(user,text);return;}
      return route.apply(this,arguments);
    };
    TikFinity.__playfinityEventRouteInstalled=true;
  }
  installChatRoute();
  if(typeof TikFinity==='undefined')document.addEventListener('DOMContentLoaded',installChatRoute,{once:true});
})();
