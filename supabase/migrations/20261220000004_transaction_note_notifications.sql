alter table public.notification_preferences
  add column if not exists transaction_prompt_enabled boolean not null default true;
