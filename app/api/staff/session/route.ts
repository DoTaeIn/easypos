import { NextRequest, NextResponse } from 'next/server';
import { staffStore } from '@/app/lib/staff-store';
import { authorize, STAFF_COOKIE } from '@/app/lib/staff-auth';
import { roleHome } from '@/app/lib/staff-permissions';
import { hasSameOrigin } from '@/app/lib/request-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req);if(actor instanceof Response)return actor;return NextResponse.json(actor,{headers:{'Cache-Control':'no-store'}});}
export async function POST(req:NextRequest){if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});try{const c=await req.json();const result=staffStore().login(c.username,c.password);if(!result)return NextResponse.json({error:'아이디 또는 비밀번호를 확인하세요.'},{status:401});const response=NextResponse.json({ok:true,actor:result.actor,home:roleHome(result.actor.role)});response.cookies.set(STAFF_COOKIE,result.token,{httpOnly:true,sameSite:'strict',secure:req.nextUrl.protocol==='https:',path:'/',maxAge:12*60*60});response.headers.set('Cache-Control','no-store');return response;}catch{return NextResponse.json({error:'계정 설정 또는 로그인 요청을 확인하세요.'},{status:400});}}
export async function DELETE(req:NextRequest){if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});staffStore().logout(req.cookies.get(STAFF_COOKIE)?.value);const response=NextResponse.json({ok:true});response.cookies.set(STAFF_COOKIE,'',{httpOnly:true,path:'/',maxAge:0,sameSite:'strict'});return response;}
