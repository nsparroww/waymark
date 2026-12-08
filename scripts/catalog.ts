// The game catalogue: supabase/seed/games.json plus the covers in public/covers.
// Used by make-seed-sql.mts (SQL to paste) and seed.mts (direct load with the secret key).
import { existsSync, readFileSync } from 'node:fs';

type CatalogEntry = { id: string; name: string; series: string; release_year: number; genre: string; platforms: string; wiki: string };

export type GameRow = {
  id: string;
  name: string;
  series: string;
  release_year: number;
  genre: string;
  platforms: string;
  cover_url: string | null;
  art: null;
  is_sample: false;
  created_by: null;
};

const list: CatalogEntry[] = JSON.parse(readFileSync(new URL('../supabase/seed/games.json', import.meta.url), 'utf8'));

export const catalog: GameRow[] = list.map((g) => {
  const cover = `/covers/${g.id}.webp`;
  return {
    id: g.id,
    name: g.name,
    series: g.series,
    release_year: g.release_year,
    genre: g.genre,
    platforms: g.platforms,
    cover_url: existsSync(new URL(`../public${cover}`, import.meta.url)) ? cover : null,
    art: null,
    is_sample: false,
    created_by: null,
  };
});
