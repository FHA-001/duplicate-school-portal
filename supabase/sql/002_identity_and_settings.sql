-- =====================================================================
-- 002_identity_and_settings.sql
-- Purpose : profiles (one per auth user, holds ROLE), staff/parent extension tables,
--           school_settings (single row: name, logo, login background, contact details).
-- Depends : 001
-- =====================================================================

create table if not exists public.profiles (
  id                   uuid primary key references auth.users(id) on delete cascade,
  role                 public.user_role not null,
  full_name            text not null check (length(btrim(full_name)) > 0),
  username             text,
  email                text,
  phone                text,
  is_active            boolean not null default true,
  must_change_password boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index if not exists profiles_username_uq on public.profiles (lower(username)) where username is not null;
create index if not exists profiles_role_idx on public.profiles (role);
drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- Extension tables: id = profiles.id
create table if not exists public.admins (
  id    uuid primary key references public.profiles(id) on delete cascade,
  title text
);
create table if not exists public.teachers (
  id       uuid primary key references public.profiles(id) on delete cascade,
  staff_no text unique
);
create table if not exists public.accountants (
  id       uuid primary key references public.profiles(id) on delete cascade,
  staff_no text unique
);
create table if not exists public.parents (
  id         uuid primary key references public.profiles(id) on delete cascade,
  address    text,
  occupation text
);

-- Single-row school configuration (editable by admin in Settings)
create table if not exists public.school_settings (
  id                    boolean primary key default true check (id),
  school_name           text not null default 'Your School Name',
  short_name            text not null default 'School',
  motto                 text default 'Excellence in Education',
  address               text default '1 School Road, City, State',
  phone                 text default '+234 000 000 0000',
  email                 text default 'info@school.example',
  website               text default 'www.school.example',
  principal_name        text default 'The Principal',
  logo_path             text,            -- object path in storage bucket 'branding'
  login_background_path text,            -- object path in storage bucket 'branding'
  updated_at            timestamptz not null default now()
);
drop trigger if exists trg_school_settings_updated on public.school_settings;
create trigger trg_school_settings_updated before update on public.school_settings
  for each row execute function public.set_updated_at();
insert into public.school_settings (id) values (true) on conflict (id) do nothing;
