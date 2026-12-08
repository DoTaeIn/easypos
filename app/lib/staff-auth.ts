import { NextResponse } from 'next/server';
import { StaffIdentity, StaffRole } from './staff-permissions';
import { staffStore } from './staff-store';
export const STAFF_COOKIE='easypos_staff';
export function staffActor(req:Request):StaffIdentity|null{
 const cookie=req.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(STAFF_COOKIE+'='))?.slice(STAFF_COOKIE.length+1);
 if(cookie)return staffStore().authenticate(cookie);
 const auth=req.headers.get('authorization');if(auth?.startsWith('Basic ')){try{const decoded=Buffer.from(auth.slice(6),'base64').toString('utf8');const index=decoded.indexOf(':');if(index>0)return staffStore().passwordLogin(decoded.slice(0,index),decoded.slice(index+1));}catch{/* malformed auth */}}
 return null;
}
export function authorize(req:Request,roles:StaffRole[]=['owner','floor','kitchen']):StaffIdentity|NextResponse{
 try{const actor=staffActor(req);if(!actor)return NextResponse.json({error:'로그인이 만료되었거나 계정이 비활성화되었습니다.'},{status:401,headers:{'Cache-Control':'no-store'}});if(!roles.includes(actor.role))return NextResponse.json({error:'이 기능에 접근할 권한이 없습니다.'},{status:403});return actor;}catch{return NextResponse.json({error:'계정 저장소를 확인하세요.'},{status:503});}
}
