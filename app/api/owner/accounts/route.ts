import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/app/lib/staff-auth';
import { staffStore } from '@/app/lib/staff-store';
import { hasSameOrigin } from '@/app/lib/request-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req,['owner']);if(actor instanceof Response)return actor;return NextResponse.json({accounts:staffStore().list()},{headers:{'Cache-Control':'no-store'}});}
export async function POST(req:NextRequest){const actor=authorize(req,['owner']);if(actor instanceof Response)return actor;if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});try{const c=await req.json();const current=authorize(req,['owner']);if(current instanceof Response)return current;if(c.action==='create')staffStore().create(c);else if(c.action==='update')staffStore().update(c.id,c);else throw new Error('작업을 확인하세요.');return NextResponse.json(c.id===actor.id?{reauthenticate:true,accounts:[]}:{accounts:staffStore().list()},{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'계정 변경에 실패했습니다.'},{status:400});}}
