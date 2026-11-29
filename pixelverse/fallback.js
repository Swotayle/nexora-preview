const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rand=(a,b)=>a+Math.random()*(b-a);
const TAU=Math.PI*2;
export function createFallback(ctx){
  const {container,id,level,keys,hud,finish,beep}=ctx;
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  const rendererLabel=id==='drift'?'2.5d':'2d';container.dataset.renderer=rendererLabel;container.dataset.graphicsProfile=ctx.quality||'low';
  if(id==='drift'){container.dataset.driftVehicle='fictional-bayside-blue-2.5d';container.dataset.r34ModelStatus='no-redistributable-r34-asset-verified';}
  canvas.setAttribute('aria-label','Grafik desteği sınırlı cihaz için '+rendererLabel+' yedek oyun sahnesi');canvas.tabIndex=0;container.replaceChildren(canvas);
  let w=800,h=450,dpr=1,time=0,score=0,ended=false,hudClock=0;
  const scalePoint=(ev)=>{const r=canvas.getBoundingClientRect();return {x:(ev.clientX-r.left)/r.width*w,y:(ev.clientY-r.top)/r.height*h};};
  function resize(){const r=container.getBoundingClientRect();w=Math.max(320,r.width);h=Math.max(300,r.height);dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.floor(w*dpr);canvas.height=Math.floor(h*dpr);c.setTransform(dpr,0,0,dpr,0,0);}
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  const stars=Array.from({length:100},()=>({x:rand(0,800),y:rand(0,450),r:rand(.5,1.8),v:rand(10,48)}));
  let shipX=400,shipY=350,health=4,shots=[],foes=[],spaceSpawn=.6;
  let lane=1,runnerDistance=0,runnerSpeed=20,jump=0,vertical=0,slide=0,crystals=0,runnerLives=3,runnerSpawn=.8,obstacles=[];
  const runnerDifficulty=level==='extreme'?1.5:level==='hard'?1.22:1,memoryTimeLimit=level==='timeattack'?90:180;
  let memoryPairs={easy:6,medium:8,hard:12,timeattack:10}[level]||8,memoryCards=[],memoryCursor=0,moves=0,found=0,mismatch=0,memoryScore=0;
  const memoryCols=memoryPairs===12?6:memoryPairs===10?5:4,memoryRows=memoryPairs===6?3:4;
  let driftDistance=0,driftSpeed=40,driftLane=0,driftLives=3,driftSpawn=1.6,driftHazards=[],driftNitro=100,driftScore=0;
  const memoryIds=[...Array.from({length:memoryPairs},(_,i)=>i),...Array.from({length:memoryPairs},(_,i)=>i)].sort(()=>Math.random()-.5);
  memoryCards=memoryIds.map((symbol,i)=>({symbol,open:false,matched:false,x:i%memoryCols,y:Math.floor(i/memoryCols),anim:0}));
  function finishNow(outcome,extra={}){if(ended)return;ended=true;finish(Math.floor(score),outcome,extra);}
  function pickCard(index){
    const m=memoryCards[index];if(!m||ended||m.open||m.matched||mismatch>0)return;m.open=true;beep(530,.05);openCards.push(m);
    if(openCards.length===2){moves++;if(openCards[0].symbol===openCards[1].symbol){found++;memoryScore+=125;score=memoryScore;openCards.forEach(x=>x.matched=true);openCards=[];beep(820,.1);if(found===memoryPairs)finishNow('Desenler eşleşti',{moves,pairs:memoryPairs});}else mismatch=.8;}
  }
  let openCards=[];
  canvas.addEventListener('pointerdown',ev=>{
    if(id!=='memory')return;const p=scalePoint(ev),cols=memoryCols,rows=memoryRows,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;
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
    c.save();c.translate(x,y);c.shadowColor='#62eaff';c.shadowBlur=20;
    const flame=c.createLinearGradient(0,10,0,35);flame.addColorStop(0,'#e9ffff');flame.addColorStop(.45,'#57efff');flame.addColorStop(1,'rgba(86,92,255,0)');c.fillStyle=flame;c.beginPath();c.moveTo(-6,11);c.lineTo(0,38+Math.sin(time*24)*4);c.lineTo(6,11);c.fill();
    const hull=c.createLinearGradient(-18,-12,18,17);hull.addColorStop(0,'#a9c7ff');hull.addColorStop(.5,'#55e7f1');hull.addColorStop(1,'#8875ff');c.fillStyle=hull;c.beginPath();c.moveTo(0,-25);c.lineTo(10,-2);c.lineTo(21,13);c.lineTo(7,10);c.lineTo(0,18);c.lineTo(-7,10);c.lineTo(-21,13);c.lineTo(-10,-2);c.closePath();c.fill();
    c.shadowBlur=0;c.fillStyle='#142241';c.beginPath();c.ellipse(0,-4,4.3,10,0,0,TAU);c.fill();c.strokeStyle='rgba(255,255,255,.7)';c.lineWidth=1;c.beginPath();c.moveTo(0,-19);c.lineTo(0,8);c.stroke();c.restore();
  }
  function drawRunner(x,y){
    c.save();c.translate(x,y);const phase=time*13,slidePose=slide>0,leg=Math.sin(phase)*12,arm=Math.sin(phase+Math.PI)*11;
    c.globalAlpha=.34;c.fillStyle='#070b1a';c.beginPath();c.ellipse(0,29,22,6,0,0,TAU);c.fill();c.globalAlpha=1;
    c.lineCap='round';c.lineWidth=7;c.strokeStyle='#b4c7ed';c.beginPath();if(slidePose){c.moveTo(-5,7);c.lineTo(-18,16);c.moveTo(6,8);c.lineTo(17,14);}else{c.moveTo(-5,8);c.lineTo(-9+leg,25);c.moveTo(6,8);c.lineTo(10-leg,25);}c.stroke();
    c.lineWidth=6;c.strokeStyle='#4ce6df';c.beginPath();c.moveTo(-10,-6);c.lineTo(-18+arm,-1);c.moveTo(10,-6);c.lineTo(18-arm,-1);c.stroke();
    const suit=c.createLinearGradient(-13,-20,13,13);suit.addColorStop(0,'#f29be8');suit.addColorStop(.55,'#697df2');suit.addColorStop(1,'#39d3d6');c.shadowColor='#54e9ee';c.shadowBlur=15;c.fillStyle=suit;c.beginPath();c.roundRect(-12,-17,24,30,9);c.fill();
    c.shadowBlur=0;c.fillStyle='#17243e';c.beginPath();c.ellipse(0,-25,10,12,0,0,TAU);c.fill();c.fillStyle='#78f7ef';c.beginPath();c.ellipse(0,-26,7,5,0,0,TAU);c.fill();c.restore();
  }
  function drawCar(x,y,scale=1){
    c.save();c.translate(x,y);c.scale(scale,scale);c.shadowColor='#4bbcff';c.shadowBlur=20;c.fillStyle='#0a1020';
    for(const dx of [-20,20])for(const dy of [-20,18]){c.beginPath();c.roundRect(dx-5,dy-10,10,22,4);c.fill();}
    const paint=c.createLinearGradient(-24,-40,24,36);paint.addColorStop(0,'#83cfff');paint.addColorStop(.28,'#287bd1');paint.addColorStop(.7,'#1552a6');paint.addColorStop(1,'#43e1ea');c.fillStyle=paint;
    c.beginPath();c.moveTo(0,-43);c.quadraticCurveTo(18,-35,20,-17);c.lineTo(25,19);c.quadraticCurveTo(23,35,15,39);c.lineTo(-15,39);c.quadraticCurveTo(-23,35,-25,19);c.lineTo(-20,-17);c.quadraticCurveTo(-18,-35,0,-43);c.fill();
    c.shadowBlur=0;c.fillStyle='rgba(13,25,54,.88)';c.beginPath();c.moveTo(-14,-17);c.quadraticCurveTo(0,-30,14,-17);c.lineTo(11,2);c.lineTo(-11,2);c.closePath();c.fill();c.strokeStyle='rgba(230,250,255,.68)';c.lineWidth=2;c.beginPath();c.moveTo(0,-31);c.lineTo(0,-18);c.moveTo(-16,9);c.lineTo(16,9);c.stroke();
    c.fillStyle='#e8f8ff';c.shadowColor='#a2efff';c.shadowBlur=12;for(const dx of [-8,-3,3,8])c.fillRect(dx-1,-39,3,4);
    c.fillStyle='#ff5b70';c.shadowColor='#ff294d';c.shadowBlur=12;for(const dx of [-12,-4,4,12]){c.beginPath();c.arc(dx,30,3.4,0,TAU);c.fill();}
    c.shadowBlur=0;c.fillStyle='#133b66';c.beginPath();c.moveTo(-21,34);c.lineTo(-18,39);c.lineTo(18,39);c.lineTo(21,34);c.closePath();c.fill();c.restore();
  }
  function draw(){
    background(id);
    if(id==='space'){
      for(const e of foes){c.save();c.translate(e.x,e.y);c.rotate(e.spin);c.shadowColor='#fa69b8';c.shadowBlur=14;c.fillStyle='#9c4d87';c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,r=i%2?e.r*.75:e.r;c.lineTo(Math.cos(a)*r,Math.sin(a)*r);}c.closePath();c.fill();c.restore();}
      c.shadowColor='#80f8ff';c.shadowBlur=14;c.fillStyle='#d6ffff';for(const b of shots)c.fillRect(b.x-2,b.y-11,4,15);c.shadowBlur=0;
      shipDraw(shipX,shipY);c.fillStyle='#ff9fd2';c.font='12px system-ui';c.fillText('2B YEDEK',18,25);
    }else if(id==='runner'){
      const track=c.createLinearGradient(0,h*.5,0,h);track.addColorStop(0,'#292743');track.addColorStop(.55,'#171c32');track.addColorStop(1,'#10162b');c.fillStyle=track;c.beginPath();c.moveTo(w*.23,h);c.lineTo(w*.43,h*.5);c.lineTo(w*.57,h*.5);c.lineTo(w*.78,h);c.closePath();c.fill();
      c.strokeStyle='rgba(97,234,228,.74)';c.lineWidth=2;c.beginPath();c.moveTo(w*.38,h);c.lineTo(w*.47,h*.5);c.moveTo(w*.62,h);c.lineTo(w*.53,h*.5);c.stroke();
      for(const o of obstacles){const z=clamp(1-(o.y/(h*.6)),.12,1);const x=w*.5+(o.lane-lane)*z*w*.2;c.fillStyle=o.type==='crystal'?'#71fff0':'#fa74cf';c.shadowColor=c.fillStyle;c.shadowBlur=15;c.fillRect(x-12*z,o.y,24*z,18*z);c.shadowBlur=0;}
      const py=h*.8-jump*18;drawRunner(w*.5,py);
      c.fillStyle='#f6d9ff';c.font='12px system-ui';c.fillText(Math.floor(runnerDistance)+' m',18,25);
    }else if(id==='drift'){
      const center=w*.5+Math.sin(driftDistance*.009)*w*.11;
      const road=c.createLinearGradient(center-w*.18,h*.52,center+w*.42,h);road.addColorStop(0,'#292844');road.addColorStop(.55,'#171c33');road.addColorStop(1,'#11172d');c.fillStyle=road;c.beginPath();c.moveTo(center-w*.42,h);c.lineTo(center-w*.06,h*.46);c.lineTo(center+w*.06,h*.46);c.lineTo(center+w*.42,h);c.closePath();c.fill();
      c.strokeStyle='rgba(255,110,205,.72)';c.lineWidth=2;c.beginPath();c.moveTo(center-w*.42,h);c.lineTo(center-w*.06,h*.46);c.moveTo(center+w*.42,h);c.lineTo(center+w*.06,h*.46);c.stroke();
      for(let i=0;i<12;i++){const y=h*.5+i*h*.055,p=(y-h*.46)/(h*.54),x=center-w*.27+p*w*.16,dash=2+p*5;c.fillStyle='#74e9e7';c.globalAlpha=.3+p*.5;c.fillRect(x,y,dash,dash*1.8);c.fillRect(w-x,y,dash,dash*1.8);if(i%2===0){c.fillStyle='rgba(255,255,255,.48)';c.fillRect(center-1,y,2,dash*2);}}c.globalAlpha=1;
      for(const o of driftHazards){const y=h*.5+o.z*(h*.49),x=center+o.lane*w*.19;c.fillStyle=o.gate?'#75fff2':'#ff74c8';c.shadowColor=c.fillStyle;c.shadowBlur=17;c.beginPath();c.roundRect(x-20,y-23,40,50,10);c.fill();c.shadowBlur=0;}
      const x=center+driftLane*w*.19;drawCar(x,h*.85,Math.min(w/800,h/450)*.95);
    }else{
      const cols=memoryCols,rows=memoryRows,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;
      for(let i=0;i<memoryCards.length;i++){const m=memoryCards[i],x=left+m.x*(cardW+gap),y=top+m.y*(cardH+gap),open=m.open||m.matched,grad=c.createLinearGradient(x,y,x+cardW,y+cardH);grad.addColorStop(0,open?'rgba(81,237,211,.48)':'rgba(67,88,134,.96)');grad.addColorStop(.55,open?'rgba(37,96,133,.76)':'rgba(20,33,61,.96)');grad.addColorStop(1,open?'rgba(91,83,185,.54)':'rgba(36,27,71,.96)');roundRect(x,y,cardW,cardH,14,grad,m.matched?'#72f3d4':'#788bb3');c.strokeStyle='rgba(221,250,255,.28)';c.beginPath();c.moveTo(x+12,y+10);c.lineTo(x+cardW-12,y+10);c.stroke();c.fillStyle=open?'#d8fff7':'#abc2ee';c.shadowColor=open?'#5df0dd':'#8e80ff';c.shadowBlur=12;c.font='29px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(open?labels[m.symbol]:'✧',x+cardW/2,y+cardH/2);c.shadowBlur=0;c.textAlign='left';}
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
      const speed=Math.min(51,20+runnerDistance/80)*runnerDifficulty;runnerDistance+=dt*speed;runnerSpeed=speed;jump=Math.max(0,jump+vertical*dt);vertical-=17*dt;if(jump===0)vertical=0;slide=Math.max(0,slide-dt);
      if((runnerSpawn-=dt)<=0){const type=Math.random()<.27?'crystal':['barrier','beam','gap','spinner','mover','platform'][Math.floor(Math.random()*6)];obstacles.push({lane:Math.floor(Math.random()*3)-1,y:-25,type,phase:rand(0,TAU)});runnerSpawn=Math.max(.38,(1.12-runnerDistance/2400)/runnerDifficulty);}
      for(const o of obstacles){o.y+=speed*dt*2.8;if(o.type==='mover')o.lane=clamp(o.lane+Math.sin(time*3+o.phase)*dt*.24,-1,1);if(Math.abs(o.y-h*.8)<17&&o.lane===lane&&!o.hit){if(o.type==='crystal'){crystals++;score+=50;o.hit=true;beep(820,.08);}else{const requiresJump=['barrier','gap','spinner','platform'].includes(o.type),safe=requiresJump?jump>1:(o.type==='beam'||o.type==='mover'?slide>.25||jump>1.5:jump>1.5||slide>.25);if(!safe){runnerLives--;o.hit=true;beep(130,.15,'sawtooth');if(runnerLives<=0)finishNow('Parkur bitti',{distance:Math.floor(runnerDistance),crystals});}}}}
      obstacles=obstacles.filter(x=>x.y<h+30&&!x.hit);score=Math.floor(runnerDistance)+crystals*48;
      if(--hudClock<=0){hudClock=.15;hud({Skor:score,Mesafe:Math.floor(runnerDistance)+' m',Kristal:crystals,Can:runnerLives,Hız:Math.round(speed*3.6)+' km/sa'});}
    }else if(id==='memory'){
      updateMemory(dt);score=memoryScore;if(--hudClock<=0){hudClock=.15;hud({Skor:score,Çift:found+' / '+memoryPairs,Hamle:moves,Seri:0,Süre:Math.max(0,memoryTimeLimit-Math.floor(time))+' sn'});}if(time>=memoryTimeLimit&&found<memoryPairs)finishNow('Zamana karşı süre doldu',{moves,pairs:memoryPairs,found});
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
      const cols=memoryCols;if(key==='left')memoryCursor=(memoryCursor-1+memoryCards.length)%memoryCards.length;if(key==='right')memoryCursor=(memoryCursor+1)%memoryCards.length;if(key==='up')memoryCursor=(memoryCursor-cols+memoryCards.length)%memoryCards.length;if(key==='down')memoryCursor=(memoryCursor+cols)%memoryCards.length;if(key==='select'){pickCard(memoryCursor);}
    }else if(id==='drift'){if(key==='left')driftLane=Math.max(-1,driftLane-0.35);if(key==='right')driftLane=Math.min(1,driftLane+0.35);}
  }
  function drawMemoryCursor(){if(id!=='memory')return;const m=memoryCards[memoryCursor];if(!m)return;const cols=memoryCols,rows=memoryRows,cardW=Math.min(91,(w-54)/cols),cardH=Math.min(84,(h-85)/rows),gap=9,totalW=cols*cardW+(cols-1)*gap,totalH=rows*cardH+(rows-1)*gap,left=(w-totalW)/2,top=(h-totalH)/2+17;c.strokeStyle='#fff1a4';c.lineWidth=2;c.strokeRect(left+m.x*(cardW+gap)-3,top+m.y*(cardH+gap)-3,cardW+6,cardH+6);}
  function render(){draw();drawMemoryCursor();}
  return {
    tick,draw:render,press,release(){},
    setQuality(){},
    destroy(){observer.disconnect();canvas.remove();container.replaceChildren();}
  };
}

