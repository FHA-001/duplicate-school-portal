-- =====================================================================
-- 012_finance_functions.sql
-- Purpose : parent payment submission, accountant review (creates receipt), fee summary.
-- Depends : 007, 009, 011
-- =====================================================================

create or replace function public.create_payment_submission(
  p_student uuid, p_term uuid, p_amount numeric, p_payment_date date,
  p_reference text, p_method text, p_bank_name text, p_proof_path text)
returns uuid language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_name text;
begin
  if public.app_role() is distinct from 'parent' then raise exception 'parents only' using errcode = '42501'; end if;
  if not public.is_parent_of(p_student) then raise exception 'This student is not linked to your account' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if p_payment_date is null or p_payment_date > current_date then raise exception 'Payment date cannot be in the future'; end if;
  if p_method is null or length(btrim(p_method)) = 0 then raise exception 'Payment method is required'; end if;
  if p_proof_path is not null and left(p_proof_path, 37) <> auth.uid()::text || '/' then
    raise exception 'Proof file must be uploaded to your own folder'; end if;
  if not exists (select 1 from public.terms where id = p_term) then raise exception 'term not found'; end if;
  insert into public.payment_submissions (student_id, parent_id, term_id, amount, payment_date, reference, method, bank_name, proof_path)
  values (p_student, auth.uid(), p_term, p_amount, p_payment_date, nullif(btrim(p_reference),''), btrim(p_method), nullif(btrim(p_bank_name),''), p_proof_path)
  returning id into v_id;
  select full_name into v_name from public.profiles where id = p_student;
  insert into public.notifications (recipient_id, type, title, body, link)
    select id, 'payment_submitted', 'New payment proof', 'Payment submitted for ' || v_name, '/accountant/payment-review'
    from public.profiles where role = 'accountant' and is_active;
  perform public.write_audit('create_payment_submission', 'payment_submissions', v_id::text);
  return v_id;
end $$;

create or replace function public.review_payment_submission(p_id uuid, p_approve boolean, p_remarks text default null)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare v_s public.payment_submissions; v_receipt text;
begin
  if public.app_role() is distinct from 'accountant' then raise exception 'accountants only' using errcode = '42501'; end if;
  select * into v_s from public.payment_submissions where id = p_id for update;
  if not found then raise exception 'submission not found'; end if;
  if v_s.status <> 'pending' then raise exception 'Submission already reviewed (%)', v_s.status; end if;
  if not p_approve and (p_remarks is null or length(btrim(p_remarks)) < 3) then
    raise exception 'A reason is required when rejecting a payment'; end if;

  if p_approve then
    v_receipt := 'RCP-' || to_char(now(),'YYYY') || '-' || lpad(nextval('public.receipt_number_seq')::text, 6, '0');
    insert into public.payments (submission_id, student_id, term_id, amount, receipt_number, received_on, recorded_by)
    values (v_s.id, v_s.student_id, v_s.term_id, v_s.amount, v_receipt, v_s.payment_date, auth.uid());
  end if;
  update public.payment_submissions
     set status = case when p_approve then 'approved'::public.payment_status else 'rejected'::public.payment_status end,
         accountant_remarks = nullif(btrim(p_remarks),''), reviewed_by = auth.uid(), reviewed_at = now()
   where id = p_id;
  if v_s.parent_id is not null then
    perform public.push_notification(v_s.parent_id, case when p_approve then 'payment_approved' else 'payment_rejected' end,
      case when p_approve then 'Payment approved' else 'Payment rejected' end,
      coalesce(nullif(btrim(p_remarks),''), case when p_approve then 'Receipt ' || v_receipt else 'Please contact the school.' end),
      '/parent/payment-history');
  end if;
  perform public.write_audit('review_payment_submission', 'payment_submissions', p_id::text, jsonb_build_object('approved', p_approve));
  return jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'receipt_number', v_receipt);
end $$;

-- Fees vs payments for a student in a term (defaults to current term)
create or replace function public.get_student_fee_summary(p_student uuid, p_term uuid default null)
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare v_term uuid; v_class uuid; v_fees numeric; v_paid numeric;
begin
  if coalesce(public.app_role() not in ('admin','accountant','parent','student'), true) or not public.can_view_student(p_student) then
    raise exception 'not allowed' using errcode = '42501'; end if;
  v_term := coalesce(p_term, (select id from public.terms where is_current limit 1));
  select class_id into v_class from public.students where id = p_student;
  select coalesce(sum(amount),0) into v_fees from public.fee_items
    where class_id = v_class and is_active and (term_id is null or term_id = v_term);
  select coalesce(sum(amount),0) into v_paid from public.payments where student_id = p_student and term_id = v_term;
  return jsonb_build_object('term_id', v_term, 'fees_total', v_fees, 'paid_total', v_paid, 'balance', v_fees - v_paid);
end $$;
