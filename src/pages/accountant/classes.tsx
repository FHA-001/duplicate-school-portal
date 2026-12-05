import { useMemo, useState } from 'react';
import { Download, Loader2, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { errorMessage } from '@/lib/edge';
import { downloadCsv } from '@/lib/csv';
import { naira } from '@/lib/money';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';
import { useTermFeeStatus } from '@/hooks/use-reports';

const ALL = '__all__';
export default function AccountantClasses() {
  const { data: terms = [] } = useTerms();
  const { data: classes = [] } = useClasses();
  const [termId, setTermId] = useState('');
  const [classId, setClassId] = useState(ALL);
  const [owingOnly, setOwingOnly] = useState(false);
  const [query, setQuery] = useState('');
  const effTerm = termId || (terms.find((t) => t.is_current) ?? terms[0])?.id || '';
  const { data, isLoading, error } = useTermFeeStatus(effTerm);
  const shown = useMemo(() => (data?.students ?? []).filter((s) =>
    (classId === ALL || s.class_id === classId) && (!owingOnly || s.balance > 0) &&
    (!query.trim() || `${s.name} ${s.admission}`.toLowerCase().includes(query.trim().toLowerCase()))), [data, classId, owingOnly, query]);
  const total = (k: 'expected' | 'paid' | 'balance') => shown.reduce((a, s) => a + s[k], 0);
  return (
    <ProtectedRoute requiredRole="accountant">
      <DashboardLayout role="accountant">
        <PageHeader title="Class Fees" subtitle="Fees, payments and balances for every student"
          actions={<Button variant="outline" disabled={!shown.length} onClick={() => downloadCsv('class-fees.csv', ['Student', 'Admission no.', 'Class', 'Fees', 'Paid', 'Balance'], shown.map((s) => [s.name, s.admission, s.class_name, s.expected, s.paid, s.balance]))}><Download className="w-4 h-4 mr-2" />Download CSV</Button>} />
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <div className="space-y-2 min-w-56"><Label>Term</Label>
            <Select value={effTerm} onValueChange={setTermId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2 min-w-44"><Label>Class</Label>
            <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={ALL}>All classes</SelectItem>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="relative flex-1 min-w-48 max-w-sm"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search student" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm pb-2"><input type="checkbox" checked={owingOnly} onChange={(e) => setOwingOnly(e.target.checked)} />Only students who owe</label>
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No students match.</p> : (
              <Table><TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Class</TableHead><TableHead className="text-right">Fees</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Balance</TableHead></TableRow></TableHeader>
                <TableBody>{shown.map((s) => (
                  <TableRow key={s.id}><TableCell><div className="font-medium">{s.name}</div><div className="text-xs font-mono text-muted-foreground">{s.admission}</div></TableCell><TableCell>{s.class_name}</TableCell>
                    <TableCell className="text-right">{naira(s.expected)}</TableCell><TableCell className="text-right">{naira(s.paid)}</TableCell>
                    <TableCell className={`text-right font-medium ${s.balance > 0 ? 'text-destructive' : 'text-green-700'}`}>{naira(s.balance)}</TableCell></TableRow>))}
                  <TableRow className="font-semibold"><TableCell colSpan={2}>Total ({shown.length})</TableCell><TableCell className="text-right">{naira(total('expected'))}</TableCell><TableCell className="text-right">{naira(total('paid'))}</TableCell><TableCell className="text-right">{naira(total('balance'))}</TableCell></TableRow></TableBody></Table>)}
        </CardContent></Card>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
