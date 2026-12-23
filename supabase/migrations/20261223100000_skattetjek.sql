-- Skattetjek i budget-appen: for alle med adgang til økonomien (allowed_users.finance).

-- Giver navnet på kontoen, hvis den må se økonomien, ellers null
create or replace function public.skattetjek_person() returns text
language sql stable security definer set search_path = public as $$
  select display_name from allowed_users where email = auth.jwt() ->> 'email' and finance;
$$;
revoke all on function public.skattetjek_person() from public, anon;
grant execute on function public.skattetjek_person() to authenticated;

-- De aflæste tal og det seneste tjek. Kun ens egne; dokumenterne gemmes ikke.
create table if not exists public.skattetjek (
  user_email text primary key default (auth.jwt() ->> 'email'),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.skattetjek enable row level security;
create policy "egne skattetal" on public.skattetjek for all to authenticated
  using (user_email = auth.jwt() ->> 'email' and public.can_see_finance())
  with check (user_email = auth.jwt() ->> 'email' and public.can_see_finance());
