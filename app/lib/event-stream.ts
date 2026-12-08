import { subscribe, ChangeSignal } from './realtime-bus';
export function eventStream(signal:AbortSignal,authorize:()=>boolean,accept:(event:ChangeSignal)=>boolean):Response {
 let close=()=>{};
 const stream=new ReadableStream<Uint8Array>({start(controller){
  let ended=false;let unsubscribe=()=>{};let heartbeat:ReturnType<typeof setInterval>|undefined;
  const encoder=new TextEncoder();
  close=()=>{if(ended)return;ended=true;unsubscribe();if(heartbeat)clearInterval(heartbeat);signal.removeEventListener('abort',close);try{controller.close();}catch{/* already closed */}};
  const send=(event:string)=>{if(ended)return;try{if(controller.desiredSize!==null&&controller.desiredSize<=0){close();return;}controller.enqueue(encoder.encode(`${event==='ready'?'retry: 1500\n':''}event: ${event}\ndata: {}\n\n`));}catch{close();}};
  const check=()=>{try{if(authorize())return true;}catch{/* fail closed */}send('expired');close();return false;};
  if(signal.aborted){close();return;}
  signal.addEventListener('abort',close,{once:true});
  unsubscribe=subscribe(event=>{if(ended||!accept(event))return;if(check())send('change');});
  if(check())send('ready');
  if(!ended)heartbeat=setInterval(()=>{if(check())send('ping');},15000);
 },cancel(){close();}},{highWaterMark:16});
 return new Response(stream,{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'}});
}
