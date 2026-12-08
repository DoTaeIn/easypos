'use client';
import { useEffect, useRef } from 'react';
export function useRealtime(endpoint:string,refresh:()=>Promise<unknown>,disconnected:()=>void,expired?:()=>void,enabled=true,ready?:()=>void){
 const callbacks=useRef({refresh,disconnected,expired,ready});callbacks.current={refresh,disconnected,expired,ready};
 useEffect(()=>{
  if(!enabled)return;
  let stopped=false;let source:EventSource|undefined;let lastMessage=Date.now();let running=false;let dirty=false;
  async function sync(){if(stopped)return;dirty=true;if(running)return;running=true;try{while(dirty&&!stopped){dirty=false;await callbacks.current.refresh();}}finally{running=false;}}
  function open(){if(stopped)return;source?.close();source=new EventSource(endpoint);lastMessage=Date.now();
   for(const event of ['ready','change'])source.addEventListener(event,()=>{lastMessage=Date.now();if(event==='ready')callbacks.current.ready?.();void sync();});
   source.addEventListener('ping',()=>{lastMessage=Date.now();});
   source.addEventListener('expired',()=>{source?.close();callbacks.current.expired?.();void sync();});
   source.onerror=()=>{callbacks.current.disconnected();void sync();};
  }
  const resume=()=>{if(document.visibilityState==='visible'){open();void sync();}};
  const online=()=>{open();void sync();};
  open();void sync();
  // A liveness watchdog, not a state polling timer. A healthy stream sends a heartbeat every 15s.
  const watchdog=setInterval(()=>{if(Date.now()-lastMessage>40000){callbacks.current.disconnected();open();}},10000);
  window.addEventListener('online',online);document.addEventListener('visibilitychange',resume);
  return()=>{stopped=true;source?.close();clearInterval(watchdog);window.removeEventListener('online',online);document.removeEventListener('visibilitychange',resume);};
 },[endpoint,enabled]);
}
