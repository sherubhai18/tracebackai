-- 0011_operational_tables.sql
-- Persisted idempotency keys, shared rate-limiting buckets, and minimal admin platform settings
-- Ensures Cloud Run stateless instances preserve safety invariants across restarts.

create table if not exists public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  operation text not null,
  idempotency_key text not null,
  request_hash text not null,
  status_code integer not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  unique (user_id, operation, idempotency_key)
);

create index if not exists idempotency_keys_expires_idx on public.idempotency_keys(expires_at);

create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  window_start timestamptz not null default now(),
  request_count integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  id text primary key default 'default' check (id = 'default'),
  platform_display_name text not null default 'TRACEBACK AI',
  min_candidate_match_score numeric(5,2) not null default 40.00 check (min_candidate_match_score >= 0 and min_candidate_match_score <= 100),
  high_match_threshold numeric(5,2) not null default 80.00 check (high_match_threshold >= 0 and high_match_threshold <= 100),
  max_verification_attempts integer not null default 3 check (max_verification_attempts >= 1 and max_verification_attempts <= 10),
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id)
values ('default')
on conflict (id) do nothing;

alter table public.idempotency_keys enable row level security;
alter table public.rate_limit_buckets enable row level security;
alter table public.platform_settings enable row level security;

-- Restrict operational tables strictly to backend service_role
revoke all on public.idempotency_keys from anon, authenticated;
revoke all on public.rate_limit_buckets from anon, authenticated;
revoke all on public.platform_settings from anon, authenticated;
