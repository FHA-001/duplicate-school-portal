import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { SubmitPaymentDialog } from '@/components/finance/submit-payment-dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { ReceiptButton } from '@/components/finance/receipt-button';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { fetchFeeSummary, useMyChildren } from '@/hooks/use-my-children';

export default function ParentFees() {
  const { data: children = [], isLoading: loadingKids } = useMyChildren();
  const { data: terms = [] } = useTerms();
  const [childId, setChildId] = useState('');
  const [termId, setTermId] = useState('');
  const [paying, setPaying] = useState(false);
  useEffect(() => { if (!childId && children.length) setChildId(children[0].id); }, [children, childId]);
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';
  const child = children.find((c) => c.id === childId);

  const { data, isLoading, error } = useQuery({
    queryKey: ['fee_overview', childId, effTerm], enabled: !!child && !!effTerm,
    queryFn: async () => {
      const [summary, items, payments, accounts] = await Promise.all([
        fetchFeeSummary(childId, effTerm),
        supabase.from('fee_items').select('id, name, amount, term_id').eq('class_id', child!.class_id!).eq('is_active', true),
        supabase.from('payments').select('id, amount, receipt_number, received_on').eq('student_id', childId).eq('term_id', effTerm).order('received_on', { ascending: false }),
        supabase.from('payment_accounts').select('id, bank_name, account_name, account_number').eq('is_active', true),
      ]);
      for (const r of [items, payments, accounts]) if (r.error) throw r.error;
      return { summary, items: (items.data ?? []).filter((i: any) => !i.term_id || i.term_id === effTerm), payments: payments.data ?? [], accounts: accounts.data ?? [] };
    },
  });

  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title="School Fees" subtitle="Fees, payments and receipts for your children"
          actions={<Button onClick={() => setPaying(true)} disabled={children.length === 0}><Plus className="w-4 h-4 mr-2" />Submit payment proof</Button>} />
        {loadingKids ? <Loader2 className="w-5 h-5 animate-spin" /> : children.length === 0 ? <p className="text-sm text-muted-foreground">No children are linked to your account yet. Please contact the school.</p> : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 max-w-2xl">
              <div className="space-y-2"><Label>Child</Label>
                <Select value={childId} onValueChange={setChildId}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{children.map((c) => <SelectItem key={c.id} value={c.id}>{c.profiles?.full_name}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label>Term</Label>
                <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
            </div>
            {!child?.class_id ? <p className="text-sm text-muted-foreground">This child has not been placed in a class yet.</p>
              : isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : error ? <p className="text-sm text-destructive">{errorMessage(error)}</p> : data && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Card><CardContent className="p-5"><div className="text-sm text-muted-foreground">Total fees</div><div className="text-2xl font-bold">{naira(data.summary.fees_total)}</div></CardContent></Card>
                  <Card><CardContent className="p-5"><div className="text-sm text-muted-foreground">Paid</div><div className="text-2xl font-bold">{naira(data.summary.paid_total)}</div></CardContent></Card>
                  <Card><CardContent className="p-5"><div className="text-sm text-muted-foreground">Balance</div><div className={`text-2xl font-bold ${data.summary.balance > 0 ? 'text-destructive' : 'text-green-700'}`}>{naira(data.summary.balance)}</div></CardContent></Card>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card><CardHeader><CardTitle className="text-base">Fee breakdown</CardTitle></CardHeader><CardContent className="p-0 overflow-x-auto">
                    {data.items.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No fees have been set for this class yet.</p> : (
                      <Table><TableHeader><TableRow><TableHead>Item</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
                        <TableBody>{data.items.map((i: any) => <TableRow key={i.id}><TableCell>{i.name}</TableCell><TableCell className="text-right">{naira(i.amount)}</TableCell></TableRow>)}</TableBody></Table>)}
                  </CardContent></Card>
                  <Card><CardHeader><CardTitle className="text-base">Pay into</CardTitle></CardHeader><CardContent className="space-y-3">
                    {data.accounts.length === 0 ? <p className="text-sm text-muted-foreground">The school has not added bank details yet. Please contact the school.</p>
                      : data.accounts.map((a: any) => <div key={a.id} className="rounded-lg border p-3 text-sm"><div className="font-medium">{a.bank_name}</div><div>{a.account_name}</div><div className="font-mono text-base">{a.account_number}</div></div>)}
                  </CardContent></Card>
                </div>
                <Card><CardHeader><CardTitle className="text-base">Receipts for this term</CardTitle></CardHeader><CardContent className="p-0 overflow-x-auto">
                  {data.payments.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No confirmed payments yet.</p> : (
                    <Table><TableHeader><TableRow><TableHead>Receipt no.</TableHead><TableHead>Date</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Receipt</TableHead></TableRow></TableHeader>
                      <TableBody>{data.payments.map((p: any) => <TableRow key={p.id}><TableCell className="font-mono">{p.receipt_number}</TableCell><TableCell>{p.received_on}</TableCell><TableCell className="text-right">{naira(p.amount)}</TableCell><TableCell className="text-right"><ReceiptButton paymentId={p.id} /></TableCell></TableRow>)}</TableBody></Table>)}
                </CardContent></Card>
              </>)}
          </div>)}
        {paying && <SubmitPaymentDialog open children={children} defaultChildId={childId} defaultTermId={effTerm} onClose={() => setPaying(false)} />}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
