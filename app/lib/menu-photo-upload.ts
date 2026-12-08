import sharp from 'sharp';
import { MAX_PHOTO_BYTES, MAX_UPLOAD_BYTES } from './menu-photo';

export async function normalizeMenuPhoto(bytes: Uint8Array): Promise<string> {
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) throw new Error('8MB 이하의 사진을 선택하세요.');
  try {
    const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format || '') || (meta.pages || 1) > 1)
      throw new Error('unsupported');
    // Decode and re-encode instead of trusting the extension or browser MIME.
    // Auto-orient first; sharp omits EXIF/GPS and other source metadata by default.
    const output = await image.rotate().flatten({ background: '#ffffff' })
      .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 78, mozjpeg: true }).toBuffer();
    if (output.length > MAX_PHOTO_BYTES) {
      const smaller = await sharp(output).resize(720, 720, { fit: 'inside' }).jpeg({ quality: 65 }).toBuffer();
      if (smaller.length > MAX_PHOTO_BYTES) throw new Error('large');
      return `data:image/jpeg;base64,${smaller.toString('base64')}`;
    }
    return `data:image/jpeg;base64,${output.toString('base64')}`;
  } catch {
    throw new Error('사진을 처리할 수 없습니다. JPG·PNG·WebP 정지 이미지(최대 2,400만 화소)를 선택하세요.');
  }
}

export async function readPhotoForm(req: Request): Promise<FormData> {
  // Bound the stream itself; Content-Length can be absent or forged.
  // Include the previous-photo concurrency token when replacing an existing image.
  const limit = MAX_UPLOAD_BYTES + 4 * Math.ceil(MAX_PHOTO_BYTES / 3) + 64 * 1024;
  if (Number(req.headers.get('content-length')) > limit) throw new Error('8MB 이하의 사진을 선택하세요.');
  const reader = req.body?.getReader();
  if (!reader) throw new Error('사진 파일을 선택하세요.');
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); throw new Error('8MB 이하의 사진을 선택하세요.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Request(req.url, { method: 'POST', headers: { 'Content-Type': req.headers.get('content-type') || '' }, body: Buffer.concat(chunks) }).formData();
}
