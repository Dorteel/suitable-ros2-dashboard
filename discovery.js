import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {createInterface} from 'node:readline';

export function observe() {
  const domain=process.env.ROS_DOMAIN_ID||'42';
  let latest={domain,state:'connecting'},child,retry,stopped=false;
  function start(){
    const sourced=Boolean(process.env.ROS_DISTRO);
    if(!sourced&&!existsSync('/opt/ros/jazzy/setup.bash')){
      latest.state='offline';return;
    }
    const python=existsSync('/usr/bin/python3')?'/usr/bin/python3':'python3';
    const command=sourced?python:'/bin/bash';
    const args=sourced?['-B','discover.py']:['-c',
      'source /opt/ros/jazzy/setup.bash >/dev/null && exec /usr/bin/python3 -B discover.py'];
    child=spawn(command,args,{
      cwd:new URL('.',import.meta.url),stdio:['ignore','pipe','inherit'],
      env:{RMW_IMPLEMENTATION:'rmw_fastrtps_cpp',ROS_AUTOMATIC_DISCOVERY_RANGE:'SUBNET',
        ...process.env,ROS_DOMAIN_ID:domain}
    });
    const output=createInterface({input:child.stdout});
    output.on('line',line=>{
      try{latest={...JSON.parse(line),state:'ready',at:Date.now()};}
      catch{/* Ignore non-JSON middleware logs. */}
    });
    child.on('error',e=>console.error(e.message));
    child.on('close',()=>{
      latest={domain,state:'offline'};
      if(!stopped)retry=setTimeout(start,15000);
    });
  }
  start();
  function stop(){
    stopped=true;
    clearTimeout(retry);
    child?.kill();
  }
  process.on('exit',stop);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{stop();process.exit(0);});
  return ()=>latest.at&&Date.now()-latest.at>12000?{domain,state:'offline'}:latest;
}
