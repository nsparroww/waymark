// Loads the sample games, guides and compendium into the database.
// Usage: npm run seed    (reads .env.local; needs SUPABASE_SECRET_KEY)
// Safe to re-run: sample rows are replaced, user content is never touched.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { guideStats } from '../src/lib/format';
import type { GuideDoc } from '../src/lib/types';

try {
  process.loadEnvFile('.env.local');
} catch {}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY');
const sb = createClient(url, key, { auth: { persistSession: false } });

type Seed = {
  games: { id: string; name: string; genre: string; release_year: number; art: string | null; is_sample: boolean }[];
  guides: (Omit<GuideDoc, 'id'> & { key: string; type: string; author_name: string; summary: string; likes: number; updated: string })[];
  compendium: { game_id: string; name: string; position: number; entries: { key: string; name: string; category: string; location: string; note: string }[] }[];
};
const data: Seed = JSON.parse(readFileSync(new URL('../supabase/seed/sample-data.json', import.meta.url), 'utf8'));

const must = <T,>(r: { data: T; error: { message: string } | null }, what: string) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

must(await sb.from('games').upsert(data.games.map((g) => ({ ...g, created_by: null }))), 'games');

const sampleGames = data.games.filter((g) => g.is_sample).map((g) => g.id);
must(await sb.from('guides').delete().not('author_name', 'is', null), 'clear sample guides');
for (const g of data.guides) {
  const doc: GuideDoc = { id: g.key, game_id: g.game_id, title: g.title, body: g.body, pins: g.pins, images: g.images, map: g.map };
  must(
    await sb.from('guides').insert({
      game_id: g.game_id,
      author_id: null,
      author_name: g.author_name,
      type: g.type,
      title: g.title,
      summary: g.summary,
      body: g.body,
      map: g.map,
      pins: g.pins,
      images: g.images,
      like_count: g.likes,
      created_at: g.updated + 'T12:00:00Z',
      updated_at: g.updated + 'T12:00:00Z',
      ...guideStats(doc),
    }),
    'guide ' + g.title,
  );
}

must(await sb.from('compendium_sections').delete().in('game_id', sampleGames).is('created_by', null), 'clear sample compendium');
for (const c of data.compendium) {
  const sec = must(
    await sb.from('compendium_sections').insert({ game_id: c.game_id, name: c.name, position: c.position, created_by: null }).select('id').single(),
    'section ' + c.name,
  );
  must(
    await sb.from('compendium_entries').insert(c.entries.map((e) => ({ ...e, section_id: (sec as { id: string }).id, game_id: c.game_id, created_by: null }))),
    'entries ' + c.name,
  );
}
console.log(`Seeded ${data.games.length} games, ${data.guides.length} guides, ${data.compendium.length} compendium sections.`);
