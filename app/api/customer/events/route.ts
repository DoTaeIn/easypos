import { NextRequest, NextResponse } from 'next/server';
import { devices, DEVICE_COOKIE } from '@/app/lib/device-store';
import { readState, storage } from '@/app/lib/pos-storage';
import { customerState } from '@/app/lib/customer-access';
import { eventStream } from '@/app/lib/event-stream';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const token=req.cookies.get(DEVICE_COOKIE)?.value;const device=devices().authenticate(token);
 if(!device)return NextResponse.json({error:'기기 등록이 필요합니다.'},{status:401});
 try{customerState(await readState(),device);}catch{return NextResponse.json({error:'방문이 종료되었습니다.'},{status:403});}
 // Revalidate on every matching change, revocation, and heartbeat. Never send order data.
 const authorize=()=>{const active=devices().authenticate(token);if(!active)return false;try{customerState(storage().read(),active);return true;}catch{return false;}};
 return eventStream(req.signal,authorize,event=>event.kind==='access'?event.all||!!event.deviceIds?.includes(device.id):event.all||event.tableIds.includes(device.tableId));
}
