'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const E=require('./engine')
const send=(g,i,action,fields)=>E.command(g,i,{action,...fields})
const reply=(g,index=0,i=g.pending.prompt.to)=>send(g,i,'answer',{index})
const cast=(g,c,target=1)=>{g.people[g.turn].hand.unshift(c);send(g,g.turn,'play',{index:0,target})}
function setup(n=2,dlc=true){
 const g=E.create(Array.from({length:n},(_,i)=>({name:'P'+i,avatar:i})),{first:0,dlc})
 for(const p of g.people){
  if(dlc)send(g,p.i,'gang',{id:[1710,1713,1719,1726,1730][p.i]})
  else send(g,p.i,'pick',{id:p.offers[0]})
  p.trait=null;p.hand=[];p.deck=Array(10).fill(36001);p.discard=[]
 }
 g.events=[];g.main=Array(10).fill(36103);g.market=Array(5).fill(36103)
 return [g,...g.people]
}
function event(g,c){g.market.pop();g.main.push(c);send(g,g.turn,'end')}
function strike(g,c){const a=g.people[0];a.crew.push(c);send(g,0,'strike',{index:a.crew.length-1,target:1})}
test('Палочка через Шальную магию позволяет выбрать себя и добрать две карты после смерти',()=>{
 const [g,a,b]=setup(2,false);b.deck=[36006];a.hp=1;g.bag=[4];g.tokens=1
 cast(g,36005);reply(g,0)
 assert.equal(a.hp,11);assert.equal(a.hand.length,2);assert.equal(g.prize,-1);assert.deepEqual(b.discard,[36006])
})
test('Горькая попка возвращает постоянку, Шальная магия оставляет её у разыгравшего',()=>{
 const [g,a,b]=setup();b.deck=[36126];a.hp=10
 strike(g,1739);assert.equal(a.hp,13);assert.deepEqual(b.deck,[36126]);assert.deepEqual(a.field,[])
 cast(g,36005);assert.deepEqual(a.field,[36126]);assert.equal(b.deck.length,0)
})
test('Подглядор видит следующий верх до второго выбора, остальные руки и скрытые колоды закрыты',()=>{
 const [g,a,b]=setup(3);a.crew=[1736];b.deck=[36112,36005];cast(g,36005)
 const v=E.view(g,0);assert.equal(v.people[1].topCard,36112)
 assert(!v.people[1].deck&&!v.people[1].hand&&!v.pending)
 assert.equal(E.view(g,2).people[1].topCard,36112);reply(g,0)
 assert.equal(a.power,2)
})
test('Орудие декапитализации раскрывает полную руку и наносит урон за каждую легенду',()=>{
 const [g,a,b]=setup();b.hand=[1621,36001];cast(g,1624)
 assert.equal(b.hp,10);assert.equal(a.hand.length,1)
 for(const x of b.hand)assert(E.view(g,0).log.some(l=>l.c===x))
})
test('Защита отменяет раскрытие руки',()=>{
 const [g,a,b]=setup();b.hand=[1621,36120];cast(g,1624);reply(g,1)
 assert.equal(b.hp,20);assert(!g.log.some(l=>l.c===1621))
})
test('Катюша реагирует на сброс с верха колоды',()=>{
 const [g,a,b]=setup();a.crew=[1721];a.discard=[36003];cast(g,36128);reply(g,1);reply(g,1)
 assert.deepEqual(b.discard,[36001]);assert.deepEqual(g.destroyed,[36003])
})
test('Щит забирает атакующую постоянку и сам уничтожается',()=>{
 const [g,a,b]=setup();a.field=[1638];b.hand=[1639];send(g,0,'activate');reply(g,1);reply(g,1)
 assert.deepEqual(a.field,[]);assert.deepEqual(b.hand,[1638]);assert.deepEqual(g.destroyed,[1639]);assert.equal(b.hp,20)
})
test('Щит не забирает магангстера',()=>{
 const [g,a,b]=setup();b.hand=[1639];strike(g,1704);reply(g,1)
 assert.deepEqual(b.discard,[1639]);assert.deepEqual(a.crew,[1704]);assert(!g.pending)
})
test('Скейт пересчитывает урон по сбросу новой цели и допускает защиту',()=>{
 const [g,a,b,c]=setup(3);b.hand=[1629];b.discard=[36107,36120];c.discard=[36120];c.hand=[36106]
 cast(g,36111);reply(g,1);reply(g,1);assert.equal(g.pending.prompt.to,2);reply(g,0);assert.equal(c.hp,18)
})
test('Фамильяр отражает исходный урон без второй защиты',()=>{
 const [g,a,b]=setup();a.hand=[36120];b.hand=[36427];b.discard=[36107,36120]
 cast(g,36111);reply(g,1);assert.equal(a.hp,16);assert(!g.pending)
})
test('Беспредел C раскрывает верхние карты, затем передаёт дорогую',()=>{
 const [g,a,b]=setup();b.deck=[36112];event(g,36402)
 assert.deepEqual(a.discard,[36112]);assert(g.log.some(l=>l.c===36001));assert(g.log.some(l=>l.c===36112))
})
test('Беспредел Q воспроизводит раскрытие руки без добавления мощи',()=>{
 const [g,a,b]=setup();g.market[0]=36143;a.deck=Array(5).fill(36103)
 event(g,36416);assert.equal(a.hp,15);assert.equal(b.power,0);assert.equal(g.log.filter(l=>l.c===36103).length,5)
})
test('Беспредел O разрешает выбрать защиту от своей атаки',()=>{
 const [g,a,b]=setup();b.hand=[36104,36120];event(g,36414);reply(g,1)
 assert.equal(b.hp,20);assert.deepEqual(b.discard,[36120])
})
test('Одновременный сброс принимает ответы в любом порядке, переживает сохранение и не открывает чужой выбор',()=>{
 const [g,a,b]=setup();a.deck=[36103,36003,36003,36003,36003];b.hand=[36112,36001];g.legends=[...Array(29).fill(1614),1613]
 event(g,1610)
 assert.deepEqual(E.view(g,0).decision.options.map(o=>o.card),[36003,36103])
 assert.deepEqual(E.view(g,1).decision.options.map(o=>o.card),[36112,36001])
 reply(g,1,0);assert.throws(()=>reply(g,1,0));assert(!E.view(g,1).people[0].discard.length)
 const h=JSON.parse(JSON.stringify(g));reply(h,0,1)
 assert.equal(h.people[0].hp,15);assert.equal(h.people[1].hp,13);assert.equal(h.legends.length,29)
})
test('Беспредел R возвращает секретику право повторного раскрытия',()=>{
 const [g,a]=setup();a.skulls=[35];a.deaths=1;a.secretUsed=true;a.revealed=[35]
 event(g,36417);assert.equal(a.secretUsed,false);assert.deepEqual(a.revealed,[]);assert.deepEqual(E.view(g,1).people[0].skulls,[-1])
})
test('Ранги фруктов соответствуют порядку на картах',()=>{
 const [g,a]=setup();a.gang=1735;a.hide=[1736,1737,1738,1739,1740]
 for(let j=0;j<5;j++)cast(g,36005,null)
 assert.deepEqual(a.crew,[1738,1737,1740,1736,1739])
})
test('Доктор Выпил удваивает заработанную мощь с учётом уже оплаченной покупки',()=>{
 const [g,a]=setup(2,false);cast(g,36103);send(g,0,'buy',{id:36005});cast(g,36169);cast(g,36001)
 assert.equal(a.power,5)
})
test('Конец игры позволяет выбрать порядок получения и уничтожения палочек',()=>{
 for(const first of [30,40]){
 const [g,a]=setup();a.skulls=[30,40];a.deaths=2;a.deck=[36003,36000];g.tokens=0;g.bag=[]
 send(g,0,'end');const opts=g.pending.prompt.options;reply(g,opts.findIndex(x=>x.token===first))
 assert.equal(g.phase,'end');assert.equal(g.results.find(r=>r.name===a.name).points,first===30?-6:-7)
 }
})
test('Раздача дефицитных палочек начинается со следующего за активным игрока',()=>{
 const [g,a,b,c]=setup(3);g.turn=1;b.thisTurn=[];b.actions=0;b.triggered=[];g.weak=1
 cast(g,36149,2);assert.deepEqual(c.discard,[36000]);assert.deepEqual(a.discard,[])
})

test('Смупсень и Недостача Одномуда Вума дают выбор между 10 и 2',()=>{
 for(const index of [0,1]){
 const [g,a,b]=setup();a.crew=[1718];a.field=[1622];strike(g,1714)
 assert.deepEqual(g.pending.prompt.options.map(o=>o.label),['10 урона','2 урона'])
 reply(g,index);assert.equal(b.hp,index?18:10)
 }
})
test('Щит не дублирует карту из чужой колоды',()=>{
 const [g,a,b]=setup();b.hand=[1639];b.deck=[36104];cast(g,36005);reply(g,1);reply(g,1)
 assert.deepEqual(b.hand,[36104]);assert(!b.discard.includes(36104))
})
test('Королева Клитория не отдаёт приз, которого не было до убийства',()=>{
 const [g,a,b]=setup();a.crew=[1711];b.hp=2;g.bag=[31];g.tokens=1;cast(g,36104)
 assert(!g.pending);assert.equal(g.prize,0)
})
test('Некромантика обменивает секретики лицом вниз и сбрасывает статус раскрытия',()=>{
 const [g,a,b]=setup();a.skulls=[35];a.deaths=1;a.secretUsed=true;a.revealed=[35]
 b.skulls=[37];b.deaths=1;b.revealed=[37];a.field=[36132];cast(g,36110);reply(g,1)
 assert.deepEqual(a.skulls,[37]);assert.deepEqual(b.skulls,[35])
 assert.deepEqual(E.view(g,0).people[1].skulls,[-1]);assert.deepEqual(E.view(g,1).people[0].skulls,[-1])
})
test('При самоубийстве жетон 34 награждает самого погибшего',()=>{
 const [g,a]=setup();g.tokens=1;g.bag=[34];g.legends=[1613];E.hit(g,a,20,a)
 assert.equal(a.deck[0],1613);assert.equal(a.kills,0);assert.equal(g.prize,-1)
})
test('Атака справа и слева не дублирует единственного врага',()=>{
 const [g,a,b]=setup(2,false);cast(g,36131);assert.equal(b.hp,15)
})

