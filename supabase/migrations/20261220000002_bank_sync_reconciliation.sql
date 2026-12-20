-- Bank sync reconciliation tables, scopes column proposal, and ambiguous ingest status.
-- Do not apply automatically; review and run in Supabase SQL Editor / CLI.

create table if not exists public.bank_import_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bank_ref text not null,
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, bank_ref)
);

create index if not exists bank_import_links_tx_idx
  on public.bank_import_links (user_id, transaction_id);

create table if not exists public.bank_account_mappings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bank_name text not null,
  deposit_number text not null,
  account_hint text not null default '',
  label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, bank_name, deposit_number)
);

alter table public.automation_tokens
  add column if not exists scopes text[] not null default array['sms', 'bank_sync'];

alter table public.ingest_events
  drop constraint if exists ingest_events_status_check;

alter table public.ingest_events
  add constraint ingest_events_status_check
  check (status in ('received', 'parsed', 'ignored', 'failed', 'ambiguous'));

alter table public.bank_import_links enable row level security;
alter table public.bank_account_mappings enable row level security;

drop policy if exists bank_import_links_select_own on public.bank_import_links;
create policy bank_import_links_select_own on public.bank_import_links
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists bank_account_mappings_own_all on public.bank_account_mappings;
create policy bank_account_mappings_own_all on public.bank_account_mappings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.bank_import_links, public.bank_account_mappings from anon;
grant select on table public.bank_import_links to authenticated;
grant select, insert, update, delete on table public.bank_account_mappings to authenticated;
