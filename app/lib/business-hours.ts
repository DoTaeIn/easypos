import type { BusinessHours, State } from './pos';
const MINUTE=60000,DAY=86400000,KST=9*60*MINUTE;
export const BUSINESS_SEARCH_DAYS=366;
export function defaultBusinessHours():BusinessHours{return {enabled:false,week:Array.from({length:7},()=>({closed:false,open:'09:00',close:'22:00',breakStart:null,breakEnd:null})),holidays:[]};}
function minutes(value:unknown,end=false):number {
 if(typeof value!=='string'||!/^\d{2}:\d{2}$/.test(value))return NaN;
 const [h,m]=value.split(':').map(Number);return m<60&&((h<24)||(end&&h===24&&m===0))?h*60+m:NaN;
}
export function validBusinessDate(date:unknown):date is string{return typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;}
export function validateBusinessHours(value:unknown):BusinessHours {
 const bad=()=>{throw new Error('영업일정 형식을 확인하세요. 영업시간과 브레이크타임은 올바른 시각으로 입력하고 브레이크타임은 영업시간 안에 두세요.');};
 if(!value||typeof value!=='object')return bad();const v=value as BusinessHours;
 if(typeof v.enabled!=='boolean'||!Array.isArray(v.week)||v.week.length!==7||!Array.isArray(v.holidays)||v.holidays.length>366||v.holidays.some(d=>!validBusinessDate(d))||new Set(v.holidays).size!==v.holidays.length)return bad();
 for(const d of v.week){if(!d||typeof d.closed!=='boolean')return bad();const open=minutes(d.open),rawClose=minutes(d.close,true);if(!Number.isFinite(open)||!Number.isFinite(rawClose))return bad();const close=rawClose<=open?rawClose+1440:rawClose;
  if(d.breakStart===null&&d.breakEnd===null)continue;
  let start=minutes(d.breakStart),end=minutes(d.breakEnd,true);if(!Number.isFinite(start)||!Number.isFinite(end))return bad();if(start<open)start+=1440;if(end<=start)end+=1440;if(start<open||end>close||end<=start||(start===open&&end===close))return bad();
 }
 return structuredClone(v);
}
export function businessDate(at:number){return new Date(at+KST).toISOString().slice(0,10);}
const midnight=(date:string)=>Date.parse(date+'T00:00:00+09:00');
function closedDate(h:BusinessHours,date:string){if(!validBusinessDate(date))return true;return h.holidays.includes(date)||h.week[new Date(date+'T00:00:00Z').getUTCDay()].closed;}
export function businessWindows(h:BusinessHours,date:string):{start:number;end:number}[]{
 if(!validBusinessDate(date))return [];
 if(!h.enabled)return [{start:midnight(date),end:midnight(date)+DAY}];
 if(closedDate(h,date))return [];
 const base=midnight(date),d=h.week[new Date(date+'T00:00:00Z').getUTCDay()],open=minutes(d.open);let close=minutes(d.close,true);if(close<=open)close+=1440;
 let spans=[{start:base+open*MINUTE,end:base+close*MINUTE}];
 if(d.breakStart!==null&&d.breakEnd!==null){let start=minutes(d.breakStart),end=minutes(d.breakEnd,true);if(start<open)start+=1440;if(end<=start)end+=1440;spans=[{start:base+open*MINUTE,end:base+start*MINUTE},{start:base+end*MINUTE,end:base+close*MINUTE}];}
 // A closed calendar date blocks 00:00–24:00, including an overnight carry-over.
 if(closedDate(h,businessDate(base+DAY)))spans=spans.map(w=>({...w,end:Math.min(w.end,base+DAY)}));
 return spans.filter(w=>w.end>w.start);
}
export function fitsBusinessHours(h:BusinessHours,at:string,totalMinutes:number){
 if(!h.enabled)return true;const start=Date.parse(at),end=start+totalMinutes*MINUTE;if(!Number.isFinite(start)||!Number.isFinite(end)||totalMinutes<=0)return false;
 const date=businessDate(start);if(!validBusinessDate(date))return false;const base=midnight(date);
 const windows=[-1,0,1].flatMap(offset=>businessWindows(h,businessDate(base+offset*DAY))).sort((a,b)=>a.start-b.start);
 let covered=start;for(const w of windows){if(w.end<=covered)continue;if(w.start>covered)break;covered=Math.max(covered,w.end);if(covered>=end)return true;}return false;
}
export function upcomingOutsideBusinessHours(s:State){return s.settings.businessHours.enabled&&s.reservations.some(r=>['confirmed','arrived'].includes(r.status)&&Date.parse(r.at)+(r.durationMinutes+s.settings.reservationCleanupMinutes)*MINUTE>Date.now()&&!fitsBusinessHours(s.settings.businessHours,r.at,r.durationMinutes+s.settings.reservationCleanupMinutes));}
export function upcomingBusinessWindows(h:BusinessHours,at:string){
 const start=Date.parse(at);if(!Number.isFinite(start)||!validBusinessDate(businessDate(start)))return [];const base=midnight(businessDate(start));const result:{start:number;end:number}[]=[];
 for(let day=-1;day<=BUSINESS_SEARCH_DAYS;day++)result.push(...businessWindows(h,businessDate(base+day*DAY)));
 return result.filter(w=>w.end>start).sort((a,b)=>a.start-b.start);
}
