import type { State } from './pos';
export type ChangeSignal={kind:'state'|'access';tableIds:number[];all:boolean;deviceIds?:string[]};
type Listener=(event:ChangeSignal)=>void;
const shared=globalThis as typeof globalThis & {__easyposRealtime?:Set<Listener>};
const listeners=shared.__easyposRealtime??=new Set<Listener>();
export function subscribe(listener:Listener){listeners.add(listener);return ()=>{listeners.delete(listener);};}
export function publish(event:ChangeSignal){for(const listener of Array.from(listeners)){try{listener(event);}catch{/* A failed connection must not fail a committed write. */}}}
export function publishAccess(deviceIds?:string[]){publish({kind:'access',all:!deviceIds,tableIds:[],deviceIds});}
export function publishState(before:State,after:State){
 if(before.version===after.version)return;
 const all=JSON.stringify(before.zones)!==JSON.stringify(after.zones)||JSON.stringify(before.reservations)!==JSON.stringify(after.reservations)||JSON.stringify(before.menu)!==JSON.stringify(after.menu)||JSON.stringify(before.settings)!==JSON.stringify(after.settings);
 const tableIds=after.tables.filter(t=>{
  const previous=before.tables.find(p=>p.id===t.id);
  const parts=(s:State)=>({table:s.tables.find(p=>p.id===t.id),orders:s.orders.filter(o=>o.tableId===t.id),requests:s.serviceRequests.filter(r=>r.tableId===t.id),payments:s.payments.filter(p=>p.visitId===t.visitId||p.visitId===previous?.visitId)});
  return JSON.stringify(parts(before))!==JSON.stringify(parts(after));
 }).map(t=>t.id);
 publish({kind:'state',tableIds,all});
}
