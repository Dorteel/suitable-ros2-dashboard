import fs from 'node:fs';
import path from 'node:path';
import {describe} from './model.js';

const files=['room.ply','knowledge.ttl'];
const stamp=s=>[s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
function metadata(p){
  const s=fs.lstatSync(p,{bigint:true});
  if(!s.isFile())throw Error('Expected regular file: '+path.basename(p));
  return s;
}

export function archive(input,folder,starter){
  input=fs.realpathSync(input);
  fs.mkdirSync(folder,{recursive:true});
  const owner=path.join(folder,'source.txt');
  if(!fs.existsSync(owner))fs.writeFileSync(owner,input,{flag:'wx'});
  if(fs.readFileSync(owner,'utf8')!==input)throw Error('Use a new history directory for this submission');
  const dir=i=>path.join(folder,String(i).padStart(6,'0'));
  const list=fs.readdirSync(folder).filter(f=>/^\d{6}$/.test(f)).sort().map((name,i)=>{
    const info=JSON.parse(fs.readFileSync(path.join(folder,name,'info.json')));
    if(info.id!==i||dir(i)!==path.join(folder,name))throw Error('Incomplete snapshot history');
    return info;
  });
  function save(pair,kind,ready){
    const graph=describe(...pair);
    const prev=list.at(-1);
    if(prev?.hash===graph.hash)return false;
    const info={id:list.length,kind,ready,time:new Date().toISOString(),hash:graph.hash,
      points:graph.count,segments:graph.segmentCount,nodes:graph.nodes.length,triples:graph.triples};
    const tmp=fs.mkdtempSync(path.join(folder,'.writing-'));
    try{
      files.forEach((f,i)=>fs.writeFileSync(path.join(tmp,f),pair[i]));
      fs.writeFileSync(path.join(tmp,'graph.json'),JSON.stringify(graph));
      fs.writeFileSync(path.join(tmp,'info.json'),JSON.stringify(info));
      fs.renameSync(tmp,dir(info.id));
      list.push(info);
    }catch(error){fs.rmSync(tmp,{recursive:true,force:true});throw error;}
    return true;
  }
  if(!list.length)save(starter,'Empty',null);
  const marker=path.join(input,'ready');
  let last=list.at(-1).ready;
  let waitingSince;
  const initial=files.map(f=>path.join(input,f)).map(file=>fs.existsSync(file)?stamp(metadata(file)):null);
  function capture(manual=false){
    const paths=files.map(f=>path.join(input,f));
    const signal=fs.existsSync(marker)?metadata(marker):null;
    const tag=signal?stamp(signal):null;
    const before=paths.map(file=>{
      if(!fs.existsSync(file))throw Error('Missing '+path.basename(file)+'. Check the watched submission folder.');
      return metadata(file);
    });
    const newer=signal && before.some(s=>s.mtimeNs>signal.mtimeNs);
    if(!manual&&(!signal||last===tag||newer)){
      if(newer||before.some((s,i)=>stamp(s)!==initial[i])){
        waitingSince??=Date.now();
        if(Date.now()-waitingSince>5000)throw Error('Waiting for submission/ready. Mark the pair ready after both files are closed.');
      }
      return false;
    }
    const pair=paths.map(f=>fs.readFileSync(f));
    if(paths.some((p,i)=>stamp(metadata(p))!==stamp(before[i]))||
        (signal&&stamp(metadata(marker))!==tag))throw Error('Files changed during capture. Retry after both writes finish.');
    const saved=save(pair,manual?'Manual':'Checkpoint',tag);
    last=tag;
    waitingSince=undefined;
    before.forEach((s,i)=>{initial[i]=stamp(s);});
    return saved;
  }
  return {list,capture,dir};
}
