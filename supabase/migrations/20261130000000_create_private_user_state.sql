create table public.app_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object'),
  revision bigint not null default 1
    check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

create policy "Users can read their own app state"
  on public.app_state
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own app state"
  on public.app_state
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own app state"
  on public.app_state
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own app state"
  on public.app_state
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.app_state to authenticated;
revoke all on public.app_state from anon, public;

create function public.save_my_app_state(
  p_data jsonb,
  p_expected_revision bigint
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_revision bigint;
  v_updated_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'App state must be a JSON object'
      using errcode = '22023';
  end if;

  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Expected revision must be zero or greater'
      using errcode = '22023';
  end if;

  if p_expected_revision = 0 then
    insert into public.app_state (user_id, data, revision, updated_at)
    values (v_user_id, p_data, 1, clock_timestamp())
    on conflict (user_id) do nothing
    returning app_state.revision, app_state.updated_at
      into v_revision, v_updated_at;
  else
    update public.app_state as state
    set data = p_data,
        revision = state.revision + 1,
        updated_at = clock_timestamp()
    where state.user_id = v_user_id
      and state.revision = p_expected_revision
    returning state.revision, state.updated_at
      into v_revision, v_updated_at;
  end if;

  if v_revision is null then
    raise exception 'App state changed since it was loaded'
      using errcode = '40001';
  end if;

  return query select v_revision, v_updated_at;
end;
$$;

revoke all on function public.save_my_app_state(jsonb, bigint) from public, anon;
grant execute on function public.save_my_app_state(jsonb, bigint) to authenticated;
