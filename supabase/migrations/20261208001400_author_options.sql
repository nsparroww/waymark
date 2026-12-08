-- Batch 4: two optional settings an author can turn on for each guide.
--   spoiler_free: readers only see the names and text of missions they have reached
--   session_log:  keeps a private log of each play session (time, steps, items, pictures)
alter table public.guides add column if not exists spoiler_free boolean not null default false;
alter table public.guides add column if not exists session_log boolean not null default false;

-- One row per play session. A new session starts after 45 minutes without adding anything.
create table if not exists public.guide_sessions (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  checks_start int not null default 0,
  checks_end int not null default 0,
  sections_start int not null default 0,
  sections_end int not null default 0,
  images int not null default 0 check (images >= 0)
);
create index if not exists guide_sessions_guide_idx on public.guide_sessions (guide_id, last_at desc);
alter table public.guide_sessions enable row level security;

-- private: only the author sees and changes their own log, and only for their own guides
drop policy if exists "own sessions" on public.guide_sessions;
create policy "own sessions" on public.guide_sessions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));

notify pgrst, 'reload schema';
