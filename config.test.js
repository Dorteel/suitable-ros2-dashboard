import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {baseline,settings} from './config.js';

test('standalone start creates empty user files once and keeps history separate',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-state-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const env={XDG_STATE_HOME:root};
  const {input,history,port,offline}=settings(['--offline','--port','5010'],env);
  assert.equal(offline,true);
  assert.equal(port,5010);
  assert.equal(path.relative(root,input),'suitable-ros2-dashboard/submission');
  assert.deepEqual(fs.readFileSync(path.join(input,'room.ply')),baseline[0]);
  const ttl=path.join(input,'knowledge.ttl');
  assert.deepEqual(fs.readFileSync(ttl),baseline[1]);
  fs.writeFileSync(ttl,'# keep my data');
  assert.equal(settings([],env).history,history);
  assert.equal(fs.readFileSync(ttl,'utf8'),'# keep my data');
  assert.throws(()=>settings([input,path.join(input,'history')],env),/outside/);
  assert.throws(()=>settings(['--port','70000'],env),/port/);
  assert.throws(()=>settings(['--typo'],env),/Unknown/);
  const external=path.join(root,'another submission');
  fs.mkdirSync(external);
  assert.notEqual(settings([external],env).history,history);
  assert.deepEqual(fs.readdirSync(external),[]);
});
