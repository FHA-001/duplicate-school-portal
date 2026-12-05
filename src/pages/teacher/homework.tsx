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
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/lib/supabaseClient';
import { errorMessage } from '@/lib/edge';
import { useAuth } from '@/hooks/use-auth';

type Assignment = { id: string; classes: { name: string } | null; subjects: { name: string } | null };
type Hw = { id: string; title: string; description: string | null; due_date: string | null; created_at: string };

export default function TeacherHomework() {
  const qc = useQueryClient();
  const { identity } = useAuth();
  const [csId, setCsId] = useState('');
  const [editing, setEditing] = useState<Partial<Hw> | null>(null);

  const { data: assignments = [], isLoading: loadingAssign } = useQuery({
    queryKey: ['my_assignments', identity?.profile_id], enabled: !!identity?.profile_id,
    queryFn: async () => {
      const { data, error } = await supabase.from('class_subjects').select('id, classes(name), subjects(name)').eq('teacher_id', identity!.profile_id!).eq('is_active', true);
      if (error) throw error;
      return ((data ?? []) as unknown as Assignment[]).sort((a, b) => (a.classes?.name ?? '').localeCompare(b.classes?.name ?? ''));
    },
  });
  const key = ['homework', csId];
  const { data: items = [], isLoading, error } = useQuery({
    queryKey: key, enabled: !!csId,
    queryFn: async () => {
      const { data, error } = await supabase.from('homework').select('id, title, description, due_date, created_at').eq('class_subject_id', csId).order('created_at', { ascending: false });
      if (error) throw error; return (data ?? []) as Hw[];
    },
  });

  const save = useMutation({
    mutationFn: async (h: Partial<Hw>) => {
      if (!identity?.profile_id) throw new Error('Please sign in again.');
      const title = (h.title ?? '').trim();
      if (title.length < 3) throw new Error('Enter a title.');
      const row = { title, description: (h.description ?? '').trim() || null, due_date: h.due_date || null };
      const { error } = h.id ? await supabase.from('homework').update(row).eq('id', h.id)
        : await supabase.from('homework').insert({ ...row, class_subject_id: csId, created_by: identity.profile_id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Homework saved.'); setEditing(null); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from('homework').delete().eq('id', id); if (error) throw error; },
    onSuccess: () => { toast.success('Deleted.'); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <ProtectedRoute requiredRole="teacher">
      <DashboardLayout role="teacher">
        <PageHeader title="Homework" subtitle="Set homework for your classes; students are notified"
          actions={csId ? <Button onClick={() => setEditing({ title: '', description: '', due_date: '' })}><Plus className="w-4 h-4 mr-2" />Add homework</Button> : undefined} />
        <div className="max-w-sm mb-6 space-y-2"><Label>Class and subject</Label>
          <Select value={csId} onValueChange={setCsId}><SelectTrigger><SelectValue placeholder={loadingAssign ? 'Loading...' : assignments.length ? 'Choose class / subject' : 'No assignments yet'} /></SelectTrigger>
            <SelectContent>{assignments.map((a) => <SelectItem key={a.id} value={a.id}>{a.classes?.name} - {a.subjects?.name}</SelectItem>)}</SelectContent></Select></div>
        {csId && (
          <Card><CardContent className="p-0 overflow-x-auto">
            {isLoading ? <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div> : error ? <p className="p-6 text-sm text-destructive">{errorMessage(error)}</p>
              : items.length === 0 ? <p className="p-6 text-sm text-muted-foreground">No homework set for this class yet.</p> : (
                <Table><TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Due</TableHead><TableHead>Posted</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
                  <TableBody>{items.map((h) => (
                    <TableRow key={h.id}><TableCell><div className="font-medium">{h.title}</div>{h.description && <div className="text-xs text-muted-foreground line-clamp-2 max-w-md">{h.description}</div>}</TableCell>
                      <TableCell>{h.due_date ?? '-'}</TableCell><TableCell className="text-sm">{new Date(h.created_at).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="icon" variant="ghost" aria-label="Edit homework" onClick={() => setEditing(h)}><Pencil className="w-4 h-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label="Delete homework" onClick={() => { if (confirm('Delete this homework?')) remove.mutate(h.id); }}><Trash2 className="w-4 h-4" /></Button></TableCell></TableRow>))}</TableBody></Table>)}
          </CardContent></Card>)}
        <Dialog open={!!editing} onOpenChange={(o) => !o && !save.isPending && setEditing(null)}>
          <DialogContent><DialogHeader><DialogTitle>{editing?.id ? 'Edit homework' : 'Add homework'}</DialogTitle></DialogHeader>
            {editing && <div className="space-y-4">
              <div className="space-y-2"><Label>Title</Label><Input value={editing.title ?? ''} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></div>
              <div className="space-y-2"><Label>Instructions</Label><Textarea rows={5} value={editing.description ?? ''} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></div>
              <div className="space-y-2"><Label>Due date (optional)</Label><Input type="date" value={editing.due_date ?? ''} onChange={(e) => setEditing({ ...editing, due_date: e.target.value })} /></div>
            </div>}
            <DialogFooter><Button variant="outline" onClick={() => setEditing(null)} disabled={save.isPending}>Cancel</Button>
              <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </DashboardLayout>
    </ProtectedRoute>
  );
}
