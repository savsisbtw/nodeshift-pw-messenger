import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=name=>fs.readFileSync('src/'+name+'.js','utf8');
test('only the author can recall an incoming row, including when recall arrives first',async()=>{
 const id='a'.repeat(24),mine='b'.repeat(24),later='c'.repeat(24);
 const rows=[['hi',0,false,null,false,id],['mine',0,true,null,false,mine]];
 const sent=[];
 const {readRemoval,wasRemoved}=new Function('chats','sent',`
  const unread={},MESH='mesh',NET='net',online=true,people=[{net:true}],page='me';
  const persist=async()=>{},internetSend=(i,m)=>sent.push(m);
  ${source('remove')}
  return {readRemoval,wasRemoved}
 `)([rows],sent);
 for(const key of [id,id,mine,later])await readRemoval(0,{type:'retract',id:key},'net');
 assert.equal(rows.length,1);assert.equal(rows[0][5],mine);
 assert.ok(wasRemoved(0,later));assert.ok(wasRemoved(0,id));assert.equal(sent.at(-1).type,'retracted')
});
test('video notes reject unsafe URLs, excessive durations and large payloads',()=>{
 const valid=new Function(source('link').split('\n').find(l=>l.startsWith('const allowedPhoto'))+'\n'+source('clips')+'\nreturn allowedClip')();
 const good={src:'data:video/mp4;base64,AAAA',duration:3};
 assert.ok(valid(good));
 for(const patch of [{duration:90},{src:'https://example.com'},{poster:'" onload="bad'},{src:good.src+'A'.repeat(700000)}])assert.ok(!valid({...good,...patch}))
});

