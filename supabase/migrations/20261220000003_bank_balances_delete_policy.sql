drop policy if exists bank_balances_delete_own on public.bank_balances;

create policy bank_balances_delete_own
on public.bank_balances
for delete
to authenticated
using ((select auth.uid()) = user_id);

grant delete on table public.bank_balances to authenticated;
