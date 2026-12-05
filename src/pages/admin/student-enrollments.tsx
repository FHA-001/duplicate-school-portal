import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { fetchAll } from '@/lib/fetch-all';

export default function AdminStudentEnrollments() {
  const qc = useQueryClient();
  const [classId, setClassId] = useState('');
  const { data: classes = [] } = useQuery({
    queryKey: ['enrollment_classes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('classes').select('id, name, levels!inner(uses_subject_enrollment)').eq('is_active', true).eq('levels.uses_subject_enrollment', true).order('name');
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const key = ['enrollment_grid', classId];
  const { data, isLoading, error } = useQuery({
    queryKey: key, enabled: !!classId,
    queryFn: async () => {
      const [students, subjects] = await Promise.all([
        fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, profiles(full_name)').eq('class_id', classId).eq('lifecycle_status', 'active').order('admission_number').range(f, t)),
        supabase.from('class_subjects').select('id, subjects(name)').eq('class_id', classId).eq('is_active', true),
      ]);
      if (subjects.error) throw subjects.error;
      const subs = ((subjects.data ?? []) as any[]).sort((a, b) => (a.subjects?.name ?? '').localeCompare(b.subjects?.name ?? ''));
      const ids = subs.map((s) => s.id);
      const enr = ids.length ? await fetchAll<any>((f, t) => supabase.from('student_subject_enrollments').select('student_id, class_subject_id').in('class_subject_id', ids).order('student_id').range(f, t)) : [];
      return { students, subs, enrolled: new Set(enr.map((e) => `${e.student_id}:${e.class_subject_id}`)) };
    },
  });
  const toggle = useMutation({
    mutationFn: async ({ student, cs, on }: { student: string; cs: string; on: boolean }) => {
      const { error } = on ? await supabase.from('student_subject_enrollments').insert({ student_id: student, class_subject_id: cs })
        : await supabase.from('student_subject_enrollments').delete().eq('student_id', student).eq('class_subject_id', cs);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: (e) => toast.error(errorMessage(e)),
  });
  const countFor = (sid: string) => data ? data.subs.filter((s) => data.enrolled.has(`${sid}:${s.id}`)).length : 0;

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Subject Enrollment" subtitle="Choose which subjects each student takes (classes where students pick their subjects)" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Class</Label>
          <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder={classes.length ? 'Choose class' : 'No such classes'} /></SelectTrigger>
            <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
        {classes.length === 0 && <p className="text-sm text-muted-foreground">Only classes of a level that uses subject choice (Senior Secondary by default) appear here.</p>}
        {classId && (
          <Card><CardContent className="p-0 overflow-x-auto">
            {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
              : !data || data.subs.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Add subjects to this class first (Class-Subject Assignments).</p>
              : data.students.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No active students in this class.</p> : (
                <Table><TableHeader><TableRow><TableHead className="min-w-48">Student</TableHead>{data.subs.map((s) => <TableHead key={s.id} className="text-center">{s.subjects?.name}</TableHead>)}<TableHead className="text-center">Total</TableHead></TableRow></TableHeader>
                  <TableBody>{data.students.map((st) => (
                    <TableRow key={st.id}><TableCell><div className="font-medium">{st.profiles?.full_name}</div><div className="text-xs font-mono text-muted-foreground">{st.admission_number}</div></TableCell>
                      {data.subs.map((s) => (
                        <TableCell key={s.id} className="text-center">
                          <input type="checkbox" aria-label={`${st.profiles?.full_name} ${s.subjects?.name}`} checked={data.enrolled.has(`${st.id}:${s.id}`)} disabled={toggle.isPending}
                            onChange={(e) => toggle.mutate({ student: st.id, cs: s.id, on: e.target.checked })} /></TableCell>))}
                      <TableCell className="text-center font-medium">{countFor(st.id)}</TableCell></TableRow>))}</TableBody></Table>)}
          </CardContent></Card>)}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
