const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createService}=require('./main.cjs');

test('local issuer, one-time sign-in, session binding, feedback, account deletion',async t=>{
 const keys=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
 const {server,images}=createService(':memory:',keys.publicKey);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const api='http://127.0.0.1:'+server.address().port+'/messenger/';
 async function post(path,data,expected=200){
  const res=await fetch(api+path,{method:'POST',body:JSON.stringify(data)});
  assert.equal(res.status,expected);
  return res.json()
 }
 const pub=crypto.createECDH('prime256v1').generateKeys().toString('base64');
 async function signIn(subject){
  const {id}=await post('captcha',{});
  const verifier=crypto.randomBytes(32).toString('hex');
  const challenge=crypto.createHash('sha256').update(verifier).digest('hex');
  const {state}=await post('oauth/start',{id,pub,challenge,answer:images.get(id).text,consent:'v2'});
  const browser=await fetch(api+'oauth/open?state='+state,{redirect:'manual'});
  assert.equal(browser.status,302);
  assert.equal(new URL(browser.headers.get('location')).hostname,'sso.nodeshift.space');
  const cookie=browser.headers.get('set-cookie').split(';')[0];
  const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const payload=enc({alg:'RS256'})+'.'+enc({type:'messenger',iss:'sso.nodeshift.space',aud:'nodeshift-messenger',state,exp:Math.floor(Date.now()/1000)+60,sub:subject.repeat(64)});
  const signature=crypto.sign('RSA-SHA256',Buffer.from(payload),keys.privateKey).toString('base64url');
  const callback=api+'oauth/callback?state='+state+'&sso_token='+payload+'.'+signature;
  assert.equal((await fetch(callback)).status,400);
  assert.equal((await fetch(callback,{headers:{cookie}})).status,200);
  assert.equal((await fetch(callback,{headers:{cookie}})).status,400);
  return {state,verifier}
 }
 await post('rating',{build:10,score:1},401);
 const login=await signIn('a');
 assert.equal((await post('oauth/finish',login)).needsName,true);
 const user=await post('oauth/finish',{...login,alias:'mira'});
 assert.equal(user.alias,'mira');
 await post('oauth/finish',login,400);
 const config=await post('client',{});
 assert.ok(config.build>=10);
 await post('rating',{_t:user.token,score:6,build:10},400);
 await post('rating',{_t:user.token,score:4,build:10});
 await post('rating',{_t:user.token,score:5,build:10});
 await post('logout',{_t:user.token});
 await post('rating',{_t:user.token,score:2,build:10},401);
 await post('oauth/finish',{...await signIn('b'),binding:user.binding},400);
 const again=await post('oauth/finish',{...await signIn('a'),binding:user.binding});
 assert.equal(again.alias,'mira');
 assert.notEqual(again.token,user.token);
 await post('delete',{_t:again.token});
 await post('rating',{_t:again.token,score:3,build:10},401)
});
