-- =====================================================================
-- 903_report_card_tests.sql : class position, remarks, presets, colour rules. Rolls back; expect ALL TESTS PASSED.
-- =====================================================================
begin;
create or replace function public._t_chk(p_name text, p_ok boolean) returns void language plpgsql as $$
begin
  if coalesce(p_ok,false) then raise notice 'PASS  %', p_name;
  else raise notice 'FAIL  %', p_name; perform set_config('t.fails', (coalesce(nullif(current_setting('t.fails', true),''),'0')::int + 1)::text, true); end if;
end $$;
do $$
declare
  a  uuid := '00000000-0000-0000-0000-0000000000a1'; t1 uuid := '00000000-0000-0000-0000-0000000000b1'; t2 uuid := '00000000-0000-0000-0000-0000000000b2';
  ac uuid := '00000000-0000-0000-0000-0000000000c1'; p1 uuid := '00000000-0000-0000-0000-0000000000d1'; p2 uuid := '00000000-0000-0000-0000-0000000000d2';
  s1 uuid := '00000000-0000-0000-0000-0000000000e1'; s2 uuid := '00000000-0000-0000-0000-0000000000e2'; s3 uuid := '00000000-0000-0000-0000-0000000000e3'; s4 uuid := '00000000-0000-0000-0000-0000000000e4';
  lvl uuid; c1 uuid; c2 uuid; sub1 uuid; sub2 uuid; cs1 uuid; cs2 uuid; sess uuid; trm uuid; sh1 uuid; sh2 uuid; comp uuid; r jsonb; n int; v boolean;
