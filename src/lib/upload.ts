// Browser-only image helpers shared by the editor and Play mode.
import { supabaseBrowser } from './supabase/client';

export const uniqueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Scales an image down to fit `max` pixels on its longest side and re-encodes it as JPEG. */
export function resize(file: File, max: number): Promise<{ blob: Blob; w: number; h: number }> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('That image could not be read'));
    };
    im.onload = () => {
      URL.revokeObjectURL(url);
      const sc = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * sc));
      c.height = Math.max(1, Math.round(im.height * sc));
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? res({ blob: b, w: c.width, h: c.height }) : rej(new Error('Could not process the image'))), 'image/jpeg', 0.85);
    };
    im.src = url;
  });
}

/** Resizes and uploads into the user's own folder of the guide-media bucket. */
export async function uploadImage(userId: string, file: File, max: number) {
  const { blob, w, h } = await resize(file, max);
  const path = `${userId}/${uniqueId()}.jpg`;
  const { error } = await supabaseBrowser().storage.from('guide-media').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) throw new Error(error.message);
  return { path, w, h };
}
