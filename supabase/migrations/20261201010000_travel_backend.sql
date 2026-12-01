create table public.trips (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  country text not null check (length(btrim(country)) > 0),
  city text not null default '',
  latitude double precision,
  longitude double precision,
  start_date date not null,
  end_date date not null,
  people integer not null default 1 check (people > 0),
  budget numeric(14, 2) not null default 0 check (budget >= 0),
  currency text not null default 'EUR',
  icon text not null default '✈️',
  color text not null default '#8B9DF9',
  cover_url text not null default '',
  photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array'),
  description text not null default '',
  note text not null default '',
  sync_finance boolean not null default false,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (end_date >= start_date),
  check (
    (latitude is null and longitude is null)
    or (
      latitude is not null and longitude is not null
      and latitude between -90 and 90
      and longitude between -180 and 180
    )
  )
);

create index trips_user_start_date_idx on public.trips (user_id, start_date desc);

create table public.trip_expenses (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  trip_id text not null,
  expense_date date not null,
  category text not null default 'altro',
  amount numeric(14, 2) not null check (amount > 0),
  description text not null default '',
  payment_method text not null default '',
  account_id text,
  note text not null default '',
  receipt_url text not null default '',
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, trip_id) references public.trips (user_id, id) on delete cascade
);

create index trip_expenses_user_trip_date_idx
  on public.trip_expenses (user_id, trip_id, expense_date desc);

create table public.travel_wishlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  country text not null check (length(btrim(country)) > 0),
  city text not null default '',
  latitude double precision,
  longitude double precision,
  priority text not null default 'media' check (priority in ('alta', 'media', 'bassa')),
  estimated_cost numeric(14, 2) not null default 0 check (estimated_cost >= 0),
  note text not null default '',
  link text not null default '',
  photo_url text not null default '',
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (
    (latitude is null and longitude is null)
    or (
      latitude is not null and longitude is not null
      and latitude between -90 and 90
      and longitude between -180 and 180
    )
  )
);

do $$
begin
  if exists (
    select 1
    from public.app_state as state
    where (state.data ? 'trips' and jsonb_typeof(state.data -> 'trips') <> 'array')
       or (state.data ? 'tripExpenses' and jsonb_typeof(state.data -> 'tripExpenses') <> 'array')
       or (state.data ? 'wishlist' and jsonb_typeof(state.data -> 'wishlist') <> 'array')
  ) then
    raise exception 'Existing travel data must use arrays before migration';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(state.data -> 'trips') = 'array' then state.data -> 'trips'
           else '[]'::jsonb end
    ) as trip(value)
    where jsonb_typeof(trip.value) <> 'object'
       or nullif(btrim(trip.value ->> 'nome'), '') is null
       or nullif(btrim(trip.value ->> 'paese'), '') is null
       or coalesce(trip.value ->> 'partenza', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(trip.value ->> 'ritorno', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(trip.value ->> 'persone', '1') !~ '^[0-9]+$'
       or coalesce(trip.value ->> 'budget', '0') !~ '^[0-9]+([.][0-9]+)?$'
       or (trip.value ? 'foto' and jsonb_typeof(trip.value -> 'foto') <> 'array')
       or (trip.value ? 'lat' and trip.value -> 'lat' <> 'null'::jsonb
           and coalesce(trip.value ->> 'lat', '') !~ '^-?[0-9]+([.][0-9]+)?$')
       or (trip.value ? 'lon' and trip.value -> 'lon' <> 'null'::jsonb
           and coalesce(trip.value ->> 'lon', '') !~ '^-?[0-9]+([.][0-9]+)?$')
       or (trip.value ? 'syncFinanza' and jsonb_typeof(trip.value -> 'syncFinanza') not in ('boolean', 'null'))
  ) then
    raise exception 'An existing trip has invalid required fields or coordinates';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(state.data -> 'tripExpenses') = 'array' then state.data -> 'tripExpenses'
           else '[]'::jsonb end
    ) as expense(value)
    where jsonb_typeof(expense.value) <> 'object'
       or nullif(btrim(expense.value ->> 'id'), '') is null
       or nullif(btrim(expense.value ->> 'tripId'), '') is null
       or coalesce(expense.value ->> 'data', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or coalesce(expense.value ->> 'importo', '') !~ '^[0-9]+([.][0-9]+)?$'
       or (coalesce(expense.value ->> 'importo', '') ~ '^[0-9]+([.][0-9]+)?$'
           and (expense.value ->> 'importo')::numeric <= 0)
  ) then
    raise exception 'An existing trip expense has invalid required fields or amount';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(state.data -> 'wishlist') = 'array' then state.data -> 'wishlist'
           else '[]'::jsonb end
    ) as item(value)
    where jsonb_typeof(item.value) <> 'object'
       or nullif(btrim(item.value ->> 'nome'), '') is null
       or nullif(btrim(item.value ->> 'paese'), '') is null
       or coalesce(item.value ->> 'costo', '0') !~ '^[0-9]+([.][0-9]+)?$'
       or (item.value ? 'lat' and item.value -> 'lat' <> 'null'::jsonb
           and coalesce(item.value ->> 'lat', '') !~ '^-?[0-9]+([.][0-9]+)?$')
       or (item.value ? 'lon' and item.value -> 'lon' <> 'null'::jsonb
           and coalesce(item.value ->> 'lon', '') !~ '^-?[0-9]+([.][0-9]+)?$')
  ) then
    raise exception 'An existing wishlist item has invalid required fields or coordinates';
  end if;
