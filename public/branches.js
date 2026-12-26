// Root each branch at the most specific known concept for its segment.
// A shared concept can appear on multiple branches, with the same RDF identity.
export function organize(model,rows){
  const nodes=new Map(model.nodes.map(n=>[n.id,{...n,links:[]}]));
  const segments=new Map();
  for(const p of rows){
    if(!segments.has(p.s))segments.set(p.s,{id:p.s,concepts:[],x:0,y:0,z:0,count:0});
    const a=segments.get(p.s);
    a.x+=p.x;a.y+=p.y;a.z+=p.z;a.count++;
  }
  for(const a of segments.values()){
    a.x/=a.count;a.y/=a.count;a.z/=a.count;
    // Use real points, including for hollow or disconnected segments.
    a.distance=Infinity;
  }
  for(const p of rows){
    const a=segments.get(p.s),d=(a.x-p.x)**2+(a.y-p.y)**2+(a.z-p.z)**2;
    if(d<a.distance){a.distance=d;a.anchor=p;}
  }
  for(const n of nodes.values())for(const id of n.segments)segments.get(id).concepts.push(n);
  for(const {from,to,label} of model.edges){
    const a=nodes.get(from),b=nodes.get(to);
    a.links.push({node:b,label,out:true});
    if(from!==to)b.links.push({node:a,label,out:false});
  }
  const roots=Array.from(segments.values());
  for(const root of roots){
    root.concepts.sort((a,b)=>a.segments.length-b.segments.length);
    root.node=root.concepts[0];
    root.links=[...(root.node?.links||[])];
    for(const node of root.concepts.slice(1)){
      if(!root.links.some(link=>link.node===node))root.links.push({node,label:'same segment',out:null});
    }
  }
  // Also make components without a segment link accessible.
  const visited=new Set();
  function visit(n){
    const pending=[n];
    while(pending.length){
      const current=pending.pop();
      if(visited.has(current))continue;
      visited.add(current);
      for(const link of current.links)pending.push(link.node);
    }
  }
  for(const n of nodes.values())if(n.segments.length)visit(n);
  for(const node of nodes.values())if(!visited.has(node)){
    roots.push({node,links:node.links,concepts:[]});visit(node);
  }
  return {roots,nodes,rows};
}

// Coordinates in room space. Only text placement uses screen coordinates.
export const home={yaw:.52,pitch:.49};
function basis(yaw,pitch){
  const c=Math.cos(yaw),a=Math.sin(yaw),b=Math.sin(pitch),k=Math.cos(pitch);
  return [[c,a,0],[-a*b,c*b,k],[-a*k,c*k,-b]];
}
const initial=basis(home.yaw,home.pitch);
function local([x,y,z],frame){
  return frame.mid.map((m,i)=>m+frame.span*(initial[0][i]*x+initial[1][i]*y+initial[2][i]*z));
}
function reference(p,frame){
  return initial.map(axis=>axis.reduce((s,n,i)=>s+n*(p[i]-frame.mid[i])/frame.span,0));
}
export function camera(frame,pose,w,h,vertices=[]){
  const [right,up,away]=basis(pose.yaw,pose.pitch);
  const x0=w/2+pose.panX,y0=h/2+pose.panY;
  const distance=4.8*frame.span;
  let scale=Math.min((w-Math.min(w*.22,120))/2.95,h/1.23)/frame.span;
  const [mx,my,mz]=frame.mid;
  const project=(x,y,z,out=[])=>{
    const u=x-mx,v=y-my,t=z-mz;
    const depth=u*away[0]+v*away[1]+t*away[2];
    const factor=distance/Math.max(distance*.1,distance+depth);
    out[0]=x0+scale*factor*(u*right[0]+v*right[1]);
    out[1]=y0-scale*factor*(u*up[0]+v*up[1]+t*up[2]);
    out[2]=depth;out[3]=factor;
    return out;
  };
  // Fit projected centres at unit zoom, before the operator's own zoom and pan.
  let fit=1;
  for(const v of vertices){
    const [x,y]=project(...v.position);
    fit=Math.min(fit,Math.max(1,w/2-32)/Math.max(1,Math.abs(x-x0)),
      Math.max(1,h/2-25)/Math.max(1,Math.abs(y-y0)));
  }
  scale*=fit*pose.zoom;
  return project;
}

