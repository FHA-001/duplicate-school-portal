import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Save } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { fetchAll } from '@/lib/fetch-all';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';
import { useAuth } from '@/hooks/use-auth';

type Kind = 'class_teacher' | 'principal';
type Draft = { class_teacher?: string; principal?: string };

/** Report-card remarks. Class teachers write the class-teacher remark for their own class; the admin can write both. */
export function RemarksPage({ role }: { role: 'teacher' | 'admin' }) {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const { data: allClasses = [] } = useClasses();
  const [classId, setClassId] = useState('');
  const [termId, setTermId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';

  const classes = role === 'admin' ? allClasses.filter((c) => c.is_active) : allClasses.filter((c) => c.is_active && c.class_teacher_id === identity?.profile_id);
  useEffect(() => { setDrafts({}); }, [classId, effTerm]);

  const key = ['remarks', classId, effTerm];
  const { data, isLoading, error } = useQuery({
    queryKey: key, enabled: !!classId && !!effTerm,
    queryFn: async () => {
      const [students, rem] = await Promise.all([
        fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, profiles(full_name)').eq('class_id', classId).eq('lifecycle_status', 'active').order('admission_number').range(f, t)),
        supabase.from('report_remarks').select('student_id, class_teacher_remark, principal_remark, students!inner(class_id)').eq('term_id', effTerm).eq('students.class_id', classId),
      ]);
      if (rem.error) throw rem.error;
      return { students, remarks: new Map(((rem.data ?? []) as any[]).map((r) => [r.student_id, r])) };
    },
  });

  const save = useMutation({
    mutationFn: async ({ student, kind, text }: { student: string; kind: Kind; text: string }) => {
      const { error } = await supabase.rpc('save_report_remark', { p_student: student, p_term: effTerm, p_kind: kind, p_text: text });
      if (error) throw error;
    },
    onMutate: ({ student }) => setSavingId(student),
    onSuccess: (_d, v) => { toast.success('Remark saved.'); setDrafts((p) => { const n = { ...p }; if (n[v.student]) delete n[v.student][v.kind]; return n; }); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => setSavingId(null),
  });

  const value = (sid: string, kind: Kind) => drafts[sid]?.[kind] ?? (data?.remarks.get(sid)?.[kind === 'class_teacher' ? 'class_teacher_remark' : 'principal_remark'] ?? '');
  const edit = (sid: string, kind: Kind, v: string) => setDrafts((p) => ({ ...p, [sid]: { ...p[sid], [kind]: v } }));

  return (
    <ProtectedRoute requiredRole={role}>
      <DashboardLayout role={role}>
        <PageHeader title="Report Remarks" subtitle={role === 'admin' ? "Write principal's remarks (and class teacher remarks if needed)" : "Write remarks for the students in the class you are class teacher of"} />
        <div className="grid gap-4 sm:grid-cols-2 max-w-2xl mb-4">
          <div className="space-y-2"><Label>Class</Label>
            <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder={classes.length ? 'Choose class' : 'You are not a class teacher'} /></SelectTrigger><SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label>Term</Label>
            <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
        </div>
        <p className="text-xs text-muted-foreground mb-4">Leave a remark empty to let the report card use the automatic remark based on the student's average.</p>
        {classId && (isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p>
          : !data || data.students.length === 0 ? <p className="text-sm text-muted-foreground">No active students in this class.</p> : (
            <div className="space-y-3 max-w-4xl">
              {data.students.map((s) => {
                const dirty = drafts[s.id] && Object.keys(drafts[s.id]).length > 0;
                return (
                  <Card key={s.id}><CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3"><div><span className="font-medium">{s.profiles?.full_name}</span> <span className="text-xs font-mono text-muted-foreground ml-2">{s.admission_number}</span></div>
                      <Button size="sm" disabled={!dirty || savingId === s.id} onClick={() => (['class_teacher', 'principal'] as Kind[]).forEach((k) => { const t = drafts[s.id]?.[k]; if (t !== undefined) save.mutate({ student: s.id, kind: k, text: t }); })}>
                        {savingId === s.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}Save</Button></div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="space-y-1"><Label className="text-xs">Class teacher's remark</Label><Textarea rows={3} maxLength={400} value={value(s.id, 'class_teacher')} onChange={(e) => edit(s.id, 'class_teacher', e.target.value)} /></div>
                      {role === 'admin' && <div className="space-y-1"><Label className="text-xs">Principal's / Head teacher's remark</Label><Textarea rows={3} maxLength={400} value={value(s.id, 'principal')} onChange={(e) => edit(s.id, 'principal', e.target.value)} /></div>}
                    </div>
                  </CardContent></Card>);
              })}
            </div>))}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
