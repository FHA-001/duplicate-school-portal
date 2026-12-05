import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, ClipboardCheck, GraduationCap, Loader2, Send } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { StatTile } from '@/components/dashboard/stat-tile';
import { SheetStatusBadge } from '@/components/results/status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { getTimeBasedGreeting } from '@/lib/greeting';
import { SheetStatus } from '@/lib/results';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useAuth } from '@/hooks/use-auth';

export function useMyAssignmentStatus(termId: string) {
  const { identity } = useAuth();
  return useQuery({
    queryKey: ['my_assignment_status', identity?.profile_id, termId], enabled: !!identity?.profile_id && !!termId,
    queryFn: async () => {
      const me = identity!.profile_id!;
      const { data, error } = await supabase.from('class_subjects').select('id, class_id, classes(name), subjects(name)').eq('teacher_id', me).eq('is_active', true);
      if (error) throw error;
      const list = (data ?? []) as any[];
      const sheets = list.length ? await supabase.from('result_sheets').select('class_subject_id, status').eq('term_id', termId).in('class_subject_id', list.map((l) => l.id)) : { data: [], error: null };
      if (sheets.error) throw sheets.error;
      const st = new Map((sheets.data ?? []).map((s: any) => [s.class_subject_id, s.status as SheetStatus]));
      const counts = await Promise.all([...new Set(list.map((l) => l.class_id))].map(async (cid) => {
        const { count } = await supabase.from('students').select('id', { count: 'exact', head: true }).eq('class_id', cid).eq('lifecycle_status', 'active');
        return [cid, count ?? 0] as const;
      }));
      const students = new Map<string, number>(counts);
      return list.map((l) => ({ id: l.id as string, class_id: l.class_id as string, class_name: (l.classes?.name ?? '') as string, subject_name: (l.subjects?.name ?? '') as string,
        status: (st.get(l.id) ?? 'not_started') as SheetStatus | 'not_started', students: students.get(l.class_id) ?? 0 }))
        .sort((a, b) => a.class_name.localeCompare(b.class_name) || a.subject_name.localeCompare(b.subject_name));
    },
  });
}

export default function TeacherDashboard() {
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const term = terms.find((t) => t.is_current) ?? null;
  const { data: rows = [], isLoading } = useMyAssignmentStatus(term?.id ?? '');
  const classIds = new Set(rows.map((r) => r.class_id));
  const studentTotal = [...classIds].reduce((a, id) => a + (rows.find((r) => r.class_id === id)?.students ?? 0), 0);
  const needsAction = rows.filter((r) => ['rejected', 'reopened'].includes(r.status));
  const todo = rows.filter((r) => ['not_started', 'draft'].includes(r.status));
  const first = (identity?.full_name ?? '').split(' ')[0];
  return (
    <ProtectedRoute requiredRole="teacher">
      <DashboardLayout role="teacher">
        <PageHeader title={getTimeBasedGreeting(first || undefined)} subtitle={term ? `Current term: ${termLabel(term)}` : 'No current term is set yet'} />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile icon={BookOpen} label="My classes" value={classIds.size} href="/teacher/classes" />
              <StatTile icon={GraduationCap} label="Students in my classes" value={studentTotal} href="/teacher/students" />
              <StatTile icon={Send} label="Sheets still to complete" value={todo.length} href="/teacher/grading" tone={todo.length > 0 ? 'warn' : undefined} />
              <StatTile icon={ClipboardCheck} label="Sent back for correction" value={needsAction.length} href="/teacher/grading" tone={needsAction.length > 0 ? 'warn' : 'good'} />
            </div>
            {needsAction.length > 0 && (
              <Card className="border-red-300"><CardContent className="p-4 text-sm flex items-start gap-3"><AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                <div>The principal sent back: {needsAction.map((r) => `${r.class_name} ${r.subject_name}`).join(', ')}. <Link href="/teacher/grading" className="underline font-medium">Open Grading</Link> to read the reason and resubmit.</div></CardContent></Card>)}
            <Card><CardHeader><CardTitle className="text-base">My subjects this term</CardTitle></CardHeader><CardContent className="p-0 overflow-x-auto">
              {rows.length === 0 ? <p className="p-5 text-sm text-muted-foreground">You have no class/subject assignments yet. Please contact the administrator.</p> : (
                <Table><TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Subject</TableHead><TableHead className="text-right">Students</TableHead><TableHead>Results</TableHead><TableHead className="text-right" /></TableRow></TableHeader>
                  <TableBody>{rows.map((r) => (
                    <TableRow key={r.id}><TableCell className="font-medium">{r.class_name}</TableCell><TableCell>{r.subject_name}</TableCell><TableCell className="text-right">{r.students}</TableCell>
                      <TableCell>{r.status === 'not_started' ? <span className="text-sm text-muted-foreground">Not started</span> : <SheetStatusBadge status={r.status} />}</TableCell>
                      <TableCell className="text-right"><Link href="/teacher/grading"><Button size="sm" variant="outline">Open</Button></Link></TableCell></TableRow>))}</TableBody></Table>)}
            </CardContent></Card>
          </div>)}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
