-- TRACEBACK AI Combined Migration Script (0001..0012)
-- Paste this entire script into Supabase Dashboard -> SQL Editor -> Run

-- =========================================================
-- FILE: 0001_extensions_and_enums.sql
-- =========================================================
-- 0001_extensions_and_enums.sql
-- Baseline extensions and domain enums for TRACEBACK AI

create extension if not exists pgcrypto;

-- Optional vector extension: enable only when an actual compatible image embedding model is configured.
-- create extension if not exists vector;

do $$ begin
  create type public.app_role as enum ('user', 'admin');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.report_status as enum (
    'active',
    'match_found',
    'claim_pending',
    'recovered',
    'closed',
    'suspended'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.analysis_status as enum (
    'pending',
    'processing',
    'completed',
    'failed',
    'retry_required'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.match_status as enum (
    'detected',
    'reviewing',
    'accepted',
    'rejected',
    'claim_in_progress',
    'closed'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.claim_status as enum (
    'submitted',
    'verification_pending',
    'review_required',
    'verification_supported',
    'rejected',
    'withdrawn',
    'recovery_in_progress',
    'completed'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.verification_status as enum (
    'in_progress',
    'more_information_required',
    'review_required',
    'supported',
    'unsuccessful',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.recovery_status as enum (
    'pending',
    'arranged',
    'handed_over',
    'recovered',
    'disputed',
    'closed',
    'cancelled'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.notification_type as enum (
    'potential_match',
    'claim_update',
    'verification_update',
    'recovery_update',
    'account_security',
    'system'
  );
exception when duplicate_object then null;
end $$;


-- =========================================================
-- FILE: 0002_profiles.sql
-- =========================================================
-- 0002_profiles.sql
-- User profiles linked to auth.users with secure default 'user' role

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) >= 1 and char_length(full_name) <= 120),
  role public.app_role not null default 'user',
  account_status text not null default 'active'
    check (account_status in ('active', 'restricted', 'disabled')),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Public signup must ALWAYS assign 'user'; never read role from user_metadata.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
      'New User'
    ),
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();


-- =========================================================
-- FILE: 0003_reports.sql
-- =========================================================
-- 0003_reports.sql
-- Lost and found item reports

create table if not exists public.lost_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  item_name text not null check (char_length(trim(item_name)) >= 2 and char_length(item_name) <= 160),
  category text not null check (char_length(trim(category)) >= 2 and char_length(category) <= 80),
  brand text,
  colour text,
  description text not null check (char_length(trim(description)) >= 5 and char_length(description) <= 2000),
  visible_characteristics text,
  last_seen_location text not null check (char_length(trim(last_seen_location)) >= 2 and char_length(last_seen_location) <= 240),
  last_seen_lat double precision,
  last_seen_lng double precision,
  last_seen_at timestamptz not null,
  image_path text not null check (char_length(trim(image_path)) >= 5),
  status public.report_status not null default 'active',
  analysis_status public.analysis_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (last_seen_lat is null and last_seen_lng is null)
    or
    (last_seen_lat between -90 and 90 and last_seen_lng between -180 and 180)
  )
);

create table if not exists public.found_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  item_name text,
  category text not null check (char_length(trim(category)) >= 2 and char_length(category) <= 80),
  brand text,
  colour text,
  description text not null check (char_length(trim(description)) >= 5 and char_length(description) <= 2000),
  visible_characteristics text,
  found_location text not null check (char_length(trim(found_location)) >= 2 and char_length(found_location) <= 240),
  found_lat double precision,
  found_lng double precision,
  found_at timestamptz not null,
  image_path text not null check (char_length(trim(image_path)) >= 5),
  custody_notes text,
  status public.report_status not null default 'active',
  analysis_status public.analysis_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (found_lat is null and found_lng is null)
    or
    (found_lat between -90 and 90 and found_lng between -180 and 180)
  )
);


-- =========================================================
-- FILE: 0004_private_item_clues.sql
-- =========================================================
-- 0004_private_item_clues.sql
-- Protected ownership clues separated from public report tables