end;
$$;

insert into public.trips (
  user_id, id, name, country, city, latitude, longitude, start_date, end_date,
  people, budget, currency, icon, color, cover_url, photos, description, note,
  sync_finance, extra
)
select
  state.user_id,
  coalesce(nullif(btrim(trip.value ->> 'id'), ''), 'legacy-trip-' || trip.ordinality::text),
  btrim(trip.value ->> 'nome'),
  btrim(trip.value ->> 'paese'),
  coalesce(trip.value ->> 'citta', ''),
  nullif(trip.value ->> 'lat', '')::double precision,
  nullif(trip.value ->> 'lon', '')::double precision,
  (trip.value ->> 'partenza')::date,
  (trip.value ->> 'ritorno')::date,
  coalesce(nullif(trip.value ->> 'persone', '')::integer, 1),
  coalesce(nullif(trip.value ->> 'budget', '')::numeric, 0),
  coalesce(nullif(trip.value ->> 'valuta', ''), 'EUR'),
  coalesce(nullif(trip.value ->> 'icona', ''), '✈️'),
  coalesce(nullif(trip.value ->> 'colore', ''), '#8B9DF9'),
  coalesce(trip.value ->> 'cover', ''),
  coalesce(trip.value -> 'foto', '[]'::jsonb),
  coalesce(trip.value ->> 'descrizione', ''),
  coalesce(trip.value ->> 'note', ''),
  coalesce((trip.value ->> 'syncFinanza')::boolean, false),
  trip.value - array[
    'id', 'nome', 'paese', 'citta', 'lat', 'lon', 'partenza', 'ritorno',
    'persone', 'budget', 'valuta', 'icona', 'colore', 'cover', 'foto',
    'descrizione', 'note', 'syncFinanza'
  ]::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(state.data -> 'trips') = 'array' then state.data -> 'trips'
       else '[]'::jsonb end
) with ordinality as trip(value, ordinality);

insert into public.trip_expenses (
  user_id, id, trip_id, expense_date, category, amount, description,
  payment_method, account_id, note, receipt_url, extra
)
select
  state.user_id,
  expense.value ->> 'id',
  expense.value ->> 'tripId',
  (expense.value ->> 'data')::date,
  coalesce(nullif(expense.value ->> 'categoria', ''), 'altro'),
  (expense.value ->> 'importo')::numeric,
  coalesce(expense.value ->> 'descrizione', ''),
  coalesce(expense.value ->> 'metodo', ''),
  nullif(expense.value ->> 'conto', ''),
  coalesce(expense.value ->> 'note', ''),
  coalesce(expense.value ->> 'ricevuta', ''),
  expense.value - array[
    'id', 'tripId', 'data', 'categoria', 'importo', 'descrizione',
    'metodo', 'conto', 'note', 'ricevuta'
  ]::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(state.data -> 'tripExpenses') = 'array' then state.data -> 'tripExpenses'
       else '[]'::jsonb end
) as expense(value);

