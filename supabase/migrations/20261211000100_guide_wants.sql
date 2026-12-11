-- "I want a guide for this": readers ask for a guide on a game that has a page but no guide yet.
-- Writers see the most-wanted games on /requests.
create table if not exists public.guide_wants (
  game_id text not null references public.games on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
alter table public.guide_wants enable row level security;
drop policy if exists "own wants" on public.guide_wants;
create policy "own wants" on public.guide_wants for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- how many readers asked for a guide on one game, and whether the caller did
create or replace function public.guide_want_count(p_game text) returns table (wants int, mine boolean)
language sql stable security definer set search_path = public as $$
  select count(*)::int, coalesce(bool_or(user_id = auth.uid()), false) from public.guide_wants where game_id = p_game
$$;
grant execute on function public.guide_want_count(text) to anon, authenticated;

-- the most-wanted games, with how many published guides each has now
create or replace function public.wanted_guides() returns table (game_id text, name text, wants int, guides int, mine boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, count(w.user_id)::int,
         (select count(*)::int from public.guides x where x.game_id = g.id and x.status = 'published'),
         coalesce(bool_or(w.user_id = auth.uid()), false)
  from public.guide_wants w join public.games g on g.id = w.game_id
  group by g.id
  order by count(w.user_id) desc, max(w.created_at) desc
  limit 100
$$;
grant execute on function public.wanted_guides() to anon, authenticated;

notify pgrst, 'reload schema';
