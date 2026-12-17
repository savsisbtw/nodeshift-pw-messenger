// Nearby authenticates each hop. Only the two saved contact keys can open a letter.
const MESH='Mesh',MESH_TTL=300000,MESH_HOPS=4,MAX_MAIL=64,MAX_NEIGHBOURS=6;
let mesh=null;
function meshNative(cmd,id='',value=''){
 const apple=window.webkit?.messageHandlers?.mesh;
 if(apple)apple.postMessage({cmd,id,value});
 else if(window.Mesh?.command)window.Mesh.command(cmd,id,value);
 else return false;
 return true
}
function meshRefresh(){
 if(page==='near'&&!$('.shade'))render()
}
function meshStop(){
 if(!mesh)return;
 const m=mesh;mesh=null;
 clearInterval(m.timer);
 m.mail.clear();m.keys.clear();m.peers.clear();m.pending.clear();
 meshNative('stop');meshRefresh()
}
async function meshTag(pub){
 return hex(new Uint8Array(await subtle.digest('SHA-256',bytes('ns5/tag/'+pub)))).slice(0,32)
}
async function meshStart(){
 if(!session||online||via!==MESH||mesh||!enabled('mesh'))return;
 const m=mesh={peers:new Set(),pending:new Map(),verified:new Set(),seen:new Map(),mail:new Map(),contacts:new Map(),keys:new Map(),rate:new Map(),relay:false,forwarded:0,waiting:0,rx:Promise.resolve()};
 m.tag=await meshTag(account.pub);
 await Promise.all(people.map(async(p,i)=>{if(!p.blocked&&p.pub)m.contacts.set(await meshTag(p.pub),i)}));
 if(m!==mesh)return;
 if(!meshNative('start','','ns5'+hex(random(8)))){
  meshStop();return toast('Google Nearby доступен в мобильном приложении')
 }
 for(const i of m.contacts.values())retryRemovals(i,MESH);
 m.timer=setInterval(()=>{
  const now=Date.now();
  for(const [id,entry] of m.pending)if(entry.until<=now)meshDecide(id,false);
  for(const [id,until] of m.seen)if(until<=now)m.seen.delete(id);
  for(const [id,item] of m.mail)if(item.data.until<=now)m.mail.delete(id);
  if(!m.peers.size&&!m.pending.size&&now-m.last>120000){meshStop();toast('Поиск остановлен для экономии заряда')}
 },5000);
 m.last=Date.now();meshRefresh()
}
function meshDecide(id,yes){
 if(!mesh?.pending.delete(id))return;
 if(yes)mesh.verified.add(id);
 meshNative(yes?'accept':'reject',id);meshRefresh()
}
function dropMeshLetter(id){
 if(mesh)for(const [key,item] of mesh.mail)if(item.letter===id)mesh.mail.delete(key)
}
function meshStore(m,id,data,own){
 if(m.mail.size>=MAX_MAIL){
  const firstRelay=Array.from(m.mail.keys()).find(k=>!m.mail.get(k).own);
  if(!firstRelay&&!own)return;
  m.mail.delete(firstRelay||m.mail.keys().next().value)
 }
 m.mail.set(id,{data,own})
}
function meshSend(m,packet,except){
 if(m!==mesh||packet.until<=Date.now())return;
 const wire=base64(bytes(JSON.stringify(packet)));
 for(const id of m.peers)if(id!==except)meshNative('send',id,wire)
}
function meshKeys(m,pub){
 if(!m.keys.has(pub))m.keys.set(pub,sessionKeys(account,pub,'mesh','v1'));
 return m.keys.get(pub)
}
async function meshDigest(packet){
 return hex(new Uint8Array(await subtle.digest('SHA-256',bytes(packet.box)))).slice(0,32)
}
async function meshPost(m,i,body){
 const p=people[i];
 if(!p||p.blocked||!p.pub||m!==mesh)return;
 const to=await meshTag(p.pub),until=Date.now()+MESH_TTL;
 const keys=await meshKeys(m,p.pub);
 const box=await encrypt(keys.send,{...body,until,to,from:m.tag});
 const data={from:m.tag,to,until,box,left:MESH_HOPS};
 const id=await meshDigest(data);
 if(m!==mesh)return;
 m.seen.set(id,until);
 meshStore(m,id,data,true);
 if(body.type==='text')m.mail.get(id).letter=body.id;
 meshSend(m,data)
}
async function meshRead(m,source,payload){
 if(m!==mesh||!m.peers.has(source))return;
 const {from,to,until,box,left}=JSON.parse(str(decode(payload)));
 const validTag=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
 if(!validTag(from)||!validTag(to)||from===to||from===m.tag||
    !Number.isInteger(left)||left<1||left>MESH_HOPS||typeof box!=='string'||box.length<40||box.length>6900||
    !Number.isSafeInteger(until)||until<=Date.now()||until>Date.now()+MESH_TTL+30000)return;
 if(to!==m.tag&&(!m.relay||left===1))return;
 const keyHash=await meshDigest({box});
 if(m!==mesh||m.seen.has(keyHash))return;
 if(m.seen.size>=1024)m.seen.delete(m.seen.keys().next().value);
 m.seen.set(keyHash,until);
 if(to!==m.tag){
  if(!m.relay)return;
  const next={from,to,box,until,left:left-1};
  meshStore(m,keyHash,next,false);meshSend(m,next,source);m.forwarded++;
  const count=$('.relayCount');if(count)count.textContent=String(m.forwarded);
  return
 }
 const i=m.contacts.get(from),p=people[i];
 if(!p||p.blocked)return;
 const keys=await meshKeys(m,p.pub),msg=await decrypt(keys.receive,box);
 if(m!==mesh||msg.from!==from||msg.to!==to||msg.until!==until||typeof msg.id!=='string'||msg.id.length!==24)return;
 if(msg.type==='retract'||msg.type==='retracted')return readRemoval(i,msg,MESH);
 if(msg.type==='ack'){
  const item=chats[i].find(row=>row[2]&&row[5]===msg.id&&row[6]===MESH);
  if(item&&item[4]){item[4]=false;await persist();if(page==='chats'||page==='chat'&&index===i)refreshMessage()}
 }else if(msg.type==='text'&&typeof msg.text==='string'&&msg.text.length>0&&msg.text.length<=800){
  if(!wasRemoved(i,msg.id)&&!chats[i].some(row=>row[5]===msg.id)){
   chats[i].push([msg.text,time(),false,null,false,msg.id,MESH]);bump(i);
   const reading=page==='chat'&&index===i;
   if(!reading)unread[i]=(unread[i]||0)+1;
   await persist();tone('receive');notifyMessage(i,msg.text,false);
   if(reading||page==='chats')refreshMessage();else toast('Mesh · @'+p.user)
  }
  await meshPost(m,i,{type:'ack',id:msg.id})
 }
}
window.onMesh=(kind,id,value)=>{
 const m=mesh;if(!m||online)return;
 if(kind==='error'){meshStop();toast('Проверьте Bluetooth, Wi-Fi и разрешения Nearby');return}
 if(typeof id!=='string'||id.length<1||id.length>32)return;
 if(kind==='verify'){
  if(m.pending.size+m.peers.size>=MAX_NEIGHBOURS||!/^[a-zA-Z0-9]{3,12}$/.test(value)){meshNative('reject',id);return}
  m.pending.set(id,{code:value,until:Date.now()+45000});
  if(page!=='near')toast('Новое подключение. Сверьте код в «Рядом»')
 }else if(kind==='connected'){
  if(!m.verified.delete(id)||m.peers.size>=MAX_NEIGHBOURS)return;
  m.peers.add(id);m.pending.delete(id);
  for(const {data,own} of m.mail.values())if((own||m.relay)&&data.until>Date.now())meshNative('send',id,base64(bytes(JSON.stringify(data))));
 }else if(kind==='lost'){
  m.verified.delete(id);m.peers.delete(id);m.pending.delete(id);m.rate.delete(id)
 }else if(kind==='data'){
  if(!m.peers.has(id)||typeof value!=='string'||value.length>11000||m.waiting>=128)return;
  let rate=m.rate.get(id);
  if(!rate||rate.end<Date.now()){rate={end:Date.now()+10000,n:0};m.rate.set(id,rate)}
  if(++rate.n>96)return;
  m.waiting++;
  m.rx=m.rx.then(()=>meshRead(m,id,value)).catch(()=>{}).finally(()=>m.waiting--);
  return
 }
 m.last=Date.now();meshRefresh();
 if(page==='chat'&&$('.note'))$('.note').textContent=m.peers.size?'Mesh · соседей '+m.peers.size:'Mesh · ищем соседей'
};
function toggleRelay(){
 if(!mesh)return;
 mesh.relay=!mesh.relay;
 if(!mesh.relay)for(const [id,item] of mesh.mail)if(!item.own)mesh.mail.delete(id);
 meshRefresh()
}
function meshPanel(){
 if(!mesh)return `<h2>Сообщения по цепочке</h2><p>Откройте Mesh на всех телефонах. Сверьте коды с соседями. На промежуточных телефонах разрешите пересылку.</p>
 ${btn('meshStart','Запустить Google Nearby','big primary')}
 <p>Пишите уже знакомым контактам без интернета. Включите Bluetooth и Wi-Fi. Держите приложение открытым.</p>`;
 const rows=Array.from(mesh.pending,([id,peer])=>`<div class="meshCheck"><h3>Сверьте код с соседом</h3><strong>${esc(peer.code)}</strong>
 <div>${btn('meshNo:'+hex(bytes(id)),'Отклонить','big')}${btn('meshYes:'+hex(bytes(id)),'Совпадает','big primary')}</div></div>`).join('');
 return `<h2>${mesh.peers.size?'На связи · '+mesh.peers.size:'Ищем соседей…'}</h2>${rows}
 <p>${mesh.peers.size?'Выберите знакомый контакт. Две галочки означают, что сообщение получено.':'Поднесите телефоны ближе и проверьте, что у всех запущен Mesh.'}</p>
 ${btn('new','Написать контакту','big primary')}
 ${btn('relay',I('radio',20)+'Помогать с доставкой <b>'+(mesh.relay?'Вкл':'Выкл')+'</b>','meshRelay')}
 <small>Принято для пересылки · <span class="relayCount">${mesh.forwarded}</span></small>
 ${btn('meshStop','Остановить Mesh','big')}`
}
