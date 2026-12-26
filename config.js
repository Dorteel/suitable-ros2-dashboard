import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {layout} from './model.js';

export const baseline=[Buffer.from(layout(0)),Buffer.from('@prefix suit: <urn:suit-up:> .\n')];
export const help=`suitable-ros2-dashboard [--offline] [--port NUMBER] [SUBMISSION [HISTORY]]

Watch a folder containing room.ply and knowledge.ttl. With no SUBMISSION,
start with an empty pair under the user's local state directory.
Use a fresh HISTORY for each run. Default port 4177, loopback only.
Set ROS_DOMAIN_ID to choose the ROS 2 domain (default 42).
--offline disables ROS discovery. Example and replay remain available.`;

export function settings(args,env=process.env){
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},offline:{type:'boolean'},port:{type:'string'}
  }});
  if(values.help)return {help:true};
  if(positionals.length>2)throw Error('Expected at most two directory paths.');
  const port=Number(values.port??env.PORT??4177);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Choose a port between 1 and 65535.');
  const state=path.join(env.XDG_STATE_HOME||path.join(os.homedir(),'.local','state'),'suitable-ros2-dashboard');
  const input=path.resolve(positionals[0]||path.join(state,'submission'));
  if(!positionals[0]){
    fs.mkdirSync(input,{recursive:true,mode:0o700});
    for(const [i,name] of ['room.ply','knowledge.ttl'].entries()){
      const file=path.join(input,name);
      if(!fs.existsSync(file))fs.writeFileSync(file,baseline[i],{flag:'wx',mode:0o600});
    }
  }
  if(!fs.statSync(input).isDirectory())throw Error('Expected a submission directory.');
  const key=createHash('sha256').update(fs.realpathSync(input)).digest('hex').slice(0,20);
  const history=path.resolve(positionals[1]||path.join(state,'history',key));
  if(history===input||history.startsWith(input+path.sep))throw Error('Keep history outside the submission directory.');
  return {input,history,port,offline:values.offline||env.SUIT_UP_ROS==='off'};
}
