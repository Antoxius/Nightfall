begin;

create table public.site_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid unique not null references auth.users (id) on delete cascade,
  discord_id text not null check (discord_id <> '')
);

alter table public.site_owner enable row level security;
revoke all on public.site_owner from public, anon, authenticated;
grant select (user_id) on public.site_owner to authenticated;
grant select, insert, update, delete on public.site_owner to service_role;

create policy "Owner can identify their own account"
  on public.site_owner for select to authenticated
  using (user_id = (select auth.uid()));

create function public.is_verified_owner() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
    and exists (
      select 1
      from jsonb_array_elements(
        case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
          then (select auth.jwt()) -> 'amr' else '[]'::jsonb end
      ) as method
      where method ->> 'method' = 'totp'
    )
    and exists (
      select 1
      from jsonb_array_elements(
        case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array'
          then (select auth.jwt()) -> 'amr' else '[]'::jsonb end
      ) as method
      where method ->> 'method' = 'oauth'
    )
    and exists (
      select 1 from public.site_owner as owner
      join public.access_requests as request on request.user_id = owner.user_id
      where owner.user_id = (select auth.uid()) and request.status = 'approved'
        and exists (
          select 1 from auth.identities as identity
          where identity.user_id = owner.user_id
            and identity.provider = 'discord'
            and identity.provider_id = owner.discord_id
        )
        and not exists (
          select 1 from auth.identities as identity
          where identity.user_id = owner.user_id
            and (identity.provider <> 'discord' or identity.provider_id <> owner.discord_id)
        )
        and 1 = (
          select count(*) from auth.mfa_factors as factor
          where factor.user_id = owner.user_id and factor.status = 'verified'
        )
        and exists (
          select 1 from auth.mfa_factors as factor
          where factor.user_id = owner.user_id
            and factor.status = 'verified' and factor.factor_type = 'totp'
        )
    );
$$;

revoke all on function public.is_verified_owner() from public, anon, authenticated;
grant execute on function public.is_verified_owner() to authenticated;

grant update (status) on public.access_requests to authenticated;

create policy "Verified owner can read access requests"
  on public.access_requests for select to authenticated
  using ((select public.is_verified_owner()));

create policy "Verified owner can decide pending requests"
  on public.access_requests for update to authenticated
  using (
    (select public.is_verified_owner())
    and status = 'pending'
    and user_id <> (select auth.uid())
  )
  with check (
    (select public.is_verified_owner())
    and status in ('approved', 'rejected')
    and user_id <> (select auth.uid())
  );

commit;
