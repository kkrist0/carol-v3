create or replace function public.save_my_category(
  p_id text,
  p_name text,
  p_icon text,
  p_color text,
  p_sort_order integer,
  p_groups text[],
  p_subcategories text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_group text;
  v_name text;
  v_subcategory text;
  v_groups text[];
  v_subcategories text[];
  v_index integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;
  if p_id is null or btrim(p_id) = '' then
    raise exception 'Category id is required'
      using errcode = '22023';
  end if;
  if p_name is null or btrim(p_name) = '' then
    raise exception 'Category name is required'
      using errcode = '22023';
  end if;
  if p_sort_order is null or p_sort_order < 0 then
    raise exception 'Category order must be zero or greater'
      using errcode = '22023';
  end if;
  if p_groups is null or p_subcategories is null then
    raise exception 'Groups and subcategories must be arrays'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(p_groups) as item(value)
    where item.value is null or btrim(item.value) = ''
  ) then
    raise exception 'Group names must not be empty'
      using errcode = '22023';
  end if;
  if exists (
    select 1
    from unnest(p_subcategories) as item(value)
    where item.value is null or btrim(item.value) = ''
  ) then
    raise exception 'Subcategory names must not be empty'
      using errcode = '22023';
  end if;
  if exists (
    select lower(btrim(item.value))
    from unnest(p_groups) as item(value)
    group by lower(btrim(item.value))
    having count(*) > 1
  ) or exists (
    select lower(btrim(item.value))
    from unnest(p_subcategories) as item(value)
    group by lower(btrim(item.value))
    having count(*) > 1
  ) then
    raise exception 'Group and subcategory names must be unique'
      using errcode = '22023';
  end if;
  if p_color is not null and btrim(p_color) !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Category color must be a six-digit hexadecimal color'
      using errcode = '22023';
  end if;

  v_name := btrim(p_name);
  select coalesce(array_agg(btrim(item.value) order by item.ordinality), '{}'::text[])
  into v_groups
  from unnest(p_groups) with ordinality as item(value, ordinality);
  select coalesce(array_agg(btrim(item.value) order by item.ordinality), '{}'::text[])
  into v_subcategories
  from unnest(p_subcategories) with ordinality as item(value, ordinality);

  insert into public.categories as existing (
    user_id, id, name, icon, color, sort_order, extra
  )
  values (
    v_user_id,
    p_id,
    v_name,
    coalesce(nullif(btrim(p_icon), ''), '✨'),
    coalesce(nullif(btrim(p_color), ''), '#8B9DF9'),
    p_sort_order,
    '{}'::jsonb
  )
  on conflict (user_id, id) do update
  set name = excluded.name,
      icon = excluded.icon,
      color = excluded.color,
      sort_order = excluded.sort_order,
      extra = existing.extra;

  for v_group in
    select group_name
    from unnest(v_groups) as groups(group_name)
  loop
    insert into public.finance_groups (user_id, name, sort_order)
    values (
      v_user_id,
      v_group,
      coalesce((
        select max(sort_order) + 1
        from public.finance_groups
        where user_id = v_user_id
      ), 0)
    )
    on conflict (user_id, name) do nothing;
  end loop;

  delete from public.category_group_memberships
  where user_id = v_user_id
    and category_id = p_id;
  insert into public.category_group_memberships (user_id, category_id, group_name)
  select v_user_id, p_id, group_name
  from (
    select group_name
    from unnest(v_groups) as groups(group_name)
  ) as selected_groups;

  update public.transactions as transaction
  set subcategory_label = coalesce(transaction.subcategory_label, transaction.subcategory_name),
      subcategory_name = null
  where transaction.user_id = v_user_id
    and transaction.category_id = p_id
    and transaction.subcategory_name is not null
    and not (transaction.subcategory_name = any(v_subcategories));

  update public.budgets as budget
  set subcategory_label = coalesce(budget.subcategory_label, budget.subcategory_name),
      subcategory_name = null
  where budget.user_id = v_user_id
    and budget.category_id = p_id
    and budget.subcategory_name is not null
    and not (budget.subcategory_name = any(v_subcategories));

  delete from public.category_subcategories as subcategory
  where subcategory.user_id = v_user_id
    and subcategory.category_id = p_id
    and not (subcategory.name = any(v_subcategories));

  v_index := 0;
  for v_subcategory in
    select subcategory_name
    from unnest(v_subcategories) with ordinality
      as subcategories(subcategory_name, ordinality)
    order by ordinality
  loop
    insert into public.category_subcategories (user_id, category_id, name, sort_order)
    values (v_user_id, p_id, v_subcategory, v_index)
    on conflict (user_id, category_id, name) do update
      set sort_order = excluded.sort_order;
    v_index := v_index + 1;
  end loop;