// Choose a visible surface point once, then keep it fixed in 3D while orbiting.
// Offset towards the concept so large surfaces don't all point to the room centre.
function placeAnchors(rows,frame,arrows){
  if(!arrows.length)return;
  const project=camera(frame,{...home,zoom:1,panX:0,panY:0},800,320);
  const surface=new Map(),parts=new Map(),p=[];
  for(const row of rows){
    project(row.x,row.y,row.z,p);
    const cell=Math.floor(p[0]/3)+300*Math.floor(p[1]/3);
    if(!(surface.get(cell)?.depth<=p[2]))surface.set(cell,{row,x:p[0],y:p[1],depth:p[2]});
  }
  for(const {row,x,y} of surface.values()){
    if(!parts.has(row.s))parts.set(row.s,{x:0,y:0,n:0,d:Infinity});
    const region=parts.get(row.s);
    region.x+=x;region.y+=y;region.n++;
  }
  for(const arrow of arrows){
    const region=parts.get(arrow.id);
    if(!region)continue;
    const [x,y]=project(...arrow.target.position);
    region.x/=region.n;region.y/=region.n;
    const dx=x-region.x,dy=y-region.y;
    const scale=Math.min(.35,Math.sqrt(region.n)*.74/Math.max(1,Math.hypot(dx,dy)));
    region.x+=dx*scale;region.y+=dy*scale;region.arrow=arrow;
  }
  for(const {row,x,y} of surface.values()){
    const region=parts.get(row.s);
    const d=(region.x-x)**2+(region.y-y)**2;
    if(d<region.d){
      region.d=d;region.arrow.point=[row.x,row.y,row.z];
    }
  }
}

