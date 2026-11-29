import { createGame3D } from './game3d.js?v=05f2';
import { createFallback } from './fallback.js?v=05f2';

const $ = id => document.getElementById(id);
const STORAGE_KEY = 'nexora.pixelverse.v4';
const PREVIOUS_05D_KEY = 'nexora.pixelverse.v3';
const PREVIOUS_05C_KEY = 'nexora.pixelverse.v2';
const LEGACY_KEY = 'nexora.pixelverse.v1';
const gameModes = {
  space:{easy:'Kolay',normal:'Normal',hard:'Zor'},
  runner:{normal:'Normal',hard:'Zor',extreme:'Extreme'},
  memory:{easy:'Kolay',medium:'Orta',hard:'Uzman',timeattack:'Zamana karşı'},
  drift:{easy:'Kolay',normal:'Normal',hard:'Zor'}
};
const modesFor = gameId => gameModes[gameId] || {};
const modeName = (gameId,value) => modesFor(gameId)[value] || value;
const games = {
  space:{name:'Space Survivor',genre:'UZAY / SAVAŞ',help:'WASD / oklarla manevra yap, boşlukla ateş et, Q ile kaçış manevrası yap. Dalga 2 ve 5’te boss bekliyor.',controls:[['left','←'],['right','→'],['up','↑'],['down','↓'],['fire','ATEŞ'],['dash','KAÇIŞ']]},
  runner:{name:'Neon Runner',genre:'3B / EXTREME PARKUR',help:'← / → ile şerit değiştir, ↑ / boşlukla zıpla, ↓ / X ile kay. Extreme modda güvenli koridoru takip et.',controls:[['left','←'],['right','→'],['jump','ZIPLA'],['slide','KAY']]},
  memory:{name:'Memory Matrix',genre:'3B / HOLOGRAFİK BULMACA',help:'Üç boyutlu hologramları eşleştir. Oklar ve Enter ile klavyeden, dokunarak da oynanır.',controls:[['left','←'],['right','→'],['up','↑'],['down','↓'],['select','SEÇ']]},
  drift:{name:'Skyline Drift',genre:'3B / GECE YARIŞI',help:'Bayside mavisi kurgusal konsept otomobille virajlarda drift yap. Lisansı doğrulanmış Nissan R34 modeli bulunmadığı için araç gerçek GT-R olarak sunulmaz. ↑ gaz, ↓ fren, boşluk drift, Shift nitro.',controls:[['left','←'],['right','→'],['up','GAZ'],['down','FREN'],['drift','DRIFT'],['boost','NİTRO']]}
};
const freshSave = () => ({sound:true,volume:.48,quality:'auto',records:{},distances:{},history:[],results:0,achievements:[],levels:{}});
let save = freshSave();
let legacy = null, previous05c = null, previous05d = null;
try { const d=JSON.parse(localStorage.getItem(PREVIOUS_05D_KEY)); if(d&&typeof d==='object')previous05d=d; } catch {}
try { const d=JSON.parse(localStorage.getItem(PREVIOUS_05C_KEY)); if(d&&typeof d==='object')previous05c=d; } catch {}
try { const d=JSON.parse(localStorage.getItem(STORAGE_KEY)); if(d&&typeof d==='object') save={...freshSave(),...d,records:d.records||{},distances:d.distances||{},history:Array.isArray(d.history)?d.history:[],achievements:Array.isArray(d.achievements)?d.achievements:[],levels:d.levels||{}}; else { const prior=previous05d||previous05c; if(prior){save.sound=prior.sound!==false;save.volume=Number.isFinite(Number(prior.volume))?Number(prior.volume):.48;save.quality=({balanced:'medium',performance:'low'})[prior.quality]||prior.quality||'auto';save.levels=prior.levels||{};} } } catch {}
try { const d=JSON.parse(localStorage.getItem(LEGACY_KEY)); if(d&&typeof d==='object') legacy=d; } catch {}