for(const buy of [true,false])test('Сундук Золотаря сразу разыгрывается '+(buy?'при покупке':'при получении за жетон'),()=>{
 const [g,a]=setup()
 if(buy){g.legends=[1632,1613,1614];a.power=8;send(g,0,'buy',{id:1632})}
 else {g.legends=[1613,1614,1632];g.bag=[45];g.tokens=1;a.hp=1;cast(g,36006,0)}
 assert(a.thisTurn.includes(1632));assert(g.log.some(l=>l.msg.startsWith('Кубики')))
 assert(!a.discard.includes(1632));assert(!a.deck.includes(1632))
})
test('Каждый из 50 жетонов позволяет завершить возрождение',()=>{
 for(let k=0;k<50;k++){
  const [g,a]=setup(2,k>=20);a.hand=[36003,36001];a.discard=[36003,36001];g.tokens=1;g.bag=[k];a.hp=1;cast(g,36006,0)
  for(let n=0;g.pending&&n<20;n++)reply(g)
  assert(!g.pending&&a.hp>0&&a.hp<=25,'жетон '+k)
 }
})

// A reproducible die stream only in this test module, never in the server or requests.
function dice(faces,fn){
 const crypto=require('node:crypto'),path=require.resolve('./engine'),old=require.cache[path]
 const previous=crypto.randomInt,queue=[...faces]
 let local
 try{
  crypto.randomInt=n=>{if(n!==6)return previous(n);assert(queue.length,'Лишний бросок');return queue.shift()-1}
  delete require.cache[path];local=require(path)
 }finally{crypto.randomInt=previous;require.cache[path]=old}
 fn(local.command,local.runDev)
 assert.deepEqual(queue,[])
}
test('Беспредел с рынка не присуждает главный приз',()=>{
 const [g,a,b]=setup(2,false);b.hp=2;g.bag=[9];g.tokens=1;event(g,36421)
 assert.equal(b.hp,20);assert.equal(g.prize,-1);assert.equal(a.kills,0)
})
test('Разыгранный из сброса беспредел засчитывает убийство и главный приз',()=>{
 const [g,a,b]=setup(2,false);b.hp=2;g.events=[36421];g.bag=[9];g.tokens=1
 cast(g,36163);reply(g,1);assert.equal(b.hp,20);assert.equal(g.prize,0);assert.equal(a.kills,1)
})
test('Все верхние карты видны до первого решения о сбросе',()=>{
 const [g,a,b,c]=setup(3);b.deck=[36112];c.deck=[36108];cast(g,36128)
 const view=E.view(g,0);for(const id of [36112,36108])assert(view.log.some(l=>l.c===id))
 reply(g,1);reply(g,0);assert.deepEqual(b.discard,[36112]);assert.deepEqual(c.deck,[36108])
})
test('Два ствола предлагают вторую цель после возрождения первой',()=>{
 const [g,a,b,c]=setup(3);b.hp=3;g.tokens=1;g.bag=[32];g.legends=[1614];cast(g,1615)
 assert.equal(E.view(g,0).people[1].hp,20);reply(g,0);assert.equal(b.hp,15);assert.equal(a.kills,1)
})
test('Легендарный замок позволяет задать нижнюю карту для бесплатного получения',()=>{
 const [g,a]=setup();g.legends=[1613,1614,1615,1617];cast(g,1621);reply(g,1);reply(g,0)
 assert.deepEqual(g.legends,[1614,1617,1615,1613])
})
test('Приз обязывает сбросить карту даже при неполном доборе',()=>{
 const [g,a]=setup(2,false);g.prize=0;a.deck=[36001,36003];send(g,0,'end')
 assert.equal(g.choice,'prize');send(g,0,'discard',{index:1});assert.equal(a.hand.length,1)
})
test('Жетон с легендой стоит всего −6, базовые штрафы складываются',()=>{
 const [,p]=setup();p.deaths=1;p.skulls=[45];assert.equal(E.score(p).points,-6)
 p.deaths=2;p.skulls=[9,18];assert.equal(E.score(p).points,-12)
})
test('Два дубля меча вызывают ещё два полных розыгрыша, затем срабатывает болото',()=>{
 const [g,a,b]=setup();a.hand=[1616];a.field=[36156];b.hp=25
 dice([1,1,2,2,1,2,1,2,1,2,1,2],cmd=>cmd(g,0,{action:'play',index:0,target:1}))
 assert.equal(b.hp,7);assert.equal(a.hand.length,4);assert.deepEqual(a.thisTurn,[1616,1616,1616])
 assert.deepEqual(a.played,[1616])
})
test('Беспредел О при дубле меча запускает полный розыгрыш против врага',()=>{
 const [g,a,b]=setup();b.hand=[1616];g.market.pop();g.main.push(36414)
 dice([1,1,1,2,2,3,1,3],cmd=>cmd(g,0,{action:'end'}))
 assert.equal(b.hp,15);assert.equal(a.hp,11);assert.equal(b.hand.length,2);assert.deepEqual(b.thisTurn,[1616])
})
test('Скейт повторяет атаку, а дубль запускает полную карту нунчаков',()=>{
 const [g,a,b]=setup();b.hand=[1629];cast(g,1623)
 assert(!g.pending.rolls.length)
 dice([1,1,1,2],cmd=>cmd(g,1,{action:'answer',index:1}))
 assert.equal(a.hp,15);assert.equal(b.hp,20);assert.equal(b.power,2);assert.equal(a.power,2)
})
test('Отражённая атака с кубиками засчитывает убийство защитнику',()=>{
 const [g,a,b]=setup();a.hp=2;b.hand=[36427];g.bag=[32];g.tokens=1;cast(g,1627)
 dice([1,2],cmd=>cmd(g,1,{action:'answer',index:1}))
 assert.equal(g.prize,1);assert.equal(b.kills,1);assert.equal(a.hp,20)
})
test('Против двух защищённых целей нунчаки не бросают кубики',()=>{
 const [g,a,b,c]=setup(3);b.hand=[36120];c.hand=[36120];cast(g,1623);reply(g,1);reply(g,1)
 assert(!g.log.some(l=>l.msg.startsWith('Кубики')));assert.equal(a.power,2)
})
test('Пробка срабатывает после следующей атаки, один раз',()=>{
 const [g,a,b]=setup();b.hand=[1628];cast(g,36104);reply(g,1);assert(b.counter)
 a.hand=[1627];dice([1,3,1,5],cmd=>cmd(g,0,{action:'play',index:0,target:1}))
 assert.equal(a.hp,14);assert.equal(b.hp,16);assert(!b.counter);cast(g,36104);assert.equal(a.hp,14)
})
test('Бубенцы дают закрытую легенду снизу за 9, скидка приза не влияет',()=>{
 for(const n of [8,9]){
  const [g,a]=setup();g.prize=0;g.legends=[1621,1613];a.hand=[1611]
  dice([3,n-3],cmd=>cmd(g,0,{action:'play',index:0}))
  const idx=g.pending.prompt.options.findIndex(x=>x.card===999)
  assert(!g.pending.prompt.options.some(x=>x.card===1621));assert.equal(idx>=0,n===9);reply(g,Math.max(idx,0))
  if(n===9){assert.equal(a.deck[0],1613);assert.deepEqual(g.legends,[1621])}
 }
})
test('Контроль разума требует пожертвовать своего магангстера для атаки Королевы',()=>{
 const [g,a,b]=setup();b.crew=[1733];cast(g,1619);assert.equal(b.hp,20)
 a.crew=[1711];cast(g,1619);reply(g,1);reply(g,1)
 assert.equal(b.hp,15);assert(!a.crew.length);assert.deepEqual(b.crew,[1733]);assert.deepEqual(b.discard,[36000])
})

test('Драконьи яйца считаются защитой в сбросе, с руки защищаться ими нельзя',()=>{
 const [g,a,b]=setup();b.hand=[36126];b.discard=[36126];cast(g,36111)
 assert.equal(b.hp,18);assert(!g.pending)
 cast(g,36126);a.crew=[1717];send(g,0,'strike',{index:0,target:1});assert.equal(b.deck.length,7)
})
test('Сначала смерть от посоха и уничтожение из сброса, затем вялая палочка',()=>{
 const [g,a,b]=setup(2,false);b.hp=2;g.bag=[16];g.tokens=1;cast(g,36133)
 assert.equal(b.hp,20);assert.deepEqual(b.discard,[36000]);assert.equal(g.weak,15)
})
test('Плетентакли при дубле сбрасывают и добор за смерть',()=>{
 const [g,a,b]=setup();a.hand=[1627];b.hp=3;g.tokens=1;g.bag=[5]
 dice([2,2],cmd=>cmd(g,0,{action:'play',index:0,target:1}))
 assert.equal(b.hp,20);assert.deepEqual(b.discard,[36001]);assert.deepEqual(b.hand,[])
})
test('Жетон при перемешивании кладёт вялую палочку в новый сброс',()=>{
 const [g,a]=setup();a.skulls=[49];a.deaths=1;a.deck=[];a.discard=[36103];cast(g,36106)
 assert.deepEqual(a.hand,[36103]);assert.deepEqual(a.discard,[36000])
})
test('Пшик владельца даёт мощь, заимствованный не даёт',()=>{
 const [g,a,b]=setup();a.skulls=[32];a.deaths=1;b.deck=[36003];cast(g,36005);assert.equal(a.power,0)
 cast(g,36003);assert.equal(a.power,2)
})
test('Неизбежная атака Ктулху сбрасывает защиту без окна ответа',()=>{
 const [g,a,b]=setup();b.hand=[36120];cast(g,36151)
 assert.equal(b.hp,20-E.cost[36120]);assert.deepEqual(b.discard,[36120]);assert(!g.pending)
})
test('Эффект Гроба Марли не считается смертью и не возвращает остальных в притон',()=>{
 const [g,a]=setup();a.crew=[1732,1734];a.hp=6;g.tokens=1;g.bag=[34];send(g,0,'sacrifice',{index:0})
 assert.equal(a.hp,6);assert.deepEqual(a.crew,[1734]);assert.deepEqual(a.skulls,[34]);assert.equal(g.legends.length,30)
})
test('У кого больше легенд при равных ПО, тот и выигрывает',()=>{
 const [g,a,b]=setup();a.deck=[36103,36103];b.deck=[1613];send(g,0,'finish')
 assert.equal(g.results[0].points,g.results[1].points);assert.equal(g.results[0].name,b.name)
})
test('Последний жетон даёт доиграть ход, затем завершается партия',()=>{
 const [g,a,b]=setup(2,false);g.tokens=1;g.bag=[9];b.hp=2;cast(g,36104);cast(g,36001)
 assert.equal(g.phase,'play');send(g,0,'end');send(g,0,'discard',{index:0});assert.equal(g.phase,'end')
})
// Expose each base legend between turns. Use real draw, discard and defence paths.
for(let id=36158;id<=36169;id++)test('Открытие легенды '+id+' между ходами',()=>{
 const [g,a,b]=setup(2,false)
 g.lock=true;g.legends=[id,36159];g.market=[36140,36103,36103,36103,36103]
 a.deck=Array(10).fill(36001);b.deck=[36001,36001,36001,36104,36001]
 b.hand=[36103,36104,36003];b.field=[36155];b.hp=15
 send(g,0,'end')
 for(let j=0;g.pending&&j<15;j++)reply(g)
 assert(!g.pending);assert.equal(g.turn,1);assert(!g.lock);assert.equal(g.prize,-1)
 switch(id){
  case 36158:assert.equal(a.hp,10);assert(b.discard.includes(36001));break
  case 36159:assert.equal(b.hp,10);assert(b.discard.includes(36000));break
  case 36160:assert.equal(b.hand.length,2);assert.equal(g.destroyed.length,1);break
  case 36161:assert.deepEqual(b.discard,[36104]);assert.equal(b.deck.length,4);break
  case 36162:assert.equal(b.hp,8);break
  case 36163:assert.equal(b.hand.length,1);assert.deepEqual(b.field,[]);break
  case 36164:assert.equal(b.hp,9);break
  case 36165:assert.equal(a.hp,15);break
  case 36166:assert.deepEqual(b.discard,[36000]);break
  case 36167:assert.equal(b.hp,15);assert.equal(b.hand.length,3);break
  case 36168:assert.deepEqual(b.discard,[36000]);break
  case 36169:assert.deepEqual(b.discard,[36103]);break
 }
})

