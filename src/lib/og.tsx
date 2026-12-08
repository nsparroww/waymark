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
const loadFonts = () =>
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
}: {
  kicker: string;
  title: string;
  sub?: string;
  stats?: string[];
  image?: string;
  imageFit?: 'cover' | 'contain';
  accent?: string;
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
            <svg width="36" height="36" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="8" fill="#ff5a1f" />
              <path d="M9 9.5 15.5 16 9 22.5M16.5 9.5 23 16 16.5 22.5" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            HundroRun
          </div>
          <div style={{ marginTop: 40, fontSize: 30, color: accent, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 2 }}>{clip(kicker, 48)}</div>
          <div style={{ marginTop: 14, fontSize: t.length > 50 ? 58 : 72, fontWeight: 800, lineHeight: 1.05 }}>{t}</div>
          {sub ? <div style={{ marginTop: 18, fontSize: 30, color: '#b6c0ca', lineHeight: 1.3 }}>{clip(sub, 130)}</div> : null}
          <div style={{ flex: 1 }} />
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
