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
