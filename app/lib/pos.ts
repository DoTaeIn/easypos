import { defaultBusinessHours } from './business-hours';
export type OrderStatus = 'payment_due' | 'pending' | 'received' | 'cooking' | 'done' | 'cancelled';
export type Table = { id: number; seats: number; visitId: string | null; guests: number; status: 'empty' | 'occupied' | 'cleaning'; paid: boolean; zoneId?: string | null };
export type Menu = { id: string; name: string; category: string; price: number; soldOut: boolean; photo?: string };
export type Order = { id: string; visitId: string; tableId: number; createdAt: string; status: OrderStatus; items: { name: string; price: number; quantity: number }[]; note: string; paymentMode: 'prepaid' | 'postpaid'; approval: boolean };
export type ServiceRequest = { id:string; tableId:number; visitId:string; kind:'call'|'change'|'cancel'; orderId:string|null; message:string; createdAt:string; status:'pending'|'acknowledged'|'completed'|'rejected'; response:string; resolvedAt:string|null; before:{items:Order['items'];note:string;status:OrderStatus}|null; quantities:number[]; changeNote:string; kitchenAcknowledgedAt:string|null };
export const requestStatusLabel = {pending:'직원 확인 대기',acknowledged:'직원 확인 · 처리 중',completed:'처리 완료',rejected:'처리 불가'};
export type Zone = { id:string; name:string };
export type Reservation = { id:string; name:string; phone:string; guests:number; at:string; durationMinutes:number; zoneId:string|null; tableId:number; note:string; status:'confirmed'|'arrived'|'seated'|'cancelled'|'no_show'; visitId:string|null; createdAt:string; seatedAt:string|null };
export type BusinessDay = {closed:boolean;open:string;close:string;breakStart:string|null;breakEnd:string|null};
export type BusinessHours = {enabled:boolean;week:BusinessDay[];holidays:string[]};
export type State = { version: number; settings: { name: string; approval: boolean; paymentMode: 'prepaid' | 'postpaid'; mockEnabled: boolean; reservationEarlySeatingMinutes:number; reservationProtectionMinutes:number; reservationDefaultDurationMinutes:number; reservationCleanupMinutes:number; businessHours:BusinessHours }; tables: Table[]; menu: Menu[]; orders: Order[]; waiting: { id: string; name: string; guests: number; status: 'waiting' | 'called' | 'seated' | 'cancelled' }[]; payments: Payment[]; serviceRequests:ServiceRequest[]; zones:Zone[]; reservations:Reservation[]; requests: string[] };
export type Payment = { id: string; visitId: string; orderIds: string[]; amount: number; at: string; source: 'external' | 'mock' | 'legacy'; method: 'card' | 'cash' | 'transfer' | 'other'; status: 'success' | 'failed' | 'unknown'; reference: string; note: string };
export const paidOrder = (s: State, id: string) => s.payments.some(p => p.status === 'success' && p.orderIds.includes(id));
export const unpaidOrders = (s: State, visitId: string) => s.orders.filter(o => o.visitId === visitId && o.status !== 'cancelled' && !paidOrder(s, o.id));
export const statusLabel: Record<OrderStatus, string> = { payment_due: '결제 대기', pending: '직원 확인 대기', received: '접수', cooking: '조리 중', done: '완료', cancelled: '취소' };
export const total = (orders: Order[]) => orders.filter(o => o.status !== 'cancelled').reduce((sum, o) => sum + o.items.reduce((s, i) => s + i.price * i.quantity, 0), 0);
export function initialState(): State {
 return { version: 0, settings: { name: '우리 동네 식당', approval: false, paymentMode: 'postpaid', mockEnabled: false, reservationEarlySeatingMinutes:30, reservationProtectionMinutes:90, reservationDefaultDurationMinutes:90, reservationCleanupMinutes:0, businessHours:defaultBusinessHours() }, tables: Array.from({length: 8}, (_, i) => ({ id: i + 1, seats: i < 6 ? 4 : 2, visitId: null, guests: 0, status: 'empty', paid: false })), menu: [
 {id:'m1', name:'김치찌개', category:'식사', price:9000, soldOut:false}, {id:'m2', name:'된장찌개', category:'식사', price:8000, soldOut:false}, {id:'m3', name:'제육볶음', category:'식사', price:11000, soldOut:false}, {id:'m4', name:'계란말이', category:'곁들임', price:7000, soldOut:false}, {id:'m5', name:'공깃밥', category:'곁들임', price:1000, soldOut:false}, {id:'m6', name:'콜라', category:'음료', price:2000, soldOut:false}
 ], orders: [], waiting: [], payments: [], serviceRequests:[], zones:[], reservations:[], requests: [] };
}

// Upgrade older local files without deleting existing orders or settlement records.
export function migrateState(s: State): State {
 s.serviceRequests ??= []; s.zones ??= []; s.reservations ??= [];
 s.settings.businessHours ??= defaultBusinessHours();
 s.settings.reservationCleanupMinutes ??= 0;
 s.settings.reservationDefaultDurationMinutes ??= 90;
 s.settings.reservationEarlySeatingMinutes ??= 30; s.settings.reservationProtectionMinutes ??= 90;
 s.settings.paymentMode ??= 'postpaid'; s.settings.mockEnabled ??= false;
 for (const o of s.orders) { o.paymentMode ??= 'postpaid'; o.approval ??= o.status === 'pending'; }
 for (const p of s.payments) {
  p.orderIds ??= s.orders.filter(o => o.visitId === p.visitId && o.status !== 'cancelled').map(o => o.id);
  p.source ??= 'legacy'; p.method ??= 'other'; p.status ??= 'success'; p.reference ??= ''; p.note ??= '기존 계산 기록';
 }
 return s;
}
