// RITUAL SQUAD S2 - servidor autoritativo (sem dependências)
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const PAGE=__dirname+'/index.html';
const server=http.createServer((q,r)=>{const f=q.url.split('?')[0];
 if(/^\/(monstro|jogador[1-5])\.glb$/.test(f))return fs.readFile(__dirname+f,(e,d)=>{r.writeHead(e?404:200,{'content-type':'model/gltf-binary'});r.end(d)});r.writeHead(200,{'content-type':'text/html; charset=utf-8'});fs.createReadStream(PAGE).pipe(r)});

// Mapa: paredes [x1,z1,x2,z2]
const WALLS=[
 [-14,-16,-2,-15.5],[-14,-16,-13.5,-4],[-2.5,-16,-2,-4],[-14,-4.5,-9,-4],[-7,-4.5,-2,-4], // casa
 [-10,-15.5,-9.5,-11],[-10,-9,-9.5,-4.5],
 [8,-14,22,-13.5],[8,-14,8.5,-2],[21.5,-14,22,-2],[8,-2.5,13,-2],[17,-2.5,22,-2], // celeiro
 [-22,8,-14,8.5],[-22,8,-21.5,16],[-22,15.5,-14,16],[-14.5,8,-14,11],[-14.5,13,-14,16], // galpão
 [4,8,6,10]]; // poço
const TREES=[];for(let i=0;i<70;i++){const a=i*2.4,d=25+(i*7%9);TREES.push([+(Math.cos(a)*d).toFixed(1),+(Math.sin(a)*d).toFixed(1)])}
const DOORS=[[-9,-4.5,-7,-4],[13,-2.5,17,-2],[-14.5,11,-14,13]];
const SPOTS=[[-12,-13],[-5,-13],[-4,-7],[11,-11],[19,-11],[19,-5],[-19,10],[-19,14],[0,18],[14,14],[-20,-20],[18,18],[2,-20],[-24,0]];
const DIFF={facil:[2.4,9,30],normal:[3.1,12,45],dificil:[3.8,15,35],pesadelo:[4.4,19,25]}; // velocidade, visão, sangramento
const rooms=new Map();
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const inBox=(x,z,[a,b,c,d],r)=>x>a-r&&x<c+r&&z>b-r&&z<d+r;
function blocked(room,x,z,r,doors){return Math.abs(x)>30||Math.abs(z)>30||WALLS.some(w=>inBox(x,z,w,r))||(doors&&DOORS.some((d,i)=>!room.doors[i]&&inBox(x,z,d,r)))}
function move(room,e,dx,dz,r,doors){if(!blocked(room,e.x+dx,e.z,r,doors))e.x+=dx;if(!blocked(room,e.x,e.z+dz,r,doors))e.z+=dz}
function sees(room,a,b){const n=Math.ceil(dist(a,b)*3);for(let i=1;i<n;i++){const t=i/n;if(blocked(room,a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t,0,true))return false}return true}
// Caminho em grade de 1 m (o monstro arromba portas)
function step(room,from,to){
 const key=(x,z)=>(x+30)*61+z+30,s=[Math.round(from.x),Math.round(from.z)],g=[Math.round(to.x),Math.round(to.z)];
 const prev=new Map([[key(...g),null]]),queue=[g];
 for(let h=0;h<queue.length;h++){const [x,z]=queue[h];
  if(x===s[0]&&z===s[1]){const n=prev.get(key(x,z));return n?{x:n[0],z:n[1]}:to}
  for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]]){const a=x+i,b=z+j;
   if(!prev.has(key(a,b))&&!blocked(room,a,b,.2)){prev.set(key(a,b),[x,z]);queue.push([a,b])}}}
 return to}
const send=(p,m)=>p.ws&&p.ws.send(m);
const all=(room,m)=>room.players.forEach(p=>send(p,m));
const lobby=room=>all(room,{t:'lobby',code:room.code,host:room.host,phase:room.phase,players:room.players.map(p=>({id:p.id,name:p.name,on:!!p.ws}))});
const HIDE=[[-12.8,-7],[-3,-14.8],[-20.8,9.2],[20.8,-3.5]],GEN={x:15,z:-11},GATE={x:0,z:28};
const pick=(a,n)=>[...a].sort(()=>Math.random()-.5).slice(0,n),item=k=>([x,z])=>({k,x,z,on:true});
function start(room,diff){
 room.diff=DIFF[diff]?diff:'normal';room.phase='play';room.stage=0;room.ritual=0;room.gen=0;room.got=0;room.doors=DOORS.map(()=>false);
 room.items=pick(SPOTS.filter((_,i)=>i<3||i>5),1).map(item('chave'));
 room.mon={x:20,z:22,mode:'patrulha',goal:{x:0,z:0},grace:8};
 room.players.forEach((p,i)=>Object.assign(p,{x:-4+i*2,z:4,yaw:0,stamina:100,state:'ok',bleed:0,revive:0,input:{},hidden:false}));
 all(room,{t:'start',walls:WALLS,doors:DOORS,trees:TREES});lobby(room)}
