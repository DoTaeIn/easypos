'use client';
import { useEffect,useState } from 'react';
import type { BusinessDay,State } from '@/app/lib/pos';
import { validateBusinessHours,validBusinessDate } from '@/app/lib/business-hours';
export function BusinessHoursSettings({settings,disabled,command}:{settings:State['settings'];disabled:boolean;command:(type:string,body:Record<string,unknown>)=>Promise<boolean>}){
 const signature=JSON.stringify(settings.businessHours);const [draft,setDraft]=useState(settings.businessHours);const [date,setDate]=useState('');const [error,setError]=useState('');const [saved,setSaved]=useState(false);
 useEffect(()=>setDraft(JSON.parse(signature)),[signature]);
 function day(index:number,patch:Partial<BusinessDay>){setSaved(false);setDraft({...draft,week:draft.week.map((d,i)=>i===index?{...d,...patch}:d)});}
 return <section className="reservation-panel business-hours-settings"><h2>영업시간·브레이크타임·휴무일</h2><p>한국 시간 기준입니다. 이용 시간과 테이블 정리 시간이 모두 영업시간 안에 들어가야 예약할 수 있습니다.</p>
 <form onSubmit={async e=>{e.preventDefault();setSaved(false);setError('');try{const businessHours=validateBusinessHours(draft);if(await command('settings',{name:settings.name,approval:settings.approval,businessHours}))setSaved(true);}catch(e){setError(e instanceof Error?e.message:'영업일정을 확인하세요.');}}}>
 <fieldset disabled={disabled}><label className="hours-check"><input type="checkbox" checked={draft.enabled} onChange={e=>{setDraft({...draft,enabled:e.target.checked});setSaved(false);}}/>예약에 영업일정 적용</label><p>기존 예약 동작을 유지하기 위해 초기에는 꺼져 있습니다. 설정 후 켜서 저장하세요.</p>
 <div className="hours-days">{['일','월','화','수','목','금','토'].map((name,index)=>{const d=draft.week[index];return <div className="hours-day" key={index}><strong>{name}요일</strong><label className="hours-check"><input type="checkbox" aria-label={`${name}요일 정기 휴무`} checked={d.closed} onChange={e=>day(index,{closed:e.target.checked})}/>정기 휴무</label>
 <label>영업 시작<input aria-label={`${name}요일 영업 시작`} type="time" value={d.open} disabled={d.closed} onChange={e=>day(index,{open:e.target.value})}/></label><label>영업 종료<input aria-label={`${name}요일 영업 종료`} type="time" value={d.close==='24:00'?'00:00':d.close} disabled={d.closed} onChange={e=>day(index,{close:e.target.value})}/></label>
 <label className="hours-check"><input type="checkbox" aria-label={`${name}요일 브레이크타임 사용`} checked={d.breakStart!==null} disabled={d.closed} onChange={e=>day(index,{breakStart:e.target.checked?'15:00':null,breakEnd:e.target.checked?'17:00':null})}/>브레이크타임</label>
 {d.breakStart!==null&&<><label>휴식 시작<input aria-label={`${name}요일 브레이크타임 시작`} type="time" value={d.breakStart} disabled={d.closed} onChange={e=>day(index,{breakStart:e.target.value})}/></label><label>휴식 종료<input aria-label={`${name}요일 브레이크타임 종료`} type="time" value={d.breakEnd==='24:00'?'00:00':d.breakEnd||''} disabled={d.closed} onChange={e=>day(index,{breakEnd:e.target.value})}/></label></>}
 </div>;})}</div>
 <p>종료 시각이 시작보다 빠르거나 같으면 다음 날 종료로 계산합니다. 00:00~00:00은 24시간 영업입니다. 휴무일은 해당 날짜 00:00~24:00을 차단하며 전날의 야간 영업도 자정에 종료합니다.</p>
 <h3>날짜별 휴무</h3><div className="reservation-inline"><label>휴무 날짜<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button type="button" className="ep-btn ep-btn-secondary" disabled={!validBusinessDate(date)||draft.holidays.includes(date)||draft.holidays.length>=366} onClick={()=>{setDraft({...draft,holidays:[...draft.holidays,date].sort()});setDate('');setSaved(false);}}>휴무일 추가</button></div>
 <div className="zone-tags">{draft.holidays.map(d=><button type="button" key={d} className="ep-btn ep-btn-secondary" aria-label={`${d} 휴무 해제`} onClick={()=>{setDraft({...draft,holidays:draft.holidays.filter(v=>v!==d)});setSaved(false);}}>{d} · 해제</button>)}</div>
 <p>예정된 예약이 변경한 영업일정과 겹치면 저장을 막고 안내합니다. 먼저 예약을 조정하세요. 다음 가능 시간은 입력한 일시부터 최대 366일 안에서 찾습니다.</p><button className="primary">영업일정 저장</button></fieldset></form>
 {error&&<p role="alert" className="menu-photo-error">{error}</p>}{saved&&<p role="status">영업일정을 저장했습니다. 예약 가능 시간에 바로 반영됩니다.</p>}</section>;
}
