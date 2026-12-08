import ThemeSwitch, { THEME_BOOT } from '@/components/ThemeSwitch';
import ScrollJump from '@/components/ScrollJump';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { followUpdates } from '@/lib/follows';
import { SITE } from '@/lib/site';
import { Archivo, Source_Sans_3, JetBrains_Mono } from 'next/font/google';
import { currentUser } from '@/lib/supabase/server';
import './globals.css';

const display = Archivo({ subsets: ['latin'], weight: ['600', '800'], variable: '--f-display' });
const body = Source_Sans_3({ subsets: ['latin'], weight: ['400', '700'], style: ['normal', 'italic'], variable: '--f-body' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['500', '700'], variable: '--f-mono' });


export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  openGraph: { siteName: 'HundroRun', type: 'website' },
  // opened from the home screen on iPhone: full screen, with the app's name under the icon
  appleWebApp: { capable: true, title: 'HundroRun', statusBarStyle: 'default' },
  twitter: { card: 'summary_large_image' },
  title: { default: 'HundroRun: game walkthroughs, maps & 100% guides', template: '%s · HundroRun' },
  description: 'Walkthroughs written by players: 100% routes with maps and checklists, lore guides that separate canon from theory, and speedrun routes with a splits timer.',
};
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // the phone's status bar takes the page colour, light or dark
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1419' },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { sb, user, profile } = await currentUser();
  // open corrections readers sent about this user's guides (0 until migration 0700 has run)
  const inbox = user
    ? ((await sb.from('guide_suggestions').select('id,guides!inner(author_id)', { count: 'exact', head: true }).eq('status', 'open').eq('guides.author_id', user.id)).count ?? 0)
    : 0;
  const follow = user ? (await followUpdates(sb, user.id)).updates.length : 0;
  const badge = inbox + follow;
  return (
    // a saved theme is set on <html> before React loads, hence suppressHydrationWarning
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <header className="top">
          <div className="wrap">
            <Link className="logo" href="/">
              <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
                <rect width="32" height="32" rx="8" fill="#ff5a1f" />
                <path d="M9 9.5 15.5 16 9 22.5M16.5 9.5 23 16 16.5 22.5" fill="none" stroke="#fff" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              HundroRun
            </Link>
            <nav className="nav">
              <Link href="/search" className="navsearch" aria-label="Search" title="Search">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-4-4" />
                </svg>
              </Link>
              {profile ? (
                <Link href="/inbox" className="navsearch navinbox" aria-label={`Inbox${inbox ? `, ${inbox} new` : ''}`} title="Inbox">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 13l3-8h12l3 8v6H3z" />
                    <path d="M3 13h5l1 2h6l1-2h5" />
                  </svg>
                  {badge ? <b className="navbadge">{badge > 99 ? '99+' : badge}</b> : null}
                </Link>
              ) : null}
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
        <ScrollJump />
        <footer>
          <div className="wrap">
            <div>
              <b style={{ color: 'var(--ink)' }}>HundroRun</b> · walkthroughs written by players: 100% routes, lore and canon, speedruns.
            </div>
            <div>
              <Link href="/games">Games</Link> · <Link href="/requests">Game requests</Link> · Covers: publisher box art, via Wikipedia.
            </div>
            <ThemeSwitch />
          </div>
        </footer>
      </body>
    </html>
  );
}
