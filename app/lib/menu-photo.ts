// Photos live in the menu record, so SQLite backup/restore includes the pixels.
export const MAX_PHOTO_BYTES = 256 * 1024;
export const MAX_MENU_PHOTO_CHARS = 32 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export function validMenuPhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 4 * Math.ceil(MAX_PHOTO_BYTES / 3) + 23 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(value);
}
