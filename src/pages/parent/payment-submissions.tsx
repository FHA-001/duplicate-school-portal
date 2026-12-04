import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { SubmitPaymentDialog } from '@/components/finance/submit-payment-dialog';
import { ProofLink } from '@/components/finance/proof-link';
import { PaymentStatusBadge } from '@/components/finance/payment-status';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { dateTime } from '@/lib/results';
import { useMyChildren } from '@/hooks/use-my-children';

export default function ParentPaymentSubmissions() {
  const { data: children = [] } = useMyChildren();
  const [open, setOpen] = useState(false);
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['payment_submissions', 'mine'],
    queryFn: async () => {
      const { data, error } = await supabase.from('payment_submissions')
        .select('id, amount, payment_date, method, reference, status, accountant_remarks, proof_path, created_at, students(profiles(full_name)), terms(name, academic_sessions(name))')
        .order('created_at', { ascending: false });
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title="Payment Submissions" subtitle="Proofs of payment you have sent to the school"
          actions={<Button onClick={() => setOpen(true)} disabled={children.length === 0}><Plus className="w-4 h-4 mr-2" />New submission</Button>} />
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">You have not submitted any payment yet.</p> : (
              <Table><TableHeader><TableRow><TableHead>Submitted</TableHead><TableHead>Child</TableHead><TableHead>Term</TableHead><TableHead>Method</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead>Proof</TableHead></TableRow></TableHeader>
                <TableBody>{rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm">{dateTime(r.created_at)}</TableCell>
                    <TableCell className="font-medium">{r.students?.profiles?.full_name}</TableCell>
                    <TableCell className="text-sm">{r.terms?.academic_sessions?.name} {r.terms?.name}</TableCell>
                    <TableCell className="text-sm">{r.method}{r.reference ? <div className="text-xs text-muted-foreground">{r.reference}</div> : null}</TableCell>
                    <TableCell className="text-right">{naira(r.amount)}</TableCell>
                    <TableCell><PaymentStatusBadge status={r.status} />{r.accountant_remarks && <div className="text-xs text-muted-foreground mt-1 max-w-48">{r.accountant_remarks}</div>}</TableCell>
                    <TableCell><ProofLink path={r.proof_path} /></TableCell>
                  </TableRow>))}</TableBody></Table>)}
        </CardContent></Card>
        {open && <SubmitPaymentDialog open children={children} onClose={() => setOpen(false)} />}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
