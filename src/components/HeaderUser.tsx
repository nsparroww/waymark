'use client';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { followUpdates } from '@/lib/follows';

type Who = { username: string; badge: number } | null;
const KEY = 'hr-who';

/**
 * The signed-in part of the header (inbox, username, sign out), filled in by the browser so the
 * page itself can be cached and served the same to everyone. AUTH_BOOT hides "Sign in" before
 * the first paint when a session cookie is present, so signed-in readers never see it flash.
 */
export default function HeaderUser() {
  // the name from the last visit shows straight away; the real check below replaces it
  const saved = useSyncExternalStore(noop, savedWho, () => null);
  const [checked, setWho] = useState<Who | undefined>(undefined);
  const who = checked !== undefined ? checked : parseWho(saved);

  useEffect(() => {
    let live = true;
    const sb = supabaseBrowser();
    const load = async () => {
      const { data } = await sb.auth.getUser();
      if (!data.user) {
        if (live) setWho(null);
        localStorage.removeItem(KEY);
        document.documentElement.removeAttribute('data-auth');
        return;
      }
      const uid = data.user.id;
      const [{ data: p }, { count }, follows] = await Promise.all([
        sb.from('profiles').select('username').eq('id', uid).maybeSingle(),
        // open corrections readers sent about this user's guides (0 until migration 0700 has run)
        sb.from('guide_suggestions').select('id,guides!inner(author_id)', { count: 'exact', head: true }).eq('status', 'open').eq('guides.author_id', uid),
        followUpdates(sb, uid),
      ]);
      if (!p?.username) return live ? setWho(null) : undefined;
      const next = { username: p.username as string, badge: (count ?? 0) + follows.updates.length };
      if (live) setWho(next);
      localStorage.setItem(KEY, JSON.stringify(next));
    };
    if (hasSession()) load();
    const { data: sub } = sb.auth.onAuthStateChange((e: string) => {
      if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') load();
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const badge = who?.badge || 0;
  return (
    <>
      {who ? (
        <Link href="/inbox" className="navsearch navinbox" aria-label={`Inbox${badge ? `, ${badge} new` : ''}`} title="Inbox">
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
      {who ? (
        <Link href="/dashboard" className="who" aria-label={`Your guides: signed in as ${who.username}`} title={`Your guides (signed in as ${who.username})`}>
          <span className="whoav" aria-hidden="true">{who.username.slice(0, 1).toUpperCase()}</span>
          <span className="whoname hide-s">{who.username}</span>
        </Link>
      ) : null}
      {who ? (
        <form action="/auth/signout" method="post" style={{ display: 'inline' }} onSubmit={() => localStorage.removeItem(KEY)}>
          <button className="linkbtn" type="submit" aria-label="Sign out" title="Sign out">
            <span className="hide-xs">Sign out</span>
            <svg className="show-xs" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l5-5-5-5M15 12H4" />
            </svg>
          </button>
        </form>
      ) : (
        <Link href="/login" className="signin">
          Sign in
        </Link>
      )}
    </>
  );
}

/** A Supabase session cookie is present (the cookie itself is checked by the auth server). */
function hasSession() {
  return /(?:^|;\s*)sb-[^=]*-auth-token(?:\.0)?=/.test(document.cookie);
}

const noop = () => () => {};
const savedWho = () => (hasSession() ? localStorage.getItem(KEY) : null);
function parseWho(raw: string | null): Who {
  try {
    const w = JSON.parse(raw || 'null') as Who;
    return w?.username ? w : null;
  } catch {
    return null;
  }
}
