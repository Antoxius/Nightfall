-- Run only in disposable Supabase staging after owner-approvals.sql.
-- Do not run after assigning the staging owner; all test data is rolled back.
begin;

do $$
begin
  if exists (select 1 from public.site_owner) then
    raise exception 'Run this test before assigning the staging owner';
  end if;
end $$;

select set_config('nightfall.owner_test_a', gen_random_uuid()::text, true);
select set_config('nightfall.owner_test_b', gen_random_uuid()::text, true);
select set_config('nightfall.owner_test_c', gen_random_uuid()::text, true);
select set_config('nightfall.owner_test_discord', gen_random_uuid()::text, true);
insert into auth.users (id) values
  (current_setting('nightfall.owner_test_a')::uuid),
  (current_setting('nightfall.owner_test_b')::uuid),
  (current_setting('nightfall.owner_test_c')::uuid);
insert into auth.identities (user_id, provider_id, provider, identity_data)
  values (
    current_setting('nightfall.owner_test_a')::uuid,
    current_setting('nightfall.owner_test_discord'),
    'discord',
    jsonb_build_object('sub', current_setting('nightfall.owner_test_discord'))
  );
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
  values (gen_random_uuid(), current_setting('nightfall.owner_test_a')::uuid, 'totp', 'verified', now(), now());
insert into public.access_requests (user_id, status) values
  (current_setting('nightfall.owner_test_a')::uuid, 'approved'),
  (current_setting('nightfall.owner_test_b')::uuid, 'pending'),
  (current_setting('nightfall.owner_test_c')::uuid, 'approved');
insert into public.site_owner (user_id, discord_id)
  values (current_setting('nightfall.owner_test_a')::uuid, current_setting('nightfall.owner_test_discord'));

set local role anon;
do $$
begin
  if has_any_column_privilege(current_user, 'public.site_owner', 'SELECT')
    or has_function_privilege(current_user, 'public.is_verified_owner()', 'EXECUTE') then
    raise exception 'Anonymous users have owner access';
  end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', current_setting('nightfall.owner_test_a'), true);
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('nightfall.owner_test_a'),
  'aal', 'aal1', 'amr', json_build_array(json_build_object('method', 'oauth'))
)::text, true);
set local role authenticated;
do $$
declare changed integer;
begin
  if public.is_verified_owner() or exists (
    select 1 from public.access_requests where user_id = current_setting('nightfall.owner_test_b')::uuid
  ) then raise exception 'Owner without MFA can read other requests'; end if;
  update public.access_requests set status = 'approved'
    where user_id = current_setting('nightfall.owner_test_b')::uuid;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Owner without MFA can approve'; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', current_setting('nightfall.owner_test_c'), true);
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('nightfall.owner_test_c'), 'aal', 'aal2',
  'amr', json_build_array(json_build_object('method', 'oauth'), json_build_object('method', 'totp'))
)::text, true);
set local role authenticated;
do $$
declare changed integer;
begin
  if public.is_verified_owner() or exists (select 1 from public.site_owner) then
    raise exception 'A non-owner was authorized';
  end if;
  update public.access_requests set status = 'approved'
    where user_id = current_setting('nightfall.owner_test_b')::uuid;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A non-owner can approve'; end if;
end $$;
reset role;

select set_config('request.jwt.claim.sub', current_setting('nightfall.owner_test_a'), true);
select set_config('request.jwt.claims', json_build_object(
  'sub', current_setting('nightfall.owner_test_a'), 'aal', 'aal2',
  'amr', json_build_array(json_build_object('method', 'oauth'), json_build_object('method', 'totp'))
)::text, true);
set local role authenticated;
do $$
declare changed integer;
begin
  if not public.is_verified_owner() or not exists (
    select 1 from public.access_requests where user_id = current_setting('nightfall.owner_test_b')::uuid
  ) then raise exception 'Verified owner cannot see pending requests'; end if;
  begin
    update public.access_requests set status = 'suspended'
      where user_id = current_setting('nightfall.owner_test_b')::uuid;
    raise exception 'Unsupported decision was accepted';
  exception when insufficient_privilege then null;
  end;
  update public.access_requests set status = 'approved'
    where user_id = current_setting('nightfall.owner_test_b')::uuid;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Verified owner could not approve'; end if;
  update public.access_requests set status = 'rejected'
    where user_id = current_setting('nightfall.owner_test_b')::uuid;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A decided request was changed'; end if;
end $$;
reset role;

update public.access_requests set status = 'suspended'
  where user_id = current_setting('nightfall.owner_test_a')::uuid;
set local role authenticated;
do $$
begin
  if public.is_verified_owner() then raise exception 'A suspended owner remains authorized'; end if;
end $$;
reset role;

rollback;
select 'Staging owner authorization checks passed; test data was rolled back' as result;
