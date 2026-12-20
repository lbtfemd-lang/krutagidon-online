'use strict'
const http=require('node:http'), fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const E=require('./engine'),{check}=E
const local=process.argv.includes('--local'),base=path.resolve(process.env.KRUT_DATA||path.join(__dirname,'data'))
const addr=local?'127.0.0.1':Object.entries(os.networkInterfaces()).find(([k])=>/^Radmin VPN$/i.test(k))?.[1].find(x=>x.family==='IPv4')?.address
if(!addr)throw Error('Radmin VPN не подключён. Другие сетевые интерфейсы использоваться не будут.')
const port=local?18746:18745,origin='http://'+addr+':'+port
fs.mkdirSync(base,{recursive:true})
const file=path.join(base,local?'test.json':'game.json'),key=()=>crypto.randomBytes(24).toString('hex')
let state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{host:key(),invite:key(),users:[],game:null,rev:0}
const seen=new Map(),ignored=new Set()
let lastReported=state
function report(s){
 if(process.argv.includes('--launcher')&&s.users.length)console.log(s.game?'GAME':'LOBBY '+origin+'/#'+s.invite+' '+s.users.length)
}
// Archive committed public events only. A pending action is replayed internally.
function archive(g,old){
 if(!g||g===old||!Number.isSafeInteger(g.startedAt))return
 const same=old?.startedAt===g.startedAt,prev=same?(old.logSeq||0):0
 if(same&&(g.logSeq||0)===prev&&old.phase===g.phase)return
 const dir=path.join(base,'logs'),dest=path.join(dir,(local?'test-':'game-')+g.startedAt+'.jsonl')
 const first=!fs.existsSync(dest)
 const rows=first?[{at:g.startedAt,dlc:g.dlc,tokens:g.initialTokens,players:g.people.map(t=>t.name)}]:[]
 const at=Date.now()
 for(const entry of g.log.slice().reverse())if(first||entry.seq>prev)rows.push({at,...entry})
 if(g.phase==='end'&&old?.phase!=='end')rows.push({at,results:g.results.map(({name,points})=>({name,points}))})
 if(!rows.length)return
 fs.mkdirSync(dir,{recursive:true})
 fs.appendFileSync(dest,rows.map(r=>JSON.stringify(r)+'\n').join(''))
}
function save(s){fs.writeFileSync(file+'.tmp',JSON.stringify(s));fs.renameSync(file+'.tmp',file)
 try{archive(s.game,state.game)}catch(e){console.error('Не удалось записать журнал',e.code)}
 state=s;if(s!==lastReported){report(s);lastReported=s}}
