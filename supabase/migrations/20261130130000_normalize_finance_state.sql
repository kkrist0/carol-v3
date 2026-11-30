alter table public.app_state
  add column if not exists legacy_data jsonb,
  add column if not exists legacy_backup_at timestamptz;

update public.app_state
set legacy_data = data,
    legacy_backup_at = clock_timestamp()
where legacy_data is null;

create table public.accounts (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  account_type text not null default 'Altro',
  icon text not null default '💼',
  color text not null default '#8B9DF9',
  opening_balance numeric(14, 2) not null default 0,
  iban text,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.finance_groups (
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  sort_order integer not null default 0,
  primary key (user_id, name)
);

create table public.categories (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  icon text not null default '✨',
  color text not null default '#8B9DF9',
  sort_order integer not null default 0,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.category_group_memberships (
  user_id uuid not null,
  category_id text not null,
  group_name text not null,
  primary key (user_id, category_id, group_name),
  foreign key (user_id, category_id)
    references public.categories (user_id, id) on delete cascade,
  foreign key (user_id, group_name)
    references public.finance_groups (user_id, name) on delete cascade
);

create table public.category_subcategories (
  user_id uuid not null,
  category_id text not null,
  name text not null check (length(btrim(name)) > 0),
  sort_order integer not null default 0,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  primary key (user_id, category_id, name),
  foreign key (user_id, category_id)
    references public.categories (user_id, id) on delete cascade
);

create table public.transactions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  transaction_type text not null
    check (transaction_type in ('spesa', 'entrata', 'trasferimento')),
  amount numeric(14, 2) not null check (amount > 0),
  transaction_date date not null,
  account_id text,
  destination_account_id text,
  category_id text,
  category_label text,
  subcategory_name text,
  subcategory_label text,
  payment_method text not null default '',
  note text not null default '',
  tags text[] not null default '{}',
  deleted_at timestamptz,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, account_id)
    references public.accounts (user_id, id),
  foreign key (user_id, destination_account_id)
    references public.accounts (user_id, id),
  foreign key (user_id, category_id)
    references public.categories (user_id, id),
  foreign key (user_id, category_id, subcategory_name)
    references public.category_subcategories (user_id, category_id, name),
  check (
    transaction_type <> 'trasferimento'
    or destination_account_id is null
    or account_id is distinct from destination_account_id
  )
);

create index transactions_user_date_idx
  on public.transactions (user_id, transaction_date desc);
create index transactions_user_account_date_idx
  on public.transactions (user_id, account_id, transaction_date desc);
create index transactions_user_category_date_idx
  on public.transactions (user_id, category_id, transaction_date desc);

create table public.budgets (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  category_id text,
  category_label text,
  subcategory_name text,
  subcategory_label text,
  monthly_limit numeric(14, 2) not null check (monthly_limit > 0),
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, category_id)
    references public.categories (user_id, id),
  foreign key (user_id, category_id, subcategory_name)
    references public.category_subcategories (user_id, category_id, name)
);

alter table public.accounts enable row level security;
alter table public.finance_groups enable row level security;
alter table public.categories enable row level security;
alter table public.category_group_memberships enable row level security;
alter table public.category_subcategories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;

create policy "Users manage their own accounts"
  on public.accounts for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own finance groups"
  on public.finance_groups for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own categories"
  on public.categories for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own category group memberships"
  on public.category_group_memberships for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own category subcategories"
  on public.category_subcategories for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own transactions"
  on public.transactions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own budgets"
  on public.budgets for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on
  public.accounts,
  public.finance_groups,
  public.categories,
  public.category_group_memberships,
  public.category_subcategories,
  public.transactions,
  public.budgets
to authenticated;

revoke all on
  public.accounts,
  public.finance_groups,
  public.categories,
  public.category_group_memberships,
  public.category_subcategories,
  public.transactions,
  public.budgets
