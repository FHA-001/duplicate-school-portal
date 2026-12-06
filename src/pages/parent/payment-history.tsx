import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { CustomSessionGuard } from '@/components/shared/custom-session-guard';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { ReceiptButton } from '@/components/finance/receipt-button';
import { useMyChildren } from '@/hooks/use-my-children';

const ALL = '__all__';
export default function ParentPaymentHistory() {
  const { data: children = [] } = useMyChildren();
  const [childId, setChildId] = useState(ALL);
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['payment_history'],
    queryFn: async () => {
      const { data, error } = await supabase.from('payments')
        .select('id, student_id, amount, receipt_number, received_on, students(profiles(full_name)), terms(name, academic_sessions(name))')
        .order('received_on', { ascending: false });
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const shown = rows.filter((r) => childId === ALL || r.student_id === childId);
  const total = shown.reduce((a, r) => a + Number(r.amount), 0);
  return (
    <CustomSessionGuard role="parent">
      <DashboardLayout role="parent">
        <PageHeader title="Payment History" subtitle="Confirmed payments and receipt numbers" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Child</Label>
          <Select value={childId} onValueChange={setChildId}><SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All children</SelectItem>{children.map((c) => <SelectItem key={c.id} value={c.id}>{c.profiles?.full_name}</SelectItem>)}</SelectContent></Select></div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No confirmed payments yet.</p> : (
              <Table><TableHeader><TableRow><TableHead>Receipt no.</TableHead><TableHead>Date</TableHead><TableHead>Child</TableHead><TableHead>Term</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Receipt</TableHead></TableRow></TableHeader>
                <TableBody>{shown.map((r) => (
                  <TableRow key={r.id}><TableCell className="font-mono">{r.receipt_number}</TableCell><TableCell>{r.received_on}</TableCell>
                    <TableCell className="font-medium">{r.students?.profiles?.full_name}</TableCell><TableCell className="text-sm">{r.terms?.academic_sessions?.name} {r.terms?.name}</TableCell>
                    <TableCell className="text-right">{naira(r.amount)}</TableCell><TableCell className="text-right"><ReceiptButton paymentId={r.id} /></TableCell></TableRow>))}</TableBody></Table>)}
        </CardContent></Card>
        {shown.length > 0 && <p className="text-sm text-muted-foreground mt-3">Total confirmed: <b>{naira(total)}</b></p>}
      </DashboardLayout>
    </CustomSessionGuard>
  );
}
