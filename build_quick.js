'use strict'
const fs = require('node:fs')
const path = require('node:path')

const root = __dirname
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
const engine = fs.readFileSync(path.join(root, 'engine.js'), 'utf8')
const cards = fs.readFileSync(path.join(root, 'Карты/cards.json'), 'utf8')

const marker = 'async function boot(){'
const bootIdx = client.indexOf(marker)
if (bootIdx < 0) throw new Error('boot() not found in client.js')
const clientNoBoot = client.slice(0, bootIdx).trimEnd() + '\n'

let eng = engine
  .replace(/^'use strict'\r?\n/, "'use strict'\nconst entropy=n=>Math.floor(Math.random()*n)\n")
  .replace(/^const \{randomInt:entropy\}=require\('node:crypto'\)\r?\n/m, '')
  .replace("const db=require('./Карты/cards.json')", 'const db=' + cards.trim())
  .replace(
    'module.exports={payment,create,command,view,finish,check,targets,defs,cost,vp,gangAttacks,hit,score,runDev}',
    'return {db,payment,create,command,view,finish,check,targets,defs,cost,vp,gangAttacks,hit,score}'
  )
if (/require\(/.test(eng)) throw new Error('Unexpected require() remaining in browser engine')

const adapter = `
const E=(()=>{
'use strict'
${eng}
})()
const files=Object.fromEntries(E.db.map(x=>[x.id,x.file]))
db={...E,files,copies:Object.fromEntries(E.db.map(x=>[x.id,x.copies])),partial:[36151,36414,36416,36417,1619,1620,1625,1628,1629,1639,1721,1739,36005]}
let match,slot='krut.quick.v1'
function beginQuick(){
 const name=localStorage.getItem('name')||'Игрок 1'
 match=E.create([{name,avatar:photo},{name:name==='Игрок 2'?'Лиса':'Игрок 2',avatar:photo===2?3:2}],{first:0})
 for(let u of match.people)E.command(match,u.i,{action:'pick',id:u.offers[0]})
 const a=match.people[0]
 a.hand=[36001,36001,36001,36006,36003];a.deck=[36001,36003,36003,36001,36001]
 seenFx=null
 show()
}
function show(){
 try{localStorage.setItem(slot,JSON.stringify(match))}catch{}
 const oldGame=g
 if(ui.hidden&&oldGame?.phase==='play')captureRects()
 const i=match.pending?.prompt.to??match.queue[0]?.to??match.turn
 g=E.view(match,i);p=g.people[i];room={host:true,local:true,offline:[],ignored:[],game:g,who:i}
 closePanel();render()
 if(g&&g.phase==='play'&&oldGame?.phase==='play')processFx(g)
 else if(g?.phase==='play')seenFx=g.fxSeq||0
 if(g?.phase==='end'&&oldGame?.phase!=='end')AudioFX.play('win')
}
function send(action,fields={}){
 if(action==='rematch'||action==='reset'){beginQuick();return}
 let next=structuredClone(match)
 try{E.command(next,p.i,{action,...fields})}catch(e){toast(e.message);return}
 match=next;show()
}
// Like the server, commit a batch once so each sign has a distinct landing slot.
function quickSigns(){
 if(!mine()||!p.hand.includes(36001))return
 if(p.hand.includes(1603))return toast('Сначала сыграй контракт')
 const next=structuredClone(match),who=p.i
 try{
  while(!next.pending&&!next.choice&&!next.queue.length&&next.phase==='play'&&next.turn===who){
   const index=next.people[who].hand.indexOf(36001)
   if(index<0)break
   E.command(next,who,{action:'play',index})
  }
 }catch(e){toast(e.message);return}
 match=next;show()
}
function wand(){inspect(36006,1,p.hand.indexOf(36006))}
function newRound(){if(confirm('Начать заново? Текущая пробная партия будет заменена.'))beginQuick()}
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
 panel('Партия','<p style="margin:0 0 8px">Ты управляешь обоими игроками. Рука меняется автоматически.<br>Жетоны · '+g.tokens+'　Легенды · '+g.legendCount+'　Основная колода · '+g.mainCount+'</p>'+grid+preferences()+'<div class="options">'+button('Новая партия','newRound()')+button('Каталог карт','encyclopedia()')+button('Продолжить','closePanel()','primary')+'</div>')
}
try{match=JSON.parse(localStorage.getItem(slot))}catch{}
if(match)show();else beginQuick()
`

const tag = '<script src="client.js"></script>'
if (!html.includes(tag)) throw new Error('Script tag not found in index.html')
const scriptBody = clientNoBoot + adapter
new (require('node:vm').Script)(scriptBody, { filename: 'Играть.html' })
const out = html.replace(tag, '<script>\n' + scriptBody + '</script>')
fs.writeFileSync(path.join(root, 'Играть.html'), out, 'utf8')
console.log('Built Играть.html:', out.length, 'chars')
