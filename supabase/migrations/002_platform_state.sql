-- TGMSC & CCC Cybersecurity Labs — Supabase Persistent State & Schema Sync
-- Run this script in your Supabase Dashboard SQL Editor:
-- https://supabase.com/dashboard/project/ohydnepblnjcuinhoxjb/sql/new

create table if not exists public.platform_state (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- Keep strict RLS enabled with no public/anon policies so answer keys, password hashes,
-- and student phone numbers can only be accessed via the server-side service_role key.
alter table public.platform_state enable row level security;

revoke all on table public.platform_state from anon, authenticated;

-- Sync optional normalized relational columns if 001_initial_schema.sql was previously applied
do $$
begin
  if to_regclass('public.profiles') is not null then
    alter table public.profiles add column if not exists phone_number text not null default '';
    alter table public.profiles add column if not exists completed_lab_keys text[] not null default '{}';
    alter table public.profiles add column if not exists password_hash text;
  end if;

  if to_regclass('public.challenges') is not null then
    alter table public.challenges add column if not exists solution_guide text not null default '';
  end if;

  if to_regclass('public.investigation_cases') is not null then
    alter table public.investigation_cases add column if not exists solving_guide text[] not null default '{}';
    alter table public.investigation_cases add column if not exists recommended_lab text;
    alter table public.investigation_cases add column if not exists answer_explanations jsonb not null default '{}';
  end if;
end $$;
