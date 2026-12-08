-- Remove the one-guide helper key completely (functions, table and the key).
-- After this, nothing can edit the guide except its author in the app.
drop function if exists public.agent_get();
drop function if exists public.agent_save_body(text, text, int, int, boolean);
drop function if exists public.agent_update_entry(uuid, jsonb);
drop function if exists public.agent_set_total(uuid, text, int);
drop function if exists public.agent_guide();
drop table if exists public.guide_agent_tokens;
notify pgrst, 'reload schema';