function act(room,p){
 if(p.hidden){p.hidden=false;return}
 const c=room.items.find(c=>c.on&&dist(c,p)<1.8);
 if(c){c.on=false;room.got++;
  if(c.k==='chave'){room.stage=1;room.got=0;room.items=pick(SPOTS,3).map(item('fusivel'))}
  else if(c.k==='fusivel'&&room.got>=3)room.stage=2;return}
 if(HIDE.some(([x,z])=>dist(p,{x,z})<1.5)){p.hidden=true;return}
 DOORS.forEach(([a,b,c2,d],i)=>{if(!(i===1&&room.stage<1)&&dist(p,{x:(a+c2)/2,z:(b+d)/2})<2.2)room.doors[i]=!room.doors[i]})}
function mission(room,live,dt){
 const near=(o,r)=>live.filter(p=>!p.hidden&&dist(p,o)<r);
 if(room.stage===2&&near(GEN,2).some(p=>p.input.hold)&&(room.gen+=dt)>=8){room.stage=3;room.got=0;room.items=pick(SPOTS,5).map(item('vela'))}
 else if(room.stage===3&&room.got>=5)room.stage=4;
 else if(room.stage===4&&near({x:0,z:0},2.5).some(p=>p.input.hold)&&(room.ritual+=dt)>=20){room.stage=5;room.mon.goal={x:0,z:20}}
 else if(room.stage===5&&live.length&&near(GATE,3.5).length===live.length)room.phase='win'}
function tick(room,dt){
 const [speed,sight,bleed]=DIFF[room.diff],live=room.players.filter(p=>p.ws&&p.state==='ok'),m=room.mon;
 for(const p of live){const i=p.hidden?{}:p.input,len=Math.hypot(i.x||0,i.z||0),run=i.run&&!i.crouch&&p.stamina>1&&len>.1;
  p.stamina=Math.max(0,Math.min(100,p.stamina+(run?-22:12)*dt));
  const v=(i.crouch?1.6:run?5.2:3)*dt/Math.max(1,len);move(room,p,(i.x||0)*v,(i.z||0)*v,.35,true);
  p.noise=len>.1?(run?18:i.crouch?0:6):0;p.crouch=!!i.crouch}
 for(const p of room.players.filter(p=>p.state==='down')){
  const helper=live.some(o=>o.input.hold&&dist(o,p)<1.8);p.revive=helper?p.revive+dt:0;p.bleed-=helper?0:dt;
  if(p.revive>=3)p.state='ok';else if(p.bleed<=0)p.state='dead'}
 m.grace-=dt;
 if(m.grace<=0){
  const seen=live.filter(p=>!p.hidden&&dist(p,m)<sight*(p.crouch?.5:1)&&sees(room,m,p)).sort((a,b)=>dist(a,m)-dist(b,m))[0];
  const heard=live.find(p=>!p.hidden&&dist(p,m)<p.noise*(1+room.stage*.1));
  if(seen){m.mode='perseguição';m.goal={x:seen.x,z:seen.z}}
  else if(heard){m.mode='investigando';m.goal={x:heard.x,z:heard.z}}
  else if(dist(m,m.goal)<1.2){m.mode='patrulha';const s=SPOTS[Math.random()*SPOTS.length|0];m.goal={x:s[0],z:s[1]}}
  const n=step(room,m,m.goal),d=dist(m,n)||1,v=speed*(m.mode==='patrulha'?.6:1)*(1+room.stage*.06)*dt;
  move(room,m,(n.x-m.x)/d*Math.min(v,d),(n.z-m.z)/d*Math.min(v,d),.2,false);
  DOORS.forEach(([a,b,c,d2],i)=>{if(!(i===1&&room.stage<1)&&inBox(m.x,m.z,[a,b,c,d2],.6))room.doors[i]=true});
  for(const p of live)if(p.hidden&&dist(p,m)<1.6&&Math.random()<dt*.15)p.hidden=false;
  const hit=live.find(p=>!p.hidden&&dist(p,m)<1.1&&sees(room,m,p));
  if(hit){hit.state='down';hit.bleed=bleed;hit.revive=0;m.grace=4}}
 const on=room.players.filter(p=>p.ws);
 mission(room,live,dt);
 if(room.phase==='play'&&(on.length&&!on.some(p=>p.state==='ok')))room.phase='lose';
 all(room,{t:'s',phase:room.phase,got:room.got,stage:room.stage,gen:room.gen,ritual:room.ritual,doors:room.doors,items:room.items,mon:{x:m.x,z:m.z,mode:m.mode},
  players:room.players.map(({id,name,x,z,yaw,state,stamina,crouch,hidden,ws})=>({id,name,x,z,yaw,state,stamina,crouch,hidden,on:!!ws}))});
 if(room.phase!=='play')lobby(room)}
