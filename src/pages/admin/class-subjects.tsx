import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { useClasses, useSubjects, useTeacherOptions } from '@/hooks/use-school-data';

const NONE = '__none__';
type Assignment = { id: string; subject_id: string; teacher_id: string | null; subjects: { name: string; code: string } | null };

export default function AdminClassSubjects() {
  const qc = useQueryClient();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const { data: teachers = [] } = useTeacherOptions();
  const [classId, setClassId] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newTeacher, setNewTeacher] = useState(NONE);

  const key = ['class_subjects', classId];
  const { data: rows = [], isLoading } = useQuery({
    queryKey: key,
    enabled: !!classId,
    queryFn: async () => {
      const { data, error } = await supabase.from('class_subjects').select('id, subject_id, teacher_id, subjects(name, code)').eq('class_id', classId).order('created_at');
      if (error) throw error;
      return (data ?? []) as unknown as Assignment[];
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      if (!newSubject) throw new Error('Choose a subject to add.');
      const { error } = await supabase.from('class_subjects').insert({ class_id: classId, subject_id: newSubject, teacher_id: newTeacher === NONE ? null : newTeacher });
      if (error) throw new Error(error.code === '23505' ? 'This subject is already assigned to the class.' : error.message);
    },
    onSuccess: () => { setNewSubject(''); setNewTeacher(NONE); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setTeacher = useMutation({
    mutationFn: async ({ id, teacher }: { id: string; teacher: string }) => {
      const { error } = await supabase.from('class_subjects').update({ teacher_id: teacher === NONE ? null : teacher }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Teacher updated.'); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('class_subjects').delete().eq('id', id);
      if (error) throw new Error(error.code === '23503' ? 'This subject already has results recorded for the class, so it cannot be removed.' : error.message);
    },
    onSuccess: () => { toast.success('Removed from class.'); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const assigned = new Set(rows.map((r) => r.subject_id));
  const available = subjects.filter((s) => s.is_active && !assigned.has(s.id));

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Class-Subject Assignments" subtitle="Choose which subjects each class takes and who teaches them" />
        <div className="max-w-sm mb-6 space-y-2">
          <Label>Class</Label>
          <Select value={classId} onValueChange={setClassId}>
            <SelectTrigger><SelectValue placeholder="Choose a class" /></SelectTrigger>
            <SelectContent>{classes.filter((c) => c.is_active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        {!classId ? <p className="text-sm text-muted-foreground">Select a class to manage its subjects.</p> : (
          <div className="space-y-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Add a subject to this class</CardTitle></CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
                <div className="space-y-2"><Label>Subject</Label>
                  <Select value={newSubject} onValueChange={setNewSubject}>
                    <SelectTrigger><SelectValue placeholder={available.length ? 'Choose subject' : 'All subjects assigned'} /></SelectTrigger>
                    <SelectContent>{available.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label>Teacher</Label>
                  <Select value={newTeacher} onValueChange={setNewTeacher}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>Not assigned</SelectItem>{teachers.map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button onClick={() => add.mutate()} disabled={add.isPending || !newSubject}>{add.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}Add</Button>
              </CardContent>
            </Card>

            <Card><CardContent className="p-0 overflow-x-auto">
              {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
                : rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No subjects assigned to this class yet.</p>
                : (
                  <Table>
                    <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>Teacher</TableHead><TableHead className="text-right">Remove</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {rows.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.subjects?.name} <span className="text-xs text-muted-foreground font-mono">{r.subjects?.code}</span></TableCell>
                          <TableCell className="min-w-56">
                            <Select value={r.teacher_id ?? NONE} onValueChange={(v) => setTeacher.mutate({ id: r.id, teacher: v })}>
                              <SelectTrigger><SelectValue /></SelectTrigger>
                              <SelectContent><SelectItem value={NONE}>Not assigned</SelectItem>{teachers.map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name}</SelectItem>)}</SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="icon" variant="ghost" aria-label="Remove subject from class" onClick={() => { if (confirm('Remove this subject from the class?')) remove.mutate(r.id); }}><Trash2 className="w-4 h-4" /></Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
            </CardContent></Card>
          </div>
        )}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
