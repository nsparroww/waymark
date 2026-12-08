import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { Archivo, Source_Sans_3, JetBrains_Mono } from 'next/font/google';
import { currentUser } from '@/lib/supabase/server';
import './globals.css';

const display = Archivo({ subsets: ['latin'], weight: ['600', '800'], variable: '--f-display' });
const body = Source_Sans_3({ subsets: ['latin'], weight: ['400', '700'], style: ['normal', 'italic'], variable: '--f-body' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['500', '700'], variable: '--f-mono' });

export const metadata: Metadata = {
  title: { default: 'Waymark Guides', template: '%s · Waymark' },
  description: 'Walkthroughs written by players: 100% routes with maps and checklists, lore guides that separate canon from theory, and speedrun routes with a splits timer.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await currentUser();
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <header className="top">
          <div className="wrap">
            <Link className="logo" href="/">
              <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true">
                <rect x="10" y="2" width="4" height="27" rx="2" fill="currentColor" opacity=".35" />
                <rect x="2" y="4" width="22" height="13" rx="2" fill="#ff5a1f" />
                <rect x="2" y="4" width="22" height="4" rx="2" fill="#fff" opacity=".35" />
              </svg>
              Waymark
            </Link>
            <nav className="nav">
              <Link href="/search" className="navsearch" aria-label="Search" title="Search">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-4-4" />
                </svg>
              </Link>
              <Link href="/games" className="hide-s">
                Games
              </Link>
              {profile ? (
                <form action="/auth/signout" method="post" style={{ display: 'inline' }}>
                  <span className="who hide-s">{profile.username}</span>
                  <button className="linkbtn" type="submit">
                    Sign out
                  </button>
                </form>
              ) : (
                <Link href="/login">Sign in</Link>
              )}
              <Link href="/write" className="cta">
                Write<span className="hide-s">&nbsp;a guide</span>
              </Link>
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer>
          <div className="wrap">
            <div>
              <b style={{ color: 'var(--ink)' }}>Waymark</b> · walkthroughs written by players: 100% routes, lore and canon, speedruns.
            </div>
            <div>Covers: publisher box art, via Wikipedia.</div>
          </div>
        </footer>
      </body>
    </html>
  );
}
