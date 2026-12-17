// Leave room for both base64 layers, the poster and envelope on the relay.
const CLIP_BYTES=465000,CLIP_SECONDS=12,CLIP_FPS=15,CLIP_SIDE=288;
let recording;
function allowedClip(c){
 return !!c&&Number.isInteger(c.duration)&&c.duration>0&&c.duration<=CLIP_SECONDS&&
  typeof c.src==='string'&&c.src.length<=CLIP_BYTES*4/3+32&&/^data:video\/(?:mp4|webm);base64,[A-Za-z0-9+/]+={0,2}$/.test(c.src)&&
  (c.poster==null||allowedPhoto(c.poster)&&c.poster.length<=20000)
}
function clipBubble(c,n){
 const poster=c.poster?`<img alt="" width="168" height="168" src="${c.poster}">`:'';
 return btn('playClip:'+n,poster+I('play',26)+`<span>0:${String(c.duration).padStart(2,'0')}</span>`,'clipBubble','Воспроизвести видеокружок')
}
function clipVideo(c){
 return `<video playsinline controls class="clipView" src="${c.src}" autoplay></video>`
}
function releaseClip(r){
 clearInterval(r.timer);clearInterval(r.paint);clearTimeout(r.deadline);
 if(r.recorder?.state==='recording')r.recorder.stop();
 for(const stream of [r.stream,r.output])stream?.getTracks().forEach(t=>t.stop());
 if(r.video)r.video.srcObject=null
}
function cancelClip(){
 const r=recording;recording=null;if(r)releaseClip(r)
}
function clipError(r,msg){
 if(r===recording){closeModal();toast(msg)}
}
function drawClip(r){
 const v=r.video,w=v.videoWidth,h=v.videoHeight,s=Math.min(w,h);
 if(s&&v.readyState>=2)r.ctx.drawImage(v,(w-s)/2,(h-s)/2,s,s,0,0,CLIP_SIDE,CLIP_SIDE)
}
async function clipCamera(r,first=false){
 if(r.busy||r.done)return;
 r.busy=true;
 const prior=r.facing,next=first?'user':prior==='user'?'environment':'user';
 if(!first)r.stream.getVideoTracks().forEach(t=>{r.stream.removeTrack(t);t.stop()});
 try{
  for(const side of first?[next]:[next,prior]){
   let source;
   try{
    source=await navigator.mediaDevices.getUserMedia({video:{facingMode:side===next&&!first?{exact:side}:{ideal:side},width:{ideal:480},height:{ideal:480},frameRate:{ideal:CLIP_FPS}},audio:first});
    if(r!==recording||r.done){source.getTracks().forEach(t=>t.stop());return}
    if(first)r.stream=source;else r.stream.addTrack(source.getVideoTracks()[0]);
    r.facing=source.getVideoTracks()[0].getSettings().facingMode||side;
    r.video.srcObject=r.stream;await r.video.play();
    if(r!==recording||r.done)return;
    if(side!==next)toast('Вторая камера недоступна');
    r.canvas.classList.toggle('mirror',r.facing==='user');
    drawClip(r);$('.clipStart').disabled=false;
    return
   }catch{source?.getTracks().forEach(t=>t.stop());if(r!==recording||r.done)return}
  }
  clipError(r,'Проверьте доступ к камере и микрофону')
 }finally{r.busy=false}
}
function openClip(){
 if(!enabled('clips')||!enabled('messages'))return unavailable();
 if(mesh||!online&&(link?.via!==WIFI||link.i!==index))return toast('Для кружка нужен интернет или Wi-Fi');
 if(people[index].blocked)return toast('Контакт заблокирован');
 if(!window.MediaRecorder||!navigator.mediaDevices||!HTMLCanvasElement.prototype.captureStream)return toast('Запись видео на устройстве недоступна');
 const mimeType=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mimeType)return toast('Устройство не поддерживает запись видео');
 sheet('Видеокружок',`<canvas class="clipView" width="${CLIP_SIDE}" height="${CLIP_SIDE}"></canvas><p class="clipClock">Со звуком · до ${CLIP_SECONDS} секунд</p><div class="clipActions">${ic('clipFlip','switch-camera','Сменить камеру')}${btn('clipStart','Начать запись','big primary clipStart')}</div>`);
 const canvas=$('.clipView'),video=document.createElement('video');
 video.muted=true;video.playsInline=true;video.autoplay=true;
 $('.clipStart').disabled=true;
 const r=recording={canvas,video,i:index,mimeType,ctx:canvas.getContext('2d',{alpha:false})};
 r.paint=setInterval(()=>drawClip(r),1000/CLIP_FPS);
 return clipCamera(r,true)
}
function finishClip(r){
 if(r.done)return;
 r.done=true;r.duration=Math.max(1,Math.min(CLIP_SECONDS,Math.ceil((performance.now()-r.started)/1000)));
 releaseClip(r)
}
function startClip(r){
 if(r.recorder||!r.stream||r.busy)return;
 const parts=[];
 try{
  r.output=r.canvas.captureStream(CLIP_FPS);
  r.output.addTrack(r.stream.getAudioTracks()[0]);
  const rec=r.recorder=new MediaRecorder(r.output,{mimeType:r.mimeType,videoBitsPerSecond:230000,audioBitsPerSecond:32000});
  rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
  rec.onerror=()=>clipError(r,'Запись прервалась');
  rec.onstop=()=>{
   if(r!==recording)return;
   const blob=new Blob(parts,{type:rec.mimeType.split(';')[0]});
   if(!blob.size||blob.size>CLIP_BYTES)return clipError(r,'Запишите более короткий кружок');
   const reader=new FileReader();
   reader.onerror=()=>clipError(r,'Не удалось сохранить запись');
   reader.onload=()=>{
    if(recording!==r)return;
    const c={src:reader.result,duration:r.duration};
    const poster=r.canvas.toDataURL('image/jpeg',.45);if(poster.length<20000)c.poster=poster;
    if(!allowedClip(c))return clipError(r,'Проверьте формат записи');
    sheet('Отправить кружок?',clipVideo(c)+`<div class="clipActions">${ic('circle','rotate-ccw','Перезаписать')}${btn('clipSend',I('send-horizontal')+'Отправить','big primary')}</div>`);
    recording={clip:c,i:r.i}
   };
   reader.readAsDataURL(blob)
  };
  rec.start();r.started=performance.now();
  const b=$('.clipStart');b.dataset.act='clipStop';b.innerHTML=I('circle-stop')+'Стоп';
  const tick=()=>{$('.clipClock').textContent='Идёт запись · '+Math.ceil(Math.max(0,CLIP_SECONDS-(performance.now()-r.started)/1000))+' с'};
  tick();r.timer=setInterval(tick,250);r.deadline=setTimeout(()=>finishClip(r),CLIP_SECONDS*1000)
 }catch{clipError(r,'Не удалось начать запись')}
}
async function clipAction(a){
 const r=recording;if(!r||r.i!==index||r.done)return;
 if(a==='clipFlip')return clipCamera(r);
 if(a==='clipStart')return startClip(r);
 if(a==='clipStop')return finishClip(r);
 if(a==='clipSend'&&r.clip){
  closeModal();
  if(!enabled('clips')||!enabled('messages'))return unavailable();
  return sendMessage('Видеокружок',null,r.clip)
 }
}

