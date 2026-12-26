import test from 'node:test';
import assert from 'node:assert/strict';
import {organize,camera,home,spatialGraph} from './public/branches.js';
import {example} from './sample.js';
import {describe} from './model.js';

test('one arrow per segment and shared concepts on each related branch',()=>{
  const model=describe(...example(4));
  const rows=[1,2,3,4,5].map(s=>({s,x:s,y:0,z:0}));
  const {roots}=organize(model,rows);
  assert.deepEqual(roots.map(r=>r.node.label),['Floor','Walls','Desk','Display','Chair']);
  for(const root of roots.slice(2)){
    const link=root.links.find(l=>l.node.label==='Workspace');
    assert.equal(link.out,false);
    assert.deepEqual(link.node.segments,[3,4,5]);
    assert.equal(root.anchor.s,root.id);
  }
  const support=roots[2].links.find(l=>l.label==='supports');
  assert.equal(support.node.label,'Display');
  assert.equal(support.out,true);
});
test('unlabelled points, cycles and graph-only components stay accessible',()=>{
  const nodes=['a','b','c'].map(id=>({id,segments:[]}));
  const edges=[{from:'a',to:'b'},{from:'b',to:'a'}];
  const {roots}=organize({nodes,edges},[{s:0,x:0,y:0,z:0}]);
  assert.equal(roots.length,3);
  assert.equal(roots[0].id,0);
  assert.equal(roots[0].node,undefined);
  assert.equal(roots[1].links[0].node.id,'b');
  assert.equal(roots[2].node.id,'c');
});

const frame={mid:[0,0,1.05],span:4};
function study(){
  const [ply,ttl]=example(4),model=describe(ply,ttl),rows=[];
  for(let i=model.offset;i<ply.length;i+=19){
    rows.push({x:ply.readFloatLE(i),y:ply.readFloatLE(i+4),z:ply.readFloatLE(i+8),s:ply.readUInt32LE(i+15)});
  }
  return spatialGraph(organize(model,rows),frame);
}
test('3D graph has a single shared node, real segment anchors and distinct depths',()=>{
  const {vertices,arrows,edges}=study();
  assert.equal(vertices.length,7);
  assert.equal(arrows.length,5);
  assert.equal(new Set(arrows.map(a=>a.id)).size,5);
  const workspace=vertices.filter(v=>v.node.label==='Workspace');
  assert.equal(workspace.length,1);
  assert.equal(edges.filter(e=>e.source===workspace[0]).length,3);
  const p=camera(frame,{...home,zoom:1,panX:0,panY:0},775,295,vertices);
  const depths=vertices.map(v=>p(...v.position)[2]);
  assert.ok(Math.max(...depths)-Math.min(...depths)>frame.span*.5);
  for(const arrow of arrows){
    assert.ok(arrow.point.every(Number.isFinite));
    const [x,y]=p(...arrow.point);
    for(const other of arrows)if(arrow!==other){
      const [u,v]=p(...other.point);
      assert.ok(Math.hypot(x-u,y-v)>12);
    }
  }
});
test('orbit preserves world positions and frames nodes through a full revolution',()=>{
  const {vertices}=study();
  const original=vertices.map(v=>v.position.slice());
  for(const [w,h] of [[775,295],[390,226],[1500,650]]){
    for(let i=0;i<60;i++){
      const pose={...home,yaw:i*Math.PI/30,zoom:1,panX:0,panY:0};
      const project=camera(frame,pose,w,h,vertices);
      for(const v of vertices){
        const [x,y]=project(...v.position);
        assert.ok(x>=31&&x<=w-31&&y>=24&&y<=h-24);
      }
    }
  }
  assert.deepEqual(vertices.map(v=>v.position),original);
});
