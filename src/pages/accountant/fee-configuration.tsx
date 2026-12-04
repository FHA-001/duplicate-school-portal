import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { naira } from '@/lib/money';
import { termLabel, useClasses, useTerms } from '@/hooks/use-school-data';

type Fee = { id: string; class_id: string; term_id: string | null; name: string; amount: number; is_active: boolean };
type Account = { id: string; bank_name: string; account_name: string; account_number: string; is_active: boolean };
const EVERY = '__every__';

function FeeItems() {
  const qc = useQueryClient();
  const { data: classes = [] } = useClasses();
  const { data: terms = [] } = useTerms();
  const [classId, setClassId] = useState('');
  const [editing, setEditing] = useState<(Partial<Fee> & { amountText?: string }) | null>(null);
  const key = ['fee_items', classId];
  const { data: fees = [], isLoading } = useQuery({
    queryKey: key, enabled: !!classId,
    queryFn: async () => { const { data, error } = await supabase.from('fee_items').select('id, class_id, term_id, name, amount, is_active').eq('class_id', classId).order('created_at'); if (error) throw error; return (data ?? []).map((f: any) => ({ ...f, amount: Number(f.amount) })) as Fee[]; },
  });
  const save = useMutation({
    mutationFn: async (f: Partial<Fee> & { amountText?: string }) => {
      const name = (f.name ?? '').trim(); const amount = Number(f.amountText ?? f.amount);
      if (!name) throw new Error('Enter the fee name.');
      if (!(amount >= 0) || Number.isNaN(amount)) throw new Error('Enter a valid amount.');
      const row = { class_id: classId, name, amount, term_id: f.term_id ?? null };
      const { error } = f.id ? await supabase.from('fee_items').update(row).eq('id', f.id) : await supabase.from('fee_items').insert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Fee saved.'); setEditing(null); qc.invalidateQueries({ queryKey: key }); }, onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: async (f: Fee) => { const { error } = await supabase.from('fee_items').update({ is_active: !f.is_active }).eq('id', f.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: (e) => toast.error(errorMessage(e)),
  });
  const total = fees.filter((f) => f.is_active && !f.term_id).reduce((a, f) => a + f.amount, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2 min-w-56"><Label>Class</Label>
          <Select value={classId} onValueChange={setClassId}><SelectTrigger><SelectValue placeholder="Choose class" /></SelectTrigger>
            <SelectContent>{classes.filter((c) => c.is_active).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div>
        {classId && <Button onClick={() => setEditing({ name: '', amountText: '', term_id: null })}><Plus className="w-4 h-4 mr-2" />Add fee item</Button>}
      </div>
      {!classId ? <p className="text-sm text-muted-foreground">Choose a class to see and edit its fees.</p> : (
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : fees.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No fees set for this class yet.</p> : (
            <Table><TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Applies to</TableHead><TableHead className="text-right">Amount</TableHead><TableHead>Active</TableHead><TableHead className="text-right">Edit</TableHead></TableRow></TableHeader>
              <TableBody>{fees.map((f) => (
                <TableRow key={f.id}><TableCell className="font-medium">{f.name}</TableCell>
                  <TableCell className="text-sm">{f.term_id ? termLabel(terms.find((t) => t.id === f.term_id)!) : 'Every term'}</TableCell>
                  <TableCell className="text-right">{naira(f.amount)}</TableCell>
                  <TableCell><Switch checked={f.is_active} onCheckedChange={() => toggle.mutate(f)} aria-label="Active" /></TableCell>
                  <TableCell className="text-right"><Button size="icon" variant="ghost" aria-label="Edit fee" onClick={() => setEditing({ ...f, amountText: String(f.amount) })}><Pencil className="w-4 h-4" /></Button></TableCell></TableRow>))}</TableBody></Table>)}
        </CardContent></Card>)}
      {classId && fees.length > 0 && <p className="text-sm text-muted-foreground">Per-term total (items that apply every term): <b>{naira(total)}</b></p>}
      <Dialog open={!!editing} onOpenChange={(o) => !o && !save.isPending && setEditing(null)}>
        <DialogContent><DialogHeader><DialogTitle>{editing?.id ? 'Edit fee item' : 'Add fee item'}</DialogTitle></DialogHeader>
          {editing && <div className="space-y-4">
            <div className="space-y-2"><Label>Name</Label><Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Tuition" /></div>
            <div className="space-y-2"><Label>Amount (₦)</Label><Input inputMode="decimal" value={editing.amountText ?? ''} onChange={(e) => setEditing({ ...editing, amountText: e.target.value })} /></div>
            <div className="space-y-2"><Label>Applies to</Label>
              <Select value={editing.term_id ?? EVERY} onValueChange={(v) => setEditing({ ...editing, term_id: v === EVERY ? null : v })}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={EVERY}>Every term</SelectItem>{terms.map((t) => <SelectItem key={t.id} value={t.id}>{termLabel(t)} only</SelectItem>)}</SelectContent></Select></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)} disabled={save.isPending}>Cancel</Button>
            <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BankAccounts() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['payment_accounts'],
    queryFn: async () => { const { data, error } = await supabase.from('payment_accounts').select('id, bank_name, account_name, account_number, is_active').order('bank_name'); if (error) throw error; return (data ?? []) as Account[]; },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['payment_accounts'] });
  const save = useMutation({
    mutationFn: async (a: Partial<Account>) => {
      const row = { bank_name: (a.bank_name ?? '').trim(), account_name: (a.account_name ?? '').trim(), account_number: (a.account_number ?? '').trim() };
      if (!row.bank_name || !row.account_name || !/^\d{6,20}$/.test(row.account_number)) throw new Error('Enter the bank, the account name and a numeric account number.');
      const { error } = a.id ? await supabase.from('payment_accounts').update(row).eq('id', a.id) : await supabase.from('payment_accounts').insert(row);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Saved.'); setEditing(null); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: async (a: Account) => { const { error } = await supabase.from('payment_accounts').update({ is_active: !a.is_active }).eq('id', a.id); if (error) throw error; },
    onSuccess: refresh, onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('payment_accounts').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Removed.'); refresh(); }, onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing({ bank_name: '', account_name: '', account_number: '' })}><Plus className="w-4 h-4 mr-2" />Add bank account</Button>
      <Card><CardContent className="p-0 overflow-x-auto">
        {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : accounts.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No bank accounts yet. Parents see these when paying.</p> : (
          <Table><TableHeader><TableRow><TableHead>Bank</TableHead><TableHead>Account name</TableHead><TableHead>Account number</TableHead><TableHead>Shown to parents</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>{accounts.map((a) => (
              <TableRow key={a.id}><TableCell className="font-medium">{a.bank_name}</TableCell><TableCell>{a.account_name}</TableCell><TableCell className="font-mono">{a.account_number}</TableCell>
                <TableCell><Switch checked={a.is_active} onCheckedChange={() => toggle.mutate(a)} aria-label="Shown to parents" /></TableCell>
                <TableCell className="text-right whitespace-nowrap"><Button size="icon" variant="ghost" aria-label="Edit account" onClick={() => setEditing(a)}><Pencil className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete account" onClick={() => { if (confirm('Delete this bank account?')) remove.mutate(a.id); }}><Trash2 className="w-4 h-4" /></Button></TableCell></TableRow>))}</TableBody></Table>)}
      </CardContent></Card>
      <Dialog open={!!editing} onOpenChange={(o) => !o && !save.isPending && setEditing(null)}>
        <DialogContent><DialogHeader><DialogTitle>{editing?.id ? 'Edit bank account' : 'Add bank account'}</DialogTitle></DialogHeader>
          {editing && <div className="space-y-4">
            <div className="space-y-2"><Label>Bank</Label><Input value={editing.bank_name ?? ''} onChange={(e) => setEditing({ ...editing, bank_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Account name</Label><Input value={editing.account_name ?? ''} onChange={(e) => setEditing({ ...editing, account_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Account number</Label><Input inputMode="numeric" value={editing.account_number ?? ''} onChange={(e) => setEditing({ ...editing, account_number: e.target.value })} /></div>
          </div>}
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)} disabled={save.isPending}>Cancel</Button>
            <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AccountantFeeConfiguration() {
  return (
    <ProtectedRoute requiredRole="accountant">
      <DashboardLayout role="accountant">
        <PageHeader title="Fee Configuration" subtitle="Fees for each class and the school bank accounts parents pay into" />
        <Tabs defaultValue="fees" className="space-y-4">
          <TabsList><TabsTrigger value="fees">Class fees</TabsTrigger><TabsTrigger value="accounts">Bank accounts</TabsTrigger></TabsList>
          <TabsContent value="fees"><FeeItems /></TabsContent>
          <TabsContent value="accounts"><BankAccounts /></TabsContent>
        </Tabs>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
