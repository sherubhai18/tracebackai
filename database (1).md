# TRACEBACK AI --- Database Design & Supabase Schema

**Version:** 1.0\
**Database:** Supabase PostgreSQL\
**Storage:** Supabase Storage\
**Vector search:** pgvector (optional extension)\
**Related documents:** `TRACEBACK_AI_PRD_v1.0.docx`, `design.md`,
`architecture.md`

------------------------------------------------------------------------

## 1. Purpose

This document defines the database structure for TRACEBACK AI, an
AI-powered Lost & Found Recovery Platform.

It covers: - PostgreSQL entities and relationships. - Supabase Auth
integration. - Lost and found reports. - Private ownership clues. -
Gemini analysis results. - Candidate matches and scoring. - Claims and
verification sessions. - Recovery coordination. - Notifications and
audit history. - Storage conventions. - Row Level Security (RLS)
design. - Indexes, constraints and migration guidance.

The schema is designed for the hackathon MVP using a **modular
monolith**. It is a starting migration specification and must be tested
against the actual Supabase project before deployment.

## 2. Database principles

1.  Use UUID primary keys for application entities.
2.  Reference `auth.users(id)` for authenticated user identity.
3.  Keep public report attributes separate from private ownership clues.
4.  Keep AI output, deterministic match scores and human decisions
    distinguishable.
5.  Enforce valid workflow transitions in trusted backend code.
6.  Enable RLS on every table exposed through Supabase client access.
7.  Never expose service-role credentials or private verification
    evidence to the browser.
8.  Store image objects in private Supabase Storage buckets; store
    object paths in PostgreSQL.
9.  Use timestamps in `timestamptz` and store UTC.
10. Keep audit history append-only from normal application flows.

## 3. Entity relationship overview

``` mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : has
    PROFILES ||--o{ LOST_REPORTS : creates
    PROFILES ||--o{ FOUND_REPORTS : creates
    LOST_REPORTS ||--o{ PRIVATE_ITEM_CLUES : protects
    LOST_REPORTS ||--o{ ITEM_ANALYSES : analyzed
    FOUND_REPORTS ||--o{ ITEM_ANALYSES : analyzed
    LOST_REPORTS ||--o{ MATCHES : candidate
    FOUND_REPORTS ||--o{ MATCHES : candidate
    MATCHES ||--o{ CLAIMS : receives
    PROFILES ||--o{ CLAIMS : submits
    CLAIMS ||--o{ VERIFICATION_SESSIONS : has
    CLAIMS ||--o| RECOVERIES : may_create
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES ||--o{ AUDIT_LOGS : performs
```

### Relationship summary

-   One auth user has one profile.
-   One user can create many lost reports and found reports.
-   One lost report can have protected ownership clues.
-   One report can have multiple analysis attempts.
-   A match connects exactly one lost report and one found report.
-   A match can receive claims, subject to product policy.
-   A claim can have multiple verification sessions/attempts.
-   A successfully reviewed claim can create one recovery case.
-   A user can receive many notifications.
-   Audit records identify the actor where available.

## 4. Naming conventions

-   Tables: `snake_case`, plural.
-   Columns: `snake_case`.
-   Primary key: `id uuid`.
-   Foreign keys: `<entity>_id`.
-   Creation timestamp: `created_at`.
-   Modification timestamp: `updated_at`.
-   Status values: uppercase enum values in API/domain logic; database
    values below use lowercase for readability.
-   JSONB: only for variable provider outputs, explanations or event
    details---not core relationships.

## 5. Recommended tables

  -------------------------------------------------------------------------
  Table                     Purpose                 Sensitivity
  ------------------------- ----------------------- -----------------------
  `profiles`                User profile and role   Personal

  `lost_reports`            Lost item reports       Personal

  `found_reports`           Found item reports      Personal

  `private_item_clues`      Confidential owner-only Highly sensitive
                            facts                   

  `item_analyses`           Gemini extracted        Internal
                            attributes and          
                            processing status       

  `matches`                 Candidate pairs and     Internal / personal
                            scoring evidence        

  `claims`                  Ownership claim records Sensitive

  `verification_sessions`   Questions, answers and  Highly sensitive
                            evaluation              

  `recoveries`              Handover coordination   Sensitive

  `notifications`           User notifications      Personal

  `audit_logs`              Security and workflow   Internal
                            history                 
  -------------------------------------------------------------------------

------------------------------------------------------------------------

