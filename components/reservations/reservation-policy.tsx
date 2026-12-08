'use client';
import { useState, useEffect } from 'react';
import type { State } from '@/app/lib/pos';

export function ReservationPolicy({settings,disabled,command}:{settings:State['settings'];disabled:boolean;command:(type:string,body:Record<string,unknown>)=>Promise<boolean>}){
 const [early,setEarly]=useState(String(settings.reservationEarlySeatingMinutes));
 const [protection,setProtection]=useState(String(settings.reservationProtectionMinutes));
 const [duration,setDuration]=useState(String(settings.reservationDefaultDurationMinutes));
 useEffect(()=>setDuration(String(settings.reservationDefaultDurationMinutes)),[settings.reservationDefaultDurationMinutes]);
 const [cleanup,setCleanup]=useState(String(settings.reservationCleanupMinutes));
 useEffect(()=>setCleanup(String(settings.reservationCleanupMinutes)),[settings.reservationCleanupMinutes]);
 const [saved,setSaved]=useState(false);
 useEffect(()=>{setEarly(String(settings.reservationEarlySeatingMinutes));setProtection(String(settings.reservationProtectionMinutes));},[settings.reservationEarlySeatingMinutes,settings.reservationProtectionMinutes]);
 return <section className="reservation-panel"><h2>예약 이용·정리·착석 시간</h2>
 <p>현재 기준: 예약 시작 {settings.reservationEarlySeatingMinutes}분 전 조기 착석 허용 · {settings.reservationProtectionMinutes}분 전부터 일반 착석 제한</p>
 <form onSubmit={async e=>{e.preventDefault();setSaved(false);if(await command('settings',{name:settings.name,approval:settings.approval,reservationEarlySeatingMinutes:Number(early),reservationProtectionMinutes:Number(protection),reservationDefaultDurationMinutes:Number(duration),reservationCleanupMinutes:Number(cleanup)}))setSaved(true);}}>
 <fieldset disabled={disabled}><div className="reservation-fields">
 <label>기본 예약 이용 시간 (분)<input required type="number" min={30} max={360} step={1} value={duration} onChange={e=>{setDuration(e.target.value);setSaved(false);}}/></label>
 <label>테이블 정리 시간 (분)<input required type="number" min={0} max={120} step={1} value={cleanup} onChange={e=>{setCleanup(e.target.value);setSaved(false);}}/></label>
 <label>조기 착석 허용 시간 (분)<input required type="number" min={0} max={360} step={1} value={early} onChange={e=>{setEarly(e.target.value);setSaved(false);}}/></label>
 <label>일반 착석 예약 보호 시간 (분)<input required type="number" min={0} max={360} step={1} value={protection} onChange={e=>{setProtection(e.target.value);setSaved(false);}}/></label>
 </div><p>정리 시간은 0~120분으로 설정합니다. 예약 이용 종료 뒤 정리 시간까지 지나야 다음 예약을 받을 수 있습니다. 기존 예약과도 비교하며, 설정 변경으로 예정 예약이 겹치면 저장을 막고 안내합니다.</p><p>기본 이용 시간은 30~360분이며 새 예약에 적용됩니다. 예약마다 개별 변경할 수 있습니다. 착석·보호 시간은 각각 0~360분으로 설정합니다. 조기 착석 0분은 예약 시각부터, 보호 시간 0분은 예약 시작 시각부터 이용 종료와 정리 시간이 끝날 때까지 일반 착석을 제한합니다.</p><p>착석·보호 시간은 저장 즉시 기존 예약과 새 예약에 적용됩니다. 이미 착석한 손님과 예약별 예상 이용 시간은 유지됩니다.</p>
 <button className="primary">예약 시간 설정 저장</button></fieldset></form>{saved&&<p role="status">예약 시간 설정을 저장했습니다. POS에 바로 반영됩니다.</p>}</section>;
}
