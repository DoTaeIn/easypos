'use client';
import { useState, useEffect } from 'react';
import { Reservation, State } from '@/app/lib/pos';
import { fitsBusinessHours } from '@/app/lib/business-hours';
import { hasReservationCapacity, availableReservationTables, nextReservationTimes, validReservationQuery, reservationConflict } from '@/app/lib/reservation-availability';
import { reservationLabel } from '@/app/lib/reservations-display';
import './reservations.css';
type Props={state:State;disabled:boolean;command:(type:string,body:Record<string,unknown>)=>Promise<boolean>};
export const localDate=(at=new Date().toISOString())=>new Date(at).toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
function localInput(at:string){const d=new Date(at);return `${localDate(at)}T${d.toLocaleTimeString('sv-SE',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})}`;}
function nextTime(){return localInput(new Date(Math.ceil((Date.now()+15*60000)/(15*60000))*15*60000).toISOString());}
export function ZoneSettings({state,disabled,command}:Props){
 const [name,setName]=useState('');const [edit,setEdit]=useState<string|null>(null);
 return <section className="reservation-panel"><h2>좌석 구역 설정</h2><p>홀·창가·룸 등 구역을 만들고 테이블을 연결하세요. 예정 예약이 있는 테이블은 예약을 먼저 옮겨야 합니다.</p>
 <form className="reservation-inline" onSubmit={async e=>{e.preventDefault();if(await command('zone',{id:edit||undefined,name})){setName('');setEdit(null);}}}>
 <label>구역 이름<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)} placeholder="예: 창가" disabled={disabled}/></label><button className="ep-btn ep-btn-primary" disabled={disabled}>{edit?'이름 저장':'구역 추가'}</button>{edit&&<button type="button" className="ep-btn ep-btn-secondary" onClick={()=>{setEdit(null);setName('');}}>취소</button>}</form>
 <div className="zone-tags">{state.zones.map(z=><button key={z.id} className="ep-btn ep-btn-secondary" disabled={disabled} onClick={()=>{setEdit(z.id);setName(z.name);}}>{z.name} · 이름 변경</button>)}</div>
 <div className="zone-table-grid">{state.tables.map(t=><label key={t.id}><b>{t.id}번 테이블 <small>{t.seats}인석</small></b><select aria-label={`${t.id}번 테이블 구역`} value={t.zoneId||''} disabled={disabled} onChange={e=>void command('tableZone',{tableId:t.id,zoneId:e.target.value||null})}><option value="">미지정</option>{state.zones.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select></label>)}</div></section>;
}
export function Reservations({state,disabled,command,canManage=false,onSeated}:Props&{canManage?:boolean;onSeated?:(id:number)=>void}){
 const [day,setDay]=useState(localDate());const [all,setAll]=useState(false);const [editing,setEditing]=useState<string|null>(null);
 const [name,setName]=useState('');const [phone,setPhone]=useState('');const [guests,setGuests]=useState(2);const [at,setAt]=useState(nextTime());const [duration,setDuration]=useState(state.settings.reservationDefaultDurationMinutes);const [durationEdited,setDurationEdited]=useState(false);const [zone,setZone]=useState('');const [table,setTable]=useState('');const [note,setNote]=useState('');const [targets,setTargets]=useState<Record<string,string>>({});
 const [notice,setNotice]=useState('');
 useEffect(()=>{if(!editing&&!durationEdited)setDuration(state.settings.reservationDefaultDurationMinutes);},[state.settings.reservationDefaultDurationMinutes,editing,durationEdited]);
 function clear(){setDuration(state.settings.reservationDefaultDurationMinutes);setDurationEdited(false);setEditing(null);setName('');setPhone('');setNote('');setAt(nextTime());setTable('');setNotice('');}
 function edit(r:Reservation){setEditing(r.id);setName(r.name);setPhone(r.phone);setGuests(r.guests);setAt(localInput(r.at));setDuration(r.durationMinutes);setZone(r.zoneId||'');setTable(String(r.tableId));setNote(r.note);setNotice('');}
 const parsedAt=Date.parse(at+'+09:00');
 const query={at:Number.isFinite(parsedAt)?new Date(parsedAt).toISOString():'',guests,zoneId:zone||null,durationMinutes:duration,except:editing||undefined};
 const queryValid=validReservationQuery(query);
 const availableTables=availableReservationTables(state,query);
 const suggestions=nextReservationTimes(state,query);
 const withinHours=queryValid&&fitsBusinessHours(state.settings.businessHours,query.at,duration+state.settings.reservationCleanupMinutes);
 const selectedAvailable=table===''||availableTables.some(t=>t.id===Number(table));
 useEffect(()=>{if(table&&!selectedAvailable)setTable('');},[table,selectedAvailable]);
 const list=state.reservations.filter(r=>(!day||localDate(r.at)===day)&&(all||['confirmed','arrived'].includes(r.status))).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
 return <div className="reservation-workspace">
 {canManage&&<section className="reservation-panel"><h2>{editing?'예약 변경':'예약 등록'}</h2><p>매장 시간(한국) 기준입니다. 구역 선택 후 테이블을 자동 배정하거나 직접 지정할 수 있습니다.</p>
 <form onSubmit={async e=>{e.preventDefault();if(!queryValid||!availableTables.length||!selectedAvailable)return;const iso=new Date(at+'+09:00').toISOString();if(await command('reservation',{id:editing||undefined,name,phone,guests,at:iso,durationMinutes:duration,zoneId:zone||null,tableId:table?Number(table):undefined,note})){setDay(localDate(iso));clear();setNotice(editing?'예약을 변경했습니다.':'예약을 등록했습니다.');}}}>
 <fieldset disabled={disabled}><div className="reservation-fields">
 <label>예약자 이름<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label><label>연락처 (선택)<input type="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
 <label>예약 일시<input type="datetime-local" required value={at} onChange={e=>setAt(e.target.value)}/></label><label>인원<input type="number" required min={1} max={100} value={guests} onChange={e=>{setGuests(Number(e.target.value));setTable('');}}/></label>
 <label>좌석 구역<select value={zone} onChange={e=>{setZone(e.target.value);setTable('');}}><option value="">구역 무관</option>{state.zones.map(z=><option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
 <label>예약 테이블<select disabled={!queryValid||!availableTables.length} value={selectedAvailable?table:''} onChange={e=>setTable(e.target.value)}><option value="">{availableTables.length?`가능한 테이블 자동 배정 (${availableTables.length}개)`:'예약 가능한 테이블 없음'}</option>{availableTables.map(t=><option key={t.id} value={t.id}>{t.id}번 · {t.seats}인석</option>)}</select></label>
 <label>예상 이용 시간 (분)<input type="number" min={30} max={360} required value={duration} onChange={e=>{setDurationEdited(true);setDuration(Number(e.target.value));}}/></label><label>메모 (선택)<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label>
 </div>
 <div className={`reservation-availability ${queryValid&&!availableTables.length?'is-full':''}`} role="status" aria-live="polite">
 {!queryValid?<p>예약 일시·인원·이용 시간을 확인하세요. 이용 시간이 이미 끝난 예약은 등록할 수 없습니다.</p>:availableTables.length?<p>이용 {duration}분 + 정리 {state.settings.reservationCleanupMinutes}분 기준 · 예약 가능한 테이블 {availableTables.length}개</p>:<><p>{withinHours?'선택한 시간·인원·구역에 예약 가능한 테이블이 없습니다.':'이용·정리 시간이 영업시간 밖이거나 브레이크타임·휴무일과 겹칩니다.'}</p>
 {suggestions.length?<><b>다음 예약 가능한 시간</b><div className="reservation-suggestions">{suggestions.map(option=><button key={option.at} type="button" className="ep-btn ep-btn-secondary" onClick={()=>{setAt(localInput(option.at));setTable('');}}>{new Date(option.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})} · {option.tableIds.length}개 테이블</button>)}</div></>:<p>{hasReservationCapacity(state,query)?'향후 366일 안에 가능한 시간이 없습니다. 영업일정이나 이용 시간을 확인해 주세요.':'이 인원과 구역에 맞는 테이블이 없습니다. 인원이나 구역을 바꿔 주세요.'}</p>}</>}
 <small>영업일정과 예약·정리 시간을 반영합니다. 실제 착석 시 빈자리를 확인하며 저장할 때 다시 검사합니다.</small>
 </div><div className="reservation-actions"><button disabled={!queryValid||!availableTables.length||!selectedAvailable} className="ep-btn ep-btn-primary">{editing?'예약 변경 저장':'예약 등록'}</button>{editing&&<button type="button" className="ep-btn ep-btn-secondary" onClick={clear}>변경 취소</button>}</div></fieldset></form>{notice&&<p role="status">{notice}</p>}</section>}
 <section className="reservation-panel"><div className="reservation-list-head"><div><h2>예약 목록</h2><p>도착을 확인한 뒤 착석 처리하세요. 예약 테이블은 시작 {state.settings.reservationProtectionMinutes}분 전부터 일반 착석이 제한됩니다. 정리 시간 {state.settings.reservationCleanupMinutes}분도 예약 간격에 포함합니다.</p></div><label>예약 날짜<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label><label className="reservation-check"><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/>완료·취소 포함</label></div>
 {!list.length&&<p className="reservation-empty">해당 날짜의 예약이 없습니다.</p>}
 {list.map(r=>{const active=['confirmed','arrived'].includes(r.status);const selected=Number(targets[r.id]||r.tableId);const t=state.tables.find(t=>t.id===selected);const window=Date.parse(r.at)<=Date.now()+state.settings.reservationEarlySeatingMinutes*60000&&Date.parse(r.at)+r.durationMinutes*60000>Date.now();const hoursAllowSeating=fitsBusinessHours(state.settings.businessHours,new Date().toISOString(),(Date.parse(r.at)+r.durationMinutes*60000-Date.now())/60000+state.settings.reservationCleanupMinutes);const conflict=reservationConflict(state,selected,r.at,r.durationMinutes,r.id)||(window&&reservationConflict(state,selected,new Date().toISOString(),Math.max(1,(Date.parse(r.at)+r.durationMinutes*60000-Date.now())/60000),r.id));return <article key={r.id} className={`reservation-card status-${r.status}`}>
 <header><div><strong>{new Date(r.at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})} · {r.name}</strong><span>{reservationLabel[r.status]}</span></div><b>{r.guests}명 · {r.tableId}번 테이블</b></header>
 <p>{state.zones.find(z=>z.id===r.zoneId)?.name||'구역 무관'} · 이용 {r.durationMinutes}분 + 정리 {state.settings.reservationCleanupMinutes}분{r.phone&&` · ${r.phone}`}</p>{(active||r.status==='seated')&&<p>정리 완료 예정: {new Date(Date.parse(r.at)+(r.durationMinutes+state.settings.reservationCleanupMinutes)*60000).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}</p>}{r.note&&<p className="reservation-note">{r.note}</p>}
 {active&&<fieldset disabled={disabled}><div className="reservation-actions">{r.status==='confirmed'&&<button className="ep-btn ep-btn-secondary" onClick={()=>void command('reservationStatus',{id:r.id,status:'arrived'})}>도착 확인</button>}
 <select aria-label={`${r.name} 착석 테이블`} value={selected} onChange={e=>setTargets({...targets,[r.id]:e.target.value})}>{state.tables.filter(t=>t.seats>=r.guests&&(!r.zoneId||t.zoneId===r.zoneId)).map(t=><option key={t.id} value={t.id}>{t.id}번 · {t.status==='empty'?'빈자리':t.status==='cleaning'?'정리 중':'이용 중'}</option>)}</select>
 <button className="ep-btn ep-btn-primary" disabled={!window||t?.status!=='empty'||conflict||!hoursAllowSeating} onClick={async()=>{if(await command('seatReservation',{id:r.id,tableId:selected})){onSeated?.(selected);}}}>착석 · 방문 시작</button>
 {canManage&&<button className="ep-btn ep-btn-secondary" onClick={()=>edit(r)}>예약 변경</button>}
 <button className="ep-btn ep-btn-ghost" onClick={()=>void command('reservationStatus',{id:r.id,status:'cancelled'})}>예약 취소</button><button className="ep-btn ep-btn-ghost" disabled={Date.parse(r.at)>Date.now()} onClick={()=>void command('reservationStatus',{id:r.id,status:'no_show'})}>미방문</button></div>
 {window&&!hoursAllowSeating&&<small>현재는 영업시간 밖이거나 브레이크타임·휴무일입니다.</small>}{conflict&&<small>선택한 테이블에 정리 시간을 포함해 겹치는 다른 예약이 있습니다.</small>}{!window&&<small>예약 시작 {state.settings.reservationEarlySeatingMinutes}분 전부터 이용 종료 시간 전까지 착석할 수 있습니다.</small>}{t?.status!=='empty'&&<small>예약 테이블이 사용 중입니다. 정리 후 착석하거나 같은 구역의 다른 빈자리를 선택하세요.</small>}</fieldset>}
 {r.status==='seated'&&<small>착석 {r.seatedAt&&new Date(r.seatedAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})} · 방문 기록 연결됨</small>}
 </article>;})}</section></div>;
}
