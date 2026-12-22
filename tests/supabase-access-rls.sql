-- Run only in a disposable Supabase staging project, after access-requests.sql.
-- All synthetic users and requests are rolled back.
begin;

select set_config('nightfall.test_user_a', gen_random_uuid()::text, true);
select set_config('nightfall.test_user_b', gen_random_uuid()::text, true);
insert into auth.users (id) values
  (current_setting('nightfall.test_user_a')::uuid),
  (current_setting('nightfall.test_user_b')::uuid);

set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.access_requests', 'SELECT')
    or has_any_column_privilege(current_user, 'public.access_requests', 'INSERT') then
    raise exception 'Anonymous users have request access';
  end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', current_setting('nightfall.test_user_a'), true);
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('nightfall.test_user_a'), 'role', 'authenticated'
)::text, true);
set local role authenticated;
do $$
begin
  if auth.uid() is distinct from current_setting('nightfall.test_user_a')::uuid then
    raise exception 'The test identity was not recognized';
  end if;
  if has_column_privilege(current_user, 'public.access_requests', 'status', 'INSERT')
    or has_column_privilege(current_user, 'public.access_requests', 'requested_at', 'INSERT')
    or has_any_column_privilege(current_user, 'public.access_requests', 'UPDATE')
    or has_table_privilege(current_user, 'public.access_requests', 'DELETE') then
    raise exception 'Authenticated users have excessive request privileges';
  end if;
end $$;
insert into public.access_requests (user_id)
  values (current_setting('nightfall.test_user_a')::uuid);
do $$
begin
  if (select count(*) from public.access_requests) <> 1
    or (select status from public.access_requests) <> 'pending' then
    raise exception 'The own request is not visible and pending';
  end if;
  begin
    insert into public.access_requests (user_id)
      values (current_setting('nightfall.test_user_b')::uuid);
    raise exception 'A user can request access for another user';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

insert into public.access_requests (user_id)
  values (current_setting('nightfall.test_user_b')::uuid);
set local role authenticated;
do $$
begin
  if (select count(*) from public.access_requests) <> 1
    or exists (select 1 from public.access_requests
      where user_id = current_setting('nightfall.test_user_b')::uuid) then
    raise exception 'A user can read another user request';
  end if;
end $$;
reset role;

set local role service_role;
update public.access_requests set status = 'approved'
  where user_id = current_setting('nightfall.test_user_a')::uuid;
reset role;
set local role authenticated;
do $$
begin
  if (select status from public.access_requests) <> 'approved' then
    raise exception 'The approved status is not visible to its owner';
  end if;
end $$;
reset role;
set local role service_role;
update public.access_requests set status = 'suspended'
  where user_id = current_setting('nightfall.test_user_a')::uuid;
reset role;
set local role authenticated;
do $$
begin
  if (select status from public.access_requests) <> 'suspended' then
    raise exception 'Suspension is not visible on the next query';
  end if;
end $$;
reset role;

rollback;
select 'Staging database policy checks passed; test data was rolled back' as result;