end;
$$;

create or replace function public.delete_my_category(p_category_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_category_name text;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  select category.name
  into v_category_name
  from public.categories as category
  where category.user_id = v_user_id
    and category.id = p_category_id
  for update;

  if not found then
    raise exception 'Category not found'
      using errcode = 'P0002';
  end if;

  delete from public.budgets as budget
  where budget.user_id = v_user_id
    and budget.category_id = p_category_id;

  update public.transactions as transaction
  set extra = transaction.extra || jsonb_strip_nulls(jsonb_build_object(
        '_orphanCategoryId', transaction.category_id,
        '_orphanCategoryLabel', v_category_name,
        '_orphanSubcategoryLabel', coalesce(
          transaction.subcategory_name,
          transaction.subcategory_label
        )
      )),
      category_id = null,
      category_label = null,
      subcategory_name = null,
      subcategory_label = null
  where transaction.user_id = v_user_id
    and transaction.category_id = p_category_id;

  delete from public.categories as category
  where category.user_id = v_user_id
    and category.id = p_category_id;
end;
$$;

create or replace function public.create_my_finance_group(p_name text)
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
  if p_name is null or btrim(p_name) = '' then
    raise exception 'Group name is required'
      using errcode = '22023';
  end if;

  insert into public.finance_groups (user_id, name, sort_order)
  values (
    v_user_id,
    btrim(p_name),
    coalesce((
      select max(sort_order) + 1
      from public.finance_groups
      where user_id = v_user_id
    ), 0)
  );
end;
$$;

create or replace function public.delete_my_finance_group(p_name text)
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

  if exists (
    select 1
    from public.category_group_memberships as membership
    where membership.user_id = v_user_id
      and membership.group_name = p_name
  ) then
    raise exception 'Move or remove the categories in this group first'
      using errcode = '23503';
  end if;

  delete from public.finance_groups as finance_group
  where finance_group.user_id = v_user_id
    and finance_group.name = p_name;

  if not found then
    raise exception 'Group not found'
      using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.get_my_monthly_budgets(p_month_start date)
returns table (
  budget_id text,
  category_id text,
  category_label text,
  category_name text,
  category_icon text,
  category_color text,
  subcategory text,
  monthly_limit numeric,
  amount_spent numeric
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
    budget.id,
    budget.category_id,
    budget.category_label,
    coalesce(category.name, budget.category_label, budget.id),
    coalesce(category.icon, '💰'),
    coalesce(category.color, '#8B9DF9'),
    coalesce(budget.subcategory_name, budget.subcategory_label),
    budget.monthly_limit,
    coalesce(sum(transaction.amount), 0)
  from public.budgets as budget
  left join public.categories as category
    on category.user_id = budget.user_id
    and category.id = budget.category_id
  left join public.transactions as transaction
    on transaction.user_id = budget.user_id
    and transaction.deleted_at is null
    and transaction.transaction_type = 'spesa'
    and transaction.transaction_date >= p_month_start
    and transaction.transaction_date < (p_month_start + interval '1 month')::date
    and (
      transaction.category_id = budget.category_id
      or (
        transaction.category_id is null
        and transaction.category_label = coalesce(category.name, budget.category_label)
      )
    )
    and (
      coalesce(budget.subcategory_name, budget.subcategory_label) is null
      or coalesce(transaction.subcategory_name, transaction.subcategory_label)
        = coalesce(budget.subcategory_name, budget.subcategory_label)
    )
  where budget.user_id = (select auth.uid())
  group by
    budget.id,
    budget.category_id,
    budget.category_label,
    category.name,
    category.icon,
    category.color,
    budget.subcategory_name,
    budget.subcategory_label,
    budget.monthly_limit
  order by category_name, subcategory nulls first, budget.id;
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

create trigger categories_set_updated_at
before update on public.categories
for each row execute function private.set_finance_row_updated_at();

create trigger budgets_set_updated_at
before update on public.budgets
for each row execute function private.set_finance_row_updated_at();

revoke all on function public.save_my_category(text, text, text, text, integer, text[], text[]) from public, anon;
revoke all on function public.delete_my_category(text) from public, anon;
revoke all on function public.create_my_finance_group(text) from public, anon;
revoke all on function public.delete_my_finance_group(text) from public, anon;
revoke all on function public.get_my_monthly_budgets(date) from public, anon;

grant execute on function public.save_my_category(text, text, text, text, integer, text[], text[]) to authenticated;
grant execute on function public.delete_my_category(text) to authenticated;
grant execute on function public.create_my_finance_group(text) to authenticated;
grant execute on function public.delete_my_finance_group(text) to authenticated;
grant execute on function public.get_my_monthly_budgets(date) to authenticated;