## 6. SQL schema

The SQL below is a proposed baseline migration. Review and run it in a
development Supabase project first. If your project already contains
tables or enums with these names, reconcile the migration rather than
blindly rerunning it.

### 6.1 Extensions and enums

``` sql
create extension if not exists pgcrypto;

-- Optional: enable only if you will store and query real image embeddings.
-- create extension if not exists vector;

create type public.app_role as enum ('user', 'admin');

create type public.report_status as enum (
  'active',
  'match_found',
  'claim_pending',
  'recovered',
  'closed',
  'suspended'
);

create type public.analysis_status as enum (
  'pending',
  'processing',
  'completed',
  'failed',
  'retry_required'
);

create type public.match_status as enum (
  'detected',
  'reviewing',
  'accepted',
  'rejected',
  'claim_in_progress',
  'closed'
);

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

create type public.verification_status as enum (
  'in_progress',
  'more_information_required',
  'review_required',
  'supported',
  'unsuccessful',
  'cancelled'
);

create type public.recovery_status as enum (
  'pending',
  'arranged',
  'handed_over',
  'recovered',
  'disputed',
  'closed',
  'cancelled'
);

create type public.notification_type as enum (
  'potential_match',
  'claim_update',
  'verification_update',
  'recovery_update',
  'account_security',
  'system'
);
```

### 6.2 Shared updated timestamp trigger

``` sql
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
```

### 6.3 Profiles

The profile ID must equal the Supabase Auth user ID.

``` sql
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'user',
  account_status text not null default 'active'
    check (account_status in ('active', 'restricted', 'disabled')),
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();
```

**Role security:** public signup must only create `user` profiles. Never
trust a role supplied by the browser. Admin provisioning must be
performed through a trusted server-side process or controlled database
operation.

Optional profile creation trigger:

``` sql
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
    coalesce(new.raw_user_meta_data ->> 'full_name', 'New User'),
    'user'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();
```

Do not copy a `role` value from user-editable metadata.

### 6.4 Lost reports

``` sql
create table public.lost_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  item_name text not null,
  category text not null,
  brand text,
  colour text,
  description text not null,
  last_seen_location text not null,
  last_seen_lat double precision,
  last_seen_lng double precision,
  last_seen_at timestamptz not null,
  image_path text not null,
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

create index lost_reports_user_id_idx on public.lost_reports(user_id);
create index lost_reports_status_idx on public.lost_reports(status);
create index lost_reports_category_idx on public.lost_reports(category);
create index lost_reports_created_at_idx on public.lost_reports(created_at desc);

create trigger lost_reports_set_updated_at
before update on public.lost_reports
for each row execute function public.set_updated_at();
```

### 6.5 Found reports

``` sql
create table public.found_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  item_name text,
  category text not null,
  brand text,
  colour text,
  description text not null,
  found_location text not null,
  found_lat double precision,
  found_lng double precision,
  found_at timestamptz not null,
  image_path text not null,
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

create index found_reports_user_id_idx on public.found_reports(user_id);
create index found_reports_status_idx on public.found_reports(status);
create index found_reports_category_idx on public.found_reports(category);
create index found_reports_created_at_idx on public.found_reports(created_at desc);

create trigger found_reports_set_updated_at
before update on public.found_reports
for each row execute function public.set_updated_at();
```

### 6.6 Private item clues

This table must never be directly readable by ordinary browser clients.

``` sql
create table public.private_item_clues (
  id uuid primary key default gen_random_uuid(),
  lost_report_id uuid not null unique
    references public.lost_reports(id) on delete cascade,
  clue_payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger private_item_clues_set_updated_at
before update on public.private_item_clues
for each row execute function public.set_updated_at();
```

Examples of clue payload keys: - `distinctive_marks` - `stickers` -
`accessories` - `private_description` - `proof_reference`

Do not put expected answers in the public lost report, match response or
browser payload. Consider encrypting especially sensitive clue fields at
the application layer if the product moves beyond a hackathon demo.

### 6.7 Item analyses

`report_type` identifies whether the analysed record is a lost or found
report. Because it can refer to either table, validate the reference in
backend code or use separate foreign-key columns if strict database
referential integrity is required.

``` sql
create table public.item_analyses (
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

create index item_analyses_report_idx
on public.item_analyses(report_type, report_id, created_at desc);
```

Avoid storing full provider prompts, private clues or unnecessary
personal data in `raw_response_metadata`.

