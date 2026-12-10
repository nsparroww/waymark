'use client';
// On the writer's own page: a short bio and links to their channels, shown on their page and under their guides.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { cleanLink, linkSite, MAX_BIO, MAX_LINKS } from '@/lib/links';

export default function ProfileSetting({ userId, bio: bio0, links: links0 }: { userId: string; bio: string | null; links: string[] }) {
  const router = useRouter();
  const [bio, setBio] = useState(bio0 || '');
  const [links, setLinks] = useState<string[]>(links0.length ? links0 : ['']);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const raw = links.map((l) => l.trim()).filter(Boolean);
    const clean = raw.map(cleanLink);
    const bad = raw.find((_, i) => !clean[i]);
    if (bad) return setMsg(`“${bad}” isn't a web address. Paste the link to your channel or page, like youtube.com/@yourname`);
    setBusy(true);
    const { error } = await supabaseBrowser()
      .from('profiles')
      .update({ bio: bio.trim() || null, links: [...new Set(clean as string[])] })
      .eq('id', userId);
    setBusy(false);
    if (error) return setMsg(/bio|links|schema cache/.test(error.message) ? 'The site database needs its latest update (writer profiles migration) first.' : error.message);
    setMsg('Saved. Your bio and links now show on this page and under each of your guides.');
    router.refresh();
  }

  return (
    <form className="tipset profset" onSubmit={save}>
      <h2>About you</h2>
      <p className="mute small">Tell readers who you are and where else to find you. Your links show on this page and under every guide you write, so readers can follow you to your channel.</p>
      <label className="small" htmlFor="pbio">
        <b>Bio</b> <span className="mute">({bio.length}/{MAX_BIO})</span>
      </label>
      <textarea id="pbio" value={bio} maxLength={MAX_BIO} rows={3} onChange={(e) => setBio(e.target.value)} placeholder="100%-er since the PS2 days. I stream GTA every weekend." />
      <b className="small" style={{ display: 'block', marginTop: 10 }}>
        Links
      </b>
      {links.map((l, i) => (
        <div className="tipset-r" key={i}>
          <input
            value={l}
            onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
            placeholder={['youtube.com/@yourname', 'twitch.tv/yourname', 'bsky.app/profile/you', 'yourwebsite.com'][i] || 'link'}
            aria-label={`Link ${i + 1}${l && cleanLink(l) ? ` (${linkSite(cleanLink(l)!)})` : ''}`}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
          />
          {links.length > 1 ? (
            <button className="btn" type="button" aria-label={`Remove link ${i + 1}`} onClick={() => setLinks(links.filter((_, j) => j !== i))}>
              ✕
            </button>
          ) : null}
        </div>
      ))}
      <div className="tipset-r">
        {links.length < MAX_LINKS ? (
          <button className="btn" type="button" onClick={() => setLinks([...links, ''])}>
            + Add a link
          </button>
        ) : null}
        <button className="btn pri" type="submit" disabled={busy}>
          Save
        </button>
      </div>
      {msg ? (
        <p className="small" role="status">
          {msg}
        </p>
      ) : null}
    </form>
  );
}
