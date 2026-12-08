-- Fix: clearing a text field on a compendium item stores '' (the columns are not null).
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
grant execute on function public.agent_update_entry(uuid, jsonb) to anon, authenticated;
notify pgrst, 'reload schema';
