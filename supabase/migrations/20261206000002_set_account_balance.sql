create or replace function public.set_account_balance(p_account uuid, p_balance numeric)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.can_edit_account(p_account) then
    raise exception 'Not allowed to update this account balance';
  end if;

  update public.bank_accounts
  set current_balance = coalesce(p_balance, current_balance)
  where id = p_account;
end;
$$;

grant execute on function public.set_account_balance(uuid, numeric) to authenticated;