create table if not exists public.private_item_clues (
  id uuid primary key default gen_random_uuid(),
  lost_report_id uuid not null unique
    references public.lost_reports(id) on delete cascade,
  clue_payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- =========================================================
-- FILE: 0005_item_analyses_and_matches.sql
-- =========================================================
-- 0005_item_analyses_and_matches.sql
-- Gemini analysis results and deterministic match candidates

create table if not exists public.item_analyses (
  id uuid primary key default gen_random_uuid(),
  report_type text not null check (report_type in ('lost', 'found')),
  report_id uuid not null,
  provider text not null default 'gemini',
  model_name text,
  extracted_attributes jsonb not null default '{}'::jsonb,
  uncertainty jsonb not null default '[]'::jsonb,
  raw_response_metadata jsonb not null default '{}'::jsonb,
  status public.analysis_status not null default 'pending',
  error_code text,
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_report_id uuid not null
    references public.lost_reports(id) on delete restrict,
  found_report_id uuid not null
    references public.found_reports(id) on delete restrict,
  score numeric(5,2) not null check (score >= 0 and score <= 100),
  score_breakdown jsonb not null default '{}'::jsonb,
  matching_attributes jsonb not null default '[]'::jsonb,
  conflicting_attributes jsonb not null default '[]'::jsonb,
  explanation text,
  algorithm_version text not null default 'v1',
  status public.match_status not null default 'detected',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lost_report_id, found_report_id)
);


-- =========================================================
-- FILE: 0006_claims_and_verification.sql
-- =========================================================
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


-- =========================================================
-- FILE: 0007_recoveries_notifications_audit.sql
-- =========================================================
-- 0007_recoveries_notifications_audit.sql
-- Recovery cases, persisted notifications, and append-only audit logs

create table if not exists public.recoveries (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null unique references public.claims(id) on delete restrict,
  coordinator_user_id uuid references public.profiles(id),
  status public.recovery_status not null default 'pending',
  handover_location text,
  handover_scheduled_at timestamptz,
  handover_notes text,
  handed_over_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  body text not null,
  related_entity_type text,
  related_entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  request_id text,
  created_at timestamptz not null default now()
);

-- Enable Realtime on notifications table safely if publication exists
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
exception when duplicate_object then null;
end $$;


-- =========================================================
-- FILE: 0008_indexes_and_triggers.sql
-- =========================================================
-- 0008_indexes_and_triggers.sql
-- Indexes, updated_at triggers, and protection against direct client privilege escalation

create index if not exists lost_reports_user_id_idx on public.lost_reports(user_id);
create index if not exists lost_reports_status_idx on public.lost_reports(status);
create index if not exists lost_reports_category_idx on public.lost_reports(category);
create index if not exists lost_reports_created_at_idx on public.lost_reports(created_at desc);

create index if not exists found_reports_user_id_idx on public.found_reports(user_id);
create index if not exists found_reports_status_idx on public.found_reports(status);
create index if not exists found_reports_category_idx on public.found_reports(category);
create index if not exists found_reports_created_at_idx on public.found_reports(created_at desc);

create index if not exists item_analyses_report_idx
  on public.item_analyses(report_type, report_id, created_at desc);

create index if not exists matches_lost_report_idx on public.matches(lost_report_id);
create index if not exists matches_found_report_idx on public.matches(found_report_id);
create index if not exists matches_status_score_idx on public.matches(status, score desc);

create index if not exists claims_match_idx on public.claims(match_id);
create index if not exists claims_claimant_idx on public.claims(claimant_user_id);
create index if not exists claims_status_idx on public.claims(status);

create index if not exists verification_sessions_claim_idx
  on public.verification_sessions(claim_id, created_at desc);
create index if not exists verification_sessions_status_idx
  on public.verification_sessions(status);

create index if not exists recoveries_status_idx on public.recoveries(status);
create index if not exists recoveries_coordinator_idx on public.recoveries(coordinator_user_id);

create index if not exists notifications_user_created_idx
  on public.notifications(user_id, created_at desc);
create index if not exists notifications_unread_idx
  on public.notifications(user_id, created_at desc)
  where read_at is null;

