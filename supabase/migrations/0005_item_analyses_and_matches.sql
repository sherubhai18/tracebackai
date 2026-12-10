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
