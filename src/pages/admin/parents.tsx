import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { KeyRound, Link2, Loader2, Plus, Power, Search, X } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { TempCredentials, TempPasswordDialog } from '@/components/shared/temp-password-dialog';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { callFunction, errorMessage } from '@/lib/edge';
import { fetchAll } from '@/lib/fetch-all';

type Link = { id: string; student_id: string; relationship: string | null };
type ParentRow = { id: string; full_name: string; username: string | null; email: string | null; phone: string | null; is_active: boolean; links: Link[] };
type StudentOpt = { id: string; admission_number: string; name: string };

function useStudentOptions() {
  return useQuery({
    queryKey: ['student_options'],
    queryFn: async (): Promise<StudentOpt[]> => {
      const data = await fetchAll<any>((f, t) => supabase.from('students').select('id, admission_number, profiles(full_name)').order('admission_number').range(f, t));
      return (data as any[]).map((s) => ({ id: s.id, admission_number: s.admission_number, name: s.profiles?.full_name ?? '' }));
    },
  });
}

function StudentPicker({ options, selected, onToggle, exclude = [] }: { options: StudentOpt[]; selected: string[]; onToggle: (id: string) => void; exclude?: string[] }) {
  const [q, setQ] = useState('');
  const list = options.filter((o) => !exclude.includes(o.id) && `${o.name} ${o.admission_number}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50);
  return (
    <div className="space-y-2">
      <Input placeholder="Search student by name or admission number" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-48 overflow-y-auto rounded-lg border divide-y">
        {list.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No students found.</p> : list.map((o) => (
          <label key={o.id} className="flex items-center gap-3 p-2 text-sm cursor-pointer hover:bg-muted/50">
            <input type="checkbox" checked={selected.includes(o.id)} onChange={() => onToggle(o.id)} />
            <span className="font-medium">{o.name}</span><span className="text-muted-foreground font-mono text-xs">{o.admission_number}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export default function AdminParents() {
  const qc = useQueryClient();
  const { data: studentOptions = [] } = useStudentOptions();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<null | { full_name: string; email: string; username: string; phone: string; address: string; occupation: string; relationship: string; student_ids: string[] }>(null);
  const [managing, setManaging] = useState<ParentRow | null>(null);
  const [linkPick, setLinkPick] = useState<string[]>([]);
  const [creds, setCreds] = useState<TempCredentials | null>(null);

  const { data: parents = [], isLoading, error } = useQuery({
    queryKey: ['parents'],
    queryFn: async () => {
      const [p, l] = await Promise.all([
        supabase.from('profiles').select('id, full_name, username, email, phone, is_active').eq('role', 'parent').order('full_name'),
        supabase.from('parent_students').select('id, parent_id, student_id, relationship'),
      ]);
      if (p.error) throw p.error;
      if (l.error) throw l.error;
      const byParent = new Map<string, Link[]>();
      (l.data ?? []).forEach((x: any) => byParent.set(x.parent_id, [...(byParent.get(x.parent_id) ?? []), x]));
      return (p.data ?? []).map((x: any) => ({ ...x, links: byParent.get(x.id) ?? [] })) as ParentRow[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['parents'] });
  const nameOf = (id: string) => studentOptions.find((s) => s.id === id);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return parents.filter((p) => !q || `${p.full_name} ${p.email ?? ''} ${p.username ?? ''} ${p.phone ?? ''}`.toLowerCase().includes(q));
  }, [parents, query]);
  // keep the open dialog in sync after link changes
  const managed = managing ? parents.find((p) => p.id === managing.id) ?? managing : null;

  const create = useMutation({
    mutationFn: async (d: NonNullable<typeof adding>) => {
      if (d.full_name.trim().length < 2) throw new Error('Enter the parent’s full name.');
      if (!d.email.trim() && !d.username.trim()) throw new Error('Enter an email address or a username for sign-in.');
      return callFunction<{ email: string; username: string | null; temporary_password: string }>('create-user', {
        role: 'parent', full_name: d.full_name.trim(), email: d.email.trim() || undefined, username: d.username.trim() || undefined, phone: d.phone.trim() || undefined,
        parent: { address: d.address, occupation: d.occupation, relationship: d.relationship, student_ids: d.student_ids },
      });
    },
    onSuccess: (r, d) => { toast.success('Parent account created.'); setCreds({ name: d.full_name.trim(), login: r.username || r.email, password: r.temporary_password, note: 'Parent account created' }); setAdding(null); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const link = useMutation({
    mutationFn: async ({ parent, ids }: { parent: string; ids: string[] }) => {
      const { error } = await supabase.from('parent_students').insert(ids.map((student_id) => ({ parent_id: parent, student_id })));
      if (error) throw new Error(error.code === '23505' ? 'One of these children is already linked.' : error.message);
    },
    onSuccess: () => { toast.success('Children linked.'); setLinkPick([]); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const unlink = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('parent_students').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Link removed.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reset = useMutation({
    mutationFn: async (p: ParentRow) => ({ p, r: await callFunction<{ temporary_password: string }>('reset-password', { user_id: p.id }) }),
    onSuccess: ({ p, r }) => setCreds({ name: p.full_name, login: p.username || p.email || '', password: r.temporary_password, note: 'Password reset' }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setActive = useMutation({
    mutationFn: async (p: ParentRow) => callFunction('set-user-active', { user_id: p.id, active: !p.is_active }),
    onSuccess: () => { toast.success('Account updated.'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Parents" subtitle="Parent accounts and the children linked to them"
          actions={<Button onClick={() => setAdding({ full_name: '', email: '', username: '', phone: '', address: '', occupation: '', relationship: '', student_ids: [] })}><Plus className="w-4 h-4 mr-2" />Add parent</Button>} />
        <div className="relative max-w-md mb-4">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search by name, email, username or phone" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No parents found.</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Sign-in</TableHead><TableHead>Children</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {shown.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-medium">{p.full_name}<div className="text-xs text-muted-foreground">{p.phone}</div></TableCell>
                      <TableCell className="text-sm">{p.username || p.email}</TableCell>
                      <TableCell className="text-sm">{p.links.length === 0 ? <span className="text-muted-foreground">None linked</span> : p.links.map((l) => nameOf(l.student_id)?.name ?? '…').join(', ')}</TableCell>
                      <TableCell><Badge variant={p.is_active ? 'default' : 'destructive'}>{p.is_active ? 'Enabled' : 'Disabled'}</Badge></TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => { setManaging(p); setLinkPick([]); }}><Link2 className="w-4 h-4 mr-1" />Children</Button>
                        <Button size="sm" variant="ghost" disabled={reset.isPending} onClick={() => { if (confirm(`Reset the password for ${p.full_name}? Their current password will stop working.`)) reset.mutate(p); }}><KeyRound className="w-4 h-4 mr-1" />Reset password</Button>
                        <Button size="sm" variant="ghost" disabled={setActive.isPending} onClick={() => { if (confirm(`${p.is_active ? 'Disable' : 'Enable'} the login for ${p.full_name}?`)) setActive.mutate(p); }}><Power className="w-4 h-4 mr-1" />{p.is_active ? 'Disable' : 'Enable'}</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>

        <Dialog open={!!adding} onOpenChange={(o) => !o && !create.isPending && setAdding(null)}>
          <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Add parent</DialogTitle><DialogDescription>A unique temporary password is generated. You will see it once after saving.</DialogDescription></DialogHeader>
            {adding && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><Label>Full name *</Label><Input value={adding.full_name} onChange={(e) => setAdding({ ...adding, full_name: e.target.value })} /></div>
                <div className="space-y-2"><Label>Email</Label><Input type="email" value={adding.email} onChange={(e) => setAdding({ ...adding, email: e.target.value })} /></div>
                <div className="space-y-2"><Label>Username (if no email)</Label><Input value={adding.username} onChange={(e) => setAdding({ ...adding, username: e.target.value })} /></div>
                <div className="space-y-2"><Label>Phone</Label><Input value={adding.phone} onChange={(e) => setAdding({ ...adding, phone: e.target.value })} /></div>
                <div className="space-y-2"><Label>Relationship</Label><Input placeholder="e.g. Mother" value={adding.relationship} onChange={(e) => setAdding({ ...adding, relationship: e.target.value })} /></div>
                <div className="space-y-2"><Label>Occupation</Label><Input value={adding.occupation} onChange={(e) => setAdding({ ...adding, occupation: e.target.value })} /></div>
                <div className="space-y-2"><Label>Address</Label><Input value={adding.address} onChange={(e) => setAdding({ ...adding, address: e.target.value })} /></div>
                <div className="space-y-2 sm:col-span-2"><Label>Link children ({adding.student_ids.length} selected)</Label>
                  <StudentPicker options={studentOptions} selected={adding.student_ids} onToggle={(id) => setAdding({ ...adding, student_ids: toggle(adding.student_ids, id) })} /></div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setAdding(null)} disabled={create.isPending}>Cancel</Button>
              <Button onClick={() => adding && create.mutate(adding)} disabled={create.isPending}>{create.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Create account</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={!!managed} onOpenChange={(o) => !o && setManaging(null)}>
          <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Children of {managed?.full_name}</DialogTitle><DialogDescription>Only linked children are visible to this parent.</DialogDescription></DialogHeader>
            {managed && (
              <div className="space-y-4">
                <div className="space-y-2">
                  {managed.links.length === 0 && <p className="text-sm text-muted-foreground">No children linked yet.</p>}
                  {managed.links.map((l) => (
                    <div key={l.id} className="flex items-center justify-between rounded-lg border p-2 text-sm">
                      <span><b>{nameOf(l.student_id)?.name ?? 'Student'}</b> <span className="font-mono text-xs text-muted-foreground">{nameOf(l.student_id)?.admission_number}</span></span>
                      <Button size="icon" variant="ghost" aria-label="Unlink child" disabled={unlink.isPending} onClick={() => { if (confirm('Unlink this child from the parent?')) unlink.mutate(l.id); }}><X className="w-4 h-4" /></Button>
                    </div>
                  ))}
                </div>
                <div className="space-y-2"><Label>Link more children ({linkPick.length} selected)</Label>
                  <StudentPicker options={studentOptions} selected={linkPick} exclude={managed.links.map((l) => l.student_id)} onToggle={(id) => setLinkPick(toggle(linkPick, id))} /></div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setManaging(null)}>Close</Button>
              <Button disabled={!linkPick.length || link.isPending} onClick={() => managed && link.mutate({ parent: managed.id, ids: linkPick })}>{link.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Link selected</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <TempPasswordDialog credentials={creds} onClose={() => setCreds(null)} />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
