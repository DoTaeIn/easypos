'use client';
import { useRef, useState } from 'react';
import { Menu } from '@/app/lib/pos';
import { MAX_UPLOAD_BYTES } from '@/app/lib/menu-photo';
import { DishArtwork } from './menu-visuals';

export function MenuPhotoEditor({ item, disabled, onSaved }: {
  item: Menu; disabled: boolean; onSaved: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function save(file?: File) {
    setError(''); setNotice('');
    if (file && file.size > MAX_UPLOAD_BYTES) { setError('8MB 이하의 사진을 선택하세요.'); return; }
    setUploading(true);
    try {
      const body = new FormData();
      body.set('id', item.id); body.set('previousPhoto', item.photo || '');
      if (file) body.set('photo', file); else body.set('action', 'remove');
      const response = await fetch('/api/owner/menu-photo', { method: 'POST', body });
      if (response.status === 401 || response.status === 403) { window.location.assign('/login'); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '사진 저장에 실패했습니다.');
      setNotice(file ? '사진을 저장했습니다. 손님 메뉴판에도 반영됩니다.' : '사진을 삭제했습니다.');
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : '사진 저장에 실패했습니다.'); }
    finally { setUploading(false); if (input.current) input.current.value = ''; }
  }
  return <div className="menu-photo-editor" aria-busy={uploading}>
    <div className="menu-photo-preview"><DishArtwork item={item} compact /></div>
    <div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
        aria-label={`${item.name} 사진 파일`} disabled={disabled || uploading}
        onChange={e => { const file = e.target.files?.[0]; if (file) void save(file); }} />
      <button type="button" className="primary" disabled={disabled || uploading} onClick={() => input.current?.click()}>
        {uploading ? '사진 처리 중…' : item.photo ? '사진 교체' : '사진 올리기'}
      </button>
      {item.photo && <button type="button" className="secondary" disabled={disabled || uploading} onClick={() => void save()}>사진 삭제</button>}
      <small>JPG·PNG·WebP · 최대 8MB · 자동 크기 조정</small>
      {notice && <p role="status">{notice}</p>}
      {error && <p className="menu-photo-error" role="alert">{error}</p>}
    </div>
  </div>;
}
