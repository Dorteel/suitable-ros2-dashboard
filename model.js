import {Parser} from 'n3';
import {createHash} from 'node:crypto';

export const prefix = 'urn:suit-up:';
const rgb = ['red','green','blue'];
const fields = ['float x','float y','float z',...rgb.map(x=>'uchar '+x),'uint segment_id'];
export const layout = count=>['ply','format binary_little_endian 1.0','element vertex '+count,
  ...fields.map(x=>'property '+x),'end_header',''].join('\n');

export function points(buffer) {
  const part = buffer.subarray(0,8192).toString('ascii');
  const end = /\nend_header\r?\n/.exec(part);
  if (!end) throw Error('Missing PLY header');
  const offset = end.index + end[0].length;
  const header = part.slice(0,offset).replaceAll('\r','').replace(/^(comment|obj_info) .*\n/gm,'');
  const count = Number(header.match(/element vertex (\d+)/)?.[1]);
  if (!Number.isSafeInteger(count) || header !== layout(count)) throw Error('PLY layout differs from the starter');
  if (buffer.length-offset !== count*19) throw Error('Vertex count and PLY byte length disagree');
  const segments = new Set();
  for(let i=offset;i<buffer.length;i+=19){
    for(let j=0;j<12;j+=4) if(!Number.isFinite(buffer.readFloatLE(i+j))) throw Error('Non-finite vertex');
    segments.add(buffer.readUInt32LE(i+15));
  }
  return {count,offset,segments};
}

function short(iri) { return iri.split(/[\/#:]/).filter(Boolean).at(-1) || iri; }

export function describe(ply,ttl){
  const {count,offset,segments}=points(ply);
  const triples=new Parser({format:'text/turtle',baseIRI:prefix}).parse(ttl.toString('utf8'));
  const byId=new Map(),edges=[];
  function node(term){
    const id=term.id;
    if(!byId.has(id)) byId.set(id,{id,label:short(id),segments:[],facts:[]});
    return byId.get(id);
  }
  for(const {subject,predicate,object} of triples){
    const from=node(subject), pred=predicate.value;
    if(pred===prefix+'segmentId'){
      const id=Number(object.value);
      if(object.termType!=='Literal'||!/^\d+$/.test(object.value)||!segments.has(id))
        throw Error('No matching PLY segment for '+object.value.slice(0,60));
      if(!from.segments.includes(id)) from.segments.push(id);
    }else if(object.termType==='Literal'){
      if(pred==='http://www.w3.org/2000/01/rdf-schema#label') from.label=object.value;
      from.facts.push([short(pred),object.value]);
    }else{
      const to=node(object);
      edges.push({from:from.id,to:to.id,label:short(pred)});
    }
  }
  const nodes=[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id));
  return {count,offset,segmentCount:segments.size,nodes,edges,triples:triples.length,
    hash:createHash('sha256').update(ply).update(ttl).digest('hex')};
}
