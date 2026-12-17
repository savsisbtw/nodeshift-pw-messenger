'use strict';
const fs=require('node:fs');
const {join}=require('node:path');
const crypto=require('node:crypto');
const outputs={android:'nodeshift.pw.apk',ios:'nodeshift.pw-unsigned.ipa',windows:'nodeshift.pw.exe'};
const mime={android:'application/vnd.android.package-archive',ios:'application/octet-stream',windows:'application/octet-stream'};
const folder=join(__dirname,'releases');
const manifest=()=>JSON.parse(fs.readFileSync(join(folder,'current.json'),'utf8'));
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
function download(platform,req,res){
 if(!Object.hasOwn(outputs,platform)||!['GET','HEAD'].includes(req.method))return false;
 const release=manifest(),filename=outputs[platform];
 if(!Number.isSafeInteger(release.build)||release.build<=0)return false;
 const file=join(folder,String(release.build),filename);
 const bytes=fs.readFileSync(file);
 if(digest(bytes)!==release.sha256[platform])return false;
 res.writeHead(200,{'Content-Type':mime[platform],'Content-Disposition':'attachment; filename="'+filename+'"','Content-Length':bytes.length});
 res.end(req.method==='HEAD'?undefined:bytes);
 return true
}
if(require.main===module){
 const settings=JSON.parse(fs.readFileSync(join(__dirname,'client.json'),'utf8'));
 if(!Number.isSafeInteger(settings.build)||settings.build<=0)throw Error('Invalid build');
 const sha256={};
 for(const [platform,filename] of Object.entries(outputs)){
  const data=fs.readFileSync(join(folder,String(settings.build),filename));
  if(data.length<100000||data.length>16000000||data.toString('ascii',0,2)!==(platform==='windows'?'MZ':'PK'))throw Error(filename);
  sha256[platform]=digest(data)
 }
 const release={version:settings.version,build:settings.build,sha256};
 fs.writeFileSync(join(folder,'current.tmp'),JSON.stringify(release));
 fs.renameSync(join(folder,'current.tmp'),join(folder,'current.json'));
 console.log(release)
}
module.exports={download,manifest};
