'use strict';
const fs=require('node:fs');
const {join}=require('node:path');
const path=join(__dirname,'client.json');
const current=()=>JSON.parse(fs.readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const rules={
 notice:v=>typeof v==='string'&&v.length<=200,
 intro:v=>typeof v==='string'&&v.length>0&&v.length<=200,
 hint:v=>typeof v==='string'&&v.length>0&&v.length<=200,
 messageLimit:v=>Number.isInteger(v)&&v>=100&&v<=800,
 'video.width':v=>Number.isInteger(v)&&v>=160&&v<=480,
 'video.interval':v=>Number.isInteger(v)&&v>=120&&v<=500,
 'video.quality':v=>Number.isFinite(v)&&v>=0.25&&v<=0.75
};
function update(config,field,raw){
 const next=structuredClone(config);
 if(field.startsWith('features.')&&Object.hasOwn(next.features,field.slice(9))){
  if(!['on','off'].includes(raw))throw Error('Use on/off');
  next.features[field.slice(9)]=raw==='on'
 }else{
  if(!Object.hasOwn(rules,field))throw Error('Unknown field');
  const value=['notice','intro','hint'].includes(field)?raw:Number(raw);
  if(!rules[field](value))throw Error('Outside allowed range');
  if(field.startsWith('video.'))next.video[field.slice(6)]=value;
  else next[field]=value
 }
 next.revision++;
 return next
}
if(require.main===module){
 const [action,field,raw]=process.argv.slice(2);
 if(action==='ratings'){
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(process.env.DB_FILE||'/var/lib/nodeshift-messenger/data.sqlite',{readOnly:true});
  console.table(db.prepare('SELECT build, count(*) votes, round(avg(score),2) average FROM ratings GROUP BY build ORDER BY build DESC').all());db.close()
 }else if(action==='set'){
  const config=update(current(),field,raw);
  fs.writeFileSync(path+'.new',JSON.stringify(config,null,2)+'\n',{mode:0o644});
  fs.chmodSync(path+'.new',0o644);
  fs.renameSync(path+'.new',path);
  console.log('Saved revision',config.revision)
 }else if(action==='show')console.log(current());
 else throw Error('Use show, ratings or set <field> <value>')
}
module.exports={update};