insert into public.travel_wishlist (
  user_id, id, name, country, city, latitude, longitude, priority,
  estimated_cost, note, link, photo_url, extra
)
select
  state.user_id,
  coalesce(nullif(btrim(item.value ->> 'id'), ''), 'legacy-wishlist-' || item.ordinality::text),
  btrim(item.value ->> 'nome'),
  btrim(item.value ->> 'paese'),
  coalesce(item.value ->> 'citta', ''),
  nullif(item.value ->> 'lat', '')::double precision,
  nullif(item.value ->> 'lon', '')::double precision,
  case when item.value ->> 'priorita' in ('alta', 'media', 'bassa')
       then item.value ->> 'priorita' else 'media' end,
  coalesce(nullif(item.value ->> 'costo', '')::numeric, 0),
  coalesce(item.value ->> 'note', ''),
  coalesce(item.value ->> 'link', ''),
  coalesce(item.value ->> 'foto', ''),
  item.value - array[
    'id', 'nome', 'paese', 'citta', 'lat', 'lon', 'priorita',
    'costo', 'note', 'link', 'foto'
  ]::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case when jsonb_typeof(state.data -> 'wishlist') = 'array' then state.data -> 'wishlist'
       else '[]'::jsonb end
) with ordinality as item(value, ordinality);

alter table public.trips enable row level security;
alter table public.trip_expenses enable row level security;
alter table public.travel_wishlist enable row level security;

create policy "Users manage their own trips"
  on public.trips for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users manage their own trip expenses"
  on public.trip_expenses for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users manage their own travel wishlist"
  on public.travel_wishlist for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.trips, public.trip_expenses, public.travel_wishlist from anon, public;
grant select, insert, update on public.trips to authenticated;
grant select on public.trip_expenses to authenticated;
grant select, insert, update, delete on public.travel_wishlist to authenticated;

