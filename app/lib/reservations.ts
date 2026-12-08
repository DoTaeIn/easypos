import { fitsBusinessHours } from './business-hours';
import { randomUUID } from 'node:crypto';
import type { State, Reservation } from './pos';
import { availableReservationTables, reservationConflict } from './reservation-availability';
export { reservationConflict } from './reservation-availability';
function check(value:unknown,message:string):asserts value { if(!value)throw new Error(message); }
export function reservationCommand(s:State,c:Record<string,unknown>) {
 const text=(v:unknown,max=100)=>typeof v==='string'?v.trim().slice(0,max):'';
 if(c.type==='zone') {
  const name=text(c.name,40);check(name,'구역 이름을 입력하세요.');
  check(!s.zones.some(z=>z.name===name&&z.id!==c.id),'같은 이름의 구역이 있습니다.');
  if(c.id){const z=s.zones.find(z=>z.id===c.id);check(z,'구역을 찾을 수 없습니다.');z.name=name;}
  else s.zones.push({id:randomUUID(),name});
 } else if(c.type==='tableZone') {
  const table=s.tables.find(t=>t.id===c.tableId);check(table,'테이블을 찾을 수 없습니다.');
  check(c.zoneId===null||s.zones.some(z=>z.id===c.zoneId),'구역을 확인하세요.');
  check(!s.reservations.some(r=>r.tableId===table.id&&['confirmed','arrived'].includes(r.status)&&Date.parse(r.at)+r.durationMinutes*60000>Date.now()),'예정된 예약을 다른 테이블로 변경하거나 취소한 뒤 구역을 바꾸세요.');
  table.zoneId=c.zoneId as string|null;
 } else if(c.type==='reservation') {
  const old=c.id?s.reservations.find(r=>r.id===c.id):undefined;
  check(!c.id||old,'예약을 찾을 수 없습니다.');check(!old||['confirmed','arrived'].includes(old.status),'종료된 예약은 변경할 수 없습니다.');
  const durationMinutes=c.durationMinutes===undefined?(old?.durationMinutes??s.settings.reservationDefaultDurationMinutes):c.durationMinutes;
  const name=text(c.name),phone=text(c.phone,40),note=text(c.note,200);
  check(name,'예약자 이름을 입력하세요.');
  check(Number.isInteger(c.guests)&&Number(c.guests)>0&&Number(c.guests)<=100,'예약 인원을 확인하세요.');
  check(typeof c.at==='string'&&/Z$|[+-]\d\d:\d\d$/.test(c.at)&&Number.isFinite(Date.parse(c.at)),'예약 일시를 확인하세요.');
  check(Number.isInteger(durationMinutes)&&Number(durationMinutes)>=30&&Number(durationMinutes)<=360,'예상 이용 시간은 30~360분입니다.');
  check(Date.parse(c.at)+Number(durationMinutes)*60000>Date.now(),'이미 이용 시간이 끝난 예약은 등록할 수 없습니다.');
  const zoneId=c.zoneId===null?null:text(c.zoneId);
  check(zoneId===null||s.zones.some(z=>z.id===zoneId),'예약 구역을 확인하세요.');
  check(c.tableId===undefined||(Number.isInteger(c.tableId)&&Number(c.tableId)>0),'예약 테이블을 확인하세요.');
  check(fitsBusinessHours(s.settings.businessHours,c.at,Number(durationMinutes)+s.settings.reservationCleanupMinutes),'이용·정리 시간이 영업시간 밖이거나 브레이크타임·휴무일과 겹칩니다. 다른 시간을 선택하세요.');
  const table=availableReservationTables(s,{at:c.at,guests:Number(c.guests),zoneId,durationMinutes:Number(durationMinutes),except:old?.id,tableId:c.tableId as number|undefined})[0];
  check(table,'해당 구역·인원·시간에 정리 시간을 포함해 예약 가능한 테이블이 없습니다.');
  const data={name,phone,note,guests:Number(c.guests),zoneId,tableId:table.id,at:new Date(c.at).toISOString(),durationMinutes:Number(durationMinutes)};
  if(old)Object.assign(old,data);else s.reservations.push({id:randomUUID(),...data,status:'confirmed',visitId:null,createdAt:new Date().toISOString(),seatedAt:null});
 } else if(c.type==='reservationStatus') {
  const r=s.reservations.find(r=>r.id===c.id);check(r&&['confirmed','arrived'].includes(r.status),'이미 처리되었거나 없는 예약입니다.');
  check(['arrived','cancelled','no_show'].includes(String(c.status)),'예약 상태를 확인하세요.');
  check(c.status!=='arrived'||r.status==='confirmed','이미 도착 처리했습니다.');
  check(c.status!=='no_show'||Date.parse(r.at)<=Date.now(),'예약 시간이 지난 뒤 미방문 처리하세요.');
  r.status=c.status as Reservation['status'];
 } else if(c.type==='seatReservation') {
  const r=s.reservations.find(r=>r.id===c.id);check(r&&['confirmed','arrived'].includes(r.status),'착석 가능한 예약이 아닙니다.');
  check(Date.parse(r.at)<=Date.now()+s.settings.reservationEarlySeatingMinutes*60000&&Date.parse(r.at)+r.durationMinutes*60000>Date.now(),`예약 시작 ${s.settings.reservationEarlySeatingMinutes}분 전부터 이용 종료 시간 전까지 착석할 수 있습니다.`);
  check(fitsBusinessHours(s.settings.businessHours,new Date().toISOString(),(Date.parse(r.at)+r.durationMinutes*60000-Date.now())/60000+s.settings.reservationCleanupMinutes),'현재 영업시간이 아니거나 브레이크타임·휴무일입니다. 영업일정을 확인하세요.');
  const table=s.tables.find(t=>t.id===(c.tableId||r.tableId));
  check(table&&table.status==='empty','빈 테이블을 선택하세요.');check(table.seats>=r.guests,'테이블 정원이 부족합니다.');
  check(r.zoneId===null||table.zoneId===r.zoneId,'예약한 구역의 테이블을 선택하세요.');
  check(!reservationConflict(s,table.id,r.at,r.durationMinutes,r.id),'정리 시간을 포함해 다른 예약과 시간이 겹치는 테이블입니다.');
  // Early seating must not occupy another reservation's remaining interval.
  check(!reservationConflict(s,table.id,new Date().toISOString(),Math.max(1,(Date.parse(r.at)+r.durationMinutes*60000-Date.now())/60000),r.id),'현재 시간에 다른 예약 또는 정리 시간이 있는 테이블입니다.');
  const visitId=randomUUID();Object.assign(table,{status:'occupied',visitId,guests:r.guests,paid:false});
  Object.assign(r,{status:'seated',tableId:table.id,visitId,seatedAt:new Date().toISOString()});
 } else throw new Error('지원하지 않는 예약 작업입니다.');
}
