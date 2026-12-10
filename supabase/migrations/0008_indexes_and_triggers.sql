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
