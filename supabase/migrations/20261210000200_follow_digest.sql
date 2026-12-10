-- Weekly email: "new from writers you follow". Off until the reader turns it on in their inbox.
-- Sent by /api/digest (a Vercel cron, Mondays). Paste into the Supabase SQL Editor and run. Safe to run twice.
alter table public.profiles add column if not exists digest_email boolean not null default false;
alter table public.profiles add column if not exists digest_sent_at timestamptz;

notify pgrst, 'reload schema';
