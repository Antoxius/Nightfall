\set ON_ERROR_STOP on

-- Run after access-requests-rls.sql in the disposable local test database.
do $$
begin
  if current_database() <> 'nightfall_rls_test'
    or current_setting('nightfall.disposable_test', true) is distinct from 'yes' then
    raise exception 'This test must run in the disposable Nightfall test database';
  end if;
end $$;

create function auth.jwt() returns jsonb language sql stable
  as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
grant execute on function auth.jwt() to authenticated;
create table auth.identities (
  user_id uuid not null references auth.users (id),
  provider text not null,
  provider_id text not null,
  identity_data jsonb
);
create table auth.mfa_factors (
  id uuid default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  factor_type text not null,
  status text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

\i /tmp/nightfall-owner-approvals.sql

update public.access_requests set status = 'approved'
  where user_id = '00000000-0000-4000-8000-000000000001';
insert into auth.users (id) values ('00000000-0000-4000-8000-000000000003');
insert into public.access_requests (user_id, status)
  values ('00000000-0000-4000-8000-000000000003', 'approved');
insert into auth.identities (user_id, provider, provider_id)
  values ('00000000-0000-4000-8000-000000000001', 'discord', 'owner-discord-id');
insert into auth.mfa_factors (user_id, factor_type, status)
  values ('00000000-0000-4000-8000-000000000001', 'totp', 'verified');
insert into public.site_owner (user_id, discord_id)
  values ('00000000-0000-4000-8000-000000000001', 'owner-discord-id');
do $$
begin
  begin
    insert into public.site_owner (user_id, discord_id)
      values ('00000000-0000-4000-8000-000000000003', 'another-id');
    raise exception 'More than one owner was accepted';
  exception when unique_violation then null;
  end;
end $$;

set role anon;
do $$
begin
  begin
    perform * from public.site_owner;
    raise exception 'Anonymous users can read the owner account';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
select set_config('request.jwt.claims', '{"aal":"aal1","amr":[{"method":"oauth"}]}', false);
do $$
declare changed integer;
begin
  if public.is_verified_owner() or (select count(*) from public.access_requests) <> 1 then
    raise exception 'Owner without MFA can read other requests';
  end if;
  update public.access_requests set status = 'approved'
    where user_id = '00000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Owner without MFA can approve'; end if;
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2","amr":[{"method":"mfa/phone"}]}', false);
do $$
begin
  if public.is_verified_owner() then raise exception 'Non-TOTP MFA was accepted'; end if;
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2","amr":{}}', false);
do $$
begin
  if public.is_verified_owner() then raise exception 'Invalid MFA claims were accepted'; end if;
end $$;
select set_config('request.jwt.claims', '{"aal":"aal2","amr":[{"method":"password"},{"method":"totp"}]}', false);
do $$
begin
  if public.is_verified_owner() then raise exception 'Non-Discord sign-in was accepted'; end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', false);
select set_config('request.jwt.claims', '{"aal":"aal2","amr":[{"method":"oauth"},{"method":"totp"}]}', false);
do $$
declare changed integer;
begin
  if public.is_verified_owner() or exists (select 1 from public.site_owner)
    or (select count(*) from public.access_requests) <> 1 then
    raise exception 'A non-owner can read owner requests';
  end if;
  update public.access_requests set status = 'approved'
    where user_id = '00000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A non-owner can approve'; end if;
  begin
    insert into public.site_owner (user_id, discord_id) values ('00000000-0000-4000-8000-000000000003', 'another-id');
    raise exception 'An authenticated user can add an owner';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', false);
do $$
declare changed integer;
begin
  if not public.is_verified_owner() or (select count(*) from public.access_requests) <> 3 then
    raise exception 'Verified owner cannot read requests';
  end if;
  begin
    update public.access_requests set status = 'suspended'
      where user_id = '00000000-0000-4000-8000-000000000002';
    raise exception 'Owner can change a pending request to an unsupported status';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.access_requests set user_id = '00000000-0000-4000-8000-000000000003'
      where user_id = '00000000-0000-4000-8000-000000000002';
    raise exception 'Owner can change a request identity';
  exception when insufficient_privilege then null;
  end;
  update public.access_requests set status = 'approved'
    where user_id = '00000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Verified owner could not approve'; end if;
  update public.access_requests set status = 'rejected'
    where user_id = '00000000-0000-4000-8000-000000000002';
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A decided request was changed'; end if;
end $$;
reset role;

update auth.identities set provider_id = 'different-discord-id' where provider = 'discord';
set role authenticated;
do $$
begin
  if public.is_verified_owner() then raise exception 'A changed Discord identity was accepted'; end if;
end $$;
reset role;
update auth.identities set provider_id = 'owner-discord-id' where provider = 'discord';

insert into auth.identities (user_id, provider, provider_id)
  values ('00000000-0000-4000-8000-000000000001', 'email', 'other-login');
set role authenticated;
do $$
begin
  if public.is_verified_owner() then raise exception 'An owner with another linked login was accepted'; end if;
end $$;
reset role;
delete from auth.identities where provider = 'email';

insert into auth.mfa_factors (user_id, factor_type, status)
  values ('00000000-0000-4000-8000-000000000001', 'totp', 'verified');
set role authenticated;
do $$
begin
  if public.is_verified_owner() then raise exception 'Multiple verified factors were accepted'; end if;
end $$;
reset role;
delete from auth.mfa_factors;
insert into auth.mfa_factors (user_id, factor_type, status)
  values ('00000000-0000-4000-8000-000000000001', 'totp', 'verified');

update public.access_requests set status = 'suspended'
  where user_id = '00000000-0000-4000-8000-000000000001';
set role authenticated;
do $$
begin
  if public.is_verified_owner() or (select count(*) from public.access_requests) <> 1 then
    raise exception 'A suspended owner retains administrator access';
  end if;
end $$;
reset role;

delete from public.site_owner;
select 'Owner authorization checks passed' as result;
