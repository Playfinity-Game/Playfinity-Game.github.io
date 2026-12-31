/* PLAYFINITY Troll-Effekt „Universum“: eigene Animation und eigener, live erzeugter Sound. */
(function(){
  'use strict';
  let ctx=null;
  const audio=()=>{const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;ctx=ctx||new A();if(ctx.state==='suspended')ctx.resume();return ctx;};
  // Browser erlauben Ton erst nach einem Tipp/Klick auf der Seite.
  ['pointerdown','keydown'].forEach(e=>addEventListener(e,audio,{once:true,capture:true}));
  function sound(){
    const a=audio();if(!a||a.state!=='running')return;
    const t=a.currentTime,out=a.createDynamicsCompressor();out.connect(a.destination);
    const tone=(type,f0,f1,at,dur,vol)=>{const o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.setValueAtTime(f0,t+at);o.frequency.exponentialRampToValueAtTime(f1,t+at+dur);g.gain.setValueAtTime(.0001,t+at);g.gain.exponentialRampToValueAtTime(vol,t+at+Math.min(dur*.5,.6));g.gain.exponentialRampToValueAtTime(.0001,t+at+dur);o.connect(g).connect(out);o.start(t+at);o.stop(t+at+dur+.05);};
    tone('sawtooth',40,320,0,3.4,.12);tone('sine',60,480,0,3.4,.18);
    tone('sine',120,28,3.4,2.4,.7);
    const n=a.createBuffer(1,a.sampleRate*2,a.sampleRate),d=n.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3);
    const s=a.createBufferSource(),f=a.createBiquadFilter(),g=a.createGain();s.buffer=n;f.type='lowpass';f.frequency.setValueAtTime(5000,t+3.4);f.frequency.exponentialRampToValueAtTime(120,t+5.4);g.gain.value=.6;s.connect(f).connect(g).connect(out);s.start(t+3.4);
    [523,659,784,988,1175].forEach((h,i)=>{tone('sine',h,h*1.005,3.9+i*.22,3.6-i*.22,.09);tone('triangle',h/4,h/4,3.6,4,.04);});
  }
  function play(root){
    const cv=document.createElement('canvas');cv.style.cssText='position:absolute;inset:0;width:100%;height:100%';root.prepend(cv);
    const c=cv.getContext('2d'),w=cv.width=cv.clientWidth||innerWidth,h=cv.height=cv.clientHeight||innerHeight,R=Math.min(w,h)*.46,far=Math.hypot(w,h)/2;
    const rnd=(a,b)=>a+Math.random()*(b-a),col=['#ffffff','#7df9ff','#b98cff','#ff6ec7','#ffd76a'],pick=()=>col[Math.random()*col.length|0];
    const stars=Array.from({length:260},()=>({a:rnd(0,6.283),r:rnd(0,1),c:pick()}));
    const gal=Array.from({length:900},(_,i)=>{const r=Math.pow(Math.random(),.7);return{r,a:(i%4)*1.571+r*5+rnd(-.3,.3),c:pick(),s:rnd(1,3)};});
    const bang=Array.from({length:600},()=>({a:rnd(0,6.283),v:rnd(.1,1),c:pick(),s:rnd(1.5,4)}));
    const dot=(x,y,s,color,al)=>{c.globalAlpha=Math.max(0,Math.min(1,al));c.fillStyle=color;c.beginPath();c.arc(x,y,s,0,6.283);c.fill();};
    const start=performance.now();
    sound();
    (function frame(now){
      if(!cv.isConnected)return;
      const t=Math.max(0,(now-start)/1000),x=w/2,y=h/2;
      c.globalCompositeOperation='source-over';c.globalAlpha=Math.min(1,t/.4)*.35;c.fillStyle='#04021a';c.fillRect(0,0,w,h);
      c.globalCompositeOperation='lighter';
      // Sternenflug
      for(const s of stars){const p=(s.r+t*t*.07)%1,d=p*p*far,len=4+p*t*14;c.globalAlpha=p;c.strokeStyle=s.c;c.lineWidth=1+p*2;c.beginPath();c.moveTo(x+Math.cos(s.a)*d,y+Math.sin(s.a)*d);c.lineTo(x+Math.cos(s.a)*(d+len),y+Math.sin(s.a)*(d+len));c.stroke();}
      // Galaxie zieht sich zusammen
      if(t>1&&t<3.4){const k=(t-1)/2.4,sh=t<2.8?1:1-(t-2.8)/.6;for(const p of gal){const a=p.a+t*1.6,d=p.r*R*(1.6-.6*k)*sh;dot(x+Math.cos(a)*d,y+Math.sin(a)*d*.55,p.s,p.c,k*1.5);}}
      // Urknall
      if(t>=3.4){const e=t-3.4;if(e<.5){c.globalAlpha=1-e*2;c.fillStyle='#fff';c.fillRect(0,0,w,h);}
        for(const p of bang){const d=(1-Math.exp(-e*1.8))*p.v*far*1.2;dot(x+Math.cos(p.a)*d,y+Math.sin(p.a)*d,p.s,p.c,1-e/4.5);}
        const al=Math.min(1,e*1.5);
        for(const p of gal){const a=p.a+t*.7,d=p.r*R*Math.min(1,e);dot(x+Math.cos(a)*d,y+Math.sin(a)*d*.5,p.s,p.c,al*.8);}
        const g=c.createRadialGradient(x,y,0,x,y,R*.6);g.addColorStop(0,'#fff');g.addColorStop(.25,'#b98cffaa');g.addColorStop(1,'#0000');c.globalAlpha=al;c.fillStyle=g;c.fillRect(x-R,y-R,2*R,2*R);
      }
      requestAnimationFrame(frame);
    })(start);
  }
  window.PlayfinityUniversum={play,duration:8500};
})();
