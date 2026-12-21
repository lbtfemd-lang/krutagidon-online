'use strict'
const {randomInt:entropy}=require('node:crypto')
// A pending command is replayed from the last committed table. Keep private
// choices and dice on the server, including across saves and reconnects.
let run
function randomInt(n){
 if(!run)return entropy(n)
 let i=run.roll++
 return run.rolls[i]??(run.rolls[i]=entropy(n))
}
class Need{constructor(prompt){this.prompt=prompt}}
function revealsEnemyTops(g){
 const active=g.people[g.turn]
 return g.phase==='play'&&!g.between&&(active?.reveal||active?.crew.includes(1736))
}
function refreshRevealed(g){
 if(revealsEnemyTops(g)){
  for(const enemy of clockwise(g,g.people[g.turn]))top(enemy)
 }
}
function ask(p,title,options,source=run?.source,meta){
 if(options.length<=1||!run)return 0
 refreshRevealed(run.game)
 let j=run.answers[run.step++]
 if(j===undefined)throw new Need({to:p.i,title,source,options,...(meta?{meta}:{})})
 check(Number.isInteger(j)&&options[j]);return j
}
// Collect sealed choices against one snapshot. No discard or damage until everyone has picked.
function sealed(players,title,options){
 const offers=players.map(t=>({to:t.i,title,source:run?.source,options:options(t)}))
 const need=offers.filter(o=>o.options.length>1)
 let choices={}
 if(run&&need.length){
  refreshRevealed(run.game)
  choices=run.answers[run.step++]
  if(!choices){let e=new Need(need[0]);e.open=need;throw e}
 }
 return offers.map(o=>o.options[choices[o.to]??0])
}
function command(g,i,m){
 const {pending,...base}=g
 let answer=m.index
 if(pending){
  const prompt=pending.open?.find(x=>x.to===i)??pending.prompt
  check(i===prompt.to&&m.action==='answer','Ждём решения другого игрока')
  check(Number.isInteger(answer)&&prompt.options[answer])
  if(pending.open){
   const picks={...pending.picks,[i]:answer},open=pending.open.filter(x=>x.to!==i)
   if(open.length){g.pending={...pending,picks,open,prompt:open[0]};return}
   answer=picks
  }
 }else check(m.action!=='answer')
 const actor=pending?.actor??i,move=pending?.move??Object.fromEntries(['action','target','index','id','trait'].filter(k=>m[k]!=null).map(k=>[k,m[k]]))
 const isDev=!!pending?.dev
 const answers=pending?[...pending.answers,answer]:[],rolls=pending?[...pending.rolls]:[]
 // Log entries are immutable. Copy the list without deep-cloning its history for every answer.
 const draft=structuredClone({...base,log:[]})
 draft.log=base.log.slice()
 run={answers,rolls,roll:0,step:0,game:draft}
 try{
  if(isDev)performDev(draft,actor,move)
  else perform(draft,actor,move)
  refreshRevealed(draft)
  draft.people.forEach((v,j)=>Object.assign(g.people[j],v))
  Object.assign(g,draft,{people:g.people});delete g.pending
 }catch(e){
  if(!(e instanceof Need))throw e
  // Only view() may project this draft. Never send the replay tape or other hands.
  g.pending={actor,move,answers,rolls,prompt:e.prompt,open:e.open,snapshot:draft,rlyehOwner:rlyehOwner(draft),...(isDev?{dev:true}:{})}
  if(e.open)g.pending.batch=entropy(2147483647)
 }finally{run=null}
}
const yes=(p,t)=>!!ask(p,t,[{label:'Нет'},{label:'Да'}])
function choose(p,t,a,optional=false,labelFn){
 if(!a.length)return
 const cards=[...new Set(a)],opts=cards.map(card=>labelFn?{card,label:labelFn(card)}:{card})
 if(optional)opts.unshift({label:'Пропустить'})
 return cards[ask(p,t,opts)-Number(optional)]
}
function target(p,a,t='Выбери цель',optional=false){
 if(!a.length)return
 let opts=a.map(x=>({label:x.name+' · '+x.hp+' ♥'}))
 if(optional)opts.unshift({label:'Пропустить'})
 return a[ask(p,t,opts)-Number(optional)]
}
function token(p,q,title,a=q.skulls,optional=false){
 if(!a.length)return
 let opts=a.map((token,i)=>q!==p&&secret.includes(token)&&!q.revealed?.includes(token)?{label:'Секретик '+(i+1)}:{token})
 if(optional)opts.unshift({label:'Пропустить'})
 return a[ask(p,title,opts)-Number(optional)]
}
function take(a,c){const i=a.indexOf(c);check(i>=0,'Карта или жетон уже перемещены');return a.splice(i,1)[0]}
function look(p,n){let a=[];while(n--&&top(p))a.push(p.deck.pop());return a}
function removeCard(p,title,piles=[p.hand],optional=true,filter=()=>true){
 let a=piles.flatMap(pile=>[...new Set(pile.filter(filter))].map(card=>({card,pile,label:pile===p.hand?'Рука':pile===p.discard?'Сброс':''})))
 if(!a.length)return
 let opts=a.map(({card,label})=>({card,label}))
 if(optional)opts.unshift({label:'Пропустить'})
 let v=a[ask(p,title,opts)-Number(optional)]
 if(v)return take(v.pile,v.card)
}
function fx(g,t,data={}){
 if(!g)return
 g.fxSeq=(g.fxSeq||0)+1
 ;(g.fx??=[]).push({id:g.fxSeq,t,...data})
 if(g.fx.length>48)g.fx.splice(0,g.fx.length-48)
}
function addStat(p,k,v=1){if(!p||!v)return;const st=(p.stat??={});st[k]=(st[k]||0)+v}
function ownTrash(g,p,c){
 if(!c)return
 fx(g,'trash',{who:p.i,c})
 if(c===36151||rlyehOwner(g)===p.i){
 let t=target(p,g.people.filter(t=>t!==p),"Р’льех · в чей сброс положить карту?")
 t.discard.push(c);log(g,'Р’льех · сброс '+t.name,c,{k:'move',who:p.i,to:t.i})
 }else trash(g,c)
}
function trash(g,c){
 if(!c)return
 if(c===36000)g.weak++
 else if(c===36005)g.magic++
 else if(event(c))g.events.push(c)
 else (g.destroyed??=[]).push(c)
}
function destroy(g,p,piles=[p.hand],n=1){
 while(n--){let x=removeCard(p,'Уничтожить карту?',piles);if(!x)break;ownTrash(g,p,x)}
}
// Preserve the original single temp field for saved games.
const hasTrait=(p,k)=>p.trait===k||p.temp===k||!!p.extraTraits?.includes(k)
function expireTraits(g){
 for(const t of g.people){t.temp=null;t.extraTraits=null}
}
const types=a=>new Set(a.flatMap(c=>is(c,'item')&&is(c,'legend')?['legend','item']:[type(c)]).filter(x=>!['none','start'].includes(x)))
const deaths=p=>p.deaths+count(p.field,36132)
const is=(c,t)=>type(c)===t||t==='item'&&c>=1611&&c<=1640
const permanents=(g,p)=>p.field.length+Number(g.prize===p.i)+Number(rlyehOwner(g)===p.i)+p.skulls.filter(k=>[2,7,8,10,14,32,44,46,49].includes(k)).length
function forgetToken(p,k){
 if(p.revealed)p.revealed=p.revealed.filter(x=>x!==k)
 if(k===35)p.secretUsed=false
}
function loseToken(p,optional=false){
 const k=token(p,p,'Убрать жетон дохлого колдуна',p.skulls,optional)
 if(k!=null){forgetToken(p,k);take(p.skulls,k);p.deaths--}return k
}
function discarded(p,c){
 p.discard.push(c)
 if(!run)return
 const g=run.game,t=g.people[g.turn]
 if(!g.between&&t!==p&&t.crew.includes(1721))destroy(g,t,[t.discard])
}
function discard(p,n=1,filter=()=>true){
 while(n--){const c=choose(p,'Сбрось карту',p.hand.filter(filter));if(!c)break;discarded(p,take(p.hand,c))}
}
function discardAll(p,cards){for(const x of cards)discarded(p,x)}
function reveal(g,p,cards){for(let x of cards)if(x)log(g,p.name+' · раскрывает',x)}
function ongoing(p){const c=choose(p,'Сбрось постоянку',p.field);if(c)discarded(p,take(p.field,c))}
function weakest(p,a){return target(p,a.filter(x=>x.hp===Math.min(...a.map(t=>t.hp))),'Выбери самого хилого врага')}

