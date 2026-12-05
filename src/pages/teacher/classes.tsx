import { Link } from 'wouter';
import { Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { SheetStatusBadge } from '@/components/results/status-badge';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useMyAssignmentStatus } from '@/pages/teacher/dashboard';

export default function TeacherClasses() {
  const { data: terms = [] } = useTerms();
  const term = terms.find((t) => t.is_current) ?? terms[0];
  const { data: rows = [], isLoading } = useMyAssignmentStatus(term?.id ?? '');
  const byClass = rows.reduce<Record<string, typeof rows>>((a, r) => { (a[r.class_name] ??= []).push(r); return a; }, {});
  return (
    <ProtectedRoute requiredRole="teacher">
      <DashboardLayout role="teacher">
        <PageHeader title="My Classes" subtitle={term ? `Classes and subjects you teach · ${termLabel(term)}` : 'Classes and subjects you teach'} />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : rows.length === 0 ? <p className="text-sm text-muted-foreground">You have no class/subject assignments yet. Please contact the administrator.</p> : (
          <div className="grid gap-4 md:grid-cols-2">
            {Object.entries(byClass).sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => (
              <Card key={name}><CardContent className="p-5 space-y-3">
                <div className="flex items-baseline justify-between"><h3 className="text-lg font-semibold">{name}</h3><span className="text-sm text-muted-foreground">{list[0].students} students</span></div>
                <ul className="space-y-2">{list.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 text-sm"><span className="font-medium">{r.subject_name}</span>
                    {r.status === 'not_started' ? <span className="text-muted-foreground">Not started</span> : <SheetStatusBadge status={r.status} />}</li>))}</ul>
                <div className="flex gap-2"><Link href="/teacher/grading"><Button size="sm" variant="outline">Grading</Button></Link><Link href="/teacher/students"><Button size="sm" variant="outline">Students</Button></Link><Link href="/teacher/homework"><Button size="sm" variant="outline">Homework</Button></Link></div>
              </CardContent></Card>))}
          </div>)}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
