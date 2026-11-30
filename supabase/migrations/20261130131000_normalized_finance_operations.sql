create or replace function public.load_my_app_state()
returns table (data jsonb, revision bigint, updated_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select
    (state.data - array['accounts', 'transactions', 'categories', 'budgets', 'groups']::text[])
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
      ), '{}'::jsonb)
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

  if p_data ?| array['accounts', 'transactions', 'categories', 'budgets', 'groups'] then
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

create or replace function public.get_my_finance_dashboard(p_month_start date)
returns table (
  month_income numeric,
  month_expenses numeric,
  recent_transactions jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_month_start is null or extract(day from p_month_start) <> 1 then
    raise exception 'Month start must be the first day of a month'
      using errcode = '22023';
  end if;

  return query
  select
    coalesce(sum(transaction.amount) filter (
      where transaction.transaction_type = 'entrata'
    ), 0),
    coalesce(sum(transaction.amount) filter (
      where transaction.transaction_type = 'spesa'
    ), 0),
    coalesce((
      select jsonb_agg(
        recent.extra || jsonb_build_object(
          'id', recent.id,
          'tipo', recent.transaction_type,
          'importo', recent.amount,
          'data', to_char(recent.transaction_date, 'YYYY-MM-DD'),
          'conto', coalesce(recent.account_id, recent.extra ->> '_orphanAccountId', ''),
          'contoDest', coalesce(recent.destination_account_id, recent.extra ->> '_orphanDestinationAccountId', ''),
          'categoria', coalesce(recent.category_id, recent.category_label),
          'sottocategoria', coalesce(recent.subcategory_name, recent.subcategory_label, ''),
          'metodo', recent.payment_method,
          'note', recent.note,
          'tags', to_jsonb(recent.tags)
        )
        order by recent.transaction_date desc, recent.created_at desc, recent.id
      )
      from (
        select *
        from public.transactions as recent
        where recent.user_id = (select auth.uid())
          and recent.deleted_at is null
          and recent.transaction_date >= p_month_start
          and recent.transaction_date < (p_month_start + interval '1 month')::date
        order by recent.transaction_date desc, recent.created_at desc, recent.id
        limit 5
      ) as recent
    ), '[]'::jsonb)
  from public.transactions as transaction
  where transaction.user_id = (select auth.uid())
    and transaction.deleted_at is null
    and transaction.transaction_date >= p_month_start
    and transaction.transaction_date < (p_month_start + interval '1 month')::date;
end;
$$;

create or replace function public.get_my_account_balances()
returns table (
  account_id text,
  balance numeric,
  transaction_count integer,
  total_balance numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with account_balances as (
    select
      account.id,
      account.opening_balance + coalesce(sum(
        case
          when transaction.transaction_type = 'entrata'
            and transaction.account_id = account.id
            then transaction.amount
          when transaction.transaction_type in ('spesa', 'trasferimento')
            and transaction.account_id = account.id
            then -transaction.amount
          when transaction.transaction_type = 'trasferimento'
            and transaction.destination_account_id = account.id
            then transaction.amount
          else 0
        end
      ), 0) as balance,
      count(transaction.id)::integer as transaction_count
    from public.accounts as account
    left join public.transactions as transaction
      on transaction.user_id = account.user_id
      and transaction.deleted_at is null
      and (transaction.account_id = account.id or transaction.destination_account_id = account.id)
    where account.user_id = (select auth.uid())
    group by account.user_id, account.id, account.opening_balance
  )
  select
    account_balances.id,
    account_balances.balance,
    account_balances.transaction_count,
    sum(account_balances.balance) over ()
  from account_balances;
$$;

create or replace function public.delete_my_account(p_account_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_account_id is null or btrim(p_account_id) = '' then
    raise exception 'Account id is required'
      using errcode = '22023';
  end if;

  perform 1
  from public.accounts as account
  where account.user_id = v_user_id
    and account.id = p_account_id
  for update;

  if not found then
    raise exception 'Account not found'
      using errcode = 'P0002';
  end if;

  update public.transactions as transaction
  set extra = transaction.extra || jsonb_build_object('_orphanAccountId', transaction.account_id),
      account_id = null,
      updated_at = clock_timestamp()
  where transaction.user_id = v_user_id
    and transaction.account_id = p_account_id;

  update public.transactions as transaction
  set extra = transaction.extra || jsonb_build_object('_orphanDestinationAccountId', transaction.destination_account_id),
      destination_account_id = null,
      updated_at = clock_timestamp()
  where transaction.user_id = v_user_id
    and transaction.destination_account_id = p_account_id;

  delete from public.accounts as account
  where account.user_id = v_user_id
    and account.id = p_account_id;
end;
$$;

create or replace function private.set_finance_row_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function private.set_finance_row_updated_at() from public, anon, authenticated;

create trigger accounts_set_updated_at
before update on public.accounts
for each row execute function private.set_finance_row_updated_at();

create trigger transactions_set_updated_at
before update on public.transactions
for each row execute function private.set_finance_row_updated_at();

revoke all on function public.get_my_finance_dashboard(date) from public, anon;
revoke all on function public.get_my_account_balances() from public, anon;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.get_my_finance_dashboard(date) to authenticated;
grant execute on function public.get_my_account_balances() to authenticated;
grant execute on function public.delete_my_account(text) to authenticated;
