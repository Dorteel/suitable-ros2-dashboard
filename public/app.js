import {mode} from './inventory.js';
import {organize,createBranches,spatialGraph,camera,home} from './branches.js';
const $=id=>document.getElementById(id);
const cloud=$('cloud'),ctx=cloud.getContext('2d',{willReadFrequently:true}),graph=$('graph');
let sample=false,history=[],index=-1,timer,request=0,following=true,segments=false;
let data,rows=[],selection=null,pose,tree,frame,scene,hits,spin=0,lastStatus='',failure='';
const stages=['Empty','Room boundaries','Desk discovered','Display and chair','Workspace inferred'];
const count=()=>sample?stages.length:history.length;
const palette=['#66c7ff','#92afeb','#f6bd76','#67dfc4','#d997ed','#f29f9c','#b2dc86'];
const color=id=>palette[id%palette.length];
const drawBranches=createBranches(graph,select,color);
const toggle=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
function notice(message){
  $('notice').textContent=message;
  $('notice').hidden=!message;
}
async function read(url,options){
  const res=await fetch(url,options);
  if(!res.ok)throw Error((await res.json()).error||'Could not load snapshot');
  return res.json();
}
function controls(){
  const last=count()-1;
  $('counter').textContent='Snapshot '+(index+1)+' of '+count();
  $('time').textContent=sample?'Synthetic example':new Date(history[index].time).toLocaleString();
  mode(sample);
  $('title').textContent=sample?stages[index]:'Inferred workspace';
  $('status').textContent=sample?'Example · Synthetic data':following?'Live run · Following updates':'Run history';
  $('status').classList.toggle('sample',sample);
  $('slider').max=last;$('slider').value=index;
  $('back').disabled=index<=0;$('next').disabled=index===last;
  $('slider').disabled=$('play').disabled=last<1;
  $('follow').disabled=index===last&&following;
  $('capture').disabled=sample;
  toggle('real',!sample);toggle('demo',sample);
  $('play').textContent=timer?'Ⅱ':'▶';
  $('play').setAttribute('aria-label',timer?'Pause snapshots':'Play snapshots');
}
function pause(){clearInterval(timer);timer=null;}
function select(value){
  if(!data)return;
  if(value)stopOrbit();
  selection=value;
  const ids=value?.ids||[];
  const linked=data.nodes.filter(n=>n.id===value?.node||(!value?.node&&n.segments.some(s=>ids.includes(s))));
  const lines=linked.map(n=>{
    const facts=n.facts.map(([k,v])=>k+' = '+v);
    for(const e of data.edges){
      if(e.from===n.id)facts.push(e.label+' → '+data.labels.get(e.to));
      else if(e.to===n.id)facts.push('← '+e.label+' · '+data.labels.get(e.from));
    }
    return [n.label+'  ·  '+n.id,...facts].join('   /   ');
  });
  if(ids.length)lines.unshift('Segment'+(ids.length>1?'s':'')+' '+ids.join(', ')+(linked.length?'':' · No linked node'));
  $('details').hidden=!value;
  $('facts').textContent=lines.join('\n');
  const links=new Set();
  for(const n of linked)for(const edge of tree.nodes.get(n.id).links)links.add(edge.node);
  if(!value?.node)for(const n of linked)links.add(n);
  for(const target of links){
    const button=document.createElement('button');
    button.textContent=target.label;
    button.onclick=()=>select({node:target.id,ids:target.segments});
    $('facts').append(button);
  }
  $('facts').scrollTop=0;
  drawRoom();
}
function decode(buffer,model){
  // Read a bounded display sample. Downloads always retain the original file.
  const dv=new DataView(buffer);
  if(dv.byteLength!==model.offset+19*model.count)throw Error('Incomplete point cloud');
  const stride=Math.max(1,Math.ceil(model.count/140000)),seen=new Set(),out=[];
  for(let i=0;i<model.count;i++){
    const p=model.offset+i*19,s=dv.getUint32(p+15,true);
    if(i%stride&&seen.has(s))continue;
    seen.add(s);
    out.push({x:dv.getFloat32(p,true),y:dv.getFloat32(p+4,true),z:dv.getFloat32(p+8,true),s,
      rgb:dv.getUint32(p+12,false)>>>8});
  }
  return out;
}
async function show(i,reset=false){
  if(i<0||i>=count())return;
  const ticket=++request,base='/'+(sample?'demo':'run')+'/'+i+'/';
  try{
    const model=await read(base+'graph.json');
    if(ticket!==request)return;
    const res=await fetch(base+'room.ply');
    if(!res.ok)throw Error('Missing point cloud');
    const buf=await res.arrayBuffer();
    if(ticket!==request)return;
    const updated=decode(buf,model);
    const prev=selection;
    if(reset){pose=null;stopOrbit();}
    rows=updated;data=model;index=i;tree=organize(data,rows);
    frame=fitRoom();scene=spatialGraph(tree,frame);
    data.labels=new Map(data.nodes.map(n=>[n.id,n.label]));
    $('ply').href=base+'room.ply';$('ttl').href=base+'knowledge.ttl';
    for(const [key,value] of Object.entries({points:model.count,segments:model.segmentCount,nodes:model.nodes.length,triples:model.triples}))
      $(key).textContent=value.toLocaleString();
    $('emptyRoom').hidden=rows.length>0||model.nodes.length>0;
    if(index===count()-1)pause();
    controls();
    const same=!reset&&prev&&data.nodes.find(n=>n.id===prev.node);
    select(same?{node:same.id,ids:same.segments}:!reset&&prev&&!prev.node&&rows.some(r=>r.s===prev.ids[0])?prev:null);
    notice(sample?'':lastStatus);
  }catch(e){pause();notice(e.message);}
}
let sourcePath='',sourceRevision=-1,poll=0;
$('connect').onclick=()=>{
  $('folderWarning').hidden=true;
  $('folderPath').value=sourcePath;
  $('folderDialog').showModal();
  $('folderPath').focus();
  $('folderPath').select();
};
$('cancelFolder').onclick=()=>$('folderDialog').close();
$('folderForm').onsubmit=async event=>{
  event.preventDefault();
  try{
    await read('/connect',{method:'POST',headers:{'X-Suit-Up':'snapshot','Content-Type':'application/json'},
      body:JSON.stringify({folder:$('folderPath').value.trim()})});
    $('folderDialog').close();
    pause();sample=false;following=true;await refresh(true);
  }catch(error){
    $('folderWarning').textContent=error.message;
    $('folderWarning').hidden=false;
  }
};
async function refresh(force=false){
  try{
    const turn=++poll,result=await read('/history'),old=history.length;
    if(turn!==poll)return;
    if(sourcePath!==result.watching||sourceRevision!==result.revision){
      sourcePath=result.watching;sourceRevision=result.revision;
      $('source').textContent=sourcePath;
      $('source').title=sourcePath;
      if(!sample){pause();request++;following=true;force=true;}
    }
    history=result.list;lastStatus=result.warning;
    if(sample)return;
    if(force||index<0||(following&&old!==count()))await show(count()-1,force);
    else if(index>=0){controls();if(failure!==lastStatus)notice(lastStatus);}
    failure=lastStatus;
  }catch(e){if(!sample)notice('Viewer disconnected. Retrying…');}
}
function move(i){
  pause(); following=false;
  show(i);
}
$('slider').oninput=e=>move(+e.target.value);
$('back').onclick=()=>move(index-1);$('next').onclick=()=>move(index+1);
$('demo').onclick=()=>{pause();sample=true;following=false;show(stages.length-1,true);};
$('real').onclick=()=>{pause();sample=false;following=true;refresh(true);};
$('follow').onclick=()=>{pause();following=true;show(count()-1);};
$('capture').onclick=async()=>{
  try{
    const {saved}=await read('/capture',{method:'POST',headers:{'X-Suit-Up':'snapshot'}});
    pause(); following=true;await refresh(true);
    if(!saved)notice('No changes since the latest snapshot.');
  }catch(e){notice(e.message);}
};
$('play').onclick=()=>{
  if(timer){pause();controls();return;}
  following=false;
  if(index===count()-1)show(0);
  timer=setInterval(()=>show(index+1),1700);
  controls();
};
$('clear').onclick=()=>select(null);
$('rgb').onclick=()=>{segments=false;toggle('rgb',true);toggle('colors',false);drawRoom();};
$('colors').onclick=()=>{segments=true;toggle('rgb',false);toggle('colors',true);drawRoom();};
$('home').onclick=()=>{stopOrbit();pose=null;drawRoom();};
function stopOrbit(){
  cancelAnimationFrame(spin);spin=0;toggle('orbit',false);
  $('orbit').title='Orbit scene';
}
$('orbit').onclick=()=>{
  if(spin)return stopOrbit();
  let time=performance.now();
  function turn(now){
    pose.yaw+=Math.min(80,now-time)*.00023;time=now;
    drawRoom();spin=requestAnimationFrame(turn);
  }
  toggle('orbit',true);$('orbit').title='Stop orbit';
  spin=requestAnimationFrame(turn);
};
$('expand').onclick=()=>{
  const large=document.body.classList.toggle('expanded');
  toggle('expand',large);
  $('expand').title=large?'Restore dashboard':'Expand workspace';
  $('expand').setAttribute('aria-label',$('expand').title);
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('inspector').open){
    if(selection)select(null);
    else if(document.body.classList.contains('expanded'))$('expand').click();
  }
});

