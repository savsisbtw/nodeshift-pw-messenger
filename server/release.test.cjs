const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {createHash}=require('node:crypto');

test('concurrent downloads use release checksums and mobile filenames',async t=>{
 const root=fs.mkdtempSync(join(tmpdir(),'ns-release-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.copyFileSync(join(__dirname,'release.cjs'),join(root,'release.cjs'));
 const {download}=require(join(root,'release.cjs'));
 const dir=join(root,'releases','12');
 fs.mkdirSync(dir,{recursive:true});
 const payload=Buffer.alloc(150000,7);
 const digest=createHash('sha256').update(payload).digest('hex');
 fs.writeFileSync(join(root,'releases','current.json'),JSON.stringify({build:12,sha256:{android:digest,ios:digest}}));
 const file=join(dir,'nodeshift.pw.apk');
 fs.writeFileSync(file,payload);fs.writeFileSync(join(dir,'nodeshift.pw-unsigned.ipa'),payload);
 const server=http.createServer(async(req,res)=>{
  if(!await download(req.url.slice(1),req,res)){res.writeHead(404);res.end()}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port+'/';
 const [one,two,ios]=await Promise.all([fetch(url+'android'),fetch(url+'android'),fetch(url+'ios',{method:'HEAD'})]);
 for(const res of [one,two]){
  assert.equal(res.status,200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),payload);
  assert.equal(res.headers.get('content-disposition'),'attachment; filename="mess.apk"')
 }
 assert.equal(ios.headers.get('content-disposition'),'attachment; filename="mess.ipa"');
 assert.equal(ios.headers.get('content-length'),String(payload.length));
 assert.equal((await ios.arrayBuffer()).byteLength,0);
 fs.appendFileSync(file,'x');
 assert.equal((await fetch(url+'android')).status,404);
 assert.equal((await fetch(url+'unknown')).status,404)
});

