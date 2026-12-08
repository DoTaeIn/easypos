'use client';
import { useState } from 'react';
import { State, total, unpaidOrders } from './lib/pos';
type Props = { state: State; visitId: string; tableId: number; command: (type: string, extra?: Record<string, unknown>) => Promise<boolean | undefined> };
const money = (n: number) => n.toLocaleString('ko-KR') + '원';
export default function PaymentPanel({state,visitId,tableId,command}: Props) {
 const [source,setSource] = useState('external');
 const [method,setMethod] = useState('card');
 const [outcome,setOutcome] = useState('success');
 const [reference,setReference] = useState('');
 const [note,setNote] = useState('');
 const [confirmed,setConfirmed] = useState(false);
 const orders = unpaidOrders(state,visitId);
 const records = state.payments.filter(p=>p.visitId === visitId).slice().reverse();
 const unresolved = records.some(p=>p.status === 'unknown');
 const blocked = orders.some(o=>o.paymentMode === 'postpaid' && ['pending','received','cooking'].includes(o.status));
 const mock = source === 'mock';
 return <section className="payment-panel"><h3>결제 확인 · 미결제 {money(total(orders))}</h3>
 {orders.length>0&&<><label>처리 방식<select value={source} onChange={e=>{setSource(e.target.value);setConfirmed(false);}}><option value="external">외부 결제 확인 기록</option>{state.settings.mockEnabled&&<option value="mock">모의 결제 · 실제 청구 없음</option>}</select></label>
 <label>결제 수단<select value={method} onChange={e=>setMethod(e.target.value)}><option value="card">카드</option><option value="cash">현금</option><option value="transfer">계좌이체</option><option value="other">기타</option></select></label>
 {mock?<><p className="note">테스트 전용입니다. 실제 결제·매출에 포함되지 않습니다.</p><label>모의 결과<select value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="success">성공</option><option value="failed">실패</option><option value="unknown">응답 없음 · 결과 확인 필요</option></select></label></>:<><label>승인번호 또는 참조값 (선택)<input maxLength={100} value={reference} onChange={e=>setReference(e.target.value)} placeholder="카드번호는 입력하지 마세요"/></label><label className="confirmation"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>단말 승인 또는 현금·입금 수령을 직접 확인했습니다.</label></>}
 <label>메모 (선택)<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)}/></label>
 <button className="primary" disabled={blocked||unresolved||(!mock&&!confirmed)||(mock&&!state.settings.mockEnabled)} onClick={async()=>{if(await command('pay',{tableId,source,method,outcome,reference,note,confirmed})){setConfirmed(false);setReference('');setNote('');}}}>{mock?'모의 결제 실행':'외부 결제 확인 기록 저장'} · {money(total(orders))}</button>
 {blocked&&<p className="muted">후불 주문의 조리를 완료하거나 취소한 뒤 기록하세요.</p>}{unresolved&&<p role="alert" className="error">결과 확인 중인 결제가 있습니다. 확인 전 중복 결제할 수 없습니다.</p>}</>}
 <h3>이번 방문 결제 내역</h3>{records.length===0&&<p className="muted">결제 기록이 없습니다.</p>}{records.map(p=><article className="payment-record" key={p.id}><strong>{p.source==='mock'?'[모의] ':p.source==='legacy'?'[기존 기록] ':'[외부 확인] '}{money(p.amount)}</strong><p>{({success:'성공',failed:'실패',unknown:'결과 확인 필요'})[p.status]} · {({card:'카드',cash:'현금',transfer:'계좌이체',other:'기타'})[p.method]}</p><small>{new Date(p.at).toLocaleString('ko-KR')}{p.reference&&` · 참조 ${p.reference}`}</small>{p.note&&<p>{p.note}</p>}{p.source==='mock'&&p.status==='unknown'&&<div><button className="secondary" onClick={()=>void command('resolveMock',{id:p.id,outcome:'success'})}>모의 결과: 성공 확인</button><button className="secondary" onClick={()=>void command('resolveMock',{id:p.id,outcome:'failed'})}>모의 결과: 실패 확인</button></div>}</article>)}
 </section>;
}
