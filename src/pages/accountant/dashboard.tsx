import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Banknote, GraduationCap, Hourglass, Loader2, Wallet } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { StatTile } from '@/components/dashboard/stat-tile';
import { PaymentStatusBadge } from '@/components/finance/payment-status';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { naira } from '@/lib/money';
import { getTimeBasedGreeting } from '@/lib/greeting';
import { dateTime } from '@/lib/results';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useTermFeeStatus } from '@/hooks/use-reports';
import { useAuth } from '@/hooks/use-auth';

export default function AccountantDashboard() {
  const { identity } = useAuth();
  const { data: terms = [] } = useTerms();
  const term = terms.find((t) => t.is_current) ?? null;
  const { data: fee, isLoading } = useTermFeeStatus(term?.id ?? '');
  const { data: pending = [] } = useQuery({
    queryKey: ['payment_submissions', 'dashboard_pending'],
    queryFn: async () => {
      const { data, error } = await supabase.from('payment_submissions').select('id, amount, created_at, status, students(profiles(full_name))').eq('status', 'pending').order('created_at').limit(8);
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const { data: pendingCount = 0 } = useQuery({
    queryKey: ['payment_submissions', 'pending_total'],
    queryFn: async () => { const { count, error } = await supabase.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'); if (error) throw error; return count ?? 0; },
  });
  const expected = fee?.classes.reduce((a, c) => a + c.expected, 0) ?? 0;
  const paid = fee?.classes.reduce((a, c) => a + c.paid, 0) ?? 0;
  const owing = fee?.students.filter((s) => s.balance > 0).length ?? 0;
  const first = (identity?.full_name ?? '').split(' ')[0];
  return (
    <ProtectedRoute requiredRole="accountant">
      <DashboardLayout role="accountant">
        <PageHeader title={getTimeBasedGreeting(first || undefined)} subtitle={term ? `Current term: ${termLabel(term)}` : 'No current term is set yet'} />
        {isLoading && term ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile icon={Hourglass} label="Payments awaiting review" value={pendingCount} href="/accountant/payment-review" tone={pendingCount > 0 ? 'warn' : undefined} />
              <StatTile icon={Wallet} label="Collected this term" value={naira(paid)} tone="good" />
              <StatTile icon={Banknote} label="Expected this term" value={naira(expected)} />
              <StatTile icon={GraduationCap} label="Students with a balance" value={owing} href="/accountant/classes" />
            </div>
            <Card><CardHeader><CardTitle className="text-base">Waiting for review</CardTitle></CardHeader><CardContent className="p-0 overflow-x-auto">
              {pending.length === 0 ? <p className="p-5 text-sm text-muted-foreground">Nothing is waiting.</p> : (
                <Table><TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Submitted</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>{pending.map((p) => <TableRow key={p.id}><TableCell className="font-medium">{p.students?.profiles?.full_name}</TableCell><TableCell className="text-sm">{dateTime(p.created_at)}</TableCell><TableCell className="text-right">{naira(p.amount)}</TableCell><TableCell><PaymentStatusBadge status={p.status} /></TableCell></TableRow>)}</TableBody></Table>)}
              <div className="p-3"><Link href="/accountant/payment-review"><Button size="sm" variant="outline">Open Payment Review</Button></Link></div>
            </CardContent></Card>
          </div>)}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
