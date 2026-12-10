import { Analytics } from '@vercel/analytics/next';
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
  alternates: { types: { 'application/rss+xml': [{ url: '/feed.xml', title: 'HundroRun: new guides and updates' }] } },
  openGraph: { siteName: 'HundroRun', type: 'website' },
  // opened from the home screen on iPhone: full screen, with the app's name under the icon
  appleWebApp: { capable: true, title: 'HundroRun', statusBarStyle: 'default' },
  twitter: { card: 'summary_large_image' },
  title: { default: 'HundroRun: game walkthroughs, maps & 100% guides', template: '%s · HundroRun' },
  // Search Console / Bing Webmaster ownership tags: paste the codes into Vercel's environment variables, no code change needed
  ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.BING_SITE_VERIFICATION
    ? { verification: { ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}), ...(process.env.BING_SITE_VERIFICATION ? { other: { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } } : {}) } }
    : {}),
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
              <svg width="38" height="38" viewBox="4 6 56 50" aria-hidden="true">
                <path d="M26 14 6.5 9.5 16.5 23.5Z" fill="#ff5a1f"/>
                <path d="M11 35C11 20.5 21.5 11 35 11C47.5 11 57 19.5 57 31C57 38.5 53.5 44.5 47 47.8L40.5 51C38.3 52.1 36.2 51.3 35.3 49.2L34 46H18.5C14.3 46 11 41.5 11 35Z" fill="#ff5a1f"/>
                <path d="M34.5 23.5H50.5C53.2 23.5 54.6 25.7 54 28.3L52.8 33.8C52.3 36 50.8 37.5 48.5 37.5H36.5C34 37.5 32 35.5 32 33V26C32 24.6 33.1 23.5 34.5 23.5Z" fill="#0f1014"/>
                <path d="M40 35.5 44.2 26H47.4L43.2 35.5ZM45.6 35.5 49.8 26H52.4L48.2 35.5Z" fill="#ffffff"/>
                <g fill="#0f1014"><rect x="19.5" y="21.5" width="5" height="5" rx="1"/><rect x="14" y="27" width="5" height="5" rx="1"/><rect x="25" y="27" width="5" height="5" rx="1"/><rect x="19.5" y="32.5" width="5" height="5" rx="1"/></g>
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
                <Link href={`/u/${profile.username}`} className="who" aria-label={`Your page: signed in as ${profile.username}`} title={`Signed in as ${profile.username}`}>
                  <span className="whoav" aria-hidden="true">{profile.username.slice(0, 1).toUpperCase()}</span>
                  <span className="whoname hide-s">{profile.username}</span>
                </Link>
              ) : null}
              {profile ? (
                <form action="/auth/signout" method="post" style={{ display: 'inline' }}>
                  <button className="linkbtn" type="submit" aria-label="Sign out" title="Sign out">
                    <span className="hide-xs">Sign out</span>
                    <svg className="show-xs" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l5-5-5-5M15 12H4" />
                    </svg>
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
        {/* visitor stats: page views only, no cookies (switch on under Analytics in Vercel) */}
        <Analytics />
        <footer>
          <div className="wrap">
            <div>
              <b style={{ color: 'var(--ink)' }}>HundroRun</b> · walkthroughs written by players: 100% routes, lore and canon, speedruns.
            </div>
            <div>
              <Link href="/games">Games</Link> · <Link href="/requests">Game requests</Link> · <a href="/feed.xml">Updates feed (RSS)</a> · Covers: publisher box art, via Wikipedia.
            </div>
            <ThemeSwitch />
          </div>
        </footer>
      </body>
    </html>
  );
}
