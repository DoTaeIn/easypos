import { ServiceRequest, requestStatusLabel } from '@/app/lib/pos';
export function RequestDetails({request:r}:{request:ServiceRequest}){
 return <div className="sr-details"><strong>{r.kind==='call'?'직원 호출':r.kind==='change'?'주문 변경 요청':'주문 취소 요청'} · {requestStatusLabel[r.status]}</strong><p>{r.message}</p>{r.before&&<div><small>요청 당시 주문</small>{r.before.items.map((i,n)=><p key={n}>{i.name} × {i.quantity}{r.kind==='change'&&<b> → {r.quantities[n]}개</b>}</p>)}{r.kind==='change'&&<p>요청 사항: {r.before.note||'없음'} → {r.changeNote||'없음'}</p>}</div>}{r.response&&<p className="sr-response">직원 안내: {r.response}</p>}<small>{new Date(r.createdAt).toLocaleString('ko-KR')}</small></div>;
}
