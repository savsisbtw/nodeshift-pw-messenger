// Conversation indices stay stable because native notification actions carry them.
const MAX_REMOVED=2048;
function wasRemoved(i,id){return !!people[i]?.removed?.includes(id)}
function rememberRemoved(i,id){
 if(!id||wasRemoved(i,id))return;
 const ids=people[i].removed??=[];
 ids.push(id);if(ids.length>MAX_REMOVED)ids.splice(0,ids.length-MAX_REMOVED)
}
function removeRow(i,n){
 const row=chats[i][n];
 if(!row)return;
 rememberRemoved(i,row[5]);chats[i].splice(n,1);
 if(!row[2]&&unread[i]&&n>=chats[i].length+1-unread[i])unread[i]--;
 if(!chats[i].length){order=order.filter(x=>x!==i);delete unread[i]}
 if(page==='chat'&&index===i||page==='chats')refreshMessage()
}
let selection;
function messageMenu(n){
 const row=chats[index]?.[n];if(!row)return;

 const canRecall=row[2]&&row[5]&&(row[6]===MESH?!!mesh:(online&&people[index].net||link?.i===index));
 const label=row[7]?'Видеокружок':row[3]?'Фотография':'Сообщение';
 sheet(label,`<p class="excerpt">${esc(row[0].slice(0,120))}</p>`+
 (!row[3]&&!row[7]?line('copyText','copy','Скопировать'):'')+
 line('removeHere','trash-2','Удалить у меня')+
 (canRecall?line('recall','trash-2','Удалить у обоих'):''));
 selection={i:index,row}
}
function sendRemoval(i,msg,route){
 if(route===MESH){
  if(mesh)return meshPost(mesh,i,msg);
 }else if(route===NET){
  if(online&&people[i]?.net)internetSend(i,msg,true)
 }else if(link?.i===i)transmit(msg)
}
function retryRemovals(i,route){
 for(const r of people[i]?.removals||[]){
  if(r.route===route)sendRemoval(i,{type:'retract',id:r.id},route)
 }
}
async function removeSelected(both){
 const {i,row}=selection||{};
 if(!row||index!==i||page!=='chat')return;
 const n=chats[i].indexOf(row);if(n<0)return;
 const id=row[5];let request;
 if(both){
  if(!row[2]||!id)return;
  const route=row[6]===MESH?MESH:online?NET:link?.via;
  if(!route||route===MESH&&!mesh)return toast('Подключитесь к прежней сети');
  const pending=people[i].removals??=[];
  if(pending.length>=100)return toast('Слишком много неподтверждённых удалений');
  pending.push({id,route});
  if(route===MESH)dropMeshLetter(id);
  request={type:'retract',id,route}
 }
 removeRow(i,n);selection=null;await persist();
 if(request)await sendRemoval(i,{type:'retract',id},request.route);
 if(!both)toast('Удалено у вас')
}
async function readRemoval(i,msg,route){
 if(typeof msg.id!=='string'||msg.id.length!==24)return;
 if(msg.type==='retract'){
  const n=chats[i].findIndex(x=>!x[2]&&x[5]===msg.id);
  if(n>=0){
   if(page==='chat'&&i===index&&typeof document!=='undefined'&&(selection?.row===chats[i][n]||$('.sheet video,.sheet img')))closeModal();
   removeRow(i,n)
  }
  else rememberRemoved(i,msg.id);
  await persist();
  await sendRemoval(i,{type:'retracted',id:msg.id},route)
 }else if(msg.type==='retracted'){
  const pending=people[i].removals;
  const n=pending?.findIndex(x=>x.id===msg.id&&x.route===route);
  if(n>=0){
   pending.splice(n,1);await persist();
   if(page==='chat'&&index===i){refreshMessage();toast('Удалено у обоих')}
  }
 }
}
function deletionStatus(){
 const pending=people[index]?.removals?.length;
 return pending?`<p class="delivery">Ждём подтверждения удаления · ${pending}</p>`:''
}
async function clearConversation(i,forget){
 if(!people[i])return;
 for(const row of chats[i]){rememberRemoved(i,row[5]);if(row[6]===MESH)dropMeshLetter(row[5])}
 chats[i]=[];order=order.filter(n=>n!==i);delete unread[i];
 if(forget){
  if(i===link?.i)disconnect();
  if(mesh)meshStop();
  const pub=people[i].pub;
  saved=saved.filter(n=>n!==i);calls=calls.filter(c=>c[0]!==i);
  people[i]={forgotten:true};portraitSent.delete(pub);pairKeys.delete(pub)
 }
 selection=null;await persist();go('chats',true);toast(forget?'Контакт и чат удалены':'Чат удалён у вас')
}
