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
