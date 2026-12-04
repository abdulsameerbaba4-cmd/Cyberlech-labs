-- TGMSC & CCC Cybersecurity Labs — Phase 1 Exportable PostgreSQL / Supabase Schema
-- Run this migration in your Supabase SQL Editor when connecting a live PostgreSQL database.

create extension if not exists "pgcrypto";

create type user_role as enum ('super_admin', 'admin', 'instructor', 'student');
create type difficulty_level as enum ('Beginner', 'Intermediate', 'Advanced');
create type submission_status as enum ('pending_review', 'graded', 'passed', 'incorrect');

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  name text not null,
  email text not null unique,
  role user_role not null default 'student',
  status text not null default 'active',
  is_demo boolean not null default false,
  bio text not null default '',
  organization text not null default 'TGMSC & CCC Cohort',
  total_score integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.learning_tracks (
  id text primary key,
  slug text not null unique,
  sort_order integer not null,
  title text not null,
  short_title text not null,
  summary text not null,
  focus_areas text[] not null default '{}',
  estimated_hours integer not null default 20
);

create table if not exists public.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cohort_code text not null unique,
  track_id text references public.learning_tracks(id) on delete set null,
  instructor_id uuid references public.profiles(id) on delete set null,
  start_date date not null,
  end_date date not null,
  status text not null default 'active',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.batch_enrollments (
  batch_id uuid references public.batches(id) on delete cascade,
  student_id uuid references public.profiles(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (batch_id, student_id)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  track_id text not null references public.learning_tracks(id) on delete cascade,
  title text not null,
  description text not null,
  difficulty difficulty_level not null default 'Beginner',
  estimated_hours integer not null default 6,
  instructor_id uuid references public.profiles(id) on delete set null,
  published boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  sort_order integer not null default 1,
  summary text not null default ''
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  module_id uuid not null references public.course_modules(id) on delete cascade,
  title text not null,
  sort_order integer not null default 1,
  duration_minutes integer not null default 20,
  content text not null,
  key_takeaways text[] not null default '{}',
  is_demo boolean not null default false
);

create table if not exists public.lesson_completions (
  user_id uuid references public.profiles(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  track_id text not null references public.learning_tracks(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null,
  category text not null,
  difficulty difficulty_level not null default 'Beginner',
  points integer not null default 100,
  prompt text not null,
  flag_format text not null,
  answer_hash text not null,
  hints text[] not null default '{}',
  is_demo boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.investigation_cases (
  id uuid primary key default gen_random_uuid(),
  track_id text not null references public.learning_tracks(id) on delete cascade,
  title text not null,
  case_code text not null unique,
  difficulty difficulty_level not null default 'Intermediate',
  estimated_minutes integer not null default 45,
  max_score integer not null default 100,
  background text not null,
  learning_objectives text[] not null default '{}',
  evidence jsonb not null default '[]',
  questions jsonb not null default '[]',
  answer_key jsonb not null default '{}',
  progressive_hints text[] not null default '{}',
  is_demo boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('challenge', 'case')),
  target_id uuid not null,
  answer_payload jsonb not null default '{}',
  report_text text not null default '',
  hints_used integer not null default 0,
  score_awarded integer not null default 0,
  max_score integer not null default 100,
  status submission_status not null default 'pending_review',
  feedback text not null default '',
  evaluated_by uuid references public.profiles(id) on delete set null,
  submitted_at timestamptz not null default now(),
  evaluated_at timestamptz
);

create table if not exists public.lab_templates (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null,
  os_family text not null,
  default_duration_minutes integer not null default 45,
  description text not null,
  preinstalled_tools text[] not null default '{}',
  enabled boolean not null default true,
  is_demo boolean not null default false
);

create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_title text not null,
  course_title text not null,
  issued_at timestamptz not null default now(),
  verification_code text not null unique,
  is_demo boolean not null default false
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  category text not null default 'curriculum',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security (configure policies for production Supabase auth)
alter table public.profiles enable row level security;
alter table public.submissions enable row level security;
alter table public.notifications enable row level security;
alter table public.certificates enable row level security;
alter table public.audit_logs enable row level security;
