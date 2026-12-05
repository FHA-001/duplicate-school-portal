import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { downloadCsv } from '@/lib/csv';
import { fetchAll } from '@/lib/fetch-all';
import { naira } from '@/lib/money';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';
import { useSheetTracker, useTermFeeStatus } from '@/hooks/use-reports';

function Enrollment() {
  const { data: classes = [] } = useClasses();
  const { data: students = [], isLoading, error } = useQuery({
    queryKey: ['report_students'],
    queryFn: () => fetchAll<any>((f, t) => supabase.from('students').select('id, class_id, lifecycle_status, gender').order('id').range(f, t)),
  });
  const rows = useMemo(() => classes.map((c) => {
    const mine = students.filter((s) => s.class_id === c.id);
    const n = (st: string) => mine.filter((s) => s.lifecycle_status === st).length;
    return { name: c.name, level: c.levels?.name ?? '', active: n('active'), inactive: n('inactive'), graduated: n('graduated'), withdrawn: n('withdrawn'),
      male: mine.filter((s) => s.gender === 'male' && s.lifecycle_status === 'active').length, female: mine.filter((s) => s.gender === 'female' && s.lifecycle_status === 'active').length };
  }), [classes, students]);
  const unassigned = students.filter((s) => !s.class_id).length;
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  if (error) return <p className="text-sm text-destructive">{errorMessage(error)}</p>;
  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" onClick={() => downloadCsv('enrollment.csv', ['Class', 'Level', 'Active', 'Male', 'Female', 'Inactive', 'Graduated', 'Withdrawn'], rows.map((r) => [r.name, r.level, r.active, r.male, r.female, r.inactive, r.graduated, r.withdrawn]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>
      <Card><CardContent className="p-0 overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Level</TableHead><TableHead className="text-right">Active</TableHead><TableHead className="text-right">Male</TableHead><TableHead className="text-right">Female</TableHead><TableHead className="text-right">Inactive</TableHead><TableHead className="text-right">Graduated</TableHead><TableHead className="text-right">Withdrawn</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((r) => <TableRow key={r.name}><TableCell className="font-medium">{r.name}</TableCell><TableCell>{r.level}</TableCell><TableCell className="text-right">{r.active}</TableCell><TableCell className="text-right">{r.male}</TableCell><TableCell className="text-right">{r.female}</TableCell><TableCell className="text-right">{r.inactive}</TableCell><TableCell className="text-right">{r.graduated}</TableCell><TableCell className="text-right">{r.withdrawn}</TableCell></TableRow>)}</TableBody>
      </Table></CardContent></Card>
      {unassigned > 0 && <p className="text-sm text-muted-foreground">{unassigned} student(s) have no class.</p>}
    </div>
  );
}

function ResultsProgress({ termId }: { termId: string }) {
  const { data: tracker = [], isLoading } = useSheetTracker(termId);
  const rows = useMemo(() => {
    const m = new Map<string, Record<string, number>>();
    tracker.forEach((t) => { const r = m.get(t.class_name) ?? {}; r[t.status] = (r[t.status] ?? 0) + 1; r.total = (r.total ?? 0) + 1; m.set(t.class_name, r); });
    return [...m.entries()].map(([name, r]) => ({ name, ...r })).sort((a, b) => a.name.localeCompare(b.name)) as any[];
  }, [tracker]);
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  const cols = [['published', 'Published'], ['approved', 'Approved'], ['submitted', 'Submitted'], ['rejected', 'Rejected'], ['reopened', 'Reopened'], ['draft', 'Draft'], ['not_started', 'Not started']];
  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" onClick={() => downloadCsv('results-progress.csv', ['Class', 'Subjects', ...cols.map((c) => c[1])], rows.map((r) => [r.name, r.total, ...cols.map((c) => r[c[0]] ?? 0)]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>
      <Card><CardContent className="p-0 overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Class</TableHead><TableHead className="text-right">Subjects</TableHead>{cols.map((c) => <TableHead key={c[0]} className="text-right">{c[1]}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{rows.length === 0 ? <TableRow><TableCell colSpan={9} className="text-sm text-muted-foreground">No class-subject assignments yet.</TableCell></TableRow>
          : rows.map((r) => <TableRow key={r.name}><TableCell className="font-medium">{r.name}</TableCell><TableCell className="text-right">{r.total}</TableCell>{cols.map((c) => <TableCell key={c[0]} className="text-right">{r[c[0]] ?? 0}</TableCell>)}</TableRow>)}</TableBody>
      </Table></CardContent></Card>
    </div>
  );
}

function FeesReport({ termId }: { termId: string }) {
  const { data, isLoading, error } = useTermFeeStatus(termId);
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  if (error) return <p className="text-sm text-destructive">{errorMessage(error)}</p>;
  const rows = data?.classes ?? [];
  const sum = (k: 'expected' | 'paid' | 'balance') => rows.reduce((a, r) => a + r[k], 0);
  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" onClick={() => downloadCsv('fees-by-class.csv', ['Class', 'Students', 'Expected', 'Paid', 'Outstanding'], rows.map((r) => [r.class_name, r.students, r.expected, r.paid, r.balance]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>
      <Card><CardContent className="p-0 overflow-x-auto"><Table>
        <TableHeader><TableRow><TableHead>Class</TableHead><TableHead className="text-right">Students</TableHead><TableHead className="text-right">Expected</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Outstanding</TableHead></TableRow></TableHeader>
        <TableBody>{rows.map((r) => <TableRow key={r.class_id}><TableCell className="font-medium">{r.class_name}</TableCell><TableCell className="text-right">{r.students}</TableCell><TableCell className="text-right">{naira(r.expected)}</TableCell><TableCell className="text-right">{naira(r.paid)}</TableCell><TableCell className="text-right">{naira(r.balance)}</TableCell></TableRow>)}
          {rows.length > 0 && <TableRow className="font-semibold"><TableCell>Total</TableCell><TableCell className="text-right">{rows.reduce((a, r) => a + r.students, 0)}</TableCell><TableCell className="text-right">{naira(sum('expected'))}</TableCell><TableCell className="text-right">{naira(sum('paid'))}</TableCell><TableCell className="text-right">{naira(sum('balance'))}</TableCell></TableRow>}</TableBody>
      </Table></CardContent></Card>
      <p className="text-xs text-muted-foreground">Expected = the class fee items for this term x active students. Paid = confirmed payments (receipts). Read-only.</p>
    </div>
  );
}

export default function AdminReports() {
  const { data: terms = [] } = useTerms();
  const [termId, setTermId] = useState('');
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';
  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Reports" subtitle="Enrollment, result progress and fees at a glance" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Term</Label>
          <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger>
            <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
        <Tabs defaultValue="enrollment" className="space-y-4">
          <TabsList><TabsTrigger value="enrollment">Enrollment</TabsTrigger><TabsTrigger value="results">Result progress</TabsTrigger><TabsTrigger value="fees">Fees</TabsTrigger></TabsList>
          <TabsContent value="enrollment"><Enrollment /></TabsContent>
          <TabsContent value="results"><ResultsProgress termId={effTerm} /></TabsContent>
          <TabsContent value="fees"><FeesReport termId={effTerm} /></TabsContent>
        </Tabs>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
