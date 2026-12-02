-- =====================================================================
-- 015_seed_defaults.sql
-- Purpose : Generic starting data. Everything here is editable by admin afterwards
--           (school details, assessment structure, grade bands). Safe to re-run.
-- Depends : 003, 005
-- =====================================================================

insert into public.levels (code, name, sort_order, uses_subject_enrollment) values
  ('nursery','Nursery',1,false), ('primary','Primary',2,false), ('jss','Junior Secondary',3,false), ('sss','Senior Secondary',4,true)
on conflict (code) do nothing;

-- Nursery / Primary / JSS: 20+20+10+10+40 = 100 ; SSS: 10+10+5+5+70 = 100
insert into public.assessment_components (level_id, code, name, max_score, sort_order)
select l.id, c.code, c.name,
       case when l.code = 'sss' then c.sss else c.other end, c.ord
from public.levels l
cross join (values ('test_1','Test 1',10,20,1), ('test_2','Test 2',10,20,2), ('project_1','Project',5,10,3),
                   ('assignment_1','Assignment',5,10,4), ('exam','Exam',70,40,5)) as c(code,name,sss,other,ord)
on conflict (level_id, code) do nothing;

insert into public.grading_bands (min_score, letter, remark) values
  (75,'A1','Excellent'), (70,'B2','Very Good'), (65,'B3','Good'), (60,'C4','Credit'), (55,'C5','Credit'),
  (50,'C6','Credit'), (45,'D7','Pass'), (40,'E8','Pass'), (0,'F9','Fail')
on conflict (min_score) do nothing;
