-- Stripe memberships. The webhook (server, secret key) writes here and turns profiles.is_paid on and off.
-- Members can read their own row; nobody else can read or change it.
create table if not exists public.billing (
  user_id uuid primary key references public.profiles on delete cascade,
  stripe_customer_id text unique,
  subscription_id text,
  status text,
  updated_at timestamptz not null default now()
);
alter table public.billing enable row level security;
drop policy if exists "read own billing" on public.billing;
create policy "read own billing" on public.billing for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.billing from anon, authenticated;
