import { Link } from 'wouter';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Award, Banknote, GraduationCap, Hourglass, Loader2, Wallet } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { fetchFeeSummary, useMyChildren } from '@/hooks/use-my-children';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabaseClient';
import { naira } from '@/lib/money';
import { getTimeBasedGreeting } from '@/lib/greeting';

function Stat({ icon: Icon, label, value }: { icon: any; label: string; value: string | number }) {
  return (<Card><CardContent className="p-5 flex items-center gap-4">
    <div className="rounded-lg bg-primary/10 p-3"><Icon className="w-5 h-5 text-primary" /></div>
    <div><div className="text-2xl font-bold">{value}</div><div className="text-sm text-muted-foreground">{label}</div></div>
  </CardContent></Card>);
}

export default function ParentDashboard() {
  const { identity } = useAuth();
  const { data: children = [], isLoading } = useMyChildren();
  const summaries = useQueries({ queries: children.map((c) => ({ queryKey: ['child_fee_summary', c.id], queryFn: () => fetchFeeSummary(c.id) })) });
  const { data: pending = 0 } = useQuery({
    queryKey: ['payment_submissions', 'pending_count'],
    queryFn: async () => {
      const { count, error } = await supabase.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
      if (error) throw error; return count ?? 0;
    },
  });
  const outstanding = summaries.reduce((a, q) => a + (q.data?.balance && q.data.balance > 0 ? q.data.balance : 0), 0);
  const first = (identity?.full_name ?? '').split(' ')[0];

  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title={getTimeBasedGreeting(first || undefined)} subtitle="Your children's results and school fees at a glance" />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat icon={GraduationCap} label="My children" value={children.length} />
              <Stat icon={Wallet} label="Outstanding fees (current term)" value={naira(outstanding)} />
              <Stat icon={Hourglass} label="Payments awaiting review" value={pending} />
            </div>
            {children.length === 0 ? <p className="text-sm text-muted-foreground">No children are linked to your account yet. Please contact the school.</p> : (
              <div className="grid gap-4 md:grid-cols-2">
                {children.map((c, i) => {
                  const s = summaries[i]?.data;
                  return (
                    <Card key={c.id}><CardContent className="p-5 space-y-3">
                      <div><div className="text-lg font-semibold">{c.profiles?.full_name}</div><div className="text-sm text-muted-foreground">{c.classes?.name ?? 'No class'} · {c.admission_number}</div></div>
                      {s ? <div className="text-sm grid grid-cols-3 gap-2">
                        <div><div className="text-muted-foreground">Fees</div><b>{naira(s.fees_total)}</b></div>
                        <div><div className="text-muted-foreground">Paid</div><b>{naira(s.paid_total)}</b></div>
                        <div><div className="text-muted-foreground">Balance</div><b className={s.balance > 0 ? 'text-destructive' : ''}>{naira(s.balance)}</b></div>
                      </div> : <div className="text-sm text-muted-foreground">{summaries[i]?.isLoading ? 'Loading fees...' : 'Fee information unavailable (no current term set).'}</div>}
                      <div className="flex gap-2">
                        <Link href="/parent/grades"><Button size="sm" variant="outline"><Award className="w-4 h-4 mr-2" />Results</Button></Link>
                        <Link href="/parent/fees"><Button size="sm" variant="outline"><Banknote className="w-4 h-4 mr-2" />Fees</Button></Link>
                      </div>
                    </CardContent></Card>
                  );
                })}
              </div>)}
          </div>)}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
