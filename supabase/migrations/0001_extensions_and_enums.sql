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
