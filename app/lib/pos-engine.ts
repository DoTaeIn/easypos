import { validateBusinessHours, upcomingOutsideBusinessHours } from './business-hours';
import { hasUpcomingReservationConflict } from './reservation-availability';
import { reservationCommand, reservationConflict } from './reservations';
import { randomUUID } from 'node:crypto';
import { State, OrderStatus, total, paidOrder, unpaidOrders } from './pos';
type Command = { businessHours?:State['settings']['businessHours']; zoneId?:string|null; phone?:string; at?:string; durationMinutes?:number; reservationEarlySeatingMinutes?:number; reservationProtectionMinutes?:number; reservationDefaultDurationMinutes?:number; reservationCleanupMinutes?:number; type: string; requestId: string; version: number; tableId?: number; guests?: number; items?: { id: string; quantity: number }[]; note?: string; id?: string; status?: string; name?: string; approval?: boolean; price?: number; category?: string; paymentMode?: 'prepaid' | 'postpaid'; mockEnabled?: boolean; source?: 'external' | 'mock'; method?: 'card' | 'cash' | 'transfer' | 'other'; outcome?: 'success' | 'failed' | 'unknown'; reference?: string; confirmed?: boolean; kind?: 'call'|'change'|'cancel'; message?:string; quantities?:number[]; changeNote?:string; decision?:'acknowledge'|'approve'|'reject'|'complete'; confirmCooking?:boolean };
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
export function apply(state: State, c: Command): State {
 assert(c && typeof c.requestId === 'string' && c.requestId.length <= 100, '요청 식별자가 필요합니다.');
 if (state.requests.includes(c.requestId)) return state;
 assert(c.version === state.version, '다른 단말에서 변경되었습니다. 최신 상태에서 다시 시도하세요.');
 const table = state.tables.find(t => t.id === c.tableId);
 const text = (value: unknown, max = 100) => typeof value === 'string' ? value.trim().slice(0, max) : '';
 switch (c.type) {
 case 'zone': case 'tableZone': case 'reservation': case 'reservationStatus': case 'seatReservation': reservationCommand(state,c); break;
 case 'seat': {
 assert(table && table.status === 'empty', '빈 테이블을 선택하세요.');
 assert(!reservationConflict(state,table.id,new Date().toISOString(),state.settings.reservationProtectionMinutes,undefined,false),`예약 보호 시간(${state.settings.reservationProtectionMinutes}분) 또는 정리 시간에 해당하는 테이블입니다. 예약 목록에서 착석하거나 다른 테이블을 선택하세요.`);
 assert(Number.isInteger(c.guests) && c.guests! > 0 && c.guests! <= table.seats, '테이블 정원에 맞는 인원을 입력하세요.');
 if (c.id) { const w = state.waiting.find(w => w.id === c.id); assert(w && ['waiting','called'].includes(w.status), '유효한 대기 손님이 아닙니다.'); assert(w.guests === c.guests, '대기 인원을 확인하세요.'); w.status = 'seated'; }
 Object.assign(table, {status:'occupied', visitId:randomUUID(), guests:c.guests, paid:false}); break;
 }
 case 'order': {
 assert(table && table.status === 'occupied', '주문 가능한 테이블이 아닙니다.');
 assert(Array.isArray(c.items) && c.items.length > 0 && c.items.length <= 50, '메뉴를 선택하세요.');
 const items = c.items.map(i => { const m = state.menu.find(m => m.id === i.id); assert(m && !m.soldOut, '품절 또는 삭제된 메뉴입니다.'); assert(Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 99, '수량은 1~99개입니다.'); return {name:m.name, price:m.price, quantity:i.quantity}; });
 state.orders.push({id:randomUUID(), tableId:table.id, visitId:table.visitId!, createdAt:new Date().toISOString(), status:state.settings.paymentMode === 'prepaid' ? 'payment_due' : state.settings.approval ? 'pending':'received', items, note:text(c.note, 200), paymentMode:state.settings.paymentMode, approval:state.settings.approval}); break;
 }
 case 'orderStatus': {
 const o = state.orders.find(o => o.id === c.id); assert(o, '주문을 찾을 수 없습니다.');
 const t = state.tables.find(t => t.visitId === o.visitId); assert(t && t.status === 'occupied', '종료된 방문입니다.');
 if(c.status === 'cancelled') assert(!paidOrder(state,o.id) && !state.payments.some(p=>p.status === 'unknown' && p.orderIds.includes(o.id)), '결제 완료 또는 결과 확인 중인 주문은 취소할 수 없습니다.');
 const transitions: Record<OrderStatus, string[]> = {payment_due:['cancelled'],pending:['received','cancelled'],received:['cooking','cancelled'],cooking:['done','cancelled'],done:['cancelled'],cancelled:[]};
 assert(c.status && transitions[o.status].includes(c.status), '허용되지 않는 상태 변경입니다.'); o.status = c.status as OrderStatus; break;
 }
 case 'serviceRequest': {
 assert(table && table.status==='occupied' && table.visitId,'현재 방문을 확인하세요.');
 assert(c.kind==='call'||c.kind==='change'||c.kind==='cancel','요청 종류를 확인하세요.');
 const message=text(c.message,200);assert(message,'요청 내용을 입력하세요.');
 const active=state.serviceRequests.filter(r=>r.visitId===table.visitId&&['pending','acknowledged'].includes(r.status));
 assert(active.length<20,'진행 중인 요청이 많습니다. 직원에게 문의하세요.');
 const order=c.kind==='call'?null:state.orders.find(o=>o.id===c.id&&o.tableId===table.id&&o.visitId===table.visitId);
 if(c.kind!=='call'){assert(order&&order.status!=='cancelled','요청할 주문을 확인하세요.');assert(!active.some(r=>r.orderId===order.id),'이 주문은 이미 직원이 요청을 확인하고 있습니다.');}
 else assert(!active.some(r=>r.kind==='call'&&r.message===message),'동일한 호출을 이미 접수했습니다.');
 if(c.kind==='change'){assert(order && Array.isArray(c.quantities)&&c.quantities.length===order.items.length,'변경 수량을 확인하세요.');assert(c.quantities.every((q,i)=>Number.isInteger(q)&&q>=0&&q<=order.items[i].quantity)&&c.quantities.some(q=>q>0),'수량은 기존 수량 이하로 입력하세요. 전체 취소는 취소 요청을 이용하세요.');assert(c.quantities.some((q,i)=>q!==order.items[i].quantity)||text(c.changeNote,200)!==order.note,'변경할 내용을 입력하세요.');}
 state.serviceRequests.push({id:randomUUID(),tableId:table.id,visitId:table.visitId,kind:c.kind,orderId:order?.id??null,message,createdAt:new Date().toISOString(),status:'pending',response:'',resolvedAt:null,before:order?{items:structuredClone(order.items),note:order.note,status:order.status}:null,quantities:c.kind==='change'?c.quantities!:[],changeNote:c.kind==='change'?text(c.changeNote,200):'',kitchenAcknowledgedAt:null});break;
 }
 case 'resolveServiceRequest': {
 const r=state.serviceRequests.find(r=>r.id===c.id);assert(r&&['pending','acknowledged'].includes(r.status),'이미 처리되었거나 없는 요청입니다.');
 if(c.decision==='reject'){assert(text(c.note,200),'처리 불가 사유를 입력하세요.');r.status='rejected';}
 else if(c.decision==='acknowledge'){assert(r.kind==='call'&&r.status==='pending','호출을 확인할 수 없습니다.');r.status='acknowledged';}
 else if(r.kind==='call'&&c.decision==='complete')r.status='completed';
 else {
 assert(c.decision==='approve'&&r.kind!=='call','허용되지 않는 요청 처리입니다.');
 const o=state.orders.find(o=>o.id===r.orderId);const t=state.tables.find(t=>t.id===r.tableId);
 assert(o&&t?.visitId===r.visitId&&t.status==='occupied'&&o.status!=='cancelled','방문 또는 주문이 종료되었습니다. 요청을 거절하고 안내하세요.');
 assert(!paidOrder(state,o.id)&&!state.payments.some(p=>p.status==='unknown'&&p.orderIds.includes(o.id)),'결제 완료·결과 확인 중 주문은 변경할 수 없습니다. 별도 결제 확인 후 안내하세요.');
 assert(r.before&&JSON.stringify(o.items)===JSON.stringify(r.before.items)&&o.note===r.before.note,'주문 내용이 변경되었습니다. 요청을 거절하고 새로 요청받으세요.');
 assert(!['cooking','done'].includes(o.status)||c.confirmCooking===true,'조리 진행 여부를 확인하고 승인하세요.');
 if(r.kind==='cancel')o.status='cancelled';else {o.items=o.items.map((item,i)=>({...item,quantity:r.quantities[i]})).filter(i=>i.quantity>0);o.note=r.changeNote;}
 r.status='completed';
 }
 r.response=text(c.note,200);r.resolvedAt=['completed','rejected'].includes(r.status)?new Date().toISOString():null;break;
 }
 case 'ackServiceRequest': {
 const r=state.serviceRequests.find(r=>r.id===c.id);assert(r&&r.status==='completed'&&r.kind!=='call','확인할 주방 변경 알림이 없습니다.');r.kitchenAcknowledgedAt??=new Date().toISOString();break;
 }
 case 'pay': {
 assert(table && table.status === 'occupied', '계산 가능한 테이블이 아닙니다.');
 assert(!state.serviceRequests.some(r=>r.visitId===table.visitId&&r.kind!=='call'&&['pending','acknowledged'].includes(r.status)), '주문 변경·취소 요청을 먼저 처리하세요.');
 const orders = unpaidOrders(state,table.visitId!);
 assert(orders.length > 0, '결제할 주문이 없습니다.');
 assert(!state.payments.some(p => p.visitId === table.visitId && p.status === 'unknown'), '결과 확인 중인 결제를 먼저 확인하세요.');
 assert(!orders.some(o => o.paymentMode === 'postpaid' && ['pending','received','cooking'].includes(o.status)), '후불 미처리 주문을 완료하거나 취소하세요.');
 assert(c.source === 'external' || c.source === 'mock', '결제 방식을 선택하세요.');
 assert(c.method && ['card','cash','transfer','other'].includes(c.method), '결제 수단을 선택하세요.');
 if(c.source === 'external') assert(c.confirmed === true, '외부 단말 또는 입금 내역에서 실제 결제를 확인하세요.');
 if(c.source === 'mock') assert(state.settings.mockEnabled && ['success','failed','unknown'].includes(c.outcome!), '모의 결제를 활성화하고 결과를 선택하세요.');
 const status = c.source === 'external' ? 'success' : c.outcome!;
 state.payments.push({id:randomUUID(),visitId:table.visitId!,orderIds:orders.map(o=>o.id),amount:total(orders),at:new Date().toISOString(),source:c.source,method:c.method,status,reference:text(c.reference),note:text(c.note,200)});
 if(status === 'success') for(const o of orders) if(o.status === 'payment_due') o.status = o.approval ? 'pending' : 'received';
 break;
 }
 case 'resolveMock': {
 const p = state.payments.find(p=>p.id === c.id);
 assert(p && p.source === 'mock' && p.status === 'unknown', '확인 가능한 모의 결제가 아닙니다.');
 assert(c.outcome === 'success' || c.outcome === 'failed', '최종 결과를 선택하세요.');
 p.status = c.outcome;
 if(p.status === 'success') for(const o of state.orders.filter(o=>p.orderIds.includes(o.id))) if(o.status === 'payment_due') o.status = o.approval ? 'pending' : 'received';
 break;
 }
 case 'leave': assert(table && table.status === 'occupied' && unpaidOrders(state,table.visitId!).length === 0 && !state.orders.some(o=>o.visitId===table.visitId && ['pending','received','cooking'].includes(o.status)), '결제와 주문 처리를 먼저 완료하세요.'); table.status = 'cleaning'; for(const r of state.serviceRequests.filter(r=>r.visitId===table.visitId&&['pending','acknowledged'].includes(r.status))){r.status='rejected';r.response='방문이 종료되어 요청을 마감했습니다.';r.resolvedAt=new Date().toISOString();} break;
 case 'clean': assert(table && table.status === 'cleaning', '정리 중인 테이블이 아닙니다.'); Object.assign(table,{status:'empty',visitId:null,guests:0,paid:false}); break;
 case 'settings': assert(typeof c.approval === 'boolean' && text(c.name), '매장명과 접수 방식을 확인하세요.'); assert(c.paymentMode === undefined || ['prepaid','postpaid'].includes(c.paymentMode), '선불 또는 후불을 선택하세요.'); assert(c.mockEnabled === undefined || typeof c.mockEnabled === 'boolean', '모의 결제 설정을 확인하세요.'); for(const key of ['reservationEarlySeatingMinutes','reservationProtectionMinutes'] as const)assert(c[key]===undefined||(Number.isInteger(c[key])&&c[key]!>=0&&c[key]!<=360),'예약 착석·보호 시간은 0~360분의 정수로 입력하세요.'); assert(c.reservationDefaultDurationMinutes===undefined||(Number.isInteger(c.reservationDefaultDurationMinutes)&&c.reservationDefaultDurationMinutes>=30&&c.reservationDefaultDurationMinutes<=360),'기본 예약 이용 시간은 30~360분의 정수로 입력하세요.'); assert(c.reservationCleanupMinutes===undefined||(Number.isInteger(c.reservationCleanupMinutes)&&c.reservationCleanupMinutes>=0&&c.reservationCleanupMinutes<=120),'테이블 정리 시간은 0~120분의 정수로 입력하세요.'); if(c.reservationCleanupMinutes!==undefined)assert(!hasUpcomingReservationConflict({...state,settings:{...state.settings,reservationCleanupMinutes:c.reservationCleanupMinutes}}),'정리 시간을 적용하면 예정된 예약이 겹칩니다. 예약 시간이나 테이블을 조정한 뒤 다시 저장하세요.'); const businessHours=c.businessHours===undefined?state.settings.businessHours:validateBusinessHours(c.businessHours); assert(!upcomingOutsideBusinessHours({...state,settings:{...state.settings,businessHours,reservationCleanupMinutes:c.reservationCleanupMinutes??state.settings.reservationCleanupMinutes}}),'영업일정을 적용하면 예정된 예약이 영업시간·브레이크타임·휴무일과 겹칩니다. 예약을 조정한 뒤 다시 저장하세요.'); state.settings = {...state.settings,businessHours,...(c.reservationCleanupMinutes!==undefined?{reservationCleanupMinutes:c.reservationCleanupMinutes}:{}),...(c.reservationDefaultDurationMinutes!==undefined?{reservationDefaultDurationMinutes:c.reservationDefaultDurationMinutes}:{}),...(c.reservationEarlySeatingMinutes!==undefined?{reservationEarlySeatingMinutes:c.reservationEarlySeatingMinutes}:{}),...(c.reservationProtectionMinutes!==undefined?{reservationProtectionMinutes:c.reservationProtectionMinutes}:{}),name:text(c.name),approval:c.approval,...(c.paymentMode ? {paymentMode:c.paymentMode}:{}),...(c.mockEnabled !== undefined ? {mockEnabled:c.mockEnabled}:{})}; break;
 case 'soldOut': { const m = state.menu.find(m => m.id === c.id); assert(m, '메뉴를 찾을 수 없습니다.'); m.soldOut = !m.soldOut; break; }
 case 'menu': assert(text(c.name) && text(c.category) && Number.isInteger(c.price) && c.price! >= 0 && c.price! <= 10000000, '메뉴명·분류·가격을 확인하세요.'); state.menu.push({id:randomUUID(),name:text(c.name),category:text(c.category),price:c.price!,soldOut:false}); break;
 case 'wait': assert(text(c.name) && Number.isInteger(c.guests) && c.guests! > 0 && c.guests! <= 20, '대기명과 인원(1~20명)을 확인하세요.'); state.waiting.push({id:randomUUID(),name:text(c.name),guests:c.guests!,status:'waiting'}); break;
 case 'waitStatus': { const w = state.waiting.find(w => w.id === c.id); assert(w && ['waiting','called'].includes(w.status) && (c.status === 'cancelled' || (w.status === 'waiting' && c.status === 'called')), '허용되지 않는 대기 변경입니다.'); w.status = c.status; break; }
 default: throw new Error('지원하지 않는 작업입니다.');
 }
 for(const t of state.tables) if(t.status === 'occupied') t.paid = unpaidOrders(state,t.visitId!).length === 0 && state.orders.some(o=>o.visitId === t.visitId);
 state.version++; state.requests.push(c.requestId); return state;
}
