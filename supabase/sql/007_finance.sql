-- =====================================================================
-- 007_finance.sql
-- Purpose : fee items, school bank accounts, payment submissions (parent proof), payments ledger.
-- Depends : 002, 003, 004
-- =====================================================================

create table if not exists public.fee_items (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes(id) on delete cascade,
  term_id    uuid references public.terms(id) on delete set null,   -- null = applies every term
  name       text not null,
  amount     numeric(12,2) not null check (amount >= 0),
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists fee_items_class_idx on public.fee_items(class_id);

create table if not exists public.payment_accounts (
  id             uuid primary key default gen_random_uuid(),
  bank_name      text not null,
  account_name   text not null,
  account_number text not null,
  is_active      boolean not null default true
);

create table if not exists public.payment_submissions (
  id                 uuid primary key default gen_random_uuid(),
  student_id         uuid not null references public.students(id) on delete restrict,
  parent_id          uuid references public.parents(id) on delete set null,   -- history survives parent deletion
  term_id            uuid not null references public.terms(id) on delete restrict,
  amount             numeric(12,2) not null check (amount > 0),
  payment_date       date not null,
  reference          text,
  method             text not null,
  bank_name          text,
  proof_path         text,                       -- object path in private bucket 'payment-proofs'
  status             public.payment_status not null default 'pending',
  accountant_remarks text,
  reviewed_by        uuid references public.profiles(id),
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists ps_student_idx on public.payment_submissions(student_id);
create index if not exists ps_parent_idx  on public.payment_submissions(parent_id);
create index if not exists ps_status_idx  on public.payment_submissions(status, created_at desc);
drop trigger if exists trg_ps_updated on public.payment_submissions;
create trigger trg_ps_updated before update on public.payment_submissions for each row execute function public.set_updated_at();

create sequence if not exists public.receipt_number_seq start 1;
create table if not exists public.payments (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid unique references public.payment_submissions(id) on delete restrict,
  student_id     uuid not null references public.students(id) on delete restrict,
  term_id        uuid not null references public.terms(id)    on delete restrict,
  amount         numeric(12,2) not null check (amount > 0),
  receipt_number text not null unique,
  received_on    date not null,
  recorded_by    uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);
create index if not exists payments_student_idx on public.payments(student_id, term_id);
