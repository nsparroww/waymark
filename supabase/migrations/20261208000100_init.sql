-- Waymark: core schema
-- Everything readers can see is public; everything a user writes is owned by them and
-- protected by row level security. Progress, votes and compendium ticks are private.

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username extensions.citext not null unique check (username ~ '^[A-Za-z0-9_]{3,24}$'),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  n int := 0;
begin
  base := regexp_replace(coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player'), '[^A-Za-z0-9_]', '', 'g');
  if length(base) < 3 then base := base || 'player'; end if;
  base := left(base, 20);
  candidate := base;
  while exists (select 1 from public.profiles where username = candidate::extensions.citext) loop
    n := n + 1;
    candidate := base || n;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- games
create table public.games (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  name text not null check (length(name) between 1 and 160),
  genre text,
  release_year int check (release_year between 1950 and 2100),
  cover_url text,
  art text,                       -- built-in generated cover style when there is no cover_url
  igdb_id bigint unique,
  is_sample boolean not null default false,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index games_name_idx on public.games using btree (lower(name));

-- ---------------------------------------------------------------- guides
create type public.guide_type as enum ('complete', 'story', 'lore', 'speedrun', 'collect', 'boss');

create table public.guides (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games on delete cascade,
  author_id uuid references public.profiles on delete set null default auth.uid(),
  author_name text,               -- only for seeded sample guides that have no account
  type public.guide_type not null,
  title text not null check (length(title) between 3 and 140),
  summary text not null default '' check (length(summary) <= 400),
  body text not null default '' check (length(body) <= 400000),
  map jsonb,                      -- {"kind":"builtin","name":"hollowmere","height":640} or {"kind":"image","src":"…","height":…}
  pins jsonb not null default '[]',
  images jsonb not null default '{}',
  -- derived on save by the server so lists never need the body
  check_count int not null default 0,
  section_count int not null default 0,
  pin_count int not null default 0,
  has_splits boolean not null default false,
  version int not null default 1,
  status text not null default 'published' check (status in ('published', 'hidden')),
  like_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index guides_game_idx on public.guides (game_id);
create index guides_rank_idx on public.guides (like_count desc, updated_at desc);
create index guides_new_idx on public.guides (updated_at desc);

create function public.guides_touch() returns trigger language plpgsql as $$
begin
  -- votes only change like_count; they are not edits
  if current_setting('waymark.vote', true) = 'on' then
    return new;
  end if;
  new.like_count := old.like_count;   -- authors cannot change their own count
  new.updated_at := now();
  if new.body is distinct from old.body or new.title is distinct from old.title then
    new.version := old.version + 1;
  end if;
  return new;
end $$;
create trigger guides_touch before update on public.guides
  for each row execute function public.guides_touch();

-- ---------------------------------------------------------------- votes
create table public.guide_votes (
  guide_id uuid not null references public.guides on delete cascade,
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (guide_id, user_id)
);

create function public.guide_votes_count() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('waymark.vote', 'on', true);
  if tg_op = 'INSERT' then
    update public.guides set like_count = like_count + 1 where id = new.guide_id;
  else
    update public.guides set like_count = greatest(like_count - 1, 0) where id = old.guide_id;
  end if;
  perform set_config('waymark.vote', 'off', true);
  return null;
end $$;
create trigger guide_votes_count after insert or delete on public.guide_votes
  for each row execute function public.guide_votes_count();

-- ---------------------------------------------------------------- progress
create table public.guide_progress (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  guide_id uuid not null references public.guides on delete cascade,
  check_id text not null check (length(check_id) <= 120),
  done_at timestamptz not null default now(),
  primary key (user_id, guide_id, check_id)
);
create index guide_progress_recent_idx on public.guide_progress (user_id, done_at desc);

-- ---------------------------------------------------------------- compendium
create table public.compendium_sections (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games on delete cascade,
  name text not null check (length(name) between 1 and 80),
  position int not null default 0,
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index compendium_sections_game_idx on public.compendium_sections (game_id, position);

create table public.compendium_entries (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.compendium_sections on delete cascade,
  game_id text not null references public.games on delete cascade,
  key text not null check (key ~ '^[a-z0-9-]{1,64}$'),
  name text not null check (length(name) between 1 and 120),
  category text not null default '',
  location text not null default '',
  note text not null default '',
  created_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (game_id, key)
);
create index compendium_entries_section_idx on public.compendium_entries (section_id);

create table public.compendium_progress (
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  entry_id uuid not null references public.compendium_entries on delete cascade,
  done_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);

-- ---------------------------------------------------------------- row level security
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.guides enable row level security;
alter table public.guide_votes enable row level security;
alter table public.guide_progress enable row level security;
alter table public.compendium_sections enable row level security;
alter table public.compendium_entries enable row level security;
alter table public.compendium_progress enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid()));

create policy "games are public" on public.games for select using (true);
create policy "signed-in users add games" on public.games for insert to authenticated
  with check (created_by = auth.uid() and is_sample = false and igdb_id is null);

create policy "published guides are public" on public.guides for select
  using (status = 'published' or author_id = auth.uid());
create policy "write own guides" on public.guides for insert to authenticated
  with check (author_id = auth.uid() and author_name is null and like_count = 0);
create policy "update own guides" on public.guides for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid() and author_name is null);
create policy "delete own guides" on public.guides for delete to authenticated
  using (author_id = auth.uid());

create policy "see own votes" on public.guide_votes for select to authenticated using (user_id = auth.uid());
create policy "vote" on public.guide_votes for insert to authenticated with check (user_id = auth.uid());
create policy "unvote" on public.guide_votes for delete to authenticated using (user_id = auth.uid());

create policy "own progress" on public.guide_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "sections are public" on public.compendium_sections for select using (true);
create policy "add sections" on public.compendium_sections for insert to authenticated with check (created_by = auth.uid());
create policy "edit own sections" on public.compendium_sections for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "delete own sections" on public.compendium_sections for delete to authenticated using (created_by = auth.uid());

create policy "entries are public" on public.compendium_entries for select using (true);
create policy "add entries" on public.compendium_entries for insert to authenticated with check (created_by = auth.uid());
create policy "edit own entries" on public.compendium_entries for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "delete own entries" on public.compendium_entries for delete to authenticated using (created_by = auth.uid());

create policy "own compendium ticks" on public.compendium_progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- media storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guide-media', 'guide-media', true, 8388608, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "upload into own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'guide-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own media" on storage.objects for delete to authenticated
  using (bucket_id = 'guide-media' and (storage.foldername(name))[1] = auth.uid()::text);
