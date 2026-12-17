const $=q=>document.querySelector(q),root=$('.phone');
let me,account,people=[],chats=[],order=[],calls=[],saved=[],unread={},sounds=true;

const CHAT_BATCH=60;
let shown=CHAT_BATCH;
let page='join',index,draft,via=WIFI,stack=[];
const pages={auth:authScreen,join,chats:chatsPage,contacts,new:contacts,near:nearby,me:()=>profile(true),person:()=>profile(),edit:editor,calls:callsPage,chat,call:callView};
function render(){
 cancelClip();selection=null;
 root.innerHTML=`<div class="screen ${page}">${pages[page]()}</div>`;
 if(page==='chat')$('.thread').scrollTop=$('.thread').scrollHeight;
 if(page==='call')attachMedia();if(ws?.ok)$('.mode')?.classList.add('up')
}
function go(route,reset=false){
 if(!session&&!['join','auth'].includes(route))return;
 const prev=page;
 if(reset)stack=[];
 else stack.push({page,index});
 const [name,n]=route.split(':');
 page=name;index=Number(n);
 if(page==='edit')draft={...me};
 if(page==='chat'){shown=CHAT_BATCH;if(unread[index]){delete unread[index];persist()}}
 render();
 if(prev!==page)root.firstElementChild.classList.add(reset?'switching':'forward')
}
function backAction(){
 if(page==='auth'&&!$('.shade'))return cancelAuth();
 if($('.shade'))return closeModal();
 if(callState)return endCall();
 if(!session)return;
 const prior=stack.pop()||{page:'chats'};
 page=prior.page;index=prior.index;render();root.firstElementChild.classList.add('reverse')
}
window.backAction=backAction;
function historyRows(){
 const rows=chats[index],start=Math.max(0,rows.length-shown);
 const earlier=start?btn('earlier','Показать предыдущие','loadOlder'):'';
 return earlier+deletionStatus()+rows.slice(start).map((row,n)=>bubble(row,n+start)).join('')
}
function earlierMessages(){
 const thread=$('.thread'),height=thread.scrollHeight,top=thread.scrollTop;
 shown+=CHAT_BATCH;
 $('.history').innerHTML=historyRows();
 thread.scrollTop=top+thread.scrollHeight-height
}
function refreshMessage(){
 if(page==='chat'){
  const thread=$('.thread'),nearEnd=thread.scrollHeight-thread.scrollTop-thread.clientHeight<64;
  const previous=thread.scrollTop;
  $('.history').innerHTML=historyRows();
  thread.scrollTop=nearEnd?thread.scrollHeight:previous
 }else if(page==='chats')render()
}
function toast(text){
 $('.toast')?.remove();
 const node=document.createElement('div');node.textContent=text;node.className='toast';node.setAttribute('role','status');
 document.body.append(node);requestAnimationFrame(()=>requestAnimationFrame(()=>node.classList.add('show')));
 setTimeout(()=>node.classList.remove('show'),2800);setTimeout(()=>node.remove(),3100)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recording?.stream)closeModal()});
