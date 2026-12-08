-- Batch 5: trophies, "what's new" notes for followers, corrections with new wording, tip links.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- ---------------------------------------------------------------- trophies
-- A game's trophy list is a compendium category of kind 'trophies' (one per game).
-- Entries in it: name = trophy name, note = the trophy's own description,
-- location = tips on how to get it, grade = platinum/gold/silver/bronze.
-- Guide steps link to a trophy with @entry(key), like any collectible, so ticking the step ticks the trophy.
alter table public.compendium_sections add column if not exists kind text not null default 'items';
do $$ begin
  alter table public.compendium_sections add constraint compendium_sections_kind_check check (kind in ('items', 'trophies'));
exception when duplicate_object then null; end $$;
create unique index if not exists compendium_sections_one_trophy_list on public.compendium_sections (game_id) where kind = 'trophies';

alter table public.compendium_entries add column if not exists grade text;
do $$ begin
  alter table public.compendium_entries add constraint compendium_entries_grade_check check (grade is null or grade in ('platinum', 'gold', 'silver', 'bronze'));
exception when duplicate_object then null; end $$;
alter table public.compendium_entries add column if not exists missable boolean not null default false;
alter table public.compendium_entries add column if not exists secret boolean not null default false;

-- ---------------------------------------------------------------- what's new, for followers
-- The author writes a short note ("Added Mission 12") when they update a guide.
create table if not exists public.guide_updates (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides on delete cascade,
  note text not null check (length(btrim(note)) between 1 and 280),
  step_total int not null default 0 check (step_total >= 0),  -- steps in the guide when the note was posted
  created_at timestamptz not null default now()
);
create index if not exists guide_updates_guide_idx on public.guide_updates (guide_id, created_at desc);
alter table public.guide_updates enable row level security;

drop policy if exists "updates on visible guides" on public.guide_updates;
create policy "updates on visible guides" on public.guide_updates for select
  using (exists (select 1 from public.guides g where g.id = guide_id and (g.status = 'published' or g.author_id = auth.uid())));
drop policy if exists "authors post updates" on public.guide_updates;
create policy "authors post updates" on public.guide_updates for insert to authenticated
  with check (exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));
drop policy if exists "authors delete updates" on public.guide_updates;
create policy "authors delete updates" on public.guide_updates for delete to authenticated
  using (exists (select 1 from public.guides g where g.id = guide_id and g.author_id = auth.uid()));

-- ---------------------------------------------------------------- corrections with new wording
-- A reader can write how the step should read; the author applies it with one tap.
alter table public.guide_suggestions add column if not exists proposed text;
do $$ begin
  alter table public.guide_suggestions add constraint guide_suggestions_proposed_check check (proposed is null or length(btrim(proposed)) between 1 and 500);
exception when duplicate_object then null; end $$;

-- A step's id comes from its wording, so new wording means a new id. When the author applies a
-- correction, readers' ticks, comments and votes move from the old id to the new one.
create or replace function public.rename_check(p_guide uuid, p_old text, p_new text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from guides where id = p_guide and author_id = auth.uid()) then
    raise exception 'not your guide';
  end if;
  if p_old = p_new or length(p_new) not between 1 and 120 then return; end if;
  update guide_progress gp set check_id = p_new where gp.guide_id = p_guide and gp.check_id = p_old
    and not exists (select 1 from guide_progress x where x.user_id = gp.user_id and x.guide_id = p_guide and x.check_id = p_new);
  delete from guide_progress where guide_id = p_guide and check_id = p_old;
  update confirmations c set check_id = p_new where c.guide_id = p_guide and c.check_id = p_old
    and not exists (select 1 from confirmations x where x.user_id = c.user_id and x.guide_id = p_guide and x.check_id = p_new);
  update step_comments set check_id = p_new where guide_id = p_guide and check_id = p_old;
  update guide_suggestions set check_id = p_new where guide_id = p_guide and check_id = p_old;
end $$;
revoke execute on function public.rename_check(uuid, text, text) from public, anon;
grant execute on function public.rename_check(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- tip links
-- A link to the author's Ko-fi, PayPal.me, Buy Me a Coffee, Patreon, Streamlabs or Throne page.
alter table public.profiles add column if not exists tip_url text;
do $$ begin
  alter table public.profiles add constraint profiles_tip_url_check check (
    tip_url is null or tip_url ~ '^https://(www\.)?(ko-fi\.com|paypal\.me|buymeacoffee\.com|patreon\.com|streamlabs\.com|throne\.com)/[A-Za-z0-9_./-]{1,80}$'
  );
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
