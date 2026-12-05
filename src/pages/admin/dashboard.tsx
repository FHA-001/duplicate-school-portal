import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck, GraduationCap, Hourglass, Loader2, School, Users, Wallet } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { StatTile } from '@/components/dashboard/stat-tile';
import { SheetStatusBadge } from '@/components/results/status-badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { getTimeBasedGreeting } from '@/lib/greeting';
import { SheetStatus, STATUS_SHORT } from '@/lib/results';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useSheetTracker } from '@/hooks/use-reports';
import { useAuth } from '@/hooks/use-auth';

const head = async (table: string, f: (q: any) => any = (q) => q) => {
  const { count, error } = await f(supabase.from(table).select('id', { count: 'exact', head: true }));
  if (error) throw error; return (count ?? 0) as number;
};

export default function AdminDashboard() {
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const term = terms.find((t) => t.is_current) ?? null;
  const { data: counts, isLoading } = useQuery({
    queryKey: ['admin_counts'],
    queryFn: async () => {
      const [students, teachers, parents, classes, pendingPay] = await Promise.all([
        head('students', (q) => q.eq('lifecycle_status', 'active')),
        head('profiles', (q) => q.eq('role', 'teacher').eq('is_active', true)),
        head('profiles', (q) => q.eq('role', 'parent').eq('is_active', true)),
        head('classes', (q) => q.eq('is_active', true)),
        head('payment_submissions', (q) => q.eq('status', 'pending')),
      ]);
      return { students, teachers, parents, classes, pendingPay };
    },
  });
  const { data: tracker = [] } = useSheetTracker(term?.id ?? '');
  const tally = tracker.reduce<Record<string, number>>((a, t) => { a[t.status] = (a[t.status] ?? 0) + 1; return a; }, {});
  const attention = tracker.filter((t) => ['not_started', 'draft', 'rejected', 'reopened'].includes(t.status)).slice(0, 12);
  const first = (identity?.full_name ?? '').split(' ')[0];

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title={getTimeBasedGreeting(first || undefined)} subtitle={term ? `Current term: ${termLabel(term)}` : 'No current term is set'} />
        {!term && (
          <Card className="mb-6 border-amber-300"><CardContent className="p-4 text-sm">
            Set up the academic session first: <Link href="/admin/settings" className="underline font-medium">Settings &gt; Academic calendar</Link>, then create a session and mark a term as current.
          </CardContent></Card>)}
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile icon={GraduationCap} label="Active students" value={counts?.students ?? 0} href="/admin/students" />
              <StatTile icon={Users} label="Teachers" value={counts?.teachers ?? 0} href="/admin/teachers" />
              <StatTile icon={Users} label="Parents" value={counts?.parents ?? 0} href="/admin/parents" />
              <StatTile icon={School} label="Classes" value={counts?.classes ?? 0} href="/admin/classes" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile icon={ClipboardCheck} label="Results waiting for your review" value={tally.submitted ?? 0} href="/admin/grades" tone={(tally.submitted ?? 0) > 0 ? 'warn' : undefined} />
              <StatTile icon={Hourglass} label="Result sheets not started" value={tally.not_started ?? 0} />
              <StatTile icon={Wallet} label="Payments awaiting accountant" value={counts?.pendingPay ?? 0} />
              <StatTile icon={ClipboardCheck} label="Published sheets" value={tally.published ?? 0} tone="good" />
            </div>
            {term && (
              <Card>
                <CardHeader><CardTitle className="text-base">Result submissions - needs attention</CardTitle></CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {tracker.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No class-subject assignments exist yet.</p>
                    : attention.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Everything is submitted, approved or published.</p> : (
                    <Table><TableHeader><TableRow><TableHead>Class</TableHead><TableHead>Subject</TableHead><TableHead>Teacher</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                      <TableBody>{attention.map((t) => (
                        <TableRow key={t.class_subject_id}><TableCell className="font-medium">{t.class_name}</TableCell><TableCell>{t.subject_name}</TableCell>
                          <TableCell>{t.teacher_name ?? <span className="text-destructive">No teacher</span>}</TableCell>
                          <TableCell>{t.status === 'not_started' ? <span className="text-sm text-muted-foreground">Not started</span> : <SheetStatusBadge status={t.status as SheetStatus} />}</TableCell></TableRow>))}</TableBody></Table>)}
                </CardContent>
              </Card>)}
            {term && tracker.length > 0 && (
              <p className="text-xs text-muted-foreground">Term overview: {(['published', 'approved', 'submitted', 'rejected', 'reopened', 'draft'] as SheetStatus[]).map((s) => `${STATUS_SHORT[s]} ${tally[s] ?? 0}`).join(' · ')} · Not started {tally.not_started ?? 0}</p>)}
          </div>)}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
