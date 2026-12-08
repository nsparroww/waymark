-- Reader feedback on guides and the compendium:
--   step_comments      public comments on one guide step
--   guide_suggestions  "suggest a correction", private between the reader and the guide's author
--   confirmations      "It's there" / "Not there" votes on unverified steps and compendium entries
-- Run once in the Supabase SQL Editor.

-- ---------------------------------------------------------------- step comments
create table if not exists public.step_comments (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides on delete cascade,
  check_id text not null check (length(check_id) between 1 and 120),
  user_id uuid not null references public.profiles on delete cascade default auth.uid(),
  body text not null check (length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists step_comments_guide_idx on public.step_comments (guide_id, created_at);
alter table public.step_comments enable row level security;

drop policy if exists "comments on visible guides" on public.step_comments;
create policy "comments on visible guides" on public.step_comments for select
  using (exists (select 1 from public.guides g where g.id = guide_id and (g.status = 'published' or g.author_id = auth.uid())));
drop policy if exists "comment on published guides" on public.step_comments;
create policy "comment on published guides" on public.step_comments for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.guides g where g.id = guide_id and g.status = 'published'));
drop policy if exists "delete own comments, or any on own guide" on public.step_comments;
create policy "delete own comments, or any on own guide" on public.step_comments for delete to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));

-- ---------------------------------------------------------------- suggested corrections
create table if not exists public.guide_suggestions (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides on delete cascade,
  check_id text check (check_id is null or length(check_id) between 1 and 120),  -- null: about the whole guide
  step_text text not null default '' check (length(step_text) <= 500),          -- the step as the reader saw it
  user_id uuid not null references public.profiles on delete cascade default auth.uid(),
  body text not null check (length(btrim(body)) between 1 and 1000),
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists guide_suggestions_guide_idx on public.guide_suggestions (guide_id, status, created_at desc);
alter table public.guide_suggestions enable row level security;

drop policy if exists "see own suggestions, or those on own guides" on public.guide_suggestions;
create policy "see own suggestions, or those on own guides" on public.guide_suggestions for select to authenticated
  using (user_id = auth.uid() or exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));
drop policy if exists "suggest on published guides" on public.guide_suggestions;
create policy "suggest on published guides" on public.guide_suggestions for insert to authenticated
  with check (user_id = auth.uid() and status = 'open' and exists (select 1 from public.guides g where g.id = guide_id and g.status = 'published' and g.author_id is distinct from auth.uid()));
drop policy if exists "authors resolve suggestions" on public.guide_suggestions;
create policy "authors resolve suggestions" on public.guide_suggestions for update to authenticated
  using (exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()))
  with check (exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));
drop policy if exists "withdraw own open suggestion" on public.guide_suggestions;
create policy "withdraw own open suggestion" on public.guide_suggestions for delete to authenticated
  using (user_id = auth.uid() and status = 'open');
-- authors only change the status, never what the reader wrote
revoke update on public.guide_suggestions from authenticated, anon;
grant update (status, resolved_at) on public.guide_suggestions to authenticated;

-- ---------------------------------------------------------------- confirmations
create table if not exists public.confirmations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  entry_id uuid references public.compendium_entries on delete cascade,
  guide_id uuid references public.guides on delete cascade,
  check_id text check (check_id is null or length(check_id) between 1 and 120),
  vote smallint not null check (vote in (1, -1)),
  created_at timestamptz not null default now(),
  check ((entry_id is not null) <> (guide_id is not null and check_id is not null)),
  unique (user_id, entry_id),
  unique (user_id, guide_id, check_id)
);
alter table public.confirmations enable row level security;

-- votes themselves are private; everyone sees the totals through the functions below
drop policy if exists "own confirmations" on public.confirmations;
create policy "own confirmations" on public.confirmations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.step_confirmations(p_guide uuid)
returns table (check_id text, ups int, downs int)
language sql stable security definer set search_path = public as $$
  select c.check_id, count(*) filter (where c.vote = 1)::int, count(*) filter (where c.vote = -1)::int
    from public.confirmations c
    join public.guides g on g.id = c.guide_id and (g.status = 'published' or g.author_id = auth.uid())
   where c.guide_id = p_guide
   group by c.check_id
$$;

create or replace function public.entry_confirmations(p_game text)
returns table (entry_id uuid, ups int, downs int)
language sql stable security definer set search_path = public as $$
  select c.entry_id, count(*) filter (where c.vote = 1)::int, count(*) filter (where c.vote = -1)::int
    from public.confirmations c
    join public.compendium_entries e on e.id = c.entry_id
   where e.game_id = p_game
   group by c.entry_id
$$;

revoke all on function public.step_confirmations(uuid) from public;
revoke all on function public.entry_confirmations(text) from public;
grant execute on function public.step_confirmations(uuid) to anon, authenticated;
grant execute on function public.entry_confirmations(text) to anon, authenticated;

notify pgrst, 'reload schema';
