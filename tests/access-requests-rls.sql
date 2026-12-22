\set ON_ERROR_STOP on

-- Run only in the isolated, disposable PostgreSQL test database.
do $$
begin
  if current_database() <> 'nightfall_rls_test'
    or current_setting('nightfall.disposable_test', true) is distinct from 'yes' then
    raise exception 'This test must run in the disposable Nightfall test database';
  end if;
end $$;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');

\i /tmp/nightfall-access-requests.sql

set role anon;
do $$
begin
  begin
    perform * from public.access_requests;
    raise exception 'Anonymous users can read requests';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.access_requests (user_id)
      values ('00000000-0000-4000-8000-000000000001');
    raise exception 'Anonymous users can insert requests';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
insert into public.access_requests (user_id) values ('00000000-0000-4000-8000-000000000001');
do $$
begin
  if (select count(*) from public.access_requests) <> 1
    or (select status from public.access_requests) <> 'pending' then
    raise exception 'A new own request was not visible and pending';
  end if;
  begin
    insert into public.access_requests (user_id)
      values ('00000000-0000-4000-8000-000000000002');
    raise exception 'An authenticated user can request access for another user';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.access_requests (user_id, status)
      values ('00000000-0000-4000-8000-000000000001', 'approved');
    raise exception 'An authenticated user can choose the request status';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.access_requests (user_id, requested_at)
      values ('00000000-0000-4000-8000-000000000001', now());
    raise exception 'An authenticated user can choose the request timestamp';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.access_requests set status = 'approved';
    raise exception 'An authenticated user can approve requests';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.access_requests;
    raise exception 'An authenticated user can delete requests';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

insert into public.access_requests (user_id) values ('00000000-0000-4000-8000-000000000002');
set role authenticated;
do $$
begin
  if (select count(*) from public.access_requests) <> 1
    or exists (select 1 from public.access_requests
      where user_id = '00000000-0000-4000-8000-000000000002') then
    raise exception 'An authenticated user can see another user request';
  end if;
end $$;
select set_config('request.jwt.claim.sub', '', false);
do $$
begin
  if exists (select 1 from public.access_requests) then
    raise exception 'A missing identity can read requests';
  end if;
  begin
    insert into public.access_requests (user_id)
      values ('00000000-0000-4000-8000-000000000001');
    raise exception 'A missing identity can insert requests';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role service_role;
update public.access_requests set status = 'approved'
  where user_id = '00000000-0000-4000-8000-000000000001';
do $$
begin
  if (select count(*) from public.access_requests) <> 2 then
    raise exception 'The trusted service role cannot read requests';
  end if;
  begin
    update public.access_requests set status = 'invalid'
      where user_id = '00000000-0000-4000-8000-000000000001';
    raise exception 'An invalid status was accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
begin
  if (select status from public.access_requests) <> 'approved' then
    raise exception 'Approved status is not visible to its owner';
  end if;
end $$;
reset role;
set role service_role;
update public.access_requests set status = 'suspended'
  where user_id = '00000000-0000-4000-8000-000000000001';
reset role;
set role authenticated;
do $$
begin
  if (select status from public.access_requests) <> 'suspended' then
    raise exception 'Suspension is not visible on the next query';
  end if;
end $$;
reset role;

select 'Access request grants and RLS checks passed' as result;
