import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { devices, DEVICE_COOKIE } from './device-store';
import { readState } from './pos-storage';
import { customerState } from './customer-access';
import Customer from '../customer-client';
export async function customerPage(mobile:boolean){
 const device=devices().authenticate(cookies().get(DEVICE_COOKIE)?.value);
 if(!device)redirect('/device');
 let state;try{state=customerState(await readState(),device);}catch{return <main className="customer-access"><h1>방문이 종료되었습니다</h1><p>직원에게 새 등록 코드를 요청하세요.</p><a href="/device">기기 다시 등록</a></main>;}
 return <Customer initial={state} mobile={mobile}/>;
}
