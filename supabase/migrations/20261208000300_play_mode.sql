-- Play mode: private draft guides written while playing, and compendium entries marked unverified.

-- A draft is visible only to its author (the existing select policy already shows authors their own rows).
alter table public.guides drop constraint if exists guides_status_check;
alter table public.guides add constraint guides_status_check check (status in ('published', 'hidden', 'draft'));

-- An entry the author has not confirmed yet ("I think it is here"); readers see it marked as such.
alter table public.compendium_entries add column if not exists unverified boolean not null default false;
