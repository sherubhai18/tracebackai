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