### 6.8 Matches

``` sql
create table public.matches (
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

create index matches_lost_report_idx on public.matches(lost_report_id);
create index matches_found_report_idx on public.matches(found_report_id);
create index matches_status_score_idx on public.matches(status, score desc);

create trigger matches_set_updated_at
before update on public.matches
for each row execute function public.set_updated_at();
```

`score_breakdown` should contain the individual signals actually
calculated. Do not store invented or unavailable signal values.

### 6.9 Claims

``` sql
create table public.claims (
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

create index claims_match_idx on public.claims(match_id);
create index claims_claimant_idx on public.claims(claimant_user_id);
create index claims_status_idx on public.claims(status);

create trigger claims_set_updated_at
before update on public.claims
for each row execute function public.set_updated_at();
```

A backend rule should prevent the same user from opening duplicate
active claims against the same match.

### 6.10 Verification sessions

For a hackathon MVP, the JSONB fields may hold the session transcript.
Keep this table inaccessible to general clients; expose a sanitized view
or backend response to the claimant.

``` sql
create table public.verification_sessions (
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

create index verification_sessions_claim_idx
on public.verification_sessions(claim_id, created_at desc);

create index verification_sessions_status_idx
on public.verification_sessions(status);

create trigger verification_sessions_set_updated_at
before update on public.verification_sessions
for each row execute function public.set_updated_at();
```

Recommended separation for a more robust implementation: -
`verification_questions`: question text, order and session reference. -
`verification_answers`: claimant response, private evaluation and
timestamps. - Keep these tables backend-only or expose carefully
sanitized views.

Never send `evaluation` or expected clue values to the claimant's
browser unless explicitly transformed into a safe status message.

### 6.11 Recoveries

``` sql
create table public.recoveries (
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

create index recoveries_status_idx on public.recoveries(status);
create index recoveries_coordinator_idx on public.recoveries(coordinator_user_id);

create trigger recoveries_set_updated_at
before update on public.recoveries
for each row execute function public.set_updated_at();
```

Do not store unnecessary personal contact details in handover notes. Use
a protected, authorized coordination process.

### 6.12 Notifications

``` sql
create table public.notifications (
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

create index notifications_user_created_idx
on public.notifications(user_id, created_at desc);

create index notifications_unread_idx
on public.notifications(user_id, created_at desc)
where read_at is null;
```

Notification text must not reveal private clues, claimant answers or
another user's confidential details.

### 6.13 Audit logs

``` sql
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  request_id text,
  created_at timestamptz not null default now()
);

create index audit_logs_created_idx on public.audit_logs(created_at desc);
create index audit_logs_actor_idx on public.audit_logs(actor_user_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
```

Audit logs should be inserted by trusted backend operations. Do not
permit normal users to update or delete audit entries.

------------------------------------------------------------------------

## 7. Row Level Security (RLS)

Enable RLS on all application tables.

``` sql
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
```

### 7.1 Role helper

A helper can read the current user's profile role. Use a carefully
reviewed `SECURITY DEFINER` function with a fixed search path to avoid
recursive profile policies.

``` sql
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
```

### 7.2 Example profile policies

``` sql
create policy "Users can read own profile"
on public.profiles
for select
to authenticated
using (id = (select auth.uid()));

create policy "Users can update permitted own profile fields"
on public.profiles
for update
to authenticated
using (id = (select auth.uid()))
with check (
  id = (select auth.uid())
  and role = public.current_app_role()
);
```

Important: the profile update policy alone may not be sufficient to
protect every privileged field under all update paths. Prefer a
restricted profile update API or column-level grants so users can update
only allowed fields such as `full_name` and `avatar_path`. Role changes
must use a trusted admin provisioning process.

### 7.3 Example owner policies for reports

``` sql
create policy "Users can read own lost reports"
on public.lost_reports
for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.current_app_role() = 'admin'
);

create policy "Users can create own lost reports"
on public.lost_reports
for insert
to authenticated
with check (user_id = (select auth.uid()));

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
```

Create corresponding policies for `found_reports`.

For production, consider whether users should be allowed to update
status fields directly. A safer approach is to allow edits only to
selected descriptive columns through backend operations and keep status
transitions server-controlled.

### 7.4 Sensitive tables

For `private_item_clues`, `verification_sessions` and `audit_logs`, the
safest MVP default is **no direct browser-client policies**. Access
these through backend operations that verify identity, role and record
relationships.

