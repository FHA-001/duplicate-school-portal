import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { downloadCsv } from '@/lib/csv';
import { fetchAll } from '@/lib/fetch-all';
import { naira } from '@/lib/money';
import { ReceiptButton } from '@/components/finance/receipt-button';
import { termLabel, useTerms } from '@/hooks/use-school-data';
import { useTermFeeStatus } from '@/hooks/use-reports';

function Register({ termId }: { termId: string }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['receipt_register', termId], enabled: !!termId,
    queryFn: () => fetchAll<any>((f, t) => supabase.from('payments').select('id, receipt_number, received_on, amount, students(admission_number, profiles(full_name), classes(name))').eq('term_id', termId).order('received_on', { ascending: false }).order('id').range(f, t)),
  });
  const shown = useMemo(() => rows.filter((r) => (!from || r.received_on >= from) && (!to || r.received_on <= to)), [rows, from, to]);
  const total = shown.reduce((a, r) => a + Number(r.amount), 0);
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  if (error) return <p className="text-sm text-destructive">{errorMessage(error)}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2"><Label>From</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="space-y-2"><Label>To</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <Button variant="outline" disabled={!shown.length} onClick={() => downloadCsv('receipt-register.csv', ['Receipt', 'Date', 'Student', 'Admission no.', 'Class', 'Amount'], shown.map((r) => [r.receipt_number, r.received_on, r.students?.profiles?.full_name, r.students?.admission_number, r.students?.classes?.name, r.amount]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>
      </div>
      <Card><CardContent className="p-0 overflow-x-auto">
        {shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No receipts in this period.</p> : (
          <Table><TableHeader><TableRow><TableHead>Receipt</TableHead><TableHead>Date</TableHead><TableHead>Student</TableHead><TableHead>Class</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Receipt</TableHead></TableRow></TableHeader>
            <TableBody>{shown.map((r) => <TableRow key={r.id}><TableCell className="font-mono">{r.receipt_number}</TableCell><TableCell>{r.received_on}</TableCell><TableCell className="font-medium">{r.students?.profiles?.full_name}</TableCell><TableCell>{r.students?.classes?.name}</TableCell><TableCell className="text-right">{naira(r.amount)}</TableCell><TableCell className="text-right"><ReceiptButton paymentId={r.id} /></TableCell></TableRow>)}
              <TableRow className="font-semibold"><TableCell colSpan={4}>Total ({shown.length} receipts)</TableCell><TableCell className="text-right">{naira(total)}</TableCell><TableCell /></TableRow></TableBody></Table>)}
      </CardContent></Card>
    </div>
  );
}

function ByClass({ termId }: { termId: string }) {
  const { data, isLoading, error } = useTermFeeStatus(termId);
  if (isLoading) return <Loader2 className="w-5 h-5 animate-spin" />;
  if (error) return <p className="text-sm text-destructive">{errorMessage(error)}</p>;
  const rows = data?.classes ?? [];
  return (
    <div className="space-y-3">
      <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => downloadCsv('fees-by-class.csv', ['Class', 'Students', 'Expected', 'Paid', 'Outstanding', 'Collected %'], rows.map((r) => [r.class_name, r.students, r.expected, r.paid, r.balance, r.expected ? Math.round((r.paid / r.expected) * 100) : 0]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>
      <Card><CardContent className="p-0 overflow-x-auto">
        {rows.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No data for this term.</p> : (
          <Table><TableHeader><TableRow><TableHead>Class</TableHead><TableHead className="text-right">Students</TableHead><TableHead className="text-right">Expected</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Collected</TableHead></TableRow></TableHeader>
            <TableBody>{rows.map((r) => <TableRow key={r.class_id}><TableCell className="font-medium">{r.class_name}</TableCell><TableCell className="text-right">{r.students}</TableCell><TableCell className="text-right">{naira(r.expected)}</TableCell><TableCell className="text-right">{naira(r.paid)}</TableCell><TableCell className="text-right">{naira(r.balance)}</TableCell><TableCell className="text-right">{r.expected ? Math.round((r.paid / r.expected) * 100) : 0}%</TableCell></TableRow>)}</TableBody></Table>)}
      </CardContent></Card>
    </div>
  );
}

export default function AccountantFinancialReports() {
  const { data: terms = [] } = useTerms();
  const [termId, setTermId] = useState('');
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';
  return (
    <ProtectedRoute requiredRole="accountant">
      <DashboardLayout role="accountant">
        <PageHeader title="Financial Reports" subtitle="Collections by class and the receipt register" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Term</Label>
          <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue placeholder="Choose term" /></SelectTrigger><SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
        <Tabs defaultValue="class" className="space-y-4">
          <TabsList><TabsTrigger value="class">By class</TabsTrigger><TabsTrigger value="register">Receipt register</TabsTrigger></TabsList>
          <TabsContent value="class"><ByClass termId={effTerm} /></TabsContent>
          <TabsContent value="register"><Register termId={effTerm} /></TabsContent>
        </Tabs>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
