-- 0006_claims_and_verification.sql
-- Ownership claims and protected verification Q&A sessions

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete restrict,
  claimant_user_id uuid not null references public.profiles(id) on delete restrict,
  status public.claim_status not null default 'submitted',
  submitted_note text,
  review_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent duplicate active claims by the same user on the same match
create unique index if not exists claims_unique_active_per_user_match_idx
on public.claims(match_id, claimant_user_id)
where status not in ('rejected', 'withdrawn', 'completed');

create table if not exists public.verification_sessions (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  status public.verification_status not null default 'in_progress',
  questions jsonb not null default '[]'::jsonb,
  answers jsonb not null default '[]'::jsonb,
  evaluation jsonb not null default '{}'::jsonb,
  attempt_number integer not null default 1 check (attempt_number > 0),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
