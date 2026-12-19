'use strict'
const E=require('./engine'),assert=require('node:assert/strict'),db=require('./Карты/cards.json')
function game(dlc=false,gang=1710){
 const g=E.create([{name:'А',avatar:0},{name:'Б',avatar:1}],{first:0,dlc})
 for(const p of g.people){
 if(!dlc)E.command(g,p.i,{action:'pick',id:p.offers[0]})
 p.trait=null;p.hand=[36001,36003];p.deck=[36003,36006,36103,36112,36001];p.discard=[36119,36140,36150]
 }
 if(dlc){E.command(g,0,{action:'gang',id:gang});assert.equal(g.turn,1);E.command(g,1,{action:'gang',id:g.gangs[0]});assert.equal(g.turn,0)}
 return g
}
function play(g,c){g.people[0].hand.unshift(c);E.command(g,0,{action:'play',target:1,index:0})}
function answer(g,index){E.command(g,g.pending.prompt.to,{action:'answer',index})}
function settle(g,last=false){
 for(let j=0;g.pending||g.choice;j++){
 assert(j<150)
 if(g.pending){
 const {to,options}=g.pending.prompt
 const v=E.view(g,1-to)
 assert(!v.pending&&!v.people[to].hand); if(g.pending.open?.some(o=>o.to===1-to))assert.deepEqual(v.decision.options,g.pending.open.find(o=>o.to===1-to).options);else assert(!v.decision.options)
 assert(options.length>1)
 answer(g,last?options.length-1:0)
 }else E.command(g,g.turn,{action:'discard',index:0})
 }
 for(const p of g.people){assert(p.hp>0&&p.hp<=25);assert(Number.isFinite(p.power));assert.equal(p.skulls.length,p.deaths);assert([...p.deck,...p.discard,...p.hand,...p.field,...p.played].every(Number.isInteger))}
 assert.equal(g.bag.length,g.tokens)
}
{
 let g=game()
 g.people[1].hand=[36107,36116];play(g,36104)
 assert.throws(()=>E.command(g,0,{action:'answer',index:0}))
 assert.throws(()=>answer(g,20))
 assert.equal(E.view(g,0).decision.options,undefined)
 const h=JSON.parse(JSON.stringify(g))
 answer(g,1);answer(h,1)
 assert.equal(g.people[0].hp,18);assert.equal(g.people[1].hp,20)
 assert.equal(JSON.stringify(g),JSON.stringify(h))
}
{
 const g=game(true)
 g.people[1].hand=[36107];play(g,1617)
 assert.deepEqual(g.pending.rolls,[]);answer(g,1)
 assert.equal(g.people[1].hp,20);assert(!g.log.some(l=>l.msg.startsWith('Кубики')))
}
{
 const g=game(),[a,b]=g.people
 a.discard=[36139,36140];play(g,36108);answer(g,1);assert(a.hand.includes(36140))
 a.discard=[36000,36003];g.weak=10;play(g,36109);answer(g,1);assert.equal(g.weak,11)
 play(g,36132);play(g,36124);assert.equal(a.power,5)
 play(g,36169);play(g,36001);assert.equal(a.power,12)
 b.hand=[36003];play(g,36114);assert.equal(b.hp,20)
}
{
 const g=game(),[a,b]=g.people
 a.hand=[36003];a.discard=[];b.hand=[36120];play(g,36129);answer(g,1);assert.deepEqual(a.hand,[36003,36001]);assert(!b.hand.length)
 a.deck=[36151];a.discard=[36000];play(g,36109);answer(g,1);assert(b.discard.includes(36000))
}
{
 let g=game(),[a,b]=g.people
 g.market.pop();g.main.push(36103,36424);b.hand=[36107];a.hand=[];a.deck=Array(8).fill(36001)
 E.command(g,0,{action:'end'});assert.equal(g.pending.prompt.to,1);answer(g,1)
 assert.equal(a.deck.at(-1),36000);assert.notEqual(b.deck.at(-1),36000)
}
{
 const g=game(true,1730),p=g.people[0]
 assert(!p.fam);assert(p.crew.includes(1732))
 p.field=[1612,1622];E.command(g,0,{action:'summon',id:p.hide[0]})
 p.played=[36103,36104];E.command(g,0,{action:'summon',id:p.hide[0]});assert.equal(p.crew.length,3)
 assert.throws(()=>E.command(g,0,{action:'summon',id:p.hide[0]}))
}
{
 const g=game(true,1719),p=g.people[0]
 play(g,36113);E.command(g,0,{action:'summon',id:1723});g.main.push(36404,36100)
 E.command(g,0,{action:'bear',index:0})
 assert(!p.crew.includes(1723)&&p.crew.length===1)
}
let ids=new Set()
for(let last of [false,true])for(const {id:c} of db){
 let g=game(c<1800),[a,b]=g.people
 try{
 if(c>=36400&&c<36426||c>=1605&&c<=1610){
 g.market.pop();g.main.push(36103,c);E.command(g,0,{action:'end'})
 }else if(c>=1700&&c<=1740){
 if(E.gangAttacks.includes(c)){
 a.crew=[c,1714];a.thisTurn=[36106];E.command(g,0,{action:'strike',index:0,target:1})
 }else if(E.create([{name:'A'},{name:'B'}]).gangs.includes(c))game(true,c)
 else {
 if(c===1706){g=game(true,1700);a=g.people[0];a.crew=[1706];a.hide=a.hide.filter(x=>x!==1706);a.power=10;E.command(g,0,{action:'buy',id:1621});assert.equal(a.crew.length,3)}
 if(c===1711){g.bag=[31];g.tokens=1;g.legends=[1613];g.prize=a.i;a.crew=[c];b.hp=2;play(g,36104);assert(g.pending);answer(g,1);assert.equal(g.prize,1)}
 if(c===1712){a.crew=[c];g.market=[36104];a.power=20;E.command(g,0,{action:'buy',id:36104});answer(g,1);assert.equal(a.deck.at(-1),36104)}
 if(c===1718){a.crew=[1716,c];E.command(g,0,{action:'strike',index:0,target:1});assert.equal(b.hp,16)}
 if(c===1723){a.crew=[c];E.command(g,0,{action:'bear',index:0})}
 if(c===1732){g=game(true,1730);g.bag=[31];g.tokens=1;E.command(g,0,{action:'sacrifice',index:0});assert(g.pending)}
 if(c===1736){a.crew=[c];assert.equal(E.view(g,0).people[1].topCard,b.deck.at(-1));assert(!E.view(g,1).people[0].topCard)}
 if(c===1738){a.crew=[c];a.power=3;E.command(g,0,{action:'buy',id:36005});answer(g,1);assert.equal(a.deck.at(-1),36005)}
 }
 }else play(g,c)
 settle(g,last);ids.add(c)
 }catch(e){console.error('ID',c);throw e}
}
// Exercise every card which can be drawn from a personal deck, using first and last choices.
// Borrowed permanent cards stay in play, anti-magic returns to hand.
for(let skull=0;skull<50;skull++){
 const g=game(skull>=20),[a,b]=g.people
 g.bag=[skull>=20?32:4,skull];g.tokens=2;g.legends=[skull>=20?1621:36167,skull>=20?1629:36162]
 b.hp=1;b.hand=[];b.deck=[36001,36001];b.discard=[36003]
 play(g,36006);settle(g)
 assert(g.log.some(l=>l.k==='death'&&l.to===1),'death token '+skull)
 assert(g.prize===0);assert(b.hp>0)
 if(skull===45)assert.equal(b.deck[0],1629)
 if(skull===34)assert.equal(a.deck[0],1629)
}
console.log('Death and revival scenarios: 50')
let borrowed=0
for(const {id:c} of db){
 if(c>=1700&&c<=1740||c>=36400&&c<36426||c>=1605&&c<=1610)continue
 for(const last of [false,true]){
  const g=game(c<1800),[a,b]=g.people
  a.hand=[];a.discard=[];a.deck=Array(10).fill(36001)
  b.hand=[];b.discard=[];b.deck=[36001,36001,c]
  g.events=[];g.market=Array(5).fill(36103);g.main=Array(10).fill(36103)
  if(c===1603)b.gang=1700
  try{
   play(g,36005);settle(g,last)
   if([1612,1638].includes(c))assert(b.hand.includes(c))
   else if([36126,36130,36132,1622].includes(c)||c>=36152&&c<=36157)assert(a.field.includes(c))
   else if(![1603,1620,1632].includes(c)){
    assert.equal(b.discard.at(-1),c)
    assert(g.log.some(l=>l.k==='return'&&l.c===c&&l.to===1))
   }
   borrowed++
  }catch(e){console.error('Wild Magic',c,last);throw e}
 }
}
console.log('Wild Magic scenarios:',borrowed)
console.log('Targeted scenarios and card entry checks passed:',ids.size,'different IDs')



