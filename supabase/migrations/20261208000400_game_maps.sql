-- One shared map image per game, and a map position for each compendium entry.

create table if not exists public.game_maps (
  game_id text primary key references public.games on delete cascade,
  src text not null check (length(src) between 1 and 300),   -- a path in the guide-media bucket
  height int not null check (height between 100 and 4000),   -- map height when its width is 1000
  created_by uuid references public.profiles on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.game_maps enable row level security;

drop policy if exists "maps are public" on public.game_maps;
create policy "maps are public" on public.game_maps for select using (true);

-- Anyone signed in can give a game its first map (the primary key stops a second one),
-- only from their own upload folder. The uploader, or an admin, can replace it.
drop policy if exists "add a game's first map" on public.game_maps;
create policy "add a game's first map" on public.game_maps for insert to authenticated
  with check (created_by = auth.uid() and split_part(src, '/', 1) = auth.uid()::text);
drop policy if exists "replace own map" on public.game_maps;
create policy "replace own map" on public.game_maps for update to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin))
  with check (split_part(src, '/', 1) = auth.uid()::text);

-- Position on the game map, 0–1 from the left and from the top. Empty when not placed.
alter table public.compendium_entries add column if not exists map_x real check (map_x between 0 and 1);
alter table public.compendium_entries add column if not exists map_y real check (map_y between 0 and 1);

-- Anyone signed in may put an entry on the map while it has no position;
-- once placed, only the person who added the entry can move or clear it.
create or replace function public.place_compendium_entry(p_entry uuid, p_x real, p_y real)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if (p_x is null) <> (p_y is null) or p_x not between 0 and 1 or p_y not between 0 and 1 then return false; end if;
  update public.compendium_entries set map_x = p_x, map_y = p_y
   where id = p_entry and (created_by = auth.uid() or (map_x is null and p_x is not null));
  return found;
end $$;
revoke all on function public.place_compendium_entry(uuid, real, real) from public, anon;
grant execute on function public.place_compendium_entry(uuid, real, real) to authenticated;