create or replace function public.save_my_trip_expense(
  p_expense jsonb,
  p_transaction_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_id text;
  v_trip_id text;
  v_date date;
  v_amount numeric(14, 2);
  v_category text;
  v_description text;
  v_payment_method text;
  v_account_id text;
  v_note text;
  v_receipt_url text;
  v_sync_finance boolean;
  v_category_id text;
  v_transaction_id text;
  v_existing boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_expense is null or jsonb_typeof(p_expense) <> 'object' then
    raise exception 'Trip expense must be a JSON object' using errcode = '22023';
  end if;

  v_id := nullif(btrim(p_expense ->> 'id'), '');
  v_trip_id := nullif(btrim(p_expense ->> 'tripId'), '');
  if v_id is null or v_trip_id is null
     or coalesce(p_expense ->> 'data', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or coalesce(p_expense ->> 'importo', '') !~ '^[0-9]+([.][0-9]+)?$' then
    raise exception 'Trip expense id, trip, date and amount are required'
      using errcode = '22023';
  end if;

  v_date := (p_expense ->> 'data')::date;
  v_amount := (p_expense ->> 'importo')::numeric;
  if v_amount <= 0 then
    raise exception 'Trip expense amount must be greater than zero'
      using errcode = '22023';
  end if;

  select trip.sync_finance
  into v_sync_finance
  from public.trips as trip
  where trip.user_id = v_user_id and trip.id = v_trip_id;
  if not found then
    raise exception 'Trip not found or not accessible' using errcode = 'P0002';
  end if;

  v_category := coalesce(nullif(p_expense ->> 'categoria', ''), 'altro');
  v_description := coalesce(p_expense ->> 'descrizione', '');
  v_payment_method := coalesce(p_expense ->> 'metodo', '');
  v_account_id := nullif(p_expense ->> 'conto', '');
  v_note := coalesce(p_expense ->> 'note', '');
  v_receipt_url := coalesce(p_expense ->> 'ricevuta', '');

  insert into public.trip_expenses (
    user_id, id, trip_id, expense_date, category, amount, description,
    payment_method, account_id, note, receipt_url, extra
  )
  values (
    v_user_id, v_id, v_trip_id, v_date, v_category, v_amount, v_description,
    v_payment_method, v_account_id, v_note, v_receipt_url,
    p_expense - array[
      'id', 'tripId', 'data', 'categoria', 'importo', 'descrizione',
      'metodo', 'conto', 'note', 'ricevuta'
    ]::text[]
  )
  on conflict (user_id, id) do update
  set trip_id = excluded.trip_id,
      expense_date = excluded.expense_date,
      category = excluded.category,
      amount = excluded.amount,
      description = excluded.description,
      payment_method = excluded.payment_method,
      account_id = excluded.account_id,
      note = excluded.note,
      receipt_url = excluded.receipt_url,
      extra = excluded.extra,
      updated_at = clock_timestamp();

  if v_sync_finance then
    if v_account_id is null or not exists (
      select 1 from public.accounts as account
      where account.user_id = v_user_id and account.id = v_account_id
    ) then
      select account.id into v_account_id
      from public.accounts as account
      where account.user_id = v_user_id
      order by account.created_at, account.id
      limit 1;
    end if;
    if v_account_id is null then
      raise exception 'Create an account before syncing trip expenses'
        using errcode = '23514';
    end if;

    insert into public.finance_groups (user_id, name, sort_order)
    values (v_user_id, 'Wants', 1)
    on conflict (user_id, name) do nothing;

    select category.id into v_category_id
    from public.categories as category
    where category.user_id = v_user_id and lower(category.name) = 'viaggi'
    order by category.id
    limit 1;
    if v_category_id is null then
      v_category_id := gen_random_uuid()::text;
      insert into public.categories (
        user_id, id, name, icon, color, sort_order, extra
      )
      values (v_user_id, v_category_id, 'Viaggi', '✈️', '#FDBA74', 100, '{}'::jsonb);
    end if;
    insert into public.category_group_memberships (user_id, category_id, group_name)
    values (v_user_id, v_category_id, 'Wants')
    on conflict do nothing;

    select transaction.id into v_transaction_id
    from public.transactions as transaction
    where transaction.user_id = v_user_id
      and transaction.extra ->> 'tripExpenseId' = v_id
    limit 1
    for update;
    v_existing := found;
    if not v_existing and nullif(btrim(p_transaction_id), '') is null then
      raise exception 'A transaction id is required when syncing a trip expense'
        using errcode = '22023';
    end if;

    if v_existing then
      update public.transactions as transaction
      set transaction_type = 'spesa',
          amount = v_amount,
          transaction_date = v_date,
          account_id = v_account_id,
          destination_account_id = null,
          category_id = v_category_id,
          category_label = 'Viaggi',
          subcategory_name = null,
          subcategory_label = null,
          payment_method = v_payment_method,
          note = coalesce(nullif(v_description, ''), 'Spesa di viaggio'),
          tags = array['viaggio'],
          extra = transaction.extra || jsonb_build_object(
            'tripExpenseId', v_id,
            'tripId', v_trip_id
          ),
          updated_at = clock_timestamp()
      where transaction.user_id = v_user_id and transaction.id = v_transaction_id;
    else
      insert into public.transactions (
        user_id, id, transaction_type, amount, transaction_date, account_id,
        category_id, category_label, payment_method, note, tags, extra
      )
      values (
        v_user_id, p_transaction_id, 'spesa', v_amount, v_date, v_account_id,
        v_category_id, 'Viaggi', v_payment_method,
        coalesce(nullif(v_description, ''), 'Spesa di viaggio'),
        array['viaggio'],
        jsonb_build_object('tripExpenseId', v_id, 'tripId', v_trip_id)
      );
    end if;
  end if;
end;
$$;

create or replace function public.delete_my_trip_expense(p_expense_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deleted integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  delete from public.transactions as transaction
  where transaction.user_id = v_user_id
    and transaction.extra ->> 'tripExpenseId' = p_expense_id;
  delete from public.trip_expenses as expense
  where expense.user_id = v_user_id and expense.id = p_expense_id;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'Trip expense not found or not accessible' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.delete_my_trip(p_trip_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_deleted integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  delete from public.transactions as transaction
  using public.trip_expenses as expense
  where expense.user_id = v_user_id
    and expense.trip_id = p_trip_id
    and transaction.user_id = v_user_id
    and transaction.extra ->> 'tripExpenseId' = expense.id;
  delete from public.trips as trip
  where trip.user_id = v_user_id and trip.id = p_trip_id;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then
    raise exception 'Trip not found or not accessible' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.save_my_trip_expense(jsonb, text) from public, anon;
revoke all on function public.delete_my_trip_expense(text) from public, anon;
revoke all on function public.delete_my_trip(text) from public, anon;
grant execute on function public.save_my_trip_expense(jsonb, text) to authenticated;
grant execute on function public.delete_my_trip_expense(text) to authenticated;
grant execute on function public.delete_my_trip(text) to authenticated;

update public.app_state as state
set data = state.data - array['trips', 'tripExpenses', 'wishlist']::text[],
    revision = state.revision + 1,
    updated_at = clock_timestamp()
where state.data ?| array['trips', 'tripExpenses', 'wishlist'];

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
    'accounts', 'transactions', 'categories', 'budgets', 'groups', 'goals',
    'credits', 'trips', 'tripExpenses', 'wishlist'
  ] then
    raise exception 'Finance and travel records must be changed through normalized operations'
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
