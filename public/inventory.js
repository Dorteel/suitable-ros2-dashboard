const $=id=>document.getElementById(id);
const groups=[
  ['topics','Topics','#78c5ff','M5 6a9 9 0 0 0 0 12M19 6a9 9 0 0 1 0 12M8 9a5 5 0 0 0 0 6M16 9a5 5 0 0 1 0 6M11 12h2'],
  ['actions','Actions','#efb373','M13 2 4 14h7l-1 8 10-13h-8Z'],
  ['nodes','Nodes','#b2a1ff','M9 5h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 10v3m-6 3v-3h12v3'],
  ['services','Services','#68dfc3','M3 8h17l-5-5m6 13H4l5 5'],
  ['parameters','Parameters','#efa4c3','M3 7h3m5 0h10M3 17h10m5 0h3M6 4h5v6H6zM13 14h5v6h-5z']
];
const example={
  state:'sample',
  nodes:['/camera','/mapper','/segmenter','/knowledge_graph','/explorer'].map(name=>({name,instances:1})),
  topics:[
    ['/camera/rgb','sensor_msgs/msg/Image','/camera','/mapper'],
    ['/map/cloud','sensor_msgs/msg/PointCloud2','/mapper','/segmenter'],
    ['/map/segments','sensor_msgs/msg/PointCloud2','/segmenter','/knowledge_graph'],
    ['/room/knowledge','std_msgs/msg/String','/knowledge_graph','/explorer'],
    ['/tf','tf2_msgs/msg/TFMessage','/camera','/mapper']
  ].map(([name,type,p,s])=>({name,type:[type],publishers:[p],subscribers:[s]})),
  services:[['/map/export','ExportMap','/mapper'],['/room/query','Query','/knowledge_graph'],['/map/reset','ResetMap','/mapper']]
    .map(([name,t,s])=>({name,type:['suit_up/srv/'+t],servers:[s]})),
  actions:[['/explore','Explore','/explorer'],['/map/reconstruct','Reconstruct','/mapper'],['/segment','Segment','/segmenter']]
    .map(([name,t,s])=>({name,type:['suit_up/action/'+t],servers:[s]})),
  parameters:[['/mapper','voxel_size_m','0.02'],['/segmenter','min_points','120'],['/camera','fps','30'],['/explorer','max_views','12'],['/knowledge_graph','frame','map']]
    .map(([node,name,value])=>({node,name,value}))
};
function make(tag,parent,text){
  const element=document.createElement(tag);
  parent.append(element);
  if(text!==undefined)element.textContent=text;
  return element;
}
let sample=false,live={state:'connecting'},previous='';
for(const [id,title,tint,icon] of groups){
  const column=make('article',$('inventory'));
  column.style.setProperty('--tone',tint);
  const head=make('h3',column);
  head.innerHTML='<svg viewBox="0 0 24 24"><path d="'+icon+'"/></svg>';
  head.append(title);
  make('span',head).id='total-'+id;
  const list=make('div',column);
  list.id='list-'+id;
  list.className='items';
}
const dialog=$('inspector');
$('close').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
function inspect(title,item,model){
  $('kind').textContent=title;
  $('itemName').textContent=item.name;
  const meta=$('metadata');
  meta.replaceChildren();
  function field(key,value){
    if(value===undefined||value.length===0)return;
    make('dt',meta,key);
    make('dd',meta,Array.isArray(value)?value.join('\n'):value);
  }
  for(const [key,value] of Object.entries(item))if(key!=='name')field(key,value);
  if(title==='Nodes'){
    for(const [key,role] of [['topics','publishers'],['topics','subscribers'],['services','servers'],['actions','servers'],['parameters','node']]){
      field(key==='topics'?role:key,model[key].filter(r=>role==='node'?r.node===item.name:r[role]?.includes(item.name)).map(r=>r.name));
    }
  }
  dialog.showModal();
}
function render(){
  const model=sample?example:live, q=$('filter').value.toLowerCase().trim();
  const {state,domain,missed,duplicates}=model, status=$('discovery');
  const ready=state==='ready'||state==='sample';
  status.className='eyebrow '+state;
  status.textContent=({sample:'Example · Synthetic data',offline:'Discovery offline',disabled:'Discovery disabled',
    connecting:'Discovering…',ready:'Live · Domain '+domain})[state]
    +(missed?' · '+missed+' parameter lists pending':'')+(duplicates?' · Duplicate node names':'');
  if(model.at)status.title='Last discovery '+new Date(model.at).toLocaleTimeString();
  else status.removeAttribute('title');
  const key=JSON.stringify({...model,at:0})+q;
  if(key===previous)return;
  previous=key;
  for(const [id,title] of groups){
    const list=$('list-'+id);
    const all=model[id]||[];
    const rows=all.filter(item=>!q||Object.values(item).join(' ').toLowerCase().includes(q))
      .sort((a,b)=>a.name.localeCompare(b.name));
    $('total-'+id).textContent=ready?(q?rows.length+'/':'')+all.length:'–';
    const scroll=list.scrollTop;
    list.replaceChildren();
    if(!rows.length)make('span',list,ready?(q?'No matches':'No '+title.toLowerCase()+' found'):state==='connecting'?'Scanning…':'Unavailable');
    for(const item of rows){
      const button=make('button',list);
      const full=item.name+(item.node?' · '+item.node:'');
      button.title=full;
      const name=make('span',button);
      for(const token of item.name.split(/(?=[/.])|(?<=_)/)){
        if(name.childNodes.length)name.append(document.createElement('wbr'));
        name.append(token);
      }
      const detail=item.node?item.value+'  ·  '+item.node:item.type?.join(', ')||
        (item.instances>1?item.instances+' instances':'');
      if(detail){
        const line=make('small',button,detail);
        if(item.type){
          line.className='full';
          make('small',button,item.type.map(t=>t.split('/').at(-1)).join(', ')).className='short';
        }
      }
      button.onclick=()=>inspect(title,item,model);
    }
    list.scrollTop=scroll;
  }
}
export function mode(value){
  if(sample!==value){sample=value;$('filter').value='';}
  render();
}
$('filter').oninput=render;
async function update(){
  try{
    const res=await fetch('/ros',{signal:AbortSignal.timeout(6000)});
    if(!res.ok)throw Error();
    live=await res.json();
  }catch{live={state:'offline'};}
  if(!sample)render();
  setTimeout(update,3000);
}
render();update();
