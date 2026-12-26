import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {example} from './sample.js';

test('serve offline example, reject cross-origin capture and archive a live pair',{timeout:15000},async t=>{
  const state=fs.mkdtempSync(path.join(os.tmpdir(),'suitable-http-'));
  t.after(()=>fs.rmSync(state,{recursive:true,force:true}));
  const socket=net.createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,['server.js','--offline','--port',String(port)],{
    cwd:new URL('.',import.meta.url),env:{...process.env,XDG_STATE_HOME:state},
    stdio:['ignore','pipe','inherit']
  });
  t.after(()=>child.kill());
  const first=await once(child.stdout,'data');
  const url='http://127.0.0.1:'+port;
  assert.ok(first[0].toString().includes(url));
  const get=async route=>(await fetch(url+route)).json();
  assert.match(await (await fetch(url+'/')).text(),/Suitable/);
  assert.equal((await get('/ros')).state,'disabled');
  assert.equal((await get('/demo/4/graph.json')).nodes.length,7);
  assert.equal((await get('/history')).list.length,1);
  const pair=example(2);
  for(const [i,name] of ['room.ply','knowledge.ttl'].entries()){
    fs.writeFileSync(path.join(state,'suitable-ros2-dashboard','submission',name),pair[i]);
  }
  const capture=origin=>fetch(url+'/capture',{method:'POST',headers:{origin,'X-Suit-Up':'snapshot'}});
  assert.equal((await capture('https://invalid.example')).status,403);
  assert.equal((await capture(url)).status,200);
  assert.equal((await get('/history')).list.length,2);
  assert.equal((await get('/run/1/graph.json')).segmentCount,3);
  assert.equal((await fetch(url+'/source.txt')).status,404);
});

test('switch live source, follow checkpoints and reject a broken connection',{timeout:20000},async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'suitable-watch-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const socket=net.createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const child=spawn(process.execPath,['server.js','--offline','--port',String(port)],{
    cwd:new URL('.',import.meta.url),env:{...process.env,XDG_STATE_HOME:root},stdio:['ignore','pipe','inherit']});
  t.after(()=>child.kill());
  await once(child.stdout,'data');
  const url='http://127.0.0.1:'+port,dir=path.join(root,'experiment folder','submission');
  const connect=(folder,origin=url)=>fetch(url+'/connect',{method:'POST',
    headers:{origin,'X-Suit-Up':'snapshot'},body:JSON.stringify({folder})});
  const read=async()=>await (await fetch(url+'/history')).json();
  const original=(await read()).watching;
  assert.equal((await connect(dir)).status,400);
  assert.equal((await read()).watching,original);
  fs.mkdirSync(dir,{recursive:true});
  const write=i=>example(i).forEach((data,k)=>fs.writeFileSync(path.join(dir,['room.ply','knowledge.ttl'][k]),data));
  write(0);
  assert.equal((await connect(dir,'https://invalid.example')).status,403);
  assert.equal((await connect(path.dirname(dir))).status,200);
  assert.equal((await read()).watching,fs.realpathSync(dir));
  for(const i of [1,2]){
    write(i);
    fs.writeFileSync(path.join(dir,'ready'),String(i));
    for(let n=0;n<40&&(await read()).list.length<=i;n++)await new Promise(r=>setTimeout(r,100));
    assert.equal((await read()).list.length,i+1);
  }
  assert.equal((await connect(original)).status,200);
  assert.equal((await read()).list.length,1);
  assert.equal((await connect(dir)).status,200);
  assert.equal((await read()).list.length,3);
});
