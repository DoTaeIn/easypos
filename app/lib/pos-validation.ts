import { validateBusinessHours, upcomingOutsideBusinessHours } from './business-hours';
import { hasUpcomingReservationConflict } from './reservation-availability';
import { validMenuPhoto, MAX_MENU_PHOTO_CHARS } from './menu-photo';
import { migrateState, State } from './pos';

// Treat legacy files and imported backups as untrusted data.
export function validateState(input: unknown): State {
 const fail = () => { throw new Error('매장 데이터 형식 또는 참조 관계가 올바르지 않습니다.'); };
 const obj = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string,unknown> : fail();
 const arr = (v: unknown): unknown[] => Array.isArray(v) ? v : fail();
 const str = (v: unknown, max = 1000): string => typeof v === 'string' && v.length <= max ? v : fail();
 const int = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): number => Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : fail();
 const bool = (v: unknown) => typeof v === 'boolean' ? v : fail();
 const one = (v: unknown, allowed: unknown[]) => allowed.includes(v) ? v : fail();
 const date = (v: unknown) => { const s = str(v); if (!Number.isFinite(Date.parse(s))) fail(); };
 const raw = obj(structuredClone(input));
 int(raw.version); const settings = obj(raw.settings); str(settings.name,100); bool(settings.approval);
 for(const key of ['tables','menu','orders','payments','waiting','requests']) arr(raw[key]);
 // Fill only known fields from the previous format, then validate every field used at runtime.
 const s = migrateState(raw as unknown as State);
 one(s.settings.paymentMode,['prepaid','postpaid']); bool(s.settings.mockEnabled); int(s.settings.reservationEarlySeatingMinutes,0,360); int(s.settings.reservationProtectionMinutes,0,360); int(s.settings.reservationDefaultDurationMinutes,30,360); int(s.settings.reservationCleanupMinutes,0,120); s.settings.businessHours=validateBusinessHours(s.settings.businessHours);
 const unique = (values: unknown[]) => {if(new Set(values).size !== values.length) fail();};
 for(const t of s.tables) {obj(t); int(t.id,1); int(t.seats,1,100); int(t.guests,0,100); one(t.status,['empty','occupied','cleaning']); bool(t.paid); if(t.visitId !== null) str(t.visitId,100); if(t.status !== 'empty' && !t.visitId) fail(); }

 for(const z of arr(s.zones)){const zone=obj(z);if(!str(zone.id,100)||!str(zone.name,40).trim())fail();}unique(s.zones.map(z=>z.id));unique(s.zones.map(z=>z.name));
 for(const t of s.tables)if(t.zoneId!==undefined&&t.zoneId!==null&&!s.zones.some(z=>z.id===t.zoneId))fail();
 for(const value of arr(s.reservations)){
  const r=obj(value);if(!str(r.id,100)||!str(r.name,100).trim())fail();str(r.phone,40);str(r.note,200);int(r.guests,1,100);int(r.durationMinutes,30,360);date(r.at);date(r.createdAt);
  one(r.status,['confirmed','arrived','seated','cancelled','no_show']);
  if(r.zoneId!==null&&!s.zones.some(z=>z.id===r.zoneId))fail();
  const table=s.tables.find(t=>t.id===r.tableId);if(!table||table.seats<Number(r.guests))fail();
  if(['confirmed','arrived'].includes(String(r.status))&&r.zoneId!==null&&table?.zoneId!==r.zoneId)fail();
  if(r.status==='seated'){if(!str(r.visitId,100))fail();date(r.seatedAt);}else if(r.visitId!==null||r.seatedAt!==null)fail();
 }
 unique(s.reservations.map(r=>r.id));unique(s.reservations.map(r=>r.visitId).filter(Boolean));
 if(hasUpcomingReservationConflict(s)||upcomingOutsideBusinessHours(s))fail();
 if(s.tables.length === 0) fail(); unique(s.tables.map(t=>t.id)); unique(s.tables.map(t=>t.visitId).filter(Boolean));
 for(const m of s.menu) {obj(m); str(m.id,100); str(m.name,100); str(m.category,100); int(m.price,0,10000000); bool(m.soldOut);if(m.photo!==undefined&&!validMenuPhoto(m.photo))fail();}
 unique(s.menu.map(m=>m.id));
 if(s.menu.reduce((n,m)=>n+(m.photo?.length||0),0)>MAX_MENU_PHOTO_CHARS)throw new Error('메뉴 사진 저장 공간이 가득 찼습니다. 사용하지 않는 사진을 삭제하세요.');
 for(const o of s.orders) {obj(o); str(o.id,100); str(o.visitId,100); if(!s.tables.some(t=>t.id===o.tableId)) fail(); date(o.createdAt); one(o.status,['payment_due','pending','received','cooking','done','cancelled']); one(o.paymentMode,['prepaid','postpaid']); bool(o.approval); str(o.note,200); if(arr(o.items).length===0) fail(); for(const i of o.items) {obj(i);str(i.name,100);int(i.price,0,10000000);int(i.quantity,1,99);} }
 unique(s.orders.map(o=>o.id));
 for(const p of s.payments) {obj(p);str(p.id,100);str(p.visitId,100);int(p.amount);date(p.at);one(p.source,['external','mock','legacy']);one(p.method,['card','cash','transfer','other']);one(p.status,['success','failed','unknown']);str(p.reference,100);str(p.note,200);unique(arr(p.orderIds)); for(const id of p.orderIds) if(!s.orders.some(o=>o.id===id&&o.visitId===p.visitId)) fail(); if(p.source !== 'legacy' && p.status !== 'failed' && p.amount !== s.orders.filter(o=>p.orderIds.includes(o.id)).reduce((sum,o)=>sum+o.items.reduce((n,i)=>n+i.price*i.quantity,0),0)) fail(); if(p.source === 'external' && p.status !== 'success') fail();}
 unique(s.payments.map(p=>p.id));
 const settled = s.payments.filter(p=>p.status==='success').flatMap(p=>p.orderIds); unique(settled);
 for(const w of s.waiting) {obj(w);str(w.id,100);str(w.name,100);int(w.guests,1,20);one(w.status,['waiting','called','seated','cancelled']);}
 for(const r of s.serviceRequests){obj(r);str(r.id,100);str(r.visitId,100);if(!s.tables.some(t=>t.id===r.tableId))fail();one(r.kind,['call','change','cancel']);one(r.status,['pending','acknowledged','completed','rejected']);str(r.message,200);str(r.response,200);date(r.createdAt);if(r.resolvedAt!==null)date(r.resolvedAt);if(r.kitchenAcknowledgedAt!==null)date(r.kitchenAcknowledgedAt);str(r.changeNote,200);for(const q of arr(r.quantities))int(q,0,99);if(r.kind==='call'){if(r.orderId!==null||r.before!==null)fail();}else {const order=s.orders.find(o=>o.id===r.orderId&&o.visitId===r.visitId&&o.tableId===r.tableId);if(!order)fail();const before=obj(r.before);str(before.note,200);one(before.status,['payment_due','pending','received','cooking','done','cancelled']);const items=arr(before.items);for(const value of items){const i=obj(value);str(i.name,100);int(i.price,0,10000000);int(i.quantity,1,99);}if(r.kind==='change'&&(items.length!==r.quantities.length||!r.quantities.some(q=>q>0)||r.quantities.some((q,i)=>q>Number(obj(items[i]).quantity))))fail();}}
 unique(s.serviceRequests.map(r=>r.id));
 unique(s.waiting.map(w=>w.id)); for(const id of s.requests) {str(id,100);if(!id)fail();} unique(s.requests);
 return s;
}