Example: do not create a general policy allowing every admin or every
claimant to read all verification JSON. Build a backend response that
returns only the information appropriate to the current viewer.

### 7.5 RLS policy checklist

-   [ ] RLS enabled on every exposed table.
-   [ ] User A cannot read User B's private reports.
-   [ ] Users cannot change their own role.
-   [ ] No public access to private item clues.
-   [ ] Claimants cannot read expected verification answers.
-   [ ] Users cannot read another user's notifications.
-   [ ] Users cannot modify audit logs.
-   [ ] Admin routes check admin role server-side.
-   [ ] Storage object access is separately protected.
-   [ ] All policies are tested using real user JWTs, not only
    service-role credentials.

The SQL snippets above are examples of policy intent, not a complete
production-ready policy suite. Review every `SELECT`, `INSERT`, `UPDATE`
and `DELETE` path before enabling the application publicly.

------------------------------------------------------------------------

## 8. Supabase Storage design

Create a private bucket:

  Bucket          Visibility   Contents
  --------------- ------------ ---------------------------------
  `item-photos`   Private      Lost and found item photographs

Suggested object path:

``` text
item-photos/
  {user_id}/
    lost/{report_id}/{random_file_name}
    found/{report_id}/{random_file_name}
```

Storage rules: - Authenticated user may upload only under their own user
ID path. - User can read only images they own or are authorized to view
through the application. - Admin access is handled through authorized
backend access. - Use signed URLs with short expiry for permitted image
display. - Validate MIME type and file size in the backend. - Never
accept arbitrary bucket paths from the browser without ownership
validation.

------------------------------------------------------------------------

## 9. Matching score storage

The proposed initial weights are:

  Signal                     Weight
  ------------------------ --------
  Visual similarity             40%
  Description similarity        25%
  Item characteristics          15%
  Location proximity            10%
  Time proximity                10%

Formula:

\[ S = 0.40V + 0.25D + 0.15C + 0.10L + 0.10T \]

Example `score_breakdown`:

``` json
{
  "visual_similarity": {
    "available": false,
    "score": null,
    "method": "not_implemented"
  },
  "description_similarity": {
    "available": true,
    "score": 88
  },
  "item_characteristics": {
    "available": true,
    "score": 92
  },
  "location_proximity": {
    "available": true,
    "score": 70
  },
  "time_proximity": {
    "available": true,
    "score": 85
  }
}
```

The example deliberately marks visual similarity unavailable. Do not
substitute Gemini attribute extraction and describe it as
image-embedding similarity.

The backend must define how unavailable signals affect normalization. It
should not silently treat missing values as zero or as a perfect match.

------------------------------------------------------------------------

## 10. Optional pgvector extension

Use pgvector only when a compatible image embedding model is actually
configured.

Example setup (dimension must match the chosen embedding model):

``` sql
-- Enable only when a compatible embedding model is selected.
-- create extension if not exists vector;

-- Example only: 768 is illustrative, not a model recommendation.
-- create table public.image_embeddings (
--   id uuid primary key default gen_random_uuid(),
--   report_type text not null check (report_type in ('lost', 'found')),
--   report_id uuid not null,
--   embedding vector(768) not null,
--   model_name text not null,
--   created_at timestamptz not null default now(),
--   unique (report_type, report_id, model_name)
-- );
```

Before using this table: 1. Select an embedding model that supports the
intended image modality. 2. Confirm its vector dimensions and similarity
metric. 3. Generate embeddings server-side. 4. Store model name and
version. 5. Create an appropriate vector index for the chosen distance
operator and workload. 6. Test retrieval quality on representative
lost/found image pairs.

Do not generate vectors from Gemini text descriptions and call them
image embeddings unless the actual model and process support that claim.

------------------------------------------------------------------------

## 11. State transition rules

Database status columns describe current state. The backend must
validate every transition.

### Report lifecycle

``` text
active
  -> match_found
  -> claim_pending
  -> recovered
  -> closed
```

Additional administrative outcomes may include `suspended` or closure of
invalid reports.

### Match lifecycle

``` text
detected -> reviewing -> accepted
                     -> rejected
accepted -> claim_in_progress -> closed
```

### Claim lifecycle

``` text
submitted
  -> verification_pending
  -> review_required
  -> verification_supported
  -> recovery_in_progress
  -> completed
```

Alternative outcomes: `rejected`, `withdrawn`.

### Recovery lifecycle

