import { NextRequest, NextResponse } from 'next/server';
import { devices, DEVICE_COOKIE } from '@/app/lib/device-store';
import { readState, updateState } from '@/app/lib/pos-storage';
import { customerState, customerOrder } from '@/app/lib/customer-access';
import { hasSameOrigin } from '@/app/lib/request-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
 const device=devices().authenticate(req.cookies.get(DEVICE_COOKIE)?.value);if(!device)return NextResponse.json({error:'기기 등록이 필요하거나 등록이 해제되었습니다.'},{status:401});
 try{return NextResponse.json(customerState(await readState(),device),{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'방문을 확인하세요.'},{status:403});}
}
export async function POST(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});
 const token=req.cookies.get(DEVICE_COOKIE)?.value;const device=devices().authenticate(token);if(!device)return NextResponse.json({error:'기기 등록이 필요합니다.'},{status:401});
 try{const c=await req.json();const next=await updateState(state=>{const active=devices().authenticate(token);if(!active)throw new Error('기기 등록이 해제되었습니다.');return customerOrder(state,active,c);});return NextResponse.json(customerState(next,device),{headers:{'Cache-Control':'no-store'}});}
 catch(e){return NextResponse.json({error:e instanceof Error?e.message:'주문을 처리하지 못했습니다.'},{status:400});}
}
