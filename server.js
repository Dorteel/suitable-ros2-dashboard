#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {archive} from './history.js';
import {describe} from './model.js';
import {example} from './sample.js';
import {observe} from './discovery.js';
import {baseline,help,settings} from './config.js';

const here=path.dirname(fileURLToPath(import.meta.url));
let config;
try{
  config=settings(process.argv.slice(2));
}catch(error){
  console.error(error.message+'\n'+help);process.exit(1);
}
if(config.help){console.log(help);process.exit(0);}
const {input,history,port,offline}=config;
const host='127.0.0.1:'+port;
let snapshots=archive(input,history,baseline);
let watching=fs.realpathSync(input);
const histories=new Map([[watching,history]]);
let revision=0;
// A local operator can change the source without giving the page a filesystem browser.
function connect(folder){
  if(typeof folder!=='string'||!path.isAbsolute(folder))throw Error('Paste an absolute folder path on this workstation.');
  let dir=path.resolve(folder);
  if(path.basename(dir)!=='submission')dir=path.join(dir,'submission');
  if(!fs.existsSync(dir)||!fs.lstatSync(dir).isDirectory())throw Error('No submission directory here. Check the experiment folder.');
  dir=fs.realpathSync(dir);
  for(const name of ['room.ply','knowledge.ttl']){
    const file=path.join(dir,name);
    if(!fs.existsSync(file)||!fs.lstatSync(file).isFile())throw Error('Expected a regular '+name+' file in submission.');
  }
  if(dir!==watching){
    const target=histories.get(dir)??settings([dir]).history;
    const next=archive(dir,target,baseline);
    histories.set(dir,target);
    snapshots=next;
    watching=dir;
    revision++;
  }
  watch();
}
let warning='';
function watch(){
  try{snapshots.capture();warning='';}
  catch(e){warning=e.message.slice(0,200);}
}
watch();
setInterval(watch,1500);
const inventory=offline?()=>({state:'disabled'}):observe();
const samples=new Map();
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json',ttl:'text/turtle',ply:'application/octet-stream'};
const server=http.createServer((req,res)=>{
  function send(body,type='json',code=200){
    res.writeHead(code,{'Content-Type':types[type],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"});
    res.end(type==='json'?JSON.stringify(body):body);
  }
  try{
    if(req.headers.host!==host)return send('Invalid host','json',403);
    const url=req.url;
    if(req.method==='POST'&&(url==='/capture'||url==='/connect')){
      if(req.headers.origin!=='http://'+host||req.headers['x-suit-up']!=='snapshot')return send('Invalid request','json',403);
      if(url==='/connect'){
        let body='';
        req.setEncoding('utf8');
        req.on('data',chunk=>{if(body.length<=8192)body+=chunk;});
        req.on('end',()=>{
          try{
            if(body.length>8192)throw Error('Folder path too long.');
            connect(JSON.parse(body).folder);
            send({watching,revision});
          }catch(e){send({error:e.message.slice(0,200)},'json',400);}
        });
        return;
      }
      const saved=snapshots.capture(true);
      warning='';
      return send({saved});
    }
    if(req.method!=='GET')return send('Invalid method','json',405);
    if(url==='/ros')return send(inventory());
    if(url==='/history')return send({list:snapshots.list,warning,watching,revision});
    if(['/', '/app.js','/style.css','/inventory.js','/branches.js'].includes(url)){
      const name=url==='/'?'index.html':url.slice(1);
      return send(fs.readFileSync(path.join(here,'public',name)),name.split('.')[1]);
    }
    const match=url.match(/^\/(demo|run)\/(\d+)\/(graph\.json|room\.ply|knowledge\.ttl)$/);
    if(match){
      const [,mode,num,name]=match, i=Number(num),ext=name.split('.')[1];
      if(mode==='demo'&&i<=4){
        if(!samples.has(i)){
          const pair=example(i);
          samples.set(i,{'room.ply':pair[0],'knowledge.ttl':pair[1],'graph.json':describe(...pair)});
        }
        return send(samples.get(i)[name],ext);
      }
      if(mode==='run'&&snapshots.list[i]){
        const file=path.join(snapshots.dir(i),name);
        res.writeHead(200,{'Content-Type':types[ext],'Cache-Control':'no-store','Content-Length':fs.statSync(file).size});
        fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
        return;
      }
    }
    send('Unknown snapshot','json',404);
  }catch(e){send({error:e.message.slice(0,220)},'json',400);}
});
server.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?'Port '+port+' is busy. Choose another with --port.':error.message);
  process.exit(1);
});
server.listen(port,'127.0.0.1',()=>console.log('http://'+host+'\nWatching '+input+'\nSaving '+history));
