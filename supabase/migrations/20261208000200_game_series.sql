-- Series and platforms for games, so the site can group games into series shelves.
alter table public.games add column if not exists series text;
alter table public.games add column if not exists platforms text;
create index if not exists games_series_idx on public.games (series, release_year);