// A–Z and the six DLC events. The next player is B, the previous player
// is A. B has one attacking card worth three and exactly ten life.
for(let i=0;i<32;i++)test('Беспредел '+(i<26?String.fromCharCode(65+i):i+1)+' при пополнении барахолки',()=>{
 const [g,a,b]=setup(2,i>=26),id=i<26?36400+i:1605+i-26
 b.hp=10;b.hand=[36104];b.deck=Array(8).fill(36103)
 if(i===11)g.events=[36415,36424]
 if(i===13)b.discard=[36001,1604]
 if(i===16)g.market[0]=36104
 if(i===17){b.skulls=[5];b.deaths=1}
 if(i===22)g.legends=[36162]
 if(i===25)b.field=[36155]
 if(i===26){a.skulls=[32];a.deaths=1}
 if(i===27)b.hp=18
 if(i===29){g.legends=[1613,1614];b.hp=25}
 if(i>=30)g.legends=[1613,1614]
 event(g,id)
 for(let j=0;g.pending&&j<20;j++){
  const d=g.pending.prompt
  if(i===29&&d.to===1)dice([2,3],cmd=>cmd(g,1,{action:'answer',index:1}))
  else reply(g,([3,9,10,12,18,27,30].includes(i)&&(d.to===1||i===18))?1:0)
 }
 assert(!g.pending);assert.equal(g.events.at(-1),id);assert.equal(g.market.length,5)
 switch(i){
  case 0:assert.deepEqual(b.discard,[36000]);break
  case 1:assert.equal(a.hp,14);assert.equal(b.hp,10);break
  case 2:assert.deepEqual(a.discard,[36103]);assert.equal(b.deck.length,7);break
  case 3:assert.equal(b.hp,6);assert.deepEqual(g.destroyed,[36104]);break
  case 4:assert.deepEqual(b.discard,[36000,36000]);break
  case 5:assert.equal(b.hp,5);assert.deepEqual(b.hand,[36104,36103]);break
  case 6:assert.equal(b.hp,20);assert.equal(a.hp,10);break
  case 7:assert.equal(b.hand.length,5);assert.equal(b.deck.length,4);break
  case 8:assert.deepEqual(b.hand,[36005]);assert.equal(g.magic,14);break
  case 9:assert.deepEqual(b.discard,[36103]);assert.deepEqual(g.destroyed,[36103]);break
  case 10:assert.equal(b.hp,23);assert.deepEqual(g.destroyed,[36104]);break
  case 11:assert.equal(g.events.length,3);assert.equal(b.hp,5);assert.equal(a.deck.at(-1),36000);break
  case 12:assert.deepEqual(b.hand,[36103]);assert.deepEqual(g.destroyed,[36104]);break
  case 13:assert.deepEqual(b.discard,[1604]);assert.equal(b.deck.at(-1),36001);break
  case 14:assert.equal(b.hp,5);assert.equal(b.power,0);break
  case 15:assert.equal(b.hp,5);assert.equal(a.hp,15);break
  case 16:assert.equal(a.hp,15);assert.equal(b.hp,10);break
  case 17:assert.deepEqual(b.skulls,[5]);assert.equal(b.hand.length,2);break
  case 18:assert.equal(a.hand.length,4);assert.deepEqual(g.destroyed,[36001]);break
  case 19:assert.equal(a.hand.length,7);break
  case 20:assert.equal(b.hp,5);assert.deepEqual(b.hand,[36104,36103]);break
  case 21:assert.equal(b.hp,7);assert.equal(a.hp,20);break
  case 22:assert.equal(a.hp,13);assert.equal(b.hp,3);break
  case 23:assert.equal(a.hand.length,7);assert.equal(b.hand.length,1);break
  case 24:assert.equal(b.deck.at(-1),36000);assert.equal(g.weak,14);break
  case 25:assert.deepEqual(b.discard,[36155]);assert(!b.field.length);break
  case 26:assert.equal(a.crew.length,1);assert(!b.crew.length);break
  case 27:assert.equal(b.hp,10);assert.equal(b.crew.length,1);break
  case 28:assert.equal(b.crew.length,1);assert(!a.crew.length);break
  case 29:assert.equal(b.hp,20);assert.equal(b.deck[0],1614);break
  case 30:assert.equal(a.hand.at(-1),36104);assert.equal(b.deck[0],1614);break
  case 31:assert.equal(b.hp,7);assert.equal(b.deck[0],1614);assert.deepEqual(b.discard,[36104]);break
 }
})

test('Константин оставляет Кота в игре, свойство уходит при получении легенды',()=>{
 const [g,a]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>x!==36165)
 cast(g,1620);assert(a.temp>=58&&a.temp<=65);assert(!a.deck.includes(36165))
 assert(a.played.includes(1620));assert(!g.destroyed.includes(1620));assert.equal(a.power,5)
 a.power=8;send(g,0,'buy',{id:1621});assert.equal(a.temp,null)
})
test('Палочка-расчленялочка не применяет групповую атаку к владельцу',()=>{
 const [g,a,b]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>x!==36162)
 cast(g,1625);assert.equal(a.hp,20);assert.equal(b.hp,13);assert.equal(a.power,2)
})
test('Беспредел W в Братстве конца не вызывает базовую атаку',()=>{
 const [g,a,b]=setup();event(g,36422);assert.equal(a.hp,20);assert.equal(b.hp,20)
 assert(!g.log.some(l=>l.msg==='Групповая атака'))
})
test('Кот Чернокот не позволяет брать вторую копию Вума из коробки',()=>{
 const [g,a]=setup();a.discard=[36167];g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>![36167,36166].includes(x))
 cast(g,1620);assert.equal(g.people[1].hp,16);assert.equal(a.power,6)
})

test('Палочка-прерывалочка и Плетентакли сохраняют печатную мощь даже при защите',()=>{
 const [g,a,b]=setup();b.hand=[36120,36120];cast(g,1626);reply(g,1)
 assert.equal(a.power,2);cast(g,1627);reply(g,1);assert.equal(a.power,5);assert.equal(b.hp,20)
})

