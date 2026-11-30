create table public.recurring_payments (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null check (length(btrim(name)) > 0),
  amount numeric(14, 2) not null check (
    amount > 0
    and amount not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  ),
  frequency text not null check (
    frequency in ('weekly', 'every28Days', 'monthly', 'quarterly', 'yearly')
  ),
  next_date date not null,
  account_id text,
  category_id text,
  category_label text,
  subcategory_name text,
  subcategory_label text,
  company text,
  remaining_installments integer check (remaining_installments is null or remaining_installments >= 0),
  is_active boolean not null default true,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (remaining_installments is distinct from 0 or not is_active)
);

do $$
begin
  if exists (
    select 1
    from public.app_state as state
    where state.data ? 'recurringPayments'
      and jsonb_typeof(state.data -> 'recurringPayments') <> 'array'
  ) then
    raise exception 'Existing recurring payments must be an array before migration';
  end if;

  if exists (
    select 1
    from public.app_state as state
    cross join lateral jsonb_array_elements(
      case
        when jsonb_typeof(state.data -> 'recurringPayments') = 'array'
          then state.data -> 'recurringPayments'
        else '[]'::jsonb
      end
    ) as payment(value)
    where jsonb_typeof(payment.value) <> 'object'
      or nullif(btrim(payment.value ->> 'nome'), '') is null
      or coalesce(payment.value ->> 'importo', '') !~ '^[0-9]+([.][0-9]+)?$'
      or case
        when coalesce(payment.value ->> 'importo', '') ~ '^[0-9]+([.][0-9]+)?$'
          then (payment.value ->> 'importo')::numeric <= 0
        else true
      end
      or coalesce(payment.value ->> 'frequenza', '') not in (
        'weekly', 'every28Days', 'monthly', 'quarterly', 'yearly'
      )
      or coalesce(payment.value ->> 'prossimaData', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or case
        when coalesce(payment.value ->> 'prossimaData', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          then to_char(to_date(payment.value ->> 'prossimaData', 'YYYY-MM-DD'), 'YYYY-MM-DD')
            <> payment.value ->> 'prossimaData'
        else true
      end
      or (
        payment.value ? 'rateRimanenti'
        and payment.value -> 'rateRimanenti' <> 'null'::jsonb
        and coalesce(payment.value ->> 'rateRimanenti', '') !~ '^[0-9]+$'
      )
      or (
        payment.value ? 'attivo'
        and payment.value ->> 'attivo' not in ('true', 'false')
      )
  ) then
    raise exception 'An existing recurring payment has invalid fields';
  end if;
end;
$$;

insert into public.recurring_payments (
  user_id,
  id,
  name,
  amount,
  frequency,
  next_date,
  account_id,
  category_id,
  category_label,
  subcategory_name,
  subcategory_label,
  company,
  remaining_installments,
  is_active,
  extra
)
select
  state.user_id,
  coalesce(nullif(btrim(payment.value ->> 'id'), ''), 'legacy-recurring-' || payment.ordinality::text),
  btrim(payment.value ->> 'nome'),
  (payment.value ->> 'importo')::numeric,
  payment.value ->> 'frequenza',
  (payment.value ->> 'prossimaData')::date,
  nullif(payment.value ->> 'conto', ''),
  category.id,
  case when category.id is null then nullif(payment.value ->> 'categoria', '') else null end,
  case
    when subcategory.name is not null then subcategory.name
    else null
  end,
  case
    when subcategory.name is null then nullif(payment.value ->> 'sottocategoria', '')
    else null
  end,
  nullif(btrim(payment.value ->> 'compagnia'), ''),
  case
    when payment.value -> 'rateRimanenti' is null
      or payment.value -> 'rateRimanenti' = 'null'::jsonb
      or payment.value ->> 'rateRimanenti' = ''
      then null
    else (payment.value ->> 'rateRimanenti')::integer
  end,
  coalesce((payment.value ->> 'attivo')::boolean, true)
    and coalesce((payment.value ->> 'rateRimanenti')::integer, 1) <> 0,
  payment.value - array[
    'id', 'nome', 'importo', 'frequenza', 'prossimaData', 'conto',
    'categoria', 'sottocategoria', 'compagnia', 'rateRimanenti', 'attivo'
  ]::text[]
from public.app_state as state
cross join lateral jsonb_array_elements(
  case
    when jsonb_typeof(state.data -> 'recurringPayments') = 'array'
      then state.data -> 'recurringPayments'
    else '[]'::jsonb
  end
) with ordinality as payment(value, ordinality)
left join lateral (
  select category_row.id
  from public.categories as category_row
  where category_row.user_id = state.user_id
    and (
      category_row.id = (payment.value ->> 'categoria')
      or lower(category_row.name) = lower(payment.value ->> 'categoria')
    )
  order by (category_row.id = (payment.value ->> 'categoria')) desc
  limit 1
) as category on true
left join lateral (
  select subcategory_row.name
  from public.category_subcategories as subcategory_row
  where subcategory_row.user_id = state.user_id
    and subcategory_row.category_id = category.id
    and lower(subcategory_row.name) = lower(payment.value ->> 'sottocategoria')
  limit 1
) as subcategory on true;

alter table public.recurring_payments enable row level security;

create policy "Users manage their own recurring payments"
  on public.recurring_payments for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.recurring_payments to authenticated;
revoke all on public.recurring_payments from anon, public;

create trigger set_recurring_payments_updated_at
  before update on public.recurring_payments
  for each row execute function private.set_finance_row_updated_at();

create or replace function private.detach_recurring_account_on_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.recurring_payments as payment
  set account_id = null,
      extra = payment.extra || jsonb_build_object('_orphanAccountId', old.id)
  where payment.user_id = old.user_id
    and payment.account_id = old.id;
  return old;
end;
$$;

create trigger detach_recurring_account_before_delete
  after delete on public.accounts
  for each row execute function private.detach_recurring_account_on_delete();

create or replace function private.detach_recurring_category_on_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.recurring_payments as payment
  set category_label = old.name,
      category_id = null,
      subcategory_label = coalesce(payment.subcategory_label, payment.subcategory_name),
      subcategory_name = null
  where payment.user_id = old.user_id
    and payment.category_id = old.id;
  return old;
end;
$$;

create trigger detach_recurring_category_before_delete
  before delete on public.categories
  for each row execute function private.detach_recurring_category_on_delete();

create or replace function private.detach_recurring_subcategory_on_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.recurring_payments as payment
  set subcategory_label = coalesce(payment.subcategory_label, old.name),
      subcategory_name = null
  where payment.user_id = old.user_id
    and payment.category_id = old.category_id
    and payment.subcategory_name = old.name;
  return old;
end;
$$;

create trigger detach_recurring_subcategory_before_delete
  before delete on public.category_subcategories
  for each row execute function private.detach_recurring_subcategory_on_delete();

update public.app_state
set data = data - 'recurringPayments'
where data ? 'recurringPayments';

alter table public.app_state
  add constraint app_state_no_recurring_payments
  check (not (data ? 'recurringPayments'));

create or replace function public.record_my_recurring_payment(
  p_recurring_id text,
  p_transaction_id text,
  p_payment_date date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_payment public.recurring_payments%rowtype;
  v_account_id text;
  v_category_id text;
  v_category_label text;
  v_subcategory_name text;
  v_subcategory_label text;
  v_next_date date;
  v_updated_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if nullif(btrim(p_transaction_id), '') is null or p_payment_date is null then
    raise exception 'Transaction id and payment date are required'
      using errcode = '22023';
  end if;

  select payment.*
  into v_payment
  from public.recurring_payments as payment
  where payment.user_id = v_user_id
    and payment.id = p_recurring_id
  for update;

  if not found then
    raise exception 'Recurring payment not found'
      using errcode = 'P0002';
  end if;
  if not v_payment.is_active then
    raise exception 'Recurring payment is paused or complete'
      using errcode = '22023';
  end if;
  if v_payment.remaining_installments = 0 then
    raise exception 'Recurring payment is complete'
      using errcode = '22023';
  end if;

  select account.id
  into v_account_id
  from public.accounts as account
  where account.user_id = v_user_id
    and account.id = v_payment.account_id;

  if v_account_id is null then
    select account.id
    into v_account_id
    from public.accounts as account
    where account.user_id = v_user_id
    order by account.created_at, account.id
    limit 1;
  end if;
  if v_account_id is null then
    raise exception 'Create an account before recording a recurring payment'
      using errcode = '23514';
  end if;

  select category.id
  into v_category_id
  from public.categories as category
  where category.user_id = v_user_id
    and category.id = v_payment.category_id;

  if v_category_id is null then
    v_category_label := coalesce(v_payment.category_label, v_payment.category_id);
    v_subcategory_label := coalesce(v_payment.subcategory_label, v_payment.subcategory_name);
  else
    select subcategory.name
    into v_subcategory_name
    from public.category_subcategories as subcategory
    where subcategory.user_id = v_user_id
      and subcategory.category_id = v_category_id
      and subcategory.name = v_payment.subcategory_name;

    if v_subcategory_name is null then
      v_subcategory_label := coalesce(v_payment.subcategory_label, v_payment.subcategory_name);
    end if;
  end if;

  insert into public.transactions (
    user_id,
    id,
    transaction_type,
    amount,
    transaction_date,
    account_id,
    category_id,
    category_label,
    subcategory_name,
    subcategory_label,
    payment_method,
    note,
    tags,
    extra
  )
  values (
    v_user_id,
    p_transaction_id,
    'spesa',
    v_payment.amount,
    p_payment_date,
    v_account_id,
    v_category_id,
    v_category_label,
    v_subcategory_name,
    v_subcategory_label,
    'Addebito',
    'Pagamento ricorrente: ' || v_payment.name,
    '{}'::text[],
    case
      when v_payment.company is null then '{}'::jsonb
      else jsonb_build_object('compagnia', v_payment.company)
    end
  );

  v_next_date := case v_payment.frequency
    when 'weekly' then v_payment.next_date + 7
    when 'every28Days' then v_payment.next_date + 28
    when 'monthly' then (v_payment.next_date + interval '1 month')::date
    when 'quarterly' then (v_payment.next_date + interval '3 months')::date
    when 'yearly' then (v_payment.next_date + interval '1 year')::date
  end;

  if v_payment.remaining_installments is null then
    update public.recurring_payments as payment
    set next_date = v_next_date
    where payment.user_id = v_user_id
      and payment.id = p_recurring_id;
  elsif v_payment.remaining_installments <= 1 then
    update public.recurring_payments as payment
    set remaining_installments = 0,
        is_active = false
    where payment.user_id = v_user_id
      and payment.id = p_recurring_id;
  else
    update public.recurring_payments as payment
    set remaining_installments = v_payment.remaining_installments - 1,
        next_date = v_next_date
    where payment.user_id = v_user_id
      and payment.id = p_recurring_id;
  end if;

  get diagnostics v_updated_count = row_count;
  if v_updated_count = 0 then
    raise exception 'Recurring payment could not be updated'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.record_my_recurring_payment(text, text, date) from public, anon;
grant execute on function public.record_my_recurring_payment(text, text, date) to authenticated;
