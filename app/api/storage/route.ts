import { authorize } from '@/app/lib/staff-auth';
import { hasSameOrigin } from '@/app/lib/request-origin';
import { NextRequest, NextResponse } from 'next/server';
import { storage } from '@/app/lib/pos-storage';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req: NextRequest) {const actor=authorize(req,['owner']);if(actor instanceof Response)return actor;
 try {
  const id=req.nextUrl.searchParams.get('download');
  if(id) return new NextResponse(new Uint8Array(storage().download(id)),{headers:{'Content-Type':'application/vnd.sqlite3','Content-Disposition':`attachment; filename="easypos-${id}"`,'Cache-Control':'no-store'}});
  return NextResponse.json(storage().status(),{headers:{'Cache-Control':'no-store'}});
 } catch {return NextResponse.json({error:'저장소 또는 백업을 읽을 수 없습니다. 파일 상태를 확인하세요.'},{status:500});}
}
export async function POST(req: NextRequest) {const actor=authorize(req,['owner']);if(actor instanceof Response)return actor;
 if(!hasSameOrigin(req))return NextResponse.json({error:'허용되지 않는 요청입니다.'},{status:403});
 try {
  if(req.headers.get('content-type')==='application/vnd.sqlite3') {
   // Bound the stream before buffering; do not trust Content-Length.
   const reader=req.body?.getReader();if(!reader)throw new Error('백업 파일이 없습니다.');
   const chunks:Uint8Array[]=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>50*1024*1024){await reader.cancel();throw new Error('백업은 50MB 이하여야 합니다.');}chunks.push(value);}
   const current=authorize(req,['owner']);if(current instanceof Response)return current;return NextResponse.json({backup:storage().importBackup(Buffer.concat(chunks))});
  }
  const c=await req.json();const current=authorize(req,['owner']);if(current instanceof Response)return current;
  if(c.action==='backup')return NextResponse.json({backup:storage().backup()});
  if(c.action==='restore' && c.confirmation==='복원' && typeof c.id==='string' && Number.isSafeInteger(c.version))return NextResponse.json(storage().restore(c.id,c.version));
  throw new Error('백업 작업과 복원 확인 문구를 확인하세요.');
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'백업 작업에 실패했습니다.'},{status:400});}
}
