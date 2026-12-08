-- Collectible counter: a total per category ('' key) or per sub-category name,
-- plus an optional hand-set number on an entry. Steps then show "3/53" on their own.
alter table public.compendium_sections add column if not exists totals jsonb not null default '{}'::jsonb;
alter table public.compendium_entries add column if not exists num int check (num is null or (num > 0 and num < 100000));
notify pgrst, 'reload schema';
