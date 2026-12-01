create or replace function public.save_my_credits(p_credits jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_credit jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;
  if p_credits is null
    or jsonb_typeof(p_credits) <> 'array'
    or jsonb_array_length(p_credits) = 0 then
    raise exception 'At least one credit is required'
      using errcode = '22023';
  end if;

  for v_credit in
    select value from jsonb_array_elements(p_credits)
  loop
    perform public.save_my_credit(v_credit);
  end loop;
end;
$$;

revoke all on function public.save_my_credits(jsonb) from public, anon;
grant execute on function public.save_my_credits(jsonb) to authenticated;
