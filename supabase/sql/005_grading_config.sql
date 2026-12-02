-- =====================================================================
-- 005_grading_config.sql
-- Purpose : Editable grade bands and per-level assessment structure.
--           Component max scores per level must total 100 (enforced by RPC in 011).
-- Depends : 003
-- =====================================================================

create table if not exists public.grading_bands (
  id        uuid primary key default gen_random_uuid(),
  min_score numeric(5,2) not null unique check (min_score between 0 and 100),
  letter    text not null,
  remark    text not null
);

create table if not exists public.assessment_components (
  id         uuid primary key default gen_random_uuid(),
  level_id   uuid not null references public.levels(id) on delete cascade,
  code       text not null check (code ~ '^[a-z0-9_]+$'),
  name       text not null,
  max_score  numeric(5,2) not null check (max_score > 0 and max_score <= 100),
  sort_order int not null default 0,
  unique (level_id, code)
);
create index if not exists assessment_components_level_idx on public.assessment_components(level_id);
