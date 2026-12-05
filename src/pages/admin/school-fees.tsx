import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';

export default function AdminSchoolFees() {
  const { data: classes = [] } = useClasses();
  const { data: terms = [] } = useTerms();
  const [classId, setClassId] = useState('');
  const { data: fees = [], isLoading, error } = useQuery({
    queryKey: ['fee_items_view', classId], enabled: !!classId,
    queryFn: async () => {
      const { data, error } = await supabase.from('fee_items').select('id, name, amount, term_id, is_active').eq('class_id', classId).order('created_at');
      if (error) throw error; return (data ?? []) as any[];
    },
  });
  const total = fees.filter((f) => f.is_active && !f.term_id).reduce((a, f) => a + Number(f.amount), 0);
  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="School Fees" subtitle="Fee schedule per class (managed by the accountant; view only)" />
        <div className="max-w-xs mb-4 space-y-2"><Label>Class</Label>
          <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
            <SelectContent>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
        {!classId ? <p className="text-sm text-muted-foreground">Choose a class to see its fees.</p> : (
          <Card><CardContent className="p-0 overflow-x-auto">
            {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
              : fees.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No fees have been set for this class yet.</p> : (
                <Table><TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Applies to</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>{fees.map((f) => (
                    <TableRow key={f.id}><TableCell className="font-medium">{f.name}</TableCell>
                      <TableCell className="text-sm">{f.term_id ? termLabel(terms.find((t) => t.id === f.term_id)!) : 'Every term'}</TableCell>
                      <TableCell className="text-right">{naira(f.amount)}</TableCell>
                      <TableCell><Badge variant={f.is_active ? 'default' : 'secondary'}>{f.is_active ? 'Active' : 'Inactive'}</Badge></TableCell></TableRow>))}</TableBody></Table>)}
          </CardContent></Card>)}
        {classId && fees.length > 0 && <p className="text-sm text-muted-foreground mt-3">Per-term total (items applying every term): <b>{naira(total)}</b></p>}
      </DashboardLayout>
    </ProtectedRoute>
  );
}