test('Режим разработчика выдаёт карты, меняет статы и корректно ставит беспредел в очередь защиты',()=>{
 const [g,a,b]=setup(2,false)
 E.runDev(g,0,{op:'give',target:1,id:36120,zone:'hand'})
 E.runDev(g,0,{op:'set',target:1,hp:22,power:7,prize:true})
 assert.deepEqual(b.hand,[36120]);assert.equal(b.hp,22);assert.equal(b.power,7);assert.equal(g.prize,1)
 E.runDev(g,0,{op:'mayhem',id:36401})
 assert(g.pending&&g.pending.dev===true&&g.pending.prompt.to===1)
 reply(g,1,1)
 assert(!g.pending);assert.equal(b.hp,22);assert.deepEqual(b.discard,[36120])
 E.runDev(g,0,{op:'clearPending'})
 assert(!g.pending)
})
test('Жезл свинства при отражении на атакующего не имеет эффекта',()=>{
 const [g,a,b]=setup(2,false);a.hand=[36003];a.deck=[];b.hand=[36427,36003];b.deck=[36103];cast(g,36129);reply(g,1)
 assert.deepEqual(a.hand,[36003]);assert.deepEqual(b.hand,[36003,36103])
})
test('Две Шестёрочки и две Арены Крутагидона складываются, а при убийстве сбрасываются обе Арены',()=>{
 const [g,a,b]=setup(2,false);a.field=[36152,36152];a.hp=10;cast(g,36122)
 assert.equal(a.hp,18)
 a.field=[36153,36153];b.hp=20;g.bag=[9];g.tokens=1;cast(g,36104)
 assert.equal(b.hp,20);assert.equal(a.kills,1);assert.deepEqual(a.field,[])
 assert.equal(a.discard.filter(x=>x===36153).length,2)
})
test('Самоатака не тратит и не запускает собственную Пробку ядерного сдерживания',()=>{
 const [g,a,b]=setup();b.hand=[1627];b.counter=true
 dice([1,2],(_,dev)=>dev(g,0,{op:'mayhem',id:36414}))
 assert(b.counter)
})
test('Беспределы S и T спрашивают защиту у всех начиная с активного; защита отменяет эффект для врага (правила стр. 16)',()=>{
 const [g,a,b,c]=setup(3,false);a.hand=[36120];b.hand=[36120];c.hand=[36120]
 E.runDev(g,0,{op:'mayhem',id:36419})
 assert.equal(g.pending.prompt.to,0)
 reply(g,0);assert.equal(g.pending.prompt.to,1)
 reply(g,0);assert.equal(g.pending.prompt.to,2)
 reply(g,1);assert(!g.pending);assert.equal(b.hand.length,1)
 E.runDev(g,0,{op:'mayhem',id:36418})
 assert.equal(g.pending.prompt.to,0)
 reply(g,0);assert.equal(g.pending.prompt.to,1)
 reply(g,0);assert.equal(g.pending.prompt.to,2)
 reply(g,1);assert(!g.pending);assert.equal(c.hand.length,0)
})
test('Палочка-расчленялочка засчитывает убийство и отдаёт главный приз сыгравшему',()=>{
 const [g,a,b]=setup();b.hp=5;g.tokens=1;g.bag=[9]
 g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>x!==36162)
 cast(g,1625);assert.equal(a.kills,1);assert.equal(g.prize,0);assert.equal(b.hp,20)
})
test('Сувенирная некроливайка удваивает и неатакующий урон врагам от активного игрока',()=>{
 const [g,a,b]=setup();g.events=[36421];b.hp=10;a.hp=10
 cast(g,1631);cast(g,36163);reply(g,1)
 assert.equal(a.hp,10);assert.equal(b.hp,4)
})
test('Контроль разума позволяет взять контракт при копировании Блинов Сотоны и жертвовать своей Костенцией для чужой',()=>{
 const [g,a,b]=setup();a.gang=1710;b.gang=1700;b.crew=[1704]
 a.hand=[1619];b.hand=[36120]
 send(g,0,'play',{index:0});reply(g,1)
 assert(g.pending.prompt.options.some(o=>o.card===1603))
 reply(g,2);assert.equal(b.deck.at(-1),1603)
 a.crew=[1733];b.crew=[1733];a.hand=[1619];b.hand=[]
 send(g,0,'play',{index:0});reply(g,1)
 assert(!a.crew.length);assert.equal(b.hp,15)
})
test('Скейт судьбы переносит скидку МС Подгорного на отразившего',()=>{
 const [g,a,b]=setup();a.crew=[1728];b.hand=[1629]
 send(g,0,'strike',{index:0,target:1});reply(g,1)
 assert.equal(a.hp,17);assert.equal(b.discount,1)
})
test('Разрывной знак первым ходом показывает 0 урона в защите и метки урона в выборе карт',()=>{
 const [g,a,b]=setup();b.hand=[36120]
 cast(g,1604)
 assert(g.pending&&g.pending.prompt.to===1)
 assert.equal(g.pending.prompt.meta.damage,0)
 assert(g.pending.prompt.title.includes('0 урона'))
 assert.equal(E.view(g,0).fx.filter(e=>e.t==='attack').at(-1).n,0)
 reply(g,0,1);assert.equal(b.hp,20);assert.equal(a.power,1)
})
test('Разрывной знак после сыгранной карты показывает подписи урона и удваивается жетоном 46',()=>{
 const [g,a,b]=setup();a.skulls=[46];a.deaths=1;a.hand=[36104,1604];b.hand=[36120]
 send(g,0,'play',{index:0,target:1});reply(g,0,1)
 assert.equal(b.hp,15)
 send(g,0,'play',{index:0,target:1})
 const opts=g.pending.prompt.options
 assert(opts.some(o=>o.card===36104&&o.label==='3 → 6 урона'))
 assert(opts.some(o=>o.card===1604&&o.label==='0 урона'))
 const idx=opts.findIndex(o=>o.card===36104)
 reply(g,idx)
 assert.equal(g.pending.prompt.meta.damage,6)
 reply(g,0,1);assert.equal(b.hp,9)
})
test('Покупка в FX передаёт реальное назначение dest (deck / played / discard)',()=>{
 const [g,a]=setup();g.market[0]=36001;a.power=10
 send(g,0,'buy',{id:36001})
 assert.equal(g.fx.filter(e=>e.t==='buy').at(-1).dest,'discard')
 a.onTop=true;g.market[0]=36001
 send(g,0,'buy',{id:36001})
 assert.equal(g.fx.filter(e=>e.t==='buy').at(-1).dest,'deck')
 g.legends=[1632];g.lock=false;a.power=8
 dice([1,2],cmd=>cmd(g,0,{action:'buy',id:1632}))
 assert.equal(g.fx.filter(e=>e.t==='buy').at(-1).dest,'played')
})
test('Неоднозначный порядок модификаторов урона в защите даёт damage: null вместо 0',()=>{
 const [g,a,b]=setup();a.crew=[1714,1718];a.field=[1622];b.hand=[36120]
 send(g,0,'strike',{index:0,target:1})
 assert.equal(g.pending.prompt.meta.damage,null)
 assert(!g.pending.prompt.title.includes('от 0 урона'))
 reply(g,0,1)
})
test('36113 при отражении фамильяром раскрывает верхнюю карту цели в логе',()=>{
 const [g,a,b]=setup(2,false);b.deck=[36104,36001];b.hand=[36426];g.log=[]
 cast(g,36113);reply(g,1)
 assert.equal(a.hp,17)
 assert(g.log.some(l=>l.msg.includes('раскрывает')&&l.c===36104))
})
test('Нипутю расходуется на само Варево, два фамильяра приходят в сброс',()=>{
 const [g,a]=setup();a.hand=[36100,36100];a.power=20
 send(g,0,'play',{index:0});send(g,0,'play',{index:0})
 assert.equal(a.onTop,1)
 g.legends=[1635];g.lock=false;g.reserve=[36426,36427];const dLen=a.deck.length
 send(g,0,'buy',{id:1635})
 assert.equal(a.onTop,0)
 assert.equal(a.deck.length,dLen)
 assert.deepEqual(a.discard.slice().sort(),[36426,36427])
})
test('Распальцун — 4 + 5 − 6 оставляет 3 мощи',()=>{
 const [g,a]=setup(2,false);a.skulls=[0,1,2,3,4,5];a.deaths=6;a.power=3;a.hand=[36001,36124]
 send(g,0,'play',{index:0});send(g,0,'play',{index:0})
 assert.equal(a.power,3)
})
test('Беспредел B (36401) не спрашивает слабых и не перекладывает урон на второго после защиты',()=>{
 const [g,a,b,c]=setup(3,false);a.hp=20;b.hp=15;c.hp=10;a.hand=[36120];b.hand=[36120];c.hand=[36120]
 E.runDev(g,0,{op:'mayhem',id:36401})
 assert.equal(g.pending.prompt.to,0)
 reply(g,1);assert(!g.pending)
 assert.equal(a.hp,20);assert.equal(b.hp,15);assert.equal(c.hp,10)
})
test('Беспредел 1606 позволяет колдуну с <10 HP свести жизни к 10 ради призыва',()=>{
 const [g,a,b]=setup();a.hp=5;b.hp=15;a.hide=[1704];b.hide=[1704]
 event(g,1606);reply(g,0);reply(g,1)
 assert.equal(a.hp,10);assert.deepEqual(a.crew,[1704])
 assert.equal(b.hp,15);assert.deepEqual(b.crew,[])
})
test('Разрывной знак (1604) под Беспределом O не использует карты прошлого хода неактивного игрока',()=>{
 const [g,a,b]=setup();b.thisTurn=[36123];b.hand=[1604]
 E.runDev(g,0,{op:'mayhem',id:36414})
 assert.equal(b.hp,20)
})
test('Сэр Элтон Сожжён (1708) при отражении фамильяром считает стоимость руки отразившего',()=>{
 const [g,a,b]=setup();a.hand=[36001];b.hand=[36426,36123];a.crew=[1708]
 send(g,0,'strike',{index:0,target:1});reply(g,1)
 assert.equal(a.hp,13);assert.equal(b.hp,20)
})
test('Черешлюшки (1740) при отражении спрашивают отразившего, а не атакующего',()=>{
 const [g,a,b]=setup();a.deck=[36123];b.hand=[36426];a.crew=[1740]
 send(g,0,'strike',{index:0,target:1});reply(g,1)
 assert.equal(g.pending.prompt.to,1)
 reply(g,0);assert.equal(a.hp,13)
})
test('Харон Летов (1709) не удваивается Смупсенем/Ареной в окне защиты',()=>{
 const [g,a,b]=setup();a.crew=[1709,1718];a.field=[36153];b.hp=10;b.hand=[36120]
 send(g,0,'strike',{index:0,target:1})
 assert.equal(g.pending.prompt.meta.damage,5)
 reply(g,0,1);assert.equal(b.hp,5)
})
test('Королева Костенция (1733) позволяет выбрать использованного дубликата для жертвы',()=>{
 const [g,a,b]=setup();a.crew=[1733,1731,1731];a.used=[2]
 send(g,0,'strike',{index:0,target:1})
 assert(g.pending.prompt.options.some(o=>o.label==='Готов'))
 assert(g.pending.prompt.options.some(o=>o.label==='Использован'))
 reply(g,1);assert.deepEqual(a.used,[0])
})
test('Щит Паукануса (1639) не стирает украденную копию карты при наличии такой же у атакующего',()=>{
 const [g,a,b]=setup();a.played=[36104];a.hand=[36005];b.deck=[36104];b.hand=[1639]
 send(g,0,'play',{index:0,target:1});reply(g,1);reply(g,1)
 assert.equal(b.hand.filter(x=>x===36104).length,1)
 assert.equal(a.played.filter(x=>x===36104).length,1)
})
test('Иван Ураган (1602) учитывает Недостачу Одномуда Вума (1622) при 1 беспределе',()=>{
 const [g,a,b]=setup();g.events=[36400];a.hand=[36120];b.hand=[1602];b.field=[1622];a.hp=20
 E.runDev(g,0,{op:'mayhem',id:36401})
 reply(g,0);reply(g,1)
 assert.equal(a.hp,15)
})
test('Сеньор Подглядор (1736) раскрывает верх колоды врагов всем игрокам в ход владельца',()=>{
 const [g,a,b,c]=setup(3);a.crew=[1736];b.deck=[36123];c.deck=[36104]
 assert.equal(E.view(g,0).people[1].topCard,36123)
 assert.equal(E.view(g,2).people[1].topCard,36123)
})
test('Сгнойный (1729) запирает покупку легенды, если наверх попала ранее закрытая карта',()=>{
 const [g,a,b]=setup();a.crew=[1729];g.legends=[1621,1613,1614];g.lock=false
 send(g,0,'strike',{index:0,target:1});reply(g,1);reply(g,1)
 assert.equal(g.lock,true);assert.equal(g.legends[0],1614)
})
test('Палочка-расчленялочка (1625) не падает при пустой стопке базовых легенд',()=>{
 const [g,a]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i)
 cast(g,1625);assert.equal(a.power,2)
})
test('Скейт судьбы (1629) перенаправляет атакующий беспредел без дублирования в g.events и бесконечного цикла',()=>{
 const [g,a,b]=setup(2,false);a.hp=20;b.hp=15;a.hand=[1629];b.hand=[1629]
 E.runDev(g,0,{op:'mayhem',id:36401})
 reply(g,1);assert.equal(g.pending.prompt.to,1)
 reply(g,0);assert(!g.pending)
 assert.equal(a.hp,20);assert.equal(b.hp,9)
 assert.equal(g.events.filter(x=>x===36401).length,1)
})
test('Свойство ownsCthulhu для 36146 передаётся только владельцу колоды',()=>{
 const [g,a]=setup(2,false);a.deck=[36151]
 assert.equal(E.view(g,0).people[0].ownsCthulhu,true)
 assert.equal(E.view(g,1).people[0].ownsCthulhu,undefined)
})


