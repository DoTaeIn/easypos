import { createHash } from 'node:crypto';
import { Device } from './device-store';
import { State } from './pos';
import { apply } from './pos-engine';
export function customerState(state:State,device:Device):State {
 const table=state.tables.find(t=>t.id===device.tableId);
 if(!table)throw new Error('등록된 테이블이 없습니다. 직원에게 문의하세요.');
 if(device.kind==='mobile' && (table.visitId!==device.visitId||table.status!=='occupied'))throw new Error('방문이 종료되었습니다. 직원에게 새 등록 코드를 요청하세요.');
 return {version:state.version,settings:{name:state.settings.name,approval:state.settings.approval,paymentMode:state.settings.paymentMode,mockEnabled:false,reservationEarlySeatingMinutes:state.settings.reservationEarlySeatingMinutes,reservationProtectionMinutes:state.settings.reservationProtectionMinutes,reservationDefaultDurationMinutes:state.settings.reservationDefaultDurationMinutes,reservationCleanupMinutes:state.settings.reservationCleanupMinutes,businessHours:state.settings.businessHours},tables:[table],menu:state.menu,orders:table.status==='occupied'?state.orders.filter(o=>o.tableId===table.id&&o.visitId===table.visitId):[],payments:[],waiting:[],zones:[],reservations:[],serviceRequests:state.serviceRequests.filter(r=>r.tableId===table.id&&r.visitId===table.visitId&&table.status==='occupied'),requests:[]};
}
export function customerOrder(state:State,device:Device,command:unknown):State {
 const visible=customerState(state,device);const table=visible.tables[0];
 if(!command||typeof command!=='object')throw new Error('올바르지 않은 요청입니다.');
 const c=command as Record<string,unknown>;
 if(c.type!=='order'&&c.type!=='serviceRequest')throw new Error('손님 기기는 주문과 직원 요청만 할 수 있습니다.');
 if(c.tableId!==device.tableId||c.visitId!==table.visitId||!table.visitId||table.status!=='occupied')throw new Error('현재 방문과 테이블을 확인하세요.');
 if(typeof c.requestId!=='string'||!c.requestId||c.requestId.length>100)throw new Error('요청 식별자가 필요합니다.');
 const requestId='customer:'+createHash('sha256').update(device.id+':'+c.requestId).digest('hex');
 return apply(state,{type:c.type,tableId:device.tableId,version:c.version as number,requestId,items:c.items as {id:string;quantity:number}[],note:c.note as string,kind:c.kind as 'call'|'change'|'cancel',id:c.id as string,message:c.message as string,quantities:c.quantities as number[],changeNote:c.changeNote as string});
}
