const E=require('./engine'),assert=require('node:assert/strict')
const users=Array.from({length:5},(_,i)=>({name:'P'+i,avatar:i}))
let turns=0,actions=0,seen=new Set()
// Compare the physical supply at turn boundaries. The DLC may pull extra
// base legends from the box. Gang members use their own hideout supply.
function inventory(g){
 const cards=[...g.main,...g.market,...g.legends,...g.events,...g.reserve,...(g.destroyed||[])]
 for(const p of g.people){
  cards.push(...p.hand,...p.deck,...p.played,...p.field,...p.discard,...p.offers)
  if(p.fam&&!p.bought)cards.push(p.fam)
 }
 const counts={36000:g.weak,36005:g.magic,1603:g.contracts}
 for(const c of cards){
  if(g.dlc&&c>=36158&&c<36170||c===1600)continue
  counts[c]=(counts[c]||0)+1
 }
 return counts
}
function play(n,dlc,variant){
 let g=E.create(users.slice(0,n),{dlc,first:0,tokens:[15,20,25,30][variant%4]})
 const gangStock=new Map()
 const stock=inventory(g)
 assert.equal(g.main.length+g.events.length+5,dlc?130:124)
 assert.equal(g.legends.length,dlc?30:11-n)
 for(let p of g.people){
 assert.equal(p.deck.length,5);assert.equal(p.hand.length,5)
 assert(!E.view(g,p.i).people[(p.i+1)%n].hand)
 if(!dlc)E.command(g,p.i,{action:'pick',id:p.offers[0]})}
 assert.throws(()=>E.command(g,1,{action:'end'}))
 assert.throws(()=>E.command(g,0,{action:'buy',id:36005}))
 for(let j=0;j<6000&&g.phase==='play';j++){
 if(g.pending){let {to,options}=g.pending.prompt;E.command(g,to,{action:'answer',index:Math.floor(Math.random()*options.length)});continue}
 let i=g.queue[0]?.to??g.turn,p=g.people[i],target=(i+1)%n
 const send=(action,v={})=>{actions++;E.command(g,i,{action,...v})}
 if(g.queue.length){let id=p.hand.find(c=>E.defs.includes(c));send('defend',{id});continue}
 if(g.choice){send('discard',{index:0});continue}
 if(dlc&&!p.gang){
  send('gang',{id:g.gangs[variant%g.gangs.length]})
  gangStock.set(i,[...p.crew,...p.hide].sort())
  continue
 }
 const secret=p.skulls.find(k=>{
  const range=({26:[36100,36112],33:[36139,36151],37:[36113,36125]})[k]
  return range&&!p.revealed?.includes(k)&&g.market.some(c=>c>=range[0]&&c<=range[1])
 })
 if(secret&&!p.hand.includes(1603)){send('secret',{id:secret});continue}
 if(p.hand.length&&p.actions<45){seen.add(p.hand[0]);send('play',{index:Math.max(0,p.hand.indexOf(1603)),target:p.hand[0]===36005&&variant%2===0?undefined:target});continue}
 const bear=p.crew.findIndex((c,k)=>c===1723&&!p.used.includes(k))
 if(bear!==-1){send('bear',{index:bear});continue}
 if(p.field.includes(1638)&&!p.activated){send('activate');continue}
 if(p.crew.includes(1732)&&g.tokens&&variant%2){send('sacrifice',{index:p.crew.indexOf(1732)});continue}
 if(p.gang&&E.view(g,i).summonInfo.ready){
  const id=p.gang===1719?1723:p.hide[variant%p.hide.length]
  assert(p.hide.includes(id));send('summon',{id})
 }
 if(g.pending)continue;let index=p.crew.findIndex((c,k)=>E.gangAttacks.includes(c)&&(c!==1717||p.thisTurn.some(x=>E.defs.includes(x)))&&(c!==1733||p.crew.length>1)&&!p.used.includes(k))
 if(index!==-1){send('strike',{index,target});continue}
 let id=[g.lock?null:g.legends[0],...g.market,p.bought?null:p.fam,p.lice?1600:null,g.magic?36005:null].filter(c=>c&&E.payment(g,p,c)<=p.power).sort((a,b)=>E.cost[b]-E.cost[a])[0]
 if(id){send('buy',{id});continue}
 send('end')
 assert.deepEqual(inventory(g),stock)
 if(dlc)for(const t of g.people)assert.deepEqual([...t.crew,...t.hide,...(t.lostCrew||[])].sort(),gangStock.get(t.i))
 assert.equal(new Set([...g.bag,...g.people.flatMap(t=>t.skulls)]).size,g.bag.length+g.people.reduce((s,t)=>s+t.skulls.length,0))
 for(const t of g.people){assert(t.hp>0&&t.hp<=25);assert(Number.isFinite(t.power)&&t.power>=0);assert(t.hand.every(Number.isInteger));assert.equal(t.skulls.length,t.deaths);assert(t.used.every(i=>i>=0&&i<t.crew.length));assert.equal(g.tokens,g.bag.length)}
 }
 assert.equal(g.phase,'end');assert(g.results.every(t=>Number.isFinite(t.points)));turns+=g.round
}
for(let n=2;n<=5;n++)for(const dlc of [false,true])for(let i=0;i<Number(process.env.RUNS||30);i++)play(n,dlc,i)
console.log({games:Number(process.env.RUNS||30)*8,turns,actions,played:seen.size})
const fs=require('node:fs'),path=require('node:path')
for(const x of require('./Карты/cards.json'))assert(fs.existsSync(path.join(__dirname,'Карты',x.file)))
function setup(dlc=false){
 const g=E.create(users.slice(0,2),{first:0,dlc})
 for(const p of g.people)if(!dlc)E.command(g,p.i,{action:'pick',id:p.offers[0]})
 return g
}
{
 const g=setup(),[a,b]=g.people
 a.trait=b.trait=null
 a.hand=[36001,36006];b.hand=[36107]
 E.command(g,0,{action:'play',index:0})
 assert.equal(a.power,1)
 E.command(g,0,{action:'play',index:0,target:1})
 assert.equal(g.pending.prompt.to,1);assert.throws(()=>E.command(g,0,{action:'end'}))
 E.command(g,1,{action:'answer',index:1})
 assert.equal(a.hp,18);assert.equal(b.hp,20);assert.equal(g.queue.length,0)
 a.power=10
 const id=g.market[0],n=E.payment(g,a,id)
 E.command(g,0,{action:'buy',id})
 assert.equal(a.power,10-n);assert.equal(g.market.length,4);assert.equal(a.discard.at(-1),id)
 g.main.push(36101)
 E.command(g,0,{action:'end'})
 assert.equal(g.market.length,5);assert.equal(g.turn,1);assert.equal(a.power,0);assert.equal(a.hand.length,5)
}
{
 const g=setup(),[a,b]=g.people
 a.power=30;E.command(g,0,{action:'buy',id:36167});assert.equal(E.view(g,0).legend,null)
 assert.throws(()=>E.command(g,0,{action:'buy',id:g.legends[0]}))
 g.bag=[4];g.tokens=1;E.hit(g,b,25,a);assert.equal(b.hp,11);assert.equal(b.deaths,1);assert.equal(g.prize,0)
 g.legends=[36162];b.hand=[];a.deck=Array(7).fill(36001);E.command(g,0,{action:'end'})
 if(g.choice)E.command(g,0,{action:'discard',index:0})
 assert.equal(g.phase,'end');assert.equal(g.results.length,2)
}
{
 const g=setup(true),[a,b]=g.people;assert.equal(g.legends[0],1621)
 a.skulls=[20,32];assert.deepEqual(E.view(g,1).people[0].skulls,[-1,32])
 assert(!E.view(g,1).bag&&!E.view(g,1).reserve)
 assert(!E.view(g,1).people[0].deck)
 E.command(g,0,{action:'gang',id:1710});E.command(g,1,{action:'gang',id:1713});E.command(g,0,{action:'summon',id:1711})
 assert.throws(()=>E.command(g,0,{action:'summon',id:1712}))
 g.bag=[23];g.tokens=1;E.hit(g,a,20,b);assert(!a.crew.length)
}
console.log('Targeted checks passed')
