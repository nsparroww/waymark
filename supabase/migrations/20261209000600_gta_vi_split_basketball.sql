-- GTA VI: the three Basketball steps were all linked to one compendium entry, so all three showed 1/100.
-- This makes Basketball #2 (near Brian's mission) and #3 (west of the barber shop) their own entries,
-- copied from the first one, and points those two steps at them. Steps keep their text, so no ticks are lost.
do $$
declare
  src public.compendium_entries;
begin
  select * into src from public.compendium_entries where game_id = 'grand-theft-auto-vi' and key = 'basketball';
  if src.id is null then
    raise notice 'no basketball entry, nothing to do';
    return;
  end if;
  update public.compendium_entries set num = 1 where id = src.id and num is null;
  insert into public.compendium_entries (section_id, game_id, key, name, category, location, note, created_by, created_at, num)
  values
    (src.section_id, src.game_id, 'basketball-2', src.name, src.category, 'In the basketball court near Brian mission', '', src.created_by, src.created_at + interval '1 second', 2),
    (src.section_id, src.game_id, 'basketball-3', src.name, src.category, 'Behind house west of barber shop', '', src.created_by, src.created_at + interval '2 seconds', 3)
  on conflict (game_id, key) do nothing;
  update public.guides
  set body = replace(replace(body,
        'Basketball – In the basketball court near Brian mission @entry(basketball)',
        'Basketball – In the basketball court near Brian mission @entry(basketball-2)'),
        'Basketball – Behind house west of barber shop @entry(basketball)',
        'Basketball – Behind house west of barber shop @entry(basketball-3)')
  where game_id = 'grand-theft-auto-vi' and body like '%Basketball – %@entry(basketball)%';
end $$;

select key, name, location, num from public.compendium_entries
where game_id = 'grand-theft-auto-vi' and key like 'basketball%' order by key;
