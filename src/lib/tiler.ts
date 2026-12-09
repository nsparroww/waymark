// Browser-only: cuts a large map image into 256-pixel tiles at every zoom level (z/x/y, like Google Maps)
// and uploads them into the user's own folder of the guide-media bucket.
// The deepest level is cut straight from the original; each level above is made by halving the one below,
// so memory stays at roughly the original image plus one half-size copy.
import { supabaseBrowser } from './supabase/client';
import { slug } from './format';
import { uniqueId } from './upload';

export const TILE = 256;
export type TiledMap = { tiles: string; preview: string; width: number; height: number; maxZoom: number };
export type TileProgress = (done: number, total: number, stage: string) => void;

type Source = CanvasImageSource & { width: number; height: number };

function toBlob(c: HTMLCanvasElement | OffscreenCanvas, q = 0.82): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/jpeg', quality: q });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode a tile'))), 'image/jpeg', q));
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { c, ctx };
}

function half(src: Source) {
  const { c, ctx } = canvas(Math.ceil(src.width / 2), Math.ceil(src.height / 2));
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Number of tiles for an image of this size, over all zoom levels. */
export function tileCount(w: number, h: number) {
  const maxZoom = Math.max(0, Math.ceil(Math.log2(Math.max(w, h) / TILE)));
  let n = 0;
  for (let z = maxZoom; z >= 0; z--) {
    const s = 2 ** (z - maxZoom);
    n += Math.ceil((w * s) / TILE) * Math.ceil((h * s) / TILE);
  }
  return { maxZoom, n };
}

export async function tileAndUpload(userId: string, gameId: string, file: File, onProgress: TileProgress, signal?: AbortSignal): Promise<TiledMap> {
  onProgress(0, 1, 'Reading the image');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This image is too big for this browser to open. Try a computer, or a smaller image (under 16,000 pixels wide).');
  }
  const W = bitmap.width,
    H = bitmap.height;
  if (Math.max(W, H) < TILE * 2) throw new Error('That image is too small for a detailed map.');
  if (Math.max(W, H) > 32768) throw new Error('That image is too large. Keep it under 32,000 pixels on its longest side.');
  const { maxZoom, n } = tileCount(W, H);
  const total = n + 1; // + the preview image
  const folder = `${userId}/maps/${slug(gameId).slice(0, 40)}-${uniqueId()}`;
  const sb = supabaseBrowser();
  let done = 0;

  // A small worker pool keeps several uploads in flight while the next tiles are drawn.
  const queue: Promise<void>[] = [];
  const put = async (path: string, blob: Blob) => {
    for (let attempt = 0; ; attempt++) {
      const { error } = await sb.storage.from('guide-media').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (!error || (attempt > 0 && /exist|duplicate/i.test(error.message))) break; // a retry after a lost reply finds the tile already there
      if (attempt >= 2) throw new Error(`Upload failed (${error.message}). Check your connection and try again.`);
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
    done++;
    onProgress(done, total, 'Uploading tiles');
  };
  const enqueue = async (path: string, blob: Blob) => {
    if (signal?.aborted) throw new Error('Cancelled');
    const p = put(path, blob).finally(() => queue.splice(queue.indexOf(p), 1));
    queue.push(p);
    if (queue.length >= 6) await Promise.race(queue);
  };

  let level: Source = bitmap;
  let preview = '';
  for (let z = maxZoom; z >= 0; z--) {
    const cols = Math.ceil(level.width / TILE),
      rows = Math.ceil(level.height / TILE);
    for (let x = 0; x < cols; x++)
      for (let y = 0; y < rows; y++) {
        const { c, ctx } = canvas(TILE, TILE);
        ctx.fillStyle = '#1d2a33';
        ctx.fillRect(0, 0, TILE, TILE);
        const sw = Math.min(TILE, level.width - x * TILE),
          sh = Math.min(TILE, level.height - y * TILE);
        ctx.drawImage(level, x * TILE, y * TILE, sw, sh, 0, 0, sw, sh);
        // an edge tile's empty part takes the colour of the image's last column / row (usually sea),
        // so the map doesn't end in a dark strip
        if (sw < TILE) ctx.drawImage(level, x * TILE + sw - 1, y * TILE, 1, sh, sw, 0, TILE - sw, sh);
        if (sh < TILE) ctx.drawImage(c, 0, sh - 1, TILE, 1, 0, sh, TILE, TILE - sh);
        await enqueue(`${folder}/${z}/${x}/${y}.jpg`, await toBlob(c));
      }
    // the first level no wider than 2400 px doubles as the quick preview image
    if (!preview && level.width <= 2400) {
      const { c, ctx } = canvas(level.width, level.height);
      ctx.drawImage(level, 0, 0);
      preview = `${folder}/preview.jpg`;
      await enqueue(preview, await toBlob(c, 0.85));
    }
    if (z > 0) {
      const next = half(level);
      if (level !== bitmap) (level as HTMLCanvasElement).width = 0; // free the previous level
      level = next;
    }
  }
  await Promise.all(queue);
  bitmap.close();
  return { tiles: folder, preview, width: W, height: H, maxZoom };
}