test('Шальная магия → Сумка радости раскрывает колоду разыгравшего и возвращается владельцу',()=>{
 for(const dlc of [false,true])for(const hp of [6,24,25]){
  const [g,a,b]=setup(2,dlc)
  a.hp=hp;a.deck=[36137];b.deck=[36001,36137]
  cast(g,36005)
  assert.equal(a.hp,Math.min(25,hp+6));assert.equal(a.power,3)
  assert.equal(b.hp,20);assert.deepEqual(a.deck,[36137]);assert.deepEqual(b.deck,[36001])
  assert.deepEqual(b.discard,[36137]);assert.deepEqual(a.played,[36005])
  assert.equal(g.log.find(x=>x.k==='return').to,1)
 }
})
test('Шальная магия у второго игрока с целью 0, пустая колода и нулевая стоимость',()=>{
 const [g,a,b]=setup();g.turn=1;b.thisTurn=[];b.triggered=[];b.hp=8;a.deck=[];a.discard=[36137]
 cast(g,36005,0)
 assert.equal(b.hp,8);assert.equal(b.power,3);assert.deepEqual(a.discard,[36137])
})
test('Цепочка двух Шальных магий возвращает обе чужие карты ровно один раз',()=>{
 const [g,a,b,c]=setup(3)
 b.deck=[36005];c.deck=[36137];a.deck=[36103];a.hp=10
 cast(g,36005);assert(g.pending);reply(g,2)
 assert.equal(a.power,3);assert.equal(a.hp,15)
 assert.deepEqual(b.discard,[36005]);assert.deepEqual(c.discard,[36137])
 assert.equal(g.log.filter(x=>x.k==='return').length,2)
})
test('Шальная магия · антимагия и выбор мощи не забирают чужую карту',()=>{
 const [g,a,b]=setup();b.deck=[1612];cast(g,36005);assert.deepEqual(b.hand,[1612]);assert.equal(a.power,0)
 a.hand=[36005];send(g,0,'play',{index:0});assert.equal(a.power,2)
})
test('Жетон «Получи 1 легенду» после смерти отдаёт её погибшему, приз — убийце',()=>{
 for(const i of [0,1]){
  const [g,...people]=setup();const dead=people[i],killer=people[1-i]
  g.legends=[1621,1629];g.bag=[45];g.tokens=1;dead.hp=1
  E.hit(g,dead,1,killer,36006)
  assert.equal(g.prize,killer.i);assert.deepEqual(dead.skulls,[45])
  assert.equal(dead.deck[0],1629);assert(!killer.deck.includes(1629))
  for(const viewer of [0,1])assert.equal(E.view(g,viewer).log.find(x=>x.k==='reward').who,i)
 }
})
test('Другой жетон с условием об убийце выдаёт легенду именно ему',()=>{
 const [g,a,b]=setup();g.legends=[1621,1629];g.bag=[34];g.tokens=1
 E.hit(g,b,25,a,36006);assert.equal(a.deck[0],1629);assert(!b.deck.includes(1629))
})
test('Сказ Голдер · легенда-сокровище и заклинание дают три типа. Призыв раз в ход',()=>{
 const [g,a]=setup();a.gang=1726;a.hide=[1727,1728];a.field=[1622];a.played=[36001,36005,1604]
 assert(!E.view(g,0).summonInfo.ready);cast(g,36103)
 assert(E.view(g,0).summonInfo.ready);send(g,0,'summon',{id:1727})
 assert.deepEqual(a.crew,[1727]);assert(!E.view(g,0).summonInfo.ready)
 assert.throws(()=>send(g,0,'summon',{id:1728}))
})
test('Сказ Голдер · окно призыва до возврата временного третьего типа',()=>{
 const [g,a,b]=setup();a.gang=1726;a.hide=[1728];a.played=[36103,36139];b.deck=[36137]
 cast(g,36005);assert.match(g.pending.prompt.title,/Три типа/);reply(g,1)
 assert.deepEqual(a.crew,[1728]);assert.deepEqual(b.discard,[36137]);assert.equal(a.power,3)
})
test('Два беспредела при пополнении · по одному эффекту и итогу для каждого',()=>{
 const [g,a,b]=setup();g.market.pop();g.main.push(36415,36401)
 send(g,0,'end');assert.equal(a.hp,9);assert.equal(b.hp,9)
 assert.deepEqual(g.events,[36401,36415]);assert.equal(g.market.length,5)
 for(const k of ['mayhem','resolved'])assert.deepEqual(g.log.filter(x=>x.k===k).map(x=>x.c),[36415,36401])
})
test('Беспредел W в дополнении получает явное пояснение',()=>{
 const [g]=setup();event(g,36422);assert.match(g.log.find(x=>x.k==='resolved').msg,/нет групповой/)
})
test('Секретик скрыт в общем журнале и представлении другого игрока',()=>{
 const [g,a,b]=setup();g.bag=[26];g.tokens=1;E.hit(g,b,25,a,36006)
 const view=E.view(g,0);assert.equal(view.log.find(x=>x.k==='token').token,-1);assert.deepEqual(view.people[1].skulls,[-1])
})
test('Скейт → второй Скейт → фамильяр возвращает только последнему атакующему',()=>{
 const [g,a,b,c,d]=setup(4)
 a.hand=[36120];b.hand=[1629];c.hand=[1629];d.hand=[36427]
 cast(g,36104);reply(g,1);reply(g,1);reply(g,1);reply(g,2)
 const saved=JSON.parse(JSON.stringify(g))
 assert.equal(saved.pending.prompt.to,3)
 reply(saved,1)
 assert(!saved.pending);assert.deepEqual(saved.people.map(x=>x.hp),[20,20,15,20])
 assert.deepEqual(saved.log.filter(l=>l.k==='redirect').map(l=>[l.who,l.to]),[[2,3],[1,2]])
 assert.deepEqual(saved.people.map(x=>x.discard),[[],[1629],[1629],[36427]])
})
test('Скейт в повторной атаке беспредела разрешает второе перенаправление',()=>{
 const [g,a,b,c]=setup(3);a.hp=20;b.hp=16;c.hp=12;a.hand=[1629];b.hand=[1629]
 E.runDev(g,0,{op:'mayhem',id:36401})
 reply(g,1);reply(g,0);reply(g,1);reply(g,1)
 assert(!g.pending);assert.deepEqual([a.hp,b.hp,c.hp],[20,16,6]);assert.deepEqual(g.events,[36401])
})
test('Скейт и Некроливайка удваивают урон врагу даже в чужой атаке',()=>{
 const [g,a,b,c]=setup(3);a.double=true;b.hand=[1629];cast(g,36104)
 reply(g,1);reply(g,1)
 assert.equal(c.hp,10);assert.equal(a.hp,20)
})
test('Скейт на активного игрока не удваивает урон от его Некроливайки',()=>{
 const [g,a,b]=setup();a.double=true;b.hand=[1629];cast(g,36104);reply(g,1)
 assert.equal(a.hp,15)
})
test('Две смерти в одной атаке не оплачивают обмен приза, заработанного в той же атаке',()=>{
 const [g,a,b,c]=setup(3);a.crew=[1711];b.hp=c.hp=4;g.bag=[32,31];g.tokens=2
 cast(g,36112)
 assert(!g.pending);assert.equal(a.kills,2);assert.equal(g.prize,0);assert.equal(g.legends.length,30)
})
test('Две отдельные атаки одной карты позволяют обменять приз за вторую смерть',()=>{
 const [g,a,b,c]=setup(3);a.crew=[1711];b.hp=c.hp=3;g.bag=[32,31];g.tokens=2;g.legends=[1621,1629]
 cast(g,1615);reply(g,1)
 assert.match(g.pending.prompt.title,/главный приз/);reply(g,1)
 assert.equal(a.kills,2);assert.equal(g.prize,2);assert.equal(a.deck[0],1629)
})
test('Декапитализация ждёт всех защит до раскрытия чужих рук',()=>{
 const [g,a,b,c]=setup(3);b.hand=[1621,36106];c.hand=[1613,36106]
 cast(g,1624);reply(g,0)
 const v=E.view(g,0)
 assert.equal(v.people[1].hp,20);assert(!v.log.some(l=>l.c===1621))
 assert.equal(v.decision.playing,1624);assert.equal(v.decision.kind,'defense')
 assert.deepEqual(v.decision.waiting,[2]);assert.equal(v.decision.options,undefined)
 reply(g,1);assert.equal(b.hp,10);assert.equal(c.hp,23);assert(!g.log.some(l=>l.c===1613))
})
test('Общий бросок нунчаков · защита обоих отменяет бросок, одна защита оставляет один бросок',()=>{
 for(const accept of [0,1]){
  const [g,a,b,c]=setup(3);b.hand=[36120];c.hand=[36120]
  cast(g,1623);reply(g,1)
  assert.deepEqual(g.pending.rolls,[])
  dice(accept?[]:[2,4],cmd=>cmd(g,2,{action:'answer',index:accept}))
  assert.equal(g.log.filter(l=>l.k==='dice').length,1-accept)
  assert.equal(c.hp,accept?20:14);assert.equal(b.hp,20)
 }
})
test('Участники закрытого выбора видят только оставшихся игроков, ничья не выдаёт легенду',()=>{
 const [g,a,b,c]=setup(3);for(const x of [a,b,c])x.hand=[36103,36003]
 E.runDev(g,0,{op:'mayhem',id:1610});reply(g,0,2)
 const v=E.view(g,2);assert.deepEqual(v.decision.waiting,[0,1]);assert.equal(v.decision.kind,'sealed')
 assert(!v.decision.options&&!v.pending);assert.deepEqual(v.people[0].discard,[])
 reply(g,0,1);reply(g,1,0);assert.equal(g.legends.length,30)
 assert.deepEqual(g.people.map(x=>x.hp),[20,15,15]);assert.equal(g.log.filter(l=>l.k==='discard').length,3)
})
test('Запас дополнения не меняет базовую партию, повторов жетонов нет',()=>{
 for(const n of [2,3,4,5])for(const tokens of [15,20,25,30,999]){
  const seats=Array.from({length:n},(_,i)=>({name:'P'+i,avatar:i}))
  const g=E.create(seats,{dlc:true,tokens})
  assert.equal(g.tokens,tokens===999?20:tokens);assert.equal(new Set(g.bag).size,g.tokens)
  assert(g.bag.every(x=>x>=20&&x<50));assert.equal(E.create(seats,{tokens}).tokens,n*4)
 }
})
test('Скейт → Щит не переносит одноимённую карту со стола владельца Скейта',()=>{
 const [g,a,b,c]=setup(3);b.hand=[1629];b.played=[36104];c.hand=[1639]
 cast(g,36104);reply(g,1);reply(g,1);reply(g,1)
 assert(!g.pending);assert.deepEqual(a.played,[36104]);assert.deepEqual(b.played,[36104])
 assert.deepEqual(c.discard,[1639]);assert.equal(c.hp,20)
})
test('Игроки не видят подсказки чужого секретика. После раскрытия второй активации нет',()=>{
 const [g,a]=setup();a.skulls=[26,33];a.deaths=2
 assert.deepEqual(E.view(g,0).people[0].usableSecrets,[26]);assert.equal(E.view(g,1).people[0].usableSecrets,undefined)
 send(g,0,'secret',{id:26});assert.deepEqual(E.view(g,1).people[0].skulls,[26,-1])
 assert.deepEqual(E.view(g,0).people[0].usableSecrets,[]);assert.throws(()=>send(g,0,'secret',{id:26}))
})
test('Закрытые ответы на обмен жетонами не всплывают при переподключении',()=>{
 const [g,a,b]=setup();a.skulls=[26,33];b.skulls=[35,37];a.deaths=b.deaths=2
 E.runDev(g,0,{op:'mayhem',id:36417});reply(g,0,1)
 const h=JSON.parse(JSON.stringify(g)),v=E.view(h,0)
 assert.deepEqual(v.people[1].skulls,[-1,-1]);assert(!v.pending);assert.deepEqual(v.decision.waiting,[0])
 reply(h,0,0);assert(!h.pending)
 assert.deepEqual(h.people.flatMap(t=>t.skulls).sort(),[26,33,35,37])
})
test('Финальный выбор двух секретиков меняет очки и восстанавливается после сохранения',()=>{
 const [g,a]=setup();a.hand=[36003];a.skulls=[30,40];a.deaths=2
 send(g,0,'finish');assert(g.pending)
 const h=JSON.parse(JSON.stringify(g))
 reply(g,0);reply(h,1)
 assert.equal(g.phase,'end');assert.equal(h.phase,'end')
 assert.equal(E.score(a).points,E.score(h.people[0]).points+1)
 assert.deepEqual(E.view(g,1).people[0].skulls,[30,40])
})
test('Финал дополнения · парные секретики у разных игроков уничтожаются до подсчёта',()=>{
 const [g,a,b]=setup();a.skulls=[27];b.skulls=[43];a.deaths=b.deaths=1
 send(g,0,'finish');assert.equal(g.phase,'end');assert(g.results.every(r=>!r.deaths))
})
test('Настройки базы · состав стола, выбранный первый игрок, стопка легенд и запас жетонов',()=>{
 const users=Array.from({length:5},(_,i)=>({name:'P'+i,avatar:i}))
 for(let n=2;n<=5;n++){
  const g=E.create(users.slice(0,n),{first:n,baseTokens:7,legendCount:12})
  assert.equal(g.turn,n-1);assert.equal(g.tokens,7);assert.equal(g.bag.length,7)
  assert.equal(g.legends[0],36167);assert.equal(new Set(g.legends).size,12)
  const auto=E.create(users.slice(0,n),{baseTokens:0,legendCount:0})
  assert.equal(auto.bag.length,4*n);assert.equal(auto.legends.length,11-n)
 }
})
test('Настройки Братства · исключение легенд, Замок, переход выбора и первый ход',()=>{
 const g=E.create([0,1,2].map(avatar=>({name:'P'+avatar,avatar})),{dlc:true,first:2,tokens:17,excluded:[1612,1625,1621]})
 assert.equal(g.legends.length,28);assert.equal(g.legends[0],1621)
 assert(!g.legends.includes(1612)&&!g.legends.includes(1625));assert.equal(g.bag.length,17)
 for(const [i,id] of [[1,1726],[2,1719],[0,1730]]){assert.equal(g.turn,i);send(g,i,'gang',{id})}
 assert.equal(g.turn,1);assert.equal(g.drafting,false)
})

