create table public.credits (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  person text not null check (length(btrim(person)) > 0),
  amount numeric(14, 2) not null check (
    amount > 0
    and amount not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  ),
  collected_amount numeric(14, 2) not null default 0 check (
    collected_amount >= 0
    and collected_amount not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  ),
  description text not null default '',
  due_date date,
  notes text not null default '',
  transaction_id text,
  email text,
  repayment_account_id text,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index credits_user_due_date_idx
  on public.credits (user_id, due_date, created_at);
create index credits_user_transaction_idx
  on public.credits (user_id, transaction_id)
  where transaction_id is not null;

do $$
begin
  if exists (
    select 1
    from public.app_state as state
    where state.data ? 'credits'
      and jsonb_typeof(state.data -> 'credits') <> 'array'
  ) then
    raise exception 'Existing credits must be an array before migration';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case
        when jsonb_typeof(state.data -> 'credits') = 'array' then state.data -> 'credits'
        else '[]'::jsonb
      end
    ) as credit(value)
    where jsonb_typeof(credit.value) <> 'object'
      or nullif(btrim(credit.value ->> 'persona'), '') is null
      or coalesce(credit.value ->> 'importo', '') !~ '^[0-9]+([.][0-9]+)?$'
      or case
        when coalesce(credit.value ->> 'importo', '') ~ '^[0-9]+([.][0-9]+)?$'
          then (credit.value ->> 'importo')::numeric <= 0
        else true
      end
      or coalesce(credit.value ->> 'riscosso', '0') !~ '^[0-9]+([.][0-9]+)?$'
      or case
        when coalesce(credit.value ->> 'riscosso', '0') ~ '^[0-9]+([.][0-9]+)?$'
          then (credit.value ->> 'riscosso')::numeric < 0
        else true
      end
  ) then
    raise exception 'An existing credit has an invalid person or amount';
  end if;
end;
$$;

insert into public.credits (
  user_id,
  id,
  person,
  amount,
  collected_amount,
  description,
  due_date,
  notes,
  transaction_id,
  email,
  repayment_account_id,
  extra
)
select
  state.user_id,
  coalesce(nullif(btrim(credit.value ->> 'id'), ''), 'legacy-credit-' || credit.ordinality::text),
  btrim(credit.value ->> 'persona'),
  (credit.value ->> 'importo')::numeric,
  coalesce((credit.value ->> 'riscosso')::numeric, 0),
  coalesce(credit.value ->> 'descrizione', ''),
  nullif(credit.value ->> 'scadenza', '')::date,
  coalesce(credit.value ->> 'note', ''),
  nullif(credit.value ->> 'movimentoId', ''),
  nullif(credit.value ->> 'email', ''),
  nullif(credit.value ->> 'contoRimborso', ''),
  credit.value - array[
    'id', 'persona', 'importo', 'riscosso', 'descrizione',
    'scadenza', 'note', 'movimentoId', 'email', 'contoRimborso'
  ]::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(state.data -> 'credits') = 'array' then state.data -> 'credits'
    else '[]'::jsonb
  end
) with ordinality as credit(value, ordinality);

alter table public.credits enable row level security;

create policy "Users read their own credits"
  on public.credits for select to authenticated
  using ((select auth.uid()) = user_id);

grant select on public.credits to authenticated;
revoke all on public.credits from anon, public;

create trigger set_credits_updated_at
  before update on public.credits
  for each row execute function private.set_finance_row_updated_at();