from anon, public;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.sync_my_finance_state(
  p_user_id uuid,
  p_data jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_budget_value jsonb;
  v_key text;
  v_id text;
  v_name text;
  v_group text;
  v_subcategory text;
  v_category_raw text;
  v_category_id text;
  v_category_label text;
  v_subcategory_name text;
  v_subcategory_label text;
  v_account_raw text;
  v_account_id text;
  v_destination_raw text;
  v_destination_id text;
  v_transaction_type text;
  v_amount numeric;
  v_transaction_date date;
  v_deleted_at timestamptz;
  v_tags text[];
  v_extra jsonb;
  v_order integer;
  v_subcategory_order integer;
  v_index integer;
begin
  if p_user_id is null then
    raise exception 'User id is required'
      using errcode = '22023';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Finance state must be a JSON object'
      using errcode = '22023';
  end if;

  if p_data ? 'accounts' and coalesce(jsonb_typeof(p_data -> 'accounts'), 'null') <> 'array' then
    raise exception 'Accounts must be a JSON array'
      using errcode = '22023';
  end if;
  if p_data ? 'categories' and coalesce(jsonb_typeof(p_data -> 'categories'), 'null') <> 'array' then
    raise exception 'Categories must be a JSON array'
      using errcode = '22023';
  end if;
  if p_data ? 'transactions' and coalesce(jsonb_typeof(p_data -> 'transactions'), 'null') <> 'array' then
    raise exception 'Transactions must be a JSON array'
      using errcode = '22023';
  end if;
  if p_data ? 'groups' and coalesce(jsonb_typeof(p_data -> 'groups'), 'null') <> 'array' then
    raise exception 'Groups must be a JSON array'
      using errcode = '22023';
  end if;
  if p_data ? 'budgets' and coalesce(jsonb_typeof(p_data -> 'budgets'), 'null') <> 'object' then
    raise exception 'Budgets must be a JSON object'
      using errcode = '22023';
  end if;

  delete from public.transactions where user_id = p_user_id;
  delete from public.budgets where user_id = p_user_id;
  delete from public.category_group_memberships where user_id = p_user_id;
  delete from public.category_subcategories where user_id = p_user_id;
  delete from public.categories where user_id = p_user_id;
  delete from public.finance_groups where user_id = p_user_id;
  delete from public.accounts where user_id = p_user_id;

  v_order := 0;
  if p_data ? 'groups' then
    for v_group in
      select btrim(value)
      from jsonb_array_elements_text(p_data -> 'groups') as groups(value)
    loop
      if v_group <> '' then
        insert into public.finance_groups (user_id, name, sort_order)
        values (p_user_id, v_group, v_order)
        on conflict (user_id, name) do update
          set sort_order = excluded.sort_order;
        v_order := v_order + 1;
      end if;
    end loop;
  else
    foreach v_group in array array['Needs', 'Wants', 'Investimenti', 'Entrate']
    loop
      insert into public.finance_groups (user_id, name, sort_order)
      values (p_user_id, v_group, v_order);
      v_order := v_order + 1;
    end loop;
  end if;

  for v_item in
    select value
    from jsonb_array_elements(coalesce(p_data -> 'accounts', '[]'::jsonb)) as accounts(value)
  loop
    v_id := nullif(btrim(v_item ->> 'id'), '');
    v_name := nullif(btrim(v_item ->> 'nome'), '');
    if v_id is null or v_name is null then
      raise exception 'Every account must have an id and a non-empty name'
        using errcode = '22023';
    end if;

    begin
      v_amount := coalesce(
        nullif(replace(v_item ->> 'saldoIniziale', ',', '.'), '')::numeric,
        0
      );
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Initial balance for account % is invalid', v_name
          using errcode = '22023';
    end;

    insert into public.accounts (
      user_id, id, name, account_type, icon, color, opening_balance, iban, extra
    )
    values (
      p_user_id,
      v_id,
      v_name,
      coalesce(nullif(v_item ->> 'tipo', ''), 'Altro'),
      coalesce(nullif(v_item ->> 'icona', ''), '💼'),
      coalesce(nullif(v_item ->> 'colore', ''), '#8B9DF9'),
      v_amount,
      nullif(btrim(v_item ->> 'iban'), ''),
      v_item - array['id', 'nome', 'tipo', 'icona', 'colore', 'saldoIniziale', 'iban']::text[]
    );
  end loop;

  v_index := 0;
  for v_item in
    select value
    from jsonb_array_elements(coalesce(p_data -> 'categories', '[]'::jsonb)) as categories(value)
  loop
    v_id := nullif(btrim(v_item ->> 'id'), '');
    v_name := nullif(btrim(v_item ->> 'nome'), '');
    if v_id is null or v_name is null then
      raise exception 'Every category must have an id and a non-empty name'
        using errcode = '22023';
    end if;

    v_order := coalesce(nullif(v_item ->> 'ordine', '')::integer, v_index);
    insert into public.categories (user_id, id, name, icon, color, sort_order, extra)
    values (
      p_user_id,
      v_id,
      v_name,
      coalesce(nullif(v_item ->> 'icona', ''), '✨'),
      coalesce(nullif(v_item ->> 'colore', ''), '#8B9DF9'),
      v_order,
      v_item - array['id', 'nome', 'icona', 'colore', 'ordine', 'gruppo', 'gruppi', 'sottocategorie']::text[]
    );

    if jsonb_typeof(v_item -> 'gruppi') = 'array' then
      for v_group in
        select distinct btrim(value)
        from jsonb_array_elements_text(v_item -> 'gruppi') as groups(value)
        where btrim(value) <> ''
      loop
        insert into public.finance_groups (user_id, name, sort_order)
        values (
          p_user_id,
          v_group,
          coalesce((select max(sort_order) + 1 from public.finance_groups where user_id = p_user_id), 0)
        )
        on conflict (user_id, name) do nothing;
        insert into public.category_group_memberships (user_id, category_id, group_name)
        values (p_user_id, v_id, v_group);
      end loop;
    else
      for v_group in
        select distinct btrim(part)
        from regexp_split_to_table(coalesce(v_item ->> 'gruppo', ''), '[|,]') as groups(part)
        where btrim(part) <> ''
      loop
        insert into public.finance_groups (user_id, name, sort_order)
        values (
          p_user_id,
          v_group,
          coalesce((select max(sort_order) + 1 from public.finance_groups where user_id = p_user_id), 0)
        )
        on conflict (user_id, name) do nothing;
        insert into public.category_group_memberships (user_id, category_id, group_name)
        values (p_user_id, v_id, v_group);
      end loop;
    end if;

    v_subcategory_order := 0;
    if jsonb_typeof(v_item -> 'sottocategorie') = 'array' then
      for v_subcategory, v_order in
        select btrim(value), (ordinality - 1)::integer
        from jsonb_array_elements_text(v_item -> 'sottocategorie')
          with ordinality as subcategories(value, ordinality)
        where btrim(value) <> ''
      loop
        insert into public.category_subcategories (user_id, category_id, name, sort_order)
        values (p_user_id, v_id, v_subcategory, v_order);
        v_subcategory_order := v_subcategory_order + 1;
      end loop;
    end if;

    v_index := v_index + 1;
  end loop;

  for v_item in
    select value
    from jsonb_array_elements(coalesce(p_data -> 'transactions', '[]'::jsonb)) as transactions(value)
  loop
    v_id := nullif(btrim(v_item ->> 'id'), '');
    if v_id is null then
      raise exception 'Every transaction must have an id'
        using errcode = '22023';
    end if;

    v_transaction_type := coalesce(nullif(v_item ->> 'tipo', ''), 'spesa');
    if v_transaction_type not in ('spesa', 'entrata', 'trasferimento') then
      raise exception 'Transaction % has an unsupported type', v_id
        using errcode = '22023';
    end if;

    begin
      v_amount := nullif(replace(v_item ->> 'importo', ',', '.'), '')::numeric;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Amount for transaction % is invalid', v_id
          using errcode = '22023';
    end;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Amount for transaction % must be greater than zero', v_id
        using errcode = '22023';
    end if;

    begin
      v_transaction_date := nullif(v_item ->> 'data', '')::date;
    exception
      when invalid_datetime_format or datetime_field_overflow then
        raise exception 'Date for transaction % is invalid', v_id
          using errcode = '22023';
    end;
    if v_transaction_date is null then
      raise exception 'Date for transaction % is required', v_id
        using errcode = '22023';
    end if;

    v_account_raw := nullif(v_item ->> 'conto', '');
    v_account_id := null;
    if v_account_raw is not null and exists (
      select 1 from public.accounts where user_id = p_user_id and id = v_account_raw
    ) then
      v_account_id := v_account_raw;
    end if;

    v_destination_raw := nullif(v_item ->> 'contoDest', '');
    v_destination_id := null;
    if v_destination_raw is not null and exists (
      select 1 from public.accounts where user_id = p_user_id and id = v_destination_raw
    ) then
      v_destination_id := v_destination_raw;
    end if;
    if v_destination_id = v_account_id then
      v_destination_id := null;
    end if;

    v_category_raw := nullif(v_item ->> 'categoria', '');
    v_category_id := null;
    v_category_label := null;
    if v_category_raw is not null and exists (
      select 1 from public.categories where user_id = p_user_id and id = v_category_raw
    ) then
      v_category_id := v_category_raw;
    else
      v_category_label := v_category_raw;
    end if;

    v_subcategory := nullif(v_item ->> 'sottocategoria', '');
    v_subcategory_name := null;
    v_subcategory_label := null;
    if v_subcategory is not null
      and v_category_id is not null
      and exists (
        select 1
        from public.category_subcategories
        where user_id = p_user_id
          and category_id = v_category_id
          and name = v_subcategory
      )
    then
      v_subcategory_name := v_subcategory;
    else
      v_subcategory_label := v_subcategory;
    end if;

    v_deleted_at := null;
    if nullif(v_item ->> 'deletedAt', '') is not null then
      begin
        v_deleted_at := (v_item ->> 'deletedAt')::timestamptz;
      exception
        when invalid_datetime_format or datetime_field_overflow then
          raise exception 'Deletion timestamp for transaction % is invalid', v_id
            using errcode = '22023';
      end;
    end if;

    if jsonb_typeof(v_item -> 'tags') = 'array' then
      select coalesce(array_agg(tag), '{}'::text[])
      into v_tags
      from jsonb_array_elements_text(v_item -> 'tags') as tags(tag);
    else
      v_tags := '{}'::text[];
    end if;

    v_extra := v_item - array[
      'id', 'tipo', 'importo', 'data', 'conto', 'contoDest',
      'categoria', 'sottocategoria', 'metodo', 'note', 'tags',
      'deletedAt', '_orphanAccountId', '_orphanDestinationAccountId'
    ]::text[];
    if v_account_raw is not null and v_account_id is null then
      v_extra := v_extra || jsonb_build_object('_orphanAccountId', v_account_raw);
    end if;
    if v_destination_raw is not null and v_destination_id is null then
      v_extra := v_extra || jsonb_build_object('_orphanDestinationAccountId', v_destination_raw);
    end if;

    insert into public.transactions (
      user_id, id, transaction_type, amount, transaction_date,
      account_id, destination_account_id, category_id, category_label,
      subcategory_name, subcategory_label, payment_method, note, tags,
      deleted_at, extra
    )
    values (
      p_user_id,
      v_id,
      v_transaction_type,
      v_amount,
      v_transaction_date,
      v_account_id,
      v_destination_id,
      v_category_id,
      v_category_label,
      v_subcategory_name,
      v_subcategory_label,
      coalesce(v_item ->> 'metodo', ''),
      coalesce(v_item ->> 'note', ''),
      v_tags,
      v_deleted_at,
      v_extra
    );
  end loop;

  for v_key, v_budget_value in
    select key, value
    from jsonb_each(coalesce(p_data -> 'budgets', '{}'::jsonb))
  loop
    v_category_raw := split_part(v_key, '::', 1);
    v_subcategory := null;
    if strpos(v_key, '::') > 0 then
      v_subcategory := substring(v_key from char_length(v_category_raw) + 3);
    end if;

    begin
      v_amount := nullif(v_budget_value #>> '{}', '')::numeric;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Budget % has an invalid amount', v_key
          using errcode = '22023';
    end;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Budget % must be greater than zero', v_key
        using errcode = '22023';
    end if;

    v_category_id := null;
    v_category_label := null;
    if exists (
      select 1 from public.categories where user_id = p_user_id and id = v_category_raw
    ) then
      v_category_id := v_category_raw;
    else
      v_category_label := v_category_raw;
    end if;

    v_subcategory_name := null;
    v_subcategory_label := null;
    if v_subcategory is not null and v_category_id is not null and exists (
      select 1
      from public.category_subcategories
      where user_id = p_user_id
        and category_id = v_category_id
        and name = v_subcategory
    ) then
      v_subcategory_name := v_subcategory;
    else
      v_subcategory_label := v_subcategory;
    end if;

    insert into public.budgets (
      user_id, id, category_id, category_label,
      subcategory_name, subcategory_label, monthly_limit
    )
    values (
      p_user_id, v_key, v_category_id, v_category_label,
      v_subcategory_name, v_subcategory_label, v_amount
    );
  end loop;
end;
$$;

revoke all on function private.sync_my_finance_state(uuid, jsonb) from public, anon, authenticated;

do $$
declare
  v_state record;
begin
  for v_state in
    select user_id, data
    from public.app_state
  loop
    perform private.sync_my_finance_state(v_state.user_id, v_state.data);
  end loop;
end;
$$;

create or replace function public.load_my_app_state()
returns table (data jsonb, revision bigint, updated_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select
    (state.data - array['accounts', 'transactions', 'categories', 'budgets', 'groups']::text[])
    || jsonb_build_object(
      'accounts',
      coalesce((
        select jsonb_agg(
          account.extra || jsonb_build_object(
            'id', account.id,
            'nome', account.name,
            'tipo', account.account_type,
            'icona', account.icon,
            'colore', account.color,
            'saldoIniziale', account.opening_balance,
            'iban', coalesce(account.iban, '')
          )
          order by account.created_at, account.id
        )
        from public.accounts as account
        where account.user_id = state.user_id
      ), '[]'::jsonb),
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
      'transactions',
      coalesce((
        select jsonb_agg(
          transaction.extra || jsonb_build_object(
            'id', transaction.id,
            'tipo', transaction.transaction_type,
            'importo', transaction.amount,
            'data', to_char(transaction.transaction_date, 'YYYY-MM-DD'),
            'conto', coalesce(transaction.account_id, transaction.extra ->> '_orphanAccountId', ''),
            'contoDest', coalesce(transaction.destination_account_id, transaction.extra ->> '_orphanDestinationAccountId', ''),
            'categoria', coalesce(transaction.category_id, transaction.category_label),
            'sottocategoria', coalesce(transaction.subcategory_name, transaction.subcategory_label, ''),
            'metodo', transaction.payment_method,
            'note', transaction.note,
            'tags', to_jsonb(transaction.tags)
          )
          || case
            when transaction.deleted_at is null then '{}'::jsonb
            else jsonb_build_object('deletedAt', transaction.deleted_at)
          end
          order by transaction.transaction_date desc, transaction.created_at desc, transaction.id
        )
        from public.transactions as transaction
        where transaction.user_id = state.user_id
      ), '[]'::jsonb),
      'budgets',
      coalesce((
        select jsonb_object_agg(
          budget.id,
          budget.monthly_limit
          order by budget.id
        )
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
  v_remainder jsonb;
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

  v_remainder := p_data - array['accounts', 'transactions', 'categories', 'budgets', 'groups']::text[];

  if p_expected_revision = 0 then
    insert into public.app_state (user_id, data, revision, updated_at)
    values (v_user_id, v_remainder, 1, clock_timestamp())
    on conflict (user_id) do nothing
    returning app_state.revision, app_state.updated_at
      into v_revision, v_updated_at;
  else
    update public.app_state as state
    set data = v_remainder,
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

  perform private.sync_my_finance_state(v_user_id, p_data);
  return query select v_revision, v_updated_at;
end;
$$;

revoke all on function public.load_my_app_state() from public, anon;
revoke all on function public.save_my_app_state(jsonb, bigint) from public, anon;
grant execute on function public.load_my_app_state() to authenticated;
grant execute on function public.save_my_app_state(jsonb, bigint) to authenticated;
