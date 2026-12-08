// Loads the game catalogue straight into the database (the alternative to pasting supabase/seed.sql).
// Usage: npm run seed    (reads .env.local; needs SUPABASE_SECRET_KEY, and the game_series migration applied)
// Removes every other seeded game (no creator), with its guides and compendium. User-added games are kept.
import { createClient } from '@supabase/supabase-js';
import { catalog } from './catalog';

try {
  process.loadEnvFile('.env.local');
} catch {}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY');
const sb = createClient(url, key, { auth: { persistSession: false } });

const ids = catalog.map((g) => g.id);
const del = await sb.from('games').delete().is('created_by', null).not('id', 'in', `(${ids.map((i) => `"${i}"`).join(',')})`);
if (del.error) throw new Error('remove other games: ' + del.error.message);
const up = await sb.from('games').upsert(catalog);
if (up.error) throw new Error('games: ' + up.error.message);
console.log(`Loaded ${catalog.length} games`);
