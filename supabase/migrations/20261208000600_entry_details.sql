-- Compendium entries get a picture and free-form details (style, era, price…).
-- The existing "category" column is shown as the entry's sub-category.
alter table public.compendium_entries add column if not exists image text check (image is null or length(image) between 1 and 300);
alter table public.compendium_entries add column if not exists details jsonb not null default '[]'::jsonb
  check (jsonb_typeof(details) = 'array' and jsonb_array_length(details) <= 16);

-- a picture must come from the author's own storage folder
drop policy if exists "add entries" on public.compendium_entries;
create policy "add entries" on public.compendium_entries for insert to authenticated
  with check (created_by = auth.uid() and (image is null or image like auth.uid()::text || '/%'));
drop policy if exists "edit own entries" on public.compendium_entries;
create policy "edit own entries" on public.compendium_entries for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and (image is null or image like auth.uid()::text || '/%'));

notify pgrst, 'reload schema';