function fitRoom(){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(n=>-n);
  for(const p of rows)for(const [i,v] of [p.x,p.y,p.z].entries()){lo[i]=Math.min(lo[i],v);hi[i]=Math.max(hi[i],v);}
  const mid=lo.map((v,i)=>(v+hi[i])/2);
  return {mid:rows.length?mid:[0,0,0],floor:rows.length?lo[2]:0,span:rows.length?Math.max(.01,...hi.map((v,i)=>v-lo[i])):4,
    };
}
function drawRoom(){
  if(!data)return;
  const w=cloud.clientWidth,h=cloud.clientHeight,d=Math.min(devicePixelRatio,2);
  if(!w||!h)return;
  if(cloud.width!==Math.floor(w*d)||cloud.height!==Math.floor(h*d)){
    cloud.width=w*d;cloud.height=h*d;
  }
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,h);
  pose??={...home,zoom:1,panX:0,panY:0};
  const {mid,floor,span}=frame;
  const project=camera(frame,pose,w,h,scene.vertices);
  $('orbit').disabled=!scene.vertices.length;
  if(!scene.vertices.length&&spin)stopOrbit();
  ctx.beginPath();
  const spacing=span/10;
  for(let i=-19;i<=19;i++)for(let axis=0;axis<2;axis++){
    for(const side of [-19,19]){
      const [x,y]=project(mid[0]+(axis?i:side)*spacing,mid[1]+(axis?side:i)*spacing,floor);
      if(side<0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
  }
  const grid=ctx.createLinearGradient(0,0,w,0);
  for(const [at,value] of [[0,'#1c2e3b00'],[.3,'#25374470'],[.5,'#304856'],[.7,'#25374470'],[1,'#1c2e3b00']])grid.addColorStop(at,value);
  ctx.strokeStyle=grid;ctx.lineWidth=.72;ctx.stroke();
  if(!rows.length){
    const fade=ctx.createRadialGradient(w/2,h/2,20,w/2,h/2,Math.min(w,h)*.75);
    fade.addColorStop(0,'#101d29');fade.addColorStop(1,'#101d2900');ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
  }
  if(rows.length)drawPoints(project,d);
  else hits=null;
  drawBranches(scene,selection,project);
}

// Depth test point footprints in one pass so orbiting does not sort the entire cloud.
const swatches=palette.map(t=>parseInt(t.slice(1),16));
function drawPoints(project,d){
  const w=cloud.width,h=cloud.height;
  const image=ctx.getImageData(0,0,w,h),pixels=image.data;
  if(!hits||hits.width!==w||hits.height!==h)
    hits={width:w,height:h,d,depth:new Float32Array(w*h),index:new Uint32Array(w*h)};
  const {depth,index}=hits;
  depth.fill(Infinity);index.fill(0);
  const picked=new Set(selection?.ids||[]),pos=[];
  const base=Math.min(8,Math.max(1.7,2.4*pose.zoom))*d;
  for(let i=0;i<rows.length;i++){
    const p=rows[i];
    project(p.x,p.y,p.z,pos);
    const cx=pos[0]*d,cy=pos[1]*d,r=base*pos[3]*.5;
    const top=Math.max(0,Math.round(cy-r)),bottom=Math.min(h,Math.round(cy+r));
    const left=Math.max(0,Math.round(cx-r)),right=Math.min(w,Math.round(cx+r));
    const rgb=picked.size?(picked.has(p.s)?0x77ffe0:0x283c4c):segments?swatches[p.s%swatches.length]:p.rgb;
    for(let b=top;b<bottom;b++)for(let a=left;a<right;a++){
      const n=b*w+a;
      if(depth[n]<pos[2])continue;
      depth[n]=pos[2];index[n]=i+1;
      pixels[4*n]=rgb>>>16;pixels[4*n+1]=(rgb>>>8)&255;pixels[4*n+2]=rgb&255;pixels[4*n+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
}
function pickPoint(x,y){
  let nearest=Infinity,hit;
  if(hits){
    const {index,width,height,d}=hits;
    x=Math.floor(x*d);y=Math.floor(y*d);
    const limit=Math.ceil(6*d);
    for(let j=Math.max(0,y-limit);j<=Math.min(height-1,y+limit);j++){
      for(let i=Math.max(0,x-limit);i<=Math.min(width-1,x+limit);i++){
        const point=index[j*width+i],dist=(i-x)**2+(j-y)**2;
        if(point&&dist<nearest){nearest=dist;hit=rows[point-1];}
      }
    }
  }
  select(hit?{ids:[hit.s]}:null);
}
let start,prev,moved;
cloud.onpointerdown=e=>{
  stopOrbit();
  start=prev=[e.clientX,e.clientY];
  moved=false;cloud.setPointerCapture(e.pointerId);
};
cloud.onpointermove=e=>{
  if(!start||!pose)return;
  if(!moved&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<4)return;
  const dx=e.clientX-prev[0],dy=e.clientY-prev[1];
  if(e.shiftKey||e.buttons===2){pose.panX+=dx;pose.panY+=dy;}
  else{pose.yaw+=dx*.009;pose.pitch=Math.max(-1.55,Math.min(1.55,pose.pitch+dy*.009));}
  moved=true;prev=[e.clientX,e.clientY];drawRoom();
};
cloud.onpointerup=e=>{
  if(!start)return;
  const rect=cloud.getBoundingClientRect();
  if(!moved)pickPoint(e.clientX-rect.left,e.clientY-rect.top);
  start=null;
};
cloud.onpointercancel=()=>{start=null;};
cloud.oncontextmenu=e=>e.preventDefault();
cloud.parentElement.addEventListener('wheel',e=>{
  if(!pose||e.target.closest('#pages'))return;
  e.preventDefault();stopOrbit();
  const next=Math.min(12,Math.max(.15,pose.zoom*Math.exp(-.001*e.deltaY)));
  const rect=cloud.getBoundingClientRect(),factor=1-next/pose.zoom;
  pose.panX+=(e.clientX-rect.left-rect.width/2-pose.panX)*factor;
  pose.panY+=(e.clientY-rect.top-rect.height/2-pose.panY)*factor;
  pose.zoom=next;drawRoom();
},{passive:false});
new ResizeObserver(drawRoom).observe(cloud);
refresh();setInterval(()=>refresh(),2500);
