import { fitsBusinessHours, upcomingBusinessWindows, BUSINESS_SEARCH_DAYS } from './business-hours';
import type { State, Reservation } from './pos';
export const activeReservation = (r:Reservation) => ['confirmed','arrived','seated'].includes(r.status);
export function overlaps(a:string,minutes:number,b:string,otherMinutes:number) {
  if(otherMinutes===0)return Date.parse(b)>=Date.parse(a)&&Date.parse(b)<Date.parse(a)+minutes*60000;
  return Date.parse(a)<Date.parse(b)+otherMinutes*60000 && Date.parse(b)<Date.parse(a)+minutes*60000;
}
function blocksTable(s:State,r:Reservation){
  return activeReservation(r)&&(r.status!=='seated'||s.settings.reservationCleanupMinutes>0||s.tables.some(t=>t.id===r.tableId&&t.visitId===r.visitId&&t.status==='occupied'));
}
// Cleanup belongs after each booking, including the candidate booking. A walk-in
// protection horizon is not a booking, so its caller opts out of candidate cleanup.
export function reservationConflict(s:State,tableId:number,at:string,duration:number,except?:string,includeCandidateCleanup=true) {
  const cleanup=s.settings.reservationCleanupMinutes;
  return s.reservations.some(r=>r.id!==except&&r.tableId===tableId&&blocksTable(s,r)&&
    overlaps(r.at,r.durationMinutes+cleanup,at,duration+(includeCandidateCleanup?cleanup:0)));
}
export function hasUpcomingReservationConflict(s:State) {
  const now=Date.now(),cleanup=s.settings.reservationCleanupMinutes;
  return s.reservations.some(r=>['confirmed','arrived'].includes(r.status)&&Date.parse(r.at)+(r.durationMinutes+cleanup)*60000>now&&
    s.reservations.some(other=>other.id!==r.id&&other.tableId===r.tableId&&blocksTable(s,other)&&Date.parse(other.at)+(other.durationMinutes+cleanup)*60000>now&&overlaps(r.at,r.durationMinutes+cleanup,other.at,other.durationMinutes+cleanup)));
}

export type ReservationAvailabilityQuery={at:string;guests:number;zoneId:string|null;durationMinutes:number;except?:string;tableId?:number};
export function validReservationQuery(q:ReservationAvailabilityQuery,now=Date.now()){
  return Number.isFinite(Date.parse(q.at))&&Number.isInteger(q.guests)&&q.guests>=1&&q.guests<=100&&
    Number.isInteger(q.durationMinutes)&&q.durationMinutes>=30&&q.durationMinutes<=360&&Date.parse(q.at)+q.durationMinutes*60000>now;
}
function reservationTableCandidates(s:State,q:ReservationAvailabilityQuery){
  return s.tables.filter(t=>t.seats>=q.guests&&(q.zoneId===null||t.zoneId===q.zoneId)&&(q.tableId===undefined||t.id===q.tableId)).sort((a,b)=>a.seats-b.seats||a.id-b.id);
}
export function hasReservationCapacity(s:State,q:ReservationAvailabilityQuery){return reservationTableCandidates(s,q).length>0;}
export function availableReservationTables(s:State,q:ReservationAvailabilityQuery){
  if(!validReservationQuery(q)||!fitsBusinessHours(s.settings.businessHours,q.at,q.durationMinutes+s.settings.reservationCleanupMinutes))return [];
  return reservationTableCandidates(s,q).filter(t=>!reservationConflict(s,t.id,q.at,q.durationMinutes,q.except));
}
export function nextReservationTimes(s:State,q:ReservationAvailabilityQuery,limit=3){
  if(!validReservationQuery(q)||availableReservationTables(s,q).length)return [];
  const tables=new Set(reservationTableCandidates(s,q).map(t=>t.id));
  if(!tables.size)return [];
  // Check cleanup ends and each operating segment's opening (including after a break).
  // Round up to form precision so applying a suggestion cannot truncate into a conflict.
  const releaseTimes=s.reservations.filter(r=>r.id!==q.except&&tables.has(r.tableId)&&blocksTable(s,r)).map(r=>Math.ceil((Date.parse(r.at)+(r.durationMinutes+s.settings.reservationCleanupMinutes)*60000)/60000)*60000);
  const hours=s.settings.businessHours;
  const openingTimes=hours.enabled?upcomingBusinessWindows(hours,q.at).map(w=>w.start):[];
  const times=Array.from(new Set([...releaseTimes,...openingTimes].filter(t=>t>Date.parse(q.at)&&(!hours.enabled||t<=Date.parse(q.at)+BUSINESS_SEARCH_DAYS*86400000)))).sort((a,b)=>a-b);
  const result:{at:string;tableIds:number[]}[]=[];
  for(const time of times){const at=new Date(time).toISOString();const available=availableReservationTables(s,{...q,at});if(available.length)result.push({at,tableIds:available.map(t=>t.id)});if(result.length>=Math.max(1,Math.min(limit,3)))break;}
  return result;
}
