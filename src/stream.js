// 60 ms mono packets fit in one negotiated BLE write. Control frames still use 20 bytes.
const HZ=16000,FRAME=960,MUTE_PING=2000;
function callPacket(c,m){
 if(c!==callState&&m.type!=='bye')return;
 const packet={...m,cid:c.cid};
 if(c.route===NET)internetSend(c.i,packet);
 else transmit(packet)
}
async function startStream(c){
 if(callState!==c||c.codec)return;
 nativeAudio(true,c.speaker);
 notifyCall('active',c.i,c.video);
 // Reuse the user-gesture-unlocked global AudioContext (never await resume() inside ws.onmessage!)
 const ac=c.ac=enableAudio();
 if(!ac||callState!==c)return;
 if(ac.state!=='running')ac.resume().catch(()=>{});
 // Keep a live muted HTMLAudioElement consuming c.local so Chromium/Android WebView always pumps mic audio into WebAudio
 try{
  const micEl=c.micEl=new Audio();
  micEl.muted=true;micEl.srcObject=c.local;micEl.play().catch(()=>{})
 }catch{}
 c.codec=new OpusScript(HZ,1,2048,{wasm:false});
 c.codec.setBitrate(c.route===BLE?8000:24000);
 c.codec.encoderCTL(4006,0);
 const outGain=c.playGain=ac.createGain();
 outGain.gain.value=1.6;
 outGain.connect(ac.destination);
 const src=c.source=ac.createMediaStreamSource(c.local);
 const proc=c.proc=ac.createScriptProcessor(2048,1,1);
 const pcm=new Int16Array(FRAME),raw=new Uint8Array(pcm.buffer);
 let used=0,pos=0,seq=0,txSeq=0,lastSent=0;
 function flush(){
  const data=c.codec.encode(raw,FRAME);
  c.txPackets++;used=0;lastSent=Date.now();
  if(c.route===NET)callPacket(c,{type:'opus',seq:++txSeq,data:base64(data)});
  else writeAudio(c,data,++seq).catch(()=>{})
 }
 c.txPackets=0;c.rxPackets=0;c.rxPeak=0;
 const ratio=ac.sampleRate/HZ;
 proc.onaudioprocess=e=>{
  e.outputBuffer.getChannelData(0).fill(0);
  if(callState!==c)return;
  const input=e.inputBuffer.getChannelData(0);
  if(c.muted){
   pos=used=0;
   if(Date.now()-lastSent>=MUTE_PING){pcm.fill(0);flush()}
   return;
  }
  const len=input.length;
  const step=Math.max(1,Math.floor(ratio));
  for(;pos<len;pos+=ratio){
   let sum=0,cnt=0;
   const start=Math.floor(pos);
   const end=Math.min(len,start+step);
   for(let j=start;j<end;j++){sum+=input[j];cnt++}
   const v=cnt?sum/cnt:input[start];
   pcm[used++]=Math.max(-32768,Math.min(32767,Math.round(v*32767)));
   if(used===FRAME)flush()
  }
  pos-=len;
 };
 src.connect(proc);proc.connect(ac.destination);
 if(c.video)c.frames=setInterval(()=>{
  const v=$('#local');
  if(c.hidden||c.sendingFrame||!v?.videoWidth||!ws?.ok||ws.bufferedAmount>64000)return;
  c.sendingFrame=true;
  try{
   const canvas=c.canvas??=document.createElement('canvas');
   const w=settings.video.width,h=Math.round(w*v.videoHeight/v.videoWidth);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   canvas.getContext('2d').drawImage(v,0,0,w,h);
   callPacket(c,{type:'frame',data:canvas.toDataURL('image/jpeg',settings.video.quality)})
  }finally{c.sendingFrame=false}
 },settings.video.interval);
 clearTimeout(c.timeout);c.since=Date.now();c.last=Date.now();tone('connect');render();
 c.watch=setInterval(()=>{
  if(c.ac&&c.ac.state!=='running')c.ac.resume().catch(()=>{});
  if(Date.now()-c.last>15000)endCall(true,'Нет звука от собеседника. Проверьте соединение.')
 },2500)
}
function stopStream(c){
 clearInterval(c.frames);clearInterval(c.watch);c.source?.disconnect();
 if(c.proc){c.proc.onaudioprocess=null;c.proc.disconnect()}
 if(c.micEl){try{c.micEl.pause();c.micEl.srcObject=null}catch{}c.micEl=null}
 c.playGain?.disconnect();
 c.ac=null;
 c.codec?.delete();c.codec=null
}
function playPacket(c,data){
 if(c!==callState||!c.codec||!c.ac||!data?.length||data.length>320)return;
 c.last=Date.now();
 const ac=c.ac;
 if(ac.state!=='running')ac.resume().catch(()=>{});
 try{
  const out=c.codec.decode(data);
  const pcm=new Int16Array(out.buffer,out.byteOffset,out.byteLength/2);
  let peak=0;
  for(let n=0;n<pcm.length;n++){const a=Math.abs(pcm[n]);if(a>peak)peak=a}
  c.rxPackets=(c.rxPackets||0)+1;
  if(peak>(c.rxPeak||0))c.rxPeak=peak;
  const ring=document.querySelector('.sound');
  if(ring)ring.classList.toggle('talking',peak>900);
  if(c.silent)return;
  const clip=ac.createBuffer(1,pcm.length,HZ),samples=clip.getChannelData(0);
  for(let n=0;n<pcm.length;n++)samples[n]=pcm[n]/32768;
  const now=ac.currentTime;
  if(!c.next||c.next<now-.02||c.next>now+.36)c.next=now+.06;
  const node=ac.createBufferSource();node.buffer=clip;node.connect(c.playGain||ac.destination);node.start(c.next);c.next+=clip.duration
 }catch{}
}
async function writeAudio(c,data,seq){
 const iv=random(12);new DataView(iv.buffer).setUint32(8,seq);
 const box=await subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(c.cid)},link.keys.send,data);
 const packet=new Uint8Array(13+box.byteLength);packet[0]=4;packet.set(iv,1);packet.set(new Uint8Array(box),13);
 if(c!==callState||!link)return;
 if(link.smallMTU){
  const batch=new Uint8Array(100);
  splitVoice(packet).forEach((part,i)=>batch.set(part,i*20));
  nativeCommand(BLE,'voice',base64(batch))
 }else nativeCommand(BLE,'send',base64(packet))
}
// Low byte of the sequence groups five fragments. AES-GCM still covers the full packet.
function splitVoice(packet){
 return Array.from({length:5},(_,i)=>{
  const part=new Uint8Array(20);
  part[0]=0xa0+i;part[1]=packet[12];part.set(packet.subarray(i*18,i*18+18),2);return part
 })
}
function joinVoice(l,part){
 const n=part[0]-0xa0;
 if(n===0)l.fragment={seq:part[1],next:0,data:new Uint8Array(90)};
 const f=l.fragment;
 if(!f||n!==f.next||part[1]!==f.seq){l.fragment=null;return}
 f.data.set(part.subarray(2),18*n);
 if(++f.next===5){l.fragment=null;return f.data.slice(0,89)}
}
async function readAudio(l,packet){
 const c=callState;if(c?.route!==BLE||!l.keys||packet.length!==89||packet[0]!==4)return;
 const iv=packet.slice(1,13),seq=new DataView(iv.buffer).getUint32(8);
 if(seq<=(c.rx||0))return;
 const data=await subtle.decrypt({name:'AES-GCM',iv,additionalData:bytes(c.cid)},l.keys.receive,packet.slice(13));
 if(seq>(c.rx||0)){c.rx=seq;playPacket(c,new Uint8Array(data))}
}