test('Кот заменяется только Лордом Чернолордом',()=>{
 const [g,a]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>x!==36162)
 cast(g,1620);assert.equal(a.deck.at(-1),36162);assert(!a.played.includes(1620))
 assert(g.destroyed.includes(1620));assert.equal(a.power,4)
})
test('Нунчаки · дубль отражён фамильяром, повтор и мощь достаются защитнику',()=>{
 const [g,a,b]=setup();b.hand=[36427];cast(g,1623)
 dice([2,2,1,2],cmd=>cmd(g,1,{action:'answer',index:1}))
 assert.deepEqual([a.hp,b.hp,a.power,b.power],[13,20,2,2])
 assert.deepEqual(a.thisTurn,[1623]);assert.deepEqual(a.played,[1623])
})
test('Меч · дубль отражён, вторая атака заканчивается до повтора защитника',()=>{
 const [g,a,b]=setup();b.hand=[36427];cast(g,1616)
 dice([2,2,1,2,1,3,2,3],cmd=>cmd(g,1,{action:'answer',index:1}))
 assert.deepEqual([a.hp,b.hp,a.hand.length,b.hand.length],[7,17,1,2])
 assert.deepEqual(a.thisTurn,[1616])
})
test('Беспредел Q при пополнении не даёт приз и убийство выбирающему цель',()=>{
 const [g,a,b]=setup();a.hp=2;g.tokens=1;g.bag=[32];g.market[0]=36112
 event(g,36416);assert.equal(a.deaths,1);assert.equal(g.prize,-1);assert.equal(b.kills,0)
})
test('Беспредел Q сыгран игроком · двойное убийство не даёт немедленного обмена приза',()=>{
 const [g,a,b,c]=setup(3);a.crew=[1711];b.hp=c.hp=4;g.bag=[32,31];g.tokens=2
 g.market[0]=36112;g.events=[36416];cast(g,36432);reply(g,0)
 assert(!g.pending);assert.equal(g.prize,0);assert.equal(a.kills,2)
})
test('Замок · любую из трёх легенд можно купить сразу, порядок остальных сохранён',()=>{
 for(const top of [0,1,2])for(const bottom of [0,1]){
  const [g,a]=setup();g.legends=[1613,1614,1615,1617,1618];a.power=5
  const rest=g.legends.slice(0,3),[chosen]=rest.splice(top,1)
  const [last]=rest.splice(bottom,1)
  cast(g,1621);reply(g,top);reply(g,bottom)
  assert.deepEqual(g.legends,[chosen,1617,1618,...rest,last])
  assert.equal(a.power,8)
  for(const seat of [0,1])assert.equal(E.view(g,seat).legend,chosen)
  assert.equal(E.view(g,0).prices[chosen],8)
  send(g,0,'buy',{id:chosen})
  assert(a.discard.includes(chosen));assert.equal(a.power,0)
  assert.deepEqual(g.legends,[1617,1618,...rest,last])
  assert.equal(E.view(g,0).legend,null)
  send(g,0,'end');assert.equal(E.view(g,1).legend,1617)
 }
})
test('Замок · пока идёт выбор, четвёртая легенда не раскрывается и счётчик не скачет',()=>{
 const [g,a]=setup();g.legends=[1613,1614,1615,1617];a.power=5
 cast(g,1621)
 for(const choice of [2,0]){
  const other=E.view(g,1)
  assert.equal(other.legend,1613);assert.equal(other.legendCount,4)
  assert(!other.decision.options);assert(!other.decision.meta)
  assert.equal(E.view(g,0).legend,1613)
  reply(g,choice)
 }
 assert.equal(E.view(g,1).legend,1615)
})
test('Замок · после покупки не открывает вторую легенду',()=>{
 const [g,a]=setup();g.legends=[1613,1614,1615,1617];a.power=20
 send(g,0,'buy',{id:1613})
 cast(g,1621);reply(g,1);reply(g,0)
 assert.equal(E.view(g,0).legend,null)
 assert.throws(()=>send(g,0,'buy',{id:1615}))
 send(g,0,'end');assert.equal(E.view(g,1).legend,1615)
})
test('Замок · при строгом открытии новая верхняя карта закрыта до конца хода',()=>{
 const [g,a]=setup();g.castleReveal=false;g.legends=[1613,1614,1615];cast(g,1621);reply(g,1);reply(g,0)
 a.power=20;assert(!E.view(g,0).legend);assert.throws(()=>send(g,0,'buy',{id:1614}))
 send(g,0,'end');assert.equal(E.view(g,1).legend,1614)
})
test('Замок · при двух картах применяется скидка приза, последняя без лишних вопросов',()=>{
 const [g,a]=setup();g.legends=[1613,1614];g.prize=0;a.power=4
 cast(g,1621);reply(g,1)
 assert.equal(E.view(g,0).prices[1614],7)
 send(g,0,'buy',{id:1614});assert.equal(a.power,0)
 cast(g,1621);assert(!g.pending);assert.equal(E.view(g,0).legend,null)
 assert.deepEqual(g.legends,[1613])
})
test('Замок · оставленная открытая легенда доступна',()=>{
 const [g,a]=setup();g.legends=[1613,1614];cast(g,1621);reply(g,0)
 a.power=20;send(g,0,'buy',{id:1613});assert(a.discard.includes(1613))
})
test('Горькая попка · Билли Адиш первым меняет руку',()=>{
 const [g,a,b]=setup();a.hand=[36003];b.deck=[36121];strike(g,1739)
 assert.equal(a.hand.length,4);assert.deepEqual(a.discard,[36003]);assert.deepEqual(b.deck,[36121])
})
test('Билли после чужой карты уже не первый',()=>{
 const [g,a,b]=setup();a.hand=[36003];b.deck=[36001];strike(g,1739);cast(g,36121)
 assert.deepEqual(a.hand,[36003]);assert.equal(a.actions,2)
})
test('Подглядор раскрывает новый верх из сброса до выбора вложенной магии',()=>{
 const [g,a,b]=setup();a.crew=[1736];b.deck=[36005];b.discard=[36137];cast(g,36005)
 assert.equal(E.view(g,0).people[1].topCard,36137);reply(g,0)
 assert.deepEqual(b.deck,[36137]);assert.deepEqual(b.discard,[36005])
})
test('Беспредел O с руки через фамильяра · убийство засчитывается сыгравшему беспредел',()=>{
 const [g,a,b]=setup();g.events=[36414];b.hand=[36104];b.hp=5;g.tokens=1;g.bag=[32]
 cast(g,36432);reply(g,1)
 assert.equal(b.deaths,1);assert.equal(a.kills,1);assert.equal(g.prize,0)
})
test('Беспредел O с барахолки · жетон для убийцы не выдаёт легенду самому погибшему',()=>{
 const [g,a,b]=setup();b.hand=[36104];b.hp=5;g.tokens=1;g.bag=[34]
 const before=[...g.legends];event(g,36414)
 assert.equal(b.deaths,1);assert.deepEqual(g.legends,before);assert.equal(g.prize,-1)
})
test('Беспредел Q · отражение насмерть сохраняет настоящего убийцу',()=>{
 const [g,a,b]=setup();a.deck=Array(5).fill(36427);b.hp=5;g.tokens=1;g.bag=[32]
 g.market[0]=36104;event(g,36416);reply(g,1)
 assert.equal(b.deaths,1);assert.equal(a.kills,1);assert.equal(g.prize,0)
})
test('Контроль разума · дубль Катюши повторяет атаку без присвоения магангстера',()=>{
 const [g,a,b]=setup();b.crew=[1721];cast(g,1619)
 dice([1,1,1,2],cmd=>{cmd(g,0,{action:'answer',index:1});cmd(g,0,{action:'answer',index:1})})
 assert.equal(b.hp,10);assert.deepEqual(b.crew,[1721]);assert.deepEqual(a.crew,[])
})
test('Катюша · сброс врага позволяет направить уничтоженную карту через Р’льех',()=>{
 const [g,a,b]=setup();a.discard=[36003];a.deck=[36151];b.hand=[36001];a.crew=[1721]
 dice([3,5],cmd=>cmd(g,0,{action:'strike',index:0,target:1}));reply(g,1)
 assert.deepEqual(b.discard,[36001,36003]);assert.deepEqual(a.discard,[])
})
test('Два порога банды 1730 · четыре карты дают ровно два призыва',()=>{
 const [g,a]=setup();a.gang=1730;a.hide=[1731,1733,1734];a.played=[1613,1614]
 send(g,0,'summon',{id:1731});assert.throws(()=>send(g,0,'summon',{id:1733}))
 a.played.push(1615,1616);send(g,0,'summon',{id:1733})
 assert.throws(()=>send(g,0,'summon',{id:1734}));assert.deepEqual(a.crew,[1731,1733])
})
test('Беспредел R · повторно применяет свойства обменянных жетонов',()=>{
 const [g,a,b]=setup();a.skulls=[3];b.skulls=[6];a.deaths=b.deaths=1
 const before=g.weak;E.runDev(g,0,{op:'mayhem',id:36417})
 assert.equal(g.weak,before-3);assert.deepEqual([...a.skulls,...b.skulls].sort(),[3,6])
 for(const p of [a,b])assert.equal(p.discard.length,p.skulls[0]===3?2:1)
})
test('Взята последняя легенда · до конца хода можно доиграть руку',()=>{
 const [g,a]=setup();g.legends=[1613];a.power=20;send(g,0,'buy',{id:1613})
 cast(g,36103);assert.equal(g.phase,'play');send(g,0,'end');assert.equal(g.phase,'end')
 assert.equal(g.results.find(r=>r.name===a.name).legends,1)
})
test('Шальная магия · временная Сумка даёт четвёртую карту для второго призыва',()=>{
 const [g,a,b]=setup();a.gang=1730;a.hide=[1731,1734];a.played=[36103,36103,1613]
 send(g,0,'summon',{id:1731});b.deck=[36137];a.deck=[36103];a.hp=10
 cast(g,36005);assert.match(g.pending.prompt.title,/4\/4/);reply(g,1)
 assert.deepEqual(a.crew,[1731,1734]);assert.equal(a.summoned,2)
 assert.equal(a.hp,10+E.cost[36103]);assert.deepEqual(b.discard,[36137]);assert.deepEqual(a.deck,[36103])
})
test('Горькая попка · третий тип учитывается только до возврата на верх',()=>{
 const [g,a,b]=setup();a.gang=1726;a.hide=[1728];a.played=[36103,36139];b.deck=[36137]
 strike(g,1739);assert.match(g.pending.prompt.title,/Три типа/);reply(g,0)
 assert.deepEqual(b.deck,[36137]);assert(!E.view(g,0).summonInfo.ready);assert.deepEqual(a.crew,[1739])
})
test('Щит не забирает со стола одноимённую карту при атаке с барахолки',()=>{
 const [g,a,b]=setup();g.events=[36416];a.played=[36104];g.market[0]=36104;b.hand=[1639]
 cast(g,36432);reply(g,0);reply(g,1)
 assert(!g.pending);assert(a.played.includes(36104));assert.deepEqual(b.discard,[1639]);assert.equal(b.hp,20)
})
test('Два дубля меча · отдельный повтор у каждого игрока',()=>{
 const [g,a,b]=setup();b.hand=[36427];cast(g,1616)
 dice([1,1,2,2,1,2,2,1,1,2,2,1],cmd=>cmd(g,1,{action:'answer',index:1}))
 assert.deepEqual([a.hp,b.hp,a.hand.length,b.hand.length],[12,10,2,2])
 assert.deepEqual(a.thisTurn,[1616,1616])
})
test('Р’льех виден всем, скрытые зоны владельца закрыты',()=>{
 const [g,a,b]=setup(2,false)
 for(const zone of [a.hand,a.deck,a.discard,a.played]){
  zone.push(36151)
  for(const i of [0,1])assert.equal(E.view(g,i).rlyehOwner,0)
  zone.pop()
 }
 assert.equal(E.view(g,0).rlyehOwner,-1)
 b.hand=[36151]
 const v=E.view(g,0);assert.equal(v.rlyehOwner,1);assert(!v.people[1].hand&&!v.people[1].deck)
})
test('Р’льех остаётся у владельца во время чужой Шальной магии',()=>{
 const [g,a,b]=setup();b.deck=[36151];b.hand=[36103];b.hp=1;g.bag=[19];g.tokens=1
 b.hand.push(36104,36105,36108,36109)
 cast(g,36005);assert(g.pending);assert.equal(E.view(g,0).rlyehOwner,1)
 for(let i=0;i<3&&g.pending;i++)reply(g,0)
 assert(!g.pending);assert.equal(E.view(g,0).rlyehOwner,1)
})
for(const dlc of [false,true])test('Последний жетон · доигрываем ход, затем финал · '+(dlc?'дополнение':'база'),()=>{
 const [g,a,b]=setup(2,dlc);g.tokens=1;g.bag=[32];b.hp=1
 cast(g,36104);assert.equal(g.phase,'play')
 for(const i of [0,1])assert.equal(E.view(g,i).finalTurn,true)
 cast(g,36103);assert.equal(g.log.filter(l=>l.k==='finalTurn').length,1)
 send(g,0,'end');if(!dlc){assert.equal(g.choice,'prize');send(g,0,'discard',{index:0})}
 assert.equal(g.phase,'end');assert.equal(g.turn,0)
})
test('Возврат жетона после исчерпания запаса не отменяет последний ход',()=>{
 const [g,a,b]=setup(2,false);g.tokens=1;g.bag=[6];b.hp=1;a.hp=25;a.skulls=[3];a.deaths=1
 cast(g,36104);cast(g,36125);if(g.pending)reply(g,0)
 assert.equal(g.tokens,1);assert(g.finalTurn);send(g,0,'end');send(g,0,'discard',{index:0})
 assert.equal(g.phase,'end')
})
test('Семь банд · предпросмотр и притон совпадают с эмблемами и тиражом карт',()=>{
 const stock={
  1700:[1701,1702,1703,1704,1705,1706,1707,1708,1709],
  1710:[1711,1712,1714,1714,1714,1714],
  1713:[1715,1715,1715,1716,1717,1718],
  1719:[1720,1721,1722,1723,1723,1723,1723,1723,1724,1725],
  1726:[1727,1728,1729],
  1730:[1731,1731,1731,1732,1733,1734],
  1735:[1736,1737,1738,1739,1740]
 }
 for(const id of Object.keys(stock).map(Number)){
  const g=E.create([{name:'A',avatar:0},{name:'B',avatar:1}],{first:0,dlc:true})
  const preview=E.view(g,0).gangRosters[id]
  send(g,0,'gang',{id})
  const a=g.people[0]
  assert.deepEqual(preview,stock[id])
  assert.deepEqual([...a.hide,...a.crew].sort(),stock[id])
 }
})
test('Лобкотрясы · призываются Бобриком, крысам недоступны',()=>{
 const [g,a,b]=setup()
 send(g,0,'summon',{id:1714});assert.equal(a.hide.filter(c=>c===1714).length,3)
 send(g,0,'end');cast(g,36106)
 assert(E.view(g,1).summonInfo.ready)
 assert.throws(()=>send(g,1,'summon',{id:1714}))
 send(g,1,'summon',{id:1715});assert.deepEqual(b.crew,[1715])
})

