import { NextRequest, NextResponse } from 'next/server';
import { authorize, staffActor } from '@/app/lib/staff-auth';
import { hasSameOrigin } from '@/app/lib/request-origin';
import { updateState } from '@/app/lib/pos-storage';
import { normalizeMenuPhoto, readPhotoForm } from '@/app/lib/menu-photo-upload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(req: NextRequest) {
  const actor = authorize(req, ['owner']);
  if (actor instanceof Response) return actor;
  if (!hasSameOrigin(req)) return NextResponse.json({ error: '허용되지 않는 요청입니다.' }, { status: 403 });
  try {
    const form = await readPhotoForm(req);
    const id = form.get('id');
    if (typeof id !== 'string' || !id)
      throw new Error('메뉴와 사진 상태를 확인하세요.');
    const remove = form.get('action') === 'remove';
    let photo: string | undefined;
    if (!remove) {
      const file = form.get('photo');
      if (!file || typeof file === 'string') throw new Error('사진 파일을 선택하세요.');
      photo = await normalizeMenuPhoto(new Uint8Array(await file.arrayBuffer()));
    }
    await updateState(state => {
      const current = staffActor(req);
      if (!current || current.role !== 'owner' || current.id !== actor.id || current.version !== actor.version)
        throw new Error('사진을 변경할 권한이 없습니다.');
      const item = state.menu.find(m => m.id === id);
      if (!item) throw new Error('메뉴를 찾을 수 없습니다.');
      // An unrelated new order must not prevent uploading; only concurrent photo edits conflict.
      if (form.get('previousPhoto') !== (item.photo || ''))
        throw new Error('다른 화면에서 사진을 변경했습니다. 최신 사진을 확인한 뒤 다시 시도하세요.');
      if (photo) item.photo = photo; else delete item.photo;
      state.version++;
      return state;
    });
    return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const error = e instanceof Error ? e.message : '사진 저장에 실패했습니다.';
    return NextResponse.json({ error }, { status: error === '사진을 변경할 권한이 없습니다.' ? 403 : 400 });
  }
}
