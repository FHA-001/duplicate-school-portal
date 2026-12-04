import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Archive, ArchiveRestore, Loader2, Pencil, Plus } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/dashboard-layout';
import { ProtectedRoute } from '@/components/shared/protected-route';
import { PageHeader } from '@/components/shared/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { SubjectRow, useSubjects } from '@/hooks/use-school-data';

export default function AdminSubjects() {
  const qc = useQueryClient();
  const { data: subjects = [], isLoading, error } = useSubjects();
  const [editing, setEditing] = useState<Partial<SubjectRow> | null>(null);
  const [query, setQuery] = useState('');

  const save = useMutation({
    mutationFn: async (s: Partial<SubjectRow>) => {
      const name = (s.name ?? '').trim();
      const code = (s.code ?? '').trim().toUpperCase();
      if (!name || !code) throw new Error('Subject name and code are required.');
      const row = { name, code };
      const { error } = s.id ? await supabase.from('subjects').update(row).eq('id', s.id) : await supabase.from('subjects').insert(row);
      if (error) throw new Error(error.code === '23505' ? 'A subject with this code already exists.' : error.message);
    },
    onSuccess: () => { toast.success('Subject saved.'); setEditing(null); qc.invalidateQueries({ queryKey: ['subjects'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = useMutation({
    mutationFn: async (s: SubjectRow) => { const { error } = await supabase.from('subjects').update({ is_active: !s.is_active }).eq('id', s.id); if (error) throw error; },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subjects'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const shown = subjects.filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <ProtectedRoute requiredRole="admin">
      <DashboardLayout role="admin">
        <PageHeader title="Subjects" subtitle="The subjects offered by the school"
          actions={<Button onClick={() => setEditing({ name: '', code: '' })}><Plus className="w-4 h-4 mr-2" />Add subject</Button>} />
        <Input className="mb-4 max-w-sm" placeholder="Search subjects" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Card><CardContent className="p-0 overflow-x-auto">
          {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
            : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
            : shown.length === 0 ? <p className="p-6 text-sm text-muted-foreground">{subjects.length ? 'No subjects match your search.' : 'No subjects yet. Click “Add subject”.'}</p>
            : (
              <Table>
                <TableHeader><TableRow><TableHead>Subject</TableHead><TableHead>Code</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                <TableBody>
                  {shown.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell className="font-mono text-sm">{s.code}</TableCell>
                      <TableCell><Badge variant={s.is_active ? 'default' : 'secondary'}>{s.is_active ? 'Active' : 'Archived'}</Badge></TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(s)}><Pencil className="w-4 h-4 mr-1" />Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => toggle.mutate(s)} disabled={toggle.isPending}>
                          {s.is_active ? <><Archive className="w-4 h-4 mr-1" />Archive</> : <><ArchiveRestore className="w-4 h-4 mr-1" />Restore</>}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
        </CardContent></Card>

        <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing?.id ? 'Edit subject' : 'Add subject'}</DialogTitle></DialogHeader>
            {editing && (
              <div className="space-y-4">
                <div className="space-y-2"><Label>Subject name</Label><Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Mathematics" /></div>
                <div className="space-y-2"><Label>Code</Label><Input value={editing.code ?? ''} onChange={(e) => setEditing({ ...editing, code: e.target.value })} placeholder="e.g. MTH" /></div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
