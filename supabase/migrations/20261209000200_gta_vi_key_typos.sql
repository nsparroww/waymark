-- GTA VI: fix four compendium item web addresses that have typos, and the guide steps that
-- point at them. Collected ticks are stored by item id, not by this key, so nobody loses a tick.
-- Old addresses keep working: next.config.ts sends them to the new ones.
do $$
declare
  r record;
begin
  for r in select * from (values
    ('duffel-bad', 'duffel-bag'),
    ('orcs-a-whole-different-animal', 'orca-a-whole-different-animal'),
    ('barsketball', 'basketball'),
    ('bermacht-apoc', 'ubermacht-apoc')
  ) as t(old_key, new_key)
  loop
    if exists (select 1 from compendium_entries where game_id = 'grand-theft-auto-vi' and key = r.new_key) then
      raise notice 'skipped %: % is already taken', r.old_key, r.new_key;
      continue;
    end if;
    update compendium_entries set key = r.new_key where game_id = 'grand-theft-auto-vi' and key = r.old_key;
    update guides set body = replace(body, '@entry(' || r.old_key || ')', '@entry(' || r.new_key || ')')
      where game_id = 'grand-theft-auto-vi' and body like '%@entry(' || r.old_key || ')%';
  end loop;
end $$;

select key, name from compendium_entries
where game_id = 'grand-theft-auto-vi' and key in ('duffel-bag', 'orca-a-whole-different-animal', 'basketball', 'ubermacht-apoc');
