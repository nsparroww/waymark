-- High-detail maps: the big image is cut into zoom-level tiles (like Google Maps) in the uploader's browser.
-- tiles: storage folder holding {z}/{x}/{y}.jpg; width/height_px: full image size; max_zoom: deepest tile level.
alter table public.game_maps add column if not exists tiles text check (tiles is null or length(tiles) between 1 and 300);
alter table public.game_maps add column if not exists width int check (width is null or width between 256 and 65536);
alter table public.game_maps add column if not exists height_px int check (height_px is null or height_px between 256 and 65536);
alter table public.game_maps add column if not exists max_zoom int check (max_zoom is null or max_zoom between 0 and 9);

-- tiles must also come from the uploader's own folder
drop policy if exists "add a game's first map" on public.game_maps;
create policy "add a game's first map" on public.game_maps for insert to authenticated
  with check (created_by = auth.uid() and split_part(src, '/', 1) = auth.uid()::text
              and (tiles is null or split_part(tiles, '/', 1) = auth.uid()::text));
drop policy if exists "replace own map" on public.game_maps;
create policy "replace own map" on public.game_maps for update to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin))
  with check (split_part(src, '/', 1) = auth.uid()::text and (tiles is null or split_part(tiles, '/', 1) = auth.uid()::text));
