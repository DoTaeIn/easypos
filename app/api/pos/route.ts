import { NextRequest, NextResponse } from 'next/server';
import { hasSameOrigin } from '@/app/lib/request-origin';
import { authorize, staffActor } from '@/app/lib/staff-auth';
import { allowedCommand, staffState } from '@/app/lib/staff-permissions';
import { readState, updateState } from '@/app/lib/pos-storage';
import { apply } from '@/app/lib/pos-engine';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req);if(actor instanceof Response)return actor;try{return NextResponse.json(staffState(await readState(),actor),{headers:{'Cache-Control':'no-store'}});}catch{return NextResponse.json({error:'매장 데이터를 읽을 수 없습니다.'},{status:500});}}
export async function POST(req:NextRequest){const actor=authorize(req);if(actor instanceof Response)return actor;if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});try{const c=await req.json();const next=await updateState(s=>{const current=staffActor(req);if(!current||current.id!==actor.id||current.version!==actor.version||!c||typeof c!=='object'||!allowedCommand(current,c,s)){throw new Error('이 작업을 처리할 권한이 없습니다.');}return apply(s,c);});return NextResponse.json(staffState(next,actor),{headers:{'Cache-Control':'no-store'}});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'저장에 실패했습니다.'},{status:e instanceof Error&&e.message==='이 작업을 처리할 권한이 없습니다.'?403:400});}}
