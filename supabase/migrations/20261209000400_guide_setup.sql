-- Each guide gets its own setup, so nothing about one game leaks into another:
--   part     what a top-level section is called (Mission, Chapter, Level…; empty means "Section")
--   markers  the writer's emoji key, e.g. [{"mark":"⭐","text":"Hard to find"}]
--   tags     the writer's own step tags, offered as suggestions while writing
--   pins     the writer's own map pin types, e.g. [{"key":"chest","label":"Chest","color":"#c27c0e"}]
--   off      reader tools the writer switched off ("map", "filter", "upto", "missables", "trophies", "compendium", "side")
-- The writer edits it under Guide setup, in the editor and in Play mode. Row level security on guides
-- already limits changes to the guide's author.
alter table public.guides add column if not exists setup jsonb not null default '{}'::jsonb;
alter table public.guides drop constraint if exists guides_setup_object;
alter table public.guides add constraint guides_setup_object check (jsonb_typeof(setup) = 'object' and pg_column_size(setup) < 16000);

-- The GTA VI guide keeps what it had: its sections are missions, and its 😈 ❤️ 💵 key becomes that
-- guide's own markers. The key box in its text stays as it is, so readers see no change.
update public.guides
set setup = jsonb_build_object(
  'part', 'Mission',
  'markers', jsonb_build_array(
    jsonb_build_object('mark', '😈', 'text', 'Professional status for Jason or Lucia'),
    jsonb_build_object('mark', '❤️', 'text', 'Relationship gains for Jason and Lucia'),
    jsonb_build_object('mark', '💵', 'text', 'Cash')
  )
)
where game_id = 'grand-theft-auto-vi' and setup = '{}'::jsonb and body like '%:::key%' and body like '%😈%';

notify pgrst, 'reload schema';

select id, title, setup from public.guides where game_id = 'grand-theft-auto-vi';
