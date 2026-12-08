import type { State } from './pos';
export type NotificationAudience='staff'|'kitchen';
export function notificationKeys(state:State,audience:NotificationAudience):string[]{
 const orders=state.orders.filter(o=>audience==='kitchen'?['received','cooking'].includes(o.status):['payment_due','pending','received','cooking'].includes(o.status)).map(o=>'order:'+o.id);
 const calls=state.serviceRequests.filter(r=>r.kind==='call'&&['pending','acknowledged'].includes(r.status)).map(r=>'call:'+r.id);
 const changes=audience==='kitchen'?state.serviceRequests.filter(r=>r.kind!=='call'&&r.status==='completed'&&!r.kitchenAcknowledgedAt).map(r=>'change:'+r.id):[];
 return [...orders,...calls,...changes];
}
