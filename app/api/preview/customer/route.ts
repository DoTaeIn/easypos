import { authorize } from '@/app/lib/staff-auth';
import { NextRequest, NextResponse } from 'next/server';
import { readState } from '@/app/lib/pos-storage';
import { customerState } from '@/app/lib/customer-access';
export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req,['owner','floor']);if(actor instanceof Response)return actor;const tableId=Number(req.nextUrl.searchParams.get('table'));const state=await readState();if(!state.tables.some(t=>t.id===tableId))return NextResponse.json({error:'테이블을 확인하세요.'},{status:400});return NextResponse.json(customerState(state,{id:'preview',tableId,kind:'tablet',name:'preview',visitId:null,createdAt:'',expiresAt:'',revokedAt:null}),{headers:{'Cache-Control':'no-store'}});}
