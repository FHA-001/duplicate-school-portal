-- =====================================================================
-- 904_promotion_tests.sql : promotion + history. Rolls back; expect ALL TESTS PASSED.
-- =====================================================================
begin;
create or replace function public._t_chk(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  if coalesce(p_ok,false) then raise notice 'PASS  %', p_name;
  else raise notice 'FAIL  %', p_name; perform set_config('t.fails', (coalesce(nullif(current_setting('t.fails', true),''),'0')::int + 1)::text, true); end if;
end $$;
do $$
declare
  a  uuid := '00000000-0000-0000-0000-0000000000a1'; t1 uuid := '00000000-0000-0000-0000-0000000000b1'; p1 uuid := '00000000-0000-0000-0000-0000000000d1'; p2 uuid := '00000000-0000-0000-0000-0000000000d2';
  s1 uuid := '00000000-0000-0000-0000-0000000000e1'; s2 uuid := '00000000-0000-0000-0000-0000000000e2'; s3 uuid := '00000000-0000-0000-0000-0000000000e3'; s4 uuid := '00000000-0000-0000-0000-0000000000e4';
  lvl uuid; c1 uuid; c2 uuid; c3 uuid; c4 uuid; sub uuid; cs1 uuid; sess uuid; trm uuid; sh1 uuid; comp uuid; r jsonb; n int; v boolean;
begin
  perform set_config('t.fails','0',true);
  insert into auth.users (id,email) select x, x::text||'@t.test' from unnest(array[a,t1,p1,p2,s1,s2,s3,s4]) x;
  insert into public.profiles (id,role,full_name,must_change_password) values (a,'admin','Admin',false),(t1,'teacher','T1',false),(p1,'parent','P1',false),(p2,'parent','P2',false),
    (s1,'student','S1',false),(s2,'student','S2',false),(s3,'student','S3',false),(s4,'student','S4',false);
  insert into public.admins(id) values (a); insert into public.teachers(id) values (t1); insert into public.parents(id) values (p1),(p2);
  select id into lvl from public.levels where code='jss';
  insert into public.classes(level_id,name) values (lvl,'P-1') returning id into c1;
  insert into public.classes(level_id,name) values (lvl,'P-2') returning id into c2;
  insert into public.classes(level_id,name) values (lvl,'P-3') returning id into c3;
  insert into public.classes(level_id,name,is_active) values (lvl,'P-OLD',false) returning id into c4;
  insert into public.subjects(name,code) values ('PMath','P-MTH') returning id into sub;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c1,sub,t1) returning id into cs1;
  insert into public.academic_sessions(name,start_date,end_date,is_current) values ('P-2026','2026-09-01','2027-07-31',true) returning id into sess;
  insert into public.terms(session_id,name,term_no,is_current) values (sess,'First Term',1,true) returning id into trm;
  insert into public.students(id,admission_number,class_id) values (s1,'P-1',c1),(s2,'P-2',c1),(s3,'P-3',c2),(s4,'P-4',c1);
  insert into public.parent_students(parent_id,student_id) values (p1,s1),(p2,s3);
  -- published results in C1 for s1, s2, s4
  insert into public.result_sheets(class_subject_id,term_id,status) values (cs1,trm,'published') returning id into sh1;
  select id into comp from public.assessment_components where level_id=lvl and code='exam';
  insert into public.score_entries(sheet_id,student_id,component_id,score) values (sh1,s1,comp,38),(sh1,s2,comp,30),(sh1,s4,comp,20);

  -- permissions
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.promote_students(jsonb_build_array(jsonb_build_object('from', c1, 'to', c2))); exception when others then v := true; end;
  perform public._t_chk('teacher cannot promote', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.promote_students(jsonb_build_array(jsonb_build_object('from', c1, 'to', c2))); exception when others then v := true; end;
  perform public._t_chk('student cannot promote', v);
  execute 'reset role';

  -- validation (as admin)
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.promote_students(jsonb_build_array(jsonb_build_object('from', c1, 'to', c1))); exception when others then v := true; end;
  perform public._t_chk('cannot move a class into itself', v);
  v := false; begin perform public.promote_students(jsonb_build_array(jsonb_build_object('from', c1, 'to', c4))); exception when others then v := true; end;
  perform public._t_chk('cannot move into an archived class', v);
  v := false; begin perform public.promote_students(jsonb_build_array(jsonb_build_object('from', c1, 'to', c2), jsonb_build_object('from', c1, 'to', c3))); exception when others then v := true; end;
  perform public._t_chk('a class cannot appear twice', v);
  v := false; begin perform public.promote_students('[]'::jsonb); exception when others then v := true; end;
  perform public._t_chk('empty list refused', v);

  -- chain move in ONE step: C2 -> C3 and C1 -> C2, s4 repeats
  r := public.promote_students(jsonb_build_array(jsonb_build_object('from', c2, 'to', c3), jsonb_build_object('from', c1, 'to', c2)), array[s4]);
  perform public._t_chk('summary: 3 moved, 1 kept back', (r->>'moved')::int = 3 and (r->>'kept_back')::int = 1);
  execute 'reset role';
  select count(*) into n from public.students where id in (s1,s2) and class_id = c2; perform public._t_chk('C1 students are now in C2', n = 2);
  perform public._t_chk('C2 student moved to C3 (not double-moved)', (select class_id from public.students where id = s3) = c3);
  perform public._t_chk('repeating student stays in C1', (select class_id from public.students where id = s4) = c1);
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  r := public.promote_students(jsonb_build_array(jsonb_build_object('from', c3, 'graduate', true)));
  execute 'reset role';
  perform public._t_chk('graduation marks status', (select lifecycle_status from public.students where id = s3) = 'graduated' and (r->>'graduated')::int = 1);

  -- history stays visible after promotion
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('promoted student still sees own old published scores', n = 1);
  select count(*) into n from public.result_sheets; perform public._t_chk('promoted student still sees the old sheet', n = 1);
  r := public.get_class_position(s1, trm);
  perform public._t_chk('position still computed in the old class (1st of 3)', (r->>'position')::int = 1 and (r->>'class_size')::int = 3);
  v := false; begin perform public.get_class_position(s2, trm); exception when others then v := true; end;
  perform public._t_chk('still cannot ask for a classmate''s position', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.score_entries; perform public._t_chk('parent still sees promoted child''s old scores', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.result_sheets; perform public._t_chk('unrelated parent sees no sheets', n = 0);
  select count(*) into n from public.score_entries; perform public._t_chk('unrelated parent sees no scores', n = 0);
  execute 'reset role';
  select count(*) into n from public.audit_log where action = 'promote_students'; perform public._t_chk('promotions are audited (2)', n = 2);

  raise notice '---- % FAIL(s) ----', current_setting('t.fails');
  if current_setting('t.fails')::int > 0 then raise exception 'SOME TESTS FAILED'; end if;
  raise notice 'ALL TESTS PASSED';
end $$;
rollback;