create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs(actor_user_id, created_at desc);
create index if not exists audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists lost_reports_set_updated_at on public.lost_reports;
create trigger lost_reports_set_updated_at
before update on public.lost_reports
for each row execute function public.set_updated_at();

drop trigger if exists found_reports_set_updated_at on public.found_reports;
create trigger found_reports_set_updated_at
before update on public.found_reports
for each row execute function public.set_updated_at();

drop trigger if exists private_item_clues_set_updated_at on public.private_item_clues;
create trigger private_item_clues_set_updated_at
before update on public.private_item_clues
for each row execute function public.set_updated_at();

drop trigger if exists matches_set_updated_at on public.matches;
create trigger matches_set_updated_at
before update on public.matches
for each row execute function public.set_updated_at();

drop trigger if exists claims_set_updated_at on public.claims;
create trigger claims_set_updated_at
before update on public.claims
for each row execute function public.set_updated_at();

drop trigger if exists verification_sessions_set_updated_at on public.verification_sessions;
create trigger verification_sessions_set_updated_at
before update on public.verification_sessions
for each row execute function public.set_updated_at();

drop trigger if exists recoveries_set_updated_at on public.recoveries;
create trigger recoveries_set_updated_at
before update on public.recoveries
for each row execute function public.set_updated_at();

-- Defense in depth: disallow non-service-role modifications to audit_logs
create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Audit logs are append-only and cannot be modified or deleted.';
end;
$$;

drop trigger if exists audit_logs_immutable_update on public.audit_logs;
create trigger audit_logs_immutable_update
before update or delete on public.audit_logs
for each row execute function public.prevent_audit_mutation();


-- =========================================================
-- FILE: 0009_rls_policies.sql
-- =========================================================
-- 0009_rls_policies.sql
-- Row Level Security policies and column-level protections across all tables

alter table public.profiles enable row level security;
alter table public.lost_reports enable row level security;
alter table public.found_reports enable row level security;
alter table public.private_item_clues enable row level security;
alter table public.item_analyses enable row level security;
alter table public.matches enable row level security;
alter table public.claims enable row level security;
alter table public.verification_sessions enable row level security;
alter table public.recoveries enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create or replace function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
$$;

revoke all on function public.current_app_role() from public;
grant execute on function public.current_app_role() to authenticated;

-- PROFILES
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

drop policy if exists "Users can update permitted own profile fields" on public.profiles;
create policy "Users can update permitted own profile fields"
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (
  id = (select auth.uid())
  and role = public.current_app_role()
);

-- Column-level restriction: authenticated browser users cannot alter role or account_status
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, avatar_path) on public.profiles to authenticated;

-- LOST REPORTS
drop policy if exists "Users can read own lost reports" on public.lost_reports;
create policy "Users can read own lost reports"
on public.lost_reports
for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