test('Надмозг — рука со скриншота не даёт сброса и урона, причина видна в журнале',()=>{
 const [g,a,b]=setup();b.hp=10;b.hand=[36005,36001,36001,36001];a.power=1
 cast(g,36114)
 assert.equal(a.power,3);assert.equal(b.hp,10);assert.equal(b.hand.length,4)
 assert(E.view(g,1).log.some(l=>l.c===36114&&l.msg.includes('Без сброса')))
})
test('Надмозг — жертва выбирает только среди карт от 5 включительно',()=>{
 const [g,a,b]=setup(2,false);b.hand=[36001,36112,36101]
 cast(g,36114);assert.deepEqual(E.view(g,1).decision.options.map(o=>o.card),[36112,36101])
 reply(g,1);assert.deepEqual(b.discard,[36101]);assert.equal(b.hp,20)
})
for(const costly of [true,false])test('Надмозг — защита, дорогая карта в руке '+costly,()=>{
 const [g,a,b]=setup(2,false);b.hand=costly?[36106,36112]:[36106]
 cast(g,36114);reply(g,1);assert.equal(b.hp,costly?18:23)
})
for(const source of [1637,1736])test('Раскрытые колоды видны всем за столом, включая владельца — '+source,()=>{
 const [g,a,b,c]=setup(3);b.deck=[];b.discard=[36112];g.magic=0
 if(source===1736)a.crew=[1736]
 cast(g,source===1736?36001:1637)
 for(let i=0;i<3;i++){
  const seats=E.view(g,i).people
  assert.equal(seats[1].topCard,36112);assert.equal(seats[2].topCard,36001)
  assert.equal(seats[0].topCard,i===0&&source===1736?36001:undefined)
 }
 send(g,0,'end');assert.equal(E.view(g,0).people[2].topCard,undefined)
})
test('Арена удваивает массовую атаку для всех целей, следующую уже нет',()=>{
 const [g,a,b,c]=setup(3,false);a.field=[36153];b.hp=1;g.bag=[9];g.tokens=1
 cast(g,36112);assert.equal(c.hp,6);assert(a.discard.includes(36153))
 cast(g,36104,2);assert.equal(c.hp,1)
})
test('Чегой-то — полученный за первую смерть приз не усиливает ту же атаку',()=>{
 const [g,a,b,c]=setup(3,false);a.field=[36132];g.prize=null;b.hp=1;g.bag=[9];g.tokens=1
 cast(g,36146);assert.equal(g.prize,0);assert.equal(c.hp,17)
})

