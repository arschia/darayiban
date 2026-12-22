alter table public.automation_tokens
  add column expires_at timestamptz,
  add column mcp_window timestamptz,
  add column mcp_requests integer not null default 0,
  add constraint exclusive_mcp_scope check (
    not ('mcp_read' = any(scopes)) or
    (scopes = array['mcp_read'] and expires_at is not null)
  );

-- Prevent changing the scope, hash, expiry or rate counters of an issued token.
revoke update on public.automation_tokens from authenticated;
grant update(revoked_at) on public.automation_tokens to authenticated;
create policy prevent_token_reactivation on public.automation_tokens
  as restrictive for update to authenticated
  using (revoked_at is null) with check (revoked_at is not null);

create table public.mcp_audit_log (
  user_id uuid not null references auth.users on delete cascade,
  token_id uuid not null,
  tool_name text not null check (tool_name in ('list_transactions','get_spending_summary',
    'get_balances','list_budgets','list_obligations','list_assets')),
  called_at timestamptz not null default now(),
  result_count integer not null check (result_count >= 0)
);
create index mcp_recent on public.mcp_audit_log(user_id, called_at desc);
alter table public.mcp_audit_log enable row level security;
revoke all on public.mcp_audit_log from public, anon, authenticated;
grant select on public.mcp_audit_log to authenticated;
grant insert on public.mcp_audit_log to service_role;
create policy mcp_select_own on public.mcp_audit_log for select to authenticated
  using (user_id = (select auth.uid()));

-- A single conditional UPDATE serializes concurrent requests across isolates.
create function public.take_mcp_request(p_user uuid, p_token uuid)
returns boolean language sql security invoker set search_path = '' as $$
  with accepted as (
    update public.automation_tokens
    set last_used_at = now(), mcp_window = date_trunc('minute', now()),
        mcp_requests = case when mcp_window = date_trunc('minute', now())
                            then mcp_requests + 1 else 1 end
    where user_id = p_user and id = p_token and revoked_at is null
      and scopes = array['mcp_read'] and expires_at > now()
      and (mcp_window is distinct from date_trunc('minute', now()) or mcp_requests < 60)
    returning 1
  ) select exists(select from accepted)
$$;
revoke all on function public.take_mcp_request(uuid, uuid) from public, anon, authenticated;
grant execute on function public.take_mcp_request(uuid, uuid) to service_role;
