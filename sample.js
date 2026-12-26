// A small, generated study scene. These buffers never enter the run archive.
import {layout} from './model.js';
export function example(stage) {
  const rows=[];
  let seed=8;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  function face(p,u,v,id,color){
    const nx=Math.ceil(Math.hypot(...u)*46),ny=Math.ceil(Math.hypot(...v)*46);
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
      const a=(i+rand()*.65)/nx,b=(j+rand()*.65)/ny,k=.8+rand()*.2;
      rows.push([...p.map((x,t)=>x+u[t]*a+v[t]*b),...color.map(c=>c*k),id]);
    }
  }
  function box(x,y,z,w,d,h,id,c){
    face([x,y,z+h],[w,0,0],[0,d,0],id,c);
    face([x,y,z],[w,0,0],[0,0,h],id,c);
    face([x+w,y,z],[0,d,0],[0,0,h],id,c);
    face([x,y+d,z],[w,0,0],[0,0,h],id,c);
    face([x,y,z],[0,d,0],[0,0,h],id,c);
  }
  let text='@prefix suit: <urn:suit-up:> .\n';
  if(stage)text+='@prefix : <urn:demo:> .\n';
  if(stage>=1){
    face([-2,-1.5,0],[4,0,0],[0,3,0],1,[90,131,160]);
    face([-2,1.5,0],[4,0,0],[0,0,2.1],2,[160,188,198]);
    face([-2,-1.5,0],[0,3,0],[0,0,2.1],2,[111,159,165]);
    text+=':Room :contains :Floor, :Walls . :Floor suit:segmentId 1 . :Walls suit:segmentId 2 .\n';
  }
  if(stage>=2){
    box(-1.3,-.05,.74,2.3,.96,.08,3,[255,190,101]);
    for(const x of [-1.22,.84])for(const y of [.04,.76])box(x,y,0,.07,.07,.74,3,[191,151,108]);
    text+=':Room :contains :Desk . :Desk suit:segmentId 3 . :Desk :standsOn :Floor .\n';
  }
  if(stage>=3){
    box(-.7,.53,1.01,1.05,.09,.6,4,[110,189,249]);
    box(-.24,.54,.82,.1,.07,.2,4,[175,210,220]);
    box(-.12,-.87,.44,.58,.54,.08,5,[113,235,202]);
    box(-.12,-.87,.5,.58,.08,.54,5,[113,235,202]);
    for(const x of [-.09,.39])for(const y of [-.83,-.4])box(x,y,0,.04,.04,.44,5,[113,235,202]);
    text+=':Display suit:segmentId 4 . :Chair suit:segmentId 5 . :Desk :supports :Display . :Chair :faces :Desk . :Room :contains :Chair .\n';
  }
  if(stage>=4) text+=':Workspace :includes :Desk, :Display, :Chair ; suit:segmentId 3, 4, 5 .\n';
  const data=Buffer.alloc(rows.length*19);
  rows.forEach((v,i)=>{
    const start=i*19;
    for(let n=0;n<3;n++){data.writeFloatLE(v[n],start+4*n);data[start+12+n]=v[n+3];}
    data.writeUInt32LE(v[6],start+15);
  });
  return [Buffer.concat([Buffer.from(layout(rows.length)),data]),Buffer.from(text)];
}