drop policy if exists "Users can create own lost reports" on public.lost_reports;
create policy "Users can create own lost reports"
on public.lost_reports
for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own lost reports" on public.lost_reports;
create policy "Users can update own lost reports"
on public.lost_reports
for update
to authenticated
using (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
)
with check (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

-- Prevent direct browser tampering with server-controlled workflow statuses on lost_reports
revoke update on public.lost_reports from authenticated;
grant update (item_name, category, brand, colour, description, visible_characteristics, last_seen_location, last_seen_lat, last_seen_lng, last_seen_at) on public.lost_reports to authenticated;

-- FOUND REPORTS
drop policy if exists "Users can read own found reports" on public.found_reports;
create policy "Users can read own found reports"
on public.found_reports
for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

drop policy if exists "Users can create own found reports" on public.found_reports;
create policy "Users can create own found reports"
on public.found_reports
for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Users can update own found reports" on public.found_reports;
create policy "Users can update own found reports"
on public.found_reports
for update
to authenticated
using (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
)
with check (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

revoke update on public.found_reports from authenticated;
grant update (item_name, category, brand, colour, description, visible_characteristics, found_location, found_lat, found_lng, found_at, custody_notes) on public.found_reports to authenticated;

-- PRIVATE ITEM CLUES: zero browser access (backend service_role only)
revoke all on public.private_item_clues from anon, authenticated;

-- ITEM ANALYSES: read own report's analysis or admin read
drop policy if exists "Users can read analyses for own reports" on public.item_analyses;
create policy "Users can read analyses for own reports"
on public.item_analyses
for select
to authenticated
using (
  public.current_app_role() = 'admin'
  or (
    report_type = 'lost'
    and exists (
      select 1 from public.lost_reports lr
      where lr.id = item_analyses.report_id
        and lr.user_id = (select auth.uid())
    )
  )
  or (
    report_type = 'found'
    and exists (
      select 1 from public.found_reports fr
      where fr.id = item_analyses.report_id
        and fr.user_id = (select auth.uid())
    )
  )
);
revoke insert, update, delete on public.item_analyses from anon, authenticated;

-- MATCHES: read only matches involving caller's reports, or admin
drop policy if exists "Users can read matches involving own reports" on public.matches;
create policy "Users can read matches involving own reports"
on public.matches
for select
to authenticated
using (
  public.current_app_role() = 'admin'
  or exists (
    select 1 from public.lost_reports lr
    where lr.id = matches.lost_report_id
      and lr.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.found_reports fr
    where fr.id = matches.found_report_id
      and fr.user_id = (select auth.uid())
  )
);
revoke insert, update, delete on public.matches from anon, authenticated;

-- CLAIMS: claimant or admin can read; mutations happen via backend API
drop policy if exists "Users can read own claims" on public.claims;
create policy "Users can read own claims"
on public.claims
for select
to authenticated
using (
  claimant_user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);
revoke insert, update, delete on public.claims from anon, authenticated;

-- VERIFICATION SESSIONS: zero direct browser access (contains private evaluation & answers)
revoke all on public.verification_sessions from anon, authenticated;

-- RECOVERIES: participants (claimant or finder) or admin can read; mutations via backend API
drop policy if exists "Participants can read own recoveries" on public.recoveries;
create policy "Participants can read own recoveries"
on public.recoveries
for select
to authenticated
using (
  public.current_app_role() = 'admin'
  or exists (
    select 1
    from public.claims c
    join public.matches m on m.id = c.match_id
    join public.found_reports fr on fr.id = m.found_report_id
    where c.id = recoveries.claim_id
      and (c.claimant_user_id = (select auth.uid()) or fr.user_id = (select auth.uid()))
  )
);
revoke insert, update, delete on public.recoveries from anon, authenticated;

-- NOTIFICATIONS: owner can read and mark read_at
drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications"
on public.notifications
for select
to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read"
on public.notifications
for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

revoke insert, update, delete on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- AUDIT LOGS: zero direct browser write; read only via admin backend (or admin policy)
revoke all on public.audit_logs from anon, authenticated;


-- =========================================================
-- FILE: 0010_storage_policies.sql
-- =========================================================
-- 0010_storage_policies.sql
-- Private storage bucket 'item-photos' and user-scoped path policies

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-photos',
  'item-photos',
  false,
  5242880,
  array[
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'image/bmp',
    'image/heic',
    'image/heif'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload item photos under own uid prefix" on storage.objects;
create policy "Users can upload item photos under own uid prefix"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and (storage.foldername(name))[2] in ('lost', 'found')
);

drop policy if exists "Users can read own uploaded item photos" on storage.objects;
create policy "Users can read own uploaded item photos"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'item-photos'
  and (
    (storage.foldername(name))[1] = (select auth.uid()::text)
    or public.current_app_role() = 'admin'
  )
);

drop policy if exists "Users can delete own unreferenced item photos" on storage.objects;
create policy "Users can delete own unreferenced item photos"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'item-photos'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
);


-- =========================================================
-- FILE: 0011_operational_tables.sql
-- =========================================================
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


-- =========================================================
-- FILE: 0012_expand_image_mime_types.sql
-- =========================================================
-- 0012_expand_image_mime_types.sql
-- Expand allowed image MIME types on private item-photos bucket (keeping SVG disallowed)

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/heic',
  'image/heif'
]
where id = 'item-photos';

