import 'server-only';
// Share cards: the preview image Discord, Reddit, X and messaging apps show when a HundroRun link is posted.
// One layout for guides, games, compendium entries and maps: a picture on the left, words on the right.
import { ImageResponse } from 'next/og';
import { headers } from 'next/headers';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaUrl } from './media';

export const OG_SIZE = { width: 1200, height: 630 };

/** A cookie-less client: share cards show only what anyone can see. */
export { anonDb } from './site';

/** Fetches an image (site path, storage path or https) and returns it as a PNG data URL that fits w×h, or ''.
 *  Covers are WebP, which the card renderer cannot read, so everything goes through sharp. */
export async function picture(ref: string | null | undefined, w: number, h: number, fit: 'cover' | 'contain' = 'cover'): Promise<string> {
  if (!ref) return '';
  try {
    let url = mediaUrl(ref);
    if (!url) return '';
    if (url.startsWith('/')) {
      const hd = await headers();
      const host = hd.get('x-forwarded-host') || hd.get('host');
      const proto = hd.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https');
      url = `${proto}://${host}${url}`;
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return '';
    const sharp = (await import('sharp')).default;
    const png = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize({ width: w, height: h, fit, background: { r: 11, g: 15, b: 19, alpha: 1 } })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch {
    return '';
  }
}

// Archivo, the site's display font (SIL Open Font License, see src/assets/fonts)
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 700 | 800; style: 'normal' }[]> | null = null;
export const loadFonts = () =>
  (fonts ||= Promise.all(
    ([400, 700, 800] as const).map(async (weight) => ({ name: 'Archivo', weight, style: 'normal' as const, data: await readFile(join(process.cwd(), 'src/assets/fonts', `archivo-latin-${weight}-normal.woff`)) })),
  ).catch(() => []));

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export async function card({
  kicker,
  title,
  sub,
  stats = [],
  image,
  imageFit = 'cover',
  accent = '#ff5a1f',
  progress,
}: {
  kicker: string;
  title: string;
  sub?: string;
  stats?: string[];
  image?: string;
  imageFit?: 'cover' | 'contain';
  accent?: string;
  /** 0-100: a big progress bar (share-my-progress cards) */
  progress?: number;
}) {
  const t = clip(title, 90);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#11161c', color: '#fff', fontFamily: 'Archivo' }}>
        {image ? (
          <div style={{ width: 420, height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0b0f13' }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- rendered into a PNG, not a page */}
            <img src={image} width={420} height={630} alt="" style={{ width: 420, height: 630, objectFit: imageFit }} />
          </div>
        ) : null}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '56px 60px', borderTop: `10px solid ${accent}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 30, fontWeight: 800, color: '#ff5a1f' }}>
            <svg width="44" height="40" viewBox="4 6 56 50">
              <path d="M26 14 6.5 9.5 16.5 23.5Z" fill="#ff5a1f"/>
              <path d="M11 35C11 20.5 21.5 11 35 11C47.5 11 57 19.5 57 31C57 38.5 53.5 44.5 47 47.8L40.5 51C38.3 52.1 36.2 51.3 35.3 49.2L34 46H18.5C14.3 46 11 41.5 11 35Z" fill="#ff5a1f"/>
              <path d="M34.5 23.5H50.5C53.2 23.5 54.6 25.7 54 28.3L52.8 33.8C52.3 36 50.8 37.5 48.5 37.5H36.5C34 37.5 32 35.5 32 33V26C32 24.6 33.1 23.5 34.5 23.5Z" fill="#11161c"/>
              <path d="M40 35.5 44.2 26H47.4L43.2 35.5ZM45.6 35.5 49.8 26H52.4L48.2 35.5Z" fill="#ffffff"/>
              <g fill="#11161c"><rect x="19.5" y="21.5" width="5" height="5" rx="1"/><rect x="14" y="27" width="5" height="5" rx="1"/><rect x="25" y="27" width="5" height="5" rx="1"/><rect x="19.5" y="32.5" width="5" height="5" rx="1"/></g>
            </svg>
            HundroRun
          </div>
          <div style={{ marginTop: 40, fontSize: 30, color: accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 2 }}>{clip(kicker, 48)}</div>
          <div style={{ marginTop: 14, fontSize: t.length > 50 ? 58 : 72, fontWeight: 800, lineHeight: 1.05 }}>{t}</div>
          {sub ? <div style={{ marginTop: 18, fontSize: 30, color: '#b6c0ca', lineHeight: 1.3 }}>{clip(sub, 130)}</div> : null}
          <div style={{ flex: 1 }} />
          {progress != null ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginBottom: 22 }}>
              <div style={{ flex: 1, height: 30, borderRadius: 99, background: '#1f2830', display: 'flex' }}>
                <div style={{ width: `${Math.max(3, progress)}%`, height: 30, borderRadius: 99, background: accent }} />
              </div>
              <div style={{ fontSize: 56, fontWeight: 800 }}>{`${progress}%`}</div>
            </div>
          ) : null}
          {stats.length ? (
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {stats.map((s) => (
                <div key={s} style={{ display: 'flex', fontSize: 28, fontWeight: 700, padding: '10px 20px', borderRadius: 12, background: '#1f2830', color: '#e8edf1' }}>
                  {s}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await loadFonts() },
  );
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
