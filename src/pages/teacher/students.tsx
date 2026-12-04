import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { TempCredentials, TempPasswordDialog } from '@/components/shared/temp-password-dialog';
import { AddStudentDialog } from '@/components/people/student-form';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { useAuth } from '@/hooks/use-auth';

const ALL = '__all__';

export default function TeacherStudents() {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState(ALL);
  const [adding, setAdding] = useState(false);
  const [creds, setCreds] = useState<TempCredentials | null>(null);

  // Classes this teacher teaches or is class teacher of
  const { data: myClasses = [] } = useQuery({
    queryKey: ['my_classes', identity?.profile_id],
    enabled: !!identity?.profile_id,
    queryFn: async () => {
      const me = identity!.profile_id!;
      const [a, b] = await Promise.all([
        supabase.from('class_subjects').select('class_id, classes(id, name, is_active)').eq('teacher_id', me).eq('is_active', true),
        supabase.from('classes').select('id, name, is_active').eq('class_teacher_id', me),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      const map = new Map<string, { id: string; name: string }>();
      (a.data ?? []).forEach((r: any) => r.classes?.is_active && map.set(r.classes.id, { id: r.classes.id, name: r.classes.name }));
      (b.data ?? []).forEach((c: any) => c.is_active && map.set(c.id, { id: c.id, name: c.name }));
      return [...map.values()].sort((x, y) => x.name.localeCompare(y.name));
    },
  });

  // RLS already restricts this to the teacher's own classes
  const { data: students = [], isLoading, error } = useQuery({
    queryKey: ['teacher_students'],
    queryFn: async () => {
      const { data, error } = await supabase.from('students')
        .select('id, admission_number, class_id, lifecycle_status, gender, profiles(full_name, username)').order('admission_number').range(0, 1999);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => (classFilter === ALL || s.class_id === classFilter) &&
      (!q || `${s.profiles?.full_name ?? ''} ${s.admission_number} ${s.profiles?.username ?? ''}`.toLowerCase().includes(q)));
  }, [students, query, classFilter]);
  const className = (id: string | null) => myClasses.find((c) => c.id === id)?.name ?? '-';

  return (
    <ProtectedRoute requiredRole="teacher">
      <DashboardLayout role="teacher">
        <PageHeader title="Students" subtitle="Students in the classes you teach"
          actions={<Button onClick={() => setAdding(true)} disabled={myClasses.length === 0}><Plus className="w-4 h-4 mr-2" />Add student</Button>} />
        {myClasses.length === 0 && <p className="text-sm text-muted-foreground mb-4">You have no classes assigned yet. Ask the administrator to assign you to a class or subject.</p>}
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search by name or admission number" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select value={classFilter} onValueChange={setClassFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All my classes</SelectItem>{myClasses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{students.length ? 'No students match your search.' : 'No students in your classes yet.'}</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Admission no.</TableHead><TableHead>Username</TableHead><TableHead>Class</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                <TableBody>
                  {shown.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.profiles?.full_name}</TableCell>
                      <TableCell className="font-mono text-sm">{s.admission_number}</TableCell>
                      <TableCell className="font-mono text-sm">{s.profiles?.username ?? '-'}</TableCell>
                      <TableCell>{className(s.class_id)}</TableCell>
                      <TableCell><Badge variant="secondary" className="capitalize">{s.lifecycle_status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>
        <AddStudentDialog open={adding} classes={myClasses} defaultClassId={myClasses.length === 1 ? myClasses[0].id : ''}
          onClose={() => setAdding(false)} onCreated={(c) => { setCreds(c); qc.invalidateQueries({ queryKey: ['teacher_students'] }); }} />
        <TempPasswordDialog credentials={creds} onClose={() => setCreds(null)} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