export function spatialGraph(tree,frame){
  // Each resource appears only once, even if several segments refer to it.
  const entries=new Map(),edges=[],arrows=[];
  function entry(node){
    if(!entries.has(node))entries.set(node,{node,segments:[],adjacent:new Set()});
    return entries.get(node);
  }
  for(const root of tree.roots){
    if(!root.anchor)continue;
    const target=entry(root.node||{label:'Segment '+root.id,segments:[root.id],links:[]});
    target.segments.push(root.id);
    const {x,y,z}=root.anchor;
    arrows.push({point:[x,y,z],target,id:root.id});
  }
  for(const node of tree.nodes.values()){
    const source=entry(node);
    for(const link of node.links)if(link.out){
      const target=entry(link.node);
      source.adjacent.add(target);target.adjacent.add(source);
      edges.push({source,target,label:link.label});
    }
  }
  const bySegment=new Map(arrows.map(a=>[a.id,a.target]));
  for(const node of tree.nodes.values()){
    const source=entry(node);
    for(const id of node.segments){
      const target=bySegment.get(id);
      if(source!==target&&!source.adjacent.has(target)){
        source.adjacent.add(target);target.adjacent.add(source);
        edges.push({source,target,label:'same segment',indirect:true});
      }
    }
  }
  const vertices=[...entries.values()];
  const anchors=vertices.filter(v=>v.segments.length);
  for(const a of arrows)a.target.ref??=reference(a.point,frame);
  // Split neighbouring segments between two arcs, keeping tightly linked groups together.
  anchors.sort((a,b)=>a.ref[0]-b.ref[0]);
  const half=Math.floor(anchors.length/2);
  anchors.forEach((v,i)=>{v.side=i<half?-1:1;v.level=0;});
  if(anchors.length<=80){
    const score=(a,side)=>{
      let sum=a.ref[0]*side;
      for(const b of a.adjacent){
        if(b.level===0)sum+=b.side===side?1:-1;
        else if(b.node.segments.length>1){
          for(const n of b.adjacent)if(n!==a&&n.level===0)sum+=n.side===side?.6:-.6;
        }
      }
      return sum;
    };
    for(let i=0;i<half;i++){
      const a=anchors[i];
      for(const b of anchors)if(b.side!==a.side&&!a.adjacent.has(b)&&
        score(a,-a.side)+score(b,-b.side)>score(a,a.side)+score(b,b.side)){
        a.side*=-1;b.side*=-1;
      }
    }
  }
  const queue=[...anchors];
  function walk(){
    for(let i=0;i<queue.length;i++){
      const current=queue[i];
      for(const v of current.adjacent)if(v.level===undefined){
        v.level=current.level+1;queue.push(v);
      }
    }
    queue.length=0;
  }
  walk();
  for(const v of vertices)if(v.level===undefined){
    v.level=0;v.side=anchors.length%2?1:-1;anchors.push(v);queue.push(v);walk();
  }
  vertices.sort((a,b)=>a.level-b.level);
  const layers=new Map();
  for(const v of vertices){
    if(!v.side){
      let sum=0;
      for(const n of v.adjacent)if(n.level<v.level)sum+=n.side;
      const lessCrowded=(layers.get(-v.level-1)?.length||0)>(layers.get(v.level+1)?.length||0)?1:-1;
      v.side=Math.sign(sum)||lessCrowded;
    }
    const key=v.side*(v.level+1);
    if(!layers.has(key))layers.set(key,[]);
    layers.get(key).push(v);
  }
  for(const group of layers.values()){
    group.sort((a,b)=>(a.ref?.[1]||0)-(b.ref?.[1]||0));
    group.forEach((v,i)=>{
      const t=group.length===1?0:i/(group.length-1)*2-1;
      const lane=i%3,large=group.length>4;
      const x=v.side*((v.level===0?.89:1.31)-.13*t*t+(large?(lane-1)*.18:0));
      const y=t*(large?.5:.398)+(group.length===1?v.side*.07:0);
      const z=large?Math.sin(i*2.4)*.83: .38*t+.16*Math.cos(i*2+v.side)+.24*Math.sin(v.level*3+v.side);
      const depth=Math.max(0,v.level-1);
      v.position=local([x-.20*v.side*Math.sin(depth*1.6),
        y+.35*Math.cos(depth*2.4)*Math.min(1,depth),z+.29*Math.sin(depth*1.2)],frame);
    });
  }
  // Draw quadratic curves in 3D. Long links pass around the reconstructed room.
  for(const edge of edges){
    const {source:a,target:b}=edge;
    const p=reference(a.position,frame),q=reference(b.position,frame);
    const control=p.map((n,i)=>(n+q[i])/2);
    if(a.side!==b.side){
      const upper=control[1]>-.08;
      control[1]=(upper?1:-1)*(1.09-Math.abs(control[1])*.86);
      control[2]+=.34;
    }else{
      control[0]+=a.side*(a.level===b.level?.17:.045);
      control[1]+=(q[0]-p[0])*.13;control[2]+=.15;
    }
    edge.control=local(control,frame);
  }
  placeAnchors(tree.rows,frame,arrows);
  return {vertices,arrows,edges};
}
export function createBranches(graph,select,color){
  const $=id=>document.getElementById(id);
  let page=0,model,focus,redraw;
  $('earlier').onclick=()=>{page--;redraw();};
  $('later').onclick=()=>{page++;redraw();};
  const svg=(tag,attrs,parent=graph)=>{
    const el=document.createElementNS(graph.namespaceURI,tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    parent.append(el);return el;
  };
  function button(v,parent){
    const g=svg('g',{role:'button',tabindex:'0','aria-label':v.node.label},parent);
    svg('title',{},g).textContent=[v.node.label,v.node.id].filter(Boolean).join(' · ');
    const choose=()=>select({node:v.node.id,ids:v.node.segments});
    g.onclick=choose;
    g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}};
    return g;
  }
  function line(a,b,control,stroke,width,alpha,radius,underlay=false){
    const dx=b[0]-control[0],dy=b[1]-control[1],len=Math.hypot(dx,dy)||1;
    const c=dx/len,s=dy/len;
    const x=b[0]-c*(radius+2),y=b[1]-s*(radius+2);
    const d='M'+a[0]+' '+a[1]+' Q'+control[0]+' '+control[1]+' '+x+' '+y;
    if(underlay)svg('path',{d,fill:'none',stroke:'#0b141f','stroke-width':width+2.5,opacity:alpha*.71});
    svg('path',{d,fill:'none',stroke,'stroke-width':width,opacity:alpha});
    svg('path',{d:'M0 0 L-8 -3.4 L-8 3.4 Z',fill:stroke,opacity:alpha,
      transform:'matrix('+[c,s,-s,c,x,y].join(' ')+')'});
  }
  return function draw(scene,selection,project){
    redraw=()=>draw(scene,selection,project);
    const w=graph.clientWidth,h=graph.clientHeight;
    graph.replaceChildren();
    if(!scene||!w||!h)return;
    const selected=new Set(selection?.ids||[]);
    if(model!==scene||focus!==selection){page=0;model=scene;focus=selection;}
    const capacity=Math.max(8,Math.min(96,Math.floor(w*h/9100)));
    const vertices=scene.vertices;
    const isSelected=v=>selection&&(selection.node?v.node.id===selection.node:v.node.segments.some(s=>selected.has(s)));
    const rank=v=>isSelected(v)?0:v.node.segments.some(s=>selected.has(s))?1:2;
    const order=vertices.length>capacity&&selection?[...vertices].sort((a,b)=>rank(a)-rank(b)):vertices;
    page=Math.min(Math.max(0,page),Math.max(0,Math.ceil(order.length/capacity)-1));
    $('pages').hidden=order.length<=capacity;
    $('range').textContent=(page*capacity+1)+'–'+Math.min(order.length,(page+1)*capacity)+' of '+order.length;
    $('earlier').disabled=!page;$('later').disabled=(page+1)*capacity>=order.length;
    const part=order.slice(page*capacity,(page+1)*capacity);
    const visible=new Set(part);
    const related=new Set();
    for(const v of part)if(isSelected(v))for(const item of v.adjacent)related.add(item);
    const occupied=[];
    const free=([x,y,a,b])=>x>2&&y>2&&a<w-2&&b<h-2&&
      !occupied.some(([l,t,r,d])=>x<r&&a>l&&y<d&&b>t);
    for(const v of part){
      v.p=project(...v.position);
      const [x,y,,factor]=v.p;
      v.highlight=!!isSelected(v);
      v.active=!selection||v.highlight||related.has(v)||v.segments.some(s=>selected.has(s));
      v.tint=v.segments.length?color(v.segments[0]):'#8cebe3';
      v.r=(v.level?10:12)*factor*(v.highlight?1.18:1);
      occupied.push([x-v.r-4,y-v.r-4,x+v.r+4,y+v.r+4]);
    }
    const labels=[];
    for(const {source:a,target:b,control,label,indirect} of scene.edges){
      if(!visible.has(a)||!visible.has(b))continue;
      const strong=a.highlight||b.highlight;
      const middle=project(...control);
      if(a===b){middle[0]+=46;middle[1]-=46;}
      const alpha=strong?.99:selection?.18:.65;
      const tone=strong?'#9cffe7':'#86abc7';
      line(a.p,b.p,middle,tone,strong?2:1.2,alpha,b.r);
      if(!indirect&&(!selection||strong))labels.push({a,b,middle,label});
    }
    for(const {point,target:v,id} of scene.arrows){
      if(!visible.has(v))continue;
      const p=project(...point),c=point.map((n,i)=>(n+v.position[i])/2);
      c[2]+=(v.position[2]-point[2])*.16;
      const stroke=color(id),active=!selection||selected.has(id)||v.highlight;
      line(p,v.p,project(...c),stroke,active?2:1,active?.97:.32,v.r,true);
      svg('circle',{cx:p[0],cy:p[1],r:4.2*p[3],fill:stroke,stroke:'#0a1725','stroke-width':1.7,opacity:active?1:.45});
    }
    const defs=svg('defs',{});
    const depthOrder=part.sort((a,b)=>Number(a.highlight)-Number(b.highlight)||b.p[2]-a.p[2]);
    for(const [i,v] of depthOrder.entries()){
      const [x,y,,factor]=v.p,r=v.r;
      const gradient=svg('radialGradient',{id:'sphere'+i,cx:'.32',cy:'.22',r:'.8'},defs);
      for(const [offset,tone] of [[0,'#ffffff'],[.33,v.tint],[.63,v.tint],[1,'#213d55']]){
        svg('stop',{offset,'stop-color':tone},gradient);
      }
      const g=button(v,graph);
      g.setAttribute('opacity',v.active?Math.min(1,factor):.45);
      svg('circle',{cx:x,cy:y,r:r+5,stroke:v.tint,'stroke-opacity':v.highlight?1:.26,fill:v.tint,'fill-opacity':.1},g);
      svg('circle',{cx:x,cy:y,r,fill:'url(#sphere'+i+')',stroke:v.highlight?'white':v.tint,'stroke-width':v.highlight?2:1},g);
      if(v.segments.length===1&&String(v.segments[0]).length<4){
        svg('text',{x,y:y+3.6,'text-anchor':'middle',class:'number',style:'fill:#081725'},g).textContent=v.segments[0];
      }
      const name=v.node.label.length>20?v.node.label.slice(0,19)+'…':v.node.label;
      const width=name.length*7.5+12,off=r+15;
      const trials=[[0,off],[0,-off],[-width/2-r-6,0],[width/2+r+6,0]];
      for(let j=1;j<=4;j++)for(const dir of [-1,1])trials.push([dir*j*20,off],[dir*j*20,-off]);
      for(const [dx,dy] of trials){
        const cx=x+dx,cy=y+dy,box=[cx-width/2,cy-11,cx+width/2,cy+11];
        if(!free(box))continue;
        occupied.push(box);
        if(Math.hypot(dx,dy)>off+9)svg('line',{x1:x,y1:y,x2:cx,y2:cy,stroke:v.tint,opacity:.6},g);
        svg('rect',{x:box[0],y:box[1]+1,width,height:20,rx:6,fill:'#0e1926','fill-opacity':.93},g);
        svg('text',{x:cx,y:cy+4.4,'text-anchor':'middle'},g).textContent=name;
        break;
      }
    }
    const repeated=new Set();
    for(const {a,b,middle,label} of labels){
      const predicate=JSON.stringify([a.node.id,label]);
      if(!selection&&repeated.has(predicate))continue;
      const size=label.length*6+8;
      for(const t of [.5,.36,.64,.26,.74]){
        const coord=i=>(1-t)**2*a.p[i]+2*t*(1-t)*middle[i]+t*t*b.p[i];
        const x=coord(0),y=coord(1);
        const box=[x-size/2,y-9,x+size/2,y+9];
        if(!free(box))continue;
        occupied.push(box);repeated.add(predicate);
        svg('rect',{x:box[0],y:y-8,width:size,height:16,rx:4,fill:'#0c1826',opacity:.93});
        svg('text',{x,y:y+3.6,'text-anchor':'middle',class:'relation'}).textContent=label;
        break;
      }
    }
  };
}
