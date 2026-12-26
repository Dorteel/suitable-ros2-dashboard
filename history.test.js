import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {describe} from './model.js';
import {archive} from './history.js';
import {example} from './sample.js';
import {baseline} from './config.js';

test('starter and empty frame agree',()=>{
  const files=baseline;
  assert.deepEqual(describe(...files),describe(...example(0)));
});
test('multi-segment concepts and invalid references',()=>{
  const [ply,ttl]=example(4);
  const graph=describe(ply,ttl);
  assert.deepEqual(graph.nodes.find(n=>n.label==='Workspace').segments,[3,4,5]);
  assert.throws(()=>describe(ply.subarray(0,-1),ttl),/byte length/);
  assert.throws(()=>describe(ply,Buffer.from('<urn:x> <urn:suit-up:segmentId> 68 .')),/matching/);
});
test('ready snapshots survive edits and restart, manual capture, invalid pairs and duplicates',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'suit-up-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const folder=path.join(root,'history');
  const start=()=>archive(root,folder,example(0));
  const run=start();
  function write(stage){
    const [ply,ttl]=example(stage);
    fs.writeFileSync(path.join(root,'room.ply'),ply);
    fs.writeFileSync(path.join(root,'knowledge.ttl'),ttl);
  }
  write(1);
  assert.equal(run.capture(),false);
  fs.writeFileSync(path.join(root,'ready'),'1');
  assert.equal(run.capture(),true);
  assert.equal(run.capture(true),false);
  write(2);
  assert.equal(run.capture(),false);
  fs.writeFileSync(path.join(root,'ready'),'22');
  assert.equal(run.capture(),true);
  fs.writeFileSync(path.join(root,'knowledge.ttl'),'invalid ;');
  assert.throws(()=>run.capture(true));
  assert.equal(run.list.length,3);
  write(3);
  assert.equal(run.capture(true),true);
  assert.deepEqual(start().list,run.list);
  assert.deepEqual(fs.readFileSync(path.join(run.dir(1),'room.ply')),example(1)[0]);
  assert.equal(run.list[0].nodes,0);
});

test('a missing input raises a warning even without a new marker and recovers',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'suitable-link-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const [ply,ttl]=example(2);
  fs.writeFileSync(path.join(root,'room.ply'),ply);
  const run=archive(root,path.join(root,'history'),baseline);
  assert.throws(()=>run.capture(),/Missing knowledge.ttl/);
  fs.writeFileSync(path.join(root,'knowledge.ttl'),ttl);
  fs.writeFileSync(path.join(root,'ready'),'1');
  assert.equal(run.capture(),true);
  fs.unlinkSync(path.join(root,'room.ply'));
  assert.throws(()=>run.capture(),/Missing room.ply/);
  assert.equal(run.list.length,2);
});
