'use client';
// On the writer's own page: ready-to-paste "Written on HundroRun" badges and links for their channels,
// so every viewer of their videos and streams can find the guide.
import { useState } from 'react';

type G = { title: string; path: string; steps: number };

export default function BadgeKit({ guides, origin }: { guides: G[]; origin: string }) {
  const [pick, setPick] = useState(0);
  const [copied, setCopied] = useState('');
  if (!guides.length) return null;
  const g = guides[Math.min(pick, guides.length - 1)];
  const url = origin + g.path;
  const img = `${url}/badge`;
  const snippets: [string, string, string][] = [
    ['yt', 'YouTube description or stream title', `📖 Full ${g.title} (${g.steps} steps, checklist + map): ${url}`],
    ['twitch', 'Twitch panel', `Image: ${img}\nImage links to: ${url}`],
    ['html', 'Website or blog (HTML)', `<a href="${url}"><img src="${img}" width="320" height="100" alt="${g.title.replace(/"/g, '&quot;')} on HundroRun"></a>`],
    ['md', 'Reddit, GitHub or Markdown', `[![${g.title} on HundroRun](${img})](${url})`],
  ];

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      prompt('Copy this:', text);
    }
  }

  return (
    <section className="tipset badgekit" id="badges">
      <h2>Badges for your channel</h2>
      <p className="mute small">Put your guide where your viewers already are. Each one links straight back to the guide, and always shows its latest step count.</p>
      {guides.length > 1 ? (
        <select value={pick} onChange={(e) => setPick(Number(e.target.value))} aria-label="Guide">
          {guides.map((x, i) => (
            <option key={x.path} value={i}>
              {x.title}
            </option>
          ))}
        </select>
      ) : null}
      <a href={g.path} className="badgeprev">
        {/* eslint-disable-next-line @next/next/no-img-element -- the badge image itself, generated on the fly */}
        <img src={`${g.path}/badge`} width={320} height={100} alt={`${g.title} on HundroRun`} />
      </a>
      <p className="small">
        <a href={`${g.path}/badge`} download>
          Download the badge image
        </a>{' '}
        <span className="mute">(640 × 200, fits a Twitch panel)</span>
      </p>
      {snippets.map(([key, label, text]) => (
        <div key={key} className="badgerow">
          <b className="small">{label}</b>
          <textarea readOnly value={text} rows={key === 'yt' ? 2 : 3} className="embedcode" onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn sm" onClick={() => copy(key, text)}>
            {copied === key ? '✓ Copied' : 'Copy'}
          </button>
        </div>
      ))}
    </section>
  );
}
