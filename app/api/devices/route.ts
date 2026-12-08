import { authorize } from '@/app/lib/staff-auth';
import { NextRequest, NextResponse } from 'next/server';
import { devices } from '@/app/lib/device-store';
import { readState } from '@/app/lib/pos-storage';
import { hasSameOrigin } from '@/app/lib/request-origin';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(req:NextRequest){const actor=authorize(req,['owner','floor']);if(actor instanceof Response)return actor;return NextResponse.json({devices:devices().list(),tables:(await readState()).tables},{headers:{'Cache-Control':'no-store'}});}
export async function POST(req:NextRequest){const actor=authorize(req,['owner','floor']);if(actor instanceof Response)return actor;
 if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});
 try{const c=await req.json();const current=authorize(req,['owner','floor']);if(current instanceof Response)return current;if(c.action==='revoke'){devices().revoke(c.id);return NextResponse.json({ok:true});}if(c.action==='cancelCodes'){devices().cancelCodes();return NextResponse.json({ok:true});}if(c.action!=='issue')throw new Error('지원하지 않는 작업입니다.');const table=(await readState()).tables.find(t=>t.id===c.tableId);if(!table)throw new Error('테이블을 확인하세요.');if(c.kind==='mobile'&&table.status!=='occupied')throw new Error('모바일은 착석 후 등록하세요.');return NextResponse.json(devices().issue(table.id,c.name,c.kind,table.visitId));}
 catch(e){return NextResponse.json({error:e instanceof Error?e.message:'등록에 실패했습니다.'},{status:400});}
}
