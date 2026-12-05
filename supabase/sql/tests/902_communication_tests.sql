-- =====================================================================
-- 902_communication_tests.sql
-- Purpose : tests announcements / newsletters / homework permissions and notifications.
--           Uses temporary fake users; ROLLS BACK everything. Expect "ALL TESTS PASSED".
-- Run after 001-018.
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
  s1 uuid := '00000000-0000-0000-0000-0000000000e1'; s2 uuid := '00000000-0000-0000-0000-0000000000e2'; s3 uuid := '00000000-0000-0000-0000-0000000000e3';
  lvl uuid; c1 uuid; c2 uuid; sub uuid; cs1 uuid; cs2 uuid; n int; v boolean; ann1 uuid; hw1 uuid;
begin
  perform set_config('t.fails','0',true);
  insert into auth.users (id,email) select x, x::text||'@t.test' from unnest(array[a,t1,t2,ac,p1,p2,s1,s2,s3]) x;
  insert into public.profiles (id,role,full_name,must_change_password) values
    (a,'admin','Admin',false),(t1,'teacher','Teacher One',false),(t2,'teacher','Teacher Two',false),(ac,'accountant','Accountant',false),
    (p1,'parent','Parent One',false),(p2,'parent','Parent Two',false),(s1,'student','S1',false),(s2,'student','S2',false),(s3,'student','S3',false);
  insert into public.admins(id) values (a); insert into public.teachers(id) values (t1),(t2); insert into public.accountants(id) values (ac); insert into public.parents(id) values (p1),(p2);
  select id into lvl from public.levels where code='jss';
  insert into public.classes(level_id,name,class_teacher_id) values (lvl,'C-A',t1) returning id into c1;
  insert into public.classes(level_id,name) values (lvl,'C-B') returning id into c2;
  insert into public.subjects(name,code) values ('CMath','C-MTH') returning id into sub;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c1,sub,t1) returning id into cs1;
  insert into public.class_subjects(class_id,subject_id,teacher_id) values (c2,sub,t2) returning id into cs2;
  insert into public.students(id,admission_number,class_id) values (s1,'C-1',c1),(s2,'C-2',c1),(s3,'C-3',c2);
  insert into public.parent_students(parent_id,student_id) values (p1,s1),(p2,s3);

  -- teacher1 announcements
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  insert into public.announcements(title,body,audience,class_id,created_by) values ('Class trip','Bring lunch', array['student','parent']::public.user_role[], c1, t1) returning id into ann1;
  perform public._t_chk('teacher posts to own class (students+parents)', ann1 is not null);
  v := false; begin insert into public.announcements(title,body,audience,class_id,created_by) values ('x','y', array['student']::public.user_role[], c2, t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot post to another class', v);
  v := false; begin insert into public.announcements(title,body,audience,class_id,created_by) values ('x','y', array['student']::public.user_role[], null, t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot post school-wide', v);
  v := false; begin insert into public.announcements(title,body,audience,class_id,created_by) values ('x','y', array['teacher']::public.user_role[], c1, t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot target teachers', v);
  v := false; begin insert into public.announcements(title,body,audience,class_id,created_by) values ('x','y', array['student']::public.user_role[], c1, a); exception when others then v := true; end;
  perform public._t_chk('cannot post in someone else''s name', v);
  select count(*) into n from public.notifications; perform public._t_chk('author gets no notification', n = 0);
  execute 'reset role';
  select count(*) into n from public.notifications where type='announcement' and recipient_id in (s1,s2,p1);
  perform public._t_chk('s1, s2 and p1 were notified (3)', n = 3);
  select count(*) into n from public.notifications where type='announcement' and recipient_id in (s3,p2,t2,ac,a);
  perform public._t_chk('other class / roles not notified (0)', n = 0);

  -- visibility
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.announcements; perform public._t_chk('student in class sees it', n = 1);
  v := false; begin insert into public.announcements(title,body,audience,created_by) values ('x','y', array['student']::public.user_role[], s1); exception when others then v := true; end;
  perform public._t_chk('student cannot post announcements', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s3::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s3)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.announcements; perform public._t_chk('student in other class does not see it', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.announcements; perform public._t_chk('parent of class child sees it', n = 1);
  v := false; begin insert into public.announcements(title,body,audience,created_by) values ('x','y', array['parent']::public.user_role[], p1); exception when others then v := true; end;
  perform public._t_chk('parent cannot post announcements', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.announcements; perform public._t_chk('parent of other class does not see it', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', ac::text, true); perform set_config('request.jwt.claims', json_build_object('sub',ac)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.announcements; perform public._t_chk('accountant not in audience does not see it', n = 0);
  insert into public.announcements(title,body,audience,created_by) values ('Fees reminder','Pay up', array['parent']::public.user_role[], ac);
  v := false; begin insert into public.announcements(title,body,audience,created_by) values ('x','y', array['student']::public.user_role[], ac); exception when others then v := true; end;
  perform public._t_chk('accountant can only address parents', v);
  execute 'reset role';
  select count(*) into n from public.notifications where type='announcement' and recipient_id in (p1,p2);
  perform public._t_chk('both parents notified of fees reminder (plus p1 class post = 3)', n = 3);

  -- delete rules
  perform set_config('request.jwt.claim.sub', t2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t2)::text, true);
  execute 'set local role authenticated';
  delete from public.announcements where id = ann1;
  execute 'reset role';
  perform public._t_chk('other teacher cannot delete it', exists (select 1 from public.announcements where id = ann1));
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  insert into public.announcements(title,body,audience,created_by) values ('Holiday','Closed', array['teacher','parent','student','accountant']::public.user_role[], a);
  delete from public.announcements where id = ann1;
  execute 'reset role';
  perform public._t_chk('admin can delete any announcement', not exists (select 1 from public.announcements where id = ann1));
  select count(*) into n from public.notifications where title='New announcement' and body='Holiday';
  perform public._t_chk('school-wide post notifies all 8 other users', n = 8);

  -- newsletters
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  v := false; begin insert into public.newsletters(title,pdf_path,created_by) values ('x','x.pdf', t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot add newsletters', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', a::text, true); perform set_config('request.jwt.claims', json_build_object('sub',a)::text, true);
  execute 'set local role authenticated';
  insert into public.newsletters(title,pdf_path,created_by) values ('Term news','n1.pdf', a);
  execute 'reset role';
  select count(*) into n from public.notifications where type='newsletter'; perform public._t_chk('newsletter notifies the 8 other users', n = 8);
  perform set_config('request.jwt.claim.sub', p2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',p2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.newsletters; perform public._t_chk('parent can read newsletters', n = 1);
  execute 'reset role';

  -- homework
  perform set_config('request.jwt.claim.sub', t1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t1)::text, true);
  execute 'set local role authenticated';
  insert into public.homework(class_subject_id,title,description,due_date,created_by) values (cs1,'Algebra set 1','Q1-10', current_date+3, t1) returning id into hw1;
  perform public._t_chk('teacher adds homework for own subject', hw1 is not null);
  v := false; begin insert into public.homework(class_subject_id,title,created_by) values (cs2,'x', t1); exception when others then v := true; end;
  perform public._t_chk('teacher cannot add homework for another teacher''s class', v);
  update public.homework set title = 'Algebra set 1 (edited)' where id = hw1;
  perform public._t_chk('teacher edits own homework', (select title from public.homework where id = hw1) like '%edited%');
  execute 'reset role';
  select count(*) into n from public.notifications where type='homework' and recipient_id in (s1,s2); perform public._t_chk('class students notified of homework (2)', n = 2);
  select count(*) into n from public.notifications where type='homework' and recipient_id = s3; perform public._t_chk('other class student not notified', n = 0);
  perform set_config('request.jwt.claim.sub', s1::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s1)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.homework; perform public._t_chk('student sees own class homework', n = 1);
  v := false; begin insert into public.homework(class_subject_id,title,created_by) values (cs1,'x', s1); exception when others then v := true; end;
  perform public._t_chk('student cannot add homework', v);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', s3::text, true); perform set_config('request.jwt.claims', json_build_object('sub',s3)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.homework; perform public._t_chk('other class student sees no homework', n = 0);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', t2::text, true); perform set_config('request.jwt.claims', json_build_object('sub',t2)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.homework; perform public._t_chk('other teacher cannot see this homework', n = 0);
  update public.homework set title = 'hacked' where id = hw1;
  execute 'reset role';
  perform public._t_chk('other teacher cannot edit it', (select title from public.homework where id = hw1) not like 'hacked');
  perform set_config('request.jwt.claim.sub', ac::text, true); perform set_config('request.jwt.claims', json_build_object('sub',ac)::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.homework; perform public._t_chk('accountant cannot see homework', n = 0);
  execute 'reset role';

  raise notice '---- % FAIL(s) ----', current_setting('t.fails');
  if current_setting('t.fails')::int > 0 then raise exception 'SOME TESTS FAILED'; end if;
  raise notice 'ALL TESTS PASSED';
end $$;
rollback;
