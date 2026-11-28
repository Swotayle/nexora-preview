const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rand=(a,b)=>a+Math.random()*(b-a);
const TAU=Math.PI*2;
export function createFallback(ctx){
  const {container,id,level,keys,hud,finish,beep}=ctx;
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  canvas.setAttribute('aria-label','WebGL kullanılamadığı için açılan 2B yedek oyun sahnesi');canvas.tabIndex=0;container.replaceChildren(canvas);
  let w=800,h=450,dpr=1,time=0,score=0,ended=false,hudClock=0;
  const scalePoint=(ev)=>{const r=canvas.getBoundingClientRect();return {x:(ev.clientX-r.left)/r.width*w,y:(ev.clientY-r.top)/r.height*h};};
  function resize(){const r=container.getBoundingClientRect();w=Math.max(320,r.width);h=Math.max(300,r.height);dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.floor(w*dpr);canvas.height=Math.floor(h*dpr);c.setTransform(dpr,0,0,dpr,0,0);}
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  const stars=Array.from({length:100},()=>({x:rand(0,800),y:rand(0,450),r:rand(.5,1.8),v:rand(10,48)}));
  let shipX=400,shipY=350,health=4,shots=[],foes=[],spaceSpawn=.6;
  let lane=1,runnerDistance=0,runnerSpeed=20,jump=0,vertical=0,slide=0,crystals=0,runnerLives=3,runnerSpawn=.8,obstacles=[];
  let memoryPairs={easy:6,medium:8,hard:12}[level]||8,memoryCards=[],memoryCursor=0,moves=0,found=0,mismatch=0,memoryScore=0;
  let driftDistance=0,driftSpeed=40,driftLane=0,driftLives=3,driftSpawn=1.6,driftHazards=[],driftNitro=100,driftScore=0;
  const memoryIds=[...Array.from({length:memoryPairs},(_,i)=>i),...Array.from({length:memoryPairs},(_,i)=>i)].sort(()=>Math.random()-.5);
  memoryCards=memoryIds.map((symbol,i)=>({symbol,open:false,matched:false,x:i%(memoryPairs===12?6:4),y:Math.floor(i/(memoryPairs===12?6:4)),anim:0}));
  function finishNow(outcome,extra={}){if(ended)return;ended=true;finish(Math.floor(score),outcome,extra);}
  function pickCard(index){
    const m=memoryCards[index];if(!m||ended||m.open||m.matched||mismatch>0)return;m.open=true;beep(530,.05);openCards.push(m);
    if(openCards.length===2){moves++;if(openCards[0].symbol===openCards[1].symbol){found++;memoryScore+=125;score=memoryScore;openCards.forEach(x=>x.matched=true);openCards=[];beep(820,.1);if(found===memoryPairs)finishNow('Desenler eşleşti',{moves,pairs:memoryPairs});}else mismatch=.8;}
  }
  let openCards=[];
  canvas.addEventListener('pointerdown',ev=>{
    if(id!=='memory')return;const p=scalePoint(ev),cols=memoryPairs===12?6:4,rows=memoryPairs===6?3:4,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;
    const col=Math.floor((p.x-left)/(cardW+gap)),row=Math.floor((p.y-top)/(cardH+gap));if(col>=0&&col<cols&&row>=0&&row<rows)pickCard(row*cols+col);
  });
  const labels=['✦','◇','⬡','☾','♜','☉','◆','▲','♫','✚','◈','✿'];
  function roundRect(x,y,ww,hh,r,fill,stroke){c.beginPath();c.roundRect(x,y,ww,hh,r);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}}
  function background(kind){
    const g=c.createLinearGradient(0,0,0,h);
    if(kind==='space'){g.addColorStop(0,'#090d24');g.addColorStop(.56,'#151737');g.addColorStop(1,'#080b19');}
    else if(kind==='runner'){g.addColorStop(0,'#120f30');g.addColorStop(.55,'#50234c');g.addColorStop(1,'#111429');}
    else if(kind==='memory'){g.addColorStop(0,'#08282e');g.addColorStop(.6,'#0b1d32');g.addColorStop(1,'#10112b');}
    else{g.addColorStop(0,'#0e102b');g.addColorStop(.5,'#722b5b');g.addColorStop(1,'#101128');}
    c.fillStyle=g;c.fillRect(0,0,w,h);
    if(kind==='space'){for(const s of stars){s.x=(s.x+s.v*.025)%800;s.y=(s.y+s.v*.055)%450;c.globalAlpha=.28+(s.r/3);c.fillStyle='#d8f8ff';c.beginPath();c.arc(s.x/800*w,s.y/450*h,s.r,0,TAU);c.fill();}c.globalAlpha=1;}
    else if(kind==='runner'||kind==='drift'){
      for(let i=0;i<32;i++){const bw=15+(i*19%43),bh=35+(i*37%175),x=i*w/31;c.fillStyle=i%2?'#17152e':'#20162f';c.fillRect(x,h*.52-bh,bw,bh);c.fillStyle=i%3?'#ec7ac766':'#6df0e877';for(let y=h*.52-bh+10;y<h*.52;y+=12)c.fillRect(x+4,y,2,4);}
    }else{
      c.strokeStyle='#54cfdf19';for(let x=0;x<w;x+=32){c.beginPath();c.moveTo(x,0);c.lineTo(x,h);c.stroke();}for(let y=0;y<h;y+=32){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
    }
  }
  function shipDraw(x,y){
    c.save();c.translate(x,y);c.shadowColor='#62eaff';c.shadowBlur=19;c.fillStyle='#88d8ff';c.beginPath();c.moveTo(0,-22);c.lineTo(18,18);c.lineTo(5,12);c.lineTo(0,18);c.lineTo(-5,12);c.lineTo(-18,18);c.closePath();c.fill();c.shadowBlur=0;c.fillStyle='#283366';c.beginPath();c.ellipse(0,-3,4,9,0,0,TAU);c.fill();c.restore();
  }
  function draw(){
    background(id);
    if(id==='space'){
      for(const e of foes){c.save();c.translate(e.x,e.y);c.rotate(e.spin);c.shadowColor='#fa69b8';c.shadowBlur=14;c.fillStyle='#9c4d87';c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,r=i%2?e.r*.75:e.r;c.lineTo(Math.cos(a)*r,Math.sin(a)*r);}c.closePath();c.fill();c.restore();}
      c.shadowColor='#80f8ff';c.shadowBlur=14;c.fillStyle='#d6ffff';for(const b of shots)c.fillRect(b.x-2,b.y-11,4,15);c.shadowBlur=0;
      shipDraw(shipX,shipY);c.fillStyle='#ff9fd2';c.font='12px system-ui';c.fillText('2B YEDEK',18,25);
    }else if(id==='runner'){
      c.fillStyle='#181b34';c.beginPath();c.moveTo(w*.23,h);c.lineTo(w*.43,h*.5);c.lineTo(w*.57,h*.5);c.lineTo(w*.78,h);c.fill();
      c.strokeStyle='#61eae4';c.lineWidth=2;c.beginPath();c.moveTo(w*.38,h);c.lineTo(w*.47,h*.5);c.moveTo(w*.62,h);c.lineTo(w*.53,h*.5);c.stroke();
      for(const o of obstacles){const z=clamp(1-(o.y/(h*.6)),.12,1);const x=w*.5+(o.lane-lane)*z*w*.2;c.fillStyle=o.type==='crystal'?'#71fff0':'#fa74cf';c.shadowColor=c.fillStyle;c.shadowBlur=15;c.fillRect(x-12*z,o.y,24*z,18*z);c.shadowBlur=0;}
      const py=h*.8-jump*18;c.fillStyle='#74dfe9';c.shadowColor='#58f8e8';c.shadowBlur=15;c.beginPath();c.roundRect(w*.5-13,py-32,26,45-slide*17,11);c.fill();c.fillStyle='#111a36';c.beginPath();c.arc(w*.5,py-39,10,0,TAU);c.fill();c.shadowBlur=0;
      c.fillStyle='#f6d9ff';c.font='12px system-ui';c.fillText(Math.floor(runnerDistance)+' m',18,25);
    }else if(id==='drift'){
      const center=w*.5+Math.sin(driftDistance*.009)*w*.11;
      c.fillStyle='#15182c';c.beginPath();c.moveTo(center-w*.42,h);c.lineTo(center-w*.06,h*.46);c.lineTo(center+w*.06,h*.46);c.lineTo(center+w*.42,h);c.fill();
      for(let i=0;i<12;i++){const y=h*.5+i*h*.055,p=(y-h*.46)/(h*.54),x=center-w*.27+p*w*.16;c.fillStyle='#74e9e7';c.globalAlpha=.3+p*.5;c.fillRect(x,y,3+p*3,2+p*3);c.fillRect(w-x,y,3+p*3,2+p*3);}c.globalAlpha=1;
      for(const o of driftHazards){const y=h*.5+o.z*(h*.49),x=center+o.lane*w*.19;c.fillStyle=o.gate?'#75fff2':'#ff74c8';c.shadowColor=c.fillStyle;c.shadowBlur=17;c.beginPath();c.roundRect(x-20,y-23,40,50,10);c.fill();c.shadowBlur=0;}
      const x=center+driftLane*w*.19;c.fillStyle='#ffbb78';c.shadowColor='#ff72c3';c.shadowBlur=18;c.beginPath();c.moveTo(x,h*.86);c.lineTo(x-28,h*.93);c.lineTo(x-25,h*.85);c.lineTo(x-12,h*.8);c.lineTo(x+12,h*.8);c.lineTo(x+25,h*.85);c.lineTo(x+28,h*.93);c.closePath();c.fill();c.shadowBlur=0;
    }else{
      const cols=memoryPairs===12?6:4,rows=memoryPairs===6?3:4,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;
      for(let i=0;i<memoryCards.length;i++){const m=memoryCards[i],x=left+m.x*(cardW+gap),y=top+m.y*(cardH+gap),open=m.open||m.matched;roundRect(x,y,cardW,cardH,10,open?'rgba(59,173,168,.38)':'rgba(29,39,66,.9)',m.matched?'#72f3d4':'#60708f');c.fillStyle=open?'#caffef':'#81a2d1';c.font='29px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(open?labels[m.symbol]:'✧',x+cardW/2,y+cardH/2);c.textAlign='left';}
      c.fillStyle='#9af6e9';c.font='12px system-ui';c.fillText('2B HOLOGRAM MODE',18,24);
    }
  }
  function updateMemory(dt){
    if(mismatch>0&&(mismatch-=dt)<=0){for(const m of openCards)m.open=false;openCards=[];}
    if(found===memoryPairs&&!ended)finishNow('Eşleşmeler tamamlandı',{moves,pairs:memoryPairs});
  }
  function tick(dt){
    if(ended)return;time+=dt;
    if(id==='space'){
      spaceSpawn-=dt;if(spaceSpawn<=0){foes.push({x:rand(20,w-20),y:-20,r:rand(10,22),v:rand(65,115),spin:rand(0,TAU)});spaceSpawn=Math.max(.28,.86-time*.008);}
      for(const b of shots)b.y-=450*dt;for(const e of foes){e.y+=e.v*dt;e.spin+=dt;}
      for(const b of shots)for(const e of foes)if(!e.dead&&Math.hypot(b.x-e.x,b.y-e.y)<e.r){e.dead=true;b.dead=true;score+=80;beep(720,.07);}
      for(const e of foes)if(!e.dead&&Math.hypot(shipX-e.x,shipY-e.y)<e.r+12){e.dead=true;health--;beep(130,.16,'sawtooth');if(health<=0)finishNow('Gemi kaybedildi',{kills:Math.floor(score/80)});}
      shots=shots.filter(x=>x.y>-20&&!x.dead);foes=foes.filter(x=>x.y<h+30&&!x.dead);
      shipX=clamp(shipX+(Number(keys.has('right'))-Number(keys.has('left')))*280*dt,20,w-20);shipY=clamp(shipY+(Number(keys.has('down'))-Number(keys.has('up')))*250*dt,20,h-20);
      if(keys.has('fire')&&Math.random()<dt*8){shots.push({x:shipX,y:shipY-20});beep(380,.025,'square');}
      score+=dt*2;if(--hudClock<=0){hudClock=.15;hud({Skor:Math.floor(score),Can:health,Dalga:Math.floor(time/12)+1,Süre:Math.floor(time)+' sn'});}
    }else if(id==='runner'){
      const speed=Math.min(43,20+runnerDistance/80);runnerDistance+=dt*speed;runnerSpeed=speed;jump=Math.max(0,jump+vertical*dt);vertical-=17*dt;if(jump===0)vertical=0;slide=Math.max(0,slide-dt);
      if((spawn-=dt)<=0){const type=Math.random()<.31?'crystal':Math.random()<.5?'barrier':'beam';obstacles.push({lane:Math.floor(Math.random()*3)-1,y:-25,type});spawn=Math.max(.5,1.15-runnerDistance/2200);}
      for(const o of obstacles){o.y+=speed*dt*2.8;if(Math.abs(o.y-h*.8)<17&&o.lane===lane&&!o.hit){if(o.type==='crystal'){crystals++;score+=50;o.hit=true;beep(820,.08);}else if((o.type==='barrier'&&jump<1)||(o.type==='beam'&&slide<.25)){runnerLives--;o.hit=true;beep(130,.15,'sawtooth');if(runnerLives<=0)finishNow('Parkur bitti',{distance:Math.floor(runnerDistance),crystals});}}}
      obstacles=obstacles.filter(x=>x.y<h+30&&!x.hit);score=Math.floor(runnerDistance)+crystals*48;
      if(--hudClock<=0){hudClock=.15;hud({Skor:score,Mesafe:Math.floor(runnerDistance)+' m',Kristal:crystals,Can:runnerLives,Hız:Math.round(speed*3.6)+' km/sa'});}
    }else if(id==='memory'){
      updateMemory(dt);score=memoryScore;if(--hudClock<=0){hudClock=.15;hud({Skor:score,Çift:found+' / '+memoryPairs,Hamle:moves,Seri:0,Süre:Math.max(0,180-Math.floor(time))+' sn'});}
    }else{
      driftSpeed=Math.min(83,40+driftDistance/34);driftDistance+=driftSpeed*dt;const laneKey=Number(keys.has('right'))-Number(keys.has('left'));driftLane=clamp(driftLane+laneKey*dt*2,-1,1);
      if(keys.has('boost')&&driftNitro>0){driftNitro=Math.max(0,driftNitro-20*dt);driftSpeed+=10;}
      if(keys.has('drift')&&Math.abs(driftLane)>.2)driftScore+=dt*32;
      if((driftSpawn-=dt)<=0){driftHazards.push({lane:Math.floor(Math.random()*3)-1,z:0,gate:Math.random()<.2,hit:false});driftSpawn=Math.max(.62,1.2-driftDistance/9000);}
      for(const o of driftHazards){o.z+=driftSpeed*dt/115;if(!o.hit&&Math.abs(o.z-.72)<.08&&Math.abs(o.lane-driftLane)<.35){o.hit=true;if(o.gate){driftNitro=Math.min(100,driftNitro+25);driftScore+=130;}else{driftLives--;driftSpeed*=.65;if(driftLives<=0)finishNow('Araç yarış dışı',{distance:Math.floor(driftDistance),laps:Math.floor(driftDistance/560),hits:3});}}}
      driftHazards=driftHazards.filter(x=>x.z<1.1&&!x.hit);score=Math.floor(driftDistance+driftScore);
      if(Math.floor(driftDistance/560)+1>3)finishNow('Gece yarışı tamamlandı',{distance:Math.floor(driftDistance),laps:3});
      if(--hudClock<=0){hudClock=.15;hud({Skor:score,Hız:Math.round(driftSpeed*3.6)+' km/sa',Tur:Math.min(3,Math.floor(driftDistance/560)+1)+' / 3',Nitro:Math.round(driftNitro)+'%',Drift:Math.floor(driftScore)});}
    }
  }
  function press(key){
    if(id==='space'&&key==='fire')return;
    if(id==='runner'){
      if(key==='left')lane=Math.max(-1,lane-1);if(key==='right')lane=Math.min(1,lane+1);
      if((key==='jump'||key==='up')&&jump===0)vertical=8.5;if(key==='slide'||key==='down')slide=.95;
    }else if(id==='memory'){
      const cols=memoryPairs===12?6:4;if(key==='left')memoryCursor=(memoryCursor-1+memoryCards.length)%memoryCards.length;if(key==='right')memoryCursor=(memoryCursor+1)%memoryCards.length;if(key==='up')memoryCursor=(memoryCursor-cols+memoryCards.length)%memoryCards.length;if(key==='down')memoryCursor=(memoryCursor+cols)%memoryCards.length;if(key==='select'){pickCard(memoryCursor);}
    }else if(id==='drift'){if(key==='left')driftLane=Math.max(-1,driftLane-0.35);if(key==='right')driftLane=Math.min(1,driftLane+0.35);}
  }
  function drawMemoryCursor(){if(id!=='memory')return;const m=memoryCards[memoryCursor];if(!m)return;const cols=memoryPairs===12?6:4,rows=memoryPairs===6?3:4,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;c.strokeStyle='#fff1a4';c.lineWidth=2;c.strokeRect(left+m.x*(cardW+gap)-3,top+m.y*(cardH+gap)-3,cardW+6,cardH+6);}
  function render(){draw();drawMemoryCursor();}
  return {
    tick,draw:render,press,release(){},
    setQuality(){},
    destroy(){observer.disconnect();canvas.remove();container.replaceChildren();}
  };
}