``` text
pending -> arranged -> handed_over -> recovered -> closed
                   -> disputed -> review
```

Do not rely on frontend dropdowns to enforce these transitions. The
backend must check current state, actor permissions and required
evidence.

------------------------------------------------------------------------

## 12. Recommended migrations

Keep schema changes in versioned migration files:

``` text
supabase/
  migrations/
    0001_extensions_and_enums.sql
    0002_profiles.sql
    0003_reports.sql
    0004_private_item_clues.sql
    0005_item_analyses_and_matches.sql
    0006_claims_and_verification.sql
    0007_recoveries_notifications_audit.sql
    0008_indexes_and_triggers.sql
    0009_rls_policies.sql
    0010_storage_policies.sql
```

Migration practices: - Apply migrations to a development project
first. - Do not edit an already-applied migration in a shared
environment; create a new migration. - Keep SQL in Git. - Do not commit
credentials. - Test RLS with at least two normal users and one admin. -
Seed only synthetic demo data.

------------------------------------------------------------------------

## 13. Seed data guidance

Create synthetic test accounts through Supabase Auth or a controlled
setup process. Create an admin account separately; never seed an admin
role through public signup metadata.

Recommended demo records: - One user reports a silver laptop lost near a
library. - Another user reports a similar laptop found nearby. - One
unrelated found item acts as a negative match. - One claim has a
successful verification path. - One claim has conflicting answers and
requires review.

Mark demo records clearly in the UI or metadata. Do not use real
personal information.

------------------------------------------------------------------------

## 14. Database test plan

### Integrity tests

-   A report cannot reference a nonexistent profile.
-   A match cannot reference missing lost/found reports.
-   Duplicate lost/found pairs are rejected.
-   A claim cannot reference a nonexistent match.
-   A recovery cannot reference a nonexistent claim.
-   Coordinates must be within valid ranges.

### Authorization tests

-   User A cannot read User B's reports.
-   User A cannot read User B's private clues.
-   User A cannot read User B's verification answers.
-   User cannot update their role to `admin`.
-   User cannot read another user's notifications.
-   User cannot modify audit records.
-   Admin access is granted only to provisioned admins.

### Workflow tests

-   Duplicate claim creation is handled.
-   Invalid state transitions are rejected.
-   Repeated notification creation is idempotent where required.
-   Analysis failure does not delete a report.
-   Recovery completion records actor and timestamp.

### Storage tests

-   User cannot upload into another user's path.
-   Unauthorized user cannot read private images.
-   Expired signed URLs stop working.
-   Unsupported and oversized files are rejected.

------------------------------------------------------------------------

## 15. Hackathon minimum database scope

With a 1--2 hour build window, prioritize:

**P0 --- Required** - `profiles` - `lost_reports` - `found_reports` -
`private_item_clues` - `item_analyses` - `matches` - `claims` -
`verification_sessions` - `recoveries` - `notifications` - Basic RLS and
private Storage policies

**P1 --- Important** - `audit_logs` - Updated-at triggers - Useful
indexes - Realtime notification subscriptions - More complete test
coverage

**P2 --- Stretch** - `image_embeddings` with pgvector - More detailed
verification question/answer tables - Geospatial indexing - Advanced
analytics and reporting tables

Do not create unused tables solely to make the architecture look
sophisticated. Implement the smallest schema that supports the complete
report → match → claim → verification → recovery workflow.

------------------------------------------------------------------------

## 16. Definition of done

-   [ ] SQL migrations are committed.
-   [ ] Supabase Auth creates profiles safely.
-   [ ] USER and ADMIN roles are enforced server-side.
-   [ ] Lost and found reports persist correctly.
-   [ ] Images are stored in a private bucket.
-   [ ] Private ownership clues are inaccessible to browser clients.
-   [ ] Gemini analysis results are stored with status and metadata.
-   [ ] Matches have reproducible score breakdowns.
-   [ ] Claims and verification sessions are protected.
-   [ ] Recovery transitions are validated.
-   [ ] Notifications are scoped to their recipient.
-   [ ] Audit records are append-only through normal app operations.
-   [ ] RLS tests pass for multiple users and admin.
-   [ ] No service-role key or Gemini key is committed or exposed.

------------------------------------------------------------------------

**Database principle:** Keep public report information, private
ownership evidence, AI analysis and human decisions separate. The
database must preserve privacy, explainability and a trustworthy
recovery history.