test('Бубенцы — открытый Замок за 6 доступен при броске 7, если он остался последним',()=>{
 const [g,a]=setup();g.legends=[1621];a.hand=[1611]
 dice([3,4],cmd=>cmd(g,0,{action:'play',index:0}))
 const idx=g.pending.prompt.options.findIndex(x=>x.card===1621)
 assert(idx>0);reply(g,idx);assert.equal(a.deck[0],1621);assert.equal(g.legends.length,0)
})

for(const seats of [2,3])test('Ведущий организатор · пропустивший не получает карту за легенду · '+seats,()=>{
 const [g,a,b,c]=setup(seats);g.events=[1609];g.legends=[1621,1613];b.hand=[36112]
 cast(g,36432);assert.match(g.pending.prompt.title,/Пропустить/);reply(g,1)
 if(c){reply(g,1);assert.equal(g.pending.prompt.to,2);reply(g,0);assert.deepEqual(c.hand,[36112]);assert.equal(b.deck[0],1613)}
 else {assert.deepEqual(b.hand,[36112]);assert.equal(g.legends.length,2)}
 assert(!g.pending);assert.deepEqual(a.hand,[])
})
for(const direct of [true,false])test('Последние 4 жизни и жетон 13 · '+(direct?'свойство':'беспредел D'),()=>{
 const [g,a]=setup(2,false);a.hp=4;g.bag=[13];g.tokens=1
 if(direct){a.trait=63;send(g,0,'trait');assert.equal(a.hand.length,1)}
 else {a.hand=[36001];E.runDev(g,0,{op:'mayhem',id:36403});reply(g,1)}
 assert.equal(a.hp,direct?12:20);assert.equal(g.prize,-1);assert.equal(a.kills,0);assert.deepEqual(a.skulls,[13])
})
test('Константин через две Шальные магии · свойства действуют вместе до следующей легенды',()=>{
 const [g,a,b]=setup(2,false);a.trait=58;b.trait=59;b.deck=[36165];g.legends=[36167,36160]
 cast(g,36005);const first=a.temp;cast(g,36005)
 assert.equal(a.temp,first);assert.equal(new Set([58,59,a.temp,...a.extraTraits]).size,4)
 assert.deepEqual(b.discard,[36165]);assert.deepEqual(E.view(g,0).people[0].extraTraits,a.extraTraits)
 a.power=25;send(g,0,'buy',{id:36167});assert.equal(a.temp,null);assert(!a.extraTraits);assert.equal(a.trait,58)
})
test('Константин · ранее полученное дополнительное свойство можно активировать',()=>{
 const [g,a]=setup(2,false);a.temp=61;a.extraTraits=[63];send(g,0,'trait')
 assert.equal(a.hp,16);assert.equal(a.hand.length,1)
})
test('Беспредел E · сравнение после защиты, при равенстве штраф обоим',()=>{
 const [g,a,b,c]=setup(3,false);a.hand=[36112,36106];b.hand=[36101];c.hand=[36101]
 E.runDev(g,0,{op:'mayhem',id:36404});reply(g,1)
 assert.deepEqual(a.discard,[36106]);for(const p of [b,c])assert.deepEqual(p.discard,[36000,36000])
})
for(const card of [36401,36112])test('Беспредел J · уничтожение своей карты только при получении · '+card,()=>{
 const [g,a]=setup(2,false);g.main.push(card);E.runDev(g,0,{op:'mayhem',id:36409});reply(g,1);reply(g,0)
 assert.equal(a.deck.length,card===36401?10:9);assert.equal(g.main.length,10)
 if(card===36401)assert(g.events.includes(card));else assert(a.discard.includes(card))
})
test('Нипутю дважды · обе инструкции относятся к первой покупке',()=>{
 const [g,a]=setup(2,false);cast(g,36100);cast(g,36100);a.power=10
 for(let i=0;i<2;i++)send(g,0,'buy',{id:36005})
 assert.equal(a.deck.at(-1),36005);assert.deepEqual(a.discard,[36005])
})
test('Выбор свойств скрыт от соперника до конца подготовки',()=>{
 const g=E.create([{name:'A'},{name:'B'}],{first:0,dlc:false})
 const pick=i=>send(g,i,'pick',{trait:g.people[i].traits[0],id:g.people[i].offers[0]})
 pick(0);assert.equal(E.view(g,1).people[0].trait,undefined);assert(E.view(g,0).people[0].trait)
 pick(1);assert.equal(E.view(g,1).people[0].trait,g.people[0].trait)
})

test('Получение бесплатной легенды снимает все свойства Константина',()=>{
 const [g,a]=setup();a.temp=61;a.extraTraits=[63];a.hand=[36112];g.legends=[1621,1613]
 E.runDev(g,0,{op:'mayhem',id:1609});reply(g,1)
 if(g.pending)reply(g,0)
 assert.equal(a.deck[0],1613);assert.equal(a.temp,null);assert(!a.extraTraits)
})
test('Шальная магия и Ктулху · Р’льех направляет уничтожение жетоном владельца даже до возврата',()=>{
 const [g,a,b]=setup(2,false);b.deck=[36151];b.hand=[36112,36112];b.hp=1;g.bag=[12];g.tokens=1
 cast(g,36005);assert(!g.pending);assert.deepEqual(a.discard,[36112])
 assert.deepEqual(b.discard,[36112,36151]);assert.equal(E.view(g,0).rlyehOwner,1)
})
test('Ктулху атакует и пустую руку · Пробка расходуется без урона жертве',()=>{
 const [g,a,b]=setup();b.counter=true;a.hand=[36151]
 dice([2,3],cmd=>cmd(g,0,{action:'play',index:0}))
 assert.equal(a.hp,15);assert.equal(b.hp,20);assert(!b.counter)
})
test('Беспредел O · сам Надмозг в руке стоит 5, защита лечит на 3 и даёт штраф 5',()=>{
 const [g,a]=setup(2,false);a.hand=[36114,36106]
 E.runDev(g,0,{op:'mayhem',id:36414});reply(g,1)
 assert.equal(a.hp,18);assert.equal(a.power,0);assert.deepEqual(a.discard,[36106])
})
test('Беспредел Q · два разных источника с рынка не разыгрывают мощь и добор',()=>{
 const [g,a,b]=setup();g.market=[36104,36123,36103,36103,36103]
 E.runDev(g,0,{op:'mayhem',id:36416})
 assert.equal(b.hp,5);assert.equal(a.hand.length,0);assert.equal(a.power,0);assert.equal(g.market.length,5)
})
test('Беспредел R · закрытый выбор обоих игроков и повторное сокрытие секретиков',()=>{
 const [g,a,b]=setup();a.skulls=[35,32];b.skulls=[26,44];a.revealed=[35];b.revealed=[26];a.deaths=b.deaths=2
 E.runDev(g,0,{op:'mayhem',id:36417});reply(g,0,1)
 assert.equal(E.view(g,0).decision.to,0);assert.deepEqual(b.skulls,[26,44]);reply(g,0,0)
 assert.deepEqual(E.view(g,0).people[1].skulls,[44,-1]);assert.deepEqual(E.view(g,1).people[0].skulls,[32,-1])
 assert.equal(a.deaths+b.deaths,4)
})
test('Контроль разума · чужой магангстер без атаки не передаёт пассивку',()=>{
 const [g,a,b]=setup();b.crew=[1711];cast(g,1619)
 assert.deepEqual(a.crew,[]);assert.deepEqual(b.crew,[1711]);assert.equal(a.power,1);assert.equal(a.hand.length,1);assert(!g.pending)
})
test('Кот Чернокот через Шальную магию · Кот уничтожен, Лорд остаётся у сыгравшего',()=>{
 const [g,a,b]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>x!==36162)
 b.deck=[1620];cast(g,36005);assert(g.destroyed.includes(1620));assert.equal(a.deck.at(-1),36162)
 assert(!b.discard.includes(1620));assert.equal(a.power,4)
})
test('Палочка-расчленялочка · Маша и две другие легенды без повторов и без участия владельца',()=>{
 const [g,a,b]=setup();g.destroyed=Array.from({length:12},(_,i)=>36158+i).filter(x=>![36159,36162,36166].includes(x))
 const crypto=require('node:crypto'),path=require.resolve('./engine'),old=require.cache[path],rng=crypto.randomInt
 let local
 try{crypto.randomInt=n=>n-1;delete require.cache[path];local=require(path)}
 finally{crypto.randomInt=rng;require.cache[path]=old}
 a.hand=[1625];b.hand=[36101];local.command(g,0,{action:'play',index:0})
 assert.equal(a.hp,20);assert.equal(b.hp,8);assert.equal(b.discard.filter(x=>x===36000).length,2)
 assert.deepEqual(g.log.filter(l=>l.k==='group').map(l=>l.c).reverse(),[36166,36159,36162])
})
test('Пробка · ответный удар после решения о сбросе раскрытой карты',()=>{
 const [g,a,b]=setup();b.counter=true;b.deck=[36112];cast(g,36128)
 assert(g.pending);assert(!E.view(g,0).log.some(l=>l.k==='dice'))
 dice([1,2],cmd=>cmd(g,0,{action:'answer',index:1}))
 assert.equal(a.hp,17);assert.deepEqual(b.discard,[36112]);assert(!b.counter)
})
test('Скейт и Щит · воссозданная атака не даёт забрать исходную карту',()=>{
 const [g,a,b,c]=setup(3);b.hand=[1629];c.hand=[1639]
 cast(g,36104);reply(g,1);reply(g,1);reply(g,1)
 assert(!g.pending);assert.equal(c.hp,20);assert.deepEqual(c.discard,[1639]);assert.deepEqual(a.played,[36104])
})
test('Щит против Шальной магии · изымается ровно одна чужая карта',()=>{
 const [g,a,b]=setup();b.deck=[36104];b.hand=[1639];cast(g,36005);reply(g,1);reply(g,1)
 assert.deepEqual(a.played,[36005]);assert.deepEqual(b.hand,[36104]);assert.deepEqual(b.discard,[])
 assert(g.destroyed.includes(1639));assert.equal(b.hp,20)
})
test('Катюша · сброшенная защита активирует уничтожение один раз',()=>{
 const [g,a,b]=setup();a.crew=[1721];a.discard=[36003,36003];b.hand=[36120]
 cast(g,36104);reply(g,1);reply(g,1);assert(!g.pending);assert.deepEqual(a.discard,[36003]);assert.equal(b.hp,20)
})
test('Горькая попка · антимагия возвращает карту на руку вместо верха колоды',()=>{
 const [g,a,b]=setup();b.deck=[1612];strike(g,1739)
 assert.deepEqual(b.hand,[1612]);assert.equal(b.deck.length,0);assert(!a.field.includes(1612))
})