state.options??={dlc:false,first:1}
state.paused??=false
let recover=new Map()
function offline(){return state.users.flatMap((u,i)=>Date.now()-(seen.get(u.key)||0)>22000&&!ignored.has(i)?[i]:[])}
function person(m,users){
 const name=String(m.name||'').trim().slice(0,16)
 check(name&&!users.some(x=>x.name.toLowerCase()===name.toLowerCase()),'Укажи свободное имя')
 const used=new Set(users.map(x=>x.avatar))
 let avatar=Math.min(8,Math.max(0,Number(m.avatar)|0))
 if(used.has(avatar))avatar=[0,1,2,3,4,5,6,7,8].find(x=>!used.has(x))
 return {name,avatar}
}
function api(m){
 if(m.action==='state'&&recover.has(m.key)){
 const {index,expires}=recover.get(m.key)
 recover.delete(m.key)
 check(expires>Date.now()&&index>0&&state.users[index]&&state.game,'Ссылка восстановления истекла')
 const s=structuredClone(state),token=key()
 s.users[index].key=token;s.rev++;save(s);seen.set(token,Date.now());ignored.delete(index)
 return {key:token}
 }
 let who=state.users.findIndex(u=>u.key===m.key),host=m.key===state.host
 if(m.action==='join'){
 check(host||m.key===state.invite,'Открой ссылку из лобби хоста')
 check(!state.game&&state.users.length<5,'Партия уже идёт или нет мест')
 check(host?state.users.length===0:state.users.length>0,'Сначала хост должен создать комнату')
 let token=host?state.host:key();let s=structuredClone(state)
 s.users.push({key:token,...person(m,s.users),ready:host});s.users.forEach((u,j)=>u.ready=j===0);s.rev++;save(s);seen.set(token,Date.now());return {key:token}
 }
 if(m.action==='state'&&m.key===state.invite)return {visitor:true,local,seat:local?state.users.length+1:undefined,started:!!state.game,full:state.users.length>=5,owner:state.users[0]?.name}
 check(who>=0||host,'Приглашение недействительно')
 if(host&&who<0)return {setup:true,local}
 seen.set(m.key,Date.now());ignored.delete(who)
 if(m.action==='recover'){
 check(host&&state.game&&Number.isInteger(m.index)&&m.index>0&&state.users[m.index]&&Date.now()-(seen.get(state.users[m.index].key)||0)>22000,'Место ещё занято')
 for(const [k,v] of recover)if(v.index===m.index||v.expires<Date.now())recover.delete(k)
 const ticket=key();recover.set(ticket,{index:m.index,expires:Date.now()+600000})
 return {recovery:origin+'/#'+ticket}
 }
 if(m.action!=='state'){
 check(m.rev===state.rev||(m.action==='answer'&&state.game?.pending?.open?.some(x=>x.to===who)&&state.game.pending.batch===m.batch)||(m.action==='ready'&&!state.game&&m.rules===JSON.stringify(state.options))||(m.action==='pick'&&state.game?.phase==='pick'),'Стол обновился. Повтори действие.')
 let s=structuredClone(state)
 if(m.action==='reset'||m.action==='rematch'){
 check(host);if(m.action==='reset'){s.users=s.users.slice(0,1);s.invite=key();if(s.options.first>=2)s.options.first=1}
 s.users.forEach((u,i)=>u.ready=i===0);s.game=null;s.paused=false;ignored.clear();recover.clear()
 }
 else if(m.action==='ready'){check(!host&&!s.game);s.users[who].ready=!!m.ready}
 else if(m.action==='seats'){
 check(host&&!s.game&&s.users.length>=3,'Места меняет хост в лобби')
 const i=m.index
 check(Number.isInteger(i)&&(i===0||i>=2&&i<s.users.length),'Неверное место')
 const first=s.options.first>=2?s.users[s.options.first-1]:null
 // Keep the host at seat zero and the selected starter attached to their account.
 for(let j=i||s.users.length-1;j>=2;j--){
  const k=i?j-1:crypto.randomInt(1,j+1)
  ;[s.users[j],s.users[k]]=[s.users[k],s.users[j]]
  if(i)break
 }
 if(first)s.options.first=s.users.indexOf(first)+1
 s.users.forEach((u,j)=>u.ready=j===0)
 }
 else if(m.action==='options'){
 check(host&&!s.game)
 const limit=(v,min,max,fallback)=>{
  if(v==null)return fallback
  check(Number.isInteger(v)&&v>=min&&v<=max,'Проверь настройки партии')
  return v
 }
 const excluded=m.excluded??[]
 check(Array.isArray(excluded)&&excluded.length<29&&excluded.every(c=>Number.isInteger(c)&&c>=1611&&c<=1640&&c!==1621),'Оставь Замок и хотя бы ещё одну легенду')
 s.options={dlc:m.dlc===true,first:limit(m.first,0,s.users.length,1),tokens:limit(m.tokens,1,30,20),
  baseTokens:limit(m.baseTokens,0,20,0),legendCount:limit(m.legendCount,0,12,0),excluded:[...new Set(excluded)]}
 s.users.forEach((u,i)=>u.ready=i===0)
 }
 else if(m.action==='profile'){
 check(!s.game);Object.assign(s.users[who],person(m,s.users.filter((x,i)=>i!==who)))
 }
 else if(m.action==='start'){
 check(host&&!s.game);check(s.users.length>=2&&s.users.every(u=>u.ready)&&!offline().length,'Дождись готовности всех участников')
 s.game=E.create(s.users,s.options)
 }
 else if(m.action==='pause'){check(host&&s.game&&s.game.phase!=='end');s.paused=!s.paused}
 else if(m.action==='rotate'){check(host&&!s.game);s.invite=key()}
 else if(m.action==='kick'||m.action==='leave'){
 const i=m.action==='leave'?who:m.index
 check((host||who===i)&&!s.game&&Number.isInteger(i)&&i>0&&s.users[i]);s.users.splice(i,1)
 if(s.options.first===i+1)s.options.first=1
 else if(s.options.first>i+1)s.options.first--
 s.users.forEach((u,j)=>u.ready=j===0)
 if(host)s.invite=key()
 if(!host){s.rev++;save(s);return {left:true}}
 }
 else if(m.action==='finish'){check(host&&s.game?.phase==='play');E.command(s.game,0,{action:'finish'})}
 else if(m.action==='ignore'){check(host&&offline().includes(m.index)&&s.game?.phase==='play');ignored.add(m.index)}
 else if(m.action==='dev'){check(local,'Режим разработчика доступен только с --local');check(host&&s.game?.phase==='play','Доступно только хосту во время партии');E.runDev(s.game,who,m)}
 else{
 check(s.game&&!s.paused&&!offline().length,'Пауза. Ожидается подключение игроков')
 check(m.target==null||Number.isInteger(m.target),'Недопустимая цель')
 if(m.action==='signs'){
 let p=s.game.people[who],index=p.hand.indexOf(36001)
 check(index>=0&&s.game.phase==='play'&&!s.game.pending&&!s.game.choice&&!s.game.queue.length)
 while(index>=0&&!s.game.pending&&!s.game.choice&&!s.game.queue.length){
 E.command(s.game,who,{action:'play',index});index=p.hand.indexOf(36001)
 }
 }else E.command(s.game,who,m)
 }
 if(!s.paused&&s.game?.phase==='play'){
 let g=s.game
 for(let j=0;j<300&&g.phase==='play';j++){
 let i=g.pending?.open?.find(x=>ignored.has(x.to))?.to??g.pending?.prompt.to??g.queue[0]?.to??g.turn;if(!ignored.has(i))break
 const p=g.people[i]
 E.command(g,i,g.pending?{action:'answer',index:0}:g.queue.length?{action:'defend'}:g.choice?{action:'discard',index:0}:g.dlc&&!p.gang?{action:'gang',id:g.gangs[0]}:p.hand.includes(1603)?{action:'play',index:p.hand.indexOf(1603)}:{action:'end'})
 }}
 s.rev++;save(s)
 }
 return {host,who,local,dev:local,paused:state.paused,options:state.options,rev:state.rev,users:state.users.map(({name,avatar,ready})=>({name,avatar,ready})),offline:offline(),ignored:[...ignored],invite:host?origin+'/#'+state.invite:null,game:state.game?E.view(state.game,who):null}
}
const assets=new Map([['/','index.html'],['/client.js','client.js'],['/avatars.png','avatars.png'],['/Карты/Рубашки/Общая.png','Карты/Рубашки/Общая.png'],...require('./Карты/cards.json').map(x=>['/Карты/'+x.file,'Карты/'+x.file])])
for(let i=0;i<66;i++)if(i<50||i>=58)assets.set('/tokens/'+i+'.png','tokens/'+i+'.png')
const server=http.createServer(async(req,res)=>{
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('Cache-Control','no-store')
 try{
 check(req.headers.host===addr+':'+port,'Неверный адрес')
 if(req.method==='POST'&&req.url==='/api'){
 check(req.headers.origin===origin&&req.headers['content-type']==='application/json','Запрос отклонён')
 let chunks=[],n=0;for await(const chunk of req){n+=chunk.length;check(n<8192);chunks.push(chunk)}
 let m=JSON.parse(Buffer.concat(chunks).toString());check(typeof m?.key==='string')
 res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(api(m)))
 }else{
 if(req.url==='/cards'){
 let files=Object.fromEntries(require('./Карты/cards.json').map(x=>[x.id,x.file]))
 res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({files,copies:Object.fromEntries(require('./Карты/cards.json').map(x=>[x.id,x.copies])),cost:E.cost,vp:E.vp,targets:E.targets,defs:E.defs,gangAttacks:E.gangAttacks,partial:[36151,36414,36416,36417,1619,1620,1625,1628,1629,1639,1721,1739,36005]}));return
 }
 let reqPath=decodeURIComponent(req.url.split('?')[0])
 if(reqPath==='/favicon.ico'){res.writeHead(204);res.end();return}
 let name=assets.get(reqPath);if(!name||req.method!=='GET'){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',name.endsWith('.png')?'image/png':name.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8')
 if(name.endsWith('.png'))res.setHeader('Cache-Control','private, max-age=86400')
 fs.createReadStream(path.join(__dirname,name)).on('error',()=>res.destroy()).pipe(res)
 }
 }catch(e){res.writeHead(400,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:e.message}))}
}).listen(port,addr,()=>{
 save(state);let link=origin+'/#'+state.host
 console.log('Крутагидон • '+(local?'Локальный тест':'Radmin VPN')+'\nЛичная ссылка хоста. Не пересылай её друзьям.\n'+link+'\nДля друзей используй приглашение в лобби.\nОстановка сервера — Ctrl+C')
 report(state)
 if(process.argv.includes('--open')){
 let proc=require('child_process').spawn('explorer.exe',[link],{windowsHide:true,stdio:'ignore'});proc.on('error',()=>console.log('Открой личную ссылку вручную.'));proc.unref()
 }
})


server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Сервер уже запущен или порт занят. Вернись в первое окно.':e.message);process.exitCode=1})
