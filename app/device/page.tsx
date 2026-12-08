'use client';
import { useState } from 'react';
import '../maintenance/maintenance.css';
export default function Pair(){
 const [code,setCode]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 return <main className="storage-page registration-page"><h1>테이블 기기 등록</h1><p>직원이 발급한 1회용 코드를 입력하세요. 직원 비밀번호는 입력하지 않습니다.</p>{error&&<p role="alert" className="error">{error}</p>}<form className="panel" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await fetch('/api/device/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:code.trim()})});const d=await r.json();if(!r.ok)throw new Error(d.error);window.location.assign(d.kind==='mobile'?'/qr':'/tablet');}catch(e){setError(e instanceof Error?e.message:'등록할 수 없습니다.');setBusy(false);}}}><label>등록 코드 <input required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={12} minLength={12} value={code} onChange={e=>setCode(e.target.value)} disabled={busy}/></label><button className="primary" disabled={busy}>{busy?'등록 중':'기기 등록'}</button></form></main>;
}
