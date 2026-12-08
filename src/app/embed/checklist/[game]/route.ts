// Embed: one collectibles checklist ("all 53 Guns"), numbered, with locations. Ticks stay in the visitor's browser.
import { itemsOnly } from '@/lib/trophies';
import type { NextRequest } from 'next/server';
import { anonDb } from '@/lib/site';
import { esc } from '@/lib/format';
import { loadCompendium } from '@/lib/compendium';
import { absFrom, embedPage, notFoundEmbed } from '@/lib/embed';

export async function GET(req: NextRequest, ctx: RouteContext<'/embed/checklist/[game]'>) {
  const { game: gameId } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const abs = absFrom(req.nextUrl.origin);
  const sb = anonDb();
  const { data: game } = await sb.from('games').select('id,name').eq('id', gameId).maybeSingle();
  if (!game) return notFoundEmbed();
  const comp = itemsOnly(await loadCompendium(sb, game.id));
  const sec = comp.sections.find((s) => s.id === sp.get('section'));
  if (!sec) return notFoundEmbed();
  const sub = sp.get('sub') || '';
  const items = sec.entries.filter((e) => !sub || e.category.trim() === sub).sort((a, b) => (a.nth ?? 1e9) - (b.nth ?? 1e9));
  const what = sub || sec.name;
  const total = (sub ? sec.totals[sub] : sec.totals['']) || items.length;
  const page = `/games/${game.id}/checklist?section=${sec.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}`;
  const rows = items
    .map(
      (e) =>
        `<li data-k="${esc(e.key)}"><input type="checkbox" aria-label="Got ${esc(e.name)}"><span class="n">${e.nth ? '#' + e.nth : ''}</span><a href="${abs(`/games/${game.id}/compendium/${encodeURIComponent(e.key)}`)}"><b>${esc(e.name)}</b>${e.location ? `<small>${esc(e.location)}</small>` : ''}</a></li>`,
    )
    .join('');
  const body = `<div class="ckh" style="--c:${sec.color}"><a href="${abs(page)}" style="text-decoration:none"><h1>${esc(game.name)}: all ${total} ${esc(what)}</h1></a>
<div class="mute" id="cnt">0 / ${total} found</div><div class="bar"><i id="bar"></i></div></div>
<ul class="ck" style="--c:${sec.color};${sp.get('height') ? `--h:${Math.min(2000, Math.max(160, Number(sp.get('height')) || 420))}px` : ''}">${rows || '<li class="mute">Nothing listed yet.</li>'}</ul>`;
  const key = JSON.stringify(`hr:embed:${game.id}:${sec.id}:${sub}`);
  const script = `<script>(function(){var K=${key},T=${total},s={};try{s=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
function draw(){var n=0;document.querySelectorAll('.ck li[data-k]').forEach(function(li){var on=!!s[li.dataset.k];li.classList.toggle('got',on);li.querySelector('input').checked=on;if(on)n++});
document.getElementById('cnt').textContent=n+' / '+T+' found';document.getElementById('bar').style.width=Math.min(100,n/T*100)+'%'}
document.querySelectorAll('.ck input').forEach(function(i){i.addEventListener('change',function(){var k=i.closest('li').dataset.k;if(i.checked)s[k]=1;else delete s[k];try{localStorage.setItem(K,JSON.stringify(s))}catch(e){}draw()})});draw()})()</script>`;
  return embedPage(req.nextUrl.origin, `${game.name}: all ${what}`, body, sp.get('theme'), script);
}
