# Waymark

A site where anyone can write and read game walkthroughs: 100% routes with interactive maps and
checklists, lore guides that label every claim as canon, inferred or theory, and speedrun routes with a
built-in splits timer. Ticking a step can also fill in the game's compendium (creatures, relics,
weapons…), and helpful votes rank the best guides first.

Built with Next.js 16 (App Router) and Supabase (Postgres, auth, storage).

## What works

- **Accounts**: email and password sign-up. Progress, votes and compendium ticks sync across devices.
  Readers who aren't signed in keep ticks in their browser; these move into the account when they sign in.
- **Reader**: contents with per-chapter progress, "you are here" plus follow-along scrolling, spoilers,
  interactive map (pan, zoom, pinch, filters, found pins), splits timer, helpful votes.
- **Compendium**: sections and entries per game, created by any signed-in user. Steps tagged
  `@entry(key)` log the entry when ticked, and collecting an entry ticks the step back.
- **Guide setup**: each guide has its own setup, so nothing from one game shows up in another. Writers name
  their sections (Mission, Chapter, Level…), pick their own emoji markers and tags, make their own map pin
  types and switch reader tools off. Lives in the editor and in Play mode.
- **Editor**: templates per guide type, toolbar, live preview, drag/paste images (resized, uploaded to
  storage), upload a map and click to place pins, compendium link picker, autosaved drafts, edit your own
  guides, "suggest an edit" copies someone else's.
- **Security**: row level security on every table; users can only change their own guides, progress,
  votes, uploads and compendium entries. Vote counts can only change through votes.

## Run it locally

Needs Node 20.9+ and Docker.

```bash
npm install
npx supabase start          # local Postgres, auth and storage in Docker
npx supabase db reset       # applies supabase/migrations
npm run seed                # the game catalogue (every Zelda and GTA game)
npm run dev                 # http://localhost:3000
```

`.env.local` must hold the URL and keys that `npx supabase start` prints (see `.env.example`).
If Docker can't reach Amazon's registry, prefix the Supabase commands with
`SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io`.

Checks: `npm run typecheck`, `npx eslint src scripts`, `npm run build`.

## Deploy

No command line needed: everything is done on the Supabase and Vercel websites.

1. **Supabase** (database, accounts, image storage): create a project at supabase.com. In its
   **SQL Editor**, paste and run each file in `supabase/migrations/` in order, then
   `supabase/seed.sql` (the game catalogue; safe to re-run).
2. **Vercel** (hosting): import this GitHub repository and add two environment variables from
   Supabase → Project Settings → API Keys / Data API: `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Deploy.
3. **Back in Supabase** → Authentication → URL Configuration: set the Site URL to the Vercel address and
   add `https://<address>/auth/callback` to the redirect URLs.

Keep the secret key (`sb_secret_…`) out of Vercel; it is only for local scripts such as `npm run seed`.
To add games: add them to `supabase/seed/games.json`, put a cover at `public/covers/<id>.webp`
(the id is the name in lower case with dashes), run `npm run seed:sql`, then paste `supabase/seed.sql`
into the SQL Editor. Re-running it removes other seeded games, never games that users added.

## Layout

| Path | What it is |
| --- | --- |
| `supabase/migrations/` | Database schema, security rules and the media bucket |
| `supabase/seed/games.json`, `public/covers/`, `scripts/catalog.ts` | The game catalogue and its covers |
| `src/lib/format.ts` | Guide markup renderer, shared by server and browser |
| `src/lib/compendium.ts` | Compendium loading and collect/uncollect logic |
| `src/lib/map-dom.ts`, `src/lib/splits-dom.ts` | Interactive map and splits timer |
| `src/app/` | Pages: home, games, game, compendium, guide reader, editor, sign-in |

## Guide markup

| Write | Get |
| --- | --- |
| `# Chapter` / `## Boss: Name` | Sections listed in the contents |
| `- [ ] Item` | Checklist step |
| `\|\|secret\|\|`, `:::spoiler Title … :::` | Spoilers |
| `> tip`, `:::warn Missable … :::` | Tip and missable callouts |
| `:::canon Source … :::`, `:::inferred`, `:::theory` | Lore labels |
| `:::splits Title` + `Segment \| 1:23.45` lines + `:::` | Splits timer |
| `@pin(p1)`, `@entry(grey-heron)` | Map pin and compendium links |
| `![caption](img:key)` | Uploaded image |

## Next steps

- Import the full games catalogue from IGDB (needs a Twitch developer account).
- Admin bulk import for compendium lists, with a preview before publishing.
- Moderation: reports, hiding guides, admin roles (the `is_admin` column is ready).
- Route planner on top of map pins (requirements and missables per pin).
