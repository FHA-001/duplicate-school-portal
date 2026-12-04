import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { ProofLink } from '@/components/finance/proof-link';
import { PaymentStatusBadge } from '@/components/finance/payment-status';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { dateTime } from '@/lib/results';

type Row = { id: string; amount: number; payment_date: string; method: string; bank_name: string | null; reference: string | null; status: 'pending' | 'approved' | 'rejected';
  accountant_remarks: string | null; proof_path: string | null; created_at: string;
  students: { admission_number: string; profiles: { full_name: string } | null; classes: { name: string } | null } | null;
  parents: { profiles: { full_name: string } | null } | null; terms: { name: string; academic_sessions: { name: string } | null } | null };
const TABS = ['pending', 'approved', 'rejected'] as const;

export default function AccountantPaymentReview() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]>('pending');
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [remarks, setRemarks] = useState('');

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['payment_submissions', 'review'],
    queryFn: async () => {
      const { data, error } = await supabase.from('payment_submissions')
        .select('id, amount, payment_date, method, bank_name, reference, status, accountant_remarks, proof_path, created_at, students(admission_number, profiles(full_name), classes(name)), parents(profiles(full_name)), terms(name, academic_sessions(name))')
        .order('created_at', { ascending: false }).limit(500);
      if (error) throw error; return (data ?? []) as unknown as Row[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['payment_submissions'] });
  const counts = { pending: 0, approved: 0, rejected: 0 } as Record<string, number>;
  rows.forEach((r) => { counts[r.status]++; });
  const shown = rows.filter((r) => r.status === tab);

  const approve = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('review_payment_submission', { p_id: id, p_approve: true, p_remarks: null });
      if (error) throw error; return data as { receipt_number: string };
    },
    onSuccess: (r) => { toast.success(`Approved. Receipt ${r.receipt_number}`); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) => {
      const { error } = await supabase.rpc('review_payment_submission', { p_id: id, p_approve: false, p_remarks: text }); if (error) throw error;
    },
    onSuccess: () => { toast.success('Payment rejected.'); setRejecting(null); setRemarks(''); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="accountant">
      <DashboardLayout role="accountant">
        <PageHeader title="Payment Review" subtitle="Check proofs of payment sent by parents, then approve or reject" />
        <div className="flex gap-2 mb-4">
          {TABS.map((t) => (<button key={t} onClick={() => setTab(t)} className={`rounded-lg border px-3 py-2 text-sm capitalize ${tab === t ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted'}`}>{t} <span className="ml-1 text-muted-foreground">{counts[t]}</span></button>))}
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{tab === 'pending' ? 'Nothing is waiting for review.' : `No ${tab} payments.`}</p> : (
              <Table><TableHeader><TableRow><TableHead>Submitted</TableHead><TableHead>Student</TableHead><TableHead>Paid by</TableHead><TableHead>Term</TableHead><TableHead>Details</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>{shown.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm">{dateTime(r.created_at)}</TableCell>
                    <TableCell><div className="font-medium">{r.students?.profiles?.full_name}</div><div className="text-xs text-muted-foreground">{r.students?.classes?.name} · {r.students?.admission_number}</div></TableCell>
                    <TableCell className="text-sm">{r.parents?.profiles?.full_name ?? '-'}</TableCell>
                    <TableCell className="text-sm">{r.terms?.academic_sessions?.name} {r.terms?.name}</TableCell>
                    <TableCell className="text-sm">{r.method} · paid {r.payment_date}{r.bank_name ? <div className="text-xs text-muted-foreground">{r.bank_name}</div> : null}{r.reference ? <div className="text-xs text-muted-foreground">Ref: {r.reference}</div> : null}</TableCell>
                    <TableCell className="text-right font-medium">{naira(r.amount)}</TableCell>
                    <TableCell><PaymentStatusBadge status={r.status} />{r.accountant_remarks && <div className="text-xs text-muted-foreground mt-1 max-w-40">{r.accountant_remarks}</div>}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <ProofLink path={r.proof_path} />
                      {r.status === 'pending' && <>
                        <Button size="sm" variant="ghost" disabled={approve.isPending} onClick={() => { if (confirm(`Approve ${naira(r.amount)} for ${r.students?.profiles?.full_name}? A receipt number will be issued.`)) approve.mutate(r.id); }}><CheckCircle2 className="w-4 h-4 mr-1" />Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setRejecting(r); setRemarks(''); }}><XCircle className="w-4 h-4 mr-1" />Reject</Button></>}
                    </TableCell>
                  </TableRow>))}</TableBody></Table>)}
        </CardContent></Card>

        <Dialog open={!!rejecting} onOpenChange={(o) => !o && !reject.isPending && setRejecting(null)}>
          <DialogContent><DialogHeader><DialogTitle>Reject payment</DialogTitle>
            <DialogDescription>{rejecting?.students?.profiles?.full_name} · {rejecting ? naira(rejecting.amount) : ''}. The parent will see your reason.</DialogDescription></DialogHeader>
            <div className="space-y-2"><Label>Reason (required)</Label><Textarea rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. The amount on the teller does not match" /></div>
            <DialogFooter><Button variant="outline" onClick={() => setRejecting(null)} disabled={reject.isPending}>Cancel</Button>
              <Button variant="destructive" disabled={reject.isPending || remarks.trim().length < 3} onClick={() => rejecting && reject.mutate({ id: rejecting.id, text: remarks.trim() })}>{reject.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Reject</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
