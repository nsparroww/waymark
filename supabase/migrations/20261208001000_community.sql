-- Community: follow authors, game requests with votes.

-- Follow an author. seen_at is when the follower last looked at that author's updates.
create table if not exists public.follows (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, author_id),
  check (user_id <> author_id)
);
create index if not exists follows_author_idx on public.follows (author_id);
alter table public.follows enable row level security;
drop policy if exists "own follows" on public.follows;
create policy "own follows" on public.follows for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- follower count is public, the list of followers is not
create or replace function public.follower_count(p_author uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.follows where author_id = p_author
$$;
grant execute on function public.follower_count(uuid) to anon, authenticated;

-- Game requests: readers ask for a game and vote.
create table if not exists public.game_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_by uuid default auth.uid() references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists game_requests_name_idx on public.game_requests (lower(btrim(name)));
alter table public.game_requests enable row level security;
drop policy if exists "requests are public" on public.game_requests;
create policy "requests are public" on public.game_requests for select using (true);
drop policy if exists "add requests" on public.game_requests;
create policy "add requests" on public.game_requests for insert to authenticated with check (created_by = auth.uid());

create table if not exists public.game_request_votes (
  request_id uuid not null references public.game_requests on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (request_id, user_id)
);
alter table public.game_request_votes enable row level security;
drop policy if exists "own votes" on public.game_request_votes;
create policy "own votes" on public.game_request_votes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- requests with their vote counts, whether the caller voted, and the game page once it exists
create or replace function public.request_list() returns table (id uuid, name text, votes int, mine boolean, created_at timestamptz, game_id text)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, count(v.user_id)::int, coalesce(bool_or(v.user_id = auth.uid()), false), r.created_at,
         (select g.id from public.games g where lower(g.name) = lower(btrim(r.name)) limit 1)
  from public.game_requests r left join public.game_request_votes v on v.request_id = r.id
  group by r.id
  order by count(v.user_id) desc, r.created_at
  limit 300
$$;
grant execute on function public.request_list() to anon, authenticated;

notify pgrst, 'reload schema';
