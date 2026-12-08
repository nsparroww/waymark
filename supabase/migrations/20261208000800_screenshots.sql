-- Screenshot inbox: screenshots uploaded in a batch from Play mode, waiting to be attached to a
-- guide step or a compendium entry. Private to the person who uploaded them.
-- Run once in the Supabase SQL Editor.

create table if not exists public.screenshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade default auth.uid(),
  game_id text not null references public.games on delete cascade,
  path text not null check (length(path) <= 200),
  width int,
  height int,
  created_at timestamptz not null default now()
);
create index if not exists screenshots_user_game_idx on public.screenshots (user_id, game_id, created_at);
alter table public.screenshots enable row level security;

drop policy if exists "own screenshots" on public.screenshots;
create policy "own screenshots" on public.screenshots for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and path like auth.uid()::text || '/%');

notify pgrst, 'reload schema';
