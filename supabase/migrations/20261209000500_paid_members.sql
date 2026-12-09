-- Paying members: "Review my guide" (the AI review) is for them only.
-- Only an admin, or the server with the secret key, can turn is_paid on or off; members cannot set it themselves.
--
-- To make someone a paying member by hand, run in the SQL Editor:
--   update public.profiles set is_paid = true where username = 'their_username';
alter table public.profiles add column if not exists is_paid boolean not null default false;

drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and is_admin = (select p.is_admin from public.profiles p where p.id = auth.uid())
    and is_paid = (select p.is_paid from public.profiles p where p.id = auth.uid())
  );
