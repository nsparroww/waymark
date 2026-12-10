-- Writer profiles: a short bio and links to where the writer's audience already is
-- (YouTube, Twitch, X, Bluesky, a website...). Shown on /u/<name> and under their guides,
-- and given to search engines as the author's sameAs links.
-- Paste into the Supabase SQL Editor and run. Safe to run twice.
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists links text[] not null default '{}';

do $$ begin
  alter table public.profiles add constraint profiles_bio_check check (bio is null or char_length(bio) <= 300);
exception when duplicate_object then null; end $$;

do $$ begin
  -- up to 6 links, each a plain https:// address (no spaces or markup)
  alter table public.profiles add constraint profiles_links_check check (
    cardinality(links) <= 6
    and (cardinality(links) = 0 or (E'\n' || array_to_string(links, E'\n')) ~ E'^(\nhttps://[^[:space:]<>"]{3,200})+$')
  );
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';
