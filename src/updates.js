const BUILD=12,VERSION='0.5.1';
const featureList=['messages','search','contacts','audio','video','photos','clips','profile','ble','wifi','mesh','feedback'];
const defaults={build:BUILD,version:VERSION,revision:0,features:{},messageLimit:800,video:{width:280,quality:.46,interval:160},intro:'Пишите и звоните через интернет. Если вы рядом, общайтесь напрямую по Bluetooth или Wi-Fi.',hint:'Введите имя друга после @. Код для знакомства не нужен.',notice:'',notes:['Видеокружки до 12 секунд и смена камеры','Удаление сообщений у себя и у обоих','Google Nearby для связи с соседями','Mesh для передачи зашифрованных сообщений через другие телефоны','Голос по Bluetooth и экономия заряда']};
const enabled=name=>settings.features[name]!==false;
function validateSettings(raw){
 const value={...defaults,features:{},video:{...defaults.video}};
 const number=(n,min,max,base)=>Number.isInteger(n)&&n>=min&&n<=max?n:base;
 for(const name of featureList)value.features[name]=raw?.features?.[name]!==false;
 for(const name of ['intro','hint','notice'])if(typeof raw?.[name]==='string')value[name]=raw[name].slice(0,200);
 if(Array.isArray(raw?.notes))value.notes=raw.notes.filter(x=>typeof x==='string').slice(0,6).map(x=>x.slice(0,160));
 value.revision=number(raw?.revision,0,1e8,0);
 value.build=number(raw?.build,1,1e8,BUILD);
 if(typeof raw?.version==='string'&&/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(raw.version))value.version=raw.version;
 value.messageLimit=number(raw?.messageLimit,100,800,800);
 value.video.width=number(raw?.video?.width,160,480,280);
 value.video.interval=number(raw?.video?.interval,120,500,160);
 const q=raw?.video?.quality;if(Number.isFinite(q)&&q>=.25&&q<=.75)value.video.quality=q;
 return value
}
let settings=defaults;
try{settings=validateSettings(JSON.parse(localStorage.getItem('ns-client')))}catch{}
const unavailable=()=>toast('Эта функция временно недоступна');
function ratingSheet(){
 sheet('Как вам обновление?',`<p>nodeshift.pw · ${VERSION}</p><div class="stars">${[1,2,3,4,5].map(n=>btn('rate:'+n,n,'round','Оценка '+n+' из 5')).join('')}</div><div class="scale"><small>Не нравится</small><small>Отлично</small></div><p>На сервер отправится только оценка версии с привязкой к аккаунту.</p>`)
}
function releaseSheet(){
 const newer=settings.build>BUILD;
 const notes=settings.build>=BUILD?settings.notes:defaults.notes;
 sheet(newer?'Доступна версия '+settings.version:'Что нового',`<p>На устройстве · ${VERSION}</p><ul>${notes.map(s=>'<li>'+esc(s)+'</li>').join('')}</ul>${newer?btn('download','Перейти на nodeshift.pw','big primary'):''}${enabled('feedback')?btn('review','Оценить обновление','big'):''}${btn('checkUpdate','Проверить обновления','big')}`)
}
async function refreshSettings(manual=false){
 if(!online){if(manual)toast('Для проверки включите интернет');return}
 try{
  const fresh=validateSettings(await api('client',{build:BUILD}));
  if(!online)return;
  settings=fresh;
  try{localStorage.setItem('ns-client',JSON.stringify(settings))}catch{}
  const note=$('.serviceNote');if(note){note.textContent=settings.notice;note.hidden=!settings.notice}
  if(manual){releaseSheet();if(settings.build<=BUILD)toast('Установлена последняя версия');return}
  if(callState||$('.shade')||page!=='chats')return;
  if(settings.build>BUILD&&preferences.offered!==settings.build){
   preferences.offered=settings.build;persist();releaseSheet()
  }else if(preferences.review&&enabled('feedback')){
   preferences.review=false;persist();ratingSheet()
  }
 }catch{if(manual)toast('Не удалось проверить версию. Попробуйте позже.')}
}
function enterMessenger(upgrading=false){
 if(!session){online=false;go('join',true);return}
 if((preferences.build&&preferences.build<BUILD)||(!preferences.build&&upgrading))preferences.review=true;
 preferences.build=BUILD;
 persist();go('chats',true);
 if(online){connectNet();refreshSettings()}
 if(!preferences.notified){preferences.notified=true;persist();askNotifications()}
}
setInterval(()=>{if(online&&session&&!document.hidden)refreshSettings()},300000);
