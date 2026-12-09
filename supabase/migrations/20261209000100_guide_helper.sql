-- Helper access for the GTA VI guide, so Claude can do guide chores for its author (asked for by the author).
--
-- Same design as the earlier helper (migration 1100, removed in 1300), with trophies added.
-- A key is only made by running this file in the Supabase SQL Editor; only its sha256
-- fingerprint is stored. Claude sends it in the X-Waymark-Key request header.
--
-- A key can only:
--   * read and save the text of its own guide (never publish, unpublish or delete it);
--   * change compendium items and category totals that the guide's author made, in the guide's game;
--   * add trophies to the game's trophy list.
-- It cannot delete anything, touch other guides, or act as a user.
--
-- Turn it off at any time:
--   update public.guide_agent_tokens set revoked = true;
create table if not exists public.guide_agent_tokens (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.guides(id) on delete cascade,
  token_hash text not null unique,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.guide_agent_tokens enable row level security;
-- no policies: only the functions below (security definer) can read it
revoke all on public.guide_agent_tokens from anon, authenticated;

create or replace function public.agent_guide(out guide_id uuid, out author_id uuid, out game_id text)
language plpgsql stable security definer set search_path = public as $$
declare
  k text := coalesce(current_setting('request.headers', true), '{}')::json->>'x-waymark-key';
begin
  if k is null or length(k) < 20 then
    raise exception 'no key' using errcode = '42501';
  end if;
  select g.id, g.author_id, g.game_id into guide_id, author_id, game_id
  from guide_agent_tokens t join guides g on g.id = t.guide_id
  where not t.revoked and t.token_hash = encode(extensions.digest(k, 'sha256'), 'hex');
  if guide_id is null or author_id is null then
    raise exception 'bad key' using errcode = '42501';
  end if;
end $$;
revoke all on function public.agent_guide() from public, anon, authenticated;

-- The guide, plus the author's compendium for its game
create or replace function public.agent_get()
returns json language plpgsql stable security definer set search_path = public as $$
declare a record;
begin
  select * into a from agent_guide();
  return json_build_object(
    'guide', (select json_build_object('id', id, 'title', title, 'status', status, 'game_id', game_id,
        'body', body, 'pins', pins, 'images', images, 'updated_at', updated_at, 'md5', md5(body))
      from guides where id = a.guide_id),
    'sections', coalesce((select json_agg(json_build_object('id', id, 'name', name, 'totals', totals,
        'mine', created_by = a.author_id) order by position, created_at)
      from compendium_sections where game_id = a.game_id), '[]'),
    'entries', coalesce((select json_agg(json_build_object('id', e.id, 'section_id', e.section_id, 'key', e.key,
        'name', e.name, 'category', e.category, 'location', e.location, 'note', e.note, 'num', e.num,
        'unverified', e.unverified, 'details', e.details, 'map_x', e.map_x, 'image', e.image,
        'mine', e.created_by = a.author_id) order by e.created_at)
      from compendium_entries e where e.game_id = a.game_id), '[]')
  );
end $$;

-- Save the guide text. p_expect is md5 of the text it was based on, so an edit
-- made meanwhile on the phone is never overwritten. Stats come from the app's
-- own renderer and are only sanity-checked here.
create or replace function public.agent_save_body(p_expect text, p_body text,
  p_checks int, p_sections int, p_splits boolean)
returns json language plpgsql volatile security definer set search_path = public as $$
declare a record; cur text; t timestamptz;
begin
  select * into a from agent_guide();
  if p_body is null or length(p_body) > 400000 then raise exception 'text too long'; end if;
  if p_checks < 0 or p_checks > 20000 or p_sections < 0 or p_sections > 2000 then
    raise exception 'bad stats';
  end if;
  select body into cur from guides where id = a.guide_id for update;
  if md5(cur) <> p_expect then
    raise exception 'guide changed since it was read' using errcode = '40001';
  end if;
  update guides set body = p_body, check_count = p_checks, section_count = p_sections,
    has_splits = coalesce(p_splits, has_splits), updated_at = now()
  where id = a.guide_id returning updated_at into t;
  return json_build_object('md5', md5(p_body), 'updated_at', t);
end $$;

-- Change one compendium item the author made (only these fields)
create or replace function public.agent_update_entry(p_entry uuid, p_patch jsonb)
returns json language plpgsql volatile security definer set search_path = public as $$
declare a record; e compendium_entries; bad text;
begin
  select * into a from agent_guide();
  select k into bad from jsonb_object_keys(p_patch) k
    where k not in ('name', 'category', 'location', 'note', 'num', 'unverified', 'details', 'section_id') limit 1;
  if bad is not null then raise exception 'cannot change %', bad; end if;
  select * into e from compendium_entries where id = p_entry for update;
  if e.id is null or e.game_id <> a.game_id or e.created_by is distinct from a.author_id then
    raise exception 'not this author''s item' using errcode = '42501';
  end if;
  if p_patch ? 'section_id' and not exists (select 1 from compendium_sections s
      where s.id = (p_patch->>'section_id')::uuid and s.game_id = a.game_id and s.created_by = a.author_id) then
    raise exception 'not this author''s category' using errcode = '42501';
  end if;
  update compendium_entries set
    name = case when p_patch ? 'name' then coalesce(nullif(btrim(p_patch->>'name'), ''), name) else name end,
    category = case when p_patch ? 'category' then coalesce(btrim(p_patch->>'category'), '') else category end,
    location = case when p_patch ? 'location' then coalesce(btrim(p_patch->>'location'), '') else location end,
    note = case when p_patch ? 'note' then coalesce(btrim(p_patch->>'note'), '') else note end,
    num = case when p_patch ? 'num' then (p_patch->>'num')::int else num end,
    unverified = case when p_patch ? 'unverified' then (p_patch->>'unverified')::boolean else unverified end,
    details = case when p_patch ? 'details' then p_patch->'details' else details end,
    section_id = case when p_patch ? 'section_id' then (p_patch->>'section_id')::uuid else section_id end
  where id = p_entry returning * into e;
  return to_json(e);
end $$;

-- Set or clear a category total ('' = whole category, else a sub-category name)
create or replace function public.agent_set_total(p_section uuid, p_key text, p_n int)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a record; t jsonb;
begin
  select * into a from agent_guide();
  if p_n is not null and (p_n < 1 or p_n > 99999) then raise exception 'bad total'; end if;
  update compendium_sections set totals = case when p_n is null then totals - coalesce(p_key, '')
      else totals || jsonb_build_object(coalesce(p_key, ''), p_n) end
  where id = p_section and game_id = a.game_id and created_by = a.author_id
  returning totals into t;
  if t is null then raise exception 'not this author''s category' using errcode = '42501'; end if;
  return t;
end $$;


-- Add trophies to the game's trophy list (made on first use, as the app does). Rows are
-- {key, name, note, grade, missable, secret}; a trophy already on the list (same name) is skipped.
-- Keys come from the app's trophyKey(). Returns how many were added.
create or replace function public.agent_add_trophies(p_rows jsonb)
returns int language plpgsql volatile security definer set search_path = public as $$
declare a record; sid uuid; r jsonb; n int := 0;
begin
  select * into a from agent_guide();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'bad rows'; end if;
  select id into sid from compendium_sections where game_id = a.game_id and kind = 'trophies';
  if sid is null then
    insert into compendium_sections (game_id, name, kind, position, created_by)
    values (a.game_id, 'Trophies', 'trophies', 1000, a.author_id) returning id into sid;
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if coalesce(btrim(r->>'name'), '') = '' or coalesce(r->>'key', '') !~ '^t-[a-z0-9-]{1,64}$' then
      raise exception 'bad trophy %', r->>'name';
    end if;
    if exists (select 1 from compendium_entries where section_id = sid and lower(name) = lower(btrim(r->>'name')))
       or exists (select 1 from compendium_entries where game_id = a.game_id and key = r->>'key') then
      continue;
    end if;
    insert into compendium_entries (section_id, game_id, key, name, note, location, grade, missable, secret, created_by)
    values (sid, a.game_id, r->>'key', left(btrim(r->>'name'), 120), left(coalesce(btrim(r->>'note'), ''), 500), '',
      case when r->>'grade' in ('platinum', 'gold', 'silver', 'bronze') then r->>'grade' else 'bronze' end,
      coalesce((r->>'missable')::boolean, false), coalesce((r->>'secret')::boolean, false), a.author_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.agent_add_trophies(jsonb) from public;

grant execute on function public.agent_get() to anon, authenticated;
grant execute on function public.agent_save_body(text, text, int, int, boolean) to anon, authenticated;
grant execute on function public.agent_update_entry(uuid, jsonb) to anon, authenticated;
grant execute on function public.agent_set_total(uuid, text, int) to anon, authenticated;
grant execute on function public.agent_add_trophies(jsonb) to anon, authenticated;

notify pgrst, 'reload schema';

-- Make the key for the GTA VI guide. It is shown ONCE, here, in the results.
-- Save it as the X-Waymark-Key network secret of the waymark cloud environment. Never paste it in a chat.
with t as materialized (select 'wm_' || encode(extensions.gen_random_bytes(24), 'hex') as k),
ins as (
  insert into public.guide_agent_tokens (guide_id, token_hash)
  select g.id, encode(extensions.digest(t.k, 'sha256'), 'hex')
  from t, public.guides g where g.id = '263e7d82-378e-411a-b651-7be04a923d0c'
  returning 1
)
select case when (select count(*) from ins) = 1 then k else 'guide not found' end as your_key from t;
