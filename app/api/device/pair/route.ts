import { NextRequest, NextResponse } from 'next/server';
import { devices, DEVICE_COOKIE, DEVICE_AGE } from '@/app/lib/device-store';
import { readState } from '@/app/lib/pos-storage';
import { hasSameOrigin } from '@/app/lib/request-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(req:NextRequest){
 if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});
 try{const {code}=await req.json();const state=await readState();const {token,device}=devices().pair(code,id=>state.tables.find(t=>t.id===id&&t.status==='occupied')?.visitId??null);const response=NextResponse.json({tableId:device.tableId,kind:device.kind});response.cookies.set(DEVICE_COOKIE,token,{httpOnly:true,sameSite:'strict',secure:req.nextUrl.protocol==='https:',path:'/',maxAge:DEVICE_AGE});response.headers.set('Cache-Control','no-store');return response;}
 catch{return NextResponse.json({error:'등록 코드가 올바르지 않거나 만료되었습니다. 직원에게 새 코드를 요청하세요.'},{status:400});}
}