function loop(){for(const [code,room] of rooms){
 const before=room.players.length;room.players=room.players.filter(p=>p.ws||Date.now()-p.off<60000);
 if(!room.players.length){rooms.delete(code);continue}
 if(!room.players.some(p=>p.id===room.host&&p.ws)){const n=room.players.find(p=>p.ws);if(n&&n.id!==room.host){room.host=n.id;lobby(room)}}
 if(before!==room.players.length)lobby(room);
 if(room.phase==='play')tick(room,.05)}}

function message(ws,m){
 if(m.t==='create'||m.t==='join'){
  if(ws.p)return;
  let room;
  if(m.t==='create'){const code=crypto.randomBytes(3).toString('hex').toUpperCase();room={code,players:[],phase:'lobby'};rooms.set(code,room)}
  else room=rooms.get(String(m.code).toUpperCase().trim());
  if(!room)return ws.send({t:'error',msg:'Sala inexistente, encerrada ou código inválido.'});
  let p=room.players.find(p=>p.token===m.token);
  if(p){if(p.ws){p.ws.p=null;p.ws.send({t:'error',msg:'Você entrou em outra aba.'})}}
  else{if(room.players.length>=5)return ws.send({t:'error',msg:'Sala cheia (5 de 5).'});
   if(room.phase==='play')return ws.send({t:'error',msg:'A partida já começou.'});
   p={id:crypto.randomUUID(),token:String(m.token),name:String(m.name||'Jogador').slice(0,14),state:'ok',input:{}};room.players.push(p);room.host??=p.id}
  p.ws=ws;ws.p=p;ws.room=room;ws.send({t:'you',id:p.id,code:room.code});
  if(room.phase==='play')ws.send({t:'start',walls:WALLS,doors:DOORS,trees:TREES});
  return lobby(room)}
 const p=ws.p,room=ws.room;if(!p)return;
 if(m.t==='leave'){room.players=room.players.filter(x=>x!==p);ws.p=null;return lobby(room)}
 if(m.t==='start'&&p.id===room.host&&room.phase!=='play')start(room,m.diff);
 if(room.phase!=='play'||p.state!=='ok')return;
 if(m.t==='in'){const c=v=>Math.max(-1,Math.min(1,+v||0));p.input={x:c(m.x),z:c(m.z),run:!!m.run,crouch:!!m.crouch,hold:!!m.hold};p.yaw=+m.yaw||0}
 if(m.t==='act')act(room,p)}

// WebSocket mínimo (RFC 6455)
server.on('upgrade',(q,sock)=>{
 const accept=crypto.createHash('sha1').update(q.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
 sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
 const ws={send(o){if(!sock.writable)return;const b=Buffer.from(JSON.stringify(o)),n=b.length;
  const h=n<126?Buffer.from([129,n]):n<65536?Buffer.from([129,126,n>>8,n&255]):null;if(h)sock.write(Buffer.concat([h,b]))}};
 let buf=Buffer.alloc(0);
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);
  while(buf.length>=6){let n=buf[1]&127,o=2;if(n===127)return sock.destroy();if(n===126){n=buf.readUInt16BE(2);o=4}
   if(n>4096||!(buf[1]&128))return sock.destroy();if(buf.length<o+4+n)return;
   const op=buf[0]&15,mask=buf.subarray(o,o+4),data=Buffer.from(buf.subarray(o+4,o+4+n));buf=buf.subarray(o+4+n);
   for(let i=0;i<n;i++)data[i]^=mask[i%4];
   if(op===8)return sock.end();if(op===1)try{message(ws,JSON.parse(data))}catch{}}});
 sock.on('error',()=>{});
 sock.on('close',()=>{const p=ws.p;if(p&&p.ws===ws){p.ws=null;p.off=Date.now();p.input={};lobby(ws.room)}})});
if(require.main===module){setInterval(loop,50);server.listen(process.env.PORT||3000,()=>console.log('RITUAL SQUAD S2 no ar'))}
module.exports={start,act,tick,HIDE};
