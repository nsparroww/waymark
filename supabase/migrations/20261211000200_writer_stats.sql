-- Writer dashboard: how readers use each of the caller's own guides. Counts only, never who.
-- Signed-in readers' ticks (guide_progress) are the source; readers who aren't signed in aren't counted.
-- Paste into the Supabase SQL Editor and run. Safe to run twice.
create or replace function public.writer_stats()
returns table (guide_id uuid, readers int, finished int, avg_pct int, active_week int, ticks_week int)
language sql stable security definer set search_path = public as $$
  with mine as (
    select id, greatest(check_count, 1) as n from public.guides where author_id = auth.uid()
  ),
  per_reader as (
    select p.guide_id, p.user_id, count(*) as done, max(p.done_at) as last_at,
           count(*) filter (where p.done_at > now() - interval '7 days') as week
    from public.guide_progress p join mine m on m.id = p.guide_id
    where p.user_id <> auth.uid()
    group by p.guide_id, p.user_id
  )
  select m.id,
         count(r.user_id)::int,
         count(r.user_id) filter (where r.done >= m.n)::int,
         coalesce(round(avg(least(100, r.done * 100.0 / m.n)) filter (where r.user_id is not null)), 0)::int,
         count(r.user_id) filter (where r.last_at > now() - interval '7 days')::int,
         coalesce(sum(r.week), 0)::int
  from mine m left join per_reader r on r.guide_id = m.id
  group by m.id
$$;
revoke all on function public.writer_stats() from public, anon;
grant execute on function public.writer_stats() to authenticated;

notify pgrst, 'reload schema';
