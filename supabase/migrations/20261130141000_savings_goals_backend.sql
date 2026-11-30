create table public.savings_goals (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  target_amount numeric(14, 2) not null check (
    target_amount > 0
    and target_amount not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  ),
  saved_amount numeric(14, 2) not null default 0 check (
    saved_amount >= 0
    and saved_amount not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  ),
  color text not null default '#5EEAD4',
  sort_order integer not null default 0,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

do $$
begin
  if exists (
    select 1
    from public.app_state as state
    where state.data ? 'goals'
      and jsonb_typeof(state.data -> 'goals') <> 'array'
  ) then
    raise exception 'Existing savings goals must be an array before migration';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case
        when jsonb_typeof(state.data -> 'goals') = 'array' then state.data -> 'goals'
        else '[]'::jsonb
      end
    ) as goal(value)
    where jsonb_typeof(goal.value) <> 'object'
      or nullif(btrim(goal.value ->> 'nome'), '') is null
      or coalesce(goal.value ->> 'target', '') !~ '^[0-9]+([.][0-9]+)?$'
      or case
        when coalesce(goal.value ->> 'target', '') ~ '^[0-9]+([.][0-9]+)?$'
          then (goal.value ->> 'target')::numeric <= 0
        else true
      end
      or coalesce(goal.value ->> 'salvato', '0') !~ '^[0-9]+([.][0-9]+)?$'
      or case
        when coalesce(goal.value ->> 'salvato', '0') ~ '^[0-9]+([.][0-9]+)?$'
          then coalesce(goal.value ->> 'salvato', '0')::numeric < 0
        else true
      end
  ) then
    raise exception 'An existing savings goal has invalid name or amounts';
  end if;
end;
$$;

insert into public.savings_goals (
  user_id,
  id,
  name,
  target_amount,
  saved_amount,
  color,
  sort_order,
  extra
)
select
  state.user_id,
  coalesce(nullif(btrim(goal.value ->> 'id'), ''), 'legacy-goal-' || goal.ordinality::text),
  btrim(goal.value ->> 'nome'),
  (goal.value ->> 'target')::numeric,
  coalesce((goal.value ->> 'salvato')::numeric, 0),
  coalesce(nullif(goal.value ->> 'colore', ''), '#5EEAD4'),
  (goal.ordinality - 1)::integer,
  goal.value - array['id', 'nome', 'target', 'salvato', 'colore', 'ordine']::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(state.data -> 'goals') = 'array' then state.data -> 'goals'
    else '[]'::jsonb
  end
) with ordinality as goal(value, ordinality);

alter table public.savings_goals enable row level security;

create policy "Users manage their own savings goals"
  on public.savings_goals for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.savings_goals to authenticated;
revoke all on public.savings_goals from anon, public;

create trigger set_savings_goals_updated_at
  before update on public.savings_goals
  for each row execute function private.set_finance_row_updated_at();

create or replace function public.load_my_app_state()
returns table (data jsonb, revision bigint, updated_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select
    (state.data - array['accounts', 'transactions', 'categories', 'budgets', 'groups', 'goals']::text[])
    || jsonb_build_object(
      'categories',
      coalesce((
        select jsonb_agg(
          category.extra || jsonb_build_object(
            'id', category.id,
            'nome', category.name,
            'icona', category.icon,
            'colore', category.color,
            'ordine', category.sort_order,
            'gruppo', coalesce((
              select string_agg(membership.group_name, '|' order by finance_group.sort_order, membership.group_name)
              from public.category_group_memberships as membership
              join public.finance_groups as finance_group
                on finance_group.user_id = membership.user_id
                and finance_group.name = membership.group_name
              where membership.user_id = category.user_id
                and membership.category_id = category.id
            ), ''),
            'gruppi', coalesce((
              select jsonb_agg(membership.group_name order by finance_group.sort_order, membership.group_name)
              from public.category_group_memberships as membership
              join public.finance_groups as finance_group
                on finance_group.user_id = membership.user_id
                and finance_group.name = membership.group_name
              where membership.user_id = category.user_id
                and membership.category_id = category.id
            ), '[]'::jsonb),
            'sottocategorie', coalesce((
              select jsonb_agg(subcategory.name order by subcategory.sort_order, subcategory.name)
              from public.category_subcategories as subcategory
              where subcategory.user_id = category.user_id
                and subcategory.category_id = category.id
            ), '[]'::jsonb)
          )
          order by category.sort_order, category.id
        )
        from public.categories as category
        where category.user_id = state.user_id
      ), '[]'::jsonb),
      'groups',
      coalesce((
        select jsonb_agg(finance_group.name order by finance_group.sort_order, finance_group.name)
        from public.finance_groups as finance_group
        where finance_group.user_id = state.user_id
      ), '[]'::jsonb),
      'budgets',
      coalesce((
        select jsonb_object_agg(budget.id, budget.monthly_limit order by budget.id)
        from public.budgets as budget
        where budget.user_id = state.user_id
      ), '{}'::jsonb),
      'goals',
      coalesce((
        select jsonb_agg(
          goal.extra || jsonb_build_object(
            'id', goal.id,
            'nome', goal.name,
            'target', goal.target_amount,
            'salvato', goal.saved_amount,
            'colore', goal.color,
            'ordine', goal.sort_order
          )
          order by goal.sort_order, goal.id
        )
        from public.savings_goals as goal
        where goal.user_id = state.user_id
      ), '[]'::jsonb)
    ) as data,
    state.revision,
    state.updated_at
  from public.app_state as state
  where state.user_id = (select auth.uid());
$$;

create or replace function public.save_my_app_state(
  p_data jsonb,
  p_expected_revision bigint
)
returns table (revision bigint, updated_at timestamptz)
language plpgsql
security definer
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

  if p_data ?| array['accounts', 'transactions', 'categories', 'budgets', 'groups', 'goals'] then
    raise exception 'Finance records must be changed through normalized operations'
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

  if p_expected_revision = 0 then
    insert into public.finance_groups (user_id, name, sort_order)
    values
      (v_user_id, 'Needs', 0),
      (v_user_id, 'Wants', 1),
      (v_user_id, 'Investimenti', 2),
      (v_user_id, 'Entrate', 3)
    on conflict (user_id, name) do nothing;
  end if;

  return query select v_revision, v_updated_at;
end;
$$;

create or replace function public.add_my_goal_contribution(
  p_goal_id text,
  p_amount numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_updated_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_amount is null
    or p_amount::text in ('NaN', 'Infinity', '-Infinity')
    or round(p_amount, 2) <= 0 then
    raise exception 'Contribution must be a positive amount'
      using errcode = '22023';
  end if;

  update public.savings_goals as goal
  set saved_amount = goal.saved_amount + round(p_amount, 2)
  where goal.user_id = v_user_id
    and goal.id = p_goal_id;

  get diagnostics v_updated_count = row_count;
  if v_updated_count = 0 then
    raise exception 'Savings goal not found'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.add_my_goal_contribution(text, numeric) from public, anon;
grant execute on function public.add_my_goal_contribution(text, numeric) to authenticated;
