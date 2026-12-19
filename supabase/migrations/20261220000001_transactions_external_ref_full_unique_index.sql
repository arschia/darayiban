-- Replace the partial unique index with a normal unique index so Postgres/PostgREST
-- INSERT ... ON CONFLICT (user_id, external_ref) DO NOTHING succeeds without error 42P10.
-- Multiple NULL external_ref values remain distinct in PostgreSQL.
drop index if exists public.transactions_user_external_ref_uidx;

create unique index if not exists transactions_user_external_ref_uidx
  on public.transactions (user_id, external_ref);
