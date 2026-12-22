begin;

create table public.access_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended')),
  requested_at timestamptz not null default now()
);

alter table public.access_requests enable row level security;

revoke all on public.access_requests from public, anon, authenticated;
grant select (user_id, status, requested_at) on public.access_requests to authenticated;
grant insert (user_id) on public.access_requests to authenticated;
grant select, insert, update, delete on public.access_requests to service_role;

create policy "Users can read their own access request"
  on public.access_requests for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can request their own access"
  on public.access_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

commit;