function closeModal(){cancelClip();selection=null;$('.shade')?.remove();$('.screen')?.removeAttribute('inert')}
function sheet(title,body){
 closeModal();$('.screen').setAttribute('inert','');
 root.insertAdjacentHTML('beforeend',`<div class="shade"><section class="sheet" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2>${body}${btn('close','Закрыть','big')}</section></div>`);
 $('.sheet input,.sheet button').focus({preventScroll:true})
}
function upload(a){
 const file=document.createElement('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';
 const target=index;
 file.onchange=async()=>{
  if(!file.files[0])return;
  const url=URL.createObjectURL(file.files[0]);
  try{
   const img=new Image();img.src=url;await img.decode();
   const c=document.createElement('canvas'),ratio=Math.min(1,(a==='avatar'?360:920)/Math.max(img.width,img.height));
   c.width=img.width*ratio;c.height=img.height*ratio;c.getContext('2d').drawImage(img,0,0,c.width,c.height);
   let data;
   for(const q of [.81,.65,.48,.3]){data=c.toDataURL('image/jpeg',q);if(allowedPhoto(data))break}
   if(!allowedPhoto(data))return toast('Выберите фото меньшего размера');
   if(a==='attach'){
    if(page==='chat'&&target===index)await sendMessage('Фото',data)
   }else if(page==='edit'){
    Object.assign(draft,Object.fromEntries(new FormData($('.editor'))),{[a==='avatar'?'pic':'cover']:data});render()
   }
  }catch{toast('Не удалось открыть фото')}finally{URL.revokeObjectURL(url)}
 };file.click()
}
async function act(route){
 const [a,arg]=route.split(':'),i=Number(arg);
 if(a.startsWith('clip'))return clipAction(a);
 const chosen=selection;
 closeModal();
 const gate={attach:'photos',avatar:'photos',banner:'photos',edit:'profile',contacts:'contacts',save:'contacts',review:'feedback',rate:'feedback'};
 if(gate[a]&&!enabled(gate[a]))return unavailable();
 if((a==='host'||a==='joinCode')&&!enabled(via===BLE?'ble':'wifi'))return unavailable();
 if(tabs.some(t=>t[0]===a))return go(a,true);
 switch(a){
  case 'circle':return openClip();
  case 'playClip':{
   const c=chats[index]?.[i]?.[7];if(allowedClip(c))sheet('Видеокружок',clipVideo(c));return
  }
  case 'messageMenu':return messageMenu(i);
  case 'removeHere':case 'removeBoth':selection=chosen;return removeSelected(a==='removeBoth');
  case 'recall':
   sheet('Удалить у обоих?','<p>Запрос придёт на устройство собеседника при подключении. Сохранённые копии останутся.</p>'+btn('removeBoth','Удалить у обоих','big miss'));
   selection=chosen;return;
  case 'copyText':
   if(!chosen)return;
   try{await navigator.clipboard.writeText(chosen.row[0]);toast('Скопировано')}catch{sheet('Сообщение','<p class="selectable">'+esc(chosen.row[0])+'</p>')}return;
  case 'clearChat':case 'forget':{
   const forget=a==='forget';
   return sheet(forget?'Удалить контакт и чат?':'Удалить чат?',`<p>Для @${esc(people[i].user)} ${forget?'удалятся контакт, журнал звонков и переписка':'удалится переписка'} только на этом устройстве. У собеседника сообщения останутся.</p>`+btn((forget?'forgetNow:':'clearNow:')+i,'Удалить у меня','big miss'))
  }
  case 'clearNow':case 'forgetNow':return clearConversation(i,a==='forgetNow');
  case 'register':return startAuth('register');
  case 'guide':return sheet('Как пользоваться','<h3>1. Найдите друга</h3><p>В «Поиске» введите его имя после @. Нажмите на своё имя, чтобы скопировать его и отправить другу.</p><h3>2. Напишите или позвоните</h3><p>Откройте профиль друга. Выберите сообщение, звонок или видео. Чтобы принимать звонки, держите приложение открытым.</p><h3>3. Запишите кружок</h3><p>В чате нажмите камеру рядом с полем ввода. Камеру можно переключить во время записи. Проверьте видео и нажмите «Отправить». Для удаления откройте меню «…» на сообщении.</p><h3>4. Если пропала сеть</h3><p>В «Чатах» нажмите «Интернет». На двух телефонах выберите Bluetooth или общую сеть Wi-Fi. Один создаёт код, второй его вводит. Сверьте символы. Чтобы вернуться в интернет, нажмите «Рядом» вверху.</p>');
  case 'updates':return releaseSheet();
  case 'checkUpdate':return refreshSettings(true);
  case 'download':return openExternal('https://nodeshift.pw/');
  case 'review':return ratingSheet();
  case 'rate':
   if(!online)return toast('Для отправки оценки включите интернет');
   await api('rating',{build:BUILD,score:i});return toast('Спасибо за оценку!');
  case 'auth':return startAuth();
  case 'cancelAuth':return cancelAuth();
  case 'refresh':return captchaImage();
  case 'poll':return checkLogin();
  case 'docs':return sheet('nodeshift.pw',legal+btn('support','Поддержка NodeShift','big'));
  case 'support':return openExternal('https://nodeshift.space/');
  case 'mode':return toggleMode();
  case 'notifications':askNotifications();return toast('Уведомления доступны, пока приложение активно');
  case 'erase':return sheet('Удалить данные?','<p>Профиль, ключи и история мессенджера будут удалены без возможности восстановления. Аккаунт Google и NodeShift останется.</p>'+btn('deleteNow','Удалить навсегда','big miss'));
  case 'deleteNow':
   meshStop();stopNet();
   try{await api('delete')}catch(e){if(online)connectNet();throw e}
   disconnect();await persistence;
   if(keyId)await deviceSecret(keyId,'delete');
   {const req=indexedDB.deleteDatabase('nodeshift-messenger');req.onsuccess=()=>location.reload();req.onerror=()=>toast('Не удалось очистить данные')}return;
  case 'block':await api('block',{pub:people[i].pub,block:!people[i].blocked});people[i].blocked=!people[i].blocked;persist();return render();
  case 'back':return backAction();
  case 'earlier':return earlierMessages();
  case 'close':return;
  case 'sounds':sounds=!sounds;tone('receive');persist();return render();
  case 'logout':return sheet('Выйти из аккаунта?','<p>Чаты останутся на этом устройстве. Для повторного входа понадобится тот же аккаунт Google.</p>'+btn('signout','Выйти','big'));
  case 'signout':
   meshStop();stopNet();
   try{await api('logout')}catch(e){if(e.status!==401){if(online)connectNet();throw e}}
   disconnect();session=null;online=false;await persist();location.reload();return;
  case 'via':meshStop();via=arg;return render();
  case 'meshStart':return meshStart();
  case 'meshStop':return meshStop();
  case 'meshYes':case 'meshNo':{
   const id=Array.from(mesh?.pending.keys()||[]).find(id=>hex(bytes(id))===arg);
   if(id)meshDecide(id,a==='meshYes');return
  }
  case 'relay':
   if(!mesh||!mesh.relay)return sheet('Помочь с доставкой?','<p>Телефон пересылает зашифрованные пакеты между соседями. Содержимое скрыто. В памяти до 64 пакетов на срок до 5 минут. Возможен дополнительный расход батареи.</p>'+btn('allowRelay','Разрешить до отключения','big primary'));
   return toggleRelay();
  case 'allowRelay':return toggleRelay();
  case 'meshHelp':return sheet('Как работает Mesh','<p>Сначала добавьте друг друга через поиск или прямое подключение. Запустите Mesh на всех телефонах и сверьте коды соседей.</p><p>Чтобы сообщение прошло через третий телефон, его владелец должен включить пересылку. До четырёх переходов и пяти минут на доставку. Если нет двух галочек, получатель ещё не подтвердил доставку.</p><p>Здесь доступны только текстовые сообщения. Для голосового звонка выберите Bluetooth или Wi-Fi.</p>');
  case 'host':return pair(via,'host',String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000));
  case 'joinCode':return sheet('Код подключения',`<form class="code"><label>${via}<span class="field"><input name="code" placeholder="6 цифр" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></span></label>${saveBtn('Подключиться')}</form>`);
  case 'confirm':return confirmPair();
  case 'stop':return disconnect();
  case 'privacy':return sheet('Защита сообщений','<p>Чаты и сессия зашифрованы на этом устройстве и открываются автоматически. Защитите экран телефона кодом. В интернете связь имени и ключа подтверждает сервер.</p><p>Перед обменом сверяйте символы на обоих телефонах. Ник можно повторить. Для контактов используется ключ устройства.</p><p>Экспериментальная версия без независимого аудита. Не передавайте чувствительные данные.</p>');
  case 'help':if(!online&&via===MESH)return act('meshHelp');if(online)return sheet('Поиск','<p>Введите точное имя из профиля собеседника. Подтверждение кодом не требуется.</p>');return sheet('Подключение','<p>Выберите одинаковый способ связи на двух телефонах. На первом создайте код и введите его на втором.</p><p>Разрешите доступ к устройствам поблизости или к локальной сети. Сверьте символы и нажмите «Совпадают» на обоих экранах.</p><p>Держите приложение открытым. Поддерживается одно соединение.</p>');
  case 'save':if(saved.includes(i))return sheet('Убрать контакт?',btn('remove:'+i,'Убрать из контактов','big miss'));
   saved.push(i);persist();tone('connect');return render();
  case 'remove':saved=saved.filter(n=>n!==i);persist();return render();
  case 'avatar':case 'banner':case 'attach':return upload(a);
  case 'photo':return sheet('Фото',`<img alt="Фото" src="${chats[index][i][3]}" style="width:100%">`);
  case 'audio':case 'video':return dial(i,a==='video');
  case 'end':return endCall();
  case 'accept':return acceptCall();
  case 'camera':case 'mute':case 'speaker':return toggleMedia(a);
  case 'flip':return flipCamera();
  case 'copyHandle':
   try{await navigator.clipboard.writeText('@'+me.user)}catch{return sheet('Моё имя','<p class="selectable">@'+esc(me.user)+'</p><p>Удерживайте имя, чтобы скопировать.</p>')}
   return toast('Скопировано: @'+me.user);
  default:if(Object.hasOwn(pages,a))go(route)
 }
}
root.oncontextmenu=e=>{
 const b=e.target.closest('[data-row]');if(!b)return;
 e.preventDefault();messageMenu(Number(b.dataset.row))
};
root.onclick=e=>{
 const b=e.target.closest('[data-act]');
 if(e.target.classList.contains('shade'))return closeModal();
 if(b)act(b.dataset.act).catch(e=>toast(e.message))
};
root.oninput=e=>{
 if(e.target.type!=='search')return;
 const query=e.target.value.trim().toLowerCase().replace(/^@/,'');let count=0;
 root.querySelectorAll('.find').forEach(el=>{
  el.hidden=!el.dataset.q.toLowerCase().includes(query);if(!el.hidden)count++
 });
 $('.empty').hidden=count>0
};
root.onsubmit=async e=>{
 e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));
 if(form.classList.contains('lookup'))return findUser(data.user);
 if(form.classList.contains('authorize'))return beginLogin(data);
 if(form.classList.contains('code'))return pair(via,'join',data.code);
 if(page==='chat'){
  if(!enabled('messages'))return unavailable();
  const input=$('.compose input'),txt=input.value.trim();
  if(txt){input.value='';input.focus();await sendMessage(txt)}
  return
 }
 const error=form.querySelector('[role=alert]');
 let user=data.user?.trim().replace(/^@/,'');
 if(user!==undefined&&!/^[\p{L}\d_]{1,24}$/u.test(user)){error.textContent='Используйте буквы, цифры и знак _';return}
 const submit=form.querySelector('.big');submit.disabled=true;
 try{
  if(page==='edit'){
   if(session&&me.user!==user){user=user.toLowerCase();try{await api('rename',{alias:user})}catch(e){error.textContent=e.message;return}}
   me={...draft,name:data.name.trim()||user,user,bio:data.bio.trim()};
   await persist();shareProfile(link);syncPortraits();go('me',true);toast('Изменения сохранены');return
  }
  if(!locked?.salt)return;
  const previous=await vaultKey(data.pass,locked.salt);
  const state=await decrypt(previous,locked.data);
  await restoreVault(state,previous);
 }catch{error.textContent=locked?'Неверный пароль или данные недоступны':'Не удалось сохранить профиль. Проверьте доступ к хранилищу.'}
 finally{submit.disabled=false}
};
document.onkeydown=e=>{if(e.key==='Escape')backAction()};
async function restoreVault(state,previous){
 ({identity:account,me,saved,people,chats,order,unread,calls,sounds,session,online=false,binding,preferences={}}=state);
 key=previous;salt=locked.salt;keyId=locked.keyId;
 if(!keyId&&(window.Native?.vault||window.webkit?.messageHandlers?.system)){
  await prepareKey();salt=undefined;
  await persist();await keyIO('del')
 }else if(!keyId&&salt)await keyIO('set',key);
 enterMessenger(true)
}
vaultIO().then(async v=>{
 locked=v;
 if(locked){
  const previous=v.keyId?await deviceKey(v.keyId,'read'):await keyIO('get');
  if(previous)return restoreVault(await decrypt(previous,v.data),previous);
  if(!v.salt)throw Error('Missing local key')
 }
 render()
}).catch(()=>{root.innerText='Не удалось открыть чаты. Разблокируйте устройство и откройте приложение снова. Не удаляйте данные.'});