create or replace function private.refresh_credit_transaction_tag(
  p_user_id uuid,
  p_transaction_id text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_outstanding numeric(14, 2);
  v_tags text[];
begin
  select coalesce(sum(greatest(credit.amount - credit.collected_amount, 0)), 0)
  into v_outstanding
  from public.credits as credit
  where credit.user_id = p_user_id
    and credit.transaction_id = p_transaction_id;

  select coalesce(array_agg(tag.value order by tag.ordinality), '{}'::text[])
  into v_tags
  from public.transactions as transaction
  cross join lateral unnest(transaction.tags) with ordinality as tag(value, ordinality)
  where transaction.user_id = p_user_id
    and transaction.id = p_transaction_id
    and tag.value not like 'Da prendere %';

  if v_outstanding > 0 then
    v_tags := array_append(
      v_tags,
      'Da prendere ' || replace(to_char(v_outstanding, 'FM999999999990.00'), '.', ',') || ' euro'
    );
  end if;

  update public.transactions as transaction
  set tags = v_tags
  where transaction.user_id = p_user_id
    and transaction.id = p_transaction_id;
end;
$$;

create or replace function public.load_my_app_state()
returns table (data jsonb, revision bigint, updated_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select
    (state.data - array[
      'accounts', 'transactions', 'categories', 'budgets', 'groups', 'goals', 'credits'
    ]::text[])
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
      ), '[]'::jsonb),
      'credits',
      coalesce((
        select jsonb_agg(
          credit.extra || jsonb_build_object(
            'id', credit.id,
            'persona', credit.person,
            'importo', credit.amount,
            'riscosso', credit.collected_amount,
            'descrizione', credit.description,
            'scadenza', credit.due_date,
            'note', credit.notes,
            'movimentoId', credit.transaction_id,
            'email', credit.email,
            'contoRimborso', credit.repayment_account_id
          )
          order by credit.due_date nulls last, credit.created_at, credit.id
        )
        from public.credits as credit
        where credit.user_id = state.user_id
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

  if p_data ?| array[
    'accounts', 'transactions', 'categories', 'budgets', 'groups', 'goals', 'credits'
  ] then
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

create or replace function public.save_my_credit(p_credit jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_id text;
  v_person text;
  v_amount numeric;
  v_description text;
  v_due_date date;
  v_notes text;
  v_transaction_id text;
  v_email text;
  v_repayment_account_id text;
  v_extra jsonb;
  v_current public.credits%rowtype;
  v_transaction public.transactions%rowtype;
  v_exists boolean := false;
  v_linked_amount numeric;
  v_linked_collected numeric;
  v_original_amount numeric;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;
  if p_credit is null or jsonb_typeof(p_credit) <> 'object' then
    raise exception 'Credit must be a JSON object'
      using errcode = '22023';
  end if;

  v_id := nullif(btrim(p_credit ->> 'id'), '');
  v_person := nullif(btrim(p_credit ->> 'persona'), '');
  if v_id is null or v_person is null then
    raise exception 'Credit id and person are required'
      using errcode = '22023';
  end if;

  begin
    v_amount := nullif(p_credit ->> 'importo', '')::numeric;
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Credit amount is invalid'
        using errcode = '22023';
  end;
  if v_amount is null
    or v_amount::text in ('NaN', 'Infinity', '-Infinity')
    or round(v_amount, 2) <= 0 then
    raise exception 'Credit amount must be greater than zero'
      using errcode = '22023';
  end if;
  v_amount := round(v_amount, 2);

  begin
    v_due_date := nullif(p_credit ->> 'scadenza', '')::date;
  exception
    when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Credit due date is invalid'
        using errcode = '22023';
  end;

  v_description := coalesce(btrim(p_credit ->> 'descrizione'), '');
  v_notes := coalesce(btrim(p_credit ->> 'note'), '');
  v_transaction_id := nullif(btrim(p_credit ->> 'movimentoId'), '');
  v_email := nullif(btrim(p_credit ->> 'email'), '');
  v_repayment_account_id := nullif(btrim(p_credit ->> 'contoRimborso'), '');
  v_extra := p_credit - array[
    'id', 'persona', 'importo', 'riscosso', 'descrizione',
    'scadenza', 'note', 'movimentoId', 'email', 'contoRimborso'
  ]::text[];

  select credit.*
  into v_current
  from public.credits as credit
  where credit.user_id = v_user_id
    and credit.id = v_id
  for update;
  v_exists := found;

  if v_exists and v_current.collected_amount > 0
    and v_current.transaction_id is distinct from v_transaction_id then
    raise exception 'A credit with recorded collections cannot change its linked expense'
      using errcode = '22023';
  end if;

  if v_transaction_id is not null then
    select transaction.*
    into v_transaction
    from public.transactions as transaction
    where transaction.user_id = v_user_id
      and transaction.id = v_transaction_id
    for update;

    if not found or v_transaction.transaction_type <> 'spesa' then
      raise exception 'Linked expense not found'
        using errcode = 'P0002';
    end if;
    if v_transaction.deleted_at is not null
      and (not v_exists or v_current.transaction_id is distinct from v_transaction_id) then
      raise exception 'Select an available expense to link'
        using errcode = '22023';
    end if;

    select
      coalesce(sum(credit.amount), 0),
      coalesce(sum(credit.collected_amount), 0)
    into v_linked_amount, v_linked_collected
    from public.credits as credit
    where credit.user_id = v_user_id
      and credit.transaction_id = v_transaction_id
      and credit.id <> v_id;

    v_original_amount := v_transaction.amount + v_linked_collected
      + case
          when v_exists and v_current.transaction_id = v_transaction_id
            then v_current.collected_amount
          else 0
        end;

    if v_transaction.deleted_at is null and v_linked_amount + v_amount > v_original_amount then
      raise exception 'Linked credits cannot exceed the original expense'
        using errcode = '22023';
    end if;
  end if;

  if v_exists then
    update public.credits as credit
    set person = v_person,
        amount = v_amount,
        description = v_description,
        due_date = v_due_date,
        notes = v_notes,
        transaction_id = v_transaction_id,
        email = v_email,
        repayment_account_id = v_repayment_account_id,
        extra = v_extra
    where credit.user_id = v_user_id
      and credit.id = v_id;
  else
    insert into public.credits (
      user_id, id, person, amount, description, due_date, notes,
      transaction_id, email, repayment_account_id, extra
    )
    values (
      v_user_id, v_id, v_person, v_amount, v_description, v_due_date, v_notes,
      v_transaction_id, v_email, v_repayment_account_id, v_extra
    );
  end if;

  if v_exists and v_current.transaction_id is not null
    and v_current.transaction_id is distinct from v_transaction_id then
    perform private.refresh_credit_transaction_tag(v_user_id, v_current.transaction_id);
  end if;
  if v_transaction_id is not null then
    perform private.refresh_credit_transaction_tag(v_user_id, v_transaction_id);
  end if;
end;
$$;

create or replace function public.delete_my_credit(p_credit_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_transaction_id text;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  delete from public.credits as credit
  where credit.user_id = v_user_id
    and credit.id = p_credit_id
  returning credit.transaction_id into v_transaction_id;

  if not found then
    raise exception 'Credit not found'
      using errcode = 'P0002';
  end if;
  if v_transaction_id is not null then
    perform private.refresh_credit_transaction_tag(v_user_id, v_transaction_id);
  end if;
end;
$$;

create or replace function public.collect_my_credit(
  p_credit_id text,
  p_amount numeric,
  p_collection_date date,
  p_account_id text,
  p_income_transaction_id text,
  p_rounding_transaction_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_credit public.credits%rowtype;
  v_transaction public.transactions%rowtype;
  v_account_id text;
  v_applied numeric := 0;
  v_income_amount numeric := 0;
  v_note text;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;
  if p_amount is null
    or p_amount::text in ('NaN', 'Infinity', '-Infinity')
    or round(p_amount, 2) <= 0
    or p_collection_date is null then
    raise exception 'A positive amount and collection date are required'
      using errcode = '22023';
  end if;
  if nullif(btrim(p_income_transaction_id), '') is null
    or nullif(btrim(p_rounding_transaction_id), '') is null then
    raise exception 'Income transaction ids are required'
      using errcode = '22023';
  end if;
  p_amount := round(p_amount, 2);

  select credit.*
  into v_credit
  from public.credits as credit
  where credit.user_id = v_user_id
    and credit.id = p_credit_id
  for update;
  if not found then
    raise exception 'Credit not found'
      using errcode = 'P0002';
  end if;

  if v_credit.transaction_id is not null then
    select transaction.*
    into v_transaction
    from public.transactions as transaction
    where transaction.user_id = v_user_id
      and transaction.id = v_credit.transaction_id
    for update;
    if not found or v_transaction.transaction_type <> 'spesa' then
      raise exception 'Linked expense not found'
        using errcode = 'P0002';
    end if;

    v_account_id := coalesce(v_transaction.account_id, p_account_id);
    if v_transaction.deleted_at is null then
      v_applied := least(p_amount, v_transaction.amount);
      if v_applied >= v_transaction.amount then
        update public.transactions as transaction
        set amount = 0.01,
            deleted_at = clock_timestamp()
        where transaction.user_id = v_user_id
          and transaction.id = v_transaction.id;
      elsif v_applied > 0 then
        update public.transactions as transaction
        set amount = transaction.amount - v_applied
        where transaction.user_id = v_user_id
          and transaction.id = v_transaction.id;
      end if;
    end if;
    v_income_amount := p_amount - v_applied;
  else
    v_account_id := p_account_id;
    v_income_amount := p_amount;
  end if;

  if v_account_id is null or not exists (
    select 1
    from public.accounts as account
    where account.user_id = v_user_id
      and account.id = v_account_id
  ) then
    select account.id
    into v_account_id
    from public.accounts as account
    where account.user_id = v_user_id
    order by account.created_at, account.id
    limit 1;
  end if;
  if v_account_id is null then
    raise exception 'Create an account before recording a credit collection'
      using errcode = '23514';
  end if;

  update public.credits as credit
  set collected_amount = credit.collected_amount + p_amount
  where credit.user_id = v_user_id
    and credit.id = p_credit_id;

  if v_income_amount > 0 then
    if v_credit.transaction_id is null then
      v_note := 'Rimborso da ' || v_credit.person
        || case when v_credit.description = '' then '' else ': ' || v_credit.description end;
      insert into public.transactions (
        user_id, id, transaction_type, amount, transaction_date, account_id,
        category_id, category_label, subcategory_name, subcategory_label,
        payment_method, note, tags, extra
      )
      values (
        v_user_id, p_income_transaction_id, 'entrata', v_income_amount,
        p_collection_date, v_account_id, null, null, null, null,
        'Bonifico', v_note, array['credito']::text[], '{}'::jsonb
      );
    else
      v_note := 'Arrotondamento Credito · ' || v_credit.person;
      insert into public.transactions (
        user_id, id, transaction_type, amount, transaction_date, account_id,
        category_id, category_label, subcategory_name, subcategory_label,
        payment_method, note, tags, extra
      )
      values (
        v_user_id, p_rounding_transaction_id, 'entrata', v_income_amount,
        p_collection_date, v_account_id, null, 'Arrotondamento Credito', null, null,
        'Bonifico', v_note, '{}'::text[], '{}'::jsonb
      );
    end if;
  end if;

  if v_credit.transaction_id is not null then
    perform private.refresh_credit_transaction_tag(v_user_id, v_credit.transaction_id);
  end if;
end;
$$;

revoke all on function public.save_my_credit(jsonb) from public, anon;
revoke all on function public.delete_my_credit(text) from public, anon;
revoke all on function public.collect_my_credit(text, numeric, date, text, text, text) from public, anon;
grant execute on function public.save_my_credit(jsonb) to authenticated;
grant execute on function public.delete_my_credit(text) to authenticated;
grant execute on function public.collect_my_credit(text, numeric, date, text, text, text) to authenticated;
