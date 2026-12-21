const $=s=>document.querySelector(s),board=$('main'),ui=$('#screen'),esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const av=(i,mark='')=>'<span class="avatar" style="background-position:'+(1+49*(i%3))+'% '+(1+49*Math.floor(i/3))+'%">'+mark+'</span>'
let scale
onresize=()=>{
 if(!innerWidth||!innerHeight)return
 scale=Math.min(innerWidth/1600,innerHeight/900)
 const w=innerWidth/scale,h=innerHeight/scale
 board.style.setProperty('--stage-w',w+'px')
 board.style.setProperty('--inset-y',Math.max(0,(h-900)/2)+'px')
 Object.assign(board.style,{width:w+'px',height:h+'px',transform:'translate(-50%,-50%) scale('+scale+')'})
}
onresize()
$('#marks').innerHTML=Array.from({length:36},(_,i)=>'<text text-anchor="middle" fill="#bc8bea" stroke="none" font-size="25" transform="rotate('+i*10+')" y="-302">'+'ᚠᛞᛇᚱᚷᛟᚨᛗᛋ'[i%9]+'</text>').join('')

const isLocalPort=()=>location.port==='18746'
const profileKeyStore='krut.profileKey',tabKeyStore='krut.tabKey'
const invited=location.hash.slice(1),store='seat.'+location.pathname+location.search
let key=isLocalPort()?(sessionStorage.getItem(tabKeyStore)||null):(localStorage.getItem(profileKeyStore)||null)
let hubData=null,viewMode='hub',activeRoomId=sessionStorage.getItem('krut.roomId')||null
let room,g,p,db,busy=false,photo=Number(localStorage.getItem('photo')||0),notice,exp=false,first=1
const src=c=>'Карты/'+db.files[c],pic=(c,attrs='')=>'<img data-id="'+c+'" src="'+src(c)+'" '+attrs+'>'
function button(t,js,cls='',off=false){return '<button class="'+cls+'" '+(off?'disabled':'')+' onclick="'+js+'">'+t+'</button>'}

// === Preferences ===
const getPref=(k,d)=>localStorage.getItem(k)??d
const setPref=(k,v)=>localStorage.setItem(k,String(v))
const animMode=()=>getPref('krut.anim','normal')
const animFactor=()=>matchMedia('(prefers-reduced-motion: reduce)').matches||animMode()==='off'?0:animMode()==='fast'?0.52:1
const zoomSizePx=()=>({s:380,m:470,l:575})[getPref('krut.zoomSize','m')]||470
const isMuted=()=>getPref('krut.muted','0')==='1'
const volVal=k=>Math.max(0,Math.min(100,Number(getPref('krut.vol.'+k,{sfx:60,alert:70}[k]??0))))/100
function syncMotionClass(){document.body.classList.toggle('fx-off',animFactor()===0)}
syncMotionClass()

// === Procedural Web Audio Engine (SFX & Notifications only) ===
const AudioFX=(()=>{
 let ctx=null,master=null,sfxGain=null,alertGain=null,noiseBuf=null
 function ensure(){
  if(ctx)return ctx
  const AC=window.AudioContext||window.webkitAudioContext
  if(!AC)return null
  try{
   ctx=new AC()
   master=ctx.createGain();master.connect(ctx.destination)
   sfxGain=ctx.createGain();sfxGain.connect(master)
   alertGain=ctx.createGain();alertGain.connect(master)
   const len=ctx.sampleRate*2;noiseBuf=ctx.createBuffer(1,len,ctx.sampleRate)
   const d=noiseBuf.getChannelData(0);let last=0
   for(let i=0;i<len;i++){const w=Math.random()*2-1;last=(last+0.025*w)/1.025;d[i]=last*2.8}
   applyLevels()
  }catch{return null}
  return ctx
 }
 function applyLevels(){
  if(!ctx)return
  const t=ctx.currentTime,m=isMuted()?0:1
  master.gain.setTargetAtTime(m,t,0.06)
  sfxGain.gain.setTargetAtTime(volVal('sfx')*0.55,t,0.05)
  alertGain.gain.setTargetAtTime(volVal('alert')*0.62,t,0.05)
 }
 // https://www.myinstants.com/en/instant/man-screaming-aaaah-32768/
 let clip=null,voice=null,pending=false
 function prepareHit(){
  if(!clip&&ctx){
   const data=Uint8Array.from(atob($('#damage-clip').textContent),c=>c.charCodeAt(0))
   clip=ctx.decodeAudioData(data.buffer).catch(()=>null)
  }
  return clip
 }
 async function scream(){
  if(!ctx||ctx.state!=='running'||voice||pending||isMuted()||!volVal('sfx')||!enabled('scream'))return
  pending=true
  const buffer=await prepareHit()
  pending=false
  if(isMuted()||!enabled('scream')||!volVal('sfx'))return
  if(!buffer){play('hit');return}
  const src=ctx.createBufferSource(),gain=ctx.createGain()
  gain.gain.value=.78
  src.buffer=buffer;src.connect(gain);gain.connect(sfxGain)
  voice=src
  src.onended=()=>{voice=null;gain.disconnect()}
  src.start()
 }
 function unlock(){
  const c=ensure();if(!c)return
  prepareHit()
  if(c.state==='suspended')c.resume().catch(()=>{})
  applyLevels()
 }
 function tone(freq,dur,type='sine',gain=0.25,bus=sfxGain,delay=0,endFreq=0){
  if(!ctx||!bus||isMuted()||ctx.state!=='running')return
  const t=ctx.currentTime+delay,o=ctx.createOscillator(),gn=ctx.createGain()
  o.type=type;o.frequency.setValueAtTime(freq,t)
  if(endFreq)o.frequency.exponentialRampToValueAtTime(Math.max(20,endFreq),t+dur)
  gn.gain.setValueAtTime(0.0001,t)
  gn.gain.linearRampToValueAtTime(gain,t+Math.min(0.025,dur*0.2))
  gn.gain.exponentialRampToValueAtTime(0.0001,t+dur)
  o.connect(gn);gn.connect(bus);o.start(t);o.stop(t+dur+0.03)
 }
 function noise(dur,freq,gain=0.25,q=1.2,delay=0,bus=sfxGain){
  if(!ctx||!noiseBuf||!bus||isMuted()||ctx.state!=='running')return
  const t=ctx.currentTime+delay,s=ctx.createBufferSource();s.buffer=noiseBuf
  const f=ctx.createBiquadFilter();f.type='bandpass';f.frequency.setValueAtTime(freq,t);f.Q.value=q
  const gn=ctx.createGain();gn.gain.setValueAtTime(0.0001,t)
  gn.gain.linearRampToValueAtTime(gain,t+0.015)
  gn.gain.exponentialRampToValueAtTime(0.0001,t+dur)
  s.connect(f);f.connect(gn);gn.connect(bus);s.start(t);s.stop(t+dur+0.03)
 }
 function play(name){
  if(isMuted()||!ctx||ctx.state!=='running')return
  switch(name){
   case 'card': noise(0.11,1800,0.28,1.1);tone(240,0.06,'triangle',0.04,sfxGain,0,150);break
   case 'buy': tone(587.3,0.16,'triangle',0.22);tone(880,0.26,'sine',0.2,sfxGain,0.065);break
   case 'legend': tone(392,0.45,'triangle',0.22);tone(493.88,0.5,'triangle',0.2,sfxGain,0.07);tone(587.33,0.55,'sine',0.22,sfxGain,0.14);tone(784,0.8,'sine',0.24,sfxGain,0.22);break
   case 'attack': noise(0.24,900,0.42,0.8);tone(360,0.22,'sawtooth',0.16,sfxGain,0,90);break
   case 'hit': tone(140,0.2,'triangle',0.42,sfxGain,0,46);noise(0.14,420,0.34,0.9);break
   case 'heal': tone(392,0.22,'sine',0.18);tone(523.25,0.26,'sine',0.2,sfxGain,0.07);tone(659.25,0.32,'sine',0.18,sfxGain,0.14);break
   case 'shield': tone(620,0.18,'triangle',0.22,sfxGain,0,980);tone(930,0.32,'sine',0.18,sfxGain,0.04,1160);break
   case 'reflect': tone(760,0.16,'sawtooth',0.12,sfxGain,0,1280);tone(520,0.25,'triangle',0.22,sfxGain,0.08,340);break
   case 'death': tone(185,0.55,'sawtooth',0.2,sfxGain,0,58);tone(110,0.65,'triangle',0.26,sfxGain,0.06,42);noise(0.35,280,0.3,0.7,0.04);break
   case 'mayhem': tone(98,0.55,'sawtooth',0.26,sfxGain,0,48);tone(146.83,0.45,'square',0.1,sfxGain,0.03,65);noise(0.45,320,0.42,0.7);break
   case 'dice': for(let i=0;i<5;i++)noise(0.055,1100+i*160,0.24,3.2,i*0.055);tone(320,0.06,'triangle',0.1,sfxGain,0.3,420);break
   case 'turn': tone(392,0.35,'triangle',0.32,alertGain);tone(587.33,0.5,'sine',0.36,alertGain,0.17);break
   case 'defense': for(const dt of [0,0.17])tone(880,0.19,'triangle',0.32,alertGain,dt,660);tone(440,0.42,'sine',0.34,alertGain,0.34);break
   case 'alert': tone(523.25,0.15,'triangle',0.28,alertGain);tone(440,0.15,'triangle',0.24,alertGain,0.13);tone(659.25,0.28,'sine',0.26,alertGain,0.26);break
   case 'finalTurn':
    for(const [hz,dt] of [[659,.3],[494,.54],[330,.8]])tone(hz,.68,'triangle',.38,alertGain,dt)
    break
   case 'win': for(const [f,d] of [[392,0],[523.25,0.11],[659.25,0.22],[783.99,0.34],[1046.5,0.48]])tone(f,0.6,'triangle',0.2,sfxGain,d);break
   case 'click': tone(520,0.045,'triangle',0.09);break
  }
 }
 function notify(name){
  if(isMuted()||volVal('alert')===0||!ctx)return
  applyLevels()
  if(ctx.state==='running')play(name)
  else if(ctx.state==='suspended'){
   const until=performance.now()+1400
   ctx.resume().then(()=>{if(performance.now()<until)play(name)}).catch(()=>{})
  }
 }
 return {unlock,play,applyLevels,notify,scream}
})()
document.addEventListener('pointerdown',()=>AudioFX.unlock(),{passive:true})
document.addEventListener('keydown',()=>AudioFX.unlock(),{passive:true})
function toggleMute(){setPref('krut.muted',isMuted()?'0':'1');AudioFX.unlock();AudioFX.applyLevels();const b=$('#soundBtn');if(b){b.classList.toggle('muted',isMuted());b.title=b.ariaLabel=isMuted()?'Включить звук':'Выключить звук';b.innerHTML=icon(isMuted()?'mute':'sound')}if(!$('#shade').hidden&&$('article h2')?.textContent==='Партия')settings()}
function setVol(k,v){setPref('krut.vol.'+k,v);AudioFX.unlock();AudioFX.applyLevels();const el=$('#val-'+k);if(el)el.textContent=v+'%'}
function setAnim(m){setPref('krut.anim',m);syncMotionClass();if(m==='off'){stopParticles();hideReveal();hideDice()}else if(ui.hidden)paintSky();if(!$('#shade').hidden&&$('article h2')?.textContent==='Партия')settings()}
function setZoomSize(sz){setPref('krut.zoomSize',sz);if(!$('#shade').hidden&&$('article h2')?.textContent==='Партия')settings()}

// === Tab Notification Blinking ===
const baseTitle=document.title
let titleTimer=null,titleAlt=''
function alertControls(){
 return '<div class="seg" style="margin-top:12px">'+[['turn','Ход'],['defense','Защита'],['alert','Выбор']].map(([k,t])=>button(t,'testNotice(&quot;'+k+'&quot;)')).join('')+'</div><small style="display:block;margin-top:8px">Нажми для проверки. При 0% сигналы отключены.</small>'
}
function testNotice(name){
 if(isMuted()||!volVal('alert'))return toast('Включи звук и увеличь громкость уведомлений')
 AudioFX.unlock();AudioFX.notify(name)
}
let noticeKey='',turnKey='',noticeTitle=''
function actionNotice(){
 if(!g||g.phase==='end'){
  noticeKey=turnKey=noticeTitle=''
  clearInterval(titleTimer);document.title=baseTitle
  return
 }
 if(room.paused||room.offline.length){
  noticeTitle='';clearInterval(titleTimer);document.title=baseTitle;return
 }
 const prefix=g.startedAt+'-'+p.i+'-'+g.round+'-',d=g.decision||g.defense
 let id='',sound='alert',message=''
 if(g.phase==='pick'&&!p.fam){id='pick';message='Выбери фамильяра'}
 else if(g.drafting&&g.turn===p.i&&!p.gang){id='gang';message='Выбери банду'}
 else if(d?.to===p.i){
  const guard=d.meta?.kind==='defense'||d.kind==='defense'||d===g.defense
  id='decision-'+(d.batch??d.step??decisionStamp(d))
  sound=guard?'defense':'alert';message=guard?'Тебя атакуют!':'Нужен твой ответ'
 }else if(!d&&!g.drafting&&g.phase==='play'&&g.turn===p.i){
  if(g.choice){id='discard-'+g.choice;message='Выбери карту для сброса'}
  else if(!g.between){id='turn';sound='turn';message='Твой ход!'}
 }
 const next=id?prefix+id:''
 if(next===noticeKey&&noticeTitle)return
 const changed=next!==noticeKey
 noticeKey=next
 clearInterval(titleTimer);document.title=baseTitle;noticeTitle=''
 if(!next)return
 noticeTitle=message+' — Крутагидон'
 flashTitle(noticeTitle)
 if(changed&&(id!=='turn'||turnKey!==prefix))AudioFX.notify(sound)
 if(id==='turn')turnKey=prefix
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&noticeTitle)flashTitle(noticeTitle)})
function flashTitle(msg){
 if(!document.hidden)return
 clearInterval(titleTimer);titleAlt=msg;document.title=msg;let flip=true
 titleTimer=setInterval(()=>{document.title=flip?baseTitle:titleAlt;flip=!flip},950)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){clearInterval(titleTimer);titleTimer=null;document.title=baseTitle}})

// === Panels, Drawers & Zoom ===
let collapsedDecisionKey=null,resTab='overview',pingMs=null
// Keep the actual reading surface, including its scroll position, focus and inputs.
let reading=null,readingUpdated=false
const readingOpen=()=>!!reading||($('#shade').hidden&&!!$('#zoom').onclick)
function readingStatus(){
 const note=$('#reading-note')
 if(!readingUpdated||!readingOpen()||!g){note.hidden=true;return}
 const d=g.decision||g.defense
 const pause=room.paused||room.offline.length
 const reply=d?.to===p.i
 const myTurn=!d&&g.turn===p.i
 const label=g.phase==='end'?'К итогам партии':pause?'Пауза · к столу':reply?(d.meta?.kind==='defense'||d===g.defense?'Выбрать защиту':'Нужен твой ответ'):myTurn?'Твой ход · к столу':eventQueue.length?'Посмотреть события':'К столу'
 note.hidden=false
 note.classList.toggle('urgent',!!(reply||myTurn||pause||g.phase==='end'))
 $('#reading-back').textContent=label
 const refresh=$('#reading-refresh')
 refresh.textContent=reading?.journal?'↑ К новым событиям · '+reading.journal.unread:'Обновить данные'
 refresh.hidden=!reading?.refresh||!(reading.journal?reading.journal.unread:reading.stale)||g.phase!=='play'||!!$('#zoom').onclick
}
function refreshReading(){
 const refresh=reading?.refresh
 if(refresh&&g.phase==='play'){
  refresh()
 }
}
function resumeTableAfterReading(){
 if(!readingUpdated)return
 if(readingOpen()){readingStatus();return}
 readingUpdated=false
 $('#reading-note').hidden=true
 queueMicrotask(()=>{
  if(readingOpen()||!$('#shade').hidden)return
  readEvent()
  if(g?.phase!=='play')return
  if(room.paused||room.offline.length)showPause()
  else promptAction(true)
 })
}
function closePanel(){
 $('.local-replay')?.remove()
 editor=false;reading=null
 $('article').onscroll=null
 $('#shade').hidden=true;$('#shade').classList.remove('drawer-mode');hideDetail()
}
function panel(t,body,cls='',refresh=null){
 const pending=readingUpdated
 readingUpdated=false
 closePanel()
 reading=g?.phase==='play'&&refresh!==false?{refresh}:null
 readingUpdated=!!reading&&pending
 readingStatus()
 if(cls.includes('drawer'))$('#shade').classList.add('drawer-mode')
 if(cls.includes('defense-box')||body.includes('decisions'))hideReveal()
 const closer=cls.includes('defense-box')?'collapseDecision()':'closePanel()'
 $('#shade').hidden=false;$('article').className=cls;$('article').innerHTML=button('×',closer,'close')+'<h2>'+t+'</h2>'+body;$('article').scrollTop=0
}
function collapseDecision(){
 if(g?.decision)collapsedDecisionKey=decisionStamp(g.decision)
 closePanel()
 drawTable()
}
function decisionStamp(d){return d?(d.batch||d.step||room?.rev||'')+'|'+d.to+'|'+(d.source||'')+'|'+d.title:''}
function toast(msg){clearTimeout(notice);$('#toast').textContent=msg;notice=setTimeout(()=>$('#toast').textContent='',4000)}
document.onkeydown=e=>{
 if($('.local-replay')){if(e.key==='Escape')$('.local-replay').remove();return}
 if(document.querySelector('#eventReader[open]'))return
 if(e.key==='Escape'){
  if($('#zoom').onclick)hideDetail()
  else if(!$('#reveal').hidden)hideReveal()
  else if(!$('#shade').hidden)closePanel()
  else cancelAim()
 }
 if(e.ctrlKey&&e.code==='Enter'&&!e.repeat&&ui.hidden&&$('#shade').hidden&&!$('#zoom').onclick&&g?.phase==='play'){e.preventDefault();endTurn()}
 if(e.code==='Space'&&!e.repeat&&ui.hidden&&$('#shade').hidden&&!$('#zoom').onclick&&!e.target.matches('input,textarea,select,button:focus-visible')){e.preventDefault();allSigns()}
}
const cardAt=el=>el.closest('img[data-id]')||el.closest('[data-card]')||el.closest('button')?.querySelector('img[data-id]')
board.oncontextmenu=e=>{
 if(targeting&&$('#shade').hidden){e.preventDefault();cancelAim();return}
 e.preventDefault();const el=cardAt(e.target),cid=el?.dataset?.id||el?.dataset?.card
 if($('#zoom').onclick)hideDetail()
 else if(e.target.dataset.trait){peek(null,e.target.src)}
 else if(cid)peek(+cid)
 else if(!$('#shade').hidden)closePanel()
 else cancelAim()
}
let zoomDelay;board.onmouseover=e=>{
 clearTimeout(zoomDelay);const hover=e.target
 zoomDelay=setTimeout(()=>{
  if(getPref('krut.zoom','on')==='off'||!hover.isConnected||!hover.matches(':hover'))return
  if(dragging||$('#zoom').onclick)return
  const el=hover.closest('img[data-trait]')||cardAt(e.target);if(!el)return
  const cid=el.dataset.trait||el.dataset.id||el.dataset.card;if(!cid)return
  if(el.tagName==='IMG'&&el.height>310)return
  const imgSrc=el.tagName==='IMG'?el.src:src(+cid),zh=zoomSizePx(),zw=Math.round(zh*(el.dataset.trait?el.naturalWidth/(el.naturalHeight||1):0.705))
  const r=el.getBoundingClientRect(),b=board.getBoundingClientRect(),z=$('#zoom')
  z.src=imgSrc
  const leftSide=r.left<innerWidth/2
  const posLeft=leftSide?(r.right-b.left)/scale+16:(r.left-b.left)/scale-zw-16
  Object.assign(z.style,{display:'block',height:zh+'px',top:Math.max(14,Math.min(board.clientHeight-zh-14,((r.top+r.bottom)/2-b.top)/scale-zh/2))+'px',left:Math.max(12,Math.min(board.clientWidth-zw-12,posLeft))+'px'})
 },Number(getPref('arena.delay','270')))
}
board.onmouseout=()=>{if(!$('#zoom').onclick){clearTimeout(zoomDelay);$('#zoom').style.display='none'}}

