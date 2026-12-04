import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, Loader2, Plus, Power, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { TempCredentials, TempPasswordDialog } from '@/components/shared/temp-password-dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { callFunction, errorMessage } from '@/lib/edge';
import { useAuth } from '@/hooks/use-auth';

type Staff = { id: string; role: 'teacher' | 'accountant' | 'admin'; full_name: string; username: string | null; email: string | null; phone: string | null; is_active: boolean };
const ROLE_LABEL = { teacher: 'Teacher', accountant: 'Accountant', admin: 'Admin' } as const;
const ALL = '__all__';
type Draft = { role: 'teacher' | 'accountant'; full_name: string; email: string; username: string; phone: string; staff_no: string };
const empty: Draft = { role: 'teacher', full_name: '', email: '', username: '', phone: '', staff_no: '' };

export default function AdminTeachers() {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState(ALL);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [creds, setCreds] = useState<TempCredentials | null>(null);

  const { data: staff = [], isLoading, error } = useQuery({
    queryKey: ['staff'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('id, role, full_name, username, email, phone, is_active').in('role', ['teacher', 'accountant', 'admin']).order('full_name');
      if (error) throw error;
      return (data ?? []) as Staff[];
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['staff'] }); qc.invalidateQueries({ queryKey: ['teacher_options'] }); };

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return staff.filter((s) => (roleFilter === ALL || s.role === roleFilter) && (!q || `${s.full_name} ${s.email ?? ''} ${s.username ?? ''}`.toLowerCase().includes(q)));
  }, [staff, query, roleFilter]);

  const create = useMutation({
    mutationFn: async (d: Draft) => {
      if (d.full_name.trim().length < 2) throw new Error('Enter the full name.');
      if (!d.email.trim() && !d.username.trim()) throw new Error('Enter an email address or a username for sign-in.');
      return callFunction<{ email: string; username: string | null; temporary_password: string }>('create-user', {
        role: d.role, full_name: d.full_name.trim(), email: d.email.trim() || undefined, username: d.username.trim() || undefined,
        phone: d.phone.trim() || undefined, staff_no: d.staff_no.trim() || undefined,
      });
    },
    onSuccess: (r, d) => { toast.success(`${ROLE_LABEL[d.role]} account created.`); setCreds({ name: d.full_name.trim(), login: r.username || r.email, password: r.temporary_password, note: 'Account created' }); setDraft(null); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({
    mutationFn: async (s: Staff) => ({ s, r: await callFunction<{ temporary_password: string }>('reset-password', { user_id: s.id }) }),
    onSuccess: ({ s, r }) => setCreds({ name: s.full_name, login: s.username || s.email || '', password: r.temporary_password, note: 'Password reset' }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setActive = useMutation({
    mutationFn: async (s: Staff) => callFunction('set-user-active', { user_id: s.id, active: !s.is_active }),
    onSuccess: () => { toast.success('Account updated.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Teachers & Staff" subtitle="Teacher and accountant accounts"
          actions={<Button onClick={() => setDraft({ ...empty })}><Plus className="w-4 h-4 mr-2" />Add staff</Button>} />
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-56 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search by name, email or username" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All roles</SelectItem><SelectItem value="teacher">Teachers</SelectItem><SelectItem value="accountant">Accountants</SelectItem><SelectItem value="admin">Admins</SelectItem></SelectContent>
          </Select>
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No staff found.</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Role</TableHead><TableHead>Sign-in</TableHead><TableHead>Phone</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {shown.map((s) => {
                    const self = s.id === identity?.profile_id;
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">{s.full_name}{self && <span className="text-xs text-muted-foreground"> (you)</span>}</TableCell>
                        <TableCell><Badge variant="secondary">{ROLE_LABEL[s.role]}</Badge></TableCell>
                        <TableCell className="text-sm">{s.username || s.email}</TableCell>
                        <TableCell className="text-sm">{s.phone ?? '-'}</TableCell>
                        <TableCell><Badge variant={s.is_active ? 'default' : 'destructive'}>{s.is_active ? 'Enabled' : 'Disabled'}</Badge></TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {!self && <>
                            <Button size="sm" variant="ghost" disabled={reset.isPending} onClick={() => { if (confirm(`Reset the password for ${s.full_name}? Their current password will stop working.`)) reset.mutate(s); }}><KeyRound className="w-4 h-4 mr-1" />Reset password</Button>
                            <Button size="sm" variant="ghost" disabled={setActive.isPending} onClick={() => { if (confirm(`${s.is_active ? 'Disable' : 'Enable'} the login for ${s.full_name}?`)) setActive.mutate(s); }}><Power className="w-4 h-4 mr-1" />{s.is_active ? 'Disable' : 'Enable'}</Button>
                          </>}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>

        <Dialog open={!!draft} onOpenChange={(o) => !o && !create.isPending && setDraft(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Add staff</DialogTitle><DialogDescription>A unique temporary password is generated. You will see it once after saving.</DialogDescription></DialogHeader>
            {draft && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label>Role</Label>
                  <Select value={draft.role} onValueChange={(v) => setDraft({ ...draft, role: v as Draft['role'] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="teacher">Teacher</SelectItem><SelectItem value="accountant">Accountant</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label>Staff number</Label><Input value={draft.staff_no} onChange={(e) => setDraft({ ...draft, staff_no: e.target.value })} /></div>
                <div className="space-y-2 sm:col-span-2"><Label>Full name *</Label><Input value={draft.full_name} onChange={(e) => setDraft({ ...draft, full_name: e.target.value })} /></div>
                <div className="space-y-2"><Label>Email</Label><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} /></div>
                <div className="space-y-2"><Label>Username (if no email)</Label><Input value={draft.username} onChange={(e) => setDraft({ ...draft, username: e.target.value })} /></div>
                <div className="space-y-2 sm:col-span-2"><Label>Phone</Label><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} /></div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDraft(null)} disabled={create.isPending}>Cancel</Button>
              <Button onClick={() => draft && create.mutate(draft)} disabled={create.isPending}>{create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create account</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <TempPasswordDialog credentials={creds} onClose={() => setCreds(null)} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
