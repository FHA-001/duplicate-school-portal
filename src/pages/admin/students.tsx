import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, Loader2, Pencil, Plus, Power, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { TempCredentials, TempPasswordDialog } from '@/components/shared/temp-password-dialog';
import { AddStudentDialog, StudentDraft, StudentFields, validateStudent } from '@/components/people/student-form';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { callFunction, errorMessage } from '@/lib/edge';
import { useClasses } from '@/hooks/use-school-data';

type StudentRow = {
  id: string; admission_number: string; class_id: string | null; lifecycle_status: 'active' | 'inactive' | 'graduated' | 'withdrawn';
  gender: string | null; date_of_birth: string | null; address: string | null; state_of_origin: string | null; lga_of_origin: string | null;
  weight: number | null; height: number | null;
  profiles: { full_name: string; username: string | null; phone: string | null; is_active: boolean } | null;
};
const STATUSES = ['active', 'inactive', 'graduated', 'withdrawn'] as const;
const ALL = '__all__';

export default function AdminStudents() {
  const qc = useQueryClient();
  const { data: classes = [] } = useClasses();
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; draft: StudentDraft } | null>(null);
  const [creds, setCreds] = useState<TempCredentials | null>(null);

  const { data: students = [], isLoading, error } = useQuery({
    queryKey: ['students'],
    queryFn: async () => {
      const { data, error } = await supabase.from('students')
        .select('id, admission_number, class_id, lifecycle_status, gender, date_of_birth, address, state_of_origin, lga_of_origin, weight, height, profiles(full_name, username, phone, is_active)')
        .order('admission_number').range(0, 1999);
      if (error) throw error;
      return (data ?? []) as unknown as StudentRow[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['students'] });
  const className = (id: string | null) => classes.find((c) => c.id === id)?.name ?? '-';

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) =>
      (classFilter === ALL || s.class_id === classFilter) &&
      (statusFilter === ALL || s.lifecycle_status === statusFilter) &&
      (!q || `${s.profiles?.full_name ?? ''} ${s.admission_number} ${s.profiles?.username ?? ''}`.toLowerCase().includes(q)));
  }, [students, query, classFilter, statusFilter]);

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => { const { error } = await supabase.from('students').update({ lifecycle_status: status }).eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Status updated.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({
    mutationFn: async (s: StudentRow) => {
      const r = await callFunction<{ temporary_password: string }>('reset-password', { user_id: s.id });
      return { s, r };
    },
    onSuccess: ({ s, r }) => setCreds({ name: s.profiles?.full_name ?? '', login: s.profiles?.username ?? s.admission_number, password: r.temporary_password, note: 'Password reset' }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setActive = useMutation({
    mutationFn: async (s: StudentRow) => callFunction('set-user-active', { user_id: s.id, active: !s.profiles?.is_active }),
    onSuccess: () => { toast.success('Account updated.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveEdit = useMutation({
    mutationFn: async ({ id, draft }: { id: string; draft: StudentDraft }) => {
      const problem = validateStudent(draft);
      if (problem) throw new Error(problem);
      const num = (v: string) => (v === '' ? null : Number(v));
      const p = await supabase.from('profiles').update({ full_name: draft.full_name.trim(), phone: draft.phone.trim() || null }).eq('id', id);
      if (p.error) throw p.error;
      const s = await supabase.from('students').update({
        admission_number: draft.admission_number.trim(), class_id: draft.class_id, gender: draft.gender || null, date_of_birth: draft.date_of_birth || null,
        address: draft.address.trim() || null, state_of_origin: draft.state_of_origin || null, lga_of_origin: draft.lga_of_origin || null,
        weight: num(draft.weight), height: num(draft.height),
      }).eq('id', id);
      if (s.error) throw new Error(s.error.code === '23505' ? 'That admission number is already used.' : s.error.message);
    },
    onSuccess: () => { toast.success('Student updated.'); setEditing(null); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const openEdit = (s: StudentRow) => setEditing({
    id: s.id,
    draft: {
      full_name: s.profiles?.full_name ?? '', class_id: s.class_id ?? '', admission_number: s.admission_number, gender: s.gender ?? '', date_of_birth: s.date_of_birth ?? '',
      address: s.address ?? '', state_of_origin: s.state_of_origin ?? '', lga_of_origin: s.lga_of_origin ?? '', weight: s.weight?.toString() ?? '', height: s.height?.toString() ?? '',
      phone: s.profiles?.phone ?? '',
    },
  });
  const activeClasses = classes.filter((c) => c.is_active);

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Students" subtitle="Add, search and manage student accounts"
          actions={<Button onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-2" />Add student</Button>} />

        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search by name, admission number or username" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select value={classFilter} onValueChange={setClassFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All classes</SelectItem>{classes.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All statuses</SelectItem>{STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
          </Select>
        </div>

        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{students.length ? 'No students match your filters.' : 'No students yet. Click “Add student”.'}</p>
            : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Name</TableHead><TableHead>Admission no.</TableHead><TableHead>Username</TableHead><TableHead>Class</TableHead><TableHead>Status</TableHead><TableHead>Login</TableHead><TableHead className="text-right">Actions</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {shown.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.profiles?.full_name}</TableCell>
                      <TableCell className="font-mono text-sm">{s.admission_number}</TableCell>
                      <TableCell className="font-mono text-sm">{s.profiles?.username ?? '-'}</TableCell>
                      <TableCell>{className(s.class_id)}</TableCell>
                      <TableCell>
                        <Select value={s.lifecycle_status} onValueChange={(v) => setStatus.mutate({ id: s.id, status: v })}>
                          <SelectTrigger className="h-8 w-32 capitalize"><SelectValue /></SelectTrigger>
                          <SelectContent>{STATUSES.map((x) => <SelectItem key={x} value={x} className="capitalize">{x}</SelectItem>)}</SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell><Badge variant={s.profiles?.is_active ? 'default' : 'destructive'}>{s.profiles?.is_active ? 'Enabled' : 'Disabled'}</Badge></TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => openEdit(s)}><Pencil className="w-4 h-4 mr-1" />Edit</Button>
                        <Button size="sm" variant="ghost" disabled={reset.isPending}
                          onClick={() => { if (confirm(`Reset the password for ${s.profiles?.full_name}? Their current password will stop working.`)) reset.mutate(s); }}><KeyRound className="w-4 h-4 mr-1" />Reset password</Button>
                        <Button size="sm" variant="ghost" disabled={setActive.isPending}
                          onClick={() => { if (confirm(`${s.profiles?.is_active ? 'Disable' : 'Enable'} the login for ${s.profiles?.full_name}?`)) setActive.mutate(s); }}><Power className="w-4 h-4 mr-1" />{s.profiles?.is_active ? 'Disable' : 'Enable'}</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>
        <p className="text-xs text-muted-foreground mt-3">Showing {shown.length} of {students.length} students.</p>

        <AddStudentDialog open={adding} classes={activeClasses} onClose={() => setAdding(false)}
          onCreated={(c) => { setCreds(c); refresh(); }} />

        <Dialog open={!!editing} onOpenChange={(o) => !o && !saveEdit.isPending && setEditing(null)}>
          <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Edit student</DialogTitle></DialogHeader>
            {editing && <StudentFields value={editing.draft} onChange={(draft) => setEditing({ ...editing, draft })} classes={classes} disabled={saveEdit.isPending} />}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)} disabled={saveEdit.isPending}>Cancel</Button>
              <Button onClick={() => editing && saveEdit.mutate(editing)} disabled={saveEdit.isPending}>{saveEdit.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save changes</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <TempPasswordDialog credentials={creds} onClose={() => setCreds(null)} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
