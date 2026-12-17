import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src=fs.readFileSync('src/stream.js','utf8');
test('small MTU carries authenticated BLE audio without mixing old and new frames',()=>{
 const {splitVoice,joinVoice}=new Function(src+';return {splitVoice,joinVoice}')();
 const a=crypto.getRandomValues(new Uint8Array(89));a[0]=4;
 const b=a.slice();b[12]++;
 const frames=splitVoice(a);
 assert.equal(frames.length,5);
 assert.ok(frames.every(x=>x.length===20));
 const receiver={};
 for(const f of frames.slice(0,3))assert.equal(joinVoice(receiver,f),undefined);
 assert.equal(joinVoice(receiver,splitVoice(b)[3]),undefined);
 for(const f of frames.slice(0,4))joinVoice(receiver,f);
 assert.deepEqual(joinVoice(receiver,frames[4]),a)
});
