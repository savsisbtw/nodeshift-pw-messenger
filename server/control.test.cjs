const test=require('node:test');
const assert=require('node:assert/strict');
const {update}=require('./control.cjs');
const config=require('./client.json');
test('remote settings are limited to existing controls',()=>{
 const next=update(config,'features.video','off');
 assert.equal(next.features.video,false);
 assert.equal(update(config,'features.clips','off').features.clips,false);
 assert.equal(update(config,'features.mesh','off').features.mesh,false);
 assert.equal(next.revision,config.revision+1);
 assert.equal(update(next,'video.interval','200').video.interval,200);
 for(const [name,value] of [['features.fake','on'],['features.__proto__','on'],['video.interval','1'],['notice','x'.repeat(201)],['download','https://invalid'],['messageLimit','10000']]){
  assert.throws(()=>update(config,name,value))
 }
});