function page(t,html){deathQueue=[];deathCard?.remove();deathCard=null;lastPower=null;lastLegend=null;lastMarket=[];previousHealth=null;shownTurn=null;targeting=null;seenFx=null;hideReveal();hideDice();stopParticles();ui.hidden=false;ui.innerHTML='<header><div class="logo">Крутагидон</div><small>'+t+'　•　Альфа</small></header>'+html}
async function request(action,fields={}){
 const t0=performance.now()
 const payload={action,...fields}
 if(key)payload.key=key
 if(activeRoomId&&!payload.roomId&&action!=='hub'&&action!=='register'&&action!=='setProfile'&&action!=='createRoom'&&action!=='joinRoom')payload.roomId=activeRoomId
 if(room?.rev!=null&&payload.rev==null&&action!=='hub'&&action!=='register'&&action!=='setProfile'&&action!=='createRoom'&&action!=='joinRoom')payload.rev=room.rev
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(6000)})
 const x=await r.json();if(!room?.local)pingMs=Math.round(performance.now()-t0)
 if(x.error)throw Error(x.error);return x
}
let lost=false,selected=photo,currentInvite=invited,copyValue='',mode='',draft,editor=false
const statusBar=$('#network')
function banner(t){statusBar.textContent=t;statusBar.hidden=!t}
function saveKey(k){
 key=k
 if(isLocalPort())sessionStorage.setItem(tabKeyStore,k)
 else localStorage.setItem(profileKeyStore,k)
}
function setActiveRoom(id){
 activeRoomId=id||null
 if(id)sessionStorage.setItem('krut.roomId',id)
 else sessionStorage.removeItem('krut.roomId')
}
function remember(){
 if(key)saveKey(key)
 if(activeRoomId)sessionStorage.setItem('krut.roomId',activeRoomId)
}
function invalid(t){
 room=null;closePanel();page('Ошибка','<div class="box intro"><h2>Не удалось подключиться</h2><p>'+esc(t)+'</p><div class="options">'+button('В главное меню','goHub()','primary')+'</div></div>')
}
const diffLabel=d=>({easy:'Простой',normal:'Нормальный',hard:'Сложный'})[d]||'Нормальный'
const diffClass=d=>({easy:'diff-easy',normal:'diff-normal',hard:'diff-hard'})[d]||'diff-normal'
const diffNext=d=>({easy:'normal',normal:'hard',hard:'easy'})[d]||'normal'
const serverUrl=()=>hubData?.origin||room?.invite||location.origin+'/'
function copyServerUrl(){
 const url=serverUrl()
 if(navigator.clipboard?.writeText){
  navigator.clipboard.writeText(url).then(()=>toast('Адрес сервера скопирован: '+url)).catch(()=>fallbackCopy(url))
 }else fallbackCopy(url)
}
function fallbackCopy(val){
 const ta=document.createElement('textarea');ta.value=val;document.body.append(ta);ta.select();document.execCommand('copy');ta.remove();toast('Скопировано: '+val)
}
async function refreshHub(silent=false){
 if(busy&&silent)return
 if(!silent)busy=true
 try{
  const x=await request('hub')
  hubData=x;banner('');lost=false
  if(x.needsProfile){viewMode='welcome';renderWelcome();return}
  if(viewMode==='hub')renderHub()
  else if(viewMode==='welcome'){viewMode='hub';renderHub()}
 }catch(e){
  if(e.name==='TypeError'||e.name==='TimeoutError'){lost=true;banner('Нет связи с сервером. Повторяем подключение…')}
  else if(!silent)toast(e.message)
 }finally{if(!silent)busy=false}
}
function renderWelcome(){
 selected=photo
 const defName=localStorage.getItem('name')||(isLocalPort()?'Игрок':'Колдун')
 page(hubData?.local?'Локальный тест':'Radmin VPN','<div class="entry"><div class="art"><div class="logo">Крутагидон</div><p>Локальный сервер · Главное меню, комнаты, боты и каталог карт</p></div><div class="signup"><h1>Добро пожаловать</h1><p>Настрой свой профиль. Имя и портрет сохраняются на сервере вместе со статистикой побед.</p>'+avatarForm(defName,'saveWelcomeProfile()','Войти в меню →')+'</div></div>')
 $('#nick').select();$('#nick').onkeydown=e=>{if(e.key==='Enter')saveWelcomeProfile()}
}
async function saveWelcomeProfile(){
 const name=$('#nick')?.value.trim();if(!name){$('#nick')?.focus();return toast('Введи имя игрока')}
 photo=selected;localStorage.setItem('name',name);localStorage.setItem('photo',photo)
 try{
  hubData=await request('setProfile',{name,avatar:photo})
  closePanel();viewMode='hub';renderHub()
 }catch(e){toast(e.message)}
}
function editHubProfile(){
 const prof=hubData?.profile||{name:localStorage.getItem('name')||'Колдун',avatar:photo}
 selected=prof.avatar|0
 panel('Профиль игрока',avatarForm(prof.name,'saveHubProfile()','Сохранить профиль'))
 $('#nick').select();$('#nick').onkeydown=e=>{if(e.key==='Enter')saveHubProfile()}
}
async function saveHubProfile(){
 const name=$('#nick')?.value.trim();if(!name){$('#nick')?.focus();return toast('Введи имя игрока')}
 photo=selected;localStorage.setItem('name',name);localStorage.setItem('photo',photo)
 try{
  hubData=await request('setProfile',{name,avatar:photo})
  closePanel();toast('Профиль сохранён');if(viewMode==='hub')renderHub()
 }catch(e){toast(e.message)}
}
function renderHub(){
 if(!hubData)return
 const prof=hubData.profile,st=prof?.stats||{}
 const games=st.games||0,wins=st.wins||0,wr=games?Math.round((wins/games)*100):0
 const avg=games?Math.round((st.totalPoints||0)/games):0
 const best=st.bestPoints==null?'—':st.bestPoints
 const bg=st.botGames||{},bw=st.botWins||{}
 const myRoom=hubData.myRoomId?hubData.rooms.find(r=>r.id===hubData.myRoomId):null
 const returnBanner=myRoom?'<div class="hub-return"><div><strong>'+(myRoom.status==='play'?'У тебя идёт партия':'Ты в лобби')+' · '+esc(myRoom.title)+'</strong><small>'+myRoom.users.length+'/5 игроков · '+(myRoom.dlc?'Братство конца':'Базовая игра')+(myRoom.round?' · ход '+myRoom.round:'')+'</small></div><div class="flex">'+button(myRoom.status==='play'?'Вернуться за стол →':'Открыть лобби →','enterRoom(&quot;'+myRoom.id+'&quot;)','primary')+'</div></div>':''
 const roomsHtml=hubData.rooms.length?hubData.rooms.map(r=>{
  const stBadge=r.status==='lobby'?'<span class="badge badge-lobby">Лобби</span>':r.status==='play'?'<span class="badge badge-play">Идёт игра</span>':'<span class="badge badge-end">Завершена</span>'
  const setBadge=r.dlc?'<span class="badge badge-dlc">Братство конца</span>':'<span class="badge badge-base">База</span>'
  const avs='<div class="room-avatars">'+r.users.map(u=>av(u.avatar)).join('')+'</div>'
  const names=r.users.map(u=>esc(u.name)+(u.isBot?' <span class="'+diffClass(u.difficulty)+'">'+diffLabel(u.difficulty)+'</span>':'')).join(', ')
  let act=''
  if(r.isMember)act=button(r.status==='play'?'Вернуться →':r.status==='end'?'Итоги':'В лобби →','enterRoom(&quot;'+r.id+'&quot;)','primary')
  else if(r.canJoin)act=button('Войти','joinRoom(&quot;'+r.id+'&quot;)','primary')
  else act='<span class="chip">'+(r.status==='play'?'Без наблюдателя':r.status==='end'?'Окончена':'Нет мест')+'</span>'
  return '<div class="room-row '+(r.isMember?'mine':'')+'"><div class="room-info"><div class="room-title">'+esc(r.title)+' '+stBadge+' '+setBadge+'</div><div class="room-sub">'+avs+'<span>'+r.users.length+'/5 · '+names+'</span></div></div><div>'+act+'</div></div>'
 }).join(''):'<div class="rooms-empty">Пока нет активных комнат.<br>Создай лобби для друзей или запусти игру с ботами!</div>'
 const statsHtml='<div class="stat-grid">'+
  '<div class="stat-tile"><b>'+games+'</b><span>Сыграно партий</span></div>'+
  '<div class="stat-tile"><b>'+wins+'</b><span>Побед ('+wr+'%)</span></div>'+
  '<div class="stat-tile"><b>'+best+'</b><span>Рекорд ПО</span></div>'+
  '<div class="stat-tile"><b>'+avg+'</b><span>Среднее ПО</span></div>'+
  '<div class="stat-tile"><b>'+(st.legends||0)+'</b><span>Легенд собрано</span></div>'+
  '<div class="stat-tile"><b>'+(st.deaths||0)+'</b><span>Смертей</span></div>'+
  '</div>'+
  '<div class="bot-stats">'+
  '<div class="bs-row"><span>База / Братство конца</span><b>'+(st.baseGames||0)+' / '+(st.dlcGames||0)+'</b></div>'+
  '<div class="bs-row"><span class="diff-easy">Простой бот</span><b>'+(bw.easy||0)+' / '+(bg.easy||0)+' побед</b></div>'+
  '<div class="bs-row"><span class="diff-normal">Нормальный бот</span><b>'+(bw.normal||0)+' / '+(bg.normal||0)+' побед</b></div>'+
  '<div class="bs-row"><span class="diff-hard">Сложный бот</span><b>'+(bw.hard||0)+' / '+(bg.hard||0)+' побед</b></div>'+
  '</div>'
 const url=serverUrl()
 const topBar='<div class="hub-top"><div class="hub-brand"><div class="logo">Крутагидон</div><span class="hub-pill live"><i></i>'+(hubData.local?'Локальный тест':'Radmin VPN')+'</span></div><div class="hub-meta"><span class="hub-pill">Онлайн: <b>'+(hubData.onlineCount||1)+'</b></span><span class="hub-pill">Ботов: <b>'+(hubData.botCount||0)+'</b></span>'+button(isMuted()?'🔇 Звук выкл':'🔊 Звук вкл','toggleMute();renderHub()')+button('Обновить','refreshHub()')+'</div></div>'
 const mainCol='<div class="hub-main-col">'+returnBanner+
  '<div class="hub-actions">'+
   '<button class="hub-cta hot" onclick="openCreateLobby()"><span class="cta-ico">⚔</span><strong>Создать лобби</strong><small>Для друзей в Radmin и ботов (2–5 игроков)</small></button>'+
   '<button class="hub-cta" onclick="openQuickBots()"><span class="cta-ico">🤖</span><strong>Играть с ботами</strong><small>Быстрый старт · простой, нормальный, сложный</small></button>'+
   '<button class="hub-cta" onclick="encyclopedia()"><span class="cta-ico">📖</span><strong>Каталог карт</strong><small>Все 195 карт базы и «Братства конца»</small></button>'+
  '</div>'+
  '<div class="hub-card"><div class="hub-card-head"><h2>Комнаты на сервере</h2><span class="chip">'+hubData.rooms.length+'</span></div><div class="rooms-list">'+roomsHtml+'</div></div>'+
  '</div>'
 const sideCol='<div class="hub-main-col">'+
  '<div class="hub-card"><div class="profile-head">'+av(prof.avatar)+'<div style="flex:1;min-width:0"><h3>'+esc(prof.name)+'</h3><small>Личный профиль и статистика</small></div>'+button('Изменить','editHubProfile()')+'</div>'+statsHtml+'</div>'+
  '<div class="hub-card"><div class="hub-card-head"><h3>Адрес сервера</h3></div><div class="share-box"><small>Одна постоянная ссылка для всех друзей в сети Radmin VPN:</small><div class="share-row"><input readonly value="'+esc(url)+'" onclick="this.select()">'+button('Копировать','copyServerUrl()','primary')+'</div></div></div>'+
  '</div>'
 ui.hidden=false
 ui.innerHTML='<div class="hub-wrap">'+topBar+'<div class="hub-grid">'+mainCol+sideCol+'</div></div>'
 deathQueue=[];deathCard?.remove();deathCard=null;lastPower=null;lastLegend=null;lastMarket=[];previousHealth=null;shownTurn=null;targeting=null;seenFx=null;hideReveal();hideDice();stopParticles()
}
let createDraft={title:'',dlc:false,bots:[]}
function openCreateLobby(){
 createDraft={title:'Стол '+(hubData?.profile?.name||'Игрок'),dlc:false,bots:[]}
 renderCreateLobby()
}
function renderCreateLobby(){
 const d=createDraft
 const botRows=d.bots.map((diff,i)=>'<div class="bot-list-row"><span>Бот #'+(i+1)+'</span><div class="diff-seg">'+['easy','normal','hard'].map(k=>button(diffLabel(k),'setCreateBot('+i+',&quot;'+k+'&quot;)',diff===k?'active':'')).join('')+'</div>'+button('×','removeCreateBot('+i+')')+'</div>').join('')
 const body='<div class="modal-form">'+
  '<label>Название комнаты<input id="cr-title" type="text" maxlength="32" value="'+esc(d.title)+'" oninput="createDraft.title=this.value"></label>'+
  '<label>Набор игры<select onchange="createDraft.dlc=this.value===&quot;dlc&quot;"><option value="base" '+(!d.dlc?'selected':'')+'>Базовая игра (Крутагидон)</option><option value="dlc" '+(d.dlc?'selected':'')+'>Братство конца (дополнение)</option></select></label>'+
  '<div class="bot-list-edit"><div class="spread"><b>Боты в лобби ('+d.bots.length+' / 4)</b>'+button('+ Добавить бота','addCreateBot()','',d.bots.length>=4)+'</div>'+(botRows||'<small>Боты не добавлены — можно докинуть их и прямо в лобби.</small>')+'</div>'+
  '<div class="options">'+button('Отмена','closePanel()')+button('Создать лобби →','submitCreateLobby()','primary')+'</div>'+
  '</div>'
 panel('Создать лобби',body)
}
function addCreateBot(){if(createDraft.bots.length<4){createDraft.bots.push('normal');renderCreateLobby()}}
function setCreateBot(i,k){createDraft.bots[i]=k;renderCreateLobby()}
function removeCreateBot(i){createDraft.bots.splice(i,1);renderCreateLobby()}
async function submitCreateLobby(){
 try{
  const x=await request('createRoom',{title:createDraft.title,options:{dlc:createDraft.dlc,first:1},bots:createDraft.bots.map(difficulty=>({difficulty}))})
  closePanel();applyRoomState(x)
 }catch(e){toast(e.message)}
}
let quickBotDraft={count:1,difficulty:'normal',dlc:false}
function openQuickBots(){renderQuickBots()}
function renderQuickBots(){
 const d=quickBotDraft
 const body='<div class="modal-form">'+
  '<label>Набор игры<select onchange="quickBotDraft.dlc=this.value===&quot;dlc&quot;"><option value="base" '+(!d.dlc?'selected':'')+'>Базовая игра (Крутагидон)</option><option value="dlc" '+(d.dlc?'selected':'')+'>Братство конца (дополнение)</option></select></label>'+
  '<div><b style="display:block;margin-bottom:6px">Количество ботов</b><div class="diff-seg">'+[1,2,3,4].map(n=>button(n+' '+(n===1?'бот':n<5?'бота':'ботов'),'quickBotDraft.count='+n+';renderQuickBots()',d.count===n?'active':'')).join('')+'</div></div>'+
  '<div><b style="display:block;margin-bottom:6px">Уровень сложности</b><div class="diff-seg">'+
   ['easy','normal','hard'].map(k=>button(diffLabel(k),'quickBotDraft.difficulty=&quot;'+k+'&quot;;renderQuickBots()',d.difficulty===k?'active':'')).join('')+
  '</div><small style="margin-top:6px;display:block">'+({easy:'Простой — для знакомства с правилами и картами.',normal:'Нормальный — основной сбалансированный уровень.',hard:'Сложный — агрессивно покупает легенды, защищается и бьёт лидеров.'})[d.difficulty]+'</small></div>'+
  '<div class="options">'+button('Отмена','closePanel()')+button('Начать игру →','submitQuickBots()','primary')+'</div>'+
  '</div>'
 panel('Играть с ботами',body)
}
async function submitQuickBots(){
 try{
  const bots=Array.from({length:quickBotDraft.count},()=>({difficulty:quickBotDraft.difficulty}))
  const x=await request('createRoom',{title:'Бой с ботами',options:{dlc:quickBotDraft.dlc,first:1},bots,quickStart:true})
  closePanel();applyRoomState(x)
 }catch(e){toast(e.message)}
}
async function enterRoom(id){
 try{
  const x=await request('roomState',{roomId:id})
  closePanel();applyRoomState(x)
 }catch(e){toast(e.message);refreshHub()}
}
async function joinRoom(id){
 try{
  const x=await request('joinRoom',{roomId:id})
  closePanel();applyRoomState(x)
 }catch(e){toast(e.message);refreshHub()}
}
function applyRoomState(x){
 setActiveRoom(x.roomId)
 viewMode='room'
 room=x;g=x.game;p=g?.people[x.who]
 if(g?.phase==='play')seenFx=g.fxSeq||0
 render()
}
function goHub(){
 room=null;g=null;p=null;closePanel();viewMode='hub';refreshHub()
}
function backToHub(){
 if(room?.game&&room.game.phase!=='end'){
  toast('Партия продолжается — можно вернуться из главного меню')
 }
 goHub()
}
let polling=false,afterPoll=null
async function send(action,fields={}){
 if(busy){
  if(action!=='state'&&polling&&!afterPoll)afterPoll={action,fields,rev:room?.rev}
  return
 }
 // The player can start reading while a previous command is still in flight.
 const panelAtSend=reading,zoomAtSend=$('#zoom').onclick
 polling=action==='state'
 busy=true
 try{
 let x=await request(action,fields);banner('');lost=false
 if(x.left){
  setActiveRoom(null);room=null;g=null;p=null;closePanel()
  if(x.hub){hubData=x.hub;viewMode='hub';renderHub()}
  else{viewMode='hub';refreshHub()}
  return
 }
 if(x.recovery){showLink(x.recovery,true);return}
 if(x.key){saveKey(x.key);x=await request('state')}
 if(room?.rev===x.rev&&room?.roomId===x.roomId&&String(room.offline)===String(x.offline)&&String(room.ignored)===String(x.ignored)){updatePing();return}
 const wasPick=g?.phase==='pick',trait=$('input[name=trait]:checked')?.value
 const keep=editor&&action==='state'&&!x.game
 const retainOptions=action==='state'&&x.host&&!x.game&&!!$('#shade:not([hidden]) .game-options')
 if(retainOptions&&optionDraft.first>=2){
  const firstName=room.users[optionDraft.first-1]?.name
  const idx=x.users.findIndex(u=>u.name===firstName)
  optionDraft.first=idx>0?idx+1:1
 }
 const oldGame=g
 const background=action==='state'||reading!==panelAtSend||(!zoomAtSend&&$('#zoom').onclick)
 const retainReading=!!background&&oldGame?.phase==='play'&&x.game?.startedAt===oldGame.startedAt&&x.who===room?.who&&readingOpen()
 if(ui.hidden&&g?.phase==='play')captureRects()
 setActiveRoom(x.roomId)
 viewMode='room'
 room=x;g=x.game;p=g?.people[x.who]
 if(!keep){
  editor=false
  if(!retainReading){readingUpdated=false;closePanel();readingStatus()}
  else{
   readingUpdated=true
   if(reading)reading.stale=true
   for(const b of document.querySelectorAll('#shade article button[onclick]')){
    if(/^(play|buy|aim|summon|sacrifice|inspectSacrifice|bear|secretCard|useTrait|activate|strike|pickGang)\(/.test(b.getAttribute('onclick')))b.disabled=true
   }
  }
  render(retainReading)
  if(retainOptions)renderOptions()
 }
 if(wasPick&&g?.phase==='pick'&&trait){const radio=$('input[name=trait][value="'+trait+'"]');if(radio)radio.checked=true}
 if(g&&g.phase==='play'&&oldGame?.phase==='play')processFx(g)
 else if(g?.phase==='play')seenFx=g.fxSeq||0
 if(g?.phase==='end'&&oldGame?.phase!=='end'){AudioFX.play('win');if(document.hidden)flashTitle('🏆 Партия окончена — Крутагидон')}
 }catch(e){
 if(e.name==='TypeError'||e.name==='TimeoutError'){lost=true;banner('Нет связи с сервером. Повторяем подключение…')}
 else if(action==='state') {lost=false;banner('');setActiveRoom(null);goHub();toast(e.message)}
 else toast(e.message)
 }finally{
  busy=false;polling=false
  const queued=afterPoll;afterPoll=null
  if(queued){
   if(!lost&&room?.rev===queued.rev)send(queued.action,queued.fields)
   else toast('Стол обновился. Проверь выбор и повтори действие.')
  }
 }
}
function updatePing(){
 const el=$('#pingIndicator');if(!el||room?.local||pingMs==null)return
 el.className='ping '+(pingMs<80?'':pingMs<200?'mid':'slow')
 el.innerHTML='<i></i>'+pingMs+' мс'
}
function avatarForm(name,action,label){
 return '<div class="profileForm"><label for="nick">Имя в игре</label><input id="nick" autocomplete="off" maxlength="16" placeholder="Например, Лиса" value="'+esc(name)+'"><div class="portraits">'+Array.from({length:9},(_,i)=>button(av(i),'select('+i+',this)',selected===i?'focus':'')).join('')+'</div>'+button(label,action,'primary')+'</div>'
}
function join(host,owner,local=false,seat){
 selected=photo;mode=host?'host':'guest'
 page(local?'Локальный тест':'Radmin VPN','<div class="entry"><div class="art"><div class="logo">Крутагидон</div><p>Эпичные схватки боевых магов</p></div><div class="signup"><h1>'+(host?'Собери компанию':'Войти за стол')+'</h1><p>'+(local?(host?'Выбери набор в лобби и добавь игроков в отдельных вкладках.':'Это место № '+seat+'. Войди за стол и нажми «Я готов».'):host?'После создания комнаты ты получишь ссылку для друзей.':'Тебя приглашает '+esc(owner||'хост')+'. Выбери имя и портрет.')+'</p>'+avatarForm(local&&!host?'Игрок '+seat:localStorage.getItem('name')||(host?'Колдун':''),'enter()',host?'Создать комнату →':'Присоединиться →')+'</div></div>')
 $('#nick').select();$('#nick').onkeydown=e=>{if(e.key==='Enter')enter()}
}
function select(i,el){selected=i;$('.portraits .focus')?.classList.remove('focus');el.classList.add('focus')}
function enter(){
 let name=$('#nick').value.trim();if(!name){$('#nick').focus();return toast('Введи имя игрока')}
 photo=selected;if(location.port!=='18746'||mode==='host'){localStorage.setItem('name',name);localStorage.setItem('photo',photo)}send(editor?'profile':'join',{name,avatar:photo})
}
function editName(){
 let u=room.users[room.who];selected=u.avatar
 panel('Имя и портрет',avatarForm(u.name,'enter()','Сохранить'))
 editor=true;$('#nick').select();$('#nick').onkeydown=e=>{if(e.key==='Enter')enter()}
}
function lobby(){
 const {host,users,options,offline,who}=room,me=users[who]
 const waiting=users.filter((u,i)=>!u.ready&&!u.isBot&&!offline.includes(i)).map(u=>esc(u.name))
 const can=users.length>1&&!offline.length&&!waiting.length
 let text=users.length===1?'Добавь бота или дождись друзей по адресу сервера.':offline.length?'Нет связи с одним из игроков.':waiting.length?'Ждём готовности · '+waiting.join(', '):'Все готовы. Можно начинать!'
 let rule=options.dlc?'Братство конца':'Базовая игра'
 let seats=Array.from({length:5},(_,i)=>{
 const u=users[i]
 if(!u){
  if(host)return '<div class="seat empty"><div>Свободно</div><div class="lobby-bot-btns">'+button('+ Простой','addBot(&quot;easy&quot;)','diff-easy')+button('+ Норм','addBot(&quot;normal&quot;)','diff-normal')+button('+ Сложный','addBot(&quot;hard&quot;)','diff-hard')+'</div></div>'
  return '<div class="seat empty">Свободно</div>'
 }
 if(u.isBot){
  const nextD=diffNext(u.difficulty)
  return '<div class="seat box bot-seat">'+av(u.avatar)+'<h3 class="word">'+esc(u.name)+'</h3><span class="'+diffClass(u.difficulty)+'">Бот · '+diffLabel(u.difficulty)+'</span><div class="seat-actions">'+(host?button('→ '+diffLabel(nextD),'setBotDiff('+i+',&quot;'+nextD+'&quot;)')+button('Убрать','kick('+i+')')+(i>1?button('←','shuffleSeats('+i+')','seat-move'):''):'')+'</div></div>'
 }
 let flag=offline.includes(i)?'Нет связи':!i?'Хост':u.ready?'Готов':'В лобби'
 return '<div class="seat box '+(i===who?'own':'')+'">'+av(u.avatar)+'<h3 class="word">'+esc(u.name)+'</h3><span class="'+(offline.includes(i)?'bad':u.ready?'ok':'')+'">'+flag+'</span><div class="seat-actions">'+(i===who?button('Изменить имя','editName()'):host?button('Убрать','kick('+i+')')+(i>1?button('←','shuffleSeats('+i+')','seat-move'):''):'')+'</div></div>'
 }).join('')
 const count=options.dlc?options.tokens||20:options.baseTokens||users.length*4
 const legends=options.dlc?30-(options.excluded?.length||0):options.legendCount||11-users.length
 const first=options.first===1?'случайный':users[Math.max(0,options.first-1)]?.name||'случайный'
 const controls='<div class="rule-summary"><b>'+rule+'</b><span>Первый ход · '+esc(first)+'　 Жетоны · '+(!options.dlc&&!options.baseTokens&&users.length<2?'4 на игрока':count)+'　 Легенды · '+(!options.dlc&&!options.legendCount&&users.length<2?'авто':legends)+'</span></div><div class="flex">'+(host&&users.length>2?button('Перемешать места','shuffleSeats(0)'):'')+button('Справочник','guide()')+button(host?'Настройки партии':'Условия партии','gameOptions()','setup-open')+(host?button('Закрыть комнату','closeLobby()'):'')+'</div>'
 let call=host?button('Начать партию →','start()','primary',!can):button(me.ready?'Отменить готовность':'Я готов','ready()',me.ready?'':'primary')
 const topBtns='<div class="flex">'+button('← Главное меню','backToHub()')+button('Адрес сервера','copyServerUrl()','primary')+(!host?button('Выйти','leave()'):'')+'</div>'
 page(room.title?esc(room.title):(room.local?'Локальный тест':'Radmin VPN'),'<div class="spread"><h1>'+esc(room.title||'За столом')+' <em>'+users.length+' / 5</em></h1>'+topBtns+'</div><p class="sub">'+(host?'Друзья заходят по постоянному адресу '+esc(serverUrl())+' или можно добавить ботов прямо в свободные слоты.':'Нажми «Я готов», когда будешь готов начать. Если хост изменит правила, подтверди готовность ещё раз.')+'</p><div class="lineup"><canvas class="lobby-ring" aria-hidden="true" width="1000" height="1000"></canvas>'+seats+'</div><div class="box spread config">'+controls+'</div><div class="spread bottom"><div>'+text+'<small>'+(options.dlc?'Выберите банды по очереди. Победа по очкам · главный приз даёт скидку на легенды.':'Для первой партии рекомендуем базовый набор.')+'</small></div>'+call+'</div>')
 const circle=$('.lobby-ring').getContext('2d')
 for(const k of ['#star-wheel','#seal'])circle.drawImage($(k),0,0,1000,1000)
 const portrait=$('.lineup .own .avatar')
 if(portrait){portrait.onclick=editName;portrait.title='Изменить имя и портрет'}
}
function addBot(difficulty){send('addBot',{difficulty})}
function setBotDiff(index,difficulty){send('setBot',{index,difficulty})}
function closeLobby(){if(confirm('Закрыть комнату и вернуть всех в главное меню?'))send('closeRoom')}
let optionDraft
function gameOptions(reset=false){
 const o=room.options
 optionDraft={dlc:reset?optionDraft.dlc:o.dlc,first:reset?1:o.first,tokens:reset?20:o.tokens||20,baseTokens:reset?0:o.baseTokens||0,legendCount:reset?0:o.legendCount||0,excluded:reset?[]:[...(o.excluded||[])]}
 renderOptions()
}
function renderOptions(){
 const o=optionDraft,n=room.users.length,edit=room.host,disabled=edit?'':'disabled'
 const select=(id,label,pairs,value,key)=>'<label>'+label+'<select id="'+id+'" '+disabled+' onchange="updateOption(&quot;'+key+'&quot;,this.value)">'+pairs.map(([v,title])=>'<option value="'+v+'" '+(v===value?'selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>'
 const range=max=>Array.from({length:max},(_,i)=>[i+1,String(i+1)])
 const supply=o.dlc?range(30).map(([v,t])=>[v,t+({15:' · короткая',20:' · стандарт',25:' · долгая',30:' · все'}[v]||'')]):[[0,'По правилам · 4 на игрока'],...range(20)]
 const legendList=Array.from({length:30},(_,j)=>1611+j).filter(c=>c!==1621)
 const firsts=[[1,'Случайный'],...room.users.map((t,i)=>[i?i+1:0,t.name+(i||t.name.toLowerCase()==='хост'?'':' · хост')])]
 const fields=select('set','Набор',[['base','Базовая игра'],['dlc','Братство конца']],o.dlc?'dlc':'base','dlc')+
  select('first','Первый ход',firsts,o.first,'first')+
  select('supply','Жетоны дохлых колдунов',supply,o.dlc?o.tokens:o.baseTokens,o.dlc?'tokens':'baseTokens')+
  (o.dlc?'<div class="legend-count">Легенды-сокровища <strong id="legend-count">'+(30-o.excluded.length)+' из 30</strong></div>':select('legend-count','Легенды вместе с Вумом',[[0,'По правилам · '+(n>1?11-n:'по числу игроков')],...range(12)],o.legendCount,'legendCount'))
 const list=o.dlc?'<details class="legend-options"><summary>Состав легенд · Замок всегда первый</summary><div>'+legendList.map(c=>'<label data-card="'+c+'"><input type="checkbox" '+disabled+' '+(o.excluded.includes(c)?'':'checked')+' onchange="toggleLegend('+c+',this)">'+esc(cardNames[c]||cardLabel(c))+'</label>').join('')+'</div></details>':''
 const note=o.dlc?'Обычно играют с 20 жетонами. Чем меньше запас, тем раньше может закончиться партия.':'По правилам в запасе 4 жетона на каждого игрока. Размер стопки легенд зависит от числа участников.'
 panel(edit?'Настройки партии':'Условия партии',(edit?'<div class="prefs-line">'+['Быстрая','Стандартная','Долгая'].map((name,i)=>button(name,'preset('+i+')')).join('')+'</div>':'')+'<div class="setup-fields">'+fields+'</div><p class="setup-note">'+note+'</p>'+list+'<div class="options">'+(edit?button('По правилам','gameOptions(true)')+button('Отмена','closePanel()')+button('Применить','applyOptions()','primary'):button('Закрыть','closePanel()','primary'))+'</div>','game-options')
}
function toggleLegend(c,input){
 const set=new Set(optionDraft.excluded)
 if(input.checked)set.delete(c)
 else if(set.size>=28){input.checked=true;return toast('Оставь хотя бы одну легенду кроме Замка')}
 else set.add(c)
 optionDraft.excluded=[...set]
 $('#legend-count').textContent=(30-set.size)+' из 30'
}
function updateOption(key,value){
 optionDraft[key]=key==='dlc'?value==='dlc':Number(value)
 if(key==='dlc')renderOptions()
}
function applyOptions(){
 if(!room.host||room.game)return
 const defaults={baseTokens:0,legendCount:0,excluded:[],tokens:20,...room.options}
 if(Object.keys(optionDraft).every(k=>JSON.stringify(optionDraft[k])===JSON.stringify(defaults[k])))return closePanel()
 send('options',optionDraft)
}
function ready(){send('ready',{ready:!room.users[room.who].ready,rules:JSON.stringify(room.options)})}
function kick(index){if(confirm('Убрать участника из лобби?'))send('kick',{index})}
function leave(){if(confirm('Освободить своё место?'))send('leave')}
function rotate(){if(confirm('Старая ссылка перестанет принимать новых участников. Сменить её?'))send('rotate')}
function start(){send('start')}
function invite(){if(room.local)window.open(room.invite,'_blank','noopener');else showLink(room.invite)}
function showLink(value,recovery=false){
 copyValue=value
 panel(recovery?'Возврат в партию':'Приглашение для друзей','<p>'+(recovery?'Отправь только этому игроку. Ссылка одноразовая и действует 10 минут.':'Отправь друзьям эту ссылку. Все должны быть в одной сети Radmin VPN.')+'</p><input id="link" style="width:650px" readonly value="'+esc(value)+'"> '+button('Копировать','copyLink()','primary')+'<p class="ok" id="copied"></p>')
 if(!recovery)copyLink()
}
function copyLink(){$('#link').select();$('#copied').textContent=document.execCommand('copy')?'Ссылка скопирована. Вставь её в чат друзей.':'Нажми Ctrl+C, чтобы скопировать ссылку.'}
const property=id=>'<img data-trait="'+id+'" alt="Колдунское свойство" style="height:126px;border-radius:6px" src="tokens/'+id+'.png">'
const skull=id=>id<0?'<div style="width:94px;height:114px;border-radius:10px;border:2px dashed #a882c9;background:radial-gradient(#382252,#1a1026);display:grid;place-items:center;font-size:13px;color:#d6bcf0;text-align:center;padding:4px">Секретик</div>':'<div style="width:128px;height:155px;overflow:hidden;border-radius:8px;box-shadow:0 4px 12px #000a"><img style="width:256px;height:auto;max-width:none;transform:rotate(180deg);margin-left:-128px" src="tokens/'+id+'.png"></div>'
function choice(){
 page('Выбор фамильяра','<center><h1>'+(p.fam?'Выбор сделан':'Выбери фамильяра')+'</h1><p>'+(p.fam?'Ждём других участников':(g.dlc?'Нажми «Выбрать» под одной из карт.':'Отметь свойство внизу и нажми «Выбрать» под одним из двух фамильяров.'))+'</p></center><div class="row">'+(p.fam?[p.fam]:p.offers).map(id=>'<div class="box pick">'+pic(id,'height="405"')+(p.fam?'':button('Выбрать','pick('+id+')','primary'))+'</div>').join('')+'</div><div class="row" style="margin-top:12px">'+p.traits.map((x,i)=>'<label><input type="radio" name="trait" value="'+x+'" '+(i===0?'checked':'')+'>'+property(x)+'</label>').join('')+'</div><center><p>'+g.people.map(x=>esc(x.name)+(x.fam?' ✓':' …')).join('　')+'</p>'+button('Партия','settings()')+'</center>')
}
function pick(id){send('pick',{id,trait:Number($('input[name=trait]:checked')?.value)})}
const mine=()=>!!(room&&g&&p&&!room.paused&&!room.offline.length&&g.turn===p.i&&!g.decision&&!g.defense&&!g.choice&&(!g.dlc||p.gang))
function price(c){return g.prices[c]??db.cost[c]??0}
function card(id,mode=0,index=0){
 let can=mode===2&&mine()&&p.power>=price(id)
 return button(pic(id)+(mode===2?'<span class="price">'+icon('bolt')+price(id)+'</span>':''),'inspect('+id+','+mode+','+index+')','card '+(can?'can':''))
}
const list=a=>a.map(c=>card(c)).join('')

// Verified card names (from project code, tests, and card scripts).
const cardNames={
 36000:'Вялая палочка',36001:'Знак',36003:'Пшик',36005:'Шальная магия',36006:'Палочка',
 36100:'Нипутю!',36101:'Кровь-кишки-распид',36102:'Мегафистинг!',36103:'Огнище',36104:'Грешок-потрошок',
 36105:'Блеватико',36106:'Какой чудесный день',36107:'Парево',36108:'Шерстяная братва',36109:'Раздраканус',
 36110:'Некромантика',36111:'Эпичные схватки',36112:'Крутагидон!',36113:'Бедовая принцесса',36114:'Надмозг',
 36115:'Гнойный трепанатор',36116:'Виар, колдун-виртуал',36117:'Миша, убийца единорогов',36118:'Змееволк позорный',36119:'Карпатыч-сан',
 36120:'Безумная кошатница',36121:'Билли Адиш',36122:'Абракадабрадор',36123:'Солнцеликий',36124:'Распальцун',
 36125:'Сладкий котик',36126:'Драконьи яйца',36127:'Язык роботов',36128:'Полное дерьмо',36129:'Жезл свинства',
 36130:'Золотая немолодёжь',36131:'Боевая саксекира',36132:'Большой костец',36133:'Посох говнаря',36134:'Секскалибур',
 36135:'Орудия рэп-битвы',36136:'Нечестивый грааль',36137:'Сумка радости',36138:'Лавры Дядюшки Энди',36139:'Некростриптизёрши',
 36140:'Талисманы везунчика',36141:'Крысы-скейтеры с Марса',36142:'Фатализатор',36143:'Кровавый банщик',36144:'Кислотный дракон',
 36145:'Генитальные гарпии',36146:'Чегой-то',36147:'Рыцарь-сопленосец',36148:'Двойняшки',36149:'Фруктовый зад',
 36150:'Угорилла',36151:'Ктулху',36152:'Шестёрочка',36153:'Арена Крутагидона',36154:'Гора Черепламени',
 36155:'Замок Спрутобойни',36156:'Грибучее болото',36157:'Хоромы страсти',
 36158:'Кровомант Лютонарк',36159:'Бананамаг',36160:'Бесплодие, рак лёгких, мучительная смерть',36161:'Демонический колдун!',
 36162:'Лорд Чернолорд, повелитель тьмы и котиков',36163:'Знак космоса',36164:'Череповец!!!',36165:'Повелитель тьмы',
 36166:'Маша-расчленяша',36167:'Однорукий Одноглазый Одномуд Вум',36168:'Госпожа Бритта и её горячая киска',36169:'Доктор Выпил',
 36426:'Упоротый оруженосец',36427:'Лорд Мышкинсон из Сырфолка',36428:'Пых, радужное облачко',36429:'Демон вечеринок',
 36430:'Лобковое отродье',36431:'Сэр Соплейн Благословенный',36432:'Ведущий организатор',36433:'Кал Маркс',
 36434:'Макливер, жгучий потрох',36435:'Монеточка',36436:'Школота!',36437:'Елдун-колдун',
 1600:'Чумовая вошь',1601:'Большой чёрный змей',1602:'Иван Ураган',1603:'Задушевный контракт',1604:'Разрывной знак',
 1605:'Беспредел · призыв (жетоны)',1606:'Беспредел · HP к 10 за призыв',1607:'Беспредел · призыв (хилый)',
 1608:'Беспредел · кубики за легенду',1609:'Беспредел · карта за легенду',1610:'Беспредел · сброс за легенду',
 1611:'Божественные бубенцы',1612:'Будка мрачного жнеца',1613:'Выкуриватель правды',1614:'Вялый посох молодца',
 1615:'Два ствола',1616:'Двойной меч двойного меча',1617:'Древко древних',1618:'Завтрак сантехника',
 1619:'Контроль разума для чайников',1620:'Кот Чернокот',1621:'Легендарный замок',1622:'Недостача Одномуда Вума',
 1623:'Нунчаки из обезьяки',1624:'Орудие декапитализации',1625:'Палочка-расчленялочка',1626:'Палочка-прерывалочка',
 1627:'Плетентакли',1628:'Пробка ядерного сдерживания',1629:'Скейт судьбы',1630:'Скукоживающий бластер',
 1631:'Сувенирная некроливайка',1632:'Сундук Золотаря',1633:'Трубка трахейного траха',1634:'Убийственный мерч',
 1635:'Фамильярово варево',1636:'Фартовый шлем',1637:'Шар шальных прорицаний',1638:'Шест-шест-шест',
 1639:'Щит Паукануса',1640:'Щупа-чупс',
 1700:'Блины Сотоны',1701:'Бельфегроул',1702:'Басмодей',1703:'Блюзифер',1704:'Вельзежук',1705:'Эмамона',
 1706:'Папаша Техник',1707:'Стив Генитайлер',1708:'Сэр Элтон Сожжён',1709:'Харон Летов',
 1710:'Королевский бобрик',1711:'Королева Клитория',1712:'Мохнакл',
 1713:'Крысы-скейтеры с Марса',1714:'Лобкотрясы',1715:'Барт Крысон',1716:'Бубсень',1717:'Тони Хвост',1718:'Смупсень',
 1719:'Малышки хтонишки',1720:'Алёнка Азатотенко',1721:'Катюша Ктулхова',1722:'Коля Каркозлик',
 1723:'Мишка-культишка',1724:'Никитос Ньярлаткотепов',1725:'Харитон Хастурян',
 1726:'Сказ Голдер',1727:'Драггано',1728:'МС Подгорный',1729:'Сгнойный',
 1730:'Стоячие мертвецы',1731:'Пацан Костян',1732:'Гроб Марли',1733:'Королева Костенция',1734:'Куколка Вуду',
 1735:'Те ещё фрукты',1736:'Сеньор Подглядор',1737:'Бананист-затейник',1738:'Виногрудинки',1739:'Горькая попка',1740:'Черешлюшки'
}
const cardLabel=id=>cardNames[id]?('«'+cardNames[id]+'»'):(id>=36400&&id<=36425?('Беспредел '+String.fromCharCode(65+id-36400)):('Карта № '+id))

// Defense effect tags directly matching engine.js defend()
function defHint(id){
 if(id===35)return 'Секретик · отменяет атаку'
 if(id===1603)return 'Взять контракт · отменяет атаку'
 const map={
  36106:'Защита · +1\u00a0карта · +3\u00a0♥',
  36107:'Защита · +1\u00a0карта · 2\u00a0урона врагу',
  36116:'Защита · взять 2, сбросить 1',
  36120:'Защита',
  36126:'Защита · +1\u00a0карта (со стола)',
  36127:'Защита · уничтож. свою карту',
  36136:'Защита · +1\u00a0карта · 5\u00a0урона врагу',
  36141:'Защита · отдать карту врагу',
  36150:'Защита · +1\u00a0карта · уничтож. свою',
  36428:'Защита · +1\u00a0карта · вялая врагу',
  36429:'Отразит атаку · +4\u00a0урона · +1\u00a0карта',
  36431:'Отразит атаку · +1\u00a0карта · +3\u00a0♥',
  36433:'Отразит атаку · +1\u00a0карта · уничтож.',
  1600:'Защита · +1\u00a0карта',
  1601:'Отразит атаку · +1\u00a0карта',
  1602:'Защита · +1\u00a0карта · ответ на беспредел',
  1628:'Защита · +1\u00a0карта · контрудар 2d6',
  1629:'Повторит атаку в любого врага · +1\u00a0карта',
  1636:'Защита · розыгрыш (2d6)',
  1639:'Защита · может забрать карту атаки'
 }
 if(map[id])return map[id]
 if(id>=36426&&id<=36437)return 'Отразит атаку · +1\u00a0карта'
 return 'Защита'
}

// Public-only target damage estimate (never peeks into hidden hands/decks/dice).
const cardTypeOf=c=>c>=1611&&c<=1640||c>=36158&&c<36170?'legend':c>=36426||c===1600||c===1601||c===1602?'fam':c===36005||c===36000||c===1603?'none':c<36100?'start':c<36113?'spell':c<36126?'wizard':c<36139?'item':c<36152?'beast':'place'
const cardPrintedCost=c=>db.cost[c]||0
function calcDamageVariants(c,t,base){
 if(!base)return [0]
 const doubles=p.field.filter(x=>x===36153).length+Number(!!p.double&&p.i!==t.i)
  +Number(db.gangAttacks.includes(c)&&p.crew.includes(1718))
  +Number(c===1604&&p.i!==t.i&&(p.skulls.includes(46)||t.skulls.includes(46)))
 const bonus=c===36006&&t.skulls.includes(2)?3:0
 const replace=base===1&&p.i!==t.i&&p.field.includes(1622)
 const vals=new Set()
 for(let i=0;i<=(bonus?doubles:0);i++){
  const res=x=>(x*2**i+bonus)*2**(doubles-i)
  if(replace)vals.add(res(5))
  if(!replace||doubles||bonus)vals.add(res(base))
 }
 return [...vals].sort((a,b)=>b-a)
}
function estimateDamage(item,t){
 if(!item||!t||!p)return null
 const c=item.c
 if([1616,1617,1623,1627,1720,1721,1722,1724,1725].includes(c))return {text:'🎲 Бросок 2d6',lethal:false}
 if([36113,36143,1624,1708,1701,1715,1717,1737,1739,1740].includes(c))return {text:'⚔ ? урона',lethal:false}
 if(c===36005)return {text:'Сыграть верх колоды',lethal:false}
 if(c===36120)return {text:'Оба берут +1 карту',lethal:false}
 if(c===36129)return {text:'Отдать карту за 0',lethal:false}
 if(c===36114)return {text:'Сброс карты 5+',lethal:false}
 if(c===36160)return {text:'Вялая палочка (неизбежная)',lethal:false}
 if(c===1630)return {text:'♥ → 1'+(t.hp>1?' (−'+(t.hp-1)+')':''),lethal:false}
 if(c===1633)return {text:'2 карты сверху → 1 тебе',lethal:false}
 if(c===1702)return {text:'Случайный сброс · урон = цене',lethal:false}
 if(c===1703)return {text:'Сброс 2 карт',lethal:false}
 if(c===1707)return {text:'Вялая палочка',lethal:false}
 if(c===1709){const d=Math.ceil(t.hp/2);return {text:'♥ −'+d+(d>=t.hp?' · СМЕРТЬ!':''),lethal:d>=t.hp}}
 if(c===1604){
  const costs=[...new Set((p.thisTurn||[]).map(cardPrintedCost))].filter(x=>x>0)
  if(!costs.length)return {text:'⚔ 0 урона (сначала сыграй карту)',lethal:false}
  const all=[...new Set(costs.flatMap(x=>calcDamageVariants(1604,t,x)))].sort((a,b)=>b-a)
  const label=all.length===1?'до '+all[0]:'до '+all.join(' / ')
  return {text:'⚔ '+label+' урона'+(all[0]>=t.hp?' · СМЕРТЬ!':''),lethal:all[0]>=t.hp}
 }
 const isDefCard=id=>id===36126||db.defs.includes(id)
 const isLegendCard=id=>id>=1611&&id<=1640||id>=36158&&id<36170
 const visPerm=p.field.length+Number(g.prize===p.i)+Number(p.ownsCthulhu??[...p.field,...p.played,...p.discard,...p.hand].includes(36151))+p.skulls.filter(k=>[2,7,8,10,14,32,44,46,49].includes(k)).length
 let base=({
  36006:1,1626:1,36102:6,36104:5,36123:10,36133:3,36166:4,36430:7,1613:7,1615:5,
  1704:8,1716:2,1728:3,1729:3,1733:5,
  36111:t.discard.filter(isDefCard).length*2,
  36135:t.discard.filter(isLegendCard).length*4,
  36145:2*[...p.played,...p.discard].filter(x=>x===36000).length,
  36146:3*visPerm,
  36427:2*[...p.field,...p.played,...p.discard].filter(x=>cardTypeOf(x)==='beast').length,
  36434:2*[...p.field,...p.played,...p.discard].filter(x=>cardTypeOf(x)==='wizard').length,
  1714:p.crew.filter(x=>x===1714).length,
  1727:p.discard.filter(isLegendCard).length*3,
  1731:p.deaths+p.field.filter(x=>x===36132).length,
  1734:p.healed||0
 })[c]
 if(base===undefined)return null
 if(base===0)return {text:'0 урона',lethal:false}
 const arr=calcDamageVariants(c,t,base)
 const suffix=c===36133||c===1733?' · вялая':c===1716?' · +лечение':c===1728?' · −1 к легенде':c===1729?' · сжечь легенду':c===1615?' (1-я атака)':''
 if(arr.length===1)return {text:'⚔ '+arr[0]+' урона'+suffix+(arr[0]>=t.hp?' · СМЕРТЬ!':''),lethal:arr[0]>=t.hp}
 return {text:'⚔ '+arr.join(' / ')+' урона'+suffix,lethal:arr[0]>=t.hp}
}

function inspect(id,mode,index){
 if(mode===1&&g?.turn===p?.i&&g.choice&&!g.defense&&!g.decision)return send('discard',{index})
 const fromCatalog=!mode&&!g
 let act=''
 if(mine()&&mode===2)act='<p class="basic">'+(db.cost[id]!==price(id)?'Стоимость '+db.cost[id]+' → '+price(id)+' · ':'')+(id===1632?'Сразу разыгрывается':id===1635?'Уничтожается при получении':p.onTop||g.market.includes(id)&&[p.trait,p.temp,...(p.extraTraits||[])].includes(58)&&price(id)<=4?'На верх колоды':'В сброс, если нет других эффектов')+'</p>'+button((p.power<price(id)?'Нужно ещё '+(price(id)-p.power)+' мощи':'Купить за '+price(id)),'buy('+id+')','primary',p.power<price(id))
 if(mine()&&mode===1){
 if(id===36005)act=button('+2 мощи','play('+index+')','primary')+g.people.filter(t=>t.i!==p.i).map(t=>button('Верх колоды · '+esc(t.name)+' ('+t.deckCount+' / сброс '+t.discard.length+')','play('+index+','+t.i+')','',!t.deckCount&&!t.discard.length)).join('')
 else if(db.targets.includes(id))act='Выбери цель '+targets('play',index,id===36006||id===1626,id===36102)
 else act=button('Сыграть','play('+index+')','primary')
 }
 if(fromCatalog||mode===-1)act=button('← К каталогу','encyclopedia(true)','primary')
 const extraInfo=mode===-1||fromCatalog?'<p class="basic">ID: '+id+' · Копий: '+(db.copies?.[id]||1)+(db.cost?.[id]!=null&&db.cost[id]>0?' · Цена: '+db.cost[id]+' ⚡':'')+(db.vp?.[id]!=null&&db.vp[id]!==0?' · ПО: '+db.vp[id]+' ★':'')+'</p>':''
 panel(esc(cardLabel(id)),pic(id)+extraInfo+quickGuide(id)+'<div class="options">'+act+'</div>'+(db.partial.includes(id)?'<p class="basic">Возможны отличия от печатных правил</p>':''))
}
function targets(fn,k,self=false,near=false){return g.people.filter(t=>(self||t.i!==p.i)&&(!near||[1,g.people.length-1].includes(Math.abs(t.i-p.i)))).map(t=>button(esc(t.name),fn+'('+k+','+t.i+')','primary')).join('')}
function play(index,target){AudioFX.play('click');send('play',{index,target})}
function buy(id){AudioFX.play('click');send('buy',{id})}
// === Event Formatting (Feed & Journal Drawer) ===
function formatEvent(l){
 const c=l.c,msg=l.msg||''
 let m=cardNames[c]?msg.replace(/ · розыгрыш$/,' · '+cardNames[c]):msg
 let ic='star',cl='purple',rowCls='',glyph='✦'
 if(['return','borrow','summon','reward','resolved','bag','heal','power','token'].includes(l.k)){
  if(['return','borrow','summon','reward','bag'].includes(l.k)&&c)m+=' · '+cardLabel(c)
  if(l.k==='heal'||l.k==='reward'){cl='mint';glyph='✚'}
  if(l.k==='token'){glyph='💀';if(l.token===45)m+=' · получи легенду';if(l.token===34)m+=' · легенда убийце'}
 }
 else if(l.k==='dmg'||msg.includes('♥')){ic='heart';cl='hp';rowCls='ev-dmg';glyph='💔';if(l.to!=null&&g?.people[l.to]&&l.n!=null)m=(g.people[l.by]?g.people[l.by].name+' → ':'')+g.people[l.to].name+' −'+l.n+' ♥'+(l.hp!=null?' · осталось '+l.hp:'')}
 else if(l.k==='death'||msg.includes('погиб')){ic='skull';cl='hp';rowCls='ev-death';glyph='💀';if(l.to!=null&&g?.people[l.to])m=g.people[l.to].name+' погиб и воскрес'}
 else if(l.k==='defend'||msg.includes('защит')||msg.includes('отразил')){
  ic='shield';cl='mint';rowCls='ev-def';glyph=l.kind==='reflect'?'↩':'🛡'
  if(l.who!=null&&g?.people[l.who]){
   const wn=g.people[l.who].name
   m=l.kind==='reflect'?(wn+' отразил атаку'):l.kind==='counter'?(wn+' защитился (контрудар)'):l.kind==='secret'?(wn+' защитился секретиком'):l.kind==='contract'?(wn+' взял контракт'):(wn+' защитился')
  }
 }
 else if(l.k==='buy'||msg.includes('покуп')){
  ic='bolt';cl='amber';rowCls='ev-buy';glyph=l.from==='legend'?'👑':'⚡'
  if(l.who!=null&&g?.people[l.who]&&l.n!=null)m=g.people[l.who].name+' купил '+cardLabel(c)+' за '+l.n
 }
 else if(l.k==='mayhem'||msg==='Беспредел'){ic='bolt';cl='amber';rowCls='ev-mayhem';glyph='🔥';m='БЕСПРЕДЕЛ! '+cardLabel(c)}
 else if(l.k==='group'||msg==='Групповая атака'){ic='sword';cl='hp';rowCls='ev-mayhem';glyph='⚔';m='Групповая атака · '+cardLabel(c)}
 else if(l.k==='dice'||msg.startsWith('Кубики')){ic='star';cl='purple';rowCls='ev-dice';glyph='🎲';if(l.a!=null)m='Кубики: '+l.a+' + '+l.b+(l.d?' (ДУБЛЬ!)':'')}
 else if(l.k==='turn'||msg.startsWith('Ход ·')){ic='arrow';cl='purple';rowCls='ev-turn';glyph='▸'}
 else if(l.k==='play'){
  if([36001,1604].includes(c)){ic='bolt';cl='amber';glyph='⚡'}else{ic='sword';cl='purple';glyph='🃏'}
  if(l.who!=null&&g?.people[l.who])m=g.people[l.who].name+' сыграл '+cardLabel(c)+(g.people[l.to]?' → '+g.people[l.to].name:'')
 }
 else if(msg.includes('атак')){ic='sword';cl='hp';rowCls='ev-dmg';glyph='⚔'}
 else if(msg.includes('раскрывает')){glyph='👁'}
 return {m,ic,cl,rowCls,glyph}
}
function eventLine(l){
 const {m,ic,cl,rowCls}=formatEvent(l)
 return '<button class="event '+rowCls+'" '+(l.c?'data-card="'+l.c+'"':'')+' title="'+esc(m)+'" onclick="'+(l.c?'inspect('+l.c+')':'journal()')+'">'+icon(ic,cl)+'<span class="ev-text">'+esc(m)+'</span>'+(l.c?pic(l.c):'')+'</button>'
}
function saveJournal(){
 const lines=g.log.slice().reverse().map(l=>{
  let text=formatEvent(l).m
  if(l.c&&!text.includes(cardLabel(l.c)))text+=' · '+cardLabel(l.c)
  return [l.seq?'#'+l.seq:'',l.round?'Ход '+l.round:'',text].filter(Boolean).join(' · ')
 })
 const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/plain;charset=utf-8'}))
 const link=document.createElement('a')
 link.href=url;link.download='Крутагидон-'+g.startedAt+'.txt';link.click()
 setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function groupTurns(){
 const list=$('.journal-list')
 if(!list)return
 let last
 for(const row of list.children){
  const turn=row.dataset.round
  row.classList.toggle('round-start',turn!==last)
  last=turn
 }
}
function journalRows(entries){
 return entries.map(l=>{
  const {m,rowCls,glyph}=formatEvent(l)
  return '<div data-round="'+Number(l.round||0)+'" class="j-row '+rowCls+'" '+(l.c?'data-card="'+l.c+'" onclick="inspect('+l.c+')"':'')+'><span class="j-ico">'+glyph+'</span><div class="j-msg">'+(l.round?'<small style="color:#c9b4df">Ход '+l.round+' · </small>':'')+esc(m)+'</div>'+(l.c?pic(l.c):l.token>=0?skull(l.token):'')+'<button class="copy-line" title="Показать событие" onclick="event.stopPropagation();previewEvent(this)">▶</button><button class="copy-line" title="Копировать событие" onclick="event.stopPropagation();copyEvent(this)">⧉</button></div>'
 }).join('')
}
function journal(){
 const rows=journalRows(g.log)
 panel('Журнал событий',journalTools()+button('Скачать журнал (.txt)','saveJournal()')+'<p style="font-size:14px;color:#c9b4df;margin:0 0 8px">Последние 600 событий · новые сверху. Наведи на карту для увеличения.</p><div class="journal-list">'+rows+'</div>','drawer journal-drawer',jumpToNewest)
 if(!reading)return
 const drawer=$('article')
 reading.journal={entries:g.log,unread:0};groupTurns()
 drawer.onscroll=()=>{
  if(drawer.scrollTop<=1&&reading?.journal?.unread){
   reading.journal.unread=0
   readingStatus()
  }
 }
}
function jumpToNewest(){
 $('article').scrollTop=0
 reading.journal.unread=0
 readingStatus()
}
function updateJournal(){
 const state=reading?.journal
 if(!state)return
 const list=$('.journal-list'),drawer=$('article')
 const old=state.entries,next=journalFilter()
 if(old===next)return
 // Newest first. A pending action can replace the first rows, and the
 // server trims the oldest rows at 600. Keep the shared DOM in place.
 const same=(a,b)=>a.seq===b.seq&&JSON.stringify(a)===JSON.stringify(b)
 let added=0,removed=0
 while(added<next.length&&removed<old.length&&!same(next[added],old[removed])){
  const a=next[added].seq,b=old[removed].seq
  if(a!=null&&b!=null&&a<b)removed++
  else if(a!=null&&a===b){added++;removed++}
  else added++
 }
 state.entries=next
 const shared=Math.min(next.length-added,old.length-removed)
 if(!added&&!removed&&next.length===old.length)return
 const anchor=shared?list.children[removed]:null
 const scroll=drawer.scrollTop,offset=anchor?.offsetTop
 while(list.children.length>removed+shared)list.lastElementChild.remove()
 for(let n=0;n<removed;n++)list.firstElementChild.remove()
 if(added)list.insertAdjacentHTML('afterbegin',journalRows(next.slice(0,added)))
 groupTurns()
 if(scroll>1&&anchor){
  drawer.scrollTop=scroll+anchor.offsetTop-offset
  state.unread+=Math.max(0,added-removed)
 }else{
  drawer.scrollTop=0
  state.unread=0
 }
}

// === Player Slide-in Drawer ===
function sortPile(){
 const controls=$('.discard-controls')
 if(!controls)return
 const row=controls.nextElementSibling,q=controls.querySelector('input').value.trim().toLowerCase(),sort=controls.querySelector('select').selectedIndex
 const list=[...row.children].map((el,i)=>{
  const id=+(el.querySelector('img')?.dataset.id||el.dataset.id)
  el.dataset.order??=i
  const name=cardLabel(id)
  el.hidden=!name.toLowerCase().includes(q)
  return {el,id,name}
 })
 list.sort((a,b)=>sort===2?db.cost[b.id]-db.cost[a.id]:sort===1?a.name.localeCompare(b.name,'ru'):a.el.dataset.order-b.el.dataset.order)
 row.append(...list.map(x=>x.el))
}
function sectionTab(index){
 const sections=document.querySelectorAll('article .drawer-sec')
 sections.forEach((s,j)=>s.hidden=index>=0&&j!==index)
 document.querySelectorAll('.player-tabs button').forEach((b,j)=>b.classList.toggle('active',j===index+1))
}
function field(i=p.i,tab=-1){
 const x=g.people[i],own=x.i===p.i,status=room.offline.includes(x.i)?'Офлайн':g.prize===x.i?'👑 Главный приз':'В игре'
 const chips=[
  '<span class="chip">Смертей: <b>'+x.deaths+'</b></span>',
  '<span class="chip">Убийств: <b>'+x.kills+'</b></span>',
  '<span class="chip">В руке: <b>'+x.handCount+'</b></span>',
  '<span class="chip">В колоде: <b>'+x.deckCount+'</b></span>',
  '<span class="chip">Сброс: <b>'+x.discard.length+'</b></span>',
  '<span class="chip">Урон нанесён: <b>'+(x.stat?.dmgDealt||0)+'</b></span>',
  ...(g.dlc?['<span class="chip">Притон: <b>'+(x.hide?.length??'скрыт')+'</b></span>']:[])
 ].join('')
 const traits=(x.trait?property(x.trait):'')+(x.temp?property(x.temp):'')+(x.extraTraits||[]).map(id=>property(id)).join('')+
  (own&&(x.trait===63||x.temp===63||x.extraTraits?.includes(63))&&mine()&&!x.bonus?'<div style="margin-top:8px">'+button('Потратить 4 жизни и взять карту','useTrait()','primary')+'</div>':'')
 const tokenInfo=hasRlyeh(x)?'<p class="rlyeh-info">'+icon('kraken')+rlyehText+'</p>':''
 const ongoing=tokenInfo+(x.field.length?'<div class="row">'+list(x.field)+'</div>':'')||'<small>Нет постоянок</small>'
 const activateBtn=own&&x.field.includes(1638)&&mine()&&!x.activated?'<div style="margin-top:8px">'+button('Атаковать соседей · 6 урона','activate()','primary')+'</div>':''
 const famOrGang=g.dlc?(x.gang?'<div class="row">'+card(x.gang)+x.crew.map(c=>card(c)).join('')+'</div>':'<small>Банда не выбрана</small>'):
  (x.fam&&!x.bought?'<div class="row">'+card(x.fam)+'</div>':'<small>'+(x.bought?'Фамильяр уже куплен':'—')+'</small>')
 const tokens=x.skulls.length?'<div class="row">'+x.skulls.map(k=>'<div style="text-align:center">'+skull(k)+(own&&[26,33,37].includes(k)&&!(x.revealed||[]).includes(k)&&mine()?'<div style="margin-top:6px">'+button(p.usableSecrets&&!p.usableSecrets.includes(k)?'Нет карты':'Раскрыть','secretCard('+k+')','',!!p.usableSecrets&&!p.usableSecrets.includes(k)||p.hand.includes(1603))+'</div>':'')+'</div>').join('')+'</div>':'<small>Жетонов нет</small>'
 const topHtml=x.topCard?'<div class="drawer-sec"><h4>Верхняя карта колоды</h4>'+card(x.topCard)+'</div>':''
 const body='<div class="drawer-head">'+av(x.avatar)+'<div style="flex:1;min-width:0"><div style="font-size:22px;font-weight:800;color:#fff4e2">'+esc(x.name)+'</div><div style="font-size:14px;color:'+(g.prize===x.i?'#ffca55':room.offline.includes(x.i)?'#ff7b8a':'#8be9be')+'">'+status+' · ♥ '+x.hp+' / 25</div><div class="hp-bar"><div style="width:'+Math.max(0,Math.min(100,x.hp*4))+'%"></div></div></div></div>'+
  '<div class="drawer-chips">'+chips+'</div>'+topHtml+
  (traits?'<div class="drawer-sec"><h4>Колдунское свойство</h4><div class="row">'+traits+'</div></div>':'')+
  '<div class="drawer-sec"><h4>Постоянки ('+(x.field.length+Number(!!hasRlyeh(x)))+')</h4>'+ongoing+activateBtn+'</div>'+
  '<div class="drawer-sec"><h4>'+(g.dlc?'Банда и магангстеры ('+x.crew.length+')':'Фамильяр')+'</h4>'+famOrGang+'</div>'+
  '<div class="drawer-sec"><h4>Жетоны дохлых колдунов ('+x.skulls.length+')</h4>'+tokens+'</div>'+
  '<div class="drawer-sec"><h4>Сброс ('+x.discard.length+')</h4>'+(x.discard.length?'<div class="discard-controls"><input type="search" placeholder="Поиск по названию" oninput="sortPile()"><select onchange="sortPile()"><option>По порядку</option><option>По названию</option><option>По стоимости</option></select></div>':'')+'<div class="row">'+(list(x.discard)||'<small>Пусто</small>')+'</div></div>'
 const players=g.people.map(y=>button(esc(y.name),'field('+y.i+')',y.i===i?'active':'')).join('')
 panel(own?'Мой колдун':esc(x.name),'<div class="player-links">'+players+'</div>'+body,'drawer',()=>{
  const pos=$('article').scrollTop
  const idx=[...document.querySelectorAll('.player-tabs button')].findIndex(b=>b.classList.contains('active'))
  const q=$('.discard-controls input')?.value,sort=$('.discard-controls select')?.selectedIndex
  field(i,idx-1)
  if(q!=null&&$('.discard-controls')){$('.discard-controls input').value=q;$('.discard-controls select').selectedIndex=sort;sortPile()}
  $('article').scrollTop=pos
 })
 const sections=[...document.querySelectorAll('article .drawer-sec')]
 const tabs=button('Все','sectionTab(-1)')+sections.map((s,j)=>button(esc(s.querySelector('h4').textContent.split(' (')[0].replace('Банда и магангстеры','Банда').replace('Колдунское свойство','Свойство').replace('Жетоны дохлых колдунов','Жетоны')),'sectionTab('+j+')')).join('')
 sections[0]?.insertAdjacentHTML('beforebegin','<div class="player-tabs">'+tabs+'</div>')
 sectionTab(tab<sections.length?tab:-1)
}
function useTrait(){send('trait')}
function secretCard(id){send('secret',{id})}
function showPile(){panel('Сброс ('+p.discard.length+')','<div class="row">'+(list(p.discard)||'<small>Пусто</small>')+'</div>','drawer',showPile)}
function gangCanStrike(c){
 if(!db.gangAttacks.includes(c))return false
 if(c===1717&&!(p.thisTurn||[]).some(x=>x===36126||db.defs.includes(x)))return false
 if(c===1733&&p.crew.length<2)return false
 return true
}
function stockPic(id,stock){
 const copies=stock.filter(c=>c===id).length
 const badge=copies>1?'<span class="stock-count" aria-label="Количество карт · '+copies+'">×'+copies+'</span>':''
 return '<span class="stock-card">'+pic(id)+badge+'</span>'
}
function gang(){
 if(!p.gang)return g.turn===p.i?promptAction():toast('Подожди своей очереди')
 const canSummon=g.summonInfo?canSummonHint():mine()&&![1700,1735].includes(p.gang)
 panel(esc(cardNames[p.gang])+' · притон',(g.people.some(t=>t.gang===1700)&&g.contracts!=null?'<div class="chips"><span class="chip">Контракты: '+g.contracts+'</span></div>':'')+(p.lice?button('Чумовая вошь · 4 мощи × '+p.lice,'inspect(1600,2)'):'')+'<div class="row">'+card(p.gang)+p.crew.map((c,i)=>c===1723?button(pic(c),'bear('+i+')','card',!mine()||p.used.includes(i)):c===1732?button(pic(c),'inspectSacrifice('+i+')','card',!mine()||!g.tokens):button(pic(c),'aim('+i+')','card',!mine()||p.used.includes(i)||!gangCanStrike(c))).join('')+'</div><p>'+esc(g.summonInfo?.text||'Притон')+'</p><p>'+(canSummon?'Выбери магангстера для призыва':'Притон')+'</p><div class="row">'+[...new Set(p.hide)].map(id=>button(stockPic(id,p.hide),'summon('+id+')','card',!mine()||!canSummon||(p.gang===1719&&id!==1723))).join('')+'</div><p class="basic">Нажми на магангстера, чтобы использовать его способность. Пассивные эффекты срабатывают сами.</p>','',gang)
}
function canSummonHint(){return !!(mine()&&g.summonInfo?.ready&&!p.hand.includes(1603))}
function sacrifice(index){send('sacrifice',{index})}
function aim(i){
 const c=p.crew[i]
 if([1705,1737].includes(c)){const foe=g.people.find(x=>x.i!==p.i);if(foe)return strike(i,foe.i)}
 choosePortrait('strike',i,c)
}
function strike(index,target){send('strike',{index,target})}
function summon(id){send('summon',{id})}
function answer(index){AudioFX.play('click');send('answer',{index,batch:g.decision?.batch})}
function activate(){send('activate')}
function bear(index){send('bear',{index})}
function historyCards(){if(g.lastPlay)panel('Прошлый ход · '+esc(g.people[g.lastPlay.i].name),'<div class="row">'+(list(g.lastPlay.cards)||'Нет карт')+'</div>','',historyCards)}

// === Defense Scene & Collapsible Decisions ===
function requestPanel(title,body,cls){panel(title,body,cls,false)}
function promptAction(force=false){
 if(g.decision){
  const d=g.decision
  if(d.to===p.i){
   const stamp=decisionStamp(d)
   if(!force&&collapsedDecisionKey===stamp)return
   if(force)collapsedDecisionKey=null
   hideReveal()
   if(d.meta?.kind==='defense'){
    const attName=d.meta.from!=null&&g.people[d.meta.from]?esc(g.people[d.meta.from].name):d.source&&d.source>=36400&&d.source<36426||d.source>=1605&&d.source<=1610?'Беспредел':'Групповая атака'
    const dmg=d.meta.damage,nextHp=dmg!=null?p.hp-dmg:null,lethal=nextHp!=null&&nextHp<=0
    const dmgText=dmg!=null?('⚔ '+dmg+' урона'):d.meta.hidden?'⚔ Урон зависит от скрытых карт':d.meta.deferred?'🎲 Урон определится после броска':'⚔ Эффект атаки'
    const hpText=nextHp!=null?('♥ Здоровье: '+p.hp+' → '+(lethal?'СМЕРТЬ!':nextHp)):('♥ Сейчас: '+p.hp)
    const noteText=d.meta.effect==='weak'?'Доп. эффект: вялая палочка':d.meta.effect==='drop'?'Доп. эффект: сброс карты':d.meta.effect==='discard5'?'Доп. эффект: сброс карты 5+':d.meta.effect==='one'?'Доп. эффект: жизни до 1':''
    const defButtons=d.options.map((x,i)=>{
     if(i===0)return ''
     const label=x.token!=null?defHint(x.token):defHint(x.card)
     const imgHtml=x.token!=null?skull(x.token):pic(x.card)
     return '<button class="def-card-btn" onclick="answer('+i+')">'+imgHtml+'<span>'+esc(label)+'</span></button>'
    }).join('')
    const body='<div class="def-stage"><div class="def-threat">'+(d.source?pic(d.source):'')+'<div class="def-math"><div class="def-dmg">'+dmgText+'</div><div class="def-hp'+(lethal?' lethal':'')+'">'+hpText+'</div>'+(noteText?'<div class="def-note">'+noteText+'</div>':'')+'</div></div></div>'+
     '<div class="def-opts">'+defButtons+'</div>'+
     '<div class="def-footer">'+button(dmg>0?'Принять урон (−'+dmg+')':dmg===0?'Принять (0 урона)':'Принять эффект','answer(0)','btn-danger')+button('Свернуть и осмотреть стол','collapseDecision()','')+'</div>'
    requestPanel('Твоя защита · '+attName+' атакует',turnContext()+body,'defense-box')
    return
   }
   requestPanel(esc(d.title),turnContext()+'<div class="decisions">'+(d.source?'<div class="cause">'+pic(d.source)+'Эффект карты</div>':'')+d.options.map((x,i)=>button((x.card&&x.card!==999?pic(x.card):x.token!=null?skull(x.token):'')+esc(x.label||(x.card===999?'Легенда снизу':'Выбрать')),'answer('+i+')')).join('')+'</div><div class="options" style="margin-top:16px">'+button('Свернуть и осмотреть стол','collapseDecision()','')+'</div>')
  }
  return
 }
 collapsedDecisionKey=null
 if(g.defense?.to===p.i){
  let a=g.defense,options=[...p.hand.filter(c=>db.defs.includes(c)),...p.field.filter(c=>c===36126)]
  requestPanel('Защита от атаки',pic(a.c,'style="height:220px"')+'<p>Выбери защиту или пропусти атаку</p><div class="row">'+options.map(id=>button(pic(id),'defend('+id+')','card')).join('')+'</div><p>'+(p.skulls.includes(35)&&!p.secretUsed?button('Секретик','defend(35)'):'')+(a.c>=1701&&a.c<=1709&&g.contracts?button('Взять контракт','defend(1603)'):'')+button('Принять атаку','defend(0)')+'</p>','defense-box')
 }else if(!g.defense&&g.turn===p.i&&g.dlc&&!p.gang)requestPanel('Выбери банду · '+(g.people.filter(t=>t.gang).length+1)+' из '+g.people.length,button('Выбрать случайную банду','randomBand()')+'<p>Нажми на банду, чтобы посмотреть её правила и магангстеров.</p><div class="row">'+g.gangs.map(id=>button(pic(id),'readGang('+id+')','card')).join('')+'</div>','gangpick')
}
function defend(id){send('defend',{id})}
const gangNotes={
 1700:'За каждую полученную карту стоимостью от 5 призываешь случайного магангстера. Враги могут спасаться контрактами.',
 1710:'Каждый свой ход можешь призвать одного магангстера на выбор.',
 1713:'Сыграй тварь или карту защиты, чтобы призвать магангстера. У тебя три Чумовые вши для покупки.',
 1719:'Сыграй волшебника, чтобы призвать Мишку. Разыгранные беспределы тоже вызывают Мишек.',
 1726:'Собери под контролем три типа карт. Легенда-сокровище даёт сразу два.',
 1730:'Призывай за два и за четыре сокровища или заклинания. Начинаешь с Гробом Марли.',
 1735:'Шальная магия призывает магангстеров по рангу, начиная с низшего.'
}
function readGang(id){
 const stock=g.gangRosters[id],members=[...new Set(stock)]
 panel(esc(cardNames[id]),'<div class="gang-book">'+pic(id)+'<div><p>'+esc(gangNotes[id])+'</p><div class="gang-roster">'+members.map(c=>stockPic(c,stock)).join('')+'</div></div></div>'+'<div class="options">'+button('Назад',g.turn===p.i?'promptAction(true)':'browseGangs()')+(g.turn===p.i&&g.gangs.includes(id)?button('Выбрать банду','pickGang('+id+')','primary'):'')+'</div>','gang-preview')}
function pickGang(id){send('gang',{id})}
let catGroup='',catQuery='',catSet=''
function setCatGroup(v){catGroup=v;document.querySelectorAll('.cat-chips button').forEach(b=>b.classList.toggle('active',b.dataset.g===v));catalogList()}
function encyclopedia(keepFilters=false){
 if(!keepFilters){catGroup='';catQuery='';catSet=''}
 const groups=[['','Все'],['Основная колода','Основная'],['Колода легенд','Легенды'],['Беспределы','Беспределы'],['Фамильяры','Фамильяры'],['Банды','Банды'],['Затравки','Затравки'],['Вялые','Палочки / Магия'],['Задушевный','Контракт / Вошь / Знак']]
 const chips='<div class="cat-chips">'+groups.map(([v,t])=>'<button data-g="'+esc(v)+'" class="'+(v===catGroup?'active':'')+'" onclick="setCatGroup(&quot;'+esc(v)+'&quot;)">'+t+'</button>').join('')+'</div>'
 panel('Каталог карт','<div class="catalog-bar"><input id="find" value="'+esc(catQuery)+'" oninput="catQuery=this.value;catalogList()" placeholder="Поиск по названию, номеру или группе…"><select id="category" onchange="catSet=this.value;catalogList()"><option value="">Все наборы</option><option '+(catSet==='Крутагидон'?'selected':'')+'>Крутагидон</option><option '+(catSet==='Братство конца'?'selected':'')+'>Братство конца</option></select><span class="chip" id="cat-count">0</span></div>'+chips+'<div class="catalog-grid" id="catalog"></div>','catalog-modal')
 catalogList()
}
function catalogList(){
 const q=($('#find')?.value??catQuery).toLowerCase(),k=$('#category')?.value??catSet
 const match=Object.entries(db.files).filter(([id,path])=>{
  if(k&&!path.startsWith(k))return false
  if(catGroup){
   if(catGroup==='Задушевный'){if(!/Задушевный|Чумовая|Разрывной/.test(path))return false}
   else if(!path.includes(catGroup))return false
  }
  return (path+' '+id+' '+cardLabel(+id)).toLowerCase().includes(q)
 }).sort((a,b)=>Number(a[0])-Number(b[0]))
 const cnt=$('#cat-count');if(cnt)cnt.textContent=match.length+' карт'
 $('#catalog').innerHTML=match.map(([id])=>{
  const c=+id,cost=db.cost?.[c],vp=db.vp?.[c],cp=db.copies?.[c]||1
  const meta='<div class="catalog-meta">'+(cost!=null&&cost>0?'<span>⚡'+cost+'</span>':'')+(vp!=null&&vp!==0?'<span>★'+vp+'</span>':'')+'<span>×'+cp+'</span></div>'
  return '<div class="catalog-card">'+button(pic(c,'loading="lazy"'),'inspect('+c+',-1)','card')+'<small>'+esc(cardLabel(c))+'</small>'+meta+'</div>'
 }).join('')||'<p style="grid-column:1/-1;color:#cbb8de">Ничего не найдено</p>'
}
function controls(){
 let hubBtn=room?.roomId?button('В главное меню','backToHub()'):''
 let buttons=hubBtn+(room.host?button(room.paused?'Возобновить':'Пауза','send(&quot;pause&quot;)')+button('Вернуться в лобби','rematch()')+(g.phase==='play'?button('Завершить досрочно','early()'):''):'')
 let missing=[...room.offline,...room.ignored]
 return buttons+(room.host?missing.map(i=>button('Вернуть · '+esc(room.users[i].name),'recover('+i+')')+(room.offline.includes(i)&&g.phase==='play'?button('Пропускать ходы · '+esc(room.users[i].name),'ignore('+i+')'):'')).join(''):'')
}
function previews(){setPref('krut.zoom',getPref('krut.zoom','on')==='off'?'on':'off');settings()}
function devSend(op,fields={}){if(!room?.dev||!room?.host)return toast('Доступно только с --local');send('dev',{op,...fields})}
function devPanel(){
 if(!room?.dev||!room?.host||g?.phase!=='play')return
 const opts=g.people.map(x=>'<option value="'+x.i+'">'+esc(x.name)+' (♥'+x.hp+', ⚡'+x.power+')</option>').join('')
 const givePresets=[[36005,'Шальная'],[36104,'Грешок'],[36120,'Защита'],[36126,'Яйца'],[36151,'Ктулху'],[1629,'Скейт'],[1632,'Сундук'],[1639,'Щит'],[1616,'Меч']].map(([id,l])=>button(l+' ('+id+')','$(&quot;#dev-card&quot;).value='+id)).join('')
 const mayPresets=[[36401,'B:6♥ сильн.'],[36406,'G:обмен ♥'],[36414,'O:свои атаки'],[36416,'Q:рынок'],[36417,'R:обмен жетонов'],[1610,'Сброс (DLC)']].map(([id,l])=>button(l,'devSend(&quot;mayhem&quot;,{id:'+id+'})')).join('')
 const body='<div class="dev-form">'+
  '<p style="font-size:13px;color:#d6b8f5;margin:0">Только в режиме <code>--local</code>. На Radmin VPN этот режим отключён на сервере.</p>'+
  '<div class="dev-box"><h4>1. Выдать карту игроку</h4><div class="dev-row"><select id="dev-target">'+opts+'</select><input id="dev-card" type="number" value="36005" placeholder="ID карты"><select id="dev-zone"><option value="hand">Рука</option><option value="deck">Верх колоды</option><option value="discard">Сброс</option><option value="field">Постоянки</option><option value="crew">Банда (на столе)</option><option value="hide">Притон</option></select>'+button('Выдать','devSend(&quot;give&quot;,{target:Number($(&quot;#dev-target&quot;).value),id:Number($(&quot;#dev-card&quot;).value),zone:$(&quot;#dev-zone&quot;).value})','primary')+'</div><div class="dev-chips">'+givePresets+'</div></div>'+
  '<div class="dev-box"><h4>2. Статы и ход игрока</h4><div class="dev-row"><label>HP <input id="dev-hp" type="number" min="0" max="25" value="'+p.hp+'"></label><label>Мощь <input id="dev-pow" type="number" min="0" max="99" value="'+p.power+'"></label><label>Смерти <input id="dev-dth" type="number" min="0" max="20" value="'+p.deaths+'"></label></div><div class="dev-row" style="margin-top:8px">'+button('Применить HP/Мощь/Смерти','devSend(&quot;set&quot;,{target:Number($(&quot;#dev-target&quot;).value),hp:Number($(&quot;#dev-hp&quot;).value),power:Number($(&quot;#dev-pow&quot;).value),deaths:Number($(&quot;#dev-dth&quot;).value)})','primary')+button('Дать приз','devSend(&quot;set&quot;,{target:Number($(&quot;#dev-target&quot;).value),prize:true})')+button('Передать ход','devSend(&quot;setTurn&quot;,{target:Number($(&quot;#dev-target&quot;).value)})')+'</div></div>'+
  '<div class="dev-box"><h4>3. Беспредел, легенда, барахолка, жетон</h4>'+
  '<div class="dev-row"><input id="dev-mayhem" type="number" value="36401" placeholder="ID беспредела">'+button('Запустить беспредел','devSend(&quot;mayhem&quot;,{id:Number($(&quot;#dev-mayhem&quot;).value)})','primary')+'</div><div class="dev-chips">'+mayPresets+'</div>'+
  '<div class="dev-row" style="margin-top:10px"><input id="dev-leg" type="number" value="'+(g.dlc?1632:36162)+'" placeholder="ID легенды">'+button('Наверх легенд','devSend(&quot;legend&quot;,{id:Number($(&quot;#dev-leg&quot;).value)})')+'<input id="dev-mkt" type="number" value="36104" placeholder="ID для рынка">'+button('В слот 1','devSend(&quot;market&quot;,{id:Number($(&quot;#dev-mkt&quot;).value),slot:0})')+'</div>'+
  '<div class="dev-row" style="margin-top:10px"><input id="dev-sk" type="number" min="0" max="49" value="35" placeholder="0–49"><label style="font-size:13px;display:flex;align-items:center;gap:5px"><input id="dev-sk-trig" type="checkbox"> с эффектом</label>'+button('Выдать жетон','devSend(&quot;skull&quot;,{target:Number($(&quot;#dev-target&quot;).value),id:Number($(&quot;#dev-sk&quot;).value),trigger:$(&quot;#dev-sk-trig&quot;).checked})')+'</div></div>'+
  '<div class="dev-box"><h4>4. Сброс зависшего выбора</h4><div class="dev-row">'+button('Очистить очередь решений / защиты','devSend(&quot;clearPending&quot;)','btn-danger')+'</div></div>'+
  '</div>'
 panel('Режим разработчика',body,'drawer')
}
function settings(){
 const zOn=getPref('krut.zoom','on')!=='off',zSz=getPref('krut.zoomSize','m'),am=animMode(),mu=isMuted()
 const grid='<div class="settings-grid">'+
  '<div class="set-card"><label>Звуковые эффекты <b id="val-sfx">'+Math.round(volVal('sfx')*100)+'%</b></label><input type="range" min="0" max="100" value="'+Math.round(volVal('sfx')*100)+'" oninput="setVol(&quot;sfx&quot;,this.value)">'+
  '<label style="margin-top:12px">Уведомления <b id="val-alert">'+Math.round(volVal('alert')*100)+'%</b></label><input type="range" min="0" max="100" value="'+Math.round(volVal('alert')*100)+'" oninput="setVol(&quot;alert&quot;,this.value)">'+alertControls()+'</div>'+
  '<div class="set-card"><label>Скорость анимаций</label><div class="seg">'+
  [['normal','×1'],['fast','×2'],['off','Выкл']].map(([v,t])=>button(t,'setAnim(&quot;'+v+'&quot;)',am===v?'active':'')).join('')+
  '</div><label style="margin-top:12px">Увеличение карт</label><div class="seg">'+
  button(zOn?'Вкл':'Выкл','previews()',zOn?'active':'')+
  [['s','М'],['m','С'],['l','Б']].map(([v,t])=>button(t,'setZoomSize(&quot;'+v+'&quot;)',zSz===v?'active':'')).join('')+
  '</div><div class="seg" style="margin-top:12px">'+
  button(mu?'Вкл. звук':'Выкл. звук','toggleMute()',mu?'':'active')+
  button('Тест звука','AudioFX.unlock();AudioFX.play(&quot;legend&quot;)')+
  '</div></div></div>'
 panel('Партия','<p style="margin:0 0 8px">Игра сохраняется на компьютере хоста после каждого действия.</p>'+grid+preferences()+'<div class="prefs-line"><label>Задержка увеличения <input type="range" min="100" max="800" step="10" value="'+Number(getPref('arena.delay','270'))+'" oninput="setPref(&quot;arena.delay&quot;,this.value)"></label></div><div class="options">'+controls()+button('Каталог карт','encyclopedia()')+button('К столу','closePanel()','primary')+'</div>')
}
function rematch(){if(g.phase==='end'||confirm('Вернуться в лобби всей компанией? Текущая партия завершится.'))send('rematch')}
function recover(index){send('recover',{index})}
function quickSigns(){send('signs')}
function resetRoom(){if(confirm('Заменить текущее сохранение и открыть новое лобби?'))send('reset')}
function early(){if(confirm('Завершить партию и показать текущие очки?'))send('finish')}
function ignore(index){send('ignore',{index})}

// === Results Screen with Podium, VP Breakdown, Decks & Titles ===
function assignTitles(rows){
 const map=new Map(rows.map((_,i)=>[i,[]]))
 const pick=(fn,label,min=1)=>{
  let best=null,bestV=min-1
  rows.forEach((r,i)=>{const v=fn(r);if(v>bestV){bestV=v;best=i}})
  if(best!==null)map.get(best).push(label)
 }
 pick(r=>r.stats?.dmgDealt||0,'Архимаг Разрушения',10)
 pick(r=>r.legends||0,'Король Легенд',2)
 pick(r=>r.kills||0,'Палач Арены',2)
 pick(r=>r.deaths||0,'Мастер Воскрешений',2)
 pick(r=>r.stats?.healed||0,'Бессмертная Губка',10)
 pick(r=>r.stats?.bought||0,'Шопоголик',5)
 pick(r=>r.stats?.maxHit||0,'Снайпер Хаоса',8)
 pick(r=>r.stats?.defenses||0,'Несокрушимый',3)
 if(rows.length>1&&rows.some(r=>(r.deaths||0)>0)){
  const minD=Math.min(...rows.map(r=>r.deaths||0))
  const surv=rows.findIndex(r=>(r.deaths||0)===minD)
  if(surv>=0&&!map.get(surv).includes('Мастер Воскрешений'))map.get(surv).push('Выживший')
 }
 return rows.map((_,i)=>map.get(i)[0]||'Боевой Маг')
}
function formatDur(ms){
 if(!(ms>0))return '—'
 const s=Math.max(1,Math.round(ms/1000)),m=Math.floor(s/60)
 return m+':'+String(s%60).padStart(2,'0')
}
function resultsTabHtml(rows,titles){
 if(resTab==='overview'){
  return '<table class="res-table"><thead><tr><th>Игрок</th><th>Титул</th><th>ПО</th><th>Легенды</th><th>Убийства</th><th>Смерти</th><th>Нанесено</th><th>Получено</th><th>Сыграно</th><th>Лечение</th><th>Покупки</th><th>Макс. удар</th><th>Защиты</th></tr></thead><tbody>'+
   rows.map((r,i)=>'<tr><td><b>'+(i+1)+'.</b> '+esc(r.name)+'</td><td><span class="chip">'+esc(titles[i])+'</span></td><td class="'+(r.points>=0?'res-pos':'res-neg')+'">'+r.points+'</td><td>'+r.legends+'</td><td>'+r.kills+'</td><td>'+r.deaths+'</td><td>'+(r.stats?.dmgDealt??'—')+'</td><td>'+(r.stats?.dmgTaken??'—')+'</td><td>'+(r.stats?.played??'—')+'</td><td>'+(r.stats?.healed??'—')+'</td><td>'+(r.stats?.bought??'—')+'</td><td>'+(r.stats?.maxHit??'—')+'</td><td>'+(r.stats?.defenses??'—')+'</td></tr>').join('')+'</tbody></table>'
 }
 if(resTab==='vp'){
  return '<table class="res-table"><thead><tr><th>Игрок</th><th>Карты</th><th>Легенды</th><th>Вялые палочки</th><th>Смерти (−3)</th><th>Штрафы жетонов</th><th>Итого ПО</th></tr></thead><tbody>'+
   rows.map((r,i)=>{const b=r.breakdown;if(!b)return '<tr><td>'+(i+1)+'. '+esc(r.name)+'</td><td colspan="5">—</td><td><b>'+r.points+'</b></td></tr>'
    return '<tr><td><b>'+(i+1)+'.</b> '+esc(r.name)+'</td><td class="'+(b.cards>=0?'res-pos':'res-neg')+'">'+b.cards+'</td><td class="res-pos">+'+b.legends+'</td><td class="'+(b.weak<0?'res-neg':'')+'">'+b.weak+'</td><td class="'+(b.deaths<0?'res-neg':'')+'">'+b.deaths+'</td><td class="'+(b.skulls<0?'res-neg':'')+'">'+b.skulls+'</td><td class="'+(b.total>=0?'res-pos':'res-neg')+'" style="font-size:20px">'+b.total+'</td></tr>'
   }).join('')+'</tbody></table>'
 }
 return '<div class="deck-grid">'+rows.map((r,i)=>'<div class="deck-owner"><h4>'+(i+1)+'. '+esc(r.name)+' <span class="chip">'+r.points+' ПО</span> <span class="chip">Карт: '+(r.deck?.length??'—')+'</span>'+(r.stats?.topBuy?'<span class="chip">Самая дорогая покупка: '+r.stats.topBuy.cost+'</span>':'')+'</h4><div class="row">'+(r.deck?r.deck.map(c=>card(c)).join(''):'<small>Состав недоступен</small>')+'</div></div>').join('')+'</div>'
}
function setResTab(t){
 resTab=t
 const box=$('#res-content')
 if(!box)return renderResults()
 const rows=g.results||[],titles=assignTitles(rows)
 box.innerHTML=resultsTabHtml(rows,titles)
 document.querySelectorAll('.res-tabs button').forEach((b,idx)=>b.classList.toggle('active',['overview','vp','decks'][idx]===t))
}
function renderResults(){
 const rows=g.results||[],titles=assignTitles(rows)
 const dur=g.startedAt&&g.endedAt?formatDur(g.endedAt-g.startedAt):'—'
 const totalDeaths=rows.reduce((s,r)=>s+(r.deaths||0),0)
 const podium=[1,0,2].filter(i=>rows[i]).map(i=>{
  const r=rows[i],medal=['#ffca55','#d6d0ee','#e09356'][i],glow=['#ffb23066','#c0b6e844','#dd804044'][i],pad=[68,36,14][i]
  return '<div class="pod-col" style="--medal:'+medal+';--glow:'+glow+';padding-bottom:'+pad+'px">'+(i===0?'<div class="crown-top">👑</div>':'')+av(r.avatar)+'<h3>'+(i+1)+'. '+esc(r.name)+'</h3><div class="pts">'+r.points+' ПО</div>'+(r.gang?'<small>'+esc(cardNames[r.gang])+'</small>':'')+'<div class="title-pill">'+esc(titles[i])+'</div></div>'
 }).join('')
 const tabs='<div class="res-tabs">'+[['overview','Обзор и титулы'],['vp','Подсчёт ПО'],['decks','Итоговые колоды']].map(([k,t])=>button(t,'setResTab(&quot;'+k+'&quot;)',resTab===k?'active':'')).join('')+'</div>'
 const best=rows.slice().sort((a,b)=>(b.stats?.bestTurn||0)-(a.stats?.bestTurn||0))[0]
 const record=best?.stats?.bestTurn?'<div class="record-line">Больше всего урона за ход · '+esc(best.name)+' · '+best.stats.bestTurn+' урона за ход №'+best.stats.bestRound+'</div>':''
 const content=winnerReason(rows)+record+'<div id="res-content">'+resultsTabHtml(rows,titles)+'</div>'
 const actions=button('Журнал партии','journal()')+button('Сохранить итоги','saveResults()')+(room.roomId?button('В главное меню','goHub()'):'')+(room.host?button('Сыграть ещё раз','rematch()','primary')+(room.roomId?button('Закрыть комнату','closeLobby()'):button('Новая комната','resetRoom()')):'<span class="chip">Ожидание решения хоста…</span>')
 page('Результаты','<div class="results-wrap"><center><h1>Итоги партии</h1><div class="results-meta"><span class="chip">Ходов: <b>'+g.round+'</b></span><span class="chip">Длительность: <b>'+dur+'</b></span><span class="chip">Всего смертей: <b>'+totalDeaths+'</b></span><span class="chip">'+(g.dlc?'Братство конца':'Базовая игра')+'</span></div><div class="results-podium">'+podium+'</div>'+tabs+content+'<div class="res-actions">'+actions+'</div></center></div>')
 if(animFactor())document.querySelectorAll('.pod-col .pts').forEach((el,i)=>{
  const score=parseInt(el.textContent,10)
  if(!Number.isFinite(score))return
  const start=performance.now()+i*165*animFactor(),original=el.textContent
  const tick=t=>{
   if(!el.isConnected)return
   const progress=Math.max(0,(t-start)/(860*animFactor()))
   if(progress>=1||!animFactor()){el.textContent=original;return}
   el.textContent=Math.round(score*(1-(1-progress)**3))+' ПО';requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
 })
}

// Independent of transient FX. A decision can keep its own panel underneath.
let eventGame=null,eventSeq=0,eventQueue=[],eventCount=0
const reader=document.createElement('dialog')
reader.id='eventReader'
document.body.append(reader)
reader.oncancel=e=>{e.preventDefault();advanceEvent()}
function advanceEvent(){
 eventQueue.shift();eventCount=eventQueue.length?eventCount+1:0
 if(reader.open)reader.close()
 readEvent()
}
function readEvent(){
 if(!eventQueue.length||reader.open||readingOpen())return
 const item=eventQueue[0]
 const title=item.k==='mayhem'?'Беспредел':'Групповая атака'
 reader.innerHTML='<header><strong>'+title+(eventCount+eventQueue.length>1?' · '+(eventCount+1)+' из '+(eventCount+eventQueue.length):'')+'</strong><span>Ход '+item.round+'</span></header>'+
 '<img alt="'+esc(cardLabel(item.c))+'" src="'+src(item.c)+'"><p></p>'+
 button(eventQueue.length>1?'Дальше · ещё '+(eventQueue.length-1):'Понятно','advanceEvent()','primary')
 reader.querySelector('p').textContent=item.detail||'Условия и результат доступны в журнале партии.'
 reader.showModal()
 reader.querySelector('button').focus()
}
function syncEvents(game){
 if(!game||eventGame!==game.startedAt){
  eventGame=game?.startedAt;eventSeq=game?.logSeq??game?.fxSeq??0;eventQueue=[];eventCount=0
  if(reader.open)reader.close()
  return
 }
 // The previous server version provided only FX, without numbered logs.
 if(game.logSeq==null){
  for(const ev of game.fx||[])if(ev.id>eventSeq&&(ev.t==='mayhem'||ev.t==='group'))eventQueue.push({c:ev.c,k:ev.t,round:game.round})
  eventSeq=game.fxSeq||0;readEvent();return
 }
 const fresh=game.log.filter(l=>l.seq>eventSeq).reverse()
 for(const l of fresh){
  if(l.k==='mayhem'||l.k==='group')eventQueue.push({...l})
  if(l.k==='resolved'){
   const item=eventQueue.slice().reverse().find(x=>x.c===l.c&&!x.detail)
   if(item)item.detail=l.msg
  }
 }
 eventSeq=Math.max(eventSeq,game.logSeq||0)
 if(reader.open&&eventQueue[0]?.detail)reader.querySelector('p').textContent=eventQueue[0].detail
 readEvent()
}
const isLastTurn=()=>g?.phase==='play'&&(g.finalTurn||g.tokens===0)
let lastTurnKey,finalTimer
function finalTurnNotice(){
 const alert=$('#final-alert')
 if(!isLastTurn()){alert.hidden=true;return}
 if(lastTurnKey===g.startedAt)return
 lastTurnKey=g.startedAt
 clearTimeout(finalTimer)
 alert.hidden=false
 finalTimer=setTimeout(()=>{alert.hidden=true},4700)
 AudioFX.notify('finalTurn')
}
function render(retainReading=false){
 trackAbsence()
 actionNotice()
 finalTurnNotice()
 syncEvents(g)
 if(retainReading){updateJournal();readingStatus()}
 if(!g)return lobby()
 if(g.phase==='end'){renderResults();return}
 if(g.phase==='pick')choice()
 else showTable(retainReading)
 if(!retainReading&&(room.offline.length||room.paused))showPause()
}
const awayAt=new Map()
function trackAbsence(){
 for(const x of room?.users||[]){
  const i=room.users.indexOf(x)
  if(!room.offline.includes(i))awayAt.delete(i)
  else if(!awayAt.has(i))awayAt.set(i,Date.now())
 }
}
setInterval(()=>document.querySelectorAll('[data-away]').forEach(el=>{
 const sec=Math.floor((Date.now()-(awayAt.get(+el.dataset.away)||Date.now()))/1000)
 el.textContent=Math.floor(sec/60)+' мин '+sec%60+' с'
}),1000)
function showPause(){
 panel('Пауза','<p>'+(room.paused?'Хост поставил партию на паузу.':'Ожидаем подключения · '+room.offline.map(i=>esc(room.users[i].name)+' <span data-away="'+i+'"></span>').join(', '))+'</p><div class="options">'+controls()+button('Журнал','journal()')+button('Осмотреть стол','closePanel()')+'</div>','',false)
}

// === Icons ===
const paths={
 kraken:'M5 10C3-2 21-2 19 10q5 2 3-3 5 7-3 6 6 7 3 8-1-5-6-6 5 9-2 8 4-2-2-7-6 5-2 7-7 1-2-8-5 1-6 6-3-1 3-8-8 1-3-6-2 5 3 3M7 6q0 6 4 4zM17 6q0 6-4 4z',
 crew:'M12 2a4 4 0 1 1 0 8 4 4 0 1 1 0-8M5 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M19 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M5 21v-3a7 7 0 0 1 14 0v3zM0 19v-3q0-4 5-4-2 2-2 7zM24 19v-3q0-4-5-4 2 2 2 7z',
 heart:'M12 22 2 12C-4 4 6 -2 12 5 18 -2 28 4 22 12Z',
 skull:'M5 17C-3 12 2 1 12 1s15 11 7 16v5h-3v-3h-2v3h-4v-3H8v3H5ZM5 9q0 8 6 3zM19 9l-6 3q6 5 6-3M12 14l-2 3h4z',
 bolt:'M11 1H22L14 10H20L4 24 9 14H3Z',
 cards:'M4 5L0 7l4 14 2-.5zM7 3h3v17H7zM12 2h11v18H12z',
 crown:'M1 5l6 5 5-8 5 8 6-5-3 13H4zM4 20h16v2H4z',
 sword:'M20 2h3l-2 7-11 10-5-5L16 3zM2 12l2-2 10 10-2 2-4-4-5 5-2-2 5-5z',
 shield:'M12 1 2 5v6q0 8 10 12 10-4 10-12V5zM12 5v14q7-4 7-9V7z',
 arrow:'M1 10h15l-5-5 3-3 10 10-10 10-3-3 5-5H1z',
 log:'M2 2h20v20H2zm4 4v2h12V6zm0 5v2h12v-2zm0 5v2h8v-2z',
 full:'M2 2h8v3H5v5H2zm12 0h8v8h-3V5h-5zM2 14h3v5h5v3H2zm17 0h3v8h-8v-3h5z',
 reset:'M4 7A10 10 0 1 1 2 15h3a7 7 0 1 0 2-6l4 3H1V2z',
 help:'M10 17v-2c0-5 6-4 6-8s-8-4-8 1H4C4-2 20-2 20 7c0 6-6 6-6 10zM10 19h4v4h-4z',
 star:'M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z',
 dev:'M21 7.5a5.5 5.5 0 0 1-7.4 5.2L6.4 19.9a2 2 0 1 1-2.8-2.8l7.2-7.2A5.5 5.5 0 0 1 16.5 3l-3 3 2.5 2.5 3-3a5.5 5.5 0 0 1 2 2z',
 sound:'M3 9h4l5-4v14l-5-4H3zm12-2a6 6 0 0 1 0 10m3-13a10 10 0 0 1 0 16M15.5 7.5c1.8 1.8 1.8 7.2 0 9l-1.4-1.4c1-.9 1-5.3 0-6.2z',
 mute:'M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5M14.6 9.6l1.4-1.4 2.5 2.4 2.5-2.4 1.4 1.4-2.5 2.4 2.5 2.4-1.4 1.4-2.5-2.4-2.5 2.4-1.4-1.4 2.5-2.4z'}
const icon=(k,cl='')=>'<svg aria-hidden="true" class="ico '+cl+'" viewBox="0 0 24 24"><path fill-rule="evenodd" d="'+(paths[k]||paths.star)+'"/></svg>'

// === Animated Ambient Sky + Drifting Sparks ===
let skyStatic=null,particles=[],particleRaf=null,particleLast=0
function paintSky(){
 const c=$('#dust'),w=c.width=innerWidth,h=c.height=innerHeight
 const off=document.createElement('canvas');off.width=w;off.height=h
 const x=off.getContext('2d')
 let seed=127,rnd=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let n=0;n<120;n++){
  const a=rnd()*w,b=rnd()*h,r=rnd()*h*.22,gr=x.createRadialGradient(a,b,0,a,b,r)
  gr.addColorStop(0,n%3?'#ae6aff0d':'#07031144');gr.addColorStop(1,'#48296900');x.fillStyle=gr;x.fillRect(a-r,b-r,r*2,r*2)
 }
 for(let n=0;n<Math.min(18000,w*h/16);n++){x.fillStyle=rnd()>.5?'#fbcdff0d':'#06011222';x.fillRect(rnd()*w,rnd()*h,1.3,1.3)}
 for(let n=0;n<380;n++){let a=rnd()*w,b=rnd()*h,r=rnd()**4*2+.45;x.fillStyle=n%3?'#cf94ff80':'#ffb35a99';x.fillRect(a,b,r,r*1.5)}
 skyStatic=off
 c.getContext('2d').drawImage(off,0,0)
 if(!particles.length)particles=Array.from({length:44},()=>({x:Math.random()*w,y:Math.random()*h,vx:(Math.random()-.5)*14,vy:-8-Math.random()*18,r:1+Math.random()*2.3,gold:Math.random()>.55,ph:Math.random()*6.28}))
 startParticles()
}
function stopParticles(){if(particleRaf){cancelAnimationFrame(particleRaf);particleRaf=null}}
function startParticles(){
 if(particleRaf||animFactor()===0||!ui.hidden)return
 particleLast=performance.now()
 const step=now=>{
  if(animFactor()===0||!ui.hidden||!skyStatic){particleRaf=null;return}
  const dt=Math.min(0.05,(now-particleLast)/1000);particleLast=now
  const c=$('#dust'),x=c.getContext('2d'),w=c.width,h=c.height
  x.clearRect(0,0,w,h);x.drawImage(skyStatic,0,0)
  for(const pt of particles){
   pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.ph+=dt*1.8
   if(pt.y<-12){pt.y=h+10;pt.x=Math.random()*w}
   if(pt.x<-12)pt.x=w+10;if(pt.x>w+12)pt.x=-10
   const a=0.25+0.45*(0.5+0.5*Math.sin(pt.ph))
   x.globalAlpha=a;x.fillStyle=pt.gold?'#ffc864':'#cf8cff'
   x.beginPath();x.arc(pt.x,pt.y,pt.r,0,Math.PI*2);x.fill()
  }
  x.globalAlpha=1
  particleRaf=requestAnimationFrame(step)
 }
 particleRaf=requestAnimationFrame(step)
}

function seal(){
 const x=$('#seal').getContext('2d');x.translate(650,650)
 function line(a,b,c,d){x.beginPath();x.moveTo(a,b);x.lineTo(c,d);x.stroke()}
 x.strokeStyle='#c37dff8a';x.lineWidth=2;x.shadowColor='#aa52ff';x.shadowBlur=10
 for(const r of [480,489,557,560,606]){x.beginPath();x.arc(0,0,r,0,Math.PI*2);x.stroke()}
 for(let i=0;i<240;i++){x.rotate(Math.PI/120);line(0,565,0,i%5?572:589)}
 for(let i=0;i<48;i++){x.rotate(Math.PI/24);x.font='36px Segoe UI Symbol';x.textAlign='center';x.fillStyle='#ddacffa8';x.fillText('ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛋᛏᛒᛖᛗᛚᛜᛞᛟ'[i%24],0,-510)}
 // The inner star rotates independently of the outer rune ring.
 const inner=$('#star-wheel').getContext('2d')
 inner.translate(650,650);inner.strokeStyle='#efbaffb5';inner.lineWidth=2;inner.shadowBlur=8;inner.shadowColor='#b164ff'
 for(const r of [160,225,320,326,405,411]){inner.beginPath();inner.arc(0,0,r,0,Math.PI*2);inner.stroke()}
 for(let i=0;i<8;i++){
  inner.rotate(Math.PI/4);inner.beginPath();inner.moveTo(0,-468);inner.lineTo(-115,-203);inner.lineTo(115,-203);inner.closePath();inner.stroke()
  inner.beginPath();inner.arc(0,-365,13,0,Math.PI*2);inner.stroke()
 }
 for(let i=0;i<12;i++){x.rotate(Math.PI/6);x.fillStyle='#ffdc96';x.beginPath();x.moveTo(0,593);x.lineTo(7,607);x.lineTo(0,621);x.lineTo(-7,607);x.fill()}
}

// === FX Coordinator (DOM-Tracked Card Motion, Projectiles, Shields, Dice, Reveals) ===
let seenFx=null,prevRects=null,revealTimer=null,diceTimer=null
function arenaRectOf(el){
 if(!el)return null
 const a=$('#arena').getBoundingClientRect(),r=el.getBoundingClientRect()
 if(!a.width||!r.width)return null
 const kx=1920/a.width,ky=1040/a.height
 return {x:(r.left-a.left)*kx,y:(r.top-a.top)*ky,w:r.width*kx,h:r.height*ky,cx:(r.left+r.right)/2*kx-a.left*kx,cy:(r.top+r.bottom)/2*ky-a.top*ky}
}
const ptOf=r=>r?{x:r.cx,y:r.cy}:null
const liveRect=sel=>arenaRectOf(typeof sel==='string'?$(sel):sel)
const livePt=sel=>ptOf(liveRect(sel))
function playerPt(i,snap=prevRects){
 const el=$(`[data-player="${i}"] .avatar`)||$(`[data-player="${i}"]`)
 return ptOf(arenaRectOf(el))||ptOf(snap?.players?.[i])||{x:960,y:520}
}
function snapshotZone(sel){
 const map={}
 $(sel)?.querySelectorAll('.card img[data-id]').forEach(img=>{
  const r=arenaRectOf(img);if(!r)return
  ;(map[img.dataset.id]??=[]).push(r)
 })
 return map
}
function takePrevRect(snap,zone,c){
 const list=snap?.[zone]?.[c]
 return list&&list.length?list.shift():null
}
function captureRects(){
 const players={}
 for(let i=0;i<(g?.people?.length||0);i++){
  const el=$(`[data-player="${i}"] .avatar`)||$(`[data-player="${i}"]`)
  const r=arenaRectOf(el);if(r)players[i]=r
 }
 prevRects={
  players,
  deck:liveRect('.stack.left .card'),
  trash:liveRect('#trash'),
  legend:liveRect('#legend .card'),
  magic:liveRect('#magic .card'),
  handZone:liveRect('#hand'),
  playedZone:liveRect('#played'),
  hand:snapshotZone('#hand'),
  market:snapshotZone('#market'),
  band:snapshotZone('#band'),
  played:snapshotZone('#played')
 }
}
function findLastUnclaimedCard(zoneSel,c){
 const imgs=[...document.querySelectorAll(`${zoneSel} .card img[data-id="${c}"]`)]
 for(let k=imgs.length-1;k>=0;k--){
  const btn=imgs[k].closest('.card')
  if(btn&&!btn.dataset.fxLanded)return btn
 }
 return null
}
function hideUntilArrive(el,ms){
 if(!el)return
 el.dataset.fxLanded='1'
 el.style.opacity='0'
 const reveal=()=>{el.style.opacity='';delete el.dataset.fxLanded}
 setTimeout(reveal,Math.max(90,ms))
}
function spawnFx(el,kf,dur,delay=0){
 const f=animFactor();if(!f){el.remove();return}
 $('#fx-layer').append(el)
 const anim=el.animate(kf,{duration:Math.max(90,dur*f),delay:delay*f,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'})
 anim.onfinish=()=>el.remove()
}
function flyCard(c,from,to,dur=340,h=150,toH=h){
 if(!from||!to||!db.files[c])return
 if(Math.hypot(to.x-from.x,to.y-from.y)<8)return
 const img=document.createElement('img');img.src=src(c);img.className='fx-fly'
 const w=Math.round(h*0.705),scale=toH/h
 Object.assign(img.style,{width:w+'px',height:h+'px',left:(from.x-w/2)+'px',top:(from.y-h/2)+'px'})
 const dx=to.x-from.x,dy=to.y-from.y,angle=dx<0?-7:7
 const color=c>=1611&&c<=1640?'#ffbc55':db.targets.includes(c)?'#ff6568':'#ca89ff'
 img.style.boxShadow='0 6px 24px '+color+'88'
 spawnFx(img,[{transform:'none'},{transform:'translate('+dx*.46+'px,'+(dy*.46-42)+'px) rotate('+angle+'deg) scale(1.09)',offset:.23},{transform:'translate('+dx+'px,'+dy+'px) scale('+scale*.94+')',offset:.76},{transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')'}],dur)
 if(enabled('detail')&&animFactor())setTimeout(()=>{if(g?.phase==='play')burstRing(to,color,4)},dur*.8*animFactor())
}
function flyBacks(from,targets,n=1){
 if(!from)return
 const count=Math.min(3,n)
 for(let j=0;j<count;j++){
  const to=Array.isArray(targets)?targets[j]||targets.at(-1):targets
  if(!to)continue
  const el=document.createElement('div');el.className='fx-back'
  Object.assign(el.style,{left:(from.x-36)+'px',top:(from.y-51)+'px'})
  spawnFx(el,[{transform:'translate(0,0) rotate(-6deg) scale(.9)',opacity:1},{transform:`translate(${to.x-from.x+(j-(count-1)/2)*12}px,${to.y-from.y}px) rotate(${(j-(count-1)/2)*5}deg) scale(.72)`,opacity:.12}],320,j*70)
 }
}
function fireBolt(from,to,reflect=false){
 if(!from||!to)return
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('class','fx-trail');svg.setAttribute('viewBox','0 0 1920 1040')
 const mx=(from.x+to.x)/2,my=(from.y+to.y)/2-90
 const path=document.createElementNS('http://www.w3.org/2000/svg','path')
 path.setAttribute('d',`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`)
 path.setAttribute('fill','none');path.setAttribute('stroke',reflect?'#6dffe8':'#ff7338');path.setAttribute('stroke-width','7');path.setAttribute('stroke-linecap','round')
 svg.append(path)
 spawnFx(svg,[{opacity:.9},{opacity:0}],420)
 const orb=document.createElement('div');orb.className='fx-bolt'+(reflect?' reflect':'')
 Object.assign(orb.style,{left:from.x+'px',top:from.y+'px'})
 const frames=Array.from({length:8},(_,k)=>{
  const t=k/7,u=1-t
  const px=u*u*from.x+2*u*t*mx+t*t*to.x,py=u*u*from.y+2*u*t*my+t*t*to.y
  return {transform:`translate(calc(-50% + ${px-from.x}px),calc(-50% + ${py-from.y}px)) scale(${1.35-0.4*Math.abs(t-0.5)})`,opacity:t>0.9?0:1}
 })
 spawnFx(orb,frames,350)
}
function shieldRipple(pt,reflect=false){
 const el=document.createElement('div');el.className='fx-shield'+(reflect?' reflect':'')
 Object.assign(el.style,{left:pt.x+'px',top:pt.y+'px'})
 spawnFx(el,[{transform:'translate(-50%,-50%) scale(.4)',opacity:.95},{transform:'translate(-50%,-50%) scale(1.25)',opacity:0}],480)
}
function burstRing(pt,color='#ffd46a',sparks=10){
 const r=document.createElement('div');r.className='fx-ring'
 Object.assign(r.style,{left:pt.x+'px',top:pt.y+'px',borderColor:color,boxShadow:`0 0 34px ${color}`})
 spawnFx(r,[{transform:'translate(-50%,-50%) scale(.3)',opacity:1},{transform:'translate(-50%,-50%) scale(1.8)',opacity:0}],540)
 for(let j=0;j<sparks;j++){
  const ang=j/sparks*Math.PI*2,dist=70+Math.random()*55
  const s=document.createElement('div');s.className='fx-spark'
  Object.assign(s.style,{left:pt.x+'px',top:pt.y+'px',background:color,boxShadow:`0 0 12px ${color}`})
  spawnFx(s,[{transform:'translate(-50%,-50%) scale(1.2)',opacity:1},{transform:`translate(calc(-50% + ${Math.cos(ang)*dist}px),calc(-50% + ${Math.sin(ang)*dist}px)) scale(.2)`,opacity:0}],520)
 }
}
function burnCard(c,pt){
 if(!db.files[c])return
 const img=document.createElement('img');img.src=src(c);img.className='fx-burn'
 Object.assign(img.style,{left:(pt.x-64)+'px',top:(pt.y-90)+'px'})
 spawnFx(img,[{transform:'scale(1) translateY(0)',opacity:.95},{transform:'scale(.78) translateY(-70px)',opacity:0,filter:'sepia(1) saturate(6) brightness(2)'}],520)
 burstRing(pt,'#ff6629',8)
}
function floatHp(i,delta){
 const el=$(`[data-player="${i}"] .avatar`)||$(`[data-player="${i}"]`);if(!el||!animFactor())return
 const strength=Math.min(1,Math.abs(delta)/8)
 el.animate([{filter:'brightness(1)'},{filter:'brightness(1.6) drop-shadow(0 0 15px '+(delta<0?'#ff365a':'#4affbb')+')',scale:String(1.06+.13*strength)},{filter:'brightness(1)',scale:'1'}],{duration:(440+230*strength)*animFactor()})
 const r=el.getBoundingClientRect(),tip=document.createElement('span')
 tip.className='hpchange';tip.style.cssText='left:'+(r.left+r.width/2)+'px;top:'+(r.top+16)+'px;color:'+(delta>0?'#87ffd0':'#ff5f74')
 tip.style.fontSize=(26+strength*22)+'px'
 tip.style.top=Math.max(100,r.top+35)+'px'
 tip.textContent=(delta>0?'+':'')+delta+' ♥';document.body.append(tip);setTimeout(()=>tip.remove(),1280)
 if(delta<0){
  const wrap=$(`[data-player="${i}"]`)
  wrap?.classList.remove('fx-shake');void wrap?.offsetWidth;wrap?.classList.add('fx-shake')
 }
}
function dieHtml(v){
 const pips={1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]}[v]||[]
 return '<div class="die">'+Array.from({length:9},(_,k)=>'<i class="'+(pips.includes(k)?'on':'')+'"></i>').join('')+'</div>'
}
function showDice(a,b,doubles){
 if(animFactor()===0)return
 const box=$('#dice-tray')
 box.className=doubles?'is-double':''
 box.innerHTML=dieHtml(a)+dieHtml(b)+'<div class="dice-meta"><b>'+(a+b)+'</b><span>'+(doubles?'ДУБЛЬ!':(a+' + '+b))+'</span></div>'
 box.hidden=false
 ;[...box.children].slice(0,2).forEach((el,i)=>el.animate([{translate:(i?65:-65)+'px -62px',rotate:(i?160:-160)+'deg'},{translate:'0 0',rotate:'0deg',offset:.55},{translate:'0 -16px',offset:.76},{translate:'0 0'}],{duration:590*animFactor()}))
 box.animate([{transform:'translateX(-50%) scale(.7) rotate(-4deg)',opacity:0},{transform:'translateX(-50%) scale(1.06) rotate(2deg)',opacity:1,offset:.35},{transform:'translateX(-50%) scale(1)',opacity:1}],{duration:Math.max(180,420*animFactor()),easing:'ease-out'})
 clearTimeout(diceTimer);diceTimer=setTimeout(hideDice,Math.round(2400*animFactor()))
}
function hideDice(){const b=$('#dice-tray');if(b)b.hidden=true}
function showReveal(kind,c,title,sub=''){
 if(animFactor()===0||!$('#shade').hidden)return
 const box=$('#reveal')
 box.className=kind
 box.innerHTML='<div class="rev-title">'+esc(title)+'</div>'+(c&&db.files[c]?pic(c):'')+(sub?'<div class="rev-sub">'+esc(sub)+'</div>':'')
 box.hidden=false
 box.animate([{transform:'translate(-50%,-50%) scale(.62)',opacity:0},{transform:'translate(-50%,-50%) scale(1.04)',opacity:1,offset:.28},{transform:'translate(-50%,-50%) scale(1)',opacity:1}],{duration:Math.max(180,380*animFactor()),easing:'cubic-bezier(.22,1,.36,1)'})
 clearTimeout(revealTimer);revealTimer=setTimeout(hideReveal,Math.round(1650*animFactor()))
}
function hideReveal(){const b=$('#reveal');if(b)b.hidden=true}

let deathQueue=[],deathCard=null
function nextDeath(){
 if(deathCard||!deathQueue.length)return
 const ev=deathQueue.shift()
 if(g?.phase!=='play'||!animFactor()){deathQueue=[];return}
 const victim=g.people[ev.to],by=g.people[ev.by]
 if(!victim)return
 const panel=document.createElement('div')
 panel.className='death-card'
 deathCard=panel
 const token=ev.token==null?'':skull(ev.token)
 panel.innerHTML='<div><b>'+esc(victim.name)+'</b><p>'+(by?'Убийца · '+esc(by.name):'Колдун погиб')+'</p><small>'+(ev.token===-1?'Закрытый секретик':ev.token!=null?'Жетон дохлого колдуна':'')+'</small><p class="revival"></p></div>'+token
 $('#live').append(panel)
 const f=animFactor()
 panel.animate([{opacity:0,translate:'0 15px'},{opacity:1,translate:'0 0'}],{duration:240*f})
 setTimeout(()=>{panel.querySelector('.revival').textContent='Воскрешение · ♥ '+ev.restore},800*f)
 let timer
 const finish=()=>{clearTimeout(timer);panel.remove();if(deathCard===panel){deathCard=null;nextDeath()}}
 panel.onpointerenter=()=>clearTimeout(timer)
 panel.onpointerleave=()=>timer=setTimeout(finish,850*f)
 panel.onclick=finish
 timer=setTimeout(finish,2500*f)
}
function processFx(game){
 if(!game?.fx)return
 if(seenFx===null){seenFx=game.fxSeq||0;return}
 const fresh=game.fx.filter(ev=>ev.id>seenFx)
 if(!fresh.length){seenFx=game.fxSeq||seenFx;return}
 seenFx=game.fxSeq||fresh.at(-1).id
 const f=animFactor()
 const snap=prevRects
 const preClaimed=new Map()
 if(f>0){
  fresh.forEach((ev,idx)=>{
   if(ev.t==='play'){
    const cardEl=findLastUnclaimedCard('#played',ev.c)
    if(cardEl){
     const delay=Math.round(idx*85*f)
     hideUntilArrive(cardEl,delay+Math.round(320*f))
     preClaimed.set(ev,cardEl)
    }
   }
  })
 }
 fresh.forEach((ev,idx)=>{
  const delay=Math.round(idx*85*f)
  setTimeout(()=>{
   if(!g||g.phase!=='play')return
   switch(ev.t){
    case 'play': {
     dramaticPlay(ev)
     AudioFX.play('card')
     const fromR=ev.who===p.i?takePrevRect(snap,'hand',ev.c):null
     const from=ptOf(fromR)||(ev.who===p.i?(livePt('#hand')||ptOf(snap?.handZone)):playerPt(ev.who,snap))
     const cardEl=preClaimed.get(ev)
     const toR=cardEl?arenaRectOf(cardEl):liveRect('#played')||snap?.playedZone
     const to=ptOf(toR)||playerPt(ev.who,snap)
     flyCard(ev.c,from,to,320,fromR?Math.round(fromR.h):150,toR&&cardEl?Math.round(toR.h):160)
     break
    }
    case 'buy': {
     const fromR=ev.from==='legend'?(snap?.legend||liveRect('#legend .card')):
      ev.from==='magic'?(snap?.magic||liveRect('#magic .card')):
      ev.from==='market'?(takePrevRect(snap,'market',ev.c)||liveRect('#market')):
      (takePrevRect(snap,'band',ev.c)||liveRect('#band')||snap?.players?.[ev.who])
     const from=ptOf(fromR)||playerPt(ev.who,snap)
     let to=null
     if(ev.dest==='played')to=livePt('#played')||ptOf(snap?.playedZone)
     else if(ev.who===p.i)to=ev.dest==='hand'?livePt('#hand'):ev.dest==='deck'?(livePt('.stack.left .card')||ptOf(snap?.deck)):(livePt('#trash')||ptOf(snap?.trash))
     if(!to)to=playerPt(ev.who,snap)
     flyCard(ev.c,from,to,360,fromR?Math.round(fromR.h):150,ev.dest==='played'?160:120)
     if(ev.from==='legend'){AudioFX.play('legend');burstRing(from,'#ffcb47',14);burstRing(to,'#ffcb47',10);showReveal('legend',ev.c,'ЛЕГЕНДА КУПЛЕНА!',g.people[ev.who]?.name||'')}
     else AudioFX.play('buy')
     break
    }
    case 'draw': {
     AudioFX.play('card')
     if(ev.who===p.i){
      const from=livePt('.stack.left .card')||ptOf(snap?.deck)||playerPt(ev.who,snap)
      const handCards=[...document.querySelectorAll('#hand .card')]
      const k=Math.min(3,ev.n||1)
      const targets=handCards.length>=k?handCards.slice(-k).map(el=>livePt(el)).filter(Boolean):[livePt('#hand')||ptOf(snap?.handZone)||playerPt(ev.who,snap)]
      flyBacks(from,targets,k)
     }else{
      const tp=playerPt(ev.who,snap)
      const badge=livePt(`[data-player="${ev.who}"] .stats`)||tp
      flyBacks({x:tp.x,y:tp.y+42},badge,ev.n||1)
     }
     break
    }
    case 'attack': {
     const toPt=ev.to!=null?playerPt(ev.to,snap):null
     if(ev.n===0){
      AudioFX.play('card')
      if(toPt)burstRing(toPt,'#9a84b8',4)
      break
     }
     AudioFX.play('attack')
     if(ev.from!=null&&toPt){
      const cardEl=ev.from===g.turn&&ev.c?[...document.querySelectorAll(`#played .card img[data-id="${ev.c}"]`)].at(-1):null
      const fromPt=ptOf(cardEl?arenaRectOf(cardEl):null)||playerPt(ev.from,snap)
      fireBolt(fromPt,toPt,false)
     }
     break
    }
    case 'guard': {
     const ref=ev.kind==='reflect'
     AudioFX.play(ref?'reflect':'shield')
     const wp=playerPt(ev.who,snap)
     shieldRipple(wp,ref)
     if(ref&&ev.from!=null)fireBolt(wp,playerPt(ev.from,snap),true)
     break
    }
    case 'damage':
     if(ev.n>0){
      if(enabled('scream'))AudioFX.scream()
      else AudioFX.play('hit')
      floatHp(ev.to,-ev.n)
     }
     break
    case 'heal':
     AudioFX.play('heal')
     if(ev.n>0){floatHp(ev.to,ev.n);burstRing(playerPt(ev.to,snap),'#6bffbe',6)}
     break
    case 'death': {
     AudioFX.play('death')
     const revive=fresh.slice(idx+1).find(x=>x.t==='revive'&&x.to===ev.to)
     if(revive&&f){
      deathQueue.push({...ev,restore:revive.hp});nextDeath()
      $('[data-player="'+ev.to+'"] .avatar')?.animate([{filter:'grayscale(1)',scale:'.82'},{filter:'grayscale(1)',offset:.62},{filter:'brightness(2)'},{filter:'none',scale:'1'}],{duration:1250*f})
     }
     const pt=playerPt(ev.to,snap),sk=document.createElement('div');sk.className='fx-skull';sk.textContent='💀'
     Object.assign(sk.style,{left:pt.x+'px',top:pt.y+'px'})
     spawnFx(sk,[{transform:'translate(-50%,-50%) scale(.4)',opacity:0},{transform:'translate(-50%,-50%) scale(1.3)',opacity:1,offset:.3},{transform:'translate(-50%,-65%) scale(1.1)',opacity:0}],850)
     burstRing(pt,'#ff3850',12)
     break
    }
    case 'revive':
     burstRing(playerPt(ev.to,snap),'#7dffd0',8)
     break
    case 'prize': {
     const to=playerPt(ev.to,snap)
     if(ev.from>=0){
      const from=playerPt(ev.from,snap),cr=document.createElement('div');cr.className='fx-crown';cr.textContent='👑'
      Object.assign(cr.style,{left:from.x+'px',top:from.y+'px'})
      spawnFx(cr,[{transform:'translate(-50%,-50%) scale(1.2)',opacity:1},{transform:`translate(calc(-50% + ${to.x-from.x}px),calc(-50% + ${to.y-from.y}px)) scale(1.1)`,opacity:0}],620)
     }
     burstRing(to,'#ffcc4d',12)
     break
    }
    case 'dice':
     AudioFX.play('dice');showDice(ev.a,ev.b,ev.doubles)
     break
    case 'mayhem':
     AudioFX.play('mayhem')
     break
    case 'group':
     AudioFX.play('mayhem')
     break
    case 'legendGain':
     AudioFX.play('legend');burstRing(playerPt(ev.who,snap),'#ffd056',12);showReveal('legend',ev.c,'НОВАЯ ЛЕГЕНДА!',g.people[ev.who]?.name||'')
     break
    case 'trash': {
     const tr=ev.who===p.i?(takePrevRect(snap,'hand',ev.c)||takePrevRect(snap,'played',ev.c)):null
     const pt=ptOf(tr)||ptOf(takePrevRect(snap,'market',ev.c))||(ev.who!=null?playerPt(ev.who,snap):livePt('#played'))
     if(pt)burnCard(ev.c,pt)
     break
    }
    case 'summon':
     AudioFX.play('card');burstRing(playerPt(ev.who,snap),'#cb7eff',8)
     break
   }
  },delay)
 })
}

// === Targeting Arrow Overlay ===
const stat=(key,v,cl='')=>'<span class="stat '+cl+'">'+icon(key)+v+'</span>'
let targeting=null,previousHealth,paintTimer,shownTurn
function clearAimArrow(){
 const s=$('#aim-svg'),b=$('#aim-badge'),d=$('#aim-dim')
 if(s)s.innerHTML=''
 if(b)b.hidden=true
 if(d)d.hidden=true
}
function aimOriginPt(){
 if(!targeting)return {x:960,y:860}
 const sel=targeting.action==='strike'?$('#band .card.selected'):$('#hand .card.selected')
 const r=arenaRectOf(sel);return r?{x:r.cx,y:r.cy}:{x:960,y:860}
}
function arenaPos(cx,cy){
 const r=$('#arena').getBoundingClientRect()
 if(!r.width||!r.height)return {x:960,y:520}
 return {x:(cx-r.left)*(1920/r.width),y:(cy-r.top)*(1040/r.height)}
}
function drawAimArrow(tx,ty,hoveredPlayer=null){
 const svg=$('#aim-svg'),badge=$('#aim-badge');if(!svg||!targeting)return
 const st=aimOriginPt(),mx=(st.x+tx)/2,my=Math.min(st.y,ty)-75
 const ang=Math.atan2(ty-my,tx-mx),len=22
 const ax1=tx-len*Math.cos(ang-0.42),ay1=ty-len*Math.sin(ang-0.42)
 const ax2=tx-len*Math.cos(ang+0.42),ay2=ty-len*Math.sin(ang+0.42)
 const col=hoveredPlayer!=null?'#ff3656':'#ff5f6e'
 svg.innerHTML='<path d="M '+st.x+' '+st.y+' Q '+mx+' '+my+' '+tx+' '+ty+'" fill="none" stroke="'+col+'55" stroke-width="14" stroke-linecap="round"/><path d="M '+st.x+' '+st.y+' Q '+mx+' '+my+' '+tx+' '+ty+'" fill="none" stroke="'+col+'" stroke-width="5" stroke-dasharray="14 10" stroke-linecap="round"/><path d="M '+ax1+' '+ay1+' L '+tx+' '+ty+' L '+ax2+' '+ay2+'" fill="none" stroke="'+col+'" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'
 if(hoveredPlayer!=null){
  const est=estimateDamage(targeting,g.people[hoveredPlayer])
  if(est){
   badge.textContent=(est.lethal?'☠ ':'')+est.text
   badge.className=(est.lethal?'lethal ':'')+(ty<125?'below':'')
   badge.style.left=tx+'px';badge.style.top=(ty<125?(ty+56):(ty-24))+'px'
   badge.hidden=false
   return
  }
 }
 badge.hidden=true
}
$('#arena').addEventListener('mousemove',e=>{
 if(!targeting||!ui.hidden)return
 const pt=arenaPos(e.clientX,e.clientY)
 const pEl=e.target.closest('[data-player]')
 if(pEl){
  const idx=+pEl.dataset.player
  if(canTarget(g.people[idx])){
   const pp=playerPt(idx)
   drawAimArrow(pp.x,pp.y,idx);return
  }
 }
 drawAimArrow(pt.x,pt.y,null)
})

function resizeTable(){
 const ratio=Math.min(board.clientWidth/1920,board.clientHeight/1052)
 $('#arena').style.transform='translate(-50%,-50%) scale('+ratio+')'
 $('#arena').style.setProperty('--extent',board.clientWidth/ratio+'px')
 clearTimeout(paintTimer);paintTimer=setTimeout(()=>{if(ui.hidden)paintSky()},120)
}
addEventListener('resize',resizeTable)
resizeTable();seal()
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Для полноэкранного режима нажми F11')}}
function assistance(){
 panel('Управление столом','<p>Наведи курсор на карту, чтобы прочитать её. Правая кнопка мыши открывает карту крупно.</p><p>Нажми карту в руке, чтобы сыграть. Для атаки выбери подсвеченный портрет или перетащи на него карту из руки. Нажми на свой портрет, чтобы увидеть свойства, постоянки и жетоны.</p><p>Перетащи карту на соседнюю для сортировки, в центр для розыгрыша или с барахолки в сброс для быстрой покупки. Пробел — сыграть обычные знаки. Ctrl+Enter — завершить ход. Esc — закрыть окно или отменить выбор цели.</p><p>Ход '+g.round+' · В основной колоде '+g.mainCount+' · Легенд '+g.legendCount+' · Жетонов '+g.tokens+'</p>'+button('К столу','closePanel()','primary'))
}
function peek(c,url){const z=$('#zoom');z.src=url||src(c);Object.assign(z.style,{display:'block',height:'min(760px,85%)',top:'50%',left:'50%',transform:'translate(-50%,-50%)',pointerEvents:'auto',cursor:'zoom-out'});z.onclick=hideDetail;readingStatus()}
function hideDetail(){$('#zoom').removeAttribute('style');$('#zoom').onclick=null;resumeTableAfterReading()}
function cardInHand(k){
 const c=p.hand[k]
 if(g.choice&&g.turn===p.i&&!g.decision&&!g.defense&&!room.paused&&!room.offline.length)return send('discard',{index:k})
 if(!mine())return inspect(c)
 if(p.hand.includes(1603)&&c!==1603)return toast('Сначала сыграй задушевный контракт')
 if(c===36005)return inspect(c,1,k)
 if(db.targets.includes(c))return choosePortrait('play',k,c)
 play(k)
}
function choosePortrait(action,k,c){
 closePanel()
 targeting=targeting?.action===action&&targeting.k===k?null:{action,k,c}
 drawTable()
 if(targeting){const st=aimOriginPt();drawAimArrow(st.x,st.y-120,null)}
}
function canTarget(x,item=targeting){
 if(!item)return true
 if(x.i===p.i)return [36006,1626].includes(item.c)
 if(item.c===36005)return !!(x.deckCount||x.discard.length)
 return item.c!==36102||[1,g.people.length-1].includes(Math.abs(p.i-x.i))
}
function portrait(i){
 if(!targeting)return field(i)
 if(!mine()||!canTarget(g.people[i]))return
 const {action,k}=targeting;cancelAim();send(action,{index:k,target:i})
}
function cancelAim(){if(targeting){targeting=null;clearAimArrow();drawTable()}}
function quickCrew(i){
 const c=p.crew[i]
 if(!mine()||p.used.includes(i))return inspect(c)
 if(c===1723)return bear(i)
 if(c===1732)return g.tokens>0?inspectSacrifice(i):inspect(c)
 if(c===1717&&!gangCanStrike(c))return toast('Сначала сыграй карту защиты в этом ходу')
 if(c===1733&&!gangCanStrike(c))return toast('Для атаки нужен второй магангстер')
 if([1705,1737].includes(c)){const foe=g.people.find(x=>x.i!==p.i);if(foe)return strike(i,foe.i)}
 if(db.gangAttacks.includes(c))return choosePortrait('strike',i,c)
 inspect(c)
}
function inspectSacrifice(i){panel('Пожертвовать магангстером?',pic(1732)+'<div class="options">'+button('Отмена','closePanel()')+button('Пожертвовать','sacrifice('+i+')','primary')+'</div>')}
function tableCard(c,action,style='',buyable=false,cl=''){
 const val=price(c)
 return '<button class="card '+cl+(buyable&&mine()&&p.power>=val?' can':'')+'" style="'+style+'" aria-label="Карта '+c+(buyable?' за '+val+' мощи':'')+'" onclick="'+(action||'inspect('+c+')')+'">'+pic(c)+(buyable?'<span class="price '+(val<db.cost[c]?'sale':val>db.cost[c]?'tax':'')+'">'+icon('bolt')+val+'</span>':'')+'</button>'
}
function shop(title,id,ids,size){
 return '<div class="shop '+id+'"><div class="label">'+title+'<small>· '+({market:g.mainCount,legend:g.legendCount,magic:g.magic})[id]+'</small></div><div class="row" id="'+id+'">'+Array.from({length:size},(_,i)=>ids[i]?tableCard(ids[i],'shopClick('+ids[i]+')','',true):'<div class="vacant">'+(id==='legend'&&!g.legendCount||id==='magic'?'Пусто':'В начале хода')+'</div>').join('')+'</div></div>'
}
function stats(x,self){
 const crew=g.dlc&&x.crew?.length?'<span class="stat crew-count" title="'+esc('Магангстеры · '+x.crew.map((c,i)=>cardLabel(c)+(x.used?.includes(i)?' ✓':'')).join(', '))+'" aria-label="Магангстеры · '+x.crew.length+'">'+icon('crew')+x.crew.length+'</span>':''
 return '<div class="stats'+(crew&&[x.hp,x.handCount,x.skulls.length,x.crew.length].filter(v=>v>=10).length>2?' dense':'')+'">'+stat('heart',x.hp,'hp')+stat('cards',x.handCount)+stat('skull',x.skulls.length)+crew+'</div>'
}
const rlyehText='Р’льех · Уничтоженные карты владельца Ктулху попадают в сброс выбранного врага.'
const hasRlyeh=x=>g.rlyehOwner!=null?g.rlyehOwner===x.i:x.ownsCthulhu
function person(x,self=false){
 const mark=hasRlyeh(x)?'<span class="rlyeh" title="'+rlyehText+'">'+icon('kraken')+'Р’льех</span>':''
 const name=esc(x.name),status=room.offline.includes(x.i)||room.ignored?.includes(x.i)
 const cls=(self?'':'foe')+(g.turn===x.i?' current':'')+(g.decision?.waiting?.includes(x.i)?' choosing':'')+(g.prize===x.i?' has-prize':'')+(x.hp<=5?' lowhp':'')
 return '<button '+(self?'id="self"':'')+' data-player="'+x.i+'" class="'+cls+'" '+(canTarget(x)?'':'disabled')+' onclick="portrait('+x.i+')" title="'+name+' · Рука '+x.handCount+' · Сброс '+x.discard.length+' · Постоянки '+(x.field.length+Number(!!mark))+'">'+av(x.avatar,mark)+'<div><div class="name"><span>'+name+'</span>'+(g.prize===x.i?'<span class="prize-tag">'+icon('crown','amber')+'</span>':'')+(status?'<small class="hp">офлайн</small>':'')+'</div>'+(self?'':'<div class="meter"><div style="width:'+Math.max(0,Math.min(100,x.hp*4))+'%"></div></div>')+stats(x,self)+'</div></button>'
}
function crewButton(c,i){
 const used=p.used.includes(i)
 const ready=mine()&&!used&&(gangCanStrike(c)||c===1723||c===1732&&g.tokens>0)
 const selected=targeting?.action==='strike'&&targeting.k===i
 const label=esc(cardLabel(c)+(used?' · уже действовал':ready?' · готов к действию':''))
 return '<button class="card'+(used?' spent':ready?' ready':'')+(selected?' selected':'')+'" aria-label="'+label+'" onclick="quickCrew('+i+')">'+pic(c)+(used?'<span class="crew-mark">✓</span>':ready?'<span class="crew-mark">'+icon(db.gangAttacks.includes(c)?'sword':'bolt')+'</span>':'')+'</button>'
}
function side(){
 let content='',action='',title='',extra=''
 if(g.dlc&&p.gang){
  const n=p.crew.length
  title=icon('crew')+' Магангстеры · '+(n-p.used.length)+'/'+n
  content=n?p.crew.map(crewButton).join(''):tableCard(p.gang,'gang()')
  action=button('Притон и призыв','gang()','sub')
  if(canSummonHint())action=button('Призвать из притона','gang()','btn-summon')
  if(mine()&&!p.hand.includes(1603)&&p.usableSecrets?.length)extra+=button('Секретик · '+p.usableSecrets.length,'field()','btn-summon')
 }else if(!g.dlc){
  title=p.bought?'Постоянки · '+p.field.length:'Фамильяр'
  content=(!p.bought?tableCard(p.fam,'inspect('+p.fam+',2)','',true):'')+p.field.slice(-(p.bought?2:1)).map(c=>tableCard(c)).join('')
  if(!content)content='<span>Фамильяр куплен</span>'
  action=button('Мои свойства','field()','sub')
 }else return ''
 return '<div id="band"'+(g.dlc?' class="gang-side"':'')+'><div class="label">'+title+'</div><div class="row'+(g.dlc&&p.crew.length?' crew-grid'+(p.crew.length>3?' compact':''):'')+'" style="--cols:'+Math.ceil((p.crew?.length||1)/(p.crew?.length>3?2:1))+'">'+content+'</div>'+action+extra+'</div>'
}
function allSigns(){if(mine()&&!targeting&&p.hand.includes(36001)&&!p.hand.includes(1603))quickSigns()}
function turnContext(){
 const d=g.decision,others=(d?.waiting||[]).filter(i=>i!==p.i)
 return '<div class="turn-context">Ход '+g.round+' · '+esc(g.people[g.turn].name)+(others.length?'　Ещё выбирают · '+others.map(i=>esc(g.people[i].name)).join(', '):'')+'</div>'
}
function turnRibbon(active){
 const d=g.decision||g.defense,respond=d?.to===p.i||g.choice&&active===p||g.drafting&&active===p||targeting
 const mood=room.paused||room.offline.length?'paused':respond?'respond':active===p?'own':'other'
 const label=isLastTurn()?'Последний ход':g.drafting?'Выбор банд':g.between?'Между ходами':active===p?'Твой ход':'Ход '+g.round
 return '<div id="turn" class="'+mood+(isLastTurn()?' final-turn':'')+'" role="status" aria-live="polite"><div class="turn-owner">'+av(active.avatar)+'<span>'+label+'</span><b>'+esc(active.name)+'</b></div><div class="turn-task">'+instruction()+'</div></div>'
}
function instruction(){
 const active=g.turn===p.i
 if(room.paused||room.offline.length)return button('Пауза · управление партией','settings()')
 if(g.decision||g.defense){
  const d=g.decision||g.defense
  if(d.to===p.i)return button(esc(d.meta?.kind==='defense'?'Тебя атакуют · выбери защиту':d.title||'Выбери защиту')+' ›','promptAction(true)')
  const wait=(d.waiting||[d.to]).map(i=>esc(g.people[i].name)).join(', ')
  return (d.kind==='defense'?'Выбирает защиту · ':d.kind==='sealed'?'Ждём ответ · ':'Принимает решение · ')+wait
 }
 if(g.drafting)return active?button('Выбери банду ›','promptAction(true)'):button('Изучить банды · выбирает '+esc(g.people[g.turn].name),'browseGangs()')
 if(g.choice)return active?'Выбери карту в руке для сброса':'Игрок выбирает карту для сброса'
 if(!active){
  const last=g.log.find(x=>x.round===g.round&&x.who===g.turn&&['play','buy','summon'].includes(x.k))
  return last?esc(({buy:'Покупка',play:'Розыгрыш',summon:'Призыв'})[last.k]+' · '+cardLabel(last.c)):'Выбирает действие'+((g.turn+1)%g.people.length===p.i?' · ты следующий':'')
 }
 if(p.hand.includes(1603))return 'Сначала сыграй задушевный контракт'
 if(targeting)return button('Выбери цель · '+esc(cardLabel(targeting.c))+'　×','cancelAim()')
 let n=p.hand.filter(c=>c===36001).length
 return n?button('Сыграть знаки　'+icon('bolt','amber')+' +'+n,'allSigns()'):canSummonHint()?button('Призвать магангстера ›','gang()'):p.hand.length?'Сыграй карту или купи новую':'Купи карту или заверши ход'
}
let lastPower=null,lastMarket=[],lastLegend=null
function animateTable(active,fresh){
 const own=active.i===p.i,f=animFactor(),power=$('.turnbox .power b')
 surface.classList.toggle('my-move',own)
 surface.classList.toggle('last-move',isLastTurn())
 const changedLegend=lastLegend&&lastLegend!==g.legend
 const prev=lastMarket
 lastMarket=g.market.slice();lastLegend=g.legend
 if(f&&changedLegend&&g.legend){
  $('#legend .card')?.animate([{rotate:'-7deg',scale:'.75',filter:'brightness(2)'},{scale:'1.06',offset:.65},{scale:'1',rotate:'0deg',filter:'none'}],{duration:660*f})
  burstRing(livePt('#legend .card'),'#ffcb47',14)
  if(g.legendCount===1)toast('Осталась последняя легенда!')
 }
 if(f&&prev.length)$('#market').querySelectorAll('.card,.vacant').forEach((el,i)=>{
  if(prev[i]!==g.market[i])el.animate([{opacity:0,translate:'0 -14px'},{opacity:1,translate:'0 0'}],{duration:330*f})
 })
 const change=lastPower===null||fresh?0:active.power-lastPower
 lastPower=active.power
 if(!f)return
 if(change){
  power.animate([{scale:'1'},{scale:'1.38',offset:.32},{scale:'.93',offset:.7},{scale:'1'}],{duration:380*f})
  const note=document.createElement('span')
  note.className='power-change';note.textContent=(change>0?'+':'')+change
  note.style.color=change>0?'#ffce67':'#ff829c'
  power.parentNode.append(note)
  note.animate([{translate:'0 8px'},{translate:'0 -28px',opacity:0}],{duration:800*f}).onfinish=()=>note.remove()
  const legend=g.legend
  if(own&&legend&&active.power>=price(legend)&&active.power-change<price(legend))$('#legend .card')?.animate([{filter:'brightness(1)'},{filter:'brightness(1.7)'},{filter:'brightness(1)'}],{duration:700*f})
 }
 for(const x of g.people){
  const before=previousHealth?.[x.i],bar=$('[data-player="'+x.i+'"] .meter div')
  if(bar&&before!=null&&before!==x.hp)bar.animate([{width:Math.max(0,Math.min(100,before*4))+'%'},{width:bar.style.width}],{duration:540*f,easing:'ease-out'})
 }
 if(fresh){
  const ring=$('#seal').getAnimations()[0]
  if(ring){ring.updatePlaybackRate(3);setTimeout(()=>ring.updatePlaybackRate(1),680*f)}
 }
}
function drawTable(){
 const active=g.people[g.turn],own=active.i===p.i
 const ending=g.between||g.choice==='prize'
 const present=[...active.played,...active.field]
 const showing=[...(active.thisTurn??active.played)]
 if(g.decision?.playing)showing.push(g.decision.playing)
 const face=ending||g.drafting?[]:showing.filter(c=>{
  const i=present.indexOf(c);if(i<0)return false
  present.splice(i,1);return true
 })
 const stamp=g.drafting?'draft':ending?'end':g.round+'-'+g.turn
 const fresh=stamp!==shownTurn&&!g.drafting&&!ending
 shownTurn=stamp
 const waiting=g.drafting?'Выбор банды':ending?'Завершение хода':own?'Твой ход':'Сейчас ходит'
 const announcement='<div class="handoff" role="status">'+av(active.avatar)+'<div><div class="turnLabel">'+waiting+'</div><div class="turnName">'+esc(active.name)+'</div></div></div>'
 const last=g.lastPlay
 const recall=last?button('Прошлый ход · '+esc(g.people[last.i].name)+' ›','historyCards()','caption recall'):''
 const caption='<div class="turnHistory">'+(face.length?'<span>На столе · '+face.length+'</span>':'')+recall+'</div>'
 const tool=(ic,title,fn,id='',cls='')=>'<button '+(id?'id="'+id+'"':'')+' class="'+cls+'" title="'+title+'" aria-label="'+title+'" onclick="'+fn+'">'+icon(ic)+'</button>'
 const playerOrder=[...g.people.slice(p.i+1),...g.people.slice(0,p.i)]
 const d=g.decision||g.defense
 const panelTitle=room.paused||room.offline.length?'Пауза':d?.to===p.i?(d.meta?.kind==='defense'?'Защищайся':'Твой выбор'):d?'Ждём ответ':g.drafting?'Выбор банд':ending?'Конец хода':own?'Твой ход':'Ход соперника'
 const move=mine()&&!targeting&&!p.hand.includes(1603)
 const respond=!room.paused&&!room.offline.length&&(d?.to===p.i||g.drafting&&own)
 const answerLabel=g.drafting?'Выбрать банду':d?.meta?.kind==='defense'?'Выбрать защиту':'Ответить'
 $('#arena').classList.toggle('aim',!!targeting)
 $('#aim-dim').hidden=!targeting
 if(!targeting)clearAimArrow()
 const pingHtml=!room.local&&pingMs!=null?'<span id="pingIndicator" class="ping '+(pingMs<80?'':pingMs<200?'mid':'slow')+'"><i></i>'+pingMs+' мс</span>':'<span id="pingIndicator"></span>'
 const devBtn=room.dev&&room.host&&g.phase==='play'?tool('dev','Режим разработчика (--local)','devPanel()','devBtn','dev-btn'):''
 $('#live').innerHTML='<header><div class="brand"><h1>Крутагидон</h1><small>'+(g.dlc?'Братство конца':'Базовая игра')+'</small></div><div class="flex">'+playerOrder.map(x=>person(x)).join('')+'</div><div class="tools"><div class="flex">'+pingHtml+devBtn+tool(isMuted()?'mute':'sound',isMuted()?'Включить звук':'Выключить звук','toggleMute()','soundBtn',isMuted()?'muted':'')+tool('log','Партия','settings()','finish')+tool('full','На весь экран','fullscreen()')+tool('help','Правила и карты','guide()')+'</div><div class="meta-line"><span>Ход '+g.round+' · Жетоны '+g.tokens+(g.initialTokens?'/'+g.initialTokens:'')+(g.dlc&&g.people.some(t=>t.gang===1700)&&g.contracts!=null?' · Контракты '+g.contracts:'')+'</span></div></div></header>'+
 '<div id="shops">'+shop(icon('crown')+'Легенда','legend',[g.legend],1)+shop('Барахолка','market',g.market,5)+shop('Шальная магия','magic',[g.magic?36005:null],1)+'</div>'+
 '<div id="mid"><div class="feed"><h3>'+icon('log')+'Ход партии<button onclick="journal()">Все события ›</button></h3>'+g.log.slice(0,4).reverse().map(eventLine).join('')+'</div>'+
 '<div class="center"><div id="played" class="row played">'+face.map((c,i)=>tableCard(c,'','--r:'+Math.max(-3,Math.min(3,(i-(face.length-1)/2)*2))+'deg;margin-inline:'+Math.min(7,(845/face.length-142)/2)+'px')).join('')+'</div>'+(face.length?'':announcement)+caption+'</div>'+
 '<div class="turnbox"><h2>'+panelTitle+'</h2><div class="power flex">'+icon('bolt')+'Мощь <b>'+active.power+'</b></div><button id="end" class="btn" onclick="'+(respond?'promptAction(true)':'endTurn()')+'" '+(move||respond?'':'disabled')+'>'+(respond?answerLabel:move?'Завершить ход '+icon('arrow'):own?'Ждём решения':'Чужой ход')+'</button><small>Ход '+g.round+'　 ·　 Жетоны '+g.tokens+' / '+g.initialTokens+'</small></div></div>'+
 '<div id="lower">'+person(p,true)+'<div class="stack left"><button class="card" onclick="field()"><img src="Карты/Рубашки/Общая.png"></button>Колода · '+p.deckCount+'</div><div class="stack right"><button id="trash" class="card" onclick="showPile()">'+(p.discard.length?pic(p.discard.at(-1)):'↺')+'</button>Сброс · '+p.discard.length+'</div>'+
 '<div id="hand">'+orderedHand().map(({c,k},i)=>{const a=(i-(p.hand.length-1)/2)*Math.min(1,4/Math.max(1,p.hand.length-1));return tableCard(c,'cardInHand('+k+')','--y:'+a*a*1.6+'px;--r:'+a*2.15+'deg;--m:'+Math.min(-3,422/p.hand.length-81)+'px',false,targeting?.action==='play'&&targeting.k===k?'selected':'')}).join('')+'</div>'+
 side()+turnRibbon(active)+'</div>'
 for(const el of surface.querySelectorAll('#hand .card,#shops .card'))el.draggable=enabled('drag')
 if(move&&!endHints().length)$('#end').classList.add('done')
 if(fresh){
  turnIntro(active)
  if(animFactor()>0)$('#turn')?.animate([{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],{duration:280})
  if(!readingOpen()){hideDetail();clearTimeout(zoomDelay)}
  if(animFactor()>0){
   $('.handoff')?.animate([{opacity:0,transform:'translateY(12px) scale(.96)'},{opacity:1,transform:'none'}],{duration:Math.round(320*animFactor()),easing:'ease-out'})
   $('.current .avatar')?.animate([{filter:'brightness(1)'},{filter:'brightness(1.65)'},{filter:'brightness(1)'}],{duration:Math.round(740*animFactor())})
  }
 }
 animateTable(active,fresh)
 previousHealth=g.people.map(x=>x.hp)
}
function showTable(retainReading=false){
 stopDrag()
 targeting=null
 clearAimArrow()
 if(!ui.hidden||!$('#dust').width||!$('#live').children.length)paintSky()
 ui.hidden=true;drawTable()
 if(!retainReading&&!room.paused&&!room.offline.length)promptAction()
}

// Visual sorting keeps the server's hand indices intact, including duplicates.
let dragging=null,handOrder=[],handStamp=''
const surface=$('#arena')
function orderedHand(){
 const stamp=[g.startedAt,p.i,g.round].join('/')
 if(stamp!==handStamp){handStamp=stamp;handOrder=[]}
 const rest=p.hand.map((c,k)=>({c,k})),items=[]
 for(const id of handOrder){
  const pos=rest.findIndex(x=>x.c===id)
  if(pos>=0)items.push(...rest.splice(pos,1))
 }
 items.push(...rest);handOrder=items.map(x=>x.c)
 return items
}
surface.addEventListener('dragstart',e=>{
 const origin=e.target.closest('#hand .card,#shops .card')
 if(!origin||!mine()||targeting||p.hand.includes(1603)||!enabled('drag')){e.preventDefault();return}
 const c=+origin.querySelector('img').dataset.id,shop=!!origin.closest('#shops')
 if(shop&&p.power<price(c)){e.preventDefault();return}
 const pos=[...$('#hand').children].indexOf(origin),k=shop?-1:orderedHand()[pos].k
 dragging={pos,k,c,shop,game:g};hideDetail();clearTimeout(zoomDelay)
 e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(c))
 if(shop)$('#trash').classList.add('dropzone')
 else{
  if(!db.targets.includes(c)||c===36005)$('#played').classList.add('dropzone')
  if(db.targets.includes(c)||c===36005)for(const el of surface.querySelectorAll('[data-player]'))if(canTarget(g.people[+el.dataset.player],dragging))el.classList.add('drop')
 }
})
function stopDrag(){dragging=null;surface.querySelectorAll('.drop,.dropzone,.reorder').forEach(el=>el.classList.remove('drop','dropzone','reorder'))}
surface.addEventListener('dragover',e=>{
 if(!dragging)return
 const dest=e.target.closest('.drop,.dropzone,#hand .card')
 surface.querySelector('.reorder')?.classList.remove('reorder')
 if(!dest)return
 if(dest.closest('#hand')){if(dragging.shop)return;dest.classList.add('reorder')}
 e.preventDefault()
})
surface.addEventListener('drop',e=>{
 e.preventDefault()
 const el=e.target.closest('.drop,.dropzone,#hand .card'),item=dragging;stopDrag()
 if(!el||item?.game!==g||!mine())return
 if(item.shop){if(el.id==='trash'&&p.power>=price(item.c))buy(item.c);return}
 if(p.hand[item.k]!==item.c)return
 if(el.closest('#hand')){
  const to=[...$('#hand').children].indexOf(el)
  handOrder.splice(to,0,...handOrder.splice(item.pos,1));drawTable()
 }else if(el.id==='played')play(item.k)
 else if(el.dataset.player!=null&&canTarget(g.people[+el.dataset.player],item))play(item.k,+el.dataset.player)
})
document.addEventListener('dragend',stopDrag)

// Decorative layer uses table coordinates and never intercepts input.
function etchArena(){
 const c=$('#etch').getContext('2d')
 c.scale(1.2,1040/900)
 let seed=99;function rand(){return (seed=seed*16807%2147483647)/2147483647}
for(let i=0;i<125000;i++){c.fillStyle=i%2?'#ffdeec0b':'#05020b14';c.fillRect(rand()*1600,rand()*900,1,1)}
for(let i=0;i<550;i++){c.fillStyle=i%3?'#fbafef68':'#ffb869cc';c.fillRect(rand()*1600,rand()*890,rand()*2.6,rand()*2.6)}
}
function drawShards(){
 const source=$('#shards-left'),c=source.getContext('2d')
 function poly(fill,...xy){c.beginPath();for(let i=0;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);c.closePath();c.fillStyle=fill;c.fill()}
 // Wide bases continue beyond the clipped edge. All coordinates share one rock face.
 c.shadowColor='#9d3cff';c.shadowBlur=22
 function crystal(x,y,tipX,tipY,width,shade){
  c.save();c.translate(x,y)
  c.rotate(Math.atan2(tipX-x,y-tipY))
  c.scale(width,Math.hypot(tipX-x,tipY-y)/134)
  c.shadowBlur=22
  poly('#562197',-16,0,-23,-72,0,-134,24,-74,17,0)
  c.shadowBlur=0
  poly('#c891ff',0,-134,-23,-72,-5,-60)
  poly('#9043eb',0,-134,-5,-60,24,-74)
  poly('#50209e',-5,-60,24,-74,17,0,-6,0)
  poly('#ac56eb',-23,-72,-5,-60,-6,0,-16,0)
  poly('#f8cfff',0,-134,-5,-60,-8,-65)
  const tint=c.createLinearGradient(0,-134,0,0)
  tint.addColorStop(0,'#24094c00');tint.addColorStop(1,shade)
  poly(tint,-16,0,-23,-72,0,-134,24,-74,17,0)
  c.restore()
 }
 // Match the two clusters on the market and panel rows.
 crystal(-27,238,95,32,1.52,'#24064f70')
 crystal(-18,276,138,173,.89,'#24064f80')
 crystal(-12,309,57,238,.53,'#24064f75')
 crystal(-13,591,48,489,.72,'#24064f70')
 crystal(-9,614,54,570,.44,'#24064f80')
 $('#shards-right').getContext('2d').drawImage(source,0,0)
}
drawShards()

etchArena()
const enabled=k=>getPref('arena.'+k,'on')!=='off'
function arenaOption(k,t){
 return '<label><input type="checkbox" '+(enabled(k)?'checked':'')+' onchange="setPref(&quot;arena.'+k+'&quot;,this.checked?&quot;on&quot;:&quot;off&quot;);syncQuality()"> '+t+'</label>'
}
function syncQuality(){
 for(const el of document.querySelectorAll('#hand .card,#shops .card'))el.draggable=enabled('drag')
 document.body.classList.toggle('low-detail',!enabled('detail'))}
syncQuality()
function preferences(){
 return '<div class="prefs-line">'+[['scream','Крик при уроне'],['buy','Подтверждать покупку'],['drag','Перетаскивание'],['detail','Детали арены'],['motion','Переход хода']].map(x=>arenaOption(...x)).join('')+'</div><label>Напомнить перед завершением хода</label><div class="prefs-line">'+[['cards','Карты'],['money','Покупки'],['abilities','Способности']].map(x=>arenaOption(...x)).join('')+'</div>'
}
surface.addEventListener('pointermove',ev=>{
 const el=ev.target.closest('#hand .card')
 if(!el||dragging||!animFactor())return
 const b=el.getBoundingClientRect()
 el.style.setProperty('--tilt',((ev.clientX-b.left)/b.width-.5)*9+'deg')
})
surface.addEventListener('pointerover',ev=>{
 const card=ev.target.closest('#shops .card')
 if(!card||card.contains(ev.relatedTarget)||!mine())return
 const id=Number(card.querySelector('img')?.dataset.id)
 if(!id)return
 const balance=p.power-price(id)
 const hint=document.createElement('span')
 hint.className='balance';hint.textContent=balance>=0?'Останется '+balance+' ⚡':'Не хватает '+(-balance)+' ⚡'
 card.append(hint)
 card.addEventListener('pointerleave',()=>hint.remove(),{once:true})
})
function shopClick(id){
 if(mine()&&p.power<price(id)&&animFactor())$('#shops img[data-id="'+id+'"]')?.parentElement.querySelector('.price')?.animate([{translate:'0'},{translate:'-6px',color:'#ff536a'},{translate:'6px'},{translate:'0'}],{duration:240*animFactor()})
 if(mine()&&!targeting&&!p.hand.includes(1603)&&p.power>=price(id)&&!enabled('buy'))buy(id)
 else inspect(id,2)
}
function endHints(){
 const out=[],hint=(zone,text)=>out.push([zone,text])
 const left=p.hand.filter(x=>![36003,36000].includes(x)||x===36003&&p.skulls.includes(32)).length
 if(enabled('cards')&&left)hint('#hand','Карты на руке с эффектом · '+left)
 const buys=[...g.market,g.legend,g.magic?36005:null,p.lice?1600:null,!p.bought?p.fam:null].filter(c=>c&&price(c)<=p.power)
 if(enabled('money')&&buys.length)hint([p.fam,1600].includes(buys[0])?'#band':'#shops','Есть доступные покупки · мощь '+p.power)
 if(enabled('abilities')){
  if(canSummonHint())hint('#band','Можно призвать магангстера')
  if(p.crew.some((x,i)=>!p.used.includes(i)&&(gangCanStrike(x)||x===1723||x===1732&&g.tokens)))hint('#band','Есть готовые магангстеры')
  if(p.usableSecrets?.length)hint('#self','Можно раскрыть секретик')
  if(!p.bonus&&p.hp>=4&&[p.trait,p.temp,...(p.extraTraits||[])].includes(63))hint('#self','Можно потратить 4 жизни и взять карту')
  if(p.field.includes(1638)&&!p.activated)hint('#self','Доступна атака постоянки')
 }
 return out
}
function highlightZone(id){
 closePanel()
 const el=$(id);if(!el)return
 el.classList.add('pulse');setTimeout(()=>el.classList.remove('pulse'),1700)
}
function endTurn(){
 if(!mine()||targeting||p.hand.includes(1603))return
 const hints=endHints()
 if(!hints.length)return send('end')
 panel('Завершить ход?','<div class="warnings">'+hints.map(([zone,t])=>button(t+' ›','highlightZone(&quot;'+zone+'&quot;)')).join('')+'</div><div class="options">'+button('Продолжить ход','closePanel()','primary')+button('Завершить ход','send(&quot;end&quot;)')+'</div>','',false)
}
function preset(size){
 const o=optionDraft,n=Math.max(2,room.users.length)
 o.excluded=[];o.tokens=[15,20,25][size];o.baseTokens=[3*n,0,Math.min(20,5*n)][size];o.legendCount=[Math.max(3,9-n),0,13-n][size]
 renderOptions()
}
function journalFilter(){
 const q=$('#searchLog')?.value.toLowerCase().trim()||'',cat=$('#eventKind')?.value||'',who=$('#eventWho')?.value||''
 return g.log.filter(l=>(!q||(formatEvent(l).m+' '+(l.c?cardLabel(l.c):'')).toLowerCase().includes(q))&&(!cat||cat.split(',').includes(l.k))&&(!who||[l.who,l.by,l.from,l.to].includes(+who)||l.msg?.includes(g.people[+who]?.name)))
}
function filterJournal(){
 const list=$('.journal-list');if(!list)return
 const entries=journalFilter();list.innerHTML=journalRows(entries);groupTurns()
 if(reading?.journal){reading.journal.entries=entries;jumpToNewest()}
}
function journalTools(){
 return '<div class="j-tools"><input id="searchLog" placeholder="Карта или событие" oninput="filterJournal()"><select id="eventKind" onchange="filterJournal()"><option value="">Все события</option><option value="dmg,death,defend,reflect,redirect">Бой</option><option value="buy">Покупки</option><option value="mayhem,group,resolved">Беспределы и легенды</option><option value="heal">Лечение</option></select><select id="eventWho" onchange="filterJournal()"><option value="">Все игроки</option>'+g.people.map(x=>'<option value="'+x.i+'">'+esc(x.name)+'</option>').join('')+'</select></div>'
}
function copyEvent(el){
 const area=document.createElement('textarea')
 area.value=el.parentNode.querySelector('.j-msg').innerText
 document.body.append(area);area.select()
 const ok=document.execCommand('copy');area.remove();toast(ok?'Событие скопировано':'Копирование недоступно')
}
function guide(){
 panel('Правила и карты','<div class="options"><a target="_blank" rel="noopener" href="https://hobbygames.ru/download/rules/ESW_DeckBuilding_rulebook.pdf">Крутагидон · PDF</a><a target="_blank" rel="noopener" href="https://hobbygames.ru/download/rules/bratstvo-konca-pravila.pdf">Братство конца · PDF</a></div><p>База, стр. 13–14 · Владение картами, Шальная магия, беспределы. Стр. 17–18 · Уточнения по картам и жетонам.</p><p>Братство конца, стр. 6–9 · Банды, магангстеры и легенды. Стр. 10–14 · Уточнения и взаимодействия.</p><div class="options">'+button('Каталог карт','encyclopedia()','primary')+(g?button('Управление','assistance()'):'')+'</div>')
}
function saveResults(){
 const file=new Blob([JSON.stringify({turns:g.round,players:g.results,events:g.log},null,2)],{type:'application/json'})
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='Крутагидон-'+g.startedAt+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function turnIntro(active){
 if(!enabled('motion')||!animFactor()||readingOpen()||room.paused||room.offline.length||g.decision)return
 const node=document.createElement('div')
 node.className='turn-intro';node.innerHTML=av(active.avatar)+'<div>'+esc(active.i===p.i?'Твой ход':active.name)+'<small>Ход '+g.round+'</small></div>'
 $('#live').append(node)
 node.animate([{opacity:0,transform:'translate(-50%,-40%) scale(.8)'},{opacity:1,offset:.21},{opacity:1,offset:.72},{opacity:0,transform:'translate(-50%,-60%) scale(1.04)'}],{duration:1150*animFactor(),easing:'ease-out'}).onfinish=()=>node.remove()
}

function previewEvent(el){
 const row=el.closest('.j-row'),image=row.querySelector('img[data-id]')
 const node=document.createElement('div')
 node.className='local-replay'
 node.innerHTML='<section><small>ПОВТОР СОБЫТИЯ</small>'+(image?pic(+image.dataset.id):'')+'<p>'+esc(row.querySelector('.j-msg').innerText)+'</p>'+button('К журналу','this.closest(&quot;.local-replay&quot;).remove()')+'</section>'
 node.onclick=e=>{if(e.target===node)node.remove()}
 board.append(node)
 if(animFactor())node.querySelector('section').animate([{opacity:0,transform:'scale(.7) rotate(-6deg)'},{opacity:1,transform:'none'}],{duration:420*animFactor(),easing:'ease-out'})
}
function quickGuide(id){
 const tips={36114:'Нет карты за 5 или больше — нет сброса и штрафного урона. База, стр. 17.',36151:rlyehText+' База, стр. 17.',36005:'Обычная карта после розыгрыша идёт в сброс владельца. Постоянка остаётся у сыгравшего. База, стр. 13.',1611:'Бесплатная легенда берётся снизу. Скидки не действуют. Братство конца, стр. 9 и 13.',1629:'Новая цель может защититься от воссозданной атаки. Братство конца, стр. 14.',1639:'Атака магангстера не позволяет забрать его или уничтожить щит. Братство конца, стр. 14.',1628:'Сначала завершается атака, затем разыгрывается ответный удар. Братство конца, стр. 14.'}
 const text=tips[id]||gangNotes[id]
 return text?'<p class="basic">'+esc(text)+'</p>':''
}
function browseGangs(){
 if(!g.drafting)return closePanel()
 panel('Банды · выбирает '+esc(g.people[g.turn].name),'<div class="row">'+g.gangs.map(id=>button(pic(id),'readGang('+id+')','card')).join('')+'</div>','gangpick',browseGangs)
}
function shuffleSeats(i){
 if(!room.host||g)return
 send('seats',{index:i})
}
function randomBand(){
 if(!g.drafting||g.turn!==p.i)return
 pickGang(g.gangs[Math.floor(Math.random()*g.gangs.length)])
}
function winnerReason(rows){
 const [a,b]=rows
 if(!b||a.points!==b.points)return ''
 const text=a.legends!==b.legends?'больше легенд':a.deaths!==b.deaths?'меньше жетонов смерти':'равны все показатели'
 return '<p>При равенстве очков — '+text+'.</p>'
}
function dramaticPlay(ev){
 if(!enabled('motion')||!animFactor()||!$('#shade').hidden||reader.open)return
 const hero=ev.c>=1611&&ev.c<=1640||ev.c>=36158&&ev.c<=36169||ev.c===36151
 if(!hero)return
 const box=document.createElement('div')
 box.className='legend-stage'
 box.innerHTML=pic(ev.c)+'<strong>'+esc(g.people[ev.who]?.name||'')+' · '+esc(cardLabel(ev.c))+'</strong>'
 $('#live').append(box)
 box.animate([{opacity:0,transform:'scale(.67)'},{opacity:1,offset:.29},{opacity:1,offset:.64},{opacity:0,transform:'scale(1.13)'}],{duration:1040*animFactor()}).onfinish=()=>box.remove()
}

async function boot(){
 try{
  db=await (await fetch('/cards')).json()
  document.documentElement.style.setProperty('--art','url("'+src(36426)+'")')
  if(!key){
   const reg=await request('register')
   saveKey(reg.key)
  }
  const h=await request('hub')
  hubData=h
  if(h.needsProfile){
   viewMode='welcome';renderWelcome()
  }else if(activeRoomId&&h.rooms.some(r=>r.id===activeRoomId&&r.isMember)){
   viewMode='room';await send('state',{roomId:activeRoomId})
  }else if(h.myRoomId&&h.rooms.some(r=>r.id===h.myRoomId&&r.status==='play')){
   viewMode='room';setActiveRoom(h.myRoomId);await send('state',{roomId:h.myRoomId})
  }else{
   setActiveRoom(null);viewMode='hub';renderHub()
  }
  setInterval(()=>{
   if(busy)return
   if(viewMode==='room'&&activeRoomId)send('state')
   else if(viewMode==='hub')refreshHub(true)
  },1100)
 }catch{banner('Сервер недоступен. Повторяем подключение…');setTimeout(boot,2000)}
}
boot()
