import type { State } from './pos';
export type StaffRole='owner'|'floor'|'kitchen';
export type StaffIdentity={id:string;username:string;name:string;role:StaffRole;active:boolean;canCancelOrders:boolean;createdAt:string;version:number};
export const roleLabel:Record<StaffRole,string>={owner:'사장',floor:'홀 직원',kitchen:'주방'};
export const roleHome=(role:StaffRole)=>role==='owner'?'/owner':role==='kitchen'?'/kitchen':'/';
export function staffState(s:State,actor:StaffIdentity):State{
 if(actor.role==='owner')return s;
 const visits=new Set(s.tables.filter(t=>t.visitId).map(t=>t.visitId));
 if(actor.role==='floor')return {...s,orders:s.orders.filter(o=>visits.has(o.visitId)),payments:s.payments.filter(p=>visits.has(p.visitId)),waiting:s.waiting.filter(w=>['waiting','called'].includes(w.status)),serviceRequests:s.serviceRequests.filter(r=>visits.has(r.visitId)),requests:[],settings:{...s.settings,mockEnabled:false}};
 return {...s,zones:[],reservations:[],menu:[],orders:s.orders.filter(o=>['received','cooking','done','cancelled'].includes(o.status)).map(o=>({...o,items:o.items.map(i=>({...i,price:0}))})),payments:[],waiting:[],requests:[],serviceRequests:s.serviceRequests.filter(r=>r.kind==='call'?['pending','acknowledged'].includes(r.status):r.status==='completed').map(r=>({...r,before:r.before?{...r.before,items:r.before.items.map(i=>({...i,price:0}))}:null})),settings:{...s.settings,mockEnabled:false}};
}
export function allowedCommand(actor:StaffIdentity,c:Record<string,unknown>,s:State):boolean{
 if(actor.role==='owner')return true;
 if(actor.role==='kitchen')return c.type==='ackServiceRequest'||(c.type==='orderStatus'&&['cooking','done'].includes(String(c.status)));
 if(['reservationStatus','seatReservation','seat','order','leave','clean','wait','waitStatus','soldOut'].includes(String(c.type)))return true;
 if(c.type==='pay')return c.source==='external';
 if(c.type==='orderStatus')return c.status==='received'||(c.status==='cancelled'&&actor.canCancelOrders);
 if(c.type==='resolveServiceRequest'){const r=s.serviceRequests.find(r=>r.id===c.id);return !!r&&(r.kind==='call'||c.decision==='reject'||actor.canCancelOrders);}
 return false;
}
