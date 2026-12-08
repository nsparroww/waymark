import 'server-only';
// Shared shell for embeds: small standalone pages other sites put in an <iframe>. No site header, light or dark, and
// every link opens HundroRun in a new tab.
import { esc } from '@/lib/format';

const HELMET = `<svg width="22" height="20" viewBox="4 6 56 50" aria-hidden="true"><path d="M26 14 6.5 9.5 16.5 23.5Z" fill="#ff5a1f"/><path d="M11 35C11 20.5 21.5 11 35 11C47.5 11 57 19.5 57 31C57 38.5 53.5 44.5 47 47.8L40.5 51C38.3 52.1 36.2 51.3 35.3 49.2L34 46H18.5C14.3 46 11 41.5 11 35Z" fill="#ff5a1f"/><path d="M34.5 23.5H50.5C53.2 23.5 54.6 25.7 54 28.3L52.8 33.8C52.3 36 50.8 37.5 48.5 37.5H36.5C34 37.5 32 35.5 32 33V26C32 24.6 33.1 23.5 34.5 23.5Z" fill="#0f1014"/><path d="M40 35.5 44.2 26H47.4L43.2 35.5ZM45.6 35.5 49.8 26H52.4L48.2 35.5Z" fill="#fff"/><g fill="#0f1014"><rect x="19.5" y="21.5" width="5" height="5" rx="1"/><rect x="14" y="27" width="5" height="5" rx="1"/><rect x="25" y="27" width="5" height="5" rx="1"/><rect x="19.5" y="32.5" width="5" height="5" rx="1"/></g></svg>`;

/** Absolute links back to the site the embed was served from (hundrorun.com in production). */
export const absFrom = (origin: string) => (p: string) => origin + p;

export function embedPage(origin: string, title: string, body: string, theme: string | null, script = '') {
  const scheme = theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : 'light dark';
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · HundroRun</title><base target="_blank">
<style>
:root{color-scheme:${scheme};--bg:light-dark(#fff,#11161c);--ink:light-dark(#11161c,#e8edf1);--mute:light-dark(#5b6670,#9aa6b1);--line:light-dark(#dde3e8,#28323c);--panel:light-dark(#f3f5f7,#182028);--o:#ff5a1f}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit}.wrap{border:1px solid var(--line);border-radius:14px;overflow:hidden;max-width:720px}
.brand{display:flex;align-items:center;gap:7px;padding:9px 14px;border-top:1px solid var(--line);background:var(--panel);font-weight:800;font-size:13.5px;text-decoration:none}
.brand span{margin-left:auto;color:var(--o)}
.mute{color:var(--mute)}.badge{display:inline-block;padding:2px 8px;border-radius:6px;font-size:12.5px;font-weight:800;color:#fff;background:var(--c,var(--o))}
${body.includes('class="ck') ? `.ckh{padding:14px 14px 8px}.ckh h1{margin:0;font-size:18px}.bar{height:8px;border-radius:9px;background:var(--line);margin-top:8px;overflow:hidden}.bar i{display:block;height:100%;background:var(--c);width:0}
.ck{list-style:none;margin:0;padding:0 6px 6px;max-height:var(--h,420px);overflow:auto}.ck li{display:flex;align-items:flex-start;gap:10px;padding:8px;border-radius:10px}.ck li:nth-child(odd){background:var(--panel)}
.ck input{width:20px;height:20px;margin:1px 0 0;accent-color:var(--c);flex:none}.ck b{font-weight:700}.ck .n{font-weight:800;color:var(--c);min-width:2.2em}.ck small{display:block;color:var(--mute)}.ck a{text-decoration:none}.ck li.got b{text-decoration:line-through;opacity:.6}` : ''}
${body.includes('class="gc') ? `.gc{display:flex;gap:14px;padding:14px;text-decoration:none}.gc img{width:84px;height:112px;object-fit:cover;border-radius:9px;flex:none}.gc h1{margin:4px 0 2px;font-size:18px;line-height:1.25}.gc .st{display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;font-size:13.5px}.gc .st b{color:var(--ink)}.gc .go{display:inline-block;margin-top:10px;padding:7px 12px;border-radius:9px;background:var(--o);color:#1a0a03;font-weight:800;font-size:14px}` : ''}
</style></head><body><div class="wrap">${body}<a class="brand" href="${origin}/">${HELMET}HundroRun<span>Open on HundroRun →</span></a></div>${script}</body></html>`;
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, s-maxage=300, stale-while-revalidate=3600',
      // anyone may put an embed in a frame; the rest of the site keeps its defaults
      'content-security-policy': "frame-ancestors *; default-src 'none'; img-src * data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
    },
  });
}

export const notFoundEmbed = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
