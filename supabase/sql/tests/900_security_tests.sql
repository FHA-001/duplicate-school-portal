-- =====================================================================
-- 900_security_tests.sql
-- Purpose : Automated security/permission tests. Creates TEMPORARY fake users and data,
--           impersonates each role, and ROLLS BACK everything at the end (nothing is kept).
-- Run     : after 001-016 (seed) in the SQL Editor. Expect: "ALL TESTS PASSED" and 0 FAIL lines.
-- Needs   : permission to insert into auth.users (SQL Editor / postgres role has it).
-- =====================================================================
begin;

create or replace function public._t_chk(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  if coalesce(p_ok,false) then raise notice 'PASS  %', p_name;
  else raise notice 'FAIL  %', p_name; perform set_config('t.fails', (coalesce(nullif(current_setting('t.fails', true),''),'0')::int + 1)::text, true); end if;
end $$;

do $$
declare
  a  uuid := '00000000-0000-0000-0000-0000000000a1';
  t1 uuid := '00000000-0000-0000-0000-0000000000b1';
  t2 uuid := '00000000-0000-0000-0000-0000000000b2';
  ac uuid := '00000000-0000-0000-0000-0000000000c1';
  p1 uuid := '00000000-0000-0000-0000-0000000000d1';
  p2 uuid := '00000000-0000-0000-0000-0000000000d2';
  s1 uuid := '00000000-0000-0000-0000-0000000000e1';
  s2 uuid := '00000000-0000-0000-0000-0000000000e2';
  s3 uuid := '00000000-0000-0000-0000-0000000000e3';
  lvl uuid; c1 uuid; c2 uuid; sub uuid; cs1 uuid; cs2 uuid; sess uuid; trm uuid;
  sheet uuid; r jsonb; n int; v boolean; comp record; entries jsonb; sub_id uuid;
begin
  perform set_config('t.fails','0',true);
  -- ---------- setup as superuser ----------
  insert into auth.users (id,email) select x, x::text||'@t.test' from unnest(array[a,t1,t2,ac,p1,p2,s1,s2,s3]) x;
  insert into public.profiles (id,role,full_name,must_change_password) values
    (a,'admin','Admin',false),(t1,'teacher','Teacher One',false),(t2,'teacher','Teacher Two',false),(ac,'accountant','Accountant',false),
    (p1,'parent','Parent One',false),(p2,'parent','Parent Two',false),
    (s1,'student','Student One',false),(s2,'student','Student Two',false),(s3,'student','Student Three',false);
  insert into public.admins(id) values (a); insert into public.teachers(id) values (t1),(t2); insert into public.accountants(id) values (ac);
  insert into public.parents(id) values (p1),(p2);
  select id into lvl from public.levels where code='jss';
  insert into public.classes(level_id,name,class_teacher_id) values (lvl,'T-JSS1A',t1) returning id into c1;
  insert into public.classes(level_id,name) values (lvl,'T-JSS1B') returning id into c2;
  insert into public.subjects(name,code) values ('TMath','T-MTH') returning id into sub;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c1,sub,t1) returning id into cs1;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c2,sub,t2) returning id into cs2;
  insert into public.academic_sessions(name,start_date,end_date,is_current) values ('T-2026/2027','2026-09-01','2027-07-31',true) returning id into sess;
  insert into public.terms(session_id,name,term_no,is_current) values (sess,'First Term',1,true) returning id into trm;
  insert into public.students(id,admission_number,class_id) values (s1,'T-1',c1),(s2,'T-2',c1),(s3,'T-3',c2);
  insert into public.parent_students(parent_id,student_id) values (p1,s1),(p2,s3);
  insert into public.fee_items(class_id,name,amount) values (c1,'Tuition',50000);

  -- ---------- 1. anonymous ----------
  execute 'set local role anon';
  v := false; begin perform 1 from public.profiles limit 1; exception when others then v := true; end;
  perform public._t_chk('anon cannot read profiles', v);
  v := false; begin perform 1 from public.school_settings limit 1; exception when others then v := true; end;
  perform public._t_chk('anon cannot read school_settings table', v);
  v := false; begin perform public.get_my_identity(); exception when others then v := true; end;
  perform public._t_chk('anon cannot call get_my_identity', v);
  perform public._t_chk('anon CAN read public branding', (public.get_public_branding()->>'school_name') is not null);
  v := false; begin perform public.bootstrap_first_admin(a,'x','x'); exception when others then v := true; end;
  perform public._t_chk('anon cannot call bootstrap_first_admin', v);
  execute 'reset role';

  -- ---------- 2. teacher visibility ----------
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.students;
  perform public._t_chk('teacher1 sees only own class students (2)', n = 2);
  select count(*) into n from public.profiles where id = s3;
  perform public._t_chk('teacher1 cannot see other-class student profile', n = 0);

  -- ---------- 3. sheet creation/ownership ----------
  v := false; begin perform public.get_or_create_result_sheet(cs2, trm); exception when others then v := true; end;
  perform public._t_chk('teacher1 cannot create sheet for teacher2 class', v);
  sheet := public.get_or_create_result_sheet(cs1, trm);
  perform public._t_chk('teacher1 creates own sheet', sheet is not null);

  -- ---------- 4. scores ----------
  select jsonb_agg(jsonb_build_object('student_id', st, 'component_id', ac2.id, 'score', 5, 'is_exempt', false)) into entries
    from unnest(array[s1,s2]) st cross join public.assessment_components ac2 join public.levels l on l.id = ac2.level_id and l.code='jss' where ac2.code <> 'exam';
  perform public.save_scores(sheet, entries);
  v := false; begin perform public.save_scores(sheet, jsonb_build_array(jsonb_build_object('student_id', s1, 'component_id',
        (select id from public.assessment_components where level_id=lvl and code='test_1'), 'score', 99))); exception when others then v := true; end;
  perform public._t_chk('score above component max is rejected', v);
  v := false; begin perform public.save_scores(sheet, jsonb_build_array(jsonb_build_object('student_id', s3, 'component_id',
        (select id from public.assessment_components where level_id=lvl and code='test_1'), 'score', 5))); exception when others then v := true; end;
  perform public._t_chk('cannot score a student outside the class', v);
  r := public.submit_sheet(sheet);
  perform public._t_chk('submit with missing exam scores is refused', (r->>'ok')::boolean = false and (r->>'missing_count')::int = 2);
  perform public.save_scores(sheet, (select jsonb_agg(jsonb_build_object('student_id', st, 'component_id',
        (select id from public.assessment_components where level_id=lvl and code='exam'), 'score', 30)) from unnest(array[s1,s2]) st));
  v := false; begin perform public.approve_sheet(sheet); exception when others then v := true; end;
  perform public._t_chk('teacher cannot approve (even before submit)', v);
  r := public.submit_sheet(sheet);
  perform public._t_chk('complete sheet submits', (r->>'ok')::boolean);
  v := false; begin perform public.save_scores(sheet, entries); exception when others then v := true; end;
  perform public._t_chk('teacher cannot edit after submit', v);
  v := false; begin perform public.approve_sheet(sheet); exception when others then v := true; end;
  perform public._t_chk('teacher cannot approve own sheet', v);

  -- ---------- 5. privilege escalation ----------
  v := false; begin update public.profiles set role = 'admin' where id = t1; exception when others then v := true; end;
  perform public._t_chk('teacher cannot change own role', v);
  v := false; begin update public.profiles set is_active = true where id = t1; exception when others then v := true; end;
  perform public._t_chk('teacher cannot touch is_active', v);
  v := false; begin insert into public.admins(id) values (t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot insert into admins', v);
  v := false; begin update public.result_sheets set status = 'published' where id = sheet; exception when others then v := true; end;
  perform public._t_chk('teacher cannot update result_sheets directly', v);
  v := false; begin update public.score_entries set score = 1 where sheet_id = sheet; exception when others then v := true; end;
  perform public._t_chk('teacher cannot update score_entries directly', v);
  update public.profiles set phone = '0800' where id = s1;  -- other user's row: must affect 0 rows
  execute 'reset role';
  perform public._t_chk('teacher cannot edit another profile (no effect)', (select phone from public.profiles where id = s1) is null);

  -- ---------- 6. admin review ----------
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.reject_sheet(sheet, ''); exception when others then v := true; end;
  perform public._t_chk('reject requires a reason', v);
  perform public.reject_sheet(sheet, 'Exam scores look wrong');
  perform public._t_chk('admin rejected with reason', (select status from public.result_sheets where id = sheet) = 'rejected');
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  perform public.save_scores(sheet, jsonb_build_array(jsonb_build_object('student_id', s1, 'component_id',
        (select id from public.assessment_components where level_id=lvl and code='exam'), 'score', 35)));
  r := public.submit_sheet(sheet);
  perform public._t_chk('teacher corrected and resubmitted', (r->>'ok')::boolean and (select resubmission_count from public.result_sheets where id=sheet)=1);
  execute 'reset role';

  -- before approval/publication students & parents see nothing
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('student sees no unpublished scores', n = 0);
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  perform public.approve_sheet(sheet);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('student sees nothing when only APPROVED', n = 0);
  execute 'reset role';

  -- admin: structure frozen while approved; publish
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.save_assessment_structure(lvl, '[{"code":"a","name":"A","max_score":60},{"code":"b","name":"B","max_score":30}]'::jsonb); exception when others then v := true; end;
  perform public._t_chk('assessment structure must total 100', v);
  v := false; begin perform public.save_assessment_structure(lvl, '[{"code":"a","name":"A","max_score":50},{"code":"b","name":"B","max_score":50}]'::jsonb); exception when others then v := true; end;
  perform public._t_chk('assessment structure frozen once approved', v);
  r := public.publish_class_results(c1, trm);
  perform public._t_chk('admin published approved sheet', (r->>'published')::int = 1);
  select count(*) into n from public.audit_log; perform public._t_chk('admin can read audit log', n >= 3);
  execute 'reset role';

  -- ---------- 7. published visibility ----------
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('student sees own published scores only (5)', n = 5);
  select count(*) into n from public.score_entries where student_id = s2; perform public._t_chk('student cannot see classmate scores', n = 0);
  select count(*) into n from public.students; perform public._t_chk('student sees only self in students', n = 1);
  select count(*) into n from public.profiles; perform public._t_chk('student sees self + own teacher profiles (2)', n = 2);
  select count(*) into n from public.result_totals; perform public._t_chk('result_totals respects RLS for student (1 row)', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('parent1 sees linked child published scores (5)', n = 5);
  select count(*) into n from public.students; perform public._t_chk('parent1 sees only linked child', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('parent2 sees none of parent1 child scores', n = 0);
  v := false; begin perform public.get_student_fee_summary(s1); exception when others then v := true; end;
  perform public._t_chk('parent2 cannot read other child fee summary', v);
  execute 'reset role';

  -- ---------- 8. accountant ----------
  perform set_config('request.jwt.claim.sub', ac::text, true); perform set_config('request.jwt.claims', json_build_object('sub',ac)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('accountant sees no scores', n = 0);
  select count(*) into n from public.result_sheets; perform public._t_chk('accountant sees no result sheets', n = 0);
  v := false; begin perform public.reopen_sheet(sheet, 'not allowed test'); exception when others then v := true; end;
  perform public._t_chk('accountant cannot reopen results', v);
  execute 'reset role';

  -- ---------- 9. payments ----------
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.create_payment_submission(s3, trm, 1000, current_date, 'r', 'transfer', 'b', null); exception when others then v := true; end;
  perform public._t_chk('parent cannot pay for unlinked student', v);
  v := false; begin perform public.create_payment_submission(s1, trm, 1000, current_date, 'r', 'transfer', 'b', p2::text||'/x.png'); exception when others then v := true; end;
  perform public._t_chk('parent cannot reference another parent proof folder', v);
  sub_id := public.create_payment_submission(s1, trm, 20000, current_date, 'ref1', 'transfer', 'Bank', p1::text||'/proof.png');
  perform public._t_chk('parent submits payment for own child', sub_id is not null);
  v := false; begin perform public.review_payment_submission(sub_id, true, null); exception when others then v := true; end;
  perform public._t_chk('parent cannot review payments', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.payment_submissions; perform public._t_chk('other parent cannot see submission', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.review_payment_submission(sub_id, true, null); exception when others then v := true; end;
  perform public._t_chk('admin cannot approve payments (read-only)', v);
  select count(*) into n from public.payment_submissions; perform public._t_chk('admin can read submissions', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', ac::text, true); perform set_config('request.jwt.claims', json_build_object('sub',ac)::text, true);
  execute 'set local role authenticated';
  r := public.review_payment_submission(sub_id, true, null);
  perform public._t_chk('accountant approves and gets receipt', (r->>'receipt_number') like 'RCP-%');
  v := false; begin perform public.review_payment_submission(sub_id, false, 'x y z'); exception when others then v := true; end;
  perform public._t_chk('cannot review twice', v);
  r := public.get_student_fee_summary(s1);
  perform public._t_chk('fee summary balance = 30000', (r->>'balance')::numeric = 30000);
  execute 'reset role';

  -- ---------- 10. reopen + inactive ----------
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  perform public.reopen_sheet(sheet, 'Correction requested by principal');
  perform public._t_chk('admin reopened published sheet', (select status from public.result_sheets where id = sheet) = 'reopened');
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('student loses sight after reopen', n = 0);
  execute 'reset role';
  update public.profiles set is_active = false where id = t1;
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.students; perform public._t_chk('deactivated teacher sees nothing', n = 0);
  v := false; begin perform public.save_scores(sheet, entries); exception when others then v := true; end;
  perform public._t_chk('deactivated teacher cannot save scores', v);
  select count(*) into n from public.audit_log; perform public._t_chk('teacher cannot read audit log', n = 0);
  execute 'reset role';

  update public.profiles set is_active = false where id = p1;
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.create_payment_submission(s1, trm, 1000, current_date, 'r', 'transfer', 'b', null); exception when others then v := true; end;
  perform public._t_chk('deactivated parent cannot submit payment', v);
  execute 'reset role';

  raise notice '---- % FAIL(s) ----', current_setting('t.fails');
  if current_setting('t.fails')::int > 0 then raise exception 'SOME TESTS FAILED'; end if;
  raise notice 'ALL TESTS PASSED';
end $$;

rollback;
