import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const code=['crypto','mesh','remove'].map(f=>fs.readFileSync('src/'+f+'.js','utf8')).join('\n');
const make=new Function('window',`
const hex=v=>Array.from(new Uint8Array(v),n=>n.toString(16).padStart(2,'0')).join('');
const people=[],chats=[],unread={},session={},via='Mesh',online=false,page='chats',index=0;
const enabled=()=>true,$=()=>null,bump=()=>{},refreshMessage=()=>{},toast=()=>{},tone=()=>{},time=()=>'10:00',notifyMessage=()=>{};
let account;
${code}
persist=async()=>{};
return {window,people,chats,start:meshStart,stop:meshStop,connect:meshDecide,relay:toggleRelay,init:async()=>account=await identity(),state:()=>mesh,send:(i,body)=>meshPost(mesh,i,body)}
`);
test('Nearby A → B → C needs relay opt-in, protects text, delivers receipts and suppresses duplicates',async t=>{
 const nodes=[],wire=[];
 for(let n=0;n<3;n++){
  const client=make({Mesh:{command(cmd,id,value){
   if(cmd==='send'){
    wire.push([n,id,value]);
    nodes[Number(id)].window.onMesh('data',String(n),value)
   }
  }}});
  nodes.push(client);t.after(client.stop)
 }
 const ids=await Promise.all(nodes.map(n=>n.init()));
 for(const n of nodes){
  n.people.push(...ids.map((k,i)=>({pub:k.pub,user:'u'+i})));
  n.chats.push([],[],[]);await n.start()
 }
 function connect(i,j){
  const n=nodes[i],id=String(j);
  n.window.onMesh('verify',id,'1234');
  n.connect(id,true);n.window.onMesh('connected',id,'')
 }
 async function drain(){for(let i=0;i<8;i++)await Promise.all(nodes.map(n=>n.state().rx))}
 const [a,b,c]=nodes;
 connect(0,1);connect(1,0);connect(1,2);connect(2,1);
 const id='x'.repeat(24),text='Секретный текст';
 await a.send(2,{type:'text',id,text});await drain();
 assert.equal(c.chats[0].length,0);
 b.relay();
 a.chats[2].push([text,'',true,null,true,id,'Mesh']);
 await a.send(2,{type:'text',id,text});await drain();
 assert.equal(c.chats[0][0][0],text);
 assert.equal(a.chats[2][0][4],false);
 assert.equal(b.chats.flat().length,0);
 for(const [, ,data] of wire)assert.ok(!Buffer.from(data,'base64').toString().includes(text));
 const first=wire.find(([n,to])=>n===1&&to==='2')[2];
 c.window.onMesh('data','1',first);await drain();
 assert.equal(c.chats[0].length,1);
 b.relay();assert.equal(b.state().mail.size,0)
});