let id='space', level='normal', game=null, state='idle', generation=0, audio=null, master=null, ambience=null;
let fps=0, frames=0, fpsElapsed=0, lastHud='', inputKeys=new Set();
const play=$('play'), viewport=$('board3d');
const keyMap={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',KeyX:'slide',KeyQ:'dash',ShiftLeft:'boost',ShiftRight:'boost',Enter:'select',Space:'action'};
const touchLabels={left:'←',right:'→',up:'↑',down:'↓',fire:'ATEŞ',dash:'KAÇIŞ',jump:'ZIPLA',slide:'KAY',drift:'DRIFT',boost:'NİTRO',select:'SEÇ'};
let currentSettings={},fallbackMode=false,graphicsDevice=null;

function persist(){
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(save));}
  catch{$('instructions').textContent='Bu tarayıcı yerel kayıtları saklayamadı.';}
}
function announce(text){$('live').textContent='';requestAnimationFrame(()=>{$('live').textContent=text;});}
function safeName(key){
  const gameId=key.split(':')[0];
  return games[gameId]?.name||'Oyun';
}
function updateScores(){
  const list=(items)=>{const ul=document.createElement('ul');for(const item of items){const li=document.createElement('li');if(Array.isArray(item)){const a=document.createElement('span'),b=document.createElement('span');a.textContent=item[0];b.textContent=item[1];li.append(a,b);}else li.textContent=item;ul.append(li);}return ul;};
  const entries=Object.entries(save.records).filter(([k])=>games[k.split(':')[0]]&&k.endsWith(':05e')).map(([key,score])=>{
    const parts=key.split(':');const label=safeName(key)+(parts[1]? ' · '+modeName(parts[0],parts[1]):'')+' · 05E';
    const distance=save.distances[key];return [label,Number(score).toLocaleString('tr-TR')+(distance?' · '+distance+' m':'')];
  });
  entries.sort((a,b)=>a[0].localeCompare(b[0],'tr'));
  $('bests').replaceChildren(entries.length?list(entries):'Bir tur tamamla; rekorun burada kalır.');
  const played=Object.keys(save.records).map(x=>x.split(':')[0]);
  const badges=[
    ['İlk sefer','PIXELVERSE’teki ilk tur',save.results>0],
    ['Dört yörünge','Dört oyunda da bir tur tamamla',['space','runner','memory','drift'].every(x=>played.includes(x))],
    ['Sıfır kayıp','Space Survivor’da 3. dalgaya ulaş',Number(save.records['space:normal:05e']||0)>=1200||Number(save.records['space:hard:05e']||0)>=1200],
    ['Ritim yakala','Neon Runner’da 25 kristal topla',save.history.some(x=>x.id==='runner'&&x.crystals>=25)],
    ['Desen ustası','Memory Matrix Uzman turunu tamamla',Boolean(save.records['memory:hard:05e'])],
    ['Gece pisti','Skyline Drift’te 3 turu bitir',save.history.some(x=>x.id==='drift'&&x.laps>=3)]
  ];
  const earned=badges.filter(x=>x[2]).map(x=>x[0]+' · '+x[1]);
  $('badges').replaceChildren(earned.length?list(earned):'Tur tamamladıkça yeni hedefler açılır.');
  $('history').replaceChildren(save.history.length?list(save.history.slice(0,8).map(r=>[safeName(r.id)+ (r.outcome?' · '+r.outcome:''),Number(r.score||0).toLocaleString('tr-TR')+' · '+new Date(r.date).toLocaleDateString('tr-TR')])):'Tamamlanan turlar burada görünür.');
  const old=[];
  if(previous05d?.records){
    for(const [key,value] of Object.entries(previous05d.records))if(games[key.split(':')[0]])old.push([safeName(key)+(key.includes(':')?' · 05D':''),Number(value).toLocaleString('tr-TR')]);
    const archivedRuns=Array.isArray(previous05d.history)?previous05d.history.length:0;if(archivedRuns)old.push(['05D geçmiş turu',String(archivedRuns)]);
  }
  if(previous05c?.records){
    for(const [key,value] of Object.entries(previous05c.records))if(games[key.split(':')[0]])old.push([safeName(key)+(key.includes(':')?' · 05C':''),Number(value).toLocaleString('tr-TR')]);
    const archivedRuns=Array.isArray(previous05c.history)?previous05c.history.length:0;if(archivedRuns)old.push(['05C geçmiş turu',String(archivedRuns)]);
  }
  if(legacy&&legacy.records){
    for(const [key,value] of Object.entries(legacy.records)){
      if(key==='defense'||key.startsWith('defense:'))continue;
      const label=safeName(key)+(key.includes(':')?' · 05B':'');
      old.push([label,Number(value).toLocaleString('tr-TR')]);
    }
  }
  const oldRuns=Array.isArray(legacy?.history)?legacy.history.filter(x=>x.id!=='defense').length:0;
  if(oldRuns)old.push(['05B geçmiş turu',String(oldRuns)]);
  $('legacy').replaceChildren(old.length?list(old):'Bu tarayıcıda görüntülenecek 05B–05D kaydı yok.');
}
function ensureAudio(){
  if(!save.sound)return;
  try{
    audio??=new AudioContext();
    if(!master){
      master=audio.createGain();master.gain.value=save.volume*.32;master.connect(audio.destination);
      const low=audio.createOscillator(),lowGain=audio.createGain(),filter=audio.createBiquadFilter();
      low.type='triangle';low.frequency.value=55;lowGain.gain.value=.12;filter.type='lowpass';filter.frequency.value=180;
      low.connect(filter).connect(lowGain).connect(master);low.start();
      ambience={osc:low,filter,gain:lowGain};
    }
    if(audio.state==='suspended')void audio.resume().catch(()=>{});
  }catch{}
}
function beep(freq=440,duration=.07,shape='sine'){
  if(!save.sound||!audio||audio.state!=='running'||!master)return;
  try{
    const osc=audio.createOscillator(),gain=audio.createGain();
    osc.type=shape;osc.frequency.setValueAtTime(freq,audio.currentTime);
    gain.gain.setValueAtTime(Math.max(.004,save.volume*.13),audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);
    osc.connect(gain).connect(master);osc.start();osc.stop(audio.currentTime+duration);
  }catch{}
}
function setVolume(value){save.volume=Math.max(0,Math.min(1,Number(value)/100));if(master)master.gain.value=save.sound?save.volume*.32:0;persist();}
function paintSound(){$('sound').textContent=save.sound?'Ses açık':'Ses kapalı';$('sound').setAttribute('aria-pressed',String(save.sound));$('volume').value=Math.round(save.volume*100);if(master)master.gain.value=save.sound?save.volume*.32:0;}
function setAudioMood(value){
  if(!ambience||!audio)return;
  const f=52+Math.max(0,Math.min(1,Number(value)||0))*28;
  ambience.osc.frequency.setTargetAtTime(f,audio.currentTime,.13);
}
function showOverlay(message='',hint=''){
  $('overlay').hidden=state==='running';
  $('status').textContent=message;
  $('overlayHint').textContent=hint;
  $('pause').disabled=!['running','paused'].includes(state);
  $('pause').textContent=state==='paused'?'Devam et':'Duraklat';
  $('start').disabled=['running','paused','loading'].includes(state);
  $('restart').disabled=['idle','loading'].includes(state);
  $('fallbackStart').hidden=state!=='running';
  play.dataset.state=state;
  if(state!=='running')inputKeys.clear();
}
function renderHud(metrics){
  if(typeof metrics==='string'){ $('hud').textContent=metrics;return; }
  const complete={...metrics,FPS:fps||'—'};
  const stamp=JSON.stringify(complete);
  if(stamp===lastHud)return;
  lastHud=stamp;
  const bar=$('hud'),entries=Object.entries(complete);
  if(bar.childElementCount!==entries.length){
    bar.replaceChildren(...entries.map(([label])=>{
      const tile=document.createElement('div'),title=document.createElement('small'),value=document.createElement('strong');
      title.textContent=label;tile.append(title,value);return tile;
    }));
  }
  entries.forEach(([label,value],i)=>{
    const pair=bar.children[i].children;
    if(pair[0].textContent!==label)pair[0].textContent=label;
    if(pair[1].textContent!==String(value))pair[1].textContent=value;
  });
}
function finishRun(score,outcome,details={}){
  if(state!=='running')return;
  state='ended';
  const key=id+':'+level+':05e',old=Number(save.records[key]||0),n=Math.max(0,Math.floor(Number(score)||0));
  save.records[key]=Math.max(old,n);
  if(details.distance!==undefined)save.distances[key]=Math.max(Number(save.distances[key]||0),Math.floor(details.distance));
  save.results=(Number(save.results)||0)+1;
  save.history.unshift({id,level,score:n,outcome:String(outcome||'Tur tamamlandı'),...details,date:new Date().toISOString()});
  save.history=save.history.slice(0,120);
  const done=new Set(save.achievements||[]);done.add('first');if(['space','runner','memory','drift'].every(x=>Object.keys(save.records).some(k=>k.startsWith(x+':'))))done.add('all-games');save.achievements=[...done];
  persist();updateScores();beep(290,.26,'triangle');showOverlay(String(outcome||'Tur tamamlandı')+' · '+n.toLocaleString('tr-TR')+' puan','Yeni tur için yeniden başlat. Rekorun bu cihazda saklandı.');announce(outcome+'; '+n+' puan.');
}
function cleanEngine(){
  if(game){try{game.destroy?.();}catch(error){console.warn('PIXELVERSE kaynak temizliği:',error);}game=null;}
  inputKeys.clear();for(const key of ['model-assets','graphics-profile','renderer','drift-vehicle','r34-model-status'])viewport.removeAttribute('data-'+key);viewport.replaceChildren();
}
function gameSettings(){
  const mobile=matchMedia('(pointer:coarse)').matches||navigator.userAgentData?.mobile===true||navigator.maxTouchPoints>1;
  const requested=save.quality||'auto';
  const memory=Number(navigator.deviceMemory||4),threads=Number(navigator.hardwareConcurrency||4);
  const constrainedRenderer=graphicsDevice?.software===true;
  // Start the drift race with its light profile even on fast devices. The
  // renderer promotes quality only after it observes spare frame-time budget.
  const automatic=id==='drift'?'low':id==='space'?(constrainedRenderer||mobile||memory<=4||threads<=4?'low':memory>=8&&threads>=8?'high':'medium'):(mobile?(memory<=2?'low':'medium'):(memory>=8&&threads>=8?'high':memory<=2||threads<=2?'low':'medium'));
  const quality=requested==='auto'?automatic:({balanced:'medium',performance:'low'})[requested]||requested;
  return {quality,mobile,autoQuality:requested==='auto'};
}
function createOptions(){
  const box=$('options');box.replaceChildren();
  const label=document.createElement('label');label.textContent=id==='memory'?'Bulmaca düzeyi ':'Oyun zorluğu ';
  const select=document.createElement('select');
  const available=modesFor(id);
  for(const [value,name] of Object.entries(available))select.add(new Option(name,value));
  select.value=level;select.onchange=()=>{level=select.value;currentSettings[id]=level;save.levels={...(save.levels||{}),[id]:level};persist();switchGame(id);};
  box.append(label,select);
  select.disabled=['running','paused','loading'].includes(state);
}
function buildTouchControls(){
  const bar=$('touch');bar.replaceChildren();
  for(const [key,label] of games[id].controls){
    const button=document.createElement('button');button.type='button';button.textContent=label;button.setAttribute('aria-label',label);
    const down=ev=>{ev.preventDefault();if(state!=='running')return;button.dataset.active='true';try{button.setPointerCapture(ev.pointerId);}catch{}press(key);};
    const up=()=>{button.dataset.active='false';inputKeys.delete(key);game?.release?.(key);};
    button.addEventListener('pointerdown',down);for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,up);
    button.addEventListener('click',ev=>{if(ev.detail===0&&state==='running'){press(key);setTimeout(()=>{inputKeys.delete(key);game?.release?.(key);},160);}});
    bar.append(button);
  }
}
function switchGame(next){
  generation++;cleanEngine();if(id)currentSettings[id]=level;id=next;const savedLevel=currentSettings[id]||save.levels?.[id];level=modesFor(id)[savedLevel]?savedLevel:(id==='memory'?'medium':'normal');state='idle';fps=0;lastHud='';
  const meta=games[id];
  document.querySelectorAll('[data-game]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.game===id)));
  play.dataset.activeGame=id;
  $('genre').textContent=meta.genre;$('gameTitle').textContent=meta.name;$('instructions').textContent=meta.help;
  $('compat').hidden=true;$('fallbackStart').hidden=true;$('fps').textContent='—';
  $('volume').value=Math.round(save.volume*100);$('quality').value=save.quality||'auto';
  createOptions();buildTouchControls();renderHud({Durum:'Göreve hazır',Zorluk:modeName(id,level)});
  showOverlay('Göreve hazır','Başlat düğmesiyle oyuna gir.');
  announce(meta.name+' seçildi.');
}
let webgl2Support=null;
function isWebGL2Available(){
  if(webgl2Support!==null)return webgl2Support;
  try{
    const c=document.createElement('canvas'),gl=c.getContext('webgl2',{powerPreference:'high-performance',antialias:false,depth:false,stencil:false});webgl2Support=Boolean(gl);
    if(gl){const ext=gl.getExtension('WEBGL_debug_renderer_info'),renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'';graphicsDevice={renderer:String(renderer||''),software:/swiftshader|llvmpipe|software rasterizer|microsoft basic render/i.test(renderer||''),maxTextureSize:gl.getParameter(gl.MAX_TEXTURE_SIZE)};gl.getExtension('WEBGL_lose_context')?.loseContext();}
    else graphicsDevice={renderer:'',software:true,maxTextureSize:0};
    return webgl2Support;
  }catch{webgl2Support=false;graphicsDevice={renderer:'',software:true,maxTextureSize:0};return false;}
}
async function startEngine(useFallback=false){
  const ticket=++generation;cleanEngine();state='loading';$('compat').hidden=true;showOverlay('Sahne hazırlanıyor','Grafik motoru başlatılıyor…');createOptions();
  if(window.__PV_DIAGNOSTICS__&&!window.__pvGamePerf)window.__pvGamePerf={tickSamples:new Float32Array(12000),drawSamples:new Float32Array(12000),tickCursor:0,tickCount:0,drawCursor:0,drawCount:0,simulatedSeconds:0};
  ensureAudio();
  try{
    const webglAvailable=useFallback?false:isWebGL2Available();
    const settings=gameSettings();
    const softwareFallback=!useFallback&&webglAvailable&&graphicsDevice?.software===true&&settings.quality==='low'&&['space','drift'].includes(id);
    const automaticFallback=!useFallback&&!webglAvailable;
    const renderFallback=useFallback||softwareFallback||automaticFallback;
    if(renderFallback){
      $('instructions').textContent=softwareFallback?'Yazılımsal grafik çizimi algılandı; akıcı oyun için hafif görünüm kullanılıyor.':automaticFallback?'WebGL 2 kullanılamıyor; uyumlu yedek oyun görünümü açıldı.':'Hafif yedek oyun görünümü seçildi.';
    }
    const factory=renderFallback?createFallback:createGame3D;
    game=factory({id,level,quality:settings.quality,mobile:settings.mobile,autoQuality:settings.autoQuality,container:viewport,keys:inputKeys,hud:renderHud,finish:finishRun,beep,setAudioMood,notify:text=>{$('instructions').textContent=text;}});
    await game.ready;
    if(ticket!==generation){game?.destroy?.();return;}
    state='running';createOptions();showOverlay();$('fallbackStart').hidden=true;(viewport.querySelector('canvas')||viewport).focus({preventScroll:true});announce(games[id].name+' başladı.');
  }catch(error){
    if(ticket!==generation)return;
    cleanEngine();state='idle';$('compat').hidden=false;
    const message=useFallback?'2B yedek sahne açılamadı.':'WebGL 2 açılamadı; tarayıcı grafik desteğini kontrol et veya 2B yedek sürümü seç.';
    showOverlay('Sahne açılamadı',message);console.warn('PIXELVERSE başlatma hatası:',error);
  }
}
function press(key){
  let action=key;
  if(key==='action')action=id==='space'?'fire':id==='runner'?'jump':id==='memory'?'select':'drift';
  inputKeys.add(action);game?.press?.(action);if(action==='fire')game?.release?.('fire');
}
function togglePause(){
  if(state==='running'){state='paused';showOverlay('Oyun duraklatıldı','P veya Devam et ile sürdür.');}
  else if(state==='paused'){state='running';ensureAudio();showOverlay();(viewport.querySelector('canvas')||viewport).focus({preventScroll:true});announce('Oyun sürdürüldü.');}
}
function keyDown(ev){
  if(ev.code==='Escape'||ev.code==='KeyP'){if(!ev.repeat)togglePause();return;}
  const key=keyMap[ev.code];if(state!=='running'||!key||ev.target.closest('select,input,button,a'))return;
  ev.preventDefault();
  let action=key;if(key==='action')action=id==='space'?'fire':id==='runner'?'jump':id==='memory'?'select':'drift';
  inputKeys.add(action);
  if(!ev.repeat||['left','right','up','down','select','jump','slide','boost'].includes(action))game?.press?.(action);
}
function keyUp(ev){
  const key=keyMap[ev.code];if(!key)return;
  const action=key==='action'?id==='space'?'fire':id==='runner'?'jump':id==='memory'?'select':'drift':key;
  inputKeys.delete(action);game?.release?.(action);
}
document.addEventListener('keydown',keyDown);
document.addEventListener('keyup',keyUp);
window.addEventListener('blur',()=>{inputKeys.clear();for(const key of ['drift','boost','fire'])game?.release?.(key);});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='running')togglePause();});
for(const button of document.querySelectorAll('[data-game]'))button.addEventListener('click',()=>switchGame(button.dataset.game));
$('start').addEventListener('click',()=>startEngine(fallbackMode));
$('restart').addEventListener('click',()=>startEngine(fallbackMode));
$('fallbackStart').addEventListener('click',()=>{fallbackMode=true;startEngine(true);});
$('fallbackStart2').addEventListener('click',()=>{fallbackMode=true;startEngine(true);});
$('pause').addEventListener('click',togglePause);
$('sound').addEventListener('click',()=>{save.sound=!save.sound;ensureAudio();paintSound();persist();if(save.sound)beep(660,.1);});
$('volume').addEventListener('input',ev=>setVolume(ev.target.value));
$('quality').addEventListener('change',ev=>{save.quality=ev.target.value;persist();const settings=gameSettings();game?.setQuality?.(settings.quality);announce('Grafik ayarı uygulandı: '+ev.target.options[ev.target.selectedIndex].text+'.');});
$('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await play.requestFullscreen();}catch{$('instructions').textContent='Tam ekran bu tarayıcıda kullanılamıyor.';}});
document.addEventListener('fullscreenchange',()=>{$('fullscreen').textContent=document.fullscreenElement?'Tam ekrandan çık':'Tam ekran';});
let last=performance.now(),simulationDebt=0;
function frame(now){
  const frameSeconds=Math.max(0,(now-last)/1000);last=now;
  const measureGame=id==='space'||id==='drift';
  const measuring=state==='running'||(!measureGame&&game);
  if(measuring){fpsElapsed+=frameSeconds;frames++;if(fpsElapsed>=.55){fps=Math.round(frames/fpsElapsed);frames=0;fpsElapsed=0;$('fps').textContent=String(fps);}}
  else if(measureGame){fps=0;frames=0;fpsElapsed=0;$('fps').textContent='—';}
  simulationDebt+=Math.min(frameSeconds,1);
  let steps=0;
  while(state==='running'&&simulationDebt>0&&steps<25){const dt=Math.min(.04,simulationDebt),perf=window.__PV_DIAGNOSTICS__?window.__pvGamePerf:null,started=perf?performance.now():0;game?.tick(dt);if(perf){perf.simulatedSeconds+=dt;perf.tickSamples[perf.tickCursor]=performance.now()-started;perf.tickCursor=(perf.tickCursor+1)%perf.tickSamples.length;perf.tickCount=Math.min(perf.tickSamples.length,perf.tickCount+1);}simulationDebt-=dt;steps++;}
  if(state!=='running')simulationDebt=0;
  const drawWhenPaused=!measureGame&&game;
  if((state==='running'||drawWhenPaused)&&window.__PV_DIAGNOSTICS__&&game){const perf=window.__pvGamePerf,started=performance.now();game.draw?.();perf.drawSamples[perf.drawCursor]=performance.now()-started;perf.drawCursor=(perf.drawCursor+1)%perf.drawSamples.length;perf.drawCount=Math.min(perf.drawSamples.length,perf.drawCount+1);}else if(state==='running'||drawWhenPaused)game?.draw?.();
  requestAnimationFrame(frame);
}
paintSound();updateScores();switchGame(id);requestAnimationFrame(frame);