begin
  perform set_config('t.fails','0',true);
  insert into auth.users (id,email) select x, x::text||'@t.test' from unnest(array[a,t1,t2,ac,p1,p2,s1,s2,s3,s4]) x;
  insert into public.profiles (id,role,full_name,must_change_password) values
    (a,'admin','Admin',false),(t1,'teacher','T1',false),(t2,'teacher','T2',false),(ac,'accountant','Acc',false),(p1,'parent','P1',false),(p2,'parent','P2',false),
    (s1,'student','S1',false),(s2,'student','S2',false),(s3,'student','S3',false),(s4,'student','S4',false);
  insert into public.admins(id) values (a); insert into public.teachers(id) values (t1),(t2); insert into public.accountants(id) values (ac); insert into public.parents(id) values (p1),(p2);
  select id into lvl from public.levels where code='jss';
  insert into public.classes(level_id,name,class_teacher_id) values (lvl,'R-A',t1) returning id into c1;
  insert into public.classes(level_id,name,class_teacher_id) values (lvl,'R-B',t2) returning id into c2;
  insert into public.subjects(name,code) values ('RMath','R-MTH') returning id into sub1;
  insert into public.subjects(name,code) values ('REng','R-ENG') returning id into sub2;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c1,sub1,t1) returning id into cs1;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c1,sub2,t1) returning id into cs2;
  insert into public.academic_sessions(name,start_date,end_date,is_current) values ('R-2026','2026-09-01','2027-07-31',true) returning id into sess;
  insert into public.terms(session_id,name,term_no,is_current) values (sess,'First Term',1,true) returning id into trm;
  insert into public.students(id,admission_number,class_id) values (s1,'R-1',c1),(s2,'R-2',c1),(s3,'R-3',c1),(s4,'R-4',c2);
  insert into public.parent_students(parent_id,student_id) values (p1,s1),(p2,s4);
  insert into public.result_sheets(class_subject_id,term_id,status) values (cs1,trm,'published') returning id into sh1;
  insert into public.result_sheets(class_subject_id,term_id,status) values (cs2,trm,'published') returning id into sh2;
  select id into comp from public.assessment_components where level_id=lvl and code='exam';
  -- exam only: s1 = 80+70 (avg 75), s2 = 60+90 (avg 75, tie), s3 = 40+50 (avg 45)
  insert into public.score_entries(sheet_id,student_id,component_id,score) values (sh1,s1,comp,38),(sh2,s1,comp,40),(sh1,s2,comp,30),(sh2,s2,comp,40),(sh1,s3,comp,20),(sh2,s3,comp,25);
  update public.score_entries set score = score * 2 where sheet_id in (sh1, sh2) and score <= 40 and student_id = s1 and false; -- no-op (documented fixture)

  -- positions
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  r := public.get_class_position(s1, trm);
  perform public._t_chk('student gets own rank and class size', (r->>'class_size')::int = 3 and (r->>'position')::int is not null);
  v := false; begin perform public.get_class_position(s2, trm); exception when others then v := true; end;
  perform public._t_chk('student cannot ask for a classmate''s position', v);
  execute 'reset role';
  update public.score_entries set score = 38 where sheet_id = sh1 and student_id = s2; -- make s2 tie with s1
  update public.score_entries set score = 40 where sheet_id = sh2 and student_id = s2;
  perform set_config('request.jwt.claim.sub', s2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s2)::text, true);
  execute 'set local role authenticated';
  r := public.get_class_position(s2, trm);
  perform public._t_chk('tied averages share rank 1', (r->>'position')::int = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s3::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s3)::text, true);
  execute 'set local role authenticated';
  r := public.get_class_position(s3, trm);
  perform public._t_chk('next rank after a tie is 3', (r->>'position')::int = 3 and (r->>'subjects')::int = 2);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  r := public.get_class_position(s1, trm); perform public._t_chk('parent gets linked child''s position', (r->>'position')::int = 1);
  v := false; begin perform public.get_class_position(s4, trm); exception when others then v := true; end;
  perform public._t_chk('parent cannot get an unlinked child''s position', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', ac::text, true); perform set_config('request.jwt.claims', json_build_object('sub',ac)::text, true);
  execute 'set local role authenticated';
  v := false; begin perform public.get_class_position(s1, trm); exception when others then v := true; end;
  perform public._t_chk('accountant cannot read positions', v);
  execute 'reset role';
  update public.result_sheets set status = 'approved' where id = sh1;
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  r := public.get_class_position(s1, trm);
  perform public._t_chk('unpublished subjects are ignored (1 subject left)', (r->>'subjects')::int = 1);
  execute 'reset role';

  -- remarks
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  perform public.save_report_remark(s1, trm, 'class_teacher', 'A diligent pupil.');
  perform public._t_chk('class teacher writes class teacher remark', (select class_teacher_remark from public.report_remarks where student_id = s1) = 'A diligent pupil.');
  v := false; begin perform public.save_report_remark(s1, trm, 'principal', 'x'); exception when others then v := true; end;
  perform public._t_chk('class teacher cannot write principal remark', v);
  v := false; begin perform public.save_report_remark(s4, trm, 'class_teacher', 'x'); exception when others then v := true; end;
  perform public._t_chk('teacher cannot remark a student of another class', v);
  v := false; begin perform public.save_report_remark(s1, trm, 'class_teacher', repeat('x', 401)); exception when others then v := true; end;
  perform public._t_chk('over-long remark rejected', v);
  v := false; begin insert into public.report_remarks(student_id, term_id, class_teacher_remark) values (s2, trm, 'direct'); exception when others then v := true; end;
  perform public._t_chk('no direct writes to report_remarks', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  perform public.save_report_remark(s1, trm, 'principal', 'Keep it up.');
  select count(*) into n from public.report_remarks where student_id = s1 and class_teacher_remark = 'A diligent pupil.' and principal_remark = 'Keep it up.';
  perform public._t_chk('admin writes principal remark without erasing teacher remark', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.report_remarks; perform public._t_chk('student reads own remarks', n = 1);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.report_remarks; perform public._t_chk('other student cannot read them', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.report_remarks; perform public._t_chk('unlinked parent cannot read them', n = 0);
  execute 'reset role';

  -- presets + colour
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  v := false; begin insert into public.brand_presets(name, school_name, short_name) values ('x','x','x'); exception when others then v := true; end;
  perform public._t_chk('teacher cannot create presets', v);
  select count(*) into n from public.brand_presets; perform public._t_chk('teacher cannot read presets', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  insert into public.brand_presets(name, school_name, short_name, primary_color) values ('School A','Alpha College','Alpha','#0f766e');
  select count(*) into n from public.brand_presets; perform public._t_chk('admin creates and reads presets', n = 1);
  update public.school_settings set primary_color = '#1d4ed8' where id;
  perform public._t_chk('valid colour accepted', (select primary_color from public.school_settings where id) = '#1d4ed8');
  v := false; begin update public.school_settings set primary_color = 'blue' where id; exception when others then v := true; end;
  perform public._t_chk('invalid colour rejected', v);
  execute 'reset role';
  execute 'set local role anon';
  perform public._t_chk('public branding exposes colour to the login page', (public.get_public_branding()->>'primary_color') = '#1d4ed8');
  execute 'reset role';

  raise notice '---- % FAIL(s) ----', current_setting('t.fails');
  if current_setting('t.fails')::int > 0 then raise exception 'SOME TESTS FAILED'; end if;
  raise notice 'ALL TESTS PASSED';
end $$;
rollback;