const db=require('./Карты/cards.json')
const seq=(i,n)=>Array.from({length:n},(_,k)=>k+i)
function shuffle(a){for(let i=a.length-1;i>0;i--){let j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
const check=(x,m='Недопустимый ход')=>{if(!x)throw Error(m)}
const gangs=[1700,1710,1713,1719,1726,1730,1735]
// Card numbers are not contiguous by gang. Both the preview and the
// physical supply use the folder of the gang's rules card in cards.json.
const gangRosters=Object.fromEntries(gangs.map(id=>{
 const file=db.find(c=>c.id===id).file
 const folder=file.slice(0,file.lastIndexOf('/')+1)
 const members=db.filter(c=>c.id!==id&&c.file.startsWith(folder))
 return [id,members.flatMap(c=>Array(c.copies).fill(c.id))]
}))
const defs=[6,7,16,20,27,36,41,50].map(i=>36100+i).concat(seq(36426,12),1600,1601,1602,1628,1629,1636,1639)
const defenseCard=c=>c===36126||defs.includes(c)
const targets=[36006,1604,36102,36104,36111,36113,36114,36120,36123,36129,36133,36143,36160,36166,36430,1613,1615,1616,1617,1626,1627,1630,1633]
const cost={},vp={},power={}
function fill(map,id,rows){rows.join('').split('').forEach((v,i)=>map[id+i]=parseInt(v,16))}
fill(cost,36100,['254535','344366','735454','543327','665234','353445','667344','343552','566757','555599','a9baba','c8ac'])
fill(vp,36100,['111211','111122','211111','111112','320111','110111','222111','111111','122312','111155','556565','6456'])
fill(power,36100,['100320','020133','322220','201102','500120','020102','335102','220222','020000','000000','200003','4120'])
for(const c of [...seq(36426,12),1601,1602]){cost[c]=6;vp[c]=2;power[c]=2}
Object.assign(power,{36124:0,36144:1,36150:2,36159:2,36001:1,36006:1,36005:2,1604:1,36433:3,36435:3,36437:3,1601:3,1602:3})
cost[1600]=4;vp[1600]=1;vp[1603]=-1;Object.assign(vp,{36000:-1,36005:1});cost[36005]=3
for(const c of seq(1611,30)){cost[c]=c===1621?6:8;vp[c]=c===1621?3:c===1632?2:[1622,1635].includes(c)?0:4}
// Printed power. Conditional bonuses, dice and repeated plays are handled in apply().
Object.assign(power,{
 1611:0,1612:0,1613:2,1614:2,1615:2,1616:0,1617:2,1618:0,1619:1,1620:2,
 1621:3,1622:0,1623:2,1624:0,1625:2,1626:2,1627:3,1628:0,1629:2,1630:2,
 1631:0,1632:0,1633:2,1634:1,1635:0,1636:0,1637:1,1638:0,1639:3,1640:0
})
const price=c=>cost[c]||0, sum=a=>a.reduce((s,n)=>s+n,0),event=c=>c>=36400&&c<36426||c>=1605&&c<=1610
const type=c=>c>=1611&&c<=1640||c>=36158&&c<36170?'legend':c>=36426||c===1600||c===1601||c===1602?'fam':c===36005?'none':c===36000||c===1603?'none':c<36100?'start':c<36113?'spell':c<36126?'wizard':c<36139?'item':c<36152?'beast':'place'
const permanent=c=>[36126,36130,36132,1612,1622,1638].includes(c)||type(c)==='place'
const count=(a,c)=>a.filter(x=>x===c).length
// The token is public even when the card itself is hidden or on loan.
function rlyehOwner(g){
 for(let f=run?.borrow;f;f=f.previous)if(f.card===36151&&!f.taken)return f.owner.i
 return g.people.findIndex(p=>all(p).includes(36151))
}
const all=p=>[...p.deck,...p.hand,...p.discard,...p.played,...p.field]
const secret=[20,21,26,27,28,30,33,35,37,40,42,43]
const secretMarket={26:'spell',33:'beast',37:'wizard'}
const secretOptions=(g,k)=>g.market.filter(c=>type(c)===secretMarket[k])
const extra=(p,c)=>Number(p.skulls.includes(7)&&(is(c,"item")||is(c,"beast")))+Number(p.skulls.includes(8)&&(type(c)==='legend'||c===36005))+Number(p.skulls.includes(14)&&['spell','wizard'].includes(type(c)))
// The -6 printed on DLC skull 15 replaces the ordinary -3.
// Penalties on base skulls 9 and 18 are explicitly additional.
function score(p){let a=all(p),legendsArr=a.filter(c=>type(c)==='legend'),l=legendsArr.length
const cardsVP=sum(a.map(c=>c===36126?(count(a,c)>1?5:0):c===36132?p.deaths:type(c)==='legend'||c===36000?0:vp[c]||0))
const legendsVP=sum(legendsArr.map(c=>vp[c]||0))
const weakVP=sum(a.filter(c=>c===36000).map(c=>vp[c]||0))
const deathsPenalty=3*p.deaths
const skullsPenalty=sum(p.skulls.map(x=>({9:4,18:2,25:4*count(a,1604),45:3})[x]||0))
const points=sum(a.map(c=>c===36126?(count(a,c)>1?5:0):c===36132?p.deaths:vp[c]||0))-deathsPenalty-skullsPenalty
const st=p.stat||{}
return {name:p.name,avatar:p.avatar,points,legends:l,deaths:p.deaths,kills:p.kills,breakdown:{cards:cardsVP,legends:legendsVP,weak:weakVP,deaths:-deathsPenalty,skulls:-skullsPenalty,total:points},stats:{played:st.plays||0,bestTurn:st.bestTurn||0,bestRound:st.bestRound||0,dmgDealt:st.dmgDealt||0,dmgTaken:st.dmgTaken||0,healed:st.healedTotal||0,bought:st.cardsBought||0,maxHit:st.maxHit||0,defenses:st.defenses||0,topBuy:st.topBuy||null,deckSize:a.length},deck:a.slice().sort((x,y)=>price(y)-price(x)||x-y),legendsList:legendsArr,skulls:[...p.skulls],gang:p.gang||null}}
function refill(p){
 if(p.deck.length||!p.discard.length)return
 p.deck=shuffle(p.discard.splice(0))
 if(run)log(run.game,p.name+' · сброс перемешан в колоду ('+p.deck.length+')')
 if(run&&p.skulls.includes(49))weak(run.game,p)
}
function draw(p,n=1){let drawn=0;while(n--){refill(p);if(!p.deck.length)break;p.hand.push(p.deck.pop());drawn++}if(drawn&&run?.game)fx(run.game,'draw',{who:p.i,n:drawn})}
function top(p){refill(p);return p.deck.at(-1)}
function log(g,msg,c,meta){g.logSeq=(g.logSeq||0)+1;g.log.unshift({seq:g.logSeq,round:g.round,msg,c,...meta});g.log.length=Math.min(600,g.log.length)}
function create(users,opts={}){
 const n=users.length;check(n>=2&&n<=5)
 const bounded=(x,max,defaultValue)=>Number.isInteger(x)&&x>0&&x<=max?x:defaultValue
 const supply=opts.dlc?bounded(opts.tokens,30,20):bounded(opts.baseTokens,20,n*4)
 const legendCount=bounded(opts.legendCount,12,11-n)
 const starter=opts.first===0?0:opts.first>=2&&Number.isInteger(opts.first)&&opts.first<=n?opts.first-1:randomInt(n)
 const excluded=new Set(opts.excluded||[])
 let dlc=!!opts.dlc,fams=shuffle([...seq(36426,12),...(dlc?[1601,1602]:[])])
 let traits=shuffle(seq(58,8));let main=shuffle(db.filter(x=>x.id>=36100&&x.id<36158||event(x.id)&&(dlc||x.id>=36400)).flatMap(x=>Array(x.copies).fill(x.id)))
 let legends=dlc?[1621,...shuffle(seq(1611,30).filter(c=>c!==1621&&!excluded.has(c)))]:[36167,...shuffle(seq(36158,12).filter(c=>c!==36167)).slice(0,legendCount-1)]
 const g={dlc,castleReveal:opts.castleReveal!==false,bag:shuffle(dlc?seq(20,30):seq(0,20)).slice(0,supply),main,legends,market:[],events:[],contracts:25,gangs:[...gangs],turn:starter,round:1,tokens:supply,initialTokens:supply,magic:16,weak:16,log:[],fx:[],fxSeq:0,startedAt:Date.now(),prize:-1,phase:'pick',queue:[],people:users.map(({name,avatar},i)=>({i,name,avatar,skulls:[],traits:dlc?[]:traits.splice(0,n===5?1:2),hp:20,deaths:0,kills:0,deck:shuffle([36006,36003,36003,36003,dlc?1604:36001,...Array(5).fill(36001)]),discard:[],hand:[],played:[],field:[],offers:dlc?[]:fams.splice(0,2),power:0,gang:null,hide:[],crew:[],used:[],stat:{}}))}
 for(const p of g.people)draw(p,5)
 while(g.market.length<5){const c=main.pop();if(event(c)){g.events.push(c);log(g,'Подготовка · уничтожен без розыгрыша',c)}else g.market.push(c)}
 g.reserve=fams;if(dlc){g.phase='play';g.drafting=true}return g
}
function heal(p,n){let old=p.hp,mult=2**count(p.field,36152),amt=n*mult;p.hp=Math.min(25,p.hp+amt);p.healed=(p.healed||0)+amt;let gained=Math.max(0,p.hp-old);if(gained){if(run?.game)log(run.game,p.name+' · лечение +'+gained+' ('+old+' → '+p.hp+')',run.source,{k:'heal',who:p.i,n:gained});addStat(p,'healedTotal',gained);if(run?.game)fx(run.game,'heal',{to:p.i,n:gained,hp:p.hp})}}
function hit(g,p,n,by,source,fromAttack=false){
 if(!(n>0))return false
 // O and Q delegate the attack, but only the player who played the
 // event can claim a kill. Reflections and counters have their own source.
 const delegated=run?.delegated
 const chooser=by
 if(delegated&&by===delegated.actor&&source===delegated.card)by=delegated.caster
 const current=g.people[g.turn]
 if(current.double&&p!==current&&!fromAttack)n*=2
 p.hp-=n;addStat(p,'dmgTaken',n)
 if(by&&by!==p){addStat(by,'dmgDealt',n)
 const st=by.stat
 if(st.hitRound!==g.round){st.hitRound=g.round;st.roundDamage=0}
 st.roundDamage+=n
 if(st.roundDamage>(st.bestTurn||0)){st.bestTurn=st.roundDamage;st.bestRound=g.round}
 if(n>(by.stat?.maxHit||0))(by.stat??={}).maxHit=n}
 log(g,p.name+' −'+n+' ♥',source||run?.source,{hp:Math.max(p.hp,0),k:'dmg',to:p.i,by:by?.i,n})
 fx(g,'damage',{to:p.i,from:by?.i??null,n,hp:Math.max(0,p.hp),c:source??null})
 if(p.hp>0)return false
 let skull
 p.hide.push(...p.crew.splice(0));p.used=[]
 if(g.tokens){if(g.bag.length>=2&&(source===36142||p.discard.includes(1601))){
 const picker=source===36142?(by||chooser):p
 skull=token(picker,picker,'Выбери жетон смерти для '+p.name,g.bag.slice(-2));take(g.bag,skull);shuffle(g.bag)
 }else skull=g.bag.pop();takeDeathToken(g);p.deaths++;p.skulls.push(skull)}
 const heldPrize=by&&g.prize===by.i&&(!run?.wave||run.wave.actor!==by.i||run.wave.held),prevPrize=g.prize
 if(by&&p!==by){by.kills++;g.prize=by.i;if(g.prize!==prevPrize)log(g,by.name+' получает главный приз');if(g.prize!==prevPrize)fx(g,'prize',{to:by.i,from:prevPrize});while(by.field.includes(36153))by.discard.push(by.field.splice(by.field.indexOf(36153),1)[0]);if(by.field.includes(1612)&&by.deaths){loseToken(by,true)}}
 p.hp=skull===4?11:20;log(g,p.name+' погиб и воскрес',undefined,{k:'death',to:p.i,by:by?.i})
 fx(g,'death',{to:p.i,by:by?.i??null,token:skull==null?null:secret.includes(skull)?-1:skull});fx(g,'revive',{to:p.i,hp:p.hp})
 if(heldPrize&&by!==p&&by.crew.includes(1711)&&g.legends.length&&yes(by,'Отдать главный приз за легенду?')){const oldP=g.prize;g.prize=p.i;log(g,by.name+' отдаёт главный приз игроку '+p.name,1711);fx(g,'prize',{to:p.i,from:oldP});freeLegend(g,by)}
 if(skull!==undefined)skullEffect(g,p,skull,by)
 return true
}
function takeDeathToken(g){
 g.tokens--
 if(g.tokens===0&&!g.finalTurn){
  g.finalTurn=true
  log(g,'Получен последний жетон. В конце хода считаем очки.',undefined,{k:'finalTurn'})
 }
}
function giveSkull(g,p){
 if(!g.tokens)return
 const k=p.discard.includes(1601)&&g.bag.length>=2?token(p,p,'Выбери жетон',g.bag.slice(-2)):g.bag.at(-1)
 take(g.bag,k);if(p.discard.includes(1601))shuffle(g.bag)
 takeDeathToken(g);p.deaths++;p.skulls.push(k);skullEffect(g,p,k)
}
function skullEffect(g,p,k,by){
 const next=g.people[(p.i+1)%g.people.length],bin=p.discard,hand=p.hand
 const legend=t=>freeLegend(g,t,undefined,'Жетон игрока '+p.name)
 log(g,p.name+(secret.includes(k)?' · закрытый секретик':' · эффект жетона'),undefined,{k:'token',who:p.i,token:secret.includes(k)?-1:k})
 if(k===0&&g.legends[0]&&!g.lock&&!g.dlc)breakCard(g,g.legends[0],p)
 if(k===1)for(let t of clockwise(g,p)){let x=choose(t,'Положить карту в сброс '+p.name+'?',t.discard,true);if(x)bin.push(take(t.discard,x))}
 if(k===3||k===6)weak(g,p,k===3?2:1)
 if(k===5)draw(p)
 if(k===11&&top(p))reveal(g,p,[top(p)])
 if(k===11&&top(p))target(p,g.people.filter(t=>t!==p),'Кому отдать верхнюю карту?').hand.push(p.deck.pop())
 if(k===12&&hand.length)ownTrash(g,p,hand.splice(randomInt(hand.length),1)[0])
 if(k===13&&by)hit(g,by,8,p)
 if(k===15)drop(p,2);if(k===19)discard(p,3)
 if(k===16||k===17){let i=k===16?bin.indexOf(choose(p,'Уничтожь карту из сброса',bin)):bin.length?randomInt(bin.length):-1;if(i>=0)ownTrash(g,p,bin.splice(i,1)[0])}
 if(k===23&&p.hide.length){
  const c=take(p.hide,choose(p,'Уничтожь магангстера в притоне',p.hide))
  ;(p.lostCrew??=[]).push(c)
  log(g,p.name+' · магангстер уничтожен',c)
 }
 if(k===29){
 let a=g.people.flatMap(t=>t.skulls.filter(x=>secret.includes(x)&&!t.revealed?.includes(x)).map(x=>({t,x})))
 if(a.length){let {t,x}=a[ask(p,'Раскрой секретик',a.map(({t,x},j)=>t===p?{token:x}:{label:t.name+' · '+(j+1)}))];(t.revealed??=[]).push(x)}
 }
 if(k===47)for(let i=0;i<3;i++){let x=choose(p,'Получи затравку из уничтоженных',(g.destroyed||[]).filter(y=>type(y)==='start'));if(x)gain(g,p,take(g.destroyed,x))}
 if(k===31)discardAll(p,p.deck.splice(0).reverse())
 if(k===34&&by)legend(by)
 if(k===36){let n=roll(g,p),d=g.doubles;hit(g,p,n);if(d)giveSkull(g,p)}
 if(k===38&&by&&by.deaths){loseToken(by,true)}
 if(k===41)legend(target(p,g.people.filter(t=>t!==p),'Кому подарить легенду?'))
 if(k===45)legend(p)
 if(k===22){take(p.skulls,k);p.deaths--;for(let q of clockwise(g,p)){let x=shuffle(g.reserve).pop();if(x)gain(g,q,x)}}
 if(k===24&&g.tokens&&g.people.every(t=>t===p||deaths(t)>deaths(p))){giveSkull(g,p)}
 if(k===39){let t=target(p,g.people.filter(t=>t!==p),'Кому предложить взять карту?');if(yes(t,'Уничтожить жетон игрока '+p.name+' и взять карту?')){take(p.skulls,k);p.deaths--;draw(t)}}
 if(k===48&&by&&by.hide.length&&yes(by,'Призвать магангстера?'))summon(by)
}
function weak(g,p,n=1,where=p.discard){while(n-->0&&g.weak){g.weak--;gain(g,p,36000,where)}}
function freeLegend(g,p,where,reason){
 if(!g.legends.length){log(g,p.name+' · легенды закончились');return}
 const c=g.legends.pop()
 log(g,(reason?reason+' → ':'')+p.name+' получает легенду',c,{k:'reward',who:p.i})
 fx(g,'legendGain',{who:p.i,c})
 gain(g,p,c,where||p.deck,true)
 if(p.deck[0]===c)log(g,p.name+' · легенда под низом своей колоды',c)
}
const attackCards=[36006,1604,36102,36104,36105,36110,36111,36112,36113,36114,36115,36118,36123,36128,36129,36131,36133,36135,36142,36143,36145,36146,36149,36151,36160,36166,36167,36427,36428,36430,36434,1613,1614,1615,1616,1617,1623,1624,1626,1627,1630,1633,1634,1638]
function gain(g,p,c,where=p.discard,bottom=false){
 if(!c)return
 if(event(c)){log(g,'Беспредел получен вне барахолки · уничтожен без розыгрыша',c);trash(g,c);return}
 if(type(c)==='legend')expireTraits(g)
 let active=p.i===g.turn&&!g.between
 if(active&&hasTrait(p,59)&&type(c)==='wizard')p.extra++
 if(active&&p.onTop){where=p.deck;bottom=false;p.onTop=0}
 else if((where===p.discard||bottom)&&((p.crew.includes(1712)&&attackCards.includes(c))||(p.crew.includes(1738)&&c===36005))&&yes(p,'Положить карту на верх колоды?')){where=p.deck;bottom=false}
 if(c===1632){
  // The chest is played on acquisition, even outside the owner's turn.
  log(g,p.name+' · немедленный розыгрыш',c)
  p.played.push(c)
  apply(g,p,c)
  if(!active&&p.played.includes(c))p.discard.push(take(p.played,c))
 }else if(c!==1635){if(bottom&&where===p.deck)where.unshift(c);else where.push(c)}
 if(p.gang===1700&&price(c)>=5)summon(p)
 if(active&&p.onBuy)for(let j=0;j<p.onBuy;j++)attack(g,p,target(p,g.people.filter(t=>t!==p),'Блеватико · кому нанести '+price(c)+' урона?'),price(c),36105)
 if(c===1622&&baseLegends(g).includes(36167))gain(g,p,36167)
 if(c===1635){ownTrash(g,p,c);for(let x of shuffle(g.reserve).splice(0,2))gain(g,p,x)}
}
function drop(p,n=1){while(n-->0&&p.hand.length)discarded(p,p.hand.splice(randomInt(p.hand.length),1)[0])}
function roll(g,p){let a=1+randomInt(6),b=1+randomInt(6);g.doubles=a===b;log(g,'Кубики · '+a+' + '+b,undefined,{k:'dice',who:p.i,a,b,d:a===b});fx(g,'dice',{who:p.i,a,b,doubles:a===b});return a+b}
const attackingEvent=c=>[1,2,4,5,8,13,15,18,19,20,21,24,25].includes(c-36400)
function replayEvent(g,p,n){
 const x=choose(p,'Выбери беспредел',shuffle([...g.events]).slice(0,n))
 if(x){take(g.events,x);breakCard(g,x,null,0,(!p.skulls.includes(10)||!attackingEvent(x))&&yes(p,'Пропустить своё участие в беспределе?')?p:null,g.turn,p)}
}
function revealTops(g,p,enemies){
 const targets=[],counters=[]
 for(const t of enemies){
  if(t.counter)counters.push(t)
  t.counter=false
  if(!guard(g,t,{from:p.i,to:t.i,c:36128}))targets.push(t)
 }
 for(const t of targets)reveal(g,t,[top(t)])
 for(const t of targets)resolve(g,{from:p.i,to:t.i,c:36128,damage:0,revealed:true})
 for(const t of counters)counterStrike(g,p,t)
}
function eventAttack(g,p,x,self,caster){
 const prior=run.delegated,outer=run.wave
 run.delegated={actor:p,card:x,caster}
 if(!self&&caster)run.wave=attackWave(g,caster)
 try{return eventEffect(g,p,x,self)}
 finally{run.delegated=prior;run.wave=outer}
}
function eventEffect(g,p,x,self){
 const permanentDamage=x===36146?3*permanents(g,p):0
 if(x===36128&&!self)return revealTops(g,p,clockwise(g,p))
 const a=self?[p]:clockwise(g,p),both=a.filter(t=>self||[1,g.people.length-1].includes(Math.abs(t.i-p.i)))
 const group=[36112,36115,36118,36128,36131,36135,36145,36146,36149,36151,36167,36427,36428,36434,1614,1624]
 if(x===36105)return
 if(x===36110&&(!p.field.includes(36132)||!p.skulls.length))return
 if(x===36110&&!yes(p,'Применить Некромантику?'))return
 let victims=[1616,1623].includes(x)?[]:group.includes(x)?(x===36131?both:a):[x===36142||x===1634?weakest(p,a):target(p,x===36102?both:a)]
 if(x===1638)victims=both
 if(x===1616||x===1623){
  const pool=self?[p]:x===1623?both:a
  const repeats=diceSequence(g,p,x,pool,self)
  if(repeats.length){run.delegated=null;playRepeats(g,x,repeats)}
  return
 }
 if(x===1615)victims.push(null)
 let dealt=false
 for(let t of victims){
 if(!t&&x===1615)t=target(p,a,'Вторая атака')
 if(!t||!attackCards.includes(x)||!self&&x===36118&&t.hp>=p.hp)continue
 const eligible=self&&mindTarget(x,p)
 if(self&&![36151,36160,36167].includes(x)&&guard(g,p,{from:p.i,to:p.i,c:x})){if(x===36149)heal(p,4);if(x===36114){if(eligible)hit(g,p,damageFor(g,p,p,5,x),p,x);else mindMiss(g,p)};continue}
 if([1617,1627].includes(x)){rolledAttack(g,p,t,x);continue}
 let n=({36006:1,1604:0,36102:6,36104:5,36111:t.discard.filter(defenseCard).length*2,36112:7,36113:0,36118:5,36123:10,36131:5,36133:3,36135:4*t.discard.filter(y=>type(y)==='legend').length,36142:4,36143:Math.max(0,...t.hand.map(price)),36145:2*count([...p.played,...p.discard],36000),36146:permanentDamage,36166:4,36167:1,36430:7,1613:7,1615:5,1626:1,1624:10*t.hand.filter(y=>type(y)==='legend').length})[x]||0
 if(x===36427||x===36434)n=2*[...p.field,...p.played,...p.discard].filter(y=>type(y)===(x===36427?'beast':'wizard')).length
 if(x===1638)n=6
 if(x===1604)n=price(choose(p,'Выбери карту для расчёта урона',g.turn===p.i&&!g.between?(p.thisTurn||[]):[],false,id=>price(id)+' урона'))
 if(x===36151&&t.hand.length){const card=t.hand.splice(randomInt(t.hand.length),1)[0];n=price(card);discarded(t,card)}
 let ok=attack(g,p,t,n,x,[36133,36149,36160,36428,1614].includes(x)?'weak':x===36115?'drop':x===36114?'discard5':x===1630?'one':'')
 if(ok&&n)dealt=true
 if(ok&&self&&x===1614&&g.tokens<=3)weak(g,p,g.weak)
 }
 if(!dealt&&x===36135)destroy(g,p)
 if(!dealt&&x===36145)draw(p)
}
function breakCard(g,c,only,depth=0,skip=null,start=g.turn,caster){
 if(c===36167){log(g,'У легенды нет групповой атаки',c);return}
 const source=run?.source;if(run)run.source=c
 const oldWave=run?.wave
 if(run&&caster&&!only)run.wave=attackWave(g,caster)
 const front=caster||g.people[g.turn],a=g.people
 const harm=(t,n)=>hit(g,t,n,caster)
 let piles=only?[only]:[...a.slice(start),...a.slice(0,start)].filter(p=>p!==skip)
 const initial=piles.map(t=>({t,hp:t.hp,hand:t.hand.length,crew:t.crew.length,deaths:t.deaths,discard:t.discard.length,deck:t.deck.length}))
 log(g,event(c)?'Беспредел':'Групповая атака',c,{k:event(c)?'mayhem':'group',who:caster?.i??g.turn})
 if(skip)log(g,skip.name+' пропускает участие',c)
 const stCanceled=(c===36418||c===36419)&&!only
 const preHp=piles.map(x=>x.hp),preHi=Math.max(...preHp),preLo=Math.min(...preHp)
 if(stCanceled){
  const blocked=piles.map(p=>guard(g,p,{to:p.i,c})).some(Boolean)
  const targetIdx=c===36418?(g.turn+a.length-1)%a.length:(g.turn+1)%a.length
  piles=blocked?[]:[a[targetIdx]].filter(p=>p!==skip)
 }else if(!event(c)||attackingEvent(c)){
  piles=piles.filter(p=>{
   if(c===36401&&p.hp!==preHi)return true
   if(c===36415&&p.hp<10)return true
   if(c===36421&&p.hp>10)return true
   return !guard(g,p,{to:p.i,c,redirected:!!only&&depth>0})
  })
 }
 fx(g,event(c)?'mayhem':'group',{c,who:caster?.i??g.turn})
 if(c===36411){
 const source=shuffle(g.events.filter(x=>x!==c)).slice(0,2)
 for(let x of source)take(g.events,x)
 for(let x of source)breakCard(g,x,null,depth+1,skip,start,caster)
 }
 if(c===36402){
 const cards=piles.filter(x=>top(x)),costs=cards.map(x=>price(top(x))),cheap=cards.filter(x=>price(top(x))===Math.min(...costs))
 for(const x of cards)reveal(g,x,[top(x)])
 if(Math.max(...costs)>Math.min(...costs))for(let x of cards)if(price(top(x))===Math.max(...costs))target(x,cheap,'Кому передать карту?').discard.push(x.deck.pop())
 }
 if(c===36416)for(let x of [...g.market])if(attackCards.includes(x)){
  log(g,'Атака с барахолки',x)
  eventAttack(g,front,x,false,caster)
 }
 let offered=[]
 if(c===1610){
 const picks=sealed(piles,'Выбери карту для одновременного сброса',p=>[...new Set(p.hand)].map(card=>({card})))
 for(let j=0;j<piles.length;j++)if(picks[j]){
  const t=piles[j],x=picks[j].card
  take(t.hand,x);offered.push([t,price(x),x])
 }
 for(const [t,n,x] of offered){discarded(t,x);log(g,t.name+' · одновременный сброс за '+n,x,{k:'discard',who:t.i})}
 for(const [t,n] of offered)harm(t,n)
 }

 // E compares the hands of participants after all defenses, before any penalties.
 const health=piles.map(x=>x.hp),hi=preHi,lo=preLo
 const values=a.map(x=>sum(x.hand.map(price))),totals=piles.map(t=>values[t.i])
 for(const p of piles){
 let h=p.hp,v=values[p.i],hand=p.hand
 switch(c){
 case 36400:if(yes(p,'Сбросить руку и взять две карты вместо вялой палочки?')){discardAll(p,hand.splice(0));draw(p,2)}else weak(g,p);break
 case 36402:case 36411:case 36416:case 36422:break
 case 36403:while(p.hp>=4&&hand.length){let x=choose(p,'Потратить 4 жизни и уничтожить карту?',hand,true);if(!x)break;ownTrash(g,p,take(hand,x));if(hit(g,p,4,null,c,true))break};break
 case 36409:if(g.main.length&&yes(p,'Получить карту из основной колоды и уничтожить верхнюю свою?')){const card=g.main.pop();gain(g,p,card);if(!event(card)&&top(p))ownTrash(g,p,p.deck.pop())};break
 case 36410:{let x=choose(p,'Уничтожить самую дорогую карту и накрутить 13 жизней?',hand.filter(y=>price(y)===Math.max(...hand.map(price))),true);if(x){ownTrash(g,p,take(hand,x));heal(p,13)}};break
 case 36412:{let x=removeCard(p,'Уничтожить карту и взять карты за её ПО?',[hand,p.discard]);if(x){ownTrash(g,p,x);for(let n=[36126,36132].includes(x)?3:vp[x];n>0&&g.main.length;n--)gain(g,p,g.main.pop(),hand)}};break
 case 36414:{const cards=[...hand];reveal(g,p,cards);for(const x of cards)if(hand.includes(x)&&attackCards.includes(x))eventAttack(g,p,x,true,caster)}break
 case 36417:break
 case 36418:if(only||p.i===(g.turn+a.length-1)%a.length){destroy(g,p);destroy(g,p,[p.discard])};break
 case 36401:if(h===hi)harm(p,6);break
 case 36404:if(v===Math.max(...totals))weak(g,p,2);break
 case 36405:{let pair=look(p,2);reveal(g,p,pair);if(pair.length){ownTrash(g,p,take(pair,choose(p,'Уничтожь карту',pair)));if(pair.length){hand.push(pair[0]);harm(p,price(pair[0]))}}};break
 case 36406:if(h===hi||h===lo)p.hp=h===hi?lo:hi;break
 case 36407:p.deck=shuffle([...p.deck,...hand,...p.discard]);p.hand.length=0;p.discard.length=0;if(p.skulls.includes(49))weak(g,p);draw(p,5);break
 case 36408:if(hand.length)ownTrash(g,p,hand.splice(randomInt(hand.length),1)[0]);if(g.magic){g.magic--;gain(g,p,36005,hand)}break
 case 36413:p.deck.push(...p.discard.filter(x=>x===36001));p.discard=p.discard.filter(x=>x!==36001);break
 case 36415:if(h>=10)harm(p,5);break
 case 36419:if(only||p.i===(g.turn+1)%a.length)draw(p,2);break
 case 36420:{let k=g.main.pop();if(k){gain(g,p,k,hand);if(!event(k))harm(p,price(k))};break}
 case 36421:if(h<=10)harm(p,3);break
 case 36423:if(v===Math.min(...totals))draw(p,2);break
 case 36424:weak(g,p,1,p.deck);break
 case 36425:ongoing(p);break
 case 36158:{let q=only||a[(p.i+1)%a.length];if(!piles.includes(q))break;let x=choose(p,"Передай карту игроку слева",hand);if(x){q.discard.push(take(hand,x));harm(q,price(x)*2)}break}
 case 36159:harm(p,5);weak(g,p);break
 case 36160:for(let t of new Set(hand.map(type))){if(t==='none'||t==='start')continue;while(hand.filter(x=>is(x,t)).length>1)ownTrash(g,p,removeCard(p,'Уничтожь дубликат типа',[hand],false,x=>is(x,t)))};break
 case 36161:{let r=[];for(let i=0;i<5&&top(p);i++)r.push(p.deck.pop());reveal(g,p,r);for(let x of r.reverse())if(price(x))discarded(p,x);else p.deck.push(x);break}
 case 36162:harm(p,7);break
 case 36163:discard(p,2);ongoing(p);break
 case 36164:for(let x of hand)log(g,p.name+' · раскрывает',x);harm(p,3*hand.filter(x=>vp[x]>0||x===36126||x===36132).length);break
 case 36165:p.hp=lo;break
 case 36166:weak(g,p,hand.filter(x=>price(x)>=4).length);break
 case 36168:weak(g,p,g.market.filter(x=>type(x)==='beast').length);break
 case 36169:for(let x of [...hand])if(price(x)>=5)discarded(p,take(hand,x));break
 case 1605:if(deaths(p)===Math.max(...piles.map(deaths)))summon(p);break
 case 1607:if(h===lo)summon(p);break
 case 1606:if(p.hide.length&&yes(p,"Свести жизни к 10 и призвать магангстера?")){p.hp=10;summon(p)}break
 case 1608:if(g.legends.length&&yes(p,"Бросить кубики и рискнуть жизнями ради легенды?")){let n=roll(g,p);if(!harm(p,n*(g.doubles?2:1)))freeLegend(g,p)}break
 case 1609:{const recipients=piles.filter(t=>t!==p);if(!recipients.length)break;let x=choose(p,'Передать карту за легенду?',hand.filter(x=>price(x)>0),true);if(x){target(p,recipients,'Кому отдать карту?').hand.push(take(hand,x));freeLegend(g,p)}};break
 case 1610:break
 default:throw Error('Неизвестный эффект '+c)
 }
 }
 if(c===36417){
  const holders=piles.filter(t=>t.skulls.length)
  const picks=sealed(holders,'Выбери жетон для обмена',t=>t.skulls.map(token=>({token})))
  const pool=shuffle(holders.map((t,i)=>{
   const k=picks[i].token
   forgetToken(t,k);return take(t.skulls,k)
  }))
  holders.forEach((t,i)=>{forgetToken(t,pool[i]);t.skulls.push(pool[i])})
  holders.forEach((t,i)=>{if(!secret.includes(pool[i]))skullEffect(g,t,pool[i])})
 }
 if(c===1610&&offered.length&&g.legends.length){offered.sort((a,b)=>b[1]-a[1]);if(offered[0][1]!==offered[1]?.[1])freeLegend(g,offered[0][0]);else log(g,'Равная максимальная стоимость · легенду не получает никто',c)}
 if(c===36422&&!only&&!g.dlc&&!g.lock&&g.legends.length)breakCard(g,g.legends[0],null,depth+1,skip,start,caster)
 if(run){run.source=source;run.wave=oldWave}
 if(event(c)&&!(only&&depth>0)){
  const changes=[]
  for(const old of initial){
   const t=old.t,delta=[]
   for(const [key,value,label] of [['hp',t.hp,'жизни'],['hand',t.hand.length,'рука'],['discard',t.discard.length,'сброс'],['deck',t.deck.length,'колода'],['crew',t.crew.length,'банда'],['deaths',t.deaths,'жетоны']]){
    if(old[key]!==value)delta.push(label+' '+old[key]+' → '+value)
   }
   if(delta.length)changes.push(t.name+' · '+delta.join(', '))
  }
  const note=c===36422&&g.dlc?'У легенд дополнения нет групповой атаки':!piles.length?'Все цели защищены или пропущены':c===36411&&!g.events.some(x=>x!==c)?'Нет других беспределов для повтора':'Завершено без изменения счётчиков'
  log(g,changes.join(' / ')||note,c,{k:'resolved'})
 g.events.push(c);for(let p of a)if(p.gang===1719)summon(p,1723)}
}
// The UI and the command validator must agree on cards currently in play.
function summonInfo(p,extra=[]){
 const controlled=[...p.played,...p.field,...extra],list=[...types(controlled)]
 const names={wizard:'волшебник',spell:'заклинание',beast:'тварь',place:'место',fam:'фамильяр',item:'сокровище',legend:'легенда'}
 const played=p.thisTurn||[]
 let ready=false,text=''
 switch(p.gang){
  case 1710:ready=true;text='Один призыв за ход';break
  case 1713:ready=played.some(c=>type(c)==='beast'||defenseCard(c));text='Сыграй тварь или карту защиты';break
  case 1719:ready=played.some(c=>type(c)==='wizard')&&p.hide.includes(1723);text='Сыграй волшебника для призыва Мишки';break
  case 1726:ready=list.length>=3;text='Под контролем '+list.length+'/3 · '+(list.map(t=>names[t]).join(', ')||'пока нет типов')+'. Затравки и Шальная магия без типа. Легенда-сокровище даёт два типа.';break
  case 1730:{
   const n=controlled.filter(c=>is(c,'item')||is(c,'spell')).length,needed=p.summoned?4:2
   ready=n>=needed;text='Сокровища и заклинания '+n+'/'+needed;break
  }
  case 1735:text='Автоматически при розыгрыше Шальной магии';break
  case 1700:text='Автоматически при получении карты стоимостью от 5';break
 }
 if(!p.hide.length)return {ready:false,text:'Притон пуст'}
 if(p.summoned>=(p.gang===1730?2:1))return {ready:false,text:'Призыв по правилу банды уже использован'}
 return {ready,text}
}
function summon(p,c){
 if(!p.hide.length)return
 if(p.gang===1735)c=[1738,1737,1740,1736,1739].find(x=>p.hide.includes(x))
 else if(p.gang===1700)c=p.hide[randomInt(p.hide.length)]
 else if(!c)c=choose(p,'Призови магангстера',p.hide)
 summonOne(p,c)
}
function summonOne(p,c){
 if(!p.hide.includes(c))return
 const bonus=p.crew.includes(1706)
 function place(id){
  p.crew.push(take(p.hide,id))
  if(run?.game){log(run.game,p.name+' · призыв',id,{k:'summon',who:p.i});fx(run.game,'summon',{who:p.i,c:id})}
 }
 place(c)
 if(bonus&&p.hide.length)place(p.hide[randomInt(p.hide.length)])
}
// The target declares defence before dice or the top card are revealed.
// One multi-target attack cannot earn the prize on its first kill and
// spend it on the next. A separate attack (including a repeat) starts anew.
// One group attack keeps its modifiers even when its first kill moves the Arena.
function attackWave(g,p){
 return {actor:p.i,held:g.prize===p.i,arenas:count(p.field,36153)}
}
function wave(g,p,targets,applyOne){
 const outer=run?.wave
 if(run)run.wave=attackWave(g,p)
 try{return targets.map(applyOne)}finally{if(run)run.wave=outer}
}
function counterStrike(g,p,q){
 const n=roll(g,q),d=g.doubles
 log(g,q.name+' → '+p.name+' · ответный удар',1628)
 hit(g,p,n,q,1628)
 if(d)while(p.deck.length)ownTrash(g,p,p.deck.pop())
}
function declared(g,p,q,c,self=false){
 let a={from:p.i,to:q.i,c,deferred:true}
 if(q===p&&!self)return {victim:q}
 fx(g,'attack',{from:p.i,to:q.i,c,n:null})
 const counter=q.counter&&p!==q;if(counter)q.counter=false
 if(!guard(g,q,a))return {victim:q,counter}
 if(a.redirect)return {victim:p,reflector:q,counter,bonus:a.bonus}
 if(counter)counterStrike(g,p,q)
}
function afterDeclared(g,p,entry){
 if(entry.bonus)hit(g,p,entry.bonus,entry.reflector)
 if(entry.counter)counterStrike(g,p,entry.reflector||entry.victim)
}
function dealDeclared(g,p,entry,n,c,kind=''){
 if(entry.reflector)resolve(g,{from:entry.reflector.i,to:p.i,c,kind,base:n,reflected:true})
 else attackEffect(g,p,entry.victim,n,c,kind,0,true)
 afterDeclared(g,p,entry)

}
function diceSequence(g,p,c,pool,self=false,first){
 if(c===1623){
  const victims=pool.map(t=>declared(g,p,t,c,self)).filter(Boolean)
  if(!victims.length)return []
  const n=roll(g,victims.length===1&&victims[0].reflector||p),again=g.doubles
  wave(g,p,victims,t=>dealDeclared(g,p,t,n,c))
  // One shared roll, once per distinct attacker (including reflections).
  return again?[...new Set(victims.map(t=>t.reflector||p))]:[]
 }
 const repeats=[]
 for(let j=0;j<2;j++){
  const t=j===0&&first?first:target(p,pool,'Выбери цель броска')
  const actor=rolledAttack(g,p,t,c,self)
  if(actor)repeats.push(actor)
 }
 return repeats
}
function playRepeats(g,c,queue,initial=false,first){
 // Finish both attacks before processing doubles, without recursive calls.
 for(let index=0;index<queue.length;index++){
  const actor=queue[index],original=initial&&index===0
  const enemies=clockwise(g,actor)
  const pool=c===1623?enemies.filter(t=>[1,g.people.length-1].includes(Math.abs(t.i-actor.i))):enemies
  if(c===1616)draw(actor)
  else if(!original)actor.power+=2
  if(!original)log(g,actor.name+' · повторный розыгрыш за дубль',c,{k:'play',who:actor.i})
  queue.push(...diceSequence(g,actor,c,pool,false,original?first:undefined))
  if(!original&&g.turn===actor.i&&!g.between&&actor.thisTurn){
   actor.actions++
   actor.thisTurn.push(c)
   if(!initial&&!actor.triggered.includes(2)){
    draw(actor,count(actor.field,36156));actor.triggered.push(2)
   }
  }
 }
}
function rolledAttack(g,p,q,c,self=false){
 let t=declared(g,p,q,c,self)
 if(!t)return false
 let n=roll(g,t.reflector||p),d=g.doubles
 dealDeclared(g,p,t,c===1617?(n<=8?5:20):n,c,c===1627&&d?'all':'')
 if(c===1617&&d)destroy(g,p,[p.hand,p.discard],2)
 return d?(t.reflector||p):null
}
function attack(g,p,q,n,c,kind='',extra=0,declaredAlready=false){
 const counter=q.counter&&p!==q
 if(counter)q.counter=false
 const ok=attackEffect(g,p,q,n,c,kind,extra,declaredAlready)
 if(counter)counterStrike(g,p,q)
 return ok
}
// Re-evaluate the *attack* for the skateboard's new target. Familiars
// reflect the resolved value instead. Neither repeats printed power or draw.
function repeatAttack(g,p,t,a){
 // The Skate recreates the attack, not a physical copy of its source card.
 const previous=run?.copy
 if(run)run.copy={by:p,c:a.c}
 try{return repeatEffect(g,p,t,a)}finally{if(run)run.copy=previous}
}
function repeatEffect(g,p,t,a){
 const c=a.c
 log(g,p.name+' воссоздаёт атаку → '+t.name,c,{k:'redirect',who:p.i,to:t.i})
 if([1616,1617,1627,1623].includes(c)){
  const actor=rolledAttack(g,p,t,c)
  if(actor&&[1616,1623].includes(c))playRepeats(g,c,[actor])
  return
 }
 if([1720,1721,1722,1724,1725,1728,1729,1740].includes(c))return strikeGang(g,p,t,c,-1)

 let n=a.base??a.damage??0
 if(c===36111)n=2*t.discard.filter(defenseCard).length
 if(c===36135)n=4*t.discard.filter(x=>type(x)==='legend').length
 if(c===36145)n=2*count([...p.played,...p.discard],36000)
 if(c===36146)n=3*permanents(g,p)
 if(c===36427||c===36434)n=2*[...p.field,...p.played,...p.discard].filter(y=>type(y)===(c===36427?'beast':'wizard')).length
 if(c===1708)n=sum(t.hand.map(price))
 if(c===1714)n=count(p.crew,c)
 if(c===1727)n=3*p.discard.filter(y=>is(y,'legend')).length
 if(c===1731)n=deaths(p)
 if(c===1734)n=p.healed||0
 if(c===1737){const victim=declared(g,p,t,c);if(victim){const x=top(p);reveal(g,p,[x]);dealDeclared(g,p,victim,price(x),c)}return}
 return attack(g,p,t,n,c,a.kind)
}
// The player chooses the order of interacting continuous modifiers.
function damageFor(g,p,q,n,c,preview=false){
 if(!n)return 0
 const active=g.people[g.turn]
 const doubles=(run?.wave?.actor===p.i?run.wave.arenas:count(p.field,36153))+Number(!!active.double&&active!==q)
  +Number(gangAttacks.includes(c)&&p.crew.includes(1718))
  +Number(c===1604&&p!==q&&(p.skulls.includes(46)||q.skulls.includes(46)))
 const bonus=c===36006&&q.skulls.includes(2)?3:0
 const replace=n===1&&p!==q&&p.field.includes(1622)
 const amounts=new Set()
 for(let i=0;i<=(bonus?doubles:0);i++){
  const result=x=>(x*2**i+bonus)*2**(doubles-i)
  if(replace)amounts.add(result(5))
  if(!replace||doubles||bonus)amounts.add(result(n))
 }
 const values=[...amounts].sort((a,b)=>b-a)
 if(preview)return values.length===1?values[0]:null
 return values[ask(p,'Порядок постоянных эффектов · '+q.name,values.map(x=>({label:x+' урона'})),c)]
}
function mindTarget(c,p){return c===36114&&p.hand.some(x=>price(x)>=5)}
function mindMiss(g,p){log(g,p.name+' · «Надмозг» — нет карт стоимостью 5 или больше. Без сброса и урона.',36114)}
function attackEffect(g,p,q,n,c,kind,extra,declaredAlready){
 const eligible=mindTarget(c,q)
 let a={to:q.i,from:p.i,base:n,damage:c===1709?n:damageFor(g,p,q,n,c,true),c,kind,extra}
 if(!declaredAlready)fx(g,'attack',{from:p.i,to:q.i,c,n:[36113,36143,1624,1708].includes(c)?null:a.damage})
 if(!declaredAlready&&![36151,36160,36167].includes(c)&&p!==q&&guard(g,q,a)){
  if(c===36149)heal(p,4)
  if(c===36114){if(eligible)hit(g,q,damageFor(g,p,q,5,c),p,c);else mindMiss(g,q)}
  return false
 }
 resolve(g,a)
 return true
}
function guard(g,p,a){
 const att=g.people[a.from],c=a.c
 if(event(c)&&p.skulls.includes(10))return false
 
 let ids=[...new Set(p.hand.filter(x=>defs.includes(x)))]
 if(p.field.includes(36126))ids.push(36126)
 if(p.skulls.includes(35)&&!p.secretUsed&&!p.revealed?.includes(35))ids.push(35)
 if(c>=1701&&c<=1709&&g.contracts&&g.people.some(x=>x.gang===1700))ids.push(1603)
 if(!ids.length)return false
 const hideDmg=[36113,36143,1624,1708].includes(c)
 const showZero=[1604,36111,36135,36145,36146].includes(c)
 const knownDmg=!hideDmg&&!a.deferred&&a.damage!=null&&(a.damage>0||showZero)?a.damage:null
 const idx=ask(p,(att?att.name:event(c)?'Беспредел':'Групповая атака')+' · защита'+(knownDmg!=null?' от '+knownDmg+' урона':''),[{label:'Принять эффект'},...ids.map(card=>card===35?{token:35}:({card,label:card===1603?'Взять контракт':'Защититься'}))],c,{kind:'defense',from:att?att.i:null,damage:knownDmg,deferred:!!a.deferred,hidden:hideDmg,effect:a.kind||''})
 if(!idx)return false
 defend(g,p,ids[idx-1],a)
 return true
}
function resolve(g,a){
 let p=g.people[a.from],q=g.people[a.to],c=a.c
 const source=a.reflected?q:p,victim=a.reflected?p:q
 if(a.base!=null){
  let base=a.base
  if(c===36113)base=price(top(victim))
  if(c===36143)base=Math.max(0,...victim.hand.map(price))
  if(c===1624)base=10*victim.hand.filter(y=>is(y,'legend')).length
  if(c===1708)base=sum(victim.hand.map(price))
  a.damage=c===1709?Math.ceil(q.hp/2):damageFor(g,source,victim,base,c)
 }
 if([36113,36143,1624].includes(c)){
  if(c===36113)reveal(g,victim,[top(victim)])
  else reveal(g,victim,victim.hand)
 }
 
 if(a.kind==='weak'&&![36133,1733].includes(c))weak(g,q)
 if(a.kind==='drop')discard(q,c===1703?2:1,x=>c!==1703||x!==1603)
 if(a.kind==='random'&&q.hand.length){const x=q.hand.splice(randomInt(q.hand.length),1)[0];discarded(q,x);a.damage=damageFor(g,source,victim,price(x),c)}
 if(a.kind==='one')q.hp=1
 if(a.kind==='discard5'){
  if(!mindTarget(c,q))mindMiss(g,q)
  else {discard(q,1,x=>price(x)>=5);log(g,q.name+' · «Надмозг» — сброшена карта стоимостью 5 или больше.',36114)}
 }
 if(c===36128&&!a.revealed&&top(q))log(g,q.name+' · раскрывает',top(q))
 if(c===36128&&top(q)&&ask(p,q.name+' · сбросить верхнюю карту?',[{label:'Оставить'},{card:top(q),label:'Сбросить'}],c))discarded(q,q.deck.pop())
 if(c===36129&&!a.reflected&&p!==q){let x=removeCard(p,'Отдай карту за 0',[p.hand,p.discard],false,x=>!price(x));if(x)q.hand.push(x)}
 if(c===36110&&p!==q&&p.skulls.length&&q.skulls.length){
 let x=loseToken(p),y=token(p,q,'Какой жетон забрать?')
 take(q.skulls,y);forgetToken(q,y);forgetToken(p,y);forgetToken(q,x);p.skulls.push(y);p.deaths++;q.skulls.push(x);if(!secret.includes(y))skullEffect(g,p,y);if(!secret.includes(x))skullEffect(g,q,x)
 }
 if(c===1633){
 let pair=look(q,2);reveal(g,q,pair);let x=choose(q,'Отдай карту на руку атакующему',pair)
 if(x)p.hand.push(take(pair,x));q.deck.push(...pair);destroy(g,p,[p.hand],2)
 }
 if(c===1634){if(q.crew.length)retire(q,q.crew.indexOf(choose(q,'Пожертвуй магангстером',q.crew)));else hit(g,q,q.hp,p,c)}
 if(c===1638){let x=choose(q,'Отдать карту и накрутить 6 жизней?',q.hand.filter(x=>price(x)>0),true);if(x){gain(g,p,take(q.hand,x));heal(q,6);return}}
 if(c===1709){let loss=Math.ceil(q.hp/2);if(loss>=q.hp)hit(g,q,loss,p,c,true);else q.hp-=loss;return}
 if(c===1705){let v=Math.min(25,sum(q.hand.map(price)));if(v)q.hp=v;else hit(g,q,q.hp,p,c,true)}
 if(c===1701)log(g,'Основная колода',g.main.at(-1))
 if(c===1701&&event(g.main.at(-1))){trash(g,g.main.pop());hit(g,q,q.hp,p,c,true)}
 if(c===1715||c===1717){let cards=look(q,c===1715?1:3);discardAll(q,cards);a.damage=damageFor(g,source,victim,sum(cards.map(price)),c)}
 if(c===1716||c===1720)heal(p,a.damage)
 if(c===1739){draw(q);let x=choose(p,'Сыграй карту с руки '+q.name,q.hand);if(x){take(q.hand,x);borrowCard(g,p,q,x,true)}}
 if(c===1740&&top(source)&&ask(p,'Передать карту или нанести урон?',[{label:'Нанести урон'},{card:top(source),label:'Передать'}])){q.hand.push(source.deck.pop());return}
 const killed=hit(g,q,a.damage,p,c,true)
 if(a.kind==='weak'&&[36133,1733].includes(c))weak(g,q)
 if(c===1627&&a.kind==='all')discardAll(q,q.hand.splice(0))
 if(c===1613&&!killed){q.hide.push(...q.crew.splice(0));q.used=[]}
 if(killed){
  if(c===36006)draw(p,2)
  if(c===1626){let x=loseToken(p,true);if(x!=null){forgetToken(q,x);q.skulls.push(x);q.deaths++;skullEffect(g,q,x)}}
 }
}
function defense(g,p,id){defend(g,p,id,g.queue.shift())}
function defend(g,p,id,a){
 let att=g.people[a.from];check(p.i===a.to)
 if(id===1603){check(a.c>=1701&&a.c<=1709&&g.contracts>0);addStat(p,'defenses',1);fx(g,'guard',{who:p.i,from:a.from,c:1603,kind:'contract'});log(g,p.name+' · защита (контракт)',1603,{k:'defend',who:p.i,to:a.from,kind:'contract'});gain(g,p,1603,p.deck);g.contracts--;return}
 if(!id)return resolve(g,a)
 if(id===35){check(p.skulls.includes(35)&&!p.secretUsed);p.secretUsed=true;(p.revealed??=[]).push(35);addStat(p,'defenses',1);fx(g,'guard',{who:p.i,from:a.from,c:null,kind:'secret'});log(g,p.name+' · защита секретиком',undefined,{k:'defend',who:p.i,to:a.from,kind:'secret'});return}
 let pile=id===36126?p.field:p.hand;check((defs.includes(id)||id===36126)&&pile.includes(id))
 const gkind=(id===1629||(att&&(id===1601||id>=36426&&id!==36428)))?'reflect':id===1628?'counter':'block'
 addStat(p,'defenses',1);fx(g,'guard',{who:p.i,from:a.from,c:id,kind:gkind})
 discarded(p,take(pile,id));log(g,p.name+(gkind==='reflect'?' · отразил атаку':' · защита'),id,{k:'defend',who:p.i,to:a.from,kind:gkind})
 if([36106,36107,36136,36150,36126,1600,1601,1602,1628,1629].includes(id)||id>=36426)draw(p)
 if(id===36116){let cards=look(p,2);if(cards.length)discarded(p,take(cards,choose(p,'Сбрось одну из взятых карт',cards)));p.hand.push(...cards)}
 if(id===36106||id===36431)heal(p,3)
 if(id===36127)destroy(g,p,[p.hand,p.discard])
 if(id===36150)destroy(g,p)
 if(id===1602&&event(a.c))for(let t of clockwise(g,p))hit(g,t,damageFor(g,p,t,g.events.length,1602),p,1602,true)
 if(id===1628)p.counter=true
 if(id===1636&&p.discard.includes(id)){
  p.played.push(take(p.discard,id));log(g,p.name+' · немедленный розыгрыш',id)
  apply(g,p,id)
  if(p.i!==g.turn||g.between)p.discard.push(take(p.played,id))
 }
 if(att){
 if(id===36107||id===36136)hit(g,att,id===36107?2:5,p)
 if(id===36141){let x=removeCard(p,'Положить карту в сброс атакующего?',[p.hand,p.discard]);if(x)att.discard.push(x)}
 if(id===1639&&!(run?.delegated?.actor===att&&run.delegated.card===a.c)&&!gangAttacks.includes(a.c)&&p.discard.includes(id)&&!(run?.copy?.by===att&&run.copy.c===a.c)){
  const borrowed=run?.borrow?.card===a.c&&run.borrow.user===att?run.borrow:null
  const pile=borrowed?null:[att.played,att.field].find(s=>s.includes(a.c))
  if((pile||borrowed&&!borrowed.taken)&&yes(p,'Уничтожить щит и забрать атакующую карту?')){
   ownTrash(g,p,take(p.discard,id))
   if(borrowed)borrowed.taken=true
   if(pile)take(pile,a.c)
   p.hand.push(a.c)
  }
 }
 if(id===36428)weak(g,att)
 else if(id===1629){let t=target(p,g.people.filter(t=>t!==p));repeatAttack(g,p,t,a)}
 else if(id===1601||id>=36426){
 log(g,p.name+' возвращает эффект → '+att.name,a.c,{k:'reflect',who:p.i,to:att.i})
 if(a.deferred)a.redirect=att;else resolve(g,{...a,from:p.i,to:att.i,reflected:true})
 if(id===36429){if(a.deferred)a.bonus=4;else hit(g,att,4,p)}
 }
 }else if(id===1629&&(event(a.c)||type(a.c)==='legend')){
 let t=target(p,g.people.filter(t=>t!==p));log(g,p.name+' воссоздаёт атаку → '+t.name,a.c,{k:'redirect',who:p.i,to:t.i});breakCard(g,a.c,t,1,p,t.i,p)
 }
 if(id===36433)destroy(g,p)
}
function retire(p,j){
 p.hide.push(...p.crew.splice(j,1));p.used=p.used.filter(i=>i!==j).map(i=>i>j?i-1:i)
}
function helmet(g,p){
 let n=roll(g,p),d=g.doubles;heal(p,n);if(d)freeLegend(g,p,p.hand);if(n===7)loseToken(p)
}
function clockwise(g,p){return [...g.people.slice(p.i+1),...g.people.slice(0,p.i)]}
function removePlayed(g,p,c){
 const f=run?.borrow
 if(f?.card===c){
  if(!f.taken){f.taken=true;ownTrash(g,f.owner,c)}
 }else if(p.played.includes(c))ownTrash(g,p,take(p.played,c))
}
function borrowCard(g,p,owner,x,back=false){
 if(!x)return
 if([1612,1638].includes(x)){owner.hand.push(x);log(g,'Антимагия → рука игрока '+owner.name,x);return}
 log(g,p.name+' играет карту игрока '+owner.name,x,{k:'borrow',who:p.i,owner:owner.i})
 // Only Wild Magic transfers ownership of ongoing cards. A borrowed
 // non-ongoing card can still be taken by a shield during its attack.
 const keep=permanent(x)&&!back
 if(keep)p.field.push(x)
 const frame={card:x,owner,user:p,taken:false,previous:run.borrow}
 run.borrow=frame
 const legal=g.people.filter(y=>(y!==p||x===36006||x===1626)&&(x!==36102||[1,g.people.length-1].includes(Math.abs(p.i-y.i))))
 let t=targets.includes(x)?target(p,legal):undefined
 apply(g,p,x,t,true)
 // A borrowed card only supplies a type until it leaves play.
 if(!keep&&!frame.taken&&[1726,1730].includes(p.gang)&&g.turn===p.i&&!g.between){
  const info=summonInfo(p,[x])
  if(info.ready&&!summonInfo(p).ready){
   const reason=p.gang===1726?'Три типа':info.text
   const pick=choose(p,reason+' до возврата карты · призвать магангстера?',p.hide,true)
   if(pick){p.summoned=Number(p.summoned||0)+1;summon(p,pick)}
  }
 }
 run.borrow=frame.previous
 if(!keep&&!frame.taken){
  const destination=back?owner.deck:owner.discard;destination.push(x)
  log(g,(back?'Возврат на верх колоды · ':'Возврат в сброс · ')+owner.name,x,{k:'return',to:owner.i,zone:back?'deck':'discard'})
 }else if(keep)log(g,'Постоянка остаётся у игрока '+p.name,x)
 else log(g,'Карта перемещена эффектом до возврата',x)
}
function baseLegends(g){
 const unavailable=new Set([...g.people.flatMap(all),...(g.destroyed||[])])
 return seq(36158,12).filter(x=>!unavailable.has(x))
}
function apply(g,p,c,q,borrow=false){
 if(g.turn===p.i&&!g.between)p.actions++
 const a=g.people,enemies=clockwise(g,p),both=enemies.filter(x=>[1,a.length-1].includes(Math.abs(p.i-x.i)))
 const source=run?.source;if(run)run.source=c
 const oldPower=p.power,wasDoubled=p.doubled,atk=(n,t=q,k)=>attack(g,p,t,n,c,k)
 const played=[...p.field,...p.played,...(borrow&&!permanent(c)?[c]:[])],bin=p.discard,has=t=>played.filter(x=>is(x,t)).length
 const recover=(t,many=false)=>{let picked=bin.filter(x=>is(x,t));if(!many&&picked.length)picked=[choose(p,'Верни карту из сброса',picked)];if(!picked.length)p.power+=2;for(let x of picked)p.hand.push(...bin.splice(bin.indexOf(x),1))}
 if(c!==36005)p.power+=power[c]||0
 let die=()=>roll(g,p)
 switch(c){
 case 36003:if(!borrow&&p.skulls.includes(32))p.power+=2;break
 case 36006:atk(1);break
 case 36005:{
  if(p.gang===1735)summon(p)
  if(borrow){
   const options=[{label:'+2 мощи'},...enemies.map(t=>({label:'Колода · '+t.name}))]
   q=enemies[ask(p,'Шальная магия · выбери эффект',options)-1]
  }
  if(!q||q===p){p.power+=2;log(g,p.name+' · Шальная магия +2 мощи',c)}
  else if(top(q))borrowCard(g,p,q,q.deck.pop())
  else log(g,q.name+' · колода и сброс пусты',c)
  break
 }
 case 1604:{const lbl=id=>{const base=price(id),fin=damageFor(g,p,q,base,c,true);return fin!=null&&fin!==base?base+' → '+fin+' урона':base+' урона'};atk(price(choose(p,'Выбери карту для расчёта урона',[...p.thisTurn,c],false,lbl)));break}
 case 36100:p.onTop=1;break
 case 36101:if(deaths(p)>=3)draw(p,3);else p.power+=2;break
 case 36102:check(both.includes(q),'Выбери соседа');draw(p);atk(6);break
 case 36104:atk(5);break
 case 36105:draw(p);p.onBuy=(p.onBuy||0)+1;break
 case 36106:case 1628:draw(p);break
 case 36108:recover('beast');break
 case 36109:destroy(g,p,[bin]);break
 case 36110:if(p.field.includes(36132)&&p.deaths){let t=target(p,enemies.filter(t=>t.deaths),'Обменяться жетонами?',true);if(t)atk(0,t)};break
 case 36111:atk(q.discard.filter(defenseCard).length*2);break
 case 36112:wave(g,p,enemies,t=>atk(7,t));break
 case 36113:atk(0);break
 case 36114:atk(0,q,'discard5');break
 case 36115:wave(g,p,enemies,t=>atk(0,t,'drop'));break
 case 36117:if(top(p)){let x=p.deck.pop();if(ask(p,'Верхняя карта колоды',[{card:x,label:'Взять'},{card:x,label:'Уничтожить'} ]))ownTrash(g,p,x);else p.hand.push(x)};break
 case 36118:heal(p,2);wave(g,p,enemies.filter(t=>t.hp<p.hp),t=>atk(5,t));break
 case 36119:recover('spell');break
 case 36120:draw(q);draw(p);break
 case 36121:if(g.turn===p.i&&!g.between&&p.actions===1){discardAll(p,p.hand.splice(0));draw(p,4)}break
 case 36122:draw(p);heal(p,2);break
 case 36123:draw(p);atk(10);break
 case 36124:p.power+=5-deaths(p);break
 case 36125:{draw(p,2);let x=choose(p,'Сбрось карту для лечения',p.hand);if(x){
 discarded(p,take(p.hand,x));heal(p,price(x))
 if(p.hp===25&&p.deaths){g.bag.push(loseToken(p));shuffle(g.bag);g.tokens++}
 }break}
 case 36126:heal(p,3);break
 case 36128:revealTops(g,p,enemies);break
 case 36129:draw(p);atk(0);break
 case 36131:wave(g,p,both,t=>atk(5,t));break
 case 36133:atk(3,q,'weak');break
 case 36134:recover('wizard');break
 case 36135:{let dealt=wave(g,p,enemies,t=>{const n=4*t.discard.filter(x=>type(x)==='legend').length;return atk(n,t)&&n}).some(Boolean);if(!dealt)destroy(g,p)};break
 case 36137:{
  const shown=top(p),before=p.hp
  if(shown)heal(p,price(shown))
  log(g,p.name+' · Сумка радости +3 мощи · '+(shown?'верх своей колоды за '+price(shown)+' · лечение +'+(p.hp-before):'колода и сброс пусты'),shown,{k:'bag',who:p.i,n:p.hp-before})
  break
 }
 case 36139:p.power+=p.deaths+count(p.field,36132);break
 case 36140:recover('item');break
 case 36142:atk(4,weakest(p,enemies));break
 case 36143:atk(0);break
 case 36144:if(top(p)&&ask(p,'Верхняя карта колоды',[{card:top(p),label:'Оставить'},{card:top(p),label:'Уничтожить'}]))ownTrash(g,p,p.deck.pop());break
 case 36145:{let n=count([...bin,...played],36000);if(!wave(g,p,enemies,t=>atk(2*n,t)).some(Boolean)||!n)draw(p)};break
 case 36146:{const n=3*permanents(g,p);wave(g,p,enemies,t=>atk(n,t));break}
 case 36148:draw(p,2);break
 case 36149:case 36428:case 1614:{let ok=wave(g,p,enemies,t=>atk(0,t,'weak')).every(Boolean);if(ok&&c===1614&&g.tokens<=3)for(let i=0;g.weak;i++)weak(g,enemies[i%enemies.length]);break}
 case 36151:wave(g,p,enemies,t=>{
  const x=t.hand.length?t.hand.splice(randomInt(t.hand.length),1)[0]:null
  if(x)discarded(t,x)
  atk(x?price(x):0,t)
 });break
 case 36158:draw(p,3);hit(g,p,3);break
 case 36159:heal(p,[...p.hand,...bin,...played].filter(x=>type(x)==='start').length);break
 case 36160:atk(0,q,'weak');break
 case 36161:{let x=g.main.pop();if(x)log(g,'Раскрыта карта основной колоды',x);if(event(x)){log(g,'Раскрыт и уничтожен без розыгрыша · +3 мощи',x);g.events.push(x);p.power+=3}else if(x)gain(g,p,x,p.deck);break}
 case 36162:recover('item',true);break
 case 36163:if(g.events.length)replayEvent(g,p,1);break
 case 36164:recover('spell',true);break
 case 36165:{
  const pool=seq(58,8).filter(x=>!a.some(t=>hasTrait(t,x)))
  if(pool.length){
   const next=shuffle(pool)[0]
   if(p.temp)(p.extraTraits??=[]).push(next)
   else p.temp=next
  }
  break
 }
 case 36166:atk(4);break
 case 36167:draw(p);wave(g,p,enemies,t=>atk(1,t));break
 case 36168:{
 draw(p)
 let choices=[bin,p.hand].filter(s=>s.includes(36000))
 if(choices.length===2){
  const option=ask(p,'Уничтожить вялую палочку',[{label:'В обеих стопках'},{label:'Только в сбросе'},{label:'Только в руке'}])
  if(option)choices=[choices[option-1]]
 }
 for(let pile of choices)ownTrash(g,p,take(pile,36000))
 break}
 case 36169:p.power=2*p.power+(p.spent||0);p.doubled=true;break
 case 1603:{let n=die(),boss=g.people.find(x=>x.gang===1700)
 if(n<=5){hit(g,p,p.hp,boss);removePlayed(g,p,c)}
 else if(n<=8){draw(p);if(boss)draw(boss)}
 else if(n<12)draw(p,2);else {if(g.legends.length)freeLegend(g,p);heal(p,666)}break}
 case 1600:draw(p);p.power+=has('beast');break
 case 36426:{let pair=look(p,2);destroy(g,p,[pair]);if(pair.length>1){let x=choose(p,'Какую карту оставить сверху?',pair);take(pair,x);pair.unshift(x)}p.deck.push(...pair.reverse())};break
 case 36427:case 36434:{let t=c===36427?'beast':'wizard';wave(g,p,enemies,x=>atk(2*(has(t)+bin.filter(y=>type(y)===t).length),x));break}
 case 36429:p.power+=2*deaths(p)-2;break
 case 36430:case 1613:atk(7);break
 case 36431:heal(p,6);break
 case 36432:if(g.events.length)replayEvent(g,p,2);break
 case 36433:{let x=choose(p,'Заменить карту барахолки?',g.market,true);if(x){trash(g,take(g.market,x));while(g.main.length){let y=g.main.pop();if(event(y))breakCard(g,y);else{g.market.push(y);break}}}};break
 case 36435:case 36437:if(bin.filter(x=>is(x,c===36435?'item':'spell')).length>=3)p.power+=3;break
 case 1611:{let n=die(),d=g.doubles
 // Free gains always take the bottom legend (Brotherhood, p. 9).
 const legend=g.legends.length===1&&!g.lock&&g.legends[0]===1621?1621:999
 let x=choose(p,'Бросок '+n+' · получить карту?', [...g.market,g.magic?36005:null,p.lice?1600:null,g.legends.length?legend:null].filter(y=>y&&(y===999?8:price(y))<n),true)
 if(x){
  const fromLegends=x===999||x===1621
  if(fromLegends)x=g.legends.pop()
  else if(x===36005)g.magic--
  else if(x===1600)p.lice--
  else take(g.market,x)
  const toHand=d&&ask(p,'Дубль · взять карту на руку?',[{label:'Нет'},{card:x,label:'На руку'}])
  gain(g,p,x,toHand?p.hand:fromLegends?p.deck:hasTrait(p,58)&&price(x)<=4?p.deck:p.discard,fromLegends&&!toHand)
 }}break
 case 1615:atk(5);atk(5,target(p,enemies,'Вторая атака'));break
 case 1616:playRepeats(g,c,[p],true,q);break
 case 1617:{rolledAttack(g,p,q,c)};break
 case 1618:draw(p);summon(p);break
 case 1619:{draw(p);let x=choose(p,'Скопируй атаку магангстера',a.flatMap(t=>t.crew));if(gangAttacks.includes(x)){
 if(x===1717&&!p.thisTurn.some(defenseCard))break
 if(x===1733){const enemyHas=a.some(t=>t!==p&&t.crew.includes(1733));const pool=enemyHas?[...p.crew]:p.crew.filter(y=>y!==1733);if(!pool.length)break
 retire(p,p.crew.indexOf(choose(p,'Пожертвуй другим магангстером',pool)))}
 strikeGang(g,p,[1705,1737].includes(x)?p:target(p,a),x,-1)
 }};break
 case 1624:{
  draw(p)
  const victims=enemies.map(t=>declared(g,p,t,c)).filter(Boolean)
  wave(g,p,victims,t=>dealDeclared(g,p,t,0,c))
  break
 }
 case 1634:draw(p);atk(0,weakest(p,enemies));break
 case 1620:{let pool=baseLegends(g);if(!pool.length)break;let x=pool[randomInt(pool.length)];log(g,'Случайная легенда',x);apply(g,p,x,targets.includes(x)?target(p,enemies):undefined,true)
 if(x===36162){removePlayed(g,p,c);p.deck.push(x)}};break
 case 1625:{let pool=shuffle(baseLegends(g)),x=pool.pop();if(x){breakCard(g,x,null,0,p,g.turn,p);if(x===36166)for(let y of pool.slice(0,2))breakCard(g,y,null,0,p,g.turn,p)}};break
 case 1621:{
  const pool=g.legends.slice(0,3)
  if(!pool.length)break
  // Looking at the stack never clears a lock from a previous purchase.
  const options=pool.map((card,i)=>({
   card,open:!g.lock&&(i===0||g.castleReveal!==false),
   cost:payment(g,p,card,card)
  }))
  const chosen=options[ask(p,'Какую легенду оставить наверху?',options,c,{castle:'top',power:p.power})]
  take(pool,chosen.card)
  if(pool.length>1){
   const bottom=ask(p,'Какую легенду положить под самый низ?',pool.map(card=>({card})),c,{castle:'bottom',chosen})
   pool.push(...pool.splice(bottom,1))
  }
  // Commit only after both choices. Pending snapshots must not expose the fourth legend.
  if(!chosen.open)g.lock=true
  g.legends.splice(0,3,chosen.card)
  g.legends.push(...pool)
  if(!g.lock)log(g,p.name+' · Замок оставил легенду открытой',chosen.card,{k:'castle',who:p.i})
  else log(g,p.name+' · после Замка стопка закрыта до конца хода',1621,{k:'castle',who:p.i})
  break
 }
 case 1623:playRepeats(g,c,[p],true);break
 case 1626:atk(1);break
 case 1627:{rolledAttack(g,p,q,c)};break
 case 1629:heal(p,7);break
 case 1630:atk(0,q,'one');break
 case 1631:draw(p);p.double=true;break
 case 1632:{let n=die(),d=g.doubles;for(let i=0;i<(n<6?0:n<9?1:2);i++)freeLegend(g,p);if(!d)removePlayed(g,p,c)};break
 case 1633:atk(0);break
 case 1636:helmet(g,p);break
 case 1637:destroy(g,p);p.reveal=true;if(g.magic&&yes(p,'Взять шальную магию на руку?')){g.magic--;gain(g,p,36005,p.hand)};break
 case 1640:draw(p);for(let x of g.main.splice(-3)){if(event(x)){p.power+=3;log(g,'Уничтожен без розыгрыша · +3 мощи',x)}trash(g,x)}break
 }
 if(run)run.source=source
 if(p.thisTurn&&g.turn===p.i&&!g.between){
 p.thisTurn.push(c)
 if(hasTrait(p,60)&&types(p.thisTurn).size>=4&&!p.typeBonus){p.typeBonus=true;draw(p);p.power++}
 if(hasTrait(p,61)&&['beast','wizard'].includes(type(c))&&count(p.thisTurn,c)===1&&new Set(p.thisTurn.filter(x=>type(x)===type(c))).size===2)p.power+=2
 if(hasTrait(p,62)&&is(c,'item')&&p.thisTurn.filter(x=>is(x,'item')).length===2&&bin.length){let best=choose(p,'Положи карту из сброса на верх колоды',bin,true);if(best)p.deck.push(...bin.splice(bin.indexOf(best),1))}
 if(hasTrait(p,64)&&type(c)==='spell'&&top(p)&&ask(p,'Сбросить верхнюю карту?',[{label:'Оставить'},{card:top(p),label:'Сбросить'}]))discarded(p,p.deck.pop())
 if(hasTrait(p,65)&&type(c)==='beast')heal(p,vp[c]||0)
 let i=['wizard','beast','item','spell'].indexOf(is(c,'item')?'item':type(c))
 if(i>=0&&!p.triggered.includes(i)){draw(p,count(p.field,36154+i));p.triggered.push(i)}
 }
 if(p.doubled&&c!==36169&&!borrow&&wasDoubled&&g.turn===p.i)p.power+=p.power-oldPower
 p.power=Math.max(0,p.power)
}
function begin(g){
 const p=g.people[g.turn];for(let t of g.people)t.counter=false;p.power=0;p.spent=0;p.doubled=false;p.reveal=false;p.activated=false;p.thisTurn=[];p.typeBonus=false;p.bonus=false;p.extra=0;p.actions=0;p.triggered=[];p.healed=0;p.used=[];p.summoned=false;p.discount=0;p.double=false;p.onTop=0;p.onBuy=0
 while(g.market.length<5&&g.main.length){let c=g.main.pop();if(event(c))breakCard(g,c);else g.market.push(c)}
 if(g.market.length<5)g.last=true
 heal(p,count(p.field,36130)*permanents(g,p))
 log(g,'Ход · '+p.name,undefined,{k:'turn',who:p.i})
 fx(g,'turn',{who:p.i,round:g.round})
}
function finish(g){
 if(g.phase==='end')return
 delete g.pending
 for(let p of g.people){
 for(const k of p.skulls)if(secret.includes(k)&&!p.revealed?.includes(k))log(g,p.name+' раскрывает секретик',undefined,{k:'token',token:k,who:p.i})
 const remaining=p.skulls.filter(k=>[20,21,25,27,28,30,40,42,43].includes(k))
 while(remaining.length){
  const k=token(p,p,'Какой жетон применить первым при подсчёте?',remaining)
  take(remaining,k)
  if(k===30)for(let i=0;i<count(all(p),36003)&&g.weak;i++){g.weak--;p.discard.push(36000)}
  if(k===40)for(let pile of [p.hand,p.played,p.discard,p.deck])while(pile.includes(36000)){take(pile,36000);g.weak++}
 }
 let a=all(p)
 let remove=p.skulls.filter(k=>({20:4,21:2,28:4,42:4})[k]<=a.filter(c=>type(c)===({20:'wizard',21:'place',28:'beast',42:'spell'})[k]).length)
 for(const k of remove)log(g,p.name+' · выполнено условие, жетон уничтожен',undefined,{k:'token',token:k,who:p.i})
 p.skulls=p.skulls.filter(k=>!remove.includes(k));p.deaths=p.skulls.length
 }
 let pair=g.people.filter(x=>x.skulls.includes(27)||x.skulls.includes(43))
 if(pair.length===2)for(let p of pair){log(g,p.name+' · парный жетон уничтожен');p.skulls=p.skulls.filter(x=>x!==27&&x!==43);p.deaths=p.skulls.length}
 g.phase='end';g.endedAt=Date.now();fx(g,'end',{});g.results=g.people.map(score).sort((a,b)=>b.points-a.points||b.legends-a.legends||a.deaths-b.deaths)
}
function next(g){
 if(g.lock&&!g.dlc&&g.legends.length&&!g.finalTurn&&g.tokens&&!g.last&&g.main.filter(c=>!event(c)).length+g.market.length>=5){
  g.lock=false;g.between=true;for(const t of g.people)t.counter=false
  breakCard(g,g.legends[0],null,0,null,(g.turn+1)%g.people.length)
  g.between=false
 }
 g.lock=false
 if(g.finalTurn||!g.legends.length||!g.tokens||g.last||g.main.filter(c=>!event(c)).length+g.market.length<5)return finish(g)
 g.turn=(g.turn+1)%g.people.length;g.round++;begin(g)
}
function end(g,p,skip=false){
 p.power=0;p.onBuy=0;p.onTop=false;p.double=false;p.reveal=false
 if(p.played.includes(36436))p.deck.unshift(...p.played.splice(p.played.indexOf(36436),1))
 g.lastPlay={i:p.i,cards:[...p.thisTurn]};p.discard.push(...p.hand.splice(0),...p.played.splice(0))
 draw(p,(g.prize===p.i&&!g.dlc?6:5)+p.extra)
 if(g.prize===p.i&&!g.dlc&&p.hand.length){if(skip)drop(p);else{g.choice='prize';return}}
 next(g)
}
const gangAttacks=[1701,1702,1703,1704,1705,1707,1708,1709,1714,1715,1716,1717,1720,1721,1722,1724,1725,1727,1728,1729,1731,1733,1734,1737,1739,1740]
function payment(g,p,c,topLegend=g.legends[0]){return Math.max(0,price(c)+extra(p,c)-(c===topLegend&&g.dlc?Number(g.prize===p.i)*(p.skulls.includes(44)?2:1)+(p.discount||0):0))}
function perform(g,i,m){
 const p=g.people[i],q=g.people[m.target],k=m.index
 check(p&&g.phase!=='end')
 if(m.action==='finish'&&i===0&&g.phase==='play')return finish(g)
 if(g.phase==='pick'){
 if(p.traits.length)p.trait=p.traits.includes(m.trait)?m.trait:p.traits[0]
 p.traits=[]
 check(m.action==='pick'&&!p.fam&&p.offers.includes(m.id),'Выбери своего фамильяра')
 p.fam=m.id;g.reserve.push(...p.offers.filter(x=>x!==m.id));p.offers=[]
 if(g.people.every(t=>t.fam)){g.phase='play';begin(g)}return
 }
 if(g.queue.length){check(m.action==='defend','Ожидается защита');return defense(g,p,m.id)}
 check(i===g.turn,'Сейчас ход другого игрока')
 if(g.choice){
 check(m.action==='discard'&&Number.isInteger(k)&&p.hand[k],'Выбери карту для сброса')
 let x=p.hand.splice(k,1)[0];discarded(p,x);let kind=g.choice;g.choice=null
 if(kind==='prize')next(g);else {heal(p,price(x));if(p.hp===25&&p.deaths){g.bag.push(loseToken(p));shuffle(g.bag);g.tokens++}}return
 }
 if(g.dlc&&!p.gang){
 check(m.action==='gang'&&g.gangs.includes(m.id),'Сначала выбери банду')
 p.gang=m.id;g.gangs.splice(g.gangs.indexOf(m.id),1)
 p.hide=[...gangRosters[m.id]]
 if(p.gang===1713)p.lice=3
 if(p.gang===1730)summon(p,1732)
 if(g.drafting){
 log(g,p.name+' · выбор банды',m.id)
 g.turn=(g.turn+1)%g.people.length
 if(g.people.every(t=>t.gang)){g.drafting=false;g.gangs=[];begin(g)}
 }
 return
 }
 if(p.hand.includes(1603))check(m.action==='play'&&p.hand[k]===1603,'Сначала сыграй контракт')
 switch(m.action){
 case 'sacrifice':{
 check(Number.isInteger(m.index)&&p.crew[m.index]===1732&&g.tokens>0);retire(p,m.index)
 giveSkull(g,p)
 let pool=g.main.splice(-7);if(pool.length){const x=take(pool,choose(p,'Получи карту из семи',pool));log(g,p.name+' · Гроб Марли',x);gain(g,p,x)};g.main.unshift(...pool);break}
 case 'secret':{
 let k=m.id;check([26,33,37].includes(k)&&p.skulls.includes(k)&&!(p.revealed||[]).includes(k))
 let c=choose(p,'Получи карту с барахолки',secretOptions(g,k));check(c,'Подходящей карты на барахолке нет');gain(g,p,take(g.market,c),hasTrait(p,58)&&price(c)<=4?p.deck:p.discard);(p.revealed??=[]).push(k);log(g,p.name+' · секретик',c);break}
 case 'trait':check(hasTrait(p,63)&&!p.bonus&&p.hp>=4,'Нужно не менее 4 жизней');p.bonus=true;hit(g,p,4,p);draw(p);break
 case 'play':{
 check(Number.isInteger(k)&&p.hand[k])
 let c=p.hand[k];if(targets.includes(c))check(q&&(p!==q||c===36006||c===1626),'Выбери цель')
 p.hand.splice(k,1);(permanent(c)?p.field:p.played).push(c)
 const before=p.power
 log(g,p.name+' · розыгрыш',c,{k:'play',who:p.i,to:q?.i});addStat(p,'plays');fx(g,'play',{who:p.i,c});apply(g,p,c,q)
 if(p.power!==before&&c!==36001)log(g,p.name+' · мощь '+before+' → '+p.power,c,{k:'power',who:p.i})
 break}
 case 'buy':{
 let c=m.id;check(Number.isInteger(c))
 let legend=c===g.legends[0]&&!g.lock,market=g.market.includes(c)
 check(market||legend||c===1600&&p.lice>0||c===36005&&g.magic>0||c===p.fam&&!p.bought&&!g.dlc,'Карта недоступна')
 let n=payment(g,p,c)
 const buyFrom=market?'market':legend?'legend':c===36005?'magic':c===1600?'lice':'fam'
 check(p.power>=n,'Не хватает мощи');p.power-=n;p.spent=(p.spent||0)+n
 addStat(p,'cardsBought',1);if(!p.stat?.topBuy||n>p.stat.topBuy.cost)(p.stat??={}).topBuy={id:c,cost:n}
 if(market)g.market.splice(g.market.indexOf(c),1)
 else if(legend){g.legends.shift();g.lock=true}
 else if(c===36005)g.magic--;else if(c===1600)p.lice--;else p.bought=true
 const buyDest=c===1632?'played':(p.onTop||(hasTrait(p,58)&&market&&price(c)<=4))?'deck':'discard'
 fx(g,'buy',{who:p.i,c,cost:n,from:buyFrom,dest:buyDest})
 log(g,p.name+' · покупка за '+n,c,{k:'buy',who:p.i,n,from:buyFrom})
 gain(g,p,c,hasTrait(p,58)&&market&&price(c)<=4?p.deck:p.discard);break}
 case 'summon':{
 check(p.gang&&p.hide.includes(m.id)&&(p.gang!==1719||m.id===1723))
 const info=summonInfo(p);check(info.ready,'Условие призыва · '+info.text)
 p.summoned=Number(p.summoned||0)+1;summon(p,m.id);break}
 case 'activate':{
 check(p.field.includes(1638)&&!p.activated);p.activated=true
 wave(g,p,clockwise(g,p).filter(t=>[1,g.people.length-1].includes(Math.abs(t.i-p.i))),t=>attack(g,p,t,6,1638))
 break}
 case 'bear':{
 check(Number.isInteger(k)&&p.crew[k]===1723&&!p.used.includes(k));let cards=g.main.splice(-2);for(let x of cards){log(g,'Мишка-культишка · уничтожена',x);trash(g,x)}
 if(cards.some(event)){retire(p,k);let pool=shuffle(p.hide.filter(x=>x!==1723));if(pool.length)summon(p,pool[0])}else p.used.push(k)
 break}
 case 'strike':{
 let c=p.crew[k];check(Number.isInteger(k)&&gangAttacks.includes(c)&&!p.used.includes(k)&&q&&q!==p)
 if(c===1717)check(p.thisTurn.some(defenseCard),'Сначала сыграй защиту')
 p.used.push(k);strikeGang(g,p,q,c,k);break}
 case 'end':end(g,p);break
 default:throw Error('Неизвестное действие')
 }
}
function strikeGang(g,p,q,c,k){
 let enemies=clockwise(g,p)
 if(run)run.source=c
 log(g,p.name+' · атака банды',c)
 let again
 do{
 if(again)q=target(p,k<0?g.people:enemies,'Дубль · повтори атаку')
 again=false
 let n=({1704:8,1708:sum(q.hand.map(price)),1709:Math.ceil(q.hp/2),1714:count(p.crew,c),1716:2,1727:p.discard.filter(x=>type(x)==='legend').length*3,1728:3,1729:3,1731:deaths(p),1733:5,1734:p.healed||0,1740:price(p.deck.at(-1))})[c]||0
 if(c===1705){wave(g,p,[p,...clockwise(g,p)],t=>attack(g,p,t,0,c));return}
 if(c===1737){let victims=enemies.map(t=>declared(g,p,t,c)).filter(Boolean);if(victims.length){let x=top(p);log(g,'Раскрыта карта',x);wave(g,p,victims,t=>dealDeclared(g,p,t,price(x),c))}return}
 if(c===1733&&k>=0){
  const idxPool=p.crew.map((card,i)=>({card,i,used:p.used.includes(i)})).filter(o=>o.i!==k)
  if(!idxPool.length){check(k<0,'Нужен второй магангстер');return}
  const pick=idxPool.length===1?idxPool[0]:idxPool[ask(p,'Кого пожертвовать?',idxPool.map(o=>({card:o.card,label:o.used?'Использован':'Готов'})))]
  retire(p,pick.i)
 }
 let d=false,pre=[1720,1721,1722,1724,1725,1740].includes(c)
 let entry
 if(pre){entry=declared(g,p,q,c);if(!entry)return;q=entry.victim}
 if([1720,1721,1722,1724,1725].includes(c)){n=roll(g,p);d=g.doubles}
 if(c===1720||c===1721)again=d
 if(c===1720){if(n>8){const killed=hit(g,q,q.hp,entry.reflector||p,c,true);afterDeclared(g,p,entry);if(entry.reflector&&killed)break;continue}n=1}
 if(c===1721)n=n<=6?5:0
 if(c===1740){n=price(top(p));log(g,'Раскрыта карта',top(p))}
 const kind=c===1707||c===1733?'weak':c===1702?'random':c===1703?'drop':''
 const ok=pre||attack(g,p,q,n,c,kind)
 if(pre){
  if(entry.reflector)resolve(g,{from:entry.reflector.i,to:p.i,c,kind,base:n,reflected:true})
  else attackEffect(g,p,q,n,c,kind,0,true)
 }
 if(c===1728)p.discount=(p.discount||0)+1
 if(c===1729&&g.legends.length){
 const cards=g.legends.splice(0,3),topOrig=cards[0],x=choose(p,'Уничтожь одну легенду',cards)
 trash(g,take(cards,x))
 let first=cards[0]
 if(cards.length>1){first=choose(p,'Какую легенду положить сверху?',cards);take(cards,first);cards.unshift(first)}
 if(x===topOrig||first!==topOrig)g.lock=true
 g.legends.unshift(...cards)
 }
 if(ok&&c===1721&&!n)drop(q)
 if(d&&c===1722&&g.market.length>=3&&yes(p,'Уничтожить три карты барахолки и накрутить жизни?')){
 let v=0;for(let i=0;i<3;i++){let x=choose(p,'Уничтожь карту '+(i+1)+' из 3',g.market);v+=price(x);trash(g,take(g.market,x))}heal(p,v)}
 if(d&&c===1724){draw(p,2);if(ok)discard(q,2)}
 if(d&&c===1725&&p.hide.length&&yes(p,'Призвать магангстера?'))summon(p)
 if(entry)afterDeclared(g,p,entry)
 }while(again)
}
function view(g,i){
 const pending=g.pending,subject=pending?.open?.find(x=>x.to===i)??pending?.prompt
 const decision=subject?(subject.to===i?{...subject,batch:pending.batch}:{to:subject.to}):null
 if(decision){
  if(subject.to===i)decision.step=[g.logSeq||0,pending.answers.length,pending.actor].join('.')
  decision.waiting=pending.open?.map(x=>x.to)??[subject.to]
  if(pending.move?.action==='play')decision.playing=g.people[pending.actor].hand[pending.move.index]
  decision.kind=pending.open?'sealed':subject.meta?.kind==='defense'?'defense':'choice'
 }
 if(pending?.snapshot)g=pending.snapshot
 let {pending:privateState,reserve,bag,main,events,people,queue,legends,...pub}=g
 return {...pub,...(g.drafting?{gangRosters}:{}),rlyehOwner:pending?.rlyehOwner??rlyehOwner(g),decision,summonInfo:people[i].gang?summonInfo(people[i]):undefined,prices:Object.fromEntries([...g.market,36005,g.people[i].fam,g.lock?null:g.legends[0]].filter(Boolean).map(c=>[c,payment(g,g.people[i],c)])),me:i,mainCount:main.length,legend:g.lock?null:legends[0],legendCount:legends.length,defense:queue[0],people:people.map((p,j)=>{
 let {deck,hand,offers,hide,traits,skulls,...other}=p
 if(g.phase==='pick'&&i!==j)delete other.trait
 return {...other,topCard:((i===j&&p.crew.includes(1736))||(j!==g.turn&&revealsEnemyTops(g)))?deck.at(-1):undefined,skulls:skulls.map(k=>i===j||p.revealed?.includes(k)||!secret.includes(k)||g.phase==='end'?k:-1),deckCount:deck.length,handCount:hand.length,...(i===j?{hand,offers,hide,traits,usableSecrets:skulls.filter(k=>secretMarket[k]&&!p.revealed?.includes(k)&&secretOptions(g,k).length),ownsCthulhu:all(p).includes(36151)}:{})}
 })}
}
const knownCardIds=new Set(db.map(x=>x.id))
function performDev(g,i,m){
 const t=g.people[m.target??i]
 if(m.op==='mayhem'){
  const c=Number(m.id);check(event(c),'Нужен ID беспредела (36400–36425 или 1605–1610)')
  breakCard(g,c,null,0,null,g.turn,null)
  return
 }
 if(m.op==='skull'){
  const k=Number(m.id);check(t&&Number.isInteger(k)&&k>=0&&k<50,'Нужен жетон 0–49')
  t.skulls.push(k);t.deaths++;log(g,'[DEV] '+t.name+' получил жетон '+k)
  if(m.trigger)skullEffect(g,t,k)
  return
 }
 throw Error('Неизвестная dev-операция')
}
function runDev(g,i,m){
 check(g&&g.phase==='play','Доступно только во время партии')
 if(m.op==='clearPending'){delete g.pending;g.queue=[];g.choice=null;log(g,'[DEV] Очередь решений очищена');return}
 if(m.op==='mayhem'||(m.op==='skull'&&m.trigger)){
  check(!g.pending&&!g.queue.length,'Сначала заверши или очисти текущее решение')
  const move={op:m.op,target:m.target??i,id:Number(m.id),trigger:!!m.trigger}
  const draft=structuredClone(g)
  run={answers:[],rolls:[],roll:0,step:0,game:draft}
  try{
   performDev(draft,i,move)
   refreshRevealed(draft)
   draft.people.forEach((v,j)=>Object.assign(g.people[j],v))
   Object.assign(g,draft,{people:g.people});delete g.pending
  }catch(e){
   if(!(e instanceof Need))throw e
   g.pending={actor:i,move,answers:[],rolls:[],prompt:e.prompt,open:e.open,snapshot:draft,rlyehOwner:rlyehOwner(draft),dev:true}
   if(e.open)g.pending.batch=entropy(2147483647)
  }finally{run=null}
  return
 }
 const t=g.people[m.target??i];check(t,'Игрок не найден')
 if(m.op==='give'){
  const c=Number(m.id),zone=m.zone||'hand'
  check(knownCardIds.has(c),'Неизвестный ID карты: '+c)
  check(['hand','deck','discard','field','crew','hide'].includes(zone),'Неизвестная зона')
  t[zone].push(c)
  log(g,'[DEV] '+t.name+' + '+zone,c)
 }else if(m.op==='set'){
  if(m.hp!=null){const v=Number(m.hp);check(Number.isInteger(v)&&v>=0&&v<=25,'HP должно быть 0–25');t.hp=v}
  if(m.power!=null){const v=Number(m.power);check(Number.isInteger(v)&&v>=0&&v<=99,'Мощь 0–99');t.power=v}
  if(m.deaths!=null){const v=Number(m.deaths);check(Number.isInteger(v)&&v>=0&&v<=20,'Смерти 0–20');t.deaths=v}
  if(m.prize===true)g.prize=t.i
  if(m.prize===false&&g.prize===t.i)g.prize=-1
  log(g,'[DEV] Изменены статы: '+t.name)
 }else if(m.op==='skull'){
  const k=Number(m.id);check(Number.isInteger(k)&&k>=0&&k<50,'Нужен жетон 0–49')
  t.skulls.push(k);t.deaths++;log(g,'[DEV] '+t.name+' получил жетон '+k)
 }else if(m.op==='legend'){
  const c=Number(m.id);check(type(c)==='legend','Нужен ID легенды')
  g.lock=false;g.legends=g.legends.filter(x=>x!==c);g.legends.unshift(c)
  log(g,'[DEV] Наверх легенд поставлена',c)
 }else if(m.op==='market'){
  const c=Number(m.id),slot=Math.max(0,Math.min(4,Number(m.slot)|0))
  check(knownCardIds.has(c),'Неизвестный ID карты: '+c)
  g.market[slot]=c
  log(g,'[DEV] Барахолка ['+(slot+1)+']',c)
 }else if(m.op==='setTurn'){
  g.turn=t.i;g.drafting=false;g.between=false;g.choice=null;delete g.pending;g.queue=[]
  begin(g)
  log(g,'[DEV] Ход передан: '+t.name)
 }else throw Error('Неизвестная dev-операция')
}
module.exports={payment,create,command,view,finish,check,targets,defs,cost,vp,gangAttacks,hit,score,runDev}

